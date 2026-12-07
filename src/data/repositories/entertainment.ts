import { getConnection, type Row } from '../db/connection';
import { insertRow, updateRow, softDelete, softDeleteWhere, ownerOf } from './rows';
import { deleteCategorySeries } from './series';
import { getLocalDateString } from '../../services/backlogUtils';
import { planRhythmChange, planStartDateChange, usesBlockSize, usesFrequency, usesRhythmPeriod, type RhythmAction } from '../../entertainment/rhythm';
import { canEditStartDate, decideResume } from '../../entertainment/category';

// Categorías de entretenimiento (video/lectura), pausas e historial de cuotas.
// days_of_week y quotas: JSON objeto {"Monday":1,...}; al leer se acepta el array legado.

const db = () => getConnection();

const parseJson = (value: any, fallback: any) => {
    if (typeof value !== 'string') return value ?? fallback;
    try {
        return JSON.parse(value || 'null') ?? fallback;
    } catch {
        return fallback;
    }
};

// blockSize (Fase 7.7a2, D7): K de lectura, entero de 1 a 99; solo la manda el formulario de lectura.
// rhythmPeriod (Fase 7.7b2, D1/D2): 'week' o 'day', solo lo manda el formulario de Películas.
type CategoryInput = {
    name: string; type: string; startDate: string | null; daysOfWeek: any;
    frequency: number; seriesCount: number | null; description: string | null; blockSize?: number | null;
    rhythmPeriod?: string | null;
};

// 7.7b2 (P4, P11): rhythm_period a guardar, solo en Películas: 'week' o NULL (= día; 'day' nunca se
// escribe). En video y lectura no se escribe la columna.
const storedRhythmPeriod = (data: CategoryInput): string | null => (data.rhythmPeriod === 'week' ? 'week' : null);

// K a guardar al crear: en lectura la del formulario (por defecto 1); en video y películas, NULL (D7;
// 7.7b1 P8).
const newBlockSize = (data: CategoryInput): number | null => {
    if (!usesBlockSize(data.type)) return null;
    const n = Number(data.blockSize);
    return Number.isInteger(n) && n >= 1 && n <= 99 ? n : 1;
};

export const CATEGORY_TYPES = ['video', 'reading', 'movie'];

// Fase 7.7b1 (D2, P6): una sola categoría de Películas viva por usuario (defensa; el formulario no la
// ofrece si ya hay una) y el tipo de una categoría no cambia de o hacia Películas.
async function liveMoviesCategory(userId: string): Promise<Row | null> {
    return db().getFirstAsync<Row>("SELECT id FROM entertainment_categories WHERE user_id = ? AND type = 'movie' AND deleted_at IS NULL LIMIT 1", [userId]);
}

export async function addEntertainmentCategory(userId: string, data: CategoryInput): Promise<string> {
    if (!CATEGORY_TYPES.includes(data.type)) throw new Error(`Tipo de categoría no válido: ${data.type}`);
    if (data.type === 'movie' && await liveMoviesCategory(userId)) throw new Error('Ya hay una categoría de Películas');
    const daysString = JSON.stringify(data.daysOfWeek);
    const blockSize = newBlockSize(data);
    // 7.7b2: solo una categoría de Películas semanal escribe rhythm_period (en la categoría y en su
    // período inicial); diaria, video y lectura quedan como antes (NULL).
    const semanal = usesRhythmPeriod(data.type) && storedRhythmPeriod(data) === 'week' ? { rhythm_period: 'week' } : {};
    const categoryId = await insertRow('entertainment_categories', userId, {
        name: data.name,
        type: data.type,
        start_date: data.startDate,
        days_of_week: daysString,
        frequency: data.frequency,
        series_count: data.seriesCount,
        description: data.description,
        ...(blockSize !== null ? { block_size: blockSize } : {}),
        ...semanal,
    });
    // Registro inicial de cuotas (7.4b: en lectura, con su frecuencia explícita; en video, NULL;
    // 7.7a2: en lectura también con su K explícita)
    await insertRow('entertainment_quotas_history', userId, {
        category_id: categoryId,
        quotas: daysString,
        start_date: data.startDate || getLocalDateString(),
        frequency: usesFrequency(data.type) ? data.frequency : null,
        ...(blockSize !== null ? { block_size: blockSize } : {}),
        ...semanal,
    });
    return categoryId;
}

