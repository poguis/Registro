import { getConnection, type Row } from '../db/connection';
import { insertRow, updateRow, reviveRow, softDelete, softDeleteWhere, ownerOf } from './rows';
import { addHistoryRows, removeLatestHistoryRows, latestHistoryRowId, removeHistoryRowById, type HistoryKind } from './history';
import { titleStatusFor, reconcileInput, isCompatible, checkSubtype, type NewTitle } from '../../entertainment/link';
import { snapshotOf, undoCheck, type MarkUndo } from '../../entertainment/undo';
import { checkExterno, columnasExternas } from '../../entertainment/externalSearch';

// Series (video y lectura) y sus temporadas.

const db = () => getConnection();

// ---------------------------------------------------------------- punto único (Fase 7.5)
// Toda escritura de la tabla series pasa por insertSeriesRow / updateSeriesRow (y el borrado por
// deleteSeriesRows). Si cambia el estado (o nace una serie vinculada), el título de Pendiente
// vinculado se recalcula en la MISMA transacción (reflectLinkedBacklogStatus). scripts/probar-fase7-5
// lo comprueba de forma estática: ninguna otra función escribe series ni el status/title/borrado
// de backlog.

// Única escritura del estado de un título vinculado (la llaman solo reflectLinkedBacklogStatus,
// releaseLinkedTitles y reconcileLinkedTitles; la comprobación estática de probar-fase7-5 lo exige).
async function writeBacklogStatus(backlogId: string, status: string): Promise<boolean> {
    return updateRow('backlog', backlogId, { status });
}

// Estado de Pendiente del título según TODAS sus series vinculadas (titleStatusFor: con vivas,
// Mirando/Terminado; sin vivas y con alguna borrada, de Mirando a Pendiente). Escribe solo si
// cambia. Un título borrado o que aún no llegó por la sync no se toca. Devuelve si escribió.
export async function reflectLinkedBacklogStatus(backlogId: string | null | undefined): Promise<boolean> {
    if (!backlogId) return false;
    const title = await db().getFirstAsync<Row>('SELECT id, status FROM backlog WHERE id = ? AND deleted_at IS NULL', [backlogId]);
    if (!title) return false;
    const linked = await db().getAllAsync<Row>('SELECT status, deleted_at FROM series WHERE backlog_id = ?', [backlogId]);
    const next = titleStatusFor({
        current: title.status,
        liveStatuses: linked.filter((s) => !s.deleted_at).map((s) => s.status),
        deletedLinked: linked.filter((s) => s.deleted_at).length,
    });
    return next ? writeBacklogStatus(backlogId, next) : false;
}

// D5 (corrección de la 7.5): al borrar una categoría, los títulos de sus series vinculadas vuelven
// a Pendiente, sin vínculo (desde Mirando o Terminado), si no les queda ninguna serie viva. Una
// consulta para todos; escribe solo los que cambian. Devuelve cuántos escribió.
// Fase 7.7b1 (P5): con `conservarTerminado`, un título en Terminado se queda en Terminado (borrar la
// categoría de Películas: las vistas no vuelven a Pendiente).
export async function releaseLinkedTitles(backlogIds: string[], opciones: { conservarTerminado?: boolean } = {}): Promise<number> {
    const ids = [...new Set((backlogIds || []).filter(Boolean))];
    if (ids.length === 0) return 0;
    const rows = await db().getAllAsync<Row>(
        `SELECT b.id, b.status,
                (SELECT COUNT(*) FROM series s WHERE s.backlog_id = b.id AND s.deleted_at IS NULL) AS vivas
         FROM backlog b WHERE b.id IN (${ids.map(() => '?').join(', ')}) AND b.deleted_at IS NULL`,
        ids
    );
    let n = 0;
    for (const t of rows) {
        if (t.vivas !== 0 || t.status === 'Pendiente') continue;
        if (opciones.conservarTerminado && t.status === 'Terminado') continue;
        if (await writeBacklogStatus(t.id, 'Pendiente')) n++;
    }
    return n;
}

// D4: el nombre de la serie y el título de Pendiente vinculado se mantienen iguales.
export async function setLinkedBacklogTitle(backlogId: string | null | undefined, title: string): Promise<boolean> {
    if (!backlogId) return false;
    const row = await db().getFirstAsync<Row>('SELECT title FROM backlog WHERE id = ? AND deleted_at IS NULL', [backlogId]);
    if (!row || row.title === title) return false;
    return updateRow('backlog', backlogId, { title });
}

