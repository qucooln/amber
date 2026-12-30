#!/usr/bin/env bash
set -euo pipefail

if [[ $# != 1 || $1 != /* || -e $1 || -L $1 ]]; then
  echo 'Usage: bash install.sh /absolute/path/to/new-amber-directory (must not exist)' >&2
  exit 1
fi

root=$(cd "$(dirname "$0")" && pwd -P)
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT

bash "$root/docker/amber/package.sh" "$work/kit"
bash "$work/kit/install.sh" "$1"
