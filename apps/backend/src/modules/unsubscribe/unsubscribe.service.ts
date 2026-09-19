import { randomBytes } from 'crypto';
import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';
import { ConfigService } from '@nestjs/config';
import { OutreachRecipient } from '@/database/entities/outreach-recipient.entity';
import { FollowUp } from '@/database/entities/follow-up.entity';
import { Lead } from '@/database/entities/lead.entity';
import { User } from '@/database/entities/user.entity';
import { FollowUpStatus } from '@/database/entities/enums';
import { AppConfig } from '@/config/configuration';

/** Ce que la page publique a le droit de savoir avant le clic. */
export interface UnsubscribeTarget {
  email: string;
  /** Nom commercial de l'expéditeur, pour que le prospect sache de QUI il se désinscrit. */
  senderName: string;
  alreadyUnsubscribed: boolean;
}

export interface UnsubscribeResult {
  email: string;
  senderName: string;
  /** false quand la désinscription avait déjà été enregistrée (re-clic, scan antivirus). */
  newlyUnsubscribed: boolean;
  /** Relances SCHEDULED annulées par cette désinscription. */
  cancelledFollowUps: number;
}

/**
 * Désinscription des prospects : émission des tokens, consultation de l'état
 * (la garde d'envoi), et traitement du clic depuis la page publique.
 *
 * Voir migration V30 pour le modèle de données et le périmètre
 * (expéditeur, destinataire) de la désinscription.
 */
@Injectable()
export class UnsubscribeService {
  private readonly logger = new Logger(UnsubscribeService.name);

  constructor(
    @InjectRepository(OutreachRecipient)
    private readonly recipientRepo: Repository<OutreachRecipient>,
    @InjectRepository(User) private readonly userRepo: Repository<User>,
    private readonly config: ConfigService<AppConfig>,
  ) {}

  /**
   * Registre du couple (expéditeur, destinataire), créé s'il n'existe pas
   * encore, et renvoyé tel quel sinon — le token doit rester le MÊME d'un
   * email à l'autre (voir V30).
   *
   * Concurrence : l'email initial et une relance peuvent viser la même adresse
   * en même temps. Plutôt qu'un verrou, on s'appuie sur l'index unique
   * (user_id, LOWER(email)) de V30 : `ON CONFLICT DO NOTHING` puis relecture.
   * Le perdant de la course relit simplement la ligne du gagnant, et les deux
   * emails portent le même lien — ce qui est exactement le but.
   */
  async issueToken(userId: string, email: string): Promise<OutreachRecipient> {
    const existing = await this.findRecipient(userId, email);
    if (existing) return existing;

    await this.recipientRepo
      .createQueryBuilder()
      .insert()
      .into(OutreachRecipient)
      .values({ userId, email, unsubscribeToken: randomBytes(32).toString('hex') })
      .orIgnore()
      .execute();

    const created = await this.findRecipient(userId, email);
    if (!created) {
      // Ni trouvé avant, ni inséré, ni trouvé après : la ligne a été supprimée
      // entre les deux (suppression de compte en cours). Rien de récupérable.
      throw new NotFoundException("Impossible d'émettre un lien de désinscription pour cette adresse.");
    }
    return created;
  }

  /**
   * ⚑ LA GARDE. Appelée sur le chemin de CHAQUE email de prospection, depuis
   * ProspectMailerService — point de passage unique des envois.
   *
   * Une adresse absente du registre n'est pas désinscrite : un prospect jamais
   * contacté doit pouvoir l'être une première fois.
   */
  async isUnsubscribed(userId: string, email: string): Promise<boolean> {
    const recipient = await this.findRecipient(userId, email);
    return !!recipient?.unsubscribedAt;
  }

  /** Lien à placer en pied d'email et dans l'en-tête `List-Unsubscribe`. */
  buildUnsubscribeUrl(token: string): string {
    const base = (this.config.get('frontendUrl', { infer: true }) ?? 'http://localhost:3000').replace(
      /\/+$/,
      '',
    );
    return `${base}/unsubscribe/${token}`;
  }

  /**
   * Ce que la page publique affiche AVANT le clic. Volontairement avare : le
   * porteur du token est un inconnu (le lien a pu être transféré, ou suivi par
   * un antivirus), il n'apprend donc que l'adresse concernée et le nom de
   * l'expéditeur — jamais l'identité du lead, ses audits ou son pipeline.
   */
  async describeByToken(token: string): Promise<UnsubscribeTarget> {
    const recipient = await this.findByToken(token);
    return {
      email: recipient.email,
      senderName: await this.resolveSenderName(recipient),
      alreadyUnsubscribed: !!recipient.unsubscribedAt,
    };
  }

