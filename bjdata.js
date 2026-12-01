// bjd 1.x: the sources are in src/, the builds in dist/ (npm run build). This file keeps
// require('./bjdata.js') working for code that loads bjd 0.x by its path.
module.exports = require('./dist/bjdata.cjs');
