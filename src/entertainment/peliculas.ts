// Películas con ritmo (Fase 7.7b1, O14). Funciones puras: sin React, SQLite, hojas ni db, y sin leer
// el reloj. Decisiones D1–D11 y P1–P13 en claude/DISENO-ENTRETENIMIENTO.md (Decisiones de la 7.7b):
//   - D2 / P4: una sola categoría de Películas viva; si la sync trae dos (creadas sin red en dos
//     celulares), la vigente es la más antigua (created_at, y el id si empatan) y las demás solo se
//     pueden borrar. El tipo no se elige ni se cambia al editar (P6).
//   - D3: la categoría contiene TODAS las películas de Pendiente; sus pestañas son Pendientes /
//     Viendo / Vistas = el estado del título (Pendiente / Mirando / Terminado).
//   - D5: cada película empezada o vista tiene una serie vinculada de 1 unidad en la categoría (una
//     fila de seasons, número 1, 1 capítulo); «Vista» = una fila de watch_history (P1). La fecha de
//     Vistas sale de esa fila; una Terminado de antes de la categoría no tiene fecha ni cuenta (D4).
//   - D11: ritmo «N por día» con días obligatorios, guardado como la lectura (frecuencia +N); sin
//     límite y sin K (P8). Unidad «Películas» (P11).
// Los filtros, la búsqueda y el orden reutilizan src/entertainment/backlogList.ts.

import { filterItems, sortItems, DEFAULT_ORDER, type ListFilters, type Order } from './backlogList';

type Row = Record<string, any>;

export const MOVIE_CATEGORY_TYPE = 'movie';

export const MOVIE_TABS = ['Pendientes', 'Viendo', 'Vistas'] as const;
export type MovieTab = typeof MOVIE_TABS[number];
export const TAB_STATUS: Record<MovieTab, string> = { Pendientes: 'Pendiente', Viendo: 'Mirando', Vistas: 'Terminado' };

const byCode = (x: string, y: string): number => (x < y ? -1 : x > y ? 1 : 0);
const isMoviesCategory = (c: Row): boolean => !!c && !c.deleted_at && c.type === MOVIE_CATEGORY_TYPE;

// P4: la categoría de Películas vigente (la viva más antigua) y las duplicadas.
export function moviesCategory(categories: Row[]): { vigente: Row | null; duplicadas: Row[] } {
    const vivas = (categories || []).filter(isMoviesCategory)
        .sort((a, b) => byCode(String(a.created_at ?? ''), String(b.created_at ?? '')) || byCode(String(a.id ?? ''), String(b.id ?? '')));
    return { vigente: vivas[0] || null, duplicadas: vivas.slice(1) };
}

export const isDuplicateMoviesCategory = (category: Row, categories: Row[]): boolean =>
    isMoviesCategory(category) && moviesCategory(categories).duplicadas.some((d) => d.id === category.id);

// D2 / P6: tipos que ofrece el formulario. Al crear: video y lectura, y películas solo si no hay una
// categoría de Películas viva. Al editar: una de Películas sigue siéndolo; video y lectura, como
// siempre (nunca películas).
export function categoryTypeOptions(categories: Row[], editingType: string | null = null): string[] {
    if (editingType === MOVIE_CATEGORY_TYPE) return [MOVIE_CATEGORY_TYPE];
    const base = ['video', 'reading'];
    if (editingType) return base;
    return moviesCategory(categories).vigente ? base : [...base, MOVIE_CATEGORY_TYPE];
}

