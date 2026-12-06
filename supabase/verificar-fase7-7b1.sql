-- Verificación de la Fase 7.7b1 (migración 20261203000100_tipo_peliculas.sql). SOLO LECTURA:
-- no es una migración y no escribe nada (un único SELECT, sin INSERT, UPDATE, DELETE ni DDL).
-- Se ejecuta a mano en el SQL Editor de cada proyecto (Registro Dev ahora; Poguis el día del APK de
-- producción) DESPUÉS de aplicar la migración. Devuelve 6 filas (orden | chequeo | valor | esperado |
-- ok), sin contenido de dominio; todas deben salir ok = true. Sin la migración no da error: la fila 1
-- sale false.
with
chk as (
    select con.conname, pg_get_constraintdef(con.oid) as def
    from pg_constraint con
    join pg_class c on c.oid = con.conrelid
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relname = 'entertainment_categories' and con.contype = 'c'
),
tabla as (
    select c.relrowsecurity
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relname = 'entertainment_categories'
),
priv_auth as (
    select string_agg(privilege_type, ',' order by privilege_type) as p
    from information_schema.role_table_grants
    where table_schema = 'public' and table_name = 'entertainment_categories' and grantee = 'authenticated'
),
priv_otros as (
    select count(*) as n
    from information_schema.role_table_grants
    where table_schema = 'public' and table_name = 'entertainment_categories' and grantee in ('anon', 'PUBLIC')
),
politicas as (
    select count(*) as n from pg_policies where schemaname = 'public' and tablename = 'entertainment_categories'
),
politica_delete as (
    select count(*) as n from pg_policies
    where schemaname = 'public' and tablename = 'entertainment_categories' and cmd in ('DELETE', 'ALL')
),
filas(orden, chequeo, valor, esperado) as (values
    (1, 'CHECK entertainment_categories_type_check con video, reading y movie',
        coalesce((select def from chk where conname = 'entertainment_categories_type_check'), '(no existe)'),
        'CHECK ((type = ANY (ARRAY[''video''::text, ''reading''::text, ''movie''::text])))'),
    (2, 'un solo CHECK sobre la columna type',
        (select count(*)::text from chk where def ~ '\mtype\M'), '1'),
    (3, 'RLS activo en entertainment_categories',
        coalesce((select relrowsecurity::text from tabla), '(no existe)'), 'true'),
    (4, 'authenticated: privilegios de tabla',
        coalesce((select p from priv_auth), '(ninguno)'), 'INSERT,SELECT,UPDATE'),
    (5, 'anon y PUBLIC: privilegios de tabla', (select n::text from priv_otros), '0'),
    (6, 'políticas: 3, ninguna de DELETE', (select n::text from politicas) || '/' || (select n::text from politica_delete), '3/0')
)
select orden, chequeo, valor, esperado, valor = esperado as ok
from filas
order by orden;
