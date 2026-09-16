#!/usr/bin/env bash
#
# Tests du runner de migrations (infra/scripts/migrate.sh).
#
# Il n'y a pas de Postgres ici : `psql` est remplacé par un bouchon
# (`$STUB_STATE/psql`) qui répond aux quelques requêtes du runner à partir d'un
# registre stocké dans un fichier, et journalise les fichiers `-f` exécutés.
# Ce qu'on teste est exactement ce qui était cassé : QUELS fichiers le runner
# décide d'exécuter, et ce qu'il enregistre. Le SQL des migrations elles-mêmes
# n'est pas l'objet de ces tests.
#
# Usage : bash infra/scripts/migrate.test.sh
#
set -uo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
MIGRATE="$SCRIPT_DIR/migrate.sh"
TMP_ROOT=$(mktemp -d)
trap 'rm -rf "$TMP_ROOT"' EXIT

PASS=0
FAIL=0

fail() {
  FAIL=$((FAIL + 1))
  echo "  ✗ $1"
  [ $# -gt 1 ] && echo "      $2"
}
ok() {
  PASS=$((PASS + 1))
  echo "  ✓ $1"
}
expect_eq() {
  local label="$1" expected="$2" actual="$3"
  if [ "$expected" = "$actual" ]; then
    ok "$label"
  else
    fail "$label" "attendu: [$expected] · obtenu: [$actual]"
  fi
}

# ─── Bouchon psql ────────────────────────────────────────────────────────────
# État dans $STATE : `ledger` (une version par ligne), `schema_exists` (0/1),
# `executed` (fichiers passés à -f), `fail_on` (basename qui doit échouer).
make_stub() {
  local state="$1"
  mkdir -p "$state/bin"
  cat > "$state/bin/psql" <<'STUB'
#!/usr/bin/env bash
state="$STUB_STATE"
mode=""; sql=""; file=""
while [ $# -gt 0 ]; do
  case "$1" in
    -c) mode="query"; sql="$2"; shift 2 ;;
    -f) mode="file"; file="$2"; shift 2 ;;
    *) shift ;;
  esac
done

if [ "$mode" = "file" ]; then
  base=$(basename "$file")
  if [ "$base" = "$(cat "$state/fail_on" 2>/dev/null)" ]; then
    echo "psql: ERREUR simulée sur $base" >&2
    exit 1
  fi
  echo "$base" >> "$state/executed"
  exit 0
fi

case "$sql" in
  *"CREATE TABLE IF NOT EXISTS schema_migrations"*)
    exit 0 ;;
  *"COUNT(*) FROM schema_migrations"*)
    wc -l < "$state/ledger" | tr -d ' ' ; exit 0 ;;
  *"to_regclass"*)
    cat "$state/schema_exists" ; exit 0 ;;
  *"SELECT 1 FROM schema_migrations WHERE version = "*)
    v=${sql#*version = \'}; v=${v%%\'*}
    grep -qx "$v" "$state/ledger" && echo 1
    exit 0 ;;
  *"INSERT INTO schema_migrations"*)
    v=${sql#*VALUES (\'}; v=${v%%\'*}
    grep -qx "$v" "$state/ledger" || echo "$v" >> "$state/ledger"
    exit 0 ;;
  *)
    echo "bouchon psql: requête inattendue: $sql" >&2
    exit 1 ;;
esac
STUB
  chmod +x "$state/bin/psql"
  : > "$state/ledger"
  : > "$state/executed"
  echo 0 > "$state/schema_exists"
}

# Crée un répertoire de migrations de fixtures à partir des noms passés.
make_migrations() {
  local dir="$1"; shift
  mkdir -p "$dir"
  for name in "$@"; do
    echo "SELECT 1;" > "$dir/$name"
  done
}

# run <state> <migrations-dir> [baseline] -> renseigne $RUN_RC / $RUN_OUT
run_migrate() {
  local state="$1" dir="$2" baseline="${3:-V27}"
  RUN_OUT=$(
    STUB_STATE="$state" PSQL="$state/bin/psql" \
    MIGRATIONS_DIR="$dir" BASELINE_VERSION="$baseline" \
    DATABASE_URL="postgresql://stub" \
    bash "$MIGRATE" 2>&1
  )
  RUN_RC=$?
}

executed_of() { tr '\n' ' ' < "$1/executed" | sed 's/ $//'; }
ledger_of() { sort -V "$1/ledger" | tr '\n' ' ' | sed 's/ $//'; }

FIXTURES="$TMP_ROOT/migrations"
make_migrations "$FIXTURES" \
  "V01__a.sql" "V02__b.sql" "V27__c.sql" "V28__d.sql"

# ─── 1. Base vierge : tout s'applique ────────────────────────────────────────
echo "Base vierge (aucun schéma, registre vide)"
S="$TMP_ROOT/s1"; make_stub "$S"
run_migrate "$S" "$FIXTURES"
expect_eq "sortie en succès" "0" "$RUN_RC"
expect_eq "toutes les migrations exécutées" \
  "V01__a.sql V02__b.sql V27__c.sql V28__d.sql" "$(executed_of "$S")"
