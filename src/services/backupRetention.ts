// Retención de la carpeta respaldos/ (Fase 6.7). Función PURA: sin React, sin SQLite y sin
// sistema de archivos; recibe el listado y las reglas y devuelve qué conservar y qué borrar, con el
// motivo de cada archivo. El ejecutor (backupCleanup.js) verifica las contraseñas y borra.
//
// Solo reconoce estos nombres (el sufijo -N lo añade backup.js si dos sellos coinciden):
//   registro_respaldo_YYYYMMDD-HHMMSS[-N].(db|json)       respaldo manual ("Respaldar datos"); .db + .json = par
//   registro_pre-migracion-vN_YYYYMMDD-HHMMSS[-N].db      copia previa a una migración
//   registro_pre-vinculacion_YYYYMMDD-HHMMSS[-N].db       copia previa a vincular la cuenta
// Cualquier otro nombre (incluida la BD principal o archivos -journal/-wal/-shm) se CONSERVA y se
// informa como desconocido.
//
// Reglas, en este orden:
//   1. Un par de respaldo con algún archivo con la contraseña antigua se borra ENTERO y no ocupa
//      ninguno de los puestos (DECISIONES.md, 6.7, regla 3: nunca se conserva una copia con la contraseña).
//   1b. (7.5c, G3, decisión del usuario que cambia la regla de la 6.7) Un sello INCOMPLETO (un solo
//      archivo: solo .db o solo .json), no protegido y más viejo que el par completo más reciente,
//      se borra SIN abrirlo (no entra en `keep`, así que el ejecutor nunca lo verifica) y no ocupa
//      puesto. Un sello incompleto más nuevo que el último par completo sigue como antes.
//   2. De los pares restantes se conservan los `keepBackups` más recientes (por sello y sufijo); los
//      pares protegidos (el respaldo recién creado) se conservan siempre.
//   3. De las copias pre-migración sin contraseña se conserva la más reciente.
//   4. Todo lo demás que coincida con los patrones (respaldos viejos, pre-migraciones viejas,
//      pre-vinculación, copias con contraseña) se borra.

export type BackupFile = { name: string; size: number; modifiedAt?: string | null };
export type RetentionItem = { name: string; size: number; reason: string };
export type RetentionPlan = { keep: RetentionItem[]; remove: RetentionItem[]; unknown: RetentionItem[] };
export type RetentionOptions = {
    keepBackups?: number;
    passwordFiles?: Iterable<string>;
    protectKeys?: Iterable<string>; // claves de par ("YYYYMMDD-HHMMSS" o "YYYYMMDD-HHMMSS-N") que nunca se borran
};

export const RE_BACKUP = /^registro_respaldo_(\d{8}-\d{6})(?:-(\d+))?\.(db|json)$/;
export const RE_PRE_MIGRATION = /^registro_pre-migracion-v(\d+)_(\d{8}-\d{6})(?:-(\d+))?\.db$/;
export const RE_PRE_LINK = /^registro_pre-vinculacion_(\d{8}-\d{6})(?:-(\d+))?\.db$/;

export const isKnownBackupName = (name: string) => RE_BACKUP.test(name) || RE_PRE_MIGRATION.test(name) || RE_PRE_LINK.test(name);

// Clave de par de un respaldo manual: sello + sufijo (si lo hay).
export function backupPairKey(name: string): string | null {
    const m = RE_BACKUP.exec(name);
    return m ? (m[2] ? `${m[1]}-${m[2]}` : m[1]) : null;
}
// Sello (YYYYMMDD-HHMMSS) de cualquier nombre reconocido.
export function stampOf(name: string): string | null {
    let m = RE_BACKUP.exec(name);
    if (m) return m[1];
    m = RE_PRE_MIGRATION.exec(name);
    if (m) return m[2];
    m = RE_PRE_LINK.exec(name);
    return m ? m[1] : null;
}