  /**
   * Enregistre la désinscription ET annule les relances déjà planifiées.
   *
   * L'annulation n'est PAS un raffinement : sans elle, la garde d'envoi
   * empêcherait bien les relances de partir, mais elles resteraient SCHEDULED
   * — donc ré-enquêtées à chaque tick du scheduler jusqu'à leur échéance, et
   * affichées comme « à venir » dans le Centre de relances alors qu'elles ne
   * partiront jamais. L'utilisateur verrait un planning mensonger.
   *
   * Idempotent : un second appel (re-clic, pré-chargement de lien par un
   * antivirus) ne réécrit pas la date d'origine — c'est elle qui fait foi en
   * cas de contestation.
   */
  async unsubscribeByToken(token: string, reason?: string): Promise<UnsubscribeResult> {
    const recipient = await this.findByToken(token);
    const senderName = await this.resolveSenderName(recipient);

    if (recipient.unsubscribedAt) {
      return { email: recipient.email, senderName, newlyUnsubscribed: false, cancelledFollowUps: 0 };
    }

    const cancelledFollowUps = await this.recipientRepo.manager.transaction(async (manager) => {
      // Re-lecture verrouillée : deux clics simultanés (double-clic, antivirus
      // qui suit le lien en même temps que l'humain) ne doivent pas annuler
      // les relances deux fois ni écraser la date de désinscription.
      const locked = await manager.findOne(OutreachRecipient, {
        where: { id: recipient.id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!locked || locked.unsubscribedAt) return 0;

      locked.unsubscribedAt = new Date();
      locked.unsubscribeReason = reason?.trim() ? reason.trim().slice(0, 1000) : null;
      await manager.save(locked);

      return this.cancelScheduledFollowUps(manager, locked.userId, locked.email);
    });

    this.logger.log(
      `Unsubscribe recorded for recipient ${recipient.id} (user ${recipient.userId}) — ${cancelledFollowUps} scheduled follow-up(s) cancelled`,
    );

    return { email: recipient.email, senderName, newlyUnsubscribed: true, cancelledFollowUps };
  }

  /**
   * Annule les relances SCHEDULED de TOUS les leads de cet expéditeur portant
   * cette adresse de contact — pas seulement le lead à l'origine de l'email.
   * Le même prospect peut avoir été importé deux fois (CSV puis Découverte) :
   * ne traiter qu'un seul lead laisserait les relances de l'autre partir, et
   * une seule fuite suffit à mettre le client en faute.
   */
  private async cancelScheduledFollowUps(
    manager: EntityManager,
    userId: string,
    email: string,
  ): Promise<number> {
    const leads = await manager
      .createQueryBuilder(Lead, 'lead')
      .select('lead.id', 'id')
      .where('lead.userId = :userId', { userId })
      .andWhere('LOWER(lead.contactEmail) = LOWER(:email)', { email })
      .getRawMany<{ id: string }>();

    if (leads.length === 0) return 0;

    const result = await manager
      .createQueryBuilder()
      .update(FollowUp)
      .set({
        status: FollowUpStatus.CANCELLED,
        // Affiché tel quel dans l'onglet Historique du Centre de relances → FR
        skipReason: 'Le destinataire s’est désinscrit',
      })
      .where('lead_id IN (:...leadIds)', { leadIds: leads.map((l) => l.id) })
      .andWhere('status = :status', { status: FollowUpStatus.SCHEDULED })
      .execute();

    return result.affected ?? 0;
  }

  private async findRecipient(userId: string, email: string): Promise<OutreachRecipient | null> {
    return this.recipientRepo
      .createQueryBuilder('r')
      .where('r.userId = :userId', { userId })
      .andWhere('LOWER(r.email) = LOWER(:email)', { email })
      .getOne();
  }

  private async findByToken(token: string): Promise<OutreachRecipient> {
    // Message volontairement identique quel que soit le motif : un lien
    // tronqué par un client mail et un token inventé donnent la même réponse.
    const notFound = new NotFoundException('Ce lien de désinscription est invalide ou a expiré.');
    if (!token || !/^[a-f0-9]{64}$/i.test(token)) throw notFound;

    const recipient = await this.recipientRepo.findOne({ where: { unsubscribeToken: token } });
    if (!recipient) throw notFound;
    return recipient;
  }

  /**
   * Nom affiché de l'expéditeur. La relation `user` n'est volontairement pas
   * chargée en eager : le chemin d'envoi appelle `issueToken` sur chaque email
   * et n'a aucun besoin de ce JOIN. La page publique, elle, est appelée une
   * fois par clic — le coût d'une requête dédiée y est sans importance.
   */
  private async resolveSenderName(recipient: OutreachRecipient): Promise<string> {
    const user = await this.userRepo.findOne({ where: { id: recipient.userId } });
    return user?.fullName?.trim() || 'cet expéditeur';
  }
}
