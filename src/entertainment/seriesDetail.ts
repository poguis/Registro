import { getAbsoluteEpisodeCount, getBlockSizeForDate, getLocalDateString } from '../services/backlogUtils';
import { blockK, blockStartOffset, currentRound, episodesInRange, isBefore, nextEpisode, pointerOf, statusAfterUnmark, watchedCount, type Bloque, type EpisodeRef } from './queue';
import { defaultStart, isValidEpisode, startLocked, startOf, structureFromRows } from './start';
import { checkStructureLocks, structureLocks, type StructureLocks } from './structureLocks';
// 7.6a: las funciones del punto de inicio también se exponen aquí (las pantallas de detalle importan
// este módulo y los arneses de prueba ya lo inyectan entero).
export {
    structureFromRows, isValidEpisode, defaultStart, startOf, isBeforeStart, startLocked, chapterNumbers, chapterCellState, progressFromStart,
} from './start';
// 7.6b: «Reanudar» (Continuar / Volver a ver), con el mismo criterio de reexportación.
export {
    canResume, decideContinue, defaultRewatchStart, decideRewatch, resumePlacement, canUnmarkFromRegistry,
} from './resume';
// Corrección O17 de la 7.6b (H20–H23): bloqueos de la estructura de una serie con vistos.
export {
    structureLocks, seasonEditState, episodeZeroLocked, seasonZeroLocked, canRemoveLastSeason, checkStructureLocks,
} from './structureLocks';

// Decisiones puras del detalle de una categoría, compartidas por SeriesDetailScreen (video) y
// ReadingDetailScreen (lectura). Sin React, SQLite, Alert ni db; la fecha entra como parámetro.
// Los textos de las alertas siguen en cada pantalla.
//
// Fase 7.3: comportamiento idéntico a d55b5e1. Fase 7.4a (cambios a propósito):
// - ciclo (C2): una serie nueva o una pausada que se reanuda entra al final del ciclo actual;
// - la grilla "marca vistos hasta aquí" (adelante) o desmarca (atrás) con filas de historial (R7);
// - el límite de series activas: NULL/0 = sin límite, y editar nunca se bloquea (O1, R2).

type Row = Record<string, any>;

// Estados que ocupan un lugar en "Viendo" y cuentan para el límite (series_count).
export const ACTIVE_STATUSES = ['Nueva', 'Mirando', 'Pausado'];
const isActive = (s: Row) => s.status === 'Nueva' || s.status === 'Mirando' || s.status === 'Pausado';
const isClosed = (status: string) => status === 'En espera' || status === 'Terminado';

// Pestañas: "Viendo" = activas; el resto, por estado exacto.
export function filterSeriesByTab(list: Row[], tab: string): Row[] {
    if (tab === 'Viendo') return list.filter(isActive);
    return list.filter((s) => s.status === tab);
}

// ↑ / ↓ en "Viendo": devuelve la lista reordenada (la pantalla escribe sort_order = posición + 1)
// o null si no hay nada que hacer (otra pestaña, primera fila al subir, última al bajar).
export function reorderActive(filtered: Row[], index: number, direction: 'up' | 'down', tab: string): Row[] | null {
    if (direction === 'up') {
        if (tab !== 'Viendo' || index === 0) return null;
    } else if (tab !== 'Viendo' || index === filtered.length - 1) return null;
    const newList = [...filtered];
    const [movedItem] = newList.splice(index, 1);
    newList.splice(direction === 'up' ? index - 1 : index + 1, 0, movedItem);
    return newList;
}

export type SeriesFormError = 'nombre' | 'temporadaVista' | 'temporadaMinimo' | 'temporadaVacia' | 'unidades' | 'inicioInexistente' | 'inicioBloqueado' | 'punteroInexistente';