// Ruta segura para borrar (6.7; en este módulo puro desde la 7.5c para que backup.js la use sin una
// importación circular): nombre reconocido, sin separadores ni "..", dentro de respaldos/ y distinta
// de la BD principal. Devuelve la ruta sin "file://" o null.
const SAFE_NAME = /^[A-Za-z0-9._-]+$/;
const stripUri = (p: string) => p.replace(/^file:\/\//, '');
const dirOf = (p: string) => p.substring(0, p.lastIndexOf('/'));
export function safeBackupPath(dirPath: string, databasePath: string, name: unknown): string | null {
    if (typeof name !== 'string' || !SAFE_NAME.test(name) || name.includes('..') || !isKnownBackupName(name)) return null;
    const dir = stripUri(dirPath).replace(/\/+$/, '');
    if (!dir.endsWith('/respaldos')) return null;
    const full = `${dir}/${name}`;
    if (full === stripUri(databasePath)) return null;
    if (dirOf(full) !== dir) return null;
    return full;
}

// Orden: sello, luego sufijo numérico (sin sufijo = 0).
const orderKey = (stamp: string, suffix: string | undefined) => `${stamp}#${String(Number(suffix || 0)).padStart(6, '0')}`;

export function planRetention(files: BackupFile[], opts: RetentionOptions = {}): RetentionPlan {
    const keepBackups = opts.keepBackups ?? 10;
    const pw = new Set(opts.passwordFiles ?? []);
    const protect = new Set(opts.protectKeys ?? []);
    const plan: RetentionPlan = { keep: [], remove: [], unknown: [] };
    const item = (f: BackupFile, reason: string): RetentionItem => ({ name: f.name, size: f.size, reason });

    // Pares de respaldo manual.
    const pairs = new Map<string, { order: string; files: BackupFile[] }>();
    const preMigrations: { f: BackupFile; order: string }[] = [];
    for (const f of files) {
        const b = RE_BACKUP.exec(f.name);
        if (b) {
            const key = b[2] ? `${b[1]}-${b[2]}` : b[1];
            const p = pairs.get(key) ?? { order: orderKey(b[1], b[2]), files: [] };
            p.files.push(f);
            pairs.set(key, p);
            continue;
        }
        const m = RE_PRE_MIGRATION.exec(f.name);
        if (m) {
            preMigrations.push({ f, order: `${orderKey(m[2], m[3])}#v${m[1].padStart(4, '0')}` });
            continue;
        }
        if (RE_PRE_LINK.test(f.name)) {
            plan.remove.push(item(f, pw.has(f.name) ? 'contiene la contraseña antigua' : 'copia pre-vinculación (no se conserva)'));
            continue;
        }
        plan.unknown.push(item(f, 'nombre desconocido: se conserva'));
    }

    // 1–2. Respaldos manuales.
    let clean: [string, { order: string; files: BackupFile[] }][] = [];
    for (const [key, p] of pairs) {
        if (p.files.some((f) => pw.has(f.name))) {
            for (const f of p.files) plan.remove.push(item(f, pw.has(f.name) ? 'contiene la contraseña antigua' : 'par de una copia con la contraseña antigua'));
        } else {
            clean.push([key, p]);
        }
    }
    // 1b. Sellos incompletos más viejos que el par completo (sin contraseña) más reciente.
    const isComplete = (p: { files: BackupFile[] }) => new Set(p.files.map((f) => f.name.split('.').pop())).size === 2;
    const newestComplete = clean.filter(([, p]) => isComplete(p)).map(([, p]) => p.order).sort().pop() ?? null;
    if (newestComplete) {
        clean = clean.filter(([key, p]) => {
            if (isComplete(p) || protect.has(key) || p.order >= newestComplete) return true;
            for (const f of p.files) plan.remove.push(item(f, 'respaldo incompleto, más viejo que el último par completo (no se abre)'));
            return false;
        });
    }
    clean.sort((a, b) => (a[1].order < b[1].order ? 1 : a[1].order > b[1].order ? -1 : 0));
    const kept = new Set(clean.slice(0, keepBackups).map(([key]) => key));
    for (const key of protect) if (pairs.has(key) && clean.some(([k]) => k === key)) kept.add(key);
    for (const [key, p] of clean) {
        for (const f of p.files) {
            if (protect.has(key)) plan.keep.push(item(f, 'respaldo recién creado (protegido)'));
            else if (kept.has(key)) plan.keep.push(item(f, `entre los ${keepBackups} respaldos más recientes`));
            else plan.remove.push(item(f, `respaldo fuera de los ${keepBackups} más recientes`));
        }
    }

    // 3. Copias pre-migración.
    const cleanPre = preMigrations.filter((p) => !pw.has(p.f.name)).sort((a, b) => (a.order < b.order ? 1 : a.order > b.order ? -1 : 0));
    const keepPre = cleanPre.length ? cleanPre[0].f.name : null;
    for (const p of preMigrations) {
        if (pw.has(p.f.name)) plan.remove.push(item(p.f, 'contiene la contraseña antigua'));
        else if (p.f.name === keepPre) plan.keep.push(item(p.f, 'copia pre-migración más reciente'));
        else plan.remove.push(item(p.f, 'copia pre-migración no más reciente'));
    }
    return plan;
}
