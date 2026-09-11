import { DataSource } from 'typeorm';
import { WorkflowsScheduler } from './workflows.scheduler';
import { WorkflowsService } from './workflows.service';
import { N8nClient } from './n8n.client';
import { DirectProcessorService } from './direct-processor.service';
import { RealtimeBroadcastService } from '@/modules/pipeline/realtime-broadcast.service';
import { WorkflowQueue } from '@/database/entities/workflow-queue.entity';
import { Audit } from '@/database/entities/audit.entity';
import { FollowUp } from '@/database/entities/follow-up.entity';
import { Message } from '@/database/entities/message.entity';
import {
  AuditStatusEntity,
  FollowUpStatus,
  MessageStatusEntity,
  QueueStatus,
  WorkflowType,
} from '@/database/entities/enums';

/**
 * Le scheduler est l'aiguillage du produit : c'est lui qui décide si un job de
 * la file part chez n8n ou chez le worker interne, et c'est lui qui rend un
 * échec visible dans l'UI (audit FAILED, relance SKIPPED) plutôt que de le
 * laisser disparaître.
 *
 * Cette décision d'aiguillage n'avait aucun test, et c'est précisément là que
 * se cachait le bug corrigé le 11/09 : FOLLOWUP était délégué à n8n, l'item de
 * file était marqué DONE sur la seule réponse 200 du webhook, et comme aucun
 * callback de relance n'existe (ni côté backend ni côté n8n), la relance restait
 * SCHEDULED pour toujours → ré-enqueue toutes les 15 minutes, à vie, sans que
 * la relance ne parte jamais et sans qu'aucune erreur n'apparaisse nulle part.
 * Le tout invisible en dev parce que N8N_BASE_URL pointe par défaut sur un
 * localhost qui refuse la connexion.
 *
 * Les tests ci-dessous verrouillent donc l'aiguillage lui-même, pas le travail
 * fait ensuite (couvert par direct-processor.followup.spec.ts).
 */
