#!/usr/bin/env bash
set -euo pipefail

cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.."
[[ -z ${DOCKER_HOST:-} && $(docker context show) == default ]]
[[ -z ${SUS_QA_BROWSER_FOCUS:-} || $SUS_QA_BROWSER_FOCUS == nominal-freshness ||
  $SUS_QA_BROWSER_FOCUS == territorial-result || $SUS_QA_BROWSER_FOCUS == migration ]] ||
  { echo "SUS_QA_BROWSER_FOCUS must be nominal-freshness, territorial-result or migration." >&2; exit 1; }
[[ -z ${SUS_QA_SOURCE_REV:-} || $SUS_QA_SOURCE_REV == HEAD ]] ||
  { echo "SUS_QA_SOURCE_REV must be HEAD when set." >&2; exit 1; }
deps_mount=()
if [[ -n ${SUS_ANALYTICS_DEPS_BIND:-} ]]; then
  # Reuse an existing checkout cache read-only when the deployed release has a different lockfile.
  [[ $(realpath -e -- "$SUS_ANALYTICS_DEPS_BIND") == "$PWD" &&
    -f $SUS_ANALYTICS_DEPS_BIND/node_modules/.pnpm/lock.yaml ]] ||
    { echo "SUS_ANALYTICS_DEPS_BIND must point to this checkout with installed dependencies." >&2; exit 1; }
  cmp -s pnpm-lock.yaml "$SUS_ANALYTICS_DEPS_BIND/node_modules/.pnpm/lock.yaml" ||
    { echo "The checkout dependency cache differs from pnpm-lock.yaml." >&2; exit 1; }
  deps_mount=(--mount "type=bind,source=$SUS_ANALYTICS_DEPS_BIND,target=/deps,readonly")
else
  runtime=${SUS_ANALYTICS_DEPS_VOLUME:-$(docker inspect --format '{{range .Mounts}}{{if eq .Destination "/app"}}{{.Name}}{{end}}{{end}}' sus-analytics-web-anton254-app-1)}
  docker volume inspect "$runtime" >/dev/null
  deps_mount=(--mount "type=volume,source=$runtime,target=/deps,readonly")
fi
available=$(df -B1 --output=avail / | tail -1)
release_mount=()
release_mode=none
# Artefato isolado reutiliza node_modules do volume imutável. Banco e compilação
# ficam em tmpfs, os logs são limitados e a saída compilada tem teto de 16 MiB.
peak_mib=128
if [[ -n ${SUS_ANALYTICS_RELEASE_VOLUME:-} ]]; then
  [[ -z ${SUS_ANALYTICS_ARTIFACT_VOLUME:-} ]]
  [[ $SUS_ANALYTICS_RELEASE_VOLUME =~ ^sus-analytics-web-anton254-release-[0-9a-f]{20}$ ]]
  [[ $(docker volume inspect "$SUS_ANALYTICS_RELEASE_VOLUME" --format '{{index .Labels "com.dm.purpose"}}') == pec-runtime ]]
  [[ -z $(docker ps -aq --filter "volume=$SUS_ANALYTICS_RELEASE_VOLUME") ]]
  release_mount+=(--mount "type=volume,source=$SUS_ANALYTICS_RELEASE_VOLUME,target=/release,volume-nocopy")
  release_mode=full
  peak_mib=1024
elif [[ -n ${SUS_ANALYTICS_ARTIFACT_VOLUME:-} ]]; then
  [[ $SUS_ANALYTICS_ARTIFACT_VOLUME =~ ^sus-analytics-web-anton254-artifact-[0-9a-f]{20}$ ]]
  [[ $(docker volume inspect "$SUS_ANALYTICS_ARTIFACT_VOLUME" --format '{{index .Labels "com.dm.purpose"}}') == pec-dist ]]
  [[ -z $(docker ps -aq --filter "volume=$SUS_ANALYTICS_ARTIFACT_VOLUME") ]]
  release_mount+=(--mount "type=volume,source=$SUS_ANALYTICS_ARTIFACT_VOLUME,target=/release,volume-nocopy")
  release_mode=artifact
