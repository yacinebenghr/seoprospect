import { IsOptional, IsString, MaxLength } from 'class-validator';
import { TolereChampsInconnus } from '@/common/pipes/global-validation.pipe';

/**
 * Corps de POST /unsubscribe/:token.
 *
 * Tous les champs sont facultatifs : la désinscription en un clic (RFC 8058)
 * est déclenchée par le client mail lui-même, avec un corps de formulaire qui
 * n'est pas le nôtre (`List-Unsubscribe=One-Click`).
 *
 * ⚑ `@TolereChampsInconnus()` n'est pas décoratif : sans lui, le
 * `forbidNonWhitelisted` global refuse ce POST en 400 et **la désinscription
 * automatique de Gmail échoue** — sans erreur visible côté produit, sans
 * retour du destinataire, qui clique alors sur « Spam ». Le contrôleur portait
 * auparavant un `@UsePipes(...)` censé lever la règle globale ; il ne la
 * levait pas (les deux pipes s'exécutent). Voir
 * `common/pipes/global-validation.pipe.ts`.
 *
 * `whitelist` reste actif : les champs étrangers sont retirés, pas refusés —
 * rien d'inattendu n'atteint donc le service ni la base.
 *
 * ⚠️ Ne pas retirer ce décorateur. `unsubscribe.e2e-spec.ts` le vérifie par un
 * vrai POST One-Click ; c'est le seul niveau où cela se prouve.
 */
@TolereChampsInconnus()
export class UnsubscribeDto {
  /** Motif libre, saisi sur la page publique. Jamais obligatoire. */
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  reason?: string;
}
