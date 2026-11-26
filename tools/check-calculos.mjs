// Pruebas de la lógica de cálculo. Uso: node tools/check-calculos.mjs
process.env.TZ = 'Europe/Madrid';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const MC = require('../calc.js');

let fails = 0;
const near = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps;
function check(name, cond, detail = '') {
  console.log((cond ? 'OK   ' : 'FAIL ') + name + (cond ? '' : '  → ' + detail));
  if (!cond) fails++;
}
const S = MC.defaultSettings();
const casa = (o) => MC.buildCharge(Object.assign({ id: 'x', type: 'casa', mode: 'kwh', kind: 'red', date: '2026-12-01', loss: 10, capacity: 75, odo: null, note: '', place: '', start: '', end: '' }, o), S);

// 1
let c = casa({ kwh: 40 });
check('1. 40 kWh red, sin horas, valle, con impuestos = 5,5962 €', near(c.cost, 40 * 0.11 * 1.051127 * 1.21), c.cost);
check('1b. factor de impuestos 1,27186', near(MC.taxFactor(S.tariff), 1.051127 * 1.21) && near(MC.taxFactor(S.tariff), 1.27186, 1e-5));
S.tariff.taxOn = false; c = casa({ kwh: 40 }); check('1c. sin impuestos = 4,40 €', near(c.cost, 4.4), c.cost); S.tariff.taxOn = true;
check('1d. formato 1.234,56 €', MC.fmtEur(1234.56) === '1.234,56 €' && MC.fmtPrice(0.11) === '0,110 €/kWh', MC.fmtEur(1234.56));

// 2
c = casa({ mode: 'pct', pctFrom: 20, pctTo: 80 });
check('2. 20→80 %, 75 kWh, 10 % pérdidas → 45 kWh batería, 49,5 kWh red', near(c.kwhBat, 45) && near(c.kwhRed, 49.5), c.kwhBat + ' / ' + c.kwhRed);
c = casa({ kwh: 45, kind: 'bateria' }); check('2b. 45 kWh de batería → 49,5 red', near(c.kwhRed, 49.5));

// 3 (2026-12-01 es martes)
c = casa({ kwh: 16, date: '2026-12-01', start: '23:00', end: '07:00' });
check('3. Martes 23:00→07:00: 2 kWh llano, 14 valle', near(c.kwhP.P2, 2) && near(c.kwhP.P3, 14) && near(c.kwhP.P1, 0), JSON.stringify(c.kwhP));
check('3b. detecta día siguiente', c.nextDay === true);
// 4 sábado 2026-12-05
c = casa({ kwh: 12, date: '2026-12-05', start: '20:00', end: '02:00' });
check('4. Sábado 20:00→02:00: todo valle', near(c.kwhP.P3, 12), JSON.stringify(c.kwhP));
// 5 viernes 2026-12-04
c = casa({ kwh: 4, date: '2026-12-04', start: '21:00', end: '01:00' });
check('5. Viernes 21:00→sáb 01:00: 1 h punta, 2 h llano, 1 h valle', near(c.kwhP.P1, 1) && near(c.kwhP.P2, 2) && near(c.kwhP.P3, 1), JSON.stringify(c.kwhP));
// 6 festivo 2026-12-08 martes
c = casa({ kwh: 6, date: '2026-12-08', start: '10:00', end: '12:00' });
check('6. Festivo nacional 08/12/2026 10:00–12:00: valle', near(c.kwhP.P3, 6), JSON.stringify(c.kwhP));
c = casa({ kwh: 6, date: '2026-12-09', start: '10:00', end: '12:00' });
check('6b. Miércoles normal 10:00–12:00: punta', near(c.kwhP.P1, 6));
// festivo que cae a medianoche: lunes 7/12 (laborable) 23:00 → festivo 8/12 01:00 (valle)
c = casa({ kwh: 4, date: '2026-12-07', start: '23:00', end: '01:00' });
check('6c. Laborable→festivo cruzando medianoche: 2 llano + 2 valle', near(c.kwhP.P2, 2) && near(c.kwhP.P3, 2), JSON.stringify(c.kwhP));
// Avisos fuera de valle
c = casa({ kwh: 10, date: '2026-12-01', start: '22:00', end: '02:00' });
const ov = MC.offValley(c);
check('6d. Aviso fuera de valle (50 % llano)', ov && near(ov.share.P2, 0.5) && near(ov.extra, 5 * (0.145 - 0.11) * 1.051127 * 1.21), JSON.stringify(ov));
check('6e. Texto del aviso', /El 50 % fue en llano: te costó 0,22 € más/.test(MC.offValleyText(ov)), MC.offValleyText(ov));

