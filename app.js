/* LC Semester Planning — app shell, field renderer, and computed views.
 * Depends on schema.js (MODULES/ROLES/GROUPS) and sync.js (window.SYNC). */
(function(){
'use strict';

const LCS = ['Agadir','Ben Guerir','Casablanca','El Jadida','Marrakech','Meknes','Oujda','Rabat','Tangier'];
// Soft gate for the no-backend / not-yet-deployed case — matched case-insensitively.
const LC_PASSWORDS = Object.fromEntries(LCS.map(lc=>[lc, lc.toLowerCase().replace(/\s+/g,'')+'2526']));
const MC_PASSWORD = 'mc2526';

let STATE = { lc:null, role:null, kind:null, name:null, sections:[] }; // sections = cache of every saved doc for this LC

function el(tag, attrs, kids){
  const n = document.createElement(tag);
  if(attrs) for(const k in attrs){
    if(k==='class') n.className = attrs[k];
    else if(k==='html') n.innerHTML = attrs[k];
    else if(k.startsWith('on')) n.addEventListener(k.slice(2), attrs[k]);
    else n.setAttribute(k, attrs[k]);
  }
  (kids||[]).forEach(k=>{ if(k!=null) n.appendChild(typeof k==='string' ? document.createTextNode(k) : k); });
  return n;
}
function slug(s){ return String(s).toLowerCase().replace(/[^a-z0-9]+/g,'_').replace(/^_|_$/g,''); }
function lcSlug(lc){ return String(lc).toLowerCase().replace(/\s+/g,'-'); }
// Logo files are optional: drop a PNG at the given path and it shows up automatically,
// nothing to edit. Until then this silently hides the broken image — no layout break.
function logoImg(src, alt, cls){
  const img = el('img',{src, alt:alt||'', class:cls||'logo-img'});
  img.addEventListener('error', ()=>{ img.style.display='none'; }, {once:true});
  return img;
}
function lcLogo(lc, cls){
  const base = 'logos/lc/'+lcSlug(lc);
  const exts = ['.png','.jpg','.jpeg'];
  const img = el('img',{src:base+exts[0], alt:lc+' logo', class:cls||'logo-img'});
  let i = 0;
  img.addEventListener('error', function retry(){
    i++;
    if(i < exts.length) img.src = base+exts[i];
    else img.style.display = 'none';
  });
  return img;
}
const PRODUCT_CODES = ['ogv','ogta','ogte','igv','igta','igte','icx'];
function productCodeFromId(id){
  const m = String(id).match(/^(?:goal|strategy|jd)_(ogv|ogta|ogte|igv|igta|igte|icx)$/);
  return m ? m[1] : null;
}
// Official AIESEC exchange-program marks (from logos.aiesec.org) for everything
// but iCX, which has no official global mark — that one stays a drawn icon.
function productLogo(code, cls){
  const ext = code==='icx' ? 'svg' : 'png?c2'; // ?c2 = coloured marks (cache-bust from the white ones)
  return logoImg('logos/products/'+code+'.'+ext, code.toUpperCase()+' logo', cls);
}

/* ============================= AUTH ============================= */
function readAuth(){ return window.SYNC.auth(); }
function writeAuth(a){ window.SYNC.setAuth(a); }

async function doLogin(password, name){
  if(window.SYNC.enabled){
    const out = await window.SYNC.login(password, name);
    if(out.ok) return {ok:true, kind:out.kind, lc:out.lc, token:out.token, name:out.name||null, roles:out.roles||null};
    return {ok:false, error:out.error, lc:out.lc};
  }
  const pw = (password||'').trim().toLowerCase();
  if(MC_PASSWORD===pw) return {ok:true, kind:'mc', lc:null};
  for(const lc in LC_PASSWORDS) if(LC_PASSWORDS[lc]===pw) return {ok:true, kind:'lc', lc};
  return {ok:false};
}

function renderGate(){
  const root = document.getElementById('app');
  root.innerHTML = '';
  const card = el('div',{class:'gate-card'},[
    el('img',{src:'haki-logo.svg', alt:'AIESEC in Morocco'}),
    el('h1',{},['LC Semester Planning']),
    el('p',{class:'tag'},["Write your full name exactly as it appears in the national contact list, then your LC's password."]),
  ]);
  const nameInput = el('input',{type:'text', placeholder:'Full name (as in the national contact list)', autocomplete:'name', class:'gate-name'});
  const input = el('input',{type:'password', placeholder:'LC password', autocomplete:'off'});
  const err = el('p',{class:'err'});
  const btn = el('button',{class:'btn btn-primary go'},['Join →']);
  async function go(){
    btn.setAttribute('disabled','');
    err.textContent = 'Checking…';
    let out;
    try{ out = await doLogin(input.value, nameInput.value); }catch(e){ out = {ok:false, error:'network'}; }
    btn.removeAttribute('disabled');
    if(out.ok){
      const auth = {kind:out.kind, lc:out.lc, token:out.token};
      if(out.kind==='lc'){ auth.name = out.name; auth.roles = out.roles; auth.role = (out.roles||[])[0]; }
      writeAuth(auth); err.textContent=''; currentModuleId=null; boot(); return;
    }
    const msgs = {
      name_required: 'Write your full name first — it has to match the national contact list.',
      name_not_found: 'That name isn\u2019t on LC '+(out.lc||'')+'\u2019s EB list. Write your full name exactly as it appears in the national contact list (first and last name). If it\u2019s missing or misspelled there, ask your MCVP OD&TM.',
      roster_unavailable: 'We couldn\u2019t check the EB list right now. Try again in a minute.',
      network: 'Couldn\u2019t reach the server. Check your connection and try again.',
    };
    err.textContent = msgs[out.error] || "That password doesn't match any LC. Check with your coach / MCVP OD&TM.";
  }
  btn.addEventListener('click', go);
  [nameInput, input].forEach(i=> i.addEventListener('keydown', e=>{ if(e.key==='Enter') go(); }));
  card.appendChild(nameInput); card.appendChild(input); card.appendChild(btn); card.appendChild(err);
  card.appendChild(el('p',{class:'note'},['Each LC has its own password. MC: just the MC password.']));
  root.appendChild(el('div',{class:'gate-screen'},[card]));
}

/* ============================= SHELL ============================= */
// A person's seats as shown to them: oGTa + oGTe are one "LCVP oGT" seat in the contact list.
function seatGroups(roles){
  const out = []; const rs = roles||[];
  rs.forEach(r=>{
    if((r==='ogta'||r==='ogte')){ if(!out.some(g=>g.id==='ogt')) out.push({id:'ogt', label:'LCVP oGT', ids:['ogta','ogte'].filter(x=>rs.includes(x))}); return; }
    out.push({id:r, label:ROLE_LABEL[r]||r, ids:[r]});
  });
  return out;
}
let currentModuleId = null;

async function boot(){
  const a = readAuth();
  if(!a || !a.kind){ renderGate(); return; }
  if(a.kind==='lc' && !a.lc){ renderGate(); return; }
  // MC goes straight to the MC Overview: it can't edit LC sections, so no role,
  // name or LC to pick. LC switching happens in the MC Overview dropdown.
  if(a.kind==='mc'){
    const fixed = Object.assign({}, a, {role:a.role||'lcp', name:a.name||'MC', lc:a.lc||LCS[0]});
    if(fixed.role!==a.role || fixed.name!==a.name || fixed.lc!==a.lc) writeAuth(fixed);
    STATE.lc = fixed.lc; STATE.role = fixed.role; STATE.kind = 'mc'; STATE.name = fixed.name;
    STATE.sections = await window.SYNC.loadAll(STATE.lc);
    renderShell();
    return;
  }
  // LC sessions must come from the name-checked login (older sessions without a verified name sign in again).
  if(!a.name || !Array.isArray(a.roles) || !a.roles.length){ window.SYNC.clearAuth(); renderGate(); return; }
  STATE.lc = a.lc; STATE.kind = a.kind; STATE.name = a.name; STATE.roles = a.roles;
  STATE.role = (a.role && a.roles.includes(a.role)) ? a.role : a.roles[0];
  STATE.sections = await window.SYNC.loadAll(STATE.lc);
  renderShell();
}

function renderShell(){
  const root = document.getElementById('app');
  root.innerHTML = '';
  const rail = el('div',{class:'rail'});
  rail.appendChild(el('div',{class:'brand'},[el('img',{src:'haki-logo.svg',alt:''}), el('div',{},[el('div',{class:'name'},['LC Semester Planning']), el('div',{class:'sub'},['AIESEC in Morocco'])])]));
  rail.appendChild(el('div',{class:'role-pill'},[
    lcLogo(STATE.lc, 'lc-logo-badge'),
    el('span',{},[STATE.kind==='mc' ? 'MC · viewing '+STATE.lc : (STATE.name+' · LC '+STATE.lc)]),
    el('button',{onclick:()=>{ window.SYNC.clearAuth(); currentModuleId=null; boot(); }},['sign out']),
  ]));
  if(STATE.kind==='lc'){
    const seats = seatGroups(STATE.roles);
    if(seats.length>1){
      const sel = el('select',{class:'seat-select', title:'Which seat you are answering as on shared pages (scores, Our Success)'});
      seats.forEach(g=> sel.appendChild(el('option',{value:g.id},[g.label])));
      sel.value = seats.find(g=>g.ids.includes(STATE.role)).id;
      sel.addEventListener('change', ()=>{ const g = seats.find(x=>x.id===sel.value); STATE.role = g.ids[0]; writeAuth(Object.assign({}, readAuth(), {role:STATE.role})); renderShell(); });
      rail.appendChild(el('label',{class:'seat-pick'},[el('span',{},['Answering as']), sel]));
    } else {
      rail.appendChild(el('div',{class:'seat-line'},[seats[0] ? seats[0].label : '']));
    }
  }
  const overall = overallProgress();
  if(overall){
    const pct = overall.total ? Math.round(overall.done/overall.total*100) : 0;
    rail.appendChild(el('div',{class:'overall-progress'},[
      el('div',{class:'overall-progress-head'},[el('span',{},['Your planning']), el('span',{},[pct+'%'])]),
      el('div',{class:'overall-progress-track'},[el('div',{class:'overall-progress-fill', style:'width:'+pct+'%'})]),
    ]));
  }

  rail.appendChild(navSearch());
  const navHost = el('div',{class:'nav-host'});
  navHost.appendChild(buildNav());
  rail.appendChild(navHost);
  root.appendChild(el('div',{class:'shell'},[rail, el('main',{id:'main'})]));
  openModule(currentModuleId || (STATE.kind==='mc' ? 'national_overview' : 'overview_dash'));
}

const NAV_COLLAPSE_KEY = 'lcmtNavCollapse';
function readCollapsed(){ try{ return new Set(JSON.parse(localStorage.getItem(NAV_COLLAPSE_KEY)||'[]')); }catch(e){ return new Set(); } }
function writeCollapsed(set){ try{ localStorage.setItem(NAV_COLLAPSE_KEY, JSON.stringify([...set])); }catch(e){} }

function navSearch(){
  const box = el('div',{class:'nav-search'});
  const input = el('input',{type:'text', placeholder:'🔎 Filter sections… ( / )'});
  input.addEventListener('input', ()=> filterNav(input.value.trim().toLowerCase()));
  box.appendChild(input);
  window.addEventListener('keydown', e=>{
    if(e.key==='/' && document.activeElement!==input && !/input|textarea/i.test(document.activeElement.tagName)){
      e.preventDefault(); input.focus();
    }
    if(e.key==='Escape' && document.activeElement===input){ input.value=''; filterNav(''); input.blur(); }
  });
  return box;
}
function filterNav(q){
  const nav = document.querySelector('.nav'); if(!nav) return;
  if(!q){
    nav.querySelectorAll('.step, .nav-group, .nav-subgroup').forEach(n=> n.style.display='');
    nav.classList.remove('filtering');
    applyCollapseState();
    return;
  }
  nav.classList.add('filtering');
  nav.querySelectorAll('.step').forEach(step=>{
    const match = step.textContent.toLowerCase().includes(q);
    step.style.display = match ? '' : 'none';
  });
  nav.querySelectorAll('.nav-subgroup').forEach(sg=>{
    let n = sg.nextElementSibling, any = false;
    while(n && n.classList.contains('step')){ if(n.style.display!=='none') any = true; n = n.nextElementSibling; }
    sg.style.display = any ? '' : 'none';
  });
  nav.querySelectorAll('.nav-group').forEach(g=>{
    let n = g.nextElementSibling, any = false;
    while(n && !n.classList.contains('nav-group')){ if(n.style.display!=='none') any = true; n = n.nextElementSibling; }
    g.style.display = any ? '' : 'none';
  });
}
function applyCollapseState(){
  const collapsed = readCollapsed();
  document.querySelectorAll('.nav-group, .nav-subgroup').forEach(h=>{
    const key = h.dataset.key; if(!key) return;
    const isClosed = collapsed.has(key);
    h.classList.toggle('closed', isClosed);
    let n = h.nextElementSibling;
    const stopClass = h.classList.contains('nav-group') ? 'nav-group' : null;
    while(n && n.classList.contains('step')){ n.style.display = isClosed ? 'none' : ''; n = n.nextElementSibling; }
  });
}

function buildNav(){
  const nav = el('div',{class:'nav'});
  if(STATE.kind==='mc') nav.appendChild(navLink('national_overview', '🌍', 'MC Overview'));
  nav.appendChild(navLink('overview_dash', '📊', 'LC Dashboard'));
  GROUPS.forEach(g=>{
    const mods = MODULES.filter(m=>m.day===g.day);
    const gp = moduleGroupProgress(mods);
    nav.appendChild(navHeader('nav-group', 'day'+g.day, g.label, gp));
    if(g.day===2){
      const pillars = PILLAR_ORDER.filter(p=> mods.some(m=>m.pillar===p));
      pillars.forEach(p=>{
        const pMods = mods.filter(m=>m.pillar===p);
        nav.appendChild(navHeader('nav-subgroup', 'pillar'+p, PILLAR_LABEL[p]||p, moduleGroupProgress(pMods)));
        pMods.forEach(m=> nav.appendChild(navLink(m.id, m.emoji, m.label, moduleProgress(m))));
      });
    } else {
      mods.forEach(m=> nav.appendChild(navLink(m.id, m.emoji, m.label, moduleProgress(m))));
    }
  });
  requestAnimationFrame(applyCollapseState);
  return nav;
}
function moduleGroupProgress(mods){
  return mods.reduce((a,m)=>{ const p=moduleProgress(m); a.done+=p.done; a.total+=p.total; return a; }, {done:0,total:0});
}
function navHeader(cls, key, label, progress){
  const h = el('div',{class:cls});
  h.dataset.key = key;
  const caret = el('span',{class:'nav-caret'},['▾']);
  h.appendChild(caret);
  h.appendChild(el('span',{class:'nav-head-label'},[label]));
  if(progress && progress.total && STATE.kind==='lc'){
    const full = progress.done===progress.total;
    h.appendChild(el('span',{class:'nav-head-badge'+(full?' full':'')},[progress.done+'/'+progress.total]));
  }
  h.addEventListener('click', ()=>{
    const collapsed = readCollapsed();
    if(collapsed.has(key)) collapsed.delete(key); else collapsed.add(key);
    writeCollapsed(collapsed);
    applyCollapseState();
  });
  return h;
}

function navLink(id, emoji, label, progress){
  const done = progress && progress.total>0 && progress.done===progress.total;
  const started = progress && progress.done>0 && !done;
  const dot = el('span',{class:'nav-dot'+(done?' done':started?' started':'')});
  const pcode = productCodeFromId(id);
  const icon = pcode ? productLogo(pcode,'product-logo product-logo-xs') : el('span',{class:'emoji'},[emoji||'•']);
  const a = el('a',{class:'step'+(id===currentModuleId?' active':''), onclick:(e)=>{ e.preventDefault(); openModule(id); }},[
    icon, el('span',{class:'step-label'},[label]), dot,
  ]);
  return a;
}

async function openModule(id){
  currentModuleId = id;
  document.querySelectorAll('.step').forEach(s=>s.classList.remove('active'));
  const activeLink = renderShellNavActive();
  if(activeLink && activeLink.scrollIntoView) activeLink.scrollIntoView({block:'nearest', behavior:'smooth'});
  const main = document.getElementById('main');
  main.classList.remove('main-in'); void main.offsetWidth; // restart the entrance animation
  main.innerHTML = '';
  if(id==='overview_dash'){ renderDashboard(main); }
  else if(id==='national_overview'){ await renderNationalOverview(main); }
  else {
    const mod = moduleById(id);
    if(!mod){ main.appendChild(el('p',{},['Not found.'])); }
    else renderModulePage(main, mod);
  }
  requestAnimationFrame(()=> main.classList.add('main-in'));
}
function renderShellNavActive(){
  // Re-render the rail's nav (progress badges/dots change as you fill fields in).
  const rail = document.querySelector('.rail'); if(!rail) return null;
  const host = rail.querySelector('.nav-host'); if(!host) return null;
  const old = host.querySelector('.nav');
  const fresh = buildNav();
  if(old) host.replaceChild(fresh, old); else host.appendChild(fresh);
  const bar = rail.querySelector('.overall-progress-fill');
  if(bar){ const o = overallProgress(); const pct = o && o.total ? Math.round(o.done/o.total*100) : 0; bar.style.width = pct+'%'; rail.querySelector('.overall-progress-head span:last-child').textContent = pct+'%'; }
  return fresh.querySelector('.step.active');
}

// Every storage id a module can occupy (so completion tracking covers composite / perRole modules too).
function moduleStorageIds(m){
  const parts = m.parts || [{id:'main', instancing:m.instancing, roles:m.roles}];
  const ids = [];
  parts.forEach(p=>{
    const base = m.id + (p.id!=='main' ? '__'+p.id : '');
    if(p.instancing==='perRole') (p.roles||ROLES).forEach(r=> ids.push(base+'__'+r.id));
    else ids.push(base);
  });
  return ids;
}

// Live per-module completion, for the nav dots/badges — cheap enough to call
// on every render since STATE.sections lives in memory already.
function moduleProgress(m){
  const ids = moduleStorageIds(m);
  const done = ids.filter(id=> STATE.sections.some(s=>s.module===id && s.data && Object.keys(s.data).length)).length;
  return {done, total: ids.length};
}
function overallProgress(){
  if(STATE.kind!=='lc') return null;
  return sectionCompletion(STATE.sections);
}

// In-app stale-section nudge: no email/Telegram, just a banner on the module
// itself next time someone (on this LC) opens it.
const STALE_DAYS = 14;
function daysSince(iso){
  if(!iso) return null;
  return Math.floor((Date.now() - new Date(iso).getTime()) / 86400000);
}
function moduleStaleInfo(mod){
  if(STATE.kind!=='lc') return null; // this is a nudge for the LC doing the work, not MC visitors
  const touched = moduleStorageIds(mod)
    .map(id=> STATE.sections.find(s=>s.module===id))
    .filter(s=> s && s.data && Object.keys(s.data).length && s.updated);
  if(!touched.length) return null; // never started yet isn't "stale" — the nav dot already shows that
  let latest = touched[0];
  touched.forEach(s=>{ if(new Date(s.updated) > new Date(latest.updated)) latest = s; });
  const days = daysSince(latest.updated);
  if(days==null || days < STALE_DAYS) return null;
  return {days, by: latest.by||null};
}
function staleBanner(info){
  const who = info.by ? ' (last saved by '+info.by+')' : '';
  return el('div',{class:'stale-banner'},[
    '⏳ This section hasn\u2019t been touched in '+info.days+' days'+who+' — give it a quick update if anything\u2019s changed.'
  ]);
}

/* ============================= DATA ACCESS ============================= */
function sectionData(storageId){
  const s = STATE.sections.find(x=>x.module===storageId);
  return (s && s.data) ? s.data : {};
}
function markSection(storageId, data){
  const i = STATE.sections.findIndex(x=>x.module===storageId);
  const rec = {lc:STATE.lc, module:storageId, data, status:'in_progress', updated:new Date().toISOString(), by:STATE.name||STATE.role};
  if(i>=0) STATE.sections[i] = rec; else STATE.sections.push(rec);
}
function saveSection(storageId, data){
  markSection(storageId, data);
  // Pass the person's actual name (not their role) so "who last touched this"
  // is useful — falls back to role only for pre-name sessions that somehow skip the gate.
  window.SYNC.queueSave(STATE.lc, storageId, data, STATE.name||STATE.role);
  scheduleNavRefresh();
}
// Debounced so the nav's progress dots/badges catch up with typing without
// rebuilding the whole sidebar on every keystroke.
let navRefreshTimer = null;
function scheduleNavRefresh(){
  clearTimeout(navRefreshTimer);
  navRefreshTimer = setTimeout(()=>{ if(document.querySelector('.nav-host')) renderShellNavActive(); }, 600);
}

/* ============================= MODULE PAGE ============================= */
function renderModulePage(main, mod){
  const panel = el('div',{class:'panel'+(mod.id==='lc_timeline'?' panel-wide':'')});
  const eyebrowText = mod.day===1 ? 'Day 1 — Identity, Vision & Direction'
    : mod.day===3 ? 'Day 3 — Culture, Routines & Timeline'
    : 'Day 2 — '+(PILLAR_LABEL[mod.pillar]||mod.pillar);
  panel.appendChild(el('div',{class:'eyebrow'},[mod.emoji+' '+eyebrowText]));
  const pcode = productCodeFromId(mod.id);
  panel.appendChild(el('div',{class:'title-row'},[
    el('h2',{},[mod.label]),
    pcode ? productLogo(pcode, 'product-logo') : null,
  ]));
  if(mod.intro) panel.appendChild(el('p',{class:'intro'},[mod.intro]));
  if(mod.optional) panel.appendChild(el('p',{class:'intro'},['Optional section.']));
  const stale = moduleStaleInfo(mod);
  if(stale) panel.appendChild(staleBanner(stale));
  if(mod.day===2 && NATIONAL_DIRECTION.byPillar[mod.pillar]) panel.appendChild(nationalDirectionBox(mod.pillar));
  if(mod.refList) panel.appendChild(jdReferenceBox(mod.refTitle||'Reference', mod.refList));
  if(mod.topicList) panel.appendChild(jdReferenceBox(mod.topicTitle||'Reference', mod.topicList));
  if(mod.id==='lc_timeline' && typeof ENTITY_TIMELINE!=='undefined') panel.appendChild(entityTimelineBox());

  const parts = mod.parts || [Object.assign({id:'main', owner:mod.owner, instancing:mod.instancing, roles:mod.roles, fields:mod.fields, label:null}, {})];
  parts.forEach(part=>{
    if(part.label) panel.appendChild(el('h3',{class:'part-title'},[part.label]));
    renderPart(panel, mod.id, part);
  });
  main.appendChild(panel);
}

function nationalDirectionBox(pillar){
  const nd = NATIONAL_DIRECTION.byPillar[pillar];
  const details = el('details',{class:'nd-ref'});
  details.appendChild(el('summary',{},['📍 National Direction 26.27 — what the MC is asking of '+pillar]));
  const body = el('div',{class:'nd-ref-body'});
  body.appendChild(el('div',{class:'nd-ref-metrics'},[
    el('span',{class:'nd-ref-label'},['Focus metrics: ']),
    nd.metrics.join(' · '),
  ]));
  const list = el('ul',{class:'nd-ref-list'},nd.focus.map(f=>el('li',{},[f])));
  body.appendChild(list);
  details.appendChild(body);
  return details;
}

function jdReferenceBox(title, refList){
  const details = el('details',{class:'nd-ref jd-ref'});
  details.appendChild(el('summary',{},['📝 '+title]));
  const body = el('div',{class:'nd-ref-body'});
  refList.forEach(item=>{
    if(typeof item==='string'){
      body.appendChild(el('ul',{class:'nd-ref-list'},[el('li',{},[item])]));
    } else {
      body.appendChild(el('div',{class:'jd-ref-group'},[item.group]));
      body.appendChild(el('ul',{class:'nd-ref-list'}, item.items.map(t=>el('li',{},[t]))));
    }
  });
  details.appendChild(body);
  return details;
}

// MoGX is the one Day-2 session shared between the oGX seats (oGV/oGTa/oGTe)
// and MKT, so it needs a wider edit check than the single-owner default.
const MOGX_ROLES = ['ogv','ogta','ogte','mkt'];
function canEditPart(part){
  if(STATE.kind==='mc') return false;
  if(part.instancing==='perRole') return true; // everyone edits their own row
  const mine = (STATE.roles && STATE.roles.length) ? STATE.roles : [STATE.role];
  if(part.owner==='mogx') return MOGX_ROLES.some(r=>mine.includes(r));
  if(part.owner==='ogt') return mine.includes('ogta') || mine.includes('ogte');
  return part.owner==='any' || mine.includes(part.owner);
}

function renderPart(panel, modId, part){
  const baseId = modId+(part.id!=='main' ? '__'+part.id : '');
  if(part.instancing==='perRole'){
    const storageId = baseId+'__'+STATE.role;
    const editable = true;
    const data = sectionData(storageId);
    if(STATE.kind!=='mc'){
      panel.appendChild(el('div',{class:'block-title'},['Your entry ('+ROLE_LABEL[STATE.role]+')']));
      renderFields(panel, part.fields, data, (k,v)=>{ data[k]=v; saveSection(storageId, data); });
    }
    renderAggregate(panel, modId, baseId, part);
    return;
  }
  const storageId = baseId;
  const data = sectionData(storageId);
  const editable = canEditPart(part);
  if(!editable){
    const ownerLabel = part.owner==='any' ? 'any EB member' : part.owner==='mogx' ? 'oGV, oGTa, oGTe or MKT' : part.owner==='ogt' ? 'LCVP oGT' : ROLE_LABEL[part.owner];
    panel.appendChild(el('p',{class:'view-note'},['View only — edited by '+ownerLabel+'.']));
  }
  renderFields(panel, part.fields, data, (k,v)=>{ data[k]=v; if(editable) saveSection(storageId, data); }, !editable);
}

function renderAggregate(panel, modId, baseId, part){
  const rows = (part.roles||ROLES).map(r=>({role:r, data: sectionData(baseId+'__'+r.id)}));
  if(modId==='operations_focus') return renderOpsFocusAggregate(panel, rows);
  if(modId==='lc_battles') return renderBattlesAggregate(panel, rows);
  // generic fallback: show each role's table as read-only mini-cards
  const box = el('div',{class:'block'},[el('div',{class:'block-title'},['Everyone\u2019s entries'])]);
  rows.forEach(r=>{
    if(!r.data || !Object.keys(r.data).length) return;
    const card = el('div',{class:'mini-card'},[el('div',{class:'mini-head'},[r.role.label])]);
    renderFields(card, part.fields, r.data, ()=>{}, true);
    box.appendChild(card);
  });
  panel.appendChild(box);
}

function avg(nums){ const v=nums.filter(n=>typeof n==='number'&&!isNaN(n)); return v.length? v.reduce((a,b)=>a+b,0)/v.length : 0; }

function renderOpsFocusAggregate(panel, rows){
  const products = ['oGTa','iGTa','oGTe','iGTe','oGV','iGV'];
  const pts = products.map(p=>{
    const impacts=[], efforts=[];
    rows.forEach(r=>{
      const row = r.data && r.data.scores && (r.data.scores[slug(p)] || r.data.scores[p]);
      if(!row) return;
      const nums = k=>Number(row[k]); 
      const imp = avg([nums('profit'),nums('marketReach'),nums('marketShare'),nums('lifecycle')]);
      const eff = avg([nums('capacity'),nums('risk')]);
      if(!isNaN(imp)) impacts.push(imp); if(!isNaN(eff)) efforts.push(eff);
    });
    return {product:p, impact:avg(impacts), effort:avg(efforts), n:impacts.length};
  });
  const box = el('div',{class:'block'},[el('div',{class:'block-title'},['Priority map — averaged across '+rows.filter(r=>r.data&&r.data.scores).length+' EB members'])]);
  box.appendChild(quadrantChart(pts));
  const table = el('table',{class:'readout'});
  table.appendChild(el('tr',{},[el('th',{},['Product']),el('th',{},['Impact']),el('th',{},['Effort']),el('th',{},['Responses'])]));
  pts.sort((a,b)=> (b.impact-b.effort)-(a.impact-a.effort)).forEach(p=>{
    table.appendChild(el('tr',{},[el('td',{},[p.product]), el('td',{},[p.impact.toFixed(2)]), el('td',{},[p.effort.toFixed(2)]), el('td',{},[String(p.n)])]));
  });
  box.appendChild(table);
  panel.appendChild(box);
}

function quadrantChart(pts){
  const W=420,H=320,pad=40;
  const x = v => pad + (v/5)*(W-2*pad);
  const y = v => H-pad - (v/5)*(H-2*pad);
  const svg = document.createElementNS('http://www.w3.org/2000/svg','svg');
  svg.setAttribute('viewBox','0 0 '+W+' '+H); svg.setAttribute('class','quadrant');
  function line(x1,y1,x2,y2,dash){ const l=document.createElementNS(svg.namespaceURI,'line'); l.setAttribute('x1',x1);l.setAttribute('y1',y1);l.setAttribute('x2',x2);l.setAttribute('y2',y2); l.setAttribute('stroke','rgba(255,255,255,0.14)'); if(dash) l.setAttribute('stroke-dasharray','4,4'); svg.appendChild(l); }
  line(pad,pad,pad,H-pad); line(pad,H-pad,W-pad,H-pad);
  line(pad,(H)/2,W-pad,(H)/2,true); line(W/2,pad,W/2,H-pad,true);
  function text(cx,cy,s,anchor,size,color){ const t=document.createElementNS(svg.namespaceURI,'text'); t.setAttribute('x',cx);t.setAttribute('y',cy); t.setAttribute('text-anchor',anchor||'middle'); t.setAttribute('font-size',size||10); t.setAttribute('fill',color||'#cdb9b9'); t.textContent=s; svg.appendChild(t); }
  text(W/2,16,'High impact / low effort = top priority','middle',10.5);
  text(pad-6,H-pad+18,'low effort',  'start',9.5);
  text(W-pad+6,H-pad+18,'high effort','end',9.5);
  text(10,H-pad,'low',  'start',9); text(10,pad+8,'high impact','start',9);
  pts.forEach(p=>{
    const c = document.createElementNS(svg.namespaceURI,'circle');
    c.setAttribute('cx',x(5-p.effort)); c.setAttribute('cy',y(p.impact)); c.setAttribute('r',p.n?9:4);
    c.setAttribute('fill', p.n? 'rgba(255,45,45,0.75)':'rgba(255,255,255,0.15)');
    svg.appendChild(c);
    text(x(5-p.effort), y(p.impact)-13, p.product, 'middle', 11, '#fff');
  });
  return svg;
}

function renderBattlesAggregate(panel, rows){
  const cats = ['Membership','Exchange','F&L','Ecosystem','Data'];
  const agg = cats.map(c=>{
    const vals = rows.map(r=>{ const sc = r.data && r.data.scores && (r.data.scores[slug(c)] || r.data.scores[c]); return sc && sc.score!=null && sc.score!=='' ? Number(sc.score) : NaN; }).filter(v=>typeof v==='number'&&!isNaN(v));
    return {category:c, score:avg(vals), n:vals.length};
  }).sort((a,b)=>b.score-a.score);
  const box = el('div',{class:'block'},[el('div',{class:'block-title'},['Ranked battles — averaged across '+rows.filter(r=>r.data&&r.data.scores).length+' EB members'])]);
  agg.forEach((c,i)=>{
    const bar = el('div',{class:'bar-row'},[
      el('div',{class:'bar-label'},['#'+(i+1)+' '+c.category]),
      el('div',{class:'bar-track'},[el('div',{class:'bar-fill', style:'width:'+(c.score/5*100)+'%'})]),
      el('div',{class:'bar-value'},[c.score.toFixed(2)+'/5']),
    ]);
    box.appendChild(bar);
  });
  panel.appendChild(box);
}

/* ============================= DASHBOARD ============================= */
function funnelTotal(data, fieldKey, stageKey){
  const f = data && data[fieldKey]; const arr = f && f[stageKey];
  if(!Array.isArray(arr)) return 0;
  return arr.reduce((a,b)=> a+(Number(b)||0), 0);
}
function renderDashboard(main){
  const panel = el('div',{class:'panel panel-wide'});
  panel.appendChild(el('div',{class:'eyebrow'},['📊 Overview']));
  panel.appendChild(el('h2',{},['LC '+STATE.lc+' — term at a glance']));

  const exch = [['oGV','goal_ogv','ogv'],['oGTa','goal_ogta','ogta'],['oGTe','goal_ogte','ogte'],['iGV','goal_igv','igv'],['iGTa','goal_igta','igta'],['iGTe','goal_igte','igte']];
  const tiles = el('div',{class:'tiles'});
  let totalApd=0, totalRea=0;
  exch.forEach(([label,id,pcode])=>{
    const data = sectionData(id);
    const apd = funnelTotal(data,'funnel','approvals') || Number(data.goalApd)||0;
    const rea = funnelTotal(data,'funnel','realised') || Number(data.goalRea)||0;
    totalApd += apd; totalRea += rea;
    tiles.appendChild(statTile(label, apd? (apd+' APD'):'—', rea? (rea+' REA'):'', pcode));
  });
  tiles.appendChild(statTile('Total exchange', totalApd+' APD', totalRea+' REA'));
  const finance = sectionData('goal_finance');
  const finRevenue = funnelTotal(finance,'revenue','total');
  tiles.appendChild(statTile('Revenue (finance plan)', finRevenue? finRevenue.toLocaleString()+' ' : '—', ''));
  const members = sectionData('lc_overview').members;
  tiles.appendChild(statTile('#Members goal', members||'—',''));
  panel.appendChild(tiles);

  // Live analytics of everything planned so far (dash.js).
  if(window.PlanViz){
    try{ window.PlanViz.render(panel, {sectionData, moduleStorageIds, moduleById, openModule}); }
    catch(e){ console.error('Plan analytics failed', e); }
  }

  panel.appendChild(el('div',{class:'block-title'},['Section completion — '+sectionCompletion(STATE.sections).done+'/'+sectionCompletion(STATE.sections).total+' done']));
  const grid = el('div',{class:'progress-grid'});
  MODULES.forEach(m=>{
    const ids = moduleStorageIds(m);
    const done = ids.filter(id=> STATE.sections.some(s=>s.module===id && s.data && Object.keys(s.data).length)).length;
    const pcode = productCodeFromId(m.id);
    const chip = el('a',{class:'prog-chip'+(done?' done':''), onclick:()=>openModule(m.id)},[
      pcode? productLogo(pcode,'product-logo product-logo-xs') : el('span',{class:'chip-emoji'},[m.emoji]),
      el('span',{},[m.label+(ids.length>1? ' ('+done+'/'+ids.length+')': (done? ' ✓':''))]),
    ]);
    grid.appendChild(chip);
  });
  panel.appendChild(grid);
  main.appendChild(panel);
}
function sectionCompletion(sections){
  let total=0, done=0;
  MODULES.forEach(m=>{
    const ids = moduleStorageIds(m);
    total += ids.length;
    done += ids.filter(id=> sections.some(s=>s.module===id && s.data && Object.keys(s.data).length)).length;
  });
  return {total, done};
}
// Per-LC "who last touched this, when, and is it stale" — the data behind
// the rollup's status dots. Mirrors the per-module staleness logic above,
// just rolled up across every section an LC has saved.
const AT_RISK_DAYS = 7;
function lcTouchInfo(secs){
  const touched = secs.filter(s=>s && s.data && Object.keys(s.data).length && s.updated);
  if(!touched.length) return {lastTouched:null, lastBy:null, days:null, status:'none'};
  let latest = touched[0];
  touched.forEach(s=>{ if(new Date(s.updated) > new Date(latest.updated)) latest = s; });
  const days = daysSince(latest.updated);
  const status = days==null ? 'none' : days>=STALE_DAYS ? 'stale' : days>=AT_RISK_DAYS ? 'warn' : 'good';
  return {lastTouched:latest.updated, lastBy:latest.by||null, days, status};
}
function relativeDays(days){
  if(days==null) return 'Never';
  if(days<=0) return 'Today';
  if(days===1) return '1 day ago';
  return days+' days ago';
}
const STATUS_LABEL = {good:'On track', warn:'At risk', stale:'Stale', none:'Not started'};

async function renderNationalOverview(main){
  const panel = el('div',{class:'panel panel-wide'});
  panel.appendChild(el('div',{class:'eyebrow'},['🌍 MC Overview']));
  panel.appendChild(el('h2',{},['Every LC’s plan, at a glance']));
  if(!window.SYNC.enabled) panel.appendChild(el('p',{class:'intro'},['The backend isn\u2019t connected yet, so this only shows LCs tried in this browser. Once the Apps Script backend is deployed, every LC\u2019s real data will show here.']));

  const all = await window.SYNC.loadNational();
  const byLC = Object.fromEntries(LCS.map(lc=>[lc, all.filter(s=>s.lc===lc)]));

  // View picker: national rollup, or one LC's full dashboard (read from the national load, no extra calls).
  const pickWrap = el('div',{class:'mc-view-pick'});
  const pick = el('select',{class:'mc-view-select'});
  pick.appendChild(el('option',{value:''},['All LCs — national view']));
  LCS.forEach(lc=> pick.appendChild(el('option',{value:lc},['LC '+lc])));
  pick.value = MC_VIEW || '';
  pickWrap.appendChild(el('label',{},['View']));
  pickWrap.appendChild(pick);
  panel.appendChild(pickWrap);
  pick.addEventListener('change', ()=>{ MC_VIEW = pick.value || null; main.innerHTML=''; renderNationalOverview(main); });
  if(MC_VIEW){ renderMcLcView(panel, MC_VIEW, byLC[MC_VIEW]||[]); main.appendChild(panel); return; }

  const exchIds = ['goal_ogv','goal_ogta','goal_ogte','goal_igv','goal_igta','goal_igte'];
  const rows = LCS.map(lc=>{
    const secs = byLC[lc];
    const get = id => { const s = secs.find(x=>x.module===id); return (s && s.data) || {}; };
    let apd=0, rea=0;
    exchIds.forEach(id=>{ const d=get(id); apd += funnelTotal(d,'funnel','approvals') || Number(d.goalApd)||0; rea += funnelTotal(d,'funnel','realised') || Number(d.goalRea)||0; });
    const revenue = funnelTotal(get('goal_finance'),'revenue','total');
    const members = get('lc_overview').members;
    const comp = sectionCompletion(secs);
    const touch = lcTouchInfo(secs);
    return {lc, apd, rea, revenue, members, pct: comp.total? Math.round(comp.done/comp.total*100):0, done:comp.done, total:comp.total, touch};
  });

  const tiles = el('div',{class:'tiles'});
  tiles.appendChild(statTile('Total #APD planned', rows.reduce((s,r)=>s+r.apd,0), ''));
  tiles.appendChild(statTile('Total #REA planned', rows.reduce((s,r)=>s+r.rea,0), ''));
  tiles.appendChild(statTile('Total revenue planned', rows.reduce((s,r)=>s+r.revenue,0).toLocaleString(), ''));
  tiles.appendChild(statTile('Stale (>'+STALE_DAYS+' days)', rows.filter(r=>r.touch.status==='stale').length+' / '+LCS.length, ''));
  panel.appendChild(tiles);

  panel.appendChild(el('div',{class:'block-title'},['Planning completion by LC']));
  rows.slice().sort((a,b)=>b.pct-a.pct).forEach(r=>{
    panel.appendChild(el('div',{class:'bar-row', style:'cursor:pointer;', onclick:()=>viewLC(r.lc)},[
      el('span',{class:'status-dot status-'+r.touch.status, title:STATUS_LABEL[r.touch.status]}),
      el('div',{class:'bar-label'},[r.lc]),
      el('div',{class:'bar-track'},[el('div',{class:'bar-fill', style:'width:'+r.pct+'%'})]),
      el('div',{class:'bar-value'},[r.pct+'%']),
    ]));
  });

  const tableHead = el('div',{class:'block-title-row', style:'margin-top:24px;'},[
    el('div',{class:'block-title'},['Exchange goals by LC (click a row to open it)']),
  ]);
  const staleToggleWrap = el('label',{class:'stale-toggle'});
  const staleToggle = el('input',{type:'checkbox'});
  staleToggleWrap.appendChild(staleToggle);
  staleToggleWrap.appendChild(document.createTextNode(' Show stale only'));
  tableHead.appendChild(staleToggleWrap);
  panel.appendChild(tableHead);

  const tableHost = el('div',{});
  panel.appendChild(tableHost);
  function renderTable(){
    tableHost.innerHTML = '';
    const visible = staleToggle.checked ? rows.filter(r=>r.touch.status==='stale') : rows;
    const table = el('table',{class:'readout'});
    table.appendChild(el('tr',{},[el('th',{},['LC']),el('th',{},['#APD']),el('th',{},['#REA']),el('th',{},['Revenue']),el('th',{},['#Members']),el('th',{},['Completion']),el('th',{},['Last touched']),el('th',{},['By'])]));
    if(!visible.length) table.appendChild(el('tr',{},[el('td',{colspan:'8', style:'color:var(--paper-faint);'},['No LCs match — nothing stale right now.'])]));
    visible.forEach(r=>{
      const tr = el('tr',{style:'cursor:pointer;', onclick:()=>viewLC(r.lc)},[
        el('td',{},[el('span',{class:'status-dot status-'+r.touch.status, title:STATUS_LABEL[r.touch.status]}), ' '+r.lc]),
        el('td',{},[String(r.apd)]), el('td',{},[String(r.rea)]),
        el('td',{},[r.revenue? r.revenue.toLocaleString():'—']), el('td',{},[r.members? String(r.members):'—']),
        el('td',{},[r.done+'/'+r.total]),
        el('td',{},[relativeDays(r.touch.days)]),
        el('td',{},[r.touch.lastBy||'—']),
      ]);
      table.appendChild(tr);
    });
    tableHost.appendChild(table);
  }
  staleToggle.addEventListener('change', renderTable);
  renderTable();

  if(window.PlanViz && window.PlanViz.renderNational){
    try{ window.PlanViz.renderNational(panel, {lcs:LCS, sectionsFor: lc=>byLC[lc]||[], moduleStorageIds, moduleById, onPick: lc=>{ MC_VIEW=lc; main.innerHTML=''; renderNationalOverview(main); }}); }
    catch(e){ console.error('National analytics failed', e); }
  }
  main.appendChild(panel);
}

// MC deep-dive into one LC: its goal tiles + the same Plan analytics the LC sees, read-only.
let MC_VIEW = null;
function renderMcLcView(panel, lc, secs){
  const D = id=>{ const s = secs.find(x=>x.module===id); return (s && s.data) || {}; };
  const comp = sectionCompletion(secs), touch = lcTouchInfo(secs);
  panel.appendChild(el('div',{class:'mc-lc-head'},[
    el('div',{},[
      el('div',{class:'mc-lc-name'},['LC '+lc]),
      el('div',{class:'mc-lc-meta'},[
        el('span',{class:'status-dot status-'+touch.status}), ' '+STATUS_LABEL[touch.status]+' · '+comp.done+'/'+comp.total+' sections · last touched '+relativeDays(touch.days).toLowerCase()+(touch.lastBy? ' by '+touch.lastBy : ''),
      ]),
    ]),
    el('button',{class:'btn btn-ghost', onclick:()=>{ MC_VIEW=null; viewLC(lc); }},['Open '+lc+'’s planning pages →']),
  ]));
  const exch = [['oGV','goal_ogv','ogv'],['oGTa','goal_ogta','ogta'],['oGTe','goal_ogte','ogte'],['iGV','goal_igv','igv'],['iGTa','goal_igta','igta'],['iGTe','goal_igte','igte']];
  const tiles = el('div',{class:'tiles'});
  let ta=0, tr=0;
  exch.forEach(([label,id,pcode])=>{ const d=D(id); const apd = funnelTotal(d,'funnel','approvals') || Number(d.goalApd)||0; const rea = funnelTotal(d,'funnel','realised') || Number(d.goalRea)||0; ta+=apd; tr+=rea; tiles.appendChild(statTile(label, apd?(apd+' APD'):'—', rea?(rea+' REA'):'', pcode)); });
  tiles.appendChild(statTile('Total exchange', ta+' APD', tr+' REA'));
  const rev = funnelTotal(D('goal_finance'),'revenue','total');
  tiles.appendChild(statTile('Revenue (finance plan)', rev? rev.toLocaleString() : '—', ''));
  tiles.appendChild(statTile('#Members goal', D('lc_overview').members||'—', ''));
  panel.appendChild(tiles);
  if(window.PlanViz){
    try{ window.PlanViz.render(panel, {sectionData:D, introText:'Everything LC '+lc+' has planned so far — read-only. Use the button above to open its planning pages.', moduleStorageIds, moduleById, openModule: async id=>{ MC_VIEW=null; await viewLC(lc); openModule(id); }}); }
    catch(e){ console.error('LC analytics failed', e); }
  }
}

async function viewLC(lc){
  const a = readAuth();
  writeAuth(Object.assign({}, a, {lc}));
  STATE.lc = lc;
  STATE.sections = await window.SYNC.loadAll(lc);
  currentModuleId = 'overview_dash';
  renderShell();
}

function statTile(label, value, sub, pcode){
  return el('div',{class:'tile'},[
    pcode? el('div',{class:'tile-top'},[productLogo(pcode,'product-logo product-logo-sm')]) : null,
    el('div',{class:'tile-label'},[label]), el('div',{class:'tile-value'},[String(value)]), sub? el('div',{class:'tile-sub'},[sub]) : null,
  ]);
}

/* ============================= FIELD RENDERERS ============================= */
function renderFields(container, fields, data, onSet, readOnly){
  fields.forEach(f=> container.appendChild(renderField(f, data, onSet, readOnly)));
}
function labelWrap(label, node){
  return el('div',{class:'field'},[el('label',{},[label]), node]);
}
function renderField(f, data, onSet, readOnly){
  const v = data[f.key];
  switch(f.type){
    case 'text': return labelWrap(f.label, textInput(v||'', nv=>onSet(f.key,nv), readOnly));
    case 'textarea': return labelWrap(f.label, textArea(v||'', nv=>onSet(f.key,nv), readOnly));
    case 'number': return labelWrap(f.label, numberInput(v, nv=>onSet(f.key,nv), readOnly, f.min, f.max, f.step));
    case 'select': return labelWrap(f.label, selectInput(f.options, v||'', nv=>onSet(f.key,nv), readOnly));
    case 'list': return listField(f, v||[], nv=>onSet(f.key,nv), readOnly);
    case 'table': return tableField(f, v, nv=>onSet(f.key,nv), readOnly);
    case 'funnel': return funnelField(f, v||{}, nv=>onSet(f.key,nv), readOnly);
    case 'timeline': return timelineField(f, v||[], nv=>onSet(f.key,nv), readOnly);
    case 'focusplan': return focusPlanField(f, v||[], nv=>onSet(f.key,nv), readOnly);
    case 'weekplan': return weekPlanField(f, v||[], nv=>onSet(f.key,nv), readOnly);
    default: return el('div',{});
  }
}
function textInput(v, cb, ro){ const i = el('input',{type:'text', value:v}); i.disabled=!!ro; i.addEventListener('input', ()=>cb(i.value)); return i; }
function miniInput(v, placeholder, cb, ro){ const i = el('input',{type:'text', value:v||'', placeholder:placeholder||''}); i.disabled=!!ro; i.addEventListener('input', ()=>cb(i.value)); return i; }
function textArea(v, cb, ro){ const i = el('textarea',{rows:3}); i.value=v; i.disabled=!!ro; i.addEventListener('input', ()=>cb(i.value)); return i; }
function numberInput(v, cb, ro, min, max, step){ const i = el('input',{type:'number'}); if(min!=null)i.min=min; if(max!=null)i.max=max; if(step!=null)i.step=step; i.value=(v==null?'':v); i.disabled=!!ro; i.addEventListener('input', ()=>cb(i.value===''?null:Number(i.value))); return i; }
function selectInput(options, v, cb, ro){ const s=el('select',{}); (options||[]).forEach(o=> s.appendChild(el('option',{value:o},[o]))); s.value=v; s.disabled=!!ro; s.addEventListener('change', ()=>cb(s.value)); return s; }

function listField(f, arr, cb, ro){
  const wrap = el('div',{class:'field'},[el('label',{},[f.label])]);
  const box = el('div',{class:'list-box'});
  function redraw(){
    box.innerHTML = '';
    arr.forEach((val,i)=>{
      const row = el('div',{class:'list-row'});
      row.appendChild(textInput(val, nv=>{ arr[i]=nv; cb(arr.slice()); }, ro));
      if(!ro) row.appendChild(el('button',{class:'icon-btn', onclick:()=>{ arr.splice(i,1); cb(arr.slice()); redraw(); }},['✕']));
      box.appendChild(row);
    });
    if(!ro && (!f.max || arr.length<f.max)) box.appendChild(el('button',{class:'btn-add', onclick:()=>{ arr.push(''); cb(arr.slice()); redraw(); }},['+ '+(f.addLabel||'Add')]));
  }
  redraw();
  wrap.appendChild(box);
  return wrap;
}

function tableField(f, value, cb, ro){
  const wrap = el('div',{class:'field field-wide'},[el('label',{},[f.label])]);
  const scroller = el('div',{class:'table-scroll'});
  const table = el('table',{class:'edit-table'});
  const head = el('tr',{});
  f.columns.forEach(c=> head.appendChild(el('th',{},[c.label])));
  if(!ro && f.addLabel) head.appendChild(el('th',{},['']));
  table.appendChild(head);

  if(f.fixedRows){
    const obj = (value && typeof value==='object' && !Array.isArray(value)) ? value : {};
    f.fixedRows.forEach(rowLabel=>{
      const rk = slug(rowLabel);
      obj[rk] = obj[rk] || {};
      const tr = el('tr',{});
      f.columns.forEach(c=>{
        if(c.type==='fixed'){ tr.appendChild(el('td',{class:'fixed-cell'},[rowLabel])); return; }
        const td = el('td',{});
        const cellVal = obj[rk][c.key];
        const set = nv=>{ obj[rk][c.key]=nv; cb(Object.assign({}, obj)); };
        td.appendChild(cellInput(c, cellVal, set, ro));
        tr.appendChild(td);
      });
      table.appendChild(tr);
    });
  } else {
    const rows = Array.isArray(value) ? value.slice() : [];
    function redrawBody(){
      Array.from(table.querySelectorAll('tr[data-row]')).forEach(r=>r.remove());
      rows.forEach((row,i)=>{
        const tr = el('tr',{'data-row':'1'});
        f.columns.forEach(c=>{
          const td = el('td',{});
          td.appendChild(cellInput(c, row[c.key], nv=>{ row[c.key]=nv; cb(rows.slice()); }, ro));
          tr.appendChild(td);
        });
        if(!ro) tr.appendChild(el('td',{},[el('button',{class:'icon-btn', onclick:()=>{ rows.splice(i,1); cb(rows.slice()); redrawBody(); }},['✕'])]));
        table.appendChild(tr);
      });
    }
    redrawBody();
    scroller.appendChild(table);
    wrap.appendChild(scroller);
    if(!ro) wrap.appendChild(el('button',{class:'btn-add', onclick:()=>{ rows.push({}); cb(rows.slice()); redrawBody(); }},['+ '+(f.addLabel||'Add row')]));
    return wrap;
  }
  scroller.appendChild(table);
  wrap.appendChild(scroller);
  return wrap;
}
function cellInput(c, val, set, ro){
  if(c.type==='number') return numberInput(val, set, ro);
  if(c.type==='select') return selectInput(c.options, val||'', set, ro);
  if(c.type==='textarea') return textArea(val||'', set, ro);
  return textInput(val||'', set, ro);
}

function funnelField(f, value, cb, ro){
  const wrap = el('div',{class:'field field-wide'},[el('label',{},[f.label])]);
  const data = Object.assign({}, value);
  const scroller = el('div',{class:'table-scroll'});
  const table = el('table',{class:'edit-table funnel-table'});
  const head = el('tr',{},[el('th',{},['Stage'])]);
  f.months.forEach(m=> head.appendChild(el('th',{},[m])));
  head.appendChild(el('th',{},['Total']));
  table.appendChild(head);
  const totals = {};
  f.stages.forEach(stage=>{
    data[stage.key] = Array.isArray(data[stage.key]) ? data[stage.key] : new Array(f.months.length).fill(null);
    const tr = el('tr',{},[el('td',{class:'fixed-cell'},[stage.label])]);
    f.months.forEach((m,i)=>{
      const td = el('td',{});
      td.appendChild(numberInput(data[stage.key][i], nv=>{ data[stage.key][i]=nv; totalCell.textContent=sumArr(data[stage.key]); cb(Object.assign({},data)); }, ro));
      tr.appendChild(td);
    });
    const totalCell = el('td',{class:'total-cell'},[String(sumArr(data[stage.key]))]);
    tr.appendChild(totalCell);
    totals[stage.key] = sumArr(data[stage.key]);
    table.appendChild(tr);
  });
  scroller.appendChild(table);
  wrap.appendChild(scroller);
  if(f.stages.length>1){
    const conv = el('div',{class:'conv-row'});
    for(let i=1;i<f.stages.length;i++){
      const a=f.stages[i-1], b=f.stages[i];
      const ta=sumArr(data[a.key]), tb=sumArr(data[b.key]);
      const rate = ta? (tb/ta*100).toFixed(1)+'%' : '—';
      conv.appendChild(el('span',{class:'conv-chip'},[a.label+' → '+b.label+': '+rate]));
    }
    wrap.appendChild(conv);
  }
  return wrap;
}
function sumArr(a){ return (a||[]).reduce((s,v)=> s+(Number(v)||0), 0); }

function timelineField(f, rows, cb, ro){
  const wrap = el('div',{class:'field field-wide'},[el('label',{},[f.label])]);
  const data = Array.isArray(rows) ? rows.slice() : [];
  const scroller = el('div',{class:'table-scroll'});
  const table = el('table',{class:'edit-table'});
  function redraw(){
    table.innerHTML = '';
    const head = el('tr',{},[el('th',{},['Row'])]);
    f.months.forEach(m=> head.appendChild(el('th',{},[m])));
    if(!ro) head.appendChild(el('th',{},['']));
    table.appendChild(head);
    data.forEach((row,ri)=>{
      row.cells = row.cells || {};
      const tr = el('tr',{});
      tr.appendChild(el('td',{},[textInput(row.label||'', nv=>{ row.label=nv; cb(data.slice()); }, ro)]));
      f.months.forEach(m=>{
        const td = el('td',{});
        td.appendChild(textInput(row.cells[m]||'', nv=>{ row.cells[m]=nv; cb(data.slice()); }, ro));
        tr.appendChild(td);
      });
      if(!ro) tr.appendChild(el('td',{},[el('button',{class:'icon-btn', onclick:()=>{ data.splice(ri,1); cb(data.slice()); redraw(); }},['✕'])]));
      table.appendChild(tr);
    });
  }
  redraw();
  scroller.appendChild(table);
  wrap.appendChild(scroller);
  if(!ro) wrap.appendChild(el('button',{class:'btn-add', onclick:()=>{ data.push({label:'',cells:{}}); cb(data.slice()); redraw(); }},['+ '+(f.addLabel||'Add row')]));
  return wrap;
}


/* ============================= WEEK TIMELINES ============================= */
// Shared header (month row + W1..W4 row) for the Entity Timeline and the LC Timeline grids.
function weekHeaderRows(firstLabel){
  const months = el('tr',{class:'wk-months'},[el('th',{class:'wk-first', rowspan:'2'},[firstLabel])]);
  TIMELINE_MONTHS.forEach(m=> months.appendChild(el('th',{colspan:'4', class:'wk-month'},[m])));
  const weeks = el('tr',{class:'wk-weeks'});
  TIMELINE_WEEKS.forEach((w,i)=> weeks.appendChild(el('th',{class:'wk-w'+(i%4===0?' wk-mstart':'')},[w.week])));
  return [months, weeks];
}
function entityTimelineBox(){
  const et = ENTITY_TIMELINE;
  const box = el('details',{class:'nd-ref et-box', open:''});
  box.appendChild(el('summary',{},['🗓️ '+et.title+' — plan around these national moments'+(et.status==='draft'?' (draft, will be updated)':'')]));
  const body = el('div',{class:'nd-ref-body'});
  const legend = el('div',{class:'et-legend'},[
    el('span',{},[el('i',{class:'et-sw', style:'background:#00ff00'}),'start']),
    el('span',{},[el('i',{class:'et-sw', style:'background:#ff0000'}),'deadline']),
  ]);
  Object.keys(et.groups).forEach(g=> legend.appendChild(el('span',{},[el('i',{class:'et-sw', style:'background:'+et.groups[g]}), g])));
  body.appendChild(legend);
  const scroller = el('div',{class:'table-scroll wk-scroll'});
  const table = el('table',{class:'wk-table et-table'});
  weekHeaderRows('National activity').forEach(r=>table.appendChild(r));
  let lastGroup = null;
  et.items.forEach(it=>{
    if(it.group!==lastGroup){
      lastGroup = it.group;
      table.appendChild(el('tr',{class:'wk-group'},[el('td',{colspan:String(TIMELINE_WEEKS.length+1), style:'--g:'+(et.groups[it.group]||'#888')},[it.group])]));
    }
    const tr = el('tr',{},[el('td',{class:'wk-first'},[it.label])]);
    TIMELINE_WEEKS.forEach((w,i)=>{
      const c = it.cells[i];
      const td = el('td',{class:'wk-cell'+(i%4===0?' wk-mstart':''), title: c ? it.label+' — '+w.month+' '+w.week : ''});
      if(c) td.appendChild(el('span',{class:'wk-fill', style:'background:'+c}));
      tr.appendChild(td);
    });
    table.appendChild(tr);
  });
  scroller.appendChild(table);
  body.appendChild(scroller);
  body.appendChild(el('p',{class:'et-note'},['Updated '+et.updated+'. The MC updates this as the entity timeline is finalised.']));
  box.appendChild(body);
  return box;
}
// Week-by-week plan: rows of {label, weeks:[index…]}; click a week to toggle it.
function weekPlanField(f, rowsIn, cb, ro){
  const rows = (Array.isArray(rowsIn) ? rowsIn : []).map(r=>({label:r.label||'', weeks:Array.isArray(r.weeks)? r.weeks.slice() : []}));
  const wrap = el('div',{class:'field field-wide'},[el('label',{},[f.label])]);
  const scroller = el('div',{class:'table-scroll wk-scroll'});
  const table = el('table',{class:'wk-table'});
  function emit(){ cb(rows.map(r=>({label:r.label, weeks:r.weeks.slice().sort((a,b)=>a-b)}))); }
  function redraw(){
    table.innerHTML = '';
    weekHeaderRows('Activity').forEach(r=>table.appendChild(r));
    if(!rows.length){
      table.appendChild(el('tr',{},[el('td',{class:'wk-empty', colspan:String(TIMELINE_WEEKS.length+1)},[ro ? 'Nothing planned here yet.' : 'No activities yet — add one below, then click the weeks it runs in.'])]));
    }
    rows.forEach((row,ri)=>{
      const first = el('td',{class:'wk-first'});
      const inp = el('input',{type:'text', value:row.label, placeholder:'Activity name'}); inp.disabled = !!ro;
      inp.addEventListener('input', ()=>{ row.label = inp.value; emit(); });
      first.appendChild(inp);
      if(!ro) first.appendChild(el('button',{class:'icon-btn wk-del', title:'Remove activity', onclick:()=>{ rows.splice(ri,1); emit(); redraw(); }},['✕']));
      const tr = el('tr',{},[first]);
      TIMELINE_WEEKS.forEach((w,i)=>{
        const on = row.weeks.includes(i);
        const td = el('td',{class:'wk-cell'+(i%4===0?' wk-mstart':'')+(on?' on':'')+(ro?'':' wk-click'), title: w.month+' '+w.week});
        if(on) td.appendChild(el('span',{class:'wk-fill wk-fill-lc'}));
        if(!ro) td.addEventListener('click', ()=>{
          const k = row.weeks.indexOf(i);
          if(k>=0) row.weeks.splice(k,1); else row.weeks.push(i);
          emit(); redraw();
        });
        tr.appendChild(td);
      });
      table.appendChild(tr);
    });
  }
  redraw();
  scroller.appendChild(table);
  wrap.appendChild(scroller);
  if(!ro) wrap.appendChild(el('button',{class:'btn-add', onclick:()=>{ rows.push({label:'', weeks:[]}); emit(); redraw(); const inputs = table.querySelectorAll('.wk-first input'); if(inputs.length) inputs[inputs.length-1].focus(); }},['+ '+(f.addLabel||'Add activity')]));
  return wrap;
}

/* Scaling-Up-style strategy setting: Focus -> KPI(s) -> exactly 3 timed tactics each.
 * Kept deliberately shallow (no free-text linking between tables) so a focus's
 * KPIs and tactics stay attached to it instead of drifting apart like the old
 * separate "strategies" / "activities" tables did. */
function blankTactic(){ return {text:'', ddl:''}; }
function blankKpi(){ return {name:'', target:'', tactics:[blankTactic(),blankTactic(),blankTactic()]}; }
function blankFocus(){ return {name:'', kpis:[blankKpi()]}; }
function normalizeFocusPlan(arrIn){
  return (arrIn||[]).map(fc=>({
    name: fc.name||'',
    kpis: (fc.kpis && fc.kpis.length ? fc.kpis : [blankKpi()]).map(k=>({
      name: k.name||'', target: k.target||'',
      tactics: [0,1,2].map(i=>({ text:(k.tactics&&k.tactics[i]&&k.tactics[i].text)||'', ddl:(k.tactics&&k.tactics[i]&&k.tactics[i].ddl)||'' })),
    })),
  }));
}
function focusPlanField(f, arrIn, cb, ro){
  const arr = normalizeFocusPlan(arrIn);
  const wrap = el('div',{class:'field field-wide'},[el('label',{},[f.label])]);
  const box = el('div',{class:'focusplan-box'});

  function redraw(){
    box.innerHTML = '';
    arr.forEach((focus,fi)=>{
      const card = el('div',{class:'focus-card'});
      const head = el('div',{class:'focus-head'},[
        el('span',{class:'focus-n'},['Focus '+(fi+1)]),
        miniInput(focus.name, 'Name this focus', nv=>{ focus.name=nv; cb(arr); }, ro),
      ]);
      if(!ro) head.appendChild(el('button',{class:'icon-btn', onclick:()=>{ arr.splice(fi,1); cb(arr); redraw(); }},['✕ remove focus']));
      card.appendChild(head);

      focus.kpis.forEach((kpi,ki)=>{
        const kpiBox = el('div',{class:'kpi-box'});
        const kpiHead = el('div',{class:'kpi-head'},[
          el('span',{class:'kpi-n'},['KPI '+(ki+1)]),
          miniInput(kpi.name, 'KPI to follow (e.g. #APD oGV)', nv=>{ kpi.name=nv; cb(arr); }, ro),
          miniInput(kpi.target, 'Target', nv=>{ kpi.target=nv; cb(arr); }, ro),
        ]);
        if(!ro && focus.kpis.length>1) kpiHead.appendChild(el('button',{class:'icon-btn', onclick:()=>{ focus.kpis.splice(ki,1); cb(arr); redraw(); }},['✕']));
        kpiBox.appendChild(kpiHead);

        const tt = el('div',{class:'tactic-trio'});
        kpi.tactics.forEach((t,ti)=>{
          tt.appendChild(el('div',{class:'tactic-cell'},[
            el('span',{class:'tactic-n'},['Tactic '+(ti+1)]),
            miniInput(t.text, 'What will be done', nv=>{ t.text=nv; cb(arr); }, ro),
            (function(){ const i=el('input',{type:'date', value:t.ddl||''}); i.disabled=!!ro; i.addEventListener('input', ()=>{ t.ddl=i.value; cb(arr); }); return i; })(),
          ]));
        });
        kpiBox.appendChild(tt);
        card.appendChild(kpiBox);
      });
      if(!ro) card.appendChild(el('button',{class:'btn-add btn-add-kpi', onclick:()=>{ focus.kpis.push(blankKpi()); cb(arr); redraw(); }},['+ Add KPI']));
      box.appendChild(card);
    });
  }
  redraw();
  wrap.appendChild(box);
  if(!ro) wrap.appendChild(el('button',{class:'btn-add', onclick:()=>{ arr.push(blankFocus()); cb(arr); redraw(); }},['+ '+(f.addLabel||'Add focus')]));
  return wrap;
}

/* ============================= BOOT ============================= */
window.addEventListener('DOMContentLoaded', boot);
window.__TEST_boot = boot;
window.__TEST_open = openModule;
window.__TEST_state = STATE;
window.__TEST_saveSection = saveSection;
window.__TEST_moduleStorageIds = moduleStorageIds;
})();
