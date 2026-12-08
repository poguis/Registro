import { maybeFail } from './devFlags';
import { migration2 } from '../data/db/migration2';
import { migration3 } from '../data/db/migration3';
import { migration4 } from '../data/db/migration4';
import { migration5 } from '../data/db/migration5';
import { migration6 } from '../data/db/migration6';
import { migration7 } from '../data/db/migration7';
import { migration8 } from '../data/db/migration8';
import { migration9 } from '../data/db/migration9';
import { migration10 } from '../data/db/migration10';
import { migration11 } from '../data/db/migration11';
import { migration12 } from '../data/db/migration12';
import { migration13 } from '../data/db/migration13';

// Migraciones de esquema versionadas con PRAGMA user_version.
// Reglas: cada migración corre en una transacción exclusiva y sube user_version
// solo si termina bien. Nunca se renombra el archivo .db ni se borran datos (única
// excepción autorizada: la migración 5 elimina las tablas legacy_*, con copia previa).
// La migración 11 (Fase 7.7b1) reconstruye entertainment_categories con el procedimiento
// oficial de SQLite (DROP de la tabla vieja tras copiar sus filas a la nueva, sin perder
// ninguna): es la segunda excepción a «ninguna migración usa DROP TABLE», con las claves
// foráneas apagadas en la conexión principal (`foreignKeysOff`, runWithForeignKeysOff).
// Las migraciones con versión >= 2 exigen antes una copia física de la BD.

