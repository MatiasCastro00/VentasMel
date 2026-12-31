// Nominated family tariffs are group prices, not a sum of fictional individual prices.
function familyPrice(plan, people) {
  const adults=people.filter(person=>person.kind==='adult');
  const children=people.filter(person=>person.kind==='child');
  if(!adults.length || adults.length>2)throw Error('Elegí uno o dos adultos para una cotización familiar. Los grupos con otros adultos requieren una cotización especial.');
  if(adults.some(person=>person.age<18))throw Error('Los adultos deben tener al menos 18 años.');
  const doctor=plan.family==='DoctoRed', maxChild=doctor?17:24;
  if(children.some(person=>person.age>maxChild))throw Error(`Para esta nómina, un hijo debe tener hasta ${maxChild} años.`);
  const maxAge=Math.max(...people.map(person=>person.age));
  const seniors=adults.filter(person=>person.age>=60).length;
  let age=maxAge, warning='';
  if(!doctor && maxAge>=60){
    if(maxAge>64 || !plan.recargos || seniors>2)throw Error('La nómina no contiene una tarifa automática para esa edad. Consultá con Central.');
    age=59;
    if(plan.name==='300')warning='Mayores de 59 años: concurren sin excepción a auditoría médica.';
  }
  const band=plan.bands.findIndex(([min,max])=>age>=min && age<=max);
  if(band<0)throw Error('La nómina no contiene una tarifa para esa edad. Consultá con Central.');
  const lines=[];
  function add(key,label,count=1){
    const cents=plan.prices[key]?.[band];
    if(!Number.isSafeInteger(cents)||cents<=0)throw Error('La nómina no incluye esta composición familiar. Consultá con Central.');
    lines.push({label:count>1?`${label} × ${count}`:label,amount:cents*count/100});
  }
  const infants=doctor?0:children.filter(person=>person.age===0).length;
  const ordinary=children.length-infants;
  if(adults.length===2){
    const bundled=Math.min(ordinary,doctor?2:3);
    add(bundled?'couple'+bundled:'couple',bundled?`Matrimonio + ${bundled} hijo${bundled===1?'':'s'}`:'Matrimonio');
    if(ordinary>bundled)add('childExtra','Hijo adicional',ordinary-bundled);
  }else{
    const bundled=doctor?Math.min(ordinary,2):0;
    add(bundled?'individual'+bundled:'individual',bundled?`Individual + ${bundled} hijo${bundled===1?'':'s'}`:'Individual');
    if(ordinary>bundled)add('childExtra','Hijo adicional',ordinary-bundled);
  }
  if(infants)add('infantExtra','Adicional menor de 1 año',infants);
  if(!doctor && seniors){
    for(let i=0;i<seniors;i++){
      if(!Number.isSafeInteger(plan.recargos[i])||plan.recargos[i]<=0)throw Error('No se publicó el recargo de edad para ese plan.');
      lines.push({label:`${i+1}º recargo de 60 a 64 años`,amount:plan.recargos[i]/100});
    }
  }
  return {base:Math.round(lines.reduce((sum,line)=>sum+line.amount,0)*100)/100,lines,warning,band:plan.bands[band]};
}
if(typeof module!=='undefined')module.exports={familyPrice};
