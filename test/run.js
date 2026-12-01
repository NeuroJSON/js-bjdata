// node test/run.js [dist/bjdata.cjs]: unit tests of the decoder and encoder, with the byte
// examples of the BJData specification (https://github.com/NeuroJSON/bjdata)
'use strict';
const assert = require('assert');
const path = require('path');
const bjd = require(path.resolve(process.argv[2] || path.join(__dirname, '..', 'dist', 'bjdata.cjs')));

let pass = 0, fail = 0;
function test(name, f) {
    try {
        f();
        pass++;
    } catch (e) {
        fail++;
        console.log('FAIL ' + name + ': ' + (e && e.stack || e));
    }
}

// bytes from parts: 'ascii text', a byte value, or an array of bytes
function B(...parts) {
    const out = [];
    const add = (p) => {
        if (typeof p === 'string') {
            for (const c of Buffer.from(p, 'utf8')) {
                out.push(c);
            }
        } else if (typeof p === 'number') {
            out.push(p);
        } else {
            for (const c of p) {
                add(c);
            }
        }
    };
    parts.forEach(add);
    return Uint8Array.from(out);
}
const le = (bytes, set) => {
    const b = new Uint8Array(bytes);
    set(new DataView(b.buffer));
    return Array.from(b);
};
const u16 = (x) => le(2, (v) => v.setUint16(0, x, true));
const u32 = (x) => le(4, (v) => v.setUint32(0, x, true));
const i32 = (x) => le(4, (v) => v.setInt32(0, x, true));
const f32 = (x) => le(4, (v) => v.setFloat32(0, x, true));
const f64 = (x) => le(8, (v) => v.setFloat64(0, x, true));
const key = (s) => ['i', s.length, s];
const rt = (x, o, d) => bjd.loadb(bjd.dumpb(x, o), d);
const same = (a, b) => assert.deepStrictEqual(a, b);
const throws = (f, re) => assert.throws(f, (e) => e instanceof bjd.BJDataError && (!re || re.test(e.message)));

// ---- scalars -----------------------------------------------------------------------------------

test('scalars round trip', () => {
    for (const x of [0, 1, 255, 256, 65535, 65536, 4294967295, 4294967296, 9007199254740991, -1, -128, -129,
        -32768, -32769, -2147483648, -2147483649, -9007199254740991, 0.5, -2.25, 1e300, 5e-324, NaN, Infinity,
        -Infinity, true, false, null, '', 'a', 'ab', 'héllo wörld', '日本語', '\u0000x']) {
        const y = rt(x);
        assert.ok(Object.is(x, y), String(x) + ' -> ' + String(y));
    }
    assert.ok(Object.is(rt(-0), -0));
});

test('integer markers as pybj chooses them', () => {
    const m = (x) => String.fromCharCode(bjd.dumpb(x)[0]);
    same([0, 255, 256, 65535, 65536, 4294967295, 4294967296, -1, -128, -129, -32768, -32769, -2147483648, -2147483649].map(m),
        ['U', 'U', 'u', 'u', 'm', 'm', 'M', 'i', 'i', 'I', 'I', 'l', 'l', 'L']);
    assert.strictEqual(m(1.5), 'D');
    assert.strictEqual(m(1.5, { float32: true }), 'D');
    assert.strictEqual(String.fromCharCode(bjd.dumpb(1.5, { float32: true })[0]), 'd');
    assert.strictEqual(String.fromCharCode(bjd.dumpb(1.1, { float32: true })[0]), 'D');
    same(Array.from(bjd.dumpb('a')), [0x43, 0x61]);
    same(Array.from(bjd.dumpb(undefined)), [0x5a]);
});

