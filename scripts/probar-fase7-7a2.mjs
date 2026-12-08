// Fase 7.7a2 — Bloque K y obra «completa» en lectura (D7–D10, N1–N5). Con migración (local 10,
// Supabase 9).
//
// Tablas esperadas ESCRITAS A MANO desde las decisiones y el plan aprobado (con sus 6 ajustes), no
// desde lo que la app hace hoy. Código real: motor (src/entertainment/), backlogUtils, la fachada
// (src/services/db.js) sobre BD node:sqlite SINTÉTICAS en un temporal del sistema, las funciones
// reales de las pantallas (scripts/lib/extraer-pantalla.mjs), el esquema real de
// supabase/migrations/ en PGlite (con el stub de auth) y, para la equivalencia, la migración y la
// compatibilidad, el código de la app 1.4.13 (a3cc3bb, cargado con `git show`). Nunca toca un
// proyecto remoto ni datos reales; no imprime filas.
//
// Notación de las colas: «Batman 1–3» = los capítulos 1 a 3 de Batman seguidos (los tramos
// consecutivos de una misma obra se juntan). Modelo (§2 del plan): P = vistos + interleave_offset
// (obra completa: P = interleave_offset); el pendiente k de una obra normal va en la vuelta
// floor((P + k) / K); los de una completa, todos en floor(P / K); dentro de una vuelta, por sort_order
// y la posición del capítulo en su obra.
//
// Secciones:
//   1. motor puro: T1–T11, T14, desempate explícito (ajuste 1, con control negativo)
//   2. T12: K = 1 en lectura idéntico a a3cc3bb y video idéntico (semilla)
//   3. Registro real (loadData) con la fachada: T1–T4, T5 (pausa real), T6–T7 (Continuar / Volver a
//      leer / grilla P2 reales), T8 (Reiniciar real), T13 (Deshacer real)
//   4. formulario de categoría real (openModal / handleSave) e historial de ritmo con K
//   5. obra real (handleEdit / handleSave): «completa», N1 (ajuste 6) y su escritura
//   6. migración local 10 sobre una BD v9 de la app 1.4.13 (a3cc3bb)
//   7. Supabase: migración 9, privilegios, CHECK, verificar-fase7-7a2, verificar-fase2, auditar-fase6
//   8. sync entre 2 dispositivos
//   9. compatibilidad a (1.4.13 contra el servidor con las columnas) y b (1.4.14 contra uno sin ellas)
//  10. estáticas con controles negativos
//  11. versión
//
// Uso: node scripts/probar-fase7-7a2.mjs
import { extraer, instanciar as instanciarPantalla, leerFuente } from './lib/extraer-pantalla.mjs'; // antes que test-hooks
import { parse as parseBabel } from '@babel/parser'; // también antes que test-hooks (su hook de .json lo rompe)
import './lib/test-hooks.mjs';
import { rmSync, mkdirSync, readFileSync, writeFileSync, readdirSync, copyFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { pathToFileURL } from 'node:url';
import { spawnSync, execFileSync } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import { PGlite } from '@electric-sql/pglite';
import { cargarAppVieja } from './lib/app-vieja.mjs';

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
const { toRemote, fromRemote } = await import('../src/sync/mapping.ts');
const utils = await import('../src/services/backlogUtils.js');
const motorCola = await import('../src/entertainment/queue.ts');
const motorDetalle = await import('../src/entertainment/seriesDetail.ts');
const motorCategoria = await import('../src/entertainment/category.ts');
const motorVinculo = await import('../src/entertainment/link.ts');
const { DEPS_BUSQUEDA } = await import('./lib/deps-busqueda.mjs'); // 7.8a: dependencias nuevas de handleSave (sin metadatos)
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

const REF = 'a3cc3bb'; // app 1.4.13 (la 7.7a1)
const REF_VIDEO = '351e6ed'; // cierre de la 7.7a1: las pantallas de video no cambian desde ahí
const PANT = { video: 'src/screens/SeriesDetailScreen.js', reading: 'src/screens/ReadingDetailScreen.js' };
const REG = { video: 'src/screens/ChapterRegistryScreen.js', reading: 'src/screens/ReadingRegistryScreen.js' };
const CATEGORIAS = 'src/screens/SeriesAnimeScreen.js';
const MIGRACION_NUEVA = '20261201000100_bloque_k.sql';
const CFG = { ...DEFAULT_SYNC_CONFIG, enabled: true };
const WORK = join(tmpdir(), 'registro-pruebas-fase7-7a2').replace(/\\/g, '/');
try { rmSync(WORK, { recursive: true, force: true }); } catch { /* archivos abiertos de una ejecución anterior */ }
mkdirSync(WORK, { recursive: true });
const D = createDevices(`${WORK}/disp`);
let nBD = 0;
const UID = '00000000-0000-4000-8000-0000000077a2'; // uid SINTÉTICO
const TODOS = { Monday: 1, Tuesday: 1, Wednesday: 1, Thursday: 1, Friday: 1, Saturday: 1, Sunday: 1 };
const NINGUNO = { Monday: 0, Tuesday: 0, Wednesday: 0, Thursday: 0, Friday: 0, Saturday: 0, Sunday: 0 };
const dia = (n) => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + n); return utils.getLocalDateString(d); };
const fechaDe = (n) => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() + n); return d; };
const noop = () => {};
const instanciar = (ext, deps) => instanciarPantalla(ext, {
    ...utils, ...motorCola, ...motorDetalle, ...motorCategoria, ...motorVinculo, link: null, newType: null, newStartYear: '',
    blockSize: '1', setBlockSize: noop, readWhole: false, setReadWhole: noop, category: null, currentCategory: null, ...DEPS_BUSQUEDA, ...deps,
});
const B3 = { k: 3, lectura: true };

// Cola → texto («Batman 1–3, Saga 1–4…»): junta los capítulos consecutivos de una misma obra.
function resumen(cola) {
    const out = [];
    for (const it of cola) {
        const ult = out[out.length - 1];
        if (ult && ult.n === it.seriesName && ult.s === it.season && it.episode === ult.b + 1) ult.b = it.episode;
        else out.push({ n: it.seriesName, s: it.season, a: it.episode, b: it.episode });
    }
    return out.map((x) => (x.a === x.b ? `${x.n} ${x.a}` : `${x.n} ${x.a}–${x.b}`)).join(', ');
}
// Obra sintética del motor (una lista de n capítulos). `w` leídos; puntero = w + 1 (cerrada: = w).
function obra(name, n, { sort, w = 0, off = 0, whole = 0, status = 'Mirando', ptr = null, zero = 0 } = {}) {
    const cerrada = status === 'En espera' || status === 'Terminado';
    return {
        id: name, s_id: name, name, s_name: name, status, current_season: 1, current_episode: ptr ?? (cerrada ? w : w + 1),
        initial_season: 1, initial_episode: 1, watched_count: w, interleave_offset: off, read_whole: whole,
        sort_order: sort, total_seasons: 1, seasons: [{ season_number: 1, episode_count: n, has_episode_zero: zero }],
    };
}
const ordenar = (lista) => [...lista].sort((a, b) => a.sort_order - b.sort_order);
const cola = (lista, bloque = B3) => resumen(motorCola.buildQueue(clonar(ordenar(lista)), bloque));

// Hojas (useSheet) que registran; confirm elige la primera acción cuyo texto está en la lista.
function hojas(eleccion = []) {
    const lista = Array.isArray(eleccion) ? eleccion : [eleccion];
    const registro = [];
    const avisos = [];
    let id = 0;
    return {
        registro, avisos,
        informar: (titulo, mensaje) => { registro.push({ titulo, mensaje }); },
        avisar: ({ titulo, mensaje, accion, duracion } = {}) => { const a = { id: ++id, titulo, mensaje, accion, duracion }; avisos.push(a); registro.push({ titulo, mensaje, aviso: true }); return a.id; },
        cerrarAviso: noop,
        confirm: async ({ titulo, mensaje, acciones }) => {
            registro.push({ titulo, mensaje, botones: (acciones || []).map((a) => a.texto) });
            const a = (acciones || []).find((x) => lista.includes(x.texto));
            return a ? a.clave : null;
        },
    };
}

