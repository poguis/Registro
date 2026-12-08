# Diseño: Pendiente + Series/Anime + Lectura (Fase 7)

Estados: [OK] decidido por el usuario · [PROPUESTA] sugerido, se confirma en la subfase que lo implementa · [PENDIENTE] sin decidir.

Origen: respuestas del usuario del 2026-11-17 y resultados de la 7.2 (commit `d55b5e1`: `docs/ENTRETENIMIENTO-ACTUAL.md` y `scripts/probar-fase7-2.mjs`, 17 OK). R1–R14 y C1–C14 remiten a ese documento y a esa suite.

**Estado: vigente.** 7.5b2 completa cerrada (2026-11-28): la 7.5b2a (`fa49659`, app 1.4.5 / vc 19: Pendiente compacto, O12 y O8) y la 7.5b2b (`d1f0cb8`, app 1.4.6 / vc 20: selector "De Pendiente" dinámico O10 y títulos completos O15). 7.5c cerrada (2026-11-28, `db57e9f`, app 1.4.7 / vc 21: respaldos robustos, B3 + B4), intercalada antes de la 7.6. 7.6a cerrada (2026-11-29, `dcca95f`, app 1.4.8 / vc 22: punto de inicio T0 / C0, migraciones Supabase 8 y local 9; verificada en el celular, en Registro Dev y en producción). 7.6b cerrada (2026-11-29: «Reanudar» → «Continuar» / «Volver a ver», O3, sin esquema; `a81e722`, 1.4.9 / vc 23, solo Dev; corrección O17 —H20–H23: no se editan temporadas ya vistas— `bee5aea`, 1.4.10 / vc 24, solo Dev; corrección 2 —visual: O18 y O19— `4331f6f`, app 1.4.11 / vc 25, verificada en el celular, en Registro Dev y en producción). 7.6c cerrada (2026-11-29: deslizar para marcar en el Registro, con «Deshacer», I6; sin esquema; `2b1703d`, app 1.4.12 / vc 26, verificada en Registro Dev y en producción). **Con ella queda cerrada la 7.6 completa** (7.6a, 7.6b con sus dos correcciones y 7.6c). 7.7a1 cerrada (2026-12-01: lectura por capítulos sin tomos, ritmo en dos modos O13, límite único, D5 y la corrección C-f; sin esquema; `a3cc3bb`, app 1.4.13 / vc 27; **aplicada y verificada en Registro Dev (1.4.13 / vc 27); producción pendiente**, por la regla del 2026-12-01: las subfases se cierran solo en Registro Dev y el APK de producción se hace cuando el usuario lo pida; ver Decisiones de la 7.7). 7.7a2 cerrada (2026-12-03: bloque K y obra «completa», D7–D10 y N1–N5; migración local 10 y 9 de Supabase; `76fbe97`, app 1.4.14 / vc 28; **aplicada y verificada en Registro Dev (1.4.14 / vc 28); producción pendiente**; ver Decisiones de la 7.7). **Con ella queda cerrada la Lectura (7.7a1 y 7.7a2).** 7.7b1 cerrada (2026-12-07: Películas con ritmo, O14 —una sola categoría de Películas, Empezar / Vista / Deshacer / Desmarcar, ritmo «N por día»—, D1–D12 y P1–P13; migración local 11 y 10 de Supabase; `5e139b1`, app 1.4.15 / vc 29, y su corrección `3b8f556`, app 1.4.16 / vc 30, sin esquema —D6 completa, D12 y el estado esperado—; **aplicada y verificada en Registro Dev (1.4.16 / vc 30); producción pendiente**; ver Decisiones de la 7.7b). 7.7b2 cerrada (2026-12-07: «N por semana» en Películas, el atraso por semanas cerradas y «Esta semana: X de N», D1–D8 y P1–P12; migración local 12 y 11 de Supabase; `b40c3c9`, app 1.4.17 / vc 31; **aplicada y verificada en Registro Dev (1.4.17 / vc 31); producción pendiente**; ver Decisiones de la 7.7b2). **Con ella queda cerrada la 7.7 completa** (7.7a1, 7.7a2, 7.7b1 y 7.7b2). La 7.8 (API, portadas y progreso con portada, I3) va en tres subfases: 7.8a cerrada (2026-12-07: búsqueda en internet en TVmaze / AniList / Open Library y 4 metadatos de texto en `backlog`, D1–D12, P1–P12 y A1–A11; migración local 13 y 12 de Supabase; `89b5d13`, app 1.4.18 / vc 32; **aplicada y verificada en Registro Dev (1.4.18 / vc 32); producción pendiente**; A1 solo verificado en la PC, se repite en el celular al empezar la 7.8b; ver Decisiones de la 7.8). Siguiente: la 7.8b (caché local de portadas, D8). Se actualiza al cerrar cada subfase, y cualquier cambio de criterio se marca aquí.

## Alcance y datos
- [OK] Datos existentes de entretenimiento en producción (1 categoría de video, 1 serie, 1 temporada y 11 filas en `watch_history`): el usuario los borra desde la app (borrado lógico) y el rediseño no los migra. Sus tombstones quedan en el celular y en Poguis, igual que los de la 6.8. Las migraciones nuevas tienen que tolerar tombstones.
- [OK] No hay datos de lectura. `backlog` solo tiene los 4 tombstones de prueba.
- [REEMPLAZADA por O14 (7.7b), 2026-11-23] ~~Películas no se conectan con nada; siguen manuales en Pendiente.~~ Así funciona la app hasta la 7.7b, que agrega una sola categoría de Películas con ritmo (ver O14 en Observaciones). **Aplicada en la 7.7b1** (Decisiones de la 7.7b) y verificada en Registro Dev (1.4.16 / vc 30); producción pendiente.
- [OK] Se conectan: serie/anime de Pendiente ↔ categorías de video; lectura de Pendiente ↔ categorías de lectura.

## Pendiente ↔ Series/Lectura
- [OK] El título puede nacer en los dos lados:
  - creado en Pendiente (estado Pendiente);
  - creado desde Series/Lectura → se crea también en Pendiente, ya vinculado y como Mirando.
- [OK] Al crear una serie/lectura en una categoría: elegir una existente de Pendiente (solo las que están en estado Pendiente y del tipo que corresponde) o crear una nueva. El selector muestra el título, el año de emisión y la fecha de registro, con orden alternable (año, registro, nombre).
- [OK] En Pendiente ya no se puede pasar a Mirando a mano (serie, anime, lectura). El estado lo mueve Series/Lectura. Películas: igual que hoy (desde la 7.7b1, con una categoría de Películas viva tampoco se cambia a mano: D8 de la 7.7b).
- [OK] Estado en Pendiente de un título vinculado:
  - Mirando mientras la serie está Nueva, Mirando, Pausado o En espera, con una etiqueta que muestra el estado detallado;
  - Terminado cuando la serie termina.
- [OK] Borrar: se borra en los dos lados (borrado lógico), con confirmación que avisa que se pierde el progreso. Desde la 7.5, la excepción es borrar una categoría (D5).
- [OK] Volver a ver: solo en la misma categoría, con el selector de punto de inicio (T1 C1 por defecto). La serie vuelve al final del ciclo actual, como una nueva.
- [OK] Lectura en Pendiente lleva subtipo: libro / cómic / manga. Define la API y si hay tomos.
- Antes de la 7.5 (7.2): no había ningún vínculo; Pendiente permitía títulos repetidos y el botón de estado rotaba Pendiente → Mirando → Terminado (C13).

### Decisiones de la 7.5 [OK] (aplicadas: `c2c42c2` y la corrección `1f1eec8`, 1.4.1 / vc 15)
- [OK] **D1.** El vínculo es `series.backlog_id` (la serie es la hija). En el servidor es una FK compuesta (`backlog_id`, `user_id`) diferida y sin on delete; en local **no hay FK**: lo valida el repositorio, porque una FK local diferida rompería el pull cuando una serie llega antes que su título. Un título tiene como máximo una serie viva vinculada (regla del repositorio y del selector), sin UNIQUE, y puede tener N tombstones. "Volver a ver" (7.6) reutiliza la misma serie.
- [OK] **D2.** `backlog.status` de un título vinculado se guarda y se escribe en la misma transacción que la serie, por un único punto (`writeBacklogStatus`, llamado solo desde el reflejo, la liberación de la D5 y la reconciliación). La etiqueta detallada ("En «Categoría» · Estado") se lee de la serie.
  - Con series vivas: alguna en Nueva, Mirando, Pausado o En espera → Mirando; todas en Terminado → Terminado.
  - **Reconciliación** (tras el pull completo de `series`): un título en **Mirando** sin series vivas y con **al menos una serie vinculada borrada** vuelve a Pendiente. Un Terminado sin serie viva no se toca (puede ser a mano, D6), ni un Mirando que nunca tuvo serie vinculada (anterior a la 7.5).
  - **Excepción de películas (corrección de la 7.7b1, D12 de la 7.7b):** sin categoría de Películas vigente la reconciliación no toca las películas, y con vigente solo cuentan como «borradas» las series borradas de la vigente. Serie, anime y lectura, idénticos (`reconcileInput` en `link.ts`).
- [OK] **D3.** Sin acción "Vincular": las series sin vínculo quedan heredadas y funcionan como en la 1.3.9.
- [OK] **D4.** Editar el nombre de una serie vinculada actualiza el título de Pendiente y al revés, en la misma transacción. Aplica también al alta "De Pendiente" con el nombre editado en el formulario.
- [OK] **D5 (versión final, tras la prueba del celular).** Borrar una categoría borra sus series u obras vinculadas con su progreso, y sus títulos **vuelven a Pendiente sin vínculo** (también desde Terminado) y otra vez son candidatos del selector. Borrar una serie u obra desde su detalle, o un título desde Pendiente, sigue borrando los dos lados. Texto de la confirmación al borrar una categoría con vinculadas: "Se borrará su serie vinculada con todo su progreso y su título volverá a Pendiente, sin vínculo." / "Se borrarán sus N series vinculadas con todo su progreso y sus títulos volverán a Pendiente, sin vínculo." (en lectura, "obra"/"obras"). Sin vinculadas, el texto de siempre.
- [OK] **D6.** Serie, anime y lectura sin vínculo: el botón alterna Pendiente ↔ Terminado (desde Mirando, a Terminado), nunca Mirando a mano. Pasar a Terminado pide confirmación con la hoja "Marcar como Terminado" («título», Terminado / Cancelar); de Terminado a Pendiente no pregunta. Un vinculado no cambia a mano (hoja "Vinculado": el estado lo cambia la serie o la obra). Las películas, igual que antes.
- [OK] **D7.** `backlog.subtype`: `book` / `comic` / `manga` (en pantalla, Libro / Cómic / Manga). Es obligatorio al crear o editar lectura y se edita. La lectura de antes queda "Sin subtipo" hasta editarla. Hay filtro por subtipo en la pestaña Lectura.
- [OK] **D8.** "Nuevo título" desde Series/Lectura: el título (el nombre de la serie), el tipo (Serie / Anime) o el subtipo en lectura, y el año de inicio opcional; formato y franquicia con los valores por defecto de Pendiente. Nace vinculado y en Mirando.
- [OK] **D9.** Los datos de prueba de Registro Dev (7.4b y 7.5) se borraron desde la app al cerrar la 7.5; sus tombstones quedan.
- **Límite conocido:** si se borra una serie mientras su título todavía no llegó al celular (solo con dos dispositivos), la reconciliación devuelve el título a Pendiente sin vínculo. No se pierde nada.

### Decisiones de la 7.5b1 [OK] (2026-11-23; plan aprobado el 2026-11-24 con sus condiciones; aplicadas: `1d8d756`, `a0a4cfc` y `78d8755`, 1.4.4 / vc 18)
- [OK] **E1.** La 7.5b se divide en 7.5b1 (etiquetas O11 con su migración, la pantalla mínima y O9) y 7.5b2 (sin esquema: Pendiente compacto O12, selector "De Pendiente" dinámico O10 y O8). **Actualizada por F1 (2026-11-25):** la 7.5b2 son dos subfases, 7.5b2a (O12 + O8) y 7.5b2b (O10 + O15).
- [OK] **E2. Modelo A** (reemplaza la propuesta de dos tablas de O11: la fusión por clave natural solo es segura en tablas que nadie referencia por id, y una tabla de relación referenciaría las etiquetas por id).
  - Tabla sincronizada nueva `backlog_tags` (catálogo): `id`, `user_id`, `section`, `name`, `name_key` y las columnas de sync, más `server_updated_at` en Postgres. Ninguna tabla la referencia por id, así que reutiliza la fusión por clave natural tal como está (como `finance_categories`).
  - **Clave natural `(user_id, section, name_key)`** (aviso 1 del plan, aprobado): `name_key` = nombre normalizado + `toLowerCase()`, lo calcula SOLO la app, así la fusión del motor junta también las variantes de mayúsculas que crean dos dispositivos sin red. UNIQUE en local y en el servidor (incluye los tombstones). En el servidor: CHECK de `name` de 1 a 30 caracteres y de `name_key` de 1 a 60 (`toLowerCase` puede alargar letras como "İ"), los dos sin espacios al inicio ni al final; sin CHECK `name_key = lower(name)` (el `lower()` de Postgres puede no coincidir con el de JS).
  - Columna nueva `backlog.tags`: en SQLite, TEXT con un JSON array de nombres; en Postgres, jsonb con CHECK "NULL o array de strings". NULL = sin etiquetas. Mismo patrón que `balance_history` con las categorías de dinero (texto).
  - Límite aceptado: si dos dispositivos editan sin red las etiquetas del mismo título, gana la última escritura (igual que con los demás campos de `backlog`). Si crean sin red la misma etiqueta con otras mayúsculas, queda una fila con el nombre del último; los títulos conservan la grafía con la que se guardaron hasta que se editen o se renombre la etiqueta.
- [OK] **E3.** `backlog.franchise` queda como columna heredada: la pantalla no la muestra, no la filtra y no la escribe (el repositorio tampoco: editar conserva el valor de antes; el DEFAULT 'Otros' llena las altas en los dos lados). No se convierten sus valores ni se borra. "Nuevo título" (D8, `series.ts`) sigue escribiendo 'Otros', igual al DEFAULT.
- [OK] **E4.** En pantalla se llaman "Etiqueta". La sección es el tipo del título: `movie` / `series` / `anime` / `reading` (Películas / Series / Anime / Lectura).
- [OK] **E5.** El nombre se guarda sin espacios al inicio ni al final, con los espacios internos reducidos a uno. Es único por sección sin distinguir mayúsculas (los acentos sí cuentan: "Ánime" = "ánime", "Acción" ≠ "Accion") y tiene de 1 a 30 caracteres.
- [OK] **E6.** Las etiquetas se crean, renombran y borran desde Pendiente, por sección (botón "Etiquetas").
  - Borrar pide confirmación con la hoja ("Se quitará de N títulos." / "Se quitará de 1 título." / "No está en ningún título."), borra la etiqueta lógicamente y la quita de esos títulos en la misma transacción.
  - Renombrar actualiza los títulos de la sección en la misma transacción, **también si solo cambian mayúsculas**. Renombrar a un nombre vivo que ya existe se bloquea.
- [OK] **E7.** En el formulario de Pendiente aparecen como chips de selección múltiple las etiquetas de la sección, más "Nueva etiqueta" y una fila "De otras secciones" con los nombres que no existen en la sección actual. Elegir una de otra sección la crea en la sección actual. Las chips de franquicia se quitan, y el texto de las chips nuevas queda centrado vertical y horizontalmente (O9).
- [OK] **E8.** Filtro por etiquetas de la sección: con varias elegidas se muestran los títulos que tienen TODAS. "Sin etiquetas" muestra los títulos sin ninguna y excluye las demás. Reemplaza el filtro de franquicia (que solo existía en Películas y Series) y va en las 4 secciones; se combina con el de estado y el de subtipo, y se limpia al cambiar de sección.
- [OK] **E9.** "Nuevo título" desde Series/Lectura (D8) sigue sin etiquetas en esta subfase.
- [OK] **P-a.** Las etiquetas nuevas del formulario (también las de otras secciones) se crean en el catálogo al guardar el título, en la misma transacción; cancelar no deja etiquetas sueltas. Desde la gestión se crean al confirmar.
- [OK] **P-b.** Crear o renombrar a la clave de una etiqueta BORRADA de la sección revive esa fila con el nombre nuevo (la UNIQUE incluye los tombstones). Al renombrar sobre una borrada: se revive la borrada, se borra la que se renombra y los títulos pasan al nombre nuevo, en una transacción.
- [OK] **P-c (con el aviso 2).** Forma canónica de `backlog.tags`: sin repetir por clave, ordenados por clave código por código (determinista en Hermes y en Node, no depende de ICU), NULL si queda vacía. La aplican el repositorio y el mapeo (también al bajar). En pantalla se ordenan con `localeCompare('es')`.
- [OK] **Comparación por clave** (condición del plan): al guardar un título, cada nombre se reemplaza por el del catálogo para su clave; el filtro y el conteo comparan por clave.
- [OK] **P-d.** Un título puede traer un nombre sin etiqueta viva en su sección (dos dispositivos). Se muestra igual y al guardar ese título se crea o se revive en el catálogo.
- [OK] **P-e.** `backlog_tags` va AL FINAL de `TABLES`. Sin cambios en el motor: con la app nueva contra un servidor sin el SQL, todo lo demás baja; las filas de `backlog` y `backlog_tags` quedan bloqueadas y el pull de `backlog_tags` falla, así que el ciclo termina "offline" (el indicador dice "Sin conexión" aunque haya red, con los errores aparte). No se pierde nada; tras el SQL, el siguiente ciclo baja la tabla solo y "Reintentar" sube lo bloqueado. La ventana solo existe si se instala el APK antes del SQL.
- [OK] **P-f.** El selector de etiquetas va DENTRO del formulario (`EtiquetasCampo`); el filtro (`EtiquetasFiltroHoja`) y la gestión (`EtiquetasGestionHoja`) son hojas propias. La 7.5b2 solo las cambia de lugar.
  - **Nota 7.5b2a:** el filtro pasa adentro de la hoja "Filtros" como bloque de chips (`EtiquetasFiltroHoja.js` → `EtiquetasFiltro.js`), con la misma semántica E8. La gestión sigue siendo su propia hoja.

