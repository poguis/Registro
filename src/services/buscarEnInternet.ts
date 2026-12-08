// Fase 7.8a — «Buscar en internet»: el único efecto de red de la búsqueda (P5).
//
// - fetch directo a TVmaze, AniList u Open Library con tiempo límite (createFetchWithTimeout, el
//   mismo envoltorio puro que usa la sync; aquí con 10 s) y sin reintentos (P6).
// - Nunca pasa por el cliente de Supabase ni manda Authorization, token, uid ni email: las cabeceras
//   las arma armarPeticion (Accept, User-Agent sin email y, en AniList, Content-Type).
// - Nunca lanza: devuelve { ok: true, resultados } o { ok: false, error } con un código que la
//   pantalla traduce con TEXTOS_BUSQUEDA. Sin red, con tiempo agotado, 429 o 5xx el formulario
//   manual sigue igual.
import { createFetchWithTimeout } from '../auth/fetchWithTimeout';
import {
    armarPeticion, interpretarRespuesta, TIEMPO_LIMITE_MS,
    type Fuente, type Interpretacion, type TipoAniList,
} from '../entertainment/externalSearch';

type FetchFn = (input: any, init?: any) => Promise<any>;

export type OpcionesBusqueda = { baseFetch?: FetchFn; timeoutMs?: number };

export async function buscarTitulos(
    { fuente, consulta, tipoAniList = null }: { fuente: Fuente; consulta: string; tipoAniList?: TipoAniList | null },
    { baseFetch, timeoutMs = TIEMPO_LIMITE_MS }: OpcionesBusqueda = {}
): Promise<Interpretacion> {
    const peticion = armarPeticion(fuente, consulta, tipoAniList);
    if (!peticion) return { ok: false, error: 'consultaCorta' };
    const fetchConTiempo = createFetchWithTimeout(timeoutMs, baseFetch);
    let respuesta: any;
    try {
        respuesta = await fetchConTiempo(peticion.url, {
            method: peticion.method,
            headers: peticion.headers,
            ...(peticion.body !== null ? { body: peticion.body } : {}),
        });
    } catch (e: any) {
        return { ok: false, error: e && e.name === 'AbortError' ? 'tiempo' : 'sinRed' };
    }
    const status = respuesta && typeof respuesta.status === 'number' ? respuesta.status : 0;
    let cuerpo: any;
    try {
        cuerpo = await respuesta.json();
    } catch {
        cuerpo = undefined;
    }
    return interpretarRespuesta(fuente, status, cuerpo, tipoAniList);
}
