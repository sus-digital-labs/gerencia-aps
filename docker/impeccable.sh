#!/usr/bin/env bash
# Motor da skill Impeccable (detector e contexto) só em Docker: sem rede, usuário não-root, raiz e projeto somente leitura.
# O binário fica fora do repositório, no cache de ferramentas do host, conferido pelo SHA-256 fixado na skill.
# Uso: bash docker/impeccable.sh detect --json apps/frontend/src
set -euo pipefail
repo=$(cd "$(dirname "$0")/.." && pwd)
skill="$repo/.claude/skills/impeccable"
version=$(tr -d '[:space:]' < "$skill/scripts/VERSION")
engine=${IMPECCABLE_ENGINE:-/home/anton/.cache/dm/impeccable/bin/$version/impeccable}
expected=$(awk -v v="$version" '$1==v && $2=="impeccable-linux-x64" {print $3}' "$skill/scripts/engine-checksums.txt")
[[ -x $engine ]] || { echo "Motor $version ausente em $engine. Baixe impeccable-linux-x64 da release engine-v$version e confira o SHA-256 $expected." >&2; exit 2; }
[[ $(sha256sum "$engine" | cut -d' ' -f1) == "$expected" ]] || { echo "SHA-256 do motor não confere com engine-checksums.txt; não executo." >&2; exit 2; }
# Imagem fixada por digest (node:24-bookworm-slim de 24/11/2026): o motor é estático e só usa a imagem como chão mínimo.
image=${IMPECCABLE_IMAGE:-node@sha256:873f586f3794f52281bd039bf02c048a0be08fde619338f9941bad1eb6b34530}
# Sem socket do Docker, sem segredos: só o motor e o repositório, ambos somente leitura. Arquivos e pastas com cara de
# segredo (.env reais, chaves, pastas "secrets", arquivos *password*/*token*) são cobertos antes de montar, para o
# detector nunca lê-los.
masks=()
while IFS= read -r -d '' found; do
  rel=${found#"$repo"/}
  if [[ -d $found ]]; then masks+=(--tmpfs "/work/$rel:ro,size=1k"); else masks+=(-v "/dev/null:/work/$rel:ro"); fi
done < <(find "$repo" \( -path "$repo/node_modules" -o -path "$repo/.git" -o -path "$repo/dist" \) -prune -o \
  \( -type d -name secrets -print0 -prune \) -o \( -type f \( -name '.env' -o -name '.env.*' -o -name '*.env' -o -name '*.pem' -o -name '*.key' \
  -o -iname '*password*' -o -iname '*secret*' -o -iname '*token*' -o -iname '*credential*' \) ! -name '.env.example' ! -name '*.ts' ! -name '*.tsx' ! -name '*.yml' -print0 \))
# Telemetria desligada de forma explícita, além do isolamento de rede (que já impede qualquer envio).
exec docker run --rm --network none --user "$(id -u):$(id -g)" --read-only --tmpfs /tmp:rw,size=256m \
  --cap-drop ALL --security-opt no-new-privileges \
  -e HOME=/tmp -e IMPECCABLE_HOME=/tmp/.impeccable -e IMPECCABLE_NO_TELEMETRY=1 -e DO_NOT_TRACK=1 \
  -e IMPECCABLE_BIN=/opt/impeccable/impeccable -e IMPECCABLE_SKILL_DIR=/work/.claude/skills/impeccable \
  -v "$engine":/opt/impeccable/impeccable:ro -v "$repo":/work:ro "${masks[@]}" -w /work "$image" \
  /opt/impeccable/impeccable "$@"