### Decisiones de la 7.5b2 [OK] (2026-11-25; plan de la 7.5b2a aprobado el 2026-11-25 con sus ajustes; todas aplicadas: F1–F4 y F6–F9 en la 7.5b2a, `fa49659`, 1.4.5 / vc 19; F5 (con el ajuste «sin candidatos → Todos») y F10–F14 en la 7.5b2b, `d1f0cb8`, 1.4.6 / vc 20)
- [OK] **F1.** La 7.5b2 son dos subfases, cada una con su APK y su ciclo completo:
  - la **7.5b2a** (O12 + O8: Pendiente compacto);
  - después la **7.5b2b** (O10: selector "De Pendiente" dinámico; O15: títulos completos).

  Actualiza E1, que la daba como una sola.
- [OK] **F2.** En Pendiente, deslizar la lista a izquierda o derecha cambia de **pestaña de estado**: Pendiente / Mirando / Terminado / Total, en ese orden.
  - Las pestañas siguen funcionando con un toque y muestran su contador.
  - Deslizar **no** cambia el estado de un título (D6 no cambia).
- [OK] **F3.** La técnica es React Native puro (`PaginadorEstados`):
  - una `FlatList` horizontal con `pagingEnabled`, una página por pestaña, y dentro de cada página una lista vertical;
  - la pestaña se sincroniza con `onMomentumScrollEnd`;
  - tocar una pestaña hace `scrollToIndex`, con `getItemLayout` y el ancho de `useWindowDimensions`;
  - las 4 páginas quedan montadas, así una recarga de la sync no pierde la página ni el scroll;
  - **prohibidos** `react-native-gesture-handler`, `PanResponder` para esto y `react-native-pager-view`;
  - el gesto Atrás desde los bordes lo reserva el sistema y termina en el único listener de `App.js`: no hace falta nada.
- [OK] **F4.** Íconos de `@react-native-vector-icons/lucide` **14.0.0** (fijado exacto):
  - **Embebido:** import estático (`/static`) y el config plugin en `app.json`. En Android, la fuente la copia al APK la tarea `copyFonts` del Gradle del paquete; el plugin solo toca iOS.
  - El `.ttf` **no** va en el plugin de `expo-font`, porque lo duplicaría.
  - **Un solo importador:** `src/components/Icono.js`, con el mapa semántico → glifo.
  - **Colores** del tema, nunca fijos.
  - **Glifos:** Películas `clapperboard`, Series `tv`, Anime `sparkles`, Lectura `book-open`, "+" `plus`, Filtros `sliders-horizontal`, Buscar `search`, Orden `arrow-up-down`, Cerrar `x`, Etiquetas `tags`, Atrás `arrow-left`.
- [OK] **F5 → 7.5b2b.** El selector «De Pendiente» abre con el tipo (video: Serie / Anime) o el subtipo (lectura: Libro / Cómic / Manga) más frecuente entre las series u obras **vivas y vinculadas** de esa categoría.
  - Sin ninguna, o con empate, abre en «Todos».
  - Los títulos de lectura «Sin subtipo» solo aparecen con «Todos».
  - **Precisiones de la 7.5b2b:**
    - **Qué cuenta:** las series borradas, las heredadas sin vínculo y las de título no vivo no cuentan, ni un título de lectura sin subtipo (P1).
    - **Lista de series:** se cuenta por serie, sobre **todas** las series vivas de la categoría, sin el filtro de la pestaña.
    - **Sin candidatos → «Todos»** (ajuste de la aprobación): si el tipo o subtipo ganador no tiene ningún candidato en el selector, abre en «Todos».
- [OK] **F6 (ajustada en la aprobación).** El año de un título depende de su tipo:
  - películas: `year` y, si es NULL, `start_year`;
  - series, anime y lectura: `start_year` y, si es NULL, `year`.

  Cuando el año principal existe, el resultado es igual al de antes.
  - **Filtro de año:** elige **un solo año** de los de la **sección completa** (todos los estados; la lista no cambia al deslizar), más "Sin año" solo si algún título de la sección no tiene año.
  - El año elegido vale en las 4 páginas.
  - Una página sin coincidencias muestra "No hay títulos con estos filtros." o, sin filtros ni búsqueda, "No hay títulos.".
- [OK] **F7.** Pendiente recuerda **tipo, estado y orden mientras la app está abierta**, en memoria (`src/hooks/memoriaPendiente.js`).
  - Al cerrar la app, todo vuelve al inicio: Películas, Pendiente y Registro descendente.
  - Nada se guarda en AsyncStorage ni en SQLite.
  - La búsqueda, el año, el subtipo y las etiquetas no se recuerdan.
  - Al cambiar de sección se limpian etiquetas (E8), subtipo y año; la búsqueda se mantiene mientras no salgas de la pantalla.
- [OK] **F8.** Formulario y filtros mejorados:
  1. **Botón "Filtros"** con contador de grupos activos (subtipo, etiquetas y año, de 0 a 3; ni la búsqueda ni el orden cuentan).
     - Abre una hoja (`HojaConTeclado`, aunque no tenga campos) con subtipo (en lectura), etiquetas, año y **orden**.
     - Reemplaza las filas de filtros de la cabecera.
  2. **Búsqueda por nombre** en la fila del título de la cabecera.
  3. **Orden** por Registro (`created_at`), Año o Título, ascendente o descendente; por defecto, Registro descendente (el de antes).
     - Sin año, **siempre al final**.
     - Desempates explícitos y siempre ascendentes: año o registro → título (`localeCompare('es')`) → `id`; título → `id`.
  4. **Formulario:**
     - el tipo como fila segmentada con íconos;
     - al agregar, viene preseleccionado con la sección abierta y se puede cambiar, y cambiarlo limpia el subtipo y las etiquetas;
     - al editar es de solo lectura: con vínculo, para proteger D1/D6; sin vínculo, como antes, porque el tipo nunca se pudo cambiar al editar;
     - al guardar, la pantalla va a la sección del título y a Pendiente si es nuevo, o se queda en la pestaña actual si se edita;
     - el subtipo, segmentado en lectura;
     - los años, con teclado numérico (solo dígitos, hasta 4).

     No cambian las columnas que se escriben ni las validaciones (`validateBacklogForm`, D6, D7, P-a).
  - Los contadores de las pestañas reflejan **todos** los filtros, también búsqueda y año (P3).
- [OK] **F9.** La búsqueda compara sin mayúsculas ni acentos (NFD sin marcas diacríticas + `toLowerCase`, con los espacios reducidos), sobre el título recortado, como subcadena.
  - Es tolerante a propósito: "n" encuentra "ñ".
  - Las etiquetas siguen comparando por clave (con acentos, E5).
- [OK] **F10 = O15 → 7.5b2b.** Dentro de una categoría, de video y de lectura, los títulos se ven completos (sin límite de líneas):
  - en la lista de series u obras;
  - en el título del detalle;
  - en las filas del Registro de capítulos o tomos.

  El nombre de la categoría no cambia: 2 líneas con elipsis en la cabecera y en la lista de categorías. Es una excepción a «Nombres largos» de DECISIONES.md (Interfaz), anotada allí al cerrar la 7.5b2b.
- [OK] **O12, tipos:** los 4 tipos van en **una fila fija sin desplazamiento horizontal** (`FilaTipos`), con columnas de igual ancho, ícono arriba y etiqueta corta en 1 línea; el elegido, con `accent`/`soft`.
- [OK] **O8:** el "+" de agregar se dibuja con el ícono `plus`, centrado vertical y horizontalmente en su botón.
- [OK] **Cambios de orden declarados** frente a la 1.4.4 (`b743e8f`; probados con resultados escritos a mano en `probar-fase7-5b2a`, E6–E8):
  1. **Título:** pasa de BINARY de SQLite (dígitos < mayúsculas < minúsculas < "Á" < "Ñ") a `localeCompare('es')`.
  2. **Año:**
     - sin año va al final también en ascendente (antes iba primero);
     - se usa la otra columna cuando falta la principal (antes, esos títulos no tenían año).
  3. **Empates:** se deshacen por título y después por id (antes el orden no estaba definido).

  Fuera de esos casos, el resultado es idéntico al de la 1.4.4 (E1–E4).
- [OK] **Arquitectura:**
  - la pantalla lee **una vez** todas las filas vivas de la sección, con la consulta que ya existía;
  - el módulo puro `src/entertainment/backlogList.ts` filtra, ordena y cuenta en memoria. Lo reutiliza el selector en la 7.5b2b;
  - `src/data/` no cambió.

**Decisiones de la 7.5b2b** (2026-11-28; plan aprobado con sus ajustes; aplicadas: `d1f0cb8`, 1.4.6 / vc 20, verificadas en el celular):
- [OK] **F11.** Los filtros van **dentro del selector**, sin una hoja encima de otra:
  - arriba la búsqueda;
  - después la fila de tipo con íconos (video: Todos / Serie / Anime; lectura: Todos / Libro / Cómic / Manga);
  - después una fila compacta con Año, Etiquetas y Orden, que se despliegan **dentro de la misma hoja**, un panel a la vez.

  Atrás cierra primero el panel abierto y después la hoja (pila de hojas, sin tocar `App.js`). Cada botón muestra su valor activo también con el panel cerrado: «Año» / «2010» / «Sin año», «Etiquetas» / «Etiquetas N», y el orden con su sentido («Registro ↓», «Título ↑»).
- [OK] **F12.** Las etiquetas dependen del tipo elegido:
  - Serie → las de Series; Anime → las de Anime;
  - «Todos» en video → la unión por clave de Series y Anime, una chip por clave; con grafías distintas, el nombre lo pone Series (P6);
  - Lectura → las de Lectura, cualquiera sea el subtipo.

  La semántica es la de E8 (TODAS, o "Sin etiquetas"). Cambiar el tipo limpia las etiquetas elegidas.
- [OK] **F13.** Los órdenes del selector son los de Pendiente (Registro, Año y Título, ascendente o descendente), con `sortItems` de `backlogList.ts` y sus desempates. Por defecto, Registro descendente.
- [OK] **F14.** Las filas del selector muestran el **título completo**.
- [OK] **Años del selector (P2):** salen de **todos los candidatos**, sin depender del tipo ni de las etiquetas elegidas. El año elegido se mantiene al cambiar de tipo, y "Sin año" aparece solo si existe.
- [OK] **P8:** un tipo sin títulos se puede elegir y muestra "No hay títulos con estos filtros.". Sin ningún candidato, el selector no se abre: sale la hoja de antes, "Sin títulos en Pendiente".
- [OK] **Glifos del selector (P4):** Todos `layers`, Libro `book`, Cómic `book-image`, Manga `book-open-text`, Año `calendar`, desplegar `chevron-down` / `chevron-up`. Si en el celular se confunden, se cambian en una corrección.
- [OK] **Cambios de orden declarados en el selector** frente a `sortCandidates` (`ca79980`, retirado de `link.ts`), con resultados escritos a mano en `probar-fase7-5b2b`:
  1. **Título:** pasa de `localeCompare('es')` "base" (sin mayúsculas ni acentos; empate → registro ↓ → id) a `localeCompare('es')` completo (empate → id). Con "abeja" y "Abeja", hoy queda primero el más nuevo; después, "abeja". Con "abaco" y "Ábaco", después queda primero "abaco".
  2. **Año:** usa `start_year ?? year` (F6), cuando antes era solo `start_year`; también descendente, y sin año siempre al final.
  3. **Registro:** también ascendente; los empates van por título y después por id.

  Las pruebas de `probar-fase7-5` sobre el orden pasan a `sortItems`, con el mismo resultado esperado y el mismo conteo.
- [OK] **Datos:** sin lecturas nuevas. F5 usa las series que la pantalla ya tiene (`getSeriesByCategory`) y los títulos de `getBacklogItems`; el catálogo sale de `getBacklogTags`. En `src/data/` solo cambió un comentario de `backlog.ts`.

## Estados de la serie
- [OK] Nueva al crear; Mirando tras el primer capítulo visto; Pausado manual en cualquier momento; al reanudar, el ciclo se adapta.
- [OK] Al marcar el último capítulo de la última temporada, la app pregunta: Terminar o En espera. **Ya existe** (C6).
- [OK] Reanudar desde Terminado y desde En espera, con una acción explícita "Reanudar":
  - capítulos nuevos en la última temporada → continúa en el siguiente (6×20 → 6×21);
  - temporada nueva → empieza en ella;
  - la serie reanudada vuelve al final del ciclo actual.

  Antes estaba roto (C7, R4). **Aplicado en la 7.6b** (H5–H10, H16–H19): botón «Reanudar» en las tarjetas de En espera y Terminado → «Continuar» (Mirando en el capítulo siguiente al último visto; sin capítulos nuevos ofrece editar la serie) o «Volver a ver» (Nueva desde el inicio elegido, con el historial conservado); las dos al final de la vuelta en curso.
- Antes de la 7.4a (R8): desmarcar el último capítulo de una serie Terminado la dejaba Terminado, con el puntero en ese capítulo y contando +1. Corregido en la 7.4a: vuelve a Mirando (la 7.6b lo deja así, P3).

## Punto de inicio
- [OK] Al crear y al volver a ver, se elige desde dónde empieza: T1 C1 (base), T1 C0, T0 C1, T0 C2, etc.
- [OK] Orden T0 → T1 → T2…; cualquier temporada puede tener capítulo 0.
- Antes de la 7.6a no existía (C10): T0 y C0 se guardaban, pero se trataban como T1E1. Empezar a mitad (por ejemplo T2E1) sí funcionaba. **Aplicado en la 7.6a** (`dcca95f`, 1.4.8 / vc 22; H1–H4, ver Decisiones de la 7.6): T0 = fila con `season_number` 0, C0 = `has_episode_zero`, y el inicio se valida contra la estructura. «Volver a ver» con el selector de inicio: aplicado en la 7.6b (H19, hoja con el panel «Empieza en» desplegado). Verificado en producción con la 7.6 completa (1.4.12 / vc 26, 2026-11-29).

## Ciclo de video
- [OK] N capítulos por día (nunca "1 cada N días" en video).
- [OK] Rotación de un capítulo por serie: el bloque K no aplica a video (K = 1 fijo).
- [OK] Una serie que entra a mitad de ciclo (nueva, reanudada o vuelta a ver) se pone al final del ciclo actual, sin salir atrasada. Hoy entra al final del ciclo siguiente (C2): se corrige.
- [OK] (prueba 7.4a, cambia la opción A elegida en el plan) Una serie **pausada que se reanuda conserva su lugar** en la lista (`sort_order`) y entra en la vuelta en curso con su propio progreso: dentro de esa vuelta sale en el orden que siempre tuvo. Solo las series nuevas van al final.
- Hoy:
  - la cola es un round-robin de un capítulo por serie según el progreso + `interleave_offset`, con `sort_order` como desempate dentro de la vuelta;
  - N solo decide cuántos se pintan como atraso;
  - la pantalla calcula un `sort_order` que el repositorio ignora (R9).

## Lectura
- ~~[OK] Unidad principal: capítulo. Opción secundaria: tomo/volumen, elegible. Hoy la unidad es el tomo y la temporada hace de "parte" (C8).~~
- [OK, 2026-11-30, reemplaza "Unidad principal: capítulo. Opción secundaria: tomo/volumen, elegible" y la unidad como parámetro de la categoría y del historial de ritmo] En lectura no hay tomos ni partes: la unidad es siempre el capítulo. Una obra es UNA lista de capítulos guardada como una sola fila de `seasons` (`season_number` 1; `episode_count` = total; `has_episode_zero` = Capítulo 0, prólogo); `reading_history` registra una fila por capítulo (`season_number` 1). No existe un parámetro "unidad". Una obra con varias filas o con la fila 0 (solo de datos viejos) se muestra como "Sección N", no se puede editar su estructura y se guarda sin perder filas. Aplicado y verificado en Registro Dev en la 7.7a1 (1.4.13 / vc 27); producción pendiente (D2, Decisiones de la 7.7).
- [OK] Ritmo: "N capítulos por día" o "1 capítulo cada N días". **En el formulario desde la 7.7a1** (D4): segmentado «N por día» / «1 cada N días», sin negativos en pantalla; se guarda como siempre en `frequency` con signo.
- [OK] "1 cada N días" cuenta solo los días seleccionados como activos en la categoría (como hoy). Ejemplo: lunes a viernes activos y N = 2 → lunes, miércoles, viernes, martes…
- [OK] Bloque de alternancia K, independiente del ritmo (**aplicado en la 7.7a2 y verificado en Registro Dev (1.4.14 / vc 28); producción pendiente**: D7–D10, N1–N5 y el modelo de la cola en Decisiones de la 7.7). Ejemplo: 3 por día con K = 4 → lunes A1–A3; martes A4, B1, B2.
- [OK] Por obra: la agrupación K de la categoría o "completa" (O13, 2026-11-23; ver Observaciones).
- [OK] ~~Unidad,~~ Ritmo y K son por categoría (la unidad ya no existe: siempre capítulo, 7.7a1). Para ritmos distintos se usa una categoría por tipo (por ejemplo "Libros" con 1 capítulo cada 2 días y "Cómics" con 3 por día y K = 3).
- [OK] Video y lectura comparten un solo motor. Hoy las pantallas de lectura son copias de las de video (R13).

