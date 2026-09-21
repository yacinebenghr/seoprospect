import { NestFactory } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { AppModule } from './app.module';
import { configureApp, configureCors } from './app.setup';
import { AppConfig } from './config/configuration';

async function bootstrap() {
  // rawBody: exposes req.rawBody, required to verify Stripe webhook signatures
  const app = await NestFactory.create(AppModule, { rawBody: true });

  configureCors(app);
  // ⚠️ Les réglages applicatifs globaux vivent dans app.setup.ts, pour que les
  // tests HTTP exercent exactement la même configuration. Ne rien ajouter ici.
  configureApp(app);

  const config = app.get(ConfigService<AppConfig>);
  const port = config.get('port', { infer: true }) ?? 4000;
  await app.listen(port);
  console.log(`Backend running on port ${port}`);
}

void bootstrap();