// Línea base: las 16 tablas tal como las creaba db.js, en orden de dependencias.
const BASE_TABLES = [
    ['users', `
        CREATE TABLE IF NOT EXISTS users (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          username TEXT UNIQUE NOT NULL,
          password TEXT NOT NULL,
          current_balance REAL DEFAULT 0
        );`],
    ['finance_contacts', `
        CREATE TABLE IF NOT EXISTS finance_contacts (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          user_id INTEGER NOT NULL,
          name TEXT NOT NULL,
          created_at TEXT DEFAULT CURRENT_TIMESTAMP,
          FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        );`],
    ['finance_transactions', `
        CREATE TABLE IF NOT EXISTS finance_transactions (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          contact_id INTEGER NOT NULL,
          type TEXT NOT NULL CHECK(type IN ('debt', 'loan')),
          amount REAL NOT NULL,
          description TEXT,
          created_at TEXT DEFAULT CURRENT_TIMESTAMP,
          FOREIGN KEY (contact_id) REFERENCES finance_contacts(id) ON DELETE CASCADE
        );`],
    ['balance_history', `
        CREATE TABLE IF NOT EXISTS balance_history (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          user_id INTEGER NOT NULL,
          amount REAL NOT NULL,
          category TEXT NOT NULL,
          description TEXT,
          created_at TEXT DEFAULT CURRENT_TIMESTAMP,
          FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        );`],
    ['finance_categories', `
        CREATE TABLE IF NOT EXISTS finance_categories (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          user_id INTEGER NOT NULL,
          name TEXT NOT NULL,
          icon TEXT,
          created_at TEXT DEFAULT CURRENT_TIMESTAMP,
          UNIQUE(user_id, name),
          FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        );`],
    ['services', `
        CREATE TABLE IF NOT EXISTS services (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          user_id INTEGER NOT NULL,
          name TEXT NOT NULL,
          type TEXT NOT NULL CHECK(type IN ('Local', 'Internacional')),
          status TEXT NOT NULL CHECK(status IN ('Activo', 'Inactivo')),
          original_value REAL NOT NULL,
          additional_value REAL DEFAULT 0,
          total_value REAL NOT NULL,
          created_at TEXT DEFAULT CURRENT_TIMESTAMP,
          FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        );`],
    ['entertainment_categories', `
        CREATE TABLE IF NOT EXISTS entertainment_categories (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          user_id INTEGER NOT NULL,
          name TEXT NOT NULL,
          type TEXT CHECK(type IN ('video', 'reading')) NOT NULL,
          start_date TEXT,
          days_of_week TEXT, -- JSON string ["Monday", "Wednesday"]
          frequency INTEGER DEFAULT 0,
          series_count INTEGER DEFAULT 0,
          description TEXT,
          created_at TEXT DEFAULT CURRENT_TIMESTAMP,
          FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        );`],
    ['entertainment_pauses', `
        CREATE TABLE IF NOT EXISTS entertainment_pauses (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          category_id INTEGER NOT NULL,
          pause_start TEXT NOT NULL,
          pause_end TEXT,
          FOREIGN KEY (category_id) REFERENCES entertainment_categories(id) ON DELETE CASCADE
        );`],
    ['entertainment_quotas_history', `
        CREATE TABLE IF NOT EXISTS entertainment_quotas_history (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          category_id INTEGER NOT NULL,
          quotas TEXT NOT NULL, -- JSON string
          start_date TEXT NOT NULL,
          end_date TEXT,
          FOREIGN KEY (category_id) REFERENCES entertainment_categories(id) ON DELETE CASCADE
        );`],
    ['series', `
        CREATE TABLE IF NOT EXISTS series (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          category_id INTEGER NOT NULL,
          name TEXT NOT NULL,
          description TEXT,
          status TEXT DEFAULT 'Nueva', -- 'Nueva', 'Mirando', 'Terminada', 'Pausada'
          current_season INTEGER DEFAULT 1,
          current_episode INTEGER DEFAULT 1,
          initial_season INTEGER DEFAULT 1, -- New field
          initial_episode INTEGER DEFAULT 1, -- New field
          total_seasons INTEGER DEFAULT 0,
          sort_order INTEGER DEFAULT 0,
          created_at TEXT DEFAULT CURRENT_TIMESTAMP,
          FOREIGN KEY (category_id) REFERENCES entertainment_categories (id) ON DELETE CASCADE
        );`],
    ['seasons', `
        CREATE TABLE IF NOT EXISTS seasons (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          series_id INTEGER NOT NULL,
          season_number INTEGER NOT NULL,
          episode_count INTEGER DEFAULT 0,
          FOREIGN KEY (series_id) REFERENCES series (id) ON DELETE CASCADE
        );`],
    ['watch_history', `
        CREATE TABLE IF NOT EXISTS watch_history (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            series_id INTEGER NOT NULL,
            season_number INTEGER NOT NULL,
            episode_number INTEGER NOT NULL,
            watched_at INTEGER NOT NULL,
            FOREIGN KEY (series_id) REFERENCES series (id) ON DELETE CASCADE
        );`],
    ['reading_history', `
        CREATE TABLE IF NOT EXISTS reading_history (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            series_id INTEGER NOT NULL,
            season_number INTEGER NOT NULL,
            episode_number INTEGER NOT NULL,
            read_at INTEGER NOT NULL,
            FOREIGN KEY (series_id) REFERENCES series (id) ON DELETE CASCADE
        );`],
    ['backlog', `
        CREATE TABLE IF NOT EXISTS backlog (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL,
            type TEXT NOT NULL, -- 'movie', 'series', 'anime', 'reading'
            title TEXT NOT NULL,
            status TEXT DEFAULT 'Pendiente', -- 'Pendiente', 'Mirando', 'Terminado'
            year INTEGER, -- For movies
            format TEXT, -- For series: '24 min', '40 min'
            start_year INTEGER, -- For series, anime, reading
            end_year INTEGER, -- For series, anime
            franchise TEXT DEFAULT 'Otros',
            created_at TEXT DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        );`],
    ['work_people', `
        CREATE TABLE IF NOT EXISTS work_people (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL,
            name TEXT NOT NULL,
            start_date TEXT NOT NULL,
            cycle TEXT NOT NULL, -- JSON string
            sort_order INTEGER DEFAULT 0,
            created_at TEXT DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        );`],
    ['cards', `
        CREATE TABLE IF NOT EXISTS cards (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL,
            name TEXT NOT NULL,
            type TEXT NOT NULL CHECK(type IN ('debit', 'credit')),
            cutoff_date INTEGER,
            payment_due_date INTEGER,
            limit_amount REAL,
            created_at TEXT DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        );`],
];

// Columnas que el código anterior agregaba con ALTER TABLE en cada arranque.
const BASE_COLUMNS = {
    series: [
        ['cycle_offset', 'INTEGER DEFAULT 0'],
        ['interleave_offset', 'INTEGER DEFAULT 0'],
        ['sort_order', 'INTEGER DEFAULT 0'],
        ['initial_season', 'INTEGER DEFAULT 1'],
        ['initial_episode', 'INTEGER DEFAULT 1'],
        ['last_watched_at', 'INTEGER DEFAULT 0'],
    ],
    work_people: [
        ['sort_order', 'INTEGER DEFAULT 0'],
    ],
    backlog: [
        ['franchise', "TEXT DEFAULT 'Otros'"],
    ],
};

export const TABLE_NAMES = BASE_TABLES.map(([name]) => name);

