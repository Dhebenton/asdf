#!/usr/bin/env bash
# Installs a staging-only test release and starts it on localhost port 3101.
set -euo pipefail
umask 077
[[ $EUID -eq 0 ]] || { echo 'Run as root.' >&2; exit 1; }
cd -- "$(dirname -- "$0")/.."

base=/opt/etr-enquiries/staging
config=/etc/etr-enquiries/staging.env
for path in "$base" "$config"; do
  [[ ! -e "$path" && ! -L "$path" ]] || { echo "Already exists: $path" >&2; exit 1; }
done
[[ -s /etc/etr-enquiries/staging.token ]] || { echo 'Staging token missing.' >&2; exit 1; }
if systemctl is-active --quiet etr-enquiries@staging; then echo 'Staging service already active.' >&2; exit 1; fi
if ss -ltn | awk '{print $4}' | grep -Eq '(^|:)3101$'; then echo 'Port 3101 is in use.' >&2; exit 1; fi
/usr/bin/node --check backend/app.mjs
/usr/bin/node --check backend/server.mjs
command -v setfacl >/dev/null
if [[ ! -d /opt/etr-enquiries ]]; then install -d -o root -g root -m 0700 /opt/etr-enquiries; fi
setfacl -m u:etr-enquiries-staging:--x /opt/etr-enquiries
digest=$(cat backend/app.mjs backend/server.mjs | sha256sum | cut -d' ' -f1)
cleanup() {
  result=$?
  trap - EXIT
  if (( result != 0 )); then
    systemctl stop etr-enquiries@staging || true
    rm -f -- "$config"
    rm -rf -- "$base"
    echo 'Staging setup failed and its new configuration was removed.' >&2
  fi
  exit "$result"
}
trap cleanup EXIT
install -d -o root -g root -m 0755 "$base" "$base/releases" "$base/releases/$digest" "$base/releases/$digest/backend"
install -o root -g root -m 0644 backend/app.mjs backend/server.mjs "$base/releases/$digest/backend/"
ln -s "$base/releases/$digest" "$base/current"
cat > "$config" <<'ENV'
SITE_ORIGIN=https://staging.46-62-221-145.sslip.io
PIPEDRIVE_API_ORIGIN=https://etro.pipedrive.com
DB_PATH=/var/lib/etr-enquiries-staging/submissions.sqlite
PORT=3101
ENQUIRY_RECEIPT_RETENTION_DAYS=7
PIPEDRIVE_PIPELINE_ID=2
PIPEDRIVE_STAGE_ID=7
DEAL_TITLE_PREFIX=[TEST]
PIPEDRIVE_FIELD_MESSAGE=715a509781fd34c141352698e80035fbc723c2b3
PIPEDRIVE_FIELD_PAGE=0a539b3adee1c1d340c377af5d431dd1621774d2
PIPEDRIVE_FIELD_ATTACHMENTS=abb15cd0e43144d56bea926b540ef058c80f4d08
PIPEDRIVE_FIELD_PURCHASING_FOR=dd544ae22975ef8943697339e434ac0a09c20eec
PIPEDRIVE_FIELD_PAYMENT=d98c89fc605297ed0162574bd03c05d0f6c29036
PIPEDRIVE_FORM_TYPE_FIELD=f5523bd044e24af61a24e0be5c099fafc4138be5
PIPEDRIVE_CONTACT_FORM_TYPE_VALUE=Contact Form
PIPEDRIVE_EQUIPMENT_FORM_TYPE_VALUE=Product Enquiry
ENV
chmod 0600 "$config"
systemctl start etr-enquiries@staging
ready=false
for attempt in {1..15}; do
  if curl --fail --silent --max-time 2 http://127.0.0.1:3101/healthz >/dev/null; then ready=true; break; fi
  sleep 1
done
[[ "$ready" == true ]] || { echo 'Staging health check failed.' >&2; exit 1; }
curl --fail --silent --max-time 30 http://127.0.0.1:3101/readyz >/dev/null || { echo 'Pipedrive readiness check failed.' >&2; exit 1; }
trap - EXIT
echo "Staging service started. Release: $digest"
