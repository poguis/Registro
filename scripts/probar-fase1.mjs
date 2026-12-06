// Pruebas en PC de la Fase 1 (criterios 6–9 de la 1.5 y cambios de comportamiento 1.4),
// con el código REAL de src/ sobre node:sqlite. Trabaja en .local-data/pruebas-fase1/
// con copias de las BD de prueba (nunca toca originales). No imprime filas.
//
// Uso: node scripts/probar-fase1.mjs
import './lib/test-hooks.mjs';
import { execSync } from 'node:child_process';
import { mkdirSync, rmSync, copyFileSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import { getSchema, countAll, hashAll } from './lib/sqlite-utils.mjs';
import { fixtureOSalir, PASSWORD_SINTETICA } from './lib/fixtures.mjs';

const { __setDatabasePath } = await import('./lib/expo-sqlite-shim.mjs');
const { backupCalls, backupStub } = await import('./lib/backup-stub.mjs');
const { DEV_FLAGS } = await import('../src/services/devFlags.js');
const { DatabaseService, QUEUED_MUTATIONS } = await import('../src/services/db.js');
const { MIGRATED_TABLES } = await import('../src/data/db/migration2.ts');
const { LATEST_VERSION } = await import('../src/services/migrations.js');

const WORK = resolve('.local-data/pruebas-fase1').replace(/\\/g, '/');
rmSync(WORK, { recursive: true, force: true });
mkdirSync(WORK, { recursive: true });

let failures = 0;
const check = (name, ok, detail = '') => {
    console.log(`${ok ? 'OK  ' : 'FALLA'} ${name}${detail ? ` — ${detail}` : ''}`);
    if (!ok) failures++;
};
const section = (t) => console.log(`\n== ${t} ==`);
const quiet = async (fn) => {
    const { log, error } = console;
    const captured = [];
    console.log = (...a) => captured.push(a.join(' '));
    console.error = (...a) => captured.push(a.join(' '));
    try { return { result: await fn(), captured }; } finally { console.log = log; console.error = error; }
};
const prepare = (label, source) => {
    const dir = `${WORK}/${label}`;
    mkdirSync(dir, { recursive: true });
    copyFileSync(source, `${dir}/app_registro_v3.db`);
    return `${dir}/app_registro_v3.db`;
};
const open = async (path) => {
    __setDatabasePath(path);
    const svc = new DatabaseService();
    const { result: ok, captured } = await quiet(() => svc.init());
    return { svc, ok, captured };
};
const snap = (path) => {
    const db = new DatabaseSync(path, { readOnly: true });
    const s = { uv: db.prepare('PRAGMA user_version').get().user_version, schema: JSON.stringify(getSchema(db)), counts: countAll(db), hashes: hashAll(db) };
    db.close();
    return s;
};
const same = (a, b) => a.uv === b.uv && a.schema === b.schema && JSON.stringify(a.counts) === JSON.stringify(b.counts) && JSON.stringify(a.hashes) === JSON.stringify(b.hashes);

// ---------------------------------------------------------------------------
section('Criterio 6: idempotencia');
const pB = prepare('B', fixtureOSalir('emulador-checklist'));
const r1 = await open(pB);
check(`primer arranque migra a v2 (y hasta v${LATEST_VERSION})`, r1.ok && r1.svc.lastMigration.applied.includes(2));
await r1.svc.db.closeAsync();
const afterFirst = snap(pB);
const r2 = await open(pB);
check('segundo arranque: sin migraciones pendientes', r2.ok && r2.svc.lastMigration.applied.length === 0 && r2.captured.some((l) => l.includes(`Sin migraciones pendientes (user_version = ${LATEST_VERSION})`)));
await r2.svc.db.closeAsync();
check('segundo arranque: esquema, conteos y contenido idénticos', same(afterFirst, snap(pB)));

// ---------------------------------------------------------------------------
section('Criterio 7: fallo simulado en la migración 2 (DEV_FAIL_MIGRATION)');
const pF = prepare('fallo', fixtureOSalir('emulador-checklist')); // v1: solo corre la migración 2
const beforeFail = snap(pF);
backupCalls.length = 0;
DEV_FLAGS.DEV_FAIL_MIGRATION = true;
const rf = await open(pF);
DEV_FLAGS.DEV_FAIL_MIGRATION = false;
check('init devuelve false y no asigna la conexión', rf.ok === false && rf.svc.db === null, rf.svc.lastInitError && rf.svc.lastInitError.message);
check('se pidió la copia física previa (requiresBackup)', backupCalls.includes('pre-migracion-v2'));
check('BD idéntica: user_version 1, mismas tablas, conteos y contenido', same(beforeFail, snap(pF)), `user_version ${snap(pF).uv}`);
backupStub.shouldFail = true;
const rb = await open(pF);
backupStub.shouldFail = false;
check('si la copia previa falla, no migra y no toca nada', rb.ok === false && same(beforeFail, snap(pF)), rb.svc.lastInitError && rb.svc.lastInitError.message);
const rr = await open(pF);
check(`reintento sin fallos: migra hasta v${LATEST_VERSION}`, rr.ok && snap(pF).uv === LATEST_VERSION);
await rr.svc.db.closeAsync();

// ---------------------------------------------------------------------------
section('Migración con datos inconsistentes (sintéticos)');
const pS = prepare('sintetica', fixtureOSalir('emulador-antes'));
{
    // Simula una BD vieja con saldo desfasado y una temporada duplicada (en datos reales no ocurre).
    const d = new DatabaseSync(pS);
    d.exec("UPDATE users SET current_balance = current_balance + 12.5");
    const s = d.prepare('SELECT series_id, season_number, episode_count FROM seasons LIMIT 1').get();
    d.prepare('INSERT INTO seasons (series_id, season_number, episode_count) VALUES (?, ?, ?)').run(s.series_id, s.season_number, s.episode_count + 1);
    d.close();
}
const rs = await open(pS);
check('migra con saldo desfasado y temporada duplicada', rs.ok, rs.svc.lastInitError && rs.svc.lastInitError.message);
if (rs.ok) {
    const summary = (await rs.svc.getLatestMigrationSummary()).summary;
    check('inserta UN movimiento "Ajuste" por la diferencia (+12,50)', summary.balanceAdjustments.length === 1 && summary.balanceAdjustments[0].amount === 12.5);
    check('descarta la temporada duplicada (se conserva la de id mayor) y lo registra', summary.seasonDuplicatesDiscarded === 1);
    const lu = await rs.svc.getLocalUsers();
    check('getLocalUsers no expone contraseña (Fase 3)', lu.success && lu.users.every((u) => !('password' in u)));
    await rs.svc.db.closeAsync();
}

// ---------------------------------------------------------------------------
section('Criterio 8: outbox — una entrada por registro afectado, en la misma transacción');
const pO = prepare('outbox', fixtureOSalir('emulador-checklist'));
const ro = await open(pO);
const svc = ro.svc;
const raw = new DatabaseSync(pO, { readOnly: true });
// Fase 7.5b1: + backlog_tags (migración 8; la BD de prueba ya está en la última versión aquí).
const SYNC_TABLES = [...MIGRATED_TABLES.filter((t) => t !== 'users'), 'backlog_tags'];
const stateOf = () => {
    const m = new Map();
    for (const t of SYNC_TABLES) for (const r of raw.prepare(`SELECT id, updated_at, deleted_at FROM ${t}`).all()) m.set(`${t}:${r.id}`, `${r.updated_at}|${r.deleted_at}`);
    return m;
};
const outboxMax = () => raw.prepare('SELECT COALESCE(MAX(id), 0) m FROM outbox').get().m;
const outboxSince = (id) => raw.prepare('SELECT table_name, row_id FROM outbox WHERE id > ?').all(id).map((r) => `${r.table_name}:${r.row_id}`);
const user = raw.prepare("SELECT u.id FROM users u JOIN balance_history b ON b.user_id = u.id LIMIT 1").get().id;
const firstOf = (sql, ...p) => { const r = raw.prepare(sql).get(...p); return r ? { ...r } : null; };

const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); // updated_at tiene ms: garantiza que cambie
const tested = new Set();
async function op(name, fn, { expectSome = true } = {}) {
    tested.add(name);
    await sleep(3);
    const before = stateOf();
    const mark = outboxMax();
    const { result } = await quiet(fn);
    const after = stateOf();
    const changed = new Set([...after].filter(([k, v]) => before.get(k) !== v).map(([k]) => k));
    const entries = outboxSince(mark);
    const unique = new Set(entries);
    const ok = result && result.success && entries.length === unique.size
        && unique.size === changed.size && [...changed].every((k) => unique.has(k)) && (!expectSome || changed.size > 0);
    check(`${name}: ${changed.size} registro(s) afectado(s) = ${entries.length} entrada(s) en outbox`, ok, result && result.error);
    // Rollback: con DEV_FAIL_TX la misma operación no deja filas ni entradas en la outbox.
    return result;
}
async function opFails(name, fn) {
    const before = stateOf();
    const mark = outboxMax();
    const counts = countAll(raw);
    DEV_FLAGS.DEV_FAIL_TX = true;
    const { result } = await quiet(fn);
    DEV_FLAGS.DEV_FAIL_TX = false;
    const after = stateOf();
    const unchanged = before.size === after.size && [...after].every(([k, v]) => before.get(k) === v);
    check(`${name} con DEV_FAIL_TX: falla sin dejar escrituras ni outbox`, result && result.success === false && unchanged && outboxSince(mark).length === 0 && JSON.stringify(countAll(raw)) === JSON.stringify(counts));
}