## Cuotas y cambios de ritmo
- [OK] Todo parámetro de ritmo (días activos, cuotas por día, frecuencia, K; desde la 7.7b2, en Películas, el período día / semana; ~~unidad~~, retirada en la 7.7a1) va en un historial con fecha de vigencia. Cada cambio aplica **desde mañana**. Nunca se recalculan los pendientes ni el adelanto pasados. El adelantado se mantiene.
- [OK] La fecha de inicio de la categoría solo se puede editar mientras la categoría no tiene registros; después queda fija. Lo que cambia es el ritmo (días, frecuencia) y las pausas.
- Hoy (7.2), **corregido en la 7.4b** (ritmo desde mañana con historial, también de la frecuencia; R10–R12; fecha de inicio fija con registros):
  - las cuotas de video rigen ya para hoy (C4); dos ediciones el mismo día dejan un período vacío (R10); la comparación es por texto JSON (R11);
  - la frecuencia de lectura (R3) y la fecha de inicio (lectura y video, C9) no tienen historial y recalculan todo el pasado;
  - adelanto (C5): vistos − meta; los días de adelanto se cuentan desde mañana.

## Arquitectura
- [OK] La lógica del ciclo, las cuotas y el saldo sale de las pantallas a módulos puros (estilo `backlogUtils.js`), compartidos por video y lectura. Las tablas de casos de `probar-fase7-2` son el oráculo: en la 7.3 el comportamiento tiene que dar idéntico, y en la 7.4 cada cambio deseado se justifica caso por caso.
- [OK] **El historial es la fuente de verdad del progreso.**
  - Vistos = filas de historial (`watch_history` / `reading_history`); el puntero solo indica cuál es el siguiente.
  - Desaparecen las correcciones de la aritmética actual (puntero − inicial, +1 si está cerrada, `cycle_offset`), que explican R5, R6, R7 y R8.
  - La grilla pasa a ser "marcar vistos hasta aquí": escribe las filas de historial con fecha.
  - Los datos actuales se borran (ver Alcance), así que no hace falta conciliar puntero e historial.
- [PROPUESTA] El modelo concreto (columnas nuevas, si se reutilizan `seasons` y la tabla para los tomos opcionales, el historial de ritmo) se define en el plan de la subfase que lo necesita. Todo cambio de esquema va en una migración de Supabase aplicada antes del APK, más la migración local correspondiente; nunca borra datos.

## Bugs del comportamiento actual (7.2), a corregir en la 7.4 salvo que se indique otra subfase
- R1/C3: el Registro no cuenta el progreso de las series pausadas (10 frente a 12). **Corregido en la 7.4a.**
- R2/C12: un límite de 0 bloquea todas las series nuevas; además, el 0 se muestra vacío y se guarda como NULL. **Corregido en la 7.4a.** (O1)
- R5/R6/C11: reiniciar no actualiza el punto inicial, y reiniciar desde En espera pierde 1 (se resuelve con el historial como fuente de verdad). **Corregido en la 7.4a.**
- R7: la grilla mueve el puntero sin escribir historial. **Corregido en la 7.4a.**
- R8: desmarcar en una serie Terminado la deja Terminado. **Corregido en la 7.4a.**
- R10/R11: períodos de cuota vacíos y comparación por texto. **Corregido en la 7.4b.**
- R12/C14: pausa de categoría con inicio y fin el mismo día queda como una fila sin efecto. **Corregido en la 7.4b.**
- R15 y R16 (temporadas de 0 capítulos y temporadas que faltan entre las guardadas): **Corregido en la 7.4a.** Ver Observaciones.

## API de búsqueda (7.8)
- [OK] Títulos en inglés. Anime/manga: nombre en alfabeto latino (inglés o romaji; "One Piece" tal cual).
- [OK] ~~Se consulta solo al crear.~~ Reemplazado por D6 de la 7.8: se busca al crear y también al editar un título sin `external_source`. Guarda además si está en emisión o finalizada.
- [OK] Portadas en Pendiente y en Series/Anime: se descargan la primera vez y después se ven sin internet.
- [OK] APIs sin clave: TVmaze (series), AniList (anime y manga), Open Library (libros; los capítulos se ponen a mano).
- [OK] Cómics: entrada manual por ahora (Comic Vine exige una clave en la app; no se usa).
- [PENDIENTE] Cómics con búsqueda (después de la 7.8a; decide el usuario). Opción sin clave: Open Library para los tomos recopilatorios (subtipo Cómic, sin esquema nuevo; cambia D2 / D3 de la 7.8). Descartados: Comic Vine (exige una clave en la app), Metron (usuario y contraseña de una cuenta dentro de la app) y Grand Comics Database (el acceso anónimo puede cerrarse).
- [OK] La búsqueda nunca es obligatoria: sin red, el formulario manual funciona igual.
- [OK] Guardar la fuente y el id externos (D4 de la 7.8: `external_source`, `external_id`, `cover_url`, `release_status` en `backlog`). Ver «Decisiones de la 7.8».

## Visualización del ritmo (7.9)
- [OK] Sección "Ritmo" en cada categoría:
  - "Hoy": cuota de hoy, hechos, faltantes y saldo (+N adelantado / −N atrasado / al día);
  - "Próximos 7 días": qué toca cada día (serie y capítulo, con K aplicado en lectura), calculado con el mismo motor;
  - "Historial de ritmo": períodos con fechas y el vigente resaltado; pausas como franjas;
  - "¿Cómo se calcula?": debías X desde la fecha de inicio, hiciste Y, saldo Z, días en pausa;
  - al guardar un cambio de ritmo, confirmación: desde mañana cambia tal cosa, el saldo no se recalcula, cuota semanal antes y después.

## Estadísticas de entretenimiento (7.10, idea)
- [OK] Ver la tendencia de lo que se ve y se lee (por ejemplo capítulos por semana o mes por categoría, rachas, atraso y adelanto en el tiempo), a partir del historial. Se diseña al llegar a esa subfase.

## Observaciones del usuario en las pruebas del celular
Lista viva. Cada observación se asigna a una subfase cuando se planifica; las de UX sin subfase obvia van a la 7.4 o a una subfase de pulido.
- O1 (prueba 7.3): el límite de series activas es obligatorio al crear o editar una categoría, de video y de lectura (no puede quedar vacío; mínimo 1). Dentro de la categoría no se puede superar, y el aviso "Límite Alcanzado" sale al tocar "Agregar", antes de abrir el formulario. Reemplaza R2 (el 0 que bloquea todo). → 7.4a. **Cerrada en la 7.4a.**
- O2 (prueba 7.3): en el Registro de lectura, las etiquetas o los contadores "Pendiente" y "Visto" se muestran mal. Revisar con la captura del usuario y el código. → 7.4a. **Cerrada en la 7.4a** (la barra de pestañas tenía fondo blanco fijo).
- O3 (prueba 7.3): En espera y Terminado ofrecen las mismas dos acciones: "Continuar" (reanudar donde quedó, tras agregar capítulos o una temporada) y "Volver a ver" con el selector de punto de inicio (también desde la mitad, no solo desde T1C1). → 7.6. **Cerrada en la 7.6b** (H5–H10, H16–H19; verificada en el celular, en Registro Dev y en producción el 2026-11-29, 1.4.11 / vc 25).
- R15 (7.3): con una temporada de 0 capítulos, video genera 1 capítulo y pasa a la siguiente, y lectura genera hasta 999. Conservado en la 7.3 (`QueueVariant`); en la 7.4a se salta igual en los dos. **Corregido en la 7.4a.**
- R16 (hallado en la 7.4a): una temporada que falta entre las guardadas (el formulario descartaba la vacía y conservaba la numeración) contaba como de 999 capítulos y la serie nunca llegaba a la siguiente. **Corregido en la 7.4a.** Se salta, y la serie termina en la temporada de número más alto; 999 solo para una serie sin temporadas.
- O4 (prueba 7.4a): el formulario permite crear una temporada (o parte) con 0 capítulos (o tomos), que no tiene sentido. Cada temporada debe tener al menos 1. La cola sigue saltando las de 0 que ya existan. → corrección de la 7.4a. **Cerrada en la 7.4a.**
- O5 (prueba 7.4a): el tema claro es demasiado blanco; usar un fondo claro cálido (beige o hueso), no blanco puro, en toda la app. → dirección visual. **Cerrada en la dirección visual** (fondo hueso `#F6F1E8`, tema A).
- O6 (dirección visual): reemplazar los diálogos del sistema (`Alert.alert`) por una hoja inferior propia, más un aviso breve para los mensajes de éxito, con el estilo de la app en los dos modos. **Cerrada en la dirección visual:** `BottomSheet`, `Toast`, `SheetProvider` (cola) y `useSheet` reemplazan los 78 `Alert.alert`, con los mismos textos y sin excepciones.
- O7 (dirección visual): textos de las alertas que se pueden mejorar y que **no se cambiaron** en la dirección visual: "¿Estás seguro?" al eliminar una serie u obra (no dice qué se borra), "Mover a:" en "¡Completada!", y 'Error' + "Falta categoría" / "Selecciona persona" en Dinero (muy secos). → subfase de pulido.
- B1 (dirección visual): en Dinero, "Seleccionar Rango" usa `now`, que no está definido; si el año queda vacío, la pantalla lanza un error. Es previo a la subfase y no se corrigió (era solo visual). → subfase de pulido.
- B2 (dirección visual): el formulario de Trabajo no tiene `onRequestClose`, así que Atrás no lo cierra (igual que antes). → subfase de pulido.
- B3 (7.5b2a, respaldos): desactivar "Respaldar datos" mientras corre un respaldo, para que un segundo toque no lance otro en paralelo. Viene del `.db` suelto `registro_respaldo_20261128-080720.db` del respaldo "después" de producción (`claude/TRASPASO-FASE7.md`, §13). Además, la guarda de `HomeScreen` lee el estado de la última renderización: hace falta un `useRef` además del botón desactivado. ~~→ subfase de pulido.~~ **→ 7.5c** (decisión del 2026-11-28, junto con B4). **Cerrada en la 7.5c** (`db57e9f`, G6). Verificada en el celular (doble toque, salir durante el respaldo).
- B4 (7.5b2b, respaldos): durante horas ninguna limpieza de `respaldos/` terminó (tras los respaldos de las 08:07:25, 12:57:04 y 13:02:15 del 2026-11-28), sin registro y con la cola de escrituras activa; la de las 16:14:32 se puso al día (27 → 21 archivos). La lógica soporta los `.db` sueltos (reproducción en la PC); lo que falta es un tiempo límite y un rastro cuando la limpieza no termina. Los `.db` sueltos vienen de respaldos cuyo JSON falló al salir de la app mientras se generaban (hipótesis fuerte: «database is locked» con el commit de la sync, sin `busy_timeout`). Sin riesgo para los datos. Detalle en `claude/TRASPASO-FASE7.md`, §14. **→ 7.5c. Cerrada en la 7.5c** (`db57e9f`, G1–G5): en producción, la limpieza del respaldo "después" terminó en unos 0,6 s antes de compartir y borró sin abrirlo el `080720.db` (§15).
- Hallazgo (7.5): en el formulario de categorías de lectura, el límite (`series_count`) aparece dos veces, como "Límite (Viendo)" y como "Límite Simultáneo (Viendo)". Es el mismo campo. → 7.7. **Aplicado en la 7.7a1** (D6: un solo campo, «Obras a la vez» / «Series a la vez»), verificado en Registro Dev; producción pendiente.
- O8 (prueba 7.5, visual): en Pendiente, el "+" del botón de agregar queda más abajo del centro. → 7.5b. **Cerrada en la 7.5b2a** (`fa49659`: ícono `plus` centrado; ver Decisiones de la 7.5b2). Verificada en el celular.
- O9 (prueba 7.5, visual): en el formulario de Pendiente, el texto de las chips de franquicia ("Otros", "Marvel") queda más arriba del centro. → 7.5b1. **Cerrada en la 7.5b1** (las chips de franquicia se quitaron; las de etiquetas centran el texto vertical y horizontalmente, sin el relleno de fuente de Android). Verificada en el celular.
- O10 (prueba 7.5). Selector "De Pendiente" dinámico, en video y en lectura:
  - orden ascendente o descendente por año y por fecha de registro;
  - filtro por año, con un selector de los años que existen;
  - búsqueda por nombre;
  - filtro por tipo (Serie / Anime), con el tipo elegido desde el inicio;
  - filtro por franquicia o etiqueta (desde la 7.5b1, por etiqueta).

  Con la búsqueda, `PendientePicker` tiene un campo de texto: en la 7.5b2 pasa a `HojaConTeclado` (regla de la 7.5b1: ningún `Modal` con campos). → 7.5b2. **Cerrada en la 7.5b2b** (`d1f0cb8`: F5, F11–F14; ver Decisiones de la 7.5b2). Verificada en el celular.
- O11 (prueba 7.5). Franquicias / etiquetas por sección (Películas, Series, Anime, Lectura), creadas por el usuario.

  [OK] (2026-11-23)
  - Un título puede tener **varias etiquetas o ninguna** (por ejemplo Shounen + Isekai).
  - Se empieza **sin etiquetas**: se quitan Marvel y DC Comics fijas.
  - El usuario las crea desde la app, por sección. Al crear o editar un título se ofrecen las de su sección y se sugieren las de las otras secciones.
  - Los filtros usan las etiquetas creadas en cada sección.

  ~~[PROPUESTA] Modelo de dos tablas (etiquetas y relación título–etiqueta).~~ Reemplazada por el modelo A (E2, Decisiones de la 7.5b1). El nombre "Etiqueta" quedó [OK] (E4).

  ~~[PENDIENTE] Qué pasa con `backlog.franchise`.~~ Resuelto por E3 (columna heredada).

  → 7.5b1 (ver Decisiones de la 7.5b1). **Cerrada en la 7.5b1.**
- O12 (prueba 7.5). Pendiente más compacto: la cabecera ocupa mucho espacio.
  - tipos con íconos en una fila fija, sin desplazamiento horizontal;
  - etiquetas en un filtro desplegable;
  - estado (Pendiente / Mirando / Terminado / Total) que también cambie deslizando, sin depender solo del botón;
  - formulario y filtros mejorados.

  Adelanta, solo para Pendiente, parte del rediseño que iba después de la 7.11. → 7.5b2. **Cerrada en la 7.5b2a** (`fa49659`; ver Decisiones de la 7.5b2). Verificada en el celular.
- O13 (prueba 7.5). Lectura (7.7):
  - el ritmo pasa a dos modos en el formulario, "N capítulos por día" o "1 capítulo cada N días", sin números negativos en la pantalla;
  - la agrupación K ya estaba decidida en el diseño;

  [OK] (2026-11-23)
  - Cada obra usa la agrupación K de la categoría o se lee **"completa"** (seguida, en un solo bloque).
  - "Completa" se ofrece solo si el total de capítulos de la obra es mayor que K.
  - Los capítulos que pasan de la meta del día cuentan como adelanto; la meta no cambia.
  - No hay número propio por obra (se puede agregar más adelante).
  - Ejemplo: categoría con K = 3, con Batman (categoría), Saga de 4 capítulos (completa) y Spider-Man (categoría) → Batman 1–3, Saga 1–4, Spider-Man 1–3, Batman 4–6…

  El ritmo en dos modos **se aplicó en la 7.7a1** (D4), verificado en Registro Dev; producción pendiente. K y la obra «completa» → 7.7a2 (D7–D10).
- O14 (prueba 7.5). Películas con ritmo. → 7.7b, antes de la 7.9 y la 7.11.

  [OK] (2026-11-23)
  - Películas con ritmo, con **una sola categoría de Películas**.
  - Cada película muestra sus etiquetas (O11) y se puede filtrar por ellas.
  - Reemplaza la decisión de Alcance "Películas no se conectan con nada".

  **Aplicado en la 7.7b1** (D1–D12 y P1–P13, Decisiones de la 7.7b; aplicado y verificado en Registro Dev, 1.4.16 / vc 30; producción pendiente). **Completado en la 7.7b2** con el ritmo «N por semana» (lunes a domingo), el atraso por semanas cerradas y «Esta semana: X de N» (D1–D8 y P1–P12, Decisiones de la 7.7b2; `b40c3c9`, app 1.4.17 / vc 31; **aplicado y verificado en Registro Dev el 2026-12-07; producción pendiente**). **O14 queda aplicado completo** (7.7b1 + 7.7b2). La propuesta original, conservada como historia:

  [PROPUESTA, reemplazada por las Decisiones de la 7.7b] (para el plan de la 7.7b)
  - **Categoría:** de tipo Películas, sin límite. Contiene sola todas las películas en estado Pendiente, con los filtros de Pendiente.
  - **Ritmo:** "N películas por semana" (lunes a domingo) o "N por día". El atraso se calcula por semanas cerradas, y aparte se muestra "esta semana: X de N". Con pausas e historial de ritmo.
  - **Estados:** "Empezar" la pasa a Mirando (puede haber varias a la vez). "Vista" la pasa a Terminado y cuenta para el ritmo; también se puede marcar directamente.
  - **Por dentro:** cada película empezada o vista crea una serie vinculada de 1 unidad. Así reutiliza el vínculo, el historial, el ritmo, "Hoy te toca" y las notificaciones.
  - **Esquema:** migración para el tipo nuevo de categoría y para el ritmo semanal.