// Validación del formulario de serie/obra. La pantalla traduce el código a su texto (con `ref`,
// el capítulo en cuestión, cuando lo hay).
// O4 (7.4a): cada temporada/parte necesita al menos 1 capítulo/tomo (una fila vacía, 0 o no
// numérica se rechaza), también la T0 (7.6a: no hay temporadas con solo el capítulo 0); 'unidades'
// queda para una lista sin temporadas numeradas.
// 7.6a (H2, H4): currentSeason / currentEpisode son el punto de inicio elegido en el panel
// «Empieza en». Sin vistos tiene que existir en la estructura ('inicioInexistente'); con vistos el
// inicio no se cambia, pero la estructura no puede dejar fuera el inicio guardado
// ('inicioBloqueado') ni el puntero ('punteroInexistente'). Reemplaza la validación de «Progreso
// Actual» (numeros / temporadaRango / capituloRango), que solo valía con estado Mirando.
// Corrección O17 (H21–H23): con `locks` (la serie guardada tiene vistos), antes que todo lo demás
// salvo el nombre: 'temporadaVista' (una temporada ya vista cambió) y 'temporadaMinimo' (la temporada
// del puntero por debajo del capítulo del puntero; va antes de 'temporadaVacia' para que un campo
// vaciado muestre el mínimo). Los códigos de la 7.6a quedan como defensa ante datos raros.
export function validateSeriesForm(form: {
    name: string; seasons: Row[]; status: string; currentSeason: any; currentEpisode: any;
    startLocked?: boolean; start?: EpisodeRef | null; pointer?: EpisodeRef | null; locks?: StructureLocks | null;
}): { error: SeriesFormError; ref?: EpisodeRef } | { validSeasons: Row[] } {
    const { name, seasons, currentSeason, currentEpisode } = form;
    if (!name.trim()) return { error: 'nombre' };
    const bloqueo = checkStructureLocks(form.locks || null, seasons);
    if (bloqueo) return bloqueo;
    if (seasons.some((s) => !(parseInt(s.episodes) >= 1))) return { error: 'temporadaVacia' };
    const validSeasons = seasons.filter((s) => parseInt(s.episodes) > 0);
    if (!validSeasons.some((s) => Number(s.number) >= 1)) return { error: 'unidades' };
    const structure = structureFromRows(validSeasons);
    if (!form.startLocked) {
        const start = { season: parseInt(currentSeason), episode: parseInt(currentEpisode) };
        if (!isValidEpisode(structure, start)) return { error: 'inicioInexistente', ref: start };
    } else {
        if (form.start && !isValidEpisode(structure, form.start)) return { error: 'inicioBloqueado', ref: form.start };
        if (form.pointer && !isValidEpisode(structure, form.pointer)) return { error: 'punteroInexistente', ref: form.pointer };
    }
    return { validSeasons };
}

// Contexto del punto de inicio para el formulario (7.6a, H4): al crear (sin serie) se puede elegir;
// al editar, solo si la serie no tiene vistos. Con vistos se validan el inicio y el puntero guardados.
// Corrección O17: `locks` = los bloqueos de la estructura de la serie guardada (null al crear o sin
// vistos); handleSave los pasa a validateSeriesForm con el mismo `...ctx` y el JSX los usa para
// los campos, las chips y «− Temporada» (sin estado nuevo).
export function formStartContext(editingSeries: Row | null | undefined): { startLocked: boolean; start: EpisodeRef | null; pointer: EpisodeRef | null; locks: StructureLocks | null } {
    if (!editingSeries) return { startLocked: false, start: null, pointer: null, locks: null };
    const locked = startLocked(editingSeries);
    return { startLocked: locked, start: locked ? startOf(editingSeries) : null, pointer: locked ? pointerOf(editingSeries) : null, locks: structureLocks(editingSeries) };
}

// Panel «Empieza en» al cambiar las temporadas del formulario (7.6a; desvío de H2: sin un estado
// "inicio elegido", para no sumar un setter a las funciones que extraen los arneses de prueba):
//   - inicio libre (sin vistos): si el inicio elegido deja de existir (se quitó la T0, el capítulo 0
//     o capítulos), pasa al inicio por defecto (T1 C1); si sigue existiendo, no cambia (también si
//     el usuario lo eligió);
//   - inicio bloqueado (con vistos, H4): nunca cambia; quitar su temporada o capítulo da
//     'inicioBloqueado' al guardar;
//   - sin ninguna temporada con capítulos no hay inicio por defecto: no cambia, y handleSave valida
//     'inicioInexistente' como defensa.
// Devuelve el inicio nuevo o null (sin cambios).
export function startAfterStructureChange(rows: Row[], current: { season: any; episode: any }, locked: boolean): EpisodeRef | null {
    if (locked) return null;
    const structure = structureFromRows(rows);
    if (isValidEpisode(structure, { season: Number(current.season), episode: Number(current.episode) })) return null;
    return defaultStart(structure);
}

