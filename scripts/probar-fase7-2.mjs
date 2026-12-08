// Fase 7.2 — Pruebas de CARACTERIZACIÓN del módulo de entretenimiento (Pendiente, Series/Anime,
// Lectura). Describen lo que la app hace HOY, no lo que debería hacer: si el comportamiento
// cambia, la prueba falla y hay que decidir si el cambio es intencional.
//
// - Código real: la fachada src/services/db.js (repositorios + node:sqlite con el shim de las
//   suites), src/services/backlogUtils.js y las funciones de las PANTALLAS, que no se pueden
//   importar (son closures de componentes React con JSX): se EXTRAEN del archivo con
//   @babel/parser (+ @babel/traverse para el análisis de alcance), dependencias transitivas de
//   Expo ya presentes en node_modules (no están en package.json), y se evalúan con new Function
//   inyectando sus dependencias (fachada real, funciones reales de backlogUtils y stubs del
//   estado de React y de Alert). Si una función no se encuentra, no se puede evaluar o usa una
//   dependencia no provista, FALLA con el archivo, el nombre y la línea.
// - Fase 7.3: la extracción vive en scripts/lib/extraer-pantalla.mjs (la comparte probar-fase7-3).
//   Las pantallas llaman ahora al motor puro (src/entertainment/queue.ts y seriesDetail.ts), que
//   se inyecta como dependencia real, igual que backlogUtils. La cola ya no es una función de la
//   pantalla: se obtiene con el loadData real de cada registro (que llama a buildQueue).
// - Datos: SOLO sintéticos, en una BD nueva en un temporal del sistema (nunca .local-data/).
// - Las tablas CASOS (entrada → resultado actual) están separadas del mecanismo para servir de
//   oráculo cuando esta lógica se mueva a módulos puros.
// - Fechas relativas a hoy en America/Guayaquil (calculateBacklog usa new Date()).
//
// Uso: node scripts/probar-fase7-2.mjs [--descubrir]
//   --descubrir  imprime el resultado actual de cada caso en JSON (para regenerar el oráculo)
//
// extraer-pantalla.mjs (que carga @babel/*) se importa ANTES que test-hooks.mjs: los hooks
// convierten los .json en módulos ESM y @babel/traverse hace require() de JSON internos.
import { extraer as extraerPantalla, instanciar as instanciarPantalla, extraidas } from './lib/extraer-pantalla.mjs';
import { hojasDesdeAlert } from './lib/hojas-stub.mjs'; // dirección visual: confirm/informar/avisar → el mismo registro que Alert
import './lib/test-hooks.mjs';
import { rmSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

process.env.TZ = 'America/Guayaquil'; // antes de cualquier Date (ningún import crea fechas al cargarse)

const DESCUBRIR = process.argv.includes('--descubrir');

const { createDevices, quiet } = await import('./lib/sync-devices.mjs');
const utils = await import('../src/services/backlogUtils.js');
const motorCola = await import('../src/entertainment/queue.ts');
const motorDetalle = await import('../src/entertainment/seriesDetail.ts');
// Fase 7.5: el motor del vínculo con Pendiente se inyecta igual que los demás; el formulario de serie
// arranca sin vínculo (link null), como una serie de la 1.3.9 (mecanismo: CASOS no cambia por esto).
const motorVinculo = await import('../src/entertainment/link.ts');
const { DEPS_BUSQUEDA } = await import('./lib/deps-busqueda.mjs'); // 7.8a: dependencias nuevas de handleSave (sin metadatos)
// 7.7a2 (ajuste de arnés declarado): el estado nuevo de los formularios (blockSize de la categoría,
// readWhole de la obra) y la categoría que leen las colocaciones de lectura (null → K = 1, lo de antes).
const FORM_SIN_VINCULO = { link: null, newType: null, newStartYear: '', blockSize: '1', setBlockSize: () => {}, readWhole: false, setReadWhole: () => {}, category: null, currentCategory: null };
const motorCategoria = await import('../src/entertainment/category.ts'); // 7.4a
const { calculateBacklog, getQuotasForDate, getLocalDateString } = utils;
// Fase 7.4a: los vistos se cuentan como la app (filas de historial: watched_count / totalWatched).
const vistosDe = (s) => motorCola.watchedCount(s);

// =============================================================================================
// 1. ORÁCULO: casos (entrada → resultado actual). "comportamiento" es la frase que se imprime.
//    Etiquetas de capítulo: "<serie>·T<temporada>E<capítulo>". Fechas como "hoy±N".
// =============================================================================================
const CASOS = [
    {
        id: 'C1', titulo: 'Rotación con 5 series (1 temporada × 4 caps), cuota N=1 y N=2 por día',
        entrada: { series: ['S1', 'S2', 'S3', 'S4', 'S5'], capitulos: 4, cuotas: [1, 2] },
        actual: {
            cola10: ['S1·T1E1', 'S2·T1E1', 'S3·T1E1', 'S4·T1E1', 'S5·T1E1', 'S1·T1E2', 'S2·T1E2', 'S3·T1E2', 'S4·T1E2', 'S5·T1E2'],
            colaIgualConN2: true, sortOrder: [1, 2, 3, 4, 5], interleaveOffset: [0, 0, 0, 0, 0],
            atrasoHoyN1: 1, atrasoHoyN2: 2,
        },
        comportamiento: 'la cola es round-robin de 1 capítulo por serie en sort_order; N (cuota diaria) NO cambia el orden, solo cuántos de los primeros se marcan como atraso',
    },
    {
        id: 'C2', titulo: 'Serie agregada a mitad de ciclo (tras ver 7 capítulos de 5 series)',
        entrada: { vistosAntes: 7, nueva: 'S6' },
        actual: {
            progresoAntes: { S1: 2, S2: 2, S3: 1, S4: 1, S5: 1 },
            S6: { sortOrder: 6, interleaveOffset: 1, sortOrderPedidoPorPantalla: 6 },
            cola12: ['S3·T1E2', 'S4·T1E2', 'S5·T1E2', 'S6·T1E1', 'S1·T1E3', 'S2·T1E3', 'S3·T1E3', 'S4·T1E3', 'S5·T1E3', 'S6·T1E2', 'S1·T1E4', 'S2·T1E4'],
            atrasoAntes: 3, atrasoDespues: 3,
        },
        comportamiento: 'la serie nueva recibe interleave_offset = vuelta actual (mínimo progreso de las series en la cola): entra al final de la vuelta ACTUAL (tras S5·T1E2) y sigue el ciclo con las demás; el atraso de la categoría no cambia',
    },
    {
        id: 'C3', titulo: 'Pausar y reanudar una serie (S2) a mitad de ciclo',
        entrada: { pausar: 'S2', vistosDuranteLaPausa: 5 },
        actual: {
            colaEnPausa5: ['S3·T1E2', 'S4·T1E2', 'S5·T1E2', 'S1·T1E3', 'S3·T1E3'],
            totalVistoSegunPantalla: { registroCapitulos: 12, detalleSerie: 12, listaCategorias: 12 },
            interleaveS2: { antes: 0, despues: 0 },
            colaTrasReanudar6: ['S2·T1E3', 'S4·T1E3', 'S5·T1E3', 'S1·T1E4', 'S2·T1E4', 'S3·T1E4'],
        },
        comportamiento: 'la serie pausada sale de la cola; al reanudar, interleave_offset la pone en la vuelta actual y conserva su lugar en la lista (sort_order): sale en su posición dentro de la vuelta en curso, con su propio progreso; las tres pantallas cuentan igual el total visto (historial de todas las series, también la pausada)',
    },
    {
        id: 'C4', titulo: 'Cambiar la cuota de dos días de la semana (hoy y ayer) en una categoría de video',
        entrada: { inicio: 'hoy-9', cuotas: 'todas 1', cambio: { diaDeHoy: 3, diaDeAyer: 5 } },
        actual: {
            pasadoIgual: true, cuotaHoy: { antes: 1, despues: 1 }, cuotaAyer: { antes: 1, despues: 1 }, cuotaHoyMas7: { antes: 1, despues: 3 },
            metaAntes: 10, metaDespues: 10,
            historial: { registros: 2, primeroCierra: 'hoy', segundoAbre: 'hoy+1' },
            segundaEdicionMismoDia: { registros: 2, registroSinDias: false },
        },
        comportamiento: 'editar las cuotas cierra el período vigente HOY y abre uno nuevo MAÑANA: ni el pasado ni hoy cambian (la meta de hoy sigue igual) y el cambio rige la próxima vez que toca ese día; una segunda edición el mismo día actualiza ese período futuro en vez de crear otro (nunca queda un período con fin anterior al inicio)',
    },
    {
        id: 'C5', titulo: 'Saldo adelantado (video, cuota 1 diaria, 5 días, 8 vistos)',
        entrada: { inicio: 'hoy-4', cuota: 1, vistos: 8 },
        actual: { meta: 5, atrasoCaps: 0, adelantoCaps: 3, adelantoDias: 3, atrasoDias: 0 },
        comportamiento: 'adelanto = vistos − meta; los días de adelanto se cuentan hacia adelante desde mañana con las cuotas vigentes',
    },
    {
        id: 'C6', titulo: 'Marcar el último capítulo de la última temporada (1×2) en el Registro de capítulos',
        entrada: { temporadas: [2] },
        actual: {
            alerta: { titulo: '¡Completada!', botones: ['En espera', 'Terminado', 'Cancelar'] },
            terminado: { status: 'Terminado', T: 1, E: 2, vistos: 2, enCola: false, historial: 2 },
            enEspera: { status: 'En espera', T: 1, E: 2, vistos: 2, enCola: false, historial: 2 },
            cancelar: { status: 'Mirando', T: 1, E: 2, vistos: 1, enCola: true, historial: 1 },
        },
        comportamiento: 'al marcar el último capítulo pregunta "En espera" o "Terminado"; el puntero se queda en el último capítulo y el conteo sale del historial (una fila por capítulo marcado); Cancelar no guarda nada',
    },
    {
        id: 'C7', titulo: 'Serie terminada 6×20: agregar el capítulo 21 a la T6 y, aparte, una T7 nueva',
        entrada: { temporadas: '6 × 20', agregarCap: 21, nuevaTemporada: 10 },
        actual: {
            terminada: { status: 'Terminado', T: 6, E: 20, vistos: 120 },
            con21: { status: 'Terminado', T: 6, E: 20, total: 6, vistos: 120, enCola: false },
            tocarCap21: { botones: ['En espera', 'Terminado', 'Cancelar'], conTerminado: { status: 'Terminado', T: 6, E: 21, vistos: 121 } },
            tocarCap20: { status: 'Mirando', T: 6, E: 20, vistos: 119, colaPrimero: 'Serie·T6E20' },
            conT7: { status: 'Terminado', T: 6, E: 20, total: 7, vistos: 120, enCola: false },
            tocarT7C1: { status: 'Mirando', T: 7, E: 2, vistos: 121, colaPrimero: 'Serie·T7E2' },
            // 7.6b (O3): «Reanudar» → «Continuar».
            sinNuevos: { alertas: ['Reanudar', 'No hay capítulos nuevos'], status: 'Terminado' },
            continuar21: { alertas: ['Reanudar', 'Sigue en T6 · C21'], status: 'Mirando', T: 6, E: 21, vistos: 120, enCola: true },
            continuarT7: { alertas: ['Reanudar', 'Sigue en T7 · C1'], status: 'Mirando', T: 7, E: 1, vistos: 120, enCola: true },
        },
        comportamiento: 'editar una serie terminada no la reanuda (sigue Terminado y fuera de la cola); tocar un capítulo en la grilla marca vistos hasta él (el 21 cierra la serie otra vez y suma 1; el C1 de una T7 nueva suma 1 y deja la serie en T7E2) y tocar uno ya visto pide confirmación y lo desmarca (−1, vuelve a Mirando). Desde la 7.6b, «Reanudar» → «Continuar» la reanuda sin tocar los vistos: sin capítulos nuevos ofrece editarla («No hay capítulos nuevos»); con el 21, sigue en T6E21; con una T7 nueva, en T7E1 (las dos en Mirando y en la cola)',
    },
    {
        id: 'C8', titulo: 'Lectura: obra de 2 partes × 2 tomos, frecuencia 2 por día; y "1 cada 3 días"',
        entrada: { partes: [2, 2], frecuencia: 2, inicio: 'hoy-2', frecuenciaNegativa: -3, inicioNegativa: 'hoy-8' },
        actual: {
            cola: ['Obra·T1E1', 'Obra·T1E2', 'Obra·T2E1', 'Obra·T2E2'],
            alertaFinal: { titulo: '¡Completada!', botones: ['En espera', 'Terminado', 'Cancelar'] },
            final: { status: 'Terminado', T: 2, E: 2, vistos: 4, historialLectura: 4, historialVideo: 0 },
            metaFrecuencia2: { meta: 6, atraso: 2, unidad: 'Capítulos' }, // 7.7a1 (D3): antes 'Tomos'
            metaUnoCada3: { meta: 3, diasValidos: 9 },
        },
        comportamiento: 'lectura usa las mismas columnas que video (temporada = parte, capítulo = tomo) y el mismo algoritmo de cola; la meta es días activos × frecuencia (o días/N con frecuencia negativa) y la unidad mostrada es "Capítulos" (7.7a1, D3: en lectura no hay tomos)',
    },
    {
        id: 'C9', titulo: 'Hipótesis: ¿cambiar frecuencia o fecha de inicio recalcula el pasado?',
        entrada: { lectura: { inicio: 'hoy-9', frecuencia: '2 → 3', inicioNuevo: 'hoy-19' }, video: { inicio: 'hoy-9', inicioAntes: 'hoy-19', inicioDespues: 'hoy-4' } },
        actual: {
            lecturaFrecuencia: { metaAntes: 20, metaDespues: 20, historialCambia: true },
            lecturaInicio: { metaAntes: 20, metaDespues: 40, historialCambia: false },
            videoInicioAntes: { metaAntes: 10, metaDespues: 20 },
            videoInicioDespues: { metaAntes: 10, metaDespues: 5 },
        },
        comportamiento: 'NO para la frecuencia: va en el historial de ritmo (un período nuevo desde mañana) y no recalcula el pasado; la fecha de inicio se puede cambiar solo sin registros (estas categorías no tienen) y entonces el primer período se mueve con ella y la meta se recalcula desde la fecha nueva',
    },
    {
        id: 'C10', titulo: 'Punto de inicio: T0C1, T1C0 (estado Nueva) y T0C1 con estado Mirando',
        entrada: { formas: ['Nueva T0C1', 'Nueva T1C0', 'Mirando T0C1'] },
        actual: {
            nuevaT0C1: { alerta: 'El punto de inicio (T0 · C1) no existe en la serie. Elige otro en «Empieza en».', guardada: false },
            nuevaT1C0: { alerta: 'El punto de inicio (T1 · C0) no existe en la serie. Elige otro en «Empieza en».', guardada: false },
            mirandoT0C1: { alerta: 'El punto de inicio (T0 · C1) no existe en la serie. Elige otro en «Empieza en».', guardada: false },
            temporadasDelFormulario: 'numeradas desde 1',
        },
        comportamiento: 'desde la 7.6a el punto de inicio se valida contra la estructura con cualquier estado: sin la fila de la temporada 0 o sin la marca de capítulo 0, T0C1 y T1C0 no existen y se rechazan (con T0 y C0 reales funcionan: probar-fase7-6a); las temporadas del formulario siguen empezando en 1',
    },
    {
        id: 'C11', titulo: 'Volver a ver (Reiniciar)',
        entrada: { casos: ['Terminado 1×3', 'empezada en T2E1 (2×2)', 'En espera 1×3'] },
        actual: {
            desdeTerminado: { cycleOffset: 3, T: 1, E: 1, status: 'Mirando', vistosAntes: 3, vistosDespues: 3, inicial: 'T1E1' },
            empezadaEnT2: {
                vistosAntes: 2, cycleOffset: 2, inicial: 'T2E1',
                pasos: [
                    { accion: 'reiniciar', puntero: 'T2E1', estado: 'Mirando', vistos: 2, hoja: null },
                    { accion: 'marcar', puntero: 'T2E2', estado: 'Mirando', vistos: 3, hoja: null },
                    { accion: 'marcar', puntero: 'T2E2', estado: 'Mirando', vistos: 3, hoja: { titulo: '¡Completada!', botones: ['En espera', 'Terminado', 'Cancelar'] } },
                ],
            },
            desdeEnEspera: { vistosAntes: 3, cycleOffset: 2, vistosDespues: 3 },
        },
        comportamiento: 'desde la 7.6a (H10) Reiniciar vuelve al inicio de la vuelta (initial_*: T1E1, o T2E1 si empezó ahí) en "Mirando", sin ganar ni perder vistos (el conteo sale del historial; cycle_offset se sigue escribiendo pero no cuenta): la parte anterior al inicio no se vuelve a ver: marcar = T2E1 (3 vistos) y después el último, T2E2, que sigue mostrando la hoja «¡Completada!» con En espera / Terminado (C6); sin elegir destino no se marca, así que quedan 3 (antes de la 7.6a Reiniciar iba a T1E1 y las dos marcas eran T1E1 y T1E2, 4 vistos); desde "En espera" no se pierde nada',
    },
    {
        id: 'C12', titulo: 'Límite de series activas (series_count)',
        entrada: { limites: [null, 0, 2] },
        actual: {
            sinLimite: { guardadas: 3, alertas: [] },
            limiteCero: { guardadas: 3, alertas: [] },
            limiteDos: { guardadas: 2, alertas: ['Límite Alcanzado'] },
            formularioCategoria: { cero: 'El límite de series activas es obligatorio (mínimo 1).', vacio: 'El límite de series activas es obligatorio (mínimo 1).', unoSeGuardaComo: 1, ceroExistenteAlReabrirSeMuestra: '' },
        },
        comportamiento: 'series_count NULL o 0 (de antes) = sin límite hasta editar la categoría; el formulario exige un entero ≥ 1 (0 o vacío se rechazan sin guardar) y un 0 existente se reabre vacío para que se complete',
    },
    {
        id: 'C13', titulo: 'Pendiente (backlog) frente a series',
        entrada: { tipo: 'series' },
        // Fase 7.5 (cambio aprobado, D6 y el vínculo): sin vínculo, el botón alterna Pendiente ↔
        // Terminado (Mirando lo pone la serie); crear la serie "De Pendiente" no agrega filas a
        // Pendiente, pasa el título a Mirando y, vinculado, el botón ya no cambia el estado.
        actual: {
            cicloEstados: ['Pendiente', 'Terminado', 'Pendiente', 'Terminado'],
            filasBacklogTrasCrearSerie: 0, seriesTrasCambiarBacklog: 1, statusSerieSinCambio: 'Nueva',
            vinculado: { estadoTitulo: 'Mirando', etiqueta: 'En Cat video · Nueva', botonCambiaEstado: false, aviso: 'Vinculado' },
        },
        comportamiento: 'sin vínculo, el botón alterna Pendiente ↔ Terminado (nunca Mirando a mano); una serie creada "De Pendiente" queda vinculada: el título pasa a Mirando con la etiqueta del estado de la serie, no se crean filas nuevas y el botón ya no cambia su estado (lo mueve la serie)',
    },
    {
        id: 'C14', titulo: 'Pausa de categoría (video, cuota 1 diaria desde hoy-6)',
        entrada: { pausa: 'hoy-3 → hoy-2', mismoDia: 'pausar hoy y reanudar hoy' },
        actual: { metaSinPausa: 7, metaConPausa: 5, mismoDia: { metaAntes: 7, metaDespues: 7, pausaFinAntesDeInicio: false, pausasVivas: 0 } },
        comportamiento: 'los días dentro de una pausa no suman cuota; pausar y reanudar el mismo día (la pantalla reanuda con fecha de ayer) no tuvo efecto: la pausa se borra lógicamente en vez de quedar con fin anterior al inicio',
    },
];

// =============================================================================================
// 2. MECANISMO: extracción del código real de las pantallas del árbol actual
//    (scripts/lib/extraer-pantalla.mjs: @babel/parser + @babel/traverse)
// =============================================================================================
// Busca la función en el archivo y devuelve su texto y su análisis de alcance: identificadores
// libres (closures/imports), globales y métodos de db.
const extraer = (archivo, nombre) => extraerPantalla(archivo, nombre);

// Evalúa la función extraída con sus dependencias. Exige que estén TODAS las libres. Los imports
// que use la pantalla se inyectan siempre con la versión REAL: backlogUtils y, desde la 7.3, el
// motor puro (src/entertainment/queue.ts y seriesDetail.ts).
function instanciar(ext, depsDelCaso) {
    return instanciarPantalla(ext, { ...utils, ...motorCola, ...motorDetalle, ...motorCategoria, ...motorVinculo, ...FORM_SIN_VINCULO, ...DEPS_BUSQUEDA, ...depsDelCaso });
}

const PANTALLA = {
    registro: 'src/screens/ChapterRegistryScreen.js',
    detalle: 'src/screens/SeriesDetailScreen.js',
    registroLectura: 'src/screens/ReadingRegistryScreen.js',
    detalleLectura: 'src/screens/ReadingDetailScreen.js',
    categorias: 'src/screens/SeriesAnimeScreen.js',
    pendiente: 'src/screens/BacklogScreen.js',
};

// Alert de React Native: registra cada alerta y, si se eligió un botón, ejecuta su onPress.
function crearAlert() {
    const registro = [];
    let eleccion = null, pendiente = null;
    return {
        Alert: {
            alert: (titulo, mensaje, botones) => {
                registro.push({ titulo, botones: botones ? botones.map((b) => b.text) : [], mensaje });
                if (botones && eleccion) {
                    // 7.4a: alertas encadenadas (p. ej. "Marcar vistos" y después "¡Serie Completada!"):
                    // `eleccion` puede ser una lista; en cada alerta se pulsa el primer botón que esté en ella.
                    const lista = Array.isArray(eleccion) ? eleccion : [eleccion];
                    const b = botones.find((x) => lista.includes(x.text));
                    if (b && b.onPress) { const r = b.onPress(); if (r && typeof r.then === 'function') pendiente = r; }
                }
            },
        },
        registro,
        elegir(x) { eleccion = x; },
        async esperar() { const p = pendiente; pendiente = null; if (p) await p; },
    };
}

// Promesa que resuelve la próxima vez que la pantalla "recarga" (loadData / fetchSeries).
function crearRecarga() {
    let resolver = null;
    return {
        fn: () => { if (resolver) { const r = resolver; resolver = null; r(); } },
        esperar: (ms = 5000) => new Promise((res, rej) => {
            resolver = res;
            setTimeout(() => rej(new Error('la pantalla no recargó a tiempo')), ms).unref();
        }),
    };
}

// =============================================================================================
// 3. ENTORNO: BD sintética nueva por caso, fachada real y "pantallas" extraídas
// =============================================================================================
const WORK = join(tmpdir(), 'registro-pruebas-fase7-2').replace(/\\/g, '/');
try { rmSync(WORK, { recursive: true, force: true }); } catch { /* archivos abiertos de una ejecución anterior */ }
mkdirSync(WORK, { recursive: true });
const D = createDevices(WORK);
const UID = '00000000-0000-4000-8000-000000000072'; // uid SINTÉTICO
let nBD = 0;

const hoyMas = (n) => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() + n); return d; };
const dia = (n) => getLocalDateString(hoyMas(n));
const DIAS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const nombreDia = (n) => DIAS[hoyMas(n).getDay()];
const todas = (q) => Object.fromEntries(DIAS.map((d) => [d, q]));
const etiqueta = (ep) => `${ep.seriesName}·T${ep.season}E${ep.episode}`;

