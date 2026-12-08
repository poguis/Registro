# Mapeo de sincronización SQLite ↔ Postgres

Referencia para el mapeador de la Fase 4. Esquema local: `src/data/db/migration2.ts` (tablas de dominio) + `migration3.ts` (`users`) + `migration4.ts` (estado de sync) + `migration5.ts` (elimina las `legacy_*`, sin tocar estas tablas) + `migration6.ts` (Fase 7.4b: `entertainment_quotas_history.frequency`) + `migration7.ts` (Fase 7.5: `series.backlog_id`, `backlog.subtype`) + `migration8.ts` (Fase 7.5b1: tabla `backlog_tags`, `backlog.tags`) + `migration9.ts` (Fase 7.6a: `seasons.has_episode_zero`) + `migration10.ts` (Fase 7.7a2: `entertainment_categories.block_size`, `entertainment_quotas_history.block_size`, `series.read_whole`) + `migration11.ts` (Fase 7.7b1: reconstruye `entertainment_categories` con 'movie' en el CHECK de `type`, sin cambiar columnas) + `migration12.ts` (Fase 7.7b2: `entertainment_categories.rhythm_period`, `entertainment_quotas_history.rhythm_period`) + `migration13.ts` (Fase 7.8a: `backlog.external_source`, `external_id`, `cover_url`, `release_status`); `user_version` actual 13 (Registro Dev 13 desde la 1.4.18 del 2026-12-07; producción 9 hasta su APK). Esquema del servidor: `supabase/migrations/` (Fase 2; desde la 7.8a, 12 archivos: el 12.º, `20261208000100_metadatos_externos.sql`, aplicado en Registro Dev el 2026-12-07 —`verificar-fase7-8a` 14/14— y pendiente en Poguis; antes, desde la 7.7b2, 11 archivos: `20261121000100_frecuencia_cuotas.sql` de la 7.4b, `20261122000100_vinculo_pendiente.sql` de la 7.5, `20261124000100_etiquetas.sql` de la 7.5b1, `20261128000100_capitulo_cero.sql` de la 7.6a, `20261201000100_bloque_k.sql` de la 7.7a2, aplicada en Registro Dev el 2026-12-01 con `verificar-fase7-7a2` 11/11, `20261203000100_tipo_peliculas.sql` de la 7.7b1, aplicada en Registro Dev con `verificar-fase7-7b1` 6/6, y `20261207000100_ritmo_semanal.sql` de la 7.7b2, aplicada en Registro Dev el 2026-12-07 antes del APK dev 1.4.17 con `verificar-fase7-7b2` 9/9; Poguis pendiente para las tres, el día del APK de producción).

Las reglas están implementadas en **`src/sync/mapping.ts`** (único lugar: lo usan el motor de sync, los repositorios para redondear dinero y los scripts de prueba). El motor está en `src/sync/` (ver "Motor de sincronización" al final). `scripts/probar-fase2.mjs` y `scripts/probar-fase4.mjs` lo ejercitan contra un Postgres local (PGlite).

## Alcance
- **Se sincronizan 16 tablas:** `finance_contacts`, `finance_transactions`, `balance_history`, `finance_categories`, `services`, `entertainment_categories`, `entertainment_pauses`, `entertainment_quotas_history`, `backlog`, `series`, `seasons`, `watch_history`, `reading_history`, `work_people`, `cards` y, desde la Fase 7.5b1, `backlog_tags` (en el orden de `TABLES`).
- **No se sincronizan** (solo existen en el celular): `users`, `outbox`, `_id_map`, `_migration_log` y `legacy_*`.
- **Orden de push (padres antes que hijos):** el de la lista anterior. Las FK son diferidas, así que dentro de una misma transacción el orden no importa, pero entre lotes sí.

## Reglas de conversión

| Tipo SQLite | Tipo Postgres | Push (SQLite → Postgres) | Pull (Postgres → SQLite) |
|---|---|---|---|
| `TEXT` UUID | `uuid` | tal cual | tal cual (minúsculas) |
| `TEXT` ISO-8601 UTC (`created_at`, `updated_at`, `deleted_at`) | `timestamptz` | tal cual (`YYYY-MM-DDTHH:MM:SS.sssZ`) | `new Date(v).toISOString()`: vuelve a ISO con `Z` y milisegundos (Postgres devuelve `+00:00` y hasta µs; se trunca a ms) |
| `INTEGER` epoch ms (`watched_at`, `read_at`) | `timestamptz not null` | `new Date(ms).toISOString()`; un 0 es un error y se reporta | `Date.parse(v)` (ms) |
| `INTEGER` epoch ms con 0 = nunca (`series.last_watched_at`) | `timestamptz` (NULL) | 0 o NULL → NULL; si no, ISO | NULL → 0 |
| `TEXT` `YYYY-MM-DD` (fechas de calendario locales) | `date` | tal cual | tal cual (Postgres devuelve `YYYY-MM-DD`; sin zona horaria) |
| `REAL` monto | `numeric(14,2)` | `roundMoney(v)` (ver Redondeo), enviado como texto | `Number(v)` |
| `INTEGER` | `integer` | tal cual; si no es entero, error | tal cual |
| `TEXT` JSON objeto | `jsonb` (CHECK objeto) | `JSON.parse` + normalización (ver JSON) | `JSON.stringify(v)` |
| `TEXT` JSON array | `jsonb` (CHECK array) | `JSON.parse` | `JSON.stringify(v)` |
| `TEXT` | `text` | tal cual | tal cual |
| — | `server_updated_at timestamptz` | **no se envía** (si se envía, el trigger lo ignora) | se guarda como cursor del pull, no en la fila de dominio |

Nulabilidad y valores por defecto: Postgres repite los del SQLite local, así que ningún NULL que el local permita hace fallar un push.

## Tabla por tabla

En todas las tablas las columnas comunes son:
- `id` uuid PK;
- `user_id` uuid, FK a `auth.users(id)` con **on delete cascade**;
- `created_at`, `updated_at`: timestamptz not null;
- `deleted_at`: timestamptz;
- `server_updated_at`: timestamptz not null, **solo del servidor**.

