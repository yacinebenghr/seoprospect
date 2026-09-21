import { INestApplication } from '@nestjs/common';
// `import * as` et non un import par défaut : le backend compile en CommonJS
// sans `esModuleInterop`, et @types/supertest utilise `export =`.
import * as request from 'supertest';
import { BaseDeTest, creerBaseDeTest } from './support/test-database';
import { postgresDisponible } from './support/postgres';
import { creerApplicationDeTest } from './support/test-app';

/**
 * ⚠️ Lu ici, à la construction de l'arbre des tests, et non dans un
 * `beforeAll` : Jest choisit entre `it` et `it.skip` avant d'exécuter le
 * moindre `beforeAll`. Voir `support/global-setup.ts`.
 */
const si = postgresDisponible() ? it : it.skip;

/**
 * Premiers tests au niveau HTTP du projet.
 *
 * Les 290 tests existants s'arrêtent tous sous le contrôleur : ils appellent
 * les services directement. Tout ce qui se passe *au-dessus* — pipe de
 * validation, DTO, garde JWT, sérialisation de la réponse, contraintes réelles
 * de PostgreSQL — n'était donc couvert par rien. C'est l'explication
 * structurelle du bug DISCOVERY : une valeur d'enum acceptée par TypeScript et
 * refusée par la base, invisible à tout étage testé.
 *
 * Ces tests exercent l'application montée comme en production
 * (cf. `configureApp`), contre un vrai PostgreSQL migré par les vraies
 * migrations.
 */
