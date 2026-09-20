import { ConfigService } from '@nestjs/config';
import { AppConfig } from '@/config/configuration';

/** Repli identique à celui qui était recopié dans chaque service. */
const DEV_FALLBACK = 'http://localhost:3000';

/**
 * Chemins publics du frontend qui doivent être construits côté backend — parce
 * qu'ils partent dans un email ou vers un prestataire externe, jamais rendus
 * par Next.js.
 *
 * Les rassembler ici évite qu'un renommage de route côté frontend ne casse
 * silencieusement un lien déjà parti dans des boîtes mail : il reste un seul
 * endroit à mettre à jour, et il est nommé.
 */
export const PUBLIC_ROUTES = {
  /** ⚠️ Doit rester aligné sur `app/(legal)/confidentialite/page.tsx`. */
  privacyPolicy: '/confidentialite',
  /** ⚠️ Doit rester aligné sur `app/(legal)/cgv/page.tsx`. */
  terms: '/cgv',
} as const;

/**
 * Base publique du frontend, sans slash final.
 *
 * Existait en cinq copies (`audits`, `auth`, `billing`, `unsubscribe`), dont
 * deux qui oubliaient de retirer le slash final — un `FRONTEND_URL` renseigné
 * avec un slash produisait alors des URLs Stripe en `https://app.io//settings`.
 * Une seule implémentation, correcte partout.
 */
export function frontendBaseUrl(config: ConfigService<AppConfig>): string {
  const raw = config.get('frontendUrl', { infer: true }) ?? DEV_FALLBACK;
  return raw.replace(/\/+$/, '');
}

/**
 * Compose une URL publique absolue.
 *
 * @param path chemin commençant par `/` (les entrées de `PUBLIC_ROUTES`, ou un
 *             chemin construit comme `/audit/${token}`).
 */
export function buildPublicUrl(config: ConfigService<AppConfig>, path: string): string {
  return `${frontendBaseUrl(config)}${path.startsWith('/') ? path : `/${path}`}`;
}
