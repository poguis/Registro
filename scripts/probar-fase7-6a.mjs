// Pruebas de la Fase 7.6a: punto de inicio (T0 / C0). Decisiones H1–H4 y H10 del plan aprobado,
// con P1–P9 y los ajustes de la aprobación: informar() (no un aviso) al tocar un capítulo anterior al
// inicio desde la grilla, las temporadas con has_episode_zero en todas las lecturas, la cola real del
// Registro con T0 y C0, y "toda temporada (también la T0) necesita el capítulo 1".
//
// Tablas esperadas ESCRITAS A MANO desde las decisiones. Código real: motor (src/entertainment/), la
// fachada (src/services/db.js) sobre BD node:sqlite SINTÉTICAS en un temporal del sistema, funciones
// reales de las pantallas (extraídas con scripts/lib/extraer-pantalla.mjs), el esquema real de
// supabase/migrations/ en PGlite (con el stub de auth) y, para la migración y la compatibilidad, el
// código real de la app 1.4.7 (008e91b, cargado con `git show`). Nunca toca un proyecto remoto ni
// datos reales; no imprime filas.
//
// Cambios declarados de la 7.7a1 (solo textos de lectura, D2 / D3): «Ese capítulo está antes del inicio
// (Capítulo 3)…», Reiniciar «¿Volver al inicio (Sección 2 · Capítulo 1)? (1 capítulos)» (esa obra tiene
// estructura vieja: empieza en la sección 2), «El punto de inicio (Capítulo 0) no existe…» y la lista
// estática de lectura sin «Parte 0 (especiales)» ni «tomo». Sigue en 44 OK.
//
// Secciones:
//   1. motor: T0 / C0 en la cola (orden, saltos, final, rangos, P9) y el conteo absoluto
//   2. punto de inicio (puro): por defecto, validez, startOf, antes del inicio, bloqueo (H4)
//   3. grilla: toque (adelante, atrás con tope, antes del inicio), estados de celda, % (P4), y el
//      toque real de las dos pantallas (informar, sin escribir)
//   4. Reiniciar al inicio de la vuelta (H10): puro, repositorio y el aviso real
//   5. formulario: validación, guardado, filas (P6), handleSave real (video y lectura), H4 (P8)
//   6. cola real del Registro (loadData) con T0 y C0, en video y en lectura
//   7. comprobaciones estáticas (con controles negativos) y Atrás con el panel abierto
//   8. migración 9 sobre una BD v8 de la app 1.4.7 (008e91b)
//   9. Supabase: migración 8, privilegios, CHECK, verificar-fase7-6a, verificar-fase2, auditar-fase6
//  10. sync entre 2 dispositivos
//  11. compatibilidad a (1.4.7 contra el servidor con la columna) y b (1.4.8 contra uno sin ella)
//  12. versión
//
// Uso: node scripts/probar-fase7-6a.mjs
import { extraer, instanciar as instanciarPantalla } from './lib/extraer-pantalla.mjs'; // antes que test-hooks
import './lib/test-hooks.mjs';
import { rmSync, mkdirSync, readFileSync, readdirSync, copyFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { spawnSync } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import { PGlite } from '@electric-sql/pglite';
import { cargarAppVieja } from './lib/app-vieja.mjs';

process.env.TZ = 'America/Guayaquil';

const { createDevices, engine, TABLES, quiet } = await import('./lib/sync-devices.mjs');
const { createPgliteTransport } = await import('./lib/pglite-transport.mjs');
const { snapshotDb, compareSnapshots } = await import('./comparar-sync.mjs');
const { DEFAULT_SYNC_CONFIG } = await import('../src/sync/config.ts');
const { __setDatabasePath } = await import('./lib/expo-sqlite-shim.mjs');
const { DEV_FLAGS } = await import('../src/services/devFlags.js');
const { backupCalls } = await import('./lib/backup-stub.mjs');
const { LATEST_VERSION } = await import('../src/services/migrations.js');
const { toRemote, fromRemote } = await import('../src/sync/mapping.ts');
const utils = await import('../src/services/backlogUtils.js');
const motorCola = await import('../src/entertainment/queue.ts');
const motorDetalle = await import('../src/entertainment/seriesDetail.ts');
const motorInicio = await import('../src/entertainment/start.ts');
const motorCategoria = await import('../src/entertainment/category.ts');
const motorVinculo = await import('../src/entertainment/link.ts');
const { DEPS_BUSQUEDA } = await import('./lib/deps-busqueda.mjs'); // 7.8a: dependencias nuevas de handleSave (sin metadatos)
const pila = await import('../src/hooks/hojasAbiertas.js');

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

const PANT = { video: 'src/screens/SeriesDetailScreen.js', reading: 'src/screens/ReadingDetailScreen.js' };
const REG = { video: 'src/screens/ChapterRegistryScreen.js', reading: 'src/screens/ReadingRegistryScreen.js' };
const REF_VIEJA = '008e91b'; // app 1.4.7 (cierre de la 7.5c)
const MIGRACION_NUEVA = '20261128000100_capitulo_cero.sql';
const CFG = { ...DEFAULT_SYNC_CONFIG, enabled: true };

const WORK = join(tmpdir(), 'registro-pruebas-fase7-6a').replace(/\\/g, '/');
try { rmSync(WORK, { recursive: true, force: true }); } catch { /* archivos abiertos de una ejecución anterior */ }
mkdirSync(WORK, { recursive: true });
const D = createDevices(`${WORK}/disp`);
let nBD = 0;
const UID = '00000000-0000-4000-8000-0000000076a1'; // uid SINTÉTICO
const lbl = (r) => (r ? `T${r.season}C${r.episode}` : null);
const etiquetaItem = (i) => `${i.seriesName}·T${i.season}C${i.episode}`;

// Hojas (useSheet) que registran y eligen la acción por su texto.
function hojas(eleccion = null) {
    const registro = [];
    return {
        registro,
        informar: (titulo, mensaje) => { registro.push({ titulo, mensaje }); },
        avisar: ({ titulo, mensaje }) => { registro.push({ titulo, mensaje, aviso: true }); },
        confirm: async ({ titulo, mensaje, acciones }) => {
            registro.push({ titulo, mensaje });
            const a = (acciones || []).find((x) => x.texto === eleccion);
            return a ? a.clave : null;
        },
    };
}
// 7.7a2 (ajuste de arnés declarado): readWhole / setReadWhole y la categoría de las colocaciones (null → K = 1).
const instanciar = (ext, deps) => instanciarPantalla(ext, { ...utils, ...motorCola, ...motorDetalle, ...motorCategoria, ...motorVinculo, link: null, newType: null, newStartYear: '', readWhole: false, setReadWhole: () => {}, category: null, currentCategory: null, ...DEPS_BUSQUEDA, ...deps });

// Entorno: un dispositivo con la app nueva y la cuenta vinculada a `uid`, con ayudas sobre la fachada.
async function entorno(uid = UID) {
    const dev = await D.newDevice(`bd-${++nBD}`);
    const usar = () => D.use(dev);
    usar();
    const db = new Proxy(dev.svc, {
        get(target, prop) {
            const v = target[prop];
            return typeof v === 'function' ? (...args) => { usar(); return v.apply(target, args); } : v;
        },
    });
    const r = await quiet(() => db.createLinkedUser(uid, 'prueba@ejemplo.test'));
    if (!r.success) throw new Error('createLinkedUser falló');
    const ok = (res, que) => { if (!res || !res.success) throw new Error(`${que}: ${res && res.error}`); return res; };
    const categoria = async (type) => {
        const res = ok(await db.addEntertainmentCategory(uid, { name: `Cat ${type} ${++nBD}`, type, startDate: '2026-11-01', daysOfWeek: { Monday: 1, Tuesday: 1, Wednesday: 1, Thursday: 1, Friday: 1, Saturday: 1, Sunday: 1 }, frequency: type === 'reading' ? 1 : 0, seriesCount: 10, description: null }), 'addEntertainmentCategory');
        return (ok(await db.getEntertainmentCategories(uid), 'cats')).categories.find((c) => c.id === res.id);
    };
    // Lo que carga fetchSeries de la pantalla: getSeriesByCategory + temporadas.
    const lista = async (cat) => {
        const res = ok(await db.getSeriesByCategory(cat.id), 'getSeriesByCategory');
        const out = [];
        for (const s of res.series) out.push({ ...s, seasons: ok(await db.getSeasonsBySeries(s.id), 'seasons').seasons });
        return out;
    };
    const serie = async (cat, name) => (await lista(cat)).find((s) => s.name === name);
    // Serie por la fachada: temporadas [[número, capítulos, conC0]], inicio [T, C].
    const agregar = async (cat, name, temporadas, inicio = [1, 1], extra = {}) => {
        ok(await quiet(() => db.addSeriesWithSeasons({
            category_id: cat.id, name, description: '', status: 'Nueva', current_season: inicio[0], current_episode: inicio[1],
            total_seasons: temporadas.length, ...extra,
        }, temporadas.map(([n, c, z]) => ({ season_number: n, episode_count: c, has_episode_zero: z ? 1 : 0 })), null)), 'addSeriesWithSeasons');
        await pausa(3);
        return serie(cat, name);
    };
    return { dev, db, uid, user: { id: uid }, usar, ok, categoria, lista, serie, agregar };
}

// Estructura de ejemplo: T0 (2 caps), T1 con C0 (3 caps), T2 (2 caps).
const EST = [{ season_number: 0, episode_count: 2, has_episode_zero: 0 }, { season_number: 1, episode_count: 3, has_episode_zero: 1 }, { season_number: 2, episode_count: 2, has_episode_zero: 0 }];
const conEst = (extra = {}) => ({ s_id: 'S', s_name: 'S', status: 'Nueva', current_season: 0, current_episode: 1, initial_season: 0, initial_episode: 1, seasons: EST, watched_count: 0, ...extra });

// =============================================================================================
seccion('1. Motor: T0 / C0 en la cola y el conteo absoluto');
{
    const pend = (s) => motorCola.episodesForSeries(s).map((i) => `T${i.season}C${i.episode}`);
    tabla('orden y saltos', [
        { caso: 'T0 → T1 (con C0) → T2, desde T0C1', esperado: ['T0C1', 'T0C2', 'T1C0', 'T1C1', 'T1C2', 'T1C3', 'T2C1', 'T2C2'], obtenido: pend(conEst()) },
        { caso: 'siguiente del último de T0 = T1C0; de T1C3 = T2C1; del último = null', esperado: ['T1C0', 'T2C1', null], obtenido: [lbl(motorCola.nextEpisode(conEst(), 0, 2)), lbl(motorCola.nextEpisode(conEst(), 1, 3)), lbl(motorCola.nextEpisode(conEst(), 2, 2))] },
        { caso: 'rango T0C2 → T1C1 cruza T0 y C0', esperado: ['T0C2', 'T1C0', 'T1C1'], obtenido: motorCola.episodesInRange(conEst(), { season: 0, episode: 2 }, { season: 1, episode: 1 }).map(lbl) },
        { caso: 'puntero en el 0 real (T1C0): no pasa a 1', esperado: 'T1C0', obtenido: pend(conEst({ current_season: 1, current_episode: 0 }))[0] },
        { caso: 'puntero en T0 real', esperado: { season: 0, episode: 2 }, obtenido: motorCola.pointerOf(conEst({ current_season: 0, current_episode: 2 })) },
        { caso: 'T0 y una temporada vacía y un hueco: T0C2 → T3C1', esperado: 'T3C1', obtenido: lbl(motorCola.nextEpisode({ seasons: [{ season_number: 0, episode_count: 2 }, { season_number: 1, episode_count: 0 }, { season_number: 3, episode_count: 2 }] }, 0, 2)) },
        { caso: 'episodesInSeason = N (los capítulos 1..N; C0 aparte) y firstEpisodeOf', esperado: [3, 0, 1], obtenido: [motorCola.episodesInSeason(conEst(), 1), motorCola.firstEpisodeOf(conEst(), 1), motorCola.firstEpisodeOf(conEst(), 0)] },
    ]);
    // P9: sin T0 ni C0, idéntico al `|| 1` de antes (también el capítulo "colgado" más allá de N).
    const vieja = { s_id: 'V', s_name: 'V', status: 'Mirando', seasons: [{ season_number: 1, episode_count: 3 }, { season_number: 2, episode_count: 2 }] };
    tabla('P9: sin T0 ni C0, como antes', [
        { caso: 'puntero (0,0) → T1C1', esperado: ['T1C1', 'T1C2', 'T1C3', 'T2C1', 'T2C2'], obtenido: pend({ ...vieja, current_season: 0, current_episode: 0 }) },
        { caso: 'puntero (0,2) → T1C2 (el 0 de temporada se toma como 1, el capítulo se conserva)', esperado: 'T1C2', obtenido: pend({ ...vieja, current_season: 0, current_episode: 2 })[0] },
        { caso: 'puntero NULL → T1C1', esperado: 'T1C1', obtenido: pend({ ...vieja, current_season: null, current_episode: null })[0] },
        { caso: 'capítulo más allá de N se lista una vez (comportamiento heredado)', esperado: ['T1C5', 'T2C1', 'T2C2'], obtenido: pend({ ...vieja, current_season: 1, current_episode: 5 }) },
    ]);
    // Cola y ronda: A empieza en T0C1, B a la mitad (T2C3).
    const A = conEst({ s_id: 'A', s_name: 'A', sort_order: 1 });
    const B = { s_id: 'B', s_name: 'B', status: 'Nueva', current_season: 2, current_episode: 3, seasons: [{ season_number: 1, episode_count: 3 }, { season_number: 2, episode_count: 5 }], sort_order: 2, watched_count: 0 };
    tabla('cola y ronda con series que empiezan en T0 o a la mitad', [
        { caso: 'buildQueue intercala A·T0… y B·T2C3…', esperado: ['A·T0C1', 'B·T2C3', 'A·T0C2', 'B·T2C4', 'A·T1C0', 'B·T2C5', 'A·T1C1'], obtenido: motorCola.buildQueue([A, B]).slice(0, 7).map(etiquetaItem) },
        { caso: 'currentRound = 0', esperado: 0, obtenido: motorCola.currentRound([A, B]) },
    ]);
    tabla('conteo absoluto (getAbsoluteEpisodeCount)', [
        { caso: 'con T0 y C0: antes de T1C0 hay 2; antes de T2C1 hay 2 + 4 = 6; antes de T1C2 hay 4', esperado: [2, 6, 4], obtenido: [utils.getAbsoluteEpisodeCount(conEst(), 1, 0), utils.getAbsoluteEpisodeCount(conEst(), 2, 1), utils.getAbsoluteEpisodeCount(conEst(), 1, 2)] },
        { caso: 'sin T0 ni C0, como antes: T2C1 → 3; T1C0 → −1; T0C3 → 2', esperado: [3, -1, 2], obtenido: [utils.getAbsoluteEpisodeCount(vieja, 2, 1), utils.getAbsoluteEpisodeCount(vieja, 1, 0), utils.getAbsoluteEpisodeCount(vieja, 0, 3)] },
    ]);
}

// =============================================================================================
seccion('2. Punto de inicio (puro): por defecto, validez, startOf, antes del inicio y bloqueo (H4)');
{
    const I = motorInicio;
    const sinT1 = { seasons: [{ season_number: 2, episode_count: 3 }] };
    tabla('inicio por defecto (H2)', [
        { caso: 'con T0 y C0 en T1: T1C1 (no T0 ni C0)', esperado: { season: 1, episode: 1 }, obtenido: I.defaultStart({ seasons: EST }) },
        { caso: 'sin T1: el primer capítulo válido', esperado: { season: 2, episode: 1 }, obtenido: I.defaultStart(sinT1) },
        { caso: 'primer capítulo de toda la serie', esperado: { season: 0, episode: 1 }, obtenido: I.firstEpisodeOverall({ seasons: EST }) },
    ]);
    const v = (s, e) => I.isValidEpisode({ seasons: EST }, { season: s, episode: e });
    tabla('isValidEpisode', [
        { caso: 'T0C1 / T0C0 (T0 sin C0) / T1C0 (con C0) / T2C0 (sin C0) / T1C4 / T5C1 / NaN', esperado: [true, false, true, false, false, false, false], obtenido: [v(0, 1), v(0, 0), v(1, 0), v(2, 0), v(1, 4), v(5, 1), v(NaN, 1)] },
    ]);
    tabla('startOf (initial_*)', [
        { caso: 'T0C1 con T0', esperado: { season: 0, episode: 1 }, obtenido: I.startOf(conEst()) },
        { caso: 'NULL → T1C1', esperado: { season: 1, episode: 1 }, obtenido: I.startOf(conEst({ initial_season: null, initial_episode: null })) },
        { caso: 'P9: (0,0) sin T0 ni C0 → T1C1', esperado: { season: 1, episode: 1 }, obtenido: I.startOf({ initial_season: 0, initial_episode: 0, seasons: [{ season_number: 1, episode_count: 3 }] }) },
        { caso: 'un inicio que no existe sube al siguiente válido (T1C9 → T2C1)', esperado: { season: 2, episode: 1 }, obtenido: I.startOf(conEst({ initial_season: 1, initial_episode: 9 })) },
    ]);
    const s12 = { seasons: [{ season_number: 1, episode_count: 5 }], initial_season: 1, initial_episode: 2 };
    tabla('antes del inicio y bloqueo', [
        { caso: 'inicio T1C2: T1C1 antes, T1C2 no', esperado: [true, false], obtenido: [I.isBeforeStart(s12, { season: 1, episode: 1 }), I.isBeforeStart(s12, { season: 1, episode: 2 })] },
        { caso: 'H4: sin vistos editable, con vistos bloqueado', esperado: [false, true], obtenido: [I.startLocked({ watched_count: 0 }), I.startLocked({ watched_count: 2 })] },
        { caso: 'chapterNumbers: con C0 0..N, sin C0 1..N, vacía []', esperado: [[0, 1, 2, 3], [1, 2], []], obtenido: [I.chapterNumbers(EST[1]), I.chapterNumbers(EST[2]), I.chapterNumbers({ episode_count: 0, has_episode_zero: 1 })] },
    ]);
}

// =============================================================================================
seccion('3. Grilla: toque, estados de celda, % desde el inicio (P4) y el toque real de las pantallas');
{
    const base = { seasons: [{ season_number: 1, episode_count: 5 }], initial_season: 1, initial_episode: 2, current_season: 1, current_episode: 2, status: 'Nueva' };
    const plan = (s, sn, en) => { const p = motorDetalle.planChapterTap(s, sn, en); return p.kind === 'antes' ? { kind: 'antes', start: lbl(p.start) } : p.kind === 'none' ? { kind: 'none' } : { kind: p.kind, episodes: p.episodes.map(lbl), pointer: lbl(p.pointer) }; };
    tabla('planChapterTap con inicio T1C2', [
        { caso: 'adelante hasta T1C4 desde el inicio', esperado: { kind: 'forward', episodes: ['T1C2', 'T1C3', 'T1C4'], pointer: 'T1C5' }, obtenido: plan(base, 1, 4) },
        { caso: 'tocar T1C1 (antes del inicio) → antes, sin cambios', esperado: { kind: 'antes', start: 'T1C2' }, obtenido: plan(base, 1, 1) },
        { caso: 'atrás desde T1C2 con el puntero en T1C5: hasta el inicio', esperado: { kind: 'backward', episodes: ['T1C2', 'T1C3', 'T1C4'], pointer: 'T1C2' }, obtenido: plan({ ...base, current_episode: 5, status: 'Mirando' }, 1, 2) },
        { caso: 'atrás más allá del inicio (T1C1) → antes: nunca pasa del inicio', esperado: { kind: 'antes', start: 'T1C2' }, obtenido: plan({ ...base, current_episode: 5, status: 'Mirando' }, 1, 1) },
        { caso: 'con T0 y C0: adelante de T0C1 a T1C0', esperado: { kind: 'forward', episodes: ['T0C1', 'T0C2', 'T1C0'], pointer: 'T1C1' }, obtenido: plan(conEst(), 1, 0) },
    ]);
    const est = (s) => [1, 2, 3, 4, 5].map((e) => motorInicio.chapterCellState(s, 1, e));
    tabla('estados de celda (inicio T1C2)', [
        { caso: 'Mirando, puntero T1C4', esperado: ['antes', 'visto', 'visto', 'actual', 'pendiente'], obtenido: est({ ...base, current_episode: 4, status: 'Mirando' }) },
        { caso: 'Terminado', esperado: ['antes', 'visto', 'visto', 'visto', 'visto'], obtenido: est({ ...base, current_episode: 5, status: 'Terminado' }) },
        { caso: 'En espera, puntero = último visto T1C5', esperado: ['antes', 'visto', 'visto', 'visto', 'actual'], obtenido: est({ ...base, current_episode: 5, status: 'En espera' }) },
    ]);
    const pr = (s) => { const p = motorInicio.progressFromStart(s); return p && `${p.percent}% (${p.done}/${p.total})`; };
    tabla('% de la tarjeta desde el inicio (P4)', [
        { caso: 'Mirando en T1C4 con inicio T1C2 (4 desde el inicio)', esperado: '50% (2/4)', obtenido: pr({ ...base, current_episode: 4, status: 'Mirando' }) },
        { caso: 'En espera en el último (cuenta el último visto)', esperado: '100% (4/4)', obtenido: pr({ ...base, current_episode: 5, status: 'En espera' }) },
        { caso: 'Terminado', esperado: '100% (4/4)', obtenido: pr({ ...base, current_episode: 5, status: 'Terminado' }) },
        { caso: 'con T0 y C0, inicio T0C1, Mirando en T1C0 (total 2 + 4 + 2 = 8)', esperado: '25% (2/8)', obtenido: pr(conEst({ current_season: 1, current_episode: 0, status: 'Mirando' })) },
        { caso: 'sin temporadas → null', esperado: null, obtenido: pr({ seasons: [] }) },
    ]);
    // Toque real (updateToChapter) de las dos pantallas en un capítulo anterior al inicio.
    const filas = [];
    for (const type of ['video', 'reading']) {
        const E = await entorno();
        const cat = await E.categoria(type);
        const s = await E.agregar(cat, 'Mitad', [[1, 5]], [1, 3]);
        const H = hojas();
        const updateToChapter = instanciar(extraer(PANT[type], 'updateToChapter'), {
            activeSeries: s, originalList: [s], category: cat, db: E.db, ...H, fetchSeries: () => {}, setActiveSeries: () => {},
        });
        await quiet(() => updateToChapter(s.id, 1, 2));
        const hist = (await E.dev.svc.db.getFirstAsync(`SELECT COUNT(*) n FROM ${type === 'video' ? 'watch_history' : 'reading_history'}`)).n;
        filas.push({
            caso: `${type}: tocar T1C2 con inicio T1C3`,
            esperado: { hojas: [{ titulo: 'Antes del inicio', mensaje: type === 'video' ? 'Ese capítulo está antes del inicio (T1 · C3) y no cuenta.' : 'Ese capítulo está antes del inicio (Capítulo 3) y no cuenta.' /* 7.7a1, D3 */ }], historial: 0 },
            obtenido: { hojas: H.registro, historial: hist },
        });
    }
    tabla('toque real antes del inicio: informar (ajuste 1), sin escribir', filas);
}

// =============================================================================================
seccion('4. Reiniciar al inicio de la vuelta (H10)');
{
    tabla('restartWatchedCount (cycle_offset, que no cuenta) con T0 / C0', [
        { caso: 'inicio T0C1, puntero T1C1 Mirando: 2 (T0) + 1 (C0) = 3', esperado: 3, obtenido: motorDetalle.restartWatchedCount(conEst({ current_season: 1, current_episode: 1, status: 'Mirando' })) },
    ]);
    const filas = [];
    for (const type of ['video', 'reading']) {
        const E = await entorno();
        const cat = await E.categoria(type);
        const s0 = await E.agregar(cat, 'Desde T2', [[1, 3], [2, 3]], [2, 1]);
        E.ok(await E.db.markEpisodesWatched(s0.id, type, [{ season: 2, episode: 1 }], { season: 2, episode: 2, status: 'Mirando' }, Date.now()), 'mark');
        const s = await E.serie(cat, 'Desde T2');
        const H = hojas('Reiniciar');
        const handleRestart = instanciar(extraer(PANT[type], 'handleRestart'), {
            activeSeries: s, db: E.db, ...H, fetchSeries: () => {}, setProgressModalVisible: () => {},
        });
        await quiet(() => handleRestart());
        const tras = await E.serie(cat, 'Desde T2');
        filas.push({
            caso: `${type}: empezada en T2C1, vista hasta T2C1, Reiniciar`,
            esperado: { mensaje: type === 'video' ? '¿Volver al inicio (T2 · C1)? (1 vistos)' : '¿Volver al inicio (Sección 2 · Capítulo 1)? (1 capítulos)' /* 7.7a1: obra con estructura vieja (T2) */, puntero: 'T2C1', inicial: 'T2C1', status: 'Mirando', vistos: 1 },
            obtenido: { mensaje: H.registro[0] && H.registro[0].mensaje, puntero: lbl({ season: tras.current_season, episode: tras.current_episode }), inicial: lbl({ season: tras.initial_season, episode: tras.initial_episode }), status: tras.status, vistos: tras.watched_count },
        });
    }
    tabla('Reiniciar real (handleRestart + repositorio): vuelve a initial_*, no a T1C1', filas);
}

// =============================================================================================
seccion('5. Formulario: validación, guardado, filas (P6), handleSave real y H4 (P8)');
{
    const val = (seasons, cs, ce, extra = {}) => { const r = motorDetalle.validateSeriesForm({ name: 'X', seasons, status: 'Nueva', currentSeason: cs, currentEpisode: ce, ...extra }); return r.error ? { error: r.error, ref: r.ref ? lbl(r.ref) : null } : 'ok'; };
    const T0 = { number: 0, episodes: '2' }, T1 = { number: 1, episodes: '3' }, T1z = { number: 1, episodes: '3', zero: true };
    tabla('validateSeriesForm (7.6a)', [
        { caso: 'T0C1 sin la fila T0 → inicioInexistente', esperado: { error: 'inicioInexistente', ref: 'T0C1' }, obtenido: val([T1], 0, 1) },
        { caso: 'T1C0 sin la marca → inicioInexistente; con la marca → ok', esperado: [{ error: 'inicioInexistente', ref: 'T1C0' }, 'ok'], obtenido: [val([T1], 1, 0), val([T1z], 1, 0)] },
        { caso: 'T0C1 con T0 → ok', esperado: 'ok', obtenido: val([T0, T1], 0, 1) },
        { caso: 'T0 sin capítulos → temporadaVacia (O4: también la T0 necesita el 1)', esperado: { error: 'temporadaVacia', ref: null }, obtenido: val([{ number: 0, episodes: '' }, T1], 1, 1) },
        { caso: 'solo T0 → unidades (debe haber una numerada)', esperado: { error: 'unidades', ref: null }, obtenido: val([T0], 0, 1) },
        { caso: 'con vistos: quitar la T0 donde empieza → inicioBloqueado', esperado: { error: 'inicioBloqueado', ref: 'T0C1' }, obtenido: val([T1], 1, 1, { startLocked: true, start: { season: 0, episode: 1 }, pointer: { season: 1, episode: 1 } }) },
        { caso: 'con vistos: dejar T1 con 2 cuando el puntero está en T1C3 → punteroInexistente', esperado: { error: 'punteroInexistente', ref: 'T1C3' }, obtenido: val([{ number: 1, episodes: '2' }], 9, 9, { startLocked: true, start: { season: 1, episode: 1 }, pointer: { season: 1, episode: 3 } }) },
    ]);
    const cat = { id: 'c1' };
    const libre = motorDetalle.buildSeriesSave({ category: cat, name: 'X', description: '', status: 'Nueva', currentSeason: 0, currentEpisode: 1, validSeasons: [T0, T1z], isEditing: false, originalList: [] });
    const bloq = motorDetalle.buildSeriesSave({ category: cat, name: 'X', description: '', status: 'Mirando', currentSeason: 0, currentEpisode: 1, validSeasons: [T0, T1z], isEditing: true, originalList: [], startLocked: true });
    tabla('buildSeriesSave', [
        { caso: 'sin vistos: puntero = inicio = T0C1; marcas por temporada', esperado: { cur: 'T0C1', ini: 'T0C1', seasons: [[0, 2, 0], [1, 3, 1]] }, obtenido: { cur: lbl({ season: libre.seriesData.current_season, episode: libre.seriesData.current_episode }), ini: lbl({ season: libre.seriesData.initial_season, episode: libre.seriesData.initial_episode }), seasons: libre.seasonsData.map((x) => [x.season_number, x.episode_count, x.has_episode_zero]) } },
        { caso: 'con vistos (P8): ni puntero ni inicio', esperado: [false, false, false, false], obtenido: ['current_season', 'current_episode', 'initial_season', 'initial_episode'].map((k) => k in bloq.seriesData) },
    ]);
    const nums = (rows) => rows && rows.map((r) => r.number);
    tabla('filas de temporadas (P6)', [
        { caso: '+ Temporada con T0: número siguiente al más alto', esperado: [0, 1, 2], obtenido: nums(motorDetalle.appendSeasonRow([T0, T1])) },
        { caso: '+ Temporada sin T0: largo + 1 (como antes)', esperado: [1, 2], obtenido: nums(motorDetalle.appendSeasonRow([T1])) },
        { caso: '− Temporada quita la última numerada, nunca la T0; con una sola numerada → null', esperado: [[0, 1], null, null], obtenido: [nums(motorDetalle.removeSeasonRow([T0, T1, { number: 2, episodes: '1' }])), motorDetalle.removeSeasonRow([T0, T1]), motorDetalle.removeSeasonRow([T1])] },
        { caso: 'Temporada 0: se agrega primera y se quita', esperado: [[0, 1], [1]], obtenido: [nums(motorDetalle.toggleSeasonZero([T1])), nums(motorDetalle.toggleSeasonZero([T0, T1]))] },
        { caso: 'Capítulo 0 de la T1: se marca y se desmarca', esperado: [true, false], obtenido: [!!motorDetalle.toggleEpisodeZero([T1], 1)[0].zero, !!motorDetalle.toggleEpisodeZero([T1z], 1)[0].zero] },
    ]);
    // handleSave real: crear con T0 y C0 (video), rechazar un inicio inexistente (lectura) y H4.
    const guardar = async (E, cat, type, { name, seasons, cs, ce, editar = null, status = 'Nueva' }) => {
        const H = hojas();
        const originalList = await E.lista(cat);
        const handleSave = instanciar(extraer(PANT[type], 'handleSave'), {
            name, description: '', status, seasons, currentSeason: cs, currentEpisode: ce, isEditing: !!editar, editingSeriesId: editar,
            originalList, category: cat, currentCategory: cat, db: E.db, ...H, setModalVisible: () => {}, fetchSeries: () => {}, resetForm: () => {},
        });
        await quiet(() => handleSave());
        return H.registro.map((x) => x.mensaje);
    };
    const E = await entorno();
    const catV = await E.categoria('video');
    const aV = await guardar(E, catV, 'video', { name: 'Con T0', seasons: [{ number: 0, episodes: '2' }, { number: 1, episodes: '3', zero: true }], cs: 0, ce: 1 });
    const sV = await E.serie(catV, 'Con T0');
    const catR = await E.categoria('reading');
    const aR = await guardar(E, catR, 'reading', { name: 'Sin tomo 0', seasons: [{ number: 1, episodes: '4' }], cs: 1, ce: 0 });
    tabla('handleSave real (crear)', [
        { caso: 'video: T0 (2) + T1 con C0 (3), empieza en T0C1', esperado: { alertas: [], estado: 'Nueva', puntero: 'T0C1', inicial: 'T0C1', temporadas: [[0, 2, 0], [1, 3, 1]] }, obtenido: { alertas: aV, estado: sV && sV.status, puntero: sV && lbl({ season: sV.current_season, episode: sV.current_episode }), inicial: sV && lbl({ season: sV.initial_season, episode: sV.initial_episode }), temporadas: sV && sV.seasons.map((x) => [x.season_number, x.episode_count, x.has_episode_zero]) } },
        { caso: 'lectura: Capítulo 0 sin la marca → rechazado con su texto (7.7a1, D3)', esperado: { alertas: ['El punto de inicio (Capítulo 0) no existe en la obra. Elige otro en «Empieza en».'], guardada: false }, obtenido: { alertas: aR, guardada: !!(await E.serie(catR, 'Sin tomo 0')) } },
    ]);
    // H4 / P8: sin vistos, editar el inicio mueve puntero e inicio; con vistos no los toca y no deja
    // quitar el capítulo donde empieza.
    const e1 = await guardar(E, catV, 'video', { name: 'Con T0', seasons: [{ number: 0, episodes: '2' }, { number: 1, episodes: '3', zero: true }], cs: 1, ce: 0, editar: sV.id });
    const sinVistos = await E.serie(catV, 'Con T0');
    E.ok(await E.db.markEpisodesWatched(sV.id, 'video', [{ season: 1, episode: 0 }], { season: 1, episode: 1, status: 'Mirando' }, Date.now()), 'mark');
    const e2 = await guardar(E, catV, 'video', { name: 'Con T0', seasons: [{ number: 0, episodes: '2' }, { number: 1, episodes: '3', zero: true }], cs: 0, ce: 2, editar: sV.id, status: 'Mirando' });
    const conVistos = await E.serie(catV, 'Con T0');
    const e3 = await guardar(E, catV, 'video', { name: 'Con T0', seasons: [{ number: 0, episodes: '2' }, { number: 1, episodes: '3' }], cs: 0, ce: 2, editar: sV.id, status: 'Mirando' });
    tabla('H4 / P8 con handleSave real (editar)', [
        { caso: 'sin vistos: el inicio pasa a T1C0 (puntero e inicial)', esperado: { alertas: [], puntero: 'T1C0', inicial: 'T1C0' }, obtenido: { alertas: e1, puntero: lbl({ season: sinVistos.current_season, episode: sinVistos.current_episode }), inicial: lbl({ season: sinVistos.initial_season, episode: sinVistos.initial_episode }) } },
        { caso: 'con vistos: el formulario no mueve puntero ni inicio', esperado: { alertas: [], puntero: 'T1C1', inicial: 'T1C0' }, obtenido: { alertas: e2, puntero: lbl({ season: conVistos.current_season, episode: conVistos.current_episode }), inicial: lbl({ season: conVistos.initial_season, episode: conVistos.initial_episode }) } },
        // Corrección O17 de la 7.6b (H21, P3): el C0 de la temporada del puntero está bloqueado y su
        // código (temporadaVista) va antes que los de la 7.6a; antes daba inicioBloqueado («La serie
        // empieza en T1 · C0 y ya tiene vistos: no puedes quitar ese capítulo.»). Sigue sin guardarse.
        { caso: 'con vistos: quitar el C0 donde empieza → temporadaVista (corrección O17; antes inicioBloqueado)', esperado: ['No puedes cambiar temporadas que ya viste.'], obtenido: e3 },
    ]);
}

// Desvío de H2 (sin inicioElegido): el panel al cambiar la estructura del formulario.
{
    const T0 = { number: 0, episodes: '2' }, T1 = { number: 1, episodes: '3' }, T1z = { number: 1, episodes: '3', zero: true }, T2 = { number: 2, episodes: '3' };
    const tras = (rows, s, e, locked) => lbl(motorDetalle.startAfterStructureChange(rows, { season: s, episode: e }, locked));
    tabla('panel al cambiar las temporadas (startAfterStructureChange)', [
        { caso: 'libre: inicio T0C1 y se quita la T0 → T1C1', esperado: 'T1C1', obtenido: tras([T1], 0, 1, false) },
        { caso: 'libre: inicio T1C0 y se quita el capítulo 0 → T1C1', esperado: 'T1C1', obtenido: tras([T1], 1, 0, false) },
        { caso: 'libre: inicio T2C3 y la T2 queda con 2 → T1C1', esperado: 'T1C1', obtenido: tras([T1, { number: 2, episodes: '2' }], 2, 3, false) },
        { caso: 'libre: el inicio elegido sigue existiendo (se agrega la T0) → sin cambios', esperado: null, obtenido: tras([T0, T1z, T2], 2, 3, false) },
        { caso: 'bloqueado: inicio T0C1 y se quita la T0 → nunca cambia', esperado: null, obtenido: tras([T1], 0, 1, true) },
        { caso: 'sin temporadas con capítulos → sin cambios (defensa en handleSave)', esperado: null, obtenido: tras([{ number: 1, episodes: '' }], 1, 1, false) },
        // Control negativo: lo único que sostiene el inicio bloqueado es la marca; sin ella cambiaría.
        { caso: 'control negativo: el mismo caso bloqueado tratado como libre sí cambiaría', esperado: 'T1C1', obtenido: tras([T1], 0, 1, false) },
    ]);
    const efecto = (src) => { const i = src.indexOf('startAfterStructureChange(seasons'); return i > 0 ? src.slice(src.lastIndexOf('useEffect(', i), src.indexOf('}, [modalVisible, seasons]);', i)) : ''; };
    const efectoOk = (src) => { const e = efecto(src); return /formStartContext\(isEditing/.test(e) && /startAfterStructureChange\(seasons, \{ season: currentSeason, episode: currentEpisode \}, ctx\.startLocked\)/.test(e) && /setCurrentSeason\(nuevo\.season\)/.test(e) && /setCurrentEpisode\(nuevo\.episode\)/.test(e); };
    const filaOk = (src) => /valor=\{\{ season: Number\(currentSeason\), episode: Number\(currentEpisode\) \}\}/.test(src);
    check('el efecto de las dos pantallas aplica la regla con el bloqueo (H4) y la fila «Empieza en» muestra el valor nuevo; control negativo detectado',
        [PANT.video, PANT.reading].every((p) => efectoOk(leer(p)) && filaOk(leer(p))) && !efectoOk(leer(PANT.video).replace(', ctx.startLocked)', ', false)')));
    // Defensa: handleSave sigue validando inicioInexistente aunque el panel no deje elegirlo (video).
    const E = await entorno();
    const cat = await E.categoria('video');
    const H = hojas();
    const handleSave = instanciar(extraer(PANT.video, 'handleSave'), {
        name: 'Defensa', description: '', status: 'Nueva', seasons: [T1], currentSeason: 0, currentEpisode: 1, isEditing: false, editingSeriesId: null,
        originalList: [], category: cat, currentCategory: cat, db: E.db, ...H, setModalVisible: () => {}, fetchSeries: () => {}, resetForm: () => {},
    });
    await quiet(() => handleSave());
    tabla('defensa en handleSave (video)', [{ caso: 'inicio T0C1 sin la T0 → rechazado, no se guarda', esperado: { alertas: ['El punto de inicio (T0 · C1) no existe en la serie. Elige otro en «Empieza en».'], guardada: false }, obtenido: { alertas: H.registro.map((x) => x.mensaje), guardada: !!(await E.serie(cat, 'Defensa')) } }]);
}

// =============================================================================================
seccion('6. Cola real del Registro (loadData) con T0 y C0, en video y en lectura');
{
    const filas = [];
    for (const type of ['video', 'reading']) {
        const E = await entorno();
        const cat = await E.categoria(type);
        await E.agregar(cat, 'A', [[0, 2], [1, 2, true]], [0, 1], { sort_order: 1 });
        await E.agregar(cat, 'B', [[1, 3]], [1, 1], { sort_order: 2 });
        let items = null;
        const noop = () => {};
        const cap = { setRawSeries: noop, setItems: (v) => { items = v; }, setLoading: noop, setCurrentCategory: noop, setCounts: noop };
        let loadData;
        if (type === 'video') {
            const calculateGlobalBacklog = instanciar(extraer(REG.video, 'calculateGlobalBacklog'), { setHeaderBacklog: noop, currentCategory: cat });
            loadData = instanciar(extraer(REG.video, 'loadData'), { ...cap, db: E.db, user: E.user, category: cat, tab: 'pending', calculateGlobalBacklog });
        } else {
            loadData = instanciar(extraer(REG.reading, 'loadData'), { ...cap, db: E.db, user: E.user, category: cat, currentTab: 'pending', setBacklogInfo: noop, console });
        }
        await quiet(() => loadData());
        filas.push({ caso: `${type}: A empieza en T0C1 (T0: 2; T1 con C0: 2), B en T1C1`, esperado: ['A·T0C1', 'B·T1C1', 'A·T0C2', 'B·T1C2', 'A·T1C0', 'B·T1C3', 'A·T1C1', 'A·T1C2'], obtenido: (items || []).map(etiquetaItem) });
    }
    tabla('cola del Registro con loadData real (ajuste 2)', filas);
    // Las temporadas traen la marca en las tres lecturas (series.ts: SELECT * FROM seasons).
    const E = await entorno();
    const cat = await E.categoria('video');
    const s = await E.agregar(cat, 'M', [[0, 1], [1, 2, true]], [0, 1]);
    const wl = E.ok(await E.db.getFullWatchlist(E.uid, cat.id), 'wl').data.find((x) => x.s_id === s.id);
    tabla('has_episode_zero en las lecturas de temporadas', [
        { caso: 'getSeasonsBySeries / getFullWatchlist', esperado: [[0, 1], [0, 1]], obtenido: [s.seasons.map((x) => x.has_episode_zero), wl.seasons.map((x) => x.has_episode_zero)] },
    ]);
}

// =============================================================================================
seccion('7. Comprobaciones estáticas (con controles negativos) y Atrás con el panel abierto');
{
    const PI = leer('src/components/PuntoInicio.js');
    const formulario = (src) => { const i = src.indexOf('<HojaConTeclado visible={modalVisible}'); const j = src.indexOf('</HojaConTeclado>', i); return i >= 0 && j > i ? src.slice(i, j) : ''; };
    const panelOk = (src) => /<PuntoInicio\b/.test(formulario(src)) && !/>Progreso Actual</.test(src) && !/onChangeText=\{setCurrentSeason\}/.test(src);
    const piOk = (src) => !/\bModal\b/.test(src) && !/TextInput/.test(src) && /registrarHoja\(\(\) => setAbierto\(false\)\)/.test(src);
    check('el panel «Empieza en» va dentro de la HojaConTeclado del formulario en las dos pantallas; «Progreso Actual» retirado; control negativo detectado',
        panelOk(leer(PANT.video)) && panelOk(leer(PANT.reading)) && !panelOk(leer(PANT.video).replace('Punto de inicio</Text>', 'Progreso Actual</Text>')));
    check('PuntoInicio sin Modal ni TextInput y apilado en hojasAbiertas al abrirse; control negativo detectado', piOk(PI) && !piOk(`${PI}\nimport { Modal } from 'react-native';`));
    // Atrás con la pila real: la hoja del formulario y, encima, el panel abierto.
    const cerrado = [];
    const quitarHoja = pila.registrarHoja(() => cerrado.push('hoja'));
    const quitarPanel = pila.registrarHoja(() => cerrado.push('panel'));
    pila.cerrarHojaAbierta();
    quitarPanel();
    pila.cerrarHojaAbierta();
    quitarHoja();
    check('Atrás cierra primero el panel y después la hoja (pila real de hojasAbiertas)', igual(cerrado, ['panel', 'hoja']) && !pila.hayHojaAbierta(), cerrado.join(','));
    const textos = {
        video: ['Temporada 0 (especiales)', 'Capítulo 0', 'no existe en la serie. Elige otro en «Empieza en».', 'ya tiene vistos: no puedes quitar ese capítulo.', 'ya no existe en la serie.', 'Antes del inicio', 'y no cuenta.', '¿Volver al inicio ('],
        // 7.7a1 (D2, D3): en lectura ya no hay «Parte 0 (especiales)» ni tomos.
        reading: ['Capítulo 0', 'no existe en la obra. Elige otro en «Empieza en».', 'ya tiene leídos: no puedes quitar ese capítulo.', 'ya no existe en la obra.', 'Antes del inicio', 'y no cuenta.', '¿Volver al inicio ('],
    };
    const todos = (src, lista) => lista.every((t) => src.includes(t));
    check('los textos nuevos están en las dos pantallas (video y lectura); control negativo detectado',
        todos(leer(PANT.video), textos.video) && todos(leer(PANT.reading), textos.reading) && !todos(leer(PANT.video).replace('Antes del inicio', 'Antes'), textos.video));
    check('desde la grilla (Modal nativo) se usa informar, no avisar (ajuste 1)', [PANT.video, PANT.reading].every((p) => { const s = leer(p); const i = s.indexOf("plan.kind === 'antes'"); return i > 0 && /informar\('Antes del inicio'/.test(s.slice(i, i + 400)) && !/avisar\(/.test(s.slice(i, i + 400)); }));
}

// =============================================================================================
const vieja = await cargarAppVieja(REF_VIEJA, WORK);
const CFG_VIEJA = { ...vieja.config.DEFAULT_SYNC_CONFIG, enabled: true };

seccion(`8. Migración 9 sobre una BD v8 de la app 1.4.7 (${REF_VIEJA})`);
{
    check(`app 1.4.7 cargada de ${REF_VIEJA} (${vieja.archivos} archivos de src/)`, vieja.archivos > 50 && vieja.migrations.LATEST_VERSION === 8);
    const O = await vieja.dispositivo(UID, __setDatabasePath);
    O.usar();
    const ok = (res, que) => { if (!res || !res.success) throw new Error(`${que}: ${res && res.error}`); return res; };
    const rc = ok(await quiet(() => O.svc.addEntertainmentCategory(UID, { name: 'Video v8', type: 'video', startDate: '2026-11-01', daysOfWeek: { Monday: 1 }, frequency: 0, seriesCount: 3, description: null })), 'cat');
    ok(await quiet(() => O.svc.addSeriesWithSeasons({ category_id: rc.id, name: 'Serie v8', description: '', status: 'Nueva', current_season: 1, current_episode: 1, total_seasons: 2 }, [{ season_number: 1, episode_count: 3 }, { season_number: 2, episode_count: 2 }], null)), 'serie');
    const uv8 = (await O.svc.db.getFirstAsync('PRAGMA user_version')).user_version;
    await O.svc.db.closeAsync();
    const falla = `${WORK}/mig/falla/app_registro_v3.db`, migra = `${WORK}/mig/migra/app_registro_v3.db`, v8b = `${WORK}/mig/v8b/app_registro_v3.db`;
    for (const p of [falla, migra, v8b]) { mkdirSync(dirname(p), { recursive: true }); copyFileSync(O.path, p); }
    const estado = (p) => { const d = new DatabaseSync(p, { readOnly: true }); try { const c = d.prepare('PRAGMA table_info(seasons)').all().find((x) => x.name === 'has_episode_zero'); return { uv: d.prepare('PRAGMA user_version').get().user_version, col: !!c, notnull: c ? c.notnull : null, def: c ? String(c.dflt_value) : null }; } finally { d.close(); } };
    DEV_FLAGS.DEV_FAIL_MIGRATION = true;
    let abrio = true;
    try { await D.openDevice('mig-falla', falla); } catch { abrio = false; }
    DEV_FLAGS.DEV_FAIL_MIGRATION = false;
    const copias0 = backupCalls.length;
    const dev = await D.openDevice('mig-migra', migra);
    const copias = backupCalls.slice(copias0);
    D.use(dev);
    const resumen = await dev.svc.db.getFirstAsync("SELECT payload FROM _migration_log WHERE version = 9 AND kind = 'summary'");
    const p9 = resumen ? JSON.parse(resumen.payload) : null;
    const marcas = (await dev.svc.db.getAllAsync('SELECT has_episode_zero h FROM seasons')).map((r) => r.h);
    const outboxN = (await dev.svc.db.getFirstAsync('SELECT COUNT(*) n FROM outbox')).n;
    const outboxV8 = (() => { const d = new DatabaseSync(v8b, { readOnly: true }); try { return d.prepare('SELECT COUNT(*) n FROM outbox').get().n; } finally { d.close(); } })();
    tabla('migración 9', [{
        caso: 'v8 con datos → v9',
        // 7.7a2 (cambio declarado): al abrir también corre la migración 10 (copia pre-migracion-v10 y
        // LATEST_VERSION 10); lo de la migración 9 no cambia. 7.7b1 (cambio declarado): también la 11
        // (copia pre-migracion-v11 y LATEST_VERSION 11). 7.7b2 (cambio declarado): también la 12
        // (copia pre-migracion-v12 y LATEST_VERSION 12).
        esperado: { uv8: 8, falla: { abre: false, uv: 8, col: false, notnull: null, def: null }, migra: { uv: 13, col: true, notnull: 1, def: '0' }, copia: ['pre-migracion-v9', 'pre-migracion-v10', 'pre-migracion-v11', 'pre-migracion-v12', 'pre-migracion-v13'], conteosIguales: true, marcas: [0, 0], outboxSinCambios: true, latest: 13 }, // 7.8a: vigente 13
        obtenido: { uv8, falla: { abre: abrio, ...estado(falla) }, migra: estado(migra), copia: copias, conteosIguales: !!p9 && Object.keys(p9.before).every((k) => p9.before[k] === p9.after[k]), marcas, outboxSinCambios: outboxN === outboxV8, latest: LATEST_VERSION },
    }]);
    await dev.svc.db.closeAsync();
    const migra2 = `${WORK}/mig/migra2/app_registro_v3.db`;
    mkdirSync(dirname(migra2), { recursive: true });
    copyFileSync(v8b, migra2);
    const dev2 = await D.openDevice('mig-migra2', migra2);
    await dev2.svc.db.closeAsync();
    const cmp = compareSnapshots(snapshotDb(v8b), snapshotDb(migra2));
    check(`comparar-sync: v8 (sin la columna) y v9 (marcas en 0) idénticas en las ${TABLES.length} tablas, mismo saldo`, cmp.identical && cmp.balanceEqual, TABLES.filter((t) => !cmp.tables[t].same).join(','));
    const backup = await import('../src/services/backup.js');
    const validar = async (path, etiqueta) => {
        __setDatabasePath(path);
        const bk = await quiet(() => backup.createBackup());
        const res = spawnSync(process.execPath, ['scripts/validar-respaldo.mjs', bk.json.path, '--db', bk.physical.path, '--out', `${WORK}/validado-${etiqueta}.sqlite`], { encoding: 'utf8' });
        const meta = JSON.parse(readFileSync(bk.json.path, 'utf8')).meta;
        return { ok: res.status === 0 && /Respaldo válido/.test(res.stdout), uv: meta.userVersion };
    };
    // 7.7a2 (cambio declarado): la copia migrada queda en la versión vigente (10); 7.7b1: 11; 7.7b2: 12.
    tabla('validar-respaldo', [{ caso: 'respaldos v8 y v8 migrada a la vigente', esperado: [{ ok: true, uv: 8 }, { ok: true, uv: 13 }], obtenido: [await validar(v8b, 'v8'), await validar(migra2, 'v9')] }]);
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

seccion('9. Supabase: migración 8, privilegios, CHECK, verificar-fase7-6a, verificar-fase2 y auditar-fase6 (PGlite)');
{
    const S = await servidor({ conNueva: false });
    const todasM = readdirSync('supabase/migrations').filter((x) => x.endsWith('.sql')).sort();
    const sqlMig = readFileSync(`supabase/migrations/${MIGRACION_NUEVA}`, 'utf8').replace(/--.*$/gm, '');
    // 7.7a2 (cambio declarado): ya no es la última; sigue siendo la 8.ª (detrás va la 9.ª, de la 7.7a2).
    check('la migración de la 7.6a es la 8.ª; solo agrega (sin drop, delete, truncate, alter column, rename ni filas); begin/commit; revoke + grant S/I/U a authenticated',
        todasM[7] === MIGRACION_NUEVA && todasM.length >= 8 && S.files.length === todasM.length - 1
        && !/\b(drop|delete|truncate|alter\s+column|rename)\b/i.test(sqlMig) && !/\binsert\s+into\b/i.test(sqlMig) && !/\bupdate\s+public\./i.test(sqlMig)
        && /\bbegin\b/i.test(sqlMig) && /\bcommit\b/i.test(sqlMig)
        && /revoke all on table public\.seasons from anon, authenticated, public;/i.test(sqlMig) && /grant select, insert, update on table public\.seasons to authenticated;/i.test(sqlMig) && (sqlMig.match(/\bgrant\b/gi) || []).length === 1);
    const ROLES = "('anon', 'authenticated', 'PUBLIC', 'service_role')";
    const privilegios = async (pg, t) => {
        const tablaP = (await pg.query(`
            select case when a.grantee = 0 then 'PUBLIC' else a.grantee::regrole::text end as rol, a.privilege_type as p, a.is_grantable as g
            from pg_class c, aclexplode(c.relacl) a
            where c.oid = 'public.${t}'::regclass and (case when a.grantee = 0 then 'PUBLIC' else a.grantee::regrole::text end) in ${ROLES}
            order by 1, 2`)).rows.map((r) => `${r.rol}:${r.p}:${r.g}`);
        const acl = (await pg.query(`select attname, coalesce(attacl::text, '') as acl from pg_attribute where attrelid = 'public.${t}'::regclass and attnum > 0 and not attisdropped order by attname`)).rows;
        const columnas = {};
        for (const r of (await pg.query(`select column_name, grantee, privilege_type from information_schema.column_privileges where table_schema = 'public' and table_name = '${t}' and grantee in ${ROLES} order by 1, 2, 3`)).rows) (columnas[r.column_name] ||= []).push(`${r.grantee}:${r.privilege_type}`);
        return { tabla: tablaP, acl, columnas };
    };
    const uid = '00000000-0000-4000-8000-0000000076a9';
    await S.pg.query('insert into auth.users (id) values ($1)', [uid]);
    await S.pg.query(`insert into public.entertainment_categories (id, user_id, name, type, created_at, updated_at) values ('00000000-0000-4000-8000-00000000c001', $1, 'C', 'video', now(), now())`, [uid]);
    await S.pg.query(`insert into public.series (id, user_id, category_id, name, status, created_at, updated_at) values ('00000000-0000-4000-8000-00000000c002', $1, '00000000-0000-4000-8000-00000000c001', 'S', 'Nueva', now(), now())`, [uid]);
    await S.pg.query(`insert into public.seasons (id, user_id, series_id, season_number, episode_count, created_at, updated_at) values (gen_random_uuid(), $1, '00000000-0000-4000-8000-00000000c002', 1, 3, now(), now())`, [uid]);
    const antes = await privilegios(S.pg, 'seasons');
    let errMig = null;
    try { await S.aplicarNueva(); } catch (e) { errMig = e.message; }
    const despues = await privilegios(S.pg, 'seasons');
    const sinCol = (cols) => Object.fromEntries(Object.entries(cols).filter(([c]) => c !== 'has_episode_zero'));
    const existente = (await S.pg.query('select has_episode_zero h from public.seasons')).rows.map((r) => r.h);
    tabla('privilegios de seasons (anon, authenticated, PUBLIC, service_role)', [
        { caso: 'la migración aplica sobre filas existentes; quedan en 0', esperado: { err: null, filas: [0] }, obtenido: { err: errMig, filas: existente } },
        { caso: 'ACL de tabla igual antes y después', esperado: antes.tabla, obtenido: despues.tabla },
        { caso: 'columnas sin ACL propia (también has_episode_zero)', esperado: true, obtenido: despues.acl.every((r) => r.acl === '') && despues.acl.some((r) => r.attname === 'has_episode_zero') },
        { caso: 'columnas existentes con los mismos privilegios; la nueva, los mismos que episode_count', esperado: [antes.columnas, antes.columnas.episode_count], obtenido: [sinCol(despues.columnas), despues.columnas.has_episode_zero] },
    ]);
    const intento = async (sql, p) => { try { await S.pg.query(sql, p); return 'ok'; } catch (e) { return e.code; } };
    const ins = (n, valor) => intento(`insert into public.seasons (id, user_id, series_id, season_number, episode_count${valor === undefined ? '' : ', has_episode_zero'}, created_at, updated_at) values (gen_random_uuid(), $1, '00000000-0000-4000-8000-00000000c002', $2, 2${valor === undefined ? '' : ', $3'}, now(), now())`, valor === undefined ? [uid, n] : [uid, n, valor]);
    tabla('CHECK, NOT NULL y DEFAULT reales', [
        { caso: '1 / 0 / 2 / NULL / sin la columna (DEFAULT 0) / T0 (season_number 0)', esperado: ['ok', 'ok', '23514', '23502', 'ok', 'ok'], obtenido: [await ins(2, 1), await ins(3, 0), await ins(4, 2), await ins(5, null), await ins(6, undefined), await ins(0, 0)] },
    ]);
    const sql = readFileSync('supabase/verificar-fase7-6a.sql', 'utf8');
    const escritura = /\b(insert|update|delete|alter|create|drop|grant|revoke|truncate)\b/i.test(sql.replace(/--.*$/gm, '').replace(/'[^']*'/g, "''"));
    const conMig = (await S.pg.query(sql)).rows;
    const sinMig = (await (await servidor({ conNueva: false })).pg.query(sql)).rows;
    tabla('verificar-fase7-6a.sql', [
        { caso: 'solo lectura (un SELECT, sin escritura fuera de comentarios y literales)', esperado: false, obtenido: escritura },
        { caso: 'con la migración: 10 filas, todas ok', esperado: { filas: 10, ok: 10 }, obtenido: { filas: conMig.length, ok: conMig.filter((r) => r.ok).length, malas: conMig.filter((r) => !r.ok).map((r) => `${r.orden}:${r.valor}`) }.malas.length ? { filas: conMig.length, ok: conMig.filter((r) => r.ok).length, malas: conMig.filter((r) => !r.ok).map((r) => `${r.orden}:${r.valor}`) } : { filas: conMig.length, ok: conMig.filter((r) => r.ok).length } },
        { caso: 'sin la migración: fallan las 5 de la columna y el CHECK, sin error', esperado: [1, 2, 3, 4, 5], obtenido: sinMig.filter((r) => !r.ok).map((r) => r.orden) },
    ]);
    const AUD = readFileSync('supabase/auditar-fase6.sql', 'utf8');
    const X = await servidor();
    const u = '00000000-0000-4000-8000-0000000076aa';
    await X.pg.query('insert into auth.users (id) values ($1)', [u]);
    await X.pg.query("insert into auth.identities (user_id, provider) values ($1, 'google')", [u]);
    await X.pg.exec('begin transaction read only');
    let a8;
    try { a8 = (await X.pg.query(AUD)).rows; } finally { await X.pg.exec('rollback'); }
    const kind = (r) => (r.esperado === null ? 'I' : r.chequeo.startsWith('(solo Supabase)') ? 'S' : 'E');
    const estrictos = a8.filter((r) => kind(r) === 'E');
    const v2 = (await (await servidor()).pg.query(readFileSync('supabase/verificar-fase2.sql', 'utf8'))).rows;
    check(`auditar-fase6.sql con la migración: ${estrictos.filter((r) => r.ok === true).length}/${estrictos.length} estrictos ok; verificar-fase2.sql ${v2.filter((r) => r.ok).length}/${v2.length}`,
        estrictos.length === 16 && estrictos.every((r) => r.ok === true) && v2.length === 22 && v2.every((r) => r.ok),
        [...estrictos.filter((r) => r.ok !== true).map((r) => `aud #${r.orden} ${r.valor}`), ...v2.filter((r) => !r.ok).map((r) => `v2 ${r.orden}:${r.valor}`)].join(', '));
}

// =============================================================================================
seccion('10. Sync entre 2 dispositivos');
{
    const S = await servidor();
    const uid = '00000000-0000-4000-8000-0000000076b0';
    await nuevoUsuario(S, uid);
    const A = await entorno(uid);
    const cat = await A.categoria('video');
    const s = await A.agregar(cat, 'Especiales', [[0, 2], [1, 3, true]], [0, 1]);
    A.ok(await A.db.markEpisodesWatched(s.id, 'video', [{ season: 0, episode: 1 }, { season: 0, episode: 2 }, { season: 1, episode: 0 }], { season: 1, episode: 1, status: 'Mirando' }, Date.now()), 'mark');
    A.usar();
    await quiet(() => engine.ensureInitialUpload(CFG));
    const oa = await quiet(() => engine.syncOnce(CFG, S.T));
    const B = await entorno(uid);
    B.usar();
    await quiet(() => engine.ensureInitialUpload(CFG));
    const ob = await quiet(() => engine.syncOnce(CFG, S.T));
    A.usar(); await quiet(() => engine.syncOnce(CFG, S.T));
    const cmp = compareSnapshots(snapshotDb(A.dev.path), snapshotDb(B.dev.path));
    const sB = await B.serie((await B.db.getEntertainmentCategories(uid)).categories.find((c) => c.name === cat.name), 'Especiales');
    const histB = (await B.dev.svc.db.getAllAsync('SELECT season_number s, episode_number e FROM watch_history WHERE deleted_at IS NULL ORDER BY s, e')).map((r) => `T${r.s}C${r.e}`);
    tabla('A sube, B baja', [{
        caso: 'la fila T0, la marca C0 y el historial con 0 llegan iguales',
        esperado: { a: 'ok', b: 'ok', temporadasB: [[0, 2, 0], [1, 3, 1]], historialB: ['T0C1', 'T0C2', 'T1C0'], punteroB: 'T1C1', inicialB: 'T0C1', vistosB: 3, identicos: true },
        obtenido: { a: oa.status, b: ob.status, temporadasB: sB && sB.seasons.map((x) => [x.season_number, x.episode_count, x.has_episode_zero]), historialB: histB, punteroB: sB && lbl({ season: sB.current_season, episode: sB.current_episode }), inicialB: sB && lbl({ season: sB.initial_season, episode: sB.initial_episode }), vistosB: sB && sB.watched_count, identicos: cmp.identical },
    }]);
    A.usar(); const z1 = await quiet(() => engine.syncOnce(CFG, S.T));
    B.usar(); const z2 = await quiet(() => engine.syncOnce(CFG, S.T));
    tabla('segunda sincronización', [{ caso: 'remota y local en 0 (A y B)', esperado: [[0, 0], [0, 0]], obtenido: [[z1.remoteWrites, z1.localWrites], [z2.remoteWrites, z2.localWrites]] }]);
}

// =============================================================================================
seccion(`11. Compatibilidad a (la 1.4.7, ${REF_VIEJA}, contra el servidor CON la columna) y b (la 1.4.8 contra uno SIN ella)`);
{
    // a) La 1.4.7 baja una temporada con C0, edita los capítulos y sube: el servidor conserva la marca.
    const S = await servidor();
    const uid = '00000000-0000-4000-8000-0000000076c0';
    await nuevoUsuario(S, uid);
    const N = await entorno(uid);
    const cat = await N.categoria('video');
    const s = await N.agregar(cat, 'Con C0', [[1, 3, true]], [1, 0]);
    N.usar();
    await quiet(() => engine.ensureInitialUpload(CFG));
    await quiet(() => engine.syncOnce(CFG, S.T));
    const O = await vieja.dispositivo(uid, __setDatabasePath);
    O.usar();
    await quiet(() => vieja.engine.ensureInitialUpload(CFG_VIEJA));
    const p1 = await quiet(() => vieja.engine.syncOnce(CFG_VIEJA, S.T));
    const e1 = await quiet(() => O.svc.updateSeriesWithSeasons(s.id, { name: 'Con C0', description: '', total_seasons: 1 }, [{ season_number: 1, episode_count: 5 }]));
    const p2 = await quiet(() => vieja.engine.syncOnce(CFG_VIEJA, S.T));
    const ob2 = await O.svc.db.getFirstAsync('SELECT COUNT(*) raw, SUM(blocked_at IS NOT NULL) blocked FROM outbox');
    const srv = (await S.pg.query('select episode_count, has_episode_zero from public.seasons where series_id = $1', [s.id])).rows[0];
    N.usar();
    const pn = await quiet(() => engine.syncOnce(CFG, S.T));
    const sN = await N.serie(cat, 'Con C0');
    tabla('compatibilidad a', [{
        caso: 'pull, edición y push de la 1.4.7; la marca se conserva en el servidor y en la nueva',
        esperado: { pull: 'ok', edicion: true, push: 'ok', outbox: { raw: 0, blocked: 0 }, servidor: { episode_count: 5, has_episode_zero: 1 }, nueva: 'ok', temporadaNueva: [5, 1] },
        obtenido: { pull: p1.status, edicion: !!e1.success, push: p2.status, outbox: { raw: ob2.raw, blocked: ob2.blocked || 0 }, servidor: srv, nueva: pn.status, temporadaNueva: [sN.seasons[0].episode_count, sN.seasons[0].has_episode_zero] },
    }]);

    // b) La 1.4.8 contra un servidor sin la migración: seasons queda bloqueada; el pull nunca pisa la
    // marca local; tras el SQL y "Reintentar", converge.
    const Sb = await servidor({ conNueva: false });
    const uidB = '00000000-0000-4000-8000-0000000076c1';
    await nuevoUsuario(Sb, uidB);
    const M = await entorno(uidB);
    const catB = await M.categoria('video');
    const sb = await M.agregar(catB, 'Bloqueada', [[0, 1], [1, 2, true]], [0, 1]);
    M.usar();
    await quiet(() => engine.ensureInitialUpload(CFG));
    const o1 = await quiet(() => engine.syncOnce(CFG, Sb.T));
    const bloqueadas = await D.all(M.dev, 'SELECT DISTINCT table_name t FROM outbox WHERE blocked_at IS NOT NULL');
    const serieSubio = (await Sb.pg.query('select count(*)::int n from public.series where id = $1', [sb.id])).rows[0].n;
    // Una fila de seasons que llega sin la columna (servidor viejo) no toca la marca local.
    const fila = await D.one(M.dev, 'SELECT * FROM seasons WHERE series_id = ? AND season_number = 1', [sb.id]);
    await M.dev.svc.db.runAsync('DELETE FROM outbox WHERE row_id = ?', [fila.id]);
    const remoto = { ...toRemote('seasons', fila), episode_count: 4, server_updated_at: new Date().toISOString() };
    delete remoto.has_episode_zero;
    const res = { received: 0, applied: 0, skippedPending: 0, skippedSame: 0, merged: 0, conflicts: 0 };
    D.use(M.dev);
    await engine.applyRemoteRows('seasons', [remoto], uidB, res);
    const tras = await D.one(M.dev, 'SELECT episode_count, has_episode_zero FROM seasons WHERE id = ?', [fila.id]);
    await Sb.aplicarNueva();
    M.usar();
    await M.dev.svc.db.runAsync("INSERT INTO outbox (table_name, row_id, op, created_at, attempts) VALUES ('seasons', ?, 'upsert', ?, 0)", [fila.id, new Date().toISOString()]);
    await quiet(() => engine.unblockAll());
    const o3 = await quiet(() => engine.syncOnce(CFG, Sb.T));
    const ob3 = await D.one(M.dev, 'SELECT COUNT(*) raw, SUM(blocked_at IS NOT NULL) blocked FROM outbox');
    const srvB = (await Sb.pg.query('select season_number, episode_count, has_episode_zero from public.seasons where series_id = $1 order by season_number', [sb.id])).rows.map((r) => [r.season_number, r.episode_count, r.has_episode_zero]);
    tabla('compatibilidad b', [{
        caso: 'servidor sin la migración → bloqueada → SQL → Reintentar → converge',
        esperado: { ciclo1: true, bloqueadas: ['seasons'], loDemasSube: 1, noPisaLaMarca: { episode_count: 4, has_episode_zero: 1 }, trasReintentar: 'ok', outbox: { raw: 0, blocked: 0 }, servidor: [[0, 1, 0], [1, 4, 1]] },
        obtenido: { ciclo1: ['ok', 'offline'].includes(o1.status), bloqueadas: bloqueadas.map((b) => b.t).sort(), loDemasSube: serieSubio, noPisaLaMarca: tras, trasReintentar: o3.status, outbox: { raw: ob3.raw, blocked: ob3.blocked || 0 }, servidor: srvB },
    }]);
    check('fromRemote con la marca: 1 / true / NULL / ausente → 1, 1, 0, 0 (tipo flag)', igual([{ has_episode_zero: 1 }, { has_episode_zero: true }, { has_episode_zero: null }, {}].map((r) => fromRemote('seasons', r).has_episode_zero), [1, 1, 0, 0]));
}

// =============================================================================================
seccion('12. Versión');
{
    const app = JSON.parse(leer('app.json')).expo;
    // Desde la 7.6b la versión sube: aquí basta que sea al menos la de esta subfase (1.4.8 / 22).
    const [ma, mi, pa] = String(app.version).split('.').map(Number);
    const versionNum = ma * 1000000 + mi * 1000 + pa;
    check('versión al menos 1.4.8 / versionCode 22', versionNum >= 1004008 && app.android.versionCode >= 22, `${app.version} / ${app.android.versionCode}`);
}

try { rmSync(WORK, { recursive: true, force: true }); } catch { /* conexiones abiertas en Windows */ }
console.log(fallas === 0 ? `\nFASE 7.6a: ${total} OK.` : `\n${fallas} de ${total} prueba(s) fallaron.`);
process.exit(fallas === 0 ? 0 : 1);
