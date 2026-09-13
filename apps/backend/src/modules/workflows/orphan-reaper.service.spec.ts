import { DataSource } from 'typeorm';
import { OrphanReaperService } from './orphan-reaper.service';
import { RealtimeBroadcastService } from '@/modules/pipeline/realtime-broadcast.service';
import { Audit } from '@/database/entities/audit.entity';
import { Message } from '@/database/entities/message.entity';
import { AuditStatusEntity, MessageStatusEntity, QueueStatus } from '@/database/entities/enums';

/**
 * Le reaper est un filet : par construction, il ne s'exécute que quand tout le
 * reste a déjà échoué (n8n a accepté le webhook puis est mort, le callback s'est
 * perdu, l'enqueue a échoué après la création de la ligne PENDING). Il ne se
 * manifeste donc jamais en dev — exactement comme l'aiguillage du scheduler, et
 * pour la même raison : `N8N_BASE_URL` pointe par défaut sur un localhost qui
 * refuse la connexion, donc on retombe toujours sur le worker interne, qui lui
 * écrit bien un état terminal.
 *
 * Ce qui doit rester verrouillé ici tient en trois points, et chacun a un coût
 * réel s'il casse :
 *   - ne JAMAIS moissonner une ligne encore rattrapable (un job de file vivant,
 *     ou un délai de grâce non écoulé) → sinon on marque FAILED un audit qui
 *     était simplement en train de tourner ;
 *   - un callback tardif gagne toujours (garde de statut dans l'UPDATE) →
 *     sinon on écrase un audit réussi par un FAILED ;
 *   - l'UI est prévenue (diffusions temps réel) → sans ça le spinner qu'on
 *     prétend éteindre reste allumé jusqu'au prochain rechargement.
 */
