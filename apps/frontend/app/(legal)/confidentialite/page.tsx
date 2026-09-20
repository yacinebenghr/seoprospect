import type { Metadata } from 'next';
import Link from 'next/link';
import LegalPage, { LegalSection, LegalValue } from '@/components/legal/LegalPage';
import { BRAND, LEGAL_ENTITY, LEGAL_ROUTES } from '@/lib/legal';

export const metadata: Metadata = {
  title: 'Politique de confidentialité',
  description: `Traitement des données personnelles dans le service ${BRAND} : données collectées, destinataires, durées de conservation et exercice des droits.`,
};

/**
 * Politique de confidentialité.
 *
 * Écrite d'après les données que le produit manipule réellement (entités
 * `User`, `Lead`, `Audit`, `Message`, `OutreachEmail`, `OutreachRecipient`,
 * `InboundEmail`) et les tiers qu'il appelle réellement (Anthropic, Stripe,
 * SendGrid, Google PageSpeed, Google Places) — pas d'après un modèle générique.
 *
 * La distinction qui structure tout le document, et qu'un modèle générique
 * manquerait : {BRAND} porte DEUX casquettes. Responsable de traitement pour
 * les données de ses propres clients ; sous-traitant pour les données des
 * prospects que ces clients y déposent. Les droits ne s'exercent pas au même
 * endroit selon le cas, et c'est précisément ce qu'une personne démarchée a
 * besoin de comprendre en arrivant ici depuis un email.
 *
 * ⚠️ La section « Ce qui est transmis à l'IA » est vérifiable ligne à ligne
 * dans `direct-processor.service.ts` (construction des prompts). Si le prompt
 * change, ce paragraphe change.
 */
