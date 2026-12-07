#!/usr/bin/env bash
set -euo pipefail

cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.."
die() { printf '%s\n' "$*" >&2; exit 1; }

prepare_only=0
if [[ ${1:-} == --prepare-artifact || ${SUS_ANALYTICS_PREPARE_ARTIFACT:-0} == 1 ]]; then
  prepare_only=1
fi

project_name=${SUS_ANALYTICS_PROJECT_NAME:-sus-analytics-web-anton254}
[[ $project_name =~ ^[a-z0-9][a-z0-9-]*$ ]] || die 'Nome de projeto inválido.'
export SUS_ANALYTICS_PROJECT_NAME="$project_name"
export SUS_ANALYTICS_STATE_DIR="${SUS_ANALYTICS_STATE_DIR:-${XDG_CONFIG_HOME:-$HOME/.config}/$project_name}"
export SUS_ANALYTICS_UID=$(id -u) SUS_ANALYTICS_GID=$(id -g)
umask 077
[[ ! -L $SUS_ANALYTICS_STATE_DIR ]] || die 'O diretório de configuração precisa ser local.'
install -d -m 0700 -- "$SUS_ANALYTICS_STATE_DIR"
[[ -O $SUS_ANALYTICS_STATE_DIR ]] || die 'Diretório de configuração inválido.'
[[ ! -L $SUS_ANALYTICS_STATE_DIR/b360 ]] || die 'O diretório de complementos precisa ser local.'
[[ ! -L $SUS_ANALYTICS_STATE_DIR/acs ]] || die 'O diretório de tarefas precisa ser local.'
install -d -m 0700 -- "$SUS_ANALYTICS_STATE_DIR/b360" "$SUS_ANALYTICS_STATE_DIR/acs"
exec 8>"$SUS_ANALYTICS_STATE_DIR/deploy.lock"
flock --exclusive 8

[[ -z ${DOCKER_HOST:-} && $(docker context show) == default ]] || die 'Use o Docker local do ANTON-254.'
pec=pec-anton223-db
mount=$(docker inspect --format '{{.State.Running}} {{range .Mounts}}{{if eq .Destination "/var/lib/postgresql/data"}}{{.Source}}{{end}}{{end}}' "$pec")
[[ $mount == 'true /srv/databases/pec-anton223-local' ]] || die 'A cópia local do PEC precisa estar ativa no ANTON-254.'
[[ $(docker network inspect pec-anton223-local --format '{{.Internal}} {{range .Containers}}{{if eq .Name "pec-anton223-db"}}{{.Name}}{{end}}{{end}}') == 'true pec-anton223-db' ]] ||
  die 'A rede privada da cópia local do PEC não está disponível.'

image=node:24-bookworm-slim
image_id=$(docker image inspect "$image" --format '{{.Id}}') ||
  die 'Disponibilize a imagem node:24-bookworm-slim no Docker local.'
image_repo_digest=$(docker image inspect "$image" --format '{{if .RepoDigests}}{{index .RepoDigests 0}}{{end}}')

# Disco de trabalho (ADATA SU650, política 4.7.0): o app compilado, os artefatos /app/dist,
# os manifestos e o cache de build ficam em volumes do Docker gravados num diretório do ADATA; nada vai para o Kingston.
scratch_uuid=0ad57764-6cdb-47c2-8c90-b21bf74164d3
# Montagem permanente do /etc/fstab (o caminho /run/media/anton/adata02 do desktop não sobe no boot).
scratch_mount=${SUS_ADATA_MOUNT:-/srv/storage/adata-02}
scratch_root="$scratch_mount/dm-scratch/$project_name"
[[ $(findmnt -no UUID,OPTIONS --mountpoint "$scratch_mount" 2>/dev/null) =~ ^$scratch_uuid\ rw, ]] ||
  die 'Monte o ADATA (adata02) em /srv/storage/adata-02 com leitura e escrita antes de instalar.'
# Só cria e ajusta o diretório deste projeto; o dm-scratch é compartilhado com outras sessões.
mkdir -p -- "$scratch_root" "$scratch_root/manifests" && chmod 0755 -- "$scratch_root" "$scratch_root/manifests"

scratch_volume() {
  local name=$1 purpose=$2 dir="$scratch_root/$1"
  install -d -m 0755 -- "$dir"
  docker volume create --driver local --opt type=none --opt o=bind --opt "device=$dir" \
    --label "com.dm.application=$project_name" --label "com.dm.purpose=$purpose" --label com.dm.storage=adata "$name" >/dev/null
}

# Remove um volume deste projeto e, se ele estiver no ADATA, também o diretório (os arquivos são do root do container).
scratch_remove() {
  local name=$1 device
  [[ $name =~ ^$project_name-(release-[0-9a-f]{20}|artifact-[0-9a-f]{20}|build-cache-[0-9]+)$ ]] || return 1
  # Include stopped containers: an older release may still be a valid rollback mount.
  if [[ -n $(docker ps -aq --filter "volume=$name") ]]; then
    printf 'Volume %s retained: a container still references it.\n' "$name" >&2
    return 1
  fi
  device=$(docker volume inspect "$name" --format '{{index .Options "device"}}' 2>/dev/null || :)
  docker volume rm "$name" >/dev/null || return 1
  if [[ $device == "$scratch_root/$name" && -d $device ]]; then
    docker run --rm --pull never --network none --mount "type=bind,source=$device,target=/target" "$image" \
      sh -c 'find /target -mindepth 1 -delete'
    rmdir -- "$device"
  fi
}

volume_storage_kind() {
  local vol=$1 device storage_label
  device=$(docker volume inspect "$vol" --format '{{index .Options "device"}}' 2>/dev/null || :)
  storage_label=$(docker volume inspect "$vol" --format '{{index .Labels "com.dm.storage"}}' 2>/dev/null || :)
  if [[ $storage_label == adata && $device == "$scratch_root/$vol" ]]; then
    printf 'adata'
  else
    printf 'docker'
  fi
}