export const MIGRATIONS = [
    {
        version: 1,
        description: 'Línea base: crea las tablas que falten y agrega las columnas que falten (solo aditiva)',
        up: async (txn, log) => {
            for (const [name, sql] of BASE_TABLES) {
                await txn.execAsync(sql);
                log.push(`tabla ${name}: OK`);
            }
            for (const [table, columns] of Object.entries(BASE_COLUMNS)) {
                const info = await txn.getAllAsync(`PRAGMA table_info(${table})`);
                const existing = new Set(info.map(c => c.name));
                for (const [column, definition] of columns) {
                    if (!existing.has(column)) {
                        await txn.execAsync(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition};`);
                        log.push(`columna ${table}.${column}: agregada`);
                    }
                }
            }
            maybeFail('DEV_FAIL_MIGRATION', 'migración 1, antes de fijar user_version');
        },
    },
    {
        version: 2,
        description: 'Fase 1: UUID, user_id desnormalizado, columnas de sync, soft delete y outbox (reconstrucción in-place; originales en legacy_*)',
        requiresBackup: true,
        // Nota: el comentario de estados de la migración 1 ('Terminada', 'Pausada') está desactualizado;
        // los estados canónicos están en el esquema de esta migración (src/data/db/migration2.ts).
        up: migration2,
    },
    {
        version: 3,
        description: 'Fase 3: retiro del login con contraseña (users sin password, con email y linked_at; legacy_users.password vacío)',
        requiresBackup: true,
        up: migration3,
    },
    {
        version: 4,
        description: 'Fase 4: estado de sincronización (outbox.blocked_at/block_reason, sync_state, sync_meta); no modifica datos',
        requiresBackup: true,
        up: migration4,
    },
    {
        version: 5,
        description: 'Fase 6.7: elimina las tablas legacy_* (lista explícita, con copia previa); no toca ninguna otra tabla',
        requiresBackup: true,
        up: migration5,
    },
    {
        version: 6,
        description: 'Fase 7.4b: frecuencia de lectura en el historial de ritmo (entertainment_quotas_history.frequency); solo aditiva, no modifica datos',
        requiresBackup: true,
        up: migration6,
    },
    {
        version: 7,
        description: 'Fase 7.5: vínculo Pendiente ↔ Series/Lectura (series.backlog_id) y subtipo de lectura (backlog.subtype); solo aditiva, no modifica datos',
        requiresBackup: true,
        up: migration7,
    },
    {
        version: 8,
        description: 'Fase 7.5b1: etiquetas de Pendiente (tabla backlog_tags y columna backlog.tags); solo aditiva, no modifica datos',
        requiresBackup: true,
        up: migration8,
    },
    {
        version: 9,
        description: 'Fase 7.6a: capítulo 0 por temporada (columna seasons.has_episode_zero, 0/1, DEFAULT 0); solo aditiva, no modifica datos',
        requiresBackup: true,
        up: migration9,
    },
    {
        version: 10,
        description: 'Fase 7.7a2: bloque K y obra «completa» (entertainment_categories.block_size, entertainment_quotas_history.block_size y series.read_whole 0/1 DEFAULT 0); solo aditiva, no modifica datos',
        requiresBackup: true,
        up: migration10,
    },
    {
        version: 11,
        description: "Fase 7.7b1: tipo 'movie' en entertainment_categories (reconstrucción de la tabla con el procedimiento oficial de SQLite, claves foráneas apagadas); no modifica datos",
        requiresBackup: true,
        // Única migración que corre con PRAGMA foreign_keys = OFF en la conexión principal (ver
        // runWithForeignKeysOff y src/data/db/migration11.ts).
        foreignKeysOff: true,
        up: migration11,
    },
    {
        version: 12,
        description: "Fase 7.7b2: ritmo «N por semana» de Películas (entertainment_categories.rhythm_period y entertainment_quotas_history.rhythm_period, TEXT, NULL = 'day'); solo aditiva, no modifica datos",
        requiresBackup: true,
        up: migration12,
    },
    {
        version: 13,
        description: 'Fase 7.8a: metadatos externos del título de Pendiente (backlog.external_source, external_id, cover_url y release_status, TEXT, NULL); solo aditiva, no modifica datos',
        requiresBackup: true,
        up: migration13,
    },
];

export const LATEST_VERSION = MIGRATIONS[MIGRATIONS.length - 1].version;

const foreignKeysValue = async (db) => {
    const row = await db.getFirstAsync('PRAGMA foreign_keys');
    return row ? Number(row.foreign_keys) : null;
};

// Fase 7.7b1 (migración 11, procedimiento oficial de SQLite para reconstruir una tabla): SOLO para las
// entradas con `foreignKeysOff`. PRAGMA foreign_keys no tiene efecto dentro de una transacción y, en el
// celular, withExclusiveTransactionAsync abre OTRA conexión; por eso corre en la conexión principal
// `db` (la copia pre-migración ya está hecha):
//   1. PRAGMA foreign_keys = OFF y comprobar que lee 0 (si no, aborta sin tocar nada);
//   2. BEGIN EXCLUSIVE; up(db); PRAGMA user_version; COMMIT (ROLLBACK si algo falla);
//   3. en un finally, SIEMPRE: PRAGMA foreign_keys = ON y comprobar que lee 1;
//   4. tras el COMMIT y con las FK encendidas, PRAGMA foreign_key_check otra vez (debe estar vacío).
// No hay otras conexiones de la app: corre dentro de init(), antes de cualquier escritura.
async function runWithForeignKeysOff(db, migration, log, ctx) {
    let original = null;
    let committed = false;
    try {
        await db.execAsync('PRAGMA foreign_keys = OFF');
        if ((await foreignKeysValue(db)) !== 0) {
            throw new Error('PRAGMA foreign_keys no quedó en 0; no se modificó nada.');
        }
        await db.execAsync('BEGIN EXCLUSIVE');
        try {
            await migration.up(db, log, ctx);
            await db.execAsync(`PRAGMA user_version = ${migration.version}`);
            await db.execAsync('COMMIT');
            committed = true;
        } catch (error) {
            try { await db.execAsync('ROLLBACK'); } catch (rollbackError) { log.push(`ROLLBACK falló: ${rollbackError.message}`); }
            throw error;
        }
    } catch (error) {
        original = error;
    } finally {
        let encendidas = false;
        try {
            await db.execAsync('PRAGMA foreign_keys = ON');
            encendidas = (await foreignKeysValue(db)) === 1;
        } catch (pragmaError) {
            log.push(`PRAGMA foreign_keys = ON falló: ${pragmaError.message}`);
        }
        if (!encendidas) {
            const extra = 'PRAGMA foreign_keys no volvió a 1';
            original = original ? new Error(`${original.message} (${extra})`) : new Error(extra);
        }
    }
    if (original) throw original;
    log.push('foreign_keys = 1 tras la migración');
    if (committed) {
        const violaciones = await db.getAllAsync('PRAGMA foreign_key_check');
        if (violaciones.length) throw new Error(`Tras confirmar la migración ${migration.version}, foreign_key_check con las claves foráneas encendidas dio ${violaciones.length} violación(es).`);
        log.push('foreign_key_check con las FK encendidas: vacío');
    }
}

// Ejecuta las migraciones pendientes sobre la conexión `db`.
// `createPhysicalCopy(label)` es el respaldo obligatorio antes de las migraciones con
// requiresBackup o versión >= 2. `listDbFiles()` (opcional) lista los .db del directorio
// SQLite para el registro de la migración.
// Lanza un error si algo falla; en ese caso user_version queda como estaba.
export async function runMigrations(db, { createPhysicalCopy, listDbFiles }) {
    const row = await db.getFirstAsync('PRAGMA user_version');
    const current = row ? row.user_version : 0;

    if (current > LATEST_VERSION) {
        throw new Error(`La base de datos es de una versión más nueva de la app (user_version ${current}, esta app conoce hasta ${LATEST_VERSION}).`);
    }

    const pending = MIGRATIONS.filter(m => m.version > current);
    if (pending.length === 0) {
        console.log(`[migraciones] Sin migraciones pendientes (user_version = ${current})`);
        return { from: current, to: current, applied: [] };
    }

    const applied = [];
    for (const migration of pending) {
        if (migration.requiresBackup || migration.version >= 2) {
            try {
                await createPhysicalCopy(`pre-migracion-v${migration.version}`);
            } catch (error) {
                throw new Error(`No se pudo crear el respaldo previo a la migración ${migration.version}; no se modificó nada. (${error.message})`);
            }
        }

        const log = [];
        try {
            if (migration.foreignKeysOff) {
                await runWithForeignKeysOff(db, migration, log, { listDbFiles });
            } else {
                await db.withExclusiveTransactionAsync(async (txn) => {
                    await migration.up(txn, log, { listDbFiles });
                    await txn.execAsync(`PRAGMA user_version = ${migration.version}`);
                });
            }
        } catch (error) {
            console.error(`[migraciones] Falló la migración ${migration.version} (${migration.description}). Pasos completados antes del error:`, log, error);
            throw new Error(`Falló la migración ${migration.version}: ${error.message}`);
        }
        console.log(`[migraciones] Migración ${migration.version} aplicada:`, log);
        applied.push(migration.version);
    }

    return { from: current, to: pending[pending.length - 1].version, applied };
}