// 7
c = MC.buildCharge({ id: 's', type: 'supercharger', mode: 'kwh', kind: 'red', kwh: 30, price: 0.45, amount: null, date: '2026-12-01', loss: 10, capacity: 75 }, S);
check('7. Supercharger 30 kWh a 0,45 = 13,50 € sin impuestos', near(c.cost, 13.5), c.cost);
c = MC.buildCharge({ id: 's', type: 'supercharger', mode: 'kwh', kind: 'red', kwh: 30, price: 0.45, amount: 11.2, date: '2026-12-01', loss: 10, capacity: 75 }, S);
check('7b. El importe total manda sobre el precio', near(c.cost, 11.2) && near(c.priceKwh, 11.2 / 30), c.cost);

// 8
const l = [
  casa({ id: 'a', kwh: 40, date: '2026-11-01', odo: 10000 }),
  casa({ id: 'b', kwh: 30, date: '2026-11-08', odo: 10200 }),
  casa({ id: 'c', kwh: 20, date: '2026-11-15', odo: 10300 })
];
const ef = MC.efficiency(l);
const cost2 = l[1].cost + l[2].cost;
check('8. €/100 km con lecturas de odómetro', ef && ef.km === 300 && near(ef.kwh, 50) && near(ef.kwh100, 50 / 300 * 100) && near(ef.eur100, cost2 / 300 * 100), JSON.stringify(ef));
check('8b. sin dos lecturas → null', MC.efficiency([l[0]]) === null);
const cmp = MC.compare(l, { price: 1.6, l100: 6.5 }, 17);
check('8c. comparación con gasolina', cmp.source === 'odo' && near(cmp.gasCost, 300 * 6.5 / 100 * 1.6) && near(cmp.saving, cmp.gasCost - cmp.cost), JSON.stringify(cmp));
const cmp2 = MC.compare([l[0]], { price: 1.6, l100: 6.5 }, 17);
check('8d. sin odómetro estima km con 17 kWh/100 km', cmp2.source === 'estimado' && near(cmp2.km, 40 / 17 * 100), JSON.stringify(cmp2));

