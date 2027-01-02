const HEADERS=['Fecha de alta','Nombre','Capitas','Forma de ingreso','Plan','Valor del plan','Ganancia','Ganancia real','DNI','Bonificaciones','Total bonificaciones','Multiplicador (%)','Teléfono'];
const COLUMN_ORDER=[0,1,2,3,4,5,10,6,7,8,9,11,12,13,14];
const columnName=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().trim();
const orderedHeaders=row=>columnName(row?.[6]).startsWith('TOTAL BONIFIC');
const legacyHeaders=row=>columnName(row?.[10]).startsWith('TOTAL BONIFIC')&&columnName(row?.[6])==='GANANCIA'&&columnName(row?.[7])==='GANANCIA REAL';
function physicalValues(values,ordered){return ordered?COLUMN_ORDER.slice(0,values.length).map(index=>values[index]??''):values.slice()}
function logicalValues(values,ordered){if(!ordered)return values;const result=[];COLUMN_ORDER.forEach((index,physical)=>{result[index]=values[physical]??''});return result}
function physicalColumn(index,ordered){return ordered?COLUMN_ORDER.indexOf(index):index}
function extendedSummary(formula,newRow){const match=String(formula||'').replaceAll('$','').match(/^=SUM\(([A-Z]+)(\d+)(?::([A-Z]+)(\d+))?\)$/i);if(!match||(match[3]&&match[1].toUpperCase()!==match[3].toUpperCase()))return null;const last=Number(match[4]||match[2]);return last===newRow-1?`=SUM(${match[1]}${match[2]}:${match[1]}${newRow})`:null}
const PAID_COLUMN=14; // O; N conserva posibles fechas de cobro de archivos anteriores.
const SCOPES='openid email https://www.googleapis.com/auth/drive.file';
const LEADER_EMAIL_DIGESTS=new Set(['f00d7497905785b6d9c1b3f72fdeb0f26e555213d47cd3e1c9116233539ce317']); // Filtro de interfaz, no una autorización de servidor.
const APP_GOOGLE_CLIENT_ID='402919855314-f8s1jrphaavttdkogrp9esv5kv1lu487.apps.googleusercontent.com'; // Identificador público de la aplicación web.
const APP_ASSET_BASE=new URL('.',document.currentScript?.src||document.querySelector('script[src*="app.js"]')?.src||document.baseURI);
const $=id=>document.getElementById(id);
const state={profile:'seller',canLead:false,mode:null,token:null,clientId:'',sheetId:'',book:null,fileName:'',sheets:[],rows:new Map(),sales:[],busy:false};
const formattedGoogleSheets=new Set();
let teamSellers=[];
let toastTimer, startupAbort;
let selectedAltaDate=null;
let editingSale=null;
function isOmint(prepaga){return /\bOMINT\b/.test(columnName(prepaga))}
function suggestedAltaDate(ingreso,now=new Date(),prepaga='',selected=null){
  if(selected==='')return '';
  const date=selected?isoLocalDate(selected):now;
  const nextMonth=isOmint(prepaga)
    ? date.getDate()>5
    : !selected && !!columnName(ingreso) && columnName(ingreso)!=='PARTICULAR';
  return formatLocalISO(nextMonth?new Date(date.getFullYear(),date.getMonth()+1,1):date);
}
function setDateInput(input,value){if(input._flatpickr)input._flatpickr.setDate(value||[],false,'Y-m-d');else input.value=value||''}
function dateRangePeer(input){if(input.dataset.field){const card=input.closest('.calculator-card');return card?.querySelector(`[data-field="${input.dataset.field==='altaFrom'?'altaTo':'altaFrom'}"]`)}if(input.id==='search-alta-from')return $('search-alta-to');if(input.id==='search-alta-to')return $('search-alta-from');return null}
function isoLocalDate(value){if(!value)return null;const [year,month,day]=value.split('-').map(Number);return new Date(year,month-1,day)}
function formatLocalISO(date){return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`}
function displayLocalDate(value){const date=isoLocalDate(value);return date?`${String(date.getDate()).padStart(2,'0')}/${String(date.getMonth()+1).padStart(2,'0')}/${date.getFullYear()}`:''}
function initDateRangePair(fromInput,toInput){if(!fromInput||!toInput||fromInput._customRange)return;const labelFrom=fromInput.closest('label'),labelTo=toInput.closest('label'),pair={fromInput,toInput,start:fromInput.value||'',end:toInput.value||'',months:[]};pair.months=[isoLocalDate(pair.start)||new Date(new Date().getFullYear(),new Date().getMonth(),1)];pair.months[0]=new Date(pair.months[0].getFullYear(),pair.months[0].getMonth(),1);pair.months[1]=new Date(pair.months[0].getFullYear(),pair.months[0].getMonth()+1,1);for(const [source,label,which] of [[fromInput,labelFrom,'from'],[toInput,labelTo,'to']]){source.classList.add('range-source-input');source._customRange=pair;const visible=document.createElement('input');visible.type='text';visible.readOnly=true;visible.className='date-range-visible-input';visible.placeholder='dd/mm/aaaa';visible.value=displayLocalDate(which==='from'?pair.start:pair.end);visible.setAttribute('aria-label',which==='from'?'Fecha desde':'Fecha hasta');visible.addEventListener('click',()=>openCustomRangeCalendar(pair,visible));label.append(visible);if(which==='from')pair.fromVisible=visible;else pair.toVisible=visible}pair.popup=document.createElement('div');pair.popup.className='custom-range-calendar hidden';pair.popup.setAttribute('role','dialog');pair.popup.setAttribute('aria-label','Seleccionar período');pair.popup.addEventListener('click',event=>event.stopPropagation());pair.popup.addEventListener('pointerover',event=>{const day=event.target.closest('.calendar-day');if(day&&pair.start&&!pair.end){updateCustomRangePreview(pair,day.dataset.date);showRangeDayCount(pair,day)}});pair.popup.addEventListener('pointerleave',()=>{clearRangeDayCount(pair);if(!pair.end)updateCustomRangePreview(pair,'')});document.body.append(pair.popup);if(!document._rangePickerDismissHandler){document._rangePickerDismissHandler=true;document.addEventListener('click',event=>{if(!event.target.closest('.custom-range-calendar,.date-range-visible-input'))document.querySelectorAll('.custom-range-calendar').forEach(popup=>popup.classList.add('hidden'))});document.addEventListener('keydown',event=>{if(event.key==='Escape')document.querySelectorAll('.custom-range-calendar').forEach(popup=>popup.classList.add('hidden'))})}fromInput._customRange=toInput._customRange=pair;renderCustomRangeCalendar(pair)}
function renderCustomRangeCalendar(pair){clearTimeout(pair.tooltipTimer);clearTimeout(pair.tooltipRemoveTimer);pair.tooltip?.remove();pair.tooltip=null;const formatter=new Intl.DateTimeFormat('es-AR',{month:'long',year:'numeric'}),weekdays=['Lun','Mar','Mié','Jue','Vie','Sáb','Dom'];pair.popup.replaceChildren();pair.months.forEach((month,index)=>{const pane=document.createElement('section');pane.className='custom-range-month';const header=document.createElement('header');const previous=document.createElement('button'),title=document.createElement('strong'),next=document.createElement('button');previous.type=next.type='button';previous.className=next.className='month-nav';previous.textContent='‹';next.textContent='›';title.textContent=formatter.format(month);previous.setAttribute('aria-label','Mes anterior');next.setAttribute('aria-label','Mes siguiente');previous.addEventListener('click',()=>{pair.preview='';pair.months[index]=new Date(month.getFullYear(),month.getMonth()-1,1);renderCustomRangeCalendar(pair)});next.addEventListener('click',()=>{pair.preview='';pair.months[index]=new Date(month.getFullYear(),month.getMonth()+1,1);renderCustomRangeCalendar(pair)});header.append(previous,title,next);const grid=document.createElement('div');grid.className='custom-range-grid';weekdays.forEach(day=>{const cell=document.createElement('span');cell.className='weekday';cell.textContent=day;grid.append(cell)});const first=new Date(month.getFullYear(),month.getMonth(),1),offset=(first.getDay()+6)%7,begin=new Date(first.getFullYear(),first.getMonth(),1-offset);for(let i=0;i<42;i++){const date=new Date(begin.getFullYear(),begin.getMonth(),begin.getDate()+i),iso=formatLocalISO(date),day=document.createElement('button');day.type='button';day.className='calendar-day';day.dataset.date=iso;day.textContent=String(date.getDate());if(date.getMonth()!==month.getMonth())day.classList.add('other-month');day.addEventListener('click',()=>selectCustomRangeDate(pair,iso));grid.append(day)}pane.append(header,grid);pair.popup.append(pane)});const clear=document.createElement('button');clear.type='button';clear.className='calendar-clear';clear.textContent='Reiniciar período';clear.addEventListener('click',()=>{pair.start='';pair.end='';pair.preview='';pair.fromInput.value='';pair.toInput.value='';pair.fromVisible.value='';pair.toVisible.value='';pair.fromInput.dispatchEvent(new Event('change',{bubbles:true}));pair.toInput.dispatchEvent(new Event('change',{bubbles:true}));pair.fromInput.dispatchEvent(new Event('input',{bubbles:true}));pair.toInput.dispatchEvent(new Event('input',{bubbles:true}));renderCustomRangeCalendar(pair);pair.popup.classList.add('hidden')});pair.popup.append(clear);updateCustomRangePreview(pair,pair.preview||'')}
function showRangeDayCount(pair,day){if(!pair.start)return;clearTimeout(pair.tooltipRemoveTimer);const first=Date.parse(`${pair.start}T00:00:00Z`),hover=Date.parse(`${day.dataset.date}T00:00:00Z`),count=Math.floor(Math.abs(hover-first)/86400000)+1;if(!pair.tooltip){pair.tooltip=document.createElement('div');pair.tooltip.className='range-day-count';pair.popup.append(pair.tooltip)}pair.tooltip.textContent=`${count} día${count===1?'':'s'}`;pair.tooltip.classList.remove('fade-out');const popupRect=pair.popup.getBoundingClientRect(),dayRect=day.getBoundingClientRect();pair.tooltip.style.left=`${dayRect.left-popupRect.left+dayRect.width/2}px`;pair.tooltip.style.top=`${Math.max(0,dayRect.top-popupRect.top-42)}px`;clearTimeout(pair.tooltipTimer);pair.tooltipTimer=setTimeout(()=>{if(!pair.tooltip)return;pair.tooltip.classList.add('fade-out');pair.tooltipRemoveTimer=setTimeout(()=>{pair.tooltip?.remove();pair.tooltip=null},450)},1800)}
function updateCustomRangePreview(pair,preview){pair.preview=preview;const end=pair.end||preview,low=end&&end<pair.start?end:pair.start,high=end&&end<pair.start?pair.start:end;pair.popup.querySelectorAll('.calendar-day').forEach(day=>{const date=day.dataset.date;day.classList.toggle('in-range',!!end&&date>=low&&date<=high);day.classList.remove('range-start','range-end','range-pending');if(!end){if(date===pair.start)day.classList.add('range-start','range-pending')}else if(end===pair.start){if(date===pair.start)day.classList.add('range-start','range-end')}else{if(date===low)day.classList.add('range-start');if(date===high)day.classList.add('range-end')}});const summary=pair.fromInput.id==='search-alta-from'?$('search-date-range'):pair.fromInput.closest('.calculator-card')?.querySelector('[data-range-summary]');if(summary){summary.textContent=pair.start?`Período seleccionado: ${displayLocalDate(pair.start)} → ${displayLocalDate(end)||'sin fecha final'}`:'Todo el historial (sin límite de fechas)';summary.classList.toggle('has-range',!!pair.start)}}
function selectCustomRangeDate(pair,value){if(!pair.start||pair.end){pair.start=value;pair.end=''}else if(value<pair.start){pair.end=pair.start;pair.start=value}else pair.end=value;pair.preview='';pair.fromInput.value=pair.start;pair.toInput.value=pair.end;pair.fromVisible.value=displayLocalDate(pair.start);pair.toVisible.value=displayLocalDate(pair.end);if(pair.fromInput.dataset.field){const sheet=pair.fromInput.closest('.calculator-card')?.dataset.sheet;if(sheet){const settings=currentCalculatorSettings();settings.set(sheet,{...settings.get(sheet),altaFrom:pair.start,altaTo:pair.end})}}pair.fromInput.dispatchEvent(new Event('input',{bubbles:true}));pair.toInput.dispatchEvent(new Event('input',{bubbles:true}));renderCustomRangeCalendar(pair);if(pair.end){pair.fromInput.dispatchEvent(new Event('change',{bubbles:true}));pair.toInput.dispatchEvent(new Event('change',{bubbles:true}));pair.popup.classList.add('hidden')}}
function openCustomRangeCalendar(pair,anchor){document.querySelectorAll('.custom-range-calendar').forEach(popup=>popup.classList.add('hidden'));pair.popup.classList.remove('hidden');const rect=anchor.getBoundingClientRect(),width=pair.popup.offsetWidth,height=pair.popup.offsetHeight;let left=Math.max(12,Math.min(rect.left,window.innerWidth-width-12)),top=rect.bottom+6;if(top+height>window.innerHeight-12)top=Math.max(12,rect.top-height-6);pair.popup.style.left=`${left}px`;pair.popup.style.top=`${top}px`}
function updateDateRangeSummaryForInput(input,start,end){if(input.id==='search-alta-from')updateDateRangeSummary('search-date-range','search-alta-from','search-alta-to');else{const card=input.closest('.calculator-card');if(card)updateDateRangeSummaryForCard(card)}}
function clearRangeDayCount(pair){clearTimeout(pair.tooltipTimer);clearTimeout(pair.tooltipRemoveTimer);if(!pair.tooltip)return;pair.tooltip.classList.add('fade-out');pair.tooltipRemoveTimer=setTimeout(()=>{pair.tooltip?.remove();pair.tooltip=null},450)}
function initSpanishDates(root=document){if(!window.flatpickr)return;const searchFrom=root.querySelector('#search-alta-from'),searchTo=root.querySelector('#search-alta-to');if(searchFrom&&searchTo)initDateRangePair(searchFrom,searchTo);const cards=[...(root.matches?.('.calculator-card')?[root]:[]),...root.querySelectorAll('.calculator-card')];cards.forEach(card=>initDateRangePair(card.querySelector('[data-field="altaFrom"]'),card.querySelector('[data-field="altaTo"]')));root.querySelectorAll('input[type=date]').forEach(input=>{if(input._flatpickr||input._customRange)return;const required=input.required;flatpickr(input,{locale:flatpickr.l10ns.es,dateFormat:'Y-m-d',altInput:true,altFormat:'d/m/Y',allowInput:true,disableMobile:true,onReady:(_dates,_value,instance)=>{instance.altInput.placeholder='dd/mm/aaaa';instance.altInput.required=required;instance.altInput.setAttribute('aria-label',input.closest('label')?.childNodes[0]?.textContent?.trim()||'Fecha')}})})}
function updateSuggestedAlta(){
  const form=$('sale-form'),{fecha,prepaga,ingreso}=form.elements;
  const omint=isOmint(prepaga.value);
  const original=editingSale?dateISO(editingSale.values[0]):null;
  const selected=selectedAltaDate??original;
  const keepOriginal=editingSale && selectedAltaDate===null && editingSale.sheet===prepaga.value;
  const alta=keepOriginal?original:suggestedAltaDate(ingreso.value,new Date(),prepaga.value,selected);
  if(fecha.value!==alta || (fecha._flatpickr && !fecha._flatpickr.altInput.value && alta))setDateInput(fecha,alta);
  form.querySelector('.alta-hint').textContent=omint
    ? 'Omint mantiene la fecha hasta el día 5 inclusive. Desde el 6, el alta pasa al 1 del mes siguiente.'
    : 'Si no es Particular, se propone el 1 del mes siguiente.';
}
function selectAltaDate(event){
  selectedAltaDate=event.target.value;
  updateSuggestedAlta();
}
function setTheme(theme){const dark=theme==='dark';document.body.classList.toggle('dark',dark);$('theme-button').textContent=dark?'☀':'☾';$('theme-button').setAttribute('aria-label',dark?'Activar modo claro':'Activar modo oscuro');$('theme-button').title=dark?'Activar modo claro':'Activar modo oscuro';$('theme-button').setAttribute('aria-pressed',String(dark));localStorage.setItem('ventas-theme',theme)}

function toast(message,error=false){const el=$('toast');el.textContent=message;el.classList.toggle('error',error);el.classList.remove('hidden');clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.classList.add('hidden'),5500)}
function updateGoogleSessionUI(){
  if(!$('google-session'))return;
  const connected=!!state.token;
  const canChangeBook=connected&&state.profile==='seller';
  const settings=$('settings-button');
  settings.textContent=canChangeBook?'Cambiar cartilla':connected?'Cambiar de cuenta':'Cambiar archivo';
  settings.classList.toggle('change-book',canChangeBook);
  $('drive-intro').classList.toggle('hidden',connected);
  $('direct-open').disabled=!$('drive-sheet-select').value;
  $('google-session').classList.toggle('hidden',!connected);
  $('direct-connect').classList.toggle('hidden',connected);
  $('direct-pending').classList.toggle('hidden',!!APP_GOOGLE_CLIENT_ID||connected);
  $('google-picker').classList.toggle('hidden',!canChangeBook||!state.folderId);
}
function driveProgress(message=''){
  $('drive-progress').textContent=message;
  $('drive-progress').classList.toggle('hidden',!message);
  $('direct-connect').disabled=!!message || !APP_GOOGLE_CLIENT_ID;
  $('pending-local').disabled=!!message;
}
function showView(view){
  if(!state.mode&&!['source','setup','local','share','coverage'].includes(view))view='source';
  if(view!=='share'&&!$('share-view').classList.contains('hidden'))document.dispatchEvent(new Event('share:close'));
  const entering=['source','setup','local'].includes(view)||(['share','coverage'].includes(view)&&!state.mode);
  document.body.classList.toggle('choosing-source',entering);
  document.querySelectorAll('[data-entry-back]').forEach(button=>button.textContent=state.mode?'← Volver al inicio':'← Elegir dónde guardar');
  const moveFocus=document.activeElement?.closest('.view,#nav-more-menu');
  document.querySelectorAll('.view').forEach(el=>el.classList.add('hidden'));
  $(`${view}-view`).classList.remove('hidden');
  document.querySelector('.content').scrollTop=0;
  const moreMenu=$('nav-more-menu'),moreToggle=$('nav-more-toggle');
  moreMenu.classList.add('hidden');moreToggle.setAttribute('aria-expanded','false');moreToggle.classList.toggle('active',['add','quote','share','coverage','create','sellers'].includes(view));
  const currentNav=['source','setup','local'].includes(view)?'home':view;
  document.querySelectorAll('.nav-item').forEach(item=>{
    const active=item.dataset.view===currentNav;
    item.classList.toggle('active',active);
    if(active)item.setAttribute('aria-current','page');
    else item.removeAttribute('aria-current');
  });
  $('breadcrumb-section').textContent='Espacio de trabajo';
  $('breadcrumb-separator').classList.remove('hidden');
  $('breadcrumb-current').classList.remove('hidden');
  $('breadcrumb-current').textContent=({source:'Archivo',setup:'Google Drive',local:'Excel local',home:'Inicio',add:'Cargar venta',search:'Buscar ventas',calculator:'Calculadora',quote:'Cotización',share:'Compartir rápido',coverage:'Buscador de cobertura',create:'Prepagas',sellers:'Vendedores'})[view];
  $('settings-button').classList.toggle('hidden',entering);
  if(moveFocus){
    const heading=$(`${view}-title`);
    heading.tabIndex=-1;
    heading.focus({preventScroll:true});
  }
  updateGoogleSessionUI();
  if(view==='search')renderResults();
  if(view==='quote')document.dispatchEvent(new Event('omint:open'));
  if(view==='create'){
    const seller=$('prepaga-seller');
    seller.classList.toggle('hidden',!isLeaderBook());
    seller.textContent=teamSellers.find(item=>item.id===state.sheetId)?.name||'';
    renderPrepagas();
  }
  if(view==='calculator')renderCalculator();
  if(view==='sellers')renderSellers();
  if(view==='add'){
    const seller=$('sale-seller');
    $('sale-seller-row').classList.toggle('hidden',!isLeaderBook());
    seller.textContent=isLeaderBook()?teamSellers.find(item=>item.id===state.sheetId)?.name||'':'';
    updateSuggestedAlta();
  }
}
function sourceStatus(title=''){
  updateProfileControls();
  const connected=!!state.mode,google=state.mode==='google';
  const team=isLeaderBook();
  if(team)title='Equipo de ventas';
  document.querySelector('.status-dot').classList.toggle('connected',connected);
  $('sidebar-status').textContent=connected?(google?'Google Drive':'Excel local'):'Sin archivo';
  $('sidebar-sub').textContent=connected?title:'Elegí Google Drive o Excel local';
  $('sync-indicator').textContent=connected?(google?'En Google Drive':'Archivo local'):'Sin archivo';
  $('sync-indicator').classList.toggle('connected',connected);
  $('stat-connection').textContent=connected?(google?'En Google Drive':'Excel local'):'Sin archivo';
  $('stat-updated').textContent=connected?title:'Elegí una opción para empezar';
  $('source-summary-title').textContent=team?'Planillas del equipo':google?'Tu planilla de Google':'Tu Excel local';
  $('connected-description').textContent=team?`${teamSellers.filter(seller=>seller.book).length} de ${teamSellers.length} planillas cargadas.`:google?`Los datos se guardan en “${title}” de la cuenta conectada.`:`Trabajás con “${title}”. Al cambiar datos se descarga una copia actualizada.`;
  $('open-sheet').classList.toggle('hidden',!google||team);$('download-excel').classList.toggle('hidden',state.mode!=='local');
  $('sheet-style-card').classList.toggle('hidden',!google||team);
  updateLocalRevision();
  $('data-source-label').textContent=team?'Datos del equipo':google?'Datos de Google Sheets':'Datos del Excel abierto';
  if(google&&!team)$('open-sheet').href=`https://docs.google.com/spreadsheets/d/${state.sheetId}/edit`;
}
function sheetIdFromLink(value){const match=value.trim().match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/);if(!match)throw Error('Pegá un enlace válido de Google Sheets.');return match[1]}
function tokenFromGoogle(clientId){return new Promise((resolve,reject)=>{
  if(!window.google?.accounts?.oauth2)return reject(Error('Google todavía no cargó. Esperá un momento e intentá de nuevo.'));
  const client=google.accounts.oauth2.initTokenClient({client_id:clientId,scope:SCOPES,callback:r=>r.error?reject(Error(r.error_description||r.error)):resolve(r),error_callback:e=>reject(Error(e.message||'No se completó el inicio de sesión.'))});
  client.requestAccessToken({prompt:'select_account'});
})}
async function googleFetch(url,options={}){
  const response=await fetch(url,{...options,signal:options.signal||startupAbort?.signal,headers:{Authorization:`Bearer ${state.token}`,'Content-Type':'application/json',...(options.headers||{})}});
  let body;try{body=await response.json()}catch{body={}}
  if(!response.ok){if(response.status===401){localStorage.removeItem('ventas-google-session');state.token=null;state.canLead=false;state.profile='seller';state.mode=null;sourceStatus();showView('setup')}throw Error(body.error?.message||`Google respondió con error ${response.status}.`)}
  return body;
}
async function applyGoogleIdentity(profile){
  if(!profile?.sub)throw Error('No se pudo identificar la cuenta elegida.');
  state.userId=profile.sub;state.canLead=false;
  if(profile.email_verified===true&&typeof profile.email==='string'&&globalThis.crypto?.subtle){
    const bytes=new TextEncoder().encode(profile.email.trim().toLowerCase());
    const hash=await globalThis.crypto.subtle.digest('SHA-256',bytes);
    const hex=Array.from(new Uint8Array(hash),byte=>byte.toString(16).padStart(2,'0')).join('');
    state.canLead=LEADER_EMAIL_DIGESTS.has(hex);
  }
  state.profile=state.canLead&&localStorage.getItem('ventas-profile')==='leader'?'leader':'seller';
  if(!state.canLead)localStorage.setItem('ventas-profile','seller');
  updateProfileControls();
}
function sheetsApi(path,options={},bookId=state.sheetId){return googleFetch(`https://sheets.googleapis.com/v4/spreadsheets/${bookId}${path}`,options)}
function quoted(title){return `'${title.replaceAll("'","''")}'`}
async function driveList(q,fields='id,name'){const files=[];let pageToken;do{const query=new URLSearchParams({q,fields:`nextPageToken,files(${fields})`,pageSize:'100'});if(pageToken)query.set('pageToken',pageToken);const data=await googleFetch(`https://www.googleapis.com/drive/v3/files?${query}`);files.push(...(data.files||[]));pageToken=data.nextPageToken}while(pageToken);return files}
async function listGoogleBooks(){
  if(state.profile==='leader'&&!state.canLead)throw Error('Esta cuenta no tiene habilitado el perfil líder.');
  const folderName=state.profile==='leader'?'ventasApp Lider':'ventasApp';
  const folders=await driveList(`name = '${folderName}' and mimeType = 'application/vnd.google-apps.folder' and 'root' in parents and trashed = false`,'id,name,appProperties');
  let folder=folders[0];if(!folder)folder=await googleFetch('https://www.googleapis.com/drive/v3/files?fields=id,name',{method:'POST',body:JSON.stringify({name:folderName,mimeType:'application/vnd.google-apps.folder'})});state.folderId=folder.id;
  state.lastDriveBook=folder.appProperties?.['lastBook_'+state.userId]||'';
  const files=await driveList(`'${folder.id}' in parents and mimeType = 'application/vnd.google-apps.spreadsheet' and trashed = false`,'id,name,modifiedTime'),select=$('drive-sheet-select');
  files.sort((a,b)=>a.name.localeCompare(b.name,'es'));
  if(state.profile==='seller'){
    select.replaceChildren(...files.map(file=>new Option(file.name,file.id)));
    $('drive-empty').classList.toggle('hidden',!!files.length);
    $('book-picker-label').classList.toggle('hidden',!files.length);
    $('direct-open').classList.toggle('hidden',!files.length);
    $('direct-create').classList.toggle('primary',!files.length);
    $('direct-create').classList.toggle('outline',!!files.length);
  }
  updateGoogleSessionUI();
  return files;
}