migrate_artifact_to_adata() {
  local vol=$1 device storage_label before_sum after_sum stage_dir target_dir
  [[ $vol =~ ^$project_name-artifact-[0-9a-f]{20}$ ]] || die "Volume artifact inválido: $vol"
  docker volume inspect "$vol" >/dev/null 2>&1 || die "Volume artifact inexistente: $vol"
  device=$(docker volume inspect "$vol" --format '{{index .Options "device"}}' 2>/dev/null || :)
  storage_label=$(docker volume inspect "$vol" --format '{{index .Labels "com.dm.storage"}}' 2>/dev/null || :)
  if [[ $storage_label == adata && $device == "$scratch_root/$vol" ]]; then
    return 0
  fi
  if [[ -n $(docker ps -aq --filter "volume=$vol") ]]; then
    printf 'Aviso: volume %s está em uso por um container; mantendo montagem atual.\n' "$vol" >&2
    return 0
  fi
  local available
  available=$(df -B1 --output=avail "$scratch_mount" | tail -1)
  (( available >= 128 * 1024 * 1024 )) || die 'Espaço insuficiente no ADATA para migrar o artefato.'
  before_sum=$(docker run --rm --pull never --network none --mount "type=volume,source=$vol,target=/src,readonly" "$image" \
    sh -euc 'cd /src && find . -type f -print0 | sort -z | xargs -0 sha256sum | sha256sum | cut -d" " -f1')
  stage_dir="$scratch_root/.migrate-$vol-$$"
  install -d -m 0755 -- "$stage_dir"
  docker run --rm --pull never --network none \
    --mount "type=volume,source=$vol,target=/src,readonly" \
    --mount "type=bind,source=$stage_dir,target=/dst" "$image" \
    sh -euc 'cp -a /src/. /dst/'
  after_sum=$(docker run --rm --pull never --network none --mount "type=bind,source=$stage_dir,target=/dst,readonly" "$image" \
    sh -euc 'cd /dst && find . -type f -print0 | sort -z | xargs -0 sha256sum | sha256sum | cut -d" " -f1')
  if [[ $before_sum != "$after_sum" ]]; then
    docker run --rm --pull never --network none --mount "type=bind,source=$stage_dir,target=/target" "$image" \
      sh -c 'find /target -mindepth 1 -delete' || :
    rmdir -- "$stage_dir" 2>/dev/null || :
    die "Falha de integridade ao migrar $vol para o ADATA."
  fi
  target_dir="$scratch_root/$vol"
  if [[ -e $target_dir ]]; then
    docker run --rm --pull never --network none --mount "type=bind,source=$stage_dir,target=/target" "$image" \
      sh -c 'find /target -mindepth 1 -delete' || :
    rmdir -- "$stage_dir" 2>/dev/null || :
    die "Destino $target_dir já existe no ADATA."
  fi
  mv -- "$stage_dir" "$target_dir"
  docker volume rm "$vol" >/dev/null
  docker volume create --driver local --opt type=none --opt o=bind --opt "device=$target_dir" \
    --label "com.dm.application=$project_name" --label "com.dm.purpose=pec-dist" --label com.dm.storage=adata "$vol" >/dev/null
  printf 'Artefato %s migrado para o ADATA com integridade SHA-256 (%s).\n' "$vol" "$after_sum"
}

validate_release_volume() {
  local vol=$1
  [[ $vol =~ ^$project_name-release-[0-9a-f]{20}$ ]] || die "Volume release inválido: $vol"
  [[ $(docker volume inspect "$vol" --format '{{index .Labels "com.dm.purpose"}}' 2>/dev/null || :) == pec-runtime ]] ||
    die "O volume $vol pertence a outro serviço."
  docker run --rm --pull never --network none \
    --mount "type=volume,source=$vol,target=/app,readonly" \
    "$image" sh -euc 'test -s /app/dist/pec-local.js && test -s /app/dist/public/index.html' ||
    die "O volume $vol não contém uma compilação utilizável."
}

validate_artifact_volume() {
  local vol=$1
  [[ $vol =~ ^$project_name-artifact-[0-9a-f]{20}$ ]] || die "Volume artifact inválido: $vol"
  [[ $(docker volume inspect "$vol" --format '{{index .Labels "com.dm.purpose"}}' 2>/dev/null || :) == pec-dist ]] ||
    die "O volume $vol não possui rótulo pec-dist."
  docker run --rm --pull never --network none \
    --mount "type=volume,source=$vol,target=/dist,readonly" \
    "$image" sh -euc 'test -s /dist/pec-local.js && test -s /dist/public/index.html' ||
    die "O volume artifact $vol não contém pec-local.js e public/index.html válidos."
}

lockfile_matches_volume() {
  local vol=$1
  docker run --rm --pull never --network none \
    --mount "type=volume,source=$vol,target=/app,readonly" \
    --mount "type=bind,source=$PWD/pnpm-lock.yaml,target=/tmp/pnpm-lock.yaml,readonly" \
    "$image" node -e '
      const fs = require("node:fs");
      const canonical = path => fs.readFileSync(path, "utf8").replace(/\r\n/g, "\n");
      if (!fs.statSync("/app/node_modules").isDirectory() ||
        canonical("/app/pnpm-lock.yaml") !== canonical("/tmp/pnpm-lock.yaml")) process.exit(1);
    ' >/dev/null 2>&1
}

