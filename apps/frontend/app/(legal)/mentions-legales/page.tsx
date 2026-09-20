import type { Metadata } from 'next';
import Link from 'next/link';
import LegalPage, { LegalField, LegalSection, LegalValue } from '@/components/legal/LegalPage';
import { BRAND, LEGAL_ENTITY, LEGAL_ROUTES } from '@/lib/legal';

export const metadata: Metadata = {
  title: 'Mentions légales',
  description: `Éditeur, directeur de la publication et hébergeur du service ${BRAND}.`,
};

/**
 * Mentions légales — obligation de l'article 6 III de la LCEN.
 *
 * Contenu minimal exigé pour un éditeur professionnel : identité et forme
 * juridique, siège, capital, RCS, TVA, directeur de la publication, et
 * l'identité de l'hébergeur (nom, adresse, téléphone). Rien de plus n'est
 * nécessaire ici : la protection des données et les conditions de vente ont
 * chacune leur document.
 */
export default function MentionsLegalesPage() {
  return (
    <LegalPage
      title="Mentions légales"
      intro={`Informations relatives à l'éditeur du service ${BRAND}, publiées en application de l'article 6 III de la loi n° 2004-575 du 21 juin 2004 pour la confiance dans l'économie numérique.`}
    >
      <LegalSection id="editeur" heading="1. Éditeur du service">
        <dl className="space-y-2">
          <LegalField label="Dénomination sociale" value={LEGAL_ENTITY.companyName} />
          <LegalField label="Forme juridique" value={LEGAL_ENTITY.legalForm} />
          <LegalField label="Capital social" value={LEGAL_ENTITY.shareCapital} />
          <LegalField label="Siège social" value={LEGAL_ENTITY.address} />
          <LegalField label="SIRET" value={LEGAL_ENTITY.siret} />
          <LegalField label="RCS" value={LEGAL_ENTITY.rcs} />
          <LegalField label="TVA intracommunautaire" value={LEGAL_ENTITY.vatNumber} />
          <LegalField label="Contact" value={LEGAL_ENTITY.contactEmail} />
        </dl>
        <p>
          Le service est exploité sous le nom commercial <strong>{BRAND}</strong>.
        </p>
      </LegalSection>

      <LegalSection id="publication" heading="2. Directeur de la publication">
        <p>
          <LegalValue
            value={LEGAL_ENTITY.publicationDirector}
            label="Directeur de la publication"
          />
          , en qualité de représentant légal de l&apos;éditeur.
        </p>
      </LegalSection>

      <LegalSection id="hebergeur" heading="3. Hébergeur">
        <dl className="space-y-2">
          <LegalField label="Nom" value={LEGAL_ENTITY.hostName} />
          <LegalField label="Adresse" value={LEGAL_ENTITY.hostAddress} />
          <LegalField label="Téléphone" value={LEGAL_ENTITY.hostPhone} />
        </dl>
      </LegalSection>

      <LegalSection id="propriete" heading="4. Propriété intellectuelle">
        <p>
          L&apos;ensemble des éléments composant le service {BRAND} — code, interface, textes,
          identité visuelle, bases de données — est la propriété exclusive de l&apos;éditeur ou
          fait l&apos;objet d&apos;une licence à son bénéfice. Toute reproduction, représentation
          ou adaptation, totale ou partielle, sans autorisation écrite préalable, est interdite.
        </p>
        <p>
          Les contenus produits par l&apos;utilisateur au moyen du service — notamment les données
          de ses prospects et les messages qu&apos;il rédige ou fait générer — demeurent sa
          propriété. Les conditions de leur traitement sont détaillées dans les{' '}
          <Link href={LEGAL_ROUTES.terms}>conditions générales de vente</Link> et la{' '}
          <Link href={LEGAL_ROUTES.privacy}>politique de confidentialité</Link>.
        </p>
      </LegalSection>

      <LegalSection id="signalement" heading="5. Signalement d'un contenu">
        <p>
          {BRAND} permet à ses utilisateurs d&apos;envoyer des messages de prospection. Si vous
          avez reçu un message que vous estimez abusif, adressez un signalement à{' '}
          <a href={`mailto:${LEGAL_ENTITY.contactEmail}`}>{LEGAL_ENTITY.contactEmail}</a> en
          joignant l&apos;email concerné.
        </p>
        <p>
          Pour ne plus recevoir de messages d&apos;un expéditeur donné, le moyen le plus direct
          reste le lien de désinscription figurant en pied de chacun de ses emails : il prend
          effet immédiatement et annule les relances déjà programmées, sans démarche de votre
          part auprès de l&apos;éditeur.
        </p>
      </LegalSection>
    </LegalPage>
  );
}