export default function ConfidentialitePage() {
  return (
    <LegalPage
      title="Politique de confidentialité"
      intro={`Comment ${BRAND} traite les données personnelles — celles de ses clients, et celles des prospects que ses clients y enregistrent.`}
    >
      <LegalSection id="roles" heading="1. Deux rôles distincts, selon la personne concernée">
        <p>
          Cette distinction commande tout le reste du document, et détermine à qui vous devez
          vous adresser pour exercer vos droits.
        </p>
        <div className="rounded-xl border bg-white px-4 py-3">
          <p className="font-medium text-gray-900 text-sm">
            Vous êtes client de {BRAND} (vous avez un compte)
          </p>
          <p className="mt-1">
            L&apos;éditeur est <strong>responsable de traitement</strong> de vos données de
            compte, de facturation et d&apos;usage. Les sections 2, 4, 5 et 7 vous concernent.
          </p>
        </div>
        <div className="rounded-xl border bg-white px-4 py-3">
          <p className="font-medium text-gray-900 text-sm">
            Vous avez reçu un email envoyé depuis {BRAND}
          </p>
          <p className="mt-1">
            Vos données ont été enregistrées par un client de l&apos;éditeur, qui en est le{' '}
            <strong>responsable de traitement</strong>. L&apos;éditeur n&apos;intervient
            qu&apos;en <strong>sous-traitant</strong>, sur instruction de ce client : il ne
            constitue aucune liste de prospection, n&apos;en vend ni n&apos;en loue aucune, et
            n&apos;utilise pas ces données pour son propre compte. La section 3 vous concerne.
          </p>
        </div>
      </LegalSection>

      <LegalSection id="client" heading="2. Données des clients">
        <p>
          <strong>Compte :</strong> adresse email, nom complet, mot de passe (conservé sous forme
          de condensat, jamais en clair), formule souscrite et quotas associés, date de création.
        </p>
        <p>
          <strong>Facturation :</strong> identifiants de client et d&apos;abonnement Stripe.{' '}
          <strong>Aucune donnée de carte bancaire ne transite par nos serveurs</strong> ni
          n&apos;y est stockée : le paiement s&apos;effectue intégralement chez Stripe.
        </p>
        <p>
          <strong>Configuration d&apos;envoi :</strong> si le client choisit d&apos;envoyer depuis
          son propre serveur SMTP, les paramètres de connexion correspondants (serveur, port,
          identifiant, mot de passe, adresse d&apos;expédition) sont conservés pour permettre
          l&apos;envoi. Ils ne sont utilisés à aucune autre fin.
        </p>
        <p>
          <strong>Usage :</strong> journaux techniques d&apos;activité nécessaires au
          fonctionnement, à la sécurité et au respect des quotas.
        </p>
        <p>
          Bases légales : l&apos;exécution du contrat (compte, envois, facturation) et
          l&apos;intérêt légitime de l&apos;éditeur (sécurité, prévention des abus).
        </p>
      </LegalSection>

      <LegalSection id="prospects" heading="3. Données des prospects, et comment les faire cesser">
        <p>
          Un client peut enregistrer, pour chaque prospect : nom de l&apos;entreprise, site web,
          secteur, ville et pays, nom du contact, adresse email, téléphone, profil LinkedIn,
          notes libres. S&apos;y ajoutent les audits du site, les messages rédigés, l&apos;état
          des envois et des relances, les réponses reçues, et l&apos;avancement dans le pipeline
          commercial.
        </p>
        <p className="font-medium text-gray-900">Pour ne plus être sollicité</p>
        <p>
          Le moyen le plus rapide et le plus sûr est le{' '}
          <strong>lien de désinscription en pied de chaque email</strong>. Il agit
          immédiatement : plus aucun message de cet expéditeur ne pourra partir vers votre
          adresse, et les relances déjà programmées sont annulées. Ce blocage est définitif — ni
          l&apos;expéditeur ni l&apos;éditeur ne peuvent le lever. Votre client de messagerie
          peut aussi proposer un bouton « Se désinscrire » natif, qui produit le même effet.
        </p>
        <p>
          La désinscription vaut pour le couple expéditeur–destinataire : si deux clients
          distincts de {BRAND} vous ont écrit, il faut se désinscrire de chacun. Cette limite est
          délibérée — une désinscription globale supposerait de recouper les listes de clients
          qui n&apos;ont aucune raison de partager leurs données.
        </p>
        <p className="font-medium text-gray-900">Pour exercer vos autres droits</p>
        <p>
          L&apos;accès, la rectification, l&apos;effacement ou l&apos;opposition s&apos;exercent
          auprès du <strong>client qui vous a contacté</strong>, dont l&apos;identité figure dans
          l&apos;email reçu : c&apos;est lui le responsable de traitement. Si vous ne parvenez
          pas à l&apos;identifier ou à le joindre, écrivez à{' '}
          <a href={`mailto:${LEGAL_ENTITY.privacyEmail}`}>{LEGAL_ENTITY.privacyEmail}</a> : nous
          transmettrons votre demande et vous indiquerons à qui elle a été adressée.
        </p>
      </LegalSection>

      <LegalSection id="ia" heading="4. Ce qui est transmis à l'intelligence artificielle">
        <p>
          Les audits et les messages sont produits par le modèle <strong>Claude</strong>{' '}
          d&apos;Anthropic. Le détail de ce qui lui est transmis mérite d&apos;être précisé, car
          il est plus restreint qu&apos;on ne le suppose généralement :
        </p>
        <ul className="list-disc pl-5 space-y-1.5">
          <li>
            <strong>pour un audit :</strong> l&apos;adresse du site analysé et des éléments
            publics extraits de sa page d&apos;accueil (titres, métadonnées, structure), ainsi
            que ses indicateurs de performance ;
          </li>
          <li>
            <strong>pour un message :</strong> le nom de l&apos;entreprise, son site, son
            secteur, le prénom ou nom du contact lorsqu&apos;il est renseigné, et les constats de
            l&apos;audit.
          </li>
        </ul>
        <p>
          <strong>
            L&apos;adresse email, le téléphone et le profil LinkedIn du prospect ne sont jamais
            transmis au modèle
          </strong>{' '}
          : ils ne servent qu&apos;à l&apos;envoi. Les données transmises par l&apos;API
          d&apos;Anthropic ne sont pas utilisées pour entraîner ses modèles.
        </p>
      </LegalSection>

      <LegalSection id="sous-traitants" heading="5. Destinataires et sous-traitants">
        <p>
          Les données ne sont ni vendues, ni louées, ni cédées. Elles sont communiquées aux seuls
          prestataires nécessaires au fonctionnement du service :
        </p>
        <ul className="list-disc pl-5 space-y-1.5">
          <li>
            <strong>Anthropic</strong> (États-Unis) — génération des audits et des messages ;
          </li>
          <li>
            <strong>Stripe</strong> — paiement et facturation des abonnements ;
          </li>
          <li>
            <strong>SendGrid (Twilio)</strong> — acheminement des emails, lorsque le client
            n&apos;utilise pas son propre serveur SMTP ;
          </li>
          <li>
            <strong>Google</strong> — mesure de performance des pages (PageSpeed Insights) et,
            pour la recherche de prospects, l&apos;annuaire Places ;
          </li>
          <li>
            <LegalValue value={LEGAL_ENTITY.hostName} label="Hébergeur" /> — hébergement de
            l&apos;application et de la base de données.
          </li>
        </ul>
        <p>
          Certains de ces prestataires sont établis hors de l&apos;Union européenne. Les
          transferts correspondants reposent sur les clauses contractuelles types de la
          Commission européenne ou sur une décision d&apos;adéquation.
        </p>
      </LegalSection>

      <LegalSection id="conservation" heading="6. Durées de conservation">
        <ul className="list-disc pl-5 space-y-1.5">
          <li>
            <strong>Compte client :</strong> pendant toute la durée de la relation, puis trois
            ans après le dernier contact.
          </li>
          <li>
            <strong>Données de prospection :</strong> tant que le client les conserve dans son
            espace. Il peut supprimer un prospect à tout moment, ce qui efface ses audits,
            messages et envois associés.
          </li>
          <li>
            <strong>Registre des désinscriptions :</strong> conservé{' '}
            <strong>sans limitation de durée</strong>, et ce même si le prospect correspondant
            est supprimé. C&apos;est la seule façon de garantir qu&apos;une adresse désinscrite
            ne soit pas re-sollicitée après un nouvel import. Ce registre ne contient que
            l&apos;adresse email, l&apos;expéditeur concerné et la date.
          </li>
          <li>
            <strong>Pièces comptables :</strong> dix ans, conformément au code de commerce.
          </li>
          <li>
            <strong>Journaux techniques :</strong> douze mois au plus.
          </li>
        </ul>
      </LegalSection>

      <LegalSection id="droits" heading="7. Vos droits">
        <p>
          Vous disposez des droits d&apos;accès, de rectification, d&apos;effacement, de
          limitation, de portabilité et d&apos;opposition prévus par le RGPD, ainsi que du droit
          de définir des directives relatives au sort de vos données après votre décès.
        </p>
        <p>
          Pour les exercer en tant que client, écrivez à{' '}
          <a href={`mailto:${LEGAL_ENTITY.privacyEmail}`}>{LEGAL_ENTITY.privacyEmail}</a>. Une
          réponse vous sera apportée dans un délai d&apos;un mois. La suppression d&apos;un
          compte s&apos;effectue aujourd&apos;hui sur demande à cette adresse ; elle entraîne
          l&apos;effacement des prospects, audits et messages associés, à l&apos;exception du
          registre des désinscriptions et des pièces comptables mentionnés à la section 6.
        </p>
        <p>
          Si vous estimez que vos droits ne sont pas respectés, vous pouvez saisir la{' '}
          <a href="https://www.cnil.fr" target="_blank" rel="noopener noreferrer">
            CNIL
          </a>
          .
        </p>
      </LegalSection>

      <LegalSection id="securite" heading="8. Sécurité">
        <p>
          Les échanges sont chiffrés en transit (HTTPS). Les mots de passe sont stockés sous forme
          de condensats salés et ne peuvent pas être retrouvés. L&apos;accès aux données d&apos;un
          client est cloisonné : chaque requête est filtrée sur son compte, et aucune donnée
          n&apos;est partagée entre clients.
        </p>
        <p>
          En cas de violation de données susceptible d&apos;engendrer un risque élevé, les
          personnes concernées et la CNIL seraient informées dans les conditions prévues par le
          RGPD.
        </p>
      </LegalSection>

      <LegalSection id="cookies" heading="9. Cookies et traceurs">
        <p>
          {BRAND} n&apos;utilise ni cookie publicitaire, ni traceur de mesure d&apos;audience
          tiers. Seul le stockage strictement nécessaire au maintien de la session d&apos;un
          utilisateur connecté est employé ; il est exempté de consentement au titre de
          l&apos;article 82 de la loi Informatique et Libertés.
        </p>
        <p>
          Les pages publiques — rapports d&apos;audit partagés, désinscription, présent
          document — ne déposent aucun traceur.
        </p>
      </LegalSection>

      <LegalSection id="contact" heading="10. Contact">
        <p>
          Responsable du traitement :{' '}
          <LegalValue value={LEGAL_ENTITY.companyName} label="Dénomination sociale" />,{' '}
          <LegalValue value={LEGAL_ENTITY.address} label="Siège social" />. Coordonnées complètes
          sur la page <Link href={LEGAL_ROUTES.legalNotice}>Mentions légales</Link>.
        </p>
        <p>
          Questions relatives aux données personnelles :{' '}
          <a href={`mailto:${LEGAL_ENTITY.privacyEmail}`}>{LEGAL_ENTITY.privacyEmail}</a>.
        </p>
      </LegalSection>
    </LegalPage>
  );
}
