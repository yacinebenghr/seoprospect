import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AppModule } from './app.module';
import { GlobalExceptionFilter } from './common/filters/global-exception.filter';
import { LoggingInterceptor } from './common/interceptors/logging.interceptor';
import { AppConfig } from './config/configuration';

async function bootstrap() {
  // rawBody: exposes req.rawBody, required to verify Stripe webhook signatures
  const app = await NestFactory.create(AppModule, { rawBody: true });

  const config = app.get(ConfigService<AppConfig>);
  const corsOrigin = config.get('cors', { infer: true })?.origin ?? 'http://localhost:3000';

  app.enableCors({
    origin: [corsOrigin, 'http://localhost:3000'],
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Webhook-Secret'],
  });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
    }),
  );

  app.useGlobalFilters(new GlobalExceptionFilter());
  app.useGlobalInterceptors(new LoggingInterceptor());

  const port = config.get('port', { infer: true }) ?? 4000;
  await app.listen(port);
  console.log(`Backend running on port ${port}`);
}

void bootstrap();