// Etiqueta de un capítulo para los textos de la pantalla (7.6a): «T1 · C1» en video.
// 7.7a1 (D2, D3): en lectura no hay tomos ni partes: «Capítulo 23». Una obra con estructura vieja
// (varias filas o la fila 0, solo de datos de antes) se nombra por sección: «Sección 2 · Capítulo 3».
export const episodeLabel = (ref: EpisodeRef, reading = false): string => {
    if (!reading) return `T${ref.season} · C${ref.episode}`;
    return ref.season === 1 ? `Capítulo ${ref.episode}` : `Sección ${ref.season} · Capítulo ${ref.episode}`;
};
// 7.7a1: el mismo capítulo de lectura dentro de una frase: «capítulo 23» (estructura vieja: «capítulo
// 3 de la sección 2»).
export const readingChapterPhrase = (ref: EpisodeRef): string =>
    (ref.season === 1 ? `capítulo ${ref.episode}` : `capítulo ${ref.episode} de la sección ${ref.season}`);
// 7.7a1 (P2): etiqueta corta de lectura para «¿Marcar N capítulos… (3 → 5)?» («2·3» en una vieja).
export const readingShortLabel = (ref: EpisodeRef, conSeccion = ref.season !== 1): string =>
    (conSeccion ? `${ref.season}·${ref.episode}` : `${ref.episode}`);
// El rango de esa pregunta: si una punta no es de la sección 1, las dos llevan su sección («1·2 → 2·1»),
// para no mezclar «2 → 2·1».
export const readingShortRange = (from: EpisodeRef, to: EpisodeRef): string => {
    const conSeccion = from.season !== 1 || to.season !== 1;
    return `${readingShortLabel(from, conSeccion)} → ${readingShortLabel(to, conSeccion)}`;
};
// 7.7a1 (defensa de D2): ¿las filas del formulario (o de la obra) NO son una sola lista de capítulos?
// Una obra de lectura es UNA fila con número 1; varias filas o la fila 0 solo llegan de datos viejos:
// el formulario las muestra de solo lectura y las guarda tal cual (sin perder filas).
export const isLegacyReadingStructure = (rows: Row[] | null | undefined): boolean => {
    const list = rows || [];
    return list.length !== 1 || Number(list[0].number ?? list[0].season_number) !== 1;
};

// Límite de series activas de la categoría (O1): un entero ≥ 1. NULL, 0 o un valor no válido
// (categorías viejas) = sin límite hasta que se edite la categoría.
export function activeLimit(category: Row): number | null {
    const limit = category ? category.series_count : null;
    return Number.isInteger(limit) && limit >= 1 ? limit : null;
}

// ¿Guardar la serie supera el límite? Editar una serie existente nunca se bloquea.
export function isActiveLimitReached(args: { originalList: Row[]; status: string; isEditing: boolean; editingSeriesId?: any; category: Row }): boolean {
    const { originalList, status, isEditing, category } = args;
    if (isEditing) return false;
    const limit = activeLimit(category);
    if (limit === null) return false;
    const willBeActive = status === 'Nueva' || status === 'Mirando' || status === 'Pausado';
    return willBeActive && originalList.filter(isActive).length >= limit;
}

// Botón "Agregar": con el límite alcanzado, el aviso sale ANTES de abrir el formulario (O1).
export function canAddSeries(originalList: Row[], category: Row): { ok: true } | { ok: false; limit: number } {
    const limit = activeLimit(category);
    if (limit !== null && originalList.filter(isActive).length >= limit) return { ok: false, limit };
    return { ok: true };
}

