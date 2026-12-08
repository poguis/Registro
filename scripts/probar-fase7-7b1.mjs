// Fase 7.7b1 — Películas con ritmo (O14; D1–D11, P1–P13 y los 7 ajustes de la aprobación). Con
// migración (local 11, reconstrucción de entertainment_categories con el procedimiento oficial de
// SQLite y las claves foráneas apagadas; Supabase 10, el CHECK de type).
//
// Tablas esperadas ESCRITAS A MANO desde las decisiones y el plan aprobado, no desde lo que la app hace
// hoy. Código real: motor (src/entertainment/), backlogUtils, la fachada (src/services/db.js) sobre BD
// node:sqlite SINTÉTICAS en un temporal del sistema, las funciones reales de las pantallas
// (scripts/lib/extraer-pantalla.mjs), el runner real de migraciones (src/services/migrations.js) sobre
// el shim de expo-sqlite, los fixtures saneados (scripts/lib/fixtures.mjs), el esquema real de
// supabase/migrations/ en PGlite (con el stub de auth) y, para la equivalencia, la migración y la
// compatibilidad, el código de la app 1.4.14 (ca99b1c, cargado con `git show`). Nunca toca un proyecto
// remoto ni datos reales; no imprime filas.
//
// Secciones:
//   1. motor puro: P4, P6, D11, pestañas, D4, D8 y las reglas por tipo
//   2. video y lectura idénticos a ca99b1c (ritmo y backlogUtils, semilla)
//   3. formulario de categoría real (openModal / handleSave), ritmo «N por día» desde mañana y D4
//   4. acciones reales de la pantalla de Películas (Empezar / Vista / Deshacer / Desmarcar / Nueva)
//      con su outbox, P2 corregida (ajuste 1), deshacer vencido y la guarda
//   5. D8 (Pendiente), borrar desde Pendiente, D4 título ↔ nombre y P5 al borrar la categoría
//   6. migración 11: v10 de ca99b1c con lápidas e hijas, fallos a–f, runner (ajuste 6), controles
//      negativos, fixtures saneados, pre-migracion-v11, comparar-sync y validar-respaldo
//   7. Supabase: migración 10, CHECK, privilegios, verificar-fase7-7b1, verificar-fase2, auditar-fase6
//   8. sync entre 2 dispositivos y P4 con el ajuste 2 (dos categorías de Películas)
//   9. compatibilidad a (1.4.14 contra el servidor con la migración) y b (1.4.15 contra uno sin ella)
//  10. estáticas con controles negativos (ajustes 3 y 5, pantallas)
//  11. versión
//  12. corrección (1.4.16, referencia 5e139b1): D12 (la reconciliación no toca películas sin categoría
//      vigente y con ella solo cuentan las borradas de la vigente), la defensa `esperado` y D6 completa
//      («Vista» también en Pendientes), con la sync real y las funciones reales de las pantallas
//
// Uso: node scripts/probar-fase7-7b1.mjs
import { extraer, instanciar as instanciarPantalla } from './lib/extraer-pantalla.mjs'; // antes que test-hooks
import './lib/test-hooks.mjs';
import { rmSync, mkdirSync, readFileSync, readdirSync, copyFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { pathToFileURL } from 'node:url';
import { spawnSync, execFileSync } from 'node:child_process';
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
const { __setDatabasePath, openDatabaseAsync } = await import('./lib/expo-sqlite-shim.mjs');
const { DEV_FLAGS, maybeFailStep } = await import('../src/services/devFlags.js');
const { backupCalls } = await import('./lib/backup-stub.mjs');
const { LATEST_VERSION, runMigrations, MIGRATIONS } = await import('../src/services/migrations.js');
const { OLD_CHECK, NEW_CHECK } = await import('../src/data/db/migration11.ts');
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

const REF = 'ca99b1c'; // app 1.4.14 (cierre de la 7.7a2)
const PEL = 'src/screens/PeliculasScreen.js';
const CATEGORIAS = 'src/screens/SeriesAnimeScreen.js';
const BACKLOG = 'src/screens/BacklogScreen.js';
const MIGRACION_NUEVA = '20261203000100_tipo_peliculas.sql';
const CFG = { ...DEFAULT_SYNC_CONFIG, enabled: true };
const WORK = join(tmpdir(), 'registro-pruebas-fase7-7b1').replace(/\\/g, '/');
try { rmSync(WORK, { recursive: true, force: true }); } catch { /* archivos abiertos de una ejecución anterior */ }
mkdirSync(WORK, { recursive: true });
const D = createDevices(`${WORK}/disp`);
let nBD = 0;
const UID = '00000000-0000-4000-8000-0000000077b1'; // uid SINTÉTICO
const TODOS = { Monday: 1, Tuesday: 1, Wednesday: 1, Thursday: 1, Friday: 1, Saturday: 1, Sunday: 1 };
const NINGUNO = { Monday: 0, Tuesday: 0, Wednesday: 0, Thursday: 0, Friday: 0, Saturday: 0, Sunday: 0 };
const dia = (n) => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + n); return utils.getLocalDateString(d); };
const fechaDe = (n) => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() + n); return d; };
const instanciar = (ext, deps) => instanciarPantalla(ext, { ...utils, ...motorCategoria, ...motorVinculo, ...pel, ...deps });
const T = pel.TEXTOS_PELICULAS;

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

// =============================================================================================
seccion('1. Motor puro: P4, P6, D11, pestañas, D4, D8 y las reglas por tipo');
{
    const c = (id, created_at, type = 'movie', deleted_at = null) => ({ id, created_at, type, deleted_at });
    const cats = [c('b', '2026-12-02T10:00:00.000Z'), c('a', '2026-12-02T10:00:00.000Z'), c('z', '2026-12-01T09:00:00.000Z', 'movie', '2026-12-02T00:00:00.000Z'), c('v', '2026-01-01T00:00:00.000Z', 'video')];
    tabla('P4: la categoría de Películas vigente es la viva más antigua (created_at, y el id si empatan); las demás, duplicadas', [
        { caso: 'empate de created_at → gana el id menor; la borrada y la de video no cuentan', esperado: { vigente: 'a', duplicadas: ['b'] }, obtenido: (({ vigente, duplicadas }) => ({ vigente: vigente && vigente.id, duplicadas: duplicadas.map((d) => d.id) }))(pel.moviesCategory(cats)) },
        { caso: 'isDuplicateMoviesCategory: b / a / video', esperado: [true, false, false], obtenido: [pel.isDuplicateMoviesCategory(cats[0], cats), pel.isDuplicateMoviesCategory(cats[1], cats), pel.isDuplicateMoviesCategory(cats[3], cats)] },
        { caso: 'sin categorías', esperado: { vigente: null, duplicadas: [] }, obtenido: pel.moviesCategory([]) },
    ]);
    tabla('P6 / D2: tipos que ofrece el formulario', [
        { caso: 'nueva sin Películas viva', esperado: ['video', 'reading', 'movie'], obtenido: pel.categoryTypeOptions([cats[3]], null) },
        { caso: 'nueva con Películas viva', esperado: ['video', 'reading'], obtenido: pel.categoryTypeOptions(cats, null) },
        { caso: 'nueva con solo una Películas borrada', esperado: ['video', 'reading', 'movie'], obtenido: pel.categoryTypeOptions([cats[2]], null) },
        { caso: 'editar una de Películas / de video / de lectura', esperado: [['movie'], ['video', 'reading'], ['video', 'reading']], obtenido: [pel.categoryTypeOptions(cats, 'movie'), pel.categoryTypeOptions([], 'video'), pel.categoryTypeOptions([], 'reading')] },
    ]);
    tabla('D11: ritmo «N por día» (dígitos, 1 a 999) con días; badge (P11)', [
        { caso: 'validateMovieRhythm: "" / "0" / "-3" / "abc" / "1000" / "2" sin días / "2" / "007"', esperado: [{ error: 'ritmo' }, { error: 'ritmo' }, { error: 'ritmo' }, { error: 'ritmo' }, { error: 'ritmo' }, { error: 'dias' }, { frequency: 2 }, { frequency: 7 }],
            obtenido: [['', TODOS], ['0', TODOS], ['-3', TODOS], ['abc', TODOS], ['1000', TODOS], ['2', NINGUNO], ['2', TODOS], ['007', TODOS]].map(([f, d]) => pel.validateMovieRhythm({ frequency: f, selectedDays: d })) },
        { caso: 'textoDeRitmoPeliculas: "-3" / "12a" / "1234" / null', esperado: ['3', '12', '123', ''], obtenido: ['-3', '12a', '1234', null].map(pel.textoDeRitmoPeliculas) },
        { caso: 'movieRhythmBadge: 2 / 0 / null', esperado: ['2 pelíc./día', 'Sin ritmo', 'Sin ritmo'], obtenido: [2, 0, null].map(pel.movieRhythmBadge) },
    ]);
    const it = (id, title, status, extra = {}) => ({ id, title, status, type: 'movie', created_at: `2026-12-0${id}T00:00:00.000Z`, deleted_at: null, tags: null, year: null, start_year: null, ...extra });
    const items = [
        it(1, 'Ágata', 'Pendiente', { year: 1999, tags: '["Drama"]' }), it(2, 'Brasil', 'Mirando', { year: 1985 }), it(3, 'Casablanca', 'Terminado', { year: 1942, tags: '["Drama"]' }),
        it(4, 'Dune', 'Pendiente'), it(5, 'Ñandú', 'Terminado'), it(6, 'Borrada', 'Pendiente', { deleted_at: '2026-12-02T00:00:00.000Z' }),
        { ...it(7, 'Serie', 'Pendiente'), type: 'series' },
    ];
    const F = (o = {}) => ({ subtype: 'Todos', tags: { keys: [], none: false }, year: null, search: '', ...o });
    const titulos = (r) => Object.fromEntries(Object.entries(r.pages).map(([k, v]) => [k, v.map((x) => x.title)]));
    tabla('D3: pestañas Pendientes / Viendo / Vistas = el estado del título, con los filtros de Pendiente (sin subtipo)', [
        { caso: 'sin filtros, orden Registro desc (por defecto); borradas y otros tipos fuera', esperado: { pages: { Pendientes: ['Dune', 'Ágata'], Viendo: ['Brasil'], Vistas: ['Ñandú', 'Casablanca'] }, counts: { Pendientes: 2, Viendo: 1, Vistas: 2 } },
            obtenido: (() => { const r = pel.moviePages(items, F()); return { pages: titulos(r), counts: r.counts }; })() },
        { caso: 'etiqueta «drama»', esperado: { Pendientes: ['Ágata'], Viendo: [], Vistas: ['Casablanca'] }, obtenido: titulos(pel.moviePages(items, F({ tags: { keys: ['drama'], none: false } }))) },
        { caso: 'año 1985', esperado: { Pendientes: [], Viendo: ['Brasil'], Vistas: [] }, obtenido: titulos(pel.moviePages(items, F({ year: 1985 }))) },
        { caso: 'búsqueda «n» (sin acentos: encuentra «Ñandú»)', esperado: { Pendientes: ['Dune'], Viendo: [], Vistas: ['Ñandú', 'Casablanca'] }, obtenido: titulos(pel.moviePages(items, F({ search: 'n' }))) },
        { caso: 'orden Título asc (localeCompare es)', esperado: { Pendientes: ['Ágata', 'Dune'], Viendo: ['Brasil'], Vistas: ['Casablanca', 'Ñandú'] }, obtenido: titulos(pel.moviePages(items, F(), { field: 'title', dir: 'asc' })) },
        { caso: 'un subtipo en los filtros no cuenta (se fuerza «Todos»)', esperado: { Pendientes: 2, Viendo: 1, Vistas: 2 }, obtenido: pel.moviePages(items, F({ subtype: 'manga' })).counts },
    ]);
    tabla('acción de cada fila y D4 / D9 (fecha de la vista)', [
        { caso: 'movieActions Pendiente / Mirando / Terminado / null (D6 completa: «Vista» también en Pendientes)', esperado: [['empezar', 'vista'], ['vista'], ['desmarcar'], []], obtenido: [items[0], items[1], items[2], null].map(pel.movieActions) },
        { caso: 'seenLabel con fecha / sin fila (D4) / 0', esperado: ['F:1700000000000', 'Vista antes de la categoría', 'Vista antes de la categoría'], obtenido: [{ seen_at: 1700000000000 }, { seen_at: null }, { seen_at: 0 }].map((x) => pel.seenLabel(x, (ms) => `F:${ms}`)) },
    ]);
    const m = (status, alive, linked = null) => ({ type: 'movie', status, movies_category_alive: alive, linked_series_id: linked });
    tabla('D8: con una categoría de Películas viva, el estado de una película no se cambia a mano (sin ella, rota como siempre)', [
        { caso: 'isMovieStatusLocked: viva / sin categoría / una serie', esperado: [true, false, false], obtenido: [motorVinculo.isMovieStatusLocked(m('Pendiente', 1)), motorVinculo.isMovieStatusLocked(m('Pendiente', 0)), motorVinculo.isMovieStatusLocked({ type: 'series', movies_category_alive: 1 })] },
        { caso: 'allowedManualStatuses / nextManualStatus con categoría', esperado: [[], null], obtenido: [motorVinculo.allowedManualStatuses(m('Pendiente', 1)), motorVinculo.nextManualStatus(m('Pendiente', 1))] },
        { caso: 'sin categoría: Pendiente → Mirando → Terminado → Pendiente', esperado: ['Mirando', 'Terminado', 'Pendiente'], obtenido: ['Pendiente', 'Mirando', 'Terminado'].map((s) => motorVinculo.nextManualStatus(m(s, 0))) },
    ]);
    const catM = { type: 'movie', frequency: 2, block_size: 5 };
    tabla('reglas por tipo (P8, P11): películas usan la frecuencia como la lectura, sin K', [
        { caso: 'usesFrequency / usesBlockSize: video, lectura, películas', esperado: [[false, true, true], [false, true, false]], obtenido: [['video', 'reading', 'movie'].map(ritmo.usesFrequency), ['video', 'reading', 'movie'].map(ritmo.usesBlockSize)] },
        { caso: 'effectiveFrequency (período NULL → la de la categoría) / effectiveBlockSize / getBlockSizeForDate', esperado: [2, 3, null, 1], obtenido: [ritmo.effectiveFrequency({ frequency: null }, catM), ritmo.effectiveFrequency({ frequency: 3 }, catM), ritmo.effectiveBlockSize({ block_size: 4 }, catM), utils.getBlockSizeForDate(fechaDe(0), { ...catM, quotas_history: [{ start_date: dia(-1), end_date: null, block_size: 4 }] })] },
        { caso: 'sameRhythm en películas: la frecuencia cuenta, la K no', esperado: [false, true], obtenido: [ritmo.sameRhythm({ quotas: ritmo.normalizeQuotas(TODOS), frequency: 2 }, { quotas: ritmo.normalizeQuotas(TODOS), frequency: 3 }, 'movie'), ritmo.sameRhythm({ quotas: ritmo.normalizeQuotas(TODOS), frequency: 2, blockSize: 3 }, { quotas: ritmo.normalizeQuotas(TODOS), frequency: 2, blockSize: 1 }, 'movie')] },
        { caso: 'calculateBacklog: 2 por día, 3 días (hoy incluido), 1 vista → 5 «Películas»', esperado: { items: 5, unit: 'Películas' }, obtenido: (({ backlogItems, unit }) => ({ items: backlogItems, unit }))(utils.calculateBacklog({ type: 'movie', start_date: dia(-2), days_of_week: JSON.stringify(TODOS), frequency: 2, pauses: [], quotas_history: [] }, 1)) },
    ]);
}

