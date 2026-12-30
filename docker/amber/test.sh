#!/usr/bin/env bash
set -euo pipefail
umask 077

cd "$(dirname "$0")/../.."
for script in install.sh docker/amber/*.sh; do
  bash -n "$script"
done

work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
repo="$work/repo"
kit="$work/kit"
target="$work/new amber"
mkdir -p "$repo/docker/amber" "$repo/server" "$work/bin"
cp install.sh LICENSE "$repo/"
cp docker/amber/{check-host.sh,install.sh,package.sh,example.env,compose.yaml,README.md} "$repo/docker/amber/"
cp server/Dockerfile "$repo/server/"
cd "$repo"

for variable in "${!COMPOSE_@}" "${!AMBER_@}"; do
  unset "$variable"
done
if docker compose version >/dev/null 2>&1; then
  compose=(docker compose)
elif command -v docker-compose >/dev/null; then
  compose=(docker-compose)
else
  echo 'Install Docker Compose v2 to validate the Amber configuration.' >&2
  exit 1
fi

export AMBER_PROJECT=amber-test AMBER_COMMIT=fixture AMBER_DB_PASSWORD=fixture
"${compose[@]}" --env-file docker/amber/example.env -f docker/amber/compose.yaml config --format json > "$work/compose.json"
python3 - "$work/compose.json" <<'PY'
import json
import re
import sys
from pathlib import Path

with open(sys.argv[1]) as source:
    services = json.load(source)["services"]
assert set(services) == {"amber-server", "database", "redis"}
server = services["amber-server"]
assert server["image"] == "local/amber-server:fixture" and server["pull_policy"] == "never"
assert len(server["ports"]) == 1 and server["ports"][0]["host_ip"] == "127.0.0.1"
assert str(server["ports"][0]["published"]) == "2284"
assert server["environment"]["IMMICH_PROJECTS_ROOT"] == "/projects"
projects = next(volume for volume in server["volumes"] if volume["target"] == "/projects")
assert projects["type"] == "bind" and not projects.get("read_only")
assert Path(projects["source"]).resolve() == Path("docker/amber/projects").resolve()
for switch in ("NEW_VERSION_CHECK", "MAP", "MACHINE_LEARNING", "MACHINE_LEARNING_FACIAL_RECOGNITION",
               "MACHINE_LEARNING_CLIP", "MACHINE_LEARNING_OCR"):
    assert server["environment"]["IMMICH_CONFIG_" + switch + "_ENABLED"] == "false"
for name in ("database", "redis"):
    assert not services[name].get("ports") and re.search(r"@sha256:[a-f0-9]{64}$", services[name]["image"])
for service in services.values():
    assert "container_name" not in service
PY
"${compose[@]}" --env-file docker/amber/example.env -f docker/amber/compose.yaml --profile ml config --services | grep -x immich-machine-learning

digest=$(sed -n 's/.*echo "\([0-9a-f]*\)  \/tmp\/jellyfin-ffmpeg8.deb".*/\1/p' server/Dockerfile)
[[ $digest =~ ^[a-f0-9]{64}$ ]]
grep -Fq "$digest" docker/amber/package.sh
sample=$(printf fixture | sha256sum | cut -d ' ' -f 1)
sed "s/$digest/$sample/" docker/amber/package.sh > "$work/package.sh"
mv "$work/package.sh" docker/amber/package.sh
touch .dockerignore .mise .pnpmfile.cjs mise.lock mise.toml package.json pnpm-lock.yaml pnpm-workspace.yaml i18n native packages web
unset GIT_DIR GIT_WORK_TREE GIT_INDEX_FILE
git init --quiet
git add .
git -c user.name=test -c user.email=test@example.invalid -c commit.gpgsign=false commit -qm fixture
commit=$(git rev-parse HEAD)
touch uncommitted

export PATH="$work/bin:$PATH" TRACE="$work/docker.calls"
unset DOCKER_HOST BUILDKIT_HOST
cat > "$work/bin/uname" <<'MOCK'
#!/usr/bin/env bash
case "$1" in
  -s) echo Linux ;;
  -m) echo x86_64 ;;
  *) exit 1 ;;
esac
MOCK
cat > "$work/bin/curl" <<'MOCK'
#!/usr/bin/env bash
printf '%s' "${FFMPEG_FIXTURE:-fixture}" > "${!#}"
MOCK
cat > "$work/bin/docker" <<'MOCK'
#!/usr/bin/env bash
set -eu
printf '%s\n' "$*" >> "$TRACE"
case "$*" in
  'context inspect '*) echo unix:///var/run/docker.sock ;;
  'info '*|'compose version') ;;
  'build --platform linux/amd64 '*) [[ ! -e uncommitted && -f server/n5/jellyfin-ffmpeg8.deb ]] ;;
  'image inspect --format '*) printf 'sha256:%064d\n' "${IMAGE_FIXTURE:-1}" ;;
  'image inspect '*) exit 1 ;;
  'image save local/amber-server:'*) printf image ;;
  'image load -i amber-server.tar.gz') [[ $(gzip -cd amber-server.tar.gz) == image ]] ;;
  'compose --env-file .env -f compose.yaml config --quiet') [[ -f .env && -f compose.yaml ]] ;;
  'compose --env-file .env -f compose.yaml up -d --wait --wait-timeout 300')
    [[ -z ${COMPOSE_FILE:-}${COMPOSE_PROJECT_NAME:-}${COMPOSE_PROFILES:-}${AMBER_COMMIT:-} ]] ;;
  *) exit 1 ;;
esac
MOCK
chmod +x "$work"/bin/*

reject() {
  if "$@" > "$work/failure.log" 2>&1; then
    echo "Unexpected success: $*" >&2
    exit 1
  fi
}

reject bash install.sh relative
reject bash install.sh "$repo"
reject env DOCKER_HOST=ssh://remote bash install.sh "$target"
reject env FFMPEG_FIXTURE=invalid bash install.sh "$target"
[[ ! -e $target && $(grep -c '^build ' "$TRACE") == 0 ]]
bash docker/amber/package.sh "$kit"
reject bash docker/amber/package.sh "$kit"
reject env IMAGE_FIXTURE=2 bash "$kit/install.sh" "$target"
[[ ! -e $target ]]

export COMPOSE_FILE=foreign.yml COMPOSE_PROJECT_NAME=immich COMPOSE_PROFILES=ml
bash "$kit/install.sh" "$target"
grep -Fxq "AMBER_COMMIT=$commit" "$target/.env"
grep -Eq '^AMBER_PROJECT=amber-[a-f0-9]{16}$' "$target/.env"
grep -Eq '^AMBER_DB_PASSWORD=[a-f0-9]{64}$' "$target/.env"
python3 -c 'import os, sys; assert os.stat(sys.argv[1]).st_mode & 0o777 == 0o600' "$target/.env"
cp "$target/.env" "$work/original"
reject bash "$kit/install.sh" "$target"
ln -s "$target" "$work/link"
reject bash "$kit/install.sh" "$work/link"
cmp "$work/original" "$target/.env"
printf tampered >> "$kit/compose.yaml"
reject bash "$kit/install.sh" "$work/other"
[[ ! -e $work/other ]]
bash install.sh "$work/fresh"
[[ $(grep -c ' up -d --wait ' "$TRACE") == 2 ]]
[[ $(grep '^AMBER_PROJECT=' "$target/.env") != "$(grep '^AMBER_PROJECT=' "$work/fresh/.env")" ]]
echo 'Amber Compose validation and simulated package/install tests passed.'
