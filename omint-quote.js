document.addEventListener('DOMContentLoaded',()=>{
  const $=id=>document.getElementById(id);
  const province=$('quote-province'),category=$('quote-category'),plan=$('quote-plan'),members=$('quote-members'),discounts=$('quote-discounts'),result=$('quote-result'),pdfButton=$('quote-generate-pdf'),saleButton=$('quote-load-sale');
  let quote=null;
  let pinned=null;
  let rates=null, checking=false, pending=null;
  const source=$('quote-source'), syncButton=$('quote-sync'), priceMonth=$('quote-month');
  const contributionType=$('quote-contribution-type'), contributionValue=$('quote-contribution-value');
  const provider=$('quote-provider');
  if(!provider.value)provider.value='Omint';
  const syncBrand=()=>$('quote-provider-icon')?.setAttribute('data-prepaga-brand',provider.value.toLowerCase());
  syncBrand();
  const isOmint=()=>provider.value==='Omint';
  const allowDiscount=()=>isOmint()||(provider.value==='Premedic'&&category.value==='Directo');

  const pinButton=$('pin-quote'),comparison=$('quote-comparison');
  const message=value=>{quote=null;pdfButton.disabled=true;saleButton.disabled=true;result.textContent=value;renderComparison()};
  const suggestions=$('quote-discount-suggestions');
  function renderSuggestions(){
    const people=[...members.querySelectorAll('.omint-member')].map(row=>row.querySelector('input').value);
    const age=people.length&&people.every(value=>value!==''&&Number.isInteger(Number(value))&&Number(value)>=0)?Math.max(...people.map(Number)):null;
    const rows=QuotePromotions.suggestions(provider.value,category.value,plan.value,age);
    suggestions.replaceChildren();
    for(const item of rows){
      const row=document.createElement('div');row.className='promotion-suggestion';
      const copy=document.createElement('div');const name=document.createElement('strong');name.textContent=item.label;
      const detail=document.createElement('span');detail.textContent=item.detail;copy.append(name,detail);
      if(item.source){const link=document.createElement('a');link.href=item.source;link.target='_blank';link.rel='noopener noreferrer';link.textContent='Ver condiciones';copy.append(link)}
      row.append(copy);
      if(item.percent){
        const add=document.createElement('button');add.type='button';add.className='button outline promotion-add';
        const added=Boolean(discounts.querySelector('.omint-pyme-discount'));
        add.textContent=added?'✓':'+';add.disabled=added||!allowDiscount();
        add.setAttribute('aria-label',added?'Descuento ya agregado':'Agregar '+item.label);
        add.addEventListener('click',()=>{if(!discounts.querySelector('.omint-pyme-discount'))addDiscount(true)});
        row.append(add);
      }
      suggestions.append(row);
    }
  }
  const options=(select,placeholder,values)=>select.replaceChildren(new Option(placeholder,''),...values.map(value=>new Option(value,value)));
  const money=value=>new Intl.NumberFormat('es-AR',{style:'currency',currency:'ARS',minimumFractionDigits:0,maximumFractionDigits:2}).format(value);
  function comparisonContext(){
    const values=root=>[...root.querySelectorAll('input,select')].map(field=>field.value);
    return JSON.stringify([provider.value,priceMonth.value,province.value,values(members),values(discounts),contributionType.value,contributionValue.value,$('quote-include-iva').checked,$('quote-include-iibb').checked]);
  }
  function renderComparison(){
    pinButton.disabled=!quote;
    if(pinned && pinned.context!==comparisonContext()){
      pinned=null;
      comparison.classList.remove('hidden');
      comparison.textContent='Cambiaste las condiciones de la cotización. Volvé a fijar el primer plan para comparar.';
    }
    pinButton.textContent=pinned?'Quitar comparación':'Fijar plan para comparar';
    if(!pinned)return;
    pinButton.disabled=checking;
    comparison.classList.remove('hidden');
    const first=pinned.quote;
    const other=quote && (quote.category!==first.category || quote.plan!==first.plan);
    const line=document.createElement('strong');
    line.textContent=first.category+' · '+first.plan+' · '+first.copays+' - '+money(first.total);
    const pdf=document.createElement('button');
    pdf.type='button';pdf.className='button outline';pdf.textContent='PDF del plan fijado';
    pdf.disabled=checking;
    pdf.addEventListener('click',()=>withCurrentPrices(first,true,generatePdf));
    const difference=document.createElement('p');
    difference.textContent='Elegí otro plan para comparar con los mismos integrantes, descuentos, aportes e impuestos.';
    comparison.replaceChildren(line,pdf,difference);
    if(other){
      const delta=quote.total-first.total;
      difference.textContent=quote.category+' · '+quote.plan+' · '+quote.copays+' - '+money(quote.total)+'. '+(delta===0?'Mismo importe.':money(Math.abs(delta))+(delta>0?' más':' menos')+' que el plan fijado.');
    }
  }
  pinButton.addEventListener('click',()=>{
    if(pinned){pinned=null;comparison.classList.add('hidden');comparison.replaceChildren();}
    else if(quote)pinned={quote,context:comparisonContext()};
    renderComparison();
  });
  const selectedPlans=()=>rates?.groups[rates.provinceGroup[province.value]]||[];
  function clearPin(){
    pinned=null;
    comparison.classList.add('hidden');
    comparison.replaceChildren();
  }
  function refreshPrices(){
    if(pending)return pending;
    pending=checkPrices().finally(()=>{pending=null});
    return pending;
  }
  function showMonths(entries, selected){
    const choices=entries.map(entry=>new Option(entry.source.replace(/^vigentes?\s+a\s+/i,''),entry.month));
    if(selected && !entries.some(entry=>entry.month===selected))choices.push(new Option('Mes no disponible: '+selected,selected));
    priceMonth.replaceChildren(new Option('Última lista disponible (automática)',''),...choices);
    priceMonth.value=selected;
  }
  async function checkPrices(){
    const selectedMonth=priceMonth.value;
    const selectedProvider=provider.value;
    checking=true;
    provider.disabled=true;
    syncButton.disabled=true;
    priceMonth.disabled=true;
    source.textContent='Cargando la lista de '+selectedProvider+'…';
    calculate();
    try{
      const [history,prices]=await Promise.allSettled([loadOmintMonths(selectedProvider),loadOmintRates(rates,selectedMonth,selectedProvider)]);
      if(history.status==='fulfilled')showMonths(history.value,selectedMonth);
      if(prices.status==='rejected')throw prices.reason;
      const next=prices.value;
      if(selectedMonth){
        if(history.status==='rejected')throw history.reason;
        const entry=history.value.find(item=>item.month===selectedMonth);
        if(!entry || entry.revision!==next.revision || entry.source!==next.source)throw Error('La lista del mes seleccionado no está disponible o está actualizándose. Reintentá la consulta.');
      }
      if(next!==rates){
        clearPin();
        const previous=province.value;
        options(province,isOmint()?'Elegí una provincia':'Elegí una zona',next.provinces);
        if(next.provinces.includes(previous))province.value=previous;
        if(selectedProvider==='DoctoRed'&&next.provinces.length===1)province.value=next.provinces[0];
        renderedProvince=null;
      }
      rates=next;
      source.textContent=(isOmint()?'Omint Empresas':selectedProvider)+' · '+(selectedMonth?'Lista mensual seleccionada · ':'')+rates.source+(isOmint()?' · '+rates.filename:'');
      if(selectedProvider==='DoctoRed')source.textContent+=' · 500 Plus disponible en las modalidades publicadas por DoctoRed.';
      if(rates.syncWarning)source.textContent+=' · '+rates.syncWarning;
      if(history.status==='rejected')source.textContent+=' · No se pudieron consultar los meses guardados.';
      syncButton.classList[history.status==='fulfilled'?'add':'remove']('hidden');
      return true;
    }catch(error){
      rates=null;
      clearPin();
      renderedProvince=null;
      source.textContent=error.message;
      syncButton.classList.remove('hidden');
      return false;
    }finally{
      checking=false;
      provider.disabled=false;
      province.disabled=!rates;
      syncButton.disabled=false;
      priceMonth.disabled=false;
      syncSelectors();
    }
  }
  async function withCurrentPrices(selected,isPinned,action){
    if(!selected || checking)return;
    const revision=rates.revision, context=comparisonContext();
    if(!await refreshPrices())return;
    if(rates.revision!==revision){
      source.textContent+=' · Los precios cambiaron. Revisá el total actualizado.';
      return;
    }
    const current=isPinned?pinned?.quote:quote;
    if(current && context===comparisonContext() && current.plan===selected.plan && current.category===selected.category)await action(current);
  }
  let renderedProvince='',renderedCategory='';
  function syncSelectors(){
    const provinceChanged=renderedProvince!==province.value;
    if(provinceChanged){
      const previous=category.value,categories=[...new Set(selectedPlans().map(item=>item.category))];
      options(category,categories.length?(isOmint()?'Elegí un tipo':'Elegí una modalidad'):'No hay tipos disponibles',categories);
      if(categories.includes(previous))category.value=previous;
      renderedProvince=province.value;
    }
    category.disabled=!province.value||category.options.length<=1;
    const categoryChanged=renderedCategory!==category.value;
    if(provinceChanged||categoryChanged){
      const previous=plan.value,plans=selectedPlans().filter(item=>item.category===category.value).map(item=>item.name);
      plan.replaceChildren(new Option(plans.length?'Elegí un plan':'No hay planes disponibles',''),...plans.map(value=>new Option(value+' · '+planCopays(provider.value,value),value)));
      if(plans.includes(previous))plan.value=previous;
      renderedCategory=category.value;
    }
    plan.disabled=!category.value||plan.options.length<=1;
    syncContribution();
    calculate();
  }
  const addMember=()=>{
    const row=document.createElement('div');row.className='omint-member';
    const kind=document.createElement('select');kind.setAttribute('aria-label','Parentesco');kind.replaceChildren(new Option('Adulto / cónyuge / familiar','adult'),new Option('Hijo','child'));
    const age=document.createElement('input');age.type='number';age.min='0';age.max='120';age.placeholder='Edad';age.setAttribute('aria-label','Edad');
    const remove=document.createElement('button');remove.type='button';remove.className='button outline';remove.textContent='Quitar';remove.setAttribute('aria-label','Quitar integrante');remove.addEventListener('click',()=>{row.remove();calculate()});
    kind.addEventListener('change',calculate);age.addEventListener('input',calculate);row.append(kind,age,remove);members.append(row);calculate();age.focus();
  };
  function addDiscount(pyme=false){
    if(!allowDiscount()||(pyme&&(!isOmint()||discounts.querySelector('.omint-pyme-discount'))))return;
    const row=document.createElement('div');row.className='omint-member omint-discount';
    if(pyme)row.className+=' omint-pyme-discount';
    const name=document.createElement('input');name.type='text';name.maxLength=80;name.placeholder='Motivo del descuento';name.setAttribute('aria-label','Motivo del descuento');name.value=pyme?'Afiliación PyME (1 año)':'';name.readOnly=pyme;
    const type=document.createElement('select');
    type.setAttribute('aria-label','Tipo de descuento');
    type.replaceChildren(new Option('Porcentaje','percent'),new Option('Monto fijo','amount'));
    const value=document.createElement('input');
    value.type='number';value.min='0';value.max='100';value.step='0.01';value.inputMode='decimal';
    value.placeholder='0';value.setAttribute('aria-label','Porcentaje de descuento');value.value=pyme?'20':'';value.readOnly=pyme;
    value.className='omint-discount-value';
    const field=document.createElement('div');field.className='omint-percent-field';
    const unit=document.createElement('span');unit.textContent='%';unit.setAttribute('aria-hidden','true');field.append(value,unit);
    type.addEventListener('change',()=>{
      const pesos=type.value==='amount';
      value.type=pesos?'text':'number';
      value.value='';value.placeholder=pesos?'Ej. 100.000':'0';
      value.setAttribute('aria-label',pesos?'Monto fijo en pesos':'Porcentaje de descuento');
      unit.textContent=pesos?'$':'%';
      calculate();value.focus();
    });
    const action=document.createElement('button');action.type='button';action.className='button outline';action.textContent='Quitar';action.addEventListener('click',()=>{row.remove();calculate()});
    name.addEventListener('input',calculate);value.addEventListener('input',calculate);
    row.append(name);
    if(!pyme){row.classList.add('omint-custom-discount');row.append(type)}
    row.append(field,action);
    if(pyme)discounts.prepend(row);else discounts.append(row);
    calculate();if(!pyme)name.focus();
  }
  function parseFixedAmount(raw){
    // Tres dígitos después del separador forman un grupo de miles. Uno o dos indican centavos.
    const argentina=/^(?:\d+|\d{1,3}(?:\.\d{3})+)(?:,\d{1,2})?$/;
    const internacional=/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/;
    if(argentina.test(raw))return Number(raw.replaceAll('.','').replace(',','.'));
    if(internacional.test(raw))return Number(raw.replaceAll(',',''));
    return null;
  }
  function calculate(){
    renderSuggestions();
    if(checking||!rates)return message(checking?'Verificando precios…':'Esperando la lista de precios de Drive.');
    const chosen=selectedPlans().find(item=>item.category===category.value&&item.name===plan.value);
    if(!chosen)return message(isOmint()?'Elegí provincia y plan para comenzar.':'Elegí zona, modalidad y plan para comenzar.');
    const people=[...members.querySelectorAll('.omint-member')].map(row=>({kind:row.querySelector('select').value,age:Number(row.querySelector('input').value),filled:row.querySelector('input').value!==''}));
    if(!people.length)return message('Agregá al menos un integrante.');
    if(people.some(person=>!person.filled||!Number.isInteger(person.age)||person.age<0||person.age>120))return message('Ingresá la edad de todos los integrantes.');
    if(people.some(person=>person.kind==='child'&&person.age>25))return message('A partir de los 26 años ya no se puede agregar como hijo. Elegí adulto / familiar.');
    const count=people.length;
    let tier,base,family=null,detail=[];
    if(chosen.family){
      try{family=familyPrice(chosen,people);base=family.base;tier={min:family.band[0],max:family.band[1]}}
      catch(error){return message(error.message)}
    }else{
    const min=Math.min(...chosen.rows.map(row=>row.min));
    if(count<min)return message(`Este plan necesita al menos ${min} cápitas. Seleccioná otro plan o agregá integrantes.`);
    tier=chosen.rows.find(row=>count>=row.min&&count<=row.max);
    if(!tier)return message(chosen.category==='B'||chosen.name==='COMUNIDAD_CC'?'Este plan admite holdings de hasta 25 cápitas. Seleccioná otro plan.':'Para esta cantidad de cápitas, consultá con Producto.');
    let childNumber=0,total=0;
    for(const person of people){let index;if(person.kind==='child')index=childNumber++===0?5:6;else index=person.age<=25?0:person.age<=35?1:person.age<=54?2:person.age<=59?3:4;
      const price=tier.prices[index];if(price===null)return message('Para este tramo, consultá con Producto.');total+=price;detail.push(price)}
    base=total;
    }
    const reductions=[];
    let percentPoints=0,fixedCents=0,afterPercent=base;
    for(const row of allowDiscount()?discounts.querySelectorAll('.omint-discount'):[]){
      const name=row.querySelector('input').value.trim();
      const raw=row.querySelector('.omint-discount-value').value.trim();
      if(!name)return message('Completá el motivo de cada descuento.');
      if(row.querySelector('select')?.value==='amount'){
        const amount=parseFixedAmount(raw);
        if(amount===null)return message('Ingresá un monto fijo en pesos, por ejemplo 101268 o 101.268,50.');
        fixedCents+=Math.round(amount*100);
        reductions.push({name,amount});
      }else{
        const percent=Number(raw);
        if(!raw||!Number.isFinite(percent)||percent<0||percent>100||Number(percent.toFixed(2))!==percent)return message('Ingresá un porcentaje entre 0 y 100 con hasta dos decimales.');
        percentPoints+=Math.round(percent*100);
        if(percentPoints>10000)return message('La suma de descuentos no puede superar el 100 %.');
        // Redondear el saldo acumulado mantiene el total y cada renglón en pesos.
        const balance=family?Math.round(base*(10000-percentPoints)/100)/100:Math.round(base*(10000-percentPoints)/10000);
        reductions.push({name,percent,amount:afterPercent-balance});
        afterPercent=balance;
      }
    }
    if(fixedCents>Math.round(afterPercent*100))return message('Los descuentos no pueden superar el valor de la cuota.');
    const subtotal=(Math.round(afterPercent*100)-fixedCents)/100;
    const ivaRate=isOmint()&&!contributionType.value&&$('quote-include-iva').checked?10.5:0;
    const iibbRate=isOmint()&&$('quote-include-iibb').checked?4:0;
    const iva=Math.round(subtotal*ivaRate/100);
    const iibb=Math.round(subtotal*iibbRate/100);
    const dueCents=Math.round(afterPercent*100)-fixedCents+(iva+iibb)*100;
    let contributionCents=0;
    if(contributionType.value){
      const amount=parseFixedAmount(contributionValue.value.trim());
      const cents=Math.round(amount*100);
      if(!Number.isSafeInteger(cents*765)||cents<=0)return message('Ingresá un importe de aportes o sueldo bruto mayor que cero, con hasta dos decimales.');
      // 7,65 % del sueldo bruto, o 7,65 % del aporte dividido por 0,03.
      contributionCents=Math.round(cents*765/(contributionType.value==='health'?300:10000));
    }
    const appliedCents=Math.min(contributionCents,dueCents);
    const contribution=appliedCents/100,final=(dueCents-appliedCents)/100;
    quote={provider:provider.value,province:province.value,category:category.value,plan:chosen.name,copays:planCopays(provider.value,chosen.name),tier,count,people,detail,base,reductions,subtotal,ivaRate,iva,iibbRate,iibb,contribution,total:final,family,taxIncluded:chosen.taxIncluded};pdfButton.disabled=false;saleButton.disabled=false;
    const totalDiscount=[percentPoints?percentPoints/100+'%':'',fixedCents?money(fixedCents/100):''].filter(Boolean).join(' + ')||'0%';
    result.replaceChildren();const strong=document.createElement('strong');strong.textContent=`Total con descuentos${ivaRate||iibbRate?' e impuestos':''}: ${money(final)}`;const note=document.createElement('span');note.textContent=`Valor del plan: ${money(base)} · Descuentos: ${totalDiscount} · ${count} cápita${count===1?'':'s'} · tramo ${tier.min} a ${tier.max}`;
    if(family)note.textContent=`Valor del grupo: ${money(base)} · ${count} integrante${count===1?'':'s'} · tramo de edad ${tier.min} a ${tier.max} años`+(reductions.length?' · Descuentos: '+totalDiscount:'');
    const breakdown=document.createElement('div');breakdown.className='omint-capita-breakdown';const heading=document.createElement('b');heading.textContent=family?'Tarifa familiar según el integrante mayor':'Importe por cápita';breakdown.append(heading);
    if(family){
      for(const line of family.lines){const item=document.createElement('div');item.className='omint-capita-row';const title=document.createElement('span');title.textContent=line.label;const amount=document.createElement('span');amount.textContent=money(line.amount);item.append(title,amount);breakdown.append(item)}
      if(family.warning){const warning=document.createElement('span');warning.textContent=family.warning;breakdown.append(warning)}
      if(provider.value==='DoctoRed'){const warning=document.createElement('span');warning.textContent='Los descuentos promocionales ya están incluidos en la lista.';breakdown.append(warning)}
    }
    // Distribuir el subtotal según el precio de cada integrante, incluido el redondeo.
    const units=Number.isInteger(subtotal)?1:100;
    let cumulativePrice=0,allocated=0;
    detail.forEach((price,index)=>{
      cumulativePrice+=price;
      const cumulativeShare=base?Math.round(subtotal*units*cumulativePrice/base):0;
      const memberSubtotal=(cumulativeShare-allocated)/units;
      allocated=cumulativeShare;
      const item=document.createElement('div');item.className='omint-capita-row';const childIndex=people.slice(0,index+1).filter(person=>person.kind==='child').length;const label=people[index].kind==='child'?`Hijo ${childIndex}`:'Adulto / familiar';const title=document.createElement('span');title.textContent=`${index+1}. ${label} · ${people[index].age} años`;const amount=document.createElement('span');amount.textContent=`${money(price)} → ${money(memberSubtotal)} con descuentos`;item.append(title,amount);breakdown.append(item)});
    const taxes=[];
    if(ivaRate)taxes.push(`IVA (10,5 %): ${money(iva)}`);
    if(iibbRate)taxes.push(`Ingresos Brutos (4 %): ${money(iibb)}`);
    const tax=document.createElement('span');
    tax.textContent=family?(chosen.taxIncluded?'IVA incluido en la nómina':'Tarifa sin IVA según la nómina'):taxes.length?[`Subtotal con descuentos: ${money(subtotal)}`,...taxes].join(' · '):'Sin impuestos agregados';
    const copays=document.createElement('span');copays.textContent=quote.copays;
    result.append(strong,copays,note,tax);
    if(contributionType.value){
      strong.textContent=`Total a pagar: ${money(final)}`;
      const line=document.createElement('span');
      line.textContent=`Antes de aportes: ${money(dueCents/100)} · Aportes aplicados: −${money(contribution)}`;
      if(contributionCents>dueCents)line.textContent+=` · Aportes calculados: ${money(contributionCents/100)} (superan la cuota)`;
      result.append(line);
    }
    result.append(breakdown);
    quote.source=rates.source;
    quote.priceMonth=priceMonth.value;
    renderComparison();
  }
  async function generatePdf(selected=quote){if(!selected)return;try{await downloadOmintPdf(selected,$('quote-client-name').value)}catch(error){console.error(error);alert('No se pudo generar el PDF. Volvé a intentarlo.')}}
  province.disabled=true;
  document.addEventListener('omint:open',()=>refreshPrices());
  const refreshVisible=()=>{if(!document.hidden && !$('quote-view').classList.contains('hidden'))refreshPrices()};
  document.addEventListener('visibilitychange',refreshVisible);
  window.addEventListener('pageshow',refreshVisible);
  window.setInterval(refreshVisible,60000);
  syncButton.addEventListener('click',()=>refreshPrices());
  priceMonth.addEventListener('change',()=>{clearPin();return refreshPrices()});
  provider.addEventListener('change',()=>{
    syncBrand();
    rates=null;clearPin();priceMonth.value='';province.value='';category.value='';plan.value='';
    renderedProvince=null;renderedCategory=null;
    discounts.replaceChildren();contributionType.value='';contributionValue.value='';
    $('quote-include-iva').checked=false;$('quote-include-iibb').checked=false;
    syncSelectors();return refreshPrices();
  });
  for(const event of ['input','change']){province.addEventListener(event,syncSelectors);category.addEventListener(event,syncSelectors)}
  // El navegador puede restaurar valores sin emitir change al volver a la página.
  window.addEventListener('pageshow',syncSelectors);
  window.addEventListener('pageshow',syncBrand);
  category.addEventListener('focus',syncSelectors);plan.addEventListener('focus',syncSelectors);
  syncSelectors();
  function syncContribution(){
    $('quote-region-label').textContent=isOmint()?'Provincia':'Zona';
    $('quote-category-label').textContent=isOmint()?'Tipo de plan':'Modalidad';
    $('quote-add-discount').classList[allowDiscount()?'remove':'add']('hidden');
    discounts.classList[allowDiscount()?'remove':'add']('hidden');
    const canContribute=isOmint()||category.value==='Desregulado';
    $('quote-contribution-section').classList[canContribute?'remove':'add']('hidden');
    $('quote-iva-label').classList[isOmint()?'remove':'add']('hidden');
    $('quote-iibb-label').classList[isOmint()?'remove':'add']('hidden');
    if(!canContribute){contributionType.value='';contributionValue.value=''}
    const active=Boolean(contributionType.value),salary=contributionType.value==='salary';
    const iva=$('quote-include-iva');
    if(active)iva.checked=false;
    iva.disabled=active;
    $('quote-contribution-field').classList[active?'remove':'add']('hidden');
    $('quote-contribution-label').textContent=salary?'Sueldo bruto ($)':'Aporte de obra social ($)';
    contributionValue.placeholder=salary?'Ej. 1.000.000':'Ej. 30.000';
    contributionValue.disabled=!active;
  }
  syncContribution();
  window.addEventListener('pageshow',syncContribution);
  contributionType.addEventListener('change',()=>{
    contributionValue.value='';
    syncContribution();
    calculate();
  });
  contributionValue.addEventListener('input',calculate);
  $('quote-include-iibb').addEventListener('change',calculate);
  $('quote-include-iva').addEventListener('change',calculate);plan.addEventListener('change',calculate);$('quote-add-member').addEventListener('click',addMember);$('quote-add-discount').addEventListener('click',()=>addDiscount());
  pdfButton.addEventListener('click',()=>withCurrentPrices(quote,false,generatePdf));
  saleButton.addEventListener('click',()=>withCurrentPrices(quote,false,selected=>{
    document.dispatchEvent(new CustomEvent('omint:load-sale',{detail:{quote:{...selected,reductions:selected.reductions.map(item=>({...item}))},name:$('quote-client-name').value.trim()}}));
  }));
});
