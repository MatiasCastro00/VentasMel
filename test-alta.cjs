const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const fecha = {value: ''};
const ingreso = {value: 'Monotributo'};
const prepaga = {value: 'Omint'};
const hint = {};
const form = {elements: {fecha, ingreso, prepaga}, querySelector: () => hint};
const app = vm.createContext({
  URL,
  document: {
    currentScript: {src: 'https://example.org/app.js'},
    addEventListener() {},
    getElementById: () => form
  }
});
vm.runInContext(fs.readFileSync(__dirname + '/app.js', 'utf8'), app);

const quinto = new Date(2026, 11, 5);
const sexto = new Date(2026, 11, 6);
for (const tipo of ['Particular', 'Monotributo', 'Recibo de sueldo']) {
  assert.equal(app.suggestedAltaDate(tipo, quinto, 'OMINT'), '2026-12-05');
  assert.equal(app.suggestedAltaDate(tipo, sexto, 'Omint'), '2027-01-01');
}
assert.equal(app.suggestedAltaDate('Particular', sexto, 'Avalian'), '2026-12-06');
assert.equal(app.suggestedAltaDate('Monotributo', quinto, 'Sancor'), '2027-01-01');

function choose(value) {
  fecha.value = value;
  app.selectAltaDate({target: fecha});
}
choose('2026-12-06');
assert.equal(fecha.value, '2027-01-01');
prepaga.value = 'Sancor';
app.updateSuggestedAlta();
assert.equal(fecha.value, '2026-12-06');
prepaga.value = 'Omint';
app.updateSuggestedAlta();
assert.equal(fecha.value, '2027-01-01');
choose('2026-12-05');
assert.equal(fecha.value, '2026-12-05');
choose('2028-02-29');
assert.equal(fecha.value, '2028-03-01');
choose('');
assert.equal(fecha.value, '');
console.log('Fechas de alta verificadas.');
