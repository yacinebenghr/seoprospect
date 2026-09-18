import { BadRequestException, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EntityManager, QueryFailedError, Repository } from 'typeorm';
import { AuditsService } from './audits.service';
import { Audit } from '@/database/entities/audit.entity';
import { WorkflowQueue } from '@/database/entities/workflow-queue.entity';
import { User } from '@/database/entities/user.entity';
import { AuditStatusEntity, QueueStatus, WorkflowType } from '@/database/entities/enums';
import { Lead } from '@/database/entities/lead.entity';
import { LeadsRepository } from '@/modules/leads/leads.repository';
import { AppConfig } from '@/config/configuration';

/**
 * `runAudit` est le point d'entrée de la première brique du workflow cœur, et
 * n'avait aucun filet. Il porte quatre comportements qu'on ne peut pas casser
 * sans conséquence directe et chiffrable :
 *
 *   1. le quota journalier d'audits — la seule limite entre un plan à 79€ et
 *      un usage illimité, donc la marge du produit (l'appel PageSpeed + Claude
 *      derrière chaque audit est payant) ;
 *   2. les gardes PENDING / IN_PROGRESS, qui évitent de payer deux fois le
 *      même audit sur un double-clic ;
 *   3. la traduction de la violation 23505 (idx_audits_unique_active_per_lead,
 *      V26 — le dernier rempart quand deux requêtes concurrentes franchissent
 *      les deux gardes ci-dessus) en message FR, au lieu du générique du
 *      filtre d'exceptions global ;
 *   4. **un audit FAILED ne bloque PAS une nouvelle tentative.** C'est la
 *      prémisse exacte du bouton « Relancer l'audit » ajouté à la fiche lead :
 *      l'index de V26 est partiel (`WHERE status IN ('PENDING','IN_PROGRESS')`)
 *      et les deux gardes filtrent sur ces mêmes statuts. Si quelqu'un élargit
 *      un jour une de ces gardes à FAILED, le bouton se mettrait à répondre
 *      « un audit est déjà en attente » sans qu'aucun audit ne soit en cours —
 *      une impasse totale pour l'utilisateur, sur le seul chemin qui lui
 *      permet de sortir d'un échec. Ce test est ce qui l'empêche.
 */
