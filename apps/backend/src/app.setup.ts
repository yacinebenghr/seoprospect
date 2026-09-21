import { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { GlobalExceptionFilter } from './common/filters/global-exception.filter';
import { GlobalValidationPipe } from './common/pipes/global-validation.pipe';
import { LoggingInterceptor } from './common/interceptors/logging.interceptor';
import { AppConfig } from './config/configuration';

/**
 * Configuration de l'application, **partagée entre la production et les tests
 * HTTP**.
 *
 * Ce fichier existe pour une raison précise. Ces réglages — le
 * `ValidationPipe` global surtout — ne vivent pas dans `AppModule` : ils sont
 * posés sur l'instance applicative. Un test qui monte `AppModule` avec
 * `Test.createTestingModule` n'en hérite donc pas, et se retrouve à interroger
 * une application qui valide autrement que celle de production.
 *
 * Le risque n'est pas théorique. `forbidNonWhitelisted` est exactement ce qui
 * ferait rejeter en 400 la désinscription en un clic de Gmail ; un test HTTP
 * qui ne l'activerait pas passerait au vert en ne prouvant rien. Un test de
 * bout en bout qui n'exerce pas la même configuration que la production est
 * pire qu'une absence de test : il inspire une confiance qu'il ne mérite pas.
 *
 * Règle : **tout réglage applicatif global s'ajoute ici**, jamais directement
 * dans `main.ts`.
 */
export function configureApp(app: INestApplication): INestApplication {
  // Strict partout (`forbidNonWhitelisted`), sauf sur les DTOs portant
  // `@TolereChampsInconnus()` — ceux dont l'appelant n'est pas notre frontend.
  // ⚠️ Un `@UsePipes(...)` au niveau d'une route NE remplace PAS ce pipe : les
  // deux s'exécutent. C'est ce qui a fait échouer la désinscription en un clic
  // de Gmail jusqu'au 21/09 — voir le fichier du pipe.
  app.useGlobalPipes(new GlobalValidationPipe());

  app.useGlobalFilters(new GlobalExceptionFilter());
  app.useGlobalInterceptors(new LoggingInterceptor());

  return app;
}

/**
 * CORS — séparé de {@link configureApp} parce qu'il n'a de sens que face à un
 * navigateur. Les tests HTTP appellent l'application sans origine ; les y
 * soumettre n'ajouterait rien et ferait dépendre le jeu de tests d'une
 * variable d'environnement de déploiement.
 */
export function configureCors(app: INestApplication): void {
  const config = app.get(ConfigService<AppConfig>);
  const corsOrigin = config.get('cors', { infer: true })?.origin ?? 'http://localhost:3000';

  app.enableCors({
    origin: [corsOrigin, 'http://localhost:3000'],
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Webhook-Secret'],
  });
}
