-- Verificación de la Fase 7.7b2 (migración 20261207000100_ritmo_semanal.sql). SOLO LECTURA:
-- no es una migración y no escribe nada (un único SELECT, sin INSERT, UPDATE, DELETE ni DDL).
-- Se ejecuta a mano en el SQL Editor de cada proyecto (Registro Dev ahora; Poguis el día del APK de
-- producción) DESPUÉS de aplicar la migración. Devuelve 9 filas (orden | chequeo | valor | esperado |
-- ok), sin contenido de dominio; todas deben salir ok = true. Sin la migración no da error: las filas
-- 1–4 salen false.
with
col as (
    select table_name,
           data_type || '|' || is_nullable || '|' || coalesce(column_default, '(sin default)') as forma
    from information_schema.columns
    where table_schema = 'public'
      and table_name in ('entertainment_categories', 'entertainment_quotas_history')
      and column_name = 'rhythm_period'
),
chk as (
    select con.conname, pg_get_constraintdef(con.oid) as def
    from pg_constraint con
    join pg_class c on c.oid = con.conrelid
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and con.conname in ('entertainment_categories_rhythm_period_check', 'entertainment_quotas_history_rhythm_period_check')
),
tablas as (
    select c.relname, c.relrowsecurity
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relname in ('entertainment_categories', 'entertainment_quotas_history')
),
priv_auth as (
    select table_name, string_agg(privilege_type, ',' order by privilege_type) as p
    from information_schema.role_table_grants
    where table_schema = 'public' and table_name in ('entertainment_categories', 'entertainment_quotas_history')
      and grantee = 'authenticated'
    group by table_name
),
priv_otros as (
    select count(*) as n
    from information_schema.role_table_grants
    where table_schema = 'public' and table_name in ('entertainment_categories', 'entertainment_quotas_history')
      and grantee in ('anon', 'PUBLIC')
),
priv_col_otros as (
    select count(*) as n
    from information_schema.column_privileges
    where table_schema = 'public'
      and table_name in ('entertainment_categories', 'entertainment_quotas_history')
      and column_name = 'rhythm_period'
      and grantee in ('anon', 'PUBLIC')
),
politicas as (
    select count(*) as n from pg_policies
    where schemaname = 'public' and tablename in ('entertainment_categories', 'entertainment_quotas_history')
),
politica_delete as (
    select count(*) as n from pg_policies
    where schemaname = 'public' and tablename in ('entertainment_categories', 'entertainment_quotas_history')
      and cmd in ('DELETE', 'ALL')
),
filas(orden, chequeo, valor, esperado) as (values
    (1, 'entertainment_categories.rhythm_period: text, admite NULL, sin default',
        coalesce((select forma from col where table_name = 'entertainment_categories'), '(no existe)'), 'text|YES|(sin default)'),
    (2, 'CHECK entertainment_categories_rhythm_period_check (NULL, day o week)',
        coalesce((select def from chk where conname = 'entertainment_categories_rhythm_period_check'), '(no existe)'),
        'CHECK (((rhythm_period IS NULL) OR (rhythm_period = ANY (ARRAY[''day''::text, ''week''::text]))))'),
    (3, 'entertainment_quotas_history.rhythm_period: text, admite NULL, sin default',
        coalesce((select forma from col where table_name = 'entertainment_quotas_history'), '(no existe)'), 'text|YES|(sin default)'),
    (4, 'CHECK entertainment_quotas_history_rhythm_period_check (NULL, day o week)',
        coalesce((select def from chk where conname = 'entertainment_quotas_history_rhythm_period_check'), '(no existe)'),
        'CHECK (((rhythm_period IS NULL) OR (rhythm_period = ANY (ARRAY[''day''::text, ''week''::text]))))'),
    (5, 'RLS activo en las 2 tablas',
        (select count(*) filter (where relrowsecurity)::text || '/' || count(*)::text from tablas), '2/2'),
    (6, 'authenticated: privilegios de tabla en las 2',
        coalesce((select string_agg(table_name || '=' || p, '; ' order by table_name) from priv_auth), '(ninguno)'),
        'entertainment_categories=INSERT,SELECT,UPDATE; entertainment_quotas_history=INSERT,SELECT,UPDATE'),
    (7, 'anon y PUBLIC: privilegios de tabla en las 2', (select n::text from priv_otros), '0'),
    (8, 'anon y PUBLIC: privilegios sobre las columnas nuevas', (select n::text from priv_col_otros), '0'),
    (9, 'políticas: 3 por tabla (6), ninguna de DELETE', (select n::text from politicas) || '/' || (select n::text from politica_delete), '6/0')
)
select orden, chequeo, valor, esperado, valor = esperado as ok
from filas
order by orden;
