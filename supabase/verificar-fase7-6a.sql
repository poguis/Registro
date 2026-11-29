-- Verificación de la Fase 7.6a (migración 20261128000100_capitulo_cero.sql). SOLO LECTURA:
-- no es una migración y no escribe nada (un único SELECT, sin INSERT, UPDATE, DELETE ni DDL).
-- Se ejecuta a mano en el SQL Editor de cada proyecto (Registro Dev y luego Poguis) DESPUÉS de
-- aplicar la migración. Devuelve 10 filas (orden | chequeo | valor | esperado | ok), sin contenido
-- de dominio; todas deben salir ok = true. Sin la migración no da error: las filas 1–5 salen false.
with
col as (
    select data_type, is_nullable, column_default
    from information_schema.columns
    where table_schema = 'public' and table_name = 'seasons' and column_name = 'has_episode_zero'
),
chk as (
    select pg_get_constraintdef(con.oid) as def
    from pg_constraint con
    join pg_class c on c.oid = con.conrelid
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relname = 'seasons' and con.conname = 'seasons_has_episode_zero_check'
),
tabla as (
    select c.oid, c.relrowsecurity
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relname = 'seasons'
),
priv_auth as (
    select string_agg(privilege_type, ',' order by privilege_type) as p
    from information_schema.role_table_grants
    where table_schema = 'public' and table_name = 'seasons' and grantee = 'authenticated'
),
priv_otros as (
    select count(*) as n
    from information_schema.role_table_grants
    where table_schema = 'public' and table_name = 'seasons' and grantee in ('anon', 'PUBLIC')
),
priv_col_otros as (
    select count(*) as n
    from information_schema.column_privileges
    where table_schema = 'public' and table_name = 'seasons' and column_name = 'has_episode_zero'
      and grantee in ('anon', 'PUBLIC')
),
politicas as (
    select count(*) as n from pg_policies where schemaname = 'public' and tablename = 'seasons'
),
politica_delete as (
    select count(*) as n from pg_policies
    where schemaname = 'public' and tablename = 'seasons' and cmd in ('DELETE', 'ALL')
),
filas(orden, chequeo, valor, esperado) as (values
    (1, 'columna has_episode_zero existe', (select count(*)::text from col), '1'),
    (2, 'has_episode_zero es integer', coalesce((select data_type from col), '(no existe)'), 'integer'),
    (3, 'has_episode_zero NO admite NULL', coalesce((select is_nullable from col), '(no existe)'), 'NO'),
    (4, 'has_episode_zero con default 0', coalesce((select coalesce(column_default, '(sin default)') from col), '(no existe)'), '0'),
    (5, 'CHECK seasons_has_episode_zero_check (0 o 1)', coalesce((select def from chk), '(no existe)'), 'CHECK ((has_episode_zero = ANY (ARRAY[0, 1])))'),
    (6, 'RLS activo en la tabla', coalesce((select relrowsecurity::text from tabla), '(no existe)'), 'true'),
    (7, 'authenticated: privilegios de tabla', coalesce((select p from priv_auth), '(ninguno)'), 'INSERT,SELECT,UPDATE'),
    (8, 'anon y PUBLIC: privilegios de tabla', (select n::text from priv_otros), '0'),
    (9, 'anon y PUBLIC: privilegios sobre la columna has_episode_zero', (select n::text from priv_col_otros), '0'),
    (10, 'políticas: 3 (select/insert/update), ninguna de DELETE', (select n::text from politicas) || '/' || (select n::text from politica_delete), '3/0')
)
select orden, chequeo, valor, esperado, valor = esperado as ok
from filas
order by orden;
