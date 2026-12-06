import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import {
  cancelPendingExpenseDirect,
  confirmPendingExpenseDirect,
  GeminiConfigError,
  processAssistantChat,
  type EphemeralChatTurn,
} from './server/assistantEngine.ts';
import {
  buildAllowedCorsOrigins,
  createStrictApiCorsMiddleware,
} from './server/cors.ts';
import { getFirebaseProjectId } from './server/firestoreRest.ts';
import {
  validateBase64MediaPayload,
  type ValidatedMediaAttachment,
} from './src/utils/assistantLogic.ts';

const projectId = getFirebaseProjectId();
const adminApp = getApps().length
  ? getApp()
  : initializeApp({
      projectId,
    });
const adminAuth = getAuth(adminApp);

interface AuthenticatedRequest extends Request {
  verifiedUid?: string;
  verifiedDisplayName?: string | null;
  bearerToken?: string;
}

async function requireFirebaseAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Sesión no autorizada. Inicia sesión nuevamente.' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Token de sesión inválido.' });
    return;
  }

  try {
    const decoded = await adminAuth.verifyIdToken(token);
    req.verifiedUid = decoded.uid;
    req.verifiedDisplayName =
      typeof decoded.name === 'string' && decoded.name.trim()
        ? decoded.name.trim()
        : null;
    req.bearerToken = token;
    next();
  } catch {
    res.status(401).json({ error: 'Tu sesión expiró o no es válida. Vuelve a iniciar sesión.' });
  }
}