expect_eq "registre complet" "V01 V02 V27 V28" "$(ledger_of "$S")"

# ─── 2. Le bug d'origine : deuxième run ──────────────────────────────────────
# L'ancien runner rejouait tout et mourait sur V02 (CREATE TYPE déjà existant).
echo "Deuxième run consécutif (le bug corrigé)"
: > "$S/executed"
run_migrate "$S" "$FIXTURES"
expect_eq "sortie en succès" "0" "$RUN_RC"
expect_eq "aucune migration rejouée" "" "$(executed_of "$S")"
expect_eq "registre inchangé" "V01 V02 V27 V28" "$(ledger_of "$S")"

# ─── 3. Base pré-registre : baseline puis application du reste ───────────────
echo "Base existante sans registre (baseline V27)"
S="$TMP_ROOT/s3"; make_stub "$S"; echo 1 > "$S/schema_exists"
run_migrate "$S" "$FIXTURES"
expect_eq "sortie en succès" "0" "$RUN_RC"
expect_eq "seule la migration postérieure à la baseline est exécutée" \
  "V28__d.sql" "$(executed_of "$S")"
expect_eq "les migrations historiques sont marquées appliquées" \
  "V01 V02 V27 V28" "$(ledger_of "$S")"

# ─── 4. Pas de baseline si le registre est déjà peuplé ───────────────────────
# Un registre non vide signifie que la base est déjà gérée : même avec un
# schéma présent, aucun marquage en masse ne doit avoir lieu.
echo "Registre déjà peuplé + schéma présent : pas de baseline"
S="$TMP_ROOT/s4"; make_stub "$S"; echo 1 > "$S/schema_exists"
printf 'V01\n' > "$S/ledger"
run_migrate "$S" "$FIXTURES"
expect_eq "sortie en succès" "0" "$RUN_RC"
expect_eq "les migrations non enregistrées sont vraiment exécutées" \
  "V02__b.sql V27__c.sql V28__d.sql" "$(executed_of "$S")"

# ─── 5. Échec : rien n'est enregistré, la migration est retentée ─────────────
echo "Échec d'une migration"
S="$TMP_ROOT/s5"; make_stub "$S"; echo "V27__c.sql" > "$S/fail_on"
run_migrate "$S" "$FIXTURES"
[ "$RUN_RC" -ne 0 ] && ok "sortie en erreur" || fail "sortie en erreur" "rc=$RUN_RC"
expect_eq "arrêt immédiat : V28 n'est pas tentée" \
  "V01__a.sql V02__b.sql" "$(executed_of "$S")"
expect_eq "la migration échouée n'est pas enregistrée" "V01 V02" "$(ledger_of "$S")"

echo "Reprise après correction"
: > "$S/fail_on"; : > "$S/executed"
run_migrate "$S" "$FIXTURES"
expect_eq "sortie en succès" "0" "$RUN_RC"
expect_eq "reprise exactement là où ça avait échoué" \
  "V27__c.sql V28__d.sql" "$(executed_of "$S")"

# ─── 6. Ordre numérique, pas lexicographique ─────────────────────────────────
echo "Ordre d'application"
ORDER="$TMP_ROOT/order"
make_migrations "$ORDER" "V02__b.sql" "V10__j.sql" "V9__i.sql"
S="$TMP_ROOT/s6"; make_stub "$S"
run_migrate "$S" "$ORDER"
expect_eq "V9 avant V10" "V02__b.sql V9__i.sql V10__j.sql" "$(executed_of "$S")"

# ─── 7. Garde-fous de nommage ────────────────────────────────────────────────
echo "Garde-fous de nommage"
DUP="$TMP_ROOT/dup"
make_migrations "$DUP" "V05__x.sql" "V05__y.sql"
S="$TMP_ROOT/s7"; make_stub "$S"
run_migrate "$S" "$DUP"
[ "$RUN_RC" -ne 0 ] && ok "versions dupliquées rejetées" || fail "versions dupliquées rejetées" "rc=$RUN_RC"

BAD="$TMP_ROOT/bad"
make_migrations "$BAD" "V06-pas-de-double-underscore.sql"
S="$TMP_ROOT/s8"; make_stub "$S"
run_migrate "$S" "$BAD"
[ "$RUN_RC" -ne 0 ] && ok "nom de fichier invalide rejeté" || fail "nom de fichier invalide rejeté" "rc=$RUN_RC"

# ─── 8. DATABASE_URL manquante ───────────────────────────────────────────────
echo "Configuration"
S="$TMP_ROOT/s9"; make_stub "$S"
RUN_OUT=$(STUB_STATE="$S" PSQL="$S/bin/psql" MIGRATIONS_DIR="$FIXTURES" \
  DATABASE_URL="" bash "$MIGRATE" 2>&1); RUN_RC=$?
[ "$RUN_RC" -ne 0 ] && ok "DATABASE_URL absente rejetée" || fail "DATABASE_URL absente rejetée" "rc=$RUN_RC"

echo ""
echo "Tests: $PASS réussis, $FAIL échoués"
[ "$FAIL" -eq 0 ] || exit 1
