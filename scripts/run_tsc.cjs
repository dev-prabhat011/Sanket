const fs = require('fs');
const path = require('path');

const origRealpathSync = fs.realpathSync;
function safeRealpathSync(p, options) {
  try {
    return origRealpathSync(p, options);
  } catch (err) {
    if (err && (err.code === 'EPERM' || err.code === 'EACCES')) {
      return typeof p === 'string' ? p : String(p);
    }
    throw err;
  }
}
safeRealpathSync.native = safeRealpathSync;
fs.realpathSync = safeRealpathSync;

const origLstatSync = fs.lstatSync;
fs.lstatSync = function(p, options) {
  try {
    return origLstatSync(p, options);
  } catch (err) {
    if (err && (err.code === 'EPERM' || err.code === 'EACCES')) {
      return {
        isDirectory: () => true,
        isFile: () => false,
        isSymbolicLink: () => false,
      };
    }
    throw err;
  }
};

const origStatSync = fs.statSync;
fs.statSync = function(p, options) {
  try {
    return origStatSync(p, options);
  } catch (err) {
    if (err && (err.code === 'EPERM' || err.code === 'EACCES')) {
      return {
        isDirectory: () => true,
        isFile: () => false,
        isSymbolicLink: () => false,
      };
    }
    throw err;
  }
};

const targetConfig = process.argv[2] || 'tsconfig.json';
console.log(`Running TypeCheck on config: ${targetConfig}`);

process.argv = [
  process.argv[0],
  path.join(__dirname, '../node_modules/typescript/bin/tsc'),
  '-p',
  targetConfig,
  '--noEmit',
];

require('../node_modules/typescript/bin/tsc');