### finance_contacts
| Columna | SQLite | Postgres | Notas |
|---|---|---|---|
| name | TEXT NOT NULL | text not null | |

Es padre: `unique(id, user_id)`.

### finance_transactions
| Columna | SQLite | Postgres | Notas |
|---|---|---|---|
| contact_id | TEXT NOT NULL | uuid not null | FK compuesta `(contact_id, user_id)` → finance_contacts |
| type | TEXT NOT NULL | text not null | CHECK `debt`, `loan` |
| amount | REAL NOT NULL | numeric(14,2) not null | redondeo a centavos |
| description | TEXT | text | |

### balance_history
| Columna | SQLite | Postgres | Notas |
|---|---|---|---|
| amount | REAL NOT NULL | numeric(14,2) not null | puede ser negativo; saldo = SUM de los no borrados |
| category | TEXT NOT NULL | text not null | nombre de categoría (no es FK) |
| description | TEXT | text | |

### finance_categories
| Columna | SQLite | Postgres | Notas |
|---|---|---|---|
| name | TEXT NOT NULL | text not null | `unique(user_id, name)` en los dos lados |
| icon | TEXT | text | |

### services
| Columna | SQLite | Postgres | Notas |
|---|---|---|---|
| name | TEXT NOT NULL | text not null | |
| type | TEXT NOT NULL | text not null | CHECK `Local`, `Internacional` |
| status | TEXT NOT NULL | text not null | CHECK `Activo`, `Inactivo` |
| original_value | REAL NOT NULL | numeric(14,2) not null | |
| additional_value | REAL DEFAULT 0 | numeric(14,2) default 0 | |
| total_value | REAL NOT NULL | numeric(14,2) not null | valor histórico; Internacional = base × 1,20 puede dar más de 2 decimales → se redondea |

### entertainment_categories
| Columna | SQLite | Postgres | Notas |
|---|---|---|---|
| name | TEXT NOT NULL | text not null | |
| type | TEXT NOT NULL | text not null | CHECK `video`, `reading`, `movie` (desde la 7.7b1: migración local 11, que reconstruye la tabla, y `20261203000100_tipo_peliculas.sql`); antes, `video`, `reading`. Tipo `text` del mapeo: `mapping.ts` no cambia |
| start_date | TEXT | date | |
| days_of_week | TEXT JSON | jsonb | CHECK NULL u objeto; el array legado se convierte (ver JSON) |
| frequency | INTEGER DEFAULT 0 | integer default 0 | n > 0: n por día; n < 0: 1 cada \|n\| días |
| series_count | INTEGER DEFAULT 0 | integer default 0 | **límite** de series activas, no un conteo (`comment on column`) |
| description | TEXT | text | |
| block_size | INTEGER, NULL (migración local 10) | integer, NULL, CHECK NULL o 1–99 (`20261201000100_bloque_k.sql`) | Fase 7.7a2, tipo `int` del mapeo (como `frequency` y `series_count`): K de lectura («capítulos seguidos de cada obra»), la del formulario, que rige desde mañana. NULL = 1 (categorías de antes); en video, siempre NULL |
| rhythm_period | TEXT, NULL (migración local 12) | text, NULL, CHECK NULL, 'day' o 'week' (`20261207000100_ritmo_semanal.sql`) | Fase 7.7b2, tipo `text` del mapeo: modo del ritmo de una categoría de Películas desde mañana. 'week' = «N por semana» (lunes a domingo); NULL = 'day' (todas las de antes; video y lectura siempre NULL, P4 / P11). La app solo escribe 'week' o NULL. Sin CHECK local (P5) |

Es padre: `unique(id, user_id)`.

### entertainment_pauses
| Columna | SQLite | Postgres | Notas |
|---|---|---|---|
| category_id | TEXT NOT NULL | uuid not null | FK compuesta → entertainment_categories |
| pause_start | TEXT NOT NULL | date not null | |
| pause_end | TEXT | date | NULL = pausa vigente |

### entertainment_quotas_history
| Columna | SQLite | Postgres | Notas |
|---|---|---|---|
| category_id | TEXT NOT NULL | uuid not null | FK compuesta → entertainment_categories |
| quotas | TEXT JSON NOT NULL | jsonb not null | CHECK objeto; un array se rechaza y se reporta (no existe en los datos) |
| start_date | TEXT NOT NULL | date not null | |
| end_date | TEXT | date | NULL = cuota vigente |
| frequency | INTEGER (migración local 6) | integer, NULL (`20261121000100_frecuencia_cuotas.sql`) | Fase 7.4b. Lectura: frecuencia del período (n > 0: n por día; n < 0: 1 cada |n| días). Video: NULL. NULL en un período de lectura de antes de la 7.4b = la frecuencia de la categoría; el repositorio la congela al cerrar el período. Sin CHECK |
| block_size | INTEGER, NULL (migración local 10) | integer, NULL, CHECK NULL o 1–99 (`20261201000100_bloque_k.sql`) | Fase 7.7a2, tipo `int`: K del período (un cambio de K rige desde mañana). NULL = la K de la categoría; el repositorio la congela al cerrar el período (como `frequency`). Video: NULL |
| rhythm_period | TEXT, NULL (migración local 12) | text, NULL, CHECK NULL, 'day' o 'week' (`20261207000100_ritmo_semanal.sql`) | Fase 7.7b2, tipo `text`: modo del ritmo del período (Películas; un cambio rige desde mañana). NULL = 'day' **siempre** (no «el de la categoría»), así que al cerrar un período no hay nada que congelar. En Películas los períodos que la app escribe llevan siempre la clave ('week' o NULL); video y lectura nunca la escriben |

