import { describe, expect, it, vi } from 'vitest';

import { PrismaService } from './prisma.service';

describe('PrismaService', () => {
  it('connects on module init and disconnects on destroy', async () => {
    const service = new PrismaService();
    const connect = vi.spyOn(service, '$connect').mockResolvedValue();
    const disconnect = vi.spyOn(service, '$disconnect').mockResolvedValue();

    await service.onModuleInit();
    expect(connect).toHaveBeenCalledOnce();

    await service.onModuleDestroy();
    expect(disconnect).toHaveBeenCalledOnce();
  });

  it('fails startup when the database cannot be reached', async () => {
    const service = new PrismaService();
    vi.spyOn(service, '$connect').mockRejectedValue(new Error('connection refused'));

    await expect(service.onModuleInit()).rejects.toThrow('connection refused');
  });
});
