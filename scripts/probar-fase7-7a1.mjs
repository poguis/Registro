// Fase 7.7a1 — Lectura por capítulos (D2, D3), ritmo en dos modos (D4, O13), más de 2000 capítulos
// (D5), límite único (D6) y la corrección C-f de los días de atraso / adelanto (P10). Sin esquema.
//
// Tablas esperadas ESCRITAS A MANO desde las decisiones D1–D6 y P1–P10 del plan aprobado y sus 8
// ajustes (claude/DISENO-ENTRETENIMIENTO.md), no desde lo que la app hace hoy. Código real: motor
// (src/entertainment/), backlogUtils, la fachada (src/services/db.js) sobre BD node:sqlite SINTÉTICAS
// en un temporal del sistema y las funciones reales de las pantallas (extraídas con
// scripts/lib/extraer-pantalla.mjs). Referencia 2b1703d (la 7.6c) para lo que no debía cambiar
// (video, «1 cada N», carpetas fuera de alcance), cargada con `git show`. Nunca toca un proyecto
// remoto ni datos reales; no imprime filas.
//
//   1. Ritmo, funciones puras: ritmoDeTexto / textoDeRitmo / validateReadingRhythm / rhythmBadge
//      ("", "-", "0", "-0", "007", "abc", "1000"; cambiar de modo conserva N; nunca «-» en el campo).
//   2. handleSave real de la categoría: «1 cada 3» → −3 (categoría y primer período); «1 cada 1» sobre
//      +1 → sin período ni outbox del historial; 2 → 3 por día desde mañana; los errores (orden nombre
//      → límite → ritmo → días) no escriben nada; video idéntico a 2b1703d.
//   3. Estáticas del formulario de categoría: un solo campo de límite («Series / Obras a la vez»), el
//      segmentado y el campo N (solo dígitos, 3, teclado numérico) con su ayuda.
//   4. Obra (handleSave real): una sola fila de seasons, con y sin Capítulo 0, alta y edición; una
//      entrada de outbox por fila; textos de validación.
//   5. O17 con una lista: «mín. N» y el Capítulo 0 bloqueado (textos, nada escrito; lo permitido se
//      guarda); estática del campo.
//   6. Textos de lectura: grilla, Reiniciar, Continuar / Volver a leer y el Registro (también con
//      estructura vieja, ajuste 5).
//   7. D5: más de 2000 capítulos → 'demasiados' en video y lectura (exactamente 2000 sí, también hacia
//      atrás); la pantalla avisa y no escribe nada.
//   8. Defensa de D2: una obra vieja (T0 + 2 secciones) se carga y se guarda con las mismas filas;
//      etiquetas «Sección».
//   9. Etiquetas: episodeLabel / readingChapterPhrase / readingShortRange / isLegacyReadingStructure.
//  10. Estáticas con controles negativos: ningún «Parte» / «Tomo» visible (ajuste 5: los 4 archivos),
//      formularios en HojaConTeclado, PuntoInicio / HojaVolverAVer igual en video, funciones de video
//      idénticas a 2b1703d (salvo D5), nada cambiado fuera de alcance (user_version 9).
//  11. C-f: tablas a mano (3 por día con 6 atrasados → 2 días; 7 adelantados → 3; con pausa; 2 → 3 por
//      día; fracciones) y video / «1 cada N» idénticos a 2b1703d.
//  12. Versión 1.4.13 / 27.
//
// Uso: node scripts/probar-fase7-7a1.mjs
import { extraer, instanciar as instanciarPantalla, leerFuente } from './lib/extraer-pantalla.mjs'; // antes que test-hooks
import { parse as parseBabel } from '@babel/parser'; // también antes que test-hooks (su hook de .json lo rompe)
import './lib/test-hooks.mjs';
import { rmSync, mkdirSync, readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';

process.env.TZ = 'America/Guayaquil';

const { createDevices } = await import('./lib/sync-devices.mjs');
const CONSOLA = { log: console.log, error: console.error };
let silenciados = 0;
const quiet = async (fn) => {
    silenciados++;
    console.log = () => {}; console.error = () => {};
    try { return await fn(); } finally { if (--silenciados === 0) { console.log = CONSOLA.log; console.error = CONSOLA.error; } }
};
const { LATEST_VERSION } = await import('../src/services/migrations.js');
const utils = await import('../src/services/backlogUtils.js');
const motorCola = await import('../src/entertainment/queue.ts');
const motorDetalle = await import('../src/entertainment/seriesDetail.ts');
const motorCategoria = await import('../src/entertainment/category.ts');
const motorVinculo = await import('../src/entertainment/link.ts');
const { DEPS_BUSQUEDA } = await import('./lib/deps-busqueda.mjs'); // 7.8a: dependencias nuevas de handleSave (sin metadatos)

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

const REF = '2b1703d'; // la 7.6c (antes de la 7.7a1)
const PANT = { video: 'src/screens/SeriesDetailScreen.js', reading: 'src/screens/ReadingDetailScreen.js' };
const REG = { video: 'src/screens/ChapterRegistryScreen.js', reading: 'src/screens/ReadingRegistryScreen.js' };
const CATEGORIAS = 'src/screens/SeriesAnimeScreen.js';
const HIST = { video: 'watch_history', reading: 'reading_history' };
const WORK = join(tmpdir(), 'registro-pruebas-fase7-7a1').replace(/\\/g, '/');
try { rmSync(WORK, { recursive: true, force: true }); } catch { /* archivos abiertos de una ejecución anterior */ }
mkdirSync(WORK, { recursive: true });
const D = createDevices(`${WORK}/disp`);
let nBD = 0;
const UID = '00000000-0000-4000-8000-0000000077a1'; // uid SINTÉTICO
const TODOS = { Monday: 1, Tuesday: 1, Wednesday: 1, Thursday: 1, Friday: 1, Saturday: 1, Sunday: 1 };
const NINGUNO = { Monday: 0, Tuesday: 0, Wednesday: 0, Thursday: 0, Friday: 0, Saturday: 0, Sunday: 0 };
const dia = (n) => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + n); return utils.getLocalDateString(d); };
const lbl = (s) => `T${s.current_season}C${s.current_episode}`;
// 7.7a2 (ajuste de arnés declarado): el estado nuevo de los formularios (blockSize, readWhole) y la
// categoría de las colocaciones (null → K = 1, lo de antes).
const instanciar = (ext, deps) => instanciarPantalla(ext, { ...utils, ...motorCola, ...motorDetalle, ...motorCategoria, ...motorVinculo, link: null, newType: null, newStartYear: '', blockSize: '1', setBlockSize: () => {}, readWhole: false, setReadWhole: () => {}, category: null, currentCategory: null, ...DEPS_BUSQUEDA, ...deps });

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
        cerrarAviso: () => {},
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
    const uno = async (sql, args = []) => ({ ...(await dev.svc.db.getFirstAsync(sql, args)) });
    const todas = async (sql, args = []) => (await dev.svc.db.getAllAsync(sql, args)).map((x) => ({ ...x }));
    const categoriaPorId = async (id) => (ok(await db.getEntertainmentCategories(UID), 'cats')).categories.find((c) => c.id === id);
    const categoria = async (type, { limite = 10, frequency = type === 'reading' ? 1 : 0, startDate = '2026-11-01' } = {}) => {
        const res = ok(await db.addEntertainmentCategory(UID, { name: `Cat ${type} ${++nBD}`, type, startDate, daysOfWeek: TODOS, frequency, seriesCount: limite, description: null }), 'cat');
        return categoriaPorId(res.id);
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
    const agregar = async (cat, name, temporadas, inicio = [1, 1]) => {
        ok(await quiet(() => db.addSeriesWithSeasons({
            category_id: cat.id, name, description: '', status: 'Nueva', current_season: inicio[0], current_episode: inicio[1], total_seasons: temporadas.length,
        }, temporadas.map(([n, c, z]) => ({ season_number: n, episode_count: c, has_episode_zero: z ? 1 : 0 })), null)), 'addSeriesWithSeasons');
        await pausa(3);
        return serie(cat, name);
    };
    // Marca leídos en una transacción y fija el puntero / estado.
    let reloj = Date.UTC(2026, 10, 20, 12);
    const marcar = async (type, s, capitulos, final) => {
        ok(await quiet(() => db.markEpisodesWatched(s.id, type, capitulos.map(([sn, en]) => ({ season: sn, episode: en })), final, (reloj += 60000))), 'markEpisodesWatched');
        await pausa(3);
    };
    const marcaOutbox = async () => (await uno('SELECT COALESCE(MAX(id), 0) m FROM outbox')).m;
    const outboxDesde = async (m) => todas('SELECT table_name t, row_id r, COUNT(*) n FROM outbox WHERE id > ? GROUP BY table_name, row_id ORDER BY table_name', [m]);
    const historial = async (type) => (await uno(`SELECT COUNT(*) n FROM ${HIST[type]}`)).n;
    const filas = async (s) => (await todas('SELECT season_number n, episode_count c, has_episode_zero z FROM seasons WHERE series_id = ? AND deleted_at IS NULL ORDER BY season_number', [s.id])).map((x) => [x.n, x.c, x.z]);
    return { dev, db, usar, ok, uno, todas, categoriaPorId, categoria, lista, serie, agregar, marcar, marcaOutbox, outboxDesde, historial, filas };
}

