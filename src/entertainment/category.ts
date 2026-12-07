// Validación pura del formulario de categoría (Fase 7.4a, O1). Sin React ni db: la pantalla
// traduce el código de error a su texto.

// Fase 7.7b1 (D2, D11, P4, P6): las reglas del formulario de categorías de Películas viven en
// ./peliculas.ts; se reexportan aquí para la pantalla de categorías (y los arneses que inyectan este
// módulo), como seriesDetail.ts reexporta resume.ts.
export { validateMovieRhythm, textoDeRitmoPeliculas, movieRhythmBadge, categoryTypeOptions, isDuplicateMoviesCategory, TEXTOS_PELICULAS, MAX_DIGITOS_PELICULAS } from './peliculas';
// Fase 7.7b2: el modo semanal de Películas (mismo estado `frequency`, con «S» delante) y su estado.
export { ritmoPeliculasDeTexto, estadoSemanal, inicioDeSemana, inicioDelDiaMs } from './peliculas';

export type CategoryFormError = 'nombre' | 'limite';

// El límite de series/obras activas es obligatorio, en video y en lectura: un entero ≥ 1.
export function validateCategoryForm(form: { name: string; seriesCount: any }): { error: CategoryFormError } | { seriesCount: number } {
    if (!String(form.name ?? '').trim()) return { error: 'nombre' };
    const text = String(form.seriesCount ?? '').trim();
    if (!/^\d+$/.test(text)) return { error: 'limite' };
    const seriesCount = parseInt(text, 10);
    if (seriesCount < 1) return { error: 'limite' };
    return { seriesCount };
}

// Fase 7.7a1 (D4, O13): el ritmo de lectura en dos modos, sin números negativos en pantalla.
// Se guarda como siempre, en `frequency` con signo: +N = «N por día»; −N = «1 cada N días».
// El formulario lo lleva en el MISMO estado de texto de siempre (`frequency`), así no hay estado nuevo
// en las funciones que extraen los arneses: el modo «1 cada N días» es un «-» delante de N («-3», o
// «-» con N vacío) y «N por día» es N solo («3», o «» vacío). El campo N muestra solo dígitos.
export type RitmoModo = 'porDia' | 'cadaN';
export const MAX_DIGITOS_RITMO = 3;

// Texto del estado → { modo, n } (n tal cual, sin el signo; nunca muestra el «-»).
export function ritmoDeTexto(texto: any): { modo: RitmoModo; n: string } {
    const t = String(texto ?? '').trim();
    return t.startsWith('-') ? { modo: 'cadaN', n: t.slice(1) } : { modo: 'porDia', n: t };
}

// { modo, entrada } → texto del estado. La entrada del campo se limpia: solo dígitos, máximo 3.
// Cambiar de modo conserva N.
export function textoDeRitmo(modo: RitmoModo, entrada: any): string {
    const n = String(entrada ?? '').replace(/\D/g, '').slice(0, MAX_DIGITOS_RITMO);
    return modo === 'cadaN' ? `-${n}` : n;
}

// Frecuencia guardada → texto del estado (0 o NULL → vacío, como el formulario de siempre).
export const textoDeFrecuencia = (frequency: any): string => (frequency ? String(frequency) : '');

export type RitmoError = 'ritmo' | 'dias';

// Validación del ritmo de una categoría de lectura (P9: después del nombre y del límite).
//   - N obligatorio: entero de 1 a 3 dígitos y ≥ 1 ('ritmo');
//   - al menos un día activo ('dias');
//   - «1 cada 1 día» se guarda como +1 (R11: es el mismo ritmo que «1 por día» y no abre un período falso).
export function validateReadingRhythm(form: { frequency: any; selectedDays: any }): { error: RitmoError } | { frequency: number } {
    const { modo, n } = ritmoDeTexto(form.frequency);
    if (!new RegExp(`^\\d{1,${MAX_DIGITOS_RITMO}}$`).test(n) || parseInt(n, 10) < 1) return { error: 'ritmo' };
    const dias = form.selectedDays;
    const hayDia = Array.isArray(dias) ? dias.length > 0 : !!dias && Object.values(dias).some((v) => Number(v) > 0);
    if (!hayDia) return { error: 'dias' };
    const N = parseInt(n, 10);
    return { frequency: modo === 'porDia' || N === 1 ? N : -N };
}

// Fase 7.7a2 (D7): K = «capítulos seguidos de cada obra», entero de 1 a 99, en el mismo estado de texto
// del formulario. El campo muestra solo dígitos (máximo 2); vacío o 0 → error 'bloque'.
export const MAX_DIGITOS_BLOQUE = 2;
export const textoDeBloque = (entrada: any): string => String(entrada ?? '').replace(/\D/g, '').slice(0, MAX_DIGITOS_BLOQUE);
// K guardada → texto del formulario (NULL o inválida → «1», como se comporta).
export const textoDeBloqueGuardado = (blockSize: any): string => {
    const n = Number(blockSize);
    return Number.isInteger(n) && n >= 1 && n <= 99 ? String(n) : '1';
};
export function validateBlockSize(texto: any): { error: 'bloque' } | { blockSize: number } {
    const t = String(texto ?? '').trim();
    if (!new RegExp(`^\\d{1,${MAX_DIGITOS_BLOQUE}}$`).test(t)) return { error: 'bloque' };
    const n = parseInt(t, 10);
    return n >= 1 && n <= 99 ? { blockSize: n } : { error: 'bloque' };
}
// Badge N3 de la tarjeta de la categoría de lectura: la K guardada (la del formulario), siempre.
export const blockBadge = (blockSize: any): string => `Bloque: ${textoDeBloqueGuardado(blockSize)} cap.`;

// Badge de la categoría de lectura (7.7a1): «3 cap./día», «1 cap. cada 3 d»; sin ritmo (0 o NULL, de
// categorías viejas) → «Sin ritmo» (P8).
export function rhythmBadge(frequency: any): string {
    const f = Number(frequency) || 0;
    if (f > 0) return `${f} cap./día`;
    if (f < 0) return `1 cap. cada ${Math.abs(f)} d`;
    return 'Sin ritmo';
}

// Fase 7.4b (decisión 5): la fecha de inicio solo se edita mientras la categoría no tiene filas
// vivas de historial (totalWatched = filas vivas de watch_history + reading_history de sus series
// vivas; el historial de una serie borrada se borra en cascada).
export const canEditStartDate = (category: { totalWatched?: number } | null | undefined): boolean =>
    !category || (category.totalWatched || 0) === 0;

// Fase 7.4b (R12): reanudar una pausa. La pantalla reanuda con fecha de ayer; si la pausa empezó
// después (es decir, hoy: pausar y reanudar el mismo día), no tuvo efecto y se borra lógicamente
// en vez de dejar un fin anterior al inicio.
export function decideResume(pause: { pause_start: string }, resumeDate: string): 'delete' | 'close' {
    return pause.pause_start > resumeDate ? 'delete' : 'close';
}
