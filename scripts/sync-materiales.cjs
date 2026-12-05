const fs = require('node:fs');
const path = require('node:path');
const {createHash} = require('node:crypto');
const {setTimeout: delay} = require('node:timers/promises');
const {providers,readCatalog} = require('../materiales-drive.js');

const entities = {amp:'&',quot:'"',apos:"'",lt:'<',gt:'>',nbsp:' '};
function decodeHtml(value) {
  return value.replace(/&(#x[\da-f]+|#\d+|amp|quot|apos|lt|gt|nbsp);/gi,(entity,key) => {
    if (!key.startsWith('#')) return entities[key.toLowerCase()];
    const hex = key[1].toLowerCase() === 'x';
    const point = parseInt(key.slice(hex ? 2 : 1),hex ? 16 : 10);
    return point <= 0x10ffff ? String.fromCodePoint(point) : entity;
  });
}

function publicEntries(html) {
  if (!html.includes('class="flip-entries"')) throw Error('Drive no devolvió una carpeta pública.');
  const entries = html.split(/<div\b[^>]*\bclass="flip-entry"[^>]*\bid="entry-/).slice(1);
  return entries.map(entry => {
    const id = entry.match(/^([\w-]+)"/)?.[1];
    const title = entry.match(/class="flip-entry-title">([^<]+)</)?.[1];
    const href = entry.match(/<a\b[^>]*href="([^"]+)"/)?.[1];
    if (!id || !title || !href) throw Error('Drive cambió el formato de un documento.');
    const link = new URL(decodeHtml(href),'https://drive.google.com');
    const folder = link.pathname.includes('/folders/');
    const iconType = entry.match(/\/type\/([\w.+-]+\/[\w.+-]+)/)?.[1];
    if (!folder && !iconType) throw Error('Falta el tipo de archivo de ' + decodeHtml(title));
    return {id,name:decodeHtml(title),mimeType:folder ? 'application/vnd.google-apps.folder' : iconType,
      ...(link.searchParams.has('resourcekey') ? {resourceKey:link.searchParams.get('resourcekey')} : {})};
  });
}

async function listFolder(id,signal,resourceKey) {
  const query = new URLSearchParams({id});
  if (resourceKey) query.set('resourcekey',resourceKey);
  const url = 'https://drive.google.com/embeddedfolderview?' + query;
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await fetch(url,{signal:AbortSignal.any([signal,AbortSignal.timeout(30000)])});
      if (!response.ok) throw Error('HTTP ' + response.status);
      return publicEntries(await response.text());
    } catch (err) {
      if (attempt >= 3 || signal.aborted) throw Error('No se pudo leer la carpeta ' + id + ': ' + err.message);
      await delay(1000 * attempt);
    }
  }
}

const extensions = {
  'application/pdf':'pdf','image/png':'png','image/jpeg':'jpg',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':'xlsx',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document':'docx'
};
async function copyPublicFile(doc, previous, directory) {
  const query = new URLSearchParams({id:doc.id, export:'download', confirm:'t'});
  if (doc.resourceKey) query.set('resourcekey',doc.resourceKey);
  const url = 'https://drive.usercontent.google.com/download?' + query;
  for (let attempt = 1; ; attempt++) {
    try {
      if (previous?.modified && previous.asset && fs.existsSync(path.join(directory,previous.asset))) {
        const head = await fetch(url,{method:'HEAD',signal:AbortSignal.timeout(30000)});
        if (head.ok && !head.headers.get('content-type')?.includes('text/html') && head.headers.get('last-modified') === previous.modified) {
          return {asset:previous.asset,modified:previous.modified};
        }
      }
      const response = await fetch(url,{signal:AbortSignal.timeout(90000)});
      if ([401,403,404].includes(response.status) || (response.ok && response.headers.get('content-type')?.includes('text/html'))) {
        await response.body?.cancel();
        return {capabilities:{canDownload:false}};
      }
      if (!response.ok) {
        await response.body?.cancel();
        throw Error('HTTP ' + response.status);
      }
      const bytes = Buffer.from(await response.arrayBuffer());
      if (!bytes.length || /^\s*(<!doctype html|<html)/i.test(bytes.subarray(0,128).toString())) throw Error('Descarga incompleta');
      const hash = createHash('sha256').update(bytes).digest('hex');
      const asset = hash + '.' + (extensions[doc.mimeType] || 'bin');
      fs.writeFileSync(path.join(directory,asset),bytes);
      return {asset,modified:response.headers.get('last-modified')};
    } catch (err) {
      if (attempt >= 3) throw Error('No se pudo sincronizar «' + doc.name + '»: ' + err.message);
      await delay(1000 * attempt);
    }
  }
}

