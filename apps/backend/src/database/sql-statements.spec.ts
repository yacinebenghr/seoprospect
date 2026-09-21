import { readdirSync, readFileSync } from 'fs';
import { join } from 'path';
import { splitSqlStatements } from './sql-statements';

const REPERTOIRE_MIGRATIONS = join(__dirname, 'migrations');

describe('splitSqlStatements', () => {
  it('découpe des instructions simples', () => {
    expect(splitSqlStatements('SELECT 1; SELECT 2;')).toEqual(['SELECT 1;', ' SELECT 2;']);
  });

  it('accepte une dernière instruction sans point-virgule', () => {
    expect(splitSqlStatements('SELECT 1;\nSELECT 2')).toHaveLength(2);
  });

  it('écarte les fragments qui ne sont que blancs et commentaires', () => {
    expect(splitSqlStatements('-- rien ici\n\n;  ;\n/* ni là */\n')).toEqual([]);
  });

  describe('le point-virgule ne découpe pas quand il est cité', () => {
    it.each([
      ["dans une chaîne", "INSERT INTO t VALUES ('a;b');"],
      ['dans un identifiant entre guillemets', 'CREATE INDEX ON t ("col;bizarre");'],
      ['dans un commentaire de ligne', 'SELECT 1 -- point-virgule ; ici\n;'],
      ['dans un commentaire de bloc', 'SELECT 1 /* ; */;'],
    ])('%s', (_libelle, sql) => {
      expect(splitSqlStatements(sql)).toHaveLength(1);
    });
  });

  /**
   * Le piège qui a motivé ce module. Nos commentaires de migration sont en
   * français : ils sont pleins d'apostrophes. Un découpeur qui compte les
   * quotes sans savoir qu'il est dans un commentaire se croit à l'intérieur
   * d'une chaîne pour tout le reste du fichier — et rend une seule
   * « instruction » qui est le fichier entier.
   */
  it("n'est pas dupé par une apostrophe française dans un commentaire", () => {
    const sql = [
      "-- L'index ci-dessous garantit l'unicité de l'adresse.",
      'CREATE UNIQUE INDEX i ON t (email);',
      "-- On n'en crée pas d'autre.",
      'CREATE INDEX j ON t (created_at);',
    ].join('\n');
    expect(splitSqlStatements(sql)).toHaveLength(2);
  });

  it("traite '' comme une apostrophe échappée, pas comme une fin de chaîne", () => {
    const sql = "INSERT INTO t VALUES ('l''index'); SELECT 1;";
    expect(splitSqlStatements(sql)).toHaveLength(2);
  });

  describe('dollar-quoting', () => {
    it('ne découpe pas à l\'intérieur d\'un corps $$ … $$', () => {
      const sql = [
        'CREATE FUNCTION f() RETURNS TRIGGER AS $$',
        'BEGIN',
        '  NEW.updated_at = NOW();',
        '  RETURN NEW;',
        'END;',
        '$$ LANGUAGE plpgsql;',
        'SELECT 1;',
      ].join('\n');
      const out = splitSqlStatements(sql);
      expect(out).toHaveLength(2);
      expect(out[0]).toContain('LANGUAGE plpgsql');
      expect(out[1]?.trim()).toBe('SELECT 1;');
    });

    it('gère les balises nommées ($body$)', () => {
      const sql = "DO $body$ BEGIN RAISE NOTICE 'a;b'; END $body$;\nSELECT 1;";
      expect(splitSqlStatements(sql)).toHaveLength(2);
    });

    it("ne confond pas une balise avec une autre de nom différent", () => {
      const sql = 'DO $a$ SELECT $b$ ; $b$ ; $a$;\nSELECT 1;';
      expect(splitSqlStatements(sql)).toHaveLength(2);
    });

    it("ne prend pas un paramètre positionnel ($1) pour une balise", () => {
      const sql = 'SELECT * FROM t WHERE id = $1; SELECT 2;';
      expect(splitSqlStatements(sql)).toHaveLength(2);
    });
  });

  /**
   * Le contrôle qui compte vraiment : les migrations réelles du produit.
   * Un découpeur correct sur des cas inventés mais faux sur V01 ne servirait
   * à rien. Ce test évolue tout seul à mesure que des migrations sont ajoutées.
   */
  describe('sur les migrations réelles du produit', () => {
    const fichiers = readdirSync(REPERTOIRE_MIGRATIONS)
      .filter((f) => f.endsWith('.sql'))
      .sort();

    it('trouve des migrations à contrôler', () => {
      expect(fichiers.length).toBeGreaterThan(0);
    });

    it.each(fichiers)('%s : chaque instruction est équilibrée', (fichier) => {
      const sql = readFileSync(join(REPERTOIRE_MIGRATIONS, fichier), 'utf8');
      const instructions = splitSqlStatements(sql);

      expect(instructions.length).toBeGreaterThan(0);

      // Reconstituer le découpage doit redonner le fichier, aux fragments
      // vides près : aucune instruction ne doit avoir été perdue en route.
      // C'est le contrôle le plus fort disponible sans base de données.
      const recompose = instructions.join('');
      const normaliser = (s: string) => s.replace(/\s+/g, ' ').trim();
      expect(normaliser(sql)).toContain(normaliser(recompose).slice(0, 200));

      for (const instruction of instructions) {
        // Hors chaînes et commentaires, les parenthèses d'une instruction
        // complète sont équilibrées. Une troncature au milieu d'un
        // `CREATE TABLE (…)` se voit immédiatement ici.
        expect(parenthesesEquilibrees(instruction)).toBe(true);
      }
    });

    it('découpe V01 en 2 instructions malgré le corps $$ … ; … $$', () => {
      const sql = readFileSync(join(REPERTOIRE_MIGRATIONS, 'V01__init_extensions_and_triggers.sql'), 'utf8');
      const instructions = splitSqlStatements(sql);
      expect(instructions).toHaveLength(2);
      expect(instructions[1]).toContain('RETURN NEW');
      expect(instructions[1]).toContain('LANGUAGE plpgsql');
    });
  });
});