// =============================================================================================
seccion('1. Motor puro: T1–T11, T14 y el desempate explícito (ajuste 1)');
const BAT = (o = {}) => obra('Batman', 10, { sort: 1, ...o });
const SAGA = (o = {}) => obra('Saga', 4, { sort: 2, whole: 1, ...o });
const SPI = (o = {}) => obra('Spider-Man', 10, { sort: 3, ...o });
{
    tabla('T1: K = 3, Batman (10), Saga (4, completa) y Spider-Man (10), todas nuevas', [
        { caso: 'T1', esperado: 'Batman 1–3, Saga 1–4, Spider-Man 1–3, Batman 4–6, Spider-Man 4–6, Batman 7–9, Spider-Man 7–9, Batman 10, Spider-Man 10', obtenido: cola([BAT({ status: 'Nueva' }), SAGA({ status: 'Nueva' }), SPI({ status: 'Nueva' })]) },
    ]);
    tabla('T2 y T3 (N4: marcar a Spider-Man antes que el Batman 3 solo cambia su propio orden)', [
        { caso: 'T2: Batman 1–2 leídos', esperado: 'Batman 3, Saga 1–4, Spider-Man 1–3, Batman 4–6, Spider-Man 4–6, Batman 7–9, Spider-Man 7–9, Batman 10, Spider-Man 10', obtenido: cola([BAT({ w: 2 }), SAGA({ status: 'Nueva' }), SPI({ status: 'Nueva' })]) },
        { caso: 'T3: y Spider-Man 1 leído', esperado: 'Batman 3, Saga 1–4, Spider-Man 2–3, Batman 4–6, Spider-Man 4–6, Batman 7–9, Spider-Man 7–9, Batman 10, Spider-Man 10', obtenido: cola([BAT({ w: 2 }), SAGA({ status: 'Nueva' }), SPI({ w: 1 })]) },
    ]);
    // T4: alta real de buildSeriesSave (offset = r0·K, sort_order MAX + 1 lo pone el repositorio).
    const alta = (lista) => motorDetalle.buildSeriesSave({ category: { id: 'c' }, name: 'Nueva', description: '', status: 'Nueva', currentSeason: 1, currentEpisode: 1, validSeasons: [{ number: 1, episodes: '10' }], isEditing: false, originalList: lista, bloque: B3, readWhole: false }).seriesData;
    const l2 = [BAT({ w: 2 }), SAGA({ status: 'Nueva' }), SPI({ status: 'Nueva' })];
    const a2 = alta(l2);
    const l4 = [BAT({ w: 4 }), SAGA({ w: 4, status: 'Terminado' }), SPI({ w: 3 })];
    const a4 = alta(l4);
    tabla('T4: una obra nueva entra con un bloque completo al final de la vuelta en curso', [
        { caso: 'desde T2 (r0 = 0)', esperado: { offset: 0, read_whole: 0, cola: 'Batman 3, Saga 1–4, Spider-Man 1–3, Nueva 1–3, Batman 4–6, Spider-Man 4–6, Nueva 4–6, Batman 7–9, Spider-Man 7–9, Nueva 7–9, Batman 10, Spider-Man 10, Nueva 10' },
            obtenido: { offset: a2.interleave_offset, read_whole: a2.read_whole, cola: cola([...l2, obra('Nueva', 10, { sort: 4, status: 'Nueva', off: a2.interleave_offset })]) } },
        { caso: 'en la vuelta 1 (r0 = 1 → offset 3)', esperado: { offset: 3, cola: 'Batman 5–6, Spider-Man 4–6, Nueva 1–3, Batman 7–9, Spider-Man 7–9, Nueva 4–6, Batman 10, Spider-Man 10, Nueva 7–10' },
            obtenido: { offset: a4.interleave_offset, cola: cola([...l4, obra('Nueva', 10, { sort: 4, status: 'Nueva', off: a4.interleave_offset })]) } },
    ]);
    // T5: Spider-Man pausada y reanudada a mitad de una vuelta (decideTogglePause real).
    const l5 = [BAT({ w: 4 }), obra('Spider-Man', 10, { sort: 2, w: 2, status: 'Pausado' }), obra('Flash', 4, { sort: 3, off: 3, status: 'Nueva' })];
    const d5 = motorDetalle.decideTogglePause(l5[1], l5, B3);
    tabla('T5: reanudar de una pausa → bloque completo en la vuelta en curso y en su posición de sort_order', [
        { caso: 'Spider-Man (2 leídos) con r0 = 1', esperado: { accion: 'resume', offset: 1, cola: 'Batman 5–6, Spider-Man 3–5, Flash 1–3, Batman 7–9, Spider-Man 6–8, Flash 4, Batman 10, Spider-Man 9–10' },
            obtenido: { accion: d5.action, offset: d5.interleaveOffset, cola: cola([l5[0], { ...l5[1], status: 'Mirando', interleave_offset: d5.interleaveOffset }, l5[2]]) } },
    ]);
    // T6: «Continuar» y la grilla que reabre hacia adelante (P2), con resumePlacement real.
    const X8 = obra('X', 8, { sort: 2, w: 5, status: 'En espera' });
    const p6 = motorDetalle.resumePlacement(X8, [BAT({ w: 4 }), X8], 0, B3);
    const X10 = obra('X', 10, { sort: 2, w: 5, status: 'En espera' });
    const p6b = motorDetalle.resumePlacement(X10, [BAT({ w: 4 }), X10], 2, B3);
    tabla('T6: «Continuar» y la grilla P2 → bloque completo al final de la vuelta en curso', [
        { caso: 'Continuar: 5 de 8 leídos, r0 = 1', esperado: { offset: -2, cola: 'Batman 5–6, X 6–8, Batman 7–10' },
            obtenido: { offset: p6.interleaveOffset, cola: cola([BAT({ w: 4 }), { ...X8, status: 'Mirando', current_episode: 6, interleave_offset: p6.interleaveOffset, sort_order: 9 }]) } },
        { caso: 'grilla P2: 5 de 10 leídos, marca 6–7 (después de las marcas)', esperado: { offset: -4, cola: 'Batman 5–6, X 8–10, Batman 7–10' },
            obtenido: { offset: p6b.interleaveOffset, cola: cola([BAT({ w: 4 }), { ...X10, status: 'Mirando', watched_count: 7, current_episode: 8, interleave_offset: p6b.interleaveOffset, sort_order: 9 }]) } },
    ]);
    // T7: «Volver a leer» desde el capítulo 2 (8 leídos de la vuelta anterior).
    const X7 = obra('X', 8, { sort: 2, w: 8, status: 'Terminado' });
    const p7 = motorDetalle.resumePlacement(X7, [BAT({ w: 4 }), X7], 0, B3);
    tabla('T7: «Volver a leer» → bloque completo desde el inicio elegido, al final de la vuelta en curso', [
        { caso: 'inicio en el 2, r0 = 1', esperado: { offset: -5, cola: 'Batman 5–6, X 2–4, Batman 7–9, X 5–7, Batman 10, X 8' },
            obtenido: { offset: p7.interleaveOffset, cola: cola([BAT({ w: 4 }), { ...X7, status: 'Nueva', current_episode: 2, initial_episode: 2, interleave_offset: p7.interleaveOffset, sort_order: 9 }]) } },
    ]);
    // T8: «Reiniciar» (el puntero vuelve al inicio; vistos e interleave_offset no cambian).
    const S6 = obra('Saga', 6, { sort: 2, w: 2, off: 3, whole: 1 });
    tabla('T8: «Reiniciar» no cambia la vuelta ni la posición; lo que quedaba del bloque sigue ahí', [
        { caso: 'normal, antes', esperado: 'Batman 5–6, Spider-Man 4–6, Batman 7–9, Spider-Man 7–9, Batman 10, Spider-Man 10', obtenido: cola([BAT({ w: 4 }), obra('Spider-Man', 10, { sort: 2, w: 3 })]) },
        { caso: 'normal, después (Batman desde el 1)', esperado: 'Batman 1–2, Spider-Man 4–6, Batman 3–5, Spider-Man 7–9, Batman 6–8, Spider-Man 10, Batman 9–10', obtenido: cola([BAT({ w: 4, ptr: 1 }), obra('Spider-Man', 10, { sort: 2, w: 3 })]) },
        { caso: 'completa, antes', esperado: 'Batman 5–6, Saga 3–6, Batman 7–10', obtenido: cola([BAT({ w: 4 }), S6]) },
        { caso: 'completa, después (Saga desde el 1)', esperado: 'Batman 5–6, Saga 1–6, Batman 7–10', obtenido: cola([BAT({ w: 4 }), { ...S6, current_episode: 1 }]) },
    ]);
    // T9: K de 3 a 2 hoy: la cola de hoy sigue con 3 y la de mañana usa 2 (fecha como parámetro).
    const cat9 = { type: 'reading', block_size: 2, quotas_history: [{ start_date: dia(-5), end_date: dia(0), block_size: 3 }, { start_date: dia(1), end_date: null, block_size: 2 }] };
    const kHoy = utils.getBlockSizeForDate(fechaDe(0), cat9), kManana = utils.getBlockSizeForDate(fechaDe(1), cat9);
    const AB = [obra('A', 10, { sort: 1, status: 'Nueva' }), obra('B', 10, { sort: 2, status: 'Nueva' })];
    tabla('T9: la K de cada día sale del historial (getBlockSizeForDate) y la cola usa la de hoy', [
        { caso: 'K hoy / mañana', esperado: [3, 2], obtenido: [kHoy, kManana] },
        { caso: 'cola de hoy (K = 3)', esperado: 'A 1–3, B 1–3, A 4–6, B 4–6, A 7–9, B 7–9, A 10, B 10', obtenido: cola(AB, motorDetalle.readingBlock(cat9, fechaDe(0))) },
        { caso: 'cola de mañana (K = 2)', esperado: 'A 1–2, B 1–2, A 3–4, B 3–4, A 5–6, B 5–6, A 7–8, B 7–8, A 9–10, B 9–10', obtenido: cola(AB, motorDetalle.readingBlock(cat9, fechaDe(1))) },
        { caso: 'período NULL → la K de la categoría; sin historial → la de la categoría; NULL → 1; fuera de rango → 1; video → 1',
            esperado: [4, 5, 1, 1, 1],
            obtenido: [utils.getBlockSizeForDate(fechaDe(0), { type: 'reading', block_size: 4, quotas_history: [{ start_date: dia(-5), end_date: null, block_size: null }] }),
                utils.getBlockSizeForDate(fechaDe(0), { type: 'reading', block_size: 5 }),
                utils.getBlockSizeForDate(fechaDe(0), { type: 'reading', block_size: null }),
                utils.getBlockSizeForDate(fechaDe(0), { type: 'reading', block_size: 120 }),
                utils.getBlockSizeForDate(fechaDe(0), { type: 'video', block_size: 3 })] },
    ]);
    // T10 (N1, ajuste 6): activar o quitar «completa» a mitad → el siguiente capítulo queda en la misma vuelta.
    const editar = (saved, readWhole) => motorDetalle.buildSeriesSave({ category: { id: 'c' }, name: saved.name, description: '', status: saved.status, currentSeason: 1, currentEpisode: 1, validSeasons: [{ number: 1, episodes: String(saved.seasons[0].episode_count) }], isEditing: true, originalList: [saved], startLocked: true, bloque: B3, readWhole, saved }).seriesData;
    const vuelta = (s) => motorCola.roundOf(s, 0, B3);
    const b4 = BAT({ w: 4 });
    const e1 = editar(b4, true);
    const b4c = { ...b4, read_whole: 1, interleave_offset: e1.interleave_offset };
    const e2 = editar(b4c, false);
    const e3 = editar(BAT({ status: 'Nueva' }), true);
    const xe = obra('X', 8, { sort: 2, w: 5, off: 1, status: 'En espera' });
    const e4 = editar(xe, true);
    const xec = { ...xe, read_whole: 1, interleave_offset: e4.interleave_offset };
    const c4 = motorDetalle.resumePlacement(xec, [BAT({ w: 4 }), xec], 0, B3);
    const xn = obra('X', 8, { sort: 2, w: 8, off: -5, status: 'Nueva', ptr: 2 });
    const e5 = editar(xn, true);
    tabla('T10 (N1): el ajuste de interleave_offset con los leídos de la obra GUARDADA', [
        { caso: 'Batman normal, 4 leídos → completa', esperado: { escribe: { read_whole: 1, interleave_offset: 4 }, vuelta: [1, 1], cola: 'Batman 5–10, Spider-Man 4–10' },
            obtenido: { escribe: { read_whole: e1.read_whole, interleave_offset: e1.interleave_offset }, vuelta: [vuelta(b4), vuelta(b4c)], cola: cola([b4c, obra('Spider-Man', 10, { sort: 3, w: 3 })]) } },
        { caso: 'y de vuelta a normal', esperado: { read_whole: 0, interleave_offset: 0, vuelta: 1 }, obtenido: { read_whole: e2.read_whole, interleave_offset: e2.interleave_offset, vuelta: vuelta({ ...b4c, read_whole: 0, interleave_offset: e2.interleave_offset }) } },
        { caso: 'sin nada leído: no se escribe interleave_offset', esperado: { read_whole: 1, tieneOffset: false }, obtenido: { read_whole: e3.read_whole, tieneOffset: Object.prototype.hasOwnProperty.call(e3, 'interleave_offset') } },
        { caso: 'X En espera (5 de 8, offset 1) → completa → «Continuar» (r0 = 1)', esperado: { edicion: { read_whole: 1, interleave_offset: 6 }, continuar: 3, cola: 'Batman 5–6, X 6–8, Batman 7–10' },
            obtenido: { edicion: { read_whole: e4.read_whole, interleave_offset: e4.interleave_offset }, continuar: c4.interleaveOffset, cola: cola([BAT({ w: 4 }), { ...xec, status: 'Mirando', current_episode: 6, interleave_offset: c4.interleaveOffset, sort_order: 9 }]) } },
        { caso: 'Nueva tras «Volver a leer» (8 leídos, offset −5) → completa', esperado: { interleave_offset: 3, vuelta: [1, 1] }, obtenido: { interleave_offset: e5.interleave_offset, vuelta: [vuelta(xn), vuelta({ ...xn, read_whole: 1, interleave_offset: e5.interleave_offset })] } },
    ]);
    tabla('T11 (ejemplo del diseño): K = 4 con A y B', [
        { caso: 'K = 4', esperado: 'A 1–4, B 1–4, A 5–8, B 5–8, A 9–10, B 9–10', obtenido: cola(AB, { k: 4, lectura: true }) },
    ]);
    const filas = (n, zero = false) => [{ number: 1, episodes: String(n), zero }];
    const conserva = motorDetalle.buildSeriesSave({ category: { id: 'c' }, name: 'C', description: '', status: 'Mirando', currentSeason: 1, currentEpisode: 1, validSeasons: filas(3), isEditing: true, originalList: [], startLocked: true, bloque: B3, readWhole: true, saved: obra('C', 3, { w: 1, whole: 1 }) }).seriesData;
    tabla('T14 (N2): el interruptor se compara con la K guardada de la categoría', [
        { caso: '3 capítulos con K = 3 → oculto; 4 → visible; Capítulo 0 + 3 → visible', esperado: [false, true, true], obtenido: [motorDetalle.canReadWhole(filas(3), 3), motorDetalle.canReadWhole(filas(4), 3), motorDetalle.canReadWhole(filas(3, true), 3)] },
        { caso: 'filas de la obra guardada (episode_count / has_episode_zero) y categoría NULL = 1', esperado: [true, false, 1, 7], obtenido: [motorDetalle.canReadWhole([{ season_number: 1, episode_count: 2, has_episode_zero: 0 }], motorDetalle.categoryBlockSize({ block_size: null })), motorDetalle.canReadWhole([{ season_number: 1, episode_count: 1, has_episode_zero: 0 }], 1), motorDetalle.categoryBlockSize({}), motorDetalle.categoryBlockSize({ block_size: 7 })] },
        { caso: 'activo y el total baja a K o menos → se conserva (sin mover la obra)', esperado: { read_whole: 1, tieneOffset: false }, obtenido: { read_whole: conserva.read_whole, tieneOffset: Object.prototype.hasOwnProperty.call(conserva, 'interleave_offset') } },
    ]);
    // Ajuste 1: el desempate por la posición del capítulo en su obra es explícito.
    const lista1 = ordenar([BAT({ status: 'Nueva' }), SAGA({ status: 'Nueva' }), SPI({ status: 'Nueva' })]);
    const invertido = (a, b) => { const c = motorCola.compareQueueEntries(a, b); return c !== 0 && (a.ep.interleavedOrder !== b.ep.interleavedOrder || a.ep.sortOrder !== b.ep.sortOrder) ? c : b.index - a.index; };
    const conInvertido = resumen(motorCola.decorateQueue(clonar(lista1), B3).sort(invertido).map((x) => x.ep));
    const T1 = 'Batman 1–3, Saga 1–4, Spider-Man 1–3, Batman 4–6, Spider-Man 4–6, Batman 7–9, Spider-Man 7–9, Batman 10, Spider-Man 10';
    const orden1 = motorCola.buildQueue(clonar(lista1), B3);
    // El índice interno no sale en el resultado: cada elemento tiene los mismos campos de siempre
    // (y sus valores con K = 1 son los de a3cc3bb: sección 2).
    check('desempate explícito por la posición del capítulo (no depende de un ordenamiento estable; el índice no sale en el resultado); control negativo: el comparador que invierte los empates da otro orden y no cumple T1',
        resumen(orden1) === T1 && conInvertido !== T1 && orden1.every((it) => Object.keys(it).join(',') === 'uniqueId,seriesId,seriesName,season,episode,status,interleavedOrder,sortOrder'),
        `invertido: ${conInvertido}`);
}

