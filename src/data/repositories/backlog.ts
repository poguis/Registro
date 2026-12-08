import { getConnection, type Row } from '../db/connection';
import { insertRow, updateRow } from './rows';
import { deleteTitleCascade, setLinkedSeriesName } from './series';
import { allowedManualStatuses, checkSubtype, compatibleBacklogTypes, isMovieStatusLocked, selectorCandidates } from '../../entertainment/link';
import { filterByTags, type TagFilter } from '../../entertainment/tags';
import { ensureTagsForTitle } from './tags';
import { checkExterno, columnasExternas, seQuitanDatosExternos, type Externo } from '../../entertainment/externalSearch';

// Pendientes (películas, series, anime, lectura).
// Enumerados canónicos (DECISIONES.md): se validan aquí; en Postgres son CHECK (Fase 2; el
// subtipo desde la 7.5).
// Fase 7.5: un título puede estar vinculado a una serie (series.backlog_id). Su estado lo mueve la
// serie (src/data/repositories/series.ts, reflectLinkedBacklogStatus); el borrado va en los dos
// lados (deleteTitleCascade) y el nombre se mantiene igual al de la serie (D4).
// Fase 7.5b1: etiquetas (backlog.tags, nombres en forma canónica; catálogo en ./tags.ts). Guardar
// un título con etiquetas escribe catálogo + título en la misma transacción. franchise queda como
// columna heredada: no se escribe (el DEFAULT 'Otros' llena las altas) ni se filtra.

const db = () => getConnection();

// Serie viva vinculada (la más reciente si hubiera dos): id, estado y nombre de su categoría.
// Fase 7.7b1 (D8, P9): movies_category_alive = 1 si el usuario tiene una categoría de Películas viva
// (con ella, el estado de una película no se cambia a mano: link.isMovieStatusLocked).
const LINKED = (alias: string) => `
    (SELECT s.id FROM series s WHERE s.backlog_id = ${alias}.id AND s.deleted_at IS NULL ORDER BY s.updated_at DESC, s.id LIMIT 1) AS linked_series_id,
    (SELECT s.status FROM series s WHERE s.backlog_id = ${alias}.id AND s.deleted_at IS NULL ORDER BY s.updated_at DESC, s.id LIMIT 1) AS linked_series_status,
    (SELECT c.name FROM series s JOIN entertainment_categories c ON c.id = s.category_id
      WHERE s.backlog_id = ${alias}.id AND s.deleted_at IS NULL ORDER BY s.updated_at DESC, s.id LIMIT 1) AS linked_category_name,
    EXISTS (SELECT 1 FROM entertainment_categories mc WHERE mc.user_id = ${alias}.user_id AND mc.type = 'movie' AND mc.deleted_at IS NULL) AS movies_category_alive`;

const LINKED_B = LINKED('b');

const checkSubtypeOf = (type: string, subtype: string | null | undefined) => {
    if (!checkSubtype(type, subtype)) throw new Error(`Subtipo de lectura no válido: ${subtype}`);
};

// Título vivo con su vínculo (o null).
async function getItemWithLink(id: string): Promise<Row | null> {
    return db().getFirstAsync<Row>(`SELECT b.*, ${LINKED_B} FROM backlog b WHERE b.id = ? AND b.deleted_at IS NULL`, [id]);
}

export const BACKLOG_TYPES = ['movie', 'series', 'anime', 'reading'];
export const BACKLOG_STATUSES = ['Pendiente', 'Mirando', 'Terminado'];

const checkType = (type: string) => {
    if (!BACKLOG_TYPES.includes(type)) throw new Error(`Tipo de pendiente no válido: ${type}`);
};
const checkStatus = (status: string) => {
    if (!BACKLOG_STATUSES.includes(status)) throw new Error(`Estado de pendiente no válido: ${status}`);
};

// `tags`: nombres elegidos en el formulario (undefined = no se tocan al editar).
// `externo` (Fase 7.8a): metadatos del resultado elegido en «Buscar en internet» (null/undefined =
// ninguno; al editar, undefined = no se tocan).
type BacklogInput = {
    type?: string; title: string; year?: number | null; format?: string | null;
    start_year?: number | null; end_year?: number | null; subtype?: string | null; tags?: string[] | null;
    externo?: Externo | null;
};

