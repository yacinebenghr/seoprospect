import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { DataSource } from 'typeorm';
import { RealtimeBroadcastService } from '@/modules/pipeline/realtime-broadcast.service';
import { Audit } from '@/database/entities/audit.entity';
import { Message } from '@/database/entities/message.entity';
import { AuditStatusEntity, MessageStatusEntity, QueueStatus } from '@/database/entities/enums';

/**
 * Filet de sécurité sur le dernier reste du motif « intention vs fait accompli »
 * de la file de workflows.
 *
 * `WorkflowsScheduler.processItem` marque l'item de file DONE dès que le POST
 * vers n8n répond 200 — sur l'INTENTION que n8n fasse le travail, pas sur le
 * FAIT qu'il l'ait fait. Pour AUDIT et MESSAGE c'est tenable tant que n8n
 * rappelle `/workflows/callback/{audit,message}`, et c'est ce callback qui écrit
 * l'état terminal (DONE ou FAILED). Mais si n8n accepte le webhook **puis
 * meurt** — crash du conteneur, exception non gérée dans le workflow, callback
 * perdu, secret webhook invalide côté backend, redéploiement en plein vol —
 * personne ne rappelle jamais. Et comme l'item de file est déjà DONE :
 *   - aucun retry : `dispatchPendingWorkflows` ne regarde que les items PENDING ;
 *   - aucune erreur : `markFailed` n'est jamais appelé, donc pas de DEAD, donc
 *     pas de bascule de l'audit en FAILED par `processItem` ;
 *   - l'audit reste `PENDING` **pour toujours**, spinner éternel dans l'UI.
 *
 * Pour un audit c'est pire qu'un spinner : `AuditsService.runAudit` refuse de
 * lancer un nouvel audit tant qu'il en existe un PENDING ou IN_PROGRESS pour le
 * lead (double garde applicative + index unique `idx_audits_unique_active_per_lead`).
 * Un audit orphelin **condamne donc définitivement le lead** — l'utilisateur ne
 * peut plus jamais l'auditer, et le message d'erreur qu'il reçoit (« Un audit
 * est déjà en attente pour ce lead ») lui décrit un état qui ne bougera plus.
 *
 * Ce service rétablit l'invariant manquant, formulé sans référence à n8n pour
 * qu'il tienne quel que soit le chemin d'exécution :
 *
 *   **Aucun audit / message ne peut rester dans un état non terminal alors
 *   qu'aucun job de file vivant ne peut plus le faire avancer.**
 *
 * La détection ne suppose donc rien sur QUI devait traiter le job : elle
 * constate qu'il ne reste aucun item PENDING/PROCESSING capable de reprendre la
 * ligne. Cela couvre aussi le cas où l'enqueue a échoué après la création de la
 * ligne PENDING (les deux écritures ne sont pas dans la même transaction, cf.
 * `AuditsService.runAudit`), et le cas où l'item a été perdu en base.
 *
 * Symétrique de `WorkflowsScheduler.onModuleInit`, qui récupère déjà les items
 * de file bloqués en PROCESSING au démarrage : ici on récupère les lignes
 * métier bloquées alors que la file, elle, se croit à jour.
 *
 * Un callback n8n tardif reste prioritaire : `CallbackController` retrouve
 * l'audit par son id quel que soit son statut et réécrit DONE par-dessus le
 * FAILED posé ici. Le délai de grâce est là pour rendre ce cas rare, pas
 * impossible.
 */

/**
 * Un audit/message plus vieux que ce délai et sans job de file vivant est
 * considéré comme abandonné. Large exprès : un audit PageSpeed + Claude prend
 * typiquement 30–90 s, et la file retente avec un backoff exponentiel
 * (2, 4, 8 min — cf. `WorkflowQueue.scheduleNextAttempt`) pendant lequel un job
 * PENDING existe et protège la ligne de toute façon. 30 min ne coûte donc qu'à
 * l'utilisateur d'un vrai orphelin, et jamais un faux positif sur un job lent.
 */
const ORPHAN_GRACE_PERIOD_MS = 30 * 60 * 1000;

/** Statuts de file signifiant « ce job peut encore faire avancer la ligne ». */
const LIVE_QUEUE_STATUSES: readonly QueueStatus[] = [QueueStatus.PENDING, QueueStatus.PROCESSING];

/** Garde-fou : un batch anormalement gros signale un incident, pas un orphelin isolé. */
const REAP_BATCH_LIMIT = 200;

const ORPHAN_ERROR_MESSAGE =
  "Traitement interrompu : aucune réponse du moteur d'automatisation. Relancez l'opération.";

interface OrphanRow {
  id: string;
  leadId: string;
  userId: string;
}

@Injectable()
export class OrphanReaperService {
  private readonly logger = new Logger(OrphanReaperService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly realtime: RealtimeBroadcastService,
  ) {}

  @Cron('0 */5 * * * *')
  async reapOrphanedWorkflows(): Promise<void> {
    // Les deux passes sont indépendantes : un échec sur les audits ne doit pas
    // empêcher les messages d'être récupérés (et réciproquement).
    await this.runPass('audits', () => this.reapOrphanedAudits());
    await this.runPass('messages', () => this.reapOrphanedMessages());
  }

