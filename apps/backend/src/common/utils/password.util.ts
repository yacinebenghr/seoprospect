import { compare, hash } from 'bcryptjs';

/**
 * Point de passage unique du hachage des mots de passe.
 *
 * Pourquoi un module dédié plutôt que `bcrypt.hash(..., 12)` répété dans le
 * service : le facteur de coût était écrit **trois fois** dans
 * `auth.service.ts` (inscription, réinitialisation, changement de mot de
 * passe). Trois endroits, c'est trois occasions de diverger — et un hachage
 * inscrit à un coût plus faible que les autres ne se voit nulle part, ni à la
 * compilation, ni à l'exécution, ni en lisant la base. Ici, le coût est une
 * constante unique, et changer d'algorithme un jour se fait dans ce fichier.
 *
 * ## Implémentation : `bcryptjs`, pas `bcrypt`
 *
 * `bcrypt` est un binding natif : il exige une chaîne de compilation C++ à
 * l'installation, ce qui le rend fragile en CI, en conteneur, et impossible à
 * charger dans certains environnements — c'est précisément ce qui empêchait
 * jusqu'ici de monter `AuthModule`, donc d'écrire le moindre test HTTP de bout
 * en bout sur l'authentification.
 *
 * `bcryptjs` est du JavaScript pur, zéro dépendance, **même algorithme et même
 * format de hachage** : les hachages déjà en base restent valides, aucune
 * migration de données n'est nécessaire. Vérifié dans les deux sens contre une
 * implémentation C de bcrypt avant la bascule (hachage C relu par bcryptjs et
 * inversement) ; `password.util.spec.ts` verrouille le format et la
 * compatibilité ascendante avec les préfixes `$2a$` / `$2b$`.
 *
 * Le coût en performance, seul argument sérieux en faveur du binding natif,
 * n'en est plus un depuis bcryptjs 3 : mesuré ici à ~300 ms par hachage au
 * coût 12, soit l'ordre de grandeur du natif.
 */

/**
 * Coût bcrypt (log2 du nombre d'itérations).
 *
 * 12 = ~300 ms par hachage. C'est volontairement lent : c'est la seule défense
 * contre une attaque par force brute sur une base dérobée. À ne pas baisser
 * pour « accélérer les tests » — les tests HTTP règlent ce problème en passant
 * par {@link hashPasswordForTests}, pas en affaiblissant la production.
 *
 * ⚠️ Augmenter cette valeur n'invalide pas les hachages existants (le coût est
 * inscrit dans chaque hachage), mais les anciens comptes resteront au coût
 * d'origine jusqu'à leur prochain changement de mot de passe.
 */
export const PASSWORD_HASH_COST = 12;

/** Longueur maximale acceptée avant hachage — voir {@link assertHashable}. */
export const PASSWORD_MAX_LENGTH = 72;

/**
 * bcrypt **ignore silencieusement** tout ce qui dépasse 72 octets. Un mot de
 * passe de 200 caractères n'est donc pas plus sûr qu'un de 72, et deux mots de
 * passe partageant leurs 72 premiers octets sont interchangeables à la
 * connexion. Le produit ne plafonnait nulle part la saisie : il acceptait donc
 * jusqu'ici des mots de passe tronqués sans que personne ne le sache.
 *
 * `IsBcryptSafeLength` (dans `auth.dto.ts`) applique la même limite à l'entrée
 * HTTP, pour renvoyer un 400 lisible plutôt que cette exception. Le garde-fou
 * reste ici parce que c'est un invariant de bcrypt, pas une règle de l'API :
 * il doit tenir pour les appelants qui ne passent pas par un DTO (scripts,
 * tâches planifiées, futur import de comptes).
 *
 * On compte en **octets** et non en caractères : un mot de passe d'emojis tient
 * en 72 caractères mais fait 288 octets.
 */
function assertHashable(plain: string): void {
  if (Buffer.byteLength(plain, 'utf8') > PASSWORD_MAX_LENGTH) {
    throw new Error(
      `Mot de passe trop long pour bcrypt : ${PASSWORD_MAX_LENGTH} octets maximum ` +
        `(les octets au-delà seraient ignorés en silence).`,
    );
  }
}

/** Hache un mot de passe en clair au coût de production. */
export async function hashPassword(plain: string): Promise<string> {
  assertHashable(plain);
  return hash(plain, PASSWORD_HASH_COST);
}

/**
 * Hachage au coût minimal, **réservé aux jeux de tests**.
 *
 * Un test HTTP qui crée dix comptes paie dix fois 300 ms de hachage, pour ne
 * rien vérifier d'utile : le coût n'est pas ce que le test mesure. Le coût 4
 * ramène cela à quelques millisecondes. Le hachage produit reste un vrai
 * hachage bcrypt, relu par {@link verifyPassword} sans traitement particulier —
 * le chemin de vérification testé est donc bien celui de la production.
 */
export async function hashPasswordForTests(plain: string): Promise<string> {
  // `async` et non un `return hash(...)` synchrone : `assertHashable` doit
  // produire une promesse rejetée, comme `hashPassword`, et non lever avant
  // même que l'appelant n'ait une promesse à attraper.
  assertHashable(plain);
  return hash(plain, 4);
}

/**
 * Vérifie un mot de passe contre un hachage stocké.
 *
 * Renvoie `false` — et ne lève pas — quand le hachage stocké est vide ou
 * malformé. Ce n'est pas de la complaisance : un compte dont le
 * `password_hash` serait vide (import de données, future connexion par SSO,
 * ligne corrompue) doit se voir refuser la connexion avec un « identifiants
 * incorrects », et non faire remonter une 500 qui, elle, signalerait à un
 * attaquant que ce compte est particulier.
 */
export async function verifyPassword(plain: string, storedHash: string | null | undefined): Promise<boolean> {
  if (!storedHash) {
    return false;
  }
  try {
    return await compare(plain, storedHash);
  } catch {
    return false;
  }
}
