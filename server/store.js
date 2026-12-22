'use strict';
/* Room persistence + Demo 1.4-B event log (plan §6.3).
   Primary: node:sqlite. Fallback: JSON + NDJSON append/fsync.
   Identical semantics: appendEvent/appendEvents/loadEvents/truncateEvents.
   appendEvents is atomic per batch (SQLite transaction; JSON
   whole-file tmp+rename), so a tick's critical events commit
   all-or-nothing and a failed batch leaves no partial events.
   SQLite checksum SHA-256 over [code,event_seq,player_id,shot_seq,payload].
   JSON crc truncated SHA-256 over [eventSeq,type,payload]; only a
   tail without trailing newline may be truncated as interrupted
   write. Any newline-terminated parse/crc/seq failure is corruption. */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
function sha256(s){return crypto.createHash('sha256').update(s,'utf8').digest('hex');}
function eventChecksum(code,eventSeq,playerId,shotSeq,payload){
  return sha256(JSON.stringify([code,eventSeq,playerId,shotSeq,payload]));}
function lineCrc(eventSeq,type,payload){
  return sha256(JSON.stringify([eventSeq,type,payload])).slice(0,16);}
class LogCorruptError extends Error{
  constructor(info){super('event log corrupt: '+(info&&info.failureType));
    this.code='LOG_CORRUPT';this.info=info||{};}}
function validateSequence(events,boundary,checkBoundary=true){
  for(let i=1;i<events.length;i++){
    if(events[i].eventSeq!==events[i-1].eventSeq+1){
      return{failureType:'seq-gap',corruptEventSeq:events[i].eventSeq,snapshotBoundary:boundary};}}
  if(!checkBoundary)return null;
  const after=events.filter(e=>e.eventSeq>boundary);
  if(after.length&&after[0].eventSeq!==boundary+1){
    return{failureType:'seq-gap',corruptEventSeq:after[0].eventSeq,snapshotBoundary:boundary};}
  return null;}

// Full-content event equality for duplicate detection: same
// eventSeq/type is NOT enough. A re-append is a duplicate only
// when the complete payload matches (key order aside); same seq
// or same (playerId,shotSeq) with different payload is a
// LOG_CORRUPT conflict on both backends.
function stableStringify(v){
  if(v===null||typeof v!=='object')return JSON.stringify(v);
  if(Array.isArray(v))return '['+v.map(stableStringify).join(',')+']';
  return '{'+Object.keys(v).sort()
    .filter(k=>v[k]!==undefined)
    .map(k=>JSON.stringify(k)+':'+stableStringify(v[k])).join(',')+'}';}
function sameEvent(a,b){
  const norm=e=>JSON.parse(JSON.stringify(e));
  return stableStringify(norm(a))===stableStringify(norm(b));}
function validateBatch(events){
  if(!Array.isArray(events))throw new Error('event batch must be an array');
  const shots=new Set();
  for(let i=0;i<events.length;i++){
    const e=events[i];
    if(!e||typeof e!=='object'||Array.isArray(e)||
       !Number.isInteger(e.eventSeq)||e.eventSeq<1||
       typeof e.type!=='string'||!e.type){
      throw new Error('invalid event in batch at index '+i);}
    if(i&&e.eventSeq!==events[i-1].eventSeq+1){
      throw new Error('event batch seqs must be consecutive');}
    if(e.playerId!=null&&Number.isInteger(e.shotSeq)){
      const k=e.playerId+':'+e.shotSeq;
      if(shots.has(k))throw new Error('duplicate shot in event batch');
      shots.add(k);}}}
function sqliteModuleUnavailable(e){
  if(!e)return false;
  if(e.code==='ERR_UNKNOWN_BUILTIN_MODULE')return true;
  return (e.code==='MODULE_NOT_FOUND'||e.code==='ERR_MODULE_NOT_FOUND')&&
    /node:sqlite/.test(String(e.message||''));}
