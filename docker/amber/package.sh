#!/usr/bin/env bash
set -euo pipefail
umask 077

if [[ $# != 1 || $1 != /* || -e $1 || -L $1 ]]; then
  echo 'Usage: bash docker/amber/package.sh /absolute/path/to/new-kit-directory (must not exist)' >&2
  exit 1
fi

output=$1
cd "$(dirname "$0")/../.."
bash docker/amber/check-host.sh
commit=$(git rev-parse --verify 'HEAD^{commit}')
image="local/amber-server:$commit"
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT

printf 'Building Amber from Git commit %s. Uncommitted changes are excluded.\n' "$commit"
git archive "$commit" -- .dockerignore .mise .pnpmfile.cjs LICENSE mise.lock mise.toml package.json \
  pnpm-lock.yaml pnpm-workspace.yaml docker/amber i18n native packages server web |
  (umask 022 && tar -xf - -C "$work")
cd "$work"
mkdir -p server/n5
curl -fsSL --retry 3 https://github.com/jellyfin/jellyfin-ffmpeg/releases/download/v8.1.3-1/jellyfin-ffmpeg8_8.1.3-1-trixie_amd64.deb -o server/n5/jellyfin-ffmpeg8.deb
echo 'fbef9f81a53e175194e3f67832618a86111f7bd37197df21a5d748c34289f9c0  server/n5/jellyfin-ffmpeg8.deb' | sha256sum -c -

unset BUILDX_BUILDER
DOCKER_BUILDKIT=1 docker build --platform linux/amd64 -f server/Dockerfile -t "$image" \
  --build-arg "BUILD_ID=amber-${commit:0:12}" --build-arg "BUILD_IMAGE=$image" \
  --build-arg "BUILD_SOURCE_REF=$commit" --build-arg "BUILD_SOURCE_COMMIT=$commit" .

mkdir -- "$output"
cp docker/amber/{install.sh,check-host.sh,compose.yaml,example.env,README.md} LICENSE "$output/"
cd "$output"
printf '%s\n' "$commit" > COMMIT
docker image inspect --format '{{.Id}}' "$image" > IMAGE_ID
docker image save "$image" | gzip -1 > amber-server.tar.gz
sha256sum COMMIT IMAGE_ID LICENSE README.md amber-server.tar.gz check-host.sh compose.yaml example.env install.sh > SHA256SUMS
printf 'Amber installation kit ready at %s\n' "$output"
