const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const XLSX = require('./vendor/xlsx.full.min.js');
const {readOmintWorkbook,listWorkbooks} = require('./scripts/sync-omint.cjs');

class Element {
  constructor(id = '') {
    this.id = id; this.listeners = {}; this.children = []; this.value = '';
    const classes = new Set();
    this.classList = {add: name => classes.add(name), remove: name => classes.delete(name), contains: name => classes.has(name)};
  }
  addEventListener(type, fn) { (this.listeners[type] ??= []).push(fn); }
  async fire(type) { await Promise.all((this.listeners[type] || []).map(fn => fn({target: this}))); }
  replaceChildren(...items) {
    this.children = items;
    if (['quote-month','quote-province','quote-category','quote-plan'].includes(this.id)) this.value = items[0]?.value || '';
  }
  get options() { return this.children; }
  append(...items) { this.children.push(...items); }
  prepend(...items) { this.children.unshift(...items); }
  querySelector(selector) { return this.querySelectorAll(selector)[0] ?? null; }
  querySelectorAll(selector) {
    const descendants=this.children.flatMap(child=>[child,...(child.querySelectorAll?.('*')||[])]);
    return descendants.filter(child=>selector==='*' || selector.split(',').some(part=>
      part===child.tag || (part.startsWith('.') && child.className?.split(' ').includes(part.slice(1)))
    ));
  }
  before() {} setAttribute(name,value) {(this.attributes??={})[name]=value} focus() {}
}

function sampleWorkbook(price) {
  const book = XLSX.utils.book_new();
  const index = XLSX.utils.aoa_to_sheet([['Precios EMPRESAS'],['Vigentes a Mes de prueba'],['Provincia','Precios'],['AMBA','ver'],['Córdoba','ver']]);
  index.B4.l = index.B5.l = {Target: "#'1'!A1"};
  XLSX.utils.book_append_sheet(book,index,'Provincias');
  const sheet = XLSX.utils.aoa_to_sheet([
    ['Planes 201602'],[null,'00 - 25','26 - 35','36 - 54','55 - 59','60 +',null,'Hijo 1','Hijo 2 o +'],
    ['Plan 2500_24'],['1 a 10 cápitas',10,price,30,40,50,null,60,70],
    ['11 a 99 cápitas',...Array(5).fill('Consultar con Producto'),null,'Consultar con Producto','Consultar con Producto'],
    ['Planes B'],['Disponibles exclusivamente para Holdings de hasta 25 capitas inclusive.'],['Plan 2500_20',1,2,3,4,5,null,6,7]
  ]);
  XLSX.utils.book_append_sheet(book,sheet,'1');
  return XLSX.write(book,{type:'buffer',bookType:'xls'});
}

