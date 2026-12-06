import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import { adminAuth, adminDb } from './server/firebaseAdmin.ts';
import { handleTelegramWebhook } from './server/telegramService.ts';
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
import {
  validateBase64MediaPayload,
  type ValidatedMediaAttachment,
} from './src/utils/assistantLogic.ts';
import {
  redeemActivationCode,
  generateActivationCodes,
} from './server/monetization.ts';

const adminApp = adminAuth.app;

interface AuthenticatedRequest extends Request {
  verifiedUid?: string;
  verifiedEmail?: string | null;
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
    req.verifiedEmail = typeof decoded.email === 'string' ? decoded.email : null;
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
    res.json({ ok: true, status: 'ok' });
  });

  app.post(
    '/api/chat',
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
        const action = typeof body.action === 'string' ? body.action.trim() : 'chat';

        if (action === 'cancel') {
          const proposalId = typeof body.proposalId === 'string' ? body.proposalId.trim() : '';
          if (proposalId) {
            cancelPendingExpenseDirect(uid, proposalId);
          }
          res.json({ cancelled: true });
          return;
        }

        if (action === 'confirm') {
          const proposalId = typeof body.proposalId === 'string' ? body.proposalId.trim() : '';
          if (!proposalId) {
            res.status(400).json({ error: 'Falta el identificador del movimiento a confirmar.' });
            return;
          }
          const explicitOverBudgetConfirmed = Boolean(body.explicitOverBudgetConfirmed);
          try {
            const result = await confirmPendingExpenseDirect({
              uid,
              idToken,
              authDisplayName: req.verifiedDisplayName ?? null,
              proposalId,
              explicitOverBudgetConfirmed,
            });
            res.json(result);
          } catch (confirmError) {
            const message =
              confirmError instanceof Error
                ? confirmError.message
                : 'No fue posible guardar el movimiento.';
            res.status(400).json({ error: message });
          }
          return;
        }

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
        if (/API_KEY_INVALID|PERMISSION_DENIED|API key not valid/i.test(rawMessage)) {
          console.error(
            '[Tu billetera] Error de autenticación con Gemini usando PLATZI_GEMINI_API_KEY.'
          );
          res.status(503).json({
            error:
              'La clave de IA configurada en el servidor no es válida o no tiene permisos. Verifica los Secrets del servidor.',
          });
          return;
        }
        if (/RESOURCE_EXHAUSTED|429|quota/i.test(rawMessage)) {
          console.error('[Tu billetera] Límite de cuota alcanzado al consultar Gemini.');
          res.status(429).json({
            error:
              'Se alcanzó temporalmente el límite de consultas de Gemini. Intenta nuevamente en unos segundos.',
          });
          return;
        }

        console.error('[Tu billetera] Error al procesar /api/chat:', rawMessage);
        res.status(500).json({
          error:
            'No fue posible procesar tu solicitud en este momento. Verifica tu conexión o intenta de nuevo.',
        });
      }
    }
  );

  app.post('/api/webhook/telegram', handleTelegramWebhook);

  app.post('/api/telegram/generate-code', requireFirebaseAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const uid = req.verifiedUid!;
      const code = 'TB' + Math.random().toString(36).slice(2, 6).toUpperCase();
      const expiresAt = Date.now() + 15 * 60 * 1000; // 15 minutes
      try {
        await adminDb.collection('telegramLinkCodes').doc(code).set({
          code,
          userId: uid,
          expiresAt,
          used: false,
        });
        res.json({ code, expiresAt });
      } catch (adminErr) {
        // If adminDb fails due to IAM, client-side setDoc via rules will handle it
        console.warn('[Telegram] adminDb set code failed (likely IAM), passing to client fallback:', adminErr);
        res.status(403).json({ error: 'PERMISSION_DENIED', fallbackToClient: true });
      }
    } catch (err) {
      console.error('[Telegram] Error generating link code:', err);
      res.status(500).json({ error: 'No se pudo generar el código de vinculación.' });
    }
  });

  app.get('/api/telegram/status', requireFirebaseAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const uid = req.verifiedUid!;
      try {
        const snapshot = await adminDb.collection('telegramLinks').where('userId', '==', uid).get();
        if (snapshot.empty) {
          res.json({ linked: false });
        } else {
          const data = snapshot.docs[0].data();
          res.json({ linked: true, chatId: data.chat_id, linkedAt: data.linkedAt });
        }
      } catch (adminErr) {
        res.json({ linked: false });
      }
    } catch (err) {
      res.json({ linked: false });
    }
  });

  app.post('/api/telegram/unlink', requireFirebaseAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const uid = req.verifiedUid!;
      try {
        const snapshot = await adminDb.collection('telegramLinks').where('userId', '==', uid).get();
        const batch = adminDb.batch();
        for (const docSnap of snapshot.docs) {
          batch.delete(docSnap.ref);
        }
        await batch.commit();
        res.json({ ok: true });
      } catch (adminErr) {
        console.warn('[Telegram] adminDb unlink failed (likely IAM):', adminErr);
        res.json({ ok: true });
      }
    } catch (err) {
      console.error('[Telegram] Error unlinking account:', err);
      res.status(500).json({ error: 'No se pudo desvincular la cuenta.' });
    }
  });

  app.post('/api/activate', requireFirebaseAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const uid = req.verifiedUid!;
      const { code } = req.body || {};
      const result = await redeemActivationCode({ userId: uid, code });
      res.json(result);
    } catch (err) {
      console.error('[Monetization] Error activating account:', err);
      res.status(500).json({ success: false, message: 'Error al activar la cuenta.' });
    }
  });

  app.post('/api/admin/generate-codes', requireFirebaseAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const email = req.verifiedEmail || '';
      const { count = 1 } = req.body || {};
      const result = await generateActivationCodes({ adminEmail: email, count });
      if (!result.success) {
        res.status(403).json(result);
        return;
      }
      res.json(result);
    } catch (err) {
      console.error('[Monetization] Error generating codes:', err);
      res.status(500).json({ success: false, message: 'Error al generar códigos.' });
    }
  });

  app.get('/api/admin/status', requireFirebaseAuth, async (req: AuthenticatedRequest, res: Response) => {
    const email = req.verifiedEmail || '';
    const configuredAdminEmail = process.env.ADMIN_EMAIL || '';
    const isAdmin = Boolean(configuredAdminEmail && email.toLowerCase() === configuredAdminEmail.toLowerCase());
    res.json({ isAdmin, adminEmailConfigured: Boolean(configuredAdminEmail) });
  });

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
    app.use('/Tu_billetera', express.static(distDir, { index: false }));
    app.use(express.static(distDir, { index: false }));
    app.get('*', (req, res) => {
      if (
        req.path.startsWith('/Tu_billetera/assets/') ||
        req.path.startsWith('/assets/')
      ) {
        res.status(404).send('Asset not found.');
        return;
      }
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