const cat = firstOf('SELECT id FROM entertainment_categories WHERE user_id = ? AND deleted_at IS NULL', user);
const ser = firstOf('SELECT id FROM series WHERE category_id = ? AND deleted_at IS NULL', cat.id);
const contact = firstOf('SELECT id, name FROM finance_contacts WHERE user_id = ? AND deleted_at IS NULL', user);

await opFails('registerMoneyMovement', () => svc.registerMoneyMovement(user, { amount: 5, category: 'Venta', description: 'x', linked: null }));
await op('registerMoneyMovement (simple)', () => svc.registerMoneyMovement(user, { amount: 5, category: 'Venta', description: 'x', linked: null }));
await op('registerMoneyMovement (con contacto nuevo)', () => svc.registerMoneyMovement(user, { amount: -7, category: 'Me deben', description: 'y', linked: { contactId: null, contactName: 'Prueba outbox', type: 'loan', amount: 7, description: 'y' } }));
const balBefore = (await svc.getUserBalance(user)).balance;
await op('updateUserBalance (crea "Ajuste")', () => svc.updateUserBalance(user, balBefore + 100));
check('updateUserBalance: saldo nuevo = pedido y se registró como movimiento "Ajuste"',
    Math.abs((await svc.getUserBalance(user)).balance - (balBefore + 100)) < 0.005
    && firstOf("SELECT COUNT(*) n FROM balance_history WHERE user_id = ? AND category = 'Ajuste' AND deleted_at IS NULL", user).n >= 1);