// =============================================================================================
seccion(`2. T12: K = 1 en lectura idéntico a ${REF}, y video idéntico (semilla)`);
{
    // Motor de a3cc3bb: src/entertainment/*.ts y backlogUtils.js de ese commit en un temporal (.mts:
    // Node 24 quita los tipos), con los imports relativos reescritos.
    const DIR = `${WORK}/ref-${REF}`;
    mkdirSync(DIR, { recursive: true });
    const archivos = execFileSync('git', ['ls-tree', '--name-only', `${REF}`, 'src/entertainment/'], { encoding: 'utf8' }).split('\n').filter((f) => f.endsWith('.ts'));
    for (const f of archivos) {
        const nombre = f.split('/').pop().replace(/\.ts$/, '');
        const codigo = execFileSync('git', ['show', `${REF}:${f}`], { encoding: 'utf8' })
            .replace(/from '\.\/([A-Za-z]+)'/g, "from './$1.mts'").replaceAll("from '../services/backlogUtils'", "from './backlogUtils.mjs'");
        writeFileSync(`${DIR}/${nombre}.mts`, codigo);
    }
    writeFileSync(`${DIR}/backlogUtils.mjs`, execFileSync('git', ['show', `${REF}:src/services/backlogUtils.js`], { encoding: 'utf8' }));
    const colaRef = await import(pathToFileURL(`${DIR}/queue.mts`).href);
    const detalleRef = await import(pathToFileURL(`${DIR}/seriesDetail.mts`).href);
    // Generador con semilla (mulberry32).
    const rng = ((a) => () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; })(77002);
    const ent = (a, b) => a + Math.floor(rng() * (b - a + 1));
    const ESTADOS = ['Nueva', 'Mirando', 'Mirando', 'En espera', 'Terminado', 'Pausado'];
    const generar = (conWhole) => {
        const n = ent(1, 6);
        const orden = Array.from({ length: n }, (_, i) => i + 1).sort(() => rng() - 0.5);
        return ordenar(Array.from({ length: n }, (_, i) => {
            const caps = ent(1, 14), w = ent(0, caps);
            return obra(`S${i}`, caps, { sort: orden[i], w, off: ent(-6, 6), status: ESTADOS[ent(0, ESTADOS.length - 1)], whole: conWhole ? ent(0, 1) : 0, zero: ent(0, 4) === 0 ? 1 : 0 });
        }));
    };
    const L1 = { k: 1, lectura: true };
    let casos = 0, comp = 0;
    const difLectura = [], difVideo = [];
    for (let i = 0; i < 600; i++) {
        const lista = generar(false);
        casos++;
        const cmp = (nombre, a, b) => { comp++; if (!igual(a, b)) difLectura.push(`${i}:${nombre}`); };
        cmp('buildQueue', colaRef.buildQueue(clonar(lista)), motorCola.buildQueue(clonar(lista), L1));
        cmp('currentRound', colaRef.currentRound(clonar(lista)), motorCola.currentRound(clonar(lista), L1));
        for (const s of lista) {
            const m = ent(0, 3);
            cmp('resumePlacement', detalleRef.resumePlacement(clonar(s), clonar(lista), m), motorDetalle.resumePlacement(clonar(s), clonar(lista), m, L1));
            cmp('decideTogglePause', detalleRef.decideTogglePause(clonar(s), clonar(lista)), motorDetalle.decideTogglePause(clonar(s), clonar(lista), L1));
        }
        const args = { category: { id: 'c' }, name: 'N', description: '', status: 'Nueva', currentSeason: 1, currentEpisode: 1, validSeasons: [{ number: 1, episodes: '5' }], isEditing: false, originalList: clonar(lista) };
        const { read_whole, ...nuevo } = motorDetalle.buildSeriesSave({ ...args, bloque: L1, readWhole: false }).seriesData;
        cmp('buildSeriesSave (alta)', detalleRef.buildSeriesSave(clonar(args)).seriesData, nuevo);
        // Video: sin `bloque`, con read_whole cualquiera (no cuenta), exactamente lo de a3cc3bb.
        const lv = generar(true);
        const cv = (nombre, a, b) => { comp++; if (!igual(a, b)) difVideo.push(`${i}:${nombre}`); };
        cv('buildQueue', colaRef.buildQueue(clonar(lv)), motorCola.buildQueue(clonar(lv)));
        cv('currentRound', colaRef.currentRound(clonar(lv)), motorCola.currentRound(clonar(lv)));
        for (const s of lv) {
            cv('resumePlacement', detalleRef.resumePlacement(clonar(s), clonar(lv), 1), motorDetalle.resumePlacement(clonar(s), clonar(lv), 1));
            cv('decideTogglePause', detalleRef.decideTogglePause(clonar(s), clonar(lv)), motorDetalle.decideTogglePause(clonar(s), clonar(lv)));
        }
        cv('buildSeriesSave', detalleRef.buildSeriesSave({ ...clonar(args), originalList: clonar(lv) }).seriesData, motorDetalle.buildSeriesSave({ ...clonar(args), originalList: clonar(lv) }).seriesData);
    }
    check(`lectura con K = 1 (sin obras completas): cola, ronda actual, colocaciones, pausa y alta idénticas a ${REF} en ${casos} casos con semilla (${comp} comparaciones en total)`, difLectura.length === 0, difLectura.slice(0, 5).join(', '));
    check(`video (sin bloque, read_whole cualquiera): idéntico a ${REF} en ${casos} casos con semilla`, difVideo.length === 0, difVideo.slice(0, 5).join(', '));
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
    const uno = async (sql, a = []) => ({ ...(await dev.svc.db.getFirstAsync(sql, a)) });
    const todas = async (sql, a = []) => (await dev.svc.db.getAllAsync(sql, a)).map((x) => ({ ...x }));
    const categoriaPorId = async (id) => (ok(await db.getEntertainmentCategories(uid), 'cats')).categories.find((c) => c.id === id);
    const categoria = async (type = 'reading', { k = 3, startDate = dia(-5), frequency = type === 'reading' ? 3 : 0, limite = 10 } = {}) => {
        const res = ok(await db.addEntertainmentCategory(uid, { name: `Cat ${type} ${++nBD}`, type, startDate, daysOfWeek: TODOS, frequency, seriesCount: limite, description: null, ...(type === 'reading' ? { blockSize: k } : {}) }), 'cat');
        return categoriaPorId(res.id);
    };
    const lista = async (cat) => {
        const res = ok(await db.getSeriesByCategory(cat.id), 'getSeriesByCategory');
        const out = [];
        for (const s of res.series) out.push({ ...s, seasons: ok(await db.getSeasonsBySeries(s.id), 'seasons').seasons });
        return out;
    };
    const serie = async (cat, name) => (await lista(cat)).find((s) => s.name === name);
    let reloj = Date.UTC(2026, 10, 20, 12);
    const marcar = async (type, s, caps, final) => {
        for (const [i, [sn, en]] of caps.entries()) {
            const sig = i === caps.length - 1 ? final : { season: caps[i + 1][0], episode: caps[i + 1][1], status: 'Mirando' };
            ok(await quiet(() => db.markEpisodesWatched(s.id, type, [{ season: sn, episode: en }], sig, (reloj += 60000))), 'markEpisodesWatched');
        }
        await pausa(3);
    };
    const marcaOutbox = async () => (await uno('SELECT COALESCE(MAX(id), 0) m FROM outbox')).m;
    const outboxDesde = async (m) => todas('SELECT table_name t, row_id r, COUNT(*) n FROM outbox WHERE id > ? GROUP BY table_name, row_id ORDER BY table_name', [m]);
    return { dev, db, usar, ok, uno, todas, categoriaPorId, categoria, lista, serie, marcar, marcaOutbox, outboxDesde };
}

// handleSave real del formulario de la obra (crear o editar).
async function guardarObra(E, cat, { name, n, editar = null, readWhole = false, status = 'Nueva', zero = false }) {
    const H = hojas();
    const originalList = await E.lista(cat);
    const s = editar ? originalList.find((x) => x.name === editar) : null;
    const ctx = s ? motorDetalle.startOf(s) : { season: 1, episode: 1 };
    const handleSave = instanciar(extraer(PANT.reading, 'handleSave'), {
        name, description: '', status: s ? s.status : status, seasons: [{ number: 1, episodes: String(n), zero }], currentSeason: ctx.season, currentEpisode: ctx.episode,
        isEditing: !!s, editingSeriesId: s ? s.id : null, originalList, category: cat, currentCategory: cat, db: E.db, ...H,
        readWhole, setModalVisible: noop, fetchSeries: noop, resetForm: noop,
    });
    await quiet(() => handleSave());
    await pausa(3);
    return H.registro.map((x) => x.mensaje);
}

// Cola real del Registro de lectura (loadData) en la pestaña de pendientes.
async function registro(E, cat) {
    let items = null, raw = null;
    const cap = { setRawSeries: (v) => { raw = v; }, setItems: (v) => { items = v; }, setLoading: noop, setCurrentCategory: noop, setCounts: noop };
    const loadData = instanciar(extraer(REG.reading, 'loadData'), { ...cap, db: E.db, user: { id: UID }, category: cat, currentTab: 'pending', setBacklogInfo: noop, console });
    await quiet(() => loadData());
    return { items: items || [], raw: raw || [] };
}
const colaReal = async (E, cat) => resumen((await registro(E, cat)).items);

