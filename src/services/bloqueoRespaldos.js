// Bloqueo de respaldos (Fase 7.5c, G5). Módulo puro, sin React ni SQLite: una cola en serie para
// las operaciones sobre respaldos/ y el respaldo manual. Nunca corren dos limpiezas a la vez ni una
// limpieza junto con la generación de un respaldo (copia .db + JSON).
//
// Orden de los bloqueos (ajuste 3 de la 7.5c): SIEMPRE primero `exclusivo` y después la cola de
// escrituras (`enqueue`, src/data/db/connection.ts), nunca al revés.
//   - Ninguna función que corra dentro de `enqueue` puede pedir `exclusivo` (la limpieza y el
//     respaldo nunca se llaman desde una mutación ni desde la sync).
//   - Dentro de la sección retenida de createBackup (backup.js) nada vuelve a pedir `enqueue`.
// Así no hay espera circular: `exclusivo` solo espera a otras operaciones de respaldos, y la cola
// solo espera a escrituras que no piden `exclusivo`.

let cola = Promise.resolve();
let pendientes = 0;

// Corre `tarea` cuando terminen las anteriores. Devuelve su resultado (o su error).
export function exclusivo(tarea) {
    pendientes += 1;
    const run = cola.then(() => tarea());
    const fin = run.finally(() => { pendientes -= 1; });
    cola = fin.catch(() => undefined);
    return fin;
}

// ¿Hay un respaldo o una limpieza en curso o esperando?
export const ocupado = () => pendientes > 0;
