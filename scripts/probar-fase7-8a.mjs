// Fase 7.8a — «Buscar en internet»: metadatos del título (TVmaze, AniList, Open Library). D1–D12,
// P1–P12 y los ajustes A1–A11 de la aprobación. Con migración aditiva (local 13, Supabase 12: las 4
// columnas external_source, external_id, cover_url y release_status en backlog).
//
// Tablas esperadas ESCRITAS A MANO desde las decisiones y el plan aprobado. Código real: el módulo puro
// (src/entertainment/externalSearch.ts), el servicio (src/services/buscarEnInternet.ts) con un fetch
// INYECTADO (stub: NINGUNA petición sale a la red, ni a terceros ni a Supabase), la fachada
// (src/services/db.js) sobre BD node:sqlite SINTÉTICAS en un temporal del sistema, las funciones reales
// de las pantallas (scripts/lib/extraer-pantalla.mjs), init() real con sus migraciones, los fixtures
// saneados, el esquema real de supabase/migrations/ en PGlite (con el stub de auth) y, para la migración
// y la compatibilidad, el código de la app 1.4.17 (8df6fc7, cargado con `git show`). Las respuestas de
// las APIs son SINTÉTICAS, con la forma de su documentación oficial:
//   - TVmaze: https://www.tvmaze.com/api («Show search»: [{ score, show }], image { medium, original })
//   - AniList: https://anilist.gitbook.io/anilist-apiv2-docs/docs/guide/graphql/index.md y errors.md
//     ({ data: { Page: { media } } }; { errors: [{ message, status }] } también con 200)
//   - Open Library: https://openlibrary.org/dev/docs/api/search ({ docs: [{ key, title,
//     first_publish_year, cover_i }] }) y /covers (https://covers.openlibrary.org/b/id/{id}-M.jpg)
// Nunca toca un proyecto remoto ni datos reales; no imprime filas.
//
// Secciones:
//   1. puro: fuenteDe / tipoAniListDe (P4, D2), armarPeticion de las 3 fuentes (cabeceras sin
//      Authorization, User-Agent sin email), consulta corta
//   2. parseo de respuestas sintéticas: P1, elección del título, A3 (isAdult), P10 (NOVEL), P9, P11,
//      años, URLs no https, sin repetir, máximo 10
//   3. errores: vacío, malformado, 429, 5xx, errors de AniList, red caída y tiempo agotado (temporizador
//      real) con buscarTitulos: nunca lanza ni devuelve basura
//   4. del resultado al formulario: aplicarResultado (P2, P12, A9), externalSigueValido, A1, D6,
//      validarExterno (P7 + A2), turnos y control (A4, P6)
//   5. repositorio real: alta y edición con y sin metadatos (una transacción, outbox), rechazo sin
//      escribir, D6, A1, findBacklogByExternal (P3)
//   6. «Nuevo título» con metadatos (addSeriesWithSeasons, una transacción) y P2 con un título
//      vinculado (D4)
//   7. pantallas reales: handleAddItem (P3 «Guardar igual» / «Cancelar»), handleElegirExterno, y el
//      handleSave de Series y Lectura (A8), handleNewType (P4)
//   8. estáticas con controles negativos (sin Modal ni TextInput fuera de HojaConTeclado, sin supabase-js
//      ni Authorization, Películas y cómics sin búsqueda, A4 y A11 en el componente) y A11 con la pila
//      real de hojasAbiertas; alcance contra 8df6fc7 con @babel/parser (corrección C2): las funciones de
//      las 3 pantallas idénticas salvo una lista explícita, el JSX solo con <BuscarEnInternet>, la nota
//      A1 y los chips de P4, PeliculasScreen idéntico, src/entertainment solo externalSearch.ts y
//      validateNewTitle, src/data solo backlog.ts / series.ts / migration13.ts (más su registro)
//   9. migración local 13 sobre una v12 de 8df6fc7: fallo → v12 intacta, pre-migracion-v13, columnas,
//      conteos, comparar-sync, validar-respaldo y los fixtures saneados
//  10. Supabase 12 en PGlite: CHECK (acepta y rechaza), privilegios idénticos (4 roles, tabla y
//      columnas), verificar-fase7-8a, verificar-fase2, auditar-fase6
//  11. sync entre 2 dispositivos (segunda sync 0 escrituras)
//  12. compatibilidad a (1.4.17 contra el servidor CON la migración) y b (1.4.18 contra uno SIN ella,
//      con A7: un «Nuevo título» desde Series)
//  13. versión
//
// Uso: node scripts/probar-fase7-8a.mjs
import { extraer, instanciar as instanciarPantalla, leerFuente } from './lib/extraer-pantalla.mjs'; // antes que test-hooks
import { parse as parseBabel } from '@babel/parser'; // también antes que test-hooks (su hook de .json lo rompe)
import './lib/test-hooks.mjs';
import { rmSync, mkdirSync, readFileSync, readdirSync, copyFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { PGlite } from '@electric-sql/pglite';
import { cargarAppVieja } from './lib/app-vieja.mjs';
import { fixture, NOMBRES } from './lib/fixtures.mjs';

process.env.TZ = 'America/Guayaquil';

const { createDevices, engine, TABLES } = await import('./lib/sync-devices.mjs');
const CONSOLA = { log: console.log, error: console.error };
let silenciados = 0;
const quiet = async (fn) => {
    silenciados++;
    console.log = () => {}; console.error = () => {};
    try { return await fn(); } finally { if (--silenciados === 0) { console.log = CONSOLA.log; console.error = CONSOLA.error; } }
};
const { createPgliteTransport } = await import('./lib/pglite-transport.mjs');
const { snapshotDb, compareSnapshots } = await import('./comparar-sync.mjs');
const { DEFAULT_SYNC_CONFIG } = await import('../src/sync/config.ts');
const { __setDatabasePath } = await import('./lib/expo-sqlite-shim.mjs');
const { DEV_FLAGS } = await import('../src/services/devFlags.js');
const { backupCalls } = await import('./lib/backup-stub.mjs');
const { LATEST_VERSION } = await import('../src/services/migrations.js');
const { COLUMNS } = await import('../src/sync/mapping.ts');
const ES = await import('../src/entertainment/externalSearch.ts');
const { buscarTitulos } = await import('../src/services/buscarEnInternet.ts');
const { registrarHoja, cerrarHojaAbierta, hayHojaAbierta } = await import('../src/hooks/hojasAbiertas.js');
const motorVinculo = await import('../src/entertainment/link.ts');
const motorDetalle = await import('../src/entertainment/seriesDetail.ts');
const utils = await import('../src/services/backlogUtils.js');

let fallas = 0, total = 0;
const check = (nombre, ok, detalle = '') => {
    total++;
    console.log(`${ok ? 'OK  ' : 'FALLA'} ${nombre}${!ok && detalle ? ` — ${detalle}` : ''}`);
    if (!ok) fallas++;
};
const igual = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const tabla = (titulo, filas) => {
    const malas = filas.filter((f) => !igual(f.esperado, f.obtenido));
    check(`${titulo} (${filas.length} casos)`, malas.length === 0,
        malas.map((f) => `${f.caso}: esperado ${JSON.stringify(f.esperado)} obtenido ${JSON.stringify(f.obtenido)}`).join(' | '));
};
const seccion = (t) => console.log(`\n== ${t} ==`);
const pausa = (ms) => new Promise((r) => setTimeout(r, ms));
const leer = (p) => readFileSync(p, 'utf8');
const sinComentarios = (c) => c.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/([^:'"`])\/\/.*$/gm, '$1');

const REF = '8df6fc7'; // app 1.4.17 (HEAD al planear la 7.8a; cierre de la 7.7b2 = 2f83853 + documentos)
const BACKLOG = 'src/screens/BacklogScreen.js';
const SERIES = 'src/screens/SeriesDetailScreen.js';
const LECTURA = 'src/screens/ReadingDetailScreen.js';
const PELIS = 'src/screens/PeliculasScreen.js';
const COMP = 'src/components/BuscarEnInternet.js';
const SERV = 'src/services/buscarEnInternet.ts';
const PURO = 'src/entertainment/externalSearch.ts';
const MIGRACION_NUEVA = '20261208000100_metadatos_externos.sql';
const EXT_COLS = ['external_source', 'external_id', 'cover_url', 'release_status'];
const CFG = { ...DEFAULT_SYNC_CONFIG, enabled: true };
const WORK = join(tmpdir(), 'registro-pruebas-fase7-8a').replace(/\\/g, '/');
try { rmSync(WORK, { recursive: true, force: true }); } catch { /* archivos abiertos de una ejecución anterior */ }
mkdirSync(WORK, { recursive: true });
const D = createDevices(`${WORK}/disp`);
let nBD = 0;
const UID = '00000000-0000-4000-8000-0000000078a0'; // uid SINTÉTICO
const TODOS = { Monday: 1, Tuesday: 1, Wednesday: 1, Thursday: 1, Friday: 1, Saturday: 1, Sunday: 1 };
const T = ES.TEXTOS_BUSQUEDA;

// Instancia una función de pantalla tomando de `pool` exactamente sus dependencias libres.
const inst = (archivo, nombre, pool) => {
    const ext = extraer(archivo, nombre);
    const deps = {};
    for (const n of ext.libres) if (Object.hasOwn(pool, n)) deps[n] = pool[n];
    return instanciarPantalla(ext, deps);
};
const MODULOS = { ...utils, ...motorDetalle, ...motorVinculo, ...ES };

// Hojas (useSheet) que registran; confirm elige la primera acción cuyo texto está en la lista.
function hojas(eleccion = []) {
    const lista = Array.isArray(eleccion) ? eleccion : [eleccion];
    const registro = [];
    return {
        registro,
        informar: (titulo, mensaje) => { registro.push({ titulo, mensaje }); },
        avisar: ({ titulo, mensaje } = {}) => { registro.push({ titulo, mensaje, aviso: true }); return 1; },
        cerrarAviso: () => {},
        confirm: async ({ titulo, mensaje, acciones }) => {
            registro.push({ titulo, mensaje, botones: (acciones || []).map((a) => a.texto) });
            const a = (acciones || []).find((x) => lista.includes(x.texto));
            return a ? a.clave : null;
        },
    };
}

// Respuestas sintéticas (forma de la documentación oficial).
const tvShow = (id, name, extra = {}) => ({ score: 0.9, show: { id, name, premiered: '2008-01-20', ended: '2013-09-29', status: 'Ended', image: { medium: `https://static.tvmaze.com/uploads/images/medium_portrait/1/${id}.jpg`, original: `https://static.tvmaze.com/uploads/images/original_untouched/1/${id}.jpg` }, ...extra } });
const alMedia = (id, english, romaji, extra = {}) => ({ id, isAdult: false, format: 'TV', status: 'FINISHED', title: { english, romaji }, startDate: { year: 1999 }, endDate: { year: 2004 }, coverImage: { large: `https://s4.anilist.co/file/anilistcdn/media/anime/cover/medium/bx${id}.jpg` }, ...extra });
const olDoc = (n, title, extra = {}) => ({ key: `/works/OL${n}W`, title, first_publish_year: 1954, cover_i: 8000 + n, ...extra });

// =============================================================================================
seccion('1. Puro: fuenteDe / tipoAniListDe (P4, D2), armarPeticion de las 3 fuentes y la consulta corta');
{
    tabla('fuenteDe y tipoAniListDe: series → TVmaze; anime y manga → AniList; libro → Open Library; películas, cómic y lectura sin subtipo → null', [
        { caso: 'fuenteDe', esperado: ['tvmaze', 'anilist', 'anilist', 'openlibrary', null, null, null, null],
            obtenido: [['series'], ['anime'], ['reading', 'manga'], ['reading', 'book'], ['reading', 'comic'], ['reading', null], ['movie'], [undefined]].map(([t, s]) => ES.fuenteDe(t, s)) },
        { caso: 'tipoAniListDe', esperado: ['ANIME', 'MANGA', null, null, null], obtenido: [['anime'], ['reading', 'manga'], ['series'], ['reading', 'book'], ['movie']].map(([t, s]) => ES.tipoAniListDe(t, s)) },
    ]);
    const pt = ES.armarPeticion('tvmaze', '  Breaking   Bad ');
    const pa = ES.armarPeticion('anilist', 'One Piece', 'MANGA');
    const po = ES.armarPeticion('openlibrary', 'El señor de los anillos');
    const cuerpo = JSON.parse(pa.body);
    tabla('armarPeticion (URL, método, cuerpo GraphQL con isAdult y format, encodeURIComponent, límite 10)', [
        { caso: 'TVmaze', esperado: { url: 'https://api.tvmaze.com/search/shows?q=Breaking%20Bad', method: 'GET', body: null }, obtenido: { url: pt.url, method: pt.method, body: pt.body } },
        { caso: 'AniList', esperado: { url: 'https://graphql.anilist.co', method: 'POST', variables: { search: 'One Piece', type: 'MANGA', perPage: 10 }, pide: true, ct: 'application/json' },
            obtenido: { url: pa.url, method: pa.method, variables: cuerpo.variables, pide: /isAdult/.test(cuerpo.query) && /format/.test(cuerpo.query) && /coverImage \{ large \}/.test(cuerpo.query) && /title \{ english romaji \}/.test(cuerpo.query), ct: pa.headers['Content-Type'] } },
        { caso: 'Open Library', esperado: { url: 'https://openlibrary.org/search.json?q=El%20se%C3%B1or%20de%20los%20anillos&fields=key,title,first_publish_year,cover_i&limit=10', method: 'GET', body: null }, obtenido: { url: po.url, method: po.method, body: po.body } },
        { caso: 'consulta corta o vacía → null (no se pide nada); AniList sin tipo → null', esperado: [null, null, null, null], obtenido: [ES.armarPeticion('tvmaze', 'a'), ES.armarPeticion('tvmaze', '   '), ES.armarPeticion('tvmaze', null), ES.armarPeticion('anilist', 'Naruto', null)] },
    ]);
    const cabeceras = [pt, pa, po].map((p) => Object.keys(p.headers).sort());
    const sinCredenciales = [pt, pa, po].every((p) => !Object.keys(p.headers).some((k) => /authorization|apikey|cookie/i.test(k)) && !Object.values(p.headers).some((v) => /bearer|@/i.test(v)));
    tabla('P5: cabeceras solo Accept, User-Agent (sin email) y, en AniList, Content-Type; nada de Authorization, apikey ni cookie', [
        { caso: 'claves', esperado: [['Accept', 'User-Agent'], ['Accept', 'Content-Type', 'User-Agent'], ['Accept', 'User-Agent']], obtenido: cabeceras },
        { caso: 'sin credenciales ni @ en los valores; User-Agent', esperado: { sin: true, ua: 'Registro/1.4 (app personal)' }, obtenido: { sin: sinCredenciales, ua: pt.headers['User-Agent'] } },
    ]);
}

// =============================================================================================
seccion('2. Parseo de respuestas sintéticas: P1, título, A3, P10, P9, P11, años, URLs, sin repetir, máximo 10');
{
    tabla('P1: estadoDeEmision', [
        { caso: 'TVmaze Running / Ended / To Be Determined / In Development / null', esperado: ['airing', 'finished', null, null, null], obtenido: ['Running', 'Ended', 'To Be Determined', 'In Development', null].map((v) => ES.estadoDeEmision('tvmaze', v)) },
        { caso: 'AniList RELEASING / HIATUS / FINISHED / CANCELLED / NOT_YET_RELEASED / desconocido', esperado: ['airing', 'airing', 'finished', 'finished', null, null], obtenido: ['RELEASING', 'HIATUS', 'FINISHED', 'CANCELLED', 'NOT_YET_RELEASED', 'OTRO'].map((v) => ES.estadoDeEmision('anilist', v)) },
        { caso: 'Open Library siempre null; TVmaze en minúsculas no cuenta', esperado: [null, null, null], obtenido: [ES.estadoDeEmision('openlibrary', 'Ended'), ES.estadoDeEmision('openlibrary', 'FINISHED'), ES.estadoDeEmision('tvmaze', 'ended')] },
    ]);
    const tv = ES.interpretarRespuesta('tvmaze', 200, [
        tvShow(169, 'Breaking Bad'),
        tvShow(1, '  Under   the Dome ', { premiered: '2013-06-24', ended: null, status: 'Running', image: null }),
        tvShow(2, 'Sin id', { id: 'x' }),
        tvShow(3, '   '),
        tvShow(169, 'Breaking Bad (repetida)'),
        tvShow(4, 'Portada http', { image: { medium: 'http://static.tvmaze.com/x.jpg' }, status: 'To Be Determined', premiered: '20xx' }),
        { score: 1 },
        null,
    ]);
    tabla('TVmaze: name, años de premiered / ended, image.medium (solo https), status (P1); sin id o sin nombre se descarta; sin repetir', [
        { caso: 'resultados', esperado: { ok: true, resultados: [
            { fuente: 'tvmaze', externalId: '169', titulo: 'Breaking Bad', inicio: 2008, fin: 2013, estado: 'finished', portada: 'https://static.tvmaze.com/uploads/images/medium_portrait/1/169.jpg' },
            { fuente: 'tvmaze', externalId: '1', titulo: 'Under the Dome', inicio: 2013, fin: null, estado: 'airing', portada: null },
            { fuente: 'tvmaze', externalId: '4', titulo: 'Portada http', inicio: null, fin: 2013, estado: null, portada: null },
        ] }, obtenido: tv },
    ]);
    const al = ES.interpretarRespuesta('anilist', 200, { data: { Page: { media: [
        alMedia(21, 'One Piece', 'ONE PIECE', { status: 'RELEASING', endDate: { year: null } }),
        alMedia(30, null, 'Shingeki no Kyojin'),
        alMedia(31, '', 'Romaji tras inglés vacío'),
        alMedia(40, null, null),
        alMedia(50, 'Adulto', 'Adulto', { isAdult: true }),
        alMedia(60, 'Novela ligera', 'Novela', { format: 'NOVEL' }),
        alMedia(70, 'Sin portada', 'X', { coverImage: { large: 'javascript:alert(1)' }, status: 'HIATUS', startDate: { year: 12 } }),
    ] } } }, 'MANGA');
    tabla('AniList: title.english y si no hay romaji; A3 descarta isAdult; P10 descarta NOVEL en manga; coverImage.large (P9); años de startDate / endDate', [
        { caso: 'resultados (MANGA)', esperado: { ok: true, resultados: [
            { fuente: 'anilist', externalId: '21', titulo: 'One Piece', inicio: 1999, fin: null, estado: 'airing', portada: 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/medium/bx21.jpg' },
            { fuente: 'anilist', externalId: '30', titulo: 'Shingeki no Kyojin', inicio: 1999, fin: 2004, estado: 'finished', portada: 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/medium/bx30.jpg' },
            { fuente: 'anilist', externalId: '31', titulo: 'Romaji tras inglés vacío', inicio: 1999, fin: 2004, estado: 'finished', portada: 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/medium/bx31.jpg' },
            { fuente: 'anilist', externalId: '70', titulo: 'Sin portada', inicio: null, fin: 2004, estado: 'airing', portada: null },
        ] }, obtenido: al },
        { caso: 'P10 solo en manga: la misma NOVEL en ANIME se conserva; isAdult se descarta también en anime', esperado: [['60'], []],
            obtenido: [ES.interpretarRespuesta('anilist', 200, { data: { Page: { media: [alMedia(60, 'Novela ligera', 'N', { format: 'NOVEL' })] } } }, 'ANIME').resultados.map((r) => r.externalId),
                ES.interpretarRespuesta('anilist', 200, { data: { Page: { media: [alMedia(50, 'A', 'A', { isAdult: true })] } } }, 'ANIME').resultados.map((r) => r.externalId)] },
    ]);
    const ol = ES.interpretarRespuesta('openlibrary', 200, { numFound: 4, docs: [
        olDoc(27448, 'The Lord of the Rings'),
        olDoc(1, 'Sin portada', { cover_i: undefined, first_publish_year: undefined }),
        { key: '/books/OL1M', title: 'Edición, no obra' },
        olDoc(2, 'Portada inválida', { cover_i: -5 }),
    ] });
    tabla('Open Library: title, first_publish_year, portada -M por cover_i (P9), clave de la obra sin /works/ (P11); otra clave se descarta; estado y fin siempre null', [
        { caso: 'resultados', esperado: { ok: true, resultados: [
            { fuente: 'openlibrary', externalId: 'OL27448W', titulo: 'The Lord of the Rings', inicio: 1954, fin: null, estado: null, portada: 'https://covers.openlibrary.org/b/id/35448-M.jpg' },
            { fuente: 'openlibrary', externalId: 'OL1W', titulo: 'Sin portada', inicio: null, fin: null, estado: null, portada: null },
            { fuente: 'openlibrary', externalId: 'OL2W', titulo: 'Portada inválida', inicio: 1954, fin: null, estado: null, portada: null },
        ] }, obtenido: ol },
    ]);
    const muchos = ES.interpretarRespuesta('tvmaze', 200, Array.from({ length: 25 }, (_, i) => tvShow(i + 1, `Serie ${i + 1}`)));
    tabla('máximo 10 resultados (P6), en el orden de la fuente', [{ caso: '25 → 10', esperado: { n: 10, primero: '1', ultimo: '10' }, obtenido: { n: muchos.resultados.length, primero: muchos.resultados[0].externalId, ultimo: muchos.resultados[9].externalId } }]);
    const largo = `https://a.example/${'x'.repeat(490)}`;
    tabla('urlHttpsSegura: solo https, sin espacios ni comillas, hasta 500', [
        { caso: 'válidas', esperado: [true, true, true], obtenido: ['https://static.tvmaze.com/a/b.jpg', 'https://covers.openlibrary.org/b/id/1-M.jpg?default=false', largo.slice(0, 500)].map((u) => ES.urlHttpsSegura(u) === u) },
        { caso: 'rechazadas → null', esperado: [null, null, null, null, null, null, null, null, null],
            obtenido: ['http://static.tvmaze.com/a.jpg', 'javascript:alert(1)', 'data:image/png;base64,AAAA', 'https://', 'https://a b.jpg', 'https://a.com/"x', `${largo}xxxxxxxxxxx`, '', 42].map(ES.urlHttpsSegura) },
    ]);
    tabla('años: AAAA-MM-DD o número entre 1000 y 2999; lo demás null', [
        { caso: 'anioDe', esperado: [2008, 2008, null, null, null, null], obtenido: ['2008-01-20', 2008, '08-01-20', 999, 2008.5, null].map(ES.anioDe) },
    ]);
}

// =============================================================================================
seccion('3. Errores: nunca lanzan ni devuelven basura (interpretarRespuesta y buscarTitulos con un fetch stub)');
{
    tabla('interpretarRespuesta', [
        { caso: '429 (las 3 fuentes)', esperado: ['limite', 'limite', 'limite'], obtenido: ['tvmaze', 'anilist', 'openlibrary'].map((f) => ES.interpretarRespuesta(f, 429, null).error) },
        { caso: '500 / 503 / 404 / status 0', esperado: ['servidor', 'servidor', 'servidor', 'servidor'], obtenido: [500, 503, 404, 0].map((s) => ES.interpretarRespuesta('tvmaze', s, []).error) },
        { caso: 'AniList con errors y status 200 → servidor; con status 429 dentro → limite', esperado: ['servidor', 'limite'],
            obtenido: [ES.interpretarRespuesta('anilist', 200, { data: null, errors: [{ message: 'x', status: 400 }] }, 'ANIME').error, ES.interpretarRespuesta('anilist', 200, { data: null, errors: [{ message: 'Too Many Requests.', status: 429 }] }, 'ANIME').error] },
        { caso: 'forma inesperada → formato (TVmaze objeto, AniList sin Page, Open Library sin docs, cuerpo undefined)', esperado: ['formato', 'formato', 'formato', 'formato'],
            obtenido: [ES.interpretarRespuesta('tvmaze', 200, { show: 1 }), ES.interpretarRespuesta('anilist', 200, { data: {} }, 'ANIME'), ES.interpretarRespuesta('openlibrary', 200, { numFound: 0 }), ES.interpretarRespuesta('tvmaze', 200, undefined)].map((r) => r.error) },
        { caso: 'vacíos → ok sin resultados', esperado: [0, 0, 0], obtenido: [ES.interpretarRespuesta('tvmaze', 200, []), ES.interpretarRespuesta('anilist', 200, { data: { Page: { media: [] } } }, 'ANIME'), ES.interpretarRespuesta('openlibrary', 200, { docs: [] })].map((r) => r.resultados.length) },
        { caso: 'elementos basura (números, cadenas, arrays) → descartados, sin excepción', esperado: { ok: true, n: 0 }, obtenido: (() => { const r = ES.interpretarRespuesta('tvmaze', 200, [1, 'x', [], { show: [] }, { show: { id: -1, name: 'x' } }]); return { ok: r.ok, n: r.resultados.length }; })() },
    ]);
    const llamadas = [];
    const respuesta = (status, cuerpo, { jsonFalla = false } = {}) => async (url, init) => {
        llamadas.push({ url, method: init.method, headers: init.headers, body: init.body, signal: !!init.signal });
        return { status, json: async () => { if (jsonFalla) throw new SyntaxError('Unexpected token <'); return cuerpo; } };
    };
    const correr = async (baseFetch, args = { fuente: 'tvmaze', consulta: 'Lost' }, timeoutMs) => {
        try { return await buscarTitulos(args, { baseFetch, timeoutMs }); } catch (e) { return { lanzo: e.message }; }
    };
    const rOk = await correr(respuesta(200, [tvShow(123, 'Lost')]));
    const rAl = await correr(respuesta(200, { data: { Page: { media: [alMedia(5, 'Naruto', 'NARUTO')] } } }), { fuente: 'anilist', consulta: 'Naruto', tipoAniList: 'ANIME' });
    const rRed = await correr(async () => { throw new TypeError('Network request failed'); });
    const r429 = await correr(respuesta(429, { message: 'x' }));
    const r503 = await correr(respuesta(503, null, { jsonFalla: true }));
    const rHtml = await correr(respuesta(200, null, { jsonFalla: true }));
    const nunca = (url, init) => new Promise((_, rej) => { init.signal.addEventListener('abort', () => { const e = new Error('Aborted'); e.name = 'AbortError'; rej(e); }); });
    const t0 = Date.now();
    const rTiempo = await correr(nunca, { fuente: 'openlibrary', consulta: 'Dune' }, 40);
    const dur = Date.now() - t0;
    const n0 = llamadas.length;
    const rCorta = await correr(respuesta(200, []), { fuente: 'tvmaze', consulta: ' x ' });
    tabla('buscarTitulos (servicio real, createFetchWithTimeout real con el fetch inyectado)', [
        { caso: 'éxito TVmaze y AniList', esperado: [{ ok: true, ids: ['123'] }, { ok: true, ids: ['5'] }], obtenido: [rOk, rAl].map((r) => ({ ok: r.ok, ids: (r.resultados || []).map((x) => x.externalId) })) },
        { caso: 'la petición: GET a TVmaze / POST a AniList con su cuerpo, con señal de aborto (tiempo límite)', esperado: [{ url: 'https://api.tvmaze.com/search/shows?q=Lost', method: 'GET', body: undefined, signal: true }, { url: 'https://graphql.anilist.co', method: 'POST', cuerpo: true, signal: true }],
            obtenido: [{ url: llamadas[0].url, method: llamadas[0].method, body: llamadas[0].body, signal: llamadas[0].signal }, { url: llamadas[1].url, method: llamadas[1].method, cuerpo: JSON.parse(llamadas[1].body).variables.search === 'Naruto', signal: llamadas[1].signal }] },
        { caso: 'red caída → sinRed; 429 → limite; 503 sin JSON → servidor; 200 con HTML → formato (sin excepción)', esperado: [{ ok: false, error: 'sinRed' }, { ok: false, error: 'limite' }, { ok: false, error: 'servidor' }, { ok: false, error: 'formato' }], obtenido: [rRed, r429, r503, rHtml] },
        { caso: 'tiempo agotado (temporizador real de 40 ms acortado por parámetro; el tope de la app es 10 s) → tiempo', esperado: { r: { ok: false, error: 'tiempo' }, tope: 10000, rapido: true }, obtenido: { r: rTiempo, tope: ES.TIEMPO_LIMITE_MS, rapido: dur < 2000 } },
        { caso: 'consulta de 1 letra → consultaCorta y NINGUNA petición', esperado: { r: { ok: false, error: 'consultaCorta' }, nuevas: 0 }, obtenido: { r: rCorta, nuevas: llamadas.length - n0 } },
        { caso: 'ninguna petición lleva Authorization, apikey ni un @ en sus cabeceras', esperado: true, obtenido: llamadas.every((l) => !Object.keys(l.headers || {}).some((k) => /authorization|apikey/i.test(k)) && !Object.values(l.headers || {}).some((v) => /@|bearer/i.test(v))) },
    ]);
    tabla('mensajes en español para cada error (la pantalla los muestra como texto; nunca bloquean el guardado)', [
        { caso: 'textos', esperado: ['Sin conexión: puedes guardar el título a mano.', 'La búsqueda tardó demasiado. Intenta de nuevo.', 'Demasiadas búsquedas seguidas. Espera un minuto.', 'El servicio no respondió bien. Intenta más tarde.', 'El servicio no respondió bien. Intenta más tarde.', 'Escribe al menos 2 letras.'],
            obtenido: ['sinRed', 'tiempo', 'limite', 'servidor', 'formato', 'consultaCorta'].map((e) => T.errores[e]) },
        { caso: 'D10: atribución por fuente y la página que abre (P8)', esperado: [['Datos de TVmaze (CC BY-SA 4.0)', 'Datos de AniList', 'Datos de Open Library'], ['https://www.tvmaze.com', 'https://anilist.co', 'https://openlibrary.org']],
            obtenido: [ES.FUENTES.map((f) => ES.TEXTO_ATRIBUCION[f]), ES.FUENTES.map((f) => ES.URL_FUENTE[f])] },
    ]);
}

// =============================================================================================
seccion('4. Del resultado al formulario: P2, P12, A9, P4, A1, D6, validarExterno (P7 + A2) y el control (A4, P6)');
{
    const serieFin = { fuente: 'tvmaze', externalId: '169', titulo: 'Breaking Bad', inicio: 2008, fin: 2013, estado: 'finished', portada: null };
    const serieEnCurso = { ...serieFin, externalId: '1', titulo: 'Under the Dome', fin: 2014, estado: 'airing' };
    const manga = { fuente: 'anilist', externalId: '21', titulo: 'One Piece', inicio: 1997, fin: null, estado: 'airing', portada: null };
    const mangaFin = { fuente: 'anilist', externalId: '30', titulo: 'Berserk', inicio: 1989, fin: 2021, estado: 'finished', portada: null };
    const libro = { fuente: 'openlibrary', externalId: 'OL1W', titulo: 'Dune', inicio: 1965, fin: null, estado: null, portada: null };
    const vacio = { titulo: 'mi título', inicio: '', fin: '' };
    tabla('aplicarResultado: al crear llena el título; al editar lo conserva; años solo si están vacíos; fin solo con finished (P12, A9)', [
        { caso: 'crear, serie finalizada, años vacíos', esperado: { titulo: 'Breaking Bad', inicio: '2008', fin: '2013' }, obtenido: ES.aplicarResultado(vacio, serieFin, 'crear') },
        { caso: 'editar: el título no cambia', esperado: { titulo: 'mi título', inicio: '2008', fin: '2013' }, obtenido: ES.aplicarResultado(vacio, serieFin, 'editar') },
        { caso: 'años ya escritos: no se tocan', esperado: { titulo: 'Breaking Bad', inicio: '2000', fin: '2001' }, obtenido: ES.aplicarResultado({ titulo: '', inicio: '2000', fin: 2001 }, serieFin, 'crear') },
        { caso: 'en emisión: fin vacío aunque la fuente traiga año', esperado: { titulo: 'Under the Dome', inicio: '2008', fin: '' }, obtenido: ES.aplicarResultado(vacio, serieEnCurso, 'crear') },
        { caso: 'A9 manga en publicación: inicio ← startDate, fin vacío', esperado: { titulo: 'One Piece', inicio: '1997', fin: '' }, obtenido: ES.aplicarResultado(vacio, manga, 'crear') },
        { caso: 'A9 manga finalizado: fin ← endDate', esperado: { titulo: 'Berserk', inicio: '1989', fin: '2021' }, obtenido: ES.aplicarResultado(vacio, mangaFin, 'crear') },
        { caso: 'libro: inicio ← first_publish_year, nunca fin', esperado: { titulo: 'Dune', inicio: '1965', fin: '' }, obtenido: ES.aplicarResultado(vacio, libro, 'crear') },
        { caso: 'espacios cuentan como vacío; null → texto vacío', esperado: { titulo: 'mi título', inicio: '1965', fin: '' }, obtenido: ES.aplicarResultado({ titulo: 'mi título', inicio: '  ', fin: null }, libro, 'editar') },
    ]);
    const ext = (f) => ({ external_source: f, external_id: '1', cover_url: null, release_status: null });
    tabla('externalSigueValido (P4), seQuitanDatosExternos (A1) y puedeBuscarAlEditar (D6)', [
        { caso: 'sigue valiendo: serie+tvmaze, manga+anilist, libro+openlibrary', esperado: [true, true, true], obtenido: [ES.externalSigueValido('series', null, ext('tvmaze')), ES.externalSigueValido('reading', 'manga', ext('anilist')), ES.externalSigueValido('reading', 'book', ext('openlibrary'))] },
        { caso: 'deja de valer: serie → anime, libro → manga, libro → cómic, sin externo', esperado: [false, false, false, false], obtenido: [ES.externalSigueValido('anime', null, ext('tvmaze')), ES.externalSigueValido('reading', 'manga', ext('openlibrary')), ES.externalSigueValido('reading', 'comic', ext('openlibrary')), ES.externalSigueValido('series', null, null)] },
        { caso: 'A1: guardado libro (openlibrary) → manga / cómic / libro; sin metadatos → nunca', esperado: [true, true, false, false], obtenido: [ES.seQuitanDatosExternos({ external_source: 'openlibrary' }, 'reading', 'manga'), ES.seQuitanDatosExternos({ external_source: 'openlibrary' }, 'reading', 'comic'), ES.seQuitanDatosExternos({ external_source: 'openlibrary' }, 'reading', 'book'), ES.seQuitanDatosExternos({ external_source: null }, 'reading', 'manga')] },
        { caso: 'D6: buscar al editar solo sin external_source', esperado: [true, false, true], obtenido: [ES.puedeBuscarAlEditar({ external_source: null }), ES.puedeBuscarAlEditar({ external_source: 'tvmaze' }), ES.puedeBuscarAlEditar(null)] },
        { caso: 'externoDeResultado', esperado: { external_source: 'tvmaze', external_id: '169', cover_url: null, release_status: 'finished' }, obtenido: ES.externoDeResultado(serieFin) },
    ]);
    const b = { external_source: 'tvmaze', external_id: '169', cover_url: 'https://static.tvmaze.com/x.jpg', release_status: 'airing' };
    tabla('validarExterno = los CHECK del servidor (P7 + A2): null = válido; si no, el código', [
        { caso: 'válidos (completo, sin portada ni estado, id de 64)', esperado: [null, null, null], obtenido: [b, { ...b, cover_url: null, release_status: null }, { ...b, external_id: 'x'.repeat(64) }].map(ES.validarExterno) },
        { caso: 'inválidos', esperado: ['forma', 'fuente', 'fuente', 'id', 'id', 'id', 'id', 'portada', 'portada', 'estado', 'estado'],
            obtenido: [null, { ...b, external_source: 'tmdb' }, { ...b, external_source: null }, { ...b, external_id: '' }, { ...b, external_id: 'x'.repeat(65) }, { ...b, external_id: ' 1' }, { ...b, external_id: 169 }, { ...b, cover_url: 'http://x.jpg' }, { ...b, cover_url: `https://a.com/${'x'.repeat(500)}` }, { ...b, release_status: 'AIRING' }, { ...b, release_status: '' }].map(ES.validarExterno) },
        { caso: 'checkExterno: además la fuente debe ser la del tipo (serie con AniList → lanza); null → null', esperado: ['lanza', 'ok', null],
            obtenido: [(() => { try { ES.checkExterno('series', null, { ...b, external_source: 'anilist' }); return 'ok'; } catch { return 'lanza'; } })(), (() => { try { ES.checkExterno('series', null, b); return 'ok'; } catch { return 'lanza'; } })(), ES.checkExterno('series', null, null)] },
        { caso: 'columnasExternas(null) = las 4 en NULL (A1)', esperado: { external_source: null, external_id: null, cover_url: null, release_status: null }, obtenido: ES.columnasExternas(null) },
    ]);
    // A4 / P6: el control con un buscar inyectado que el arnés resuelve a mano.
    const pendientes = [];
    const buscarFalso = (args) => new Promise((resolve) => pendientes.push({ args, resolve }));
    const ok1 = { ok: true, resultados: [serieFin] };
    const C = ES.crearControlBusqueda(buscarFalso);
    const aplicadas = [];
    const p1 = C.buscar({ q: 'a' }, (r) => aplicadas.push(['1', r.ok]));
    const p2 = await C.buscar({ q: 'b' }, (r) => aplicadas.push(['2', r.ok]));
    const enVuelo = pendientes.length;
    pendientes[0].resolve(ok1);
    const r1 = await p1;
    // Respuesta tardía tras cerrar el panel / el formulario (invalidar): se ignora.
    const p3 = C.buscar({ q: 'c' }, (r) => aplicadas.push(['3', r.ok]));
    C.invalidar();
    pendientes[1].resolve(ok1);
    const r3 = await p3;
    // Búsqueda más nueva con la vieja en vuelo (tras invalidar): la nueva se aplica, la vieja no.
    const p4 = C.buscar({ q: 'd' }, (r) => aplicadas.push(['4', r.ok]));
    C.invalidar();
    const p5 = C.buscar({ q: 'e' }, (r) => aplicadas.push(['5', r.ok]));
    pendientes[3].resolve(ok1);
    pendientes[2].resolve(ok1);
    const [r4, r5] = [await p4, await p5];
    // Un buscar que lanza: el control lo convierte en error 'servidor' y libera la guarda.
    const C2 = ES.crearControlBusqueda(async () => { throw new Error('x'); });
    let err = null;
    const r6 = await C2.buscar({}, (r) => { err = r; });
    tabla('A4 / P6: control de la búsqueda (turnos y guarda contra el doble toque)', [
        { caso: 'dos «Buscar» en el mismo frame → 1 petición; el segundo, ocupado', esperado: { segundo: 'ocupado', enVuelo: 1, primero: 'aplicada' }, obtenido: { segundo: p2, enVuelo, primero: r1 } },
        { caso: 'respuesta tardía tras cerrar el panel o el formulario → ignorada, no se aplica', esperado: 'ignorada', obtenido: r3 },
        { caso: 'búsqueda más nueva: la vieja (que llega después) se ignora y la nueva se aplica', esperado: { vieja: 'ignorada', nueva: 'aplicada' }, obtenido: { vieja: r4, nueva: r5 } },
        { caso: 'solo se aplicaron la 1 y la 5', esperado: [['1', true], ['5', true]], obtenido: aplicadas },
        { caso: 'un buscar que lanza → error servidor, sin excepción; la guarda queda libre', esperado: { r: 'aplicada', err: { ok: false, error: 'servidor' }, ocupado: false }, obtenido: { r: r6, err, ocupado: C2.ocupado() } },
    ]);
    // Control negativo: sin la guarda (un control que no comprueba enCurso) salen 2 peticiones.
    const sinGuarda = (buscar) => ({ buscar: (a, ap) => buscar(a).then(ap) });
    let n = 0;
    const SG = sinGuarda(async () => { n++; return ok1; });
    await Promise.all([SG.buscar({}, () => {}), SG.buscar({}, () => {})]);
    check('control negativo: sin la guarda, dos toques en el mismo frame → 2 peticiones', n === 2);
}

// =============================================================================================
// Entorno real: un dispositivo con la app nueva y la cuenta vinculada.
async function entorno(uid = UID) {
    const dev = await D.newDevice(`bd-${++nBD}`);
    const usar = () => D.use(dev);
    usar();
    const db = new Proxy(dev.svc, { get(t, p) { const v = t[p]; return typeof v === 'function' ? (...a) => { usar(); return v.apply(t, a); } : v; } });
    const r = await quiet(() => db.createLinkedUser(uid, 'prueba@ejemplo.test'));
    if (!r.success) throw new Error('createLinkedUser falló');
    const ok = (res, que) => { if (!res || !res.success) throw new Error(`${que}: ${res && res.error}`); return res; };
    const uno = async (sql, a = []) => { usar(); const x = await dev.svc.db.getFirstAsync(sql, a); return x ? { ...x } : null; };
    const todas = async (sql, a = []) => { usar(); return (await dev.svc.db.getAllAsync(sql, a)).map((x) => ({ ...x })); };
    const marcaOutbox = async () => (await uno('SELECT COALESCE(MAX(id), 0) m FROM outbox')).m;
    const outboxDesde = async (m) => {
        const x = await todas('SELECT table_name t, COUNT(*) n FROM outbox WHERE id > ? GROUP BY table_name, row_id ORDER BY table_name', [m]);
        return { filas: x.length, tablas: x.map((y) => y.t), repetidas: x.some((y) => y.n > 1) };
    };
    const titulo = async (title) => uno(`SELECT id, type, title, subtype, start_year, end_year, ${EXT_COLS.join(', ')} FROM backlog WHERE title = ? AND deleted_at IS NULL`, [title]);
    const externas = async (id) => { const x = await uno(`SELECT ${EXT_COLS.join(', ')} FROM backlog WHERE id = ?`, [id]); return x; };
    const fila = async (id) => (await db.getBacklogItems(uid, (await uno('SELECT type FROM backlog WHERE id = ?', [id])).type, 'Total', 'created_at', 'DESC', null, 'Todos')).data.find((x) => x.id === id);
    const conteo = async () => (await uno('SELECT (SELECT COUNT(*) FROM backlog) b, (SELECT COUNT(*) FROM outbox) o')).b;
    const catVideo = async (name = `Video ${++nBD}`, type = 'video') => {
        const res = ok(await quiet(() => db.addEntertainmentCategory(uid, { name, type, startDate: '2026-11-01', daysOfWeek: TODOS, frequency: type === 'reading' ? 1 : 0, seriesCount: 5, description: null })), 'cat');
        return (await db.getEntertainmentCategories(uid)).categories.find((c) => c.id === res.id);
    };
    return { dev, db, uid, usar, ok, uno, todas, marcaOutbox, outboxDesde, titulo, externas, fila, conteo, catVideo };
}
const EXT_TV = { external_source: 'tvmaze', external_id: '169', cover_url: 'https://static.tvmaze.com/uploads/images/medium_portrait/1/169.jpg', release_status: 'finished' };
const EXT_OL = { external_source: 'openlibrary', external_id: 'OL27448W', cover_url: 'https://covers.openlibrary.org/b/id/8000-M.jpg', release_status: null };
const EXT_AL = { external_source: 'anilist', external_id: '21', cover_url: null, release_status: 'airing' };
const NULAS = { external_source: null, external_id: null, cover_url: null, release_status: null };

seccion('5. Repositorio real: alta y edición con y sin metadatos (una transacción, outbox), rechazo sin escribir, D6, A1, P3');
{
    const E = await entorno();
    const m0 = await E.marcaOutbox();
    const a1 = await E.db.addBacklogItem(E.uid, { type: 'series', title: 'Breaking Bad', start_year: 2008, end_year: 2013, tags: [], externo: EXT_TV });
    const o1 = await E.outboxDesde(m0);
    const t1 = await E.titulo('Breaking Bad');
    const m1 = await E.marcaOutbox();
    const a2 = await E.db.addBacklogItem(E.uid, { type: 'series', title: 'Sin buscar', tags: [] });
    const o2 = await E.outboxDesde(m1);
    const t2 = await E.titulo('Sin buscar');
    tabla('alta con y sin metadatos', [
        { caso: 'con: una fila con las 4 columnas y UNA entrada de outbox (backlog)', esperado: { ok: true, ext: EXT_TV, outbox: { filas: 1, tablas: ['backlog'], repetidas: false } }, obtenido: { ok: a1.success, ext: { external_source: t1.external_source, external_id: t1.external_id, cover_url: t1.cover_url, release_status: t1.release_status }, outbox: o1 } },
        { caso: 'sin: las 4 en NULL, una entrada', esperado: { ok: true, ext: NULAS, outbox: { filas: 1, tablas: ['backlog'], repetidas: false } }, obtenido: { ok: a2.success, ext: await E.externas(t2.id), outbox: o2 } },
    ]);
    const malos = [
        ['portada http', { ...EXT_TV, cover_url: 'http://x.jpg' }],
        ['fuente desconocida', { ...EXT_TV, external_source: 'tmdb' }],
        ['id vacío', { ...EXT_TV, external_id: '' }],
        ['estado en mayúsculas', { ...EXT_TV, release_status: 'FINISHED' }],
        ['fuente de otro tipo (serie con AniList)', EXT_AL],
    ];
    const filasMalas = [];
    for (const [caso, externo] of malos) {
        const antes = { b: await E.conteo(), o: await E.marcaOutbox() };
        const r = await quiet(() => E.db.addBacklogItem(E.uid, { type: 'series', title: `Basura ${caso}`, tags: [], externo }));
        filasMalas.push({ caso, esperado: { ok: false, b: antes.b, o: antes.o }, obtenido: { ok: r.success, b: await E.conteo(), o: await E.marcaOutbox() } });
    }
    tabla('externo inválido → la alta falla y no escribe nada (ni la fila ni la outbox)', filasMalas);

    // Edición sin externo conserva; D6: con external_source no se agrega otro; sin él, sí.
    const m2 = await E.marcaOutbox();
    const e1 = await E.db.updateBacklogItem(t1.id, { title: 'Breaking Bad', start_year: 2008, end_year: 2013, subtype: null, tags: [] });
    const conserva = await E.externas(t1.id);
    const o3 = await E.outboxDesde(m2);
    const antesD6 = { o: await E.marcaOutbox(), ext: await E.externas(t1.id) };
    const e2 = await quiet(() => E.db.updateBacklogItem(t1.id, { title: 'Breaking Bad', subtype: null, tags: [], externo: { ...EXT_TV, external_id: '999' } }));
    const trasD6 = { o: await E.marcaOutbox(), ext: await E.externas(t1.id) };
    const m3 = await E.marcaOutbox();
    const e3 = await E.db.updateBacklogItem(t2.id, { title: 'Sin buscar', subtype: null, tags: [], externo: EXT_TV });
    const o4 = await E.outboxDesde(m3);
    tabla('edición: sin externo conserva; D6 (con external_source → rechazo sin escribir; sin él → se agregan)', [
        { caso: 'editar sin elegir nada: las 4 columnas se conservan; una entrada', esperado: { ok: true, ext: EXT_TV, outbox: { filas: 1, tablas: ['backlog'], repetidas: false } }, obtenido: { ok: e1.success, ext: conserva, outbox: o3 } },
        { caso: 'D6: editar con externo un título que ya lo tiene → falla, nada cambia', esperado: { ok: false, igual: true, outbox: true }, obtenido: { ok: e2.success, igual: igual(antesD6.ext, trasD6.ext), outbox: antesD6.o === trasD6.o } },
        { caso: 'D6: editar con externo un título sin external_source → se escriben; una entrada', esperado: { ok: true, ext: EXT_TV, outbox: { filas: 1, tablas: ['backlog'], repetidas: false } }, obtenido: { ok: e3.success, ext: await E.externas(t2.id), outbox: o4 } },
    ]);
    // A1: libro con metadatos de Open Library → manga / cómic quita las 4 en la misma escritura.
    const filasA1 = [];
    for (const [nuevo, quita] of [['manga', true], ['comic', true], ['book', false]]) {
        await E.db.addBacklogItem(E.uid, { type: 'reading', subtype: 'book', title: `Libro A1 ${nuevo}`, tags: [], externo: EXT_OL });
        const t = await E.titulo(`Libro A1 ${nuevo}`);
        const m = await E.marcaOutbox();
        const r = await E.db.updateBacklogItem(t.id, { title: t.title, subtype: nuevo, tags: [] });
        filasA1.push({ caso: `libro → ${nuevo}`, esperado: { ok: true, ext: quita ? NULAS : EXT_OL, subtipo: nuevo, outbox: { filas: 1, tablas: ['backlog'], repetidas: false } }, obtenido: { ok: r.success, ext: await E.externas(t.id), subtipo: (await E.titulo(t.title)).subtype, outbox: await E.outboxDesde(m) } });
    }
    const tm = await E.titulo('Libro A1 manga');
    const rBuscarOtraVez = await E.db.updateBacklogItem(tm.id, { title: tm.title, subtype: 'manga', tags: [], externo: EXT_AL });
    filasA1.push({ caso: 'después de A1, D6 permite buscar de nuevo (manga + AniList)', esperado: { ok: true, ext: EXT_AL }, obtenido: { ok: rBuscarOtraVez.success, ext: await E.externas(tm.id) } });
    tabla('A1: cambiar el subtipo a otra fuente quita los metadatos en la misma escritura (una entrada de outbox)', filasA1);
    // P3: findBacklogByExternal.
    await E.db.addBacklogItem(E.uid, { type: 'anime', title: 'One Piece anime', tags: [], externo: { ...EXT_AL } });
    const borrar = await E.titulo('One Piece anime');
    await E.db.addBacklogItem(E.uid, { type: 'anime', title: 'One Piece borrado', tags: [], externo: { ...EXT_AL } });
    const borrado = await E.titulo('One Piece borrado');
    await quiet(() => E.db.deleteBacklogItem(borrado.id));
    const busca = async (type, s, id, ex = null) => (await E.db.findBacklogByExternal(E.uid, type, s, id, ex)).data.map((x) => x.title);
    tabla('P3: findBacklogByExternal (solo lectura): vivos del mismo tipo con la misma fuente e id', [
        { caso: 'anime anilist 21 → el vivo (no el borrado)', esperado: ['One Piece anime'], obtenido: await busca('anime', 'anilist', '21') },
        { caso: 'mismo id en lectura (manga) → el de lectura, no el anime', esperado: ['Libro A1 manga'], obtenido: await busca('reading', 'anilist', '21') },
        { caso: 'excluyendo el propio id al editar → ninguno', esperado: [], obtenido: await busca('anime', 'anilist', '21', borrar.id) },
        { caso: 'otra fuente u otro id → ninguno', esperado: [[], []], obtenido: [await busca('anime', 'tvmaze', '21'), await busca('anime', 'anilist', '22')] },
        { caso: 'la fachada no la encola (no está en QUEUED_MUTATIONS)', esperado: false, obtenido: /'findBacklogByExternal'/.test(leer('src/services/db.js').slice(leer('src/services/db.js').indexOf('QUEUED_MUTATIONS'))) },
    ]);
}

// =============================================================================================
seccion('6. «Nuevo título» con metadatos (una transacción) y P2 con un título vinculado (D4)');
{
    const E = await entorno();
    const cat = await E.catVideo('Video 7.8a');
    tabla('validateNewTitle con externo: pasa solo si sigue valiendo; sin él, la forma de antes', [
        { caso: 'anime + AniList', esperado: { newTitle: { type: 'anime', subtype: null, start_year: 1999, externo: EXT_AL } }, obtenido: motorVinculo.validateNewTitle({ categoryType: 'video', title: 'One Piece', type: 'anime', startYear: '1999', externo: EXT_AL }) },
        { caso: 'serie + AniList (no vale) → sin externo', esperado: { newTitle: { type: 'series', subtype: null, start_year: null } }, obtenido: motorVinculo.validateNewTitle({ categoryType: 'video', title: 'X', type: 'series', externo: EXT_AL }) },
        { caso: 'lectura libro + Open Library / cómic + Open Library', esperado: [true, false], obtenido: [!!motorVinculo.validateNewTitle({ categoryType: 'reading', title: 'X', subtype: 'book', externo: EXT_OL }).newTitle.externo, 'externo' in motorVinculo.validateNewTitle({ categoryType: 'reading', title: 'X', subtype: 'comic', externo: EXT_OL }).newTitle] },
        { caso: 'sin externo: exactamente { type, subtype, start_year }', esperado: { newTitle: { type: 'anime', subtype: null, start_year: null } }, obtenido: motorVinculo.validateNewTitle({ categoryType: 'video', title: 'X', type: 'anime' }) },
    ]);
    const m0 = await E.marcaOutbox();
    const nt = motorVinculo.validateNewTitle({ categoryType: 'video', title: 'Breaking Bad', type: 'series', startYear: '2008', externo: EXT_TV }).newTitle;
    const r = await E.db.addSeriesWithSeasons({ category_id: cat.id, name: 'Breaking Bad', description: '', status: 'Nueva', current_season: 1, current_episode: 1, total_seasons: 1 }, [{ season_number: 1, episode_count: 7, has_episode_zero: 0 }], { newTitle: nt });
    const o = await E.outboxDesde(m0);
    const t = await E.titulo('Breaking Bad');
    const serie = await E.uno('SELECT id, name, backlog_id FROM series WHERE name = ?', ['Breaking Bad']);
    tabla('«Nuevo título» desde Series con metadatos', [
        { caso: 'título vinculado con las 4 columnas, el año y Mirando; una entrada de outbox por fila (backlog, series, seasons)', esperado: { ok: true, ext: EXT_TV, start: 2008, vinculado: true, estado: 'Mirando', outbox: { filas: 3, tablas: ['backlog', 'seasons', 'series'], repetidas: false } },
            obtenido: { ok: r.success, ext: await E.externas(t.id), start: t.start_year, vinculado: serie.backlog_id === t.id, estado: (await E.uno('SELECT status FROM backlog WHERE id = ?', [t.id])).status, outbox: o } },
    ]);
    // Externo inválido en el Nuevo título → nada se escribe (ni título, ni serie, ni temporadas).
    const antes = await E.uno('SELECT (SELECT COUNT(*) FROM backlog) b, (SELECT COUNT(*) FROM series) s, (SELECT COUNT(*) FROM seasons) t, (SELECT COUNT(*) FROM outbox) o');
    const malo = await quiet(() => E.db.addSeriesWithSeasons({ category_id: cat.id, name: 'Basura', description: '', status: 'Nueva', current_season: 1, current_episode: 1, total_seasons: 1 }, [{ season_number: 1, episode_count: 3, has_episode_zero: 0 }], { newTitle: { type: 'series', subtype: null, start_year: null, externo: { ...EXT_TV, cover_url: 'http://x' } } }));
    const despues = await E.uno('SELECT (SELECT COUNT(*) FROM backlog) b, (SELECT COUNT(*) FROM series) s, (SELECT COUNT(*) FROM seasons) t, (SELECT COUNT(*) FROM outbox) o');
    check('«Nuevo título» con un externo inválido: falla en la misma transacción y no escribe nada', !malo.success && igual(antes, despues), JSON.stringify({ antes, despues }));
    // P2 / D4: agregar metadatos a un título vinculado no cambia el nombre de la serie; editar el título sí.
    const r2 = await E.db.addSeriesWithSeasons({ category_id: cat.id, name: 'Lost', description: '', status: 'Nueva', current_season: 1, current_episode: 1, total_seasons: 1 }, [{ season_number: 1, episode_count: 5, has_episode_zero: 0 }], { newTitle: { type: 'series', subtype: null, start_year: null } });
    const lost = await E.titulo('Lost');
    const m1 = await E.marcaOutbox();
    const p2a = await E.db.updateBacklogItem(lost.id, { title: 'Lost', subtype: null, tags: [], externo: { ...EXT_TV, external_id: '123' } });
    const oA = await E.outboxDesde(m1);
    const nombreA = (await E.uno('SELECT name FROM series WHERE backlog_id = ?', [lost.id])).name;
    const m2 = await E.marcaOutbox();
    const p2b = await E.db.updateBacklogItem(lost.id, { title: 'Lost (2004)', subtype: null, tags: [] });
    const oB = await E.outboxDesde(m2);
    const nombreB = (await E.uno('SELECT name FROM series WHERE backlog_id = ?', [lost.id])).name;
    tabla('P2 con un título vinculado (D4)', [
        { caso: 'agregar metadatos al editar: el título y el nombre de la serie no cambian; solo backlog en la outbox', esperado: { ok: true, nombre: 'Lost', ext: { ...EXT_TV, external_id: '123' }, outbox: { filas: 1, tablas: ['backlog'], repetidas: false } }, obtenido: { ok: r2.success && p2a.success, nombre: nombreA, ext: await E.externas(lost.id), outbox: oA } },
        { caso: 'editar el título a mano: D4 cambia el nombre de la serie en la misma transacción; los metadatos se conservan', esperado: { ok: true, nombre: 'Lost (2004)', ext: { ...EXT_TV, external_id: '123' }, outbox: { filas: 2, tablas: ['backlog', 'series'], repetidas: false } }, obtenido: { ok: p2b.success, nombre: nombreB, ext: await E.externas(lost.id), outbox: oB } },
    ]);
}

// =============================================================================================
seccion('7. Pantallas reales: handleAddItem (P3), handleElegirExterno, handleSave de Series y Lectura (A8) y handleNewType (P4)');
const FORM_VACIO = { title: '', year: '', format: '24 min', start_year: '', end_year: '', subtype: null, tags: [], externo: null, externoTitulo: '' };
{
    const E = await entorno();
    // Pendiente: un estado mínimo del formulario con setters que registran.
    const pantallaPendiente = (formData, { editingItem = null, eleccion = [] } = {}) => {
        const H = hojas(eleccion);
        const S = { formData, modal: true, editing: editingItem };
        const pool = {
            ...MODULOS, db: E.db, user: { id: E.uid }, ...H, FORM_VACIO, activeTab: formData.type || 'series', editingItem,
            setModalVisible: (v) => { S.modal = v; }, setEditingItem: (v) => { S.editing = v; }, setFormData: (v) => { S.formData = v; },
            loadItems: () => {}, setActiveStatus: () => {}, setActiveTab: () => {},
            formData,
        };
        return { H, S, handleAddItem: inst(BACKLOG, 'handleAddItem', pool), handleElegirExterno: inst(BACKLOG, 'handleElegirExterno', pool), handleQuitarExterno: inst(BACKLOG, 'handleQuitarExterno', pool) };
    };
    // 1) Elegir al crear y guardar.
    const res = { fuente: 'tvmaze', externalId: '169', titulo: 'Breaking Bad', inicio: 2008, fin: 2013, estado: 'finished', portada: EXT_TV.cover_url };
    const P1 = pantallaPendiente({ ...FORM_VACIO, type: 'series', title: 'breaking' });
    P1.handleElegirExterno(res);
    const elegido = P1.S.formData;
    const P1b = pantallaPendiente(elegido);
    await quiet(() => P1b.handleAddItem());
    const g1 = await E.titulo('Breaking Bad');
    tabla('Pendiente: elegir un resultado al crear (P2, P12) y guardar', [
        { caso: 'el formulario queda con el título, los años y el externo', esperado: { title: 'Breaking Bad', start_year: '2008', end_year: '2013', externo: EXT_TV, externoTitulo: 'Breaking Bad' }, obtenido: { title: elegido.title, start_year: elegido.start_year, end_year: elegido.end_year, externo: elegido.externo, externoTitulo: elegido.externoTitulo } },
        { caso: 'guardar: la fila con los metadatos, sin hojas, el formulario cerrado', esperado: { ext: EXT_TV, hojas: [], modal: false }, obtenido: { ext: g1 && await E.externas(g1.id), hojas: P1b.H.registro, modal: P1b.S.modal } },
    ]);
    // 2) P3: ya existe → «Ya está en Pendiente»: Cancelar no escribe; Guardar igual sí.
    const nAntes = (await E.uno("SELECT COUNT(*) n FROM backlog WHERE external_id = '169'")).n;
    const P2 = pantallaPendiente({ ...elegido, title: 'Breaking Bad otra vez' }, { eleccion: ['Cancelar'] });
    await quiet(() => P2.handleAddItem());
    const nCancelar = (await E.uno("SELECT COUNT(*) n FROM backlog WHERE external_id = '169'")).n;
    const P3 = pantallaPendiente({ ...elegido, title: 'Breaking Bad otra vez' }, { eleccion: ['Guardar igual'] });
    await quiet(() => P3.handleAddItem());
    const nGuardar = (await E.uno("SELECT COUNT(*) n FROM backlog WHERE external_id = '169'")).n;
    tabla('P3: «Ya está en Pendiente» antes de guardar', [
        { caso: 'la hoja (título, mensaje con el título existente, botones)', esperado: [{ titulo: 'Ya está en Pendiente', mensaje: '«Breaking Bad» ya está en Pendiente con los mismos datos de internet.', botones: ['Guardar igual', 'Cancelar'] }], obtenido: P2.H.registro },
        { caso: 'Cancelar no escribe y deja el formulario abierto; Guardar igual guarda (sin UNIQUE)', esperado: { cancelar: nAntes, modal: true, guardar: nAntes + 1 }, obtenido: { cancelar: nCancelar, modal: P2.S.modal, guardar: nGuardar } },
    ]);
    // 3) Editar: el título no cambia (P2); al editarse a sí mismo no se avisa (excluye su id); quitar.
    const sinMeta = (await E.db.addBacklogItem(E.uid, { type: 'series', title: 'Mi serie', tags: [] })) && await E.titulo('Mi serie');
    const item = await E.fila(sinMeta.id);
    const P4 = pantallaPendiente({ ...FORM_VACIO, type: 'series', title: 'Mi serie' }, { editingItem: item });
    P4.handleElegirExterno({ ...res, externalId: '500', titulo: 'Otro nombre' });
    const P4b = pantallaPendiente(P4.S.formData, { editingItem: item });
    await quiet(() => P4b.handleAddItem());
    const P5 = pantallaPendiente({ ...elegido }, {});
    P5.handleQuitarExterno();
    tabla('Pendiente: editar (P2) y quitar', [
        { caso: 'editar: el título se conserva; se guardan los metadatos; sin hojas', esperado: { title: 'Mi serie', ext: { ...EXT_TV, external_id: '500' }, hojas: [] }, obtenido: { title: (await E.uno('SELECT title FROM backlog WHERE id = ?', [sinMeta.id])).title, ext: await E.externas(sinMeta.id), hojas: P4b.H.registro } },
        { caso: '«Quitar» limpia el externo del formulario (el título y los años quedan)', esperado: { externo: null, externoTitulo: '', title: 'Breaking Bad' }, obtenido: { externo: P5.S.formData.externo, externoTitulo: P5.S.formData.externoTitulo, title: P5.S.formData.title } },
    ]);
    // 4) Tipo cambiado tras elegir (P4): el externo del formulario no vale para anime → se guarda sin metadatos.
    const P6 = pantallaPendiente({ ...elegido, type: 'anime', title: 'Cambié el tipo' });
    await quiet(() => P6.handleAddItem());
    const g6 = await E.titulo('Cambié el tipo');
    check('P4: con el tipo cambiado después de elegir, se guarda sin metadatos (nunca basura) y sin hoja', igual(await E.externas(g6.id), NULAS) && P6.H.registro.length === 0);

    // Series y Lectura: handleSave real con «Nuevo título» (A8).
    const guardar = async (cat, archivo, { name, newType, newExterno = null, eleccion = [] }) => {
        const H = hojas(eleccion);
        const originalList = (await E.db.getSeriesByCategory(cat.id)).data || [];
        const pool = {
            ...MODULOS, db: E.db, user: { id: E.uid }, ...H,
            name, description: '', status: 'Nueva', seasons: [{ number: 1, episodes: '4' }], currentSeason: 1, currentEpisode: 1,
            isEditing: false, editingSeriesId: null, originalList, category: cat, currentCategory: cat,
            link: { mode: 'nuevo' }, newType, newStartYear: '', newExterno, readWhole: false,
            setModalVisible: () => {}, fetchSeries: () => {}, resetForm: () => {},
        };
        await quiet(() => inst(archivo, 'handleSave', pool)());
        return H.registro;
    };
    const catV = await E.catVideo('Video A8');
    const catL = await E.catVideo('Lectura A8', 'reading');
    await E.db.addBacklogItem(E.uid, { type: 'anime', title: 'Naruto en Pendiente', tags: [], externo: { ...EXT_AL, external_id: '20' } });
    await E.db.addBacklogItem(E.uid, { type: 'reading', subtype: 'book', title: 'Dune en Pendiente', tags: [], externo: { ...EXT_OL, external_id: 'OL9W' } });
    const nSeries = async (n) => (await E.uno('SELECT COUNT(*) c FROM series WHERE name = ? AND deleted_at IS NULL', [n])).c;
    const hV1 = await guardar(catV, SERIES, { name: 'Naruto', newType: 'anime', newExterno: { ...EXT_AL, external_id: '20' }, eleccion: ['Cancelar'] });
    const cV1 = await nSeries('Naruto');
    const hV2 = await guardar(catV, SERIES, { name: 'Naruto', newType: 'anime', newExterno: { ...EXT_AL, external_id: '20' }, eleccion: ['Guardar igual'] });
    const cV2 = await nSeries('Naruto');
    const nV = await E.titulo('Naruto');
    const hL1 = await guardar(catL, LECTURA, { name: 'Dune', newType: 'book', newExterno: { ...EXT_OL, external_id: 'OL9W' }, eleccion: ['Cancelar'] });
    const cL1 = await nSeries('Dune');
    const hL2 = await guardar(catL, LECTURA, { name: 'Dune', newType: 'book', newExterno: { ...EXT_OL, external_id: 'OL9W' }, eleccion: ['Guardar igual'] });
    const cL2 = await nSeries('Dune');
    const hL3 = await guardar(catL, LECTURA, { name: 'Sin duplicado', newType: 'manga', newExterno: { ...EXT_AL, external_id: '777' } });
    const HOJA = (t) => [{ titulo: 'Ya está en Pendiente', mensaje: `«${t}» ya está en Pendiente con los mismos datos de internet.`, botones: ['Guardar igual', 'Cancelar'] }];
    tabla('A8: «Ya está en Pendiente» también en «Nuevo título» de Series/Anime y de Lectura (handleSave real)', [
        { caso: 'Series: Cancelar → sin serie; Guardar igual → serie y título con los metadatos', esperado: { hoja: HOJA('Naruto en Pendiente'), cancelar: 0, guardar: 1, ext: { ...EXT_AL, external_id: '20' } }, obtenido: { hoja: hV1, cancelar: cV1, guardar: cV2, ext: nV && await E.externas(nV.id) } },
        { caso: 'Lectura: igual con un libro', esperado: { hoja: HOJA('Dune en Pendiente'), cancelar: 0, guardar: 1, hojaGuardar: HOJA('Dune en Pendiente') }, obtenido: { hoja: hL1, cancelar: cL1, guardar: cL2, hojaGuardar: hL2 } },
        { caso: 'sin duplicado: sin hoja, se guarda con el manga de AniList', esperado: { hojas: [], ext: { ...EXT_AL, external_id: '777' } }, obtenido: { hojas: hL3, ext: await E.externas((await E.titulo('Sin duplicado')).id) } },
        { caso: 'Series: Guardar igual también mostró la hoja una vez', esperado: HOJA('Naruto en Pendiente'), obtenido: hV2 },
    ]);
    // handleElegirExterno / handleNewType de Series y Lectura (setters que registran).
    const formularioSerie = (archivo, inicial) => {
        const S = { ...inicial };
        const pool = {
            ...MODULOS, name: S.name, newStartYear: S.newStartYear, newExterno: S.newExterno,
            setName: (v) => { S.name = v; }, setNewStartYear: (v) => { S.newStartYear = v; }, setNewExterno: (v) => { S.newExterno = v; }, setNewExternoTitulo: (v) => { S.newExternoTitulo = v; }, setNewType: (v) => { S.newType = v; },
        };
        return { S, elegir: inst(archivo, 'handleElegirExterno', pool), tipo: inst(archivo, 'handleNewType', pool) };
    };
    const fs1 = formularioSerie(SERIES, { name: 'brba', newStartYear: '', newExterno: null });
    fs1.elegir(res);
    const fs2 = formularioSerie(SERIES, { name: 'x', newStartYear: '1990', newExterno: EXT_TV });
    fs2.tipo('anime');
    const fs3 = formularioSerie(SERIES, { name: 'x', newStartYear: '', newExterno: EXT_TV });
    fs3.tipo('series');
    const fl1 = formularioSerie(LECTURA, { name: 'x', newStartYear: '', newExterno: EXT_OL });
    fl1.tipo('comic');
    const fl2 = formularioSerie(LECTURA, { name: 'x', newStartYear: '', newExterno: EXT_OL });
    fl2.tipo('book');
    tabla('Series / Lectura: elegir llena el nombre y el año vacío; cambiar el tipo a otra fuente descarta el resultado (P4)', [
        { caso: 'Series: elegir', esperado: { name: 'Breaking Bad', newStartYear: '2008', newExterno: EXT_TV, newExternoTitulo: 'Breaking Bad' }, obtenido: { name: fs1.S.name, newStartYear: fs1.S.newStartYear, newExterno: fs1.S.newExterno, newExternoTitulo: fs1.S.newExternoTitulo } },
        { caso: 'Series: serie → anime descarta; serie → serie conserva', esperado: [{ newType: 'anime', newExterno: null }, { newType: 'series', newExterno: EXT_TV }], obtenido: [{ newType: fs2.S.newType, newExterno: fs2.S.newExterno }, { newType: fs3.S.newType, newExterno: fs3.S.newExterno }] },
        { caso: 'Lectura: libro → cómic descarta; libro → libro conserva', esperado: [{ newType: 'comic', newExterno: null }, { newType: 'book', newExterno: EXT_OL }], obtenido: [{ newType: fl1.S.newType, newExterno: fl1.S.newExterno }, { newType: fl2.S.newType, newExterno: fl2.S.newExterno }] },
    ]);
}

// =============================================================================================
seccion('8. Estáticas con controles negativos, y A11 con la pila real de hojasAbiertas');
{
    const rangos = (c) => { const r = []; let i = 0; for (;;) { const a = c.indexOf('<HojaConTeclado', i); if (a < 0) break; const b = c.indexOf('</HojaConTeclado>', a); r.push([a, b]); i = b + 1; } return r; };
    const usosDentro = (c) => { const usos = [...c.matchAll(/<BuscarEnInternet\b/g)].map((m) => m.index); const rr = rangos(c); return usos.length > 0 && usos.every((u) => rr.some(([a, b]) => a < u && u < b)) ? usos.length : -1; };
    const PANT = [BACKLOG, SERIES, LECTURA].map((p) => [p, leer(p)]);
    const usos = PANT.map(([, c]) => usosDentro(c));
    const sinModal = (c) => !/<Modal\b/.test(c) && !/from 'react-native'[^;]*\bModal\b/.test(c.split('\n').filter((l) => /import/.test(l)).join('\n'));
    const COMPC = leer(COMP);
    const conFuera = `${PANT[0][1]}\n<BuscarEnInternet fuente="tvmaze" />`;
    check('<BuscarEnInternet> solo dentro de una HojaConTeclado (Pendiente, Series, Lectura: 1 uso cada una); el componente sin Modal; control negativo (un uso fuera) detectado',
        igual(usos, [1, 1, 1]) && sinModal(COMPC) && !/<Modal\b/.test(COMPC) && usosDentro(conFuera) === -1, JSON.stringify(usos));
    check('el TextInput del componente viene de AppText (no de react-native) y es el único; Image solo en BuscarEnInternet.js dentro de src/',
        /import \{ Text, TextInput \} from '\.\/AppText';/.test(COMPC) && (COMPC.match(/<TextInput\b/g) || []).length === 1 && !/import[^;]*\bTextInput\b[^;]*from 'react-native'/.test(COMPC)
        && spawnSync('git', ['grep', '-l', '-E', "import[^;]*\\bImage\\b[^;]*from 'react-native'", '--', 'src'], { encoding: 'utf8' }).stdout.split('\n').filter(Boolean).length === 0
        && /import \{ View, TouchableOpacity, Image, Linking, StyleSheet \} from 'react-native';/.test(COMPC));
    // Ninguna petición a terceros pasa por supabase-js ni manda Authorization.
    const red = [PURO, SERV, COMP].map((p) => sinComentarios(leer(p)));
    const SB = /@supabase\/|from '\.\.\/(sync|auth\/supabase)|from '\.\.\/\.\.\/sync|supabase\b(?!-)/i;
    const AUTHZ = /authorization|apikey|bearer|access_token|\buid\b|\bemail\b/i;
    check('el módulo puro, el servicio y el componente no importan supabase-js ni src/sync ni el cliente de auth; sin Authorization / apikey / token / uid / email; 2 controles negativos detectados',
        red.every((c) => !SB.test(c) && !AUTHZ.test(c)) && /from '\.\.\/auth\/fetchWithTimeout'/.test(red[1])
        && SB.test(`${red[1]}\nimport { supabase } from '../auth/supabase';`) && AUTHZ.test(`${red[0]}\nconst h = { Authorization: 'x' };`));
    check('USER_AGENT sin email ni @; fetch( solo en src/auth/fetchWithTimeout.ts dentro de src/ (el servicio usa createFetchWithTimeout); control negativo detectado',
        !/@/.test(ES.USER_AGENT) && spawnSync('git', ['grep', '-l', '-E', '(^|[^.\\w])fetch\\(', '--', 'src'], { encoding: 'utf8' }).stdout.split('\n').filter(Boolean).join(',') === 'src/auth/fetchWithTimeout.ts'
        && /(^|[^.\w])fetch\(/.test(`${red[1]}\nawait fetch(url);`));
    // Películas y cómics sin búsqueda.
    const PEL = leer(PELIS);
    check('Películas sin búsqueda (PeliculasScreen no usa BuscarEnInternet ni externalSearch) y cómic / película sin fuente; control negativo detectado',
        !/BuscarEnInternet|externalSearch/.test(PEL) && ES.fuenteDe('movie') === null && ES.fuenteDe('reading', 'comic') === null && /BuscarEnInternet/.test(`${PEL}\n<BuscarEnInternet />`));
    // D6: en Pendiente la búsqueda al editar solo sin external_source; el componente se monta con la fuente calculada.
    const BL = PANT[0][1];
    const d6 = (c) => /const fuenteBusqueda = \(!editingItem \|\| puedeBuscarAlEditar\(editingItem\)\) \? fuenteDe\(formType, formSubtipo\) : null;/.test(c) && /<BuscarEnInternet\s+fuente=\{fuenteBusqueda\}/.test(c);
    check('D6: en Pendiente la fuente es null al editar un título con external_source; control negativo (sin la guarda) detectado', d6(BL) && !d6(BL.replace('(!editingItem || puedeBuscarAlEditar(editingItem)) ? ', '(true) ? ')));
    // A1: la nota en el formulario.
    check('A1: la nota «Se quitarán los datos de internet de este título» en el formulario de Pendiente (bajo el subtipo, solo al editar)',
        /const seQuitanExternos = !!editingItem && seQuitanDatosExternos\(editingItem, formType, formSubtipo\);/.test(BL) && /\{seQuitanExternos \? \(\s*<Text[^>]*>\{TEXTOS_BUSQUEDA\.seQuitan\}<\/Text>/.test(BL) && T.seQuitan === 'Se quitarán los datos de internet de este título');
    // A4 en el componente: invalidar al desmontar y al cerrar el panel; la búsqueda pasa por el control.
    const a4 = (c) => /useEffect\(\(\) => \(\) => control\.current\.invalidar\(\), \[\]\);/.test(c) && /function cerrarPanel\(\) \{\s*control\.current\.invalidar\(\);/.test(c) && /await control\.current\.buscar\(/.test(c) && /disabled=\{buscando\}/.test(c);
    check('A4 / P6 en el componente: invalidar al desmontar y al cerrar el panel, buscar por el control, «Buscar» desactivado mientras busca; 2 controles negativos detectados',
        a4(COMPC) && !a4(COMPC.replace('useEffect(() => () => control.current.invalidar(), []);', '')) && !a4(COMPC.replace('disabled={buscando}', '')));
    // A11: el panel abierto se apila en hojasAbiertas (estático) y la pila real cierra el panel antes que la hoja.
    const a11 = (c) => /useEffect\(\(\) => \{\s*if \(!abierto\) return undefined;\s*return registrarHoja\(\(\) => cerrarPanel\(\)\);\s*\}, \[abierto\]\);/.test(c);
    const estado = { hoja: true, panel: true };
    const quitarHoja = registrarHoja(() => { estado.hoja = false; quitarHoja(); });
    const quitarPanel = registrarHoja(() => { estado.panel = false; quitarPanel(); });
    const atras1 = cerrarHojaAbierta();
    const tras1 = { ...estado };
    const atras2 = cerrarHojaAbierta();
    const tras2 = { ...estado, queda: hayHojaAbierta() };
    // Control negativo: sin apilar el panel, el primer Atrás cierra la hoja (y el panel con ella).
    const e2 = { hoja: true, panel: true };
    const q2 = registrarHoja(() => { e2.hoja = false; e2.panel = false; q2(); });
    cerrarHojaAbierta();
    tabla('A11: Atrás cierra el panel de búsqueda antes que la hoja (pila real de src/hooks/hojasAbiertas.js)', [
        { caso: 'el componente apila el panel mientras está abierto (estático); control negativo sin el efecto', esperado: [true, false], obtenido: [a11(COMPC), a11(COMPC.replace('return registrarHoja(() => cerrarPanel());', 'return undefined;'))] },
        { caso: 'primer Atrás → el panel; segundo → la hoja', esperado: [true, { hoja: true, panel: false }, true, { hoja: false, panel: false, queda: false }], obtenido: [atras1, tras1, atras2, tras2] },
        { caso: 'control negativo: sin apilar el panel, el primer Atrás cierra la hoja', esperado: { hoja: false, panel: false }, obtenido: e2 },
    ]);
    // Motor de sync intacto salvo el mapeo; alcance de src/data, src/sync y supabase.
    const cambiados = spawnSync('git', ['diff', '--name-only', REF, '--', 'src/data', 'src/sync', 'supabase'], { encoding: 'utf8' }).stdout.split('\n').filter(Boolean).sort();
    const nuevos = spawnSync('git', ['ls-files', '--others', '--exclude-standard', '--', 'src', 'supabase'], { encoding: 'utf8' }).stdout.split('\n').filter(Boolean).sort();
    tabla(`alcance desde ${REF}: src/sync solo cambia en mapping.ts (engine.ts y la cola intactos)`, [
        { caso: 'versionados cambiados / nuevos', esperado: {
            cambiados: ['src/data/repositories/backlog.ts', 'src/data/repositories/series.ts', 'src/sync/mapping.ts'],
            nuevos: ['src/components/BuscarEnInternet.js', 'src/data/db/migration13.ts', 'src/entertainment/externalSearch.ts', 'src/services/buscarEnInternet.ts', `supabase/migrations/${MIGRACION_NUEVA}`, 'supabase/verificar-fase7-8a.sql'],
        }, obtenido: { cambiados, nuevos } },
    ]);
    check('mapeo: las 4 columnas «text» en backlog; 16 tablas; migration13.ts registrada como la 13 (LATEST_VERSION 13)',
        EXT_COLS.every((c) => COLUMNS.backlog[c] === 'text') && TABLES.length === 16 && LATEST_VERSION === 13 && existsSync('src/data/db/migration13.ts')
        && /\{\s*version: 13,[\s\S]{0,400}?requiresBackup: true,\s*up: migration13,/.test(leer('src/services/migrations.js')));
    check('sin dependencias nuevas: package.json idéntico a 8df6fc7', spawnSync('git', ['diff', '--quiet', REF, '--', 'package.json', 'package-lock.json'], { encoding: 'utf8' }).status === 0);

    // ---- Alcance contra 8df6fc7 con @babel/parser (corrección C2 de la aprobación) ----
    const show = (p) => spawnSync('git', ['show', `${REF}:${p}`], { encoding: 'utf8' }).stdout || '';
    const astDe = (code, ts = false) => parseBabel(code, { sourceType: 'module', plugins: ts ? ['typescript'] : ['jsx'] });
    const txt = (code, n) => code.slice(n.start, n.end);
    // Normalizado: sin comentarios JSX ni de línea y con los espacios colapsados (igual en los dos lados).
    const norm = (s) => s.replace(/\{\/\*[\s\S]*?\*\/\}/g, '').replace(/\/\/[^\n]*/g, '').replace(/\s+/g, ' ').trim();
    const recorrer = (n, visita) => {
        if (!n || typeof n.type !== 'string') return;
        visita(n);
        for (const k of Object.keys(n)) {
            if (k === 'loc' || k === 'start' || k === 'end') continue;
            const v = n[k];
            if (Array.isArray(v)) v.forEach((x) => recorrer(x, visita)); else if (v && typeof v.type === 'string') recorrer(v, visita);
        }
    };
    // Partes de una pantalla: funciones del componente, sentencias que no son funciones (por su texto),
    // el JSX devuelto (con los trozos permitidos quitados) y lo de fuera del componente.
    const partes = (code) => {
        const prog = astDe(code);
        const comp = prog.program.body.find((n) => n.type === 'ExportDefaultDeclaration');
        const fns = {}, otras = [];
        let jsx = '';
        for (const st of comp.declaration.body.body) {
            if (st.type === 'VariableDeclaration' && st.declarations.every((d) => d.id.type === 'Identifier' && d.init && /FunctionExpression|ArrowFunctionExpression/.test(d.init.type))) {
                for (const d of st.declarations) fns[d.id.name] = norm(txt(code, d.init));
            } else if (st.type === 'FunctionDeclaration') {
                fns[st.id.name] = norm(txt(code, st));
            } else if (st.type === 'ReturnStatement') {
                // Quitar del JSX los trozos permitidos: <BuscarEnInternet …/> y {seQuitanExternos ? … : null} (A1).
                const quitar = [];
                recorrer(st, (n) => {
                    if (n.type === 'JSXElement' && n.openingElement.name.name === 'BuscarEnInternet') quitar.push([n.start, n.end]);
                    if (n.type === 'JSXExpressionContainer' && n.expression.type === 'ConditionalExpression' && n.expression.test.type === 'Identifier' && n.expression.test.name === 'seQuitanExternos') quitar.push([n.start, n.end]);
                });
                let s = txt(code, st);
                for (const [a, b] of quitar.sort((x, y) => y[0] - x[0])) s = s.slice(0, a - st.start) + s.slice(b - st.start);
                jsx = norm(s);
            } else {
                otras.push(norm(txt(code, st)));
            }
        }
        const fuera = prog.program.body.filter((n) => n !== comp).map((n) => norm(txt(code, n)));
        return { fns, otras, jsx, fuera };
    };
    // Cambios declarados del JSX además de montar el componente y la nota A1: P4 (cambiar el tipo o el
    // subtipo descarta el resultado elegido). Cada par [ahora, en 8df6fc7], ya normalizado.
    const JSX_DECLARADO = {
        [BACKLOG]: [
            ["onChange={(t) => { if (t !== formType) setFormData({ ...formData, type: t, subtype: null, tags: [], externo: null, externoTitulo: '' }); }}",
                "onChange={(t) => { if (t !== formType) setFormData({ ...formData, type: t, subtype: null, tags: [] }); }}"],
            ["onPress={() => setFormData({ ...formData, subtype: clave, ...(externalSigueValido('reading', clave, formData.externo) ? {} : { externo: null, externoTitulo: '' }), })}",
                'onPress={() => setFormData({ ...formData, subtype: clave })}'],
        ],
        [SERIES]: [['onPress={() => handleNewType(clave)}', 'onPress={() => setNewType(clave)}']],
        [LECTURA]: [['onPress={() => handleNewType(clave)}', 'onPress={() => setNewType(clave)}']],
    };
    // Funciones que cambian a propósito (una por una) y sentencias nuevas permitidas del componente.
    const FN_DECLARADAS = {
        [BACKLOG]: ['handleAddItem', 'handleEditPress', 'handleElegirExterno', 'handleQuitarExterno'],
        [SERIES]: ['handleSave', 'clearLinkChoice', 'handleElegirExterno', 'handleNewType'],
        [LECTURA]: ['handleSave', 'clearLinkChoice', 'handleElegirExterno', 'handleNewType'],
    };
    const NUEVAS_FN = { [BACKLOG]: ['handleElegirExterno', 'handleQuitarExterno'], [SERIES]: ['handleElegirExterno', 'handleNewType'], [LECTURA]: ['handleElegirExterno', 'handleNewType'] };
    const SENT_NUEVAS = {
        [BACKLOG]: [/^const formSubtipo = /, /^const fuenteBusqueda = /, /^const elegidoBusqueda = /, /^const seQuitanExternos = /],
        [SERIES]: [/^const \[newExterno, setNewExterno\] = useState\(null\);$/, /^const \[newExternoTitulo, setNewExternoTitulo\] = useState\(''\);$/],
        [LECTURA]: [/^const \[newExterno, setNewExterno\] = useState\(null\);$/, /^const \[newExternoTitulo, setNewExternoTitulo\] = useState\(''\);$/],
    };
    // Fuera del componente: los 2 imports nuevos; en Pendiente además FORM_VACIO (+externo, externoTitulo)
    // y en makeStyles solo el estilo notaExternos.
    const IMPORTS_NUEVOS = [/^import BuscarEnInternet from '\.\.\/components\/BuscarEnInternet';$/, /^import \{[^}]*\} from '\.\.\/entertainment\/externalSearch';$/];
    const FUERA_DECLARADO = {
        [BACKLOG]: [
            ["const FORM_VACIO = { title: '', year: '', format: '24 min', start_year: '', end_year: '', subtype: null, tags: [], externo: null, externoTitulo: '' };",
                "const FORM_VACIO = { title: '', year: '', format: '24 min', start_year: '', end_year: '', subtype: null, tags: [] };"],
            [' notaExternos: { marginTop: 8, fontFamily: FONT.regular, fontSize: 13 },', ''],
        ],
        [SERIES]: [], [LECTURA]: [],
    };
    const alcancePantalla = (p, actual, viejo) => {
        const a = partes(actual), v = partes(viejo);
        const nombres = [...new Set([...Object.keys(a.fns), ...Object.keys(v.fns)])];
        const cambian = nombres.filter((n) => a.fns[n] !== v.fns[n]).sort();
        const nuevas = nombres.filter((n) => !(n in v.fns)).sort();
        const sentNuevas = a.otras.filter((s) => !v.otras.includes(s));
        const sentQuitadas = v.otras.filter((s) => !a.otras.includes(s));
        let jsx = a.jsx;
        for (const [ahora, antes] of JSX_DECLARADO[p]) jsx = jsx.split(ahora).join(antes);
        let fuera = a.fuera.filter((s) => !IMPORTS_NUEVOS.some((re) => re.test(s))).join('\n');
        for (const [ahora, antes] of FUERA_DECLARADO[p]) fuera = fuera.split(ahora).join(antes);
        return {
            funciones: nombres.length,
            cambian: igual(cambian, [...FN_DECLARADAS[p]].sort()) ? 'solo las declaradas' : cambian,
            nuevas: igual(nuevas, [...NUEVAS_FN[p]].sort()) ? 'solo las declaradas' : nuevas,
            sentencias: sentQuitadas.length === 0 && sentNuevas.length === SENT_NUEVAS[p].length && SENT_NUEVAS[p].every((re) => sentNuevas.some((s) => re.test(s))) ? 'solo las declaradas' : { sentNuevas, sentQuitadas },
            jsx: jsx === v.jsx ? 'igual salvo lo declarado' : 'otro cambio',
            imports: a.fuera.filter((s) => IMPORTS_NUEVOS.some((re) => re.test(s))).length === 2 ? 2 : 'distinto',
            fuera: fuera === v.fuera.join('\n') ? 'igual salvo lo declarado' : 'otro cambio',
        };
    };
    const PANT_REF = Object.fromEntries([BACKLOG, SERIES, LECTURA].map((p) => [p, show(p)]));
    const ESPERADO_PANT = (n) => ({ funciones: n, cambian: 'solo las declaradas', nuevas: 'solo las declaradas', sentencias: 'solo las declaradas', jsx: 'igual salvo lo declarado', imports: 2, fuera: 'igual salvo lo declarado' });
    // Controles negativos: una función NO listada cambiada a propósito (loadItems / handleDelete /
    // handleEdit), un cambio de JSX no declarado y una sentencia nueva no declarada.
    const cambiarFn = (code, nombre) => {
        const prog = astDe(code);
        const comp = prog.program.body.find((n) => n.type === 'ExportDefaultDeclaration');
        for (const st of comp.declaration.body.body) {
            if (st.type !== 'VariableDeclaration') continue;
            for (const d of st.declarations) {
                if (d.id.name !== nombre || !d.init) continue;
                const b = d.init.body;
                return b.type === 'BlockStatement'
                    ? code.slice(0, b.start + 1) + ' const __control = 1; ' + code.slice(b.start + 1)
                    : code.slice(0, b.start) + '{ const __control = 1; return (' + code.slice(b.start, b.end) + '); }' + code.slice(b.end);
            }
        }
        return null;
    };
    const negFn = cambiarFn(leer(BACKLOG), 'loadItems');
    const negFnS = cambiarFn(leer(SERIES), 'handleEdit');
    const negJsx = leer(LECTURA).replace('onPress={() => handleNewType(clave)}', 'onPress={() => { handleNewType(clave); }}');
    const negSent = leer(SERIES).replace("const [newExternoTitulo, setNewExternoTitulo] = useState('');", "const [newExternoTitulo, setNewExternoTitulo] = useState('');\n    const [otraCosa, setOtraCosa] = useState(0);");
    tabla(`alcance de las pantallas frente a ${REF} (@babel/parser): funciones del componente idénticas salvo las declaradas; JSX solo con <BuscarEnInternet>, la nota A1 y los chips de P4`, [
        { caso: `${BACKLOG}: cambian ${FN_DECLARADAS[BACKLOG].join(', ')}`, esperado: ESPERADO_PANT(15), obtenido: alcancePantalla(BACKLOG, leer(BACKLOG), PANT_REF[BACKLOG]) },
        { caso: `${SERIES}: cambian ${FN_DECLARADAS[SERIES].join(', ')}`, esperado: ESPERADO_PANT(29), obtenido: alcancePantalla(SERIES, leer(SERIES), PANT_REF[SERIES]) },
        { caso: `${LECTURA}: cambian ${FN_DECLARADAS[LECTURA].join(', ')}`, esperado: ESPERADO_PANT(27), obtenido: alcancePantalla(LECTURA, leer(LECTURA), PANT_REF[LECTURA]) },
        { caso: 'control negativo: loadItems (no listada) cambiada en Pendiente', esperado: ['loadItems'], obtenido: (() => { const r = alcancePantalla(BACKLOG, negFn, PANT_REF[BACKLOG]).cambian; return Array.isArray(r) ? r.filter((n) => !FN_DECLARADAS[BACKLOG].includes(n)) : r; })() },
        { caso: 'control negativo: handleEdit (no listada) cambiada en Series', esperado: ['handleEdit'], obtenido: (() => { const r = alcancePantalla(SERIES, negFnS, PANT_REF[SERIES]).cambian; return Array.isArray(r) ? r.filter((n) => !FN_DECLARADAS[SERIES].includes(n)) : r; })() },
        { caso: 'control negativo: otro cambio de JSX en Lectura', esperado: 'otro cambio', obtenido: alcancePantalla(LECTURA, negJsx, PANT_REF[LECTURA]).jsx },
        { caso: 'control negativo: una sentencia nueva no declarada en Series', esperado: false, obtenido: alcancePantalla(SERIES, negSent, PANT_REF[SERIES]).sentencias === 'solo las declaradas' },
    ]);
    // PeliculasScreen idéntico (bytes) y por funciones; control negativo.
    const pelRef = show(PELIS);
    const fnsIguales = (x, y) => { const a = partes(x).fns, b = partes(y).fns; const n = [...new Set([...Object.keys(a), ...Object.keys(b)])]; return n.length > 5 && n.every((k) => a[k] === b[k]); };
    check(`PeliculasScreen.js idéntico a ${REF} (git diff vacío y las 11 funciones iguales); control negativo (una función cambiada) detectado`,
        spawnSync('git', ['diff', '--quiet', REF, '--', PELIS], { encoding: 'utf8' }).status === 0 && Object.keys(partes(leer(PELIS)).fns).length === 11
        && fnsIguales(leer(PELIS), pelRef) && !fnsIguales(cambiarFn(leer(PELIS), Object.keys(partes(leer(PELIS)).fns)[0]), pelRef));
    // src/entertainment: solo externalSearch.ts (nuevo) y validateNewTitle de link.ts (con su tipo NewTitle y el import).
    const nivelSuperior = (code) => {
        const out = {};
        for (const st of astDe(code, true).program.body) {
            const d = st.type === 'ExportNamedDeclaration' && st.declaration ? st.declaration : st;
            let clave;
            if (st.type === 'ImportDeclaration') clave = `import ${st.source.value}`;
            else if (d.type === 'FunctionDeclaration' || d.type === 'TSTypeAliasDeclaration' || d.type === 'TSInterfaceDeclaration') clave = d.id.name;
            else if (d.type === 'VariableDeclaration') clave = d.declarations.map((x) => (x.id.name || txt(code, x.id))).join(',');
            else clave = `${st.type}@${norm(txt(code, st)).slice(0, 40)}`;
            out[clave] = norm(txt(code, st));
        }
        return out;
    };
    const difNivel = (x, y) => { const a = nivelSuperior(x), b = nivelSuperior(y); return [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => a[k] !== b[k]).sort(); };
    const entCambiados = spawnSync('git', ['diff', '--name-only', REF, '--', 'src/entertainment'], { encoding: 'utf8' }).stdout.split('\n').filter(Boolean).sort();
    const entNuevos = spawnSync('git', ['ls-files', '--others', '--exclude-standard', '--', 'src/entertainment'], { encoding: 'utf8' }).stdout.split('\n').filter(Boolean).sort();
    const linkRef = show('src/entertainment/link.ts');
    const linkHoy = leer('src/entertainment/link.ts');
    const negLink = linkHoy.replace(/(export function linkLabel\([^)]*\)[^{]*\{)/, '$1 const __control = 1;');
    tabla(`alcance de src/entertainment frente a ${REF}: solo externalSearch.ts (nuevo) y validateNewTitle de link.ts`, [
        { caso: 'archivos cambiados / nuevos', esperado: { cambiados: ['src/entertainment/link.ts'], nuevos: ['src/entertainment/externalSearch.ts'] }, obtenido: { cambiados: entCambiados, nuevos: entNuevos } },
        { caso: 'link.ts: declaraciones de nivel superior que cambian (validateNewTitle, su tipo NewTitle y el import de externalSearch)', esperado: ['NewTitle', 'import ./externalSearch', 'validateNewTitle'], obtenido: difNivel(linkHoy, linkRef) },
        { caso: 'control negativo: linkLabel cambiada', esperado: true, obtenido: difNivel(negLink, linkRef).some((k) => !['NewTitle', 'import ./externalSearch', 'validateNewTitle'].includes(k)) },
    ]);
    // src/data: solo repositories/backlog.ts, repositories/series.ts y db/migration13.ts; en migrations.js
    // solo el import y la entrada de la 13.
    const dataCambiados = spawnSync('git', ['diff', '--name-only', REF, '--', 'src/data'], { encoding: 'utf8' }).stdout.split('\n').filter(Boolean).sort();
    const dataNuevos = spawnSync('git', ['ls-files', '--others', '--exclude-standard', '--', 'src/data'], { encoding: 'utf8' }).stdout.split('\n').filter(Boolean).sort();
    const migHoy = leer('src/services/migrations.js');
    const sinRegistro13 = (c) => c.replace("import { migration13 } from '../data/db/migration13';\n", '')
        .replace(/\n    \{\n        version: 13,\n        description: '[^'\n]*',\n        requiresBackup: true,\n        up: migration13,\n    \},/, '');
    const migRef = show('src/services/migrations.js');
    const migIgual = (c) => norm(sinRegistro13(c.replace(/\r\n/g, '\n'))) === norm(migRef.replace(/\r\n/g, '\n'));
    tabla(`alcance de src/data frente a ${REF}: solo backlog.ts, series.ts y migration13.ts, más el registro en migrations.js`, [
        { caso: 'archivos cambiados / nuevos', esperado: { cambiados: ['src/data/repositories/backlog.ts', 'src/data/repositories/series.ts'], nuevos: ['src/data/db/migration13.ts'] }, obtenido: { cambiados: dataCambiados, nuevos: dataNuevos } },
        { caso: 'migrations.js igual salvo el import y la entrada de la 13', esperado: true, obtenido: migIgual(migHoy) },
        { caso: 'control negativo: otro cambio en migrations.js', esperado: false, obtenido: migIgual(`${migHoy}\nconst __control = 1;`) },
    ]);
}

// =============================================================================================
seccion(`9. Migración local 13: v12 de ${REF}, fallo → v12 intacta, pre-migracion-v13, columnas, conteos, comparar-sync, validar-respaldo y fixtures`);
const vieja = await cargarAppVieja(REF, WORK);
const CFG_VIEJA = { ...vieja.config.DEFAULT_SYNC_CONFIG, enabled: true };
const huella = (path, { sinExternas = false } = {}) => {
    const d = new DatabaseSync(path, { readOnly: true });
    try {
        const quitar = (sql) => (sql && sinExternas ? EXT_COLS.reduce((s, c) => s.replace(new RegExp(`,\\s*${c} TEXT`, 'g'), ''), sql) : sql);
        const master = d.prepare("SELECT type, name, tbl_name, sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' OR type = 'index' ORDER BY type, name").all().map((r) => ({ ...r, sql: quitar(r.sql) }));
        const tablas = {};
        for (const { name } of d.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all()) {
            const filas = d.prepare(`SELECT rowid AS __rowid, * FROM "${name}" ORDER BY rowid`).all().map((r) => { const o = { ...r }; if (sinExternas) for (const c of EXT_COLS) delete o[c]; return o; });
            tablas[name] = createHash('sha256').update(JSON.stringify(filas)).digest('hex').slice(0, 16);
        }
        return { uv: d.prepare('PRAGMA user_version').get().user_version, integridad: d.prepare('PRAGMA integrity_check').get().integrity_check, fkCheck: d.prepare('PRAGMA foreign_key_check').all().length, master, tablas };
    } finally { d.close(); }
};
const copia = (de, nombre) => { const p = `${WORK}/mig/${nombre}/app_registro_v3.db`; mkdirSync(dirname(p), { recursive: true }); copyFileSync(de, p); return p; };
const columnasExt = (path) => {
    const d = new DatabaseSync(path, { readOnly: true });
    try {
        const info = d.prepare('PRAGMA table_info(backlog)').all();
        return EXT_COLS.map((c) => {
            const x = info.find((y) => y.name === c);
            return x ? { columna: c, tipo: x.type, notnull: x.notnull, dflt: x.dflt_value, noNulos: d.prepare(`SELECT COUNT(*) n FROM backlog WHERE ${c} IS NOT NULL`).get().n } : { columna: c, existe: false };
        });
    } finally { d.close(); }
};
{
    check(`app 1.4.17 cargada de ${REF} (${vieja.archivos} archivos de src/)`, vieja.archivos > 50 && vieja.migrations.LATEST_VERSION === 12);
    // BD v12 con datos de 8df6fc7: títulos de los 4 tipos (uno borrado), uno vinculado a una serie con historial y etiquetas.
    const O = await vieja.dispositivo(UID, __setDatabasePath);
    O.usar();
    const ok = (res, que) => { if (!res || !res.success) throw new Error(`${que}: ${res && res.error}`); return res; };
    const s = O.svc;
    const cv = ok(await quiet(() => s.addEntertainmentCategory(UID, { name: 'Video v12', type: 'video', startDate: '2026-11-01', daysOfWeek: TODOS, frequency: 0, seriesCount: 3, description: null })), 'cv');
    for (const [type, title, extra] of [['series', 'Serie v12', {}], ['anime', 'Anime v12', {}], ['reading', 'Libro v12', { subtype: 'book' }], ['movie', 'Película v12', {}], ['series', 'Borrada v12', {}]]) {
        ok(await quiet(() => s.addBacklogItem(UID, { type, title, tags: ['Etiqueta'], ...extra })), title);
    }
    const borrada = (await s.db.getFirstAsync("SELECT id FROM backlog WHERE title = 'Borrada v12'")).id;
    ok(await quiet(() => s.deleteBacklogItem(borrada)), 'borrar');
    ok(await quiet(() => s.addSeriesWithSeasons({ category_id: cv.id, name: 'Vinculada v12', description: '', status: 'Nueva', current_season: 1, current_episode: 1, total_seasons: 1 }, [{ season_number: 1, episode_count: 5, has_episode_zero: 0 }], { newTitle: { type: 'series', subtype: null, start_year: 2001 } })), 'vinculada');
    const sid = (await s.db.getFirstAsync("SELECT id FROM series WHERE name = 'Vinculada v12'")).id;
    ok(await quiet(() => s.markEpisodesWatched(sid, 'video', [{ season: 1, episode: 1 }], { season: 1, episode: 2, status: 'Mirando' }, Date.UTC(2026, 11, 1))), 'marcar');
    const uv = (await s.db.getFirstAsync('PRAGMA user_version')).user_version;
    const datos = await s.db.getFirstAsync('SELECT (SELECT COUNT(*) FROM backlog) b, (SELECT COUNT(*) FROM backlog WHERE deleted_at IS NOT NULL) borr, (SELECT COUNT(*) FROM backlog_tags) tags, (SELECT COUNT(*) FROM series) s');
    await s.db.closeAsync();
    const V12 = O.path;
    check('BD v12 de la 1.4.17 con títulos de los 4 tipos (uno borrado), etiquetas y un título vinculado con historial', uv === 12 && datos.b === 6 && datos.borr === 1 && datos.tags >= 1 && datos.s === 1, JSON.stringify({ uv, ...datos }));

    const h12 = huella(V12);
    const pFalla = copia(V12, 'init-falla');
    DEV_FLAGS.DEV_FAIL_MIGRATION = true;
    let abrio = true;
    try { await quiet(() => D.openDevice('mig-falla', pFalla)); } catch { abrio = false; }
    DEV_FLAGS.DEV_FAIL_MIGRATION = false;
    const hFalla = huella(pFalla);
    const pInit = copia(V12, 'init');
    const c0 = backupCalls.length;
    const dev = await D.openDevice('mig-init', pInit);
    const copias = backupCalls.slice(c0);
    const res = await dev.svc.db.getFirstAsync("SELECT payload FROM _migration_log WHERE version = 13 AND kind = 'summary'");
    const p13 = res ? JSON.parse(res.payload) : null;
    const outboxN = (await dev.svc.db.getFirstAsync('SELECT COUNT(*) n FROM outbox')).n;
    await dev.svc.db.closeAsync();
    const outbox12 = (() => { const d = new DatabaseSync(V12, { readOnly: true }); try { return d.prepare('SELECT COUNT(*) n FROM outbox').get().n; } finally { d.close(); } })();
    const h13 = huella(pInit, { sinExternas: true });
    const h12n = huella(V12, { sinExternas: true });
    tabla('migración 13 con init() real', [
        { caso: 'fallo general: no abre, user_version 12 y la BD idéntica (filas con rowid, sqlite_master, integridad)', esperado: { abre: false, igual: true, uv: 12 }, obtenido: { abre: abrio, igual: igual(hFalla, h12), uv: hFalla.uv } },
        { caso: 'v12 con datos → v13', esperado: { copias: ['pre-migracion-v13'], uv: 13, integridad: 'ok', fkCheck: 0, conteosIguales: true, agregadas: EXT_COLS.map((c) => `backlog.${c}`), outboxSinCambios: true, latest: 13 },
            obtenido: { copias, uv: h13.uv, integridad: h13.integridad, fkCheck: h13.fkCheck, conteosIguales: !!p13 && Object.keys(p13.before).every((k) => p13.before[k] === p13.after[k]), agregadas: p13 && p13.added, outboxSinCambios: outboxN === outbox12, latest: LATEST_VERSION } },
        { caso: 'las 4 columnas: TEXT, admiten NULL, sin DEFAULT, todas NULL (no rellena nada)', esperado: EXT_COLS.map((c) => ({ columna: c, tipo: 'TEXT', notnull: 0, dflt: null, noNulos: 0 })), obtenido: columnasExt(pInit) },
        { caso: 'sin las columnas nuevas, cada tabla idéntica fila a fila (rowid incluido) salvo _migration_log, y sqlite_master igual salvo las 4 columnas', esperado: { tablas: true, master: true },
            obtenido: { tablas: Object.keys(h12n.tablas).every((t) => t === '_migration_log' || h12n.tablas[t] === h13.tablas[t]) && igual(Object.keys(h12n.tablas), Object.keys(h13.tablas)), master: igual(h12n.master, h13.master) } },
    ]);
    const cmp = compareSnapshots(snapshotDb(V12), snapshotDb(pInit));
    check(`comparar-sync: v12 y v13 idénticas en las ${TABLES.length} tablas, mismo saldo`, cmp.identical && cmp.balanceEqual, TABLES.filter((t) => !cmp.tables[t].same).join(','));
    const backup = await import('../src/services/backup.js');
    const validar = async (path, etiqueta) => {
        __setDatabasePath(path);
        const bk = await quiet(() => backup.createBackup());
        const r = spawnSync(process.execPath, ['scripts/validar-respaldo.mjs', bk.json.path, '--db', bk.physical.path, '--out', `${WORK}/validado-${etiqueta}.sqlite`], { encoding: 'utf8' });
        return { ok: r.status === 0 && /Respaldo válido/.test(r.stdout), uv: JSON.parse(readFileSync(bk.json.path, 'utf8')).meta.userVersion };
    };
    tabla('validar-respaldo', [{ caso: 'respaldos v12 y v13', esperado: [{ ok: true, uv: 12 }, { ok: true, uv: 13 }], obtenido: [await validar(copia(V12, 'resp-v12'), 'v12'), await validar(pInit, 'v13')] }]);
    const filasFx = [];
    for (const nombre of NOMBRES) {
        const p = copia(fixture(nombre), `fx-${nombre}`);
        let estado = null;
        try {
            const dv = await D.openDevice(`fx-${nombre}`, p);
            const r = await dv.svc.db.getFirstAsync("SELECT payload FROM _migration_log WHERE version = 13 AND kind = 'summary'");
            await dv.svc.db.closeAsync();
            const s13 = r ? JSON.parse(r.payload) : null;
            const h = huella(p);
            estado = { uv: h.uv, integridad: h.integridad, fkCheck: h.fkCheck, conteosIguales: !!s13 && Object.keys(s13.before).every((k) => s13.before[k] === s13.after[k]), columnas: columnasExt(p).every((c) => c.tipo === 'TEXT' && c.noNulos === 0) };
        } catch (e) { estado = { error: e.message }; }
        filasFx.push({ caso: nombre, esperado: { uv: 13, integridad: 'ok', fkCheck: 0, conteosIguales: true, columnas: true }, obtenido: estado });
    }
    tabla('fixtures saneados (copias): migran hasta la 13 con conteos iguales, integridad, sin violaciones de FK y las columnas en NULL', filasFx);
}

// =============================================================================================
async function servidor({ conNueva = true } = {}) {
    const pg = new PGlite();
    await pg.exec(readFileSync('scripts/lib/pg-auth-stub.sql', 'utf8'));
    const files = readdirSync('supabase/migrations').filter((x) => x.endsWith('.sql')).sort().filter((f) => conNueva || f !== MIGRACION_NUEVA);
    for (const f of files) await pg.exec(readFileSync(`supabase/migrations/${f}`, 'utf8'));
    return { pg, T: createPgliteTransport(pg), files, aplicarNueva: () => pg.exec(readFileSync(`supabase/migrations/${MIGRACION_NUEVA}`, 'utf8')) };
}
const nuevoUsuario = async (S, uid) => { await S.pg.query('insert into auth.users (id) values ($1)', [uid]); S.T.uid = uid; };

seccion('10. Supabase: migración 12, CHECK, privilegios, verificar-fase7-8a, verificar-fase2 y auditar-fase6 (PGlite)');
{
    const S = await servidor({ conNueva: false });
    const todasM = readdirSync('supabase/migrations').filter((x) => x.endsWith('.sql')).sort();
    const sqlMig = readFileSync(`supabase/migrations/${MIGRACION_NUEVA}`, 'utf8').replace(/--.*$/gm, '');
    check('la migración nueva es la última (12.ª): begin/commit, 4 add column text en backlog + 6 CHECK y nada más (sin drop, filas ni otros objetos); revoke + grant S/I/U a authenticated',
        todasM.at(-1) === MIGRACION_NUEVA && todasM.length === 12 && S.files.length === 11
        && /\bbegin\b/i.test(sqlMig) && /\bcommit\b/i.test(sqlMig)
        && EXT_COLS.every((c) => new RegExp(`alter table public\\.backlog add column ${c} text;`, 'i').test(sqlMig))
        && (sqlMig.match(/\badd column\b/gi) || []).length === 4 && (sqlMig.match(/\badd constraint\b/gi) || []).length === 6
        && !/\b(drop|delete|truncate|rename|insert\s+into|create)\b/i.test(sqlMig) && !/\bupdate\s+public\./i.test(sqlMig)
        && /revoke all on table public\.backlog from anon, authenticated, public;/i.test(sqlMig) && /grant select, insert, update on table public\.backlog to authenticated;/i.test(sqlMig)
        && (sqlMig.match(/\bgrant\b/gi) || []).length === 1);
    const ROLES = "('anon', 'authenticated', 'PUBLIC', 'service_role')";
    const privilegios = async (pg) => ({
        tabla: (await pg.query(`
            select case when a.grantee = 0 then 'PUBLIC' else a.grantee::regrole::text end as rol, a.privilege_type as p, a.is_grantable as g
            from pg_class c, aclexplode(c.relacl) a
            where c.oid = 'public.backlog'::regclass and (case when a.grantee = 0 then 'PUBLIC' else a.grantee::regrole::text end) in ${ROLES}
            order by 1, 2`)).rows.map((x) => `${x.rol}:${x.p}:${x.g}`),
        columnas: (await pg.query(`select column_name, grantee, privilege_type from information_schema.column_privileges where table_schema = 'public' and table_name = 'backlog' and grantee in ${ROLES} order by 1, 2, 3`)).rows.map((x) => `${x.column_name}:${x.grantee}:${x.privilege_type}`),
        pol: (await pg.query("select policyname, cmd from pg_policies where schemaname = 'public' and tablename = 'backlog' order by 1")).rows.map((x) => `${x.policyname}:${x.cmd}`),
        rls: (await pg.query("select relrowsecurity r from pg_class where oid = 'public.backlog'::regclass")).rows[0].r,
    });
    const uid = '00000000-0000-4000-8000-0000000078d1';
    await S.pg.query('insert into auth.users (id) values ($1)', [uid]);
    let nId = 0;
    const id = () => `00000000-0000-4000-8000-0000000e${String(++nId).padStart(4, '0')}`;
    const previa = id();
    await S.pg.query("insert into public.backlog (id, user_id, type, title, status, created_at, updated_at) values ($1, $2, 'series', 'Previa', 'Pendiente', now(), now())", [previa, uid]);
    const ins = async ([fuente, ext, portada, estado]) => {
        try {
            await S.pg.query("insert into public.backlog (id, user_id, type, title, status, created_at, updated_at, external_source, external_id, cover_url, release_status) values ($1, $2, 'series', 'X', 'Pendiente', now(), now(), $3, $4, $5, $6)", [id(), uid, fuente, ext, portada, estado]);
            return 'ok';
        } catch (e) { return e.code; }
    };
    const antesIns = await ins(['tvmaze', '1', null, null]);
    const antes = await privilegios(S.pg);
    let errMig = null;
    try { await S.aplicarNueva(); } catch (e) { errMig = e.message; }
    const despues = await privilegios(S.pg);
    const nuevaCol = (c) => despues.columnas.filter((x) => x.startsWith(`${c}:`)).map((x) => x.slice(c.length + 1));
    const comoTitle = nuevaCol('title');
    const heredada = EXT_COLS.every((c) => { const n = nuevaCol(c); return n.length > 0 && igual(n, comoTitle) && !n.some((x) => /^(anon|PUBLIC):/.test(x)); });
    const despuesSin = { ...despues, columnas: despues.columnas.filter((x) => !EXT_COLS.some((c) => x.startsWith(`${c}:`))) };
    const acepta = [
        [null, null, null, null], ['tvmaze', '169', 'https://static.tvmaze.com/x.jpg', 'finished'], ['anilist', '21', null, 'airing'], ['openlibrary', 'OL1W', 'https://covers.openlibrary.org/b/id/1-M.jpg', null], ['tvmaze', 'x'.repeat(64), `https://a.com/${'x'.repeat(486)}`, null],
    ];
    const rechaza = [
        ['tmdb', '1', null, null], ['', '1', null, null], ['TVMAZE', '1', null, null], ['tvmaze', '1', null, 'AIRING'], ['tvmaze', '1', null, ''],
        ['tvmaze', '1', 'http://x.jpg', null], ['tvmaze', '1', `https://a.com/${'x'.repeat(487)}`, null], ['tvmaze', 'x'.repeat(65), null, null], ['tvmaze', '', null, null],
        ['tvmaze', null, null, null], [null, '1', null, null], [null, null, 'https://a.com/x.jpg', null], [null, null, null, 'airing'],
    ];
    const rA = [], rR = [];
    for (const v of acepta) rA.push(await ins(v));
    for (const v of rechaza) rR.push(await ins(v));
    const filaPrevia = (await S.pg.query(`select ${EXT_COLS.join(', ')} from public.backlog where id = $1`, [previa])).rows[0];
    tabla('CHECK real y privilegios', [
        { caso: 'sin la migración: la columna no existe (42703)', esperado: '42703', obtenido: antesIns },
        { caso: 'con la migración: la fila previa queda en NULL; 5 combinaciones válidas aceptadas (NULL, las 3 fuentes, id de 64 y portada de 500)', esperado: { err: null, previa: NULAS, acepta: ['ok', 'ok', 'ok', 'ok', 'ok'] }, obtenido: { err: errMig, previa: filaPrevia, acepta: rA } },
        { caso: '13 rechazadas con 23514: fuente (tmdb, vacía, mayúsculas), estado (mayúsculas, vacío), portada (http, 501), id (65, vacío), par (fuente sin id, id sin fuente) y A2 (portada o estado sin fuente)', esperado: Array(13).fill('23514'), obtenido: rR },
        { caso: 'privilegios de tabla (anon, authenticated, PUBLIC, service_role) y de las columnas que ya existían, políticas y RLS idénticos antes y después', esperado: antes, obtenido: despuesSin },
        { caso: 'las 4 columnas heredan exactamente los privilegios de columna de title (nada para anon / PUBLIC)', esperado: true, obtenido: heredada },
    ]);
    const sql = readFileSync('supabase/verificar-fase7-8a.sql', 'utf8');
    const escritura = /\b(insert|update|delete|alter|create|drop|grant|revoke|truncate)\b/i.test(sql.replace(/--.*$/gm, '').replace(/'[^']*'/g, "''"));
    const conMig = (await S.pg.query(sql)).rows;
    const sinMig = (await (await servidor({ conNueva: false })).pg.query(sql)).rows;
    tabla('verificar-fase7-8a.sql (14 filas)', [
        { caso: 'solo lectura (un SELECT, sin escritura fuera de comentarios y literales)', esperado: false, obtenido: escritura },
        { caso: 'con la migración: 14 filas, todas ok', esperado: { filas: 14, malas: [] }, obtenido: { filas: conMig.length, malas: conMig.filter((r) => !r.ok).map((r) => `${r.orden}:${r.valor}`) } },
        { caso: 'sin la migración: fallan solo las filas 1–9 (columnas y CHECK), sin error', esperado: [1, 2, 3, 4, 5, 6, 7, 8, 9], obtenido: sinMig.filter((r) => !r.ok).map((r) => r.orden) },
    ]);
    const AUD = readFileSync('supabase/auditar-fase6.sql', 'utf8');
    const X = await servidor();
    const u = '00000000-0000-4000-8000-0000000078d2';
    await X.pg.query('insert into auth.users (id) values ($1)', [u]);
    await X.pg.query("insert into auth.identities (user_id, provider) values ($1, 'google')", [u]);
    await X.pg.exec('begin transaction read only');
    let a12;
    try { a12 = (await X.pg.query(AUD)).rows; } finally { await X.pg.exec('rollback'); }
    const kind = (r) => (r.esperado === null ? 'I' : r.chequeo.startsWith('(solo Supabase)') ? 'S' : 'E');
    const estrictos = a12.filter((r) => kind(r) === 'E');
    const v2 = (await (await servidor()).pg.query(readFileSync('supabase/verificar-fase2.sql', 'utf8'))).rows;
    check(`auditar-fase6.sql con la migración: ${estrictos.filter((r) => r.ok === true).length}/${estrictos.length} estrictos ok; verificar-fase2.sql ${v2.filter((r) => r.ok).length}/${v2.length}`,
        estrictos.length === 16 && estrictos.every((r) => r.ok === true) && v2.length === 22 && v2.every((r) => r.ok),
        [...estrictos.filter((r) => r.ok !== true).map((r) => `aud #${r.orden} ${r.valor}`), ...v2.filter((r) => !r.ok).map((r) => `v2 ${r.orden}:${r.valor}`)].join(', '));
}

// =============================================================================================
seccion('11. Sync entre 2 dispositivos: un título con metadatos y un «Nuevo título» de Series');
{
    const S = await servidor();
    const uid = '00000000-0000-4000-8000-0000000078e1';
    await nuevoUsuario(S, uid);
    const A = await entorno(uid);
    A.ok(await A.db.addBacklogItem(uid, { type: 'reading', subtype: 'manga', title: 'One Piece', start_year: 1997, tags: [], externo: EXT_AL }), 'manga');
    const cat = await A.catVideo('Video sync 7.8a');
    A.ok(await A.db.addSeriesWithSeasons({ category_id: cat.id, name: 'Breaking Bad', description: '', status: 'Nueva', current_season: 1, current_episode: 1, total_seasons: 1 }, [{ season_number: 1, episode_count: 7, has_episode_zero: 0 }], { newTitle: { type: 'series', subtype: null, start_year: 2008, externo: EXT_TV } }), 'nuevo título');
    A.usar();
    await quiet(() => engine.ensureInitialUpload(CFG));
    const oa = await quiet(() => engine.syncOnce(CFG, S.T));
    const B = await entorno(uid);
    B.usar();
    await quiet(() => engine.ensureInitialUpload(CFG));
    const ob = await quiet(() => engine.syncOnce(CFG, S.T));
    A.usar(); await quiet(() => engine.syncOnce(CFG, S.T));
    const cmp = compareSnapshots(snapshotDb(A.dev.path), snapshotDb(B.dev.path));
    const srv = (await S.pg.query(`select title, ${EXT_COLS.join(', ')} from public.backlog where user_id = $1 and deleted_at is null order by title`, [uid])).rows;
    const enB = [await B.titulo('Breaking Bad'), await B.titulo('One Piece')].map((t) => t && { title: t.title, ...Object.fromEntries(EXT_COLS.map((c) => [c, t[c]])) });
    tabla('A sube, B baja', [{
        caso: 'los 2 títulos con sus metadatos llegan iguales al servidor y a B; los dos dispositivos idénticos',
        esperado: { a: 'ok', b: 'ok', identicos: true, servidor: [{ title: 'Breaking Bad', ...EXT_TV }, { title: 'One Piece', ...EXT_AL }], b_: [{ title: 'Breaking Bad', ...EXT_TV }, { title: 'One Piece', ...EXT_AL }] },
        obtenido: { a: oa.status, b: ob.status, identicos: cmp.identical, servidor: srv, b_: enB },
    }]);
    A.usar(); const z1 = await quiet(() => engine.syncOnce(CFG, S.T));
    B.usar(); const z2 = await quiet(() => engine.syncOnce(CFG, S.T));
    tabla('segunda sincronización', [{ caso: 'remota y local en 0 (A y B)', esperado: [[0, 0], [0, 0]], obtenido: [[z1.remoteWrites, z1.localWrites], [z2.remoteWrites, z2.localWrites]] }]);
}

// =============================================================================================
seccion(`12. Compatibilidad a (la 1.4.17, ${REF}, contra el servidor CON la migración 12) y b (la 1.4.18 contra uno SIN ella, con A7)`);
{
    // a) La 1.4.17 ignora las columnas (fromRemote solo mapea las suyas) y su upsert no las manda: el
    // servidor conserva los metadatos aunque la 1.4.17 edite el título.
    const S = await servidor();
    const uid = '00000000-0000-4000-8000-0000000078f1';
    await nuevoUsuario(S, uid);
    const N = await entorno(uid);
    N.ok(await N.db.addBacklogItem(uid, { type: 'series', title: 'Breaking Bad', tags: [], externo: EXT_TV }), 'alta');
    const t = await N.titulo('Breaking Bad');
    N.usar();
    await quiet(() => engine.ensureInitialUpload(CFG));
    const n1 = await quiet(() => engine.syncOnce(CFG, S.T));
    const O = await vieja.dispositivo(uid, __setDatabasePath);
    O.usar();
    await quiet(() => vieja.engine.ensureInitialUpload(CFG_VIEJA));
    const o1 = await quiet(() => vieja.engine.syncOnce(CFG_VIEJA, S.T));
    const filaO = await O.svc.db.getFirstAsync('SELECT * FROM backlog WHERE id = ?', [t.id]);
    const ren = await quiet(() => O.svc.updateBacklogItem(t.id, { title: 'Breaking Bad (2008)', year: null, format: '24 min', start_year: 2008, end_year: 2013, subtype: null, tags: [] }));
    O.usar();
    const o2 = await quiet(() => vieja.engine.syncOnce(CFG_VIEJA, S.T));
    N.usar();
    const n2 = await quiet(() => engine.syncOnce(CFG, S.T));
    const srv = (await S.pg.query(`select title, ${EXT_COLS.join(', ')} from public.backlog where id = $1`, [t.id])).rows[0];
    const local = await N.titulo('Breaking Bad (2008)');
    await O.svc.db.closeAsync();
    tabla('compatibilidad a', [{
        caso: 'la 1.4.17 baja el título sin las columnas, lo renombra y sube; el servidor y la 1.4.18 conservan los metadatos',
        esperado: { n1: 'ok', o1: 'ok', o_ve: { existe: true, columnas: false }, renombra: true, o2: 'ok', n2: 'ok', servidor: { title: 'Breaking Bad (2008)', ...EXT_TV }, nueva: { title: 'Breaking Bad (2008)', ...EXT_TV } },
        obtenido: { n1: n1.status, o1: o1.status, o_ve: { existe: !!filaO, columnas: !!filaO && EXT_COLS.some((c) => c in filaO) }, renombra: !!ren.success, o2: o2.status, n2: n2.status, servidor: srv, nueva: local && { title: local.title, ...Object.fromEntries(EXT_COLS.map((c) => [c, local[c]])) } },
    }]);

    // b) La 1.4.18 contra un servidor sin la migración 12: backlog bloqueado (columna desconocida, no es
    // red); A7: un «Nuevo título» desde Series deja la serie (y sus temporadas) esperando al padre; tras el
    // SQL y "Reintentar", converge y la outbox queda en 0.
    const Sb = await servidor({ conNueva: false });
    const uidB = '00000000-0000-4000-8000-0000000078f2';
    await nuevoUsuario(Sb, uidB);
    const M = await entorno(uidB);
    M.ok(await M.db.addBacklogItem(uidB, { type: 'reading', subtype: 'book', title: 'Dune', tags: [], externo: EXT_OL }), 'libro');
    const catB = await M.catVideo('Video compat b');
    M.ok(await M.db.addSeriesWithSeasons({ category_id: catB.id, name: 'Breaking Bad', description: '', status: 'Nueva', current_season: 1, current_episode: 1, total_seasons: 1 }, [{ season_number: 1, episode_count: 7, has_episode_zero: 0 }], { newTitle: { type: 'series', subtype: null, start_year: 2008, externo: EXT_TV } }), 'nuevo título');
    M.usar();
    await quiet(() => engine.ensureInitialUpload(CFG));
    const b1 = await quiet(() => engine.syncOnce(CFG, Sb.T));
    const bloqueadas = (await D.all(M.dev, 'SELECT DISTINCT table_name t FROM outbox WHERE blocked_at IS NOT NULL ORDER BY 1')).map((r) => r.t);
    const serieId = (await M.uno("SELECT id FROM series WHERE name = 'Breaking Bad'")).id;
    const esperaSerie = await D.one(M.dev, 'SELECT last_error e, blocked_at b FROM outbox WHERE table_name = ? AND row_id = ?', ['series', serieId]);
    const srvSerie1 = (await Sb.pg.query('select count(*)::int n from public.series where id = $1', [serieId])).rows[0].n;
    const srvCat1 = (await Sb.pg.query('select count(*)::int n from public.entertainment_categories where id = $1', [catB.id])).rows[0].n;
    await Sb.aplicarNueva();
    M.usar();
    await quiet(() => engine.unblockAll());
    const b2 = await quiet(() => engine.syncOnce(CFG, Sb.T));
    const ob = await D.one(M.dev, 'SELECT COUNT(*) raw, SUM(blocked_at IS NOT NULL) blocked FROM outbox');
    const srvB = (await Sb.pg.query(`select title, ${EXT_COLS.join(', ')} from public.backlog where user_id = $1 order by title`, [uidB])).rows;
    const srvSerie2 = (await Sb.pg.query('select count(*)::int n from public.series where id = $1 and backlog_id is not null', [serieId])).rows[0].n;
    const srvTemp = (await Sb.pg.query('select count(*)::int n from public.seasons where series_id = $1', [serieId])).rows[0].n;
    tabla('compatibilidad b (con A7)', [{
        caso: 'servidor sin la migración → backlog bloqueado, la serie del «Nuevo título» esperando al padre (PARENT_BLOCKED), la categoría sí sube → SQL → Reintentar → converge, outbox en 0',
        esperado: { ciclo1: true, bloqueadas: ['backlog'], serie: { e: engine.PARENT_BLOCKED, bloqueada: false }, srvAntes: { serie: 0, cat: 1 }, trasReintentar: 'ok', outbox: { raw: 0, blocked: 0 }, servidor: [{ title: 'Breaking Bad', ...EXT_TV }, { title: 'Dune', ...EXT_OL }], srvDespues: { serie: 1, temporadas: 1 } },
        obtenido: { ciclo1: ['ok', 'offline', 'error'].includes(b1.status), bloqueadas, serie: { e: esperaSerie && esperaSerie.e, bloqueada: !!(esperaSerie && esperaSerie.b) }, srvAntes: { serie: srvSerie1, cat: srvCat1 }, trasReintentar: b2.status, outbox: { raw: ob.raw, blocked: ob.blocked || 0 }, servidor: srvB, srvDespues: { serie: srvSerie2, temporadas: srvTemp } },
    }]);
}

// =============================================================================================
seccion('13. Versión');
{
    const app = JSON.parse(leer('app.json')).expo;
    check('versión 1.4.18 / versionCode 32 (7.8a)', app.version === '1.4.18' && app.android.versionCode === 32, `${app.version} / ${app.android.versionCode}`);
}

try { rmSync(WORK, { recursive: true, force: true }); } catch { /* conexiones abiertas en Windows */ }
console.log(fallas === 0 ? `\nFASE 7.8a: ${total} OK.` : `\n${fallas} de ${total} prueba(s) fallaron.`);
process.exit(fallas === 0 ? 0 : 1);
