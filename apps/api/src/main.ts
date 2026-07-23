import 'reflect-metadata';

import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { getApiConfig } from '@playsync/config';
import cookieParser from 'cookie-parser';

import { AppModule } from './app.module.js';

async function bootstrap(): Promise<void> {
  const config = getApiConfig();
  const app = await NestFactory.create(AppModule);
  const logger = new Logger('Bootstrap');

  app.use(cookieParser());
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