// =============================================================================================
seccion('3. Registro real (loadData) con la fachada: T1–T8 y T13');
{
    const E = await entorno();
    const cat = await E.categoria('reading', { k: 3 });
    const a1 = await guardarObra(E, cat, { name: 'Batman', n: 10 });
    const a2 = await guardarObra(E, cat, { name: 'Saga', n: 4, readWhole: true });
    const a3 = await guardarObra(E, cat, { name: 'Spider-Man', n: 10 });
    const t1 = await colaReal(E, cat);
    await E.marcar('reading', await E.serie(cat, 'Batman'), [[1, 1], [1, 2]], { season: 1, episode: 3, status: 'Mirando' });
    const t2 = await colaReal(E, cat);
    await E.marcar('reading', await E.serie(cat, 'Spider-Man'), [[1, 1]], { season: 1, episode: 2, status: 'Mirando' });
    const t3 = await colaReal(E, cat);
    const E2 = await entorno();
    const cat2 = await E2.categoria('reading', { k: 3 });
    for (const [n, c, w] of [['Batman', 10, false], ['Saga', 4, true], ['Spider-Man', 10, false]]) await guardarObra(E2, cat2, { name: n, n: c, readWhole: w });
    await E2.marcar('reading', await E2.serie(cat2, 'Batman'), [[1, 1], [1, 2]], { season: 1, episode: 3, status: 'Mirando' });
    await guardarObra(E2, cat2, { name: 'Nueva', n: 10 });
    const t4 = await colaReal(E2, cat2);
    const sagaReal = await E.serie(cat, 'Saga');
    tabla('T1–T4 con el handleSave real de la obra, las marcas de la fachada y el loadData real', [
        { caso: 'altas sin errores; Saga guardada completa', esperado: { errores: [], read_whole: 1 }, obtenido: { errores: [...a1, ...a2, ...a3], read_whole: sagaReal.read_whole } },
        { caso: 'T1', esperado: 'Batman 1–3, Saga 1–4, Spider-Man 1–3, Batman 4–6, Spider-Man 4–6, Batman 7–9, Spider-Man 7–9, Batman 10, Spider-Man 10', obtenido: t1 },
        { caso: 'T2', esperado: 'Batman 3, Saga 1–4, Spider-Man 1–3, Batman 4–6, Spider-Man 4–6, Batman 7–9, Spider-Man 7–9, Batman 10, Spider-Man 10', obtenido: t2 },
        { caso: 'T3', esperado: 'Batman 3, Saga 1–4, Spider-Man 2–3, Batman 4–6, Spider-Man 4–6, Batman 7–9, Spider-Man 7–9, Batman 10, Spider-Man 10', obtenido: t3 },
        { caso: 'T4', esperado: 'Batman 3, Saga 1–4, Spider-Man 1–3, Nueva 1–3, Batman 4–6, Spider-Man 4–6, Nueva 4–6, Batman 7–9, Spider-Man 7–9, Nueva 7–9, Batman 10, Spider-Man 10, Nueva 10', obtenido: t4 },
    ]);

    // T5: pausa y reanudación reales (handleTogglePauseSeries).
    const E5 = await entorno();
    const cat5 = await E5.categoria('reading', { k: 3 });
    for (const [n, c] of [['Batman', 10], ['Spider-Man', 10], ['Flash', 4]]) await guardarObra(E5, cat5, { name: n, n: c });
    await E5.marcar('reading', await E5.serie(cat5, 'Batman'), [[1, 1], [1, 2], [1, 3], [1, 4]], { season: 1, episode: 5, status: 'Mirando' });
    await E5.marcar('reading', await E5.serie(cat5, 'Flash'), [[1, 1], [1, 2], [1, 3]], { season: 1, episode: 4, status: 'Mirando' });
    const pausar = async () => {
        const originalList = await E5.lista(cat5);
        const fn = instanciar(extraer(PANT.reading, 'handleTogglePauseSeries'), { originalList, db: E5.db, fetchSeries: noop, category: cat5, currentCategory: cat5 });
        await quiet(() => fn(originalList.find((x) => x.name === 'Spider-Man')));
        await pausa(3);
    };
    await pausar();
    // Spider-Man con 2 leídos (se marcan con la fachada mientras está pausada).
    await E5.marcar('reading', await E5.serie(cat5, 'Spider-Man'), [[1, 1], [1, 2]], { season: 1, episode: 3, status: 'Pausado' });
    const enPausa = await colaReal(E5, cat5);
    await pausar();
    const tras5 = await E5.serie(cat5, 'Spider-Man');
    const t5 = await colaReal(E5, cat5);
    tabla('T5 real: reanudar de la pausa → bloque completo en la vuelta en curso, en su posición', [
        { caso: 'en pausa no está en la cola', esperado: 'Batman 5–6, Flash 4, Batman 7–10', obtenido: enPausa },
        { caso: 'reanudada (r0 = 1, 2 leídos → offset 1)', esperado: { status: 'Mirando', offset: 1, sort_order: 2, cola: 'Batman 5–6, Spider-Man 3–5, Flash 4, Batman 7–9, Spider-Man 6–8, Batman 10, Spider-Man 9–10' },
            obtenido: { status: tras5.status, offset: tras5.interleave_offset, sort_order: tras5.sort_order, cola: t5 } },
    ]);

    // T6 / T7 reales: «Continuar», «Volver a leer» y la grilla que reabre hacia adelante.
    const E6 = await entorno();
    const cat6 = await E6.categoria('reading', { k: 3 });
    for (const [n, c] of [['Batman', 10], ['X', 8], ['Y', 10], ['Z', 8]]) await guardarObra(E6, cat6, { name: n, n: c });
    await E6.marcar('reading', await E6.serie(cat6, 'Batman'), [[1, 1], [1, 2], [1, 3], [1, 4]], { season: 1, episode: 5, status: 'Mirando' });
    await E6.marcar('reading', await E6.serie(cat6, 'X'), [1, 2, 3, 4, 5].map((e) => [1, e]), { season: 1, episode: 5, status: 'En espera' });
    await E6.marcar('reading', await E6.serie(cat6, 'Y'), [1, 2, 3, 4, 5].map((e) => [1, e]), { season: 1, episode: 5, status: 'En espera' });
    await E6.marcar('reading', await E6.serie(cat6, 'Z'), [1, 2, 3, 4, 5, 6, 7, 8].map((e) => [1, e]), { season: 1, episode: 8, status: 'Terminado' });
    const pantalla = (originalList, eleccion) => {
        const H = hojas(eleccion);
        const est = { rewatch: null };
        const resumeBusy = { current: false };
        const comunes = { originalList, db: E6.db, ...H, setCurrentStatusTab: noop, fetchSeries: noop, setRewatchSeries: (s) => { est.rewatch = s; }, category: cat6, currentCategory: cat6 };
        const continueSeries = instanciar(extraer(PANT.reading, 'continueSeries'), { ...comunes, handleEdit: noop });
        const handleResume = instanciar(extraer(PANT.reading, 'handleResume'), { ...comunes, resumeBusy, continueSeries });
        const confirmRewatch = (inicio) => instanciar(extraer(PANT.reading, 'confirmRewatch'), { ...comunes, resumeBusy, rewatchSeries: est.rewatch })(inicio);
        return { handleResume, confirmRewatch };
    };
    let l6 = await E6.lista(cat6);
    await quiet(() => pantalla(l6, ['Continuar']).handleResume(l6.find((x) => x.name === 'X')));
    await pausa(3);
    const x6 = await E6.serie(cat6, 'X');
    l6 = await E6.lista(cat6);
    const P7 = pantalla(l6, ['Volver a leer']);
    await quiet(() => P7.handleResume(l6.find((x) => x.name === 'Z')));
    await quiet(() => P7.confirmRewatch({ season: 1, episode: 2 }));
    await pausa(3);
    const z7 = await E6.serie(cat6, 'Z');
    // La grilla reabre Y (En espera, 5 de 10) tocando el 7: marca 6–7 y la coloca después de las marcas.
    l6 = await E6.lista(cat6);
    const yA = l6.find((x) => x.name === 'Y');
    const tocar = instanciar(extraer(PANT.reading, 'updateToChapter'), { activeSeries: yA, originalList: l6, category: cat6, currentCategory: cat6, db: E6.db, ...hojas(['Marcar']), fetchSeries: noop, setActiveSeries: noop });
    await quiet(() => tocar(yA.id, 1, 7));
    await pausa(3);
    const y6 = await E6.serie(cat6, 'Y');
    const t67 = await colaReal(E6, cat6);
    tabla('T6 / T7 reales: Continuar, Volver a leer (desde el 2) y la grilla P2, con bloques completos al final de la vuelta en curso', [
        { caso: 'X: Continuar (5 de 8, r0 = 1)', esperado: { status: 'Mirando', puntero: 6, offset: -2 }, obtenido: { status: x6.status, puntero: x6.current_episode, offset: x6.interleave_offset } },
        { caso: 'Z: Volver a leer (8 leídos)', esperado: { status: 'Nueva', puntero: 2, offset: -5 }, obtenido: { status: z7.status, puntero: z7.current_episode, offset: z7.interleave_offset } },
        { caso: 'Y: grilla hasta el 7 (7 leídos)', esperado: { status: 'Mirando', puntero: 8, offset: -4, vistos: 7 }, obtenido: { status: y6.status, puntero: y6.current_episode, offset: y6.interleave_offset, vistos: y6.watched_count } },
        { caso: 'la cola (orden de entrada: X, Z, Y)', esperado: 'Batman 5–6, X 6–8, Z 2–4, Y 8–10, Batman 7–9, Z 5–7, Batman 10, Z 8', obtenido: t67 },
    ]);

    // T8 real: «Reiniciar» (handleRestart) en una obra normal y en una completa.
    const E8 = await entorno();
    const cat8 = await E8.categoria('reading', { k: 3 });
    await guardarObra(E8, cat8, { name: 'Batman', n: 10 });
    await guardarObra(E8, cat8, { name: 'Saga', n: 6, readWhole: true });
    await guardarObra(E8, cat8, { name: 'Spider-Man', n: 10 });
    await E8.marcar('reading', await E8.serie(cat8, 'Batman'), [1, 2, 3, 4].map((e) => [1, e]), { season: 1, episode: 5, status: 'Mirando' });
    await E8.marcar('reading', await E8.serie(cat8, 'Saga'), [[1, 1], [1, 2]], { season: 1, episode: 3, status: 'Mirando' });
    await E8.marcar('reading', await E8.serie(cat8, 'Spider-Man'), [1, 2, 3].map((e) => [1, e]), { season: 1, episode: 4, status: 'Mirando' });
    const antes8 = await colaReal(E8, cat8);
    const reiniciar = async (nombre) => {
        const s = await E8.serie(cat8, nombre);
        const fn = instanciar(extraer(PANT.reading, 'handleRestart'), { activeSeries: s, db: E8.db, ...hojas(['Reiniciar']), fetchSeries: noop, setProgressModalVisible: noop });
        await quiet(() => fn());
        await pausa(3);
    };
    const off8 = async () => (await E8.lista(cat8)).map((s) => [s.name, s.interleave_offset, s.sort_order]);
    const offAntes = await off8();
    await reiniciar('Batman');
    const tras8a = await colaReal(E8, cat8);
    await reiniciar('Saga');
    const tras8b = await colaReal(E8, cat8);
    // Saga entró completa en la vuelta 0 (offset 0) y leer 2 no la mueve (P = offset): lo que le queda
    // sigue en la vuelta 0, antes de la vuelta 1 de Batman y Spider-Man.
    tabla('T8 real: «Reiniciar» conserva la vuelta y la posición (interleave_offset y sort_order sin cambios)', [
        { caso: 'antes', esperado: 'Saga 3–6, Batman 5–6, Spider-Man 4–6, Batman 7–9, Spider-Man 7–9, Batman 10, Spider-Man 10', obtenido: antes8 },
        { caso: 'Batman reiniciada', esperado: 'Saga 3–6, Batman 1–2, Spider-Man 4–6, Batman 3–5, Spider-Man 7–9, Batman 6–8, Spider-Man 10, Batman 9–10', obtenido: tras8a },
        { caso: 'y Saga (completa) reiniciada', esperado: 'Saga 1–6, Batman 1–2, Spider-Man 4–6, Batman 3–5, Spider-Man 7–9, Batman 6–8, Spider-Man 10, Batman 9–10', obtenido: tras8b },
        { caso: 'offsets y sort_order iguales', esperado: offAntes, obtenido: await off8() },
    ]);

    // T13 real: «Deshacer» de la 7.6c restaura el estado exacto y la cola de antes.
    const R = { H: hojas(), est: { items: [], raw: [] }, refs: { marcando: { current: false }, deshaciendo: { current: false }, avisoRef: { current: null } } };
    const recargar = async () => { const r = await registro(E8, cat8); R.est.items = r.items; R.est.raw = r.raw; };
    await recargar();
    const fns = () => {
        const onMarkWatched = instanciar(extraer(REG.reading, 'onMarkWatched'), { items: R.est.items, rawSeries: R.est.raw, db: E8.db, loadData: recargar, ...R.H });
        const deshacerMarca = instanciar(extraer(REG.reading, 'deshacerMarca'), { deshaciendo: R.refs.deshaciendo, db: E8.db, informar: R.H.informar, loadData: recargar });
        const marcarConGuarda = instanciar(extraer(REG.reading, 'marcarConGuarda'), { marcando: R.refs.marcando, onMarkWatched, avisoRef: R.refs.avisoRef, avisar: R.H.avisar, deshacerMarca });
        return { marcarConGuarda };
    };
    const fila = (nombre) => R.est.items.find((i) => i.seriesName === nombre);
    const estado = async () => (await E8.lista(cat8)).map((s) => [s.name, s.current_episode, s.status, s.interleave_offset, s.watched_count]);
    const casos13 = [];
    for (const nombre of ['Batman', 'Saga']) {
        await recargar();
        const colaAntes = resumen(R.est.items), estAntes = await estado();
        await quiet(() => fns().marcarConGuarda(fila(nombre)));
        const colaMarcada = resumen(R.est.items);
        const aviso = R.H.avisos[R.H.avisos.length - 1];
        await quiet(() => aviso.accion.onPress());
        await pausa(3);
        casos13.push({ caso: `${nombre}: marcar y deshacer`, esperado: { cambio: true, cola: colaAntes, estado: estAntes }, obtenido: { cambio: colaMarcada !== colaAntes, cola: resumen(R.est.items), estado: await estado() } });
    }
    tabla('T13 real: «Deshacer» restaura el estado exacto y la cola vuelve a la de antes de la marca (también en una completa)', casos13);
}