// Agrupa filas por una columna conservando el orden de llegada.
const groupBy = (rows: Row[], key: string): Map<string, Row[]> => {
    const map = new Map<string, Row[]>();
    for (const row of rows) {
        const k = row[key];
        const list = map.get(k);
        if (list) list.push(row);
        else map.set(k, [row]);
    }
    return map;
};

// Categorías con su progreso agregado. Fase 6.5: consultas fijas (antes 1 + 3 por categoría
// + 1 por serie) con el mismo resultado. Mismos filtros que antes (los hijos por category_id /
// series_id y deleted_at IS NULL) y el mismo orden dentro de cada categoría: las cuotas por
// start_date (empates por rowid) y las pausas por rowid, el orden en que SQLite las devolvía.
// La columna de agrupación (category_id / series_id) se lee aparte y no se devuelve.
// Fase 7.4a: totalWatched = filas vivas de historial (watch_history + reading_history) de las
// series vivas de la categoría, TODAS (incluidas pausadas y cerradas, R1): 4 consultas fijas.
const CATEGORY_IDS = 'SELECT id FROM entertainment_categories WHERE user_id = ? AND deleted_at IS NULL';
const HISTORY_ROWS = `SELECT series_id FROM watch_history WHERE deleted_at IS NULL
                      UNION ALL SELECT series_id FROM reading_history WHERE deleted_at IS NULL`;

// Vistos de UNA categoría, leídos de la BD (una consulta). Lo usa el Registro para que la
// cabecera no dependa de una categoría vieja del estado de App.js.
export async function getCategoryWatchedTotal(categoryId: string): Promise<number> {
    const row = await db().getFirstAsync<Row>(
        `SELECT COUNT(*) AS n FROM (${HISTORY_ROWS}) h JOIN series s ON s.id = h.series_id
         WHERE s.category_id = ? AND s.deleted_at IS NULL`,
        [categoryId]
    );
    return row ? row.n : 0;
}

// Fase 7.7b2 (D5): vistas de UNA categoría desde un instante (epoch ms; la pantalla pasa el inicio
// local del lunes de esta semana): filas vivas de historial de sus series vivas con fecha ≥ desdeMs.
export async function getCategoryWatchedSince(categoryId: string, desdeMs: number): Promise<number> {
    const row = await db().getFirstAsync<Row>(
        `SELECT COUNT(*) AS n FROM (
             SELECT series_id, watched_at AS t FROM watch_history WHERE deleted_at IS NULL
             UNION ALL SELECT series_id, read_at AS t FROM reading_history WHERE deleted_at IS NULL
         ) h JOIN series s ON s.id = h.series_id
         WHERE s.category_id = ? AND s.deleted_at IS NULL AND h.t >= ?`,
        [categoryId, desdeMs]
    );
    return row ? row.n : 0;
}

