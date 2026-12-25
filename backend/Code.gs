/**
 * LC Semester Planning backend — AIESEC in Morocco
 *
 * Paste this whole file into Extensions → Apps Script of the Google Sheet,
 * run setup() once, then Deploy → New deployment → Web app
 * (Execute as: Me · Who has access: Anyone). See backend/SETUP.md.
 *
 * Tabs this script creates and uses:
 *   Config      key / value     MC password, deadline, secret
 *   Passwords   LC / password   one row per LC
 *   Sections    one row per LC + module (status, timestamps, data as JSON)
 *   Feedback    MC feedback per LC + module
 */

const LCS = ['Agadir','Ben Guerir','Casablanca','El Jadida','Marrakech','Meknes','Oujda','Rabat','Tangier'];
const CHUNK = 45000;          // a Sheets cell holds 50,000 characters; data is split across cells
const DATA_COLS = 10;         // up to 10 chunks ≈ 450,000 characters per section — this tool holds a lot
const SECTION_HEAD = ['Key','LC','Module','Status','Updated','Submitted','Updated by'];

/* ================= setup (run once) ================= */
function setup(){
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = (name, head) => {
    let sh = ss.getSheetByName(name);
    if(!sh){ sh = ss.insertSheet(name); sh.getRange(1,1,1,head.length).setValues([head]).setFontWeight('bold'); sh.setFrozenRows(1); }
    return sh;
  };
  const cfg = sheet('Config', ['Key','Value','What it does']);
  if(cfg.getLastRow() < 2){
    cfg.getRange(2,1,3,3).setValues([
      ['mc_password', 'change-me-mc', 'Password the MC/coach uses to view every LC'],
      ['deadline', '', 'Leave empty for no deadline. Otherwise a date, e.g. 2027-01-15 23:59. After it, LCs can no longer edit.'],
      ['secret', Utilities.getUuid(), 'Signs login sessions. Changing it logs everyone out.'],
    ]);
  }
  const pw = sheet('Passwords', ['LC','Password']);
  if(pw.getLastRow() < 2){
    pw.getRange(2,1,LCS.length,2).setValues(LCS.map(lc=>[lc, lc.toLowerCase().replace(/\s+/g,'')+'2526']));
  }
  const head = SECTION_HEAD.concat(Array.from({length:DATA_COLS},(_,i)=>'Data '+(i+1)));
  sheet('Sections', head);
  sheet('Feedback', ['Key','LC','Module','Feedback','Updated']);
  const def = ss.getSheetByName('Sheet1'); if(def && ss.getSheets().length > 1 && def.getLastRow()===0) ss.deleteSheet(def);
  return 'Setup done. Now change the MC password and the LC passwords, then deploy as a web app.';
}

