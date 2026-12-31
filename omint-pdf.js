async function downloadOmintPdf(quote, clientName) {
  const {PDFDocument, StandardFonts, rgb}=PDFLib;
  const doc=await PDFDocument.create(), font=await doc.embedFont(StandardFonts.Helvetica), bold=await doc.embedFont(StandardFonts.HelveticaBold);
  const provider=quote.provider||'Omint', blue=rgb(.15,.20,.46), muted=rgb(.35,.40,.50), line=rgb(.86,.89,.94);
  const brand={DoctoRed:{file:'doctored-logo.png',crop:[215,275,824,700],width:125},Premedic:{file:'premedic-logo.png',crop:[8,175,431,112],width:178}}[provider];
  let logo=null;
  if(provider==='Omint')logo=await doc.embedPng(OMINT_LOGO_DATA);
  else if(brand){
    try{const response=await fetch('branding/prepagas/'+brand.file);if(!response.ok)throw Error('Logo no disponible');logo=await doc.embedPng(await response.arrayBuffer())}catch(error){console.warn('No se pudo cargar el logo de '+provider,error)}
  }
  const format=value=>new Intl.NumberFormat('es-AR',{style:'currency',currency:'ARS',minimumFractionDigits:0,maximumFractionDigits:2}).format(value).replace(/\u00a0/g,' ');
  const name=clientName.trim()||'Potencial asociado', filename=`${name} ${quote.plan}`.replace(/[\\/:*?"<>|\x00-\x1f]/g,' ').replace(/\s+/g,' ').trim();
  doc.setTitle(filename);let page,y;
  function nextPage(){
    page=doc.addPage([595.28,841.89]);y=790;
    if(logo&&brand){
      const [sx,sy,sw,sh]=brand.crop,scale=brand.width/sw,width=brand.width,height=sh*scale,x=45,top=818,bottom=top-height;
      // Recortar los márgenes del original sólo al dibujarlo, sin alterar el archivo de marca.
      page.pushOperators(PDFLib.pushGraphicsState(),PDFLib.rectangle(x,bottom,width,height),PDFLib.clip(),PDFLib.endPath());
      page.drawImage(logo,{x:x-sx*scale,y:bottom-(logo.height-sy-sh)*scale,width:logo.width*scale,height:logo.height*scale});
      page.pushOperators(PDFLib.popGraphicsState());y=bottom-14;
    }else if(logo){page.drawImage(logo,{x:43,y:742,width:110,height:110});y=725}else{text(provider,45,26,bold);y=765}
    page.drawLine({start:{x:45,y},end:{x:550,y},thickness:2,color:blue});y-=26;
  }
  function ensure(height){if(y-height<55)nextPage()}
  function text(value,x,size=11,face=font,color=blue){page.drawText(String(value),{x,y,size,font:face,color})}
  function heading(value){ensure(34);y-=14;text(value,45,14,bold);y-=15}
  function row(label,value){ensure(26);const amount=format(value),maxWidth=390;let clean=label;while(font.widthOfTextAtSize(clean,10)>maxWidth&&clean.length>4)clean=clean.slice(0,-2);if(clean!==label)clean+='...';text(clean,52,10);text(amount,540-font.widthOfTextAtSize(amount,10),10);y-=8;page.drawLine({start:{x:45,y},end:{x:550,y},thickness:.5,color:line});y-=16}
  nextPage();text(`COTIZACIÓN DE ${name}`,45,18,bold);y-=23;
  text(`Fecha: ${new Intl.DateTimeFormat('es-AR').format(new Date())}`,45,10,font,muted);y-=17;
  if(quote.family){text(`Prepaga: ${provider}`,45,11);y-=17}
  text(`${quote.family?'Zona':'Provincia'}: ${quote.province}`,45,11);y-=17;text(`Plan: ${quote.plan} · ${quote.category}`,45,11);y-=17;text(`${quote.count} cápitas · tramo ${quote.tier.min} a ${quote.tier.max}${quote.family?' años (edad mayor)':''}`,45,10,font,muted);y-=8;
  heading('Integrantes');quote.people.forEach((person,i)=>{
    const label=`${i+1}. ${person.kind==='child'?(quote.family?'Hijo':'Hijo hasta 25 años'):'Adulto / familiar'} · ${person.age} años`;
    if(quote.family){ensure(20);text(label,52,10);y-=17}else row(label,quote.detail[i]);
  });
  if(quote.family){heading('Tarifa familiar');quote.family.lines.forEach(item=>row(item.label,item.amount))}
  heading('Detalle de cotización');row(`Valor del plan (${quote.count} cápitas)`,quote.base);
  quote.reductions.forEach(item=>{
    const label=item.percent===undefined?'Monto fijo · '+item.name:`(${item.percent}%) ${item.name}`;
    row(label,-item.amount);
  });
  if(quote.ivaRate||quote.iibbRate||quote.contribution)row('Subtotal con descuentos',quote.subtotal);
  if(quote.ivaRate)row('IVA (10,5 %)',quote.iva);
  if(quote.iibbRate)row('Ingresos Brutos (4 %)',quote.iibb);
  if(quote.contribution){ensure(69);row('Aportes de obra social',-quote.contribution)}
  ensure(45);page.drawRectangle({x:45,y:y-12,width:505,height:28,color:rgb(.91,.93,.97)});text('TOTAL A PAGAR',52,13,bold);const total=format(quote.total);text(total,540-bold.widthOfTextAtSize(total,13),13,bold);y-=42;
  const notes=quote.family?[
    'Precios '+provider+'. '+quote.source+'.',
    quote.taxIncluded?'IVA incluido en la nómina.':'Tarifa sin IVA según la nómina.',
    ...(provider==='DoctoRed'?['Descuentos promocionales ya incluidos en la lista.']:[]),
    ...(quote.family.warning?[quote.family.warning]:[]),
    'La cotización está sujeta a cambios y condiciones comerciales.'
  ]:['Los descuentos se aplican sobre la cuota antes de los impuestos.','Precios Omint Empresas. ' + quote.source + '.',quote.ivaRate?'El total incluye IVA del 10,5 %.':'Los importes no incluyen IVA aplicable a socios directos.','La cotización está sujeta a cambios y condiciones comerciales.'];
  for(const note of notes){ensure(15);text(note,45,9,font,muted);y-=14}
  // Usar una tabla de referencias clásica para lectores con soporte limitado de PDF.
  const bytes=await doc.save({useObjectStreams:false});
  const url=URL.createObjectURL(new Blob([bytes],{type:'application/pdf'})), link=document.createElement('a');link.href=url;link.download=`${filename}.pdf`;document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
}