export async function getEntertainmentCategories(userId: string): Promise<Row[]> {
    const categories = await db().getAllAsync<Row>(
        'SELECT * FROM entertainment_categories WHERE user_id = ? AND deleted_at IS NULL ORDER BY created_at DESC',
        [userId]
    );
    if (categories.length === 0) return [];
    const quotasByCategory = groupBy(await db().getAllAsync<Row>(
        `SELECT category_id AS _group, quotas, start_date, end_date, frequency, block_size, rhythm_period FROM entertainment_quotas_history
         WHERE category_id IN (${CATEGORY_IDS}) AND deleted_at IS NULL ORDER BY category_id, start_date ASC, rowid ASC`,
        [userId]
    ), '_group');
    const watchedByCategory = new Map<string, number>();
    for (const r of await db().getAllAsync<Row>(
        `SELECT s.category_id AS _group, COUNT(*) AS n FROM (${HISTORY_ROWS}) h JOIN series s ON s.id = h.series_id
         WHERE s.category_id IN (${CATEGORY_IDS}) AND s.deleted_at IS NULL GROUP BY s.category_id`,
        [userId]
    )) watchedByCategory.set(r._group, r.n);
    const pausesByCategory = groupBy(await db().getAllAsync<Row>(
        `SELECT category_id AS _group, pause_start, pause_end FROM entertainment_pauses
         WHERE category_id IN (${CATEGORY_IDS}) AND deleted_at IS NULL ORDER BY category_id, rowid ASC`,
        [userId]
    ), '_group');
    const strip = ({ _group, ...rest }: Row) => rest;

    return categories.map((cat) => {
        const quotasHistory = (quotasByCategory.get(cat.id) || []).map(strip);
        const totalWatched = watchedByCategory.get(cat.id) || 0;
        const pauses = (pausesByCategory.get(cat.id) || []).map(strip);
        return {
            ...cat,
            days_of_week: parseJson(cat.days_of_week, []),
            totalWatched,
            pauses,
            quotas_history: quotasHistory.map((qh) => ({ ...qh, quotas: parseJson(qh.quotas, {}) })),
            is_paused: pauses.some((p) => !p.pause_end),
        };
    });
}

export async function getCategoryPauses(categoryId: string): Promise<Row[]> {
    return db().getAllAsync<Row>(
        'SELECT * FROM entertainment_pauses WHERE category_id = ? AND deleted_at IS NULL ORDER BY pause_start ASC',
        [categoryId]
    );
}

export async function pauseCategory(categoryId: string, date: string): Promise<void> {
    const active = await db().getFirstAsync<Row>(
        'SELECT id FROM entertainment_pauses WHERE category_id = ? AND pause_end IS NULL AND deleted_at IS NULL',
        [categoryId]
    );
    if (active) return; // ya está pausada
    const userId = await ownerOf('entertainment_categories', categoryId);
    await insertRow('entertainment_pauses', userId, { category_id: categoryId, pause_start: date });
}

// R12 (7.4b): una pausa que empezó después de la fecha de reanudación (pausar y reanudar el mismo
// día: la pantalla reanuda con fecha de ayer) no tuvo efecto y se borra lógicamente.
export async function resumeCategory(categoryId: string, date: string): Promise<void> {
    const open = await db().getAllAsync<Row>(
        'SELECT id, pause_start FROM entertainment_pauses WHERE category_id = ? AND pause_end IS NULL AND deleted_at IS NULL',
        [categoryId]
    );
    for (const p of open) {
        if (decideResume(p, date) === 'delete') await softDelete('entertainment_pauses', p.id);
        else await updateRow('entertainment_pauses', p.id, { pause_end: date });
    }
}

export async function getQuotaHistory(categoryId: string): Promise<Row[]> {
    const history = await db().getAllAsync<Row>(
        'SELECT * FROM entertainment_quotas_history WHERE category_id = ? AND deleted_at IS NULL ORDER BY start_date ASC',
        [categoryId]
    );
    return history.map((h) => ({ ...h, quotas: parseJson(h.quotas, {}) }));
}

// Períodos vivos del historial de ritmo de una categoría, por fecha de inicio.
const livePeriods = (categoryId: string) => db().getAllAsync<Row>(
    `SELECT id, quotas, start_date, end_date, frequency, block_size, rhythm_period FROM entertainment_quotas_history
     WHERE category_id = ? AND deleted_at IS NULL ORDER BY start_date ASC, rowid ASC`,
    [categoryId]
);