// =============================================================================================
seccion('4. Formulario de categoría real (openModal / handleSave) e historial de ritmo con K');
{
    // openModal real: el campo K empieza en «1» al crear y al abrir una categoría con NULL.
    const abrir = (item) => {
        const capt = {};
        const setters = ['setIsEditing', 'setStartDateLocked', 'setEditingId', 'setName', 'setType', 'setStartDate', 'setSelectedDays', 'setFrequency', 'setSeriesCount', 'setDescription', 'setBlockSize', 'setModalVisible'];
        const deps = Object.fromEntries(setters.map((n) => [n, (v) => { capt[n] = v; }]));
        instanciar(extraer(CATEGORIAS, 'openModal'), { ...deps, console })(item);
        return capt.setBlockSize;
    };
    tabla('openModal real: el campo «Capítulos seguidos de cada obra»', [
        { caso: 'nueva / editar con NULL / con 3 / con 120 (inválido)', esperado: ['1', '1', '3', '1'], obtenido: [abrir(null), abrir({ id: 'a', name: 'A', type: 'reading', block_size: null, totalWatched: 0 }), abrir({ id: 'a', name: 'A', type: 'reading', block_size: 3, totalWatched: 0 }), abrir({ id: 'a', name: 'A', type: 'reading', block_size: 120, totalWatched: 0 })] },
        { caso: 'textoDeBloque (solo dígitos, máximo 2)', esperado: ['', '3', '12', '10', '7'], obtenido: ['abc', '3', '12', '100', '-7'].map(motorCategoria.textoDeBloque) },
        { caso: 'validateBlockSize / blockBadge', esperado: [{ error: 'bloque' }, { error: 'bloque' }, { blockSize: 1 }, { blockSize: 99 }, { error: 'bloque' }, 'Bloque: 1 cap.', 'Bloque: 4 cap.'], obtenido: [...['', '0', '1', '99', '100'].map(motorCategoria.validateBlockSize), motorCategoria.blockBadge(null), motorCategoria.blockBadge(4)] },
    ]);
    const E = await entorno();
    const guardar = async ({ name = 'C', type = 'reading', frequency = '3', selectedDays = TODOS, seriesCount = '3', blockSize = '1', startDate = dia(-5), editar = null }) => {
        const H = hojas();
        let id = editar;
        const db = Object.create(E.db);
        db.addEntertainmentCategory = async (u, data) => { const res = await E.db.addEntertainmentCategory(u, data); id = res.id; return res; };
        const fn = instanciar(extraer(CATEGORIAS, 'handleSave'), { name, type, startDate, selectedDays, frequency, seriesCount, blockSize, description: '', isEditing: !!editar, editingId: editar, db, user: { id: UID }, ...H, setModalVisible: noop, fetchCategories: noop });
        await quiet(() => fn());
        await pausa(3);
        const error = H.registro.find((x) => x.titulo === 'Error');
        return { id, error: error ? error.mensaje : null };
    };
    const rel = (d) => (d === null ? null : d === dia(0) ? 'hoy' : d === dia(1) ? 'mañana' : d === dia(-5) ? 'hoy-5' : d);
    const periodos = async (id) => (await E.todas('SELECT start_date s, end_date e, frequency f, block_size k FROM entertainment_quotas_history WHERE category_id = ? AND deleted_at IS NULL ORDER BY start_date, rowid', [id])).map((p) => [rel(p.s), rel(p.e), p.f, p.k]);
    const cats = async () => (await E.uno('SELECT COUNT(*) n FROM entertainment_categories')).n;
    const BLOQUE = 'Los capítulos seguidos deben ser un número entero de 1 a 99.';
    const errores = [];
    for (const [caso, datos, texto] of [
        ['K vacía', { blockSize: '' }, BLOQUE],
        ['K 0', { blockSize: '0' }, BLOQUE],
        ['K 100', { blockSize: '100' }, BLOQUE],
        ['sin días y K vacía → días primero', { selectedDays: NINGUNO, blockSize: '' }, 'Elige al menos un día de lectura.'],
        ['sin ritmo y K vacía → ritmo primero', { frequency: '', blockSize: '' }, 'El ritmo es obligatorio: un número entero de 1 o más.'],
        ['sin límite y K vacía → límite primero', { seriesCount: '', blockSize: '' }, 'El límite de obras a la vez es obligatorio (mínimo 1).'],
        ['video con K vacía → no se valida', { type: 'video', frequency: '', blockSize: '' }, null],
    ]) {
        const antes = { c: await cats(), o: await E.marcaOutbox() };
        const r = await guardar({ name: `Err ${errores.length}`, ...datos });
        const nada = (await cats()) === antes.c && (await E.marcaOutbox()) === antes.o;
        errores.push({ caso, esperado: { error: texto, nada: texto !== null }, obtenido: { error: r.error, nada } });
    }
    tabla('handleSave real: el error de K, en orden nombre → límite → ritmo → días → bloque, sin escribir nada', errores);
    const rl = await guardar({ name: 'L3', blockSize: '3' });
    const rv = await guardar({ name: 'V', type: 'video', frequency: '', blockSize: '7' });
    const kCat = async (id) => (await E.uno('SELECT block_size k FROM entertainment_categories WHERE id = ?', [id])).k;
    tabla('alta real: la K se guarda en la categoría y en su primer período (en video, NULL en los dos)', [
        { caso: 'lectura con K 3', esperado: { error: null, categoria: 3, periodos: [['hoy-5', null, 3, 3]] }, obtenido: { error: rl.error, categoria: await kCat(rl.id), periodos: await periodos(rl.id) } },
        { caso: 'video', esperado: { error: null, categoria: null, periodos: [['hoy-5', null, null, null]] }, obtenido: { error: rv.error, categoria: await kCat(rv.id), periodos: await periodos(rv.id) } },
    ]);
    // Categoría de antes (K NULL en la categoría y en el período): guardar con «1» no abre período (R11).
    const vieja = await E.categoria('reading', { k: 3 });
    await E.dev.svc.db.runAsync('UPDATE entertainment_categories SET block_size = NULL WHERE id = ?', [vieja.id]);
    await E.dev.svc.db.runAsync('UPDATE entertainment_quotas_history SET block_size = NULL WHERE category_id = ?', [vieja.id]);
    let m = await E.marcaOutbox();
    const r11 = await guardar({ name: vieja.name, blockSize: '1', editar: vieja.id });
    const ob11 = (await E.outboxDesde(m)).filter((x) => x.t === 'entertainment_quotas_history').length;
    const per11 = await periodos(vieja.id);
    const k11 = await kCat(vieja.id);
    // K de 1 a 3 hoy: el período vigente (K NULL) cierra hoy congelado con la K de antes (1) y el nuevo rige desde mañana.
    const r3 = await guardar({ name: vieja.name, blockSize: '3', editar: vieja.id });
    const per3 = await periodos(vieja.id);
    const k3 = await kCat(vieja.id);
    const cat3 = await E.categoriaPorId(vieja.id);
    const k3Hoy = utils.getBlockSizeForDate(fechaDe(0), cat3), k3Manana = utils.getBlockSizeForDate(fechaDe(1), cat3);
    // R10: otra edición hoy, de vuelta a 1 → se borra el período de mañana y se reabre el anterior.
    const r10 = await guardar({ name: vieja.name, blockSize: '1', editar: vieja.id });
    const per10 = await periodos(vieja.id);
    // Congelar NULL con la K de la categoría al cambiar otra cosa (la frecuencia).
    const c4 = await E.categoria('reading', { k: 4 });
    await E.dev.svc.db.runAsync('UPDATE entertainment_quotas_history SET block_size = NULL WHERE category_id = ?', [c4.id]);
    const rf = await guardar({ name: c4.name, frequency: '2', blockSize: '4', editar: c4.id });
    const perF = await periodos(c4.id);
    const nunca = (await E.todas('SELECT start_date s, end_date e FROM entertainment_quotas_history WHERE deleted_at IS NULL')).every((p) => !p.e || p.e >= p.s);
    tabla('historial de ritmo con K (desde mañana, R10, R11 y congelar NULL; nunca fin < inicio)', [
        { caso: 'R11: K NULL guardada como «1» → sin período ni outbox del historial; la categoría queda en 1', esperado: { error: null, periodos: [['hoy-5', null, 3, null]], outbox: 0, categoria: 1 }, obtenido: { error: r11.error, periodos: per11, outbox: ob11, categoria: k11 } },
        { caso: 'K 1 → 3 hoy: hasta hoy con 1 (congelada) y desde mañana con 3', esperado: { error: null, periodos: [['hoy-5', 'hoy', 3, 1], ['mañana', null, 3, 3]], categoria: 3, kHoy: 1, kManana: 3 },
            obtenido: { error: r3.error, periodos: per3, categoria: k3, kHoy: k3Hoy, kManana: k3Manana } },
        { caso: 'R10: otra edición hoy de vuelta a 1 → sin período de mañana, el anterior reabierto', esperado: { error: null, periodos: [['hoy-5', null, 3, 1]] }, obtenido: { error: r10.error, periodos: per10 } },
        { caso: 'cambio de frecuencia con K NULL en el período: se congela con la K de la categoría (4)', esperado: { error: null, periodos: [['hoy-5', 'hoy', 3, 4], ['mañana', null, 2, 4]] }, obtenido: { error: rf.error, periodos: perF } },
        { caso: 'ningún período con fin anterior a su inicio', esperado: true, obtenido: nunca },
    ]);
    // Puro: sameRhythm cuenta K solo en lectura; NULL = 1.
    const r = (k) => ({ quotas: ritmo.normalizeQuotas(TODOS), frequency: 3, blockSize: k });
    tabla('sameRhythm / effectiveBlockSize (puro)', [
        { caso: 'lectura 3 vs 2 / 1 vs NULL / video 3 vs 2', esperado: [false, true, true], obtenido: [ritmo.sameRhythm(r(3), r(2), 'reading'), ritmo.sameRhythm(r(1), r(null), 'reading'), ritmo.sameRhythm(r(3), r(2), 'video')] },
        { caso: 'effectiveBlockSize: propio / NULL con categoría 5 / NULL con categoría NULL / video', esperado: [2, 5, 1, null], obtenido: [ritmo.effectiveBlockSize({ block_size: 2 }, { type: 'reading', block_size: 5 }), ritmo.effectiveBlockSize({ block_size: null }, { type: 'reading', block_size: 5 }), ritmo.effectiveBlockSize({}, { type: 'reading' }), ritmo.effectiveBlockSize({ block_size: 2 }, { type: 'video' })] },
    ]);
}