await op('addBalanceTransaction', () => svc.addBalanceTransaction(user, 1, 'Venta', null));
await op('addFinanceCategory', () => svc.addFinanceCategory(user, 'Categoría prueba'));
await op('addTransaction (contacto existente)', () => svc.addTransaction(user, contact.id, contact.name, 'loan', 3, null));
const tx = firstOf('SELECT id FROM finance_transactions WHERE user_id = ? AND deleted_at IS NULL', user);
await op('deleteTransaction (lógico)', () => svc.deleteTransaction(tx.id));
check('deleteTransaction no borra físicamente', firstOf('SELECT deleted_at FROM finance_transactions WHERE id = ?', tx.id).deleted_at !== null);
const svcAdd = await op('addService', () => svc.addService(user, { name: 'S', type: 'Internacional', status: 'Activo', originalValue: 10, additionalValue: 0, totalValue: 12 }));
check('services.total_value se almacena tal cual', firstOf('SELECT total_value FROM services WHERE id = ?', svcAdd.id).total_value === 12);
await op('updateService', () => svc.updateService(svcAdd.id, { name: 'S2', type: 'Local', status: 'Activo', originalValue: 10, additionalValue: 2, totalValue: 12 }));
await op('toggleServiceStatus', () => svc.toggleServiceStatus(svcAdd.id, 'Activo'));
await op('deleteService', () => svc.deleteService(svcAdd.id));
const cardAdd = await op('addCard', () => svc.addCard(user, { name: 'C', type: 'debit' }));
await op('updateCard', () => svc.updateCard(cardAdd.id, { name: 'C2', type: 'credit', cutoff_date: 3, payment_due_date: 9, limit_amount: 50 }));
await op('deleteCard', () => svc.deleteCard(cardAdd.id));
await op('addBacklogItem', () => svc.addBacklogItem(user, { type: 'anime', title: 'T' }));
const bl = firstOf("SELECT id FROM backlog WHERE user_id = ? AND type = 'anime' AND deleted_at IS NULL", user);
// Fase 7.5 (D6): un anime sin vínculo solo pasa a mano a Pendiente o Terminado (Mirando lo pone su serie).
await op('updateBacklogStatus', () => svc.updateBacklogStatus(bl.id, 'Terminado'));
check('updateBacklogStatus rechaza un estado no canónico', (await quiet(() => svc.updateBacklogStatus(bl.id, 'Visto'))).result.success === false);
await op('updateBacklogItem', () => svc.updateBacklogItem(bl.id, { title: 'T2' }));
await op('deleteBacklogItem', () => svc.deleteBacklogItem(bl.id));
// Fase 7.5b1: mutaciones del catálogo de etiquetas (filas cambiadas = entradas de outbox).
await op('createBacklogTag', () => svc.createBacklogTag(user, 'anime', 'Etiqueta prueba'));
const etq = firstOf("SELECT id FROM backlog_tags WHERE user_id = ? AND name_key = 'etiqueta prueba' AND deleted_at IS NULL", user);
await op('renameBacklogTag', () => svc.renameBacklogTag(etq.id, 'Etiqueta renombrada'));
await op('deleteBacklogTag', () => svc.deleteBacklogTag(etq.id));
const wp = await op('addWorkPerson', () => svc.addWorkPerson(user, 'P', '2026-01-01', '[{"type":"dia","days":1}]'));
await op('updateWorkPersonOrder', () => svc.updateWorkPersonOrder(wp.id, 9));
await op('updateWorkPerson', () => svc.updateWorkPerson(wp.id, 'P2', '2026-01-02', '[{"type":"noche","days":2}]'));
await op('deleteWorkPerson', () => svc.deleteWorkPerson(wp.id));
await op('pauseCategory', () => svc.pauseCategory(cat.id, '2026-10-20'));
await op('resumeCategory', () => svc.resumeCategory(cat.id, '2026-10-21'));
await op('updateEntertainmentCategory (cambia cuotas)', () => svc.updateEntertainmentCategory(cat.id, { name: 'N', type: 'video', startDate: '2026-01-01', daysOfWeek: { Monday: 3 }, frequency: 0, seriesCount: 2, description: null }));
await op('updateSeriesSortOrder', () => svc.updateSeriesSortOrder(ser.id, 7));
await op('updateSeriesProgress', () => svc.updateSeriesProgress(ser.id, 1, 2, 'Mirando'));
const before0 = firstOf('SELECT cycle_offset FROM series WHERE id = ?', ser.id).cycle_offset;
await op('restartSeries', () => svc.restartSeries(ser.id, 10));
check('restartSeries escribe cycle_offset absoluto (anterior + total)', firstOf('SELECT cycle_offset FROM series WHERE id = ?', ser.id).cycle_offset === before0 + 10);
const seasonsBefore = raw.prepare('SELECT id, season_number FROM seasons WHERE series_id = ? AND deleted_at IS NULL ORDER BY season_number').all(ser.id).map((r) => ({ ...r }));
await op('updateSeriesWithSeasons (upsert + borrado lógico)', () => svc.updateSeriesWithSeasons(ser.id, { name: 'X', description: null, total_seasons: 1, status: 'Mirando' }, [{ season_number: 1, episode_count: 99 }]));
const s1 = firstOf('SELECT id, episode_count FROM seasons WHERE series_id = ? AND season_number = 1', ser.id);
check('upsert conserva el id de la temporada 1 y actualiza su conteo', s1.id === seasonsBefore.find((s) => s.season_number === 1).id && s1.episode_count === 99);
check('las temporadas que ya no vienen quedan borradas lógicamente',
    seasonsBefore.filter((s) => s.season_number !== 1).every((s) => firstOf('SELECT deleted_at FROM seasons WHERE id = ?', s.id).deleted_at !== null));
