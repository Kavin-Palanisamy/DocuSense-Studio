import crypto from 'crypto';
import type { NextFunction, Request, Response } from 'express';
import { generateOpaqueToken, getSessionUser, type PublicUser } from '../services/authService.js';

export const SESSION_COOKIE_NAME = 'ds_session';
export const CSRF_COOKIE_NAME = 'ds_csrf';

export interface AuthenticatedRequest extends Request {
  authUser?: PublicUser;
  sessionId?: string;
}

export function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = decodeURIComponent(part.slice(idx + 1).trim());
    if (key) out[key] = val;
  }
  return out;
}

function isProductionSecure(): boolean {
  return process.env.NODE_ENV === 'production';
}

export function setAuthCookies(res: Response, rawSessionToken: string, expiresAt: Date): string {
  const csrfToken = generateOpaqueToken();
  const maxAgeMs = Math.max(0, expiresAt.getTime() - Date.now());
  const secure = isProductionSecure();

  res.cookie(SESSION_COOKIE_NAME, rawSessionToken, {
    httpOnly: true,
    sameSite: 'lax',
    secure,
    path: '/',
    expires: expiresAt,
    maxAge: maxAgeMs,
  });

  res.cookie(CSRF_COOKIE_NAME, csrfToken, {
    httpOnly: false,
    sameSite: 'lax',
    secure,
    path: '/',
    expires: expiresAt,
    maxAge: maxAgeMs,
  });

  return csrfToken;
}

export function ensureCsrfCookie(req: Request, res: Response): string {
  const cookies = parseCookies(req.headers.cookie);
  if (cookies[CSRF_COOKIE_NAME]) {
    return cookies[CSRF_COOKIE_NAME];
  }
  const csrfToken = generateOpaqueToken();
  res.cookie(CSRF_COOKIE_NAME, csrfToken, {
    httpOnly: false,
    sameSite: 'lax',
    secure: isProductionSecure(),
    path: '/',
  });
  return csrfToken;
}

export function clearAuthCookies(res: Response): void {
  const secure = isProductionSecure();
  res.clearCookie(SESSION_COOKIE_NAME, { httpOnly: true, sameSite: 'lax', secure, path: '/' });
  res.clearCookie(CSRF_COOKIE_NAME, { httpOnly: false, sameSite: 'lax', secure, path: '/' });
}

export async function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const cookies = parseCookies(req.headers.cookie);
    const rawToken = cookies[SESSION_COOKIE_NAME];
    if (!rawToken) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }

    const session = await getSessionUser(rawToken);
    if (!session) {
      clearAuthCookies(res);
      res.status(401).json({ error: 'Session expired or invalid. Please log in again.' });
      return;
    }

    req.authUser = session.user;
    req.sessionId = session.sessionId;
    next();
  } catch {
    res.status(500).json({ error: 'Failed to verify authentication session.' });
  }
}

export function requireCsrf(req: Request, res: Response, next: NextFunction): void {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    next();
    return;
  }

  const cookies = parseCookies(req.headers.cookie);
  const cookieToken = cookies[CSRF_COOKIE_NAME];
  const headerRaw = req.headers['x-csrf-token'];
  const headerToken = typeof headerRaw === 'string' ? headerRaw : '';

  if (!cookieToken || !headerToken) {
    res.status(403).json({ error: 'Missing CSRF token.' });
    return;
  }

  const bufA = Buffer.from(cookieToken);
  const bufB = Buffer.from(headerToken);
  if (bufA.length !== bufB.length || !crypto.timingSafeEqual(bufA, bufB)) {
    res.status(403).json({ error: 'Invalid CSRF token.' });
    return;
  }

  next();
}

export function createAuthRateLimiter(options?: { windowMs?: number; maxAttempts?: number }) {
  const windowMs = options?.windowMs ?? 15 * 60 * 1000;
  const maxAttempts = options?.maxAttempts ?? Number(process.env.AUTH_RATE_LIMIT_MAX || 20);
  const hits = new Map<string, number[]>();

  return (req: Request, res: Response, next: NextFunction) => {
    const key = req.ip || req.socket.remoteAddress || 'unknown';
    const now = Date.now();
    const recent = (hits.get(key) ?? []).filter((ts) => now - ts < windowMs);
    if (recent.length >= maxAttempts) {
      res.status(429).json({ error: 'Too many authentication attempts. Please try again later.' });
      return;
    }
    recent.push(now);
    hits.set(key, recent);
    next();
  };
}
