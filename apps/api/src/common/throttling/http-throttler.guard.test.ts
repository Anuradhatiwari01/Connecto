import type { ExecutionContext } from '@nestjs/common';
import { describe, expect, it } from 'vitest';

import { HttpThrottlerGuard } from './http-throttler.guard';

describe('HttpThrottlerGuard', () => {
  it('lets WebSocket events through, because the per-IP HTTP limit does not apply to them', async () => {
    const guard = Object.create(HttpThrottlerGuard.prototype) as HttpThrottlerGuard;
    const context = { getType: () => 'ws' } as unknown as ExecutionContext;

    await expect(guard.canActivate(context)).resolves.toBe(true);
  });
});
