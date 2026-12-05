const assert = require('node:assert/strict');
const {publicEntries,cartillasOmint,coberturasOmint} = require('./scripts/sync-materiales.cjs');
const html = '<div class="flip-entries"><div class="flip-entry" id="entry-abc"><a href="https://drive.google.com/drive/folders/abc?resourcekey=r"><div class="flip-entry-title">Cartillas &amp; planes</div></a></div>' +
  '<div class="flip-entry" id="entry-def"><a href="https://drive.google.com/file/d/def/view"><img src="https://drive-thirdparty.googleusercontent.com/16/type/application/pdf"><div class="flip-entry-title">PLAN 1000</div></a></div></div>';
assert.deepEqual(publicEntries(html),[
  {id:'abc',name:'Cartillas & planes',mimeType:'application/vnd.google-apps.folder',resourceKey:'r'},
  {id:'def',name:'PLAN 1000',mimeType:'application/pdf'}
]);
assert.throws(() => publicEntries('<html>Ingresar a Google</html>'),/pública/);
const {describe, matchesPlan, matchesZone, noPlan} = require('./materiales-drive.js');
const omint = require('./materiales/Omint.json');
const cartillas = cartillasOmint();
assert.deepEqual(omint.filter(doc => doc.type === 'Cartilla'),cartillas);
assert.deepEqual([...new Set(omint.flatMap(doc => doc.plans))].sort(),['4021','4500']);
for (const plan of ['4021','4500']) {
  assert.deepEqual([...new Set(cartillas.filter(doc => doc.plans.includes(plan)).flatMap(doc => doc.zones))].sort(),
    ['CAPITAL FEDERAL','GBA › ZONA NORTE','GBA › ZONA OESTE','GBA › ZONA SUR']);
}
assert.deepEqual(coberturasOmint([{type:'Cobertura',plans:['4500-20']},{type:'Cobertura',plans:['6500-21']}]),
  [{type:'Cobertura',plans:['4500']}]);
const oeste4500 = cartillas.filter(doc => matchesPlan(doc,'Omint','4500') && matchesZone(doc,'GBA › ZONA OESTE'));
assert.equal(oeste4500.length,2);
assert.equal(new Set(oeste4500.map(doc => doc.id)).size,2);
assert.ok(cartillas.every(doc => !matchesPlan(doc,'Omint','6500-21')));
const material = (provider, path, name) => describe(provider, 'Cartilla', path, {name});

const patagonia = material('Sancor',['CARTILLAS','PATAGONIA'],'NEUQUEN-DESDE 1000.png');
assert.ok(matchesPlan(patagonia,'Sancor','1500'));
assert.equal(matchesPlan(patagonia,'Sancor','800'),false);
assert.ok(matchesZone(patagonia,'PATAGONIA'));
assert.equal(matchesZone(patagonia,'PATAGONIA › VIEDMA'),false);
const regional = describe('Sancor','Cobertura',['BENEFICIOS POR PLAN','PLANES PATAGONIA'],{name:'PLAN 1000 INTERIOR'});
const {matchesShareZone,noZone} = require('./materiales-drive.js');
const sancor1500 = require('./materiales/Sancor.json').filter(doc => matchesPlan(doc,'Sancor','1500'));
const cartillas1500 = sancor1500.filter(doc => doc.type === 'Cartilla' && doc.plans.includes('1500'));
assert.ok(cartillas1500.length >= 2);
for (const id of ['16iy3D2c8sSoTFG6FZ2Aq4GN1pTdYjDao','1Panuydod7dSmgjPH_58ODDUZEjuBR7Be']) {
  const doc = cartillas1500.find(d => d.id === id);
  assert.ok(matchesShareZone(doc,'Sancor','AMBA',false));
  assert.deepEqual(describe('Sancor','Cartilla',['CARTILLAS'],doc).zones,['AMBA']);
}
for (const zone of ['*',noZone,'AMBA','LA PLATA','PATAGONIA › NEUQUEN']) {
  const visible = sancor1500.filter(doc => matchesShareZone(doc,'Sancor',zone,false));
  assert.deepEqual(visible.filter(doc => doc.type === 'Cobertura').map(doc => doc.name).sort(),
    ['PLAN 1500','PLAN 1500 INTERIOR']);
}
assert.equal(matchesShareZone(patagonia,'Sancor','LA PLATA',false),false);
assert.equal(matchesShareZone(regional,'Omint','AMBA',false),false);
assert.ok(matchesZone(regional,'PATAGONIA › NEUQUEN'));
assert.equal(matchesZone(regional,'AMBA'),false);
assert.deepEqual(material('Sancor',['CARTILLAS'],'Plan 3000B -3500B-4000B S5000 S6000.pdf').plans,
  ['3000','3500','4000','5000','6000']);
assert.deepEqual(material('Sancor',['CARTILLAS'],'PLAN 800DF.pdf').plans,['800DF']);
assert.deepEqual(material('Premedic',['PLAN BETA','CARTILLAS'],'Cartilla Médica - Plan Beta - Tucumán.pdf').zones,['TUCUMAN']);
assert.deepEqual(material('DoctoRed',['CARTILLAS','INTERIOR','CHACO'],'cartilla (51).pdf').plans,[noPlan]);
assert.deepEqual(material('DoctoRed',['CARTILLAS','INTERIOR','PLAN 1000'],'cartilla (51).pdf').plans,['1000']);
assert.deepEqual(material('Omint',['CUADROS DE COBERTURA'],'Plan 9900.pdf').plans,['9900']);
const omint24 = material('Omint',['CUADROS DE COBERTURA'],'2500-24.pdf');
assert.equal(matchesPlan(omint24,'Omint','2500-20'),false);
assert.ok(matchesPlan(omint24,'Omint','2500-24'));
assert.deepEqual(material('Omint',['CUADROS DE COBERTURA'],'2500_20.pdf').plans,['2500-20']);
assert.ok(matchesPlan(material('Omint',['SANATORIOS Y CLINICAS POR ZONA'],'Folleto-Genesis 2500(1).pdf'),'Omint','2500-24'));
const localidad = material('Avalian',['AVALIAN CARTILLA INTERIOR','BS AS INTERIOR','MAIPU'],'FARMACIAS.pdf');
assert.equal(matchesZone(localidad,'INTERIOR › MENDOZA › MAIPU'),false);
assert.ok(matchesZone(localidad,'INTERIOR › BS AS INTERIOR'));
assert.deepEqual(material('Avalian',['BENEFICIOS PLANES'],'Diagrama de Cobertura-SUPERIOR PLUS.pdf').plans,['SUPERIOR PLUS']);
console.log('Verificados planes, cartillas por localidad y coberturas regionales.');
