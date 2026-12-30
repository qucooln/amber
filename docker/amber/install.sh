#!/usr/bin/env bash
set -euo pipefail
umask 077

if [[ $# != 1 || $1 != /* || -e $1 || -L $1 ]]; then
  echo 'Usage: bash install.sh /absolute/path/to/new-amber-directory (must not exist)' >&2
  exit 1
fi

target=$1
cd "$(dirname "$0")"
if ! sha256sum COMMIT IMAGE_ID LICENSE README.md amber-server.tar.gz check-host.sh compose.yaml example.env install.sh | cmp -s - SHA256SUMS; then
  echo 'Amber kit verification failed. No installation attempted.' >&2
  exit 1
fi
bash check-host.sh
commit=$(cat COMMIT)
image_id=$(cat IMAGE_ID)
[[ $commit =~ ^[a-f0-9]{40}$ && $image_id =~ ^sha256:[a-f0-9]{64}$ ]]
image="local/amber-server:$commit"

if ! docker image inspect "$image" >/dev/null 2>&1; then
  docker image load -i amber-server.tar.gz
fi
if [[ $(docker image inspect --format '{{.Id}}' "$image") != "$image_id" ]]; then
  echo "Local image conflict for $image. No installation attempted." >&2
  exit 1
fi

project="amber-$(openssl rand -hex 8)"
password=$(openssl rand -hex 32)
mkdir -- "$target"
cp compose.yaml "$target/"
{
  printf 'AMBER_PROJECT=%s\nAMBER_COMMIT=%s\nAMBER_DB_PASSWORD=%s\n' "$project" "$commit" "$password"
  grep -Ev '^AMBER_(PROJECT|COMMIT|DB_PASSWORD)=' example.env
} > "$target/.env"

cd "$target"
for variable in "${!COMPOSE_@}" "${!AMBER_@}"; do
  unset "$variable"
done
docker compose --env-file .env -f compose.yaml config --quiet
docker compose --env-file .env -f compose.yaml up -d --wait --wait-timeout 300
printf 'Amber is ready at http://127.0.0.1:2284\nInstallation directory: %s\n' "$target"
