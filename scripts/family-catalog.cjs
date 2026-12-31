const fs=require('node:fs');
const path=require('node:path');
const {createHash}=require('node:crypto');
const normalize=text=>String(text).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().replace(/\s+/g,' ').trim();
const MONTHS=['ENERO','FEBRERO','MARZO','ABRIL','MAYO','JUNIO','JULIO','AGOSTO','SEPTIEMBRE','OCTUBRE','NOVIEMBRE','DICIEMBRE'];
const monthSource=month=>`Vigentes a ${MONTHS[Number(month.slice(5))-1].toLowerCase().replace(/^./,c=>c.toUpperCase())} ${month.slice(0,4)}`;

function parsePremedic(text, mode, region, month){
  const normalized=normalize(text);
  const vigencia=`VIGENCIA ${MONTHS[Number(month.slice(5))-1]} ${month.slice(0,4)}`;
  const footer=mode==='Directo'?`NOMINA DIRECTOS ${region} - ${vigencia}`:`${vigencia} ${region} - DESREGULADOS`;
  if(!normalized.includes(footer))throw Error('No se pudo comprobar la vigencia, modalidad y región de la nómina Premedic.');
  const bands=[[1,29],[30,39],[40,49],[50,59]], plans=[];
  const rowKeys={'INDIVIDUAL':'individual','MATRIMONIO':'couple','MATRIMONIO + 1 HIJO':'couple1','MATRIMONIO + 2 HIJOS':'couple2','MATRIMONIO + 3 HIJOS':'couple3','ADICIONAL MENOR DE 1 ANO':'infantExtra','ADICIONAL MENOR DE 25 ANOS':'childExtra'};
  const getValues=line=>[...line.matchAll(/\$\s*([\d,]+)/g)].map(match=>Number(match[1].replaceAll(',',''))*100);
  let plan, extraPlans=[];
  for(const raw of text.split(/\r?\n/)){
    const line=normalize(raw), names=[...line.matchAll(/\bPLAN\s+(C-100|\d+)\b/g)].map(match=>match[1]);
    if(/^DETALLE PLAN/.test(line) && names.length){
      if(names.length===4 && new Set(names).size===1){
        plan={family:'Premedic',name:names[0],category:mode,bands,prices:{},taxIncluded:mode==='Directo'};
        plans.push(plan);extraPlans=[];
      }else{plan=null;extraPlans=names;}
      continue;
    }
    const recargo=line.match(/^([12])\s*[º°O]?\s*RECARGO DE 60 A 64 ANOS/);
    if(recargo&&extraPlans.length){
      const values=getValues(line);if(values.length!==extraPlans.length)throw Error('Recargos Premedic incompletos.');
      extraPlans.forEach((name,i)=>{const p=plans.find(item=>item.name===name);if(p){p.recargos??=[];p.recargos[Number(recargo[1])-1]=values[i];}});
    }
    if(!plan)continue;
    const key=rowKeys[line.split('$')[0].trim()];
    if(key){const values=getValues(line);if(values.length!==4||values.some(value=>!Number.isSafeInteger(value)||value<=0))throw Error(`Tarifa ilegible: Premedic ${plan.name} ${key}.`);plan.prices[key]=values;}
  }
  const expected=region==='AMBA'?['C-100','200','300','400','500']:['200','300','400','500'];
  if(plans.length!==expected.length||expected.some(name=>!plans.some(plan=>plan.name===name))||plans.some(plan=>Object.values(rowKeys).some(key=>!plan.prices[key])))throw Error('La nómina Premedic está incompleta o cambió de formato.');
  return plans;
}

