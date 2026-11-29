// «Deshacer» la última marca del Registro (Fase 7.6c, H13, H25 y P1). Módulo puro: sin React,
// SQLite, Alert ni db. Lo usa el repositorio (series.undoMarkWatched) dentro de su transacción y lo
// reexporta queue.ts para las pruebas.
//
// Al marcar, markEpisodesWatched devuelve una ficha con la fila creada y el estado de la serie antes
// y después. Deshacer solo escribe si nada cambió desde entonces:
//   - la serie sigue viva y su puntero, estado y last_watched_at son los de `after`;
//   - la fila creada sigue viva y es la más reciente viva de su capítulo.
// Si no cuadra (una sync u otra pantalla la cambió), no se escribe nada.

type Row = Record<string, any>;

export type SeriesSnapshot = { current_season: number | null; current_episode: number | null; status: string | null; last_watched_at: number | null };
export type MarkUndo = { historyIds: string[]; episode: { season: number; episode: number }; before: SeriesSnapshot; after: SeriesSnapshot };
export type UndoCheck = 'ok' | 'serieNoEsta' | 'serieCambio' | 'filaCambio';

// Lo que se guarda de la serie para comparar y restaurar (NULL y ausente se tratan igual).
export const snapshotOf = (s: Row): SeriesSnapshot => ({
    current_season: s.current_season ?? null,
    current_episode: s.current_episode ?? null,
    status: s.status ?? null,
    last_watched_at: s.last_watched_at ?? null,
});

const sameSnapshot = (a: SeriesSnapshot, b: SeriesSnapshot): boolean =>
    a.current_season === b.current_season && a.current_episode === b.current_episode && a.status === b.status
    && Number(a.last_watched_at ?? 0) === Number(b.last_watched_at ?? 0);

// serie: la fila viva de la serie (o null); latestId: el id de la fila viva más reciente del capítulo
// marcado (o null).
export function undoCheck(args: { undo: MarkUndo | null | undefined; serie: Row | null | undefined; latestId: string | null | undefined }): UndoCheck {
    const { undo, serie, latestId } = args;
    if (!undo || !Array.isArray(undo.historyIds) || undo.historyIds.length !== 1) return 'filaCambio';
    if (!serie) return 'serieNoEsta';
    if (!sameSnapshot(snapshotOf(serie), undo.after)) return 'serieCambio';
    if (!latestId || latestId !== undo.historyIds[0]) return 'filaCambio';
    return 'ok';
}
