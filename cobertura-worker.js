// El índice se descarga y se consulta fuera del hilo que dibuja la página.
function normalizeName(value) {
  return value.normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase()
    .replace(/[^a-z0-9]+/g,' ').replace(/\bhtal\b/g,'hospital').trim();
}

function searchTerms(value) {
  const terms = new Map();
  for (const part of value.split(',')) {
    const label = part.trim();
    const name = normalizeName(label).replace(/^(?:dr|dra|doctor|doctora) /,'');
    if (!name || terms.has(name)) continue;
    const words = name.split(' ');
    const patterns = [words.join('\\s+')];
    // Las cartillas también listan a los profesionales por apellido primero.
    if (words.length >= 2 && !/^(hospital|clinica|centro|instituto|sanatorio|fundacion|laboratorio|farmacia)\b/.test(name)) {
      for (let i=1; i<words.length; i++) patterns.push([...words.slice(i),...words.slice(0,i)].join('\\s+'));
    }
    terms.set(name,{label,pattern:new RegExp('\\b(?:' + patterns.join('|') + ')\\b')});
  }
  return [...terms.values()];
}

function prepareIndex(data) {
  if (data.version !== 1) throw Error('Formato de índice incompatible');
  for (const key of Object.keys(data.text)) {
    data.text[key] = data.text[key].map(([page,original]) => {
      const lines = original.split('\n');
      return {page,lines,normalized:lines.map(normalizeName).join('\n')};
    });
  }
  return data;
}

function findEvidence(pages,pattern) {
  for (const {page,lines,normalized} of pages) {
    const match = pattern.exec(normalized);
    if (!match) continue;
    const first = normalized.slice(0,match.index).split('\n').length - 1;
    const count = match[0].split('\n').length;
    return {page,excerpt:lines.slice(first,first+count).join(' ')};
  }
  return null;
}

function searchIndex(data,terms) {
  const groups = new Map(), evidenceByKey = new Map();
  for (const doc of data.docs) {
    if (!evidenceByKey.has(doc.key)) {
      evidenceByKey.set(doc.key,terms.map(term => findEvidence(data.text[doc.key],term.pattern)));
    }
    const found = evidenceByKey.get(doc.key);
    if (!found.some(Boolean)) continue;
    for (const plan of doc.plans) {
      // Dos cartillas sin plan identificado no prueban una coincidencia para un mismo plan.
      const key = plan === 'Sin plan indicado' ? doc.id : plan;
      if (!groups.has(key)) groups.set(key,{plan,matches:Array(terms.length).fill(null)});
      const group = groups.get(key);
      found.forEach((hit,i) => {
        if (hit && !group.matches[i]) group.matches[i] = {...hit,doc};
      });
    }
  }
  return [...groups.values()].map(group => ({...group,count:group.matches.filter(Boolean).length}))
    .sort((a,b) => b.count-a.count || a.plan.localeCompare(b.plan,'es',{numeric:true}));
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {searchTerms,prepareIndex,searchIndex};
} else {
  importScripts('vendor/jszip.min.js','materiales-drive.js');
  const cache = new Map();
  async function loadProvider(name) {
    const response = await fetch('materiales/buscador/' + encodeURIComponent(name) + '.zip',{cache:'no-cache'});
    if (!response.ok) throw Error('Índice no disponible');
    const zip = await JSZip.loadAsync(await response.arrayBuffer());
    return prepareIndex(JSON.parse(await zip.file('indice.json').async('string')));
  }
  self.onmessage = async ({data:{id,query}}) => {
    const terms = searchTerms(query);
    const results = [], failed = [];
    if (terms.length) await Promise.all(Object.keys(MaterialesDrive.providers).map(async name => {
      if (!cache.has(name)) cache.set(name,loadProvider(name).catch(err => {cache.delete(name); throw err;}));
      try {
        const index = await cache.get(name);
        results.push({name,groups:searchIndex(index,terms)});
      } catch { failed.push(name); }
    }));
    self.postMessage({id,terms:terms.map(term => term.label),results,failed});
  };
}
