// Banderas SOLO para pruebas de desarrollo. En un build release (__DEV__ = false)
// nunca tienen efecto, aunque queden en true por error.
// Para probar: cambiar a true, recargar la app en el emulador y volver a false al terminar.
export const DEV_FLAGS = {
    // Lanza un error a mitad de cada operación transaccional de db.js (criterio 7).
    DEV_FAIL_TX: false,
    // Lanza un error dentro de la migración, antes de fijar user_version (criterio del respaldo).
    DEV_FAIL_MIGRATION: false,
    // Lanza un error dentro de la vinculación con Google, antes de confirmar (Fase 3).
    DEV_FAIL_LINK: false,
    // Fase 7.7b1: paso de la migración 11 que falla a propósito ('a' … 'f'); null = ninguno.
    DEV_FAIL_MIGRATION11_STEP: null,
};

export const maybeFail = (flag, step) => {
    if (typeof __DEV__ !== 'undefined' && __DEV__ && DEV_FLAGS[flag]) {
        throw new Error(`[DEV] Fallo simulado (${flag}) en: ${step}`);
    }
};

// Igual que maybeFail, pero solo falla si la bandera vale exactamente `paso` (Fase 7.7b1).
export const maybeFailStep = (flag, paso, step) => {
    if (typeof __DEV__ !== 'undefined' && __DEV__ && DEV_FLAGS[flag] === paso) {
        throw new Error(`[DEV] Fallo simulado (${flag} = ${paso}) en: ${step}`);
    }
};
