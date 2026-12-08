// Vínculo Pendiente ↔ Series/Lectura (Fase 7.5). Funciones puras: sin React, SQLite, hojas ni db,
// y sin leer el reloj. Devuelven datos y decisiones; los repositorios y las pantallas ejecutan
// los efectos (escrituras con outbox, hojas con sus textos).
//
// Modelo (claude/DISENO-ENTRETENIMIENTO.md, "Pendiente ↔ Series/Lectura"; DECISIONES D1–D9):
//   - series.backlog_id → backlog.id (la serie es la hija). Un título tiene como máximo una serie
//     viva vinculada (regla de la app); si dos dispositivos sin red vinculan el mismo título, la
//     regla de estado considera TODAS las series vivas vinculadas.
//   - backlog.status de un título vinculado se guarda y lo mueve la serie (punto único en
//     src/data/repositories/series.ts); la etiqueta detallada se lee de la serie.

import { externalSigueValido, type Externo } from './externalSearch';

type Row = Record<string, any>;

export const BACKLOG_STATUSES = ['Pendiente', 'Mirando', 'Terminado'] as const;
export const READING_SUBTYPES = ['book', 'comic', 'manga'] as const;
export type ReadingSubtype = typeof READING_SUBTYPES[number];

// Textos de la interfaz para el subtipo (la columna guarda el valor en inglés, como `type`).
export const SUBTYPE_LABELS: Record<ReadingSubtype, string> = { book: 'Libro', comic: 'Cómic', manga: 'Manga' };

// Estados de una serie que cuentan como "en curso" para Pendiente.
const IN_PROGRESS = ['Nueva', 'Mirando', 'Pausado', 'En espera'];

// Estado de Pendiente de un título según las series VIVAS vinculadas: alguna en curso → Mirando;
// todas terminadas → Terminado; sin series vivas → null (el título no se toca y se comporta como
// uno sin vínculo).
export function backlogStatusFor(seriesStatuses: string[]): 'Mirando' | 'Terminado' | null {
    if (!seriesStatuses || seriesStatuses.length === 0) return null;
    if (seriesStatuses.some((s) => IN_PROGRESS.includes(s))) return 'Mirando';
    return 'Terminado';
}

// Estado que le corresponde a un título según TODAS sus series vinculadas (Fase 7.5, corrección):
//   - con series vivas: backlogStatusFor (Mirando / Terminado);
//   - sin series vivas, con al menos una vinculada borrada y en Mirando: vuelve a Pendiente (D5
//     nueva: sin serie, el título queda en Pendiente sin vínculo). Cubre la edición del título en
//     otro dispositivo que sube la fila entera con el estado viejo y la serie borrada mientras su
//     título aún no había llegado;
//   - en otro caso, null (no se toca): un Terminado sin serie viva puede ser a mano (D6) y un
//     Mirando sin ninguna serie vinculada es anterior a la 7.5 (D6 los conserva).
export function titleStatusFor(args: { current: string | null | undefined; liveStatuses: string[]; deletedLinked: number }): 'Pendiente' | 'Mirando' | 'Terminado' | null {
    let next: 'Pendiente' | 'Mirando' | 'Terminado' | null = null;
    if (args.liveStatuses.length > 0) next = backlogStatusFor(args.liveStatuses);
    else if (args.deletedLinked > 0 && args.current === 'Mirando') next = 'Pendiente';
    return next && next !== args.current ? next : null;
}

// Fase 7.7b1, corrección (D12): qué series de un título cuenta la reconciliación tras la sync.
//   - película SIN categoría de Películas vigente (P4): null, no se toca (el estado es manual, D8);
//   - película CON vigente: todas las vivas y, de las borradas, solo las de la vigente (una serie
//     borrada de una categoría vieja o duplicada no baja a Pendiente un Mirando puesto a mano antes
//     de la categoría, P2);
//   - serie, anime y lectura: todas, como en la 7.5 (D2 idéntica).
// El resultado va a titleStatusFor, que no cambia.
export function reconcileInput(args: {
    type: string | null | undefined;
    series: { status: string; deleted: boolean; categoryId: string | null | undefined }[];
    moviesCategoryId: string | null | undefined;
}): { liveStatuses: string[]; deletedLinked: number } | null {
    const series = args.series || [];
    const esPelicula = args.type === 'movie';
    if (esPelicula && !args.moviesCategoryId) return null;
    return {
        liveStatuses: series.filter((s) => !s.deleted).map((s) => s.status),
        deletedLinked: series.filter((s) => s.deleted && (!esPelicula || s.categoryId === args.moviesCategoryId)).length,
    };
}