await op('updateSeriesWithSeasons (revive temporada borrada)', () => svc.updateSeriesWithSeasons(ser.id, { name: 'X', description: null, total_seasons: 2 }, [{ season_number: 1, episode_count: 99 }, { season_number: 2, episode_count: 5 }]));
if (seasonsBefore.some((s) => s.season_number === 2)) {
    check('la temporada 2 revive con el MISMO id', firstOf('SELECT id, deleted_at FROM seasons WHERE series_id = ? AND season_number = 2', ser.id).id === seasonsBefore.find((s) => s.season_number === 2).id);
}
check('updateSeriesWithSeasons rechaza un estado no canónico', (await quiet(() => svc.updateSeriesWithSeasons(ser.id, { name: 'X', total_seasons: 1, status: 'Viendo' }, [{ season_number: 1, episode_count: 1 }]))).result.success === false);
// Timestamps posteriores a cualquier dato existente (la BD de prueba ya tiene vistos reales).
const T_OLD = 9_000_000_000_000;
const T_NEW = 9_000_000_001_000;
await op('addHistory', () => svc.addHistory(ser.id, 1, 3, T_OLD));
await op('addHistory (misma, más reciente)', () => svc.addHistory(ser.id, 1, 3, T_NEW));
await op('removeHistory (borra lógicamente la más reciente)', () => svc.removeHistory(ser.id, 1, 3));
check('removeHistory dejó viva la más antigua',
    firstOf('SELECT COUNT(*) n FROM watch_history WHERE series_id = ? AND season_number = 1 AND episode_number = 3 AND deleted_at IS NULL AND watched_at = ?', ser.id, T_OLD).n === 1
    && firstOf('SELECT COUNT(*) n FROM watch_history WHERE series_id = ? AND watched_at = ? AND deleted_at IS NOT NULL', ser.id, T_NEW).n === 1);
