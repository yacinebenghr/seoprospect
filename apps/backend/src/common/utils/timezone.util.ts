/**
 * Les quotas journaliers (audits, générations de messages, emails) et le
 * "used today" affiché dans la sidebar/dashboard sont calculés avec des
 * frontières de journée. Jusqu'ici, chaque service faisait
 * `new Date(); today.setHours(0, 0, 0, 0)` — ce qui calcule minuit dans le
 * fuseau horaire LOCAL DU PROCESSUS NODE, pas celui de l'utilisateur.
 * SEOProspect est un produit pour le marché français : si le serveur tourne
 * en UTC (cas courant pour un conteneur de prod), le quota se réinitialise
 * à 1h ou 2h du matin heure de Paris plutôt qu'à minuit, et le compteur
 * "utilisé aujourd'hui" affiché à l'utilisateur ne correspond pas à sa
 * propre notion de journée — source de confusion et de tickets support
 * autour des changements d'heure d'été/hiver.
 *
 * Ces fonctions calculent les bornes de journée dans un fuseau IANA donné
 * (Europe/Paris par défaut) sans dépendance externe, via la technique
 * standard de "double conversion" avec `Intl.DateTimeFormat` : on lit
 * l'heure murale dans le fuseau cible, puis on retrouve l'instant UTC exact
 * qui y correspond.
 */

const DEFAULT_TIMEZONE = 'Europe/Paris';

/**
 * Retourne l'instant UTC correspondant à une heure murale (année/mois/jour/
 * heure/minute/seconde) donnée dans le fuseau `timeZone`.
 */
function zonedWallTimeToUtc(
  year: number,
  month: number, // 1-12
  day: number,
  hour: number,
  minute: number,
  second: number,
  timeZone: string,
): Date {
  // Étape 1 : on prend l'heure murale voulue comme si c'était déjà de l'UTC
  // (approximation de départ — décalée du fuseau réel).
  const asUtcGuess = Date.UTC(year, month - 1, day, hour, minute, second);

  // Étape 2 : on formate cette estimation dans le fuseau cible pour voir
  // quelle heure murale elle y représente réellement.
  const dtf = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
  const parts = dtf.formatToParts(new Date(asUtcGuess));
  const map: Record<string, string> = {};
  for (const part of parts) {
    if (part.type !== 'literal') map[part.type] = part.value;
  }

  const asIfLocal = Date.UTC(
    Number(map.year),
    Number(map.month) - 1,
    Number(map.day),
    Number(map.hour) === 24 ? 0 : Number(map.hour), // Intl peut renvoyer "24" pour minuit
    Number(map.minute),
    Number(map.second),
  );

  // Étape 3 : l'écart entre notre estimation et ce qu'elle représente
  // réellement dans le fuseau cible EST le décalage horaire à corriger.
  const offset = asIfLocal - asUtcGuess;
  return new Date(asUtcGuess - offset);
}

/**
 * Bornes [début, fin) de la journée courante dans le fuseau donné, en UTC.
 * `end` est le début du jour suivant — utiliser `>= start AND < end`.
 */
export function getDayBoundaries(
  now: Date = new Date(),
  timeZone: string = DEFAULT_TIMEZONE,
): { start: Date; end: Date } {
  const dtf = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const parts = dtf.formatToParts(now);
  const map: Record<string, string> = {};
  for (const part of parts) {
    if (part.type !== 'literal') map[part.type] = part.value;
  }
  const year = Number(map.year);
  const month = Number(map.month);
  const day = Number(map.day);

  const start = zonedWallTimeToUtc(year, month, day, 0, 0, 0, timeZone);
  const end = new Date(start);
  end.setUTCDate(end.getUTCDate() + 1);
  // La date UTC "start + 1 jour civil" n'est pas toujours exactement 24h plus
  // tard (changement d'heure), donc on ne se contente pas d'ajouter 24h en
  // millisecondes : on recalcule le début du jour suivant dans le même fuseau.
  const nextDay = new Date(start.getTime() + 20 * 60 * 60 * 1000); // avance d'au moins 20h, toujours dans le jour suivant côté fuseau cible
  const nextDayParts = dtf.formatToParts(nextDay);
  const nextMap: Record<string, string> = {};
  for (const part of nextDayParts) {
    if (part.type !== 'literal') nextMap[part.type] = part.value;
  }
  const realEnd = zonedWallTimeToUtc(
    Number(nextMap.year),
    Number(nextMap.month),
    Number(nextMap.day),
    0,
    0,
    0,
    timeZone,
  );

  return { start, end: realEnd.getTime() >= start.getTime() ? realEnd : end };
}

/**
 * Début de journée (dans le fuseau donné) N jours avant `now`, en UTC.
 * Pratique pour les fenêtres glissantes (ex. tendance 7/14 jours).
 */
export function getDayBoundariesDaysAgo(
  daysAgo: number,
  now: Date = new Date(),
  timeZone: string = DEFAULT_TIMEZONE,
): Date {
  const shifted = new Date(now.getTime() - daysAgo * 24 * 60 * 60 * 1000);
  return getDayBoundaries(shifted, timeZone).start;
}
