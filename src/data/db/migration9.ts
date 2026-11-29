import { nowIso } from '../clock';
import { maybeFail } from '../../services/devFlags';
import { DOMAIN_TABLES } from './migration3';

// Migración 9 (Fase 7.6a): capítulo 0 por temporada.
//   - SOLO aditiva: ALTER TABLE seasons ADD COLUMN has_episode_zero INTEGER NOT NULL DEFAULT 0
//     (0 = la temporada empieza en el capítulo 1; 1 = tiene capítulo 0). El DEFAULT no reescribe
//     las filas: SQLite lo devuelve para las existentes. La temporada 0 es una fila de seasons con
//     season_number = 0: no necesita esquema;
//   - con copia física previa (requiresBackup → registro_pre-migracion-v9_<sello>.db);
//   - no borra datos, no renombra ni recrea el .db, sin VACUUM; no rellena valores ni encola nada;
//   - verifica la columna (NOT NULL, DEFAULT 0) y que los conteos de todas las tablas no cambian.
// Par en Supabase: supabase/migrations/20261128000100_capitulo_cero.sql (se aplica ANTES de
// instalar el APK). Corre dentro de UNA withExclusiveTransactionAsync: si algo falla, queda en v8.

type Db = {
    execAsync(sql: string): Promise<void>;
    runAsync(sql: string, params?: any[]): Promise<{ changes: number; lastInsertRowId: number }>;
    getAllAsync<T = any>(sql: string, params?: any[]): Promise<T[]>;
    getFirstAsync<T = any>(sql: string, params?: any[]): Promise<T | null>;
};

const KEPT_TABLES = [...DOMAIN_TABLES, 'backlog_tags', 'users', 'outbox', 'sync_meta', 'sync_state', '_id_map', '_migration_log'];

const countOf = async (txn: Db, table: string) =>
    (await txn.getFirstAsync<{ n: number }>(`SELECT COUNT(*) AS n FROM ${table}`))!.n;
const columnOf = async (txn: Db, table: string, column: string) =>
    (await txn.getAllAsync<{ name: string; notnull: number; dflt_value: any }>(`PRAGMA table_info(${table})`)).find((c) => c.name === column) || null;

export async function migration9(txn: Db, log: string[]) {
    const fail = (msg: string): never => { throw new Error(msg); };
    const startedAt = nowIso();
    const before: Record<string, number> = {};
    for (const t of KEPT_TABLES) before[t] = await countOf(txn, t);
    if (await columnOf(txn, 'seasons', 'has_episode_zero')) fail('La columna seasons.has_episode_zero ya existe.');
    log.push('chequeos previos OK');

    await txn.execAsync('ALTER TABLE seasons ADD COLUMN has_episode_zero INTEGER NOT NULL DEFAULT 0');
    log.push('columna seasons.has_episode_zero agregada');
    maybeFail('DEV_FAIL_MIGRATION', 'migración 9, tras agregar la columna y antes de verificar');

    const col = await columnOf(txn, 'seasons', 'has_episode_zero');
    if (!col) fail('Verificación: la columna has_episode_zero no quedó creada.');
    if (!col!.notnull || String(col!.dflt_value) !== '0') fail('Verificación: has_episode_zero debe ser NOT NULL con DEFAULT 0.');
    const after: Record<string, number> = {};
    for (const t of KEPT_TABLES) {
        after[t] = await countOf(txn, t);
        if (after[t] !== before[t]) fail(`Verificación: ${t} tenía ${before[t]} filas y ahora ${after[t]}.`);
    }
    log.push('verificaciones OK');

    await txn.runAsync(
        'INSERT INTO _migration_log (version, created_at, kind, payload) VALUES (?, ?, ?, ?)',
        [9, nowIso(), 'summary', JSON.stringify({ version: 9, startedAt, finishedAt: nowIso(), added: ['seasons.has_episode_zero'], before, after })]
    );
    log.push('resumen guardado en _migration_log');
}