await op('addReadingHistory', () => svc.addReadingHistory(ser.id, 1, 4, 3000));
await op('removeReadingHistory', () => svc.removeReadingHistory(ser.id, 1, 4));
// Fase 7.4a: grilla = varias filas de historial + puntero/estado en UNA transacción.
const T_GRID = T_NEW + 1000;
const dosCaps = [{ season: 1, episode: 5 }, { season: 1, episode: 6 }];
await opFails('markEpisodesWatched', () => svc.markEpisodesWatched(ser.id, 'video', dosCaps, { season: 1, episode: 7, status: 'Mirando' }, T_GRID));
await op('markEpisodesWatched (2 filas de historial + puntero)', () => svc.markEpisodesWatched(ser.id, 'video', dosCaps, { season: 1, episode: 7, status: 'Mirando' }, T_GRID));
check('markEpisodesWatched: 2 filas vivas con el mismo instante y puntero en T1E7',
    firstOf('SELECT COUNT(*) n FROM watch_history WHERE series_id = ? AND watched_at = ? AND deleted_at IS NULL', ser.id, T_GRID).n === 2
    && firstOf('SELECT current_season s, current_episode e FROM series WHERE id = ?', ser.id).e === 7);
await opFails('unmarkEpisodes', () => svc.unmarkEpisodes(ser.id, 'video', dosCaps, { season: 1, episode: 5, status: 'Mirando' }));
await op('unmarkEpisodes (borra lógicamente la más reciente de cada una + puntero)', () => svc.unmarkEpisodes(ser.id, 'video', dosCaps, { season: 1, episode: 5, status: 'Mirando' }));
check('unmarkEpisodes: las 2 filas de la grilla quedan borradas y el puntero en T1E5',
    firstOf('SELECT COUNT(*) n FROM watch_history WHERE series_id = ? AND watched_at = ? AND deleted_at IS NOT NULL', ser.id, T_GRID).n === 2
    && firstOf('SELECT current_episode e FROM series WHERE id = ?', ser.id).e === 5);
await op('markEpisodesWatched (lectura → reading_history)', () => svc.markEpisodesWatched(ser.id, 'reading', [{ season: 1, episode: 8 }], { season: 1, episode: 9, status: 'Mirando' }, 4000));
// Fase 7.6b — «Reanudar» (Continuar) de una serie Terminado: una escritura de la serie en UNA transacción.
await quiet(() => svc.updateSeriesProgress(ser.id, 1, 9, 'Terminado'));
await opFails('resumeSeries', () => svc.resumeSeries(ser.id, { mode: 'continue', pointer: { season: 1, episode: 10 }, interleaveOffset: 0 }));
await op('resumeSeries (Continuar: Mirando, puntero y sort_order = MAX + 1)', () => svc.resumeSeries(ser.id, { mode: 'continue', pointer: { season: 1, episode: 10 }, interleaveOffset: 0 }));
check('resumeSeries: Mirando en T1E10 y sort_order = el mayor de la categoría',
    (() => { const r = firstOf('SELECT status, current_episode e, sort_order o, category_id c FROM series WHERE id = ?', ser.id); const m = firstOf('SELECT MAX(sort_order) m FROM series WHERE category_id = ? AND deleted_at IS NULL', r.c).m; return r.status === 'Mirando' && r.e === 10 && r.o === m; })());
