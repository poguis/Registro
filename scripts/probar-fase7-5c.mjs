// Pruebas de la Fase 7.5c: respaldos robustos (B3 + B4). Decisiones G1–G6 del plan aprobado, con
// sus ajustes: el busy_timeout de la conexión principal (ajuste 1), el techo de ~20 s de la espera de
// la limpieza antes de compartir (ajuste 2) y el orden de los bloqueos (ajuste 3).
//
// Tablas esperadas ESCRITAS A MANO desde las decisiones. Código real de src/ sobre node:sqlite (shims
// de scripts/lib) y PGlite como servidor; archivos sintéticos en un temporal del sistema. De los
// respaldos reales solo se lee `meta.backupDirFiles` (nombres, tamaños y fechas) de los dos respaldos
// de control de la 7.5b2b. Nunca toca un proyecto remoto ni imprime filas.
//
// Secciones:
//   1. G3: sellos incompletos en planRetention y en el ejecutor (inventarios reales de control)
//   2. G2: respaldo que falla a mitad (JSON, JSON a medias, VACUUM parcial, borrado que falla)
//   3. G4: busy_timeout (dos conexiones reales), la cola retenida frente a la sync, pantalla de error
//   4. G1: orden, marca pendiente, puesta al día y techo de la espera
//   5. G5: tiempo límite, marca de inicio, bloqueo y conexión colgada
//   6. ajuste 3: orden de los bloqueos (estática y de ejecución)
//   7. G6: guarda con useRef y textos del botón; App.js; versión
//
// Uso: node scripts/probar-fase7-5c.mjs   (unos 30 s: la prueba de apertura colgada espera el tiempo
// límite real de 10 s)
import { extraer, instanciar } from './lib/extraer-pantalla.mjs';
import './lib/test-hooks.mjs';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync, readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { Worker } from 'node:worker_threads';

const { createServer, createDevices } = await import('./lib/sync-devices.mjs');
const { __setDatabasePath, __openLog } = await import('./lib/expo-sqlite-shim.mjs');
const { planRetention, safeBackupPath } = await import('../src/services/backupRetention.ts');
const { cleanupBackupDir } = await import('../src/services/backupCleanup.js');
const backup = await import('../src/services/backup.js');
const bloqueo = await import('../src/services/bloqueoRespaldos.js');
const { crearPuestaAlDia } = await import('../src/services/puestaAlDiaRespaldos.js');
const { setConnection } = await import('../src/data/db/connection.ts');
const { createSyncRunner } = await import('../src/sync/runner.ts');
const { DEFAULT_SYNC_CONFIG } = await import('../src/sync/config.ts');
const textos = backup;

// Silencio con contador: aquí varias operaciones silenciadas corren a la vez (respaldo + sync…), y un
// quiet simple que guarda y restaura console.log las dejaría silenciadas para siempre.
const real = { log: console.log, error: console.error };
let silencios = 0;
const quiet = async (fn) => {
    if (silencios++ === 0) { console.log = () => {}; console.error = () => {}; }
    try { return await fn(); } finally { if (--silencios === 0) { console.log = real.log; console.error = real.error; } }
};

let fallas = 0, total = 0;
const check = (nombre, ok, detalle = '') => {
    total++;
    real.log(`${ok ? 'OK  ' : 'FALLA'} ${nombre}${!ok && detalle ? ` — ${detalle}` : ''}`);
    if (!ok) fallas++;
};
const igual = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const section = (t) => real.log(`\n=== ${t}`);
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
const leer = (p) => readFileSync(p, 'utf8');

const WORK = mkdtempSync(join(tmpdir(), 'registro-7-5c-')).replace(/\\/g, '/');
const dir = (p) => { const d = `${WORK}/${p}`; mkdirSync(d, { recursive: true }); return d; };
const listar = (d) => readdirSync(d).sort();
const huellas = (d) => Object.fromEntries(listar(d).map((n) => [n, createHash('sha256').update(readFileSync(`${d}/${n}`)).digest('hex')]));

function makeDb(path, { password = false, userVersion = 8 } = {}) {
    rmSync(path, { force: true });
    const d = new DatabaseSync(path);
    d.exec(`CREATE TABLE users (id TEXT, username TEXT${password ? ', password TEXT' : ''})`);
    if (password) d.prepare('INSERT INTO users VALUES (?, ?, ?)').run('u', 'prueba', 'secreta');
    else d.prepare('INSERT INTO users VALUES (?, ?)').run('u', 'prueba');
    d.exec(`PRAGMA user_version = ${userVersion}`);
    d.close();
}
const makeJson = (path) => writeFileSync(path, JSON.stringify({ meta: { formatVersion: 2 }, data: { users: [{ id: 'u' }] } }));
const R = (s, e) => `registro_respaldo_${s}.${e}`;
const pares = (stamps) => stamps.flatMap((s) => [{ name: R(s, 'db'), size: 10 }, { name: R(s, 'json'), size: 10 }]);
const nombres = (xs) => xs.map((f) => f.name).sort();
const S = (n) => `202611${String(n).padStart(2, '0')}-120000`; // sellos sintéticos ordenados

// Una "app" sintética: carpeta con la BD (sqlite real) y respaldos/.
function appDir(nombre) {
    const base = dir(nombre);
    const path = `${base}/app_registro_v3.db`;
    const d = new DatabaseSync(path);
    d.exec('CREATE TABLE IF NOT EXISTS notas (id TEXT, texto TEXT)');
    d.prepare('INSERT INTO notas VALUES (?, ?)').run('n1', 'sintética');
    d.close();
    const rd = dir(`${nombre}/respaldos`);
    return { base, path, rd };
}

