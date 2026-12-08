// Fase 7.7b2 — Películas: «N por semana», atraso por semanas cerradas y «Esta semana: X de N» (O14;
// D1–D8, P1–P12 y los 3 ajustes de la aprobación). Con migración aditiva (local 12, Supabase 11:
// rhythm_period en entertainment_categories y entertainment_quotas_history).
//
// Tablas esperadas ESCRITAS A MANO desde las decisiones y el plan aprobado (T1–T8), no desde lo que la
// app hace hoy. Código real: backlogUtils, el motor (src/entertainment/), la fachada (src/services/db.js)
// sobre BD node:sqlite SINTÉTICAS en un temporal del sistema, las funciones reales de las pantallas
// (scripts/lib/extraer-pantalla.mjs), init() real con sus migraciones, los fixtures saneados, el esquema
// real de supabase/migrations/ en PGlite (con el stub de auth) y, para la equivalencia, la migración y la
// compatibilidad, el código de la app 1.4.16 (908cecc, cargado con `git show`). Nunca toca un proyecto
// remoto ni datos reales; no imprime filas.
//
// Ajuste 1 de la aprobación: la pantalla real de Películas se prueba con el reloj FIJO. El arnés cambia
// `Date` por una subclase cuyo `new Date()` y `Date.now()` devuelven la hora fijada, solo en esta suite
// y sin tocar la pantalla; se restaura al terminar cada bloque.
//
// Secciones:
//   1. puro: T1–T8 con `hoy` fijo, último domingo cerrado y lunes de la semana, estadoSemanal, el ritmo
//      del formulario (texto, validación, badge), getRhythmPeriodForDate (P11) y sameRhythm (P1)
//   2. T7: video, lectura y películas diarias idénticos a 908cecc (semilla) + P11 + control negativo
//   3. planRhythmChange (D7): día → semana desde mañana, R10, R11 con días ocultos, nunca fin < inicio
//   4. formulario real (openModal / handleSave) y el repositorio: errores, alta semanal sin días, cambio
//      desde mañana, ajuste 2 (diario → semanal → diario el mismo día), P4 / P11 en video y lectura
//   5. pantalla real de Películas con el reloj fijo (ajuste 1): loadItems + getCategoryWatchedSince +
//      estadoCabecera los días lun 07, dom 13 y lun 14 de diciembre; la tarjeta (cargarSemanas); el modo
//      diario idéntico a 908cecc
//   6. migración local 12 sobre una v11 de 908cecc: fallo → v11 intacta, pre-migracion-v12, columnas,
//      conteos, comparar-sync, validar-respaldo y los fixtures saneados
//   7. Supabase 11 en PGlite: CHECK, privilegios, verificar-fase7-7b2, verificar-fase2, auditar-fase6
//   8. sync entre 2 dispositivos (segunda sync 0 escrituras)
//   9. compatibilidad a (1.4.16 contra el servidor CON la migración) y b (1.4.17 contra uno SIN ella)
//  10. estáticas con controles negativos
//  11. versión
//
// Uso: node scripts/probar-fase7-7b2.mjs
import { extraer, instanciar as instanciarPantalla, leerFuente } from './lib/extraer-pantalla.mjs'; // antes que test-hooks
import './lib/test-hooks.mjs';
import { rmSync, mkdirSync, readFileSync, readdirSync, copyFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { PGlite } from '@electric-sql/pglite';
import { cargarAppVieja } from './lib/app-vieja.mjs';
import { fixture, NOMBRES } from './lib/fixtures.mjs';

process.env.TZ = 'America/Guayaquil';

const { createDevices, engine, TABLES } = await import('./lib/sync-devices.mjs');
const CONSOLA = { log: console.log, error: console.error };
let silenciados = 0;
const quiet = async (fn) => {
    silenciados++;
    console.log = () => {}; console.error = () => {};
    try { return await fn(); } finally { if (--silenciados === 0) { console.log = CONSOLA.log; console.error = CONSOLA.error; } }
};
const { createPgliteTransport } = await import('./lib/pglite-transport.mjs');
const { snapshotDb, compareSnapshots } = await import('./comparar-sync.mjs');
const { DEFAULT_SYNC_CONFIG } = await import('../src/sync/config.ts');
const { __setDatabasePath } = await import('./lib/expo-sqlite-shim.mjs');
const { DEV_FLAGS } = await import('../src/services/devFlags.js');
const { backupCalls } = await import('./lib/backup-stub.mjs');
const { LATEST_VERSION } = await import('../src/services/migrations.js');
const { COLUMNS } = await import('../src/sync/mapping.ts');
const utils = await import('../src/services/backlogUtils.js');
const motorCategoria = await import('../src/entertainment/category.ts');
const motorVinculo = await import('../src/entertainment/link.ts');
const pel = await import('../src/entertainment/peliculas.ts');
const ritmo = await import('../src/entertainment/rhythm.ts');

let fallas = 0, total = 0;
const check = (nombre, ok, detalle = '') => {
    total++;
    console.log(`${ok ? 'OK  ' : 'FALLA'} ${nombre}${!ok && detalle ? ` — ${detalle}` : ''}`);
    if (!ok) fallas++;
};
const igual = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const tabla = (titulo, filas) => {
    const malas = filas.filter((f) => !igual(f.esperado, f.obtenido));
    check(`${titulo} (${filas.length} casos)`, malas.length === 0,
        malas.map((f) => `${f.caso}: esperado ${JSON.stringify(f.esperado)} obtenido ${JSON.stringify(f.obtenido)}`).join(' | '));
};
const seccion = (t) => console.log(`\n== ${t} ==`);
const pausa = (ms) => new Promise((r) => setTimeout(r, ms));
const leer = (p) => readFileSync(p, 'utf8');
const clonar = (x) => JSON.parse(JSON.stringify(x));
const noop = () => {};
const sinComentarios = (c) => c.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/([^:'"`])\/\/.*$/gm, '$1');

// Reloj fijo (ajuste 1): solo `new Date()` sin argumentos y `Date.now()` cambian.
const RealDate = Date;
let relojFijo = null;
class DateFija extends RealDate {
    constructor(...a) { if (a.length === 0) super(relojFijo ?? RealDate.now()); else super(...a); }
    static now() { return relojFijo ?? RealDate.now(); }
}
const fijarReloj = (ms) => { relojFijo = ms; globalThis.Date = DateFija; };
const soltarReloj = () => { relojFijo = null; globalThis.Date = RealDate; };
const local = (y, m, d, h = 12, mi = 0) => new RealDate(y, m - 1, d, h, mi, 0, 0).getTime();

const REF = '908cecc'; // app 1.4.16 (cierre de la 7.7b1)
const PEL = 'src/screens/PeliculasScreen.js';
const CATEGORIAS = 'src/screens/SeriesAnimeScreen.js';
const MIGRACION_NUEVA = '20261207000100_ritmo_semanal.sql';
const CFG = { ...DEFAULT_SYNC_CONFIG, enabled: true };
const WORK = join(tmpdir(), 'registro-pruebas-fase7-7b2').replace(/\\/g, '/');
try { rmSync(WORK, { recursive: true, force: true }); } catch { /* archivos abiertos de una ejecución anterior */ }
mkdirSync(WORK, { recursive: true });
const D = createDevices(`${WORK}/disp`);
let nBD = 0;
const UID = '00000000-0000-4000-8000-0000000077b2'; // uid SINTÉTICO
const TODOS = { Monday: 1, Tuesday: 1, Wednesday: 1, Thursday: 1, Friday: 1, Saturday: 1, Sunday: 1 };
const NINGUNO = { Monday: 0, Tuesday: 0, Wednesday: 0, Thursday: 0, Friday: 0, Saturday: 0, Sunday: 0 };
const LABORABLES = { Monday: 1, Tuesday: 1, Wednesday: 1, Thursday: 1, Friday: 1, Saturday: 0, Sunday: 0 };
const dia = (n) => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + n); return utils.getLocalDateString(d); };
const fechaDe = (n) => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() + n); return d; };
const hoyEn = (s) => { const [y, m, d] = s.split('-').map(Number); return new RealDate(y, m - 1, d, 12, 0, 0, 0); };
const instanciar = (ext, deps) => instanciarPantalla(ext, { ...utils, ...motorCategoria, ...motorVinculo, ...pel, ...deps });
const T = pel.TEXTOS_PELICULAS;
const TEMA = { behindFg: 'atrasoFg', behindBg: 'atrasoBg', aheadFg: 'adelantoFg', aheadBg: 'adelantoBg', okFg: 'okFg', okBg: 'okBg' };

// Hojas (useSheet) que registran; confirm elige la primera acción cuyo texto está en la lista.
function hojas(eleccion = []) {
    const lista = Array.isArray(eleccion) ? eleccion : [eleccion];
    const registro = [];
    const avisos = [];
    let id = 0;
    return {
        registro, avisos,
        informar: (titulo, mensaje) => { registro.push({ titulo, mensaje }); },
        avisar: ({ titulo, mensaje, accion, duracion } = {}) => { const a = { id: ++id, titulo, mensaje, accion, duracion }; avisos.push(a); registro.push({ titulo, aviso: true }); return a.id; },
        cerrarAviso: noop,
        confirm: async ({ titulo, mensaje, acciones }) => {
            registro.push({ titulo, mensaje, botones: (acciones || []).map((a) => a.texto) });
            const a = (acciones || []).find((x) => lista.includes(x.texto));
            return a ? a.clave : null;
        },
    };
}

// Categoría de Películas para las tablas puras: por defecto UN período semanal desde el inicio.
const catSem = ({ start, n, periodos = null, pausas = [], dias = TODOS, catPeriod = 'week' }) => ({
    type: 'movie', start_date: start, days_of_week: JSON.stringify(dias), frequency: n, rhythm_period: catPeriod, block_size: null, pauses: pausas,
    quotas_history: periodos ?? [{ start_date: start, end_date: null, quotas: JSON.stringify(dias), frequency: n, block_size: null, rhythm_period: 'week' }],
});
const calcEn = (c, w, hoy) => utils.calculateBacklog(c, w, hoyEn(hoy));
const resumen = (r) => ({ meta: r.targetItems, atraso: r.backlogItems, adelanto: r.adelantoItems, dias: [r.diffDays, r.adelantoDays], semanal: r.semanal ?? false, nSemana: r.nSemana ?? null });