mapfile -d '' -t files < <(
  git ls-files -z --cached --others --exclude-standard -- \
    .npmrc package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.json patches \
    apps/agente_local/package.json apps/backend/local apps/frontend shared \
    docker/vite.pec-local.ts docker/tsconfig.pec-local.json ':(exclude,glob)**/.env*' | sort -zu
)
mapfile -d '' -t source_files < <(
  git ls-files -z --cached --others --exclude-standard -- \
    .npmrc package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.json patches \
    apps/agente_local/package.json apps/backend/local apps/frontend shared \
    docker/compose.yml docker/compose.artifact.yml \
    docker/vite.pec-local.ts docker/tsconfig.pec-local.json ':(exclude,glob)**/.env*' | sort -zu
)
source_tree_sha256=$(printf '%s\0' "${source_files[@]}" | xargs -0 sha256sum | sha256sum | cut -d' ' -f1)
artifact_source_rev=${SUS_ANALYTICS_ARTIFACT_SOURCE_REV:-}
if [[ -n $artifact_source_rev ]]; then
  [[ $artifact_source_rev == HEAD && -n ${SUS_ANALYTICS_ARTIFACT_VOLUME:-} ]] ||
    die 'A revisão do artefato precisa ser HEAD com um volume de artefato explícito.'
  # O gate pode exportar HEAD enquanto o checkout contém WIP alheio. Registre a
  # árvore realmente compilada, não o conteúdo sujo que o launcher não usará.
  source_tree_sha256=$(git -c core.autocrlf=false archive --format=tar HEAD -- \
    package.json pnpm-lock.yaml tsconfig.json vite.config.ts vitest.config.ts drizzle \
    apps shared docker/tsconfig.pec-local.json docker/vite.pec-local.ts \
    docker/qa/pec-local.mjs docker/qa/lib | sha256sum | cut -d' ' -f1)
fi
fingerprint=$(
  { printf '%s\n' "$image_id" storage=adata; printf '%s\0' "${files[@]}" | xargs -0 sha256sum; } |
    sha256sum | cut -c 1-20
)
git_head=$(git rev-parse HEAD 2>/dev/null || printf 'unknown')
git_branch=$(git rev-parse --abbrev-ref HEAD 2>/dev/null || printf 'unknown')
git_dirty=$(git status --porcelain 2>/dev/null | wc -l | tr -d ' ')
export SUS_BUILD_GIT_HEAD="$git_head"
export SUS_BUILD_SOURCE_SHA256="$source_tree_sha256"

if [[ $prepare_only == 1 ]]; then
  prep_vol=${SUS_ANALYTICS_ARTIFACT_VOLUME:-$project_name-artifact-$fingerprint}
  [[ $prep_vol =~ ^$project_name-artifact-[0-9a-f]{20}$ ]] || die "Volume artifact inválido: $prep_vol"
  if ! docker volume inspect "$prep_vol" >/dev/null 2>&1; then
    scratch_volume "$prep_vol" pec-dist
  else
    [[ $(docker volume inspect "$prep_vol" --format '{{index .Labels "com.dm.purpose"}}' 2>/dev/null || :) == pec-dist ]] ||
      die "O volume $prep_vol pertence a outro serviço."
  fi
  printf '%s\n' "$prep_vol"
  exit 0
fi

previous_release="$SUS_ANALYTICS_STATE_DIR/active-release"
previous_state=()
if [[ -r $previous_release ]]; then mapfile -t previous_state <"$previous_release"; fi
previous=${previous_state[0]:-}
previous_auth=${previous_state[1]:-}
previous_artifact=${previous_state[2]:-}
previous_manifest=${previous_state[3]:-}

owned_release=false
owned_artifact=false
build_cache=
pending_auth=
owned_auth=
deployment_record=
artifact_record=
fallback_record=
owned_manifest=
owned_manifest_sha=
cleanup() {
  if [[ -n $build_cache ]]; then scratch_remove "$build_cache" || :; fi
  if $owned_release; then scratch_remove "$SUS_ANALYTICS_APP_VOLUME" || :; fi
  if $owned_artifact && [[ -n ${SUS_ANALYTICS_ARTIFACT_VOLUME:-} ]]; then scratch_remove "$SUS_ANALYTICS_ARTIFACT_VOLUME" || :; fi
  for file in "$pending_auth" "$owned_auth" "$deployment_record" "$artifact_record" "$fallback_record" "$owned_manifest" "$owned_manifest_sha"; do
    if [[ -n $file ]]; then rm -f -- "$file"; fi
  done
}
trap cleanup EXIT

rollback_record="$SUS_ANALYTICS_STATE_DIR/rollback-release"
rollback_state=()
if [[ ${SUS_ANALYTICS_ROLLBACK:-0} == 1 ]]; then
  [[ -r $rollback_record ]] || die 'Não há versão anterior guardada para voltar.'
  mapfile -t rollback_state <"$rollback_record"
  [[ ${rollback_state[0]:-} =~ ^$project_name-release-[0-9a-f]{20}$ ]] || die 'Registro da versão anterior inválido.'
  # Reverter código nunca deve reativar uma senha antiga. O verificador atual é a fronteira de segurança.
  [[ $previous_auth == "$SUS_ANALYTICS_STATE_DIR"/superadmin-*.json && -f $previous_auth &&
    ! -L $previous_auth && -O $previous_auth && $(stat -c %a -- "$previous_auth") == 600 ]] ||
    die 'O verificador atual precisa estar disponível para voltar a versão.'
  validate_release_volume "${rollback_state[0]}"
  export SUS_ANALYTICS_APP_VOLUME="${rollback_state[0]}" SUS_ANALYTICS_AUTH_FILE="$previous_auth"
  if [[ -n ${rollback_state[2]:-} ]]; then
    validate_artifact_volume "${rollback_state[2]}"
    export SUS_ANALYTICS_ARTIFACT_VOLUME="${rollback_state[2]}"
  else
    unset SUS_ANALYTICS_ARTIFACT_VOLUME
  fi
  printf 'Voltando para %s%s.\n' "$SUS_ANALYTICS_APP_VOLUME" "${SUS_ANALYTICS_ARTIFACT_VOLUME:+ + $SUS_ANALYTICS_ARTIFACT_VOLUME}"
