import { Router } from 'express';
import { z } from 'zod';
import {
  clearAuthCookies,
  createAuthRateLimiter,
  ensureCsrfCookie,
  parseCookies,
  requireAuth,
  requireCsrf,
  SESSION_COOKIE_NAME,
  setAuthCookies,
  type AuthenticatedRequest,
} from '../middleware/authMiddleware.js';
import {
  changeUserPassword,
  loginUser,
  registerUser,
  revokeSession,
} from '../services/authService.js';

const router = Router();
const authRateLimiter = createAuthRateLimiter();

const passwordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters long.')
  .max(128, 'Password is too long.')
  .regex(/[A-Za-z]/, 'Password must include at least one letter.')
  .regex(/\d/, 'Password must include at least one number.');

const registerSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters.').max(100),
  email: z.string().trim().email('Please enter a valid email address.'),
  password: passwordSchema,
});

const loginSchema = z.object({
  email: z.string().trim().email('Please enter a valid email address.'),
  password: z.string().min(1, 'Password is required.'),
  rememberMe: z.boolean().optional(),
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required.'),
  newPassword: passwordSchema,
});

router.post('/auth/register', authRateLimiter, async (req, res) => {
  try {
    const parsed = registerSchema.parse(req.body);
    const { user, rawSessionToken, expiresAt } = await registerUser(parsed);
    const csrfToken = setAuthCookies(res, rawSessionToken, expiresAt);
    res.status(201).json({ user, csrfToken });
  } catch (err) {
    if (err instanceof z.ZodError) {
      res.status(400).json({ error: err.issues[0]?.message || 'Invalid registration data.' });
      return;
    }
    const status = (err as Error & { statusCode?: number }).statusCode || 500;
    res.status(status).json({ error: err instanceof Error ? err.message : 'Registration failed.' });
  }
});

router.post('/auth/login', authRateLimiter, async (req, res) => {
  try {
    const parsed = loginSchema.parse(req.body);
    const { user, rawSessionToken, expiresAt } = await loginUser(parsed);
    const csrfToken = setAuthCookies(res, rawSessionToken, expiresAt);
    res.json({ user, csrfToken });
  } catch (err) {
    if (err instanceof z.ZodError) {
      res.status(400).json({ error: err.issues[0]?.message || 'Invalid login input.' });
      return;
    }
    const status = (err as Error & { statusCode?: number }).statusCode || 500;
    res.status(status).json({ error: err instanceof Error ? err.message : 'Login failed.' });
  }
});

router.post('/auth/logout', requireAuth, requireCsrf, async (req: AuthenticatedRequest, res) => {
  try {
    const cookies = parseCookies(req.headers.cookie);
    const rawToken = cookies[SESSION_COOKIE_NAME];
    if (rawToken) {
      await revokeSession(rawToken);
    }
    clearAuthCookies(res);
    res.json({ ok: true });
  } catch {
    clearAuthCookies(res);
    res.status(500).json({ error: 'Logout failed.' });
  }
});

router.get('/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
  const csrfToken = ensureCsrfCookie(req, res);
  res.json({ user: req.authUser, csrfToken });
});

router.post('/auth/change-password', requireAuth, requireCsrf, async (req: AuthenticatedRequest, res) => {
  try {
    const parsed = changePasswordSchema.parse(req.body);
    await changeUserPassword({
      userId: req.authUser!.id,
      currentSessionId: req.sessionId!,
      currentPassword: parsed.currentPassword,
      newPassword: parsed.newPassword,
    });
    res.json({ ok: true });
  } catch (err) {
    if (err instanceof z.ZodError) {
      res.status(400).json({ error: err.issues[0]?.message || 'Invalid password payload.' });
      return;
    }
    const status = (err as Error & { statusCode?: number }).statusCode || 500;
    res.status(status).json({ error: err instanceof Error ? err.message : 'Password change failed.' });
  }
});

export default router;
