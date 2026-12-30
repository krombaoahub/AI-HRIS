const fs = require('fs');
const path = require('path');

const dir = path.resolve(__dirname, '../dist/node_modules/@app/shared');
fs.mkdirSync(dir, { recursive: true });
fs.writeFileSync(
  path.join(dir, 'package.json'),
  JSON.stringify({ name: '@app/shared', version: '0.0.0', main: 'index.js' }),
);
fs.writeFileSync(path.join(dir, 'index.js'), "module.exports = require('../../../shared/src');\n");