export async function addBacklogItem(userId: string, data: BacklogInput): Promise<string> {
    checkType(data.type as string);
    checkSubtypeOf(data.type as string, data.subtype);
    const externo = checkExterno(data.type as string, data.subtype, data.externo);
    const tags = await ensureTagsForTitle(userId, data.type as string, data.tags || []);
    return insertRow('backlog', userId, {
        type: data.type,
        title: data.title,
        status: 'Pendiente',
        year: data.year ?? null,
        format: data.format ?? null,
        start_year: data.start_year ?? null,
        end_year: data.end_year ?? null,
        subtype: data.subtype ?? null,
        tags,
        ...columnasExternas(externo),
    });
}

// Fase 7.8a (P3 / A8): títulos vivos del mismo tipo con la misma fuente e id externos ("Ya está en
// Pendiente"), sin el propio título al editar. Solo lectura; sin UNIQUE en ningún lado.
export async function findBacklogByExternal(
    userId: string, type: string, source: string, externalId: string, excludeId: string | null = null
): Promise<Row[]> {
    return db().getAllAsync<Row>(
        `SELECT id, title FROM backlog
         WHERE user_id = ? AND type = ? AND external_source = ? AND external_id = ? AND deleted_at IS NULL AND id IS NOT ?
         ORDER BY created_at, id`,
        [userId, type, source, externalId, excludeId]
    );
}

const asTagFilter = (f: unknown): TagFilter => (f && typeof f === 'object' ? f as TagFilter : null);

// Fase 7.5: `subtype` filtra la pestaña de lectura ('Todos' = sin filtro); cada fila trae su
// vínculo (linked_series_id, linked_series_status, linked_category_name).
// Fase 7.5b1: `tagFilter` ({ keys, none }, E8) reemplaza al filtro de franquicia; se aplica con
// filterByTags (compara por clave).
export async function getBacklogItems(
    userId: string, type: string, status: string | null = null,
    sortBy = 'title', order = 'ASC', tagFilter: TagFilter | string = null, subtype = 'Todos'
): Promise<Row[]> {
    const allowedSortBy = new Set(['title', 'year_start', 'created_at']);
    const safeSortBy = allowedSortBy.has(sortBy) ? sortBy : 'title';
    const safeOrder = order === 'DESC' ? 'DESC' : 'ASC';
    let sortCol = safeSortBy;
    if (safeSortBy === 'year_start') sortCol = type === 'movie' ? 'year' : 'start_year';

    let query = `SELECT b.*, ${LINKED_B} FROM backlog b WHERE b.user_id = ? AND b.type = ? AND b.deleted_at IS NULL`;
    const params: any[] = [userId, type];
    if (status && status !== 'Total') {
        query += ' AND b.status = ?';
        params.push(status);
    }
    if (subtype && subtype !== 'Todos') {
        query += ' AND b.subtype = ?';
        params.push(subtype);
    }
    const rows = await db().getAllAsync<Row>(`${query} ORDER BY b.${sortCol} ${safeOrder}`, params);
    return filterByTags(rows, asTagFilter(tagFilter));
}

export async function getBacklogCounts(userId: string, type: string, tagFilter: TagFilter | string = null, subtype = 'Todos'): Promise<Record<string, number>> {
    const counts: Record<string, number> = { Pendiente: 0, Mirando: 0, Terminado: 0, Total: 0 };
    let query = 'SELECT status, tags FROM backlog WHERE user_id = ? AND type = ? AND deleted_at IS NULL';
    const params: any[] = [userId, type];
    if (subtype && subtype !== 'Todos') {
        query += ' AND subtype = ?';
        params.push(subtype);
    }
    const rows = filterByTags(await db().getAllAsync<Row>(query, params), asTagFilter(tagFilter));
    for (const row of rows) {
        if (Object.prototype.hasOwnProperty.call(counts, row.status) && row.status !== 'Total') counts[row.status]++;
    }
    counts.Total = rows.length;
    return counts;
}

// Candidatos del selector "De Pendiente" de una categoría (video: serie y anime; lectura: lectura):
// vivos, en Pendiente y sin serie viva vinculada (selectorCandidates). El orden y los filtros los
// aplica el selector (src/entertainment/backlogList.ts, desde la 7.5b2b).
export async function getBacklogCandidates(userId: string, categoryType: string): Promise<Row[]> {
    const types = compatibleBacklogTypes(categoryType);
    if (types.length === 0) return [];
    const rows = await db().getAllAsync<Row>(
        `SELECT b.*, ${LINKED_B} FROM backlog b
         WHERE b.user_id = ? AND b.deleted_at IS NULL AND b.status = 'Pendiente' AND b.type IN (${types.map(() => '?').join(', ')})`,
        [userId, ...types]
    );
    return selectorCandidates(rows, categoryType);
}

