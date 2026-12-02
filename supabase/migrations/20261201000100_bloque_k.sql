-- Fase 7.7a2 — bloque K y obra «completa» en lectura.
--
-- Solo aditiva: tres columnas nuevas y sus CHECK. No toca datos, no crea otros objetos y no edita
-- migraciones aplicadas.
--
-- entertainment_categories.block_size (integer, NULL o de 1 a 99):
--   K = «capítulos seguidos de cada obra» de una categoría de lectura (la del formulario, desde
--   mañana). NULL = 1 (categorías de antes); en video siempre NULL.
-- entertainment_quotas_history.block_size (integer, NULL o de 1 a 99):
--   K del período del historial de ritmo (un cambio de K rige desde mañana). NULL = la de la
--   categoría; la app la congela al cerrar el período.
-- series.read_whole (integer 0/1, NOT NULL, DEFAULT 0):
--   1 = la obra se lee «completa» (seguida, sin alternar). Las filas existentes quedan en 0 sin
--   reescribir la tabla.
--
-- Compatibilidad: una app anterior no envía las columnas (insert → NULL / DEFAULT 0; update → las
-- conserva). Una app nueva contra un servidor sin esta migración deja esas filas bloqueadas hasta
-- aplicar el SQL y tocar "Reintentar" (como la 7.4b y la 7.6a): por eso el SQL va ANTES del APK.
--
-- Privilegios (regla de la Fase 6.1): las columnas heredan los grants de cada tabla, que son por
-- tabla (migración 4/4). Se reafirman igual que en 4/4 (idempotente; scripts/probar-fase7-7a2.mjs
-- compara los privilegios antes y después en PGlite). RLS y políticas: sin cambios.

begin;

alter table public.entertainment_categories add column block_size integer;
alter table public.entertainment_categories add constraint entertainment_categories_block_size_check
    check (block_size is null or (block_size >= 1 and block_size <= 99));

alter table public.entertainment_quotas_history add column block_size integer;
alter table public.entertainment_quotas_history add constraint entertainment_quotas_history_block_size_check
    check (block_size is null or (block_size >= 1 and block_size <= 99));

alter table public.series add column read_whole integer not null default 0;
alter table public.series add constraint series_read_whole_check check (read_whole in (0, 1));

comment on column public.entertainment_categories.block_size is
    'K de lectura: capítulos seguidos de cada obra (1–99). NULL = 1; en video, NULL (Fase 7.7a2).';
comment on column public.entertainment_quotas_history.block_size is
    'K del período (1–99). NULL = la de la categoría; se congela al cerrar el período (Fase 7.7a2).';
comment on column public.series.read_whole is
    '1 = la obra se lee completa (seguida, sin alternar); 0 = alterna en bloques de K (Fase 7.7a2).';

revoke all on table public.entertainment_categories from anon, authenticated, public;
grant select, insert, update on table public.entertainment_categories to authenticated;

revoke all on table public.entertainment_quotas_history from anon, authenticated, public;
grant select, insert, update on table public.entertainment_quotas_history to authenticated;

revoke all on table public.series from anon, authenticated, public;
grant select, insert, update on table public.series to authenticated;

commit;