  private async runPass(label: string, pass: () => Promise<number>): Promise<void> {
    try {
      const reaped = await pass();
      if (reaped > 0) {
        this.logger.warn(`Reaped ${reaped} orphaned ${label} (no live queue job, past grace period)`);
      }
    } catch (err) {
      this.logger.error(`Orphan reaper pass failed for ${label}`, err);
    }
  }

  private async reapOrphanedAudits(): Promise<number> {
    const orphans = await this.findOrphans('audits', 'created_at', 'auditId', [
      AuditStatusEntity.PENDING,
      AuditStatusEntity.IN_PROGRESS,
    ]);
    if (orphans.length === 0) return 0;

    // Le `andWhere` sur le statut n'est pas décoratif : entre le SELECT ci-dessus
    // et cet UPDATE, un callback n8n tardif a pu écrire DONE. Sans cette garde on
    // écraserait un audit réussi par un FAILED — le callback doit gagner.
    const result = await this.dataSource
      .createQueryBuilder()
      .update(Audit)
      .set({ status: AuditStatusEntity.FAILED, lastError: ORPHAN_ERROR_MESSAGE })
      .where('id IN (:...ids)', { ids: orphans.map((o) => o.id) })
      .andWhere('status IN (:...statuses)', {
        statuses: [AuditStatusEntity.PENDING, AuditStatusEntity.IN_PROGRESS],
      })
      .execute();

    // Canal scopé par utilisateur (jamais de canal global : fuite trans-tenant),
    // même paire de diffusions que le chemin d'échec de WorkflowsScheduler pour
    // que l'UI réagisse identiquement, d'où que vienne l'échec.
    for (const orphan of orphans) {
      void this.realtime.broadcast(`user:${orphan.userId}:audit-updates`, 'update', {
        id: orphan.id,
        status: AuditStatusEntity.FAILED,
        lead_id: orphan.leadId,
      });
      void this.realtime.broadcast(`audits:${orphan.leadId}`, 'update', { leadId: orphan.leadId });
    }

    return result.affected ?? orphans.length;
  }

  private async reapOrphanedMessages(): Promise<number> {
    const orphans = await this.findOrphans('messages', 'generated_at', 'messageId', [
      MessageStatusEntity.PENDING,
    ]);
    if (orphans.length === 0) return 0;

    const result = await this.dataSource
      .createQueryBuilder()
      .update(Message)
      .set({ status: MessageStatusEntity.FAILED, lastError: ORPHAN_ERROR_MESSAGE })
      .where('id IN (:...ids)', { ids: orphans.map((o) => o.id) })
      .andWhere('status = :status', { status: MessageStatusEntity.PENDING })
      .execute();

    return result.affected ?? orphans.length;
  }

  /**
   * SQL brut plutôt que query builder : la jointure porte sur `payload->>'<clé>'`
   * (jsonb), que le query builder ne sait pas exprimer proprement, et le NOT
   * EXISTS est le cœur de la détection — mieux vaut le lire en clair.
   *
   * `table` et `timestampColumn` ne viennent jamais d'une entrée utilisateur
   * (littéraux appelés depuis ce fichier uniquement) ; tout le reste est
   * paramétré.
   *
   * Les `::text` sur les statuts : `audits.status` et `workflow_queue.status`
   * sont de vrais types ENUM Postgres (`audit_status`, `queue_status`, cf.
   * migrations V04/V05) et node-postgres envoie un tableau de chaînes.
   *
   * CORRECTION 16/09 — le commentaire précédent affirmait que ces casts étaient
   * « obligatoires » et que la requête échouerait sans eux. C'est faux, et ça
   * n'avait jamais été exécuté : requête vérifiée contre un vrai Postgres, les
   * deux formes passent. Postgres résout le paramètre non typé en
   * `audit_status[]` tout seul. Les casts sont conservés parce qu'ils rendent
   * explicite le fait qu'on compare à des chaînes venant du code TS, mais ils
   * ne sont pas load-bearing : les retirer ne casserait rien (et redonnerait
   * l'usage de l'index sur `status`). Ne pas les restaurer « pour éviter une
   * erreur » ailleurs sans avoir constaté l'erreur.
   *
   * Le cast fait perdre l'usage de l'index sur `status`, ce qui est sans
   * conséquence ici : le cron tourne toutes les 5 min sur des volumes par lead,
   * et le NOT EXISTS sur `payload->>'...'` n'est de toute façon pas indexable
   * en l'état.
   */
  private async findOrphans(
    table: 'audits' | 'messages',
    timestampColumn: 'created_at' | 'generated_at',
    payloadKey: 'auditId' | 'messageId',
    nonTerminalStatuses: readonly string[],
  ): Promise<OrphanRow[]> {
    const cutoff = new Date(Date.now() - ORPHAN_GRACE_PERIOD_MS);

    return (await this.dataSource.query(
      `SELECT t.id AS "id", t.lead_id AS "leadId", l.user_id AS "userId"
         FROM ${table} t
         JOIN leads l ON l.id = t.lead_id
        WHERE t.status::text = ANY($1)
          AND t.${timestampColumn} < $2
          AND NOT EXISTS (
                SELECT 1
                  FROM workflow_queue wq
                 WHERE wq.payload->>'${payloadKey}' = t.id::text
                   AND wq.status::text = ANY($3)
              )
        ORDER BY t.${timestampColumn} ASC
        LIMIT $4`,
      [nonTerminalStatuses, cutoff, LIVE_QUEUE_STATUSES, REAP_BATCH_LIMIT],
    )) as OrphanRow[];
  }
}