// Título nuevo creado desde Series/Lectura (D8): nace en Pendiente y la serie lo pasa a Mirando
// (o Terminado) al insertarse (insertSeriesRow → reflectLinkedBacklogStatus).
// Fase 7.8a: con newTitle.externo (resultado de «Buscar en internet»), escribe además las 4 columnas
// en el mismo insertRow (validadas con checkExterno, como en Pendiente); sin él, la fila es la de antes.
async function insertLinkedBacklogTitle(userId: string, title: string, newTitle: NewTitle): Promise<string> {
    if (!checkSubtype(newTitle.type, newTitle.subtype)) throw new Error('Subtipo de lectura no válido');
    const externo = checkExterno(newTitle.type, newTitle.subtype, newTitle.externo);
    return insertRow('backlog', userId, {
        type: newTitle.type, title, status: 'Pendiente', year: null, format: '24 min',
        start_year: newTitle.start_year ?? null, end_year: null, franchise: 'Otros', subtype: newTitle.subtype ?? null,
        ...(externo ? columnasExternas(externo) : {}),
    });
}

async function insertSeriesRow(userId: string, values: Row): Promise<string> {
    const id = await insertRow('series', userId, values);
    if (values.backlog_id) await reflectLinkedBacklogStatus(values.backlog_id);
    return id;
}

export async function updateSeriesRow(seriesId: string, values: Row): Promise<boolean> {
    const changed = await updateRow('series', seriesId, values);
    if (changed && Object.prototype.hasOwnProperty.call(values, 'status')) {
        const row = await db().getFirstAsync<Row>('SELECT backlog_id FROM series WHERE id = ? AND deleted_at IS NULL', [seriesId]);
        if (row && row.backlog_id) await reflectLinkedBacklogStatus(row.backlog_id);
    }
    return changed;
}

// Borrado lógico de una serie con sus temporadas e historial (cada fila a la outbox). No toca el
// título: lo deciden deleteSeriesCascade y deleteTitleCascade.
async function deleteSeriesRows(seriesId: string): Promise<void> {
    await softDeleteWhere('seasons', 'series_id = ?', [seriesId]);
    await softDeleteWhere('watch_history', 'series_id = ?', [seriesId]);
    await softDeleteWhere('reading_history', 'series_id = ?', [seriesId]);
    await softDelete('series', seriesId);
}

async function softDeleteLinkedTitle(backlogId: string): Promise<void> {
    await softDelete('backlog', backlogId);
}

// D5 (corrección): borrar las series vivas de una categoría con sus temporadas e historial; los
// títulos de las vinculadas NO se borran: vuelven a Pendiente sin vínculo (releaseLinkedTitles).
// Las series sin vínculo se borran igual que antes (deleteSeriesRows es lo mismo que hacía
// deleteSeriesCascade con ellas).
// Fase 7.7b1 (P5 con el ajuste 2): en una categoría de Películas (también una duplicada), después de
// borrar sus series el estado de cada título afectado se recalcula con la regla general: si le queda
// una serie viva en otra categoría, la sigue (reflectLinkedBacklogStatus); si no, el que estaba en
// Mirando vuelve a Pendiente y el Terminado se queda en Terminado. Nunca se manda a Pendiente un
// título con una serie viva.
export async function deleteCategorySeries(categoryId: string): Promise<void> {
    // La categoría todavía está viva: deleteEntertainmentCategory la borra después de sus series.
    const category = await db().getFirstAsync<Row>('SELECT type FROM entertainment_categories WHERE id = ? AND deleted_at IS NULL', [categoryId]);
    const live = await db().getAllAsync<Row>('SELECT id, backlog_id FROM series WHERE category_id = ? AND deleted_at IS NULL', [categoryId]);
    for (const s of live) await deleteSeriesRows(s.id);
    if (!category || category.type !== 'movie') {
        await releaseLinkedTitles(live.map((s) => s.backlog_id));
        return;
    }
    const titulos = [...new Set(live.map((s) => s.backlog_id).filter(Boolean))] as string[];
    const sinSerie: string[] = [];
    for (const id of titulos) {
        const otra = await db().getFirstAsync<Row>('SELECT id FROM series WHERE backlog_id = ? AND deleted_at IS NULL LIMIT 1', [id]);
        if (otra) await reflectLinkedBacklogStatus(id);
        else sinSerie.push(id);
    }
    await releaseLinkedTitles(sinSerie, { conservarTerminado: true });
}

// Borrar un título vinculado desde Pendiente: sus series vivas (con temporadas e historial) y el
// título, sin recursión (deleteSeriesRows no vuelve a tocar el título).
export async function deleteTitleCascade(backlogId: string): Promise<void> {
    const live = await db().getAllAsync<Row>('SELECT id FROM series WHERE backlog_id = ? AND deleted_at IS NULL', [backlogId]);
    for (const s of live) await deleteSeriesRows(s.id);
    await softDeleteLinkedTitle(backlogId);
}

// Nombre de la serie viva vinculada a un título (D4, editar el título en Pendiente).
export async function setLinkedSeriesName(backlogId: string, name: string): Promise<number> {
    const live = await db().getAllAsync<Row>('SELECT id, name FROM series WHERE backlog_id = ? AND deleted_at IS NULL', [backlogId]);
    let n = 0;
    for (const s of live) if (s.name !== name && await updateSeriesRow(s.id, { name })) n++;
    return n;
}

