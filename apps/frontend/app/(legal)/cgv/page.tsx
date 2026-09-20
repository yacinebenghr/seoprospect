import type { Metadata } from 'next';
import Link from 'next/link';
import LegalPage, { LegalSection, LegalValue } from '@/components/legal/LegalPage';
import { BRAND, LEGAL_ENTITY, LEGAL_ROUTES } from '@/lib/legal';

export const metadata: Metadata = {
  title: 'Conditions générales de vente',
  description: `Conditions d'abonnement, de facturation et d'utilisation du service ${BRAND}.`,
};

/**
 * Conditions générales de vente et d'utilisation.
 *
 * Écrites d'après ce que le produit fait réellement, et non d'après un modèle :
 *   - plans et quotas journaliers → `PLAN_QUOTAS` (billing.service.ts) ;
 *   - paiement délégué à Stripe, aucune donnée bancaire chez l'éditeur ;
 *   - résiliation effective en fin de période payée → `cancel_at_period_end` ;
 *   - désinscription des prospects → `ProspectMailerService` + V30.
 *
 * ⚠️ Toute évolution de ces comportements doit être répercutée ici. Un
 * engagement contractuel que le code ne tient pas est un risque bien réel,
 * et il se crée silencieusement au premier refactoring du billing.
 */
export default function CgvPage() {
  return (
    <LegalPage
      title="Conditions générales de vente et d'utilisation"
      intro={`Les présentes conditions régissent l'accès au service ${BRAND} et les abonnements souscrits auprès de son éditeur. Elles sont acceptées lors de la création du compte.`}
    >
      <LegalSection id="objet" heading="1. Objet et acceptation">
        <p>
          {BRAND} est un service en ligne (SaaS) de prospection commerciale destiné aux
          professionnels du référencement : il permet d&apos;enregistrer des prospects,
          d&apos;obtenir un audit SEO automatisé de leur site, de générer des messages de
          prospection personnalisés, de les envoyer et d&apos;en assurer le suivi.
        </p>
        <p>
          La création d&apos;un compte vaut acceptation sans réserve des présentes conditions
          et de la <Link href={LEGAL_ROUTES.privacy}>politique de confidentialité</Link>.
        </p>
      </LegalSection>

      <LegalSection id="client" heading="2. Qualité du client">
        <p>
          Le service s&apos;adresse exclusivement à des professionnels agissant dans le cadre de
          leur activité — freelances, agences, sociétés. Le client déclare disposer de la
          capacité juridique nécessaire pour souscrire.
        </p>
        <p>
          En conséquence, le droit de rétractation de quatorze jours prévu par le code de la
          consommation ne s&apos;applique pas, sauf dans le cas particulier de l&apos;article
          L. 221-3 de ce code (professionnel employant cinq salariés ou moins et souscrivant
          hors du champ de son activité principale), où le client peut l&apos;exercer en
          écrivant à{' '}
          <a href={`mailto:${LEGAL_ENTITY.contactEmail}`}>{LEGAL_ENTITY.contactEmail}</a>.
        </p>
      </LegalSection>

      <LegalSection id="offres" heading="3. Offres, quotas et tarifs">
        <p>
          Le service est proposé en plusieurs formules, dont une formule gratuite. Chaque
          formule ouvre droit à un volume <strong>journalier</strong> d&apos;audits et
          d&apos;envois d&apos;emails, remis à zéro chaque jour. Le détail des formules en
          vigueur et leurs tarifs figurent sur la{' '}
          <Link href="/#pricing">page Tarifs</Link>, qui fait foi.
        </p>
        <p>
          Les tarifs sont indiqués en euros. L&apos;éditeur se réserve le droit de les modifier ;
          toute modification est sans effet sur les périodes déjà réglées et est portée à la
          connaissance du client avant renouvellement.
        </p>
        <p>
          Le dépassement d&apos;un quota journalier n&apos;entraîne aucune facturation
          supplémentaire : l&apos;action est simplement refusée jusqu&apos;à la remise à zéro
          suivante, ou jusqu&apos;au passage à une formule supérieure.
        </p>
      </LegalSection>

      <LegalSection id="paiement" heading="4. Souscription et paiement">
        <p>
          Les abonnements payants sont souscrits et réglés par carte bancaire via{' '}
          <strong>Stripe</strong>, prestataire de paiement. Le paiement s&apos;effectue
          intégralement sur les pages sécurisées de Stripe :{' '}
          <strong>
            l&apos;éditeur n&apos;a accès à aucune donnée de carte bancaire et n&apos;en conserve
            aucune
          </strong>
          .
        </p>
        <p>
          L&apos;abonnement est mensuel et se renouvelle automatiquement à chaque échéance,
          jusqu&apos;à résiliation. Les factures sont mises à disposition par Stripe et
          accessibles depuis l&apos;espace de facturation du compte.
        </p>
        <p>
          En cas d&apos;échec de paiement, l&apos;accès aux fonctions payantes peut être suspendu
          après une période de régularisation. Le compte et les données du client sont conservés
          pendant cette suspension.
        </p>
      </LegalSection>

      <LegalSection id="resiliation" heading="5. Résiliation">
        <p>
          Le client peut résilier à tout moment depuis son espace de facturation, sans préavis ni
          frais. <strong>La résiliation prend effet au terme de la période déjà réglée</strong> :
          le service reste pleinement accessible jusqu&apos;à cette date, et aucun prélèvement
          ultérieur n&apos;est effectué. Les périodes entamées ne font pas l&apos;objet d&apos;un
          remboursement au prorata.
        </p>
        <p>
          Au terme de l&apos;abonnement, le compte bascule sur la formule gratuite et ses quotas.
          Les données du client restent accessibles ; leur suppression obéit aux règles exposées
          dans la <Link href={LEGAL_ROUTES.privacy}>politique de confidentialité</Link>.
        </p>
        <p>
          L&apos;éditeur peut suspendre ou résilier un compte, après mise en demeure restée sans
          effet sauf urgence ou manquement grave, en cas de violation des présentes conditions,
          notamment de l&apos;article 6.
        </p>
      </LegalSection>

      <LegalSection id="usage" heading="6. Obligations du client dans l'usage de la prospection">
        <p>
          C&apos;est l&apos;article le plus important de ce contrat. {BRAND} fournit un outil
          d&apos;envoi ; <strong>le client demeure seul responsable des messages envoyés</strong>,
          de leur contenu et de la constitution de ses listes de prospects. Il s&apos;engage en
          particulier à :
        </p>
        <ul className="list-disc pl-5 space-y-1.5">
          <li>
            ne prospecter que des personnes dont la sollicitation est licite, et à disposer
            d&apos;une base légale pour le traitement de leurs données ;
          </li>
          <li>
            n&apos;envoyer que des messages en rapport avec l&apos;activité professionnelle du
            destinataire, présentant clairement l&apos;identité de l&apos;expéditeur ;
          </li>
          <li>
            respecter toute demande de désinscription et ne pas chercher à la contourner, par
            exemple en réinscrivant une adresse désinscrite sous un autre libellé ;
          </li>
          <li>
            ne pas utiliser le service pour diffuser des contenus illicites, trompeurs,
            diffamatoires ou portant atteinte aux droits de tiers ;
          </li>
          <li>
            ne pas importer de listes achetées, louées ou collectées par extraction automatisée
            lorsque leur origine ne permet pas une sollicitation licite.
          </li>
        </ul>
        <p>
          Chaque email envoyé depuis {BRAND} comporte un lien de désinscription en un clic et les
          en-têtes techniques correspondants. Une désinscription bloque définitivement tout envoi
          ultérieur du client vers cette adresse et annule les relances programmées.{' '}
          <strong>Ce blocage ne peut être levé ni par le client ni par l&apos;éditeur.</strong>
        </p>
        <p>
          Le client garantit l&apos;éditeur contre toute réclamation d&apos;un tiers ou de toute
          autorité qui trouverait son origine dans les messages qu&apos;il a envoyés.
        </p>
      </LegalSection>

      <LegalSection id="disponibilite" heading="7. Disponibilité et évolutions">
        <p>
          L&apos;éditeur est tenu d&apos;une obligation de moyens quant à la disponibilité du
          service. Il peut l&apos;interrompre pour maintenance, en cherchant à en limiter la
          durée et, lorsque c&apos;est possible, à en informer les clients au préalable.
        </p>
        <p>
          Le service dépend de prestataires tiers (hébergement, moteur d&apos;intelligence
          artificielle, routage des emails, analyse de performance web). Une indisponibilité de
          l&apos;un d&apos;eux peut affecter tout ou partie des fonctionnalités sans que la
          responsabilité de l&apos;éditeur puisse être engagée de ce seul fait.
        </p>
        <p>
          Le service évolue : des fonctionnalités peuvent être ajoutées, modifiées ou retirées.
          La suppression d&apos;une fonctionnalité substantielle d&apos;une formule payante est
          annoncée avant sa prise d&apos;effet et ouvre droit à résiliation sans frais.
        </p>
      </LegalSection>

      <LegalSection id="ia" heading="8. Résultats produits par l'intelligence artificielle">
        <p>
          Les audits SEO et les messages de prospection sont produits automatiquement à partir de
          modèles de langage et d&apos;analyses techniques. Ils constituent une aide à la
          décision : <strong>ils peuvent comporter des inexactitudes</strong> et ne sauraient
          être assimilés à un conseil professionnel personnalisé.
        </p>
        <p>
          Il appartient au client de relire et, le cas échéant, de corriger tout message avant
          envoi, ainsi que de vérifier les constats d&apos;un audit avant de s&apos;en prévaloir
          auprès d&apos;un tiers. L&apos;éditeur ne garantit aucun résultat commercial.
        </p>
      </LegalSection>

      <LegalSection id="responsabilite" heading="9. Responsabilité">
        <p>
          La responsabilité de l&apos;éditeur, toutes causes confondues, est limitée aux sommes
          effectivement versées par le client au titre des douze mois précédant le fait
          générateur. Sont exclus les dommages indirects, notamment la perte de chiffre
          d&apos;affaires, de clientèle, de données ou d&apos;image.
        </p>
        <p>
          Ces limitations ne s&apos;appliquent pas en cas de faute lourde ou dolosive, ni dans les
          cas où la loi les écarte.
        </p>
        <p>
          L&apos;éditeur n&apos;est pas responsable de la délivrabilité des emails, qui dépend de
          la configuration du domaine d&apos;envoi du client (SPF, DKIM, DMARC), de sa réputation
          d&apos;expéditeur et des politiques des fournisseurs de messagerie destinataires.
        </p>
      </LegalSection>

      <LegalSection id="donnees" heading="10. Données personnelles">
        <p>
          Le traitement des données personnelles — celles du client comme celles de ses prospects
          — est décrit dans la{' '}
          <Link href={LEGAL_ROUTES.privacy}>politique de confidentialité</Link>, qui fait partie
          intégrante des présentes conditions. Elle précise notamment le rôle de chacun : le
          client est responsable de traitement pour les données de ses prospects,
          l&apos;éditeur agit en sous-traitant.
        </p>
      </LegalSection>

      <LegalSection id="modification" heading="11. Modification des conditions">
        <p>
          L&apos;éditeur peut modifier les présentes conditions. Les clients titulaires d&apos;un
          abonnement en cours en sont informés avant l&apos;entrée en vigueur de la nouvelle
          version ; à défaut d&apos;acceptation, ils peuvent résilier sans frais avant cette date.
        </p>
      </LegalSection>

      <LegalSection id="droit" heading="12. Droit applicable et litiges">
        <p>
          Les présentes conditions sont régies par le droit français. En cas de différend, les
          parties rechercheront une solution amiable avant toute action contentieuse ; à défaut
          d&apos;accord, compétence est attribuée aux tribunaux du ressort du siège de
          l&apos;éditeur, sous réserve des règles d&apos;ordre public applicables.
        </p>
        <p>
          Éditeur :{' '}
          <LegalValue value={LEGAL_ENTITY.companyName} label="Dénomination sociale" /> —{' '}
          <LegalValue value={LEGAL_ENTITY.address} label="Siège social" />. Coordonnées complètes
          sur la page <Link href={LEGAL_ROUTES.legalNotice}>Mentions légales</Link>.
        </p>
      </LegalSection>
    </LegalPage>
  );
}
