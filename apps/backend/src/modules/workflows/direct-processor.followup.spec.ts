import { ObjectLiteral, Repository } from 'typeorm';
import { ConfigService } from '@nestjs/config';
import { DirectProcessorService } from './direct-processor.service';
import { Audit } from '@/database/entities/audit.entity';
import { Message } from '@/database/entities/message.entity';
import { Lead } from '@/database/entities/lead.entity';
import { FollowUp } from '@/database/entities/follow-up.entity';
import { OutreachEmail } from '@/database/entities/outreach-email.entity';
import { User } from '@/database/entities/user.entity';
import { WorkflowQueue } from '@/database/entities/workflow-queue.entity';
import {
  DeliveryStatus,
  FollowUpStatus,
  FollowUpType,
  PipelineStatusEntity,
  TriggeredByEntity,
} from '@/database/entities/enums';
import { PipelineService } from '@/modules/pipeline/pipeline.service';
import { RealtimeBroadcastService } from '@/modules/pipeline/realtime-broadcast.service';
import { EmailQuotaReservationService } from '@/modules/outreach/email-quota-reservation.service';
import {
  ProspectMailerService,
  RecipientUnsubscribedError,
} from '@/modules/outreach/prospect-mailer.service';
import { checkEmailDeliverability } from '@/common/utils/email-deliverability.util';
import { AppConfig } from '@/config/configuration';

jest.mock('@/common/utils/email-deliverability.util', () => ({
  checkEmailDeliverability: jest.fn(),
}));

const mockedDeliverability = checkEmailDeliverability as jest.MockedFunction<
  typeof checkEmailDeliverability
>;

/**
 * `processFollowUp` est le seul chemin du produit qui envoie un email au
 * prospect SANS aucun humain dans la boucle (worker J+3/J+7/J+14). Une
 * régression y est invisible côté utilisateur jusqu'à ce que le prospect
 * reçoive un email en double, un email vide, ou que le quota du plan soit
 * dépassé — trois incidents non rattrapables une fois l'email parti.
 *
 * Ces tests verrouillent les décisions du worker AVANT l'envoi réseau (statut
 * de la relance, consommation du quota, choix du transport), qui sont
 * précisément les endroits où les correctifs successifs des sessions
 * précédentes (quota concurrent 29-30/08, SMTP perso ignoré, corps vide,
 * délivrabilité) se sont accumulés sans filet.
 */
