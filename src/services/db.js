import * as SQLite from 'expo-sqlite';
import { DB_NAME } from './dbConfig';
import { runMigrations, LATEST_VERSION } from './migrations';
import { createPhysicalCopy, listDbFilesNextTo } from './backup';
import { setConnection, mutate, enqueue } from '../data/db/connection';
import { linkLocalAccount } from '../data/db/linkAccount';
import * as users from '../data/repositories/users';
import * as money from '../data/repositories/money';
import * as debts from '../data/repositories/debts';
import * as services from '../data/repositories/services';
import * as cards from '../data/repositories/cards';
import * as entertainment from '../data/repositories/entertainment';
import * as series from '../data/repositories/series';
import * as history from '../data/repositories/history';
import * as backlog from '../data/repositories/backlog';
import * as tags from '../data/repositories/tags';
import * as work from '../data/repositories/work';
import { getAppSyncConfig } from '../sync/config';
import { cleanupBackupDir, hasBackupDir } from './backupCleanup';
import { exclusivo } from './bloqueoRespaldos';

// Limpieza de respaldos/ (Fase 6.7): marca de la primera limpieza y resumen (solo conteos) en sync_meta.
const BACKUP_CLEANUP_FIRST = 'backup_cleanup_first_at';
const BACKUP_CLEANUP_LAST_AT = 'backup_cleanup_last_at';
const BACKUP_CLEANUP_LAST_SUMMARY = 'backup_cleanup_last_summary';
// 7.5c (G1, G5): marca de limpieza pendiente (se pone al empezar y se quita al terminar; si queda
// puesta, la recupera la puesta al día) y fecha de inicio de la última limpieza.
const BACKUP_CLEANUP_PENDING = 'backup_cleanup_pending';
const BACKUP_CLEANUP_STARTED = 'backup_cleanup_started_at';

// Fachada de datos usada por las pantallas. Mantiene los nombres y las formas de
// retorno ({ success, ... }) de siempre y delega en los repositorios de src/data.
// Toda mutación corre con `mutate` (cola serializada + transacción): la fila y su
// entrada en la outbox se escriben juntas. Las lecturas filtran deleted_at IS NULL.

const ok = (extra = {}) => ({ success: true, ...extra });
const failed = (context, error) => {
    console.error(context, error);
    return { success: false, error: error.message };
};

class DatabaseService {
    constructor() {
        this.db = null;
        this.lastInitError = null;
        this.lastMigration = null;
        this._initPromise = null;
    }

    // Abre la BD y aplica las migraciones pendientes. Una sola ejecución a la vez:
    // las llamadas concurrentes esperan la misma promesa. this.db solo queda
    // asignado cuando el esquema está completo; si algo falla, devuelve false
    // y deja el error en this.lastInitError (la BD queda como estaba).
    async init() {
        if (this.db) return true;
        if (!this._initPromise) {
            this._initPromise = this._openAndMigrate();
        }
        return this._initPromise;
    }

    async _open() {
        const conn = await SQLite.openDatabaseAsync(DB_NAME);
        // foreign_keys no tiene efecto dentro de una transacción: se fija al abrir.
        await conn.execAsync('PRAGMA foreign_keys = ON;');
        // 7.5c (ajuste 1): en modo de diario clásico, confirmar necesita el bloqueo exclusivo; si la
        // conexión de un respaldo está leyendo, sin espera la confirmación fallaría con SQLITE_BUSY.
        await conn.execAsync('PRAGMA busy_timeout = 5000;');
        return conn;
    }

    async _openAndMigrate() {
        let conn = null;
        try {
            console.log('Starting SQLite initialization...');
            conn = await this._open();
            console.log('DB File opened:', DB_NAME);

            const databasePath = conn.databasePath;
            const result = await runMigrations(conn, {
                createPhysicalCopy,
                listDbFiles: () => listDbFilesNextTo(databasePath),
            });
            this.lastMigration = result;

            // La migración corre en otra conexión (transacción exclusiva): si se aplicó
            // alguna, se reabre la conexión de la app para que vea el esquema nuevo.
            if (result.applied.length > 0) {
                await conn.closeAsync();
                conn = await this._open();
            }
            const uv = await conn.getFirstAsync('PRAGMA user_version');
            const seriesCols = await conn.getAllAsync('PRAGMA table_info(series)');
            if (!uv || uv.user_version !== LATEST_VERSION || !seriesCols.some((c) => c.name === 'user_id')) {
                throw new Error(`La conexión no ve el esquema esperado (user_version ${uv ? uv.user_version : '?'}, se esperaba ${LATEST_VERSION}).`);
            }

            setConnection(conn);
            this.db = conn;
            this.lastInitError = null;
            console.log('Database initialized successfully');
            // Fase 6.7: primera limpieza de respaldos/, una sola vez, DESPUÉS de las migraciones (así
            // la copia pre-migración que se conserva es la v5). No bloquea la apertura ni puede fallarla.
            this.initialBackupCleanup = this._initialBackupCleanup();
            return true;
        } catch (error) {
            console.error('Database initialization failed:', error);
            this.lastInitError = error;
            this._initPromise = null; // permite reintentar
            setConnection(null);
            if (conn) {
                try {
                    await conn.closeAsync();
                } catch (closeError) {
                    console.error('Error closing database after failed init:', closeError);
                }
            }
            return false;
        }
    }