// D6 (corrección): pasar a Terminado a mano un título de serie, anime o lectura SIN vínculo pide
// confirmación; de Terminado a Pendiente y las películas, no; un vinculado no cambia a mano.
export function needsFinishConfirm(item: Row): boolean {
    return !!item && item.type !== 'movie' && !isLinked(item) && nextManualStatus(item) === 'Terminado';
}

// Etiqueta del estado detallado que se muestra en Pendiente para un título vinculado.
export function linkLabel(args: { seriesStatus: string | null | undefined; categoryName: string | null | undefined }): string {
    const cat = String(args.categoryName ?? '').trim();
    const status = String(args.seriesStatus ?? '').trim();
    if (cat && status) return `En ${cat} · ${status}`;
    return cat ? `En ${cat}` : status;
}

// Tipos de Pendiente que se conectan con cada tipo de categoría por el selector «De Pendiente»:
// video ↔ serie y anime; lectura ↔ lectura. Las películas no pasan por el selector: desde la 7.7b1 se
// vinculan solo a la categoría de Películas, que las contiene a todas (D3; series.ts, startMovie).
export function compatibleBacklogTypes(categoryType: string): string[] {
    if (categoryType === 'video') return ['series', 'anime'];
    if (categoryType === 'reading') return ['reading'];
    return [];
}
export const isCompatible = (backlogType: string, categoryType: string): boolean =>
    compatibleBacklogTypes(categoryType).includes(backlogType);

// ¿El título tiene una serie viva vinculada? Las filas de Pendiente traen `linked_series_id`
// (getBacklogItems / getBacklogCandidates); también se acepta un conteo.
export const isLinked = (item: Row): boolean =>
    !!item && (!!item.linked_series_id || Number(item.linked_series_count || 0) > 0);

// Candidatos del selector "De Pendiente": vivos, en estado Pendiente, de tipo compatible y sin
// serie viva vinculada.
export function selectorCandidates(items: Row[], categoryType: string): Row[] {
    return (items || []).filter((b) =>
        !b.deleted_at && b.status === 'Pendiente' && isCompatible(b.type, categoryType) && !isLinked(b));
}

// Fase 7.5b2b: el orden del selector pasó a src/entertainment/backlogList.ts (sortItems, F13: los
// mismos órdenes y desempates que Pendiente). sortCandidates se retiró (cambio declarado en el
// diseño, Decisiones de la 7.5b2).

// F5 (7.5b2b): tipos (video: 'series' | 'anime') o subtipos (lectura: 'book' | 'comic' | 'manga') de
// los títulos vinculados a las series VIVAS de la categoría. `series` = TODAS las series vivas de la
// categoría (sin el filtro de la pestaña); `titlesById` = títulos de Pendiente por id. Cuenta por
// serie: con backlog_id, con su título vivo (linked_title_alive) y presente en titlesById. Un
// título de lectura sin subtipo no cuenta (P1).
export function linkedKinds(categoryType: string, series: Row[], titlesById: Map<string, Row>): string[] {
    const out: string[] = [];
    for (const s of series || []) {
        if (!s || s.deleted_at || !s.backlog_id || !Number(s.linked_title_alive)) continue;
        const t = titlesById.get(s.backlog_id);
        if (!t || t.deleted_at) continue;
        if (categoryType === 'video' && (t.type === 'series' || t.type === 'anime')) out.push(t.type);
        else if (categoryType === 'reading' && t.type === 'reading' && (READING_SUBTYPES as readonly string[]).includes(t.subtype)) out.push(t.subtype);
    }
    return out;
}

// F5: el tipo o subtipo más frecuente; empate o ninguno → 'Todos'. Ajuste de la aprobación: si el
// ganador no tiene ningún candidato en el selector, también 'Todos'.
export function preselectKind(categoryType: string, kinds: string[], candidates: Row[] = []): string {
    const cuenta = new Map<string, number>();
    for (const k of kinds || []) cuenta.set(k, (cuenta.get(k) || 0) + 1);
    let mejor: string | null = null, max = 0, empate = false;
    for (const [k, n] of cuenta) {
        if (n > max) { mejor = k; max = n; empate = false; } else if (n === max) empate = true;
    }
    if (!mejor || empate) return 'Todos';
    const campo = categoryType === 'reading' ? 'subtype' : 'type';
    return (candidates || []).some((c) => c[campo] === mejor) ? mejor : 'Todos';
}

