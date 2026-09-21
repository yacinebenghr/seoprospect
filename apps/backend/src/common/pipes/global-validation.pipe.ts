import { ArgumentMetadata, Injectable, ValidationPipe } from '@nestjs/common';

/**
 * Marque une classe de DTO comme tolérante aux champs qu'elle ne déclare pas.
 *
 * ⚠️ À n'appliquer que sur les DTOs dont l'appelant n'est **pas** notre
 * frontend : un client mail, un webhook d'un tiers. Partout ailleurs, un champ
 * inconnu est une faute de frappe ou une tentative, et doit être refusée.
 */
export const TOLERE_CHAMPS_INCONNUS = Symbol('tolere-champs-inconnus');

/** Décorateur de classe posant {@link TOLERE_CHAMPS_INCONNUS}. */
export function TolereChampsInconnus(): ClassDecorator {
  return (cible) => {
    Reflect.defineMetadata(TOLERE_CHAMPS_INCONNUS, true, cible);
  };
}

/**
 * Le `ValidationPipe` global du produit : strict par défaut, tolérant sur les
 * seuls DTOs qui le demandent explicitement.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * LE BUG QUI A IMPOSÉ CE FICHIER (trouvé le 21/09/2026 par le premier test HTTP)
 * ─────────────────────────────────────────────────────────────────────────
 * `UnsubscribeController` portait un `@UsePipes(new ValidationPipe({ … }))`
 * censé lever le `forbidNonWhitelisted` global pour la désinscription en un
 * clic (RFC 8058), que Gmail déclenche en postant `List-Unsubscribe=One-Click`
 * — un champ qui n'est pas le nôtre.
 *
 * **Un pipe de route ne remplace pas le pipe global : les deux s'exécutent, le
 * global en premier.** La surcharge ne levait donc rien du tout, et le POST de
 * Gmail repartait en `400 property List-Unsubscribe should not exist`.
 *
 * Conséquence si ce n'avait pas été trouvé : la désinscription automatique
 * échouait chez le plus gros fournisseur du marché, **en silence des deux
 * côtés** — aucune erreur côté produit, aucun retour du destinataire, qui
 * constate seulement que le bouton ne marche pas et clique sur « Spam ». Le
 * prix se paie en réputation d'expéditeur, c'est-à-dire sur la délivrabilité
 * de tous les autres envois.
 *
 * Le code était correct en apparence, commenté avec soin, et faux. Aucune
 * relecture ne l'aurait attrapé ; seul un vrai appel HTTP le pouvait.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * POURQUOI CETTE FORME
 * ─────────────────────────────────────────────────────────────────────────
 * Le choix retenu est de porter la tolérance sur le **DTO** et non sur la
 * route. Un pipe global n'a pas accès aux métadonnées du gestionnaire (c'est
 * la cause même du bug ci-dessus), mais il reçoit le type attendu du
 * paramètre : la décision peut donc se lire sur la classe, là où se trouve
 * déjà la description de ce qui est attendu.
 *
 * Et surtout : la tolérance est ouverte à **tout** champ inconnu, pas au seul
 * `List-Unsubscribe`. On ne maîtrise pas ce que chaque client mail poste ;
 * déclarer les champs un par un reviendrait à parier sur une liste qu'on ne
 * tient pas. `whitelist` reste actif — les champs étrangers sont retirés, donc
 * jamais enregistrés.
 */
@Injectable()
export class GlobalValidationPipe extends ValidationPipe {
  private readonly pipeTolerant = new ValidationPipe({ whitelist: true, transform: true });

  constructor() {
    super({ whitelist: true, transform: true, forbidNonWhitelisted: true });
  }

  override async transform(valeur: unknown, metadonnees: ArgumentMetadata): Promise<unknown> {
    const type = metadonnees.metatype;
    if (type && Reflect.getMetadata(TOLERE_CHAMPS_INCONNUS, type) === true) {
      return this.pipeTolerant.transform(valeur, metadonnees);
    }
    return super.transform(valeur, metadonnees);
  }
}
