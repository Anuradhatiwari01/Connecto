import { createHash, randomUUID } from 'node:crypto';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';

import { exportJWK, generateKeyPair, SignJWT, type JWK, type KeyLike } from 'jose';

interface Grant {
  challenge: string;
  nonce: string;
  redirectUri: string;
  subject: string;
}

/**
 * A stand-in for Keycloak, built to refuse what a real provider refuses: a wrong PKCE verifier,
 * a reused code, a wrong redirect uri, a revoked refresh token. Tests drive the real route
 * handlers against it, so they exercise the actual protocol rather than a mock of our own code.
 */
export class FakeIdp {
  readonly clientId = 'connecto-web';
  /** Make the provider answer 503, as if it were down. */
  down = false;
  /** Issue a new refresh token on every refresh, as a provider with rotation does. */
  rotateRefreshTokens = false;
  /** Put this nonce in the id token instead of the one the sign in asked for. */
  forceNonce: string | undefined;
  requests: string[] = [];

  private server!: Server;
  private privateKey!: KeyLike;
  private publicJwk!: JWK;
  private codes = new Map<string, Grant>();
  private refreshTokens = new Map<string, string>();
  private counter = 0;

  issuer = '';

  async start(): Promise<this> {
    const { privateKey, publicKey } = await generateKeyPair('RS256');
    this.privateKey = privateKey;
    this.publicJwk = { ...(await exportJWK(publicKey)), alg: 'RS256', use: 'sig', kid: 'test-key' };
    this.server = createServer((req, res) => void this.handle(req, res));
    await new Promise<void>((resolve) => this.server.listen(0, '127.0.0.1', resolve));
    this.issuer = `http://127.0.0.1:${(this.server.address() as AddressInfo).port}/realms/test`;
    return this;
  }

  async stop(): Promise<void> {
    await new Promise((resolve) => this.server.close(resolve));
  }

  /**
   * The browser's step: follow the authorization redirect. Returns the URL the provider sends the
   * browser back to. Throws for a request a real provider would reject.
   */
  authorize(authorizationUrl: string, subject = 'user-1'): string {
    const url = new URL(authorizationUrl);
    const p = url.searchParams;
    const expect = (cond: boolean, what: string) => {
      if (!cond) throw new Error(`Provider would reject the authorization request: ${what}`);
    };
    expect(url.origin + url.pathname === `${this.issuer}/protocol/openid-connect/auth`, 'endpoint');
    expect(p.get('client_id') === this.clientId, 'client_id');
    expect(p.get('response_type') === 'code', 'response_type');
    expect(p.get('code_challenge_method') === 'S256', 'PKCE method must be S256');
    expect(Boolean(p.get('code_challenge')), 'code_challenge');
    expect(Boolean(p.get('state')) && Boolean(p.get('nonce')), 'state and nonce');
    expect((p.get('scope') ?? '').split(' ').includes('openid'), 'openid scope');

    const code = randomUUID();
    this.codes.set(code, {
      challenge: p.get('code_challenge') ?? '',
      nonce: p.get('nonce') ?? '',
      redirectUri: p.get('redirect_uri') ?? '',
      subject,
    });
    const back = new URL(p.get('redirect_uri') ?? '');
    back.searchParams.set('code', code);
    back.searchParams.set('state', p.get('state') ?? '');
    return back.toString();
  }

  /** Ends every session, as a sign out elsewhere or an admin would. */
  revokeAllRefreshTokens(): void {
    this.refreshTokens.clear();
  }

  private async tokens(subject: string, nonce: string | undefined) {
    const now = Math.floor(Date.now() / 1000);
    const common = {
      iss: this.issuer,
      sub: subject,
      email: `${subject}@example.com`,
      email_verified: true,
    };
    const sign = (claims: Record<string, unknown>) =>
      new SignJWT({ ...common, ...claims })
        .setProtectedHeader({ alg: 'RS256', kid: 'test-key' })
        .setIssuedAt(now)
        .setExpirationTime(now + 300)
        .sign(this.privateKey);

    this.counter += 1;
    const refresh = `refresh-${subject}-${this.counter}`;
    this.refreshTokens.set(refresh, subject);
    return {
      access_token: await sign({ aud: 'connecto-api', n: this.counter }),
      refresh_token: refresh,
      id_token: await sign({ aud: this.clientId, nonce: this.forceNonce ?? nonce }),
      expires_in: 300,
      token_type: 'Bearer',
    };
  }

  private async handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const path = new URL(req.url ?? '/', this.issuer).pathname;
    this.requests.push(`${req.method} ${path}`);
    const send = (status: number, body: unknown) => {
      res.writeHead(status, { 'content-type': 'application/json' });
      res.end(JSON.stringify(body));
    };
    if (this.down) return send(503, { error: 'unavailable' });

    const base = '/realms/test';
    if (path === `${base}/.well-known/openid-configuration`) {
      return send(200, {
        issuer: this.issuer,
        authorization_endpoint: `${this.issuer}/protocol/openid-connect/auth`,
        token_endpoint: `${this.issuer}/protocol/openid-connect/token`,
        jwks_uri: `${this.issuer}/protocol/openid-connect/certs`,
        end_session_endpoint: `${this.issuer}/protocol/openid-connect/logout`,
      });
    }
    if (path === `${base}/protocol/openid-connect/certs`)
      return send(200, { keys: [this.publicJwk] });
    if (path !== `${base}/protocol/openid-connect/token` || req.method !== 'POST') {
      return send(404, { error: 'not_found' });
    }

    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(chunk as Buffer);
    const form = new URLSearchParams(Buffer.concat(chunks).toString());
    if (form.get('client_id') !== this.clientId) return send(401, { error: 'invalid_client' });

    if (form.get('grant_type') === 'authorization_code') {
      const grant = this.codes.get(form.get('code') ?? '');
      // A code works once, only with the verifier that matches its challenge, and only for the
      // redirect uri it was issued for.
      this.codes.delete(form.get('code') ?? '');
      const verifier = form.get('code_verifier') ?? '';
      const challenge = createHash('sha256').update(verifier).digest('base64url');
      if (
        !grant ||
        grant.challenge !== challenge ||
        grant.redirectUri !== form.get('redirect_uri')
      ) {
        return send(400, { error: 'invalid_grant' });
      }
      return send(200, await this.tokens(grant.subject, grant.nonce));
    }

    if (form.get('grant_type') === 'refresh_token') {
      const old = form.get('refresh_token') ?? '';
      const subject = this.refreshTokens.get(old);
      if (!subject) return send(400, { error: 'invalid_grant' });
      const issued = await this.tokens(subject, undefined);
      if (!this.rotateRefreshTokens) {
        this.refreshTokens.delete(issued.refresh_token);
        issued.refresh_token = old;
      } else {
        this.refreshTokens.delete(old);
      }
      return send(200, { ...issued, id_token: undefined });
    }
    return send(400, { error: 'unsupported_grant_type' });
  }
}