describe('Authentification (HTTP)', () => {
  let app: INestApplication;
  let base: BaseDeTest;

  const MOT_DE_PASSE = 'MotDePasse123!';
  const compte = (suffixe: string) => ({
    email: `${suffixe}@test.local`,
    password: MOT_DE_PASSE,
    fullName: `Testeur ${suffixe}`,
  });

  beforeAll(async () => {
    if (!postgresDisponible()) return;
    base = await creerBaseDeTest();
    app = await creerApplicationDeTest(base);
  });

  afterAll(async () => {
    if (app) await app.close();
    if (base) await base.detruire();
  });

  beforeEach(async () => {
    if (base) await base.vider();
  });

  describe('POST /auth/signup', () => {
    si('crée un compte et renvoie un jeton exploitable', async () => {
      const reponse = await request(app.getHttpServer()).post('/auth/signup').send(compte('alice')).expect(201);

      expect(reponse.body).toMatchObject({
        accessToken: expect.any(String),
        user: { email: 'alice@test.local', fullName: 'Testeur alice' },
      });

      // Le jeton doit réellement ouvrir une route protégée — c'est ce qu'aucun
      // test sous le contrôleur ne pouvait vérifier (la garde JWT, la stratégie
      // Passport et la signature ne sont exercées qu'ici).
      const moi = await request(app.getHttpServer())
        .get('/auth/me')
        .set('Authorization', `Bearer ${reponse.body.accessToken}`)
        .expect(200);
      expect(moi.body.email).toBe('alice@test.local');
    });

    si('ne renvoie JAMAIS le hachage du mot de passe ni les secrets SMTP', async () => {
      const reponse = await request(app.getHttpServer()).post('/auth/signup').send(compte('bob')).expect(201);
      const moi = await request(app.getHttpServer())
        .get('/auth/me')
        .set('Authorization', `Bearer ${reponse.body.accessToken}`)
        .expect(200);

      // Liste blanche stricte côté service ; ici on vérifie ce qui sort
      // réellement sur le réseau, après sérialisation.
      for (const interdit of ['passwordHash', 'password_hash', 'smtpPass', 'stripeCustomerId', 'resetToken']) {
        expect(moi.body).not.toHaveProperty(interdit);
        expect(reponse.body.user).not.toHaveProperty(interdit);
      }
      expect(JSON.stringify(moi.body)).not.toContain('$2');
    });

    si('normalise la casse et les espaces de l’adresse', async () => {
      await request(app.getHttpServer())
        .post('/auth/signup')
        .send({ ...compte('carole'), email: '  Carole@Test.Local  ' })
        .expect(201);

      // Enregistré en minuscules…
      const connexion = await request(app.getHttpServer())
        .post('/auth/login')
        .send({ email: 'carole@test.local', password: MOT_DE_PASSE })
        .expect(201);
      expect(connexion.body.user.email).toBe('carole@test.local');

      // …et retrouvable quelle que soit la casse saisie à la connexion.
      await request(app.getHttpServer())
        .post('/auth/login')
        .send({ email: 'CAROLE@TEST.LOCAL', password: MOT_DE_PASSE })
        .expect(201);
    });

    si('refuse une seconde inscription avec la même adresse (409)', async () => {
      await request(app.getHttpServer()).post('/auth/signup').send(compte('david')).expect(201);
      await request(app.getHttpServer()).post('/auth/signup').send(compte('david')).expect(409);
    });

    si('refuse une adresse ne différant que par la casse (index unique)', async () => {
      await request(app.getHttpServer()).post('/auth/signup').send(compte('erwan')).expect(201);
      await request(app.getHttpServer())
        .post('/auth/signup')
        .send({ ...compte('erwan'), email: 'ERWAN@test.local' })
        .expect(409);
    });

    describe('validation (ValidationPipe global)', () => {
      si.each([
        ['email invalide', { email: 'pas-une-adresse', password: MOT_DE_PASSE, fullName: 'X Y' }],
        ['mot de passe trop court', { email: 'f@test.local', password: 'court', fullName: 'X Y' }],
        ['nom trop court', { email: 'g@test.local', password: MOT_DE_PASSE, fullName: 'X' }],
        ['champ manquant', { email: 'h@test.local' }],
      ])('refuse en 400 — %s', async (_libelle, charge) => {
        await request(app.getHttpServer()).post('/auth/signup').send(charge).expect(400);
      });

      si('refuse un champ étranger (forbidNonWhitelisted)', async () => {
        // Ce contrôle n'a de sens qu'au niveau HTTP : il vérifie que la
        // configuration de main.ts est bien celle qu'on teste. Sans lui, on
        // testerait une application plus permissive que la vraie.
        await request(app.getHttpServer())
          .post('/auth/signup')
          .send({ ...compte('ingrid'), isAdmin: true })
          .expect(400);
      });

      si('refuse un mot de passe dépassant 72 octets plutôt que de le tronquer', async () => {
        // 24 emojis : 24 caractères, 96 octets. bcrypt en ignorerait 24.
        await request(app.getHttpServer())
          .post('/auth/signup')
          .send({ ...compte('jules'), password: '🙂'.repeat(24) })
          .expect(400);
      });

      si('accepte exactement 72 octets', async () => {
        await request(app.getHttpServer())
          .post('/auth/signup')
          .send({ ...compte('karim'), password: 'a'.repeat(72) })
          .expect(201);
      });
    });
  });

  describe('POST /auth/login', () => {
    si('ouvre une session avec les bons identifiants', async () => {
      await request(app.getHttpServer()).post('/auth/signup').send(compte('laura')).expect(201);
      const reponse = await request(app.getHttpServer())
        .post('/auth/login')
        .send({ email: 'laura@test.local', password: MOT_DE_PASSE })
        .expect(201);
      expect(reponse.body.accessToken).toEqual(expect.any(String));
    });

    si.each([
      ['mot de passe incorrect', 'laura@test.local', 'MauvaisMotDePasse1!'],
      ['compte inexistant', 'personne@test.local', MOT_DE_PASSE],
    ])('refuse en 401 — %s', async (_libelle, email, password) => {
      await request(app.getHttpServer()).post('/auth/signup').send(compte('laura')).expect(201);
      const reponse = await request(app.getHttpServer()).post('/auth/login').send({ email, password }).expect(401);

      // Même message dans les deux cas : distinguer « compte inconnu » de
      // « mot de passe faux » permettrait d'énumérer les comptes existants.
      expect(reponse.body.message).toBe('Email ou mot de passe incorrect.');
    });
  });

  describe('Routes protégées', () => {
    si.each([
      ['sans en-tête Authorization', undefined],
      ['avec un jeton inventé', 'Bearer ceci.nest.pas.un.jeton'],
      ['avec un schéma inconnu', 'Basic YWxpY2U6c2VjcmV0'],
    ])('GET /auth/me répond 401 — %s', async (_libelle, entete) => {
      const requete = request(app.getHttpServer()).get('/auth/me');
      if (entete) requete.set('Authorization', entete);
      await requete.expect(401);
    });
  });

  describe('POST /auth/change-password', () => {
    si('change le mot de passe, et l’ancien cesse aussitôt de fonctionner', async () => {
      const inscription = await request(app.getHttpServer()).post('/auth/signup').send(compte('manon')).expect(201);
      const jeton = inscription.body.accessToken as string;
      const NOUVEAU = 'NouveauMotDePasse456!';

      await request(app.getHttpServer())
        .post('/auth/change-password')
        .set('Authorization', `Bearer ${jeton}`)
        .send({ currentPassword: MOT_DE_PASSE, newPassword: NOUVEAU })
        // 204 et non 201 : la route porte @HttpCode(NO_CONTENT).
        .expect(204);

      await request(app.getHttpServer())
        .post('/auth/login')
        .send({ email: 'manon@test.local', password: NOUVEAU })
        .expect(201);

      await request(app.getHttpServer())
        .post('/auth/login')
        .send({ email: 'manon@test.local', password: MOT_DE_PASSE })
        .expect(401);
    });

    si('refuse si le mot de passe actuel est faux', async () => {
      const inscription = await request(app.getHttpServer()).post('/auth/signup').send(compte('nadia')).expect(201);
      await request(app.getHttpServer())
        .post('/auth/change-password')
        .set('Authorization', `Bearer ${inscription.body.accessToken}`)
        .send({ currentPassword: 'PasLeBon123!', newPassword: 'NouveauMotDePasse456!' })
        .expect(400);
    });
  });

  describe('Réinitialisation de mot de passe', () => {
    si('ne révèle pas si l’adresse existe (200 dans les deux cas)', async () => {
      await request(app.getHttpServer()).post('/auth/signup').send(compte('olivier')).expect(201);
      await request(app.getHttpServer()).post('/auth/forgot-password').send({ email: 'olivier@test.local' }).expect(201);
      await request(app.getHttpServer()).post('/auth/forgot-password').send({ email: 'fantome@test.local' }).expect(201);
    });

    si('refuse un jeton de réinitialisation invalide', async () => {
      await request(app.getHttpServer())
        .post('/auth/reset-password')
        .send({ token: 'jeton-inventé', password: 'NouveauMotDePasse456!' })
        .expect(400);
    });
  });
});
