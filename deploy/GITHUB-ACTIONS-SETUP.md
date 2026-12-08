# Pipedrive deployment and operations

No setup, Nginx reload, or deployment is part of local verification. These steps require explicit deployment authorization, an Ubuntu administrator, and access to GitHub and Pipedrive.

## 1. Confirm the settings

- Identify the actual website deploy process, HTTPS vhosts, certificate paths, SSH port, and trusted proxy/CDN addresses. Inspect Nginx with `sudo nginx -T`, SSH with `sudo sshd -T`, and listeners with `sudo ss -ltnp`. Treat configuration output as private. Check that the selected vhosts have no existing `/api/enquiries` route and ports 3101/3102 are free.
- Choose a staging hostname with valid TLS and restrict staging to authorised testers. Use a separate Pipedrive account, service identity and token. Use synthetic enquiries only.
- Keep Pipedrive's defaults for pipeline, stage, owner and visibility. Confirm the existing source tag field and the identifiers for Contact Form and Product Enquiry. Equipment attachments are selected options. The forms can link an existing contact's organisation, but do not collect an organisation name.
- The owner of the privacy policy must supply a published notice URL and approve the copy on both forms and the retention period. Check controller details, lawful basis, processors, transfers, data access and deletion. Decide how to handle unprocessed enquiries, existing Supabase records, logs, backups and CRM records. Issue alerts and assign an operator before accepting public submissions.

## 2. Install the isolated service

Verify `/usr/bin/node` is an approved Node 22 release with SQLite (`/usr/bin/node -e "require('node:sqlite')"`), and that systemd supports `LoadCredential=`. Verify `python3`, `flock`, `timeout`, `curl`, `sshd`, `sudo` and Nginx. Use the reviewed checkout. Inspect existing paths and back up any file before replacing it. Keep backup directories root-only, use encryption for backups with sensitive data, and apply retention.

```bash
sudo install -d -m 0700 /etc/etr-enquiries /var/backups/etr-enquiries
sudo useradd --system --user-group --no-create-home --shell /usr/sbin/nologin etr-enquiries-staging
sudo useradd --system --user-group --no-create-home --shell /usr/sbin/nologin etr-enquiries-production
sudo useradd --create-home --shell /bin/bash etr-deploy-stage
sudo useradd --create-home --shell /bin/bash etr-deploy-prod
sudo chown root:root /home/etr-deploy-{stage,prod}
sudo chmod 0755 /home/etr-deploy-{stage,prod}
sudo install -o root -g root -m 0755 deploy/etr-enquiries-deploy.sh /usr/local/sbin/etr-enquiries-deploy
sudo install -o root -g root -m 0644 deploy/systemd/etr-enquiries@.service /etc/systemd/system/etr-enquiries@.service
sudo systemctl daemon-reload
```

Install the example as `/etc/etr-enquiries/staging.env` under root, mode `0600`. Set the exact browser origin, tenant API origin and approved receipt retention days. For production use `production.env`, its own domain and CRM tenant, port 3102, and `DB_PATH=/var/lib/etr-enquiries-production/submissions.sqlite`. Configure the source tag once its Pipedrive field details are confirmed.

Obtain the API token from the dedicated Pipedrive account's **Personal preferences → API**. Enter it locally on the server in `/etc/etr-enquiries/staging.token` or `production.token`, root-owned mode `0600`. Use a securely opened editor and store the token as the only line. Do not copy tokens to GitHub, a shell command, or chat. Systemd reads this file as a credential. Verify staging and production have their own database, token, permissions and resource limits.

Create `/etc/etr-enquiries/staging.probe`, root-owned mode `0600`, containing `staging.46-62-221-145.sslip.io 127.0.0.1`. Staging checks the backend over localhost and can be tested through an SSH tunnel. The later production probe contains the production HTTPS hostname and local Nginx address, and validates TLS and the Nginx route.

## 3. Restrict SSH and GitHub

Create separate Ed25519 keys for Actions with `ssh-keygen -t ed25519 -f etr-stage-deploy` and `ssh-keygen -t ed25519 -f etr-prod-deploy`. Use dedicated automation keys usable without an interactive passphrase. Keep each private key in its GitHub environment secret or in approved credential storage during setup.

Create `/etc/ssh/etr-deploy` as root mode `0755`. Create files `etr-deploy-stage` and `etr-deploy-prod` there, root-owned mode `0644`. Put only the corresponding public key in each, prefixed with `restrict`. Install these restrictions in a reviewed SSH configuration location after backing up the files you touch:

```text
Match User etr-deploy-stage,etr-deploy-prod
    AuthenticationMethods publickey
    AuthorizedKeysFile /etc/ssh/etr-deploy/%u
    AuthorizedKeysCommand none
    TrustedUserCAKeys none
    PasswordAuthentication no
    KbdInteractiveAuthentication no
    DisableForwarding yes
    PermitTTY no
    PermitUserRC no
Match User etr-deploy-stage
    ForceCommand sudo -n /usr/local/sbin/etr-enquiries-deploy staging
Match User etr-deploy-prod
    ForceCommand sudo -n /usr/local/sbin/etr-enquiries-deploy production
```

Create a separate sudoers drop-in through `sudo visudo -f /etc/sudoers.d/etr-enquiries-deploy`:

