const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const ts = require('typescript');

function load(name, modules = {}) {
  const source = readFileSync(join(__dirname, '../lib', name + '.ts'), 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const exports = {};
  new Function('require', 'exports', outputText)(id => {
    assert.ok(id in modules, id);
    return modules[id];
  }, exports);
  return exports;
}

const { regroup, quarterLabels } = load('quarterGroups');

test('Lesona Zatovo and future classes use the full quarterly id', () => {
  const resources = ['2026-04','2026-04-cc','2027-01-new'].map(id => ({index: 'mg/ss/' + id}));
  const groups = [{title:'Lesona Lehibe', resources}];
  const labels = quarterLabels([
    {id:'2026-04-cc', quarterly_group:{name:'Lesona Zatovo'}},
    {id:'2027-01-new', quarterly_group:{name:'Nouvelle classe'}},
  ]);
  assert.deepEqual(regroup(groups, labels).map(g => g.title), ['Lesona Lehibe','Lesona Zatovo','Nouvelle classe']);
  assert.deepEqual(regroup(groups, labels)[1].resources, [resources[1]]);
  assert.deepEqual(regroup(groups, {}), groups);
});

test('links, markdown and images remain readable with updated dependencies', () => {
  assert.equal(require('query-string').parse('titre=%C3%89cole').titre, 'École');
  assert.match(require('markdown-it')().render('**Lesona**'), /<strong>Lesona<\/strong>/);
  const { getAssetSize } = require('metro/private/Assets');
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=', 'base64');
  assert.deepEqual(getAssetSize('png', png, 'sample.png'), {width:1,height:1});
});
