import { nowIso } from '../clock';
import { maybeFail } from '../../services/devFlags';
import { DOMAIN_TABLES } from './migration3';

// Migración 12 (Fase 7.7b2): ritmo «N por semana» de Películas.
//   - SOLO aditiva:
//       ALTER TABLE entertainment_categories ADD COLUMN rhythm_period TEXT       ('week' en una
//         categoría de Películas semanal; NULL = 'day', todas las de antes, video y lectura);
//       ALTER TABLE entertainment_quotas_history ADD COLUMN rhythm_period TEXT   (período del ritmo de
//         cada período del historial; NULL = 'day' SIEMPRE, no «el de la categoría»);
//   - sin CHECK local (P5, como las migraciones 6, 7, 9 y 10): el repositorio solo escribe 'week' o
//     NULL y el servidor tiene el CHECK (NULL o 'day' / 'week');
//   - con copia física previa (requiresBackup → registro_pre-migracion-v12_<sello>.db);
//   - no borra datos, no renombra ni recrea el .db, sin VACUUM; no rellena valores ni encola nada;
//   - verifica las columnas (TEXT, admiten NULL, sin DEFAULT) y que los conteos de todas las tablas no
//     cambian.
// Par en Supabase: supabase/migrations/20261207000100_ritmo_semanal.sql (se aplica ANTES de instalar
// el APK). Corre dentro de UNA withExclusiveTransactionAsync: si algo falla, queda en v11.

type Db = {
    execAsync(sql: string): Promise<void>;
    runAsync(sql: string, params?: any[]): Promise<{ changes: number; lastInsertRowId: number }>;
    getAllAsync<T = any>(sql: string, params?: any[]): Promise<T[]>;
    getFirstAsync<T = any>(sql: string, params?: any[]): Promise<T | null>;
};

const KEPT_TABLES = [...DOMAIN_TABLES, 'backlog_tags', 'users', 'outbox', 'sync_meta', 'sync_state', '_id_map', '_migration_log'];
const ADDED = ['entertainment_categories.rhythm_period', 'entertainment_quotas_history.rhythm_period'];

const countOf = async (txn: Db, table: string) =>
    (await txn.getFirstAsync<{ n: number }>(`SELECT COUNT(*) AS n FROM ${table}`))!.n;
const columnOf = async (txn: Db, table: string, column: string) =>
    (await txn.getAllAsync<{ name: string; type: string; notnull: number; dflt_value: any }>(`PRAGMA table_info(${table})`)).find((c) => c.name === column) || null;

export async function migration12(txn: Db, log: string[]) {
    const fail = (msg: string): never => { throw new Error(msg); };
    const startedAt = nowIso();
    const before: Record<string, number> = {};
    for (const t of KEPT_TABLES) before[t] = await countOf(txn, t);
    for (const full of ADDED) {
        const [table, column] = full.split('.');
        if (await columnOf(txn, table, column)) fail(`La columna ${full} ya existe.`);
    }
    log.push('chequeos previos OK');

    await txn.execAsync('ALTER TABLE entertainment_categories ADD COLUMN rhythm_period TEXT');
    await txn.execAsync('ALTER TABLE entertainment_quotas_history ADD COLUMN rhythm_period TEXT');
    log.push('columnas rhythm_period (2) agregadas');
    maybeFail('DEV_FAIL_MIGRATION', 'migración 12, tras agregar las columnas y antes de verificar');

    for (const full of ADDED) {
        const [table, column] = full.split('.');
        const col = await columnOf(txn, table, column);
        if (!col) fail(`Verificación: la columna ${full} no quedó creada.`);
        if (String(col!.type).toUpperCase() !== 'TEXT') fail(`Verificación: ${full} debe ser TEXT.`);
        if (col!.notnull || col!.dflt_value !== null) fail(`Verificación: ${full} debe aceptar NULL y no tener DEFAULT.`);
    }
    const after: Record<string, number> = {};
    for (const t of KEPT_TABLES) {
        after[t] = await countOf(txn, t);
        if (after[t] !== before[t]) fail(`Verificación: ${t} tenía ${before[t]} filas y ahora ${after[t]}.`);
    }
    log.push('verificaciones OK');

    await txn.runAsync(
        'INSERT INTO _migration_log (version, created_at, kind, payload) VALUES (?, ?, ?, ?)',
        [12, nowIso(), 'summary', JSON.stringify({ version: 12, startedAt, finishedAt: nowIso(), added: ADDED, before, after })]
    );
    log.push('resumen guardado en _migration_log');
}