// Reconciliación tras la sync (D2): con "gana la última escritura" por fila, un título vinculado
// puede quedar con el estado viejo (p. ej. otro dispositivo editó el título y subió la fila entera
// mientras este cambiaba o borraba la serie). Recalcula los títulos vivos con series vinculadas
// (vivas y borradas) con UNA consulta (sin una por serie) y escribe solo los desalineados (regla de
// titleStatusFor). Devuelve cuántos corrigió (0 = no escribió nada).
// Fase 7.7b1, corrección (D12): las series que cuentan salen de reconcileInput (películas sin
// categoría vigente: no se tocan; con vigente: solo cuentan sus borradas de la vigente). Serie,
// anime y lectura, como siempre.
export async function reconcileLinkedTitles(userId: string): Promise<number> {
    const rows = await db().getAllAsync<Row>(
        `SELECT b.id AS backlog_id, b.status AS backlog_status, b.type AS backlog_type,
                s.status AS series_status, s.deleted_at AS series_deleted_at, s.category_id AS series_category_id
         FROM backlog b JOIN series s ON s.backlog_id = b.id
         WHERE b.user_id = ? AND b.deleted_at IS NULL
         ORDER BY b.id`,
        [userId]
    );
    const moviesCategoryId = await activeMoviesCategoryId(userId);
    const porTitulo = new Map<string, { current: string; type: string; series: { status: string; deleted: boolean; categoryId: string }[] }>();
    for (const r of rows) {
        const t = porTitulo.get(r.backlog_id) || { current: r.backlog_status, type: r.backlog_type, series: [] };
        t.series.push({ status: r.series_status, deleted: !!r.series_deleted_at, categoryId: r.series_category_id });
        porTitulo.set(r.backlog_id, t);
    }
    let n = 0;
    for (const [id, t] of porTitulo) {
        const input = reconcileInput({ type: t.type, series: t.series, moviesCategoryId });
        if (!input) continue;
        const next = titleStatusFor({ current: t.current, ...input });
        if (next && await writeBacklogStatus(id, next)) n++;
    }
    return n;
}

// Fase 7.4a: el historial es la fuente de verdad del progreso. `watched_count` = filas vivas de
// watch_history + reading_history de la serie; va como subconsulta dentro de la misma consulta
// (cantidad fija de consultas, sin N+1).
const WATCHED_COUNT = (alias: string) => `(
            (SELECT COUNT(*) FROM watch_history wh WHERE wh.series_id = ${alias}.id AND wh.deleted_at IS NULL)
          + (SELECT COUNT(*) FROM reading_history rh WHERE rh.series_id = ${alias}.id AND rh.deleted_at IS NULL)
        )`;
const WATCHED_COUNT_S = WATCHED_COUNT('s');
const WATCHED_COUNT_SERIES = WATCHED_COUNT('series');

// Estados canónicos (DECISIONES.md). 'Terminada'/'Pausada' se mapean por si aparecieran.
export const SERIES_STATUSES = ['Nueva', 'Mirando', 'Pausado', 'En espera', 'Terminado'];
const LEGACY_STATUS: Record<string, string> = { Terminada: 'Terminado', Pausada: 'Pausado' };
export const normalizeSeriesStatus = (status: string): string => {
    const s = LEGACY_STATUS[status] || status;
    if (!SERIES_STATUSES.includes(s)) throw new Error(`Estado de serie no válido: ${status}`);
    return s;
};

// has_episode_zero (Fase 7.6a): 1 = la temporada tiene capítulo 0. La temporada 0 es season_number 0.
type SeasonInput = { season_number: number; episode_count: number; has_episode_zero?: number };

// Fase 7.5: linked_title_alive = 1 si la serie está vinculada y su título de Pendiente ya está vivo en
// el celular (un título que todavía no llegó por la sync no cuenta: la serie se ve sin vínculo).
export async function getSeriesByCategory(categoryId: string): Promise<Row[]> {
    return db().getAllAsync<Row>(
        `SELECT s.*, ${WATCHED_COUNT_S} AS watched_count,
                (s.backlog_id IS NOT NULL AND EXISTS (SELECT 1 FROM backlog b WHERE b.id = s.backlog_id AND b.deleted_at IS NULL)) AS linked_title_alive
         FROM series s WHERE s.category_id = ? AND s.deleted_at IS NULL ORDER BY s.sort_order ASC, s.created_at DESC`,
        [categoryId]
    );
}

export async function getSeasonsBySeries(seriesId: string): Promise<Row[]> {
    return db().getAllAsync<Row>(
        'SELECT * FROM seasons WHERE series_id = ? AND deleted_at IS NULL ORDER BY season_number ASC',
        [seriesId]
    );
}