// Fase 7.7b1 (D3, D9): TODAS las películas vivas del usuario para la categoría de Películas, con su
// serie en esa categoría (movie_series_id) y la fecha de su vista (seen_at = la fila viva más reciente
// de watch_history de esa serie, epoch ms; NULL = sin fila: Terminado de antes de la categoría, D4).
// Las pestañas, filtros y orden los arma src/entertainment/peliculas.ts.
export async function getMoviesForCategory(userId: string, categoryId: string): Promise<Row[]> {
    return db().getAllAsync<Row>(
        `SELECT b.*, ${LINKED_B},
                (SELECT s.id FROM series s WHERE s.backlog_id = b.id AND s.category_id = ? AND s.deleted_at IS NULL
                  ORDER BY s.created_at ASC, s.id ASC LIMIT 1) AS movie_series_id,
                (SELECT MAX(wh.watched_at) FROM watch_history wh JOIN series s ON s.id = wh.series_id
                  WHERE s.backlog_id = b.id AND s.category_id = ? AND s.deleted_at IS NULL AND wh.deleted_at IS NULL) AS seen_at
         FROM backlog b WHERE b.user_id = ? AND b.type = 'movie' AND b.deleted_at IS NULL ORDER BY b.created_at DESC`,
        [categoryId, categoryId, userId]
    );
}

// Estado a mano (D6): película, los tres; sin vínculo (serie, anime, lectura), Pendiente o
// Terminado; vinculado, ninguno (lo mueve la serie).
export async function updateBacklogStatus(id: string, status: string): Promise<void> {
    checkStatus(status);
    const item = await getItemWithLink(id);
    if (!item) return;
    if (!allowedManualStatuses(item).includes(status)) {
        throw new Error(isMovieStatusLocked(item)
            ? 'El estado de una película lo cambia la categoría Películas'
            : item.linked_series_id
                ? 'El estado de un título vinculado lo cambia su serie'
                : `Estado no permitido a mano para este título: ${status}`);
    }
    await updateRow('backlog', id, { status });
}

// Edición del título. D4: si está vinculado y cambió el título, el nombre de la serie se actualiza
// en la misma transacción. El tipo no se edita; el subtipo sí (solo lectura). Fase 7.5b1: las
// etiquetas (si vienen) pasan por el catálogo en la misma transacción; franchise no se toca.
// Fase 7.8a: con `externo`, solo si el título todavía no tiene external_source (D6; si lo tiene, lanza
// sin escribir). Sin `externo`, las 4 columnas se conservan, salvo A1: si la fuente del nuevo subtipo
// ya no es la guardada (libro → manga o → cómic), se ponen en NULL en la misma escritura.
export async function updateBacklogItem(id: string, data: BacklogInput): Promise<void> {
    const item = await getItemWithLink(id);
    if (!item) return;
    checkSubtypeOf(item.type, data.subtype);
    let externas: Row = {};
    if (data.externo !== undefined && data.externo !== null) {
        if (item.external_source) throw new Error('El título ya tiene datos de internet');
        externas = columnasExternas(checkExterno(item.type, data.subtype, data.externo));
    } else if (seQuitanDatosExternos(item, item.type, data.subtype)) {
        externas = columnasExternas(null);
    }
    // Sin `tags` en los datos (otra pantalla), se conservan las que tenía.
    const tags = data.tags !== undefined ? await ensureTagsForTitle(item.user_id, item.type, data.tags || []) : (item.tags ?? null);
    await updateRow('backlog', id, {
        title: data.title,
        year: data.year ?? null,
        format: data.format ?? null,
        start_year: data.start_year ?? null,
        end_year: data.end_year ?? null,
        subtype: data.subtype ?? null,
        tags,
        ...externas,
    });
    if (item.linked_series_id && data.title !== item.title) await setLinkedSeriesName(id, data.title);
}

// Borrado en los dos lados: el título y, si está vinculado, su serie con temporadas e historial.
export async function deleteBacklogItem(id: string): Promise<void> {
    await deleteTitleCascade(id);
}

// Títulos de Pendiente vinculados a series vivas de una categoría (texto de D5 al borrarla).
export async function countLinkedTitlesInCategory(categoryId: string): Promise<number> {
    const row = await db().getFirstAsync<Row>(
        `SELECT COUNT(DISTINCT s.backlog_id) AS n FROM series s JOIN backlog b ON b.id = s.backlog_id AND b.deleted_at IS NULL
         WHERE s.category_id = ? AND s.deleted_at IS NULL`,
        [categoryId]
    );
    return row ? row.n : 0;
}
