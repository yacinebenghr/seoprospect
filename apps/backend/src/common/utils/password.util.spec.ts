import {
  PASSWORD_HASH_COST,
  PASSWORD_MAX_LENGTH,
  hashPassword,
  hashPasswordForTests,
  verifyPassword,
} from './password.util';

/**
 * Ce que ces tests protègent réellement : la bascule de `bcrypt` (binding
 * natif) vers `bcryptjs` (JavaScript pur). Elle n'est sûre qu'à une condition —
 * que le **format des hachages reste identique**, sans quoi tous les comptes
 * existants seraient verrouillés dehors du jour au lendemain, en silence, sans
 * qu'aucun test ni aucune compilation ne le signale.
 */
describe('password.util', () => {
  // bcrypt au coût de production prend ~300 ms ; quelques hachages dépassent le
  // défaut de 5 s de Jest sur une machine chargée.
  jest.setTimeout(30_000);

  describe('hashPassword / verifyPassword', () => {
    it('hache puis revérifie le mot de passe', async () => {
      const hash = await hashPassword('MotDePasse123!');
      await expect(verifyPassword('MotDePasse123!', hash)).resolves.toBe(true);
    });

    it('refuse un mot de passe incorrect', async () => {
      const hash = await hashPassword('MotDePasse123!');
      await expect(verifyPassword('MotDePasse124!', hash)).resolves.toBe(false);
    });

    it('produit un hachage différent à chaque appel (sel aléatoire)', async () => {
      const [a, b] = await Promise.all([hashPassword('MotDePasse123!'), hashPassword('MotDePasse123!')]);
      expect(a).not.toEqual(b);
      // ... et les deux restent vérifiables : c'est le sel qui diffère, pas le
      // mot de passe.
      await expect(verifyPassword('MotDePasse123!', a)).resolves.toBe(true);
      await expect(verifyPassword('MotDePasse123!', b)).resolves.toBe(true);
    });

    it('émet un hachage bcrypt au coût attendu', async () => {
      const hash = await hashPassword('MotDePasse123!');
      // Format : $2b$<coût>$<22 car. de sel><31 car. de condensat>
      expect(hash).toMatch(/^\$2[ab]\$\d{2}\$[./A-Za-z0-9]{53}$/);
      expect(hash.split('$')[2]).toBe(String(PASSWORD_HASH_COST));
      expect(hash).toHaveLength(60);
    });

    it('distingue la casse', async () => {
      const hash = await hashPassword('MotDePasse123!');
      await expect(verifyPassword('motdepasse123!', hash)).resolves.toBe(false);
    });

    it('accepte les caractères non-ASCII', async () => {
      const hash = await hashPassword('Mötörhead-Ðøß-2026');
      await expect(verifyPassword('Mötörhead-Ðøß-2026', hash)).resolves.toBe(true);
    });
  });

  /**
   * Le cœur de la bascule. Ces hachages ont été produits par une implémentation
   * **native en C** de bcrypt (la bibliothèque `bcrypt` de Python,
   * `_bcrypt.abi3.so` — volontairement étrangère à ce projet), et sont figés
   * ici en dur : ils représentent ce qui dort dans la colonne
   * `users.password_hash` en production. S'ils cessaient d'être vérifiables,
   * plus personne ne pourrait se connecter.
   *
   * ⚠️ Ne jamais régénérer ces constantes avec la bibliothèque du moment pour
   * « faire repasser le test » — ce serait supprimer le test en le gardant
   * vert. Leur intérêt est précisément d'être étrangères au code testé.
   */
  describe('compatibilité ascendante avec les hachages existants', () => {
    const MOT_DE_PASSE = 'MotDePasse123!';
    // Produits par bcrypt natif (C), préfixes $2a$ (historique) et $2b$ (actuel).
    const HACHAGE_2B_COUT_12 = '$2b$12$Qh8hti9VlAOW5hEaSESe5OG/TyXXcQ7mFSo7/lmwgMun80PIhP1X.';
    const HACHAGE_2A_COUT_10 = '$2a$10$crPVrPA2QeIuNbO.K2xQb.e5942H81niSjL7qZ9I/JsRG3Q7Y3Pnu';

    it('vérifie un hachage $2b$ produit par bcrypt natif', async () => {
      await expect(verifyPassword(MOT_DE_PASSE, HACHAGE_2B_COUT_12)).resolves.toBe(true);
      await expect(verifyPassword('mauvais', HACHAGE_2B_COUT_12)).resolves.toBe(false);
    });

    it('vérifie un hachage $2a$ produit par bcrypt natif', async () => {
      // « secret », haché au coût 10 avec le préfixe historique $2a$.
      await expect(verifyPassword('secret', HACHAGE_2A_COUT_10)).resolves.toBe(true);
      await expect(verifyPassword('mauvais', HACHAGE_2A_COUT_10)).resolves.toBe(false);
    });

    it('accepte un hachage à un coût différent du coût courant', async () => {
      // Augmenter PASSWORD_HASH_COST ne doit pas invalider les anciens comptes :
      // le coût est inscrit dans chaque hachage et relu à la vérification.
      expect(HACHAGE_2A_COUT_10.split('$')[2]).not.toBe(String(PASSWORD_HASH_COST));
      await expect(verifyPassword('secret', HACHAGE_2A_COUT_10)).resolves.toBe(true);
    });
  });

  /**
   * Un `password_hash` vide ou corrompu doit produire « identifiants
   * incorrects », pas une 500. Une 500 sur un compte précis est en soi une
   * information exploitable.
   */
  describe('hachage stocké absent ou corrompu', () => {
    it.each([
      ['chaîne vide', ''],
      ['null', null],
      ['undefined', undefined],
      ['texte quelconque', 'pas-un-hachage'],
      ['préfixe bcrypt tronqué', '$2b$12$trop-court'],
      ['coût non numérique', '$2b$xx$Jp3CK2i1vOB4SCQrJYQWCei/mqwrKiXVfTMSrKOnNW.KP0UfM5V2e'],
    ])('renvoie false sans lever — %s', async (_libelle, stocke) => {
      await expect(verifyPassword('MotDePasse123!', stocke as string | null | undefined)).resolves.toBe(false);
    });
  });

  /**
   * bcrypt tronque au-delà de 72 **octets**. Sans garde-fou, deux mots de passe
   * partageant leurs 72 premiers octets ouvriraient le même compte.
   */
  describe('limite des 72 octets', () => {
    it('accepte exactement 72 octets', async () => {
      const pile = 'a'.repeat(PASSWORD_MAX_LENGTH);
      await expect(hashPassword(pile)).resolves.toMatch(/^\$2[ab]\$/);
    });

    it('refuse 73 octets plutôt que de tronquer en silence', async () => {
      const trop = 'a'.repeat(PASSWORD_MAX_LENGTH + 1);
      await expect(hashPassword(trop)).rejects.toThrow(/72 octets/);
    });

    it('compte des octets, pas des caractères', async () => {
      // 24 emojis = 24 caractères mais 96 octets : doit être refusé.
      const emojis = '🙂'.repeat(24);
      expect(emojis.length).toBeLessThanOrEqual(PASSWORD_MAX_LENGTH);
      expect(Buffer.byteLength(emojis, 'utf8')).toBeGreaterThan(PASSWORD_MAX_LENGTH);
      await expect(hashPassword(emojis)).rejects.toThrow(/72 octets/);
    });

    it('applique la même limite au hachage de test', async () => {
      await expect(hashPasswordForTests('a'.repeat(PASSWORD_MAX_LENGTH + 1))).rejects.toThrow(/72 octets/);
    });
  });

  describe('hashPasswordForTests', () => {
    it('produit un hachage bcrypt que verifyPassword relit sans cas particulier', async () => {
      const hash = await hashPasswordForTests('MotDePasse123!');
      expect(hash).toMatch(/^\$2[ab]\$04\$/);
      await expect(verifyPassword('MotDePasse123!', hash)).resolves.toBe(true);
      await expect(verifyPassword('mauvais', hash)).resolves.toBe(false);
    });

    it('reste nettement moins coûteux que le hachage de production', async () => {
      // Garde-fou contre l'inverse du danger habituel : que quelqu'un aligne un
      // jour ce coût sur celui de production et rende les tests HTTP
      // insupportablement lents sans comprendre pourquoi.
      const debut = Date.now();
      await hashPasswordForTests('MotDePasse123!');
      expect(Date.now() - debut).toBeLessThan(100);
    });
  });
});