- C1–C3 y D1–D2 (pruebas de la 7.5b1): título completo en Pendiente, el teclado tapaba campos (gestión de etiquetas, formulario de categorías) y el alto y el borde inferior de la hoja de etiquetas. **Cerradas en las correcciones de la 7.5b1** (`a0a4cfc` y `78d8755`; reglas de `HojaConTeclado`, `HojasHost` y `alturaHoja` en DECISIONES.md, Interfaz).
- O20 (prueba de la 7.8a, Registro Dev 1.4.18): el botón «Buscar en internet» pasa a ser un ícono (lupa) y se mejora el diseño del panel de búsqueda. → 7.8c (solo interfaz; sin cambiar la lógica de la búsqueda).
- O18 (prueba de la corrección O17, Registro Dev 1.4.10): la primera vez que se abre la grilla de progreso, la tarjeta pasa del alto de la pantalla (pegada a la barra de estado, cortada abajo), sin barra de desplazamiento, y la última temporada no se alcanza; desde la segunda apertura queda bien. Atrás no cerraba la grilla. **Cerrada en la corrección 2 de la 7.6b** (alto de `alturaHoja`, anclada arriba, `onRequestClose`; `4331f6f`, 1.4.11 / vc 25, verificada en Registro Dev y producción el 2026-11-29).
- O19 (misma prueba): en la tarjeta de lectura los cinco controles (↑ ↓ ⏸ ✏️ 🗑️) iban arriba a la derecha, al lado del título, que quedaba en una columna angosta y muy alta. **Cerrada en la corrección 2 de la 7.6b:** la misma estructura que la tarjeta de video (`4331f6f`, 1.4.11 / vc 25, verificada en Registro Dev y producción).
- O17 (prueba de la 7.6b): agregar capítulos a una temporada ya vista (antes del puntero) no deja «Continuar» (correcto por P9), pero destapa que el formulario dejaba cambiar temporadas pasadas: capítulos agregados antes del puntero se pintaban vistos sin historial (y cambiaba el %), y quitar capítulos vistos dejaba historial de capítulos inexistentes. **Cerrada en la 7.6b** (H20–H23, Decisiones de la 7.6; `bee5aea`, 1.4.10 / vc 24 en Dev; en producción con la 1.4.11 / vc 25, verificada el 2026-11-29).
- O16 (plan de la 7.6a, P10): las etiquetas del Registro usan «T{s} - E{e}» en video (la grilla y los textos nuevos dicen «T · C») y «Tomo {e} (Parte {s})» en lectura; con T0 / C0 se ven «T0 - E0» y «Tomo 0 (Parte 0)». No cambian en la 7.6 (tampoco en la 7.6c). → subfase de pulido o rediseño.
- C4 (prueba 7.5b2a): con navegación por gestos, deslizar desde el borde de la pantalla dispara el gesto Atrás de Android y la app sale de Pendiente al inicio. Desde el centro, el paginador funciona.
  - **No se corrige:** se acepta como comportamiento del sistema. Evitarlo exigiría `setSystemGestureExclusionRects` con un módulo nativo (contra F3), y Android limita la exclusión a 200 dp por borde.
  - Si molesta en el uso diario, se revisa en el rediseño completo.
- O15 (prueba 7.5b1).

  [OK] (2026-11-25)
  - Dentro de una categoría, de video y de lectura, los títulos se ven **completos**: en la lista de series u obras, en el título del detalle y en las filas del Registro de capítulos o tomos.
  - El nombre de la categoría **no** cambia: sigue con elipsis, 2 líneas en la cabecera y en la lista de categorías.

  → 7.5b2. **Cerrada en la 7.5b2b** (`d1f0cb8`, F10; verificada en el celular):
  - **Sin límite de líneas:**
    - las filas de series y obras (`SeriesDetailScreen`, `ReadingDetailScreen`);
    - el título del detalle (las dos grillas; en la de lectura, los botones quedan arriba, P5);
    - las filas de los dos Registros.
  - **Siguen en 2 líneas:** las cabeceras con el nombre de la categoría (detalle y Registros) y la lista de categorías.

## Ideas nuevas [OK] (aceptadas por el usuario el 2026-11-18, todas con un diseño visual mejorado)
- I1 "Hoy te toca" en el inicio: lo que toca ver y leer hoy en todas las categorías, para marcar con un toque. → 7.9.
- I2 Fecha estimada de fin por serie y por categoría según el ritmo actual. → 7.9.
- I3 Progreso con portada: barra de % visto y "T3 · C5 de 22". → 7.8.
- I4 Rachas y mapa de calor del historial. → 7.10.
- I5 Recordatorio diario local (notificación) si no se cumplió la cuota; funciona sin internet; suma un módulo nativo. → subfase propia (7.11).
- I6 Deslizar para marcar visto en el Registro, con "Deshacer". → 7.6. **Cerrada en la 7.6c** (H11–H15, H24–H28; `2b1703d`, 1.4.12 / vc 26, verificada en Registro Dev y en producción el 2026-11-29).
- [OK] Dirección visual: antes de las subfases con mucha interfaz (7.5 en adelante), maquetas de las pantallas clave para elegir el estilo; después se aplica como tema común. El usuario eligió la dirección A "Hueso y petróleo" (ver Dirección visual A). **Aplicada como base en la dirección visual.**

## Dirección visual A "Hueso y petróleo" [OK] (aplicada el 2026-11-22, `c8eb200`)
- **Decisión del usuario (2026-11-22):** esta subfase aplicó solo la base visual (tema A, tipografía, hojas, nombres largos). El rediseño completo de las pantallas se hace al final, después de que toda la lógica esté terminada (después de la 7.11). 'Hoy te toca' sigue en la 7.9.
- **Tokens** (`src/contexts/ThemeContext.js`, única fuente de colores; `scripts/probar-tema.mjs` verifica los contrastes):

  | Token | Claro | Oscuro | Uso |
  |---|---|---|---|
  | `bg` | `#F6F1E8` | `#181614` | fondo de pantalla (hueso, O5) |
  | `surface` | `#FFFDF8` | `#221F1C` | tarjetas, cabeceras, hojas |
  | `raised` | `#EFE8DC` | `#2D2925` | campos, chips inactivos, botón secundario |
  | `ink` / `muted` | `#24211D` / `#6B6359` | `#F1EBE2` / `#B3A899` | texto / texto secundario |
  | `line` / `lineStrong` | `#E3D9CA` / `#8C8275` | `#3A352F` / `#807769` | separadores decorativos / bordes de campos (≥ 3:1) |
  | `accent` / `onAccent` / `soft` | `#1F6B73` / `#FFFFFF` / `#DCEBEA` | `#62B5BC` / `#0D2325` / `#1D3436` | petróleo: acción principal, texto sobre ella, fondo suave |
  | `aheadFg`/`Bg` | `#1D5FA8` / `#E1EBF7` | `#93BEF2` / `#1B2C42` | adelanto |
  | `behindFg`/`Bg` | `#9A4A00` / `#FAE3CD` | `#F2A866` / `#3B2716` | atraso |
  | `okFg`/`Bg` | `#4F4A44` / `#EAE4DA` | `#CFC7BC` / `#2F2B27` | al día |
  | `danger` / `onDanger` | `#9A4A00` / `#FFFFFF` | `#F2A866` / `#24211D` | botón destructivo |
  | `overlay` · `shadow` | `rgba(36,33,29,0.48)` · `#24211D` | `rgba(0,0,0,0.60)` · `#000000` | fondo de hojas y modales · sombras |
  | `money.ingreso/gasto/deuda` | `#2E6B34` / `#B3261E` / `#7A3E9D` | `#7CC48A` / `#F2948C` / `#C9A2E6` | Dinero, Estadísticas |
  | `tones.*` (fg/bg) | verde, azul, morado, naranja, rojo, pizarra | ídem | colores de identidad (módulos de Inicio, tipos y estados, crédito/débito, turnos) |

- **Contraste:** ≥ 4.5 de todo texto sobre `bg` y `surface` y de cada par fg/bg; ≥ 3 de `lineStrong` y del texto destructivo. `line` es decorativo.
- **Tipografía:** Plus Jakarta Sans 400/500/600/700, embebida, una familia por peso (`AppText`). Radios: 18 (base), 11 (pequeño) y 24 (hoja).
- **Hojas (O6):** `confirm` (variantes primaria / secundaria / destructiva / cancelar; Atrás y el fondo cancelan, y una hoja de solo "OK" se cierra igual que con OK), `informar` (hoja con "OK") y `avisar` (aviso de hasta 2 líneas, que se muestra después de cerrar el formulario modal).
- **Nombres largos:** 2 líneas en filas y tarjetas; 3 en el título del detalle; 2 en la categoría de una cabecera; 1 con elipsis en subtítulos, metadatos y títulos de hoja o aviso; los mensajes de las hojas, completos. Contenedor con `flex: 1` y `minWidth: 0`; chips, contadores y botones con `flexShrink: 0`.

## Decisiones de la 7.5c [OK] (respaldos robustos, B3 + B4; 2026-11-28; plan aprobado con los ajustes 1–3 y P1–P5; aplicadas: `db57e9f`, 1.4.7 / vc 21, verificadas en producción con el respaldo de control `181553`)
Diagnóstico de B4 afinado por el usuario: las limpiezas que no terminaron (tras los respaldos de las 08:07:25, 12:57:04 y 13:02:15) coinciden con la app pasando a segundo plano justo después (compartir y salir a la PC, o instalar un APK); la de las 16:14:24 terminó porque el usuario se quedó en la app. La limpieza se lanzaba después de las hojas de compartir y sin esperarla. Sin esquema, SQL ni migraciones; el respaldo nunca escribe en la BD principal.
- [OK] **G1. La limpieza corre en primer plano y se pone al día.**
  1. Orden: copia `.db` → JSON → **limpieza (esperada)** → hojas de compartir → «Respaldo listo». Protege el sello recién creado. La espera tiene un techo de unos **20 s** (ajuste 2): si se pasa, se comparte igual y la limpieza sigue en segundo plano dentro del bloqueo.
  2. `sync_meta.backup_cleanup_pending` se pone **al empezar** la limpieza (P2) y se quita al terminar, junto con `backup_cleanup_last_at` y el resumen.
  3. Con la marca puesta, la limpieza corre **una vez** al abrir la app y al volver a primer plano, en segundo plano de JS, nunca superpuesta a un respaldo ni a otra limpieza; es idempotente. Un listener propio de `AppState` en `App.js`, solo con la BD lista y quitado al desmontar (P3).
  4. La limpieza inicial de la 6.7 (`backup_cleanup_first_at`) no cambia.
- [OK] **G2. Respaldo que falla a mitad:** se borran **solo** los archivos de ese intento (la copia `.db`, el `.json` a medias y la copia parcial de un VACUUM fallido, P4), con las guardas de la 6.7 (nombre exacto con el sello usado, ruta exacta `respaldos/<nombre>`, nunca la BD principal). Se relanza el error original («No se pudo generar el respaldo»), también si falla el borrado.
- [OK] **G3. Sellos incompletos** (cambia una regla [OK] de la 6.7; decisión del usuario, anotada en DECISIONES.md): un sello con un solo archivo, no protegido y más viejo que el par completo más reciente, se borra **sin abrirlo** y **no ocupa** puesto. El más nuevo que el último par completo sigue como antes. Todo lo demás de la 6.7 queda igual.
- [OK] **G4. Sin choque con la sync:** `PRAGMA busy_timeout = 5000` en las conexiones del respaldo (también desde `DatabaseErrorScreen`) y en la principal (ajuste 1: sin él, una confirmación de la principal mientras el respaldo lee fallaría con SQLITE_BUSY). El respaldo manual retiene la cola de escrituras (`enqueue`, mecanismo (a), sin tocar `engine.ts`) mientras genera la copia y el JSON, unos 0,5 s, con un tope de 30 s (P1). Sin WAL.
- [OK] **G5. Limpieza que deja rastro y no se cuelga:** `backup_cleanup_started_at`; tiempo límite de 10 s por archivo (`Promise.race`: no verificado, decide la cabecera, `timedOut` en el resumen); bloqueo de respaldos para que nunca corran dos limpiezas a la vez ni una limpieza junto con un respaldo. Una conexión nativa colgada a una copia no bloquea la BD principal, ni el siguiente respaldo, ni la siguiente limpieza (expo-sqlite: `Dispatchers.IO`, un manejador por conexión, bloqueos por archivo).
- [OK] **Ajuste 3. Orden de los bloqueos:** siempre `bloqueoRespaldos.exclusivo` y después `enqueue`, nunca al revés.
- [OK] **G6 (B3). Botón «Respaldar datos»:** guarda con `useRef`; desactivado desde el primer toque hasta el final, con «Generando respaldo… no salgas de la app» y, durante las hojas de compartir, «Compartiendo respaldo…» (P5). Igual en `DatabaseErrorScreen`.

## Decisiones de la 7.6 [OK] (2026-11-28; la 7.6 son tres subfases, cada una con su APK: 7.6a punto de inicio, 7.6b Continuar / Volver a ver, 7.6c deslizar con Deshacer; plan de la 7.6a aprobado con 4 ajustes y P1–P9; 7.6a aplicada: `dcca95f`, 1.4.8 / vc 22, verificada en producción el 2026-11-29; plan de la 7.6b aprobado el 2026-11-29 con 4 ajustes, P1–P10 y H16–H19; 7.6b aplicada: `a81e722` (1.4.9 / vc 23, solo Dev), la corrección O17 (H20–H23, `bee5aea`, 1.4.10 / vc 24, solo Dev) y la corrección 2 (visual, O18 y O19, `4331f6f`, 1.4.11 / vc 25), verificada en producción el 2026-11-29; plan de la 7.6c aprobado el 2026-11-29 con P1–P8 y 2 ajustes, H24–H28; 7.6c aplicada: `2b1703d`, 1.4.12 / vc 26, verificada en producción el 2026-11-29. **La 7.6 está cerrada completa**)
- [OK] **H0.** Las tres subfases valen para video y lectura: un solo motor (`src/entertainment/`) y el mismo componente en las dos pantallas. En lectura, temporada = parte y capítulo = tomo (los textos son de cada pantalla).
- [OK] **H1 (7.6a).** Capítulo 0: una marca por temporada (`seasons.has_episode_zero`, migración Supabase 8 + local 9). Temporada 0: una fila de `seasons` con `season_number = 0`, con la opción «Temporada 0 (especiales)» / «Parte 0 (especiales)» en el formulario. Orden T0 → T1 → T2…; en cada temporada, C0 → C1 → C2… No había CHECK numéricos que ampliar. **Toda temporada, también la T0, necesita al menos el capítulo 1** (O4, `temporadaVacia`): no hay temporadas con solo el C0.
- [OK] **H2 (7.6a).** El punto de inicio se elige en un panel DENTRO del mismo formulario (`src/components/PuntoInicio.js`, sin hoja encima de otra, como F11): la fila «Empieza en T1 · C1» despliega chips de temporada y una grilla de capítulos, sin teclado. Reemplaza «Progreso Actual». Por defecto T1 C1. Atrás cierra primero el panel (pila `hojasAbiertas`).
  - **Desvío en la implementación (sin `inicioElegido`):** el plan preveía un estado "el usuario eligió el inicio". No se agregó, porque sumaba un setter de `useState` a las funciones que extraen los arneses de prueba (`handleEdit`, `handleSave`) y los rompía. La regla equivalente (`startAfterStructureChange`, `seriesDetail.ts`):
    - con el inicio libre (sin vistos), si el inicio elegido deja de existir al cambiar las temporadas (se quita la T0, el capítulo 0 o capítulos), el panel pasa al inicio por defecto y la fila «Empieza en» muestra el valor nuevo; si sigue existiendo, no cambia;
    - con el inicio bloqueado (con vistos), el panel nunca cambia el inicio: quitar su temporada o capítulo da `inicioBloqueado` al guardar;
    - `handleSave` sigue validando `inicioInexistente` como defensa.
- [OK] **H3 (7.6a).** Los capítulos anteriores al punto de inicio no cuentan: en la grilla se ven atenuados y el % de la tarjeta se calcula desde el inicio. El inicio de la vuelta actual se guarda en `initial_season` / `initial_episode` (cambia su significado; DECISIONES.md).
- [OK] **H4 (7.6a).** El punto de inicio solo se edita mientras la serie no tenga vistos (`watched_count = 0`). Con vistos se muestra de solo lectura y el puntero se mueve con la grilla.
  - **Nota para la 7.6b:** `startLocked = watched_count > 0` bloquearía el inicio después de «Volver a ver», por el historial de la vuelta anterior (H7 conserva todo). La 7.6b decide si el bloqueo debe depender solo de la vuelta actual. En la 7.6a no cambia nada. **Cerrada por H16** (7.6b).
