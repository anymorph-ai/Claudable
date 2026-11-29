// Loads repository TypeScript modules for the check scripts, resolving the @/ path alias
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const root = path.resolve(__dirname, '..');
const cache = new Map();
function load(relative) {
  const filename = path.join(root, relative + '.ts');
  if (cache.has(filename)) return cache.get(filename);
  const exports = {};
  cache.set(filename, exports);
  const source = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    // esModuleInterop matches tsconfig.json, so default imports of Node modules work as in the app
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText;
  vm.runInThisContext('(function(require, exports) {' + source + '\n})', { filename })(
    name => name.startsWith('@/') ? load(name.slice(2))
      : name.startsWith('.') ? load(path.join(path.dirname(relative), name)) : require(name), exports,
  );
  return exports;
}

module.exports = { load };

