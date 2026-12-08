#!/usr/bin/env bash
# Install as root-owned /usr/local/sbin/etr-enquiries-deploy.
set -Eeuo pipefail
umask 077

point_to() {
  ln -sfn -- "$1" "$base/current.next"
  mv -Tf -- "$base/current.next" "$base/current"
}

healthy() {
  local expected=$1 endpoint=$2
  systemctl is-active --quiet "$service" &&
    curl --fail --silent --max-time 30 "http://127.0.0.1:$port/$endpoint" |
      python3 -c 'import json,sys; d=json.load(sys.stdin); sys.exit(not (d.get("ok") is True and d.get("release")==sys.argv[1]))' "$expected" 2>/dev/null
}

wait_health() {
  local i
  for i in {1..15}; do
    if healthy "$1" healthz; then return 0; fi
    sleep 1
  done
  return 1
}

check_proxy() {
  local host status url
  host=$1
  if [[ "$target" == staging ]]; then
    [[ "$probe_address" == 127.0.0.1 ]] || return 1
    url="http://127.0.0.1:$port/api/enquiries"
  else
    url="https://$host/api/enquiries"
  fi
  local -a resolve=()
  if [[ "$target" == production ]]; then resolve=(--resolve "$host:443:$probe_address"); fi
  status=$(curl --silent --show-error --max-time 10 "${resolve[@]}" \
    --output "$work/probe.json" --write-out '%{http_code}' \
    -H "Origin: https://$host" -H 'Content-Type: application/json' --data '{}' "$url") &&
    [[ "$status" == 400 ]] &&
    python3 -c 'import json,sys; sys.exit(json.load(open(sys.argv[1])).get("code")!="invalid_key")' "$work/probe.json"
}

restore() {
  local previous
  previous=$(cat "$base/pending") || return 1
  if [[ -z "$previous" ]]; then
    systemctl stop "$service" && rm -f -- "$base/current" "$base/pending"
    return
  fi
  [[ "$previous" == "$base/releases/"* && "${previous##*/}" =~ ^[0-9a-f]{64}$ && -d "$previous" ]] || return 1
  point_to "$previous" && systemctl restart "$service" && wait_health "${previous##*/}" && rm -f -- "$base/pending"
}

begin_switch() {
  local previous=''
  if [[ -L "$base/current" ]]; then
    previous=$(readlink "$base/current")
    [[ "$previous" == "$base/releases/"* && "${previous##*/}" =~ ^[0-9a-f]{64}$ && -d "$previous" ]] || return 1
  elif [[ -e "$base/current" ]]; then
    return 1
  fi
  printf '%s\n' "$previous" > "$base/pending.next"
  mv -Tf -- "$base/pending.next" "$base/pending"
  point_to "$1"
}

cleanup() {
  local rc=$?
  trap - EXIT HUP INT TERM
  if [[ -f "$base/pending" ]]; then
    echo 'Incomplete deploy; restoring the preceding release.' >&2
    if restore; then echo 'Rollback verified.' >&2; else echo 'Rollback failed; pending recovery record retained.' >&2; fi
    rc=1
  fi
  rm -rf -- "$work"
  exit "$rc"
}

prune_releases() {
  local entry kept=0
  while read -r entry; do
    [[ "$entry" =~ ^[0-9a-f]{64}$ ]] || continue
    if [[ "$entry" == "$digest" || "$entry" == "$last_digest" ]]; then continue; fi
    if (( kept < 3 )); then kept=$((kept + 1)); else rm -rf -- "$base/releases/$entry"; fi
  done < <(find "$base/releases" -maxdepth 1 -mindepth 1 -type d -printf '%T@ %f\n' | sort -rn | cut -d' ' -f2)
}