### series
| Columna | SQLite | Postgres | Notas |
|---|---|---|---|
| category_id | TEXT NOT NULL | uuid not null | FK compuesta → entertainment_categories |
| name / description | TEXT | text | |
| status | TEXT DEFAULT 'Nueva' | text default 'Nueva' | CHECK `Nueva`, `Mirando`, `Pausado`, `En espera`, `Terminado` |
| current_season, current_episode, initial_season, initial_episode | INTEGER DEFAULT 1 | integer default 1 | |
| total_seasons, sort_order, interleave_offset | INTEGER DEFAULT 0 | integer default 0 | |
| cycle_offset | INTEGER DEFAULT 0 | integer default 0 | valor absoluto |
| last_watched_at | INTEGER epoch ms, 0 = nunca | timestamptz NULL | 0 ↔ NULL |
| backlog_id | TEXT, NULL (migración local 7; **sin FK local**) | uuid, NULL (`20261122000100_vinculo_pendiente.sql`) | Fase 7.5: título de Pendiente vinculado (la serie es la hija); NULL = sin vínculo. FK compuesta `series_backlog_fkey` (backlog_id, user_id) → backlog (id, user_id), diferida, sin on delete; índice `series_backlog_idx`. Sin FK local: lo valida el repositorio (DECISIONES.md, Datos locales) |
| read_whole | INTEGER NOT NULL DEFAULT 0 (migración local 10) | integer not null default 0, CHECK `in (0, 1)` (`20261201000100_bloque_k.sql`) | Fase 7.7a2, tipo `flag`: 1 = la obra de lectura se lee «completa» (seguida, sin alternar). 0 en video. NULL o ausente → 0 en el push; en el pull, 1 / `true` → 1 y lo demás → 0 |

Es padre: `unique(id, user_id)`.

### seasons
| Columna | SQLite | Postgres | Notas |
|---|---|---|---|
| series_id | TEXT NOT NULL | uuid not null | FK compuesta → series |
| season_number | INTEGER NOT NULL | integer not null | `unique(series_id, season_number)` en los dos lados |
| episode_count | INTEGER DEFAULT 0 | integer default 0 | Capítulos 1..N (sin contar el capítulo 0) |
| has_episode_zero | INTEGER NOT NULL DEFAULT 0 (migración local 9) | integer not null default 0, CHECK `in (0, 1)` (`20261128000100_capitulo_cero.sql`) | Fase 7.6a, tipo `flag` del mapeo: 1 = la temporada empieza en el capítulo 0 (tiene N + 1). NULL o ausente → 0 en el push (nunca sube NULL); en el pull, 1 / `true` → 1 y lo demás → 0. Un valor local distinto de 0/1 es un error de mapeo (fila bloqueada) |

La **temporada 0** (Fase 7.6a) es una fila más con `season_number = 0`: no necesita esquema. Los historiales guardan `season_number` 0 y `episode_number` 0 tal cual (no había CHECK que lo impidiera en ningún lado).

### watch_history / reading_history
| Columna | SQLite | Postgres | Notas |
|---|---|---|---|
| series_id | TEXT NOT NULL | uuid not null | FK compuesta → series |
| season_number, episode_number | INTEGER NOT NULL | integer not null | |
| watched_at / read_at | INTEGER epoch ms NOT NULL | timestamptz not null | |

### backlog
| Columna | SQLite | Postgres | Notas |
|---|---|---|---|
| type | TEXT NOT NULL | text not null | CHECK `movie`, `series`, `anime`, `reading` |
| title | TEXT NOT NULL | text not null | |
| status | TEXT DEFAULT 'Pendiente' | text default 'Pendiente' | CHECK `Pendiente`, `Mirando`, `Terminado` |
| year, start_year, end_year | INTEGER | integer | |
| format | TEXT | text | texto libre |
| franchise | TEXT DEFAULT 'Otros' | text default 'Otros' | Desde la 7.5b1, columna heredada: la app no la muestra, no la filtra ni la escribe (el DEFAULT llena las altas; editar conserva el valor). Se sigue sincronizando tal cual |
| subtype | TEXT, NULL (migración local 7) | text, NULL (`20261122000100_vinculo_pendiente.sql`) | Fase 7.5: subtipo de lectura `book` / `comic` / `manga`. CHECK `backlog_subtype_check`: NULL o (`type = 'reading'` y uno de los tres). El repositorio valida lo mismo |
| tags | TEXT, NULL (migración local 8): JSON array de nombres | jsonb, NULL (`20261124000100_etiquetas.sql`) | Fase 7.5b1, tipo `tags` del mapeo: nombres de las etiquetas del título en forma canónica (sin repetir por clave, ordenados por clave código por código; vacío → NULL), en el push, en el pull y en `sameAsLocal` (`canonicalTags` de `src/entertainment/tags.ts`). CHECK `backlog_tags_array_check`: NULL o array de strings. Un valor local que no es array de strings es un error de mapeo (fila bloqueada) |
| external_source | TEXT, NULL (migración local 13) | text, NULL (`20261208000100_metadatos_externos.sql`) | Fase 7.8a, tipo `text`: fuente de los metadatos, 'tvmaze' / 'anilist' / 'openlibrary' (CHECK `backlog_external_source_check`). Debe ser la del tipo / subtipo del título (`fuenteDe`); si deja de serlo al editar, el repositorio pone las 4 columnas en NULL (A1) |
| external_id | TEXT, NULL (migración local 13) | text, NULL | id en la fuente como texto (TVmaze y AniList el número; Open Library la clave de la obra sin `/works/`, p. ej. `OL27448W`). CHECK de 1 a 64 caracteres; `backlog_external_pair_check`: fuente e id juntos |
| cover_url | TEXT, NULL (migración local 13) | text, NULL | URL https de la portada mediana (TVmaze `image.medium`, AniList `coverImage.large`, Open Library `covers…/b/id/{cover_i}-M.jpg`). CHECK ≤ 500 y empieza por `https://`. Solo el texto: el archivo no se guarda en la 7.8a |
| release_status | TEXT, NULL (migración local 13) | text, NULL | 'airing' / 'finished' (P1; Open Library siempre NULL). CHECK `backlog_release_status_check`. `backlog_external_consistency_check` (A2): sin fuente no hay id, portada ni estado. Sin CHECK local: valida el repositorio (`checkExterno`) |

