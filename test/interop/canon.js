// The canonical JSON form of a decoded value, shared with pybj_check.py: objects as
// {"obj": [[key, value], ...]} (key order kept), typed and N-D arrays as {"nd": type, "shape",
// "data" (row-major)}, numbers as JSON numbers ("NaN", "Inf", "-Inf", "-0"; {"big": text} beyond
// 2^53), high-precision numbers as {"H": text}, extensions as {"E": type, "data": hex}
'use strict';
const TYPES = {
    Int8Array: 'int8', Uint8Array: 'uint8', Uint8ClampedArray: 'uint8', Int16Array: 'int16', Uint16Array: 'uint16',
    Int32Array: 'int32', Uint32Array: 'uint32', BigInt64Array: 'int64', BigUint64Array: 'uint64',
    Float32Array: 'single', Float64Array: 'double'
};
const ALIAS = { half: 'single', byte: 'uint8', char: 'uint8' };

function num(x) {
    if (typeof x === 'bigint') {
        return x >= -9007199254740991n && x <= 9007199254740991n ? Number(x) : { big: x.toString() };
    }
    if (Number.isNaN(x)) {
        return 'NaN';
    }
    if (x === Infinity) {
        return 'Inf';
    }
    if (x === -Infinity) {
        return '-Inf';
    }
    if (x === 0 && 1 / x < 0) {
        return '-0';
    }
    return x;
}

function rowMajor(data, shape, order) {
    const n = data.length;
    if (order !== 'F' || shape.length < 2) {
        return Array.from(data, num);
    }
    const out = new Array(n);
    const nd = shape.length;
    const idx = new Array(nd).fill(0);
    for (let c = 0; c < n; c++) {
        // c: the row-major position; its column-major position
        let f = 0, s = 1;
        for (let k = 0; k < nd; k++) {
            f += idx[k] * s;
            s *= shape[k];
        }
        out[c] = num(data[f]);
        for (let k = nd - 1; k >= 0; k--) {
            if (++idx[k] < shape[k]) {
                break;
            }
            idx[k] = 0;
        }
    }
    return out;
}

function canon(v, bjd) {
    if (v === null || v === undefined) {
        return null;
    }
    if (typeof v === 'number' || typeof v === 'bigint') {
        return num(v);
    }
    if (typeof v === 'string' || typeof v === 'boolean') {
        return v;
    }
    if (v instanceof bjd.HighPrec) {
        return { H: v.toString() };
    }
    if (v instanceof bjd.Extension) {
        return { E: v.type, data: Buffer.from(v.data).toString('hex') };
    }
    if (ArrayBuffer.isView(v)) {
        return { nd: TYPES[v.constructor.name], shape: [v.length], data: Array.from(v, num) };
    }
    if (Array.isArray(v)) {
        return v.map((e) => canon(e, bjd));
    }
    if (v._ArrayType_ !== undefined && ArrayBuffer.isView(v._ArrayData_)) {
        const t = String(v._ArrayType_);
        return { nd: ALIAS[t] || t, shape: v._ArraySize_.slice(), data: rowMajor(v._ArrayData_, v._ArraySize_, v._ArrayOrder_ ? 'F' : 'C') };
    }
    return { obj: Object.keys(v).map((k) => [k, canon(v[k], bjd)]) };
}

module.exports = { canon };