function cartillasOmint() {
  const folder = path.resolve(__dirname,'../materiales/cartillas-omint');
  return fs.readdirSync(folder).filter(name => name.endsWith('.pdf')).sort().reverse().map(asset => {
    const match = /^Omint (4021|4500) - (Capital Federal|GBA Zona (?:Norte|Oeste|Sur)) - (\d{4})-(\d{2})-(\d{2})\.pdf$/.exec(asset);
    if (!match) throw Error('Revisá el plan, la zona y la fecha de ' + asset);
    const [,plan,zone,year,month,day] = match;
    return {
      id:'omint/' + asset, asset, bundled:true, mimeType:'application/pdf', type:'Cartilla',
      name:`Cartilla ${plan} - ${zone} - ${day}-${month}-${year}.pdf`,
      plans:[plan], zones:[zone.toUpperCase().replace('GBA ', 'GBA › ')]
    };
  });
}

function coberturasOmint(documents) {
  return documents.filter(doc => doc.type === 'Cobertura').flatMap(doc => {
    const plans = [...new Set(doc.plans.map(plan => plan.split('-')[0]))]
      .filter(plan => plan === '4021' || plan === '4500');
    return plans.length ? [{...doc,plans}] : [];
  });
}

async function sync(checkout) {
  if (!checkout) throw Error('Indicá el checkout de la rama materiales-publicos.');
  const directory = path.resolve(checkout,'archivos');
  const destination = path.resolve(__dirname,'../materiales');
  fs.mkdirSync(directory,{recursive:true});
  fs.mkdirSync(destination,{recursive:true});
  const references = new Set();
  for (const provider of Object.keys(providers)) {
    const output = path.join(destination,provider + '.json');
    const previous = fs.existsSync(output) ? JSON.parse(fs.readFileSync(output,'utf8')) : [];
    const previousById = new Map(previous.map(row => [row.id,row]));
    const documents = await readCatalog(provider,listFolder,new AbortController().signal);
    const selected = provider === 'Omint' ? coberturasOmint(documents) : documents;
    const rows = selected.map(({id,name,mimeType,resourceKey,type,plans,zones}) =>
      ({id,name,mimeType,resourceKey,type,plans,zones}));
    for (let start = 0; start < rows.length; start += 6) {
      await Promise.all(rows.slice(start,start+6).map(async row => {
        Object.assign(row,await copyPublicFile(row,previousById.get(row.id),directory));
        if (row.asset) references.add(row.asset);
      }));
      if (start % 120 === 114) console.log(provider + ': ' + (start+6) + '/' + rows.length);
    }
    if (provider === 'Omint') rows.unshift(...cartillasOmint());
    fs.writeFileSync(output,JSON.stringify(rows) + '\n');
    console.log(provider + ': ' + rows.filter(row => row.asset).length + '/' + rows.length + ' adjuntos públicos.');
  }
  for (const name of fs.readdirSync(directory)) {
    if (/^[a-f0-9]{64}\.\w+$/.test(name) && !references.has(name)) fs.unlinkSync(path.join(directory,name));
  }
}
module.exports = {publicEntries,cartillasOmint,coberturasOmint};
if (require.main === module) sync(process.argv[2]).catch(error => {console.error(error.message); process.exitCode = 1;});