async function nuevoEntorno() {
    const dev = await D.newDevice(`bd-${++nBD}`);
    D.use(dev);
    const db = dev.svc;
    const r = await quiet(() => db.createLinkedUser(UID, 'prueba@ejemplo.test'));
    if (!r.success) throw new Error('createLinkedUser falló');
    const user = { id: UID };
    const ok = (res, que) => { if (!res || !res.success) throw new Error(`${que}: ${res && res.error}`); return res; };

    const crearCategoria = async ({ type = 'video', startDate = dia(0), quotas = todas(1), frequency = 0, seriesCount = null }) => {
        const res = ok(await db.addEntertainmentCategory(UID, { name: `Cat ${type}`, type, startDate, daysOfWeek: quotas, frequency, seriesCount, description: null }), 'addEntertainmentCategory');
        return categoria(res.id);
    };
    const categoria = async (id) => (ok(await db.getEntertainmentCategories(UID), 'getEntertainmentCategories')).categories.find((c) => c.id === id);
    const cargarLista = async (cat, archivo = PANTALLA.detalle) => {
        let lista = null;
        const fetchSeries = instanciar(extraer(archivo, 'fetchSeries'), { category: cat, db, setOriginalList: (l) => { lista = l; }, console });
        await quiet(() => fetchSeries());
        return lista;
    };
    const watchlist = async (cat) => (ok(await db.getFullWatchlist(UID, cat.id), 'getFullWatchlist')).data;

    // Cola de la pantalla de registro (video o lectura), con su loadData REAL en la pestaña de
    // pendientes: lee la fachada, llama a buildQueue (motor) y guarda la cola con setItems.
    // (Antes de la 7.3 eran las funciones generateInterleavedList/generateEpisodesForSeries de la
    // pantalla; ahora son buildQueue/episodesForSeries de src/entertainment/queue.ts.)
    const cola = async (cat, archivo = PANTALLA.registro) => {
        let raw = null, items = null;
        const noop = () => {};
        const capturas = { setRawSeries: (v) => { raw = v; }, setItems: (v) => { items = v; }, setLoading: noop, setCurrentCategory: noop, setCounts: noop };
        let loadData;
        if (archivo === PANTALLA.registro) {
            const calculateGlobalBacklog = instanciar(extraer(archivo, 'calculateGlobalBacklog'), { setHeaderBacklog: noop, currentCategory: cat });
            loadData = instanciar(extraer(archivo, 'loadData'), { ...capturas, db, user, category: cat, tab: 'pending', calculateGlobalBacklog });
        } else {
            loadData = instanciar(extraer(archivo, 'loadData'), { ...capturas, db, user, category: cat, currentTab: 'pending', setBacklogInfo: noop, console });
        }
        await quiet(() => loadData());
        if (!items) throw new Error(`${archivo}: loadData no produjo la cola`);
        return { raw, items };
    };

    // "Agregar serie" del detalle (handleSave real) con el estado del formulario.
    const agregarSerie = async (cat, { name, temporadas, status = 'Nueva', T = 1, E = 1, archivo = PANTALLA.detalle, editar = null, link = null }) => {
        const A = crearAlert();
        const originalList = await cargarLista(cat, archivo);
        const recarga = crearRecarga();
        const handleSave = instanciar(extraer(archivo, 'handleSave'), {
            name, description: '', status, seasons: temporadas.map((n, i) => ({ number: i + 1, episodes: String(n) })),
            currentSeason: T, currentEpisode: E, isEditing: !!editar, editingSeriesId: editar,
            originalList, category: cat, currentCategory: cat, db, Alert: A.Alert, ...hojasDesdeAlert(A.Alert), setModalVisible: () => {}, fetchSeries: recarga.fn, resetForm: () => {},
            link, // Fase 7.5: null = serie sin vínculo (como en la 1.3.9); C13 crea una 'De Pendiente'
        });
        await quiet(() => handleSave());
        return { alertas: A.registro.map((a) => a.titulo), mensajes: A.registro.map((a) => a.mensaje) };
    };
    const sinMensaje = (a) => (a ? { titulo: a.titulo, botones: a.botones } : null);

    // Marcar visto el primer pendiente de una serie en el registro (onMarkWatched real).
    const marcar = async (cat, nombreSerie, eleccion = null, { archivo = PANTALLA.registro } = {}) => {
        const { raw, items } = await cola(cat, archivo);
        const item = items.find((i) => i.seriesName === nombreSerie);
        if (!item) throw new Error(`${nombreSerie} no está en la cola`);
        const A = crearAlert();
        A.elegir(eleccion);
        const recarga = crearRecarga();
        const espera = recarga.esperar();
        const onMarkWatched = instanciar(extraer(archivo, 'onMarkWatched'), { rawSeries: raw, items, db, Alert: A.Alert, ...hojasDesdeAlert(A.Alert), loadData: recarga.fn });
        await quiet(() => onMarkWatched(item));
        const final = A.registro.find((a) => a.botones.length);
        if (final && (eleccion === null || eleccion === 'Cancelar')) espera.catch(() => {});
        else await quiet(() => espera);
        await A.esperar();
        return sinMensaje(final);
    };
    // Marca visto siguiendo el orden de la cola (n capítulos).
    const verEnOrden = async (cat, n, archivo = PANTALLA.registro) => {
        const vistos = [];
        for (let i = 0; i < n; i++) {
            const { items } = await cola(cat, archivo);
            vistos.push(etiqueta(items[0]));
            await marcar(cat, items[0].seriesName, null, { archivo });
        }
        return vistos;
    };

    const serie = async (cat, nombreSerie) => (await cargarLista(cat)).find((s) => s.name === nombreSerie);
    const resumen = async (cat, nombreSerie, extra = {}) => {
        const s = await serie(cat, nombreSerie);
        const { items } = await cola(cat);
        return { status: s.status, T: s.current_season, E: s.current_episode, ...extra, vistos: vistosDe(s), enCola: items.some((i) => i.seriesName === nombreSerie) };
    };

    // Grilla de progreso del detalle (updateToChapter real). 7.4a: marca/desmarca con historial y
    // puede encadenar alertas; `eleccion` acepta una lista (p. ej. ['Marcar', 'Terminado']).
    const tocarCapitulo = async (cat, nombreSerie, sNum, eNum, eleccion = null) => {
        const originalList = await cargarLista(cat);
        const s = originalList.find((x) => x.name === nombreSerie);
        const A = crearAlert();
        A.elegir(eleccion);
        const recarga = crearRecarga();
        const espera = recarga.esperar();
        const updateToChapter = instanciar(extraer(PANTALLA.detalle, 'updateToChapter'), {
            activeSeries: s, originalList, category: cat, db, Alert: A.Alert, ...hojasDesdeAlert(A.Alert), fetchSeries: recarga.fn, setActiveSeries: () => {},
        });
        await quiet(() => updateToChapter(s.id, sNum, eNum));
        const alerta = A.registro.find((a) => a.botones.length);
        if (alerta && (eleccion === null || eleccion === 'Cancelar')) espera.catch(() => {});
        else await quiet(() => espera);
        await A.esperar();
        return sinMensaje(alerta);
    };

    const pausarSerie = async (cat, nombreSerie) => {
        const originalList = await cargarLista(cat);
        const s = originalList.find((x) => x.name === nombreSerie);
        const handleTogglePauseSeries = instanciar(extraer(PANTALLA.detalle, 'handleTogglePauseSeries'), { originalList, db, fetchSeries: () => {} });
        await quiet(() => handleTogglePauseSeries(s));
    };

    const reiniciar = async (cat, nombreSerie) => {
        const s = await serie(cat, nombreSerie);
        const A = crearAlert();
        A.elegir('Reiniciar');
        const handleRestart = instanciar(extraer(PANTALLA.detalle, 'handleRestart'), {
            activeSeries: s, db, Alert: A.Alert, ...hojasDesdeAlert(A.Alert), fetchSeries: () => {}, setProgressModalVisible: () => {},
        });
        await quiet(() => handleRestart());
        await A.esperar();
    };

    // «Reanudar» de una tarjeta de En espera / Terminado (7.6b: handleResume y continueSeries reales).
    // `eleccion` es una lista de botones (p. ej. ['Continuar'] o ['Continuar', 'Cancelar']).
    const reanudar = async (cat, nombreSerie, eleccion) => {
        const originalList = await cargarLista(cat);
        const s = originalList.find((x) => x.name === nombreSerie);
        const A = crearAlert();
        A.elegir(eleccion);
        const recarga = crearRecarga();
        const espera = recarga.esperar();
        const hojas = hojasDesdeAlert(A.Alert);
        const continueSeries = instanciar(extraer(PANTALLA.detalle, 'continueSeries'), {
            originalList, db, ...hojas, handleEdit: () => {}, setCurrentStatusTab: () => {}, fetchSeries: recarga.fn,
        });
        const handleResume = instanciar(extraer(PANTALLA.detalle, 'handleResume'), {
            resumeBusy: { current: false }, originalList, category: cat, currentCategory: cat, ...hojas, continueSeries, setRewatchSeries: () => {},
        });
        await quiet(() => handleResume(s));
        const alertas = A.registro.map((a) => a.titulo);
        if (alertas.some((t) => t && t.startsWith('Sigue en'))) await quiet(() => espera);
        else espera.catch(() => {});
        await A.esperar();
        return alertas;
    };

    // Atraso que muestra el Registro (7.4a): meta de la categoría − vistos leídos de la BD.
    const totalCategoria = async (cat) => (ok(await db.getCategoryWatchedTotal(cat.id), 'getCategoryWatchedTotal')).total;
    const atrasoRegistro = async (cat) => calculateBacklog(await categoria(cat.id), await totalCategoria(cat)).backlogItems;

    return { db, user, crearCategoria, categoria, cargarLista, watchlist, cola, agregarSerie, marcar, verEnOrden, serie, resumen, tocarCapitulo, pausarSerie, reiniciar, reanudar, ok, totalCategoria, atrasoRegistro };
}