    // --- LIMPIEZA DE RESPALDOS (Fase 6.7; marcas, bloqueo y unión desde la 7.5c) ---
    // Retención de respaldos/ (backupRetention.ts + backupCleanup.js): solo borra dentro de esa
    // carpeta. Deja en sync_meta la fecha y un resumen sin nombres.
    // 7.5c: corre dentro de bloqueoRespaldos.exclusivo (nunca dos limpiezas a la vez ni junto con un
    // respaldo); las escrituras de sync_meta van por la cola DESPUÉS de tomar el bloqueo (orden de los
    // bloqueos: exclusivo → enqueue). Al empezar pone la marca pendiente y la fecha de inicio; al
    // terminar quita la marca y escribe la fecha y el resumen. Dos limpiezas sin respaldo protegido
    // pedidas a la vez (puesta al día) se unen en una sola ejecución.
    _runBackupCleanup(protectKeys, first) {
        const join = !first && protectKeys.length === 0;
        if (join && this._sharedCleanup) return this._sharedCleanup;
        const run = exclusivo(async () => {
            const databasePath = this.db && this.db.databasePath;
            if (!hasBackupDir(databasePath)) return null; // nada que limpiar (p. ej. pruebas sin carpeta)
            const started = new Date().toISOString();
            await this._writeSyncMeta([[BACKUP_CLEANUP_PENDING, started], [BACKUP_CLEANUP_STARTED, started]]);
            const summary = await cleanupBackupDir({ databasePath, protectKeys });
            const now = new Date().toISOString();
            const values = [[BACKUP_CLEANUP_LAST_AT, now], [BACKUP_CLEANUP_LAST_SUMMARY, JSON.stringify(summary)], [BACKUP_CLEANUP_PENDING, null]];
            if (first) values.push([BACKUP_CLEANUP_FIRST, now]);
            await this._writeSyncMeta(values);
            return summary;
        });
        if (join) {
            this._sharedCleanup = run;
            run.then(() => {}, () => {}).then(() => { if (this._sharedCleanup === run) this._sharedCleanup = null; });
        }
        return run;
    }

    _writeSyncMeta(values) {
        return enqueue(async () => {
            for (const [k, v] of values) {
                await this.db.runAsync('INSERT INTO sync_meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', [k, v]);
            }
        });
    }

    // 7.5c (G1.3): ¿quedó una limpieza sin terminar? (la marca se puso y no se quitó).
    async isBackupCleanupPending() {
        if (!this.db) return false;
        try {
            const row = await this.db.getFirstAsync('SELECT value FROM sync_meta WHERE key = ?', [BACKUP_CLEANUP_PENDING]);
            return !!(row && row.value);
        } catch (error) {
            console.error('Error reading backup cleanup mark:', error);
            return false;
        }
    }

    async _initialBackupCleanup() {
        try {
            const mark = await this.db.getFirstAsync('SELECT value FROM sync_meta WHERE key = ?', [BACKUP_CLEANUP_FIRST]);
            if (mark && mark.value) return null;
            return await this._runBackupCleanup([], true);
        } catch (error) {
            console.error('Error en la limpieza inicial de respaldos:', error);
            return null;
        }
    }

    // Tras "Respaldar datos": `protectStamp` es el sello del respaldo recién creado (nunca se borra).
    async cleanupBackups(protectStamp = null) {
        if (!this.db) await this.init();
        try {
            return ok({ summary: await this._runBackupCleanup(protectStamp ? [protectStamp] : [], false) });
        } catch (error) {
            return failed('Error cleaning backups:', error);
        }
    }

    // --- USER & AUTH ---

    // Cuentas locales (sin contraseña desde la Fase 3): { id, username, email, linked_at }.
    async getLocalUsers() {
        if (!this.db) await this.init();
        try {
            return ok({ users: await users.getLocalUsers() });
        } catch (error) {
            return failed('Error reading local users:', error);
        }
    }

