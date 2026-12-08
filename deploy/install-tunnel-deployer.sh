#!/usr/bin/env bash
# Installs the reviewed staging tunnel probe in the existing deployment helper.
set -Eeuo pipefail
umask 077
[[ $EUID -eq 0 ]] || { echo 'Run as root.' >&2; exit 1; }
cd -- "$(dirname -- "$0")/.."
helper=/usr/local/sbin/etr-enquiries-deploy
probe=/etc/etr-enquiries/staging.probe
backup_dir=/var/backups/etr-enquiries
[[ -f "$helper" && ! -L "$helper" ]] || { echo 'Existing deployment helper missing.' >&2; exit 1; }
[[ ! -e "$probe" && ! -L "$probe" ]] || { echo 'Staging probe already exists.' >&2; exit 1; }
[[ $(sha256sum "$helper" | cut -d' ' -f1) == 76f1f0f166d5baab9071856cadbe3d8e66f1b9b6886e695e028ceb874b63ffe1 ]] || { echo 'Existing helper differs from the reviewed version.' >&2; exit 1; }
bash -n deploy/etr-enquiries-deploy.sh
install -d -o root -g root -m 0700 "$backup_dir"
backup=$(mktemp "$backup_dir/deploy-helper-XXXXXXXX")
cp -p -- "$helper" "$backup"
cmp -s -- "$helper" "$backup" || { echo 'Helper backup verification failed.' >&2; exit 1; }
temporary=$(mktemp /usr/local/sbin/.etr-enquiries-deploy.XXXXXXXX)
updated=0
cleanup() {
  result=$?
  trap - EXIT HUP INT TERM
  if (( result != 0 )); then
    rm -f -- "$probe"
    if (( updated )); then
      if install -o root -g root -m 0755 "$backup" "$temporary" && mv -Tf -- "$temporary" "$helper" && cmp -s -- "$helper" "$backup"; then
        echo 'Deployment helper restored from backup.' >&2
      else
        echo "Helper restoration failed. Backup: $backup" >&2
      fi
    fi
  fi
  rm -f -- "$temporary"
  exit "$result"
}
trap cleanup EXIT
trap 'exit 1' HUP INT TERM
install -o root -g root -m 0755 deploy/etr-enquiries-deploy.sh "$temporary"
printf '%s\n' 'staging.46-62-221-145.sslip.io 127.0.0.1' > "$probe"
chmod 0600 "$probe"
updated=1
mv -Tf -- "$temporary" "$helper"
cmp -s -- "$helper" deploy/etr-enquiries-deploy.sh
bash -n "$helper"
echo "Staging tunnel deployment probe installed. Helper backup: $backup"
