import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';
import {
  ProspectMailerService,
  RecipientUnsubscribedError,
  SendGridError,
  appendUnsubscribeFooter,
} from './prospect-mailer.service';
import { UnsubscribeService } from '@/modules/unsubscribe/unsubscribe.service';
import { OutreachRecipient } from '@/database/entities/outreach-recipient.entity';
import { User } from '@/database/entities/user.entity';
import { AppConfig } from '@/config/configuration';

jest.mock('nodemailer', () => ({ createTransport: jest.fn() }));
const mockedNodemailer = nodemailer as jest.Mocked<typeof nodemailer>;

/**
 * ⚑ ZONE CRITIQUE — CONFORMITÉ.
 *
 * ProspectMailerService est le point de passage unique de TOUS les emails de
 * prospection : l'email initial (OutreachService) et les trois relances
 * automatiques (DirectProcessorService). C'est le seul endroit du produit où
 * la garde de désinscription peut être posée sans pouvoir être contournée.
 *
 * Ce qui se joue dans cette spec n'est pas du confort : une seule fuite — un
 * email parti vers quelqu'un qui s'est désinscrit — et c'est la conformité du
 * CLIENT qui tombe (RGPD art. 21), avec son domaine d'envoi. Les tests
 * ci-dessous verrouillent donc trois choses, dans cet ordre d'importance :
 *   1. rien ne part vers un désinscrit, par AUCUN transport ;
 *   2. tout ce qui part porte un lien de désinscription et les en-têtes
 *      `List-Unsubscribe` ;
 *   3. le lien est le MÊME d'un email à l'autre pour un même prospect.
 */
