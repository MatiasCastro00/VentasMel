async function loadOmintRates(previous) {
  const response = await fetch('omint-rates.json', {cache:'no-store',signal:AbortSignal.timeout(15000)});
  if (!response.ok) throw Error('No se pudo cargar la lista de precios. Reintentá la consulta.');
  const catalog = await response.json();
  if (catalog.error) throw Error(catalog.error);
  if (!catalog.revision || !catalog.provinces?.length || !catalog.groups || !catalog.provinceGroup) {
    throw Error('La lista publicada está incompleta.');
  }
  return previous?.revision === catalog.revision ? previous : catalog;
}
