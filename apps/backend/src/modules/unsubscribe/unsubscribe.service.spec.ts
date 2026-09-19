import { NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Repository } from 'typeorm';
import { UnsubscribeService } from './unsubscribe.service';
import { OutreachRecipient } from '@/database/entities/outreach-recipient.entity';
import { User } from '@/database/entities/user.entity';
import { FollowUp } from '@/database/entities/follow-up.entity';
import { FollowUpStatus } from '@/database/entities/enums';
import { AppConfig } from '@/config/configuration';

/**
 * ⚑ ZONE CRITIQUE — CONFORMITÉ.
 *
 * La garde d'envoi (ProspectMailerService) ne vaut que ce que vaut l'état
 * qu'elle interroge. Ce service est cet état : émission des tokens, lecture de
 * la désinscription, et traitement du clic.
 *
 * Deux exigences y sont moins évidentes que le blocage lui-même, et tout aussi
 * nécessaires :
 *   - le token doit être STABLE (même lien dans l'email initial et les trois
 *     relances, qui partent des jours plus tard) ;
 *   - la désinscription doit ANNULER les relances déjà planifiées, et pas
 *     seulement les empêcher de partir : sinon le Centre de relances affiche
 *     un planning qui ne se réalisera jamais.
 */
describe('UnsubscribeService', () => {
  const USER_ID = 'user-1';
  const EMAIL = 'contact@boulangerie-martin.fr';
  const TOKEN = 'a'.repeat(64);

  /**
   * Faux QueryBuilder : rend ce que le test a préparé et retient les
   * paramètres, pour vérifier que les recherches se font bien en
   * insensible à la casse (`LOWER(...)`).
   */
  function aQueryBuilder(result: { one?: unknown; raw?: unknown[]; affected?: number }) {
    const wheres: string[] = [];
    const params: Record<string, unknown> = {};
    const qb: Record<string, unknown> = {
      wheres,
      params,
      select: jest.fn(() => qb),
      insert: jest.fn(() => qb),
      into: jest.fn(() => qb),
      values: jest.fn(() => qb),
      orIgnore: jest.fn(() => qb),
      update: jest.fn(() => qb),
      set: jest.fn((v: unknown) => {
        (qb as { setValues?: unknown }).setValues = v;
        return qb;
      }),
      where: jest.fn((w: string, p?: Record<string, unknown>) => {
        wheres.push(w);
        Object.assign(params, p ?? {});
        return qb;
      }),
      andWhere: jest.fn((w: string, p?: Record<string, unknown>) => {
        wheres.push(w);
        Object.assign(params, p ?? {});
        return qb;
      }),
      getOne: jest.fn(async () => result.one ?? null),
      getRawMany: jest.fn(async () => result.raw ?? []),
      getRawOne: jest.fn(async () => result.one ?? null),
      execute: jest.fn(async () => ({ affected: result.affected ?? 0 })),
    };
    return qb;
  }

  function aRecipient(overrides: Partial<OutreachRecipient> = {}): OutreachRecipient {
    return {
      id: 'rec-1',
      userId: USER_ID,
      email: EMAIL,
      unsubscribeToken: TOKEN,
      unsubscribedAt: null,
      unsubscribeReason: null,
      createdAt: new Date('2026-01-01T00:00:00Z'),
      ...overrides,
    } as OutreachRecipient;
  }

  let recipientRepo: {
    findOne: jest.Mock;
    createQueryBuilder: jest.Mock;
    manager: { transaction: jest.Mock; findOne?: jest.Mock };
  };
  let userRepo: { findOne: jest.Mock };
  let config: { get: jest.Mock };
  let service: UnsubscribeService;
  /** EntityManager factice passé au callback de transaction. */
  let managerFindOne: jest.Mock;
  let managerSave: jest.Mock;
  let managerQbs: Record<string, unknown>[];

  beforeEach(() => {
    jest.clearAllMocks();
    managerQbs = [];

    managerFindOne = jest.fn();
    managerSave = jest.fn(async (e: unknown) => e);

    recipientRepo = {
      findOne: jest.fn(),
      createQueryBuilder: jest.fn(() => aQueryBuilder({})),
      manager: {
        transaction: jest.fn(async (cb: (m: unknown) => unknown) =>
          cb({
            findOne: managerFindOne,
            save: managerSave,
            createQueryBuilder: jest.fn((..._args: unknown[]) => {
              // Premier appel : les leads ; second : l'UPDATE des relances.
              const qb =
                managerQbs.length === 0
                  ? aQueryBuilder({ raw: [{ id: 'lead-1' }, { id: 'lead-2' }] })
                  : aQueryBuilder({ affected: 3 });
              managerQbs.push(qb);
              return qb;
            }),
          }),
        ),
      },
    };
    userRepo = { findOne: jest.fn(async () => ({ fullName: 'Marc Dupont' }) as User) };
    config = { get: jest.fn(() => 'https://app.seoprospect.fr') };

    service = new UnsubscribeService(
      recipientRepo as unknown as Repository<OutreachRecipient>,
      userRepo as unknown as Repository<User>,
      config as unknown as ConfigService<AppConfig>,
    );
  });

  describe('isUnsubscribed — la garde d’envoi', () => {
    it('bloque quand la désinscription est enregistrée', async () => {
      recipientRepo.createQueryBuilder.mockReturnValue(
        aQueryBuilder({ one: aRecipient({ unsubscribedAt: new Date() }) }),
      );

      await expect(service.isUnsubscribed(USER_ID, EMAIL)).resolves.toBe(true);
    });

    it('laisse passer un destinataire connu mais non désinscrit', async () => {
      recipientRepo.createQueryBuilder.mockReturnValue(aQueryBuilder({ one: aRecipient() }));

      await expect(service.isUnsubscribed(USER_ID, EMAIL)).resolves.toBe(false);
    });

    it('laisse passer un destinataire absent du registre (jamais contacté)', async () => {
      recipientRepo.createQueryBuilder.mockReturnValue(aQueryBuilder({ one: null }));

      await expect(service.isUnsubscribed(USER_ID, EMAIL)).resolves.toBe(false);
    });

    /**
     * Régression visée : sans LOWER(), « Contact@Exemple.fr » continuerait de
     * recevoir les relances après désinscription de « contact@exemple.fr ».
     * Une fuite silencieuse, et pourtant une simple différence de casse dans
     * un CSV importé.
     */
    it('compare les adresses sans tenir compte de la casse', async () => {
      const qb = aQueryBuilder({ one: null });
      recipientRepo.createQueryBuilder.mockReturnValue(qb);

      await service.isUnsubscribed(USER_ID, 'Contact@Boulangerie-Martin.FR');

      expect((qb as { wheres: string[] }).wheres.join(' ')).toContain('LOWER');
    });

    it('cloisonne par expéditeur : la recherche porte sur le userId', async () => {
      const qb = aQueryBuilder({ one: null });
      recipientRepo.createQueryBuilder.mockReturnValue(qb);

      await service.isUnsubscribed(USER_ID, EMAIL);

      expect((qb as { params: Record<string, unknown> }).params).toMatchObject({ userId: USER_ID });
    });
  });

  describe('issueToken — stabilité du lien', () => {
    it('réutilise le token existant plutôt que d’en créer un second', async () => {
      const existing = aRecipient();
      recipientRepo.createQueryBuilder.mockReturnValue(aQueryBuilder({ one: existing }));

      const result = await service.issueToken(USER_ID, EMAIL);

      expect(result.unsubscribeToken).toBe(TOKEN);
      // Aucun INSERT : c'est ce qui garantit un lien identique dans l'email
      // initial et dans les trois relances.
      expect(recipientRepo.createQueryBuilder).toHaveBeenCalledTimes(1);
    });

    it('crée le registre au premier envoi, avec un token de 64 caractères hex', async () => {
      let inserted: Record<string, unknown> = {};
      const insertQb = aQueryBuilder({});
      (insertQb.values as jest.Mock).mockImplementation((v: Record<string, unknown>) => {
        inserted = v;
        return insertQb;
      });
      recipientRepo.createQueryBuilder
        .mockReturnValueOnce(aQueryBuilder({ one: null })) // recherche : absent
        .mockReturnValueOnce(insertQb) // insertion
        .mockReturnValueOnce(aQueryBuilder({ one: aRecipient() })); // relecture

      await service.issueToken(USER_ID, EMAIL);

      expect(inserted['unsubscribeToken']).toMatch(/^[a-f0-9]{64}$/);
    });

    it('concurrence : l’insertion ignore le conflit et relit la ligne gagnante', async () => {
      // Deux envois simultanés vers la même adresse (email initial + relance).
      // Le perdant ne doit pas échouer : il relit et repart avec le MÊME token.
      const insertQb = aQueryBuilder({});
      recipientRepo.createQueryBuilder
        .mockReturnValueOnce(aQueryBuilder({ one: null }))
        .mockReturnValueOnce(insertQb)
        .mockReturnValueOnce(aQueryBuilder({ one: aRecipient() }));

      const result = await service.issueToken(USER_ID, EMAIL);

      expect(insertQb.orIgnore).toHaveBeenCalled();
      expect(result.unsubscribeToken).toBe(TOKEN);
    });
  });

  describe('unsubscribeByToken', () => {
    beforeEach(() => {
      recipientRepo.findOne.mockResolvedValue(aRecipient());
      managerFindOne.mockResolvedValue(aRecipient());
    });

    it('enregistre la date de désinscription', async () => {
      const result = await service.unsubscribeByToken(TOKEN);

      expect(result.newlyUnsubscribed).toBe(true);
      expect((managerSave.mock.calls[0][0] as OutreachRecipient).unsubscribedAt).toBeInstanceOf(Date);
    });

    /**
     * Sans cette annulation, la garde d'envoi suffirait à ne rien envoyer —
     * mais les relances resteraient SCHEDULED : ré-enquêtées à chaque tick du
     * scheduler jusqu'à leur échéance, et affichées « à venir » dans le Centre
     * de relances. L'utilisateur lirait un planning mensonger.
     */
    it('annule les relances SCHEDULED du destinataire', async () => {
      const result = await service.unsubscribeByToken(TOKEN);

      expect(result.cancelledFollowUps).toBe(3);
      const updateQb = managerQbs[1] as { setValues: Partial<FollowUp>; wheres: string[] };
      expect(updateQb.setValues.status).toBe(FollowUpStatus.CANCELLED);
      expect(updateQb.setValues.skipReason).toBe('Le destinataire s’est désinscrit');
    });

    it('n’annule QUE les relances SCHEDULED (une relance déjà envoyée n’est pas réécrite)', async () => {
      await service.unsubscribeByToken(TOKEN);

      const updateQb = managerQbs[1] as { params: Record<string, unknown> };
      expect(updateQb.params).toMatchObject({ status: FollowUpStatus.SCHEDULED });
    });

    /**
     * Le même prospect peut avoir été importé deux fois (CSV puis Découverte) :
     * ne traiter que le lead à l'origine de l'email laisserait partir les
     * relances de l'autre. Une seule fuite suffit à mettre le client en faute.
     */
    it('couvre TOUS les leads de l’expéditeur portant cette adresse', async () => {
      await service.unsubscribeByToken(TOKEN);

      const leadQb = managerQbs[0] as { wheres: string[] };
      expect(leadQb.wheres.join(' ')).toContain('LOWER');
      const updateQb = managerQbs[1] as { params: Record<string, unknown> };
      expect(updateQb.params['leadIds']).toEqual(['lead-1', 'lead-2']);
    });

    it('aucun lead correspondant → aucune requête d’annulation', async () => {
      recipientRepo.manager.transaction.mockImplementation(async (cb: (m: unknown) => unknown) =>
        cb({
          findOne: managerFindOne,
          save: managerSave,
          createQueryBuilder: jest.fn(() => aQueryBuilder({ raw: [] })),
        }),
      );

      const result = await service.unsubscribeByToken(TOKEN);

      expect(result.cancelledFollowUps).toBe(0);
    });

    it('idempotent : un second clic ne réécrit pas la date d’origine', async () => {
      const already = new Date('2026-02-01T10:00:00Z');
      recipientRepo.findOne.mockResolvedValue(aRecipient({ unsubscribedAt: already }));

      const result = await service.unsubscribeByToken(TOKEN);

      expect(result.newlyUnsubscribed).toBe(false);
      expect(result.cancelledFollowUps).toBe(0);
      // La date d'origine fait foi en cas de contestation : rien n'est réécrit,
      // et la transaction n'est même pas ouverte.
      expect(recipientRepo.manager.transaction).not.toHaveBeenCalled();
    });

    it('course entre deux clics : la re-lecture verrouillée arbitre', async () => {
      // Le premier clic a committé pendant que le second attendait le verrou.
      managerFindOne.mockResolvedValue(aRecipient({ unsubscribedAt: new Date() }));

      const result = await service.unsubscribeByToken(TOKEN);

      expect(result.cancelledFollowUps).toBe(0);
      expect(managerSave).not.toHaveBeenCalled();
    });

    it('enregistre le motif fourni, débarrassé de ses espaces', async () => {
      await service.unsubscribeByToken(TOKEN, '  Trop de sollicitations  ');

      expect((managerSave.mock.calls[0][0] as OutreachRecipient).unsubscribeReason).toBe(
        'Trop de sollicitations',
      );
    });

    it.each([
      ['absent', undefined],
      ['vide', ''],
      ['fait d’espaces', '   '],
    ])('motif %s → null, jamais une chaîne vide en base', async (_label, reason) => {
      await service.unsubscribeByToken(TOKEN, reason);

      expect((managerSave.mock.calls[0][0] as OutreachRecipient).unsubscribeReason).toBeNull();
    });

    it('tronque un motif démesuré plutôt que de laisser échouer l’écriture', async () => {
      await service.unsubscribeByToken(TOKEN, 'x'.repeat(5000));

      expect((managerSave.mock.calls[0][0] as OutreachRecipient).unsubscribeReason).toHaveLength(
        1000,
      );
    });
  });

  describe('validation du token', () => {
    it.each([
      ['vide', ''],
      ['trop court', 'abc'],
      ['non hexadécimal', 'z'.repeat(64)],
      ['trop long', 'a'.repeat(65)],
    ])('rejette un token %s sans interroger la base', async (_label, token) => {
      await expect(service.describeByToken(token)).rejects.toThrow(NotFoundException);
      expect(recipientRepo.findOne).not.toHaveBeenCalled();
    });

    it('token bien formé mais inconnu → 404', async () => {
      recipientRepo.findOne.mockResolvedValue(null);

      await expect(service.describeByToken(TOKEN)).rejects.toThrow(NotFoundException);
    });

    it('donne le même message pour un token invalide et un token inconnu', async () => {
      recipientRepo.findOne.mockResolvedValue(null);

      const malformed = await service.describeByToken('nope').catch((e: Error) => e.message);
      const unknown = await service.describeByToken(TOKEN).catch((e: Error) => e.message);

      expect(malformed).toBe(unknown);
    });
  });

  describe('describeByToken — ce que la page publique a le droit de savoir', () => {
    it('rend l’adresse, l’expéditeur et l’état', async () => {
      recipientRepo.findOne.mockResolvedValue(aRecipient());

      await expect(service.describeByToken(TOKEN)).resolves.toEqual({
        email: EMAIL,
        senderName: 'Marc Dupont',
        alreadyUnsubscribed: false,
      });
    });

    it('signale une désinscription déjà enregistrée', async () => {
      recipientRepo.findOne.mockResolvedValue(aRecipient({ unsubscribedAt: new Date() }));

      await expect(service.describeByToken(TOKEN)).resolves.toMatchObject({
        alreadyUnsubscribed: true,
      });
    });

    it('consulter le lien ne désinscrit PAS (antivirus qui pré-charge les liens)', async () => {
      recipientRepo.findOne.mockResolvedValue(aRecipient());

      await service.describeByToken(TOKEN);

      expect(recipientRepo.manager.transaction).not.toHaveBeenCalled();
      expect(managerSave).not.toHaveBeenCalled();
    });

    it('expéditeur sans nom → libellé générique, jamais une chaîne vide', async () => {
      recipientRepo.findOne.mockResolvedValue(aRecipient());
      userRepo.findOne.mockResolvedValue({ fullName: '  ' } as User);

      await expect(service.describeByToken(TOKEN)).resolves.toMatchObject({
        senderName: 'cet expéditeur',
      });
    });
  });

  describe('buildUnsubscribeUrl', () => {
    it('construit l’URL publique depuis frontendUrl', () => {
      expect(service.buildUnsubscribeUrl(TOKEN)).toBe(
        `https://app.seoprospect.fr/unsubscribe/${TOKEN}`,
      );
    });

    it('absorbe un slash final dans la configuration (pas de // dans le lien)', () => {
      config.get.mockReturnValue('https://app.seoprospect.fr/');

      expect(service.buildUnsubscribeUrl(TOKEN)).toBe(
        `https://app.seoprospect.fr/unsubscribe/${TOKEN}`,
      );
    });
  });
});
