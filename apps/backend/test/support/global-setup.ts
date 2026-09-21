import { postgresJoignable, urlServeurDeTest } from './postgres';

/**
 * Sonde PostgreSQL **une fois pour toute la campagne**, avant que Jest
 * n'enregistre le moindre test.
 *
 * Ce n'est pas un détail d'organisation. Jest exécute d'abord tous les corps de
 * `describe` pour construire l'arbre des tests, et seulement ensuite les
 * `beforeAll`. Décider d'ignorer un test à partir d'une variable renseignée
 * dans un `beforeAll` ne marche donc pas : au moment où `it` / `it.skip` est
 * choisi, la variable vaut encore sa valeur initiale, et **toute la campagne
 * est ignorée en silence**. C'est arrivé en écrivant ces tests, et c'est
 * précisément le mode de panne qu'on veut éviter : 22 tests « verts » qui ne
 * s'étaient jamais exécutés.
 *
 * D'où cette sonde ici, dont le résultat est posé dans l'environnement — donc
 * lisible de façon synchrone au moment de construire l'arbre.
 */
export default async function globalSetup(): Promise<void> {
  const joignable = await postgresJoignable();
  process.env['E2E_POSTGRES'] = joignable ? 'disponible' : 'absent';

  if (joignable) return;

  if (process.env['CI'] === 'true') {
    throw new Error(
      `Aucun PostgreSQL joignable sur ${urlServeurDeTest()} — les tests HTTP ne peuvent pas être ` +
        `ignorés en CI : un jeu de tests qui s'ignore tout seul sur le serveur d'intégration ne ` +
        `protège plus de rien. Posez TEST_DATABASE_URL vers une instance jetable.`,
    );
  }

  // eslint-disable-next-line no-console
  console.warn(
    `\n⚠️  Tests HTTP ignorés : aucun PostgreSQL joignable sur ${urlServeurDeTest()}.\n` +
      `    Démarrez-en un (docker compose up -d postgres) ou posez TEST_DATABASE_URL.\n`,
  );
}
