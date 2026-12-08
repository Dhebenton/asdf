#!/usr/bin/env bash
# Force a broken staging release, then exercise the installed rollback helper.
set -Eeuo pipefail
[[ $EUID -eq 0 ]] || { echo 'Run as root.' >&2; exit 1; }
source /usr/local/sbin/etr-enquiries-deploy
base=/opt/etr-enquiries/staging
service=etr-enquiries@staging.service
port=3101
exec 9>/run/lock/etr-enquiries-deploy.lock
flock -n 9 || { echo 'A deployment is already running.' >&2; exit 1; }
[[ ! -e "$base/pending" && -L "$base/current" ]] || { echo 'Staging is not ready for a rollback test.' >&2; exit 1; }
previous=$(readlink "$base/current")
digest=${previous##*/}
[[ "$previous" == "$base/releases/"* && "$digest" =~ ^[0-9a-f]{64}$ ]] || exit 1
healthy "$digest" healthz || { echo 'Current staging release is unhealthy.' >&2; exit 1; }
bad_digest=$(printf '%064d' 0)
bad="$base/releases/$bad_digest"
[[ ! -e "$bad" ]] || { echo 'Rollback test directory already exists.' >&2; exit 1; }
install -d -m 0755 "$bad" "$bad/backend"
printf '%s\n' "throw Error('Intentional staging rollback test');" > "$bad/backend/server.mjs"
cleanup_test() {
  result=$?
  trap - EXIT
  if [[ -f "$base/pending" ]]; then
    systemctl reset-failed "$service" || true
    restore || { echo 'Automatic restoration failed; pending record retained.' >&2; exit 1; }
  fi
  rm -rf -- "$bad"
  exit "$result"
}
trap cleanup_test EXIT
begin_switch "$bad"
systemctl restart "$service" || true
sleep 2
if healthy "$bad_digest" healthz; then echo 'Broken release unexpectedly passed health.' >&2; exit 1; fi
systemctl reset-failed "$service" || true
restore
healthy "$digest" readyz
echo 'Staging rollback restored the previous release and passed readiness.'