else
  superadmin_email=/srv/projects/dm-hub/secrets/shared_superadmin_user_email.txt
  superadmin_password="$SUS_ANALYTICS_STATE_DIR/operator-password"
  [[ -f $superadmin_email && ! -L $superadmin_email && -r $superadmin_email && -s $superadmin_email ]] ||
    die 'E-mail do operador indisponível.'
  [[ -f $superadmin_password && ! -L $superadmin_password && -O $superadmin_password &&
    -s $superadmin_password && $(stat -c %a -- "$superadmin_password") == 600 &&
    $(stat -c %s -- "$superadmin_password") -ge 32 ]] ||
    die 'Crie uma senha exclusiva forte do SUS Analytics em operator-password com modo 0600 antes da instalação.'
  previous_mount=()
  if [[ $previous_auth == "$SUS_ANALYTICS_STATE_DIR"/superadmin-*.json && -f $previous_auth && ! -L $previous_auth ]]; then
    previous_mount+=(--mount "type=bind,source=$previous_auth,target=/run/previous-verifier,readonly")
  fi
  pending_auth=$(mktemp -- "$SUS_ANALYTICS_STATE_DIR/.superadmin-XXXXXXXX")
  docker run --rm -i --pull never --network none --user "$SUS_ANALYTICS_UID:$SUS_ANALYTICS_GID" \
    --cap-drop ALL --security-opt no-new-privileges \
    --mount "type=bind,source=$superadmin_email,target=/run/operator-email,readonly" \
    --mount "type=bind,source=$superadmin_password,target=/run/operator-password,readonly" \
    --mount "type=bind,source=$PWD/apps/backend/local/operator-auth.ts,target=/operator-auth.mts,readonly" \
    "${previous_mount[@]}" "$image" node --input-type=module >"$pending_auth" <<'NODE'
import { existsSync } from "node:fs";
import { buildOperatorVerifier } from "/operator-auth.mts";
try {
  const previous = existsSync("/run/previous-verifier") ? "/run/previous-verifier" : undefined;
  const verifier = await buildOperatorVerifier("/run/operator-email", "/run/operator-password", previous);
  process.stdout.write(JSON.stringify(verifier) + "\n");
} catch {
  process.stderr.write("Não foi possível preparar o acesso do superadmin. Confira o formato e a leitura dos arquivos privados.\n");
  process.exitCode = 1;
}
NODE
  verifier_id=$(sha256sum "$pending_auth" | cut -c1-24)
  export SUS_ANALYTICS_AUTH_FILE="$SUS_ANALYTICS_STATE_DIR/superadmin-$verifier_id.json"
  if [[ -e $SUS_ANALYTICS_AUTH_FILE ]]; then
    [[ -f $SUS_ANALYTICS_AUTH_FILE && ! -L $SUS_ANALYTICS_AUTH_FILE && -O $SUS_ANALYTICS_AUTH_FILE &&
      $(stat -c %a -- "$SUS_ANALYTICS_AUTH_FILE") == 600 ]] || die 'Verificador local com permissões inválidas.'
    cmp -s -- "$pending_auth" "$SUS_ANALYTICS_AUTH_FILE" || die 'Verificador local inconsistente.'
    rm -f -- "$pending_auth"
  else
    [[ ! -L $SUS_ANALYTICS_AUTH_FILE ]] || die 'Verificador local inválido.'
    mv -T -- "$pending_auth" "$SUS_ANALYTICS_AUTH_FILE"
    owned_auth="$SUS_ANALYTICS_AUTH_FILE"
  fi
  pending_auth=
fi

# Réplica do PEC (hot standby, somente leitura): o responsável pelo banco fornece a conta de leitura e as
# concessões vêm da origem. O painel não cria conta nem concede nada; só confere as permissões efetivas.
if docker inspect "$pec" --format '{{json .Config.Cmd}}' | grep -q '/run/pec-standby/standby.conf'; then
  replica_password=${SUS_PEC_REPLICA_PASSWORD_FILE:-$HOME/.config/dm-infra/pec223-replica254/reader.password}
  [[ -f $replica_password && ! -L $replica_password && -O $replica_password && -s $replica_password &&
    $(stat -c %a -- "$replica_password") == 600 ]] || die 'A senha da conta de leitura da réplica do PEC precisa ser um arquivo local do operador com modo 0600.'
  export SUS_PEC_USER=pec254_esus_reader SUS_PEC_PASSWORD_FILE=$replica_password
  if [[ ${SUS_ANALYTICS_SKIP_PERMS_SYNC:-0} != 1 ]]; then
    SUS_PEC_REPLICA=1 SUS_PEC_ROLE=$SUS_PEC_USER bash docker/sync-pec-permissions.sh
  fi
else
  password_file="$SUS_ANALYTICS_STATE_DIR/pec-password"
  [[ ! -L $password_file ]] || die 'A senha do PEC precisa estar em um arquivo local regular.'
  [[ ! -e $password_file || ( -f $password_file && -O $password_file && $(stat -c %a -- "$password_file") == 600 ) ]] ||
    die 'A senha do PEC precisa pertencer ao operador com modo 0600.'
  if [[ ! -s $password_file ]]; then
    ( set -o noclobber; openssl rand -hex 32 >"$password_file" )
  fi
  read -r db_password <"$password_file"
  [[ $db_password =~ ^[0-9a-f]{64}$ ]] || die 'A configuração privada do PEC é inválida.'

  if [[ ${SUS_ANALYTICS_SKIP_PERMS_SYNC:-0} != 1 ]]; then
    # Provision the local role before applying the confirmed SELECT policy and catalog.
    {
      printf "\\set password '%s'\n" "$db_password"
      cat <<'SQL'
BEGIN READ WRITE;
SELECT pg_advisory_xact_lock(1984132054);
DO $role$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_roles WHERE rolname = 'sus_analytics_web_anton254'
    AND shobj_description(oid, 'pg_authid') IS DISTINCT FROM 'DM Saúde SUS Analytics Web on Anton-254'
  ) THEN
    RAISE EXCEPTION 'A conta PEC já existe e pertence a outra instalação';
  END IF;
END
$role$;
SELECT format(
  'CREATE ROLE sus_analytics_web_anton254 LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS NOINHERIT CONNECTION LIMIT 4 PASSWORD %L',
  :'password'
)
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'sus_analytics_web_anton254') \gexec
COMMENT ON ROLE sus_analytics_web_anton254 IS 'DM Saúde SUS Analytics Web on Anton-254';
ALTER ROLE sus_analytics_web_anton254 IN DATABASE esus SET default_transaction_read_only = on;
GRANT CONNECT ON DATABASE esus TO sus_analytics_web_anton254;
GRANT USAGE ON SCHEMA public TO sus_analytics_web_anton254;
SQL
      cat <<'SQL'
