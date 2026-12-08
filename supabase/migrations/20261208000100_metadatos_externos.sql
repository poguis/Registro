-- Fase 7.8a — Búsqueda en internet: metadatos externos del título de Pendiente.
--
-- Solo aditiva: cuatro columnas nuevas en backlog y sus CHECK. No toca datos, no crea otros objetos
-- y no edita migraciones aplicadas.
--
-- backlog.external_source (text, NULL, 'tvmaze' | 'anilist' | 'openlibrary'): fuente del resultado
--   elegido en «Buscar en internet» (series → TVmaze; anime y manga → AniList; libros → Open Library).
-- backlog.external_id (text, NULL, 1–64 caracteres): id del título en esa fuente (TVmaze y AniList:
--   el id numérico como texto; Open Library: la clave de la obra sin el prefijo /works/).
-- backlog.cover_url (text, NULL, https, hasta 500 caracteres): URL de la portada mediana. En la 7.8a
--   solo se guarda el texto; la app no descarga ningún archivo.
-- backlog.release_status (text, NULL, 'airing' | 'finished'): en emisión / publicación o finalizada.
--
-- Consistencia: external_source y external_id van juntos (los dos NULL o los dos con valor), y sin
-- fuente no hay portada ni estado.
--
-- Compatibilidad: una app anterior no envía las columnas (insert → NULL; update → las conserva) y su
-- pull las ignora. Una app nueva contra un servidor sin esta migración deja las filas de backlog
-- bloqueadas hasta aplicar el SQL y tocar "Reintentar" (como la 7.5, la 7.5b1 y la 7.7b2): por eso
-- el SQL va ANTES del APK.
--
-- Privilegios (regla de la Fase 6.1): las columnas heredan los grants de la tabla, que son por tabla
-- (migración 4/4). Se reafirman igual que en 4/4 (idempotente; scripts/probar-fase7-8a.mjs compara
-- los privilegios antes y después en PGlite). RLS y políticas: sin cambios.

begin;

alter table public.backlog add column external_source text;
alter table public.backlog add column external_id text;
alter table public.backlog add column cover_url text;
alter table public.backlog add column release_status text;

alter table public.backlog add constraint backlog_external_source_check
    check (external_source is null or external_source in ('tvmaze', 'anilist', 'openlibrary'));
alter table public.backlog add constraint backlog_release_status_check
    check (release_status is null or release_status in ('airing', 'finished'));
alter table public.backlog add constraint backlog_external_id_check
    check (external_id is null or char_length(external_id) between 1 and 64);
alter table public.backlog add constraint backlog_external_pair_check
    check ((external_source is null) = (external_id is null));
alter table public.backlog add constraint backlog_external_consistency_check
    check (external_source is not null or (external_id is null and cover_url is null and release_status is null));
alter table public.backlog add constraint backlog_cover_url_check
    check (cover_url is null or (char_length(cover_url) <= 500 and left(cover_url, 8) = 'https://'));

comment on column public.backlog.external_source is
    'Fuente de los metadatos: tvmaze, anilist u openlibrary; NULL = sin búsqueda (Fase 7.8a).';
comment on column public.backlog.external_id is
    'Id del título en la fuente externa (Fase 7.8a).';
comment on column public.backlog.cover_url is
    'URL https de la portada mediana en la fuente externa (Fase 7.8a).';
comment on column public.backlog.release_status is
    'airing = en emisión o publicación; finished = finalizada; NULL = desconocido (Fase 7.8a).';

revoke all on table public.backlog from anon, authenticated, public;
grant select, insert, update on table public.backlog to authenticated;

commit;
