import * as SQLite from 'expo-sqlite';
import { File, Directory } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import appConfig from '../../app.json';
import { DB_NAME } from './dbConfig';
import { enqueue } from '../data/db/connection';
import { exclusivo } from './bloqueoRespaldos';
import { safeBackupPath, RE_BACKUP } from './backupRetention';

// Respaldo de la base de datos. Es SOLO LECTURA sobre la BD:
// abre su propia conexión (no pasa por db.init() ni por las migraciones),
// así que funciona aunque la migración haya fallado.
// Genera dos archivos con la misma marca de tiempo:
//   - copia física (.db) con VACUUM INTO: conserva todo, incluidas las contraseñas;
//   - JSON con todas las tablas y metadatos: toda columna `password` (users o legacy_users en
//     BD anteriores a la migración 5, o cualquier otra tabla) va reemplazada por un marcador.
//     Desde la migración 5 (Fase 6.7) ya no queda ninguna tabla con columna password.
// La retención de respaldos/ (Fase 6.7) está en backupRetention.ts + backupCleanup.js.
//
// Fase 7.5c (respaldos robustos):
//   - G4: las conexiones del respaldo esperan hasta 5 s un bloqueo (`busy_timeout`), y el respaldo
//     manual (createBackup) RETIENE la cola de escrituras de la app (`enqueue`) mientras genera la
//     copia y el JSON: ninguna escritura local (de la app o de la sync) se confirma en ese tiempo,
//     unos 0,5 s. Tope de seguridad: a los 30 s la cola se suelta aunque el respaldo siga (la
//     conexión principal también tiene `busy_timeout`, db.js). Solo createBackup retiene la cola:
//     createPhysicalCopy también la usan las migraciones y linkAccount, que corre dentro de `enqueue`.
//   - Orden de los bloqueos: primero bloqueoRespaldos.exclusivo, después `enqueue`; dentro de la
//     sección retenida nada vuelve a pedir `enqueue` (ni db.*, ni mutate).
//   - G2: si falla el JSON (o la copia), se borran SOLO los archivos de ese intento, con la guarda de
//     la 6.7 (nombre exacto con el sello usado, ruta exacta en respaldos/, nunca la BD principal), y
//     se relanza el error original.
//   - G1: backupAndShare espera la limpieza (como máximo ~20 s) ANTES de abrir las hojas de compartir.

export const PASSWORD_PLACEHOLDER = '[OCULTO]';
const BACKUP_FORMAT = 'registro-respaldo';
// 2 (Fase 6.5): el meta añade `backupDirFiles` (nombre, tamaño y fecha de los archivos de
// respaldos/). Los respaldos de formato 1 no lo tienen; validar-respaldo.mjs acepta los dos.
const BACKUP_FORMAT_VERSION = 2;

const pad = (n) => String(n).padStart(2, '0');

// Marca de tiempo local legible para el nombre del archivo: YYYYMMDD-HHmmss
const fileStamp = (date = new Date()) =>
    `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`;

const dirname = (path) => path.substring(0, path.lastIndexOf('/'));
const toFileUri = (path) => (path.startsWith('file://') ? path : `file://${path}`);
const quoteSqlString = (value) => `'${value.replace(/'/g, "''")}'`;

// Tope de la cola retenida (P1) y techo de la espera de la limpieza antes de compartir (ajuste 2).
export const QUEUE_HOLD_CAP_MS = 30000;
export const CLEANUP_WAIT_CAP_MS = 20000;

// Conexión propia, separada de la de db.js. 7.5c (G4): espera hasta 5 s un bloqueo en vez de
// fallar de inmediato con "database is locked" (la BD está en modo de diario clásico).
const openBackupConnection = async () => {
    const conn = await SQLite.openDatabaseAsync(DB_NAME, { useNewConnection: true });
    await conn.execAsync('PRAGMA busy_timeout = 5000;');
    return conn;
};

// Espera `ms` como máximo; limpia su temporizador. Devuelve true si la promesa terminó antes.
const terminaAntesDe = (promesa, ms) => {
    let t = null;
    const limite = new Promise((resolve) => { t = setTimeout(() => resolve(false), ms); });
    return Promise.race([promesa.then(() => true, () => true), limite]).finally(() => clearTimeout(t));
};