const progreso = (lista) => Object.fromEntries(lista.map((s) => [s.name, vistosDe(s) + (s.interleave_offset || 0)]));

// =============================================================================================
// 4. ESCENARIOS: producen el resultado actual de cada caso (misma forma que CASOS[i].actual)
// =============================================================================================
const ESCENARIOS = {
    async C1(entrada) {
        const r = {};
        for (const q of entrada.cuotas) {
            const E = await nuevoEntorno();
            const cat = await E.crearCategoria({ quotas: todas(q) });
            for (const nombre of entrada.series) await E.agregarSerie(cat, { name: nombre, temporadas: [entrada.capitulos] });
            const { items } = await E.cola(cat);
            const lista = await E.cargarLista(cat);
            r[q] = { cola10: items.slice(0, 10).map(etiqueta), atraso: await E.atrasoRegistro(cat), sortOrder: lista.map((s) => s.sort_order), interleaveOffset: lista.map((s) => s.interleave_offset) };
        }
        return {
            cola10: r[1].cola10, colaIgualConN2: JSON.stringify(r[1].cola10) === JSON.stringify(r[2].cola10),
            sortOrder: r[1].sortOrder, interleaveOffset: r[1].interleaveOffset, atrasoHoyN1: r[1].atraso, atrasoHoyN2: r[2].atraso,
        };
    },

    async C2(entrada) {
        const E = await nuevoEntorno();
        const cat = await E.crearCategoria({ quotas: todas(10) });
        for (const n of ['S1', 'S2', 'S3', 'S4', 'S5']) await E.agregarSerie(cat, { name: n, temporadas: [4] });
        await E.verEnOrden(cat, entrada.vistosAntes);
        const antes = await E.cargarLista(cat);
        const atrasoAntes = await E.atrasoRegistro(cat);
        const activas = antes.filter((s) => ['Nueva', 'Mirando', 'Pausado'].includes(s.status));
        await E.agregarSerie(cat, { name: entrada.nueva, temporadas: [4] });
        const despues = await E.cargarLista(cat);
        const s6 = despues.find((s) => s.name === entrada.nueva);
        const { items } = await E.cola(cat);
        return {
            progresoAntes: progreso(antes),
            S6: { sortOrder: s6.sort_order, interleaveOffset: s6.interleave_offset, sortOrderPedidoPorPantalla: activas.length + 1 },
            cola12: items.slice(0, 12).map(etiqueta),
            atrasoAntes, atrasoDespues: await E.atrasoRegistro(cat),
        };
    },

    async C3(entrada) {
        const E = await nuevoEntorno();
        const cat = await E.crearCategoria({ quotas: todas(10) });
        for (const n of ['S1', 'S2', 'S3', 'S4', 'S5']) await E.agregarSerie(cat, { name: n, temporadas: [4] });
        await E.verEnOrden(cat, 7);
        const s2Antes = await E.serie(cat, entrada.pausar);
        await E.pausarSerie(cat, entrada.pausar);
        const vistos = await E.verEnOrden(cat, entrada.vistosDuranteLaPausa);
        // Total visto de la categoría según cada pantalla, con S2 pausada (7.4a: lo que usa cada una:
        // el Registro relee el total de la BD, el detalle suma watched_count, la lista totalWatched).
        const registro = await E.totalCategoria(cat);
        const detalle = motorDetalle.seriesWatchedTotal(await E.cargarLista(cat));
        const listaCategorias = (await E.categoria(cat.id)).totalWatched;
        await E.pausarSerie(cat, entrada.pausar); // reanudar (mismo botón)
        const s2Despues = await E.serie(cat, entrada.pausar);
        const { items } = await E.cola(cat);
        return {
            colaEnPausa5: vistos,
            totalVistoSegunPantalla: { registroCapitulos: registro, detalleSerie: detalle, listaCategorias },
            interleaveS2: { antes: s2Antes.interleave_offset, despues: s2Despues.interleave_offset },
            colaTrasReanudar6: items.slice(0, 6).map(etiqueta),
        };
    },

    async C4() {
        const E = await nuevoEntorno();
        const cat = await E.crearCategoria({ startDate: dia(-9), quotas: todas(1) });
        // La meta y la cuota de cada día pasado (hoy-9 … hoy-1) antes del cambio.
        const cuotasPasado = (c) => Array.from({ length: 9 }, (_, i) => getQuotasForDate(hoyMas(i - 9), c)[nombreDia(i - 9)]);
        const c0 = await E.categoria(cat.id);
        const antes = { pasado: cuotasPasado(c0), hoy: getQuotasForDate(hoyMas(0), c0)[nombreDia(0)], ayer: getQuotasForDate(hoyMas(0), c0)[nombreDia(-1)], meta: calculateBacklog(c0, 0).targetItems };
        // Edición con el handleSave REAL de la lista de categorías. 7.4a (O1): el formulario exige
        // un límite ≥ 1, así que la edición lo lleva (no influye en cuotas ni en la meta).
        const editar = async (quotas) => {
            const A = crearAlert();
            const handleSave = instanciar(extraer(PANTALLA.categorias, 'handleSave'), {
                name: c0.name, type: 'video', startDate: c0.start_date, selectedDays: quotas, frequency: '0', seriesCount: '3',
                description: '', isEditing: true, editingId: cat.id, db: E.db, user: E.user, Alert: A.Alert, ...hojasDesdeAlert(A.Alert), setModalVisible: () => {}, fetchCategories: () => {},
            });
            await quiet(() => handleSave());
        };
        const nuevas = { ...todas(1), [nombreDia(0)]: 3, [nombreDia(-1)]: 5 };
        await editar(nuevas);
        const c1 = await E.categoria(cat.id);
        const hist = c1.quotas_history;
        const rel = (fecha) => (fecha === dia(0) ? 'hoy' : fecha === dia(-1) ? 'hoy-1' : fecha === dia(1) ? 'hoy+1' : fecha);
        await editar({ ...nuevas, [nombreDia(0)]: 4 });
        const c2 = await E.categoria(cat.id);
        return {
            pasadoIgual: JSON.stringify(cuotasPasado(c1)) === JSON.stringify(antes.pasado),
            cuotaHoy: { antes: antes.hoy, despues: getQuotasForDate(hoyMas(0), c1)[nombreDia(0)] },
            cuotaAyer: { antes: antes.pasado[8], despues: cuotasPasado(c1)[8] },
            // 7.4b: el cambio rige desde mañana; el mismo día de la semana que hoy, la próxima vez.
            cuotaHoyMas7: { antes: getQuotasForDate(hoyMas(7), c0)[nombreDia(0)], despues: getQuotasForDate(hoyMas(7), c1)[nombreDia(0)] },
            metaAntes: antes.meta, metaDespues: calculateBacklog(c1, 0).targetItems,
            historial: { registros: hist.length, primeroCierra: rel(hist[0].end_date), segundoAbre: rel(hist[1].start_date) },
            segundaEdicionMismoDia: { registros: c2.quotas_history.length, registroSinDias: c2.quotas_history.some((h) => h.end_date && h.end_date < h.start_date) },
        };
    },

    async C5(entrada) {
        const E = await nuevoEntorno();
        const cat = await E.crearCategoria({ startDate: dia(-4), quotas: todas(entrada.cuota) });
        const calc = calculateBacklog(await E.categoria(cat.id), entrada.vistos);
        return { meta: calc.targetItems, atrasoCaps: calc.backlogItems, adelantoCaps: calc.adelantoItems, adelantoDias: calc.adelantoDays, atrasoDias: calc.diffDays };
    },

    async C6() {
        const r = {};
        for (const eleccion of ['Terminado', 'En espera', 'Cancelar']) {
            const E = await nuevoEntorno();
            const cat = await E.crearCategoria({});
            await E.agregarSerie(cat, { name: 'X', temporadas: [2] });
            await E.marcar(cat, 'X');
            const alerta = await E.marcar(cat, 'X', eleccion);
            const hist = (E.ok(await E.db.getHistory(UID, cat.id), 'getHistory')).data.length;
            r[eleccion] = { alerta, estado: await E.resumen(cat, 'X', {}), hist };
        }
        const forma = (x) => ({ status: x.estado.status, T: x.estado.T, E: x.estado.E, vistos: x.estado.vistos, enCola: x.estado.enCola, historial: x.hist });
        return { alerta: r.Terminado.alerta, terminado: forma(r.Terminado), enEspera: forma(r['En espera']), cancelar: forma(r.Cancelar) };
    },

    async C7() {
        const preparar = async () => {
            const E = await nuevoEntorno();
            const cat = await E.crearCategoria({});
            await E.agregarSerie(cat, { name: 'Serie', temporadas: [20, 20, 20, 20, 20, 20] });
            const s = await E.serie(cat, 'Serie');
            // 7.4a: el historial se arma con la grilla (marcar vistos hasta 6×20 y elegir Terminado),
            // ya no con updateSeriesProgress suelto, que no escribe historial.
            await E.tocarCapitulo(cat, 'Serie', 6, 20, ['Marcar', 'Terminado']);
            return { E, cat, s };
        };
        const corto = (x) => ({ status: x.status, T: x.T, E: x.E, vistos: x.vistos });
        // a) capítulo 21 en la T6
        let { E, cat, s } = await preparar();
        const terminada = corto(await E.resumen(cat, 'Serie'));
        const sTerm = await E.serie(cat, 'Serie');
        await E.agregarSerie(cat, { name: 'Serie', temporadas: [20, 20, 20, 20, 20, 21], status: sTerm.status, T: sTerm.current_season, E: sTerm.current_episode, editar: s.id });
        const s21 = await E.serie(cat, 'Serie');
        const con21 = { ...corto(await E.resumen(cat, 'Serie')), total: s21.total_seasons, enCola: (await E.resumen(cat, 'Serie')).enCola };
        const alerta21 = await E.tocarCapitulo(cat, 'Serie', 6, 21, 'Cancelar');
        await E.tocarCapitulo(cat, 'Serie', 6, 21, 'Terminado');
        const tras21 = corto(await E.resumen(cat, 'Serie'));
        // tocar el 20 (desde el estado "Terminado en 6×20 con 21 caps")
        ({ E, cat, s } = await preparar());
        await E.agregarSerie(cat, { name: 'Serie', temporadas: [20, 20, 20, 20, 20, 21], status: 'Terminado', T: 6, E: 20, editar: s.id });
        await E.tocarCapitulo(cat, 'Serie', 6, 20, 'Desmarcar');
        const tras20 = corto(await E.resumen(cat, 'Serie'));
        const cola20 = (await E.cola(cat)).items[0];
        // b) temporada 7 nueva
        ({ E, cat, s } = await preparar());
        await E.agregarSerie(cat, { name: 'Serie', temporadas: [20, 20, 20, 20, 20, 20, 10], status: 'Terminado', T: 6, E: 20, editar: s.id });
        const s7 = await E.serie(cat, 'Serie');
        const conT7r = await E.resumen(cat, 'Serie');
        await E.tocarCapitulo(cat, 'Serie', 7, 1);
        const trasT7 = corto(await E.resumen(cat, 'Serie'));
        const colaT7 = (await E.cola(cat)).items[0];
        // 7.6b (O3): «Reanudar» → «Continuar». Sin capítulos nuevos, la hoja H6 (aquí se cancela);
        // con el 21 en la T6, sigue en T6E21; con una T7 nueva, en T7E1. Los vistos no cambian.
        ({ E, cat, s } = await preparar());
        const alertasSinNuevos = await E.reanudar(cat, 'Serie', ['Continuar', 'Cancelar']);
        const sinNuevos = { alertas: alertasSinNuevos, status: (await E.serie(cat, 'Serie')).status };
        ({ E, cat, s } = await preparar());
        await E.agregarSerie(cat, { name: 'Serie', temporadas: [20, 20, 20, 20, 20, 21], status: 'Terminado', T: 6, E: 20, editar: s.id });
        const alertas21 = await E.reanudar(cat, 'Serie', ['Continuar']);
        const continuar21 = { alertas: alertas21, ...corto(await E.resumen(cat, 'Serie')), enCola: (await E.resumen(cat, 'Serie')).enCola };
        ({ E, cat, s } = await preparar());
        await E.agregarSerie(cat, { name: 'Serie', temporadas: [20, 20, 20, 20, 20, 20, 10], status: 'Terminado', T: 6, E: 20, editar: s.id });
        const alertasT7 = await E.reanudar(cat, 'Serie', ['Continuar']);
        const continuarT7 = { alertas: alertasT7, ...corto(await E.resumen(cat, 'Serie')), enCola: (await E.resumen(cat, 'Serie')).enCola };
        return {
            terminada,
            con21: { status: con21.status, T: con21.T, E: con21.E, total: con21.total, vistos: con21.vistos, enCola: con21.enCola },
            tocarCap21: { botones: alerta21 ? alerta21.botones : [], conTerminado: tras21 },
            tocarCap20: { ...tras20, colaPrimero: cola20 ? etiqueta(cola20) : null },
            conT7: { status: conT7r.status, T: conT7r.T, E: conT7r.E, total: s7.total_seasons, vistos: conT7r.vistos, enCola: conT7r.enCola },
            tocarT7C1: { ...trasT7, colaPrimero: colaT7 ? etiqueta(colaT7) : null },
            sinNuevos,
            continuar21,
            continuarT7,
        };
    },

    async C8(entrada) {
        const E = await nuevoEntorno();
        const cat = await E.crearCategoria({ type: 'reading', startDate: dia(-2), quotas: todas(1), frequency: entrada.frecuencia });
        await E.agregarSerie(cat, { name: 'Obra', temporadas: entrada.partes, archivo: PANTALLA.detalleLectura });
        const cola = (await E.cola(cat, PANTALLA.registroLectura)).items.map(etiqueta);
        let alertaFinal = null;
        for (let i = 0; i < 4; i++) {
            const a = await E.marcar(cat, 'Obra', i === 3 ? 'Terminado' : null, { archivo: PANTALLA.registroLectura });
            if (a) alertaFinal = a;
        }
        const s = await E.serie(cat, 'Obra');
        const hl = (E.ok(await E.db.getReadingHistory(UID, cat.id), 'getReadingHistory')).data.length;
        const hv = (E.ok(await E.db.getHistory(UID, cat.id), 'getHistory')).data.length;
        const c = await E.categoria(cat.id);
        const calc = calculateBacklog(c, 4); // 4 tomos leídos
        const catN = await E.crearCategoria({ type: 'reading', startDate: dia(-8), quotas: todas(1), frequency: entrada.frecuenciaNegativa });
        const calcN = calculateBacklog(await E.categoria(catN.id), 0);
        return {
            cola,
            alertaFinal,
            final: { status: s.status, T: s.current_season, E: s.current_episode, vistos: vistosDe(s), historialLectura: hl, historialVideo: hv },
            metaFrecuencia2: { meta: calc.targetItems, atraso: calc.backlogItems, unidad: calc.unit },
            metaUnoCada3: { meta: calcN.targetItems, diasValidos: calcN.validDaysPassed },
        };
    },

    async C9() {
        const E = await nuevoEntorno();
        const editar = async (c, cambios) => {
            const datos = { name: c.name, type: c.type, startDate: c.start_date, daysOfWeek: c.days_of_week, frequency: c.frequency, seriesCount: c.series_count, description: null, ...cambios };
            E.ok(await E.db.updateEntertainmentCategory(c.id, datos), 'updateEntertainmentCategory');
            return E.categoria(c.id);
        };
        const meta = (c) => calculateBacklog(c, 0).targetItems;
        // Lectura: frecuencia
        let c = await E.crearCategoria({ type: 'reading', startDate: dia(-9), quotas: todas(1), frequency: 2 });
        let h0 = c.quotas_history.length;
        let c2 = await editar(c, { frequency: 3 });
        const lecturaFrecuencia = { metaAntes: meta(c), metaDespues: meta(c2), historialCambia: c2.quotas_history.length !== h0 };
        // Lectura: fecha de inicio
        c = await E.crearCategoria({ type: 'reading', startDate: dia(-9), quotas: todas(1), frequency: 2 });
        h0 = c.quotas_history.length;
        c2 = await editar(c, { startDate: dia(-19) });
        const lecturaInicio = { metaAntes: meta(c), metaDespues: meta(c2), historialCambia: c2.quotas_history.length !== h0 };
        // Video: fecha de inicio antes y después
        c = await E.crearCategoria({ startDate: dia(-9), quotas: todas(1) });
        c2 = await editar(c, { startDate: dia(-19) });
        const videoInicioAntes = { metaAntes: meta(c), metaDespues: meta(c2) };
        c = await E.crearCategoria({ startDate: dia(-9), quotas: todas(1) });
        c2 = await editar(c, { startDate: dia(-4) });
        const videoInicioDespues = { metaAntes: meta(c), metaDespues: meta(c2) };
        return { lecturaFrecuencia, lecturaInicio, videoInicioAntes, videoInicioDespues };
    },

    async C10() {
        const E = await nuevoEntorno();
        const cat = await E.crearCategoria({});
        // 7.6a: el inicio se valida contra la estructura (sin fila T0 ni marca de C0, no existen).
        const ra = await E.agregarSerie(cat, { name: 'A', temporadas: [3], status: 'Nueva', T: '0', E: '1' });
        const rb = await E.agregarSerie(cat, { name: 'B', temporadas: [3], status: 'Nueva', T: '1', E: '0' });
        const r = await E.agregarSerie(cat, { name: 'C', temporadas: [3], status: 'Mirando', T: '0', E: '1' });
        const lista = await E.cargarLista(cat);
        // "+ Temporada" REAL del formulario sobre una lista vacía: ¿con qué número empieza?
        // (Antes de la 7.3 se miraba el texto de handleAddSeason; ahora llama a appendSeasonRow.)
        let filas = null;
        const handleAddSeason = instanciar(extraer(PANTALLA.detalle, 'handleAddSeason'), { seasons: [], setSeasons: (v) => { filas = v; } });
        handleAddSeason();
        return {
            nuevaT0C1: { alerta: ra.mensajes[0] || null, guardada: lista.some((s) => s.name === 'A') },
            nuevaT1C0: { alerta: rb.mensajes[0] || null, guardada: lista.some((s) => s.name === 'B') },
            mirandoT0C1: { alerta: r.mensajes[0] || null, guardada: lista.some((s) => s.name === 'C') },
            temporadasDelFormulario: filas && filas.length === 1 && filas[0].number === 1 ? 'numeradas desde 1' : 'otra',
        };
    },

    async C11() {
        // a) desde Terminado
        let E = await nuevoEntorno();
        let cat = await E.crearCategoria({});
        await E.agregarSerie(cat, { name: 'R', temporadas: [3] });
        let s;
        await E.tocarCapitulo(cat, 'R', 1, 3, ['Marcar', 'Terminado']); // 7.4a: con historial
        const vA = vistosDe(await E.serie(cat, 'R'));
        await E.reiniciar(cat, 'R');
        s = await E.serie(cat, 'R');
        const desdeTerminado = { cycleOffset: s.cycle_offset, T: s.current_season, E: s.current_episode, status: s.status, vistosAntes: vA, vistosDespues: vistosDe(s), inicial: `T${s.initial_season}E${s.initial_episode}` };
        // b) empezada en T2E1 (2×2), vista hasta el final de la T2 (Mirando en T2E2 + marcar)
        E = await nuevoEntorno();
        cat = await E.crearCategoria({});
        await E.agregarSerie(cat, { name: 'M', temporadas: [2, 2], status: 'Mirando', T: '2', E: '1' });
        await E.marcar(cat, 'M');
        await E.marcar(cat, 'M', 'Terminado');
        const vB = vistosDe(await E.serie(cat, 'M'));
        await E.reiniciar(cat, 'M');
        s = await E.serie(cat, 'M');
        const cyc = s.cycle_offset;
        // 7.6a (H10): vuelve a T2E1. Paso a paso: puntero, estado y vistos tras cada acción, y la hoja
        // que sale al marcar (el último capítulo, T2E2, sigue pidiendo En espera / Terminado: C6; el
        // arnés no elige destino, así que ese capítulo queda sin marcar).
        const paso = async (accion, hoja = null) => { const x = await E.serie(cat, 'M'); return { accion, puntero: `T${x.current_season}E${x.current_episode}`, estado: x.status, vistos: vistosDe(x), hoja }; };
        const pasos = [await paso('reiniciar')];
        pasos.push(await paso('marcar', await E.marcar(cat, 'M')));
        pasos.push(await paso('marcar', await E.marcar(cat, 'M')));
        const empezadaEnT2 = { vistosAntes: vB, cycleOffset: cyc, inicial: `T${s.initial_season}E${s.initial_episode}`, pasos };
        // c) desde En espera
        E = await nuevoEntorno();
        cat = await E.crearCategoria({});
        await E.agregarSerie(cat, { name: 'W', temporadas: [3] });
        await E.tocarCapitulo(cat, 'W', 1, 3, ['Marcar', 'En espera']); // 7.4a: con historial
        const vC = vistosDe(await E.serie(cat, 'W'));
        await E.reiniciar(cat, 'W');
        s = await E.serie(cat, 'W');
        const desdeEnEspera = { vistosAntes: vC, cycleOffset: s.cycle_offset, vistosDespues: vistosDe(s) };
        return { desdeTerminado, empezadaEnT2, desdeEnEspera };
    },

    async C12() {
        const r = {};
        for (const [clave, limite] of [['sinLimite', null], ['limiteCero', 0], ['limiteDos', 2]]) {
            const E = await nuevoEntorno();
            const cat = await E.crearCategoria({ seriesCount: limite });
            const alertas = [];
            for (const n of ['A', 'B', 'C']) alertas.push(...(await E.agregarSerie(cat, { name: n, temporadas: [2] })).alertas);
            r[clave] = { guardadas: (await E.cargarLista(cat)).length, alertas: [...new Set(alertas)] };
        }
        // Formulario de categoría (SeriesAnimeScreen): cómo se guarda y se reabre series_count.
        const E = await nuevoEntorno();
        const guardarCon = async (seriesCountTexto) => {
            let id = null;
            const A = crearAlert();
            // La fachada real, solo interceptando el id creado (los métodos están en el prototipo).
            const db = Object.create(E.db);
            db.addEntertainmentCategory = async (u, data) => { const res = await E.db.addEntertainmentCategory(u, data); id = res.id; return res; };
            const handleSave = instanciar(extraer(PANTALLA.categorias, 'handleSave'), {
                name: 'F', type: 'video', startDate: dia(0), selectedDays: todas(1), frequency: '', seriesCount: seriesCountTexto,
                description: '', isEditing: false, editingId: null, db, user: E.user, Alert: A.Alert, ...hojasDesdeAlert(A.Alert), setModalVisible: () => {}, fetchCategories: () => {},
            });
            await quiet(() => handleSave());
            // 7.4a (O1): un límite inválido no guarda nada y avisa; se devuelve la alerta en su lugar.
            const error = A.registro.find((x) => x.titulo === 'Error');
            return id ? E.categoria(id) : { rechazado: error ? error.mensaje : 'sin alerta' };
        };
        const cCero = await guardarCon('0');
        const cVacio = await guardarCon('');
        const cUno = await guardarCon('1');
        // Una categoría existente con 0 (de antes de la 7.4a): cómo se reabre en el formulario.
        const cCeroExistente = await E.crearCategoria({ seriesCount: 0 });
        let mostrado = null;
        const noop = () => {};
        const openModal = instanciar(extraer(PANTALLA.categorias, 'openModal'), {
            setIsEditing: noop, setEditingId: noop, setName: noop, setType: noop, setStartDate: noop, getLocalDateString, console,
            setSelectedDays: noop, setFrequency: noop, setSeriesCount: (v) => { mostrado = v; }, setDescription: noop, setModalVisible: noop, setStartDateLocked: noop,
        });
        openModal(cCeroExistente);
        return { ...r, formularioCategoria: { cero: cCero.rechazado ?? 'guardado', vacio: cVacio.rechazado ?? 'guardado', unoSeGuardaComo: cUno.series_count, ceroExistenteAlReabrirSeMuestra: mostrado } };
    },

    async C13() {
        const E = await nuevoEntorno();
        E.ok(await E.db.addBacklogItem(UID, { type: 'series', title: 'Pendiente X' }), 'addBacklogItem');
        const ciclo = [];
        const estado = async (titulo = 'Pendiente X') => (E.ok(await E.db.getBacklogItems(UID, 'series', 'Total'), 'getBacklogItems')).data.find((b) => b.title === titulo);
        const tocarBoton = async (item) => {
            const A = crearAlert();
            A.elegir('Terminado'); // corrección de la 7.5 (D6): pasar a Terminado se confirma en una hoja
            const handleUpdateStatus = instanciar(extraer(PANTALLA.pendiente, 'handleUpdateStatus'), { db: E.db, loadItems: () => {}, ...hojasDesdeAlert(A.Alert) });
            await quiet(() => handleUpdateStatus(item));
            return A.registro.map((a) => a.titulo);
        };
        ciclo.push((await estado()).status);
        for (let i = 0; i < 3; i++) {
            await tocarBoton(await estado());
            ciclo.push((await estado()).status);
        }
        // Fase 7.5: la serie se crea "De Pendiente" con un título en estado Pendiente.
        E.ok(await E.db.addBacklogItem(UID, { type: 'series', title: 'Pendiente Y' }), 'addBacklogItem');
        const cat = await E.crearCategoria({});
        const y = await estado('Pendiente Y');
        const antes = (E.ok(await E.db.getBacklogItems(UID, 'series', 'Total'), 'getBacklogItems')).data.length;
        await E.agregarSerie(cat, { name: 'Pendiente Y', temporadas: [2], link: { mode: 'pendiente', backlogId: y.id, title: y.title } });
        const filas = (E.ok(await E.db.getBacklogItems(UID, 'series', 'Total'), 'getBacklogItems')).data.length;
        const vinculado = await estado('Pendiente Y');
        const alertas = await tocarBoton(vinculado);
        const despues = await estado('Pendiente Y');
        return {
            cicloEstados: ciclo, filasBacklogTrasCrearSerie: filas - antes, seriesTrasCambiarBacklog: (await E.cargarLista(cat)).length,
            statusSerieSinCambio: (await E.serie(cat, 'Pendiente Y')).status,
            vinculado: {
                estadoTitulo: vinculado.status,
                etiqueta: motorVinculo.linkLabel({ seriesStatus: vinculado.linked_series_status, categoryName: vinculado.linked_category_name }),
                botonCambiaEstado: despues.status !== vinculado.status,
                aviso: alertas[0] || null,
            },
        };
    },

    async C14() {
        const E = await nuevoEntorno();
        const meta = async (id) => calculateBacklog(await E.categoria(id), 0).targetItems;
        const a = await E.crearCategoria({ startDate: dia(-6), quotas: todas(1) });
        const metaSinPausa = await meta(a.id);
        E.ok(await E.db.pauseCategory(a.id, dia(-3)), 'pauseCategory');
        E.ok(await E.db.resumeCategory(a.id, dia(-2)), 'resumeCategory');
        const metaConPausa = await meta(a.id);
        // Mismo día: la pantalla pausa con fecha de hoy y reanuda con fecha de AYER.
        const b = await E.crearCategoria({ startDate: dia(-6), quotas: todas(1) });
        const metaAntes = await meta(b.id);
        E.ok(await E.db.pauseCategory(b.id, dia(0)), 'pauseCategory');
        E.ok(await E.db.resumeCategory(b.id, dia(-1)), 'resumeCategory');
        const pausas = (E.ok(await E.db.getCategoryPauses(b.id), 'getCategoryPauses')).pauses;
        return { metaSinPausa, metaConPausa, mismoDia: { metaAntes, metaDespues: await meta(b.id), pausaFinAntesDeInicio: pausas.some((p) => p.pause_end && p.pause_end < p.pause_start), pausasVivas: pausas.length } };
    },
};