// =========================================================================== 1. G3
section('1. G3: sellos incompletos (más viejos que el último par completo → se borran sin abrir y sin puesto)');
{
    // 10 pares completos (sellos 01..10) + un .db suelto a mitad (entre 05 y 06).
    const diez = Array.from({ length: 10 }, (_, i) => S(i + 1));
    const suelto = '20261105-180000';
    const p = planRetention([...pares(diez), { name: R(suelto, 'db'), size: 10 }]);
    check('G3: un .db suelto más viejo que el último par completo se borra sin puesto (los 10 pares completos se conservan; antes salía el par 01)',
        igual(nombres(p.keep), nombres(pares(diez))) && igual(nombres(p.remove), [R(suelto, 'db')]) && /incompleto/.test(p.remove[0].reason),
        `keep ${p.keep.length}, remove ${nombres(p.remove)}`);

    // El mismo caso en el ejecutor real: el suelto no se abre y se borra; ningún par se toca.
    const { path, rd } = appDir('g3-exec');
    for (const s of diez) { makeDb(`${rd}/${R(s, 'db')}`); makeJson(`${rd}/${R(s, 'json')}`); }
    makeDb(`${rd}/${R(suelto, 'db')}`);
    __openLog.length = 0;
    const sum = await quiet(() => cleanupBackupDir({ databasePath: path }));
    check('G3 en el ejecutor: el suelto se borra SIN abrirse (fuera de __openLog) y los 10 pares quedan',
        !listar(rd).includes(R(suelto, 'db')) && listar(rd).length === 20 && !__openLog.some((x) => x.endsWith(R(suelto, 'db'))) && sum.deleted === 1,
        `${listar(rd).length} archivos, abiertos ${__openLog.length}, borrados ${sum.deleted}`);

    // Suelto MÁS NUEVO que el último par completo: como hoy (ocupa puesto).
    const nuevo = planRetention([...pares(diez), { name: R(S(11), 'db'), size: 10 }]);
    check('G3: un suelto más nuevo que el último par completo se conserva como hoy (ocupa puesto: sale el par 01)',
        nuevo.keep.some((f) => f.name === R(S(11), 'db')) && igual(nombres(nuevo.remove), nombres(pares([S(1)]))));

    // Suelto .json más viejo: igual que el .db.
    const sj = planRetention([...pares(diez), { name: R(suelto, 'json'), size: 10 }]);
    check('G3: un .json suelto más viejo también se borra sin puesto', igual(nombres(sj.remove), [R(suelto, 'json')]) && sj.keep.length === 20);

    // Protegido (aunque sea viejo e incompleto): se conserva.
    const pr = planRetention([...pares(diez), { name: R(suelto, 'db'), size: 10 }], { protectKeys: [suelto] });
    check('G3: un sello incompleto protegido se conserva (nunca se borra el recién creado)',
        pr.keep.some((f) => f.name === R(suelto, 'db')) && !pr.remove.some((f) => f.name === R(suelto, 'db')));

    // Con contraseña: nunca se conserva (aunque sea el más nuevo); y un par completo con contraseña no
    // cuenta como "último par completo" (con referencia 10, el suelto 055 sale por G3).
    const pw = planRetention([...pares(diez), ...pares([S(12)]), { name: R(S(11), 'db'), size: 10 }, { name: R(suelto, 'db'), size: 10 }],
        { passwordFiles: [R(S(11), 'db'), R(S(12), 'json')] });
    check('G3 + contraseña: el suelto con contraseña y el par con contraseña se borran; el suelto viejo sale por G3',
        pw.remove.some((f) => f.name === R(S(11), 'db') && /contraseña/.test(f.reason))
        && pw.remove.filter((f) => f.name.includes(S(12))).length === 2
        && pw.remove.some((f) => f.name === R(suelto, 'db') && /incompleto/.test(f.reason)) && pw.keep.length === 20);

    // Desconocidos: se conservan siempre.
    const desc = [{ name: 'app_registro_v3.db', size: 1 }, { name: 'nota.txt', size: 1 }, { name: `${R(suelto, 'db')}-journal`, size: 1 }];
    const du = planRetention([...pares(diez), { name: R(suelto, 'db'), size: 10 }, ...desc]);
    check('G3: los nombres desconocidos se conservan e informan', du.unknown.length === 3 && !du.remove.some((f) => desc.some((x) => x.name === f.name)));

    // Inventario real del respaldo de control de producción (solo nombres de meta.backupDirFiles).
    const prodInv = JSON.parse(leer('.local-data/fase7-5b2b/prod/control/registro_respaldo_20261128-161438.json')).meta.backupDirFiles;
    const prodPlan = planRetention(prodInv, { protectKeys: ['20261128-161438'] });
    const PROD_KEEP = [
        'registro_pre-migracion-v8_20261125-211936.db',
        ...['20261125-211157', '20261125-211946', '20261128-075431', '20261128-075437', '20261128-080451', '20261128-080725',
            '20261128-125704', '20261128-130215', '20261128-161424'].flatMap((s) => [R(s, 'db'), R(s, 'json')]),
        R('20261128-161438', 'db'),
    ].sort();
    check('inventario real del control de producción (21 archivos): sale SOLO 20261128-080720.db, sin abrir; quedan los 20 escritos a mano',
        prodInv.length === 21 && igual(nombres(prodPlan.remove), [R('20261128-080720', 'db')]) && igual(nombres(prodPlan.keep), PROD_KEEP)
        && /incompleto/.test(prodPlan.remove[0].reason),
        `remove ${nombres(prodPlan.remove)}; keep ${prodPlan.keep.length}`);

    // Inventario real del control de Registro Dev (24): sale 183528.db por G3 y 3 pares por antigüedad
    // (los 3 sueltos de las 15:58:36–50 son más nuevos que el último par completo 155830: ocupan puesto).
    const devInv = JSON.parse(leer('.local-data/fase7-5b2b/dev/control/registro_respaldo_20261128-155925.json')).meta.backupDirFiles;
    const devPlan = planRetention(devInv, { protectKeys: ['20261128-155925'] });
    const DEV_REMOVE = [R('20261120-183528', 'db'), ...['20261111-201427', '20261120-183530', '20261123-200143'].flatMap((s) => [R(s, 'db'), R(s, 'json')])].sort();
    check('inventario real del control de Dev (24): sale 20261120-183528.db por G3 (incompleto) y los 3 pares más viejos por antigüedad',
        devInv.length === 24 && igual(nombres(devPlan.remove), DEV_REMOVE)
        && devPlan.remove.find((f) => f.name === R('20261120-183528', 'db')).reason.includes('incompleto') && devPlan.keep.length === 17,
        `remove ${nombres(devPlan.remove)}; keep ${devPlan.keep.length}`);
}

