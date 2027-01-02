(function () {
const plain = text => String(text || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().trim();

function amount(text) {
  const match = String(text).match(/\$\s*(-?\s*[\d.,\s]+)/);
  if (!match) return null;
  let raw = match[1].replace(/\s/g, '').replace(/[^\d.,-]/g, '');
  if (raw.includes(',') && raw.includes('.')) raw = raw.lastIndexOf(',') > raw.lastIndexOf('.') ? raw.replaceAll('.', '').replace(',', '.') : raw.replaceAll(',', '');
  else if (raw.includes(',')) raw = raw.replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+$/.test(raw)) raw = raw.replaceAll('.', '');
  const value = Number(raw);
  return Number.isFinite(value) ? value : null;
}

function parseAvalian(lines) {
  const result = { provider: 'Avalian', name: '', plan: '', value: null, discounts: [] };
  let inPrices = false;
  for (const text of lines) {
    const normalized = plain(text);
    if (normalized.startsWith('NOMBRE DEL TITULAR:')) result.name = String(text).replace(/^\s*Nombre\s+del\s+titular\s*:\s*/i, '').split(/\s+Fecha\s*:/i)[0].trim();
    if (/\bPLAN A COTIZAR\s*:/.test(normalized)) {
      result.plan = String(text).replace(/^.*?\bPlan\s+a\s+cotizar\s*:\s*/i, '').trim();
      inPrices = true;
    } else if (inPrices && normalized.startsWith('PRECIO TOTAL')) result.value = amount(text);
    else if (inPrices && normalized.startsWith('BONIFICACION ')) {
      const value = amount(text);
      if (value !== null) result.discounts.push(Math.abs(value));
    } else if (inPrices && (normalized.startsWith('DIFERENCIA A PAGAR') || normalized.startsWith('CONSIDERACIONES GENERALES'))) inPrices = false;
  }
  if (!result.name || !result.plan || result.value === null) throw new Error('No se pudieron leer nombre, plan y Precio Total de la cotización de Avalian.');
  return result;
}

function parseOmint(lines,provider='Omint') {
  const result = { provider, name: '', plan: '', value: null, discounts: [], capitas: null };
  let province = '', modality='', copays='', finalTotal = null, subtotal = null, iva = 0, iibb = 0, contribution=0, pendingTotal=false;
  for (const text of lines) {
    const normalized = plain(text);
    const copayMatch=String(text).match(/(?:^|\s*·\s*)(Con copagos|Sin copagos|Copagos a confirmar)\s*$/i);
    if(copayMatch)copays=copayMatch[1];
    if (pendingTotal && /^\$/.test(normalized)) { finalTotal=amount(text); pendingTotal=false; }
    else if (normalized.startsWith('TITULAR:')) result.name=String(text).replace(/^\s*Titular\s*:\s*/i,'').trim();
    else if (provider!=='Omint' && normalized.startsWith('MODALIDAD:')) modality=String(text).replace(/^\s*Modalidad\s*:\s*/i,'').split('·')[0].trim();
    else if (normalized.startsWith('COTIZACION DE ')) result.name = String(text).replace(/^\s*COTIZACI[ÓO]N\s+DE\s+/i, '').trim();
    else if (normalized.startsWith('PROVINCIA:')||normalized.startsWith('ZONA:')) province = String(text).replace(/^\s*(?:Provincia|Zona)\s*:\s*/i, '').trim();
    else if (provider==='Omint' && normalized.startsWith('CODIGO DE PLAN:')) result.plan=String(text).split(':').slice(1).join(':').split('·')[0].trim();
    else if (provider==='DoctoRed' && normalized.startsWith('PLAN ')) result.plan=String(text).slice(5).trim();
    else if (normalized.startsWith('PLAN:')) {const parts=String(text).replace(/^\s*Plan\s*:\s*/i, '').split(/\s*[·]\s*|\s+-\s+/);result.plan=parts[0].trim();if(provider!=='Omint'&&parts[1])modality=parts[1].trim();}
    else if (normalized.startsWith('VALOR DEL PLAN')) { result.value = amount(text); const match = normalized.match(/\((\d+) CAPITAS\)/); if (match) result.capitas = Number(match[1]); }
    else if (normalized.startsWith('SUBTOTAL CON DESCUENTOS')) subtotal = amount(text);
    else if (normalized.startsWith('IVA (')) iva = amount(text) ?? 0;
    else if (/^INGRESOS BRUTOS \(4\s*%\)\s*\$/.test(normalized)) iibb = amount(text) ?? 0;
    else if (normalized.startsWith('TOTAL A PAGAR')||normalized.startsWith('TOTAL MENSUAL A PAGAR')) { const value=amount(text); if(value===null)pendingTotal=true;else {finalTotal=value;pendingTotal=false;} }
    else if (normalized.startsWith('APORTES DE OBRA SOCIAL')) contribution=Math.abs(amount(text)??0);
    else if (normalized.startsWith('MONTO FIJO ·') || /\(\s*\d+(?:[.,]\d+)?%\s*\)/.test(text)) {
      const value = amount(text.slice(text.lastIndexOf('$')));
      if (value !== null) result.discounts.push(Math.abs(value));
    }
  }
  if (province && result.plan) result.plan += ` (${modality?modality+' · ':''}${province})`;
  if(copays&&result.plan)result.plan+=' · '+copays;
  if (!result.plan || result.value === null) throw new Error('No se pudieron leer el plan y el valor de la cotización de '+provider+'.');
  if (plain(result.name) === 'POTENCIAL ASOCIADO') result.name = '';
  const net = subtotal ?? (finalTotal===null?null:finalTotal+contribution);
  if (net !== null && result.discounts.length) {
    const previous = result.discounts.slice(0, -1).reduce((sum, value) => sum + value, 0);
    result.discounts[result.discounts.length - 1] = Math.max(0, Math.round((result.value - net - previous) * 100) / 100);
  }
  result.value += iva + iibb;
  return result;
}

function parseQuoteLines(lines) {
  for(const provider of ['DoctoRed','Premedic'])if(lines.some(text=>plain(text)==='PREPAGA: '+plain(provider))&&lines.some(text=>plain(text).startsWith('VALOR DEL PLAN')))return parseOmint(lines,provider);
  if (lines.some(text => plain(text).includes('OMINT')) && lines.some(text => plain(text).startsWith('VALOR DEL PLAN'))) return parseOmint(lines);
  if (lines.some(text => /\bPLAN A COTIZAR\s*:/.test(plain(text))) && lines.some(text => plain(text).startsWith('PRECIO TOTAL'))) return parseAvalian(lines);
  if (!lines.some(text => plain(text).startsWith('COTIZACION DE ')) ||
      !lines.some(text => plain(text).startsWith('DETALLE ')) ||
      !lines.some(text => plain(text).startsWith('VALOR DE PLAN'))) {
    throw new Error('Formato de cotización no encontrado. Usá una cotización compatible de Sancor, Avalian, Omint, Premedic o DoctoRed.');
  }
  const result = { provider: 'Sancor', name: '', plan: '', value: null, discounts: [] };
  for (const text of lines) {
    const normalized = plain(text);
    if (normalized.startsWith('COTIZACION DE ')) result.name = String(text).replace(/^\s*COTIZACI[ÓO]N\s+DE\s+/i, '').trim();
    else if (normalized.startsWith('DETALLE ')) result.plan = String(text).replace(/^\s*DETALLE\s+/i, '').trim().replace(/^PLAN\s+/i, '');
    else if (normalized.startsWith('VALOR DE PLAN')) result.value = amount(text);
    else if (normalized.startsWith('BONIFICACION POR GRUPO DE AFINIDAD')) {
      const value = amount(text);
      if (value !== null) result.discounts.push(Math.abs(value));
    }
  }
  if (!result.name || !result.plan || result.value === null) throw new Error('No se pudieron leer nombre, plan y valor de la cotización de Sancor.');
  return result;
}

async function recognizeScannedPdf(pdfDocument) {
  const base = new URL('vendor/ocr/', globalThis.document.baseURI).href;
  if (!globalThis.Tesseract) {
    await new Promise((resolve, reject) => {
      const script = globalThis.document.createElement('script');
      script.src = new URL('tesseract.min.js', base).href;
      script.onload = resolve;
      script.onerror = () => reject(new Error('No se pudo cargar el lector de imágenes. Comprobá la conexión y volvé a intentar.'));
      globalThis.document.head.append(script);
    });
  }
  const worker = await globalThis.Tesseract.createWorker('spa', 1, {
    workerPath: new URL('worker.min.js', base).href,
    corePath: base,
    langPath: base.replace(/\/$/, ''),
    cacheMethod: 'none'
  });
  const lines = [];
  try {
    for (let n = 1; n <= Math.min(pdfDocument.numPages, 10); n++) {
      const page = await pdfDocument.getPage(n);
      const viewport = page.getViewport({ scale: 2 });
      if (viewport.width * viewport.height > 16000000) throw new Error('La página escaneada es demasiado grande para procesarla.');
      const canvas = globalThis.document.createElement('canvas');
      canvas.width = Math.ceil(viewport.width); canvas.height = Math.ceil(viewport.height);
      try {
        await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise;
        const { data } = await worker.recognize(canvas);
        lines.push(...data.text.split(/\r?\n/).map(line => line.trim()).filter(Boolean));
      } finally { canvas.width = 0; canvas.height = 0; }
    }
  } finally { await worker.terminate(); }
  return lines;
}

async function readQuotePdf(file) {
  if (!/\.pdf$/i.test(file.name) || file.size > 15 * 1024 * 1024) throw new Error('Elegí un PDF de hasta 15 MB.');
  const pdfjs = globalThis.pdfjsLib;
  pdfjs.GlobalWorkerOptions.workerSrc = new URL('vendor/pdf.worker.classic.js', document.baseURI).href;
  const loading = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()), useSystemFonts: true });
  try {
    const document = await loading.promise;
    const lines = [];
    for (let pageNumber = 1; pageNumber <= Math.min(document.numPages, 10); pageNumber++) {
      const content = await (await document.getPage(pageNumber)).getTextContent();
      const groups = new Map();
      for (const item of content.items) {
        if (!item.str?.trim()) continue;
        const y = Math.round(item.transform[5]);
        if (!groups.has(y)) groups.set(y, []);
        groups.get(y).push(item);
      }
      for (const group of groups.values()) lines.push(group.sort((a, b) => a.transform[4] - b.transform[4]).map(item => item.str.trim()).join(' '));
    }
    if (!lines.length) {
      if (!globalThis.document?.createElement) throw new Error('Este PDF necesita reconocimiento de texto en un navegador.');
      const recognized = await recognizeScannedPdf(document);
      const result = parseQuoteLines(recognized);
      result.ocr = true;
      return result;
    }
    return parseQuoteLines(lines);
  } finally { await loading.destroy(); }
}

globalThis.PulsoQuote = Object.freeze({ parseQuoteLines, readQuotePdf });
})();
