// Puesta al día de la limpieza de respaldos/ (Fase 7.5c, G1.3). Módulo puro, sin React ni SQLite:
// App.js lo crea cuando la BD quedó lista y lo llama al abrir y al volver a primer plano.
//
// Criterio (P2): la marca `backup_cleanup_pending` de sync_meta (se pone al empezar una limpieza y
// se quita al terminar). Si quedó puesta (la app pasó a segundo plano o se cerró a mitad), se corre
// la limpieza UNA vez, en segundo plano de JS. Nunca se superpone a un respaldo ni a otra limpieza:
// si el bloqueo de respaldos está ocupado no corre (la limpieza que esté en curso o la del respaldo
// ya pone al día la carpeta), y si esta puesta al día ya está corriendo, un disparo nuevo se une a
// ella. La limpieza es idempotente.
//
// - hayPendiente(): Promise<boolean>  (db.isBackupCleanupPending)
// - limpiar(): Promise<unknown>       (db.cleanupBackups sin respaldo protegido)
// - ocupado(): boolean                (bloqueoRespaldos.ocupado)
export function crearPuestaAlDia({ hayPendiente, limpiar, ocupado }) {
    let enCurso = null;
    const intentar = () => {
        if (enCurso) return enCurso;
        if (ocupado()) return Promise.resolve(false);
        enCurso = (async () => {
            try {
                if (!(await hayPendiente())) return false;
                if (ocupado()) return false;
                await limpiar();
                return true;
            } catch (error) {
                console.error('Error en la puesta al día de respaldos:', error);
                return false;
            } finally {
                enCurso = null;
            }
        })();
        return enCurso;
    };
    return {
        alAbrir: intentar,
        alCambiarEstado: (estado) => (estado === 'active' ? intentar() : Promise.resolve(false)),
    };
}
