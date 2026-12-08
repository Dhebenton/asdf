#!/usr/bin/env bash
# Run as root from a reviewed checkout. This prepares staging without starting it.
set -euo pipefail
umask 077

[[ $EUID -eq 0 ]] || { echo 'Run as root.' >&2; exit 1; }
cd -- "$(dirname -- "$0")/.."

for path in /etc/etr-enquiries /var/backups/etr-enquiries /usr/local/sbin/etr-enquiries-deploy /etc/systemd/system/etr-enquiries@.service /etc/sudoers.d/etr-enquiries-stage; do
  [[ ! -e "$path" && ! -L "$path" ]] || { echo "Already exists: $path" >&2; exit 1; }
done
id etr-deploy-stage >/dev/null
! id etr-enquiries-staging >/dev/null 2>&1 || { echo 'Service user already exists.' >&2; exit 1; }
[[ -x /usr/bin/node ]] && /usr/bin/node -e "require('node:sqlite')" >/dev/null
for command in python3 flock timeout curl visudo systemctl; do command -v "$command" >/dev/null; done
bash -n deploy/etr-enquiries-deploy.sh

sudoers=$(mktemp)
trap 'rm -f -- "$sudoers"' EXIT
printf '%s\n' 'etr-deploy-stage ALL=(root) NOPASSWD: /usr/local/sbin/etr-enquiries-deploy staging' > "$sudoers"
visudo -cf "$sudoers"
visudo -c

useradd --system --user-group --no-create-home --shell /usr/sbin/nologin etr-enquiries-staging
install -d -o root -g root -m 0700 /etc/etr-enquiries /var/backups/etr-enquiries
install -o root -g root -m 0755 deploy/etr-enquiries-deploy.sh /usr/local/sbin/etr-enquiries-deploy
install -o root -g root -m 0644 deploy/systemd/etr-enquiries@.service /etc/systemd/system/etr-enquiries@.service
install -o root -g root -m 0440 "$sudoers" /etc/sudoers.d/etr-enquiries-stage
if ! visudo -c; then
  rm -f /etc/sudoers.d/etr-enquiries-stage
  echo 'Sudoers validation failed. Staging sudo rule removed.' >&2
  exit 1
fi
systemctl daemon-reload
echo 'Staging service files installed. Configuration, credentials and deployment remain.'
