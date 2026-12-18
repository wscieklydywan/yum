#!/usr/bin/env bash
# Ireland (OLD) -> Frankfurt (NEW) Supabase cutover. Runbook: scripts/db-cutover/README.md
# Needs: psql/pg_dump 17, jq, node, curl and the env vars listed in check_env.
set -euo pipefail
cd "$(dirname "$0")/../.."
if [ -f .env.development.local ]; then set -a; . ./.env.development.local; set +a; fi

OLD_REF=mqnhgvgycadzciwigoug
NEW_REF=gjgalsvzfrywlkkqogjn
API=https://api.supabase.com/v1/projects
AUTH_TABLES=(auth.users auth.identities)

check_env() {
  local missing=0
  for v in OLD_DB_URL NEW_DB_URL SUPABASE_ACCESS_TOKEN NEW_SUPABASE_ACCESS_TOKEN NEW_SUPABASE_URL NEW_SUPABASE_SECRET_KEY YUMMY_SUPABASE_SECRET_KEY; do
    [ -n "${!v:-}" ] || { echo "missing env: $v"; missing=1; }
  done
  command -v psql >/dev/null && command -v pg_dump >/dev/null || { echo "missing psql/pg_dump 17 (sudo dnf install -y postgresql17)"; missing=1; }
  [ "$missing" = 0 ] || exit 1
}

old_psql() { psql "$OLD_DB_URL" -v ON_ERROR_STOP=1 -X -q "$@"; }
new_psql() { psql "$NEW_DB_URL" -v ON_ERROR_STOP=1 -X -q "$@"; }

is_frozen() { [ "$(old_psql -Atc "select coalesce(array_to_string(rolconfig, ','), '') like '%default_transaction_read_only=on%' from pg_roles where rolname = 'authenticator'")" = t ]; }

COUNTS_SQL="select format('%s.%s', n.nspname, c.relname) || '=' ||
  (xpath('/row/c/text()', query_to_xml(format('select count(*) as c from %I.%I', n.nspname, c.relname), false, true, '')))[1]::text
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where c.relkind in ('r', 'p') and (n.nspname in ('public', 'private') or format('%s.%s', n.nspname, c.relname) in ('auth.users', 'auth.identities', 'storage.objects', 'storage.buckets', 'cron.job'))
order by 1"

# Every text-like column in public/private that still points at the Ireland project (image URLs etc.).
OLD_REF_COLUMNS="select n.nspname, c.relname, a.attname, format_type(a.atttypid, a.atttypmod)
from pg_attribute a join pg_class c on c.oid = a.attrelid join pg_namespace n on n.oid = c.relnamespace
where c.relkind = 'r' and n.nspname in ('public', 'private') and a.attnum > 0 and not a.attisdropped and a.attgenerated = ''
  and (format_type(a.atttypid, a.atttypmod) in ('text', 'text[]', 'jsonb', 'json') or format_type(a.atttypid, a.atttypmod) like 'character varying%')"

old_ref_count_sql() {
  cat <<SQL
do \$\$ declare r record; n bigint; total bigint := 0; begin
  for r in $OLD_REF_COLUMNS loop
    execute format('select count(*) from %I.%I where %I::text like %L', r.nspname, r.relname, r.attname, '%$OLD_REF%') into n;
    total := total + n;
  end loop;
  raise notice 'old_refs=%', total;
end \$\$;
SQL
}

cmd_status() {
  check_env
  echo "old frozen (PostgREST read-only): $(is_frozen && echo YES || echo no)"
  old_psql -Atc "$COUNTS_SQL" > /tmp/cutover_old_counts.txt
  new_psql -Atc "$COUNTS_SQL" > /tmp/cutover_new_counts.txt
  local diff_lines
  diff_lines=$(diff /tmp/cutover_old_counts.txt /tmp/cutover_new_counts.txt || true)
  echo "tables compared: $(wc -l < /tmp/cutover_old_counts.txt)"
  echo "users old/new: $(grep '^auth.users=' /tmp/cutover_old_counts.txt | cut -d= -f2) / $(grep '^auth.users=' /tmp/cutover_new_counts.txt | cut -d= -f2)"
  echo "storage objects old/new: $(grep '^storage.objects=' /tmp/cutover_old_counts.txt | cut -d= -f2) / $(grep '^storage.objects=' /tmp/cutover_new_counts.txt | cut -d= -f2)"
  echo "links to Ireland in NEW: $(new_psql -c "$(old_ref_count_sql)" 2>&1 | sed -n 's/.*old_refs=//p')"
  [ -n "${NEW_SMTP_PASS:-}" ] || echo "WARNING: NEW_SMTP_PASS not set, Auth e-mails (codes, password reset) from NEW will not send until it is applied (apply-config)"
  if [ -z "$diff_lines" ]; then echo "RESULT: all counts match"; else echo "RESULT: differences (< old, > new):"; echo "$diff_lines"; return 1; fi
}