- [OK] **H5 (→ 7.6b).** Botón «Reanudar» en las tarjetas de En espera y Terminado → hoja con «Continuar» / «Volver a ver» / «Cancelar». Reconcilia «Reanudar» (Estados de la serie) con O3.
- [OK] **H6 (→ 7.6b).** «Continuar» sin capítulos nuevos: aviso «No hay capítulos nuevos» con un botón «Editar serie»; después de guardar se vuelve a tocar «Continuar».
- [OK] **H7 (→ 7.6b).** «Volver a ver» conserva todo el historial: la nueva vuelta suma filas y el ritmo cuenta las dos.
- [OK] **H8 (→ 7.6b).** «Continuar» → Mirando; «Volver a ver» → Nueva (con el selector de H2). Las dos van al final de la vuelta en curso como una nueva: `interleave_offset = r0 − vistos`, `sort_order = MAX + 1`.
- [OK] **H9 (→ 7.6b).** Con el límite de activas lleno, «Límite Alcanzado» antes de abrir la hoja.
- [OK] **H10 (7.6a + 7.6b).** «Reiniciar» vuelve al inicio de la vuelta actual (`initial_*`), sin selector → 7.6a. Queda solo para las series en Viendo; en En espera y Terminado lo reemplaza «Reanudar» → 7.6b.
- [OK] **H11 (→ 7.6c).** Deslizar marca UN capítulo, solo el primero pendiente de su serie; los demás vuelven con «Orden incorrecto».
- [OK] **H12 (→ 7.6c).** Hacia la derecha, con fondo verde y ✓, solo en la pestaña Pendientes; el botón ✓ se queda.
- [OK] **H13 (→ 7.6c).** Aviso con «Deshacer» ~6 s; solo lo último; restaura fila, puntero y estado (también Nueva); vale también para el ✓. El ✓ y el deslizar usan el camino transaccional (`markEpisodesWatched` / `unmarkEpisodes`).
- [OK] **H14 (→ 7.6c).** En el último capítulo sale la hoja En espera / Terminado; Cancelar devuelve la fila; Deshacer restaura también el estado.
- [OK] **H15 (→ 7.6c).** Técnica: PanResponder + Animated de RN, sin dependencias nuevas, como excepción acotada a la fila deslizable (la prohibición de F3 sigue para el paginador).

**Respuestas del plan de la 7.6a (P1–P10):**
- [OK] **P1.** `has_episode_zero integer NOT NULL DEFAULT 0` (0/1) en los dos lados; CHECK `in (0, 1)` solo en Postgres; tipo de mapeo nuevo `'flag'` (NULL o ausente → 0; otro valor → error de mapeo).
- [OK] **P2.** `episode_count` conserva su significado (capítulos 1..N); el C0 es un capítulo extra (N + 1).
- [OK] **P3.** Tocar un capítulo anterior al inicio no cambia nada y muestra «Ese capítulo está antes del inicio (T{s} · C{e}) y no cuenta.» (lectura: «Ese tomo… (Parte {s} · Tomo {e})…»). Con `informar()`, no con un aviso: la grilla es un Modal nativo y taparía el aviso (ajuste 1 de la aprobación).
- [OK] **P4.** El % de En espera cuenta el capítulo del puntero (es el último visto); antes no llegaba al 100 %. Cambio declarado.
- [OK] **P5.** La tarjeta de lectura muestra el «% desde el inicio (vistos/total)», como video; «Total Tomos» mostraba siempre 0 (ninguna consulta traía `total_episodes`).
- [OK] **P6.** «− Temporada» quita la última numerada, nunca la T0 (se quita con su opción); siempre queda al menos una numerada.
- [OK] **P7.** «Reiniciar» sigue dejando el estado en Mirando (H10 solo cambia el destino); se reconsidera en la 7.6b.
- [OK] **P8.** Editar sin vistos escribe `current_* = initial_* = inicio`; con vistos no escribe ni `current_*` ni `initial_*` (antes el formulario pisaba el puntero). Cambio declarado.
- [OK] **P9.** Sin T0 ni C0, un 0 en el puntero o el inicio (y NULL) se toma como 1, igual que el antiguo `|| 1`: el motor da exactamente lo mismo que antes (probar-fase7-3: 0 diferencias con 241c26e).
- [OK] **P10.** Las etiquetas del Registro («T0 - E0», «Tomo 0 (Parte 0)») no cambian en la 7.6 → O16.

**Decisiones nuevas de la 7.6b (2026-11-29):**
- [OK] **H16 (cierra la nota de `startLocked`).** El inicio se puede cambiar mientras la serie no tenga vistos O siga en Nueva (sin vistos en la vuelta actual): `startLocked = watched_count > 0 && status !== 'Nueva'`. Para una serie nueva da lo mismo que la regla de la 7.6a. Sin esquema.
- [OK] **H17.** «Continuar» con capítulos nuevos reanuda directo, sin confirmación, y muestra un aviso breve: «Sigue en T{s} · C{e}» (lectura: «Sigue en Parte {s} · Tomo {e}»).
- [OK] **H18.** Después de «Continuar» o «Volver a ver», la pantalla pasa a la pestaña Viendo.
- [OK] **H19.** La hoja de «Volver a ver»: `HojaConTeclado` (por la pila de Atrás) con el título de la serie (completo, O15), el panel «Empieza en» de la 7.6a desplegado en el inicio por defecto (T1 C1 o el primero válido), la nota fija «Lo visto antes se conserva y sigue contando para el ritmo.» y los botones «Volver a ver» / «Cancelar». Atrás pliega el panel si está desplegado y después cierra la hoja, sin cambiar nada. (`src/components/HojaVolverAVer.js`.)

**Respuestas del plan de la 7.6b (P1–P10) y ajustes de la aprobación:**
- [OK] **P1.** Sin otras series en la cola (`currentRound` = null), «Continuar» y «Volver a ver» no cambian `interleave_offset` (sí `sort_order` = MAX + 1): el orden es relativo, así que cualquier offset da la misma cola; el mismo criterio que E3.
- [OK] **P2.** Tocar hacia adelante en la grilla una serie En espera o Terminado que queda en Mirando se trata como «Continuar»: el límite de activas (H9, con `informar`, porque la grilla es un Modal nativo) antes de marcar, y la colocación H8 calculada después de las marcas (`offset = r0(otras) − (vistos + marcados)`, `sort_order` = MAX + 1), en el mismo `mutate` de `markEpisodesWatched`. Si llega al último y se elige En espera o Terminado, no se coloca.
- [OK] **P3.** Desmarcar una serie cerrada (✕ del Registro y grilla hacia atrás) la deja en Mirando sin colocación: es una corrección o un deshacer, y el offset viejo le devuelve su lugar anterior. **Límites aceptados (ajuste 3):** no chequea el límite de activas (puede superarlo) y, si estuvo cerrada mucho tiempo, su offset viejo la pone al principio de la cola; se acepta porque la 7.6c necesita que «Deshacer» restaure el estado exacto.
- [OK] **P4.** La ✕ del Registro solo desmarca un capítulo de la vuelta actual (entre el inicio y el último visto: el puntero en una serie cerrada, el anterior al puntero en una abierta). Uno de una vuelta anterior no cambia nada y muestra «Vuelta anterior» / «Ese capítulo es de una vuelta anterior y se conserva.» (lectura: «Ese tomo…»). Ya pasaba desde la 7.4a con «Reiniciar»; con H7 pasaría en cada «Volver a ver». Sin la serie en la lista (pausada), sin guarda.
- [OK] **P5.** Textos de lectura: «Volver a leer», «Lo leído antes se conserva y sigue contando para el ritmo.», «No hay tomos nuevos» y «Editar obra».
- [OK] **P6.** El panel de H19 abre desplegado: `PuntoInicio` recibe la prop opcional `abiertoInicial` (por defecto `false`; el formulario no cambia).
- [OK] **P7.** Aviso de H17: título «Sigue en …», mensaje = el nombre de la serie. «Volver a ver» sin aviso (H18 ya lo dice).
- [OK] **P8.** Una sola mutación `resumeSeries(seriesId, { mode, pointer, interleaveOffset })`; el repositorio comprueba en la transacción que la serie siga En espera o Terminado (si no, falla sin escribir → «No se pudo reanudar») y calcula `sort_order` = MAX + 1 (R9).
- [OK] **P9.** «Continuar» toma el puntero de una serie cerrada como el último visto (como la grilla); los capítulos agregados antes del puntero (un C0 o una T0 nuevos) no son nuevos.
- [OK] **P10.** «Continuar» y «Volver a ver» no tocan `cycle_offset` ni `last_watched_at`; «Volver a ver» no escribe historial.
- [OK] **Ajuste 1.** Guarda `useRef` contra el doble toque en `handleResume`: mientras el flujo está abierto (hoja H5, H6 o H19, o la escritura) otro toque no hace nada; nunca «No se pudo reanudar» tras una reanudación exitosa.
- [OK] **Ajuste 2.** En Terminado, la grilla pinta visto hasta el puntero (el último visto) y pendiente lo que va después, y el % se cuenta como En espera: una serie Terminado 1×3 editada a 1×4 muestra C4 pendiente y 75 % (3/4) antes de «Continuar» (antes, todo visto y 100 %). Con la serie en el último capítulo da lo mismo que antes.
- [OK] **Ajuste 4.** Justo después de «Volver a ver», la ✕ de la primera fila del Registro (el último capítulo de la vuelta anterior) da «Vuelta anterior» y no cambia nada.

**Corrección O17 de la 7.6b (2026-11-29): no se editan temporadas ya vistas.** Plan aprobado con P1–P8, C-a y C-b; app 1.4.10 / vc 24.
- [OK] **H20 (cuándo).** Es una corrección de la 7.6b: APK 1.4.10 / versionCode 24, probado en Registro Dev; producción recibe directamente la 1.4.10 (la 1.4.9 queda solo en Dev, como la 1.4.0 de la 7.5).
- [OK] **H21 (la regla).** Vale para series CON vistos (`watched_count > 0`), en cualquier estado (Nueva tras «Volver a ver», Mirando, Pausado, En espera, Terminado), en video y lectura. Se calcula con la serie guardada (su puntero `current_*` y su estructura), no con lo que se va escribiendo en el formulario.
  - Temporadas ANTERIORES a la del puntero: bloqueadas (sus capítulos, su capítulo 0, quitarlas).
  - Temporada DEL puntero: se puede aumentar; se puede bajar solo hasta el capítulo del puntero (H23); su capítulo 0 queda bloqueado.
  - Temporadas POSTERIORES y nuevas: libres, siempre con al menos 1 capítulo (O4).
  - Temporada 0: la misma regla por su número. Con vistos no se agrega ni se quita; con el puntero EN la T0, su número de capítulos sigue la regla de la temporada del puntero.
  - «− Temporada» no puede quitar una temporada bloqueada ni la del puntero.
  - Sin vistos, todo libre, como antes.
  - En Nueva tras «Volver a ver» (H16) el puntero es el inicio de la vuelta: las temporadas anteriores a la suya quedan bloqueadas.
- [OK] **H22 (cómo se ve).** Los campos bloqueados se muestran sin teclado (`TextInput` con `editable={false}`) con la marca «Vista» («Leída» en lectura, P5); la chip «Capítulo 0» / «Tomo 0» y la opción «Temporada 0 (especiales)» / «Parte 0 (especiales) · Leída» bloqueadas, deshabilitadas y con su marca; la temporada del puntero muestra «mín. N». Al guardar, el motor valida lo mismo como defensa:
  - temporada bloqueada cambiada o quitada: «No puedes cambiar temporadas que ya viste.» (lectura: «No puedes cambiar partes que ya leíste.»);
  - temporada del puntero por debajo del mínimo: «La temporada T{s} no puede tener menos de {e} capítulos (vas en T{s} · C{e}).» (lectura: «La parte {s} no puede tener menos de {e} tomos (vas en Parte {s} · Tomo {e}).»).
- [OK] **H23 (el mínimo).** El mínimo de la temporada del puntero es el capítulo del puntero: el capítulo actual siempre sigue existiendo y nunca hay que mover el puntero. En una serie abierta el puntero es el siguiente a ver; en una cerrada, el último visto: la regla es la misma.
- [OK] **P1.** Los bloqueos se calculan con la serie guardada tal como está en la lista de la pantalla al dibujar (como `startLocked`), sin estado nuevo: una foto al abrir sumaba un setter a `handleEdit`, que extraen los arneses. Si una sync cambia la serie con el formulario abierto, siguen la versión guardada más nueva.
- [OK] **P2.** Una serie con vistos sin filas de temporada (el modelo de 999, R15) queda sin bloqueos, como antes (`punteroInexistente` sigue defendiendo); con la regla, el formulario quedaría trabado. No había ninguna en los datos.
- [OK] **P3.** Cambiar el capítulo 0 de la temporada del puntero, o quitarla, da `temporadaVista`; `temporadaMinimo` es solo un número de capítulos por debajo del mínimo.
- [OK] **P4.** «− Temporada» / «− Parte» sobre una temporada bloqueada o la del puntero: el botón sigue visible y muestra `informar('Aviso', …)` con el texto de `temporadaVista`, sin quitar nada.
- [OK] **P5.** En lectura la marca es «Leída» y el texto «No puedes cambiar partes que ya leíste.».
- [OK] **P6.** «Vista» / «Leída» y «mín. N» van como texto corto al final de la fila; la chip bloqueada conserva su texto, atenuada y con `accessibilityState.disabled`.
- [OK] **P7.** Sin defensa en el repositorio: la regla vive en el motor (`validateSeriesForm`) y en la interfaz; `updateSeriesWithSeasons` y la sync no cambian (el mismo criterio que H4).
- [OK] **P8.** El motor es `src/entertainment/structureLocks.ts` (puro, reexportado por `seriesDetail.ts`): `structureLocks`, `seasonEditState`, `episodeZeroLocked`, `seasonZeroLocked`, `canRemoveLastSeason` y `checkStructureLocks`. `formStartContext` devuelve los bloqueos en `locks`.
- **Orden de los errores de `validateSeriesForm`:** `nombre` → `temporadaVista` → `temporadaMinimo` → `temporadaVacia` → `unidades` → `inicioInexistente` / `inicioBloqueado` / `punteroInexistente`. El mínimo va antes de `temporadaVacia` para que un campo vaciado muestre el mínimo; los códigos de la 7.6a quedan como defensa ante datos raros (para una serie con vistos fuera de Nueva ya no se alcanzan desde la interfaz). Cambio declarado: quitar el C0 de la temporada del puntero donde empieza la serie pasa de `inicioBloqueado` a `temporadaVista` (probar-fase7-6a).
- **Límite conocido de H21 + H16 (aceptado):** en una serie en Nueva tras «Volver a ver», mover el inicio hacia atrás (p. ej. de T3 · C1 a T1 · C1) y guardar deja libres en la siguiente edición las temporadas anteriores al inicio viejo, aunque tengan historial de la vuelta anterior. Quitarles capítulos dejaría filas viejas sin su capítulo; no afecta el ritmo ni la grilla.

**Corrección 2 (visual) de la 7.6b (2026-11-29): la grilla al abrirse por primera vez (O18) y la tarjeta de lectura (O19).** Plan aprobado tal como estaba; app 1.4.11 / vc 25 (producción recibe directamente la 1.4.11; la 1.4.9 y la 1.4.10 quedan solo en Dev). Solo visual: sin esquema, SQL, motor, datos ni sync.
- [OK] **O18: la causa.** La grilla es un `Modal` nativo cuya tarjeta medía `flex: 0.9` del tamaño que el Modal cree tener. El Modal se monta en cada apertura y su primer layout usa un tamaño estimado: el alto de la pantalla menos un `statusBarHeight` estático de RN, que recién se inicializa al construirse la primera vista nativa de un Modal. En el primer Modal de la sesión ese alto no coincide con la ventana real, así que la tarjeta se pegaba arriba y se cortaba abajo, y la lista no mostraba la barra de desplazamiento. Desde la segunda apertura el estático ya está inicializado. Además, el Modal no tenía `onRequestClose`, así que Atrás no hacía nada con la grilla abierta.
- [OK] **O18: la solución (se queda en el Modal, cambio mínimo).**
  - La tarjeta toma su alto de `alturaHoja({ ventana, insets })` desde el primer dibujo (`useWindowDimensions` + `useSafeAreaInsets`): anclada arriba con `paddingTop = insets.top + 24` y `height = maxAlto` (85 % de la ventana, sin pasar `ventana − tope − insets.bottom`). Lo que sobre del Modal es solo fondo.
  - La cabecera (título completo, «Reiniciar» y ✕) queda fija y la lista de temporadas ocupa el resto con `flex: 1` y desplazamiento.
  - El Modal recibe `statusBarTranslucent` y `navigationBarTranslucent` (ventana a pantalla completa) y `onRequestClose`, que la cierra con Atrás.
  - Sin cambios en la lógica de la grilla.
  - Moverla a HojasHost no hacía falta y habría cambiado la pila de Atrás y el apilado de las hojas que la grilla abre justo antes de producción.
- [OK] **O19.** La tarjeta de lectura usa la misma estructura y los mismos estilos que la de video, que es la referencia y no cambia:
  - arriba, el título completo y a la derecha solo ✏️ 🗑️;
  - debajo, la fila del badge con ⏸ ↑ ↓ en Viendo o «Reanudar» en En espera / Terminado;
  - después, la descripción y el progreso («Tomo N (Parte M)» y el %).

  La cabecera de la grilla de lectura es la de video.