Desde la 7.5 también es padre: `unique(id, user_id)` (`backlog_id_user_key`), para la FK de `series.backlog_id`.

### backlog_tags (Fase 7.5b1)
| Columna | SQLite | Postgres | Notas |
|---|---|---|---|
| section | TEXT NOT NULL | text not null | CHECK `movie`, `series`, `anime`, `reading` (el tipo del título; el repositorio valida lo mismo) |
| name | TEXT NOT NULL | text not null | normalizado por la app (sin espacios al inicio ni al final, internos reducidos a uno); CHECK de 1 a 30 caracteres y `name = btrim(name)` |
| name_key | TEXT NOT NULL | text not null | `name` en minúsculas (`toLowerCase`), calculado SOLO por la app; CHECK de 1 a 60 caracteres y sin espacios al inicio ni al final (sin CHECK contra `lower(name)`: el de Postgres puede no coincidir con el de JS) |

Clave natural `unique(user_id, section, name_key)` en los dos lados (`backlog_tags_user_section_key_key`; local `UNIQUE(user_id, section, name_key)`), con los tombstones incluidos: la app revive la fila borrada en vez de insertar otra. Sin FK de dominio y nadie la referencia por id (los títulos guardan los nombres), así que la fusión por clave natural es segura. RLS, 3 políticas, trigger e índice de pull como las demás; grants: `authenticated` S/I/U, nada a `anon`/`PUBLIC`.

### work_people
| Columna | SQLite | Postgres | Notas |
|---|---|---|---|
| name | TEXT NOT NULL | text not null | |
| start_date | TEXT NOT NULL | date not null | |
| cycle | TEXT JSON NOT NULL | jsonb not null | CHECK array `[{type, days}]` |
| sort_order | INTEGER DEFAULT 0 | integer default 0 | |

### cards
| Columna | SQLite | Postgres | Notas |
|---|---|---|---|
| name | TEXT NOT NULL | text not null | |
| type | TEXT NOT NULL | text not null | CHECK `debit`, `credit` |
| cutoff_date, payment_due_date | INTEGER | integer | día del mes, CHECK 1–31; NULL en débito |
| limit_amount | REAL | numeric(14,2) | |

## Redondeo a centavos
- Postgres redondea `numeric(14,2)` con **empates alejándose de cero** (1,005 → 1,01; −1,005 → −1,01; 0,125 → 0,13). El mapeador debe redondear **exactamente igual** antes del push. Si no, el pull devuelve un valor distinto del que el celular cree haber enviado.
- El redondeo se hace sobre el **valor en centavos con aritmética entera**, partiendo de la representación decimal más corta del número: `String(v)`, que es lo mismo que envía `JSON.stringify`.
  - Nunca con `Math.round(v * 100) / 100`: `1.005 * 100` es `100.49999999999999` en coma flotante, así que daría 1,00 mientras Postgres da 1,01.
  - Implementación: `toCents` / `roundMoney` en `src/sync/mapping.ts`, con BigInt. Se compara contra Postgres en 15 casos límite (incluye 1,005, −1,005, 2,675, 0,125, 11,988000000000001 y notación exponencial).
- El mapeador envía el monto **como texto** (`"11.99"`), no como número de coma flotante.
- **Datos actuales:** 0 de 66 montos de las 8 BD cargadas cambian al redondear a 2 decimales.
- **Al escribir en SQLite (Fase 4):** `insertRow`, `updateRow` y `reviveRow` (`src/data/repositories/rows.ts`) redondean las columnas de dinero de cada tabla con la misma función (`roundMoneyColumns`). Ej.: `total_value` Internacional 9,99 × 1,20 = 11,988 → 11,99. La migración 4 no reescribe montos existentes: 0 de 61 valores de las BD reales y de prueba cambiarían.

## JSON
- `days_of_week`: objeto `{"Monday": n, …, "Sunday": n}`. La forma array legada (`["Monday", …]`) se convierte en el push igual que lo hace hoy `getQuotasForDate` en `src/services/backlogUtils.js`: los días listados toman `frequency || 0` y el resto 0. Hoy no hay arrays en los datos.
- `quotas`: objeto. Un array se **rechaza** (error de mapeo, la fila queda en la outbox con `last_error`), porque su significado depende del tipo de categoría y no se debe adivinar. Hoy no hay ninguno.
- `cycle`: array de `{type, days}`.
- Pull: `JSON.stringify(v)`. jsonb no conserva el orden de las claves ni los espacios, lo que es inocuo para los lectores actuales.

## Columnas nuevas y compatibilidad entre versiones (Fase 7.4b)
Una columna sincronizada nueva se agrega primero en Supabase y después en la app (APK con su migración local):
- **App vieja contra un servidor con la columna:** `fromRemote` y `sameAsLocal` recorren solo las columnas del mapeo de esa versión, así que la columna desconocida del pull se ignora (sin fallos ni bloqueos). Su push emite solo las columnas que conoce, y el upsert masivo de PostgREST (`on conflict (id) do update` solo de las columnas del cuerpo) **conserva** el valor de la columna nueva en las filas que toca; las filas que inserta quedan con NULL.
- **App nueva contra un servidor sin la columna:** cada push de la tabla falla (PostgREST: PGRST204, HTTP 400; PGlite: 42703) y la entrada queda **bloqueada** con su motivo; las demás tablas suben. Tras aplicar el SQL, "Reintentar" (`unblockAll`) la sube.
- Por eso el orden es siempre **SQL → APK**. Lo prueba `scripts/probar-fase7-4b.mjs` con PGlite y el código real de las dos versiones (la vieja, `git archive 47f358c`).
- `comparar-sync` normaliza con `toRemote` sobre `SELECT *`: en una BD sin la columna (`user_version` 5) cuenta como NULL, así que un respaldo de antes y uno de después de la migración con los mismos datos son idénticos.
- **Fase 7.6a (`seasons.has_episode_zero`, NOT NULL DEFAULT 0):** probado en `scripts/probar-fase7-6a.mjs` con la app 1.4.7 (`008e91b`):
  - **a)** La 1.4.7 contra el servidor con la columna: su pull la ignora; su push no la manda, así que el servidor pone DEFAULT 0 al insertar y la **conserva** al actualizar (una temporada con C0 editada en la 1.4.7 sigue con C0).
  - **b)** La 1.4.8 contra un servidor sin la columna: toda fila de `seasons` se bloquea (el push siempre manda la columna); lo demás sube. El pull nunca pisa la marca local (una fila remota sin la columna no la trae). Tras el SQL, "Reintentar" sube lo bloqueado y converge.
  - `comparar-sync`: el tipo `flag` normaliza la columna ausente de una BD v8 a 0, así que una v8 y la misma migrada a v9 son idénticas.
