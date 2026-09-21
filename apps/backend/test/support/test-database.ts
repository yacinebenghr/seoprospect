import { readdirSync, readFileSync } from 'fs';
import { join } from 'path';
import { Client } from 'pg';
import { splitSqlStatements } from '@/database/sql-statements';
import { urlServeurDeTest } from './postgres';

const REPERTOIRE_MIGRATIONS = join(__dirname, '..', '..', 'src', 'database', 'migrations');

export interface BaseDeTest {
  /** URL à donner à DATABASE_URL avant de monter l'application. */
  url: string;
  /** Vide toutes les tables métier sans rejouer les migrations. */
  vider: () => Promise<void>;
  /** Supprime la base jetable. */
  detruire: () => Promise<void>;
}

/**
 * Crée une base jetable, y applique **les vraies migrations du produit**, et
 * rend de quoi la nettoyer.
 *
 * Le choix de rejouer les migrations plutôt que d'utiliser le `synchronize` de
 * TypeORM est délibéré, et c'est le point important de ce fichier. `synchronize`
 * déduirait le schéma des entités : le test ne pourrait alors **jamais**
 * détecter un écart entre une entité et la migration correspondante — or c'est
 * exactement la famille de bugs qui a coûté le plus cher à ce projet (une
 * valeur d'enum déclarée côté TypeScript et absente du type PostgreSQL). En
 * partant des migrations, le schéma testé est celui que la production aura.
 */
export async function creerBaseDeTest(): Promise<BaseDeTest> {
  const serveur = new URL(urlServeurDeTest());
  const nomBase = `seoprospect_e2e_${process.pid}_${Date.now()}`;

  const admin = new Client({ connectionString: urlServeurDeTest() });
  await admin.connect();
  // Nom composé de [a-z0-9_] uniquement (pid + horodatage) : pas d'injection
  // possible, et les identifiants ne se paramètrent pas en SQL de toute façon.
  await admin.query(`CREATE DATABASE "${nomBase}"`);
  await admin.end();

  serveur.pathname = `/${nomBase}`;
  const url = serveur.toString();

  const client = new Client({ connectionString: url });
  await client.connect();
  try {
    await appliquerMigrations(client);
  } finally {
    await client.end();
  }

  return {
    url,
    vider: () => viderTables(url),
    detruire: () => detruireBase(nomBase),
  };
}

async function appliquerMigrations(client: Client): Promise<void> {
  const fichiers = readdirSync(REPERTOIRE_MIGRATIONS)
    .filter((f) => /^V\d+__.*\.sql$/.test(f))
    // Tri numérique sur le numéro de version : un tri lexicographique placerait
    // V10 avant V2 le jour où la numérotation cessera d'être sur deux chiffres.
    .sort((a, b) => numeroVersion(a) - numeroVersion(b));

  for (const fichier of fichiers) {
    const sql = readFileSync(join(REPERTOIRE_MIGRATIONS, fichier), 'utf8');
    for (const instruction of splitSqlStatements(sql)) {
      try {
        // Une instruction par appel : `ALTER TYPE … ADD VALUE` (V27, V29) ne
        // supporte pas d'être suivi, dans la même transaction, d'un usage de
        // la valeur ajoutée — ce qui arriverait si tout le fichier partait en
        // une seule requête multi-instructions (transaction implicite).
        await client.query(instruction);
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        throw new Error(`Migration ${fichier} — échec sur :\n${instruction.trim().slice(0, 300)}\n→ ${message}`);
      }
    }
  }
}

function numeroVersion(fichier: string): number {
  return parseInt(fichier.slice(1, fichier.indexOf('__')), 10);
}

/**
 * Remet la base à zéro entre deux fichiers de test, sans rejouer les
 * migrations (~1 s chacune) : `TRUNCATE … CASCADE` sur toutes les tables
 * métier. `schema_migrations` n'existe pas ici (les migrations ne sont pas
 * passées par le registre), mais la requête l'exclut par principe.
 */
async function viderTables(url: string): Promise<void> {
  const client = new Client({ connectionString: url });
  await client.connect();
  try {
    const { rows } = await client.query<{ nom: string }>(
      `SELECT quote_ident(tablename) AS nom FROM pg_tables
       WHERE schemaname = 'public' AND tablename <> 'schema_migrations'`,
    );
    if (rows.length > 0) {
      await client.query(`TRUNCATE ${rows.map((r) => r.nom).join(', ')} RESTART IDENTITY CASCADE`);
    }
  } finally {
    await client.end();
  }
}

async function detruireBase(nomBase: string): Promise<void> {
  const admin = new Client({ connectionString: urlServeurDeTest() });
  await admin.connect();
  try {
    // Les connexions du pool TypeORM peuvent survivre un instant à la
    // fermeture de l'application ; sans cette coupure, DROP DATABASE échoue.
    await admin.query(`SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1`, [nomBase]);
    await admin.query(`DROP DATABASE IF EXISTS "${nomBase}"`);
  } finally {
    await admin.end();
  }
}
