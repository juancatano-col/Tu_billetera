import type { NextFunction, Request, Response } from 'express';

const DEFAULT_ALLOWED_CORS_ORIGINS = [
  'https://juancatano-col.github.io',
  'https://ais-pre-6qyz3q6c4iith7nmvpoysg-894714361479.us-east1.run.app',
  'https://ais-dev-6qyz3q6c4iith7nmvpoysg-894714361479.us-east1.run.app',
];

const DEV_LOCAL_ORIGINS = [
  'http://localhost:3000',
  'http://127.0.0.1:3000',
];

export function normalizeOrigin(value: string | undefined | null): string | null {
  const trimmed = value?.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.origin.toLowerCase();
    }
    return null;
  } catch {
    return null;
  }
}

export function buildAllowedCorsOrigins(options?: {
  appUrl?: string;
  extraOriginsCsv?: string;
  isProd?: boolean;
}): Set<string> {
  const allowed = new Set<string>(DEFAULT_ALLOWED_CORS_ORIGINS);

  const normalizedAppUrl = normalizeOrigin(options?.appUrl);
  if (normalizedAppUrl) {
    allowed.add(normalizedAppUrl);
  }

  const csv = options?.extraOriginsCsv ?? '';
  for (const part of csv.split(',')) {
    const normalized = normalizeOrigin(part);
    if (normalized) {
      allowed.add(normalized);
    }
  }

  if (!options?.isProd) {
    for (const devOrigin of DEV_LOCAL_ORIGINS) {
      allowed.add(devOrigin);
    }
  }

  return allowed;
}

export function isCorsOriginAllowed(params: {
  originHeader: string | undefined;
  requestHostHeader: string | undefined;
  allowedOrigins: Set<string>;
}): boolean {
  const { originHeader, requestHostHeader, allowedOrigins } = params;
  if (!originHeader) {
    return true;
  }

  const normalized = normalizeOrigin(originHeader);
  if (!normalized) {
    return false;
  }

  if (allowedOrigins.has(normalized)) {
    return true;
  }

  if (requestHostHeader) {
    try {
      const originUrl = new URL(normalized);
      if (originUrl.host.toLowerCase() === requestHostHeader.trim().toLowerCase()) {
        return true;
      }
    } catch {
      return false;
    }
  }

  return false;
}

export function createStrictApiCorsMiddleware(allowedOrigins: Set<string>) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const originHeader = req.headers.origin;
    res.setHeader('Vary', 'Origin');

    if (originHeader) {
      const allowed = isCorsOriginAllowed({
        originHeader,
        requestHostHeader: req.get('host'),
        allowedOrigins,
      });

      if (!allowed) {
        res.status(403).json({
          error: 'Origen no autorizado para acceder a la API de Tu billetera.',
        });
        return;
      }

      const normalizedOrigin = normalizeOrigin(originHeader);
      if (normalizedOrigin) {
        res.setHeader('Access-Control-Allow-Origin', normalizedOrigin);
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
        res.setHeader('Access-Control-Max-Age', '86400');
      }
    }

    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }

    next();
  };
}