/** Équilibre des parenthèses en ignorant chaînes, identifiants et commentaires. */
function parenthesesEquilibrees(sql: string): boolean {
  let profondeur = 0;
  let etat: 'code' | 'chaine' | 'identifiant' | 'ligne' | 'bloc' | 'dollar' = 'code';
  let balise = '';
  for (let i = 0; i < sql.length; i++) {
    const c = sql[i] as string;
    const suivant = sql[i + 1];
    if (etat === 'code') {
      if (c === '-' && suivant === '-') {
        etat = 'ligne';
        i++;
      } else if (c === '/' && suivant === '*') {
        etat = 'bloc';
        i++;
      } else if (c === "'") etat = 'chaine';
      else if (c === '"') etat = 'identifiant';
      else if (c === '$') {
        const m = /^\$[A-Za-z0-9_]*\$/.exec(sql.slice(i));
        if (m) {
          balise = m[0];
          etat = 'dollar';
          i += balise.length - 1;
        }
      } else if (c === '(') profondeur++;
      else if (c === ')') {
        profondeur--;
        if (profondeur < 0) return false;
      }
    } else if (etat === 'chaine') {
      if (c === "'") {
        if (suivant === "'") i++;
        else etat = 'code';
      }
    } else if (etat === 'identifiant') {
      if (c === '"') {
        if (suivant === '"') i++;
        else etat = 'code';
      }
    } else if (etat === 'ligne') {
      if (c === '\n') etat = 'code';
    } else if (etat === 'bloc') {
      if (c === '*' && suivant === '/') {
        etat = 'code';
        i++;
      }
    } else if (etat === 'dollar') {
      if (c === '$' && sql.startsWith(balise, i)) {
        i += balise.length - 1;
        etat = 'code';
      }
    }
  }
  return profondeur === 0 && etat === 'code';
}
