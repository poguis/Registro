-- Fase 7.7b1 — Películas con ritmo: el tipo 'movie' en las categorías de entretenimiento.
--
-- Cambia SOLO el CHECK entertainment_categories_type_check: de ('video', 'reading') a
-- ('video', 'reading', 'movie'). Se borra y se vuelve a crear con el mismo nombre, dentro de la misma
-- transacción. No toca datos (todas las filas existentes son 'video' o 'reading', que el CHECK nuevo
-- sigue aceptando), no crea objetos y no edita migraciones aplicadas.
--
-- Compatibilidad:
--   a) una app anterior (1.4.14 o antes) deja de sincronizar en cuanto recibe una categoría 'movie'
--      (su CHECK local no la acepta y el pull de esa tabla falla), hasta actualizarla. Producción
--      (1.4.12) no se ve afectada mientras Poguis no reciba esta migración;
--   b) una app nueva (1.4.15) contra un servidor sin esta migración: la categoría 'movie' queda
--      bloqueada (23514) y sus hijas esperan al padre; tras aplicar el SQL y tocar "Reintentar",
--      converge sin perder nada. Por eso el SQL va ANTES del APK.
--
-- Privilegios (regla de la Fase 6.1): no se crea ningún objeto. Los grants de la tabla se reafirman
-- igual que en la migración 4/4 (idempotente; scripts/probar-fase7-7b1.mjs compara los privilegios
-- antes y después en PGlite). RLS y políticas: sin cambios.

begin;

alter table public.entertainment_categories drop constraint entertainment_categories_type_check;
alter table public.entertainment_categories add constraint entertainment_categories_type_check
    check (type in ('video', 'reading', 'movie'));

revoke all on table public.entertainment_categories from anon, authenticated, public;
grant select, insert, update on table public.entertainment_categories to authenticated;

commit;
