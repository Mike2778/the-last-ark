'use strict';
/* Room persistence. Primary: node:sqlite (built into Node >= 22.5,
   zero install). Fallback: JSON file with atomic rename, so the server
   still runs on older Node. Interface is intentionally tiny
   (loadAll/upsert/remove/close) so a PostgreSQL adapter can replace
   this module later without touching room logic. */
const fs = require('node:fs');
const path = require('node:path');

function openStore(dbPath) {
  try {
    const { DatabaseSync } = require('node:sqlite');
    fs.mkdirSync(path.dirname(path.resolve(dbPath)), { recursive: true });
    const db = new DatabaseSync(dbPath);
    db.exec('PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS rooms (' +
      'code TEXT PRIMARY KEY, data TEXT NOT NULL, updated_at INTEGER NOT NULL)');
    const up = db.prepare('INSERT INTO rooms(code,data,updated_at) VALUES(?,?,?) ' +
      'ON CONFLICT(code) DO UPDATE SET data=excluded.data, updated_at=excluded.updated_at');
    const del = db.prepare('DELETE FROM rooms WHERE code=?');
    const all = db.prepare('SELECT code,data FROM rooms');
    return {
      kind: 'sqlite',
      loadAll() { return all.all().map((r) => ({ code: r.code, data: JSON.parse(r.data) })); },
      upsert(code, data) { up.run(code, JSON.stringify(data), Date.now()); },
      remove(code) { del.run(code); },
      close() { try { db.close(); } catch (e) { /* ignore */ } },
    };
  } catch (e) {
    const file = dbPath.replace(/\.db$/, '') + '.json';
    fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
    let map = {};
    try { map = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (err) { map = {}; }
    const flush = () => {
      const tmp = file + '.tmp';
      fs.writeFileSync(tmp, JSON.stringify(map));
      fs.renameSync(tmp, file);
    };
    return {
      kind: 'json-fallback',
      loadAll() { return Object.keys(map).map((code) => ({ code, data: map[code] })); },
      upsert(code, data) { map[code] = data; flush(); },
      remove(code) { delete map[code]; flush(); },
      close() { /* nothing */ },
    };
  }
}

module.exports = { openStore };