// The PDF's custom embedded font encodes the numbers as these glyphs.
// Verify the comparable 1000/2000/3000 tables in both modalities; the 500
// Plus has its own particular and monotributo tables (not desregulated).
function parseDoctoRed(text,month){
  const glyphs='ʗʡʟʣʤʥʦʧʨʩʪʫʬ',decoded='$.,0123456789';
  text=String(text).replace(/[ʗʡʟʣʤʥʦʧʨʩʪʫʬ]/g,c=>decoded[glyphs.indexOf(c)]).replaceAll('ʠ','-')
    .replaceAll('˃ʿˈˆ','PLUS').replaceAll('˃ʿʴˁ','PLAN').replaceAll('ˀ˂ˁ˂ˇ˅ʼʵˈˇ˂','MONOTRIBUTO').replaceAll('\u0003',' ');
  if(!normalize(text).includes('VIGENCIA '+MONTHS[Number(month.slice(5))-1]+' '+month.slice(0,4)))throw Error('Vigencia DoctoRed no comprobada.');
  const parts=text.split(/LISTA PARTICULARES\s*\(CON IVA\)|LISTA DESREGULADOS\s*\(SIN IVA\)/i);
  if(parts.length!==3)throw Error('No se pudieron distinguir las modalidades DoctoRed.');
  const keys=['individual','individual1','individual2','couple','couple1','couple2','childExtra','adherent'];
  const bands=[[18,25],[26,35],[36,45],[46,55],[56,60]],plans=[];
  const amounts=line=>[...line.matchAll(/\$\s*([\d.]+),(\d{2})/g)].map(m=>Number(m[1].replaceAll('.',''))*100+Number(m[2]));
  const valid500=(block,n)=>block.length===8&&block.every(row=>row.length===n&&row.every(v=>Number.isSafeInteger(v)&&v>0))&&
    block[0].every((v,j)=>v===block[7][j])&&new Set(block[6]).size>1&&
    block[0].every((v,j)=>j===0||v>block[0][j-1])&&
    block[1].every((v,j)=>v>block[0][j]&&block[2][j]>v)&&
    block[4].every((v,j)=>v>block[3][j]&&block[5][j]>v);
  const to500=(block,category,ageBands)=>({family:'DoctoRed',name:'500 Plus',category,bands:ageBands,prices:Object.fromEntries(keys.map((k,j)=>[k,block[j]])),taxIncluded:category==='Directo'});
  for(const [index,category] of [[1,'Directo'],[2,'Desregulado']]){
    const section=parts[index].split(/LISTA DOCTORED\s+VIGENCIA[\s\S]*?(?=MONOTRIBUTO|ˀ˂ˁ˂ˇ˅ʼʵˈˇ˂)/i)[0];
    const headings=[...section.matchAll(/PLAN\s+(1000|2000|3000)\s+18-25/g)].map(m=>m[1]);
    if(headings.join(',')!=='1000,2000,3000')throw Error('Encabezados DoctoRed inconsistentes.');
    const rows=section.split(/\r?\n/).map(amounts);
    const tables=[];
    for(let i=0;i+7<rows.length;i++){
      const block=rows.slice(i,i+8);
      if(block.some(row=>row.length!==5||row.some(v=>!Number.isSafeInteger(v)||v<=0)))continue;
      // In these plans the extra child row is constant and the adherent row
      // repeats the individual row. This rejects the malformed 500 Plus block.
      if(new Set(block[6]).size!==1||block[0].some((v,j)=>v!==block[7][j])||block[0].some((v,j)=>j>0&&v<=block[0][j-1]))continue;
      if(block[1].some((v,j)=>v<=block[0][j])||block[2].some((v,j)=>v<=block[1][j])||block[4].some((v,j)=>v<=block[3][j])||block[5].some((v,j)=>v<=block[4][j]))continue;
      tables.push(block);i+=7;
    }
    if(tables.length!==3||tables.some((block,i)=>i&&block[0][0]<=tables[i-1][0][0]))throw Error('Tablas DoctoRed incompletas o ambiguas.');
    tables.forEach((block,i)=>plans.push({family:'DoctoRed',name:headings[i],category,bands,prices:Object.fromEntries(keys.map((k,j)=>[k,block[j]])),taxIncluded:category==='Directo'}));
    if(category==='Directo'){
      if(!/500\s*PLUS/i.test(section))throw Error('Falta el encabezado del plan 500 Plus particular.');
      const candidates=[];
      for(let i=0;i+7<rows.length;i++)for(const n of [4,5]){
        const block=rows.slice(i,i+8);if(valid500(block,n))candidates.push(block);
      }
      // Some PDFs duplicate a cropped four-column version. Choose the unique
      // complete table, never infer a missing fifth price from another mode.
      const widest=Math.max(...candidates.map(block=>block[0].length));
      const unique=[...new Map(candidates.filter(block=>block[0].length===widest).map(block=>[JSON.stringify(block),block])).values()];
      if(unique.length!==1)throw Error('No se pudo comprobar el 500 Plus particular.');
      const block=unique[0];
      if(widest===4&&!/500\s*PLUS\s+18-25\s+(?:25|26)-35\s+36-45\s+46-55\s*(?:\r?\n|$)/i.test(section))throw Error('El 500 Plus particular tiene columnas incompletas.');
      plans.push(to500(block,category,bands.slice(0,block[0].length)));
    }
  }
  for(const direct of plans.filter(p=>p.taxIncluded&&p.name!=='500 Plus')){
    const other=plans.find(p=>p.name===direct.name&&!p.taxIncluded);
    for(const key of keys)for(let i=0;i<5;i++)if(Math.abs(direct.prices[key][i]-other.prices[key][i]*1.105)>3)throw Error('No coincide el IVA de DoctoRed '+direct.name+'.');
  }
  // The monotributo list is separate, with seven age columns and no IVA.
  const mono=text.indexOf('MONOTRIBUTO');
  if(mono>=0){
    const section=text.slice(mono);
    const header=/PLAN\s+500\s*PLUS\s+18-25\s+(?:25|26)-35\s+36-45\s+46-55\s+56-60\s+61-69\s+70-79/i.exec(section);
    if(!header)throw Error('No se pudo comprobar el encabezado monotributo 500 Plus.');
    const rows=section.slice(header.index+header[0].length).split(/\r?\n/).filter(line=>line.trim()).slice(0,8).map(amounts);
    if(!valid500(rows,7))throw Error('No se pudo comprobar el 500 Plus monotributo.');
    plans.push(to500(rows,'Monotributo',[...bands,[61,69],[70,79]]));
  }
  return plans;
}

