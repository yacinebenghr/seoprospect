/**
 * Découpage d'un fichier SQL en instructions exécutables séparément.
 *
 * ## Pourquoi ce fichier existe
 *
 * Les migrations sont normalement jouées par `psql` (voir
 * `infra/scripts/migrate.sh`). Mais un test HTTP de bout en bout doit monter
 * un schéma complet depuis Node, sans dépendre d'un binaire `psql` installé
 * sur la machine — sur le poste de développement comme en CI.
 *
 * Tout envoyer d'un bloc à `pg` ne marche pas : le protocole simple enveloppe
 * une requête multi-instructions dans une transaction implicite, et
 * PostgreSQL **interdit d'utiliser une valeur d'enum dans la transaction qui
 * l'a ajoutée**. V27 et V29 font précisément cela (`ALTER TYPE … ADD VALUE`
 * puis usage de la valeur dans un prédicat d'index). Il faut donc découper.
 *
 * ## Pourquoi pas `split(';')`
 *
 * Parce que le point-virgule apparaît aussi :
 *   - dans les chaînes littérales (`'a;b'`) ;
 *   - dans les commentaires — et les nôtres sont en français, donc pleins
 *     d'apostrophes (`-- l'index`) qui déséquilibrent un compteur naïf de
 *     quotes ;
 *   - dans les corps de fonction en dollar-quoting (`$$ … ; … $$`), que V01
 *     et V28 utilisent.
 *
 * Un découpage naïf produit des instructions tronquées qui échouent de façon
 * incompréhensible, ou pire, qui passent en ayant perdu une clause.
 *
 * Ce module est un automate à états volontairement simple, qui ne cherche pas
 * à comprendre le SQL : il sait seulement où il se trouve (code, chaîne,
 * commentaire, bloc dollar-quoted) pour décider si un `;` termine vraiment une
 * instruction.
 */

type Etat =
  | { type: 'code' }
  | { type: 'chaine' }
  | { type: 'identifiant' }
  | { type: 'commentaire-ligne' }
  | { type: 'commentaire-bloc' }
  | { type: 'dollar'; balise: string };

/** Reconnaît une balise de dollar-quoting (`$$` ou `$nom$`) à la position i. */
function lireBaliseDollar(sql: string, i: number): string | null {
  if (sql[i] !== '$') return null;
  let j = i + 1;
  while (j < sql.length && /[A-Za-z0-9_]/.test(sql[j] as string)) j++;
  return sql[j] === '$' ? sql.slice(i, j + 1) : null;
}

/**
 * Découpe `sql` en instructions. Les commentaires et les blancs entre
 * instructions sont conservés dans l'instruction qui les suit — les laisser en
 * place rend les erreurs de PostgreSQL beaucoup plus lisibles, puisque les
 * numéros de ligne restent proches de ceux du fichier.
 *
 * Les fragments qui ne contiennent que des commentaires ou des blancs sont
 * écartés : les envoyer produirait des réponses vides inutiles.
 */
export function splitSqlStatements(sql: string): string[] {
  const instructions: string[] = [];
  let debut = 0;
  let etat: Etat = { type: 'code' };

  for (let i = 0; i < sql.length; i++) {
    const c = sql[i] as string;
    const suivant = sql[i + 1];

    switch (etat.type) {
      case 'code': {
        if (c === '-' && suivant === '-') {
          etat = { type: 'commentaire-ligne' };
          i++;
        } else if (c === '/' && suivant === '*') {
          etat = { type: 'commentaire-bloc' };
          i++;
        } else if (c === "'") {
          etat = { type: 'chaine' };
        } else if (c === '"') {
          etat = { type: 'identifiant' };
        } else if (c === '$') {
          const balise = lireBaliseDollar(sql, i);
          if (balise) {
            etat = { type: 'dollar', balise };
            i += balise.length - 1;
          }
        } else if (c === ';') {
          instructions.push(sql.slice(debut, i + 1));
          debut = i + 1;
        }
        break;
      }
      case 'chaine': {
        // `''` à l'intérieur d'une chaîne est une apostrophe échappée, pas une
        // fin de chaîne.
        if (c === "'") {
          if (suivant === "'") i++;
          else etat = { type: 'code' };
        }
        break;
      }
      case 'identifiant': {
        if (c === '"') {
          if (suivant === '"') i++;
          else etat = { type: 'code' };
        }
        break;
      }
      case 'commentaire-ligne': {
        if (c === '\n') etat = { type: 'code' };
        break;
      }
      case 'commentaire-bloc': {
        // PostgreSQL imbrique les commentaires de bloc, mais aucune migration
        // n'en contient ; gérer la profondeur ajouterait un état pour un cas
        // qui n'existe pas. Si cela devient nécessaire, ce test échouera
        // bruyamment plutôt que silencieusement.
        if (c === '*' && suivant === '/') {
          etat = { type: 'code' };
          i++;
        }
        break;
      }
      case 'dollar': {
        if (c === '$' && sql.startsWith(etat.balise, i)) {
          i += etat.balise.length - 1;
          etat = { type: 'code' };
        }
        break;
      }
    }
  }

  // Dernière instruction, quand le fichier ne finit pas par `;`.
  if (debut < sql.length) instructions.push(sql.slice(debut));

  return instructions.filter((s) => contientDuCode(s));
}

/** Vrai si le fragment contient autre chose que des blancs et des commentaires. */
function contientDuCode(fragment: string): boolean {
  let etat: 'code' | 'commentaire-ligne' | 'commentaire-bloc' = 'code';
  for (let i = 0; i < fragment.length; i++) {
    const c = fragment[i] as string;
    const suivant = fragment[i + 1];
    if (etat === 'code') {
      if (c === '-' && suivant === '-') {
        etat = 'commentaire-ligne';
        i++;
      } else if (c === '/' && suivant === '*') {
        etat = 'commentaire-bloc';
        i++;
      } else if (!/\s/.test(c) && c !== ';') {
        return true;
      }
    } else if (etat === 'commentaire-ligne') {
      if (c === '\n') etat = 'code';
    } else if (c === '*' && suivant === '/') {
      etat = 'code';
      i++;
    }
  }
  return false;
}
