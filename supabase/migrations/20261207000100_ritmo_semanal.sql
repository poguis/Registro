-- Fase 7.7b2 — Películas: ritmo «N por semana».
--
-- Solo aditiva: dos columnas nuevas y sus CHECK. No toca datos, no crea otros objetos y no edita
-- migraciones aplicadas.
--
-- entertainment_categories.rhythm_period (text, NULL, 'day' o 'week'):
--   período del ritmo de una categoría de Películas (el del formulario, desde mañana). 'week' = «N
--   películas por semana» (de lunes a domingo); NULL = 'day' (todas las categorías de antes; video y
--   lectura siempre NULL).
-- entertainment_quotas_history.rhythm_period (text, NULL, 'day' o 'week'):
--   período del ritmo de cada período del historial (un cambio rige desde mañana). NULL = 'day'
--   SIEMPRE (no «el de la categoría»); la app solo escribe 'week' o NULL.
--
-- Compatibilidad: una app anterior no envía las columnas (insert → NULL; update → las conserva) y su
-- pull las ignora. Una app nueva contra un servidor sin esta migración deja esas filas bloqueadas
-- hasta aplicar el SQL y tocar "Reintentar" (como la 7.4b, la 7.6a y la 7.7a2): por eso el SQL va
-- ANTES del APK.
--
-- Privilegios (regla de la Fase 6.1): las columnas heredan los grants de cada tabla, que son por
-- tabla (migración 4/4). Se reafirman igual que en 4/4 (idempotente; scripts/probar-fase7-7b2.mjs
-- compara los privilegios antes y después en PGlite). RLS y políticas: sin cambios.

begin;

alter table public.entertainment_categories add column rhythm_period text;
alter table public.entertainment_categories add constraint entertainment_categories_rhythm_period_check
    check (rhythm_period is null or rhythm_period in ('day', 'week'));

alter table public.entertainment_quotas_history add column rhythm_period text;
alter table public.entertainment_quotas_history add constraint entertainment_quotas_history_rhythm_period_check
    check (rhythm_period is null or rhythm_period in ('day', 'week'));

comment on column public.entertainment_categories.rhythm_period is
    'Período del ritmo de Películas: week = N por semana (lunes a domingo); NULL o day = N por día (Fase 7.7b2).';
comment on column public.entertainment_quotas_history.rhythm_period is
    'Período del ritmo del período del historial: week o day; NULL = day siempre (Fase 7.7b2).';

revoke all on table public.entertainment_categories from anon, authenticated, public;
grant select, insert, update on table public.entertainment_categories to authenticated;

revoke all on table public.entertainment_quotas_history from anon, authenticated, public;
grant select, insert, update on table public.entertainment_quotas_history to authenticated;

commit;
