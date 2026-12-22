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
const {agenda,handoff,takeDraft,propose}=load('projector');
const song={title:'Hira',lyrics:'Andininy\n\nFiverenana',number:'1',playback:'fihirana-adventista'};
test('La proposition est consommée une seule fois et le fichier garde la piste',()=>{
 propose(song);
 assert.deepEqual(takeDraft(),song);
 assert.equal(takeDraft(),undefined);
 const doc=agenda([song,song]);
 assert.equal(doc.kind,'myprojector.service');
 assert.ok(Number.isFinite(Date.parse(doc.savedAt)));
 assert.equal(doc.items[0].accompaniment.collection,song.playback);
 assert.notEqual(doc.items[0].id,doc.items[1].id);
});
test('Le transfert cible le réseau local et garde les textes dans le fragment',()=>{
 const url=new URL(handoff('192.168.1.20:11224',[song,{title:'Texte',lyrics:'Test'}]));
 assert.equal(url.origin,'http://192.168.1.20:11224');
 assert.equal(url.search,'');
 assert.equal(decodeURIComponent(url.hash),'#adventools=Hira\nAndininy\n\nFiverenana\n---\nTexte\nTest');
 for(const host of ['8.8.8.8','192.168.0.1@example.org','172.32.2.1','10.1.1.1:80','10.1.1.999'])assert.throws(()=>handoff(host,[song]));
 assert.throws(()=>handoff('10.2.0.2',[{title:'Test',lyrics:'a'.repeat(7501)}]));
});
test('Le code biblique accepte les espaces et reste distinct de la clé Wi-Fi',()=>{
  const { sessionCode,originFor } = load('projector');
  assert.equal(sessionCode('Ruth Eden-007'), 'rutheden007');
  assert.equal(sessionCode('000001'),'000001');
  assert.equal(originFor('https://10.42.0.1:11224/'),'https://10.42.0.1:11224');
  for(const code of ['','123','ruth-eden-12','eden-ruth-paul-luc-0099']) assert.throws(()=>sessionCode(code));
});
