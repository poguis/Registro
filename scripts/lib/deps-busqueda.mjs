// Fase 7.8a (cambio declarado del arnés): dependencias libres nuevas de las funciones de pantalla que
// las suites anteriores extraen (handleSave de Series / Lectura, handleAddItem de Pendiente). Los valores
// por defecto son los de un formulario SIN metadatos de internet (newExterno null), así que esas
// funciones se comportan exactamente como antes de la 7.8a: `user` y `confirm` solo se usan con un
// externo elegido (la hoja «Ya está en Pendiente», P3 / A8) y, si una suite no los pasa, cualquier uso
// inesperado falla de forma visible. Las suites los ponen ANTES de sus propias dependencias, así que
// un `user` o un `confirm` del caso siempre ganan.
// Importar con `await import('./lib/deps-busqueda.mjs')` DESPUÉS de test-hooks (carga un .ts de src/).
const ES = await import('../../src/entertainment/externalSearch.ts');

const inesperado = (que) => () => { throw new Error(`${que} inesperado: el formulario no tiene metadatos de internet (7.8a)`); };

export const DEPS_BUSQUEDA = Object.freeze({
    TEXTOS_BUSQUEDA: ES.TEXTOS_BUSQUEDA,
    externalSigueValido: ES.externalSigueValido,
    newExterno: null,
    user: new Proxy({}, { get: (_, p) => { if (p === 'then') return undefined; throw new Error(`user.${String(p)} inesperado: sin metadatos de internet (7.8a)`); } }),
    confirm: inesperado('confirm'),
});
