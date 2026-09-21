import { INestApplication } from '@nestjs/common';
// `import * as` et non un import par défaut : le backend compile en CommonJS
// sans `esModuleInterop`, et @types/supertest utilise `export =`.
import * as request from 'supertest';
import { BaseDeTest, creerBaseDeTest } from './support/test-database';
import { postgresDisponible } from './support/postgres';
import { creerApplicationDeTest } from './support/test-app';
import { UnsubscribeService } from '@/modules/unsubscribe/unsubscribe.service';

/** Voir `support/global-setup.ts` : lu à la construction de l'arbre des tests. */
const si = postgresDisponible() ? it : it.skip;

/**
 * ⚑ Le test que cette session devait écrire.
 *
 * La désinscription en un clic (RFC 8058) n'était jusqu'ici validée que **par
 * lecture du code**. Or c'est le seul chemin du produit dont l'appelant est un
 * tiers dont on ne maîtrise rien : Gmail poste, de lui-même, un formulaire
 * `List-Unsubscribe=One-Click` que le `ValidationPipe` global — en
 * `forbidNonWhitelisted` — rejetterait en 400. La désinscription automatique
 * échouerait alors chez le plus gros fournisseur du marché, sans aucun signal
 * : ni erreur côté produit, ni retour du destinataire. Elle se solderait par
 * des plaintes pour spam, c'est-à-dire par la réputation de l'expéditeur.
 *
 * La surcharge du pipe au niveau de la route est écrite pour ça. Ces tests la
 * vérifient contre une vraie requête HTTP — la seule façon de la prouver.
 */