// Fase 7.6c — «Deshacer» la marca del Registro: borra solo la fila creada y restaura puntero, estado
// y last_watched_at exactos, en UNA transacción.
const antesMarca = { ...firstOf('SELECT current_episode e, status, last_watched_at w FROM series WHERE id = ?', ser.id) };
const T_REG = T_GRID + 5000;
const marcaReg = (await quiet(() => svc.markEpisodesWatched(ser.id, 'video', [{ season: 1, episode: 10 }], { season: 1, episode: 11, status: 'Mirando' }, T_REG))).result;
await opFails('undoMarkWatched', () => svc.undoMarkWatched(ser.id, 'video', marcaReg.undo));
await op('undoMarkWatched (borra la fila creada y restaura el estado exacto)', () => svc.undoMarkWatched(ser.id, 'video', marcaReg.undo));
check('undoMarkWatched: la fila creada queda borrada y puntero, estado y last_watched_at vuelven a los de antes',
    marcaReg.success && marcaReg.undo.historyIds.length === 1
    && firstOf('SELECT deleted_at FROM watch_history WHERE id = ?', marcaReg.undo.historyIds[0]).deleted_at !== null
    && (() => { const r = firstOf('SELECT current_episode e, status, last_watched_at w FROM series WHERE id = ?', ser.id); return r.e === antesMarca.e && r.status === antesMarca.status && r.w === antesMarca.w; })());
await op('addSeriesWithSeasons', () => svc.addSeriesWithSeasons({ category_id: cat.id, name: 'Nueva', description: null, status: 'Nueva', current_season: 1, current_episode: 1, total_seasons: 2 }, [{ season_number: 1, episode_count: 4 }, { season_number: 2, episode_count: 4 }]));
const newCat = await op('addEntertainmentCategory', () => svc.addEntertainmentCategory(user, { name: 'Cat', type: 'reading', startDate: '2026-01-01', daysOfWeek: { Friday: 1 }, frequency: 0, seriesCount: 0, description: null }));
await op('deleteSeries (cascada a temporadas e historial)', () => svc.deleteSeries(ser.id));
// Cascada de categoría: preparar hijas y borrar
await quiet(() => svc.addSeriesWithSeasons({ category_id: newCat.id, name: 'Hija', description: null, status: 'Mirando', current_season: 1, current_episode: 1, total_seasons: 1 }, [{ season_number: 1, episode_count: 3 }]));
const hija = firstOf('SELECT id FROM series WHERE category_id = ?', newCat.id);
await quiet(() => svc.addReadingHistory(hija.id, 1, 1, 5000));
await quiet(() => svc.pauseCategory(newCat.id, '2026-10-20'));
const childCount = ['series', 'entertainment_pauses', 'entertainment_quotas_history'].reduce((a, t) => a + firstOf(`SELECT COUNT(*) n FROM ${t} WHERE category_id = ? AND deleted_at IS NULL`, newCat.id).n, 0)
    + firstOf('SELECT COUNT(*) n FROM seasons WHERE series_id = ? AND deleted_at IS NULL', hija.id).n
    + firstOf('SELECT COUNT(*) n FROM reading_history WHERE series_id = ? AND deleted_at IS NULL', hija.id).n;
await op('deleteEntertainmentCategory (cascada lógica a todas las hijas)', () => svc.deleteEntertainmentCategory(newCat.id));
check(`la cascada de categoría encola la categoría + sus ${childCount} hijas`,
    outboxSince(0).filter((k) => k.endsWith(newCat.id)).length >= 1 && childCount === 5);
