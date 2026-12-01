// node gen.js <dir>: writes <dir>/js/<case>.bjd with bjd and <case>.json, its canonical form
'use strict';
const fs = require('fs');
const path = require('path');
const bjd = require('../../dist/bjdata.cjs');
const { canon } = require('./canon.js');

const dir = path.join(process.argv[2], 'js');
fs.mkdirSync(dir, { recursive: true });

const json = {
    int: 1, neg: -70000, big: 4294967296, ints: [0, 255, 256, 65535, 65536, -1, -128, -129, -32769, -2147483649],
    float: 1.1, specials: [NaN, Infinity, -Infinity], str: 'héllo 世界', empty: '', c: 'x',
    t: true, f: false, nul: null, nested: [[[1], [2], [3]], null, false, { a: { b: { c: [] } } }], eobj: {}, earr: [],
    long: 'z'.repeat(70000)
};
const recs = [];
for (let i = 0; i < 12; i++) {
    recs.push({ id: i * 1000, x: i / 7, ok: i % 3 === 0, kind: ['a', 'bb', 'ccc'][i % 3], name: 'name-' + i * i, p: { u: i, v: -i }, rgb: [i, 2 * i, 3 * i] });
}
const cases = {
    json: [json, {}],
    json_count: [json, { count: true }],
    json_sorted: [json, { sortKeys: true }],
    // (pybj writes subnormal numbers as [H] and -0 as [d]: values without a byte-for-byte twin)
    floats: [{ small: 5e-324, negz: -0, tiny: 2.2e-308, huge: 1.7e308 }, {}],
    json_f32: [{ a: 1.5, b: 0.1, c: [0.25, 1e40] }, { float32: true }],
    typed: [{
        i8: new Int8Array([-128, 127]), u8: new Uint8Array([0, 255]), i16: new Int16Array([-32768, 32767]),
        u16: new Uint16Array([65535]), i32: new Int32Array([-2147483648]), u32: new Uint32Array([4294967295]),
        i64: new BigInt64Array([-9223372036854775808n, 1n]), u64: new BigUint64Array([18446744073709551615n]),
        f32: new Float32Array([1.5, -0.25]), f64: new Float64Array([Math.PI, -1e300]), e: new Float64Array(0)
    }, {}],
    packed: [{ m: [[1, 2, 3], [4, 5, 6]], f: [[0.5, 1], [2, 3]], cube: [[[1, -1], [2, -2]], [[3, -3], [4, -4]]], v: [1, 2, 300] }, { pack: true }],
    ndobj: [{
        r: { _ArrayType_: 'single', _ArraySize_: [2, 3], _ArrayData_: new Float32Array([1, 2, 3, 4, 5, 6]) },
        c: { _ArrayType_: 'int32', _ArraySize_: [2, 3], _ArrayOrder_: 'column', _ArrayData_: new Int32Array([1, 4, 2, 5, 3, 6]) },
        h: { _ArrayType_: 'half', _ArraySize_: [2, 2], _ArrayData_: new Float32Array([0.5, 1, -2, 65504]) }
    }, {}],
    soa_row: [recs, { soa: 'row' }],
    soa_col: [recs, { soa: 'col' }],
    soa_dict: [Array.from({ length: 10 }, (_, i) => ({ k: ['x', 'y'][i % 2], n: i })), { soa: 'col' }],
    hp_ext: [[new bjd.HighPrec('3.14159265358979323846264338327950288'), bjd.Extension.fromUUID('550e8400-e29b-41d4-a716-446655440000'),
        new bjd.Extension(300, Uint8Array.from([1, 2, 3])), 123456789012345678901234567890n], {}],
    bigendian: [json, { endian: 'big' }],
    bytes: [{ b: new Uint8Array([1, 2, 3]).buffer }, {}]
};
for (const [name, [value, opts]] of Object.entries(cases)) {
    const b = bjd.dumpb(value, opts);
    fs.writeFileSync(path.join(dir, name + '.bjd'), b);
    const back = bjd.loadb(b, { endian: opts.endian });
    fs.writeFileSync(path.join(dir, name + '.json'), JSON.stringify({ opts, value: canon(back, bjd) }));
}
console.log('wrote ' + Object.keys(cases).length + ' cases to ' + dir);