test('64-bit integers', () => {
    const big = BigInt('18446744073709551615'), neg = BigInt('-9223372036854775808');
    assert.strictEqual(rt(big), big);
    assert.strictEqual(rt(neg), neg);
    assert.strictEqual(rt(BigInt(5)), 5);
    assert.strictEqual(bjd.loadb(B('M', [5, 0, 0, 0, 0, 0, 0, 0])), 5);
    assert.strictEqual(bjd.loadb(B('M', [5, 0, 0, 0, 0, 0, 0, 0]), { bigint: 'always' }), BigInt(5));
    assert.strictEqual(rt(big, {}, { bigint: 'never' }), 18446744073709552000);
    assert.strictEqual(rt(-9007199254740991), -9007199254740991);
    // beyond 64 bits: a high-precision number
    const huge = BigInt('123456789012345678901234567890');
    const h = rt(huge);
    assert.ok(h instanceof bjd.HighPrec);
    assert.strictEqual(String(h), huge.toString());
    same(Array.from(bjd.dumpb(BigInt(-1))), [0x69, 0xff]);
    same(Array.from(bjd.dumpb(BigInt('9223372036854775808'))), [0x4d, 0, 0, 0, 0, 0, 0, 0, 0x80]);
});

test('float16 and float32', () => {
    same(bjd.loadb(B('h', [0x00, 0x3c])), 1);
    same(bjd.loadb(B('h', [0x00, 0xc0])), -2);
    same(bjd.loadb(B('h', [0x00, 0x7c])), Infinity);
    assert.ok(isNaN(bjd.loadb(B('h', [0x01, 0x7e]))));
    same(bjd.loadb(B('h', [0x01, 0x00])), 5.960464477539063e-8);
    same(bjd.loadb(B('d', f32(3.14))), Math.fround(3.14));
    const halfs = bjd.loadb(B('[$h#', 'U', 3, [0x00, 0x3c, 0x00, 0x38, 0xff, 0x7b]));
    same(Array.from(halfs), [1, 0.5, 65504]);
});

test('high precision, char, byte', () => {
    const h = bjd.loadb(B('H', 'U', 22, '3.14159265358979323846'));
    assert.ok(h instanceof bjd.HighPrec);
    assert.strictEqual(h.toString(), '3.14159265358979323846');
    assert.strictEqual(+h, 3.141592653589793);
    assert.strictEqual(bjd.loadb(B('H', 'i', 4, '1e99'), { highprec: 'number' }), 1e99);
    assert.strictEqual(bjd.loadb(B('H', 'i', 4, '1e99'), { highprec: 'string' }), '1e99');
    same(Array.from(bjd.dumpb(new bjd.HighPrec('-1.93E190'))), Array.from(B('H', 'U', 9, '-1.93E190')));
    assert.strictEqual(bjd.loadb(B('C', 'a')), 'a');
    assert.strictEqual(bjd.loadb(B('B', 222)), 222);
    same(bjd.loadb(B('{', key('binary'), '[$B#', 'i', 4, [222, 173, 190, 239], key('val'), 'B', 123, '}')),
        { binary: Uint8Array.from([222, 173, 190, 239]), val: 123 });
});

// ---- containers and the optimized format -------------------------------------------------------

test('the spec examples of arrays and objects', () => {
    same(bjd.loadb(B('[', 'Z', 'T', 'F', 'l', i32(478234519), 'd', f32(153.132), 'S', 'i', 3, 'ham', ']')),
        [null, true, false, 478234519, Math.fround(153.132), 'ham']);
    same(bjd.loadb(B('[#', 'i', 5, 'd', f32(29.97), 'd', f32(31.13), 'd', f32(67.0), 'd', f32(2.113), 'd', f32(23.8889))),
        [29.97, 31.13, 67.0, 2.113, 23.8889].map(Math.fround));
    same(Array.from(bjd.loadb(B('[$d#', 'i', 5, f32(29.97), f32(31.13), f32(67.0), f32(2.113), f32(23.8889)))),
        [29.97, 31.13, 67.0, 2.113, 23.8889].map(Math.fround));
    same(bjd.loadb(B('{#', 'i', 3, key('lat'), 'd', f32(29.976), key('long'), 'd', f32(31.131), key('alt'), 'd', f32(67.0))),
        { lat: Math.fround(29.976), long: Math.fround(31.131), alt: 67 });
    same(bjd.loadb(B('{$d#', 'i', 3, key('lat'), f32(29.976), key('long'), f32(31.131), key('alt'), f32(67.0))),
        { lat: Math.fround(29.976), long: Math.fround(31.131), alt: 67 });
    same(bjd.loadb(B('{', key('post'), '{', key('id'), 'I', [0x71, 0x04], key('author'), 'S', 'i', 4, 'Andy', '}', '}')),
        { post: { id: 1137, author: 'Andy' } });
});

