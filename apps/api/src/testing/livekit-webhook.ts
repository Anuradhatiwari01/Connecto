import { createHash } from 'node:crypto';

import { AccessToken } from 'livekit-server-sdk';

export interface WebhookPayload {
  event: string;
  room?: { name: string };
  participant?: { identity: string };
  /** Unix seconds, as LiveKit sends it. */
  createdAt: number;
}

/** Builds a webhook exactly as the LiveKit server sends it: a JSON body and a JWT over its hash. */
export async function signWebhook(
  payload: WebhookPayload,
  options: { secret?: string; body?: string } = {},
): Promise<{ body: string; authorization: string }> {
  const body = JSON.stringify({
    id: `EV_${Math.random().toString(36).slice(2)}`,
    ...payload,
    createdAt: String(payload.createdAt),
  });
  const token = new AccessToken(
    process.env.LIVEKIT_API_KEY,
    options.secret ?? process.env.LIVEKIT_API_SECRET,
  );
  token.sha256 = createHash('sha256')
    .update(options.body ?? body)
    .digest('base64');
  return { body, authorization: await token.toJwt() };
}