// Upsert por (series_id, season_number): actualiza, revive (si estaba borrada) o crea;
// las temporadas que ya no vienen se borran lógicamente.
async function upsertSeasons(userId: string, seriesId: string, seasonsData: SeasonInput[]): Promise<void> {
    const incoming = new Set<number>();
    for (const season of seasonsData || []) {
        incoming.add(season.season_number);
        const zero = season.has_episode_zero ? 1 : 0;
        const existing = await db().getFirstAsync<Row>(
            'SELECT id, episode_count, has_episode_zero, deleted_at FROM seasons WHERE series_id = ? AND season_number = ?',
            [seriesId, season.season_number]
        );
        if (!existing) {
            await insertRow('seasons', userId, {
                series_id: seriesId, season_number: season.season_number, episode_count: season.episode_count, has_episode_zero: zero,
            });
        } else if (existing.deleted_at) {
            await reviveRow('seasons', existing.id, { episode_count: season.episode_count, has_episode_zero: zero });
        } else if (existing.episode_count !== season.episode_count || (existing.has_episode_zero ? 1 : 0) !== zero) {
            await updateRow('seasons', existing.id, { episode_count: season.episode_count, has_episode_zero: zero });
        }
    }
    const alive = await db().getAllAsync<Row>(
        'SELECT id, season_number FROM seasons WHERE series_id = ? AND deleted_at IS NULL',
        [seriesId]
    );
    for (const s of alive) if (!incoming.has(s.season_number)) await softDelete('seasons', s.id);
}

// Fase 7.5: `link` opcional. { backlogId }: vincular un título existente de Pendiente (vivo, en
// Pendiente, de tipo compatible y sin serie viva vinculada; si el nombre se editó en el formulario,
// el título se actualiza igual, D4). { newTitle }: crear el título nuevo en Pendiente (D8). Sin
// `link`: serie sin vínculo, como en la 1.3.9. Todo en la transacción del llamador.
export type SeriesLink = { backlogId: string } | { newTitle: NewTitle } | null | undefined;

// sort_order para ir al final de la lista (R9): MAX + 1 sobre TODAS las series vivas de la
// categoría, en cualquier estado. Lo usan el alta y, desde la 7.6b, «Reanudar» (H8) y la grilla
// que reabre una serie cerrada (P2).
async function nextSortOrder(categoryId: string): Promise<number> {
    const maxOrder = await db().getFirstAsync<Row>(
        'SELECT MAX(sort_order) AS maxOrder FROM series WHERE category_id = ? AND deleted_at IS NULL',
        [categoryId]
    );
    return ((maxOrder && maxOrder.maxOrder) || 0) + 1;
}

export async function addSeriesWithSeasons(seriesData: Row, seasonsData: SeasonInput[], link: SeriesLink = null): Promise<string> {
    const { category_id, name, description, status, current_season, current_episode, total_seasons } = seriesData;
    const userId = await ownerOf('entertainment_categories', category_id);
    let backlogId: string | null = null;
    if (link && 'backlogId' in link && link.backlogId) {
        const category = await db().getFirstAsync<Row>('SELECT type FROM entertainment_categories WHERE id = ? AND deleted_at IS NULL', [category_id]);
        const title = await db().getFirstAsync<Row>('SELECT id, type, status, title FROM backlog WHERE id = ? AND deleted_at IS NULL', [link.backlogId]);
        const taken = title
            ? await db().getFirstAsync<Row>('SELECT id FROM series WHERE backlog_id = ? AND deleted_at IS NULL', [link.backlogId])
            : null;
        if (!title || title.status !== 'Pendiente' || !category || !isCompatible(title.type, category.type) || taken) {
            throw new Error('El título ya no está disponible en Pendiente');
        }
        backlogId = title.id;
        await setLinkedBacklogTitle(backlogId, name);
    } else if (link && 'newTitle' in link && link.newTitle) {
        backlogId = await insertLinkedBacklogTitle(userId, name, link.newTitle);
    }
    const nextOrder = await nextSortOrder(category_id);
    const seriesId = await insertSeriesRow(userId, {
        category_id, name, description,
        status: normalizeSeriesStatus(status || 'Nueva'),
        current_season, current_episode,
        initial_season: current_season, initial_episode: current_episode,
        total_seasons, sort_order: nextOrder,
        cycle_offset: seriesData.cycle_offset || 0,
        interleave_offset: seriesData.interleave_offset || 0,
        last_watched_at: 0,
        backlog_id: backlogId,
        // 7.7a2 (D9): obra «completa», solo cuando la manda el formulario de lectura (DEFAULT 0).
        ...(seriesData.read_whole !== undefined ? { read_whole: seriesData.read_whole ? 1 : 0 } : {}),
    });
    await upsertSeasons(userId, seriesId, seasonsData);
    return seriesId;
}