test('N-D arrays: the 2x3x4 example, row- and column-major', () => {
    const rows = [[[1, 9, 6, 0], [2, 9, 3, 1], [8, 0, 9, 6]], [[6, 4, 2, 7], [8, 5, 1, 2], [3, 3, 2, 6]]];
    const rowBytes = B('[$U#[$U#', 'U', 3, 2, 3, 4, [1, 9, 6, 0, 2, 9, 3, 1, 8, 0, 9, 6, 6, 4, 2, 7, 8, 5, 1, 2, 3, 3, 2, 6]);
    const colBytes = B('[$U#[[$U#', 'U', 3, 2, 3, 4, ']', [1, 6, 2, 8, 8, 3, 9, 4, 9, 5, 0, 3, 6, 2, 3, 1, 9, 2, 0, 7, 1, 2, 6, 6]);
    same(bjd.loadb(rowBytes, { ndarray: 'nested' }), rows);
    same(bjd.loadb(colBytes, { ndarray: 'nested' }), rows);
    // the other spellings of the dimensions
    const rowData = rowBytes.slice(13), colData = colBytes.slice(15);
    same(bjd.loadb(B('[$U#[', 'U', 2, 'U', 3, 'U', 4, ']', rowData), { ndarray: 'nested' }), rows);
    same(bjd.loadb(B('[$U#[#', 'U', 3, 'U', 2, 'U', 3, 'U', 4, rowData), { ndarray: 'nested' }), rows);
    same(bjd.loadb(B('[$U#[[', 'U', 2, 'U', 3, 'U', 4, ']]', colData), { ndarray: 'nested' }), rows);
    same(bjd.loadb(B('[$U#[#', 'U', 1, '[$U#', 'U', 3, 2, 3, 4, colData), { ndarray: 'nested' }), rows);
    const j = bjd.loadb(colBytes);
    same(j._ArraySize_, [2, 3, 4]);
    assert.strictEqual(j._ArrayType_, 'uint8');
    assert.strictEqual(j._ArrayOrder_, 'column');
    assert.ok(j._ArrayData_ instanceof Uint8Array);
    same(Array.from(bjd.loadb(rowBytes, { ndarray: 'flat' })), rows.flat(2));
    const seen = [];
    bjd.loadb(colBytes, { ndarray: (d, s, o, t) => seen.push(s, o, t) });
    same(seen, [[2, 3, 4], 'F', 'uint8']);
    // written back as read
    same(bjd.dumpb(bjd.loadb(rowBytes)), rowBytes);
    same(bjd.dumpb(bjd.loadb(colBytes)), colBytes);
});

test('packing arrays of numbers', () => {
    same(Array.from(bjd.dumpb([1, 2, 3], { pack: true })), Array.from(B('[$U#', 'U', 3, 1, 2, 3)));
    same(Array.from(bjd.dumpb([-1, 300], { pack: true })), Array.from(B('[$I#', 'U', 2, [0xff, 0xff], [0x2c, 0x01])));
    same(rt([[1.5, 2], [3, 4]], { pack: true }, { ndarray: 'nested' }), [[1.5, 2], [3, 4]]);
    same(rt([[1, 2], [3]], { pack: true }), [new Uint8Array([1, 2]), new Uint8Array([3])]);   // ragged: rows packed
    same(rt([1, 'a'], { pack: true }), [1, 'a']);
    same(Array.from(bjd.dumpb([1, 2])), Array.from(B('[', 'U', 1, 'U', 2, ']')));
    same(Array.from(bjd.dumpb([1, 2], { count: true })), Array.from(B('[#', 'U', 2, 'U', 1, 'U', 2)));
    same(Array.from(bjd.dumpb({ a: 1 }, { count: true })), Array.from(B('{#', 'U', 1, 'U', 1, 'a', 'U', 1)));
});