// =============================================================================================
seccion('1. Puro: T1–T8 con hoy fijo, semanas cerradas, estadoSemanal, el ritmo del formulario, P11 y P1');
{
    const T1 = catSem({ start: '2026-11-30', n: 2 });
    const T3 = catSem({ start: '2026-12-03', n: 7 });
    const T4 = catSem({ start: '2026-11-23', n: 2, pausas: [{ pause_start: '2026-11-25', pause_end: '2026-11-29' }] });
    tabla('T1–T5: meta = semanas cerradas (lunes a domingo) × N, proporcional (N/7 por día no pausado), solo el total redondeado', [
        { caso: 'T1: inicio lun 30-11, N 2, hoy lun 07-12, 1 vista → meta 2, atraso 1, sin días', esperado: { meta: 2, atraso: 1, adelanto: 0, dias: [0, 0], semanal: true, nSemana: 2 }, obtenido: resumen(calcEn(T1, 1, '2026-12-07')) },
        { caso: 'T2: igual, 3 vistas → adelanto 1', esperado: { meta: 2, atraso: 0, adelanto: 1, dias: [0, 0], semanal: true, nSemana: 2 }, obtenido: resumen(calcEn(T1, 3, '2026-12-07')) },
        { caso: 'T3: inicio jue 03-12, N 7, hoy lun 07-12 → 4 días × 7/7 = 4', esperado: { meta: 4, atraso: 0, adelanto: 0, dias: [0, 0], semanal: true, nSemana: 7 }, obtenido: resumen(calcEn(T3, 4, '2026-12-07')) },
        { caso: 'T4: inicio lun 23-11, N 2, pausa mié 25 – dom 29, hoy lun 07-12 → 18/7 → 2', esperado: { meta: 2, atraso: 2, adelanto: 0, dias: [0, 0], semanal: true, nSemana: 2 }, obtenido: resumen(calcEn(T4, 0, '2026-12-07')) },
        { caso: 'T5: hoy dom 13-12 (la semana en curso no cuenta) → 2', esperado: 2, obtenido: calcEn(T1, 0, '2026-12-13').targetItems },
        { caso: 'T5: hoy lun 14-12 (cerró la semana del 07) → 4', esperado: 4, obtenido: calcEn(T1, 0, '2026-12-14').targetItems },
    ]);
    // T6: 1 por día todos los días desde el lun 30-11; el mié 09-12 se cambia a semanal N 3 (rige desde el jue 10-12).
    const T6 = catSem({ start: '2026-11-30', n: 3, periodos: [
        { start_date: '2026-11-30', end_date: '2026-12-09', quotas: JSON.stringify(TODOS), frequency: 1, block_size: null, rhythm_period: null },
        { start_date: '2026-12-10', end_date: null, quotas: JSON.stringify(TODOS), frequency: 3, block_size: null, rhythm_period: 'week' },
    ] });
    tabla('T6: semana partida (diario → semanal desde mañana), 10 vistas', [
        { caso: 'mié 09-12 (hoy diario): 10 días × 1', esperado: { meta: 10, atraso: 0, adelanto: 0, dias: [0, 0], semanal: false, nSemana: null }, obtenido: resumen(calcEn(T6, 10, '2026-12-09')) },
        { caso: 'jue 10-12 (hoy semanal, su semana sin cerrar)', esperado: { meta: 10, atraso: 0, adelanto: 0, dias: [0, 0], semanal: true, nSemana: 3 }, obtenido: resumen(calcEn(T6, 10, '2026-12-10')) },
        { caso: 'dom 13-12', esperado: { meta: 10, atraso: 0, adelanto: 0, dias: [0, 0], semanal: true, nSemana: 3 }, obtenido: resumen(calcEn(T6, 10, '2026-12-13')) },
        { caso: 'lun 14-12: 10 + 4 × 3/7 = 82/7 → 11', esperado: { meta: 11, atraso: 1, adelanto: 0, dias: [0, 0], semanal: true, nSemana: 3 }, obtenido: resumen(calcEn(T6, 10, '2026-12-14')) },
        { caso: 'lun 21-12: 10 + 11 × 3/7 = 103/7 → 14', esperado: { meta: 14, atraso: 4, adelanto: 0, dias: [0, 0], semanal: true, nSemana: 3 }, obtenido: resumen(calcEn(T6, 10, '2026-12-21')) },
        { caso: 'mié 09-12 con 8 vistas: hoy diario → atraso 2 en 2 días (el paseo de siempre)', esperado: { meta: 10, atraso: 2, adelanto: 0, dias: [2, 0], semanal: false, nSemana: null }, obtenido: resumen(calcEn(T6, 8, '2026-12-09')) },
    ]);
    // T8 (P2): vuelta a diario. Semanal N 7 del 30-11 al 09-12, diario 1 desde el 10-12.
    const T8 = catSem({ start: '2026-11-30', n: 1, catPeriod: null, periodos: [
        { start_date: '2026-11-30', end_date: '2026-12-09', quotas: JSON.stringify(TODOS), frequency: 7, block_size: null, rhythm_period: 'week' },
        { start_date: '2026-12-10', end_date: null, quotas: JSON.stringify(TODOS), frequency: 1, block_size: null, rhythm_period: null },
    ] });
    tabla('T8 (P2): semanal → diario; los días semanales de la semana sin cerrar esperan a que cierre; el paseo los cuenta con N/7', [
        { caso: 'vie 11-12, 5 vistas: 7 (semana cerrada) + 0 (07–09, sin cerrar) + 2 diarios = 9; atraso 4 en 4 días (11, 10 diarios; 09, 08 semanales a 7/7)', esperado: { meta: 9, atraso: 4, adelanto: 0, dias: [4, 0], semanal: false, nSemana: null }, obtenido: resumen(calcEn(T8, 5, '2026-12-11')) },
        { caso: 'lun 14-12, 5 vistas: 10 semanales (ya cerrados) + 5 diarios = 15; atraso 10 en 10 días', esperado: { meta: 15, atraso: 10, adelanto: 0, dias: [10, 0], semanal: false, nSemana: null }, obtenido: resumen(calcEn(T8, 5, '2026-12-14')) },
    ]);
    tabla('P12 / D6: en pausa también se muestra «Esta semana»; los días guardados no cuentan en semanal', [
        { caso: 'pausa desde el lun 07-12, hoy mié 09-12, 0 vistas → semanal, meta 2', esperado: { meta: 2, atraso: 2, adelanto: 0, dias: [0, 0], semanal: true, nSemana: 2 }, obtenido: resumen(calcEn(catSem({ start: '2026-11-30', n: 2, pausas: [{ pause_start: '2026-12-07', pause_end: null }] }), 0, '2026-12-09')) },
        { caso: 'semanal con días «ninguno» y con «laborables» → la misma meta que con todos', esperado: [2, 2, 2], obtenido: [TODOS, NINGUNO, LABORABLES].map((d) => calcEn(catSem({ start: '2026-11-30', n: 2, dias: d }), 0, '2026-12-07').targetItems) },
    ]);
    const semana = ['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13', '2026-12-14'];
    tabla('D4 / D5: último domingo cerrado y lunes de la semana, los 7 días y el lunes siguiente', [
        { caso: 'lastClosedSunday lun 07 … dom 13, lun 14', esperado: ['2026-12-06', '2026-12-06', '2026-12-06', '2026-12-06', '2026-12-06', '2026-12-06', '2026-12-06', '2026-12-13'], obtenido: semana.map((s) => utils.getLocalDateString(utils.lastClosedSunday(hoyEn(s)))) },
        { caso: 'inicioDeSemana lun 07 … dom 13, lun 14', esperado: ['2026-12-07', '2026-12-07', '2026-12-07', '2026-12-07', '2026-12-07', '2026-12-07', '2026-12-07', '2026-12-14'], obtenido: semana.map(pel.inicioDeSemana) },
        { caso: 'inicioDelDiaMs = medianoche local', esperado: [local(2026, 12, 7, 0, 0), local(2027, 1, 1, 0, 0)], obtenido: ['2026-12-07', '2027-01-01'].map(pel.inicioDelDiaMs) },
        { caso: 'inicioDeSemana cruzando mes y año (vie 01-01-2027 → lun 28-12-2026)', esperado: '2026-12-28', obtenido: pel.inicioDeSemana('2027-01-01') },
    ]);
    const c1 = calcEn(T1, 1, '2026-12-07');
    const c2 = calcEn(T1, 3, '2026-12-07');
    const c3 = calcEn(T3, 4, '2026-12-07');
    tabla('D5 / D8: estadoSemanal (singular / plural, los 3 tonos) y null fuera de semanal', [
        { caso: 'T1 (0 de 2, atraso 1)', esperado: { texto: 'Esta semana: 0 de 2 · Atraso: 1 película', tono: 'atraso' }, obtenido: pel.estadoSemanal(c1, 0) },
        { caso: 'T2 (1 de 2, adelanto 1)', esperado: { texto: 'Esta semana: 1 de 2 · Adelantado: 1 película', tono: 'adelanto' }, obtenido: pel.estadoSemanal(c2, 1) },
        { caso: 'T3 (al día)', esperado: { texto: 'Esta semana: 0 de 7 · Al día', tono: 'aldia' }, obtenido: pel.estadoSemanal(c3, 0) },
        { caso: 'plural: atraso 2 / adelanto 3', esperado: ['Esta semana: 0 de 2 · Atraso: 2 películas', 'Esta semana: 5 de 2 · Adelantado: 3 películas'], obtenido: [pel.estadoSemanal({ semanal: true, nSemana: 2, backlogItems: 2, adelantoItems: 0 }, 0).texto, pel.estadoSemanal({ semanal: true, nSemana: 2, backlogItems: 0, adelantoItems: 3 }, 5).texto] },
        { caso: 'null: sin cálculo / diario (sin `semanal`)', esperado: [null, null], obtenido: [pel.estadoSemanal(null, 1), pel.estadoSemanal(calcEn(T6, 10, '2026-12-09'), 1)] },
    ]);
    tabla('D1 / D6 / D8: el ritmo del formulario (modo en el texto `frequency`, «S» = semanal), la validación y el badge', [
        { caso: 'ritmoPeliculasDeTexto "S12" / "12" / "S" / null / "S1a2b3c4"', esperado: [{ periodo: 'week', n: '12' }, { periodo: 'day', n: '12' }, { periodo: 'week', n: '' }, { periodo: 'day', n: '' }, { periodo: 'week', n: '123' }], obtenido: ['S12', '12', 'S', null, 'S1a2b3c4'].map(pel.ritmoPeliculasDeTexto) },
        { caso: 'textoDeRitmoPeliculas ("12","week") / ("1234","week") / ("12a") / ("-3") / (null)', esperado: ['S12', 'S123', '12', '3', ''], obtenido: [pel.textoDeRitmoPeliculas('12', 'week'), pel.textoDeRitmoPeliculas('1234', 'week'), pel.textoDeRitmoPeliculas('12a'), pel.textoDeRitmoPeliculas('-3'), pel.textoDeRitmoPeliculas(null)] },
        { caso: 'validateMovieRhythm semanal sin días: "S2" / "S007" / "S" / "S0" / "S1000" / "S-3"', esperado: [{ frequency: 2, rhythmPeriod: 'week' }, { frequency: 7, rhythmPeriod: 'week' }, { error: 'ritmo' }, { error: 'ritmo' }, { error: 'ritmo' }, { error: 'ritmo' }],
            obtenido: ['S2', 'S007', 'S', 'S0', 'S1000', 'S-3'].map((f) => pel.validateMovieRhythm({ frequency: f, selectedDays: NINGUNO })) },
        { caso: 'validateMovieRhythm diario, como en la 7.7b1: "2" sin días / "2" / ""', esperado: [{ error: 'dias' }, { frequency: 2 }, { error: 'ritmo' }], obtenido: [['2', NINGUNO], ['2', TODOS], ['', TODOS]].map(([f, d]) => pel.validateMovieRhythm({ frequency: f, selectedDays: d })) },
        { caso: 'movieRhythmBadge (2,"week") / (2,null) / (2,"day") / (0,"week") / (2) (un argumento, 7.7b1)', esperado: ['2 pelíc./semana', '2 pelíc./día', '2 pelíc./día', 'Sin ritmo', '2 pelíc./día'], obtenido: [pel.movieRhythmBadge(2, 'week'), pel.movieRhythmBadge(2, null), pel.movieRhythmBadge(2, 'day'), pel.movieRhythmBadge(0, 'week'), pel.movieRhythmBadge(2)] },
        { caso: 'textos nuevos (P6)', esperado: ['N por día', 'N por semana', 'Películas por día (N)', 'Películas por semana (N)', 'Las películas por semana son obligatorias: un número entero de 1 o más.', 'De lunes a domingo. El atraso cuenta solo las semanas terminadas.'], obtenido: [T.porDia, T.porSemana, T.campoPorDia, T.campoPorSemana, T.errorRitmoSemana, T.ayudaRitmoSemana] },
    ]);
    const p = (s, e, rp) => ({ start_date: s, end_date: e, quotas: JSON.stringify(TODOS), frequency: 2, block_size: null, rhythm_period: rp });
    const conHist = (type, hist, catRp) => ({ type, rhythm_period: catRp, quotas_history: hist });
    tabla('D1 / P11: getRhythmPeriodForDate (NULL = día SIEMPRE; sin período cubre, el de la categoría; fuera de Películas, día)', [
        { caso: 'Películas: período «week» / período NULL con categoría «week» / período «day»', esperado: ['week', 'day', 'day'], obtenido: [conHist('movie', [p('2026-12-01', null, 'week')], null), conHist('movie', [p('2026-12-01', null, null)], 'week'), conHist('movie', [p('2026-12-01', null, 'day')], 'week')].map((c) => utils.getRhythmPeriodForDate(hoyEn('2026-12-07'), c)) },
        { caso: 'Películas sin período que cubra la fecha: categoría «week» / NULL', esperado: ['week', 'day'], obtenido: [conHist('movie', [p('2026-12-10', null, null)], 'week'), conHist('movie', [], null)].map((c) => utils.getRhythmPeriodForDate(hoyEn('2026-12-07'), c)) },
        { caso: 'P11: lectura y video con «week» → día; sin categoría → día', esperado: ['day', 'day', 'day'], obtenido: [conHist('reading', [p('2026-12-01', null, 'week')], 'week'), conHist('video', [p('2026-12-01', null, 'week')], 'week'), null].map((c) => utils.getRhythmPeriodForDate(hoyEn('2026-12-07'), c)) },
        { caso: 'P11: lectura con «week» en la categoría y el período → la misma meta que sin él', esperado: true,
            obtenido: (() => { const base = { type: 'reading', start_date: '2026-11-30', days_of_week: JSON.stringify(TODOS), frequency: 2, pauses: [], quotas_history: [p('2026-11-30', null, null)] }; return igual(calcEn(base, 3, '2026-12-07'), calcEn({ ...base, rhythm_period: 'week', quotas_history: [p('2026-11-30', null, 'week')] }, 3, '2026-12-07')); })() },
    ]);
    const R = (quotas, frequency, period) => ({ quotas: ritmo.normalizeQuotas(quotas), frequency, blockSize: null, period });
    tabla('D7 / P1: sameRhythm compara el período en Películas; entre dos semanales ignora los días', [
        { caso: 'semanal N 3 con días distintos → igual', esperado: true, obtenido: ritmo.sameRhythm(R(TODOS, 3, 'week'), R(NINGUNO, 3, 'week'), 'movie') },
        { caso: 'semanal vs diario con el mismo N y días → distinto', esperado: false, obtenido: ritmo.sameRhythm(R(TODOS, 3, 'week'), R(TODOS, 3, 'day'), 'movie') },
        { caso: 'NULL = día: período null vs «day» → igual', esperado: true, obtenido: ritmo.sameRhythm(R(TODOS, 3, null), R(TODOS, 3, 'day'), 'movie') },
        { caso: 'semanal N 2 vs N 3 → distinto; diario con días distintos → distinto', esperado: [false, false], obtenido: [ritmo.sameRhythm(R(TODOS, 2, 'week'), R(TODOS, 3, 'week'), 'movie'), ritmo.sameRhythm(R(TODOS, 3, 'day'), R(LABORABLES, 3, 'day'), 'movie')] },
        { caso: 'P11: en lectura el período no cuenta (week vs day con lo demás igual → igual)', esperado: true, obtenido: ritmo.sameRhythm(R(TODOS, 3, 'week'), R(TODOS, 3, 'day'), 'reading') },
        { caso: 'usesRhythmPeriod video / lectura / películas', esperado: [false, false, true], obtenido: ['video', 'reading', 'movie'].map(ritmo.usesRhythmPeriod) },
    ]);
}

