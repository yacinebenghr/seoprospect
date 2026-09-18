import { readdirSync, readFileSync } from 'fs';
import { join } from 'path';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { LeadSource } from '@seoprospect/shared';
import { LeadSourceEntity } from '@/database/entities/enums';
import { CreateLeadDto } from './dto/lead.dto';

/**
 * Le type "source d'un lead" existe en TROIS exemplaires indépendants :
 *   1. l'enum Postgres `lead_source` (V03, étendu par V29) ;
 *   2. `LeadSourceEntity` côté backend, qui pilote `@IsEnum` dans les DTO ;
 *   3. `LeadSource` dans @seoprospect/shared, que le front consomme.
 * Rien ne les liait — et ils avaient divergé, avec un coût réel : la page
 * Découverte postait `source: 'DISCOVERY'`, valeur absente de (1) et (2), donc
 * rejetée en 400 par le ValidationPipe global (whitelist +
 * forbidNonWhitelisted) avant même d'atteindre le service. **Aucun lead n'a
 * jamais pu être ajouté depuis la page Découverte**, sans qu'aucun test,
 * aucun build ni aucun log ne le signale : seul un toast d'erreur générique
 * s'affichait côté utilisateur.
 *
 * Ces tests sont la contrainte manquante. Ils échouent dès que l'un des trois
 * exemplaires bouge sans les deux autres — c'est-à-dire avant que le bug ne
 * puisse réapparaître, et pas après.
 */
describe('cohérence de LeadSource (TS backend ↔ TS partagé ↔ enum Postgres)', () => {
  const MIGRATIONS_DIR = join(__dirname, '..', '..', 'database', 'migrations');

  /**
   * Reconstitue les valeurs de l'enum Postgres `lead_source` à partir des
   * fichiers de migration — la seule définition qui fasse foi en production.
   * On lit le CREATE TYPE puis on applique les ALTER TYPE ... ADD VALUE, dans
   * l'ordre des versions, exactement comme le runner les applique.
   */
  function leadSourceValuesFromMigrations(): string[] {
    const files = readdirSync(MIGRATIONS_DIR)
      .filter((f) => /^V\d+__.*\.sql$/.test(f))
      .sort((a, b) => Number(a.match(/^V(\d+)/)![1]) - Number(b.match(/^V(\d+)/)![1]));

    const values: string[] = [];
    for (const file of files) {
      const sql = readFileSync(join(MIGRATIONS_DIR, file), 'utf8')
        // Les commentaires de ces fichiers citent abondamment du SQL et des
        // noms de valeurs : les ignorer, sinon on daterait l'enum d'après la
        // prose qui l'explique.
        .replace(/^\s*--.*$/gm, '');

      const created = sql.match(/CREATE\s+TYPE\s+lead_source\s+AS\s+ENUM\s*\(([^)]*)\)/i);
      if (created) {
        values.push(...[...created[1].matchAll(/'([^']+)'/g)].map((m) => m[1]));
      }
      for (const added of sql.matchAll(
        /ALTER\s+TYPE\s+lead_source\s+ADD\s+VALUE\s+(?:IF\s+NOT\s+EXISTS\s+)?'([^']+)'/gi,
      )) {
        if (!values.includes(added[1])) values.push(added[1]);
      }
    }
    return values;
  }

  it('les migrations définissent bien un enum lead_source non vide (garde-fou du parseur)', () => {
    // Sans cette garde, une regex devenue caduque ferait passer les deux tests
    // suivants au vert sur une liste vide.
    expect(leadSourceValuesFromMigrations().length).toBeGreaterThanOrEqual(4);
  });

  it('LeadSourceEntity (backend) et LeadSource (partagé) portent les mêmes valeurs', () => {
    expect(Object.values(LeadSource).sort()).toEqual(Object.values(LeadSourceEntity).sort());
  });

  it('chaque valeur de LeadSourceEntity existe dans l\'enum Postgres', () => {
    // Le sens qui compte : une valeur acceptée par le DTO mais inconnue de
    // Postgres passe la validation puis explose à l'INSERT (22P02).
    expect(leadSourceValuesFromMigrations().sort()).toEqual(Object.values(LeadSourceEntity).sort());
  });

  describe('CreateLeadDto.source', () => {
    function validateSource(source: unknown) {
      const dto = plainToInstance(CreateLeadDto, {
        companyName: 'Exemple SARL',
        website: 'https://exemple.fr',
        source,
      });
      return validateSync(dto).filter((e) => e.property === 'source');
    }

    it.each(Object.values(LeadSourceEntity))('accepte la source %s', (source) => {
      expect(validateSource(source)).toHaveLength(0);
    });

    it('accepte l\'absence de source (défaut MANUAL côté service)', () => {
      expect(validateSource(undefined)).toHaveLength(0);
    });

    it('rejette une source inconnue — c\'est ce rejet qui cassait la page Découverte', () => {
      expect(validateSource('PAS_UNE_SOURCE')).not.toHaveLength(0);
    });
  });
});