DO $permissions$
BEGIN
  -- PostgreSQL 9.6 has a public schema grant shared by other local clients.
  -- The application executes every source query in a read-only transaction.
  IF has_database_privilege('sus_analytics_web_anton254', 'esus', 'CREATE') THEN
    RAISE EXCEPTION 'A conta do painel pode criar schemas na cópia PEC. Revise as concessões com o responsável pelo banco.';
  END IF;
END
$permissions$;
COMMIT;
SQL
    } | docker exec -i "$pec" psql -X -U postgres -d esus -qAt -v ON_ERROR_STOP=1 >/dev/null
    bash docker/sync-pec-permissions.sh
  fi
  unset db_password
  export SUS_PEC_USER=sus_analytics_web_anton254 SUS_PEC_PASSWORD_FILE=$password_file
fi

build_full_release() {
  local target_vol=$1 available
  available=$(df -B1 --output=avail "$scratch_mount" | tail -1)
  (( available >= 4 * 1024 * 1024 * 1024 )) || die 'Espaço insuficiente no ADATA para compilar (são necessários 4 GiB).'
  scratch_volume "$target_vol" pec-runtime
  owned_release=true
  build_cache="$project_name-build-cache-$$"
  scratch_volume "$build_cache" disposable-build-cache
  printf '%s\n' 'Compilando o painel PEC dentro do Docker.'
  printf '%s\0' "${files[@]}" | tar --null -T - -cf - | docker run --rm -i --pull never \
    --label "com.dm.application=$project_name" \
    --mount "type=volume,source=$target_vol,target=/app,volume-nocopy" \
    --mount "type=volume,source=$build_cache,target=/cache,volume-nocopy" \
    --env HOME=/cache --env COREPACK_HOME=/cache/corepack \
    --workdir /app "$image" sh -euc '
      umask 022
      tar -xf -
      corepack pnpm install --frozen-lockfile --reporter=append-only --store-dir=/cache/pnpm --package-import-method=copy
      corepack pnpm exec tsc -p docker/tsconfig.pec-local.json --incremental false
      corepack pnpm exec vite build --config docker/vite.pec-local.ts
      corepack pnpm exec esbuild apps/backend/local/index.ts --bundle --packages=external --platform=node --format=esm --outfile=dist/pec-local.js
      test -s dist/pec-local.js && test -s dist/public/index.html
    '
  scratch_remove "$build_cache"
  build_cache=
}

