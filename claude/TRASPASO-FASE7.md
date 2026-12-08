# Traspaso a la Fase 7

Estado al cerrar la Fase 6 (2026-11-11, commit `f97227f`), actualizado al cerrar la 7.1 (2026-11-16), la 7.2 (2026-11-17), la 7.3 (2026-11-18), la 7.4a (2026-11-20), la 7.4b (2026-11-21), la dirección visual (2026-11-22), la 7.5 (2026-11-23), la 7.5b1 (2026-11-25), la 7.5b2a (2026-11-28), la 7.5b2b (2026-11-28, con la que se cierra la 7.5b2), la 7.5c (2026-11-28), la 7.6a (2026-11-29), la 7.6b (2026-11-29), la 7.6c (2026-11-29), con la que se cierra la 7.6, la 7.7a1 (2026-12-01, cerrada solo en Registro Dev por la regla nueva de producción, §2) la 7.7a2 (2026-12-03, también solo en Registro Dev; con ella queda cerrada la Lectura, 7.7a) la 7.7b1 (2026-12-07, solo en Registro Dev, en dos vueltas: la 1.4.15 y su corrección 1.4.16) y la 7.7b2 (2026-12-07, solo en Registro Dev; con ella queda cerrada la 7.7 completa) y la 7.8a (2026-12-07, solo en Registro Dev: búsqueda en internet y metadatos del título, 1.4.18 / vc 32). Las fases 0–6 están cerradas; el detalle de cada una está en DECISIONES.md (Fases) y CLAUDE.md. El traspaso anterior (`claude/TRASPASO-FASE6.md`) queda como histórico.

## 1. Estado actual

### Celular del usuario
- **Registro (producción)** `com.poguis.Registro`: **1.4.12 / versionCode 26, sin cambios en la 7.7a1, la 7.7a2, la 7.7b1, la 7.7b2 ni la 7.8a** (regla del 2026-12-01: producción solo cuando el usuario lo pida, §2) (7.6c, instalada el 2026-11-29 a las 19:18:28; antes 1.4.11 / vc 25 desde las 17:33:09 del mismo día; la 1.4.9 y la 1.4.10 quedaron solo en Registro Dev), firma EAS `31:32:DE:…:3E:52`, instalada siempre encima (`install -r`), mismo `firstInstallTime` desde 2026-09-21 (07:49:29). Sync encendida contra **Poguis**. BD local `user_version` **9**: sin `legacy_*` ni columna `password`, con `entertainment_quotas_history.frequency` (7.4b), `series.backlog_id` y `backlog.subtype` (7.5), la tabla `backlog_tags` y `backlog.tags` (7.5b1; la tabla vacía y las etiquetas en NULL) y `seasons.has_episode_zero` (7.6a; su única fila, un tombstone, en 0).
- `respaldos/` del celular: los 10 respaldos manuales más recientes y la copia pre-migración más reciente; 0 copias con la contraseña antigua (retención de la 6.7, con la regla G3 de la 7.5c para los sellos incompletos). El listado del respaldo "después" de la 7.6c (`registro_respaldo_20261129-191903`) tiene 22 archivos: la `pre-migracion-v9_20261129-110324`, 10 pares (de `20261128-161438` a `20261129-191613`) y el `.db` del propio respaldo. Cuadra con `planRetention`: su limpieza quitará el par `20261128-161438` (§18).
- **Registro Dev** `com.poguis.Registro.dev`: **1.4.18 / versionCode 32** (7.8a, `user_version` **13**, instalada con `install -r` el 2026-12-07 a las 21:09:41, de vc 31 a 32, después de la migración 12 de Supabase; la migración local 13 se aplicó al abrir; antes 1.4.17 / vc 31, 7.7b2, `user_version` 12, instalada con `install -r` el 2026-12-07 a las 14:40:10, de vc 30 a 31, después de la migración 11 de Supabase; la migración local 12 se aplicó al abrir; antes 1.4.16 / vc 30, corrección de la 7.7b1, `user_version` 11, instalada con `install -r` el 2026-12-07 a las 07:26:55, de vc 29 a 30, sin SQL; antes 1.4.15 / vc 29, 7.7b1, instalada el 2026-12-06 a las 08:35:00, de vc 28 a 29, con la migración local 11 aplicada al abrir; antes 1.4.14 / vc 28, 7.7a2, `user_version` 10, instalada con `install -r` el 2026-12-01 a las 22:02:22, de vc 27 a 28; la migración local 10 se aplicó al abrir; antes 1.4.13 / vc 27, 7.7a1, instalada el 2026-11-30 a las 22:02:18, de vc 26 a 27; antes 1.4.12 / vc 26, instalada el 2026-11-29, hora no registrada; antes, el mismo día, 1.4.11 / vc 25, 1.4.10 / vc 24 a las 14:53:13 y 1.4.9 / vc 23 a las 13:22:13), firma `debug.keystore` `fac61745…`, contra **Registro Dev**, instalada encima con el mismo `firstInstallTime` (2026-11-02 13:00:52). El celular tiene Android 17 (SDK 37), con borde a borde obligatorio. Se instala al lado de la app real y tiene su propia BD.

### Poguis (producción)
- **Conteos vigentes** (`verificar-fase5` en Poguis tras instalar la 1.4.12, 2026-11-29; igual a la 1.4.11 e idéntico tabla por tabla al respaldo "después"): **31 filas** en las 16 tablas sincronizadas, **12 vivas y 19 borradas**, un `user_id`, las 17 filas `ok`. Por tabla: `balance_history` 3/3/0, `finance_categories` 6/6/0, `entertainment_categories` 1/0/1, `entertainment_quotas_history` 1/0/1, `series` 1/0/1, `seasons` 1/0/1, `watch_history` 11/0/11, `backlog` 4/0/4, `work_people` 3/3/0, **`backlog_tags` 0/0/0** y las otras 6 en 0.
- Historia de los conteos: 31 / 12 / 19 desde el "después" de la 7.3 (2026-11-18). **Sin cambios en la 7.4a** (2026-11-20: `verificar-fase5` = "después", 31 / 12 / 19, un `user_id`) **ni en la 7.4b** (2026-11-21: `verificar-fase5` = "después" en las 16 filas, 31 / 12 / 19, un `user_id`; `auditar-fase6` 18/18 estrictos) **ni en la dirección visual** (2026-11-22: sin SQL; `verificar-fase5` = "después" en las 16 filas, 31 / 12 / 19, un `user_id`) **ni en la 7.5** (2026-11-23: migración 6; `verificar-fase5` = "después" en las 16 filas, 31 / 12 / 19, un `user_id`) **ni en la 7.5b1** (2026-11-25: migración 7; `verificar-fase5` = "después" en las 17 filas, 31 / 12 / 19 y `backlog_tags` 0/0/0, un `user_id`) **ni en la 7.5b2a** (2026-11-28: sin SQL; `verificar-fase5` = "después" en las 17 filas, 31 / 12 / 19 y `backlog_tags` 0/0/0, un `user_id`) **ni en la 7.5b2b** (2026-11-28: sin SQL; `verificar-fase5` = "después" en las 17 filas, 31 / 12 / 19 y `backlog_tags` 0/0/0, un `user_id`) **ni en la 7.5c** (2026-11-28: sin SQL; `verificar-fase5` = "después" en las 17 filas, 31 / 12 / 19 y `backlog_tags` 0/0/0, un `user_id`) **ni en la 7.6a** (2026-11-29: migración 8; `verificar-fase5` = "después" en las 17 filas, 31 / 12 / 19 y `backlog_tags` 0/0/0, un `user_id`) **ni en la 7.6b** (2026-11-29: sin SQL; `verificar-fase5` = "después" en las 17 filas, 31 / 12 / 19 y `backlog_tags` 0/0/0, un `user_id`) **ni en la 7.6c** (2026-11-29: sin SQL; `verificar-fase5` = "después" en las 17 filas, 31 / 12 / 19 y `backlog_tags` 0/0/0, un `user_id`).
- **Diferencia con la 6.7** (30 / 26 / 4, que coincide con su `verificar-fase5-poguis.json`):
  - +1 fila viva en `balance_history` (de 2 a 3), un movimiento del usuario;
  - 15 tombstones de entretenimiento: 1 categoría, 1 cuota, 1 serie, 1 temporada y 11 filas de `watch_history`. El usuario los borró desde la app antes de la 7.3, como decidió el diseño (Alcance), y quedan para siempre igual que los de la 6.8.