function openSqlite(dbPath,loadSqlite){
  const load=loadSqlite||(()=>require('node:sqlite'));
  const sqlite=load();
  const DatabaseSync=sqlite&&sqlite.DatabaseSync;
  if(typeof DatabaseSync!=='function'){
    throw Object.assign(new Error('node:sqlite DatabaseSync unavailable'),
      {code:'ERR_UNKNOWN_BUILTIN_MODULE'});}
  fs.mkdirSync(path.dirname(path.resolve(dbPath)),{recursive:true});
  let db,up,del,delEvents,all,ins,bySeq,byShot,allEvents,trunc;
  try{
    db=new DatabaseSync(dbPath);
    db.exec('PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS rooms ('+
      'code TEXT PRIMARY KEY, data TEXT NOT NULL, updated_at INTEGER NOT NULL);'+
      'CREATE TABLE IF NOT EXISTS room_events ('+
      'code TEXT NOT NULL, event_seq INTEGER NOT NULL, player_id TEXT,'+
      'shot_seq INTEGER, payload TEXT NOT NULL, checksum TEXT NOT NULL,'+
      'PRIMARY KEY (code, event_seq), UNIQUE (code, player_id, shot_seq))');
    up=db.prepare('INSERT INTO rooms(code,data,updated_at) VALUES(?,?,?) '+
      'ON CONFLICT(code) DO UPDATE SET data=excluded.data, updated_at=excluded.updated_at');
    del=db.prepare('DELETE FROM rooms WHERE code=?');
    delEvents=db.prepare('DELETE FROM room_events WHERE code=?');
    all=db.prepare('SELECT code,data FROM rooms');
    ins=db.prepare('INSERT INTO room_events(code,event_seq,player_id,shot_seq,payload,checksum) VALUES(?,?,?,?,?,?)');
    bySeq=db.prepare('SELECT * FROM room_events WHERE code=? AND event_seq=?');
    byShot=db.prepare('SELECT * FROM room_events WHERE code=? AND player_id=? AND shot_seq=?');
    allEvents=db.prepare('SELECT * FROM room_events WHERE code=? ORDER BY event_seq ASC');
    trunc=db.prepare('DELETE FROM room_events WHERE code=? AND event_seq<=?');
  }catch(e){try{if(db)db.close();}catch(err){}throw e;}
  function rowToEvent(row,boundary){
    if(eventChecksum(row.code,row.event_seq,row.player_id,row.shot_seq,row.payload)!==row.checksum){
      throw new LogCorruptError({failureType:'checksum',corruptEventSeq:row.event_seq,snapshotBoundary:boundary});}
    let parsed; try{parsed=JSON.parse(row.payload);}catch(e){
      throw new LogCorruptError({failureType:'parse',corruptEventSeq:row.event_seq,snapshotBoundary:boundary});}
    return Object.assign({},parsed.payload,{eventSeq:row.event_seq,type:parsed.type});}
  return{kind:'sqlite',dbPath,
    loadAll(){return all.all().map(r=>({code:r.code,data:JSON.parse(r.data)}));},
    upsert(code,data){up.run(code,JSON.stringify(data),Date.now());},
    remove(code){del.run(code);delEvents.run(code);},
    appendEvent(code,event){return this.appendEvents(code,[event])[0];},
    appendEvents(code,events){
      validateBatch(events);
      if(!events.length)return[];
      // Resolve duplicates/conflicts for the WHOLE batch before
      // inserting anything, then insert the rest in one
      // transaction: a failure on any event (e.g. the second)
      // rolls back every event of this batch.
      const pending=[];
      for(const event of events){
        const playerId=event.playerId||null;
        const shotSeq=Number.isInteger(event.shotSeq)?event.shotSeq:null;
        const existing=bySeq.get(code,event.eventSeq)||
          (playerId!=null&&shotSeq!=null?byShot.get(code,playerId,shotSeq):null);
        if(existing){const ev=rowToEvent(existing,0);
          if(sameEvent(ev,event))continue;
          throw new LogCorruptError({failureType:'duplicate-conflict',corruptEventSeq:event.eventSeq,snapshotBoundary:0});}
        const payloadObj=Object.assign({},event);delete payloadObj.eventSeq;delete payloadObj.type;
        const payload=JSON.stringify({type:event.type,payload:payloadObj});
        pending.push([code,event.eventSeq,playerId,shotSeq,payload,
          eventChecksum(code,event.eventSeq,playerId,shotSeq,payload)]);}
      if(pending.length){
        db.exec('BEGIN');
        try{for(const row of pending)ins.run(...row);db.exec('COMMIT');}
        catch(e){try{db.exec('ROLLBACK');}catch(err){}throw e;}}
      return events;},
    loadEvents(code,boundary){boundary=boundary||0;let events;
      try{events=allEvents.all(code).map(r=>rowToEvent(r,boundary));}
      catch(e){if(e.code==='LOG_CORRUPT')return{events:[],corrupt:e.info};throw e;}
      const bad=validateSequence(events,boundary);
      if(bad)return{events:[],corrupt:bad};
      return{events:events.filter(e=>e.eventSeq>boundary),all:events,corrupt:null};},
    truncateEvents(code,upto){trunc.run(code,upto);},
    close(){try{db.close();}catch(e){}},
    _db:db};}

