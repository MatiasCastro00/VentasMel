(() => {
  const ui = Object.fromEntries(['provider','plan','zone','status','reload','folder','extra-label','extra','unzoned-label','unzoned','results','all','list','send','download','feedback']
    .map(key => [key,document.getElementById('share-' + key)]));
  const catalog = MaterialesDrive;
  let catalogRequest, preparation, timer;
  let documents = [], visible = [], selected = new Set(), files = new Map();
  const setVisible = (el, show) => el.classList.toggle('hidden', !show);
  const options = (select, first, values) => {
    select.replaceChildren(new Option(first, ''), ...values.map(value => new Option(value,value)));
    select.disabled = !values.length;
  };
  options(ui.provider,'Elegí una prepaga',Object.keys(catalog.providers));
  const assetBase = 'https://raw.githubusercontent.com/MatiasCastro00/VentasMel/materiales-publicos/archivos/';
  function documentTitle(doc, provider) {
    if (provider === 'Sancor' && doc.type === 'Cobertura') {
      return ['Cobertura Sancor',doc.name.replace(/\.pdf$/i,''),...doc.zones].join(' - ');
    }
    return doc.name;
  }
  async function downloadFile(doc, signal, provider) {
    const base = doc.bundled ? 'materiales/cartillas-omint/' : assetBase;
    const response = await fetch(base + encodeURIComponent(doc.asset),{credentials:'omit',signal});
    if (!response.ok) throw Error('No se pudo descargar «' + doc.name + '».');
    const blob = await response.blob();
    if (!blob.size || blob.type.includes('text/html')) throw Error('El archivo «' + doc.name + '» no está disponible.');
    const extension = doc.asset.split('.').pop();
    const suffix = extension === 'jpg' ? /\.jpe?g$/i : new RegExp('\\.' + extension + '$','i');
    const title = documentTitle(doc,provider);
    const name = extension !== 'bin' && !suffix.test(title) ? title + '.' + extension : title;
    return new File([blob],name,{type:doc.mimeType});
  }

  const previewDialog = document.getElementById('share-preview');
  const previewBody = document.getElementById('share-preview-body');
  let previewRequest, previewUrl;
  previewDialog.addEventListener('close',() => {
    previewRequest?.abort();
    previewBody.replaceChildren();
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    previewUrl = '';
  });
  async function showPdf(file, signal, firstPage) {
    const viewer = document.createElement('section'), controls = document.createElement('div');
    const previous = document.createElement('button'), next = document.createElement('button');
    const status = document.createElement('span'), canvas = document.createElement('canvas');
    controls.className = 'share-page-controls';
    previous.type = next.type = 'button';
    previous.className = next.className = 'button outline';
    previous.textContent = 'Anterior';
    next.textContent = 'Siguiente';
    status.setAttribute('role','status');
    status.textContent = 'Preparando vista previa…';
    previous.disabled = next.disabled = true;
    canvas.hidden = true;
    canvas.setAttribute('role','img');
    controls.append(previous,status,next);
    viewer.append(controls,canvas);
    previewBody.prepend(viewer);
    let loading, rendering, pdf, current = 1;
    signal.addEventListener('abort',() => {
      rendering?.cancel();
      loading?.destroy().catch(() => {});
    },{once:true});
    const failed = () => {
      if (!signal.aborted) status.textContent = 'No se pudo mostrar la página. Podés descargar el PDF.';
    };
    async function render(number) {
      previous.disabled = next.disabled = true;
      status.textContent = 'Cargando página ' + number + '…';
      try {
        const page = await pdf.getPage(number);
        if (signal.aborted) return;
        const base = page.getViewport({scale:1});
        const width = viewer.clientWidth * Math.min(window.devicePixelRatio || 1,3);
        const scale = Math.min(width / base.width, 3000 / Math.max(base.width,base.height));
        const viewport = page.getViewport({scale});
        canvas.width = Math.ceil(viewport.width);
        canvas.height = Math.ceil(viewport.height);
        rendering = page.render({canvas,canvasContext:canvas.getContext('2d'),viewport});
        await rendering.promise;
        if (signal.aborted) return;
        current = number;
        status.textContent = 'Página ' + current + ' de ' + pdf.numPages;
        canvas.setAttribute('aria-label',file.name + ', ' + status.textContent);
        canvas.hidden = false;
        page.cleanup();
      } catch {
        failed();
      } finally {
        rendering = null;
        previous.disabled = current <= 1;
        next.disabled = current >= pdf.numPages;
      }
    }
    try {
      const data = new Uint8Array(await file.arrayBuffer());
      if (signal.aborted) return;
      const pdfjs = globalThis.pdfjsLib;
      pdfjs.GlobalWorkerOptions.workerSrc = new URL('vendor/pdf.worker.classic.js',document.baseURI).href;
      loading = pdfjs.getDocument({data,useSystemFonts:true,isEvalSupported:false});
      pdf = await loading.promise;
      if (signal.aborted) return;
      previous.hidden = next.hidden = pdf.numPages === 1;
      previous.addEventListener('click',() => render(current - 1));
      next.addEventListener('click',() => render(current + 1));
      await render(Math.min(pdf.numPages, Math.max(1, Number(firstPage) || 1)));
    } catch {
      failed();
    }
  }
  async function openPreview(doc, firstPage = 1, provider) {
    previewRequest?.abort();
    const request = previewRequest = new AbortController();
    document.getElementById('share-preview-title').textContent = documentTitle(doc,provider);
    previewBody.textContent = 'Abriendo archivo…';
    previewDialog.showModal();
    try {
      const file = files.get(doc.id) || await downloadFile(doc,request.signal,provider);
      if (request.signal.aborted) return;
      previewUrl = URL.createObjectURL(file);
      const save = document.createElement('a');
      save.href = previewUrl;
      save.download = file.name;
      save.className = 'button outline';
      save.textContent = 'Descargar archivo';
      previewBody.replaceChildren(save);
      if (file.type === 'application/pdf') {
        await showPdf(file,request.signal,firstPage);
      } else if (['image/jpeg','image/png'].includes(file.type)) {
        const frame = document.createElement('img');
        frame.src = previewUrl;
        frame.title = frame.alt = doc.name;
        previewBody.prepend(frame);
      }
    } catch {
      if (!request.signal.aborted) previewBody.textContent = 'No se pudo abrir el archivo. Cerrá la vista y reintentá.';
    }
  }

  document.addEventListener('coverage:preview',({detail}) => openPreview(detail.doc,detail.page));

  async function loadProvider({plan} = {}) {
    catalogRequest?.abort();
    const request = catalogRequest = new AbortController();
    const provider = ui.provider.value;
    document.getElementById('share-zone-label').textContent = provider === 'Sancor' ? 'Zona de la cartilla' : 'Zona o localidad';
    documents = [];
    options(ui.plan,'Elegí un plan',[]);
    updatePlan();
    setVisible(ui.folder,!!provider);
    setVisible(ui.reload,false);
    if (!provider) {
      ui.status.textContent = 'Elegí una prepaga para consultar sus documentos.';
      return;
    }
    ui.folder.href = 'https://drive.google.com/drive/folders/' + catalog.providers[provider].id;
    ui.status.textContent = 'Cargando cartillas y coberturas de ' + provider + '…';
    try {
      const response = await fetch('materiales/' + encodeURIComponent(provider) + '.json',{
        cache:'no-cache', credentials:'omit', signal:request.signal
      });
      if (!response.ok) throw Error('Catálogo no disponible');
      const data = await response.json();
      if (request.signal.aborted) return;
      const plans = [...new Set(data.flatMap(d => d.plans))].filter(p => p !== catalog.noPlan).sort(catalog.sort);
      if (data.some(d => d.plans.includes(catalog.noPlan))) plans.push(catalog.noPlan);
      documents = data;
      options(ui.plan,'Elegí un plan',plans);
      ui.status.textContent = data.length ? 'Elegí un plan para ver su material.' : 'Estas carpetas todavía no tienen documentos.';
      if (plans.includes(plan)) {
        ui.plan.value = plan;
        updatePlan();
      }
    } catch {
      if (request.signal.aborted) return;
      ui.status.textContent = 'No se pudo cargar el catálogo. Revisá tu conexión y tocá Actualizar documentos.';
    }
    setVisible(ui.reload,true);
  }
  function forPlan() {
    return documents.filter(doc => catalog.matchesPlan(doc,ui.provider.value,ui.plan.value) ||
      (ui.extra.checked && doc.plans.includes(catalog.noPlan)));
  }
  function updatePlan() {
    ui.extra.checked = false;
    setVisible(ui['extra-label'],!!ui.plan.value && ui.plan.value !== catalog.noPlan && documents.some(d => d.plans.includes(catalog.noPlan)));
    updateZones();
  }
  function updateZones() {
    const sancor = ui.provider.value === 'Sancor';
    const docs = forPlan().filter(doc => !sancor || doc.type !== 'Cobertura');
    const zones = [...new Set(docs.flatMap(d => d.zones.flatMap(zone => {
      const parts = zone.split(' › ');
      return parts.map((_,i) => parts.slice(0,i+1).join(' › '));
    })))].sort(catalog.sort);
    const allByDefault = zones.length && sancor;
    options(ui.zone, zones.length ? (allByDefault ? 'Todas las zonas' : 'Elegí una zona') : catalog.noZone,zones);
    if (zones.length) {
      if (docs.some(d => !d.zones.length)) ui.zone.add(new Option(catalog.noZone,catalog.noZone));
      if (allByDefault) ui.zone.options[0].value = '*';
      else ui.zone.add(new Option('Todas las zonas','*'));
    }
    changeZone();
  }
  function changeZone() {
    ui.unzoned.checked = false;
    setVisible(ui['unzoned-label'],!!ui.zone.value && !['*',catalog.noZone].includes(ui.zone.value) &&
      forPlan().some(doc => !doc.zones.length && doc.type === 'Cartilla'));
    renderList();
  }
  function renderList() {
    const zone = ui.zone.value;
    const ready = !!ui.plan.value && (!!zone || ui.zone.disabled);
    const sancor = ui.provider.value === 'Sancor';
    visible = ready ? forPlan().filter(doc => catalog.matchesShareZone(doc,ui.provider.value,
      ui.zone.disabled ? catalog.noZone : zone,ui.unzoned.checked)) : [];
    selected.clear();
    ui.list.replaceChildren();
    setVisible(ui.results,ready);
    if (ui.plan.value) ui.status.textContent = ready ? visible.length + ' documentos disponibles.' : 'Elegí la zona de tu cliente.';
    else if (documents.length) ui.status.textContent = 'Elegí un plan para ver su material.';
    let coverageList, cartillaList;
    if (sancor) {
      function group(title) {
        const section = document.createElement('section'), heading = document.createElement('h3');
        heading.textContent = title;
        section.append(heading);
        ui.list.append(section);
        return section;
      }
      if (visible.some(doc => doc.type === 'Cobertura')) coverageList = group('Coberturas del plan');
      if (visible.some(doc => doc.type !== 'Cobertura')) cartillaList = group('Cartillas');
    }
    for (const doc of visible) {
      const row = document.createElement('div'), label = document.createElement('label'), check = document.createElement('input');
      row.className = 'share-row';
      label.className = 'share-check';
      check.type = 'checkbox';
      check.value = doc.id;
      check.disabled = doc.capabilities?.canDownload === false;
      const copy = document.createElement('span'), title = document.createElement('strong'), meta = document.createElement('small');
      title.textContent = documentTitle(doc,ui.provider.value);
      meta.textContent = [doc.type, doc.zones.join(' / ') || catalog.noZone, doc.plans.join(' · '),
        check.disabled ? 'Solo lectura en Drive' : ''].filter(Boolean).join(' · ');
      copy.append(title,meta);
      label.append(check,copy);
      row.append(label);
      const link = document.createElement(check.disabled ? 'a' : 'button');
      if (check.disabled) {
        const original = new URL('https://drive.google.com/file/d/' + encodeURIComponent(doc.id) + '/view');
        if (doc.resourceKey) original.searchParams.set('resourcekey',doc.resourceKey);
        link.href = original.href;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        link.textContent = 'Ver en Drive';
      } else {
        link.type = 'button';
        link.className = 'link-button';
        link.textContent = 'Ver';
        link.addEventListener('click',() => openPreview(doc,1,ui.provider.value));
      }
      link.setAttribute('aria-label',link.textContent + ' · ' + title.textContent);
      row.append(link);
      const list = sancor ? (doc.type === 'Cobertura' ? coverageList : cartillaList) : ui.list;
      list.append(row);
    }
    prepareSelection();
  }
  function prepareSelection() {
    clearTimeout(timer);
    preparation?.abort();
    const request = preparation = new AbortController();
    for (const id of files.keys()) if (!selected.has(id)) files.delete(id);
    const chosen = visible.filter(doc => selected.has(doc.id));
    const eligible = visible.filter(doc => doc.capabilities?.canDownload !== false).length;
    ui.all.disabled = !eligible;
    ui.all.checked = eligible > 0 && chosen.length === eligible;
    ui.all.indeterminate = !!chosen.length && !ui.all.checked;
    ui.send.disabled = ui.download.disabled = true;
    setVisible(ui.send,true);
    ui.feedback.textContent = chosen.length ? 'Preparando archivos…' : 'Marcá los archivos que querés enviar.';
    if (!chosen.length) return;
    timer = setTimeout(async () => {
      try {
        const pending = chosen.filter(doc => !files.has(doc.id));
        while (pending.length) {
          await Promise.all(pending.splice(0,3).map(async doc => {
            const file = await downloadFile(doc,request.signal,ui.provider.value);
            request.signal.throwIfAborted();
            files.set(doc.id,file);
          }));
        }
        if (request.signal.aborted) return;
        const shareable = !!navigator.share && !!navigator.canShare?.({files:chosen.map(d => files.get(d.id))});
        setVisible(ui.send,shareable);
        ui.send.disabled = !shareable;
        ui.download.disabled = false;
        ui.feedback.textContent = chosen.length + (chosen.length === 1 ? ' archivo listo.' : ' archivos listos.') +
          (shareable ? '' : ' Este navegador permite descargar la selección para adjuntarla en WhatsApp.');
      } catch (err) {
        if (request.signal.aborted) return;
        request.abort();
        ui.feedback.textContent = (err instanceof TypeError ? 'No se pudo descargar la selección.' : err.message) +
          ' Volvé a marcar el archivo para reintentar o usá Ver para abrirlo.';
      }
    },180);
  }
  const chosenFiles = () => visible.filter(d => selected.has(d.id)).map(d => files.get(d.id));
  ui.send.addEventListener('click', async () => {
    const request = preparation;
    try {
      await navigator.share({files:chosenFiles()});
    } catch (err) {
      if (request !== preparation || err.name === 'AbortError') return;
      ui.feedback.textContent = 'El dispositivo no pudo compartir esta selección. Podés descargarla para adjuntarla.';
    }
  });
  ui.download.addEventListener('click',async () => {
    const chosen = chosenFiles(), request = preparation;
    ui.download.disabled = true;
    try {
      let blob = chosen[0], name = blob.name;
      if (chosen.length > 1) {
        const zip = new JSZip();
        for (const file of chosen) {
          const base = file.name.replace(/[/\\]/g,'-');
          let entry = base, index = 2;
          while (zip.file(entry)) entry = (index++) + ' - ' + base;
          zip.file(entry,file);
        }
        blob = await zip.generateAsync({type:'blob'});
        name = ui.provider.value + ' - ' + ui.plan.value + '.zip';
      }
      if (request !== preparation) return;
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = name;
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(link.href),60000);
    } catch {
      if (request === preparation) ui.feedback.textContent = 'No se pudo descargar la selección. Probá con menos archivos.';
    } finally {
      if (request === preparation) ui.download.disabled = false;
    }
  });
  ui.provider.addEventListener('change',loadProvider);
  document.addEventListener('share:open-plan',({detail}) => {
    if (!Object.hasOwn(catalog.providers,detail.provider)) return;
    ui.provider.value = detail.provider;
    loadProvider({plan:detail.plan});
  });
  document.addEventListener('share:close',() => {
    ui.provider.value = '';
    loadProvider();
  });
  ui.reload.addEventListener('click',loadProvider);
  ui.plan.addEventListener('change',updatePlan);
  ui.zone.addEventListener('change',changeZone);
  ui.unzoned.addEventListener('change',renderList);
  ui.extra.addEventListener('change',updateZones);
  ui.list.addEventListener('change',({target}) => {
    if (target.checked) selected.add(target.value);
    else selected.delete(target.value);
    prepareSelection();
  });
  ui.all.addEventListener('change',() => {
    selected.clear();
    for (const check of ui.list.querySelectorAll('input:not(:disabled)')) {
      check.checked = ui.all.checked;
      if (check.checked) selected.add(check.value);
    }
    prepareSelection();
  });
})();