// =============================================================================================
const vieja = await cargarAppVieja(REF, WORK);
const CFG_VIEJA = { ...vieja.config.DEFAULT_SYNC_CONFIG, enabled: true };

seccion(`2. Video y lectura idénticos a ${REF} (ritmo y backlogUtils, semilla)`);
{
    const ritmoRef = await import(pathToFileURL(`${WORK}/app-${REF}/src/entertainment/rhythm.ts`).href);
    const utilsRef = await import(pathToFileURL(`${WORK}/app-${REF}/src/services/backlogUtils.js`).href);
    const rng = ((a) => () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; })(77071);
    const ent = (a, b) => a + Math.floor(rng() * (b - a + 1));
    const frec = () => (rng() < 0.5 ? ent(1, 4) : -ent(1, 5));
    const cuotas = (type) => Object.fromEntries(ritmo.DAYS.map((d) => [d, type === 'video' ? ent(0, 3) : ent(0, 1)]));
    const genCat = (type) => {
        const start = dia(-ent(0, 30));
        const periods = [];
        let s = start;
        const n = ent(0, 3);
        for (let i = 0; i < n; i++) {
            const e = i === n - 1 ? null : ritmo.addDays(s, ent(0, 10));
            periods.push({ start_date: s, end_date: e, quotas: JSON.stringify(cuotas(type)), frequency: type === 'reading' && rng() < 0.7 ? frec() : null, block_size: type === 'reading' && rng() < 0.5 ? ent(1, 4) : null });
            if (e) s = ritmo.addDays(e, 1);
        }
        return {
            type, start_date: start, days_of_week: JSON.stringify(cuotas(type)), frequency: type === 'reading' ? frec() : 0, block_size: type === 'reading' && rng() < 0.5 ? ent(1, 5) : null,
            pauses: rng() < 0.3 ? [{ pause_start: dia(-ent(1, 10)), pause_end: rng() < 0.5 ? null : dia(-ent(0, 1)) }] : [], quotas_history: periods,
        };
    };
    const intento = (fn) => { try { return fn(); } catch (e) { return `error:${e.message}`; } };
    const dif = { video: [], reading: [] };
    let comp = 0;
    const N = 400;
    for (let i = 0; i < N; i++) {
        for (const type of ['video', 'reading']) {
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
            const r1 = { quotas: ritmo.normalizeQuotas(cuotas(type)), frequency: frec(), blockSize: ent(1, 3) };
            const r2 = rng() < 0.5 ? clonar(r1) : { quotas: ritmo.normalizeQuotas(cuotas(type)), frequency: frec(), blockSize: ent(1, 3) };
            cmp('sameRhythm', ritmoRef.sameRhythm(r1, r2, type), ritmo.sameRhythm(r1, r2, type));
            const args = () => ({ periods: clonar(cat.quotas_history), category: clonar(cat), next: { quotas: cuotas(type), frequency: frec(), blockSize: ent(1, 3) }, today: dia(0) });
            const a = args();
            cmp('planRhythmChange', intento(() => ritmoRef.planRhythmChange(clonar(a))), intento(() => ritmo.planRhythmChange(clonar(a))));
        }
    }
    check(`video: calculateBacklog, cuotas, frecuencia, K, sameRhythm y planRhythmChange idénticos a ${REF} en ${N} categorías con semilla`, dif.video.length === 0, dif.video.slice(0, 5).join(', '));
    check(`lectura: lo mismo, idéntico a ${REF} en ${N} categorías con semilla (${comp} comparaciones en total)`, dif.reading.length === 0, dif.reading.slice(0, 5).join(', '));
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
    const catPel = async ({ frequency = 1, startDate = dia(-5), name = null } = {}) => {
        const res = ok(await quiet(() => db.addEntertainmentCategory(uid, { name: name || `Películas ${++nBD}`, type: 'movie', startDate, daysOfWeek: TODOS, frequency, seriesCount: null, description: null })), 'catPel');
        await pausa(3);
        return categoriaPorId(res.id);
    };
    const peli = async (title, { year = null, tags = [] } = {}) => {
        ok(await quiet(() => db.addBacklogItem(uid, { type: 'movie', title, year, tags })), 'peli');
        await pausa(3);
        return (await uno("SELECT id FROM backlog WHERE title = ? AND type = 'movie' AND deleted_at IS NULL", [title])).id;
    };
    const estado = async (id) => ({
        titulo: (await uno('SELECT status FROM backlog WHERE id = ?', [id])).status,
        series: (await todas('SELECT status FROM series WHERE backlog_id = ? AND deleted_at IS NULL ORDER BY created_at', [id])).map((s) => s.status),
        vistas: (await uno('SELECT COUNT(*) n FROM watch_history wh JOIN series s ON s.id = wh.series_id WHERE s.backlog_id = ? AND wh.deleted_at IS NULL', [id])).n,
    });
    const fila = async (cat, id) => (ok(await db.getMoviesForCategory(uid, cat.id), 'getMoviesForCategory')).data.find((r) => r.id === id);
    const marcaOutbox = async () => (await uno('SELECT COALESCE(MAX(id), 0) m FROM outbox')).m;
    // Filas distintas encoladas desde la marca (tabla ordenada) y si alguna se encoló dos veces.
    const outboxDesde = async (m) => {
        const r = await todas('SELECT table_name t, COUNT(*) n FROM outbox WHERE id > ? GROUP BY table_name, row_id ORDER BY table_name', [m]);
        return { filas: r.length, tablas: r.map((x) => x.t), repetidas: r.some((x) => x.n > 1) };
    };
    return { dev, db, uid, usar, ok, uno, todas, categoriaPorId, catPel, peli, estado, fila, marcaOutbox, outboxDesde };
}

// La pantalla de Películas con sus funciones reales (las acciones van por la fachada).
function pantalla(E, cat, eleccion = []) {
    const H = hojas(eleccion);
    const refs = { actuando: { current: false }, deshaciendo: { current: false }, avisoRef: { current: null } };
    let cargas = 0;
    const base = { db: E.db, category: cat, user: { id: E.uid }, ...H, ...refs, loadItems: async () => { cargas++; } };
    const conGuarda = instanciar(extraer(PEL, 'conGuarda'), base);
    const deshacerVista = instanciar(extraer(PEL, 'deshacerVista'), base);
    const f = (n) => instanciar(extraer(PEL, n), { ...base, conGuarda, deshacerVista });
    const accion = (fn) => async (item) => { await quiet(() => fn(item)); await pausa(3); };
    return {
        H, refs, cargas: () => cargas,
        empezar: accion(f('handleEmpezar')), vista: accion(f('handleVista')), desmarcar: accion(f('handleDesmarcar')),
        handleVista: f('handleVista'),
        // El «Deshacer» del último aviso (lo que hace el botón del toast).
        deshacer: async () => { const a = H.avisos.at(-1); await quiet(() => a.accion.onPress()); await pausa(3); },
    };
}

// =============================================================================================
seccion('3. Formulario de categoría real (openModal / handleSave), «N por día» desde mañana y D4');
{
    const abrir = (item) => {
        const capt = {};
        const setters = ['setIsEditing', 'setStartDateLocked', 'setEditingId', 'setName', 'setType', 'setStartDate', 'setSelectedDays', 'setFrequency', 'setSeriesCount', 'setDescription', 'setBlockSize', 'setModalVisible'];
        const deps = Object.fromEntries(setters.map((n) => [n, (v) => { capt[n] = v; }]));
        instanciar(extraer(CATEGORIAS, 'openModal'), { ...deps, console })(item);
        return { tipo: capt.setType, frecuencia: capt.setFrequency, limite: capt.setSeriesCount };
    };
    tabla('openModal real: una categoría de Películas abre con su tipo y su N', [
        { caso: 'editar Películas con 2 por día y límite NULL', esperado: { tipo: 'movie', frecuencia: '2', limite: '' }, obtenido: abrir({ id: 'p', name: 'Películas', type: 'movie', frequency: 2, series_count: null, block_size: null, totalWatched: 0 }) },
    ]);
    const E = await entorno();
    const guardar = async ({ name = 'Películas', type = 'movie', frequency = '2', selectedDays = TODOS, seriesCount = '', startDate = dia(-5), editar = null }) => {
        const H = hojas();
        let id = editar;
        const db = Object.create(E.db);
        db.addEntertainmentCategory = async (u, data) => { const res = await E.db.addEntertainmentCategory(u, data); id = res.id || id; return res; };
        const fn = instanciar(extraer(CATEGORIAS, 'handleSave'), { name, type, startDate, selectedDays, frequency, seriesCount, blockSize: '1', description: '', isEditing: !!editar, editingId: editar, db, user: { id: E.uid }, ...H, setModalVisible: noop, fetchCategories: noop });
        await quiet(() => fn());
        await pausa(3);
        const error = H.registro.find((x) => x.titulo === 'Error');
        return { id, error: error ? error.mensaje : null };
    };
    const cats = async () => (await E.uno('SELECT COUNT(*) n FROM entertainment_categories')).n;
    const errores = [];
    for (const [caso, datos, texto] of [
        ['sin nombre (y sin ritmo) → nombre primero', { name: '', frequency: '' }, 'Por favor ingresa un nombre para la categoría.'],
        ['sin ritmo y sin días → ritmo primero', { frequency: '', selectedDays: NINGUNO }, T.errorRitmo],
        ['ritmo 0', { frequency: '0' }, T.errorRitmo],
        ['ritmo «-3» (el modo de lectura no existe aquí)', { frequency: '-3' }, T.errorRitmo],
        ['sin días', { selectedDays: NINGUNO }, T.errorDias],
    ]) {
        const antes = { c: await cats(), o: await E.marcaOutbox() };
        const r = await guardar({ ...datos });
        errores.push({ caso, esperado: { error: texto, nada: true }, obtenido: { error: r.error, nada: (await cats()) === antes.c && (await E.marcaOutbox()) === antes.o } });
    }
    tabla('handleSave real: errores en orden nombre → ritmo → días (sin límite ni K), sin escribir nada', errores);
    const alta = await guardar({ frequency: '2', startDate: dia(-2) });
    const filaCat = async (id) => E.uno('SELECT type, frequency, series_count, block_size FROM entertainment_categories WHERE id = ?', [id]);
    const rel = (d) => (d === null ? null : d === dia(0) ? 'hoy' : d === dia(1) ? 'mañana' : d === dia(-2) ? 'hoy-2' : d);
    const periodos = async (id) => (await E.todas('SELECT start_date s, end_date e, frequency f, block_size k FROM entertainment_quotas_history WHERE category_id = ? AND deleted_at IS NULL ORDER BY start_date, rowid', [id])).map((p) => [rel(p.s), rel(p.e), p.f, p.k]);
    const segunda = await guardar({ name: 'Otra', frequency: '1' });
    tabla('alta real: Películas con «2 por día», sin límite ni K; una segunda categoría de Películas no se crea (D2)', [
        { caso: 'alta', esperado: { error: null, fila: { type: 'movie', frequency: 2, series_count: null, block_size: null }, periodos: [['hoy-2', null, 2, null]] }, obtenido: { error: alta.error, fila: await filaCat(alta.id), periodos: await periodos(alta.id) } },
        { caso: 'segunda', esperado: { error: 'Ya hay una categoría de Películas' }, obtenido: { error: segunda.error } },
    ]);
    // D4 y la meta: 2 por día desde hace 2 días (3 días con hoy) = 6; una Terminado de antes de la categoría no cuenta.
    const vieja4 = await E.peli('Vista antes');
    await E.dev.svc.db.runAsync("UPDATE backlog SET status = 'Terminado' WHERE id = ?", [vieja4]);
    const meta = async () => {
        const c = await E.categoriaPorId(alta.id);
        const tot = (await E.db.getCategoryWatchedTotal(alta.id)).total;
        const calc = utils.calculateBacklog(c, tot);
        return { vistas: tot, atraso: calc.backlogItems, unidad: calc.unit };
    };
    const m0 = await meta();
    const nueva = await E.peli('Nueva vista');
    const P = pantalla(E, await E.categoriaPorId(alta.id));
    await P.vista(await E.fila(await E.categoriaPorId(alta.id), nueva));
    const m1 = await meta();
    const fVieja = await E.fila(await E.categoriaPorId(alta.id), vieja4);
    // El ritmo cambia hoy de 2 a 3: rige desde mañana (la meta de hoy no cambia).
    const cambio = await guardar({ frequency: '3', startDate: dia(-2), editar: alta.id });
    const cCat = await E.categoriaPorId(alta.id);
    const m2 = await meta();
    tabla('D4 y la meta «N por día» con el cambio desde mañana', [
        { caso: 'D4: la Terminado de antes de la categoría está en Vistas, sin fecha, y no cuenta', esperado: { vistas: 0, atraso: 6, unidad: 'Películas', fila: { status: 'Terminado', seen_at: null, texto: pel.SIN_FECHA } }, obtenido: { ...m0, fila: { status: fVieja.status, seen_at: fVieja.seen_at, texto: pel.seenLabel(fVieja, String) } } },
        { caso: 'una vista con fecha cuenta', esperado: { vistas: 1, atraso: 5, unidad: 'Películas' }, obtenido: m1 },
        { caso: 'ritmo 2 → 3 hoy: hasta hoy 2, desde mañana 3; la meta de hoy no cambia', esperado: { error: null, periodos: [['hoy-2', 'hoy', 2, null], ['mañana', null, 3, null]], hoy: 2, manana: 3, meta: { vistas: 1, atraso: 5, unidad: 'Películas' } },
            obtenido: { error: cambio.error, periodos: await periodos(alta.id), hoy: utils.getFrequencyForDate(fechaDe(0), cCat), manana: utils.getFrequencyForDate(fechaDe(1), cCat), meta: m2 } },
    ]);
    // El tipo no se cambia al editar (P6): ni de Películas a video ni de video a Películas.
    const aVideo = await quiet(() => E.db.updateEntertainmentCategory(alta.id, { name: 'P', type: 'video', startDate: dia(-2), daysOfWeek: TODOS, frequency: 0, seriesCount: 3, description: null }));
    const rv =E.ok(await E.db.addEntertainmentCategory(E.uid, { name: 'V', type: 'video', startDate: dia(-2), daysOfWeek: TODOS, frequency: 0, seriesCount: 3, description: null }), 'video');
    const aPeli = await quiet(() => E.db.updateEntertainmentCategory(rv.id, { name: 'V', type: 'movie', startDate: dia(-2), daysOfWeek: TODOS, frequency: 1, seriesCount: null, description: null }));
    tabla('P6: el tipo Películas no se cambia (repositorio)', [
        { caso: 'Películas → video / video → Películas', esperado: [false, false, 'movie', 'video'], obtenido: [!!aVideo.success, !!aPeli.success, (await filaCat(alta.id)).type, (await filaCat(rv.id)).type] },
    ]);
}

