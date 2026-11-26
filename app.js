/* Mi carga — interfaz. JS plano, sin dependencias. La lógica de cálculo está en calc.js (global MC). */
(function () {
  'use strict';
  const KEY = 'mi-carga:v1';
  const DEMO = new URLSearchParams(location.search).get('demo') === '1';
  const NB = ' ';
  const { fmtNum, fmtEur, fmtKwh, fmtPrice, fmtDate, parseNum, numToInput, PERIOD_NAME, TYPE_NAME } = MC;

  /* ---------- Utilidades DOM ---------- */
  function h(tag, attrs, ...kids) {
    const el = document.createElement(tag);
    for (const k in attrs || {}) {
      const v = attrs[k];
      if (v === false || v === null || v === undefined) continue;
      if (k === 'class') el.className = v;
      else if (k.slice(0, 2) === 'on') el.addEventListener(k.slice(2), v);
      else if (k === 'value') el.value = v;
      else el.setAttribute(k, v === true ? '' : v);
    }
    const add = (x) => {
      if (Array.isArray(x)) x.forEach(add);
      else if (x === null || x === undefined || x === false) return;
      else el.appendChild(x.nodeType ? x : document.createTextNode(String(x)));
    };
    kids.forEach(add);
    return el;
  }
  const ICONS = {
    cargas: '<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>',
    resumen: '<path d="M5 20V10M12 20V4M19 20v-7"/>',
    comparar: '<path d="M7 7h13M7 7l3-3M7 7l3 3M17 17H4M17 17l-3-3M17 17l-3 3"/>',
    ajustes: '<path d="M4 7h9M19 7h1M4 17h1M11 17h9"/><circle cx="16" cy="7" r="2.5"/><circle cx="8" cy="17" r="2.5"/>',
    plus: '<path d="M12 5v14M5 12h14"/>'
  };
  function icon(name) {
    const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    s.setAttribute('viewBox', '0 0 24 24');
    s.setAttribute('fill', 'none'); s.setAttribute('stroke', 'currentColor');
    s.setAttribute('stroke-width', '2'); s.setAttribute('stroke-linecap', 'round'); s.setAttribute('stroke-linejoin', 'round');
    s.setAttribute('aria-hidden', 'true');
    s.innerHTML = ICONS[name];
    return s;
  }

  let toastEl, toastTimer;
  function toast(msg, isError) {
    if (!toastEl) { toastEl = h('div', { class: 'k-toast', role: 'status', 'aria-live': 'polite' }); document.body.appendChild(toastEl); }
    toastEl.textContent = msg;
    toastEl.classList.toggle('is-error', !!isError);
    toastEl.classList.add('is-show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('is-show'), isError ? 5000 : 2600);
  }

  /** Diálogo de confirmación. buttons: [{key,label,cls}] → Promise con la clave pulsada (o null). */
  function ask(title, body, buttons) {
    return new Promise((resolve) => {
      let result = null;
      const dlg = h('dialog', { class: 'k-dialog', 'aria-label': title },
        h('h2', {}, title),
        h('div', { class: 'k-dialog__body' }, [].concat(body).map((p) => (typeof p === 'string' ? h('p', {}, p) : p))),
        h('div', { class: 'k-dialog__actions', style: 'flex-wrap:wrap' }, buttons.map((b) => h('button', { class: 'k-btn ' + (b.cls || ''), type: 'button', onclick: () => { result = b.key; dlg.close(); } }, b.label)))
      );
      dlg.addEventListener('close', () => { dlg.remove(); resolve(result); });
      document.body.appendChild(dlg);
      dlg.showModal();
    });
  }
  const confirmDel = (title, text, label) => ask(title, text, [{ key: null, label: 'Cancelar' }, { key: 'ok', label: label || 'Borrar', cls: 'k-btn--danger' }]).then((r) => r === 'ok');

  function download(name, text, mime) {
    const url = URL.createObjectURL(new Blob([text], { type: mime }));
    const a = h('a', { href: url, download: name });
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }

  /* ---------- Estado y almacenamiento ---------- */
  let state, startupWarn = null;
  function demoState() {
    const st = MC.defaultState();
    st.charges = makeDemo(st.settings);
    return st;
  }
  function loadState() {
    if (DEMO) return demoState();
    let raw = null;
    try { raw = localStorage.getItem(KEY); } catch (e) { startupWarn = 'Este navegador no deja guardar datos: lo que apuntes se perderá al cerrar.'; return MC.defaultState(); }
    if (!raw) return MC.defaultState();
    try {
      const r = MC.normalizeState(JSON.parse(raw));
      if (r.dropped) { backupRaw(raw); startupWarn = 'Se han ignorado ' + r.dropped + ' carga(s) dañadas. Se guardó una copia de seguridad del original.'; }
      return r.state;
    } catch (e) {
      backupRaw(raw);
      startupWarn = 'No se pudieron leer los datos guardados (estaban dañados). Se ha conservado una copia del original y se empieza de cero.';
      return MC.defaultState();
    }
  }
  function backupRaw(raw) { try { localStorage.setItem(KEY + ':corrupto-' + Date.now(), raw); } catch (e) { /* sin hueco */ } }
  function save() {
    if (DEMO) return true;
    try { localStorage.setItem(KEY, JSON.stringify(state)); return true; }
    catch (e) { toast('No se pudo guardar (almacenamiento lleno o bloqueado).', true); return false; }
  }
  const S = () => state.settings;
  const today = () => MC.todayStr();

  /* ---------- Datos de demo (?demo=1: no se escribe nada) ---------- */
  function makeDemo(settings) {
    let seed = 7;
    const rnd = () => { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    const out = [];
    const t0 = today();
    let odo = 21480;
    const N = 25;
    for (let i = 0; i < N; i++) {
      const date = MC.addDays(t0, -Math.round((N - 1 - i) * 3.7 + 1));
      const km = 150 + Math.round(rnd() * 140);
      odo += km;
      const bat = km * (0.150 + rnd() * 0.02);
      const base = { id: 'demo' + i, date, place: '', note: '', odo: i % 4 === 1 ? null : odo, loss: 10, capacity: 75, createdAt: i, start: '', end: '' };
      let c;
      if (i === 8 || i === 17) c = Object.assign(base, { type: 'supercharger', place: i === 8 ? 'Supercharger de Lugo' : 'Supercharger de Astorga', mode: 'kwh', kind: 'red', kwh: Math.round(28 + rnd() * 10), price: 0.45, amount: null, note: i === 17 ? 'Viaje a Madrid' : '' });
      else if (i === 12) c = Object.assign(base, { type: 'publica', place: 'Centro comercial', mode: 'kwh', kind: 'red', kwh: 18.4, price: 0.39, amount: null });
      else {
        const pct = Math.round((bat / 75) * 100);
        const from = 22 + Math.round(rnd() * 12);
        c = Object.assign(base, { type: 'casa' });
        if (i % 2 === 0) Object.assign(c, { mode: 'pct', pctFrom: from, pctTo: Math.min(100, from + pct) });
        else Object.assign(c, { mode: 'kwh', kind: i % 4 === 3 ? 'bateria' : 'red', kwh: Math.round(bat * 10) / 10 });
        if (i % 7 === 3) { /* sin horas: periodo por defecto */ }
        else if (i % 5 === 0) { c.start = '21:30'; c.end = '05:30'; }
        else { c.start = '23:00'; c.end = '07:00'; }
      }
      out.push(MC.buildCharge(c, { tariff: settings.tariff, car: settings.car }));
    }
    return out;
  }

  /* ---------- Interfaz: estado ---------- */
  const ui = { tab: 'cargas', filter: 'todas', year: +today().slice(0, 4), cmpScope: 'year', tdraft: null, kmMes: '1000' };
  const TABS = [['cargas', 'Cargas'], ['resumen', 'Resumen'], ['comparar', 'Comparar'], ['ajustes', 'Ajustes']];
  const periodLabel = (p) => PERIOD_NAME[p];
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

  /* ---------- Campos reutilizables ---------- */
  function field(label, input, help) {
    return h('label', { class: 'k-field' }, h('span', { class: 'k-field__label' }, label), input, help ? h('span', { class: 'help' }, help) : null);
  }
  function textInput(value, o) {
    return h('input', Object.assign({ class: 'k-input', type: 'text', inputmode: 'decimal', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', value }, o || {}));
  }
  /** Campo numérico de Ajustes: guarda al cambiar si es válido. */
  function numField(label, get, set, o) {
    o = o || {};
    const show = () => numToInput(get(), o.dec === undefined ? 6 : o.dec, o.minDec);
    const inp = textInput(show());
    inp.addEventListener('change', () => {
      const v = parseNum(inp.value);
      if (!isFinite(v) || v < (o.min === undefined ? 0 : o.min) || (o.max !== undefined && v > o.max)) {
        toast('Valor no válido en «' + label + '».', true); inp.value = show(); return;
      }
      set(v); if (o.draft !== true) { save(); toast('Guardado'); } if (o.after) o.after();
    });
    return field(label, inp, o.help);
  }
  function seg(options, current, onPick, label) {
    return h('div', { class: 'k-seg', role: 'group', 'aria-label': label || null }, options.map(([v, t]) => h('button', { type: 'button', 'aria-pressed': String(v === current), onclick: () => onPick(v) }, t)));
  }
  function toggle(label, on, onToggle) {
    return h('button', { type: 'button', class: 'k-toggle', role: 'switch', 'aria-checked': String(on), onclick: onToggle },
      h('span', { class: 'k-toggle__label' }, label), h('span', { class: 'k-toggle__track' }, h('span', { class: 'k-toggle__thumb' })));
  }
  const card = (...k) => h('section', { class: 'ep-card' }, k);
  const metric = (value, label, detail, cls) => h('div', { class: 'k-metric' }, h('div', { class: 'k-metric__value ' + (cls || '') }, value), h('div', { class: 'k-metric__label' }, label), detail ? h('div', { class: 'k-metric__detail' }, detail) : null);

  /* ---------- Pestaña: Cargas ---------- */
  function chargeChips(c) {
    const chips = [];
    if (c.type === 'casa') {
      const mixed = c.kwhP && MC.PERIODS.filter((p) => c.kwhP[p] > 1e-6).length > 1;
      const d = c.period || 'P3';
      chips.push(h('span', { class: 'k-status ' + (mixed ? 'k-status--warning' : d === 'P3' ? 'k-status--success' : 'k-status--warning') }, mixed ? 'Mixto' : periodLabel(d)));
    }
    return chips;
  }
  const typeChip = (t) => h('span', { class: 'k-status ' + (t === 'casa' ? 'k-status--accent' : t === 'supercharger' ? 'k-status--sc' : 'k-status--pub') }, TYPE_NAME[t]);

  function chargeRow(c) {
    return h('button', { type: 'button', class: 'row', onclick: () => openDetail(c.id) },
      h('span', { class: 'row__main' },
        h('span', { class: 'row__top' }, fmtDate(c.date), typeChip(c.type)),
        h('span', { class: 'row__sub' }, fmtKwh(c.kwhRed, 1) + ' · ' + fmtPrice(c.priceKwh, 3) + (c.place ? ' · ' + c.place : ''))),
      h('span', { class: 'row__end' }, h('span', { class: 'row__cost' }, fmtEur(c.cost)), chargeChips(c)));
  }

  function tabCargas() {
    const all = state.charges.slice().sort((a, b) => MC.sortChron(b, a));
    const list = ui.filter === 'todas' ? all : all.filter((c) => c.type === ui.filter);
    const filters = [['todas', 'Todas'], ['casa', 'Casa'], ['publica', 'Pública'], ['supercharger', 'Supercharger']];
    const colA = [
      h('button', { type: 'button', class: 'k-btn k-btn--primary big-btn', id: 'btn-nueva', onclick: () => openForm() }, icon('plus'), 'Nueva carga')
    ];
    if (all.length) {
      const mk = today().slice(0, 7);
      const m = MC.sumCharges(all.filter((c) => c.date.slice(0, 7) === mk));
      colA.push(card(h('h2', {}, 'Este mes'),
        h('div', { class: 'k-metrics' }, metric(fmtEur(m.cost), 'Gastado', m.count + (m.count === 1 ? ' carga' : ' cargas')), metric(m.avg === null ? '—' : fmtNum(m.avg, 3), '€/kWh medio', fmtKwh(m.kwh, 0))),
        h('div', { class: 'chips', role: 'group', 'aria-label': 'Filtrar por tipo' }, filters.map(([v, t]) => h('button', { type: 'button', class: 'chip', 'aria-pressed': String(ui.filter === v), onclick: () => { ui.filter = v; render(); } }, t)))));
    }
    const colB = [];
    if (!all.length) {
      colB.push(card(h('div', { class: 'empty' }, icon('cargas'), h('h2', {}, 'Aún no has apuntado ninguna carga'),
        h('p', { class: 'sub' }, 'Pulsa «Nueva carga» después de cargar el coche: indica los kWh (o el % de batería) y, si quieres, las horas. La app calcula cuánto te ha costado con tu tarifa de luz.'),
        h('p', { class: 'sub' }, 'Antes de empezar, mira en Ajustes que los precios de la tarifa coinciden con tu factura.'))));
    } else if (!list.length) {
      colB.push(card(h('p', { class: 'sub' }, 'No hay cargas de este tipo.')));
    } else {
      const groups = {};
      list.forEach((c) => (groups[c.date.slice(0, 7)] = groups[c.date.slice(0, 7)] || []).push(c));
      Object.keys(groups).sort().reverse().forEach((k) => {
        const s = MC.sumCharges(groups[k]);
        colB.push(h('div', { class: 'month-head' }, h('h2', {}, cap(MC.monthLabel(k))), h('span', {}, fmtEur(s.cost) + ' · ' + fmtKwh(s.kwh, 0))));
        colB.push(h('div', { class: 'ep-card rows' }, groups[k].map(chargeRow)));
      });
    }
    return [h('h1', {}, 'Cargas'), h('div', { class: 'cols' }, h('div', { class: 'col' }, colA), h('div', { class: 'col' }, colB))];
  }

  /* ---------- Detalle de una carga ---------- */
  function sheet(title, body, foot, onClose) {
    const dlg = h('dialog', { class: 'sheet', 'aria-label': title }, h('div', { class: 'sheet__body' }, body), h('div', { class: 'sheet__foot' }, foot));
    dlg.addEventListener('close', () => { dlg.remove(); if (onClose) onClose(); });
    dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
    document.body.appendChild(dlg);
    dlg.showModal();
    return dlg;
  }
  function openDetail(id) {
    const c = state.charges.find((x) => x.id === id);
    if (!c) return;
    const kv = (k, v) => (v === null || v === '' ? null : h('div', { class: 'kv' }, h('span', {}, k), h('span', {}, v)));
    const rows = [kv('Fecha', fmtDate(c.date)), kv('Tipo', TYPE_NAME[c.type]), kv('Lugar', c.place),
      kv('Energía de la red', fmtKwh(c.kwhRed, 2)),
      kv('Energía en batería', fmtKwh(c.kwhBat, 2) + (c.mode === 'pct' ? ' (' + fmtNum(c.pctFrom, 0) + ' % → ' + fmtNum(c.pctTo, 0) + ' %)' : ' (estimada)')),
      kv('Horas', c.start && c.end ? c.start + ' → ' + c.end + (c.nextDay ? ' (día siguiente)' : '') : null)];
    if (c.kwhP) MC.PERIODS.forEach((p) => { if (c.kwhP[p] > 1e-6) rows.push(kv(periodLabel(p) + ' (' + fmtNum(c.prices[p], 3) + ' €/kWh)', fmtKwh(c.kwhP[p], 2) + ' · ' + fmtEur(c.kwhP[p] * c.prices[p] * c.taxFactor))); });
    if (c.type === 'casa' && !(c.start && c.end)) rows.push(kv('Periodo', 'Sin horas: todo en ' + periodLabel(S().car.defaultPeriod).toLowerCase()));
    rows.push(kv('Precio medio', fmtPrice(c.priceKwh, 4)), kv('Coste', fmtEur(c.cost)), kv('Odómetro', c.odo !== null && c.odo !== undefined ? fmtNum(c.odo, 0) + ' km' : null), kv('Nota', c.note));
    const ov = MC.offValley(c);
    const body = [h('h2', {}, 'Carga del ' + fmtDate(c.date)), rows,
      ov ? h('p', { class: 'warn', style: 'margin-top:10px' }, MC.offValleyText(ov) + '.') : null,
      c.type === 'casa' ? h('p', { class: 'help', style: 'margin-top:8px' }, 'Precios de ' + (c.taxFactor > 1 ? 'energía con impuestos' : 'energía sin impuestos') + ' guardados en el momento de la carga.') : null];
    const dlg = sheet('Detalle de la carga', body, [
      h('button', { class: 'k-btn', type: 'button', onclick: () => { dlg.close(); openForm(c); } }, 'Editar'),
      h('button', { class: 'k-btn', type: 'button', onclick: () => { dlg.close(); openForm(c, true); } }, 'Duplicar'),
      h('button', { class: 'k-btn k-btn--danger', type: 'button', onclick: async () => {
        if (await confirmDel('¿Borrar esta carga?', 'Se borrará la carga del ' + fmtDate(c.date) + ' (' + fmtEur(c.cost) + '). No se puede deshacer.')) {
          state.charges = state.charges.filter((x) => x.id !== c.id); save(); dlg.close(); toast('Carga borrada'); render();
        }
      } }, 'Borrar'),
      h('button', { class: 'k-btn', type: 'button', onclick: () => dlg.close() }, 'Cerrar')]);
  }

  /* ---------- Formulario de carga ---------- */
  function openForm(existing, asCopy) {
    const st = S();
    const f = existing ? {
      type: existing.type, date: asCopy ? today() : existing.date, place: existing.place || '',
      price: numToInput(existing.price), amount: asCopy ? '' : numToInput(existing.amount),
      mode: existing.mode, kwh: existing.mode === 'kwh' ? numToInput(existing.kwh) : '', kind: existing.kind || 'red',
      pctFrom: numToInput(existing.pctFrom), pctTo: numToInput(existing.pctTo), cap: numToInput(existing.capacity),
      start: existing.start || '', end: existing.end || '', odo: asCopy ? '' : numToInput(existing.odo, 0), note: existing.note || ''
    } : {
      type: 'casa', date: today(), place: '', price: '', amount: '', mode: 'kwh', kwh: '', kind: 'red', pctFrom: '', pctTo: '', cap: numToInput(st.car.capacity), start: '', end: '', odo: '', note: ''
    };
    const editing = existing && !asCopy;
    const loss = existing ? existing.loss : st.car.loss;
    const snap = editing && existing.type === 'casa' && existing.type === f.type ? { prices: existing.prices, taxFactor: existing.taxFactor } : null;
    let formErr = '';
    const fieldsBox = h('div', {});
    const preview = h('div', { class: 'preview', 'aria-live': 'polite' });
    const errBox = h('p', { class: 'err', role: 'alert', hidden: true });
    const live = h('div', { class: 'sheet__live', 'aria-hidden': 'true' });

    function defaultPrice(t) { return numToInput(st.pub[t], 4); }
    function input() {
      const num = (s) => (String(s).trim() === '' ? NaN : parseNum(s));
      const c = {
        id: existing && !asCopy ? existing.id : MC.newId(), type: f.type, date: f.date, place: f.place.trim(), mode: f.mode, kind: f.kind,
        kwh: num(f.kwh), pctFrom: num(f.pctFrom), pctTo: num(f.pctTo), capacity: num(f.cap), loss,
        start: f.start, end: f.end, odo: String(f.odo).trim() === '' ? null : num(f.odo), note: f.note.trim(),
        createdAt: existing && !asCopy ? existing.createdAt : Date.now()
      };
      if (f.type !== 'casa') {
        const pr = num(f.price), am = num(f.amount);
        c.price = pr > 0 ? pr : null; c.amount = am > 0 ? am : null;
      }
      return c;
    }
    function updatePreview() {
      const c = input();
      const err = MC.validateCharge(c);
      preview.replaceChildren();
      live.textContent = '';
      if (err) { preview.appendChild(h('p', { class: 'sub' }, 'Rellena los datos para ver el coste estimado.')); return; }
      const d = MC.derive(c, { tariff: st.tariff, car: st.car }, f.type === 'casa' ? snap : null);
      const full = Object.assign({}, c, d);
      preview.appendChild(h('div', { class: 'preview__cost' }, fmtEur(d.cost)));
      live.textContent = 'Coste estimado: ' + fmtEur(d.cost) + ' · ' + fmtKwh(d.kwhRed, 1) + ' de la red';
      preview.appendChild(h('p', {}, fmtKwh(d.kwhRed, 2) + ' de la red · ' + fmtKwh(d.kwhBat, 2) + ' en batería · ' + fmtPrice(d.priceKwh, 3)));
      if (f.type !== 'casa' && !(c.amount || c.price)) preview.appendChild(h('p', { class: 'warn' }, 'Indica el precio por kWh o el importe pagado.'));
      if (f.type === 'casa' && d.kwhP) {
        const parts = MC.PERIODS.filter((p) => d.kwhP[p] > 1e-6).map((p) => periodLabel(p) + ' ' + fmtKwh(d.kwhP[p], 1));
        preview.appendChild(h('p', {}, parts.join(' · ') + (c.start && c.end ? '' : ' (sin horas: ' + periodLabel(st.car.defaultPeriod).toLowerCase() + ')')));
        const ov = MC.offValley(full);
        if (ov) preview.appendChild(h('p', { class: 'warn' }, MC.offValleyText(ov) + '.'));
      }
    }
    const bind = (key, o) => { const i = textInput(f[key], o); i.addEventListener('input', () => { f[key] = i.value; updatePreview(); }); return i; };

    function buildFields() {
      const kids = [];
      kids.push(h('div', { class: 'k-field' }, h('span', { class: 'k-field__label' }, 'Tipo de carga'),
        seg([['casa', 'Casa'], ['publica', 'Pública'], ['supercharger', 'Supercharger']], f.type, (v) => {
          if (v !== f.type) { f.type = v; if (v !== 'casa' && !f.price) f.price = defaultPrice(v); buildFields(); updatePreview(); }
        }, 'Tipo de carga')));
      const date = h('input', { class: 'k-input', type: 'date', value: f.date, required: true });
      date.addEventListener('input', () => { f.date = date.value; updatePreview(); });
      kids.push(field('Fecha', date));
      if (f.type !== 'casa') {
        const place = h('input', { class: 'k-input', type: 'text', value: f.place, autocomplete: 'off', placeholder: 'Opcional' });
        place.addEventListener('input', () => { f.place = place.value; });
        kids.push(field('Lugar', place));
        kids.push(h('div', { class: 'fgrid' },
          field('Precio (€/kWh)', bind('price'), 'Orientativo, edítalo'),
          field('Importe total (€)', bind('amount'), 'Si lo rellenas, manda sobre el precio')));
      }
      kids.push(h('div', { class: 'k-field' }, h('span', { class: 'k-field__label' }, 'Energía'),
        seg([['kwh', 'kWh'], ['pct', '%']], f.mode, (v) => { f.mode = v; buildFields(); updatePreview(); }, 'Modo de energía')));
      if (f.mode === 'kwh') {
        kids.push(field('kWh cargados', bind('kwh', { placeholder: 'p. ej. 40' })));
        const sel = h('select', {}, h('option', { value: 'red' }, 'De la red (contador / wallbox)'), h('option', { value: 'bateria' }, 'Añadidos a la batería (app Tesla)'));
        sel.value = f.kind;
        sel.addEventListener('change', () => { f.kind = sel.value; updatePreview(); });
        kids.push(field('Esos kWh son…', h('span', { class: 'k-select' }, sel), f.kind === 'bateria' ? 'Se suman las pérdidas de carga (' + fmtNum(loss, 0) + ' %, ajustable en Ajustes) para estimar lo que paga el contador.' : null));
      } else {
        kids.push(h('div', { class: 'fgrid' }, field('% inicial', bind('pctFrom', { placeholder: '20' })), field('% final', bind('pctTo', { placeholder: '80' }))));
        kids.push(field('Capacidad de la batería (kWh)', bind('cap'), 'Model Y Gran Autonomía ≈ 75 kWh útiles; Propulsión trasera / estándar ≈ 60 kWh.'));
      }
      const t1 = h('input', { class: 'k-input', type: 'time', value: f.start }), t2 = h('input', { class: 'k-input', type: 'time', value: f.end });
      t1.addEventListener('input', () => { f.start = t1.value; updatePreview(); });
      t2.addEventListener('input', () => { f.end = t2.value; updatePreview(); });
      kids.push(h('div', { class: 'fgrid' }, field('Hora de inicio', t1), field('Hora de fin', t2)));
      kids.push(h('p', { class: 'help' }, f.type === 'casa'
        ? 'Opcional. Con horas, los kWh se reparten entre punta, llano y valle (si acaba antes de la hora de inicio, se entiende que es al día siguiente). Sin horas se asume ' + periodLabel(st.car.defaultPeriod).toLowerCase() + '.'
        : 'Opcional.'));
      kids.push(field('Odómetro (km)', bind('odo', { placeholder: 'Opcional' })));
      const note = h('input', { class: 'k-input', type: 'text', value: f.note, autocomplete: 'off', placeholder: 'Opcional' });
      note.addEventListener('input', () => { f.note = note.value; });
      kids.push(field('Nota', note));
      fieldsBox.replaceChildren(...kids);
    }
    buildFields(); updatePreview();

    const dlg = sheet('Carga', [h('h2', {}, editing ? 'Editar carga' : asCopy ? 'Duplicar carga' : 'Nueva carga'), h('form', { id: 'form-carga', novalidate: true, onsubmit: (e) => e.preventDefault() }, fieldsBox, preview, errBox)], [
      live,
      h('button', { class: 'k-btn', type: 'button', onclick: () => dlg.close() }, 'Cancelar'),
      h('button', { class: 'k-btn k-btn--primary', type: 'button', id: 'btn-guardar-carga', onclick: () => {
        const c = input();
        const err = MC.validateCharge(c) || (c.type !== 'casa' && !(c.amount || c.price) ? 'Indica el precio por kWh o el importe total pagado.' : null);
        if (err) { errBox.textContent = err; errBox.hidden = false; errBox.scrollIntoView({ block: 'nearest' }); return; }
        const full = MC.buildCharge(c, { tariff: st.tariff, car: st.car }, c.type === 'casa' ? snap : null);
        if (editing) state.charges = state.charges.map((x) => (x.id === full.id ? full : x)); else state.charges.push(full);
        if (c.type !== 'casa' && c.price && !c.amount) st.pub[c.type] = c.price;
        if (save()) toast('Carga guardada');
        dlg.close(); render();
      } }, 'Guardar')]);
  }

  /* ---------- Pestaña: Resumen ---------- */
  function typeBreakdown(sum) {
    return MC.TYPES.map((t) => h('div', { class: 'split-line' }, h('span', {}, TYPE_NAME[t]), h('b', {}, sum.byType[t].count ? fmtEur(sum.byType[t].cost) + ' · ' + fmtKwh(sum.byType[t].kwh, 0) : '—')));
  }
  function periodCard(title, sub, list) {
    const s = MC.sumCharges(list);
    return card(h('h2', {}, title), h('p', { class: 'sub' }, sub),
      h('div', { class: 'k-metrics' }, metric(fmtEur(s.cost), 'Coste total'), metric(fmtKwh(s.kwh, 0), 'Energía', s.count + (s.count === 1 ? ' carga' : ' cargas')), metric(s.avg === null ? '—' : fmtNum(s.avg, 3), '€/kWh medio')),
      typeBreakdown(s));
  }
  function barChart(totals, year) {
    const W = 360, H = 176, top = 22, bot = 22, bw = W / 12;
    const max = Math.max.apply(null, totals.map((t) => t.cost).concat([1]));
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', 'Gasto por meses de ' + year + ': ' + totals.filter((t) => t.count).map((t) => MC.MONTHS[t.month] + ' ' + fmtEur(t.cost)).join(', '));
    let html = '';
    totals.forEach((t, i) => {
      const bh = Math.max(t.cost > 0 ? 3 : 2, ((H - top - bot) * t.cost) / max);
      const x = i * bw + 4, y = H - bot - bh;
      html += '<rect class="bar' + (t.cost > 0 ? '' : ' is-zero') + '" x="' + x + '" y="' + y + '" width="' + (bw - 8) + '" height="' + bh + '" rx="4"/>';
      if (t.cost > 0) html += '<text class="val" x="' + (i * bw + bw / 2) + '" y="' + (y - 5) + '" text-anchor="middle">' + Math.round(t.cost) + '</text>';
      html += '<text x="' + (i * bw + bw / 2) + '" y="' + (H - 7) + '" text-anchor="middle">' + MC.MONTHS_SHORT[i] + '</text>';
    });
    svg.innerHTML = html;
    return h('div', { class: 'bars' }, svg);
  }
  function efficiencyCard(list, scopeLabel) {
    const ef = MC.efficiency(list);
    if (!ef) return card(h('h2', {}, '€ y kWh por 100 km'), h('p', { class: 'sub' }, 'Necesito al menos dos cargas con el odómetro apuntado (' + scopeLabel + ') para calcular lo que gastas cada 100 km. Anota los km en cada carga.'));
    return card(h('h2', {}, '€ y kWh por 100 km'),
      h('div', { class: 'k-metrics' }, metric(fmtEur(ef.eur100), '€ por 100 km', null, 'is-success'), metric(fmtNum(ef.kwh100, 1), 'kWh por 100 km'), metric(fmtNum(ef.km, 0) + NB + 'km', 'Recorridos', fmtDate(ef.from) + ' → ' + fmtDate(ef.to))),
      h('p', { class: 'help' }, 'Método aproximado: km = diferencia entre la primera y la última lectura de odómetro (' + ef.readings + ' lecturas). Energía y coste = lo cargado después de la primera lectura hasta la última, incluida. Si cargas a medias o no apuntas todas las cargas, el resultado se desvía.'));
  }
  function savingCard(list, label) {
    const cmp = MC.compare(list, S().gas, S().car.kwh100);
    const kids = [h('h2', {}, 'Ahorro frente a gasolina')];
    if (!cmp) kids.push(h('p', { class: 'sub' }, 'Sin cargas en ' + label + '.'));
    else kids.push(h('div', { class: 'k-metrics' }, metric(fmtEur(cmp.saving, 0), cmp.saving >= 0 ? 'Ahorras' : 'Gastas de más', cmp.pct === null ? null : fmtNum(cmp.pct, 0) + ' %', cmp.saving >= 0 ? 'is-success' : ''), metric(fmtEur(cmp.gasCost, 0), 'Con gasolina', fmtNum(cmp.km, 0) + ' km ' + (cmp.source === 'odo' ? 'reales' : 'estimados'))),
      h('p', { class: 'help' }, 'Con ' + fmtNum(S().gas.l100, 1) + ' l/100 km a ' + fmtNum(S().gas.price, 2) + ' €/l.'));
    kids.push(h('div', { class: 'btn-row' }, h('button', { class: 'k-btn', type: 'button', onclick: () => { ui.tab = 'comparar'; render(); window.scrollTo(0, 0); } }, 'Ver comparación')));
    return card(kids);
  }
  function tabResumen() {
    const all = state.charges;
    const t = today();
    const years = Array.from(new Set(all.map((c) => +c.date.slice(0, 4)).concat([+t.slice(0, 4)]))).sort((a, b) => a - b);
    if (years.indexOf(ui.year) < 0) ui.year = years[years.length - 1];
    const yi = years.indexOf(ui.year);
    const yearList = all.filter((c) => +c.date.slice(0, 4) === ui.year);
    const totals = MC.monthTotals(all, ui.year);
    const mk = t.slice(0, 7);
    const colA = [
      periodCard('Este mes', MC.monthLabel(mk), all.filter((c) => c.date.slice(0, 7) === mk)),
      periodCard('Este año', t.slice(0, 4), all.filter((c) => c.date.slice(0, 4) === t.slice(0, 4)))
    ];
    const ys = MC.yearTotals(all);
    colA.push(card(h('h2', {}, 'Totales por año'), ys.length ? ys.map((y) => h('div', { class: 'split-line' }, h('span', {}, String(y.year) + ' · ' + y.count + (y.count === 1 ? ' carga' : ' cargas')), h('b', {}, fmtEur(y.cost) + ' · ' + fmtKwh(y.kwh, 0)))) : h('p', { class: 'sub' }, 'Todavía no hay cargas.')));
    const colB = [
      card(h('h2', {}, 'Gasto por meses (€)'),
        h('div', { style: 'display:flex;align-items:center;justify-content:space-between;gap:8px' },
          h('button', { class: 'k-btn yr-btn', type: 'button', 'aria-label': 'Año anterior', disabled: yi === 0, onclick: () => { ui.year = years[yi - 1]; render(); } }, '‹'),
          h('strong', { 'aria-live': 'polite' }, String(ui.year)),
          h('button', { class: 'k-btn yr-btn', type: 'button', 'aria-label': 'Año siguiente', disabled: yi === years.length - 1, onclick: () => { ui.year = years[yi + 1]; render(); } }, '›')),
        barChart(totals, ui.year),
        h('p', { class: 'help' }, 'Total ' + ui.year + ': ' + fmtEur(MC.sumCharges(yearList).cost))),
      efficiencyCard(yearList, 'en ' + ui.year),
      savingCard(yearList, String(ui.year))
    ];
    return [h('h1', {}, 'Resumen'), h('div', { class: 'cols' }, h('div', { class: 'col' }, colA), h('div', { class: 'col' }, colB))];
  }

  /* ---------- Pestaña: Comparar ---------- */
  function tabComparar() {
    const st = S();
    const t = today();
    const scopes = [['month', 'Este mes'], ['year', 'Este año'], ['all', 'Todo']];
    const results = h('div', { class: 'col', style: 'display:flex;flex-direction:column;gap:var(--gap-y)' });
    const lower = h('div', { class: 'col' });
    const calcBox = h('div', {});

    function scopeList() {
      if (ui.cmpScope === 'month') return state.charges.filter((c) => c.date.slice(0, 7) === t.slice(0, 7));
      if (ui.cmpScope === 'year') return state.charges.filter((c) => c.date.slice(0, 4) === t.slice(0, 4));
      return state.charges;
    }
    function tf() { return MC.taxFactor(st.tariff); }
    function bars100(cmp) {
      const k = cmp && cmp.kwh100 ? cmp.kwh100 : st.car.kwh100;
      const items = [
        ['casa', 'Casa (valle)', k * st.tariff.prices.P3 * tf()],
        ['sc', 'Supercharger', k * st.pub.supercharger],
        ['gas', 'Gasolina', st.gas.l100 * st.gas.price]
      ];
      const max = Math.max.apply(null, items.map((i) => i[2]));
      return [h('div', { class: 'compare-bars' }, items.map(([cls, l, v]) => h('div', { class: 'cb cb--' + cls }, h('span', {}, l),
        h('div', { class: 'cb__track', role: 'img', 'aria-label': l + ': ' + fmtEur(v) + ' por 100 km' }, h('div', { class: 'cb__fill', style: 'width:' + Math.max(8, (v / max) * 100) + '%' }), h('span', { class: 'cb__val' }, fmtEur(v)))))),
        h('p', { class: 'help' }, 'Con ' + fmtNum(k, 1) + ' kWh/100 km' + (cmp && cmp.kwh100 && cmp.source === 'odo' ? ' (tu consumo real)' : ' (consumo editable arriba)') + ', tarifa valle de casa ' + fmtPrice(st.tariff.prices.P3, 3) + (st.tariff.taxOn ? ' + impuestos' : '') + ', Supercharger ' + fmtPrice(st.pub.supercharger, 2) + ' y gasolina ' + fmtNum(st.gas.l100, 1) + ' l/100 km.')];
    }
    function calc() {
      const inp = textInput(ui.kmMes, { 'aria-label': 'Kilómetros al mes' });
      inp.addEventListener('input', () => { ui.kmMes = inp.value; renderCalcOut(); });
      const out = h('div', {});
      function renderCalcOut() {
        const k = parseNum(ui.kmMes);
        if (!isFinite(k) || k < 0) { out.replaceChildren(h('p', { class: 'sub' }, 'Escribe un número de km.')); return; }
        const kwh = (k * st.car.kwh100) / 100;
        const home = kwh * st.tariff.prices.P3 * tf(), sc = kwh * st.pub.supercharger, gas = ((k * st.gas.l100) / 100) * st.gas.price;
        out.replaceChildren(h('div', { class: 'k-metrics' }, metric(fmtEur(home), 'Casa (valle)', 'al mes'), metric(fmtEur(gas), 'Gasolina', 'al mes'), metric(fmtEur(gas - home), 'Ahorro con casa', fmtEur((gas - home) * 12, 0) + ' al año', gas - home >= 0 ? 'is-success' : '')),
          h('p', { class: 'help' }, 'Solo con Supercharger serían ' + fmtEur(sc) + ' al mes (' + fmtNum(kwh, 0) + ' kWh).'));
      }
      renderCalcOut();
      return [field('Si hago… (km al mes)', inp), out];
    }
    function drawResults() {
      const list = scopeList();
      const cmp = MC.compare(list, st.gas, st.car.kwh100);
      const kids = [card(h('h2', {}, 'Tu coche eléctrico frente a gasolina'),
        seg(scopes, ui.cmpScope, (v) => { ui.cmpScope = v; drawResults(); }, 'Periodo'),
        !cmp ? h('p', { class: 'sub', style: 'margin-top:10px' }, 'No hay cargas en este periodo. Apunta alguna en «Cargas» o elige «Todo».')
          : [h('div', { class: 'k-metrics' },
            metric(fmtEur(cmp.cost), 'Eléctrico real', fmtNum(cmp.kwh, 0) + ' kWh'),
            metric(fmtEur(cmp.gasCost), 'Gasolina equivalente', fmtNum(cmp.km, 0) + ' km'),
            metric(fmtEur(cmp.saving), cmp.saving >= 0 ? 'Ahorro' : 'Sobrecoste', cmp.pct === null ? null : fmtNum(cmp.pct, 0) + ' %', cmp.saving >= 0 ? 'is-success' : '')),
          h('div', { class: 'split-line' }, h('span', {}, 'Eléctrico por 100 km'), h('b', {}, fmtEur(cmp.elec100))),
          h('div', { class: 'split-line' }, h('span', {}, 'Gasolina por 100 km'), h('b', {}, fmtEur(cmp.gas100))),
          h('p', { class: 'help', style: 'margin-top:8px' }, cmp.source === 'odo'
            ? 'Km reales según el odómetro apuntado en tus cargas (' + fmtNum(cmp.km, 0) + ' km).'
            : 'Sin lecturas de odómetro en este periodo: estimo los km con ' + fmtNum(st.car.kwh100, 1) + ' kWh/100 km. Apunta el odómetro para afinar.')])];
      results.replaceChildren(...kids);
      lower.replaceChildren(card(h('h2', {}, 'Coste por 100 km'), bars100(cmp)), card(h('h2', {}, 'Calculadora rápida'), calc()));
    }
    drawResults();
    const gasInput = (label, getv, setv, dec, help) => {
      const i = textInput(numToInput(getv(), dec, dec === 3 ? 2 : 0));
      i.addEventListener('input', () => { const v = parseNum(i.value); if (isFinite(v) && v > 0) { setv(v); save(); drawResults(); } });
      i.addEventListener('change', () => { const v = parseNum(i.value); if (!isFinite(v) || v <= 0) { toast('Valor no válido en «' + label + '».', true); i.value = numToInput(getv(), dec, dec === 3 ? 2 : 0); } });
      return field(label, i, help);
    };
    const params = card(h('h2', {}, 'Parámetros'),
      h('div', { class: 'fgrid' },
        gasInput('Gasolina (€/l)', () => st.gas.price, (v) => (st.gas.price = v), 3, 'Aprox. gasolina 95 en Lugo, noviembre de 2026: edítalo con el precio de tu gasolinera.'),
        gasInput('Consumo (l/100 km)', () => st.gas.l100, (v) => (st.gas.l100 = v), 2)),
      h('div', { class: 'chips', style: 'margin-top:10px' },
        h('button', { type: 'button', class: 'chip', onclick: () => { st.gas.l100 = 6.5; save(); render(); } }, 'Coche de gasolina medio (6,5 l)'),
        h('button', { type: 'button', class: 'chip', onclick: () => { st.gas.l100 = 5; save(); render(); } }, 'Híbrido tipo Yaris Cross (5 l)')),
      gasInput('Consumo eléctrico (kWh/100 km)', () => st.car.kwh100, (v) => (st.car.kwh100 = v), 1, 'Se usa si no hay lecturas de odómetro y en la calculadora.'));
    return [h('h1', {}, 'Comparar'), h('div', { class: 'cols' }, h('div', { class: 'col' }, params, results), lower)];
  }

  /* ---------- Pestaña: Ajustes ---------- */
  function sameTariff(a, b) { return JSON.stringify([a.name, a.prices, a.taxOn, a.iee, a.iva, a.weekday, a.holidays.slice().sort()]) === JSON.stringify([b.name, b.prices, b.taxOn, b.iee, b.iva, b.weekday, b.holidays.slice().sort()]); }
  async function saveTariff(d, isReset) {
    for (const p of MC.PERIODS) if (!isFinite(d.prices[p]) || d.prices[p] < 0) { toast('Revisa los precios de la tarifa.', true); return; }
    if (!isFinite(d.iee) || !isFinite(d.iva) || d.iee < 0 || d.iva < 0) { toast('Revisa los impuestos.', true); return; }
    const cur = S().tariff;
    if (sameTariff(cur, d)) { toast('La tarifa no ha cambiado.'); return; }
    let recalc = false;
    if (state.charges.some((c) => c.type === 'casa')) {
      const r = await ask('Aplicar los cambios de tarifa', ['¿Quieres aplicar la tarifa nueva solo a las cargas nuevas o recalcular también las anteriores?', 'Por defecto cada carga conserva los precios con los que se calculó, así que el pasado no cambia.'],
        [{ key: null, label: 'Cancelar' }, { key: 'new', label: 'Solo cargas nuevas', cls: 'k-btn--primary' }, { key: 'all', label: 'Recalcular todas' }]);
      if (!r) return;
      recalc = r === 'all';
    }
    const t = JSON.parse(JSON.stringify(d));
    t.editedAt = isReset ? null : today();
    t.log = (cur.log || []).concat([{ date: today(), prices: d.prices, taxOn: d.taxOn }]).slice(-20);
    S().tariff = t;
    if (recalc) state.charges = MC.recalcAll(state.charges, S());
    ui.tdraft = null;
    if (save()) toast(recalc ? 'Tarifa guardada y cargas recalculadas' : 'Tarifa guardada');
    render();
  }
  function tariffCard() {
    const st = S();
    if (!ui.tdraft) ui.tdraft = JSON.parse(JSON.stringify(st.tariff));
    const d = ui.tdraft;
    const redraw = () => { const y = window.scrollY; render(); window.scrollTo(0, y); };
    const nameI = h('input', { class: 'k-input', type: 'text', value: d.name, autocomplete: 'off' });
    nameI.addEventListener('input', () => (d.name = nameI.value));
    const priceIn = (p, label) => numField(label, () => d.prices[p], (v) => (d.prices[p] = v), { draft: true, dec: 6, minDec: 3 });
    const sched = h('div', { class: 'sched', role: 'group', 'aria-label': 'Periodo de cada hora de lunes a viernes' },
      d.weekday.map((p, hr) => h('button', { type: 'button', class: 'p-' + p, 'aria-label': 'De ' + String(hr).padStart(2, '0') + ':00 a ' + String((hr + 1) % 24).padStart(2, '0') + ':00: ' + periodLabel(p) + '. Pulsa para cambiar.',
        onclick: () => { d.weekday[hr] = p === 'P1' ? 'P2' : p === 'P2' ? 'P3' : 'P1'; redraw(); } }, h('b', {}, String(hr).padStart(2, '0') + ' h'), h('br'), periodLabel(p))));
    const holInput = h('input', { class: 'k-input', type: 'date', 'aria-label': 'Añadir festivo' });
    const hols = d.holidays.slice().sort();
    const log = (st.tariff.log || []).slice().reverse();
    return card(h('h2', {}, 'Tarifa de la luz'),
      field('Nombre', nameI, 'En la web de Naturgy se llama «Tarifa Noche Luz». Discriminación horaria 2.0TD en 3 periodos; distribuidora Begasa (Lugo).'),
      h('h3', {}, 'Precio de la energía, sin impuestos (€/kWh)'),
      h('div', { class: 'price-row' }, priceIn('P1', 'Punta (P1)'), priceIn('P2', 'Llano (P2)'), priceIn('P3', 'Valle (P3)')),
      h('p', { class: 'help', style: 'margin-top:8px' }, 'Precios publicados en naturgy.es/hogar/luz/tarifa_noche, comprobados el 26/11/2026 (potencia ≤ 10 kW, oferta para nuevas contrataciones con vigencia hasta el 30/11/2026; tu contrato puede tener otros precios: mira tu factura y edítalos).'),
      h('p', { class: 'help' }, st.tariff.editedAt ? 'Última edición: ' + fmtDate(st.tariff.editedAt) + '.' : 'Valores de Naturgy sin editar.'),
      h('h3', {}, 'Impuestos'),
      toggle('Incluir impuestos', d.taxOn, () => { d.taxOn = !d.taxOn; redraw(); }),
      d.taxOn ? h('div', { class: 'fgrid' }, numField('Impuesto especial electricidad (%)', () => d.iee, (v) => (d.iee = v), { draft: true, dec: 4, after: redraw }), numField('IVA (%)', () => d.iva, (v) => (d.iva = v), { draft: true, dec: 2, after: redraw })) : null,
      h('p', { class: 'help' }, 'Coste = energía × (1 + IEE) × (1 + IVA)' + (d.taxOn ? ' → factor ' + fmtNum((1 + d.iee / 100) * (1 + d.iva / 100), 5) + '.' : ' (impuestos desactivados: factor 1).')),
      h('p', { class: 'help' }, 'No se suman el término de potencia (P1 0,123030 €/kW·día, P2 0,061562 €/kW·día), el alquiler del contador ni el bono social: son fijos y no dependen de cargar el coche. Son datos informativos.'),
      h('h3', {}, 'Periodos de lunes a viernes (horario peninsular)'),
      h('p', { class: 'help' }, 'Pulsa una hora para cambiar su periodo. Por defecto, los oficiales de la 2.0TD.'),
      sched,
      h('div', { class: 'legend' }, MC.PERIODS.map((p) => h('span', {}, h('i', { style: 'background:' + (p === 'P1' ? '#d6293e' : p === 'P2' ? '#d98a0b' : '#1c9a55') }), periodLabel(p)))),
      h('p', { class: 'help', style: 'margin-top:6px' }, 'Sábados, domingos y festivos nacionales: valle las 24 h.'),
      h('h3', {}, 'Festivos nacionales'),
      h('p', { class: 'help' }, 'Solo los de fecha fija (1 ene, 6 ene, 1 may, 15 ago, 12 oct, 1 nov, 6 dic, 8 dic y 25 dic) de 2026 y 2027. Toca una fecha para quitarla.'),
      h('div', { class: 'hol' }, hols.map((x) => h('button', { type: 'button', 'aria-label': 'Quitar festivo ' + fmtDate(x), onclick: () => { d.holidays = d.holidays.filter((y) => y !== x); redraw(); } }, fmtDate(x)))),
      h('div', { class: 'hol-add' }, field('Añadir fecha', holInput), h('button', { type: 'button', class: 'k-btn', onclick: () => {
        const v = holInput.value;
        if (!MC.validYmd(v)) { toast('Elige una fecha.', true); return; }
        if (d.holidays.indexOf(v) < 0) d.holidays.push(v);
        redraw();
      } }, 'Añadir')),
      h('div', { class: 'btn-row' },
        h('button', { type: 'button', class: 'k-btn k-btn--primary', id: 'btn-guardar-tarifa', onclick: () => saveTariff(d, false) }, 'Guardar tarifa'),
        h('button', { type: 'button', class: 'k-btn', id: 'btn-restablecer', onclick: async () => {
          if (await ask('Restablecer valores de Naturgy', 'Se volverán a poner los precios, impuestos, periodos y festivos de Naturgy (Noche Luz ECO).', [{ key: null, label: 'Cancelar' }, { key: 'ok', label: 'Restablecer', cls: 'k-btn--primary' }]) === 'ok') {
            await saveTariff(MC.defaultTariff(), true);
            ui.tdraft = null; render();
          }
        } }, 'Restablecer valores de Naturgy')),
      log.length ? [h('h3', {}, 'Historial de tarifas'), h('p', { class: 'help' }, 'Cada carga conserva los precios con los que se calculó.'),
        log.slice(0, 6).map((l) => h('div', { class: 'split-line' }, h('span', {}, fmtDate(l.date)), h('b', {}, fmtNum(l.prices.P1, 3) + ' · ' + fmtNum(l.prices.P2, 3) + ' · ' + fmtNum(l.prices.P3, 3))))] : null);
  }

  function carCard() {
    const st = S();
    return card(h('h2', {}, 'Coche'),
      numField('Capacidad de la batería (kWh)', () => st.car.capacity, (v) => (st.car.capacity = v), { dec: 1, min: 1, help: 'Model Y Gran Autonomía ≈ 75 kWh útiles; Propulsión trasera / estándar ≈ 60 kWh. Edítalo.' }),
      numField('Pérdidas de carga (%)', () => st.car.loss, (v) => (st.car.loss = v), { dec: 1, max: 60, help: 'Diferencia entre lo que mide el contador y lo que entra en la batería. Típico: 8–12 %.' }),
      numField('Consumo eléctrico por defecto (kWh/100 km)', () => st.car.kwh100, (v) => (st.car.kwh100 = v), { dec: 1, min: 1 }),
      field('Periodo si no hay horas', (() => {
        const sel = h('select', {}, MC.PERIODS.slice().reverse().map((p) => h('option', { value: p }, periodLabel(p))));
        sel.value = st.car.defaultPeriod;
        sel.addEventListener('change', () => { st.car.defaultPeriod = sel.value; save(); toast('Guardado'); });
        return h('span', { class: 'k-select' }, sel);
      })(), 'Se aplica a las cargas de casa nuevas sin hora de inicio y fin (carga de noche: valle).'));
  }
  function pubCard() {
    const st = S();
    return card(h('h2', {}, 'Precios fuera de casa'),
      numField('Supercharger (€/kWh)', () => st.pub.supercharger, (v) => (st.pub.supercharger = v), { dec: 4, minDec: 2, help: 'Orientativo, edítalo.' }),
      numField('Carga pública (€/kWh)', () => st.pub.publica, (v) => (st.pub.publica = v), { dec: 4, minDec: 2, help: 'Orientativo, edítalo.' }));
  }

  /* ----- Copias, JSON y CSV ----- */
  function pickFile(accept, handler) {
    const i = h('input', { type: 'file', accept, class: 'file-in', tabindex: '-1', 'aria-hidden': 'true' });
    i.addEventListener('change', async () => {
      const file = i.files && i.files[0]; i.remove();
      if (!file) return;
      try { handler(await file.text(), file.name); } catch (e) { toast('No se pudo leer el archivo.', true); }
    });
    document.body.appendChild(i); i.click();
  }
  const stamp = () => today();
  function exportJson() {
    const data = { app: 'mi-carga', schema: MC.SCHEMA, exportedAt: new Date().toISOString(), settings: S(), charges: state.charges };
    download('mi-carga-' + stamp() + '.json', JSON.stringify(data, null, 2), 'application/json');
    toast('Copia exportada');
  }
  async function importJson(text) {
    let r;
    try { r = MC.normalizeState(JSON.parse(text)); } catch (e) { toast('El archivo no es una copia válida de Mi carga.', true); return; }
    const inc = r.state.charges;
    const m = MC.mergeCharges(state.charges, inc);
    const dates = inc.map((c) => c.date).sort();
    const body = ['El archivo tiene ' + inc.length + (inc.length === 1 ? ' carga' : ' cargas') + (dates.length ? ' (del ' + fmtDate(dates[0]) + ' al ' + fmtDate(dates[dates.length - 1]) + ')' : '') + (r.dropped ? ' y ' + r.dropped + ' no válidas, que se ignoran' : '') + '.',
      'Fusionar añade ' + m.added.length + ' nuevas y omite ' + m.dup + ' ya existentes (se conservan tus ajustes). Sustituir reemplaza todas tus cargas y ajustes por los del archivo.'];
    const k = await ask('Importar copia (JSON)', body, [{ key: null, label: 'Cancelar' }, { key: 'merge', label: 'Fusionar', cls: 'k-btn--primary' }, { key: 'replace', label: 'Sustituir todo', cls: 'k-btn--danger' }]);
    if (!k) return;
    if (k === 'replace') { state = r.state; ui.tdraft = null; } else state.charges = state.charges.concat(m.added);
    if (save()) toast(k === 'replace' ? 'Copia importada (sustituida)' : m.added.length + ' cargas añadidas');
    render();
  }
  async function importCsv(text) {
    const r = MC.parseCsv(text, S());
    if (r.error) { toast(r.error, true); return; }
    const good = r.rows.filter((x) => x.charge).map((x) => x.charge), bad = r.rows.filter((x) => x.error);
    const m = MC.mergeCharges(state.charges, good);
    const body = [h('p', {}, r.rows.length + ' filas: ' + good.length + ' válidas y ' + bad.length + ' con errores. Nuevas: ' + m.added.length + '; repetidas (se omiten): ' + m.dup + '.')];
    if (bad.length) body.push(h('p', { class: 'help' }, bad.slice(0, 5).map((b) => 'Fila ' + b.line + ': ' + b.error).join(' · ') + (bad.length > 5 ? ' …' : '')));
    if (!m.added.length) { await ask('Importar CSV', body.concat(['No hay nada nuevo que importar.']), [{ key: null, label: 'Cerrar' }]); return; }
    const k = await ask('Importar CSV', body, [{ key: null, label: 'Cancelar' }, { key: 'ok', label: 'Importar ' + m.added.length, cls: 'k-btn--primary' }]);
    if (k !== 'ok') return;
    state.charges = state.charges.concat(m.added);
    if (save()) toast(m.added.length + ' cargas importadas');
    render();
  }
  function dataCard() {
    const btn = (t, f, id) => h('button', { type: 'button', class: 'k-btn', id: id || null, onclick: f }, t);
    return [
      card(h('h2', {}, 'Copia de seguridad'),
        h('p', { class: 'sub' }, 'Exporta todo (cargas y ajustes) a un archivo JSON, o recupéralo en este u otro dispositivo.'),
        h('div', { class: 'btn-row' }, btn('Exportar JSON', exportJson, 'btn-export-json'), btn('Importar JSON', () => pickFile('.json,application/json', importJson), 'btn-import-json'))),
      card(h('h2', {}, 'CSV (Excel)'),
        h('p', { class: 'sub' }, 'Columnas separadas por «;», decimales con coma, UTF-8 con BOM. Al importar también se admite «,» como separador y punto decimal, y fechas dd/mm/aaaa o aaaa-mm-dd; no se duplican cargas ya existentes.'),
        h('div', { class: 'btn-row' },
          btn('Exportar CSV', () => { download('mi-carga-' + stamp() + '.csv', '﻿' + MC.toCsv(state.charges), 'text/csv;charset=utf-8'); toast('CSV exportado'); }, 'btn-export-csv'),
          btn('Importar CSV', () => pickFile('.csv,text/csv,text/plain', importCsv), 'btn-import-csv'),
          btn('Descargar plantilla CSV', () => download('mi-carga-plantilla.csv', '﻿' + MC.csvTemplate(), 'text/csv;charset=utf-8'), 'btn-plantilla'))),
      card(h('h2', {}, 'Privacidad'),
        h('p', { class: 'sub' }, 'Tus datos se guardan solo en este iPhone. No hay cuentas, servidores, analítica ni rastreadores.'),
        h('div', { class: 'btn-row' }, h('button', { type: 'button', class: 'k-btn k-btn--danger', id: 'btn-borrar-todo', onclick: async () => {
          if (await confirmDel('¿Borrar todos los datos?', 'Se borrarán todas las cargas y se restablecerán los ajustes. Exporta una copia antes si quieres conservarla.', 'Borrar todo')) {
            state = MC.defaultState(); ui.tdraft = null; save(); toast('Datos borrados'); render();
          }
        } }, 'Borrar todos los datos'))),
      card(h('h2', {}, 'Apps hermanas'),
        [['Mi entrenador', 'Fuerza, caminata y nutrición', 'https://prodesin.github.io/mi-entrenador/'], ['Mi menú', 'Menú semanal y compra', 'https://prodesin.github.io/mi-menu/'], ['Mi tensión', 'Registro de tensión arterial', 'https://prodesin.github.io/mi-tension/']]
          .map(([n, s, u]) => h('a', { class: 'link-row', href: u, rel: 'noopener' }, h('span', {}, n, h('small', {}, s)), h('i', { 'aria-hidden': 'true' }, '›'))))
    ];
  }
  function tabAjustes() {
    return [h('h1', {}, 'Ajustes'), h('div', { class: 'cols' }, h('div', { class: 'col' }, tariffCard()), h('div', { class: 'col' }, [carCard(), pubCard(), dataCard()]))];
  }

  /* ---------- Render principal ---------- */
  function render() {
    const app = document.getElementById('app');
    const builders = { cargas: tabCargas, resumen: tabResumen, comparar: tabComparar, ajustes: tabAjustes };
    const area = h('div', { class: 'area', role: 'tabpanel', id: 'panel-' + ui.tab, 'aria-labelledby': 'tab-' + ui.tab, tabindex: '-1' },
      DEMO ? h('div', { class: 'demo-banner' }, 'Modo demo: datos de ejemplo que no se guardan.') : null, builders[ui.tab]());
    const bar = h('nav', { class: 'tabbar', role: 'tablist', 'aria-orientation': 'vertical', 'aria-label': 'Secciones' },
      TABS.map(([id, label]) => h('button', { type: 'button', role: 'tab', id: 'tab-' + id, 'aria-selected': String(id === ui.tab), 'aria-controls': 'panel-' + id, tabindex: id === ui.tab ? '0' : '-1',
        onclick: () => { if (ui.tab !== id) { ui.tab = id; render(); window.scrollTo(0, 0); } },
        onkeydown: (e) => {
          const i = TABS.findIndex((t) => t[0] === ui.tab);
          const n = e.key === 'ArrowDown' || e.key === 'ArrowRight' ? i + 1 : e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? i - 1 : null;
          if (n === null) return;
          e.preventDefault(); ui.tab = TABS[(n + TABS.length) % TABS.length][0]; render(); document.getElementById('tab-' + ui.tab).focus();
        } }, icon(id), h('span', {}, label))));
    app.replaceChildren(h('div', { class: 'areas' }, area), bar);
  }

  /* ---------- Arranque ---------- */
  state = loadState();
  render();
  if (startupWarn) toast(startupWarn, true);

  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
    window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
  }

  /* Lado del rail: si la safe area grande queda a la izquierda, el rail va a la izquierda. */
  const probe = document.createElement('div');
  probe.setAttribute('aria-hidden', 'true');
  probe.style.cssText = 'position:fixed;visibility:hidden;pointer-events:none;width:0;height:0;padding-left:env(safe-area-inset-left,0px);padding-right:env(safe-area-inset-right,0px)';
  document.body.appendChild(probe);
  function syncRailSide() {
    const cs = getComputedStyle(probe);
    document.documentElement.dataset.rail = (parseFloat(cs.paddingLeft) || 0) > (parseFloat(cs.paddingRight) || 0) ? 'left' : 'right';
  }
  syncRailSide();
  window.addEventListener('resize', syncRailSide);
  window.addEventListener('orientationchange', syncRailSide);
})();
