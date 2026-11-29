import { hasSeasonRows, pointerOf, watchedCount, type EpisodeRef } from './queue';

// Corrección O17 de la 7.6b (decisiones H20–H23): en una serie u obra con vistos no se editan las
// temporadas ya vistas. Módulo puro, compartido por video y lectura (temporada = parte, capítulo =
// tomo; los textos son de cada pantalla). Sin React, SQLite, Alert ni db. Lo reexporta seriesDetail.ts
// (las pantallas importan ese módulo y los arneses de prueba lo inyectan entero).
//
// La regla se calcula con la serie GUARDADA (su puntero current_* y su estructura), nunca con lo que
// se va escribiendo en el formulario:
//   - temporadas anteriores a la del puntero: bloqueadas (capítulos, capítulo 0, quitarlas);
//   - temporada del puntero: se puede aumentar y bajar solo hasta el capítulo del puntero (H23); su
//     capítulo 0 queda bloqueado;
//   - temporadas posteriores y nuevas: libres (con al menos 1 capítulo, O4);
//   - la temporada 0 sigue la misma regla por su número; con vistos no se agrega ni se quita;
//   - sin vistos (watched_count = 0), o sin filas de temporada (P2: el modelo de 999), todo libre.
// En una serie abierta el puntero es el siguiente a ver; en una cerrada, el último visto: la regla es
// la misma. En Nueva tras «Volver a ver» el puntero es el inicio de la vuelta (H16).

type Row = Record<string, any>;

export type SavedSeason = { number: number; episodes: number; zero: boolean };
export type StructureLocks = { pointer: EpisodeRef; saved: SavedSeason[] };
export type SeasonEditState = { estado: 'libre' } | { estado: 'vista' } | { estado: 'minimo'; minimo: number };

// Bloqueos de la serie guardada, o null si todo está libre (al crear, sin vistos o sin temporadas).
export function structureLocks(series: Row | null | undefined): StructureLocks | null {
    if (!series || watchedCount(series) <= 0 || !hasSeasonRows(series)) return null;
    const saved = series.seasons
        .map((s: Row) => ({ number: Number(s.season_number), episodes: Number(s.episode_count) || 0, zero: !!s.has_episode_zero }))
        .sort((a: SavedSeason, b: SavedSeason) => a.number - b.number);
    return { pointer: pointerOf(series), saved };
}

// Estado de edición de una temporada (por número; también la T0 y las nuevas).
export function seasonEditState(locks: StructureLocks | null, number: any): SeasonEditState {
    if (!locks) return { estado: 'libre' };
    const n = Number(number);
    if (n < locks.pointer.season) return { estado: 'vista' };
    if (n === locks.pointer.season) return { estado: 'minimo', minimo: locks.pointer.episode };
    return { estado: 'libre' };
}

// «Capítulo 0» de una temporada: bloqueado en las anteriores y en la del puntero.
export const episodeZeroLocked = (locks: StructureLocks | null, number: any): boolean =>
    !!locks && Number(number) <= locks.pointer.season;

// «Temporada 0 (especiales)»: con vistos no se agrega (quedaría antes del puntero) ni se quita.
export const seasonZeroLocked = (locks: StructureLocks | null): boolean => !!locks;

// «− Temporada» quita la última temporada numerada: solo si está libre.
export function canRemoveLastSeason(locks: StructureLocks | null, rows: Row[]): boolean {
    if (!locks) return true;
    const numbered = (rows || []).filter((r) => Number(r.number) >= 1);
    if (numbered.length === 0) return true;
    const last = numbered.reduce((m, r) => Math.max(m, Number(r.number)), 0);
    return seasonEditState(locks, last).estado === 'libre';
}

// Defensa al guardar (validateSeriesForm): el formulario respeta los bloqueos de la serie guardada.
// 'temporadaVista': una temporada anterior al puntero cambió, se quitó o se agregó (p. ej. una T0
// nueva), o la temporada del puntero se quitó o cambió su capítulo 0 (P3). 'temporadaMinimo' (con el
// puntero como ref): la temporada del puntero quedó con menos capítulos que el capítulo del puntero.
export function checkStructureLocks(locks: StructureLocks | null, rows: Row[]):
    null | { error: 'temporadaVista' } | { error: 'temporadaMinimo'; ref: EpisodeRef } {
    if (!locks) return null;
    const p = locks.pointer;
    const list = rows || [];
    const rowOf = (n: number) => list.find((r) => Number(r.number) === n) || null;
    for (const s of locks.saved.filter((x) => x.number < p.season)) {
        const r = rowOf(s.number);
        if (!r || parseInt(r.episodes) !== s.episodes || !!r.zero !== s.zero) return { error: 'temporadaVista' };
    }
    if (list.some((r) => Number(r.number) < p.season && !locks.saved.some((s) => s.number === Number(r.number)))) {
        return { error: 'temporadaVista' };
    }
    const savedPointerSeason = locks.saved.find((s) => s.number === p.season);
    if (savedPointerSeason) {
        const r = rowOf(p.season);
        if (!r || !!r.zero !== savedPointerSeason.zero) return { error: 'temporadaVista' };
        if (!(parseInt(r.episodes) >= p.episode)) return { error: 'temporadaMinimo', ref: { ...p } };
    }
    return null;
}