// =============================================================================================
const vieja = await cargarAppVieja(REF, WORK);
const CFG_VIEJA = { ...vieja.config.DEFAULT_SYNC_CONFIG, enabled: true };

seccion(`2. T7: video, lectura y películas diarias idénticos a ${REF} (semilla), P11 y un control negativo`);
{
    const ritmoRef = await import(pathToFileURL(`${WORK}/app-${REF}/src/entertainment/rhythm.ts`).href);
    const utilsRef = await import(pathToFileURL(`${WORK}/app-${REF}/src/services/backlogUtils.js`).href);
    const rng = ((a) => () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; })(77072);
    const ent = (a, b) => a + Math.floor(rng() * (b - a + 1));
    const frec = () => (rng() < 0.5 ? ent(1, 4) : -ent(1, 5));
    const cuotas = (type) => Object.fromEntries(ritmo.DAYS.map((d) => [d, type === 'video' ? ent(0, 3) : ent(0, 1)]));
    // P11: en video y lectura un «week» (dato anómalo) cuenta como día; en películas diarias, NULL o «day».
    const rp = (type) => (type === 'movie' ? (rng() < 0.3 ? 'day' : null) : (rng() < 0.3 ? 'week' : null));
    const frecDe = (type) => (type === 'video' ? 0 : type === 'reading' ? frec() : ent(1, 4));
    const genCat = (type) => {
        const start = dia(-ent(0, 30));
        const periods = [];
        let s = start;
        const n = ent(0, 3);
        for (let i = 0; i < n; i++) {
            const e = i === n - 1 ? null : ritmo.addDays(s, ent(0, 10));
            periods.push({ start_date: s, end_date: e, quotas: JSON.stringify(cuotas(type)), frequency: type !== 'video' && rng() < 0.7 ? frecDe(type) : null, block_size: type === 'reading' && rng() < 0.5 ? ent(1, 4) : null, rhythm_period: rp(type) });
            if (e) s = ritmo.addDays(e, 1);
        }
        return {
            type, start_date: start, days_of_week: JSON.stringify(cuotas(type)), frequency: frecDe(type), block_size: type === 'reading' && rng() < 0.5 ? ent(1, 5) : null, rhythm_period: rp(type),
            pauses: rng() < 0.3 ? [{ pause_start: dia(-ent(1, 10)), pause_end: rng() < 0.5 ? null : dia(-ent(0, 1)) }] : [], quotas_history: periods,
        };
    };
    const intento = (fn) => { try { return fn(); } catch (e) { return `error:${e.message}`; } };
    // En películas los períodos que se escriben llevan `rhythm_period: null` (P4, declarado): mismo efecto
    // en la BD (NULL); para comparar con la referencia se quita esa clave, y se cuenta aparte.
    let conClave = 0, sinClave = 0;
    const sinRp = (acts, type) => (!Array.isArray(acts) ? acts : acts.map((a) => {
        if (!a.values) return a;
        const escribeRitmo = 'quotas' in a.values;
        if (type === 'movie' && escribeRitmo) { if ('rhythm_period' in a.values && a.values.rhythm_period === null) conClave++; else sinClave++; }
        if (type !== 'movie' && 'rhythm_period' in a.values) sinClave++; // video y lectura nunca escriben la clave
        if (!('rhythm_period' in a.values) || a.values.rhythm_period !== null) return a;
        const { rhythm_period, ...resto } = a.values; return { ...a, values: resto };
    }));
    const dif = { video: [], reading: [], movie: [] };
    let comp = 0;
    const N = 400;
    for (let i = 0; i < N; i++) {
        for (const type of ['video', 'reading', 'movie']) {
            const cat = genCat(type);
            const cmp = (nombre, a, b) => { comp++; if (!igual(a, b)) dif[type].push(`${i}:${nombre}`); };
            const w = ent(0, 40);
            cmp('calculateBacklog', intento(() => utilsRef.calculateBacklog(clonar(cat), w)), intento(() => utils.calculateBacklog(clonar(cat), w)));
            for (const k of [-3, 0, 1]) {
                cmp('getQuotasForDate', utilsRef.getQuotasForDate(fechaDe(k), clonar(cat)), utils.getQuotasForDate(fechaDe(k), clonar(cat)));
                cmp('getFrequencyForDate', utilsRef.getFrequencyForDate(fechaDe(k), clonar(cat)), utils.getFrequencyForDate(fechaDe(k), clonar(cat)));
                cmp('getBlockSizeForDate', utilsRef.getBlockSizeForDate(fechaDe(k), clonar(cat)), utils.getBlockSizeForDate(fechaDe(k), clonar(cat)));
            }
            const p = cat.quotas_history[0] || {};
            cmp('effectiveFrequency', ritmoRef.effectiveFrequency(p, cat), ritmo.effectiveFrequency(p, cat));
            cmp('effectiveBlockSize', ritmoRef.effectiveBlockSize(p, cat), ritmo.effectiveBlockSize(p, cat));
            const r1 = { quotas: ritmo.normalizeQuotas(cuotas(type)), frequency: frecDe(type), blockSize: ent(1, 3) };
            const r2 = rng() < 0.5 ? clonar(r1) : { quotas: ritmo.normalizeQuotas(cuotas(type)), frequency: frecDe(type), blockSize: ent(1, 3) };
            cmp('sameRhythm', ritmoRef.sameRhythm(r1, r2, type), ritmo.sameRhythm(r1, r2, type));
            const next = { quotas: cuotas(type), frequency: frecDe(type), blockSize: ent(1, 3), ...(type === 'movie' && rng() < 0.5 ? { rhythmPeriod: 'day' } : {}) };
            const a = { periods: clonar(cat.quotas_history.map((x, j) => ({ ...x, id: `p${j}` }))), category: clonar(cat), next, today: dia(0) };
            cmp('planRhythmChange', intento(() => ritmoRef.planRhythmChange(clonar(a))), sinRp(intento(() => ritmo.planRhythmChange(clonar(a))), type));
        }
    }
    check(`video: calculateBacklog, cuotas, frecuencia, K, sameRhythm y planRhythmChange idénticos a ${REF} en ${N} categorías con semilla (un «week» anómalo cuenta como día, P11)`, dif.video.length === 0, dif.video.slice(0, 5).join(', '));
    check(`lectura: lo mismo, idéntico a ${REF} en ${N} categorías (P11 incluido)`, dif.reading.length === 0, dif.reading.slice(0, 5).join(', '));
    check(`películas diarias: lo mismo, idéntico a ${REF} en ${N} categorías (${comp} comparaciones en total); sus períodos escritos llevan rhythm_period NULL (${conClave} acciones) y video / lectura nunca la clave`,
        dif.movie.length === 0 && conClave > 0 && sinClave === 0, `${dif.movie.slice(0, 5).join(', ')} conClave=${conClave} sinClave=${sinClave}`);
    // Control negativo: un período semanal en Películas SÍ cambia la meta frente a la referencia.
    const sem = catSem({ start: dia(-20), n: 7, dias: TODOS });
    check(`control negativo: con un período «week» la meta de Películas cambia frente a ${REF}`, !igual(utilsRef.calculateBacklog(clonar(sem), 0), utils.calculateBacklog(clonar(sem), 0)) && utils.calculateBacklog(clonar(sem), 0).semanal === true);
}

// =============================================================================================
seccion('3. planRhythmChange (D7, P4): día → semana desde mañana, R10, R11 con días ocultos, nunca fin < inicio');
{
    const HOY = '2026-12-09';
    const Q = JSON.stringify(TODOS);
    const per = (id, s, e, f, rp, quotas = Q) => ({ id, quotas, start_date: s, end_date: e, frequency: f, block_size: null, rhythm_period: rp });
    const cat = (rp, f = 1, start = '2026-11-30') => ({ type: 'movie', start_date: start, days_of_week: Q, frequency: f, rhythm_period: rp, block_size: null });
    const plan = (periods, category, next, today = HOY) => ritmo.planRhythmChange({ periods, category, next, today });
    tabla('planRhythmChange en Películas (tablas a mano, hoy mié 09-12)', [
        { caso: 'diario N 1 → semanal N 3: cierra hoy y abre el semanal mañana', esperado: [{ kind: 'update', id: 'p1', values: { end_date: '2026-12-09' } }, { kind: 'insert', values: { quotas: Q, frequency: 3, rhythm_period: 'week', start_date: '2026-12-10', end_date: null } }],
            obtenido: plan([per('p1', '2026-11-30', null, 1, null)], cat(null), { quotas: TODOS, frequency: 3, rhythmPeriod: 'week' }) },
        { caso: 'R10: otra edición hoy (semanal 3 → 4) actualiza el período de mañana', esperado: [{ kind: 'update', id: 'p2', values: { quotas: Q, frequency: 4, rhythm_period: 'week' } }],
            obtenido: plan([per('p1', '2026-11-30', '2026-12-09', 1, null), per('p2', '2026-12-10', null, 3, 'week')], cat('week', 3), { quotas: TODOS, frequency: 4, rhythmPeriod: 'week' }) },
        { caso: 'R10: volver hoy a diario N 1 deshace (borra el de mañana y reabre el anterior)', esperado: [{ kind: 'delete', id: 'p2' }, { kind: 'update', id: 'p1', values: { end_date: null } }],
            obtenido: plan([per('p1', '2026-11-30', '2026-12-09', 1, null), per('p2', '2026-12-10', null, 3, 'week')], cat('week', 3), { quotas: TODOS, frequency: 1, rhythmPeriod: 'day' }) },
        { caso: 'R11 / P1: semanal N 3 con otros días (ocultos) → nada', esperado: [], obtenido: plan([per('p1', '2026-11-30', null, 3, 'week')], cat('week', 3), { quotas: NINGUNO, frequency: 3, rhythmPeriod: 'week' }) },
        { caso: 'semanal N 3 → diario N 3: cierra y abre con rhythm_period NULL', esperado: [{ kind: 'update', id: 'p1', values: { end_date: '2026-12-09' } }, { kind: 'insert', values: { quotas: Q, frequency: 3, rhythm_period: null, start_date: '2026-12-10', end_date: null } }],
            obtenido: plan([per('p1', '2026-11-30', null, 3, 'week')], cat('week', 3), { quotas: TODOS, frequency: 3, rhythmPeriod: 'day' }) },
        { caso: 'sin rhythmPeriod en next → el de la categoría (semanal, mismo N) → nada', esperado: [], obtenido: plan([per('p1', '2026-11-30', null, 3, 'week')], cat('week', 3), { quotas: TODOS, frequency: 3 }) },
        { caso: 'nunca fin < inicio: categoría que empieza mañana → se actualiza su período, sin cerrar', esperado: [{ kind: 'update', id: 'p1', values: { quotas: Q, frequency: 2, rhythm_period: 'week' } }],
            obtenido: plan([per('p1', '2026-12-10', null, 1, null)], cat(null, 1, '2026-12-10'), { quotas: TODOS, frequency: 2, rhythmPeriod: 'week' }) },
        { caso: 'nunca fin < inicio: categoría que empieza hoy → cierra con fin = inicio = hoy', esperado: [{ kind: 'update', id: 'p1', values: { end_date: '2026-12-09' } }, { kind: 'insert', values: { quotas: Q, frequency: 2, rhythm_period: 'week', start_date: '2026-12-10', end_date: null } }],
            obtenido: plan([per('p1', '2026-12-09', null, 1, null)], cat(null, 1, '2026-12-09'), { quotas: TODOS, frequency: 2, rhythmPeriod: 'week' }) },
        { caso: 'sin períodos (rama de defensa): el ritmo anterior de la categoría (semanal) hasta hoy, el nuevo desde mañana', esperado: [{ kind: 'insert', values: { quotas: Q, frequency: 2, start_date: '2026-11-30', end_date: '2026-12-09', rhythm_period: 'week' } }, { kind: 'insert', values: { quotas: Q, frequency: 4, rhythm_period: 'week', start_date: '2026-12-10', end_date: null } }],
            obtenido: plan([], cat('week', 2), { quotas: TODOS, frequency: 4, rhythmPeriod: 'week' }) },
    ]);
    const claves = (acts) => acts.flatMap((a) => (a.values ? Object.keys(a.values) : []));
    tabla('P4 / P11: video y lectura nunca escriben rhythm_period (aunque llegue «week»)', [
        { caso: 'lectura N 2 → 3 con rhythmPeriod «week» / video con otras cuotas', esperado: [false, false],
            obtenido: [
                claves(plan([{ ...per('p1', '2026-11-30', null, 2, null), block_size: 1 }], { type: 'reading', start_date: '2026-11-30', days_of_week: Q, frequency: 2, rhythm_period: 'week', block_size: 1 }, { quotas: TODOS, frequency: 3, blockSize: 1, rhythmPeriod: 'week' })).includes('rhythm_period'),
                claves(plan([per('p1', '2026-11-30', null, null, null)], { type: 'video', start_date: '2026-11-30', days_of_week: Q, frequency: 0, rhythm_period: 'week' }, { quotas: LABORABLES, frequency: 0, rhythmPeriod: 'week' })).includes('rhythm_period'),
            ] },
    ]);
}