describe('AuditsService.runAudit', () => {
  const LEAD = { id: 'lead-1', userId: 'user-1', website: 'https://exemple.fr' };

  let store: Audit[];
  let auditsTodayCount: number;
  let saveImpl: (entity: Audit) => Promise<Audit>;
  let queryCalls: [string, unknown[]][];

  // Mocks volontairement typés en `jest.Mock` nu : les signatures surchargées
  // de Repository (create/save/findOne en ont 3 à 5 chacune) ne se laissent pas
  // satisfaire par un mock simple, et le cast au moment de l'injection dans le
  // service suffit — c'est le service, pas le mock, qui est sous test.
  let auditRepo: { manager: { transaction: jest.Mock } };
  let queueRepo: { create: jest.Mock; save: jest.Mock };
  let userRepo: { findOne: jest.Mock };
  let leadsRepo: { findByIdAndUserId: jest.Mock };
  let service: AuditsService;

  /**
   * Faux EntityManager : seules les opérations réellement utilisées par la
   * transaction de `runAudit` sont implémentées. `findOne` respecte le filtre
   * de statut — c'est précisément ce que les tests de relance vérifient.
   */
  function fakeManager(): EntityManager {
    return {
      query: async (sql: string, params: unknown[]) => {
        queryCalls.push([sql, params]);
        return [];
      },
      createQueryBuilder: () => {
        const qb = {
          innerJoin: () => qb,
          where: () => qb,
          andWhere: () => qb,
          // Journalisé dans la MÊME trace que les `query()` brutes : c'est le
          // seul moyen d'affirmer que le verrou précède le comptage, et pas
          // seulement qu'il a été pris quelque part dans la transaction.
          getCount: async () => {
            queryCalls.push(['COUNT_AUDITS_TODAY', []]);
            return auditsTodayCount;
          },
        };
        return qb;
      },
      // `where` est modélisé fidèlement, forme tableau (= OU logique en
      // TypeORM) comprise : sans ça, élargir une garde à FAILED via un tableau
      // ferait silencieusement échouer tous les appariements du faux store, et
      // le test de relance ci-dessous passerait au vert sur du code cassé.
      findOne: async (
        _entity: unknown,
        options: { where: Partial<Audit> | Partial<Audit>[] },
      ) => {
        const clauses = Array.isArray(options.where) ? options.where : [options.where];
        return (
          store.find((a) =>
            clauses.some((c) =>
              (Object.entries(c) as [keyof Audit, unknown][]).every(([k, v]) => a[k] === v),
            ),
          ) ?? null
        );
      },
      create: (_entity: unknown, data: Partial<Audit>) => ({ id: 'audit-new', ...data }) as Audit,
      save: (entity: Audit) => saveImpl(entity),
    } as unknown as EntityManager;
  }

  function audit(status: AuditStatusEntity): Audit {
    return { id: `audit-${status}`, leadId: LEAD.id, status } as Audit;
  }

  beforeEach(() => {
    store = [];
    auditsTodayCount = 0;
    saveImpl = async (entity) => entity;
    queryCalls = [];

    auditRepo = {
      manager: {
        transaction: jest.fn(async (cb: (m: EntityManager) => Promise<Audit>) => cb(fakeManager())),
      },
    };
    queueRepo = {
      create: jest.fn((data: Partial<WorkflowQueue>) => data as WorkflowQueue),
      save: jest.fn(async (entity: WorkflowQueue) => entity),
    };
    userRepo = {
      findOne: jest.fn(async () => ({ id: LEAD.userId, auditQuotaDaily: 10 }) as User),
    };
    leadsRepo = {
      findByIdAndUserId: jest.fn(async () => LEAD as unknown as Lead),
    };

    service = new AuditsService(
      auditRepo as unknown as Repository<Audit>,
      queueRepo as unknown as Repository<WorkflowQueue>,
      userRepo as unknown as Repository<User>,
      leadsRepo as unknown as LeadsRepository,
      {} as ConfigService<AppConfig>,
    );
  });

  it('crée un audit PENDING et enqueue un job AUDIT portant auditId/website/leadId', async () => {
    const result = await service.runAudit(LEAD.userId, LEAD.id);

    expect(result).toEqual({ auditId: 'audit-new', queued: true });
    expect(queueRepo.create).toHaveBeenCalledWith({
      workflowType: WorkflowType.AUDIT,
      leadId: LEAD.id,
      payload: { auditId: 'audit-new', website: LEAD.website, leadId: LEAD.id },
      status: QueueStatus.PENDING,
    });
    expect(queueRepo.save).toHaveBeenCalledTimes(1);
  });

  it('prend le verrou advisory par utilisateur AVANT de compter le quota', async () => {
    await service.runAudit(LEAD.userId, LEAD.id);

    // L'ordre est TOUT le correctif : compter puis verrouiller laisserait N
    // requêtes concurrentes lire le même compteur "avant" et dépasser toutes
    // le quota. On vérifie donc la séquence, pas la simple présence.
    expect(queryCalls.map(([sql]) => sql.replace(/\s+/g, ' ')).map((sql) =>
      sql.includes('pg_advisory_xact_lock') ? 'LOCK' : sql,
    )).toEqual(['LOCK', 'COUNT_AUDITS_TODAY']);
    // La clé est portée par l'utilisateur, jamais par le lead : deux leads
    // différents du même compte doivent se sérialiser (c'est tout l'objet du
    // verrou — le cas "même lead" est déjà couvert par l'index de V26).
    expect(queryCalls[0][1]).toEqual([`${LEAD.userId}:audit-quota`]);
  });

  it('refuse un lead qui n\'appartient pas à l\'utilisateur, sans rien enqueuer', async () => {
    leadsRepo.findByIdAndUserId.mockResolvedValueOnce(null);

    await expect(service.runAudit(LEAD.userId, LEAD.id)).rejects.toBeInstanceOf(NotFoundException);
    expect(auditRepo.manager.transaction).not.toHaveBeenCalled();
    expect(queueRepo.save).not.toHaveBeenCalled();
  });

  it('refuse au-delà du quota journalier et n\'enqueue aucun job', async () => {
    auditsTodayCount = 10; // === auditQuotaDaily

    await expect(service.runAudit(LEAD.userId, LEAD.id)).rejects.toThrow(/Quota journalier/);
    expect(queueRepo.save).not.toHaveBeenCalled();
  });

  it('autorise le dernier audit sous le quota (borne stricte, pas de off-by-one)', async () => {
    auditsTodayCount = 9; // 10e audit de la journée

    await expect(service.runAudit(LEAD.userId, LEAD.id)).resolves.toEqual({ auditId: 'audit-new', queued: true });
  });

  it('refuse si un audit PENDING existe déjà pour ce lead', async () => {
    store.push(audit(AuditStatusEntity.PENDING));

    await expect(service.runAudit(LEAD.userId, LEAD.id)).rejects.toThrow(/déjà en attente/);
    expect(queueRepo.save).not.toHaveBeenCalled();
  });

  it('refuse si un audit IN_PROGRESS existe déjà pour ce lead', async () => {
    store.push(audit(AuditStatusEntity.IN_PROGRESS));

    await expect(service.runAudit(LEAD.userId, LEAD.id)).rejects.toThrow(/déjà en cours/);
    expect(queueRepo.save).not.toHaveBeenCalled();
  });

  // ── Prémisse du bouton « Relancer l'audit » (fiche lead) ──────────────────
  it('AUTORISE une relance après un audit FAILED — le bouton « Relancer » en dépend', async () => {
    store.push(audit(AuditStatusEntity.FAILED));

    await expect(service.runAudit(LEAD.userId, LEAD.id)).resolves.toEqual({ auditId: 'audit-new', queued: true });
    expect(queueRepo.save).toHaveBeenCalledTimes(1);
  });

  it('autorise un nouvel audit après un audit DONE (ré-audit d\'un site qui a évolué)', async () => {
    store.push(audit(AuditStatusEntity.DONE));

    await expect(service.runAudit(LEAD.userId, LEAD.id)).resolves.toEqual({ auditId: 'audit-new', queued: true });
  });

  it('traduit une violation 23505 en message FR explicite (dernier rempart V26)', async () => {
    saveImpl = async () => {
      throw new QueryFailedError('INSERT INTO audits ...', undefined, { code: '23505' } as unknown as Error);
    };

    await expect(service.runAudit(LEAD.userId, LEAD.id)).rejects.toEqual(
      new BadRequestException('Un audit est déjà en attente ou en cours pour ce lead.'),
    );
    expect(queueRepo.save).not.toHaveBeenCalled();
  });

  it('laisse remonter une erreur DB non-23505 au lieu de l\'avaler', async () => {
    const boom = new QueryFailedError('INSERT INTO audits ...', undefined, { code: '40001' } as unknown as Error);
    saveImpl = async () => {
      throw boom;
    };

    await expect(service.runAudit(LEAD.userId, LEAD.id)).rejects.toBe(boom);
    expect(queueRepo.save).not.toHaveBeenCalled();
  });

  it('ne bloque pas sur le quota si l\'utilisateur est introuvable (le lead, lui, a été vérifié)', async () => {
    userRepo.findOne.mockResolvedValueOnce(null);
    auditsTodayCount = 9999;

    await expect(service.runAudit(LEAD.userId, LEAD.id)).resolves.toEqual({ auditId: 'audit-new', queued: true });
  });
});
