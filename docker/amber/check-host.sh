#!/usr/bin/env bash
set -euo pipefail

if [[ $(uname -s) != Linux || $(uname -m) != x86_64 ]]; then
  echo 'This Amber candidate requires Linux x86_64.' >&2
  exit 1
fi

host=$(docker context inspect --format '{{ (index .Endpoints "docker").Host }}')
if [[ $host != unix://* || ${DOCKER_HOST:-unix://} != unix://* || -n ${BUILDKIT_HOST:-} ]]; then
  echo 'Use a local Docker socket. Remote builds and deployments are disabled.' >&2
  exit 1
fi

docker info --format '{{.ServerVersion}}' >/dev/null
docker compose version >/dev/null