async function loadTeam(){
  const dialog=$('team-loading'),progress=$('team-loading-progress');
  const updateProgress=message=>{progress.textContent=message;if(startupAbort)$('startup-message').textContent=message};
  updateProgress('Estamos buscando las planillas del equipo.');
  if(!startupAbort)dialog.showModal();
  try{
    const files=await listGoogleBooks(),sellers=[];
    for(let offset=0;offset<files.length;offset+=4){
      const batch=files.slice(offset,offset+4);
      const results=await Promise.allSettled(batch.map(file=>readGoogleBook(file.id)));
      if(!state.token||startupAbort?.signal.aborted)throw Error('No se pudo completar la carga del equipo.');
      results.forEach((result,index)=>sellers.push({...batch[index],book:result.status==='fulfilled'?normalizeGoogleBook(result.value):null}));
      updateProgress(`${sellers.length} de ${files.length} planillas consultadas.`);
    }
    teamSellers=sellers;
    state.mode='google';
    activateSeller('');
    renderBookControls();
    sourceStatus();
    if(sellers.some(seller=>!seller.book))toast('Algunas planillas no se pudieron cargar. Podés reintentar desde Vendedores.',true);
  }finally{if(dialog.open)dialog.close()}
}
async function connectGoogle(event){event.preventDefault();if(state.busy)return;state.busy=true;driveProgress('Esperando la cuenta de Google…');try{
  if(!APP_GOOGLE_CLIENT_ID)throw Error('El inicio directo todavía no está configurado.');
  const grant=await tokenFromGoogle(APP_GOOGLE_CLIENT_ID);state.token=grant.access_token;driveProgress('Buscando tus planillas…');
  state.canLead=false;await applyGoogleIdentity(await googleFetch('https://openidconnect.googleapis.com/v1/userinfo'));updateGoogleSessionUI();
  const lifetime=Number(grant.expires_in);if(Number.isFinite(lifetime)&&lifetime>0)localStorage.setItem('ventas-google-session',JSON.stringify({token:state.token,userId:state.userId,expiresAt:Date.now()+lifetime*1000-60000}));
  await enterGoogleWorkspace();
}catch(error){state.token=null;state.canLead=false;state.profile='seller';state.mode=null;localStorage.removeItem('ventas-google-session');sourceStatus();showView('setup');toast(error.message,true)}finally{state.busy=false;driveProgress()}}

