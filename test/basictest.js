// node test/basictest.js: the example of the README
const bjd = require('..');

const data = {
    int8: [-128, -20, -1], uint8: [0, 1, 20, 255], int16: [-32768, -129], uint16: [256, 1000, 65535],
    int32: [-2147483648, -32769], uint32: [65536, 2147483649], int64: BigInt('-9223372036854775808'),
    uint64: BigInt('18446744073709551615'), float: 1.1, double: 2.2, shortarray: [1, 2, 3],
    object: [[[1], [2], [3]], null, false], typed: new Float32Array([1.5, 2.5])
};
const bytes = bjd.dumpb(data);
console.log(bytes.length + ' bytes');
console.log(bjd.loadb(bytes));
