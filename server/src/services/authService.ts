import crypto from 'crypto';
import argon2 from 'argon2';
import { getPrisma } from '../db/prisma.js';

const SESSION_TTL_DEFAULT_MS = 24 * 60 * 60 * 1000; // 24 hours
const SESSION_TTL_REMEMBER_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

export interface PublicUser {
  id: string;
  name: string | null;
  email: string;
  role: string;
  createdAt: string;
}

function sanitizeUser(u: {
  id: string;
  name: string | null;
  email: string;
  role: string;
  createdAt: Date;
}): PublicUser {
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    role: u.role,
    createdAt: u.createdAt.toISOString(),
  };
}

export function hashSessionToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export function generateOpaqueToken(): string {
  return crypto.randomBytes(32).toString('hex');
}

function requireDb() {
  const prisma = getPrisma();
  if (!prisma) {
    throw new Error('Database connection is not configured.');
  }
  return prisma;
}

export async function registerUser(params: {
  name: string;
  email: string;
  password: string;
}): Promise<{ user: PublicUser; rawSessionToken: string; expiresAt: Date }> {
  const prisma = requireDb();
  const email = params.email.trim().toLowerCase();
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    const err = new Error('An account with this email already exists.') as Error & { statusCode?: number };
    err.statusCode = 409;
    throw err;
  }

  const passwordHash = await argon2.hash(params.password, { type: argon2.argon2id });
  const rawSessionToken = generateOpaqueToken();
  const tokenHash = hashSessionToken(rawSessionToken);
  const expiresAt = new Date(Date.now() + SESSION_TTL_DEFAULT_MS);

  const created = await prisma.user.create({
    data: {
      name: params.name.trim(),
      email,
      passwordHash,
      role: 'user',
      sessions: {
        create: {
          tokenHash,
          rememberMe: false,
          expiresAt,
        },
      },
    },
  });

  return { user: sanitizeUser(created), rawSessionToken, expiresAt };
}

export async function loginUser(params: {
  email: string;
  password: string;
  rememberMe?: boolean;
}): Promise<{ user: PublicUser; rawSessionToken: string; expiresAt: Date }> {
  const prisma = requireDb();
  const email = params.email.trim().toLowerCase();
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user || !user.passwordHash) {
    const err = new Error('Invalid email or password.') as Error & { statusCode?: number };
    err.statusCode = 401;
    throw err;
  }

  const valid = await argon2.verify(user.passwordHash, params.password);
  if (!valid) {
    const err = new Error('Invalid email or password.') as Error & { statusCode?: number };
    err.statusCode = 401;
    throw err;
  }

  const rememberMe = Boolean(params.rememberMe);
  const ttl = rememberMe ? SESSION_TTL_REMEMBER_MS : SESSION_TTL_DEFAULT_MS;
  const rawSessionToken = generateOpaqueToken();
  const tokenHash = hashSessionToken(rawSessionToken);
  const expiresAt = new Date(Date.now() + ttl);

  await prisma.authSession.create({
    data: {
      userId: user.id,
      tokenHash,
      rememberMe,
      expiresAt,
    },
  });

  return { user: sanitizeUser(user), rawSessionToken, expiresAt };
}

export async function getSessionUser(rawToken: string): Promise<{
  sessionId: string;
  user: PublicUser;
} | null> {
  if (!rawToken) return null;
  const prisma = getPrisma();
  if (!prisma) return null;

  const tokenHash = hashSessionToken(rawToken);
  const session = await prisma.authSession.findUnique({
    where: { tokenHash },
    include: { user: true },
  });

  if (!session || session.revokedAt !== null || session.expiresAt <= new Date()) {
    return null;
  }

  return {
    sessionId: session.id,
    user: sanitizeUser(session.user),
  };
}

export async function revokeSession(rawToken: string): Promise<void> {
  if (!rawToken) return;
  const prisma = getPrisma();
  if (!prisma) return;

  const tokenHash = hashSessionToken(rawToken);
  await prisma.authSession.updateMany({
    where: { tokenHash, revokedAt: null },
    data: { revokedAt: new Date() },
  });
}

export async function changeUserPassword(params: {
  userId: string;
  currentSessionId: string;
  currentPassword: string;
  newPassword: string;
}): Promise<void> {
  const prisma = requireDb();
  const user = await prisma.user.findUnique({ where: { id: params.userId } });
  if (!user || !user.passwordHash) {
    const err = new Error('User account not found.') as Error & { statusCode?: number };
    err.statusCode = 404;
    throw err;
  }

  const valid = await argon2.verify(user.passwordHash, params.currentPassword);
  if (!valid) {
    const err = new Error('Current password is incorrect.') as Error & { statusCode?: number };
    err.statusCode = 401;
    throw err;
  }

  const newHash = await argon2.hash(params.newPassword, { type: argon2.argon2id });
  await prisma.$transaction([
    prisma.user.update({
      where: { id: params.userId },
      data: { passwordHash: newHash },
    }),
    prisma.authSession.updateMany({
      where: { userId: params.userId, id: { not: params.currentSessionId }, revokedAt: null },
      data: { revokedAt: new Date() },
    }),
  ]);
}