// Execute the actual browser importer and its sales form handler against the downloaded PDF.
// PDF.js runs with its Node-compatible worker; the form is isolated from any live spreadsheet.
async function verifySalesImport(file, imported) {
  const pdfjs = await import('./vendor/pdf.min.mjs');
  const elements = new Map();
  const get = id => {if(!elements.has(id))elements.set(id,new Element(id));return elements.get(id);};
  const form = get('sale-form');
  form.elements = Object.fromEntries(['nombre','plan','valor','capitas','prepaga'].map(key=>[key,{value:''}]));
  get('quote-file').files = [file];
  const document = {currentScript:{src:'https://example.org/app.js'},baseURI:'https://example.org/',
    addEventListener(){},getElementById:get,createElement:tag=>Object.assign(new Element(),{tag,dataset:{}})};
  const app = vm.createContext({URL,Uint8Array,document,console,
    pdfjsLib:{getDocument:pdfjs.getDocument,GlobalWorkerOptions:{}}});
  vm.runInContext(fs.readFileSync('quote.js','utf8'),app);
  app.window={PulsoQuote:app.PulsoQuote};
  vm.runInContext(fs.readFileSync('app.js','utf8'),app);
  vm.runInContext("state.sheets=[{title:'Omint'},{title:'Doctor Red'},{title:'Premedic'}]; state.mode='local';",app);
  app.updateSuggestedAlta=()=>{};app.updateGain=()=>{};
  app.toast=message=>{throw Error(message)};
  await app.importQuote();
  assert.match(get('quote-status').textContent,/Prepaga seleccionada/);
  assert(get('create-import-provider').classList.contains('hidden'));
  assert.equal(form.elements.prepaga.value,imported.provider==='DoctoRed'?'Doctor Red':imported.provider);
  assert.equal(form.elements.nombre.value,imported.name);
  assert.equal(form.elements.plan.value,imported.plan);
  assert.equal(Number(form.elements.capitas.value),imported.capitas);
  assert.equal(app.parseMoney(form.elements.valor.value,'valor',true),imported.value);
  assert.deepEqual(get('discount-list').children.map(row=>app.parseMoney(row.children[0].children[0].value,'bonificacion',true)),imported.discounts);
}
async function verifyTotalAlignment(data,provider) {
  const pdfjs=await import('./vendor/pdf.min.mjs');
  const loading=pdfjs.getDocument({data:new Uint8Array(data.slice(0)),useSystemFonts:true});
  try{
    const pdf=await loading.promise;
    for(let i=1;i<=pdf.numPages;i++){
      const {items}=await (await pdf.getPage(i)).getTextContent();
      const index=items.findIndex(item=>item.str?.trim()==='TOTAL A PAGAR');
      if(index<0)continue;
      const label=items[index],price=items.slice(index+1).find(item=>item.str?.trim());
      assert.match(price.str.trim(),/^\$/);
      if(provider==='Premedic'){
        const labelCenter=label.transform[4]+label.width/2,priceCenter=price.transform[4]+price.width/2;
        assert.ok(Math.abs(labelCenter-priceCenter)<1,`El total de Premedic debe estar centrado horizontalmente: ${labelCenter} vs ${priceCenter} (${price.str})`);
      }else{
        // Helvetica and Helvetica Bold have the same ascender (0.718 em).
        const middle=item=>item.transform[5]+item.transform[3]*.718/2;
        assert.ok(Math.abs(middle(label)-middle(price))<1,'La etiqueta y el importe deben estar centrados verticalmente');
      }
      return;
    }
    assert.fail('No se encontró la fila de total a pagar');
  }finally{await loading.destroy()}
}
async function verifyPdfDownload(quote) {
  let download;
  const link = {click() { download = fetch(this.href); }, remove() {}};
  const context = vm.createContext({
    Blob, URL, ArrayBuffer, Uint8Array, console, setTimeout(fn, delay) { if (delay < 60000) return setTimeout(fn, delay); },
    fetch: async path=>({ok:fs.existsSync(path),arrayBuffer:async()=>{const bytes=fs.readFileSync(path);return bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength)}}),
    document: {createElement: () => link, body: {append() {}}}
  });
  for (const file of ['vendor/pdf-lib.min.js', 'omint-logo-data.js', 'omint-pdf.js']) {
    vm.runInContext(fs.readFileSync(file, 'utf8'), context);
  }
  await context.downloadOmintPdf(quote, 'María Pérez');
  try {
    const response = await download;
    assert.equal(response.headers.get('content-type'), 'application/pdf');
    assert.equal(link.download, `María Pérez ${quote.plan}.pdf`);
    const data = await response.arrayBuffer();
    const raw = Buffer.from(data).toString('latin1');
    assert.match(raw,/\/Subtype\s*\/Image/,'La cotización debe incluir el logo de la prepaga');
    const trailer = /startxref\s+(\d+)\s+%%EOF\s*$/.exec(raw);
    assert.ok(trailer);
    assert.equal(raw.slice(Number(trailer[1]), Number(trailer[1]) + 4), 'xref');

    globalThis.DOMMatrix ??= class {};
    const {readQuotePdf} = await import('./quote.mjs');
    const file = {name: link.download, size: data.byteLength, arrayBuffer: async () => data.slice(0)};
    const imported = await readQuotePdf(file);
    await verifyTotalAlignment(data,quote.provider||'Omint');
    assert.equal(imported.name, 'María Pérez');
    assert.equal(imported.provider,quote.provider||'Omint');
    assert.equal(imported.capitas,quote.count);
    assert.equal(imported.plan,`${quote.plan} (${quote.family?quote.category+' · ':''}${quote.province}) · ${quote.copays}`);
    assert.deepEqual(imported.discounts, Array.from(quote.reductions, item => item.amount));
    // Los aportes cubren parte del pago, sin alterar la base de comisión.
    assert.equal(imported.value - imported.discounts.reduce((sum, value) => sum + value, 0), quote.total + quote.contribution);
    await verifySalesImport(file, imported);
  } finally {
    URL.revokeObjectURL(link.href);
  }
}