// Datos a guardar. Al crear (no al editar) agrega sort_order (activas + 1; el repositorio usa
// MAX + 1, R9) e interleave_offset = ciclo actual: la serie nueva (0 vistos) entra al final de
// la vuelta en curso (C2).
// 7.6a (H2–H4): sin vistos, el puntero y el inicio de la vuelta (initial_*) quedan en el punto de
// inicio elegido; con vistos (`startLocked`) no se escriben ni el puntero (se mueve con la grilla) ni
// el inicio. Cada temporada lleva su marca de capítulo 0.
// 7.7a2 (solo lectura, con `bloque`): al crear, interleave_offset = r0·K (bloque completo al final de
// la vuelta en curso, D10) y read_whole del interruptor. Al editar, read_whole y, si cambió y la obra
// GUARDADA (`saved`, de originalList) tiene leídos, el ajuste de N1: interleave_offset ± leídos, para
// que su siguiente capítulo quede en la misma vuelta. Sin leídos no se escribe interleave_offset.
// Sin `bloque` (video), lo de siempre.
export function buildSeriesSave(args: {
    category: Row; name: string; description: string; status: string; currentSeason: any; currentEpisode: any;
    validSeasons: Row[]; isEditing: boolean; originalList: Row[]; startLocked?: boolean;
    bloque?: Bloque | null; readWhole?: boolean; saved?: Row | null;
}): { seriesData: Row; seasonsData: Row[] } {
    const { category, name, description, status, currentSeason, currentEpisode, validSeasons, isEditing, originalList } = args;
    const seriesData: Row = {
        category_id: category.id,
        name,
        description,
        status,
        total_seasons: validSeasons.length,
    };
    if (!args.startLocked) {
        seriesData.current_season = parseInt(currentSeason);
        seriesData.current_episode = parseInt(currentEpisode);
        seriesData.initial_season = seriesData.current_season;
        seriesData.initial_episode = seriesData.current_episode;
    }
    const seasonsData = validSeasons.map((s) => ({
        season_number: Number(s.number),
        episode_count: parseInt(s.episodes),
        has_episode_zero: s.zero ? 1 : 0,
    }));
    const lectura = !!(args.bloque && args.bloque.lectura);
    if (!isEditing) {
        seriesData.sort_order = originalList.filter(isActive).length + 1;
        seriesData.interleave_offset = (currentRound(originalList, args.bloque) ?? 0) * blockK(args.bloque);
        if (lectura) seriesData.read_whole = args.readWhole ? 1 : 0;
    } else if (lectura) {
        const nuevo = args.readWhole ? 1 : 0;
        seriesData.read_whole = nuevo;
        const saved = args.saved;
        const antes = saved && Number(saved.read_whole) === 1 ? 1 : 0;
        const leidos = saved ? watchedCount(saved) : 0;
        if (saved && nuevo !== antes && leidos > 0) {
            seriesData.interleave_offset = (saved.interleave_offset || 0) + (nuevo ? leidos : -leidos);
        }
    }
    return { seriesData, seasonsData };
}

// 7.7a2 (D9, N2): el interruptor «Leer completa» se ofrece si el total de capítulos (contando el
// Capítulo 0) supera la K guardada en la categoría. Acepta filas del formulario ({ episodes, zero }) o
// de la obra ({ episode_count, has_episode_zero }).
export const categoryBlockSize = (category: Row | null | undefined): number => {
    const n = Number(category && category.block_size);
    return Number.isInteger(n) && n >= 1 && n <= 99 ? n : 1;
};
export function totalChapters(rows: Row[] | null | undefined): number {
    return (rows || []).reduce((acc, r) => {
        const n = parseInt(r.episodes ?? r.episode_count, 10);
        return acc + (Number.isFinite(n) && n > 0 ? n : 0) + (r.zero || Number(r.has_episode_zero) === 1 ? 1 : 0);
    }, 0);
}
export const canReadWhole = (rows: Row[] | null | undefined, kCategoria: number): boolean => totalChapters(rows) > kCategoria;

// 7.7a2 (D8): el bloque de lectura de HOY (la K del período que cubre la fecha; la pantalla pasa la
// fecha, aquí no se lee el reloj).
export const readingBlock = (category: Row | null | undefined, date: Date): Bloque =>
    ({ k: getBlockSizeForDate(date, category), lectura: true });

// Filas de temporadas del formulario: { number, episodes, zero }, numeradas desde 1; la temporada 0
// (7.6a, «Temporada 0 (especiales)») es una fila number 0 que va siempre primera. La nueva toma el
// número siguiente al más alto (sin T0, igual que antes: largo + 1).
export const appendSeasonRow = (seasons: Row[]): Row[] =>
    [...seasons, { number: seasons.reduce((m, s) => Math.max(m, Number(s.number) || 0), 0) + 1, episodes: '' }];
