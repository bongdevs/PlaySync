import 'reflect-metadata';

import { Logger } from '@nestjs/common';
import { HttpAdapterHost, NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { getApiConfig } from '@playsync/config';
import { createErrorReporter } from '@playsync/config/monitoring';
import cookieParser from 'cookie-parser';
import type { NextFunction, Request, Response } from 'express';

import { AppModule } from './app.module.js';
import { ReportingExceptionFilter } from './monitoring/reporting-exception.filter.js';

async function bootstrap(): Promise<void> {
  const config = getApiConfig();
  const app = await NestFactory.create(AppModule);
  const logger = new Logger('Bootstrap');
  const reportError = createErrorReporter({
    service: 'playsync-api',
    release: config.monitoring.release,
    environment: config.nodeEnv,
    webhookUrl: config.monitoring.errorReportWebhookUrl,
  });
  process.on('unhandledRejection', (reason) => reportError(reason, { kind: 'unhandledRejection' }));
  app.useGlobalFilters(
    new ReportingExceptionFilter(reportError, app.get(HttpAdapterHost).httpAdapter),
  );

  app.use(cookieParser());
  app.use((_request: Request, response: Response, next: NextFunction) => {
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('X-Frame-Options', 'DENY');
    response.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    response.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    response.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    next();
  });
  app.enableCors({
    credentials: true,
    origin: config.allowedOrigins,
  });
  app.enableShutdownHooks();

  const openApiConfig = new DocumentBuilder()
    .setTitle('PlaySync API')
    .setDescription('PlaySync local foundation and health API')
    .setVersion('0.1.0')
    .build();
  SwaggerModule.setup('docs', app, SwaggerModule.createDocument(app, openApiConfig));

  await app.listen(config.port, config.host);
  logger.log(`API listening at ${config.apiUrl}`);
}

void bootstrap();
