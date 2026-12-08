#!/usr/bin/env bash
# Exercise release transitions using temporary directories and fake service commands.
set -Eeuo pipefail
source "$(dirname "$0")/etr-enquiries-deploy.sh"
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
base="$tmp/target"
service=test-only
previous_digest=$(printf '%064d' 1)
candidate=$(printf '%064d' 2)
mkdir -p "$base/releases/$previous_digest" "$base/releases/$candidate"
point_to "$base/releases/$previous_digest"
begin_switch "$base/releases/$candidate"
[[ "$(cat "$base/pending")" == "$base/releases/$previous_digest" ]]
[[ "$(readlink "$base/current")" == "$base/releases/$candidate" ]]

restart_works=false
health_works=false
systemctl() {
  [[ "$2" == "$service" ]] || return 9
  if [[ "$1" == stop ]]; then return 0; fi
  [[ "$1" == restart && "$restart_works" == true ]]
}
wait_health() { [[ "$health_works" == true && "$1" == "$previous_digest" ]]; }

if restore; then echo 'Failed rollback was accepted.' >&2; exit 1; fi
[[ -f "$base/pending" ]]
restart_works=true
if restore; then echo 'Unhealthy rollback was accepted.' >&2; exit 1; fi
[[ -f "$base/pending" ]]
health_works=true
restore
[[ ! -e "$base/pending" && "$(readlink "$base/current")" == "$base/releases/$previous_digest" ]]

rm -- "$base/current"
begin_switch "$base/releases/$candidate"
restore
[[ ! -e "$base/current" && ! -e "$base/pending" ]]
echo 'Rollback checks passed.'