// =============================================================================================
// Entorno real: un dispositivo con la app nueva y la cuenta vinculada, con ayudas sobre la fachada.
async function entorno(uid = UID) {
    const dev = await D.newDevice(`bd-${++nBD}`);
    const usar = () => D.use(dev);
    usar();
    const db = new Proxy(dev.svc, { get(t, p) { const v = t[p]; return typeof v === 'function' ? (...a) => { usar(); return v.apply(t, a); } : v; } });
    const r = await quiet(() => db.createLinkedUser(uid, 'prueba@ejemplo.test'));
    if (!r.success) throw new Error('createLinkedUser falló');
    const ok = (res, que) => { if (!res || !res.success) throw new Error(`${que}: ${res && res.error}`); return res; };
    const uno = async (sql, a = []) => { usar(); return { ...(await dev.svc.db.getFirstAsync(sql, a)) }; };
    const todas = async (sql, a = []) => { usar(); return (await dev.svc.db.getAllAsync(sql, a)).map((x) => ({ ...x })); };
    const categoriaPorId = async (id) => (ok(await db.getEntertainmentCategories(uid), 'cats')).categories.find((c) => c.id === id);
    const catPel = async ({ frequency = 2, startDate = dia(-5), name = null, rhythmPeriod = 'week', daysOfWeek = TODOS } = {}) => {
        const res = ok(await quiet(() => db.addEntertainmentCategory(uid, { name: name || `Películas ${++nBD}`, type: 'movie', startDate, daysOfWeek, frequency, seriesCount: null, description: null, rhythmPeriod })), 'catPel');
        await pausa(3);
        return categoriaPorId(res.id);
    };
    const peli = async (title) => {
        ok(await quiet(() => db.addBacklogItem(uid, { type: 'movie', title, year: null, tags: [] })), 'peli');
        await pausa(3);
        return (await uno("SELECT id FROM backlog WHERE title = ? AND type = 'movie' AND deleted_at IS NULL", [title])).id;
    };
    const fila = async (cat, id) => (ok(await db.getMoviesForCategory(uid, cat.id), 'getMoviesForCategory')).data.find((x) => x.id === id);
    const marcaOutbox = async () => (await uno('SELECT COALESCE(MAX(id), 0) m FROM outbox')).m;
    const outboxDesde = async (m) => {
        const x = await todas('SELECT table_name t, COUNT(*) n FROM outbox WHERE id > ? GROUP BY table_name, row_id ORDER BY table_name', [m]);
        return { filas: x.length, tablas: x.map((y) => y.t), repetidas: x.some((y) => y.n > 1) };
    };
    const periodos = async (catId) => todas('SELECT id, start_date s, end_date e, quotas q, frequency f, block_size k, rhythm_period rp FROM entertainment_quotas_history WHERE category_id = ? AND deleted_at IS NULL ORDER BY start_date, rowid', [catId]);
    return { dev, db, uid, usar, ok, uno, todas, categoriaPorId, catPel, peli, fila, marcaOutbox, outboxDesde, periodos };
}

// La pantalla de Películas con sus funciones reales (las acciones van por la fachada).
function pantalla(E, cat) {
    const H = hojas([]);
    const refs = { actuando: { current: false }, deshaciendo: { current: false }, avisoRef: { current: null } };
    const base = { db: E.db, category: cat, user: { id: E.uid }, ...H, ...refs, loadItems: async () => {} };
    const conGuarda = instanciar(extraer(PEL, 'conGuarda'), base);
    const deshacerVista = instanciar(extraer(PEL, 'deshacerVista'), base);
    const f = (n) => instanciar(extraer(PEL, n), { ...base, conGuarda, deshacerVista });
    const accion = (fn) => async (item) => { await quiet(() => fn(item)); await pausa(3); };
    return {
        H, empezar: accion(f('handleEmpezar')), vista: accion(f('handleVista')),
        deshacer: async () => { const a = H.avisos.at(-1); await quiet(() => a.accion.onPress()); await pausa(3); },
    };
}

// =============================================================================================
seccion('4. Formulario real (openModal / handleSave) y el repositorio: errores, alta semanal, desde mañana, ajuste 2, P4 / P11');
{
    const abrir = (item) => {
        const capt = {};
        const setters = ['setIsEditing', 'setStartDateLocked', 'setEditingId', 'setName', 'setType', 'setStartDate', 'setSelectedDays', 'setFrequency', 'setSeriesCount', 'setDescription', 'setBlockSize', 'setModalVisible'];
        const deps = Object.fromEntries(setters.map((n) => [n, (v) => { capt[n] = v; }]));
        instanciar(extraer(CATEGORIAS, 'openModal'), { ...deps, console })(item);
        return capt.setFrequency;
    };
    tabla('openModal real: una categoría semanal abre en «N por semana» («S» delante de N); lo demás como antes', [
        { caso: 'Películas semanal 3 / Películas diaria 2 / Películas NULL / video 0 / lectura −3', esperado: ['S3', '2', '2', '', '-3'],
            obtenido: [{ type: 'movie', frequency: 3, rhythm_period: 'week' }, { type: 'movie', frequency: 2, rhythm_period: 'day' }, { type: 'movie', frequency: 2, rhythm_period: null }, { type: 'video', frequency: 0, rhythm_period: null }, { type: 'reading', frequency: -3, rhythm_period: 'week' }]
                .map((x) => abrir({ id: 'c', name: 'C', series_count: null, block_size: null, totalWatched: 0, ...x })) },
    ]);
    // El formulario real sobre la fachada real, con el reloj fijo el mié 09-12 a mediodía.
    const guardarEn = (E) => async ({ name = 'Películas', type = 'movie', frequency = 'S2', selectedDays = TODOS, seriesCount = '', startDate = '2026-11-30', editar = null }) => {
        const H = hojas();
        let id = editar;
        let datos = null;
        const db = Object.create(E.db);
        db.addEntertainmentCategory = async (u, data) => { datos = data; const res = await E.db.addEntertainmentCategory(u, data); id = res.id || id; return res; };
        db.updateEntertainmentCategory = async (i, data) => { datos = data; return E.db.updateEntertainmentCategory(i, data); };
        const fn = instanciar(extraer(CATEGORIAS, 'handleSave'), { name, type, startDate, selectedDays, frequency, seriesCount, blockSize: '1', description: '', isEditing: !!editar, editingId: editar, db, user: { id: E.uid }, ...H, setModalVisible: noop, fetchCategories: noop });
        const m = await E.marcaOutbox();
        await quiet(() => fn());
        await pausa(3);
        const error = H.registro.find((x) => x.titulo === 'Error');
        return { id, error: error ? error.mensaje : null, datos, outbox: await E.outboxDesde(m) };
    };
    fijarReloj(local(2026, 12, 9, 12));
    try {
        const E = await entorno();
        const guardar = guardarEn(E);
        const cats = async () => (await E.uno('SELECT COUNT(*) n FROM entertainment_categories')).n;
        const errores = [];
        for (const [caso, datos, texto] of [
            ['sin nombre y «S» → nombre primero', { name: '', frequency: 'S' }, 'Por favor ingresa un nombre para la categoría.'],
            ['semanal sin N («S»)', { frequency: 'S' }, T.errorRitmoSemana],
            ['semanal 0', { frequency: 'S0' }, T.errorRitmoSemana],
            ['semanal 1000', { frequency: 'S1000' }, T.errorRitmoSemana],
            ['diario sin N y sin días → ritmo (diario) primero', { frequency: '', selectedDays: NINGUNO }, T.errorRitmo],
            ['diario sin días', { frequency: '2', selectedDays: NINGUNO }, T.errorDias],
        ]) {
            const antes = { c: await cats(), o: await E.marcaOutbox() };
            const r = await guardar({ ...datos });
            errores.push({ caso, esperado: { error: texto, nada: true }, obtenido: { error: r.error, nada: (await cats()) === antes.c && (await E.marcaOutbox()) === antes.o } });
        }
        tabla('handleSave real: errores en orden nombre → ritmo → días (días solo en diario), sin escribir nada', errores);
        const alta = await guardar({ frequency: 'S2', selectedDays: NINGUNO });
        const filaCat = async (id) => E.uno('SELECT type, frequency, rhythm_period, days_of_week, series_count, block_size FROM entertainment_categories WHERE id = ?', [id]);
        const resumenP = async (id) => (await E.periodos(id)).map((x) => [x.s, x.e, x.f, x.rp]);
        tabla('alta semanal real: sin días (D6), rhythm_period «week» en la categoría y en su período inicial', [
            { caso: '«S2» sin días', esperado: { error: null, datos: { frequency: 2, rhythmPeriod: 'week' }, fila: { type: 'movie', frequency: 2, rhythm_period: 'week', days_of_week: JSON.stringify(NINGUNO), series_count: null, block_size: null }, periodos: [['2026-11-30', null, 2, 'week']], outbox: { filas: 2, tablas: ['entertainment_categories', 'entertainment_quotas_history'], repetidas: false } },
                obtenido: { error: alta.error, datos: { frequency: alta.datos.frequency, rhythmPeriod: alta.datos.rhythmPeriod }, fila: await filaCat(alta.id), periodos: await resumenP(alta.id), outbox: alta.outbox } },
        ]);
        // Semanal → diario hoy: rige desde mañana (el formulario pide días al volver a diario).
        const aDiario = await guardar({ frequency: '3', selectedDays: LABORABLES, editar: alta.id });
        const cDiario = await E.categoriaPorId(alta.id);
        tabla('semanal 2 → diario 3 (laborables) el mié 09-12: hasta hoy semanal, desde mañana diario; la meta de hoy no cambia', [
            { caso: 'períodos, fila, modo de hoy y de mañana, outbox', esperado: { error: null, periodos: [['2026-11-30', '2026-12-09', 2, 'week'], ['2026-12-10', null, 3, null]], fila: { rhythm_period: null, frequency: 3 }, hoy: 'week', manana: 'day', outbox: { filas: 3, tablas: ['entertainment_categories', 'entertainment_quotas_history', 'entertainment_quotas_history'], repetidas: false } },
                obtenido: { error: aDiario.error, periodos: await resumenP(alta.id), fila: (({ rhythm_period, frequency }) => ({ rhythm_period, frequency }))(await filaCat(alta.id)), hoy: utils.getRhythmPeriodForDate(hoyEn('2026-12-09'), cDiario), manana: utils.getRhythmPeriodForDate(hoyEn('2026-12-10'), cDiario), outbox: aDiario.outbox } },
        ]);

        // Ajuste 2: diario → semanal → diario, todo el mismo día (R10). Al final los períodos vivos son
        // IDÉNTICOS a los de antes (sin período futuro ni residuos vivos).
        const E2 = await entorno();
        const g2 = guardarEn(E2);
        const base = await g2({ frequency: '2', selectedDays: TODOS });
        const filaCat2 = async (id) => E2.uno('SELECT frequency, rhythm_period, days_of_week, start_date FROM entertainment_categories WHERE id = ?', [id]);
        const antesP = await E2.periodos(base.id);
        const antesC = await filaCat2(base.id);
        const e1 = await g2({ frequency: 'S2', selectedDays: TODOS, editar: base.id });
        const medioP = (await E2.periodos(base.id)).map((x) => [x.s, x.e, x.f, x.rp]);
        const e2 = await g2({ frequency: '2', selectedDays: TODOS, editar: base.id });
        const despuesP = await E2.periodos(base.id);
        const despuesC = await filaCat2(base.id);
        const lapidas = (await E2.uno('SELECT COUNT(*) n FROM entertainment_quotas_history WHERE category_id = ? AND deleted_at IS NOT NULL', [base.id])).n;
        tabla('ajuste 2: diario 2 → semanal 2 → diario 2 el mismo día (R10)', [
            { caso: 'tras la 1.ª edición: hasta hoy diario, desde mañana semanal', esperado: [['2026-11-30', '2026-12-09', 2, null], ['2026-12-10', null, 2, 'week']], obtenido: medioP },
            { caso: 'al final: períodos vivos IDÉNTICOS a los de antes (id, fechas, cuotas, N, K, período) y la categoría igual', esperado: { periodos: antesP, categoria: antesC }, obtenido: { periodos: despuesP, categoria: despuesC } },
            { caso: 'outbox de cada edición (categoría + cierre + período nuevo / categoría + borrado + reapertura) y 1 lápida del período de mañana', esperado: { e1: { filas: 3, tablas: ['entertainment_categories', 'entertainment_quotas_history', 'entertainment_quotas_history'], repetidas: false }, e2: { filas: 3, tablas: ['entertainment_categories', 'entertainment_quotas_history', 'entertainment_quotas_history'], repetidas: false }, lapidas: 1 },
                obtenido: { e1: e1.outbox, e2: e2.outbox, lapidas } },
        ]);
        console.log(`     (ajuste 2: outbox ${e1.outbox.filas} + ${e2.outbox.filas} filas; ${despuesP.length} período vivo, ${lapidas} lápida)`);
        // R11 con días ocultos: semanal 2 → semanal 2 con otros días → ningún período; solo la categoría.
        const e3 = await g2({ frequency: 'S2', selectedDays: TODOS, editar: base.id });
        const antesR11 = await E2.periodos(base.id);
        const e4 = await g2({ frequency: 'S2', selectedDays: LABORABLES, editar: base.id });
        tabla('R11 / P1: el mismo N semanal con otros días (ocultos) no crea períodos; solo se guarda la categoría', [
            { caso: 'períodos iguales; outbox solo de la categoría', esperado: { error: [null, null], periodos: true, outbox: { filas: 1, tablas: ['entertainment_categories'], repetidas: false } }, obtenido: { error: [e3.error, e4.error], periodos: igual(antesR11, await E2.periodos(base.id)), outbox: e4.outbox } },
        ]);

        // P4 / P11: video y lectura nunca escriben rhythm_period (ni el formulario lo manda).
        const E3 = await entorno();
        const g3 = guardarEn(E3);
        const lec = await g3({ name: 'Lectura', type: 'reading', frequency: '2', seriesCount: '3', selectedDays: TODOS });
        const forzada = E3.ok(await quiet(() => E3.db.addEntertainmentCategory(E3.uid, { name: 'Video', type: 'video', startDate: '2026-11-30', daysOfWeek: TODOS, frequency: 0, seriesCount: 3, description: null, rhythmPeriod: 'week' })), 'video');
        await quiet(() => E3.db.updateEntertainmentCategory(lec.id, { name: 'Lectura', type: 'reading', startDate: '2026-11-30', daysOfWeek: TODOS, frequency: 3, seriesCount: 3, description: null, blockSize: 1, rhythmPeriod: 'week' }));
        const rpDe = async (id) => ({ cat: (await E3.uno('SELECT rhythm_period rp FROM entertainment_categories WHERE id = ?', [id])).rp, periodos: (await E3.periodos(id)).map((x) => x.rp) });
        tabla('P4 / P11: video y lectura sin rhythm_period (formulario y repositorio)', [
            { caso: 'el formulario de lectura no manda rhythmPeriod', esperado: false, obtenido: 'rhythmPeriod' in lec.datos },
            { caso: 'repositorio: un «week» forzado en video (alta) y en lectura (cambio de ritmo) queda NULL', esperado: [{ cat: null, periodos: [null] }, { cat: null, periodos: [null, null] }], obtenido: [await rpDe(forzada.id), await rpDe(lec.id)] },
        ]);
    } finally { soltarReloj(); }
}