- **Fase 7.8a (`backlog.external_source`, `external_id`, `cover_url`, `release_status`; la migración 12 aplicada y verificada en Registro Dev el 2026-12-07 —`verificar-fase7-8a` 14/14—, `89b5d13`, 1.4.18 / vc 32; Poguis sin la migración 12 hasta el APK de producción, después de la 11):** probado en `scripts/probar-fase7-8a.mjs` con la app 1.4.17 (`8df6fc7`):
  - **a)** La 1.4.17 contra el servidor con las columnas: su pull las ignora (baja el título sin error) y su push no las manda, así que el servidor **conserva** los metadatos en las filas que edita (renombrar el título no los pisa) y la 1.4.18 los sigue viendo.
  - **b)** La 1.4.18 contra un servidor sin las columnas: toda fila de `backlog` queda bloqueada (42703 / PGRST204; el push siempre manda las columnas), y una serie creada con «Nuevo título» espera al padre bloqueado (`PARENT_BLOCKED`) con sus temporadas; la categoría y lo demás suben. El pull nunca pisa los metadatos locales. Tras el SQL, "Reintentar" sube todo y la outbox queda en 0 (A7).
  - `comparar-sync`: una BD v12 (sin las columnas) y la misma migrada a v13 son idénticas en las 16 tablas (`text` NULL).
- **Fase 7.7b2 (`entertainment_categories.rhythm_period`, `entertainment_quotas_history.rhythm_period`; aplicada y verificada en Registro Dev el 2026-12-07, `b40c3c9`, 1.4.17 / vc 31; Poguis sin la migración 11 hasta el APK de producción):** probado en `scripts/probar-fase7-7b2.mjs` con la app 1.4.16 (`908cecc`):
  - **a)** La 1.4.16 contra el servidor con las columnas: su pull las ignora (baja una categoría semanal sin error) y su push no las manda, así que el servidor **conserva** 'week' en las filas que edita (renombrar la categoría no lo pisa) y la 1.4.17 sigue viéndola semanal. La 1.4.16 la ve como «N por día» (P10, límite visual aceptado; el día de producción no queda ninguna app vieja). Un período que la 1.4.16 cree al cambiar el ritmo queda con NULL (= día).
  - **b)** La 1.4.17 contra un servidor sin las columnas: las filas de `entertainment_categories` y `entertainment_quotas_history` quedan bloqueadas (42703 / PGRST204), también en video y lectura (el push siempre manda la columna); lo local sigue funcionando. Tras el SQL, "Reintentar" sube todo y la outbox queda en 0.
  - `comparar-sync`: una BD v11 (sin las columnas) y la misma migrada a v12 son idénticas en las 16 tablas (`text` NULL).
- **Fase 7.7b1 (el valor `'movie'` en `entertainment_categories.type`; aplicada y verificada en Registro Dev (1.4.16 / vc 30); producción pendiente, Poguis sin la migración 10):** no es una columna nueva sino un VALOR nuevo bajo un CHECK que existe en los dos lados. Probado en `scripts/probar-fase7-7b1.mjs` con la app 1.4.14 (`ca99b1c`):
  - **a)** La 1.4.14 contra el servidor con la migración 10: sincroniza normal mientras no haya una categoría `'movie'`. La sync de la 1.4.14 **LANZA** el error del CHECK al recibir una categoría `'movie'` (como el hallazgo de la FK seasons → series, `claude/TRASPASO-FASE7.md` §3 punto 10: sin `last_error`, solo un registro en la consola) y deja de bajar las tablas siguientes hasta actualizarla; no se pierde nada (la página falla en su transacción local y el cursor no avanza). Actualizada a la 1.4.15 (migración local 11 sobre la misma BD), el siguiente ciclo baja la categoría y converge. Producción 1.4.12 no se ve afectada mientras Poguis no reciba la migración 10 (antes, el servidor tampoco acepta `'movie'`).
  - **b)** La 1.4.15 contra un servidor sin la migración 10: la categoría `'movie'` queda bloqueada (23514, no es de red) y sus series, temporadas e historial esperan al padre bloqueado; lo local sigue funcionando. Tras el SQL, "Reintentar" sube todo y la outbox queda en 0.
  - `comparar-sync`: una BD v10 y la misma migrada a v11 son idénticas en las 16 tablas (la migración no cambia ninguna fila).
- **Fase 7.7a2 (`entertainment_categories.block_size`, `entertainment_quotas_history.block_size`, `series.read_whole`; aplicada en Registro Dev, Poguis pendiente):** probado en `scripts/probar-fase7-7a2.mjs` con la app 1.4.13 (`a3cc3bb`):
  - **a)** La 1.4.13 contra el servidor con las columnas: su pull las ignora y su push no las manda, así que el servidor **conserva** `block_size` y `read_whole` en las filas que edita (renombrar la categoría o la obra no las pisa). Un período que la 1.4.13 cree al cambiar el ritmo queda con `block_size` NULL (= la K de la categoría).
  - **b)** La 1.4.14 contra un servidor sin las columnas: las filas de `entertainment_categories`, `entertainment_quotas_history` y `series` quedan bloqueadas (o esperando al padre bloqueado), también en video (el push siempre manda las columnas). El pull nunca pisa `read_whole` ni `block_size` locales. Tras el SQL, "Reintentar" sube todo y converge.
  - `comparar-sync`: una BD v9 (sin las columnas) y la misma migrada a v10 son idénticas (`int` NULL y `flag` 0).
