// Sustituto mínimo de expo-sqlite sobre node:sqlite, SOLO para probar en PC el
// código real de src/services (migrations.js, db.js). Implementa únicamente la
// parte de la API que ese código usa. No se empaqueta en la app.
import { DatabaseSync } from 'node:sqlite';

const normalizeParams = (params) => {
    if (params.length === 1 && Array.isArray(params[0])) return params[0];
    if (params.length === 1 && params[0] && typeof params[0] === 'object') return [params[0]];
    return params;
};
const plain = (row) => (row ? Object.fromEntries(Object.entries(row)) : null);

// Ruta del archivo que abrirá openDatabaseAsync (la fija cada prueba).
let currentPath = ':memory:';
export const __setDatabasePath = (path) => { currentPath = path; };

// Ganchos de prueba (7.5c), inactivos por defecto: si una prueba define
//   globalThis.__sqliteHook({ op, sql, path, db }) → se espera antes de cada operación (puede lanzar,
//     demorar o escribir un archivo parcial, p. ej. un VACUUM INTO que falla a mitad);
//   globalThis.__sqliteOpenHook(path) → se espera antes de abrir una copia con `directory` (puede no
//     terminar nunca: apertura colgada).
// Sin ganchos no hay ningún await extra: el comportamiento es idéntico al de antes.
const hook = (op, sql, self) => (globalThis.__sqliteHook ? globalThis.__sqliteHook({ op, sql, path: self.databasePath, db: self._db }) : null);

class ShimDatabase {
    constructor(path) {
        this.databasePath = path;
        // expo-sqlite no activa foreign keys por defecto; node:sqlite sí. Igualamos a expo.
        this._db = new DatabaseSync(path, { enableForeignKeyConstraints: false });
    }
    async execAsync(sql) { const h = hook('exec', sql, this); if (h) await h; this._db.exec(sql); }
    async runAsync(sql, ...params) {
        const h = hook('run', sql, this); if (h) await h;
        const r = this._db.prepare(sql).run(...normalizeParams(params));
        return { lastInsertRowId: Number(r.lastInsertRowid), changes: Number(r.changes) };
    }
    async getFirstAsync(sql, ...params) {
        const h = hook('first', sql, this); if (h) await h;
        return plain(this._db.prepare(sql).get(...normalizeParams(params)));
    }
    async getAllAsync(sql, ...params) {
        const h = hook('all', sql, this); if (h) await h;
        return this._db.prepare(sql).all(...normalizeParams(params)).map(plain);
    }
    async withTransactionAsync(task) {
        this._db.exec('BEGIN');
        try {
            await task();
            this._db.exec('COMMIT');
        } catch (error) {
            this._db.exec('ROLLBACK');
            throw error;
        }
    }
    async withExclusiveTransactionAsync(task) {
        this._db.exec('BEGIN EXCLUSIVE');
        try {
            await task(this);
            this._db.exec('COMMIT');
        } catch (error) {
            this._db.exec('ROLLBACK');
            throw error;
        }
    }
    async closeAsync() { this._db.close(); }
}

// Con `directory` (tercer argumento, como expo-sqlite), abre `directory/nombre`; si no, la ruta fijada
// por la prueba. Lo usa la limpieza de respaldos/ (Fase 6.7) para verificar copias.
// __openLog registra las rutas abiertas con `directory` (las pruebas comprueban qué copias se abrieron).
export const __openLog = [];
export const openDatabaseAsync = async (name, _options, directory) => {
    if (!directory) return new ShimDatabase(currentPath);
    const path = `${String(directory).replace(/^file:\/\//, '').replace(/\/+$/, '')}/${name}`;
    __openLog.push(path);
    if (globalThis.__sqliteOpenHook) await globalThis.__sqliteOpenHook(path);
    return new ShimDatabase(path);
};