fi
(( available >= (64 * 1024 + peak_mib) * 1024 * 1024 )) ||
  { echo "O gate exige a reserva de 64 GiB e ${peak_mib} MiB de pico no Kingston." >&2; exit 1; }

# Detector de interface da skill Impeccable (motor só em Docker, sem rede). Baseline atual: zero achados; um achado
# novo reprova o gate. Sem o motor instalado, o gate falha: etapa que não roda não conta como aprovada. Para um
# diagnóstico parcial consciente, SUS_IMPECCABLE_OPTIONAL=1 registra NOT_RUN e segue (o resultado não vale como gate completo).
if bash docker/impeccable.sh engine-probe >/dev/null 2>&1; then
  bash docker/impeccable.sh detect --quiet apps/frontend/src || { echo "Detector Impeccable encontrou anti-padrões em apps/frontend/src." >&2; exit 1; }
  echo "PASS detector Impeccable: zero anti-padrões em apps/frontend/src"
elif [[ ${SUS_IMPECCABLE_OPTIONAL:-0} == 1 ]]; then
  echo "NOT_RUN detector Impeccable: motor ausente neste host (SUS_IMPECCABLE_OPTIONAL=1; gate incompleto, veja docs/impeccable/README.md)"
else
  echo "FAIL detector Impeccable: motor ausente neste host; instale conforme docs/impeccable/README.md ou use SUS_IMPECCABLE_OPTIONAL=1 para um diagnóstico parcial." >&2
  exit 1
fi

# Capturas da critique Impeccable (opcional): SUS_QA_SHOTS=1 SUS_QA_SHOTS_DIR=<pasta do host> grava PNGs de telas sintéticas.
shots_mount=()
if [[ ${SUS_QA_SHOTS:-0} == 1 ]]; then
  [[ -n ${SUS_QA_SHOTS_DIR:-} && -d $SUS_QA_SHOTS_DIR ]] || { echo "Defina SUS_QA_SHOTS_DIR com uma pasta existente." >&2; exit 1; }
  shots_mount=(--mount "type=bind,source=$SUS_QA_SHOTS_DIR,target=/shots")