// Fase 7.7b1 (D8): con una categoría de Películas viva, el estado de una película no se cambia a mano
// en Pendiente (lo mueve la categoría). Las filas de Pendiente traen `movies_category_alive`
// (backlog.ts, LINKED). Sin categoría de Películas, todo sigue como antes.
export const isMovieStatusLocked = (item: Row): boolean =>
    !!item && item.type === 'movie' && Number(item.movies_category_alive || 0) > 0;

// Estados que se pueden poner A MANO en Pendiente (D6):
//   - película: los tres, como hoy (con una categoría de Películas viva, ninguno: D8 de la 7.7b1);
//   - título vinculado: ninguno (el estado lo mueve la serie);
//   - serie, anime o lectura sin vínculo: Pendiente o Terminado (visto fuera de la app), nunca Mirando.
export function allowedManualStatuses(item: Row): string[] {
    if (!item) return [];
    if (isMovieStatusLocked(item)) return [];
    if (item.type === 'movie') return [...BACKLOG_STATUSES];
    if (isLinked(item)) return [];
    return ['Pendiente', 'Terminado'];
}

// Siguiente estado del botón de Pendiente: película → rota Pendiente → Mirando → Terminado →
// Pendiente (como hoy); sin vínculo → Pendiente ↔ Terminado (desde Mirando → Terminado);
// vinculado → null (la pantalla avisa que lo mueve la serie).
export function nextManualStatus(item: Row): string | null {
    if (!item) return null;
    if (isMovieStatusLocked(item)) return null;
    if (item.type === 'movie') {
        const order = [...BACKLOG_STATUSES] as string[];
        const i = order.indexOf(item.status);
        return order[(i + 1) % order.length];
    }
    if (isLinked(item)) return null;
    return item.status === 'Terminado' ? 'Pendiente' : 'Terminado';
}

// Validación del formulario de Pendiente (alta y edición). Códigos; la pantalla pone el texto.
export type BacklogFormError = 'titulo' | 'subtipo';
export function validateBacklogForm(form: { type: string; title: string; subtype?: string | null }): { error: BacklogFormError } | { ok: true } {
    if (!String(form.title ?? '').trim()) return { error: 'titulo' };
    if (form.type === 'reading' && !READING_SUBTYPES.includes(form.subtype as ReadingSubtype)) return { error: 'subtipo' };
    return { ok: true };
}

// Validación del "Nuevo título" que se crea desde Series/Lectura (D8): título (el nombre de la
// serie), tipo serie/anime en video o subtipo en lectura, y año de inicio opcional (entero de 4 cifras).
export type NewTitleError = 'titulo' | 'tipo' | 'subtipo' | 'anio';
// Fase 7.8a: `externo` (opcional) = metadatos del resultado elegido en «Buscar en internet». Solo pasa
// a newTitle si sigue valiendo para el tipo / subtipo elegido (externalSigueValido); si no, se
// descarta. Sin externo, newTitle tiene la misma forma que antes (sin la clave).
export type NewTitle = { type: string; subtype: ReadingSubtype | null; start_year: number | null; externo?: Externo };
export function validateNewTitle(args: { categoryType: string; title: string; type?: string | null; subtype?: string | null; startYear?: any; externo?: Externo | null }):
    { error: NewTitleError } | { newTitle: NewTitle } {
    if (!String(args.title ?? '').trim()) return { error: 'titulo' };
    let type: string;
    let subtype: ReadingSubtype | null = null;
    if (args.categoryType === 'reading') {
        if (!READING_SUBTYPES.includes(args.subtype as ReadingSubtype)) return { error: 'subtipo' };
        type = 'reading';
        subtype = args.subtype as ReadingSubtype;
    } else {
        if (args.type !== 'series' && args.type !== 'anime') return { error: 'tipo' };
        type = args.type;
    }
    const text = String(args.startYear ?? '').trim();
    let start_year: number | null = null;
    if (text) {
        if (!/^\d{4}$/.test(text)) return { error: 'anio' };
        start_year = parseInt(text, 10);
    }
    if (args.externo && externalSigueValido(type, subtype, args.externo)) {
        return { newTitle: { type, subtype, start_year, externo: args.externo } };
    }
    return { newTitle: { type, subtype, start_year } };
}

// Subtipo válido para un tipo de Pendiente: solo la lectura lleva subtipo (o NULL, la de antes).
export function checkSubtype(type: string, subtype: string | null | undefined): boolean {
    if (subtype === null || subtype === undefined) return true;
    return type === 'reading' && READING_SUBTYPES.includes(subtype as ReadingSubtype);
}
