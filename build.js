// node build.js: dist/bjdata.mjs (ES module), dist/bjdata.cjs (CommonJS), dist/bjdata.js and
// dist/bjdata.min.js (a browser script defining the global bjdata), dist/types (TypeScript)
const esbuild = require('esbuild');
const { execSync } = require('child_process');

execSync('npx tsc -p .', { stdio: 'inherit' });
const common = { entryPoints: ['src/index.ts'], bundle: true, target: 'es2018', logLevel: 'warning' };
const banner = { js: '/* bjd ' + require('./package.json').version + ' | BJData for JavaScript | Apache-2.0 | https://github.com/NeuroJSON/js-bjdata */' };
Promise.all([
    esbuild.build({ ...common, format: 'esm', outfile: 'dist/bjdata.mjs', banner }),
    esbuild.build({ ...common, format: 'cjs', outfile: 'dist/bjdata.cjs', banner }),
    esbuild.build({ ...common, format: 'iife', globalName: 'bjdata', outfile: 'dist/bjdata.js', banner }),
    esbuild.build({ ...common, format: 'iife', globalName: 'bjdata', outfile: 'dist/bjdata.min.js', minify: true, banner }),
]).catch(() => process.exit(1));