build_artifact_only() {
  local base_vol=$1 art_vol=$2 available
  available=$(df -B1 --output=avail "$scratch_mount" | tail -1)
  (( available >= 512 * 1024 * 1024 )) || die 'Espaço insuficiente no ADATA para compilar o artefato (são necessários 512 MiB).'
  scratch_volume "$art_vol" pec-dist
  owned_artifact=true
  build_cache="$project_name-build-cache-$$"
  scratch_volume "$build_cache" disposable-build-cache
  printf '%s\n' "Compilando artefato /app/dist ($art_vol) no ADATA."
  printf '%s\0' "${files[@]}" | tar --null -T - -cf - | docker run --rm -i --pull never \
    --label "com.dm.application=$project_name" \
    --mount "type=volume,source=$base_vol,target=/deps,readonly" \
    --mount "type=volume,source=$art_vol,target=/out,volume-nocopy" \
    --mount "type=volume,source=$build_cache,target=/work,volume-nocopy" \
    --workdir /work "$image" sh -euc '
      umask 022
      tar -xf -
      mkdir node_modules
      for dep in /deps/node_modules/* /deps/node_modules/.bin; do ln -s "$dep" node_modules/; done
      ./node_modules/.bin/tsc -p docker/tsconfig.pec-local.json --incremental false
      ./node_modules/.bin/vite build --config docker/vite.pec-local.ts
      ./node_modules/.bin/esbuild apps/backend/local/index.ts --bundle --packages=external --platform=node --format=esm --outfile=dist/pec-local.js
      test -s dist/pec-local.js && test -s dist/public/index.html
      test "$(du -sm dist | cut -f1)" -le 16
      cp -a dist/. /out/
      find /out -type f -exec chmod 644 {} +
      find /out -type d -exec chmod 755 {} +
    '
  scratch_remove "$build_cache"
  build_cache=
}

if [[ ${SUS_ANALYTICS_ROLLBACK:-0} != 1 ]]; then
  if [[ -n ${SUS_ANALYTICS_ARTIFACT_VOLUME:-} ]]; then
    if [[ ${SUS_MIGRATE_ARTIFACT_TO_ADATA:-1} == 1 ]]; then
      migrate_artifact_to_adata "$SUS_ANALYTICS_ARTIFACT_VOLUME"
    fi
    validate_artifact_volume "$SUS_ANALYTICS_ARTIFACT_VOLUME"
    export SUS_ANALYTICS_ARTIFACT_VOLUME
    if [[ -n ${SUS_ANALYTICS_BASE_VOLUME:-} ]]; then
      validate_release_volume "$SUS_ANALYTICS_BASE_VOLUME"
      lockfile_matches_volume "$SUS_ANALYTICS_BASE_VOLUME" || die 'O volume base informado difere de pnpm-lock.yaml.'
      export SUS_ANALYTICS_APP_VOLUME="$SUS_ANALYTICS_BASE_VOLUME"
    elif [[ -n $previous ]] && docker volume inspect "$previous" >/dev/null 2>&1 && lockfile_matches_volume "$previous"; then
      validate_release_volume "$previous"
      export SUS_ANALYTICS_APP_VOLUME="$previous"
    else
      export SUS_ANALYTICS_APP_VOLUME="$project_name-release-$fingerprint"
      if ! docker volume inspect "$SUS_ANALYTICS_APP_VOLUME" >/dev/null 2>&1; then
        build_full_release "$SUS_ANALYTICS_APP_VOLUME"
      else
        validate_release_volume "$SUS_ANALYTICS_APP_VOLUME"
      fi
    fi
  elif [[ ${SUS_ANALYTICS_ARTIFACT_ONLY:-0} == 1 ]]; then
    compatible_base=
    if [[ -n ${SUS_ANALYTICS_BASE_VOLUME:-} ]]; then
      validate_release_volume "$SUS_ANALYTICS_BASE_VOLUME"
      lockfile_matches_volume "$SUS_ANALYTICS_BASE_VOLUME" || die 'O volume base informado difere de pnpm-lock.yaml.'
      compatible_base="$SUS_ANALYTICS_BASE_VOLUME"
    elif [[ -n $previous ]] && docker volume inspect "$previous" >/dev/null 2>&1 && lockfile_matches_volume "$previous"; then
      validate_release_volume "$previous"
      compatible_base="$previous"
    fi
    if [[ -n $compatible_base ]]; then
      export SUS_ANALYTICS_APP_VOLUME="$compatible_base"
      art_fp=$(
        { printf '%s\n' "$image_id" storage=adata mode=artifact; printf '%s\0' "${files[@]}" | xargs -0 sha256sum; } |
          sha256sum | cut -c 1-20
      )
      export SUS_ANALYTICS_ARTIFACT_VOLUME="$project_name-artifact-$art_fp"
      if ! docker volume inspect "$SUS_ANALYTICS_ARTIFACT_VOLUME" >/dev/null 2>&1; then
        build_artifact_only "$SUS_ANALYTICS_APP_VOLUME" "$SUS_ANALYTICS_ARTIFACT_VOLUME"
      else
        validate_artifact_volume "$SUS_ANALYTICS_ARTIFACT_VOLUME"
      fi
    else
      unset SUS_ANALYTICS_ARTIFACT_VOLUME
      export SUS_ANALYTICS_APP_VOLUME="$project_name-release-$fingerprint"
      if ! docker volume inspect "$SUS_ANALYTICS_APP_VOLUME" >/dev/null 2>&1; then
        build_full_release "$SUS_ANALYTICS_APP_VOLUME"
      else
        validate_release_volume "$SUS_ANALYTICS_APP_VOLUME"
      fi
    fi
  else
    unset SUS_ANALYTICS_ARTIFACT_VOLUME
    export SUS_ANALYTICS_APP_VOLUME="$project_name-release-$fingerprint"
    if ! docker volume inspect "$SUS_ANALYTICS_APP_VOLUME" >/dev/null 2>&1; then
      build_full_release "$SUS_ANALYTICS_APP_VOLUME"
    else
      validate_release_volume "$SUS_ANALYTICS_APP_VOLUME"
    fi
  fi
fi

private_compose="$SUS_ANALYTICS_STATE_DIR/deda-compose.yml"
build_compose_cmd() {
  local use_artifact=${1:-0}
  compose=(docker compose -p "$project_name" -f docker/compose.yml)
  if [[ -e $private_compose ]]; then
    [[ -f $private_compose && ! -L $private_compose && -O $private_compose &&
      $(stat -c %a -- "$private_compose") == 600 ]] || die 'Configuração local da Deda inválida.'
    compose+=(-f "$private_compose")
  fi
  if [[ $use_artifact == 1 ]]; then
    compose+=(-f docker/compose.artifact.yml)
  fi
}

write_manifest() {
  local ts_slug rel_short art_short manifest_base rel_storage art_storage dist_mount dist_target
  ts_slug=$(date -u +%Y%m%dT%H%M%SZ)
  rel_short=${SUS_ANALYTICS_APP_VOLUME##*-}
  rel_short=${rel_short:0:8}
  if [[ -n ${SUS_ANALYTICS_ARTIFACT_VOLUME:-} ]]; then
    art_short=${SUS_ANALYTICS_ARTIFACT_VOLUME##*-}
    art_short="-${art_short:0:8}"
  else
    art_short=""
  fi
  manifest_base="$scratch_root/manifests/${ts_slug}-${rel_short}${art_short}"
  manifest_path="${manifest_base}.json"
  manifest_sha_path="${manifest_path}.sha256"

  rel_storage=$(volume_storage_kind "$SUS_ANALYTICS_APP_VOLUME")
  if [[ -n ${SUS_ANALYTICS_ARTIFACT_VOLUME:-} ]]; then
    art_storage=$(volume_storage_kind "$SUS_ANALYTICS_ARTIFACT_VOLUME")
    dist_mount="type=volume,source=$SUS_ANALYTICS_ARTIFACT_VOLUME,target=/dist,readonly"
    dist_target="/dist"
  else
    art_storage=""
    dist_mount="type=volume,source=$SUS_ANALYTICS_APP_VOLUME,target=/app,readonly"
    dist_target="/app/dist"
  fi

  local compose_base_sha compose_art_sha dist_hashes
  compose_base_sha=$(sha256sum docker/compose.yml | cut -d' ' -f1)
  compose_art_sha=$(sha256sum docker/compose.artifact.yml | cut -d' ' -f1)
  dist_hashes=$(docker run --rm --pull never --network none --mount "$dist_mount" "$image" \
    sh -euc "cd '$dist_target' && find . -type f -print0 | sort -z | xargs -0 sha256sum")

  printf '%s\n' "$dist_hashes" | docker run --rm -i --pull never --network none --user "$SUS_ANALYTICS_UID:$SUS_ANALYTICS_GID" \
    -e MANIFEST_TS="$(date -u +%Y-%m-%dT%H:%M:%SZ)" \
    -e MANIFEST_PROJECT="$project_name" \
    -e MANIFEST_GIT_HEAD="$git_head" \
    -e MANIFEST_GIT_BRANCH="$git_branch" \
    -e MANIFEST_GIT_DIRTY="$git_dirty" \
    -e MANIFEST_SOURCE_SHA="$source_tree_sha256" \
    -e MANIFEST_ARTIFACT_SOURCE_REV="$artifact_source_rev" \
    -e MANIFEST_BASE_IMAGE="$image" \
    -e MANIFEST_BASE_IMAGE_ID="$image_id" \
    -e MANIFEST_BASE_IMAGE_DIGEST="$image_repo_digest" \
    -e MANIFEST_RELEASE_VOL="$SUS_ANALYTICS_APP_VOLUME" \
    -e MANIFEST_RELEASE_STORAGE="$rel_storage" \
    -e MANIFEST_ARTIFACT_VOL="${SUS_ANALYTICS_ARTIFACT_VOLUME:-}" \
    -e MANIFEST_ARTIFACT_STORAGE="$art_storage" \
    -e MANIFEST_COMPOSE_BASE_SHA="$compose_base_sha" \
    -e MANIFEST_COMPOSE_ART_SHA="$compose_art_sha" \
    "$image" node --input-type=module -e '
import { readFileSync } from "node:fs";
const raw = readFileSync(0, "utf8");
const distSha256 = raw
  .split("\n")
  .map(line => line.trim())
  .filter(Boolean)
  .map(line => {
    const idx = line.indexOf("  ");
    return idx > 0 ? { path: line.slice(idx + 2), sha256: line.slice(0, idx) } : null;
  })
  .filter(Boolean);
const composeFiles = [{ path: "docker/compose.yml", sha256: process.env.MANIFEST_COMPOSE_BASE_SHA }];
if (process.env.MANIFEST_ARTIFACT_VOL) {
  composeFiles.push({ path: "docker/compose.artifact.yml", sha256: process.env.MANIFEST_COMPOSE_ART_SHA });
}
const manifest = {
  schema: "sus-analytics-web.runtime-manifest.v1",
  timestamp_utc: process.env.MANIFEST_TS,
  project_name: process.env.MANIFEST_PROJECT,
  git_head: process.env.MANIFEST_GIT_HEAD,
  git_branch: process.env.MANIFEST_GIT_BRANCH,
  git_dirty: Number.parseInt(process.env.MANIFEST_GIT_DIRTY ?? "0", 10),
  source_tree_sha256: process.env.MANIFEST_SOURCE_SHA,
  artifact_source_rev: process.env.MANIFEST_ARTIFACT_SOURCE_REV || null,
  base_image: process.env.MANIFEST_BASE_IMAGE,
  base_image_id: process.env.MANIFEST_BASE_IMAGE_ID,
  base_image_repo_digest: process.env.MANIFEST_BASE_IMAGE_DIGEST || null,
  release_volume: process.env.MANIFEST_RELEASE_VOL,
  release_storage: process.env.MANIFEST_RELEASE_STORAGE,
  artifact_volume: process.env.MANIFEST_ARTIFACT_VOL || null,
  artifact_storage: process.env.MANIFEST_ARTIFACT_STORAGE || null,
  compose_files: composeFiles,
  dist_sha256: distSha256,
};
process.stdout.write(JSON.stringify(manifest, null, 2) + "\n");
' >"$manifest_path"
  chmod 0644 -- "$manifest_path"
  (cd -- "$scratch_root/manifests" && sha256sum "${manifest_path##*/}") >"$manifest_sha_path"
  chmod 0644 -- "$manifest_sha_path"
  owned_manifest="$manifest_path"
  owned_manifest_sha="$manifest_sha_path"
  export SUS_BUILD_MANIFEST_SHA256
  SUS_BUILD_MANIFEST_SHA256=$(cut -d' ' -f1 <"$manifest_sha_path")
}

