const fs = require('fs');
const path = require('path');
const ts = require('typescript');

// Register .ts handler for CommonJS require
require.extensions['.ts'] = function (module, filename) {
  const source = fs.readFileSync(filename, 'utf8');
  const result = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
      allowSyntheticDefaultImports: true,
      skipLibCheck: true,
    },
    fileName: filename,
  });
  module._compile(result.outputText, filename);
};

const testFile = process.argv[2] || './scripts/src/verifySafetyEngine.ts';
console.log(`Running test suite: ${testFile}\n`);
require(path.resolve(process.cwd(), testFile));
