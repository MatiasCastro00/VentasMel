const validOmintMonth = month => /^20\d{2}-(?:0[1-9]|1[0-2])$/.test(month);

const familyProvider = provider => ['Premedic','DoctoRed'].includes(provider);

// Clasificación comercial para la atención habitual; no implica gratuidad de todas las prestaciones.
const planCopays = (provider,plan) => {
  const withCopays={Omint:['2500_20','2600_20','4021_20','4500_20','6500_20','COMUNIDAD_CC'],DoctoRed:['500 PLUS'],Premedic:['C-100','200']};
  const withoutCopays={Omint:['1500_22','2500_24','2600_25','4021_22','4500_23','4500_23C','4500_PYME','6500_21','6500_21C','6500_PYME','8500_21','8500_PYME','COMUNIDAD_SC'],DoctoRed:['1000','2000','3000'],Premedic:['300','400','500']};
  const code=String(plan||'').toUpperCase();
  if(withCopays[provider]?.includes(code))return 'Con copagos';
  if(withoutCopays[provider]?.includes(code))return 'Sin copagos';
  return 'Copagos a confirmar';
};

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