    // Instalación nueva: crea la cuenta ya vinculada a Google (id = auth.uid()). Con la sync
    // encendida, las categorías por defecto se siembran tras el primer pull (Fase 6.6).
    async createLinkedUser(uid, email) {
        if (!this.db) await this.init();
        try {
            const deferDefaultCategories = getAppSyncConfig().enabled;
            return ok({ user: await mutate(() => users.createLinkedUser(uid, email, { deferDefaultCategories })) });
        } catch (error) {
            return failed('Error creating linked user:', error);
        }
    }

    // Vincula los datos locales a la cuenta de Google (operación única, transacción
    // exclusiva con copia física previa; ver src/data/db/linkAccount.ts). Pasa por la
    // cola para no cruzarse con otra escritura. No es una mutación de dominio: no
    // escribe en la outbox.
    async linkAccount(uid, email) {
        if (!this.db) await this.init();
        try {
            const result = await enqueue(() => linkLocalAccount(this.db, { uid, email }, { createPhysicalCopy }));
            return ok({ result });
        } catch (error) {
            return failed('Error linking account:', error);
        }
    }

    // Resuelve la sesión guardada: id UUID vigente, o id entero anterior a la migración 2.
    async resolveSessionUser(storedId) {
        if (!this.db) await this.init();
        try {
            const numeric = typeof storedId === 'number' || /^\d+$/.test(String(storedId));
            const user = numeric ? await users.mapLegacyUserId(Number(storedId)) : await users.getUserById(String(storedId));
            return ok({ user });
        } catch (error) {
            return failed('Error resolving session user:', error);
        }
    }

    async getLatestMigrationSummary() {
        if (!this.db) await this.init();
        try {
            return ok({ summary: await users.getLatestMigrationSummary() });
        } catch (error) {
            return failed('Error reading migration log:', error);
        }
    }

    // --- MONEY MANAGEMENT ---

    // Edición manual del saldo: registra un movimiento "Ajuste" por la diferencia.
    async updateUserBalance(userId, newBalance) {
        if (!this.db) await this.init();
        try {
            const balance = await mutate(() => money.adjustBalanceTo(userId, newBalance));
            return ok({ balance });
        } catch (error) {
            return failed('Error adjusting balance:', error);
        }
    }

    // Saldo = suma de los movimientos no borrados.
    async getUserBalance(userId) {
        if (!this.db) await this.init();
        try {
            return ok({ balance: await money.getBalance(userId) });
        } catch (error) {
            return failed('Error reading balance:', error);
        }
    }

    // Movimiento de dinero completo en una sola transacción.
    async registerMoneyMovement(userId, movement) {
        if (!this.db) await this.init();
        try {
            const newBalance = await mutate(() => money.registerMoneyMovement(userId, movement));
            return ok({ newBalance });
        } catch (error) {
            return failed('Error registering money movement:', error);
        }
    }

    async addBalanceTransaction(userId, amount, category, description) {
        if (!this.db) await this.init();
        try {
            await mutate(() => money.addBalanceTransaction(userId, amount, category, description));
            return ok();
        } catch (error) {
            return failed('Error adding balance history:', error);
        }
    }

    async getBalanceHistory(userId, startDate = null, endDate = null) {
        if (!this.db) await this.init();
        try {
            return ok({ history: await money.getBalanceHistory(userId, startDate, endDate) });
        } catch (error) {
            return failed('Error reading balance history:', error);
        }
    }

    async getStatisticsData(userId, startDate = null, endDate = null) {
        if (!this.db) await this.init();
        try {
            return ok({ stats: await money.getStatisticsData(userId, startDate, endDate) });
        } catch (error) {
            return failed('Error fetching statistics:', error);
        }
    }

    async getCategoryHistory(userId, category, startDate = null, endDate = null) {
        if (!this.db) await this.init();
        try {
            return ok({ history: await money.getCategoryHistory(userId, category, startDate, endDate) });
        } catch (error) {
            return failed('Error reading category history:', error);
        }
    }

    async getDistinctCategories(userId) {
        if (!this.db) await this.init();
        try {
            return ok({ categories: await money.getDistinctCategories(userId) });
        } catch (error) {
            return failed('Error reading categories:', error);
        }
    }

    async addFinanceCategory(userId, name) {
        if (!this.db) await this.init();
        try {
            await mutate(() => money.ensureCategory(userId, name));
            return ok();
        } catch (error) {
            return failed('Error adding finance category:', error);
        }
    }

    // --- DEBTS & LOANS ---

    async getContacts(userId) {
        if (!this.db) await this.init();
        try {
            return ok({ contacts: await debts.getContacts(userId) });
        } catch (error) {
            return failed('Error reading contacts:', error);
        }
    }

