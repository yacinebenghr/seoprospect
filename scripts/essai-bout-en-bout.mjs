/**
 * Essai du workflow cœur de bout en bout, contre un backend qui tourne.
 *
 * Répond à la seule question qu'aucun test automatisé ne peut trancher :
 * **est-ce que l'audit et les emails générés valent 79 à 199 € par mois ?**
 * Le script exerce le vrai parcours (inscription → lead → audit IA → message)
 * via l'API HTTP réelle, puis affiche la sortie brute de Claude pour que tu la
 * juges en tant qu'acheteur, pas en tant que développeur.
 *
 * Il n'envoie AUCUN email : il s'arrête à la génération. Rien ne part chez un
 * prospect réel.
 *
 * Prérequis :
 *   1. Postgres + migrations à jour   → docker compose -f infra/docker-compose.yml up -d
 *                                       puis  pnpm migrate
 *   2. Le backend qui tourne          → pnpm --filter @seoprospect/backend start
 *   3. Dans le .env de la racine : CLAUDE_API_KEY valide.
 *      (PAGESPEED_API_KEY est optionnelle — sans elle l'audit se fait sans les
 *      métriques de performance, ce qui appauvrit le résultat mais ne le
 *      bloque pas.)
 *
 * Usage (Node 18+, aucune dépendance) :
 *   node scripts/essai-bout-en-bout.mjs
 *   node scripts/essai-bout-en-bout.mjs https://www.le-site-d-un-vrai-prospect.fr
 *
 * Choisis de préférence le site d'une PME que tu connais : c'est le seul moyen
 * de savoir si l'audit dit quelque chose d'utile ou s'il paraphrase PageSpeed.
 */

const API = process.env.API_URL ?? 'http://localhost:4000';
const WEBSITE = process.argv[2] ?? 'https://www.exemple-pme.fr';
const TIMEOUT_MS = 4 * 60 * 1000;

const c = {
  gris: (s) => `\x1b[90m${s}\x1b[0m`,
  gras: (s) => `\x1b[1m${s}\x1b[0m`,
  vert: (s) => `\x1b[32m${s}\x1b[0m`,
  rouge: (s) => `\x1b[31m${s}\x1b[0m`,
  jaune: (s) => `\x1b[33m${s}\x1b[0m`,
};

let token = null;

async function api(method, chemin, corps) {
  const res = await fetch(`${API}${chemin}`, {
    method,
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: corps ? JSON.stringify(corps) : undefined,
  });
  const texte = await res.text();
  let json = null;
  try {
    json = texte ? JSON.parse(texte) : null;
  } catch {
    /* réponse non JSON — conservée telle quelle dans `texte` */
  }
  if (!res.ok) {
    const msg = json?.message ?? texte ?? res.statusText;
    throw new Error(`${method} ${chemin} → HTTP ${res.status} : ${Array.isArray(msg) ? msg.join(', ') : msg}`);
  }
  return json;
}

/** Attend qu'une ressource quitte l'état d'attente. Le worker tourne toutes les 30 s. */
async function attendre(libelle, recuperer, estFini) {
  const debut = Date.now();
  process.stdout.write(c.gris(`   ${libelle}`));
  for (;;) {
    const valeur = await recuperer();
    if (estFini(valeur)) {
      process.stdout.write('\n');
      return valeur;
    }
    if (Date.now() - debut > TIMEOUT_MS) {
      process.stdout.write('\n');
      throw new Error(
        `${libelle} : toujours en attente après ${TIMEOUT_MS / 1000} s. ` +
          `Le worker de la file tourne-t-il ? (cron toutes les 30 s dans workflows.scheduler.ts)`,
      );
    }
    process.stdout.write(c.gris('.'));
    await new Promise((r) => setTimeout(r, 5000));
  }
}

function titre(s) {
  console.log(`\n${c.gras(`━━ ${s} ` + '━'.repeat(Math.max(0, 66 - s.length)))}`);
}

function bloc(libelle, contenu) {
  if (!contenu) return;
  console.log(`\n${c.gras(libelle)}`);
  console.log(String(contenu).split('\n').map((l) => '  ' + l).join('\n'));
}

