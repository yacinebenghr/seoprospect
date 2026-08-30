import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Brackets, EntityManager, QueryFailedError, Repository } from 'typeorm';
import { OutreachEmail } from '@/database/entities/outreach-email.entity';
import { DeliveryStatus } from '@/database/entities/enums';
import { getDayBoundaries } from '@/common/utils/timezone.util';

/**
 * Primitives partagées de réservation du quota d'emails journalier, extraites
 * le 30/08 de OutreachService.sendEmail (seul appelant jusqu'ici) pour être
 * réutilisées par DirectProcessorService.processFollowUp (relances J+3/J+7/
 * J+14) — qui vérifiait son propre quota via un simple SELECT non verrouillé,
 * ignorant les réservations PENDING en cours. Deux appelants avec CHACUN sa
 * propre copie de cette logique de verrouillage/comptage auraient fini par
 * diverger (c'est exactement ce qui s'est produit : le correctif du 29/08 sur
 * l'envoi initial n'avait pas été répercuté sur le worker de relances).
 *
 * Pattern (voir migration V27 pour le détail du raisonnement) : la RÉSERVATION
 * (verrou advisory + comptage + INSERT PENDING) est rapide et doit rester
 * sous transaction ; l'envoi SMTP/SendGrid lui-même (lent, jusqu'à 30s) doit
 * se faire HORS verrou. D'où la séparation en 3 étapes séparées ci-dessous
 * plutôt qu'une seule méthode "tout-en-un" : chaque appelant a des besoins
 * différents entre le comptage et l'insertion (ex. le check anti-doublon de
 * l'email initial n'a pas d'équivalent pour les relances) et doit pouvoir
 * intercaler sa propre logique entre les deux, à l'intérieur de la même
 * transaction verrouillée.
 */
@Injectable()
export class EmailQuotaReservationService {
  constructor(
    @InjectRepository(OutreachEmail) private readonly outreachRepo: Repository<OutreachEmail>,
  ) {}

  /**
   * Acquiert le verrou advisory Postgres par utilisateur pour la durée de la
   * transaction courante (`manager` doit provenir de `repo.manager.transaction`
   * ou d'un `QueryRunner` en transaction). Sérialise toute réservation/
   * dédoublonnage concurrent pour ce même utilisateur — email initial ET
   * relance confondus, puisque les deux appelants partagent la même clé.
   */
  async acquireLock(manager: EntityManager, userId: string): Promise<void> {
    await manager.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`${userId}:email-quota`]);
  }

  /**
   * Compte les emails qui consomment le quota du jour (heure de Paris) pour
   * cet utilisateur : ceux réellement envoyés aujourd'hui (SENT/OPENED/
   * REPLIED/BOUNCED) + toute réservation PENDING de moins de 2 minutes (fenêtre
   * de grâce couvrant le pire cas d'un envoi en cours ou d'un process tué en
   * plein envoi — voir migration V27). Doit être appelé après `acquireLock`
   * dans la même transaction pour que le compte soit fiable face à des
   * réservations concurrentes.
   */
  async countTodayEmails(manager: EntityManager, userId: string): Promise<number> {
    const { start: today, end: tomorrow } = getDayBoundaries();

    return manager
      .createQueryBuilder(OutreachEmail, 'o')
      .innerJoin('o.lead', 'l')
      .where('l.userId = :userId', { userId })
      .andWhere(
        new Brackets((qb) => {
          qb.where(
            'o.deliveryStatus IN (:...sentStatuses) AND o.sentAt >= :today AND o.sentAt < :tomorrow',
            {
              sentStatuses: [
                DeliveryStatus.SENT,
                DeliveryStatus.OPENED,
                DeliveryStatus.REPLIED,
                DeliveryStatus.BOUNCED,
              ],
              today,
              tomorrow,
            },
          ).orWhere("o.deliveryStatus = 'PENDING' AND o.createdAt >= NOW() - INTERVAL '2 minutes'");
        }),
      )
      .getCount();
  }

  /**
   * Insère la ligne de réservation (delivery_status = PENDING, sent_at NULL)
   * qui "gèle" le slot de quota le temps de l'envoi réel. Doit être appelée
   * dans la même transaction verrouillée que `countTodayEmails`, juste avant
   * de sortir de la transaction pour effectuer l'appel réseau. `conflictMessage`
   * est renvoyé au lieu de l'erreur Postgres brute si un index unique rejette
   * l'insertion (dernier rempart contre une course concurrente malgré le
   * verrou — ex. idx_outreach_emails_unique_initial_send pour l'email initial).
   */
  async insertReservation(
    manager: EntityManager,
    data: Pick<OutreachEmail, 'leadId' | 'messageId' | 'subject' | 'body'> &
      Partial<Pick<OutreachEmail, 'type'>>,
    conflictMessage: string,
  ): Promise<OutreachEmail> {
    const reserved = manager.create(OutreachEmail, {
      ...data,
      type: data.type ?? null,
      sentAt: null,
      deliveryStatus: DeliveryStatus.PENDING,
    });
    try {
      await manager.save(reserved);
    } catch (err: unknown) {
      if (err instanceof QueryFailedError && (err.driverError as { code?: string })?.code === '23505') {
        throw new BadRequestException(conflictMessage);
      }
      throw err;
    }
    return reserved;
  }

  /** Fait évoluer une réservation PENDING vers SENT après un envoi réussi. */
  async markSent(
    email: OutreachEmail,
    providerMessageId: string | undefined,
    provider: string,
  ): Promise<void> {
    email.sentAt = new Date();
    email.deliveryStatus = DeliveryStatus.SENT;
    email.providerMessageId = providerMessageId ?? null;
    email.provider = provider;
    await this.outreachRepo.save(email);
  }

  /**
   * Fait évoluer une réservation PENDING vers FAILED après un échec d'envoi —
   * l'email n'est jamais parti, ne doit bloquer ni le quota (exclu du comptage
   * ci-dessus au-delà de 2 minutes) ni un nouvel essai sur le même lead.
   */
  async markFailed(email: OutreachEmail): Promise<void> {
    await this.outreachRepo.update(email.id, { deliveryStatus: DeliveryStatus.FAILED });
  }
}