// Fase 7.7b1 — Películas (cambio declarado): Empezar, Vista, Deshacer y Desmarcar, cada una en UNA
// transacción (filas cambiadas = entradas de outbox; con DEV_FAIL_TX, nada).
const catPel = await op('addEntertainmentCategory (Películas, migración 11)', () => svc.addEntertainmentCategory(user, { name: 'Películas', type: 'movie', startDate: '2026-01-01', daysOfWeek: { Friday: 1 }, frequency: 1, seriesCount: null, description: null }));
await op('addBacklogItem (película)', () => svc.addBacklogItem(user, { type: 'movie', title: 'Peli' }));
const pel = firstOf("SELECT id FROM backlog WHERE user_id = ? AND type = 'movie' AND title = 'Peli' AND deleted_at IS NULL", user);
await opFails('startMovie', () => svc.startMovie(pel.id, catPel.id));
await op('startMovie (serie y temporada nuevas en Mirando; el título en Mirando)', () => svc.startMovie(pel.id, catPel.id));
await opFails('markMovieSeen', () => svc.markMovieSeen(pel.id, catPel.id, T_REG + 1000));
const vistaPel = await op('markMovieSeen (fila de watch_history; serie y título en Terminado)', () => svc.markMovieSeen(pel.id, catPel.id, T_REG + 1000));
await opFails('undoMovieSeen', () => svc.undoMovieSeen(vistaPel.undo));
await op('undoMovieSeen (borra la fila; serie y título vuelven a Mirando)', () => svc.undoMovieSeen(vistaPel.undo));
check('undoMovieSeen: la película queda en Mirando con su serie viva',
    firstOf('SELECT status FROM backlog WHERE id = ?', pel.id).status === 'Mirando'
    && firstOf("SELECT COUNT(*) n FROM series WHERE backlog_id = ? AND status = 'Mirando' AND deleted_at IS NULL", pel.id).n === 1);
await quiet(() => svc.markMovieSeen(pel.id, catPel.id, T_REG + 2000));
await opFails('unmarkMovie', () => svc.unmarkMovie(pel.id, catPel.id));
await op('unmarkMovie (serie, temporada e historial borrados; el título a Pendiente)', () => svc.unmarkMovie(pel.id, catPel.id));
check('unmarkMovie: el título vuelve a Pendiente y no le queda serie viva',
    firstOf('SELECT status FROM backlog WHERE id = ?', pel.id).status === 'Pendiente'
    && firstOf('SELECT COUNT(*) n FROM series WHERE backlog_id = ? AND deleted_at IS NULL', pel.id).n === 0);
// createLinkedUser al final (cambia la cantidad de cuentas; reemplaza a registerUser desde la Fase 3)
const newUid = randomUUID();
await opFails('createLinkedUser', () => svc.createLinkedUser(newUid, 'nueva@ejemplo.test'));
await op('createLinkedUser (+6 categorías por defecto; users no pasa por outbox)', () => svc.createLinkedUser(newUid, 'nueva@ejemplo.test'));
const created = (await svc.getLocalUsers()).users.find((u) => u.id === newUid);
check('createLinkedUser: id = uid, vinculada y sin contraseña', !!created && !!created.linked_at && created.email === 'nueva@ejemplo.test' && !('password' in created));
const missing = QUEUED_MUTATIONS.filter((m) => ![...tested].some((t) => t.startsWith(m)));
check('todas las mutaciones de la fachada fueron probadas', missing.length === 0, missing.join(', '));
raw.close();
await svc.db.closeAsync();

// ---------------------------------------------------------------------------
section('Sesión: id entero anterior a la migración → UUID');
const pSe = prepare('sesion', fixtureOSalir('emulador-antes'));
const rse = await open(pSe);
const mapped = await rse.svc.resolveSessionUser(1);
check('resolveSessionUser(1) devuelve el UUID y username de la cuenta 1', mapped.success && /^[0-9a-f-]{36}$/.test(mapped.user.id) && typeof mapped.user.username === 'string' && !('password' in mapped.user));
check('resolveSessionUser de un id inexistente → sin usuario (se cierra la sesión)', (await rse.svc.resolveSessionUser(999)).user === null);
await rse.svc.db.closeAsync();

// ---------------------------------------------------------------------------
section('Respaldo de una BD migrada: ninguna columna password (users sin password desde la 3; legacy_* eliminadas en la 5)');
const backup = await import('../src/services/backup.js');
__setDatabasePath(pSe);
const { result: bk } = await quiet(() => backup.createBackup());
const bkJson = JSON.parse(readFileSync(bk.json.path, 'utf8'));
const pwTables = Object.keys(bkJson.data).filter((t) => bkJson.data[t].some((r) => 'password' in r));
// Fase 6.7: tras la migración 5 no queda ninguna tabla legacy_* ni columna password.
check('ninguna tabla con columna password ni legacy_* en el JSON (migración 5)', pwTables.length === 0 && !Object.keys(bkJson.data).some((t) => t.startsWith('legacy_')),
    pwTables.join(', ') || 'ninguna');
