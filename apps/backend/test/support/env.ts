/**
 * Neutralisation des services externes, exécutée **avant** le chargement du
 * moindre module applicatif (`setupFiles` de jest-e2e.json).
 *
 * ## Le risque qu'on écarte ici
 *
 * `AppModule` charge le `.env` de la racine du dépôt — celui du développeur,
 * avec ses vraies clés. Un test de bout en bout qui monte l'application
 * complète pourrait donc, sans rien faire de particulier, **envoyer de vrais
 * emails de prospection**, appeler l'API Claude aux frais du projet, ou
 * toucher Stripe. Un jeu de tests qui a des effets sur le monde extérieur est
 * un jeu de tests qu'on finit par ne plus oser lancer.
 *
 * `dotenv` ne remplace jamais une variable déjà présente dans `process.env`
 * (une chaîne vide compte comme présente). Les vider ici suffit donc à ce que
 * le `.env` ne puisse plus les réintroduire.
 *
 * Chaque intégration dégrade proprement quand sa clé manque : le mailer
 * simule et journalise, le client n8n ne part pas, Stripe n'est pas appelé.
 * C'est déjà le comportement du mode développement — les tests exercent donc
 * un chemin réel du produit, pas une branche inventée pour eux.
 */

/** Clés dont la présence rendrait les tests capables d'agir sur l'extérieur. */
const CLES_A_NEUTRALISER = [
  'CLAUDE_API_KEY',
  'SENDGRID_API_KEY',
  'SENDGRID_FROM_EMAIL',
  'SENDGRID_WEBHOOK_PUBLIC_KEY',
  'MAILGUN_WEBHOOK_SIGNING_KEY',
  'STRIPE_SECRET_KEY',
  'STRIPE_WEBHOOK_SECRET',
  'PAGESPEED_API_KEY',
  'GOOGLE_PLACES_API_KEY',
  'N8N_WEBHOOK_SECRET',
  'N8N_PASSWORD',
  'SUPABASE_SERVICE_ROLE_KEY',
] as const;

for (const cle of CLES_A_NEUTRALISER) {
  process.env[cle] = '';
}

// n8n : une URL injoignable plutôt qu'une chaîne vide, pour que le client parte
// en erreur réseau franche si jamais quelque chose tentait un appel, au lieu de
// construire une URL relative au comportement imprévisible.
process.env['N8N_BASE_URL'] = 'http://127.0.0.1:1';

// Valeurs déterministes pour tout ce que les tests observent.
process.env['NODE_ENV'] = 'test';
process.env['JWT_SECRET'] = 'secret-de-test-sans-valeur';
process.env['JWT_EXPIRES_IN'] = '1h';
process.env['FRONTEND_URL'] = 'https://app.test.local';
process.env['ADMIN_EMAILS'] = 'admin@test.local';