// 7.5c (G4): corre `tarea` con la cola de escrituras retenida. La tarea empieza cuando termina la
// escritura en curso; la cola se suelta al terminar la tarea o, como mucho, a los `capMs`.
function withWriteQueueHeld(tarea, capMs) {
    return new Promise((resolve, reject) => {
        enqueue(() => new Promise((soltar) => {
            const tope = setTimeout(soltar, capMs);
            Promise.resolve()
                .then(tarea)
                .then(resolve, reject)
                .finally(() => { clearTimeout(tope); soltar(); });
        })).catch(() => {});
    });
}

// 7.5c (G2, P4): borra los archivos de un intento fallido. Solo nombres exactos del patrón del
// respaldo, dentro de respaldos/ y nunca la BD principal. Nunca lanza: un fallo al borrar se anota
// en el error original (`error.cleanupErrors`), que es el que se relanza.
function removeFailedAttempt(error, { dirPath, databasePath, names }) {
    for (const name of names) {
        const path = RE_BACKUP.test(name) ? safeBackupPath(dirPath, databasePath, name) : null;
        if (!path) continue;
        try {
            const file = new File(toFileUri(path));
            if (file.exists) file.delete();
        } catch (e) {
            if (error && typeof error === 'object') (error.cleanupErrors ??= []).push(String(e && e.message));
        }
    }
}

const ensureBackupDir = (databasePath) => {
    const dirPath = `${dirname(databasePath)}/respaldos`;
    const dir = new Directory(toFileUri(dirPath));
    if (!dir.exists) {
        dir.create({ intermediates: true, idempotent: true });
    }
    return dirPath;
};

// Sello único: si ya existe un archivo con el mismo sello (dos respaldos en el mismo
// segundo), se agrega -2, -3… VACUUM INTO nunca sobrescribe, así que sin esto fallaría.
const uniqueStamp = (dirPath, prefix, stamp, ext) => {
    for (let n = 1; ; n++) {
        const candidate = n === 1 ? stamp : `${stamp}-${n}`;
        if (!new File(toFileUri(`${dirPath}/${prefix}${candidate}${ext}`)).exists) return candidate;
    }
};

const withConnection = async (task) => {
    const conn = await openBackupConnection();
    try {
        return await task(conn);
    } finally {
        await conn.closeAsync();
    }
};

// Lista nombre y tamaño de los archivos .db (y -wal/-shm/-journal) del directorio
// SQLite de la app. SOLO lista: no abre, no mueve y no borra nada.
export function listDbFilesNextTo(databasePath) {
    const dir = new Directory(toFileUri(dirname(databasePath)));
    if (!dir.exists) return [];
    return dir.list()
        .filter((item) => item instanceof File && /\.db(-wal|-shm|-journal)?$/i.test(item.name))
        .map((f) => ({ name: f.name, size: f.size }))
        .sort((a, b) => a.name.localeCompare(b.name));
}

// Lista nombre, tamaño y fecha de modificación (ISO, de File.modificationTime en ms) de los
// archivos de respaldos/: copias pre-migración, pre-vinculación y respaldos anteriores.
// SOLO lista: no abre, no lee el contenido, no mueve y no borra nada.
export function listBackupDirFiles(databasePath) {
    const dir = new Directory(toFileUri(`${dirname(databasePath)}/respaldos`));
    if (!dir.exists) return [];
    return dir.list()
        .filter((item) => item instanceof File)
        .map((f) => {
            const ms = f.modificationTime;
            return { name: f.name, size: f.size, modifiedAt: typeof ms === 'number' && ms > 0 ? new Date(ms).toISOString() : null };
        })
        .sort((a, b) => a.name.localeCompare(b.name));
}

// Copia física con VACUUM INTO hacia una ruta absoluta junto a la BD.
// `removeOnFailure` (7.5c, P4; solo el respaldo manual): si el VACUUM falla o la copia queda vacía,
// se borra la copia parcial de ESE intento (con la guarda de la 6.7) y se relanza el error original.
export async function createPhysicalCopy(label = 'respaldo', stamp = fileStamp(), { removeOnFailure = false } = {}) {
    return withConnection(async (conn) => {
        const dirPath = ensureBackupDir(conn.databasePath);
        const usedStamp = uniqueStamp(dirPath, `registro_${label}_`, stamp, '.db');
        const name = `registro_${label}_${usedStamp}.db`;
        const path = `${dirPath}/${name}`;
        try {
            await conn.execAsync(`VACUUM INTO ${quoteSqlString(path)}`);
            const file = new File(toFileUri(path));
            if (!file.exists || file.size === 0) {
                throw new Error('La copia física no se creó o quedó vacía');
            }
            return { path, uri: file.uri, size: file.size, stamp: usedStamp, databasePath: conn.databasePath };
        } catch (error) {
            if (removeOnFailure) removeFailedAttempt(error, { dirPath, databasePath: conn.databasePath, names: [name] });
            throw error;
        }
    });
}