// Devuelve false si la serie no existe.
export async function updateSeriesWithSeasons(seriesId: string, seriesData: Row, seasonsData: SeasonInput[]): Promise<boolean> {
    const current = await db().getFirstAsync<Row>('SELECT * FROM series WHERE id = ? AND deleted_at IS NULL', [seriesId]);
    if (!current) return false;
    const values: Row = {
        name: seriesData.name,
        description: seriesData.description,
        total_seasons: seriesData.total_seasons,
    };
    if (seriesData.status) values.status = normalizeSeriesStatus(seriesData.status);
    if (seriesData.current_season !== undefined) values.current_season = seriesData.current_season;
    if (seriesData.current_episode !== undefined) values.current_episode = seriesData.current_episode;
    // Fase 7.6a (H4): el inicio de la vuelta solo llega cuando la serie no tiene vistos.
    if (seriesData.initial_season !== undefined) values.initial_season = seriesData.initial_season;
    if (seriesData.initial_episode !== undefined) values.initial_episode = seriesData.initial_episode;
    // Fase 7.7a2: «completa» (D9) y, al cambiarla con leídos, el ajuste de N1 (buildSeriesSave).
    if (seriesData.read_whole !== undefined) values.read_whole = seriesData.read_whole ? 1 : 0;
    if (seriesData.interleave_offset !== undefined) values.interleave_offset = seriesData.interleave_offset;
    await updateSeriesRow(seriesId, values);
    if (current.backlog_id && seriesData.name !== current.name) await setLinkedBacklogTitle(current.backlog_id, seriesData.name);
    await upsertSeasons(current.user_id, seriesId, seasonsData);
    return true;
}

export async function updateSeriesSortOrder(seriesId: string, newOrder: number): Promise<void> {
    await updateSeriesRow(seriesId, { sort_order: newOrder });
}

export async function updateSeriesProgress(
    seriesId: string, currentSeason: number, currentEpisode: number, status: string | null = null,
    customSortOrder: number | null = null, customLastWatchedAt?: number, cycleOffset?: number, interleaveOffset?: number
): Promise<void> {
    const values: Row = {
        current_season: currentSeason,
        current_episode: currentEpisode,
        last_watched_at: customLastWatchedAt !== undefined ? customLastWatchedAt : Date.now(),
    };
    if (status) values.status = normalizeSeriesStatus(status);
    if (customSortOrder !== null) values.sort_order = customSortOrder;
    if (cycleOffset !== undefined) values.cycle_offset = cycleOffset;
    if (interleaveOffset !== undefined) values.interleave_offset = interleaveOffset;
    await updateSeriesRow(seriesId, values);
}

// Grilla, hacia adelante (Fase 7.4a, R7): una fila de historial por capítulo y el puntero/estado,
// en la transacción del llamador (la fachada lo envuelve en UNA mutate).
// 7.6b (P2): con `placement`, la grilla reabrió una serie cerrada: va al final de la vuelta en curso
// (interleave_offset calculado por la pantalla con resumePlacement y sort_order = MAX + 1), en la
// misma escritura de la serie.
// 7.6c (H13, P1): devuelve la ficha de «Deshacer» (las filas creadas y el estado de la serie antes y
// después, leídos en la misma transacción); la grilla la ignora y el Registro la usa.
const SNAPSHOT_SQL = 'SELECT current_season, current_episode, status, last_watched_at FROM series WHERE id = ? AND deleted_at IS NULL';
export async function markEpisodesWatched(
    seriesId: string, kind: HistoryKind, episodes: { season: number; episode: number }[], timestamp: number,
    progress: { season: number; episode: number; status: string; placement?: { interleaveOffset: number } | null }
): Promise<MarkUndo> {
    const antes = await db().getFirstAsync<Row>(SNAPSHOT_SQL, [seriesId]);
    if (!antes) throw new Error('Serie no encontrada');
    const historyIds = await addHistoryRows(kind, seriesId, episodes, timestamp);
    if (progress.placement) {
        const row = await db().getFirstAsync<Row>('SELECT category_id FROM series WHERE id = ? AND deleted_at IS NULL', [seriesId]);
        if (!row) throw new Error('Serie no encontrada');
        const order = await nextSortOrder(row.category_id);
        await updateSeriesProgress(seriesId, progress.season, progress.episode, progress.status, order, timestamp, undefined, progress.placement.interleaveOffset);
    } else {
        await updateSeriesProgress(seriesId, progress.season, progress.episode, progress.status, null, timestamp);
    }
    const despues = await db().getFirstAsync<Row>(SNAPSHOT_SQL, [seriesId]);
    return { historyIds, episode: { ...episodes[0] }, before: snapshotOf(antes), after: snapshotOf(despues || {}) };
}

// «Deshacer» la última marca del Registro (Fase 7.6c, H13, P1), en la transacción del llamador (la
// fachada lo envuelve en UNA mutate). Revalida con undoCheck (la serie sigue como la dejó la marca y
// la fila creada es la más reciente viva de su capítulo); si no cuadra, lanza sin escribir nada. Si
// cuadra, borra lógicamente SOLO la fila creada (las de vueltas anteriores quedan) y restaura el
// puntero, el estado y last_watched_at exactos en una sola escritura (el título vinculado se
// recalcula en updateSeriesRow, D2).
export class UndoStaleError extends Error {
    motivo: string;
    constructor(motivo: string) { super(`No se pudo deshacer: ${motivo}`); this.motivo = motivo; }
}
export async function undoMarkWatched(seriesId: string, kind: HistoryKind, undo: MarkUndo): Promise<void> {
    const serie = await db().getFirstAsync<Row>(SNAPSHOT_SQL, [seriesId]);
    const latestId = undo && undo.episode ? await latestHistoryRowId(kind, seriesId, undo.episode) : null;
    const check = undoCheck({ undo, serie, latestId });
    if (check !== 'ok') throw new UndoStaleError(check);
    await removeHistoryRowById(kind, undo.historyIds[0]);
    await updateSeriesRow(seriesId, {
        current_season: undo.before.current_season,
        current_episode: undo.before.current_episode,
        status: undo.before.status,
        last_watched_at: undo.before.last_watched_at,
    });
}

