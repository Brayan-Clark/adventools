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

const {sermonSlides,sermonPart}=load("sermon");
test("Sermon · une seule ligne, sans indications privées ni pièces jointes",()=>{
 const slides=sermonSlides("# Finoana\r\nHebreo 11:1\n   // privé\n\n[image: file:///secret.jpg]\n---\n## Antso\n**Anio**");
 assert.deepEqual(slides,["Finoana\nHebreo 11:1","Antso\nAnio"]);
 const part=sermonPart("Test\n---\nAccueil",slides);
 const items=agenda([part]).items;
 assert.equal(items.length,1);
 assert.equal(items[0].lyrics,slides.join("\n\n"));
 assert.equal(decodeURIComponent(new URL(handoff("192.168.1.10",[part])).hash).split("\n---\n").length,1);
 assert.throws(()=>sermonPart("Vide",sermonSlides("// secret")));
});
test("Sermon · découpe les longues notes et conserve le texte",()=>{
 const text=("Mino isika. ".repeat(100)+"é".repeat(95)).trim();
 const slides=sermonSlides(text);
 assert.ok(slides.length>1);
 assert.ok(slides.every(s=>s.split("\n").length<=4 && s.split("\n").every(l=>l.length<=38)));
 assert.equal(slides.join("").replace(/\s/g,""),text.replace(/\s/g,""));
});

test("La séance survit à la navigation et ignore les réponses d’un ancien PC", () => {
  const { begin, finish, refresh, snapshot, subscribe } = load("projector-session");
  const url = "http://192.168.0.10:11224";
  let events = 0;
  const stop = subscribe(() => events++);
  begin(url, "rutheden007");
  const first = snapshot().session;
  assert.match(first.device, /^[a-f0-9]{32}$/);
  refresh(first, "operator");
  stop();
  // Retour depuis Notes et perte temporaire du réseau.
  assert.equal(snapshot().session, first);
  refresh(first, undefined, true);
  begin("http://192.168.0.12:11224", "autre123");
  assert.equal(snapshot().session, first);
  assert.equal(snapshot().offline, true);
  refresh(first, "speaker");
  assert.equal(snapshot().role, "speaker");
  assert.equal(events, 2);
  finish(first);
  assert.equal(snapshot().session, undefined);
  begin(url, "rutheden007");
  const second = snapshot().session;
  assert.notEqual(first.device, second.device);
  refresh(first, "operator");
  finish(first, true);
  assert.equal(snapshot().session, second);
  assert.equal(snapshot().role, undefined);
  finish(second, true);
  assert.deepEqual(snapshot(), { refused: true });
});

test('VPN limité au réseau privé et sans transfert navigateur',()=>{
 const {originFor,handoff}=load('projector');
 for(const b of [64,127])assert.equal(originFor('100.'+b+'.1.2'),'http://100.'+b+'.1.2:11224');
 for(const b of [63,128])assert.throws(()=>originFor('100.'+b+'.1.2'));
 assert.throws(()=>handoff('100.70.1.2',[song]));
});
test('Réception contrôlée et minuterie',()=>{
 const {receiveParts,mergeParts,timeLeft,programText}=load('projector');
 const rows=receiveParts([{title:'Jean',lyrics:'Texte',operatorNote:'secret'}]);
 assert.deepEqual(rows,[{title:'Jean',lyrics:'Texte'}]);
 assert.equal(mergeParts(rows,rows).length,1);
 assert.throws(()=>receiveParts(Array(201).fill(song)));
 assert.throws(()=>receiveParts([{title:'Jean',lyrics:'file://path',type:'image'}],true));
 const photo={title:'Photo',lyrics:'Image',image:'data:image/jpeg;base64,/9j/QQ=='};
 assert.throws(()=>programText([photo]));
 assert.equal(receiveParts(agenda([photo]).items,true)[0].image,photo.image);
 assert.equal(timeLeft(2001,1000),2);
 assert.equal(timeLeft(2001,3000),0);
});