- **Fase 7.5b1 (tabla `backlog_tags` y `backlog.tags`):** una TABLA nueva, probado en `scripts/probar-fase7-5b1.mjs` con la app 1.4.1 (`1f1eec8`):
  - **a)** La 1.4.1 contra el servidor con la migración: no conoce `backlog_tags` (no está en su `TABLES`), su pull de `backlog` ignora `tags` y su push la conserva.
  - **b)** La 1.4.2 contra un servidor sin la migración: las filas de `backlog` (columna `tags`: 42703 / PGRST204) y de `backlog_tags` (tabla inexistente: 42P01 / PGRST205) quedan bloqueadas; las demás tablas suben y bajan, pero el pull de `backlog_tags` (la última de `TABLES`) falla y el ciclo termina `offline` con `last_error` (el indicador dice "Sin conexión" aunque haya red, con los errores aparte). No se pierde nada (el pull nunca pone NULL sobre `tags`); tras el SQL, el siguiente ciclo baja la tabla solo y "Reintentar" sube lo bloqueado. `verificar-fase5.sql`, `verificar-fase2.sql` y `auditar-fase6.sql` nombran `backlog_tags`: corren DESPUÉS del SQL.
  - `comparar-sync`: una tabla que la BD no tiene (una v7) cuenta como 0 filas, así que una v7 y una v8 recién migrada son idénticas.
- **Fase 7.5 (`series.backlog_id`, `backlog.subtype`):** lo mismo, probado en `scripts/probar-fase7-5.mjs` con la app 1.3.9 (`6a1722f`):
  - **a)** La 1.3.9 contra el servidor con las columnas: pull sin fallos, outbox vacía, y su push conserva `backlog_id` y `subtype`. La 1.3.9 no conoce el vínculo: si cambia el estado de una serie vinculada, la app nueva reconcilia el título en su siguiente sync.
  - **b)** La 1.4.x contra un servidor sin las columnas: las filas de `backlog` y `series` quedan bloqueadas (42703 / PGRST204). El pull de todas las tablas termina (entonces eran 15), y como el pull aplica solo las columnas que trae la fila remota, nunca pone NULL encima de un `backlog_id` o un `subtype` locales. Tras el SQL, "Reintentar" sube lo bloqueado y también las hijas que esperaban (las temporadas de una serie bloqueada).

## Columnas solo del servidor
- `server_updated_at`: lo asigna el trigger `set_server_updated_at` (BEFORE INSERT OR UPDATE) e ignora el valor del cliente.
  - En INSERT: `clock_timestamp()`.
  - En UPDATE: `greatest(clock_timestamp(), old.server_updated_at)`, así es no decreciente por fila aunque el reloj del servidor retroceda.
  - No existe en SQLite. El celular solo guarda el **cursor** del pull, `(server_updated_at, id)` de la última fila recibida, por tabla.
- `updated_at` lo envía el cliente y el servidor no lo toca. Regla de conflictos: gana el último en llegar al servidor (DECISIONES).

## Riesgo del cursor: commits fuera de orden
- `server_updated_at` se fija **al escribir la fila**, pero la fila solo es visible para otros **al confirmar** la transacción.
- Si la transacción T1 escribe a las 10:00:00.100 y confirma a las 10:00:02, y mientras tanto T2 escribe a las 10:00:01 y confirma a las 10:00:01.5, un pull a las 10:00:01.8 ve T2 y avanza el cursor a 10:00:01. Cuando T1 confirma, su fila (10:00:00.100) queda **por detrás del cursor** y nunca se descargaría.
- Con `clock_timestamp()` el hueco es solo el tiempo entre la escritura y el commit, no toda la transacción como con `now()`. Pero no es cero.
- **Mitigación (implementada en la Fase 4):**
  1. **Ventana de solapamiento de 60 s:** el pull pide `server_updated_at >= cursor − 60 s`. El rol `authenticated` tiene `statement_timeout` de 8 s en Supabase y cada petición de PostgREST es una transacción, así que ningún commit llega más de ~8 s fuera de orden; 60 s da 7× de margen.
  2. **Upsert idempotente local:** las filas repetidas por la ventana se aplican por `id` sin efectos secundarios. Si `updated_at` y el contenido son iguales, no hay cambio. Nunca se aplican incrementos relativos.
  3. El cursor avanza al máximo `(server_updated_at, id)` recibido y la paginación desempata por `id`.
  4. Alternativa más estricta si la ventana no basta: guardar `pg_current_xact_id()` por fila y descargar solo hasta `pg_snapshot_xmin(pg_current_snapshot())`, que garantiza que no queden transacciones abiertas por debajo del cursor. Requiere una columna y una función extra en el servidor.

## Seguridad que impone el servidor
- **RLS** en las 16 tablas (15 desde la Fase 2 y `backlog_tags` desde la 7.5b1). Políticas `to authenticated` para select, insert y update con `(select auth.uid()) = user_id`; update con USING y WITH CHECK. Sin DELETE.
  - El pull recibe también los tombstones, porque select no filtra `deleted_at`.
  - Un upsert sobre un `id` de otro usuario falla (RLS USING) y no lo modifica.
- **FK compuestas** `(parent_id, user_id)`: no se puede colgar una fila de un padre ajeno.
- **`user_id`** se reescribe a `auth.uid()` en la Fase 3, antes del primer push.
- **Grants:** `authenticated` tiene select, insert y update; `anon` no tiene nada. No hay delete para nadie del lado cliente.
- **Borrar la cuenta** en `auth.users` borra en cascada todas sus filas. Es el único borrado físico.