// =============================================================================================
seccion('5. Pantalla real de Películas con el reloj fijo (ajuste 1): lun 07, dom 13 y lun 14 de diciembre');
{
    const E = await entorno();
    let resultado = [];
    let tarjetas = [];
    try {
        fijarReloj(local(2026, 12, 1, 9));
        const cat = await E.catPel({ frequency: 2, startDate: '2026-11-30', rhythmPeriod: 'week' });
        const video = E.ok(await quiet(() => E.db.addEntertainmentCategory(E.uid, { name: 'Video', type: 'video', startDate: '2026-11-30', daysOfWeek: TODOS, frequency: 0, seriesCount: 3, description: null })), 'video');
        const P = pantalla(E, cat);
        const ids = {};
        for (const t of ['Domingo', 'Lunes', 'Borrada', 'Miércoles']) ids[t] = await E.peli(t);
        const vistaEn = async (ms, t) => { fijarReloj(ms); await P.vista(await E.fila(cat, ids[t])); };
        // Lo que hace la pantalla: loadItems real (con getCategoryWatchedSince real), la línea `calc` del
        // componente (calculateBacklog(currentCategory, totalWatched), sin `hoy`: usa el reloj) y
        // estadoCabecera real.
        const evaluar = async (ms) => {
            fijarReloj(ms);
            const capt = {};
            const setters = ['setItems', 'setCategories', 'setCurrentCategory', 'setTotalWatched', 'setVistasSemana', 'setCatalog'];
            const deps = Object.fromEntries(setters.map((n) => [n, (v) => { capt[n] = v; }]));
            await quiet(() => instanciar(extraer(PEL, 'loadItems'), { ...deps, db: E.db, category: cat, user: { id: E.uid }, pedido: { current: 0 } })());
            const calc = capt.setCurrentCategory ? utils.calculateBacklog(capt.setCurrentCategory, capt.setTotalWatched) : null;
            const est = instanciar(extraer(PEL, 'estadoCabecera'), { theme: TEMA })(calc, capt.setVistasSemana);
            return { vistas: capt.setTotalWatched, semana: capt.setVistasSemana, meta: calc.targetItems, semanal: calc.semanal ?? false, nSemana: calc.nSemana ?? null, dias: [calc.diffDays, calc.adelantoDays], texto: est.texto, tono: est.tono, dosLineas: est.semanal };
        };
        const tarjeta = async (ms) => {
            fijarReloj(ms);
            let mapa = null;
            const lista = (await E.db.getEntertainmentCategories(E.uid)).categories;
            await quiet(() => instanciar(extraer(CATEGORIAS, 'cargarSemanas'), { db: E.db, setSemanaPorCategoria: (v) => { mapa = v; } })(lista));
            return { peliculas: mapa[cat.id], claves: Object.keys(mapa).length, video: video.id in mapa };
        };
        await vistaEn(local(2026, 12, 6, 23, 59), 'Domingo'); // dom 06-12 23:59: NO cuenta para la semana del 07
        await vistaEn(local(2026, 12, 7, 0, 1), 'Lunes'); //     lun 07-12 00:01: SÍ cuenta
        const lun07 = await evaluar(local(2026, 12, 7, 10));
        const tLun07 = await tarjeta(local(2026, 12, 7, 10));
        await vistaEn(local(2026, 12, 8, 10), 'Borrada'); //     mar 08-12: vista y «Deshacer» (la fila queda borrada)
        await P.deshacer();
        await vistaEn(local(2026, 12, 9, 10), 'Miércoles');
        const dom13 = await evaluar(local(2026, 12, 13, 20));
        const tDom13 = await tarjeta(local(2026, 12, 13, 20));
        const lun14 = await evaluar(local(2026, 12, 14, 10));
        const tLun14 = await tarjeta(local(2026, 12, 14, 10));
        resultado = [lun07, dom13, lun14];
        tarjetas = [tLun07, tDom13, tLun14];
    } finally { soltarReloj(); }
    const ok = { fg: 'okFg', bg: 'okBg' }, ade = { fg: 'adelantoFg', bg: 'adelantoBg' }, atr = { fg: 'atrasoFg', bg: 'atrasoBg' };
    tabla('cabecera real (loadItems + getCategoryWatchedSince + estadoCabecera) con el reloj fijo; semanal 2 desde el lun 30-11', [
        { caso: 'lun 07-12 10:00: la del dom 23:59 no cuenta, la del lun 00:01 sí; meta 2 (semana del 30-11), 2 vistas → al día', esperado: { vistas: 2, semana: 1, meta: 2, semanal: true, nSemana: 2, dias: [0, 0], texto: 'Esta semana: 1 de 2 · Al día', tono: ok, dosLineas: true }, obtenido: resultado[0] },
        { caso: 'dom 13-12: la borrada (Deshacer) no cuenta; lunes + miércoles = 2 esta semana; 3 vistas, meta 2 → adelanto 1', esperado: { vistas: 3, semana: 2, meta: 2, semanal: true, nSemana: 2, dias: [0, 0], texto: 'Esta semana: 2 de 2 · Adelantado: 1 película', tono: ade, dosLineas: true }, obtenido: resultado[1] },
        { caso: 'lun 14-12: semana nueva (0), meta 4 → atraso 1', esperado: { vistas: 3, semana: 0, meta: 4, semanal: true, nSemana: 2, dias: [0, 0], texto: 'Esta semana: 0 de 2 · Atraso: 1 película', tono: atr, dosLineas: true }, obtenido: resultado[2] },
    ]);
    tabla('tarjeta (cargarSemanas real de SeriesAnimeScreen): solo la categoría de Películas semanal, con sus vistas desde el lunes', [
        { caso: 'lun 07 / dom 13 / lun 14', esperado: [{ peliculas: 1, claves: 1, video: false }, { peliculas: 2, claves: 1, video: false }, { peliculas: 0, claves: 1, video: false }], obtenido: tarjetas },
    ]);
    // El modo diario de la cabecera, idéntico a 908cecc (el código inline de entonces, evaluado tal cual).
    const viejo = leerFuente(PEL, REF);
    const i = viejo.indexOf('    const textoAtraso = !calc ? null');
    const j = viejo.indexOf('{ fg: theme.behindFg, bg: theme.behindBg };', viejo.indexOf('const tonoAtraso', i)) + '{ fg: theme.behindFg, bg: theme.behindBg };'.length;
    const viejaCab = new Function('calc', 'theme', `${viejo.slice(i, j)}\nreturn { texto: textoAtraso, tono: tonoAtraso };`);
    const estado = instanciar(extraer(PEL, 'estadoCabecera'), { theme: TEMA });
    const rng = ((a) => () => { a = (a * 1103515245 + 12345) & 0x7fffffff; return a / 0x7fffffff; })(7712);
    const ent = (a, b) => a + Math.floor(rng() * (b - a + 1));
    let difs = 0;
    const casos = [null, ...Array.from({ length: 300 }, () => ({ diffDays: ent(0, 5) * (rng() < 0.5 ? 1 : 0), backlogItems: ent(0, 4) * (rng() < 0.5 ? 1 : 0), adelantoDays: ent(0, 5), adelantoItems: ent(0, 3) * (rng() < 0.4 ? 1 : 0), unit: 'Películas', targetItems: ent(0, 20), validDaysPassed: ent(0, 20) }))];
    for (const c of casos) {
        const nuevo = estado(c, ent(0, 9));
        if (!igual({ texto: nuevo.texto, tono: nuevo.tono }, viejaCab(c, TEMA)) || nuevo.semanal !== false) difs++;
    }
    check(`modo diario de la cabecera idéntico a ${REF} (el código inline de entonces) en ${casos.length} resultados de calculateBacklog sin \`semanal\`, con 1 línea; ${difs} diferencias`, difs === 0 && i > 0 && j > i);
}

