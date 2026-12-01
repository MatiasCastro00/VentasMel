const OMINT_FOLDER_ID = '1Nnc4TGRqTQEujVj1Np35vVWpOfd3XZHC';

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
    const target = index['B' + (i + 1)]?.l?.Target || '';
    const region = target.match(/^#(?:'([^']+)'|([^!]+))!/)?.slice(1).find(Boolean);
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

async function currentOmintFile(token) {
  const query = new URLSearchParams({
    q: "'" + OMINT_FOLDER_ID + "' in parents and trashed = false",
    fields: 'nextPageToken,files(id,name,version,modifiedTime,mimeType)',
    orderBy: 'modifiedTime desc,name',
    pageSize: '100'
  });
  do {
    const response = await fetch('https://www.googleapis.com/drive/v3/files?' + query, {
      headers: {Authorization: 'Bearer ' + token}, cache: 'no-store', signal: AbortSignal.timeout(20000)
    });
    if (!response.ok) {
      const error = Error('No se pudo consultar la carpeta de precios en Google Drive.');
      error.status = response.status;
      throw error;
    }
    const page = await response.json();
    const file = page.files.find(file => !file.mimeType.startsWith('application/vnd.google-apps.') && /\.xlsx?$/i.test(file.name));
    if (file) return file;
    if (!page.nextPageToken) return null;
    query.set('pageToken', page.nextPageToken);
  } while (true);
}

async function loadOmintRates(token, previous) {
  const file = await currentOmintFile(token);
  if (!file) {
    const error = Error('La carpeta de precios no tiene un Excel disponible.');
    error.emptyFolder = true;
    throw error;
  }
  const revision = [file.id, file.version, file.modifiedTime].join('/');
  if (previous?.revision === revision) return previous;
  const url = new URL('https://drive.usercontent.google.com/download');
  url.search = new URLSearchParams({id: file.id, export: 'download', confirm: 't'});
  const response = await fetch(url, {cache: 'no-store', credentials: 'omit', signal: AbortSignal.timeout(30000)});
  if (!response.ok) throw Error('No se pudo descargar el Excel de precios.');
  const data = readOmintWorkbook(await response.arrayBuffer());
  return {...data, revision, filename: file.name};
}
