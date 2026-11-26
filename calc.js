/* Mi carga — lógica pura (sin DOM). Se usa en el navegador (global `MC`) y en Node (require).
 * Los periodos se calculan con la hora local de reloj; la duración de la carga, con fechas reales
 * (así los cambios de hora de marzo/octubre no falsean el reparto). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.MC = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const SCHEMA = 1;
  const TZ = 'Europe/Madrid';
  const PERIODS = ['P1', 'P2', 'P3'];
  const PERIOD_NAME = { P1: 'Punta', P2: 'Llano', P3: 'Valle' };
  const TYPES = ['casa', 'publica', 'supercharger'];
  const TYPE_NAME = { casa: 'Casa', publica: 'Pública', supercharger: 'Supercharger' };

  /* ---------- Valores por defecto ---------- */
  const NATURGY_PRICES = { P1: 0.218, P2: 0.145, P3: 0.11 };
  const WEEKDAY = (() => {
    const a = [];
    for (let h = 0; h < 24; h++) a.push(h < 8 ? 'P3' : h < 10 ? 'P2' : h < 14 ? 'P1' : h < 18 ? 'P2' : h < 22 ? 'P1' : 'P2');
    return a;
  })();
  const HOLIDAYS = [];
  [2026, 2027].forEach((y) => ['01-01', '01-06', '05-01', '08-15', '10-12', '11-01', '12-06', '12-08', '12-25'].forEach((d) => HOLIDAYS.push(y + '-' + d)));

  function defaultTariff() {
    return {
      name: 'Naturgy Noche Luz ECO',
      prices: Object.assign({}, NATURGY_PRICES),
      taxOn: true,
      iee: 5.1127,
      iva: 21,
      weekday: WEEKDAY.slice(),
      holidays: HOLIDAYS.slice(),
      editedAt: null,
      log: []
    };
  }
  function defaultSettings() {
    return {
      tariff: defaultTariff(),
      car: { capacity: 75, loss: 10, kwh100: 17, defaultPeriod: 'P3' },
      pub: { publica: 0.45, supercharger: 0.45 },
      gas: { price: 1.6, l100: 6.5 }
    };
  }
  function defaultState() { return { schema: SCHEMA, settings: defaultSettings(), charges: [] }; }

  /* ---------- Números y fechas ---------- */
  function fmtNum(n, d) {
    if (d === undefined) d = 2;
    if (n === null || n === undefined || !isFinite(n)) return '—';
    const s = Math.abs(n).toFixed(d);
    const parts = s.split('.');
    const int = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, '.');
    const neg = n < 0 && Number(s) !== 0;
    return (neg ? '−' : '') + int + (parts[1] ? ',' + parts[1] : '');
  }
  const fmtEur = (n, d) => fmtNum(n, d === undefined ? 2 : d) + ' €';
  const fmtKwh = (n, d) => fmtNum(n, d === undefined ? 1 : d) + ' kWh';
  const fmtPrice = (n, d) => fmtNum(n, d === undefined ? 3 : d) + ' €/kWh';
  /** Número para un campo de texto: coma decimal, sin separador de miles. */
  function numToInput(n, d, minD) {
    if (n === null || n === undefined || n === '' || !isFinite(n)) return '';
    let s = Number(n).toFixed(d === undefined ? 4 : d);
    if (s.indexOf('.') >= 0) {
      s = s.replace(/0+$/, '').replace(/\.$/, '');
      const have = s.indexOf('.') >= 0 ? s.length - s.indexOf('.') - 1 : 0;
      if (minD && have < minD) s = Number(s).toFixed(minD);
    }
    return s.replace('.', ',');
  }
  /** Admite «1.234,56», «1234,56», «1,234.56», «12.5» y «12,5». Devuelve NaN si no es número. */
  function parseNum(v) {
    if (typeof v === 'number') return v;
    let s = String(v === undefined || v === null ? '' : v).trim().replace(/[\s €%]/g, '');
    if (s === '') return NaN;
    const c = s.lastIndexOf(','), p = s.lastIndexOf('.');
    if (c >= 0 && p >= 0) {
      if (c > p) s = s.replace(/\./g, '').replace(',', '.');
      else s = s.replace(/,/g, '');
    } else if (c >= 0) {
      s = s.replace(/,(?=.*,)/g, '').replace(',', '.');
    }
    if (!/^[-+]?(\d+\.?\d*|\.\d+)$/.test(s)) return NaN;
    return Number(s);
  }
  const pad2 = (n) => (n < 10 ? '0' : '') + n;
  function ymd(d) { return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
  function validYmd(s) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || '');
    if (!m) return false;
    const d = new Date(+m[1], +m[2] - 1, +m[3]);
    return d.getFullYear() === +m[1] && d.getMonth() === +m[2] - 1 && d.getDate() === +m[3];
  }
  /** «dd/mm/aaaa» o «aaaa-mm-dd» → «aaaa-mm-dd» (o null). */
  function parseDate(s) {
    s = String(s || '').trim();
    let m = /^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{4})$/.exec(s);
    let out = null;
    if (m) out = m[3] + '-' + pad2(+m[2]) + '-' + pad2(+m[1]);
    else if ((m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s))) out = m[1] + '-' + pad2(+m[2]) + '-' + pad2(+m[3]);
    return out && validYmd(out) ? out : null;
  }
  function fmtDate(s) { return validYmd(s) ? s.slice(8, 10) + '/' + s.slice(5, 7) + '/' + s.slice(0, 4) : ''; }
  /** Hoy en Europe/Madrid como aaaa-mm-dd. */
  function todayStr(now) {
    const parts = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now || new Date());
    const g = (t) => parts.find((p) => p.type === t).value;
    return g('year') + '-' + g('month') + '-' + g('day');
  }
  function addDays(s, n) { const [y, m, d] = s.split('-').map(Number); return ymd(new Date(y, m - 1, d + n)); }
  function parseTime(s) {
    const m = /^(\d{1,2}):(\d{2})(?::\d{2})?$/.exec(String(s || '').trim());
    if (!m || +m[1] > 23 || +m[2] > 59) return null;
    return pad2(+m[1]) + ':' + m[2];
  }
  const toMin = (t) => +t.slice(0, 2) * 60 + +t.slice(3, 5);
  function localDate(dateStr, hhmm) {
    const [y, m, d] = dateStr.split('-').map(Number);
    return new Date(y, m - 1, d, +hhmm.slice(0, 2), +hhmm.slice(3, 5), 0, 0);
  }
  const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  const MONTHS_SHORT = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  const monthLabel = (key) => MONTHS[+key.slice(5, 7) - 1] + ' de ' + key.slice(0, 4);

  /* ---------- Tarifa ---------- */
  const taxFactor = (t) => (t.taxOn ? (1 + t.iee / 100) * (1 + t.iva / 100) : 1);

  function periodAt(dateStr, hour, tariff) {
    const [y, m, d] = dateStr.split('-').map(Number);
    const dow = new Date(y, m - 1, d).getDay();
    if (dow === 0 || dow === 6 || (tariff.holidays || []).indexOf(dateStr) >= 0) return 'P3';
    return (tariff.weekday && tariff.weekday[hour]) || 'P2';
  }

  /** Reparte `kwh` de forma uniforme en el tiempo entre periodos. null si las horas no son válidas. */
  function splitKwh(dateStr, start, end, kwh, tariff) {
    start = parseTime(start); end = parseTime(end);
    if (!start || !end || !validYmd(dateStr)) return null;
    const sm = toMin(start), em = toMin(end);
    if (sm === em) return null;
    const nextDay = em < sm;
    const s = localDate(dateStr, start);
    const e = localDate(nextDay ? addDays(dateStr, 1) : dateStr, end);
    const eMs = e.getTime();
    let t = s.getTime();
    if (eMs <= t) return null;
    const ms = { P1: 0, P2: 0, P3: 0 };
    while (t < eMs) {
      const d = new Date(t);
      const next = Math.min(t + (60 - d.getMinutes()) * 60000, eMs);
      ms[periodAt(ymd(d), d.getHours(), tariff)] += next - t;
      t = next;
    }
    const total = ms.P1 + ms.P2 + ms.P3;
    return { P1: (kwh * ms.P1) / total, P2: (kwh * ms.P2) / total, P3: (kwh * ms.P3) / total, hours: total / 3600000, nextDay };
  }

  /* ---------- Carga ---------- */
  function newId() { return 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }

  function validateCharge(c) {
    if (!validYmd(c.date)) return 'La fecha no es válida.';
    if (TYPES.indexOf(c.type) < 0) return 'El tipo de carga no es válido.';
    if (c.mode === 'pct') {
      const a = c.pctFrom, b = c.pctTo;
      if (!isFinite(a) || !isFinite(b) || a < 0 || b > 100) return 'Indica el % inicial y el final (entre 0 y 100).';
      if (b <= a) return 'El % final debe ser mayor que el inicial.';
      if (!(c.capacity > 0)) return 'Indica la capacidad de la batería.';
    } else if (!(c.kwh > 0)) return 'Indica los kWh cargados (mayores que 0).';
    if (c.start || c.end) {
      if (!parseTime(c.start) || !parseTime(c.end)) return 'Rellena la hora de inicio y la de fin, o deja las dos vacías.';
      if (toMin(parseTime(c.start)) === toMin(parseTime(c.end))) return 'La hora de inicio y la de fin no pueden ser iguales.';
    }
    if (c.type !== 'casa' && c.amount !== null && c.amount !== undefined && !(c.amount >= 0)) return 'El importe no es válido.';
    return null;
  }

  /** Calcula los campos derivados. `snap` = precios/impuestos a usar (por defecto los de la tarifa actual). */
  function derive(c, S, snap) {
    const t = S.tariff;
    snap = snap || { prices: Object.assign({}, t.prices), taxFactor: taxFactor(t) };
    const loss = (isFinite(c.loss) ? c.loss : S.car.loss) / 100;
    let red, bat;
    if (c.mode === 'pct') { bat = ((c.pctTo - c.pctFrom) / 100) * c.capacity; red = bat * (1 + loss); }
    else if (c.kind === 'bateria') { bat = c.kwh; red = bat * (1 + loss); }
    else { red = c.kwh; bat = red / (1 + loss); }
    const out = { kwhRed: red, kwhBat: bat, prices: snap.prices, taxFactor: snap.taxFactor, kwhP: null, nextDay: false };
    if (c.type === 'casa') {
      const sp = c.start && c.end ? splitKwh(c.date, c.start, c.end, red, t) : null;
      let kp;
      if (sp) { kp = { P1: sp.P1, P2: sp.P2, P3: sp.P3 }; out.nextDay = sp.nextDay; }
      else { kp = { P1: 0, P2: 0, P3: 0 }; kp[S.car.defaultPeriod || 'P3'] = red; }
      out.kwhP = kp;
      out.cost = PERIODS.reduce((s, p) => s + kp[p] * snap.prices[p], 0) * snap.taxFactor;
    } else {
      out.cost = c.amount > 0 ? c.amount : red * (c.price > 0 ? c.price : 0);
    }
    out.priceKwh = red > 0 ? out.cost / red : 0;
    out.period = dominant(out.kwhP);
    return out;
  }
  function dominant(kp) {
    if (!kp) return null;
    return PERIODS.reduce((b, p) => (kp[p] > kp[b] ? p : b), 'P3');
  }
  /** Aviso de carga fuera del valle: {share:{P1,P2}, extra} o null. */
  function offValley(c) {
    if (c.type !== 'casa' || !c.kwhP || !(c.kwhRed > 0)) return null;
    const pr = c.prices, tf = c.taxFactor;
    let extra = 0;
    const share = {};
    ['P1', 'P2'].forEach((p) => {
      if (c.kwhP[p] > 1e-9) { share[p] = c.kwhP[p] / c.kwhRed; extra += c.kwhP[p] * (pr[p] - pr.P3) * tf; }
    });
    if (!Object.keys(share).length || extra <= 0.005) return null;
    return { share, extra };
  }
  function offValleyText(ov) {
    const parts = Object.keys(ov.share).map((p) => ({ p, pct: Math.round(ov.share[p] * 100) }));
    const label = (x) => x.pct >= 100 ? 'Toda la carga fue en ' + PERIOD_NAME[x.p].toLowerCase() : 'El ' + x.pct + ' % fue en ' + PERIOD_NAME[x.p].toLowerCase();
    let txt = parts.length === 1 ? label(parts[0]) : label(parts[0]) + ' y el ' + parts[1].pct + ' % en ' + PERIOD_NAME[parts[1].p].toLowerCase();
    return txt + ': te costó ' + fmtEur(ov.extra) + ' más';
  }

  /** Crea una carga completa a partir de los datos de entrada. */
  function buildCharge(input, S, snap) {
    const c = Object.assign({}, input);
    return Object.assign(c, derive(c, S, snap));
  }
  /** Recalcula todas las cargas de casa con la tarifa actual (precios nuevos). */
  function recalcAll(charges, S) {
    return charges.map((c) => (c.type === 'casa' ? Object.assign({}, c, derive(c, S)) : c));
  }
  const chargeKey = (c) => [c.date, Math.round(c.kwhRed * 100), c.type, c.start || ''].join('|');

  /* ---------- Estadísticas ---------- */
  function sumCharges(list) {
    const r = { cost: 0, kwh: 0, count: list.length, byType: {} };
    TYPES.forEach((t) => (r.byType[t] = { cost: 0, kwh: 0, count: 0 }));
    list.forEach((c) => {
      r.cost += c.cost; r.kwh += c.kwhRed;
      const b = r.byType[c.type]; b.cost += c.cost; b.kwh += c.kwhRed; b.count++;
    });
    r.avg = r.kwh > 0 ? r.cost / r.kwh : null;
    return r;
  }
  const sortChron = (a, b) => (a.date + (a.start || '') + String(1e9 + (a.odo || 0))).localeCompare(b.date + (b.start || '') + String(1e9 + (b.odo || 0)));
  function monthTotals(charges, year) {
    const out = [];
    for (let m = 0; m < 12; m++) {
      const key = year + '-' + pad2(m + 1);
      out.push(Object.assign({ key, month: m }, sumCharges(charges.filter((c) => c.date.slice(0, 7) === key))));
    }
    return out;
  }
  function yearTotals(charges) {
    const years = Array.from(new Set(charges.map((c) => +c.date.slice(0, 4)))).sort((a, b) => b - a);
    return years.map((y) => Object.assign({ year: y }, sumCharges(charges.filter((c) => +c.date.slice(0, 4) === y))));
  }
  /** €/100 km y kWh/100 km con lecturas de odómetro. La energía es la cargada DESPUÉS de la primera lectura
   *  hasta la última incluida (cada carga repone lo gastado desde la anterior). Aproximado. */
  function efficiency(list) {
    const rd = list.filter((c) => c.odo !== null && c.odo !== undefined && isFinite(c.odo)).sort(sortChron);
    if (rd.length < 2) return null;
    const first = rd[0], last = rd[rd.length - 1];
    const km = last.odo - first.odo;
    if (!(km > 0)) return null;
    const between = rd.slice(1);
    const kwh = between.reduce((s, c) => s + c.kwhRed, 0);
    const cost = between.reduce((s, c) => s + c.cost, 0);
    // Cargas sin odómetro entre ambas lecturas también cuentan
    const extra = list.filter((c) => !(c.odo !== null && c.odo !== undefined && isFinite(c.odo)) && sortChron(c, first) > 0 && sortChron(c, last) < 0);
    const kwhAll = kwh + extra.reduce((s, c) => s + c.kwhRed, 0);
    const costAll = cost + extra.reduce((s, c) => s + c.cost, 0);
    return { km, kwh: kwhAll, cost: costAll, kwh100: (kwhAll / km) * 100, eur100: (costAll / km) * 100, readings: rd.length, from: first.date, to: last.date };
  }
  /** Comparación con gasolina para un conjunto de cargas. */
  function compare(list, gas, kwh100Def) {
    if (!list.length) return null;
    const eff = efficiency(list);
    const tot = sumCharges(list);
    let km, kwh, cost, source;
    if (eff) { km = eff.km; kwh = eff.kwh; cost = eff.cost; source = 'odo'; }
    else { kwh = tot.kwh; cost = tot.cost; km = kwh10(kwh, kwh100Def); source = 'estimado'; }
    const gasCost = ((km * gas.l100) / 100) * gas.price;
    const saving = gasCost - cost;
    return {
      source, km, kwh, cost, gasCost, saving, pct: gasCost > 0 ? (saving / gasCost) * 100 : null,
      elec100: km > 0 ? (cost / km) * 100 : null, gas100: (gas.l100 * gas.price),
      kwh100: km > 0 ? (kwh / km) * 100 : null
    };
  }
  const kwh10 = (kwh, k100) => (k100 > 0 ? (kwh / k100) * 100 : 0);

  /* ---------- CSV ---------- */
  const CSV_COLS = ['fecha', 'tipo', 'lugar', 'kwh_red', 'kwh_bateria', 'pct_inicio', 'pct_fin', 'hora_inicio', 'hora_fin', 'odometro_km', 'precio_kwh', 'coste_eur', 'kwh_punta', 'kwh_llano', 'kwh_valle', 'nota'];
  const csvNum = (n, d) => (n === null || n === undefined || !isFinite(n) ? '' : Number(n).toFixed(d).replace('.', ','));
  function csvEsc(s) {
    s = String(s === null || s === undefined ? '' : s);
    return /[;,"\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }
  function toCsv(charges) {
    const rows = [CSV_COLS.join(';')];
    charges.slice().sort(sortChron).forEach((c) => {
      const kp = c.kwhP || {};
      rows.push([
        fmtDate(c.date), c.type, csvEsc(c.place), csvNum(c.kwhRed, 3), csvNum(c.kwhBat, 3),
        c.mode === 'pct' ? csvNum(c.pctFrom, 1) : '', c.mode === 'pct' ? csvNum(c.pctTo, 1) : '',
        c.start || '', c.end || '', csvNum(c.odo, 0), csvNum(c.priceKwh, 4), csvNum(c.cost, 2),
        c.kwhP ? csvNum(kp.P1, 3) : '', c.kwhP ? csvNum(kp.P2, 3) : '', c.kwhP ? csvNum(kp.P3, 3) : '', csvEsc(c.note)
      ].join(';'));
    });
    return rows.join('\r\n') + '\r\n';
  }
  function csvTemplate() {
    return [CSV_COLS.join(';'),
      '26/11/2026;casa;;40,000;;;;23:00;07:00;18500;;;;;;Carga nocturna en casa',
      '20/11/2026;supercharger;Supercharger de Lugo;30,000;;;;;;18300;0,45;13,50;;;;Viaje'
    ].join('\r\n') + '\r\n';
  }
  function parseCsvRows(text, sep) {
    const rows = []; let row = [], cur = '', q = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (q) {
        if (ch === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += ch;
      } else if (ch === '"') q = true;
      else if (ch === sep) { row.push(cur); cur = ''; }
      else if (ch === '\n' || ch === '\r') {
        if (ch === '\r' && text[i + 1] === '\n') i++;
        row.push(cur); cur = ''; rows.push(row); row = [];
      } else cur += ch;
    }
    if (cur !== '' || row.length) { row.push(cur); rows.push(row); }
    return rows.filter((r) => r.some((x) => x.trim() !== ''));
  }
  const normHead = (s) => s.trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[\s\-]+/g, '_');
  const HEAD_ALIAS = { kwh: 'kwh_red', kwh_carga: 'kwh_red', importe: 'coste_eur', coste: 'coste_eur', precio: 'precio_kwh', odometro: 'odometro_km', km: 'odometro_km', hora_ini: 'hora_inicio', observaciones: 'nota', notas: 'nota' };
  function parseType(s) {
    const t = String(s || '').trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
    if (t === 'casa' || t === 'hogar') return 'casa';
    if (t === 'publica' || t === 'publico') return 'publica';
    if (t === 'supercharger' || t === 'sc' || t === 'super') return 'supercharger';
    return null;
  }
  /** Devuelve {rows:[{line, charge?, error?}], sep}. Cada charge ya está calculada. */
  function parseCsv(text, S) {
    text = String(text || '').replace(/^﻿/, '');
    const first = text.split(/\r?\n/)[0] || '';
    const count = (ch) => (first.match(new RegExp('\\' + ch, 'g')) || []).length;
    const sep = count(',') > count(';') ? ',' : ';';
    const all = parseCsvRows(text, sep);
    if (!all.length) return { rows: [], sep, error: 'El archivo está vacío.' };
    const head = all[0].map((h) => { const n = normHead(h); return HEAD_ALIAS[n] || n; });
    if (head.indexOf('fecha') < 0 || head.indexOf('tipo') < 0) return { rows: [], sep, error: 'No se reconoce la cabecera: debe incluir al menos «fecha» y «tipo».' };
    const rows = [];
    all.slice(1).forEach((cells, i) => {
      const line = i + 2;
      const g = (k) => { const ix = head.indexOf(k); return ix >= 0 && cells[ix] !== undefined ? cells[ix].trim() : ''; };
      const num = (k) => (g(k) === '' ? null : parseNum(g(k)));
      try {
        const date = parseDate(g('fecha'));
        if (!date) throw new Error('fecha no válida («' + g('fecha') + '»)');
        const type = parseType(g('tipo'));
        if (!type) throw new Error('tipo no válido («' + g('tipo') + '»)');
        const nums = {};
        ['kwh_red', 'kwh_bateria', 'pct_inicio', 'pct_fin', 'odometro_km', 'precio_kwh', 'coste_eur', 'kwh_punta', 'kwh_llano', 'kwh_valle'].forEach((k) => {
          const v = num(k);
          if (v !== null && !isFinite(v)) throw new Error('«' + k + '» no es un número');
          nums[k] = v;
        });
        const start = g('hora_inicio') ? parseTime(g('hora_inicio')) : '';
        const end = g('hora_fin') ? parseTime(g('hora_fin')) : '';
        if (start === null || end === null) throw new Error('hora no válida (usa HH:MM)');
        if ((start && !end) || (!start && end)) throw new Error('falta la hora de inicio o de fin');
        const c = { id: newId(), type, date, place: g('lugar'), start, end, odo: nums.odometro_km, note: g('nota'), createdAt: Date.now() };
        const hasPct = nums.pct_inicio !== null && nums.pct_fin !== null;
        const red = nums.kwh_red, bat = nums.kwh_bateria;
        c.loss = S.car.loss; c.capacity = S.car.capacity;
        if (red > 0 && bat > 0) c.loss = Math.max(0, (red / bat - 1) * 100);
        if (hasPct) {
          c.mode = 'pct'; c.pctFrom = nums.pct_inicio; c.pctTo = nums.pct_fin;
          const bk = bat > 0 ? bat : red > 0 ? red / (1 + c.loss / 100) : null;
          if (bk && c.pctTo > c.pctFrom) c.capacity = (bk * 100) / (c.pctTo - c.pctFrom);
        } else if (red > 0) { c.mode = 'kwh'; c.kind = 'red'; c.kwh = red; }
        else if (bat > 0) { c.mode = 'kwh'; c.kind = 'bateria'; c.kwh = bat; }
        else throw new Error('faltan los kWh (o el % inicial y final)');
        if (type !== 'casa') {
          c.price = nums.precio_kwh > 0 ? nums.precio_kwh : null; c.amount = null;
        }
        const err = validateCharge(c);
        if (err) throw new Error(err.replace(/\.$/, '').toLowerCase());
        const d = derive(c, S);
        if (type !== 'casa' && nums.coste_eur !== null) {
          const calc = c.price ? d.kwhRed * c.price : null;
          if (calc === null || Math.abs(calc - nums.coste_eur) > 0.01) c.amount = nums.coste_eur;
          if (c.amount !== null || calc === null) { d.cost = nums.coste_eur; d.priceKwh = d.kwhRed > 0 ? d.cost / d.kwhRed : 0; }
        } else if (type === 'casa') {
          const kp = { P1: nums.kwh_punta, P2: nums.kwh_llano, P3: nums.kwh_valle };
          const ks = (kp.P1 || 0) + (kp.P2 || 0) + (kp.P3 || 0);
          if (ks > 0 && Math.abs(ks - d.kwhRed) < 0.05) { d.kwhP = { P1: kp.P1 || 0, P2: kp.P2 || 0, P3: kp.P3 || 0 }; d.period = dominant(d.kwhP); }
          if (nums.coste_eur !== null) { d.cost = nums.coste_eur; d.priceKwh = d.kwhRed > 0 ? d.cost / d.kwhRed : 0; }
        }
        rows.push({ line, charge: Object.assign(c, d) });
      } catch (e) { rows.push({ line, error: e.message }); }
    });
    return { rows, sep };
  }

  /* ---------- Estado: normalizar / fusionar ---------- */
  function isObj(x) { return x && typeof x === 'object' && !Array.isArray(x); }
  function deepFill(target, src) {
    Object.keys(src).forEach((k) => {
      if (isObj(src[k]) && isObj(target[k])) deepFill(target[k], src[k]);
      else if (target[k] === undefined || target[k] === null || (typeof target[k] !== typeof src[k] && !Array.isArray(src[k]))) target[k] = src[k];
    });
    return target;
  }
  /** Valida y completa un estado (de localStorage o de un JSON importado). Devuelve {state, dropped}. */
  function normalizeState(raw) {
    if (!isObj(raw)) throw new Error('Formato no válido');
    const st = defaultState();
    if (isObj(raw.settings)) {
      st.settings = deepFill(JSON.parse(JSON.stringify(raw.settings)), defaultSettings());
      const t = st.settings.tariff;
      if (!Array.isArray(t.weekday) || t.weekday.length !== 24 || t.weekday.some((p) => PERIODS.indexOf(p) < 0)) t.weekday = WEEKDAY.slice();
      if (!Array.isArray(t.holidays)) t.holidays = HOLIDAYS.slice();
      t.holidays = t.holidays.filter(validYmd);
      if (!Array.isArray(t.log)) t.log = [];
    }
    let dropped = 0;
    const seen = {};
    (Array.isArray(raw.charges) ? raw.charges : []).forEach((c) => {
      if (isObj(c) && c.id && !seen[c.id] && validYmd(c.date) && TYPES.indexOf(c.type) >= 0 && isFinite(c.kwhRed) && isFinite(c.cost)) { seen[c.id] = 1; st.charges.push(c); }
      else dropped++;
    });
    return { state: st, dropped };
  }
  /** Fusiona por id (y por clave fecha+kWh+tipo+hora) sin duplicar. */
  function mergeCharges(current, incoming) {
    const ids = {}, keys = {};
    current.forEach((c) => { ids[c.id] = 1; keys[chargeKey(c)] = 1; });
    const added = [];
    let dup = 0;
    incoming.forEach((c) => {
      if (ids[c.id] || keys[chargeKey(c)]) dup++;
      else { added.push(c); ids[c.id] = 1; keys[chargeKey(c)] = 1; }
    });
    return { added, dup };
  }

  return {
    SCHEMA, TZ, PERIODS, PERIOD_NAME, TYPES, TYPE_NAME, NATURGY_PRICES, MONTHS, MONTHS_SHORT, CSV_COLS,
    defaultTariff, defaultSettings, defaultState,
    fmtNum, fmtEur, fmtKwh, fmtPrice, numToInput, parseNum, parseDate, fmtDate, validYmd, todayStr, addDays, parseTime, monthLabel, ymd,
    taxFactor, periodAt, splitKwh, newId, validateCharge, derive, offValley, offValleyText, buildCharge, recalcAll, chargeKey,
    sumCharges, sortChron, monthTotals, yearTotals, efficiency, compare,
    toCsv, csvTemplate, parseCsv, normalizeState, mergeCharges
  };
});