describe('ProspectMailerService', () => {
  const TO = 'contact@boulangerie-martin.fr';
  const USER_ID = 'user-1';
  const TOKEN = 'a'.repeat(64);
  const FRONTEND_URL = 'https://app.seoprospect.fr';
  const UNSUB_URL = `${FRONTEND_URL}/unsubscribe/${TOKEN}`;
  const PRIVACY_URL = `${FRONTEND_URL}/confidentialite`;

  let unsubscribeService: {
    isUnsubscribed: jest.Mock;
    issueToken: jest.Mock;
    buildUnsubscribeUrl: jest.Mock;
  };
  let config: { get: jest.Mock };
  let configValues: Record<string, unknown>;
  let service: ProspectMailerService;

  function aUser(overrides: Partial<User> = {}): User {
    return {
      id: USER_ID,
      smtpHost: null,
      smtpPort: null,
      smtpUser: null,
      smtpPass: null,
      smtpFrom: null,
      ...overrides,
    } as User;
  }

  const anEmail = (user: User | null = aUser()) => ({
    user,
    to: TO,
    subject: 'Votre visibilité Google',
    body: 'Bonjour,\n\nJ’ai regardé votre site.\n\nMarc',
  });

  const withSmtp = () =>
    aUser({
      smtpHost: 'smtp.exemple.fr',
      smtpPort: 587,
      smtpUser: 'moi@exemple.fr',
      smtpPass: 'secret',
      smtpFrom: 'contact@exemple.fr',
    });

  /** Ce que le service passe réellement à nodemailer. */
  interface SentMail {
    from: string;
    to: string;
    subject: string;
    text: string;
    headers: Record<string, string>;
  }

  /** Installe un transport SMTP factice et rend son `sendMail`. */
  function mockSmtp() {
    const sendMail = jest.fn(async (_options: SentMail) => ({ messageId: '<abc@exemple.fr>' }));
    const close = jest.fn();
    mockedNodemailer.createTransport.mockReturnValue({ sendMail, close } as never);
    return { sendMail, close };
  }

  /** Configure SendGrid et intercepte fetch ; rend la charge utile postée. */
  function mockSendGrid(ok = true, status = 202) {
    configValues['sendgrid'] = { apiKey: 'SG.key', fromEmail: 'envoi@seoprospect.fr' };
    const fetchMock = jest.fn(async (_url: string, _init: { body: string }) => ({
      ok,
      status,
      headers: { get: () => 'sg-msg-1' },
      text: async () => (ok ? '' : 'quota exceeded'),
    }));
    global.fetch = fetchMock as unknown as typeof fetch;
    return {
      payload: (): {
        content: Array<{ value: string }>;
        headers: Record<string, string>;
      } => JSON.parse(fetchMock.mock.calls[0][1].body),
    };
  }

  beforeEach(() => {
    jest.clearAllMocks();

    unsubscribeService = {
      isUnsubscribed: jest.fn(async () => false),
      issueToken: jest.fn(async () => ({ unsubscribeToken: TOKEN }) as OutreachRecipient),
      buildUnsubscribeUrl: jest.fn(() => UNSUB_URL),
    };
    // Mock de configuration sensible à la CLÉ, et non un `mockReturnValue`
    // global : le service lit à la fois `sendgrid` (un objet) et `frontendUrl`
    // (une chaîne). Une valeur unique rendue pour toutes les clés ferait passer
    // l'objet SendGrid là où une URL est attendue — un faux vert, ou un crash
    // sans rapport avec le comportement testé.
    configValues = { frontendUrl: FRONTEND_URL };
    // Aucun provider par défaut → mode simulation, aucun appel réseau.
    config = { get: jest.fn((key: string) => configValues[key]) };

    service = new ProspectMailerService(
      config as unknown as ConfigService<AppConfig>,
      unsubscribeService as unknown as UnsubscribeService,
    );
  });

  describe('⚑ garde de désinscription', () => {
    it.each([
      ['simulation (aucun provider)', () => undefined],
      ['SendGrid', () => mockSendGrid()],
      ['SMTP personnalisé', () => mockSmtp()],
    ])('refuse l’envoi vers un désinscrit — transport %s', async (_label, arrange) => {
      arrange();
      unsubscribeService.isUnsubscribed.mockResolvedValue(true);

      await expect(service.send(anEmail(withSmtp()))).rejects.toThrow(RecipientUnsubscribedError);
    });

    it('ne touche à AUCUN transport quand le destinataire est désinscrit', async () => {
      const { sendMail } = mockSmtp();
      const fetchSpy = jest.fn();
      global.fetch = fetchSpy as unknown as typeof fetch;
      unsubscribeService.isUnsubscribed.mockResolvedValue(true);

      await expect(service.send(anEmail(withSmtp()))).rejects.toThrow(RecipientUnsubscribedError);

      expect(sendMail).not.toHaveBeenCalled();
      expect(fetchSpy).not.toHaveBeenCalled();
      // Aucun token émis non plus : rien ne doit être écrit pour un envoi refusé.
      expect(unsubscribeService.issueToken).not.toHaveBeenCalled();
    });

    it('vérifie la désinscription AVANT d’émettre le token (ordre, pas seulement présence)', async () => {
      const order: string[] = [];
      unsubscribeService.isUnsubscribed.mockImplementation(async () => {
        order.push('guard');
        return false;
      });
      unsubscribeService.issueToken.mockImplementation(async () => {
        order.push('token');
        return { unsubscribeToken: TOKEN } as OutreachRecipient;
      });

      await service.send(anEmail());

      expect(order).toEqual(['guard', 'token']);
    });

    it('interroge la garde sur le bon périmètre : (expéditeur, destinataire)', async () => {
      await service.send(anEmail());

      // Le périmètre est volontairement par expéditeur (voir V30) : une
      // vérification globale suspendrait les envois d'agences qui n'ont rien
      // demandé, une vérification sans userId reviendrait à ne pas en avoir.
      expect(unsubscribeService.isUnsubscribed).toHaveBeenCalledWith(USER_ID, TO);
    });

    it('laisse passer un prospect jamais contacté (absent du registre)', async () => {
      unsubscribeService.isUnsubscribed.mockResolvedValue(false);

      await expect(service.send(anEmail())).resolves.toMatchObject({ provider: 'simulated' });
    });

    it('refuse d’envoyer sans expéditeur identifiable (lead orphelin)', async () => {
      // Sans `user`, aucun périmètre de désinscription n'existe : ni garde
      // possible, ni lien à offrir au destinataire. Ne pas envoyer est la seule
      // issue correcte — surtout pas « envoyer quand même ».
      await expect(service.send(anEmail(null))).rejects.toThrow(/propriétaire du lead est introuvable/);
      expect(unsubscribeService.isUnsubscribed).not.toHaveBeenCalled();
    });
  });

  describe('lien de désinscription dans le corps', () => {
    it('SMTP : le corps envoyé contient l’URL de désinscription', async () => {
      const { sendMail } = mockSmtp();

      await service.send(anEmail(withSmtp()));

      expect(sendMail.mock.calls[0][0].text).toContain(UNSUB_URL);
      // Le message d'origine doit rester intact : le pied de page s'ajoute, il
      // ne remplace rien.
      expect(sendMail.mock.calls[0][0].text).toContain('J’ai regardé votre site.');
    });

    it('SendGrid : le corps posté contient l’URL de désinscription', async () => {
      const sg = mockSendGrid();

      await service.send(anEmail());

      expect(sg.payload().content[0].value).toContain(UNSUB_URL);
    });

    it('le lien vient du token du registre, pas d’une valeur recalculée à l’envoi', async () => {
      // C'est ce qui garantit que l'email initial et les 3 relances portent le
      // MÊME lien : un token retiré à chaque envoi donnerait 4 liens distincts,
      // et un clic sur celui de l'email initial ne dirait rien des relances.
      await service.send(anEmail());

      expect(unsubscribeService.issueToken).toHaveBeenCalledWith(USER_ID, TO);
      expect(unsubscribeService.buildUnsubscribeUrl).toHaveBeenCalledWith(TOKEN);
    });
  });

  /**
   * Le lien de désinscription dit comment faire cesser les envois ; il ne dit
   * pas d'où vient l'adresse ni qui traite les données. C'est la seconde
   * question que se pose un prospect démarché à froid, et l'obligation
   * d'information de l'article 14 du RGPD y répond — le pied de page est le
   * seul endroit où elle peut tenir.
   */
  describe('lien vers la politique de confidentialité', () => {
    it('SMTP : le corps envoyé contient l’URL de la politique', async () => {
      const { sendMail } = mockSmtp();

      await service.send(anEmail(withSmtp()));

      expect(sendMail.mock.calls[0][0].text).toContain(PRIVACY_URL);
    });

    it('SendGrid : le corps posté contient l’URL de la politique', async () => {
      const sg = mockSendGrid();

      await service.send(anEmail());

      expect(sg.payload().content[0].value).toContain(PRIVACY_URL);
    });

    it('l’URL est construite sur la base publique configurée', async () => {
      configValues['frontendUrl'] = 'https://prospection.agence-x.fr';
      const { sendMail } = mockSmtp();

      await service.send(anEmail(withSmtp()));

      expect(sendMail.mock.calls[0][0].text).toContain(
        'https://prospection.agence-x.fr/confidentialite',
      );
    });

    it('absorbe un slash final dans la configuration', async () => {
      // Un `FRONTEND_URL` renseigné avec un slash produisait des `//` dans les
      // URLs composées — inoffensif pour un navigateur, mais le lien est lu par
      // des humains et recopié dans des tickets.
      configValues['frontendUrl'] = 'https://app.seoprospect.fr/';
      const { sendMail } = mockSmtp();

      await service.send(anEmail(withSmtp()));

      expect(sendMail.mock.calls[0][0].text).toContain(PRIVACY_URL);
      expect(sendMail.mock.calls[0][0].text).not.toContain('fr//');
    });

    it('le lien de confidentialité ne remplace pas celui de désinscription', async () => {
      // Garde contre la régression la plus plausible de ce pied de page :
      // ajouter le second lien en écrasant le premier.
      const { sendMail } = mockSmtp();

      await service.send(anEmail(withSmtp()));

      expect(sendMail.mock.calls[0][0].text).toContain(UNSUB_URL);
      expect(sendMail.mock.calls[0][0].text).toContain(PRIVACY_URL);
    });
  });

  describe('en-têtes List-Unsubscribe', () => {
    const expectedHeaders = {
      'List-Unsubscribe': `<${UNSUB_URL}>`,
      'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
    };

    it('SMTP : les deux en-têtes sont posés', async () => {
      const { sendMail } = mockSmtp();

      await service.send(anEmail(withSmtp()));

      expect(sendMail).toHaveBeenCalledWith(expect.objectContaining({ headers: expectedHeaders }));
    });

    it('SendGrid : les deux en-têtes sont posés', async () => {
      const sg = mockSendGrid();

      await service.send(anEmail());

      expect(sg.payload().headers).toEqual(expectedHeaders);
    });

    /**
     * `List-Unsubscribe-Post` est ce qui donne au destinataire le bouton « Se
     * désinscrire » de Gmail, à côté de « Spam ». Sans lui, il n'a que le
     * signalement — et c'est le domaine du client qui encaisse. Gmail et Yahoo
     * l'exigent depuis 2024 des expéditeurs de volume (RFC 8058).
     */
    it('annonce la désinscription en un clic, pas seulement un lien', async () => {
      const sg = mockSendGrid();

      await service.send(anEmail());

      expect(sg.payload().headers['List-Unsubscribe-Post']).toBe('List-Unsubscribe=One-Click');
    });
  });

  describe('choix du transport', () => {
    it('SMTP personnalisé prioritaire sur SendGrid', async () => {
      const { sendMail } = mockSmtp();
      mockSendGrid();

      const result = await service.send(anEmail(withSmtp()));

      expect(result).toEqual({ providerMessageId: '<abc@exemple.fr>', provider: 'smtp' });
      expect(sendMail).toHaveBeenCalled();
    });

    it('SendGrid quand aucun SMTP personnalisé', async () => {
      mockSendGrid();

      const result = await service.send(anEmail());

      expect(result).toEqual({ providerMessageId: 'sg-msg-1', provider: 'sendgrid' });
    });

    it('simulation quand rien n’est configuré', async () => {
      const result = await service.send(anEmail());

      expect(result.provider).toBe('simulated');
    });

    it('utilise smtpFrom quand il est renseigné, smtpUser sinon', async () => {
      const { sendMail } = mockSmtp();

      await service.send(anEmail(withSmtp()));
      expect(sendMail).toHaveBeenCalledWith(expect.objectContaining({ from: 'contact@exemple.fr' }));

      sendMail.mockClear();
      await service.send(anEmail(aUser({ smtpHost: 'h', smtpUser: 'moi@exemple.fr', smtpPass: 'p' })));
      expect(sendMail).toHaveBeenCalledWith(expect.objectContaining({ from: 'moi@exemple.fr' }));
    });
  });

  describe('échecs', () => {
    it('ferme le transport SMTP même quand l’envoi échoue (pas de socket fuitée)', async () => {
      const close = jest.fn();
      mockedNodemailer.createTransport.mockReturnValue({
        sendMail: jest.fn(async () => {
          throw new Error('SMTP 535 auth failed');
        }),
        close,
      } as never);

      await expect(service.send(anEmail(withSmtp()))).rejects.toThrow('SMTP 535');
      expect(close).toHaveBeenCalled();
    });

    it('une réponse SendGrid non-2xx lève une SendGridError portant le statut', async () => {
      mockSendGrid(false, 429);

      await expect(service.send(anEmail())).rejects.toMatchObject({
        name: 'SendGridError',
        status: 429,
      });
    });

    it('SendGridError se distingue d’une désinscription (l’une se réessaie, pas l’autre)', async () => {
      mockSendGrid(false, 500);

      const err = await service.send(anEmail()).catch((e: unknown) => e);

      expect(err).toBeInstanceOf(SendGridError);
      expect(err).not.toBeInstanceOf(RecipientUnsubscribedError);
    });
  });
});

