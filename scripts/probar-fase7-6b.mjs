// Pruebas de la Fase 7.6b: «Reanudar» → «Continuar» / «Volver a ver» (O3). Decisiones H5–H10 y
// H16–H19, P1–P10 y los ajustes de la aprobación (guarda contra el doble toque, celdas y % de una serie
// Terminado con capítulos nuevos, P3 con sus límites, la ✕ del Registro justo después de «Volver a ver»).
//
// Tablas esperadas ESCRITAS A MANO desde las decisiones. Código real: motor (src/entertainment/), la
// fachada (src/services/db.js) sobre BD node:sqlite SINTÉTICAS en un temporal del sistema, funciones
// reales de las pantallas (extraídas con scripts/lib/extraer-pantalla.mjs), la pila real de Atrás
// (hojasAbiertas + almacenHojas) y el esquema real de supabase/migrations/ en PGlite (con el stub de
// auth). Sin esquema nuevo. Nunca toca un proyecto remoto ni datos reales; no imprime filas.
//
// Secciones:
//   1. motor: canResume, decideContinue, decideRewatch, resumePlacement (P1, P2), startLocked (H16),
//      canUnmarkFromRegistry (P4) y las celdas / % de una serie cerrada con capítulos nuevos (ajuste 2)
//   2. cola real del Registro (loadData) tras «Continuar» y «Volver a ver», en video y en lectura
//   3. H7: el historial se conserva (vistos, total, segunda vuelta, desmarcar con tope)
//   4. límite de activas (H9 desde «Reanudar», P2 desde la grilla)
//   5. flujos de pantalla: Continuar (H17, H18), sin nuevos (H6), Volver a ver (H19), cancelar, Atrás,
//      doble toque (ajuste 1) y el error P8
//   6. P2 / P3 / P4 con las funciones reales de las pantallas
//   7. D2: el título vinculado (misma transacción y la reconciliación)
//   8. outbox y sync entre 2 dispositivos
//   9. comprobaciones estáticas (con controles negativos)
//  10. versión (al menos 1.4.9 / 23)
//  11. corrección O17 (H20–H23): con vistos no se editan las temporadas ya vistas — motor
//      (structureLocks), validateSeriesForm con locks y su orden, la defensa con el handleSave real
//      (video y lectura), estáticas, y los dos huecos de la 7.6b (P2: una entrada de outbox por fila
//      al reabrir desde la grilla; D2 con «Volver a ver»); versión al menos 1.4.10 / 24
//  12. corrección 2 (visual): la grilla con el alto de alturaHoja desde el primer dibujo, anclada
//      arriba, con onRequestClose (O18); la tarjeta y la cabecera de la grilla de lectura iguales a las
//      de video (O19); sin cambios de lógica respecto de bee5aea; versión 1.4.11 / 25
//
// Cambios declarados de la 7.7a1 (sigue en 64 OK):
//   - textos de lectura (D3): «Sigue en Capítulo 3», «No hay capítulos nuevos», «Agrega capítulos y
//     vuelve a tocar «Continuar».», «Ese capítulo es de una vuelta anterior…» y, en la obra O17 de la
//     sección 11 (estructura vieja, secciones 1–5), «No puedes cambiar capítulos que ya leíste.» y «La
//     sección 4 no puede tener menos de 5 capítulos (vas en el capítulo 5 de la sección 4).»;
//   - estáticas que pasan a comparar commits (ajuste 6), una por una:
//       · sección 11, «los campos de temporadas bloqueadas…»: la lectura se mira en bee5aea (video
//         sigue en el árbol actual);
//       · sección 11, «− Temporada / − Parte pasa por canRemoveLastSeason…»: lectura bee5aea frente a
//         a81e722 (video, árbol actual frente a a81e722);
//       · sección 12, comprobación 7 «sin cambios de lógica…»: las funciones de 4331f6f frente a
//         bee5aea (antes, el árbol actual frente a bee5aea; el diff de carpetas ya era bee5aea..4331f6f).
//
// Uso: node scripts/probar-fase7-6b.mjs
import { extraer, instanciar as instanciarPantalla } from './lib/extraer-pantalla.mjs'; // antes que test-hooks
import { parse as parseBabel } from '@babel/parser'; // también antes que test-hooks (su hook de .json lo rompe)
import './lib/test-hooks.mjs';
import { rmSync, mkdirSync, readFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { PGlite } from '@electric-sql/pglite';

process.env.TZ = 'America/Guayaquil';

const { createDevices, engine, quiet } = await import('./lib/sync-devices.mjs');
const { createPgliteTransport } = await import('./lib/pglite-transport.mjs');
const { snapshotDb, compareSnapshots } = await import('./comparar-sync.mjs');
const { DEFAULT_SYNC_CONFIG } = await import('../src/sync/config.ts');
const { DEV_FLAGS } = await import('../src/services/devFlags.js');
const { LATEST_VERSION } = await import('../src/services/migrations.js');
const utils = await import('../src/services/backlogUtils.js');
const motorCola = await import('../src/entertainment/queue.ts');
const motorDetalle = await import('../src/entertainment/seriesDetail.ts');
const motorInicio = await import('../src/entertainment/start.ts');
const motorReanudar = await import('../src/entertainment/resume.ts');
const motorCategoria = await import('../src/entertainment/category.ts');
const motorVinculo = await import('../src/entertainment/link.ts');
const { DEPS_BUSQUEDA } = await import('./lib/deps-busqueda.mjs'); // 7.8a: dependencias nuevas de handleSave (sin metadatos)
const pila = await import('../src/hooks/hojasAbiertas.js');
const almacen = await import('../src/hooks/almacenHojas.js');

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
const HIST = { video: 'watch_history', reading: 'reading_history' };
const REF_ANTERIOR = '236d079'; // cierre de la 7.6a
const CFG = { ...DEFAULT_SYNC_CONFIG, enabled: true };

const WORK = join(tmpdir(), 'registro-pruebas-fase7-6b').replace(/\\/g, '/');
try { rmSync(WORK, { recursive: true, force: true }); } catch { /* archivos abiertos de una ejecución anterior */ }
mkdirSync(WORK, { recursive: true });
const D = createDevices(`${WORK}/disp`);
let nBD = 0;
const UID = '00000000-0000-4000-8000-0000000076b1'; // uid SINTÉTICO
const lbl = (r) => (r ? `T${r.season}C${r.episode}` : null);
const etiquetaItem = (i) => `${i.seriesName}·T${i.season}C${i.episode}`;
const ptr = (s) => lbl({ season: s.current_season, episode: s.current_episode });
const ini = (s) => lbl({ season: s.initial_season, episode: s.initial_episode });

// Hojas (useSheet) que registran y eligen, en cada confirm, la primera acción cuyo texto está en la lista.
function hojas(eleccion = []) {
    const lista = Array.isArray(eleccion) ? eleccion : [eleccion];
    const registro = [];
    return {
        registro,
        informar: (titulo, mensaje) => { registro.push({ titulo, mensaje }); },
        avisar: ({ titulo, mensaje }) => { registro.push({ titulo, mensaje, aviso: true }); },
        confirm: async ({ titulo, mensaje, acciones }) => {
            registro.push({ titulo, mensaje, botones: (acciones || []).map((a) => a.texto) });
            const a = (acciones || []).find((x) => lista.includes(x.texto));
            return a ? a.clave : null;
        },
    };
}
const titulos = (H) => H.registro.map((r) => r.titulo);
// 7.7a2 (ajuste de arnés declarado): readWhole / setReadWhole y la categoría de las colocaciones (null → K = 1).
const instanciar = (ext, deps) => instanciarPantalla(ext, { ...utils, ...motorCola, ...motorDetalle, ...motorCategoria, ...motorVinculo, link: null, newType: null, newStartYear: '', readWhole: false, setReadWhole: () => {}, category: null, currentCategory: null, ...DEPS_BUSQUEDA, ...deps });

// La fachada con un registro de las llamadas (método, en orden).
function espiar(db) {
    const llamadas = [];
    return { llamadas, db: new Proxy(db, { get(t, p) { const v = t[p]; return typeof v === 'function' ? (...a) => { llamadas.push(p); return v.apply(t, a); } : v; } }) };
}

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
    const categoria = async (type, limite = 10) => {
        const res = ok(await db.addEntertainmentCategory(uid, { name: `Cat ${type} ${++nBD}`, type, startDate: '2026-11-01', daysOfWeek: { Monday: 1, Tuesday: 1, Wednesday: 1, Thursday: 1, Friday: 1, Saturday: 1, Sunday: 1 }, frequency: type === 'reading' ? 1 : 0, seriesCount: limite, description: null }), 'addEntertainmentCategory');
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
    const agregar = async (cat, name, temporadas, inicio = [1, 1], link = null) => {
        ok(await quiet(() => db.addSeriesWithSeasons({
            category_id: cat.id, name, description: '', status: 'Nueva', current_season: inicio[0], current_episode: inicio[1], total_seasons: temporadas.length,
        }, temporadas.map(([n, c, z]) => ({ season_number: n, episode_count: c, has_episode_zero: z ? 1 : 0 })), link)), 'addSeriesWithSeasons');
        await pausa(3);
        return serie(cat, name);
    };
    // Marca vistos de a uno (timestamps crecientes, como en la app) y fija el puntero/estado.
    let reloj = Date.UTC(2026, 10, 20, 12);
    const marcar = async (type, s, capitulos, final) => {
        for (const [i, [sn, en]] of capitulos.entries()) {
            const ultimo = i === capitulos.length - 1;
            const sig = ultimo ? final : { season: capitulos[i + 1][0], episode: capitulos[i + 1][1], status: 'Mirando' };
            ok(await quiet(() => db.markEpisodesWatched(s.id, type, [{ season: sn, episode: en }], sig, (reloj += 60000))), 'markEpisodesWatched');
        }
        await pausa(3);
    };
    // Editar las temporadas sin tocar el puntero ni el inicio (serie con vistos, H4).
    const editarTemporadas = async (s, temporadas) => {
        ok(await quiet(() => db.updateSeriesWithSeasons(s.id, { name: s.name, description: '', total_seasons: temporadas.length },
            temporadas.map(([n, c, z]) => ({ season_number: n, episode_count: c, has_episode_zero: z ? 1 : 0 })))), 'updateSeriesWithSeasons');
        await pausa(3);
    };
    const historial = async (type, s, vivas = true) =>
        (await dev.svc.db.getFirstAsync(`SELECT COUNT(*) n FROM ${HIST[type]} WHERE series_id = ?${vivas ? ' AND deleted_at IS NULL' : ''}`, [s.id])).n;
    return { dev, db, uid, user: { id: uid }, usar, ok, categoria, lista, serie, agregar, marcar, editarTemporadas, historial };
}

// Capítulos 1..n de la temporada 1: [[1, 1], [1, 2], …].
const caps = (n, t = 1, desde = 1) => Array.from({ length: n - desde + 1 }, (_, i) => [t, desde + i]);
const fin = (sn, en, status = 'Terminado') => ({ season: sn, episode: en, status });

// Cola real del Registro (loadData) en la pestaña de pendientes o de vistos.
async function registro(E, type, cat, pestana = 'pending') {
    let items = null, raw = null;
    const noop = () => {};
    const cap = { setRawSeries: (v) => { raw = v; }, setItems: (v) => { items = v; }, setLoading: noop, setCurrentCategory: noop, setCounts: noop };
    let loadData;
    if (type === 'video') {
        const calculateGlobalBacklog = instanciar(extraer(REG.video, 'calculateGlobalBacklog'), { setHeaderBacklog: noop, currentCategory: cat });
        loadData = instanciar(extraer(REG.video, 'loadData'), { ...cap, db: E.db, user: E.user, category: cat, tab: pestana, calculateGlobalBacklog });
    } else {
        loadData = instanciar(extraer(REG.reading, 'loadData'), { ...cap, db: E.db, user: E.user, category: cat, currentTab: pestana, setBacklogInfo: noop, console });
    }
    await quiet(() => loadData());
    return { items: items || [], raw: raw || [] };
}
const cola = async (E, type, cat) => (await registro(E, type, cat)).items.map(etiquetaItem);

// Las funciones reales de «Reanudar» de una pantalla, con su estado (pestaña, hoja H19, recargas).
function pantalla(E, type, cat, originalList, eleccion = [], { resumeBusy = { current: false } } = {}) {
    const H = hojas(eleccion);
    const espia = espiar(E.db);
    const estado = { tab: 'En espera', rewatch: null, recargas: 0, editado: null };
    const comunes = { originalList, db: espia.db, ...H, setCurrentStatusTab: (t) => { estado.tab = t; }, fetchSeries: () => { estado.recargas++; }, setRewatchSeries: (s) => { estado.rewatch = s; } };
    const continueSeries = instanciar(extraer(PANT[type], 'continueSeries'), { ...comunes, handleEdit: (s) => { estado.editado = s.name; } });
    const handleResume = instanciar(extraer(PANT[type], 'handleResume'), { ...comunes, resumeBusy, category: cat, currentCategory: cat, continueSeries });
    const confirmRewatch = (inicio) => instanciar(extraer(PANT[type], 'confirmRewatch'), { ...comunes, resumeBusy, rewatchSeries: estado.rewatch })(inicio);
    const closeRewatch = () => instanciar(extraer(PANT[type], 'closeRewatch'), { ...comunes, resumeBusy })();
    return { H, espia, estado, resumeBusy, handleResume, confirmRewatch, closeRewatch };
}

// =============================================================================================
seccion('1. Motor: canResume, decideContinue, decideRewatch, colocación (P1, P2), H16, P4 y ajuste 2');
{
    const M = motorReanudar;
    const seis = (extra = {}) => ({ s_id: 'S', status: 'Terminado', current_season: 6, current_episode: 20, initial_season: 1, initial_episode: 1, seasons: [1, 2, 3, 4, 5, 6].map((n) => ({ season_number: n, episode_count: 20 })), watched_count: 120, ...extra });
    const conT7 = (z = 0) => seis({ seasons: [...seis().seasons, { season_number: 7, episode_count: 10, has_episode_zero: z }] });
    const cont = (s) => { const d = M.decideContinue(s); return d.kind === 'continue' ? lbl(d.pointer) : d.kind; };
    tabla('decideContinue (P9: el puntero de una serie cerrada es el último visto)', [
        { caso: '6×20 → la T6 pasa a 21: T6C21', esperado: 'T6C21', obtenido: cont(seis({ seasons: seis().seasons.map((t) => (t.season_number === 6 ? { ...t, episode_count: 21 } : t)) })) },
        { caso: 'temporada nueva T7: T7C1', esperado: 'T7C1', obtenido: cont(conT7()) },
        { caso: 'T7 con la marca de capítulo 0: T7C0', esperado: 'T7C0', obtenido: cont(conT7(1)) },
        { caso: 'En espera en T0C2 con T1 (C0) agregada: T1C0', esperado: 'T1C0', obtenido: cont({ status: 'En espera', current_season: 0, current_episode: 2, seasons: [{ season_number: 0, episode_count: 2 }, { season_number: 1, episode_count: 3, has_episode_zero: 1 }] }) },
        { caso: 'temporada vacía en medio (T7 con 0): T8C1', esperado: 'T8C1', obtenido: cont(seis({ seasons: [...seis().seasons, { season_number: 7, episode_count: 0 }, { season_number: 8, episode_count: 5 }] })) },
        { caso: 'sin capítulos nuevos: noNew', esperado: 'noNew', obtenido: cont(seis()) },
        { caso: 'un C0 agregado a la T6 (antes del puntero) no es nuevo: noNew', esperado: 'noNew', obtenido: cont(seis({ seasons: seis().seasons.map((t) => (t.season_number === 6 ? { ...t, has_episode_zero: 1 } : t)) })) },
        { caso: 'en Mirando no aplica: none', esperado: 'none', obtenido: cont(seis({ status: 'Mirando' })) },
    ]);
    const estT0 = { status: 'Terminado', seasons: [{ season_number: 0, episode_count: 2, has_episode_zero: 1 }, { season_number: 1, episode_count: 3, has_episode_zero: 1 }, { season_number: 2, episode_count: 4 }] };
    const rew = (s, ref) => { const d = M.decideRewatch(s, ref); return d.kind === 'rewatch' ? { status: d.status, puntero: lbl(d.pointer), inicio: lbl(d.initial) } : d.kind === 'error' ? { error: d.code, ref: lbl(d.ref) } : d.kind; };
    tabla('decideRewatch y el inicio por defecto (H19)', [
        { caso: 'inicio por defecto con T0 y C0: T1C1 (no T0 ni C0)', esperado: 'T1C1', obtenido: lbl(M.defaultRewatchStart(estT0)) },
        { caso: 'inicio por defecto sin T1: el primero válido (T2C1)', esperado: 'T2C1', obtenido: lbl(M.defaultRewatchStart({ seasons: [{ season_number: 2, episode_count: 3 }] })) },
        { caso: 'con el inicio por defecto: Nueva, puntero = inicio = T1C1', esperado: { status: 'Nueva', puntero: 'T1C1', inicio: 'T1C1' }, obtenido: rew(estT0, { season: 1, episode: 1 }) },
        { caso: 'a la mitad (T2C3)', esperado: { status: 'Nueva', puntero: 'T2C3', inicio: 'T2C3' }, obtenido: rew(estT0, { season: 2, episode: 3 }) },
        { caso: 'en T0 · C0', esperado: { status: 'Nueva', puntero: 'T0C0', inicio: 'T0C0' }, obtenido: rew(estT0, { season: 0, episode: 0 }) },
        { caso: 'un inicio que no existe (T2C9) se rechaza', esperado: { error: 'inicioInexistente', ref: 'T2C9' }, obtenido: rew(estT0, { season: 2, episode: 9 }) },
        { caso: 'en Mirando no aplica: none', esperado: 'none', obtenido: rew({ ...estT0, status: 'Mirando' }, { season: 1, episode: 1 }) },
    ]);
    const A = { id: 'A', status: 'Mirando', watched_count: 5, interleave_offset: 0, current_season: 1, current_episode: 6, seasons: [{ season_number: 1, episode_count: 10 }] };
    const B = { id: 'B', status: 'Mirando', watched_count: 6, interleave_offset: -1, current_season: 1, current_episode: 7, seasons: [{ season_number: 1, episode_count: 10 }] };
    const S = { id: 'S', status: 'Terminado', watched_count: 20, interleave_offset: 3, current_season: 1, current_episode: 20, seasons: [{ season_number: 1, episode_count: 22 }] };
    const P = { ...A, id: 'P', status: 'Pausado' };
    tabla('resumePlacement (H8, P1, P2)', [
        { caso: 'con otras en la cola (r0 = 5): 5 − 20 = −15', esperado: -15, obtenido: M.resumePlacement(S, [A, B, S]).interleaveOffset },
        { caso: 'P2, después de marcar 2: 5 − 22 = −17', esperado: -17, obtenido: M.resumePlacement(S, [A, B, S], 2).interleaveOffset },
        { caso: 'P1, sin otras en la cola (una pausada y otra terminada no cuentan): el offset no cambia (3)', esperado: 3, obtenido: M.resumePlacement(S, [S, P, { ...S, id: 'T' }]).interleaveOffset },
        { caso: 'con s_id (getFullWatchlist) también se excluye a sí misma', esperado: -15, obtenido: M.resumePlacement({ ...S, id: undefined, s_id: 'S' }, [{ ...A, id: undefined, s_id: 'A' }, { ...S, id: undefined, s_id: 'S' }]).interleaveOffset },
    ]);
    tabla('canResume (H5)', [
        { caso: 'Nueva / Mirando / Pausado / En espera / Terminado', esperado: [false, false, false, true, true], obtenido: ['Nueva', 'Mirando', 'Pausado', 'En espera', 'Terminado'].map((status) => M.canResume({ status })) },
    ]);
    const filasH16 = [
        { caso: 'Nueva sin vistos', s: { status: 'Nueva', watched_count: 0 }, esperado: false },
        { caso: 'Mirando con vistos', s: { status: 'Mirando', watched_count: 3 }, esperado: true },
        { caso: 'Nueva tras «Volver a ver», con los vistos de la vuelta anterior', s: { status: 'Nueva', watched_count: 20 }, esperado: false },
        { caso: 'Mirando tras marcar el primero de la vuelta nueva', s: { status: 'Mirando', watched_count: 21 }, esperado: true },
        { caso: 'Terminado con vistos', s: { status: 'Terminado', watched_count: 20 }, esperado: true },
    ];
    tabla('H16: startLocked = vistos > 0 y no Nueva', filasH16.map((f) => ({ caso: f.caso, esperado: f.esperado, obtenido: motorInicio.startLocked(f.s) })));
    const reglaVieja = (s) => motorCola.watchedCount(s) > 0; // 7.6a: bloquearía la serie tras «Volver a ver»
    check('H16: control negativo — la regla de la 7.6a no pasa la tabla (bloquea la Nueva con vistos viejos); formStartContext usa la nueva',
        !filasH16.every((f) => reglaVieja(f.s) === f.esperado) && motorDetalle.formStartContext({ status: 'Nueva', watched_count: 20, seasons: [] }).startLocked === false);
    const base = { status: 'Mirando', initial_season: 1, initial_episode: 1, current_season: 1, current_episode: 4, seasons: [{ season_number: 1, episode_count: 5 }, { season_number: 2, episode_count: 5 }] };
    const un = (s, e, extra = {}) => M.canUnmarkFromRegistry({ ...base, ...extra }, { season: s, episode: e });
    tabla('canUnmarkFromRegistry (P4: solo la vuelta actual)', [
        { caso: 'Mirando en T1C4: T1C1 sí, T1C3 sí, T1C4 (aún no visto) no', esperado: [true, true, false], obtenido: [un(1, 1), un(1, 3), un(1, 4)] },
        { caso: 'Terminado en T2C5 (el último visto): T2C5 sí', esperado: true, obtenido: un(2, 5, { status: 'Terminado', current_season: 2, current_episode: 5 }) },
        { caso: 'Nueva tras «Volver a ver» desde T1C1: T2C5 y T1C1 (vuelta anterior) no', esperado: [false, false], obtenido: [un(2, 5, { status: 'Nueva', current_episode: 1 }), un(1, 1, { status: 'Nueva', current_episode: 1 })] },
        { caso: 'vuelta empezada en T2C1, Mirando en T2C3: T1C5 (antes del inicio) no, T2C2 sí', esperado: [false, true], obtenido: [un(1, 5, { initial_season: 2, current_season: 2, current_episode: 3 }), un(2, 2, { initial_season: 2, current_season: 2, current_episode: 3 })] },
        { caso: 'sin la serie en la lista (pausada): sin guarda', esperado: true, obtenido: M.canUnmarkFromRegistry(undefined, { season: 1, episode: 1 }) },
    ]);
    const cerrada = (status) => ({ status, initial_season: 1, initial_episode: 1, current_season: 1, current_episode: 3, seasons: [{ season_number: 1, episode_count: 4 }] });
    const celdas = (s) => [1, 2, 3, 4].map((e) => motorInicio.chapterCellState(s, 1, e));
    const pct = (s) => { const p = motorInicio.progressFromStart(s); return p && `${p.percent}% (${p.done}/${p.total})`; };
    tabla('ajuste 2: serie cerrada 1×3 editada a 1×4 (motor)', [
        { caso: 'Terminado: C4 pendiente; 75 % (3/4)', esperado: { celdas: ['visto', 'visto', 'visto', 'pendiente'], pct: '75% (3/4)' }, obtenido: { celdas: celdas(cerrada('Terminado')), pct: pct(cerrada('Terminado')) } },
        { caso: 'En espera: C4 pendiente; 75 % (3/4) (como antes)', esperado: { celdas: ['visto', 'visto', 'actual', 'pendiente'], pct: '75% (3/4)' }, obtenido: { celdas: celdas(cerrada('En espera')), pct: pct(cerrada('En espera')) } },
        { caso: 'Terminado en el último (1×4 en T1C4): todo visto, 100 % (sin cambio)', esperado: { celdas: ['visto', 'visto', 'visto', 'visto'], pct: '100% (4/4)' }, obtenido: { celdas: celdas({ ...cerrada('Terminado'), current_episode: 4 }), pct: pct({ ...cerrada('Terminado'), current_episode: 4 }) } },
    ]);
    // Con datos reales: la grilla real cierra la serie y la fachada la edita (video y lectura).
    const filas = [];
    for (const type of ['video', 'reading']) {
        const E = await entorno();
        const cat = await E.categoria(type);
        const s0 = await E.agregar(cat, 'Corta', [[1, 3]]);
        const H = hojas(['Marcar', 'Terminado']);
        const updateToChapter = instanciar(extraer(PANT[type], 'updateToChapter'), { activeSeries: s0, originalList: [s0], category: cat, db: E.db, ...H, fetchSeries: () => {}, setActiveSeries: () => {} });
        await quiet(() => updateToChapter(s0.id, 1, 3));
        await E.editarTemporadas(await E.serie(cat, 'Corta'), [[1, 4]]);
        const s = await E.serie(cat, 'Corta');
        filas.push({ caso: `${type}: Terminado 1×3 → 1×4`, esperado: { status: 'Terminado', celdas: ['visto', 'visto', 'visto', 'pendiente'], pct: '75% (3/4)' }, obtenido: { status: s.status, celdas: celdas(s), pct: pct(s) } });
    }
    tabla('ajuste 2 con la grilla real y la fachada (la grilla muestra C4 pendiente y el % baja antes de «Continuar»)', filas);
}

// =============================================================================================
seccion('2. Cola real del Registro tras «Continuar» y «Volver a ver» (H8), en video y en lectura');
{
    const filasC = [], filasV = [];
    for (const type of ['video', 'reading']) {
        for (const modo of ['continuar', 'volver']) {
            const E = await entorno();
            const cat = await E.categoria(type);
            // S se crea primero (sort_order 1); A y B después. S se cierra con 2 vistos; A y B van por el 4.
            const S0 = await E.agregar(cat, 'S', [[1, 2]]);
            const A0 = await E.agregar(cat, 'A', [[1, 6]]);
            const B0 = await E.agregar(cat, 'B', [[1, 6]]);
            await E.marcar(type, S0, caps(2), fin(1, 2));
            await E.marcar(type, A0, caps(4), fin(1, 5, 'Mirando'));
            await E.marcar(type, B0, caps(4), fin(1, 5, 'Mirando'));
            await E.editarTemporadas(await E.serie(cat, 'S'), [[1, 4]]);
            const antesAB = (await E.lista(cat)).filter((x) => x.name !== 'S').map((x) => [x.name, x.sort_order, x.interleave_offset]);
            const lista = await E.lista(cat);
            const P = pantalla(E, type, cat, lista, modo === 'continuar' ? ['Continuar'] : [type === 'video' ? 'Volver a ver' : 'Volver a leer']);
            await quiet(() => P.handleResume(lista.find((x) => x.name === 'S')));
            if (modo === 'volver') await quiet(() => P.confirmRewatch({ season: 1, episode: 1 }));
            const S = await E.serie(cat, 'S');
            const despuesAB = (await E.lista(cat)).filter((x) => x.name !== 'S').map((x) => [x.name, x.sort_order, x.interleave_offset]);
            const obtenido = { cola: await cola(E, type, cat), offsetS: S.interleave_offset, sortS: S.sort_order, demasIguales: igual(antesAB, despuesAB) };
            if (modo === 'continuar') {
                filasC.push({ caso: `${type}: S (2 vistos, sort 1) continúa en T1C3; A y B van por el 5`, esperado: { cola: ['A·T1C5', 'B·T1C5', 'S·T1C3', 'A·T1C6', 'B·T1C6', 'S·T1C4'], offsetS: 2, sortS: 4, demasIguales: true }, obtenido });
            } else {
                filasV.push({ caso: `${type}: S vuelve a ver desde T1C1 (2 vistos viejos)`, esperado: { cola: ['A·T1C5', 'B·T1C5', 'S·T1C1', 'A·T1C6', 'B·T1C6', 'S·T1C2', 'S·T1C3', 'S·T1C4'], offsetS: 2, sortS: 4, demasIguales: true }, obtenido });
            }
        }
    }
    tabla('«Continuar»: al final de la vuelta en curso, sin salir atrasada (C2); A y B no cambian', filasC);
    tabla('«Volver a ver»: al final de la vuelta en curso; A y B no cambian', filasV);
}

// =============================================================================================
seccion('3. H7: el historial se conserva');
{
    const filasV = [], filasS = [], filasD = [];
    for (const type of ['video', 'reading']) {
        const E = await entorno();
        const cat = await E.categoria(type);
        const s0 = await E.agregar(cat, 'R', [[1, 4]]);
        await E.agregar(cat, 'Otra', [[1, 9]]);
        await E.marcar(type, s0, caps(4), fin(1, 4));
        const total0 = E.ok(await E.db.getCategoryWatchedTotal(cat.id), 'total').total;
        const primera = (await E.dev.svc.db.getAllAsync(`SELECT id FROM ${HIST[type]} WHERE series_id = ? AND deleted_at IS NULL ORDER BY id`, [s0.id])).map((r) => r.id);
        const lista = await E.lista(cat);
        const P = pantalla(E, type, cat, lista, [type === 'video' ? 'Volver a ver' : 'Volver a leer']);
        await quiet(() => P.handleResume(lista.find((x) => x.name === 'R')));
        await quiet(() => P.confirmRewatch({ season: 1, episode: 2 }));
        const s1 = await E.serie(cat, 'R');
        const total1 = E.ok(await E.db.getCategoryWatchedTotal(cat.id), 'total').total;
        filasV.push({ caso: `${type}: «Volver a ver» desde T1C2`, esperado: { vistos: [4, 4], total: [total0, total0], status: 'Nueva', puntero: 'T1C2', inicio: 'T1C2' }, obtenido: { vistos: [4, s1.watched_count], total: [total0, total1], status: s1.status, puntero: ptr(s1), inicio: ini(s1) } });
        // La segunda vuelta suma filas (grilla real, hacia adelante hasta T1C3).
        const Hf = hojas(['Marcar']);
        const adelante = instanciar(extraer(PANT[type], 'updateToChapter'), { activeSeries: s1, originalList: await E.lista(cat), category: cat, db: E.db, ...Hf, fetchSeries: () => {}, setActiveSeries: () => {} });
        await quiet(() => adelante(s1.id, 1, 3));
        const s2 = await E.serie(cat, 'R');
        filasS.push({ caso: `${type}: marcar T1C2 y T1C3 en la segunda vuelta`, esperado: { vistos: 6, total: total0 + 2, status: 'Mirando', puntero: 'T1C4' }, obtenido: { vistos: s2.watched_count, total: E.ok(await E.db.getCategoryWatchedTotal(cat.id), 'total').total, status: s2.status, puntero: ptr(s2) } });
        // Desmarcar desde T1C2 borra las filas de la segunda vuelta; T1C1 (antes del inicio) no se toca.
        const Hb = hojas(['Desmarcar']);
        const atras = instanciar(extraer(PANT[type], 'updateToChapter'), { activeSeries: s2, originalList: await E.lista(cat), category: cat, db: E.db, ...Hb, fetchSeries: () => {}, setActiveSeries: () => {} });
        await quiet(() => atras(s2.id, 1, 2));
        const s3 = await E.serie(cat, 'R');
        const Ha = hojas();
        const antes = instanciar(extraer(PANT[type], 'updateToChapter'), { activeSeries: s3, originalList: await E.lista(cat), category: cat, db: E.db, ...Ha, fetchSeries: () => {}, setActiveSeries: () => {} });
        await quiet(() => antes(s3.id, 1, 1));
        const vivasPrimera = (await E.dev.svc.db.getAllAsync(`SELECT id FROM ${HIST[type]} WHERE series_id = ? AND deleted_at IS NULL ORDER BY id`, [s0.id])).map((r) => r.id);
        filasD.push({ caso: `${type}: desmarcar desde T1C2 y tocar T1C1`, esperado: { vistos: 4, primeraIntacta: true, hojaAntes: 'Antes del inicio', puntero: 'T1C2' }, obtenido: { vistos: (await E.serie(cat, 'R')).watched_count, primeraIntacta: igual(vivasPrimera, primera), hojaAntes: Ha.registro[0] && Ha.registro[0].titulo, puntero: ptr(await E.serie(cat, 'R')) } });
    }
    tabla('«Volver a ver» no baja los vistos ni el total de la categoría', filasV);
    tabla('la segunda vuelta suma filas', filasS);
    tabla('desmarcar en la segunda vuelta nunca borra filas de la primera (tope del inicio)', filasD);
}

// =============================================================================================
seccion('4. Límite de activas: H9 desde «Reanudar» y P2 desde la grilla');
{
    const filas9 = [], filasP2 = [];
    for (const type of ['video', 'reading']) {
        const E = await entorno();
        const cat = await E.categoria(type, 2);
        const s0 = await E.agregar(cat, 'Cerrada', [[1, 2]]);
        await E.marcar(type, s0, caps(2), fin(1, 2));
        await E.editarTemporadas(await E.serie(cat, 'Cerrada'), [[1, 4]]);
        await E.agregar(cat, 'A', [[1, 3]]);
        await E.agregar(cat, 'B', [[1, 3]]);
        const lista = await E.lista(cat);
        const P = pantalla(E, type, cat, lista, ['Continuar']);
        await quiet(() => P.handleResume(lista.find((x) => x.name === 'Cerrada')));
        const unidad = type === 'video' ? 'series' : 'obras';
        filas9.push({ caso: `${type}: 2 activas de 2`, esperado: { hojas: [{ titulo: 'Límite Alcanzado', mensaje: `Máximo 2 ${unidad} activas.` }], escrituras: [], status: 'Terminado' }, obtenido: { hojas: P.H.registro, escrituras: P.espia.llamadas, status: (await E.serie(cat, 'Cerrada')).status } });
        // P2: tocar el C3 nuevo en la grilla de la serie cerrada, con el límite lleno.
        const s = lista.find((x) => x.name === 'Cerrada');
        const H = hojas(['Marcar']);
        const updateToChapter = instanciar(extraer(PANT[type], 'updateToChapter'), { activeSeries: s, originalList: lista, category: cat, db: E.db, ...H, fetchSeries: () => {}, setActiveSeries: () => {} });
        await quiet(() => updateToChapter(s.id, 1, 3));
        filasP2.push({ caso: `${type}: grilla de la serie cerrada, tocar T1C3`, esperado: { hojas: ['Límite Alcanzado'], historial: 2, status: 'Terminado' }, obtenido: { hojas: titulos(H), historial: await E.historial(type, s), status: (await E.serie(cat, 'Cerrada')).status } });
    }
    tabla('H9: «Límite Alcanzado» antes de abrir la hoja, sin escribir', filas9);
    tabla('P2: con el límite lleno la grilla no reabre la serie (informar, nada marcado)', filasP2);
}

// =============================================================================================
seccion('5. Flujos de pantalla: Continuar, sin nuevos, Volver a ver, cancelar, Atrás, doble toque y P8');
{
    const TX = {
        video: { volver: 'Volver a ver', sigue: 'Sigue en T1 · C3', sinNuevos: 'No hay capítulos nuevos', editar: 'Editar serie', mensaje: 'Continúa donde quedó o vuelve a verla desde el inicio que elijas.' },
        reading: { volver: 'Volver a leer', sigue: 'Sigue en Capítulo 3', sinNuevos: 'No hay capítulos nuevos', /* 7.7a1, D3 */ editar: 'Editar obra', mensaje: 'Continúa donde quedó o vuelve a leerla desde el inicio que elijas.' },
    };
    const preparar = async (type, editar = true) => {
        const E = await entorno();
        const cat = await E.categoria(type);
        const s0 = await E.agregar(cat, 'Una serie con un nombre bastante largo para la tarjeta', [[1, 2]]);
        await E.marcar(type, s0, caps(2), fin(1, 2));
        if (editar) await E.editarTemporadas(await E.serie(cat, s0.name), [[1, 4]]);
        return { E, cat, nombre: s0.name };
    };
    const fC = [], fN = [], fV = [], fX = [], fA = [], fD = [], fE = [];
    for (const type of ['video', 'reading']) {
        const T = TX[type];
        // Continuar (H17, H18).
        {
            const { E, cat, nombre } = await preparar(type);
            const lista = await E.lista(cat);
            const P = pantalla(E, type, cat, lista, ['Continuar']);
            await quiet(() => P.handleResume(lista[0]));
            const s = await E.serie(cat, nombre);
            fC.push({ caso: `${type}: Reanudar → Continuar`, esperado: { hojas: [{ titulo: 'Reanudar', mensaje: T.mensaje, botones: ['Continuar', T.volver, 'Cancelar'] }, { titulo: T.sigue, mensaje: nombre, aviso: true }], tab: 'Viendo', recargas: 1, status: 'Mirando', puntero: 'T1C3', inicio: 'T1C1', guarda: false }, obtenido: { hojas: P.H.registro, tab: P.estado.tab, recargas: P.estado.recargas, status: s.status, puntero: ptr(s), inicio: ini(s), guarda: P.resumeBusy.current } });
        }
        // Sin capítulos nuevos → «Editar serie» abre la edición; no reanuda.
        {
            const { E, cat, nombre } = await preparar(type, false);
            const lista = await E.lista(cat);
            const P = pantalla(E, type, cat, lista, ['Continuar', T.editar]);
            await quiet(() => P.handleResume(lista[0]));
            fN.push({ caso: `${type}: Continuar sin nuevos → ${T.editar}`, esperado: { hojas: ['Reanudar', T.sinNuevos], editado: nombre, escrituras: [], status: 'Terminado', guarda: false }, obtenido: { hojas: titulos(P.H), editado: P.estado.editado, escrituras: P.espia.llamadas, status: (await E.serie(cat, nombre)).status, guarda: P.resumeBusy.current } });
        }
        // Volver a ver → hoja H19 → confirmar en T1C2.
        {
            const { E, cat, nombre } = await preparar(type);
            const lista = await E.lista(cat);
            const P = pantalla(E, type, cat, lista, [T.volver]);
            await quiet(() => P.handleResume(lista[0]));
            const abierta = { hoja: P.estado.rewatch && P.estado.rewatch.name, guarda: P.resumeBusy.current };
            await quiet(() => P.confirmRewatch({ season: 1, episode: 2 }));
            const s = await E.serie(cat, nombre);
            fV.push({ caso: `${type}: ${T.volver} → confirmar T1C2`, esperado: { abierta: { hoja: nombre, guarda: 'hoja' }, cerrada: null, tab: 'Viendo', status: 'Nueva', puntero: 'T1C2', inicio: 'T1C2', vistos: 2, guarda: false, escrituras: ['resumeSeries'] }, obtenido: { abierta, cerrada: P.estado.rewatch, tab: P.estado.tab, status: s.status, puntero: ptr(s), inicio: ini(s), vistos: s.watched_count, guarda: P.resumeBusy.current, escrituras: P.espia.llamadas } });
        }
        // Cancelar la hoja: nada cambia.
        {
            const { E, cat, nombre } = await preparar(type);
            const lista = await E.lista(cat);
            const P = pantalla(E, type, cat, lista, [T.volver]);
            await quiet(() => P.handleResume(lista[0]));
            P.closeRewatch();
            const s = await E.serie(cat, nombre);
            fX.push({ caso: `${type}: ${T.volver} → Cancelar`, esperado: { hoja: null, guarda: false, escrituras: [], status: 'Terminado', puntero: 'T1C2' }, obtenido: { hoja: P.estado.rewatch, guarda: P.resumeBusy.current, escrituras: P.espia.llamadas, status: s.status, puntero: ptr(s) } });
        }
        // Atrás con la pila real: la hoja (almacenHojas) y, encima, el panel desplegado (PuntoInicio).
        {
            const { E, cat, nombre } = await preparar(type);
            const lista = await E.lista(cat);
            const P = pantalla(E, type, cat, lista, [T.volver]);
            await quiet(() => P.handleResume(lista[0]));
            const pasos = [];
            almacen.ponerHoja('hoja-volver', { onClose: () => { pasos.push('hoja'); P.closeRewatch(); }, centrada: true, children: null });
            const quitarPanel = pila.registrarHoja(() => { pasos.push('panel'); });
            pila.cerrarHojaAbierta(); // pliega el panel
            quitarPanel();
            const trasPanel = { hoja: P.estado.rewatch && P.estado.rewatch.name };
            pila.cerrarHojaAbierta(); // cierra la hoja (onClose = closeRewatch)
            almacen.quitarHoja('hoja-volver');
            const s = await E.serie(cat, nombre);
            fA.push({ caso: `${type}: Atrás dos veces`, esperado: { pasos: ['panel', 'hoja'], trasPanel: { hoja: nombre }, hoja: null, pilaVacia: true, escrituras: [], status: 'Terminado' }, obtenido: { pasos, trasPanel, hoja: P.estado.rewatch, pilaVacia: !pila.hayHojaAbierta(), escrituras: P.espia.llamadas, status: s.status } });
        }
        // Ajuste 1: dos toques en el mismo cuadro → una hoja y una escritura (con control negativo).
        {
            const { E, cat, nombre } = await preparar(type);
            const lista = await E.lista(cat);
            const P = pantalla(E, type, cat, lista, ['Continuar']);
            await quiet(() => Promise.all([P.handleResume(lista[0]), P.handleResume(lista[0])]));
            const conGuarda = { hojasReanudar: titulos(P.H).filter((t) => t === 'Reanudar').length, escrituras: P.espia.llamadas.filter((m) => m === 'resumeSeries').length, error: titulos(P.H).includes('Error'), status: (await E.serie(cat, nombre)).status };
            // Control negativo: una guarda que nunca queda puesta (como sin el useRef).
            const otro = await preparar(type);
            const lista2 = await otro.E.lista(otro.cat);
            const sinGuarda = { get current() { return false; }, set current(_v) { /* no guarda */ } };
            const Q = pantalla(otro.E, type, otro.cat, lista2, ['Continuar'], { resumeBusy: sinGuarda });
            await quiet(() => Promise.all([Q.handleResume(lista2[0]), Q.handleResume(lista2[0])]));
            const control = { hojasReanudar: titulos(Q.H).filter((t) => t === 'Reanudar').length, escrituras: Q.espia.llamadas.filter((m) => m === 'resumeSeries').length, error: titulos(Q.H).includes('Error') };
            fD.push({ caso: `${type}: doble toque`, esperado: { conGuarda: { hojasReanudar: 1, escrituras: 1, error: false, status: 'Mirando' }, control: { hojasReanudar: 2, escrituras: 2, error: true } }, obtenido: { conGuarda, control } });
        }
        // P8: la serie ya no está cerrada cuando llega la escritura (cambio por sync) → «No se pudo reanudar».
        {
            const { E, cat, nombre } = await preparar(type);
            const lista = await E.lista(cat);
            const s = lista[0];
            E.ok(await quiet(() => E.db.updateSeriesProgress(s.id, 1, 3, 'Mirando')), 'updateSeriesProgress');
            const P = pantalla(E, type, cat, lista, ['Continuar']);
            await quiet(() => P.handleResume(s));
            fE.push({ caso: `${type}: la lista de la pantalla dice Terminado, la BD Mirando`, esperado: { hojas: ['Reanudar', 'Error'], tab: 'En espera', guarda: false }, obtenido: { hojas: titulos(P.H), tab: P.estado.tab, guarda: P.resumeBusy.current } });
            void nombre;
        }
    }
    tabla('«Continuar»: aviso H17, pestaña Viendo (H18), Mirando en el siguiente', fC);
    tabla('sin capítulos nuevos: H6 abre la edición y no reanuda', fN);
    tabla(`«Volver a ver» / «Volver a leer»: hoja H19 → Nueva con puntero = inicio = el elegido`, fV);
    tabla('cancelar la hoja H19: nada cambia', fX);
    tabla('Atrás: pliega el panel primero y después cierra la hoja, sin cambios', fA);
    tabla('ajuste 1: doble toque en el mismo cuadro → una hoja, una escritura; control negativo sin la guarda', fD);
    tabla('P8: el repositorio revalida el estado → «No se pudo reanudar», sin cambiar la pestaña', fE);
}

// =============================================================================================
seccion('6. P2 / P3 / P4 con las funciones reales de las pantallas');
{
    const f2 = [], f3 = [], f4 = [];
    for (const type of ['video', 'reading']) {
        // P2: la grilla reabre una serie cerrada → colocación H8 en la misma escritura.
        {
            const E = await entorno();
            const cat = await E.categoria(type);
            const S0 = await E.agregar(cat, 'S', [[1, 2]]);
            const A0 = await E.agregar(cat, 'A', [[1, 6]]);
            await E.marcar(type, S0, caps(2), fin(1, 2));
            await E.marcar(type, A0, caps(4), fin(1, 5, 'Mirando'));
            await E.editarTemporadas(await E.serie(cat, 'S'), [[1, 5]]);
            const lista = await E.lista(cat);
            const s = lista.find((x) => x.name === 'S');
            const H = hojas(['Marcar']);
            const updateToChapter = instanciar(extraer(PANT[type], 'updateToChapter'), { activeSeries: s, originalList: lista, category: cat, db: E.db, ...H, fetchSeries: () => {}, setActiveSeries: () => {} });
            await quiet(() => updateToChapter(s.id, 1, 3));
            const S = await E.serie(cat, 'S');
            // r0(otras) = 4 (A); vistos tras marcar = 3 → offset 1; sort_order = MAX + 1 = 3.
            f2.push({ caso: `${type}: Terminado 1×2 → 1×5, tocar T1C3`, esperado: { status: 'Mirando', puntero: 'T1C4', offset: 1, sort: 3, cola: ['A·T1C5', 'S·T1C4', 'A·T1C6', 'S·T1C5'] }, obtenido: { status: S.status, puntero: ptr(S), offset: S.interleave_offset, sort: S.sort_order, cola: await cola(E, type, cat) } });
        }
        // P3: desmarcar una serie cerrada (grilla hacia atrás) → Mirando, sin colocación.
        {
            const E = await entorno();
            const cat = await E.categoria(type);
            const S0 = await E.agregar(cat, 'S', [[1, 3]]);
            const A0 = await E.agregar(cat, 'A', [[1, 9]]);
            await E.marcar(type, S0, caps(3), fin(1, 3));
            await E.marcar(type, A0, caps(6), fin(1, 7, 'Mirando'));
            const lista = await E.lista(cat);
            const s = lista.find((x) => x.name === 'S');
            const H = hojas(['Desmarcar']);
            const updateToChapter = instanciar(extraer(PANT[type], 'updateToChapter'), { activeSeries: s, originalList: lista, category: cat, db: E.db, ...H, fetchSeries: () => {}, setActiveSeries: () => {} });
            await quiet(() => updateToChapter(s.id, 1, 3));
            const S = await E.serie(cat, 'S');
            f3.push({ caso: `${type}: Terminado 1×3, desmarcar T1C3`, esperado: { status: 'Mirando', puntero: 'T1C3', offset: s.interleave_offset, sort: s.sort_order, primeroEnCola: 'S·T1C3' }, obtenido: { status: S.status, puntero: ptr(S), offset: S.interleave_offset, sort: S.sort_order, primeroEnCola: (await cola(E, type, cat))[0] } });
        }
        // P4 (ajuste 4): justo después de «Volver a ver», la ✕ de la primera fila del Registro.
        {
            const E = await entorno();
            const cat = await E.categoria(type);
            const s0 = await E.agregar(cat, 'R', [[1, 3]]);
            await E.marcar(type, s0, caps(3), fin(1, 3));
            const lista = await E.lista(cat);
            const P = pantalla(E, type, cat, lista, [type === 'video' ? 'Volver a ver' : 'Volver a leer']);
            await quiet(() => P.handleResume(lista[0]));
            await quiet(() => P.confirmRewatch({ season: 1, episode: 1 }));
            const antes = await E.serie(cat, 'R');
            const histAntes = await E.historial(type, antes);
            const vistos = await registro(E, type, cat, 'watched');
            const primera = vistos.items[0];
            const H = hojas();
            const espia = espiar(E.db);
            const onUnmarkWatched = instanciar(extraer(REG[type], 'onUnmarkWatched'), { rawSeries: vistos.raw, db: espia.db, loadData: () => {}, ...H });
            await quiet(() => onUnmarkWatched(primera));
            const despues = await E.serie(cat, 'R');
            f4.push({
                caso: `${type}: Nueva sin vistos en la vuelta; ✕ de la primera fila (T1C3, vuelta anterior)`,
                esperado: { primera: 'R·T1C3', hojas: [{ titulo: 'Vuelta anterior', mensaje: type === 'video' ? 'Ese capítulo es de una vuelta anterior y se conserva.' : 'Ese capítulo es de una vuelta anterior y se conserva.' /* 7.7a1, D3 */ }], escrituras: [], historial: [3, 3], estado: ['Nueva', 'T1C1'] },
                obtenido: { primera: primera && etiquetaItem(primera), hojas: H.registro, escrituras: espia.llamadas, historial: [histAntes, await E.historial(type, despues)], estado: [despues.status, ptr(despues)] },
            });
        }
    }
    tabla('P2: la grilla reabre la serie cerrada al final de la vuelta en curso (offset y sort_order en la misma escritura)', f2);
    tabla('P3: desmarcar una serie cerrada la deja en Mirando sin colocación (el offset viejo, su lugar de antes)', f3);
    tabla('P4 (ajuste 4): tras «Volver a ver», la ✕ de la vuelta anterior no cambia nada', f4);
}

// =============================================================================================
seccion('7. D2: el título vinculado');
{
    const { reconcileLinkedTitles } = await import('../src/data/repositories/series.ts');
    const { mutateFromSync } = await import('../src/data/db/connection.ts');
    const E = await entorno();
    const cat = await E.categoria('video');
    const s0 = await E.agregar(cat, 'Vinculada', [[1, 2]], [1, 1], { newTitle: { type: 'series', subtype: null, start_year: null } });
    await E.marcar('video', s0, caps(2), fin(1, 2));
    await E.editarTemporadas(await E.serie(cat, 'Vinculada'), [[1, 3]]);
    const titulo = async () => (await E.dev.svc.db.getFirstAsync('SELECT status FROM backlog WHERE id = ?', [s0.backlog_id])).status;
    const t0 = await titulo();
    const outbox = async () => (await E.dev.svc.db.getAllAsync('SELECT table_name t, row_id r FROM outbox ORDER BY id')).map((x) => `${x.t}:${x.r}`);
    // Con la transacción fallida, ni la serie ni el título cambian.
    const marca = (await outbox()).length;
    DEV_FLAGS.DEV_FAIL_TX = true;
    const fallida = await quiet(() => E.db.resumeSeries(s0.id, { mode: 'continue', pointer: { season: 1, episode: 3 }, interleaveOffset: 0 }));
    DEV_FLAGS.DEV_FAIL_TX = false;
    const trasFalla = { ok: fallida.result ? fallida.result.success : fallida.success, status: (await E.serie(cat, 'Vinculada')).status, titulo: await titulo(), outbox: (await outbox()).length - marca };
    const res = await quiet(() => E.db.resumeSeries(s0.id, { mode: 'continue', pointer: { season: 1, episode: 3 }, interleaveOffset: 0 }));
    const nuevas = (await outbox()).slice(marca);
    tabla('D2: Terminado → Mirando en Pendiente en la misma transacción', [{
        caso: 'resumeSeries de una serie vinculada (y la misma con DEV_FAIL_TX)',
        esperado: { antes: 'Terminado', fallida: { ok: false, status: 'Terminado', titulo: 'Terminado', outbox: 0 }, ok: true, status: 'Mirando', titulo: 'Mirando', outbox: [`series:${s0.id}`, `backlog:${s0.backlog_id}`].sort() },
        obtenido: { antes: t0, fallida: trasFalla, ok: (res.result || res).success, status: (await E.serie(cat, 'Vinculada')).status, titulo: await titulo(), outbox: [...new Set(nuevas)].sort() },
    }]);
    E.usar();
    const escritas = await mutateFromSync(() => reconcileLinkedTitles(E.uid));
    tabla('la reconciliación tras un pull no lo devuelve', [{ caso: 'reconcileLinkedTitles', esperado: { escritas: 0, titulo: 'Mirando' }, obtenido: { escritas, titulo: await titulo() } }]);
}

// =============================================================================================
async function servidor() {
    const pg = new PGlite();
    await pg.exec(readFileSync('scripts/lib/pg-auth-stub.sql', 'utf8'));
    for (const f of readdirSync('supabase/migrations').filter((x) => x.endsWith('.sql')).sort()) await pg.exec(readFileSync(`supabase/migrations/${f}`, 'utf8'));
    return { pg, T: createPgliteTransport(pg) };
}
const nuevoUsuario = async (S, uid) => { await S.pg.query('insert into auth.users (id) values ($1)', [uid]); S.T.uid = uid; };

seccion('8. Outbox y sync entre 2 dispositivos');
{
    // Una entrada de outbox por fila escrita (serie sin vínculo: solo la serie).
    const E = await entorno();
    const cat = await E.categoria('reading');
    const s0 = await E.agregar(cat, 'Obra', [[1, 2]]);
    await E.marcar('reading', s0, caps(2), fin(1, 2, 'En espera'));
    await E.editarTemporadas(await E.serie(cat, 'Obra'), [[1, 3]]);
    const marca = (await E.dev.svc.db.getFirstAsync('SELECT COALESCE(MAX(id), 0) m FROM outbox')).m;
    E.ok(await quiet(() => E.db.resumeSeries(s0.id, { mode: 'rewatch', pointer: { season: 1, episode: 1 }, interleaveOffset: 0 })), 'resumeSeries');
    const nuevas = (await E.dev.svc.db.getAllAsync('SELECT table_name t, row_id r FROM outbox WHERE id > ?', [marca])).map((x) => `${x.t}:${x.r}`);
    tabla('una entrada de outbox por fila escrita', [{ caso: '«Volver a leer» de una obra sin vínculo', esperado: [`series:${s0.id}`], obtenido: nuevas }]);

    const S = await servidor();
    const uid = '00000000-0000-4000-8000-0000000076b2';
    await nuevoUsuario(S, uid);
    const A = await entorno(uid);
    const catA = await A.categoria('video');
    const sA = await A.agregar(catA, 'Compartida', [[1, 2]]);
    await A.agregar(catA, 'Otra', [[1, 9]]);
    await A.marcar('video', sA, caps(2), fin(1, 2));
    A.usar(); await quiet(() => engine.ensureInitialUpload(CFG)); const oa = await quiet(() => engine.syncOnce(CFG, S.T));
    const B = await entorno(uid);
    B.usar(); await quiet(() => engine.ensureInitialUpload(CFG)); const ob = await quiet(() => engine.syncOnce(CFG, S.T));
    // A agrega un capítulo y «Continuar»; sube; B baja.
    await A.editarTemporadas(await A.serie(catA, 'Compartida'), [[1, 3]]);
    const listaA = await A.lista(catA);
    const P = pantalla(A, 'video', catA, listaA, ['Continuar']);
    await quiet(() => P.handleResume(listaA.find((x) => x.name === 'Compartida')));
    A.usar(); const oa2 = await quiet(() => engine.syncOnce(CFG, S.T));
    B.usar(); const ob2 = await quiet(() => engine.syncOnce(CFG, S.T));
    const catB = (await B.db.getEntertainmentCategories(uid)).categories.find((c) => c.name === catA.name);
    const sB = await B.serie(catB, 'Compartida');
    const sA2 = await A.serie(catA, 'Compartida');
    const cmp = compareSnapshots(snapshotDb(A.dev.path), snapshotDb(B.dev.path));
    tabla('A reanuda y sube, B baja', [{
        caso: 'la serie reanudada llega igual (estado, puntero, offset y sort_order)',
        esperado: { estados: ['ok', 'ok', 'ok', 'ok'], B: { status: 'Mirando', puntero: 'T1C3', offset: sA2.interleave_offset, sort: sA2.sort_order }, identicos: true },
        obtenido: { estados: [oa.status, ob.status, oa2.status, ob2.status], B: { status: sB.status, puntero: ptr(sB), offset: sB.interleave_offset, sort: sB.sort_order }, identicos: cmp.identical },
    }]);
    A.usar(); const z1 = await quiet(() => engine.syncOnce(CFG, S.T));
    B.usar(); const z2 = await quiet(() => engine.syncOnce(CFG, S.T));
    tabla('segunda sincronización', [{ caso: 'remota y local en 0 (A y B)', esperado: [[0, 0], [0, 0]], obtenido: [[z1.remoteWrites, z1.localWrites], [z2.remoteWrites, z2.localWrites]] }]);
}

// =============================================================================================
seccion('9. Comprobaciones estáticas (con controles negativos)');
{
    const src = { video: leer(PANT.video), reading: leer(PANT.reading) };
    // «Reanudar» solo en las tarjetas de En espera y Terminado (fuera de «Viendo»).
    const reanudarOk = (s) => /\{!isViendo && canResume\(item\) && \(/.test(s) && (s.match(/>Reanudar</g) || []).length === 1 && /onPress=\{\(\) => handleResume\(item\)\}/.test(s);
    check('«Reanudar» solo en las tarjetas de En espera y Terminado (video y lectura); control negativo detectado',
        reanudarOk(src.video) && reanudarOk(src.reading) && !reanudarOk(src.video.replace('{!isViendo && canResume(item) && (', '{canResume(item) && (')));
    // «Reiniciar» oculto en En espera y Terminado (H10).
    const reiniciarOk = (s) => { const i = s.indexOf('onPress={handleRestart}'); return i > 0 && /\{!canResume\(activeSeries\) && \(\s*$/.test(s.slice(Math.max(0, i - 300), i).split('<TouchableOpacity')[0]); };
    check('«Reiniciar» solo para las series en Viendo (oculto en En espera y Terminado); control negativo detectado',
        reiniciarOk(src.video) && reiniciarOk(src.reading) && !reiniciarOk(src.video.replace('{!canResume(activeSeries) && (', '{(')));
    // La hoja H19: HojaConTeclado, sin Modal ni TextInput, con PuntoInicio desplegado.
    const HV = leer('src/components/HojaVolverAVer.js');
    const hojaOk = (s) => /<HojaConTeclado\b/.test(s) && !/\bModal\b/.test(s) && !/TextInput/.test(s) && /<PuntoInicio\b[\s\S]*?\babiertoInicial\b/.test(s)
        && s.includes('Lo visto antes se conserva y sigue contando para el ritmo.') && s.includes('Lo leído antes se conserva y sigue contando para el ritmo.');
    check('la hoja H19 va en una HojaConTeclado, sin Modal ni TextInput, con el panel desplegado y la nota fija; control negativo detectado',
        hojaOk(HV) && !hojaOk(`${HV}\nimport { Modal } from 'react-native';`) && [src.video, src.reading].every((s) => /<HojaVolverAVer\b[\s\S]*?onCerrar=\{closeRewatch\}/.test(s)));
    // ICONOS sin cambios (Icono.js igual al cierre de la 7.6a).
    const iconosDe = (s) => { const i = s.indexOf('const ICONOS'); return s.slice(i, s.indexOf('};', i) + 2); };
    const ref = spawnSync('git', ['show', `${REF_ANTERIOR}:src/components/Icono.js`], { encoding: 'utf8' }).stdout || '';
    const actual = leer('src/components/Icono.js');
    check(`ICONOS sin cambios respecto de ${REF_ANTERIOR} y ninguna pantalla nueva importa la librería de íconos; control negativo detectado`,
        ref.length > 0 && iconosDe(actual) === iconosDe(ref) && iconosDe(actual.replace("'plus'", "'plus-circle'")) !== iconosDe(ref)
        && !/@react-native-vector-icons/.test(HV));
    // Ningún avisar() dentro del Modal de la grilla ni en updateToChapter (P3 de la 7.6a, ajuste C-c).
    const grilla = (s) => { const i = s.indexOf('<Modal visible={progressModalVisible}'); return s.slice(i, s.indexOf('</Modal>', i)); };
    const funcion = (s, n) => { const i = s.indexOf(`const ${n} = async`); return s.slice(i, s.indexOf('\n    };\n', i)); };
    const sinAvisar = (s) => grilla(s).length > 0 && !/avisar\(/.test(grilla(s)) && funcion(s, 'updateToChapter').length > 0 && !/avisar\(/.test(funcion(s, 'updateToChapter')) && /avisar\(\{ titulo: `Sigue en/.test(funcion(s, 'continueSeries'));
    check('ningún avisar() dentro del Modal de la grilla ni en updateToChapter; el aviso de H17 sale de continueSeries; control negativo detectado',
        sinAvisar(src.video) && sinAvisar(src.reading) && !sinAvisar(src.video.replace("informar('Límite Alcanzado', `Máximo ${check.limit} series activas.`); return; }\n        }\n        // Hacia adelante", "avisar({ titulo: 'x' }); return; }\n        }\n        // Hacia adelante")));
    // Sin esquema nuevo: user_version 9, 8 migraciones, sin cambios en supabase/, src/data/db, src/sync ni migrations.js.
    // 7.7a2 (cambio declarado): la 7.7a2 sí cambia el esquema, así que se mira el commit final de la 7.6b
    // (4331f6f) frente a REF_ANTERIOR, con su LATEST_VERSION y su número de migraciones.
    const FIN_76B = '4331f6f';
    const esquemaOk = (uv, n, difSinCambios) => uv === 9 && n === 8 && difSinCambios;
    const n = (spawnSync('git', ['ls-tree', '--name-only', FIN_76B, 'supabase/migrations/'], { encoding: 'utf8' }).stdout || '').split('\n').filter((x) => x.endsWith('.sql')).length;
    const uv76b = Math.max(...[...(spawnSync('git', ['show', `${FIN_76B}:src/services/migrations.js`], { encoding: 'utf8' }).stdout || '').matchAll(/^\s*version:\s*(\d+),/gm)].map((m) => Number(m[1])));
    const dif = spawnSync('git', ['diff', '--quiet', REF_ANTERIOR, FIN_76B, '--', 'supabase', 'src/data/db', 'src/sync', 'src/services/migrations.js'], { encoding: 'utf8' }).status === 0;
    check(`sin cambio de esquema en la 7.6b: LATEST_VERSION ${uv76b} y ${n} migraciones de Supabase en ${FIN_76B}, y nada cambiado en supabase/, src/data/db, src/sync ni migrations.js entre ${REF_ANTERIOR} y ${FIN_76B}; control negativo detectado`,
        esquemaOk(uv76b, n, dif) && !esquemaOk(10, n, dif) && !esquemaOk(uv76b, 9, dif));
    // Los textos nuevos en las dos pantallas.
    const textos = {
        video: ['Reanudar', 'Continúa donde quedó o vuelve a verla desde el inicio que elijas.', 'Volver a ver', 'No hay capítulos nuevos', 'Agrega capítulos o una temporada y vuelve a tocar «Continuar».', 'Editar serie', 'No se pudo reanudar'],
        // 7.7a1 (D3): «capítulos» en lectura.
        reading: ['Reanudar', 'Continúa donde quedó o vuelve a leerla desde el inicio que elijas.', 'Volver a leer', 'No hay capítulos nuevos', 'Agrega capítulos y vuelve a tocar «Continuar».', 'Editar obra', 'No se pudo reanudar'],
    };
    const todos = (s, l) => l.every((t) => s.includes(t));
    check('los textos nuevos están en las dos pantallas y en los dos Registros («Vuelta anterior»); control negativo detectado',
        todos(src.video, textos.video) && todos(src.reading, textos.reading) && [REG.video, REG.reading].every((p) => leer(p).includes("informar('Vuelta anterior'")) && !todos(src.video.replace('No hay capítulos nuevos', 'Sin nuevos'), textos.video));
}

// =============================================================================================
seccion('10. Versión');
{
    // Desde la corrección O17 (1.4.10 / 24) la 7.6b exige «al menos»; la versión exacta va en la sección 11.
    const app = JSON.parse(leer('app.json')).expo;
    const versionNum = app.version.split('.').map(Number).reduce((a, n) => a * 1000 + n, 0);
    check('versión al menos 1.4.9 / versionCode 23', versionNum >= 1004009 && app.android.versionCode >= 23, `${app.version} / ${app.android.versionCode}`);
}

// =============================================================================================
// Corrección O17 (H20–H23): con vistos no se editan las temporadas ya vistas. Tablas escritas a mano.
seccion('11. Corrección O17: no se editan temporadas ya vistas');
{
    const REF_76B = 'a81e722'; // la 7.6b antes de la corrección
    const N10 = (n) => ({ season_number: n, episode_count: 10, has_episode_zero: 0 });
    // Serie guardada (como la carga fetchSeries): T1–T5 de 10 capítulos salvo que se indique otra cosa.
    const guardada = (status, cs, ce, { watched = 34, seasons = [1, 2, 3, 4, 5].map(N10), is = 1, ie = 1 } = {}) =>
        ({ id: 'x', status, watched_count: watched, current_season: cs, current_episode: ce, initial_season: is, initial_episode: ie, seasons });
    const L = (s) => motorDetalle.structureLocks(s);
    const est = (locks, n) => { const e = motorDetalle.seasonEditState(locks, n); return e.estado === 'minimo' ? `mín ${e.minimo}` : e.estado; };
    const filasDe = (nums) => nums.map((n) => ({ number: n, episodes: '10' }));
    const vista = (s, nums = [1, 2, 3, 4, 5, 6]) => {
        const locks = L(s);
        return { estados: nums.map((n) => est(locks, n)), quitarT5: motorDetalle.canRemoveLastSeason(locks, filasDe([1, 2, 3, 4, 5])), quitarT4: motorDetalle.canRemoveLastSeason(locks, filasDe([1, 2, 3, 4])), quitarT6: motorDetalle.canRemoveLastSeason(locks, filasDe([1, 2, 3, 4, 5, 6])) };
    };
    const esperadoT4C5 = { estados: ['vista', 'vista', 'vista', 'mín 5', 'libre', 'libre'], quitarT5: true, quitarT4: false, quitarT6: true };
    // 1–2. La serie base en Mirando, En espera y Terminado (en las cerradas el puntero es el último visto).
    tabla('motor: T1–T5 de 10 con el puntero en T4 · C5 (H21, H23)', [
        { caso: 'Mirando: T1–T3 vistas, T4 mín. 5, T5 y T6 nueva libres; − quita T5 o T6, no T4', esperado: esperadoT4C5, obtenido: vista(guardada('Mirando', 4, 5)) },
        { caso: 'Pausado: la misma regla', esperado: esperadoT4C5, obtenido: vista(guardada('Pausado', 4, 5)) },
    ]);
    tabla('motor: la misma serie cerrada (el puntero es el último visto)', [
        { caso: 'En espera en T4 · C5', esperado: esperadoT4C5, obtenido: vista(guardada('En espera', 4, 5)) },
        { caso: 'Terminado en T4 · C5', esperado: esperadoT4C5, obtenido: vista(guardada('Terminado', 4, 5)) },
    ]);
    // 3. Sin vistos, o sin filas de temporada (P2): todo libre.
    const libre = { estados: ['libre', 'libre', 'libre', 'libre', 'libre', 'libre'], quitarT5: true, quitarT4: true, quitarT6: true };
    tabla('motor: sin bloqueos', [
        { caso: 'sin vistos (watched_count 0): null y todo libre', esperado: { locks: null, ...libre, t0: false }, obtenido: { locks: L(guardada('Mirando', 4, 5, { watched: 0 })), ...vista(guardada('Mirando', 4, 5, { watched: 0 })), t0: motorDetalle.seasonZeroLocked(L(guardada('Mirando', 4, 5, { watched: 0 }))) } },
        { caso: 'con vistos pero sin filas de temporada (P2): null y todo libre', esperado: { locks: null, ...libre }, obtenido: { locks: L(guardada('Mirando', 2, 30, { seasons: [] })), ...vista(guardada('Mirando', 2, 30, { seasons: [] })) } },
        { caso: 'al crear (sin serie): formStartContext da locks null', esperado: null, obtenido: motorDetalle.formStartContext(null).locks },
    ]);
    // 4. Nueva tras «Volver a ver» con el inicio (y el puntero) en T3 · C1 (H16).
    tabla('motor: Nueva tras «Volver a ver» con inicio en T3 · C1', [
        { caso: 'T1–T2 vistas (de la vuelta anterior), T3 mín. 1, T4–T5 libres', esperado: ['vista', 'vista', 'mín 1', 'libre', 'libre'], obtenido: [1, 2, 3, 4, 5].map((n) => est(L(guardada('Nueva', 3, 1, { is: 3, ie: 1 })), n)) },
    ]);
    // 5. Temporada 0.
    const conT0 = [{ season_number: 0, episode_count: 3, has_episode_zero: 0 }, N10(1), N10(2)];
    const lT0a = L(guardada('Mirando', 0, 2, { seasons: conT0, is: 0, ie: 1 }));
    const lT0b = L(guardada('Mirando', 2, 1, { seasons: conT0, is: 0, ie: 1 }));
    tabla('motor: temporada 0', [
        { caso: 'puntero en T0 · C2: T0 mín. 2, T1–T2 libres; la opción T0 bloqueada', esperado: { estados: ['mín 2', 'libre', 'libre'], t0: true }, obtenido: { estados: [0, 1, 2].map((n) => est(lT0a, n)), t0: motorDetalle.seasonZeroLocked(lT0a) } },
        { caso: 'puntero en T2 · C1: T0 y T1 vistas, T2 mín. 1; la opción T0 bloqueada', esperado: { estados: ['vista', 'vista', 'mín 1'], t0: true }, obtenido: { estados: [0, 1, 2].map((n) => est(lT0b, n)), t0: motorDetalle.seasonZeroLocked(lT0b) } },
    ]);
    // 6. Capítulo 0.
    const lC0 = L(guardada('Mirando', 2, 3, { seasons: [N10(1), { ...N10(2), has_episode_zero: 1 }, N10(3)] }));
    tabla('motor: capítulo 0 (episodeZeroLocked)', [
        { caso: 'puntero en T2 · C3 (T2 con C0): bloqueado en T1 y T2, libre en T3', esperado: [true, true, false], obtenido: [1, 2, 3].map((n) => motorDetalle.episodeZeroLocked(lC0, n)) },
        { caso: 'sin vistos: nunca bloqueado', esperado: [false, false, false], obtenido: [1, 2, 3].map((n) => motorDetalle.episodeZeroLocked(L(guardada('Mirando', 2, 3, { watched: 0 })), n)) },
    ]);
    // 7. validateSeriesForm (pura) con el contexto real de formStartContext: códigos y orden.
    const sB = guardada('Mirando', 4, 5);
    const ctxB = motorDetalle.formStartContext(sB);
    const base = () => [1, 2, 3, 4, 5].map((n) => ({ number: n, episodes: '10', zero: false }));
    const cambiar = (n, cambios) => base().map((r) => (r.number === n ? { ...r, ...cambios } : r));
    const v = (rows, name = 'X', ctx = ctxB) => { const r = motorDetalle.validateSeriesForm({ name, seasons: rows, status: 'Mirando', currentSeason: 1, currentEpisode: 1, ...ctx }); return r.error ? (r.ref ? `${r.error} ${lbl(r.ref)}` : r.error) : 'ok'; };
    tabla('validateSeriesForm con locks (orden: nombre → temporadaVista → temporadaMinimo → temporadaVacia → …)', [
        { caso: 'T2 de 10 a 11 → temporadaVista', esperado: 'temporadaVista', obtenido: v(cambiar(2, { episodes: '11' })) },
        { caso: 'T2 quitada → temporadaVista', esperado: 'temporadaVista', obtenido: v(base().filter((r) => r.number !== 2)) },
        { caso: 'T0 agregada → temporadaVista', esperado: 'temporadaVista', obtenido: v([{ number: 0, episodes: '2' }, ...base()]) },
        { caso: 'C0 de T1 activado → temporadaVista', esperado: 'temporadaVista', obtenido: v(cambiar(1, { zero: true })) },
        { caso: 'C0 de T4 (la del puntero) activado → temporadaVista (P3)', esperado: 'temporadaVista', obtenido: v(cambiar(4, { zero: true })) },
        { caso: 'T4 y T5 quitadas (la del puntero) → temporadaVista (P3)', esperado: 'temporadaVista', obtenido: v(base().filter((r) => r.number <= 3)) },
        { caso: 'T4 con 4 → temporadaMinimo con ref T4C5', esperado: 'temporadaMinimo T4C5', obtenido: v(cambiar(4, { episodes: '4' })) },
        { caso: 'T4 vacía → temporadaMinimo (antes que temporadaVacia)', esperado: 'temporadaMinimo T4C5', obtenido: v(cambiar(4, { episodes: '' })) },
        { caso: 'T2 cambiada y T5 vacía → temporadaVista (antes que temporadaVacia)', esperado: 'temporadaVista', obtenido: v(cambiar(2, { episodes: '9' }).map((r) => (r.number === 5 ? { ...r, episodes: '' } : r))) },
        { caso: 'T5 (libre) vacía → temporadaVacia (O4)', esperado: 'temporadaVacia', obtenido: v(cambiar(5, { episodes: '' })) },
        { caso: 'sin nombre y T2 cambiada → nombre primero', esperado: 'nombre', obtenido: v(cambiar(2, { episodes: '11' }), ' ') },
        { caso: 'permitidos: T4 12 · T4 5 · T5 3 · T5 quitada · T6 agregada', esperado: ['ok', 'ok', 'ok', 'ok', 'ok'], obtenido: [v(cambiar(4, { episodes: '12' })), v(cambiar(4, { episodes: '5' })), v(cambiar(5, { episodes: '3' })), v(base().filter((r) => r.number !== 5)), v([...base(), { number: 6, episodes: '10' }])] },
        { caso: 'sin locks (las filas de la 7.6a): siguen inicioBloqueado y punteroInexistente', esperado: ['inicioBloqueado T0C1', 'punteroInexistente T1C3'], obtenido: [v([{ number: 1, episodes: '3' }], 'X', { startLocked: true, start: { season: 0, episode: 1 }, pointer: { season: 1, episode: 1 } }), v([{ number: 1, episodes: '2' }], 'X', { startLocked: true, start: { season: 1, episode: 1 }, pointer: { season: 1, episode: 3 } })] },
    ]);

    // 8–10. La defensa con el handleSave real (video y lectura).
    const textos = {
        video: { vista: 'No puedes cambiar temporadas que ya viste.', minimo: 'La temporada T4 no puede tener menos de 5 capítulos (vas en T4 · C5).' },
        // 7.7a1 (D3, P4): esta obra tiene estructura vieja (secciones 1–5), así que sus textos nombran la sección.
        reading: { vista: 'No puedes cambiar capítulos que ya leíste.', minimo: 'La sección 4 no puede tener menos de 5 capítulos (vas en el capítulo 5 de la sección 4).' },
    };
    for (const type of ['video', 'reading']) {
        const E = await entorno();
        const cat = await E.categoria(type);
        const s0 = await E.agregar(cat, 'O17', [1, 2, 3, 4, 5].map((n) => [n, 10]));
        const vistos = [];
        for (const t of [1, 2, 3]) for (let c = 1; c <= 10; c++) vistos.push({ season: t, episode: c });
        for (let c = 1; c <= 4; c++) vistos.push({ season: 4, episode: c });
        E.ok(await quiet(() => E.db.markEpisodesWatched(s0.id, type, vistos, { season: 4, episode: 5, status: 'Mirando' }, Date.UTC(2026, 10, 25, 12))), 'markEpisodesWatched');
        await pausa(3);
        const foto = async () => {
            const s = await E.serie(cat, 'O17');
            const outbox = (await E.dev.svc.db.getFirstAsync('SELECT COALESCE(MAX(id), 0) m FROM outbox')).m;
            return { updated: s.updated_at, puntero: ptr(s), inicial: ini(s), temporadas: s.seasons.map((x) => [x.season_number, x.episode_count, x.has_episode_zero, x.updated_at]), outbox };
        };
        const guardar = async (rows) => {
            const H = hojas();
            const originalList = await E.lista(cat);
            const s = originalList.find((x) => x.name === 'O17');
            const handleSave = instanciar(extraer(PANT[type], 'handleSave'), {
                name: 'O17', description: '', status: s.status, seasons: rows, currentSeason: 1, currentEpisode: 1, isEditing: true, editingSeriesId: s.id,
                originalList, category: cat, currentCategory: cat, db: E.db, ...H, setModalVisible: () => {}, fetchSeries: () => {}, resetForm: () => {},
            });
            await quiet(() => handleSave());
            await pausa(3);
            return H.registro.map((x) => x.mensaje);
        };
        const T = textos[type];
        const prohibidos = [
            ['T2 de 10 a 11', cambiar(2, { episodes: '11' }), T.vista],
            ['C0 de T4 activado', cambiar(4, { zero: true }), T.vista],
            ['T0 agregada', [{ number: 0, episodes: '2', zero: false }, ...base()], T.vista],
            ['T4 con 4', cambiar(4, { episodes: '4' }), T.minimo],
            ['T4 y T5 quitadas', base().filter((r) => r.number <= 3), T.vista],
        ];
        const filasP = [];
        const inicio = await foto();
        for (const [caso, rows, texto] of prohibidos) {
            const alertas = await guardar(rows);
            filasP.push({ caso: `${type}: ${caso}`, esperado: { alertas: [texto], sinCambios: true }, obtenido: { alertas, sinCambios: igual(await foto(), inicio) } });
        }
        tabla(`defensa con el handleSave real (${type}): cada intento prohibido da su texto y no escribe nada`, filasP);
        const permitidos = [
            ['T4 de 10 a 12', cambiar(4, { episodes: '12' }), [[1, 10], [2, 10], [3, 10], [4, 12], [5, 10]]],
            ['T4 a 5 (el mínimo)', cambiar(4, { episodes: '5' }), [[1, 10], [2, 10], [3, 10], [4, 5], [5, 10]]],
            ['T5 a 3', [...cambiar(4, { episodes: '5' })].map((r) => (r.number === 5 ? { ...r, episodes: '3' } : r)), [[1, 10], [2, 10], [3, 10], [4, 5], [5, 3]]],
            ['T6 agregada', [...cambiar(4, { episodes: '5' })].map((r) => (r.number === 5 ? { ...r, episodes: '3' } : r)).concat([{ number: 6, episodes: '10', zero: false }]), [[1, 10], [2, 10], [3, 10], [4, 5], [5, 3], [6, 10]]],
        ];
        const filasOk = [];
        for (const [caso, rows, estructura] of permitidos) {
            const alertas = await guardar(rows);
            const s = await E.serie(cat, 'O17');
            filasOk.push({ caso: `${type}: ${caso}`, esperado: { alertas: [], estructura, puntero: 'T4C5', inicial: 'T1C1', status: 'Mirando' }, obtenido: { alertas, estructura: s.seasons.map((x) => [x.season_number, x.episode_count]), puntero: ptr(s), inicial: ini(s), status: s.status } });
        }
        tabla(`defensa con el handleSave real (${type}): los cambios permitidos se guardan y no mueven puntero ni inicio`, filasOk);
    }

    // 11–12. Estáticas con controles negativos.
    // 7.7a1 (ajuste 6): el formulario de lectura ya es una sola lista de capítulos (D2), así que las
    // estáticas de la corrección O17 miran la LECTURA en el commit de esa corrección (bee5aea) y la
    // comparan con a81e722; video sigue en el árbol actual (no cambió). Las del formulario nuevo de
    // lectura están en probar-fase7-7a1.
    const REF_O17_11 = 'bee5aea';
    const src = { video: leer(PANT.video), reading: spawnSync('git', ['show', `${REF_O17_11}:${PANT.reading}`], { encoding: 'utf8' }).stdout || '' };
    const vistaO17 = { video: textos.video.vista, reading: 'No puedes cambiar partes que ya leíste.' }; // el texto de lectura en bee5aea
    const marca = { video: 'Vista', reading: 'Leída' };
    const formulario = (s) => { const i = s.indexOf('<HojaConTeclado visible={modalVisible}'); return s.slice(i, s.indexOf('</HojaConTeclado>', i)); };
    const camposOk = (s, m) => {
        const f = formulario(s);
        return /const bloqueos = formStartContext\(isEditing \? originalList\.find\(\(x\) => x\.id === editingSeriesId\) : null\)\.locks;/.test(s)
            && /editable=\{edicion\.estado !== 'vista'\}/.test(f) && f.includes(`numberOfLines={1}>${m}</Text>`) && /mín\. \{Math\.max\(1, edicion\.minimo\)\}/.test(f)
            && /disabled=\{ceroBloqueado\}/.test(f) && /disabled=\{seasonZeroLocked\(bloqueos\)\}/.test(f) && f.includes(`seasonZeroLocked(bloqueos) ? ' · ${m}' : ''`)
            && /accessibilityState=\{\{ checked: !!s\.zero, disabled: ceroBloqueado \}\}/.test(f);
    };
    check(`los campos de temporadas bloqueadas no son editables y muestran «Vista» / «Leída»; la del puntero su «mín. N»; la chip del C0 y la opción T0 deshabilitadas (video: árbol actual; lectura: ${REF_O17_11}); control negativo detectado`,
        camposOk(src.video, marca.video) && camposOk(src.reading, marca.reading) && !camposOk(src.video.replace("editable={edicion.estado !== 'vista'}", 'editable'), marca.video));
    const ref76b = { video: spawnSync('git', ['show', `${REF_76B}:${PANT.video}`], { encoding: 'utf8' }).stdout || '', reading: spawnSync('git', ['show', `${REF_76B}:${PANT.reading}`], { encoding: 'utf8' }).stdout || '' };
    const fn = (s, n) => { const i = s.indexOf(`const ${n} = `); if (i < 0) return ''; const j = s.indexOf('\n    const ', i + 1); return s.slice(i, j); };
    const sinTocar = (t) => ['handleRemoveSeason', 'handleAddSeason', 'updateSeasonEpisodes', 'handleEdit'].every((n) => fn(src[t], n).length > 0 && fn(src[t], n) === fn(ref76b[t], n));
    const quitarOk = (s, texto) => s.includes(`onPress={() => (canRemoveLastSeason(bloqueos, seasons) ? handleRemoveSeason() : informar('Aviso', '${texto}'))}`) && !/onPress=\{handleRemoveSeason\}/.test(s);
    const sinModalNuevo = (t) => (src[t].match(/<Modal\b/g) || []).length === (ref76b[t].match(/<Modal\b/g) || []).length && (src[t].match(/<TextInput\b/g) || []).length === (ref76b[t].match(/<TextInput\b/g) || []).length;
    check(`«− Temporada» / «− Parte» pasa por canRemoveLastSeason; handleRemoveSeason, handleAddSeason, updateSeasonEpisodes y handleEdit idénticos a ${REF_76B} (video: árbol actual; lectura: ${REF_O17_11} frente a ${REF_76B}); sin Modal ni TextInput nuevos; control negativo detectado`,
        ref76b.video.length > 0 && src.reading.length > 0 && quitarOk(src.video, vistaO17.video) && quitarOk(src.reading, vistaO17.reading) && sinTocar('video') && sinTocar('reading') && sinModalNuevo('video') && sinModalNuevo('reading')
        && !quitarOk(src.video.replace(`onPress={() => (canRemoveLastSeason(bloqueos, seasons) ? handleRemoveSeason() : informar('Aviso', '${vistaO17.video}'))}`, 'onPress={handleRemoveSeason}'), vistaO17.video)
        && fn(src.video.replace("informar('Aviso', 'Debe haber al menos una temporada.')", "informar('Aviso', 'x')"), 'handleRemoveSeason') !== fn(ref76b.video, 'handleRemoveSeason'));
    // El motor nuevo es puro (sin React, SQLite, Alert ni db) y lo reexporta seriesDetail.
    const motor = leer('src/entertainment/structureLocks.ts');
    const puro = (s) => !/^import[^\n]*from '(react|react-native|expo-sqlite)[^']*'|^import[^\n]*services\/db/m.test(s) && !/\bAlert\.alert\(|\bdb\.[A-Za-z]+\(/.test(s);
    check('structureLocks.ts es puro y seriesDetail.ts lo reexporta; control negativo detectado',
        puro(motor) && /from '\.\/structureLocks'/.test(leer('src/entertainment/seriesDetail.ts')) && !puro(`${motor}\nimport { Alert } from 'react-native';`));

    // 13. Hueco P2: la grilla que reabre una serie cerrada deja una entrada de outbox por fila escrita.
    const filasP2 = [];
    for (const type of ['video', 'reading']) {
        const E = await entorno();
        const cat = await E.categoria(type);
        const S0 = await E.agregar(cat, 'S', [[1, 2]]);
        const A0 = await E.agregar(cat, 'A', [[1, 6]]);
        await E.marcar(type, S0, caps(2), fin(1, 2));
        await E.marcar(type, A0, caps(4), fin(1, 5, 'Mirando'));
        await E.editarTemporadas(await E.serie(cat, 'S'), [[1, 5]]);
        const lista = await E.lista(cat);
        const s = lista.find((x) => x.name === 'S');
        const marcaOb = (await E.dev.svc.db.getFirstAsync('SELECT COALESCE(MAX(id), 0) m FROM outbox')).m;
        const H = hojas(['Marcar']);
        const updateToChapter = instanciar(extraer(PANT[type], 'updateToChapter'), { activeSeries: s, originalList: lista, category: cat, db: E.db, ...H, fetchSeries: () => {}, setActiveSeries: () => {} });
        await quiet(() => updateToChapter(s.id, 1, 4));
        const entradas = await E.dev.svc.db.getAllAsync('SELECT table_name t, row_id r, COUNT(*) n FROM outbox WHERE id > ? GROUP BY table_name, row_id', [marcaOb]);
        const nuevasHist = (await E.dev.svc.db.getAllAsync(`SELECT id FROM ${HIST[type]} WHERE series_id = ? AND deleted_at IS NULL AND season_number = 1 AND episode_number IN (3, 4)`, [s.id])).map((x) => x.id).sort();
        const S = await E.serie(cat, 'S');
        filasP2.push({
            caso: `${type}: Terminado 1×2 → 1×5, tocar T1C4 (marca C3 y C4)`,
            esperado: { status: 'Mirando', porTabla: { [HIST[type]]: 2, series: 1, otras: 0 }, unaPorFila: true, historial: nuevasHist, serie: [s.id] },
            obtenido: {
                status: S.status, porTabla: { [HIST[type]]: entradas.filter((x) => x.t === HIST[type]).length, series: entradas.filter((x) => x.t === 'series').length, otras: entradas.filter((x) => x.t !== HIST[type] && x.t !== 'series').length },
                unaPorFila: entradas.every((x) => x.n === 1),
                historial: entradas.filter((x) => x.t === HIST[type]).map((x) => x.r).sort(), serie: entradas.filter((x) => x.t === 'series').map((x) => x.r),
            },
        });
    }
    tabla('hueco P2: la grilla que reabre una serie cerrada (con colocación) deja una entrada de outbox por fila escrita', filasP2);

    // 14. Hueco D2 con «Volver a ver»: el título vinculado Terminado → Mirando en la misma transacción.
    {
        const { reconcileLinkedTitles } = await import('../src/data/repositories/series.ts');
        const { mutateFromSync } = await import('../src/data/db/connection.ts');
        const filasD2 = [];
        for (const type of ['video', 'reading']) {
            const E = await entorno();
            const cat = await E.categoria(type);
            const nuevo = type === 'video' ? { type: 'series', subtype: null, start_year: null } : { type: 'reading', subtype: 'comic', start_year: null };
            const s0 = await E.agregar(cat, 'Vinculada', [[1, 3]], [1, 1], { newTitle: nuevo });
            await E.marcar(type, s0, caps(3), fin(1, 3));
            const titulo = async () => (await E.dev.svc.db.getFirstAsync('SELECT status FROM backlog WHERE id = ?', [s0.backlog_id])).status;
            const t0 = await titulo();
            const outbox = async () => (await E.dev.svc.db.getAllAsync('SELECT table_name t, row_id r FROM outbox ORDER BY id')).map((x) => `${x.t}:${x.r}`);
            const marcaOb = (await outbox()).length;
            DEV_FLAGS.DEV_FAIL_TX = true;
            const fallida = await quiet(() => E.db.resumeSeries(s0.id, { mode: 'rewatch', pointer: { season: 1, episode: 1 }, interleaveOffset: 0 }));
            DEV_FLAGS.DEV_FAIL_TX = false;
            const trasFalla = { ok: fallida.result ? fallida.result.success : fallida.success, status: (await E.serie(cat, 'Vinculada')).status, titulo: await titulo(), outbox: (await outbox()).length - marcaOb };
            // El flujo real de la pantalla: «Reanudar» → «Volver a ver» → confirmar en la hoja H19.
            const lista = await E.lista(cat);
            const P = pantalla(E, type, cat, lista, [type === 'video' ? 'Volver a ver' : 'Volver a leer']);
            await quiet(() => P.handleResume(lista[0]));
            await quiet(() => P.confirmRewatch({ season: 1, episode: 1 }));
            const S = await E.serie(cat, 'Vinculada');
            const nuevas = (await outbox()).slice(marcaOb);
            E.usar();
            const escritas = await mutateFromSync(() => reconcileLinkedTitles(E.uid));
            filasD2.push({
                caso: `${type}: serie vinculada Terminado → «${type === 'video' ? 'Volver a ver' : 'Volver a leer'}» (y la misma con DEV_FAIL_TX)`,
                esperado: { antes: 'Terminado', fallida: { ok: false, status: 'Terminado', titulo: 'Terminado', outbox: 0 }, status: 'Nueva', puntero: 'T1C1', titulo: 'Mirando', outbox: [`backlog:${s0.backlog_id}`, `series:${s0.id}`], reconciliacion: 0 },
                obtenido: { antes: t0, fallida: trasFalla, status: S.status, puntero: ptr(S), titulo: await titulo(), outbox: [...new Set(nuevas)].sort(), reconciliacion: escritas },
            });
        }
        tabla('hueco D2 con «Volver a ver»: el título vinculado pasa a Mirando en la misma transacción; la reconciliación escribe 0', filasD2);
    }

    // 15. Versión de la corrección O17: desde la corrección 2 (1.4.11 / 25), «al menos».
    const app = JSON.parse(leer('app.json')).expo;
    const versionNum = app.version.split('.').map(Number).reduce((a, n) => a * 1000 + n, 0);
    check('versión al menos 1.4.10 / versionCode 24', versionNum >= 1004010 && app.android.versionCode >= 24, `${app.version} / ${app.android.versionCode}`);
}

// =============================================================================================
// Corrección 2 (visual) de la 7.6b: la grilla al abrirse por primera vez (O18) y la tarjeta de lectura
// (O19). Estáticas con @babel/parser sobre las pantallas reales; referencia bee5aea (corrección O17).
seccion('12. Corrección 2 (visual): la grilla (O18) y la tarjeta de lectura (O19)');
{
    const REF_O17 = 'bee5aea';
    const { alturaHoja } = await import('../src/components/alturaHoja.js');
    const src = { video: leer(PANT.video), reading: leer(PANT.reading) };
    const ref = Object.fromEntries(['video', 'reading'].map((t) => [t, spawnSync('git', ['show', `${REF_O17}:${PANT[t]}`], { encoding: 'utf8' }).stdout || '']));
    const ast = (code) => parseBabel(code, { sourceType: 'module', plugins: ['jsx'] });
    // Recorrido simple del AST (sin @babel/traverse).
    const recorrer = (nodo, visita) => {
        if (!nodo || typeof nodo.type !== 'string') return;
        visita(nodo);
        for (const k of Object.keys(nodo)) {
            if (k === 'loc' || k === 'start' || k === 'end' || k === 'leadingComments' || k === 'trailingComments' || k === 'innerComments') continue;
            const v = nodo[k];
            if (Array.isArray(v)) v.forEach((x) => recorrer(x, visita));
            else if (v && typeof v.type === 'string') recorrer(v, visita);
        }
    };
    const texto = (code, n) => code.slice(n.start, n.end);
    // Código normalizado: sin comentarios JSX ni de línea y con los espacios colapsados.
    const normal = (s) => s.replace(/\{\/\*[\s\S]*?\*\/\}/g, '').replace(/\/\/[^\n]*/g, '').replace(/\s+/g, ' ').trim();
    const nombreJsx = (n) => (n.openingElement && n.openingElement.name && n.openingElement.name.name) || '';
    const attr = (n, nombre) => (n.openingElement.attributes || []).find((a) => a.type === 'JSXAttribute' && a.name && a.name.name === nombre) || null;
    const attrTexto = (code, n, nombre) => { const a = attr(n, nombre); return a && a.value ? normal(texto(code, a.value)) : null; };
    const elementos = (code, filtro) => { const out = []; recorrer(ast(code), (n) => { if (n.type === 'JSXElement' && filtro(n)) out.push(n); }); return out; };
    const conEstilo = (code, clave) => (n) => { const s = attrTexto(code, n, 'style'); return !!s && s.includes(`styles.${clave}`); };
    const estilosDe = (code, clave) => { const i = code.indexOf(`\n    ${clave}: {`); return i < 0 ? '' : code.slice(i, code.indexOf('},', i) + 2); };

    // 1. La tarjeta de la grilla: alto de alturaHoja, anclada arriba, sin flex relativo ni porcentajes; la lista con flex 1.
    const grillaOk = (code) => {
        const hooks = /const \{ height: altoVentana \} = useWindowDimensions\(\);/.test(code) && /const insets = useSafeAreaInsets\(\);/.test(code)
            && /const grilla = alturaHoja\(\{ ventana: altoVentana, insets \}\);/.test(code) && /import \{ alturaHoja \} from '\.\.\/components\/alturaHoja';/.test(code);
        const [modal] = elementos(code, (n) => nombreJsx(n) === 'Modal' && attrTexto(code, n, 'visible') === '{progressModalVisible}');
        if (!modal || !hooks) return false;
        const [overlay] = elementos(texto(code, modal), conEstilo(texto(code, modal), 'modalOverlay'));
        const mtxt = texto(code, modal);
        const [tarjeta] = elementos(mtxt, conEstilo(mtxt, 'gridModalContent'));
        const [lista] = elementos(mtxt, (n) => nombreJsx(n) === 'FlatList');
        const sinFlex = (bloque) => bloque.length > 0 && !/\bflex\s*:/.test(bloque) && !/%/.test(bloque);
        return !!overlay && !!tarjeta && !!lista
            && attrTexto(mtxt, overlay, 'style').includes('paddingTop: grilla.tope')
            && attrTexto(mtxt, tarjeta, 'style').includes('height: grilla.maxAlto') && !/\bflex\s*:/.test(attrTexto(mtxt, tarjeta, 'style'))
            && attrTexto(mtxt, lista, 'style') === '{{ flex: 1 }}'
            && sinFlex(estilosDe(code, 'gridModalContent')) && !/justifyContent|%/.test(estilosDe(code, 'modalOverlay'));
    };
    const negGrilla = src.video.replace('height: grilla.maxAlto', 'flex: 0.9');
    check('la tarjeta de la grilla (video y lectura) toma su alto de alturaHoja (ventana + insets), anclada arriba con paddingTop = tope, sin flex relativo ni porcentajes; la lista ocupa el resto (flex 1); control negativo (flex: 0.9) detectado',
        grillaOk(src.video) && grillaOk(src.reading) && !grillaOk(negGrilla) && !grillaOk(ref.video));

    // 2. Atrás cierra la grilla y la ventana del Modal va a pantalla completa.
    const modalOk = (code) => {
        const [modal] = elementos(code, (n) => nombreJsx(n) === 'Modal' && attrTexto(code, n, 'visible') === '{progressModalVisible}');
        return !!modal && attrTexto(code, modal, 'onRequestClose') === '{() => setProgressModalVisible(false)}'
            && attrTexto(code, modal, 'statusBarTranslucent') === '{true}' && attrTexto(code, modal, 'navigationBarTranslucent') === '{true}';
    };
    check('el Modal de la grilla (video y lectura) tiene onRequestClose que la cierra (Atrás) y statusBarTranslucent / navigationBarTranslucent; control negativo (sin onRequestClose) detectado',
        modalOk(src.video) && modalOk(src.reading) && !modalOk(src.video.replace('onRequestClose={() => setProgressModalVisible(false)}', '')) && !modalOk(ref.reading));

    // 3. La regla de alto (alturaHoja) para la grilla: tope = insets.top + 24, nunca pasa de ventana − insets.bottom, 85 % cuando entra.
    const caso = (ventana, top, bottom) => { const r = alturaHoja({ ventana, insets: { top, bottom } }); return { tope: r.tope, maxAlto: r.maxAlto, cabe: r.tope + r.maxAlto <= ventana - bottom }; };
    tabla('alturaHoja para la grilla (dp)', [
        { caso: 'ventana 800, insets 24 / 48: 85 % (680)', esperado: { tope: 48, maxAlto: 680, cabe: true }, obtenido: caso(800, 24, 48) },
        { caso: 'ventana 640, insets 40 / 0: 85 % (544)', esperado: { tope: 64, maxAlto: 544, cabe: true }, obtenido: caso(640, 40, 0) },
        { caso: 'ventana 600, insets 50 / 60: el área libre (466) gana al 85 % (510)', esperado: { tope: 74, maxAlto: 466, cabe: true }, obtenido: caso(600, 50, 60) },
    ]);

    // 4. La tarjeta de lectura tiene la misma cabecera que la de video (título, fila del badge y botones).
    const cabeceraTarjeta = (code) => { const [n] = elementos(code, conEstilo(code, 'cardHeader')); return n ? normal(texto(code, n)) : ''; };
    // 7.7a2 (cambio declarado, N5): la de lectura suma el chip «Completa» al lado del estado; se quita
    // ese bloque (una sola vez) y el resto tiene que seguir igual a la de video.
    const CHIP = /\{Number\(item\.read_whole\) === 1 && \(\s*<View[\s\S]*?>Completa<\/Text>\s*<\/View>\s*\)\}/;
    const sinChip = (code) => code.replace(CHIP, '');
    check(`la cabecera de la tarjeta de lectura es igual a la de video (mismo JSX sin comentarios; en lectura, salvo el chip «Completa» de la 7.7a2); control negativo (la de ${REF_O17}) detectado`,
        cabeceraTarjeta(src.video).length > 0 && (src.reading.match(new RegExp(CHIP.source, 'g')) || []).length === 1 && cabeceraTarjeta(sinChip(src.reading)) === cabeceraTarjeta(src.video) && cabeceraTarjeta(ref.reading) !== cabeceraTarjeta(src.video)
        && cabeceraTarjeta(ref.video) === cabeceraTarjeta(src.video));

    // 5. En la tarjeta de lectura: arriba a la derecha solo ✏️ y 🗑️; ⏸ ↑ ↓ y «Reanudar» en la fila del badge; el título sin numberOfLines.
    const tarjetaLecturaOk = (code) => {
        const [acciones] = elementos(code, conEstilo(code, 'actionButtons'));
        const [cab] = elementos(code, conEstilo(code, 'cardHeaderLeft'));
        if (!acciones || !cab) return false;
        const a = texto(code, acciones), c = texto(code, cab);
        const onPress = (bloque) => elementos(bloque, (n) => nombreJsx(n) === 'TouchableOpacity').map((n) => attrTexto(bloque, n, 'onPress'));
        const [titulo] = elementos(c, (n) => nombreJsx(n) === 'Text' && normal(texto(c, n)).includes('{item.name}'));
        return igual(onPress(a), ['{() => handleEdit(item)}', '{() => handleDelete(item.id)}'])
            && igual(onPress(c), ['{() => handleResume(item)}', '{() => handleTogglePauseSeries(item)}', '{() => moveUp(index)}', '{() => moveDown(index)}'])
            && !!titulo && !attr(titulo, 'numberOfLines');
    };
    check('tarjeta de lectura: en actionButtons solo ✏️ y 🗑️; ⏸ ↑ ↓ y «Reanudar» en la fila del badge; el título sin numberOfLines (O15); control negativo (la de bee5aea) detectado',
        tarjetaLecturaOk(src.reading) && tarjetaLecturaOk(src.video) && !tarjetaLecturaOk(ref.reading));

    // 6. La cabecera de la grilla de lectura es la de video.
    const cabeceraGrilla = (code) => { const [n] = elementos(code, conEstilo(code, 'gridHeader')); return n ? normal(texto(code, n)) : ''; };
    check(`la cabecera de la grilla de lectura es igual a la de video (título completo, «Reiniciar» y ✕ arriba); control negativo (la de ${REF_O17}) detectado`,
        cabeceraGrilla(src.video).length > 0 && cabeceraGrilla(src.reading) === cabeceraGrilla(src.video) && cabeceraGrilla(ref.reading) !== cabeceraGrilla(src.video)
        && cabeceraGrilla(ref.video) === cabeceraGrilla(src.video) && estilosDe(src.reading, 'gridHeader') === estilosDe(src.video, 'gridHeader'));

    // 7. Sin cambios de lógica: las funciones del componente idénticas a bee5aea (salvo renderSeriesItem
    // de lectura) y nada cambiado en el motor, los datos, la sync, los servicios ni supabase/.
    const funciones = (code) => {
        const out = {};
        const prog = ast(code);
        const comp = prog.program.body.find((n) => n.type === 'ExportDefaultDeclaration');
        for (const st of comp.declaration.body.body) {
            if (st.type !== 'VariableDeclaration') continue;
            for (const d of st.declarations) {
                if (d.id.type === 'Identifier' && d.init && /FunctionExpression|ArrowFunctionExpression/.test(d.init.type)) out[d.id.name] = normal(texto(code, d.init));
            }
        }
        return out;
    };
    // 7.7a1 (ajuste 6): las funciones de la corrección 2 (4331f6f) frente a bee5aea, no el árbol actual
    // (la 7.7a1 cambia el formulario y los textos de lectura y D5 en video, a propósito).
    const c2 = Object.fromEntries(['video', 'reading'].map((t) => [t, spawnSync('git', ['show', `4331f6f:${PANT[t]}`], { encoding: 'utf8' }).stdout || '']));
    const igualesSalvo = (t, excepto) => {
        const a = funciones(c2[t]), b = funciones(ref[t]);
        const nombres = [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((n) => !excepto.includes(n));
        return nombres.length > 20 && nombres.every((n) => a[n] === b[n]);
    };
    // Desde la 7.6c (que sí cambia src/data, src/services y src/entertainment) se compara el commit de la
    // corrección 2 (4331f6f) con bee5aea, no el árbol actual: la comprobación es sobre esa corrección.
    const sinDif = spawnSync('git', ['diff', '--quiet', REF_O17, '4331f6f', '--', 'src/entertainment', 'src/data', 'src/sync', 'src/services', 'supabase'], { encoding: 'utf8' }).status === 0;
    check(`sin cambios de lógica: todas las funciones de las dos pantallas de 4331f6f idénticas a ${REF_O17} (salvo renderSeriesItem de lectura) y nada cambiado en src/entertainment, src/data, src/sync, src/services ni supabase/; control negativo detectado`,
        igualesSalvo('video', []) && igualesSalvo('reading', ['renderSeriesItem']) && sinDif
        && !(() => { const a = funciones(c2.reading.replace("informar('Aviso', 'Mínimo 1 parte.')", "informar('Aviso', 'x')")), b = funciones(ref.reading); return a.handleRemoveSeason === b.handleRemoveSeason; })());

    // 8. Versión de la corrección 2: desde la 7.6c (1.4.12 / 26), «al menos».
    const app = JSON.parse(leer('app.json')).expo;
    const versionNum = app.version.split('.').map(Number).reduce((a, n) => a * 1000 + n, 0);
    check('versión al menos 1.4.11 / versionCode 25', versionNum >= 1004011 && app.android.versionCode >= 25, `${app.version} / ${app.android.versionCode}`);
}

try { rmSync(WORK, { recursive: true, force: true }); } catch { /* conexiones abiertas en Windows */ }
console.log(fallas === 0 ? `\nFASE 7.6b: ${total} OK.` : `\n${fallas} de ${total} prueba(s) fallaron.`);
process.exit(fallas === 0 ? 0 : 1);