// =============================================================================================
seccion(`6. Migración local 12: v11 de ${REF}, fallo → v11 intacta, pre-migracion-v12, columnas, conteos, comparar-sync, validar-respaldo y fixtures`);
// 7.8a (A5, cambio declarado): `sin` acepta una lista; la comparación v11 → vigente excluye además SOLO las 4
// columnas de la migración 13 en backlog (y aparte se exige que valgan NULL: externasNulas).
const EXT13 = ['external_source', 'external_id', 'cover_url', 'release_status'];
const externasNulas = (path) => { const d = new DatabaseSync(path, { readOnly: true }); try { return d.prepare(`SELECT COUNT(*) n FROM backlog WHERE ${EXT13.map((c) => `${c} IS NOT NULL`).join(' OR ')}`).get().n === 0; } finally { d.close(); } };
const huella = (path, { sin = null } = {}) => {
    const lista = sin ? [].concat(sin) : [];
    const d = new DatabaseSync(path, { readOnly: true });
    try {
        const master = d.prepare("SELECT type, name, tbl_name, sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' OR type = 'index' ORDER BY type, name").all()
            .map((r) => ({ ...r, sql: r.sql && lista.reduce((s, c) => s.replace(new RegExp(`,\\s*${c} TEXT`, 'g'), ''), r.sql) }));
        const tablas = {};
        for (const { name } of d.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all()) {
            const filas = d.prepare(`SELECT rowid AS __rowid, * FROM "${name}" ORDER BY rowid`).all().map((r) => { const o = { ...r }; for (const c of lista) delete o[c]; return o; });
            tablas[name] = createHash('sha256').update(JSON.stringify(filas)).digest('hex').slice(0, 16);
        }
        return { uv: d.prepare('PRAGMA user_version').get().user_version, integridad: d.prepare('PRAGMA integrity_check').get().integrity_check, fkCheck: d.prepare('PRAGMA foreign_key_check').all().length, master, tablas };
    } finally { d.close(); }
};
const copia = (de, nombre) => { const p = `${WORK}/mig/${nombre}/app_registro_v3.db`; mkdirSync(dirname(p), { recursive: true }); copyFileSync(de, p); return p; };
const columnasRp = (path) => {
    const d = new DatabaseSync(path, { readOnly: true });
    try {
        return ['entertainment_categories', 'entertainment_quotas_history'].map((t) => {
            const c = d.prepare(`PRAGMA table_info(${t})`).all().find((x) => x.name === 'rhythm_period');
            const noNulos = c ? d.prepare(`SELECT COUNT(*) n FROM ${t} WHERE rhythm_period IS NOT NULL`).get().n : null;
            return c ? { tabla: t, tipo: c.type, notnull: c.notnull, dflt: c.dflt_value, noNulos } : { tabla: t, existe: false };
        });
    } finally { d.close(); }
};
{
    check(`app 1.4.16 cargada de ${REF} (${vieja.archivos} archivos de src/)`, vieja.archivos > 50 && vieja.migrations.LATEST_VERSION === 11);
    // BD v11 con datos de 908cecc: video y lectura con series e historial, Películas con su período (y un
    // cambio de ritmo), una película vista, pausas, una categoría borrada y una serie borrada.
    const O = await vieja.dispositivo(UID, __setDatabasePath);
    O.usar();
    const ok = (res, que) => { if (!res || !res.success) throw new Error(`${que}: ${res && res.error}`); return res; };
    const s = O.svc;
    const cv = ok(await quiet(() => s.addEntertainmentCategory(UID, { name: 'Video v11', type: 'video', startDate: '2026-11-01', daysOfWeek: TODOS, frequency: 0, seriesCount: 3, description: null })), 'cv');
    const cl = ok(await quiet(() => s.addEntertainmentCategory(UID, { name: 'Lectura v11', type: 'reading', startDate: '2026-11-01', daysOfWeek: TODOS, frequency: 2, seriesCount: 3, description: null, blockSize: 2 })), 'cl');
    const cm = ok(await quiet(() => s.addEntertainmentCategory(UID, { name: 'Películas v11', type: 'movie', startDate: '2026-11-01', daysOfWeek: TODOS, frequency: 1, seriesCount: null, description: null })), 'cm');
    const cb = ok(await quiet(() => s.addEntertainmentCategory(UID, { name: 'Borrada v11', type: 'video', startDate: '2026-11-01', daysOfWeek: TODOS, frequency: 0, seriesCount: 3, description: null })), 'cb');
    for (const [c, n, tipo] of [[cv.id, 'Serie A', 'video'], [cv.id, 'Serie B', 'video'], [cl.id, 'Obra A', 'reading'], [cb.id, 'Serie C', 'video']]) {
        ok(await quiet(() => s.addSeriesWithSeasons({ category_id: c, name: n, description: '', status: 'Nueva', current_season: 1, current_episode: 1, total_seasons: 1 }, [{ season_number: 1, episode_count: 5, has_episode_zero: 0 }], null)), n);
        const sid = (await s.db.getFirstAsync('SELECT id FROM series WHERE name = ?', [n])).id;
        ok(await quiet(() => s.markEpisodesWatched(sid, tipo, [{ season: 1, episode: 1 }, { season: 1, episode: 2 }], { season: 1, episode: 3, status: 'Mirando' }, Date.UTC(2026, 10, 20))), `marcar ${n}`);
    }
    ok(await quiet(() => s.addBacklogItem(UID, { type: 'movie', title: 'Película v11', year: null, tags: [] })), 'peli');
    const pid = (await s.db.getFirstAsync("SELECT id FROM backlog WHERE title = 'Película v11'")).id;
    ok(await quiet(() => s.markMovieSeen(pid, cm.id, Date.UTC(2026, 10, 21), 'Pendiente')), 'vista');
    ok(await quiet(() => s.updateEntertainmentCategory(cm.id, { name: 'Películas v11', type: 'movie', startDate: '2026-11-01', daysOfWeek: TODOS, frequency: 2, seriesCount: null, description: null })), 'ritmo 1 → 2');
    ok(await quiet(() => s.pauseCategory(cv.id, '2026-11-10')), 'pausa');
    ok(await quiet(() => s.resumeCategory(cv.id, '2026-11-12')), 'reanudar');
    const serieB = (await s.db.getFirstAsync("SELECT id FROM series WHERE name = 'Serie B'")).id;
    ok(await quiet(() => s.deleteSeries(serieB)), 'borrar serie');
    ok(await quiet(() => s.deleteEntertainmentCategory(cb.id)), 'borrar categoría');
    const uv = (await s.db.getFirstAsync('PRAGMA user_version')).user_version;
    const datos = await s.db.getFirstAsync(`SELECT (SELECT COUNT(*) FROM entertainment_categories) cats, (SELECT COUNT(*) FROM entertainment_quotas_history) periodos,
        (SELECT COUNT(*) FROM watch_history) vistas, (SELECT COUNT(*) FROM entertainment_categories WHERE type = 'movie') movie`);
    await s.db.closeAsync();
    const V11 = O.path;
    check('BD v11 de la 1.4.16 con video, lectura, Películas (con un cambio de ritmo y una vista), pausas y lápidas', uv === 11 && datos.cats === 4 && datos.periodos === 5 && datos.movie === 1 && datos.vistas >= 7, JSON.stringify({ uv, ...datos }));

    const h11 = huella(V11);
    // 1. Fallo general (DEV_FAIL_MIGRATION, tras agregar las columnas): queda v11, IDÉNTICA.
    const pFalla = copia(V11, 'init-falla');
    DEV_FLAGS.DEV_FAIL_MIGRATION = true;
    let abrio = true;
    try { await quiet(() => D.openDevice('mig-falla', pFalla)); } catch { abrio = false; }
    DEV_FLAGS.DEV_FAIL_MIGRATION = false;
    const hFalla = huella(pFalla);
    // 2. Éxito con init() real.
    const pInit = copia(V11, 'init');
    const c0 = backupCalls.length;
    const dev = await D.openDevice('mig-init', pInit);
    const copias = backupCalls.slice(c0);
    const res = await dev.svc.db.getFirstAsync("SELECT payload FROM _migration_log WHERE version = 12 AND kind = 'summary'");
    const p12 = res ? JSON.parse(res.payload) : null;
    const outboxN = (await dev.svc.db.getFirstAsync('SELECT COUNT(*) n FROM outbox')).n;
    await dev.svc.db.closeAsync();
    const outbox11 = (() => { const d = new DatabaseSync(V11, { readOnly: true }); try { return d.prepare('SELECT COUNT(*) n FROM outbox').get().n; } finally { d.close(); } })();
    const h12 = huella(pInit, { sin: ['rhythm_period', ...EXT13] });
    const h11n = huella(V11, { sin: ['rhythm_period', ...EXT13] });
    tabla('migración 12 con init() real', [
        { caso: 'fallo general: no abre, user_version 11 y la BD idéntica (filas con rowid, sqlite_master, integridad)', esperado: { abre: false, igual: true }, obtenido: { abre: abrio, igual: igual(hFalla, h11) } },
        // 7.8a (cambio declarado): init() sigue hasta la vigente (13): copia pre-migracion-v13 y las 4 columnas de backlog en NULL.
        { caso: 'v11 con datos → v12 (y la 13)', esperado: { copias: ['pre-migracion-v12', 'pre-migracion-v13'], uv: 13, externasNulas: true, integridad: 'ok', fkCheck: 0, conteosIguales: true, agregadas: ['entertainment_categories.rhythm_period', 'entertainment_quotas_history.rhythm_period'], outboxSinCambios: true, latest: 13 },
            obtenido: { copias, uv: h12.uv, externasNulas: externasNulas(pInit), integridad: h12.integridad, fkCheck: h12.fkCheck, conteosIguales: !!p12 && Object.keys(p12.before).every((k) => p12.before[k] === p12.after[k]), agregadas: p12 && p12.added, outboxSinCambios: outboxN === outbox11, latest: LATEST_VERSION } },
        { caso: 'las 2 columnas: TEXT, admiten NULL, sin DEFAULT, todas NULL (no rellena nada)', esperado: [{ tabla: 'entertainment_categories', tipo: 'TEXT', notnull: 0, dflt: null, noNulos: 0 }, { tabla: 'entertainment_quotas_history', tipo: 'TEXT', notnull: 0, dflt: null, noNulos: 0 }], obtenido: columnasRp(pInit) },
        { caso: 'sin la columna nueva (ni las 4 de backlog de la 13, A5), cada tabla idéntica fila a fila (rowid incluido) salvo _migration_log, y sqlite_master igual salvo esas columnas', esperado: { tablas: true, master: true },
            obtenido: { tablas: Object.keys(h11n.tablas).every((t) => t === '_migration_log' || h11n.tablas[t] === h12.tablas[t]) && igual(Object.keys(h11n.tablas), Object.keys(h12.tablas)), master: igual(h11n.master, h12.master) } },
    ]);
    const cmp = compareSnapshots(snapshotDb(V11), snapshotDb(pInit));
    check(`comparar-sync: v11 y v12 idénticas en las ${TABLES.length} tablas, mismo saldo`, cmp.identical && cmp.balanceEqual, TABLES.filter((t) => !cmp.tables[t].same).join(','));
    const backup = await import('../src/services/backup.js');
    const validar = async (path, etiqueta) => {
        __setDatabasePath(path);
        const bk = await quiet(() => backup.createBackup());
        const r = spawnSync(process.execPath, ['scripts/validar-respaldo.mjs', bk.json.path, '--db', bk.physical.path, '--out', `${WORK}/validado-${etiqueta}.sqlite`], { encoding: 'utf8' });
        return { ok: r.status === 0 && /Respaldo válido/.test(r.stdout), uv: JSON.parse(readFileSync(bk.json.path, 'utf8')).meta.userVersion };
    };
    tabla('validar-respaldo', [{ caso: 'respaldos v11 y v12', esperado: [{ ok: true, uv: 11 }, { ok: true, uv: 13 }], obtenido: [await validar(copia(V11, 'resp-v11'), 'v11'), await validar(pInit, 'v12')] }]); // 7.8a: vigente 13
    // 3. Los 7 fixtures saneados: toda la cadena hasta la 12 con init() real.
    const filasFx = [];
    for (const nombre of NOMBRES) {
        const p = copia(fixture(nombre), `fx-${nombre}`);
        let estado = null;
        try {
            const dv = await D.openDevice(`fx-${nombre}`, p);
            const r = await dv.svc.db.getFirstAsync("SELECT payload FROM _migration_log WHERE version = 12 AND kind = 'summary'");
            await dv.svc.db.closeAsync();
            const s12 = r ? JSON.parse(r.payload) : null;
            const h = huella(p);
            estado = { uv: h.uv, integridad: h.integridad, fkCheck: h.fkCheck, conteosIguales: !!s12 && Object.keys(s12.before).every((k) => s12.before[k] === s12.after[k]), columnas: columnasRp(p).every((c) => c.tipo === 'TEXT' && c.noNulos === 0) };
        } catch (e) { estado = { error: e.message }; }
        filasFx.push({ caso: nombre, esperado: { uv: 13, integridad: 'ok', fkCheck: 0, conteosIguales: true, columnas: true }, obtenido: estado }); // 7.8a: vigente 13
    }
    tabla('fixtures saneados (copias): migran hasta la 12 con conteos iguales, integridad, sin violaciones de FK y las columnas en NULL', filasFx);
}

// =============================================================================================
async function servidor({ conNueva = true } = {}) {
    const pg = new PGlite();
    await pg.exec(readFileSync('scripts/lib/pg-auth-stub.sql', 'utf8'));
    const files = readdirSync('supabase/migrations').filter((x) => x.endsWith('.sql')).sort().filter((f) => conNueva || f !== MIGRACION_NUEVA);
    for (const f of files) await pg.exec(readFileSync(`supabase/migrations/${f}`, 'utf8'));
    return { pg, T: createPgliteTransport(pg), files, aplicarNueva: () => pg.exec(readFileSync(`supabase/migrations/${MIGRACION_NUEVA}`, 'utf8')) };
}
const nuevoUsuario = async (S, uid) => { await S.pg.query('insert into auth.users (id) values ($1)', [uid]); S.T.uid = uid; };