function openJson(dbPath){
  const file=dbPath.replace(/\.db$/,'')+'.json';
  const eventsDir=dbPath.replace(/\.db$/,'')+'-events';
  fs.mkdirSync(path.dirname(path.resolve(file)),{recursive:true});
  fs.mkdirSync(eventsDir,{recursive:true});
  let map={};try{map=JSON.parse(fs.readFileSync(file,'utf8'));}catch(err){map={};}
  const flush=()=>{const tmp=file+'.tmp';fs.writeFileSync(tmp,JSON.stringify(map));fs.renameSync(tmp,file);};
  const eventFile=code=>path.join(eventsDir,String(code).replace(/[^A-Za-z0-9_-]/g,'_')+'.ndjson');
  function readRaw(code,boundary,checkBoundary=true){
    const f=eventFile(code);
    if(!fs.existsSync(f))return{events:[],corrupt:null};
    const raw=fs.readFileSync(f,'utf8');let body=raw;
    if(raw.length&&!raw.endsWith('\n')){
      const cut=raw.lastIndexOf('\n');body=cut>=0?raw.slice(0,cut+1):'';
      fs.truncateSync(f,Buffer.byteLength(body,'utf8'));}
    const events=[];
    for(const line of body.split('\n').filter(l=>l.length)){
      let rec;try{rec=JSON.parse(line);}catch(e){
        return{events:[],corrupt:{failureType:'parse',
          corruptEventSeq:events.length?events[events.length-1].eventSeq+1:null,
          snapshotBoundary:boundary}};}
      if(!Number.isInteger(rec.eventSeq)||typeof rec.type!=='string'||
         rec.crc!==lineCrc(rec.eventSeq,rec.type,rec.payload)){
        return{events:[],corrupt:{failureType:'crc',
          corruptEventSeq:Number.isInteger(rec.eventSeq)?rec.eventSeq:null,
          snapshotBoundary:boundary}};}
      events.push(Object.assign({},rec.payload,{eventSeq:rec.eventSeq,type:rec.type}));}
    const bad=validateSequence(events,boundary,checkBoundary);
    if(bad)return{events:[],corrupt:bad};
    return{events,corrupt:null};}
  function preserveCorrupt(code){const f=eventFile(code);
    if(fs.existsSync(f)){try{fs.copyFileSync(f,f+'.corrupt-'+Date.now());}catch(e){}}}
  // Atomic whole-log replace: tmp file + fsync + rename + parent
  // dir fsync. Commit semantics are explicit so callers can keep
  // memory and log consistent:
  //  - failure BEFORE rename: nothing was replaced; the thrown
  //    error has committed=false and the caller may safely roll
  //    back its in-memory state.
  //  - failure AFTER rename (parent-dir fsync): the new log is
  //    already visible, so reporting plain failure would let the
  //    caller restore old memory while a restart replays the new
  //    events. We therefore restore the previous file content
  //    (tmp+fsync+rename) and verify the visible bytes match it;
  //    only then throw with committed=false. If the restore
  //    cannot be verified, throw code LOG_COMMIT_UNCONFIRMED
  //    with committed=true: the caller must NOT roll back memory
  //    and must safe-pause for manual recovery instead.
  function writeAllAtomic(code,events){
    const f=eventFile(code),tmp=f+'.tmp';
    const body=events.map(e=>{const payload=Object.assign({},e);
      delete payload.eventSeq;delete payload.type;
      return JSON.stringify({eventSeq:e.eventSeq,type:e.type,payload,
        crc:lineCrc(e.eventSeq,e.type,payload)});}).join('\n');
    const newBody=body?body+'\n':'';
    const oldBody=fs.existsSync(f)?fs.readFileSync(f,'utf8'):null;
    const fsyncPath=(target)=>{const fd=fs.openSync(target,'r');
      try{fs.fsyncSync(fd);}finally{fs.closeSync(fd);}};
    let replaced=false;
    try{
      fs.writeFileSync(tmp,newBody);
      fsyncPath(tmp);
      fs.renameSync(tmp,f);replaced=true;
      fsyncPath(path.dirname(f));
    }catch(e){
      try{fs.unlinkSync(tmp);}catch(err){}
      if(!replaced){e.committed=false;e.phase='pre-rename';throw e;}
      // Rename already happened: restore previous visible content
      // before claiming the commit did not happen.
      let restored=false;
      try{
        if(oldBody==null){try{fs.unlinkSync(f);}catch(err){}}
        else{
          fs.writeFileSync(tmp,oldBody);
          fsyncPath(tmp);
          fs.renameSync(tmp,f);
        }
        // Visible old content is not enough: the restore rename/
        // unlink must also be directory-fsynced, otherwise a power
        // loss could resurrect the new log after the caller has
        // rolled memory back on committed=false.
        let dirSynced=false;
        try{fsyncPath(path.dirname(f));dirSynced=true;}catch(err){}
        restored=dirSynced&&(oldBody==null?!fs.existsSync(f)
          :fs.existsSync(f)&&fs.readFileSync(f,'utf8')===oldBody);
      }catch(err){restored=false;}
      try{fs.unlinkSync(tmp);}catch(err){}
      if(restored){e.committed=false;e.phase='post-rename-restored';throw e;}
      throw Object.assign(new Error(
        'event log replaced but durability unconfirmed and restore '+
        'could not be verified: '+(e&&e.message)),
        {code:'LOG_COMMIT_UNCONFIRMED',committed:true,
         phase:'post-rename',cause:e});}}
  return{kind:'json-fallback',dbPath,eventsDir,
    loadAll(){return Object.keys(map).map(code=>({code,data:map[code]}));},
    upsert(code,data){map[code]=data;flush();},
    remove(code){delete map[code];flush();try{fs.unlinkSync(eventFile(code));}catch(e){}},
    appendEvent(code,event){return this.appendEvents(code,[event])[0];},
    appendEvents(code,batch){
      validateBatch(batch);
      if(!batch.length)return[];
      const{events,corrupt}=readRaw(code,0,false);
      if(corrupt){preserveCorrupt(code);throw new LogCorruptError(corrupt);}
      // Validate the whole batch against the existing log before
      // writing anything, then commit old+new in one atomic
      // replace: a bad/failing second event leaves no trace of
      // the first.
      const pending=[];
      for(const event of batch){
        const existing=events.find(e=>e.eventSeq===event.eventSeq||
          (event.playerId&&e.playerId===event.playerId&&e.shotSeq===event.shotSeq));
        if(existing){
          if(sameEvent(existing,event))continue;
          throw new LogCorruptError({failureType:'duplicate-conflict',corruptEventSeq:event.eventSeq,snapshotBoundary:0});}
        pending.push(event);}
      if(pending.length)writeAllAtomic(code,events.concat(pending));
      return batch;},
    loadEvents(code,boundary){boundary=boundary||0;
      const{events,corrupt}=readRaw(code,boundary);
      if(corrupt){preserveCorrupt(code);return{events:[],corrupt};}
      return{events:events.filter(e=>e.eventSeq>boundary),all:events,corrupt:null};},
    truncateEvents(code,upto){
      const{events,corrupt}=readRaw(code,0,false);
      if(corrupt){preserveCorrupt(code);throw new LogCorruptError(corrupt);}
      writeAllAtomic(code,events.filter(e=>e.eventSeq>upto));},
    close(){},_eventFile:eventFile};}

function openStore(dbPath,opts){
  if(opts&&opts.forceJson)return openJson(dbPath);
  try{return openSqlite(dbPath,opts&&opts._loadSqlite);}
  catch(e){
    // Only a clearly unavailable node:sqlite module may fall back.
    // Corruption, permission and other init failures must surface:
    // silently starting JSON could split room/event data.
    if(sqliteModuleUnavailable(e)){
      console.error('node:sqlite unavailable, using JSON store fallback:',e.message);
      return openJson(dbPath);}
    throw Object.assign(
      new Error('SQLite store initialization failed: '+(e&&e.message)),
      {code:'SQLITE_INIT_FAILED',cause:e});}}
module.exports={openStore,LogCorruptError,eventChecksum,lineCrc,
  sqliteModuleUnavailable};
