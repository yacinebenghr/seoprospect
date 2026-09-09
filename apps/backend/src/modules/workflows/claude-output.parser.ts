import type { AuditIssue, QuickWin } from '@seoprospect/shared';

/**
 * Normalisation défensive des réponses Claude (audit SEO et séquence de
 * prospection) avant persistance.
 *
 * Pourquoi ce module existe : `direct-processor.service.ts` faisait confiance
 * au JSON renvoyé par Claude tel quel (`parsed.seoScore as number`, etc.).
 * Conséquences observables si le modèle dévie du schéma demandé :
 *   - réponse non parsable (`{}`) → audit marqué DONE avec score PageSpeed
 *     (souvent 0), zéro issue, zéro résumé — un "faux audit" silencieux visible
 *     par l'utilisateur ET dans le rapport public partagé au prospect, alors que
 *     la file (WorkflowQueue) sait très bien retenter un job en échec ;
 *   - score renvoyé en chaîne ("72"), décimal (72.5) ou hors bornes (105) →
 *     violation de la contrainte CHECK `seo_score BETWEEN 0 AND 100` (V05),
 *     donc exception après avoir déjà payé l'appel Claude ;
 *   - `issues`/`quickWins` avec des entrées malformées (severity inconnue,
 *     entrée non-objet) → cassait l'affichage côté front qui suppose les
 *     unions strictes de `@seoprospect/shared`.
 *
 * Toutes les fonctions ici sont pures (aucune dépendance Nest/TypeORM) pour
 * être testables unitairement sans base de données.
 */

export class InvalidClaudeOutputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InvalidClaudeOutputError';
  }
}

/**
 * Réponse coupée par le plafond `max_tokens` : le JSON est incomplet par
 * construction, inutile de tenter de le réparer. Distinguée de
 * `InvalidClaudeOutputError` parce que la cause et le remède diffèrent — ici
 * c'est un budget à revoir, pas un modèle qui a dévié du schéma.
 */
export class ClaudeResponseTruncatedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ClaudeResponseTruncatedError';
  }
}

/** Plafond dur : au-delà, une réponse anormalement longue est un symptôme, pas un budget à augmenter. */
export const MAX_TOKEN_BUDGET = 8000;

/**
 * Budget de sortie pour une tentative donnée (`WorkflowQueue.attempts`, 0 au
 * premier essai). Sans cette progression, un job tombé sur
 * `ClaudeResponseTruncatedError` serait retenté à l'identique jusqu'à
 * épuisement des tentatives : trois appels Claude payés pour trois échecs
 * certains. Le budget double à chaque nouvelle tentative, ce qui ne coûte rien
 * sur les réponses de taille normale (`max_tokens` est un plafond, la
 * facturation porte sur les tokens réellement produits).
 */
export function retryTokenBudget(baseBudget: number, attempts: number): number {
  const safeAttempts = Number.isFinite(attempts) ? Math.max(0, Math.floor(attempts)) : 0;
  return Math.min(MAX_TOKEN_BUDGET, baseBudget * Math.pow(2, safeAttempts));
}

export interface NormalizedAuditResult {
  seoScore: number | null;
  issues: AuditIssue[];
  quickWins: QuickWin[];
  salesAngle: string | null;
  summary: string | null;
}

export interface NormalizedMessageResult {
  subject: string;
  firstMessage: string;
  followUp1: string;
  followUp2: string;
  finalFollowUp: string;
}

const ISSUE_SEVERITIES: ReadonlyArray<AuditIssue['severity']> = ['critical', 'warning', 'info'];
const ISSUE_CATEGORIES: ReadonlyArray<string> = ['Performance', 'Content', 'Technical', 'UX'];
const QUICK_WIN_IMPACTS: ReadonlyArray<QuickWin['impact']> = ['high', 'medium', 'low'];
const QUICK_WIN_EFFORTS: ReadonlyArray<QuickWin['effort']> = ['easy', 'moderate', 'hard'];

export const DEFAULT_MESSAGE_SUBJECT = 'Opportunités SEO pour votre entreprise';

/** Garde-fou contre une réponse anormalement longue persistée en JSONB. */
const MAX_LIST_ITEMS = 25;

/**
 * Extrait un objet JSON d'une réponse texte de Claude, en tolérant les
 * fences markdown (```json … ```) et du texte parasite avant/après l'objet.
 * Retourne `null` (et non `{}`) si aucun objet exploitable n'est trouvé, pour
 * que l'appelant puisse distinguer "rien reçu" de "objet vide".
 */
export function extractJsonObject(text: string): Record<string, unknown> | null {
  if (typeof text !== 'string' || !text.trim()) return null;

  const stripped = text
    .replace(/^```(?:json)?\s*/im, '')
    .replace(/\s*```\s*$/im, '')
    .trim();

  const candidates: string[] = [stripped];
  const firstBrace = stripped.indexOf('{');
  const lastBrace = stripped.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    candidates.push(stripped.slice(firstBrace, lastBrace + 1));
  }

  for (const candidate of candidates) {
    try {
      const value: unknown = JSON.parse(candidate);
      if (isPlainObject(value)) return value;
    } catch {
      // essaie le candidat suivant
    }
  }
  return null;
}

