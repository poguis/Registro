import { getAbsoluteEpisodeCount } from '../services/backlogUtils';
import {
    firstEpisodeOf, firstValidFrom, hasSeasonRows, isBefore, maxSeasonOf, minSeasonOf, pointerOf, seasonRowOf, watchedCount,
    type EpisodeRef,
} from './queue';

// Punto de inicio de una serie u obra (Fase 7.6a, decisiones H1–H4). Módulo puro, compartido por
// video y lectura (en lectura, temporada = parte y capítulo = tomo; los textos son de cada pantalla).
// Sin React, SQLite, Alert ni db.
//
// - El inicio de la vuelta actual se guarda en initial_season / initial_episode (H3: las columnas
//   que desde la 7.4a no contaban; cambia su significado). Por defecto T1 C1 (H2).
// - Los capítulos anteriores al inicio no cuentan: en la grilla se ven atenuados y el % de la
//   tarjeta se calcula desde el inicio.
// - El inicio solo se edita mientras la serie no tenga vistos (H4: watched_count = 0) o siga en
//   Nueva (H16, 7.6b: tras «Volver a ver»).

type Row = Record<string, any>;

// Estructura de temporadas a partir de las filas del formulario: { number, episodes, zero }.
// Solo las filas con al menos 1 capítulo (O4: toda temporada, también la T0, necesita el capítulo 1).
export function structureFromRows(rows: Row[]): Row {
    const seasons = (rows || [])
        .filter((r) => parseInt(r.episodes) > 0)
        .map((r) => ({ season_number: Number(r.number), episode_count: parseInt(r.episodes), has_episode_zero: r.zero ? 1 : 0 }))
        .sort((a, b) => a.season_number - b.season_number);
    return { seasons };
}

// ¿Existe ese capítulo en la estructura? (temporada guardada con capítulos, entre su primero y N).
export function isValidEpisode(series: Row, ref: { season: any; episode: any } | null): boolean {
    if (!ref) return false;
    const s = ref.season, e = ref.episode;
    if (!Number.isInteger(s) || !Number.isInteger(e)) return false;
    if (!hasSeasonRows(series)) return s >= 1 && s <= maxSeasonOf(series) && e >= 1 && e <= 999;
    const row = seasonRowOf(series, s);
    if (!row || !(row.episode_count > 0)) return false;
    return e >= firstEpisodeOf(series, s) && e <= row.episode_count;
}

// Primer capítulo de toda la serie (T0 C0 si existen), o null si no tiene ninguno.
export const firstEpisodeOverall = (series: Row): EpisodeRef | null => {
    const s = minSeasonOf(series);
    return firstValidFrom(series, s, firstEpisodeOf(series, s));
};

// Inicio por defecto (H2): T1 C1; si no existe, el primer capítulo válido.
export function defaultStart(series: Row): EpisodeRef | null {
    const base = { season: 1, episode: 1 };
    return isValidEpisode(series, base) ? base : firstEpisodeOverall(series);
}

// Inicio de la vuelta actual (initial_*). NULL se toma como 1 y un 0 sin T0 / sin C0 como 1, igual
// que el puntero (P9); un inicio que no existe en la estructura sube al siguiente válido (o al
// inicio por defecto).
export function startOf(series: Row): EpisodeRef {
    let s = series.initial_season;
    if (!Number.isInteger(s) || (s === 0 && !seasonRowOf(series, 0))) s = s || 1;
    let e = series.initial_episode;
    if (!Number.isInteger(e) || (e === 0 && firstEpisodeOf(series, s) !== 0)) e = e || 1;
    const ref = { season: s, episode: e };
    if (!hasSeasonRows(series) || isValidEpisode(series, ref)) return ref;
    return firstValidFrom(series, s, e) || defaultStart(series) || ref;
}

// ¿El capítulo está antes del inicio? (no cuenta; en la grilla se ve atenuado).
export const isBeforeStart = (series: Row, ref: EpisodeRef): boolean => isBefore(ref, startOf(series));

// H4 + H16 (7.6b): el inicio se puede cambiar mientras la serie no tenga vistos O siga en Nueva (sin
// vistos en la vuelta actual: tras «Volver a ver» el historial de la vuelta anterior se conserva y no
// lo bloquea). Para una serie nueva da lo mismo que la regla de la 7.6a.
export const startLocked = (series: Row): boolean => watchedCount(series) > 0 && series.status !== 'Nueva';

// Números de capítulo de una temporada, en orden: 0..N con la marca, 1..N sin ella.
export function chapterNumbers(season: Row): number[] {
    const n = season && season.episode_count > 0 ? season.episode_count : 0;
    if (n === 0) return [];
    const first = season.has_episode_zero ? 0 : 1;
    return Array.from({ length: n - first + 1 }, (_, i) => first + i);
}

export type CellState = 'antes' | 'visto' | 'actual' | 'pendiente';

// Estado de una celda de la grilla de progreso: la regla de antes (visto = antes del puntero; actual =
// el puntero si no está Terminado) más la capa "antes del inicio".
// 7.6b (ajuste 2): en Terminado el puntero es el último visto, así que visto = hasta el puntero
// (incluido) y lo que va después (capítulos agregados al editarla) se ve pendiente; antes, todo se
// pintaba visto. Con la serie en el último capítulo da lo mismo que antes.
export function chapterCellState(series: Row, s: number, e: number): CellState {
    const ref = { season: s, episode: e };
    if (isBeforeStart(series, ref)) return 'antes';
    if (series.status === 'Terminado') return isBefore(pointerOf(series), ref) ? 'pendiente' : 'visto';
    const ptr = pointerOf(series);
    if (isBefore(ref, ptr)) return 'visto';
    if (ptr.season === s && ptr.episode === e) return 'actual';
    return 'pendiente';
}

// Capítulos totales de la estructura (cada temporada con capítulos: N, más 1 si tiene C0).
const totalEpisodes = (series: Row): number =>
    (series.seasons || []).reduce((a: number, sea: Row) => a + (sea.episode_count > 0 ? sea.episode_count + (sea.has_episode_zero ? 1 : 0) : 0), 0);

// % de la tarjeta desde el inicio (H3). El puntero es el siguiente capítulo; en En espera y
// Terminado es el último visto (P4: en En espera ahora también cuenta). null sin temporadas.
// 7.6b (ajuste 2): Terminado se cuenta como En espera (hasta el puntero, incluido), así que los
// capítulos agregados al editarla bajan el % (1×3 → 1×4: 75 % (3/4)); antes quedaba en 100 %.
export function progressFromStart(series: Row): { done: number; total: number; percent: number } | null {
    if (!hasSeasonRows(series)) return null;
    const start = startOf(series);
    const before = getAbsoluteEpisodeCount(series, start.season, start.episode);
    const total = Math.max(0, totalEpisodes(series) - before);
    if (total === 0) return null;
    const closed = series.status === 'En espera' || series.status === 'Terminado';
    const ptr = pointerOf(series);
    let done = getAbsoluteEpisodeCount(series, ptr.season, ptr.episode) - before + (closed ? 1 : 0);
    done = Math.min(total, Math.max(0, done));
    return { done, total, percent: Math.round((done / total) * 100) };
}
