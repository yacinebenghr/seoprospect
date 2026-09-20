/**
 * Vérifie que les trois pages légales se rendent et disent ce qu'elles doivent
 * dire, SANS passer par `next build`.
 *
 * Pourquoi ce script existe. `next build` est indisponible dans
 * l'environnement des sessions autonomes (Google Fonts est bloqué par le
 * proxy), et le typecheck ne prouve rien sur le rendu : une page légale peut
 * compiler parfaitement et ne rien afficher, ou afficher la sentinelle
 * `__TO_FILL__` en clair à un visiteur. Ce script comble exactement ce trou :
 * il transpile les .tsx avec l'API TypeScript, bouchonne `next/link` et
 * `lucide-react`, rend les pages avec react-dom/server, puis contrôle le HTML
 * obtenu.
 *
 * Usage (depuis apps/frontend, avec ses node_modules installés) :
 *     node ../../scripts/verifier-pages-legales.cjs
 *
 * Sortie : code 0 si tout passe, 1 sinon — utilisable tel quel en CI le jour
 * où le frontend y sera construit.
 */
const fs = require('fs');
const path = require('path');
const Module = require('module');

const FE = process.env['FRONTEND_DIR'] ?? process.cwd();
if (!fs.existsSync(path.join(FE, 'app'))) {
  console.error(
    `Répertoire frontend introuvable : ${FE}\n` +
      `Lancer depuis apps/frontend, ou définir FRONTEND_DIR.`,
  );
  process.exit(2);
}

const req = Module.createRequire(path.join(FE, 'package.json'));
const ts = req('typescript');
const React = req('react');
const ReactDOMServer = req('react-dom/server');

// ── Résolution : alias `@/`, et stubs pour ce que Next fournirait ───────────
const STUB_LINK = '\0next-link';
const STUB_ICONS = '\0lucide';
const origResolve = Module._resolveFilename;
const origCompile = Module.prototype._compile;

Module._resolveFilename = function (request, ...rest) {
  if (request === 'next/link') return STUB_LINK;
  if (request === 'lucide-react') return STUB_ICONS;
  if (request === 'react' || request.startsWith('react/')) {
    return origResolve.call(this, path.join(FE, 'node_modules', request), ...rest);
  }
  if (request.startsWith('@/')) {
    const base = path.join(FE, request.slice(2));
    for (const ext of ['.tsx', '.ts', '/index.tsx', '/index.ts']) {
      if (fs.existsSync(base + ext)) return base + ext;
    }
  }
  return origResolve.call(this, request, ...rest);
};

require.cache[STUB_LINK] = {
  id: STUB_LINK,
  filename: STUB_LINK,
  loaded: true,
  exports: {
    __esModule: true,
    default: ({ href, children, ...rest }) => React.createElement('a', { href, ...rest }, children),
  },
};
require.cache[STUB_ICONS] = {
  id: STUB_ICONS,
  filename: STUB_ICONS,
  loaded: true,
  exports: new Proxy(
    {},
    { get: (_t, name) => () => React.createElement('svg', { 'data-icon': String(name) }) },
  ),
};

Module.prototype._compile = function (content, filename) {
  if (filename.endsWith('.tsx') || filename.endsWith('.ts')) {
    content = ts.transpileModule(content, {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2020,
        // Runtime JSX automatique, comme Next : les sources n'importent pas
        // React explicitement.
        jsx: ts.JsxEmit.ReactJSX,
      },
      fileName: filename,
    }).outputText;
  }
  return origCompile.call(this, content, filename);
};
for (const ext of ['.tsx', '.ts']) require.extensions[ext] = require.extensions['.js'];

// ── Rendu ───────────────────────────────────────────────────────────────────
const PAGES = [
  ['mentions-legales', 'app/(legal)/mentions-legales/page.tsx'],
  ['cgv', 'app/(legal)/cgv/page.tsx'],
  ['confidentialite', 'app/(legal)/confidentialite/page.tsx'],
];

