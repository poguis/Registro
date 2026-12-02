// Pruebas de la Fase 7.6c: deslizar para marcar en el Registro, con «Deshacer» (I6). Decisiones
// H11–H15 y H24–H28, P1–P8 y los 2 ajustes de la aprobación (guarda contra el doble toque en
// «Deshacer»; una marca a la vez, por ✓ o deslizando, en un envoltorio nuevo marcarConGuarda).
//
// Tablas esperadas ESCRITAS A MANO desde las decisiones. Código real: reglas puras de la fila
// (src/components/filaDeslizableReglas.js), motor (src/entertainment/), la fachada (src/services/db.js)
// sobre BD node:sqlite SINTÉTICAS en un temporal del sistema y las funciones reales de los dos
// Registros (extraídas con scripts/lib/extraer-pantalla.mjs). La equivalencia de DATOS del marcado
// usa el onMarkWatched de 4331f6f (cargado con `git show`). Sin esquema nuevo. Nunca toca un proyecto
// remoto ni datos reales; no imprime filas.
//
// Secciones:
//   1. funciones puras: umbral y captura de la fila (H28), qué filas marcan (H11), undoCheck (P1)
//   2. marca transaccional (H13): una transacción, una entrada de outbox por fila, Nueva → Mirando, el
//      título vinculado, DEV_FAIL_TX sin escribir (P3) y el aviso H24 con «Deshacer»
//   3. equivalencia de datos del marcado con 4331f6f (reemplaza la familia retirada de probar-fase7-3)
//   4. Deshacer exacto (H13, H14, P1) y la revalidación que falla (P2)
//   5. guardas: doble toque en «Deshacer» (ajuste 1) y marcas concurrentes (ajuste 2)
//   6. H14 («Cancelar» no escribe) y H25 (el aviso vigente; salir del Registro lo cierra)
//   7. el aviso con acción (SheetContext, useSheet, Toast)
//   8. comprobaciones estáticas (con controles negativos)
//   9. versión
//
// Cambios declarados de la 7.7a1 (sigue en 30 OK): los textos de lectura (aviso «Leído: capítulo e»,
// «El capítulo cambió…»), la comprobación de onUnmarkWatched normaliza el texto «Ese capítulo…» de
// lectura, y la versión pasa a «al menos 1.4.12 / 26».
//
// Uso: node scripts/probar-fase7-6c.mjs
import { extraer, instanciar as instanciarPantalla } from './lib/extraer-pantalla.mjs'; // antes que test-hooks
import './lib/test-hooks.mjs';
import { rmSync, mkdirSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

process.env.TZ = 'America/Guayaquil';

const { createDevices } = await import('./lib/sync-devices.mjs');
// quiet con contador: el onMarkWatched de 4331f6f no espera su escritura en el camino común (sin
// `await`), así que hay silenciados que se solapan; con el quiet de sync-devices la consola podía
// quedar muda para siempre. Este restaura la consola original cuando termina el último.
const CONSOLA = { log: console.log, error: console.error };
let silenciados = 0;
const quiet = async (fn) => {
    silenciados++;
    console.log = () => {}; console.error = () => {};
    try { return await fn(); } finally { if (--silenciados === 0) { console.log = CONSOLA.log; console.error = CONSOLA.error; } }
};
const { DEV_FLAGS } = await import('../src/services/devFlags.js');
const { LATEST_VERSION } = await import('../src/services/migrations.js');
const utils = await import('../src/services/backlogUtils.js');
const motorCola = await import('../src/entertainment/queue.ts');
const motorDetalle = await import('../src/entertainment/seriesDetail.ts');
const motorDeshacer = await import('../src/entertainment/undo.ts');
const reglas = await import('../src/components/filaDeslizableReglas.js');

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

const REG = { video: 'src/screens/ChapterRegistryScreen.js', reading: 'src/screens/ReadingRegistryScreen.js' };
const HIST = { video: 'watch_history', reading: 'reading_history' };
const REF = '4331f6f'; // 7.6b con sus dos correcciones (antes de la 7.6c)
const WORK = join(tmpdir(), 'registro-pruebas-fase7-6c').replace(/\\/g, '/');
try { rmSync(WORK, { recursive: true, force: true }); } catch { /* archivos abiertos de una ejecución anterior */ }
mkdirSync(WORK, { recursive: true });
const D = createDevices(`${WORK}/disp`);
let nBD = 0;
const UID = '00000000-0000-4000-8000-0000000076c1'; // uid SINTÉTICO
const lbl = (s) => `T${s.current_season}C${s.current_episode}`;
const instanciar = (ext, deps) => instanciarPantalla(ext, { ...utils, ...motorCola, ...motorDetalle, ...deps });

// Hojas (useSheet) que registran; confirm elige la primera acción cuyo texto está en la lista; avisar
// devuelve un id (como el SheetContext real) y guarda el aviso con su acción.
function hojas(eleccion = []) {
    const lista = Array.isArray(eleccion) ? eleccion : [eleccion];
    const registro = [];
    const avisos = [];
    let id = 0;
    return {
        registro, avisos,
        informar: (titulo, mensaje) => { registro.push({ titulo, mensaje }); },
        avisar: ({ titulo, mensaje, accion, duracion } = {}) => { const a = { id: ++id, titulo, mensaje, accion, duracion }; avisos.push(a); registro.push({ titulo, mensaje, aviso: true }); return a.id; },
        confirm: async ({ titulo, mensaje, acciones }) => {
            registro.push({ titulo, mensaje, botones: (acciones || []).map((a) => a.texto) });
            const a = (acciones || []).find((x) => lista.includes(x.texto));
            return a ? a.clave : null;
        },
    };
}

// Entorno: un dispositivo con la app nueva y la cuenta vinculada, con ayudas sobre la fachada.
async function entorno() {
    const dev = await D.newDevice(`bd-${++nBD}`);
    const usar = () => D.use(dev);
    usar();
    const db = new Proxy(dev.svc, { get(t, p) { const v = t[p]; return typeof v === 'function' ? (...a) => { usar(); return v.apply(t, a); } : v; } });
    const r = await quiet(() => db.createLinkedUser(UID, 'prueba@ejemplo.test'));
    if (!r.success) throw new Error('createLinkedUser falló');
    const ok = (res, que) => { if (!res || !res.success) throw new Error(`${que}: ${res && res.error}`); return res; };
    const categoria = async (type) => {
        const res = ok(await db.addEntertainmentCategory(UID, { name: `Cat ${type} ${++nBD}`, type, startDate: '2026-11-01', daysOfWeek: { Monday: 1, Tuesday: 1, Wednesday: 1, Thursday: 1, Friday: 1, Saturday: 1, Sunday: 1 }, frequency: type === 'reading' ? 1 : 0, seriesCount: 10, description: null }), 'cat');
        return (ok(await db.getEntertainmentCategories(UID), 'cats')).categories.find((c) => c.id === res.id);
    };
    const serie = async (cat, name) => {
        const res = ok(await db.getSeriesByCategory(cat.id), 'getSeriesByCategory');
        return res.series.find((s) => s.name === name);
    };
    // Serie por la fachada (una temporada de n capítulos), con vínculo opcional.
    const agregar = async (cat, name, n, link = null) => {
        ok(await quiet(() => db.addSeriesWithSeasons({ category_id: cat.id, name, description: '', status: 'Nueva', current_season: 1, current_episode: 1, total_seasons: 1 },
            [{ season_number: 1, episode_count: n, has_episode_zero: 0 }], link)), 'addSeriesWithSeasons');
        await pausa(3);
        return serie(cat, name);
    };
    let reloj = Date.UTC(2026, 10, 20, 12);
    // Marca los capítulos 1..k (una transacción) y deja el puntero/estado indicados.
    const premarcar = async (type, s, k, final) => {
        if (k <= 0) return;
        const caps = Array.from({ length: k }, (_, i) => ({ season: 1, episode: i + 1 }));
        ok(await quiet(() => db.markEpisodesWatched(s.id, type, caps, final, (reloj += 60000))), 'premarcar');
        await pausa(3);
    };
    const fila = async (s) => ({ ...(await dev.svc.db.getFirstAsync('SELECT current_season, current_episode, status, last_watched_at FROM series WHERE id = ?', [s.id])) });
    const vivas = async (type, s, ep = null) => (await dev.svc.db.getFirstAsync(
        `SELECT COUNT(*) n FROM ${HIST[type]} WHERE series_id = ? AND deleted_at IS NULL${ep ? ' AND season_number = ? AND episode_number = ?' : ''}`, ep ? [s.id, ep.season, ep.episode] : [s.id])).n;
    const marcaOutbox = async () => (await dev.svc.db.getFirstAsync('SELECT COALESCE(MAX(id), 0) m FROM outbox')).m;
    const outboxDesde = async (m) => (await dev.svc.db.getAllAsync('SELECT table_name t, row_id r, COUNT(*) n FROM outbox WHERE id > ? GROUP BY table_name, row_id', [m])).map((x) => ({ ...x }));
    const titulo = async (backlogId) => (await dev.svc.db.getFirstAsync('SELECT status FROM backlog WHERE id = ?', [backlogId])).status;
    return { dev, db, usar, ok, categoria, serie, agregar, premarcar, fila, vivas, marcaOutbox, outboxDesde, titulo };
}

// Cola real del Registro (loadData) en la pestaña de pendientes.
async function registro(E, type, cat) {
    let items = null, raw = null;
    const noop = () => {};
    const cap = { setRawSeries: (v) => { raw = v; }, setItems: (v) => { items = v; }, setLoading: noop, setCurrentCategory: noop, setCounts: noop };
    let loadData;
    if (type === 'video') {
        const calculateGlobalBacklog = instanciar(extraer(REG.video, 'calculateGlobalBacklog'), { setHeaderBacklog: noop, currentCategory: cat });
        loadData = instanciar(extraer(REG.video, 'loadData'), { ...cap, db: E.db, user: { id: UID }, category: cat, tab: 'pending', calculateGlobalBacklog });
    } else {
        loadData = instanciar(extraer(REG.reading, 'loadData'), { ...cap, db: E.db, user: { id: UID }, category: cat, currentTab: 'pending', setBacklogInfo: noop, console });
    }
    await quiet(() => loadData());
    return { items: items || [], raw: raw || [] };
}

// Las funciones reales del Registro (onMarkWatched, marcarConGuarda, deshacerMarca) con su estado:
// las refs de las guardas se comparten como en un render; `fns()` arma las funciones con la cola
// vigente (como el render siguiente de React).
async function pantalla(E, type, cat, eleccion = []) {
    const H = hojas(eleccion);
    const est = { items: [], raw: [], recargas: 0 };
    const refs = { marcando: { current: false }, deshaciendo: { current: false }, avisoRef: { current: null } };
    const recargar = async () => { const r = await registro(E, type, cat); est.items = r.items; est.raw = r.raw; est.recargas++; };
    await recargar();
    const fns = () => {
        const onMarkWatched = instanciar(extraer(REG[type], 'onMarkWatched'), { items: est.items, rawSeries: est.raw, db: E.db, loadData: recargar, ...H });
        const deshacerMarca = instanciar(extraer(REG[type], 'deshacerMarca'), { deshaciendo: refs.deshaciendo, db: E.db, informar: H.informar, loadData: recargar });
        const marcarConGuarda = instanciar(extraer(REG[type], 'marcarConGuarda'), { marcando: refs.marcando, onMarkWatched, avisoRef: refs.avisoRef, avisar: H.avisar, deshacerMarca });
        return { onMarkWatched, deshacerMarca, marcarConGuarda };
    };
    const item = (nombre) => est.items.find((i) => i.seriesName === nombre);
    return { H, est, refs, recargar, fns, item };
}

const LINK = { video: { newTitle: { type: 'series', subtype: null, start_year: null } }, reading: { newTitle: { type: 'reading', subtype: 'comic', start_year: null } } };
const TXT = {
    video: { aviso: (s, e) => `Visto T${s} · C${e}`, falla: 'El capítulo cambió en otra pantalla o con la sincronización. Revisa la lista.' },
    // 7.7a1 (cambio declarado, D3): «Leído: capítulo e» y «El capítulo cambió…» (obras de una sola lista).
    reading: { aviso: (s, e) => (s === 1 ? `Leído: capítulo ${e}` : `Leído: capítulo ${e} de la sección ${s}`), falla: 'El capítulo cambió en otra pantalla o con la sincronización. Revisa la lista.' },
};

// =============================================================================================
seccion('1. Funciones puras: umbral y captura de la fila (H28), qué filas marcan (H11), undoCheck (P1)');
{
    const d = (dx, vx, ancho = 360) => reglas.decidirSuelta({ dx, vx, ancho });
    tabla('decidirSuelta (ancho 360: el 35 % son 126 dp; rápido = vx ≥ 0,8 con dx ≥ 48)', [
        { caso: 'dx 125, lento → vuelve', esperado: 'volver', obtenido: d(125, 0.2) },
        { caso: 'dx 126 (35 %), lento → marca', esperado: 'marcar', obtenido: d(126, 0.2) },
        { caso: 'dx 200 → marca', esperado: 'marcar', obtenido: d(200, 0) },
        { caso: 'dx 60, rápido (vx 1,2) → marca', esperado: 'marcar', obtenido: d(60, 1.2) },
        { caso: 'dx 47, rápido → vuelve (toque nervioso)', esperado: 'volver', obtenido: d(47, 2) },
        { caso: 'dx 100, vx 0,79 → vuelve', esperado: 'volver', obtenido: d(100, 0.79) },
        { caso: 'hacia la izquierda (dx −200) → vuelve', esperado: 'volver', obtenido: d(-200, -2) },
        { caso: 'dx 0 → vuelve', esperado: 'volver', obtenido: d(0, 0) },
        { caso: 'ancho desconocido (0): solo por velocidad', esperado: ['volver', 'marcar'], obtenido: [d(300, 0, 0), d(300, 1, 0)] },
    ]);
    const c = (dx, dy) => reglas.deberiaCapturar({ dx, dy });
    tabla('deberiaCapturar (solo hacia la derecha, dx > 12 y |dx| > 1,5·|dy|)', [
        { caso: 'dx 13, dy 0 → toma', esperado: true, obtenido: c(13, 0) },
        { caso: 'dx 12 → no (umbral)', esperado: false, obtenido: c(12, 0) },
        { caso: 'dx 30, dy 20 → no (30 no supera 1,5·20)', esperado: false, obtenido: c(30, 20) },
        { caso: 'dx 31, dy 20 → toma', esperado: true, obtenido: c(31, 20) },
        { caso: 'vertical (dx 5, dy 40) → no (la lista se mueve)', esperado: false, obtenido: c(5, 40) },
        { caso: 'hacia la izquierda (dx −40) → no', esperado: false, obtenido: c(-40, 0) },
        { caso: 'desplazamiento: solo hacia la derecha', esperado: [0, 0, 50], obtenido: [reglas.desplazamiento(-30), reglas.desplazamiento(undefined), reglas.desplazamiento(50)] },
    ]);
    // H11: la cola con dos series; solo la primera pendiente de cada serie marca.
    const wl = [
        { s_id: 'a', s_name: 'A', status: 'Mirando', current_season: 1, current_episode: 2, watched_count: 1, interleave_offset: 0, sort_order: 1, seasons: [{ season_number: 1, episode_count: 3 }] },
        { s_id: 'b', s_name: 'B', status: 'Nueva', current_season: 1, current_episode: 1, watched_count: 0, interleave_offset: 1, sort_order: 2, seasons: [{ season_number: 1, episode_count: 2 }] },
    ];
    const cola = motorCola.buildQueue(wl);
    const dec = (nombre, e) => { const it = cola.find((i) => i.seriesName === nombre && i.episode === e); const r = motorCola.decideMarkWatched(it, cola, wl); return r.kind === 'advance' ? `marca${r.isFinal ? ' (último)' : ''} → T${r.next.season}C${r.next.episode}` : r.kind === 'outOfOrder' ? `orden incorrecto (primero T${r.first.season}C${r.first.episode})` : r.kind; };
    tabla('qué filas marcan al deslizar (H11, decideMarkWatched)', [
        { caso: 'A·C2 (primera de A)', esperado: 'marca → T1C3', obtenido: dec('A', 2) },
        { caso: 'A·C3 (segunda de A)', esperado: 'orden incorrecto (primero T1C2)', obtenido: dec('A', 3) },
        { caso: 'B·C1 (primera de B)', esperado: 'marca → T1C2', obtenido: dec('B', 1) },
        { caso: 'B·C2 (segunda de B)', esperado: 'orden incorrecto (primero T1C1)', obtenido: dec('B', 2) },
    ]);
    const after = { current_season: 1, current_episode: 3, status: 'Mirando', last_watched_at: 5000 };
    const undo = { historyIds: ['h1'], episode: { season: 1, episode: 2 }, before: { current_season: 1, current_episode: 2, status: 'Mirando', last_watched_at: 1000 }, after };
    const u = (cambios, latestId = 'h1', serie = { ...after }) => motorDeshacer.undoCheck({ undo, serie: serie && { ...serie, ...cambios }, latestId });
    tabla('undoCheck (P1: la serie como la dejó la marca y la fila creada como la más reciente viva)', [
        { caso: 'todo igual → ok', esperado: 'ok', obtenido: u({}) },
        { caso: 'serie borrada → serieNoEsta', esperado: 'serieNoEsta', obtenido: motorDeshacer.undoCheck({ undo, serie: null, latestId: 'h1' }) },
        { caso: 'otro puntero → serieCambio', esperado: 'serieCambio', obtenido: u({ current_episode: 4 }) },
        { caso: 'otro estado → serieCambio', esperado: 'serieCambio', obtenido: u({ status: 'Terminado' }) },
        { caso: 'otro last_watched_at → serieCambio', esperado: 'serieCambio', obtenido: u({ last_watched_at: 9999 }) },
        { caso: 'otra fila más reciente → filaCambio', esperado: 'filaCambio', obtenido: u({}, 'h2') },
        { caso: 'la fila ya no está → filaCambio', esperado: 'filaCambio', obtenido: u({}, null) },
        { caso: 'sin ficha → filaCambio', esperado: 'filaCambio', obtenido: motorDeshacer.undoCheck({ undo: null, serie: after, latestId: 'h1' }) },
    ]);
}

// =============================================================================================
seccion('2. Marca transaccional (H13), el título vinculado, DEV_FAIL_TX (P3) y el aviso H24');
{
    const filas = [], vinc = [], fallos = [], avisos = [];
    for (const type of ['video', 'reading']) {
        // Nueva → Mirando: una fila de historial y la serie, una entrada de outbox cada una.
        {
            const E = await entorno();
            const cat = await E.categoria(type);
            const s = await E.agregar(cat, 'N', 3);
            const P = await pantalla(E, type, cat);
            const m = await E.marcaOutbox();
            const marco = await quiet(() => P.fns().marcarConGuarda(P.item('N')));
            const entradas = await E.outboxDesde(m);
            const S = await E.fila(s);
            filas.push({
                caso: `${type}: Nueva, deslizar/✓ en T1C1`,
                esperado: { marco: true, status: 'Mirando', puntero: 'T1C2', vivas: 1, outbox: { [HIST[type]]: 1, series: 1 }, unaPorFila: true },
                obtenido: { marco, status: S.status, puntero: lbl(S), vivas: await E.vivas(type, s), outbox: { [HIST[type]]: entradas.filter((x) => x.t === HIST[type]).length, series: entradas.filter((x) => x.t === 'series').length }, unaPorFila: entradas.every((x) => x.n === 1) },
            });
            const a = P.H.avisos[0];
            avisos.push({
                caso: `${type}: aviso H24`,
                esperado: { titulo: TXT[type].aviso(1, 1), mensaje: 'N', accion: 'Deshacer', duracion: 6000, avisos: 1 },
                obtenido: { titulo: a && a.titulo, mensaje: a && a.mensaje, accion: a && a.accion && a.accion.texto, duracion: a && a.duracion, avisos: P.H.avisos.length },
            });
        }
        // El título vinculado: el último capítulo con «Terminado» → el título pasa a Terminado en la misma transacción.
        {
            const E = await entorno();
            const cat = await E.categoria(type);
            const s = await E.agregar(cat, 'V', 2, LINK[type]);
            await E.premarcar(type, s, 1, { season: 1, episode: 2, status: 'Mirando' });
            const P = await pantalla(E, type, cat, ['Terminado']);
            const m = await E.marcaOutbox();
            await quiet(() => P.fns().marcarConGuarda(P.item('V')));
            const entradas = await E.outboxDesde(m);
            vinc.push({
                caso: `${type}: vinculada, último capítulo → Terminado`,
                esperado: { serie: 'Terminado', titulo: 'Terminado', outbox: [`backlog:${s.backlog_id}`, `series:${s.id}`] },
                obtenido: { serie: (await E.fila(s)).status, titulo: await E.titulo(s.backlog_id), outbox: entradas.filter((x) => x.t !== HIST[type]).map((x) => `${x.t}:${x.r}`).sort() },
            });
        }
        // DEV_FAIL_TX: no escribe nada, sale P3 y la función devuelve false.
        {
            const E = await entorno();
            const cat = await E.categoria(type);
            const s = await E.agregar(cat, 'F', 3);
            const P = await pantalla(E, type, cat);
            const m = await E.marcaOutbox();
            const antes = await E.fila(s);
            DEV_FLAGS.DEV_FAIL_TX = true;
            const marco = await quiet(() => P.fns().marcarConGuarda(P.item('F')));
            DEV_FLAGS.DEV_FAIL_TX = false;
            fallos.push({
                caso: `${type}: la transacción falla`,
                esperado: { marco: false, hojas: [{ titulo: 'Error', mensaje: 'No se pudo marcar' }], serie: antes, vivas: 0, outbox: 0, avisos: 0 },
                obtenido: { marco, hojas: P.H.registro, serie: await E.fila(s), vivas: await E.vivas(type, s), outbox: (await E.outboxDesde(m)).length, avisos: P.H.avisos.length },
            });
        }
    }
    tabla('marca transaccional: Nueva → Mirando, una fila de historial y la serie, una entrada de outbox por fila', filas);
    tabla('el título vinculado se refleja en la misma transacción', vinc);
    tabla('DEV_FAIL_TX: nada escrito, «No se pudo marcar», devuelve false y sin aviso (P3)', fallos);
    tabla('aviso H24: «Visto T · C» / «Leído Parte · Tomo», el nombre, «Deshacer» y ~6 s', avisos);
}

// =============================================================================================
seccion(`3. Equivalencia de datos del marcado con ${REF} (casos generados)`);
{
    function mulberry32(a) { return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
    const CASOS = 8;
    const ELECCION = ['En espera', 'Terminado', 'Cancelar'];
    let comparados = 0, diferencia = null;
    for (const type of ['video', 'reading']) {
        const rng = mulberry32(0x76c ^ (type === 'video' ? 0 : 0x5eed));
        for (let i = 0; i < CASOS && !diferencia; i++) {
            const nSeries = 1 + Math.floor(rng() * 3);
            const series = Array.from({ length: nSeries }, (_, k) => { const n = 2 + Math.floor(rng() * 3); return { name: `S${k}`, n, k: Math.floor(rng() * n) }; });
            const eleccion = ELECCION[Math.floor(rng() * 3)];
            const pick = rng();
            const resultado = async (viejo) => {
                const E = await entorno();
                const cat = await E.categoria(type);
                const creadas = [];
                for (const s of series) { const r = await E.agregar(cat, s.name, s.n); await E.premarcar(type, r, s.k, { season: 1, episode: s.k + 1, status: 'Mirando' }); creadas.push(r); }
                const P = await pantalla(E, type, cat, [eleccion]);
                if (P.est.items.length === 0) return null;
                const item = P.est.items[Math.floor(pick * P.est.items.length)];
                const fn = viejo
                    ? instanciar(extraer(REG[type], 'onMarkWatched', { commit: REF }), { items: P.est.items, rawSeries: P.est.raw, db: E.db, loadData: P.recargar, ...P.H })
                    : P.fns().onMarkWatched;
                const m = await E.marcaOutbox();
                const recargasAntes = P.est.recargas;
                await quiet(() => fn(item));
                // El camino viejo no espera su escritura: se espera su recarga (o ~0,6 s si no hubo marca).
                for (let t = 0; t < 30 && P.est.recargas === recargasAntes; t++) await pausa(20);
                await pausa(5);
                const estado = [];
                for (const r of creadas) {
                    const f = await E.fila(r);
                    const hist = (await E.dev.svc.db.getAllAsync(`SELECT season_number s, episode_number e FROM ${HIST[type]} WHERE series_id = ? AND deleted_at IS NULL ORDER BY season_number, episode_number`, [r.id])).map((x) => `${x.s}.${x.e}`);
                    estado.push({ nombre: r.name, status: f.status, puntero: lbl(f), hist });
                }
                const entradas = await E.outboxDesde(m);
                const porTabla = {};
                for (const x of entradas) porTabla[x.t] = (porTabla[x.t] || 0) + 1;
                return { estado, outbox: porTabla, hojas: P.H.registro.map((h) => h.titulo) };
            };
            const a = await resultado(true);
            const b = await resultado(false);
            comparados++;
            if (!igual(a, b)) diferencia = { type, i, a, b };
        }
    }
    check(`onMarkWatched nuevo = ${REF} en los datos (historial vivo, puntero, estado, outbox por tabla y hojas) en ${comparados} casos generados (video + lectura)`,
        !diferencia && comparados === 2 * CASOS, diferencia ? JSON.stringify(diferencia).slice(0, 900) : '');
}

// =============================================================================================
seccion('4. Deshacer exacto (H13, H14, P1) y la revalidación que falla (P2)');
{
    const filas = [], solo = [], outb = [], malas = [];
    for (const type of ['video', 'reading']) {
        // Mirando: vuelve el puntero, el estado y last_watched_at; la fila creada queda borrada.
        const escenario = async (nombre, n, k, final, eleccion = []) => {
            const E = await entorno();
            const cat = await E.categoria(type);
            const s = await E.agregar(cat, nombre, n, eleccion.length ? LINK[type] : null);
            if (k > 0) await E.premarcar(type, s, k, final);
            return { E, cat, s };
        };
        const deshacer = async ({ E, cat, s }, nombre, eleccion = []) => {
            const antes = await E.fila(s);
            const vivasAntes = await E.vivas(type, s);
            const P = await pantalla(E, type, cat, eleccion);
            await quiet(() => P.fns().marcarConGuarda(P.item(nombre)));
            const tras = await E.fila(s);
            const aviso = P.H.avisos[P.H.avisos.length - 1];
            await quiet(() => aviso.accion.onPress());
            await pausa(3);
            return { antes, tras, despues: await E.fila(s), vivasAntes, vivas: await E.vivas(type, s), hojas: P.H.registro.filter((h) => !h.aviso && !h.botones), P };
        };
        {
            const esc = await escenario('M', 4, 1, { season: 1, episode: 2, status: 'Mirando' });
            const r = await deshacer(esc, 'M');
            filas.push({ caso: `${type}: Mirando en T1C2`, esperado: { tras: 'T1C3', restaurado: true, vivas: [1, 1], hojas: [] }, obtenido: { tras: lbl(r.tras), restaurado: igual(r.despues, r.antes), vivas: [r.vivasAntes, r.vivas], hojas: r.hojas } });
        }
        {
            const esc = await escenario('N', 3, 0, null);
            const r = await deshacer(esc, 'N');
            filas.push({ caso: `${type}: Nueva sin vistos`, esperado: { tras: 'Mirando', restaurado: true, estado: 'Nueva', vivas: [0, 0], hojas: [] }, obtenido: { tras: r.tras.status, restaurado: igual(r.despues, r.antes), estado: r.despues.status, vivas: [r.vivasAntes, r.vivas], hojas: r.hojas } });
        }
        {
            // Nueva tras «Volver a ver» con vistos viejos del mismo capítulo: la fila vieja queda.
            const esc = await escenario('R', 2, 2, { season: 1, episode: 2, status: 'Terminado' });
            esc.E.ok(await quiet(() => esc.E.db.resumeSeries(esc.s.id, { mode: 'rewatch', pointer: { season: 1, episode: 1 }, interleaveOffset: 0 })), 'resumeSeries');
            await pausa(3);
            const r = await deshacer(esc, 'R');
            filas.push({ caso: `${type}: Nueva tras «Volver a ver» (T1C1 visto en la vuelta anterior)`, esperado: { restaurado: true, estado: 'Nueva', viejasDeC1: 1, vivas: [2, 2], hojas: [] }, obtenido: { restaurado: igual(r.despues, r.antes), estado: r.despues.status, viejasDeC1: await esc.E.vivas(type, esc.s, { season: 1, episode: 1 }), vivas: [r.vivasAntes, r.vivas], hojas: r.hojas } });
        }
        for (const eleccion of ['En espera', 'Terminado']) {
            const esc = await escenario('V', 2, 1, { season: 1, episode: 2, status: 'Mirando' }, [eleccion]);
            const r = await deshacer(esc, 'V', [eleccion]);
            filas.push({ caso: `${type}: vinculada, último capítulo → ${eleccion} y Deshacer`, esperado: { tras: eleccion, restaurado: true, estado: 'Mirando', titulo: 'Mirando', hojas: [] }, obtenido: { tras: r.tras.status, restaurado: igual(r.despues, r.antes), estado: r.despues.status, titulo: await esc.E.titulo(esc.s.backlog_id), hojas: r.hojas } });
        }
        // Solo la fila creada: una fila del mismo capítulo de otra vuelta sigue viva; outbox del deshacer.
        {
            const esc = await escenario('O', 3, 1, { season: 1, episode: 2, status: 'Mirando' });
            const P = await pantalla(esc.E, type, esc.cat);
            await quiet(() => P.fns().marcarConGuarda(P.item('O')));
            const undo = P.H.avisos[0] && P.H.avisos[0].accion;
            const creada = (await esc.E.dev.svc.db.getFirstAsync(`SELECT id FROM ${HIST[type]} WHERE series_id = ? AND season_number = 1 AND episode_number = 2 AND deleted_at IS NULL`, [esc.s.id])).id;
            const m = await esc.E.marcaOutbox();
            await quiet(() => undo.onPress());
            const entradas = await esc.E.outboxDesde(m);
            solo.push({ caso: `${type}: se borra solo la fila creada (T1C2); la de T1C1 sigue`, esperado: { creadaBorrada: true, c1: 1 }, obtenido: { creadaBorrada: (await esc.E.dev.svc.db.getFirstAsync(`SELECT deleted_at FROM ${HIST[type]} WHERE id = ?`, [creada])).deleted_at !== null, c1: await esc.E.vivas(type, esc.s, { season: 1, episode: 1 }) } });
            outb.push({ caso: `${type}: outbox del deshacer`, esperado: [`${HIST[type]}:${creada}`, `series:${esc.s.id}`].sort(), obtenido: entradas.map((x) => `${x.t}:${x.r}`).sort() });
        }
        // La revalidación falla: no escribe nada y sale P2.
        for (const caso of ['otra escritura de la serie', 'otra fila más reciente del capítulo', 'la serie se borró']) {
            const esc = await escenario('X', 4, 1, { season: 1, episode: 2, status: 'Mirando' });
            const P = await pantalla(esc.E, type, esc.cat);
            await quiet(() => P.fns().marcarConGuarda(P.item('X')));
            const accion = P.H.avisos[0].accion;
            if (caso === 'otra escritura de la serie') await quiet(() => esc.E.db.updateSeriesProgress(esc.s.id, 1, 4, 'Mirando'));
            if (caso === 'otra fila más reciente del capítulo') await quiet(() => esc.E.db.markEpisodesWatched(esc.s.id, type, [{ season: 1, episode: 2 }], { season: 1, episode: 3, status: 'Mirando' }, Date.UTC(2027, 0, 1)));
            if (caso === 'la serie se borró') await quiet(() => esc.E.db.deleteSeries(esc.s.id));
            await pausa(3);
            const antes = await esc.E.fila(esc.s);
            const vivas = await esc.E.dev.svc.db.getFirstAsync(`SELECT COUNT(*) n FROM ${HIST[type]} WHERE series_id = ? AND deleted_at IS NULL`, [esc.s.id]);
            const m = await esc.E.marcaOutbox();
            await quiet(() => accion.onPress());
            malas.push({
                caso: `${type}: ${caso}`,
                esperado: { escrituras: 0, serie: antes, vivas: vivas.n, hojas: [{ titulo: 'No se pudo deshacer', mensaje: TXT[type].falla }] },
                obtenido: { escrituras: (await esc.E.outboxDesde(m)).length, serie: await esc.E.fila(esc.s), vivas: (await esc.E.dev.svc.db.getFirstAsync(`SELECT COUNT(*) n FROM ${HIST[type]} WHERE series_id = ? AND deleted_at IS NULL`, [esc.s.id])).n, hojas: P.H.registro.filter((h) => !h.aviso && !h.botones) },
            });
        }
    }
    tabla('Deshacer restaura fila, puntero, estado y last_watched_at exactos (Mirando, Nueva, Nueva tras «Volver a ver», último capítulo con En espera / Terminado y el título vinculado)', filas);
    tabla('Deshacer borra SOLO la fila creada (las de otras vueltas y capítulos quedan)', solo);
    tabla('Deshacer: una entrada de outbox por fila (la fila de historial y la serie)', outb);
    tabla('revalidación que falla: no escribe nada y sale «No se pudo deshacer» (P2)', malas);
}

// =============================================================================================
seccion('5. Guardas: doble toque en «Deshacer» (ajuste 1) y marcas concurrentes (ajuste 2)');
{
    const doble = [], negDoble = [], conc = [], durante = [], negConc = [];
    for (const type of ['video', 'reading']) {
        // Ajuste 1: dos llamadas a deshacerMarca en el mismo cuadro → una escritura, sin «No se pudo deshacer».
        {
            const E = await entorno();
            const cat = await E.categoria(type);
            const s = await E.agregar(cat, 'D', 4);
            await E.premarcar(type, s, 1, { season: 1, episode: 2, status: 'Mirando' });
            const antes = await E.fila(s);
            const P = await pantalla(E, type, cat);
            await quiet(() => P.fns().marcarConGuarda(P.item('D')));
            const undo = P.H.avisos[0].accion;
            const m = await E.marcaOutbox();
            await quiet(() => Promise.all([undo.onPress(), undo.onPress()]));
            const entradas = await E.outboxDesde(m);
            doble.push({ caso: `${type}: dos «Deshacer» en el mismo cuadro`, esperado: { escrituras: 2, restaurado: true, hojas: [] }, obtenido: { escrituras: entradas.length, restaurado: igual(await E.fila(s), antes), hojas: P.H.registro.filter((h) => !h.aviso && !h.botones) } });
            // Control negativo sin la guarda: la fachada dos veces → la segunda no cuadra (saldría el error).
            const P2 = await pantalla(E, type, cat);
            const r = await quiet(() => P2.fns().onMarkWatched(P2.item('D')));
            const token = r;
            const [x, y] = await quiet(() => Promise.all([E.db.undoMarkWatched(s.id, type, token), E.db.undoMarkWatched(s.id, type, token)]));
            negDoble.push({ caso: `${type}: sin la guarda, la segunda llamada falla`, esperado: [true, false], obtenido: [x.success, y.success] });
        }
        // Ajuste 2: dos marcas en el mismo cuadro sobre la misma fila → una fila de historial, el puntero avanza uno.
        {
            const E = await entorno();
            const cat = await E.categoria(type);
            const s = await E.agregar(cat, 'C', 4);
            await E.premarcar(type, s, 1, { season: 1, episode: 2, status: 'Mirando' });
            const P = await pantalla(E, type, cat);
            const { marcarConGuarda } = P.fns();
            const it = P.item('C');
            const [a, b] = await quiet(() => Promise.all([marcarConGuarda(it), marcarConGuarda(it)]));
            conc.push({ caso: `${type}: dos toques en ✓ (o ✓ + deslizar) sobre T1C2`, esperado: { marcas: [true, false], vivas: 2, puntero: 'T1C3', hojas: [], avisos: 1 }, obtenido: { marcas: [a, b], vivas: await E.vivas(type, s), puntero: lbl(await E.fila(s)), hojas: P.H.registro.filter((h) => !h.aviso && !h.botones), avisos: P.H.avisos.length } });
        }
        // Otra fila durante la primera marca → ignorada, sin aviso.
        {
            const E = await entorno();
            const cat = await E.categoria(type);
            const s1 = await E.agregar(cat, 'A', 3);
            const s2 = await E.agregar(cat, 'B', 3);
            const P = await pantalla(E, type, cat);
            const { marcarConGuarda } = P.fns();
            const primera = marcarConGuarda(P.item('A'));
            const segunda = await marcarConGuarda(P.item('B'));
            const r1 = await quiet(() => primera);
            durante.push({ caso: `${type}: B mientras A se marca`, esperado: { a: true, b: false, vivas: [1, 0], hojas: [], avisos: 1 }, obtenido: { a: r1, b: segunda, vivas: [await E.vivas(type, s1), await E.vivas(type, s2)], hojas: P.H.registro.filter((h) => !h.aviso && !h.botones), avisos: P.H.avisos.length } });
        }
        // Control negativo sin la guarda: onMarkWatched dos veces en el mismo cuadro → dos filas del mismo capítulo.
        {
            const E = await entorno();
            const cat = await E.categoria(type);
            const s = await E.agregar(cat, 'G', 4);
            const P = await pantalla(E, type, cat);
            const { onMarkWatched } = P.fns();
            const it = P.item('G');
            await quiet(() => Promise.all([onMarkWatched(it), onMarkWatched(it)]));
            negConc.push({ caso: `${type}: sin la guarda`, esperado: 2, obtenido: await E.vivas(type, s, { season: 1, episode: 1 }) });
        }
    }
    tabla('ajuste 1: dos «Deshacer» en el mismo cuadro → una sola escritura (fila + serie) y ningún «No se pudo deshacer»', doble);
    tabla('ajuste 1, control negativo: sin la guarda la segunda llamada no cuadra', negDoble);
    tabla('ajuste 2: dos marcas en el mismo cuadro sobre la misma fila → una fila de historial y el puntero avanza uno', conc);
    tabla('ajuste 2: otra fila durante la primera marca → ignorada, sin aviso ni «Orden incorrecto»', durante);
    tabla('ajuste 2, control negativo: sin la guarda, dos filas del mismo capítulo', negConc);
}

// =============================================================================================
seccion('6. H14 («Cancelar» en la hoja del último capítulo) y H25 (el aviso vigente)');
{
    const filas = [], reemplazo = [];
    for (const type of ['video', 'reading']) {
        const E = await entorno();
        const cat = await E.categoria(type);
        const s = await E.agregar(cat, 'U', 2);
        await E.premarcar(type, s, 1, { season: 1, episode: 2, status: 'Mirando' });
        const P = await pantalla(E, type, cat, ['Cancelar']);
        const antes = await E.fila(s);
        const m = await E.marcaOutbox();
        const r = await quiet(() => P.fns().marcarConGuarda(P.item('U')));
        filas.push({ caso: `${type}: último capítulo → «Cancelar»`, esperado: { marco: false, hoja: '¡Completada!', escrituras: 0, serie: antes, avisos: 0 }, obtenido: { marco: r, hoja: (P.H.registro.find((h) => h.botones) || {}).titulo, escrituras: (await E.outboxDesde(m)).length, serie: await E.fila(s), avisos: P.H.avisos.length } });
        // Un segundo marcado reemplaza al primero: el aviso vigente (avisoRef) es el del segundo.
        const E2 = await entorno();
        const cat2 = await E2.categoria(type);
        await E2.agregar(cat2, 'P', 3);
        await E2.agregar(cat2, 'Q', 3);
        const P2 = await pantalla(E2, type, cat2);
        await quiet(() => P2.fns().marcarConGuarda(P2.item('P')));
        await quiet(() => P2.fns().marcarConGuarda(P2.item('Q')));
        reemplazo.push({ caso: `${type}: P y después Q`, esperado: { avisos: 2, vigente: P2.H.avisos[1] && P2.H.avisos[1].id, mensaje: 'Q' }, obtenido: { avisos: P2.H.avisos.length, vigente: P2.refs.avisoRef.current, mensaje: (P2.H.avisos.find((a) => a.id === P2.refs.avisoRef.current) || {}).mensaje } });
    }
    tabla('H14: «Cancelar» en la hoja del último capítulo no escribe nada, devuelve false y no avisa', filas);
    tabla('H25: un segundo marcado reemplaza al aviso (el vigente es el último; el SheetContext muestra uno solo)', reemplazo);
    const efectoOk = (s) => /useEffect\(\(\) => \(\) => \{ if \(avisoRef\.current\) cerrarAviso\(avisoRef\.current\); \}, \[\]\);/.test(s)
        && (s.match(/cerrarAviso\(/g) || []).length === 1 && /const \{ confirm, informar, avisar, cerrarAviso \} = useSheet\(\);/.test(s);
    const src = { video: leer(REG.video), reading: leer(REG.reading) };
    check('H25: salir del Registro cierra el aviso (efecto de desmonte con [] y cerrarAviso con el id de avisar); cambiar de pestaña no lo cierra (ningún otro cerrarAviso); control negativo detectado',
        efectoOk(src.video) && efectoOk(src.reading) && !efectoOk(src.video.replace('}, []);\n', '}, [tab]);\n')));
}

// =============================================================================================
seccion('7. El aviso con acción (SheetContext, useSheet, Toast)');
{
    const ctx = leer('src/contexts/SheetContext.js');
    const hook = leer('src/hooks/useSheet.js');
    const toast = leer('src/components/Toast.js');
    const ctxOk = (s) => /const id = \+\+siguienteId;\s*setAviso\(\{ id, titulo, mensaje, accion, duracion \}\);\s*return id;/.test(s)
        && /setAviso\(\(a\) => \(a && a\.id === id \? null : a\)\);/.test(s) && /cerrarAviso: ocultarAviso/.test(s) && /useState\(null\)/.test(s);
    check('avisar guarda UN aviso (el nuevo reemplaza al anterior) y devuelve su id; cerrarAviso(id) cierra solo ese; useSheet expone cerrarAviso; control negativo detectado',
        ctxOk(ctx) && /cerrarAviso: ctx\.cerrarAviso/.test(hook) && !ctxOk(ctx.replace('return id;', '')));
    const ref = spawnSync('git', ['show', `${REF}:src/components/Toast.js`], { encoding: 'utf8' }).stdout || '';
    const sinAccion = (s) => { const i = s.indexOf('if (!aviso) return null;'); return s.slice(i, s.indexOf('{aviso.accion ? (', i)); };
    const toastOk = (s) => /onPress=\{\(\) => \{ onOcultar\(aviso\.id\); aviso\.accion\.onPress\(\); \}\}/.test(s) && /accion: \{[^}]*minHeight: 44/.test(s) && /aviso\.duracion \|\| 3000/.test(s);
    check(`Toast: la rama sin acción es idéntica a ${REF} (los avisos del resto de la app no cambian); la acción cierra el aviso ANTES de correr y mide al menos 44; control negativo detectado`,
        ref.length > 0 && sinAccion(toast).length > 0 && sinAccion(toast) === sinAccion(ref) && toastOk(toast) && !toastOk(ref));
}

// =============================================================================================
seccion('8. Comprobaciones estáticas (con controles negativos)');
{
    const archivos = (dir) => readdirSync(dir).flatMap((f) => { const p = `${dir}/${f}`; return statSync(p).isDirectory() ? archivos(p) : /\.(js|jsx|ts|tsx)$/.test(f) ? [p] : []; });
    const sinComentarios = (c) => c.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/[^\n]*/g, '$1');
    const SRC = Object.fromEntries(archivos('src').map((f) => [f, leer(f)]));
    const conPan = (fuentes) => Object.entries(fuentes).filter(([, c]) => /\bPanResponder\b/.test(sinComentarios(c))).map(([f]) => f);
    check('PanResponder solo en src/components/FilaDeslizable.js (H15); control negativo (PanResponder sembrado en otro archivo) detectado',
        igual(conPan(SRC), ['src/components/FilaDeslizable.js']) && conPan({ ...SRC, 'src/screens/Otra.js': "import { PanResponder } from 'react-native';" }).length === 2);
    const pkg = JSON.parse(leer('package.json'));
    const pkgRef = JSON.parse(spawnSync('git', ['show', `${REF}:package.json`], { encoding: 'utf8' }).stdout || '{}');
    const prohibido = /react-native-gesture-handler|react-native-reanimated|react-native-pager-view|\bVibration\b|VIBRATE/;
    const limpio = (fuentes) => Object.values(fuentes).every((c) => !prohibido.test(sinComentarios(c)));
    check(`sin gesture-handler, reanimated, pager-view ni vibración (H27) en src/ y app.json; dependencias de package.json iguales a ${REF}; control negativo detectado`,
        limpio(SRC) && !prohibido.test(leer('app.json')) && igual(pkg.dependencies, pkgRef.dependencies) && igual(pkg.devDependencies, pkgRef.devDependencies)
        && !limpio({ 'x.js': "import { Vibration } from 'react-native';" }));
    const filaOk = (s, watched) => (s.match(/<FilaDeslizable\b/g) || []).length === 1
        && new RegExp(`if \\(${watched}\\) return tarjeta;\\s*return \\(\\s*<FilaDeslizable`).test(s)
        && /onCompletar=\{\(\) => marcarConGuarda\(item\)\}/.test(s) && /onPress=\{\(\) => marcarConGuarda\(item\)\}/.test(s) && !/onPress=\{\(\) => onMarkWatched\(item\)\}/.test(s);
    const src = { video: leer(REG.video), reading: leer(REG.reading) };
    const usos = Object.keys(SRC).filter((f) => /<FilaDeslizable\b/.test(sinComentarios(SRC[f])));
    check('la fila deslizable solo en las filas de Pendientes de los dos Registros (Vistos / Leídos sin envolver); el ✓ y el deslizar pasan por marcarConGuarda; control negativo detectado',
        filaOk(src.video, 'isW') && filaOk(src.reading, 'isWatched') && igual(usos.sort(), [REG.video, REG.reading].sort())
        && !filaOk(src.video.replace('onPress={() => marcarConGuarda(item)}', 'onPress={() => onMarkWatched(item)}'), 'isW'));
    const fn = (s, n) => { const i = s.indexOf(`const ${n} = `); if (i < 0) return ''; const j = s.indexOf('\n    const ', i + 1); return s.slice(i, j).replace(/\s+/g, ' '); };
    const refReg = Object.fromEntries(['video', 'reading'].map((t) => [t, spawnSync('git', ['show', `${REF}:${REG[t]}`], { encoding: 'utf8' }).stdout || '']));
    // 7.7a1 (cambio declarado, D3): en lectura solo cambia el texto «Ese tomo…» → «Ese capítulo…»; se
    // normaliza ese texto y el resto tiene que seguir idéntico.
    // (también la palabra del comentario de P4: «solo un capítulo de la vuelta actual»).
    const normalTexto = (t, x) => (t === 'reading' ? x.replace('Ese capítulo es de una vuelta anterior y se conserva.', 'Ese tomo es de una vuelta anterior y se conserva.').replace('solo un capítulo de la vuelta actual', 'solo un tomo de la vuelta actual') : x);
    check(`la ✕ de Vistos / Leídos (onUnmarkWatched) idéntica a ${REF} en los dos Registros (H26: sin «Deshacer»; en lectura, salvo el texto «capítulo» de la 7.7a1); control negativo detectado`,
        ['video', 'reading'].every((t) => fn(src[t], 'onUnmarkWatched').length > 0 && normalTexto(t, fn(src[t], 'onUnmarkWatched')) === fn(refReg[t], 'onUnmarkWatched'))
        && fn(src.video.replace("informar('Vuelta anterior'", "avisar('Vuelta anterior'"), 'onUnmarkWatched') !== fn(refReg.video, 'onUnmarkWatched'));
    // 7.7a2 (cambio declarado): la 7.7a2 sí cambia el esquema (migración local 10 y la 9 de Supabase),
    // así que la comprobación pasa a ser sobre el commit de la 7.6c: 4331f6f..2b1703d sin cambios en
    // esas carpetas, y la 7.6c dejó LATEST_VERSION en 9 y 8 migraciones de Supabase.
    const nMig = (spawnSync('git', ['ls-tree', '--name-only', '2b1703d', 'supabase/migrations/'], { encoding: 'utf8' }).stdout || '').split('\n').filter((x) => x.endsWith('.sql')).length;
    const uv76c = Number((/version:\s*(\d+),\s*\n\s*description:[^\n]*\n\s*requiresBackup[^\n]*\n\s*up: migration\d+,\s*\n\s*\},\s*\n\];/.exec(spawnSync('git', ['show', '2b1703d:src/services/migrations.js'], { encoding: 'utf8' }).stdout || '') || [])[1]);
    const sinDif = spawnSync('git', ['diff', '--quiet', REF, '2b1703d', '--', 'supabase', 'src/sync', 'src/data/db', 'src/services/migrations.js'], { encoding: 'utf8' }).status === 0;
    const esquemaOk = (uv, n, d) => uv === 9 && n === 8 && d;
    check(`sin esquema en la 7.6c: LATEST_VERSION ${uv76c} y ${nMig} migraciones de Supabase en 2b1703d, y nada cambiado en supabase/, src/sync, src/data/db ni migrations.js entre ${REF} y 2b1703d; control negativo detectado`,
        esquemaOk(uv76c, nMig, sinDif) && !esquemaOk(10, nMig, sinDif));
    const FILA = leer('src/components/FilaDeslizable.js');
    const gestoOk = (f, s1, s2) => /onPanResponderTerminationRequest: \(\) => false/.test(f) && /onShouldBlockNativeResponder: \(\) => true/.test(f)
        && /useNativeDriver: true/.test(f) && /deberiaCapturar\(g\)/.test(f) && /decidirSuelta\(/.test(f)
        && [s1, s2].every((s) => /scrollEnabled=\{!deslizando\}/.test(s) && /onInicio=\{\(\) => setDeslizando\(true\)\}/.test(s) && /onFin=\{\(\) => setDeslizando\(false\)\}/.test(s));
    check('la fila no suelta el gesto (TerminationRequest false, bloquea el nativo), usa las reglas puras y el driver nativo; la lista no se mueve mientras se desliza (scrollEnabled); control negativo detectado',
        gestoOk(FILA, src.video, src.reading) && !gestoOk(FILA.replace('onPanResponderTerminationRequest: () => false', 'onPanResponderTerminationRequest: () => true'), src.video, src.reading));
}

// =============================================================================================
seccion('9. Versión');
{
    const app = JSON.parse(leer('app.json')).expo;
    // 7.7a1: «al menos» (la 7.7a1 sube a 1.4.13 / 27).
    const versionNum = app.version.split('.').map(Number).reduce((a, n) => a * 1000 + n, 0);
    check('versión al menos 1.4.12 / versionCode 26', versionNum >= 1004012 && app.android.versionCode >= 26, `${app.version} / ${app.android.versionCode}`);
}

try { rmSync(WORK, { recursive: true, force: true }); } catch { /* conexiones abiertas en Windows */ }
console.log(fallas === 0 ? `\nFASE 7.6c: ${total} OK.` : `\n${fallas} de ${total} prueba(s) fallaron.`);
process.exit(fallas === 0 ? 0 : 1);
