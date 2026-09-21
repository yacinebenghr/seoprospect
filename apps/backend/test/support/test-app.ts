import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { SchedulerRegistry } from '@nestjs/schedule';
import { ThrottlerStorage } from '@nestjs/throttler';
import { AppModule } from '@/app.module';
import { configureApp } from '@/app.setup';
import { BaseDeTest } from './test-database';

/**
 * Monte l'application NestJS **complète** contre une base jetable.
 *
 * Ce que ce harnais garantit, et qui fait toute la valeur des tests HTTP :
 * l'application testée est configurée par `configureApp`, c'est-à-dire
 * exactement comme celle de production. Un test qui monterait `AppModule` nu
 * n'aurait pas le `ValidationPipe` global, donc pas `forbidNonWhitelisted` —
 * et laisserait passer des charges utiles que la production refuse. Il
 * passerait au vert en ne prouvant rien.
 */
export async function creerApplicationDeTest(base: BaseDeTest): Promise<INestApplication> {
  // Lu par la factory TypeORM d'AppModule au moment de la compilation du
  // module — donc à poser avant `Test.createTestingModule().compile()`.
  process.env['DATABASE_URL'] = base.url;

  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    /**
     * La limitation de débit est désactivée, et c'est assumé : l'inscription
     * est plafonnée à 3/min par IP, ce qui rendrait tout jeu de tests créant
     * plusieurs comptes dépendant de l'horloge, donc instable. Ce que ces
     * tests vérifient, c'est le comportement métier des routes ; le
     * plafonnement se teste à part, sur une route unique, si le besoin s'en
     * fait sentir. ⚠️ Ne pas en déduire que les routes ne sont pas limitées en
     * production — elles le sont.
     */
    .overrideProvider(ThrottlerStorage)
    .useValue(compteurJamaisAtteint())
    .compile();

  const app = moduleRef.createNestApplication({ rawBody: true });
  configureApp(app);
  await app.init();

  arreterLesTachesPlanifiees(app);

  return app;
}

/**
 * Compteur de débit qui ne compte jamais : `totalHits: 0` à chaque appel, donc
 * jamais de 429.
 *
 * ## Pourquoi cette porte d'entrée-là
 *
 * Deux tentatives plus directes ne fonctionnent pas, et **échouent en
 * silence** — c'est ce qui rend le piège coûteux :
 *   - `overrideGuard(ThrottlerGuard)` : le garde est déclaré dans `AppModule`
 *     sous `{ provide: APP_GUARD, useClass: ThrottlerGuard }`. Son jeton est
 *     donc `APP_GUARD`, et la surcharge par classe ne trouve rien à remplacer.
 *   - `overrideProvider(APP_GUARD)` : Nest enveloppe les « enhancers » à
 *     l'initialisation, la surcharge n'atteint pas l'instance utilisée.
 * Dans les deux cas, aucune erreur : la campagne part simplement en 429 à
 * partir de la troisième inscription.
 *
 * Le magasin, lui, est un fournisseur ordinaire, injecté dans le garde : le
 * remplacer marche. Le garde lui-même, ses décorateurs `@Throttle` et sa
 * logique restent ceux de production — seul le comptage est neutralisé.
 *
 * ## Pourquoi neutraliser
 *
 * L'inscription est plafonnée à 3/min par IP. Un jeu de tests qui crée
 * plusieurs comptes dépendrait donc de l'horloge : instable par construction.
 * ⚠️ Ne pas en déduire que les routes ne sont pas limitées en production —
 * elles le sont.
 */
function compteurJamaisAtteint(): ThrottlerStorage {
  return {
    increment: async () => ({
      totalHits: 0,
      timeToExpire: 0,
      isBlocked: false,
      timeToBlockExpire: 0,
    }),
  };
}

/**
 * Coupe les tâches planifiées (relances, faucheur d'audits orphelins…).
 *
 * `ScheduleModule.forRoot()` les démarre dès l'initialisation. Les laisser
 * tourner ferait modifier la base **pendant** les assertions, au gré d'une
 * horloge : la définition même d'un test intermittent. Elles ont chacune leurs
 * propres tests unitaires, où leur déclenchement est explicite.
 */
function arreterLesTachesPlanifiees(app: INestApplication): void {
  const registre = app.get(SchedulerRegistry, { strict: false });
  for (const [, tache] of registre.getCronJobs()) {
    void tache.stop();
  }
  for (const [nom] of registre.getIntervals()) {
    registre.deleteInterval(nom);
  }
  for (const [nom] of registre.getTimeouts()) {
    registre.deleteTimeout(nom);
  }
}
