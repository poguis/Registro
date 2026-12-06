import { nowIso } from '../clock';
import { maybeFail, maybeFailStep } from '../../services/devFlags';

// Migración 11 (Fase 7.7b1): el tipo 'movie' en entertainment_categories.
//
// SQLite no puede cambiar un CHECK con ALTER TABLE: la tabla se reconstruye con el procedimiento
// oficial de 12 pasos (https://www.sqlite.org/lang_altertable.html, «Making Other Kinds Of Table
// Schema Changes»). Es la segunda excepción autorizada a «ninguna migración usa DROP TABLE»
// (DECISIONES.md, Datos locales; aprobada por el usuario el 2026-12-03), SOLO con este procedimiento:
//   - el runner (src/services/migrations.js, `foreignKeysOff`) hace la copia física pre-migracion-v11,
//     pone PRAGMA foreign_keys = OFF (y comprueba que lee 0) ANTES de abrir la transacción exclusiva en
//     la conexión principal, y en un finally vuelve a ON (y comprueba que lee 1). No se usa
//     defer_foreign_keys;
//   - dentro de la transacción, en este orden:
//       a. crea entertainment_categories_new con el esquema IDÉNTICO al vigente (el CREATE TABLE de
//          sqlite_master, con block_size de la migración 10), salvo el CHECK de type, que pasa a
//          IN ('video', 'reading', 'movie');
//       b. copia las filas con la lista explícita de columnas, conservando el rowid;
//       c. DROP TABLE entertainment_categories (con las FK apagadas no toca a las hijas);
//       d. RENAME de la nueva al nombre original (nunca se renombra la vieja);
//       e. recrea los índices y triggers que tenía la tabla (leídos de sqlite_master antes de a);
//       f. PRAGMA foreign_key_check sin filas e integrity_check = ok.
//   - verifica: conteos de TODAS las tablas iguales, las filas de la tabla idénticas una a una (rowid
//     + todas las columnas), sqlite_master normalizado igual salvo el CHECK, foreign_key_check vacío.
//     Cualquier falla lanza: el runner hace ROLLBACK y la BD queda en v10, intacta.
// FK locales hacia entertainment_categories (src/data/db/migration2.ts): entertainment_pauses.category_id
// (:97), entertainment_quotas_history.category_id (:103) y series.category_id (:110), las tres
// REFERENCES entertainment_categories(id) DEFERRABLE INITIALLY DEFERRED, sin ON DELETE ni ON UPDATE.
// Par en Supabase: supabase/migrations/20261203000100_tipo_peliculas.sql (se aplica ANTES del APK).

type Db = {
    execAsync(sql: string): Promise<void>;
    runAsync(sql: string, params?: any[]): Promise<{ changes: number; lastInsertRowId: number }>;
    getAllAsync<T = any>(sql: string, params?: any[]): Promise<T[]>;
    getFirstAsync<T = any>(sql: string, params?: any[]): Promise<T | null>;
};

