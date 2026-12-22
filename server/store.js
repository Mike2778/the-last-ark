'use strict';
/* Room persistence + Demo 1.4-B event log (plan §6.3).
   Primary: node:sqlite. Fallback: JSON + NDJSON append/fsync.
   Identical semantics: appendEvent/loadEvents/truncateEvents.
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
    appendEvent(code,event){
      const playerId=event.playerId||null;
      const shotSeq=Number.isInteger(event.shotSeq)?event.shotSeq:null;
      const existing=bySeq.get(code,event.eventSeq)||
        (playerId!=null&&shotSeq!=null?byShot.get(code,playerId,shotSeq):null);
      if(existing){const ev=rowToEvent(existing,0);
        if(ev.eventSeq===event.eventSeq&&ev.type===event.type)return ev;
        throw new LogCorruptError({failureType:'duplicate-conflict',corruptEventSeq:event.eventSeq,snapshotBoundary:0});}
      const payloadObj=Object.assign({},event);delete payloadObj.eventSeq;delete payloadObj.type;
      const payload=JSON.stringify({type:event.type,payload:payloadObj});
      const checksum=eventChecksum(code,event.eventSeq,playerId,shotSeq,payload);
      db.exec('BEGIN');
      try{ins.run(code,event.eventSeq,playerId,shotSeq,payload,checksum);db.exec('COMMIT');}
      catch(e){try{db.exec('ROLLBACK');}catch(err){}throw e;}
      return event;},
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
  return{kind:'json-fallback',dbPath,eventsDir,
    loadAll(){return Object.keys(map).map(code=>({code,data:map[code]}));},
    upsert(code,data){map[code]=data;flush();},
    remove(code){delete map[code];flush();try{fs.unlinkSync(eventFile(code));}catch(e){}},
    appendEvent(code,event){
      const{events,corrupt}=readRaw(code,0,false);
      if(corrupt){preserveCorrupt(code);throw new LogCorruptError(corrupt);}
      const existing=events.find(e=>e.eventSeq===event.eventSeq||
        (event.playerId&&e.playerId===event.playerId&&e.shotSeq===event.shotSeq));
      if(existing){
        if(existing.eventSeq===event.eventSeq&&existing.type===event.type)return existing;
        throw new LogCorruptError({failureType:'duplicate-conflict',corruptEventSeq:event.eventSeq,snapshotBoundary:0});}
      const payload=Object.assign({},event);delete payload.eventSeq;delete payload.type;
      const rec={eventSeq:event.eventSeq,type:event.type,payload,
        crc:lineCrc(event.eventSeq,event.type,payload)};
      const f=eventFile(code);const isNew=!fs.existsSync(f);
      const fd=fs.openSync(f,'a');
      try{fs.writeSync(fd,JSON.stringify(rec)+'\n');fs.fsyncSync(fd);}
      finally{fs.closeSync(fd);}
      if(isNew){const dfd=fs.openSync(eventsDir,'r');
        try{fs.fsyncSync(dfd);}finally{fs.closeSync(dfd);}}
      return event;},
    loadEvents(code,boundary){boundary=boundary||0;
      const{events,corrupt}=readRaw(code,boundary);
      if(corrupt){preserveCorrupt(code);return{events:[],corrupt};}
      return{events:events.filter(e=>e.eventSeq>boundary),all:events,corrupt:null};},
    truncateEvents(code,upto){
      const{events,corrupt}=readRaw(code,0,false);
      if(corrupt){preserveCorrupt(code);throw new LogCorruptError(corrupt);}
      const keep=events.filter(e=>e.eventSeq>upto);
      const f=eventFile(code),tmp=f+'.tmp';
      const body=keep.map(e=>{const payload=Object.assign({},e);
        delete payload.eventSeq;delete payload.type;
        return JSON.stringify({eventSeq:e.eventSeq,type:e.type,payload,
          crc:lineCrc(e.eventSeq,e.type,payload)});}).join('\n');
      try{
        fs.writeFileSync(tmp,body?body+'\n':'');
        const fd=fs.openSync(tmp,'r');
        try{fs.fsyncSync(fd);}finally{fs.closeSync(fd);}
        fs.renameSync(tmp,f);
        // The rename itself is only durable once the parent
        // directory is fsynced; any failure above or here throws,
        // so callers never see a false truncate success.
        const dfd=fs.openSync(path.dirname(f),'r');
        try{fs.fsyncSync(dfd);}finally{fs.closeSync(dfd);}
      }catch(e){
        try{fs.unlinkSync(tmp);}catch(err){}
        throw e;
      }},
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