**Decisiones nuevas de la 7.6c (2026-11-29): deslizar para marcar en el Registro, con «Deshacer» (I6).** Plan aprobado con P1–P8, C-a…C-d y 2 ajustes; app 1.4.12 / vc 26. Valen para video y lectura (H0), junto con H11–H15.
- [OK] **H24 (texto del aviso).** Título «Visto T{s} · C{e}» (lectura: «Leído Parte {s} · Tomo {e}»), mensaje = nombre de la serie u obra, botón «Deshacer».
- [OK] **H25 (validez del Deshacer).** Vale hasta que pasen los ~6 s, se marque otro capítulo (el nuevo reemplaza al anterior y solo el último se puede deshacer) o se salga del Registro. Cambiar entre Pendientes y Vistos no lo cancela.
- [OK] **H26.** La ✕ de la pestaña Vistos (desmarcar) NO ofrece «Deshacer» y no cambia.
- [OK] **H27.** Sin vibración (ni el permiso VIBRATE ni dependencias nuevas).
- [OK] **H28 (umbral).** Al soltar, si se pasó ~35 % del ancho de la fila o hubo un deslizamiento rápido, cuenta como marcado; si no, la fila vuelve a su lugar. El fondo verde con ✓ aparece al deslizar. Mientras se desliza en horizontal la lista no se mueve en vertical, y al revés tampoco. El gesto Atrás desde el borde (C4) se acepta igual que en Pendiente.

**Respuestas del plan de la 7.6c (P1–P8) y ajustes de la aprobación:**
- [OK] **P1.** Deshacer con una mutación nueva, `undoMarkWatched`, exacta y con revalidación (no con `unmarkEpisodes`, que borra «la más reciente» y pone `last_watched_at = 0`). Al marcar, `markEpisodesWatched` devuelve una ficha con la fila creada y el estado de la serie antes y después. Deshacer revalida con `undoCheck` (`src/entertainment/undo.ts`): la serie sigue como la dejó la marca (puntero, estado y `last_watched_at`) y la fila creada es la más reciente viva de su capítulo. Si cuadra, borra solo esa fila y restaura el estado exacto en una escritura (el título vinculado vuelve por D2); si no, no escribe nada. Restaurar `last_watched_at` importa: ordena la cola (`getFullWatchlist`).
- [OK] **P2.** Revalidación que falla: «No se pudo deshacer» / «El capítulo cambió en otra pantalla o con la sincronización. Revisa la lista.» (lectura: «El tomo cambió…»).
- [OK] **P3.** Si falla la marca transaccional: «Error» / «No se pudo marcar» (antes no se avisaba nada), y la fila vuelve a su lugar.
- [OK] **P4.** `onMarkWatched` devuelve si marcó. **En la implementación devuelve la ficha de deshacer (o null)**, y el aviso con «Deshacer» lo muestra el envoltorio `marcarConGuarda` (ajuste 2): así `onMarkWatched` no suma nombres libres y los arneses de 7-2 y 7-4a no cambian.
- [OK] **P5.** Umbrales en `src/components/filaDeslizableReglas.js` (puro): marca si `dx ≥ 0,35·ancho`, o si `vx ≥ 0,8 px/ms` con `dx ≥ 48`; toma el gesto con `dx > 12` y `|dx| > 1,5·|dy|`; solo hacia la derecha.
- [OK] **P6.** El fondo detrás de la fila: verde con un ✓. **En la implementación es `theme.tones.verde`** (bg y fg), porque el par `ok` del tema no es verde (es un neutro); los dos tonos ya pasan las comprobaciones de contraste.
- [OK] **P7.** En las filas que no son la primera de su serie se puede deslizar; al soltar sale «Orden incorrecto» y la fila vuelve (H11).
- [OK] **P8.** El aviso tapa la parte de abajo de la lista durante ~6 s, como cualquier aviso; no se agrega espacio.
- [OK] **Ajuste 1 (doble toque en «Deshacer»).** Al tocar el botón el aviso se cierra en el acto y `deshacerMarca` tiene una guarda `useRef` que ignora una segunda llamada mientras la primera está en curso: nunca sale «No se pudo deshacer» después de un deshacer exitoso.
- [OK] **Ajuste 2 (marcas concurrentes).** Mientras una marca está en curso (escritura + recarga, también con la hoja del último capítulo abierta), toda marca nueva se ignora, por ✓ o deslizando, y la fila deslizada vuelve a su lugar. La guarda va en el envoltorio nuevo `marcarConGuarda`, que usan el ✓ y la fila; `onMarkWatched` no la lleva (la extraen los arneses de 7-2 y 7-4a).
- **Técnica (H15):** `src/components/FilaDeslizable.js` es el único archivo con `PanResponder`. Usa `Animated` con el driver nativo, toma el gesto en las fases de movimiento y de captura, no lo suelta (`onPanResponderTerminationRequest: () => false`), y la pantalla pone `scrollEnabled={false}` a la lista mientras se desliza. Las funciones se leen de una ref actualizada en cada render, así que una recarga de la sync a medio deslizar no deja una función vieja.

## Decisiones de la 7.7 [OK] (2026-11-30; plan de la 7.7a1 aprobado con 8 ajustes y P1–P10; aplicadas en la 7.7a1, app 1.4.13 / vc 27, sin esquema ni SQL; `a3cc3bb`; **verificadas en Registro Dev el 2026-12-01 (pruebas A–J y el respaldo de pruebas); producción pendiente**)
- [OK] **D1.** Lectura (7.7a) se divide en dos: 7.7a1 y 7.7a2; Películas sigue siendo la 7.7b.
  - 7.7a1: capítulos, formulario O13, límite único y textos. Sin esquema, SQL ni migraciones.
  - 7.7a2 (con migración): bloque K y obra «completa».
- [OK] **D2. La obra de lectura es UNA lista de capítulos** (reemplaza la decisión de los tomos; ver Lectura): una fila de `seasons` con `season_number` 1, `episode_count` = total y `has_episode_zero` = «Capítulo 0» (prólogo, opcional). El formulario ya no tiene «Parte 0 (especiales)», «+ Parte» ni «− Parte»: tiene el campo «Capítulos» (placeholder «Total de capítulos»), la chip «Capítulo 0» y el panel «Empieza en» sin chips de temporada. `reading_history` no cambia.
  - **Defensa (estructura vieja):** una obra con varias filas o con la fila 0 (no hay ninguna viva; solo podría llegar de datos viejos) se detecta en el render con `isLegacyReadingStructure` (seriesDetail.ts). El formulario muestra cada sección de solo lectura («Sección N: M capítulos · con capítulo 0») con la nota «Esta obra viene de una versión anterior, con varias secciones: aquí no se cambian sus capítulos.» y guarda las mismas filas que cargó. La grilla titula «Sección N», el panel «Empieza en» muestra las secciones y las etiquetas pasan a «Sección s · Capítulo e». Nunca aparece «Parte» ni «Tomo».
  - **Límite conocido (ajuste 7):** en una obra con estructura vieja, «Continuar» sin capítulos nuevos lleva a «Editar obra», que no permite cambiar su estructura.
- [OK] **D3. «Capítulo 23» en todos lados en lectura** (detalle, grilla, Registro, avisos y errores), desde una sola función: `episodeLabel(ref, true)` («Capítulo e»; estructura vieja «Sección s · Capítulo e»), `readingChapterPhrase` dentro de una frase («capítulo e», «capítulo e de la sección s») y `readingShortRange` en «¿Marcar N capítulos… (3 → 5)?» («1·2 → 2·1» si una punta no es de la sección 1). La rama de video no cambia (las etiquetas del Registro de video siguen en O16).
- [OK] **D4. Ritmo en dos modos** en la categoría de lectura: segmentado «N por día» / «1 cada N días» (≥ 52 de alto), campo N con solo dígitos (máximo 3, teclado numérico, nunca muestra el «-»; cambiar de modo conserva N), al menos 1 día activo y la ayuda «Cuenta solo los días marcados.». Se guarda como siempre en `frequency` con signo (+N / −N); «1 cada 1 día» se guarda como +1 (R11: sin período falso). El modo va en el mismo estado de texto `frequency` («-3», «-» con N vacío, «3»), sin estado nuevo; las funciones puras están en `category.ts` (`ritmoDeTexto`, `textoDeRitmo`, `validateReadingRhythm`, `rhythmBadge`). Errores: «El ritmo es obligatorio: un número entero de 1 o más.» y «Elige al menos un día de lectura.». El historial de ritmo (rhythm.ts) no cambia.
- [OK] **D5. Más de 2000 capítulos de un toque** (video y lectura): `planChapterTap` devuelve `'demasiados'` (sin tocar `queue.ts`: `episodesInRange` devolvió el tope y el último no es el destino) y la pantalla muestra «Demasiados capítulos» / «Son más de 2000 capítulos de una vez. Marca menos, o cambia «Empieza en» al editar la obra.» (en video, «…la serie.») sin escribir nada. Nunca se trunca. Exactamente 2000 sí se marcan, también hacia atrás (el rango de desmarcar llega hasta el siguiente, que no se desmarca: se ajustó en la implementación).
- [OK] **D6. Límite único:** un solo campo, «Obras a la vez» (lectura) / «Series a la vez» (video); se quitó el duplicado «Límite (Viendo)». `validateCategoryForm` no cambia de regla.
- [OK] **Para la 7.7a2** (documentadas en la 7.7a1; **aplicadas en la 7.7a2**, ver abajo):
  - D7: K por defecto 1, rango 1–99;
  - D8: la cola usa la K vigente hoy y un cambio de K rige desde mañana (historial);
  - D9: interruptor «Leer completa (sin alternar)» en la obra, visible solo si el total de capítulos es mayor que K;
  - D10: una obra nueva, que continúa, que se vuelve a leer o que se reanuda de una pausa empieza con un bloque completo, y Reiniciar conserva su lugar.
- [OK] **P1.** Se borraron `handleAddSeason` / `handleRemoveSeason` de lectura; la familia de `probar-fase7-3` queda solo para video.
- [OK] **P2.** Etiqueta corta en «Marcar varios»: solo números («3 → 5»); con estructura vieja, «s·e» en las dos puntas.
- [OK] **P3.** «Ya tiene leídos: el inicio no se puede cambiar.» en lectura (prop `textoBloqueado` de `PuntoInicio`; en video, el texto de siempre).
- [OK] **P4.** `temporadaVista` según el contexto: «No puedes cambiar el capítulo 0: ya hay capítulos leídos.» (una lista) o «No puedes cambiar capítulos que ya leíste.» (estructura vieja).
- [OK] **P5.** El texto de D5 (arriba).
- [OK, cambiada por el ajuste 2] **P6.** En lectura, el error del límite es «El límite de obras a la vez es obligatorio (mínimo 1).»; video sin cambios (cambio declarado en `probar-fase7-4a`).
- [OK] **P7.** Las cabeceras de atraso / adelanto de lectura conservan su forma; solo cambia la unidad («Capítulos»).
- [OK] **P8.** Badge con frecuencia 0 o NULL (categorías viejas): «Sin ritmo»; si no, «N cap./día» o «1 cap. cada N d».
- [OK] **P9.** Orden de los errores al guardar una categoría de lectura: nombre → límite → ritmo → días.
- [OK, cambiada por el ajuste 3] **P10. Corrección C-f, aplicada ya en la 7.7a1** (`backlogUtils.js`): en la rama de lectura con frecuencia positiva (el período de hoy decide los días de atraso; el de mañana, los de adelanto), cada día activo y no pausado resta lo de SU período (n si n > 0; 1/|n| si n < 0, en fracciones exactas). Antes restaba 1 por día: con «3 por día», 6 atrasados daban 6 días (o los transcurridos desde el inicio) en vez de 2. Con un solo período de n > 0, días = ⌈capítulos / n⌉. Video y la rama «1 cada N» no cambian (comprobado contra 2b1703d).
- Pruebas: `scripts/probar-fase7-7a1.mjs` (tablas a mano, 32 OK) y los cambios declarados en 7-2 (C8), 7-3 (C8 y la familia de «+ / − Parte» solo video), 7-4a, 7-6a, 7-6b (textos y tres estáticas que pasan a comparar commits), 7-6c y fase3 (versión).

### Decisiones de la 7.7a2 [OK] (2026-12-01; plan aprobado con 6 ajustes y P1–P9; **aplicadas en la 7.7a2, `76fbe97`, app 1.4.14 / vc 28, con la migración local 10 y la 9 de Supabase; verificadas en Registro Dev el 2026-12-03 (pruebas A–L, SQL 11/11 y las colas de hoy y de mañana); producción pendiente**)
- **D7–D10** (arriba), con lo que decidió el usuario para esta subfase:
  - **D7.** K = «capítulos seguidos de cada obra», por categoría de lectura, entero de 1 a 99; 1 por defecto en una categoría nueva; NULL = 1 (= antes). En video, K = 1 fija: no se muestra ni se guarda (NULL).
  - **D8.** K va en el historial de ritmo (`entertainment_quotas_history.block_size`): un cambio rige desde mañana con las reglas de rhythm.ts (R10, R11, nunca fin < inicio); un período NULL usa la K de la categoría y se congela con ella al cerrarse; la cola de hoy usa la K vigente HOY.
  - **D9.** «Completa» = la obra se lee seguida, en un solo bloque. Interruptor «Leer completa (sin alternar)» en el formulario, visible solo si el total de capítulos (con el Capítulo 0) supera la K de la comparación (N2); si después el total baja a K o menos, lo guardado se conserva.
  - **D10.** Una obra que entra a la vuelta (nueva, «Continuar», «Volver a leer» o reanudada de una pausa) empieza con un BLOQUE COMPLETO al final de la vuelta en curso; la pausada conserva su `sort_order` (E3 opción B). «Reiniciar» conserva su lugar.
- **N1.** Activar o quitar «completa» en una obra ya empezada no la mueve: su siguiente capítulo queda en la misma vuelta. Lo leído sale de la obra GUARDADA (`watched_count` de originalList), también En espera, Terminado, Pausado o Nueva tras «Volver a leer»; sin nada leído no se escribe `interleave_offset` (ajuste 6).
- **N2.** El interruptor se compara con la K guardada de la categoría (`block_size`, NULL = 1), la del formulario.
- **N3.** Badge «Bloque: {K} cap.» en la tarjeta de la categoría de lectura, siempre (también con 1), con la K guardada (P4).
- **N4.** Marcar en el Registro no cambia: solo el primer pendiente de cada obra, y se puede saltar a otra obra. K solo cambia el ORDEN de la lista (y por eso qué filas se pintan como atraso).
- **N5.** Chip «Completa» al lado del estado en la tarjeta de la obra.
- **Modelo de la cola** (P1; con K = 1 es exactamente el de antes, comprobado contra `a3cc3bb`):
  - progreso de orden P = vistos + `interleave_offset`; en una obra completa, P = `interleave_offset` (marcar, desmarcar o deshacer no la mueve: queda anclada en la vuelta en que entró);
  - el pendiente k (0 = el primero) de una obra normal va en la vuelta ⌊(P + k) / K⌋; todos los de una completa, en ⌊P / K⌋;
  - dentro de una vuelta, por la posición en la lista (`sort_order`), desempate `sort_order` y la posición del capítulo en su obra, de forma explícita (ajuste 1: no depende de que el ordenamiento sea estable; `interleavedOrder` y `sortOrder` de cada elemento no cambian);
  - r0 = la menor vuelta del primer pendiente entre las obras Nueva o Mirando con pendientes;
  - colocar con un bloque completo: `interleave_offset` = r0·K − (completa ? 0 : vistos tras las marcas); sin otras obras en la cola, no cambia (P1 de la 7.6b);
  - «Reiniciar» no escribe `interleave_offset`: lo que quedaba del bloque se llena con capítulos desde el inicio (T8);
  - N1 es el único lugar nuevo donde se escribe `interleave_offset` (± leídos de la obra guardada).
- **P2.** K y `read_whole` solo cuentan cuando la pantalla de lectura pasa `{ k, lectura: true }` (`readingBlock`); video no lo pasa y queda idéntico aunque un dato traiga `read_whole` = 1.
- **P3.** `getBlockSizeForDate(fecha, categoría)` en `backlogUtils.js`, junto a `getFrequencyForDate`; la pantalla pasa `new Date()` (el motor no lee el reloj).
- **P5.** Con `read_whole` = 1 y el interruptor oculto (total ≤ K), el chip se sigue viendo y la obra se trata como completa.
- **P6.** Abrir una categoría con K NULL muestra «1»; guardarla escribe 1 en la categoría sin abrir período (R11).
- **P7.** Un `block_size` NULL se congela al cerrarse con la K que la categoría tenía antes del cambio (NULL = 1).
- **P8.** Un Registro sin categoría usa K = 1.
- **P9. Límite aceptado:** el día que cambia K todas las vueltas se recalculan con la K nueva sin reescribir offsets (P está en capítulos); un bloque a medias puede quedar partido distinto ese día.
- Textos nuevos: «Capítulos seguidos de cada obra», «1 = alterna de a un capítulo por obra.», «Los capítulos seguidos deben ser un número entero de 1 a 99.» (orden de errores: nombre → límite → ritmo → días → bloque), «Bloque: {K} cap.», «Leer completa (sin alternar)», «Completa».
- Pruebas: `scripts/probar-fase7-7a2.mjs` (tablas a mano T1–T14, 46 OK) y los cambios declarados de suites (esquema, versión, valores base de los arneses y las estáticas que pasan a comparar commits).