// handleSave real del formulario de la obra (crear o editar).
async function guardarObra(E, cat, { name, seasons, editar = null, status = 'Nueva', cs = 1, ce = 1 }) {
    const H = hojas();
    const originalList = await E.lista(cat);
    const s = editar ? originalList.find((x) => x.name === editar) : null;
    const handleSave = instanciar(extraer(PANT.reading, 'handleSave'), {
        name, description: '', status: s ? s.status : status, seasons, currentSeason: cs, currentEpisode: ce, isEditing: !!s, editingSeriesId: s ? s.id : null,
        originalList, category: cat, currentCategory: cat, db: E.db, ...H, setModalVisible: () => {}, fetchSeries: () => {}, resetForm: () => {},
    });
    await quiet(() => handleSave());
    await pausa(3);
    return H.registro.map((x) => x.mensaje);
}

// handleSave real del formulario de categoría (alta o edición), con la fachada real.
async function guardarCategoria(E, { name = 'C', type = 'reading', frequency = '1', selectedDays = TODOS, seriesCount = '3', startDate = dia(-5), editar = null }) {
    const H = hojas();
    let id = editar;
    const db = Object.create(E.db);
    db.addEntertainmentCategory = async (u, data) => { const res = await E.db.addEntertainmentCategory(u, data); id = res.id; return res; };
    const handleSave = instanciar(extraer(CATEGORIAS, 'handleSave'), {
        name, type, startDate, selectedDays, frequency, seriesCount, description: '', isEditing: !!editar, editingId: editar, db, user: { id: UID }, ...H,
        setModalVisible: () => {}, fetchCategories: () => {},
    });
    await quiet(() => handleSave());
    await pausa(3);
    const error = H.registro.find((x) => x.titulo === 'Error');
    return { id, error: error ? error.mensaje : null };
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

// Las funciones reales del Registro de lectura (onMarkWatched, marcarConGuarda, deshacerMarca).
async function pantallaRegistro(E, cat, eleccion = []) {
    const H = hojas(eleccion);
    const est = { items: [], raw: [] };
    const refs = { marcando: { current: false }, deshaciendo: { current: false }, avisoRef: { current: null } };
    const recargar = async () => { const r = await registro(E, 'reading', cat); est.items = r.items; est.raw = r.raw; };
    await recargar();
    const fns = () => {
        const onMarkWatched = instanciar(extraer(REG.reading, 'onMarkWatched'), { items: est.items, rawSeries: est.raw, db: E.db, loadData: recargar, ...H });
        const deshacerMarca = instanciar(extraer(REG.reading, 'deshacerMarca'), { deshaciendo: refs.deshaciendo, db: E.db, informar: H.informar, loadData: recargar });
        const marcarConGuarda = instanciar(extraer(REG.reading, 'marcarConGuarda'), { marcando: refs.marcando, onMarkWatched, avisoRef: refs.avisoRef, avisar: H.avisar, deshacerMarca });
        return { onMarkWatched, deshacerMarca, marcarConGuarda };
    };
    const item = (nombre, s, e) => est.items.find((i) => i.seriesName === nombre && i.season === s && i.episode === e);
    return { H, est, fns, item, recargar };
}

// Las funciones reales de «Reanudar» de lectura, con su estado.
function pantallaReanudar(E, cat, originalList, eleccion = []) {
    const H = hojas(eleccion);
    const estado = { tab: 'En espera', rewatch: null, editado: null };
    const resumeBusy = { current: false };
    const comunes = { originalList, db: E.db, ...H, setCurrentStatusTab: (t) => { estado.tab = t; }, fetchSeries: () => {}, setRewatchSeries: (s) => { estado.rewatch = s; } };
    const continueSeries = instanciar(extraer(PANT.reading, 'continueSeries'), { ...comunes, handleEdit: (s) => { estado.editado = s.name; } });
    const handleResume = instanciar(extraer(PANT.reading, 'handleResume'), { ...comunes, resumeBusy, category: cat, currentCategory: cat, continueSeries });
    const confirmRewatch = (inicio) => instanciar(extraer(PANT.reading, 'confirmRewatch'), { ...comunes, resumeBusy, rewatchSeries: estado.rewatch })(inicio);
    return { H, estado, handleResume, confirmRewatch };
}

// Toque real en la grilla (updateToChapter) de una pantalla.
async function tocar(E, type, cat, s, sn, en, eleccion = []) {
    const H = hojas(eleccion);
    const originalList = await E.lista(cat);
    const activa = originalList.find((x) => x.id === s.id);
    const updateToChapter = instanciar(extraer(PANT[type], 'updateToChapter'), {
        activeSeries: activa, originalList, category: cat, db: E.db, ...H, fetchSeries: () => {}, setActiveSeries: () => {},
    });
    await quiet(() => updateToChapter(s.id, sn, en));
    await pausa(3);
    return H.registro;
}

// =============================================================================================
seccion('1. Ritmo: funciones puras (D4, ajuste 4)');
{
    const { ritmoDeTexto, textoDeRitmo, validateReadingRhythm, rhythmBadge, textoDeFrecuencia, MAX_DIGITOS_RITMO } = motorCategoria;
    const campo = (texto) => ritmoDeTexto(texto);
    tabla('ritmoDeTexto (estado → modo y campo N; el campo nunca muestra «-»)', [
        { caso: '""', esperado: { modo: 'porDia', n: '' }, obtenido: campo('') },
        { caso: '"-"', esperado: { modo: 'cadaN', n: '' }, obtenido: campo('-') },
        { caso: '"0"', esperado: { modo: 'porDia', n: '0' }, obtenido: campo('0') },
        { caso: '"-0"', esperado: { modo: 'cadaN', n: '0' }, obtenido: campo('-0') },
        { caso: '"007"', esperado: { modo: 'porDia', n: '007' }, obtenido: campo('007') },
        { caso: '"-3"', esperado: { modo: 'cadaN', n: '3' }, obtenido: campo('-3') },
        { caso: '"3" (guardado +3)', esperado: { modo: 'porDia', n: '3' }, obtenido: campo('3') },
        { caso: 'null / undefined', esperado: [{ modo: 'porDia', n: '' }, { modo: 'porDia', n: '' }], obtenido: [campo(null), campo(undefined)] },
    ]);
    // Lo que deja escribir el campo (onChangeText → textoDeRitmo) y el cambio de modo.
    const escribir = (modo, entrada) => { const t = textoDeRitmo(modo, entrada); return { estado: t, campo: ritmoDeTexto(t).n, modo: ritmoDeTexto(t).modo }; };
    tabla('textoDeRitmo (campo N: solo dígitos, máximo 3; cambiar de modo conserva N)', [
        { caso: 'porDia ""', esperado: { estado: '', campo: '', modo: 'porDia' }, obtenido: escribir('porDia', '') },
        { caso: 'cadaN ""', esperado: { estado: '-', campo: '', modo: 'cadaN' }, obtenido: escribir('cadaN', '') },
        { caso: 'porDia "-"', esperado: { estado: '', campo: '', modo: 'porDia' }, obtenido: escribir('porDia', '-') },
        { caso: 'cadaN "-"', esperado: { estado: '-', campo: '', modo: 'cadaN' }, obtenido: escribir('cadaN', '-') },
        { caso: 'porDia "0"', esperado: { estado: '0', campo: '0', modo: 'porDia' }, obtenido: escribir('porDia', '0') },
        { caso: 'cadaN "-0"', esperado: { estado: '-0', campo: '0', modo: 'cadaN' }, obtenido: escribir('cadaN', '-0') },
        { caso: 'porDia "007"', esperado: { estado: '007', campo: '007', modo: 'porDia' }, obtenido: escribir('porDia', '007') },
        { caso: 'porDia "abc"', esperado: { estado: '', campo: '', modo: 'porDia' }, obtenido: escribir('porDia', 'abc') },
        { caso: 'cadaN "1000" (4 cifras → 3)', esperado: { estado: '-100', campo: '100', modo: 'cadaN' }, obtenido: escribir('cadaN', '1000') },
        { caso: 'porDia "1,5"', esperado: { estado: '15', campo: '15', modo: 'porDia' }, obtenido: escribir('porDia', '1,5') },
        { caso: 'cambiar de modo: "3" → cadaN', esperado: { estado: '-3', campo: '3', modo: 'cadaN' }, obtenido: escribir('cadaN', ritmoDeTexto('3').n) },
        { caso: 'cambiar de modo: "-12" → porDia', esperado: { estado: '12', campo: '12', modo: 'porDia' }, obtenido: escribir('porDia', ritmoDeTexto('-12').n) },
        { caso: 'cambiar de modo con N vacío: "-" → porDia', esperado: { estado: '', campo: '', modo: 'porDia' }, obtenido: escribir('porDia', ritmoDeTexto('-').n) },
        { caso: 'MAX_DIGITOS_RITMO', esperado: 3, obtenido: MAX_DIGITOS_RITMO },
    ]);
    const v = (frequency, selectedDays = TODOS) => validateReadingRhythm({ frequency, selectedDays });
    tabla('validateReadingRhythm (N entero ≥ 1; «1 cada 1» → +1; al menos un día)', [
        { caso: '""', esperado: { error: 'ritmo' }, obtenido: v('') },
        { caso: '"-"', esperado: { error: 'ritmo' }, obtenido: v('-') },
        { caso: '"0"', esperado: { error: 'ritmo' }, obtenido: v('0') },
        { caso: '"-0"', esperado: { error: 'ritmo' }, obtenido: v('-0') },
        { caso: '"007" → 7', esperado: { frequency: 7 }, obtenido: v('007') },
        { caso: '"-007" → −7', esperado: { frequency: -7 }, obtenido: v('-007') },
        { caso: '"abc"', esperado: { error: 'ritmo' }, obtenido: v('abc') },
        { caso: '"1000" (4 cifras)', esperado: { error: 'ritmo' }, obtenido: v('1000') },
        { caso: '"3" → 3 por día', esperado: { frequency: 3 }, obtenido: v('3') },
        { caso: '"-3" → 1 cada 3', esperado: { frequency: -3 }, obtenido: v('-3') },
        { caso: '"-1" → «1 cada 1» = +1 (R11)', esperado: { frequency: 1 }, obtenido: v('-1') },
        { caso: '"1" → +1', esperado: { frequency: 1 }, obtenido: v('1') },
        { caso: '"999"', esperado: { frequency: 999 }, obtenido: v('999') },
        { caso: '"3" sin días', esperado: { error: 'dias' }, obtenido: v('3', NINGUNO) },
        { caso: '"" sin días → ritmo primero', esperado: { error: 'ritmo' }, obtenido: v('', NINGUNO) },
        { caso: '"3" con días en arreglo viejo', esperado: [{ frequency: 3 }, { error: 'dias' }], obtenido: [v('3', ['Monday']), v('3', [])] },
    ]);
    tabla('rhythmBadge y textoDeFrecuencia (0 / NULL de categorías viejas → «Sin ritmo», P8)', [
        { caso: '3', esperado: ['3 cap./día', '3'], obtenido: [rhythmBadge(3), textoDeFrecuencia(3)] },
        { caso: '−3', esperado: ['1 cap. cada 3 d', '-3'], obtenido: [rhythmBadge(-3), textoDeFrecuencia(-3)] },
        { caso: '1', esperado: ['1 cap./día', '1'], obtenido: [rhythmBadge(1), textoDeFrecuencia(1)] },
        { caso: '0', esperado: ['Sin ritmo', ''], obtenido: [rhythmBadge(0), textoDeFrecuencia(0)] },
        { caso: 'NULL', esperado: ['Sin ritmo', ''], obtenido: [rhythmBadge(null), textoDeFrecuencia(null)] },
    ]);
}

// =============================================================================================
seccion('2. handleSave real de la categoría (D4, P6, P9)');
{
    const E = await entorno();
    const periodos = async (id) => (await E.todas('SELECT start_date d, end_date h, frequency f FROM entertainment_quotas_history WHERE category_id = ? AND deleted_at IS NULL ORDER BY start_date, rowid', [id]))
        .map((p) => ({ desde: p.d === dia(0) ? 'hoy' : p.d === dia(1) ? 'mañana' : p.d === dia(-5) ? 'hoy-5' : p.d, hasta: p.h === null ? null : p.h === dia(0) ? 'hoy' : p.h, f: p.f }));
    const altas = [];
    for (const [caso, frequency, f] of [['«1 cada 3»', '-3', -3], ['«3 por día»', '3', 3], ['«1 cada 1»', '-1', 1]]) {
        const r = await guardarCategoria(E, { name: `Alta ${frequency}`, frequency });
        const c = await E.categoriaPorId(r.id);
        altas.push({ caso, esperado: { error: null, categoria: f, periodos: [{ desde: 'hoy-5', hasta: null, f }] }, obtenido: { error: r.error, categoria: c && c.frequency, periodos: c ? await periodos(c.id) : null } });
    }
    tabla('alta: el ritmo se guarda con signo en la categoría y en su primer período', altas);

    // «1 cada 1» sobre una categoría con +1: es el mismo ritmo → sin período nuevo ni outbox del historial.
    const c1 = await E.categoria('reading', { frequency: 1, startDate: dia(-5) });
    let m = await E.marcaOutbox();
    const r1 = await guardarCategoria(E, { name: c1.name, frequency: '-1', editar: c1.id, seriesCount: String(c1.series_count) });
    const ob1 = (await E.outboxDesde(m)).filter((x) => x.t === 'entertainment_quotas_history');
    tabla('editar «1 por día» a «1 cada 1 día» (R11): sin período nuevo ni outbox del historial', [
        { caso: '+1 → «1 cada 1»', esperado: { error: null, categoria: 1, periodos: [{ desde: 'hoy-5', hasta: null, f: 1 }], outboxHistorial: 0 }, obtenido: { error: r1.error, categoria: (await E.categoriaPorId(c1.id)).frequency, periodos: await periodos(c1.id), outboxHistorial: ob1.length } },
    ]);

    // De 2 por día a 3 por día: un período desde mañana (7.4b).
    const c2 = await E.categoria('reading', { frequency: 2, startDate: dia(-5) });
    const r2 = await guardarCategoria(E, { name: c2.name, frequency: '3', editar: c2.id, seriesCount: String(c2.series_count) });
    tabla('editar de 2 por día a 3 por día: el período de hoy cierra hoy y el nuevo empieza mañana', [
        { caso: '2 → 3 por día', esperado: { error: null, categoria: 3, periodos: [{ desde: 'hoy-5', hasta: 'hoy', f: 2 }, { desde: 'mañana', hasta: null, f: 3 }] }, obtenido: { error: r2.error, categoria: (await E.categoriaPorId(c2.id)).frequency, periodos: await periodos(c2.id) } },
    ]);

    // Errores: orden nombre → límite → ritmo → días; ninguno escribe nada.
    const RITMO = 'El ritmo es obligatorio: un número entero de 1 o más.';
    const DIAS = 'Elige al menos un día de lectura.';
    const LIM_L = 'El límite de obras a la vez es obligatorio (mínimo 1).';
    const LIM_V = 'El límite de series activas es obligatorio (mínimo 1).';
    const NOMBRE = 'Por favor ingresa un nombre para la categoría.';
    const errores = [];
    const cats = async () => (await E.uno('SELECT COUNT(*) n FROM entertainment_categories')).n;
    for (const [caso, datos, texto] of [
        ['sin nombre, sin límite, sin ritmo ni días', { name: '', seriesCount: '', frequency: '', selectedDays: NINGUNO }, NOMBRE],
        ['sin límite, sin ritmo ni días', { seriesCount: '', frequency: '', selectedDays: NINGUNO }, LIM_L],
        ['límite 0', { seriesCount: '0', frequency: '3' }, LIM_L],
        ['ritmo ""', { frequency: '' }, RITMO],
        ['ritmo "-" (1 cada N, N vacío)', { frequency: '-' }, RITMO],
        ['ritmo "0"', { frequency: '0' }, RITMO],
        ['ritmo "-0"', { frequency: '-0' }, RITMO],
        ['ritmo "" y sin días → ritmo primero', { frequency: '', selectedDays: NINGUNO }, RITMO],
        ['ritmo 3 sin días', { frequency: '3', selectedDays: NINGUNO }, DIAS],
        ['video sin límite', { type: 'video', seriesCount: '', frequency: '' }, LIM_V],
    ]) {
        const antes = { cats: await cats(), outbox: await E.marcaOutbox() };
        const r = await guardarCategoria(E, { name: 'Error', ...datos });
        errores.push({ caso, esperado: { error: texto, nada: true }, obtenido: { error: r.error, nada: (await cats()) === antes.cats && (await E.marcaOutbox()) === antes.outbox } });
    }
    tabla('errores: su texto, en orden nombre → límite → ritmo → días, y nada escrito', errores);

    // Video: el handleSave nuevo hace exactamente lo mismo que el de 2b1703d (llamadas y hojas).
    const fake = () => {
        const llamadas = [];
        return { llamadas, db: { addEntertainmentCategory: async (u, d) => { llamadas.push(['add', u, d]); return { success: true, id: 'x' }; }, updateEntertainmentCategory: async (id, d) => { llamadas.push(['update', id, d]); return { success: true }; } } };
    };
    const correr = async (ext, datos) => {
        const F = fake();
        const H = hojas();
        const hs = instanciar(ext, { type: 'video', startDate: '2026-11-01', selectedDays: { ...TODOS, Monday: 2 }, description: 'd', isEditing: false, editingId: null, user: { id: UID }, setModalVisible: () => {}, fetchCategories: () => {}, ...H, db: F.db, ...datos });
        await quiet(() => hs());
        return { llamadas: F.llamadas, hojas: H.registro };
    };
    const nuevo = extraer(CATEGORIAS, 'handleSave');
    const viejo = extraer(CATEGORIAS, 'handleSave', { commit: REF });
    let difs = [], n = 0;
    for (const name of ['V', '']) for (const seriesCount of ['', '0', '1', '3', 'abc', '2.5']) for (const frequency of ['', '0', '2', '-3', 'x']) for (const isEditing of [false, true]) {
        const datos = { name, seriesCount, frequency, isEditing, editingId: isEditing ? 'e1' : null };
        const a = await correr(viejo, datos), b = await correr(nuevo, datos);
        n++;
        if (!igual(a, b)) difs.push(JSON.stringify(datos));
    }
    check(`video: el handleSave de la categoría hace lo mismo que el de ${REF} (llamadas a la fachada y hojas) en ${n} combinaciones`, difs.length === 0 && n === 120, difs.slice(0, 3).join(' | '));
}

// =============================================================================================
seccion('3. Estáticas del formulario de categoría (D4, D6)');
{
    const src = leer(CATEGORIAS);
    const ref = leerFuente(CATEGORIAS, REF);
    const hoja = (s) => { const i = s.indexOf('<HojaConTeclado visible={modalVisible}'); return i < 0 ? '' : s.slice(i, s.indexOf('</HojaConTeclado>', i)); };
    const limiteOk = (s) => {
        const f = hoja(s);
        return (f.match(/value=\{seriesCount\}/g) || []).length === 1
            && f.includes("{type === 'video' ? 'Series a la vez' : 'Obras a la vez'}")
            && !/Límite \(Viendo\)|Límite Simultáneo/.test(s);
    };
    check('un solo campo de límite, «Series a la vez» / «Obras a la vez», sin «Límite (Viendo)» ni «Límite Simultáneo»; control negativo (la de 2b1703d) detectado',
        limiteOk(src) && !limiteOk(ref));
    const ritmoOk = (s) => {
        const f = hoja(s);
        return f.includes('value={ritmoDeTexto(frequency).n}') && f.includes('keyboardType="number-pad"') && f.includes('maxLength={MAX_DIGITOS_RITMO}')
            && f.includes("onChangeText={(val) => setFrequency(textoDeRitmo(ritmoDeTexto(frequency).modo, val))}")
            && f.includes("setFrequency(textoDeRitmo('porDia', ritmoDeTexto(frequency).n))") && f.includes("setFrequency(textoDeRitmo('cadaN', ritmoDeTexto(frequency).n))")
            && f.includes('>N por día<') && f.includes('>1 cada N días<') && f.includes('Cuenta solo los días marcados.')
            && !/value=\{frequency\}|onChangeText=\{setFrequency\}|Usa negativo|numbers-and-punctuation/.test(s)
            && /ritmoButton: \{\s*minHeight: 52/.test(s);
    };
    check('el ritmo de lectura: segmentado «N por día» / «1 cada N días» (≥ 52 de alto), campo N con solo dígitos (number-pad, 3 cifras, nunca el «-»), la ayuda, dentro de la hoja del formulario; control negativo (la de 2b1703d) detectado',
        ritmoOk(src) && !ritmoOk(ref) && src.includes('{rhythmBadge(item.frequency)}'));
}

// =============================================================================================
seccion('4. Obra: una sola lista de capítulos (D2), handleSave real');
{
    const E = await entorno();
    const cat = await E.categoria('reading');
    const filasDe = (s) => s.seasons.map((x) => [x.season_number, x.episode_count, x.has_episode_zero]);
    const outboxDeLaObra = async (m) => (await E.outboxDesde(m)).map((x) => ({ t: x.t, n: x.n }));
    let m = await E.marcaOutbox();
    const a1 = await guardarObra(E, cat, { name: 'Sin cero', seasons: [{ number: 1, episodes: '12', zero: false }] });
    const s1 = await E.serie(cat, 'Sin cero');
    const ob1 = await outboxDeLaObra(m);
    m = await E.marcaOutbox();
    const a2 = await guardarObra(E, cat, { name: 'Con cero', seasons: [{ number: 1, episodes: '8', zero: true }], cs: 1, ce: 0 });
    const s2 = await E.serie(cat, 'Con cero');
    const ob2 = await outboxDeLaObra(m);
    tabla('alta con y sin Capítulo 0: una fila de seasons (número 1), una entrada de outbox por fila', [
        { caso: '12 capítulos, sin Capítulo 0', esperado: { alertas: [], filas: [[1, 12, 0]], total_seasons: 1, inicio: 'T1C1', outbox: [{ t: 'seasons', n: 1 }, { t: 'series', n: 1 }] }, obtenido: { alertas: a1, filas: filasDe(s1), total_seasons: s1.total_seasons, inicio: lbl(s1), outbox: ob1 } },
        { caso: '8 capítulos, con Capítulo 0 y empezando en él', esperado: { alertas: [], filas: [[1, 8, 1]], total_seasons: 1, inicio: 'T1C0', outbox: [{ t: 'seasons', n: 1 }, { t: 'series', n: 1 }] }, obtenido: { alertas: a2, filas: filasDe(s2), total_seasons: s2.total_seasons, inicio: lbl(s2), outbox: ob2 } },
    ]);
    m = await E.marcaOutbox();
    const a3 = await guardarObra(E, cat, { name: 'Sin cero', editar: 'Sin cero', seasons: [{ number: 1, episodes: '15', zero: true }] });
    const s3 = await E.serie(cat, 'Sin cero');
    const ob3 = await E.outboxDesde(m);
    const a4 = await guardarObra(E, cat, { name: 'Con cero', editar: 'Con cero', seasons: [{ number: 1, episodes: '8', zero: false }], cs: 1, ce: 1 });
    const s4 = await E.serie(cat, 'Con cero');
    tabla('edición sin leídos: sigue una sola fila (sin filas nuevas ni borradas); cada fila cambiada, una entrada de outbox', [
        { caso: '12 → 15 y con Capítulo 0', esperado: { alertas: [], filas: [[1, 15, 1]], filasTotales: 1, unaPorFila: true }, obtenido: { alertas: a3, filas: filasDe(s3), filasTotales: (await E.uno('SELECT COUNT(*) n FROM seasons WHERE series_id = ?', [s3.id])).n, unaPorFila: ob3.length > 0 && ob3.every((x) => x.n === 1) } },
        { caso: 'sin el Capítulo 0 (el inicio pasa a C1)', esperado: { alertas: [], filas: [[1, 8, 0]], inicio: 'T1C1' }, obtenido: { alertas: a4, filas: filasDe(s4), inicio: lbl(s4) } },
    ]);
    const val = [];
    for (const [caso, datos, texto] of [
        ['0 capítulos', { name: 'V0', seasons: [{ number: 1, episodes: '0', zero: false }] }, 'La obra debe tener al menos 1 capítulo.'],
        ['vacío', { name: 'V1', seasons: [{ number: 1, episodes: '', zero: false }] }, 'La obra debe tener al menos 1 capítulo.'],
        ['sin nombre', { name: '', seasons: [{ number: 1, episodes: '5', zero: false }] }, 'El nombre es obligatorio'],
        ['inicio en el Capítulo 0 sin la marca', { name: 'V2', seasons: [{ number: 1, episodes: '5', zero: false }], cs: 1, ce: 0 }, 'El punto de inicio (Capítulo 0) no existe en la obra. Elige otro en «Empieza en».'],
        ['inicio después del último', { name: 'V3', seasons: [{ number: 1, episodes: '5', zero: false }], cs: 1, ce: 6 }, 'El punto de inicio (Capítulo 6) no existe en la obra. Elige otro en «Empieza en».'],
    ]) {
        const antes = await E.marcaOutbox();
        const al = await guardarObra(E, cat, datos);
        val.push({ caso, esperado: { alertas: [texto], nada: true }, obtenido: { alertas: al, nada: (await E.marcaOutbox()) === antes } });
    }
    tabla('validación de la obra: textos de capítulos y nada escrito', val);
}

// =============================================================================================
seccion('5. O17 con una sola lista (mín. N y el Capítulo 0 bloqueado)');
{
    const E = await entorno();
    const cat = await E.categoria('reading');
    const s0 = await E.agregar(cat, 'O17', [[1, 10]]);
    await E.marcar('reading', s0, [[1, 1], [1, 2], [1, 3], [1, 4]], { season: 1, episode: 5, status: 'Mirando' });
    const foto = async () => { const s = await E.serie(cat, 'O17'); return { filas: s.seasons.map((x) => [x.season_number, x.episode_count, x.has_episode_zero, x.updated_at]), puntero: lbl(s), outbox: await E.marcaOutbox() }; };
    const filas = [];
    const inicio = await foto();
    for (const [caso, rows, texto] of [
        ['total 4 (menos que el capítulo actual)', [{ number: 1, episodes: '4', zero: false }], 'La obra no puede tener menos de 5 capítulos (vas en el capítulo 5).'],
        ['Capítulo 0 activado', [{ number: 1, episodes: '10', zero: true }], 'No puedes cambiar el capítulo 0: ya hay capítulos leídos.'],
    ]) {
        const al = await guardarObra(E, cat, { name: 'O17', editar: 'O17', seasons: rows });
        filas.push({ caso, esperado: { alertas: [texto], sinCambios: true }, obtenido: { alertas: al, sinCambios: igual(await foto(), inicio) } });
    }
    for (const [caso, n] of [['total 12', 12], ['total 5 (= el capítulo actual)', 5]]) {
        const al = await guardarObra(E, cat, { name: 'O17', editar: 'O17', seasons: [{ number: 1, episodes: String(n), zero: false }] });
        const s = await E.serie(cat, 'O17');
        filas.push({ caso, esperado: { alertas: [], filas: [[1, n, 0]], puntero: 'T1C5', inicial: 'T1C1' }, obtenido: { alertas: al, filas: s.seasons.map((x) => [x.season_number, x.episode_count, x.has_episode_zero]), puntero: lbl(s), inicial: `T${s.initial_season}C${s.initial_episode}` } });
    }
    tabla('defensa con el handleSave real: lo prohibido da su texto y no escribe; lo permitido se guarda sin mover puntero ni inicio', filas);

    const s = await E.serie(cat, 'O17');
    const locks = motorDetalle.structureLocks(s);
    const nueva = await E.agregar(cat, 'Nueva', [[1, 10]]);
    const src = leer(PANT.reading);
    const campoOk = (x) => x.includes("editable={edicionCapitulos.estado !== 'vista'}") && x.includes('mín. {Math.max(1, edicionCapitulos.minimo)}')
        && x.includes('disabled={ceroBloqueado}') && x.includes('accessibilityState={{ checked: !!seasons[0].zero, disabled: ceroBloqueado }}')
        && x.includes('const edicionCapitulos = seasonEditState(bloqueos, 1);') && x.includes('const ceroBloqueado = episodeZeroLocked(bloqueos, 1);');
    check('el campo «Capítulos»: «mín. 5» con leídos (estado del motor «minimo» 5) y el Capítulo 0 bloqueado; sin leídos, todo libre; control negativo detectado',
        igual(motorDetalle.seasonEditState(locks, 1), { estado: 'minimo', minimo: 5 }) && motorDetalle.episodeZeroLocked(locks, 1) === true
        && motorDetalle.structureLocks(nueva) === null && campoOk(src) && !campoOk(src.replace('disabled={ceroBloqueado}', 'disabled={false}')),
        JSON.stringify(motorDetalle.seasonEditState(locks, 1)));
}

// =============================================================================================
seccion('6. Textos de lectura (D3): grilla, Reiniciar, Continuar / Volver a leer y el Registro');
{
    const E = await entorno();
    const cat = await E.categoria('reading');
    const g = await E.agregar(cat, 'G', [[1, 10]]);
    await E.marcar('reading', g, [[1, 1], [1, 2]], { season: 1, episode: 3, status: 'Mirando' });
    const ini = await E.agregar(cat, 'I', [[1, 10]], [1, 3]);
    await E.marcar('reading', ini, [[1, 3], [1, 4]], { season: 1, episode: 5, status: 'Mirando' });
    const f = await E.agregar(cat, 'F', [[1, 3]]);
    const marcarVarios = await tocar(E, 'reading', cat, g, 1, 5, ['Cancelar']);
    const desmarcar = await tocar(E, 'reading', cat, g, 1, 1, ['Cancelar']);
    const antes = await tocar(E, 'reading', cat, ini, 1, 2);
    const final = await tocar(E, 'reading', cat, f, 1, 3, ['Marcar']); // la hoja final no elige destino
    const Hr = hojas(['Cancelar']);
    const activa = (await E.lista(cat)).find((x) => x.name === 'I');
    await quiet(() => instanciar(extraer(PANT.reading, 'handleRestart'), { activeSeries: activa, db: E.db, ...Hr, fetchSeries: () => {}, setProgressModalVisible: () => {} })());
    tabla('grilla y Reiniciar', [
        { caso: 'marcar del 3 al 5', esperado: [{ titulo: 'Marcar leídos', mensaje: '¿Marcar 3 capítulos como leídos (3 → 5)?', botones: ['Cancelar', 'Marcar'] }], obtenido: marcarVarios },
        { caso: 'desmarcar desde el 1', esperado: [{ titulo: 'Desmarcar', mensaje: '¿Desmarcar desde el capítulo 1?', botones: ['Cancelar', 'Desmarcar'] }], obtenido: desmarcar },
        { caso: 'antes del inicio (empieza en el 3)', esperado: [{ titulo: 'Antes del inicio', mensaje: 'Ese capítulo está antes del inicio (Capítulo 3) y no cuenta.' }], obtenido: antes },
        { caso: 'el último: marcar 1 → 3 y la hoja final', esperado: [{ titulo: 'Marcar leídos', mensaje: '¿Marcar 3 capítulos como leídos (1 → 3)?', botones: ['Cancelar', 'Marcar'] }, { titulo: '¡Obra Completada!', mensaje: 'Elige destino:', botones: ['En espera', 'Terminado', 'Cancelar'] }], obtenido: final },
        { caso: 'Reiniciar (empieza en el 3, 2 leídos)', esperado: [{ titulo: 'Reiniciar', mensaje: '¿Volver al inicio (Capítulo 3)? (2 capítulos)', botones: ['Cancelar', 'Reiniciar'] }], obtenido: Hr.registro },
    ]);

    // Continuar / Volver a leer (7.6b) con textos de capítulos.
    const c5 = await E.agregar(cat, 'C5', [[1, 5]]);
    await E.marcar('reading', c5, [[1, 1], [1, 2], [1, 3], [1, 4], [1, 5]], { season: 1, episode: 5, status: 'Terminado' });
    const c7 = await E.agregar(cat, 'C7', [[1, 7]]);
    await E.marcar('reading', c7, [[1, 1], [1, 2], [1, 3], [1, 4], [1, 5]], { season: 1, episode: 5, status: 'Terminado' });
    let lista = await E.lista(cat);
    const P1 = pantallaReanudar(E, cat, lista, ['Continuar', 'Cancelar']);
    await quiet(() => P1.handleResume(lista.find((x) => x.name === 'C5')));
    const P2 = pantallaReanudar(E, cat, lista, ['Continuar']);
    await quiet(() => P2.handleResume(lista.find((x) => x.name === 'C7')));
    lista = await E.lista(cat);
    const c5b = lista.find((x) => x.name === 'C5');
    const P3 = pantallaReanudar(E, cat, lista, ['Volver a leer']);
    await quiet(() => P3.handleResume(c5b));
    await quiet(() => P3.confirmRewatch({ season: 1, episode: 0 }));
    tabla('Continuar, sin capítulos nuevos y Volver a leer', [
        { caso: 'Continuar sin nuevos → «Editar obra»', esperado: ['Reanudar', 'No hay capítulos nuevos', 'Agrega capítulos y vuelve a tocar «Continuar».', ['Editar obra', 'Cancelar']], obtenido: [P1.H.registro[0].titulo, P1.H.registro[1] && P1.H.registro[1].titulo, P1.H.registro[1] && P1.H.registro[1].mensaje, P1.H.registro[1] && P1.H.registro[1].botones] },
        { caso: 'Continuar con 2 nuevos → «Sigue en Capítulo 6»', esperado: { aviso: 'Sigue en Capítulo 6', puntero: 'T1C6', status: 'Mirando' }, obtenido: { aviso: (P2.H.registro.find((x) => x.aviso) || {}).titulo, puntero: lbl(lista.find((x) => x.name === 'C7')), status: lista.find((x) => x.name === 'C7').status } },
        { caso: 'Volver a leer desde un Capítulo 0 que no existe', esperado: { error: 'El punto de inicio (Capítulo 0) no existe en la obra.', status: 'Terminado' }, obtenido: { error: (P3.H.registro.find((x) => x.titulo === 'Error') || {}).mensaje, status: (await E.serie(cat, 'C5')).status } },
    ]);

    // El Registro: una lista y una obra vieja (ajuste 5: las etiquetas salen de la misma función).
    const r = await E.agregar(cat, 'R', [[1, 4]]);
    const v = await E.agregar(cat, 'V', [[1, 2], [2, 3]]);
    await E.marcar('reading', v, [[1, 1], [1, 2]], { season: 2, episode: 1, status: 'Mirando' });
    const R = await pantallaRegistro(E, cat);
    await quiet(() => R.fns().marcarConGuarda(R.item('R', 1, 2)));
    await quiet(() => R.fns().marcarConGuarda(R.item('V', 2, 2)));
    await quiet(() => R.fns().marcarConGuarda(R.item('R', 1, 1)));
    await quiet(() => R.fns().marcarConGuarda(R.item('V', 2, 1)));
    const avisos = R.H.avisos.map((a) => a.titulo);
    const ordenes = R.H.registro.filter((x) => x.titulo === 'Orden incorrecto').map((x) => x.mensaje);
    // «No se pudo deshacer»: la obra cambió después de la marca.
    const undoR = R.H.avisos[0] && R.H.avisos[0].accion;
    await quiet(() => R.fns().marcarConGuarda(R.item('R', 1, 2)));
    if (undoR) await quiet(() => undoR.onPress());
    const noSePudo = R.H.registro.find((x) => x.titulo === 'No se pudo deshacer');
    tabla('el Registro: orden incorrecto, aviso H24 y «No se pudo deshacer» (una lista y estructura vieja)', [
        { caso: 'orden incorrecto', esperado: ['Lee primero el capítulo 1.', 'Lee primero el capítulo 1 de la sección 2.'], obtenido: ordenes },
        { caso: 'aviso H24', esperado: ['Leído: capítulo 1', 'Leído: capítulo 1 de la sección 2'], obtenido: avisos },
        { caso: '«No se pudo deshacer»', esperado: 'El capítulo cambió en otra pantalla o con la sincronización. Revisa la lista.', obtenido: noSePudo && noSePudo.mensaje },
        { caso: 'fila del Registro (episodeLabel)', esperado: ['Capítulo 3', 'Sección 2 · Capítulo 2'], obtenido: [motorDetalle.episodeLabel({ season: 1, episode: 3 }, true), motorDetalle.episodeLabel({ season: 2, episode: 2 }, true)] },
    ]);
    void r;
}

// =============================================================================================
seccion('7. D5: más de 2000 capítulos de una vez');
{
    const { planChapterTap } = motorDetalle;
    const obra = (temporadas, cs, ce, status = 'Mirando') => ({ status, current_season: cs, current_episode: ce, initial_season: 1, initial_episode: 1, total_seasons: temporadas.length, seasons: temporadas.map((c, i) => ({ season_number: i + 1, episode_count: c, has_episode_zero: 0 })) });
    const resumen = (p) => (p.kind === 'demasiados' ? `demasiados ${p.limite}` : `${p.kind} ${p.episodes.length}`);
    tabla('planChapterTap (video y lectura: el mismo motor)', [
        { caso: 'adelante 1 → 2000 (exactamente 2000)', esperado: 'forward 2000', obtenido: resumen(planChapterTap(obra([2500], 1, 1), 1, 2000)) },
        { caso: 'adelante 1 → 2001', esperado: 'demasiados 2000', obtenido: resumen(planChapterTap(obra([2500], 1, 1), 1, 2001)) },
        { caso: 'adelante 1 → 2500 (el último)', esperado: 'demasiados 2000', obtenido: resumen(planChapterTap(obra([2500], 1, 1), 1, 2500)) },
        { caso: 'adelante con 2 temporadas: T1C1 → T2C500 (2000)', esperado: 'forward 2000', obtenido: resumen(planChapterTap(obra([1500, 1500], 1, 1), 2, 500)) },
        { caso: 'adelante con 2 temporadas: T1C1 → T2C501', esperado: 'demasiados 2000', obtenido: resumen(planChapterTap(obra([1500, 1500], 1, 1), 2, 501)) },
        { caso: 'atrás: puntero 2001, tocar 1 (exactamente 2000 para desmarcar)', esperado: 'backward 2000', obtenido: resumen(planChapterTap(obra([2500], 1, 2001), 1, 1)) },
        { caso: 'atrás: puntero 2002, tocar 1 (2001)', esperado: 'demasiados 2000', obtenido: resumen(planChapterTap(obra([2500], 1, 2002), 1, 1)) },
        { caso: 'atrás en Terminado (puntero = último leído 2500), tocar 501 (2000)', esperado: 'backward 2000', obtenido: resumen(planChapterTap(obra([2500], 1, 2500, 'Terminado'), 1, 501)) },
        { caso: 'atrás en Terminado, tocar 500 (2001)', esperado: 'demasiados 2000', obtenido: resumen(planChapterTap(obra([2500], 1, 2500, 'Terminado'), 1, 500)) },
        { caso: 'pocos: puntero 3, tocar 5', esperado: 'forward 3', obtenido: resumen(planChapterTap(obra([10], 1, 3), 1, 5)) },
    ]);
    const filas = [];
    for (const type of ['video', 'reading']) {
        const E = await entorno();
        const cat = await E.categoria(type);
        const s = await E.agregar(cat, 'Larga', [[1, 2500]]);
        const m = await E.marcaOutbox();
        const h = await tocar(E, type, cat, s, 1, 2001, ['Marcar']);
        const despues = await E.serie(cat, 'Larga');
        filas.push({
            caso: `${type}: tocar el 2001 desde el 1`,
            esperado: { hojas: [{ titulo: 'Demasiados capítulos', mensaje: `Son más de 2000 capítulos de una vez. Marca menos, o cambia «Empieza en» al editar la ${type === 'video' ? 'serie' : 'obra'}.` }], historial: 0, outbox: m, puntero: 'T1C1', status: 'Nueva' },
            obtenido: { hojas: h, historial: await E.historial(type), outbox: await E.marcaOutbox(), puntero: lbl(despues), status: despues.status },
        });
        const h2 = await tocar(E, type, cat, s, 1, 3, ['Cancelar']);
        filas.push({ caso: `${type}: tocar el 3 sigue pidiendo confirmación (sin cambios)`, esperado: 1, obtenido: h2.filter((x) => x.titulo === (type === 'video' ? 'Marcar vistos' : 'Marcar leídos')).length });
    }
    tabla('la grilla real: «Demasiados capítulos» y nada escrito (video y lectura)', filas);
}

// =============================================================================================
seccion('8. Defensa de D2: una obra con estructura vieja');
{
    const E = await entorno();
    const cat = await E.categoria('reading');
    const casos = [];
    for (const conLeidos of [false, true]) {
        const nombre = conLeidos ? 'Vieja leída' : 'Vieja';
        const s0 = await E.agregar(cat, nombre, [[0, 2, 0], [1, 3, 1], [2, 4, 0]], [0, 1]);
        if (conLeidos) await E.marcar('reading', s0, [[0, 1], [0, 2]], { season: 1, episode: 0, status: 'Mirando' });
        const s = await E.serie(cat, nombre);
        // handleEdit real: lo que carga el formulario.
        let cargadas = null;
        const noop = () => {};
        instanciar(extraer(PANT.reading, 'handleEdit'), {
            clearLinkChoice: noop, setIsEditing: noop, setEditingSeriesId: noop, setName: noop, setDescription: noop, setStatus: noop,
            setCurrentSeason: noop, setCurrentEpisode: noop, setSeasons: (v) => { cargadas = v; }, setModalVisible: noop,
        })(s);
        const al = await guardarObra(E, cat, { name: `${nombre} 2`, editar: nombre, seasons: cargadas, cs: 0, ce: 1 });
        const d = await E.serie(cat, `${nombre} 2`);
        casos.push({
            caso: conLeidos ? 'con leídos (T0 leída; puntero T1C0)' : 'sin leídos',
            esperado: { vieja: true, cargadas: [[0, '2', false], [1, '3', true], [2, '4', false]], alertas: [], filas: [[0, 2, 0], [1, 3, 1], [2, 4, 0]], puntero: conLeidos ? 'T1C0' : 'T0C1' },
            obtenido: { vieja: motorDetalle.isLegacyReadingStructure(cargadas), cargadas: cargadas.map((x) => [x.number, x.episodes, x.zero]), alertas: al, filas: d ? d.seasons.map((x) => [x.season_number, x.episode_count, x.has_episode_zero]) : null, puntero: d ? lbl(d) : null },
        });
    }
    tabla('se carga con handleEdit y se guarda con handleSave sin perder ni cambiar filas', casos);
    const src = leer(PANT.reading);
    const vistaOk = (x) => x.includes('{isLegacyReadingStructure(activeSeries?.seasons) && (') && x.includes('>Sección {season.season_number}</Text>')
        && x.includes('Esta obra viene de una versión anterior, con varias secciones: aquí no se cambian sus capítulos.')
        && x.includes("{`Sección ${s.number}: ${s.episodes} capítulos${s.zero ? ' · con capítulo 0' : ''}`}")
        && x.includes('conTemporadas={estructuraVieja}') && x.includes('etiquetaTemporada={(n) => `Sección ${n}`}');
    const hoja = leer('src/components/HojaVolverAVer.js');
    check('estructura vieja en pantalla: la nota y las secciones de solo lectura, títulos «Sección N» en la grilla, el panel «Empieza en» con secciones (formulario y «Volver a leer»); control negativo detectado',
        vistaOk(src) && !vistaOk(src.replace('conTemporadas={estructuraVieja}', 'conTemporadas'))
        && hoja.includes('conTemporadas={lectura ? isLegacyReadingStructure(temporadas) : true}') && hoja.includes("etiquetaTemporada={(n) => (lectura ? `Sección ${n}` : `T${n}`)}"));
}

// =============================================================================================
seccion('9. Etiquetas de capítulos');
{
    const { episodeLabel, readingChapterPhrase, readingShortRange, isLegacyReadingStructure } = motorDetalle;
    tabla('episodeLabel / readingChapterPhrase / readingShortRange / isLegacyReadingStructure', [
        { caso: 'video T1 · C1 (sin cambios)', esperado: ['T1 · C1', 'T0 · C3', 'T2 · C0'], obtenido: [episodeLabel({ season: 1, episode: 1 }), episodeLabel({ season: 0, episode: 3 }), episodeLabel({ season: 2, episode: 0 })] },
        { caso: 'lectura, una lista', esperado: ['Capítulo 23', 'Capítulo 0', 'capítulo 23'], obtenido: [episodeLabel({ season: 1, episode: 23 }, true), episodeLabel({ season: 1, episode: 0 }, true), readingChapterPhrase({ season: 1, episode: 23 })] },
        { caso: 'lectura, estructura vieja', esperado: ['Sección 2 · Capítulo 3', 'Sección 0 · Capítulo 1', 'capítulo 3 de la sección 2'], obtenido: [episodeLabel({ season: 2, episode: 3 }, true), episodeLabel({ season: 0, episode: 1 }, true), readingChapterPhrase({ season: 2, episode: 3 })] },
        { caso: 'rango corto (P2)', esperado: ['3 → 5', '1·2 → 2·1', '2·3 → 2·5', '0·1 → 1·1'], obtenido: [readingShortRange({ season: 1, episode: 3 }, { season: 1, episode: 5 }), readingShortRange({ season: 1, episode: 2 }, { season: 2, episode: 1 }), readingShortRange({ season: 2, episode: 3 }, { season: 2, episode: 5 }), readingShortRange({ season: 0, episode: 1 }, { season: 1, episode: 1 })] },
        { caso: 'estructura vieja: filas del formulario y de la obra', esperado: [false, false, true, true, true, true], obtenido: [isLegacyReadingStructure([{ number: 1, episodes: '5' }]), isLegacyReadingStructure([{ season_number: 1, episode_count: 5 }]), isLegacyReadingStructure([{ number: 0, episodes: '2' }]), isLegacyReadingStructure([{ number: 1 }, { number: 2 }]), isLegacyReadingStructure([]), isLegacyReadingStructure(null)] },
    ]);
}

// =============================================================================================
seccion('10. Estáticas con controles negativos');
{
    // 1. Ningún «Parte» / «Tomo» visible (ajuste 5): textos JSX y literales, sin comentarios.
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
    const visibles = (code) => {
        const out = [];
        recorrer(parseBabel(code, { sourceType: 'module', plugins: ['jsx'] }).program, (n) => {
            if (n.type === 'StringLiteral' || n.type === 'JSXText') out.push(n.value);
            if (n.type === 'TemplateElement') out.push(n.value.raw);
        });
        return out;
    };
    const PROHIBIDO = /\b(partes?|tomos?)\b/i;
    const malos = (code) => visibles(code).filter((t) => PROHIBIDO.test(t));
    const encontrados = ARCH.flatMap((a) => malos(leer(a)).map((t) => `${a}: ${t}`));
    check(`ningún «Parte» / «Tomo» visible en ${ARCH.map((a) => a.split('/').pop()).join(', ')}; control negativo detectado`,
        encontrados.length === 0 && malos(`${leer(ARCH[0])}\nconst x = <Text>Tomo 1</Text>;`).length === 1 && malos(leer(ARCH[3]).replace("`Sección ${n}`", "`Parte ${n}`")).length === 1,
        encontrados.join(' | '));

    // 2. Formularios dentro de HojaConTeclado: ningún TextInput fuera de sus hojas.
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
    const lect = leer(PANT.reading), cats = leer(CATEGORIAS);
    check('el campo «Total de capítulos» y el campo N del ritmo van dentro de la HojaConTeclado de su formulario; ningún TextInput fuera; control negativo detectado',
        fuera(lect) === 0 && fuera(cats) === 0 && lect.includes('placeholder="Total de capítulos"') && fuera(`${lect}\n<TextInput />`) === 1);

    // 3. PuntoInicio y HojaVolverAVer: en video, lo mismo de siempre (los valores por defecto).
    const pi = leer('src/components/PuntoInicio.js');
    const usoPI = (code) => { const i = code.indexOf('<PuntoInicio'); return code.slice(i, code.indexOf('/>', i)); };
    const usoHoja = (code) => { const i = code.indexOf('<HojaVolverAVer'); return code.slice(i, code.indexOf('/>', i)); };
    const piOk = (x) => x.includes("const TEXTO_BLOQUEADO = 'Ya tiene vistos: el inicio no se puede cambiar.';") && x.includes('conTemporadas = true, textoBloqueado = TEXTO_BLOQUEADO')
        && x.includes('{conTemporadas && (') && x.includes('{textoBloqueado}');
    const vid = leer(PANT.video), vidRef = leerFuente(PANT.video, REF);
    check(`PuntoInicio y HojaVolverAVer igual en video: valores por defecto (con temporadas, «Ya tiene vistos…»), los usos de SeriesDetailScreen idénticos a ${REF}; control negativo detectado`,
        piOk(pi) && !piOk(pi.replace('conTemporadas = true', 'conTemporadas = false')) && usoPI(vid) === usoPI(vidRef) && usoHoja(vid) === usoHoja(vidRef)
        && !/conTemporadas|textoBloqueado/.test(usoPI(vid)));

    // 4. Funciones de video idénticas a 2b1703d, salvo la rama D5 de updateToChapter.
    const normal = (s) => s.replace(/\{\/\*[\s\S]*?\*\/\}/g, '').replace(/\/\/[^\n]*/g, '').replace(/\s+/g, ' ').trim();
    const funciones = (code) => {
        const out = {};
        const comp = parseBabel(code, { sourceType: 'module', plugins: ['jsx'] }).program.body.find((n) => n.type === 'ExportDefaultDeclaration');
        for (const st of comp.declaration.body.body) {
            if (st.type !== 'VariableDeclaration') continue;
            for (const d of st.declarations) if (d.id.type === 'Identifier' && d.init && /FunctionExpression|ArrowFunctionExpression/.test(d.init.type)) out[d.id.name] = normal(code.slice(d.init.start, d.init.end));
        }
        return out;
    };
    const D5 = normal(`if (plan.kind === 'demasiados') {
            informar('Demasiados capítulos', \`Son más de \${plan.limite} capítulos de una vez. Marca menos, o cambia «Empieza en» al editar la serie.\`);
            return;
        }`);
    const distintasSalvoD5 = (code, ref, minimo) => {
        const a = funciones(code), b = funciones(ref);
        const nombres = [...new Set([...Object.keys(a), ...Object.keys(b)])];
        if (nombres.length < minimo) return ['(pocas funciones)'];
        return nombres.filter((n) => !(n === 'updateToChapter' && a[n] ? a[n].includes(D5) && a[n].replace(` ${D5}`, '') === b[n] : a[n] === b[n]));
    };
    const igualesSalvoD5 = (code, ref, minimo = 20) => distintasSalvoD5(code, ref, minimo).length === 0;
    // 7.8a (cambio declarado): compara las pantallas de video del commit de la 7.7a1 (a3cc3bb) y no las del
    // árbol de trabajo, porque la 7.8a cambia a propósito handleSave / clearLinkChoice y agrega
    // handleElegirExterno / handleNewType en SeriesDetailScreen («Buscar en internet»).
    const vidA1 = leerFuente(PANT.video, 'a3cc3bb');
    const regV = leerFuente(REG.video, 'a3cc3bb'), regVRef = leerFuente(REG.video, REF);
    check(`video: todas las funciones de SeriesDetailScreen y ChapterRegistryScreen de a3cc3bb idénticas a ${REF}, salvo la rama D5 de updateToChapter; control negativo detectado`,
        igualesSalvoD5(vidA1, vidRef) && igualesSalvoD5(regV, regVRef, 7) && !igualesSalvoD5(vidA1.replace("informar('Antes del inicio'", "avisar('Antes del inicio'"), vidRef),
        `distintas: ${[...distintasSalvoD5(vidA1, vidRef, 20), ...distintasSalvoD5(regV, regVRef, 7)].join(', ') || 'ninguna'}`);

    // 5. Nada fuera de alcance; sin esquema.
    // 7.7a2 (cambio declarado): la 7.7a2 cambia el esquema y la cola, así que la comprobación pasa a ser
    // sobre el commit de la 7.7a1: 2b1703d..a3cc3bb sin cambios en esas carpetas, con LATEST_VERSION 9 y
    // 8 migraciones de Supabase en a3cc3bb.
    const FIN_77A1 = 'a3cc3bb';
    const sinDif = spawnSync('git', ['diff', '--quiet', REF, FIN_77A1, '--', 'src/data', 'src/sync', 'src/services/db.js', 'supabase', 'src/entertainment/queue.ts', 'src/services/migrations.js'], { encoding: 'utf8' }).status === 0;
    const nMig = (spawnSync('git', ['ls-tree', '--name-only', FIN_77A1, 'supabase/migrations/'], { encoding: 'utf8' }).stdout || '').split('\n').filter((x) => x.endsWith('.sql')).length;
    const uv77a1 = Math.max(...[...(spawnSync('git', ['show', `${FIN_77A1}:src/services/migrations.js`], { encoding: 'utf8' }).stdout || '').matchAll(/^\s*version:\s*(\d+),/gm)].map((m) => Number(m[1])));
    const esquemaOk = (uv, n, d) => uv === 9 && n === 8 && d;
    check(`sin cambios en src/data, src/sync, db.js, supabase, queue.ts ni migrations.js entre ${REF} y ${FIN_77A1}; LATEST_VERSION ${uv77a1} y ${nMig} migraciones de Supabase en ${FIN_77A1}; control negativo detectado`,
        esquemaOk(uv77a1, nMig, sinDif) && !esquemaOk(10, nMig, sinDif));
}

// =============================================================================================
seccion('11. C-f: días de atraso / adelanto en lectura con frecuencia positiva (P10)');
{
    // backlogUtils de 2b1703d, cargado desde git en un temporal (no importa nada).
    mkdirSync(`${WORK}/ref`, { recursive: true });
    writeFileSync(`${WORK}/ref/backlogUtils-ref.mjs`, leerFuente('src/services/backlogUtils.js', REF));
    const viejo = await import(pathToFileURL(`${WORK}/ref/backlogUtils-ref.mjs`).href);
    const per = (desde, hasta, f) => ({ start_date: dia(desde), end_date: hasta === null ? null : dia(hasta), quotas: TODOS, frequency: f });
    const cat = ({ inicio, f, pausas = [], periodos = [] }) => ({ type: 'reading', start_date: dia(inicio), frequency: f, days_of_week: TODOS, pauses: pausas, quotas_history: periodos });
    const r = (c, vistos) => { const x = utils.calculateBacklog(c, vistos); const y = viejo.calculateBacklog(c, vistos); return { meta: x.targetItems, atraso: x.backlogItems, dias: x.diffDays, adelanto: x.adelantoItems, diasAdelanto: x.adelantoDays, antes: [y.diffDays, y.adelantoDays] }; };
    // «antes» (2b1703d): restaba 1 por día activo; la caminata del atraso también se corta en la fecha de
    // inicio, así que nunca daba más días que los transcurridos (por eso 5 con inicio hoy-4).
    tabla('tablas a mano (todos los días marcados; «antes» = 2b1703d: [días de atraso, días de adelanto])', [
        { caso: '3 por día, 6 atrasados → 2 días', esperado: { meta: 15, atraso: 6, dias: 2, adelanto: 0, diasAdelanto: 0, antes: [5, 0] }, obtenido: r(cat({ inicio: -4, f: 3 }), 9) },
        { caso: '3 por día, 7 adelantados → 3 días', esperado: { meta: 6, atraso: 0, dias: 0, adelanto: 7, diasAdelanto: 3, antes: [0, 7] }, obtenido: r(cat({ inicio: -1, f: 3 }), 13) },
        { caso: '3 por día con una pausa en medio del atraso (ayer)', esperado: { meta: 18, atraso: 6, dias: 2, adelanto: 0, diasAdelanto: 0, antes: [6, 0] }, obtenido: r(cat({ inicio: -6, f: 3, pausas: [{ pause_start: dia(-1), pause_end: dia(-1) }] }), 12) },
        { caso: '3 por día con una pausa mañana en el adelanto', esperado: { meta: 3, atraso: 0, dias: 0, adelanto: 7, diasAdelanto: 3, antes: [0, 7] }, obtenido: r(cat({ inicio: 0, f: 3, pausas: [{ pause_start: dia(1), pause_end: dia(1) }] }), 10) },
        { caso: 'de 2 a 3 por día desde mañana, 6 atrasados (los días de hoy y atrás son de 2)', esperado: { meta: 10, atraso: 6, dias: 3, adelanto: 0, diasAdelanto: 0, antes: [5, 0] }, obtenido: r(cat({ inicio: -4, f: 3, periodos: [per(-4, 0, 2), per(1, null, 3)] }), 4) },
        { caso: 'de 2 a 3 por día desde mañana, 7 adelantados (los días de mañana son de 3)', esperado: { meta: 10, atraso: 0, dias: 0, adelanto: 7, diasAdelanto: 3, antes: [0, 7] }, obtenido: r(cat({ inicio: -4, f: 3, periodos: [per(-4, 0, 2), per(1, null, 3)] }), 17) },
        { caso: 'de 3 a 2 por día desde ayer, 7 atrasados (2 + 2 + 3)', esperado: { meta: 28, atraso: 7, dias: 3, adelanto: 0, diasAdelanto: 0, antes: [7, 0] }, obtenido: r(cat({ inicio: -9, f: 2, periodos: [per(-9, -2, 3), per(-1, null, 2)] }), 21) },
        { caso: 'fracciones exactas: «1 cada 2» hasta hace 3 días, después 1 por día; 4 atrasados (1+1+1+½+½)', esperado: { meta: 6, atraso: 4, dias: 5, adelanto: 0, diasAdelanto: 0, antes: [4, 0] }, obtenido: r(cat({ inicio: -9, f: 1, periodos: [per(-9, -3, -2), per(-2, null, 1)] }), 2) },
        { caso: 'un período, 4 por día, 9 atrasados → ceil(9 / 4) = 3', esperado: { meta: 16, atraso: 9, dias: 3, adelanto: 0, diasAdelanto: 0, antes: [4, 0] }, obtenido: r(cat({ inicio: -3, f: 4 }), 7) },
    ]);
    // Video y «1 cada N»: idénticos a 2b1703d (en lectura, salvo la unidad «Capítulos»).
    let n = 0;
    const difs = [];
    const cuotas = [TODOS, { ...TODOS, Monday: 3, Saturday: 0 }, { ...NINGUNO, Wednesday: 2, Friday: 1 }];
    for (const inicio of [-20, -9, -3, 0, 2]) for (const q of cuotas) for (const pausas of [[], [{ pause_start: dia(-2), pause_end: dia(-1) }], [{ pause_start: dia(-5), pause_end: null }]]) for (const vistos of [0, 3, 8, 30]) {
        const v = { type: 'video', start_date: dia(inicio), frequency: 0, days_of_week: q, pauses: pausas, quotas_history: [] };
        const vh = { ...v, quotas_history: [{ start_date: dia(inicio), end_date: dia(-1), quotas: q }, { start_date: dia(0), end_date: null, quotas: TODOS }] };
        for (const c of [v, vh]) { n++; if (!igual(utils.calculateBacklog(c, vistos), viejo.calculateBacklog(c, vistos))) difs.push(`video ${inicio} ${vistos}`); }
        for (const f of [-2, -3, -7]) {
            const l = { type: 'reading', start_date: dia(inicio), frequency: f, days_of_week: q, pauses: pausas, quotas_history: [] };
            const a = utils.calculateBacklog(l, vistos), b = viejo.calculateBacklog(l, vistos);
            n++;
            if (!igual(a && { ...a, unit: 'x' }, b && { ...b, unit: 'x' }) || (a && a.unit !== 'Capítulos')) difs.push(`lectura ${f} ${inicio} ${vistos}`);
        }
    }
    check(`video y «1 cada N»: calculateBacklog idéntico a ${REF} en ${n} casos (en lectura, salvo la unidad, que pasa a «Capítulos»)`, difs.length === 0, difs.slice(0, 5).join(' | '));
}

// =============================================================================================
seccion('12. Versión');
{
    const app = JSON.parse(leer('app.json')).expo;
    // 7.7a2 (cambio declarado): «al menos» (la 7.7a2 sube a 1.4.14 / 28).
    const versionNum = app.version.split('.').map(Number).reduce((a, n) => a * 1000 + n, 0);
    check('versión al menos 1.4.13 / versionCode 27', versionNum >= 1004013 && app.android.versionCode >= 27, `${app.version} / ${app.android.versionCode}`);
}

try { rmSync(WORK, { recursive: true, force: true }); } catch { /* conexiones abiertas en Windows */ }
console.log(fallas === 0 ? `\nFASE 7.7a1: ${total} OK.` : `\n${fallas} de ${total} prueba(s) fallaron.`);
process.exit(fallas === 0 ? 0 : 1);