// Quita la última temporada numerada (nunca la T0, que se quita con su opción, P6). null = no se
// puede quitar (debe quedar al menos una numerada).
export function removeSeasonRow(seasons: Row[]): Row[] | null {
    if (seasons.filter((s) => Number(s.number) >= 1).length <= 1) return null;
    let idx = -1;
    seasons.forEach((s, i) => { if (Number(s.number) >= 1) idx = i; });
    return seasons.filter((_, i) => i !== idx);
}
// «Temporada 0 (especiales)»: la agrega primera (vacía) o la quita.
export const toggleSeasonZero = (seasons: Row[]): Row[] =>
    (seasons.some((s) => Number(s.number) === 0)
        ? seasons.filter((s) => Number(s.number) !== 0)
        : [{ number: 0, episodes: '', zero: false }, ...seasons]);
// «Capítulo 0» de una temporada (por número).
export const toggleEpisodeZero = (seasons: Row[], number: number): Row[] =>
    seasons.map((s) => (Number(s.number) === number ? { ...s, zero: !s.zero } : s));

export type ChapterTapPlan =
    | { kind: 'forward'; episodes: EpisodeRef[]; pointer: EpisodeRef; isFinal: boolean; status: string; reopens: boolean }
    | { kind: 'backward'; episodes: EpisodeRef[]; pointer: EpisodeRef; status: string }
    | { kind: 'antes'; start: EpisodeRef }
    | { kind: 'demasiados'; limite: number }
    | { kind: 'none' };

// Tope de capítulos de un solo toque en la grilla: el de episodesInRange (queue.ts, que corta ahí).
export const MAX_CHAPTERS_PER_TAP = 2000;
const sameRef = (a: EpisodeRef | undefined, b: EpisodeRef | null) => !!a && !!b && a.season === b.season && a.episode === b.episode;
// ¿episodesInRange cortó antes de llegar a `to`? (devolvió el tope y el último no es `to`).
const truncated = (episodes: EpisodeRef[], to: EpisodeRef | null) =>
    episodes.length >= MAX_CHAPTERS_PER_TAP && !sameRef(episodes[episodes.length - 1], to);

// Toque en la grilla de progreso (R7). "Siguiente" = el primer capítulo NO visto: el puntero en
// estado abierto; en En espera/Terminado, el capítulo después del puntero (el puntero es el
// último visto). Tocar el siguiente o uno posterior marca vistos desde el siguiente hasta el
// tocado (ambos incluidos); si el tocado es el último, la pantalla pregunta En espera /
// Terminado y el puntero queda en él. Tocar uno anterior desmarca desde el tocado hasta el
// anterior al siguiente; el puntero queda en el tocado y una serie cerrada vuelve a Mirando.
// 7.6a (H3): tocar un capítulo anterior al inicio de la vuelta no cambia nada ('antes', la pantalla
// avisa); por eso desmarcar nunca pasa del inicio (protege las filas de vueltas anteriores, 7.6b).
// 7.6b (P2): `reopens` = hacia adelante desde En espera / Terminado sin llegar al último (la serie
// vuelve a Mirando): la pantalla la trata como «Continuar» (límite H9 y colocación H8). Si llega al
// último y se elige En espera o Terminado, no vuelve a la cola y no se coloca.
// 7.7a1 (D5): un rango de más de MAX_CHAPTERS_PER_TAP capítulos ya no se trunca en silencio (antes se
// marcaban 2000 y el puntero quedaba más allá de lo marcado): da 'demasiados' y la pantalla avisa
// sin escribir nada. Vale para video y lectura.
export function planChapterTap(series: Row, sNum: number, eNum: number): ChapterTapPlan {
    const start = startOf(series);
    const tapped: EpisodeRef = { season: sNum, episode: eNum };
    if (isBefore(tapped, start)) return { kind: 'antes', start };
    const p = pointerOf(series);
    const pointer: EpisodeRef = isBefore(p, start) ? start : p;
    const closed = isClosed(series.status);
    const next: EpisodeRef | null = closed ? nextEpisode(series, pointer.season, pointer.episode) : pointer;
    if (next && !isBefore(tapped, next)) {
        const episodes = episodesInRange(series, next, tapped);
        if (truncated(episodes, tapped)) return { kind: 'demasiados', limite: MAX_CHAPTERS_PER_TAP };
        if (episodes.length === 0) return { kind: 'none' };
        const after = nextEpisode(series, sNum, eNum);
        return after
            ? { kind: 'forward', episodes, pointer: after, isFinal: false, status: 'Mirando', reopens: closed }
            : { kind: 'forward', episodes, pointer: tapped, isFinal: true, status: 'Mirando', reopens: false };
    }
    // Hacia atrás: hasta el anterior al siguiente (si no hay siguiente, hasta el puntero incluido).
    let episodes = episodesInRange(series, tapped, next || pointer);
    // El rango llega hasta el siguiente (que no se desmarca): si el corte cae justo antes de él, son
    // exactamente MAX_CHAPTERS_PER_TAP para desmarcar y se permite.
    const ultimoAtras = episodes[episodes.length - 1];
    const justoAntes = !!next && !!ultimoAtras && sameRef(nextEpisode(series, ultimoAtras.season, ultimoAtras.episode) || undefined, next);
    if (truncated(episodes, next || pointer) && !justoAntes) return { kind: 'demasiados', limite: MAX_CHAPTERS_PER_TAP };
    if (next && episodes.length && !isBefore(episodes[episodes.length - 1], next)) episodes = episodes.slice(0, -1);
    if (episodes.length === 0) return { kind: 'none' };
    return { kind: 'backward', episodes, pointer: tapped, status: statusAfterUnmark(series.status) || series.status };
}

