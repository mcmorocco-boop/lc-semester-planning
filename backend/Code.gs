/**
 * LC Semester Planning backend — AIESEC in Morocco
 *
 * Paste this whole file into Extensions → Apps Script of the Google Sheet,
 * run setup() once, then Deploy → New deployment → Web app
 * (Execute as: Me · Who has access: Anyone). See backend/SETUP.md.
 *
 * This Sheet can be shared with the Pre-Planning tool (lc-prereplanning):
 * every row now carries a Tool column ('nlc' for this tool's own saves,
 * 'preplanning' for the other tool's), so one Sheet/Web-app can serve both
 * sites and either one can read the other's saved answers for the same LC.
 * If this project previously ran without a Tool column, run migrateAddTool()
 * once before anything else — it is safe to run more than once.
 *
 * Tabs this script creates and uses:
 *   Config      key / value           MC password, deadline, secret
 *   Passwords   LC / password         one row per LC
 *   Sections    one row per tool + LC + module (status, timestamps, data as JSON)
 *   Feedback    MC feedback per tool + LC + module
 */

const LCS = ['Agadir','Ben Guerir','Casablanca','El Jadida','Marrakech','Meknes','Oujda','Rabat','Tangier'];
const CHUNK = 45000;          // a Sheets cell holds 50,000 characters; data is split across cells
const DATA_COLS = 10;         // up to 10 chunks ≈ 450,000 characters per section — this tool holds a lot
const DEFAULT_TOOL = 'nlc';   // this site's own tool id in the shared Sections sheet
const SECTION_HEAD = ['Key','Tool','LC','Module','Status','Updated','Submitted','Updated by'];

/* ================= EB roster (who may log in for an LC) =================
 * LC logins need the person's full name as written in the national contact
 * list. The list is read live (cached 10 minutes) from the National Contact
 * List: tab "EBs 27.28" (LCVPs, in blocks per function) and tab
 * "Presidents 27.28" (LCPs). Override with Config keys roster_sheet_id,
 * roster_eb_tab, roster_lcp_tab. Matching ignores case, accents and extra
 * spaces, nothing else. */
const ROSTER_DEFAULT = {id:'1boKrLwalWMgUuajLSnbIjTNwIeE3aAaugKZfb5vGMrU', eb:'EBs 27.28', lcp:'Presidents 27.28'};
const LC_ALIASES = {'marrakesh':'Marrakech', 'tanger':'Tangier'};
const ROLES_BY_BLOCK = {ogv:['ogv'], ogt:['ogta','ogte'], igv:['icx'], icx:['icx'], mkt:['mkt'], tm:['tmim'], finance:['fl'], 'f&l':['fl'], 'bd&ewa':['bdewa']};
function normName(s){ return String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/\s+/g,' ').trim(); }
function cleanName(s){ return String(s||'').replace(/\s+/g,' ').trim(); }
function canonLc(s){ const t=String(s||'').trim().toLowerCase(); if(LC_ALIASES[t]) return LC_ALIASES[t]; return LCS.find(l=>l.toLowerCase()===t)||null; }
function parseRoster(ebRows, lcpRows){
  const map = {};
  const add = (lc, name, roles)=>{ const k = lc+'|'+normName(name); if(!map[k]) map[k] = {lc, name:cleanName(name), roles:[]}; roles.forEach(r=>{ if(map[k].roles.indexOf(r)<0) map[k].roles.push(r); }); };
  (lcpRows||[]).forEach(r=>{ const lc = canonLc(r[1]); if(lc && cleanName(r[2])) add(lc, r[2], ['lcp']); });
  let block = null, skipNextHeader = false;
  (ebRows||[]).forEach(r=>{
    const b = String(r[1]||'').trim(); if(!b) return;
    if(/^bd\s*&\s*ewa$/i.test(b)){ block = 'bd&ewa'; skipNextHeader = true; return; }
    if(/^vice[\s-]*presidents?\b/i.test(b)){ if(skipNextHeader){ skipNextHeader = false; return; } block = b.split(/\s+/).pop().toLowerCase(); return; }
    const lc = canonLc(b), name = cleanName(r[2]);
    if(lc && name && ROLES_BY_BLOCK[block]) add(lc, name, ROLES_BY_BLOCK[block]);
  });
  return Object.keys(map).map(k=>map[k]);
}
function roster(){
  const cache = CacheService.getScriptCache();
  const hit = cache.get('roster_v1'); if(hit) return JSON.parse(hit);
  const c = config();
  const ss = SpreadsheetApp.openById(String(c.roster_sheet_id||ROSTER_DEFAULT.id).trim());
  const tab = n => { const sh = ss.getSheetByName(n); if(!sh) throw new Error('roster_tab_missing: '+n); return sh.getDataRange().getValues(); };
  const list = parseRoster(tab(String(c.roster_eb_tab||ROSTER_DEFAULT.eb).trim()), tab(String(c.roster_lcp_tab||ROSTER_DEFAULT.lcp).trim()));
  cache.put('roster_v1', JSON.stringify(list), 600);
  return list;
}
// Run from the editor after the contact list changes, to drop the 10-minute cache.
function refreshRoster(){ CacheService.getScriptCache().remove('roster_v1'); return roster().length + ' EB members loaded'; }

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
  sheet('Feedback', ['Key','Tool','LC','Module','Feedback','Updated']);
  const def = ss.getSheetByName('Sheet1'); if(def && ss.getSheets().length > 1 && def.getLastRow()===0) ss.deleteSheet(def);
  return 'Setup done. Now change the MC password and the LC passwords, then deploy as a web app.';
}