const runValidator = (json, out) => {
    try {
        execSync(`node scripts/validar-respaldo.mjs "${json}" --db "${bk.physical.path}" --out "${out}" --overwrite`, { stdio: 'pipe' });
        return { ok: true, out: '' };
    } catch (e) {
        return { ok: false, out: e.stdout.toString() };
    }
};
const valid = runValidator(bk.json.path, `${WORK}/validado-v2.sqlite`);
check('validar-respaldo.mjs acepta el respaldo v2 y coincide con la copia .db', valid.ok, valid.ok ? '' : valid.out.split('\n').filter((l) => l.startsWith('FALLA')).join(' | '));
// Respaldo alterado: una contraseña visible (aquí en users) debe hacer fallar al validador.
// Fase 7.1: el valor visible es el sintético, para que la salida no cuente como contraseña "real".
const tampered = JSON.parse(JSON.stringify(bkJson));
tampered.data.users[0].password = PASSWORD_SINTETICA;
const tamperedPath = `${WORK}/respaldo-alterado.json`;
writeFileSync(tamperedPath, JSON.stringify(tampered));
const invalid = runValidator(tamperedPath, `${WORK}/alterado.sqlite`);
check('validar-respaldo.mjs FALLA si aparece una contraseña visible', !invalid.ok && invalid.out.includes('FALLA users.password oculto'));

// ---------------------------------------------------------------------------
section('Criterio 9: grep');
const walk = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)]);
const srcFiles = [...walk('src'), 'App.js'].filter((f) => /\.(js|ts|tsx)$/.test(f));
const grep = (re, files) => files.flatMap((f) => readFileSync(f, 'utf8').split('\n').map((l, i) => [f, i + 1, l]).filter(([, , l]) => re.test(l)));
// La outbox sí se vacía al confirmar el push (src/sync/engine.ts); la regla es para las tablas de dominio.
const deletes = grep(/DELETE FROM (?!outbox)/i, srcFiles.filter((f) => !/migration/i.test(f)));
check('0 DELETE FROM sobre tablas de dominio fuera de las migraciones', deletes.length === 0, deletes.map(([f, n]) => `${f}:${n}`).join(', '));
const lastIds = grep(/lastInsertRowId/, srcFiles.filter((f) => !/migration/i.test(f)));
check('0 usos de lastInsertRowId para IDs de dominio', lastIds.length === 0, lastIds.map(([f, n]) => `${f}:${n}`).join(', '));
// Lecturas de tablas de dominio sin filtro de borrados (excepciones justificadas)
const repoFiles = srcFiles.filter((f) => f.includes(`src${'\\'}data${'\\'}repositories`) || f.includes('src/data/repositories'));
const JUSTIFIED = {
    'SELECT id, deleted_at FROM finance_categories': 'ensureCategory: busca también borradas para revivirlas (UNIQUE)',
    'SELECT id, episode_count, deleted_at FROM seasons': 'upsertSeasons: busca también borradas para revivirlas (UNIQUE)',
    'SELECT id, username FROM users': 'users no tiene borrado lógico (tabla local)',
    'SELECT id, username, email, linked_at FROM users': 'users no tiene borrado lógico (tabla local)',
    'SELECT u.id, u.username FROM _id_map': 'tablas internas de la migración',
    'SELECT payload FROM _migration_log': 'tabla interna de la migración',
    'SELECT value FROM sync_meta': 'sync_meta: tabla interna de la sync (clave/valor), sin borrado lógico (marca de siembra, Fase 6.6)',
};
const reads = [];
for (const f of repoFiles) {
    const text = readFileSync(f, 'utf8');
    for (const m of text.matchAll(/['`](\s*SELECT[\s\S]*?)['`]/g)) {
        const sql = m[1].replace(/\s+/g, ' ').trim();
        if (/deleted_at/.test(sql)) continue;
        const just = Object.keys(JUSTIFIED).find((k) => sql.startsWith(k));
        reads.push({ f, sql: sql.slice(0, 70), just: just ? JUSTIFIED[just] : null });
    }
}
const unjustified = reads.filter((r) => !r.just);
check('toda lectura de dominio filtra deleted_at IS NULL', unjustified.length === 0, unjustified.map((r) => `${r.f}: ${r.sql}`).join(' | '));
for (const r of reads.filter((x) => x.just)) console.log(`     excepción: ${r.just}`);

console.log(failures === 0 ? '\nTODAS LAS PRUEBAS DE LA FASE 1 PASARON.' : `\n${failures} prueba(s) fallaron.`);
process.exit(failures === 0 ? 0 : 1);