// D11: el ritmo de Películas, solo «N por día» (N entero de 1 a 3 dígitos, ≥ 1) y al menos un día.
// El texto del estado es el mismo `frequency` del formulario; un «-» (el modo «1 cada N días» de la
// lectura) no se ofrece y cuenta como error.
export const MAX_DIGITOS_PELICULAS = 3;
export function validateMovieRhythm(form: { frequency: any; selectedDays: any }): { error: 'ritmo' | 'dias' } | { frequency: number } {
    const t = String(form.frequency ?? '').trim();
    if (!new RegExp(`^\\d{1,${MAX_DIGITOS_PELICULAS}}$`).test(t) || parseInt(t, 10) < 1) return { error: 'ritmo' };
    const dias = form.selectedDays;
    const hayDia = Array.isArray(dias) ? dias.length > 0 : !!dias && Object.values(dias).some((v) => Number(v) > 0);
    if (!hayDia) return { error: 'dias' };
    return { frequency: parseInt(t, 10) };
}
// Entrada del campo N: solo dígitos, máximo 3.
export const textoDeRitmoPeliculas = (entrada: any): string => String(entrada ?? '').replace(/\D/g, '').slice(0, MAX_DIGITOS_PELICULAS);

// P11: badge de la tarjeta de la categoría.
export function movieRhythmBadge(frequency: any): string {
    const f = Number(frequency) || 0;
    return f > 0 ? `${f} pelíc./día` : 'Sin ritmo';
}

// Acciones de la fila según la pestaña (el estado del título). Corrección de la 7.7b1 (D6 completa):
// en Pendientes, «Empezar» y «Vista» (directo); en Viendo, «Vista»; en Vistas, «Desmarcar».
export type MovieAction = 'empezar' | 'vista' | 'desmarcar';
export function movieActions(item: Row): MovieAction[] {
    if (!item) return [];
    if (item.status === 'Pendiente') return ['empezar', 'vista'];
    if (item.status === 'Mirando') return ['vista'];
    if (item.status === 'Terminado') return ['desmarcar'];
    return [];
}

// Las 3 páginas (Pendientes / Viendo / Vistas) con los filtros de Pendiente (etiquetas, año,
// búsqueda; sin subtipo) y su orden, y los contadores (el largo de cada página).
export function moviePages<T extends Row>(items: T[], f: ListFilters, order: Order = DEFAULT_ORDER):
    { pages: Record<MovieTab, T[]>; counts: Record<MovieTab, number> } {
    const sorted = sortItems((items || []).filter((it) => it && it.type === 'movie' && !it.deleted_at), order);
    const filtros = { ...f, subtype: 'Todos' };
    const pages = {} as Record<MovieTab, T[]>;
    const counts = {} as Record<MovieTab, number>;
    for (const tab of MOVIE_TABS) {
        pages[tab] = filterItems(sorted, TAB_STATUS[tab], filtros);
        counts[tab] = pages[tab].length;
    }
    return { pages, counts };
}

// D9 / D4: la fecha de una vista (epoch ms de su fila de historial) o, sin fila (Terminado de antes de
// la categoría), el texto que la reemplaza. `formatear` lo pone la pantalla (fecha local).
export const SIN_FECHA = 'Vista antes de la categoría';
export function seenLabel(item: Row, formatear: (ms: number) => string): string {
    const ms = Number(item && item.seen_at);
    return Number.isFinite(ms) && ms > 0 ? formatear(ms) : SIN_FECHA;
}

// Textos de la pantalla y de las hojas (D7, D8, P4, P5).
export const TEXTOS_PELICULAS = {
    vista: (titulo: string) => `Vista: ${titulo}`,
    deshacer: 'Deshacer',
    noDeshacerTitulo: 'No se pudo deshacer',
    noDeshacer: 'La película cambió en otra pantalla o con la sincronización.',
    desmarcarTitulo: 'Desmarcar',
    desmarcar: (titulo: string) => `¿Desmarcar «${titulo}»? Vuelve a Pendiente y se borra la fecha en que la viste.`,
    noDisponible: 'La película cambió en otra pantalla o con la sincronización. Revisa la lista.',
    estadoBloqueado: 'El estado lo cambia la categoría Películas.',
    borrarCategoria: 'Las películas que estás viendo vuelven a Pendiente; las vistas quedan en Terminado. Se borra el historial de la categoría.',
    duplicada: 'Hay más de una categoría de Películas. Usa la más antigua y borra esta.',
    errorRitmo: 'Las películas por día son obligatorias: un número entero de 1 o más.',
    errorDias: 'Elige al menos un día para ver películas.',
    ayudaRitmo: 'Cuenta solo los días marcados.',
};
