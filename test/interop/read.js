// node read.js <dir>: reads <dir>/py/<case>.bjd (written by pybj) with bjd and writes the canonical
// form to <case>.js.json; prints the cases that fail to decode
'use strict';
const fs = require('fs');
const path = require('path');
const bjd = require('../../dist/bjdata.cjs');
const { canon } = require('./canon.js');

const dir = path.join(process.argv[2], 'py');
let bad = 0;
for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.bjd')).sort()) {
    const opts = f.indexOf('bigendian') >= 0 ? { endian: 'big' } : {};
    try {
        const all = bjd.loadbAll(fs.readFileSync(path.join(dir, f)), opts);
        fs.writeFileSync(path.join(dir, f.replace(/\.bjd$/, '.js.json')), JSON.stringify(all.map((v) => canon(v, bjd))));
    } catch (e) {
        bad++;
        console.log('FAIL ' + f + ': ' + e.message);
    }
}
process.exit(bad ? 1 : 0);