// One-time migration for a Sheet that was set up before the Tool column
// existed: inserts a 'Tool' column (defaulting every existing row to 'nlc')
// into Sections and Feedback, and rewrites each row's Key to include it.
// Safe to run more than once — it does nothing once the column is already there.
function migrateAddTool(){
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let touched = [];
  ['Sections','Feedback'].forEach(name=>{
    const sh = ss.getSheetByName(name); if(!sh) return;
    const head = sh.getRange(1,1,1,sh.getLastColumn()).getValues()[0];
    if(head[1]==='Tool') return; // already migrated
    sh.insertColumnAfter(1);
    sh.getRange(1,2).setValue('Tool');
    const n = sh.getLastRow();
    if(n>=2){
      const keys = sh.getRange(2,1,n-1,1).getValues();
      sh.getRange(2,2,n-1,1).setValues(keys.map(()=>[DEFAULT_TOOL]));
      sh.getRange(2,1,n-1,1).setValues(keys.map(k=>[[DEFAULT_TOOL, k[0]].join('|')]));
    }
    touched.push(name);
  });
  return touched.length ? ('Migrated: '+touched.join(', ')) : 'Nothing to migrate — Tool column already present.';
}

/* ================= HTTP entry points ================= */
function doGet(){ return json({ok:true, service:'LC Semester Planning backend'}); }
function doPost(e){
  let req = {};
  try{ req = JSON.parse(e.postData.contents || '{}'); }catch(err){ return json({ok:false, error:'bad_request'}); }
  try{
    const handlers = {login, load, save, submit, feedback, overview, tr_load, tr_save, tr_photo, tr_done, tr_photo_get, pp_load, pp_save, pp_photo, pp_done, mc_check, mc_data, mc_photo};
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
function makeToken(kind, lc, c, name){
  const payload = kind + '|' + (lc||'') + (name ? '|' + name : '');
  return Utilities.base64EncodeWebSafe(payload).replace(/=+$/,'') + '.' + sign(payload, c.secret);
}
function readToken(token, c){
  if(!token || token.indexOf('.')<0) throw new Error('not_logged_in');
  const [p, sig] = token.split('.');
  const payload = Utilities.newBlob(Utilities.base64DecodeWebSafe(p + '==='.slice((p.length+3)%4))).getDataAsString();
  if(sign(payload, c.secret) !== sig) throw new Error('not_logged_in');
  const parts = payload.split('|');
  return {kind:parts[0], lc:parts[1], name:parts.slice(2).join('|')||null};
}

function login(req){
  const c = config();
  const pw = String(req.password||'').trim().toLowerCase();
  if(!pw) return {ok:false, error:'wrong_password'};
  if(String(c.mc_password||'').trim().toLowerCase() === pw) return {ok:true, kind:'mc', lc:null, token:makeToken('mc','',c), deadline:deadlineIso(c)};
  const rows = SpreadsheetApp.getActive().getSheetByName('Passwords').getDataRange().getValues().slice(1);
  for(const [lc, p] of rows){
    if(lc && String(p).trim().toLowerCase() === pw){
      const want = normName(req.name);
      if(!want) return {ok:false, error:'name_required', lc:String(lc)};
      let list; try{ list = roster(); }catch(err){ return {ok:false, error:'roster_unavailable', detail:String(err && err.message || err)}; }
      const me = list.find(x=> x.lc===String(lc) && normName(x.name)===want);
      if(!me) return {ok:false, error:'name_not_found', lc:String(lc)};
      return {ok:true, kind:'lc', lc:String(lc), name:me.name, roles:me.roles, token:makeToken('lc',String(lc),c,me.name), deadline:deadlineIso(c)};
    }
  }
  return {ok:false, error:'wrong_password'};
}

/* ================= sections ================= */
function sectionsSheet(){ return SpreadsheetApp.getActive().getSheetByName('Sections'); }
function keyOf(tool, lc, module){ return [tool, lc, module].join('|'); }
function findRow(sh, key){
  const n = sh.getLastRow(); if(n < 2) return -1;
  const keys = sh.getRange(2,1,n-1,1).getValues();
  for(let i=0;i<keys.length;i++) if(keys[i][0]===key) return i+2;
  return -1;
}
function rowToSection(r){
  const chunks = r.slice(SECTION_HEAD.length).join('');
  let data = null; try{ data = chunks ? JSON.parse(chunks) : null; }catch(e){}
  return {tool:r[1]||DEFAULT_TOOL, lc:r[2], module:r[3], status:r[4]||'in_progress',
          updated: r[5] instanceof Date ? r[5].toISOString() : (r[5]||null),
          submitted: r[6] instanceof Date ? r[6].toISOString() : (r[6]||null),
          by: r[7]||null, data};
}
function allSections(){
  const sh = sectionsSheet(); const n = sh.getLastRow(); if(n<2) return [];
  return sh.getRange(2,1,n-1,SECTION_HEAD.length+DATA_COLS).getValues().filter(r=>r[0]).map(rowToSection);
}
function allFeedback(){
  const sh = SpreadsheetApp.getActive().getSheetByName('Feedback'); const n = sh.getLastRow(); if(n<2) return [];
  return sh.getRange(2,1,n-1,6).getValues().filter(r=>r[0]).map(r=>({tool:r[1]||DEFAULT_TOOL, lc:r[2], module:r[3], text:r[4],
    updated: r[5] instanceof Date ? r[5].toISOString() : r[5]}));
}

// LC: every section of its own LC. MC: pass lc, or omit for every LC (overview only — load still needs an lc for the full data).
// req.tool lets a caller read another tool's saved answers for the same LC
// (read-only cross-tool use — e.g. NLC Day 1 showing a role's Pre-Planning
// answers). Omitted, it defaults to this site's own tool.
function load(req){
  const c = config(); const who = readToken(req.token, c);
  const lc = who.kind==='mc' ? (req.lc||null) : who.lc;
  const tool = req.tool || DEFAULT_TOOL;
  const want = s => s.tool===tool && (!lc || s.lc===lc) && (!req.module || s.module===req.module);
  return {ok:true, kind:who.kind, deadline:deadlineIso(c), locked: who.kind==='lc' && deadlinePassed(c),
          sections: allSections().filter(want), feedback: allFeedback().filter(want)};
}

function save(req){
  const c = config(); const who = readToken(req.token, c);
  const lc = who.kind==='mc' ? req.lc : who.lc;
  const tool = DEFAULT_TOOL; // a site only ever saves into its own tool's rows
  if(!lc || !req.module) return {ok:false, error:'missing_fields'};
  if(who.kind==='lc' && deadlinePassed(c)) return {ok:false, error:'deadline_passed'};
  const text = JSON.stringify(req.data==null ? {} : req.data);
  if(text.length > CHUNK*DATA_COLS) return {ok:false, error:'too_large'};
  const chunks = Array.from({length:DATA_COLS},(_,i)=>text.slice(i*CHUNK,(i+1)*CHUNK));
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try{
    const sh = sectionsSheet(); const key = keyOf(tool, lc, req.module);
    const now = new Date(); let row = findRow(sh, key);
    let status = 'in_progress', submitted = '';
    if(row > 0){ const prev = sh.getRange(row,5,1,2).getValues()[0]; status = prev[0]||status; submitted = prev[1]||''; }
    else row = sh.getLastRow()+1;
    sh.getRange(row,1,1,SECTION_HEAD.length+DATA_COLS).setValues([[key, tool, lc, req.module, status, now, submitted, who.name||req.by||who.kind].concat(chunks)]);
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
    const sh = sectionsSheet(); const row = findRow(sh, keyOf(DEFAULT_TOOL, lc, req.module));
    if(row < 0) return {ok:false, error:'nothing_saved_yet'};
    const now = new Date();
    sh.getRange(row,5,1,2).setValues([[req.reopen ? 'in_progress' : 'final', req.reopen ? '' : now]]);
    return {ok:true, status: req.reopen ? 'in_progress' : 'final'};
  } finally { lock.releaseLock(); }
}

function feedback(req){
  const c = config(); const who = readToken(req.token, c);
  if(who.kind!=='mc') return {ok:false, error:'mc_only'};
  const sh = SpreadsheetApp.getActive().getSheetByName('Feedback');
  const key = keyOf(DEFAULT_TOOL, req.lc, req.module);
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try{
    let row = findRow(sh, key); if(row<0) row = sh.getLastRow()+1;
    sh.getRange(row,1,1,6).setValues([[key, DEFAULT_TOOL, req.lc, req.module, String(req.text||''), new Date()]]);
    return {ok:true};
  } finally { lock.releaseLock(); }
}

// MC tracker: status of every LC × module, without the heavy data. Scoped to
// this site's own tool — the other tool has its own MC login and overview.
function overview(req){
  const c = config(); const who = readToken(req.token, c);
  if(who.kind!=='mc') return {ok:false, error:'mc_only'};
  return {ok:true, deadline:deadlineIso(c), lcs:LCS,
    sections: allSections().filter(s=>s.tool===DEFAULT_TOOL).map(s=>({lc:s.lc, module:s.module, status:s.status, updated:s.updated, submitted:s.submitted}))};
}


/* ================= EB to EB transition (lc-prereplanning) =================
 * The transition pages log in with the Pre-Planning passwords (<lc>2728, no
 * spaces) and send lc + password with every call. Three tabs, created on
 * first use:
 *   Transitions        LC|role · answers (JSON chunks) · status draft/done/analysed · Done at
 *   Checkouts          LC|role · the handover-session photo (JPEG data URL in chunks)
 *   TransitionOutputs  LC|role · the analysis written by the hourly Claude run (JSON chunks)
 * After Done the answers are frozen; the MC can reopen by setting Status back to draft.
 */
const TR_HEAD = ['Key','LC','Role','Status','Updated','Done at'];
const PH_HEAD = ['Key','LC','Role','Uploaded'];
const OUT_HEAD = ['Key','LC','Role','Created'];
const TR_ROLES = ['ogv','ogt','igv','mkt','tm','fnl'];
function trSheet(name, head){
  const ss = SpreadsheetApp.getActive(); let sh = ss.getSheetByName(name);
  if(!sh){ sh = ss.insertSheet(name); sh.getRange(1,1,1,head.length).setValues([head]).setFontWeight('bold'); sh.setFrozenRows(1); }
  return sh;
}
function trAuth(req){
  const lc = canonLc(req.lc);
  if(!lc) throw new Error('not_logged_in');
  const want = lc.toLowerCase().replace(/\s+/g,'') + '2728';
  const pw = String(req.pw||'').trim().toLowerCase();
  const mc = String(config().mc_password||'').trim().toLowerCase();
  if(pw !== want && !(mc && pw === mc)) throw new Error('not_logged_in');
  if(TR_ROLES.indexOf(req.role) < 0) throw new Error('bad_role');
  return {lc, role:req.role, key: lc + '|' + req.role};
}
function trRead(sh, head, key){
  const row = findRow(sh, key); if(row < 0) return null;
  const r = sh.getRange(row,1,1,head.length+DATA_COLS).getValues()[0];
  return {row, r, text: r.slice(head.length).join('')};
}
function trWrite(sh, head, row, cells, text){
  if(text.length > CHUNK*DATA_COLS) throw new Error('too_large');
  const chunks = Array.from({length:DATA_COLS},(_,i)=>text.slice(i*CHUNK,(i+1)*CHUNK));
  if(row < 0) row = sh.getLastRow()+1;
  sh.getRange(row,1,1,head.length+DATA_COLS).setValues([cells.concat(chunks)]);
}
function iso(v){ return v instanceof Date ? v.toISOString() : (v||null); }

function tr_load(req){
  const a = trAuth(req);
  const t = trRead(trSheet('Transitions',TR_HEAD), TR_HEAD, a.key);
  const ph = trRead(trSheet('Checkouts',PH_HEAD), PH_HEAD, a.key);
  const out = trRead(trSheet('TransitionOutputs',OUT_HEAD), OUT_HEAD, a.key);
  let data = null, output = null;
  try{ data = t && t.text ? JSON.parse(t.text) : null; }catch(e){}
  try{ output = out && out.text ? JSON.parse(out.text) : null; }catch(e){}
  return {ok:true, lc:a.lc, role:a.role, data,
    status: t ? (t.r[3]||'draft') : 'draft', updated: t ? iso(t.r[4]) : null, doneAt: t ? iso(t.r[5]) : null,
    photo: ph ? {uploaded: iso(ph.r[3])} : null, output, outputAt: out ? iso(out.r[3]) : null};
}
function tr_save(req){
  const a = trAuth(req);
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try{
    const sh = trSheet('Transitions',TR_HEAD); const t = trRead(sh, TR_HEAD, a.key);
    const status = t ? (t.r[3]||'draft') : 'draft';
    if(status !== 'draft') return {ok:false, error:'already_done', status};
    const now = new Date();
    trWrite(sh, TR_HEAD, t ? t.row : -1, [a.key, a.lc, a.role, 'draft', now, ''], JSON.stringify(req.data||{}));
    return {ok:true, updated: now.toISOString()};
  } finally { lock.releaseLock(); }
}
function tr_photo(req){
  const a = trAuth(req);
  const img = String(req.image||'');
  if(!/^data:image\/(jpeg|png|webp);base64,/.test(img)) return {ok:false, error:'bad_image'};
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try{
    const t = trRead(trSheet('Transitions',TR_HEAD), TR_HEAD, a.key);
    if(t && t.r[3] && t.r[3] !== 'draft') return {ok:false, error:'already_done'};
    const sh = trSheet('Checkouts',PH_HEAD); const ph = trRead(sh, PH_HEAD, a.key);
    const now = new Date();
    trWrite(sh, PH_HEAD, ph ? ph.row : -1, [a.key, a.lc, a.role, now], img);
    return {ok:true, uploaded: now.toISOString()};
  } finally { lock.releaseLock(); }
}
function tr_photo_get(req){
  const a = trAuth(req);
  const ph = trRead(trSheet('Checkouts',PH_HEAD), PH_HEAD, a.key);
  return {ok:true, image: ph ? ph.text : null};
}
function tr_done(req){
  const a = trAuth(req);
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try{
    const ph = trRead(trSheet('Checkouts',PH_HEAD), PH_HEAD, a.key);
    if(!ph || !ph.text) return {ok:false, error:'photo_required'};
    const sh = trSheet('Transitions',TR_HEAD); const t = trRead(sh, TR_HEAD, a.key);
    if(t && t.r[3] && t.r[3] !== 'draft') return {ok:true, status:t.r[3], doneAt: iso(t.r[5])};
    const now = new Date();
    const text = req.data ? JSON.stringify(req.data) : (t ? t.text : '{}');
    trWrite(sh, TR_HEAD, t ? t.row : -1, [a.key, a.lc, a.role, 'done', now, now], text);
    return {ok:true, status:'done', doneAt: now.toISOString()};
  } finally { lock.releaseLock(); }
}
// Run once from the editor to create the three tabs ahead of time (optional — they are created on first use).
function setupTransitions(){ trSheet('Transitions',TR_HEAD); trSheet('Checkouts',PH_HEAD); trSheet('TransitionOutputs',OUT_HEAD); return 'ok'; }


/* ================= Pre-Planning (lc-prereplanning) =================
 * Same passwords and chunking as the transition. Every seat saves its own row in
 * "PrePlanning" (Key = LC|role); the shared EB Identity page is the row LC|eb_identity.
 * Done needs ONE photo of the whole EB together, shared by the LC (Checkouts, key pp|LC|eb).
 * LCVP analyses are written to "PrePlanningOutputs" per seat; the LCP's row there is the
 * LC-wide analysis, written only once every seat (minus seats the LCP marked vacant) is done.
 */
const PP_ROLES = ['lcp','ogv','ogt','icx','mkt','tm','fnl','bd'];
function ppAuth(req, allowShared){
  const ok = PP_ROLES.indexOf(req.role) >= 0 || (allowShared && req.role === 'eb_identity');
  const a = trAuth(Object.assign({}, req, {role:'ogv'}));     // password + LC check
  if(!ok) throw new Error('bad_role');
  return {lc:a.lc, role:req.role, key:a.lc + '|' + req.role, photoKey:'pp|' + a.lc + '|eb'};
}
function ppRows(lc){
  const sh = trSheet('PrePlanning', TR_HEAD); const n = sh.getLastRow(); const out = {};
  if(n < 2) return out;
  sh.getRange(2,1,n-1,TR_HEAD.length).getValues().forEach(r=>{ if(r[1]===lc) out[r[2]] = {status:r[3]||'draft', updated:iso(r[4]), doneAt:iso(r[5])}; });
  return out;
}
function pp_load(req){
  const a = ppAuth(req, false);
  const sh = trSheet('PrePlanning', TR_HEAD);
  const t = trRead(sh, TR_HEAD, a.key), eb = trRead(sh, TR_HEAD, a.lc + '|eb_identity');
  const ph = trRead(trSheet('Checkouts',PH_HEAD), PH_HEAD, a.photoKey);
  const out = trRead(trSheet('PrePlanningOutputs',OUT_HEAD), OUT_HEAD, a.key);
  const parse = x => { try{ return x && x.text ? JSON.parse(x.text) : null; }catch(e){ return null; } };
  return {ok:true, lc:a.lc, role:a.role, data:parse(t), eb:parse(eb),
    status: t ? (t.r[3]||'draft') : 'draft', doneAt: t ? iso(t.r[5]) : null,
    seats: ppRows(a.lc), photo: ph ? {uploaded: iso(ph.r[3])} : null,
    output: parse(out), outputAt: out ? iso(out.r[3]) : null};
}
function pp_save(req){
  const a = ppAuth(req, true);
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try{
    const sh = trSheet('PrePlanning', TR_HEAD); const t = trRead(sh, TR_HEAD, a.key);
    const status = t ? (t.r[3]||'draft') : 'draft';
    if(a.role !== 'eb_identity' && status !== 'draft') return {ok:false, error:'already_done', status};
    const now = new Date();
    trWrite(sh, TR_HEAD, t ? t.row : -1, [a.key, a.lc, a.role, a.role==='eb_identity' ? 'shared' : 'draft', now, ''], JSON.stringify(req.data||{}));
    return {ok:true, updated: now.toISOString()};
  } finally { lock.releaseLock(); }
}
function pp_photo(req){
  const a = ppAuth(req, false);
  const img = String(req.image||'');
  if(!/^data:image\/(jpeg|png|webp);base64,/.test(img)) return {ok:false, error:'bad_image'};
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try{
    const sh = trSheet('Checkouts',PH_HEAD); const ph = trRead(sh, PH_HEAD, a.photoKey);
    const now = new Date();
    trWrite(sh, PH_HEAD, ph ? ph.row : -1, [a.photoKey, a.lc, 'eb (pre-planning)', now], img);
    return {ok:true, uploaded: now.toISOString()};
  } finally { lock.releaseLock(); }
}
function pp_done(req){
  const a = ppAuth(req, false);
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try{
    const ph = trRead(trSheet('Checkouts',PH_HEAD), PH_HEAD, a.photoKey);
    if(!ph || !ph.text) return {ok:false, error:'photo_required'};
    const sh = trSheet('PrePlanning', TR_HEAD); const t = trRead(sh, TR_HEAD, a.key);
    if(t && t.r[3] && t.r[3] !== 'draft') return {ok:true, status:t.r[3], doneAt: iso(t.r[5])};
    const now = new Date();
    const text = req.data ? JSON.stringify(req.data) : (t ? t.text : '{}');
    trWrite(sh, TR_HEAD, t ? t.row : -1, [a.key, a.lc, a.role, 'done', now, now], text);
    return {ok:true, status:'done', doneAt: now.toISOString(), seats: ppRows(a.lc)};
  } finally { lock.releaseLock(); }
}
function setupPrePlanning(){ trSheet('PrePlanning',TR_HEAD); trSheet('PrePlanningOutputs',OUT_HEAD); trSheet('Checkouts',PH_HEAD); return 'ok'; }


/* ================= MC overview (lc-prereplanning /mc/) =================
 * The MC password (Config → mc_password) unlocks every LC's transition and
 * pre-planning answers, statuses, analyses and photos, plus the national
 * analyses the hourly Claude run writes to "NationalOutputs" (Key = transition | preplanning).
 */
const NAT_HEAD = ['Key','Created'];
function mcAuth(req){
  const mc = String(config().mc_password||'').trim().toLowerCase();
  if(!mc || String(req.pw||'').trim().toLowerCase() !== mc) throw new Error('not_logged_in');
}
function mc_check(req){ mcAuth(req); return {ok:true, kind:'mc'}; }
function allRows(name, head){
  const sh = trSheet(name, head); const n = sh.getLastRow(); if(n < 2) return [];
  return sh.getRange(2,1,n-1,head.length+DATA_COLS).getValues().filter(r=>r[0]).map(r=>{
    const text = r.slice(head.length).join(''); let data = null; try{ data = text ? JSON.parse(text) : null; }catch(e){}
    return {r, data};
  });
}
function mc_data(req){
  mcAuth(req);
  const pp = req.tool === 'preplanning';
  const rows = allRows(pp ? 'PrePlanning' : 'Transitions', TR_HEAD).map(x=>({key:x.r[0], lc:x.r[1], role:x.r[2], status:x.r[3]||'draft',
    updated:iso(x.r[4]), doneAt:iso(x.r[5]), data:x.data}));
  const outputs = allRows(pp ? 'PrePlanningOutputs' : 'TransitionOutputs', OUT_HEAD).map(x=>({key:x.r[0], lc:x.r[1], role:x.r[2], created:iso(x.r[3]), output:x.data}));
  const photos = allRows('Checkouts', PH_HEAD).map(x=>({key:x.r[0], lc:x.r[1], role:x.r[2], uploaded:iso(x.r[3])}))
    .filter(p=> pp ? p.key.indexOf('pp|')===0 : p.key.indexOf('pp|')!==0);
  const nat = trRead(trSheet('NationalOutputs', NAT_HEAD), NAT_HEAD, pp ? 'preplanning' : 'transition');
  let national = null; try{ national = nat && nat.text ? JSON.parse(nat.text) : null; }catch(e){}
  return {ok:true, tool: pp ? 'preplanning' : 'transition', lcs: LCS, rows, outputs, photos, national, nationalAt: nat ? iso(nat.r[1]) : null};
}
function mc_photo(req){
  mcAuth(req);
  const ph = trRead(trSheet('Checkouts',PH_HEAD), PH_HEAD, String(req.key||''));
  return {ok:true, image: ph ? ph.text : null};
}
function setupNational(){ trSheet('NationalOutputs', NAT_HEAD); return 'ok'; }
