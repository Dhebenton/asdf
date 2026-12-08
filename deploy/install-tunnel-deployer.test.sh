#!/usr/bin/env bash
set -euo pipefail
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
mkdir -p "$tmp/project/deploy" "$tmp/bin" "$tmp/sbin" "$tmp/etc" "$tmp/backups"
printf '%s\n' '#!/bin/sh' 'echo original' > "$tmp/sbin/etr-enquiries-deploy"
printf '%s\n' '#!/bin/sh' 'echo updated' > "$tmp/project/deploy/etr-enquiries-deploy.sh"
original=$(sha256sum "$tmp/sbin/etr-enquiries-deploy" | cut -d' ' -f1)
python3 - "$tmp" "$original" <<'PY'
from pathlib import Path
import sys
base, original = sys.argv[1:]
text = Path('deploy/install-tunnel-deployer.sh').read_text()
text = text.replace('[[ $EUID -eq 0 ]]', 'true')
text = text.replace('/usr/local/sbin/', base + '/sbin/')
text = text.replace('/etc/etr-enquiries/', base + '/etc/')
text = text.replace('/var/backups/etr-enquiries', base + '/backups')
text = text.replace('-o root -g root ', '')
text = text.replace('76f1f0f166d5baab9071856cadbe3d8e66f1b9b6886e695e028ceb874b63ffe1', original)
Path(base, 'project/deploy/install-tunnel-deployer.sh').write_text(text)
PY
cat > "$tmp/bin/mv" <<'SH'
#!/usr/bin/env bash
/bin/mv "$@"
if [[ ! -e "$TEST_MARKER" ]]; then touch "$TEST_MARKER"; exit 1; fi
SH
chmod +x "$tmp/bin/mv"
export TEST_MARKER="$tmp/mv-failed"
if PATH="$tmp/bin:$PATH" bash "$tmp/project/deploy/install-tunnel-deployer.sh"; then
  echo 'Injected failure was not detected.' >&2
  exit 1
fi
[[ $(sha256sum "$tmp/sbin/etr-enquiries-deploy" | cut -d' ' -f1) == "$original" ]]
[[ ! -e "$tmp/etc/staging.probe" ]]
backup=$(find "$tmp/backups" -type f -name 'deploy-helper-*' -print -quit)
[[ -n "$backup" ]] && cmp -s "$backup" "$tmp/sbin/etr-enquiries-deploy"
echo 'Helper backup and rollback checks passed.'
