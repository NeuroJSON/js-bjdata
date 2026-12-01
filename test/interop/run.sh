#!/bin/sh
# sh test/interop/run.sh: bjd against pybj in both directions (pybj from PYBJ, a checkout, or the
# installed bjdata module); the files go to $OUT (default /tmp/bjd_interop)
set -e
here=$(cd "$(dirname "$0")" && pwd)
out=${OUT:-/tmp/bjd_interop}
mkdir -p "$out"
node "$here/gen.js" "$out"
python3 "$here/pybj_check.py" write "$out"
node "$here/read.js" "$out"
python3 "$here/pybj_check.py" check "$out"
