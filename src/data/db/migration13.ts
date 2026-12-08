import { nowIso } from '../clock';
import { maybeFail } from '../../services/devFlags';
import { DOMAIN_TABLES } from './migration3';

// Migración 13 (Fase 7.8a): metadatos externos del título de Pendiente («Buscar en internet»).
//   - SOLO aditiva:
//       ALTER TABLE backlog ADD COLUMN external_source TEXT   ('tvmaze' | 'anilist' | 'openlibrary');
//       ALTER TABLE backlog ADD COLUMN external_id TEXT       (id del título en la fuente);
//       ALTER TABLE backlog ADD COLUMN cover_url TEXT         (URL https de la portada mediana);
//       ALTER TABLE backlog ADD COLUMN release_status TEXT    ('airing' | 'finished');
//     todas NULL en las filas de antes;
//   - sin CHECK local (P7, como las migraciones 6, 7, 9, 10 y 12): valida el repositorio
//     (validarExterno en src/entertainment/externalSearch.ts) y el servidor tiene los CHECK;
//   - con copia física previa (requiresBackup → registro_pre-migracion-v13_<sello>.db);
//   - no borra datos, no renombra ni recrea el .db, sin VACUUM; no rellena valores ni encola nada;
//   - verifica las columnas (TEXT, admiten NULL, sin DEFAULT) y que los conteos de todas las tablas no
//     cambian.
// Par en Supabase: supabase/migrations/20261208000100_metadatos_externos.sql (se aplica ANTES de
// instalar el APK). Corre dentro de UNA withExclusiveTransactionAsync: si algo falla, queda en v12.

type Db = {
    execAsync(sql: string): Promise<void>;
    runAsync(sql: string, params?: any[]): Promise<{ changes: number; lastInsertRowId: number }>;
    getAllAsync<T = any>(sql: string, params?: any[]): Promise<T[]>;
    getFirstAsync<T = any>(sql: string, params?: any[]): Promise<T | null>;
};

const KEPT_TABLES = [...DOMAIN_TABLES, 'backlog_tags', 'users', 'outbox', 'sync_meta', 'sync_state', '_id_map', '_migration_log'];
export const EXTERNAL_COLUMNS = ['external_source', 'external_id', 'cover_url', 'release_status'];
const ADDED = EXTERNAL_COLUMNS.map((c) => `backlog.${c}`);

const countOf = async (txn: Db, table: string) =>
    (await txn.getFirstAsync<{ n: number }>(`SELECT COUNT(*) AS n FROM ${table}`))!.n;
const columnOf = async (txn: Db, table: string, column: string) =>
    (await txn.getAllAsync<{ name: string; type: string; notnull: number; dflt_value: any }>(`PRAGMA table_info(${table})`)).find((c) => c.name === column) || null;

export async function migration13(txn: Db, log: string[]) {
    const fail = (msg: string): never => { throw new Error(msg); };
    const startedAt = nowIso();
    const before: Record<string, number> = {};
    for (const t of KEPT_TABLES) before[t] = await countOf(txn, t);
    for (const full of ADDED) {
        const [table, column] = full.split('.');
        if (await columnOf(txn, table, column)) fail(`La columna ${full} ya existe.`);
    }
    log.push('chequeos previos OK');

    await txn.execAsync('ALTER TABLE backlog ADD COLUMN external_source TEXT');
    await txn.execAsync('ALTER TABLE backlog ADD COLUMN external_id TEXT');
    await txn.execAsync('ALTER TABLE backlog ADD COLUMN cover_url TEXT');
    await txn.execAsync('ALTER TABLE backlog ADD COLUMN release_status TEXT');
    log.push('columnas de metadatos externos (4) agregadas');
    maybeFail('DEV_FAIL_MIGRATION', 'migración 13, tras agregar las columnas y antes de verificar');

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
        [13, nowIso(), 'summary', JSON.stringify({ version: 13, startedAt, finishedAt: nowIso(), added: ADDED, before, after })]
    );
    log.push('resumen guardado en _migration_log');
}
