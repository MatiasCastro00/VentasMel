// Only suggest verified promotions; an included or expired benefit is never
// converted into a second deduction. The sources can be reviewed by the adviser.
const QuotePromotions=(()=>{
  const sources={
    omint:'https://drive.google.com/file/d/1QwbnDp4XkkuxLv_o2J6bocny2c6NtEqT/view',
    doctor:'https://drive.google.com/file/d/1nRnhr-v9lcaNA9_cmbRmSHs-GxRJEKdZ/view',
    premedic:'https://drive.google.com/file/d/1ufXN_idoq1qpQsxB1xrZoaiNmsAHK1uc/view?usp=drivesdk',
    affinity:'https://drive.google.com/drive/folders/1jDMiac2i2HSAf3Dc7RON8v1AX-3cRPAz',
    sancor:'https://drive.google.com/file/d/1De6ydMKcLjP7V-MgtTygKNQN9M8PCvI7/view',
    avalian:'https://drive.google.com/drive/folders/1GUMmcC4_SzSyH4H0YmSzmVGzGfxZ0cmp'
  };
  function suggestions(provider,mode,plan,age){
    if(provider==='Omint')return [{id:'pyme',label:'20% · Afiliación PyME',detail:'12 meses · confirmar elegibilidad',percent:20,source:sources.omint}];
    if(provider==='DoctoRed'){
      if(plan==='500 Plus'){
        const percent=Number.isInteger(age)&&age>=18&&age<=55?(age<=25?25:age<=35?20:age<=45?15:0):null;
        return [{label:percent===null?'Promoción 500 Plus por edad':percent===0?'Sin descuento promocional (46–55 años)':`${percent}% · 12 meses`,detail:percent===null?'La grilla promocional informa descuentos de 18 a 55 años. No se agrega ninguna quita al valor de la nómina.':'Ya incluido en el precio publicado; no se vuelve a restar.',source:sources.doctor}];
      }
      if(!['1000','2000','3000'].includes(plan))return [{label:'Promoción por edad',detail:'Ya incluida en la nómina. Elegí un plan y completá las edades.',source:sources.doctor}];
      const band=Number.isInteger(age)&&age>=18&&age<=60?(age<=35?[50,25]:age<=45?[40,20]:age<=55?[30,15]:[10,5]):null;
      return [{label:band?`${band[0]}% primer semestre · ${band[1]}% segundo semestre`:'Descuento por tramo de edad (12 meses)',detail:'Ya incluido en el precio publicado; no se vuelve a restar.',source:sources.doctor}];
    }
    if(provider==='Premedic'){
      if(!mode)return [{label:'Promociones Premedic',detail:'Elegí la modalidad para ver las condiciones.'}];
      const rows=[];
      if(mode==='Desregulado')rows.push({label:'Bonificaciones suspendidas',detail:'La nómina vigente indica que no se deben aplicar descuentos adicionales.'});
      if(mode==='Desregulado'&&plan==='300')rows.push({label:'Afinidad empresas · Plan 300',detail:'Sujeto a CUIT, sueldo y cantidad de integrantes. Confirmar con la prepaga; no es un porcentaje de descuento.',source:sources.affinity});
      rows.push({label:'15% TC/CBU · 10% otros medios de pago',detail:'Referencia vencida el 31/10/2026 · no aplicable sin renovación.',source:sources.premedic});
      rows.push({label:'40% por 3 meses (AMBA/Córdoba) · 25% regional',detail:'Referencia vencida el 31/10/2026 · no aplicable sin renovación.',source:sources.premedic});
      if(mode==='Directo'&&['200','300','400','500'].includes(plan))rows.push({label:'Directo monotributo',detail:'Beneficio sujeto a requisitos de ingreso. Importe no indicado en la grilla.',source:sources.premedic});
      return rows;
    }
    return [];
  }
  // Sancor and Avalian are imported as quotes rather than generated here.
  // Their policies can be consulted without deducting them from an imported total.
  function saleReference(provider){
    if(provider==='Sancor')return {label:'Afinidades SanCor · noviembre 2026',detail:'1574 (prepaga similar): 50% meses 1–3, 35% meses 4–12, 25% año 2 y 15% año 3. 1562 (similar): 35/25/15% por año; 1565 (otra prepaga): 30/20/10%; 1569 (sin prepaga, solo TC): 20/15/10%. 1560: cuota congelada 12 meses, recibo de sueldo, 18–45 años, hasta 3 integrantes. Confirmá vigencia; no repetir una bonificación del PDF.',source:sources.sancor};
    if(provider==='Avalian')return {label:'Políticas Avalian · grillas de julio 2026',detail:'Constante voluntario: 30% TC, 25% CBU, 20% otro (12 meses). Constante obligatorio: 35%, 30%, 25%. Estándar voluntario: 45/30/20/15% TC o 40/25/15/10% CBU; obligatorio: 50/35/25/15% TC o 45/30/20/10% CBU durante meses 1–3, 4–6, 7–8 y 9–12. Hay condiciones de afinidad y de medio de pago posteriores. Confirmá política y vigencia, sin duplicar lo importado.',source:sources.avalian};
    return null;
  }
  return {suggestions,saleReference};
})();
if(typeof module!=='undefined')module.exports=QuotePromotions;