test('typed arrays', () => {
    const cases = [new Int8Array([-1, 2]), new Uint8Array([1, 255]), new Int16Array([-300, 2]), new Uint16Array([65535]),
        new Int32Array([-70000]), new Uint32Array([4294967295]), new Float32Array([1.5, -2]), new Float64Array([Math.PI]),
        new BigInt64Array([BigInt(-1), BigInt('9223372036854775807')]), new BigUint64Array([BigInt('18446744073709551615')])];
    for (const a of cases) {
        const r = rt(a);
        assert.strictEqual(r.constructor, a.constructor);
        same(Array.from(r), Array.from(a));
    }
    same(Array.from(bjd.dumpb(new Uint8ClampedArray([7]))), Array.from(B('[$U#', 'U', 1, 7)));
    same(Array.from(bjd.dumpb(new Uint8Array([7]).buffer)), Array.from(B('[$B#', 'U', 1, 7)));
    same(Array.from(bjd.dumpb(Buffer.from([7]))), Array.from(B('[$U#', 'U', 1, 7)));
    same(rt(new Float64Array(0)), new Float64Array(0));
    assert.strictEqual(bjd.loadb(B('[$C#', 'U', 3, 'abc')), 'abc');
});

test('views into the input (copy: false)', () => {
    const b = B('N', 'N', '[$l#', 'U', 2, i32(-5), i32(9));     // the payload starts at byte 8
    const v = bjd.loadb(b, { copy: false });
    assert.strictEqual(v.buffer, b.buffer);
    same(Array.from(v), [-5, 9]);
    const c = bjd.loadb(b);
    assert.notStrictEqual(c.buffer, b.buffer);
    const odd = B('[$l#', 'U', 2, i32(-5), i32(9));                 // at byte 6: copied
    const o = bjd.loadb(odd, { copy: false });
    assert.notStrictEqual(o.buffer, odd.buffer);
    same(Array.from(o), [-5, 9]);
});

test('JData N-D objects and ndarray-likes are written packed', () => {
    const x = { _ArrayType_: 'single', _ArraySize_: [2, 2], _ArrayData_: new Float32Array([1, 2, 3, 4]) };
    same(bjd.loadb(bjd.dumpb(x)), x);
    same(bjd.loadb(bjd.dumpb({ _ArrayType_: 'int16', _ArraySize_: [3], _ArrayData_: [1, -2, 3] })),
        { _ArrayType_: 'int16', _ArraySize_: [3], _ArrayData_: new Int16Array([1, -2, 3]) });
    // with other members: a plain object
    const y = rt({ _ArrayType_: 'double', _ArraySize_: [1], _ArrayData_: [1], _ArrayZipType_: 'zlib' });
    same(y, { _ArrayType_: 'double', _ArraySize_: [1], _ArrayData_: [1], _ArrayZipType_: 'zlib' });
    const sci = { data: new Float64Array([1, 2, 3, 4, 5, 6]), shape: [2, 3], stride: [3, 1], offset: 0 };
    same(bjd.loadb(bjd.dumpb(sci), { ndarray: 'nested' }), [[1, 2, 3], [4, 5, 6]]);
});

test('no-op markers', () => {
    const plain = bjd.loadb(B('[', 'S', 'i', 3, 'foo', 'S', 'i', 3, 'bar', 'S', 'i', 3, 'baz', ']'));
    same(bjd.loadb(B('[', 'S', 'i', 3, 'foo', 'N', 'S', 'i', 3, 'bar', 'N', 'N', 'N', 'S', 'i', 3, 'baz', 'N', 'N', ']')), plain);
    same(bjd.loadb(B('{#', 'i', 2, 'N', key('foo'), 'i', 1, 'N', key('bar'), 'i', 1, 'N')), { foo: 1, bar: 1 });
    same(bjd.loadb(B('[#', 'U', 2, 'N', 'U', 1, 'N', 'U', 2)), [1, 2]);
    same(bjd.loadb(B('N', 'N', 'U', 5)), 5);
    throws(() => bjd.loadb(B('{', key('foo'), 'N', 'i', 1, '}')), /no-op/);
    throws(() => bjd.loadb(B('[$N#', 'U', 2)), /not allowed/);
    throws(() => bjd.loadb(B('[#N', 'U', 2)), /integer/);
    throws(() => bjd.loadb(B('N')), /no value/);
});

