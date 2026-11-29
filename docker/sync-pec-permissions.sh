#!/usr/bin/env bash
set -euo pipefail
cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.."
[[ -z ${DOCKER_HOST:-} && $(docker context show) == default ]]
pec=pec-anton223-db
[[ $(docker inspect --format '{{.State.Running}} {{range .Mounts}}{{if eq .Destination "/var/lib/postgresql/data"}}{{.Source}}{{end}}{{end}}' "$pec") == 'true /srv/databases/pec-anton223-local' ]]
state_dir="${SUS_ANALYTICS_STATE_DIR:-${XDG_CONFIG_HOME:-$HOME/.config}/sus-analytics-web-anton254}"
umask 077
[[ ! -L $state_dir && ! -L $state_dir/rules ]]
install -d -m 0700 "$state_dir/rules"
exec 9>>"$state_dir/permissions.lock"
flock --exclusive 9
# Na réplica (SUS_PEC_REPLICA=1 ou /run/pec-standby/standby.conf) o banco é somente leitura e a conta de leitura
# vem do responsável: não há GRANT, só a conferência das permissões efetivas da conta usada pelo painel (SUS_PEC_ROLE).
if [[ -z ${SUS_PEC_REPLICA+x} ]]; then
  if docker inspect "$pec" --format '{{json .Config.Cmd}}' | grep -q '/run/pec-standby/standby.conf'; then
    replica=1
  else
    replica=0
  fi
else
  replica=$SUS_PEC_REPLICA
fi
if [[ -z ${SUS_PEC_ROLE+x} ]]; then
  if [[ $replica == 1 ]]; then
    role=pec254_esus_reader
  else
    role=sus_analytics_web_anton254
  fi
else
  role=$SUS_PEC_ROLE
fi
[[ $role =~ ^[a-z_][a-z0-9_]{0,62}$ && $replica =~ ^[01]$ ]]
psql_socket=()
[[ $replica == 1 ]] && psql_socket=(-h /var/run/postgresql)
docker run --rm --pull never --network none --read-only --user "$(id -u):$(id -g)" -e SUS_PEC_ROLE="$role" -e SUS_PEC_REPLICA="$replica" \
  --mount "type=bind,source=$PWD,target=/repo,readonly" \
  --mount "type=bind,source=$state_dir/rules,target=/rules,readonly" node:24-bookworm-slim node /repo/docker/pec-permissions.mjs --verify-policy
if [[ $replica == 0 ]]; then
  docker exec -i "$pec" psql -X -U postgres -d esus -qAt -v ON_ERROR_STOP=1 < docker/pec-select-grants.sql >/dev/null
fi
docker exec -i "$pec" psql -X "${psql_socket[@]}" -U postgres -d esus -qAt -v ON_ERROR_STOP=1 -v role="$role" <<'SQL' |
BEGIN READ ONLY;
SELECT json_build_object(
  'role', (SELECT json_build_object(
    'name',rolname,'superuser',rolsuper,'createDatabase',rolcreatedb,'createRole',rolcreaterole,
    'createInPublicSchema',has_schema_privilege(rolname,'public','CREATE'),
    'defaultTransactionReadOnly',COALESCE((SELECT bool_or(setconfig @> ARRAY['default_transaction_read_only=on']) FROM pg_db_role_setting
      WHERE setrole=pg_roles.oid AND setdatabase IN (0, (SELECT oid FROM pg_database WHERE datname=current_database()))), false))
    FROM pg_roles WHERE rolname=:'role'),
  'defaults', (SELECT coalesce(json_agg(json_build_object('owner',pg_get_userbyid(defaclrole),'privileges',defaclacl::text)),'[]'::json)
    FROM pg_default_acl WHERE defaclnamespace='public'::regnamespace AND defaclobjtype='r'),
  'tables', (SELECT json_agg(json_build_object(
    'name',c.relname,'kind',c.relkind,'owner',pg_get_userbyid(c.relowner),
    'effective',json_build_object('select',has_table_privilege(:'role',c.oid,'SELECT'),
      'dml',has_table_privilege(:'role',c.oid,'INSERT,UPDATE,DELETE,TRUNCATE')),
    'columns',(SELECT coalesce(json_agg(json_build_object('name',a.attname,'type',format_type(a.atttypid,a.atttypmod)) ORDER BY a.attnum),'[]'::json)
      FROM pg_attribute a WHERE a.attrelid=c.oid AND a.attnum>0 AND NOT a.attisdropped)) ORDER BY c.relname)
    FROM pg_class c WHERE c.relnamespace='public'::regnamespace AND c.relkind IN ('r','v','m','f'))
);
ROLLBACK;
SQL
  docker run --rm -i --pull never --network none --read-only --user "$(id -u):$(id -g)" -e SUS_PEC_ROLE="$role" -e SUS_PEC_REPLICA="$replica" \
    --mount "type=bind,source=$PWD,target=/repo,readonly" \
    --mount "type=bind,source=$state_dir/rules,target=/rules" node:24-bookworm-slim node /repo/docker/pec-permissions.mjs
