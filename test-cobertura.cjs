const assert = require('node:assert/strict');
const fs = require('node:fs');
const Zip = require('./vendor/jszip.min.js');
const {searchTerms, prepareIndex, searchIndex} = require('./cobertura-worker.js');

const terms = searchTerms('Clínica Norte, Dr. Juan Pérez, clinica norte, ,');
assert.deepEqual(terms.map(term => term.label), ['Clínica Norte','Dr. Juan Pérez']);
const unknown = 'Sin plan indicado';
const docs = [
  {id:'a',key:'clinic',plans:['100','200']},
  {id:'b',key:'doctor',plans:['100']},
  {id:'c',key:'clinic',plans:[unknown]},
  {id:'d',key:'doctor',plans:[unknown]}
];
const index = prepareIndex({version:1, docs, text:{
  clinic:[[3,'CLINICA\nNORTE']],
  doctor:[['Profesionales','Pérez, Juan · Pediatría']]
}});
const groups = searchIndex(index,terms);
assert.deepEqual(groups.map(group => group.count), [2,1,1,1]);
assert.equal(groups[0].plan,'100');
assert.equal(groups[0].matches[0].page,3);
assert.equal(groups[0].matches[1].page,'Profesionales');
assert.equal(groups[0].matches[1].doc.id,'b');
assert.equal(groups.filter(group => group.plan === unknown).length,2);
assert.deepEqual(searchIndex(index,searchTerms('clínica norteña')),[]);
assert.deepEqual(searchTerms(' , , '),[]);

async function verifyArchives() {
  for (const name of Object.keys(require('./materiales-drive.js').providers)) {
    const zip = await Zip.loadAsync(fs.readFileSync('materiales/buscador/' + name + '.zip'));
    const payload = JSON.parse(await zip.file('indice.json').async('string'));
    const catalog = require('./materiales/' + name + '.json').filter(doc => doc.type === 'Cartilla' && doc.asset);
    assert.deepEqual(payload.docs.map(doc => doc.id),catalog.map(doc => doc.id));
    for (const doc of payload.docs) assert.ok(Array.isArray(payload.text[doc.key]),doc.name);
  }
}
verifyArchives().then(() => console.log('Búsquedas, agrupación y archivos verificados.')).catch(error => {
  console.error(error);
  process.exitCode = 1;
});