test('several top-level values', () => {
    const b = B('N', '[', 'U', 1, ']', 'N', '{', key('a'), 'U', 2, '}', 'U', 3, 'N');
    same(bjd.loadbAll(b), [[1], { a: 2 }, 3]);
    same(bjd.loadb(b), [1]);
    const [v, at] = bjd.decode(b, 5);
    same(v, { a: 2 });
    same(bjd.decode(b, at), [3, b.length - 1]);
    same(bjd.decode(b)[0], [1]);
});

test('malformed input is rejected', () => {
    throws(() => bjd.loadb(B('[$S#', 'U', 2)), /not allowed/);
    throws(() => bjd.loadb(B('[$T#', 'U', 2)), /not allowed/);
    throws(() => bjd.loadb(B('[$[#', 'U', 2)), /not allowed/);
    throws(() => bjd.loadb(B('[$U', 'U', 1)), /without a count/);
    throws(() => bjd.loadb(B('[$U#', 'U', 5, 1, 2)), /end of data/);
    throws(() => bjd.loadb(B('[#', 'l', i32(1000000), 'U', 1)), /end of data/);
    throws(() => bjd.loadb(B('[$D#', 'l', i32(1000000000))), /end of data/);
    throws(() => bjd.loadb(B('[$U#[$U#', 'U', 2, 255, 255, 1)), /end of data/);
    throws(() => bjd.loadb(B('[#', 'i', 0xff)), /negative/);
    throws(() => bjd.loadb(B('S', 'D', f64(1))), /integer/);
    throws(() => bjd.loadb(B('[#[', 'U', 1, ']')), /only allowed in a typed array/);
    throws(() => bjd.loadb(B('{$U#[', 'U', 1, ']')), /only allowed/);
    throws(() => bjd.loadb(B('[', 'U', 1)), /end of data/);
    throws(() => bjd.loadb(B('x')), /unknown marker/);
    throws(() => bjd.loadb(B(']')), /unexpected/);
    throws(() => bjd.loadb(B('[$U#[[$U#', 'U', 1, 2, 'U')), /one array/);
    const deep = new Uint8Array(3000).fill(0x5b);
    throws(() => bjd.loadb(deep), /nested deeper/);
    throws(() => bjd.loadb(B('[[]]'), { maxDepth: 1 }), /nested deeper/);
    // a circular value
    const c = { a: 1 };
    c.self = c;
    throws(() => bjd.dumpb(c), /circular/);
});

test('__proto__ keys stay data', () => {
    const v = bjd.loadb(B('{', key('__proto__'), '{', key('x'), 'U', 1, '}', '}'));
    assert.strictEqual(Object.getPrototypeOf(v), Object.prototype);
    same(Object.keys(v), ['__proto__']);
    assert.strictEqual(v.x, undefined);
});

// ---- structure-of-arrays -----------------------------------------------------------------------

const sensors = [
    { id: 1, pos: { x: 1.0, y: 2.0 }, val: [0.1, 0.2, 0.3], on: true },
    { id: 2, pos: { x: 3.0, y: 4.0 }, val: [0.4, 0.5, 0.6], on: false }
];

test('SoA example 1 of the spec (row-major), byte for byte', () => {
    const b = B('[$', '{', key('id'), 'm', key('pos'), '{', key('x'), 'D', key('y'), 'D', '}', key('val'), '[DDD]', key('on'), 'T', '}', '#', 'i', 2,
        u32(1), f64(1), f64(2), f64(0.1), f64(0.2), f64(0.3), 'T', u32(2), f64(3), f64(4), f64(0.4), f64(0.5), f64(0.6), 'F');
    assert.strictEqual(b.length, 132);
    same(bjd.loadb(b), sensors);
    const cols = bjd.loadb(b, { soa: 'columns' });
    same(cols.id, new Uint32Array([1, 2]));
    same(cols.pos.x, new Float64Array([1, 3]));
    same(cols.val[2], new Float64Array([0.3, 0.6]));
    same(cols.on, [true, false]);
});