// Valor que "Reiniciar" sigue escribiendo en cycle_offset (columna que ya no cuenta, 7.4a).
// 7.6a: el inicio es el de la vuelta actual (initial_* reales, también T0 / C0).
export function restartWatchedCount(series: Row): number {
    const start = startOf(series);
    const currentAbsolute = getAbsoluteEpisodeCount(series, series.current_season, series.current_episode);
    const initialAbsolute = getAbsoluteEpisodeCount(series, start.season, start.episode);
    let watchedInThisCycle = Math.max(0, currentAbsolute - initialAbsolute);
    if (series.status === 'Terminado') watchedInThisCycle += 1;
    return watchedInThisCycle;
}

// Vistos de la lista (historial): la suma de todas las series, incluidas pausadas y cerradas (R1).
export const seriesWatchedTotal = (list: Row[]): number => list.reduce((a, s) => a + watchedCount(s), 0);

export type TogglePauseDecision =
    | { action: 'resume'; status: 'Mirando'; interleaveOffset: number }
    | { action: 'pause'; status: 'Pausado' }
    | { action: 'none' };

// ⏸/▶ de una serie. Al reanudar (E3, opción B tras la prueba de la 7.4a) entra en la vuelta en
// curso con su propio progreso, interleave_offset = r0 − vistos (puede ser negativo), y CONSERVA
// su sort_order: dentro de esa vuelta sale en la posición que siempre tuvo y no baja en "Viendo"
// (solo las series nuevas van al final). Si no hay otras series en la cola, el offset no cambia.
// 7.7a2 (D10, T5): en lectura (`bloque`) entra con un bloque completo (blockStartOffset) y conserva su
// sort_order. Sin `bloque`, r0 − vistos (lo de siempre).
export function decideTogglePause(series: Row, originalList: Row[], bloque?: Bloque | null): TogglePauseDecision {
    if (series.status === 'Pausado') {
        const others = originalList.filter((s) => s.id !== series.id);
        const r0 = currentRound(others, bloque);
        const interleaveOffset = r0 === null ? (series.interleave_offset || 0) : blockStartOffset(series, r0, bloque);
        return { action: 'resume', status: 'Mirando', interleaveOffset };
    }
    if (series.status === 'Mirando' || series.status === 'Nueva') return { action: 'pause', status: 'Pausado' };
    return { action: 'none' };
}

// Pausa de la categoría: se pausa con fecha de hoy y se reanuda con fecha de ayer.
// `today` lo pasa la pantalla (aquí no se lee el reloj).
export function categoryPauseDates(today: Date): { pauseDate: string; resumeDate: string } {
    const yesterday = new Date(today.getTime());
    yesterday.setDate(yesterday.getDate() - 1);
    return { pauseDate: getLocalDateString(today), resumeDate: getLocalDateString(yesterday) };
}