fi
job="sus-analytics-web-qa-$$"
database="$job-db"
fixture_password=$(openssl rand -hex 24)
docker network create --internal "$job" >/dev/null
cleanup() {
  for resource in "$job-app" "$database"; do
    if docker container inspect "$resource" >/dev/null 2>&1; then docker rm --force "$resource" >/dev/null; fi
  done
  docker network rm "$job" >/dev/null
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
docker run --rm --detach --pull never --name "$database" --network "$job" --network-alias fixture-pec \
  --cpus 1 --memory 256m --log-driver local --log-opt max-size=2m --log-opt max-file=2 --tmpfs /var/lib/postgresql/data \
  -e POSTGRES_DB=esus -e "POSTGRES_PASSWORD=$fixture_password" postgres:9.6.24 >/dev/null
for (( attempt=1; attempt<=30; attempt++ )); do
  if docker exec "$database" pg_isready -h 127.0.0.1 -U postgres -d esus >/dev/null; then break; fi
  sleep 1
done
docker exec -i "$database" psql -X -U postgres -d esus -q -v ON_ERROR_STOP=1 -v "fixture_password=$fixture_password" < docker/qa/pec-local.sql
docker exec -i "$database" psql -X -U postgres -d esus -q -v ON_ERROR_STOP=1 -c "CREATE DATABASE pg96_test;"

source_tar() {
  if [[ ${SUS_QA_SOURCE_REV:-} == HEAD ]]; then
    # A fonte do candidato vem do commit, preservando o WIP do checkout.
    if git ls-tree -r --name-only HEAD -- apps shared docker/qa | rg '(^|/)\.env[^/]*$|(^|/)secrets(/|$)' >/dev/null; then
      echo 'O commit contém arquivo privado na fonte do QA.' >&2
      return 1
    fi
    git -c core.autocrlf=false archive --format=tar HEAD -- package.json pnpm-lock.yaml tsconfig.json \
      vite.config.ts vitest.config.ts drizzle apps shared docker/tsconfig.pec-local.json \
      docker/vite.pec-local.ts docker/qa/pec-local.mjs docker/qa/lib
  else
    git ls-files -z --cached --others --exclude-standard -- package.json pnpm-lock.yaml tsconfig.json \
      vite.config.ts vitest.config.ts drizzle apps shared docker/tsconfig.pec-local.json \
      docker/vite.pec-local.ts docker/qa/pec-local.mjs docker/qa/lib ':(exclude,glob)**/.env*' |
      sort -zu | tar --null -T - -cf -
  fi
}
source_tar |
  docker run --rm -i --pull never --name "$job-app" --network "$job" --cpus 2 --memory 3g --shm-size 256m \
    --log-driver local --log-opt max-size=2m --log-opt max-file=2 -e "SUS_QA_RELEASE_MODE=$release_mode" \
    -e "SUS_QA_BROWSER_FOCUS=${SUS_QA_BROWSER_FOCUS:-}" \
    "${deps_mount[@]}" "${release_mount[@]}" \
    --tmpfs /work:exec,size=2300m --tmpfs /run/secrets --tmpfs /run/b360 --tmpfs /run/acs-state -w /work \
    "${shots_mount[@]}" -e "SUS_QA_SHOTS=${SUS_QA_SHOTS:-0}" -e "SUS_QA_SHOTS_FULL=${SUS_QA_SHOTS_FULL:-0}" \
    -e "SUS_FIXTURE_PEC_PASSWORD=$fixture_password" -e "SUS_TEST_PG96_URL=postgres://postgres:${fixture_password}@fixture-pec:5432/pg96_test" \
    -e SUS_PEC_HOST=fixture-pec -e SUS_PEC_DATABASE=esus \
    -e SUS_PEC_USER=sus_analytics_web_anton254 \
    mcr.microsoft.com/playwright:v1.59.1-noble sh -euc '
      tar -xf -
      node -e '\''const fs=require("node:fs"); const normalized=p=>fs.readFileSync(p,"utf8").replace(/\r\n/g,"\n"); if(normalized("pnpm-lock.yaml")!==normalized("/deps/pnpm-lock.yaml")) process.exit(1)'\'' ||
        { echo "Dependências do volume diferem do lockfile." >&2; exit 1; }
      printf "SHA256 dos arquivos exercitados: "
      find . -type f -print0 | sort -z | xargs -0 sha256sum | sha256sum
      mkdir node_modules
      for dep in /deps/node_modules/* /deps/node_modules/.bin; do ln -s "$dep" node_modules/; done
      if test "$SUS_QA_BROWSER_FOCUS" != nominal-freshness && test "$SUS_QA_BROWSER_FOCUS" != territorial-result; then
        ./node_modules/.bin/tsc -p docker/tsconfig.pec-local.json --incremental false
        ./node_modules/.bin/vitest run
      fi
      ./node_modules/.bin/vite build --config docker/vite.pec-local.ts
      ./node_modules/.bin/esbuild apps/backend/local/index.ts --bundle --packages=external --platform=node --format=esm --outfile=dist/pec-local.js
      node docker/qa/pec-local.mjs
      if test "$SUS_QA_RELEASE_MODE" = artifact; then
        test -z "$(ls -A /release)"
        test "$(du -sm dist | cut -f1)" -le 16
        cp -a dist/. /release/
        find /release -type f -exec chmod 644 {} +
        find /release -type d -exec chmod 755 {} +
        echo "Artefato validado exportado sem duplicar dependências."
      elif test "$SUS_QA_RELEASE_MODE" = full; then
        test ! -e /release/dist
        cp -a /deps/node_modules /release/
        cp package.json pnpm-lock.yaml /release/
        cp -a dist /release/
        find /release/dist -type f -exec chmod 644 {} +
        find /release/dist -type d -exec chmod 755 {} +
        chmod 644 /release/package.json /release/pnpm-lock.yaml
        echo "Artefato validado exportado para o volume de release."
      fi
    '
