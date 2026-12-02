import { nowIso } from '../clock';
import { maybeFail } from '../../services/devFlags';
import { DOMAIN_TABLES } from './migration3';

// Migración 10 (Fase 7.7a2): bloque K y obra «completa» en lectura.
//   - SOLO aditiva:
//       ALTER TABLE entertainment_categories ADD COLUMN block_size INTEGER       (K de la categoría;
//         NULL = 1, y siempre NULL en video);
//       ALTER TABLE entertainment_quotas_history ADD COLUMN block_size INTEGER   (K del período del
//         historial de ritmo; NULL = la de la categoría, se congela al cerrarse);
//       ALTER TABLE series ADD COLUMN read_whole INTEGER NOT NULL DEFAULT 0      (1 = la obra se lee
//         seguida, sin alternar). El DEFAULT no reescribe las filas: SQLite lo devuelve para las
//         existentes;
//   - con copia física previa (requiresBackup → registro_pre-migracion-v10_<sello>.db);
//   - no borra datos, no renombra ni recrea el .db, sin VACUUM; no rellena valores ni encola nada;
//   - verifica las columnas (tipo; read_whole NOT NULL DEFAULT 0) y que los conteos de todas las
//     tablas no cambian.
// Par en Supabase: supabase/migrations/20261201000100_bloque_k.sql (se aplica ANTES de instalar el
// APK). Corre dentro de UNA withExclusiveTransactionAsync: si algo falla, queda en v9.

type Db = {
    execAsync(sql: string): Promise<void>;
    runAsync(sql: string, params?: any[]): Promise<{ changes: number; lastInsertRowId: number }>;
    getAllAsync<T = any>(sql: string, params?: any[]): Promise<T[]>;
    getFirstAsync<T = any>(sql: string, params?: any[]): Promise<T | null>;
};

const KEPT_TABLES = [...DOMAIN_TABLES, 'backlog_tags', 'users', 'outbox', 'sync_meta', 'sync_state', '_id_map', '_migration_log'];
const ADDED = ['entertainment_categories.block_size', 'entertainment_quotas_history.block_size', 'series.read_whole'];

const countOf = async (txn: Db, table: string) =>
    (await txn.getFirstAsync<{ n: number }>(`SELECT COUNT(*) AS n FROM ${table}`))!.n;
const columnOf = async (txn: Db, table: string, column: string) =>
    (await txn.getAllAsync<{ name: string; type: string; notnull: number; dflt_value: any }>(`PRAGMA table_info(${table})`)).find((c) => c.name === column) || null;

export async function migration10(txn: Db, log: string[]) {
    const fail = (msg: string): never => { throw new Error(msg); };
    const startedAt = nowIso();
    const before: Record<string, number> = {};
    for (const t of KEPT_TABLES) before[t] = await countOf(txn, t);
    for (const full of ADDED) {
        const [table, column] = full.split('.');
        if (await columnOf(txn, table, column)) fail(`La columna ${full} ya existe.`);
    }
    log.push('chequeos previos OK');

    await txn.execAsync('ALTER TABLE entertainment_categories ADD COLUMN block_size INTEGER');
    await txn.execAsync('ALTER TABLE entertainment_quotas_history ADD COLUMN block_size INTEGER');
    await txn.execAsync('ALTER TABLE series ADD COLUMN read_whole INTEGER NOT NULL DEFAULT 0');
    log.push('columnas block_size (2) y series.read_whole agregadas');
    maybeFail('DEV_FAIL_MIGRATION', 'migración 10, tras agregar las columnas y antes de verificar');

    for (const full of ADDED) {
        const [table, column] = full.split('.');
        const col = await columnOf(txn, table, column);
        if (!col) fail(`Verificación: la columna ${full} no quedó creada.`);
        if (String(col!.type).toUpperCase() !== 'INTEGER') fail(`Verificación: ${full} debe ser INTEGER.`);
        if (column === 'read_whole' && (!col!.notnull || String(col!.dflt_value) !== '0')) fail('Verificación: read_whole debe ser NOT NULL con DEFAULT 0.');
        if (column === 'block_size' && (col!.notnull || col!.dflt_value !== null)) fail(`Verificación: ${full} debe aceptar NULL y no tener DEFAULT.`);
    }
    const after: Record<string, number> = {};
    for (const t of KEPT_TABLES) {
        after[t] = await countOf(txn, t);
        if (after[t] !== before[t]) fail(`Verificación: ${t} tenía ${before[t]} filas y ahora ${after[t]}.`);
    }
    log.push('verificaciones OK');

    await txn.runAsync(
        'INSERT INTO _migration_log (version, created_at, kind, payload) VALUES (?, ?, ?, ?)',
        [10, nowIso(), 'summary', JSON.stringify({ version: 10, startedAt, finishedAt: nowIso(), added: ADDED, before, after })]
    );
    log.push('resumen guardado en _migration_log');
}