    async addTransaction(userId, contactId, contactName, type, amount, description) {
        if (!this.db) await this.init();
        try {
            await mutate(() => debts.insertDebt(userId, contactId, contactName, type, amount, description));
            return ok();
        } catch (error) {
            return failed('Error adding transaction:', error);
        }
    }

    async deleteTransaction(transactionId) {
        if (!this.db) await this.init();
        try {
            await mutate(() => debts.deleteTransaction(transactionId));
            return ok();
        } catch (error) {
            return failed('Error deleting transaction:', error);
        }
    }

    async getFinanceData(userId, type) {
        if (!this.db) await this.init();
        try {
            return ok({ data: await debts.getFinanceData(userId, type) });
        } catch (error) {
            return failed('Error reading finance data:', error);
        }
    }

    // --- SERVICIOS ---

    async addService(userId, data) {
        if (!this.db) await this.init();
        try {
            const id = await mutate(() => services.addService(userId, data));
            return ok({ id });
        } catch (error) {
            return failed('Error adding service:', error);
        }
    }

    async getServices(userId) {
        if (!this.db) await this.init();
        try {
            return ok({ services: await services.getServices(userId) });
        } catch (error) {
            return failed('Error reading services:', error);
        }
    }

    async updateService(id, data) {
        if (!this.db) await this.init();
        try {
            await mutate(() => services.updateService(id, data));
            return ok();
        } catch (error) {
            return failed('Error updating service:', error);
        }
    }

    async deleteService(id) {
        if (!this.db) await this.init();
        try {
            await mutate(() => services.deleteService(id));
            return ok();
        } catch (error) {
            return failed('Error deleting service:', error);
        }
    }

    async toggleServiceStatus(id, currentStatus) {
        if (!this.db) await this.init();
        try {
            const newStatus = await mutate(() => services.toggleServiceStatus(id, currentStatus));
            return ok({ newStatus });
        } catch (error) {
            return failed('Error toggling service status:', error);
        }
    }

    // --- ENTERTAINMENT (Series/Anime/Lectura) ---

    async addEntertainmentCategory(userId, data) {
        if (!this.db) await this.init();
        try {
            const id = await mutate(() => entertainment.addEntertainmentCategory(userId, data));
            return ok({ id });
        } catch (error) {
            return failed('Error adding entertainment category:', error);
        }
    }

    async getEntertainmentCategories(userId) {
        if (!this.db) await this.init();
        try {
            return ok({ categories: await entertainment.getEntertainmentCategories(userId) });
        } catch (error) {
            return failed('Error reading entertainment categories:', error);
        }
    }

    async getCategoryPauses(categoryId) {
        if (!this.db) await this.init();
        try {
            return ok({ pauses: await entertainment.getCategoryPauses(categoryId) });
        } catch (error) {
            return failed('Error reading pauses:', error);
        }
    }

    async pauseCategory(categoryId, date) {
        if (!this.db) await this.init();
        try {
            await mutate(() => entertainment.pauseCategory(categoryId, date));
            return ok();
        } catch (error) {
            return failed('Error pausing category:', error);
        }
    }

    async resumeCategory(categoryId, date) {
        if (!this.db) await this.init();
        try {
            await mutate(() => entertainment.resumeCategory(categoryId, date));
            return ok();
        } catch (error) {
            return failed('Error resuming category:', error);
        }
    }

    async getQuotaHistory(categoryId) {
        if (!this.db) await this.init();
        try {
            return ok({ history: await entertainment.getQuotaHistory(categoryId) });
        } catch (error) {
            return failed('Error reading quota history:', error);
        }
    }

    async updateEntertainmentCategory(id, data) {
        if (!this.db) await this.init();
        try {
            await mutate(() => entertainment.updateEntertainmentCategory(id, data));
            return ok();
        } catch (error) {
            return failed('Error updating entertainment category:', error);
        }
    }

    // Borrado lógico con cascada a pausas, cuotas, series, temporadas e historial.
    async deleteEntertainmentCategory(id) {
        if (!this.db) await this.init();
        try {
            await mutate(() => entertainment.deleteEntertainmentCategory(id));
            return ok();
        } catch (error) {
            return failed('Error deleting entertainment category:', error);
        }
    }

    // --- SERIES ---

    async getSeriesByCategory(categoryId) {
        if (!this.db) await this.init();
        try {
            return ok({ series: await series.getSeriesByCategory(categoryId) });
        } catch (error) {
            return failed('Error reading series:', error);
        }
    }

    async getSeasonsBySeries(seriesId) {
        if (!this.db) await this.init();
        try {
            return ok({ seasons: await series.getSeasonsBySeries(seriesId) });
        } catch (error) {
            return failed('Error reading seasons:', error);
        }
    }