// Ejecuta las acciones del motor (src/entertainment/rhythm.ts) dentro de la transacción del
// llamador: cada fila con su entrada en la outbox (rows.ts).
async function applyRhythmActions(categoryId: string, userId: string, actions: RhythmAction[]): Promise<void> {
    for (const a of actions) {
        if (a.kind === 'update') await updateRow('entertainment_quotas_history', a.id, a.values);
        else if (a.kind === 'insert') await insertRow('entertainment_quotas_history', userId, { category_id: categoryId, ...a.values });
        else await softDelete('entertainment_quotas_history', a.id);
    }
}

// Fase 7.4b: el ritmo (cuotas por día y, en lectura, la frecuencia) va en el historial y todo
// cambio rige DESDE MAÑANA, sin recalcular el pasado (R10/R11 en planRhythmChange). La fecha de
// inicio solo cambia sin registros, y el primer período se mueve con ella; con registros se
// conserva la guardada. Nombre, descripción, tipo y límite no crean períodos. La categoría sigue
// guardando days_of_week y frequency (el ritmo desde mañana) para mostrarlos.
export async function updateEntertainmentCategory(id: string, data: CategoryInput): Promise<void> {
    const daysString = JSON.stringify(data.daysOfWeek);
    const current = await db().getFirstAsync<Row>(
        'SELECT * FROM entertainment_categories WHERE id = ? AND deleted_at IS NULL',
        [id]
    );
    let startDate = data.startDate;
    if (current && current.type !== data.type && (current.type === 'movie' || data.type === 'movie')) {
        throw new Error('El tipo Películas no se cambia');
    }
    if (current) {
        const today = getLocalDateString();
        if ((data.startDate || null) !== (current.start_date || null)) {
            if (!canEditStartDate({ totalWatched: await getCategoryWatchedTotal(id) })) startDate = current.start_date;
            else if (data.startDate) await applyRhythmActions(id, current.user_id, planStartDateChange({ periods: await livePeriods(id), newStart: data.startDate }));
        }
        await applyRhythmActions(id, current.user_id, planRhythmChange({
            periods: await livePeriods(id),
            category: { ...current, type: data.type },
            next: {
                quotas: data.daysOfWeek, frequency: data.frequency, blockSize: usesBlockSize(data.type) ? data.blockSize : undefined,
                ...(usesRhythmPeriod(data.type) ? { rhythmPeriod: storedRhythmPeriod(data) ?? 'day' } : {}),
            },
            today,
        }));
    }
    // 7.7a2 (D8): la categoría guarda la K desde mañana (la del formulario), solo en lectura y solo si
    // viene; el historial decide la de cada día.
    const kValues: Row = {};
    if (usesBlockSize(data.type) && data.blockSize !== undefined && data.blockSize !== null) kValues.block_size = data.blockSize;
    // 7.7b2 (D7, P4): en Películas la categoría guarda el período desde mañana ('week' o NULL).
    if (usesRhythmPeriod(data.type)) kValues.rhythm_period = storedRhythmPeriod(data);
    await updateRow('entertainment_categories', id, {
        name: data.name,
        type: data.type,
        start_date: startDate,
        days_of_week: daysString,
        frequency: data.frequency,
        series_count: data.seriesCount,
        description: data.description,
        ...kValues,
    });
}

// Borrado lógico de la categoría y, en cascada, de sus pausas, cuotas, series,
// temporadas e historial. Cada fila con su entrada en la outbox. Fase 7.5 (D5, corrección): los
// títulos de Pendiente de las series vinculadas NO se borran; vuelven a Pendiente sin vínculo.
// Fase 7.7b1 (P5 con el ajuste 2): en una categoría de Películas, las vistas quedan en Terminado y un
// título con serie viva en otra categoría la sigue (series.deleteCategorySeries).
export async function deleteEntertainmentCategory(id: string): Promise<void> {
    await deleteCategorySeries(id);
    await softDeleteWhere('entertainment_pauses', 'category_id = ?', [id]);
    await softDeleteWhere('entertainment_quotas_history', 'category_id = ?', [id]);
    await softDelete('entertainment_categories', id);
}