## Decisiones de la 7.7b [OK] (2026-12-03; plan de la 7.7b1 aprobado con 7 ajustes y P1–P13; **aplicadas en la 7.7b1, app 1.4.15 / vc 29, con la migración local 11 y la 10 de Supabase (`5e139b1`); la prueba en Registro Dev dejó dos hallazgos (estado manual revertido sin categoría y P2 sin confirmar), corregidos en la 1.4.16 / vc 30 sin esquema ni SQL (D6 completa, D8, D12 y el estado esperado); aplicadas y verificadas en Registro Dev (1.4.16 / vc 30) el 2026-12-07; producción pendiente**)
O14 (arriba, Observaciones) queda **aplicado en la 7.7b1** y **completo con la 7.7b2** (verificada en Registro Dev el 2026-12-07): una sola categoría de Películas, con ritmo; cada película muestra sus etiquetas y se puede filtrar por ellas. Reemplaza la regla de Alcance «Películas no se conectan con nada».
- **D1.** La 7.7b son dos subfases: 7.7b1 (esta: categoría, lista, Empezar / Vista, historial y ritmo «N por día») y 7.7b2 (el ritmo «N por semana», con atraso por semanas cerradas y «Esta semana: X de N», con su propia migración).
- **D2.** La categoría la crea el usuario desde «+» en Mis listas. El tipo «Películas» solo se ofrece si no existe una categoría de Películas viva (`categoryTypeOptions`; el repositorio también rechaza una segunda: «Ya hay una categoría de Películas»).
- **D3.** La categoría contiene TODAS las películas de Pendiente, sin agregarlas una a una. Se agregan desde Pendiente o con «Nueva película» dentro de la categoría, que crea el título en Pendiente (título, año, etiquetas). Las pestañas Pendientes / Viendo / Vistas son el estado del título.
- **D4.** Las películas que ya estaban en Terminado antes de crear la categoría no cuentan para el ritmo (no tienen historial): se ven en «Vistas» con «Vista antes de la categoría» en lugar de la fecha.
- **D5.** Por dentro, cada película empezada o vista crea una serie vinculada de 1 unidad en la categoría de Películas: `series.backlog_id` = la película, `name` = el título (D4 de la 7.5), una fila de `seasons` (`season_number` 1, `episode_count` 1), puntero e inicio 1·1, `total_seasons` 1. «Vista» = una fila de `watch_history` (P1). Se reutilizan el vínculo, el punto único de escritura, el historial como conteo, `undo.ts` y el ritmo.
- **D6.** «Empezar» → serie y película en Mirando (varias a la vez, sin límite: `series_count` NULL). «Vista» → una fila de historial, serie y película en Terminado, en UNA transacción, sin la hoja En espera / Terminado. «Vista» también desde Pendientes: crea la serie y la marca en la misma transacción.
  - **D6 completa (corrección de la 7.7b1, 1.4.16):** en la 1.4.15 la pantalla no ofrecía «Vista» en Pendientes (`movieAction` daba una sola acción por pestaña), aunque la fachada lo soportaba; por eso el paso F de la primera prueba no se pudo hacer como estaba escrito, porque el botón no existía. Ahora `movieActions` (`peliculas.ts`) da las acciones de cada pestaña: Pendientes → «Empezar» y «Vista»; Viendo → «Vista»; Vistas → «Desmarcar». «Vista» desde Pendientes usa el modo directo y su «Deshacer» la devuelve a Pendientes (D7).
- **D7.** Deshacer: el aviso «Vista: {título}» con «Deshacer» (6 s), exacto y con revalidación (7.6c). Desde Viendo vuelve a Mirando; marcada directo desde Pendientes vuelve a Pendiente y la serie creada (con su historial) se borra lógicamente. Desde «Vistas», «Desmarcar» (con confirmación) la devuelve a Pendiente en la misma transacción. La reconciliación no revierte nada de esto.
- **D8.** Con una categoría de Películas viva, en Pendiente el estado de una película no se cambia a mano: hoja «Vinculado» con «El estado lo cambia la categoría Películas.» (columna calculada `movies_category_alive` en las filas de Pendiente; el repositorio también lo valida). Sin categoría, como antes (D6 de la 7.5), y la reconciliación no toca ese estado manual (D12; en la 1.4.15 lo revertía a Pendiente si la película tenía una serie borrada de una categoría vieja).
- **D9.** Pantalla `src/screens/PeliculasScreen.js` (`App.js`, `MOVIES_DETAIL`): sección «🎞️ Películas» en Mis listas; pestañas Pendientes / Viendo / Vistas con la búsqueda, las etiquetas, el año y el orden de Pendiente (`backlogList.ts`, `PaginadorEstados`, `BuscarPendiente`, `FiltrosPendienteHoja`); las Vistas con la fecha de su historial; filas con el título completo, año y etiquetas en 1 línea y «Empezar» / «Vista» / «Desmarcar» según la pestaña; cabecera con atraso / adelanto en «Películas»; sin Registro de cola ni grilla.
- **D10.** «Ver otra vez» queda FUERA de la 7.7b (anotado para después).
- **D11.** Ritmo: solo «N por día» (dígitos, 1 a 999), con días activos obligatorios; se guarda como en lectura (`frequency` +N, historial desde mañana, R10 / R11); la meta sigue la rama de lectura de `calculateBacklog` con la unidad «Películas»; sin límite ni K. Errores en orden nombre → ritmo → días. Badge «{N} pelíc./día» («Sin ritmo» con 0 o NULL). **Ampliada en la 7.7b2** (Decisiones de la 7.7b2): también «N por semana»; el modo diario sigue exactamente igual (T7).
- **D12 (corrección de la 7.7b1, 1.4.16; aprobada con el plan de la corrección).** La reconciliación de la D2 de la 7.5 con películas:
  - sin categoría de Películas vigente (P4), no las toca: el estado es manual (D8);
  - con vigente, la rama de series vivas no cambia, y en «sin vivas y con alguna borrada → Pendiente» cuentan solo las series borradas de la VIGENTE (las de categorías viejas o duplicadas no cuentan);
  - serie, anime y lectura, idénticos a `5e139b1` (comprobado con semilla).
  - Por qué alcanza: con vigente no hay estado manual, así que un Mirando sin vivas y con una borrada de la vigente solo sale del conflicto de la D2 (un «Desmarcar» o un «Deshacer» aquí y otro dispositivo que sube el título viejo), que se sigue corrigiendo; una película puesta en Mirando a mano antes de la categoría (P2) se queda en Viendo aunque tenga series borradas viejas.
  - Implementación: `reconcileInput` (`link.ts`, pura) prepara la entrada de `titleStatusFor` (que no cambia) o devuelve `null`; `reconcileLinkedTitles` lee la vigente una vez (`activeMoviesCategoryId`). `writeBacklogStatus` sigue llamado solo desde las 3 funciones.
  - **Límites declarados:** un estado manual puesto en un dispositivo que aún no recibió una categoría de Películas creada en otro se respeta al llegar (no hay series borradas de la vigente); sin categoría, dos dispositivos que cambian a mano el mismo título: gana la última escritura; una serie de película viva en una categoría borrada (carrera de P5) no alinea su título hasta que se borre o haya una vigente. P7 sin cambios.
- **Estado esperado (corrección de la 7.7b1, 1.4.16).** «Empezar», «Vista» (en las dos pestañas) y «Desmarcar» pasan el estado que mostró la fila (`item.status`) como `esperado` a `startMovie` / `markMovieSeen` / `unmarkMovie`; si el título ya no está en ese estado en la BD, no se escribe nada y la pantalla muestra «No disponible» y recarga (`MovieUnavailableError('estado')`). Evita que una lista vieja (por ejemplo, después de una reversión en segundo plano) lleve una «Vista» de Viendo al modo directo, cuyo «Deshacer» borraba la serie: el síntoma de la primera prueba. Sin `esperado`, la fachada actúa como antes. El «Deshacer» sigue con `undoCheck` (7.6c).
- **P1.** El historial de una película va en `watch_history` (las mutaciones usan siempre el tipo de video, `MOVIE_KIND = 'watch'`).
- **P2 (corregida por el ajuste 1).** Una película en Mirando sin serie (puesta a mano antes de la categoría) sale en Viendo; «Vista» crea la serie en Mirando y la marca vista en la misma transacción (serie y título en Terminado). Su «Deshacer» la devuelve a serie Mirando y título Mirando (el `undoMarkWatched` normal), nunca a Pendiente.
- **P3.** Las vistas de D4 también se pueden desmarcar (vuelven a Pendiente; solo cambia el título).
- **P4.** Con dos categorías de Películas (creadas sin red en dos dispositivos; el servidor no lo restringe), la vigente es la viva más antigua (`created_at`, y el `id` si empatan); las demás salen en Mis listas con «Hay más de una categoría de Películas. Usa la más antigua y borra esta.», sin acciones: solo se pueden borrar.
- **P5 (con el ajuste 2).** Borrar una categoría de Películas (también una duplicada): se borran sus series y su historial, y el estado de cada título afectado se recalcula con la regla general: si le queda una serie viva en otra categoría, la sigue; si no, Mirando → Pendiente y Terminado se queda. Nunca se manda a Pendiente un título con serie viva. Texto: «Las películas que estás viendo vuelven a Pendiente; las vistas quedan en Terminado. Se borra el historial de la categoría.». Es una excepción a D5 de la 7.5 solo para películas (cambio declarado).
- **P6.** El tipo Películas no se puede cambiar al editar (ni de Películas a otro ni al revés).
- **P7. Límite aceptado:** si otro dispositivo sube una versión vieja del título en Terminado después de un «Desmarcar», el título queda en Terminado (gana la última escritura y la reconciliación no lo toca).
- **P8.** Sin límite ni K: `series_count` y `block_size` en NULL.
- **P9.** D8 por la columna calculada, sin estado nuevo en la pantalla, validado también en el repositorio.
- **P10.** «Nueva película» crea el título en Pendiente con título, año y etiquetas.
- **P11.** La unidad es «Películas» y el badge «N pelíc./día».
- **P12.** Sin deslizar en las filas de Películas (solo botones).
- **P13.** La serie de una película se crea con `sort_order` MAX + 1 e `interleave_offset` 0 (no hay cola).
- **Ajuste 3 (inventario de `type`):** las condiciones `=== 'reading'` de `rhythm.ts`, `backlogUtils.js` y `entertainment.ts` pasan a `!== 'video'` (`usesFrequency` / `usesBlockSize`): lectura y video idénticos a `ca99b1c` (comprobado con semilla). La suite falla si vuelve a aparecer una comparación con `'reading'` en esos archivos.
- **Ajuste 4:** la búsqueda de Películas reutiliza `BuscarPendiente` como ampliación declarada de la única excepción del teclado (DECISIONES.md, Interfaz).
- **Ajustes 5 y 6:** la migración local 11 (DECISIONES.md, Datos locales).
- Pruebas: `scripts/probar-fase7-7b1.mjs` (tablas a mano; 48 OK en la 1.4.15, 58 OK con la sección 12 de la corrección: D12 con la sync real en dos dispositivos, P2 de punta a punta con las funciones de la pantalla, lista vieja, 600 títulos de serie / anime / lectura idénticos a `5e139b1`, D6 completa y controles negativos con `5e139b1`) y los cambios declarados de suites.

### Decisiones de la 7.7b2 [OK] (2026-12-07; plan aprobado con 3 ajustes y P1–P12; **aplicadas en la 7.7b2, app 1.4.17 / vc 31 (`b40c3c9`), con la migración local 12 y la 11 de Supabase; verificadas en Registro Dev el 2026-12-07** —SQL 9/9, pruebas A–L del celular en modo claro y oscuro, respaldos «antes», «después» y «pruebas» validados—; producción pendiente)
Completa O14: el ritmo «N por semana» de Películas. Con ella se cierra la 7.7.
- **D1.** `rhythm_period` (text) en `entertainment_categories` y en `entertainment_quotas_history`: NULL o 'day' / 'week' (CHECK en el servidor). **NULL = 'day' SIEMPRE**, en la categoría y en cada período del historial (no «el de la categoría»). Migración 11 de Supabase (`20261207000100_ritmo_semanal.sql`) y local 12, las dos aditivas.
- **D2.** El modo semanal es solo de Películas (`usesRhythmPeriod`: `type === 'movie'`).
- **D3.** Una semana partida es proporcional: cada día no pausado de un período semanal aporta N/7, en fracciones exactas (séptimos, con el denominador común de los «1 cada N»), y solo el total se redondea hacia abajo.
- **D4.** La meta semanal cuenta solo semanas CERRADAS (lunes a domingo): los días de un período semanal cuentan hasta el último domingo antes de hoy (`lastClosedSunday`: un lunes da el domingo de ayer; un domingo, el de hace 7 días). Los días diarios cuentan hasta hoy, como siempre.
- **D5.** Con el período de HOY semanal: «Esta semana: X de N» (X = filas vivas de historial desde el lunes, por fecha local, de las series vivas de la categoría: `getCategoryWatchedSince`; N = la del período de hoy), más «Atraso: K películas», «Adelantado: K películas» o «Al día». Sin días de atraso ni de adelanto.
- **D6.** En modo semanal los días activos no se muestran (ni en el formulario ni en la tarjeta) ni se usan.
- **D7.** Un cambio de modo o de N rige DESDE MAÑANA (R10 / R11): `sameRhythm` compara también `rhythm_period` en Películas.
- **D8.** Textos: segmentado «N por día» / «N por semana»; badges «{N} pelíc./día» y «{N} pelíc./semana»; cabecera y tarjeta «Esta semana: X de N · Atraso: K películas» (singular «1 película»).
- **Fórmula** (`calculateBacklog`, `backlogUtils.js`): para cada día no pausado desde el inicio hasta hoy, con el período que lo cubre: semanal → N/7 si el día ≤ último domingo cerrado, si no 0 (sin mirar días activos); diario → como antes. Meta = piso del total exacto; saldo = vistas − meta. El modo de hoy decide los textos. Con `hoy` opcional (P8); `semanal: true` y `nSemana` solo con el período de hoy semanal.
- **Tablas del pedido** (todas comprobadas en la suite con `hoy` fijo): T1 meta 2 y «Esta semana: 0 de 2 · Atraso: 1 película»; T2 «Esta semana: 1 de 2 · Adelantado: 1 película»; T3 meta 4; T4 (con pausa) 18/7 → 2; T5 meta 2 el domingo 13-12 y 4 el lunes 14-12; T6 (diario 1 → semanal 3 el mié 09-12) 10 el 09, el 10 y el 13; 11 el lunes 14 (82/7); 14 el lunes 21 (10 + 33/7); T7 video, lectura y películas diarias idénticos a `908cecc`.
- **P1.** Los días del formulario se guardan aunque estén ocultos en semanal (al volver a diario aparecen marcados); la meta no los usa y `sameRhythm` los ignora entre dos períodos semanales (R11 sin períodos espurios).
- **P2.** En los paseos de días con hoy diario (el día del cambio o después de volver a diario), cada día semanal no pausado cuenta como un día con N/7.
- **P3. Límite declarado:** «Esta semana: X de N» usa la N nominal del período de hoy, sin prorratear pausas ni la parte diaria de una semana partida, y X cuenta todas las vistas desde el lunes.
- **P4.** `rhythm_period` solo se escribe como 'week' o NULL ('day' nunca se escribe). En Películas los períodos que se escriben llevan siempre la clave (para que R10 pueda volver a diario); video y lectura nunca la escriben (filas idénticas a `908cecc`).
- **P5.** Sin CHECK local (como las migraciones 6, 7, 9 y 10): el repositorio normaliza y el servidor tiene el CHECK.
- **P6.** Textos: etiqueta «Películas por día (N)» / «Películas por semana (N)»; ayuda semanal «De lunes a domingo. El atraso cuenta solo las semanas terminadas.»; error semanal «Las películas por semana son obligatorias: un número entero de 1 o más.»; en diario, los de la 7.7b1.
- **P7.** «Esta semana» de la tarjeta con una lectura aparte (`getCategoryWatchedSince`, en `cargarSemanas`, después de cada carga de categorías), solo para Películas en semanal. `getEntertainmentCategories` no lee el reloj ni cambia de forma (salvo `quotas_history[].rhythm_period`).
- **P8.** `calculateBacklog(category, totalWatched, hoy = new Date())`; las pantallas no pasan `hoy`.
- **P9.** El texto semanal va en 2 líneas en el chip de la cabecera y en la tarjeta; el diario sigue en 1.
- **P10. Límite aceptado (compatibilidad a):** la 1.4.16 contra un servidor con la migración ignora la columna; una categoría semanal la ve como «N por día» (solo visual, sin pérdida: su upsert no manda la columna y el servidor conserva 'week'). El día de producción no queda ninguna app vieja (un solo APK con todo).
- **P11.** Defensa: un 'week' en una categoría que no es de Películas (dato anómalo de sync) cuenta como día.
- **P12.** «Esta semana» se muestra también con la categoría en pausa (junto al chip «⏸ En pausa»).
- **Ajuste 1:** la pantalla real de Películas se prueba con el reloj fijo (stub de `Date` solo en la suite): «Esta semana» y el saldo con `loadItems`, `getCategoryWatchedSince` y `estadoCabecera` reales el lunes 07-12, el domingo 13-12 y el lunes 14-12, con una vista el domingo 06-12 a las 23:59 (no cuenta para la semana del 07) y otra el lunes 07-12 a las 00:01 (sí cuenta).
- **Ajuste 2:** diario → semanal → diario el mismo día (R10): al final los períodos vivos son idénticos a los de antes (sin período futuro ni residuos vivos); outbox 3 + 3 filas y 1 lápida del período de mañana.
- **Ajuste 3:** P10 anotado en el TRASPASO §2.
- **Desviación declarada (implementación):** el modo del formulario va en el MISMO estado de texto `frequency`, con una «S» delante de N en semanal (`MARCA_SEMANAL`, `ritmoPeliculasDeTexto` / `textoDeRitmoPeliculas`), como el «-» del modo «1 cada N» de la lectura (7.7a1), en lugar de un estado nuevo `rhythmPeriod`: así `openModal` / `handleSave` no cambian de dependencias y cambiar de modo conserva N. El campo N muestra solo dígitos.
- Pruebas: `scripts/probar-fase7-7b2.mjs` (tablas a mano; 48 OK) y los cambios declarados de suites.