test('SoA example 2 of the spec (dictionary, offset table, fixed-length strings)', () => {
    const b = B('[$', '{', key('id'), 'm', key('status'), '[$S#', 'i', 3, 'i', 6, 'active', 'i', 8, 'inactive', 'i', 7, 'pending',
        key('name'), '[$l]', key('code'), 'S', 'i', 4, '}', '#', 'i', 3,
        u32(1), 0, i32(0), 'U001', u32(2), 2, i32(1), 'U002', u32(3), 0, i32(2), 'U003',
        i32(0), i32(5), i32(8), i32(32), 'AliceBobDr. Christopher Williams');
    same(bjd.loadb(b), [
        { id: 1, status: 'active', name: 'Alice', code: 'U001' },
        { id: 2, status: 'pending', name: 'Bob', code: 'U002' },
        { id: 3, status: 'active', name: 'Dr. Christopher Williams', code: 'U003' }]);
    // fixed-length strings shorter than the field are padded with zeros
    same(bjd.loadb(B('[$', '{', key('s'), 'S', 'i', 3, '}', '#', 'i', 2, 'ab', 0, 'xyz')), [{ s: 'ab' }, { s: 'xyz' }]);
});

test('SoA column-major with nested and array fields (spec examples)', () => {
    const recs = [{ id: 1, pos: { x: 1.5, y: 2.5 }, val: [11, 12] }, { id: 2, pos: { x: 3.5, y: 4.5 }, val: [21, 22] }];
    const i16 = (x) => le(2, (v) => v.setInt16(0, x, true));
    const b = B('{$', '{', key('id'), 'U', key('pos'), '{', key('x'), 'D', key('y'), 'D', '}', key('val'), '[II]', '}', '#', 'i', 2,
        1, 2, f64(1.5), f64(3.5), f64(2.5), f64(4.5), i16(11), i16(21), i16(12), i16(22));
    same(bjd.loadb(b), recs);
    const ragged = [{ id: 1, m: [[1, 2], [1, 2, 3]] }, { id: 2, m: [[4, 5], [4, 5, 6]] }];
    same(bjd.loadb(B('{$', '{', key('id'), 'U', key('m'), '[[UU][UUU]]', '}', '#', 'i', 2, 1, 2, 1, 4, 2, 5, 1, 4, 2, 5, 3, 6)), ragged);
    same(bjd.loadb(B('[$', '{', key('id'), 'U', key('m'), '[[UU][UUU]]', '}', '#', 'i', 2, 1, 1, 2, 1, 2, 3, 2, 4, 5, 4, 5, 6)), ragged);
});

test('SoA N-D, null fields and errors', () => {
    const b = B('[$', '{', key('x'), 'U', key('z'), 'Z', '}', '#[', 'i', 2, 'i', 3, ']', 1, 2, 3, 4, 5, 6);
    same(bjd.loadb(b), [[{ x: 1, z: null }, { x: 2, z: null }, { x: 3, z: null }], [{ x: 4, z: null }, { x: 5, z: null }, { x: 6, z: null }]]);
    throws(() => bjd.loadb(B('[$', '{', key('z'), 'Z', '}', '#', 'l', i32(100000000))), /no bytes/);
    throws(() => bjd.loadb(B('[$', '{', '}', '#', 'U', 1)), /empty/);
    throws(() => bjd.loadb(B('[$', '{', key('a'), 'F', '}', '#', 'U', 1, 'T')), /not allowed/);
    throws(() => bjd.loadb(B('[$', '{', key('a'), 'T', '}', '#', 'U', 1, 'x')), /neither/);
    throws(() => bjd.loadb(B('[$', '{', key('a'), 'U', '}', 'U', 1)), /without a count/);
    throws(() => bjd.loadb(B('[$', '{', key('a'), '[$S#', 'U', 1, 'U', 1, 'x', '}', '#', 'U', 1, 5)), /out of range/);
    throws(() => bjd.loadb(B('[$', '{', key('a'), '[$U]', '}', '#', 'U', 1, 0, 5, 2)), /decreasing/);
});