// Grilla, hacia atrás: borra lógicamente la fila más reciente de cada capítulo y fija el
// puntero/estado (last_watched_at = 0, como al desmarcar en el Registro).
export async function unmarkEpisodes(
    seriesId: string, kind: HistoryKind, episodes: { season: number; episode: number }[],
    progress: { season: number; episode: number; status: string }
): Promise<void> {
    await removeLatestHistoryRows(kind, seriesId, episodes);
    await updateSeriesProgress(seriesId, progress.season, progress.episode, progress.status, null, 0);
}

// Reinicia la serie: cycle_offset se escribe como valor ABSOLUTO (idempotente ante reintentos).
// Desde la 7.4a cycle_offset ya no cuenta (los vistos salen del historial). Fase 7.6a (H10): vuelve al
// inicio de la vuelta actual (initial_*), no a T1 C1; NULL se toma como 1, como siempre.
export async function restartSeries(seriesId: string, totalEpisodes: number): Promise<void> {
    const current = await db().getFirstAsync<Row>(
        'SELECT cycle_offset, initial_season, initial_episode FROM series WHERE id = ? AND deleted_at IS NULL',
        [seriesId]
    );
    if (!current) throw new Error('Serie no encontrada');
    await updateSeriesRow(seriesId, {
        cycle_offset: (current.cycle_offset || 0) + totalEpisodes,
        current_season: current.initial_season ?? 1,
        current_episode: current.initial_episode ?? 1,
        status: 'Mirando',
    });
}

// «Reanudar» una serie En espera o Terminado (Fase 7.6b, H8 y P8), en la transacción del llamador
// (la fachada lo envuelve en UNA mutate) y en UNA escritura de la serie (una entrada de outbox; el
// título vinculado se recalcula en updateSeriesRow, D2):
//   - 'continue' → Mirando, puntero = el siguiente al último visto; initial_* no cambia;
//   - 'rewatch'  → Nueva, puntero = initial_* = el inicio elegido; el historial se conserva (H7).
// Las dos con interleave_offset (resumePlacement) y sort_order = MAX + 1: al final de la vuelta en
// curso. Si la serie ya no está En espera ni Terminado (doble toque, un cambio que trajo la sync),
// falla sin escribir. cycle_offset y last_watched_at no cambian (P10).
export async function resumeSeries(
    seriesId: string,
    plan: { mode: 'continue' | 'rewatch'; pointer: { season: number; episode: number }; interleaveOffset: number }
): Promise<void> {
    const current = await db().getFirstAsync<Row>('SELECT id, category_id, status FROM series WHERE id = ? AND deleted_at IS NULL', [seriesId]);
    if (!current) throw new Error('Serie no encontrada');
    if (current.status !== 'En espera' && current.status !== 'Terminado') throw new Error('La serie ya no está en espera ni terminada');
    if (plan.mode !== 'continue' && plan.mode !== 'rewatch') throw new Error('Modo de reanudación no válido');
    if (!plan.pointer || !Number.isInteger(plan.pointer.season) || !Number.isInteger(plan.pointer.episode)) throw new Error('Puntero no válido');
    if (!Number.isInteger(plan.interleaveOffset)) throw new Error('interleave_offset no válido');
    const values: Row = {
        status: plan.mode === 'continue' ? 'Mirando' : 'Nueva',
        current_season: plan.pointer.season,
        current_episode: plan.pointer.episode,
        interleave_offset: plan.interleaveOffset,
        sort_order: await nextSortOrder(current.category_id),
    };
    if (plan.mode === 'rewatch') {
        values.initial_season = plan.pointer.season;
        values.initial_episode = plan.pointer.episode;
    }
    await updateSeriesRow(seriesId, values);
}

// Borrado lógico de la serie con sus temporadas e historial (cada fila a la outbox) y, si está
// vinculada, también su título de Pendiente (Fase 7.5: se borra en los dos lados; también al borrar
// la categoría, D5).
export async function deleteSeriesCascade(seriesId: string): Promise<void> {
    const row = await db().getFirstAsync<Row>('SELECT backlog_id FROM series WHERE id = ? AND deleted_at IS NULL', [seriesId]);
    await deleteSeriesRows(seriesId);
    if (row && row.backlog_id) await softDeleteLinkedTitle(row.backlog_id);
}