// =========================================================================== 2. G2
section('2. G2: respaldo que falla a mitad → se borran solo los archivos de ese intento y llega el error original');
{
    const { path, rd } = appDir('g2');
    // Archivos ajenos que nunca se tocan: un par viejo, un .json suelto y un desconocido.
    makeDb(`${rd}/${R(S(1), 'db')}`); makeJson(`${rd}/${R(S(1), 'json')}`);
    makeJson(`${rd}/${R(S(2), 'json')}`);
    writeFileSync(`${rd}/nota.txt`, 'ajeno');
    const antes = huellas(rd);
    __setDatabasePath(path);
    setConnection(null);

    // a) Falla el JSON (lectura de una tabla).
    globalThis.__sqliteHook = ({ op, sql }) => { if (op === 'all' && sql.startsWith('SELECT * FROM "')) throw new Error('fallo forzado del JSON'); };
    let err = null;
    try { await quiet(() => backup.createBackup()); } catch (e) { err = e; }
    globalThis.__sqliteHook = null;
    check('G2: falla el JSON → la copia .db recién creada se borra, llega el error original y los demás archivos quedan idénticos',
        err && err.message === 'fallo forzado del JSON' && igual(huellas(rd), antes), err ? err.message : 'no lanzó');

    // b) JSON a medias (creado y sin escribir).
    globalThis.__fsStubWriteFails = (uri) => /registro_respaldo_.*\.json$/.test(uri);
    err = null;
    try { await quiet(() => backup.createBackup()); } catch (e) { err = e; }
    globalThis.__fsStubWriteFails = null;
    check('G2/P4: JSON a medias → se borran el .json vacío y el .db de ese intento; error original; nada más cambia',
        err && err.message === 'escritura simulada que falla' && igual(huellas(rd), antes), err ? err.message : 'no lanzó');

    // c) VACUUM INTO que falla dejando una copia parcial.
    globalThis.__sqliteHook = ({ op, sql }) => {
        if (op === 'exec' && sql.startsWith('VACUUM INTO')) {
            writeFileSync(sql.match(/'(.*)'/)[1], 'parcial');
            throw new Error('fallo forzado del VACUUM');
        }
    };
    err = null;
    try { await quiet(() => backup.createBackup()); } catch (e) { err = e; }
    globalThis.__sqliteHook = null;
    check('G2/P4: VACUUM que falla con copia parcial → la copia parcial se borra y llega el error original',
        err && err.message === 'fallo forzado del VACUUM' && igual(huellas(rd), antes), err ? err.message : 'no lanzó');

    // d) Falla el JSON y además falla el borrado: el error que llega sigue siendo el original.
    globalThis.__sqliteHook = ({ op, sql }) => { if (op === 'all' && sql.startsWith('SELECT * FROM "')) throw new Error('fallo forzado del JSON'); };
    globalThis.__fsStubDeleteFails = (uri) => /registro_respaldo_.*\.db$/.test(uri);
    err = null;
    try { await quiet(() => backup.createBackup()); } catch (e) { err = e; }
    globalThis.__sqliteHook = null;
    globalThis.__fsStubDeleteFails = null;
    const quedo = listar(rd).filter((n) => !Object.hasOwn(antes, n));
    check('G2: si el borrado también falla, NO oculta el error original (queda anotado en cleanupErrors)',
        err && err.message === 'fallo forzado del JSON' && Array.isArray(err.cleanupErrors) && err.cleanupErrors.length === 1 && quedo.length === 1,
        err ? `${err.message} / ${JSON.stringify(err.cleanupErrors)}` : 'no lanzó');
    for (const n of quedo) rmSync(`${rd}/${n}`);

    // e) Guardas (las de la 6.7, ahora en backupRetention.ts): nunca la BD principal ni nombres ajenos.
    const db = `${WORK}/x/app_registro_v3.db`, r2 = `${WORK}/x/respaldos`;
    const malas = ['app_registro_v3.db', '../app_registro_v3.db', 'sub/registro_respaldo_20261110-211539.db', 'nota.txt', '', null];
    check('G2: guarda de rutas → null para la BD principal, "..", subcarpetas, ajenos y fuera de respaldos/; ruta exacta para un respaldo',
        malas.every((n) => safeBackupPath(r2, db, n) === null) && safeBackupPath(`${WORK}/x`, db, R(S(1), 'db')) === null
        && safeBackupPath(r2, db, R(S(1), 'db')) === `${r2}/${R(S(1), 'db')}`);
}

