// Fase 7.8a — «Buscar en internet»: lógica pura de la búsqueda de metadatos del título.
// Decisiones D1–D12, P1–P12 y A1–A11 en claude/DISENO-ENTRETENIMIENTO.md (Decisiones de la 7.8).
//
// Fuentes, todas sin clave (D3): TVmaze (series), AniList (anime y manga), Open Library (libros).
// Películas y cómics no buscan (D2): fuenteDe devuelve null.
//
// Este módulo NO hace red, no lee el reloj y no importa React, SQLite ni supabase-js: arma la
// petición, interpreta la respuesta y decide qué se guarda. Los efectos (fetch con tiempo límite)
// están en src/services/buscarEnInternet.ts; el guardado, en src/data/repositories/backlog.ts y
// series.ts (validarExterno es la misma regla que los CHECK del servidor).

export type Fuente = 'tvmaze' | 'anilist' | 'openlibrary';
export type EstadoEmision = 'airing' | 'finished';
export type TipoAniList = 'ANIME' | 'MANGA';

export const FUENTES: Fuente[] = ['tvmaze', 'anilist', 'openlibrary'];
export const ESTADOS_EMISION: EstadoEmision[] = ['airing', 'finished'];

export const LIMITE_RESULTADOS = 10;      // P6
export const TIEMPO_LIMITE_MS = 10_000;   // P6
export const MIN_CONSULTA = 2;            // P6: menos de 2 caracteres → no se pide nada
export const MAX_CONSULTA = 100;
export const MAX_TITULO = 300;
export const MAX_EXTERNAL_ID = 64;        // P7 / CHECK backlog_external_id_check
export const MAX_COVER_URL = 500;         // P7 / CHECK backlog_cover_url_check
// P5: sin email ni datos de la cuenta; solo identifica el cliente (TVmaze lo recomienda).
export const USER_AGENT = 'Registro/1.4 (app personal)';

export const ETIQUETA_FUENTE: Record<Fuente, string> = { tvmaze: 'TVmaze', anilist: 'AniList', openlibrary: 'Open Library' };
// D10 y P8: la línea de atribución abre la página de la fuente (CC BY-SA de TVmaze pide enlazarla).
export const TEXTO_ATRIBUCION: Record<Fuente, string> = {
    tvmaze: 'Datos de TVmaze (CC BY-SA 4.0)',
    anilist: 'Datos de AniList',
    openlibrary: 'Datos de Open Library',
};
export const URL_FUENTE: Record<Fuente, string> = {
    tvmaze: 'https://www.tvmaze.com',
    anilist: 'https://anilist.co',
    openlibrary: 'https://openlibrary.org',
};

export type ErrorBusqueda = 'consultaCorta' | 'sinRed' | 'tiempo' | 'limite' | 'servidor' | 'formato';

export const TEXTOS_BUSQUEDA = {
    boton: 'Buscar en internet',
    buscar: 'Buscar',
    buscando: 'Buscando…',
    cerrar: 'Cerrar búsqueda',
    quitar: 'Quitar',
    placeholder: 'Título a buscar',
    sinResultados: 'Sin resultados.',
    sinAnio: 'Sin año',
    errores: {
        consultaCorta: 'Escribe al menos 2 letras.',
        sinRed: 'Sin conexión: puedes guardar el título a mano.',
        tiempo: 'La búsqueda tardó demasiado. Intenta de nuevo.',
        limite: 'Demasiadas búsquedas seguidas. Espera un minuto.',
        servidor: 'El servicio no respondió bien. Intenta más tarde.',
        formato: 'El servicio no respondió bien. Intenta más tarde.',
    } as Record<ErrorBusqueda, string>,
    // A1: al editar, cambiar el subtipo a uno de otra fuente (o sin búsqueda) quita los metadatos.
    seQuitan: 'Se quitarán los datos de internet de este título',
    // P3 / A8
    duplicadoTitulo: 'Ya está en Pendiente',
    duplicadoMensaje: (titulo: string) => `«${titulo}» ya está en Pendiente con los mismos datos de internet.`,
    guardarIgual: 'Guardar igual',
    cancelar: 'Cancelar',
    elegido: (fuente: Fuente, titulo: string) => `De ${ETIQUETA_FUENTE[fuente]} · ${titulo}`,
};

