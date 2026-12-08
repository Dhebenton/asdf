# Manual staging deployment

From a checkout of the `pipedrive` branch, create an archive containing only the backend:

```bash
tar --format=ustar --sort=name --mtime='UTC 1970-01-01' --owner=0 --group=0 --numeric-owner -cf backend.tar backend/app.mjs backend/server.mjs
sha256sum backend.tar
```

Transfer the archive to a new private temporary directory on the server. From that directory, an administrator runs:

```bash
sudo /usr/local/sbin/etr-enquiries-deploy staging < backend.tar
curl -fsS http://127.0.0.1:3101/healthz
curl -fsS http://127.0.0.1:3101/readyz
```

Check that both responses report the archive SHA-256. The helper validates the archive, checks readiness, and restores the previous release on deployment failure. It retains the previous release and does not replace the queue database. Keep the archive and deployment output for review.

Production requires separate approval. Do not invoke the production target or change Nginx without it.