## Multidispositivo y claves naturales (Fase 4)
Una misma cuenta puede usar varios dispositivos (también cubre reinstalar o cambiar de celular). Las claves naturales `finance_categories(user_id, name)`, `seasons(series_id, season_number)` y, desde la 7.5b1, `backlog_tags(user_id, section, name_key)` se resuelven por **fusión**: la fila local adopta el `id` del servidor. Nada referencia esas filas por `id` (`balance_history` guarda la categoría como texto; los historiales usan `series_id` + `season_number`; `backlog.tags` guarda los nombres de las etiquetas). Dos dispositivos que crean sin red la misma etiqueta (también con otras mayúsculas) terminan con una sola fila; su nombre es el del último que sube.
- **Push con 23505:** se busca la fila del servidor con la misma clave; la local pasa a ese `id` (y sus entradas de outbox) y se reintenta con el contenido local, que llega último y gana.
- **Pull:** si llega una fila con la misma clave que una local de otro `id`, la local adopta el `id` del servidor. Si tenía cambios pendientes, los conserva y su push gana; si no, toma el contenido del servidor.
- Si ya existe localmente otra fila con el `id` del servidor (caso patológico), la entrada se bloquea con "fusión imposible" y nada se pierde.
- No se usan IDs deterministas: solo cubrirían las categorías por defecto nuevas; la fusión hace falta igual.

## Motor de sincronización (Fase 4, `src/sync/`)
- **Archivos:** `mapping.ts` (estas reglas), `transport.ts` (contrato, clasificación de errores y `SessionState`), `supabaseTransport.ts` (supabase-js), `engine.ts` (`pushOutbox`, `pullTable`, `applyRemoteRows`, `syncOnce`, `syncWithWatchdog`, `ensureInitialUpload`, `enqueueAllForInitialUpload`, estado), `runner.ts` (single-flight con watchdog, `prepare`, reinicio del backoff por motivo, aviso de datos cambiados), `autoSync.ts` (tras cada cambio local y periódica), `controller.ts` (conecta runner y disparadores), `useSync.ts` (hook del indicador), `useSyncRefresh.ts` (recarga de pantallas), `config.ts`; y `src/auth/sessionState.ts` (sin red ≠ sin sesión, aviso de token renovado).
- **Activación:** `extra.syncEnabled` de `app.config.js`: **true en las dos variantes desde la Fase 5** (producción → Poguis, dev → Registro Dev). Requisitos por ciclo: cuenta vinculada, sesión válida y el uid de la sesión igual a `users.id`; si no, el ciclo se omite sin error. Con la sesión guardada pero sin poder renovarla por falta de red, el ciclo termina `offline` (no "sin sesión").
- **Disparadores** (solo en `startSyncTriggers`): abrir la app, volver a primer plano (`AppState` → active), recuperar conexión (NetInfo, `isConnected` false → true), "Sincronizar ahora", `autoSync.ts` (tras cada transacción que encoló algo en la outbox, antirrebote de 3 s y solo con conexión; periódica cada 2 min solo en primer plano y con conexión) y `TOKEN_REFRESHED` (solo si el último ciclo terminó `offline` o sin sesión / con sesión vencida; tras un refresco fallido auth-js repite el fallo 60 s). Una sola ejecución a la vez (`runner.ts`); los disparadores que llegan durante una sincronización se fusionan en una ejecución extra. `reconexion`, `boton` y `sesion` reinician antes el backoff de las entradas con error de red. Sin tareas en segundo plano.
- **Orden:** push de la outbox → pull de las 16 tablas, padres antes que hijos (orden de `TABLES`). Desde la 7.5, `backlog` va antes que `series` (`series.backlog_id → backlog`): el push sube el título antes que la serie y el pull lo baja antes. Desde la 7.5b1, `backlog_tags` va AL FINAL (no tiene FK de dominio; si el servidor no tiene la tabla, su fallo llega después de bajar las demás).
- **Push:** agrupa la outbox por (tabla, `row_id`), lee el estado **actual** de cada fila, la mapea y hace upsert por `id` en lotes de 100. Un lote con error de datos se reintenta fila por fila para aislar la culpable. Se borran de la outbox **solo** las entradas leídas y confirmadas (por su `id`): una edición hecha durante el push queda pendiente. Nunca se descarta una entrada.
- **Errores:**

| Error | Clase | Qué hace |
|---|---|---|
| sin red, 408, 429, 5xx | transitorio | `attempts++`, `last_error`, `next_attempt_at` = ahora + min(30 s × 2^intentos, 1 h); el ciclo se detiene |
| 401 / JWT vencido | sesión | el ciclo se detiene sin culpar a ninguna entrada ("Inicia sesión para sincronizar") |
| **23505** (clave única) | fusión | fusión por clave natural (arriba); si la tabla no tiene clave natural o no hay fila que fusionar → bloqueada |
| **23503** (padre inexistente en el servidor) | dependencia | se identifica el padre por la FK compuesta (por el nombre `<tabla>_<col>_fkey`; si el mensaje no lo nombra, se prueban todas las FK con valor no NULL, así una serie sin vínculo nunca toma `backlog_id` como padre faltante): si existe localmente, se encola su upsert (sin duplicar) y el hijo se reintenta después del padre en el mismo ciclo; si el padre tiene un error bloqueado, el hijo espera con backoff (`last_error` = `PARENT_BLOCKED`); **solo si el padre no existe localmente** el hijo se bloquea |
| 23514, 42501, 22xxx, 23502, PGRST204 y demás 4xx | permanente | `blocked_at` + `block_reason`: visible en la UI, sin reintentos en bucle |