/**
 * Normalise le résultat d'un audit. `fallbackScore` est le score PageSpeed
 * (0 si l'API a échoué) — utilisé uniquement si Claude n'a pas renvoyé de
 * score exploitable ET qu'il est strictement positif (un 0 issu d'une API en
 * échec n'est pas une mesure, c'est une absence de mesure).
 *
 * Lève `InvalidClaudeOutputError` si la réponse est inutilisable (aucun
 * score, aucune issue, aucun résumé) : mieux vaut laisser la file retenter le
 * job qu'afficher un audit vide marqué DONE.
 */
export function normalizeAuditResult(
  parsed: Record<string, unknown> | null,
  fallbackScore: number,
): NormalizedAuditResult {
  if (!parsed) {
    throw new InvalidClaudeOutputError('Réponse IA illisible : aucun objet JSON trouvé');
  }

  const claudeScore = toScore(parsed.seoScore);
  const issues = normalizeIssues(parsed.issues);
  const quickWins = normalizeQuickWins(parsed.quickWins);
  const salesAngle = toNullableText(parsed.salesAngle);
  const summary = toNullableText(parsed.summary);

  const seoScore = claudeScore ?? (fallbackScore > 0 ? toScore(fallbackScore) : null);

  if (seoScore === null && issues.length === 0 && summary === null) {
    throw new InvalidClaudeOutputError(
      'Réponse IA inexploitable : ni score, ni problème détecté, ni résumé',
    );
  }

  return { seoScore, issues, quickWins, salesAngle, summary };
}

/**
 * Normalise une séquence de prospection. Le premier email est obligatoire
 * (c'est lui qui est envoyé au prospect) ; les relances peuvent être vides —
 * `processFollowUp` sait déjà sauter une relance au corps vide.
 */
export function normalizeMessageResult(
  parsed: Record<string, unknown> | null,
): NormalizedMessageResult {
  if (!parsed) {
    throw new InvalidClaudeOutputError('Réponse IA illisible : aucun objet JSON trouvé');
  }

  const firstMessage = toText(parsed.firstMessage);
  if (!firstMessage) {
    throw new InvalidClaudeOutputError('Réponse IA inexploitable : premier email vide');
  }

  return {
    subject: toText(parsed.subject) || DEFAULT_MESSAGE_SUBJECT,
    firstMessage,
    followUp1: toText(parsed.followUp1),
    followUp2: toText(parsed.followUp2),
    finalFollowUp: toText(parsed.finalFollowUp),
  };
}

// ─── helpers ──────────────────────────────────────────────────────────────

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Convertit en entier borné 0..100, ou `null` si non numérique. */
function toScore(value: unknown): number | null {
  const n = typeof value === 'string' ? Number(value.trim()) : value;
  if (typeof n !== 'number' || !Number.isFinite(n)) return null;
  return Math.min(100, Math.max(0, Math.round(n)));
}

function toText(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function toNullableText(value: unknown): string | null {
  const text = toText(value);
  return text ? text : null;
}

function pickEnum<T extends string>(value: unknown, allowed: ReadonlyArray<T>, fallback: T): T {
  if (typeof value !== 'string') return fallback;
  const lowered = value.trim().toLowerCase();
  return allowed.find((a) => a.toLowerCase() === lowered) ?? fallback;
}

function normalizeIssues(value: unknown): AuditIssue[] {
  if (!Array.isArray(value)) return [];
  const result: AuditIssue[] = [];
  for (const raw of value) {
    if (!isPlainObject(raw)) continue;
    const title = toText(raw.title);
    if (!title) continue;
    result.push({
      category: pickEnum(raw.category, ISSUE_CATEGORIES, 'Technical'),
      severity: pickEnum(raw.severity, ISSUE_SEVERITIES, 'info'),
      title,
      description: toText(raw.description),
      recommendation: toText(raw.recommendation),
    });
    if (result.length >= MAX_LIST_ITEMS) break;
  }
  return result;
}

function normalizeQuickWins(value: unknown): QuickWin[] {
  if (!Array.isArray(value)) return [];
  const result: QuickWin[] = [];
  for (const raw of value) {
    if (!isPlainObject(raw)) continue;
    const title = toText(raw.title);
    if (!title) continue;
    result.push({
      title,
      impact: pickEnum(raw.impact, QUICK_WIN_IMPACTS, 'medium'),
      effort: pickEnum(raw.effort, QUICK_WIN_EFFORTS, 'moderate'),
      description: toText(raw.description),
    });
    if (result.length >= MAX_LIST_ITEMS) break;
  }
  return result;
}
