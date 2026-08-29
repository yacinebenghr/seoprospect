import { promises as dns } from 'dns';

export interface EmailDeliverabilityResult {
  valid: boolean;
  /** Message FR exploitable tel quel par l'appelant (toast utilisateur ou skipReason automatique). */
  reason?: string;
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Vérifie qu'une adresse email est syntaxiquement correcte ET que son domaine
 * a au moins un enregistrement MX — ce qui écarte les fautes de frappe
 * (@gmaill.com) et les domaines inexistants avant de brûler du quota ou de
 * risquer un hard bounce (dégradation irréversible de la réputation
 * d'expéditeur).
 *
 * Extrait de outreach.service.ts (email initial) pour être réutilisé par le
 * worker de relances automatiques (direct-processor.service.ts) — avant ce
 * partage, seul l'email initial était protégé : une relance J+3/J+7/J+14
 * partait sans aucune vérification vers un domaine invalide.
 *
 * Ne lève jamais : retourne un résultat FR exploitable différemment selon
 * l'appelant (l'utilisateur voit une BadRequestException, un worker
 * automatique marque simplement l'envoi comme ignoré).
 */
export async function checkEmailDeliverability(email: string): Promise<EmailDeliverabilityResult> {
  if (!EMAIL_REGEX.test(email)) {
    return { valid: false, reason: `L'adresse email "${email}" est invalide. Vérifiez le format.` };
  }

  const domain = email.split('@')[1].toLowerCase();

  try {
    const records = await dns.resolveMx(domain);
    if (!records || records.length === 0) {
      return {
        valid: false,
        reason: `Le domaine "${domain}" n'a pas d'enregistrement MX — cet email rebondirait. Vérifiez l'adresse.`,
      };
    }
  } catch (err: unknown) {
    // dns.resolveMx throws ENOTFOUND / ENODATA for non-existent domains
    const code = (err as NodeJS.ErrnoException).code;
    if (code === 'ENOTFOUND' || code === 'ENODATA' || code === 'ESERVFAIL') {
      return {
        valid: false,
        reason: `Le domaine "${domain}" n'existe pas ou n'accepte pas d'emails. Vérifiez l'adresse de contact.`,
      };
    }
    // Unexpected DNS error (network timeout, etc.) — non-blocking, let it through
    // rather than block a send on an infra hiccup unrelated to the address itself.
  }

  return { valid: true };
}
