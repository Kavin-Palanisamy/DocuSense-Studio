import { z } from 'zod';

const envSchema = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(3001),
  DATABASE_URL: z
    .string()
    .refine((v) => v.startsWith('postgresql://') || v.startsWith('postgres://'), {
      message: 'DATABASE_URL must be a valid PostgreSQL connection URI.',
    })
    .optional(),
  CORS_ORIGIN: z.string().min(1).default('http://localhost:5173,http://127.0.0.1:5173'),
  PROCESS_TIMEOUT_MS: z.coerce.number().int().min(5000).max(600_000).default(240_000),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
});

export function validateStartupEnv() {
  const parsed = envSchema.safeParse(process.env);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new Error(`Invalid server environment configuration: ${issues}`);
  }
  if (!parsed.data.DATABASE_URL) {
    console.warn('[startup] DATABASE_URL is not set; PostgreSQL features will be disabled.');
  }
  return parsed.data;
}