// =============================================================================================
seccion('5. Obra real (handleEdit / handleSave): «completa», N1 y su escritura');
{
    const E = await entorno();
    const cat = await E.categoria('reading', { k: 3 });
    await guardarObra(E, cat, { name: 'Batman', n: 10 });
    await E.marcar('reading', await E.serie(cat, 'Batman'), [1, 2, 3, 4].map((e) => [1, e]), { season: 1, episode: 5, status: 'Mirando' });
    let m = await E.marcaOutbox();
    const ea = await guardarObra(E, cat, { name: 'Entera', n: 6, readWhole: true });
    const sa = await E.serie(cat, 'Entera');
    const obA = await E.outboxDesde(m);
    const eb = await guardarObra(E, cat, { name: 'Normal', n: 6 });
    const sb = await E.serie(cat, 'Normal');
    tabla('alta real con y sin «completa» (r0 = 1 → offset 3)', [
        { caso: 'completa', esperado: { errores: [], read_whole: 1, offset: 3, outbox: [{ t: 'seasons', n: 1 }, { t: 'series', n: 1 }] }, obtenido: { errores: ea, read_whole: sa.read_whole, offset: sa.interleave_offset, outbox: obA.map((x) => ({ t: x.t, n: x.n })) } },
        { caso: 'normal', esperado: { errores: [], read_whole: 0, offset: 3 }, obtenido: { errores: eb, read_whole: sb.read_whole, offset: sb.interleave_offset } },
    ]);
    // handleEdit real: carga el interruptor.
    const cargar = (s) => { let rw = null; instanciar(extraer(PANT.reading, 'handleEdit'), { clearLinkChoice: noop, setIsEditing: noop, setEditingSeriesId: noop, setName: noop, setDescription: noop, setStatus: noop, setCurrentSeason: noop, setCurrentEpisode: noop, setSeasons: noop, setModalVisible: noop, setReadWhole: (v) => { rw = v; } })(s); return rw; };
    // N1 real: Batman (normal, 4 leídos, offset 0) → completa → normal.
    const b0 = await E.serie(cat, 'Batman');
    m = await E.marcaOutbox();
    const e1 = await guardarObra(E, cat, { name: 'Batman', n: 10, editar: 'Batman', readWhole: true });
    const b1 = await E.serie(cat, 'Batman');
    const ob1 = await E.outboxDesde(m);
    const e2 = await guardarObra(E, cat, { name: 'Batman', n: 10, editar: 'Batman', readWhole: false });
    const b2 = await E.serie(cat, 'Batman');
    // Sin leídos: «Normal» → completa no escribe interleave_offset.
    const e3 = await guardarObra(E, cat, { name: 'Normal', n: 6, editar: 'Normal', readWhole: true });
    const n3 = await E.serie(cat, 'Normal');
    tabla('handleEdit / handleSave reales: N1 con los leídos de la obra guardada', [
        { caso: 'handleEdit carga el interruptor', esperado: [true, false], obtenido: [cargar(sa), cargar(sb)] },
        { caso: 'Batman (4 leídos) → completa: offset 0 → 4, la misma vuelta (1)', esperado: { errores: [], read_whole: 1, offset: 4, vuelta: [1, 1], unaEntrada: true }, obtenido: { errores: e1, read_whole: b1.read_whole, offset: b1.interleave_offset, vuelta: [motorCola.roundOf(b0, 0, B3), motorCola.roundOf(b1, 0, B3)], unaEntrada: ob1.length > 0 && ob1.every((x) => x.n === 1) } },
        { caso: 'y de vuelta a normal: offset 4 → 0', esperado: { errores: [], read_whole: 0, offset: 0, vuelta: 1 }, obtenido: { errores: e2, read_whole: b2.read_whole, offset: b2.interleave_offset, vuelta: motorCola.roundOf(b2, 0, B3) } },
        { caso: 'sin leídos: no cambia interleave_offset', esperado: { errores: [], read_whole: 1, offset: 3 }, obtenido: { errores: e3, read_whole: n3.read_whole, offset: n3.interleave_offset } },
    ]);
    // Estáticas del formulario y la tarjeta.
    const src = leer(PANT.reading);
    const hoja = (s) => { const i = s.indexOf('<HojaConTeclado visible={modalVisible}'); return i < 0 ? '' : s.slice(i, s.indexOf('</HojaConTeclado>', i)); };
    const obraOk = (x) => {
        const f = hoja(x);
        return f.includes('{canReadWhole(seasons, categoryBlockSize(currentCategory || category)) && (') && f.includes('accessibilityRole="switch"') && f.includes('accessibilityState={{ checked: readWhole }}')
            && f.includes('onPress={() => setReadWhole(!readWhole)}') && f.includes('Leer completa (sin alternar)') && /wholeToggle: \{ minHeight: 52/.test(x)
            && x.includes('{Number(item.read_whole) === 1 && (') && x.includes('>Completa</Text>');
    };
    check('el interruptor «Leer completa (sin alternar)» va dentro de la HojaConTeclado del formulario (≥ 52 de alto, sin teclado, visible con canReadWhole contra la K guardada) y el chip «Completa» en la tarjeta; control negativo detectado',
        obraOk(src) && !obraOk(src.replace('categoryBlockSize(currentCategory || category)', '3')));
    const cs = leer(CATEGORIAS);
    const catOk = (x) => {
        const f = hoja(x);
        return f.includes('>Capítulos seguidos de cada obra<') && f.includes('value={blockSize}') && f.includes('maxLength={MAX_DIGITOS_BLOQUE}') && f.includes('onChangeText={(val) => setBlockSize(textoDeBloque(val))}')
            && f.includes('1 = alterna de a un capítulo por obra.') && /\{type === 'reading' && \([\s\S]*value=\{blockSize\}/.test(f) && x.includes('{blockBadge(item.block_size)}');
    };
    check('el campo «Capítulos seguidos de cada obra» (solo dígitos, 2 cifras, solo en lectura) dentro de la HojaConTeclado de la categoría, y el badge «Bloque: K cap.»; control negativo detectado',
        catOk(cs) && !catOk(cs.replace('{blockBadge(item.block_size)}', '')));
}

// =============================================================================================
const vieja = await cargarAppVieja(REF, WORK);
const CFG_VIEJA = { ...vieja.config.DEFAULT_SYNC_CONFIG, enabled: true };

seccion(`6. Migración local 10 sobre una BD v9 de la app 1.4.13 (${REF})`);
{
    check(`app 1.4.13 cargada de ${REF} (${vieja.archivos} archivos de src/)`, vieja.archivos > 50 && vieja.migrations.LATEST_VERSION === 9);
    const O = await vieja.dispositivo(UID, __setDatabasePath);
    O.usar();
    const ok = (res, que) => { if (!res || !res.success) throw new Error(`${que}: ${res && res.error}`); return res; };
    const rc = ok(await quiet(() => O.svc.addEntertainmentCategory(UID, { name: 'Lectura v9', type: 'reading', startDate: '2026-11-01', daysOfWeek: TODOS, frequency: 3, seriesCount: 3, description: null })), 'cat');
    ok(await quiet(() => O.svc.addSeriesWithSeasons({ category_id: rc.id, name: 'Obra v9', description: '', status: 'Nueva', current_season: 1, current_episode: 1, total_seasons: 1 }, [{ season_number: 1, episode_count: 5, has_episode_zero: 1 }], null)), 'obra');
    const uv9 = (await O.svc.db.getFirstAsync('PRAGMA user_version')).user_version;
    await O.svc.db.closeAsync();
    const falla = `${WORK}/mig/falla/app_registro_v3.db`, migra = `${WORK}/mig/migra/app_registro_v3.db`, v9b = `${WORK}/mig/v9b/app_registro_v3.db`;
    for (const p of [falla, migra, v9b]) { mkdirSync(dirname(p), { recursive: true }); copyFileSync(O.path, p); }
    const estado = (p) => {
        const d = new DatabaseSync(p, { readOnly: true });
        try {
            const col = (t, c) => d.prepare(`PRAGMA table_info(${t})`).all().find((x) => x.name === c) || null;
            const f = (c) => (c ? [c.type, c.notnull, c.dflt_value === null ? null : String(c.dflt_value)] : null);
            return { uv: d.prepare('PRAGMA user_version').get().user_version, cat: f(col('entertainment_categories', 'block_size')), per: f(col('entertainment_quotas_history', 'block_size')), serie: f(col('series', 'read_whole')) };
        } finally { d.close(); }
    };
    DEV_FLAGS.DEV_FAIL_MIGRATION = true;
    let abrio = true;
    try { await D.openDevice('mig-falla', falla); } catch { abrio = false; }
    DEV_FLAGS.DEV_FAIL_MIGRATION = false;
    const copias0 = backupCalls.length;
    const dev = await D.openDevice('mig-migra', migra);
    const copias = backupCalls.slice(copias0);
    D.use(dev);
    const resumenM = await dev.svc.db.getFirstAsync("SELECT payload FROM _migration_log WHERE version = 10 AND kind = 'summary'");
    const p10 = resumenM ? JSON.parse(resumenM.payload) : null;
    const valores = {
        cat: (await dev.svc.db.getAllAsync('SELECT block_size k FROM entertainment_categories')).map((r) => r.k),
        per: (await dev.svc.db.getAllAsync('SELECT block_size k FROM entertainment_quotas_history')).map((r) => r.k),
        serie: (await dev.svc.db.getAllAsync('SELECT read_whole w FROM series')).map((r) => r.w),
    };
    const outboxN = (await dev.svc.db.getFirstAsync('SELECT COUNT(*) n FROM outbox')).n;
    const outboxV9 = (() => { const d = new DatabaseSync(v9b, { readOnly: true }); try { return d.prepare('SELECT COUNT(*) n FROM outbox').get().n; } finally { d.close(); } })();
    tabla('migración 10', [{
        caso: 'v9 con datos → v10',
        // 7.7b1 (cambio declarado): al abrir también corre la migración 11 (copia pre-migracion-v11 y
        // LATEST_VERSION 11); lo de la migración 10 no cambia. 7.7b2 (cambio declarado): también la 12
        // (copia pre-migracion-v12 y LATEST_VERSION 12).
        esperado: { uv9: 9, falla: { abre: false, uv: 9, cat: null, per: null, serie: null }, migra: { uv: 13, cat: ['INTEGER', 0, null], per: ['INTEGER', 0, null], serie: ['INTEGER', 1, '0'] }, copia: ['pre-migracion-v10', 'pre-migracion-v11', 'pre-migracion-v12', 'pre-migracion-v13'], conteosIguales: true, valores: { cat: [null], per: [null], serie: [0] }, outboxSinCambios: true, latest: 13 }, // 7.8a: vigente 13
        obtenido: { uv9, falla: { abre: abrio, ...estado(falla) }, migra: estado(migra), copia: copias, conteosIguales: !!p10 && Object.keys(p10.before).every((k) => p10.before[k] === p10.after[k]), valores, outboxSinCambios: outboxN === outboxV9, latest: LATEST_VERSION },
    }]);
    await dev.svc.db.closeAsync();
    const migra2 = `${WORK}/mig/migra2/app_registro_v3.db`;
    mkdirSync(dirname(migra2), { recursive: true });
    copyFileSync(v9b, migra2);
    const dev2 = await D.openDevice('mig-migra2', migra2);
    await dev2.svc.db.closeAsync();
    const cmp = compareSnapshots(snapshotDb(v9b), snapshotDb(migra2));
    check(`comparar-sync: v9 (sin las columnas) y v10 (NULL y 0) idénticas en las ${TABLES.length} tablas, mismo saldo`, cmp.identical && cmp.balanceEqual, TABLES.filter((t) => !cmp.tables[t].same).join(','));
    const backup = await import('../src/services/backup.js');
    const validar = async (path, etiqueta) => {
        __setDatabasePath(path);
        const bk = await quiet(() => backup.createBackup());
        const res = spawnSync(process.execPath, ['scripts/validar-respaldo.mjs', bk.json.path, '--db', bk.physical.path, '--out', `${WORK}/validado-${etiqueta}.sqlite`], { encoding: 'utf8' });
        const meta = JSON.parse(readFileSync(bk.json.path, 'utf8')).meta;
        return { ok: res.status === 0 && /Respaldo válido/.test(res.stdout), uv: meta.userVersion };
    };
    // 7.7b1 (cambio declarado): la copia migrada queda en la versión vigente (11); 7.7b2: 12.
    tabla('validar-respaldo', [{ caso: 'respaldos v9 y v9 migrada a la vigente', esperado: [{ ok: true, uv: 9 }, { ok: true, uv: 13 }], obtenido: [await validar(v9b, 'v9'), await validar(migra2, 'v10')] }]);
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

seccion('7. Supabase: migración 9, privilegios, CHECK, verificar-fase7-7a2, verificar-fase2 y auditar-fase6 (PGlite)');
{
    const S = await servidor({ conNueva: false });
    const todasM = readdirSync('supabase/migrations').filter((x) => x.endsWith('.sql')).sort();
    const sqlMig = readFileSync(`supabase/migrations/${MIGRACION_NUEVA}`, 'utf8').replace(/--.*$/gm, '');
    const TABLAS3 = ['entertainment_categories', 'entertainment_quotas_history', 'series'];
    // 7.7b1 (cambio declarado): ya no es la última; es la 9.ª de 10 (la 10.ª es la del tipo Películas).
    check('la migración nueva es la 9.ª; solo agrega (sin drop, delete, truncate, alter column, rename, filas ni objetos nuevos); begin/commit; revoke + grant S/I/U a authenticated en las 3 tablas',
        todasM[8] === MIGRACION_NUEVA && todasM.length >= 9 && S.files.length === todasM.length - 1
        && !/\b(drop|delete|truncate|alter\s+column|rename)\b/i.test(sqlMig) && !/\binsert\s+into\b/i.test(sqlMig) && !/\bupdate\s+public\./i.test(sqlMig) && !/\bcreate\b/i.test(sqlMig)
        && /\bbegin\b/i.test(sqlMig) && /\bcommit\b/i.test(sqlMig)
        && TABLAS3.every((t) => new RegExp(`revoke all on table public\\.${t} from anon, authenticated, public;`, 'i').test(sqlMig) && new RegExp(`grant select, insert, update on table public\\.${t} to authenticated;`, 'i').test(sqlMig))
        && (sqlMig.match(/\bgrant\b/gi) || []).length === 3);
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
    const uid = '00000000-0000-4000-8000-0000000077a9';
    await S.pg.query('insert into auth.users (id) values ($1)', [uid]);
    await S.pg.query(`insert into public.entertainment_categories (id, user_id, name, type, created_at, updated_at) values ('00000000-0000-4000-8000-00000000d001', $1, 'C', 'reading', now(), now())`, [uid]);
    await S.pg.query(`insert into public.entertainment_quotas_history (id, user_id, category_id, quotas, start_date, created_at, updated_at) values ('00000000-0000-4000-8000-00000000d003', $1, '00000000-0000-4000-8000-00000000d001', '{}'::jsonb, '2026-11-01', now(), now())`, [uid]);
    await S.pg.query(`insert into public.series (id, user_id, category_id, name, status, created_at, updated_at) values ('00000000-0000-4000-8000-00000000d002', $1, '00000000-0000-4000-8000-00000000d001', 'S', 'Nueva', now(), now())`, [uid]);
    const antes = {};
    for (const t of TABLAS3) antes[t] = await privilegios(S.pg, t);
    let errMig = null;
    try { await S.aplicarNueva(); } catch (e) { errMig = e.message; }
    const despues = {};
    for (const t of TABLAS3) despues[t] = await privilegios(S.pg, t);
    const NUEVA = { entertainment_categories: 'block_size', entertainment_quotas_history: 'block_size', series: 'read_whole' };
    const REFCOL = { entertainment_categories: 'frequency', entertainment_quotas_history: 'frequency', series: 'sort_order' };
    const sinCol = (t, cols) => Object.fromEntries(Object.entries(cols).filter(([c]) => c !== NUEVA[t]));
    const existentes = [
        (await S.pg.query('select block_size from public.entertainment_categories')).rows.map((r) => r.block_size),
        (await S.pg.query('select block_size from public.entertainment_quotas_history')).rows.map((r) => r.block_size),
        (await S.pg.query('select read_whole from public.series')).rows.map((r) => r.read_whole),
    ];
    tabla('privilegios de las 3 tablas (anon, authenticated, PUBLIC, service_role), de tabla y de columna', [
        { caso: 'la migración aplica sobre filas existentes (NULL, NULL, 0)', esperado: { err: null, filas: [[null], [null], [0]] }, obtenido: { err: errMig, filas: existentes } },
        ...TABLAS3.map((t) => ({ caso: `${t}: ACL de tabla igual, columnas sin ACL propia, columnas existentes iguales y la nueva igual a ${REFCOL[t]}`,
            esperado: { tabla: antes[t].tabla, sinAcl: true, columnas: antes[t].columnas, nueva: antes[t].columnas[REFCOL[t]] },
            obtenido: { tabla: despues[t].tabla, sinAcl: despues[t].acl.every((r) => r.acl === '') && despues[t].acl.some((r) => r.attname === NUEVA[t]), columnas: sinCol(t, despues[t].columnas), nueva: despues[t].columnas[NUEVA[t]] } })),
    ]);
    const intento = async (sql, p) => { try { await S.pg.query(sql, p); return 'ok'; } catch (e) { return e.code; } };
    let nId = 0;
    const id = () => `00000000-0000-4000-8000-0000000e${String(++nId).padStart(4, '0')}`;
    const insCat = (v) => intento(`insert into public.entertainment_categories (id, user_id, name, type, block_size, created_at, updated_at) values ($1, $2, 'X', 'reading', $3, now(), now())`, [id(), uid, v]);
    const insPer = (v) => intento(`insert into public.entertainment_quotas_history (id, user_id, category_id, quotas, start_date, block_size, created_at, updated_at) values ($1, $2, '00000000-0000-4000-8000-00000000d001', '{}'::jsonb, '2026-11-02', $3, now(), now())`, [id(), uid, v]);
    const insSer = (v) => intento(`insert into public.series (id, user_id, category_id, name, status${v === undefined ? '' : ', read_whole'}, created_at, updated_at) values ($1, $2, '00000000-0000-4000-8000-00000000d001', 'Y', 'Nueva'${v === undefined ? '' : ', $3'}, now(), now())`, v === undefined ? [id(), uid] : [id(), uid, v]);
    tabla('CHECK, NOT NULL y DEFAULT reales', [
        { caso: 'categorías: block_size 1 / 99 / NULL / 0 / 100', esperado: ['ok', 'ok', 'ok', '23514', '23514'], obtenido: [await insCat(1), await insCat(99), await insCat(null), await insCat(0), await insCat(100)] },
        { caso: 'períodos: block_size 1 / 99 / NULL / 0 / 100', esperado: ['ok', 'ok', 'ok', '23514', '23514'], obtenido: [await insPer(1), await insPer(99), await insPer(null), await insPer(0), await insPer(100)] },
        { caso: 'series: read_whole 1 / 0 / 2 / NULL / sin la columna (DEFAULT 0)', esperado: ['ok', 'ok', '23514', '23502', 'ok'], obtenido: [await insSer(1), await insSer(0), await insSer(2), await insSer(null), await insSer(undefined)] },
    ]);
    const sql = readFileSync('supabase/verificar-fase7-7a2.sql', 'utf8');
    const escritura = /\b(insert|update|delete|alter|create|drop|grant|revoke|truncate)\b/i.test(sql.replace(/--.*$/gm, '').replace(/'[^']*'/g, "''"));
    const conMig = (await S.pg.query(sql)).rows;
    const sinMig = (await (await servidor({ conNueva: false })).pg.query(sql)).rows;
    tabla('verificar-fase7-7a2.sql (11 filas)', [
        { caso: 'solo lectura (un SELECT, sin escritura fuera de comentarios y literales)', esperado: false, obtenido: escritura },
        { caso: 'con la migración: 11 filas, todas ok', esperado: { filas: 11, malas: [] }, obtenido: { filas: conMig.length, malas: conMig.filter((r) => !r.ok).map((r) => `${r.orden}:${r.valor}`) } },
        { caso: 'sin la migración: fallan las filas 1–6, sin error', esperado: [1, 2, 3, 4, 5, 6], obtenido: sinMig.filter((r) => !r.ok).map((r) => r.orden) },
    ]);
    const AUD = readFileSync('supabase/auditar-fase6.sql', 'utf8');
    const X = await servidor();
    const u = '00000000-0000-4000-8000-0000000077aa';
    await X.pg.query('insert into auth.users (id) values ($1)', [u]);
    await X.pg.query("insert into auth.identities (user_id, provider) values ($1, 'google')", [u]);
    await X.pg.exec('begin transaction read only');
    let a9;
    try { a9 = (await X.pg.query(AUD)).rows; } finally { await X.pg.exec('rollback'); }
    const kind = (r) => (r.esperado === null ? 'I' : r.chequeo.startsWith('(solo Supabase)') ? 'S' : 'E');
    const estrictos = a9.filter((r) => kind(r) === 'E');
    const v2 = (await (await servidor()).pg.query(readFileSync('supabase/verificar-fase2.sql', 'utf8'))).rows;
    check(`auditar-fase6.sql con la migración: ${estrictos.filter((r) => r.ok === true).length}/${estrictos.length} estrictos ok; verificar-fase2.sql ${v2.filter((r) => r.ok).length}/${v2.length}`,
        estrictos.length === 16 && estrictos.every((r) => r.ok === true) && v2.length === 22 && v2.every((r) => r.ok),
        [...estrictos.filter((r) => r.ok !== true).map((r) => `aud #${r.orden} ${r.valor}`), ...v2.filter((r) => !r.ok).map((r) => `v2 ${r.orden}:${r.valor}`)].join(', '));
}

// =============================================================================================
seccion('8. Sync entre 2 dispositivos');
{
    const S = await servidor();
    const uid = '00000000-0000-4000-8000-0000000077b0';
    await nuevoUsuario(S, uid);
    const A = await entorno(uid);
    const cat = await A.categoria('reading', { k: 3 });
    await guardarObra(A, cat, { name: 'Saga', n: 4, readWhole: true });
    await guardarObra(A, cat, { name: 'Batman', n: 10 });
    A.ok(await A.db.updateEntertainmentCategory(cat.id, { name: cat.name, type: 'reading', startDate: cat.start_date, daysOfWeek: TODOS, frequency: 3, seriesCount: 10, description: null, blockSize: 2 }), 'K → 2');
    A.usar();
    await quiet(() => engine.ensureInitialUpload(CFG));
    const oa = await quiet(() => engine.syncOnce(CFG, S.T));
    const B = await entorno(uid);
    B.usar();
    await quiet(() => engine.ensureInitialUpload(CFG));
    const ob = await quiet(() => engine.syncOnce(CFG, S.T));
    A.usar(); await quiet(() => engine.syncOnce(CFG, S.T));
    const cmp = compareSnapshots(snapshotDb(A.dev.path), snapshotDb(B.dev.path));
    const catB = (await B.db.getEntertainmentCategories(uid)).categories.find((c) => c.name === cat.name);
    const sagaB = await B.serie(catB, 'Saga');
    tabla('A sube, B baja', [{
        caso: 'la K de la categoría, los períodos con su K y la obra completa llegan iguales',
        esperado: { a: 'ok', b: 'ok', kCat: 2, periodos: [3, 2], sagaWhole: 1, kHoyB: 3, kMananaB: 2, identicos: true },
        obtenido: { a: oa.status, b: ob.status, kCat: catB && catB.block_size, periodos: catB && catB.quotas_history.map((p) => p.block_size), sagaWhole: sagaB && sagaB.read_whole, kHoyB: utils.getBlockSizeForDate(fechaDe(0), catB), kMananaB: utils.getBlockSizeForDate(fechaDe(1), catB), identicos: cmp.identical },
    }]);
    A.usar(); const z1 = await quiet(() => engine.syncOnce(CFG, S.T));
    B.usar(); const z2 = await quiet(() => engine.syncOnce(CFG, S.T));
    tabla('segunda sincronización', [{ caso: 'remota y local en 0 (A y B)', esperado: [[0, 0], [0, 0]], obtenido: [[z1.remoteWrites, z1.localWrites], [z2.remoteWrites, z2.localWrites]] }]);
}

// =============================================================================================
seccion(`9. Compatibilidad a (la 1.4.13, ${REF}, contra el servidor CON las columnas) y b (la 1.4.14 contra uno SIN ellas)`);
{
    // a) La 1.4.13 baja la categoría con K y la obra completa, edita los nombres y sube: el servidor conserva block_size y read_whole.
    const S = await servidor();
    const uid = '00000000-0000-4000-8000-0000000077c0';
    await nuevoUsuario(S, uid);
    const N = await entorno(uid);
    const cat = await N.categoria('reading', { k: 3 });
    await guardarObra(N, cat, { name: 'Completa', n: 6, readWhole: true });
    const s = await N.serie(cat, 'Completa');
    N.usar();
    await quiet(() => engine.ensureInitialUpload(CFG));
    await quiet(() => engine.syncOnce(CFG, S.T));
    const O = await vieja.dispositivo(uid, __setDatabasePath);
    O.usar();
    await quiet(() => vieja.engine.ensureInitialUpload(CFG_VIEJA));
    const p1 = await quiet(() => vieja.engine.syncOnce(CFG_VIEJA, S.T));
    const e1 = await quiet(() => O.svc.updateSeriesWithSeasons(s.id, { name: 'Completa 2', description: '', total_seasons: 1 }, [{ season_number: 1, episode_count: 7, has_episode_zero: 0 }]));
    const catO = (await O.svc.getEntertainmentCategories(uid)).categories.find((c) => c.id === cat.id);
    const e2 = await quiet(() => O.svc.updateEntertainmentCategory(cat.id, { name: 'Cat renombrada', type: 'reading', startDate: catO.start_date, daysOfWeek: TODOS, frequency: 3, seriesCount: 10, description: null }));
    const p2 = await quiet(() => vieja.engine.syncOnce(CFG_VIEJA, S.T));
    const ob2 = await O.svc.db.getFirstAsync('SELECT COUNT(*) raw, SUM(blocked_at IS NOT NULL) blocked FROM outbox');
    const srvS = (await S.pg.query('select name, read_whole from public.series where id = $1', [s.id])).rows[0];
    const srvC = (await S.pg.query('select name, block_size from public.entertainment_categories where id = $1', [cat.id])).rows[0];
    N.usar();
    const pn = await quiet(() => engine.syncOnce(CFG, S.T));
    const sN = await N.serie(await N.categoriaPorId(cat.id), 'Completa 2');
    const cN = await N.categoriaPorId(cat.id);
    tabla('compatibilidad a', [{
        caso: 'pull, edición y push de la 1.4.13; block_size y read_whole se conservan en el servidor y en la nueva',
        esperado: { pull: 'ok', ediciones: [true, true], push: 'ok', outbox: { raw: 0, blocked: 0 }, servidor: [{ name: 'Completa 2', read_whole: 1 }, { name: 'Cat renombrada', block_size: 3 }], nueva: 'ok', local: [1, 3] },
        obtenido: { pull: p1.status, ediciones: [!!e1.success, !!e2.success], push: p2.status, outbox: { raw: ob2.raw, blocked: ob2.blocked || 0 }, servidor: [srvS, srvC], nueva: pn.status, local: [sN && sN.read_whole, cN && cN.block_size] },
    }]);

    // b) La 1.4.14 contra un servidor sin la migración: categorías (y lo que depende) bloqueadas; el pull
    // nunca pisa los valores locales; tras el SQL y "Reintentar", converge sin perder nada.
    const Sb = await servidor({ conNueva: false });
    const uidB = '00000000-0000-4000-8000-0000000077c1';
    await nuevoUsuario(Sb, uidB);
    const M = await entorno(uidB);
    const catB = await M.categoria('reading', { k: 3 });
    await guardarObra(M, catB, { name: 'Bloqueada', n: 5, readWhole: true });
    const sb = await M.serie(catB, 'Bloqueada');
    M.usar();
    await quiet(() => engine.ensureInitialUpload(CFG));
    const o1 = await quiet(() => engine.syncOnce(CFG, Sb.T));
    const bloqueadas = await D.all(M.dev, 'SELECT DISTINCT table_name t FROM outbox WHERE blocked_at IS NOT NULL');
    const pendientes = (await D.one(M.dev, 'SELECT COUNT(*) n FROM outbox')).n;
    // Una fila de series que llega sin la columna (servidor viejo) no toca read_whole local.
    const fila = await D.one(M.dev, 'SELECT * FROM series WHERE id = ?', [sb.id]);
    const remoto = { ...toRemote('series', fila), name: 'Bloqueada', server_updated_at: new Date().toISOString() };
    delete remoto.read_whole;
    const res = { received: 0, applied: 0, skippedPending: 0, skippedSame: 0, merged: 0, conflicts: 0 };
    await M.dev.svc.db.runAsync('DELETE FROM outbox WHERE row_id = ?', [fila.id]);
    D.use(M.dev);
    await engine.applyRemoteRows('series', [remoto], uidB, res);
    const tras = await D.one(M.dev, 'SELECT read_whole FROM series WHERE id = ?', [fila.id]);
    await Sb.aplicarNueva();
    M.usar();
    await M.dev.svc.db.runAsync("INSERT INTO outbox (table_name, row_id, op, created_at, attempts) VALUES ('series', ?, 'upsert', ?, 0)", [fila.id, new Date().toISOString()]);
    await quiet(() => engine.unblockAll());
    const o3 = await quiet(() => engine.syncOnce(CFG, Sb.T));
    const ob3 = await D.one(M.dev, 'SELECT COUNT(*) raw, SUM(blocked_at IS NOT NULL) blocked FROM outbox');
    const srvB = {
        cat: (await Sb.pg.query('select block_size from public.entertainment_categories where id = $1', [catB.id])).rows.map((r) => r.block_size),
        per: (await Sb.pg.query('select block_size from public.entertainment_quotas_history where category_id = $1', [catB.id])).rows.map((r) => r.block_size),
        serie: (await Sb.pg.query('select read_whole from public.series where id = $1', [sb.id])).rows.map((r) => r.read_whole),
    };
    tabla('compatibilidad b', [{
        caso: 'servidor sin la migración → bloqueadas → SQL → Reintentar → converge',
        esperado: { ciclo1: true, categoriasBloqueadas: true, pendientes: true, noPisa: { read_whole: 1 }, trasReintentar: 'ok', outbox: { raw: 0, blocked: 0 }, servidor: { cat: [3], per: [3], serie: [1] } },
        obtenido: { ciclo1: ['ok', 'offline'].includes(o1.status), categoriasBloqueadas: bloqueadas.some((b) => b.t === 'entertainment_categories'), pendientes: pendientes > 0, noPisa: tras, trasReintentar: o3.status, outbox: { raw: ob3.raw, blocked: ob3.blocked || 0 }, servidor: srvB },
    }]);
    check('fromRemote: read_whole (flag) 1 / true / NULL / ausente → 1, 1, 0, 0; block_size (int, como frequency) 3 / NULL → 3, NULL',
        igual([{ read_whole: 1 }, { read_whole: true }, { read_whole: null }, {}].map((r) => fromRemote('series', r).read_whole), [1, 1, 0, 0])
        && igual([{ block_size: 3 }, { block_size: null }].map((r) => fromRemote('entertainment_categories', r).block_size), [3, null]));
}

// =============================================================================================
seccion('10. Estáticas con controles negativos');
{
    // Ningún «Parte» / «Tomo» visible en las pantallas y componentes de lectura (textos JSX y literales).
    const ARCH = ['src/screens/ReadingDetailScreen.js', 'src/screens/ReadingRegistryScreen.js', 'src/components/PuntoInicio.js', 'src/components/HojaVolverAVer.js'];
    const recorrer = (nodo, visita) => {
        if (!nodo || typeof nodo.type !== 'string') return;
        visita(nodo);
        for (const k of Object.keys(nodo)) {
            if (k === 'loc' || k === 'start' || k === 'end' || /Comments$/.test(k)) continue;
            const v = nodo[k];
            if (Array.isArray(v)) v.forEach((x) => recorrer(x, visita));
            else if (v && typeof v.type === 'string') recorrer(v, visita);
        }
    };
    const malos = (code) => {
        const out = [];
        recorrer(parseBabel(code, { sourceType: 'module', plugins: ['jsx'] }).program, (n) => {
            const t = n.type === 'StringLiteral' || n.type === 'JSXText' ? n.value : n.type === 'TemplateElement' ? n.value.raw : null;
            if (t !== null && /\b(partes?|tomos?)\b/i.test(t)) out.push(t);
        });
        return out;
    };
    const enc = ARCH.flatMap((a) => malos(leer(a)).map((t) => `${a}: ${t}`));
    check('ningún «Parte» / «Tomo» visible en lectura; control negativo detectado', enc.length === 0 && malos(`${leer(ARCH[0])}\nconst x = <Text>Tomo 1</Text>;`).length === 1, enc.join(' | '));
    // Ningún TextInput fuera de una HojaConTeclado en los formularios de lectura y de categoría.
    const fuera = (code) => {
        let resto = code;
        for (;;) {
            const i = resto.indexOf('<HojaConTeclado');
            if (i < 0) break;
            const j = resto.indexOf('</HojaConTeclado>', i);
            resto = resto.slice(0, i) + resto.slice(j + 17);
        }
        return (resto.match(/<TextInput\b/g) || []).length;
    };
    check('ningún TextInput fuera de su HojaConTeclado (ReadingDetailScreen y SeriesAnimeScreen); control negativo detectado',
        fuera(leer(PANT.reading)) === 0 && fuera(leer(CATEGORIAS)) === 0 && fuera(`${leer(CATEGORIAS)}\n<TextInput />`) === 1);
    // Video idéntico a 351e6ed (las pantallas y componentes de video no cambian; el motor, ver sección 2).
    const VIDEO = [PANT.video, REG.video, 'src/components/PuntoInicio.js', 'src/components/HojaVolverAVer.js', 'src/components/FilaDeslizable.js'];
    // 7.8a (cambio declarado): compara el par de commits de la 7.7a2 (351e6ed..76fbe97) y no el árbol de
    // trabajo, porque la 7.8a cambia a propósito SeriesDetailScreen («Buscar en internet»).
    const sinDif = (archivos) => spawnSync('git', ['diff', '--quiet', REF_VIDEO, '76fbe97', '--', ...archivos], { encoding: 'utf8' }).status === 0;
    check(`video idéntico entre ${REF_VIDEO} y 76fbe97: ${VIDEO.map((a) => a.split('/').pop()).join(', ')} sin cambios; control negativo (ReadingDetailScreen sí cambió) detectado`,
        sinDif(VIDEO) && !sinDif([PANT.reading]));
}

// =============================================================================================
seccion('11. Versión');
{
    const app = JSON.parse(leer('app.json')).expo;
    // 7.7b1 (cambio declarado): «al menos» 1.4.14 / 28.
    const [ma, mi, pa] = app.version.split('.').map(Number);
    check('versión al menos 1.4.14 / versionCode al menos 28', (ma > 1 || (ma === 1 && (mi > 4 || (mi === 4 && pa >= 14)))) && app.android.versionCode >= 28, `${app.version} / ${app.android.versionCode}`);
}

try { rmSync(WORK, { recursive: true, force: true }); } catch { /* conexiones abiertas en Windows */ }
console.log(fallas === 0 ? `\nFASE 7.7a2: ${total} OK.` : `\n${fallas} de ${total} prueba(s) fallaron.`);
process.exit(fallas === 0 ? 0 : 1);
