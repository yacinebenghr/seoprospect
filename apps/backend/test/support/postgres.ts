import { Client } from 'pg';

/**
 * Accès au serveur PostgreSQL de test.
 *
 * ⚠️ Ce fichier n'importe **que** des paquets npm — aucun alias `@/…`.
 * C'est une contrainte, pas un hasard : il est chargé par `globalSetup`, que
 * Jest exécute hors du contexte des tests, donc **sans passer par
 * `moduleNameMapper`**. Un import `@/…` ici casse toute la campagne avec un
 * « Cannot find module » très peu parlant.
 */

/**
 * URL du serveur PostgreSQL à utiliser pour les tests.
 *
 * `TEST_DATABASE_URL` existe pour ne jamais risquer de pointer la base de
 * développement : c'est une variable distincte, qu'il faut poser exprès.
 * À défaut, on retombe sur l'instance locale par défaut du projet.
 */
export function urlServeurDeTest(): string {
  return (
    process.env['TEST_DATABASE_URL'] ??
    process.env['DATABASE_URL'] ??
    'postgresql://seoprospect:secret@localhost:5432/seoprospect'
  );
}

/** Vrai si un serveur PostgreSQL répond à {@link urlServeurDeTest}. */
export async function postgresJoignable(): Promise<boolean> {
  const client = new Client({ connectionString: urlServeurDeTest(), connectionTimeoutMillis: 3000 });
  try {
    await client.connect();
    await client.end();
    return true;
  } catch {
    return false;
  }
}

/**
 * Vrai si la sonde de `global-setup.ts` a trouvé un PostgreSQL.
 *
 * ⚠️ Volontairement **synchrone** : le choix entre `it` et `it.skip` se fait
 * pendant la construction de l'arbre des tests, bien avant le premier
 * `beforeAll`. Voir l'explication dans `global-setup.ts`.
 */
export function postgresDisponible(): boolean {
  return process.env['E2E_POSTGRES'] === 'disponible';
}