async function main() {
  const elements = new Map();
  const get = id => {
    if (!elements.has(id)) elements.set(id,new Element(id));
    return elements.get(id);
  };
  const document = new Element(), window = new Element();
  document.getElementById = get;
  document.createElement = tag => Object.assign(new Element(),{tag});
  window.setInterval = () => {};
  const sample = (price,revision) => ({...readOmintWorkbook(sampleWorkbook(price)),revision,filename:'Lista.xls'});
  const history = JSON.parse(fs.readFileSync('omint-history/index.json','utf8'));
  const archives = Object.fromEntries(history.map(entry=>[entry.month,JSON.parse(fs.readFileSync(`omint-history/${entry.month}.json`,'utf8'))]));
  let catalog = structuredClone(archives['2027-01']);
  assert(!catalog.error && catalog.provinces.length > 1);
  assert.deepEqual(listWorkbooks('<div class="flip-entries"><div class="flip-entry" id="entry-abc"><div class="flip-entry-title">Lista.xls</div></div></div>'),[{id:'abc',name:'Lista.xls'}]);
  assert.deepEqual(listWorkbooks('<div class="flip-entries"></div>'),[]);
  assert.throws(()=>listWorkbooks('<html></html>'));
  let reads=0, loaded, fail=false, historyFail=false, wrongRevision=false;
  const context = {document,window,XLSX,Intl,console,URL,URLSearchParams,AbortSignal,
    Option: function(text,value) { this.text=text; this.value=value; },
    CustomEvent: function(type,options) { this.detail=options.detail; },
    fetch:async (url,options) => {
      assert.equal(options.cache,'no-store');
      assert.equal(options.headers,undefined);
      if(url.startsWith('family-rates/'))return {ok:fs.existsSync(url),json:async()=>JSON.parse(fs.readFileSync(url,'utf8'))};
      if(url==='omint-history/index.json')return {ok:!historyFail,json:async()=>structuredClone(history)};
      if(url.startsWith('omint-history/')){
        const selected=archives[url.slice('omint-history/'.length,-'.json'.length)];
        return {ok:Boolean(selected),json:async()=>({...structuredClone(selected),revision:wrongRevision?'wrong-revision':selected.revision})};
      }
      assert.equal(url,'omint-rates.json');
      reads++;
      return {ok:!fail,json:async()=>structuredClone(catalog)};
    }
  };
  document.dispatchEvent = event => { loaded = event.detail.quote; };
  vm.createContext(context);
  for (const file of ['omint-data.js','family-pricing.js','quote-promotions.js','omint-quote.js']) vm.runInContext(fs.readFileSync(file,'utf8'),context);
  await document.fire('DOMContentLoaded');
  await document.fire('omint:open');
  assert(reads > 0);
  const p=get('quote-province'), c=get('quote-category'), plan=get('quote-plan');
  const month=get('quote-month');
  assert.equal(month.value,'');
  assert.deepEqual(month.options.map(option=>option.value),['',...history.map(entry=>entry.month)]);
  assert(p.options.length>1 && c.disabled && plan.disabled);
  for (const province of p.options.slice(1)) {
    p.value=province.value; await p.fire('change');
    assert(!c.disabled,province.value);
    for (const category of c.options.slice(1)) {
      c.value=category.value; await c.fire('input'); assert(!plan.disabled);
      assert(plan.options.length>1);
    }
  }
  p.value='AMBA'; await p.fire('change');
  c.value='201602'; await c.fire('change'); plan.value='2500_24';
  p.value='Córdoba'; await p.fire('change');
  assert.equal(c.value,'201602'); assert.equal(plan.value,'2500_24');
  c.value='B'; await c.fire('change'); assert.equal(plan.value,'');
  p.value=''; await p.fire('change'); assert(c.disabled && plan.disabled);
  p.value='AMBA'; await window.fire('pageshow');
  c.value='201602'; await c.fire('change'); plan.value='2500_24';
  get('quote-members').querySelectorAll=()=>[{querySelector:selector=>selector==='select'?{value:'adult'}:{value:'30'}}];
  const discounts=get('quote-discounts');
  await plan.fire('change');
  await get('quote-load-sale').fire('click');
  assert.equal(loaded.base,loaded.subtotal);
  assert.equal(loaded.reductions.length,0);
  assert.equal(loaded.copays,'Sin copagos');
  assert(plan.options.some(option=>option.value==='2500_24'&&option.text.includes('Sin copagos')));
  // Keep codes identical for pricing while labeling each commercial coverage option.
  c.value='B';await c.fire('change');plan.value='2500_20';await plan.fire('change');
  await get('quote-load-sale').fire('click');
  assert.equal(loaded.copays,'Con copagos');
  assert(plan.options.some(option=>option.value==='2500_20'&&option.text.includes('Con copagos')));
  await verifyPdfDownload(loaded);
  c.value='201602';await c.fire('change');plan.value='2500_24';await plan.fire('change');
  const promotion=get('quote-discount-suggestions');
  assert.equal(promotion.children[0].children[1].textContent,'+');
  const addPromo=promotion.children[0].children[1];
  await addPromo.fire('click');
  await addPromo.fire('click');
  assert.equal(discounts.children.length,1);
  assert.equal(promotion.children[0].children[1].disabled,true);
  const pyme=discounts.children[0];
  await plan.fire('change');
  await get('quote-load-sale').fire('click');
  const expected = catalog.groups[catalog.provinceGroup.AMBA].find(plan=>plan.category==='201602' && plan.name==='2500_24').rows[0].prices[1];
  assert.equal(loaded.base,expected); assert.equal(loaded.subtotal,Math.round(expected*.8)); assert.equal(loaded.iva,0);
  assert.equal(loaded.iibb,0);
  await get('pin-quote').fire('click');
  const iibbToggle=get('quote-include-iibb');
  iibbToggle.checked=true;await iibbToggle.fire('change');await get('quote-load-sale').fire('click');
  assert.match(get('quote-comparison').textContent,/Cambiaste las condiciones/);
  assert.equal(loaded.iibb,Math.round(loaded.subtotal*.04));
  assert.equal(loaded.total,loaded.subtotal+loaded.iibb);
  get('quote-include-iva').checked=true; await get('quote-include-iva').fire('change'); await get('quote-load-sale').fire('click');
  assert.equal(loaded.iva,Math.round(loaded.subtotal*.105));
  assert.equal(loaded.total,loaded.subtotal+loaded.iva+loaded.iibb);
  const beforeContributions=loaded.subtotal+loaded.iibb;
  const source=get('quote-contribution-type'),amountInput=get('quote-contribution-value');
  await get('pin-quote').fire('click');
  for(const [kind,raw] of [['salary','1.000.000'],['health','30.000,00']]){
    source.value=kind;await source.fire('change');
    assert(get('quote-include-iva').disabled);
    assert.equal(get('quote-include-iva').checked,false);
    assert.equal(amountInput.value,'');
    assert(get('quote-generate-pdf').disabled);
    assert.match(get('quote-comparison').textContent,/Cambiaste las condiciones/);
    amountInput.value=raw;await amountInput.fire('input');await get('quote-load-sale').fire('click');
    assert.equal(loaded.contribution,76500);
    assert.equal(loaded.iva,0);
    assert.equal(loaded.total,beforeContributions-76500);
    assert.equal(loaded.reductions.length,1);
    assert(!JSON.stringify(loaded).includes(raw));
  }
  await verifyPdfDownload(loaded);
  for(const raw of ['-200','0','12,1234','abc']){
    amountInput.value=raw;await amountInput.fire('input');
    assert(get('quote-load-sale').disabled && get('quote-generate-pdf').disabled);
  }
  amountInput.value='100,10';await amountInput.fire('input');await get('quote-load-sale').fire('click');
  assert.equal(loaded.contribution,255.26);
  amountInput.value='1.000.000';await amountInput.fire('input');await get('quote-load-sale').fire('click');
  assert.equal(loaded.total,0);
  assert.equal(loaded.contribution,beforeContributions);
  source.value='';await source.fire('change');await get('quote-load-sale').fire('click');
  assert.equal(loaded.total,beforeContributions);
  assert(amountInput.disabled);
  assert.equal(get('quote-include-iva').disabled,false);
  get('quote-include-iva').checked=true;await get('quote-include-iva').fire('change');
  iibbToggle.checked=false;await iibbToggle.fire('change');await get('quote-load-sale').fire('click');
  assert.equal(loaded.total,loaded.subtotal+loaded.iva);
  assert.match(get('quote-source').textContent,new RegExp(loaded.source));
  await get('quote-add-discount').fire('click');
  const extra=discounts.children[1], [reason,type,field]=extra.children, value=field.children[0];
  reason.value='Promoción';type.value='amount';await type.fire('change');
  assert(get('quote-load-sale').disabled);
  for(const [raw,amount] of [['101,268',101268],['101.268',101268],['101268',101268],
    ['100.000,50',100000.50],['100,000.50',100000.50],['101,26',101.26],['101.26',101.26]]){
    value.value=raw;await value.fire('input');
    assert.equal(get('quote-load-sale').disabled,false,raw);
    await get('quote-load-sale').fire('click');
    assert.equal(loaded.reductions[1].amount,amount,raw);
    assert.equal(loaded.subtotal,Math.round(expected*.8)-amount,raw);
    assert.equal(loaded.total,loaded.subtotal+Math.round(loaded.subtotal*.105),raw);
    if (raw === '101,268') await verifyPdfDownload(loaded);
  }
  for(const raw of ['101,26,8','101.268,500','-101268']){
    value.value=raw;await value.fire('input');
    assert(get('quote-load-sale').disabled && get('quote-generate-pdf').disabled,raw);
  }
  value.value=String(expected);await value.fire('input');
  assert(get('quote-load-sale').disabled && get('quote-generate-pdf').disabled);
  discounts.children=[extra];
  value.value=String(expected);await value.fire('input');await get('quote-load-sale').fire('click');
  assert.equal(loaded.total,0);
  type.value='percent';await type.fire('change');
  assert.equal(value.value,'');assert(get('quote-load-sale').disabled);
  discounts.children=[pyme];await plan.fire('change');
  assert(reads > 0);
  await get('pin-quote').fire('click');
  const pinnedPdf=get('quote-comparison').children[1];
  let exported; context.downloadOmintPdf=async quote=>{exported=quote};
  catalog=sample(999,'replacement');
  await pinnedPdf.fire('click');
  assert.equal(exported,undefined); assert(get('quote-comparison').classList.contains('hidden'));
  assert.match(get('quote-source').textContent,/precios cambiaron/);
  await get('quote-generate-pdf').fire('click');
  assert.equal(exported.base,999);
  catalog=sample(321,'edited'); loaded=null;
  await get('quote-load-sale').fire('click'); assert.equal(loaded,null);
  await get('quote-load-sale').fire('click'); assert.equal(loaded.base,321);
  fail=true; await document.fire('omint:open'); assert(get('quote-generate-pdf').disabled && get('quote-load-sale').disabled);
  fail=false; catalog={error:'La carpeta está vacía.'}; await document.fire('omint:open'); assert(p.disabled);
  // The latest list can be unavailable while previous verified months remain usable.
  month.value='2026-12'; await month.fire('change');
  assert(!p.disabled && !month.disabled);
  p.value='AMBA'; await p.fire('change'); c.value='201602'; await c.fire('change'); plan.value='2500_24'; await plan.fire('change');
  await get('quote-load-sale').fire('click');
  const december=archives['2026-12'];
  assert.equal(loaded.priceMonth,'2026-12'); assert.equal(loaded.source,december.source);
  assert.equal(loaded.base,december.groups[december.provinceGroup.AMBA].find(plan=>plan.name==='2500_24').rows[0].prices[1]);
  await get('quote-generate-pdf').fire('click'); assert.equal(exported.source,december.source);
  await get('pin-quote').fire('click');
  month.value='2027-01'; await month.fire('change');
  assert(get('quote-comparison').classList.contains('hidden'));
  assert.equal(p.value,'AMBA'); assert.equal(c.value,'201602'); assert.equal(plan.value,'2500_24');
  await get('quote-load-sale').fire('click'); assert.equal(loaded.priceMonth,'2027-01'); assert.equal(loaded.base,expected);
  wrongRevision=true; await get('quote-sync').fire('click'); assert(get('quote-generate-pdf').disabled);
  wrongRevision=false; month.value=''; await month.fire('change'); assert(p.disabled);
  catalog=sample(999,'replacement'); historyFail=true; await document.fire('omint:open');
  assert(!p.disabled && !get('quote-sync').classList.contains('hidden'));
  const provider=get('quote-provider');
  get('quote-members').querySelectorAll=()=>[
    {querySelector:selector=>selector==='select'?{value:'adult'}:{value:'30'}},
    {querySelector:selector=>selector==='select'?{value:'adult'}:{value:'44'}},
    {querySelector:selector=>selector==='select'?{value:'child'}:{value:'5'}}
  ];
  provider.value='DoctoRed';await provider.fire('change');
  assert.equal(get('quote-provider-icon').attributes['data-prepaga-brand'],'doctored');
  assert.equal(p.value,'General'); assert.equal(c.value,''); assert(get('quote-load-sale').disabled);
  c.value='Directo';await c.fire('change');plan.value='1000';await plan.fire('change');
  await get('quote-load-sale').fire('click');
  assert.equal(loaded.provider,'DoctoRed');assert.equal(loaded.base,328495.69);assert.equal(loaded.total,328495.69);assert.equal(loaded.reductions.length,0);assert.equal(loaded.iva,0);
  assert.equal(loaded.copays,'Sin copagos');
  await verifyPdfDownload(loaded);
  assert(plan.options.some(option=>option.value==='500 Plus'));
  plan.value='500 Plus';await plan.fire('change');await get('quote-load-sale').fire('click');
  assert.equal(loaded.base,347668.56);assert.equal(loaded.total,347668.56);assert.equal(loaded.iva,0);assert.equal(loaded.reductions.length,0);
  assert.equal(loaded.copays,'Con copagos');
  await verifyPdfDownload(loaded);
  c.value='Monotributo';await c.fire('change');plan.value='500 Plus';await plan.fire('change');
  await get('quote-load-sale').fire('click');assert.equal(loaded.base,361827.01);assert.equal(loaded.total,361827.01);assert.equal(loaded.contribution,0);assert.equal(loaded.iva,0);
  await verifyPdfDownload(loaded);
  c.value='Desregulado';await c.fire('change');
  assert(!plan.options.some(option=>option.value==='500 Plus'));
  plan.value='1000';await plan.fire('change');
  await get('quote-load-sale').fire('click');assert.equal(loaded.base,297281.18);
  source.value='salary';await source.fire('change');amountInput.value='1000000';await amountInput.fire('input');
  await get('quote-load-sale').fire('click');assert.equal(loaded.contribution,76500);
  await verifyPdfDownload(loaded);
  provider.value='Premedic';await provider.fire('change');
  assert.equal(get('quote-provider-icon').attributes['data-prepaga-brand'],'premedic');
  p.value='AMBA';await p.fire('change');c.value='Directo';await c.fire('change');plan.value='400';await plan.fire('change');
  await get('quote-load-sale').fire('click');
  assert.equal(loaded.provider,'Premedic');assert.equal(loaded.reductions.length,0);assert.equal(loaded.iva,0);
  assert.equal(loaded.copays,'Sin copagos');
  const january=JSON.parse(fs.readFileSync('family-rates/Premedic/2027-01.json','utf8'));
  assert.equal(loaded.base,january.groups.AMBA.find(x=>x.name==='400'&&x.category==='Directo').prices.couple1[2]/100);
  await verifyPdfDownload(loaded);
  plan.value='200';await plan.fire('change');await get('quote-load-sale').fire('click');
  assert.equal(loaded.copays,'Con copagos');
  await verifyPdfDownload(loaded);
  plan.value='400';await plan.fire('change');await get('quote-load-sale').fire('click');
  // A manually confirmed Premedic direct discount must survive the PDF roundtrip.
  await get('quote-add-discount').fire('click');
  const premDiscount=discounts.children[0], [premReason,premType,premField]=premDiscount.children;
  premReason.value='Bonificacion de prueba';premType.value='amount';await premType.fire('change');
  premField.children[0].value='1234,56';await premField.children[0].fire('input');
  await get('quote-load-sale').fire('click');assert.equal(loaded.reductions[0].amount,1234.56);
  await verifyPdfDownload(loaded);
  month.value='2026-12';await month.fire('change');await get('quote-load-sale').fire('click');
  assert.equal(loaded.source,'Vigentes a Diciembre 2026');
  c.value='Desregulado';await c.fire('change');assert(get('quote-add-discount').classList.contains('hidden'));
  assert.match(promotion.children[0].children[0].children[0].textContent,/suspendidas/i);
  source.value='salary';await source.fire('change');amountInput.value='1000000';await amountInput.fire('input');
  await get('quote-load-sale').fire('click');assert.equal(loaded.contribution,76500);
  await verifyPdfDownload(loaded);
  provider.value='Omint';await provider.fire('change');assert.equal(discounts.children.length,0);
  assert.equal(get('quote-provider-icon').attributes['data-prepaga-brand'],'omint');
  console.log('Verificados provincias, planes, IVA, PDF, reemplazo del Excel, edición, carpeta vacía y falla de Drive.');
}
main().catch(error=>{console.error(error);process.exitCode=1});