/**
 * Le pied de page est la partie du dispositif que le prospect LIT — et la
 * seule qui subsiste si son client mail ignore `List-Unsubscribe`.
 */
describe('appendUnsubscribeFooter', () => {
  const URL = 'https://app.seoprospect.fr/unsubscribe/abc';
  const PRIVACY = 'https://app.seoprospect.fr/confidentialite';

  it('conserve le message d’origine', () => {
    expect(appendUnsubscribeFooter('Bonjour Marc', URL, PRIVACY)).toContain('Bonjour Marc');
  });

  it('contient l’URL et une formulation explicite', () => {
    const out = appendUnsubscribeFooter('Bonjour', URL, PRIVACY);

    expect(out).toContain(URL);
    expect(out).toMatch(/désinscription/i);
  });

  it('sépare le pied de page du corps par le délimiteur conventionnel', () => {
    expect(appendUnsubscribeFooter('Bonjour', URL, PRIVACY)).toContain('\n--\n');
  });

  it('absorbe les sauts de ligne finaux des messages générés par Claude', () => {
    // Sans le trimEnd, un message finissant par plusieurs \n (fréquent en
    // sortie de LLM) laisserait le pied de page flotter loin sous la signature.
    const withTrailing = appendUnsubscribeFooter('Bonjour\n\n\n\n', URL, PRIVACY);
    const without = appendUnsubscribeFooter('Bonjour', URL, PRIVACY);

    expect(withTrailing).toBe(without);
  });

  it('contient le lien vers la politique de confidentialité', () => {
    const out = appendUnsubscribeFooter('Bonjour', URL, PRIVACY);

    expect(out).toContain(PRIVACY);
    expect(out).toMatch(/données/i);
  });

  it('place la désinscription AVANT la confidentialité', () => {
    // Quelqu'un qui descend jusqu'au pied de page cherche à faire cesser les
    // envois ; le lien qui le permet doit être le premier qu'il rencontre.
    const out = appendUnsubscribeFooter('Bonjour', URL, PRIVACY);

    expect(out.indexOf(URL)).toBeLessThan(out.indexOf(PRIVACY));
  });

  it('met chaque lien sur sa propre ligne', () => {
    // Deux URLs sur la même ligne, et les clients mail qui auto-détectent les
    // liens en agrègent une partie dans l'autre.
    const lines = appendUnsubscribeFooter('Bonjour', URL, PRIVACY).split('\n');

    expect(lines.filter((l) => l.includes(URL))).toHaveLength(1);
    expect(lines.filter((l) => l.includes(PRIVACY))).toHaveLength(1);
    expect(lines.find((l) => l.includes(URL))).not.toContain(PRIVACY);
  });
});