/* ================= HTTP entry points ================= */
function doGet(){ return json({ok:true, service:'LC Semester Planning backend'}); }
function doPost(e){
  let req = {};
  try{ req = JSON.parse(e.postData.contents || '{}'); }catch(err){ return json({ok:false, error:'bad_request'}); }
  try{
    const handlers = {login, load, save, submit, feedback, overview};
    const h = handlers[req.action];
    if(!h) return json({ok:false, error:'unknown_action'});
    return json(h(req));
  }catch(err){
    return json({ok:false, error:String(err && err.message || err)});
  }
}
function json(o){ return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

/* ================= config & auth ================= */
function config(){
  const rows = SpreadsheetApp.getActive().getSheetByName('Config').getDataRange().getValues().slice(1);
  const c = {}; rows.forEach(r=>{ if(r[0]) c[String(r[0]).trim()] = r[1]; }); return c;
}
function deadlinePassed(c){
  const d = c.deadline; if(d==='' || d==null) return false;
  const t = (d instanceof Date) ? d : new Date(String(d).replace(' ','T'));
  return !isNaN(t) && Date.now() > t.getTime();
}
function deadlineIso(c){
  const d = c.deadline; if(d==='' || d==null) return null;
  const t = (d instanceof Date) ? d : new Date(String(d).replace(' ','T'));
  return isNaN(t) ? null : t.toISOString();
}
function sign(payload, secret){
  const raw = Utilities.computeHmacSha256Signature(payload, String(secret));
  return Utilities.base64EncodeWebSafe(raw).replace(/=+$/,'');
}
function makeToken(kind, lc, c){
  const payload = kind + '|' + (lc||'');
  return Utilities.base64EncodeWebSafe(payload).replace(/=+$/,'') + '.' + sign(payload, c.secret);
}
function readToken(token, c){
  if(!token || token.indexOf('.')<0) throw new Error('not_logged_in');
  const [p, sig] = token.split('.');
  const payload = Utilities.newBlob(Utilities.base64DecodeWebSafe(p + '==='.slice((p.length+3)%4))).getDataAsString();
  if(sign(payload, c.secret) !== sig) throw new Error('not_logged_in');
  const [kind, lc] = payload.split('|');
  return {kind, lc};
}

function login(req){
  const c = config();
  const pw = String(req.password||'').trim().toLowerCase();
  if(!pw) return {ok:false, error:'wrong_password'};
  if(String(c.mc_password||'').trim().toLowerCase() === pw) return {ok:true, kind:'mc', lc:null, token:makeToken('mc','',c), deadline:deadlineIso(c)};
  const rows = SpreadsheetApp.getActive().getSheetByName('Passwords').getDataRange().getValues().slice(1);
  for(const [lc, p] of rows){
    if(lc && String(p).trim().toLowerCase() === pw) return {ok:true, kind:'lc', lc:String(lc), token:makeToken('lc',String(lc),c), deadline:deadlineIso(c)};
  }
  return {ok:false, error:'wrong_password'};
}

/* ================= sections ================= */
function sectionsSheet(){ return SpreadsheetApp.getActive().getSheetByName('Sections'); }
function keyOf(lc, module){ return [lc, module].join('|'); }
function findRow(sh, key){
  const n = sh.getLastRow(); if(n < 2) return -1;
  const keys = sh.getRange(2,1,n-1,1).getValues();
  for(let i=0;i<keys.length;i++) if(keys[i][0]===key) return i+2;
  return -1;
}
function rowToSection(r){
  const chunks = r.slice(SECTION_HEAD.length).join('');
  let data = null; try{ data = chunks ? JSON.parse(chunks) : null; }catch(e){}
  return {lc:r[1], module:r[2], status:r[3]||'in_progress',
          updated: r[4] instanceof Date ? r[4].toISOString() : (r[4]||null),
          submitted: r[5] instanceof Date ? r[5].toISOString() : (r[5]||null), data};
}
function allSections(){
  const sh = sectionsSheet(); const n = sh.getLastRow(); if(n<2) return [];
  return sh.getRange(2,1,n-1,SECTION_HEAD.length+DATA_COLS).getValues().filter(r=>r[0]).map(rowToSection);
}
function allFeedback(){
  const sh = SpreadsheetApp.getActive().getSheetByName('Feedback'); const n = sh.getLastRow(); if(n<2) return [];
  return sh.getRange(2,1,n-1,5).getValues().filter(r=>r[0]).map(r=>({lc:r[1], module:r[2], text:r[3],
    updated: r[4] instanceof Date ? r[4].toISOString() : r[4]}));
}

// LC: every section of its own LC. MC: pass lc, or omit for every LC (overview only — load still needs an lc for the full data).
function load(req){
  const c = config(); const who = readToken(req.token, c);
  const lc = who.kind==='mc' ? (req.lc||null) : who.lc;
  const want = s => (!lc || s.lc===lc) && (!req.module || s.module===req.module);
  return {ok:true, kind:who.kind, deadline:deadlineIso(c), locked: who.kind==='lc' && deadlinePassed(c),
          sections: allSections().filter(want), feedback: allFeedback().filter(want)};
}

function save(req){
  const c = config(); const who = readToken(req.token, c);
  const lc = who.kind==='mc' ? req.lc : who.lc;
  if(!lc || !req.module) return {ok:false, error:'missing_fields'};
  if(who.kind==='lc' && deadlinePassed(c)) return {ok:false, error:'deadline_passed'};
  const text = JSON.stringify(req.data==null ? {} : req.data);
  if(text.length > CHUNK*DATA_COLS) return {ok:false, error:'too_large'};
  const chunks = Array.from({length:DATA_COLS},(_,i)=>text.slice(i*CHUNK,(i+1)*CHUNK));
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try{
    const sh = sectionsSheet(); const key = keyOf(lc, req.module);
    const now = new Date(); let row = findRow(sh, key);
    let status = 'in_progress', submitted = '';
    if(row > 0){ const prev = sh.getRange(row,4,1,2).getValues()[0]; status = prev[0]||status; submitted = prev[1]||''; }
    else row = sh.getLastRow()+1;
    sh.getRange(row,1,1,SECTION_HEAD.length+DATA_COLS).setValues([[key, lc, req.module, status, now, submitted, req.by||who.kind].concat(chunks)]);
    return {ok:true, updated: now.toISOString(), status};
  } finally { lock.releaseLock(); }
}

// Mark a section final (or reopen it, MC only).
function submit(req){
  const c = config(); const who = readToken(req.token, c);
  const lc = who.kind==='mc' ? req.lc : who.lc;
  if(who.kind==='lc' && deadlinePassed(c)) return {ok:false, error:'deadline_passed'};
  if(req.reopen && who.kind!=='mc') return {ok:false, error:'mc_only'};
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try{
    const sh = sectionsSheet(); const row = findRow(sh, keyOf(lc, req.module));
    if(row < 0) return {ok:false, error:'nothing_saved_yet'};
    const now = new Date();
    sh.getRange(row,4,1,2).setValues([[req.reopen ? 'in_progress' : 'final', req.reopen ? '' : now]]);
    return {ok:true, status: req.reopen ? 'in_progress' : 'final'};
  } finally { lock.releaseLock(); }
}

function feedback(req){
  const c = config(); const who = readToken(req.token, c);
  if(who.kind!=='mc') return {ok:false, error:'mc_only'};
  const sh = SpreadsheetApp.getActive().getSheetByName('Feedback');
  const key = keyOf(req.lc, req.module);
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try{
    let row = findRow(sh, key); if(row<0) row = sh.getLastRow()+1;
    sh.getRange(row,1,1,5).setValues([[key, req.lc, req.module, String(req.text||''), new Date()]]);
    return {ok:true};
  } finally { lock.releaseLock(); }
}

// MC tracker: status of every LC × module, without the heavy data.
function overview(req){
  const c = config(); const who = readToken(req.token, c);
  if(who.kind!=='mc') return {ok:false, error:'mc_only'};
  return {ok:true, deadline:deadlineIso(c), lcs:LCS,
    sections: allSections().map(s=>({lc:s.lc, module:s.module, status:s.status, updated:s.updated, submitted:s.submitted}))};
}