main() {
  [[ "$EUID" == 0 && $# == 1 && ( "$1" == staging || "$1" == production ) ]] || exit 2
  target=$1
  config=/etc/etr-enquiries
  deploy_root=/opt/etr-enquiries
  base="$deploy_root/$target"
  service="etr-enquiries@$target.service"
  case "$target" in staging) port=3101 ;; production) port=3102 ;; esac

  [[ -f "$config/$target.env" && -f "$config/$target.token" && -f "$config/$target.probe" &&
     -f /etc/systemd/system/etr-enquiries@.service ]] || { echo 'Initial setup is incomplete.' >&2; exit 1; }
  read -r probe_host probe_address < "$config/$target.probe"
  [[ "$probe_host" =~ ^[a-zA-Z0-9][a-zA-Z0-9.-]+$ && "$probe_address" =~ ^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+$ ]]
  work=$(mktemp -d /var/tmp/etr-deploy.XXXXXXXX)
  trap 'rm -rf -- "$work"' EXIT
  if [[ "$target" == staging ]]; then
    timeout 30s head -c 1048577 > "$work/backend.tar"
    [[ $(stat -c %s "$work/backend.tar") -le 1048576 ]] || { echo 'Archive too large.' >&2; exit 1; }
    digest=$(sha256sum "$work/backend.tar" | cut -d' ' -f1)
  else
    timeout 15s head -c 66 > "$work/approval"
    digest=$(cat "$work/approval")
    [[ $(stat -c %s "$work/approval") == 65 && "$digest" =~ ^[0-9a-f]{64}$ ]] || exit 2
  fi

  exec 9>/run/lock/etr-enquiries-deploy.lock
  flock -n 9 || { echo 'A deployment is already running.' >&2; exit 1; }
  trap cleanup EXIT
  trap 'exit 1' HUP INT TERM
  install -d -m 755 "$base" "$base/releases"
  if [[ -f "$base/pending" ]]; then
    restore || { echo 'Previous deployment recovery failed.' >&2; exit 1; }
  fi
  [[ $(df -Pk "$base" | awk 'END {print $4}') -ge 65536 ]] || { echo 'Insufficient free disk space.' >&2; exit 1; }

  if [[ "$target" == production ]]; then
    stage_base="$deploy_root/staging"
    [[ ! -e "$stage_base/pending" &&
       "$(readlink "$stage_base/current")" == "$stage_base/releases/$digest" &&
       -f "$config/approved-staging-sha256" && "$(cat "$config/approved-staging-sha256")" == "$digest" ]] ||
      { echo 'The requested release is not the active, approved staging release.' >&2; exit 1; }
    cp -- "$stage_base/staged-backend.tar" "$work/backend.tar"
    [[ "$(sha256sum "$work/backend.tar" | cut -d' ' -f1)" == "$digest" ]] || exit 1
  fi

  # Use an uncompressed archive with exactly two plain files. Install only validated bytes.
  mkdir "$work/extracted"
  python3 -I - "$work/backend.tar" "$work/extracted" <<'PY'
import pathlib, sys, tarfile
archive, dest = sys.argv[1:]
allowed = {'backend/app.mjs', 'backend/server.mjs'}
with tarfile.open(archive, 'r:') as tar:
    members = tar.getmembers()
    if len(members) != 2 or {m.name for m in members} != allowed or any(
        m.type not in (tarfile.REGTYPE, tarfile.AREGTYPE) or not 1 <= m.size <= 500000 for m in members
    ):
        raise SystemExit('Invalid deployment archive')
    for member in members:
        path = pathlib.Path(dest, member.name)
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(tar.extractfile(member).read())
PY
  /usr/bin/node --check "$work/extracted/backend/app.mjs"
  /usr/bin/node --check "$work/extracted/backend/server.mjs"
  release="$base/releases/$digest"
  if [[ ! -d "$release" ]]; then
    install -d -m 755 "$base/release.next" "$base/release.next/backend"
    install -m 644 "$work/extracted/backend/"*.mjs "$base/release.next/backend/"
    mv -T -- "$base/release.next" "$release"
  fi

  if [[ "$target" == staging ]]; then rm -f -- "$config/approved-staging-sha256"; fi
  begin_switch "$release"
  systemctl restart "$service"
  wait_health "$digest"
  healthy "$digest" readyz
  check_proxy "$probe_host"
  previous=$(cat "$base/pending")
  last_digest="${previous##*/}"
  if [[ "$target" == staging ]]; then
    install -m 600 "$work/backend.tar" "$base/staged-backend.next"
    mv -Tf -- "$base/staged-backend.next" "$base/staged-backend.tar"
  fi
  mv -Tf -- "$base/pending" "$base/previous-release"
  prune_releases
  printf 'Deployed %s. Release SHA-256: %s\n' "$target" "$digest"
}

if [[ "${BASH_SOURCE[0]}" == "$0" ]]; then main "$@"; fi
