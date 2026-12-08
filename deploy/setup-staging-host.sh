#!/usr/bin/env bash
# Review and run as root only after approving the staging Nginx changes.
set -Eeuo pipefail
umask 077

host=staging.46-62-221-145.sslip.io
site=/etc/nginx/sites-available/etr-enquiries-staging
enabled=/etc/nginx/sites-enabled/etr-enquiries-staging
zone=/etc/nginx/conf.d/etr-enquiries-staging-limit.conf
webroot=/var/lib/etr-enquiries-acme
backup_dir=/var/backups/etr-enquiries

[[ $EUID -eq 0 ]] || { echo 'Run as root.' >&2; exit 1; }
for path in "$site" "$enabled" "$zone" "$webroot" "/etc/letsencrypt/live/$host"; do
  [[ ! -e "$path" && ! -L "$path" ]] || { echo "Already exists: $path" >&2; exit 1; }
done
for command in nginx certbot systemctl tar; do command -v "$command" >/dev/null; done
nginx -t
if nginx -T 2>/dev/null | grep -F "$host" >/dev/null; then
  echo 'The staging hostname already appears in Nginx configuration.' >&2
  exit 1
fi
install -d -o root -g root -m 0700 "$backup_dir"
backup=$(mktemp "$backup_dir/nginx-before-staging-XXXXXXXX.tar.gz")
tar -C /etc -czf "$backup" nginx
echo "Nginx backup: $backup"

applied=0
rollback() {
  local result=$?
  trap - EXIT
  if (( result != 0 && applied )); then
    rm -f -- "$enabled" "$site" "$zone"
    if nginx -t && systemctl reload nginx; then
      echo 'Staging Nginx changes rolled back.' >&2
    else
      echo "Nginx rollback validation failed; backup: $backup" >&2
    fi
  fi
  exit "$result"
}
trap rollback EXIT

install -d -o root -g root -m 0755 "$webroot"
applied=1
cat > "$site" <<'NGINX'
server {
    listen 80;
    server_name staging.46-62-221-145.sslip.io;
    location ^~ /.well-known/acme-challenge/ { root /var/lib/etr-enquiries-acme; }
    location / { return 404; }
}
NGINX
ln -s "$site" "$enabled"
nginx -t
systemctl reload nginx

certbot certonly --webroot -w "$webroot" -d "$host" --cert-name "$host" --non-interactive --keep-until-expiring

cat > "$zone" <<'NGINX'
limit_req_zone $binary_remote_addr zone=etr_enquiries_staging:1m rate=5r/m;
NGINX
cat > "$site" <<'NGINX'
server {
    listen 80;
    server_name staging.46-62-221-145.sslip.io;
    location ^~ /.well-known/acme-challenge/ { root /var/lib/etr-enquiries-acme; }
    location / { return 404; }
}
server {
    listen 443 ssl;
    server_name staging.46-62-221-145.sslip.io;
    ssl_certificate /etc/letsencrypt/live/staging.46-62-221-145.sslip.io/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/staging.46-62-221-145.sslip.io/privkey.pem;
    include /etc/letsencrypt/options-ssl-nginx.conf;
    ssl_dhparam /etc/letsencrypt/ssl-dhparams.pem;
    allow 127.0.0.1;
    deny all;
    location = /api/enquiries {
        limit_req zone=etr_enquiries_staging burst=5 nodelay;
        limit_req_status 429;
        client_max_body_size 32k;
        client_body_timeout 15s;
        proxy_connect_timeout 3s;
        proxy_read_timeout 20s;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header Host $host;
        proxy_pass http://127.0.0.1:3101;
    }
    location / { return 404; }
}
NGINX
nginx -t
systemctl reload nginx
applied=0
echo 'Staging hostname configured. HTTPS access is restricted to localhost.'