// =========================================================================== 3. G4
section('3. G4: busy_timeout, la cola retenida frente a la sync y la pantalla de error');
// Un hilo aparte toma un bloqueo real de SQLite (modo de diario clásico), avisa, lo sostiene ~400 ms y lo suelta.
function tomarBloqueo(file, modo) {
    const codigo = `
        const { parentPort, workerData } = require('node:worker_threads');
        const { DatabaseSync } = require('node:sqlite');
        const d = new DatabaseSync(workerData.file);
        if (workerData.modo === 'lectura') { d.exec('BEGIN'); d.prepare('SELECT COUNT(*) n FROM t').get(); }
        else { d.exec('BEGIN EXCLUSIVE'); d.prepare('INSERT INTO t VALUES (99)').run(); }
        parentPort.postMessage('tomado');
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 400);
        d.exec('COMMIT'); d.close();
        parentPort.postMessage('suelto');`;
    const w = new Worker(codigo, { eval: true, workerData: { file, modo } });
    const tomado = new Promise((r) => w.on('message', (m) => { if (m === 'tomado') r(); }));
    const terminado = new Promise((r) => w.on('exit', r));
    return { tomado, terminado };
}
async function intento(modo, busyMs) {
    const file = `${dir('g4-busy')}/${modo}-${busyMs}.db`;
    rmSync(file, { force: true });
    const d0 = new DatabaseSync(file); d0.exec('CREATE TABLE t (n INTEGER)'); d0.close();
    const b = tomarBloqueo(file, modo);
    await b.tomado;
    const d = new DatabaseSync(file);
    if (busyMs) d.exec(`PRAGMA busy_timeout = ${busyMs}`);
    let r;
    try {
        if (modo === 'lectura') { d.exec('BEGIN'); d.prepare('INSERT INTO t VALUES (1)').run(); d.exec('COMMIT'); } // la principal confirma
        else d.prepare('SELECT COUNT(*) n FROM t').get(); // el respaldo lee
        r = 'ok';
    } catch (e) { r = /locked|busy/i.test(e.message) ? 'BUSY' : e.message; try { d.exec('ROLLBACK'); } catch { /* nada */ } }
    d.close();
    await b.terminado;
    return r;
}
{
    const sinW = await intento('lectura', 0), conW = await intento('lectura', 5000);
    check('ajuste 1: con otra conexión leyendo, confirmar SIN busy_timeout falla con BUSY; CON él espera y confirma',
        sinW === 'BUSY' && conW === 'ok', `sin: ${sinW}, con: ${conW}`);
    const sinR = await intento('escritura', 0), conR = await intento('escritura', 5000);
    check('G4: leer durante una escritura que confirma SIN busy_timeout falla con BUSY; CON él espera y lee',
        sinR === 'BUSY' && conR === 'ok', `sin: ${sinR}, con: ${conR}`);
}
// Las conexiones de la app fijan busy_timeout = 5000.
{
    const { path } = appDir('g4-pragma');
    const pragmas = [];
    globalThis.__sqliteHook = ({ op, sql, path: p }) => { if (op === 'exec' && /busy_timeout/.test(sql)) pragmas.push(`${p === path ? 'misma-bd' : p}:${sql.trim()}`); };
    __setDatabasePath(path);
    await quiet(() => backup.createBackup());
    const enRespaldo = pragmas.length;
    const D = createDevices(dir('g4-dev'));
    await D.newDevice('P');
    globalThis.__sqliteHook = null;
    check('G4 + ajuste 1: la conexión del respaldo y la principal (db.js _open) fijan PRAGMA busy_timeout = 5000',
        enRespaldo >= 2 && pragmas.every((x) => x.endsWith('PRAGMA busy_timeout = 5000;')) && pragmas.length > enRespaldo, igual(pragmas, []) ? 'ninguno' : pragmas.join(' | '));
}
// Sync pedida durante un respaldo: no confirma escrituras locales hasta soltar la cola, y un solo ciclo.
const server = await createServer();
{
    const D = createDevices(dir('g4-sync'));
    const U = await server.newAuthUser();
    server.T.uid = U;
    const A = await D.newDevice('A');
    await D.run(A, (s) => s.createLinkedUser(U, 'a@ejemplo.test'));
    await D.run(A, (s) => s.addBacklogItem(U, { type: 'movie', title: 'Durante el respaldo' }));
    const CFG = { ...DEFAULT_SYNC_CONFIG, enabled: true };
    let ciclos = 0;
    const runner = createSyncRunner({ config: () => CFG, transport: () => server.T, prepare: async () => { ciclos++; } });
    const metaAntes = (await D.meta(A)).last_attempt_at ?? null;
    const outboxAntes = (await D.outbox(A)).raw;
    // El respaldo tarda: cada SELECT * del JSON espera 60 ms (varias tablas → más de 1 s retenido).
    globalThis.__sqliteHook = async ({ op, sql }) => { if (op === 'all' && sql.startsWith('SELECT * FROM "')) await esperar(60); };
    __setDatabasePath(A.path);
    D.use(A);
    const respaldo = quiet(() => backup.createBackup());
    await esperar(30); // el respaldo ya tomó la cola
    const sync = quiet(() => runner.request('boton'));
    await esperar(500);
    const outboxMedio = (await D.outbox(A)).raw;
    const metaMedio = (await D.meta(A)).last_attempt_at ?? null;
    const enCurso = bloqueo.ocupado();
    await respaldo;
    globalThis.__sqliteHook = null;
    await sync;
    const outboxFin = (await D.outbox(A)).raw;
    const enServidor = (await server.pg.query('select count(*)::int n from public.backlog where user_id = $1', [U])).rows[0].n;
    check('G4: con el respaldo en curso, la sync pedida no confirma escrituras locales (outbox y sync_meta intactos); al soltar la cola corre UN ciclo y sube',
        enCurso && outboxAntes > 0 && outboxMedio === outboxAntes && metaMedio === metaAntes && outboxFin === 0 && enServidor === 1 && ciclos === 1,
        `outbox ${outboxAntes}/${outboxMedio}/${outboxFin}, meta ${metaAntes === metaMedio ? 'igual' : 'cambió'}, servidor ${enServidor}, ciclos ${ciclos}`);
}
// P1: el tope de la cola retenida. Con un respaldo más lento que el tope, la cola se suelta al tope:
// una escritura de la app confirma ANTES de que termine el respaldo, y el respaldo termina igual.
{
    const D = createDevices(dir('g4-tope'));
    const C = await D.newDevice('C');
    globalThis.__sqliteHook = async ({ op, sql }) => { if (op === 'all' && sql.startsWith('SELECT * FROM "')) await esperar(40); };
    __setDatabasePath(C.path);
    D.use(C);
    let finRespaldo = 0, finEscritura = 0;
    const respaldo = quiet(() => backup.createBackup({ queueHoldCapMs: 120 })).then((x) => { finRespaldo = Date.now(); return x; });
    await esperar(20);
    const escritura = quiet(() => C.svc.createLinkedUser('00000000-0000-4000-8000-0000000000c1', 'c@ejemplo.test')).then((x) => { finEscritura = Date.now(); return x; });
    const [bk, w] = await Promise.all([respaldo, escritura]);
    globalThis.__sqliteHook = null;
    check('P1: con el tope, la cola se suelta aunque el respaldo siga (la escritura confirma antes de que termine) y el respaldo termina con sus dos archivos',
        w.success === true && finEscritura < finRespaldo && existsSync(bk.physical.path) && existsSync(bk.json.path),
        `escritura ${finEscritura - finRespaldo} ms respecto del fin del respaldo`);
}
// Pantalla de error: sin init (sin conexión de la app) el respaldo funciona y no hay limpieza.
{
    const { path, rd } = appDir('g4-error');
    setConnection(null);
    __setDatabasePath(path);
    const fases = [];
    const r = await quiet(() => backup.backupAndShare({ onPhase: (f) => fases.push(f) }));
    check('G4: desde la pantalla de error (sin init) el respaldo genera .db y .json, comparte y no limpia',
        existsSync(r.backup.physical.path) && existsSync(r.backup.json.path) && r.cleanupInBackground === false && igual(fases, ['compartiendo'])
        && listar(rd).length === 2);
}