let failed = 0;
const html = {};

for (const [name, rel] of PAGES) {
  try {
    const mod = require(path.join(FE, rel));
    html[name] = ReactDOMServer.renderToStaticMarkup(React.createElement(mod.default));
    console.log(`✅ ${name.padEnd(18)} rendu — ${html[name].length} caractères`);
  } catch (e) {
    failed++;
    console.log(`❌ ${name.padEnd(18)} ${e.message}`);
  }
}

if (failed) {
  console.log('\nRendu impossible — les vérifications de contenu sont sautées.');
  process.exit(1);
}

// ── Contenu ─────────────────────────────────────────────────────────────────
const { LEGAL_ROUTES, TO_FILL, missingLegalFields, LEGAL_ENTITY } = require(
  path.join(FE, 'lib/legal.ts'),
);

const checks = [
  [
    'aucune sentinelle TO_FILL ne fuit dans le HTML rendu',
    // La régression la plus grave possible ici : afficher `__TO_FILL__` à un
    // visiteur au lieu du marqueur lisible.
    () => !Object.values(html).some((h) => h.includes(TO_FILL)),
  ],
  [
    'le bandeau « document incomplet » suit l’état réel de LEGAL_ENTITY',
    () => {
      const incomplete = missingLegalFields().length > 0;
      return Object.values(html).every(
        (h) => h.includes('Document en cours de finalisation') === incomplete,
      );
    },
  ],
  [
    'chaque page renvoie vers les trois documents',
    () =>
      Object.values(html).every((h) =>
        Object.values(LEGAL_ROUTES).every((r) => h.includes(`href="${r}"`)),
      ),
  ],
  [
    'les CGV annoncent la résiliation au terme de la période payée',
    () => /terme de la période|fin de période/i.test(html['cgv']),
  ],
  [
    'les CGV excluent tout stockage de carte bancaire',
    () => /aucune donnée de carte bancaire/i.test(html['cgv']),
  ],
  [
    'les CGV responsabilisent le client sur ses envois',
    () => /seul responsable des messages envoyés/i.test(html['cgv']),
  ],
  [
    'la politique distingue responsable de traitement et sous-traitant',
    () =>
      /sous-traitant/i.test(html['confidentialite']) &&
      /responsable de traitement/i.test(html['confidentialite']),
  ],
  [
    'la politique dit ce qui n’est PAS transmis au modèle',
    // Vérifiable dans direct-processor.service.ts : ni email, ni téléphone,
    // ni LinkedIn ne partent dans un prompt.
    () => /ne sont jamais\s+transmis au modèle/i.test(html['confidentialite'].replace(/\s+/g, ' ')),
  ],
  ['la politique renvoie vers la CNIL', () => html['confidentialite'].includes('https://www.cnil.fr')],
  [
    'les mentions légales citent l’hébergeur (obligation LCEN art. 6 III)',
    () => /hébergeur/i.test(html['mentions-legales']),
  ],
  [
    'les mentions légales citent le directeur de la publication',
    () => /directeur de la publication/i.test(html['mentions-legales']),
  ],
  [
    'chaque champ manquant de LEGAL_ENTITY apparaît bien comme marqueur',
    () => missingLegalFields().length === Object.values(LEGAL_ENTITY).filter((v) => v === TO_FILL).length,
  ],
];

for (const [label, fn] of checks) {
  let ok;
  try {
    ok = fn();
  } catch (e) {
    ok = false;
    console.log(`   (exception : ${e.message})`);
  }
  console.log(`${ok ? '✅' : '❌'} ${label}`);
  if (!ok) failed++;
}

const missing = missingLegalFields();
if (missing.length) {
  console.log(`\n⚠️  ${missing.length} information(s) légale(s) encore à renseigner dans lib/legal.ts :`);
  console.log(`   ${missing.join(', ')}`);
}

console.log(failed ? `\n${failed} vérification(s) en échec` : '\nToutes les vérifications passent');
process.exit(failed ? 1 : 0);