## Decisiones de la 7.8 [OK] (2026-12-07; plan de la 7.8a aprobado con P1–P12 y los ajustes A1–A11; **aplicadas en la 7.8a, app 1.4.18 / vc 32 (`89b5d13`), con la migración local 13 y la 12 de Supabase; aplicadas y verificadas en Registro Dev el 2026-12-07** —SQL 14/14, pruebas A–M del celular en modo claro y oscuro, respaldos «antes», «después» y «pruebas» validados—; producción pendiente)
Búsqueda opcional en internet y metadatos del título (I3, primera parte). D1–D12 son las decisiones aprobadas por el usuario (★).

**Nota sobre A1 (sin suavizar):** A1 está verificado solo en la PC (`probar-fase7-8a`, secciones 4 y 5). En el celular el usuario lo reporta OK, pero el respaldo «pruebas» (`20261207-213153`) no lo refleja: Dune seguía como Libro con sus datos de Open Library. No quedó demostrado en el dispositivo; se repite al inicio de la prueba de la 7.8b.
- **D1.** La 7.8 se divide en tres subfases, cada una con su APK: 7.8a búsqueda y metadatos (migración Supabase 12 y local 13); 7.8b caché local de portadas y su uso en las listas (sin esquema); 7.8c I3, progreso con portada (sin esquema).
- **D2.** Películas sin API en la 7.8: entrada manual y sin portada; «Nueva película» no cambia. Se anota para después (descartadas: una clave de TMDB en la app, porque sería pública; TMDB por una Edge Function, que queda como opción futura; iTunes Search, con términos de imágenes sin verificar).
- **D3.** Fuentes, todas sin clave: TVmaze (series), AniList (anime y manga), Open Library (libros, por id de portada). Cómics: manuales.
- **D4.** Los metadatos van en `backlog`: `external_source`, `external_id`, `cover_url` y `release_status`. Los años solo se proponen si están vacíos y quedan editables. Las series heredadas sin vínculo no reciben nada.
- **D5.** La API no rellena temporadas, capítulos ni estructura.
- **D6.** Se busca al crear y también al editar un título sin `external_source` (cambia el [OK] «se consulta solo al crear»). Los títulos que vienen de «De Pendiente» se completan editándolos en Pendiente (A9).
- **D7.** Búsqueda con un botón «Buscar» (nunca mientras se escribe) dentro de la `HojaConTeclado` del formulario.
- **D8 (7.8b).** Caché en `Paths.document/portadas/<backlog_id>.jpg`, tamaño mediano. Se descarga después de guardar, sin bloquear, y se reintenta si falta cuando hay red. El archivo se borra al borrar el título, más un barrido de huérfanos al abrir, solo dentro de `portadas/` y con la guarda de nombre y ruta de la 6.7. Las portadas no van en `respaldos/`; el respaldo lleva la URL.
- **D9.** Se sincronizan solo los textos (URL e ids), sin Supabase Storage ni Edge Functions.
- **D10.** Atribución al pie de los resultados según la fuente: «Datos de TVmaze (CC BY-SA 4.0)», «Datos de AniList», «Datos de Open Library»; al tocarla abre la página de la fuente (P8).
- **D11 (7.8c).** I3 va en la tarjeta de la serie u obra del detalle: portada pequeña, barra de % y «T3 · C5 de 22» (en video, los capítulos de la temporada; en lectura, «Capítulo 5 de 22» sobre el total), más una miniatura en las filas de Pendiente. El Registro no cambia (O16).
- **D12.** Portadas también en Lectura (AniList y Open Library); Películas, según D2.

Reglas de la 7.8a (sin número D):
- Títulos: TVmaze `name`; AniList `title.english` y, si no hay, `title.romaji`; Open Library `title`.
- La búsqueda nunca es obligatoria: sin red, con error, con tiempo agotado o con 429, el formulario manual funciona igual y se guarda sin metadatos. Mensajes en español; sin reintentos automáticos.
- Versión 1.4.18 / vc 32; migración local 13 (`migration13.ts`) y 12 de Supabase (`20261208000100_metadatos_externos.sql`), las dos aditivas; Poguis la recibe el día del APK de producción, después de la 9, la 10 y la 11.
- Los resultados muestran título, año y una miniatura remota solo para mostrar (en la 7.8a no se descarga ni se guarda ningún archivo).

Propuestas y ajustes aprobados:
- **P1.** `release_status`: 'airing' = TVmaze «Running», AniList RELEASING y HIATUS; 'finished' = TVmaze «Ended», AniList FINISHED y CANCELLED; NULL = lo demás y siempre en Open Library. Un valor desconocido → NULL, nunca un error.
- **P2.** Al crear, elegir un resultado llena el título (en «Nuevo título», el nombre de la serie) y los años vacíos. Al editar solo se añaden los metadatos y los años vacíos; el título no cambia. Editar el título a mano sigue con D4 de la 7.5 (nombre de la serie en la misma transacción); los metadatos no disparan D4.
- **P3.** Al guardar con metadatos, si ya hay un título vivo del mismo `type` con la misma (`external_source`, `external_id`), hoja «Ya está en Pendiente» con «Guardar igual» / «Cancelar» (lectura `findBacklogByExternal`, no una mutación; al editar se excluye el propio id). Sin UNIQUE.
- **P4.** «Buscar en internet» aparece en el formulario de Pendiente (series, anime, lectura con subtipo Libro o Manga) y en «Nuevo título» de Series/Anime y de Lectura (con el subtipo ya elegido). No en Películas, Cómic, lectura sin subtipo, «De Pendiente» ni al editar una serie u obra. Cambiar el tipo o el subtipo descarta un resultado que ya no vale (`externalSigueValido`).
- **P5.** Módulo puro `src/entertainment/externalSearch.ts` y servicio `src/services/buscarEnInternet.ts` con `createFetchWithTimeout`. Sin supabase-js ni `src/sync`; cabeceras solo `Accept`, `Content-Type` (AniList) y `User-Agent: Registro/1.4 (app personal)`.
- **P6.** Máximo 10 resultados, 10 s por petición, consulta de menos de 2 letras → no se pide nada, «Buscar» desactivado mientras busca con una guarda contra el doble toque. Sin reintentos.
- **P7.** CHECK en el servidor (fuente, estado, id 1–64, portada https ≤ 500 y el par fuente ↔ id); sin CHECK local: valida el repositorio con `validarExterno` / `checkExterno`.
- **P8.** La atribución abre la página de la fuente (`Linking.openURL`), para el «enlazar» de CC BY-SA.
- **P9.** `cover_url`: TVmaze `image.medium`, AniList `coverImage.large`, Open Library `https://covers.openlibrary.org/b/id/{cover_i}-M.jpg`; no https o ausente → NULL.
- **P10.** En manga se descartan los resultados con `format` NOVEL; anime sin filtro.
- **P11.** `external_id`: el id numérico como texto (TVmaze, AniList); Open Library la clave de la obra sin `/works/`. Sin id válido → descartado.
- **P12.** Años: `start_year` ← estreno / `startDate.year` / `first_publish_year`; `end_year` ← fin solo con 'finished'; `year` nunca; solo campos vacíos.
- **A1.** Si al guardar una edición la fuente del tipo / subtipo ya no coincide con `external_source`, el repositorio pone las 4 columnas en NULL en la misma escritura; el formulario lo avisa antes con «Se quitarán los datos de internet de este título». Después D6 permite buscar de nuevo.
- **A2.** CHECK de consistencia `backlog_external_consistency_check`: sin fuente no hay id, portada ni estado. `validarExterno` lo aplica; `verificar-fase7-8a.sql` tiene 14 filas (1–9 false sin la migración).
- **A3.** AniList pide `isAdult` y se descartan los resultados con `isAdult = true`.
- **A4.** Respuestas tardías ignoradas (turno de petición + invalidar al cerrar el panel o desmontar): `crearControlBusqueda`.
- **A5.** En las suites que comparan con commits viejos se excluyen solo las 4 columnas y se comprueba aparte que valen NULL.
- **A6.** `probar-tema`, sección 8: el `TextInput` de `BuscarEnInternet.js` (montado solo dentro de una `HojaConTeclado`) con un control negativo.
- **A7.** Compatibilidad b con un «Nuevo título» desde Series: título bloqueado, serie esperando al padre (`PARENT_BLOCKED`); tras el SQL y «Reintentar» converge y la outbox queda en 0.
- **A8.** P3 también en «Nuevo título» de Series/Anime y de Lectura.
- **A9.** Manga: `start_year` ← `startDate.year`; `end_year` solo con 'finished'.
- **A10.** Un fetch por fuente a la URL de ejemplo de su documentación al implementar (TVmaze `/search/shows?q=girls`: `[{ score, show }]`, status «Running» / «Ended», imágenes https; Open Library `search.json`: `docs[]` con `/works/OL…W`, `first_publish_year` y `cover_i` numéricos; AniList: la página de ejemplo, POST, `title.english` / `romaji`). Las suites no usan la red.
- **A11.** Atrás cierra el panel de búsqueda antes que la hoja (el panel abierto se apila en `hojasAbiertas`).
- Pruebas: `scripts/probar-fase7-8a.mjs` (tablas a mano, fetch inyectado; 64 OK con el alcance contra `8df6fc7` de la corrección C2: funciones de Pendiente / Series / Lectura idénticas salvo `handleAddItem`, `handleEditPress`, `handleElegirExterno` y `handleQuitarExterno` en Pendiente y `handleSave`, `clearLinkChoice`, `handleElegirExterno` y `handleNewType` en Series y Lectura; JSX solo con `<BuscarEnInternet>`, la nota A1 y los chips de P4) y los cambios declarados de suites.

## Orden de trabajo [OK]
Cada subfase con su plan, su aprobación y su ciclo completo. Si surge algo nuevo, se agrega.

1. 7.2 Análisis: cerrada (`d55b5e1`).
2. Este documento en el repo: cerrado (`758e7de`).
3. 7.3 Motor puro: cerrada (`241c26e`, cierre `45f5cda`).
4. 7.4 Correcciones del motor, en dos subfases (un APK cada una):
   - 7.4a: **cerrada** (`90ea3b5`, `47f358c` y el commit de este cierre). Sin migración: historial como conteo (incluye R1, R5–R8 y la grilla como "marcar vistos hasta aquí"); C2 al final del ciclo actual (la pausada que se reanuda entra en la vuelta en curso conservando su lugar); R15; O1 (y R2); O2; corrección tras la prueba del celular: E3 conservando el lugar y O4 (temporadas de al menos 1 capítulo), con APK 1.3.7 / vc 11;
   - 7.4b: **cerrada** (`20ad1cb`, cierre `bd17bb9`). Con migración (primero en Supabase): historial de todo el ritmo desde mañana, sin períodos vacíos (R10), con comparación por contenido (R11); fecha de inicio fija con registros; R12.
   - Dirección visual (antes de la 7.5): **cerrada** (`c8eb200` y el commit de este cierre). Tema A, Plus Jakarta Sans, hojas propias (O5 y O6) y nombres largos, con APK 1.3.9 / vc 13. Solo la base visual.
5. 7.5 Vínculo Pendiente↔Series/Lectura y subtipo de lectura: **cerrada** (`c2c42c2`, corrección `1f1eec8` con D5 final y la confirmación de D6, y el commit de este cierre). Migración 6 de Supabase y local 7, con APK 1.4.1 / vc 15.
6. 7.5b Pendiente: O8–O12, en dos subfases (E1):
   - 6a. 7.5b1: etiquetas (O11) con su migración (Supabase 7, local 8), la pantalla mínima y O9. **Cerrada** (`1d8d756`, correcciones `a0a4cfc` y `78d8755`, y el commit de este cierre; APK 1.4.4 / vc 18).
   - 6b. 7.5b2 (sin esquema), en dos subfases (F1), cada una con su APK:
     - 6b1. 7.5b2a: Pendiente compacto (O12) y O8. **Cerrada** (`fa49659` y el commit de este cierre; APK 1.4.5 / vc 19).
     - 6b2. 7.5b2b: selector "De Pendiente" dinámico (O10, con `PendientePicker` en `HojaConTeclado`, F5) y O15 (F10). **Cerrada** (`d1f0cb8` y el commit de este cierre; APK 1.4.6 / vc 20). Con ella queda cerrada la 7.5b2 completa (O8–O12 y O15).
7. 7.5c Robustez del respaldo y de la limpieza (B3 + B4): sin esquema ni SQL, un APK. Intercalada antes de la 7.6 por decisión del usuario (2026-11-28). **Cerrada** (`db57e9f` y el commit de este cierre; APK 1.4.7 / vc 21).
8. 7.6 Punto de inicio (T0/C0), "Continuar" y "Volver a ver" desde En espera y Terminado (O3), deslizar para marcar con "Deshacer" (I6). En tres subfases, cada una con su APK (Decisiones de la 7.6). **Cerrada completa** (2026-11-29, 1.4.12 / vc 26, verificada en Registro Dev y en producción):
   - 8a. 7.6a: punto de inicio T0 / C0 (H1–H4, Reiniciar al inicio H10), migraciones Supabase 8 y local 9. **Cerrada** (`dcca95f` y el commit de este cierre; APK 1.4.8 / vc 22).
   - 8b. 7.6b: «Reanudar» con «Continuar» / «Volver a ver» (O3; H5–H10, H16–H19), sin esquema. **Cerrada** (`a81e722`, 1.4.9 / vc 23, solo Dev; corrección O17 —H20–H23— `bee5aea`, 1.4.10 / vc 24, solo Dev; corrección 2 —visual, O18 y O19— `4331f6f`, APK 1.4.11 / vc 25, en Registro Dev y producción; y el commit de este cierre).
   - 8c. 7.6c: deslizar para marcar con «Deshacer» (I6; H11–H15, H24–H28), sin esquema. **Cerrada** (`2b1703d` y el commit de este cierre; APK 1.4.12 / vc 26).
   - **Siguió:** la 7.7.
9. 7.7a Lectura, en dos subfases (D1, Decisiones de la 7.7), cada una con su APK:
   - 9a. 7.7a1: lectura por capítulos sin tomos (D2, D3), ritmo en dos modos (O13, D4), más de 2000 capítulos (D5), límite único (D6) y la corrección C-f (P10). Sin esquema. **Cerrada en Registro Dev** (`a3cc3bb` y el commit de este cierre; APK dev 1.4.13 / vc 27); producción pendiente (regla del 2026-12-01: el APK de producción se hace cuando el usuario lo pida, con la última versión de Dev).
   - 9b. 7.7a2: bloque K y obra «completa» (O13, D7–D10, N1–N5), con la migración local 10 y la 9 de Supabase. **Cerrada en Registro Dev** (`76fbe97` y el commit de este cierre; APK dev 1.4.14 / vc 28); producción pendiente (con la migración 9 de Supabase, que va en Poguis justo antes del `install -r`).
   - Con la 7.7a2 queda **cerrada la Lectura (7.7a)**.
10. 7.7b Películas con ritmo (O14), en dos subfases (D1, Decisiones de la 7.7b):
   - 10a. 7.7b1: la categoría de Películas, Empezar / Vista / Deshacer / Desmarcar y el ritmo «N por día», con la migración local 11 y la 10 de Supabase. **Aplicada y verificada en Registro Dev (1.4.16 / vc 30)**, en dos vueltas (APK dev 1.4.15 / vc 29 y su corrección 1.4.16); producción pendiente.
   - 10b. 7.7b2: el ritmo «N por semana», el atraso por semanas cerradas y «Esta semana: X de N», con la migración local 12 y la 11 de Supabase (Decisiones de la 7.7b2). **Cerrada y verificada en Registro Dev (2026-12-07, `b40c3c9`, app 1.4.17 / vc 31); producción pendiente.** Con ella queda **cerrada la 7.7 completa**.
   - **Siguió: la 7.8** (punto 11).
11. 7.8 API, portadas y progreso con portada (I3), en tres subfases (D1, Decisiones de la 7.8), cada una con su APK:
   - 7.8a: búsqueda en internet y metadatos del título, con esquema (migración local 13 y 12 de Supabase; 1.4.18 / vc 32). **Cerrada en Registro Dev** (2026-12-07, `89b5d13` y el commit de este cierre; APK dev 1.4.18 / vc 32); producción pendiente (con la migración 12 de Supabase después de la 11). A1 se repite en el celular al inicio de la prueba de la 7.8b.
   - 7.8b: caché local de portadas y su uso en las listas, sin esquema. **Siguiente.**
   - 7.8c: I3, progreso con portada, sin esquema; con O20 (la lupa y el diseño del panel de búsqueda, solo interfaz).
12. 7.9 Visualización del ritmo, "Hoy te toca" (I1) y fecha estimada de fin (I2).
13. 7.10 Estadísticas de entretenimiento, rachas y mapa de calor (I4).
14. 7.11 Recordatorio diario local (I5).
15. Rediseño completo de las pantallas, después de la 7.11, cuando toda la lógica esté terminada (decisión del usuario, 2026-11-22; ver Dirección visual A).

El orden tras la 7.5 (puntos 6 y 8–10) lo confirmó el usuario el 2026-11-23; la 7.5c (punto 7) se intercaló el 2026-11-28. Subfase de pulido (O7, B1 y B2; B3 y B4 pasaron a la 7.5c): sin lugar decidido en el orden; se planifica aparte.
