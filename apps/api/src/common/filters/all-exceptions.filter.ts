import { STATUS_CODES } from 'node:http';

import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import type { ApiErrorBody } from '@connecto/shared';
import { Logger } from 'nestjs-pino';

interface RequestWithId {
  id?: unknown;
  raw?: { id?: unknown };
}

/** Request id set by pino-http (raw request) or Fastify (request). */
function readRequestId(request: RequestWithId): string | undefined {
  const id = request.raw?.id ?? request.id;
  return typeof id === 'string' ? id : undefined;
}

function toBody(exception: unknown): ApiErrorBody {
  if (!(exception instanceof HttpException)) {
    return {
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      error: 'Internal Server Error',
      message: 'Something went wrong. Please try again.',
    };
  }

  const statusCode = exception.getStatus();
  const response = exception.getResponse();
  // Exceptions built without a body, such as `new UnauthorizedException()`, carry no
  // `error` label. Use the standard reason phrase so every status reads the same way.
  const error =
    typeof response === 'object' && 'error' in response
      ? String(response.error)
      : (STATUS_CODES[statusCode] ?? exception.name);

  // ValidationPipe reports one message per failed rule as an array.
  const rawMessage =
    typeof response === 'object' && 'message' in response ? response.message : exception.message;
  if (Array.isArray(rawMessage)) {
    return {
      statusCode,
      error,
      message: 'Request validation failed.',
      details: rawMessage.map((message) => ({ message: String(message) })),
    };
  }

  return { statusCode, error, message: String(rawMessage) };
}

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  constructor(
    private readonly httpAdapterHost: HttpAdapterHost,
    private readonly logger: Logger,
  ) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    const { httpAdapter } = this.httpAdapterHost;
    const context = host.switchToHttp();
    const body = toBody(exception);
    const requestId = readRequestId(context.getRequest<RequestWithId>());

    if (body.statusCode >= HttpStatus.INTERNAL_SERVER_ERROR) {
      // Unexpected failures are logged with the stack; the client never sees it.
      this.logger.error({ err: exception, requestId }, 'Unhandled exception');
    }

    httpAdapter.reply(context.getResponse(), { ...body, requestId }, body.statusCode);
  }
}
