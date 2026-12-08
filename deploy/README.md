# Pipedrive enquiry integration

The contact and equipment forms submit to the same-origin `/api/enquiries`. The isolated Node service acknowledges after writing to SQLite, then delivers to Pipedrive in the background. It uses exact email matching, reuses an existing contact's organisation when available, and records the submission reference on the deal and note.

Run `node --test backend/*.test.mjs` on Node 22 and `bash deploy/etr-enquiries-deploy.test.sh` on Linux. No Pipedrive credentials are needed. See [setup and operations](GITHUB-ACTIONS-SETUP.md) for staging verification, configuration, rollback, and queue recovery.

The organisation inputs, approved privacy notice, CRM settings and retention period need owner decisions. The workflow ships only the backend. Website cutover and historical Supabase data handling are separate steps.
