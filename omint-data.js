const validOmintMonth = month => /^20\d{2}-(?:0[1-9]|1[0-2])$/.test(month);

async function loadOmintMonths() {
  const response = await fetch('omint-history/index.json', {cache:'no-store',signal:AbortSignal.timeout(15000)});
  if (!response.ok) throw Error('No se pudo consultar los meses guardados.');
  const entries = await response.json();
  if (!Array.isArray(entries) || entries.some(entry => !validOmintMonth(entry?.month) || !entry.source || !entry.revision) ||
      new Set(entries.map(entry=>entry.month)).size!==entries.length) throw Error('El historial de precios está incompleto.');
  return entries.sort((a,b)=>b.month.localeCompare(a.month));
}

async function loadOmintRates(previous, month='') {
  if (month && !validOmintMonth(month)) throw Error('El mes seleccionado no es válido.');
  const file = month ? `omint-history/${month}.json` : 'omint-rates.json';
  const response = await fetch(file, {cache:'no-store',signal:AbortSignal.timeout(15000)});
  if (!response.ok) throw Error('No se pudo cargar la lista de precios. Reintentá la consulta.');
  const catalog = await response.json();
  if (catalog.error) throw Error(catalog.error);
  if (!catalog.revision || !catalog.provinces?.length || !catalog.groups || !catalog.provinceGroup) {
    throw Error('La lista publicada está incompleta.');
  }
  return previous?.revision === catalog.revision ? previous : catalog;
}