// ─── Qué fuente corresponde ─────────────────────────────────────────────────────────────────────

// D3 / P4: series → TVmaze; anime → AniList; lectura con subtipo manga → AniList (MANGA); lectura con
// subtipo libro → Open Library. Películas, cómics y lectura sin subtipo: null (sin búsqueda).
export function fuenteDe(type: string | null | undefined, subtype?: string | null): Fuente | null {
    if (type === 'series') return 'tvmaze';
    if (type === 'anime') return 'anilist';
    if (type === 'reading') {
        if (subtype === 'manga') return 'anilist';
        if (subtype === 'book') return 'openlibrary';
    }
    return null;
}

export function tipoAniListDe(type: string | null | undefined, subtype?: string | null): TipoAniList | null {
    if (type === 'anime') return 'ANIME';
    if (type === 'reading' && subtype === 'manga') return 'MANGA';
    return null;
}

// ─── Petición ───────────────────────────────────────────────────────────────────────────────────

export function normalizarConsulta(texto: unknown): string {
    if (typeof texto !== 'string') return '';
    return texto.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, MAX_CONSULTA);
}

// A3: la consulta pide isAdult para descartar esos resultados; P10: format para descartar NOVEL en manga.
export const ANILIST_QUERY =
    'query ($search: String, $type: MediaType, $perPage: Int) { Page(page: 1, perPage: $perPage) { media(search: $search, type: $type) { id isAdult format status title { english romaji } startDate { year } endDate { year } coverImage { large } } } }';

export type Peticion = { url: string; method: 'GET' | 'POST'; headers: Record<string, string>; body: string | null };

// null si la consulta es demasiado corta (no se pide nada) o la fuente no es válida.
export function armarPeticion(fuente: Fuente, consulta: unknown, tipoAniList: TipoAniList | null = null): Peticion | null {
    const q = normalizarConsulta(consulta);
    if (q.length < MIN_CONSULTA) return null;
    const base = { Accept: 'application/json', 'User-Agent': USER_AGENT };
    if (fuente === 'tvmaze') {
        return { url: `https://api.tvmaze.com/search/shows?q=${encodeURIComponent(q)}`, method: 'GET', headers: base, body: null };
    }
    if (fuente === 'anilist') {
        if (tipoAniList !== 'ANIME' && tipoAniList !== 'MANGA') return null;
        return {
            url: 'https://graphql.anilist.co',
            method: 'POST',
            headers: { ...base, 'Content-Type': 'application/json' },
            body: JSON.stringify({ query: ANILIST_QUERY, variables: { search: q, type: tipoAniList, perPage: LIMITE_RESULTADOS } }),
        };
    }
    if (fuente === 'openlibrary') {
        return {
            url: `https://openlibrary.org/search.json?q=${encodeURIComponent(q)}&fields=key,title,first_publish_year,cover_i&limit=${LIMITE_RESULTADOS}`,
            method: 'GET', headers: base, body: null,
        };
    }
    return null;
}

// ─── Respuesta ──────────────────────────────────────────────────────────────────────────────────

export type Resultado = {
    fuente: Fuente;
    externalId: string;
    titulo: string;
    inicio: number | null;
    fin: number | null;
    estado: EstadoEmision | null;
    portada: string | null;
};

export type Interpretacion = { ok: true; resultados: Resultado[] } | { ok: false; error: ErrorBusqueda };

// P1: TVmaze «Running» y AniList RELEASING / HIATUS → airing; TVmaze «Ended» y AniList FINISHED /
// CANCELLED → finished; lo demás (To Be Determined, In Development, NOT_YET_RELEASED, valores
// desconocidos) y siempre Open Library → null.
export function estadoDeEmision(fuente: Fuente, valor: unknown): EstadoEmision | null {
    if (fuente === 'tvmaze') {
        if (valor === 'Running') return 'airing';
        if (valor === 'Ended') return 'finished';
        return null;
    }
    if (fuente === 'anilist') {
        if (valor === 'RELEASING' || valor === 'HIATUS') return 'airing';
        if (valor === 'FINISHED' || valor === 'CANCELLED') return 'finished';
        return null;
    }
    return null;
}

const limpiarTexto = (v: unknown): string | null => {
    if (typeof v !== 'string') return null;
    const t = v.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
    return t ? t.slice(0, MAX_TITULO) : null;
};