// =============================================================================================
seccion('4. Acciones reales de la pantalla de Películas: outbox, P2 corregida, deshacer vencido y la guarda');
{
    const E = await entorno();
    // P2 corregida: una película puesta en Mirando a mano ANTES de la categoría (sin serie).
    const sinSerie = await E.peli('Mirando sin serie');
    E.ok(await quiet(() => E.db.updateBacklogStatus(sinSerie, 'Mirando')), 'Mirando a mano');
    const cat = await E.catPel();
    const P = pantalla(E, cat, ['Desmarcar']);
    const paso = async (fn, id) => {
        const m = await E.marcaOutbox();
        await fn(await E.fila(cat, id));
        return { ...(await E.estado(id)), outbox: await E.outboxDesde(m) };
    };
    const a = await E.peli('Alien');
    const e1 = await paso(P.empezar, a);
    const e2 = await paso(P.vista, a);
    const avisoVista = P.H.avisos.at(-1);
    let m = await E.marcaOutbox();
    await P.deshacer();
    const e3 = { ...(await E.estado(a)), outbox: await E.outboxDesde(m) };
    const e4 = await paso(P.vista, a);
    const e5 = await paso(P.desmarcar, a);
    const conf = P.H.registro.filter((x) => x.botones).at(-1);
    tabla('Alien: Empezar → Vista → Deshacer → Vista → Desmarcar (cada acción en UNA transacción; filas = entradas de outbox)', [
        { caso: 'Empezar: serie y temporada nuevas en Mirando, título en Mirando', esperado: { titulo: 'Mirando', series: ['Mirando'], vistas: 0, outbox: { filas: 3, tablas: ['backlog', 'seasons', 'series'], repetidas: false } }, obtenido: e1 },
        { caso: 'Vista desde Viendo: la fila de historial, serie y título en Terminado', esperado: { titulo: 'Terminado', series: ['Terminado'], vistas: 1, outbox: { filas: 3, tablas: ['backlog', 'series', 'watch_history'], repetidas: false } }, obtenido: e2 },
        { caso: 'el aviso: «Vista: Alien», con «Deshacer», 6 s', esperado: { titulo: 'Vista: Alien', accion: 'Deshacer', duracion: 6000 }, obtenido: { titulo: avisoVista.titulo, accion: avisoVista.accion.texto, duracion: avisoVista.duracion } },
        { caso: 'Deshacer: vuelve a Mirando (serie viva), la fila borrada', esperado: { titulo: 'Mirando', series: ['Mirando'], vistas: 0, outbox: { filas: 3, tablas: ['backlog', 'series', 'watch_history'], repetidas: false } }, obtenido: e3 },
        { caso: 'Vista otra vez', esperado: { titulo: 'Terminado', series: ['Terminado'], vistas: 1, outbox: { filas: 3, tablas: ['backlog', 'series', 'watch_history'], repetidas: false } }, obtenido: e4 },
        { caso: 'Desmarcar (con confirmación): a Pendiente, serie / temporada / historial borrados', esperado: { titulo: 'Pendiente', series: [], vistas: 0, outbox: { filas: 4, tablas: ['backlog', 'seasons', 'series', 'watch_history'], repetidas: false } }, obtenido: e5 },
        { caso: 'el texto de la confirmación', esperado: { titulo: 'Desmarcar', mensaje: T.desmarcar('Alien'), botones: ['Cancelar', 'Desmarcar'] }, obtenido: { titulo: conf.titulo, mensaje: conf.mensaje, botones: conf.botones } },
    ]);
    const b = await E.peli('Blade Runner');
    const d1 = await paso(P.vista, b);
    m = await E.marcaOutbox();
    await P.deshacer();
    const d2 = { ...(await E.estado(b)), outbox: await E.outboxDesde(m) };
    const p1 = await paso(P.vista, sinSerie);
    m = await E.marcaOutbox();
    await P.deshacer();
    const p2 = { ...(await E.estado(sinSerie)), outbox: await E.outboxDesde(m) };
    tabla('Vista directa desde Pendientes y P2 corregida (ajuste 1)', [
        { caso: 'directa: crea la serie y la marca', esperado: { titulo: 'Terminado', series: ['Terminado'], vistas: 1, outbox: { filas: 4, tablas: ['backlog', 'seasons', 'series', 'watch_history'], repetidas: false } }, obtenido: d1 },
        { caso: 'su Deshacer: vuelve a Pendiente sin serie', esperado: { titulo: 'Pendiente', series: [], vistas: 0, outbox: { filas: 4, tablas: ['backlog', 'seasons', 'series', 'watch_history'], repetidas: false } }, obtenido: d2 },
        { caso: 'P2: Mirando SIN serie → Vista crea la serie en Mirando y la marca en la misma transacción', esperado: { titulo: 'Terminado', series: ['Terminado'], vistas: 1, outbox: { filas: 4, tablas: ['backlog', 'seasons', 'series', 'watch_history'], repetidas: false } }, obtenido: p1 },
        { caso: 'P2: su Deshacer → Mirando CON la serie viva (nunca Pendiente)', esperado: { titulo: 'Mirando', series: ['Mirando'], vistas: 0, outbox: { filas: 3, tablas: ['backlog', 'series', 'watch_history'], repetidas: false } }, obtenido: p2 },
    ]);
    // Deshacer vencido: después de la vista, otra acción la cambió (Desmarcar) → no se escribe nada.
    const c = await E.peli('Casablanca');
    await P.vista(await E.fila(cat, c));
    const fichaC = P.H.avisos.at(-1);
    await P.desmarcar(await E.fila(cat, c));
    m = await E.marcaOutbox();
    const antes = await E.estado(c);
    const nReg = P.H.registro.length;
    await quiet(() => fichaC.accion.onPress());
    await pausa(3);
    const despues = await E.estado(c);
    const outboxVencido = await E.outboxDesde(m);
    const aviso = P.H.registro.slice(nReg).find((x) => x.titulo === T.noDeshacerTitulo);
    // La guarda: dos «Vista» en el mismo frame → una sola fila de historial.
    const d = await E.peli('Dune');
    const fd = await E.fila(cat, d);
    await quiet(() => Promise.all([P.handleVista(fd), P.handleVista(fd)]));
    await pausa(3);
    // Una película que cambió en otra pantalla (ya vista) → «No disponible», nada escrito.
    const mx = await E.marcaOutbox();
    const nReg2 = P.H.registro.length;
    await P.empezar(fd);
    const noDisp = P.H.registro.slice(nReg2).find((x) => x.titulo === 'No disponible');
    tabla('deshacer vencido, la guarda y una película que ya cambió', [
        { caso: 'Deshacer después de Desmarcar: «No se pudo deshacer», sin escribir', esperado: { estado: antes, outbox: { filas: 0, tablas: [], repetidas: false }, aviso: T.noDeshacer }, obtenido: { estado: despues, outbox: outboxVencido, aviso: aviso && aviso.mensaje } },
        { caso: 'dos «Vista» a la vez → una fila de historial', esperado: { titulo: 'Terminado', series: ['Terminado'], vistas: 1 }, obtenido: await E.estado(d) },
        { caso: '«Empezar» sobre una ya vista (datos viejos) → «No disponible», sin escribir', esperado: { aviso: T.noDisponible, outbox: 0 }, obtenido: { aviso: noDisp && noDisp.mensaje, outbox: (await E.outboxDesde(mx)).filas } },
    ]);
    // «Nueva película» real: un título de Pendiente en la sección Películas, en Pendientes.
    const H = hojas();
    let tab = null, visible = true;
    const FORM_VACIO = { title: '', year: '', tags: [] };
    const nuevaFn = instanciar(extraer(PEL, 'handleGuardarNueva'), { db: E.db, user: { id: E.uid }, ...H, FORM_VACIO, formData: { title: 'Eternals', year: '2021', tags: ['Acción'] }, setModalVisible: (v) => { visible = v; }, setFormData: noop, setActiveTab: (t) => { tab = t; }, loadItems: async () => {} });
    await quiet(() => nuevaFn());
    const vacia = instanciar(extraer(PEL, 'handleGuardarNueva'), { db: E.db, user: { id: E.uid }, ...H, FORM_VACIO, formData: { title: '  ', year: '', tags: [] }, setModalVisible: noop, setFormData: noop, setActiveTab: noop, loadItems: async () => {} });
    await quiet(() => vacia());
    const et = await E.uno("SELECT type, status, year, tags FROM backlog WHERE title = 'Eternals'");
    tabla('«Nueva película» real', [
        { caso: 'guardada: tipo movie, Pendiente, año y etiqueta; la hoja se cierra en Pendientes', esperado: { fila: { type: 'movie', status: 'Pendiente', year: 2021, tags: '["Acción"]' }, tab: 'Pendientes', visible: false }, obtenido: { fila: et, tab, visible } },
        { caso: 'sin título → «El título es obligatorio»', esperado: 'El título es obligatorio', obtenido: (H.registro.find((x) => x.titulo === 'Error') || {}).mensaje },
    ]);
}

// =============================================================================================
seccion('5. D8 en Pendiente, borrar desde Pendiente, D4 título ↔ nombre y P5 al borrar la categoría');
{
    const E = await entorno();
    const r = await E.peli('Rotar');
    const pend = async (id) => E.uno(`SELECT b.*, (SELECT COUNT(*) FROM entertainment_categories mc WHERE mc.user_id = b.user_id AND mc.type = 'movie' AND mc.deleted_at IS NULL) AS movies_category_alive FROM backlog b WHERE b.id = ?`, [id]);
    const tocar = async (id) => {
        const H = hojas();
        const fn = instanciar(extraer(BACKLOG, 'handleUpdateStatus'), { db: E.db, ...H, loadItems: noop });
        const m = await E.marcaOutbox();
        const item = { ...(await pend(id)), linked_series_id: null };
        await quiet(() => fn(item));
        await pausa(3);
        return { estado: (await E.uno('SELECT status FROM backlog WHERE id = ?', [id])).status, hoja: H.registro[0] ? [H.registro[0].titulo, H.registro[0].mensaje] : null, outbox: (await E.outboxDesde(m)).filas };
    };
    const sinCat = await tocar(r);
    const cat = await E.catPel();
    const conCat = await tocar(r);
    const repo = await quiet(() => E.db.updateBacklogStatus(r, 'Terminado'));
    tabla('D8: el estado de una película en Pendiente', [
        { caso: 'sin categoría de Películas: rota (Pendiente → Mirando)', esperado: { estado: 'Mirando', hoja: null, outbox: 1 }, obtenido: sinCat },
        { caso: 'con la categoría: no cambia y avisa', esperado: { estado: 'Mirando', hoja: ['Vinculado', T.estadoBloqueado], outbox: 0 }, obtenido: conCat },
        { caso: 'el repositorio también lo rechaza', esperado: { ok: false, error: 'El estado de una película lo cambia la categoría Películas' }, obtenido: { ok: !!repo.success, error: repo.error } },
    ]);
    // Borrar desde Pendiente una película empezada: título y serie (con temporada) en los dos lados.
    const P = pantalla(E, cat);
    const bo = await E.peli('Borrar');
    await P.empezar(await E.fila(cat, bo));
    E.ok(await quiet(() => E.db.deleteBacklogItem(bo)), 'borrar');
    const vivasBo = (await E.uno('SELECT COUNT(*) n FROM series WHERE backlog_id = ? AND deleted_at IS NULL', [bo])).n;
    const tBo = (await E.uno('SELECT deleted_at FROM backlog WHERE id = ?', [bo])).deleted_at !== null;
    // D4: renombrar el título renombra la serie.
    const re = await E.peli('Nombre viejo');
    await P.empezar(await E.fila(cat, re));
    E.ok(await quiet(() => E.db.updateBacklogItem(re, { title: 'Nombre nuevo', year: null })), 'renombrar');
    const nomSerie = (await E.uno('SELECT name FROM series WHERE backlog_id = ? AND deleted_at IS NULL', [re])).name;
    tabla('borrar desde Pendiente y D4', [
        { caso: 'borrar una empezada: título borrado y sin serie viva', esperado: { titulo: true, series: 0 }, obtenido: { titulo: tBo, series: vivasBo } },
        { caso: 'renombrar el título renombra su serie', esperado: 'Nombre nuevo', obtenido: nomSerie },
    ]);
    // P5: borrar la categoría (texto real de la pantalla de categorías y efecto).
    const mi = await E.peli('Mirando P5');
    const te = await E.peli('Terminado P5');
    const pe = await E.peli('Pendiente P5');
    await P.empezar(await E.fila(cat, mi));
    await P.vista(await E.fila(cat, te));
    const H = hojas('Eliminar');
    const del = instanciar(extraer(CATEGORIAS, 'handleDelete'), { db: E.db, ...H, fetchCategories: noop });
    await quiet(() => del(cat.id, 'movie'));
    await pausa(20);
    const st = async (id) => E.estado(id);
    tabla('P5: borrar la categoría de Películas', [
        { caso: 'el texto de la confirmación', esperado: `¿Estás seguro de que quieres eliminar esta categoría? ${T.borrarCategoria}`, obtenido: H.registro[0] && H.registro[0].mensaje },
        { caso: 'Mirando → Pendiente; Terminado se queda; Pendiente igual; ninguna serie ni vista viva', esperado: [{ titulo: 'Pendiente', series: [], vistas: 0 }, { titulo: 'Terminado', series: [], vistas: 0 }, { titulo: 'Pendiente', series: [], vistas: 0 }, { titulo: 'Pendiente', series: [], vistas: 0 }],
            obtenido: [await st(mi), await st(te), await st(pe), await st(re)] },
        { caso: 'sin categoría, la película vuelve a rotar a mano (D8)', esperado: { estado: 'Mirando', hoja: null, outbox: 1 }, obtenido: await tocar(pe) },
    ]);
}