// =========================================================================== 4. G1
section('4. G1: orden, marca pendiente, puesta al día y techo de la espera');
{
    const { path, rd } = appDir('g1-orden');
    setConnection(null);
    __setDatabasePath(path);
    const ev = [];
    globalThis.__sqliteHook = ({ op, sql }) => { if (op === 'exec' && sql.startsWith('VACUUM INTO')) ev.push('copia'); };
    globalThis.__shareHook = async (uri) => { ev.push(`compartir:${uri.split('.').pop()}`); };
    let jsonListo = false;
    const r = await quiet(() => backup.backupAndShare({
        cleanup: async (stamp) => { jsonListo = existsSync(`${rd}/${R(stamp, 'json')}`); ev.push('limpieza'); },
        onPhase: (f) => ev.push(`fase:${f}`),
    }));
    ev.push('resultado');
    globalThis.__sqliteHook = null;
    globalThis.__shareHook = null;
    check('G1: orden copia → JSON → limpieza (esperada) → fase compartiendo → hojas de compartir (.db, .json) → resultado',
        jsonListo && igual(ev, ['copia', 'limpieza', 'fase:compartiendo', 'compartir:db', 'compartir:json', 'resultado']) && r.cleanupInBackground === false,
        ev.join(', '));
}
const D1 = createDevices(dir('g1-dev'));
const P1 = await D1.newDevice('M');
const rdM = dir('g1-dev/M/respaldos');
const metaDe = async () => D1.meta(P1);
{
    for (let i = 1; i <= 12; i++) { makeDb(`${rdM}/${R(S(i), 'db')}`); makeJson(`${rdM}/${R(S(i), 'json')}`); }
    let enMedio = null;
    globalThis.__sqliteOpenHook = async () => {
        if (enMedio) return;
        const d = new DatabaseSync(P1.path);
        enMedio = Object.fromEntries(d.prepare("SELECT key, value FROM sync_meta WHERE key LIKE 'backup_cleanup%'").all().map((x) => [x.key, x.value]));
        d.close();
    };
    D1.use(P1);
    const res = await quiet(() => P1.svc.cleanupBackups(S(12)));
    globalThis.__sqliteOpenHook = null;
    const fin = await metaDe();
    check('G1: la marca backup_cleanup_pending se pone al empezar (con started_at) y se quita al terminar, junto con last_at y el resumen',
        res.success && !!enMedio && !!enMedio.backup_cleanup_pending && !!enMedio.backup_cleanup_started_at && !enMedio.backup_cleanup_last_at
        && fin.backup_cleanup_pending === null && !!fin.backup_cleanup_last_at && fin.backup_cleanup_last_at >= fin.backup_cleanup_started_at
        && JSON.parse(fin.backup_cleanup_last_summary).deleted === 4,
        JSON.stringify({ enMedio, pendiente: fin.backup_cleanup_pending }));
    check('G5: backup_cleanup_started_at queda registrado y es anterior o igual a last_at; el resumen tiene el conteo timedOut',
        !!fin.backup_cleanup_started_at && fin.backup_cleanup_started_at <= fin.backup_cleanup_last_at && JSON.parse(fin.backup_cleanup_last_summary).timedOut === 0);
}
{
    // Puesta al día: con la marca puesta, una vez al abrir y una vez al volver a primer plano.
    const marcar = () => D1.sql(P1, "INSERT INTO sync_meta (key, value) VALUES ('backup_cleanup_pending', 'x') ON CONFLICT(key) DO UPDATE SET value = excluded.value");
    let llamadas = 0;
    const pa = crearPuestaAlDia({
        hayPendiente: () => P1.svc.isBackupCleanupPending(),
        limpiar: async () => { llamadas++; return P1.svc.cleanupBackups(); },
        ocupado: bloqueo.ocupado,
    });
    await marcar();
    const a1 = await quiet(() => pa.alAbrir());
    const sinMarca = await quiet(() => pa.alAbrir());
    const fondo = await quiet(() => pa.alCambiarEstado('background'));
    await marcar();
    const [v1, v2] = await quiet(() => Promise.all([pa.alCambiarEstado('active'), pa.alCambiarEstado('active')]));
    const pend = (await metaDe()).backup_cleanup_pending;
    check('G1.3: con la marca puesta corre UNA vez al abrir y UNA al volver a primer plano (dos avisos juntos se unen); sin marca o en segundo plano no corre',
        a1 === true && sinMarca === false && fondo === false && v1 === true && v2 === true && llamadas === 2 && pend === null,
        `llamadas ${llamadas}`);

    // Nunca superpuesta a un respaldo: con el bloqueo ocupado no corre.
    await marcar();
    globalThis.__sqliteHook = async ({ op, sql }) => { if (op === 'all' && sql.startsWith('SELECT * FROM "')) await esperar(40); };
    __setDatabasePath(P1.path);
    D1.use(P1);
    const respaldo = quiet(() => backup.createBackup());
    await esperar(20);
    const durante = await quiet(() => pa.alAbrir());
    const llamadasDurante = llamadas;
    const bk = await respaldo;
    globalThis.__sqliteHook = null;
    // Una limpieza pedida durante un respaldo espera a que termine (bloqueo en serie).
    let finRespaldo = 0, inicioLimpieza = 0;
    globalThis.__sqliteHook = async ({ op, sql }) => { if (op === 'all' && sql.startsWith('SELECT * FROM "')) await esperar(30); };
    const r2 = quiet(() => backup.createBackup()).then((x) => { finRespaldo = Date.now(); return x; });
    await esperar(10);
    globalThis.__sqliteOpenHook = async () => { if (!inicioLimpieza) inicioLimpieza = Date.now(); };
    await quiet(() => P1.svc.cleanupBackups());
    await r2;
    globalThis.__sqliteHook = null;
    globalThis.__sqliteOpenHook = null;
    check('G1.3/G5: la puesta al día nunca se superpone a un respaldo (con el bloqueo ocupado no corre) y una limpieza pedida durante un respaldo empieza después',
        durante === false && llamadasDurante === 2 && !!bk.stamp && inicioLimpieza >= finRespaldo && finRespaldo > 0,
        `durante ${durante}, inicio limpieza − fin respaldo = ${inicioLimpieza - finRespaldo} ms`);
    await quiet(() => P1.svc.cleanupBackups()); // deja la marca limpia
}
{
    // Ajuste 2: limpieza más lenta que el techo → se comparte al techo y la limpieza termina después y registra.
    const antes = (await metaDe()).backup_cleanup_last_at;
    globalThis.__sqliteOpenHook = async () => { await esperar(60); };
    let compartidoEn = 0;
    globalThis.__shareHook = async () => { if (!compartidoEn) compartidoEn = Date.now(); };
    __setDatabasePath(P1.path);
    D1.use(P1);
    const t0 = Date.now();
    const r = await quiet(() => backup.backupAndShare({ cleanup: (stamp) => P1.svc.cleanupBackups(stamp), cleanupWaitCapMs: 150 }));
    const alTecho = compartidoEn - t0;
    const pendienteAlCompartir = (await metaDe()).backup_cleanup_pending;
    while (bloqueo.ocupado()) await esperar(20);
    globalThis.__sqliteOpenHook = null;
    globalThis.__shareHook = null;
    const fin = await metaDe();
    check('ajuste 2: una limpieza más lenta que el techo → se comparte al llegar al techo, la limpieza sigue en segundo plano y después termina y registra',
        r.cleanupInBackground === true && !!pendienteAlCompartir && alTecho >= 150 && fin.backup_cleanup_pending === null && fin.backup_cleanup_last_at > antes,
        `compartido a los ${alTecho} ms, en segundo plano ${r.cleanupInBackground}`);
}