// Título: TVmaze name; AniList title.english y, si no hay, title.romaji; Open Library title.
export function elegirTitulo(fuente: Fuente, crudo: any): string | null {
    if (!crudo || typeof crudo !== 'object') return null;
    if (fuente === 'tvmaze') return limpiarTexto(crudo.name);
    if (fuente === 'anilist') {
        const t = crudo.title && typeof crudo.title === 'object' ? crudo.title : {};
        return limpiarTexto(t.english) ?? limpiarTexto(t.romaji);
    }
    return limpiarTexto(crudo.title);
}

// Solo https, sin espacios ni caracteres que rompan una URL, hasta 500 caracteres; si no, null.
export function urlHttpsSegura(v: unknown): string | null {
    if (typeof v !== 'string') return null;
    if (v.length > MAX_COVER_URL) return null;
    if (!/^https:\/\/[A-Za-z0-9.-]+(?::\d+)?(?:[/?#][^\s"'<>\\`]*)?$/.test(v)) return null;
    return v;
}

const anioValido = (n: unknown): number | null =>
    (typeof n === 'number' && Number.isInteger(n) && n >= 1000 && n <= 2999 ? n : null);

// «AAAA-MM-DD» (TVmaze premiered / ended) o un número.
export function anioDe(v: unknown): number | null {
    if (typeof v === 'number') return anioValido(v);
    if (typeof v === 'string') {
        const m = /^(\d{4})(?:-\d{2}-\d{2})?$/.exec(v.trim());
        return m ? anioValido(Number(m[1])) : null;
    }
    return null;
}

const idNumerico = (v: unknown): string | null =>
    (typeof v === 'number' && Number.isInteger(v) && v > 0 ? String(v) : null);

// P11: Open Library: la clave de la obra sin el prefijo (/works/OL27448W → OL27448W).
export function idDeObraOpenLibrary(v: unknown): string | null {
    if (typeof v !== 'string') return null;
    const m = /^\/works\/(OL\d+W)$/.exec(v);
    return m ? m[1] : null;
}

// P9: portada por CoverID, tamaño M.
export function portadaOpenLibrary(coverI: unknown): string | null {
    return typeof coverI === 'number' && Number.isInteger(coverI) && coverI > 0
        ? `https://covers.openlibrary.org/b/id/${coverI}-M.jpg`
        : null;
}

// Un elemento crudo → Resultado, o null si no sirve (sin id, sin título, adulto, novela en manga).
export function normalizarResultado(fuente: Fuente, crudo: any, tipoAniList: TipoAniList | null = null): Resultado | null {
    if (!crudo || typeof crudo !== 'object') return null;
    if (fuente === 'tvmaze') {
        const show = crudo.show;
        if (!show || typeof show !== 'object') return null;
        const externalId = idNumerico(show.id);
        const titulo = elegirTitulo('tvmaze', show);
        if (!externalId || !titulo) return null;
        const image = show.image && typeof show.image === 'object' ? show.image : null;
        return {
            fuente, externalId, titulo,
            inicio: anioDe(show.premiered), fin: anioDe(show.ended),
            estado: estadoDeEmision('tvmaze', show.status),
            portada: urlHttpsSegura(image ? image.medium : null),
        };
    }
    if (fuente === 'anilist') {
        if (crudo.isAdult === true) return null;                                 // A3
        if (tipoAniList === 'MANGA' && crudo.format === 'NOVEL') return null;    // P10
        const externalId = idNumerico(crudo.id);
        const titulo = elegirTitulo('anilist', crudo);
        if (!externalId || !titulo) return null;
        const sd = crudo.startDate && typeof crudo.startDate === 'object' ? crudo.startDate : {};
        const ed = crudo.endDate && typeof crudo.endDate === 'object' ? crudo.endDate : {};
        const cover = crudo.coverImage && typeof crudo.coverImage === 'object' ? crudo.coverImage : {};
        return {
            fuente, externalId, titulo,
            inicio: anioValido(sd.year), fin: anioValido(ed.year),
            estado: estadoDeEmision('anilist', crudo.status),
            portada: urlHttpsSegura(cover.large),
        };
    }
    if (fuente === 'openlibrary') {
        const externalId = idDeObraOpenLibrary(crudo.key);
        const titulo = elegirTitulo('openlibrary', crudo);
        if (!externalId || !titulo) return null;
        return {
            fuente, externalId, titulo,
            inicio: anioValido(crudo.first_publish_year), fin: null, estado: null,
            portada: portadaOpenLibrary(crudo.cover_i),
        };
    }
    return null;
}

const listaCruda = (fuente: Fuente, cuerpo: any): any[] | null => {
    if (fuente === 'tvmaze') return Array.isArray(cuerpo) ? cuerpo : null;
    if (fuente === 'anilist') {
        const media = cuerpo && cuerpo.data && cuerpo.data.Page ? cuerpo.data.Page.media : undefined;
        return Array.isArray(media) ? media : null;
    }
    if (fuente === 'openlibrary') return cuerpo && Array.isArray(cuerpo.docs) ? cuerpo.docs : null;
    return null;
};

// status HTTP + cuerpo ya leído como JSON (undefined si no era JSON). Nunca lanza.
// 429 → 'limite'; otro status distinto de 200 → 'servidor'; AniList con `errors` (también con 200,
// doc «Errors») → 'limite' si alguno es 429, si no 'servidor'; forma inesperada → 'formato'.
// Hasta 10 resultados, sin repetir id; los que no sirven se descartan.
export function interpretarRespuesta(fuente: Fuente, status: number, cuerpo: any, tipoAniList: TipoAniList | null = null): Interpretacion {
    try {
        if (status === 429) return { ok: false, error: 'limite' };
        if (fuente === 'anilist' && cuerpo && Array.isArray(cuerpo.errors) && cuerpo.errors.length > 0) {
            return { ok: false, error: cuerpo.errors.some((e: any) => e && e.status === 429) ? 'limite' : 'servidor' };
        }
        if (status !== 200) return { ok: false, error: 'servidor' };
        const lista = listaCruda(fuente, cuerpo);
        if (!lista) return { ok: false, error: 'formato' };
        const vistos = new Set<string>();
        const resultados: Resultado[] = [];
        for (const crudo of lista) {
            const r = normalizarResultado(fuente, crudo, tipoAniList);
            if (!r || vistos.has(r.externalId)) continue;
            vistos.add(r.externalId);
            resultados.push(r);
            if (resultados.length >= LIMITE_RESULTADOS) break;
        }
        return { ok: true, resultados };
    } catch {
        return { ok: false, error: 'formato' };
    }
}

// ─── Del resultado al formulario y a la fila ────────────────────────────────────────────────────

export type Externo = {
    external_source: Fuente;
    external_id: string;
    cover_url: string | null;
    release_status: EstadoEmision | null;
};

export function externoDeResultado(r: Resultado): Externo {
    return { external_source: r.fuente, external_id: r.externalId, cover_url: r.portada, release_status: r.estado };
}

const vacio = (v: unknown) => v === null || v === undefined || String(v).trim() === '';

// P2 / P12 / A9: qué propone el resultado para el formulario. Al crear llena el título; al editar lo
// conserva. Los años solo se llenan si el campo está vacío: inicio ← año de estreno o publicación;
// fin ← año de fin solo si el título está 'finished'. Valores como texto (los formularios guardan
// texto); `year` (películas) nunca se toca.
export function aplicarResultado(
    actual: { titulo: string; inicio: string | number | null; fin: string | number | null },
    r: Resultado,
    modo: 'crear' | 'editar'
): { titulo: string; inicio: string; fin: string } {
    const s = (v: unknown) => (v === null || v === undefined ? '' : String(v));
    return {
        titulo: modo === 'crear' ? r.titulo : s(actual.titulo),
        inicio: vacio(actual.inicio) && r.inicio !== null ? String(r.inicio) : s(actual.inicio),
        fin: vacio(actual.fin) && r.estado === 'finished' && r.fin !== null ? String(r.fin) : s(actual.fin),
    };
}

// P4: si el tipo o el subtipo cambian después de elegir, la selección deja de valer (se descarta).
export function externalSigueValido(type: string | null | undefined, subtype: string | null | undefined, externo: Externo | null | undefined): boolean {
    return !!externo && fuenteDe(type, subtype) === externo.external_source;
}

// A1: al editar, ¿el guardado quitará los metadatos? (el título los tiene y su nueva fuente es otra).
export function seQuitanDatosExternos(guardado: { external_source?: string | null } | null | undefined, type: string, subtype: string | null | undefined): boolean {
    return !!guardado && !!guardado.external_source && fuenteDe(type, subtype) !== guardado.external_source;
}

// D6: «Buscar en internet» al editar solo si el título no tiene external_source.
export function puedeBuscarAlEditar(guardado: { external_source?: string | null } | null | undefined): boolean {
    return !guardado || !guardado.external_source;
}

// Regla del repositorio = los CHECK del servidor (P7, A2). null = válido; si no, el código del error.
// El par y la consistencia se cumplen porque external_source es obligatoria aquí: «sin metadatos» se
// representa con null, nunca con un objeto a medias.
export function validarExterno(e: any): string | null {
    if (!e || typeof e !== 'object') return 'forma';
    if (!FUENTES.includes(e.external_source)) return 'fuente';
    if (typeof e.external_id !== 'string' || e.external_id.length < 1 || e.external_id.length > MAX_EXTERNAL_ID || e.external_id.trim() !== e.external_id) return 'id';
    if (e.cover_url !== null && e.cover_url !== undefined && urlHttpsSegura(e.cover_url) !== e.cover_url) return 'portada';
    if (e.release_status !== null && e.release_status !== undefined && !ESTADOS_EMISION.includes(e.release_status)) return 'estado';
    return null;
}

// Para los repositorios: valida el externo (validarExterno) y que su fuente sea la del tipo / subtipo
// del título. null/undefined → null (sin metadatos). Lanza (sin escribir nada) si no vale.
export function checkExterno(type: string, subtype: string | null | undefined, externo: Externo | null | undefined): Externo | null {
    if (externo === null || externo === undefined) return null;
    const err = validarExterno(externo);
    if (err) throw new Error(`Datos de internet no válidos (${err})`);
    if (fuenteDe(type, subtype) !== externo.external_source) throw new Error('Los datos de internet no corresponden al tipo del título');
    return externo;
}

// Las 4 columnas de un externo válido (o las 4 en NULL).
export function columnasExternas(e: Externo | null): Record<'external_source' | 'external_id' | 'cover_url' | 'release_status', string | null> {
    return e
        ? { external_source: e.external_source, external_id: e.external_id, cover_url: e.cover_url ?? null, release_status: e.release_status ?? null }
        : { external_source: null, external_id: null, cover_url: null, release_status: null };
}

// ─── Respuestas tardías (A4) ────────────────────────────────────────────────────────────────────

// Turnos de búsqueda: cada búsqueda toma un turno; cerrar el panel, cerrar el formulario o desmontar
// invalida todos. Una respuesta solo se aplica si su turno sigue vigente.
export function crearTurnos() {
    let actual = 0;
    return {
        nuevo(): number { actual += 1; return actual; },
        vigente(turno: number): boolean { return turno === actual; },
        invalidar(): void { actual += 1; },
    };
}

// Orquestación de una búsqueda (P6 + A4), sin React: la usa BuscarEnInternet.js con buscarTitulos
// inyectado (las pruebas inyectan un stub). Dos «Buscar» en el mismo frame → una sola petición
// ('ocupado'); una respuesta cuyo turno ya no es el vigente (panel o formulario cerrados, búsqueda
// más nueva) no se aplica ('ignorada'). invalidar() libera también la guarda, así una búsqueda nueva
// puede salir aunque la vieja siga en vuelo (su respuesta se ignorará).
export type ResultadoControl = 'aplicada' | 'ignorada' | 'ocupado';
export function crearControlBusqueda<A>(buscar: (args: A) => Promise<Interpretacion>) {
    const turnos = crearTurnos();
    let enCurso = false;
    return {
        ocupado(): boolean { return enCurso; },
        async buscar(args: A, aplicar: (r: Interpretacion) => void): Promise<ResultadoControl> {
            if (enCurso) return 'ocupado';
            enCurso = true;
            const turno = turnos.nuevo();
            let r: Interpretacion;
            try {
                r = await buscar(args);
            } catch {
                r = { ok: false, error: 'servidor' };
            } finally {
                if (turnos.vigente(turno)) enCurso = false;
            }
            if (!turnos.vigente(turno)) return 'ignorada';
            aplicar(r);
            return 'aplicada';
        },
        invalidar(): void { turnos.invalidar(); enCurso = false; },
    };
}
