import type { ArgumentsHost } from '@nestjs/common';
import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import type { HttpAdapterHost } from '@nestjs/core';
import type { Logger } from 'nestjs-pino';
import { describe, expect, it, vi } from 'vitest';

import { AllExceptionsFilter } from './all-exceptions.filter';

function setup(request: Record<string, unknown> = { raw: { id: 'req-12345678' } }) {
  const reply = vi.fn();
  const error = vi.fn();
  const response = { response: true };
  const host = {
    switchToHttp: () => ({ getRequest: () => request, getResponse: () => response }),
  } as unknown as ArgumentsHost;
  const filter = new AllExceptionsFilter(
    { httpAdapter: { reply } } as unknown as HttpAdapterHost,
    { error } as unknown as Logger,
  );
  return { filter, host, reply, error, response };
}

describe('AllExceptionsFilter', () => {
  it('returns the typed error shape for an HTTP exception', () => {
    const { filter, host, reply, error, response } = setup();
    filter.catch(new NotFoundException('Meeting not found'), host);

    expect(reply).toHaveBeenCalledWith(
      response,
      {
        statusCode: 404,
        error: 'Not Found',
        message: 'Meeting not found',
        requestId: 'req-12345678',
      },
      404,
    );
    expect(error).not.toHaveBeenCalled();
  });

  it.each([
    [new UnauthorizedException(), 'Unauthorized'],
    [new ForbiddenException(), 'Forbidden'],
  ])('labels a body-less %o with the standard reason phrase', (exception, label) => {
    const { filter, host, reply } = setup();
    filter.catch(exception, host);

    expect(reply.mock.calls[0]?.[1]).toMatchObject({ error: label, message: label });
  });

  it('lists validation failures as details', () => {
    const { filter, host, reply } = setup();
    filter.catch(new BadRequestException(['title must be a string', 'when must be a date']), host);

    expect(reply.mock.calls[0]?.[1]).toMatchObject({
      statusCode: 400,
      message: 'Request validation failed.',
      details: [{ message: 'title must be a string' }, { message: 'when must be a date' }],
    });
  });

  it('hides the cause of an unexpected error but logs it', () => {
    const { filter, host, reply, error } = setup();
    const failure = new Error('connect ECONNREFUSED db.internal:5432 password=hunter2');
    filter.catch(failure, host);

    const [, body, status] = reply.mock.calls[0] ?? [];
    expect(status).toBe(500);
    expect(JSON.stringify(body)).not.toContain('hunter2');
    expect(body).toMatchObject({ statusCode: 500, error: 'Internal Server Error' });
    expect(error).toHaveBeenCalledWith(
      { err: failure, requestId: 'req-12345678' },
      'Unhandled exception',
    );
  });

  it('falls back to the framework request id', () => {
    const { filter, host, reply } = setup({ id: 'fastify-id-1' });
    filter.catch(new NotFoundException(), host);
    expect(reply.mock.calls[0]?.[1]).toMatchObject({ requestId: 'fastify-id-1' });
  });
});
