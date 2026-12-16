import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';

export const OPENAPI_PATH = 'docs';

/**
 * Serves Swagger UI at /docs and the raw spec at /docs-json. The spec is the
 * API contract and the source for the typed web client.
 */
export function setupOpenApi(app: NestFastifyApplication): void {
  const config = new DocumentBuilder()
    .setTitle('Connecto API')
    .setDescription('Control plane for Connecto video consultations.')
    .setVersion('0.1.0')
    .addBearerAuth()
    .build();

  SwaggerModule.setup(OPENAPI_PATH, app, SwaggerModule.createDocument(app, config));
}