    // Fase 7.5: `link` = { backlogId } (vincular un título de Pendiente) o { newTitle } (crear el
    // título nuevo en Pendiente); sin `link`, serie sin vínculo como en la 1.3.9.
    async addSeriesWithSeasons(seriesData, seasonsData, link = null) {
        if (!this.db) await this.init();
        try {
            await mutate(() => series.addSeriesWithSeasons(seriesData, seasonsData, link));
            return ok();
        } catch (error) {
            return failed('Error adding series:', error);
        }
    }

    async updateSeriesWithSeasons(seriesId, seriesData, seasonsData) {
        if (!this.db) await this.init();
        try {
            const found = await mutate(() => series.updateSeriesWithSeasons(seriesId, seriesData, seasonsData));
            return found ? ok() : { success: false, error: 'Series not found' };
        } catch (error) {
            return failed('Error updating series:', error);
        }
    }

    async updateSeriesSortOrder(seriesId, newOrder) {
        if (!this.db) await this.init();
        try {
            await mutate(() => series.updateSeriesSortOrder(seriesId, newOrder));
            return ok();
        } catch (error) {
            return failed('Error updating sort order:', error);
        }
    }

    async updateSeriesProgress(seriesId, currentSeason, currentEpisode, status = null, customSortOrder = null, customLastWatchedAt = undefined, cycleOffset = undefined, interleaveOffset = undefined) {
        if (!this.db) await this.init();
        try {
            await mutate(() => series.updateSeriesProgress(seriesId, currentSeason, currentEpisode, status, customSortOrder, customLastWatchedAt, cycleOffset, interleaveOffset));
            return ok();
        } catch (error) {
            return failed('Error updating series progress:', error);
        }
    }

    // Fase 7.4a — grilla: marca vistos (filas de historial + puntero/estado) en UNA transacción.
    // type = tipo de la categoría ('video' → watch_history, 'reading' → reading_history).
    // Fase 7.6c: devuelve también `undo`, la ficha de «Deshacer» del Registro (la grilla la ignora).
    async markEpisodesWatched(seriesId, type, episodes, progress, timestamp = Date.now()) {
        if (!this.db) await this.init();
        try {
            const undo = await mutate(() => series.markEpisodesWatched(seriesId, type === 'reading' ? 'read' : 'watch', episodes, timestamp, progress));
            return ok({ undo });
        } catch (error) {
            return failed('Error marking episodes:', error);
        }
    }

    // Fase 7.6c — «Deshacer» la última marca del Registro: revalida y restaura en UNA transacción
    // (borra solo la fila creada y deja puntero, estado y last_watched_at como antes). Si algo cambió
    // desde la marca, no escribe nada y devuelve success: false.
    async undoMarkWatched(seriesId, type, undo) {
        if (!this.db) await this.init();
        try {
            await mutate(() => series.undoMarkWatched(seriesId, type === 'reading' ? 'read' : 'watch', undo));
            return ok();
        } catch (error) {
            return failed('Error undoing mark:', error);
        }
    }

    // Fase 7.4a — grilla hacia atrás: desmarca (borrado lógico) y fija puntero/estado, en UNA transacción.
    async unmarkEpisodes(seriesId, type, episodes, progress) {
        if (!this.db) await this.init();
        try {
            await mutate(() => series.unmarkEpisodes(seriesId, type === 'reading' ? 'read' : 'watch', episodes, progress));
            return ok();
        } catch (error) {
            return failed('Error unmarking episodes:', error);
        }
    }

    // Fase 7.6b — «Reanudar» una serie En espera / Terminado («Continuar» o «Volver a ver»), en UNA
    // transacción y una escritura de la serie. plan = { mode: 'continue' | 'rewatch', pointer,
    // interleaveOffset }.
    async resumeSeries(seriesId, plan) {
        if (!this.db) await this.init();
        try {
            await mutate(() => series.resumeSeries(seriesId, plan));
            return ok();
        } catch (error) {
            return failed('Error resuming series:', error);
        }
    }

    // --- PELÍCULAS (Fase 7.7b1) ---
    // Cada acción en UNA transacción (serie de 1 unidad, su temporada, la fila de watch_history —el
    // historial de video, P1— y el título por el punto único). Si la película cambió (otra pantalla o
    // la sync), no escribe nada y devuelve success: false.

    async getMoviesForCategory(userId, categoryId) {
        if (!this.db) await this.init();
        try {
            return ok({ data: await backlog.getMoviesForCategory(userId, categoryId) });
        } catch (error) {
            return failed('Error reading movies:', error);
        }
    }