describe('Désinscription publique (HTTP)', () => {
  let app: INestApplication;
  let base: BaseDeTest;

  const EMAIL_PROSPECT = 'prospect@exemple.fr';

  /** Crée un compte, puis un jeton de désinscription pour un prospect. */
  async function jetonPour(emailProspect = EMAIL_PROSPECT): Promise<string> {
    const inscription = await request(app.getHttpServer())
      .post('/auth/signup')
      .send({ email: 'expediteur@test.local', password: 'MotDePasse123!', fullName: 'Agence Test' })
      .expect(201);

    const service = app.get(UnsubscribeService);
    const destinataire = await service.issueToken(inscription.body.user.id, emailProspect);
    return destinataire.unsubscribeToken;
  }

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

  describe('GET /unsubscribe/:token — la page avant le clic', () => {
    si('décrit la cible sans authentification', async () => {
      const token = await jetonPour();
      const reponse = await request(app.getHttpServer()).get(`/unsubscribe/${token}`).expect(200);

      expect(reponse.body).toEqual({
        email: EMAIL_PROSPECT,
        senderName: 'Agence Test',
        alreadyUnsubscribed: false,
      });
    });

    si('ne désinscrit personne — consulter un lien n’est pas cliquer', async () => {
      // Un antivirus qui pré-charge les liens d'un email ne doit pas décider à
      // la place du destinataire. C'est toute la raison d'être du POST.
      const token = await jetonPour();
      await request(app.getHttpServer()).get(`/unsubscribe/${token}`).expect(200);
      await request(app.getHttpServer()).get(`/unsubscribe/${token}`).expect(200);

      const apres = await request(app.getHttpServer()).get(`/unsubscribe/${token}`).expect(200);
      expect(apres.body.alreadyUnsubscribed).toBe(false);
    });

    si('répond 404 sur un jeton inconnu', async () => {
      await jetonPour();
      await request(app.getHttpServer()).get('/unsubscribe/jeton-qui-nexiste-pas').expect(404);
    });

    si('ne divulgue rien de plus que l’adresse et l’expéditeur', async () => {
      const token = await jetonPour();
      const reponse = await request(app.getHttpServer()).get(`/unsubscribe/${token}`).expect(200);

      // Le porteur du jeton est un inconnu : le lien a pu être transféré.
      expect(Object.keys(reponse.body).sort()).toEqual(['alreadyUnsubscribed', 'email', 'senderName']);
      expect(JSON.stringify(reponse.body)).not.toContain('expediteur@test.local');
    });
  });

  describe('POST /unsubscribe/:token — la désinscription', () => {
    si('désinscrit depuis la page publique, avec un motif', async () => {
      const token = await jetonPour();
      const reponse = await request(app.getHttpServer())
        .post(`/unsubscribe/${token}`)
        .send({ reason: 'Pas intéressé' })
        .expect(200);

      expect(reponse.body).toMatchObject({ email: EMAIL_PROSPECT, newlyUnsubscribed: true });

      const apres = await request(app.getHttpServer()).get(`/unsubscribe/${token}`).expect(200);
      expect(apres.body.alreadyUnsubscribed).toBe(true);
    });

    si('accepte un corps vide (bouton sans motif)', async () => {
      const token = await jetonPour();
      await request(app.getHttpServer()).post(`/unsubscribe/${token}`).expect(200);
    });

    si('est idempotente : un second clic ne rejoue rien', async () => {
      const token = await jetonPour();
      const premier = await request(app.getHttpServer()).post(`/unsubscribe/${token}`).expect(200);
      const second = await request(app.getHttpServer()).post(`/unsubscribe/${token}`).expect(200);

      expect(premier.body.newlyUnsubscribed).toBe(true);
      // La date d'origine fait foi en cas de contestation : elle ne doit pas
      // être réécrite par un re-clic ou un pré-chargement.
      expect(second.body.newlyUnsubscribed).toBe(false);
    });

    si('répond 404 sur un jeton inconnu', async () => {
      await jetonPour();
      await request(app.getHttpServer()).post('/unsubscribe/jeton-qui-nexiste-pas').expect(404);
    });
  });

  /**
   * ⚑ Le cœur du fichier. Ces requêtes imitent ce que Gmail, Outlook et Yahoo
   * envoient réellement quand l'utilisateur clique sur « Se désabonner » dans
   * l'interface du client mail (RFC 8058) : un POST
   * `application/x-www-form-urlencoded` portant `List-Unsubscribe=One-Click`,
   * un champ qui n'est pas le nôtre.
   */
  describe('⚑ Désinscription en un clic du client mail (RFC 8058)', () => {
    si('accepte le POST One-Click de Gmail et désinscrit réellement', async () => {
      const token = await jetonPour();

      await request(app.getHttpServer())
        .post(`/unsubscribe/${token}`)
        .type('form')
        .send('List-Unsubscribe=One-Click')
        .expect(200);

      // Le 200 ne suffit pas : ce qui compte est que la garde d'envoi refuse
      // désormais cette adresse. Un 200 sur une désinscription qui n'aurait
      // rien enregistré serait le pire des deux mondes.
      const apres = await request(app.getHttpServer()).get(`/unsubscribe/${token}`).expect(200);
      expect(apres.body.alreadyUnsubscribed).toBe(true);
    });

    si('accepte le même POST en JSON (clients qui s’écartent de la RFC)', async () => {
      const token = await jetonPour();
      await request(app.getHttpServer())
        .post(`/unsubscribe/${token}`)
        .send({ 'List-Unsubscribe': 'One-Click' })
        .expect(200);
    });

    si('ignore le champ étranger plutôt que de le stocker comme motif', async () => {
      const token = await jetonPour();
      const reponse = await request(app.getHttpServer())
        .post(`/unsubscribe/${token}`)
        .type('form')
        .send('List-Unsubscribe=One-Click')
        .expect(200);

      expect(reponse.body.newlyUnsubscribed).toBe(true);
      // `whitelist` reste actif : le champ est retiré, pas refusé.
      expect(JSON.stringify(reponse.body)).not.toContain('One-Click');
    });

    /**
     * Le contrôle inverse, sans lequel le précédent ne prouve rien : si le
     * `ValidationPipe` global n'était pas en `forbidNonWhitelisted`, le test
     * One-Click passerait aussi sur une application bien plus permissive que
     * la vraie. Celui-ci atteste que la règle globale **est bien stricte**, et
     * donc que la surcharge de la route sert réellement à quelque chose.
     */
    si('…alors que la même largesse est refusée ailleurs (400)', async () => {
      await request(app.getHttpServer())
        .post('/auth/login')
        .send({ email: 'expediteur@test.local', password: 'MotDePasse123!', 'List-Unsubscribe': 'One-Click' })
        .expect(400);
    });

    si('refuse tout de même un motif absurdement long (le DTO reste appliqué)', async () => {
      const token = await jetonPour();
      await request(app.getHttpServer())
        .post(`/unsubscribe/${token}`)
        .send({ reason: 'x'.repeat(1001) })
        .expect(400);
    });
  });
});