manifest_path=
write_manifest

if [[ -n ${SUS_ANALYTICS_ARTIFACT_VOLUME:-} ]]; then
  build_compose_cmd 1
else
  build_compose_cmd 0
fi

previous_address=$("${compose[@]}" port app 3000 2>/dev/null || :)
previous_port=${previous_address##*:}

legacy_container=sus-analytics-web-app-1
legacy_active=false
if [[ $project_name == sus-analytics-web-anton254 ]]; then
  legacy_identity=$(docker inspect "$legacy_container" --format '{{index .Config.Labels "com.docker.compose.project"}}|{{index .Config.Labels "com.docker.compose.project.config_files"}}|{{.State.Running}}' 2>/dev/null || :)
  if [[ $legacy_identity == "sus-analytics-web|$PWD/docker/compose.yml|true" ]]; then
    docker stop "$legacy_container" >/dev/null
    legacy_active=true
  fi
fi

if ! "${compose[@]}" up -d --wait --wait-timeout 85; then
  # Se o deploy trouxe uma credencial nova, manter seu verificador mesmo ao voltar o código.
  fallback_auth=$SUS_ANALYTICS_AUTH_FILE
  fallback_restored=0
  owned_auth=
  if [[ $previous =~ ^$project_name-release-[0-9a-f]{20}$ && -r $fallback_auth ]] &&
      docker volume inspect "$previous" >/dev/null 2>&1; then
    if [[ -n $previous_artifact ]]; then
      build_compose_cmd 1
      if SUS_ANALYTICS_PORT="${previous_port:-${SUS_ANALYTICS_PORT:-}}" \
        SUS_ANALYTICS_APP_VOLUME="$previous" SUS_ANALYTICS_AUTH_FILE="$fallback_auth" \
        SUS_ANALYTICS_ARTIFACT_VOLUME="$previous_artifact" "${compose[@]}" up -d --wait --wait-timeout 85; then
        fallback_restored=1
      else
        printf '%s\n' 'A versão anterior também ficou indisponível.' >&2
      fi
    else
      build_compose_cmd 0
      unset SUS_ANALYTICS_ARTIFACT_VOLUME
      if SUS_ANALYTICS_PORT="${previous_port:-${SUS_ANALYTICS_PORT:-}}" \
        SUS_ANALYTICS_APP_VOLUME="$previous" SUS_ANALYTICS_AUTH_FILE="$fallback_auth" \
        "${compose[@]}" up -d --wait --wait-timeout 85; then
        fallback_restored=1
      else
        printf '%s\n' 'A versão anterior também ficou indisponível.' >&2
      fi
    fi
  elif [[ $previous != "$SUS_ANALYTICS_APP_VOLUME" || $previous_artifact != "${SUS_ANALYTICS_ARTIFACT_VOLUME:-}" ]]; then
    "${compose[@]}" rm --stop --force app
    if $legacy_active && [[ $fallback_auth == "$previous_auth" ]]; then docker start "$legacy_container" >/dev/null; fi
  fi
  if [[ $fallback_restored == 1 && $previous_auth != "$fallback_auth" ]]; then
    # A recuperação de código só é durável se o registro ativo também apontar
    # para o verificador novo. Não deixar a próxima reversão remontar o antigo.
    fallback_record=$(mktemp -- "$SUS_ANALYTICS_STATE_DIR/.active-release-XXXXXXXX")
    printf '%s\n%s\n%s\n%s\n' "$previous" "$fallback_auth" "$previous_artifact" "$previous_manifest" >"$fallback_record"
    mv -T -- "$fallback_record" "$previous_release"
    fallback_record=
  elif [[ $fallback_restored != 1 && $previous_auth != "$fallback_auth" ]]; then
    # Um erro anterior à recriação pode ter deixado o processo antigo saudável,
    # ainda aceitando a senha exposta. Falhar fechado até corrigir a rotação.
    mounted_auth=$(docker inspect "$project_name-app-1" --format \
      '{{range .Mounts}}{{if eq .Destination "/run/secrets/operator_login"}}{{.Source}}{{end}}{{end}}' 2>/dev/null || :)
    if [[ $mounted_auth == "$previous_auth" ]]; then
      docker stop "$project_name-app-1" >/dev/null ||
        die 'A rotação falhou e o container antigo precisa ser parado manualmente para bloquear a senha exposta.'
      printf '%s\n' 'O container anterior foi parado para não reativar a senha exposta.' >&2
    fi
  fi
  die 'A aplicação não confirmou a conexão com o PEC local.'
fi
owned_release=false
owned_artifact=false
owned_auth=
owned_manifest=
owned_manifest_sha=

deployment_record=$(mktemp -- "$SUS_ANALYTICS_STATE_DIR/.active-release-XXXXXXXX")
printf '%s\n%s\n%s\n%s\n' "$SUS_ANALYTICS_APP_VOLUME" "$SUS_ANALYTICS_AUTH_FILE" "${SUS_ANALYTICS_ARTIFACT_VOLUME:-}" "$manifest_path" >"$deployment_record"
mv -T -- "$deployment_record" "$previous_release"
deployment_record=

if [[ -n ${SUS_ANALYTICS_ARTIFACT_VOLUME:-} ]]; then
  artifact_record=$(mktemp -- "$SUS_ANALYTICS_STATE_DIR/.active-artifact-XXXXXXXX")
  printf '%s\n' "$SUS_ANALYTICS_ARTIFACT_VOLUME" >"$artifact_record"
  mv -T -- "$artifact_record" "$SUS_ANALYTICS_STATE_DIR/active-artifact"
  artifact_record=
else
  rm -f -- "$SUS_ANALYTICS_STATE_DIR/active-artifact"
fi

# A versão que acabou de sair fica guardada para rollback (uma só); a que estava guardada antes é removida quando não está mais em uso.
if [[ $previous =~ ^$project_name-release-[0-9a-f]{20}$ ]] &&
   [[ $previous != "$SUS_ANALYTICS_APP_VOLUME" || $previous_artifact != "${SUS_ANALYTICS_ARTIFACT_VOLUME:-}" || $previous_auth != "$SUS_ANALYTICS_AUTH_FILE" ]] &&
   [[ $(docker volume inspect "$previous" --format '{{index .Labels "com.dm.purpose"}}' 2>/dev/null || :) == pec-runtime ]]; then
  old_rollback=()
  [[ -r $rollback_record ]] && mapfile -t old_rollback <"$rollback_record"
  rollback_tmp=$(mktemp -- "$SUS_ANALYTICS_STATE_DIR/.rollback-release-XXXXXXXX")
  printf '%s\n%s\n%s\n%s\n' "$previous" "$previous_auth" "$previous_artifact" "$previous_manifest" >"$rollback_tmp"
  mv -T -- "$rollback_tmp" "$rollback_record"
  if [[ ${old_rollback[0]:-} =~ ^$project_name-release-[0-9a-f]{20}$ && ${old_rollback[0]} != "$SUS_ANALYTICS_APP_VOLUME" && ${old_rollback[0]} != "$previous" ]] &&
     [[ $(docker volume inspect "${old_rollback[0]}" --format '{{index .Labels "com.dm.purpose"}}' 2>/dev/null || :) == pec-runtime ]]; then
    scratch_remove "${old_rollback[0]}" 2>/dev/null || printf '%s\n' 'A versão guardada mais antiga foi preservada.' >&2
  fi
  if [[ -n ${old_rollback[2]:-} && ${old_rollback[2]} =~ ^$project_name-artifact-[0-9a-f]{20}$ && ${old_rollback[2]} != "${SUS_ANALYTICS_ARTIFACT_VOLUME:-}" && ${old_rollback[2]} != "$previous_artifact" ]] &&
     [[ $(docker volume inspect "${old_rollback[2]}" --format '{{index .Labels "com.dm.purpose"}}' 2>/dev/null || :) == pec-dist ]]; then
    scratch_remove "${old_rollback[2]}" 2>/dev/null || printf '%s\n' 'O artefato guardado mais antigo foi preservado.' >&2
  fi
  if [[ ${old_rollback[1]:-} == "$SUS_ANALYTICS_STATE_DIR"/superadmin-*.json && ${old_rollback[1]} != "$SUS_ANALYTICS_AUTH_FILE" && ${old_rollback[1]} != "$previous_auth" ]]; then
    rm -f -- "${old_rollback[1]}"
  fi
fi
address=$("${compose[@]}" port app 3000)
printf 'Aplicação: http://%s/login\n' "$address"
