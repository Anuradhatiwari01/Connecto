import {
  createLocalJWKSet,
  exportJWK,
  generateKeyPair,
  SignJWT,
  type JWK,
  type JWTVerifyGetKey,
} from 'jose';

export const TEST_ISSUER = 'https://idp.test/';
export const TEST_AUDIENCE = 'connecto-api';
export const TEST_ORG_ID = '0192f6a0-0000-7000-8000-000000000001';
export const TEST_KEY_ID = 'test-key';

export interface SignOptions {
  /** Claims merged over the valid defaults. Set a claim to `undefined` to omit it. */
  claims?: Record<string, unknown>;
  /** Anything `setExpirationTime` accepts, for example '-1m' for already expired. */
  expiresAt?: string | number;
  /** Anything `setNotBefore` accepts, for example '10m' for not yet valid. */
  notBefore?: string | number;
}

export interface TestIdp {
  /** Key set the verifier should trust. Replaces the remote JWKS lookup in tests. */
  jwks: JWTVerifyGetKey;
  /** Public half, for serving from a fake JWKS endpoint. */
  publicJwk: JWK;
  sign(options?: SignOptions): Promise<string>;
}

/** A throwaway identity provider: a locally generated key pair and a token signer. */
export async function createTestIdp(alg = 'RS256'): Promise<TestIdp> {
  const { publicKey, privateKey } = await generateKeyPair(alg);
  const publicJwk = { ...(await exportJWK(publicKey)), kid: TEST_KEY_ID, alg, use: 'sig' };

  return {
    jwks: createLocalJWKSet({ keys: [publicJwk] }),
    publicJwk,
    async sign({ claims = {}, expiresAt = '5m', notBefore }: SignOptions = {}) {
      const jwt = new SignJWT({
        sub: 'idp|user-1',
        iss: TEST_ISSUER,
        aud: TEST_AUDIENCE,
        org_id: TEST_ORG_ID,
        role: 'participant',
        ...claims,
      })
        .setProtectedHeader({ alg, kid: TEST_KEY_ID })
        .setIssuedAt()
        .setExpirationTime(expiresAt);
      if (notBefore !== undefined) {
        jwt.setNotBefore(notBefore);
      }
      return jwt.sign(privateKey);
    },
  };
}
