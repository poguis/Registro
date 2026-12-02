-- Verificación de la Fase 7.7a2 (migración 20261201000100_bloque_k.sql). SOLO LECTURA:
-- no es una migración y no escribe nada (un único SELECT, sin INSERT, UPDATE, DELETE ni DDL).
-- Se ejecuta a mano en el SQL Editor de cada proyecto (Registro Dev ahora; Poguis el día del APK de
-- producción) DESPUÉS de aplicar la migración. Devuelve 11 filas (orden | chequeo | valor | esperado |
-- ok), sin contenido de dominio; todas deben salir ok = true. Sin la migración no da error: las filas
-- 1–6 salen false.
with
col as (
    select table_name, column_name,
           data_type || '|' || is_nullable || '|' || coalesce(column_default, '(sin default)') as forma
    from information_schema.columns
    where table_schema = 'public'
      and ((table_name in ('entertainment_categories', 'entertainment_quotas_history') and column_name = 'block_size')
           or (table_name = 'series' and column_name = 'read_whole'))
),
chk as (
    select con.conname, pg_get_constraintdef(con.oid) as def
    from pg_constraint con
    join pg_class c on c.oid = con.conrelid
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and con.conname in ('entertainment_categories_block_size_check', 'entertainment_quotas_history_block_size_check', 'series_read_whole_check')
),
tablas as (
    select c.relname, c.relrowsecurity
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relname in ('entertainment_categories', 'entertainment_quotas_history', 'series')
),
priv_auth as (
    select table_name, string_agg(privilege_type, ',' order by privilege_type) as p
    from information_schema.role_table_grants
    where table_schema = 'public' and table_name in ('entertainment_categories', 'entertainment_quotas_history', 'series')
      and grantee = 'authenticated'
    group by table_name
),
priv_otros as (
    select count(*) as n
    from information_schema.role_table_grants
    where table_schema = 'public' and table_name in ('entertainment_categories', 'entertainment_quotas_history', 'series')
      and grantee in ('anon', 'PUBLIC')
),
priv_col_otros as (
    select count(*) as n
    from information_schema.column_privileges
    where table_schema = 'public'
      and ((table_name in ('entertainment_categories', 'entertainment_quotas_history') and column_name = 'block_size')
           or (table_name = 'series' and column_name = 'read_whole'))
      and grantee in ('anon', 'PUBLIC')
),
politicas as (
    select count(*) as n from pg_policies
    where schemaname = 'public' and tablename in ('entertainment_categories', 'entertainment_quotas_history', 'series')
),
politica_delete as (
    select count(*) as n from pg_policies
    where schemaname = 'public' and tablename in ('entertainment_categories', 'entertainment_quotas_history', 'series')
      and cmd in ('DELETE', 'ALL')
),
filas(orden, chequeo, valor, esperado) as (values
    (1, 'entertainment_categories.block_size: integer, admite NULL, sin default',
        coalesce((select forma from col where table_name = 'entertainment_categories'), '(no existe)'), 'integer|YES|(sin default)'),
    (2, 'CHECK entertainment_categories_block_size_check (NULL o 1–99)',
        coalesce((select def from chk where conname = 'entertainment_categories_block_size_check'), '(no existe)'),
        'CHECK (((block_size IS NULL) OR ((block_size >= 1) AND (block_size <= 99))))'),
    (3, 'entertainment_quotas_history.block_size: integer, admite NULL, sin default',
        coalesce((select forma from col where table_name = 'entertainment_quotas_history'), '(no existe)'), 'integer|YES|(sin default)'),
    (4, 'CHECK entertainment_quotas_history_block_size_check (NULL o 1–99)',
        coalesce((select def from chk where conname = 'entertainment_quotas_history_block_size_check'), '(no existe)'),
        'CHECK (((block_size IS NULL) OR ((block_size >= 1) AND (block_size <= 99))))'),
    (5, 'series.read_whole: integer, NO admite NULL, default 0',
        coalesce((select forma from col where table_name = 'series'), '(no existe)'), 'integer|NO|0'),
    (6, 'CHECK series_read_whole_check (0 o 1)',
        coalesce((select def from chk where conname = 'series_read_whole_check'), '(no existe)'), 'CHECK ((read_whole = ANY (ARRAY[0, 1])))'),
    (7, 'RLS activo en las 3 tablas',
        (select count(*) filter (where relrowsecurity)::text || '/' || count(*)::text from tablas), '3/3'),
    (8, 'authenticated: privilegios de tabla en las 3',
        coalesce((select string_agg(table_name || '=' || p, '; ' order by table_name) from priv_auth), '(ninguno)'),
        'entertainment_categories=INSERT,SELECT,UPDATE; entertainment_quotas_history=INSERT,SELECT,UPDATE; series=INSERT,SELECT,UPDATE'),
    (9, 'anon y PUBLIC: privilegios de tabla en las 3', (select n::text from priv_otros), '0'),
    (10, 'anon y PUBLIC: privilegios sobre las columnas nuevas', (select n::text from priv_col_otros), '0'),
    (11, 'políticas: 3 por tabla (9), ninguna de DELETE', (select n::text from politicas) || '/' || (select n::text from politica_delete), '9/0')
)
select orden, chequeo, valor, esperado, valor = esperado as ok
from filas
order by orden;