// JSON con todas las tablas y un bloque de metadatos.
export async function createJsonBackup(stamp = fileStamp()) {
    return withConnection(async (conn) => {
        const versionRow = await conn.getFirstAsync('SELECT sqlite_version() AS v');
        const userVersionRow = await conn.getFirstAsync('PRAGMA user_version');
        const tables = await conn.getAllAsync(
            `SELECT name, sql FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name`
        );
        const indexes = await conn.getAllAsync(
            `SELECT name, tbl_name, sql FROM sqlite_master WHERE type = 'index' AND sql IS NOT NULL ORDER BY name`
        );

        const data = {};
        const counts = {};
        for (const { name } of tables) {
            let rows = await conn.getAllAsync(`SELECT * FROM "${name}"`);
            const columns = await conn.getAllAsync(`PRAGMA table_info("${name}")`);
            if (columns.some((c) => c.name === 'password')) {
                rows = rows.map((row) => ({ ...row, password: PASSWORD_PLACEHOLDER }));
            }
            data[name] = rows;
            counts[name] = rows.length;
        }

        const meta = {
            format: BACKUP_FORMAT,
            formatVersion: BACKUP_FORMAT_VERSION,
            createdAt: new Date().toISOString(),
            appVersion: appConfig.expo.version,
            databaseFile: DB_NAME,
            sqliteVersion: versionRow ? versionRow.v : null,
            userVersion: userVersionRow ? userVersionRow.user_version : null,
            passwordsReplacedWith: PASSWORD_PLACEHOLDER,
            counts,
            dbFilesInSqliteDir: listDbFilesNextTo(conn.databasePath),
            backupDirFiles: listBackupDirFiles(conn.databasePath),
            schema: tables,
            indexes,
        };

        const dirPath = ensureBackupDir(conn.databasePath);
        const path = `${dirPath}/registro_respaldo_${stamp}.json`;
        const file = new File(toFileUri(path));
        file.create();
        file.write(JSON.stringify({ meta, data }));
        return { path, uri: file.uri, size: file.size, meta };
    });
}

// Genera ambos archivos con la misma marca de tiempo. 7.5c: dentro del bloqueo de respaldos y con la
// cola de escrituras retenida (G4); si falla el JSON, se borran la copia y el JSON a medias de este
// intento (G2, P4) y se relanza el error original.
export async function createBackup({ queueHoldCapMs = QUEUE_HOLD_CAP_MS } = {}) {
    return exclusivo(() => withWriteQueueHeld(generateBackupFiles, queueHoldCapMs));
}

// Sección retenida (ajuste 3): solo conexiones propias del respaldo y archivos; nada aquí pide la
// cola de escrituras (`enqueue`), `mutate` ni métodos de escritura de `db`.
async function generateBackupFiles() {
    const stamp = fileStamp();
    const physical = await createPhysicalCopy('respaldo', stamp, { removeOnFailure: true });
    const dirPath = dirname(physical.path);
    const jsonName = `registro_respaldo_${physical.stamp}.json`;
    // Un .json con ese sello que ya existiera no es de este intento: nunca se borra.
    const jsonExisted = new File(toFileUri(`${dirPath}/${jsonName}`)).exists;
    try {
        // El JSON lleva el mismo sello que la copia física (incluido el sufijo, si lo hubo).
        const json = await createJsonBackup(physical.stamp);
        return { stamp: physical.stamp, physical, json };
    } catch (error) {
        removeFailedAttempt(error, {
            dirPath,
            databasePath: physical.databasePath,
            names: [`registro_respaldo_${physical.stamp}.db`, ...(jsonExisted ? [] : [jsonName])],
        });
        throw error;
    }
}

// Abre el menú de compartir de Android para sacar cada archivo del teléfono
// (Drive, correo, Archivos...). expo-sharing comparte un archivo por llamada.
export async function shareBackup(backup) {
    if (!(await Sharing.isAvailableAsync())) {
        throw new Error('Este dispositivo no permite compartir archivos');
    }
    await shareWhenFree(backup.physical.uri, {
        mimeType: 'application/octet-stream',
        dialogTitle: 'Guardar copia de la base de datos (.db)',
    });
    await shareWhenFree(backup.json.uri, {
        mimeType: 'application/json',
        dialogTitle: 'Guardar respaldo en JSON',
    });
}