function makeCatalog(provider,month,files){
  const groups={},provinceGroup={};
  for(const file of files){
    const region=file.region;
    groups[region]??=[];provinceGroup[region]=region;
    groups[region].push(...file.plans);
  }
  const data={provider,month,source:monthSource(month),filename:files.map(file=>file.name).join(' · '),provinces:Object.keys(groups),groups,provinceGroup};
  return {...data,revision:createHash('sha256').update(JSON.stringify(data)).digest('hex')};
}

function archiveCatalog(catalog,root='family-rates'){
  if(!/^20\d{2}-(0[1-9]|1[0-2])$/.test(catalog.month)||!['Premedic','DoctoRed'].includes(catalog.provider))throw Error('Vigencia o prepaga inválidas.');
  const directory=path.join(root,catalog.provider);fs.mkdirSync(directory,{recursive:true});
  const indexPath=path.join(directory,'index.json');
  const existing=fs.existsSync(indexPath)?JSON.parse(fs.readFileSync(indexPath,'utf8')):[];
  const index=[...existing.filter(item=>item.month!==catalog.month),{month:catalog.month,source:catalog.source,revision:catalog.revision}].sort((a,b)=>b.month.localeCompare(a.month));
  fs.writeFileSync(path.join(directory,catalog.month+'.json'),JSON.stringify(catalog)+'\n');
  fs.writeFileSync(indexPath,JSON.stringify(index)+'\n');
  if(index[0].month===catalog.month)fs.writeFileSync(path.join(directory,'latest.json'),JSON.stringify(catalog)+'\n');
}

module.exports={parsePremedic,parseDoctoRed,makeCatalog,archiveCatalog,normalize,MONTHS,monthSource};