async function startServer(): Promise<void> {
  const isProd = process.env.NODE_ENV === 'production';
  const allowedCorsOrigins = buildAllowedCorsOrigins({
    appUrl: process.env.APP_URL,
    extraOriginsCsv: process.env.ALLOWED_CORS_ORIGINS,
    isProd,
  });

  const app = express();
  app.set('trust proxy', 1);
  app.use('/api', createStrictApiCorsMiddleware(allowedCorsOrigins));
  app.use(express.json({ limit: '10mb' }));
  app.use((err: unknown, _req: Request, res: Response, next: NextFunction) => {
    if (
      typeof err === 'object' &&
      err !== null &&
      'type' in err &&
      (err as { type?: string }).type === 'entity.too.large'
    ) {
      res.status(413).json({
        error: 'El archivo adjunto supera el tamaño máximo permitido (6 MB).',
      });
      return;
    }
    next(err);
  });

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  app.post(
    '/api/assistant/chat',
    requireFirebaseAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const uid = req.verifiedUid;
        const idToken = req.bearerToken;
        if (!uid || !idToken) {
          res.status(401).json({ error: 'Sesión no autorizada.' });
          return;
        }

        const body = (req.body ?? {}) as Record<string, unknown>;
        const rawMessage = typeof body.message === 'string' ? body.message.trim() : '';

        let validatedMedia: ValidatedMediaAttachment | null = null;
        if (body.media !== undefined && body.media !== null) {
          if (typeof body.media !== 'object') {
            res.status(400).json({ error: 'Formato de archivo adjunto inválido.' });
            return;
          }
          const mediaObj = body.media as Record<string, unknown>;
          const mediaCheck = validateBase64MediaPayload({
            kind: mediaObj.kind,
            mimeType: mediaObj.mimeType,
            dataBase64: mediaObj.dataBase64,
            fileName: mediaObj.fileName,
          });
          if (!mediaCheck.valid) {
            res.status(400).json({ error: mediaCheck.error });
            return;
          }
          validatedMedia = mediaCheck.media;
        }

        if (!rawMessage && !validatedMedia) {
          res.status(400).json({
            error: 'Escribe un mensaje, adjunta una imagen o envía una nota de voz.',
          });
          return;
        }
        if (rawMessage.length > 600) {
          res.status(400).json({ error: 'El mensaje es demasiado largo (máximo 600 caracteres).' });
          return;
        }

        const rawHistory = Array.isArray(body.history) ? body.history : [];
        const history: EphemeralChatTurn[] = [];
        for (const entry of rawHistory.slice(-16)) {
          if (
            typeof entry === 'object' &&
            entry !== null &&
            'role' in entry &&
            'text' in entry
          ) {
            const r = (entry as { role?: unknown }).role;
            const t = (entry as { text?: unknown }).text;
            if ((r === 'user' || r === 'assistant') && typeof t === 'string' && t.trim()) {
              history.push({ role: r, text: t.slice(0, 1000) });
            }
          }
        }

        const selectedMonthKey =
          typeof body.selectedMonthKey === 'string' && /^\d{4}-\d{2}$/.test(body.selectedMonthKey)
            ? body.selectedMonthKey
            : new Date().toISOString().slice(0, 7);

        const timeZone =
          typeof body.timeZone === 'string' && body.timeZone.length <= 80
            ? body.timeZone
            : 'America/Bogota';

        const activeProposalId =
          typeof body.activeProposalId === 'string' ? body.activeProposalId : null;

        const result = await processAssistantChat({
          uid,
          idToken,
          authDisplayName: req.verifiedDisplayName ?? null,
          message: rawMessage,
          history,
          selectedMonthKey,
          timeZone,
          activeProposalId,
          media: validatedMedia,
        });

        res.json(result);
      } catch (error) {
        if (error instanceof GeminiConfigError) {
          res.status(503).json({ error: error.message });
          return;
        }
        const rawMessage =
          error instanceof Error ? error.message : 'Error desconocido en el asistente.';
        console.error('Assistant chat error:', rawMessage);

        if (/API_KEY_INVALID|PERMISSION_DENIED|API key not valid/i.test(rawMessage)) {
          res.status(503).json({
            error:
              'La clave GEMINI_API_KEY configurada en el servidor no es válida o no tiene permisos. Verifica Settings > Secrets.',
          });
          return;
        }
        if (/RESOURCE_EXHAUSTED|429|quota/i.test(rawMessage)) {
          res.status(429).json({
            error:
              'Se alcanzó temporalmente el límite de consultas de Gemini. Intenta nuevamente en unos segundos.',
          });
          return;
        }

        res.status(500).json({
          error:
            'No fue posible procesar tu solicitud en este momento. Verifica tu conexión o intenta de nuevo.',
        });
      }
    }
  );

  app.post(
    '/api/assistant/confirm-expense',
    requireFirebaseAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const uid = req.verifiedUid;
        const idToken = req.bearerToken;
        if (!uid || !idToken) {
          res.status(401).json({ error: 'Sesión no autorizada.' });
          return;
        }

        const body = (req.body ?? {}) as Record<string, unknown>;
        const proposalId = typeof body.proposalId === 'string' ? body.proposalId.trim() : '';
        if (!proposalId) {
          res.status(400).json({ error: 'Falta el identificador del movimiento a confirmar.' });
          return;
        }

        const explicitOverBudgetConfirmed = Boolean(body.explicitOverBudgetConfirmed);
        const result = await confirmPendingExpenseDirect({
          uid,
          idToken,
          authDisplayName: req.verifiedDisplayName ?? null,
          proposalId,
          explicitOverBudgetConfirmed,
        });

        res.json(result);
      } catch (error) {
        const message =
          error instanceof Error ? error.message : 'No fue posible guardar el movimiento.';
        res.status(400).json({ error: message });
      }
    }
  );

  app.post(
    '/api/assistant/cancel-expense',
    requireFirebaseAuth,
    (req: AuthenticatedRequest, res: Response) => {
      const uid = req.verifiedUid;
      if (!uid) {
        res.status(401).json({ error: 'Sesión no autorizada.' });
        return;
      }
      const body = (req.body ?? {}) as Record<string, unknown>;
      const proposalId = typeof body.proposalId === 'string' ? body.proposalId.trim() : '';
      if (proposalId) {
        cancelPendingExpenseDirect(uid, proposalId);
      }
      res.json({ cancelled: true });
    }
  );

  app.all('/api/*', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'Ruta de API no encontrada.' });
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  const port = Number(process.env.PORT || 3000);
  app.listen(port, '0.0.0.0', () => {
    console.log(`Tu billetera server listening on http://0.0.0.0:${port}`);
  });
}

void startServer();