// =============================================================================================
seccion(`6. Migración 11 (ajustes del usuario 1–4 y 6): v10 de ${REF}, fallos a–f, runner, controles negativos y fixtures`);
const huella = (path) => {
    const d = new DatabaseSync(path, { readOnly: true });
    try {
        const master = d.prepare("SELECT type, name, tbl_name, sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' OR type = 'index' ORDER BY type, name").all().map((r) => ({ ...r }));
        const tablas = {};
        for (const { name } of d.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all()) {
            const filas = d.prepare(`SELECT rowid AS __rowid, * FROM "${name}" ORDER BY rowid`).all();
            tablas[name] = createHash('sha256').update(JSON.stringify(filas)).digest('hex').slice(0, 16);
        }
        return { uv: d.prepare('PRAGMA user_version').get().user_version, integridad: d.prepare('PRAGMA integrity_check').get().integrity_check, fkCheck: d.prepare('PRAGMA foreign_key_check').all().length, master, tablas };
    } finally { d.close(); }
};
// 7.7b2 (cambio declarado): el runner sigue hasta la 12, que agrega rhythm_period TEXT a
// entertainment_categories y entertainment_quotas_history. Para comparar lo de la 11 se quita SOLO esa
// columna (de las filas y del CREATE TABLE); aparte se comprueba que vale NULL en todas las filas.
const COL12 = /,\s*rhythm_period TEXT(?=\s*\)\s*$)/;
const huellaSin12 = (path) => {
    const d = new DatabaseSync(path, { readOnly: true });
    try {
        // 7.8a (A5, cambio declarado): se excluyen además SOLO las 4 columnas de la migración 13 en backlog,
        // y se exige aparte que valgan NULL (nulos12 incluye esa comprobación).
        const EXT13 = ['external_source', 'external_id', 'cover_url', 'release_status'];
        const sinExt13 = (sql) => EXT13.reduce((s, c) => s.replace(new RegExp(`,\\s*${c} TEXT`, 'g'), ''), sql);
        const master = d.prepare("SELECT type, name, tbl_name, sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' OR type = 'index' ORDER BY type, name").all().map((r) => ({ ...r, sql: r.sql && sinExt13(r.sql.replace(COL12, '')) }));
        const tablas = {};
        let nulos12 = true;
        let con12 = 0;
        for (const { name } of d.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all()) {
            const filas = d.prepare(`SELECT rowid AS __rowid, * FROM "${name}" ORDER BY rowid`).all().map((f0) => {
                let f = f0;
                if (name === 'backlog' && EXT13.some((c) => c in f)) {
                    if (EXT13.some((c) => f[c] !== null)) nulos12 = false;
                    f = { ...f };
                    for (const c of EXT13) delete f[c];
                }
                if (!('rhythm_period' in f)) return f;
                con12++;
                if (f.rhythm_period !== null) nulos12 = false;
                const { rhythm_period, ...resto } = f;
                return resto;
            });
            tablas[name] = createHash('sha256').update(JSON.stringify(filas)).digest('hex').slice(0, 16);
        }
        return { master, tablas, nulos12, con12 };
    } finally { d.close(); }
};
const copia = (de, nombre) => { const p = `${WORK}/mig/${nombre}/app_registro_v3.db`; mkdirSync(dirname(p), { recursive: true }); copyFileSync(de, p); return p; };
// El runner real sobre el shim (la conexión de la app: PRAGMA foreign_keys = ON como db.js), con espía.
async function correr(path, { paso = null, mentirFk = false } = {}) {
    __setDatabasePath(path);
    const sh = await openDatabaseAsync('app_registro_v3.db');
    await sh.execAsync('PRAGMA foreign_keys = ON');
    const ev = [];
    let mentir = mentirFk;
    const espia = new Proxy(sh, {
        get(t, p) {
            if (p === 'execAsync') return async (sql) => { if (/^\s*(PRAGMA foreign_keys\s*=|BEGIN|COMMIT|ROLLBACK|PRAGMA user_version\s*=)/i.test(sql)) ev.push(sql.trim()); return t.execAsync(sql); };
            if (p === 'getAllAsync') return async (sql, ...a) => { if (/^\s*PRAGMA foreign_key_check\s*$/i.test(sql)) ev.push('foreign_key_check'); return t.getAllAsync(sql, ...a); };
            if (p === 'withExclusiveTransactionAsync') return async (task) => { ev.push('withExclusiveTransactionAsync'); return t.withExclusiveTransactionAsync(task); };
            if (p === 'getFirstAsync') return async (sql, ...a) => {
                const r = await t.getFirstAsync(sql, ...a);
                if (/^\s*PRAGMA foreign_keys\s*$/i.test(sql)) { const v = mentir ? 1 : r.foreign_keys; mentir = false; ev.push(`lee foreign_keys = ${v}`); return { foreign_keys: v }; }
                return r;
            };
            const v = t[p];
            return typeof v === 'function' ? v.bind(t) : v;
        },
    });
    DEV_FLAGS.DEV_FAIL_MIGRATION11_STEP = paso;
    let error = null;
    try { await quiet(() => runMigrations(espia, { createPhysicalCopy: async (l) => { ev.push(`copia ${l}`); } })); } catch (e) { error = e.message; }
    DEV_FLAGS.DEV_FAIL_MIGRATION11_STEP = null;
    const fk = (await sh.getFirstAsync('PRAGMA foreign_keys')).foreign_keys;
    await sh.closeAsync();
    return { error, fk, ev };
}
let V10 = null;
{
    check(`app 1.4.14 cargada de ${REF} (${vieja.archivos} archivos de src/)`, vieja.archivos > 50 && vieja.migrations.LATEST_VERSION === 10);
    // BD v10 con datos de ca99b1c: video y lectura con series, temporadas, historial, pausas y períodos,
    // una categoría borrada con sus hijas (lápidas) y una serie borrada en una categoría viva.
    const O = await vieja.dispositivo(UID, __setDatabasePath);
    O.usar();
    const ok = (res, que) => { if (!res || !res.success) throw new Error(`${que}: ${res && res.error}`); return res; };
    const s = O.svc;
    const cv = ok(await quiet(() => s.addEntertainmentCategory(UID, { name: 'Video v10', type: 'video', startDate: '2026-11-01', daysOfWeek: TODOS, frequency: 0, seriesCount: 3, description: null })), 'cv');
    const cl = ok(await quiet(() => s.addEntertainmentCategory(UID, { name: 'Lectura v10', type: 'reading', startDate: '2026-11-01', daysOfWeek: TODOS, frequency: 2, seriesCount: 3, description: null, blockSize: 2 })), 'cl');
    const cb = ok(await quiet(() => s.addEntertainmentCategory(UID, { name: 'Borrada v10', type: 'video', startDate: '2026-11-01', daysOfWeek: TODOS, frequency: 0, seriesCount: 3, description: null })), 'cb');
    for (const [c, n, tipo] of [[cv.id, 'Serie A', 'video'], [cv.id, 'Serie B', 'video'], [cl.id, 'Obra A', 'reading'], [cb.id, 'Serie C', 'video']]) {
        ok(await quiet(() => s.addSeriesWithSeasons({ category_id: c, name: n, description: '', status: 'Nueva', current_season: 1, current_episode: 1, total_seasons: 1 }, [{ season_number: 1, episode_count: 5, has_episode_zero: 0 }], null)), n);
        const sid = (await s.db.getFirstAsync('SELECT id FROM series WHERE name = ?', [n])).id;
        ok(await quiet(() => s.markEpisodesWatched(sid, tipo, [{ season: 1, episode: 1 }, { season: 1, episode: 2 }], { season: 1, episode: 3, status: 'Mirando' }, Date.UTC(2026, 10, 20))), `marcar ${n}`);
    }
    ok(await quiet(() => s.pauseCategory(cv.id, '2026-11-10')), 'pausa');
    ok(await quiet(() => s.resumeCategory(cv.id, '2026-11-12')), 'reanudar');
    ok(await quiet(() => s.pauseCategory(cb.id, '2026-11-10')), 'pausa b');
    const serieB = (await s.db.getFirstAsync("SELECT id FROM series WHERE name = 'Serie B'")).id;
    ok(await quiet(() => s.deleteSeries(serieB)), 'borrar serie');
    ok(await quiet(() => s.deleteEntertainmentCategory(cb.id)), 'borrar categoría');
    const uv = (await s.db.getFirstAsync('PRAGMA user_version')).user_version;
    const hijas = await s.db.getFirstAsync(`SELECT
        (SELECT COUNT(*) FROM entertainment_categories WHERE deleted_at IS NOT NULL) cats_borradas,
        (SELECT COUNT(*) FROM series s JOIN entertainment_categories c ON c.id = s.category_id WHERE c.deleted_at IS NOT NULL) series_de_borrada,
        (SELECT COUNT(*) FROM entertainment_pauses) pausas, (SELECT COUNT(*) FROM entertainment_quotas_history) periodos, (SELECT COUNT(*) FROM series WHERE deleted_at IS NOT NULL) series_borradas`);
    await s.db.closeAsync();
    V10 = O.path;
    check('BD v10 de la 1.4.14 con lápidas e hijas en las tablas que dependen (pausas, períodos, series)', uv === 10 && hijas.cats_borradas === 1 && hijas.series_de_borrada === 1 && hijas.pausas === 2 && hijas.periodos === 3 && hijas.series_borradas === 2, JSON.stringify({ uv, ...hijas }));

    // 1. Éxito con el runner real: orden (copia → FK OFF → lee 0 → BEGIN → user_version → COMMIT → FK ON → lee 1), datos idénticos.
    const h10 = huella(V10);
    const pOk = copia(V10, 'ok');
    const rOk = await correr(pOk);
    const h11 = huella(pOk);
    const h11s = huellaSin12(pOk);
    const norm = (sql) => sql.replace(/^(\s*)CREATE TABLE\s+"entertainment_categories"/, '$1CREATE TABLE entertainment_categories').replace(NEW_CHECK, OLD_CHECK);
    const masterIgual = igual(h10.master.map((r) => ({ ...r, sql: r.sql && norm(r.sql) })), h11s.master.map((r) => ({ ...r, sql: r.sql && norm(r.sql) })));
    const tablasIgual = Object.keys(h10.tablas).every((t) => t === '_migration_log' || h10.tablas[t] === h11s.tablas[t]) && igual(Object.keys(h10.tablas), Object.keys(h11s.tablas)) && h11s.nulos12 && h11s.con12 > 0;
    const sqlCat = (h) => h.master.find((r) => r.type === 'table' && r.name === 'entertainment_categories').sql;
    tabla('migración 11 con el runner real (ajuste 6)', [
        { caso: 'eventos en orden (foreign_key_check: antes, en f y en la verificación; y otra vez tras el COMMIT con las FK encendidas)', esperado: ['copia pre-migracion-v11', 'PRAGMA foreign_keys = OFF', 'lee foreign_keys = 0', 'BEGIN EXCLUSIVE', 'lee foreign_keys = 0', 'foreign_key_check', 'foreign_key_check', 'foreign_key_check', 'PRAGMA user_version = 11', 'COMMIT', 'PRAGMA foreign_keys = ON', 'lee foreign_keys = 1', 'foreign_key_check',
            // 7.7b2 (cambio declarado): después corre la 12 por el camino normal (copia + withExclusiveTransactionAsync).
            'copia pre-migracion-v12', 'withExclusiveTransactionAsync',
            // 7.8a (cambio declarado): y la 13, igual.
            'copia pre-migracion-v13', 'withExclusiveTransactionAsync'], obtenido: rOk.ev },
        { caso: 'resultado', esperado: { error: null, fk: 1, uv: 13, integridad: 'ok', fkCheck: 0, conMovie: true, sinViejo: true, filasIguales: true, masterIgualSalvoCheck: true },
            obtenido: { error: rOk.error, fk: rOk.fk, uv: h11.uv, integridad: h11.integridad, fkCheck: h11.fkCheck, conMovie: sqlCat(h11).includes(NEW_CHECK), sinViejo: !sqlCat(h11).includes(OLD_CHECK), filasIguales: tablasIgual, masterIgualSalvoCheck: masterIgual } },
    ]);

    // 2. Un fallo inyectado en cada paso a–f: queda v10, intacta y con FK = 1 (ajuste 4 de la migración).
    const filasFallos = [];
    for (const paso of ['a', 'b', 'c', 'd', 'e', 'f']) {
        const p = copia(V10, `falla-${paso}`);
        const r = await correr(p, { paso });
        const h = huella(p);
        filasFallos.push({ caso: `paso ${paso}`, esperado: { falla: true, mensaje: true, rollback: true, fk: 1, intacta: true }, obtenido: { falla: r.error !== null, mensaje: !!r.error && r.error.includes(`DEV_FAIL_MIGRATION11_STEP = ${paso}`), rollback: r.ev.includes('ROLLBACK') && !r.ev.includes('COMMIT'), fk: r.fk, intacta: igual(h, h10) } });
    }
    tabla('fallos inyectados a–f: ROLLBACK, user_version 10, BD idéntica (filas con rowid, sqlite_master, integridad) y foreign_keys = 1', filasFallos);
    // 3. Si PRAGMA foreign_keys no lee 0, aborta sin tocar nada (no hay BEGIN).
    const pFk = copia(V10, 'fk-no-0');
    const rFk = await correr(pFk, { mentirFk: true });
    tabla('foreign_keys que no queda en 0 → aborta sin tocar nada (ajuste 6)', [
        { caso: 'sin BEGIN, error claro, FK 1, BD idéntica', esperado: { begin: false, mensaje: true, fk: 1, intacta: true }, obtenido: { begin: rFk.ev.some((e) => e.startsWith('BEGIN')), mensaje: !!rFk.error && rFk.error.includes('no quedó en 0'), fk: rFk.fk, intacta: igual(huella(pFk), h10) } },
    ]);
    // 4. Las demás migraciones siguen por withExclusiveTransactionAsync (fixture v2 → 3…11).
    const pFx = copia(fixture('emulador-fase1-despues'), 'fixture-runner');
    const uvFx = huella(pFx).uv;
    const rFx = await correr(pFx);
    const pos = (e) => rFx.ev.indexOf(e);
    // 7.7b2 (cambio declarado): la cadena sigue hasta la 12, también por withExclusiveTransactionAsync
    // (9 exclusivas: 3–10 y 12); «al final de la 11» = los 2 eventos antes de la copia pre-migracion-v12.
    const fin11 = rFx.ev.slice(0, pos('copia pre-migracion-v12') >= 0 ? pos('copia pre-migracion-v12') : rFx.ev.length).slice(-2);
    // 7.8a (cambio declarado): y la 13 (10 exclusivas: 3–10, 12 y 13); la cola termina con la copia pre-migracion-v13.
    tabla('runner: las migraciones 3–10, 12 y 13 por withExclusiveTransactionAsync, solo la 11 con FK apagadas', [
        { caso: `fixture v${uvFx} → 13`, esperado: { uv: 2, error: null, exclusivas: 10, beginExclusive: 1, fkOff: 1, copia11AntesDeFkOff: true, fkOnAlFinalDe11: ['lee foreign_keys = 1', 'foreign_key_check'], cola: ['copia pre-migracion-v13', 'withExclusiveTransactionAsync'] },
            obtenido: { uv: uvFx, error: rFx.error, exclusivas: rFx.ev.filter((e) => e === 'withExclusiveTransactionAsync').length, beginExclusive: rFx.ev.filter((e) => e === 'BEGIN EXCLUSIVE').length, fkOff: rFx.ev.filter((e) => e === 'PRAGMA foreign_keys = OFF').length, copia11AntesDeFkOff: pos('copia pre-migracion-v11') >= 0 && pos('copia pre-migracion-v11') < pos('PRAGMA foreign_keys = OFF'), fkOnAlFinalDe11: fin11, cola: rFx.ev.slice(-2) } },
        { caso: 'solo la migración 11 declara foreignKeysOff', esperado: [11], obtenido: MIGRATIONS.filter((x) => x.foreignKeysOff).map((x) => x.version) },
    ]);

    // 5. Controles negativos: con FK ON, DROP borra o viola las hijas.
    const neg = (fkOn) => {
        const d = new DatabaseSync(':memory:', { enableForeignKeyConstraints: fkOn });
        d.exec('CREATE TABLE p (id INTEGER PRIMARY KEY); CREATE TABLE h (id INTEGER PRIMARY KEY, p INTEGER REFERENCES p(id) ON DELETE CASCADE); INSERT INTO p VALUES (1), (2); INSERT INTO h VALUES (1, 1), (2, 1), (3, 2);');
        d.exec('DROP TABLE p');
        const n = d.prepare('SELECT COUNT(*) n FROM h').get().n;
        d.close();
        return n;
    };
    const pNeg = copia(V10, 'negativo-real');
    let errReal = null;
    {
        const d = new DatabaseSync(pNeg, { enableForeignKeyConstraints: true });
        d.exec('BEGIN');
        d.exec('DROP TABLE entertainment_categories');
        try { d.exec('COMMIT'); } catch (e) { errReal = e.message; d.exec('ROLLBACK'); }
        d.close();
    }
    tabla('controles negativos (ajuste 4): por qué las FK van apagadas', [
        { caso: 'tabla de prueba con ON DELETE CASCADE: DROP con FK ON borra las 3 hijas; con FK OFF las deja', esperado: [0, 3], obtenido: [neg(true), neg(false)] },
        { caso: 'la tabla real con FK ON: DROP entertainment_categories viola las hijas (COMMIT rechazado) y no cambia nada', esperado: { error: true, intacta: true }, obtenido: { error: !!errReal && /FOREIGN KEY constraint failed/i.test(errReal), intacta: igual(huella(pNeg), h10) } },
    ]);

    // 6. Con init() real: pre-migracion-v11, fallo general, comparar-sync v10 = v11 y validar-respaldo.
    const pFalla = copia(V10, 'init-falla');
    DEV_FLAGS.DEV_FAIL_MIGRATION = true;
    let abrio = true;
    try { await D.openDevice('mig-falla', pFalla); } catch { abrio = false; }
    DEV_FLAGS.DEV_FAIL_MIGRATION = false;
    const pInit = copia(V10, 'init');
    const c0 = backupCalls.length;
    const dev = await D.openDevice('mig-init', pInit);
    const copias = backupCalls.slice(c0);
    const res = await dev.svc.db.getFirstAsync("SELECT payload FROM _migration_log WHERE version = 11 AND kind = 'summary'");
    const p11 = res ? JSON.parse(res.payload) : null;
    const outboxN = (await dev.svc.db.getFirstAsync('SELECT COUNT(*) n FROM outbox')).n;
    await dev.svc.db.closeAsync();
    const outbox10 = (() => { const d = new DatabaseSync(V10, { readOnly: true }); try { return d.prepare('SELECT COUNT(*) n FROM outbox').get().n; } finally { d.close(); } })();
    tabla('migración 11 con init() real', [{
        caso: 'v10 con datos → v11',
        // 7.7b2 (cambio declarado): init() sigue hasta la 12 (copia pre-migracion-v12, uv y LATEST_VERSION 12).
        esperado: { falla: { abre: false, uv: 10 }, copias: ['pre-migracion-v11', 'pre-migracion-v12', 'pre-migracion-v13'], uv: 13, conteosIguales: true, filas: true, outboxSinCambios: true, latest: 13 }, // 7.8a: vigente 13
        obtenido: { falla: { abre: abrio, uv: huella(pFalla).uv }, copias, uv: huella(pInit).uv, conteosIguales: !!p11 && Object.keys(p11.before).every((k) => p11.before[k] === p11.after[k]), filas: !!p11 && typeof p11.rowsHash === 'string' && p11.rows === 3, outboxSinCambios: outboxN === outbox10, latest: LATEST_VERSION },
    }]);
    const cmp = compareSnapshots(snapshotDb(V10), snapshotDb(pInit));
    check(`comparar-sync: v10 y v11 idénticas en las ${TABLES.length} tablas, mismo saldo`, cmp.identical && cmp.balanceEqual, TABLES.filter((t) => !cmp.tables[t].same).join(','));
    const backup = await import('../src/services/backup.js');
    const validar = async (path, etiqueta) => {
        __setDatabasePath(path);
        const bk = await quiet(() => backup.createBackup());
        const r = spawnSync(process.execPath, ['scripts/validar-respaldo.mjs', bk.json.path, '--db', bk.physical.path, '--out', `${WORK}/validado-${etiqueta}.sqlite`], { encoding: 'utf8' });
        return { ok: r.status === 0 && /Respaldo válido/.test(r.stdout), uv: JSON.parse(readFileSync(bk.json.path, 'utf8')).meta.userVersion };
    };
    // 7.7b2 (cambio declarado): la copia migrada queda en la vigente (12).
    tabla('validar-respaldo', [{ caso: 'respaldos v10 y v10 migrada a la vigente', esperado: [{ ok: true, uv: 10 }, { ok: true, uv: 13 }], obtenido: [await validar(copia(V10, 'resp-v10'), 'v10'), await validar(pInit, 'v11')] }]);

    // 7. Los 7 fixtures saneados: toda la cadena hasta la 11 con init() real.
    const filasFx = [];
    for (const nombre of NOMBRES) {
        const p = copia(fixture(nombre), `fx-${nombre}`);
        let estado = null;
        try {
            const dv = await D.openDevice(`fx-${nombre}`, p);
            const r = await dv.svc.db.getFirstAsync("SELECT payload FROM _migration_log WHERE version = 11 AND kind = 'summary'");
            await dv.svc.db.closeAsync();
            const s11 = r ? JSON.parse(r.payload) : null;
            const h = huella(p);
            estado = { uv: h.uv, integridad: h.integridad, fkCheck: h.fkCheck, conteosIguales: !!s11 && Object.keys(s11.before).every((k) => s11.before[k] === s11.after[k]), conMovie: sqlCat(h).includes(NEW_CHECK) };
        } catch (e) { estado = { error: e.message }; }
        // 7.7b2 (cambio declarado): la cadena sigue hasta la 12.
        filasFx.push({ caso: nombre, esperado: { uv: 13, integridad: 'ok', fkCheck: 0, conteosIguales: true, conMovie: true }, obtenido: estado }); // 7.8a: vigente 13
    }
    tabla('fixtures saneados (copias): migran hasta la vigente (12) pasando por la 11 con conteos iguales, integridad y sin violaciones de FK', filasFx);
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

seccion('7. Supabase: migración 10, CHECK, privilegios, verificar-fase7-7b1, verificar-fase2 y auditar-fase6 (PGlite)');
{
    const S = await servidor({ conNueva: false });
    const todasM = readdirSync('supabase/migrations').filter((x) => x.endsWith('.sql')).sort();
    const sqlMig = readFileSync(`supabase/migrations/${MIGRACION_NUEVA}`, 'utf8').replace(/--.*$/gm, '');
    // 7.7b2 (cambio declarado): la migración de la 7.7b1 pasa a ser la 10.ª de 11 (la última es la 11.ª,
    // 20261207000100_ritmo_semanal.sql); el «servidor viejo» de esta suite = todas menos la 10.ª.
    // 7.8a (cambio declarado): es la 10.ª de 12 (la última es la 12.ª, 20261208000100_metadatos_externos.sql);
    // el «servidor viejo» sigue siendo todas menos la 10.ª (11 archivos).
    check('la migración de la 7.7b1 es la 10.ª (la 12.ª, de la 7.8a, es la última): begin/commit, drop + add del CHECK de type y nada más (sin filas, columnas ni objetos nuevos); revoke + grant S/I/U a authenticated',
        todasM[9] === MIGRACION_NUEVA && todasM.at(-1) === '20261208000100_metadatos_externos.sql' && todasM.length === 12 && S.files.length === 11 && !S.files.includes(MIGRACION_NUEVA)
        && /\bbegin\b/i.test(sqlMig) && /\bcommit\b/i.test(sqlMig)
        && /drop constraint entertainment_categories_type_check/i.test(sqlMig) && /add constraint entertainment_categories_type_check\s+check \(type in \('video', 'reading', 'movie'\)\)/i.test(sqlMig)
        && (sqlMig.match(/\bdrop\b/gi) || []).length === 1 && !/\b(delete|truncate|rename|insert\s+into|create|add\s+column)\b/i.test(sqlMig) && !/\bupdate\s+public\./i.test(sqlMig)
        && /revoke all on table public\.entertainment_categories from anon, authenticated, public;/i.test(sqlMig) && /grant select, insert, update on table public\.entertainment_categories to authenticated;/i.test(sqlMig)
        && (sqlMig.match(/\bgrant\b/gi) || []).length === 1);
    const ROLES = "('anon', 'authenticated', 'PUBLIC', 'service_role')";
    const privilegios = async (pg) => {
        const tablaP = (await pg.query(`
            select case when a.grantee = 0 then 'PUBLIC' else a.grantee::regrole::text end as rol, a.privilege_type as p, a.is_grantable as g
            from pg_class c, aclexplode(c.relacl) a
            where c.oid = 'public.entertainment_categories'::regclass and (case when a.grantee = 0 then 'PUBLIC' else a.grantee::regrole::text end) in ${ROLES}
            order by 1, 2`)).rows.map((r) => `${r.rol}:${r.p}:${r.g}`);
        const columnas = (await pg.query(`select column_name, grantee, privilege_type from information_schema.column_privileges where table_schema = 'public' and table_name = 'entertainment_categories' and grantee in ${ROLES} order by 1, 2, 3`)).rows.map((r) => `${r.column_name}:${r.grantee}:${r.privilege_type}`);
        const pol = (await pg.query("select policyname, cmd from pg_policies where schemaname = 'public' and tablename = 'entertainment_categories' order by 1")).rows.map((r) => `${r.policyname}:${r.cmd}`);
        return { tabla: tablaP, columnas, pol };
    };
    const uid = '00000000-0000-4000-8000-0000000077d1';
    await S.pg.query('insert into auth.users (id) values ($1)', [uid]);
    let nId = 0;
    const id = () => `00000000-0000-4000-8000-0000000f${String(++nId).padStart(4, '0')}`;
    const ins = async (type) => { try { await S.pg.query(`insert into public.entertainment_categories (id, user_id, name, type, created_at, updated_at) values ($1, $2, 'X', $3, now(), now())`, [id(), uid, type]); return 'ok'; } catch (e) { return e.code; } };
    const antesIns = [await ins('video'), await ins('reading'), await ins('movie')];
    const antes = await privilegios(S.pg);
    let errMig = null;
    try { await S.aplicarNueva(); } catch (e) { errMig = e.message; }
    const despues = await privilegios(S.pg);
    tabla('CHECK real y privilegios', [
        { caso: 'sin la migración: video / reading ok, movie rechazada', esperado: ['ok', 'ok', '23514'], obtenido: antesIns },
        { caso: 'con la migración (sobre filas existentes): video / reading / movie ok; «otro» y NULL según el CHECK', esperado: { err: null, ins: ['ok', 'ok', 'ok', '23514'] }, obtenido: { err: errMig, ins: [await ins('video'), await ins('reading'), await ins('movie'), await ins('otro')] } },
        { caso: 'privilegios de tabla y de columna y políticas idénticos antes y después', esperado: antes, obtenido: despues },
    ]);
    const sql = readFileSync('supabase/verificar-fase7-7b1.sql', 'utf8');
    const escritura = /\b(insert|update|delete|alter|create|drop|grant|revoke|truncate)\b/i.test(sql.replace(/--.*$/gm, '').replace(/'[^']*'/g, "''"));
    const conMig = (await S.pg.query(sql)).rows;
    const sinMig = (await (await servidor({ conNueva: false })).pg.query(sql)).rows;
    tabla('verificar-fase7-7b1.sql (6 filas)', [
        { caso: 'solo lectura (un SELECT, sin escritura fuera de comentarios y literales)', esperado: false, obtenido: escritura },
        { caso: 'con la migración: 6 filas, todas ok', esperado: { filas: 6, malas: [] }, obtenido: { filas: conMig.length, malas: conMig.filter((r) => !r.ok).map((r) => `${r.orden}:${r.valor}`) } },
        { caso: 'sin la migración: falla solo la fila 1, sin error', esperado: [1], obtenido: sinMig.filter((r) => !r.ok).map((r) => r.orden) },
    ]);
    const AUD = readFileSync('supabase/auditar-fase6.sql', 'utf8');
    const X = await servidor();
    const u = '00000000-0000-4000-8000-0000000077d2';
    await X.pg.query('insert into auth.users (id) values ($1)', [u]);
    await X.pg.query("insert into auth.identities (user_id, provider) values ($1, 'google')", [u]);
    await X.pg.exec('begin transaction read only');
    let a10;
    try { a10 = (await X.pg.query(AUD)).rows; } finally { await X.pg.exec('rollback'); }
    const kind = (r) => (r.esperado === null ? 'I' : r.chequeo.startsWith('(solo Supabase)') ? 'S' : 'E');
    const estrictos = a10.filter((r) => kind(r) === 'E');
    const v2 = (await (await servidor()).pg.query(readFileSync('supabase/verificar-fase2.sql', 'utf8'))).rows;
    check(`auditar-fase6.sql con la migración: ${estrictos.filter((r) => r.ok === true).length}/${estrictos.length} estrictos ok; verificar-fase2.sql ${v2.filter((r) => r.ok).length}/${v2.length}`,
        estrictos.length === 16 && estrictos.every((r) => r.ok === true) && v2.length === 22 && v2.every((r) => r.ok),
        [...estrictos.filter((r) => r.ok !== true).map((r) => `aud #${r.orden} ${r.valor}`), ...v2.filter((r) => !r.ok).map((r) => `v2 ${r.orden}:${r.valor}`)].join(', '));
}

// =============================================================================================
seccion('8. Sync entre 2 dispositivos y P4 con el ajuste 2 (dos categorías de Películas)');
{
    const S = await servidor();
    const uid = '00000000-0000-4000-8000-0000000077e1';
    await nuevoUsuario(S, uid);
    const A = await entorno(uid);
    const vieja4 = await A.peli('Antes');
    await A.dev.svc.db.runAsync("UPDATE backlog SET status = 'Terminado' WHERE id = ?", [vieja4]);
    const cat = await A.catPel({ frequency: 2 });
    const PA = pantalla(A, cat);
    const m1 = await A.peli('Empezada'), m2 = await A.peli('Vista'), m3 = await A.peli('Pendiente');
    await PA.empezar(await A.fila(cat, m1));
    await PA.vista(await A.fila(cat, m2));
    A.usar();
    await quiet(() => engine.ensureInitialUpload(CFG));
    const oa = await quiet(() => engine.syncOnce(CFG, S.T));
    const B = await entorno(uid);
    B.usar();
    await quiet(() => engine.ensureInitialUpload(CFG));
    const ob = await quiet(() => engine.syncOnce(CFG, S.T));
    A.usar(); await quiet(() => engine.syncOnce(CFG, S.T));
    const cmp = compareSnapshots(snapshotDb(A.dev.path), snapshotDb(B.dev.path));
    const pags = async (E) => {
        const c = (await E.db.getEntertainmentCategories(uid)).categories.find((x) => x.type === 'movie');
        const r = pel.moviePages((await E.db.getMoviesForCategory(uid, c.id)).data, { subtype: 'Todos', tags: { keys: [], none: false }, year: null, search: '' }, { field: 'title', dir: 'asc' });
        return Object.fromEntries(Object.entries(r.pages).map(([k, v]) => [k, v.map((x) => [x.title, x.seen_at ? 'fecha' : null])]));
    };
    const esperadoPags = { Pendientes: [['Pendiente', null]], Viendo: [['Empezada', null]], Vistas: [['Antes', null], ['Vista', 'fecha']] };
    tabla('A sube, B baja', [{ caso: 'la categoría movie, sus series de 1 unidad, la vista y los estados llegan iguales', esperado: { a: 'ok', b: 'ok', identicos: true, pagA: esperadoPags, pagB: esperadoPags }, obtenido: { a: oa.status, b: ob.status, identicos: cmp.identical, pagA: await pags(A), pagB: await pags(B) } }]);
    A.usar(); const z1 = await quiet(() => engine.syncOnce(CFG, S.T));
    B.usar(); const z2 = await quiet(() => engine.syncOnce(CFG, S.T));
    const estados = async (E) => Promise.all([vieja4, m1, m2, m3].map(async (id) => (await E.estado(id)).titulo));
    tabla('segunda sincronización (la reconciliación no revierte nada)', [{ caso: 'remota y local en 0 (A y B); estados iguales', esperado: { z: [[0, 0], [0, 0]], a: ['Terminado', 'Mirando', 'Terminado', 'Pendiente'], b: ['Terminado', 'Mirando', 'Terminado', 'Pendiente'] }, obtenido: { z: [[z1.remoteWrites, z1.localWrites], [z2.remoteWrites, z2.localWrites]], a: await estados(A), b: await estados(B) } }]);

    // P4 con el ajuste 2: la misma película empezada en dos categorías de Películas creadas sin red.
    const S2 = await servidor();
    const uid2 = '00000000-0000-4000-8000-0000000077e2';
    await nuevoUsuario(S2, uid2);
    const X = await entorno(uid2);
    const t = await X.peli('Compartida');
    const solo = await X.peli('Solo en la duplicada');
    X.usar(); await quiet(() => engine.ensureInitialUpload(CFG)); await quiet(() => engine.syncOnce(CFG, S2.T));
    const Y = await entorno(uid2);
    Y.usar(); await quiet(() => engine.ensureInitialUpload(CFG)); await quiet(() => engine.syncOnce(CFG, S2.T));
    const cx = await X.catPel({ name: 'Películas X' }); // la más antigua: la vigente
    await pausa(20);
    const cy = await Y.catPel({ name: 'Películas Y' });
    const PX = pantalla(X, cx), PY = pantalla(Y, cy);
    await PX.empezar(await X.fila(cx, t));
    await PY.empezar(await Y.fila(cy, t));
    await PY.empezar(await Y.fila(cy, solo));
    for (const E of [X, Y, X]) { E.usar(); await quiet(() => engine.syncOnce(CFG, S2.T)); }
    const catsX = (await X.db.getEntertainmentCategories(uid2)).categories;
    const { vigente, duplicadas } = pel.moviesCategory(catsX);
    const antesBorrar = { compartida: await X.estado(t), solo: await X.estado(solo) };
    // En la duplicada no se puede actuar (repositorio).
    const nuevaX = await X.peli('Nueva');
    const enDuplicada = await quiet(() => X.db.startMovie(nuevaX, cy.id));
    E2: {
        X.ok(await quiet(() => X.db.deleteEntertainmentCategory(cy.id)), 'borrar la duplicada');
    }
    await pausa(3);
    const serieDe = async (id) => (await X.todas('SELECT category_id c, status FROM series WHERE backlog_id = ? AND deleted_at IS NULL', [id]));
    tabla('P4 + ajuste 2: dos categorías de Películas (sync); borrar la duplicada', [
        { caso: 'la vigente es la más antigua (X); Y es duplicada', esperado: { vigente: cx.id, duplicadas: [cy.id] }, obtenido: { vigente: vigente && vigente.id, duplicadas: duplicadas.map((d) => d.id) } },
        { caso: 'antes: la compartida en Mirando con dos series; la otra con una', esperado: { compartida: { titulo: 'Mirando', series: ['Mirando', 'Mirando'], vistas: 0 }, solo: { titulo: 'Mirando', series: ['Mirando'], vistas: 0 } }, obtenido: antesBorrar },
        { caso: 'en la duplicada no se puede empezar', esperado: false, obtenido: !!enDuplicada.success },
        { caso: 'tras borrar la duplicada: la compartida SIGUE en Mirando con la serie de la vigente; la otra vuelve a Pendiente', esperado: { compartida: { titulo: 'Mirando', series: [{ c: cx.id, status: 'Mirando' }] }, solo: { titulo: 'Pendiente', series: [] } },
            obtenido: { compartida: { titulo: (await X.estado(t)).titulo, series: await serieDe(t) }, solo: { titulo: (await X.estado(solo)).titulo, series: await serieDe(solo) } } },
    ]);
}

// =============================================================================================
seccion(`9. Compatibilidad a (la 1.4.14, ${REF}, contra el servidor CON la migración 10) y b (la 1.4.15 contra uno SIN ella)`);
{
    // a) La 1.4.14 sincroniza normal con el servidor migrado mientras no haya una categoría 'movie'; en
    // cuanto recibe una, deja de sincronizar (su CHECK local la rechaza) sin perder nada; al actualizar
    // (la migración 11 de la 1.4.15 sobre su misma BD) converge.
    const S = await servidor();
    const uid = '00000000-0000-4000-8000-0000000077f1';
    await nuevoUsuario(S, uid);
    const O = await vieja.dispositivo(uid, __setDatabasePath);
    O.usar();
    const rv = await quiet(() => O.svc.addEntertainmentCategory(uid, { name: 'Video viejo', type: 'video', startDate: '2026-11-01', daysOfWeek: TODOS, frequency: 0, seriesCount: 3, description: null }));
    await quiet(() => vieja.engine.ensureInitialUpload(CFG_VIEJA));
    const o1 = await quiet(() => vieja.engine.syncOnce(CFG_VIEJA, S.T));
    const N = await entorno(uid);
    N.usar();
    await quiet(() => engine.ensureInitialUpload(CFG));
    await quiet(() => engine.syncOnce(CFG, S.T));
    const cat = await N.catPel();
    N.usar();
    const n2 = await quiet(() => engine.syncOnce(CFG, S.T));
    O.usar();
    // La página de entertainment_categories falla en su transacción local (CHECK de la 1.4.14): el
    // ciclo no termina bien (en la app, el runner registra el error); el cursor no avanza.
    let o2;
    try { o2 = await quiet(() => vieja.engine.syncOnce(CFG_VIEJA, S.T)); } catch (e) { o2 = { status: `lanza: ${/CHECK constraint failed/.test(e.message) ? 'CHECK' : e.message}` }; }
    const movieEnO = (await O.svc.db.getFirstAsync("SELECT COUNT(*) n FROM entertainment_categories WHERE type = 'movie'")).n;
    const videoEnO = (await O.svc.db.getFirstAsync('SELECT COUNT(*) n FROM entertainment_categories WHERE id = ? AND deleted_at IS NULL', [rv.id])).n;
    await O.svc.db.closeAsync();
    const Oa = await D.openDevice('compat-a-actualizada', O.path);
    D.use(Oa);
    await quiet(() => engine.ensureInitialUpload(CFG));
    const o3 = await quiet(() => engine.syncOnce(CFG, S.T));
    const movieTras = (await D.one(Oa, 'SELECT COUNT(*) n FROM entertainment_categories WHERE id = ?', [cat.id])).n;
    const uvTras = (await D.one(Oa, 'PRAGMA user_version')).user_version;
    tabla('compatibilidad a', [{
        caso: 'sin movie: ok; con una movie en el servidor: la 1.4.14 deja de sincronizar sin perder nada; actualizada a la 1.4.15: converge',
        // 7.7b2 (cambio declarado): al actualizar corre también la migración 12 (uv 12).
        esperado: { antes: 'ok', nueva: 'ok', vieja: { ok: false, movie: 0, video: 1 }, actualizada: { uv: 13, sync: 'ok', movie: 1 } }, // 7.8a: vigente 13
        obtenido: { antes: o1.status, nueva: n2.status, vieja: { ok: o2.status === 'ok', movie: movieEnO, video: videoEnO }, actualizada: { uv: uvTras, sync: o3.status, movie: movieTras } },
    }]);

    // b) La 1.4.15 contra un servidor sin la migración 10: la categoría 'movie' (y lo que depende) queda
    // bloqueada (23514, no es red); nada se pierde; tras el SQL y "Reintentar", converge.
    const Sb = await servidor({ conNueva: false });
    const uidB = '00000000-0000-4000-8000-0000000077f2';
    await nuevoUsuario(Sb, uidB);
    const M = await entorno(uidB);
    const catB = await M.catPel();
    const PB = pantalla(M, catB);
    const tb = await M.peli('Bloqueada');
    await PB.empezar(await M.fila(catB, tb));
    M.usar();
    await quiet(() => engine.ensureInitialUpload(CFG));
    const b1 = await quiet(() => engine.syncOnce(CFG, Sb.T));
    const bloqueadas = (await D.all(M.dev, 'SELECT DISTINCT table_name t FROM outbox WHERE blocked_at IS NOT NULL')).map((r) => r.t);
    // 7.7b2 (desviación declarada del arnés): este «servidor viejo» tiene todas las migraciones menos la
    // 10.ª, o sea, la 11.ª (rhythm_period) sin la 10.ª, combinación que no existe en la realidad; se acepta
    // para aislar el CHECK de type. Se comprueba que el bloqueo de la categoría viene de
    // entertainment_categories_type_check y no de una columna faltante (42703 / PGRST204). Solo booleanos.
    const motivos = (await D.all(M.dev, "SELECT block_reason r FROM outbox WHERE table_name = 'entertainment_categories' AND blocked_at IS NOT NULL")).map((r) => String(r.r || ''));
    const motivo = { hay: motivos.length > 0, typeCheck: motivos.length > 0 && motivos.every((r) => r.includes('entertainment_categories_type_check')), columnaFaltante: motivos.some((r) => /42703|PGRST204|column .* does not exist|could not find the .* column/i.test(r)) };
    const localOk = (await M.estado(tb)).titulo;
    await Sb.aplicarNueva();
    M.usar();
    await quiet(() => engine.unblockAll());
    const b2 = await quiet(() => engine.syncOnce(CFG, Sb.T));
    const ob = await D.one(M.dev, 'SELECT COUNT(*) raw, SUM(blocked_at IS NOT NULL) blocked FROM outbox');
    const srv = (await Sb.pg.query('select type from public.entertainment_categories where id = $1', [catB.id])).rows.map((r) => r.type);
    const srvSerie = (await Sb.pg.query('select count(*)::int n from public.series where backlog_id = $1', [tb])).rows[0].n;
    tabla('compatibilidad b', [{
        caso: 'servidor sin la migración → la categoría bloqueada → SQL → Reintentar → converge',
        esperado: { ciclo1: true, categoriaBloqueada: true, local: 'Mirando', trasReintentar: 'ok', outbox: { raw: 0, blocked: 0 }, servidor: { cat: ['movie'], series: 1 } },
        obtenido: { ciclo1: ['ok', 'offline', 'error'].includes(b1.status), categoriaBloqueada: bloqueadas.includes('entertainment_categories'), local: localOk, trasReintentar: b2.status, outbox: { raw: ob.raw, blocked: ob.blocked || 0 }, servidor: { cat: srv, series: srvSerie } },
    }]);
    tabla('compatibilidad b: el bloqueo viene del CHECK de type (desviación declarada: servidor = todas menos la 10.ª)', [{
        caso: 'motivo del bloqueo de entertainment_categories',
        esperado: { hay: true, typeCheck: true, columnaFaltante: false },
        obtenido: motivo,
    }]);
}

// =============================================================================================
seccion('10. Estáticas con controles negativos');
{
    // Ajuste 3: ninguna comparación con 'reading' en los archivos que pasaron a `!== 'video'`.
    const COMP = /(===|!==|==|!=)\s*['"]reading['"]|['"]reading['"]\s*(===|!==|==|!=)|case\s+['"]reading['"]/;
    const sinComentarios = (c) => c.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/([^:'"`])\/\/.*$/gm, '$1');
    const ARCH3 = ['src/entertainment/rhythm.ts', 'src/services/backlogUtils.js', 'src/data/repositories/entertainment.ts'];
    const con = ARCH3.filter((a) => COMP.test(sinComentarios(leer(a))));
    check(`ajuste 3: ninguna comparación con 'reading' en ${ARCH3.map((a) => a.split('/').pop()).join(', ')}; control negativo detectado`,
        con.length === 0 && COMP.test(`${sinComentarios(leer(ARCH3[0]))}\nif (category.type === 'reading') {}`), con.join(', '));
    // Películas en el historial de video siempre (MOVIE_KIND = 'watch'); ninguna 'read' en el bloque.
    const SER = leer('src/data/repositories/series.ts');
    const bloque = SER.slice(SER.indexOf('// ---------------------------------------------------------------- Películas (Fase 7.7b1)'), SER.indexOf('export async function getFullWatchlist'));
    const malBloque = (b) => /['"]read(ing)?['"]/.test(sinComentarios(b)) || !/const MOVIE_KIND: HistoryKind = 'watch';/.test(b) || /markEpisodesWatched\([^)]*?(?<!MOVIE_KIND), \[MOVIE_EP\]/.test(b);
    check("películas: MOVIE_KIND = 'watch' (watch_history, el de video) y ninguna 'read' / 'reading' en sus funciones; control negativo detectado",
        bloque.length > 500 && !malBloque(bloque) && malBloque(bloque.replace("MOVIE_KIND, [MOVIE_EP]", "'read', [MOVIE_EP]")));
    // Ajuste 5: DEV_FAIL_MIGRATION11_STEP vale null en el archivo y solo actúa con __DEV__.
    const FLAGS = leer('src/services/devFlags.js');
    const flagOk = (c) => /DEV_FAIL_MIGRATION11_STEP:\s*null\b/.test(c) && /export const maybeFailStep = \(flag, paso, step\) => \{\s*if \(typeof __DEV__ !== 'undefined' && __DEV__ && DEV_FLAGS\[flag\] === paso\)/.test(c);
    const devAntes = globalThis.__DEV__;
    DEV_FLAGS.DEV_FAIL_MIGRATION11_STEP = 'c';
    globalThis.__DEV__ = false;
    let lanzaSinDev = false;
    try { maybeFailStep('DEV_FAIL_MIGRATION11_STEP', 'c', 'x'); } catch { lanzaSinDev = true; }
    globalThis.__DEV__ = true;
    let lanzaConDev = false;
    try { maybeFailStep('DEV_FAIL_MIGRATION11_STEP', 'c', 'x'); } catch { lanzaConDev = true; }
    globalThis.__DEV__ = devAntes;
    DEV_FLAGS.DEV_FAIL_MIGRATION11_STEP = null;
    check('ajuste 5: DEV_FAIL_MIGRATION11_STEP vale null en el archivo y solo actúa con __DEV__ (con __DEV__ false no lanza); controles negativos (valor «c», sin la guarda) detectados',
        flagOk(FLAGS) && !lanzaSinDev && lanzaConDev
        && !flagOk(FLAGS.replace(/DEV_FAIL_MIGRATION11_STEP:\s*null/, "DEV_FAIL_MIGRATION11_STEP: 'c'")) && !flagOk(FLAGS.replace("typeof __DEV__ !== 'undefined' && __DEV__ && DEV_FLAGS[flag] === paso", 'DEV_FLAGS[flag] === paso')),
        JSON.stringify({ archivo: flagOk(FLAGS), lanzaSinDev, lanzaConDev }));
    // La pantalla de Películas: sin Alert ni Modal, campos dentro de su HojaConTeclado, íconos solo por Icono.
    const PCODE = leer(PEL);
    const fuera = (code) => {
        let resto = code;
        for (;;) {
            const i = resto.indexOf('<HojaConTeclado');
            if (i < 0) break;
            const j = resto.indexOf('</HojaConTeclado>', i);
            resto = resto.slice(0, i) + resto.slice(j + 17);
        }
        return (resto.match(/<(TextInput|EtiquetasCampo)\b/g) || []).length;
    };
    check('PeliculasScreen: sin Alert ni Modal, TextInput / EtiquetasCampo solo dentro de HojaConTeclado, sin importar el paquete de íconos; control negativo detectado',
        !/Alert\.alert|<Modal\b|from 'react-native-modal'/.test(PCODE) && fuera(PCODE) === 0 && !/@react-native-vector-icons/.test(PCODE) && fuera(`${PCODE}\n<TextInput />`) === 1);
    // Video y lectura sin cambios desde ca99b1c (pantallas, componentes y motor), salvo lo declarado.
    const SIN = ['src/screens/SeriesDetailScreen.js', 'src/screens/ChapterRegistryScreen.js', 'src/screens/ReadingDetailScreen.js', 'src/screens/ReadingRegistryScreen.js',
        'src/components/PuntoInicio.js', 'src/components/HojaVolverAVer.js', 'src/components/FilaDeslizable.js', 'src/components/PendientePicker.js',
        'src/entertainment/queue.ts', 'src/entertainment/seriesDetail.ts', 'src/entertainment/resume.ts', 'src/entertainment/start.ts', 'src/entertainment/undo.ts', 'src/entertainment/structureLocks.ts', 'src/entertainment/backlogList.ts', 'src/entertainment/tags.ts'];
    // 7.8a (cambio declarado): compara el par de commits de la 7.7b1 (ca99b1c..908cecc, su cierre) y no el
    // árbol de trabajo, porque la 7.8a cambia a propósito SeriesDetailScreen y ReadingDetailScreen («Buscar en internet»).
    const REF_FIN_7B1 = '908cecc';
    const sinDif = (archivos) => spawnSync('git', ['diff', '--quiet', REF, REF_FIN_7B1, '--', ...archivos], { encoding: 'utf8' }).status === 0;
    check(`video y lectura sin cambios entre ${REF} y ${REF_FIN_7B1}: ${SIN.length} archivos (pantallas, componentes y motor); control negativo (SeriesAnimeScreen sí cambió) detectado`, sinDif(SIN) && !sinDif([CATEGORIAS]), SIN.filter((a) => !sinDif([a])).join(', '));
    // La fachada: las 4 mutaciones nuevas en QUEUED_MUTATIONS.
    const DBJS = leer('src/services/db.js');
    check('fachada: startMovie, markMovieSeen, undoMovieSeen y unmarkMovie en QUEUED_MUTATIONS (cada una en UNA mutate)',
        ['startMovie', 'markMovieSeen', 'undoMovieSeen', 'unmarkMovie'].every((n) => new RegExp(`'${n}'`).test(DBJS.slice(DBJS.indexOf('QUEUED_MUTATIONS'))) && new RegExp(`async ${n}\\([\\s\\S]{0,300}?mutate\\(\\(\\) => series\\.${n}\\(`).test(DBJS)));
}

// =============================================================================================
seccion('11. Versión');
{
    const app = JSON.parse(leer('app.json')).expo;
    // 7.7b2 (cambio declarado): «al menos» 1.4.16 / 30 (la 7.7b2 sube a 1.4.17 / 31).
    const [ma, mi, pa] = app.version.split('.').map(Number);
    check('versión al menos 1.4.16 / versionCode 30 (corrección de la 7.7b1)', (ma > 1 || (ma === 1 && (mi > 4 || (mi === 4 && pa >= 16)))) && app.android.versionCode >= 30, `${app.version} / ${app.android.versionCode}`);
}

// =============================================================================================
seccion('12. Corrección (1.4.16): D12 (la reconciliación y las películas), la defensa `esperado` y D6 completa');
{
    const REF_C = '5e139b1'; // app 1.4.15 (la 7.7b1 antes de la corrección)
    const v5 = await cargarAppVieja(REF_C, WORK);
    const CFG_V5 = { ...v5.config.DEFAULT_SYNC_CONFIG, enabled: true };
    const urlV5 = (p) => pathToFileURL(`${WORK}/app-${REF_C}/${p}`).href;
    const serieV5 = await import(urlV5('src/data/repositories/series.ts'));
    const pelV5 = await import(urlV5('src/entertainment/peliculas.ts'));
    const { reconcileLinkedTitles } = await import('../src/data/repositories/series.ts');
    const { mutateFromSync } = await import('../src/data/db/connection.ts');
    const F0 = { subtype: 'Todos', tags: { keys: [], none: false }, year: null, search: '' };
    // La reconciliación actual y la de 5e139b1 sobre la MISMA BD (cada una con su conexión).
    const reconciliar = async (E) => { E.usar(); return quiet(() => mutateFromSync(() => reconcileLinkedTitles(E.uid))); };
    const reconciliarV5 = async (E) => { v5.conn.setConnection(E.dev.svc.db); return quiet(() => v5.conn.mutateFromSync(() => serieV5.reconcileLinkedTitles(E.uid))); };
    const crudo = async (E, sql, a = []) => { E.usar(); await E.dev.svc.db.runAsync(sql, a); };
    // El botón de estado REAL de Pendiente (handleUpdateStatus) sobre la fila como la lee Pendiente.
    const pend = async (E, id) => E.uno(`SELECT b.*,
            (SELECT COUNT(*) FROM entertainment_categories mc WHERE mc.user_id = b.user_id AND mc.type = 'movie' AND mc.deleted_at IS NULL) AS movies_category_alive,
            (SELECT s.id FROM series s WHERE s.backlog_id = b.id AND s.deleted_at IS NULL LIMIT 1) AS linked_series_id
        FROM backlog b WHERE b.id = ?`, [id]);
    const tocar = async (E, id) => {
        const H = hojas();
        const fn = instanciar(extraer(BACKLOG, 'handleUpdateStatus'), { db: E.db, ...H, loadItems: noop });
        const item = await pend(E, id);
        await quiet(() => fn(item));
        await pausa(3);
        return (await E.uno('SELECT status FROM backlog WHERE id = ?', [id])).status;
    };
    // «Interestelar»: una película con UNA serie borrada en una categoría de Películas borrada (Vista
    // directa y borrar la categoría: queda en Terminado por P5).
    const conSerieBorrada = async (E, titulo) => {
        const vieja = await E.catPel({ name: `Vieja ${titulo}` });
        const id = await E.peli(titulo);
        await pantalla(E, vieja).vista(await E.fila(vieja, id));
        E.ok(await quiet(() => E.db.deleteEntertainmentCategory(vieja.id)), 'borrar la categoría vieja');
        await pausa(3);
        return id;
    };
    const seriesDe = async (E, id, cat = null) => E.uno(`SELECT COUNT(*) n, COALESCE(SUM(deleted_at IS NULL), 0) vivas, COALESCE(SUM(deleted_at IS NOT NULL), 0) borradas FROM series WHERE backlog_id = ?${cat ? ' AND category_id = ?' : ''}`, cat ? [id, cat] : [id]);
    const vistasDe = async (E, id, cat = null) => E.uno(`SELECT COALESCE(SUM(w.deleted_at IS NULL), 0) vivas, COALESCE(SUM(w.deleted_at IS NOT NULL), 0) borradas FROM watch_history w JOIN series s ON s.id = w.series_id WHERE s.backlog_id = ?${cat ? ' AND s.category_id = ?' : ''}`, cat ? [id, cat] : [id]);

    // --- a. Sin categoría de Películas: el estado manual sobrevive a un ciclo de sync completo.
    const S = await servidor();
    const uid = '00000000-0000-4000-8000-0000000077c1';
    await nuevoUsuario(S, uid);
    const A = await entorno(uid);
    const inter = await conSerieBorrada(A, 'Interestelar');
    const rot = [await tocar(A, inter), await tocar(A, inter)];
    A.usar(); await quiet(() => engine.ensureInitialUpload(CFG));
    const a1 = await quiet(() => engine.syncOnce(CFG, S.T));
    const a2 = await quiet(() => engine.syncOnce(CFG, S.T));
    const tA = (await A.estado(inter)).titulo;
    const B = await entorno(uid);
    B.usar(); await quiet(() => engine.ensureInitialUpload(CFG));
    const b1 = await quiet(() => engine.syncOnce(CFG, S.T));
    const b2 = await quiet(() => engine.syncOnce(CFG, S.T));
    const tB = (await B.estado(inter)).titulo;
    // A baja lo que subió B (sus categorías de dinero por defecto, fusionadas por clave natural) y un
    // ciclo más ya no escribe nada.
    A.usar(); const a3 = await quiet(() => engine.syncOnce(CFG, S.T));
    const a3b = await quiet(() => engine.syncOnce(CFG, S.T));
    // Control negativo: el mismo caso con el ciclo de sync de 5e139b1 lo devuelve a Pendiente.
    const S0 = await servidor();
    const uid0 = '00000000-0000-4000-8000-0000000077c2';
    await nuevoUsuario(S0, uid0);
    const C = await entorno(uid0);
    const interC = await conSerieBorrada(C, 'Interestelar');
    await tocar(C, interC); await tocar(C, interC);
    C.usar(); await quiet(() => engine.ensureInitialUpload(CFG));
    v5.conn.setConnection(C.dev.svc.db);
    const c1 = await quiet(() => v5.engine.syncOnce(CFG_V5, S0.T));
    tabla('a. Sin categoría de Películas: el estado manual de una película con series borradas sobrevive a la sync (D12 / D8)', [
        { caso: 'Interestelar (1 serie borrada en una categoría borrada): Terminado → Pendiente → Mirando con el botón real de Pendiente', esperado: { rot: ['Pendiente', 'Mirando'], series: { n: 1, vivas: 0, borradas: 1 } }, obtenido: { rot, series: await seriesDe(A, inter) } },
        { caso: 'A: ciclo completo (pull de series + reconciliación) → sigue en Mirando, 0 títulos reconciliados; el 2.º ciclo escribe 0', esperado: { s: 'ok', rec: 0, titulo: 'Mirando', z: [0, 0] }, obtenido: { s: a1.status, rec: a1.reconciledTitles, titulo: tA, z: [a2.remoteWrites, a2.localWrites] } },
        { caso: 'B lo baja en Mirando y sus dos ciclos no lo revierten; los dos ciclos siguientes de A no reconcilian y el último escribe 0', esperado: { s: 'ok', rec: [0, 0, 0, 0], titulo: ['Mirando', 'Mirando'], z: [0, 0] }, obtenido: { s: b1.status, rec: [b1.reconciledTitles, b2.reconciledTitles, a3.reconciledTitles, a3b.reconciledTitles], titulo: [tB, (await A.estado(inter)).titulo], z: [a3b.remoteWrites, a3b.localWrites] } },
        { caso: `control negativo: el ciclo de ${REF_C} lo reconcilia a Pendiente (el hallazgo 1)`, esperado: { rec: 1, titulo: 'Pendiente' }, obtenido: { rec: c1.reconciledTitles, titulo: (await C.estado(interC)).titulo } },
    ]);

    // --- b. Con una categoría vigente creada DESPUÉS: la serie borrada vieja no cuenta; P2 de punta a punta.
    const ter = await A.catPel({ name: 'Películas ter' });
    A.usar(); const a4 = await quiet(() => engine.syncOnce(CFG, S.T));
    const tA4 = (await A.estado(inter)).titulo;
    const enViendo = pel.moviePages((await A.db.getMoviesForCategory(uid, ter.id)).data, F0).pages.Viendo.map((x) => x.id).includes(inter);
    const PA = pantalla(A, ter);
    await PA.vista(await A.fila(ter, inter));
    const tras1 = await A.estado(inter);
    await PA.deshacer();
    const tras2 = await A.estado(inter);
    const enTer = await seriesDe(A, inter, ter.id);
    const vistasTer = await vistasDe(A, inter, ter.id);
    A.usar(); const a5 = await quiet(() => engine.syncOnce(CFG, S.T));
    // Control negativo: en otra BD con el mismo caso, la reconciliación actual no escribe y la de 5e139b1 lo baja.
    const Cb = await entorno();
    const interCb = await conSerieBorrada(Cb, 'Interestelar');
    await tocar(Cb, interCb); await tocar(Cb, interCb);
    await Cb.catPel({ name: 'Películas ter' });
    const recAct = await reconciliar(Cb);
    const tCbAct = (await Cb.estado(interCb)).titulo;
    const recV5 = await reconciliarV5(Cb);
    tabla('b. Con una categoría vigente creada después: P2 de punta a punta (funciones reales de la pantalla)', [
        { caso: 'la sync con la vigente no lo toca (la serie borrada es de una categoría vieja) y sale en Viendo', esperado: { rec: 0, titulo: 'Mirando', enViendo: true }, obtenido: { rec: a4.reconciledTitles, titulo: tA4, enViendo } },
        { caso: '«Vista» desde Viendo: crea la serie y la marca (serie y título en Terminado)', esperado: { titulo: 'Terminado', series: ['Terminado'], vistas: 1 }, obtenido: tras1 },
        { caso: 'su «Deshacer»: título Mirando con UNA serie viva en Mirando en la vigente, sin borradas ahí, y 1 fila de historial borrada', esperado: { estado: { titulo: 'Mirando', series: ['Mirando'], vistas: 0 }, enTer: { n: 1, vivas: 1, borradas: 0 }, vistas: { vivas: 0, borradas: 1 } }, obtenido: { estado: tras2, enTer, vistas: vistasTer } },
        { caso: 'la sync siguiente no lo revierte', esperado: { rec: 0, titulo: 'Mirando' }, obtenido: { rec: a5.reconciledTitles, titulo: (await A.estado(inter)).titulo } },
        { caso: `control negativo: la reconciliación actual no escribe; la de ${REF_C} lo baja a Pendiente`, esperado: { actual: [0, 'Mirando'], v5: [1, 'Pendiente'] }, obtenido: { actual: [recAct, tCbAct], v5: [recV5, (await Cb.estado(interCb)).titulo] } },
    ]);

    // --- c. D2 dentro de la vigente, P7 y la rama de vivas: igual que 5e139b1.
    const E3 = await entorno();
    const cat3 = await E3.catPel();
    const P3 = pantalla(E3, cat3, ['Desmarcar']);
    const t1 = await E3.peli('D2 desmarcada'), t2 = await E3.peli('P7 desmarcada'), t3 = await E3.peli('Viva desalineada');
    for (const t of [t1, t2]) { await P3.empezar(await E3.fila(cat3, t)); await P3.vista(await E3.fila(cat3, t)); await P3.desmarcar(await E3.fila(cat3, t)); }
    await P3.empezar(await E3.fila(cat3, t3));
    // Lo que deja otro dispositivo que subió la fila vieja del título.
    const desalinear = async () => {
        await crudo(E3, "UPDATE backlog SET status = 'Mirando' WHERE id = ?", [t1]);
        await crudo(E3, "UPDATE backlog SET status = 'Terminado' WHERE id = ?", [t2]);
        await crudo(E3, "UPDATE backlog SET status = 'Pendiente' WHERE id = ?", [t3]);
    };
    const estados3 = async () => Promise.all([t1, t2, t3].map(async (t) => (await E3.estado(t)).titulo));
    await desalinear();
    const r3 = [await reconciliar(E3), await estados3()];
    await desalinear();
    const r3v5 = [await reconciliarV5(E3), await estados3()];
    tabla('c. Con la vigente, la reconciliación de siempre (D2) e igual a 5e139b1', [
        { caso: 'D2: Desmarcar aquí + título viejo en Mirando → Pendiente; P7: Terminado viejo → se queda; viva en Mirando con el título en Pendiente → Mirando', esperado: [2, ['Pendiente', 'Terminado', 'Mirando']], obtenido: r3 },
        { caso: `${REF_C} sobre los mismos datos`, esperado: r3, obtenido: r3v5 },
    ]);

    // --- d. Lista vieja (`esperado`): una acción sobre un estado distinto del de la BD no escribe nada.
    const E4 = await entorno();
    const cat4 = await E4.catPel();
    const P4 = pantalla(E4, cat4, ['Desmarcar']);
    const y1 = await E4.peli('Vieja en Viendo'), y2 = await E4.peli('Vieja en Pendientes'), y3 = await E4.peli('Vieja en Vistas');
    await P4.empezar(await E4.fila(cat4, y2));
    const vieja4 = async (id, status) => ({ ...(await E4.fila(cat4, id)), status });
    const intento = async (fn, item) => {
        const m = await E4.marcaOutbox();
        const n = P4.H.registro.length;
        await fn(item);
        const hoja = P4.H.registro.slice(n).find((x) => x.titulo === 'No disponible');
        return { outbox: (await E4.outboxDesde(m)).filas, hoja: hoja ? hoja.mensaje : null, estado: await E4.estado(item.id) };
    };
    const d1 = await intento(P4.vista, await vieja4(y1, 'Mirando'));
    const d2 = await intento(P4.empezar, await vieja4(y2, 'Pendiente'));
    const d3 = await intento(P4.desmarcar, await vieja4(y3, 'Terminado'));
    const sinEsperado = await quiet(() => E4.db.markMovieSeen(y1, cat4.id));
    // Control negativo: la «Vista» de 5e139b1 sobre la lista vieja sale directa y su «Deshacer» borra la serie (pruebas3).
    const y5 = await E4.peli('Vieja con 5e139b1');
    const H5 = hojas();
    const base5 = { db: E4.db, category: cat4, user: { id: E4.uid }, ...H5, actuando: { current: false }, deshaciendo: { current: false }, avisoRef: { current: null }, loadItems: async () => {} };
    const conGuarda5 = instanciar(extraer(PEL, 'conGuarda', { commit: REF_C }), base5);
    const deshacer5 = instanciar(extraer(PEL, 'deshacerVista', { commit: REF_C }), base5);
    const vista5 = instanciar(extraer(PEL, 'handleVista', { commit: REF_C }), { ...base5, conGuarda: conGuarda5, deshacerVista: deshacer5 });
    await quiet(async () => vista5(await vieja4(y5, 'Mirando')));
    await pausa(3);
    const v5a = await E4.estado(y5);
    await quiet(() => H5.avisos.at(-1).accion.onPress());
    await pausa(3);
    const NADA = { outbox: 0, hoja: T.noDisponible };
    tabla('d. Lista vieja: la defensa `esperado` en «Vista», «Empezar» y «Desmarcar»', [
        { caso: '«Vista» con la fila en Viendo y la BD en Pendiente → 0 escrituras, «No disponible»', esperado: { ...NADA, estado: { titulo: 'Pendiente', series: [], vistas: 0 } }, obtenido: d1 },
        { caso: '«Empezar» con la fila en Pendientes y la BD en Mirando → 0 escrituras, «No disponible»', esperado: { ...NADA, estado: { titulo: 'Mirando', series: ['Mirando'], vistas: 0 } }, obtenido: d2 },
        { caso: '«Desmarcar» con la fila en Vistas y la BD en Pendiente → 0 escrituras, «No disponible»', esperado: { ...NADA, estado: { titulo: 'Pendiente', series: [], vistas: 0 } }, obtenido: d3 },
        { caso: 'sin `esperado`, la fachada actúa como antes (Vista directa)', esperado: { ok: true, estado: { titulo: 'Terminado', series: ['Terminado'], vistas: 1 } }, obtenido: { ok: !!sinEsperado.success, estado: await E4.estado(y1) } },
        { caso: `control negativo: la «Vista» de ${REF_C} sobre la lista vieja sale directa y su «Deshacer» deja el título en Pendiente con la serie borrada`, esperado: { vista: 'Terminado', deshacer: { titulo: 'Pendiente', series: [], vistas: 0 }, borradas: 1 }, obtenido: { vista: v5a.titulo, deshacer: await E4.estado(y5), borradas: (await seriesDe(E4, y5)).borradas } },
    ]);

    // --- e. Serie, anime y lectura: la reconciliación idéntica a 5e139b1 (600 títulos con semilla).
    const E6 = await entorno();
    const catV = E6.ok(await quiet(() => E6.db.addEntertainmentCategory(E6.uid, { name: 'Video semilla', type: 'video', startDate: dia(-5), daysOfWeek: TODOS, frequency: 0, seriesCount: 3, description: null })), 'video').id;
    const catR = E6.ok(await quiet(() => E6.db.addEntertainmentCategory(E6.uid, { name: 'Lectura semilla', type: 'reading', startDate: dia(-5), daysOfWeek: TODOS, frequency: 1, seriesCount: 3, description: null })), 'lectura').id;
    await E6.catPel(); // con una vigente de Películas: no debe cambiar nada para los demás tipos
    const rng = ((a) => () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; })(771612);
    const elegir = (xs) => xs[Math.floor(rng() * xs.length)];
    let difs = 0, escritasAct = 0, escritasV5 = 0;
    for (let ronda = 0; ronda < 30; ronda++) {
        const ids = [];
        for (let i = 0; i < 20; i++) {
            const id = globalThis.crypto.randomUUID();
            const type = elegir(['series', 'anime', 'reading']);
            ids.push(id);
            await crudo(E6, 'INSERT INTO backlog (id, user_id, type, title, status) VALUES (?, ?, ?, ?, ?)', [id, E6.uid, type, `Semilla ${ronda}-${i}`, elegir(['Pendiente', 'Mirando', 'Terminado'])]);
            const n = Math.floor(rng() * 4);
            for (let k = 0; k < n; k++) {
                await crudo(E6, 'INSERT INTO series (id, user_id, category_id, name, status, backlog_id, deleted_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
                    [globalThis.crypto.randomUUID(), E6.uid, type === 'reading' ? catR : catV, `Semilla ${ronda}-${i}`, elegir(['Nueva', 'Mirando', 'Pausado', 'En espera', 'Terminado']), id, rng() < 0.4 ? '2026-12-01T00:00:00.000Z' : null]);
            }
        }
        const ph = ids.map(() => '?').join(', ');
        const antes = await E6.todas(`SELECT id, status FROM backlog WHERE id IN (${ph}) ORDER BY id`, ids);
        const restaurar = async () => { for (const r of antes) await crudo(E6, 'UPDATE backlog SET status = ? WHERE id = ?', [r.status, r.id]); };
        const nAct = await reconciliar(E6);
        const despAct = await E6.todas(`SELECT id, status FROM backlog WHERE id IN (${ph}) ORDER BY id`, ids);
        await restaurar();
        const nV5 = await reconciliarV5(E6);
        const despV5 = await E6.todas(`SELECT id, status FROM backlog WHERE id IN (${ph}) ORDER BY id`, ids);
        escritasAct += nAct; escritasV5 += nV5;
        if (nAct !== nV5 || !igual(despAct, despV5)) difs++;
        await crudo(E6, `UPDATE backlog SET deleted_at = '2026-12-01T00:00:00.000Z' WHERE id IN (${ph})`, ids);
    }
    check(`e. serie, anime y lectura: la reconciliación idéntica a ${REF_C} en 600 títulos con semilla (con una vigente de Películas presente): 0 diferencias; ${escritasAct} escrituras en las dos`,
        difs === 0 && escritasAct === escritasV5 && escritasAct > 0, JSON.stringify({ difs, escritasAct, escritasV5 }));

    // --- h. D6 completa en la pantalla: «Vista» también desde Pendientes.
    tabla('h. movieActions por pestaña (D6 completa)', [
        { caso: 'Pendiente / Mirando / Terminado / null', esperado: [['empezar', 'vista'], ['vista'], ['desmarcar'], []], obtenido: [{ status: 'Pendiente' }, { status: 'Mirando' }, { status: 'Terminado' }, null].map(pel.movieActions) },
        { caso: `control negativo: en ${REF_C} la fila de Pendientes no tiene «Vista»`, esperado: { accion: 'empezar', movieActions: 'undefined' }, obtenido: { accion: pelV5.movieAction({ status: 'Pendiente' }), movieActions: typeof pelV5.movieActions } },
    ]);
    const E5 = await entorno();
    const cat5 = await E5.catPel();
    const P5 = pantalla(E5, cat5);
    const z = await E5.peli('Vista desde Pendientes');
    let m5 = await E5.marcaOutbox();
    await P5.vista(await E5.fila(cat5, z));
    const h1 = { ...(await E5.estado(z)), outbox: await E5.outboxDesde(m5) };
    await P5.deshacer();
    const h2 = { estado: await E5.estado(z), series: await seriesDe(E5, z), vistas: await vistasDe(E5, z) };
    const z2 = await E5.peli('Pendiente vieja');
    await P5.empezar(await E5.fila(cat5, z2));
    m5 = await E5.marcaOutbox();
    const nH = P5.H.registro.length;
    await P5.vista({ ...(await E5.fila(cat5, z2)), status: 'Pendiente' });
    const hojaH = P5.H.registro.slice(nH).find((x) => x.titulo === 'No disponible');
    tabla('h. «Vista» desde Pendientes con las funciones reales de la pantalla', [
        { caso: '«Vista» (directa): título Terminado, 1 serie viva Terminado y 1 fila de historial, en UNA transacción', esperado: { titulo: 'Terminado', series: ['Terminado'], vistas: 1, outbox: { filas: 4, tablas: ['backlog', 'seasons', 'series', 'watch_history'], repetidas: false } }, obtenido: h1 },
        { caso: 'su «Deshacer»: Pendiente, sin serie viva, con 1 serie y 1 fila de historial borradas', esperado: { estado: { titulo: 'Pendiente', series: [], vistas: 0 }, series: { n: 1, vivas: 0, borradas: 1 }, vistas: { vivas: 0, borradas: 1 } }, obtenido: h2 },
        { caso: '`esperado` distinto (la fila en Pendientes, la BD en Mirando) → 0 escrituras y «No disponible»', esperado: { outbox: 0, hoja: T.noDisponible, estado: { titulo: 'Mirando', series: ['Mirando'], vistas: 0 } }, obtenido: { outbox: (await E5.outboxDesde(m5)).filas, hoja: hojaH ? hojaH.mensaje : null, estado: await E5.estado(z2) } },
    ]);

    // --- g. Estáticas con controles negativos.
    const SERc = leer('src/data/repositories/series.ts');
    const cuerpo = (c) => c.slice(c.indexOf('export async function reconcileLinkedTitles'), c.indexOf('// Fase 7.4a: el historial es la fuente de verdad'));
    const usaInput = (c) => /reconcileInput\(\{ type: t\.type, series: t\.series, moviesCategoryId \}\)/.test(cuerpo(c)) && /activeMoviesCategoryId\(userId\)/.test(cuerpo(c));
    check('g. reconcileLinkedTitles pasa cada título por reconcileInput con la vigente (activeMoviesCategoryId); control negativo detectado',
        usaInput(SERc) && !usaInput(SERc.replace('reconcileInput({ type: t.type, series: t.series, moviesCategoryId })', '{ liveStatuses: [], deletedLinked: 0 }')));
    const PCODEc = leer(PEL);
    const pasaEstado = (c) => /db\.startMovie\(item\.id, category\.id, item\.status\)/.test(c) && /db\.markMovieSeen\(item\.id, category\.id, Date\.now\(\), item\.status\)/.test(c) && /db\.unmarkMovie\(item\.id, category\.id, item\.status\)/.test(c)
        && /const acciones = duplicada \? \[\] : movieActions\(item\);/.test(c) && /acciones\.map\(/.test(c);
    check('g. PeliculasScreen: Empezar / Vista / Desmarcar pasan item.status y la fila dibuja movieActions (D6); controles negativos detectados',
        pasaEstado(PCODEc) && !pasaEstado(PCODEc.replace('db.markMovieSeen(item.id, category.id, Date.now(), item.status)', 'db.markMovieSeen(item.id, category.id)')) && !pasaEstado(PCODEc.replace('acciones.map(', 'acciones.slice(0, 1).map(')));
    // 7.7b2 (cambio declarado): compara el par de commits de la corrección (5e139b1..3b8f556) y no el
    // árbol de trabajo, porque la 7.7b2 cambia a propósito src/sync, supabase, migrations.js y src/data/db.
    const REF_C_FIN = '3b8f556';
    const sinDifC = (archivos) => spawnSync('git', ['diff', '--quiet', REF_C, REF_C_FIN, '--', ...archivos], { encoding: 'utf8' }).status === 0;
    const INTACTOS = ['src/sync', 'supabase', 'src/services/migrations.js', 'src/data/db'];
    check(`g. sin cambios entre ${REF_C} y ${REF_C_FIN} en ${INTACTOS.join(', ')} (sin esquema ni SQL); control negativo (app.json sí cambió) detectado`, sinDifC(INTACTOS) && !sinDifC(['app.json']));
}

try { rmSync(WORK, { recursive: true, force: true }); } catch { /* conexiones abiertas en Windows */ }
console.log(fallas === 0 ? `\nFASE 7.7b1: ${total} OK.` : `\n${fallas} de ${total} prueba(s) fallaron.`);
process.exit(fallas === 0 ? 0 : 1);
