import { blockStartOffset, currentRound, isBefore, nextEpisode, pointerOf, type Bloque, type EpisodeRef } from './queue';
import { defaultStart, isValidEpisode, startOf } from './start';

// Reanudar una serie u obra En espera o Terminado (Fase 7.6b, O3; decisiones H5–H10 y H16–H19 en
// claude/DISENO-ENTRETENIMIENTO.md). Módulo puro, compartido por video y lectura (en lectura,
// temporada = parte y capítulo = tomo; los textos son de cada pantalla). Sin React, SQLite, Alert
// ni db. seriesDetail.ts lo reexporta (las pantallas y los arneses de prueba usan ese módulo).
//
// - «Continuar» (H8, H17): Mirando, con el puntero en el capítulo siguiente al último visto; no
//   toca initial_*. Sin capítulos nuevos → 'noNew' (H6).
// - «Volver a ver» (H7, H8, H19): Nueva, con puntero = initial_* = el inicio elegido; el historial
//   se conserva (sigue contando para el ritmo).
// - Las dos van al final de la vuelta en curso como una serie nueva (H8): interleave_offset =
//   r0(otras) − vistos y sort_order = MAX + 1 (lo calcula el repositorio, R9). Sin otras series en
//   la cola, el offset no cambia (P1, el mismo criterio que E3).

type Row = Record<string, any>;

const idOf = (s: Row) => s.id ?? s.s_id;

// ¿Muestra «Reanudar»? Solo En espera y Terminado (H5).
export const canResume = (series: Row): boolean =>
    !!series && (series.status === 'En espera' || series.status === 'Terminado');

export type ContinueDecision =
    | { kind: 'continue'; pointer: EpisodeRef }
    | { kind: 'noNew' }
    | { kind: 'none' };

// «Continuar» (P9): en una serie cerrada el puntero es el último visto (la misma convención que la
// grilla); el siguiente salta temporadas vacías y huecos y entra en el capítulo 0 si la temporada lo
// tiene. Los capítulos agregados ANTES del puntero no son "nuevos".
export function decideContinue(series: Row): ContinueDecision {
    if (!canResume(series)) return { kind: 'none' };
    const p = pointerOf(series);
    const next = nextEpisode(series, p.season, p.episode);
    return next ? { kind: 'continue', pointer: next } : { kind: 'noNew' };
}

// Inicio que propone «Volver a ver» (H19): el inicio por defecto (T1 C1 o el primero válido).
export const defaultRewatchStart = (series: Row): EpisodeRef => defaultStart(series) || { season: 1, episode: 1 };

export type RewatchDecision =
    | { kind: 'rewatch'; status: 'Nueva'; pointer: EpisodeRef; initial: EpisodeRef }
    | { kind: 'error'; code: 'inicioInexistente'; ref: EpisodeRef | null }
    | { kind: 'none' };

// «Volver a ver»: el inicio elegido tiene que existir en la estructura.
export function decideRewatch(series: Row, start: EpisodeRef | null): RewatchDecision {
    if (!canResume(series)) return { kind: 'none' };
    if (!start || !isValidEpisode(series, start)) return { kind: 'error', code: 'inicioInexistente', ref: start };
    const ref = { season: start.season, episode: start.episode };
    return { kind: 'rewatch', status: 'Nueva', pointer: ref, initial: { ...ref } };
}

// Colocación de H8 (también P2: la grilla que reabre una serie cerrada, después de `marked`
// capítulos marcados): su próximo pendiente sale en la vuelta en curso (r0 de las OTRAS series en la
// cola) y, con sort_order = MAX + 1, al final de esa vuelta. Sin otras series en la cola, el offset
// no cambia (P1).
// 7.7a2 (D10): en lectura (`bloque`), con un BLOQUE COMPLETO: el primer pendiente queda al inicio de
// un bloque de la vuelta r0 (blockStartOffset). Sin `bloque`, lo de siempre (r0 − vistos).
export function resumePlacement(series: Row, list: Row[], marked = 0, bloque?: Bloque | null): { interleaveOffset: number } {
    const others = (list || []).filter((s) => idOf(s) !== idOf(series));
    const r0 = currentRound(others, bloque);
    if (r0 === null) return { interleaveOffset: series.interleave_offset || 0 };
    return { interleaveOffset: blockStartOffset(series, r0, bloque, marked) };
}

// ✕ del Registro (P4): solo se desmarca un capítulo de la vuelta actual, entre el inicio y el
// último visto (el puntero en una serie cerrada; el anterior al puntero en una abierta). Una fila de
// una vuelta anterior (tras «Volver a ver» o «Reiniciar») no se toca: se conserva (H7). Sin la serie
// en la lista (por ejemplo, pausada) no se aplica la guarda: el comportamiento de siempre.
export function canUnmarkFromRegistry(series: Row | null | undefined, ref: EpisodeRef): boolean {
    if (!series) return true;
    if (isBefore(ref, startOf(series))) return false;
    const p = pointerOf(series);
    return canResume(series) ? !isBefore(p, ref) : isBefore(ref, p);
}