describe('WorkflowsScheduler — aiguillage n8n / worker interne', () => {
  let workflowsService: { markDone: jest.Mock; markFailed: jest.Mock };
  let n8nClient: { dispatch: jest.Mock };
  let directProcessor: {
    processAudit: jest.Mock;
    processMessage: jest.Mock;
    processFollowUp: jest.Mock;
  };
  let realtime: { broadcast: jest.Mock };
  let dataSource: {
    createQueryRunner: jest.Mock;
    createQueryBuilder: jest.Mock;
    getRepository: jest.Mock;
  };
  let queryRunner: {
    connect: jest.Mock;
    startTransaction: jest.Mock;
    commitTransaction: jest.Mock;
    rollbackTransaction: jest.Mock;
    release: jest.Mock;
    manager: { createQueryBuilder: jest.Mock; save: jest.Mock };
  };
  /** Toutes les mises à jour passées par dataSource.createQueryBuilder().update(X).set(Y). */
  let updates: { entity: unknown; values: Record<string, unknown> }[];
  let scheduler: WorkflowsScheduler;

  const ITEM_ID = 'wq-1';
  const LEAD_ID = 'lead-1';
  const AUDIT_ID = 'audit-1';
  const MESSAGE_ID = 'msg-1';
  const FOLLOWUP_ID = 'fu-1';

  function anItem(type: WorkflowType, payload: Record<string, unknown> = {}): WorkflowQueue {
    return {
      id: ITEM_ID,
      workflowType: type,
      leadId: LEAD_ID,
      payload,
      status: QueueStatus.PENDING,
    } as unknown as WorkflowQueue;
  }

  const anAuditItem = () => anItem(WorkflowType.AUDIT, { auditId: AUDIT_ID, leadId: LEAD_ID });
  const aMessageItem = () => anItem(WorkflowType.MESSAGE, { messageId: MESSAGE_ID, leadId: LEAD_ID });
  const aFollowUpItem = () =>
    anItem(WorkflowType.FOLLOWUP, { followUpId: FOLLOWUP_ID, leadId: LEAD_ID, messageId: MESSAGE_ID });

  /** Chaîne fluide : toute méthode renvoie le builder, sauf les terminaux. */
  function chainable(terminals: Record<string, unknown>): Record<string, jest.Mock> {
    const builder: Record<string, jest.Mock> = {};
    const proxy = new Proxy(builder, {
      get(target, prop: string) {
        if (prop in terminals) return terminals[prop];
        if (!(prop in target)) {
          target[prop] = jest.fn(() => proxy);
        }
        return target[prop];
      },
    }) as unknown as Record<string, jest.Mock>;
    return proxy;
  }

  /** Met la file dans l'état « ces items sont à traiter maintenant ». */
  function queueContains(items: WorkflowQueue[]): void {
    queryRunner.manager.createQueryBuilder.mockReturnValue(
      chainable({ getMany: jest.fn().mockResolvedValue(items) }),
    );
  }

  /** Le dernier `.set({...})` appliqué à cette entité, ou undefined. */
  function updateFor(entity: unknown): Record<string, unknown> | undefined {
    const match = updates.filter((u) => u.entity === entity);
    return match.length ? match[match.length - 1].values : undefined;
  }

  beforeEach(() => {
    jest.clearAllMocks();
    updates = [];

    workflowsService = { markDone: jest.fn(), markFailed: jest.fn().mockResolvedValue(null) };
    n8nClient = { dispatch: jest.fn() };
    directProcessor = {
      processAudit: jest.fn(),
      processMessage: jest.fn(),
      processFollowUp: jest.fn(),
    };
    realtime = { broadcast: jest.fn() };

    queryRunner = {
      connect: jest.fn(),
      startTransaction: jest.fn(),
      commitTransaction: jest.fn(),
      rollbackTransaction: jest.fn(),
      release: jest.fn(),
      manager: {
        createQueryBuilder: jest.fn(() => chainable({ getMany: jest.fn().mockResolvedValue([]) })),
        save: jest.fn(async (e: unknown) => e),
      },
    };

    dataSource = {
      createQueryRunner: jest.fn(() => queryRunner),
      // Enregistre chaque update(...)/set(...) pour pouvoir assertion dessus.
      createQueryBuilder: jest.fn(() => {
        let entity: unknown;
        const builder = chainable({
          execute: jest.fn().mockResolvedValue({ affected: 1 }),
        });
        const originalUpdate = builder.update;
        builder.update = jest.fn((e: unknown) => {
          entity = e;
          return originalUpdate(e);
        }) as jest.Mock;
        const originalSet = builder.set;
        builder.set = jest.fn((values: Record<string, unknown>) => {
          updates.push({ entity, values });
          return originalSet(values);
        }) as jest.Mock;
        return builder;
      }),
      getRepository: jest.fn(() => ({ findOne: jest.fn().mockResolvedValue(null) })),
    };

    scheduler = new WorkflowsScheduler(
      workflowsService as unknown as WorkflowsService,
      n8nClient as unknown as N8nClient,
      directProcessor as unknown as DirectProcessorService,
      realtime as unknown as RealtimeBroadcastService,
      dataSource as unknown as DataSource,
    );
  });

  describe('les relances ne sont jamais déléguées à n8n', () => {
    it("ne dispatche pas une relance vers n8n, même quand n8n répond parfaitement", async () => {
      // n8n est disponible et accepterait le webhook : c'est exactement la
      // configuration dans laquelle le bug se déclenchait en production.
      n8nClient.dispatch.mockResolvedValue('exec-123');
      queueContains([aFollowUpItem()]);

      await scheduler.dispatchPendingWorkflows();

      expect(n8nClient.dispatch).not.toHaveBeenCalled();
      expect(directProcessor.processFollowUp).toHaveBeenCalledTimes(1);
    });

    it("ne marque la relance DONE qu'après le traitement effectif par le worker interne", async () => {
      n8nClient.dispatch.mockResolvedValue('exec-123');
      const order: string[] = [];
      directProcessor.processFollowUp.mockImplementation(async () => void order.push('worker'));
      workflowsService.markDone.mockImplementation(async () => void order.push('markDone'));
      queueContains([aFollowUpItem()]);

      await scheduler.dispatchPendingWorkflows();

      // L'item ne doit pas être clos sur une simple intention d'envoi : sans ça,
      // la relance reste SCHEDULED et le cron la ré-enqueue indéfiniment.
      expect(order).toEqual(['worker', 'markDone']);
    });

    it("ne marque pas la relance DONE si le worker échoue", async () => {
      directProcessor.processFollowUp.mockRejectedValue(new Error('SMTP timeout'));
      queueContains([aFollowUpItem()]);

      await scheduler.dispatchPendingWorkflows();

      expect(workflowsService.markDone).not.toHaveBeenCalled();
      expect(workflowsService.markFailed).toHaveBeenCalledWith(ITEM_ID, 'SMTP timeout');
    });
  });

  describe('audit et message restent délégables à n8n', () => {
    it('dispatche un audit vers n8n quand il est disponible, sans doubler le travail en interne', async () => {
      n8nClient.dispatch.mockResolvedValue('exec-1');
      queueContains([anAuditItem()]);

      await scheduler.dispatchPendingWorkflows();

      expect(n8nClient.dispatch).toHaveBeenCalledWith(
        WorkflowType.AUDIT,
        expect.objectContaining({ auditId: AUDIT_ID, queueItemId: ITEM_ID }),
      );
      expect(directProcessor.processAudit).not.toHaveBeenCalled();
      expect(workflowsService.markDone).toHaveBeenCalledWith(ITEM_ID);
    });

    it('bascule sur le worker interne quand n8n est injoignable', async () => {
      n8nClient.dispatch.mockRejectedValue(new Error('ECONNREFUSED'));
      queueContains([anAuditItem()]);

      await scheduler.dispatchPendingWorkflows();

      expect(directProcessor.processAudit).toHaveBeenCalledTimes(1);
      expect(workflowsService.markDone).toHaveBeenCalledWith(ITEM_ID);
    });

    it('dispatche une génération de message vers n8n quand il est disponible', async () => {
      n8nClient.dispatch.mockResolvedValue('exec-2');
      queueContains([aMessageItem()]);

      await scheduler.dispatchPendingWorkflows();

      expect(n8nClient.dispatch).toHaveBeenCalledWith(WorkflowType.MESSAGE, expect.anything());
      expect(directProcessor.processMessage).not.toHaveBeenCalled();
    });
  });

  describe('un échec est rendu visible dans l’UI', () => {
    it("marque l'audit FAILED avec la vraie erreur plutôt qu'un spinner éternel", async () => {
      n8nClient.dispatch.mockRejectedValue(new Error('n8n down'));
      directProcessor.processAudit.mockRejectedValue(new Error('Claude a renvoyé un JSON illisible'));
      queueContains([anAuditItem()]);

      await scheduler.dispatchPendingWorkflows();

      expect(updateFor(Audit)).toEqual({
        status: AuditStatusEntity.FAILED,
        lastError: 'Claude a renvoyé un JSON illisible',
      });
    });

    it('marque le message FAILED avec la vraie erreur', async () => {
      n8nClient.dispatch.mockRejectedValue(new Error('n8n down'));
      directProcessor.processMessage.mockRejectedValue(new Error('quota Claude dépassé'));
      queueContains([aMessageItem()]);

      await scheduler.dispatchPendingWorkflows();

      expect(updateFor(Message)).toEqual({
        status: MessageStatusEntity.FAILED,
        lastError: 'quota Claude dépassé',
      });
    });

    it("ne marque PAS une relance SKIPPED tant que la file peut encore la retenter", async () => {
      // SKIPPED est terminal et la garde d'idempotence du worker
      // (status === SCHEDULED) empêcherait tout retry : marquer trop tôt
      // condamnerait une relance qu'un simple timeout SMTP aurait fait partir
      // à la tentative suivante.
      directProcessor.processFollowUp.mockRejectedValue(new Error('SMTP timeout'));
      workflowsService.markFailed.mockResolvedValue({ status: QueueStatus.PENDING });
      queueContains([aFollowUpItem()]);

      await scheduler.dispatchPendingWorkflows();

      expect(updateFor(FollowUp)).toBeUndefined();
    });

    it('marque la relance SKIPPED avec une raison en français une fois les tentatives épuisées', async () => {
      // Sans ça, getDueFollowUps() la retrouve SCHEDULED à chaque tick et
      // ré-enqueue un job pour toujours — échec permanent invisible.
      directProcessor.processFollowUp.mockRejectedValue(new Error('535 Authentication failed'));
      workflowsService.markFailed.mockResolvedValue({ status: QueueStatus.DEAD });
      queueContains([aFollowUpItem()]);

      await scheduler.dispatchPendingWorkflows();

      expect(updateFor(FollowUp)).toEqual({
        status: FollowUpStatus.SKIPPED,
        skipReason: "Échec d'envoi après plusieurs tentatives : 535 Authentication failed",
      });
    });
  });

  describe('réservation des items de la file', () => {
    it('passe les items en PROCESSING et committe avant de les traiter', async () => {
      const item = aFollowUpItem();
      queueContains([item]);

      await scheduler.dispatchPendingWorkflows();

      expect(item.status).toBe(QueueStatus.PROCESSING);
      expect(queryRunner.commitTransaction).toHaveBeenCalled();
      expect(queryRunner.release).toHaveBeenCalled();
    });

    it('annule la transaction et ne traite rien si la réservation échoue', async () => {
      queryRunner.manager.createQueryBuilder.mockReturnValue(
        chainable({ getMany: jest.fn().mockRejectedValue(new Error('deadlock')) }),
      );

      await scheduler.dispatchPendingWorkflows();

      expect(queryRunner.rollbackTransaction).toHaveBeenCalled();
      expect(queryRunner.release).toHaveBeenCalled();
      expect(directProcessor.processFollowUp).not.toHaveBeenCalled();
      expect(directProcessor.processAudit).not.toHaveBeenCalled();
    });
  });
});
