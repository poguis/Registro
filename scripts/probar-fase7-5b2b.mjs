// Pruebas de la Fase 7.5b2b: selector «De Pendiente» dinámico (O10) y títulos completos dentro de las
// categorías (O15). Decisiones F5, F7, F9–F14 y P1–P8 del plan aprobado, con sus ajustes: F5 sin
// candidatos → «Todos», las series de F5 sin el filtro de la pestaña y los botones de la fila
// compacta con su valor activo.
//
// Tablas esperadas ESCRITAS A MANO desde las decisiones. Lógica pura real (src/entertainment/),
// comprobaciones estáticas con @babel/parser sobre las pantallas reales y la referencia fija ca79980
// (cierre de la 7.5b2a: selectorCandidates y el sortCandidates retirado), cargada con `git show` en
// un temporal. Nunca toca un proyecto remoto ni datos reales; no imprime filas.
//
// Secciones:
//   1. F5: preselección (linkedKinds, preselectKind, sin candidatos → Todos) y la lista de series
//   2. filtros del selector: tipo, etiquetas (F12), años, orden (F13), búsqueda, textos y botones
//   3. equivalencia con ca79980 y cambios de orden declarados
//   4. comprobaciones estáticas (con controles negativos)
//
// Uso: node scripts/probar-fase7-5b2b.mjs
import { parse } from '@babel/parser';
import traverseModule from '@babel/traverse';
import './lib/test-hooks.mjs';
import { readFileSync, readdirSync, statSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const traverse = traverseModule.default || traverseModule;

const L = await import('../src/entertainment/backlogList.ts');
const link = await import('../src/entertainment/link.ts');
const T = await import('../src/entertainment/tags.ts');
const pila = await import('../src/hooks/hojasAbiertas.js');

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

const REF = 'ca79980';
const PICKER = 'src/components/PendientePicker.js';
const DETALLE = 'src/screens/SeriesDetailScreen.js';
const DETALLE_LECTURA = 'src/screens/ReadingDetailScreen.js';
const REGISTRO = 'src/screens/ChapterRegistryScreen.js';
const REGISTRO_LECTURA = 'src/screens/ReadingRegistryScreen.js';
const CATEGORIAS = 'src/screens/SeriesAnimeScreen.js';

const leer = (p) => readFileSync(p, 'utf8');
const astDe = (codigo) => parse(codigo, { sourceType: 'module', plugins: ['jsx', 'typescript'] });
const nombreJsx = (n) => (n && n.openingElement && n.openingElement.name && n.openingElement.name.name) || null;
const attr = (el, nombre) => el.openingElement.attributes.find((a) => a.name && a.name.name === nombre);
function sinComentarios(src) {
    let out = '', i = 0, cadena = null;
    while (i < src.length) {
        const c = src[i], d = src[i + 1];
        if (cadena) { out += c; if (c === '\\') { out += d ?? ''; i += 2; continue; } if (c === cadena) cadena = null; i++; continue; }
        if (c === '"' || c === "'" || c === '`') { cadena = c; out += c; i++; continue; }
        if (c === '/' && d === '/') { while (i < src.length && src[i] !== '\n') i++; continue; }
        if (c === '/' && d === '*') { i += 2; while (i < src.length && !(src[i] === '*' && src[i + 1] === '/')) i++; i += 2; continue; }
        out += c; i++;
    }
    return out;
}
function archivos(dir) {
    const out = [];
    for (const n of readdirSync(dir)) {
        const p = join(dir, n);
        if (statSync(p).isDirectory()) out.push(...archivos(p));
        else if (/\.(js|jsx|ts|tsx)$/.test(n)) out.push(relative('.', p).replace(/\\/g, '/'));
    }
    return out;
}
const sembrar = (codigo, de, a) => { if (!codigo.includes(de)) throw new Error(`control: no está «${de.slice(0, 70)}»`); return codigo.replace(de, a); };
const ids = (xs) => xs.map((x) => x.id);

// Referencia fija: link.ts de ca79980 (sin imports) en un temporal .mts.
const REFDIR = join(tmpdir(), 'registro-pruebas-fase7-5b2b', `ref-${REF}`);
mkdirSync(REFDIR, { recursive: true });
const linkRefArchivo = join(REFDIR, 'link.mts');
writeFileSync(linkRefArchivo, execFileSync('git', ['show', `${REF}:src/entertainment/link.ts`], { encoding: 'utf8' }));
const linkRef = await import(pathToFileURL(linkRefArchivo).href);

// =============================================================================================
seccion('1. F5: preselección del tipo o subtipo');
{
    const titulos = new Map([
        ['b1', { id: 'b1', type: 'series' }], ['b2', { id: 'b2', type: 'anime' }], ['b3', { id: 'b3', type: 'series' }],
        ['b5', { id: 'b5', type: 'anime' }],
        ['r1', { id: 'r1', type: 'reading', subtype: 'manga' }], ['r2', { id: 'r2', type: 'reading', subtype: null }], ['r3', { id: 'r3', type: 'reading', subtype: 'book' }],
    ]);
    const series = [
        { id: 's1', backlog_id: 'b1', linked_title_alive: 1 },
        { id: 's2', backlog_id: 'b2', linked_title_alive: 1 },
        { id: 's3', backlog_id: 'b3', linked_title_alive: 1, deleted_at: '2026-11-01T00:00:00.000Z' }, // borrada
        { id: 's4', backlog_id: null, linked_title_alive: 0 },                                          // heredada sin vínculo
        { id: 's5', backlog_id: 'b5', linked_title_alive: 0 },                                          // título no vivo
        { id: 's6', backlog_id: 'b6', linked_title_alive: 1 },                                          // título que no llegó
        { id: 's7', backlog_id: 'b1', linked_title_alive: 1 },                                          // otra serie del mismo título
    ];
    const lect = [
        { id: 'o1', backlog_id: 'r1', linked_title_alive: 1 },
        { id: 'o2', backlog_id: 'r2', linked_title_alive: 1 }, // lectura sin subtipo (P1: no cuenta)
        { id: 'o3', backlog_id: 'r3', linked_title_alive: 1 },
    ];
    tabla('linkedKinds: cuenta por serie viva con título vivo (no cuentan borradas, heredadas sin vínculo, títulos no vivos ni lectura sin subtipo)', [
        { caso: 'video', esperado: ['series', 'anime', 'series'], obtenido: link.linkedKinds('video', series, titulos) },
        { caso: 'lectura', esperado: ['manga', 'book'], obtenido: link.linkedKinds('reading', lect, titulos) },
        { caso: 'sin series', esperado: [], obtenido: link.linkedKinds('video', [], titulos) },
    ]);
    const cv = [{ type: 'series' }, { type: 'anime' }];
    const soloAnime = [{ type: 'anime' }];
    const cl = [{ subtype: 'manga' }, { subtype: 'book' }, { subtype: null }];
    tabla('preselectKind: el más frecuente; empate, ninguno o sin candidatos → Todos (ajuste 1)', [
        { caso: 'mayoría de Serie, con candidatos de Serie', esperado: 'series', obtenido: link.preselectKind('video', ['series', 'series', 'anime'], cv) },
        { caso: 'mayoría de Anime, con candidatos de Anime', esperado: 'anime', obtenido: link.preselectKind('video', ['anime', 'anime', 'series'], cv) },
        { caso: 'empate → Todos', esperado: 'Todos', obtenido: link.preselectKind('video', ['series', 'anime'], cv) },
        { caso: 'sin vinculadas → Todos', esperado: 'Todos', obtenido: link.preselectKind('video', [], cv) },
        { caso: 'lectura: mayoría de Manga, con candidatos de Manga', esperado: 'manga', obtenido: link.preselectKind('reading', ['manga', 'manga', 'book'], cl) },
        { caso: 'el más frecuente SIN candidatos → Todos', esperado: 'Todos', obtenido: link.preselectKind('video', ['series', 'series', 'anime'], soloAnime) },
        { caso: 'lectura: el subtipo preseleccionado sin candidatos → Todos', esperado: 'Todos', obtenido: link.preselectKind('reading', ['comic', 'comic'], cl) },
        { caso: 'sin candidatos de ningún tipo → Todos', esperado: 'Todos', obtenido: link.preselectKind('video', ['series'], []) },
    ]);
    // Ajuste 2: F5 usa TODAS las series vivas de la categoría (originalList), no la lista de la
    // pestaña (getFilteredSeries). Estático en las dos pantallas, con control negativo.
    const usaListaCompleta = (codigo) => /linkedKinds\(category\.type, originalList, titulos\)/.test(codigo) && !/linkedKinds\([^)]*getFilteredSeries/.test(codigo);
    const D = leer(DETALLE), R = leer(DETALLE_LECTURA);
    const sembrada = D.replace('linkedKinds(category.type, originalList, titulos)', 'linkedKinds(category.type, getFilteredSeries(), titulos)');
    check('ajuste 2: la preselección usa todas las series vivas de la categoría (originalList, sin el filtro de la pestaña) en video y en lectura (control negativo: getFilteredSeries)',
        usaListaCompleta(D) && usaListaCompleta(R) && sembrada !== D && !usaListaCompleta(sembrada));
}

// =============================================================================================
seccion('2. Filtros del selector (F7, F9, F12, F13; ajuste 3)');
{
    const lect = [
        { id: 'l1', type: 'reading', subtype: 'book', title: 'Uno' },
        { id: 'l2', type: 'reading', subtype: null, title: 'Dos' },
        { id: 'l3', type: 'reading', subtype: 'manga', title: 'Tres' },
    ];
    tabla('"Sin subtipo" solo aparece con Todos (filterByKind)', [
        { caso: 'Todos', esperado: ['l1', 'l2', 'l3'], obtenido: ids(L.filterByKind(lect, 'reading', 'Todos')) },
        { caso: 'Libro / Cómic / Manga', esperado: [['l1'], [], ['l3']], obtenido: ['book', 'comic', 'manga'].map((k) => ids(L.filterByKind(lect, 'reading', k))) },
        { caso: 'video por type', esperado: ['a'], obtenido: ids(L.filterByKind([{ id: 'a', type: 'anime' }, { id: 's', type: 'series' }], 'video', 'anime')) },
    ]);

    const inicial = L.estadoInicialSelector('anime');
    const ensuciado = { ...inicial, search: 'x', year: 2010, tags: { keys: ['drama'], none: false }, order: { field: 'title', dir: 'asc' } };
    // F7 (estático): al abrirse, el selector vuelve a estadoInicialSelector(preselectKind(...)) y cierra el panel.
    const revisarF7 = (codigo) => {
        let ok = false;
        traverse(astDe(codigo), {
            CallExpression(p) {
                if (p.node.callee.name !== 'useEffect') return;
                const deps = p.node.arguments[1];
                if (!deps || deps.type !== 'ArrayExpression' || deps.elements.length !== 1 || deps.elements[0].name !== 'visible') return;
                const cuerpo = codigo.slice(p.node.arguments[0].start, p.node.arguments[0].end);
                if (/setEstado\(estadoInicialSelector\(preselectKind\(/.test(cuerpo) && /setPanel\(null\)/.test(cuerpo)) ok = true;
            },
        });
        return ok;
    };
    const P = leer(PICKER);
    const sinReinicio = P.replace('setEstado(estadoInicialSelector(preselectKind(tipoCategoria, linkedKinds || [], candidates || [])));', '');
    tabla('F7: el selector siempre empieza limpio con la preselección', [
        { caso: 'estadoInicialSelector', esperado: { kind: 'anime', search: '', year: null, tags: { keys: [], none: false }, order: { field: 'created_at', dir: 'desc' } }, obtenido: inicial },
        { caso: 'reabrir tras ensuciarlo vuelve al inicio', esperado: inicial, obtenido: L.estadoInicialSelector(ensuciado.kind) },
        { caso: 'el selector se reinicia en cada apertura (estático) y el control negativo lo detecta', esperado: [true, false], obtenido: [revisarF7(P), sinReinicio !== P && revisarF7(sinReinicio)] },
    ]);

    const catalogo = [
        { id: '1', section: 'series', name: 'Shounen', name_key: 'shounen' },
        { id: '2', section: 'anime', name: 'shounen', name_key: 'shounen' },
        { id: '3', section: 'anime', name: 'Isekai', name_key: 'isekai' },
        { id: '4', section: 'series', name: 'Drama', name_key: 'drama' },
        { id: '5', section: 'anime', name: 'Mecha', name_key: 'mecha', deleted_at: '2026-01-01T00:00:00.000Z' },
        { id: '6', section: 'reading', name: 'Clásico', name_key: 'clásico' },
    ];
    const nombres = (rows) => T.sortForDisplay(rows.map((r) => r.name));
    tabla('F12: etiquetas según el tipo; con Todos, la unión por clave (gana Series, P6)', [
        { caso: 'secciones: video Todos / Serie / Anime / lectura', esperado: [['series', 'anime'], ['series'], ['anime'], ['reading']], obtenido: [L.pickerTagSections('video', 'Todos'), L.pickerTagSections('video', 'series'), L.pickerTagSections('video', 'anime'), L.pickerTagSections('reading', 'manga')] },
        { caso: 'Todos: dos grafías de "shounen" → una chip, con el nombre de Series; Mecha borrada no sale', esperado: ['Drama', 'Isekai', 'Shounen'], obtenido: nombres(T.liveTagsOfSections(catalogo, L.pickerTagSections('video', 'Todos'))) },
        { caso: 'Anime: solo las de Anime', esperado: ['Isekai', 'shounen'], obtenido: nombres(T.liveTagsOfSections(catalogo, ['anime'])) },
        { caso: 'lectura: las de Lectura', esperado: ['Clásico'], obtenido: nombres(T.liveTagsOfSections(catalogo, ['reading'])) },
    ]);
    tabla('F12: cambiar el tipo limpia las etiquetas (y conserva búsqueda, año y orden)', [
        { caso: 'de Anime a Serie', esperado: { ...ensuciado, kind: 'series', tags: { keys: [], none: false } }, obtenido: L.cambiarTipoSelector(ensuciado, 'series') },
    ]);

    const cand = [
        { id: 'c1', type: 'series', title: 'Alfa', tags: '["Drama","Shounen"]', start_year: 2010, created_at: '2026-01-01T00:00:00.000Z' },
        { id: 'c2', type: 'anime', title: 'Beta', tags: '["shounen"]', start_year: 2012, created_at: '2026-01-02T00:00:00.000Z' },
        { id: 'c3', type: 'series', title: 'Gamma', tags: null, start_year: null, year: null, created_at: '2026-01-03T00:00:00.000Z' },
        { id: 'c4', type: 'anime', title: 'Delta', tags: '["Isekai"]', start_year: 2010, created_at: '2026-01-04T00:00:00.000Z' },
    ];
    const lista = (estado) => ids(L.pickerList(cand, 'video', { ...L.estadoInicialSelector('Todos'), ...estado })).sort();
    tabla('F12: TODAS las etiquetas elegidas (por clave) o "Sin etiquetas"', [
        { caso: 'Shounen (las dos grafías)', esperado: ['c1', 'c2'], obtenido: lista({ tags: { keys: ['SHOUNEN'] } }) },
        { caso: 'Drama y Shounen (TODAS)', esperado: ['c1'], obtenido: lista({ tags: { keys: ['drama', 'shounen'] } }) },
        { caso: '"Sin etiquetas" (exclusivo)', esperado: ['c3'], obtenido: lista({ tags: { keys: ['drama'], none: true } }) },
    ]);

    const P2 = leer(PICKER);
    tabla('años: de TODOS los candidatos (P2), "Sin año" solo si existe, y se mantienen al cambiar de tipo', [
        { caso: 'años de todos los candidatos (los dos tipos)', esperado: { years: [2012, 2010], hasNone: true }, obtenido: L.availableYears(cand) },
        { caso: 'sin títulos sin año → sin "Sin año"', esperado: false, obtenido: L.availableYears(cand.filter((c) => c.id !== 'c3')).hasNone },
        { caso: 'el año elegido sigue al cambiar de tipo', esperado: 2012, obtenido: L.cambiarTipoSelector({ ...L.estadoInicialSelector('Todos'), year: 2012 }, 'anime').year },
        { caso: 'el año 2010 filtra en Todos y en Anime', esperado: [['c1', 'c4'], ['c4']], obtenido: [lista({ year: 2010 }), lista({ year: 2010, kind: 'anime' })] },
        { caso: 'el selector toma los años de los candidatos, no de la lista filtrada (estático)', esperado: true, obtenido: /availableYears\(candidates \|\| \[\]\)/.test(P2) },
    ]);

    // F13: los órdenes de Pendiente sobre un conjunto con los casos que cambian (§5 del plan).
    const D = [
        { id: 'x1', type: 'series', title: 'abeja', start_year: 2010, created_at: '2026-01-01T00:00:00.000Z' },
        { id: 'x2', type: 'anime', title: 'Abeja', start_year: 2010, created_at: '2026-01-02T00:00:00.000Z' },
        { id: 'x3', type: 'series', title: 'abaco', start_year: null, year: 2005, created_at: '2026-01-03T00:00:00.000Z' },
        { id: 'x4', type: 'series', title: 'Ábaco', start_year: 2000, created_at: '2026-01-04T00:00:00.000Z' },
    ];
    const ord = (field, dir) => ids(L.pickerList(D, 'video', { ...L.estadoInicialSelector('Todos'), order: { field, dir } }));
    tabla('F13: orden por defecto (Registro ↓) y los 3 órdenes en los dos sentidos, escrito a mano', [
        { caso: 'por defecto', esperado: ['x4', 'x3', 'x2', 'x1'], obtenido: ids(L.pickerList(D, 'video', L.estadoInicialSelector('Todos'))) },
        { caso: 'Registro ↑', esperado: ['x1', 'x2', 'x3', 'x4'], obtenido: ord('created_at', 'asc') },
        { caso: 'Año ↑ (x3 cuenta por year; empate 2010 → título: abeja antes que Abeja)', esperado: ['x4', 'x3', 'x1', 'x2'], obtenido: ord('year', 'asc') },
        { caso: 'Año ↓ (el empate sigue ascendente por título)', esperado: ['x1', 'x2', 'x3', 'x4'], obtenido: ord('year', 'desc') },
        { caso: 'Título ↑ (abaco, Ábaco, abeja, Abeja)', esperado: ['x3', 'x4', 'x1', 'x2'], obtenido: ord('title', 'asc') },
        { caso: 'Título ↓', esperado: ['x2', 'x1', 'x4', 'x3'], obtenido: ord('title', 'desc') },
    ]);

    tabla('búsqueda (F9) combinada con tipo, año y etiquetas', [
        { caso: '"ALF" en Todos', esperado: ['c1'], obtenido: lista({ search: 'ALF' }) },
        { caso: '"a" + Anime + 2010', esperado: ['c4'], obtenido: lista({ search: 'a', kind: 'anime', year: 2010 }) },
        { caso: '"e" + Shounen', esperado: ['c2'], obtenido: lista({ search: 'e', tags: { keys: ['shounen'] } }) },
        { caso: 'sin coincidencias', esperado: [], obtenido: lista({ search: 'zzz' }) },
        { caso: '"n" encuentra "ñ"', esperado: ['n1'], obtenido: ids(L.pickerList([{ id: 'n1', type: 'series', title: 'Ñandú' }], 'video', { ...L.estadoInicialSelector('Todos'), search: 'nandu' })) },
    ]);

    const SD = leer(DETALLE), RD = leer(DETALLE_LECTURA);
    tabla('textos de página vacía (P8: un tipo sin títulos se puede elegir y muestra el texto)', [
        { caso: 'texto del selector', esperado: 'No hay títulos con estos filtros.', obtenido: L.PICKER_EMPTY_TEXT },
        { caso: 'Serie cuando solo hay Anime → lista vacía', esperado: [], obtenido: ids(L.pickerList([{ id: 'a', type: 'anime', title: 'A' }], 'video', L.estadoInicialSelector('series'))) },
        { caso: 'el selector lo usa como ListEmptyComponent (estático)', esperado: true, obtenido: /ListEmptyComponent=\{<Text[^>]*>\{PICKER_EMPTY_TEXT\}<\/Text>\}/.test(P2) },
        { caso: 'sin candidatos sigue la hoja de antes, sin abrir el selector (video y lectura)', esperado: [true, true], obtenido: [/informar\('Sin títulos en Pendiente', 'No hay series ni anime en estado Pendiente\. Usa "Nuevo título"\.'\)/.test(SD), /informar\('Sin títulos en Pendiente', 'No hay lecturas en estado Pendiente\. Usa "Nuevo título"\.'\)/.test(RD)] },
    ]);

    const E = L.estadoInicialSelector('Todos');
    tabla('ajuste 3: los botones de la fila compacta muestran su valor activo', [
        { caso: 'inicial', esperado: { anio: 'Año', etiquetas: 'Etiquetas', orden: 'Registro ↓' }, obtenido: L.etiquetasFilaSelector(E) },
        { caso: 'año 2010, 2 etiquetas, Título ↑', esperado: { anio: '2010', etiquetas: 'Etiquetas 2', orden: 'Título ↑' }, obtenido: L.etiquetasFilaSelector({ ...E, year: 2010, tags: { keys: ['a', 'b'] }, order: { field: 'title', dir: 'asc' } }) },
        { caso: '"Sin año", "Sin etiquetas", Año ↓', esperado: { anio: 'Sin año', etiquetas: 'Etiquetas 1', orden: 'Año ↓' }, obtenido: L.etiquetasFilaSelector({ ...E, year: 'none', tags: { keys: [], none: true }, order: { field: 'year', dir: 'desc' } }) },
        { caso: 'Registro ↑', esperado: 'Registro ↑', obtenido: L.etiquetasFilaSelector({ ...E, order: { field: 'created_at', dir: 'asc' } }).orden },
        { caso: 'el selector usa esos textos en los botones (estático)', esperado: true, obtenido: /botonPanel\('anio', 'anio', textos\.anio/.test(P2) && /botonPanel\('etiquetas', 'etiquetas', textos\.etiquetas/.test(P2) && /botonPanel\('orden', 'orden', textos\.orden/.test(P2) },
    ]);
}

// =============================================================================================
seccion(`3. Equivalencia con ${REF} y cambios de orden declarados`);
{
    const filas = [
        { id: 'r1', type: 'series', status: 'Pendiente', title: 'Serie suelta' },
        { id: 'r2', type: 'anime', status: 'Pendiente', title: 'Anime suelto' },
        { id: 'r3', type: 'series', status: 'Terminado', title: 'Serie vista' },
        { id: 'r4', type: 'anime', status: 'Pendiente', title: 'Anime ligado', linked_series_id: 's1' },
        { id: 'r5', type: 'movie', status: 'Pendiente', title: 'Película' },
        { id: 'r6', type: 'reading', status: 'Pendiente', subtype: 'book', title: 'Libro' },
        { id: 'r7', type: 'reading', status: 'Pendiente', subtype: null, title: 'Sin subtipo' },
        { id: 'r8', type: 'series', status: 'Pendiente', title: 'Serie borrada', deleted_at: '2026-11-01T00:00:00.000Z' },
        { id: 'r9', type: 'reading', status: 'Mirando', subtype: 'manga', title: 'Leyendo' },
        { id: 'r10', type: 'reading', status: 'Pendiente', subtype: 'comic', title: 'Cómic ligado', linked_series_count: 1 },
        { id: 'r11', type: 'anime', status: 'Mirando', title: 'Anime mirando' },
    ];
    const conjunto = (tipo) => ids(L.pickerList(link.selectorCandidates(filas, tipo), tipo, L.estadoInicialSelector('Todos'))).sort();
    tabla(`equivalencia: con «Todos» y sin filtros, el CONJUNTO de candidatos es el de selectorCandidates de ${REF}`, [
        { caso: 'video', esperado: ids(linkRef.selectorCandidates(filas, 'video')).sort(), obtenido: conjunto('video') },
        { caso: 'lectura', esperado: ids(linkRef.selectorCandidates(filas, 'reading')).sort(), obtenido: conjunto('reading') },
        { caso: 'video, escrito a mano', esperado: ['r1', 'r2'], obtenido: conjunto('video') },
        { caso: 'lectura, escrito a mano', esperado: ['r6', 'r7'], obtenido: conjunto('reading') },
    ]);

    const D = [
        { id: 'x1', type: 'series', title: 'abeja', start_year: 2010, created_at: '2026-01-01T00:00:00.000Z' },
        { id: 'x2', type: 'anime', title: 'Abeja', start_year: 2010, created_at: '2026-01-02T00:00:00.000Z' },
        { id: 'x3', type: 'series', title: 'abaco', start_year: null, year: 2005, created_at: '2026-01-03T00:00:00.000Z' },
        { id: 'x4', type: 'series', title: 'Ábaco', start_year: 2000, created_at: '2026-01-04T00:00:00.000Z' },
    ];
    const nuevo = (field, dir) => ids(L.sortItems(D, { field, dir }));
    tabla(`cambios de orden declarados frente a sortCandidates de ${REF} (escritos a mano)`, [
        { caso: 'Título antes (base: sin mayúsculas ni acentos; empate → registro ↓)', esperado: ['x4', 'x3', 'x2', 'x1'], obtenido: ids(linkRef.sortCandidates(D, 'title')) },
        { caso: 'Título ahora (localeCompare "es"; empate → id)', esperado: ['x3', 'x4', 'x1', 'x2'], obtenido: nuevo('title', 'asc') },
        { caso: 'Año antes (solo start_year: x3 iba a "sin año")', esperado: ['x4', 'x2', 'x1', 'x3'], obtenido: ids(linkRef.sortCandidates(D, 'year')) },
        { caso: 'Año ahora (start_year ?? year; empate → título)', esperado: ['x4', 'x3', 'x1', 'x2'], obtenido: nuevo('year', 'asc') },
        { caso: 'Registro ↓ igual antes y ahora', esperado: [['x4', 'x3', 'x2', 'x1'], ['x4', 'x3', 'x2', 'x1']], obtenido: [ids(linkRef.sortCandidates(D, 'created')), nuevo('created_at', 'desc')] },
    ]);
}

// =============================================================================================
seccion('4. Comprobaciones estáticas');
{
    // El selector: sin Modal y su TextInput dentro de HojaConTeclado.
    const revisarSelector = (codigo) => {
        const malas = [];
        traverse(astDe(codigo), {
            ImportDeclaration(p) { if (p.node.source.value === 'react-native' && p.node.specifiers.some((s) => s.imported && s.imported.name === 'Modal')) malas.push('importa Modal'); },
            JSXElement(p) {
                const n = nombreJsx(p.node);
                if (n === 'Modal') malas.push(`Modal en ${p.node.loc.start.line}`);
                if (n === 'TextInput') {
                    let dentro = false;
                    for (let q = p.parentPath; q; q = q.parentPath) if (q.node.type === 'JSXElement' && nombreJsx(q.node) === 'HojaConTeclado') dentro = true;
                    if (!dentro) malas.push(`TextInput fuera de HojaConTeclado en ${p.node.loc.start.line}`);
                }
            },
        });
        return malas;
    };
    const P = leer(PICKER);
    const fuera = sembrar(sembrar(P, '    return (\n        <HojaConTeclado visible={!!visible} onClose={onClose}>', '    return (\n        <View><TextInput value="x" /><HojaConTeclado visible={!!visible} onClose={onClose}>'),
        '        </HojaConTeclado>\n    );', '        </HojaConTeclado></View>\n    );');
    const conModal = sembrar(P, '    return (\n        <HojaConTeclado visible={!!visible} onClose={onClose}>', '    return (\n        <Modal visible><HojaConTeclado visible={!!visible} onClose={onClose}>').replace('        </HojaConTeclado>\n    );', '        </HojaConTeclado></Modal>\n    );');
    check('el selector es una HojaConTeclado: sin Modal y con su TextInput dentro (controles negativos: campo fuera / Modal)',
        revisarSelector(P).length === 0 && revisarSelector(fuera).length > 0 && revisarSelector(conModal).length > 0, revisarSelector(P).join(', '));

    // O15: los títulos completos (sin numberOfLines) en los 7 lugares mapeados.
    const LUGARES = [
        [DETALLE, 'item.name'], [DETALLE, 'activeSeries?.name'], [DETALLE_LECTURA, 'item.name'], [DETALLE_LECTURA, 'activeSeries?.name'],
        [REGISTRO, 'item.seriesName'], [REGISTRO_LECTURA, 'item.seriesName'], [PICKER, 'item.title'],
    ];
    const textoDe = (codigo, el) => el.children.filter((c) => c.type === 'JSXExpressionContainer').map((c) => codigo.slice(c.expression.start, c.expression.end).replace(/\s/g, '')).join('|');
    const titulosSinLimite = (fuentes) => LUGARES.map(([archivo, expr]) => {
        const codigo = fuentes[archivo];
        let hallados = 0, conLimite = 0;
        traverse(astDe(codigo), {
            JSXElement(p) {
                if (nombreJsx(p.node) !== 'Text' || textoDe(codigo, p.node) !== expr) return;
                const st = attr(p.node, 'style');
                const estilo = st ? codigo.slice(st.value.start, st.value.end) : '';
                if (!/seriesName|modalTitle|filaTitulo/.test(estilo)) return;
                hallados++;
                if (attr(p.node, 'numberOfLines')) conLimite++;
            },
        });
        return { lugar: `${archivo.split('/').pop()}:${expr}`, ok: hallados >= 1 && conLimite === 0 };
    });
    const fuentes = Object.fromEntries([DETALLE, DETALLE_LECTURA, REGISTRO, REGISTRO_LECTURA, PICKER, CATEGORIAS].map((f) => [f, leer(f)]));
    const r15 = titulosSinLimite(fuentes);
    const sembrado15 = { ...fuentes, [REGISTRO_LECTURA]: sembrar(fuentes[REGISTRO_LECTURA], "<Text style={[styles.seriesName, { color: theme.ink }]}>{item.seriesName}</Text>", "<Text style={[styles.seriesName, { color: theme.ink }]} numberOfLines={2}>{item.seriesName}</Text>") };
    check(`O15: los ${LUGARES.length} títulos mapeados sin numberOfLines (control negativo: numberOfLines={2} en el Registro de tomos)`,
        r15.every((x) => x.ok) && !titulosSinLimite(sembrado15).every((x) => x.ok), r15.filter((x) => !x.ok).map((x) => x.lugar).join(', '));

    // El nombre de la categoría sigue en 2 líneas: cabeceras del detalle y de los Registros, y la lista.
    const NOMBRES_CAT = [[DETALLE, 'headerTitle'], [DETALLE_LECTURA, 'headerTitle'], [REGISTRO, 'headerTitle'], [REGISTRO_LECTURA, 'headerTitle'], [CATEGORIAS, 'cardTitle']];
    const nombresEnDos = (fs) => NOMBRES_CAT.map(([archivo, estilo]) => {
        const codigo = fs[archivo];
        let ok = false;
        traverse(astDe(codigo), {
            JSXElement(p) {
                if (nombreJsx(p.node) !== 'Text') return;
                const st = attr(p.node, 'style');
                if (!st || !codigo.slice(st.value.start, st.value.end).includes(`styles.${estilo}`)) return;
                const nl = attr(p.node, 'numberOfLines');
                ok = !!nl && nl.value && nl.value.expression && nl.value.expression.value === 2;
            },
        });
        return { lugar: `${archivo.split('/').pop()}:${estilo}`, ok };
    });
    const rc = nombresEnDos(fuentes);
    const sembradoCat = { ...fuentes, [CATEGORIAS]: fuentes[CATEGORIAS].replace(/(styles\.cardTitle[^>]*?) numberOfLines=\{2\}/, '$1') };
    check(`el nombre de la categoría sigue con numberOfLines={2} en los ${NOMBRES_CAT.length} lugares (control negativo: quitarlo de la lista de categorías)`,
        rc.every((x) => x.ok) && sembradoCat[CATEGORIAS] !== fuentes[CATEGORIAS] && !nombresEnDos(sembradoCat).every((x) => x.ok), rc.filter((x) => !x.ok).map((x) => x.lugar).join(', '));

    // Íconos: Icono.js sigue siendo el único importador; ICONOS sin cambios; los glifos nuevos existen.
    const SRC = archivos('src');
    const importadores = (fs) => Object.entries(fs).filter(([f, c]) => f !== 'src/components/Icono.js' && /from '@react-native-vector-icons\//.test(c)).map(([f]) => f);
    const fuentesSrc = Object.fromEntries(SRC.map((f) => [f, leer(f)]));
    let iconos = null, iconosSel = null;
    traverse(astDe(fuentesSrc['src/components/Icono.js']), {
        VariableDeclarator(p) {
            if (p.node.id.name === 'ICONOS') iconos = Object.fromEntries(p.node.init.properties.map((q) => [q.key.name, q.value.value]));
            if (p.node.id.name === 'ICONOS_SELECTOR') iconosSel = Object.fromEntries(p.node.init.properties.map((q) => [q.key.name, q.value.value]));
        },
    });
    const glifos = JSON.parse(leer('node_modules/@react-native-vector-icons/lucide/glyphmaps/Lucide.json'));
    tabla('íconos: Icono.js único importador (control negativo), ICONOS sin cambios y los glifos del selector existen', [
        { caso: 'único importador', esperado: [], obtenido: importadores(fuentesSrc) },
        { caso: 'control negativo: un import en otra pantalla se detecta', esperado: [PICKER], obtenido: importadores({ ...fuentesSrc, [PICKER]: `import { Lucide } from '@react-native-vector-icons/lucide/static';\n${fuentesSrc[PICKER]}` }) },
        { caso: 'ICONOS de Pendiente (11) sin cambios', esperado: 11, obtenido: iconos ? Object.keys(iconos).length : 0 },
        { caso: 'glifos del selector (P4)', esperado: { todos: 'layers', libro: 'book', comic: 'book-image', manga: 'book-open-text', anio: 'calendar', desplegar: 'chevron-down', plegar: 'chevron-up' }, obtenido: iconosSel },
        { caso: 'todos existen en el Lucide.json instalado', esperado: [], obtenido: Object.values(iconosSel || {}).filter((g) => !Object.hasOwn(glifos, g)) },
    ]);

    const TOCADOS = [PICKER, 'src/components/FilaTipos.js', 'src/components/EtiquetasFiltro.js', 'src/components/Icono.js', 'src/entertainment/backlogList.ts',
        'src/entertainment/link.ts', DETALLE, DETALLE_LECTURA, REGISTRO, REGISTRO_LECTURA];
    const conFranquicia = TOCADOS.filter((f) => /franchise|franquicia/i.test(sinComentarios(leer(f))));
    check(`sin franchise en los ${TOCADOS.length} archivos de código tocados`, conFranquicia.length === 0, conFranquicia.join(', '));

    const usanSortCandidates = SRC.filter((f) => /\bsortCandidates\b/.test(sinComentarios(fuentesSrc[f])));
    check('sortCandidates retirado (sin uso ni export en src/) y el selector ordena y filtra con backlogList (pickerList)',
        usanSortCandidates.length === 0 && /from '\.\.\/entertainment\/backlogList'/.test(fuentesSrc[PICKER]) && /pickerList\(candidates/.test(fuentesSrc[PICKER]), usanSortCandidates.join(', '));

    // Atrás con un panel abierto: la pila real (hojasAbiertas) cierra primero el panel y después la hoja.
    const log = [];
    const quitarHoja = pila.registrarHoja(() => log.push('hoja'));
    const quitarPanel = pila.registrarHoja(() => log.push('panel'));
    pila.cerrarHojaAbierta();
    quitarPanel(); // el selector desapila el panel al cerrarlo
    pila.cerrarHojaAbierta();
    quitarHoja();
    const apila = /useEffect\(\(\) => \{\s*if \(!visible \|\| !panel\) return undefined;\s*return registrarHoja\(\(\) => setPanel\(null\)\);\s*\}, \[visible, panel\]\);/.test(P);
    tabla('Atrás con un panel abierto: primero el panel, después la hoja (sin tocar App.js)', [
        { caso: 'orden de cierre con la pila real', esperado: ['panel', 'hoja'], obtenido: log },
        { caso: 'la pila queda vacía', esperado: false, obtenido: pila.hayHojaAbierta() },
        { caso: 'el selector apila el panel abierto y lo desapila (efecto con limpieza, estático)', esperado: true, obtenido: apila },
    ]);

    const FILA = leer('src/components/FilaTipos.js'), ETQ = leer('src/components/EtiquetasFiltro.js');
    const cat = [{ id: '1', section: 'series', name: 'Drama', name_key: 'drama' }, { id: '2', section: 'series', name: 'Ácción', name_key: 'ácción' }, { id: '3', section: 'anime', name: 'Mecha', name_key: 'mecha' }];
    tabla('FilaTipos y EtiquetasFiltro sin las props nuevas = Pendiente sin cambios', [
        { caso: 'FilaTipos: opciones por defecto = los 4 tipos', esperado: true, obtenido: /opciones = TIPOS \}\)/.test(FILA) && /\{opciones\.map\(/.test(FILA) },
        { caso: 'EtiquetasFiltro: secciones por defecto = [section]', esperado: true, obtenido: /secciones = null/.test(ETQ) && /const lista = secciones \|\| \[section\];/.test(ETQ) },
        { caso: 'liveTagsOfSections con una sección = liveTagsOf', esperado: T.liveTagsOf(cat, 'series'), obtenido: T.liveTagsOfSections(cat, ['series']) },
    ]);

    const app = JSON.parse(leer('app.json')).expo;
    // Desde la 7.5c la versión sube: aquí basta que sea al menos la de esta subfase (1.4.6 / 20).
    const versionNum = app.version.split('.').map(Number).reduce((a, n) => a * 1000 + n, 0);
    check('versión al menos 1.4.6 / versionCode 20', versionNum >= 1004006 && app.android.versionCode >= 20, `${app.version} / ${app.android.versionCode}`);
}

console.log(fallas === 0 ? `\nFASE 7.5b2b: ${total} OK.` : `\n${fallas} de ${total} prueba(s) fallaron.`);
process.exit(fallas === 0 ? 0 : 1);
