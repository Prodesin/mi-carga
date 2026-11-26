# Mi carga

PWA estática e instalable para apuntar cada carga del Tesla Model Y y saber **cuánto cuesta de verdad**, con la tarifa de luz por periodos (Naturgy «Noche Luz ECO», 2.0TD, distribuidora Begasa, Lugo).

- Publicación: <https://prodesin.github.io/mi-carga/>
- Apps hermanas: [Mi entrenador](https://prodesin.github.io/mi-entrenador/) · [Mi menú](https://prodesin.github.io/mi-menu/) · [Mi tensión](https://prodesin.github.io/mi-tension/)

## Qué hace

- **Cargas**: registro de cargas en casa, públicas y Supercharger. Energía en kWh (de la red o de la batería) o por % de batería; horas opcionales que reparten los kWh entre punta, llano y valle (laborables, fines de semana y festivos nacionales, cruzando medianoche); aviso si parte de la carga cayó fuera del valle; odómetro y nota opcionales. Lista por meses, filtro por tipo, editar / duplicar / borrar.
- **Resumen**: este mes y este año (coste, kWh, nº de cargas, €/kWh medio, desglose por tipo), gráfica de barras por meses con selector de año, totales por año, € y kWh por 100 km (con ≥ 2 lecturas de odómetro) y ahorro frente a gasolina.
- **Comparar**: electricidad real frente a un coche de gasolina (precio y consumo editables), coste por 100 km en casa (valle) / Supercharger / gasolina y calculadora «si hago X km al mes…».
- **Ajustes**: tarifa editable (precios, impuestos, periodos por hora, festivos), coche, precios fuera de casa, copia JSON, CSV (exportar, importar, plantilla) y privacidad.

## Instalar en el iPhone

Abre la dirección en **Safari** → botón **Compartir** → **Añadir a pantalla de inicio**. Funciona sin conexión.

## Privacidad

Los datos se guardan **solo en el dispositivo** (`localStorage`, clave única `mi-carga:v1` con número de esquema). No hay servidor, cuentas, analítica ni recursos externos. Si el JSON guardado estuviera dañado, la app no lo borra: conserva una copia en `mi-carga:v1:corrupto-<fecha>`, avisa y arranca vacía. Haz copias con *Ajustes → Exportar JSON*.

## Cómo se calcula

- **kWh de la red**: modo kWh «de la red» → tal cual; «añadidos a la batería» → kWh × (1 + pérdidas). Modo %: batería = (fin − inicio) / 100 × capacidad; red = batería × (1 + pérdidas). Pérdidas por defecto 10 %, capacidad 75 kWh.
- **Casa**: con horas, los kWh se reparten de forma uniforme en el tiempo entre periodos (se usa la hora local de reloj para el periodo y las fechas reales para la duración, así los cambios de hora no falsean el reparto). Sin horas, todo en el periodo por defecto (valle). Coste = Σ kWh del periodo × precio × (1 + IEE) × (1 + IVA). Con los valores por defecto el factor es 1,27186 (5,1127 % y 21 %). El redondeo a céntimos es solo al mostrar.
- **Pública / Supercharger**: kWh × precio €/kWh (precio ya final, sin impuestos de la tarifa); si se indica el importe total pagado, manda el importe.
- **No se suman** término de potencia, alquiler de contador ni bono social: son fijos y no dependen de cargar el coche (potencia P1 0,123030 €/kW·día, P2 0,061562 €/kW·día, solo informativo).
- **€/100 km**: km = última − primera lectura de odómetro; energía y coste = lo cargado *después* de la primera lectura hasta la última incluida. Es aproximado.
- **Historial de tarifas**: cada carga guarda los precios con los que se calculó. Al guardar una tarifa nueva se pregunta si se aplica solo a las cargas nuevas o si se recalculan todas.

## Actualizar las tarifas

*Ajustes → Tarifa de la luz*: edita precios, impuestos, periodos (toca cada hora para cambiar su periodo) y festivos, y pulsa **Guardar tarifa**. «Restablecer valores de Naturgy» devuelve los valores precargados.

**Precios precargados**: energía sin impuestos P1 0,218 · P2 0,145 · P3 0,110 €/kWh, publicados en naturgy.es/hogar/luz/tarifa_noche y comprobados el **26/11/2026** (potencia ≤ 10 kW, oferta para nuevas contrataciones con vigencia hasta el 30/11/2026). El contrato real puede tener otros precios: mira la factura y edítalos. Festivos precargados: los nacionales de fecha fija de 2026 y 2027 (1 ene, 6 ene, 1 may, 15 ago, 12 oct, 1 nov, 6 dic, 8 dic, 25 dic). Gasolina 1,60 €/l: aproximación (gasolina 95 en Lugo, noviembre de 2026); Supercharger y pública 0,45 €/kWh: orientativos. Todo editable.

## CSV

Exporta con `;`, decimales con coma y UTF-8 con BOM (Excel en español). Columnas: `fecha;tipo;lugar;kwh_red;kwh_bateria;pct_inicio;pct_fin;hora_inicio;hora_fin;odometro_km;precio_kwh;coste_eur;kwh_punta;kwh_llano;kwh_valle;nota`. Al importar se autodetecta `;` o `,`, decimales con coma o punto, fechas `dd/mm/aaaa` o `aaaa-mm-dd`; hay vista previa y no se duplican cargas (fecha + kWh + tipo + hora de inicio). `tipo` admite `casa`, `publica`, `supercharger`.

## Modo demo

`index.html?demo=1` carga unas 25 cargas de ejemplo (≈ 3 meses) **sin leer ni escribir** el almacenamiento real. Se usa para las capturas.

## Desarrollo

Sin compilación: `index.html`, `styles.css`, `calc.js` (lógica pura, sin DOM), `app.js` (interfaz), `sw.js`, `manifest.webmanifest`.

```
python3 -m http.server 8790          # servir en local
node tools/check-calculos.mjs        # pruebas de cálculo (OK/FAIL, código ≠ 0 si falla)
python3 tools/e2e.py URL             # prueba E2E con Playwright (JSON/CSV, tarifa, corrupción, SW…)
python3 tools/shots.py URL           # capturas en /workspace/mi-carga-capturas/
python3 tools/make_icons.py          # regenera los iconos
```

**Al publicar una versión nueva, sube `CACHE_VERSION` en `sw.js`** (`v1` → `v2`…) para que los dispositivos descarguen los ficheros nuevos. Si añades ficheros al app shell, inclúyelos en la lista `SHELL` de `sw.js`.