    // «Empezar»: serie y película en Mirando (sin límite).
    // `esperado` (opcional, corrección de la 7.7b1): el estado que mostró la pantalla; si en la BD es
    // otro, no escribe y devuelve el error. Sin él, como antes.
    async startMovie(backlogId, categoryId, esperado = null) {
        if (!this.db) await this.init();
        try {
            const id = await mutate(() => series.startMovie(backlogId, categoryId, esperado));
            return ok({ id });
        } catch (error) {
            return failed('Error starting movie:', error);
        }
    }

    // «Vista»: devuelve `undo`, la ficha de «Deshacer» (D7).
    async markMovieSeen(backlogId, categoryId, timestamp = Date.now(), esperado = null) {
        if (!this.db) await this.init();
        try {
            const undo = await mutate(() => series.markMovieSeen(backlogId, categoryId, timestamp, esperado));
            return ok({ undo });
        } catch (error) {
            return failed('Error marking movie:', error);
        }
    }

    // «Deshacer» una «Vista», exacto y revalidado.
    async undoMovieSeen(undo) {
        if (!this.db) await this.init();
        try {
            await mutate(() => series.undoMovieSeen(undo));
            return ok();
        } catch (error) {
            return failed('Error undoing movie:', error);
        }
    }

    // «Desmarcar» desde Vistas: la película vuelve a Pendiente (su serie e historial se borran).
    async unmarkMovie(backlogId, categoryId, esperado = null) {
        if (!this.db) await this.init();
        try {
            await mutate(() => series.unmarkMovie(backlogId, categoryId, esperado));
            return ok();
        } catch (error) {
            return failed('Error unmarking movie:', error);
        }
    }

    // Fase 7.4a — vistos de una categoría desde el historial (una consulta).
    async getCategoryWatchedTotal(categoryId) {
        if (!this.db) await this.init();
        try {
            return ok({ total: await entertainment.getCategoryWatchedTotal(categoryId) });
        } catch (error) {
            return failed('Error reading category total:', error);
        }
    }

    // Fase 7.7b2 (D5) — vistas de una categoría desde un instante (el lunes de esta semana), una consulta.
    async getCategoryWatchedSince(categoryId, desdeMs) {
        if (!this.db) await this.init();
        try {
            return ok({ total: await entertainment.getCategoryWatchedSince(categoryId, desdeMs) });
        } catch (error) {
            return failed('Error reading category week total:', error);
        }
    }

    // cycle_offset se escribe como valor absoluto (lee el actual dentro de la transacción).
    async restartSeries(seriesId, totalEpisodes) {
        if (!this.db) await this.init();
        try {
            await mutate(() => series.restartSeries(seriesId, totalEpisodes));
            return ok();
        } catch (error) {
            return failed('Error restarting series:', error);
        }
    }

    // Borrado lógico con cascada a temporadas e historial y, si está vinculada, a su título de
    // Pendiente (Fase 7.5).
    async deleteSeries(id) {
        if (!this.db) await this.init();
        try {
            await mutate(() => series.deleteSeriesCascade(id));
            return ok();
        } catch (error) {
            return failed('Error deleting series:', error);
        }
    }

    async getFullWatchlist(userId, categoryId = null) {
        if (!this.db) await this.init();
        try {
            return ok({ data: await series.getFullWatchlist(userId, categoryId) });
        } catch (error) {
            return failed('Error reading watchlist:', error);
        }
    }

    // --- WATCH / READING HISTORY ---

    async addHistory(seriesId, season, episode, timestamp = Date.now()) {
        if (!this.db) await this.init();
        try {
            await mutate(() => history.addHistory(seriesId, season, episode, timestamp));
            return ok();
        } catch (error) {
            return failed('Error adding history:', error);
        }
    }

    async removeHistory(seriesId, season, episode) {
        if (!this.db) await this.init();
        try {
            await mutate(() => history.removeHistory(seriesId, season, episode));
            return ok();
        } catch (error) {
            return failed('Error removing history:', error);
        }
    }

    async getHistory(userId, categoryId = null) {
        if (!this.db) await this.init();
        try {
            return ok({ data: await history.getHistory(userId, categoryId) });
        } catch (error) {
            return failed('Error getHistory:', error);
        }
    }

    async addReadingHistory(seriesId, season, episode, timestamp = Date.now()) {
        if (!this.db) await this.init();
        try {
            await mutate(() => history.addReadingHistory(seriesId, season, episode, timestamp));
            return ok();
        } catch (error) {
            return failed('Error adding reading history:', error);
        }
    }

    async removeReadingHistory(seriesId, season, episode) {
        if (!this.db) await this.init();
        try {
            await mutate(() => history.removeReadingHistory(seriesId, season, episode));
            return ok();
        } catch (error) {
            return failed('Error removing reading history:', error);
        }
    }

