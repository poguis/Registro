-- Verificación de la Fase 7.8a (migración 20261208000100_metadatos_externos.sql). SOLO LECTURA:
-- no es una migración y no escribe nada (un único SELECT, sin INSERT, UPDATE, DELETE ni DDL).
-- Se ejecuta a mano en el SQL Editor de cada proyecto (Registro Dev ahora; Poguis el día del APK de
-- producción) DESPUÉS de aplicar la migración. Devuelve 14 filas (orden | chequeo | valor | esperado |
-- ok), sin contenido de dominio; todas deben salir ok = true. Sin la migración no da error: las filas
-- 1–9 salen false.
with
col as (
    select column_name,
           data_type || '|' || is_nullable || '|' || coalesce(column_default, '(sin default)') as forma
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'backlog'
      and column_name in ('external_source', 'external_id', 'cover_url', 'release_status')
),
chk as (
    select con.conname, pg_get_constraintdef(con.oid) as def
    from pg_constraint con
    join pg_class c on c.oid = con.conrelid
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relname = 'backlog'
      and con.conname in ('backlog_external_source_check', 'backlog_release_status_check',
                          'backlog_external_id_check', 'backlog_external_pair_check',
                          'backlog_external_consistency_check', 'backlog_cover_url_check')
),
tabla as (
    select c.relrowsecurity
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relname = 'backlog'
),
priv_auth as (
    select string_agg(privilege_type, ',' order by privilege_type) as p
    from information_schema.role_table_grants
    where table_schema = 'public' and table_name = 'backlog' and grantee = 'authenticated'
),
priv_otros as (
    select count(*) as n
    from information_schema.role_table_grants
    where table_schema = 'public' and table_name = 'backlog' and grantee in ('anon', 'PUBLIC')
),
priv_col_otros as (
    select count(*) as n
    from information_schema.column_privileges
    where table_schema = 'public' and table_name = 'backlog'
      and column_name in ('external_source', 'external_id', 'cover_url', 'release_status')
      and grantee in ('anon', 'PUBLIC')
),
politicas as (
    select count(*) as n from pg_policies where schemaname = 'public' and tablename = 'backlog'
),
politica_delete as (
    select count(*) as n from pg_policies
    where schemaname = 'public' and tablename = 'backlog' and cmd in ('DELETE', 'ALL')
),
filas(orden, chequeo, valor, esperado) as (values
    (1, 'backlog.external_source: text, admite NULL, sin default',
        coalesce((select forma from col where column_name = 'external_source'), '(no existe)'), 'text|YES|(sin default)'),
    (2, 'backlog.external_id: text, admite NULL, sin default',
        coalesce((select forma from col where column_name = 'external_id'), '(no existe)'), 'text|YES|(sin default)'),
    (3, 'backlog.cover_url: text, admite NULL, sin default',
        coalesce((select forma from col where column_name = 'cover_url'), '(no existe)'), 'text|YES|(sin default)'),
    (4, 'backlog.release_status: text, admite NULL, sin default',
        coalesce((select forma from col where column_name = 'release_status'), '(no existe)'), 'text|YES|(sin default)'),
    (5, 'CHECK backlog_external_source_check (NULL, tvmaze, anilist u openlibrary)',
        coalesce((select def from chk where conname = 'backlog_external_source_check'), '(no existe)'),
        'CHECK (((external_source IS NULL) OR (external_source = ANY (ARRAY[''tvmaze''::text, ''anilist''::text, ''openlibrary''::text]))))'),
    (6, 'CHECK backlog_release_status_check (NULL, airing o finished)',
        coalesce((select def from chk where conname = 'backlog_release_status_check'), '(no existe)'),
        'CHECK (((release_status IS NULL) OR (release_status = ANY (ARRAY[''airing''::text, ''finished''::text]))))'),
    (7, 'CHECK backlog_external_id_check (1–64) y backlog_external_pair_check (fuente e id juntos)',
        coalesce((select def from chk where conname = 'backlog_external_id_check'), '(no existe)') || ' · ' ||
        coalesce((select def from chk where conname = 'backlog_external_pair_check'), '(no existe)'),
        'CHECK (((external_id IS NULL) OR ((char_length(external_id) >= 1) AND (char_length(external_id) <= 64)))) · CHECK (((external_source IS NULL) = (external_id IS NULL)))'),
    (8, 'CHECK backlog_external_consistency_check (sin fuente: sin id, portada ni estado)',
        coalesce((select def from chk where conname = 'backlog_external_consistency_check'), '(no existe)'),
        'CHECK (((external_source IS NOT NULL) OR ((external_id IS NULL) AND (cover_url IS NULL) AND (release_status IS NULL))))'),
    (9, 'CHECK backlog_cover_url_check (NULL o https y hasta 500)',
        coalesce((select def from chk where conname = 'backlog_cover_url_check'), '(no existe)'),
        'CHECK (((cover_url IS NULL) OR ((char_length(cover_url) <= 500) AND ("left"(cover_url, 8) = ''https://''::text))))'),
    (10, 'RLS activo en backlog',
        (select case when relrowsecurity then 'sí' else 'no' end from tabla), 'sí'),
    (11, 'authenticated: privilegios de tabla en backlog', coalesce((select p from priv_auth), '(ninguno)'), 'INSERT,SELECT,UPDATE'),
    (12, 'anon y PUBLIC: privilegios de tabla en backlog', (select n::text from priv_otros), '0'),
    (13, 'anon y PUBLIC: privilegios sobre las columnas nuevas', (select n::text from priv_col_otros), '0'),
    (14, 'políticas de backlog: 3, ninguna de DELETE', (select n::text from politicas) || '/' || (select n::text from politica_delete), '3/0')
)
select orden, chequeo, valor, esperado, valor = esperado as ok
from filas
order by orden;