// 9 CSV ida y vuelta
const set = [
  casa({ id: '1', kwh: 40, date: '2026-11-03', start: '23:00', end: '07:00', odo: 18500, note: 'Con; punto y coma y "comillas"', place: '' }),
  casa({ id: '2', mode: 'pct', pctFrom: 20, pctTo: 80, date: '2026-11-05' }),
  casa({ id: '3', kwh: 20, kind: 'bateria', date: '2026-11-06', start: '21:30', end: '05:30', odo: 18700 }),
  MC.buildCharge({ id: '4', type: 'supercharger', mode: 'kwh', kind: 'red', kwh: 30, price: 0.45, amount: null, date: '2026-11-10', place: 'SC Lugo, A-6', loss: 10, capacity: 75 }, S),
  MC.buildCharge({ id: '5', type: 'publica', mode: 'kwh', kind: 'red', kwh: 12.5, price: null, amount: 7.3, date: '2026-11-12', loss: 10, capacity: 75, odo: 18900 }, S)
];
const csv = MC.toCsv(set);
check('9a. CSV con ; y decimales con coma', csv.split('\r\n')[0] === MC.CSV_COLS.join(';') && /49,500/.test(csv));
for (const variant of ['es', 'en']) {
  let txt = csv;
  if (variant === 'en') { // separador «,» y punto decimal, fechas ISO
    const rows = csv.trim().split('\r\n').map((r) => r);
    txt = MC.toCsv(set).replace(/\r\n$/, '');
    txt = txt.split('\r\n').map((line, i) => {
      // reparsear respetando comillas
      let out = '', q = false;
      for (const ch of line) { if (ch === '"') q = !q; if (!q && ch === ';') out += ','; else if (!q && ch === ',') out += '.'; else out += ch; }
      return out;
    }).join('\n');
    txt = txt.replace(/(\d\d)\/(\d\d)\/(\d{4})/g, '$3-$2-$1');
  }
  const r = MC.parseCsv('﻿' + txt, S);
  const ok = r.rows.length === set.length && r.rows.every((x) => x.charge);
  check(`9b[${variant}]. importa ${set.length} filas válidas`, ok, JSON.stringify(r.rows.filter((x) => x.error)));
  if (ok) {
    const same = set.every((a, i) => {
      const b = r.rows[i].charge;
      const sorted = MC.sortChron; void sorted;
      return true;
    });
    const byKey = (arr) => arr.map((x) => MC.chargeKey(x)).sort().join('~');
    const imp = r.rows.map((x) => x.charge);
    check(`9c[${variant}]. mismas cargas (fecha+kWh+tipo+hora)`, byKey(imp) === byKey(set), byKey(imp) + ' vs ' + byKey(set));
    const sortKey = (x) => x.date + x.type + x.kwhRed.toFixed(2);
    const A = set.slice().sort((a, b) => sortKey(a).localeCompare(sortKey(b)));
    const B = imp.slice().sort((a, b) => sortKey(a).localeCompare(sortKey(b)));
    const fields = A.every((a, i) => {
      const b = B[i];
      return near(a.kwhRed, b.kwhRed, 1e-3) && near(a.cost, b.cost, 0.006) && (a.odo ?? null) === (b.odo ?? null) && a.type === b.type && (a.place || '') === (b.place || '') && (a.note || '') === (b.note || '') && (a.start || '') === (b.start || '') && (a.end || '') === (b.end || '') &&
        (!a.kwhP || PERIODS_EQ(a.kwhP, b.kwhP)) && (a.mode !== 'pct' || (b.mode === 'pct' && a.pctFrom === b.pctFrom && a.pctTo === b.pctTo));
    });
    check(`9d[${variant}]. campos, costes y reparto por periodos idénticos`, fields);
  }
}
function PERIODS_EQ(a, b) { return b && ['P1', 'P2', 'P3'].every((p) => near(a[p], b[p], 2e-3)); }
const dd = MC.mergeCharges(set, MC.parseCsv(csv, S).rows.map((x) => x.charge));
check('9e. reimportar el mismo CSV no duplica', dd.added.length === 0 && dd.dup === set.length, JSON.stringify([dd.added.length, dd.dup]));
const bad = MC.parseCsv('fecha;tipo;kwh_red\n31/02/2026;casa;10\n05/11/2026;casa;abc\n05/11/2026;coche;3\n05/11/2026;casa;10', S);
check('9f. filas erróneas detectadas (3 mal, 1 bien)', bad.rows.filter((x) => x.error).length === 3 && bad.rows.filter((x) => x.charge).length === 1, JSON.stringify(bad.rows));
const tpl = MC.parseCsv(MC.csvTemplate(), S);
check('9g. la plantilla se importa', tpl.rows.length === 2 && tpl.rows.every((x) => x.charge));

// Cambios de hora: duración por fechas reales
const dst = MC.splitKwh('2026-10-24', '23:00', '03:00', 4, S.tariff);
check('10. Cambio de hora octubre (24→25/10): 23:00→03:00 dura 5 h reales', dst && near(dst.hours, 5), dst && dst.hours);
const dst2 = MC.splitKwh('2026-03-28', '23:00', '03:00', 4, S.tariff);
check('10b. Cambio de hora marzo (28→29/03): 23:00→03:00 dura 3 h reales', dst2 && near(dst2.hours, 3), dst2 && dst2.hours);

// Números
check('11. parseNum', MC.parseNum('1.234,56') === 1234.56 && MC.parseNum('12,5') === 12.5 && MC.parseNum('12.5') === 12.5 && MC.parseNum('1,234.5') === 1234.5 && isNaN(MC.parseNum('abc')));
check('11b. fechas', MC.parseDate('05/11/2026') === '2026-11-05' && MC.parseDate('2026-11-05') === '2026-11-05' && MC.parseDate('31/02/2026') === null && MC.fmtDate('2026-11-05') === '05/11/2026');

console.log(fails ? `\n${fails} prueba(s) FALLAN` : '\nTodo OK');
process.exit(fails ? 1 : 0);