const TABLE = 'entertainment_categories';
const NEW_TABLE = 'entertainment_categories_new';
export const OLD_CHECK = "CHECK(type IN ('video', 'reading'))";
export const NEW_CHECK = "CHECK(type IN ('video', 'reading', 'movie'))";
const HEADER = /^(\s*)CREATE TABLE\s+"?entertainment_categories"?\s*\(/;

type MasterRow = { type: string; name: string; tbl_name: string; sql: string | null };

const ocurrencias = (texto: string, buscado: string) => texto.split(buscado).length - 1;

// CREATE TABLE con el nombre sin comillas (tras el RENAME, SQLite guarda "entertainment_categories").
export const normalizeTableSql = (sql: string) => sql.replace(HEADER, `$1CREATE TABLE ${TABLE} (`);

// Huella FNV-1a (32 bits) de un texto, para el resumen (la verificación compara las filas completas).
const fnv1a = (texto: string) => {
    let h = 0x811c9dc5;
    for (let i = 0; i < texto.length; i++) { h ^= texto.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
    return h.toString(16).padStart(8, '0');
};

const allTables = async (txn: Db) =>
    (await txn.getAllAsync<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite\\_%' ESCAPE '\\' ORDER BY name")).map((r) => r.name);
const countOf = async (txn: Db, table: string) =>
    (await txn.getFirstAsync<{ n: number }>(`SELECT COUNT(*) AS n FROM "${table}"`))!.n;
// Objetos de sqlite_master de la tabla (la tabla, sus índices —también los automáticos— y triggers),
// sin rootpage, en orden estable.
const masterOf = async (txn: Db): Promise<MasterRow[]> =>
    txn.getAllAsync<MasterRow>('SELECT type, name, tbl_name, sql FROM sqlite_master WHERE tbl_name = ? ORDER BY type, name', [TABLE]);
const rowsOf = async (txn: Db, columns: string[]) =>
    (await txn.getAllAsync<Record<string, any>>(`SELECT rowid AS "__rowid", ${columns.map((c) => `"${c}"`).join(', ')} FROM ${TABLE} ORDER BY rowid`))
        .map((r) => JSON.stringify([r.__rowid, ...columns.map((c) => r[c] === undefined ? null : r[c])]));

export async function migration11(txn: Db, log: string[]) {
    const fail = (msg: string): never => { throw new Error(msg); };
    const startedAt = nowIso();

    // ---- chequeos previos (nada escrito todavía)
    const fk = await txn.getFirstAsync<{ foreign_keys: number }>('PRAGMA foreign_keys');
    if (!fk || Number(fk.foreign_keys) !== 0) fail('Las claves foráneas deben estar apagadas (PRAGMA foreign_keys = 0) antes de reconstruir la tabla.');
    const tablesBefore = await allTables(txn);
    if (!tablesBefore.includes(TABLE)) fail(`No existe la tabla ${TABLE}.`);
    if (tablesBefore.includes(NEW_TABLE)) fail(`Ya existe la tabla ${NEW_TABLE}.`);
    const countsBefore: Record<string, number> = {};
    for (const t of tablesBefore) countsBefore[t] = await countOf(txn, t);
    const masterBefore = await masterOf(txn);
    const tableRow = masterBefore.find((m) => m.type === 'table' && m.name === TABLE);
    if (!tableRow || !tableRow.sql) fail(`Sin el CREATE TABLE de ${TABLE} en sqlite_master.`);
    const sqlBefore = tableRow!.sql as string;
    if (!HEADER.test(sqlBefore)) fail(`El CREATE TABLE de ${TABLE} no tiene la forma esperada.`);
    if (ocurrencias(sqlBefore, OLD_CHECK) !== 1) fail(`El CHECK de type de ${TABLE} no es el esperado (debe aparecer una sola vez: ${OLD_CHECK}).`);
    if (ocurrencias(sqlBefore, 'movie') !== 0) fail(`El CREATE TABLE de ${TABLE} ya menciona 'movie'.`);
    // Índices y triggers propios (con SQL; los automáticos los crea SQLite solo).
    const extras = masterBefore.filter((m) => (m.type === 'index' || m.type === 'trigger') && m.sql);
    const columns = (await txn.getAllAsync<{ name: string }>(`PRAGMA table_info(${TABLE})`)).map((c) => c.name);
    const rowsBefore = await rowsOf(txn, columns);
    const fkBefore = await txn.getAllAsync('PRAGMA foreign_key_check');
    if (fkBefore.length) fail(`La BD ya tenía ${fkBefore.length} violación(es) de clave foránea; no se modificó nada.`);
    log.push('chequeos previos OK');

    // ---- a. tabla nueva con el esquema idéntico salvo el CHECK
    const sqlNew = sqlBefore.replace(HEADER, `$1CREATE TABLE ${NEW_TABLE} (`).replace(OLD_CHECK, NEW_CHECK);
    await txn.execAsync(sqlNew);
    log.push(`a. ${NEW_TABLE} creada`);
    maybeFailStep('DEV_FAIL_MIGRATION11_STEP', 'a', 'migración 11, paso a (tabla nueva creada)');

    // ---- b. copia con la lista explícita de columnas y el rowid
    const lista = columns.map((c) => `"${c}"`).join(', ');
    await txn.execAsync(`INSERT INTO ${NEW_TABLE} (rowid, ${lista}) SELECT rowid, ${lista} FROM ${TABLE}`);
    const copiadas = await countOf(txn, NEW_TABLE);
    if (copiadas !== countsBefore[TABLE]) fail(`Paso b: se copiaron ${copiadas} filas de ${countsBefore[TABLE]}.`);
    log.push(`b. ${copiadas} filas copiadas`);
    maybeFailStep('DEV_FAIL_MIGRATION11_STEP', 'b', 'migración 11, paso b (filas copiadas)');

    // ---- c. la tabla vieja fuera (FK apagadas: las hijas no se tocan)
    await txn.execAsync(`DROP TABLE ${TABLE}`);
    log.push(`c. ${TABLE} (vieja) eliminada`);
    maybeFailStep('DEV_FAIL_MIGRATION11_STEP', 'c', 'migración 11, paso c (tabla vieja eliminada)');

    // ---- d. la nueva toma el nombre original
    await txn.execAsync(`ALTER TABLE ${NEW_TABLE} RENAME TO ${TABLE}`);
    log.push(`d. ${NEW_TABLE} renombrada a ${TABLE}`);
    maybeFailStep('DEV_FAIL_MIGRATION11_STEP', 'd', 'migración 11, paso d (tabla renombrada)');

    // ---- e. índices y triggers
    for (const m of extras) await txn.execAsync(m.sql as string);
    log.push(`e. ${extras.length} índice(s)/trigger(s) recreados`);
    maybeFailStep('DEV_FAIL_MIGRATION11_STEP', 'e', 'migración 11, paso e (índices recreados)');

    // ---- f. claves foráneas e integridad antes del COMMIT
    const fkAfter = await txn.getAllAsync('PRAGMA foreign_key_check');
    if (fkAfter.length) fail(`Paso f: ${fkAfter.length} violación(es) de clave foránea.`);
    const integrity = await txn.getAllAsync<{ integrity_check: string }>('PRAGMA integrity_check');
    if (integrity.length !== 1 || integrity[0].integrity_check !== 'ok') fail('Paso f: integrity_check no dio ok.');
    log.push('f. foreign_key_check vacío e integrity_check ok');
    maybeFailStep('DEV_FAIL_MIGRATION11_STEP', 'f', 'migración 11, paso f (comprobaciones hechas)');
    maybeFail('DEV_FAIL_MIGRATION', 'migración 11, tras reconstruir la tabla y antes de verificar');

    // ---- verificaciones
    const tablesAfter = await allTables(txn);
    if (JSON.stringify(tablesAfter) !== JSON.stringify(tablesBefore)) fail('Verificación: la lista de tablas cambió.');
    const countsAfter: Record<string, number> = {};
    for (const t of tablesAfter) {
        countsAfter[t] = await countOf(txn, t);
        if (countsAfter[t] !== countsBefore[t]) fail(`Verificación: ${t} tenía ${countsBefore[t]} filas y ahora ${countsAfter[t]}.`);
    }
    const columnsAfter = (await txn.getAllAsync<{ name: string }>(`PRAGMA table_info(${TABLE})`)).map((c) => c.name);
    if (JSON.stringify(columnsAfter) !== JSON.stringify(columns)) fail('Verificación: las columnas cambiaron.');
    const rowsAfter = await rowsOf(txn, columns);
    if (rowsAfter.length !== rowsBefore.length || rowsAfter.some((r, i) => r !== rowsBefore[i])) fail('Verificación: las filas de la tabla no son idénticas (rowid y columnas).');
    const masterAfter = await masterOf(txn);
    const norm = (rows: MasterRow[], cambiarCheck: boolean) => rows.map((m) => ({
        type: m.type, name: m.name, tbl_name: m.tbl_name,
        sql: m.type === 'table' && m.sql ? (cambiarCheck ? normalizeTableSql(m.sql).replace(NEW_CHECK, OLD_CHECK) : normalizeTableSql(m.sql)) : m.sql,
    }));
    const tablaNueva = masterAfter.find((m) => m.type === 'table' && m.name === TABLE);
    if (!tablaNueva || !tablaNueva.sql || ocurrencias(tablaNueva.sql, NEW_CHECK) !== 1 || ocurrencias(tablaNueva.sql, OLD_CHECK) !== 0) fail('Verificación: el CHECK nuevo no quedó en la tabla.');
    if (JSON.stringify(norm(masterAfter, true)) !== JSON.stringify(norm(masterBefore, false))) fail('Verificación: sqlite_master cambió en algo más que el CHECK.');
    const fkFinal = await txn.getAllAsync('PRAGMA foreign_key_check');
    if (fkFinal.length) fail(`Verificación: ${fkFinal.length} violación(es) de clave foránea.`);
    log.push('verificaciones OK');

    await txn.runAsync(
        'INSERT INTO _migration_log (version, created_at, kind, payload) VALUES (?, ?, ?, ?)',
        [11, nowIso(), 'summary', JSON.stringify({
            version: 11, startedAt, finishedAt: nowIso(), table: TABLE, check: NEW_CHECK,
            rows: rowsAfter.length, rowsHash: fnv1a(rowsAfter.join('\n')), indexes: extras.map((m) => m.name),
            before: countsBefore, after: countsAfter,
        })]
    );
    log.push('resumen guardado en _migration_log');
}
