import { NotFoundException } from '@nestjs/common';
import { PipelineService } from './pipeline.service';
import { RealtimeBroadcastService } from './realtime-broadcast.service';
import { Lead } from '@/database/entities/lead.entity';
import { PipelineEvent } from '@/database/entities/pipeline-event.entity';
import { FollowUp } from '@/database/entities/follow-up.entity';
import {
  FollowUpStatus,
  PipelineStatusEntity,
  TriggeredByEntity,
} from '@/database/entities/enums';

/**
 * `applyStatusChange` est le point de passage unique de TOUT changement de
 * statut du pipeline : la carte qu'un humain déplace sur le Kanban, et les
 * transitions automatiques posées par les workers (audit terminé, message
 * généré, email envoyé, relance partie, réponse détectée). Il porte trois
 * garde-fous accumulés au fil des sessions, chacun corrigeant un bug constaté
 * en conditions réelles :
 *
 *   1. NO-OP sur statut identique — sans lui, reposer une carte dans sa propre
 *      colonne créait un événement de pipeline fantôme, et la timeline du lead
 *      se remplissait de « NEW → NEW ».
 *
 *   2. PAS DE RÉGRESSION AUTOMATIQUE (correctif du 10/09) — une relance encore
 *      en file, traitée après que le lead a répondu, ramenait le lead de
 *      REPLIED à FOLLOWUP_2. La garde ne s'applique QU'aux transitions non
 *      USER : un humain qui déplace une carte fait une correction délibérée et
 *      doit pouvoir reculer, sinon la carte « revient en place » toute seule,
 *      ce qui donne l'impression d'un tableau cassé. LOST est la seule marche
 *      arrière autorisée à un automate (un lead peut être perdu à tout moment).
 *
 *   3. ANNULATION DES RELANCES sur statut terminal — le lead a répondu ou le
 *      dossier est clos : les relances encore SCHEDULED sont annulées tout de
 *      suite. Avant, elles restaient affichées « planifiées » dans le Centre de
 *      relances jusqu'à leur date d'envoi. Et l'annulation est best-effort :
 *      elle ne doit JAMAIS faire échouer le changement de statut lui-même.
 *
 * La méthode étant privée, on l'exerce par ses deux portes d'entrée publiques
 * (`updateStatus`, `updateStatusByUser`) — c'est aussi la garantie que le
 * chemin réellement emprunté en production est bien celui qui est testé.
 */
