(() => {
  const form = document.getElementById('coverage-form'), input = document.getElementById('coverage-query');
  const status = document.getElementById('coverage-status'), results = document.getElementById('coverage-results');
  let worker, revision = 0;
  function element(tag,text,className) {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    if (className) node.className = className;
    return node;
  }
  function planResult(group,terms,unknown) {
    const full = group.count === terms.length;
    const row = element('details',null,'coverage-plan ' + (full ? 'coverage-all' : 'coverage-some'));
    const summary = element('summary');
    const title = unknown ? group.matches.find(Boolean).doc.name : 'Plan ' + group.plan;
    const count = group.count + ' de ' + terms.length;
    summary.append(element('strong',title),element('span',(full ? 'Todos' : 'Algunos') + ' · ' + count));
    row.append(summary);
    const evidence = element('div',null,'coverage-evidence');
    terms.forEach((term,i) => {
      const item = element('div'), match = group.matches[i];
      item.append(element('strong',term));
      if (match) {
        item.append(element('p',match.excerpt));
        const location = match.doc.mimeType === 'application/pdf' ? 'pág. ' + match.page :
          typeof match.page === 'string' ? 'hoja ' + match.page : '';
        const source = element('button',[match.doc.name,location].filter(Boolean).join(' · '),'link-button');
        source.type = 'button';
        source.addEventListener('click',() => document.dispatchEvent(new CustomEvent('coverage:preview',{detail:match})));
        item.append(source);
      } else item.append(element('p','Sin coincidencia en las cartillas consultadas.','muted'));
      evidence.append(item);
    });
    row.append(evidence);
    return row;
  }
  function show({id,terms,results:providers,failed}) {
    if (id !== revision) return;
    results.replaceChildren();
    if (!terms.length) {
      status.textContent = 'Escribí un nombre para buscar en las cartillas.';
      return;
    }
    let plans = 0, unknownDocs = 0;
    for (const {name,groups} of providers.sort((a,b) => a.name.localeCompare(b.name,'es'))) {
      if (!groups.length) continue;
      const section = element('section',null,'coverage-provider');
      section.append(element('h2',name));
      const unknown = groups.filter(g => g.plan === 'Sin plan indicado');
      for (const group of groups.filter(g => g.plan !== 'Sin plan indicado')) {
        plans++;
        section.append(planResult(group,terms,false));
      }
      if (unknown.length) {
        unknownDocs += unknown.length;
        const more = element('details',null,'coverage-unknown');
        more.append(element('summary','Cartillas sin plan indicado (' + unknown.length + ')'));
        more.addEventListener('toggle',() => {
          if (more.open && more.children.length === 1)
            for (const group of unknown) more.append(planResult(group,terms,true));
        });
        section.append(more);
      }
      results.append(section);
    }
    const messages = [];
    if (plans) messages.push('Coincidencias en ' + plans + (plans === 1 ? ' plan.' : ' planes.'));
    if (unknownDocs) messages.push(unknownDocs + (unknownDocs === 1 ? ' cartilla sin plan indicado.' : ' cartillas sin plan indicado.'));
    if (!messages.length && providers.length) messages.push('No encontramos esos nombres en las cartillas consultadas. Probá con un apellido o una parte del nombre.');
    if (failed.length) messages.push('No se pudo consultar ' + failed.join(', ') + '. Volvé a buscar para reintentar.');
    status.textContent = messages.join(' ');
  }
  input.addEventListener('input',() => {
    revision++;
    status.textContent = '';
    results.replaceChildren();
  });
  form.addEventListener('submit',event => {
    event.preventDefault();
    const id = ++revision;
    results.replaceChildren();
    status.textContent = 'Consultando las cartillas…';
    function unavailable() {
      worker?.terminate();
      worker = null;
      status.textContent = 'No se pudo abrir el buscador. Volvé a intentar.';
    }
    try {
      if (!worker) {
        worker = new Worker('cobertura-worker.js');
        worker.onmessage = ({data}) => show(data);
        worker.onerror = unavailable;
      }
      worker.postMessage({id,query:input.value});
    } catch { unavailable(); }
  });
})();
