const assert = require('node:assert/strict');
const XLSX = require('./vendor/xlsx.full.min.js');
const {readOmintWorkbook} = require('./scripts/sync-omint.cjs');

const regions = [
  ['AMBA', ['AMBA']],
  ['Córdoba', ['Córdoba']],
  ['Santa Fe', ['Santa Fe']],
  ['Salta - Tucumán - Neuquén - Río Negro', ['Salta', 'Tucumán', 'Neuquén', 'Río Negro']],
  ['Chubut - Santa Cruz', ['Chubut', 'Santa Cruz']],
  ['Bs As - La Rioja - Catamarca - San Juan - San Luis - Jujuy - Stgo. Del Estero - Entre Ríos - Corrientes - Misiones - Formosa - Chaco - Tierra del Fuego',
    ['Provincia de Buenos Aires', 'La Rioja', 'Catamarca', 'San Juan', 'San Luis', 'Jujuy', 'Santiago del Estero', 'Entre Ríos', 'Corrientes', 'Misiones', 'Formosa', 'Chaco', 'Tierra del Fuego']],
  ['Mendoza ', ['Mendoza']]
];

function makeWorkbook({duplicate = false, missing = false, links = false} = {}) {
  const book = XLSX.utils.book_new();
  const provinces = regions.flatMap(([, names], i) => names.map(name => ({name, region: i + 1})));
  const index = XLSX.utils.aoa_to_sheet([
    ['Precios EMPRESAS'], ['Vigentes a Enero 2027'], [], ['Provincia', 'Precios'],
    ...provinces.map(({name}) => [name, 'ver'])
  ]);
  provinces.forEach(({region}, i) => {
    if (links) index['B' + (i + 5)].l = {Target: `#'${region}'!A1`};
    else if (i === 0) index['B5'].l = {Target: '#HojaAnterior!A1'};
  });
  XLSX.utils.book_append_sheet(book, index, 'Provincias');
  regions.forEach(([heading], i) => {
    if (missing && i === 0) return;
    const sheet = XLSX.utils.aoa_to_sheet([
      ['Precios EMPRESAS'], ['Vigentes a Enero 2027'], [heading], [], [], [],
      ['Planes 201602', 'Ver'], ['Planes B', 'Ver'], [], ['Planes 201602'],
      ['', '00 - 25', '26 - 35', '36 - 54', '55 - 59', '60 +', '', 'Hijo 1', 'Hijo 2 o +'],
      ['Plan 2500_24'], ['1 a 10 cápitas', 100 + i, 200 + i, 300, 400, 500, '', 60, 70],
      ['Planes B'], ['Disponibles exclusivamente para Holdings de hasta 25 capitas inclusive.'],
      ['Plan 2500_20', 10, 20, 30, 40, 50, '', 6, 7]
    ]);
    XLSX.utils.book_append_sheet(book, sheet, String(i + 1));
    if (duplicate && i === 0) XLSX.utils.book_append_sheet(book, sheet, 'AMBA-duplicada');
  });
  return XLSX.write(book, {type: 'buffer', bookType: links ? 'xls' : 'xlsx'});
}

for (const links of [false, true]) {
  const data = readOmintWorkbook(makeWorkbook({links}));
  assert.equal(data.provinces.length, 23);
  assert.equal(data.source, 'Vigentes a Enero 2027');
  regions.forEach(([, names], i) => names.forEach(name => {
    assert.equal(data.provinceGroup[name], String(i + 1));
    assert.equal(data.groups[data.provinceGroup[name]][0].rows[0].prices[1], 200 + i);
  }));
}
assert.throws(() => readOmintWorkbook(makeWorkbook({missing: true})), /Falta la hoja de precios de AMBA/);
assert.throws(() => readOmintWorkbook(makeWorkbook({duplicate: true})), /Falta la hoja de precios de AMBA/);
console.log('Verificadas las 23 provincias, las hojas compartidas, los XLS anteriores y los XLSX con enlaces rotos o ausentes.');