- Las otras 4 borradas son los tombstones de prueba de `backlog` (`[prueba RLS]` y 3 `[prueba F5]`). **Se quedan** (6.8, decisión del usuario).
- Esquema: las **8** migraciones de `supabase/migrations/` (la 5.ª, `20261121000100_frecuencia_cuotas.sql`, de la 7.4b; la 6.ª, `20261122000100_vinculo_pendiente.sql`, de la 7.5; la 7.ª, `20261124000100_etiquetas.sql`, de la 7.5b1; la 8.ª, `20261128000100_capitulo_cero.sql`, de la 7.6a, aplicada el 2026-11-29 justo antes del `install -r`), RLS en las **16** tablas, sin DELETE, sin `security definer`. Verificaciones tras la 8.ª: `verificar-fase7-6a` 10/10, `verificar-fase2` 22/22 (16 tablas, fila 18 = 8 FK compuestas) y `auditar-fase6` con todos los estrictos ok (informativo #31, tamaño de la base: 12 MB).
- Auth:
  - registro de usuarios nuevos **cerrado**;
  - proveedor Google;
  - claves legacy anon/service_role desactivadas;
  - plan Free;
  - Site URL `localhost` (solo de respaldo).

### Registro Dev
- **12** migraciones (Poguis sigue con 8; producción y Poguis sin cambios en la 7.8a): la 6.ª aplicada antes del APK 1.4.0, la 7.ª antes del APK 1.4.2, la 8.ª antes del APK 1.4.8, la 9.ª (`20261201000100_bloque_k.sql`, 7.7a2) antes del APK 1.4.14, la 10.ª (`20261203000100_tipo_peliculas.sql`, 7.7b1) antes del APK 1.4.15, la 11.ª (`20261207000100_ritmo_semanal.sql`, 7.7b2) antes del APK 1.4.17 y la **12.ª** (`20261208000100_metadatos_externos.sql`, 7.8a; «Success») antes del APK 1.4.18, cada una con sus verificaciones: `verificar-fase7-5` 15/15, `verificar-fase7-5b1` 20/20, `verificar-fase7-6a` 10/10, `verificar-fase7-7a2` 11/11, `verificar-fase7-7b1` 6/6, `verificar-fase7-7b2` 9/9, `verificar-fase7-8a` 14/14, `verificar-fase2` 22/22, `auditar-fase6` con todos los estrictos ok; informativo #31 tras la 12.ª: 26 MB. Proveedor Google.
- **Datos de prueba de la 7.8a** (los títulos Breaking Bad ×2, ONE PIECE, Dune, Dexter 7.8a sin red, The Simpsons y Fullmetal Alchemist, y las categorías «Video 7.8a» y «Lectura 7.8a»): **SE CONSERVAN para la 7.8b** (tienen `cover_url`, que la 7.8b descarga a la caché) y se borran al cerrarla. Dune sirve además para repetir A1 en el celular al inicio de la prueba de la 7.8b (§23).
- **Datos de prueba de Películas de la 7.7b1 y la 7.7b2** (los títulos de película de prueba —entre ellos «Matrix Reloaded 7.7b1», «Origen 7.7b1», «Interestelar 7.7b1», «P2 7.7b1» y las dos de la 7.7b2—, la etiqueta «Acción» de la sección movie y la categoría «Películas 7.7b2 semanal con un nombre muy largo…», la única de Películas viva; «Películas 7.7b1 cuatro» y las anteriores ya están borradas): **el usuario los borra desde la app después del commit de cierre de la 7.7b2**; quedan sus lápidas. **Pendiente de que el usuario confirme si ya los borró** (al cierre de la 7.8a no estaba confirmado).
- **Datos de prueba de la 7.7a1 y la 7.7a2** (las categorías de lectura de nombre largo, «Libros 7.7a1» y «Bloques 7.7a2», sus obras y sus títulos de Pendiente; §19 y §20): **el usuario los borra desde la app al cerrar la 7.7a2** (primero las 3 categorías, después los títulos de Pendiente); quedan sus tombstones.
- **Datos de prueba de la 7.6** (7.6a, 7.6b con sus correcciones y 7.6c: las series V1–V5, L1 y sus categorías «O17»; en el último respaldo de pruebas, `registro_respaldo_20261129-190356`, 6 series vivas, Mirando 5 y Terminado 1, §18): **el usuario los borra desde la app al cerrar la 7.6**; quedan sus tombstones. El registro está **abierto** para pruebas.
- **Datos de prueba de la 7.5b1, la 7.5b2a y la 7.5b2b** (los títulos y las etiquetas de la 7.5b1, los títulos de E7 en Películas y las categorías, series y títulos de las pruebas A–G de la 7.5b2b): **los borra el usuario desde la app al cerrar la 7.5b2** (primero las categorías de prueba, con lo que sus series vinculadas se borran y los títulos vuelven a Pendiente sin vínculo por D5; después los títulos, sección por sección; al final las etiquetas). Quedan sus tombstones, como siempre; no hace falta respaldo ni verificación después.
- **Respaldo de control de Registro Dev** `registro_respaldo_20261128-155925` (`.local-data/fase7-5b2b/dev/control/`): ver §14, B4. Se guardó primero por error en `prod/control/`; es de Dev (otro `user_id`, `_id_map` 0 y los datos de prueba).
- **Datos anteriores:** al cerrar la 7.5 el usuario borró desde la app todos los datos de prueba (las categorías de la 7.4b —"Video 7.4b", "Lectura 7.4b"— y de la 7.5, sus series y todo Pendiente, incluido `[prueba F6.3]`). Sus tombstones quedan. Sigue el tombstone "Venta" en `finance_categories` (6.6). El usuario sintético de la 6.2 se borró (cascade verificado).

### Versiones y commits
- `app.json`: `versionName` 1.4.18, `versionCode` 32 (7.8a; instalada y verificada en Registro Dev; producción sigue en 1.4.12 / 26). Para cada APK que se vaya a instalar, subir los dos (las versiones no pueden bajar).
- Expo SDK 54 (`expo` 54.0.38), React Native 0.81.5, `expo-sqlite` 16.0.10 (SQLite 3.50.3, sin modo de solo lectura), auth-js 2.118.
- Commits de la Fase 6:
  - `97fb9b6` / `ceed19b` (6.1)
  - `15017ff` (6.2)
  - `09be20b` (6.3)
  - `ed06602`, `f3772d9` (6.4)
  - `dcdc59d`, `29f5a32` (6.5)
  - `378a164`, `6277242` (6.6)
  - `c01c283`, `9950d0d` (6.7)
  - `f97227f` (cierre de la Fase 6).
- Commits de la Fase 7:
  - `89a3514` (7.1, implementación) y `d4bad14` (cierre de la 7.1);
  - `d55b5e1` (7.2) y `758e7de` (diseño y cierre de la 7.2);
  - `241c26e` (7.3, implementación), `45f5cda` (cierre de la 7.3) y `0d8d327` (diseño con I1–I6 y 7.4 dividida);
  - `90ea3b5` (7.4a), `47f358c` (corrección de la 7.4a) y `6fbc2c6` (cierre de la 7.4a);
  - `20ad1cb` (7.4b) y `bd17bb9` (cierre de la 7.4b);
  - `c8eb200` (dirección visual) y `6a1722f` (cierre de la dirección visual);
  - `c2c42c2` (7.5, APK 1.4.0 / vc 14, solo Registro Dev), `1f1eec8` (corrección tras la prueba del celular, APK 1.4.1 / vc 15) y `0154e5d` (cierre de la 7.5);
  - `78ae675` (diseño: orden tras la 7.5 y decisiones de O11, O13 y O14);
  - `1d8d756` (7.5b1, APK 1.4.2 / vc 16, solo Registro Dev), `a0a4cfc` (corrección 1, APK 1.4.3 / vc 17, solo Registro Dev), `78d8755` (corrección 2, APK 1.4.4 / vc 18) y `b743e8f` (cierre de la 7.5b1);
  - `fa49659` (7.5b2a, APK 1.4.5 / vc 19) y `ca79980` (cierre de la 7.5b2a);
  - `d1f0cb8` (7.5b2b, APK 1.4.6 / vc 20) y `d6482fb` (cierre de la 7.5b2b y de la 7.5b2);
  - `db57e9f` (7.5c, APK 1.4.7 / vc 21) y `008e91b` (cierre de la 7.5c);
  - `dcca95f` (7.6a, APK 1.4.8 / vc 22) y `236d079` (cierre de la 7.6a);
  - `a81e722` (7.6b, APK 1.4.9 / vc 23, solo Registro Dev), `bee5aea` (corrección O17, APK 1.4.10 / vc 24, solo Registro Dev), `4331f6f` (corrección 2 visual, APK 1.4.11 / vc 25) y `539a7f9` (cierre de la 7.6b);
  - `2b1703d` (7.6c, APK 1.4.12 / vc 26) y `f99833c` (cierre de la 7.6c y de la 7.6 completa);
  - `a3cc3bb` (7.7a1, APK dev 1.4.13 / vc 27, solo Registro Dev) y `351e6ed` (cierre de la 7.7a1);
  - `76fbe97` (7.7a2, APK dev 1.4.14 / vc 28, solo Registro Dev) y `ca99b1c` (cierre de la 7.7a2);
  - `5e139b1` (7.7b1, APK dev 1.4.15 / vc 29, solo Registro Dev), `3b8f556` (corrección de la 7.7b1, APK dev 1.4.16 / vc 30, solo Registro Dev) y `908cecc` (cierre de la 7.7b1);
  - `b40c3c9` (7.7b2, APK dev 1.4.17 / vc 31, solo Registro Dev), `2f83853` y `d9c1a29` (cierre de la 7.7b2 y de la 7.7 completa);
  - `8df6fc7` (subagente lector, fase 1);
  - `89b5d13` (7.8a, APK dev 1.4.18 / vc 32, solo Registro Dev) y el commit de este cierre (7.8a).

### Credenciales (nombres y ubicación, nunca valores)
- `.env` (fuera de git; plantilla `.env.example`): `EXPO_PUBLIC_SUPABASE_URL` / `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (Poguis) y `EXPO_PUBLIC_SUPABASE_DEV_URL` / `EXPO_PUBLIC_SUPABASE_DEV_PUBLISHABLE_KEY` (Registro Dev). Solo claves `sb_publishable_`; 0 secret keys en los dos proyectos.
- Firma del release: keystore de EAS (perfil preview). Las 4 propiedades `REGISTRO_UPLOAD_*` están en `%USERPROFILE%\.gradle\gradle.properties`, fuera del repo. Nunca leerlas, mostrarlas ni copiarlas, ni regenerar el keystore.
- Google: un cliente OAuth Web compartido por los dos proyectos, con 1 client secret activo (rotado el 2026-11-08). La pantalla de consentimiento está en modo Testing.
- Comprobación: `escanear-historial` y `verificar-secretos` (también con `--apk`) dan 0 secretos en el repo, el historial y los APK.

### Archivo permanente
- `registro_respaldo_20261111-202909` (`.db` y `.json`, app 1.3.3, `user_version` 4, con las 16 `legacy_*`), sin contraseña.
- Ubicación: `.local-data/fase6-7/prod/archivo/` y Google Drive, carpeta `RESPALDO/PROD`. **No se borra nunca.**

## 2. Forma de trabajo que funcionó
- **Plan antes de tocar nada:** plan mode, el usuario revisa el plan y lo aprueba (a veces con condiciones). Una subfase = como máximo un APK, y no se juntan subfases.
- **Etapas por subfase:**
  - **A.** Plan, implementación y verificación en la PC: suites `probar-*` contra node:sqlite y PGlite con el código real, más las anteriores. Se muestran los resultados y se espera el OK.
  - Commit en `main`, con `git add` explícito por archivo.
  - APK dev (`npm run build:dev`).
  - **B.** El usuario prueba Registro Dev en el celular.
  - **E.** Validación del respaldo de pruebas de Registro Dev, documentación y commit de cierre.
  - (Hasta la 7.6c, entre B y E iban el APK de producción y su instalación; desde el 2026-12-01 van aparte, ver la regla siguiente.)
- **Regla de producción (decisión del usuario, 2026-12-01):** las subfases se prueban y se cierran SOLO en Registro Dev. El APK de producción se hace únicamente cuando el usuario lo pida. Ese día:
  - un solo APK de producción (`npm run build:release`, que falla si la huella no es `3132ded2…3e52`) con la última versión de Dev;
  - las migraciones de Supabase pendientes, en orden, en Poguis justo antes del `install -r` (ya aplicadas y verificadas en Registro Dev);
  - el protocolo completo de producción de siempre (abajo).
- **Pendiente para el próximo APK de producción** (lista viva; se vacía el día del APK de producción). Producción está en 1.4.12 / vc 26 (Poguis 31 / 12 / 19, 8 migraciones, `user_version` 9); Registro Dev, en 1.4.18 / vc 32 (`user_version` 13, 12 migraciones):
  - 7.7a1 (`a3cc3bb`, 1.4.13 / vc 27): lectura por capítulos, ritmo en dos modos, D5, límite único y C-f. **Sin SQL.**
  - 7.7a2 (`76fbe97`, 1.4.14 / vc 28; verificada en Registro Dev): bloque K y obra «completa». **Con SQL:** la migración 9 de Supabase, `supabase/migrations/20261201000100_bloque_k.sql` (orden: aplicarla y verificarla con `supabase/verificar-fase7-7a2.sql`, 11/11, en Poguis justo antes del `install -r`), y la migración local 10, que corre sola al abrir la app.
  - 7.7b1 (`5e139b1` + corrección `3b8f556`, **1.4.16 / vc 30**; verificada en Registro Dev; la 1.4.15 / vc 29 quedó solo en Dev y producción pasa directo a la 1.4.16): Películas con ritmo. **Con SQL:** la migración 10 de Supabase, `supabase/migrations/20261203000100_tipo_peliculas.sql` (después de la 9; aplicarla y verificarla con `supabase/verificar-fase7-7b1.sql`, 6/6, en Poguis justo antes del `install -r`), y la migración local 11, que corre sola al abrir la app y reconstruye `entertainment_categories` (excepción aprobada el 2026-12-03, DECISIONES.md, Datos locales). **Respaldo de archivo permanente antes del `install -r` (como en la 6.7), por la migración local 11.** Compatibilidad a: la sync de la 1.4.14 LANZA el error del CHECK al recibir una categoría `'movie'` (como el hallazgo de la FK seasons → series, §3 punto 10: sin `last_error`, solo un registro en la consola) y deja de bajar las tablas siguientes hasta actualizarla; no se pierde nada. Producción 1.4.12 no se ve afectada mientras Poguis no reciba la migración 10.
  - 7.7b2 (`b40c3c9`, **1.4.17 / vc 31**; verificada en Registro Dev el 2026-12-07; con ella queda cerrada la 7.7): Películas «N por semana», atraso por semanas cerradas y «Esta semana: X de N». **Con SQL:** la migración 11 de Supabase, `supabase/migrations/20261207000100_ritmo_semanal.sql` (después de la 9 y la 10), y la migración local 12, que corre sola al abrir la app (aditiva: `rhythm_period` en `entertainment_categories` y `entertainment_quotas_history`). **P10 (compatibilidad a):** la 1.4.16 contra un servidor con la migración 11 la tolera (ignora la columna y no la pisa), pero vería una categoría semanal como «N por día» (solo visual, sin pérdida). El día de producción no queda ninguna app vieja (un solo APK con todo).
  - 7.8a (`89b5d13`, **1.4.18 / vc 32**; verificada en Registro Dev el 2026-12-07): búsqueda en internet (TVmaze, AniList, Open Library) y metadatos del título. **Con SQL:** la migración 12 de Supabase, `supabase/migrations/20261208000100_metadatos_externos.sql` (DESPUÉS de la 11; aplicarla y verificarla con `supabase/verificar-fase7-8a.sql`, 14/14), y la migración local 13, que corre sola al abrir la app (aditiva: las 4 columnas `external_*` / `cover_url` / `release_status` en `backlog`). Compatibilidad a: la 1.4.17 contra un servidor con la 12 la tolera (ignora las columnas y no las pisa).
  - **El APK de producción será la 1.4.18 / vc 32** (las 1.4.13–1.4.17 quedan solo en Dev). Ese día, en este orden:
    1. **a)** el respaldo de archivo permanente, por la migración local 11 (como en la 6.7);
    2. **b)** el respaldo «antes» desde la app;
    3. **c)** en el SQL Editor de **Poguis** (comprobando que es Poguis y no Registro Dev), en orden:
       - la 9.ª, `20261201000100_bloque_k.sql` → `verificar-fase7-7a2` 11/11;
       - la 10.ª, `20261203000100_tipo_peliculas.sql` → `verificar-fase7-7b1` 6/6;
       - la 11.ª, `20261207000100_ritmo_semanal.sql` → `verificar-fase7-7b2` 9/9;
       - la 12.ª, `20261208000100_metadatos_externos.sql` → `verificar-fase7-8a` 14/14;
       - y después `verificar-fase2` 22/22 y `auditar-fase6` (todos los estrictos ok);
    4. **d)** `install -r` del APK de producción, con la huella EAS `3132ded2…3e52` comprobada con `apksigner` y el `firstInstallTime` sin cambio;
    5. **e)** al abrir, las migraciones locales 10, 11, 12 y 13 corren solas (`user_version` 9 → 13, con las copias `pre-migracion-v10`, `-v11`, `-v12` y `-v13`);
    6. **f)** el respaldo «después», `validar-respaldo` de los dos, `comparar-sync` antes vs después (16 tablas, mismo saldo) y `verificar-fase5` en Poguis comparado con «después».
- **Dev siempre antes que producción.** Los experimentos van contra Registro Dev; nunca un APK de producción en un emulador con datos de prueba.
- **Protocolo de instalación en producción:**
  1. respaldo "antes" desde la app;
  2. `install -r` encima, sin desinstalar, comprobando la firma y el `firstInstallTime`. `apksigner` está en `D:\Users\Carlos\AppData\Local\Android\Sdk\build-tools\36.0.0\apksigner.bat` (la 34.0.0 no existe en esta PC; `scripts/build-apk.mjs` usa la 36.0.0);
  3. abrir y comprobar los datos y el indicador;
  4. respaldo "después";
  5. `validar-respaldo` de los dos y `comparar-sync` antes vs después (16 tablas desde la 7.5b1, mismo saldo);
  6. el usuario ejecuta `supabase/verificar-fase5.sql` en el SQL Editor de **Poguis**, comprobando que es Poguis y no Registro Dev, y se compara con "después".
- **El usuario aplica a mano** todo lo que toca los proyectos remotos (SQL Editor, dashboards). Claude Code solo escribe archivos y los prueba en local.
- **Revisar con lupa lo que se propone.** El usuario detectó errores reales en los planes y el SQL (la consulta B de la 6.6, plegada por Postgres al planificar). Una prueba que falla se arregla en la implementación, no cambiando la prueba sin justificarlo; las referencias se fijan contra el commit original.
- **Pruebas del celular con datos exactos (desde la 7.6b):** cada prueba dice qué crear (nombres, temporadas, capítulos, qué marcar) y los valores exactos que se deben ver (textos, %, orden). Al final dice explícitamente si se pueden borrar los datos de prueba de Registro Dev; el usuario los borra al terminar cada vuelta, salvo que se indique lo contrario.
- `.local-data/` es de solo lectura para Claude Code (las copias de trabajo van al scratchpad), sin imprimir valores de `.env`, contraseñas ni contenido de filas. **`validar-respaldo` y cualquier script con `--out` escriben siempre al scratchpad, nunca dentro de `.local-data/`** (hallazgo de la 7.6b, §17). `adb` solo con el emulador (`-s emulator-5554`) cuando se autorice; el celular lo maneja el usuario.
- Git: solo `main`; nunca push, merge, rebase, reset --hard ni clean.

- **Fixtures de prueba (7.1):** las suites leen `.local-data/fixtures-saneados/` (o `REGISTRO_FIXTURES_DIR`) a través de `scripts/lib/fixtures.mjs`. Los originales se borraron, así que esa carpeta ya no se puede regenerar: hay que conservarla.
  - El usuario guarda una copia (los 7 `.db` y `manifest.json`) en Google Drive, carpeta `RESPALDO/FIXTURES`. Se trata como dato privado: 2 fixtures tienen datos reales del celular, aunque sin contraseña.
  - Al restaurarla, `fixture()` valida cada copia contra el SHA-256 de `manifest.json`. Si falta algo o no coincide, las suites fallan con un mensaje claro.

## 3. Backlog de la Fase 7 (sin orden decidido; cada punto se planifica y aprueba aparte)
Cerrado: el punto 7 (7.1, ver §5). Los demás siguen pendientes.
1. **PIN / huella** para abrir la app. Cuidar que no rompa el offline-first: con datos locales la app siempre abre.
2. **Realtime** (cambios que llegan sin esperar al ciclo de 2 min). Hoy no está en la publicación de Realtime (auditoría 6.1); hace falta revisar RLS y el consumo del plan Free.
3. **Play Store / Play App Signing.** Hoy está fuera de alcance según el [OK] de Alcance, hasta que la app funcione al 100 % para uso personal. Implica la clave de subida frente al keystore de EAS actual: planificarlo sin perder la posibilidad de instalar encima.
4. **Restaurar un respaldo dentro de la app** ([PENDIENTE]). Hay que decidir qué pasa con la sync, la outbox y el `user_id`.
5. **JWT signing keys:** migrar y revocar el secreto JWT legacy ([PENDIENTE]). **Antes, investigar el efecto sobre las sesiones activas** (si cierra la sesión del celular y cómo se recupera, también sin red). Riesgo teórico: `service_role` nunca se filtró y las claves legacy ya están desactivadas como API keys.
6. **Borrar u ocultar categorías de dinero** desde la interfaz (IDEA de la 6.6). Además, Dinero también muestra los nombres usados en `balance_history` (`getDistinctCategories`).
7. ~~**Fixtures saneados** para cerrar el grupo B de copias con contraseña.~~ **[CERRADA 2026-11-16, 7.1, implementación `89a3514`]** (ver §5).
8. Otras ideas anotadas:
   - **Pantalla de consentimiento de Google en Testing:** Google muestra "Google no verificó esta app". Valorar publicarla si llega a la Play Store.
   - **Sin verificar en un dispositivo:**
     - la reconexión dentro de los 60 s de enfriamiento de auth-js seguida del ciclo por `TOKEN_REFRESHED` (solo en `probar-fase5`);
     - una cuenta Google distinta bloqueada (solo en `probar-fase3`).
   - **Descartado:** el cursor para las tablas vacías (DECISIONES.md, Descartado).
9. **Rediseño de entretenimiento (subfases 7.3–7.10):** ver `claude/DISENO-ENTRETENIMIENTO.md`. El análisis previo (7.2, §6), el motor puro (7.3, §7), la 7.4a (§8), la 7.4b (§9), la dirección visual (§10) la 7.5 (§11), la 7.5b1 (§12), la 7.5b2a (§13) y la 7.5b2b (§14, con la que se cierra la 7.5b2) están cerrados; el orden siguiente quedó [OK] el 2026-11-23 en el diseño (7.6, 7.7 Lectura, 7.7b Películas, 7.8…), y el 2026-11-28 se intercaló la 7.5c (B3 + B4, robustez del respaldo y de la limpieza) antes de la 7.6; cerrada el mismo día (§15). El rediseño completo de las pantallas va al final, después de la 7.11 (decisión del usuario, 2026-11-22).
10. **FK local `seasons → series` en el pull** (hallazgo de la 7.5, anterior a ella; sin corregir). Las FK locales de la migración 2 son diferidas: si otro dispositivo sube una serie y sus temporadas entre el pull de `series` y el de `seasons` de este, la página de `seasons` falla al confirmar. La excepción sale de `localTx` sin capturar y el runner solo la escribe en la consola: ese ciclo no deja `last_error`, no bloquea filas y no baja las tablas siguientes. El ciclo siguiente lo corrige solo. Probado en `probar-fase7-5` §12a. La 7.5 evitó el mismo problema en `series.backlog_id` dejándolo sin FK local.

## 4. [PENDIENTE] vigentes (DECISIONES.md)
- **Restaurar un respaldo dentro de la app.**
- **JWT signing keys** (backlog de la Fase 7; investigar primero las sesiones).
- ~~Grupo B de copias con la contraseña antigua en `.local-data/`~~: resuelto en la 7.1 (pasa a [OK]). El grupo A (26) lo borró el usuario.

## 5. Fase 7.1 — fixtures saneados [CERRADA 2026-11-16]
- **Implementación:** `89a3514`. Scripts nuevos:
  - `scripts/lib/fixtures.mjs`;
  - `scripts/sanear-fixtures.mjs`;
  - `scripts/escanear-contrasenas.mjs`;
  - `scripts/probar-fase7-1.mjs`.
  Las suites leen las copias saneadas y nunca los originales. Sin cambios en `src/`, la app, versiones, migraciones ni `supabase/`.
- **Composición real del grupo B:** 7 fixtures y sus 4 copias `dryrun-fase1/*/antes/` tenían la contraseña real. Las 5 salidas de `probar-fase0/1` tenían valores ficticios propios, ahora sintéticos.
- **Verificación:** línea base en `f97227f` y tres corridas completas, con `probar-fase4` siempre sola: con `REGISTRO_FIXTURES_DIR`, con las copias definitivas del usuario y después de borrar los originales. Siempre los mismos conteos (`probar-fase3` 104, con +5 por la comprobación nueva; `probar-fase4` 88). `probar-fase7-1`: 26 OK con originales y 25 sin ellos (la rama "originales ya borrados" tiene una comprobación en vez de dos; 25 es el resultado normal desde el 2026-11-16).
  - `escanear-contrasenas`: 0 "real" en `.local-data/`.
  - `escanear-historial` y `verificar-secretos`: 0 hallazgos.
- **Hallazgos para el usuario (sin acción de Claude Code):**
  - `.local-data/emulador-credenciales.txt` (143 B): Claude Code no lo abrió. Puede tener credenciales del emulador en claro, y `escanear-contrasenas` no mira `.txt` ni `.log`. Lo revisa el usuario.
  - `.local-data/pruebas-fase4-dbg/`: un solo archivo, `F/app_registro_v3.db` (446.464 B, 2026-11-01), sin contraseña. Ningún script actual lo genera: es un resto de la depuración de la Fase 4.
  - **Respaldos `.db` anteriores a la migración 3** que se hayan compartido fuera de la PC (Google Drive, Descargas, chats o correo al usar la hoja de compartir de Android): la copia física conserva la contraseña antigua (DECISIONES.md, Seguridad); los `.json` la llevan como `[OCULTO]`. Revisarlos y borrarlos donde estén. El archivo permanente de Drive `RESPALDO/PROD` (`registro_respaldo_20261111-202909`, `user_version` 4) es posterior a la migración 3 y no la tiene.

## 6. Fase 7.2 — análisis [CERRADA 2026-11-17]
- **Commit:** `d55b5e1`. Solo lectura: sin cambios en `src/`, la app, el esquema, `supabase/` ni versiones; sin APK.
- **`docs/ENTRETENIMIENTO-ACTUAL.md`:** cómo funcionan hoy Pendiente, Series/Anime y Lectura, con referencias archivo:línea. Incluye el mapa de pantallas, el modelo de datos, estados, ciclo, cuotas, lectura, Pendiente, punto de inicio, la tabla de brechas, los riesgos R1–R14 y un anexo con el estado de React y los métodos de `db.js` de cada función de pantalla.
- **`scripts/probar-fase7-2.mjs`: 17 OK.** Son 14 casos de caracterización (C1–C14) como tablas de entrada → resultado actual (el oráculo para la 7.3), más la extracción y 2 pruebas negativas.
  - La suite ejecuta el código real de las pantallas: extrae las funciones con `@babel/parser` y `@babel/traverse`, dependencias transitivas que no están en `package.json`.
  - Usa solo datos sintéticos.
- **Hallazgos clave:**
  - **La lógica de la cola y del orden vive en closures de las pantallas** (R14), y las de lectura son copias de las de video (R13).
  - **C9 recalcula el pasado:** la frecuencia de lectura y la fecha de inicio (lectura y video) no tienen historial; solo las cuotas por día lo tienen (C4).
  - **El historial no se usa para contar:** el progreso sale del puntero (puntero − inicial, +1 si está cerrada, + `cycle_offset`). Eso explica R5–R8, y la grilla mueve el puntero sin escribir historial (R7).
  - **Datos de producción** (respaldo "segundo" de la 6.7): 1 categoría de video, 1 serie, 1 temporada y 11 filas en `watch_history`; nada de lectura; `backlog` solo con los 4 tombstones de prueba. El usuario los borra desde la app y el rediseño no los migra (`claude/DISENO-ENTRETENIMIENTO.md`, Alcance).
- **Siguiente:** el rediseño, subfases 7.3–7.10, según `claude/DISENO-ENTRETENIMIENTO.md`.

## 7. Fase 7.3 — motor puro [CERRADA 2026-11-18]
- **Commit:** `241c26e`; APK **1.3.5 / versionCode 9**. Sin cambios en `src/data/`, `src/sync/`, `backlogUtils.js`, migraciones ni `supabase/`.
- **Módulos puros en `src/entertainment/`**, compartidos por video y lectura. No usan React, SQLite, `Alert` ni `db`, y la fecha entra como parámetro. Devuelven datos y decisiones; las pantallas ejecutan los efectos (alertas con sus textos y escrituras en `db`, en el mismo orden).
  - `queue.ts`: `buildQueue`, `episodesForSeries`, `decideMarkWatched`. Antes eran `generateInterleavedList`, `generateEpisodesForSeries` y el cálculo de `onMarkWatched` en los dos registros.
  - `seriesDetail.ts`: `filterSeriesByTab`, `reorderActive`, `validateSeriesForm`, `isActiveLimitReached`, `buildSeriesSave`, `appendSeasonRow`/`removeSeasonRow`, `decideChapterTap`, `resolveProgressStatus`, `restartWatchedCount`, `decideTogglePause`, `categoryPauseDates`. Antes estaban dentro de los dos detalles.
  - Las 4 pantallas (`ChapterRegistryScreen`, `ReadingRegistryScreen`, `SeriesDetailScreen`, `ReadingDetailScreen`) llaman al motor. `SeriesAnimeScreen` y `BacklogScreen` no cambian.
  - **Comportamiento idéntico**, incluidos los bugs R1–R14 y R15 (temporada de 0 capítulos: `QueueVariant`). Se corrigen en la 7.4.
- **Pruebas en la PC:**
  - `scripts/probar-fase7-3.mjs` (**19 OK, 0 diferencias**): equivalencia con el código de `d55b5e1`, extraído con `git show`, en tres niveles:
    - los 14 casos;
    - la cola (nivel puro);
    - 13 familias de funciones de pantalla (nivel efectos): llamadas a `db` con sus argumentos y en orden, alertas, setters y cada botón, sobre 600 entradas por variante con semilla fija. Las excepciones se comparan por tipo y mensaje.
    - Incluye 2 controles negativos.
  - `scripts/probar-fase7-2.mjs`: **17 OK con `CASOS` intacto** (idéntico a `d55b5e1`). Inyecta el motor y obtiene la cola con el `loadData` real de cada registro.
  - Extractor compartido: `scripts/lib/extraer-pantalla.mjs`.
  - El resto de suites en verde, en serie, con `probar-fase4` sola (88 OK). `probar-fase3`: la versión fija pasa a 1.3.5 / 9.
  - `expo-doctor` 18/18 y `expo export` sin errores. `escanear-historial` y `verificar-secretos` en 0.
- **Registro Dev:** 1.3.5 instalada encima con el mismo `firstInstallTime`. La lista de verificación dio todo OK, y los pasos 1–3 (C1: cola, atraso, orden incorrecto) dieron igual que en la 1.3.4.
- **Producción, con el protocolo completo:**
  - respaldo "antes" (app 1.3.4) con "Sincronizado" y sin pendientes;
  - `install -r` de la 1.3.5 con la firma EAS `3132ded2…3e52` comprobada, de versionCode 8 a 9 y con el mismo `firstInstallTime`;
  - respaldo "después" (app 1.3.5);
  - los dos válidos (formato 2, `user_version` 5, outbox vacía) y `comparar-sync` idénticos en las 15 tablas, con el mismo saldo;
  - `verificar-fase5` en Poguis: 16/16 = "después" (31 / 12 / 19, un `user_id`).
- Observaciones del celular: O1 (límite obligatorio, mínimo 1, avisado al tocar Agregar; reemplaza R2) y O2 (Pendiente/Visto en el Registro de lectura) → 7.4a; O3 (Continuar y Volver a ver desde En espera y Terminado) → 7.6. Lista viva e ideas I1–I6 en claude/DISENO-ENTRETENIMIENTO.md.
- **Siguiente:** la 7.4 (correcciones del motor y fuente de verdad), según el diseño.

## 8. Fase 7.4a — historial como conteo, ciclo y correcciones [CERRADA 2026-11-20]
- **Commits:** `90ea3b5` (implementación, APK 1.3.6 / vc 10, solo Registro Dev) y `47f358c` (corrección tras la prueba del celular, APK **1.3.7 / versionCode 11**). Sin cambios de esquema, migraciones, `src/sync/` ni `supabase/`.
- **Qué cambió:**
  - **El historial cuenta lo visto:** `watched_count` de una serie = sus filas vivas de `watch_history` + `reading_history`; `totalWatched` de una categoría = la suma de TODAS sus series vivas (también pausadas y cerradas). El puntero solo dice cuál es el siguiente; `initial_*` y `cycle_offset` ya no cuentan.
  - **La grilla es "marcar vistos hasta aquí":** hacia adelante escribe una fila por capítulo en una sola transacción y pide confirmación con más de 1; hacia atrás pregunta "¿Desmarcar desde…?" y borra la fila más reciente de cada capítulo. En el último capítulo sigue la alerta En espera / Terminado.
  - **Ciclo:** la serie nueva va al final de la vuelta en curso. La pausada que se reanuda entra en esa vuelta y **conserva su lugar** (E3 opción B, decidida tras la prueba de la 1.3.6).
  - **Corregidos:** R1, R2, R5–R8, R15 y R16 (hueco de temporadas). **Cerradas:** O1 (límite obligatorio ≥ 1, aviso antes del formulario), O2 (pestañas del Registro de lectura en modo oscuro) y O4 (temporadas de al menos 1 capítulo).
- **Pruebas en la PC:**
  - `scripts/probar-fase7-4a.mjs`: **35 OK** (ciclo E1–E3, escenario P4 y flechas con una pausada, grilla, R8, reiniciar, R1, cabecera del Registro, R15, hueco, O1, O4, outbox y sync de un `interleave_offset` negativo por PGlite).
  - `probar-fase7-2`: **17 OK**; `CASOS` cambia solo en C2, C3, C7, C11 y C12 frente a `241c26e`.
  - `probar-fase7-3`: **12 OK, 0 diferencias** frente a `241c26e` en las familias que no cambian.
  - El resto de suites en verde, en serie, con `probar-fase4` sola (88 OK). `expo-doctor` 18/18, `expo export` sin errores, `escanear-historial` y `verificar-secretos` en 0.
- **Registro Dev:** la 1.3.6 (P1–P13) y la 1.3.7 (P4, flechas, P2, P5 y P12), todo OK.
- **Producción, con el protocolo completo:**
  - respaldo "antes" (app 1.3.5);
  - `install -r` de la 1.3.7 con la firma EAS `3132ded2…3e52` comprobada, de versionCode 9 a 11 y con el mismo `firstInstallTime`;
  - respaldo "después" (app 1.3.7);
  - los dos válidos y `comparar-sync` idénticos en las 15 tablas, con el mismo saldo;
  - `verificar-fase5` en Poguis = "después" en las 16 filas (31 / 12 / 19, un `user_id`).
- **Siguiente:** la 7.4b (con migración, primero en Supabase), según el diseño. Cerrada: ver §9.

## 9. Fase 7.4b — historial de ritmo, fecha de inicio fija y R10–R12 [CERRADA 2026-11-21]
- **Commit:** `20ad1cb`; APK **1.3.8 / versionCode 12**. Migración 5 de Supabase (`supabase/migrations/20261121000100_frecuencia_cuotas.sql`, solo aditiva) y migración local 6 (`src/data/db/migration6.ts`, copia `pre-migracion-v6`). Verificación de solo lectura: `supabase/verificar-fase7-4b.sql` (9 filas).
- **Qué cambió:**
  - **El ritmo cambia desde mañana:** cuotas por día y, en lectura, frecuencia. El período vigente cierra hoy y se abre uno nuevo desde mañana, así que ni la meta de hoy ni la de los días anteriores cambian.
  - **R10:** otra edición del mismo día actualiza el período que empieza mañana; si deshace el cambio, ese período se borra y el anterior se reabre. Nunca queda un período con fin anterior a su inicio.
  - **R11:** la comparación es por contenido (cuotas normalizadas a los 7 días, sin depender del orden de las claves, y la frecuencia en lectura). Una edición sin cambios, o que solo toca el nombre, la descripción o el límite, no crea período.
  - **La frecuencia va en el historial** (`entertainment_quotas_history.frequency`). Un período de lectura de antes (NULL = la de la categoría) se congela con ese valor al cerrarse.
  - **"1 cada N":** fracciones exactas por período, redondeando solo el total. Los días de atraso y adelanto se expresan en el N de hoy y de mañana; con un solo período es la fórmula de siempre.
  - **Fecha de inicio:** fija con registros (en la pantalla, con el texto "La fecha de inicio no se puede cambiar porque ya hay registros.", y en el repositorio). Sin registros es editable y el primer período se mueve con ella.
  - **R12:** reanudar una pausa el mismo día en que empezó la borra lógicamente. Nota: como la pausa no tuvo efecto, hoy vuelve a contar para la meta.
- **Pruebas en la PC:**
  - `scripts/probar-fase7-4b.mjs`: **24 OK**.
  - `probar-fase7-2`: **17 OK**; `CASOS` cambia en C4, C9 y C14.
  - `probar-fase7-3`: **12 OK**.
  - El resto de suites en verde, en serie, con `probar-fase4` sola (88 OK).
  - Compatibilidad 1.3.7 ↔ 1.3.8 probada con PGlite y el código real de `47f358c`:
    - **a.** la 1.3.7 contra un servidor CON la columna: pull sin fallos y su push conserva `frequency`;
    - **b.** la 1.3.8 contra un servidor SIN ella: filas bloqueadas, que suben tras el SQL y "Reintentar".
  - Privilegios de la tabla y de sus columnas idénticos antes y después de la migración.
- **Hallazgo:** C14 pasaba sin probar nada desde la 7.2 (`every` sobre una lista vacía). Ahora usa `some` y `pausasVivas`.
- **Registro Dev:**
  - SQL aplicado, `verificar-fase7-4b` 9/9;
  - partes HOY y MAÑANA de la lista, todo OK;
  - el respaldo HOY tenía 2 períodos por categoría editada, la frecuencia 2 congelada y las pausas sin efecto borradas.
- **Producción, con el protocolo completo:**
  - respaldo "antes" (app 1.3.7, v5);
  - SQL en Poguis (`verificar-fase7-4b` 9/9) justo antes del `install -r` de la 1.3.8, con la firma EAS `3132ded2…3e52`, de versionCode 11 a 12 y con el mismo `firstInstallTime`;
  - respaldo "después" (app 1.3.8, v6, con `pre-migracion-v6`);
  - los dos válidos y `comparar-sync` idénticos en las 15 tablas, con el mismo saldo;
  - `verificar-fase5` = "después" en las 16 filas (31 / 12 / 19, un `user_id`) y `auditar-fase6` 18/18.
- **Siguiente:** la dirección visual (O5 y el diseño visual de las ideas), antes de la 7.5. Cerrada: ver §10.

## 10. Dirección visual — tema A, tipografía, hojas propias y nombres largos [CERRADA 2026-11-22]
- **Commit:** `c8eb200`; APK **1.3.9 / versionCode 13**. Solo visual: sin cambios de esquema (`user_version` 6), migraciones, `src/entertainment/`, `src/data/`, `src/sync/`, `src/services/`, `src/auth/` ni `supabase/`; sin SQL.
- **Qué cambió:**
  - **Tema A "Hueso y petróleo"** (claro y oscuro) en `src/contexts/ThemeContext.js`, única fuente de colores, fuentes y radios. Las pantallas usan tokens (`theme.*` o `makeStyles(t)`), nunca colores fijos. Se conserva la preferencia `app_theme`; "seguir el sistema" no se agrega.
  - **Plus Jakarta Sans** 400/500/600/700 embebida con el plugin de `expo-font`; `src/components/AppText.js` (`Text` y `TextInput`) pone la familia de cada peso.
  - **Hojas propias (O6):** `BottomSheet`, `Toast`, `SheetProvider` (cola, de a una) y `useSheet` (`confirm` / `informar` / `avisar`) reemplazan los 78 `Alert.alert`, con los mismos textos. Sin excepciones.
  - **Nombres largos:** 2 líneas en filas y tarjetas, 3 en el título del detalle, 2 en la categoría de una cabecera, 1 con elipsis en subtítulos y metadatos; los mensajes de las hojas, completos.
  - **Barras:** borde a borde (`edgeToEdgeEnabled`), una sola `StatusBar` en la raíz y `expo-navigation-bar` solo para el color de los íconos. Splash `#F6F1E8`; el ícono adaptativo no cambió.
  - **Colores de identidad** con los tonos del tema: tipos y estados de Pendiente, crédito (azul) y débito (verde), lo que debo (rojo) y lo que me deben (azul), ingreso y gasto, y los turnos y resaltados de Trabajo.
- **Pruebas en la PC:**
  - `scripts/probar-tema.mjs` (nuevo): **48 OK**. Comprueba contrastes, 0 `Alert.alert`, 0 colores fijos, 0 tokens viejos, fuentes, la hoja, el aviso, los proveedores y que no hay cambios de esquema.
  - `probar-fase7-2` **17 OK** con `CASOS` intacto, `7-3` **12 OK** con 0 diferencias, `7-4a` **35 OK** y `7-4b` **24 OK**.
    - Solo cambia el mecanismo: `scripts/lib/hojas-stub.mjs` traduce las hojas al registro de `Alert`.
    - En la 7-3, el registro `retorno` se compara al final cuando hubo una alerta con botones, porque la función nueva espera la elección.
  - El resto de suites en verde, en serie, con `probar-fase4` sola (88 OK). `probar-fase3`: la versión fija pasa a 1.3.9 / 13.
  - `expo-doctor` 18/18, `expo export` sin errores, `escanear-historial` y `verificar-secretos` en 0.
- **Registro Dev:** 1.3.9 instalada encima. La lista por pantalla, en modo claro y oscuro, dio todo OK: nombres largos, hojas, aviso, Atrás, barras y fuente en modo avión.
- **Producción, con el protocolo completo:**
  - respaldo "antes" (app 1.3.8, v6);
  - `install -r` de la 1.3.9 con la firma EAS `3132ded2…3e52` comprobada, de versionCode 12 a 13 y con el mismo `firstInstallTime` (2026-09-21);
  - respaldo "después" (app 1.3.9, v6);
  - los dos válidos (formato 2, `user_version` 6, outbox vacía) y `comparar-sync` idénticos en las 15 tablas, con el mismo saldo;
  - `verificar-fase5` en Poguis = "después" en las 16 filas (31 / 12 / 19, un `user_id`).
- **Pendientes para una subfase de pulido** (sin corregir aquí; detalle en `claude/DISENO-ENTRETENIMIENTO.md`):
  - **B1:** en Dinero, "Seleccionar Rango" usa `now`, que no está definido; si el año queda vacío, la pantalla lanza un error.
  - **B2:** el formulario de Trabajo no tiene `onRequestClose`, así que Atrás no lo cierra.
  - **O7:** textos mejorables de las alertas.
- **Decisión del usuario (2026-11-22):** esta subfase aplicó solo la base visual. El rediseño completo de las pantallas va al final, después de la 7.11; "Hoy te toca" sigue en la 7.9.
- **Siguiente:** la 7.5, según el diseño. Cerrada: ver §11.

## 11. Fase 7.5 — vínculo Pendiente↔Series/Lectura y subtipo [CERRADA 2026-11-23]
- **Commits:** `c2c42c2` (APK 1.4.0 / vc 14, solo Registro Dev) y `1f1eec8` (corrección tras la prueba del celular, APK **1.4.1 / versionCode 15**). Migración 6 de Supabase (`supabase/migrations/20261122000100_vinculo_pendiente.sql`, solo aditiva) y migración local 7 (`src/data/db/migration7.ts`, copia `pre-migracion-v7`). Verificación de solo lectura: `supabase/verificar-fase7-5.sql` (15 filas).
- **Qué cambió** (decisiones D1–D9 en `claude/DISENO-ENTRETENIMIENTO.md`, "Pendiente ↔ Series/Lectura"):
  - **D1** `series.backlog_id` (la serie es la hija), con FK compuesta en el servidor y **sin FK local**. Un título tiene como máximo una serie viva vinculada, sin UNIQUE.
  - **D2** `backlog.status` guardado. Lo escribe solo `writeBacklogStatus`, desde el reflejo (`reflectLinkedBacklogStatus`), la liberación (`releaseLinkedTitles`) y la reconciliación (`reconcileLinkedTitles`, tras el pull completo de `series`). La etiqueta se lee de la serie.
  - **D3** las series sin vínculo quedan heredadas, sin acción "Vincular".
  - **D4** el nombre de la serie y el título de Pendiente se mantienen iguales en la misma transacción.
  - **D5 (versión final, corrección)** borrar una categoría borra sus series u obras vinculadas con su progreso, y sus títulos **vuelven a Pendiente sin vínculo** (y al selector). Borrar desde el detalle o desde Pendiente sigue borrando los dos lados.
  - **D6** en Pendiente, Mirando no se pone a mano en serie, anime ni lectura. Sin vínculo se alterna Pendiente ↔ Terminado, y pasar a Terminado pide confirmación ("Marcar como Terminado"). Las películas, igual.
  - **D7** `backlog.subtype` (`book` / `comic` / `manga`), obligatorio en lectura, con filtro.
  - **D8** "Nuevo título" desde Series/Lectura: título, tipo o subtipo y año.
  - **D9** los datos de prueba de Dev se borraron al cerrar.
  - **Reconciliación:** con series vivas → Mirando o Terminado; un título en Mirando sin series vivas y con al menos una vinculada borrada → Pendiente. Un Terminado no se toca, ni un Mirando sin ninguna serie vinculada.
  - **Interfaz:** "De Pendiente" / "Nuevo título" al agregar (selector `PendientePicker`), chip "Vinculado", textos de borrado, subtipo y filtro en Pendiente. La elección de "Agregar" se limpia al editar, cerrar o guardar.
- **Pruebas en la PC:**
  - `scripts/probar-fase7-5.mjs`: **61 OK** (motor puro, alta vinculada, reflejo en cada camino de `series.status`, comprobación estática del punto único con control negativo, selector, borrados, D4, D6, migración 7 sobre una v6 de `6a1722f`, Supabase en PGlite, sync entre dispositivos y reconciliación, carreras del pull, 23503, `unblockAll`, compatibilidad a y b, el borrado de una categoría igual que en `c2c42c2` en todo lo demás).
  - El resto en verde, en serie, con `probar-fase4` sola: `probar-fase0` 22, `probar-fase1` 82, `dryrun-fase1` 60, `probar-fase2` 63, `probar-fase3` 104, `probar-fase4` 88, `probar-fase5` 35, `probar-fase6` 13, `probar-fase6-2` 47, `probar-fase6-5` 45, `probar-fase6-6` 29, `probar-fase6-7` 39, `probar-fase7-1` 25, `probar-fase7-2` 17 (`CASOS` cambia solo en C13), `probar-fase7-3` 12 (0 diferencias), `probar-fase7-4a` 35, `probar-fase7-4b` 24, `probar-tema` 48 y `test-date-range` 24.
  - `expo-doctor` 18/18, `expo export` sin errores, `escanear-historial` y `verificar-secretos` en 0.
- **Registro Dev:**
  - SQL antes del APK 1.4.0 (`verificar-fase7-5` 15/15, `auditar-fase6` con todos los estrictos ok, `verificar-fase2` 22/22);
  - la 1.4.0 instalada encima: lista de 29 pasos OK, con las observaciones O8–O14 (en el diseño);
  - la 1.4.1 instalada encima (sin SQL), de versionCode 14 a 15 y con el mismo `firstInstallTime`: pasos 1–12 OK;
  - el respaldo "después" de la 1.4.0 es válido (`user_version` 7, outbox vacía, columnas nuevas). Los datos de prueba se borraron al cerrar (§1).
- **Producción, con el protocolo completo:**
  - respaldo "antes" (app 1.3.9, v6, outbox vacía, 31 / 12 / 19, un `user_id`);
  - SQL en Poguis el 2026-11-23, justo antes del `install -r` (`verificar-fase7-5` 15/15, `auditar-fase6` con todos los estrictos ok, `verificar-fase2` 22/22). La 1.3.9 sincronizó bien con el esquema nuevo;
  - `install -r` de la 1.4.1 con la firma EAS `3132ded2…3e52` (verificada por `build:release` y por el `install -r` sobre la app firmada con EAS), de versionCode 13 a 15 y con el `firstInstallTime` 2026-09-21 07:49:29 antes y después;
  - respaldo "después" (app 1.4.1, v7, `pre-migracion-v7` en `meta.backupDirFiles`, outbox vacía) y `comparar-sync` antes vs después idénticos en las 15 tablas, con el mismo saldo;
  - `verificar-fase5` en Poguis = "después" en las 16 filas (31 / 12 / 19, un `user_id`).
- **Hallazgos:**
  - **FK local `seasons → series` en el pull:** anterior a la 7.5, sin corregir (§3, punto 10).
  - **Dos reglas nuevas del motor** (DECISIONES.md, Sincronización; `docs/MAPEO-SYNC.md`): el pull aplica y compara solo las columnas que trae la fila remota; "Reintentar" (`unblockAll`) libera también las entradas que esperan a un padre bloqueado (`PARENT_BLOCKED`).
  - **Límite conocido:** si se borra una serie mientras su título todavía no llegó al celular (solo con dos dispositivos), el título vuelve a Pendiente sin vínculo por la reconciliación. No se pierde nada.
  - **Respaldo "antes" de Registro Dev perdido.** Sin impacto: era solo Dev, y la migración se verificó con `verificar-fase7-5` (15/15), `auditar-fase6` (todos los estrictos ok), `verificar-fase2` (22/22) y las pruebas del celular. En producción el "antes" sigue siendo obligatorio.
  - **Formulario de categorías de lectura:** el límite (`series_count`) aparece dos veces, como "Límite (Viendo)" y como "Límite Simultáneo (Viendo)". Es el mismo campo. → 7.7.
- **Observaciones del celular:** O8–O14 en `claude/DISENO-ENTRETENIMIENTO.md` (Observaciones). El orden tras la 7.5 y O11, O13 y O14 quedaron [OK] el 2026-11-23.
- **Siguiente:** la 7.5b (Pendiente: O8–O12), según el diseño. Se dividió en 7.5b1 (cerrada: ver §12) y 7.5b2.

## 12. Fase 7.5b1 — etiquetas [CERRADA 2026-11-25]
- **Commits:**
  - `1d8d756` (APK 1.4.2 / vc 16, solo Registro Dev);
  - `a0a4cfc` (corrección 1, APK 1.4.3 / vc 17, solo Registro Dev);
  - `78d8755` (corrección 2, APK **1.4.4 / versionCode 18**, producción);
  - el commit de este cierre.
  - Migración 7 de Supabase (`supabase/migrations/20261124000100_etiquetas.sql`, solo aditiva) y migración local 8 (`src/data/db/migration8.ts`, copia `pre-migracion-v8`). Verificación de solo lectura: `supabase/verificar-fase7-5b1.sql` (20 filas).
- **Qué cambió** (decisiones E1–E9 y P-a…P-f en `claude/DISENO-ENTRETENIMIENTO.md`, "Decisiones de la 7.5b1"):
  - **Modelo A:** catálogo sincronizado `backlog_tags` (`section`, `name`, `name_key`) y `backlog.tags` (nombres; TEXT con JSON en local, jsonb en el servidor; NULL = sin etiquetas).
  - **`name_key`:** el nombre normalizado en minúsculas, calculado solo por la app. Clave natural y UNIQUE `(user_id, section, name_key)` en los dos lados, con los tombstones incluidos: crear o renombrar a la clave de una borrada la revive (P-b). En el servidor, CHECK de `name` de 1 a 30 y de `name_key` de 1 a 60.
  - **Forma canónica de `backlog.tags`:** sin repetir por clave, ordenada por clave código por código, NULL si queda vacía. La aplican el repositorio y el mapeo (también al bajar). En pantalla, `localeCompare('es')`.
  - **Todo compara por clave:** guardar un título usa el nombre del catálogo; el filtro (TODAS las elegidas, o "Sin etiquetas") y el conteo de borrado ("Se quitará de N títulos." / "Se quitará de 1 título." / "No está en ningún título."). Renombrar, también solo mayúsculas, reescribe los títulos de la sección.
  - **Pantalla:** chips en el formulario, con "Nueva etiqueta" y "De otras secciones"; gestión por sección; filtro en las 4 secciones; etiquetas de la fila en 1 línea. Fuera las chips y el filtro de franquicia (O9 cerrada).
  - **`backlog.franchise`** queda como columna heredada: no se muestra, no se filtra ni se escribe (el DEFAULT llena las altas; editar conserva el valor).
  - **`linkAccount`** reescribe también `backlog_tags.user_id`.
  - **Sync:** `backlog_tags` al final de `TABLES`, `NATURAL_KEYS` `(user_id, section, name_key)`, tipo `tags` canónico en el mapeo. Herramientas en 16 tablas; `verificar-fase5` de 17 filas.
- **Corrección 1** (1.4.3, tras la prueba del celular):
  - **C1:** en Pendiente el título se ve completo en la fila; el campo de título es multilínea (hasta 5 líneas, Enter cierra el teclado, los saltos de línea pasan a espacio).
  - **C2 y C3** (el teclado tapaba campos): **`HojaConTeclado`**, sin `Modal` nativo. Usa el alto del evento de teclado (`e.endCoordinates.height`) y los insets de safe-area, sin `KeyboardAvoidingView`, y lleva el campo con el foco a la vista con `measureLayout`. Se usa en el formulario de Pendiente, la gestión de etiquetas, las categorías y los formularios de serie y de obra (variante centrada).
  - **Atrás con pila de hojas:** `App.js` es el único listener de `hardwareBackPress` y primero cierra la hoja abierta (`src/hooks/hojasAbiertas.js`).
- **Corrección 2** (1.4.4):
  - **D1** (la gestión quedaba fija en ~2,5 filas): la causa era un `maxHeight` en porcentaje contra un envoltorio que mide su contenido. Ahora las tarjetas no tienen porcentajes ni altos fijos, y **`alturaHoja`** (función pura) da el máximo: 85 % de la ventana con el teclado cerrado, el área libre con el teclado abierto.
  - **D2** (franja bajo la hoja): la hoja se dibujaba dentro del `SafeAreaView` de la pantalla. Ahora se dibuja en **`HojasHost`**, el último hijo de la `View` raíz de `App.js`, a través de un almacén puro (`src/hooks/almacenHojas.js`, id estable, publicación en `useLayoutEffect`).
- **Pruebas en la PC (finales, 1.4.4):**
  - `scripts/probar-fase7-5b1.mjs`: **51 OK**. Cubre el módulo puro, el catálogo, renombrar y borrar con sus textos, guardar en una transacción, la forma canónica y los huérfanos, el filtro, la comprobación estática de `franchise`, la migración 8 sobre una v7 de `1f1eec8`, Supabase en PGlite, la sync entre 2 dispositivos, la compatibilidad a y b, `linkAccount`, C1, Atrás con el `handleBack` real, `alturaHoja` y el almacén.
  - `probar-tema` **54** (sección 8, teclado: `HojaConTeclado`, Atrás con un solo listener, campos dentro de la hoja, ningún alto fijo, con controles negativos).
  - `probar-fase1` **85** (+3: una prueba por cada mutación nueva de la fachada).
  - Las demás, iguales a la 7.5, en serie y con `probar-fase4` sola: `probar-fase0` 22, `dryrun-fase1` 60, `probar-fase2` 63, `probar-fase3` 104, `probar-fase4` 88, `probar-fase5` 35, `probar-fase6` 13, `probar-fase6-2` 47, `probar-fase6-5` 45, `probar-fase6-6` 29, `probar-fase6-7` 39, `probar-fase7-1` 25, `probar-fase7-2` 17 (`CASOS` sin cambios), `probar-fase7-3` 12, `probar-fase7-4a` 35, `probar-fase7-4b` 24, `probar-fase7-5` 61 y `test-date-range` 24.
  - `expo-doctor` 18/18, `expo export` sin errores, `escanear-historial` y `verificar-secretos` en 0.
- **Registro Dev** (Android 17 / SDK 37):
  - el SQL se aplicó antes de la 1.4.2 (`verificar-fase7-5b1` 20/20, `verificar-fase2` 22/22, `auditar-fase6` con los estrictos ok);
  - 1.4.2 → 1.4.3 → 1.4.4, siempre `install -r` con el mismo `firstInstallTime` (2026-11-02 13:00:52);
  - los respaldos "antes" (v7) y "después de instalar" (v8) son idénticos en las 16 tablas. El respaldo final de la 1.4.2 coincide con `verificar-fase5` de Registro Dev (17/17), con `backlog.tags` canónicas y el catálogo sin anomalías;
  - los datos de prueba se usaron hasta cerrar la 7.5b2 y después los borra el usuario (§1).
- **Producción, con el protocolo completo** (2026-11-25):
  - respaldo "antes" `registro_respaldo_20261125-211157` (app 1.4.1, v7, outbox vacía, 31 / 12 / 19, un `user_id`);
  - SQL en Poguis justo antes del `install -r` (`verificar-fase7-5b1` 20/20, `verificar-fase2` 22/22 con 16 tablas y 8 FK compuestas, `auditar-fase6` con todos los estrictos ok; informativo #31: 12 MB);
  - `install -r` de `registro-release-1.4.4-vc18-78d8755.apk`, con la firma EAS `3132ded2…3e52` verificada con `apksigner` antes de instalar, de versionCode 15 a 18 y con el `firstInstallTime` 2026-09-21 07:49:29 antes y después;
  - respaldo "después" `registro_respaldo_20261125-211946` (app 1.4.4, v8, `pre-migracion-v8`, 1 resumen nuevo en `_migration_log`, `backlog_tags` vacía, `tags` NULL, outbox vacía) y `comparar-sync` antes vs después idénticos en las 16 tablas, con el mismo saldo;
  - `verificar-fase5` en Poguis (17 filas) = "después" en las 17 (31 / 12 / 19, `backlog_tags` 0/0/0, un `user_id`).
- **Hallazgos:**
  - **Compatibilidad b** (el APK antes que el SQL): las filas de `backlog` y `backlog_tags` quedan bloqueadas, el pull de `backlog_tags` falla y el ciclo termina "offline": el indicador dice "Sin conexión" aunque haya red. No se pierde nada, y tras el SQL + "Reintentar" converge. El orden de siempre (SQL → APK) lo evita; el motor no se cambió.
  - **`scripts/lib/ts-esm-hook.mjs`** resuelve ahora los imports sin extensión entre módulos de `src/` (desde que `mapping.ts` importa `tags.ts`).
  - **Android 17 con borde a borde obligatorio:** el `Modal` nativo vive en su propia ventana, el teclado no lo redimensiona, y los eventos de teclado de RN 0.81 son de la ventana de la actividad. De ahí `HojaConTeclado` y `HojasHost`. Plan B documentado y no instalado: `react-native-keyboard-controller` 1.18.5 (Expo SDK 54), que exige `react-native-reanimated` ~4.1.1 y `react-native-worklets` 0.5.1, `KeyboardProvider` y recompilar lo nativo.
  - **Formularios fuera del módulo** con el mismo problema del teclado: Tarjetas, Servicios y Dinero **sí**; Deudas/Préstamos, Estadísticas y Trabajo **probable**. → subfase de pulido, junto con B2. `PendientePicker` pasa a `HojaConTeclado` en la 7.5b2, por su campo de búsqueda (O10).
- **Observaciones del celular:** O15 (títulos completos dentro de una categoría) en el diseño → 7.5b2.
- **Siguiente:** la 7.5b2 (Pendiente compacto O12, selector "De Pendiente" dinámico O10, O8 y O15), según el diseño. Se dividió en 7.5b2a (cerrada: ver §13) y 7.5b2b (F1).

## 13. Fase 7.5b2a — Pendiente compacto (O12 + O8) [CERRADA 2026-11-28]
- **Commits:** `fa49659` (implementación, APK 1.4.5 / vc 19) y el commit de este cierre.
- **Plan aprobado el 2026-11-25**, con dos revisiones:
  - se aceptaron las 7 contradicciones;
  - se decidieron P1–P12;
  - ajustes de la aprobación: año por tipo, desempates explícitos, el `git diff --stat` fuera de la suite y la cobertura enumerada.

  Las decisiones F1–F10 están en `claude/DISENO-ENTRETENIMIENTO.md` (Decisiones de la 7.5b2). F5 y F10 son de la 7.5b2b.
- **Sin esquema ni SQL:**
  - `user_version` sigue en 8 y las migraciones de Supabase siguen en 7;
  - `src/data/`, `src/sync/` y `supabase/` no se tocan.
- **App:** 1.4.5 / vc 19, en producción y en Registro Dev.
- **Qué cambia:**
  - **Cabecera compacta:**
    - título con Buscar, Filtros (contador de 0 a 3) y Etiquetas;
    - los 4 tipos en una fila fija (`FilaTipos`);
    - las pestañas de estado.
  - **Paginador de estados** (`PaginadorEstados`): `FlatList` horizontal con `pagingEnabled`.
  - **Hoja "Filtros"** (`FiltrosPendienteHoja`, sobre `HojaConTeclado`): subtipo, etiquetas (`EtiquetasFiltro`, antes `EtiquetasFiltroHoja`), año y orden.
  - **Búsqueda** (`BuscarPendiente`): la única excepción de teclado, identificada por `nativeID`.
  - **Memoria de sesión** (`memoriaPendiente`).
  - **Módulo puro `backlogList.ts`:** arma la lista en memoria a partir de una sola lectura por sección.
  - **Íconos** Lucide 14.0.0: `Icono`, importación estática y plugin en `app.json`.
  - **Formulario:**
    - el tipo, segmentado (de solo lectura al editar);
    - los años, solo con dígitos.
  - **El "+"** se dibuja con el ícono `plus` (O8).
- **Cambios de orden declarados** frente a la 1.4.4:
  - el título pasa de BINARY a `localeCompare('es')`;
  - sin año va al final también en ascendente, y se usa la otra columna cuando falta la principal;
  - los empates se ordenan por título y después por id.
- **Pruebas en la PC (etapa A):**
  - `probar-fase7-5b2a` (nueva): **33 OK**;
  - `probar-tema`: **58 OK** (antes 54: la excepción acotada y los íconos, cada uno con su control negativo; los 5 controles de la excepción salen uno por uno en la salida);
  - `probar-fase7-5b1`: **51 OK** (rutas nuevas y la dependencia `setActiveTab` del arnés);
  - `probar-fase3`: **104 OK** (versión 1.4.5 / 19);
  - las demás, con los conteos de la 7.5b1:

    | Suite | OK |
    |---|---|
    | fase0 | 22 |
    | fase1 | 85 |
    | dryrun1 | 60 |
    | fase2 | 63 |
    | fase4 (sola) | 88 |
    | fase5 | 35 |
    | fase6 | 13 |
    | 6-2 | 47 |
    | 6-5 | 45 |
    | 6-6 | 29 |
    | 6-7 | 39 |
    | 7-1 | 25 |
    | 7-2 | 17 |
    | 7-3 | 12 |
    | 7-4a | 35 |
    | 7-4b | 24 |
    | 7-5 | 61 |
    | date | 24 |
  - `npx expo-doctor` 18/18; `npx expo export --platform android` sin avisos nuevos (el bundle JS no lleva `Lucide.ttf`);
  - `escanear-historial` y `verificar-secretos` en 0;
  - `git diff --stat b743e8f -- src/data src/services/db.js src/entertainment/tags.ts src/entertainment/link.ts` vacío.
  - En la revisión antes del commit, la prueba funcional de P7 sumó el caso "agregar en la misma sección estando en Mirando → Pendiente" (el código ya lo hacía), dentro del mismo OK.
- **APK:**
  - dev `registro-dev-1.4.5-vc19-fa49659.apk`, huella `fac61745…1033b9c`;
  - release `registro-release-1.4.5-vc19-fa49659.apk`, huella EAS `3132ded2…3e52`;
  - los dos sin `-mod-` y con `verificar-secretos --apk` en 0;
  - **fuentes:** `assets/fonts/Lucide.ttf` (814.904 bytes) una sola vez y las 4 Plus Jakarta Sans. El log muestra la tarea `copyFonts` del paquete;
  - **tamaño:** el APK crece unos 429 KB frente al 1.4.4 (66.388.860 → 66.828.249 bytes el release);
  - los avisos del build son los mismos que los del 1.4.4.
- **Registro Dev:**
  - `install -r` el 2026-11-26 (21:06:14), de vc 18 a 19, mismo `firstInstallTime`;
  - pruebas del celular A–J todas OK, en modo claro y oscuro:
    - íconos sin red desde el primer arranque;
    - cabecera y "+" centrado;
    - paginador;
    - hoja Filtros;
    - orden E7 en Hermes igual que en Node ("Ábaco" antes de "abeja", "Ñandú" después de "nube");
    - búsqueda y teclado;
    - memoria de sesión;
    - formulario y P7;
    - D6;
    - sin regresiones en el selector.
  - Los datos de prueba se usaron hasta cerrar la 7.5b2b y después los borra el usuario (§1).
- **Producción (2026-11-28), con el protocolo completo:**
  - respaldo "antes" `registro_respaldo_20261128-075437` (app 1.4.4, v8, outbox vacía);
  - huella del APK comprobada con `apksigner` antes de instalar;
  - `install -r` a las 08:03:58, de vc 18 a 19, con el `firstInstallTime` 2026-09-21 07:49:29 antes y después;
  - respaldo "después" `registro_respaldo_20261128-080725` (app 1.4.5, formato 2, v8, outbox vacía, 0 violaciones de FK, 23 archivos en `meta.backupDirFiles`);
  - `comparar-sync` antes vs después: idénticos en las 16 tablas, con el mismo saldo;
  - `verificar-fase5` en Poguis: 17/17 `ok` = "después" (31 / 12 / 19, `backlog_tags` 0/0/0, un `user_id`).
  - Sin SQL: Supabase sigue con 7 migraciones, `user_version` 8 y 16 tablas.
- **Hallazgo C4 (no se corrige):** con navegación por gestos, deslizar desde el borde de la pantalla dispara el gesto Atrás de Android y la app sale de Pendiente al inicio. Desde el centro, el paginador funciona.
  - Se acepta como comportamiento del sistema: evitarlo exigiría `setSystemGestureExclusionRects` con un módulo nativo (contra F3), y Android limita la exclusión a 200 dp por borde.
  - Si molesta en el uso diario, se revisa en el rediseño completo.
- **Hallazgo (respaldos): el `.db` suelto `registro_respaldo_20261128-080720.db`.**
  - **El listado normal tiene 22 archivos:** la pre-migración, 10 pares y el `.db` del propio respaldo. Ese `.db` aparece sin su `.json` porque `meta.backupDirFiles` se arma mientras se escribe el JSON. La retención corre después, desde `HomeScreen`. El "antes" listaba 22.
  - **El "después" lista 23:** el archivo de más es `registro_respaldo_20261128-080720.db` (401.408 bytes), sin `.json` en el listado, de un respaldo empezado a las 08:07:20, cinco segundos antes del "después".
  - **Dos hipótesis, sin decidir:**
    - (a) **dos respaldos a la vez:** un segundo toque en "Respaldar datos" a las 08:07:25 empezó otro mientras el primero todavía armaba su JSON. El listado del segundo se tomó antes de que existiera `080720.json`, que entonces sí estaría en el celular;
    - (b) **intento que no terminó:** escribió el `.db` y no el JSON (error o cierre de la app).
  - **Cómo se verifica (tarea de la 7.5b2b):** en el respaldo "antes" de la 7.5b2b, revisar en `meta.backupDirFiles` (solo nombres, tamaños y fechas) si aparece `registro_respaldo_20261128-080720.json`, o si ese sello ya salió por la retención. **Resuelto en la 7.5b2b: hipótesis (b)** (solo está el `.db`; ver §14, B4).
  - **Sin riesgo para los datos:** es una copia más. La retención la cuenta como un respaldo (un sello con un solo archivo ocupa un lugar) y nunca borra los más nuevos, así que no puede tocar uno en curso.
  - **Mejora → subfase de pulido (B3 en el diseño):** desactivar "Respaldar datos" mientras corre un respaldo, para que un segundo toque no lance otro en paralelo. **Desde el cierre de la 7.5b2b, B3 va en la 7.5c** junto con B4 (§14).
- **Hallazgo (herramientas):** al escribir esta sección con un comando de bash, las comillas invertidas del texto se ejecutaron. Intentaron correr `git diff --stat` y `npm run build:dev\`, y los dos fallaron de inmediato ("invalid option" y "Missing script").
  - **Comprobado:** no hubo ningún efecto. `git status` solo muestra los archivos de la subfase, el último APK sigue siendo el 1.4.4 y `android/app/build.gradle` sigue siendo el del build 1.4.4 (2026-11-25 21:01).
  - **Regla nueva** (en `CLAUDE.md`, Git estricto):
    - nunca escribir contenido de archivos con comandos de shell (heredoc, `echo`, `printf`, `node -e`); usar siempre Write/Edit;
    - ningún comando de build sin que el usuario lo pida.
- **Siguiente:** la 7.5b2b (O10 + O15), según el diseño:
  - el selector "De Pendiente" dinámico (O10), con `PendientePicker` en `HojaConTeclado`, F5 y la lista reutilizando `backlogList.ts`;
  - los títulos completos dentro de una categoría (O15 / F10);
  - en su respaldo "antes", la comprobación del `.db` suelto de las 08:07:20 (hallazgo de arriba).

## 14. Fase 7.5b2b — selector «De Pendiente» dinámico (O10) y títulos completos (O15) [CERRADA 2026-11-28]
Con ella queda cerrada la **7.5b2 completa** (O8–O12 y O15).
- **Commits:** `d1f0cb8` (implementación, APK 1.4.6 / vc 20) y el commit de este cierre.
- **Plan aprobado el 2026-11-28** con sus ajustes:
  - F5 sin candidatos → «Todos»;
  - las series de F5 sin el filtro de la pestaña;
  - los botones de la fila compacta con su valor activo;
  - P1–P8 decididas.

  Las decisiones F11–F14 están en `claude/DISENO-ENTRETENIMIENTO.md` (Decisiones de la 7.5b2).
- **Sin esquema, SQL ni sync, y sin lecturas nuevas.** En `src/data/` solo cambió un comentario de `backlog.ts`.
- **App:** 1.4.6 / vc 20, en producción y en Registro Dev.
- **Qué cambia:**
  - **`PendientePicker` sobre `HojaConTeclado`:**
    - búsqueda;
    - fila de tipo con íconos;
    - paneles Año / Etiquetas / Orden en la misma hoja, y Atrás cierra el panel antes que la hoja;
    - títulos completos.
  - **F5**, con `linkedKinds` y `preselectKind` en `link.ts`.
  - **El selector en `backlogList.ts`:** `pickerList` y sus ayudas.
  - **La unión de etiquetas** con `liveTagsOfSections` en `tags.ts`.
  - **Se retiró `sortCandidates`** (cambio de orden declarado).
  - **O15** en los detalles, en las grillas (en la de lectura, los botones quedan arriba) y en los Registros.
- **Pruebas en la PC (etapa A):**
  - `probar-fase7-5b2b` (nueva): **24 OK** (22 previstas en el plan, más 2 de los ajustes: F5 con la lista completa de series y los textos de la fila compacta);
  - `probar-fase7-5`: **61 OK** (sus 2 tablas de orden pasan a `sortItems`, con el mismo resultado esperado);
  - `probar-fase7-5b2a`: **33 OK** (S5 pasa a "versión al menos 1.4.5 / 19");
  - `probar-tema`: **58 OK** (`PendientePicker` entra en las listas del teclado);
  - `probar-fase3`: **104 OK** (versión 1.4.6 / 20);
  - las demás, con los conteos de la 7.5b2a, en serie y con `probar-fase4` sola: fase0 22, fase1 85, dryrun1 60, fase2 63, fase4 88, fase5 35, fase6 13, 6-2 47, 6-5 45, 6-6 29, 6-7 39, 7-1 25, 7-2 17, 7-3 12, 7-4a 35, 7-4b 24, 7-5b1 51 y date 24;
  - `npx expo-doctor` 18/18; `npx expo export --platform android` sin errores ni avisos; `escanear-historial` y `verificar-secretos` en 0.
- **APK:**
  - dev `registro-dev-1.4.6-vc20-d1f0cb8.apk`, huella `fac61745…1033b9c`;
  - release `registro-release-1.4.6-vc20-d1f0cb8.apk`, huella EAS `3132ded2…3e52`;
  - los dos sin `-mod-`, con `verificar-secretos --apk` en 0 (el release: solo Poguis y su clave, sync encendida);
  - **fuentes:** `assets/fonts/Lucide.ttf` (814.904 bytes) una sola vez y las 4 Plus Jakarta Sans;
  - **tamaño:** el release crece 6.716 bytes frente al 1.4.5 (66.828.249 → 66.834.965);
  - los avisos del build son los mismos que los del 1.4.5.
- **Registro Dev:**
  - `install -r` el 2026-11-28 a las 12:15:01, de vc 19 a 20, huella `fac61745…1033b9c`, mismo `firstInstallTime` (2026-11-02 13:00:52);
  - pruebas del celular A–G todas OK, en modo claro y oscuro:
    - el selector empieza limpio en cada apertura;
    - los paneles muestran su valor y Atrás cierra el panel antes que la hoja;
    - una sola chip «Drama» con Todos (unión por clave);
    - F5, incluido el caso «Todos» sin candidatos, en video y en lectura;
    - búsqueda y teclado;
    - O15, con el nombre de la categoría en 2 líneas;
    - P5 (los botones de la grilla de lectura arriba);
    - los íconos de lectura se distinguen;
    - sin regresiones.
  - Los datos de prueba (7.5b1, E7 de la 7.5b2a y los de la 7.5b2b) los borra el usuario desde la app al cerrar (§1).
- **Producción (2026-11-28), con el protocolo completo:**
  - respaldo "antes" `registro_respaldo_20261128-125704` (app 1.4.5, v8, outbox vacía, 25 archivos en `respaldos/`);
  - huella EAS del APK comprobada con `apksigner` antes de instalar;
  - `install -r` a las 13:01:47, de vc 19 a 20, con el `firstInstallTime` 2026-09-21 07:49:29 antes y después;
  - respaldo "después" `registro_respaldo_20261128-130215` (app 1.4.6, v8, outbox vacía, 0 violaciones de FK, 27 archivos);
  - `comparar-sync` antes vs después: idénticos en las 16 tablas, con el mismo saldo;
  - `verificar-fase5` en Poguis: 17/17 `ok` = "después" (31 / 12 / 19, `backlog_tags` 0/0/0, un `user_id`);
  - sin SQL: Supabase sigue con 7 migraciones, `user_version` 8 y 16 tablas.
- **Observación (íconos):** los glifos del selector están en un mapa aparte, `ICONOS_SELECTOR` en `Icono.js`, porque S6 de `probar-fase7-5b2a` compara `ICONOS` completo. En una subfase futura que toque los íconos, S6 comprobaría que el mapa contiene los glifos de la 7.5b2a y los dos mapas se unirían.
- **El `.db` suelto de la 7.5b2a: hipótesis (b) confirmada.** En el "antes" (`125704`), `meta.backupDirFiles` lista `registro_respaldo_20261128-080720.db` y no su `.json`: el respaldo de las 08:07:20 escribió el `.db` y no el JSON. La (a), dos respaldos a la vez, queda descartada para este caso.
  - **Se repitió en Registro Dev:** 3 respaldos fallidos seguidos (15:58:36, 15:58:41 y 15:58:50), más uno viejo (`20261120-183528`). El usuario confirmó que vio «No se pudo generar el respaldo»: había salido de la app mientras se generaba el respaldo.
  - **Causa probable (hipótesis fuerte, no demostrada):** al volver a la app, el paso a primer plano dispara una sync; su commit choca con la conexión de lectura del JSON y da «database is locked». La BD principal está en modo de diario clásico (junto a `app_registro_v3.db` no hay `-wal` ni `-shm`) y ni la app ni expo-sqlite fijan `busy_timeout`, así que la espera es 0. `createJsonBackup` lanza y el `.db`, ya escrito, queda sin su JSON: no se deshace (`backup.js:156-158`). En producción encaja la sync que empezó a las 08:07:19.8 (`last_attempt_at`), 1 s antes de la copia, que no terminó bien (`last_success_at` siguió en 08:05:03).
  - **Regla práctica hasta la 7.5c:** al respaldar, quedarse en la app hasta ver «Respaldo listo».
- **Hallazgo B4 (respaldos): durante horas, ninguna limpieza de `respaldos/` terminó.**
  - **Línea de tiempo en producción** (hora local; cada JSON lista la carpeta antes de su propia limpieza, que corre después):

    | Respaldo | App | Archivos | `backup_cleanup_last_at` | Resumen de esa limpieza |
    |---|---|---|---|---|
    | 07:54:37 ("antes" 7.5b2a) | 1.4.4 | 22 | 07:54:34 | 7 borrados, 21 conservados, 21 verificados |
    | 08:07:25 ("después" 7.5b2a) | 1.4.5 | 23 | 08:05:00 | 4 borrados (pares `063246` y `065007`), 21 verificados |
    | 12:57:04 ("antes" 7.5b2b) | 1.4.5 | 25 | 08:05:00 (sin cambio) | — |
    | 13:02:15 ("después" 7.5b2b) | 1.4.6 | 27 | 08:05:00 (sin cambio) | — |
    | 16:14:38 (control) | 1.4.6 | 21 | **16:14:32** | **10 borrados** (2.069.064 bytes), 20 conservados, 20 verificados |

  - **Qué se deduce:**
    - la última limpieza registrada antes del control es la de las 08:05:00, tras el respaldo de las 08:04:51;
    - después de los respaldos de las 08:07:25, las 12:57:04 (1.4.5) **y las 13:02:15 (1.4.6, primer respaldo del proceso nuevo tras instalar)** ninguna limpieza terminó. La de las 13:02:15 se deduce del control: si hubiera terminado, habría borrado 4 pares y la de las 16:14:32 solo 1. En cambio, la de las 16:14:32 borró los 5 pares atrasados (`065912`, `092512`, `093341`, `211418` y `212123`, la suma de sus tamaños da los 2.069.064 bytes exactos);
    - **la cola de escrituras siguió funcionando:** la sync escribió `last_success_at` a las 12:57:03 y a las 13:02:14 por la misma cola (`enqueue`) que el registro de la limpieza;
    - **la limpieza de las 16:14:32** la disparó el respaldo `161424` (su JSON se escribió a las 16:14:24 y ese par estaba protegido). Se puso al día: de 27 a 21 archivos.
  - **Los 21 del control cuadran con `planRetention`:** la pre-migración v8 + 10 sellos (`211157`, `211946`, `075431`, `075437`, `080451`, el `080720` suelto, `080725`, `125704`, `130215`, `161424`), que son 19 archivos, más el `.db` propio de `161438`. Sin sufijos `-N`, sin nombres desconocidos y sin archivos sin verificar.
  - **Respaldo de control de Registro Dev** (`registro_respaldo_20261128-155925`, en `.local-data/fase7-5b2b/dev/control/`; se guardó primero por error en `prod/control/`): limpieza a las 15:58:34, disparada por el par `155830` (2 borrados, 20 conservados, 20 verificados). Sus 24 archivos cuadran: la pre-migración + 9 pares + el `183528.db` suelto (20 tras la limpieza), más los 3 sueltos de las 15:58:36–50 (respaldos fallidos, sin limpieza) y el `.db` propio.
  - **Lo que dice el código:**
    - un sello con solo `.db` ocupa uno de los 10 puestos y se verifica abriéndolo (`backupRetention.ts:64-71`, `:94-101`);
    - si la verificación falla, el ejecutor no se detiene ni lanza: decide por la cabecera (`backupCleanup.js:72-74`, `:143-147`);
    - **ninguna espera tiene tiempo límite:** si una llamada nativa no termina, la limpieza queda pendiente para siempre, sin borrar nada (los borrados van después de verificar todo, `backupCleanup.js:156`) y sin registrar nada (`sync_meta` se escribe al final, `db.js:120-128`), y no muestra ningún error (`.catch(() => {})`, `HomeScreen.js:46`);
    - la limpieza se lanza después de las dos hojas de compartir y antes de «Respaldo listo» (`HomeScreen.js:46-47`); `isBackingUp` no la espera (`:41`, `:52`).
  - **Reproducción en la PC** (scratchpad, con los shims de `probar-fase6-7` y los nombres del listado de las 12:57:04): con el `.db` suelto completo, truncado o con basura, el ejecutor real pasa de 26 a 20 archivos en menos de 60 ms. **La lógica soporta los `.db` sueltos.**
  - **Causa sin determinar:** no se pudo distinguir entre «colgada en una espera nativa» y «no llegó a llamarse». Lo que falta en el código es un tiempo límite y un rastro cuando la limpieza no termina.
  - **Sin riesgo para los datos:** solo se acumulan respaldos de unos 440 KB por par.
  - **→ 7.5c** (B3 + B4), con la propuesta del informe como punto de partida:
    1. registrar el inicio de la limpieza (`backup_cleanup_started_at`) y un tiempo límite por archivo inspeccionado;
    2. los sellos incompletos (un solo archivo, no protegidos, más viejos que el último par completo) se borran sin abrirlos y no ocupan puesto. **Cambia una regla [OK] de la 6.7: necesita la decisión del usuario;**
    3. en `createBackup`, si falla el JSON, borrar solo el `.db` recién creado; `PRAGMA busy_timeout` en la conexión del respaldo. **`busy_timeout` sí; cambiar la BD a WAL no;**
    4. el tiempo límite con `Promise.race` no cancela la llamada nativa: hay que comprobar que una conexión colgada no bloquee la BD principal ni el siguiente respaldo;
    5. pruebas: `planRetention` con sueltos, un ejecutor con una apertura que nunca termina, `createBackup` con el JSON fallando y el choque de dos conexiones de `node:sqlite` en modo clásico con y sin `busy_timeout`.
- **B3 sigue valiendo** y va con B4 en la 7.5c: la guarda de `HomeScreen.js:40` lee el estado de la última renderización (dos toques en el mismo cuadro pasan los dos), así que hace falta un `useRef` además del botón desactivado. Ahora, además, la limpieza puede solaparse con un respaldo nuevo.
- **Siguiente:** la **7.5c** (B3 + B4: robustez del respaldo y de la limpieza; sin esquema ni SQL, un APK), que todavía no se planifica. Después, la 7.6 según el orden de trabajo del diseño.

## 15. Fase 7.5c — respaldos robustos (B3 + B4) [CERRADA 2026-11-28]
- **Commits:** `db57e9f` (implementación, APK 1.4.7 / vc 21) y el commit de este cierre.
- **Plan aprobado el 2026-11-28** con los ajustes 1–3 (`busy_timeout` en la conexión principal, techo de ~20 s de la espera de la limpieza, orden de los bloqueos) y P1–P5. Decisiones G1–G6 en `claude/DISENO-ENTRETENIMIENTO.md` (Decisiones de la 7.5c); reglas en DECISIONES.md (6.7, cambio G3; Interfaz, Respaldos robustos).
- **Sin esquema, SQL ni migraciones.** `user_version` 8, 7 migraciones de Supabase. No se tocan `src/sync/`, `src/data/` ni el formato 2 del respaldo.
- **App:** 1.4.7 / vc 21, en producción y en Registro Dev.
- **Qué cambia:**
  - `backup.js`: orden copia → JSON → limpieza esperada (techo 20 s) → compartir; la cola de escrituras retenida durante la copia y el JSON (tope 30 s); `busy_timeout` en sus conexiones; borrado de los archivos de un intento fallido (G2, P4); textos del botón.
  - `backupRetention.ts`: sellos incompletos (G3) y `safeBackupPath` (movido desde `backupCleanup.js`, que lo reexporta).
  - `backupCleanup.js`: tiempo límite de 10 s por archivo y `timedOut` en el resumen.
  - `db.js`: `busy_timeout` en la conexión principal (ajuste 1), la marca pendiente y `started_at`, el bloqueo de respaldos y la unión de limpiezas, `isBackupCleanupPending`.
  - Nuevos: `src/services/bloqueoRespaldos.js` y `src/services/puestaAlDiaRespaldos.js`.
  - `HomeScreen` y `DatabaseErrorScreen`: guarda `useRef` y fases del botón (G6); `App.js`: la puesta al día con su listener de `AppState`.
- **Ajuste 1, análisis:** en modo de diario clásico (la BD no tiene `-wal`), confirmar una transacción necesita el bloqueo EXCLUSIVO, que no se concede mientras otra conexión tiene un bloqueo de lectura. Si el tope de 30 s suelta la cola con la conexión del respaldo todavía leyendo (VACUUM o los `SELECT` del JSON), la confirmación de la principal recibiría SQLITE_BUSY de inmediato. Confirmado con dos conexiones `node:sqlite` reales (una en otro hilo sosteniendo el bloqueo): sin `busy_timeout` falla, con él espera y confirma. Por eso la conexión principal fija `PRAGMA busy_timeout = 5000` en `db.js` `_open`.
- **Pruebas en la PC (etapa A):**
  - `probar-fase7-5c` (nueva): **37 OK** (unos 31 previstos; los 6 de más: el tope de 30 s, la evidencia estática de `Dispatchers.IO`, el cableado de `App.js`, `started_at` aparte y G1/G2 desdoblados);
  - `probar-fase6-7`: **39 OK** sin cambios de resultado (solo el nombre de un caso);
  - `probar-fase7-5b2b`: la versión pasa a "al menos 1.4.6 / 20"; `probar-fase3`: **104 OK** (versión 1.4.7 / 21);
  - las demás, con los conteos de la 7.5b2b, en serie y con `probar-fase4` sola: fase0 22, fase1 85, dryrun1 60, fase2 63, fase4 88, fase5 35, fase6 13, 6-2 47, 6-5 45, 6-6 29, 7-1 25, 7-2 17, 7-3 12, 7-4a 35, 7-4b 24, 7-5 61, 7-5b1 51, 7-5b2a 33, 7-5b2b 24, tema 58 y date 24;
  - `npx expo-doctor` 18/18; `npx expo export --platform android` sin errores ni avisos (795 módulos, 3,34 MB); `escanear-historial` y `verificar-secretos` en 0;
  - ganchos de prueba nuevos (inactivos por defecto) en `scripts/lib`: `__sqliteHook` / `__sqliteOpenHook` (shim de expo-sqlite), `__fsStubWriteFails` (stub de expo-file-system) y `__shareHook` (stub de expo-sharing).
- **APK:**
  - dev `registro-dev-1.4.7-vc21-db57e9f.apk`, huella `fac61745…1033b9c`;
  - release `registro-release-1.4.7-vc21-db57e9f.apk`, huella EAS `3132ded2…3e52`;
  - los dos sin `-mod-` y con `verificar-secretos --apk` en 0 (el release: solo Poguis y su clave, sync encendida);
  - **fuentes:** `assets/fonts/Lucide.ttf` (814.904 bytes) una sola vez y las 4 Plus Jakarta Sans;
  - **tamaño:** unos 7,4 KB más que el 1.4.6 (release 66.834.965 → 66.842.329; dev 66.835.005 → 66.842.365);
  - los avisos del build son los mismos que los del 1.4.6.
- **Registro Dev:**
  - `install -r` el 2026-11-28 a las 17:57:19, de vc 20 a 21, huella `fac61745…`, mismo `firstInstallTime` (2026-11-02 13:00:52);
  - pruebas del celular OK: «Generando respaldo… no salgas de la app» → «Compartiendo respaldo…» → «Respaldo listo», salir de la app durante el compartir, salir justo después de tocar, doble toque, modo oscuro y sin regresiones;
  - R1 (`175803`, primer respaldo de la 1.4.7): 26 archivos con los sueltos y `backup_cleanup_last_at` en 20:58:34Z. Es lo esperado (el listado es anterior a su limpieza) y confirma que la limpieza del respaldo de Dev de las 15:59:25 (con la 1.4.6) no había terminado;
  - **no se inspeccionó un respaldo de Dev posterior a R1**: la prueba con datos de G1/G3 se hizo en producción. **Tarea:** en el próximo respaldo de Dev, comprobar en `meta.backupDirFiles` que desaparecieron los sueltos `183528`, `155836`, `155841` y `155850`. **[CERRADA 2026-11-29]** En el respaldo «antes» de la 7.6a (`registro_respaldo_20261129-102854`, app 1.4.7) ya no está ninguno de los cuatro. Su listado tiene 22 archivos: la `pre-migracion-v8`, 10 pares completos y el `.db` propio, sin sellos incompletos ni nombres desconocidos. Cuadra con `planRetention`, que quita solo el par más viejo (`20261124-195509`), y ese par ya no aparece en el listado del «después» (§16).
- **Producción (2026-11-28), con el protocolo completo:**
  - respaldo "antes" `registro_respaldo_20261128-180909` (app 1.4.6, v8, outbox vacía, `_id_map` 11, 23 archivos: la limpieza del control `161438` de la 1.4.6 tampoco terminó, porque el usuario salió de la app);
  - huella EAS del APK comprobada antes de instalar; `install -r` a las 18:12:00, de vc 20 a 21, con el `firstInstallTime` 2026-09-21 07:49:29 antes y después;
  - respaldo "después" `registro_respaldo_20261128-181319` (app 1.4.7, v8, outbox vacía, 25 archivos en su listado, anterior a su limpieza);
  - `comparar-sync` antes vs después: idénticos en las 16 tablas, con el mismo saldo;
  - `verificar-fase5` en Poguis: 17/17 `ok` = "después" (31 / 12 / 19, `backlog_tags` 0/0/0, un `user_id`);
  - sin SQL: 7 migraciones, `user_version` 8, 16 tablas.
- **Respaldo de control `registro_respaldo_20261128-181553` (solo `.json`): B4 resuelto en producción.**
  - `backup_cleanup_started_at` 23:13:19.410Z y `last_at` 23:13:20.014Z: la limpieza del "después" (`181319`) duró unos 0,6 s y terminó durante el respaldo, antes de compartir; `backup_cleanup_pending` nulo.
  - **Qué borró** (cuadra con `planRetention`, archivo por archivo): el `080720.db` suelto, **sin abrirlo** (G3, más viejo que el último par completo `181319`), y los 2 pares más viejos por antigüedad (`20261125-211157` y `20261125-211946`). Resumen: 5 borrados, 1.263.853 bytes (401.408 + 376.832 + 40.904 + 401.408 + 43.301), 21 conservados y 21 verificados (el suelto no se abre ni cuenta), `timedOut` 0.
  - **Listado del control:** 22 archivos = la pre-migración v8 + 10 pares (`075431`, `075437`, `080451`, `080725`, `125704`, `130215`, `161424`, `161438`, `180909`, `181319`) + el `.db` del propio control.
- **Hallazgo (herramientas):** escribir un archivo puede cambiar sus finales de línea sin cambiar el contenido (le pasó a `src/screens/backupResult.js`, que el usuario restauró tras comprobar que `git diff --ignore-cr-at-eol` salía vacío). Antes de cada commit se revisa con `git diff --ignore-cr-at-eol`: en el commit de la 7.5c, `git diff --stat` y `git diff --ignore-cr-at-eol --stat` coincidieron en los 18 archivos modificados.
- **Siguiente:** la **7.6** (punto de inicio T0/C0, "Continuar" y "Volver a ver" desde En espera y Terminado (O3), deslizar para marcar con "Deshacer" (I6)), según el orden de trabajo del diseño. La subfase de pulido (O7, B1 y B2) sigue sin lugar fijo.

## 16. Fase 7.6a — punto de inicio (T0 / C0) [CERRADA 2026-11-29]
- **Commits:** `dcca95f` (implementación, APK 1.4.8 / vc 22) y el commit de este cierre.
- **Plan aprobado el 2026-11-28** con 4 ajustes:
  1. P3 con `informar()` en vez del aviso (la grilla es un Modal nativo, que taparía el aviso);
  2. la marca nueva (`has_episode_zero`) en todas las lecturas de temporadas (`getSeasonsBySeries`, las temporadas de `getFullWatchlist` y `getSeriesByCategory`), más una prueba de la cola real del Registro con T0 y C0 armada con el `loadData` real, en video y en lectura;
  3. las etiquetas del Registro no cambian y se anotan como **O16** (pulido o rediseño);
  4. toda temporada, también la T0, necesita al menos el capítulo 1 (no hay temporadas con solo el C0), y la nota para la 7.6b: `startLocked = watched_count > 0` bloquearía el inicio después de «Volver a ver».
- **P1–P10 y C-a…C-f** aceptadas. Decisiones H0–H15 y respuestas P1–P10 en `claude/DISENO-ENTRETENIMIENTO.md` (Decisiones de la 7.6); modelo, migraciones y mapeo en DECISIONES.md y `docs/MAPEO-SYNC.md`. C-a: no había CHECK numéricos que ampliar; C-b: video dice «E» en el Registro (→ O16); C-c: C11 (ver desvíos); C-d: el inicio se valida siempre, no solo con Mirando; C-e: cambia el significado de `initial_*`; C-f: el panel va dentro del formulario (`HojaConTeclado`), la grilla sigue en su Modal.
- **Esquema:** migración 8 de Supabase (`20261128000100_capitulo_cero.sql`: `seasons.has_episode_zero integer not null default 0`, CHECK `in (0, 1)`, grants de `seasons` reafirmados sin cambiar privilegios) y migración local 9 (`migration9.ts`, aditiva, tras `pre-migracion-v9`). `user_version` 9, 8 migraciones de Supabase, 16 tablas sincronizadas.
- **App:** 1.4.8 / vc 22, en producción y en Registro Dev.
- **Qué cambia:**
  - **Modelo T0/C0:** T0 = una fila de `seasons` con `season_number` 0; C0 = `has_episode_zero`; `episode_count` sigue contando 1..N (con C0, N + 1). Tipo de mapeo nuevo `'flag'` (NULL o ausente → 0; otro valor → error de mapeo).
  - **Motor:** `queue.ts` (`firstEpisodeOf`, `pointerOf`, `firstValidFrom` y compañía) con T0 y C0; sin ellos, idéntico al antiguo `|| 1` (P9). Nuevo `src/entertainment/start.ts` (inicio por defecto, validez, `startOf`, `isBeforeStart`, `startLocked`, `chapterNumbers`, `chapterCellState`, `progressFromStart`). `getAbsoluteEpisodeCount` cuenta T0 y C0.
  - **Formulario:** opción «Temporada 0 (especiales)» / «Parte 0 (especiales)», chip «Capítulo 0» / «Tomo 0» por temporada y el panel «Empieza en» (`src/components/PuntoInicio.js`, dentro del formulario, sin teclado; Atrás lo cierra primero), que reemplaza «Progreso Actual». Validaciones `inicioInexistente`, `inicioBloqueado` y `punteroInexistente`.
  - **Grilla:** lo anterior al inicio se ve atenuado; tocarlo no escribe nada y muestra `informar('Antes del inicio', …)`; desmarcar nunca pasa del inicio.
  - **Tarjeta:** el % se calcula desde el inicio (P4: en En espera cuenta el capítulo del puntero); en lectura reemplaza el «Total Tomos», que siempre mostraba 0 (P5).
  - **Reiniciar** vuelve a `initial_*`, no a T1 C1 (H10), con el texto «¿Volver al inicio (T{s} · C{e})?».
  - **H4 / P8:** el inicio solo se edita sin vistos; editar sin vistos escribe `current_* = initial_* = inicio` y con vistos no toca ni `current_*` ni `initial_*` (antes el formulario pisaba el puntero).
- **Desvíos de la implementación:**
  - **C11** (`probar-fase7-2`): el plan predijo «mismos valores, solo cambia la frase», y estaba mal. Reiniciar vuelve a T2E1 y T2E2 es el último capítulo, así que marcar lleva a la hoja «¡Completada!» y el caso da 3 vistos, no 4. El caso registra ahora los pasos y la hoja.
  - **`inicioElegido`:** el estado previsto «el usuario eligió el inicio» rompía los arneses que extraen `handleEdit` / `handleSave` (un setter más). Se reemplazó por la regla pura `startAfterStructureChange` (`seriesDetail.ts`), y `handleSave` sigue validando `inicioInexistente` como defensa.
- **Pruebas en la PC (etapa A):**
  - `probar-fase7-6a` (nueva): **44 OK**.
  - Todas las suites, en serie y con `probar-fase4` sola:

    | Suite | OK | Suite | OK |
    |---|---|---|---|
    | fase0 | 22 | 7-1 | 25 |
    | fase1 | 85 | 7-2 | 17 |
    | dryrun1 | 60 | 7-3 | 12 |
    | fase2 | 63 | 7-4a | 35 |
    | fase3 | 104 | 7-4b | 24 |
    | fase4 | 88 | 7-5 | 61 |
    | fase5 | 35 | 7-5b1 | 51 |
    | fase6 | 13 | 7-5b2a | 33 |
    | 6-2 | 47 | 7-5b2b | 24 |
    | 6-5 | 45 | 7-5c | 37 |
    | 6-6 | 29 | 7-6a | 44 |
    | 6-7 | 39 | tema | 58 |
    | | | date | 24 |

  - **Ajustes declarados:** `probar-fase2` (8 archivos de migración); `probar-fase3` (versión 1.4.8 / 22 y la columna `has_episode_zero` en la comparación); `probar-fase7-2` (C10 con valores nuevos: los 3 se rechazan con `inicioInexistente`; C11 con los pasos y la hoja); `probar-fase7-3` (C10 pasa a `CAMBIAN`); `probar-fase7-4a` (el texto de Reiniciar); `probar-fase7-5b1` (la copia v9, `LATEST_VERSION` 9 y «7.ª»). También `probar-fase7-5c` (la versión pasa a "al menos") y `probar-tema` (migraciones 1–9 y 8 archivos de Supabase), sin cambio de conteos.
  - **Herramientas:** `npx expo-doctor` 18/18; `npx expo export --platform android` sin errores ni avisos (798 módulos, 3,37 MB); `escanear-historial` y `verificar-secretos` en 0; `git diff --stat` = `git diff --ignore-cr-at-eol --stat` antes del commit.
- **APK:**
  - dev `registro-dev-1.4.8-vc22-dcca95f.apk`, huella `fac61745…1033b9c`, 66.857.681 bytes;
  - release `registro-release-1.4.8-vc22-dcca95f.apk`, huella EAS `3132ded2…3e52`, 66.857.645 bytes;
  - los dos sin `-mod-`, **+15.316 bytes** frente al 1.4.7, con `verificar-secretos --apk` en 0 (el release: solo Poguis y su clave, sync encendida);
  - `assets/fonts/Lucide.ttf` una sola vez y las 4 Plus Jakarta Sans;
  - los avisos del build son los mismos que los del 1.4.7 (43 líneas `w:` y 7 «warning»).
- **Registro Dev (2026-11-29):**
  - SQL antes del APK: la migración 8, `verificar-fase7-6a` 10/10, `verificar-fase2` 22/22 y `auditar-fase6` con todos los estrictos ok (informativo #31: 25 MB);
  - `install -r` a las 10:31:08, de vc 21 a 22, huella `fac61745…`, mismo `firstInstallTime` (2026-11-02 13:00:52);
  - respaldo «antes» `registro_respaldo_20261129-102854` (app 1.4.7, v8) y «después» `registro_respaldo_20261129-103128` (app 1.4.8, v9): los dos válidos (formato 2, outbox vacía, 0 violaciones de FK); el «después» con `has_episode_zero` (INTEGER NOT NULL DEFAULT 0) en 0 en las 53 filas, `pre-migracion-v9` en su listado y 1 resumen nuevo (versión 9) en `_migration_log`; `comparar-sync`: idénticos en las 16 tablas, con el mismo saldo. Con el «antes» se cerró la tarea de la §15;
  - respaldo de pruebas `registro_respaldo_20261129-104622` (app 1.4.8, v9, válido): 7 temporadas vivas, 1 con C0 y 1 T0, igual que la consulta en el servidor; ningún `has_episode_zero` fuera de 0/1;
  - pruebas A–I del celular (las del plan: video y lectura con T0 y C0, el panel «Empieza en» y Atrás, empezar a la mitad con lo anterior atenuado, marcar y desmarcar hasta el inicio, Reiniciar al inicio, editar con y sin vistos, la cola del Registro, nombres largos y teclado, y la sync): **todas OK**, en modo claro y oscuro.
- **Producción (2026-11-29), con el protocolo completo:**
  - respaldo «antes» `registro_respaldo_20261129-105835` (app 1.4.7, v8, válido, outbox vacía);
  - SQL en Poguis justo antes del `install -r`: la migración 8, `verificar-fase7-6a` 10/10, `verificar-fase2` 22/22 y `auditar-fase6` con todos los estrictos ok (informativo #31: 12 MB);
  - huella EAS del APK comprobada antes de instalar; `install -r` a las 11:03:11, de vc 21 a 22, con el `firstInstallTime` 2026-09-21 07:49:29 antes y después;
  - respaldo «después» `registro_respaldo_20261129-110338` (app 1.4.8, v9, válido, outbox vacía): `has_episode_zero` (INTEGER NOT NULL DEFAULT 0) en 0 en su única fila, `pre-migracion-v9_20261129-110324` en el listado, 1 resumen nuevo (versión 9) en `_migration_log` y `backup_cleanup_pending` en NULL;
  - `comparar-sync` antes vs después: idénticos en las 16 tablas, con el mismo saldo;
  - `verificar-fase5` en Poguis: 17/17 `ok`, igual tabla por tabla al «después» (31 / 12 / 19, `backlog_tags` 0/0/0, un `user_id`);
  - listado del «después»: 23 archivos (las pre-migraciones v8 y v9, 10 pares de `20261128-080451` a `20261129-105835` y el `.db` propio), que cuadra con `planRetention`: la próxima limpieza quitará el par `20261128-080451` y la `pre-migracion-v8`. La limpieza del «antes» quitó el par `20261128-075437`, como preveía `planRetention`.
- **Observaciones:**
  - `dumpsys package` muestra una segunda línea `firstInstallTime=1969-12-31 19:00:00`, igual antes y después del `install -r`; probablemente otro perfil de usuario de Android sin la app. No afecta.
  - Las observaciones del usuario sobre Lectura (números negativos en el ritmo = O13, y el límite repetido del formulario de categorías) siguen en la **7.7**.
- **Siguiente:** la **7.6b** (O3: «Reanudar» → «Continuar» / «Volver a ver», H5–H10), sin esquema.

## 17. Fase 7.6b — Reanudar → Continuar / Volver a ver (O3) [CERRADA 2026-11-29]
- **Commits:**
  - `a81e722`: implementación, APK 1.4.9 / vc 23, solo Registro Dev;
  - `bee5aea`: corrección O17, APK 1.4.10 / vc 24, solo Registro Dev;
  - `4331f6f`: corrección 2 (visual), APK 1.4.11 / vc 25, la que va a producción;
  - el commit de este cierre.
- **Plan aprobado el 2026-11-29** con 4 ajustes:
  1. guarda `useRef` contra el doble toque durante todo el flujo de «Reanudar»;
  2. la grilla y el % de una serie Terminado con capítulos agregados (los nuevos se ven pendientes y cuentan);
  3. los límites aceptados de P3 (desmarcar una serie cerrada no chequea el límite y puede salir primera en la cola);
  4. la ✕ del Registro justo después de «Volver a ver» no cambia nada.
- **P1–P10 y C-a…C-d** aceptadas. Decisiones nuevas H16–H19 (H16: `startLocked = vistos > 0 && status !== 'Nueva'`; H17: aviso «Sigue en T · C»; H18: pasa a la pestaña Viendo; H19: hoja de «Volver a ver»). Todo en `claude/DISENO-ENTRETENIMIENTO.md` (Decisiones de la 7.6) y DECISIONES.md.
- **Sin esquema:** `user_version` 9, 8 migraciones de Supabase, 16 tablas. Sin SQL en ninguna de las tres entregas.
- **Qué cambia:**
  - **Motor:** `src/entertainment/resume.ts` (`canResume`, `decideContinue`, `decideRewatch`, `resumePlacement`, `canUnmarkFromRegistry`), reexportado por `seriesDetail.ts`.
  - **Mutación `resumeSeries`:** una sola escritura de la serie en una transacción. Revalida que siga En espera o Terminado y pone `sort_order` = MAX + 1 sobre todas las series vivas de la categoría. El título vinculado se recalcula en la misma transacción (D2).
  - **Colocación al final de la vuelta en curso (H8):** `interleave_offset = r0(otras) − vistos`, sin cambio cuando no hay otras series en la cola (P1). Vale también para la grilla que reabre una serie cerrada (P2, después de las marcas, en el mismo `mutate`).
  - **H16:** el inicio se puede editar en Nueva aunque haya vistos de una vuelta anterior.
  - **`HojaVolverAVer`** (H19): una `HojaConTeclado` con `PuntoInicio abiertoInicial`.
  - **Botones:** «Reanudar» solo en las tarjetas de En espera y Terminado; «Reiniciar» solo en la grilla de las series en Viendo.
  - **Guarda P4 en la ✕ del Registro:** una fila de una vuelta anterior se conserva («Vuelta anterior»).
  - **Errores anteriores corregidos:**
    - la grilla y el % de una serie Terminado pintaban todo visto y 100 % aunque se le agregaran capítulos (`start.ts`, ajuste 2);
    - Atrás no cerraba la grilla: el Modal no tenía `onRequestClose`, y eso estaba también en producción (corregido en la corrección 2).
- **Corrección O17 (H20–H23): no se editan temporadas ya vistas.**
  - **Motor:** `src/entertainment/structureLocks.ts`.
  - **La regla**, con vistos y con la serie guardada:
    - las temporadas anteriores a la del puntero quedan bloqueadas;
    - la del puntero tiene mínimo = el capítulo del puntero y su C0 bloqueado;
    - las posteriores quedan libres;
    - la T0 no se agrega ni se quita;
    - sin vistos, o sin filas de temporada, todo queda libre.
  - **Validación:** `validateSeriesForm` aplica `temporadaVista` y `temporadaMinimo` antes de los códigos de la 7.6a, que quedan como defensa.
  - **Interfaz:** las marcas «Vista» / «Leída» y «mín. N»; «− Temporada» con aviso.
  - **Límite conocido de H21 + H16 (aceptado):** mover el inicio hacia atrás en Nueva libera, en la siguiente edición, las temporadas anteriores al inicio viejo.
  - **Huecos de la suite de la 7.6b cubiertos:** P2 (una entrada de outbox por fila al reabrir desde la grilla) y D2 con «Volver a ver».
- **Corrección 2 (visual): O18 y O19.**
  - **Causa de O18:** el primer Modal de la sesión nace con un alto estimado, el alto de la pantalla menos un `statusBarHeight` estático de RN que todavía vale 0 hasta que se construye la primera vista nativa de un Modal. La tarjeta, con `flex: 0.9` de ese alto, se pegaba arriba y se cortaba abajo, sin barra de desplazamiento.
  - **Solución de O18:** la tarjeta toma su alto de `alturaHoja` (ventana + insets) desde el primer dibujo, anclada arriba, con la lista en `flex: 1`. El Modal recibe `onRequestClose` (Atrás) y `statusBarTranslucent` / `navigationBarTranslucent`.
  - **O19:** la tarjeta y la cabecera de la grilla de lectura quedan iguales a las de video.
  - Sin cambios de lógica.
- **Pruebas en la PC (etapa A):**
  - `probar-fase7-6b` (nueva): **39 OK** en la implementación, **56** con la corrección O17 y **64** con la corrección 2.
  - Todas las suites, en serie y con `probar-fase4` sola (conteos finales):

    | Suite | OK | Suite | OK |
    |---|---|---|---|
    | fase0 | 22 | 7-1 | 25 |
    | fase1 | 88 | 7-2 | 17 |
    | dryrun1 | 60 | 7-3 | 12 |
    | fase2 | 63 | 7-4a | 35 |
    | fase3 | 104 | 7-4b | 24 |
    | fase4 | 88 | 7-5 | 61 |
    | fase5 | 35 | 7-5b1 | 51 |
    | fase6 | 13 | 7-5b2a | 33 |
    | 6-2 | 47 | 7-5b2b | 24 |
    | 6-5 | 45 | 7-5c | 37 |
    | 6-6 | 29 | 7-6a | 44 |
    | 6-7 | 39 | 7-6b | 64 |
    | tema | 58 | date | 24 |

  - **Cambios declarados:**
    - `probar-fase1`: 85 → 88, por `resumeSeries` (`op`, `opFails` y una comprobación de estado);
    - `probar-fase7-2`: C7 suma los pasos con «Continuar» y una frase;
    - `probar-fase7-3`: la cabecera nombra la 7.6b en C7;
    - `probar-fase7-4a`: `informar` en el arnés de `onUnmarkWatched`;
    - `probar-fase7-6a`: e3 pasa de `inicioBloqueado` a `temporadaVista` (O17), y la versión a «al menos»;
    - versiones: `probar-fase3` en cada entrega, y «al menos» en las secciones anteriores de `probar-fase7-6b`.
  - **Herramientas en cada entrega:** `npx expo-doctor` 18/18; `npx expo export --platform android` sin errores (801 módulos, 3,39 MB, salida al scratchpad); `escanear-historial` y `verificar-secretos` en 0; `git diff --stat` = `git diff --ignore-cr-at-eol --stat` antes de cada commit.
- **APK** (todos sin `-mod-`, con `assets/fonts/Lucide.ttf` una sola vez, las 4 Plus Jakarta Sans y los mismos avisos del build que el 1.4.8: 43 líneas `w:` y 7 «warning»):
  - dev 1.4.9 (`a81e722`) 66.869.449 bytes, 1.4.10 (`bee5aea`) 66.873.765 y 1.4.11 (`4331f6f`) 66.874.237, huella `fac61745…1033b9c`;
  - release `registro-release-1.4.11-vc25-4331f6f.apk`, huella EAS `3132ded2…3e52`, 66.874.201 bytes (**+16.556** frente al release 1.4.8). `verificar-secretos --apk` en 0: solo Poguis y su clave, sync encendida. La 1.4.9 y la 1.4.10 nunca se compilaron para producción.
- **Registro Dev (2026-11-29):**
  - **1.4.9:** `install -r` a las 13:22:13.
    - Respaldos «antes» `registro_respaldo_20261129-131945` (1.4.8) y «después» `…-132235` (1.4.9): válidos, idénticos en las 16 tablas, mismo saldo.
    - Respaldo de pruebas `…-132659`: válido; estados válidos, títulos vinculados según D2, historial conservado (119 filas, ninguna borrada) y `backup_cleanup_pending` en NULL.
    - Pruebas 1–12 del celular OK.
  - **1.4.10 (O17):** `install -r` a las 14:53:13; pruebas A–H OK.
    - Solo hay respaldo de pruebas, `…-163808`, verificado: válido, 0 punteros fuera de la estructura, 0 filas de historial de la vuelta actual en capítulos inexistentes (51 revisadas) y la retención cuadra.
    - No hay «antes» ni «después»: el usuario los olvidó, y no había migración.
  - **1.4.11 (corrección 2):** revisión visual de 8 pasos OK, sin respaldos por ser solo visual:
    - la primera y la segunda apertura de la grilla;
    - Atrás;
    - la grilla de lectura;
    - la tarjeta de lectura;
    - modo claro y oscuro;
    - una serie con pocos capítulos;
    - la hoja «Marcar vistos» encima de la grilla.
- **Producción (2026-11-29), con el protocolo completo y sin SQL:**
  - respaldo «antes» `registro_respaldo_20261129-173022` (app 1.4.8, v9, válido, outbox vacía);
  - huella EAS comprobada; `install -r` a las 17:33:09, de vc 22 a 25, con el `firstInstallTime` 2026-09-21 07:49:29 antes y después;
  - respaldo «después» `registro_respaldo_20261129-173355` (app 1.4.11, v9, válido, outbox vacía, `backup_cleanup_pending` en NULL), sin copia pre-migración nueva;
  - `comparar-sync` antes vs después: idénticos en las 16 tablas, con el mismo saldo;
  - `verificar-fase5` en Poguis: 17/17 `ok`, igual tabla por tabla al «después» (31 / 12 / 19, `backlog_tags` 0/0/0, un `user_id`);
  - listado del «después»: 22 archivos (la `pre-migracion-v9`, 10 pares de `20261128-130215` a `20261129-173326` y el `.db` propio), que cuadra con `planRetention`: la próxima limpieza quitará el par `20261128-130215`. La `pre-migracion-v8` ya no está.
  - Entre el «antes» y el «después» hay un respaldo extra, `20261129-173326`. No se copió a `.local-data/` y no tiene efecto.
- **Hallazgo de herramientas:** en la verificación de los respaldos de Dev de la 7.6b, `validar-respaldo` escribió por error dos `.sqlite` derivados en `.local-data/` (faltó `--out`). Se movieron al scratchpad y la carpeta quedó como antes. Regla nueva en la §2.
- **Observaciones:**
  - O16 (etiquetas del Registro) sigue para el pulido o el rediseño;
  - O13 y el límite repetido del formulario de lectura siguen en la 7.7;
  - O3, O17, O18 y O19, cerradas.
- **Siguiente:** la **7.6c** (I6: deslizar para marcar con «Deshacer», H11–H15), sin esquema.

## 18. Fase 7.6c — deslizar para marcar con Deshacer (I6) [CERRADA 2026-11-29]
Con ella se cierra la **7.6 completa**: la 7.6a, la 7.6b con sus dos correcciones y la 7.6c.

- **Commits:** `2b1703d` (implementación, APK 1.4.12 / vc 26) y el commit de este cierre.
- **Plan aprobado el 2026-11-29** con 2 ajustes:
  1. guarda contra el doble toque en «Deshacer»: el aviso se cierra en el acto y `deshacerMarca` ignora una segunda llamada mientras la primera está en curso;
  2. guarda contra las marcas concurrentes, en el envoltorio nuevo `marcarConGuarda`, que usan el ✓ y la fila: mientras una marca está en curso, toda marca nueva se ignora y la fila deslizada vuelve a su lugar.
- **P1–P8 y C-a…C-d** aceptadas. Decisiones nuevas H24–H28 (texto del aviso, validez del «Deshacer», la ✕ de Vistos sin «Deshacer», sin vibración, umbral), todo en `claude/DISENO-ENTRETENIMIENTO.md` (Decisiones de la 7.6) y DECISIONES.md. Dos notas de la implementación:
  - **P4:** `onMarkWatched` devuelve la ficha de deshacer (o null), y el aviso lo muestra `marcarConGuarda`; así los arneses de 7-2 y 7-4a no cambian.
  - **P6:** el fondo usa `tones.verde`, porque el par `ok` del tema es un neutro.
- **Sin esquema:** `user_version` 9, 8 migraciones de Supabase, 16 tablas. Sin SQL.
- **Qué cambia:**
  - **`src/components/FilaDeslizable.js`:** `PanResponder` + `Animated` de RN, como excepción acotada a ese archivo (H15). No suelta el gesto, y la lista lleva `scrollEnabled={false}` mientras se desliza.
  - **`src/components/filaDeslizableReglas.js`** (puro): umbral del 35 % del ancho, o rápido (vx ≥ 0,8) con un mínimo de 48 dp; captura solo horizontal y hacia la derecha.
  - **Marcar:** el ✓ y el deslizar usan `markEpisodesWatched`, en una transacción y equivalente en datos a `4331f6f`.
  - **Deshacer:** `undoMarkWatched` es exacto y revalida con `src/entertainment/undo.ts`. Borra solo la fila creada y restaura el puntero, el estado y `last_watched_at`; si algo cambió, no escribe nada y sale «No se pudo deshacer».
  - **El aviso:** `avisar` devuelve su id y hay un `cerrarAviso` nuevo. El botón de acción mide 44 y cierra el aviso antes de correr. El aviso se cierra al salir del Registro.
  - **Error anterior corregido:** el ✓ hacía dos escrituras sin transacción (`addHistory` + `updateSeriesProgress`), y el caso común ni siquiera esperaba la escritura.
- **Pruebas en la PC (etapa A):**
  - `probar-fase7-6c` (nueva): **30 OK**.
  - Todas las suites, en serie y con `probar-fase4` sola:

    | Suite | OK | Suite | OK |
    |---|---|---|---|
    | fase0 | 22 | 7-1 | 25 |
    | fase1 | 91 | 7-2 | 17 |
    | dryrun1 | 60 | 7-3 | 11 |
    | fase2 | 63 | 7-4a | 35 |
    | fase3 | 104 | 7-4b | 24 |
    | fase4 | 88 | 7-5 | 61 |
    | fase5 | 35 | 7-5b1 | 51 |
    | fase6 | 13 | 7-5b2a | 33 |
    | 6-2 | 47 | 7-5b2b | 24 |
    | 6-5 | 45 | 7-5c | 37 |
    | 6-6 | 29 | 7-6a | 44 |
    | 6-7 | 39 | 7-6b | 64 |
    | tema | 58 | 7-6c | 30 |
    | | | date | 24 |

  - **Cambios declarados:**
    - `probar-fase1`: 88 → 91 (`undoMarkWatched`);
    - `probar-fase7-3`: 12 → 11; la familia `onMarkWatched` queda retirada y la reemplaza la equivalencia de datos de la 7-6c;
    - `probar-fase7-5b2a` S3: la excepción acotada de `PanResponder`;
    - `probar-fase7-6b`: la comprobación 7 de la sección 12 queda fijada a `4331f6f`;
    - versiones.
  - **Herramientas:** `npx expo-doctor` 18/18; `npx expo export --platform android` sin errores (804 módulos, 3,41 MB, salida al scratchpad); `escanear-historial` y `verificar-secretos` en 0; `git diff --stat` = `git diff --ignore-cr-at-eol --stat`.
- **APK** (los dos sin `-mod-`, con `assets/fonts/Lucide.ttf` una sola vez, las 4 Plus Jakarta Sans y los mismos avisos que el 1.4.11: 43 líneas `w:` y 7 «warning»):
  - dev `registro-dev-1.4.12-vc26-2b1703d.apk`, 66.883.553 bytes, huella `fac61745…1033b9c`;
  - release `registro-release-1.4.12-vc26-2b1703d.apk`, 66.883.517 bytes (**+9.316** frente al 1.4.11), huella EAS `3132ded2…3e52`. `verificar-secretos --apk` en 0: solo Poguis y su clave, sync encendida.
- **Registro Dev (2026-11-29):**
  - `install -r` de la 1.4.12 y las pruebas del celular. El usuario hizo parte de los pasos (unos de más, otros no) y aprobó la subfase.
  - El respaldo de pruebas `registro_respaldo_20261129-190356` (válido, `user_version` 9, outbox vacía, 0 violaciones de FK) lo confirma:
    - 0 marcas duplicadas por doble toque;
    - 2 «Deshacer» de video con la restauración exacta: filas borradas a ~1 s de crearse, ninguna fila vieja borrada;
    - punteros y estados válidos (6 series vivas: Mirando 5, Terminado 1);
    - `backup_cleanup_pending` en NULL y la retención cuadra.
  - **Comprobado solo en la PC** (la suite de 30 OK): «Deshacer» en lectura y «Deshacer» después de una sincronización. Si la revalidación fallara, no se escribe nada y sale «No se pudo deshacer».
- **Producción (2026-11-29), con el protocolo completo y sin SQL:**
  - respaldo «antes» `registro_respaldo_20261129-191613` (app 1.4.11, v9, válido, outbox vacía);
  - huella EAS comprobada; `install -r` a las 19:18:28, de vc 25 a 26, con el `firstInstallTime` 2026-09-21 07:49:29 antes y después;
  - respaldo «después» `registro_respaldo_20261129-191903` (app 1.4.12, v9, válido, outbox vacía, `backup_cleanup_pending` en NULL), sin copia pre-migración nueva;
  - `comparar-sync` antes vs después: idénticos en las 16 tablas, con el mismo saldo;
  - `verificar-fase5` en Poguis: 17/17 `ok`, igual tabla por tabla al «después» (31 / 12 / 19, `backlog_tags` 0/0/0, un `user_id`);
  - listado del «después»: 22 archivos (la `pre-migracion-v9`, 10 pares de `20261128-161438` a `20261129-191613` y el `.db` propio), que cuadra con `planRetention`: la próxima limpieza quitará el par `20261128-161438`.
- **Observaciones:** I6 cerrada. O16 (etiquetas del Registro) sigue para el pulido o el rediseño.
- **Siguiente:** la **7.7** (Lectura por capítulos, tomo opcional y K), con O13 y el límite repetido del formulario de categorías de lectura.

## 19. Fase 7.7a1 — lectura por capítulos, ritmo en dos modos (O13) y límite único [CERRADA 2026-12-01, solo Registro Dev]
Primera subfase cerrada con la regla del 2026-12-01 (§2): probada y cerrada solo en Registro Dev; producción, pendiente.

- **Commits:** `a3cc3bb` (implementación, APK dev 1.4.13 / vc 27) y el commit de este cierre.
- **Plan aprobado el 2026-11-30** con 8 ajustes:
  1. D1 en los documentos: «Lectura (7.7a) se divide en dos: 7.7a1 y 7.7a2; Películas sigue siendo la 7.7b»;
  2. P6 cambiada: en lectura, «El límite de obras a la vez es obligatorio (mínimo 1).»; video sin cambios;
  3. P10 (C-f) corregida ya en esta subfase, con tablas escritas a mano;
  4. el campo N: solo dígitos, máximo 3, teclado numérico, nunca el «-», cambiar de modo conserva N; tablas con "", "-", "0", "-0", "007", "abc", "1000";
  5. estructura vieja: las etiquetas «Sección s · Capítulo e» salen de la misma función también en el Registro; la estática «ningún Parte / Tomo visible» nombra los 4 archivos, con control negativo;
  6. `probar-fase7-6b`: las estáticas que pasan a comparar commits, una por una con su par; el conteo sigue en 64;
  7. límite conocido: en una obra con estructura vieja, «Continuar» sin capítulos nuevos lleva a «Editar obra», que no deja cambiar su estructura;
  8. cualquier suite fuera de la lista se declara con su justificación.

  P1–P5 y P7–P9 aceptadas tal como estaban. Decisiones D1–D10 y P1–P10 en `claude/DISENO-ENTRETENIMIENTO.md` (Decisiones de la 7.7); D7–D10 son para la 7.7a2.
- **Sin esquema ni SQL:** `user_version` 9, 8 migraciones de Supabase, 16 tablas; `git diff --stat 2b1703d -- src/data src/sync src/services/db.js supabase src/data/db` vacío.
- **Qué cambia:**
  - **D2:** una obra de lectura es UNA lista de capítulos: una fila de `seasons` (número 1, Capítulo 0 opcional). Se retiran «Parte 0», «+ Parte» y «− Parte» (P1: se borraron `handleAddSeason` / `handleRemoveSeason` de lectura). Defensa: una obra con estructura vieja se ve como «Sección N», de solo lectura, y se guarda sin perder filas.
  - **D3:** «Capítulo N» en todo lectura desde una sola función (`episodeLabel(ref, true)`, `readingChapterPhrase`, `readingShortRange`). `PuntoInicio` (props `conTemporadas` y `textoBloqueado`) y `HojaVolverAVer` no cambian en video.
  - **D4:** el ritmo de la categoría en dos modos con funciones puras en `category.ts`; «1 cada 1» se guarda como +1.
  - **D5:** más de 2000 capítulos de un toque no se marcan ni desmarcan (video y lectura), con aviso. Exactamente 2000 sí; hacia atrás se ajustó en la implementación (el rango llega hasta el siguiente, que no se desmarca).
  - **D6:** un solo campo de límite.
  - **P10 / C-f** (`backlogUtils.js`): en lectura con frecuencia positiva, cada día activo resta lo de su período, en fracciones exactas. La caminata del atraso conserva el corte en la fecha de inicio. Video y «1 cada N» idénticos a `2b1703d` (900 casos).
  - Fuera del plan, declarado: el rango corto «1·2 → 2·1» (antes salía «2 → 2·1» en una obra vieja).
- **Pruebas en la PC (etapa A):**
  - `probar-fase7-7a1` (nueva): **32 OK**.
  - Todas las suites, en serie y con `probar-fase4` sola, con los mismos conteos que antes:

    | Suite | OK | Suite | OK |
    |---|---|---|---|
    | fase0 | 22 | 7-2 | 17 |
    | fase1 | 91 | 7-3 | 11 |
    | dryrun1 | 60 | 7-4a | 35 |
    | fase2 | 63 | 7-4b | 24 |
    | fase3 | 104 | 7-5 | 61 |
    | fase4 | 88 | 7-5b1 | 51 |
    | fase5 | 35 | 7-5b2a | 33 |
    | fase6 | 13 | 7-5b2b | 24 |
    | 6-2 | 47 | 7-5c | 37 |
    | 6-5 | 45 | 7-6a | 44 |
    | 6-6 | 29 | 7-6b | 64 |
    | 6-7 | 39 | 7-6c | 30 |
    | 7-1 | 25 | **7-7a1** | **32** |
    | tema | 58 | date | 24 |

  - **Cambios declarados:** 7-2 (C8: «Tomos» → «Capítulos»); 7-3 (C8 en la lista de cambios aprobados y la familia de «+ / − Parte» solo para video); 7-4a (textos de lectura y P6); 7-6a (textos de lectura); 7-6b (textos de lectura y tres estáticas que pasan a comparar commits: sección 11 «campos bloqueados», lectura en `bee5aea`; sección 11 «− Temporada / − Parte», lectura `bee5aea` frente a `a81e722`; sección 12 comprobación 7, funciones de `4331f6f` frente a `bee5aea`); 7-6c (textos de lectura y versión «al menos»); fase3 (versión). 7-4b no cambió.
  - **Herramientas:** `npx expo-doctor` 18/18; `npx expo export --platform android` sin errores (804 módulos, salida al scratchpad); `escanear-historial` y `verificar-secretos` en 0; `git diff --stat` = `git diff --ignore-cr-at-eol --stat`.
- **APK dev** `registro-dev-1.4.13-vc27-a3cc3bb.apk`: sin `-mod-`, huella `fac61745…1033b9c`, 66.888.225 bytes (+4.672 frente al 1.4.12 dev), `assets/fonts/Lucide.ttf` una sola vez con las 4 Plus Jakarta Sans, los mismos avisos que el 1.4.12 (43 líneas `w:` y 7 «warning», comparadas con `diff`), `verificar-secretos --apk` en 0.
- **Registro Dev:**
  - `install -r` el 2026-11-30 a las 22:02:18, de vc 26 a 27, con el `firstInstallTime` 2026-11-02 13:00:52 antes y después.
  - Pruebas A–J del celular, el 2026-12-01: todas OK, en modo claro y oscuro. El usuario corrió un día las fechas de las categorías, así que los valores esperados del plan de prueba se cumplieron.
- **Verificación del respaldo de pruebas** `registro_respaldo_20261201-203654` (`.local-data/fase7-7a1/dev/pruebas/`; copias y `--out` en el scratchpad):
  - válido: formato 2, app 1.4.13, `user_version` 9, outbox vacía, 0 violaciones de FK, `integrity_check` ok, `backup_cleanup_pending` en NULL;
  - retención: 22 archivos listados (la `pre-migracion-v9`, 10 pares y el `.db` propio), que cuadra con `planRetention`: la limpieza quita el par `20261128-180015`;
  - 2 categorías de lectura vivas:
    - la de nombre largo (84 caracteres): frequency 3, series_count 2, 7/7 días, un período vivo abierto con frequency 3;
    - «Libros 7.7a1»: frequency 1 (guardada +1), series_count 1, 7/7 días, dos períodos vivos (−2 hasta el 2026-12-01, el día de la edición; 1 desde el 2026-12-02, abierto); ninguno con fin < inicio. Las fechas de inicio (2026-11-28 / 2026-11-29) reflejan el corrimiento de un día;
  - 3 obras vivas, cada una con UNA fila viva de `seasons` (número 1):
    - manga: 15 capítulos con C0, inicio 1·0, puntero en el 3, Mirando;
    - Saga: 7, sin C0, puntero en el 6, Mirando;
    - libro: 10, Nueva, puntero = inicio = 1;
  - `reading_history` vivo: 15 filas, todas de la sección 1 (manga 0–2; Saga 1–5; libro 4–10, de la vuelta anterior). Hay 5 filas borradas (Deshacer, ✕ y desmarcar, todas del manga) y 0 duplicadas vivas;
  - 3 títulos vinculados: Mirando, subtype manga / comic / book, título = nombre (D4);
  - 0 filas de `seasons` de lectura con número ≠ 1 o con C0 fuera de 0/1.
- **Producción: pendiente** (regla del 2026-12-01; en la lista viva de §2, sin SQL).
- **Hallazgo de herramientas (como el de la 7.5b2a):** en la etapa A se editaron 10 archivos con `python` y heredoc y con `sed -i` (app.json), contra la regla «nunca escribir archivos con comandos de shell»:
  - `scripts/probar-fase3.mjs`, `probar-fase7-2.mjs`, `probar-fase7-3.mjs`, `probar-fase7-4a.mjs`, `probar-fase7-6a.mjs`, `probar-fase7-6b.mjs`, `probar-fase7-6c.mjs`, `probar-fase7-7a1.mjs` (la suite nueva), `src/screens/ReadingDetailScreen.js` y `app.json`.
  - Comprobación antes del commit: todos los heredocs con el delimitador entre comillas (`<<'EOF'`), así que el shell no expandió nada; 0 `$(` en todo el diff; 28 líneas agregadas con `${` o comillas invertidas, todas plantillas de JS esperadas; `app.json` solo cambia `version` y `versionCode`; sin builds (el último APK era el release 1.4.12 y `android/app/build.gradle` era de su prebuild).
  - La transcripción también muestra `node -` con heredoc y `sed -i` escribiendo archivos del 22 al 26/11, la mayor parte antes de que existiera la regla.
  - Desde el aviso, solo Write / Edit; el script temporal de la verificación del respaldo se escribió con Write y se borró al terminar.
- **Siguiente:** la **7.7a2** (bloque K y obra «completa», D7–D10, con migración).

## 20. Fase 7.7a2 — bloque K y obra «completa» en lectura [CERRADA 2026-12-03, solo Registro Dev]
Con ella queda cerrada la **Lectura (7.7a)**: la 7.7a1 y la 7.7a2. Cerrada solo en Registro Dev (regla del 2026-12-01, §2).

- **Commits:** `76fbe97` (implementación, APK dev 1.4.14 / vc 28) y el commit de este cierre.
- **Plan aprobado el 2026-12-01** con 7 ajustes:
  1. el orden dentro de una vuelta no depende de que el ordenamiento sea estable: desempate explícito por la posición del capítulo en su obra (índice interno que no sale en el resultado; `interleavedOrder` y `sortOrder` no cambian), con un control negativo (un comparador que invierte los empates da otro orden);
  2. `verificar-fase7-7a2.sql` sin la fila de «publicación de sync»: 11 filas, las 1–6 en false sin la migración;
  3. `block_size` con el mismo tipo del mapeo que `frequency` y `series_count` (`int`); `read_whole` con `flag`;
  4. confirmado que `getSeriesByCategory` (detalle) devuelve `read_whole` y que la categoría del detalle y del Registro trae `quotas_history` con `block_size`;
  5. `probar-fase6-5`: la comparación con `f3772d9` excluye solo `quotas_history[].block_size`; lo demás sigue byte a byte;
  6. N1: lo leído sale de la obra guardada (`watched_count` de originalList), también En espera, Terminado, Pausado o Nueva tras «Volver a leer»; sin leídos no se escribe `interleave_offset`; un caso de N1 en una obra En espera que después hace «Continuar», escrito a mano;
  7. P1–P9 aceptadas.

  Decisiones D7–D10, N1–N5 y el modelo de la cola en `claude/DISENO-ENTRETENIMIENTO.md` (Decisiones de la 7.7a2).
- **Esquema:** migración local 10 (`user_version` 10) y la 9.ª de Supabase (`20261201000100_bloque_k.sql`); 16 tablas sincronizadas.
- **Qué cambia:**
  - **K** («capítulos seguidos de cada obra», 1–99) por categoría de lectura, en el historial de ritmo (desde mañana, R10, R11, un período NULL se congela con la K de la categoría); la cola usa la K de hoy (`getBlockSizeForDate` / `readingBlock`). En video, K = 1 fija y `block_size` NULL.
  - **Obra «completa»** (`series.read_whole`): interruptor «Leer completa (sin alternar)» visible si el total (con el Capítulo 0) supera la K guardada; chip «Completa»; badge «Bloque: K cap.» en la categoría.
  - **Cola:** P = vistos + `interleave_offset` (completa: P = `interleave_offset`); vuelta ⌊(P + k) / K⌋ (completa: ⌊P / K⌋); colocación con bloque completo r0·K − (completa ? 0 : vistos); «Reiniciar» no escribe offset; N1 es el único lugar nuevo donde se escribe. Con K = 1 y en video, idéntico a `a3cc3bb` (600 casos con semilla).
- **Pruebas en la PC (etapa A):**
  - `probar-fase7-7a2` (nueva): **46 OK** (T1–T14 a mano, motor puro y `loadData` real del Registro, `handleSave` / `openModal` / `handleEdit` reales, migración 10 sobre una BD v9 de `a3cc3bb`, la 9.ª de Supabase en PGlite, sync entre 2 dispositivos, compatibilidad a y b, estáticas).
  - Todas las suites, en serie y con `probar-fase4` sola, con los mismos conteos que antes:

    | Suite | OK | Suite | OK |
    |---|---|---|---|
    | fase0 | 22 | 7-2 | 17 |
    | fase1 | 91 | 7-3 | 11 (0 diferencias) |
    | dryrun1 | 60 | 7-4a | 35 |
    | fase2 | 63 | 7-4b | 24 |
    | fase3 | 104 | 7-5 | 61 |
    | fase4 | 88 | 7-5b1 | 51 |
    | fase5 | 35 | 7-5b2a | 33 |
    | fase6 | 13 | 7-5b2b | 24 |
    | 6-2 | 47 | 7-5c | 37 |
    | 6-5 | 45 | 7-6a | 44 |
    | 6-6 | 29 | 7-6b | 64 |
    | 6-7 | 39 | 7-6c | 30 |
    | 7-1 | 25 | 7-7a1 | 32 |
    | tema | 58 | **7-7a2** | **46** |
    | date | 24 | | |

  - **Cambios declarados:** fase2 (9 archivos de migración); tema (migraciones 1–10 y 9 de Supabase); fase3 (versión y la huella de «15 tablas idénticas» sin contar las columnas nuevas en su valor al migrar); 6-5 (ajuste 5); los valores base de los arneses (`blockSize`, `readWhole` y `category` / `currentCategory` en null → K = 1) en 7-2, 7-4a, 7-4b, 7-5 (también en `construir`), 7-6a, 7-6b y 7-7a1; 7-5b1 y 7-6a (al abrir corre también la migración 10; la de la 7.6a pasa a ser la 8.ª, no la última); estáticas a pares de commits en 7-6b (`236d079`..`4331f6f`), 7-6c (`4331f6f`..`2b1703d`) y 7-7a1 (`2b1703d`..`a3cc3bb`); 7-6b (la cabecera de la tarjeta de lectura sin el chip «Completa»); 7-7a1 (versión «al menos»).
  - **Herramientas:** `npx expo-doctor` 18/18; `npx expo export --platform android` sin errores (805 módulos, salida al scratchpad); `escanear-historial` y `verificar-secretos` en 0; `git diff --stat` = `git diff --ignore-cr-at-eol --stat`. Todos los archivos, también los temporales (en el scratchpad), con Write / Edit.
- **APK dev** `registro-dev-1.4.14-vc28-76fbe97.apk`: sin `-mod-`, huella `fac61745…1033b9c`, 66.899.517 bytes (+11.292 frente al 1.4.13 dev), `assets/fonts/Lucide.ttf` una sola vez con las 4 Plus Jakarta Sans, los mismos avisos que el 1.4.13 (43 líneas `w:` y 7 «warning»), `verificar-secretos --apk` en 0.
- **SQL en Registro Dev** (aplicado por el usuario antes del APK): `20261201000100_bloque_k.sql` → «Success. No rows returned»; `verificar-fase7-7a2` 11/11; `verificar-fase2` 22/22; `auditar-fase6` con todos los estrictos ok (informativo #31: 26 MB).
- **Registro Dev:**
  - `install -r` el 2026-12-01 a las 22:02:22, de vc 27 a 28, con el `firstInstallTime` 2026-11-02 13:00:52 antes y después; la migración local 10 se aplicó al abrir.
  - Pruebas A–L del celular, el 2026-12-02 y el 2026-12-03 (con «Bloques 7.7a2» desde el 2026-12-02): todas OK.
- **Respaldos** (copias y `--out` en el scratchpad):
  - «antes» `registro_respaldo_20261201-220038` (app 1.4.13, v9): válido, formato 2, outbox vacía, 0 violaciones de FK.
  - **Por error, «después» y «pruebas» son el mismo archivo** (`registro_respaldo_20261203-054511`, app 1.4.14, v10; mismas huellas SHA-256). **Se da por cubierto** con el análisis: válido (formato 2, outbox vacía, 0 FK, `integrity_check` ok, `backup_cleanup_pending` en NULL); `comparar-sync` antes vs ese archivo: las 9 tablas que la prueba no tocó son idénticas, el saldo es igual, ninguna fila viva se borró, y cada diferencia sale de la prueba (la categoría nueva y sus 2 períodos, 4 obras con sus temporadas y títulos, 8 filas de historial —7 vivas y 1 borrada por «Deshacer»—, y la categoría de nombre largo con solo `updated_at` y `block_size` cambiados al guardarla); la migración 10 quedó registrada en `_migration_log` con conteos iguales; `pre-migracion-v10` está en el listado; las filas existentes quedaron con `read_whole` 0 y `block_size` NULL (salvo esa categoría, 1).
- **Verificación de los datos de la prueba:**
  - «Bloques 7.7a2»: `block_size` 2; dos períodos vivos sin solaparse, K 3 (2026-12-02 → 2026-12-03) y K 2 (desde el 2026-12-04, abierto), `frequency` 3 en los dos.
  - Categorías de la 7.7a1: la de nombre largo con `block_size` 1 y 0 períodos nuevos (R11); «Libros 7.7a1» con NULL, sin editar.
  - Obras: Saga corta `read_whole` 1, 7 capítulos, Mirando; Batman, Spider-Man y Nueva con `read_whole` 0; `reading_history` vivo sin capítulos repetidos.
  - La cola de hoy (`loadData` real, K 3) y la de mañana (K 2) coinciden con las esperadas del plan de prueba (paso I).
- **Producción: pendiente** (regla del 2026-12-01; en la lista viva de §2, con la migración 9 de Supabase).
- **Datos de prueba:** el usuario borra desde la app los de la 7.7a1 y la 7.7a2 (primero las 3 categorías, después los títulos de Pendiente); quedan sus tombstones.
- **Siguiente:** la **7.7b** (Películas con ritmo, O14).

## 21. Fase 7.7b1 — Películas con ritmo (O14) [CERRADA 2026-12-07, solo Registro Dev]
Primera parte de la 7.7b: una sola categoría de Películas, «Empezar» / «Vista» / «Deshacer» / «Desmarcar» y ritmo «N por día». Cerrada solo en Registro Dev (regla del 2026-12-01, §2), en **dos vueltas**: la 1.4.15 y su corrección 1.4.16.

- **Commits:** `5e139b1` (implementación, APK dev 1.4.15 / vc 29), `3b8f556` (corrección, APK dev 1.4.16 / vc 30) y el commit de este cierre.
- **Plan aprobado el 2026-12-03** con 7 ajustes:
  1. P2 corregida (una película en Mirando sin serie, al marcar «Vista» y deshacer, vuelve a Mirando con una serie viva);
  2. borrar una categoría recalcula el estado de los títulos con la regla general, con una prueba de la categoría duplicada;
  3. inventario de las comparaciones con `type` y una estática contra `'reading'` en `rhythm.ts`, `backlogUtils.js` y `entertainment.ts` (`usesFrequency` / `usesBlockSize`);
  4. `BuscarPendiente` en Películas: `probar-tema` acepta exactamente 2 usos;
  5. `DEV_FAIL_MIGRATION11_STEP` en null y solo con `__DEV__`;
  6. el runner con FK apagadas: la copia antes, aborta si `foreign_keys` no lee 0, y `foreign_key_check` otra vez después del COMMIT;
  7. P1–P13 aceptadas.

  Decisiones D1–D12 y P1–P13 en `claude/DISENO-ENTRETENIMIENTO.md` (Decisiones de la 7.7b). La migración local 11 reconstruye `entertainment_categories`: excepción aprobada el 2026-12-03 solo con su procedimiento (DECISIONES.md, Datos locales).
- **Esquema:** migración local 11 (`user_version` 11) y la 10.ª de Supabase (`20261203000100_tipo_peliculas.sql`, el CHECK de `type` con 'movie'); 16 tablas sincronizadas. La corrección no tiene esquema ni SQL.

### Primera vuelta: 1.4.15 (`5e139b1`)
- **Pruebas en la PC:** `probar-fase7-7b1` (nueva) 48 OK y `probar-fase1` 103; el resto de las suites con los mismos conteos que en la tabla de la corrección (abajo).
- **APK dev** `registro-dev-1.4.15-vc29-5e139b1.apk`: sin `-mod-`, huella `fac61745…1033b9c`, 66.939.769 bytes (+40.252 frente al 1.4.14), Lucide una sola vez, los mismos avisos (43 líneas `w:` y 7 «warning»), `verificar-secretos --apk` en 0.
- **SQL en Registro Dev** (aplicado por el usuario antes del APK): `20261203000100_tipo_peliculas.sql` → «Success. No rows returned»; `verificar-fase7-7b1` 6/6; `verificar-fase2` 22/22; `auditar-fase6` con todos los estrictos ok (informativo #31: 26 MB).
- **Registro Dev:** `install -r` el 2026-12-06 a las 08:35:00, de vc 28 a 29, con el `firstInstallTime` 2026-11-02 13:00:52 antes y después; la migración local 11 se aplicó al abrir. Pruebas A–O del celular el 2026-12-06: todas OK.
- **Respaldos** (copias y `--out` en el scratchpad):
  - «antes» `registro_respaldo_20261206-074114` (v10) y «después» `registro_respaldo_20261206-083638` (v11): los dos válidos; `comparar-sync` idéntico en las 16 tablas, mismo saldo; `pre-migracion-v11_20261206-083550` en el listado; `_migration_log` de 9 a 10 filas.
  - La migración 11 en el «después»: el CHECK incluye 'movie' y la única otra diferencia de `sqlite_master` son las comillas que deja el RENAME; los 2 índices presentes; las 31 filas de `entertainment_categories` con la misma huella, rowid incluido; `foreign_key_check` vacío; `backup_cleanup_pending` en NULL.
  - «pruebas1» (`085937`) y «pruebas2» (`090128`): la categoría con `frequency` 2 y sus dos períodos, Matrix con 1 serie viva y 1 borrada, y en pruebas2 todo lo de la categoría borrada. **Diferencias aceptadas** con lo esperado: Origen sin series (las borradas eran de otros dos títulos); «Mirando sin serie» nunca tuvo serie, así que siguió en Mirando; la etiqueta «Acción» la usa 1 título, no 2.
- **Mini-prueba** («pruebas3» `154819` / «pruebas4» `155020`): **P5 verificado** (en pruebas4, «Mirando sin serie» y Origen en Pendiente, Matrix en Terminado). P2 no quedó demostrado (la secuencia fue «Vista» → «Desmarcar» → «Empezar»), y el **paso F no se pudo hacer porque el botón «Vista» no existía en Pendientes**.
- **Los dos hallazgos y su causa:**
  1. **La reconciliación tocaba películas sin categoría vigente (→ D12):** `reconcileLinkedTitles`, tras el pull de `series`, aplicaba a las películas la regla de serie / anime / lectura («Mirando sin serie viva y con alguna vinculada borrada → Pendiente»), así que un título puesto en Mirando a mano, con series borradas de categorías de Películas ya borradas, volvía a Pendiente en cada sync. D12: sin categoría de Películas vigente, la reconciliación no toca las películas; con vigente, solo cuentan las series borradas de la vigente (`reconcileInput` en `link.ts`).
  2. **La lista vieja (→ `esperado`):** «Vista» / «Empezar» / «Desmarcar» desde una lista que ya no reflejaba el estado del título (otra sync o otra pantalla lo había cambiado) escribían sobre ese estado nuevo. Ahora la pantalla pasa el estado que mostraba la fila (`item.status`) y la fachada lanza `MovieUnavailableError('estado')` sin escribir si ya no coincide («No disponible»).

  Más D6 completa: `movieActions` (Pendientes → «Empezar» y «Vista»; Viendo → «Vista»; Vistas → «Desmarcar»).

### Corrección: 1.4.16 (`3b8f556`)
- **Pruebas en la PC:** `probar-fase7-7b1` 58 OK (sección 12 nueva: D12 con la sync real en 2 dispositivos, la lista vieja, 600 títulos de serie / anime / lectura reconciliados igual que `5e139b1`, D6 completa y los controles negativos con `5e139b1`). Todas las suites, en serie y con `probar-fase4` sola:

    | Suite | OK | Suite | OK |
    |---|---|---|---|
    | fase0 | 22 | 7-2 | 17 |
    | fase1 | 103 | 7-3 | 11 (0 diferencias) |
    | dryrun1 | 60 | 7-4a | 35 |
    | fase2 | 63 | 7-4b | 24 |
    | fase3 | 104 | 7-5 | 61 |
    | fase4 | 88 | 7-5b1 | 51 |
    | fase5 | 35 | 7-5b2a | 33 |
    | fase6 | 13 | 7-5b2b | 24 |
    | 6-2 | 47 | 7-5c | 37 |
    | 6-5 | 45 | 7-6a | 44 |
    | 6-6 | 29 | 7-6b | 64 |
    | 6-7 | 39 | 7-6c | 30 |
    | 7-1 | 25 | 7-7a1 | 32 |
    | tema | 58 | 7-7a2 | 46 |
    | date | 24 | **7-7b1** | **58** |

  - **Cambios declarados:** 7-7b1 de 48 a 58 (sección 12, `movieActions` en la sección 1, versión en la sección 11); fase3 por la versión.
  - **Herramientas:** `npx expo-doctor` 18/18; `npx expo export --platform android` sin errores (bundle de 3,5 MB al scratchpad); `escanear-historial` y `verificar-secretos` en 0; diff de 11 archivos, +373 / −63, con `git diff --stat` = `git diff --ignore-cr-at-eol --stat`.
- **APK dev** `registro-dev-1.4.16-vc30-3b8f556.apk`: sin `-mod-`, huella `fac61745…1033b9c`, +872 bytes frente al 1.4.15, Lucide una sola vez, los mismos avisos, `verificar-secretos --apk` en 0. Sin SQL.
- **Registro Dev:** `install -r` el 2026-12-07 a las 07:26:55, de vc 29 a 30, con el mismo `firstInstallTime`. Prueba del usuario: «todo OK».
- **«pruebas6»** `registro_respaldo_20261207-074144` (distinto de todos los anteriores: 16 archivos en el listado, ningún SHA-256 repetido), verificado:
  - válido (`validar-respaldo`), v11, `integrity_check` ok, 0 violaciones de FK, outbox vacía;
  - **una sola categoría de Películas viva** («cuatro»; de 6 categorías 'movie', las «ter» borradas);
  - **D12:** el estado puesto a mano no se revierte sin categoría ni después de crearla (Interestelar y «P2 7.7b1»: título en Mirando, una serie viva en Mirando en «cuatro»; la serie borrada vieja de Interestelar sigue igual que en pruebas5);
  - **D6:** «Vista» desde Pendientes funciona, y «Desmarcar» también (un título con «Vista» directa + «Desmarcar» quedó en Pendiente);
  - «Nueva desde categoría» queda en Vistas con su historial (título Terminado, 1 serie viva Terminado con 1 fila viva de `watch_history`); Matrix en Terminado sin serie viva; Origen sin cambios; 0 filas de `reading_history`.
  - **Diferencias explicadas** (no son un error de la app; el usuario confirma que el comportamiento le parece correcto): en Interestelar y «P2 7.7b1» hay una serie borrada Terminado con su fila de historial borrada porque el usuario usó «Desmarcar» en Vistas (siempre vuelve a Pendiente, D7) y no «Deshacer» en el aviso (6 s); por eso los borrados llegan 13, 32 y 107 s después de la «Vista». Después hizo «Empezar» para devolverlas a Viendo.
- **El «Deshacer» del aviso** (P2 desde Viendo y el de D6 desde Pendientes) **se verificó solo en la PC** (`probar-fase7-7b1`, sección 12, con las funciones reales de la pantalla y los controles negativos con `5e139b1`). En el celular, el usuario usó «Desmarcar».

### Cierre
- **Incidentes de herramientas** (los dos sin efecto):
  1. primera vuelta: un archivo temporal escrito con una redirección de shell (aceptado por el usuario);
  2. corrección: un heredoc de Python para editar CLAUDE.md (el diff resultó correcto: 4 líneas, mismos finales de línea). Desde entonces, solo Write / Edit, sin excepciones.
- **Producción: pendiente** (regla del 2026-12-01). En la lista viva de §2 va la 1.4.16 / vc 30 (la 1.4.15 queda solo en Dev), con la migración 10 de Supabase y el respaldo de archivo permanente por la migración local 11.
- **Datos de prueba: SE CONSERVAN para la 7.7b2** (los títulos de película de prueba, la etiqueta «Acción» y la categoría «Películas 7.7b1 cuatro»; §1).
- **Siguiente:** la **7.7b2** («N por semana»).

## 22. Fase 7.7b2 — Películas «N por semana» [CERRADA 2026-12-07, solo Registro Dev]
Con ella queda **cerrada la 7.7 completa** (7.7a1, 7.7a2, 7.7b1 y 7.7b2).
- **Qué es:** el modo «N por semana» de Películas (D1–D8, P1–P12 y los ajustes 1–3 de la aprobación; `claude/DISENO-ENTRETENIMIENTO.md`, Decisiones de la 7.7b2): `rhythm_period` ('week' o NULL = día) en la categoría y en sus períodos, la meta por semanas cerradas (N/7 por día no pausado hasta el último domingo cerrado, fracciones exactas, solo el total con piso) y «Esta semana: X de N · Atraso / Adelantado: K películas» o «· Al día». Con ella se cierra la 7.7.
- **Esquema:** migración local 12 (aditiva, `pre-migracion-v12`) y la 11.ª de Supabase, `20261207000100_ritmo_semanal.sql` (CHECK NULL / 'day' / 'week'; privilegios reafirmados sin cambio), con `supabase/verificar-fase7-7b2.sql` (9 filas; sin la migración, las filas 1–4 salen false). Poguis, el día del APK de producción, después de la 9.ª y la 10.ª (§2).
- **Commits:** `b40c3c9` (7.7b2, APK dev 1.4.17 / vc 31) y el commit de este cierre.
- **Desviación declarada (aprobada):** el modo semanal va en el texto de `frequency` del formulario con el prefijo «S» (`MARCA_SEMANAL`), sin un estado `rhythmPeriod` nuevo.
- **Pruebas en la PC (etapa A):** `probar-fase7-7b2` (nueva) **48 OK**. Todas las suites, en serie y con `probar-fase4` sola:

    | Suite | OK | Suite | OK |
    |---|---|---|---|
    | fase0 | 22 | 7-2 | 17 |
    | fase1 | 103 | 7-3 | 11 (0 diferencias) |
    | dryrun1 | 60 | 7-4a | 35 |
    | fase2 | 63 | 7-4b | 24 |
    | fase3 | 104 | 7-5 | 61 |
    | fase4 | 88 | 7-5b1 | 51 |
    | fase5 | 35 | 7-5b2a | 33 |
    | fase6 | 13 | 7-5b2b | 24 |
    | 6-2 | 47 | 7-5c | 37 |
    | 6-5 | 45 | 7-6a | 44 |
    | 6-6 | 29 | 7-6b | 64 |
    | 6-7 | 39 | 7-6c | 30 |
    | 7-1 | 25 | 7-7a1 | 32 |
    | tema | 58 | 7-7a2 | 46 |
    | date | 24 | 7-7b1 | **59** |
    | | | **7-7b2** | **48** |

  - **Ajustes de arnés declarados** (solo en `scripts/`; los conteos no cambian salvo 7-7b1, de 58 a 59):
    - fase2: 11 archivos de migración;
    - fase3: la huella de «15 tablas idénticas» ignora `rhythm_period` cuando es NULL (como `block_size`), y la versión 1.4.17 / 31;
    - 6-5: la comparación con `f3772d9` excluye ÚNICAMENTE `quotas_history[].rhythm_period`, y aparte comprueba que es NULL en todas las filas;
    - 7-5b1, 7-6a y 7-7a2: la vigente es 12, y las copias llegan hasta `pre-migracion-v12`;
    - 7-7b1:
      - vigente 12: en los eventos del runner (al final, `copia pre-migracion-v12` + `withExclusiveTransactionAsync`), en el runner del fixture (9 exclusivas: 3–10 y 12), en `init()`, en `validar-respaldo` y en los 7 fixtures;
      - la comparación de la 11 quita solo `rhythm_period` (filas y CREATE TABLE) y comprueba aparte que vale NULL;
      - la Supabase 10 pasa a ser la 10.ª de 11 (la última es la 11.ª);
      - la estática g compara el par de commits `5e139b1..3b8f556`;
      - la versión pasa a «al menos 1.4.16 / 30»;
      - una tabla nueva en compatibilidad b (la 59.ª);
    - tema: migraciones locales 1–12 y 11 archivos de Supabase.
  - **Desviación declarada del arnés (7-7b1):** el «servidor viejo» de la suite tiene todas las migraciones menos la 10.ª, o sea, la 11.ª sin la 10.ª, una combinación que no existe en la realidad. Se acepta para aislar el CHECK de `type`.
    - Esa tabla nueva de compatibilidad b comprueba que el bloqueo de `entertainment_categories` viene de `entertainment_categories_type_check` y no de una columna faltante (42703 / PGRST204).
    - El pedido del usuario la nombraba «compatibilidad a», pero el servidor sin la 10.ª es el de la b. La a usa el servidor completo y solo cambia `uv` 11 → 12 tras actualizar.
  - **Herramientas:** `npx expo-doctor` 18/18; `npx expo export --platform android` sin errores (bundle de 3,51 MB al scratchpad); `escanear-historial` (CRÍTICOS 0 · ALTOS 0 · informativos 0) y `verificar-secretos` (SIN SECRETOS) en 0; `git diff --stat` = `git diff --ignore-cr-at-eol --stat`.
- **P10 (compatibilidad a):** la 1.4.16 contra un servidor con la migración 11 la tolera (no ve la columna y no la pisa), pero vería una categoría semanal como «N por día». El día de producción no queda ninguna app vieja (un solo APK con todo).
- **APK dev** `registro-dev-1.4.17-vc31-b40c3c9.apk`:
  - sin `-mod-`; 66 951 301 bytes (+10 660 frente al 1.4.16); SHA-256 `3b6a526b…485ccd`;
  - aapt2: `com.poguis.Registro.dev`, 1.4.17 / 31; huella `debug.keystore` `fac61745…1033b9c`;
  - Lucide una sola vez; `verificar-secretos --apk` en 0.
- **SQL en Registro Dev** (lo aplicó el usuario antes del APK): `20261207000100_ritmo_semanal.sql` → «Success. No rows returned»; `verificar-fase7-7b2` 9/9, `verificar-fase2` 22/22 y `auditar-fase6` con todos los estrictos ok (informativo #31: 26 MB). Registro Dev queda con **11** migraciones.
- **Registro Dev:** `install -r` el 2026-12-07 a las 14:40:10, de vc 30 a 31 (firma `fac61745…1033b9c`, SHA-256 `3b6a526b…485ccd`), con el `firstInstallTime` 2026-11-02 13:00:52 antes y después; la migración local 12 se aplicó al abrir.
- **Pruebas A–L del celular** (2026-12-07): todas OK, en modo claro y oscuro: formulario semanal, tarjeta, cabecera, «Vista» directa, «Deshacer» del aviso (esta vez también en el celular), Empezar → Vista, Atraso → Al día → Adelantado (con el singular), cambios de ritmo el mismo día, pausa, teclado y sync.
- **Respaldos de Registro Dev** (`.local-data/7-7b2/dev/`, verificados sobre copias en el scratchpad):
  - **«antes»** `registro_respaldo_20261207-143647` (1.4.16, v11) y **«después»** `registro_respaldo_20261207-144057` (1.4.17, v12):
    - válidos (96 OK cada uno), con nombres y SHA-256 distintos;
    - `comparar-sync` antes vs después: idénticos en las 16 tablas, mismo saldo (que la columna valga NULL en un lado y no exista en el otro no cuenta como diferencia: el mapeo la normaliza);
    - en «después», `registro_pre-migracion-v12_20261207-144038.db` en el listado (23 archivos), el resumen 12 en `_migration_log` y `rhythm_period` (TEXT, admite NULL, sin DEFAULT) en NULL en las 37 categorías y los 43 períodos.
  - **«pruebas»** `registro_respaldo_20261207-145906` (1.4.17, v12; distinto de «después»), válido:
    - «Películas 7.7b1 cuatro» borrada; una sola categoría de Películas viva, la de nombre largo (101 caracteres), 'week', N 2, desde 2026-11-23;
    - sus períodos: 1 vivo ('week', N 2, desde 2026-11-23, sin fin ni período futuro) y 1 lápida (un período «por día» desde 2026-12-08, creado y retirado en el paso H, R10);
    - 5 vistas vivas del día (Interestelar, Origen, «P2 7.7b1» y las dos películas nuevas); la «Vista» deshecha de «P2 7.7b1» (paso E) quedó borrada junto con su serie; 0 filas de `reading_history`;
    - las dos películas nuevas en Terminado, cada una con su serie viva de una temporada 1·1;
    - 3 pausas del 2026-12-07, las 3 borradas (R12); ningún día en pausa (C14);
    - `calculateBacklog` real con hoy = 2026-12-07: meta 4 (14 días × 2/7), vistas 5, adelanto 1, `semanal` true, `nSemana` 2; `getCategoryWatchedSince` desde el lunes 2026-12-07 = 5 → «Esta semana: 5 de 2 · Adelantado: 1 película».
  - En los tres: `integrity_check` ok, `foreign_key_check` vacío, outbox vacía y `backup_cleanup_pending` NULL.

### Cierre
- **Producción: pendiente** (regla del 2026-12-01). El APK de producción será la **1.4.17 / vc 31**, con el protocolo de §2.
- **Datos de prueba de Películas de la 7.7b1 y la 7.7b2:** el usuario los borra desde la app después del commit de este cierre; quedan sus lápidas.
- **Siguiente:** la **7.8** (API, portadas y progreso con portada, I3).

## 23. Fase 7.8a — búsqueda en internet y metadatos [CERRADA 2026-12-07, solo Registro Dev]
Primera de las tres subfases de la 7.8 (D1): 7.8a búsqueda y metadatos, 7.8b caché local de portadas, 7.8c I3.
- **Qué es:** «Buscar en internet» opcional dentro de los formularios de título que ya existían (Pendiente: series, anime y lectura con subtipo Libro o Manga; «Nuevo título» de Series/Anime y de Lectura), contra TVmaze, AniList y Open Library, sin clave. Elegir un resultado guarda 4 metadatos de texto en `backlog` (`external_source`, `external_id`, `cover_url`, `release_status`), que se sincronizan; al crear llena también el título y los años vacíos. Sin archivos, sin dependencias ni permisos nuevos y sin cambios en el motor de sync (solo `mapping.ts`). Decisiones D1–D12, P1–P12 y A1–A11 en `claude/DISENO-ENTRETENIMIENTO.md`, Decisiones de la 7.8.
- **Esquema:** migración local 13 (aditiva, `pre-migracion-v13`) y la 12.ª de Supabase, `20261208000100_metadatos_externos.sql` (las 4 columnas text NULL con 6 CHECK —fuente, estado, id 1–64, portada https ≤ 500, el par fuente ↔ id y la consistencia A2—; privilegios de `backlog` reafirmados sin cambio), con `supabase/verificar-fase7-8a.sql` (14 filas; sin la migración, las filas 1–9 salen false). Poguis, el día del APK de producción, después de la 11.ª (§2).
- **Commits:** `89b5d13` (7.8a, APK dev 1.4.18 / vc 32) y el commit de este cierre.
- **Plan:** aprobado con P1–P12 y los ajustes A1–A11 (A1 quitar los metadatos al cambiar de fuente; A2 CHECK de consistencia; A3 `isAdult`; A4 respuestas tardías; A5 exclusión solo de las 4 columnas en las comparaciones con commits viejos; A6 `probar-tema`; A7 compatibilidad b con «Nuevo título»; A8 P3 en «Nuevo título»; A9 años del manga; A10 un fetch por fuente a la documentación al implementar; A11 Atrás cierra el panel primero).
- **Correcciones de la etapa A (antes del commit):**
  - **C1:** D1–D12 con el texto exacto del usuario; lo que se había numerado D8, D11 y D12 pasó a «Reglas de la 7.8a» sin número D.
  - **C2:** en `probar-fase7-8a`, sección 8, el alcance contra `8df6fc7` con `@babel/parser`: las funciones de Pendiente / Series / Lectura idénticas salvo una lista explícita, el JSX solo con `<BuscarEnInternet>`, la nota A1 y los chips de P4, `PeliculasScreen` idéntico, `src/entertainment` solo `externalSearch.ts` y `validateNewTitle`, `src/data` solo `backlog.ts` / `series.ts` / `migration13.ts` y su entrada en `migrations.js`; con controles negativos (de 60 a 64 OK).
- **Pruebas en la PC (etapa A):** `probar-fase7-8a` (nueva) **64 OK**. Todas las suites, en serie y con `probar-fase4` sola (329 s):

    | Suite | OK | Suite | OK |
    |---|---|---|---|
    | fase0 | 22 | 7-2 | 17 |
    | fase1 | 103 | 7-3 | 11 (0 diferencias) |
    | dryrun1 | 60 | 7-4a | 35 |
    | fase2 | 63 | 7-4b | 24 |
    | fase3 | 104 | 7-5 | 61 |
    | fase4 | 88 | 7-5b1 | 51 |
    | fase5 | 35 | 7-5b2a | 33 |
    | fase6 | 13 | 7-5b2b | 24 |
    | 6-2 | 47 | 7-5c | 37 |
    | 6-5 | 45 | 7-6a | 44 |
    | 6-6 | 29 | 7-6b | 64 |
    | 6-7 | 39 | 7-6c | 30 |
    | 7-1 | 25 | 7-7a1 | 32 |
    | tema | **59** | 7-7a2 | 46 |
    | date | 24 | 7-7b1 | 59 |
    | | | 7-7b2 | 48 |
    | | | **7-8a** | **64** |

  - **Ajustes de arnés declarados** (solo en `scripts/`; los conteos no cambian salvo tema, de 58 a 59 por A6):
    - fase2: 12 archivos de migración;
    - fase3: la versión 1.4.18 / 32, y la huella de «15 tablas idénticas» ignora las 4 columnas de `backlog` solo cuando las 4 son NULL (A5);
    - 7-2, 7-4a, 7-5, 7-5b1, 7-5b2a, 7-6a, 7-6b, 7-7a1 y 7-7a2: las funciones de pantalla extraídas reciben las dependencias nuevas de `handleSave` / `handleAddItem` sin metadatos (`scripts/lib/deps-busqueda.mjs`); en 7-5b2a, el control negativo del `onChange` de tipo cuenta con `externo: null`;
    - 7-5b1, 7-6a y 7-7a2: la vigente es 13, con las copias hasta `pre-migracion-v13`;
    - 7-7a1 y 7-7a2: las estáticas de «pantallas de video idénticas» comparan commits (`a3cc3bb` en la 7-7a1; el par `351e6ed..76fbe97` en la 7-7a2) y no el árbol de trabajo, porque la 7.8a cambia a propósito `SeriesDetailScreen`;
    - 7-7b1: la comparación de la 11 excluye además SOLO las 4 columnas y comprueba aparte que valen NULL (A5); vigente 13 en los eventos del runner (10 exclusivas: 3–10, 12 y 13; la cola termina con `pre-migracion-v13`), en `init()` y en los fixtures; la Supabase 10 es la 10.ª de 12 y el «servidor viejo» sigue siendo todas menos la 10.ª;
    - 7-7b2: la comparación v11 → vigente excluye además SOLO las 4 columnas (A5, `externasNulas`); `init()`, `validar-respaldo` y los fixtures terminan en 13; la Supabase 11 es la 11.ª de 12 y su «servidor viejo» (todas menos la 11.ª, con la 12.ª) es una combinación que no existe en la realidad; la estática compara el par `908cecc..b40c3c9`;
    - tema: migraciones 1–13, 12 archivos de Supabase y el `TextInput` de `BuscarEnInternet.js` en la sección 8 con su control negativo (A6).
  - **Herramientas:** `npx expo-doctor` 18/18; `npx expo export --platform android` sin errores (salida al scratchpad); `escanear-historial` (0 críticos, 0 altos) y `verificar-secretos` (SIN SECRETOS) en 0, los dos desde Git Bash; `git diff --stat` = `git diff --ignore-cr-at-eol --stat`.
- **APK dev** `registro-dev-1.4.18-vc32-89b5d13.apk`:
  - sin `-mod-`; 66 975 109 bytes (+23 808 frente al 1.4.17 dev); SHA-256 `ac1c6821…16af54`;
  - aapt2: `com.poguis.Registro.dev`, 1.4.18 / 32; huella `debug.keystore` `fac61745…1033b9c`;
  - Lucide una sola vez; `verificar-secretos --apk` en 0 (desde Git Bash, ver hallazgos);
  - **avisos del build: 43 líneas `w:` y 7 «warning»**, idénticos al log del 1.4.14 (las diferencias de texto son saltos de línea y avisos `NO_COLOR` de aquel entorno);
  - permisos (`aapt2 dump permissions`): iguales al 1.4.17 dev, INTERNET incluido; ningún permiso nuevo (cierra la contradicción 6 del plan).
- **SQL en Registro Dev** (lo aplicó el usuario antes del APK): `20261208000100_metadatos_externos.sql` → «Success»; `verificar-fase7-8a` 14/14, `verificar-fase2` 22/22 y `auditar-fase6` con todos los estrictos ok (informativo #31: 26 MB). Registro Dev queda con **12** migraciones.
- **Registro Dev:** `install -r` el 2026-12-07 a las 21:09:41, de vc 31 a 32, con el `firstInstallTime` 2026-11-02 13:00:52 antes y después; la migración local 13 se aplicó al abrir.
- **Pruebas A–M del celular** (2026-12-07): según el usuario, todas OK, en modo claro y oscuro. De ahí sale la observación O20 (la lupa y el diseño del panel de búsqueda → 7.8c, solo interfaz).
- **A1, sin suavizar:** verificado solo en la PC (`probar-fase7-8a`, secciones 4 y 5). En el celular el usuario lo reporta OK, pero el respaldo «pruebas» no lo refleja: Dune seguía como Libro con sus datos de Open Library (`openlibrary`, id, portada https). **No quedó demostrado en el dispositivo.** Se repite al inicio de la prueba de la 7.8b.
- **Breaking Bad quedó con fin 2019:** es el dato de TVmaze (que da 2019 como fin de la serie); se acepta.
- **Respaldos de Registro Dev** (`.local-data/7-8a/dev/`, verificados sobre copias en el scratchpad, `--out` al scratchpad):

    | | antes | después | pruebas |
    |---|---|---|---|
    | Archivo | `20261207-210709` | `20261207-211029` | `20261207-213153` |
    | `validar-respaldo` | válido, formato v2, app 1.4.17 | válido, formato v2, app 1.4.18 | válido, formato v2, app 1.4.18 |
    | `user_version` | 12 | 13 | 13 |
    | `integrity_check` / `foreign_key_check` | ok / 0 | ok / 0 | ok / 0 |
    | outbox / `backup_cleanup_pending` | 0 / NULL | 0 / NULL | 0 / NULL |
    | Archivos en `respaldos/` | 22 | 23 | 22 |

  - Nombres y SHA-256 distintos (los 3 `.db` y los 3 `.json`).
  - **Antes vs después:** `comparar-sync` idéntico en las 16 tablas, mismo saldo; en «después», `registro_pre-migracion-v13_20261207-211009.db` en el listado, el resumen 13 en `_migration_log` (las 4 columnas añadidas, conteos de las 22 tablas iguales) y las 4 columnas en `backlog` (TEXT, admiten NULL, sin DEFAULT) en NULL en las 80 filas.
  - **Pruebas**, por título:

    | Título | Fuente | id | Estado | Portada | Inicio / fin | Resultado |
    |---|---|---|---|---|---|---|
    | Breaking Bad (×2) | tvmaze | sí | finished | https, 72 car. | 2008 / 2019 | OK (el fin es el dato de TVmaze) |
    | ONE PIECE | anilist | sí | airing | https, 84 car. | 1999 / — | OK |
    | Dune | openlibrary | sí | NULL | https, 50 car. | 1965 / — | **No refleja A1**: sigue Libro con sus datos |
    | Dexter 7.8a sin red | tvmaze | sí | finished | https, 72 car. | 2006 / 2013 | OK, título intacto |
    | The Simpsons | tvmaze | sí | airing | https, 72 car. | 1989 / — | OK; su serie viva (Nueva) en «Video 7.8a» |
    | Fullmetal Alchemist | anilist (manga) | sí | finished | https, 87 car. | 2001 / — | OK; su obra viva (Mirando) en «Lectura 7.8a»; sin fin porque «Nuevo título» solo llena el nombre y el año de inicio |

    No hubo título de la prueba D (ningún otro título creado o editado después de «después»). Los dos One Piece borrados son de fases anteriores, sin metadatos.
  - **A2 y portadas** (todas las filas de `backlog`, vivas y borradas): fuente sin id 0, id sin fuente 0, portada o estado sin fuente 0, `cover_url` sin `https://` 0, fuente o estado fuera de sus valores 0; 7 filas con fuente.
  - **Retención de `respaldos/`:** cuadra con `planRetention` real (protegiendo el respaldo en curso): antes → después se borra el par `20261206-083638` y aparecen `pre-migracion-v13` y el respaldo «después»; después → pruebas se borran el par `20261206-085937` y `pre-migracion-v12` (ya no es la más reciente) y aparece «pruebas»; ningún archivo conservado falta y ninguno borrado sigue. La limpieza tras «pruebas» quita el par `20261206-090128`.
- **Hallazgos de herramientas:**
  - `npm run build:dev` termina con código 1 en PowerShell porque `verificar-secretos --apk` necesita `unzip`, que no existe ahí. Gradle dio BUILD SUCCESSFUL y el APK quedó copiado; `verificar-secretos` pasó desde Git Bash. Queda anotado para una subfase de herramientas; no se corrige ahora.
  - El log del build 1.4.17 no se guardó, así que los avisos se compararon con el del 1.4.14. **Desde esta sección, cada APK anota sus conteos de avisos** (líneas `w:` y «warning»).
- **Subagente lector:** 2 llamadas en el plan, 229 190 tokens en total (101 042 + 128 148). Salieron asíncronas aunque se pidió primer plano (`CLAUDE_CODE_DISABLE_BACKGROUND_TASKS=1`, Claude Code 2.1.251); el `/context` queda pendiente de que el usuario lo comparta. En la etapa A no se usó.

### Cierre
- **Producción: pendiente** (regla del 2026-12-01). El APK de producción será la **1.4.18 / vc 32**, con el protocolo de §2 (migraciones 9–12 de Supabase en Poguis; locales 10–13).
- **Datos de prueba de la 7.8a:** se conservan para la 7.8b y se borran al cerrarla (§1, Registro Dev). Los de Películas de la 7.7b: pendiente de que el usuario confirme si los borró.
- **Siguiente:** la **7.8b** (caché local de portadas, D8), empezando su prueba en el celular por repetir A1 con Dune.