// ---------------------------------------------------------------- Películas (Fase 7.7b1)
// D5: cada película empezada o vista tiene UNA serie vinculada de 1 unidad en la categoría de
// Películas vigente (una fila de seasons con número 1 y 1 capítulo); «Vista» = una fila de
// watch_history (P1: el historial de películas va siempre con el de video, MOVIE_KIND). Todo pasa por
// el punto único (insertSeriesRow / updateSeriesRow / deleteSeriesRows y, para el título,
// reflectLinkedBacklogStatus / releaseLinkedTitles) dentro de la transacción del llamador (la
// fachada envuelve cada acción en UNA mutate). Si algo no cuadra (otra pantalla o la sync cambiaron la
// película), lanza MovieUnavailableError sin escribir nada.
const MOVIE_KIND: HistoryKind = 'watch';
const MOVIE_SEASON: SeasonInput[] = [{ season_number: 1, episode_count: 1, has_episode_zero: 0 }];
const MOVIE_EP = { season: 1, episode: 1 };

export class MovieUnavailableError extends Error {
    motivo: string;
    constructor(motivo: string) { super(`La película ya no está disponible: ${motivo}`); this.motivo = motivo; }
}

// P4: la categoría de Películas vigente del usuario (la viva más antigua) o null.
async function activeMoviesCategoryId(userId: string): Promise<string | null> {
    const row = await db().getFirstAsync<Row>(
        "SELECT id FROM entertainment_categories WHERE user_id = ? AND type = 'movie' AND deleted_at IS NULL ORDER BY created_at ASC, id ASC LIMIT 1",
        [userId]
    );
    return row ? row.id : null;
}

// La película (viva y de tipo película), la categoría (la vigente) y las series vivas vinculadas.
// Corrección de la 7.7b1 (defensa `esperado`): si la pantalla dice qué estado mostró y en la BD es
// otro (lista vieja tras una sync), no se escribe nada; la pantalla avisa «No disponible» y recarga.
// Sin `esperado` (null / undefined), como antes.
async function movieContext(backlogId: string, categoryId: string, esperado?: string | null): Promise<{ title: Row; series: Row[] }> {
    const title = await db().getFirstAsync<Row>('SELECT id, user_id, type, status, title FROM backlog WHERE id = ? AND deleted_at IS NULL', [backlogId]);
    if (!title || title.type !== 'movie') throw new MovieUnavailableError('titulo');
    if (esperado != null && title.status !== esperado) throw new MovieUnavailableError('estado');
    if ((await activeMoviesCategoryId(title.user_id)) !== categoryId) throw new MovieUnavailableError('categoria');
    const series = await db().getAllAsync<Row>(
        'SELECT id, category_id, status FROM series WHERE backlog_id = ? AND deleted_at IS NULL ORDER BY created_at ASC, id ASC',
        [backlogId]
    );
    return { title, series };
}

async function insertMovieSeries(userId: string, categoryId: string, title: Row): Promise<string> {
    const seriesId = await insertSeriesRow(userId, {
        category_id: categoryId, name: title.title, description: null, status: 'Mirando',
        current_season: 1, current_episode: 1, initial_season: 1, initial_episode: 1, total_seasons: 1,
        sort_order: await nextSortOrder(categoryId), cycle_offset: 0, interleave_offset: 0, last_watched_at: 0,
        backlog_id: title.id,
    });
    await upsertSeasons(userId, seriesId, MOVIE_SEASON);
    return seriesId;
}

// «Empezar» (D6): la película en Pendiente y sin serie → serie Mirando (+ su temporada); el título pasa
// a Mirando (reflect). Sin límite (series_count NULL). Outbox: series, seasons, backlog.
export async function startMovie(backlogId: string, categoryId: string, esperado?: string | null): Promise<string> {
    const { title, series } = await movieContext(backlogId, categoryId, esperado);
    if (title.status !== 'Pendiente' || series.length > 0) throw new MovieUnavailableError('estado');
    return insertMovieSeries(title.user_id, categoryId, title);
}

// Ficha de «Deshacer» de una «Vista» (D7): 'viendo' = la película ya estaba en Mirando (con su serie,
// o sin ella: P2 corregida) y deshacer la devuelve a Mirando; 'directo' = desde Pendientes, y deshacer
// la devuelve a Pendiente con la serie borrada.
export type MovieUndo = { mode: 'viendo' | 'directo'; seriesId: string; backlogId: string; undo: MarkUndo };

