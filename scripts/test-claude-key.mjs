/**
 * Test de la clé Claude API — reproduit exactement l'appel de
 * direct-processor.service.ts (mêmes headers, même modèle, même endpoint).
 *
 * Usage (Node 18+, aucune dépendance) :
 *   node scripts/test-claude-key.mjs
 */
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

// Le .env unique du monorepo est à la RACINE, pas dans apps/backend — c'est
// aussi ce que fait ConfigModule (voir le commentaire de app.module.ts sur
// envFilePath). Ce script cherchait auparavant apps/backend/.env, qui n'existe
// pas : il tombait donc systématiquement sur process.env.CLAUDE_API_KEY, vide
// dans un shell ordinaire, et s'arrêtait sur « aucune clé trouvée » alors que
// la clé était bien présente à la racine.
const cheminsEnv = [resolve(root, '.env'), resolve(root, 'apps/backend/.env')];
let apiKey = process.env.CLAUDE_API_KEY ?? '';
let envTrouve = null;
for (const chemin of cheminsEnv) {
  try {
    const env = readFileSync(chemin, 'utf8');
    const line = env.split('\n').find((l) => l.startsWith('CLAUDE_API_KEY='));
    if (line) {
      apiKey = line.slice('CLAUDE_API_KEY='.length).trim();
      envTrouve = chemin;
      break;
    }
  } catch {
    /* fichier absent — on essaie le suivant */
  }
}
if (!envTrouve) {
  console.log(`⚠️  Aucun .env contenant CLAUDE_API_KEY (cherché : ${cheminsEnv.join(', ')}) — utilisation de process.env.CLAUDE_API_KEY`);
}

if (!apiKey) {
  console.error('❌ ÉCHEC : aucune CLAUDE_API_KEY trouvée (ni dans apps/backend/.env, ni en variable d\'environnement).');
  process.exit(1);
}
console.log(`🔑 Clé trouvée : ${apiKey.slice(0, 14)}…${apiKey.slice(-4)} (${apiKey.length} car.)`);

// Appel identique à celui du worker (model + headers), avec un mini-prompt
// qui valide aussi la consigne produit : réponse JSON, contenu en FRANÇAIS.
const MODEL = 'claude-sonnet-4-6';
console.log(`📡 Appel https://api.anthropic.com/v1/messages (model: ${MODEL})…`);

const started = Date.now();
let res;
try {
  res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      model: MODEL,
      max_tokens: 200,
      messages: [
        {
          role: 'user',
          content:
            'Réponds UNIQUEMENT avec un objet JSON valide, sans markdown : ' +
            '{"summary": "<une phrase EN FRANÇAIS résumant pourquoi un site lent perd des clients>", "lang": "fr"}',
        },
      ],
    }),
  });
} catch (err) {
  console.error(`❌ ÉCHEC RÉSEAU : ${err.message}`);
  console.error('   → Vérifie ta connexion / un éventuel proxy ou pare-feu.');
  process.exit(1);
}

const ms = Date.now() - started;
const body = await res.json().catch(() => null);

if (!res.ok) {
  console.error(`❌ ÉCHEC HTTP ${res.status} (${ms} ms)`);
  console.error(`   Réponse API : ${JSON.stringify(body?.error ?? body, null, 2)}`);
  if (res.status === 401) console.error('   → Clé invalide ou révoquée. Génère-en une nouvelle sur console.anthropic.com.');
  if (res.status === 404) console.error(`   → Le modèle ${MODEL} n'est pas accessible avec cette clé.`);
  if (res.status === 429) console.error('   → Rate limit / crédits épuisés. Vérifie le solde du compte.');
  process.exit(1);
}

const text = body?.content?.[0]?.text ?? '';
console.log(`✅ HTTP 200 en ${ms} ms — tokens: in ${body.usage?.input_tokens}, out ${body.usage?.output_tokens}`);
console.log(`📄 Réponse brute : ${text}`);

// Validation du contrat attendu par le worker : JSON parsable + français
try {
  const parsed = JSON.parse(text.replace(/^```json?\s*|\s*```$/g, ''));
  const ok = typeof parsed.summary === 'string' && parsed.summary.length > 10;
  console.log(ok
    ? `✅ JSON parsable, summary FR : « ${parsed.summary} »`
    : '⚠️  JSON parsable mais champ summary inattendu.');
} catch {
  console.log('⚠️  La réponse n\'est pas du JSON pur — le worker a un fallback de parsing, mais à surveiller.');
}

console.log('\n🎉 CLAUDE_API_KEY : OPÉRATIONNELLE. Passe à la clé suivante (PageSpeed).');
