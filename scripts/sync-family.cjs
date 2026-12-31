const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const {execFileSync}=require('node:child_process');
const {publicEntries}=require('./sync-materiales.cjs');
const {parsePremedic,parseDoctoRed,makeCatalog,archiveCatalog,normalize,MONTHS}=require('./family-catalog.cjs');

const folders={DoctoRed:'1qqnoVlZTuMggO-LQ2rzlIYtcDP3W_W-E',Premedic:'1QnYjo08ospE-Jv3UBHed-rBhd8UxqkM2'};
const folderType='application/vnd.google-apps.folder';
const isFolder=entry=>entry.mimeType===folderType;
function monthName(name,inheritedYear){
  const value=normalize(name);
  const match=value.match(new RegExp('^('+MONTHS.join('|')+')[^0-9]*(20[0-9]{2}|[0-9]{2})?$'));
  if(!match)return null;
  const year=match[2]?(match[2].length===2?'20'+match[2]:match[2]):inheritedYear;
  if(!year)return null;
  return year+'-'+String(MONTHS.indexOf(match[1])+1).padStart(2,'0');
}
async function fetchPublic(url){
  const response=await fetch(url,{signal:AbortSignal.timeout(30000)});
  if(!response.ok)throw Error('Drive respondió '+response.status);
  return response;
}
async function list(folder){
  const params=new URLSearchParams({id:folder.id});
  if(folder.resourceKey)params.set('resourcekey',folder.resourceKey);
  return publicEntries(await (await fetchPublic('https://drive.google.com/embeddedfolderview?'+params)).text());
}
async function latestFolder(id){
  const root=(await list({id})).filter(isFolder);
  const months=root.map(entry=>({...entry,month:monthName(entry.name)})).filter(entry=>entry.month);
  const years=root.flatMap(entry=>{
    const match=normalize(entry.name).match(/^(?:ANO|NOMINAS)[^0-9]*(20[0-9]{2}|[0-9]{2})$/);
    return match?[{...entry,year:match[1].length===2?'20'+match[1]:match[1]}]:[];
  }).sort((a,b)=>b.year.localeCompare(a.year));
  // Only enumerate year folders which can contain a newer month.
  for(const entry of years){
    const newest=months.map(m=>m.month).sort().at(-1);
    if(newest&&entry.year<newest.slice(0,4))break;
    for(const folder of (await list(entry)).filter(isFolder)){
      const month=monthName(folder.name,entry.year);if(month)months.push({...folder,month});
    }
  }
  months.sort((a,b)=>b.month.localeCompare(a.month));
  if(!months.length||months[1]?.month===months[0].month&&months[1].id!==months[0].id)throw Error('No se pudo identificar un único mes de precios.');
  return months[0];
}
async function download(file,parse){
  const params=new URLSearchParams({id:file.id,export:'download',confirm:'t'});
  if(file.resourceKey)params.set('resourcekey',file.resourceKey);
  const bytes=Buffer.from(await(await fetchPublic('https://drive.usercontent.google.com/download?'+params)).arrayBuffer());
  if(bytes.length>15*1024*1024||bytes.subarray(0,5).toString()!=='%PDF-')throw Error('No se recibió el PDF '+file.name);
  const directory=fs.mkdtempSync(path.join(os.tmpdir(),'family-rates-'));
  const destination=path.join(directory,'prices.pdf');fs.writeFileSync(destination,bytes);
  try{
    let last;
    for(const mode of ['-layout','-raw']){
      try{return parse(execFileSync('pdftotext',[mode,'-enc','UTF-8',destination,'-'],{encoding:'utf8',maxBuffer:4*1024*1024,timeout:30000}));}
      catch(error){last=error}
    }
    throw Error(file.name+': '+last.message);
  }finally{fs.unlinkSync(destination);fs.rmdirSync(directory)}
}
function premedicFiles(files){
  const entries=[];
  for(const region of ['INTERIOR','AMBA'])for(const mode of ['Directo','Desregulado']){
    const candidates=files.filter(file=>file.mimeType==='application/pdf'&&normalize(file.name).includes(region)&&
      (mode==='Directo'?/\bDIRE(?:CTOS)?\b/:/\bDESRE(?:GULADOS)?\b/).test(normalize(file.name)));
    if(candidates.length!==1)throw Error('No hay una única nómina de Premedic '+mode+' '+region);
    entries.push({...candidates[0],region,mode});
  }
  return entries;
}
async function syncProvider(provider){
  const folder=await latestFolder(folders[provider]);
  const oldPath=path.join('family-rates',provider,'latest.json');
  const old=fs.existsSync(oldPath)?JSON.parse(fs.readFileSync(oldPath,'utf8')):null;
  if(old?.month>folder.month)throw Error('Drive no devolvió el mes previamente publicado.');
  const files=await list(folder);
  let parsed;
  if(provider==='Premedic'){
    parsed=await Promise.all(premedicFiles(files).map(async file=>({region:file.region,name:file.name,plans:await download(file,text=>parsePremedic(text,file.mode,file.region,folder.month))})));
  }else{
    const candidates=files.filter(file=>file.mimeType==='application/pdf'&&/LISTADO.*VIGENCIAS/.test(normalize(file.name)));
    if(candidates.length!==1)throw Error('No se pudo distinguir el listado DoctoRed.');
    const file=candidates[0];
    parsed=[{region:'General',name:file.name,plans:await download(file,text=>parseDoctoRed(text,folder.month))}];
  }
  archiveCatalog(makeCatalog(provider,folder.month,parsed));
}
async function sync(){
  for(const provider of Object.keys(folders)){
    try{await syncProvider(provider);}
    catch(error){
      console.error(provider+': '+error.message);process.exitCode=1;
      // Keep the last verified rates and explicitly show the failed update.
      const file=path.join('family-rates',provider,'latest.json');
      if(fs.existsSync(file)){
        const latest=JSON.parse(fs.readFileSync(file,'utf8'));
        latest.syncWarning='No se pudo verificar la actualización en Drive. Se muestra la última lista comprobada; revisá su vigencia.';
        fs.writeFileSync(file,JSON.stringify(latest)+'\n');
      }
    }
  }
}
module.exports={monthName,premedicFiles,syncProvider};
if(require.main===module)sync().catch(error=>{console.error(error);process.exitCode=1});
