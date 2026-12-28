#!/usr/bin/env bash
# Opens every note of a vault without a window, times it, and proves that nothing in the vault changed.
#   tools/open-all.sh VAULT
set -euo pipefail
[ $# = 1 ] && [ -d "$1" ] || { echo "usage: open-all.sh VAULT" >&2; exit 2; }
root=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
# Names, sizes, times and contents of everything in the vault.
state() {
    python3 - "$1" <<'PY'
import hashlib, os, sys
for folder, _, files in sorted(os.walk(sys.argv[1])):
    for path in [folder] + [os.path.join(folder, f) for f in sorted(files)]:
        i = os.lstat(path)
        body = hashlib.sha256(open(path, "rb").read()).hexdigest() if os.path.isfile(path) else ""
        print(path, i.st_size, i.st_mtime_ns, oct(i.st_mode), body)
PY
}
before=$(state "$1")
"$root/bin/bloodstone" "$1" --check --size 1920x1080
[ "$before" = "$(state "$1")" ] || { echo "open-all: the vault changed!" >&2; exit 1; }
echo "ok: nothing in the vault changed"
