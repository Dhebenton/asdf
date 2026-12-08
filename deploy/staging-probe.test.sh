#!/usr/bin/env bash
set -Eeuo pipefail
source "$(dirname "$0")/etr-enquiries-deploy.sh"
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
target=staging
port=3101
probe_address=127.0.0.1
curl() {
  local output= last=
  while (($#)); do
    case "$1" in --output) output=$2; shift ;; esac
    last=$1
    shift
  done
  [[ "$last" == http://127.0.0.1:3101/api/enquiries ]]
  printf '%s' '{"code":"invalid_key"}' > "$output"
  printf 400
}
check_proxy staging.example.com
probe_address=192.0.2.1
if check_proxy staging.example.com; then echo 'Non-local staging probe was accepted.' >&2; exit 1; fi
echo 'Staging probe checks passed.'