    async getReadingHistory(userId, categoryId = null) {
        if (!this.db) await this.init();
        try {
            return ok({ data: await history.getReadingHistory(userId, categoryId) });
        } catch (error) {
            return failed('Error getReadingHistory:', error);
        }
    }

    // --- BACKLOG ---

    async addBacklogItem(userId, data) {
        if (!this.db) await this.init();
        try {
            await mutate(() => backlog.addBacklogItem(userId, data));
            return ok();
        } catch (error) {
            return failed('Error addBacklogItem:', error);
        }
    }

    // Fase 7.8a (P3 / A8): títulos vivos del mismo tipo con la misma fuente e id externos («Ya está en
    // Pendiente»), sin el propio título al editar. Solo lectura (no va en QUEUED_MUTATIONS).
    async findBacklogByExternal(userId, type, source, externalId, excludeId = null) {
        if (!this.db) await this.init();
        try {
            return ok({ data: await backlog.findBacklogByExternal(userId, type, source, externalId, excludeId) });
        } catch (error) {
            return failed('Error findBacklogByExternal:', error);
        }
    }

    // Fase 7.5b1: tagFilter ({ keys, none }, E8) reemplaza al filtro de franquicia.
    async getBacklogItems(userId, type, status = null, sortBy = 'title', order = 'ASC', tagFilter = null, subtype = 'Todos') {
        if (!this.db) await this.init();
        try {
            return ok({ data: await backlog.getBacklogItems(userId, type, status, sortBy, order, tagFilter, subtype) });
        } catch (error) {
            return failed('Error getBacklogItems:', error);
        }
    }

    async getBacklogCounts(userId, type, tagFilter = null, subtype = 'Todos') {
        if (!this.db) await this.init();
        try {
            return ok({ counts: await backlog.getBacklogCounts(userId, type, tagFilter, subtype) });
        } catch (error) {
            return failed('Error getBacklogCounts:', error);
        }
    }

    // --- ETIQUETAS DE PENDIENTE (Fase 7.5b1) ---
    // Las de gestión devuelven { success: false, code } ('vacio' | 'largo' | 'duplicado') sin
    // escribir nada cuando el nombre no es válido.

    async getBacklogTags(userId) {
        if (!this.db) await this.init();
        try {
            return ok({ data: await tags.getBacklogTags(userId) });
        } catch (error) {
            return failed('Error getBacklogTags:', error);
        }
    }

    async getBacklogTagUsage(userId, section) {
        if (!this.db) await this.init();
        try {
            return ok({ usage: await tags.getTagUsage(userId, section) });
        } catch (error) {
            return failed('Error getBacklogTagUsage:', error);
        }
    }

    async createBacklogTag(userId, section, name) {
        if (!this.db) await this.init();
        try {
            const r = await mutate(() => tags.createBacklogTag(userId, section, name));
            return r.ok ? ok({ id: r.id }) : { success: false, code: r.error };
        } catch (error) {
            return failed('Error createBacklogTag:', error);
        }
    }

    async renameBacklogTag(id, name) {
        if (!this.db) await this.init();
        try {
            const r = await mutate(() => tags.renameBacklogTag(id, name));
            return r.ok ? ok({ id: r.id }) : { success: false, code: r.error };
        } catch (error) {
            return failed('Error renameBacklogTag:', error);
        }
    }

    async deleteBacklogTag(id) {
        if (!this.db) await this.init();
        try {
            return ok({ count: await mutate(() => tags.deleteBacklogTag(id)) });
        } catch (error) {
            return failed('Error deleteBacklogTag:', error);
        }
    }

    // Fase 7.5: candidatos del selector "De Pendiente" para una categoría ('video' o 'reading').
    async getBacklogCandidates(userId, categoryType) {
        if (!this.db) await this.init();
        try {
            return ok({ data: await backlog.getBacklogCandidates(userId, categoryType) });
        } catch (error) {
            return failed('Error getBacklogCandidates:', error);
        }
    }

    // Fase 7.5 (D5): títulos de Pendiente vinculados a series vivas de una categoría.
    async countLinkedTitlesInCategory(categoryId) {
        if (!this.db) await this.init();
        try {
            return ok({ count: await backlog.countLinkedTitlesInCategory(categoryId) });
        } catch (error) {
            return failed('Error countLinkedTitlesInCategory:', error);
        }
    }

    async updateBacklogStatus(id, status) {
        if (!this.db) await this.init();
        try {
            await mutate(() => backlog.updateBacklogStatus(id, status));
            return ok();
        } catch (error) {
            return failed('Error updateBacklogStatus:', error);
        }
    }