// «Vista» (D6): una fila de historial + serie Terminado + título Terminado, en la transacción del
// llamador, sin la hoja de En espera / Terminado.
//   - desde Viendo con su serie: markEpisodesWatched (outbox: watch_history, series, backlog);
//   - desde Viendo SIN serie (P2 corregida: Mirando puesto a mano antes de la categoría): crea la serie
//     en Mirando y la marca (outbox: series, seasons, watch_history, backlog);
//   - desde Pendientes (directo): crea la serie y la marca (las mismas 4).
export async function markMovieSeen(backlogId: string, categoryId: string, timestamp: number, esperado?: string | null): Promise<MovieUndo> {
    const { title, series } = await movieContext(backlogId, categoryId, esperado);
    let seriesId: string;
    let mode: MovieUndo['mode'];
    if (title.status === 'Mirando') {
        if (series.length > 1) throw new MovieUnavailableError('series');
        const s = series[0];
        if (s && (s.category_id !== categoryId || (s.status !== 'Mirando' && s.status !== 'Nueva'))) throw new MovieUnavailableError('serie');
        seriesId = s ? s.id : await insertMovieSeries(title.user_id, categoryId, title);
        mode = 'viendo';
    } else if (title.status === 'Pendiente') {
        if (series.length > 0) throw new MovieUnavailableError('series');
        seriesId = await insertMovieSeries(title.user_id, categoryId, title);
        mode = 'directo';
    } else {
        throw new MovieUnavailableError('estado');
    }
    const undo = await markEpisodesWatched(seriesId, MOVIE_KIND, [MOVIE_EP], timestamp, { ...MOVIE_EP, status: 'Terminado' });
    return { mode, seriesId, backlogId, undo };
}

// «Deshacer» una «Vista» (D7), exacto y revalidado (undoCheck: la serie como la dejó la marca y la fila
// creada como la más reciente de su capítulo); si no cuadra, lanza UndoStaleError sin escribir.
//   - 'viendo': undoMarkWatched (borra solo esa fila; serie y título vuelven a Mirando);
//   - 'directo': borra la serie con su temporada y su historial (deleteSeriesRows) y el título vuelve a
//     Pendiente (releaseLinkedTitles). Outbox: seasons, watch_history, series, backlog.
export async function undoMovieSeen(token: MovieUndo): Promise<void> {
    if (!token || !token.undo || !token.seriesId) throw new UndoStaleError('filaCambio');
    if (token.mode === 'viendo') return undoMarkWatched(token.seriesId, MOVIE_KIND, token.undo);
    const serie = await db().getFirstAsync<Row>(SNAPSHOT_SQL, [token.seriesId]);
    const latestId = token.undo.episode ? await latestHistoryRowId(MOVIE_KIND, token.seriesId, token.undo.episode) : null;
    const check = undoCheck({ undo: token.undo, serie, latestId });
    if (check !== 'ok') throw new UndoStaleError(check);
    const vinculo = await db().getFirstAsync<Row>('SELECT backlog_id FROM series WHERE id = ? AND deleted_at IS NULL', [token.seriesId]);
    if (!vinculo || vinculo.backlog_id !== token.backlogId) throw new UndoStaleError('serieCambio');
    await deleteSeriesRows(token.seriesId);
    await releaseLinkedTitles([token.backlogId]);
}

// «Desmarcar» desde Vistas (D7, con confirmación en la pantalla): la película vuelve a Pendiente; su
// serie (temporada e historial) se borra. Una vista de antes de la categoría (D4, sin serie: P3) solo
// cambia el título. Outbox: seasons, watch_history, series, backlog (o solo backlog).
export async function unmarkMovie(backlogId: string, categoryId: string, esperado?: string | null): Promise<void> {
    const { title, series } = await movieContext(backlogId, categoryId, esperado);
    if (title.status !== 'Terminado') throw new MovieUnavailableError('estado');
    if (series.some((s) => s.category_id !== categoryId)) throw new MovieUnavailableError('serie');
    for (const s of series) await deleteSeriesRows(s.id);
    await releaseLinkedTitles([title.id]);
}

export async function getFullWatchlist(userId: string, categoryId: string | null = null): Promise<Row[]> {
    let query = `
        SELECT
            series.id AS s_id, series.name AS s_name, series.status,
            series.current_season, series.current_episode, series.initial_season, series.initial_episode,
            series.total_seasons, series.sort_order, series.cycle_offset, series.interleave_offset, series.last_watched_at, series.read_whole,
            ${WATCHED_COUNT_SERIES} AS watched_count,
            entertainment_categories.id AS c_id, entertainment_categories.start_date,
            entertainment_categories.frequency, entertainment_categories.days_of_week, entertainment_categories.type
        FROM series
        INNER JOIN entertainment_categories ON series.category_id = entertainment_categories.id
        WHERE entertainment_categories.user_id = ?
          AND series.deleted_at IS NULL AND entertainment_categories.deleted_at IS NULL`;
    const params: any[] = [userId];
    if (categoryId) {
        query += ' AND entertainment_categories.id = ?';
        params.push(categoryId);
    }
    query += " AND (series.status = 'Nueva' OR series.status = 'Mirando' OR series.status = 'En espera' OR series.status = 'Terminado')";
    query += ' ORDER BY series.sort_order ASC, series.last_watched_at ASC, series.created_at DESC';

    const rows = await db().getAllAsync<Row>(query, params);
    const data: Row[] = [];
    for (const s of rows) {
        const seasons = await getSeasonsBySeries(s.s_id);
        let days: any = [];
        try {
            days = typeof s.days_of_week === 'string' ? JSON.parse(s.days_of_week) : s.days_of_week;
        } catch {
            days = [];
        }
        data.push({ ...s, seasons, days_of_week: days });
    }
    return data;
}