// En Android, al cerrar un menú de compartir la promesa puede resolverse antes de que
// expo-sharing libere su estado interno, y la siguiente llamada falla con
// "Another share request is being processed". Se reintenta unos segundos.
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function shareWhenFree(uri, options, attempts = 20) {
    for (let i = 1; ; i++) {
        try {
            return await Sharing.shareAsync(uri, options);
        } catch (error) {
            const busy = String(error && error.message).includes('Another share request');
            if (!busy || i >= attempts) throw error;
            await sleep(300);
        }
    }
}

// Flujo completo para la UI: genera los dos archivos, limpia respaldos/ y abre el menú de compartir.
// Si falla la GENERACIÓN, lanza el error. Si los archivos se crearon pero falla el
// COMPARTIR, no lanza: devuelve shareError para que la UI ofrezca compartir de nuevo.
// Devuelve un resumen (sin datos personales) para mostrar al usuario.
// 7.5c (G1): `cleanup(stamp)` (HomeScreen: db.cleanupBackups; la pantalla de error no limpia) se
// espera ANTES de compartir, como mucho `cleanupWaitCapMs` (ajuste 2): si se pasa, se comparte igual
// y la limpieza sigue en segundo plano dentro del bloqueo de respaldos (si no termina, su marca
// pendiente queda puesta y la recupera la puesta al día). `onPhase('compartiendo')` avisa a la UI.
// Un fallo de la limpieza nunca rompe el respaldo.
export async function backupAndShare({ cleanup = null, onPhase = null, cleanupWaitCapMs = CLEANUP_WAIT_CAP_MS } = {}) {
    const backup = await createBackup();
    const totalRows = Object.values(backup.json.meta.counts).reduce((acc, n) => acc + n, 0);
    let cleanupInBackground = false;
    if (cleanup) {
        const running = Promise.resolve()
            .then(() => cleanup(backup.stamp))
            .catch((error) => { console.error('Error cleaning backups:', error); });
        cleanupInBackground = !(await terminaAntesDe(running, cleanupWaitCapMs));
    }
    if (onPhase) { try { onPhase('compartiendo'); } catch { /* la UI no rompe el respaldo */ } }
    let shareError = null;
    try {
        await shareBackup(backup);
    } catch (error) {
        console.error('Error sharing backup:', error);
        shareError = error.message;
    }
    return {
        backup,
        shareError,
        cleanupInBackground,
        stamp: backup.stamp,
        tables: Object.keys(backup.json.meta.counts).length,
        totalRows,
        dbFile: backup.physical.path.split('/').pop(),
        jsonFile: backup.json.path.split('/').pop(),
    };
}

// Texto del botón "Respaldar datos" según la fase del respaldo (7.5c, G6/P5), común a HomeScreen y
// DatabaseErrorScreen: mientras se generan los archivos y se limpia respaldos/, el aviso de no salir.
export const BACKUP_TEXT_IDLE = 'Respaldar datos';
export const BACKUP_TEXT_GENERATING = 'Generando respaldo… no salgas de la app';
export const BACKUP_TEXT_SHARING = 'Compartiendo respaldo…';
export const backupButtonText = (phase) =>
    phase === 'generando' ? BACKUP_TEXT_GENERATING : phase === 'compartiendo' ? BACKUP_TEXT_SHARING : BACKUP_TEXT_IDLE;

// Texto y botones del aviso final, comunes a HomeScreen y DatabaseErrorScreen.
export function backupResultAlert(summary, closingAdvice) {
    const files = `${summary.dbFile}
${summary.jsonFile}`;
    if (!summary.shareError) {
        return {
            title: 'Respaldo listo',
            message: `Se generaron 2 archivos (${summary.tables} tablas, ${summary.totalRows} filas):
${files}

${closingAdvice}`,
            canRetryShare: false,
        };
    }
    return {
        title: 'Respaldo creado, falta compartirlo',
        message: `Los 2 archivos se generaron (${summary.tables} tablas, ${summary.totalRows} filas), pero no se pudieron compartir:
${summary.shareError}

${files}`,
        canRetryShare: true,
    };
}
