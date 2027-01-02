async function downloadOmintPdf(quote, clientName) {
  const P=PDFLib,{PDFDocument,StandardFonts,rgb}=P;
  const doc=await PDFDocument.create(),font=await doc.embedFont(StandardFonts.Helvetica),bold=await doc.embedFont(StandardFonts.HelveticaBold),serif=await doc.embedFont(StandardFonts.TimesRoman),serifBold=await doc.embedFont(StandardFonts.TimesRomanBold);
  const provider=quote.provider||'Omint',W=595.28,H=841.89,doctor=provider==='DoctoRed',prem=provider==='Premedic';
  const color=hex=>rgb(...hex.match(/../g).map(n=>parseInt(n,16)/255));
  const white=color('ffffff'),style=doctor?{ink:'301653',accent:'692bc1',muted:'513d78',line:'ddd8eb',paper:'eeebfc',soft:'dbd2fa',margin:28}:prem?{ink:'00534e',accent:'0b9f91',muted:'426b65',line:'dedfd6',paper:'fbfaf4',soft:'d6f2e9',margin:41}:{ink:'1a2866',accent:'303d93',muted:'4e5982',line:'dedfe6',paper:'ffffff',soft:'eeeffb',margin:42};
  const L=style.margin,R=W-L,CW=R-L,ink=color(style.ink),accent=color(style.accent),muted=color(style.muted),line=color(style.line),paper=color(style.paper),soft=color(style.soft);
  const brand=doctor?{file:'doctored-logo.png',crop:[215,275,824,700]}:prem?{file:'premedic-logo.png',crop:[8,175,431,112]}:{crop:[17,180,478,154]};
  let logo=null;
  if(!doctor&&!prem)logo=await doc.embedPng(OMINT_LOGO_DATA);else try{const response=await fetch('branding/prepagas/'+brand.file);if(!response.ok)throw Error('Logo no disponible');logo=await doc.embedPng(await response.arrayBuffer())}catch(error){console.warn('No se pudo cargar el logo de '+provider,error)}
  const format=value=>new Intl.NumberFormat('es-AR',{style:'currency',currency:'ARS',minimumFractionDigits:0,maximumFractionDigits:2}).format(value).replace(/\u00a0/g,' ');
  const name=clientName.trim()||'Potencial asociado',filename=`${name} ${quote.plan}`.replace(/[\\/:*?"<>|\x00-\x1f]/g,' ').replace(/\s+/g,' ').trim();
  const date=new Intl.DateTimeFormat('es-AR',{day:'numeric',month:'long',year:'numeric'}).format(new Date());
  const region=`${quote.family?'Zona':'Provincia'}: ${quote.province}`;
  const mode=quote.family?quote.category:(quote.contribution>0?'Con aportes':'Sin aportes');
  const modeLabel=quote.copays?mode+' · '+quote.copays:mode;
  const memberLabel=(person,i)=>i===0?'Titular':person.kind==='child'?'Hijo/a':'Adulto / familiar';
  const planText=`Plan: ${quote.plan}`;
  doc.setTitle(filename);let page,y,pageNumber=0;
  function rect(x,b,width,height,fill){page.drawRectangle({x,y:b,width,height,color:fill})}
  function rule(x1,x2,b,fill=line){page.drawLine({start:{x:x1,y:b},end:{x:x2,y:b},thickness:.6,color:fill})}
  // drawText emits a single text run without pair kerning; measure those actual advances.
  function advance(value,size,face){return Array.from(String(value)).reduce((sum,char)=>sum+face.widthOfTextAtSize(char,size),0)}
  function width(value,size,face=font,max=CW){const natural=advance(value,size,face);return natural>max?size*max/natural:size}
  function at(value,x,b,size=13,face=font,fill=ink,max=R-x){value=String(value);size=width(value,size,face,max);page.drawText(value,{x,y:b,size,font:face,color:fill})}
  function center(value,cx,b,size,face=font,fill=ink,max=CW){size=width(value,size,face,max);at(value,cx-advance(value,size,face)/2,b,size,face,fill,max)}
  function right(value,x,b,size=13,face=bold,fill=ink,max=CW){size=width(value,size,face,max);at(value,x-advance(value,size,face),b,size,face,fill,max)}
  // Align the visual centers, not the baselines: the price has a larger font.
  function totalRow(x1,x2,cy,labelSize,priceSize,labelFace,fill,labelMax,priceMax){
    const label='TOTAL A PAGAR',price=format(quote.total);
    const ls=width(label,labelSize,labelFace,labelMax),ps=width(price,priceSize,bold,priceMax);
    at(label,x1,cy-labelFace.heightAtSize(ls,{descender:false})/2,ls,labelFace,fill,labelMax);
    right(price,x2,cy-bold.heightAtSize(ps,{descender:false})/2,ps,bold,fill,priceMax);
  }
  function path(ops,fill){page.pushOperators(P.pushGraphicsState(),P.setFillingColor(fill),...ops,P.fill(),P.popGraphicsState())}
  const round=(x,b,w,h,r)=>[P.moveTo(x+r,b),P.lineTo(x+w-r,b),P.appendBezierCurve(x+w,b,x+w,b,x+w,b+r),P.lineTo(x+w,b+h-r),P.appendBezierCurve(x+w,b+h,x+w,b+h,x+w-r,b+h),P.lineTo(x+r,b+h),P.appendBezierCurve(x,b+h,x,b+h,x,b+h-r),P.lineTo(x,b+r),P.appendBezierCurve(x,b,x,b,x+r,b),P.closePath()];
  function rounded(x,b,w,h,r,fill){path(round(x,b,w,h,r),fill)}
  function gradient(x,b,w,h,a,z,clip){
    const from=a.match(/../g).map(n=>parseInt(n,16)),to=z.match(/../g).map(n=>parseInt(n,16));page.pushOperators(P.pushGraphicsState());if(clip)page.pushOperators(...clip,P.clip(),P.endPath());
    const n=96;for(let i=0;i<n;i++){const c=rgb(...from.map((v,j)=>(v+(to[j]-v)*i/(n-1))/255));rect(x+i*w/n,b,w/n+.25,h,c)}page.pushOperators(P.popGraphicsState());
  }
  // Coordinates for the decorative paths use the 1448 px reference width.
  function headerArt(top,height){
    const k=W/1448, bottom=top-height, sy=height/(doctor?734:490);
    const move=(x,t)=>P.moveTo(x*k,top-t*sy);
    const curve=(a,b,c,d,e,f)=>P.appendBezierCurve(a*k,top-b*sy,c*k,top-d*sy,e*k,top-f*sy);
    const outline=doctor?[move(0,0),P.lineTo(W,top),P.lineTo(W,bottom+42),
      P.appendBezierCurve(W,bottom+19,W-19,bottom,W-42,bottom),P.lineTo(42,bottom),
      P.appendBezierCurve(19,bottom,0,bottom+19,0,bottom+42),P.closePath()]:[P.rectangle(0,bottom,W,height)];
    // One continuous axial shading avoids seams between adjacent rectangles in PDF viewers.
    const stops=doctor?['280965','45118f','6826c6']:['131c54','1c2e78','5b5dbc'];
    const components=h=>h.match(/../g).map(v=>parseInt(v,16)/255);
    const ramps=stops.slice(1).map((h,i)=>({FunctionType:2,Domain:[0,1],C0:components(stops[i]),C1:components(h),N:1}));
    const shading=doc.context.obj({ShadingType:2,ColorSpace:'DeviceRGB',Coords:[0,top,W,bottom+height*.36],
      Function:{FunctionType:3,Domain:[0,1],Functions:ramps,Bounds:[.5],Encode:[0,1,0,1]},Extend:[true,true]});
    page.node.Resources().set(P.PDFName.of('Shading'),doc.context.obj({Header:doc.context.register(shading)}));
    page.pushOperators(P.pushGraphicsState(),...outline,P.clip(),P.endPath(),P.PDFOperator.of('sh',[P.PDFName.of('Header')]),
      P.setStrokingColor(color(doctor?'9a71d8':'919cdb')),P.setLineWidth(doctor?1:.72));
    if(doctor){
      for(let i=0;i<16;i++){
        const dx=15.5*i,dy=11.2*i;
        page.pushOperators(move(1050+dx,825+dy),curve(895+dx,729+dy,876+dx,585+dy,959+dx,468+dy),
          P.lineTo((1048+dx)*k,top-(350+dy)*sy),
          curve(1116+dx,254+dy,1245+dx,234+dy,1340+dx,309+dy),
          curve(1431+dx,381+dy,1443+dx,512+dy,1370+dx,608+dy),
          P.lineTo((1210+dx)*k,top-(822+dy)*sy),P.stroke());
      }
    }else{
      // The strands fan out at the bottom and converge towards the upper right.
      for(let i=0;i<=33;i++){
        const t=i/33, lower=t*(.49+.51*t), upper=t*(1.85-.85*t);
        page.pushOperators(move(810+312*lower,490),
          curve(676+446*lower,314,787+401*upper,115,978+387*upper,0),P.stroke());
      }
      for(let i=0;i<3;i++){
        const x=1430+6*i;
        page.pushOperators(move(x,490),curve(x+9,481,x+18,469,x+29,454),P.stroke());
      }
    }
    page.pushOperators(P.popGraphicsState());
  }
  function headerLabel(label,x,b,fill){
    let left=x;
    for(const letter of label){at(letter,left,b,10.4,bold,fill);left+=bold.widthOfTextAtSize(letter,10.4)+1.65}
  }
  function pill(x,b,w,h,r){
    const c=.552285*r;
    return [P.moveTo(x+r,b),P.lineTo(x+w-r,b),P.appendBezierCurve(x+w-r+c,b,x+w,b+r-c,x+w,b+r),
      P.lineTo(x+w,b+h-r),P.appendBezierCurve(x+w,b+h-r+c,x+w-r+c,b+h,x+w-r,b+h),
      P.lineTo(x+r,b+h),P.appendBezierCurve(x+r-c,b+h,x,b+h-r+c,x,b+h-r),
      P.lineTo(x,b+r),P.appendBezierCurve(x,b+r-c,x+r-c,b,x+r,b),P.closePath()];
  }
  function drawLogo(x,top,w){
    if(!logo){at(provider,x,top-24,23,bold,doctor?white:accent,w);return}
    const [sx,sy,sw,sh]=brand.crop,scale=w/sw,h=sh*scale,b=top-h;
    page.pushOperators(P.pushGraphicsState(),P.rectangle(x,b,w,h),P.clip(),P.endPath());page.drawImage(logo,{x:x-sx*scale,y:b-(logo.height-sy-sh)*scale,width:logo.width*scale,height:logo.height*scale});page.pushOperators(P.popGraphicsState());
  }
  function nextPage(){
    page=doc.addPage([W,H]);pageNumber++;rect(0,0,W,H,paper);
    if(pageNumber>1){
      rect(0,H-66,W,66,doctor?color('351075'):prem?soft:white);drawLogo(L,H-12,doctor?55:125);right(`Cotización - continuación ${pageNumber}`,R,H-38,11,bold,doctor?white:ink,CW-140);rule(L,R,H-67);y=H-92;return;
    }
    if(doctor){
      const b=H-301;
      headerArt(H,301);
      const badge=pill(31,H-117,98,98,26);
      page.pushOperators(P.pushGraphicsState(),...badge,P.clip(),P.endPath());
      rect(31,H-117,98,98,color('300666'));
      if(logo)page.drawImage(logo,{x:31,y:H-117,width:98,height:98});
      else center(provider,80,H-72,15,bold,white,86);
      page.pushOperators(P.popGraphicsState());
      const stamp=new Intl.DateTimeFormat('es-AR',{day:'2-digit',month:'2-digit',year:'numeric'}).format(new Date()).replaceAll('/','.');
      page.pushOperators(P.pushGraphicsState(),P.setStrokingColor(color('ba9aeb')),P.setLineWidth(.65),
        ...pill(W-196,H-83,165,32,16),P.stroke(),P.popGraphicsState());
      center('Cotización / '+stamp,W-113.5,H-72,12.5,font,white,150);
      headerLabel('TOTAL MENSUAL A PAGAR',39,H-144,color('e3d5fb'));
      at(format(quote.total),38,H-205,61,bold,white,325);
      at('Plan '+quote.plan,39,H-239,20,font,white,308);
      at('Modalidad: '+modeLabel,39,H-261,11,font,color('e3d5fb'),305);
      y=b-15;
    }else if(prem){
      path([P.moveTo(0,H),P.lineTo(W,H),P.lineTo(W,H-203),P.appendBezierCurve(W-100,H-358,W-350,H-116,0,H-264),P.closePath()],soft);
      page.drawCircle({x:-35,y:H+20,size:151,color:color('9adcca')});page.drawCircle({x:-35,y:H+20,size:106,color:color('00a69f')});
      drawLogo((W-236)/2,H-28,236);center(`Cotización ${quote.count>1?'familiar':'individual'} · ${date}`,W/2,H-105,12,font,ink,CW);center(planText,W/2,H-161,45,serifBold,ink,CW);
      center(`Modalidad: ${modeLabel}`,W/2,H-190,15,font,ink,CW);y=H-289;
    }else{
      drawLogo(L,H-22,122);right(date,R,H-45,12.5,font,ink,CW-150);
      const b=H-283;
      headerArt(H-82,201);
      headerLabel('COTIZACIÓN PERSONALIZADA',L,H-131,color('d5d8fc'));
      const displayPlan=String(quote.plan).split('_')[0];
      const size=Math.min(50,249/(font.widthOfTextAtSize('Plan ',1)+bold.widthOfTextAtSize(displayPlan,1)));
      at('Plan',L,H-192,size,font,white);
      at(displayPlan,L+font.widthOfTextAtSize('Plan ',size),H-192,size,bold,white);
      at(modeLabel,L,H-230,15,font,white,249);
      at('Código de plan: '+quote.plan+' · '+quote.category,L,H-255,10,font,color('cdd4fa'),249);
      rect(0,b-58,W,58,soft);
      at('TITULAR:',L,b-33,11,bold,ink,68);right(name,R,b-33,18,bold,ink,CW-80);y=b-70;
    }
  }
  function ensure(height){if(y-height<48)nextPage()}
  function heading(text){ensure(52);at(text,L,y-20,24,doctor?font:serifBold);y-=31}
  function meta(){
    if(doctor){
      ensure(104);const col=(CW-12)/2,b=y-81;rounded(L,b,col,81,19,soft);rounded(L+col+12,b,col,81,19,white);
      // The titular line remains parseable and is not paired with another text at its baseline.
      at(`Titular: ${name}`,L+18,y-33,18,bold,ink,col-36);at(`${quote.people[0]?.age??''} años`,L+18,y-60,15,font,ink,col-36);
      const x=L+col+30;at('AFILIACIÓN',x,y-25,11,bold,ink,col-36);at(quote.count>1?'Familiar':'Individual',x,y-48,20,font,ink,col-36);at(quote.contribution>0?'Con aportes':mode,x,y-70,14,font,ink,col-36);y=b-11;
    }else if(prem){heading(quote.count>1?'Tu grupo familiar':'Tu afiliación');}
    if(prem){
      const col=(CW-24)/Math.min(3,quote.people.length||1);for(let start=0;start<quote.people.length;start+=3){ensure(77);const items=quote.people.slice(start,start+3);items.forEach((person,i)=>{const index=start+i,x=L+i*(col+12);rect(x,y-62,3,60,color('57bfae'));if(index!==0)at(memberLabel(person,index),x+10,y-26,14,bold,ink,col-15);if(index===0)at(`Titular: ${name}`,x+10,y-29,15,bold,ink,col-15);at(`${person.age} años`,x+10,y-55,14,font,ink,col-15)});y-=77;}
    }
    if(!doctor&&!prem){at(region,L,y-10,10,font,muted);y-=19;return;}
    ensure(40);
    if(doctor||prem){at(`Prepaga: ${provider}`,L,y-10,10,font,muted);y-=17;}at(region,L,y-10,10,font,muted);y-=17;
    if(doctor||prem){at(`${quote.count} cápitas · tramo ${quote.tier.min} a ${quote.tier.max} años (edad mayor)`,L,y-10,10,font,muted);y-=17}
    y-=9;
  }
  function people(){
    if(prem||doctor&&quote.people.length===1)return;
    heading('Integrantes');quote.people.forEach((p,i)=>{ensure(29);at(i===0?name:`${memberLabel(p,i)} ${i+1}`,L,y-12,13,font,ink,CW*.68);right(`${p.age} años`,R,y-12,13,bold,ink,CW*.28);rule(L,R,y-20);y-=26});y-=8;
  }
  const rows=[{label:`Valor del plan (${quote.count} cápitas)`,amount:quote.base},...quote.reductions.map(item=>({label:item.percent===undefined?'Monto fijo · '+item.name:`${item.name} (${item.percent}%)`,amount:-item.amount})),...(quote.ivaRate||quote.iibbRate||quote.contribution?[{label:'Subtotal con descuentos',amount:quote.subtotal}]:[]),...(quote.ivaRate?[{label:'IVA (10,5 %)',amount:quote.iva}]:[]),...(quote.iibbRate?[{label:'Ingresos Brutos (4 %)',amount:quote.iibb}]:[]),...(quote.contribution?[{label:'Aportes de obra social',amount:-quote.contribution}]:[])];
  function familyDetails(){
    // Only show a separate tariff breakdown where the group has more than one price component.
    if(!quote.family||quote.family.lines.length<=1)return;
    heading('Composición de la tarifa');quote.family.lines.forEach(item=>{ensure(25);at(item.label,L,y-11,11,font,muted,CW*.65);right(format(item.amount),R,y-11,11,font,muted,CW*.30);y-=24});y-=7;
  }
  function priceDetails(){
    const title=doctor?'Tu cuota en detalle':prem?'Valor de la cobertura':'Detalle de la cuota';
    if(doctor){
      let cursor=0;while(cursor<rows.length){ensure(90);const space=y-48,capacity=Math.max(1,Math.floor((space-56)/31)),n=Math.min(rows.length-cursor,capacity),last=cursor+n===rows.length,h=52+n*31+(last?45:0);if(h>space){nextPage();continue}const b=y-h;rounded(L,b,CW,h,22,white);at(cursor?title+' (continuación)':title,L+23,y-34,22,font,ink,CW-46);let ry=y-57;for(const r of rows.slice(cursor,cursor+n)){at(r.label,L+23,ry,13,font,ink,CW*.62);right(format(r.amount),R-23,ry,13,bold,ink,CW*.30);rule(L+23,R-23,ry-10);ry-=31}if(last)totalRow(L+23,R-23,ry+3,13,22,bold,accent,CW*.5,CW*.45);y=b-18;cursor+=n;}
    }else{heading(title);for(const r of rows){ensure(34);at(r.label,L,y-12,14,font,ink,CW*.65);right(format(r.amount),R,y-12,15,bold,ink,CW*.33);rule(L,R,y-22);y-=29}y-=5;}
  }
  const notes=quote.family?[
    'Precios '+provider+'. '+quote.source+'.',quote.taxIncluded?'IVA incluido en la nómina.':'Tarifa sin IVA según la nómina.',...(doctor?['Descuentos promocionales ya incluidos en la lista.']:[]),...(quote.family.warning?[quote.family.warning]:[]),'La cotización está sujeta a cambios y condiciones comerciales.'
  ]:['Los descuentos se aplican sobre la cuota antes de los impuestos.','Precios Omint Empresas. '+quote.source+'.',quote.ivaRate?'El total incluye IVA del 10,5 %.':'Los importes no incluyen IVA aplicable a socios directos.','La cotización está sujeta a cambios y condiciones comerciales.'];
  if(quote.copays==='Sin copagos')notes.push('Pueden aplicar cargos en prestaciones específicas según las condiciones del plan.');
  function wrap(s,size,max){const out=[];let part='';for(const word of String(s).split(/\s+/)){const next=part?part+' '+word:word;if(part&&font.widthOfTextAtSize(next,size)>max){out.push(part);part=word}else part=next}if(part)out.push(part);return out}
  function footer(){
    const noteLines=notes.flatMap(n=>wrap(n,10,CW-8)),noteHeight=noteLines.length*13+30;
    if(prem){const h=noteHeight+106;ensure(h+6);const top=Math.min(y-6,Math.max(h+18,186));path([P.moveTo(0,0),P.lineTo(W,0),P.lineTo(W,top-39),P.appendBezierCurve(W,top+14,0,top+14,0,top-39),P.closePath()],color('00554f'));center('TOTAL A PAGAR',W/2,top-33,11,bold,color('a6e4d7'));center(format(quote.total),W/2,top-83,42,serif,white,CW);center('Condiciones comerciales',W/2,top-113,12,bold,white);let b=top-132;for(const n of noteLines){center(n,W/2,b,10,font,white,CW);b-=13;}}
    else if(doctor){if(y-(noteLines.length*13+18)<20)nextPage();y=Math.min(y-4,noteHeight+35);at('Condiciones comerciales',L,y,12,bold);y-=17;for(const n of noteLines){at(n,L,y,10,font,muted);y-=13}}
    else{const h=noteHeight+70;ensure(h);const top=Math.min(y-4,h+30);gradient(0,top-67,W,67,'19235f','3446a7');rect(0,top-67,8,67,color('b4b1f3'));totalRow(L,R,top-33.5,14,35,font,white,CW*.39,CW*.59);let b=top-88;at('Condiciones comerciales',L,b,12,bold);b-=17;for(const n of noteLines){at(n,L,b,10,font,muted);b-=13}}
  }
  nextPage();meta();people();familyDetails();priceDetails();footer();
  const bytes=await doc.save({useObjectStreams:false});
  const url=URL.createObjectURL(new Blob([bytes],{type:'application/pdf'})),link=document.createElement('a');link.href=url;link.download=`${filename}.pdf`;document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
}