(async () => {
  console.log(c.gras(`\nEssai du workflow cœur — ${WEBSITE}`));
  console.log(c.gris(`API : ${API}\n`));

  // ── 0. Le backend répond-il ? ───────────────────────────────────────────
  try {
    await fetch(API, { signal: AbortSignal.timeout(5000) });
  } catch {
    console.error(c.rouge(`❌ Aucun backend sur ${API}.`));
    console.error(c.gris('   Démarre-le : pnpm --filter @seoprospect/backend start'));
    process.exit(1);
  }

  // ── 1. Compte jetable ───────────────────────────────────────────────────
  titre('1. Inscription');
  const email = `essai+${Date.now()}@exemple.fr`;
  await api('POST', '/auth/signup', { email, password: 'MotDePasse123', fullName: 'Essai Produit' });
  const login = await api('POST', '/auth/login', { email, password: 'MotDePasse123' });
  token = login.accessToken;
  console.log(c.vert(`   ✓ compte créé : ${email}`));

  // ── 2. Lead ─────────────────────────────────────────────────────────────
  titre('2. Création du lead');
  const lead = await api('POST', '/leads', {
    companyName: 'Prospect Essai',
    website: WEBSITE,
    niche: 'PME locale',
    city: 'Lyon',
    contactEmail: 'contact@exemple.fr',
  });
  console.log(c.vert(`   ✓ lead ${lead.id}`));

  // ── 3. Audit SEO ────────────────────────────────────────────────────────
  titre('3. Audit SEO par IA');
  await api('POST', '/audits/run', { leadId: lead.id });
  const audit = await attendre(
    'analyse en cours (30–90 s)',
    async () => (await api('GET', `/audits?leadId=${lead.id}`))?.[0],
    (a) => a && a.status !== 'PENDING' && a.status !== 'IN_PROGRESS',
  );

  if (audit.status === 'FAILED') {
    console.error(c.rouge(`   ✗ audit échoué : ${audit.lastError ?? 'raison inconnue'}`));
    console.error(c.gris('   (clé Claude invalide ? site injoignable ? quota atteint ?)'));
    process.exit(1);
  }

  console.log(c.vert(`   ✓ audit terminé — score SEO : ${audit.seoScore}/100`));
  bloc('Résumé exécutif', audit.summary);
  bloc('Angle de vente (inséré dans l\'email)', audit.salesAngle);

  console.log(`\n${c.gras(`Problèmes détectés (${audit.issues?.length ?? 0})`)}`);
  for (const p of audit.issues ?? []) {
    console.log(`\n  [${p.severity}] ${c.gras(p.title)} ${c.gris(`(${p.category})`)}`);
    console.log(`    ${p.description}`);
    console.log(c.gris(`    → ${p.recommendation}`));
  }

  console.log(`\n${c.gras(`Gains rapides (${audit.quickWins?.length ?? 0})`)}`);
  for (const g of audit.quickWins ?? []) {
    console.log(`  • ${c.gras(g.title)} ${c.gris(`(impact ${g.impact} / effort ${g.effort})`)}`);
    console.log(`    ${g.description}`);
  }

  // ── 4. Séquence d'emails ────────────────────────────────────────────────
  titre('4. Génération de la séquence de prospection');
  await api('POST', '/messages/generate', { leadId: lead.id, auditId: audit.id, tone: 'PROFESSIONAL' });
  const message = await attendre(
    'rédaction en cours (30–90 s)',
    async () => (await api('GET', `/messages?leadId=${lead.id}`))?.[0],
    (m) => m && m.status !== 'PENDING',
  );

  if (message.status === 'FAILED') {
    console.error(c.rouge(`   ✗ génération échouée : ${message.lastError ?? 'raison inconnue'}`));
    process.exit(1);
  }

  console.log(c.vert('   ✓ séquence générée'));
  bloc('Objet', message.subject);
  bloc('1. Email initial', message.firstMessage);
  bloc('2. Relance J+3', message.followUp1);
  bloc('3. Relance J+7', message.followUp2);
  bloc('4. Relance finale J+14', message.finalFollowUp);

  // ── Conclusion ──────────────────────────────────────────────────────────
  titre('À toi de juger');
  console.log(`  ${c.jaune('1.')} Cet audit dit-il quelque chose qu'un freelance SEO ne verrait pas seul
     en ouvrant PageSpeed Insights gratuitement ?
  ${c.jaune('2.')} Enverrais-tu cet email sous ton propre nom, à un vrai prospect ?

  Si les deux réponses sont oui, le produit a de la valeur et il reste à le
  rendre vendable (désinscription, mentions légales, vérification d'email).
  Si l'une est non, c'est là qu'il faut creuser avant tout le reste.`);

  console.log(c.gris(`\n(aucun email n'a été envoyé — le script s'arrête à la génération)\n`));
})().catch((e) => {
  console.error(c.rouge(`\n❌ ${e.message}\n`));
  process.exit(1);
});
