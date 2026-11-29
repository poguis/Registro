-- Fase 7.6a — capítulo 0 por temporada.
--
-- Solo aditiva: una columna nueva en public.seasons, NOT NULL con DEFAULT 0 (las filas existentes
-- quedan en 0 sin reescribir la tabla), y su CHECK. No toca datos, no crea otros objetos y no edita
-- migraciones aplicadas. La temporada 0 es una fila de seasons con season_number = 0: no necesita
-- esquema nuevo. No hay CHECK numéricos sobre temporadas ni capítulos que ampliar.
--
-- has_episode_zero (integer 0/1):
--   1 = la temporada tiene capítulo 0 (antes del 1); 0 = empieza en el 1;
--   episode_count no lo incluye: sigue siendo la cantidad de capítulos 1..N (total N + 1 con el 0).
--
-- Compatibilidad: una app anterior no envía la columna (insert → DEFAULT 0; update → la conserva).
-- Una app nueva contra un servidor sin esta migración deja esas filas bloqueadas hasta aplicar el SQL
-- y tocar "Reintentar" (como la 7.4b): por eso el SQL va ANTES del APK.
--
-- Privilegios (regla de la Fase 6.1): la columna hereda los grants de la tabla, que son por tabla
-- (migración 4/4). Se reafirman igual que en 4/4 (idempotente; scripts/probar-fase7-6a.mjs compara
-- los privilegios antes y después en PGlite). RLS y políticas: sin cambios.

begin;

alter table public.seasons add column has_episode_zero integer not null default 0;

alter table public.seasons add constraint seasons_has_episode_zero_check check (has_episode_zero in (0, 1));

comment on column public.seasons.has_episode_zero is
    '1 = la temporada tiene capítulo 0 (antes del 1); 0 = empieza en el 1. episode_count no lo incluye (Fase 7.6a).';

revoke all on table public.seasons from anon, authenticated, public;
grant select, insert, update on table public.seasons to authenticated;

commit;