test('SoA written by the encoder', () => {
    const recs = [];
    for (let i = 0; i < 20; i++) {
        recs.push({ id: i * 1000, x: i / 3, ok: i % 2 === 0, kind: ['a', 'bb', 'a', 'ccc'][i % 4], name: 'n' + i * i, p: { u: i, v: -i }, rgb: [i, 2 * i, 255], none: null });
    }
    for (const soa of ['row', 'col']) {
        const b = bjd.dumpb(recs, { soa });
        assert.strictEqual(String.fromCharCode(b[0], b[1], b[2]), (soa === 'row' ? '[' : '{') + '${');
        same(bjd.loadb(b), recs);
        assert.ok(b.length < bjd.dumpb(recs).length / 2, soa + ' ' + b.length);
    }
    // records that differ are written as a plain array
    const mixed = [{ a: 1 }, { b: 2 }];
    same(Array.from(bjd.dumpb(mixed, { soa: 'row' })), Array.from(bjd.dumpb(mixed)));
    same(Array.from(bjd.dumpb([{ a: 1 }], { soa: 'row' })), Array.from(bjd.dumpb([{ a: 1 }])));
    same(Array.from(bjd.dumpb([{ a: null }, { a: null }], { soa: 'row' })), Array.from(bjd.dumpb([{ a: null }, { a: null }])));
});

// ---- extensions --------------------------------------------------------------------------------

test('the extension examples of the spec', () => {
    // (the payloads of the epoch_s, epoch_us/datetime_us, epoch_ns and timedelta_us examples of the
    // spec do not match their values: 58 8D A2 65 is 1705151832; these are the values' bytes)
    const ext = (id, bytes) => bjd.loadb(B('E', 'U', id, 'U', bytes.length, bytes));
    const e1 = ext(1, [0xd8, 0x0d, 0xa5, 0x65]);
    assert.ok(e1 instanceof bjd.Extension);
    assert.strictEqual(e1.value.toISOString(), '2024-01-15T10:50:00.000Z');
    assert.strictEqual(e1.value.getTime(), 1705315800000);
    assert.strictEqual(ext(2, [0x40, 0x08, 0x7f, 0xc6, 0xf9, 0x0e, 0x06, 0x00]).value.getTime(), 1705315800123);
    assert.strictEqual(ext(6, [0x40, 0x08, 0x7f, 0xc6, 0xf9, 0x0e, 0x06, 0x00]).value.getTime(), 1705315800123);
    assert.strictEqual(ext(3, [0xd8, 0x0d, 0xa5, 0x65, 0, 0, 0, 0, 0x15, 0xcd, 0x5b, 0x07]).value.getTime(), 1705315800123);
    same(ext(4, [0xe8, 0x07, 0x01, 0x0f]).value, { year: 2024, month: 1, day: 15 });
    same(ext(5, [0x0a, 0x1e, 0x2d, 0x00]).value, { hour: 10, minute: 30, second: 45 });
    assert.strictEqual(ext(7, [0xe0, 0x20, 0x26, 0x85, 0x67, 0, 0, 0]).value, 444615500000);
    same(ext(8, [0, 0, 0x40, 0x40, 0, 0, 0x80, 0x40]).value, { re: 3, im: 4 });
    same(ext(9, [0, 0, 0, 0, 0, 0, 8, 0x40, 0, 0, 0, 0, 0, 0, 0x10, 0x40]).value, { re: 3, im: 4 });
    const u = ext(10, [0x55, 0x0e, 0x84, 0x00, 0xe2, 0x9b, 0x41, 0xd4, 0xa7, 0x16, 0x44, 0x66, 0x55, 0x44, 0x00, 0x00]);
    assert.strictEqual(u.value, '550e8400-e29b-41d4-a716-446655440000');
    same(bjd.Extension.fromUUID('550e8400-e29b-41d4-a716-446655440000').data, u.data);
    const app = ext(200, [1, 2, 3]);
    same(app.value, Uint8Array.from([1, 2, 3]));
    same(bjd.dumpb(app), B('E', 'U', 200, 'U', 3, [1, 2, 3]));
    same(bjd.loadb(B('E', 'u', u16(300), 'U', 0)).type, 300);
    assert.strictEqual(bjd.loadb(B('E', 'U', 9, 'U', 1, 5), { extension: (t, d) => t * 10 + d[0] }), 95);
    throws(() => ext(1, [1, 2]).value, /needs 4 bytes/);
});