describe('PipelineService.applyStatusChange — garde-fous du changement de statut', () => {
  const LEAD_ID = 'lead-1';
  const USER_ID = 'user-1';

  let leadRepo: { findOne: jest.Mock; save: jest.Mock; find: jest.Mock; count: jest.Mock };
  let eventRepo: { create: jest.Mock; save: jest.Mock; find: jest.Mock };
  let followUpRepo: { createQueryBuilder: jest.Mock };
  let realtime: { broadcast: jest.Mock };
  let service: PipelineService;

  /** Mises à jour de relances demandées via le query builder. */
  let followUpUpdates: { values: Record<string, unknown>; where: [string, Record<string, unknown>] }[];
  /** Ce que doit renvoyer `.execute()` du builder de relances (ou lancer). */
  let followUpExecute: jest.Mock;

  const aLead = (status: PipelineStatusEntity): Lead =>
    ({
      id: LEAD_ID,
      userId: USER_ID,
      companyName: 'Acme',
      website: 'https://acme.example',
      pipelineStatus: status,
    }) as Lead;

  beforeEach(() => {
    followUpUpdates = [];
    followUpExecute = jest.fn().mockResolvedValue({ affected: 0 });

    const followUpBuilder = {
      update: jest.fn().mockReturnThis(),
      set: jest.fn(function (this: unknown, values: Record<string, unknown>) {
        followUpUpdates.push({ values, where: ['', {}] });
        return this;
      }),
      where: jest.fn(function (this: unknown, clause: string, params: Record<string, unknown>) {
        followUpUpdates[followUpUpdates.length - 1].where = [clause, params];
        return this;
      }),
      execute: (...args: unknown[]) => followUpExecute(...args),
    };

    leadRepo = {
      findOne: jest.fn(),
      save: jest.fn().mockImplementation((lead: Lead) => Promise.resolve(lead)),
      find: jest.fn(),
      count: jest.fn(),
    };
    eventRepo = {
      create: jest.fn().mockImplementation((e: Partial<PipelineEvent>) => e),
      save: jest.fn().mockImplementation((e: unknown) => Promise.resolve(e)),
      find: jest.fn(),
    };
    followUpRepo = { createQueryBuilder: jest.fn().mockReturnValue(followUpBuilder) };
    realtime = { broadcast: jest.fn().mockResolvedValue(undefined) };

    service = new PipelineService(
      leadRepo as unknown as import('typeorm').Repository<Lead>,
      eventRepo as unknown as import('typeorm').Repository<PipelineEvent>,
      followUpRepo as unknown as import('typeorm').Repository<FollowUp>,
      realtime as unknown as RealtimeBroadcastService,
    );
  });

  /** Événements de pipeline effectivement enregistrés. */
  const savedEvents = () => eventRepo.save.mock.calls.map((c) => c[0] as Partial<PipelineEvent>);

  // ───────────────────────────────────────────────────────────────────────────
  describe('no-op sur statut identique', () => {
    it("n'écrit ni lead, ni événement, quand le statut ne change pas", async () => {
      const lead = aLead(PipelineStatusEntity.SENT);
      leadRepo.findOne.mockResolvedValue(lead);

      const result = await service.updateStatusByUser(USER_ID, LEAD_ID, PipelineStatusEntity.SENT);

      expect(result).toBe(lead);
      expect(leadRepo.save).not.toHaveBeenCalled();
      expect(eventRepo.save).not.toHaveBeenCalled();
      expect(realtime.broadcast).not.toHaveBeenCalled();
      expect(followUpRepo.createQueryBuilder).not.toHaveBeenCalled();
    });

    it("n'annule pas les relances si le lead est déjà dans un statut terminal", async () => {
      // Repasser REPLIED → REPLIED ne doit pas relancer l'annulation : rien n'a
      // changé, et le no-op doit court-circuiter AVANT tout effet de bord.
      leadRepo.findOne.mockResolvedValue(aLead(PipelineStatusEntity.REPLIED));

      await service.updateStatusByUser(USER_ID, LEAD_ID, PipelineStatusEntity.REPLIED);

      expect(followUpRepo.createQueryBuilder).not.toHaveBeenCalled();
    });
  });

  // ───────────────────────────────────────────────────────────────────────────
  describe('pas de régression automatique (correctif du 10/09)', () => {
    it.each([
      [TriggeredByEntity.SYSTEM],
      [TriggeredByEntity.WORKFLOW],
    ])('ignore un recul demandé par %s', async (triggeredBy) => {
      // Le scénario d'origine : une relance encore en file part après que le
      // lead a répondu, et voudrait le ramener de REPLIED à FOLLOWUP_2.
      const lead = aLead(PipelineStatusEntity.REPLIED);
      leadRepo.findOne.mockResolvedValue(lead);

      const result = await service.updateStatus(
        LEAD_ID,
        PipelineStatusEntity.FOLLOWUP_2,
        triggeredBy,
      );

      expect(result.pipelineStatus).toBe(PipelineStatusEntity.REPLIED);
      expect(leadRepo.save).not.toHaveBeenCalled();
      expect(eventRepo.save).not.toHaveBeenCalled();
    });

    it('laisse un automate avancer le lead', async () => {
      leadRepo.findOne.mockResolvedValue(aLead(PipelineStatusEntity.MESSAGE_READY));

      const result = await service.updateStatus(
        LEAD_ID,
        PipelineStatusEntity.SENT,
        TriggeredByEntity.WORKFLOW,
      );

      expect(result.pipelineStatus).toBe(PipelineStatusEntity.SENT);
      expect(savedEvents()).toEqual([
        expect.objectContaining({
          fromStatus: PipelineStatusEntity.MESSAGE_READY,
          toStatus: PipelineStatusEntity.SENT,
          triggeredBy: TriggeredByEntity.WORKFLOW,
        }),
      ]);
    });

    it('autorise LOST même en marche arrière : un lead peut être perdu à tout moment', async () => {
      // LOST est en fin de STATUS_ORDER, mais l'exception est explicite dans le
      // code et doit le rester : sans elle, un automate ne pourrait jamais
      // clore un lead déjà avancé (WON est après LOST dans l'ordre... non :
      // LOST est le dernier, donc c'est depuis WON que le recul se produit).
      leadRepo.findOne.mockResolvedValue(aLead(PipelineStatusEntity.WON));

      const result = await service.updateStatus(
        LEAD_ID,
        PipelineStatusEntity.LOST,
        TriggeredByEntity.SYSTEM,
      );

      expect(result.pipelineStatus).toBe(PipelineStatusEntity.LOST);
      expect(leadRepo.save).toHaveBeenCalled();
    });

    it("n'applique PAS la garde à un humain : la carte ne doit pas revenir en place toute seule", async () => {
      leadRepo.findOne.mockResolvedValue(aLead(PipelineStatusEntity.REPLIED));

      const result = await service.updateStatusByUser(
        USER_ID,
        LEAD_ID,
        PipelineStatusEntity.FOLLOWUP_1,
      );

      expect(result.pipelineStatus).toBe(PipelineStatusEntity.FOLLOWUP_1);
      expect(savedEvents()).toEqual([
        expect.objectContaining({
          fromStatus: PipelineStatusEntity.REPLIED,
          toStatus: PipelineStatusEntity.FOLLOWUP_1,
          triggeredBy: TriggeredByEntity.USER,
        }),
      ]);
    });
  });

  // ───────────────────────────────────────────────────────────────────────────
  describe('annulation des relances sur statut terminal', () => {
    it.each([
      [PipelineStatusEntity.REPLIED],
      [PipelineStatusEntity.CALL_BOOKED],
      [PipelineStatusEntity.PROPOSAL_SENT],
      [PipelineStatusEntity.WON],
      [PipelineStatusEntity.LOST],
    ])('annule les relances planifiées en passant à %s', async (status) => {
      leadRepo.findOne.mockResolvedValue(aLead(PipelineStatusEntity.SENT));
      followUpExecute.mockResolvedValue({ affected: 2 });

      await service.updateStatusByUser(USER_ID, LEAD_ID, status);

      expect(followUpUpdates).toHaveLength(1);
      expect(followUpUpdates[0].values).toEqual(
        expect.objectContaining({ status: FollowUpStatus.CANCELLED }),
      );
      // La raison est affichée à l'utilisateur dans le Centre de relances :
      // une annulation sans explication est un « disparu tout seul ».
      expect(followUpUpdates[0].values.skipReason).toEqual(expect.any(String));
      expect((followUpUpdates[0].values.skipReason as string).length).toBeGreaterThan(0);
    });

    it('ne cible que les relances SCHEDULED de CE lead', async () => {
      // Sans le filtre de statut, on écraserait la raison d'une relance déjà
      // SENT ou SKIPPED ; sans le filtre de lead, on annulerait celles des
      // autres leads (y compris d'autres utilisateurs).
      leadRepo.findOne.mockResolvedValue(aLead(PipelineStatusEntity.SENT));

      await service.updateStatusByUser(USER_ID, LEAD_ID, PipelineStatusEntity.REPLIED);

      const [clause, params] = followUpUpdates[0].where;
      expect(clause).toContain('leadId');
      expect(clause).toContain('status');
      expect(params).toEqual({ leadId: LEAD_ID, status: FollowUpStatus.SCHEDULED });
    });

    it("n'annule rien pour un statut non terminal", async () => {
      leadRepo.findOne.mockResolvedValue(aLead(PipelineStatusEntity.AUDIT_READY));

      await service.updateStatusByUser(USER_ID, LEAD_ID, PipelineStatusEntity.MESSAGE_READY);

      expect(followUpRepo.createQueryBuilder).not.toHaveBeenCalled();
    });

    it('best-effort : un échec d\'annulation ne fait pas échouer le changement de statut', async () => {
      // C'est le point le plus important de ce bloc. Si cette annulation
      // devenait bloquante, une panne sur la table des relances empêcherait
      // d'enregistrer qu'un lead a répondu — on perdrait l'information la plus
      // précieuse du produit pour une tâche de ménage.
      leadRepo.findOne.mockResolvedValue(aLead(PipelineStatusEntity.SENT));
      followUpExecute.mockRejectedValue(new Error('deadlock detected'));

      const result = await service.updateStatusByUser(
        USER_ID,
        LEAD_ID,
        PipelineStatusEntity.REPLIED,
      );

      expect(result.pipelineStatus).toBe(PipelineStatusEntity.REPLIED);
      expect(leadRepo.save).toHaveBeenCalled();
      expect(savedEvents()).toHaveLength(1);
    });

    it("l'annulation intervient APRÈS l'enregistrement de l'événement", async () => {
      // Ordre voulu : le changement de statut et sa trace sont durables avant
      // qu'on touche aux relances. L'inverse rendrait possible d'annuler des
      // relances pour un changement de statut qui échoue ensuite.
      const order: string[] = [];
      leadRepo.findOne.mockResolvedValue(aLead(PipelineStatusEntity.SENT));
      eventRepo.save.mockImplementation((e: unknown) => {
        order.push('event');
        return Promise.resolve(e);
      });
      followUpExecute.mockImplementation(() => {
        order.push('cancel');
        return Promise.resolve({ affected: 1 });
      });

      await service.updateStatusByUser(USER_ID, LEAD_ID, PipelineStatusEntity.REPLIED);

      expect(order).toEqual(['event', 'cancel']);
    });
  });

  // ───────────────────────────────────────────────────────────────────────────
  describe('diffusion temps réel du passage à REPLIED', () => {
    it('diffuse sur un canal scopé par utilisateur', async () => {
      // Canal scopé, pas global : un canal « lead-replied » commun serait
      // écoutable par n'importe quel client connaissant l'URL Supabase et la
      // clé anon — fuite des noms d'entreprises entre comptes.
      leadRepo.findOne.mockResolvedValue(aLead(PipelineStatusEntity.SENT));

      await service.updateStatusByUser(USER_ID, LEAD_ID, PipelineStatusEntity.REPLIED);

      expect(realtime.broadcast).toHaveBeenCalledWith(
        `user:${USER_ID}:lead-replied`,
        'update',
        expect.objectContaining({ id: LEAD_ID, pipelineStatus: PipelineStatusEntity.REPLIED }),
      );
    });

    it('ne diffuse pas pour les autres statuts', async () => {
      leadRepo.findOne.mockResolvedValue(aLead(PipelineStatusEntity.SENT));

      await service.updateStatusByUser(USER_ID, LEAD_ID, PipelineStatusEntity.WON);

      expect(realtime.broadcast).not.toHaveBeenCalled();
    });
  });

  // ───────────────────────────────────────────────────────────────────────────
  describe('portes d\'entrée', () => {
    it('updateStatusByUser filtre sur le propriétaire du lead', async () => {
      leadRepo.findOne.mockResolvedValue(aLead(PipelineStatusEntity.NEW));

      await service.updateStatusByUser(USER_ID, LEAD_ID, PipelineStatusEntity.AUDIT_READY);

      expect(leadRepo.findOne).toHaveBeenCalledWith({
        where: { id: LEAD_ID, userId: USER_ID },
      });
    });

    it.each([
      ['updateStatus', () => service.updateStatus(LEAD_ID, PipelineStatusEntity.WON)],
      [
        'updateStatusByUser',
        () => service.updateStatusByUser(USER_ID, LEAD_ID, PipelineStatusEntity.WON),
      ],
    ])('%s rejette un lead introuvable', async (_name, call) => {
      leadRepo.findOne.mockResolvedValue(null);
      await expect(call()).rejects.toBeInstanceOf(NotFoundException);
      expect(leadRepo.save).not.toHaveBeenCalled();
    });

    it('enregistre les notes fournies, et null sinon', async () => {
      leadRepo.findOne.mockResolvedValue(aLead(PipelineStatusEntity.NEW));
      await service.updateStatusByUser(USER_ID, LEAD_ID, PipelineStatusEntity.WON, 'signé');
      expect(savedEvents()[0]).toEqual(expect.objectContaining({ notes: 'signé' }));

      jest.clearAllMocks();
      leadRepo.findOne.mockResolvedValue(aLead(PipelineStatusEntity.NEW));
      leadRepo.save.mockImplementation((l: Lead) => Promise.resolve(l));
      eventRepo.create.mockImplementation((e: Partial<PipelineEvent>) => e);
      eventRepo.save.mockImplementation((e: unknown) => Promise.resolve(e));
      await service.updateStatusByUser(USER_ID, LEAD_ID, PipelineStatusEntity.WON);
      expect(savedEvents()[0]).toEqual(expect.objectContaining({ notes: null }));
    });
  });
});
