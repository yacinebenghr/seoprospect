#!/usr/bin/env bash
#
# Applique les migrations SQL une seule fois chacune, dans l'ordre, en tenant
# un registre en base (`schema_migrations`).
#
# ─────────────────────────────────────────────────────────────────────────────
# POURQUOI CE REGISTRE (bug corrigé le 16/09/2026)
# ─────────────────────────────────────────────────────────────────────────────
# La version précédente de ce script faisait, sans registre :
#
#     for f in "$MIGRATIONS_DIR"/V*.sql; do psql -v ON_ERROR_STOP=1 -f "$f"; done
#
# c'est-à-dire : rejouer TOUS les fichiers, du premier au dernier, à CHAQUE
# exécution. Or 22 des 27 migrations ne sont pas idempotentes (`CREATE TYPE`,
# `CREATE TABLE`, `CREATE UNIQUE INDEX` sans `IF NOT EXISTS`). Sur une base déjà
# initialisée, la boucle mourait donc dès V02 (`type "plan_type" already
# exists`), et `ON_ERROR_STOP=1` arrêtait tout.
#
# Conséquence : **aucune migration incrémentale n'était applicable à une base
# existante.** Le seul chemin qui fonctionnait était de repartir d'une base
# vide — acceptable en dev tant qu'on jette le volume Docker, impossible en
# production dès qu'il y a des données. Chaque nouvelle migration écrite
# (V22…V27) était donc, en pratique, inapplicable ailleurs que sur une base
# neuve, sans que rien ne le signale.
#
# Le registre corrige ça : chaque fichier est exécuté au plus une fois, et son
# exécution est enregistrée. Les fichiers déjà appliqués sont sautés, ce qui
# rend leur non-idempotence sans conséquence (on ne les rejoue jamais) — il
# n'était donc pas nécessaire de réécrire 22 migrations historiques.
#
# ─────────────────────────────────────────────────────────────────────────────
# BASES ANTÉRIEURES AU REGISTRE (baseline)
# ─────────────────────────────────────────────────────────────────────────────
# Une base créée par l'ancien script a toutes ses migrations appliquées mais
# aucun registre. Les rejouer la casserait. On la reconnaît à : registre absent
# ou vide ET schéma déjà présent (table `users`). Dans ce cas, toutes les
# migrations jusqu'à BASELINE_VERSION incluse sont marquées « appliquées » sans
# être exécutées, et seules les suivantes tournent réellement.
#
# BASELINE_VERSION = dernière migration de l'ère pré-registre. Ne JAMAIS
# l'incrémenter : une nouvelle migration doit s'appliquer pour de bon partout.
# L'ancien script s'arrêtait au premier échec (ON_ERROR_STOP), donc une base
# pré-registre a soit tout appliqué, soit échoué bruyamment à l'époque : il n'y
# a pas d'état intermédiaire silencieux à craindre pour ce marquage en masse.
#
# ─────────────────────────────────────────────────────────────────────────────
# TRANSACTIONS : chaque fichier est exécuté SANS `--single-transaction`, comme
# avant. C'est délibéré : V27 ajoute une valeur à un enum (`ALTER TYPE ... ADD
# VALUE`) puis s'en sert dans un prédicat d'index — Postgres interdit d'utiliser
# une valeur d'enum dans la transaction qui l'a créée. La ligne de registre
# n'est écrite qu'APRÈS le succès du fichier : un échec en cours de fichier
# laisse donc la migration non enregistrée et elle sera retentée au prochain
# run (voir le message d'erreur : une migration non idempotente partiellement
# appliquée demande une reprise manuelle).
#
set -euo pipefail

if [ -z "${DATABASE_URL:-}" ]; then
  echo "Error: DATABASE_URL is not set" >&2
  exit 1
fi

# MIGRATIONS_DIR / PSQL sont surchargeables uniquement pour les tests
# (infra/scripts/migrate.test.sh), qui rejouent le runner sur des répertoires
# de fixtures avec un faux `psql`. En usage normal, ni l'un ni l'autre n'est
# défini et les valeurs par défaut ci-dessous s'appliquent.
MIGRATIONS_DIR="${MIGRATIONS_DIR:-$(cd "$(dirname "$0")/../../apps/backend/src/database/migrations" && pwd)}"
BASELINE_VERSION="${BASELINE_VERSION:-V27}"

PSQL=${PSQL:-psql}

# Requête courte, sortie brute (-At) : utilisée pour interroger le registre.
psql_query() {
  "$PSQL" "$DATABASE_URL" -v ON_ERROR_STOP=1 -At -c "$1"
}

version_number() {
  # V07 -> 7. `10#` force la base 10 (sans quoi 08/09 seraient lus en octal).
  echo $((10#${1#V}))
}

echo "Running migrations from $MIGRATIONS_DIR..."

psql_query "CREATE TABLE IF NOT EXISTS schema_migrations (
  version    TEXT PRIMARY KEY,
  filename   TEXT NOT NULL,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);" >/dev/null

applied_count=$(psql_query "SELECT COUNT(*) FROM schema_migrations;")
schema_exists=$(psql_query "SELECT CASE WHEN to_regclass('public.users') IS NULL THEN 0 ELSE 1 END;")

baseline_mode=0
if [ "$applied_count" = "0" ] && [ "$schema_exists" = "1" ]; then
  baseline_mode=1
  echo "Base antérieure au registre détectée : les migrations jusqu'à ${BASELINE_VERSION}"
  echo "seront marquées comme appliquées sans être rejouées."
fi
baseline_number=$(version_number "$BASELINE_VERSION")

# `sort -V` : trie V2 < V10 correctement, contrairement au glob lexicographique
# (les versions actuelles sont sur 2 chiffres, mais rien ne le garantit demain).
migration_files=$(ls "$MIGRATIONS_DIR"/V*.sql | sort -V)

seen_versions=" "
for file in $migration_files; do
  filename=$(basename "$file")
  version=${filename%%__*}

  if [ "$version" = "$filename" ]; then
    echo "Error: nom de migration invalide '$filename' (attendu: V<num>__<description>.sql)" >&2
    exit 1
  fi
  case "$seen_versions" in
    *" $version "*)
      echo "Error: deux migrations portent la version $version — numérotation à corriger" >&2
      exit 1
      ;;
  esac
  seen_versions="$seen_versions$version "

  if [ -n "$(psql_query "SELECT 1 FROM schema_migrations WHERE version = '$version';")" ]; then
    echo "  ↷ $filename (déjà appliquée)"
    continue
  fi

  if [ "$baseline_mode" = "1" ] && [ "$(version_number "$version")" -le "$baseline_number" ]; then
    psql_query "INSERT INTO schema_migrations (version, filename) VALUES ('$version', '$filename')
                ON CONFLICT (version) DO NOTHING;" >/dev/null
    echo "  ↷ $filename (baseline — supposée déjà appliquée)"
    continue
  fi

  echo "  → $filename"
  if ! "$PSQL" "$DATABASE_URL" -v ON_ERROR_STOP=1 -f "$file"; then
    echo "" >&2
    echo "Error: échec de $filename. Le registre n'a PAS été mis à jour : cette" >&2
    echo "migration sera retentée au prochain run. Si elle n'est pas idempotente" >&2
    echo "et qu'elle a été partiellement appliquée, corrigez la base à la main" >&2
    echo "avant de relancer (ou enregistrez-la manuellement dans schema_migrations)." >&2
    exit 1
  fi
  psql_query "INSERT INTO schema_migrations (version, filename) VALUES ('$version', '$filename')
              ON CONFLICT (version) DO NOTHING;" >/dev/null
done

echo "Migrations complete."