test('dates', () => {
    const d = new Date(Date.UTC(2024, 0, 15, 10, 30, 0, 123));
    assert.strictEqual(rt(d), d.toISOString());
    const e = rt(d, { date: 'extension' });
    assert.strictEqual(e.type, 6);
    assert.strictEqual(e.value.getTime(), d.getTime());
});

// ---- byte order, JSON-like values --------------------------------------------------------------

test('big-endian (UBJSON byte order)', () => {
    const x = { a: [1, -300, 70000, 1.5], t: new Float64Array([1, 2]), i: new Int32Array([-1, 7]), big: BigInt('18446744073709551615') };
    const b = bjd.dumpb(x, { endian: 'big' });
    same(bjd.loadb(b, { endian: 'big' }), x);
    same(Array.from(bjd.dumpb(-300, { endian: 'big' })), [0x49, 0xfe, 0xd4]);
    same(Array.from(bjd.dumpb(-300)), [0x49, 0xd4, 0xfe]);
});

test('JSON-like values and JSON semantics', () => {
    const x = { a: [1, 2, { b: 'c', d: [true, false, null] }], e: {}, f: [], g: 'x'.repeat(300), h: { i: { j: { k: [[[]]] } } } };
    same(rt(x), x);
    same(rt({ a: undefined, b: () => 1, c: 1 }), { c: 1 });
    same(rt([undefined, () => 1]), [null, null]);
    same(rt(new Map([['a', 1], [2, 'b']])), { a: 1, 2: 'b' });
    same(rt(new Set([1, 2])), [1, 2]);
    same(rt({ toJSON: () => [1, 2] }), [1, 2]);
    same(Object.keys(rt({ b: 1, a: 2 }, { sortKeys: true })), ['a', 'b']);
    same(rt({ f: () => 1 }, { replacer: (v) => typeof v === 'function' ? 'fn' : v }), { f: 'fn' });
    same(rt(new Date(NaN)), null);
});

test('legacy API (bjd 0.x)', () => {
    const b = bjd.encode({ a: [1, 2, 3] });
    const r = bjd.decode(b);
    assert.ok(Array.isArray(r) && r.length === 2);
    same(r[0], { a: [1, 2, 3] });
    assert.strictEqual(r[1], b.length);
    same(bjd.decode_offset(b)[0], { a: [1, 2, 3] });
    same(bjd.decode(b, { bigint: 'always' })[0], { a: [1, 2, 3] });
    same(bjd.default.loadb(b), { a: [1, 2, 3] });
    // inputs: ArrayBuffer, DataView, plain arrays of bytes
    same(bjd.loadb(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)), { a: [1, 2, 3] });
    same(bjd.loadb(new DataView(b.buffer, b.byteOffset, b.length)), { a: [1, 2, 3] });
    // a Node Buffer from the shared pool (whose slice() is a view): typed payloads still copied right
    const pooled = Buffer.from(bjd.dumpb({ t: new Float64Array([1.5, -2]), s: 'x' }));
    same(bjd.loadb(pooled), { t: new Float64Array([1.5, -2]), s: 'x' });
    same(bjd.loadb(Buffer.concat([Buffer.from([0x4e]), pooled])), { t: new Float64Array([1.5, -2]), s: 'x' });
    same(bjd.loadb(Array.from(b)), { a: [1, 2, 3] });
});

test('large values', () => {
    const n = 1 << 20;
    const a = new Float64Array(n);
    for (let k = 0; k < n; k++) {
        a[k] = Math.sin(k);
    }
    const b = bjd.dumpb({ a, s: 'y'.repeat(100000) });
    assert.strictEqual(b.length, n * 8 + 100000 + 23);
    const r = bjd.loadb(b);
    same(r.a, a);
    const list = [];
    for (let k = 0; k < 100000; k++) {
        list.push({ k, v: 'x' + k });
    }
    same(rt(list), list);
});

console.log((fail ? 'FAILED: ' : 'OK: ') + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