// =========================================================================== 5. G5
section('5. G5: tiempo límite por archivo, bloqueo y conexión colgada');
{
    // Apertura de una copia que NUNCA termina: la limpieza real (db.cleanupBackups, tiempo límite real de
    // 10 s) termina igual, borra lo que corresponde, no borra la colgada y registra.
    const D2 = createDevices(dir('g5-dev'));
    const H = await D2.newDevice('H');
    const rdH = dir('g5-dev/H/respaldos');
    for (let i = 1; i <= 12; i++) { makeDb(`${rdH}/${R(S(i), 'db')}`); makeJson(`${rdH}/${R(S(i), 'json')}`); }
    const colgada = R(S(12), 'db');
    globalThis.__sqliteOpenHook = (p) => (p.endsWith(colgada) ? new Promise(() => {}) : null);
    D2.use(H);
    const t0 = Date.now();
    const res = await quiet(() => H.svc.cleanupBackups());
    const dur = Date.now() - t0;
    globalThis.__sqliteOpenHook = null;
    const m = await D2.meta(H);
    const sum = res.summary || {};
    check('G5: una apertura colgada → la limpieza termina por el tiempo límite (~10 s), borra los 2 pares viejos, conserva la colgada y registra',
        res.success && sum.timedOut === 1 && sum.deleted === 4 && listar(rdH).includes(colgada) && listar(rdH).length === 20
        && m.backup_cleanup_pending === null && !!m.backup_cleanup_last_at && dur >= 9500 && dur < 20000,
        `${dur} ms, ${JSON.stringify(sum)}`);

    // La conexión colgada (la promesa sigue pendiente) no impide el siguiente respaldo ni una escritura de la app.
    __setDatabasePath(H.path);
    const bk = await quiet(() => backup.createBackup());
    const escrita = await D2.run(H, (s) => s.createLinkedUser('00000000-0000-4000-8000-000000000075', 'h@ejemplo.test'));
    check('G5: con la apertura colgada todavía pendiente, el siguiente respaldo y una escritura de la app terminan',
        !!bk.stamp && existsSync(bk.physical.path) && existsSync(bk.json.path) && escrita && escrita.success === true);

    // Bloqueo: dos limpiezas sin respaldo protegido pedidas a la vez → una sola ejecución.
    __openLog.length = 0;
    const [x, y] = await quiet(() => Promise.all([H.svc.cleanupBackups(), H.svc.cleanupBackups()]));
    const abiertasUnaVez = __openLog.filter((p) => p.endsWith(R(S(5), 'db'))).length;
    check('G5: dos limpiezas pedidas a la vez → UNA ejecución (cada copia conservada se abre una sola vez, el mismo resumen)',
        x.success && y.success && x.summary === y.summary && abiertasUnaVez === 1, `aperturas ${abiertasUnaVez}`);
}
{
    // Evidencia: expo-sqlite corre sus funciones asíncronas en Dispatchers.IO con un manejador por conexión.
    const kt = leer('node_modules/expo-sqlite/android/src/main/java/expo/modules/sqlite/SQLiteModule.kt');
    const usos = (kt.match(/runOnQueue\(moduleCoroutineScope\)/g) || []).length;
    check('G5 (evidencia estática): expo-sqlite instalado usa CoroutineScope(Dispatchers.IO) en sus funciones asíncronas y no reutiliza conexiones con useNewConnection',
        /moduleCoroutineScope = CoroutineScope\(Dispatchers\.IO\)/.test(kt) && usos >= 10 && /!options\.useNewConnection/.test(kt), `${usos} usos`);
}