    async updateBacklogItem(id, data) {
        if (!this.db) await this.init();
        try {
            await mutate(() => backlog.updateBacklogItem(id, data));
            return ok();
        } catch (error) {
            return failed('Error updateBacklogItem:', error);
        }
    }

    // Fase 7.5: si el título está vinculado, también borra su serie (temporadas e historial).
    async deleteBacklogItem(id) {
        if (!this.db) await this.init();
        try {
            await mutate(() => backlog.deleteBacklogItem(id));
            return ok();
        } catch (error) {
            return failed('Error deleteBacklogItem:', error);
        }
    }

    // --- WORK PEOPLE ---

    async getWorkPeople(userId) {
        if (!this.db) await this.init();
        try {
            return ok({ data: await work.getWorkPeople(userId) });
        } catch (error) {
            return failed('Error getWorkPeople:', error);
        }
    }

    async addWorkPerson(userId, name, startDate, cycle) {
        if (!this.db) await this.init();
        try {
            const id = await mutate(() => work.addWorkPerson(userId, name, startDate, cycle));
            return ok({ id });
        } catch (error) {
            return failed('Error addWorkPerson:', error);
        }
    }

    async updateWorkPersonOrder(id, order) {
        if (!this.db) await this.init();
        try {
            await mutate(() => work.updateWorkPersonOrder(id, order));
            return ok();
        } catch (error) {
            return failed('Error updateWorkPersonOrder:', error);
        }
    }

    async updateWorkPerson(id, name, startDate, cycle) {
        if (!this.db) await this.init();
        try {
            await mutate(() => work.updateWorkPerson(id, name, startDate, cycle));
            return ok();
        } catch (error) {
            return failed('Error updateWorkPerson:', error);
        }
    }

    async deleteWorkPerson(id) {
        if (!this.db) await this.init();
        try {
            await mutate(() => work.deleteWorkPerson(id));
            return ok();
        } catch (error) {
            return failed('Error deleteWorkPerson:', error);
        }
    }

    // --- CARDS (Tarjetas) ---

    async addCard(userId, data) {
        if (!this.db) await this.init();
        try {
            const id = await mutate(() => cards.addCard(userId, data));
            return ok({ id });
        } catch (error) {
            return failed('Error adding card:', error);
        }
    }

    async getCards(userId) {
        if (!this.db) await this.init();
        try {
            return ok({ cards: await cards.getCards(userId) });
        } catch (error) {
            return failed('Error reading cards:', error);
        }
    }

    async updateCard(id, data) {
        if (!this.db) await this.init();
        try {
            await mutate(() => cards.updateCard(id, data));
            return ok();
        } catch (error) {
            return failed('Error updating card:', error);
        }
    }

    async deleteCard(id) {
        if (!this.db) await this.init();
        try {
            await mutate(() => cards.deleteCard(id));
            return ok();
        } catch (error) {
            return failed('Error deleting card:', error);
        }
    }
}

// Mutaciones de la fachada. Todas corren con `mutate` (cola serializada + transacción):
// la fila y su entrada en la outbox se escriben juntas. Regla: una mutación no llama a
// otra mutación de la fachada; la lógica compartida vive en los repositorios.
export const QUEUED_MUTATIONS = [
    'createLinkedUser', 'updateUserBalance', 'registerMoneyMovement', 'addBalanceTransaction', 'addFinanceCategory',
    'addTransaction', 'deleteTransaction',
    'addService', 'updateService', 'deleteService', 'toggleServiceStatus',
    'addEntertainmentCategory', 'pauseCategory', 'resumeCategory', 'updateEntertainmentCategory', 'deleteEntertainmentCategory',
    'addSeriesWithSeasons', 'updateSeriesWithSeasons', 'updateSeriesSortOrder', 'updateSeriesProgress', 'restartSeries', 'deleteSeries',
    'markEpisodesWatched', 'unmarkEpisodes', 'resumeSeries', 'undoMarkWatched',
    'startMovie', 'markMovieSeen', 'undoMovieSeen', 'unmarkMovie',
    'addHistory', 'removeHistory', 'addReadingHistory', 'removeReadingHistory',
    'addBacklogItem', 'updateBacklogStatus', 'updateBacklogItem', 'deleteBacklogItem',
    'createBacklogTag', 'renameBacklogTag', 'deleteBacklogTag',
    'addWorkPerson', 'updateWorkPersonOrder', 'updateWorkPerson', 'deleteWorkPerson',
    'addCard', 'updateCard', 'deleteCard',
];
// Desde la Fase 1 todas las mutaciones son transaccionales (escriben fila + outbox).
export const TX_MUTATIONS = QUEUED_MUTATIONS;

// La clase se exporta solo para las pruebas en PC (scripts/probar-fase*.mjs).
export { DatabaseService };

export default new DatabaseService();