describe('OrphanReaperService — récupération des lignes abandonnées par la file', () => {
  let dataSource: { query: jest.Mock; createQueryBuilder: jest.Mock };
  let realtime: { broadcast: jest.Mock };
  let reaper: OrphanReaperService;

  /** Toutes les mises à jour passées par createQueryBuilder().update(X).set(Y). */
  let updates: { entity: unknown; values: Record<string, unknown> }[];
  /** Toutes les clauses where/andWhere, pour vérifier les gardes. */
  let wheres: { clause: string; params: Record<string, unknown> }[];

  const AUDIT_ID = 'audit-1';
  const MESSAGE_ID = 'msg-1';
  const LEAD_ID = 'lead-1';
  const USER_ID = 'user-1';

  const anAuditOrphan = () => ({ id: AUDIT_ID, leadId: LEAD_ID, userId: USER_ID });
  const aMessageOrphan = () => ({ id: MESSAGE_ID, leadId: LEAD_ID, userId: USER_ID });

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

  /**
   * Fait répondre les deux SELECT du reaper : le 1er porte sur `audits`, le 2nd
   * sur `messages` (ordre fixé par reapOrphanedWorkflows).
   */
  function orphansFound(audits: unknown[], messages: unknown[]): void {
    dataSource.query.mockReset();
    dataSource.query.mockResolvedValueOnce(audits).mockResolvedValueOnce(messages);
  }

  function updateFor(entity: unknown): Record<string, unknown> | undefined {
    const match = updates.filter((u) => u.entity === entity);
    return match.length ? match[match.length - 1].values : undefined;
  }

  /** Le SQL du SELECT des audits (1er appel) / des messages (2e appel). */
  const auditSelect = () => dataSource.query.mock.calls[0] as [string, unknown[]];
  const messageSelect = () => dataSource.query.mock.calls[1] as [string, unknown[]];

  beforeEach(() => {
    jest.clearAllMocks();
    updates = [];
    wheres = [];

    realtime = { broadcast: jest.fn() };

    dataSource = {
      query: jest.fn().mockResolvedValue([]),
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
        for (const name of ['where', 'andWhere'] as const) {
          const original = builder[name];
          builder[name] = jest.fn((clause: string, params: Record<string, unknown> = {}) => {
            wheres.push({ clause, params });
            return original(clause, params);
          }) as jest.Mock;
        }
        return builder;
      }),
    };

    reaper = new OrphanReaperService(
      dataSource as unknown as DataSource,
      realtime as unknown as RealtimeBroadcastService,
    );
  });

  describe('détection : ne moissonner que ce que plus rien ne peut rattraper', () => {
    it("n'écrit rien quand aucun orphelin n'est trouvé", async () => {
      orphansFound([], []);

      await reaper.reapOrphanedWorkflows();

      expect(dataSource.createQueryBuilder).not.toHaveBeenCalled();
      expect(realtime.broadcast).not.toHaveBeenCalled();
    });

    it('exclut les lignes ayant encore un job de file PENDING ou PROCESSING', async () => {
      // C'est LE garde-fou de la détection : tant qu'un job est vivant, la ligne
      // est encore rattrapable (retry en backoff, worker en cours) et la
      // moissonner reviendrait à marquer FAILED un audit qui tourne.
      await reaper.reapOrphanedWorkflows();

      for (const [sql, params] of [auditSelect(), messageSelect()]) {
        expect(sql).toContain('NOT EXISTS');
        expect(sql).toContain('workflow_queue');
        expect(params).toContainEqual([QueueStatus.PENDING, QueueStatus.PROCESSING]);
      }
    });

    it('rattache le job de file à la ligne via la clé de payload correspondante', async () => {
      await reaper.reapOrphanedWorkflows();

      expect(auditSelect()[0]).toContain("wq.payload->>'auditId'");
      expect(messageSelect()[0]).toContain("wq.payload->>'messageId'");
    });

    it('ne considère que les lignes plus vieilles que le délai de grâce', async () => {
      const before = Date.now();

      await reaper.reapOrphanedWorkflows();

      const cutoff = auditSelect()[1][1] as Date;
      expect(cutoff).toBeInstanceOf(Date);
      // 30 min de grâce : largement au-delà d'un audit lent (30–90 s), et de
      // toute façon doublé par la garde « job de file vivant » ci-dessus.
      expect(before - cutoff.getTime()).toBeGreaterThanOrEqual(30 * 60 * 1000);
      expect(Date.now() - cutoff.getTime()).toBeLessThan(31 * 60 * 1000);
    });

    it('ne cible que les statuts non terminaux (jamais un DONE ou un FAILED)', async () => {
      await reaper.reapOrphanedWorkflows();

      // Un audit peut être abandonné en PENDING (dispatché à n8n, jamais rappelé)
      // comme en IN_PROGRESS (worker interne mort en plein traitement).
      expect(auditSelect()[1][0]).toEqual([
        AuditStatusEntity.PENDING,
        AuditStatusEntity.IN_PROGRESS,
      ]);
      expect(messageSelect()[1][0]).toEqual([MessageStatusEntity.PENDING]);
    });

    it('plafonne le lot pour ne pas transformer un incident en écriture massive', async () => {
      await reaper.reapOrphanedWorkflows();

      expect(auditSelect()[0]).toContain('LIMIT');
      expect(auditSelect()[1][3]).toBe(200);
    });
  });

  describe('audits orphelins', () => {
    it("passe l'audit en FAILED avec une raison explicite et actionnable", async () => {
      orphansFound([anAuditOrphan()], []);

      await reaper.reapOrphanedWorkflows();

      const values = updateFor(Audit);
      expect(values?.['status']).toBe(AuditStatusEntity.FAILED);
      // Sans `lastError`, l'UI affiche un échec générique et l'utilisateur ne
      // sait pas qu'il peut simplement relancer.
      expect(typeof values?.['lastError']).toBe('string');
      expect(values?.['lastError']).not.toHaveLength(0);
    });

    it('ne touche pas un audit qu’un callback tardif vient de terminer', async () => {
      orphansFound([anAuditOrphan()], []);

      await reaper.reapOrphanedWorkflows();

      // Entre le SELECT et l'UPDATE, un callback n8n en retard peut écrire DONE.
      // La garde de statut dans l'UPDATE est ce qui empêche d'écraser un audit
      // réussi par un FAILED — le callback doit toujours gagner.
      const guard = wheres.find((w) => w.clause.includes('status IN'));
      expect(guard).toBeDefined();
      expect(guard?.params['statuses']).toEqual([
        AuditStatusEntity.PENDING,
        AuditStatusEntity.IN_PROGRESS,
      ]);
    });

    it("prévient l'UI sur le canal scopé par utilisateur, jamais un canal global", async () => {
      orphansFound([anAuditOrphan()], []);

      await reaper.reapOrphanedWorkflows();

      // Un canal global ferait fuiter l'activité d'un tenant vers les autres.
      expect(realtime.broadcast).toHaveBeenCalledWith(
        `user:${USER_ID}:audit-updates`,
        'update',
        expect.objectContaining({ id: AUDIT_ID, status: 'FAILED', lead_id: LEAD_ID }),
      );
      expect(realtime.broadcast).toHaveBeenCalledWith(`audits:${LEAD_ID}`, 'update', {
        leadId: LEAD_ID,
      });
    });

    it('moissonne tout le lot, pas seulement le premier', async () => {
      orphansFound(
        [anAuditOrphan(), { id: 'audit-2', leadId: 'lead-2', userId: 'user-2' }],
        [],
      );

      await reaper.reapOrphanedWorkflows();

      const ids = wheres.find((w) => w.clause.includes('id IN'))?.params['ids'];
      expect(ids).toEqual([AUDIT_ID, 'audit-2']);
    });
  });

  describe('messages orphelins', () => {
    it('passe le message en FAILED avec une raison explicite', async () => {
      orphansFound([], [aMessageOrphan()]);

      await reaper.reapOrphanedWorkflows();

      const values = updateFor(Message);
      expect(values?.['status']).toBe(MessageStatusEntity.FAILED);
      expect(typeof values?.['lastError']).toBe('string');
    });

    it('garde le statut PENDING dans l’UPDATE pour laisser gagner un callback tardif', async () => {
      orphansFound([], [aMessageOrphan()]);

      await reaper.reapOrphanedWorkflows();

      const guard = wheres.find((w) => w.clause.includes('status = :status'));
      expect(guard?.params['status']).toBe(MessageStatusEntity.PENDING);
    });
  });

  describe('robustesse', () => {
    it('récupère quand même les messages si la passe audits échoue', async () => {
      // Les deux passes sont indépendantes ; une erreur SQL sur l'une ne doit pas
      // laisser les orphelins de l'autre bloqués jusqu'au prochain tick.
      dataSource.query.mockReset();
      dataSource.query
        .mockRejectedValueOnce(new Error('deadlock detected'))
        .mockResolvedValueOnce([aMessageOrphan()]);

      await expect(reaper.reapOrphanedWorkflows()).resolves.toBeUndefined();

      expect(updateFor(Message)?.['status']).toBe(MessageStatusEntity.FAILED);
    });

    it('ne propage jamais une erreur au scheduler Nest (le cron ne doit pas mourir)', async () => {
      dataSource.query.mockReset();
      dataSource.query.mockRejectedValue(new Error('connection terminated'));

      await expect(reaper.reapOrphanedWorkflows()).resolves.toBeUndefined();
    });
  });
});
