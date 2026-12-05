const MaterialesDrive = (() => {
  const providers = {
    Sancor: {id: '12007wpq8sPfNSpI2NP0V1mW7vCBPMeBK', folders: {
      '1PXEtSDQSmtFJREjEevPP05rtUJ40XjdJ': 'Cartilla', '1wXqPQ7rv0_y_Fqw0bChvw7gYHHetBG0V': 'Cobertura'
    }},
    Omint: {id: '1DHo1HG8HnsEV6Fjwh13Nv77Wl5xrYU_J', folders: {
      'CUADROS DE COBERTURA': 'Cobertura'
    }},
    Avalian: {id: '1LPv9tytJvtGhoXvdzQGEd5Wivt7mVTNI', folders: {
      'AVALIAN CARTILLA INTERIOR': 'Cartilla', 'AMBA RESUMEN DE CARTILLA PLANES': 'Cartilla', 'BENEFICIOS PLANES': 'Cobertura'
    }},
    Premedic: {id: '1M81z94e6ikKanb2uQOLnbtsfLaMnxz5h', folders: {
      'CARTILLAS ACTUALIZADAS': 'Cartilla', 'COBERTURA DE CADA PLAN': 'Cobertura',
      'PLAN BETA': 'Información del plan', 'PLAN SIMPLE': 'Información del plan', 'PLAN JOVEN': 'Información del plan'
    }},
    DoctoRed: {id: '1E9_BtF_OMSp_wC7i2RWxLyQ_RC5yItXl', folders: {
      'CARTILLAS ACTUALIZADAS TODO EL PAIS': 'Cartilla', 'PRESTADORES SEGUN PLAN': 'Cartilla',
      'ALCANCE DE COBERTURA': 'Cobertura', 'PLANES/BENEFICIOS': 'Beneficios'
    }}
  };
  const normalize = value => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/_/g, ' ').replace(/\s+/g, ' ').trim();
  const sort = (a,b) => a.localeCompare(b, 'es-AR', {numeric:true, sensitivity:'base'});
  const folderType = 'application/vnd.google-apps.folder';
  const noPlan = 'Sin plan indicado';
  const noZone = 'Sin zona indicada';
  function planNames(provider, name, path) {
    const title = normalize([...path.slice(1), name].join(' '));
    if (provider === 'Avalian') {
      return [...new Set(title.match(/\b(?:SUPERIOR PLUS|SUPERIOR|INTEGRAL|SELECTA|CERCA|HOY)\b/g) || [])];
    }
    if (provider === 'Omint') {
      const variant = normalize(name).match(/\b(\d{4})[ -]+(\d{2}|PYME|OMINT VOS)\b/);
      if (variant) return [variant[1] + '-' + variant[2]];
    }
    const numbers = {
      Sancor: /(?:^|[^A-Z0-9])(?:F|S)?(800\s?DF|700|800|1000|1500|3000|3500|4000|4500|5000|6000)B?\b/g,
      Omint: /(?:^|[^0-9])(2500|4021|4500|6500|8500)\b/g,
      Premedic: /(?:^|[^A-Z0-9])(C\s?100|200|300|400|500|PMO|PS|(?:POR )?APORTES)\b/g,
      DoctoRed: /(?:^|[^0-9])(500|1000|2000|3000)\b/g
    };
    const plans = Array.from(title.matchAll(numbers[provider]), match => match[1].replace(/^POR /,'').replace(/\s/g,''));
    if (provider === 'Premedic') {
      const special = normalize(path[0]).match(/^PLAN (BETA|JOVEN|SIMPLE)/);
      if (special) plans.push(special[1]);
    }
    if (/\bPLAN POR APORTES\b/.test(title)) plans.push('APORTES');
    // También se incorporan códigos nuevos cuando Drive los identifica como plan.
    for (const match of title.matchAll(/\bPLAN\s*([A-Z]?\d{2,5}[A-Z]{0,2})\b/g)) {
      const code = match[1];
      if (!plans.some(p => code === p || (provider === 'Sancor' && [p+'B','F'+p,'S'+p].includes(code)))) plans.push(code);
    }
    // “Desde 1000” es el alcance que declara el documento.
    if (provider === 'Sancor' && /DESDE\s+1000\b/.test(title)) return ['Desde 1000'];
    return [...new Set(plans)];
  }
  const places = [
    'AMBA','CABA','ZONA SUR','ZONA NORTE','ZONA OESTE','LA PLATA','ZARATE','CAMPANA',
    'PATAGONIA','CIPOLLETTI','VIEDMA','VALLE RIO NEGRO','ROSARIO','MDQ','TANDIL','BBLANCA',
    'BUENOS AIRES','CATAMARCA','CHACO','CHUBUT','CORDOBA','CORRIENTES','ENTRE RIOS','FORMOSA',
    'JUJUY','LA PAMPA','LA RIOJA','MENDOZA','MISIONES','NEUQUEN','RIO NEGRO','SALTA','SAN JUAN',
    'SAN LUIS','SANTA CRUZ','SANTA FE','SANTIAGO DEL ESTERO','TIERRA DEL FUEGO','TUCUMAN','NACIONAL','INTERIOR'
  ];
  function zonePaths(path, name) {
    const zones = [];
    function add(zone) {
      if (!zones.includes(zone)) zones.push(zone);
    }
    const base = normalize(path[0]);
    if (base.startsWith('AMBA ')) add('AMBA');
    if (base === 'AVALIAN CARTILLA INTERIOR') add('INTERIOR');
    for (const part of path.slice(1)) {
      const label = normalize(part);
      if (/^PLANES (AMBA|PATAGONIA)$/.test(label)) add(label.slice(7));
      else if (/^AMBA\W/.test(label)) add('AMBA');
      else if (/^PRESTADORES PATAGONIA$/.test(label)) add('PATAGONIA');
      else if (!/CARTILLA|PLAN|ACTUALIZADO|PRESTADOR|PUBLICITARIO|FLYER|COBERTURA|CARRUSEL/.test(label)) add(label);
    }
    const title = normalize(name);
    const region = zones.at(-1);
    const matches = places.filter(place => new RegExp('\\b' + place + '\\b').test(title));
    const named = matches.filter(place => !zones.includes(place) && !matches.some(other => other !== place && other.includes(place)))
      .filter(place => !region || (place !== 'INTERIOR' && ['PATAGONIA','AMBA','INTERIOR'].includes(region)));
    if (named.length) return named.map(place => [...zones,({MDQ:'MAR DEL PLATA', BBLANCA:'BAHIA BLANCA'})[place] || place]);
    return zones.length ? [zones] : [];
  }
  // Estas cartillas enumeran CABA y GBA, pero Drive no indica la zona en el nombre ni en la carpeta.
  const sancorCartillasAmba = new Set(['16iy3D2c8sSoTFG6FZ2Aq4GN1pTdYjDao','1Panuydod7dSmgjPH_58ODDUZEjuBR7Be']);
  function describe(provider, kind, path, file) {
    const title = normalize(file.name);
    let type = kind;
    if (/CARTILLA|PRESTADORES/.test(title) || path.slice(1).some(p => /CARTILLA/.test(normalize(p)))) type = 'Cartilla';
    if (/DETALLE DE COBERTURA/.test(normalize(path.join(' ')))) type = 'Cobertura';
    const plans = planNames(provider,file.name,path);
    const zones = zonePaths(path,file.name).map(parts => parts.join(' › '));
    if (!zones.length && provider === 'Sancor' && type === 'Cartilla' && sancorCartillasAmba.has(file.id)) zones.push('AMBA');
    return {...file, type, path, plans:plans.length ? plans : [noPlan], zones};
  }
  function matchesPlan(doc, provider, plan) {
    if (provider === 'Omint' && plan.includes('-') && doc.plans.includes(plan.split('-')[0])) return true;
    return doc.plans.includes(plan) || (provider === 'Sancor' && /^\d+$/.test(plan) && Number(plan) >= 1000 && doc.plans.includes('Desde 1000'));
  }
  function matchesZone(doc, zone) {
    return doc.zones.some(area => zone === area || zone.startsWith(area + ' › ') || area.startsWith(zone + ' › '));
  }
  function matchesShareZone(doc, provider, zone, includeUnzoned) {
    if (provider === 'Sancor' && doc.type === 'Cobertura') return true;
    return zone === '*' || matchesZone(doc,zone) ||
      (!doc.zones.length && (zone === noZone || includeUnzoned || doc.type !== 'Cartilla'));
  }
  async function readCatalog(provider, list, signal) {
    const config = providers[provider];
    const roots = await list(config.id, signal);
    const queue = [];
    for (const folder of roots.filter(f => f.mimeType === folderType)) {
      const name = normalize(folder.name).replace(/\s*\.$/, '').replace(/-\d{8}T.*$/, '');
      const kind = config.folders[folder.id] || config.folders[name];
      if (kind) queue.push({id:folder.id, resourceKey:folder.resourceKey, path:[folder.name], kind});
    }
    if (!queue.length) throw Error('Drive no mostró carpetas públicas de cartillas ni coberturas para esta prepaga.');
    const documents = [];
    while (queue.length) {
      signal.throwIfAborted();
      await Promise.all(queue.splice(0,6).map(async ({id,resourceKey,path,kind}) => {
        for (const file of await list(id, signal, resourceKey)) {
          if (file.mimeType === folderType) queue.push({id:file.id, resourceKey:file.resourceKey, path:[...path,file.name], kind});
          else if (!file.mimeType.startsWith('application/vnd.google-apps.')) documents.push(describe(provider,kind,path,file));
        }
      }));
    }
    return documents.sort((a,b) => sort(a.type,b.type) || sort(a.name,b.name) || sort(a.id,b.id));
  }
  return {providers, noPlan, noZone, sort, describe, readCatalog, matchesPlan, matchesZone, matchesShareZone};
})();
if (typeof module !== 'undefined' && module.exports) module.exports = MaterialesDrive;
