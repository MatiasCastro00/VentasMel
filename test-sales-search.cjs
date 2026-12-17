const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const app = vm.createContext({
  URL,
  document: {currentScript: {src:'https://example.org/app.js'}, addEventListener() {}}
});
for (const file of ['sales-search.js','app.js']) {
  vm.runInContext(fs.readFileSync(__dirname+'/'+file,'utf8'),app);
}

const excelDate = (Date.UTC(2027,0,1)-Date.UTC(1899,11,30))/86400000;
const results = ['01/12/2025','2027-01-20','','1/12/2026',excelDate,'31/02/2026']
  .map(date=>({row:{values:[date]}}));
const groups = app.groupSalesByMonth(results,false);
assert.deepEqual(Array.from(groups,g=>g.label),[
  'Enero de 2027','Diciembre de 2026','Diciembre de 2025','Sin fecha de alta válida'
]);
assert.deepEqual([...groups[0].items],[results[1],results[4]]);
assert.deepEqual([...groups[3].items],[results[2],results[5]]);
assert.deepEqual(Array.from(app.groupSalesByMonth(results,true),g=>g.label),[
  'Diciembre de 2025','Diciembre de 2026','Enero de 2027','Sin fecha de alta válida'
]);
assert.equal(app.groupSalesByMonth([],false).length,0);
console.log('Agrupación mensual de ventas verificada.');
