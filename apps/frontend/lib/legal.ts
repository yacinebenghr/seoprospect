/**
 * Source unique des informations légales de l'éditeur.
 *
 * Pourquoi un module et pas du texte en dur dans les trois pages : la
 * dénomination sociale, le SIRET et l'adresse apparaissent dans les mentions
 * légales, dans les CGV *et* dans la politique de confidentialité. Écrits trois
 * fois, ils divergent à la première correction — et une divergence dans ce
 * texte-là n'est pas une coquille, c'est une information légale fausse.
 *
 * ⚠️ POUR YACINE — tout ce qui vaut `TO_FILL` ci-dessous doit être renseigné
 * AVANT la mise en vente. Les pages ne mentent pas en attendant : chaque valeur
 * manquante s'affiche comme un marqueur visible, et un bandeau en tête de page
 * annonce que le document est incomplet. C'est volontaire — une page légale
 * silencieusement fausse est pire qu'une page visiblement provisoire.
 */

/**
 * Sentinelle des champs non renseignés. Une chaîne plutôt qu'`undefined` :
 * TypeScript garde ainsi le type `string` partout et les pages n'ont pas à
 * gérer d'absence, seul le rendu change.
 */
export const TO_FILL = '__TO_FILL__';

/** Vrai si la valeur n'a pas encore été renseignée par l'éditeur. */
export const isMissing = (value: string): boolean => value === TO_FILL;

/**
 * Nom commercial du produit.
 *
 * ⚠️ Le produit s'appelle « AuditFlow » sur la page d'accueil et dans le
 * pied des emails, mais « SEOProspect » dans les métadonnées du layout racine
 * et sur les pages publiques. Les documents légaux ne peuvent pas hésiter :
 * ils utilisent cette constante, et elle seule. L'unification du reste du
 * produit est un chantier distinct, purement mécanique.
 */
export const BRAND = 'AuditFlow';

export interface LegalEntity {
  /** Dénomination sociale — celle du Kbis, pas le nom commercial. */
  companyName: string;
  /** Forme juridique : SASU, EURL, entreprise individuelle… */
  legalForm: string;
  /** Capital social, le cas échéant (les EI n'en ont pas). */
  shareCapital: string;
  /** Numéro SIRET (14 chiffres). */
  siret: string;
  /** Numéro de TVA intracommunautaire. */
  vatNumber: string;
  /** RCS : ville + numéro. */
  rcs: string;
  /** Adresse du siège social, sur une ligne. */
  address: string;
  /** Représentant légal — directeur de la publication au sens de la LCEN. */
  publicationDirector: string;
  /** Email de contact général. */
  contactEmail: string;
  /** Email dédié aux demandes RGPD (peut être le même que contactEmail). */
  privacyEmail: string;
  /** Nom de l'hébergeur — mention obligatoire (LCEN art. 6 III). */
  hostName: string;
  /** Adresse de l'hébergeur. */
  hostAddress: string;
  /** Téléphone de l'hébergeur — également exigé par la LCEN. */
  hostPhone: string;
}

export const LEGAL_ENTITY: LegalEntity = {
  companyName: TO_FILL,
  legalForm: TO_FILL,
  shareCapital: TO_FILL,
  siret: TO_FILL,
  vatNumber: TO_FILL,
  rcs: TO_FILL,
  address: TO_FILL,
  publicationDirector: TO_FILL,
  contactEmail: 'support@seoprospect.io',
  privacyEmail: 'privacy@seoprospect.io',
  hostName: TO_FILL,
  hostAddress: TO_FILL,
  hostPhone: TO_FILL,
};

/**
 * Date de dernière révision des documents légaux, au format ISO.
 *
 * ⚠️ À avancer à chaque modification de fond des CGV ou de la politique de
 * confidentialité — et, pour les CGV, à notifier aux abonnés en cours (une
 * modification unilatérale non portée à leur connaissance ne leur est pas
 * opposable).
 */
export const LEGAL_LAST_UPDATED = '2026-09-20';

/** Libellé français de `LEGAL_LAST_UPDATED`, calculé une fois. */
export const LEGAL_LAST_UPDATED_LABEL = new Date(LEGAL_LAST_UPDATED).toLocaleDateString('fr-FR', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});

/** Routes des trois documents — référencées par le footer et entre les pages. */
export const LEGAL_ROUTES = {
  legalNotice: '/mentions-legales',
  terms: '/cgv',
  privacy: '/confidentialite',
} as const;

/**
 * Champs encore vides, dans l'ordre de la structure. Alimente le bandeau
 * « document incomplet » — d'où le libellé lisible plutôt que la clé brute.
 */
const FIELD_LABELS: Record<keyof LegalEntity, string> = {
  companyName: 'dénomination sociale',
  legalForm: 'forme juridique',
  shareCapital: 'capital social',
  siret: 'SIRET',
  vatNumber: 'numéro de TVA',
  rcs: 'RCS',
  address: 'adresse du siège',
  publicationDirector: 'directeur de la publication',
  contactEmail: 'email de contact',
  privacyEmail: 'email RGPD',
  hostName: 'nom de l’hébergeur',
  hostAddress: 'adresse de l’hébergeur',
  hostPhone: 'téléphone de l’hébergeur',
};

export function missingLegalFields(entity: LegalEntity = LEGAL_ENTITY): string[] {
  return (Object.keys(FIELD_LABELS) as Array<keyof LegalEntity>)
    .filter((key) => isMissing(entity[key]))
    .map((key) => FIELD_LABELS[key]);
}
