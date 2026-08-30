import { BadRequestException } from '@nestjs/common';
import { EntityManager, QueryFailedError, Repository } from 'typeorm';
import { EmailQuotaReservationService } from './email-quota-reservation.service';
import { OutreachEmail } from '@/database/entities/outreach-email.entity';
import { DeliveryStatus, FollowUpType } from '@/database/entities/enums';

/**
 * Ce fichier n'a jamais pu être exécuté dans le sandbox de session (pnpm
 * install impossible sur ce mount — voir STATUS.md, section "Point
 * d'attention infra"). À faire tourner (`pnpm test outreach`) dès qu'un
 * environnement avec node_modules valide est disponible, avant de faire
 * confiance à ces cas au-delà de la relecture manuelle.
 *
 * Ces tests couvrent les 3 comportements les plus sensibles de
 * EmailQuotaReservationService — la seule protection contre un dépassement
 * du quota d'emails, principal levier de monétisation du produit (voir
 * migration V27 et son propre JSDoc pour le raisonnement complet) :
 *   1. une insertion réussie produit bien une ligne PENDING, jamais SENT
 *      directement (c'est l'envoi, hors de cette classe, qui la fait évoluer) ;
 *   2. une violation de contrainte unique (23505) à l'insertion — dernier
 *      rempart contre une course concurrente malgré le verrou advisory — est
 *      traduite en erreur lisible plutôt que de laisser fuiter le code
 *      Postgres brut ;
 *   3. markSent / markFailed font évoluer une réservation existante sans en
 *      recréer une (elle porte l'index unique anti-doublon).
 */
describe('EmailQuotaReservationService', () => {
  let outreachRepo: jest.Mocked<Pick<Repository<OutreachEmail>, 'save' | 'update'>>;
  let service: EmailQuotaReservationService;

  beforeEach(() => {
    outreachRepo = {
      save: jest.fn(),
      update: jest.fn(),
    };
    service = new EmailQuotaReservationService(
      outreachRepo as unknown as Repository<OutreachEmail>,
    );
  });

  describe('insertReservation', () => {
    function fakeManager(saveImpl: (entity: OutreachEmail) => Promise<OutreachEmail>): EntityManager {
      return {
        create: (_entity: unknown, data: Partial<OutreachEmail>) => data as OutreachEmail,
        save: saveImpl,
      } as unknown as EntityManager;
    }

    it('creates a PENDING reservation with sentAt null, never SENT directly', async () => {
      const manager = fakeManager(async (entity) => entity);

      const result = await service.insertReservation(
        manager,
        { leadId: 'lead-1', messageId: 'msg-1', subject: 'Bonjour', body: 'Corps du message', type: null },
        'conflit',
      );

      expect(result.deliveryStatus).toBe(DeliveryStatus.PENDING);
      expect(result.sentAt).toBeNull();
      expect(result.leadId).toBe('lead-1');
    });

    it('accepts a non-null type for follow-up reservations', async () => {
      const manager = fakeManager(async (entity) => entity);

      const result = await service.insertReservation(
        manager,
        { leadId: 'lead-1', messageId: 'msg-1', subject: 'Re: Bonjour', body: 'Relance', type: FollowUpType.FOLLOWUP_1 },
        'conflit',
      );

      expect(result.type).toBe(FollowUpType.FOLLOWUP_1);
      expect(result.deliveryStatus).toBe(DeliveryStatus.PENDING);
    });

    it('translates a unique-constraint violation (23505) into a readable BadRequestException', async () => {
      const pgError = new QueryFailedError('INSERT INTO outreach_emails ...', undefined, {
        code: '23505',
      } as unknown as Error);
      const manager = fakeManager(async () => {
        throw pgError;
      });

      await expect(
        service.insertReservation(
          manager,
          { leadId: 'lead-1', messageId: 'msg-1', subject: 's', body: 'b', type: null },
          "Un email initial vient d'être enregistré pour ce lead par une autre requête concurrente.",
        ),
      ).rejects.toEqual(
        new BadRequestException(
          "Un email initial vient d'être enregistré pour ce lead par une autre requête concurrente.",
        ),
      );
    });

    it('rethrows any other database error unchanged (not swallowed as a conflict)', async () => {
      const otherError = new Error('connection reset');
      const manager = fakeManager(async () => {
        throw otherError;
      });

      await expect(
        service.insertReservation(
          manager,
          { leadId: 'lead-1', messageId: 'msg-1', subject: 's', body: 'b', type: null },
          'conflit',
        ),
      ).rejects.toBe(otherError);
    });
  });

  describe('markSent', () => {
    it('transitions the existing reservation to SENT and stamps sentAt/provider', async () => {
      const reservation: OutreachEmail = {
        id: 'oe-1',
        leadId: 'lead-1',
        messageId: 'msg-1',
        type: null,
        subject: 's',
        body: 'b',
        sentAt: null,
        deliveryStatus: DeliveryStatus.PENDING,
        providerMessageId: null,
        provider: null,
        createdAt: new Date(),
      } as OutreachEmail;
      outreachRepo.save.mockResolvedValue(reservation);

      await service.markSent(reservation, 'provider-msg-42', 'sendgrid');

      expect(reservation.deliveryStatus).toBe(DeliveryStatus.SENT);
      expect(reservation.provider).toBe('sendgrid');
      expect(reservation.providerMessageId).toBe('provider-msg-42');
      expect(reservation.sentAt).toBeInstanceOf(Date);
      expect(outreachRepo.save).toHaveBeenCalledWith(reservation);
    });
  });

  describe('markFailed', () => {
    it('updates the reservation row to FAILED by id without touching other fields', async () => {
      outreachRepo.update.mockResolvedValue({ affected: 1 } as never);

      await service.markFailed({ id: 'oe-1' } as OutreachEmail);

      expect(outreachRepo.update).toHaveBeenCalledWith('oe-1', {
        deliveryStatus: DeliveryStatus.FAILED,
      });
    });
  });
});
