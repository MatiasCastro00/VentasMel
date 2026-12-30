const fs = require('node:fs');
const path = require('node:path');
const {createHash} = require('node:crypto');
const XLSX = require('../vendor/xlsx.full.min.js');
const OMINT_FOLDER_ID = '1Nnc4TGRqTQEujVj1Np35vVWpOfd3XZHC';

function provinceKey(value) {
  const key = String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/\./g, '').trim().replace(/\s+/g, ' ');
  if (key === 'bs as' || key === 'buenos aires') return 'provincia de buenos aires';
  if (key === 'stgo del estero') return 'santiago del estero';
  return key;
}

function regionForProvince(book, cell, province) {
  // The old XLS files and newer XLSX files may represent internal links differently.
  const formulaTarget = cell?.f?.match(/^HYPERLINK\s*\(\s*"([^"]+)"/i)?.[1];
  const target = cell?.l?.Target || formulaTarget || '';
  const link = target.match(/^#?(?:'((?:[^']|'')+)'|([^!#]+))!\$?[A-Z]+\$?\d+$/i);
  const linkedSheet = link && (link[1] || link[2]).replace(/''/g, "'");
  if (linkedSheet && linkedSheet !== 'Provincias' && book.Sheets[linkedSheet]) return linkedSheet;

  // A workbook can have broken or missing hyperlinks. Match the explicit region
  // heading instead of assuming sheet order or reusing a prior month's mapping.
  const wanted = provinceKey(province);
  const candidates = book.SheetNames.filter(name => {
    if (name === 'Provincias' || !book.Sheets[name]?.['!ref']) return false;
    const rows = XLSX.utils.sheet_to_json(book.Sheets[name], {header: 1, range: 0});
    const headingRows = rows.slice(0, 8);
    return headingRows.some(row => String(row[0] || '').split(/\s*[-\u2013\u2014]\s*/)
      .some(label => provinceKey(label) === wanted));
  });
  return candidates.length === 1 ? candidates[0] : null;
}

function readOmintWorkbook(bytes) {
  const book = XLSX.read(bytes, {type: 'array'});
  const index = book.Sheets.Provincias;
  if (!index?.['!ref']) throw Error('La lista no contiene el índice de provincias.');
  const rows = XLSX.utils.sheet_to_json(index, {header: 1, range: 0});
  const source = rows.map(row => String(row[0] || '').trim()).find(value => /^vigentes?\s+a\s+/i.test(value));
  const header = rows.findIndex(row => String(row[0]).trim() === 'Provincia');
  if (!source || header < 0) throw Error('Revisá la vigencia y el índice del archivo de precios.');

  const provinces = [], groups = Object.create(null), provinceGroup = Object.create(null);
  for (let i = header + 1; i < rows.length; i++) {
    const province = String(rows[i][0] || '').trim();
    if (!province) continue;
    const region = regionForProvince(book, index['B' + (i + 1)], province);
    if (!region || !book.Sheets[region]) throw Error('Falta la hoja de precios de ' + province + '.');
    if (!groups[region]) groups[region] = readOmintRegion(book.Sheets[region]);
    provinces.push(province);
    provinceGroup[province] = region;
  }
  if (!provinces.length) throw Error('La lista no contiene provincias.');
  return {provinces, groups, provinceGroup, source};
}

function readOmintRegion(sheet) {
  const plans = [];
  let category, plan, maximum, columns;
  const ageBands = ['00-25', '26-35', '36-54', '55-59', '60+', 'hijo1', 'hijo2o+'];
  for (const row of XLSX.utils.sheet_to_json(sheet, {header: 1})) {
    const label = String(row[0] || '').trim();
    const normalized = row.map(value => String(value).toLowerCase().replace(/\s+/g, ''));
    if (normalized.includes(ageBands[0])) {
      columns = ageBands.map(band => normalized.indexOf(band));
      if (columns.includes(-1)) throw Error('Revisá las columnas de edad e hijos de la lista.');
    }
    const section = label.match(/^Planes\s+(\S+)/i);
    if (section) {
      category = section[1];
      plan = null;
      maximum = null;
      continue;
    }
    const limit = label.match(/hasta\s+(\d+)\s+c[áa]pitas/i);
    if (limit) maximum = Number(limit[1]);
    const name = label.match(/^Plan\s+(.+)$/i);
    const tier = label.match(/^(\d+)\s+a\s+(\d+)\s+c[áa]pitas$/i);
    if (name) {
      plan = {name: name[1].trim(), category, rows: []};
      plans.push(plan);
      if (!row.slice(1).some(value => value != null && value !== '')) continue;
    } else if (!tier) continue;
    if (!columns || !plan || !category) throw Error('No se pudo identificar el plan y sus columnas.');
    const min = tier ? Number(tier[1]) : 1;
    const max = tier ? Number(tier[2]) : maximum;
    if (!max || max < min || plan.rows.some(row => min <= row.max && max >= row.min)) throw Error('Revisá los tramos del plan ' + plan.name + '.');
    const prices = columns.map(column => {
      const value = row[column];
      if (typeof value === 'number' && Number.isFinite(value) && value > 0) return value;
      if (/^consultar con producto$/i.test(String(value).trim())) return null;
      throw Error('Hay un precio ilegible en el plan ' + plan.name + '.');
    });
    plan.rows.push({min, max, prices});
  }
  if (!plans.length || plans.some(plan => !plan.rows.length)) throw Error('La lista contiene planes sin tramos de precios.');
  return plans;
}

async function request(url, method = 'GET') {
  const response = await fetch(url, {method, signal: AbortSignal.timeout(30000)});
  if (!response.ok) throw Error('Drive respondió ' + response.status);
  return response;
}

function listWorkbooks(html) {
  if (!html.includes('class="flip-entries"')) throw Error('Drive no devolvió el listado de la carpeta.');
  const entries = html.split(/<div\b[^>]*\bclass="flip-entry"[^>]*\bid="entry-/).slice(1);
  return entries.flatMap(entry => {
    const id = entry.match(/^([\w-]+)"/)?.[1];
    const title = entry.match(/class="flip-entry-title">([^<]+)</)?.[1];
    if (!id || !title) throw Error('No se pudo identificar un archivo de la carpeta.');
    const name = title.replace(/&amp;/g,'&').replace(/&quot;/g,'"').replace(/&#39;/g,"'");
    return /\.xlsx?$/i.test(name) ? [{id,name}] : [];
  });
}

function downloadUrl(file) {
  return 'https://drive.usercontent.google.com/download?' + new URLSearchParams({id:file.id,export:'download',confirm:'t'});
}

async function latestWorkbook(files) {
  if (files.length <= 1) return files[0];
  const dated = await Promise.all(files.map(async file => {
    const response = await request(downloadUrl(file), 'HEAD');
    const modified = Date.parse(response.headers.get('last-modified'));
    if (!Number.isFinite(modified)) throw Error('Drive no indicó la fecha de modificación de ' + file.name);
    return {...file,modified};
  }));
  return dated.sort((a,b) => b.modified - a.modified || a.id.localeCompare(b.id))[0];
}

async function readFolder() {
  const response = await request('https://drive.google.com/embeddedfolderview?id=' + OMINT_FOLDER_ID);
  const file = await latestWorkbook(listWorkbooks(await response.text()));
  if (!file) return {error:'La carpeta de Omint no contiene un Excel de precios.'};
  const workbook = await request(downloadUrl(file));
  const data = readOmintWorkbook(await workbook.arrayBuffer());
  const revision = createHash('sha256').update(JSON.stringify([file,data])).digest('hex');
  return {...data,revision,filename:file.name};
}

function catalogMonth(source) {
  const months = ['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];
  const match = String(source || '').trim().toLowerCase().match(/^vigentes?\s+a\s+(\w+)\s+(?:de\s+)?(20\d{2})$/);
  if (!match) return null;
  const month = months.indexOf(match[1] === 'setiembre' ? 'septiembre' : match[1]);
  return month < 0 ? null : `${match[2]}-${String(month + 1).padStart(2,'0')}`;
}

function archiveOmintCatalog(catalog, directory = 'omint-history') {
  const month = catalogMonth(catalog?.source);
  if (!month || catalog.error || !catalog.revision || !catalog.filename || !catalog.provinces?.length ||
      !catalog.groups || !catalog.provinceGroup || !catalog.provinces.every(province =>
        catalog.groups[catalog.provinceGroup[province]]?.length)) return false;
  fs.mkdirSync(directory, {recursive:true});
  const indexPath = path.join(directory, 'index.json');
  const previous = fs.existsSync(indexPath) ? JSON.parse(fs.readFileSync(indexPath,'utf8')) : [];
  if (!Array.isArray(previous)) throw Error('El índice histórico de Omint es inválido.');
  const entry = {month,source:catalog.source,revision:catalog.revision,filename:catalog.filename};
  const index = [...previous.filter(item => item.month !== month),entry].sort((a,b) => b.month.localeCompare(a.month));
  fs.writeFileSync(path.join(directory,month + '.json'),JSON.stringify(catalog) + '\n');
  fs.writeFileSync(indexPath,JSON.stringify(index) + '\n');
  return true;
}

async function sync() {
  // Keep the previously published valid list, even if Drive fails or replaces it.
  if (fs.existsSync('omint-rates.json')) {
    let previous;
    try { previous = JSON.parse(fs.readFileSync('omint-rates.json','utf8')); }
    catch (error) { console.warn('No se pudo leer la lista anterior: ' + error.message); }
    if (previous) archiveOmintCatalog(previous);
  }
  let catalog;
  try {
    catalog = await readFolder();
  } catch (error) {
    console.error(error.message);
    catalog = {error:'No se pudo verificar la lista de Omint en Drive. Volvé a intentar después de la próxima sincronización.'};
    process.exitCode = 1;
  }
  if (!catalog.error && !archiveOmintCatalog(catalog)) console.warn('No se pudo determinar el mes de vigencia para el historial.');
  fs.writeFileSync('omint-rates.json', JSON.stringify(catalog) + '\n');
}

module.exports = {readOmintWorkbook,listWorkbooks,catalogMonth,archiveOmintCatalog};
if (require.main === module) sync().catch(error => {console.error(error); process.exitCode=1});