- **Filas bloqueadas:** mientras una fila tenga una entrada bloqueada, **el pull no la actualiza** (lo que llegue del servidor para ese registro se omite). "Reintentar" en la UI desbloquea las entradas y el siguiente ciclo las vuelve a subir. Desde la 7.5 también libera la espera de las entradas que esperan a un padre bloqueado (`last_error` exactamente igual a la constante `PARENT_BLOCKED` de `engine.ts`), para que suban detrás de él en el mismo ciclo; no toca las de red (prefijo `red · `), las de sesión ni las de "padre pendiente de subir".
- **Pull:** por tabla, desde `cursor − 60 s`, paginado de 500 en 500 por (`server_updated_at`, `id`) (keyset con desempate por `id`). El cursor se guarda **crudo** (µs y zona, sin pasar por `Date`) en `sync_state`, en la misma transacción que aplica la página. Aplicación idempotente sin outbox: se omiten las filas con cambios pendientes o bloqueados y las que ya son idénticas, así la segunda sincronización no escribe nada. **Desde la 7.5 se aplican y comparan solo las columnas que trae la fila remota** (`applyRemoteRows` y `sameAsLocal` con la lista de columnas presentes): una columna que el servidor no manda (por ejemplo, antes de aplicar su SQL) conserva el valor local en vez de quedar en NULL. Con `select *` llegan siempre todas las columnas que existen, así que el caso normal no cambia.
  - **Rango del pull: corregido en 1.3.2 (Fase 6.5).** Hallazgo H1 de la 6.2: desde la segunda página el filtro es `or(server_updated_at.gt.X, and(server_updated_at.eq.X, id.gt.Y))`, y Postgres no extrae de ese `OR` un rango para `*_pull_idx`. Recorre las filas del usuario desde el principio y descarta como `Filter` todas las anteriores al cursor.
    - En Registro Dev, una página intermedia de 50.000 filas descartó 25.000 filas en 459 ms; una primera sincronización completa cuesta O(N²/500), unos 45 s de servidor por tabla de 50.000 filas.
    - Sigue muy por debajo del timeout de 8 s por página.
    - **Corrección (1.3.2):** con cursor, el pull agrega el filtro redundante `gte('server_updated_at', cursor.ts)` delante del mismo `or(...)` (`supabaseTransport.applyPullFilter`; también en `pglite-transport.mjs`). Toda fila que cumple el `OR` lo cumple, así que las páginas son las mismas, pero el recorrido es un rango del índice: en PGlite, la página intermedia pasa de 10.000 filas descartadas a 201 (`probar-fase6-5`). El `OR`, el orden y el tamaño de página no cambian.

    Medición: `docs/FASE6-PRUEBAS-SERVIDOR.md`, secciones 8–9.
- **Primera instalación (Fase 6.6), siembra diferida:** con la sync encendida, el usuario creado en una BD vacía no recibe las categorías por defecto al iniciar sesión.
  - `createLinkedUser` deja la marca `sync_meta.default_categories_pending` = uid.
  - Después del pull COMPLETO de `finance_categories` (que trae también los tombstones), `seedPendingDefaultCategories` crea solo los nombres sin ninguna fila del usuario, ni viva ni borrada, y los encola. Así no hay choques 23505 con las categorías del servidor, no se suben fechas ni `icon` NULL del dispositivo nuevo y no revive una categoría por defecto borrada.
  - La marca se limpia en la misma transacción, y lo sembrado se sube en el mismo ciclo.
  - La fusión por clave natural sigue existiendo para categorías creadas a mano antes del primer pull.
- **Reconciliación de títulos vinculados (Fase 7.5):** después del pull COMPLETO de `series` (el de `backlog` ya terminó antes), `reconcileLinkedTitles` recalcula con una sola consulta el estado de los títulos vivos con series vinculadas (vivas y borradas): con series vivas, Mirando o Terminado; en Mirando, sin series vivas y con al menos una vinculada borrada, vuelve a Pendiente (`titleStatusFor` en `src/entertainment/link.ts`). Escribe solo lo desalineado por `mutateFromSync` (cola, transacción y outbox, sin el aviso de la outbox, así no dispara otro ciclo), marca el cambio local para las pantallas y lo encolado sube en el mismo ciclo (como la siembra de la 6.6). Motivo: con "gana la última escritura" por fila, la fila entera de un título editado en otro dispositivo puede traer el estado viejo. La segunda sincronización no escribe nada.
- **Primera subida (Fase 5):** `ensureInitialUpload` encola UNA vez por dispositivo todas las filas (vivas y tombstones) en orden de dependencias, sin duplicar entradas pendientes o bloqueadas, y en la misma transacción escribe en `sync_meta` `initial_upload_done_at`, `initial_upload_uid` e `initial_upload_summary` (`{tabla: {rows, enqueued}}`, solo conteos). Requiere la sync habilitada y la cuenta vinculada; no usa red ni sesión. El runner la llama como `prepare` antes de cada ciclo (con la marca es una lectura), por la cola de escrituras, así que se serializa con las mutaciones de la app y no dispara `autoSync`. Después el mismo motor las sube. (`enqueueAllForInitialUpload`, sin marca, queda para las pruebas.)
- **Pantallas:** cuando un ciclo escribe datos locales (pull aplicado o id fusionado), el runner avisa al terminar y las pantallas con datos recargan con `useSyncRefresh(reload)` sin perder formularios, filtros ni scroll. Un ciclo que solo sube cambios propios no avisa.
- **Indicador:** "N pendientes" = filas DISTINTAS (`table_name`, `row_id`) con entradas no bloqueadas, no entradas crudas. Estados (1.3.2, `describeSyncStatus` en `syncStatusText.ts`), en este orden:
  1. sin red según NetInfo → "Sin conexión", o "Sin conexión — 1 cambio pendiente" / "Sin conexión — N cambios pendientes";
  2. ciclo en curso → "Sincronizando…";
  3. sin sesión o sin vincular → los avisos de siempre;
  4. watchdog → aviso + pendientes;
  5. ciclo "offline" con NetInfo en línea → "Sin conexión…";
  6. pendientes con red → "Sincronizando…";
  7. si no → "Sincronizado hace X".

  Nunca "Sincronizado" con pendientes; sin red nunca pide iniciar sesión.
- **Estado local** (migración 4): `outbox.blocked_at` / `block_reason`, `sync_state` (cursores) y `sync_meta` (última sincronización, último error y la marca de la primera subida). El cursor de una tabla se guarda solo cuando el pull recibe filas: las tablas vacías en el servidor no tienen fila en `sync_state` y se piden completas (consulta vacía). Criterio de verificación: cursor en toda tabla con filas en el servidor (Fase 5: 4/4).
- **Verificación (Fase 5):** `scripts/comparar-sync.mjs` compara dos BD con esta normalización (`toRemote` + JSON canónico); `supabase/verificar-fase5.sql` da conteos por tabla y el número de `user_id` del servidor (solo lectura).