// =============================================================================================
// 5. EJECUCIÓN
// =============================================================================================
let failures = 0;
const check = (name, ok, detail = '') => {
    console.log(`${ok ? 'OK  ' : 'FALLA'} ${name}${detail ? ` — ${detail}` : ''}`);
    if (!ok) failures++;
};
const descubierto = {};
for (const caso of CASOS) {
    console.log(`\n== ${caso.id}. ${caso.titulo} ==`);
    let resultado;
    try {
        resultado = await ESCENARIOS[caso.id](caso.entrada);
    } catch (e) {
        check(`${caso.id}: el escenario se ejecuta`, false, e.message);
        continue;
    }
    descubierto[caso.id] = resultado;
    const igual = JSON.stringify(resultado) === JSON.stringify(caso.actual);
    check(`${caso.id}: comportamiento actual: ${caso.comportamiento}`, igual,
        igual ? '' : `difiere del oráculo — obtenido ${JSON.stringify(resultado)}`);
}

console.log('\n== Funciones extraídas de las pantallas (archivo:línea · closures/imports · db) ==');
for (const e of extraidas) {
    console.log(`     ${e.archivo}:${e.linea} ${e.nombre} · libres: ${e.libres.join(', ') || '—'} · db: ${e.dbMetodos.join(', ') || '—'}`);
}
check(`extracción con @babel/parser: ${extraidas.length} funciones, todas con sus dependencias provistas`, extraidas.length > 0);
// Pruebas negativas del mecanismo: el error dice archivo, nombre y (si existe) línea.
const errorDe = (fn) => { try { fn(); return null; } catch (e) { return e.message; } };
const noExiste = errorDe(() => extraer(PANTALLA.detalle, 'funcionQueNoExiste'));
check('extracción: una función inexistente falla con archivo y nombre', !!noExiste && noExiste.includes(PANTALLA.detalle) && noExiste.includes('funcionQueNoExiste'), noExiste || '');
const sinDep = errorDe(() => instanciar(extraer(PANTALLA.detalle, 'handleTogglePauseSeries'), { db: null, fetchSeries: null }));
check('extracción: una dependencia no provista falla con archivo:línea, nombre y la dependencia', !!sinDep && /SeriesDetailScreen\.js:\d+ "handleTogglePauseSeries".*originalList/.test(sinDep), sinDep || '');

if (DESCUBRIR) console.log(`\n--descubrir\n${JSON.stringify(descubierto, null, 1)}`);
try { rmSync(WORK, { recursive: true, force: true }); } catch { /* el shim puede tener archivos abiertos */ }
console.log(failures === 0 ? '\nTODAS LAS PRUEBAS DE LA FASE 7.2 PASARON.' : `\n${failures} prueba(s) fallaron.`);
process.exit(failures === 0 ? 0 : 1);