cmd_apply_config() {
  check_env
  echo "== Auth config (Site URL, Redirect URLs, SMTP, e-mail templates, subjects, limits)"
  local old new patch
  old=$(curl -sf -H "Authorization: Bearer $SUPABASE_ACCESS_TOKEN" "$API/$OLD_REF/config/auth")
  new=$(curl -sf -H "Authorization: Bearer $NEW_SUPABASE_ACCESS_TOKEN" "$API/$NEW_REF/config/auth")
  # smtp_pass is returned as a hash, so it can never be copied; it comes from NEW_SMTP_PASS instead.
  patch=$(jq -n --argjson o "$old" --argjson n "$new" --arg pass "${NEW_SMTP_PASS:-}" '
    [$o | keys[] | select($o[.] != $n[.])
      | select(. != "smtp_pass" and . != "mailer_subjects_custom_contents" and . != "mailer_templates_custom_contents" and . != "custom_oauth_max_providers")
      | {(.): $o[.]}] | add // {} | if $pass != "" then . + {smtp_pass: $pass} else . end')
  echo "keys to update: $(jq -r 'keys | join(", ") | if . == "" then "(none)" else . end' <<<"$patch")"
  if [ "$(jq 'length' <<<"$patch")" != 0 ]; then
    curl -sf -o /dev/null -X PATCH -H "Authorization: Bearer $NEW_SUPABASE_ACCESS_TOKEN" -H 'Content-Type: application/json' --data "$patch" "$API/$NEW_REF/config/auth"
    echo "auth config updated"
  fi

  echo "== Realtime Broadcast policies (realtime.messages)"
  old_psql -Atc "select format('drop policy if exists %I on %I.%I; create policy %I on %I.%I as %s for %s to %s%s%s;',
      policyname, schemaname, tablename, policyname, schemaname, tablename, permissive, cmd,
      array_to_string(array(select quote_ident(r) from unnest(roles) r), ', '),
      coalesce(' using (' || qual || ')', ''), coalesce(' with check (' || with_check || ')', ''))
    from pg_policies where schemaname = 'realtime'" | new_psql -1
  echo "realtime policies: old=$(old_psql -Atc "select count(*) from pg_policies where schemaname='realtime'") new=$(new_psql -Atc "select count(*) from pg_policies where schemaname='realtime'")"
}

cmd_freeze() {
  check_env
  echo "Freezing OLD: PostgREST (authenticator) read-only, pg_cron jobs paused, open API connections dropped."
  old_psql -c "alter role authenticator set default_transaction_read_only = on"
  old_psql -Atc "select cron.alter_job(jobid, active := false) from cron.job where active" >/dev/null
  old_psql -Atc "select count(pg_terminate_backend(pid)) from pg_stat_activity where usename = 'authenticator'" >/dev/null
  echo "frozen: $(is_frozen && echo YES || echo no)"
}

cmd_unfreeze() {
  check_env
  echo "Unfreezing OLD (rollback path): writes and pg_cron back on."
  old_psql -c "alter role authenticator reset default_transaction_read_only"
  old_psql -Atc "select cron.alter_job(jobid, active := true) from cron.job where not active" >/dev/null
  old_psql -Atc "select count(pg_terminate_backend(pid)) from pg_stat_activity where usename = 'authenticator'" >/dev/null
  echo "frozen: $(is_frozen && echo YES || echo no)"
}

cmd_sync_db() {
  check_env
  if [ "${1:-}" != "--rehearsal" ] && ! is_frozen; then
    echo "OLD is not frozen. Run 'freeze' first (or 'sync-db --rehearsal' for a test run while OLD keeps working)."; exit 1
  fi
  local tables tfile
  tables=$(new_psql -Atc "select string_agg(format('%I.%I', schemaname, tablename), ', ') from pg_tables where schemaname in ('public', 'private')")
  tfile=$(mktemp /tmp/cutover_data.XXXXXX.sql)
  echo "== dumping data from OLD"
  {
    echo "set session_replication_role = replica;"
    echo "truncate $tables, $(IFS=,; echo "${AUTH_TABLES[*]}") cascade;"
    pg_dump "$OLD_DB_URL" --data-only --no-owner --no-privileges -n public -n private
    pg_dump "$OLD_DB_URL" --data-only --no-owner --no-privileges $(printf -- '-t %s ' "${AUTH_TABLES[@]}")
    cat <<SQL
do \$\$ declare r record; n bigint; total bigint := 0; begin
  for r in $OLD_REF_COLUMNS loop
    execute format('update %I.%I set %I = replace(%I::text, %L, %L)::%s where %I::text like %L',
      r.nspname, r.relname, r.attname, r.attname, '$OLD_REF', '$NEW_REF', r.format_type, r.attname, '%$OLD_REF%');
    get diagnostics n = row_count; total := total + n;
  end loop;
  raise notice 'rewritten_rows=%', total;
end \$\$;
SQL
  } > "$tfile"
  echo "dump size: $(du -h "$tfile" | cut -f1)"
  echo "== loading into NEW (single transaction: on error NEW keeps its previous data)"
  new_psql -1 -f "$tfile" 2>&1 | grep -E 'ERROR|rewritten_rows' || true
  rm -f "$tfile"
}

cmd_sync_storage() {
  check_env
  node scripts/db-cutover/sync-storage.mjs
}

case "${1:-}" in
  status) cmd_status ;;
  apply-config) cmd_apply_config ;;
  freeze) cmd_freeze ;;
  unfreeze) cmd_unfreeze ;;
  sync-db) shift; cmd_sync_db "$@" ;;
  sync-storage) cmd_sync_storage ;;
  *) echo "usage: $0 status | apply-config | freeze | sync-db [--rehearsal] | sync-storage | unfreeze"; exit 1 ;;
esac
