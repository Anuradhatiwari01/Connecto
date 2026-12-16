import { z } from 'zod';

const LOG_LEVELS = ['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'] as const;

/**
 * Every environment variable the API reads. Add a variable here in the same
 * change that starts using it, so startup always fails fast on a missing value.
 */
export const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    API_PORT: z.coerce.number().int().min(1).max(65535).default(4000),
    API_HOST: z.string().min(1).default('127.0.0.1'),
    LOG_LEVEL: z.enum(LOG_LEVELS).default('info'),
    APP_BASE_URL: z.url({ protocol: /^https?$/ }),
    DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
    REDIS_URL: z.url({ protocol: /^rediss?$/ }),
    // Identity provider. Compared as exact strings, so an issuer with a trailing slash stays as is.
    AUTH_ISSUER: z.string().min(1),
    AUTH_AUDIENCE: z.string().min(1),
    AUTH_JWKS_URL: z.url({ protocol: /^https?$/ }),
    // Names of the token claims that carry Connecto's organization id and the user's role.
    // Configure the provider to emit them (custom claim, mapper or action).
    AUTH_ORG_CLAIM: z.string().min(1).default('org_id'),
    AUTH_ROLE_CLAIM: z.string().min(1).default('role'),
    // LiveKit. The URL is also handed to browsers, so it must be reachable from them.
    LIVEKIT_URL: z.url({ protocol: /^(wss?|https?)$/ }),
    LIVEKIT_API_KEY: z.string().min(1),
    // LiveKit signs tokens with this. Short secrets are brute-forceable offline from a captured token.
    LIVEKIT_API_SECRET: z.string().min(32),
    // Media tokens only need to live until the client has connected.
    LIVEKIT_TOKEN_TTL_SECONDS: z.coerce.number().int().min(30).max(3600).default(300),
    // Feature flags for work that is not finished. Off unless set to "true".
    FEATURE_MEETING_PASSCODE: z.stringbool().default(false),
    FEATURE_WAITING_ROOM: z.stringbool().default(false),
  })
  .refine((env) => env.NODE_ENV !== 'production' || env.AUTH_JWKS_URL.startsWith('https:'), {
    path: ['AUTH_JWKS_URL'],
    message: 'must use https in production',
  })
  .refine((env) => env.NODE_ENV !== 'production' || /^(wss|https):/.test(env.LIVEKIT_URL), {
    path: ['LIVEKIT_URL'],
    message: 'must use wss or https in production',
  });

export type Env = z.infer<typeof envSchema>;

export class EnvValidationError extends Error {
  constructor(readonly problems: string[]) {
    super(`Invalid environment configuration:\n${problems.map((p) => `  - ${p}`).join('\n')}`);
    this.name = 'EnvValidationError';
  }
}

/**
 * Validates raw environment values and returns the typed config.
 * Blank values count as unset. Error messages name the variable and the
 * problem, and never echo a value, so secrets cannot leak into logs.
 */
export function validateEnv(raw: Record<string, unknown>): Env {
  const present = Object.fromEntries(Object.entries(raw).filter(([, value]) => value !== ''));
  const result = envSchema.safeParse(present);
  if (result.success) {
    return result.data;
  }

  const problems = result.error.issues.map((issue) => {
    const name = issue.path.join('.') || 'environment';
    const missing = issue.path.length > 0 && !(String(issue.path[0]) in present);
    return `${name}: ${missing ? 'is required' : issue.message}`;
  });
  throw new EnvValidationError(problems);
}