seccion('7. Supabase: migración 11, CHECK, privilegios, verificar-fase7-7b2, verificar-fase2 y auditar-fase6 (PGlite)');
{
    const S = await servidor({ conNueva: false });
    const todasM = readdirSync('supabase/migrations').filter((x) => x.endsWith('.sql')).sort();
    const sqlMig = readFileSync(`supabase/migrations/${MIGRACION_NUEVA}`, 'utf8').replace(/--.*$/gm, '');
    const chk = (t) => new RegExp(`alter table public\\.${t} add constraint ${t}_rhythm_period_check\\s+check \\(rhythm_period is null or rhythm_period in \\('day', 'week'\\)\\);`, 'i');
    // 7.8a (cambio declarado): es la 11.ª de 12 (la última es la 12.ª, de la 7.8a); el «servidor viejo» de esta
    // suite = todas menos la 11.ª (11 archivos, con la 12.ª: combinación que no existe en la realidad).
    check('la migración de la 7.7b2 es la 11.ª (la 12.ª, de la 7.8a, es la última): begin/commit, 2 add column rhythm_period text + sus 2 CHECK y nada más (sin drop, filas ni otros objetos); revoke + grant S/I/U a authenticated en las 2 tablas',
        todasM[10] === MIGRACION_NUEVA && todasM.at(-1) === '20261208000100_metadatos_externos.sql' && todasM.length === 12 && S.files.length === 11
        && /\bbegin\b/i.test(sqlMig) && /\bcommit\b/i.test(sqlMig)
        && /alter table public\.entertainment_categories add column rhythm_period text;/i.test(sqlMig) && /alter table public\.entertainment_quotas_history add column rhythm_period text;/i.test(sqlMig)
        && chk('entertainment_categories').test(sqlMig) && chk('entertainment_quotas_history').test(sqlMig)
        && (sqlMig.match(/\badd column\b/gi) || []).length === 2 && (sqlMig.match(/\badd constraint\b/gi) || []).length === 2
        && !/\b(drop|delete|truncate|rename|insert\s+into|create)\b/i.test(sqlMig) && !/\bupdate\s+public\./i.test(sqlMig)
        && ['entertainment_categories', 'entertainment_quotas_history'].every((t) => new RegExp(`revoke all on table public\\.${t} from anon, authenticated, public;`, 'i').test(sqlMig) && new RegExp(`grant select, insert, update on table public\\.${t} to authenticated;`, 'i').test(sqlMig))
        && (sqlMig.match(/\bgrant\b/gi) || []).length === 2);
    const ROLES = "('anon', 'authenticated', 'PUBLIC', 'service_role')";
    const privilegios = async (pg) => {
        const r = {};
        for (const t of ['entertainment_categories', 'entertainment_quotas_history']) {
            r[t] = {
                tabla: (await pg.query(`
                    select case when a.grantee = 0 then 'PUBLIC' else a.grantee::regrole::text end as rol, a.privilege_type as p, a.is_grantable as g
                    from pg_class c, aclexplode(c.relacl) a
                    where c.oid = 'public.${t}'::regclass and (case when a.grantee = 0 then 'PUBLIC' else a.grantee::regrole::text end) in ${ROLES}
                    order by 1, 2`)).rows.map((x) => `${x.rol}:${x.p}:${x.g}`),
                columnas: (await pg.query(`select column_name, grantee, privilege_type from information_schema.column_privileges where table_schema = 'public' and table_name = '${t}' and grantee in ${ROLES} order by 1, 2, 3`)).rows.map((x) => `${x.column_name}:${x.grantee}:${x.privilege_type}`),
                pol: (await pg.query(`select policyname, cmd from pg_policies where schemaname = 'public' and tablename = '${t}' order by 1`)).rows.map((x) => `${x.policyname}:${x.cmd}`),
                rls: (await pg.query(`select relrowsecurity r from pg_class where oid = 'public.${t}'::regclass`)).rows[0].r,
            };
        }
        return r;
    };
    const uid = '00000000-0000-4000-8000-0000000077d1';
    await S.pg.query('insert into auth.users (id) values ($1)', [uid]);
    let nId = 0;
    const id = () => `00000000-0000-4000-8000-0000000f${String(++nId).padStart(4, '0')}`;
    const catId = id();
    await S.pg.query("insert into public.entertainment_categories (id, user_id, name, type, created_at, updated_at) values ($1, $2, 'X', 'movie', now(), now())", [catId, uid]);
    const insCat = async (rp) => { try { await S.pg.query("insert into public.entertainment_categories (id, user_id, name, type, rhythm_period, created_at, updated_at) values ($1, $2, 'X', 'movie', $3, now(), now())", [id(), uid, rp]); return 'ok'; } catch (e) { return e.code; } };
    const insQ = async (rp) => { try { await S.pg.query("insert into public.entertainment_quotas_history (id, user_id, category_id, quotas, start_date, rhythm_period, created_at, updated_at) values ($1, $2, $3, '{}'::jsonb, '2026-12-01', $4, now(), now())", [id(), uid, catId, rp]); return 'ok'; } catch (e) { return e.code; } };
    const antesIns = [await insCat('week'), await insQ('week')];
    const antes = await privilegios(S.pg);
    let errMig = null;
    try { await S.aplicarNueva(); } catch (e) { errMig = e.message; }
    const despues = await privilegios(S.pg);
    // information_schema.column_privileges lista también la columna nueva con lo que hereda de la tabla:
    // se separa y se exige que sea exactamente lo de una columna existente (frequency).
    const heredada = {};
    for (const t of Object.keys(despues)) {
        const nueva = despues[t].columnas.filter((c) => c.startsWith('rhythm_period:')).map((c) => c.slice('rhythm_period:'.length));
        const comoFrequency = despues[t].columnas.filter((c) => c.startsWith('frequency:')).map((c) => c.slice('frequency:'.length));
        heredada[t] = nueva.length > 0 && igual(nueva, comoFrequency) && !nueva.some((c) => /^(anon|PUBLIC):/.test(c));
        despues[t] = { ...despues[t], columnas: despues[t].columnas.filter((c) => !c.startsWith('rhythm_period:')) };
    }
    const vals = [null, 'day', 'week', 'month', '', 'WEEK'];
    const conCat = [], conQ = [];
    for (const v of vals) { conCat.push(await insCat(v)); conQ.push(await insQ(v)); }
    const filaPrevia = (await S.pg.query('select rhythm_period from public.entertainment_categories where id = $1', [catId])).rows[0].rhythm_period;
    tabla('CHECK real y privilegios', [
        { caso: 'sin la migración: la columna no existe (42703) en las 2 tablas', esperado: ['42703', '42703'], obtenido: antesIns },
        { caso: 'con la migración (sobre filas existentes, que quedan NULL): NULL / day / week ok; month, vacío y WEEK rechazados (23514), en las 2 tablas', esperado: { err: null, previa: null, cat: ['ok', 'ok', 'ok', '23514', '23514', '23514'], q: ['ok', 'ok', 'ok', '23514', '23514', '23514'] }, obtenido: { err: errMig, previa: filaPrevia, cat: conCat, q: conQ } },
        { caso: 'privilegios de tabla y de las columnas que ya existían, políticas y RLS idénticos antes y después (las 2 tablas)', esperado: antes, obtenido: despues },
        { caso: 'rhythm_period hereda exactamente los privilegios de columna de frequency (nada para anon / PUBLIC), en las 2 tablas', esperado: { entertainment_categories: true, entertainment_quotas_history: true }, obtenido: heredada },
    ]);
    const sql = readFileSync('supabase/verificar-fase7-7b2.sql', 'utf8');
    const escritura = /\b(insert|update|delete|alter|create|drop|grant|revoke|truncate)\b/i.test(sql.replace(/--.*$/gm, '').replace(/'[^']*'/g, "''"));
    const conMig = (await S.pg.query(sql)).rows;
    const sinMig = (await (await servidor({ conNueva: false })).pg.query(sql)).rows;
    tabla('verificar-fase7-7b2.sql (9 filas)', [
        { caso: 'solo lectura (un SELECT, sin escritura fuera de comentarios y literales)', esperado: false, obtenido: escritura },
        { caso: 'con la migración: 9 filas, todas ok', esperado: { filas: 9, malas: [] }, obtenido: { filas: conMig.length, malas: conMig.filter((r) => !r.ok).map((r) => `${r.orden}:${r.valor}`) } },
        { caso: 'sin la migración: fallan solo las filas 1–4, sin error', esperado: [1, 2, 3, 4], obtenido: sinMig.filter((r) => !r.ok).map((r) => r.orden) },
    ]);
    const AUD = readFileSync('supabase/auditar-fase6.sql', 'utf8');
    const X = await servidor();
    const u = '00000000-0000-4000-8000-0000000077d2';
    await X.pg.query('insert into auth.users (id) values ($1)', [u]);
    await X.pg.query("insert into auth.identities (user_id, provider) values ($1, 'google')", [u]);
    await X.pg.exec('begin transaction read only');
    let a11;
    try { a11 = (await X.pg.query(AUD)).rows; } finally { await X.pg.exec('rollback'); }
    const kind = (r) => (r.esperado === null ? 'I' : r.chequeo.startsWith('(solo Supabase)') ? 'S' : 'E');
    const estrictos = a11.filter((r) => kind(r) === 'E');
    const v2 = (await (await servidor()).pg.query(readFileSync('supabase/verificar-fase2.sql', 'utf8'))).rows;
    check(`auditar-fase6.sql con la migración: ${estrictos.filter((r) => r.ok === true).length}/${estrictos.length} estrictos ok; verificar-fase2.sql ${v2.filter((r) => r.ok).length}/${v2.length}`,
        estrictos.length === 16 && estrictos.every((r) => r.ok === true) && v2.length === 22 && v2.every((r) => r.ok),
        [...estrictos.filter((r) => r.ok !== true).map((r) => `aud #${r.orden} ${r.valor}`), ...v2.filter((r) => !r.ok).map((r) => `v2 ${r.orden}:${r.valor}`)].join(', '));
}

// =============================================================================================
seccion('8. Sync entre 2 dispositivos: una categoría de Películas que pasa a semanal y sus períodos');
{
    const S = await servidor();
    const uid = '00000000-0000-4000-8000-0000000077e1';
    await nuevoUsuario(S, uid);
    const A = await entorno(uid);
    const cat = await A.catPel({ frequency: 1, startDate: dia(-10), rhythmPeriod: 'day' });
    A.ok(await quiet(() => A.db.updateEntertainmentCategory(cat.id, { name: cat.name, type: 'movie', startDate: dia(-10), daysOfWeek: TODOS, frequency: 3, seriesCount: null, description: null, rhythmPeriod: 'week' })), 'a semanal');
    await pausa(3);
    const PA = pantalla(A, cat);
    const m1 = await A.peli('Vista en A');
    await PA.vista(await A.fila(cat, m1));
    A.usar();
    await quiet(() => engine.ensureInitialUpload(CFG));
    const oa = await quiet(() => engine.syncOnce(CFG, S.T));
    const B = await entorno(uid);
    B.usar();
    await quiet(() => engine.ensureInitialUpload(CFG));
    const ob = await quiet(() => engine.syncOnce(CFG, S.T));
    A.usar(); await quiet(() => engine.syncOnce(CFG, S.T));
    const cmp = compareSnapshots(snapshotDb(A.dev.path), snapshotDb(B.dev.path));
    const vista = async (E) => {
        const c = await E.categoriaPorId(cat.id);
        const calc = utils.calculateBacklog(c, c.totalWatched);
        return { rp: c.rhythm_period, periodos: c.quotas_history.map((p) => [p.start_date === dia(-10) ? 'inicio' : p.start_date === dia(1) ? 'mañana' : p.start_date, p.end_date === dia(0) ? 'hoy' : p.end_date, p.frequency, p.rhythm_period]), calc };
    };
    const va = await vista(A), vb = await vista(B);
    const srvCat = (await S.pg.query('select rhythm_period from public.entertainment_categories where id = $1', [cat.id])).rows.map((r) => r.rhythm_period);
    const srvQ = (await S.pg.query('select rhythm_period from public.entertainment_quotas_history where category_id = $1 and deleted_at is null order by start_date', [cat.id])).rows.map((r) => r.rhythm_period);
    tabla('A sube, B baja', [{
        caso: 'la categoría semanal y sus 2 períodos (diario hasta hoy, semanal desde mañana) llegan iguales; mismo cálculo; el servidor guarda week / NULL',
        esperado: { a: 'ok', b: 'ok', identicos: true, b_: { rp: 'week', periodos: [['inicio', 'hoy', 1, null], ['mañana', null, 3, 'week']] }, mismoCalculo: true, servidor: { cat: ['week'], periodos: [null, 'week'] } },
        obtenido: { a: oa.status, b: ob.status, identicos: cmp.identical, b_: { rp: vb.rp, periodos: vb.periodos }, mismoCalculo: igual(va.calc, vb.calc), servidor: { cat: srvCat, periodos: srvQ } },
    }]);
    A.usar(); const z1 = await quiet(() => engine.syncOnce(CFG, S.T));
    B.usar(); const z2 = await quiet(() => engine.syncOnce(CFG, S.T));
    tabla('segunda sincronización', [{ caso: 'remota y local en 0 (A y B)', esperado: [[0, 0], [0, 0]], obtenido: [[z1.remoteWrites, z1.localWrites], [z2.remoteWrites, z2.localWrites]] }]);
}

// =============================================================================================
seccion(`9. Compatibilidad a (la 1.4.16, ${REF}, contra el servidor CON la migración 11) y b (la 1.4.17 contra uno SIN ella)`);
{
    // a) La 1.4.16 ignora la columna (fromRemote solo mapea las suyas) y su upsert no la manda: el servidor
    // conserva 'week'. La ve como «N por día» (P10, solo visual).
    const S = await servidor();
    const uid = '00000000-0000-4000-8000-0000000077f1';
    await nuevoUsuario(S, uid);
    const N = await entorno(uid);
    const cat = await N.catPel({ frequency: 2, startDate: dia(-10), rhythmPeriod: 'week' });
    N.usar();
    await quiet(() => engine.ensureInitialUpload(CFG));
    const n1 = await quiet(() => engine.syncOnce(CFG, S.T));
    const O = await vieja.dispositivo(uid, __setDatabasePath);
    O.usar();
    await quiet(() => vieja.engine.ensureInitialUpload(CFG_VIEJA));
    const o1 = await quiet(() => vieja.engine.syncOnce(CFG_VIEJA, S.T));
    const catO = (await O.svc.getEntertainmentCategories(uid)).categories.find((c) => c.id === cat.id);
    const utilsVieja = await import(pathToFileURL(`${WORK}/app-${REF}/src/services/backlogUtils.js`).href);
    const calcO = catO ? utilsVieja.calculateBacklog(catO, 0) : null;
    // La 1.4.16 renombra la categoría con el ritmo que ve (2 y todos los días): no crea períodos.
    const ren = await quiet(() => O.svc.updateEntertainmentCategory(cat.id, { name: 'Renombrada', type: 'movie', startDate: dia(-10), daysOfWeek: TODOS, frequency: 2, seriesCount: null, description: null }));
    O.usar();
    const o2 = await quiet(() => vieja.engine.syncOnce(CFG_VIEJA, S.T));
    N.usar();
    const n2 = await quiet(() => engine.syncOnce(CFG, S.T));
    const catN = await N.categoriaPorId(cat.id);
    const srv = (await S.pg.query('select name, rhythm_period from public.entertainment_categories where id = $1', [cat.id])).rows[0];
    const srvQ = (await S.pg.query('select count(*)::int n, count(*) filter (where rhythm_period = $2)::int week from public.entertainment_quotas_history where category_id = $1 and deleted_at is null', [cat.id, 'week'])).rows[0];
    await O.svc.db.closeAsync();
    tabla('compatibilidad a', [{
        caso: 'la 1.4.16 baja la categoría semanal sin error, la ve «por día» (P10), la renombra; el servidor y la 1.4.17 conservan «week»',
        esperado: { n1: 'ok', o1: 'ok', o_ve: { existe: true, columna: false, semanal: false }, renombra: true, o2: 'ok', n2: 'ok', servidor: { name: 'Renombrada', rhythm_period: 'week' }, periodos: { n: 1, week: 1 }, nueva: { name: 'Renombrada', rp: 'week', semanal: true } },
        obtenido: { n1: n1.status, o1: o1.status, o_ve: { existe: !!catO, columna: !!catO && 'rhythm_period' in catO, semanal: !!calcO && calcO.semanal === true }, renombra: !!ren.success, o2: o2.status, n2: n2.status, servidor: srv, periodos: srvQ, nueva: { name: catN.name, rp: catN.rhythm_period, semanal: utils.calculateBacklog(catN, catN.totalWatched).semanal === true } },
    }]);

    // b) La 1.4.17 contra un servidor sin la migración 11: categorías y períodos quedan bloqueados (columna
    // desconocida, no es red); nada se pierde; tras el SQL y "Reintentar", converge.
    const Sb = await servidor({ conNueva: false });
    const uidB = '00000000-0000-4000-8000-0000000077f2';
    await nuevoUsuario(Sb, uidB);
    const M = await entorno(uidB);
    const catB = await M.catPel({ frequency: 2, startDate: dia(-10), rhythmPeriod: 'week' });
    M.usar();
    await quiet(() => engine.ensureInitialUpload(CFG));
    const b1 = await quiet(() => engine.syncOnce(CFG, Sb.T));
    const bloqueadas = (await D.all(M.dev, 'SELECT DISTINCT table_name t FROM outbox WHERE blocked_at IS NOT NULL ORDER BY 1')).map((r) => r.t);
    const local = (await M.uno('SELECT rhythm_period rp FROM entertainment_categories WHERE id = ?', [catB.id])).rp;
    await Sb.aplicarNueva();
    M.usar();
    await quiet(() => engine.unblockAll());
    const b2 = await quiet(() => engine.syncOnce(CFG, Sb.T));
    const ob = await D.one(M.dev, 'SELECT COUNT(*) raw, SUM(blocked_at IS NOT NULL) blocked FROM outbox');
    const srvB = (await Sb.pg.query('select rhythm_period from public.entertainment_categories where id = $1', [catB.id])).rows.map((r) => r.rhythm_period);
    const srvBQ = (await Sb.pg.query('select rhythm_period from public.entertainment_quotas_history where category_id = $1', [catB.id])).rows.map((r) => r.rhythm_period);
    tabla('compatibilidad b', [{
        caso: 'servidor sin la migración → categoría y período bloqueados → SQL → Reintentar → converge',
        esperado: { ciclo1: true, bloqueadas: ['entertainment_categories', 'entertainment_quotas_history'], local: 'week', trasReintentar: 'ok', outbox: { raw: 0, blocked: 0 }, servidor: { cat: ['week'], periodos: ['week'] } },
        obtenido: { ciclo1: ['ok', 'offline', 'error'].includes(b1.status), bloqueadas, local, trasReintentar: b2.status, outbox: { raw: ob.raw, blocked: ob.blocked || 0 }, servidor: { cat: srvB, periodos: srvBQ } },
    }]);
}

// =============================================================================================
seccion('10. Estáticas con controles negativos');
{
    // Ninguna comparación con 'reading' en los archivos del ritmo (7.7b1, ajuste 3).
    const COMP = /(===|!==|==|!=)\s*['"]reading['"]|['"]reading['"]\s*(===|!==|==|!=)|case\s+['"]reading['"]/;
    const ARCH3 = ['src/entertainment/rhythm.ts', 'src/services/backlogUtils.js', 'src/data/repositories/entertainment.ts'];
    const con = ARCH3.filter((a) => COMP.test(sinComentarios(leer(a))));
    check(`ninguna comparación con 'reading' en ${ARCH3.map((a) => a.split('/').pop()).join(', ')}; control negativo detectado`,
        con.length === 0 && COMP.test(`${sinComentarios(leer(ARCH3[0]))}\nif (category.type === 'reading') {}`), con.join(', '));
    // D2: el período solo en Películas. backlogUtils con su guarda; rhythm.ts escribe la clave solo bajo
    // usesRhythmPeriod(type); el repositorio, solo bajo usesRhythmPeriod(data.type).
    const BU = sinComentarios(leer('src/services/backlogUtils.js'));
    const guardaBU = (c) => /export const getRhythmPeriodForDate = \(date, category\) => \{\s*if \(!category \|\| category\.type !== 'movie'\) return 'day';/.test(c);
    const RT = sinComentarios(leer('src/entertainment/rhythm.ts'));
    const guardaRT = (c) => { const esc = c.split('\n').filter((l) => /\.rhythm_period\s*=/.test(l)); return esc.length === 2 && esc.every((l) => /if \(usesRhythmPeriod\(type\)\) \w+\.rhythm_period =/.test(l)) && /export const usesRhythmPeriod = \(type: string\): boolean => type === 'movie';/.test(c); };
    const RE = sinComentarios(leer('src/data/repositories/entertainment.ts'));
    const guardaRE = (c) => { const esc = c.split('\n').filter((l) => /rhythm_period\s*[:=]/.test(l)); return esc.length === 2 && /const semanal = usesRhythmPeriod\(data\.type\) && storedRhythmPeriod\(data\) === 'week' \? \{ rhythm_period: 'week' \} : \{\};/.test(c) && /if \(usesRhythmPeriod\(data\.type\)\) kValues\.rhythm_period = storedRhythmPeriod\(data\);/.test(c); };
    check('D2: el período solo en Películas (guarda en backlogUtils; escrituras de rhythm_period solo bajo usesRhythmPeriod en rhythm.ts y en el repositorio); 3 controles negativos detectados',
        guardaBU(BU) && guardaRT(RT) && guardaRE(RE)
        && !guardaBU(BU.replace("if (!category || category.type !== 'movie') return 'day';", "if (!category) return 'day';"))
        && !guardaRT(RT.replace('if (usesRhythmPeriod(type)) previo.rhythm_period', 'previo.rhythm_period'))
        && !guardaRE(RE.replace('if (usesRhythmPeriod(data.type)) kValues.rhythm_period', 'kValues.rhythm_period')),
        JSON.stringify({ bu: guardaBU(BU), rt: guardaRT(RT), re: guardaRE(RE) }));
    // El formulario: el segmentado y el campo semanal solo en el bloque `type === 'movie'`, dentro de
    // HojaConTeclado; los días se ocultan en semanal; el campo N con solo dígitos.
    const CAT = leer(CATEGORIAS);
    const rangosHoja = (c) => { const r = []; let i = 0; for (;;) { const a = c.indexOf('<HojaConTeclado', i); if (a < 0) break; const b = c.indexOf('</HojaConTeclado>', a); r.push([a, b]); i = b + 1; } return r; };
    const formOk = (c) => {
        const ini = c.indexOf("{type === 'movie' && (", c.indexOf('7.7b1 (D11): Películas, «N por día»'));
        const fin = c.indexOf('\n                            )}', ini);
        if (ini < 0 || fin < 0) return false;
        const tokens = ['TEXTOS_PELICULAS.porDia', 'TEXTOS_PELICULAS.porSemana', 'TEXTOS_PELICULAS.campoPorSemana', 'TEXTOS_PELICULAS.ayudaRitmoSemana'];
        const pos = tokens.flatMap((t) => [...c.matchAll(new RegExp(t.replace('.', '\\.'), 'g'))].map((m) => m.index));
        const enHoja = rangosHoja(c).some(([a, b]) => a < ini && fin < b);
        return pos.length === 4 && pos.every((p) => p > ini && p < fin) && enHoja
            && /\) : \(type === 'movie' && ritmoPeliculasDeTexto\(frequency\)\.periodo === 'week'\) \? null : \(/.test(c)
            && /value=\{ritmoPeliculasDeTexto\(frequency\)\.n\}/.test(c) && /keyboardType="number-pad"\s*\n\s*maxLength=\{MAX_DIGITOS_PELICULAS\}/.test(c);
    };
    check('formulario: el segmentado «N por día» / «N por semana» y el campo semanal solo en el bloque de Películas, dentro de HojaConTeclado; días ocultos en semanal; N solo dígitos; controles negativos (un texto fuera del bloque, los días sin ocultar) detectados',
        formOk(CAT) && !formOk(`${CAT}\n<Text>{TEXTOS_PELICULAS.porSemana}</Text>`) && !formOk(CAT.replace(") : (type === 'movie' && ritmoPeliculasDeTexto(frequency).periodo === 'week') ? null : (", ') : (')));
    // P9: el texto semanal en 2 líneas (cabecera y tarjeta); el diario sigue en 1. Sin Alert ni Modal.
    const PCODE = leer(PEL);
    const lineas = (p, c) => /numberOfLines=\{cabecera\.semanal \? 2 : 1\} ellipsizeMode="tail">\{textoAtraso\}/.test(p) && /<Text numberOfLines=\{2\} ellipsizeMode="tail" style=\{\[styles\.calcText, \{ color: tonoSemanal\.fg, fontFamily: FONT\.bold \}\]\}>\s*\{semanal\.texto\}/.test(c)
        && /\{calc && !semanal && \(/.test(c);
    check('P9: «Esta semana…» en 2 líneas en la cabecera y en la tarjeta (el cálculo diario solo sin semanal); sin Alert ni Modal en las 2 pantallas; control negativo detectado',
        lineas(PCODE, CAT) && !/Alert\.alert|<Modal\b/.test(PCODE) && !/Alert\.alert/.test(CAT) && !lineas(PCODE.replace('numberOfLines={cabecera.semanal ? 2 : 1}', 'numberOfLines={1}'), CAT));
    // Video y lectura sin cambios desde 908cecc (pantallas, componentes y motor).
    const SIN = ['src/screens/SeriesDetailScreen.js', 'src/screens/ChapterRegistryScreen.js', 'src/screens/ReadingDetailScreen.js', 'src/screens/ReadingRegistryScreen.js', 'src/screens/BacklogScreen.js',
        'src/components/PuntoInicio.js', 'src/components/HojaVolverAVer.js', 'src/components/FilaDeslizable.js', 'src/components/PendientePicker.js',
        'src/entertainment/queue.ts', 'src/entertainment/seriesDetail.ts', 'src/entertainment/resume.ts', 'src/entertainment/start.ts', 'src/entertainment/undo.ts', 'src/entertainment/structureLocks.ts', 'src/entertainment/backlogList.ts', 'src/entertainment/tags.ts', 'src/entertainment/link.ts'];
    // 7.8a (cambio declarado): compara el par de commits de la 7.7b2 (908cecc..b40c3c9) y no el árbol de trabajo,
    // porque la 7.8a cambia a propósito Pendiente, Series, Lectura, link.ts, src/data, el mapeo y supabase.
    const REF_FIN = 'b40c3c9';
    const sinDif = (archivos) => spawnSync('git', ['diff', '--quiet', REF, REF_FIN, '--', ...archivos], { encoding: 'utf8' }).status === 0;
    check(`video, lectura y Pendiente sin cambios entre ${REF} y ${REF_FIN}: ${SIN.length} archivos; control negativo (PeliculasScreen sí cambió) detectado`, sinDif(SIN) && !sinDif([PEL]), SIN.filter((a) => !sinDif([a])).join(', '));
    // Alcance: lo versionado que cambió en src/data, src/sync y supabase, y lo nuevo (en el par de commits).
    const porFiltro = (f) => spawnSync('git', ['diff', '--name-only', `--diff-filter=${f}`, REF, REF_FIN, '--', 'src', 'supabase'], { encoding: 'utf8' }).stdout.split('\n').filter(Boolean).sort();
    const cambiados = porFiltro('M').filter((p) => /^(src\/data|src\/sync|supabase)\//.test(p));
    const nuevos = porFiltro('A');
    tabla(`alcance entre ${REF} y ${REF_FIN} en src/data, src/sync y supabase`, [
        { caso: 'versionados cambiados / nuevos', esperado: { cambiados: ['src/data/repositories/entertainment.ts', 'src/sync/mapping.ts'], nuevos: ['src/data/db/migration12.ts', 'supabase/migrations/20261207000100_ritmo_semanal.sql', 'supabase/verificar-fase7-7b2.sql'] }, obtenido: { cambiados, nuevos } },
    ]);
    // Fachada y mapeo: getCategoryWatchedSince es una lectura (no está en QUEUED_MUTATIONS ni usa mutate);
    // rhythm_period 'text' en las 2 tablas; 16 tablas.
    const DBJS = leer('src/services/db.js');
    const lectura = (c) => !/'getCategoryWatchedSince'/.test(c.slice(c.indexOf('QUEUED_MUTATIONS'))) && /async getCategoryWatchedSince\(categoryId, desdeMs\) \{[\s\S]{0,200}?entertainment\.getCategoryWatchedSince\(categoryId, desdeMs\)/.test(c)
        && !/async getCategoryWatchedSince[\s\S]{0,300}?mutate\(/.test(c.slice(c.indexOf('async getCategoryWatchedSince'), c.indexOf('async getCategoryWatchedSince') + 320));
    check('fachada: getCategoryWatchedSince es una lectura (fuera de QUEUED_MUTATIONS, sin mutate); mapeo: rhythm_period «text» en las 2 tablas, 16 tablas; control negativo detectado',
        lectura(DBJS) && COLUMNS.entertainment_categories.rhythm_period === 'text' && COLUMNS.entertainment_quotas_history.rhythm_period === 'text' && TABLES.length === 16
        && !lectura(DBJS.replace("'markMovieSeen'", "'markMovieSeen', 'getCategoryWatchedSince'")));
    // 7.8a (cambio declarado): LATEST_VERSION «al menos 12» (la 13 es de la 7.8a).
    check('migration12.ts existe y está registrada como la 12 (LATEST_VERSION al menos 12)', existsSync('src/data/db/migration12.ts') && LATEST_VERSION >= 12 && /\{\s*version: 12,[\s\S]{0,400}?requiresBackup: true,\s*up: migration12,/.test(leer('src/services/migrations.js')));
}

// =============================================================================================
seccion('11. Versión');
{
    const app = JSON.parse(leer('app.json')).expo;
    // 7.8a (cambio declarado): «al menos 1.4.17 / 31» (la 1.4.18 / 32 es de la 7.8a).
    const [ma, mi, pa] = app.version.split('.').map(Number);
    check('versión al menos 1.4.17 / versionCode 31 (7.7b2)', (ma > 1 || (ma === 1 && (mi > 4 || (mi === 4 && pa >= 17)))) && app.android.versionCode >= 31, `${app.version} / ${app.android.versionCode}`);
}

try { rmSync(WORK, { recursive: true, force: true }); } catch { /* conexiones abiertas en Windows */ }
console.log(fallas === 0 ? `\nFASE 7.7b2: ${total} OK.` : `\n${fallas} de ${total} prueba(s) fallaron.`);
process.exit(fallas === 0 ? 0 : 1);
