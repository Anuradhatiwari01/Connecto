import { z } from 'zod';

const withoutTrailingSlash = (value: string) => value.replace(/\/+$/, '');

/**
 * Settings the web server needs. They are read on the server only: none of them is sent to the
 * browser. A missing or malformed value stops sign-in with a message naming it, instead of
 * failing in some unrelated place later.
 */
const schema = z.object({
  /** The identity provider's realm URL, for example http://localhost:8080/realms/connecto. */
  AUTH_ISSUER: z.url().transform(withoutTrailingSlash),
  AUTH_WEB_CLIENT_ID: z.string().min(1).default('connecto-web'),
  /** Encrypts the session cookie. At least 32 characters, random. */
  WEB_SESSION_SECRET: z.string().min(32, 'must be at least 32 characters'),
  /** Where this app is reached by browsers. Redirects and cookies are built from it. */
  APP_BASE_URL: z.url().transform(withoutTrailingSlash),
});

export type WebEnv = z.infer<typeof schema>;

export function parseWebEnv(source: Record<string, string | undefined>): WebEnv {
  const result = schema.safeParse(source);
  if (!result.success) {
    const problems = result.error.issues
      .map((issue) => `${issue.path.join('.') || 'env'}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid web configuration. ${problems}`);
  }
  return result.data;
}

let cached: WebEnv | undefined;

/** The validated settings, read once. Throws a readable error when something is wrong. */
export function webEnv(): WebEnv {
  cached ??= parseWebEnv(process.env);
  return cached;
}

/** For tests that change the environment. */
export function resetWebEnv(): void {
  cached = undefined;
}

/** Cookies are marked Secure whenever the app is served over https. */
export function isSecure(env: WebEnv): boolean {
  return env.APP_BASE_URL.startsWith('https://');
}