// =========================================================================== 6. ajuste 3
section('6. Ajuste 3: orden de los bloqueos (exclusivo → enqueue; nada pide enqueue en la sección retenida)');
{
    const src = leer('src/services/backup.js');
    const seccion = (s) => { const i = s.indexOf('async function generateBackupFiles'); const j = s.indexOf('\n}\n', i); return i >= 0 && j > i ? s.slice(i, j) : null; };
    const prohibido = (s) => /\benqueue\(|\bmutate\(|\bdb\.|mutateFromSync\(/.test(s);
    const sec = seccion(src);
    const fnCopia = src.slice(src.indexOf('export async function createPhysicalCopy'), src.indexOf('\n}\n', src.indexOf('export async function createPhysicalCopy')));
    const fnJson = src.slice(src.indexOf('export async function createJsonBackup'), src.indexOf('\n}\n', src.indexOf('export async function createJsonBackup')));
    const usosEnqueue = (src.match(/\benqueue\(/g) || []).length;
    const control = prohibido(sec.replace('const stamp = fileStamp();', 'await enqueue(() => 1); const stamp = fileStamp();'));
    const db = leer('src/services/db.js');
    const enLimpieza = db.slice(db.indexOf('_runBackupCleanup(protectKeys, first)'), db.indexOf('_writeSyncMeta(values)'));
    check('ajuste 3 (estática): la sección retenida y lo que llama (copia, JSON) no piden enqueue, mutate ni db.*; backup.js tiene UN enqueue (el que retiene); la limpieza toma exclusivo antes de escribir por la cola; control negativo detectado',
        sec && !prohibido(sec) && !prohibido(fnCopia) && !prohibido(fnJson) && usosEnqueue === 1 && control
        && enLimpieza.indexOf('exclusivo(') >= 0 && enLimpieza.indexOf('exclusivo(') < enLimpieza.indexOf('_writeSyncMeta('),
        `enqueue ${usosEnqueue}, control ${control}`);
}
{
    // Ejecución: un respaldo, una limpieza, una mutación y un ciclo de sync pedidos a la vez terminan todos.
    const D3 = createDevices(dir('aj3-dev'));
    const U = await server.newAuthUser();
    server.T.uid = U;
    const B = await D3.newDevice('B');
    await D3.run(B, (s) => s.createLinkedUser(U, 'b@ejemplo.test'));
    const rdB = dir('aj3-dev/B/respaldos');
    for (let i = 1; i <= 11; i++) { makeDb(`${rdB}/${R(S(i), 'db')}`); makeJson(`${rdB}/${R(S(i), 'json')}`); }
    const runner = createSyncRunner({ config: () => ({ ...DEFAULT_SYNC_CONFIG, enabled: true }), transport: () => server.T });
    globalThis.__sqliteHook = async ({ op, sql }) => { if (op === 'all' && sql.startsWith('SELECT * FROM "')) await esperar(15); };
    __setDatabasePath(B.path);
    D3.use(B);
    const todo = Promise.allSettled([
        quiet(() => backup.backupAndShare({ cleanup: (st) => B.svc.cleanupBackups(st) })),
        quiet(() => B.svc.cleanupBackups()),
        quiet(() => B.svc.addBacklogItem(U, { type: 'movie', title: 'A la vez' })),
        quiet(() => runner.request('boton')),
    ]);
    let tope = null;
    const resultado = await Promise.race([todo, new Promise((r) => { tope = setTimeout(() => r('BLOQUEO'), 15000); })]);
    clearTimeout(tope);
    globalThis.__sqliteHook = null;
    check('ajuste 3 (ejecución): respaldo + limpieza + mutación + ciclo de sync a la vez terminan todos (sin bloqueo en 15 s)',
        resultado !== 'BLOQUEO' && resultado.every((x) => x.status === 'fulfilled') && resultado[2].value.success === true,
        resultado === 'BLOQUEO' ? 'bloqueo' : resultado.map((x) => x.status).join(','));
}

// =========================================================================== 7. G6, App.js, versión
section('7. G6 (B3): guarda con useRef y textos; App.js; versión');
async function dosToques(archivo, { commit = null } = {}) {
    const ext = extraer(archivo, 'handleBackup', { commit });
    let respaldos = 0;
    const deps = {
        backupAndShare: async () => { respaldos++; await esperar(5); return { stamp: 'x' }; },
        showBackupResult: () => {}, confirm: async () => null, informar: () => {},
        db: { cleanupBackups: async () => ({ success: true }) },
        backupRunning: { current: false }, setBackupPhase: () => {},
        isBackingUp: false, setIsBackingUp: () => {}, // guarda vieja (estado de la última renderización)
        console: { error() {} },
    };
    const fn = instanciar(ext, Object.fromEntries(ext.libres.map((n) => [n, deps[n]])));
    await Promise.all([fn(), fn()]); // dos toques en el mismo cuadro (sin volver a renderizar)
    return respaldos;
}
{
    const nuevoHome = await dosToques('src/screens/HomeScreen.js');
    const viejoHome = await dosToques('src/screens/HomeScreen.js', { commit: 'd6482fb' });
    check('G6: HomeScreen — dos toques en el mismo cuadro → UN respaldo con la guarda useRef (control: la guarda vieja de d6482fb lanzaba 2)',
        nuevoHome === 1 && viejoHome === 2, `nuevo ${nuevoHome}, viejo ${viejoHome}`);
    const nuevoErr = await dosToques('src/screens/DatabaseErrorScreen.js');
    const viejoErr = await dosToques('src/screens/DatabaseErrorScreen.js', { commit: 'd6482fb' });
    check('G6: DatabaseErrorScreen — igual (nuevo 1, viejo 2)', nuevoErr === 1 && viejoErr === 2, `nuevo ${nuevoErr}, viejo ${viejoErr}`);

    const home = leer('src/screens/HomeScreen.js'), err = leer('src/screens/DatabaseErrorScreen.js'), br = leer('src/services/backup.js');
    const detecta = (h, e, b) => /title=\{backupButtonText\(backupPhase\)\}/.test(h) && /disabled=\{backupPhase !== null\}/.test(h) && /lineas=\{2\}/.test(h)
        && /const isBackingUp = backupPhase !== null;/.test(e) && /disabled=\{isBackingUp\}/.test(e) && /numberOfLines=\{2\}>\{backupButtonText\(backupPhase\)\}/.test(e)
        && b.includes("'Generando respaldo… no salgas de la app'") && b.includes("'Compartiendo respaldo…'");
    const control = detecta(home, err, br.replace('no salgas de la app', 'espera'));
    check('G6 (estática): botón desactivado durante todo el respaldo, textos exactos («Generando respaldo… no salgas de la app», «Compartiendo respaldo…») en 2 líneas; control negativo detectado',
        detecta(home, err, br) && !control
        && textos.backupButtonText('generando') === 'Generando respaldo… no salgas de la app' && textos.backupButtonText('compartiendo') === 'Compartiendo respaldo…'
        && textos.backupButtonText(null) === 'Respaldar datos');

    const app = leer('App.js');
    const efecto = app.slice(app.indexOf('crearPuestaAlDia({'), app.indexOf('}, [isReady, dbError]);'));
    check('P3 (estática): App.js monta la puesta al día solo con la BD lista (isReady y sin dbError), con su listener de AppState que se quita al desmontar',
        /if \(!isReady \|\| dbError\) return undefined;/.test(app) && /puestaAlDia\.alAbrir\(\);/.test(efecto)
        && /AppState\.addEventListener\('change'/.test(efecto) && /return \(\) => sub\.remove\(\);/.test(efecto)
        && (app.match(/AppState\.addEventListener/g) || []).length === 1);

    const appJson = JSON.parse(leer('app.json')).expo;
    // Desde la 7.6a la versión sube: aquí basta que sea al menos la de esta subfase (1.4.7 / 21).
    const versionNum = appJson.version.split('.').map(Number).reduce((a, n) => a * 1000 + n, 0);
    check('versión al menos 1.4.7 / versionCode 21', versionNum >= 1004007 && appJson.android.versionCode >= 21, `${appJson.version} / ${appJson.android.versionCode}`);
}

// En Windows las conexiones node:sqlite que siguen abiertas (dispositivos) impiden borrar el temporal.
try { rmSync(WORK, { recursive: true, force: true }); } catch { /* queda en el temporal del sistema */ }
real.log(fallas === 0 ? `\nFASE 7.5c: ${total} OK.` : `\n${fallas} de ${total} prueba(s) fallaron.`);
process.exit(fallas === 0 ? 0 : 1);
