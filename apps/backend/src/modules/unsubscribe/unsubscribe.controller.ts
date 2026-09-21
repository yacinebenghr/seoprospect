import { Body, Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { UnsubscribeService, UnsubscribeTarget } from './unsubscribe.service';
import { UnsubscribeDto } from './dto/unsubscribe.dto';

/**
 * Désinscription des prospects — routes PUBLIQUES, sans authentification.
 *
 * C'est délibéré et non négociable : le destinataire d'un email de prospection
 * à froid n'a pas de compte chez nous et n'en créera pas pour qu'on cesse de
 * lui écrire. Exiger quoi que ce soit de plus qu'un clic viderait le dispositif
 * de son sens — juridiquement (le moyen doit être simple et gratuit) comme
 * pratiquement (le destinataire retomberait sur le bouton « Spam »).
 * Le token de 32 octets porté par l'URL est la seule autorisation.
 *
 * ⚠️ Aucun `JwtAuthGuard` ici. Ne pas en ajouter.
 */
@Controller('unsubscribe')
export class UnsubscribeController {
  constructor(private readonly unsubscribeService: UnsubscribeService) {}

  /**
   * Ce que la page publique affiche avant le clic : de quelle adresse et de
   * quel expéditeur il s'agit. Purement informatif — consulter un lien ne
   * désinscrit personne (un antivirus qui pré-charge les liens d'un email ne
   * doit pas décider à la place du destinataire ; c'est aussi pourquoi la
   * désinscription est un POST et non un GET).
   */
  @Get(':token')
  // 20/min par IP : de quoi recharger la page sans peine, mais pas de quoi
  // énumérer des tokens (l'espace de 32 octets rend l'énumération vaine, cette
  // limite protège surtout la base contre le bruit).
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  describe(@Param('token') token: string): Promise<UnsubscribeTarget> {
    return this.unsubscribeService.describeByToken(token);
  }

  /**
   * La désinscription elle-même. Sert DEUX appelants :
   *   - la page publique, quand le destinataire clique sur le bouton ;
   *   - le client mail lui-même, en un clic (RFC 8058), déclenché par
   *     l'en-tête `List-Unsubscribe-Post` posé par ProspectMailerService.
   *
   * ⚑ La tolérance au champ `List-Unsubscribe=One-Click` que poste Gmail est
   * portée par `@TolereChampsInconnus()` **sur `UnsubscribeDto`**, pas ici.
   *
   * Cette route a porté jusqu'au 21/09/2026 un
   * `@UsePipes(new ValidationPipe({ … }))` censé lever le
   * `forbidNonWhitelisted` global. Il ne le levait pas : **un pipe de route ne
   * remplace pas le pipe global, les deux s'exécutent**, et le POST de Gmail
   * repartait en 400. Ne pas réintroduire ce `@UsePipes` en croyant y gagner
   * quelque chose — il n'apportait rien et masquait le problème.
   */
  @Post(':token')
  @HttpCode(200)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  unsubscribe(@Param('token') token: string, @Body() dto: UnsubscribeDto) {
    return this.unsubscribeService.unsubscribeByToken(token, dto?.reason);
  }
}
