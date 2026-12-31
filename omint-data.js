const validOmintMonth = month => /^20\d{2}-(?:0[1-9]|1[0-2])$/.test(month);

const familyProvider = provider => ['Premedic','DoctoRed'].includes(provider);

async function loadOmintMonths(provider='Omint') {
  if(provider!=='Omint'&&!familyProvider(provider))throw Error('Prepaga no disponible.');
  const response = await fetch(provider==='Omint'?'omint-history/index.json':`family-rates/${provider}/index.json`, {cache:'no-store',signal:AbortSignal.timeout(15000)});
  if (!response.ok) throw Error('No se pudo consultar los meses guardados.');
  const entries = await response.json();
  if (!Array.isArray(entries) || entries.some(entry => !validOmintMonth(entry?.month) || !entry.source || !entry.revision) ||
      new Set(entries.map(entry=>entry.month)).size!==entries.length) throw Error('El historial de precios está incompleto.');
  return entries.sort((a,b)=>b.month.localeCompare(a.month));
}

async function loadOmintRates(previous, month='', provider='Omint') {
  if(provider!=='Omint'&&!familyProvider(provider))throw Error('Prepaga no disponible.');
  if (month && !validOmintMonth(month)) throw Error('El mes seleccionado no es válido.');
  const file = provider==='Omint'?(month ? `omint-history/${month}.json` : 'omint-rates.json'):`family-rates/${provider}/${month||'latest'}.json`;
  const response = await fetch(file, {cache:'no-store',signal:AbortSignal.timeout(15000)});
  if (!response.ok) throw Error('No se pudo cargar la lista de precios. Reintentá la consulta.');
  const catalog = await response.json();
  if (catalog.error) throw Error(catalog.error);
  if(provider!=='Omint'&&(catalog.provider!==provider||(month&&catalog.month!==month)))throw Error('La lista no corresponde a la prepaga o al mes seleccionado.');
  if (!catalog.revision || !catalog.provinces?.length || !catalog.groups || !catalog.provinceGroup) {
    throw Error('La lista publicada está incompleta.');
  }
  return previous?.revision === catalog.revision && previous?.syncWarning===catalog.syncWarning ? previous : catalog;
}