async function enterGoogleWorkspace(){
  if(state.profile==='leader'){
    await loadTeam();
    showView('home');
    return;
  }
  showCartillaLoading();
  try{await openLastSellerBook(await listGoogleBooks())}
  finally{window.startupComplete()}
}
function showCartillaLoading(){
  $('startup-title').textContent='Cargando cartilla';
  $('startup-message').textContent='Estamos buscando tu planilla en Google Drive.';
  document.documentElement.classList.add('restoring-session');
  document.querySelector('.shell').inert=true;
}
async function openLastSellerBook(files){
  if(!files.length){showView('setup');return}
  const localId=localStorage.getItem('ventas-last-seller-'+state.userId)||localStorage.getItem('ventas-last-'+state.userId);
  const book=files.find(file=>file.id===state.lastDriveBook)||files.find(file=>file.id===localId)||
    files.reduce((latest,file)=>Date.parse(file.modifiedTime)>Date.parse(latest.modifiedTime)?file:latest);
  $('startup-message').textContent=`Abriendo «${book.name}»…`;
  try{await chooseGoogleBook(book.id)}catch(error){
    if(!state.token)throw error;
    toast(`No pudimos abrir «${book.name}». Podés reintentar o elegir otra cartilla.`,true);
  }
}
async function restoreGoogleSession(){
  let saved;try{saved=JSON.parse(localStorage.getItem('ventas-google-session')||'null')}catch{localStorage.removeItem('ventas-google-session');return}
  if(!saved||typeof saved.token!=='string'||typeof saved.userId!=='string'||!Number.isFinite(saved.expiresAt)||saved.expiresAt<=Date.now()){localStorage.removeItem('ventas-google-session');return}
  state.token=saved.token;state.userId=saved.userId;state.canLead=false;
  try{const profile=await googleFetch('https://openidconnect.googleapis.com/v1/userinfo');if(profile.sub!==saved.userId)throw Error('La cuenta conectada cambió.');await applyGoogleIdentity(profile);await enterGoogleWorkspace()}
  catch(error){state.token=null;state.canLead=false;state.profile='seller';state.mode=null;localStorage.removeItem('ventas-google-session');sourceStatus();showView('setup');toast('No se pudo recuperar la sesión. Conectá Google nuevamente.',true)}
}
async function finishStartup(){startupAbort=new AbortController();const timer=setTimeout(()=>startupAbort?.abort(),28000);try{await restoreGoogleSession()}catch(error){state.token=null;state.mode=null;sourceStatus();showView('setup');toast('No se pudo recuperar la sesión. Conectá Google nuevamente.',true)}finally{clearTimeout(timer);startupAbort=null;window.startupComplete()}}
function saveClientConfig(event){
  event.preventDefault();
  const clientId=$('admin-client-id').value.trim();
  if(!/^[\w-]+\.apps\.googleusercontent\.com$/.test(clientId))return toast('Pegá un ID de cliente válido, terminado en .apps.googleusercontent.com.',true);
  state.clientId=clientId;localStorage.setItem('prepagas-oauth-client',clientId);
  history.replaceState(null,'',`${location.pathname}${location.search}#client=${encodeURIComponent(clientId)}`);
  $('google-setup-warning').classList.add('hidden');$('admin-setup').open=false;
  toast('Configuración guardada. Ahora podés conectar Google. Compartí este enlace para que otros no deban configurarlo.');
}
async function chooseGoogleBook(id){
  if(!id)throw Error('Elegí una planilla.');
  $('drive-sheet-select').value=id;
  state.sheetId=id;state.mode='google';
  try{
    await refresh();
    if(!state.token)throw Error('Conectá Google nuevamente.');
  }catch(error){state.sheetId='';state.mode=null;sourceStatus();showView('setup');throw error}
  localStorage.setItem('ventas-last-seller-'+state.userId,id);
  if(state.lastDriveBook!==id){
    try{
      await googleFetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(state.folderId)}?fields=id`,{
        method:'PATCH',body:JSON.stringify({appProperties:{['lastBook_'+state.userId]:id}})
      });
      state.lastDriveBook=id;
    }catch(error){
      if(!state.token)throw error;
      toast('Cartilla abierta. No se pudo sincronizar tu elección con Drive.',true);
    }
  }
  showView('home');
}
async function createGoogleBook(event){event.preventDefault();if(state.busy||!state.token)return;state.busy=true;try{
  const leader=isLeaderBook(),input=$(leader?'new-seller-name':'new-book-name'),title=input.value.trim();
  if(!title)throw Error(leader?'Ingresá el nombre del vendedor.':'Ingresá el nombre de la planilla.');
  if(leader&&(await listGoogleBooks()).some(seller=>seller.name.toLocaleLowerCase()===title.toLocaleLowerCase()))throw Error('Ya existe un vendedor con ese nombre.');
  const result=await googleFetch('https://www.googleapis.com/drive/v3/files?fields=id',{method:'POST',body:JSON.stringify({name:title,mimeType:'application/vnd.google-apps.spreadsheet',parents:[state.folderId]})});
  const meta=await sheetsApi('?fields=sheets(properties(sheetId))',{},result.id);const sheetId=meta.sheets?.[0]?.properties?.sheetId;if(sheetId===undefined)throw Error('No se pudo preparar la hoja creada.');
  await sheetsApi(':batchUpdate',{method:'POST',body:JSON.stringify({requests:[{updateSheetProperties:{properties:{sheetId,title:'Mi prepaga',gridProperties:{frozenRowCount:1}},fields:'title,gridProperties.frozenRowCount'}},{updateCells:{start:{sheetId,rowIndex:0,columnIndex:0},rows:[{values:physicalValues(HEADERS,true).map(value=>cell(value))}],fields:'userEnteredValue'}}]})},result.id);
  if(leader){
    input.value='';
    teamSellers=[...teamSellers,{id:result.id,name:title,book:null}].sort((a,b)=>a.name.localeCompare(b.name,'es'));
    renderSellers();
    const seller=teamSellers.find(item=>item.id===result.id);
    seller.book=normalizeGoogleBook(await readGoogleBook(result.id));
    renderBookControls();
    sourceStatus();
    renderSellers();
  }else{
    await listGoogleBooks();
    $('drive-sheet-select').value=result.id;
    await chooseGoogleBook(result.id);
  }
  toast(leader?'Vendedor creado.':'Planilla creada en ventasApp.');
}catch(error){toast(error.message,true)}finally{state.busy=false}}

function isLeaderBook(){return state.profile==='leader'&&state.mode==='google'}

async function selectSaleSeller(title='¿Para qué vendedor es la venta?'){
  if(state.busy)return false;
  if(!isLeaderBook())return true;
  const sellers=teamSellers.filter(seller=>seller.book);
  if(!sellers.length){
    showView('sellers');
    toast(teamSellers.length?'Actualizá el listado para volver a cargar las planillas.':'Creá un vendedor para empezar.',true);
    return false;
  }
  const dialog=$('sale-seller-dialog'),select=$('sale-seller-select');
  $('sale-seller-title').textContent=title;
  select.replaceChildren(new Option('Elegí un vendedor',''),...sellers.map(seller=>new Option(seller.name,seller.id)));
  state.busy=true;
  try{
    dialog.returnValue='';
    const closed=new Promise(resolve=>dialog.addEventListener('close',resolve,{once:true}));
    dialog.showModal();
    await closed;
    if(dialog.returnValue!=='continue'||!select.value)return false;
    if(select.value!==state.sheetId){
      if(!activateSeller(select.value))return false;
      $('sale-sheet').value='';
    }
    return true;
  }catch(error){
    toast(error.message,true);
    return false;
  }finally{state.busy=false}
}

async function openNewSale(){
  if(!state.mode&&state.profile==='leader'&&state.token){
    if(!state.busy)showView('setup');
    return;
  }
  if(!(await selectSaleSeller()))return;
  if(isLeaderBook()&&editingSale)resetSaleForm();
  showView('add');
}
function localRows(sheet){
  if(!sheet?.['!ref'])return[];
  const end=XLSX.utils.decode_range(sheet['!ref']).e.r,rows=[];
  for(let r=0;r<=end;r++){const values=[];for(let c=0;c<=PAID_COLUMN;c++){const item=sheet[XLSX.utils.encode_cell({r,c})];values.push(item?.f?`=${item.f}`:(item?.v??''))}rows.push(values)}
  return rows;
}
function rebuildLocal(){state.sheets=state.book.SheetNames.map((title,i)=>({title,sheetId:i,ordered:orderedHeaders(localRows(state.book.Sheets[title])[0])}));state.rows=new Map(state.sheets.map(sheet=>[sheet.title,localRows(state.book.Sheets[sheet.title]).map(row=>logicalValues(row,sheet.ordered))]));buildSales();sourceStatus(state.fileName)}
function updateLocalRevision(){
  const note=$('local-revision');
  note.classList.toggle('hidden',state.mode!=='local');
  if(state.mode!=='local')return;
  const stamp=state.book?.Custprops?.PulsoUltimaDescarga;
  const date=stamp && new Date(stamp);
  const when=date && Number.isFinite(date.getTime()) ? 'Última descarga: '+date.toLocaleString('es-AR') : 'Esta copia no indica su última descarga';
  note.textContent=when+' · '+state.sales.length+(state.sales.length===1?' venta':' ventas')+' en este archivo.';
}
async function downloadLocal(){
  const book=state.book,fileName=state.fileName;
  if(!book)return;
  if(!window.JSZip || !window.PulsoExcel)throw Error('No se pudo cargar el generador de Excel. Actualizá la página.');
  const stamp=new Date().toISOString();
  const exportBook={...book,Custprops:{...book.Custprops,PulsoUltimaDescarga:stamp}};
  const bytes=await window.PulsoExcel.buildStyledExcel(exportBook,XLSX,window.JSZip);
  const url=URL.createObjectURL(new Blob([bytes],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));
  const link=document.createElement('a');link.href=url;link.download=fileName;
  document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
  if(book===state.book && !(book.Custprops?.PulsoUltimaDescarga>stamp)){
    book.Custprops=exportBook.Custprops;updateLocalRevision();
  }
}
async function openLocal(){if(state.busy)return;const file=$('local-file').files?.[0];if(!file)return toast('Elegí un archivo .xlsx.',true);if(!/\.xlsx$/i.test(file.name))return toast('Usá un archivo .xlsx.',true);state.busy=true;try{
  if(!window.XLSX)throw Error('No se pudo cargar la biblioteca de Excel.');
  const book=XLSX.read(await file.arrayBuffer(),{type:'array',cellFormula:true,cellStyles:true});
  if(!book.SheetNames.length)throw Error('El Excel no tiene hojas.');
  state.book=book;state.fileName=file.name;state.mode='local';state.token=null;state.sheetId='';rebuildLocal();showView('home');toast('Excel abierto.');
}catch(error){toast(error.message,true)}finally{state.busy=false}}
async function createLocal(){if(state.busy)return;state.busy=true;try{
  if(!window.XLSX)throw Error('No se pudo cargar la biblioteca de Excel.');
  const name=($('local-book-name').value.trim()||'Ventas de prepagas').replace(/[\\/:*?"<>|]/g,'-');
  const book=XLSX.utils.book_new();XLSX.utils.book_append_sheet(book,XLSX.utils.aoa_to_sheet([physicalValues(HEADERS,true)]),'Mi prepaga');
  state.book=book;state.fileName=`${name}.xlsx`;state.mode='local';state.token=null;state.sheetId='';rebuildLocal();await downloadLocal();showView('home');toast('Excel creado y descargado.');
}catch(error){toast(error.message,true)}finally{state.busy=false}}
function collectSales(sheets,rows){
  return sheets.flatMap(sheet=>(rows.get(sheet.title)||[]).slice(1).flatMap((values,index)=>values[1]?[{sheet:sheet.title,row:index+2,values,ordered:sheet.ordered,date:displayDate(values[0])}]:[]));
}
function buildSales(sales=collectSales(state.sheets,state.rows)){
  state.sales=sales;
  if(isLeaderBook()){
    const seller=teamSellers.find(item=>item.id===state.sheetId);
    if(seller)seller.book={sheets:state.sheets,rows:state.rows,sales:state.sales};
  }
  renderBookControls();
}
function activateSeller(id){
  const book=teamSellers.find(seller=>seller.id===id)?.book;
  state.sheetId=book?id:'';
  state.sheets=book?.sheets||[];
  state.rows=book?.rows||new Map();
  state.sales=book?.sales||[];
  updateSaleSheets();
  return !!book;
}
function updateSaleSheets(){
  const sale=$('sale-sheet'),previous=sale.value;sale.replaceChildren(new Option('Elegí una prepaga',''),...state.sheets.map(sheet=>new Option(sheet.title,sheet.title)));if(state.sheets.some(sheet=>sheet.title===previous))sale.value=previous;
}
function renderBookControls(){
  const books=isLeaderBook()?teamSellers.flatMap(seller=>seller.book?[seller.book]:[]):[state];
  const pending=books.flatMap(book=>book.sales.filter(row=>!salePaid(row)));
  const gains=pending.map(saleGain),missing=gains.filter(gain=>gain===null).length;
  $('pending-amount').textContent=displayMoney(gains.reduce((total,gain)=>total+(gain??0),0));
  $('pending-count').textContent=pending.length+(pending.length===1?' venta pendiente':' ventas pendientes')+(missing?' · '+missing+' sin importe calculable':'')+' →';
  $('stat-sales').textContent=books.reduce((sum,book)=>sum+book.sales.length,0).toLocaleString('es-AR');
  $('stat-sheets').textContent=books.reduce((sum,book)=>sum+book.sheets.length,0).toLocaleString('es-AR');
  updateSaleSheets();
  renderResults();
  renderPrepagas();
  renderCalculator();
}
function styleStatus(message,error=false){$('sheet-style-message').textContent=message;$('sheet-style-message').classList.toggle('style-error',error)}
async function readGoogleBook(id){
  const meta=await sheetsApi('?fields=properties(title),sheets(properties(sheetId,title,gridProperties(rowCount,columnCount)),bandedRanges,conditionalFormats,basicFilter)',{},id);
  const sheets=(meta.sheets||[]).map(item=>({...item.properties,bandedRanges:item.bandedRanges,conditionalFormats:item.conditionalFormats,basicFilter:item.basicFilter}));
  const rows=new Map();
  if(sheets.length){
    const query=new URLSearchParams();
    for(const sheet of sheets)query.append('ranges',`${quoted(sheet.title)}!A1:O`);
    query.set('valueRenderOption','FORMULA');
    const data=await sheetsApi(`/values:batchGet?${query}`,{},id);
    sheets.forEach((sheet,index)=>rows.set(sheet.title,data.valueRanges?.[index]?.values||[]));
  }
  return {title:meta.properties?.title||'Google Sheets',sheets,rows};
}
function normalizeGoogleBook(book){
  const {sheets,rows}=book;
  for(const sheet of sheets){
    const values=rows.get(sheet.title)||[];
    sheet.ordered=orderedHeaders(values[0]);
    rows.set(sheet.title,values.map(row=>logicalValues(row,sheet.ordered)));
  }
  return {...book,sales:collectSales(sheets,rows)};
}
async function refresh(options={}){
  if(state.mode==='local'){rebuildLocal();return true}if(state.mode!=='google'||!state.token){showView('source');return false}
  const book=await readGoogleBook(state.sheetId);
  state.sheets=book.sheets;state.rows=book.rows;
  const toMove=state.sheets.filter(sheet=>{const rows=state.rows.get(sheet.title)||[],head=rows[0]||[];return legacyHeaders(head)||(columnName(head[6])==='GANANCIA'&&columnName(head[7])==='GANANCIA REAL'&&rows.every(row=>[8,9,10,11,12].every(index=>row[index]===undefined||row[index]==='')))});if(toMove.length&&!options.skipOrderMigration){try{const requests=toMove.flatMap(sheet=>{const head=state.rows.get(sheet.title)?.[0]||[],move={moveDimension:{source:{sheetId:sheet.sheetId,dimension:'COLUMNS',startIndex:10,endIndex:11},destinationIndex:6}};return head[10]?[move]:[move,{updateCells:{start:{sheetId:sheet.sheetId,rowIndex:0,columnIndex:6},rows:[{values:[cell('Total bonificaciones')]}],fields:'userEnteredValue'}}]});await sheetsApi(':batchUpdate',{method:'POST',body:JSON.stringify({requests})});return await refresh({...options,skipOrderMigration:true,forceAll:true})}catch(error){state.mode=null;sourceStatus();showView('setup');throw Error(`No se pudo verificar el nuevo orden. Volvé a abrir la planilla. ${error.message}`)}}
  buildSales(normalizeGoogleBook(book).sales);sourceStatus(book.title);if(state.profile==='leader')try{await ensureMonthlyTables()}catch(error){toast('Ventas cargadas, pero no se pudieron actualizar las tablas mensuales: '+error.message,true)}try{return await formatGoogleSheets(options)}catch(error){styleStatus(`No se pudo aplicar el diseño: ${error.message}`,true);return false}
}
async function formatGoogleSheets({forceAll=false,forceSheetId=null}={}){const pending=state.sheets.filter(sheet=>forceAll||sheet.sheetId===forceSheetId||!formattedGoogleSheets.has(`${state.sheetId}:${sheet.sheetId}`));if(!pending.length)return true;styleStatus('Aplicando el diseño en tu planilla de Google…');const {applyGoogleSheetStyle}=await import(new URL('sheet-style.mjs?v=20261105order',APP_ASSET_BASE).href);const failures=[];for(const sheet of pending){try{const warnings=await applyGoogleSheetStyle(sheet,requests=>sheetsApi(':batchUpdate',{method:'POST',body:JSON.stringify({requests})}));if(warnings.length)failures.push(`${sheet.title}: ${warnings.join('; ')}`);else formattedGoogleSheets.add(`${state.sheetId}:${sheet.sheetId}`)}catch(error){failures.push(`${sheet.title}: ${error.message}`)}}if(failures.length){styleStatus(`No se completó el diseño. ${failures.join(' · ')}`,true);return false}styleStatus('Diseño aplicado en la planilla de Google.');return true}
function parseMoney(text,label,required=false){let raw=String(text||'').trim().replace(/[$\s]/g,'');if(!raw){if(required)throw Error(`Ingresá ${label}.`);return null}if(raw.includes(','))raw=raw.replaceAll('.','').replace(',','.');else if(/^\d{1,3}(\.\d{3})+$/.test(raw))raw=raw.replaceAll('.','');const n=Number(raw);if(!Number.isFinite(n)||n<0)throw Error(`${label} debe ser un número no negativo.`);return n}
function cell(value,type='string'){if(value===null||value===undefined||value==='')return{};return{userEnteredValue:{[type==='number'?'numberValue':type==='formula'?'formulaValue':'stringValue']:value}}}
function valueKind(value){return typeof value==='number'?'number':typeof value==='string'&&value.startsWith('=')?'formula':'string'}
function nextRow(sheet,requireLegacyEmpty=false,strict=false){const rows=state.rows.get(sheet.title)||[];for(let i=1;i<rows.length;i++){const values=rows[i]||[];if(values.slice(0,7).some(v=>v!==''&&v!==null&&v!==undefined))continue;const h=String(values[7]||'');if(/^=SUM\(/i.test(h))return{number:i+1,insert:true,summary:h};if(strict&&(h||values.slice(8,13).some(v=>v!==''&&v!==null&&v!==undefined)))continue;if(requireLegacyEmpty&&values[13]!==''&&values[13]!==undefined&&values[13]!==null)continue;return{number:i+1,insert:false}}return{number:Math.max(2,rows.length+1),insert:false}}
function putLocalCell(ws,r,c,value,kind='string'){const address=XLSX.utils.encode_cell({r,c}),old=ws[address]||{};if(value===null||value===undefined||value===''){delete ws[address];return}const next={...old,t:kind==='number'||kind==='formula'?'n':'s'};delete next.f;if(kind==='formula'){next.f=String(value).slice(1);delete next.v}else next.v=value;ws[address]=next}
function insertLocalRow(ws,oneBased){const start=oneBased-1,keys=Object.keys(ws).filter(key=>/^[A-Z]+\d+$/.test(key)).sort((a,b)=>XLSX.utils.decode_cell(b).r-XLSX.utils.decode_cell(a).r);for(const key of keys){const pos=XLSX.utils.decode_cell(key);if(pos.r<start)continue;ws[XLSX.utils.encode_cell({r:pos.r+1,c:pos.c})]=ws[key];delete ws[key]}const range=XLSX.utils.decode_range(ws['!ref']||'A1:H1');range.e.r++;ws['!ref']=XLSX.utils.encode_range(range)}
async function saveLocalRow(sheet,target,data){const ws=state.book.Sheets[sheet.title],ordered=sheet.ordered??orderedHeaders(localRows(ws)[0]);if(target.insert)insertLocalRow(ws,target.number);data.forEach((value,c)=>putLocalCell(ws,target.number-1,physicalColumn(c,ordered),value,valueKind(value)));if(target.overwrite)putLocalCell(ws,target.number-1,PAID_COLUMN,'');if(target.moveFrom){const old=target.moveFrom,source=state.book.Sheets[old.sheet];for(let c=0;c<HEADERS.length;c++)putLocalCell(source,old.row-1,physicalColumn(c,old.ordered),'');if(old.values[13]!==''&&old.values[13]!==undefined&&old.values[13]!==null){putLocalCell(source,old.row-1,13,'');putLocalCell(ws,target.number-1,13,old.values[13],valueKind(old.values[13]))}putLocalCell(source,old.row-1,PAID_COLUMN,'');putLocalCell(ws,target.number-1,PAID_COLUMN,salePaid(old)?'Sí':'');if(salePaid(old))putLocalCell(ws,0,PAID_COLUMN,'Pagado')}for(let c=8;c<HEADERS.length;c++){const physical=physicalColumn(c,ordered);if(!ws[XLSX.utils.encode_cell({r:0,c:physical})])putLocalCell(ws,0,physical,HEADERS[c])}const range=XLSX.utils.decode_range(ws['!ref']||'A1:M1');range.e.r=Math.max(range.e.r,target.number-1);range.e.c=Math.max(range.e.c,target.moveFrom?PAID_COLUMN:HEADERS.length-1);ws['!ref']=XLSX.utils.encode_range(range);if(target.insert){const formula=extendedSummary(target.summary,target.number);if(formula)putLocalCell(ws,target.number,physicalColumn(7,ordered),formula,'formula')}rebuildLocal();await downloadLocal()}
function discountValues(){return [...document.querySelectorAll('#discount-list [data-discount]')].map(input=>parseMoney(input.value,'la bonificación',true))}
function calculateGain(valor,discounts,multiplier){if(!Number.isFinite(multiplier)||multiplier<0)throw Error('Ingresá un multiplicador válido.');const total=discounts.reduce((sum,value)=>sum+value,0);if(total>valor)throw Error('Las bonificaciones no pueden superar el valor del plan.');return{total,gain:Math.round((valor-total)*multiplier)/100}}
function renderSalePromotion(){
  const target=$('sale-promotion-reference');
  if(!target||typeof QuotePromotions==='undefined')return;
  const title=$('sale-form').elements.prepaga.value.toLowerCase();
  const provider=title.includes('sancor')?'Sancor':title.includes('avalian')?'Avalian':'';
  const item=QuotePromotions.saleReference(provider);
  target.replaceChildren();target.classList[item?'remove':'add']('hidden');
  if(!item)return;
  const row=document.createElement('div');row.className='promotion-suggestion';
  const copy=document.createElement('div');const name=document.createElement('strong');name.textContent=item.label;const detail=document.createElement('span');detail.textContent=item.detail;
  const link=document.createElement('a');link.href=item.source;link.target='_blank';link.rel='noopener noreferrer';link.textContent='Ver condiciones';copy.append(name,detail,link);row.append(copy);target.append(row);
}
function updateGain(){renderSalePromotion();try{const value=parseMoney($('sale-value').value,'el valor del plan',true),discounts=discountValues(),multiplier=Number($('sale-multiplier').value);if(editingSale&&!financialChanged(editingSale,value,discounts,multiplier)){$('calculated-gain').textContent=realDisplay(editingSale,editingSale.values[7]!==''&&editingSale.values[7]!==undefined?editingSale.values[7]:editingSale.values[6]);return}$('calculated-gain').textContent=displayMoney(calculateGain(value,discounts,multiplier).gain)}catch{$('calculated-gain').textContent='—'}}
function addDiscount(value=''){const row=document.createElement('div');row.className='discount-row';const label=document.createElement('label');label.textContent='Bonificación';const input=document.createElement('input');input.type='text';input.inputMode='decimal';input.placeholder='Ej. 106.770';input.dataset.discount='';input.value=value;input.required=true;input.addEventListener('input',updateGain);label.append(input);const remove=document.createElement('button');remove.type='button';remove.className='icon-button danger';remove.setAttribute('aria-label','Quitar bonificación');remove.textContent='×';remove.addEventListener('click',()=>{row.remove();updateGain()});row.append(label,remove);$('discount-list').append(row);updateGain()}
function quoteProviderKey(value){return String(value||'').toLocaleLowerCase().replace(/\s/g,'').replace(/^doctorred$/,'doctored')}
function findQuoteProviderSheet(provider,allowPartial=false){
  const key=quoteProviderKey(provider);
  return state.sheets.find(item=>quoteProviderKey(item.title)===key)||(allowPartial?state.sheets.find(item=>item.title.toLocaleLowerCase().includes(provider.toLocaleLowerCase())):undefined);
}
function hideImportProvider(){
  const button=$('create-import-provider');
  button.classList.add('hidden');button.onclick=null;
}
function offerImportProvider(provider){
  const button=$('create-import-provider'),book=state.book,id=state.sheetId,mode=state.mode;
  button.textContent='Crear '+provider+' y continuar';
  button.classList.remove('hidden');
  button.onclick=async()=>{
    if(state.busy)return;
    if(book!==state.book || id!==state.sheetId || mode!==state.mode){hideImportProvider();return;}
    try{
      button.disabled=true;
      let sheet=findQuoteProviderSheet(provider,true);
      if(!sheet){await createPrepaga(provider);sheet=state.sheets.find(item=>item.title===provider);}
      if(!sheet)throw Error('No se encontró la prepaga. Actualizá la planilla antes de continuar.');
      $('sale-sheet').value=sheet.title;
      updateSuggestedAlta();
      $('quote-status').textContent=sheet.title+' seleccionada. Revisá los datos y guardá la venta.';
      hideImportProvider();
    }catch(error){toast(error.message,true)}finally{button.disabled=false}
  };
}
async function importQuote(){hideImportProvider();const file=$('quote-file').files?.[0];if(!file)return;const status=$('quote-status');status.textContent='Leyendo cotización… Si es un escaneo puede tardar un momento.';try{if(!window.PulsoQuote)throw Error('No se pudo cargar el lector de cotizaciones. Recargá la página.');const {readQuotePdf}=window.PulsoQuote;const book=state.book,id=state.sheetId,mode=state.mode;const quote=await readQuotePdf(file),form=$('sale-form');if($('quote-file').files?.[0]!==file || state.book!==book || state.sheetId!==id || state.mode!==mode)return;if(quote.name)form.elements.nombre.value=quote.name;if(quote.plan)form.elements.plan.value=quote.plan;if(quote.value!==null)form.elements.valor.value=String(quote.value);if(quote.capitas)form.elements.capitas.value=String(quote.capitas);const sheet=findQuoteProviderSheet(quote.provider,true);form.elements.prepaga.value=sheet?.title||'';updateSuggestedAlta();if(!sheet)offerImportProvider(quote.provider);$('discount-list').replaceChildren();quote.discounts.forEach(value=>addDiscount(String(value)));updateGain();status.textContent=`Cotización de ${quote.provider} leída: ${quote.discounts.length} bonificación${quote.discounts.length===1?'':'es'}. ${sheet?'Prepaga seleccionada.':`Elegí una prepaga existente o agregá ${quote.provider} desde este formulario.`} ${quote.ocr?"El texto se reconoció desde una imagen. ":""}Revisá los campos antes de guardar.`}catch(error){status.textContent=error.message||'No se pudo leer el PDF. Completá los campos manualmente.';toast(error.message,true)}}
function dateISO(value){if(typeof value==='number')return new Date(Date.UTC(1899,11,30)+Math.round(value)*86400000).toISOString().slice(0,10);const text=String(value||'').trim();if(/^\d{4}-\d{2}-\d{2}$/.test(text))return text;const match=text.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})$/);return match?`${match[3]}-${match[2].padStart(2,'0')}-${match[1].padStart(2,'0')}`:''}
function saleGain(row){const value=row.values[7]!==''&&row.values[7]!==undefined?row.values[7]:row.values[6];const formula=String(value||''),gainColumn=row.ordered?'H':'G';if(formula.replaceAll('$','').toUpperCase()===`=${gainColumn}${row.row}*2`&&Number.isFinite(Number(row.values[6])))return Number(row.values[6])*2;const number=Number(value);return value!==''&&value!==undefined&&Number.isFinite(number)?number:null}
function salePaid(row){return /^(sí|si|pagado|true|1)$/i.test(String(row.values[PAID_COLUMN]||'').trim())}
function existingAmount(value){if(value===''||value===undefined||value===null||String(value).startsWith('='))return null;try{return parseMoney(String(value),'el importe',true)}catch{return null}}
function saleDiscounts(row){try{const parsed=JSON.parse(String(row.values[9]||'[]'));if(Array.isArray(parsed)&&parsed.length&&parsed.every(value=>Number.isFinite(Number(value))&&Number(value)>=0))return parsed.map(Number)}catch{}const total=existingAmount(row.values[10]);return total!==null&&total>0?[total]:[]}
function financialChanged(row,value,discounts,multiplier){const oldValue=existingAmount(row.values[5]),oldMultiplier=row.values[11]===''||row.values[11]===undefined||row.values[11]===null?200:Number(row.values[11]),oldDiscounts=saleDiscounts(row);return oldValue===null||oldValue!==value||oldMultiplier!==multiplier||oldDiscounts.length!==discounts.length||oldDiscounts.some((item,index)=>item!==discounts[index])}
function sameSaleValues(a,b){return Array.from({length:15},(_,index)=>JSON.stringify(a[index]??'')===JSON.stringify(b[index]??'')).every(Boolean)}
async function verifyLeaderSale(row){
  if(isLeaderBook()&&!sameSaleValues(await readGoogleSaleRow(row,row.row),row.values))throw Error('La venta cambió en Google. Actualizá los datos antes de continuar.');
}
async function readGoogleSaleRow(sheet,row){const range=`${quoted(sheet.sheet)}!A${row}:O${row}`,fresh=await sheetsApi(`/values/${encodeURIComponent(range)}?valueRenderOption=FORMULA`);return logicalValues(fresh.values?.[0]||[],sheet.ordered)}
function resetSaleForm(){$('save-another').classList.remove('hidden');hideImportProvider();const form=$('sale-form');editingSale=null;form.reset();selectedAltaDate=null;$('discount-list').replaceChildren();$('quote-status').textContent='El PDF se lee en este navegador. Revisá los datos antes de guardar.';updateSuggestedAlta();form.elements.capitas.value='1';form.elements.multiplicador.value='200';$('add-title').textContent='Cargar una venta.';$('add-lead').textContent='Completá los datos o subí una cotización de Sancor, Avalian, Omint, Premedic o DoctoRed para rellenar los campos disponibles.';$('save-sale').textContent='Guardar venta →';$('cancel-edit').classList.add('hidden');updateGain()}
function editSale(row){if(state.busy)return;$('save-another').classList.add('hidden');hideImportProvider();const form=$('sale-form');form.reset();editingSale={...row,values:[...row.values],sourceMode:state.mode,sourceBook:state.book,sourceId:state.sheetId};selectedAltaDate=null;form.elements.prepaga.value=row.sheet;form.elements.nombre.value=row.values[1]||'';form.elements.dni.value=row.values[8]||'';form.elements.telefono.value=row.values[12]||'';form.elements.capitas.value=row.values[2]||1;form.elements.ingreso.value=row.values[3]||'';form.elements.plan.value=row.values[4]||'';const value=existingAmount(row.values[5]);form.elements.valor.value=value===null?'':String(value);form.elements.multiplicador.value=row.values[11]!==''&&row.values[11]!==undefined&&row.values[11]!==null?row.values[11]:200;$('discount-list').replaceChildren();saleDiscounts(row).forEach(value=>addDiscount(String(value)));$('quote-status').textContent='Podés cargar otra cotización o modificar los datos manualmente.';$('add-title').textContent='Editar venta.';$('add-lead').textContent='Modificá los datos de esta venta y guardá los cambios.';$('save-sale').textContent='Guardar cambios';$('cancel-edit').classList.remove('hidden');updateGain();showView('add')}
async function setSalePaid(row,paid){if(state.busy)return;try{state.busy=true;let styleOk=true;await verifyLeaderSale(row);const sheet=state.sheets.find(item=>item.title===row.sheet);if(!sheet)throw Error('La prepaga ya no existe. Actualizá los datos.');if(state.mode==='local'){const ws=state.book.Sheets[sheet.title];putLocalCell(ws,0,PAID_COLUMN,'Pagado');putLocalCell(ws,row.row-1,PAID_COLUMN,paid?'Sí':'');const range=XLSX.utils.decode_range(ws['!ref']||'A1:O1');range.e.r=Math.max(range.e.r,row.row-1);range.e.c=Math.max(range.e.c,PAID_COLUMN);ws['!ref']=XLSX.utils.encode_range(range);rebuildLocal();await downloadLocal()}else{await sheetsApi(':batchUpdate',{method:'POST',body:JSON.stringify({requests:[{updateCells:{start:{sheetId:sheet.sheetId,rowIndex:0,columnIndex:PAID_COLUMN},rows:[{values:[cell('Pagado')]}],fields:'userEnteredValue'}},{updateCells:{start:{sheetId:sheet.sheetId,rowIndex:row.row-1,columnIndex:PAID_COLUMN},rows:[{values:[cell(paid?'Sí':'')]}],fields:'userEnteredValue'}}]})});styleOk=await refresh({forceSheetId:sheet.sheetId})}toast(styleOk?(paid?'Venta marcada como pagada.':'Venta marcada como pendiente.'):'Estado guardado; revisá el diseño en Inicio.',!styleOk)}catch(error){toast(error.message,true)}finally{state.busy=false;renderResults()}}
function confirmSaleDeletion(row){return new Promise(resolve=>{const dialog=$('delete-sale-dialog'),input=$('delete-sale-confirmation'),button=$('confirm-delete-sale');$('delete-sale-message').textContent=`¿Estás seguro que querés eliminar la venta de ${row.values[1]||'este cliente'} en ${row.sheet}? Esta acción no se puede deshacer.`;input.value='';button.disabled=true;const finish=confirmed=>{dialog.close();resolve(confirmed)};input.oninput=()=>{button.disabled=input.value!=='Eliminar'};button.onclick=()=>finish(true);$('cancel-delete-sale').onclick=()=>finish(false);dialog.oncancel=event=>{event.preventDefault();finish(false)};dialog.showModal();input.focus()})}
async function deleteSale(row){if(state.busy||!(await confirmSaleDeletion(row)))return;try{state.busy=true;await verifyLeaderSale(row);const sheet=state.sheets.find(item=>item.title===row.sheet);if(!sheet)throw Error('La prepaga ya no existe. Actualizá los datos.');if(state.mode==='local'){const ws=state.book.Sheets[sheet.title],start=row.row-1,entries=Object.keys(ws).filter(key=>/^[A-Z]+\d+$/.test(key)).map(key=>[XLSX.utils.decode_cell(key),ws[key]]);for(const [pos] of entries)delete ws[XLSX.utils.encode_cell(pos)];for(const [pos,value] of entries)if(pos.r<start)ws[XLSX.utils.encode_cell(pos)]=value;else if(pos.r>start)ws[XLSX.utils.encode_cell({r:pos.r-1,c:pos.c})]=value;if(ws['!ref']){const range=XLSX.utils.decode_range(ws['!ref']);range.e.r=Math.max(0,range.e.r-1);ws['!ref']=XLSX.utils.encode_range(range)}rebuildLocal();await downloadLocal()}else{await sheetsApi(':batchUpdate',{method:'POST',body:JSON.stringify({requests:[{deleteDimension:{range:{sheetId:sheet.sheetId,dimension:'ROWS',startIndex:row.row-1,endIndex:row.row}}}]})});await refresh({forceSheetId:sheet.sheetId})}toast(state.mode==='local'?'Venta eliminada; se descargó el Excel actualizado.':'Venta eliminada.')}catch(error){toast(error.message,true)}finally{state.busy=false;renderResults()}}
function duplicateSales(dni,name){const key=name.trim().toLocaleLowerCase();return state.sales.filter(row=>String(row.values[8]||'').replace(/\D/g,'')===dni||(!row.values[8]&&String(row.values[1]||'').trim().toLocaleLowerCase()===key)).sort((a,b)=>dateISO(b.values[0]).localeCompare(dateISO(a.values[0])))}
function chooseDuplicate(matches){return new Promise(resolve=>{const dialog=$('duplicate-dialog'),select=$('duplicate-record');select.replaceChildren(...matches.map((row,i)=>new Option(`${row.date} · ${row.sheet} · ${row.values[4]||'Sin plan'}`,String(i))));$('duplicate-select-label').classList.toggle('hidden',matches.length===1);$('duplicate-message').textContent=matches.length===1?`Hay una carga de este cliente del ${matches[0].date} en ${matches[0].sheet}. ¿Qué querés hacer?`:`Hay ${matches.length} cargas de este cliente. Elegí la que querés sobrescribir o agregá una nueva cotización.`;let done=false;const finish=choice=>{if(done)return;done=true;dialog.close();resolve(choice==='overwrite'?{action:choice,row:matches[Number(select.value)]}:{action:choice})};$('duplicate-new').onclick=()=>finish('new');$('duplicate-overwrite').onclick=()=>finish('overwrite');$('duplicate-cancel').onclick=()=>finish('cancel');dialog.oncancel=event=>{event.preventDefault();finish('cancel')};dialog.showModal()})}
async function saveSale(event){event.preventDefault();if(state.busy)return;const form=event.currentTarget,v=Object.fromEntries(new FormData(form).entries());state.busy=true;$('save-sale').disabled=true;try{
  const edit=editingSale;
  const another=!edit && event.submitter===$('save-another');
  $('save-another').disabled=true;
  if(isLeaderBook()&&!edit){
    const book=normalizeGoogleBook(await readGoogleBook(state.sheetId));
    state.sheets=book.sheets;state.rows=book.rows;
    buildSales(book.sales);
  }
  if(edit&&(state.mode!==edit.sourceMode||(state.mode==='local'?state.book!==edit.sourceBook:state.sheetId!==edit.sourceId)))throw Error('El archivo cambió. Volvé a buscar la venta antes de editarla.');
  if(edit){const current=state.sales.find(row=>row.sheet===edit.sheet&&row.row===edit.row);if(!current||!sameSaleValues(current.values,edit.values))throw Error('La venta cambió. Actualizá la búsqueda y volvé a editarla.');if(state.mode==='google'&&!sameSaleValues(await readGoogleSaleRow(edit,edit.row),edit.values))throw Error('La venta cambió en Google. Actualizá la búsqueda y volvé a editarla.')}
  const sheet=state.sheets.find(item=>item.title===v.prepaga);if(!sheet)throw Error('Elegí una prepaga.');const capitas=Number(v.capitas);if(!Number.isInteger(capitas)||capitas<1)throw Error('Cápitas debe ser un entero positivo.');
  const dni=String(v.dni||'').replace(/[.\s-]/g,'');if(!/^\d{7,9}$/.test(dni))throw Error('Ingresá un DNI de 7 a 9 dígitos.');
  const valor=parseMoney(v.valor,'el valor del plan',true),discounts=discountValues(),multiplier=Number(v.multiplicador);if(v.multiplicador===''||!v.fecha||!v.nombre.trim()||!v.ingreso.trim()||!v.plan.trim())throw Error('Completá los datos obligatorios.');
  const phone=String(v.telefono||'').trim();if(phone&&(!/^[+\d\s()\-]+$/.test(phone)||phone.replace(/\D/g,'').length<6))throw Error('Ingresá un teléfono válido o dejalo vacío.');
  const changed=!edit||financialChanged(edit,valor,discounts,multiplier),computed=changed?calculateGain(valor,discounts,multiplier):null,matches=edit?[]:duplicateSales(dni,v.nombre),choice=edit?{action:'edit'}:matches.length?await chooseDuplicate(matches):{action:'new'};if(choice.action==='cancel')return;
  const targetSheet=choice.action==='overwrite'?state.sheets.find(item=>item.title===choice.row.sheet):sheet,sourceSheet=edit?state.sheets.find(item=>item.title===edit.sheet):null;if(!targetSheet||(edit&&!sourceSheet))throw Error('La prepaga de la carga anterior ya no existe. Actualizá los datos.');
  const moving=!!edit&&targetSheet.title!==edit.sheet,legacy=edit?.values[13];if(moving&&typeof legacy==='string'&&legacy.startsWith('='))throw Error('Esta venta tiene una fórmula antigua en la planilla; conservá su prepaga para editarla.');
  const hasLegacy=moving&&legacy!==''&&legacy!==undefined&&legacy!==null;const target=edit&&!moving?{number:edit.row,insert:false}:choice.action==='overwrite'?{number:choice.row.row,insert:false,overwrite:true}:nextRow(targetSheet,hasLegacy,moving);if(moving)target.moveFrom=edit;
  if(moving&&state.mode==='google'){const destination=await readGoogleSaleRow({sheet:targetSheet.title,ordered:targetSheet.ordered},target.number),occupied=target.insert?String(destination[7]||'')!==String(target.summary||''):destination.slice(0,13).some(value=>value!==''&&value!==undefined&&value!==null)||(hasLegacy&&destination[13]!==''&&destination[13]!==undefined&&destination[13]!==null);if(occupied)throw Error('La prepaga de destino cambió. Actualizá la búsqueda y volvé a editar la venta.')}
  const data=[v.fecha.split('-').reverse().join('/'),v.nombre.trim(),capitas,v.ingreso.trim(),v.plan.trim(),valor,changed?null:edit.values[6],changed?computed.gain:edit.values[7],dni,changed?JSON.stringify(discounts):edit.values[9],changed?computed.total:edit.values[10],changed?multiplier:edit.values[11],phone];
  if(moving&&!changed){if(typeof data[6]==='string'&&data[6].startsWith('='))throw Error('Esta venta tiene una fórmula antigua; conservá su prepaga o actualizá los importes.');if(typeof data[7]==='string'&&data[7].startsWith('=')){const amount=saleGain(edit);if(amount===null)throw Error('No se puede trasladar esta fórmula antigua. Actualizá los importes antes de cambiar la prepaga.');data[7]=amount}}
  let styleOk=true;
  if(state.mode==='local')await saveLocalRow(targetSheet,target,data);else{
    const kinds=data.map(valueKind),requests=[];
    if(target.insert)requests.push({insertDimension:{range:{sheetId:targetSheet.sheetId,dimension:'ROWS',startIndex:target.number-1,endIndex:target.number},inheritFromBefore:true}});
    for(let index=8;index<HEADERS.length;index++)if(state.rows.get(targetSheet.title)?.[0]?.[index]!==HEADERS[index])requests.push({updateCells:{start:{sheetId:targetSheet.sheetId,rowIndex:0,columnIndex:physicalColumn(index,targetSheet.ordered)},rows:[{values:[cell(HEADERS[index])]}],fields:'userEnteredValue'}});
    const rowData=physicalValues(data,targetSheet.ordered),rowKinds=physicalValues(kinds,targetSheet.ordered);requests.push({updateCells:{start:{sheetId:targetSheet.sheetId,rowIndex:target.number-1,columnIndex:0},rows:[{values:rowData.map((value,i)=>cell(value,rowKinds[i]))}],fields:'userEnteredValue'}});
    if(!edit||moving)requests.push({updateCells:{start:{sheetId:targetSheet.sheetId,rowIndex:target.number-1,columnIndex:PAID_COLUMN},rows:[{values:[cell(moving&&salePaid(edit)?'Sí':'')]}],fields:'userEnteredValue'}});
    if(moving){if(salePaid(edit))requests.push({updateCells:{start:{sheetId:targetSheet.sheetId,rowIndex:0,columnIndex:PAID_COLUMN},rows:[{values:[cell('Pagado')]}],fields:'userEnteredValue'}});requests.push({updateCells:{start:{sheetId:sourceSheet.sheetId,rowIndex:edit.row-1,columnIndex:0},rows:[{values:HEADERS.map(()=>cell(''))}],fields:'userEnteredValue'}},{updateCells:{start:{sheetId:sourceSheet.sheetId,rowIndex:edit.row-1,columnIndex:PAID_COLUMN},rows:[{values:[cell('')]}],fields:'userEnteredValue'}});if(legacy!==''&&legacy!==undefined&&legacy!==null)requests.push({updateCells:{start:{sheetId:targetSheet.sheetId,rowIndex:target.number-1,columnIndex:13},rows:[{values:[cell(legacy,typeof legacy==='number'?'number':'string')]}],fields:'userEnteredValue'}},{updateCells:{start:{sheetId:sourceSheet.sheetId,rowIndex:edit.row-1,columnIndex:13},rows:[{values:[cell('')]}],fields:'userEnteredValue'}})}
    if(target.insert){const formula=extendedSummary(target.summary,target.number);if(formula)requests.push({updateCells:{start:{sheetId:targetSheet.sheetId,rowIndex:target.number,columnIndex:physicalColumn(7,targetSheet.ordered)},rows:[{values:[cell(formula,'formula')]}],fields:'userEnteredValue'}})}
    await sheetsApi(':batchUpdate',{method:'POST',body:JSON.stringify({requests})});styleOk=await refresh(moving?{forceAll:true}:{forceSheetId:targetSheet.sheetId});
  }
  resetSaleForm();toast(!styleOk?'Venta guardada; revisá el diseño en Inicio.':edit?(state.mode==='local'?'Venta modificada; se descargó el Excel actualizado.':'Venta modificada.') :choice.action==='overwrite'?'Cotización sobrescrita.':state.mode==='local'?'Venta guardada; se descargó el Excel actualizado.':'Venta guardada en tu Google Sheets.',!styleOk);if(another){
    form.elements.prepaga.value=v.prepaga;
    showView('add');
    form.elements.nombre.focus();
  }else showView(edit?'search':'home');
}catch(error){toast(error.message,true)}finally{state.busy=false;$('save-sale').disabled=false;$('save-another').disabled=false}}
async function createSheet(event){
  event.preventDefault();
  if(state.busy)return;
  const input=$('new-sheet-name'),title=input.value.trim();
  try{
    await createPrepaga(title);
    input.value='';
    toast(state.mode==='local'?'Prepaga creada; se descargó el Excel actualizado.':'Prepaga “'+title+'” creada.');
  }catch(error){toast(error.message,true)}
}
async function loadOmintQuoteAsSale(event){
  const {quote,name}=event.detail;if(state.busy||!quote||!state.mode)return;
  if(!(await selectSaleSeller()))return;
  const provider=quote.provider||'Omint';
  let sheet=findQuoteProviderSheet(provider);
  if(!sheet){$('new-sheet-name').value=provider;await createSheet({preventDefault(){}});sheet=findQuoteProviderSheet(provider);if(!sheet)return}
  resetSaleForm();const form=$('sale-form');form.elements.prepaga.value=sheet.title;form.elements.capitas.value=String(quote.count);form.elements.plan.value=`${provider} ${quote.plan} (${quote.family?quote.category+' · ':''}${quote.province})${quote.copays?' · '+quote.copays:''}`;form.elements.valor.value=String(quote.base+(quote.iva||0)+(quote.iibb||0));form.elements.nombre.value=name;
  $('discount-list').replaceChildren();quote.reductions.forEach(item=>addDiscount(String(item.amount)));
  $('quote-status').textContent=`Cotización ${provider} de ${quote.province} cargada: ${quote.count} cápitas y ${quote.reductions.length} descuento${quote.reductions.length===1?'':'s'}. Completá los datos del cliente y revisá el importe antes de guardar.`;
  updateGain();showView('add');
}
async function createPrepaga(title){
  if(state.busy)throw Error('Esperá a que termine la operación actual.');
  validSheetName(title);
  state.busy=true;
  try{
    const header=physicalValues(HEADERS,true);
    if(state.mode==='local'){
      XLSX.utils.book_append_sheet(state.book,XLSX.utils.aoa_to_sheet([header]),title);
      rebuildLocal();await downloadLocal();return;
    }
    if(state.mode!=='google' || !state.sheetId)throw Error('Primero abrí una planilla.');
    // A client-specified ID lets Sheets add the tab and its header in one atomic batch.
    let sheetId;
    do{sheetId=crypto.getRandomValues(new Uint32Array(1))[0] & 0x7fffffff}
    while(state.sheets.some(sheet=>sheet.sheetId===sheetId));
    const requests=[
      {addSheet:{properties:{sheetId,title,gridProperties:{frozenRowCount:1}}}},
      {updateCells:{start:{sheetId,rowIndex:0,columnIndex:0},rows:[{values:header.map(name=>cell(name))}],fields:'userEnteredValue'}}
    ];
    await sheetsApi(':batchUpdate',{method:'POST',body:JSON.stringify({requests})});
    await refresh({forceSheetId:sheetId});
  }finally{state.busy=false}
}
const PREPAGA_ICONS={edit:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4l11-11-4-4L4 16v4Zm9-13 4 4"/></svg>',delete:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3m-9 0 1 13h10l1-13M10 11v6m4-6v6"/></svg>'};
function validSheetName(title,original=''){
  if(!title||title.length>31||/[\\/*?:\[\]]/.test(title)||title.startsWith("'")||title.endsWith("'"))throw Error('Usá un nombre de 1 a 31 caracteres sin \\/ * ? : [ ].');
  if(state.sheets.some(sheet=>sheet.title.toLocaleLowerCase()===title.toLocaleLowerCase()&&sheet.title!==original))throw Error('Ya existe una prepaga con ese nombre.');
}
function renderPrepagas(){
  const list=$('prepaga-list');if(!list)return;
  $('prepaga-count').textContent=`${state.sheets.length} prepaga${state.sheets.length===1?'':'s'}`;list.replaceChildren();
  if(!state.sheets.length){const empty=document.createElement('p');empty.className='prepaga-empty';empty.textContent='Todavía no hay prepagas. Agregá la primera desde el formulario.';list.append(empty);return}
  for(const sheet of state.sheets){
    const count=state.sales.filter(sale=>sale.sheet===sheet.title).length,row=document.createElement('div');row.className='prepaga-row';
    const info=document.createElement('div');info.className='prepaga-info';const name=document.createElement('strong');name.textContent=sheet.title;const details=document.createElement('span');details.textContent=`${count} venta${count===1?'':'s'}`;info.append(name,details);
    const actions=document.createElement('div');actions.className='prepaga-actions';
    for(const action of ['edit','delete']){const button=document.createElement('button');button.type='button';button.className=`icon-button ${action==='delete'?'danger':''}`;button.setAttribute('aria-label',`${action==='edit'?'Modificar':'Eliminar'} ${sheet.title}`);button.title=`${action==='edit'?'Modificar':'Eliminar'} ${sheet.title}`;button.innerHTML=PREPAGA_ICONS[action];button.addEventListener('click',()=>action==='edit'?editPrepaga(sheet,row):deletePrepaga(sheet,count));actions.append(button)}
    const brand=sheet.title.toLowerCase().replace(/\s/g,'').replace(/^doctorred$/,'doctored');
    if(['doctored','premedic','omint'].includes(brand)){
      const icon=document.createElement('span');icon.className='prepaga-brand-icon';icon.setAttribute('data-prepaga-brand',brand);icon.setAttribute('aria-hidden','true');
      const identity=document.createElement('div');identity.className='prepaga-identity';identity.append(icon,info);row.append(identity,actions);
    }else row.append(info,actions);
    list.append(row);
  }
}
function editPrepaga(sheet,row){
  const form=document.createElement('form');form.className='prepaga-edit';const input=document.createElement('input');input.value=sheet.title;input.maxLength=31;input.required=true;input.setAttribute('aria-label',`Nuevo nombre de ${sheet.title}`);
  const save=document.createElement('button');save.className='button primary';save.type='submit';save.textContent='Guardar';const cancel=document.createElement('button');cancel.className='button outline';cancel.type='button';cancel.textContent='Cancelar';cancel.addEventListener('click',renderPrepagas);
  form.append(input,save,cancel);row.replaceChildren(form);input.focus();input.select();
  form.addEventListener('submit',async event=>{event.preventDefault();if(state.busy)return;const title=input.value.trim();try{validSheetName(title,sheet.title);if(title===sheet.title){renderPrepagas();return}state.busy=true;save.disabled=true;
    if(state.mode==='local'){const index=state.book.SheetNames.indexOf(sheet.title);state.book.SheetNames[index]=title;state.book.Sheets[title]=state.book.Sheets[sheet.title];delete state.book.Sheets[sheet.title];if(state.book.Workbook?.Sheets?.[index])state.book.Workbook.Sheets[index].name=title;rebuildLocal();await downloadLocal()}
    else{await sheetsApi(':batchUpdate',{method:'POST',body:JSON.stringify({requests:[{updateSheetProperties:{properties:{sheetId:sheet.sheetId,title},fields:'title'}}]})});await refresh()}
    toast(state.mode==='local'?'Prepaga modificada; se descargó el Excel actualizado.':`Prepaga modificada a “${title}”.`);
  }catch(error){toast(error.message,true);save.disabled=false}finally{state.busy=false}});
}
async function deletePrepaga(sheet,count){
  if(state.busy)return;if(state.sheets.length<=1)return toast('Debe quedar al menos una prepaga en la planilla.',true);
  const detail=count?` y sus ${count} venta${count===1?'':'s'}`:'';
  if(!confirm(`¿Eliminar “${sheet.title}”${detail}? Esta acción borra la pestaña completa.`))return;
  try{state.busy=true;
    if(state.mode==='local'){const index=state.book.SheetNames.indexOf(sheet.title);state.book.SheetNames.splice(index,1);delete state.book.Sheets[sheet.title];state.book.Workbook?.Sheets?.splice(index,1);rebuildLocal();await downloadLocal()}
    else{await sheetsApi(':batchUpdate',{method:'POST',body:JSON.stringify({requests:[{deleteSheet:{sheetId:sheet.sheetId}}]})});await refresh()}
    toast(state.mode==='local'?'Prepaga eliminada; se descargó el Excel actualizado.':`Prepaga “${sheet.title}” eliminada.`);
  }catch(error){toast(error.message,true)}finally{state.busy=false}
}
function displayMoney(value){if(value===undefined||value===null||value==='')return'—';const n=Number(value);if(Number.isFinite(n)&&String(value).trim()!=='')return new Intl.NumberFormat('es-AR',{style:'currency',currency:'ARS',maximumFractionDigits:2}).format(n);return String(value).startsWith('=')?'Fórmula en Excel':String(value)}
function displayDate(value){const iso=dateISO(value);return iso?iso.split('-').reverse().join('/'):(value||'—')}
function realDisplay(row,value){const formula=String(value||''),gainColumn=row.ordered?'H':'G';if(formula.replaceAll('$','').toUpperCase()===`=${gainColumn}${row.row}*2`&&Number.isFinite(Number(row.values[6])))return displayMoney(Number(row.values[6])*2);if(formula.startsWith('='))return'Fórmula en Excel';return displayMoney(value)}
function inDateRange(value,from,to){if(!from&&!to)return true;const date=dateISO(value);return !!date&&(!from||date>=from)&&(!to||date<=to)}
function matchesSearch(row,filters){const v=row.values,query=filters.query.trim().toLocaleLowerCase();return(!filters.sheet||row.sheet===filters.sheet)&&(!filters.plan||String(v[4]||'').toLocaleLowerCase().includes(filters.plan.toLocaleLowerCase()))&&(!filters.ingreso||String(v[3]||'').toLocaleLowerCase().includes(filters.ingreso.toLocaleLowerCase()))&&inDateRange(v[0],filters.altaFrom,filters.altaTo)&&(!query||`${row.sheet} ${row.date} ${v[1]||''} ${v[4]||''} ${v[8]||''} ${v[12]||''}`.toLocaleLowerCase().includes(query))}
function formatDateRangeValue(value){if(!value)return '';const [year,month,day]=value.split('-');return `${day}/${month}/${year}`}
function updateDateRangeSummary(target,from,to){const summary=$(target);if(!summary)return;const start=$(from).value,end=$(to).value;summary.textContent=start||end?`Período seleccionado: ${start?formatDateRangeValue(start):'sin fecha inicial'} → ${end?formatDateRangeValue(end):'sin fecha final'}`:'Todo el historial (sin límite de fechas)';summary.classList.toggle('has-range',!!(start||end))}
function searchFilters(){return{query:$('search-query').value,sheet:$('search-sheet').value,plan:$('search-plan').value.trim(),ingreso:$('search-ingreso').value.trim(),altaFrom:$('search-alta-from').value,altaTo:$('search-alta-to').value}}
const calculatorSettings=new Map();
const teamCalculatorSettings=new Map();
function calculatorBook(){
  return isLeaderBook()?teamSellers.find(seller=>seller.id===$('calculator-seller').value)?.book:state;
}
function currentCalculatorSettings(){
  if(!isLeaderBook())return calculatorSettings;
  const id=$('calculator-seller').value;
  if(!teamCalculatorSettings.has(id))teamCalculatorSettings.set(id,new Map());
  return teamCalculatorSettings.get(id);
}
function updateSellerSelect(select,placeholder,sellers){
  const value=select.value;
  select.replaceChildren(new Option(placeholder,''),...sellers.map(seller=>new Option(seller.name,seller.id)));
  select.value=sellers.some(seller=>seller.id===value)?value:'';
}
function renderCalculator(){const list=$('calculator-list'),leader=isLeaderBook(),picker=$('calculator-seller');
  $('calculator-seller-row').classList.toggle('hidden',!leader);
  if(leader)updateSellerSelect(picker,'Elegí un vendedor',teamSellers.filter(seller=>seller.book));
  const book=calculatorBook(),settings=currentCalculatorSettings();
  $('calculator-workspace').classList.toggle('hidden',!book);
  list.querySelectorAll('input[data-field="altaFrom"]').forEach(input=>input._customRange?.popup.remove());list.querySelectorAll('input.flatpickr-input').forEach(input=>input._flatpickr?.destroy());list.replaceChildren();$('calculator-results').classList.add('hidden');if(!book)return;const selectAll=$('calculator-select-all');if(selectAll)selectAll.disabled=!book.sheets.length;if(!book.sheets.length){const empty=document.createElement('p');empty.className='empty';empty.textContent='Todavía no hay prepagas.';list.append(empty);return}for(const sheet of book.sheets){const values=settings.get(sheet.title)||{},card=document.createElement('div');card.className='panel calculator-card';card.dataset.sheet=sheet.title;const head=document.createElement('div');head.className='calculator-check';const title=document.createElement('strong');title.textContent=sheet.title;const toggle=document.createElement('button');toggle.type='button';toggle.className='calculator-include-toggle';const status=document.createElement('span');status.className='calculator-state';const count=document.createElement('small');count.textContent=`${book.sales.filter(sale=>sale.sheet===sheet.title).length} ventas registradas`;const setSelected=selected=>{settings.set(sheet.title,{...settings.get(sheet.title),selected});card.classList.toggle('selected',selected);toggle.textContent=selected?'Quitar':'Incluir';status.textContent=selected?'Se calcula':'No se calcula';toggle.setAttribute('aria-pressed',String(selected));toggle.setAttribute('aria-label',selected?`Quitar ${sheet.title} del cálculo`:`Incluir ${sheet.title} en el cálculo`);updateCalculatorSelectAll();refreshCalculatorResults()};toggle.addEventListener('click',()=>setSelected(!settings.get(sheet.title)?.selected));head.append(toggle,title,status,count);const grid=document.createElement('div');grid.className='calculator-date-grid';for(const [field,labelText] of [['altaFrom','Alta desde'],['altaTo','Alta hasta']]){const label=document.createElement('label');label.textContent=labelText;const input=document.createElement('input');input.type='date';input.dataset.field=field;input.value=values[field]||'';input.addEventListener('change',()=>{settings.set(sheet.title,{...settings.get(sheet.title),[field]:input.value});updateDateRangeSummaryForCard(card);refreshCalculatorResults()});label.append(input);grid.append(label)}const summary=document.createElement('p');summary.className='date-range-summary';summary.setAttribute('aria-live','polite');summary.dataset.rangeSummary='';card.append(head,grid,summary);list.append(card);setSelected(!!values.selected);initSpanishDates(card);updateDateRangeSummaryForCard(card)}updateCalculatorSelectAll()}
function applyCalculatorPeriod(){
  const book=calculatorBook();if(!book)return;
  const from=$('bulk-from').value,to=$('bulk-to').value;
  if(from && to && from>to)return toast('La fecha desde debe ser anterior o igual a la fecha hasta.',true);
  const settings=currentCalculatorSettings(),hadResults=!$('calculator-results').classList.contains('hidden');
  for(const sheet of book.sheets){
    settings.set(sheet.title,{...settings.get(sheet.title),altaFrom:from,altaTo:to});
  }
  renderCalculator();
  if(hadResults)calculatePeriods();
  toast('Período aplicado a todas las prepagas.');
}
function updateCalculatorSelectAll(){const book=calculatorBook(),settings=currentCalculatorSettings();if(!book)return;const button=$('calculator-select-all');if(!button)return;const total=book.sheets.length,selected=book.sheets.filter(sheet=>settings.get(sheet.title)?.selected).length;button.textContent=total&&selected===total?'Quitar todas':'Incluir todas';button.setAttribute('aria-pressed',String(total>0&&selected===total))}
function refreshCalculatorResults(){const book=calculatorBook(),settings=currentCalculatorSettings();if(!book)return;if(!$('calculator-results').classList.contains('hidden')){if(!book.sheets.some(sheet=>settings.get(sheet.title)?.selected)){$('calculator-results').classList.add('hidden');return}calculatePeriods()}}
function updateDateRangeSummaryForCard(card){const inputs=card.querySelectorAll('input[data-field]'),summary=card.querySelector('[data-range-summary]');if(!summary)return;const start=inputs[0]?.value||'',end=inputs[1]?.value||'';summary.textContent=start||end?`Período seleccionado: ${start?formatDateRangeValue(start):'sin fecha inicial'} → ${end?formatDateRangeValue(end):'sin fecha final'}`:'Período: sin límite de fechas';summary.classList.toggle('has-range',!!(start||end))}
function periodSummary(sheetTitle,ranges,includePaid=false,book=state){const matching=book.sales.filter(sale=>sale.sheet===sheetTitle&&(includePaid||!salePaid(sale))&&inDateRange(sale.values[0],ranges.altaFrom,ranges.altaTo));const entries=matching.map(sale=>({sale,gain:saleGain(sale)}));return{entries,count:entries.length,missing:entries.filter(item=>item.gain===null).length,total:entries.reduce((sum,item)=>sum+(item.gain||0),0)}}
async function markCalculatedPaid(rows){if(state.busy||!rows.length)return;if(!confirm(`¿Estás seguro de marcar como pagadas las ${rows.length} ventas pendientes incluidas en este cálculo?`))return;try{state.busy=true;
    if(isLeaderBook()){
      const book=normalizeGoogleBook(await readGoogleBook(state.sheetId));
      if(rows.some(row=>!sameSaleValues(book.rows.get(row.sheet)?.[row.row-1]||[],row.values)))throw Error('Las ventas cambiaron en Google. Actualizá los datos y calculá de nuevo.');
    }
    const sheets=new Map(state.sheets.map(sheet=>[sheet.title,sheet]));if(rows.some(row=>!sheets.has(row.sheet)))throw Error('Una prepaga ya no existe. Actualizá los datos y calculá de nuevo.');let styleOk=true;if(state.mode==='local'){for(const row of rows){const ws=state.book.Sheets[row.sheet];putLocalCell(ws,0,PAID_COLUMN,'Pagado');putLocalCell(ws,row.row-1,PAID_COLUMN,'Sí');const range=XLSX.utils.decode_range(ws['!ref']||'A1:O1');range.e.r=Math.max(range.e.r,row.row-1);range.e.c=Math.max(range.e.c,PAID_COLUMN);ws['!ref']=XLSX.utils.encode_range(range)}rebuildLocal();await downloadLocal()}else{const requests=[];for(const title of new Set(rows.map(row=>row.sheet))){const sheet=sheets.get(title);requests.push({updateCells:{start:{sheetId:sheet.sheetId,rowIndex:0,columnIndex:PAID_COLUMN},rows:[{values:[cell('Pagado')]}],fields:'userEnteredValue'}})}for(const row of rows){const sheet=sheets.get(row.sheet);requests.push({updateCells:{start:{sheetId:sheet.sheetId,rowIndex:row.row-1,columnIndex:PAID_COLUMN},rows:[{values:[cell('Sí')]}],fields:'userEnteredValue'}})}await sheetsApi(':batchUpdate',{method:'POST',body:JSON.stringify({requests})});styleOk=await refresh()}toast(styleOk?`${rows.length} ventas marcadas como pagadas.`:'Estados guardados; revisá el diseño en Inicio.',!styleOk);$('calculator-results').classList.add('hidden')}catch(error){toast(error.message,true)}finally{state.busy=false;renderResults()}}
function calculatePeriods(){const book=calculatorBook(),settings=currentCalculatorSettings();if(!book)return;const sellerId=isLeaderBook()?$('calculator-seller').value:null;const selected=book.sheets.filter(sheet=>settings.get(sheet.title)?.selected);if(!selected.length)return toast('Elegí al menos una prepaga para ver el total.',true);for(const sheet of selected){const ranges=settings.get(sheet.title);if(ranges.altaFrom&&ranges.altaTo&&ranges.altaFrom>ranges.altaTo){$('calculator-results').classList.add('hidden');return toast(`Revisá las fechas de ${sheet.title}: “desde” debe ser anterior a “hasta”.`,true)}}const breakdown=$('calculator-breakdown');breakdown.replaceChildren();let grand=0;const results=[];for(const sheet of selected){const result=periodSummary(sheet.title,settings.get(sheet.title),$('calculator-include-paid').checked,book);grand+=result.total;results.push({sheet,result})}const overview=document.createElement('details');overview.className='calculator-overview';const totalRow=document.createElement('summary');totalRow.className='calculator-overview-row';const totalLabel=document.createElement('span');totalLabel.textContent='Total combinado';const totalAmount=document.createElement('strong');totalAmount.textContent=displayMoney(grand);const hint=document.createElement('small');hint.textContent=`Ver total de cada prepaga (${results.length})`;const totalInfo=document.createElement('span');totalInfo.className='calculator-overview-info';totalInfo.append(totalLabel,hint);totalRow.append(totalInfo,totalAmount);overview.append(totalRow);const branches=document.createElement('div');branches.className='calculator-branches';for(const {sheet,result} of results){const group=document.createElement('details');group.className='calculator-result-group';const row=document.createElement('summary');row.className='calculator-result-row';const info=document.createElement('div');const title=document.createElement('strong');title.textContent=sheet.title;const detail=document.createElement('small');detail.textContent=`${result.count} venta${result.count===1?'':'s'}${result.missing?` · ${result.missing} sin ganancia calculable`:''}`;info.append(title,detail);const amount=document.createElement('b');amount.textContent=displayMoney(result.total);const right=document.createElement('span');right.className='calculator-result-right';const arrow=document.createElement('span');arrow.className='calculator-result-arrow';arrow.setAttribute('aria-hidden','true');arrow.textContent='⌄';right.append(amount,arrow);row.append(info,right);group.append(row);const list=document.createElement('div');list.className='calculator-sale-list';if(!result.entries.length){const empty=document.createElement('p');empty.className='calculator-sale-empty';empty.textContent='No hay ventas en este período.';list.append(empty)}for(const {sale,gain} of result.entries){const item=document.createElement('div');item.className='calculator-sale';const data=document.createElement('div'),name=document.createElement('strong'),meta=document.createElement('small'),money=document.createElement('b');name.textContent=sale.values[1]||'Sin nombre';meta.textContent=`${displayDate(sale.date)} · ${sale.values[4]||'Sin plan'}`;money.textContent=gain===null?'Sin ganancia calculable':displayMoney(gain);data.append(name,meta);item.append(data,money);list.append(item)}group.append(list);branches.append(group)}overview.append(branches);breakdown.append(overview);const pending=results.flatMap(({result})=>result.entries.map(entry=>entry.sale)).filter(sale=>!salePaid(sale));const mark=document.createElement('button');mark.type='button';mark.className='button primary calculator-mark-paid';mark.textContent='Marcar ventas como pagadas';mark.disabled=!pending.length;mark.addEventListener('click',()=>{if(state.busy||(sellerId&&!activateSeller(sellerId)))return;markCalculatedPaid(pending)});breakdown.append(mark);$('calculator-results').classList.remove('hidden')}
async function ensureMonthlyTables(){
  for(const sheet of state.sheets){
    const months=[...new Set(state.sales.filter(sale=>sale.sheet===sheet.title).map(sale=>dateISO(sale.values[0]).slice(0,7)).filter(month=>/^\d{4}-\d{2}$/.test(month)))].sort();
    if(!months.length)continue;
    const currentWidth=sheet.gridProperties?.columnCount||26;let n=currentWidth,last='';while(n>0){n--;last=String.fromCharCode(65+n%26)+last;n=Math.floor(n/26)}const result=currentWidth>16?await sheetsApi('/values/'+encodeURIComponent(quoted(sheet.title)+'!Q1:'+last)+'?valueRenderOption=FORMULA'):{},rows=result.values||[],existing=new Set((rows[0]||[]).map(value=>String(value).match(/^Mes (\d{4}-\d{2})$/)?.[1]).filter(Boolean));
    let width=sheet.gridProperties?.columnCount||26;const requests=[];
    for(const month of months){
      if(existing.has(month))continue;
      let offset=0;while(rows.some(row=>row.slice(offset,offset+15).some(value=>value!==''&&value!==null&&value!==undefined)))offset+=16;
      const start=16+offset,needed=start+15;if(needed>width){requests.push({appendDimension:{sheetId:sheet.sheetId,dimension:'COLUMNS',length:needed-width}});width=needed}
      const [year,number]=month.split('-'),formula='=IFERROR(FILTER($A$2:$O,ARRAYFORMULA(REGEXMATCH(TO_TEXT($A$2:$A),"/'+number+'/'+year+'$"))),"")';
      requests.push({updateCells:{start:{sheetId:sheet.sheetId,rowIndex:0,columnIndex:start},rows:[{values:[cell('Mes '+month)]},{values:physicalValues(HEADERS,true).concat(['','Pagado']).map(value=>cell(value))},{values:[cell(formula,'formula')]}],fields:'userEnteredValue'}});
      rows[0] ||= [];rows[0][offset]='Mes '+month;
    }
    if(requests.length)await sheetsApi(':batchUpdate',{method:'POST',body:JSON.stringify({requests})});
  }
}
function sellerMetrics(sales,now=new Date()){
  const current=formatLocalISO(now).slice(0,7);
  const dates=sales.map(sale=>dateISO(sale.values[0])).filter(date=>isoLocalDate(date)).sort();
  const months=dates.map(date=>date.slice(0,7)).filter(month=>month<=current);
  const first=months[0];
  const monthIndex=month=>Number(month.slice(0,4))*12+Number(month.slice(5,7));
  return {
    current:months.filter(month=>month===current).length,
    average:first?months.length/(monthIndex(current)-monthIndex(first)+1):null,
    total:sales.length,
    latest:dates.at(-1)
  };
}

function renderSellers(){
  const list=$('seller-list');
  list.replaceChildren();
  if(!teamSellers.length){
    const empty=document.createElement('p');
    empty.className='empty';
    empty.textContent='Todavía no hay vendedores.';
    list.append(empty);
    return;
  }
  const decimal=new Intl.NumberFormat('es-AR',{maximumFractionDigits:1});
  for(const seller of teamSellers){
    const card=document.createElement('article'),name=document.createElement('h3');
    card.className='panel seller-card';
    name.textContent=seller.name;
    card.append(name);
    if(seller.book){
      const {current,average,total,latest}=sellerMetrics(seller.book.sales);
      const metrics=document.createElement('dl');
      const values=[
        ['Ventas este mes',current],
        ['Promedio mensual',average===null?'—':decimal.format(average)],
        ['Ventas totales',total],
        ['Última alta registrada',latest?displayDate(latest):'—']
      ];
      for(const [label,value] of values){
        const group=document.createElement('div'),term=document.createElement('dt'),detail=document.createElement('dd');
        term.textContent=label;
        detail.textContent=value;
        group.append(term,detail);
        metrics.append(group);
      }
      card.append(metrics);
    }else{
      const message=document.createElement('p');
      message.textContent='No se pudo cargar la planilla.';
      card.append(message);
    }
    list.append(card);
  }
}

function updateProfileControls(){
  const leader=state.profile==='leader',button=$('profile-switch');
  if(button){button.textContent=leader?'Cambiar a vendedor':'Cambiar a líder';button.classList.toggle('hidden',!state.token||!state.canLead)}
  document.querySelectorAll('.leader-create-nav').forEach(item=>item.classList.toggle('hidden',!leader||state.mode!=='google'));
}
function openProfileDialog(){
  if(state.busy||!state.token||!state.canLead)return;
  const target=state.profile==='leader'?'vendedor':'líder';
  $('profile-dialog-title').textContent='¿Cambiar al perfil '+target+'?';
  $('profile-dialog-message').textContent='Tus ventas y cambios guardados en el otro perfil seguirán disponibles cuando vuelvas. Los datos de un formulario que todavía no guardaste se descartarán.';
  $('profile-dialog').showModal();
}
async function switchProfile(){
  if(state.busy||!state.token||!state.canLead)return;
  $('profile-dialog').close();
  state.busy=true;
  const previous=state.profile,previousFolder=state.folderId,next=previous==='leader'?'seller':'leader';
  try{
    state.profile=next;
    let files;
    try{
      if(next==='leader')await loadTeam();
      else{showCartillaLoading();files=await listGoogleBooks()}
    }catch(error){
      if(state.token){state.profile=previous;state.folderId=previousFolder}
      throw error;
    }
    localStorage.setItem('ventas-profile',next);
    resetSaleForm();
    calculatorSettings.clear();
    teamCalculatorSettings.clear();
    $('calculator-seller').value='';
    $('search-seller').value='';
    if(next==='leader'){
      showView('home');
    }else{
      teamSellers=[];
      state.mode=null;
      state.book=null;
      activateSeller('');
      sourceStatus();
      await openLastSellerBook(files);
    }
  }catch(error){updateProfileControls();updateGoogleSessionUI();toast(error.message,true)}finally{if(next==='seller')window.startupComplete();state.busy=false}
}

async function openPrepagas(){
  if(state.busy)return;
  if(isLeaderBook()&&!(await selectSaleSeller('¿De qué vendedor querés modificar las prepagas?')))return;
  showView('create');
}

async function refreshWorkspace(){
  if(state.busy)return;
  state.busy=true;
  try{
    if(isLeaderBook()){
      await loadTeam();
      renderSellers();
    }else{
      const ok=await refresh();
      toast(ok?'Datos actualizados.':'Datos actualizados; revisá el diseño en Inicio.',!ok);
    }
  }catch(error){toast(error.message,true)}finally{state.busy=false}
}

function init(){
  const menuToggle=$('menu-toggle');
  const compactSearch=window.matchMedia('(max-width:760px)');
  const fitSearchFilters=()=>{$('search-advanced').open=!compactSearch.matches};
  fitSearchFilters();
  compactSearch.addEventListener('change',fitSearchFilters);
  $('sales-order').addEventListener('change',event=>changeSalesOrder(event.target.value));
  $('sales-direction').addEventListener('click',()=>changeSalesOrder(searchOrder));
  $('sales-all-columns').addEventListener('change',renderResults);
  $('sales-show-paid').addEventListener('change',event=>{
    $('search-payment').value=event.target.checked?'':'pending';
    renderResults();
  });
  $('search-payment').addEventListener('change',renderResults);
  $('open-pending').addEventListener('click',()=>{
    $('clear-filters').click();showView('search');
  });
  $('sale-sheet').addEventListener('change',()=>{if($('sale-sheet').value)hideImportProvider();updateSuggestedAlta()});
  $('apply-period').addEventListener('click',applyCalculatorPeriod);
  document.querySelectorAll('[data-month-offset]').forEach(button=>button.addEventListener('click',()=>{
    const now=new Date(),month=now.getMonth()+Number(button.dataset.monthOffset);
    setDateInput($('bulk-from'),formatLocalISO(new Date(now.getFullYear(),month,1)));
    setDateInput($('bulk-to'),formatLocalISO(new Date(now.getFullYear(),month+1,0)));
    applyCalculatorPeriod();
  }));
  const mobileNavigation=window.matchMedia('(max-width: 900px)');
  const moreToggle=$('nav-more-toggle'),moreMenu=$('nav-more-menu');
  let desktopNavVisible=localStorage.getItem('ventas-nav-visible')!=='false';
  function syncNavigation(){
    const visible=mobileNavigation.matches||desktopNavVisible;
    document.body.classList.toggle('nav-hidden',!visible);
    menuToggle.setAttribute('aria-expanded',String(visible));
    menuToggle.setAttribute('aria-label',visible?'Ocultar navegación':'Mostrar navegación');
    menuToggle.title=visible?'Ocultar navegación':'Mostrar navegación';
    moreMenu.classList.add('hidden');
    moreToggle.setAttribute('aria-expanded','false');
  }
  syncNavigation();
  mobileNavigation.addEventListener('change',syncNavigation);
  menuToggle.addEventListener('click',()=>{
    if(mobileNavigation.matches)return;
    desktopNavVisible=!desktopNavVisible;
    localStorage.setItem('ventas-nav-visible',String(desktopNavVisible));
    syncNavigation();
  });
  document.querySelectorAll('[data-view]').forEach(el=>el.addEventListener('click',()=>{
    if(el.dataset.view==='add')openNewSale();
    else if(el.dataset.view==='create')openPrepagas();
    else showView(el.dataset.view);
  }));
  moreToggle.addEventListener('click',event=>{
    const opening=moreMenu.classList.contains('hidden');
    moreMenu.classList.toggle('hidden',!opening);
    moreToggle.setAttribute('aria-expanded',String(opening));
    if(opening&&event.detail===0)moreMenu.querySelector('button:not(.hidden)').focus();
  });
  document.addEventListener('click',event=>{if(!moreMenu.contains(event.target)&&!moreToggle.contains(event.target)){moreMenu.classList.add('hidden');moreToggle.setAttribute('aria-expanded','false')}});
  document.addEventListener('keydown',event=>{
    if(event.key==='Escape'&&!moreMenu.classList.contains('hidden')){
      moreMenu.classList.add('hidden');
      moreToggle.setAttribute('aria-expanded','false');
      moreToggle.focus();
    }
  });
  $('brand-home').addEventListener('click',()=>showView('home'));
  $('topbar-brand-home').addEventListener('click',()=>showView('home'));
  const theme=localStorage.getItem('ventas-theme')==='dark'?'dark':'light';setTheme(theme);
  $('theme-button').addEventListener('click',()=>setTheme(document.body.classList.contains('dark')?'light':'dark'));
  $('settings-button').addEventListener('click',()=>{if(state.busy)return;if(editingSale)resetSaleForm();if(state.token){showView('setup');return}localStorage.removeItem('ventas-google-session');state.mode=null;sourceStatus();showView('source')});
  $('google-signout').addEventListener('click',()=>{if(state.busy)return;localStorage.removeItem('ventas-google-session');state.token=null;state.canLead=false;state.profile='seller';state.userId=null;state.mode=null;state.sheetId='';state.book=null;state.fileName='';state.sheets=[];state.rows=new Map();state.sales=[];teamSellers=[];teamCalculatorSettings.clear();state.folderId='';sourceStatus();updateGoogleSessionUI();showView('setup');toast('Sesión de Google cerrada.')});
  $('choose-google').addEventListener('click',()=>showView('setup'));$('choose-local').addEventListener('click',()=>showView('local'));$('pending-local').addEventListener('click',()=>showView('local'));
  $('direct-pending').classList.toggle('hidden',!!APP_GOOGLE_CLIENT_ID);$('direct-connect').disabled=!APP_GOOGLE_CLIENT_ID;
  $('profile-switch').addEventListener('click',openProfileDialog);$('profile-cancel').addEventListener('click',()=>$('profile-dialog').close());$('profile-confirm').addEventListener('click',switchProfile);$('calculator-seller').addEventListener('change',renderCalculator);$('search-seller').addEventListener('change',renderResults);$('create-seller-form').addEventListener('submit',createGoogleBook);$('team-loading').addEventListener('cancel',event=>event.preventDefault());
  $('direct-connect').addEventListener('click',connectGoogle);$('direct-open').addEventListener('click',async()=>{if(state.busy)return;state.busy=true;try{await chooseGoogleBook($('drive-sheet-select').value)}catch(error){toast(error.message,true)}finally{state.busy=false}});$('direct-create').addEventListener('click',createGoogleBook);
  document.querySelectorAll('[data-entry-back]').forEach(button=>button.addEventListener('click',()=>{if(!state.busy)showView(state.mode?'home':'source')}));
  $('open-local').addEventListener('click',()=>{if(!state.busy){$('local-file').value='';$('local-file').click()}});
  $('local-file').addEventListener('change',()=>{if($('local-file').files.length)openLocal()});$('create-local').addEventListener('click',createLocal);$('download-excel').addEventListener('click',()=>downloadLocal().catch(error=>toast(error.message,true)));
  $('apply-sheet-style').addEventListener('click',async()=>{if(state.busy)return;state.busy=true;$('apply-sheet-style').disabled=true;try{const ok=await refresh({forceAll:true});toast(ok?'Diseño aplicado a la planilla.':'Revisá el mensaje de diseño en Inicio.',!ok)}catch(error){styleStatus(`No se pudo aplicar el diseño: ${error.message}`,true);toast(error.message,true)}finally{state.busy=false;$('apply-sheet-style').disabled=false}});
  $('sale-form').addEventListener('submit',saveSale);$('create-form').addEventListener('submit',createSheet);
  document.addEventListener('omint:load-sale',loadOmintQuoteAsSale);
  $('create-omint').addEventListener('click',()=>{$('new-sheet-name').value='Omint';$('create-form').requestSubmit()});
  $('cancel-edit').addEventListener('click',()=>{if(state.busy)return;resetSaleForm();showView('search')});
  $('sale-form').elements.ingreso.addEventListener('input',updateSuggestedAlta);
  $('sale-form').elements.ingreso.addEventListener('change',updateSuggestedAlta);
  $('sale-form').elements.fecha.addEventListener('change',selectAltaDate);
  for(const id of ['search-query','search-plan','search-ingreso','search-alta-from','search-alta-to'])$(id).addEventListener('input',()=>{renderResults()});
  updateDateRangeSummary('search-date-range','search-alta-from','search-alta-to');$('search-sheet').addEventListener('change',renderResults);$('clear-filters').addEventListener('click',()=>{for(const id of ['search-query','search-plan','search-ingreso','search-alta-from','search-alta-to']){const el=$(id);if(el._flatpickr)el._flatpickr.clear();else el.value=''}const range=$('search-alta-from')._customRange;$('search-payment').value='pending';if(range){range.start='';range.end='';range.fromVisible.value='';range.toVisible.value='';renderCustomRangeCalendar(range)}$('search-sheet').value='';$('search-seller').value='';updateDateRangeSummary('search-date-range','search-alta-from','search-alta-to');renderResults()});
  $('calculate-button').addEventListener('click',calculatePeriods);$('calculator-select-all').addEventListener('click',()=>{const book=calculatorBook(),settings=currentCalculatorSettings();if(!book)return;const select=book.sheets.some(sheet=>!settings.get(sheet.title)?.selected);for(const sheet of book.sheets){settings.set(sheet.title,{...settings.get(sheet.title),selected:select});const card=[...$('calculator-list').children].find(item=>item.dataset.sheet===sheet.title);if(card){const toggle=card.querySelector('.calculator-include-toggle');card.classList.toggle('selected',select);toggle.textContent=select?'Quitar':'Incluir';card.querySelector('.calculator-state').textContent=select?'Se calcula':'No se calcula';toggle.setAttribute('aria-pressed',String(select));toggle.setAttribute('aria-label',select?`Quitar ${sheet.title} del cálculo`:`Incluir ${sheet.title} en el cálculo`)}}updateCalculatorSelectAll();refreshCalculatorResults()});$('calculator-include-paid').addEventListener('change',refreshCalculatorResults);
  $('calculator-include-paid').addEventListener('change',()=>$('calculator-results').classList.add('hidden'));
  $('sale-form').elements.prepaga.addEventListener('change',renderSalePromotion);$('add-discount').addEventListener('click',()=>addDiscount());$('sale-value').addEventListener('input',updateGain);$('sale-multiplier').addEventListener('input',updateGain);$('quote-file').addEventListener('change',importQuote);
  for(const id of ['refresh-button','search-refresh','refresh-sellers'])$(id).addEventListener('click',refreshWorkspace);
  state.profile='seller';state.canLead=false;updateProfileControls();$('sale-form').elements.fecha.value=suggestedAltaDate('');initSpanishDates();sourceStatus();showView('source');
  function openLinkedView(){
    if(location.hash==='#cobertura')showView('coverage');
    if(location.hash.split('?')[0]==='#compartir'){
      showView('share');
      const params=new URLSearchParams(location.hash.split('?')[1]);
      document.dispatchEvent(new CustomEvent('share:open-plan',{detail:{provider:params.get('prepaga'),plan:params.get('plan')}}));
    }
  }
  window.addEventListener('hashchange',openLinkedView);
  finishStartup().then(openLinkedView);
}
document.addEventListener('DOMContentLoaded',()=>{try{init()}catch(error){console.error('Error al iniciar la aplicación:',error);window.startupFailed()}});