describe('DirectProcessorService.processFollowUp', () => {
  type Repo<T extends ObjectLiteral> = jest.Mocked<Pick<Repository<T>, 'findOne' | 'save'>>;

  let followUpRepo: Repo<FollowUp>;
  let leadRepo: Repo<Lead>;
  let messageRepo: Repo<Message>;
  let userRepo: Repo<User>;
  let outreachEmailRepo: Repo<OutreachEmail> & { create: jest.Mock; manager: { transaction: jest.Mock } };
  // Mocks non typés sur la signature réelle : les méthodes de
  // EmailQuotaReservationService prennent un EntityManager que ces tests
  // n'instancient pas (elles sont couvertes par leur propre spec). Ce qui
  // compte ici, c'est QUAND processFollowUp les appelle, pas leur typage.
  let quotaReservation: Record<
    'acquireLock' | 'countTodayEmails' | 'insertReservation' | 'markSent' | 'markFailed',
    jest.Mock
  >;
  let config: { get: jest.Mock };
  let pipelineService: { updateStatus: jest.Mock };
  // Le dispatch lui-même (SMTP perso / SendGrid / simulation, garde de
  // désinscription, pied de page, en-têtes List-Unsubscribe) appartient à
  // ProspectMailerService et a sa propre spec : ce qui se vérifie ICI, c'est ce
  // que le worker lui demande d'envoyer et ce qu'il fait de ses erreurs.
  let prospectMailer: { send: jest.Mock };
  let service: DirectProcessorService;

  const LEAD_ID = 'lead-1';
  const MESSAGE_ID = 'msg-1';
  const FOLLOWUP_ID = 'fu-1';
  const USER_ID = 'user-1';

  function aFollowUp(overrides: Partial<FollowUp> = {}): FollowUp {
    return {
      id: FOLLOWUP_ID,
      leadId: LEAD_ID,
      messageId: MESSAGE_ID,
      type: FollowUpType.FOLLOWUP_1,
      scheduledAt: new Date('2026-01-01T09:00:00Z'),
      executedAt: null,
      status: FollowUpStatus.SCHEDULED,
      skipReason: null,
      createdAt: new Date('2026-01-01T00:00:00Z'),
      ...overrides,
    } as FollowUp;
  }

  function aLead(overrides: Partial<Lead> = {}): Lead {
    return {
      id: LEAD_ID,
      userId: USER_ID,
      companyName: 'Boulangerie Martin',
      contactEmail: 'contact@boulangerie-martin.fr',
      ...overrides,
    } as Lead;
  }

  function aMessage(overrides: Partial<Message> = {}): Message {
    return {
      id: MESSAGE_ID,
      subject: 'Votre visibilité Google',
      firstMessage: 'Bonjour…',
      followUp1: 'Relance J+3',
      followUp2: 'Relance J+7',
      finalFollowUp: 'Relance finale J+14',
      ...overrides,
    } as Message;
  }

  function aUser(overrides: Partial<User> = {}): User {
    return {
      id: USER_ID,
      emailQuotaDaily: 50,
      smtpHost: null,
      smtpPort: null,
      smtpUser: null,
      smtpPass: null,
      smtpFrom: null,
      ...overrides,
    } as User;
  }

  function anItem(type: FollowUpType = FollowUpType.FOLLOWUP_1, messageId: string | null = MESSAGE_ID): WorkflowQueue {
    return {
      payload: { followUpId: FOLLOWUP_ID, type, leadId: LEAD_ID, messageId },
    } as unknown as WorkflowQueue;
  }

  /** Dernier état passé à followUpRepo.save — ce que la base aurait réellement enregistré. */
  function savedFollowUp(): FollowUp | undefined {
    const calls = followUpRepo.save.mock.calls;
    return calls.length ? (calls[calls.length - 1][0] as FollowUp) : undefined;
  }

  beforeEach(() => {
    jest.clearAllMocks();

    followUpRepo = { findOne: jest.fn(), save: jest.fn(async (e) => e as FollowUp) } as unknown as Repo<FollowUp>;
    leadRepo = { findOne: jest.fn(), save: jest.fn() } as unknown as Repo<Lead>;
    messageRepo = { findOne: jest.fn(), save: jest.fn() } as unknown as Repo<Message>;
    userRepo = { findOne: jest.fn(), save: jest.fn() } as unknown as Repo<User>;

    outreachEmailRepo = {
      findOne: jest.fn(),
      save: jest.fn(async (e: unknown) => e as OutreachEmail),
      create: jest.fn((data: Partial<OutreachEmail>) => data as OutreachEmail),
      // Exécute le callback avec un EntityManager factice : le verrou advisory et
      // le comptage sont eux-mêmes mockés via quotaReservation.
      manager: { transaction: jest.fn(async (cb: (m: unknown) => unknown) => cb({} as never)) },
    } as unknown as typeof outreachEmailRepo;

    quotaReservation = {
      acquireLock: jest.fn(),
      countTodayEmails: jest.fn(async () => 0),
      insertReservation: jest.fn(
        async () => ({ id: 'oe-1', deliveryStatus: DeliveryStatus.PENDING }) as OutreachEmail,
      ),
      markSent: jest.fn(),
      markFailed: jest.fn(),
    };

    // Aucun provider configuré par défaut → mode simulation (aucun appel réseau).
    config = { get: jest.fn(() => undefined) };
    pipelineService = { updateStatus: jest.fn() };
    prospectMailer = {
      send: jest.fn(async () => ({ providerMessageId: 'sim-1', provider: 'simulated' as const })),
    };

    mockedDeliverability.mockResolvedValue({ valid: true });

    followUpRepo.findOne.mockResolvedValue(aFollowUp());
    leadRepo.findOne.mockResolvedValue(aLead());
    messageRepo.findOne.mockResolvedValue(aMessage());
    userRepo.findOne.mockResolvedValue(aUser());

    service = new DirectProcessorService(
      {} as Repository<Audit>,
      messageRepo as unknown as Repository<Message>,
      leadRepo as unknown as Repository<Lead>,
      followUpRepo as unknown as Repository<FollowUp>,
      outreachEmailRepo as unknown as Repository<OutreachEmail>,
      userRepo as unknown as Repository<User>,
      pipelineService as unknown as PipelineService,
      {} as RealtimeBroadcastService,
      config as unknown as ConfigService<AppConfig>,
      quotaReservation as unknown as EmailQuotaReservationService,
      prospectMailer as unknown as ProspectMailerService,
    );
  });

  describe('idempotence', () => {
    it('ne renvoie pas une relance déjà SENT (job dupliqué en file)', async () => {
      followUpRepo.findOne.mockResolvedValue(
        aFollowUp({ status: FollowUpStatus.SENT, executedAt: new Date('2026-01-01T09:05:00Z') }),
      );

      await service.processFollowUp(anItem());

      expect(quotaReservation.insertReservation).not.toHaveBeenCalled();
      expect(followUpRepo.save).not.toHaveBeenCalled();
    });

    it('ne renvoie pas une relance annulée pendant son attente en file', async () => {
      followUpRepo.findOne.mockResolvedValue(aFollowUp({ status: FollowUpStatus.CANCELLED }));

      await service.processFollowUp(anItem());

      expect(quotaReservation.insertReservation).not.toHaveBeenCalled();
      expect(followUpRepo.save).not.toHaveBeenCalled();
    });

    it('ne fait rien si la relance a disparu de la base', async () => {
      followUpRepo.findOne.mockResolvedValue(null);

      await service.processFollowUp(anItem());

      expect(leadRepo.findOne).not.toHaveBeenCalled();
      expect(followUpRepo.save).not.toHaveBeenCalled();
    });
  });

  describe('données manquantes → SKIPPED avec une raison lisible en FR', () => {
    it('lead sans email de contact', async () => {
      leadRepo.findOne.mockResolvedValue(aLead({ contactEmail: null as unknown as string }));

      await service.processFollowUp(anItem());

      expect(savedFollowUp()?.status).toBe(FollowUpStatus.SKIPPED);
      expect(savedFollowUp()?.skipReason).toBe('Aucun email de contact sur le lead');
      expect(quotaReservation.insertReservation).not.toHaveBeenCalled();
    });

    it('relance sans message lié', async () => {
      await service.processFollowUp(anItem(FollowUpType.FOLLOWUP_1, null));

      expect(savedFollowUp()?.status).toBe(FollowUpStatus.SKIPPED);
      expect(savedFollowUp()?.skipReason).toBe('Aucun message lié à cette relance');
    });

    it('message introuvable (supprimé entre la planification et l’envoi)', async () => {
      messageRepo.findOne.mockResolvedValue(null);

      await service.processFollowUp(anItem());

      expect(savedFollowUp()?.status).toBe(FollowUpStatus.SKIPPED);
      expect(savedFollowUp()?.skipReason).toBe('Message introuvable');
    });
  });

  describe('délivrabilité', () => {
    it('marque SKIPPED avec la raison du contrôle MX au lieu de risquer un hard bounce', async () => {
      mockedDeliverability.mockResolvedValue({
        valid: false,
        reason: 'Le domaine "gmaill.com" n\'existe pas ou n\'accepte pas d\'emails. Vérifiez l\'adresse de contact.',
      });

      await service.processFollowUp(anItem());

      expect(savedFollowUp()?.status).toBe(FollowUpStatus.SKIPPED);
      expect(savedFollowUp()?.skipReason).toContain('gmaill.com');
      expect(quotaReservation.insertReservation).not.toHaveBeenCalled();
    });

    it('vérifie la délivrabilité AVANT de réserver du quota', async () => {
      const order: string[] = [];
      mockedDeliverability.mockImplementation(async () => {
        order.push('deliverability');
        return { valid: true };
      });
      quotaReservation.insertReservation.mockImplementation(async () => {
        order.push('reservation');
        return { id: 'oe-1' } as OutreachEmail;
      });

      await service.processFollowUp(anItem());

      expect(order).toEqual(['deliverability', 'reservation']);
    });
  });

  describe('sélection du corps par type de relance', () => {
    it.each([
      [FollowUpType.FOLLOWUP_1, 'Relance J+3'],
      [FollowUpType.FOLLOWUP_2, 'Relance J+7'],
      [FollowUpType.FINAL, 'Relance finale J+14'],
    ])('%s envoie le champ correspondant du message', async (type, expectedBody) => {
      await service.processFollowUp(anItem(type));

      expect(quotaReservation.insertReservation).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ body: expectedBody, type }),
        expect.any(String),
      );
    });

    it('préfixe le sujet par "Re: " pour rester dans le même fil que l’email initial', async () => {
      await service.processFollowUp(anItem());

      expect(quotaReservation.insertReservation).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ subject: 'Re: Votre visibilité Google' }),
        expect.any(String),
      );
    });

    it.each([
      ['null', null],
      ['vide', ''],
      ['blanc', '   \n  '],
    ])('un corps %s est SKIPPED — jamais envoyé au prospect', async (_label, value) => {
      messageRepo.findOne.mockResolvedValue(aMessage({ followUp1: value as string | null }));

      await service.processFollowUp(anItem());

      expect(savedFollowUp()?.status).toBe(FollowUpStatus.SKIPPED);
      expect(savedFollowUp()?.skipReason).toBe('Contenu de la relance vide — relance non envoyée');
      expect(quotaReservation.insertReservation).not.toHaveBeenCalled();
    });
  });

  describe('quota journalier', () => {
    it('réserve le quota sous verrou advisory, dans la transaction', async () => {
      await service.processFollowUp(anItem());

      expect(outreachEmailRepo.manager.transaction).toHaveBeenCalledTimes(1);
      expect(quotaReservation.acquireLock).toHaveBeenCalledWith(expect.anything(), USER_ID);
      expect(quotaReservation.countTodayEmails).toHaveBeenCalledWith(expect.anything(), USER_ID);
    });

    it('quota atteint → la relance reste SCHEDULED (état transitoire), pas SKIPPED', async () => {
      quotaReservation.countTodayEmails.mockResolvedValue(50);

      await service.processFollowUp(anItem());

      // Le point critique : SKIPPED est terminal et ne serait jamais reconsidéré,
      // alors que le quota se réinitialise le lendemain. Laisser SCHEDULED permet
      // au tick suivant du scheduler de la ré-enqueuer automatiquement.
      expect(quotaReservation.insertReservation).not.toHaveBeenCalled();
      expect(followUpRepo.save).not.toHaveBeenCalled();
      expect(quotaReservation.markSent).not.toHaveBeenCalled();
    });

    it('envoie tant que le compteur est strictement sous le quota', async () => {
      quotaReservation.countTodayEmails.mockResolvedValue(49);

      await service.processFollowUp(anItem());

      expect(quotaReservation.insertReservation).toHaveBeenCalledTimes(1);
      expect(savedFollowUp()?.status).toBe(FollowUpStatus.SENT);
    });
  });

  describe('envoi', () => {
    it('cas nominal : réservation → SENT, relance SENT + executedAt renseigné', async () => {
      await service.processFollowUp(anItem());

      expect(quotaReservation.markSent).toHaveBeenCalledTimes(1);
      expect(quotaReservation.markFailed).not.toHaveBeenCalled();
      expect(savedFollowUp()?.status).toBe(FollowUpStatus.SENT);
      expect(savedFollowUp()?.executedAt).toBeInstanceOf(Date);
    });

    it('délègue au point de passage unique, avec le destinataire et le contenu attendus', async () => {
      const user = aUser({
        smtpHost: 'smtp.exemple.fr',
        smtpUser: 'moi@exemple.fr',
        smtpPass: 'secret',
      });
      userRepo.findOne.mockResolvedValue(user);
      prospectMailer.send.mockResolvedValue({
        providerMessageId: '<abc@exemple.fr>',
        provider: 'smtp',
      });

      await service.processFollowUp(anItem());

      // `user` est transmis tel quel : c'est lui qui porte à la fois le SMTP
      // personnalisé et le périmètre de désinscription côté mailer.
      expect(prospectMailer.send).toHaveBeenCalledWith({
        user,
        to: 'contact@boulangerie-martin.fr',
        subject: 'Re: Votre visibilité Google',
        body: 'Relance J+3',
      });
      expect(quotaReservation.markSent).toHaveBeenCalledWith(
        expect.anything(),
        '<abc@exemple.fr>',
        'smtp',
      );
    });

    it('un échec d’envoi libère la réservation (FAILED) et laisse la relance SCHEDULED', async () => {
      prospectMailer.send.mockRejectedValue(new Error('SMTP 535 auth failed'));

      await expect(service.processFollowUp(anItem())).rejects.toThrow('SMTP 535');

      // La réservation ne doit pas geler un slot de quota jusqu'à sa péremption…
      expect(quotaReservation.markFailed).toHaveBeenCalledTimes(1);
      expect(quotaReservation.markSent).not.toHaveBeenCalled();
      // …et la relance doit rester rejouable par la file (jamais marquée SENT).
      expect(followUpRepo.save).not.toHaveBeenCalled();
    });

    /**
     * Lead orphelin : son propriétaire n'existe plus. L'ancien comportement
     * envoyait quand même la relance et créait une ligne SENT directe. Ce
     * chemin a été fermé avec la désinscription — sans expéditeur, on ne peut
     * ni vérifier une désinscription ni offrir un lien pour s'en créer une, et
     * l'email partirait au nom d'un compte disparu.
     */
    it('propriétaire du lead introuvable → SKIPPED, aucun envoi', async () => {
      userRepo.findOne.mockResolvedValue(null);

      await service.processFollowUp(anItem());

      expect(prospectMailer.send).not.toHaveBeenCalled();
      expect(quotaReservation.insertReservation).not.toHaveBeenCalled();
      expect(outreachEmailRepo.create).not.toHaveBeenCalled();
      expect(savedFollowUp()?.status).toBe(FollowUpStatus.SKIPPED);
      expect(savedFollowUp()?.skipReason).toBe(
        'Le compte à l’origine de cette relance n’existe plus',
      );
    });
  });

  /**
   * ⚑ Zone critique conformité. La garde vit dans ProspectMailerService (sa
   * propre spec la couvre) ; ce qui se vérifie ici, c'est que le worker en
   * TIRE LES BONNES CONCLUSIONS. Une désinscription n'est pas un échec
   * technique : la laisser remonter ferait retenter le job à chaque tick de la
   * file, indéfiniment, contre un prospect qui a demandé qu'on le laisse
   * tranquille.
   *
   * Ce chemin est une course rare — la désinscription annule déjà les relances
   * SCHEDULED — mais c'est exactement le trou qu'il reste : le prospect se
   * désinscrit APRÈS la mise en file du job.
   */
  describe('destinataire désinscrit', () => {
    beforeEach(() => {
      prospectMailer.send.mockRejectedValue(
        new RecipientUnsubscribedError('contact@boulangerie-martin.fr'),
      );
    });

    it('clôt la relance en SKIPPED avec un motif lisible, sans relever l’erreur', async () => {
      await expect(service.processFollowUp(anItem())).resolves.toBeUndefined();

      expect(savedFollowUp()?.status).toBe(FollowUpStatus.SKIPPED);
      expect(savedFollowUp()?.skipReason).toBe('Le destinataire s’est désinscrit');
    });

    it('libère la réservation de quota (l’email n’est jamais parti)', async () => {
      await service.processFollowUp(anItem());

      expect(quotaReservation.markFailed).toHaveBeenCalledTimes(1);
      expect(quotaReservation.markSent).not.toHaveBeenCalled();
    });

    it('ne fait pas avancer le pipeline commercial', async () => {
      await service.processFollowUp(anItem());

      expect(pipelineService.updateStatus).not.toHaveBeenCalled();
    });
  });

  /**
   * Régression : le pipeline avançait dans `FollowupsService.processFollowUp`,
   * c'est-à-dire à la MISE EN FILE du job. Toutes les sorties sans envoi
   * ci-dessus laissaient donc une carte en colonne "Relance 1"/"Relance 2"
   * pour un prospect qui n'avait rien reçu — le commercial lisait un pipeline
   * qui mentait. L'avancement appartient maintenant à l'envoi effectif.
   */
  describe('avancement du pipeline commercial', () => {
    it.each([
      [FollowUpType.FOLLOWUP_1, PipelineStatusEntity.FOLLOWUP_1],
      [FollowUpType.FOLLOWUP_2, PipelineStatusEntity.FOLLOWUP_2],
      // Pas de colonne "relance finale" au Kanban : FINAL reste en FOLLOWUP_2
      // plutôt que de rapprocher visuellement le lead de REPLIED sans réponse.
      [FollowUpType.FINAL, PipelineStatusEntity.FOLLOWUP_2],
    ])('%s envoyée → le lead passe en %s', async (type, expectedStatus) => {
      await service.processFollowUp(anItem(type));

      expect(pipelineService.updateStatus).toHaveBeenCalledWith(
        LEAD_ID,
        expectedStatus,
        TriggeredByEntity.WORKFLOW,
        expect.any(String),
      );
    });

    it('avance le pipeline APRÈS l’envoi, jamais avant', async () => {
      const order: string[] = [];
      quotaReservation.markSent.mockImplementation(async () => {
        order.push('markSent');
      });
      pipelineService.updateStatus.mockImplementation(async () => {
        order.push('pipeline');
      });

      await service.processFollowUp(anItem());

      expect(order).toEqual(['markSent', 'pipeline']);
    });

    it.each([
      ['relance non SCHEDULED', () => followUpRepo.findOne.mockResolvedValue(aFollowUp({ status: FollowUpStatus.CANCELLED }))],
      ['lead sans email', () => leadRepo.findOne.mockResolvedValue(aLead({ contactEmail: null as unknown as string }))],
      ['message introuvable', () => messageRepo.findOne.mockResolvedValue(null)],
      ['domaine sans MX', () => mockedDeliverability.mockResolvedValue({ valid: false, reason: 'MX absent' })],
      ['corps de relance vide', () => messageRepo.findOne.mockResolvedValue(aMessage({ followUp1: '' }))],
      ['quota journalier atteint', () => quotaReservation.countTodayEmails.mockResolvedValue(50)],
    ])('%s → le pipeline ne bouge pas', async (_label, arrange) => {
      arrange();

      await service.processFollowUp(anItem());

      expect(pipelineService.updateStatus).not.toHaveBeenCalled();
    });

    it('échec d’envoi → le pipeline ne bouge pas', async () => {
      prospectMailer.send.mockRejectedValue(new Error('SMTP 535 auth failed'));

      await expect(service.processFollowUp(anItem())).rejects.toThrow('SMTP 535');
      expect(pipelineService.updateStatus).not.toHaveBeenCalled();
    });

    it('propriétaire du lead introuvable → le pipeline ne bouge pas (rien n’est parti)', async () => {
      userRepo.findOne.mockResolvedValue(null);

      await service.processFollowUp(anItem());

      expect(pipelineService.updateStatus).not.toHaveBeenCalled();
    });
  });
});
