import { IsOptional, IsString, MaxLength } from 'class-validator';

/**
 * Corps de POST /unsubscribe/:token.
 *
 * Tous les champs sont facultatifs : la désinscription en un clic (RFC 8058)
 * est déclenchée par le client mail avec un corps de formulaire qui n'est pas
 * le nôtre (`List-Unsubscribe=One-Click`). Le ValidationPipe global tourne en
 * `whitelist` — les champs inconnus sont simplement retirés, jamais refusés,
 * car `forbidNonWhitelisted` ferait échouer la désinscription automatique de
 * Gmail. C'est exactement le mode de panne qu'on corrige (cf. bug DISCOVERY,
 * V29) : une charge utile légitime rejetée avant d'atteindre le service.
 */
export class UnsubscribeDto {
  /** Motif libre, saisi sur la page publique. Jamais obligatoire. */
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  reason?: string;
}