```text
etr-deploy-stage ALL=(root) NOPASSWD: /usr/local/sbin/etr-enquiries-deploy staging
etr-deploy-prod ALL=(root) NOPASSWD: /usr/local/sbin/etr-enquiries-deploy production
```

Check `sudo visudo -c`, `sudo sshd -t`, and `sudo sshd -T -C user=etr-deploy-stage,host=localhost,addr=127.0.0.1` for staging and production before reload. Check the same effective config for a normal administrator. Keep the existing admin session open and verify a second admin login after reloading SSH. Neither deploy account should have other sudo rights. Validate the server's real port and firewall rules before enabling access for Actions.

From the actual server console get the SSH host key fingerprint with `sudo ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub`. Compare it out of band to the fingerprint of the known-host line collected from a trusted machine. Add the verified line to GitHub as `DEPLOY_KNOWN_HOSTS`. Adjust the workflow's SSH port and host key line if SSH is on a nonstandard port.

In GitHub **Settings → Environments**, create `pipedrive-staging` and `pipedrive-production`. Add environment secrets `DEPLOY_SSH_KEY`, `DEPLOY_KNOWN_HOSTS`, and `DEPLOY_SSH_USER`. The respective users are `etr-deploy-stage` and `etr-deploy-prod`. Limit both environments to the protected default branch. Require workflow and backend review; enable production reviewers and prevent self-review if supported. Keep secrets environment-scoped. The workflow file must be reviewed and available on the default branch. The staging job tests code without SSH credentials and uploads only the backend archive. Production sends only a digest to the host.

## 4. Stage and verify

1. Connect the staging backend through an SSH tunnel. Staging requires no Nginx or certificate changes.
2. Run **Actions → Deploy Pipedrive backend → staging**. Record its release digest. The server requires matching local health, CRM tenant and routing checks, and a localhost endpoint response that cannot create a test deal.
3. Deploy the changed website only to staging. Use both forms with synthetic data. Confirm the browser receipt, delivery to the intended contact and deal, the note and equipment options, and tenant-specific settings. Verify retry after reload and simulate the agreed failure and manual recovery paths. Confirm staging traffic cannot reach the production CRM.
4. Verify startup after reboot, service isolation, staging-only SSH authority, and rollback on a mocked failure. Enable the service for reboot using `sudo systemctl enable etr-enquiries@staging` once these pass.

## 5. Production cutover and recovery

After reviewing the stage results, the administrator compares the digest against `sudo readlink /opt/etr-enquiries/staging/current` and writes exactly the approved 64-character digest and newline to `/etc/etr-enquiries/approved-staging-sha256`, root-owned mode `0600`. A later staging switch clears approval. Production promotes the already staged archive, requires the staging release to be active and without an unfinished deploy, and verifies its SHA-256.

Back up and add the production HTTPS Nginx location from `nginx-production.conf` using the same validation procedure. The existing site must still use its old form flow during this step. If any existing route uses `/api/enquiries`, stop and plan the migration before touching it. Run the workflow for **production** with the approved staging digest. Verify both local health and HTTPS through the actual public hostname. Then publish the website changes through its own deploy process and verify both forms immediately with agreed test records. Keep the prior website artifact and Supabase client files available for rollback and cached pages. Retire the old path only after the cutover window and the historical data decision. Enable the service for reboot after verification.

The release helper switches only the selected backend link. A normal failure or interruption restores and checks the previous release. An interrupted or failed rollback leaves a `pending` record in the target directory. Check `systemctl status`, the target's journal, and its `current` symlink. A subsequent deploy attempts to recover the pending record first. On first-install failure, the service is stopped. For manual recovery, use the saved `previous-release` or `pending` under `/opt/etr-enquiries/<target>` and verify health, CRM readiness and HTTPS after restoring it. Do not restore an older queue database just to roll back code. Older code that predates the durable queue is not a compatible backend rollback target. Roll back the website artifact and its Nginx edits independently.

## 6. Queue operations and data retention

Monitor the service journal (held enquiries, retries, process restarts) and queue age, capacity, disk space and backup status. The queue retains the message until delivery or an authorised decision. Completed rows drop the submitted payload and expire after the configured receipt period. SQLite has a 128 MiB database page limit. Budget extra disk space for WAL files and backups. Review held enquiries before capacity is exhausted. Maintain encrypted, consistent SQLite backups with the WAL or use SQLite's backup API. Test restoration and avoid blindly replaying old snapshots. Apply the agreed deletion process also to Pipedrive, historical Supabase records, logs and backups.

Run maintenance as the target service user. For example, on staging:

```bash
sudo -u etr-enquiries-staging /usr/bin/node /opt/etr-enquiries/staging/current/backend/server.mjs status /var/lib/etr-enquiries-staging/submissions.sqlite
```

The same command shape accepts `reconcile <db-path> <reference>` to resume safe checks after resolving a configuration or CRM data issue. State ending in `_sending` means a write may already exist. Check the CRM first by email (person), reference in the deal title and origin ID (deal), or reference in the linked note (note). If you verified the write did not happen, `confirm-absent <db-path> <reference> <person|deal|note>` allows a fresh write. Never use it just because an immediate search returned nothing. An authorised operator may use `forget <db-path> <reference>` for local deletion, with that service stopped and separate CRM and backup deletion handled according to policy. For pre-queue SQLite records, inspect the old `submissions` table separately. Its incomplete rows have no recoverable payload by design of the older service.
