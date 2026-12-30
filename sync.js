/* LC Semester Planning — sync with the backend Google Sheet.
 * Paste the Apps Script web app URL (ends in /exec) between the quotes below.
 * While it is empty, the site works fully offline: everything is saved only
 * in this browser (per LC), which is fine for trying the tool out before the
 * backend is deployed. See backend/SETUP.md. */
(function(){
  const API_URL = 'https://script.google.com/macros/s/AKfycbwtxG4Ot7q6QlEq2wcSr-JliOQ1R8itiKzTIyONJ8OAqMAevead6nyZM_GFg-GxGwzc/exec';

  const AUTH_KEY = 'lcmtAuth';
  const LOCAL_PREFIX = 'lcmtLocal::';
  let pill = null;

  function auth(){ try{ return JSON.parse(localStorage.getItem(AUTH_KEY)||'null'); }catch(e){ return null; } }
  function setAuth(a){ try{ localStorage.setItem(AUTH_KEY, JSON.stringify(Object.assign({ts:Date.now()}, a))); }catch(e){} }
  function clearAuth(){ try{ localStorage.removeItem(AUTH_KEY); }catch(e){} }

  function ensurePill(){
    if(pill || !document.body) return pill;
    pill = document.createElement('div');
    pill.className = 'sync-pill';
    pill.setAttribute('role','status');
    document.body.appendChild(pill);
    return pill;
  }
  function status(text, tone){
    const p = ensurePill(); if(!p) return;
    p.textContent = text;
    p.dataset.tone = tone||'';
    p.style.opacity = '1';
    clearTimeout(status._t);
    if(tone==='good') status._t = setTimeout(()=>{ p.style.opacity='0'; }, 2200);
  }
  function hhmm(d){ return d.toLocaleTimeString([], {hour:'2-digit', minute:'2-digit'}); }

  async function call(action, payload){
    const res = await fetch(API_URL, {method:'POST', headers:{'Content-Type':'text/plain;charset=utf-8'},
      body: JSON.stringify(Object.assign({action}, payload||{}))});
    const out = await res.json();
    if(!out.ok && out.error==='not_logged_in'){ clearAuth(); location.reload(); }
    return out;
  }

  function localKey(lc, module){ return LOCAL_PREFIX + lc + '::' + module; }
  function localGetAll(lc){
    const out = [];
    for(let i=0;i<localStorage.length;i++){
      const k = localStorage.key(i);
      if(k && k.indexOf(LOCAL_PREFIX+lc+'::')===0){
        try{ out.push(JSON.parse(localStorage.getItem(k))); }catch(e){}
      }
    }
    return out;
  }

  window.SYNC = {
    enabled: !!API_URL,

    auth, setAuth, clearAuth,

    async login(password, name){
      if(window.SYNC.enabled) return call('login', {password, name});
      return {ok:false, error:'offline'}; // handled by caller via LC_PASSWORDS fallback
    },

    // Every saved module for this LC (local fallback: everything in this browser).
    async loadAll(lc){
      if(window.SYNC.enabled){
        const a = auth();
        const out = await call('load', {token:a && a.token, lc});
        return out.ok ? out.sections : [];
      }
      return localGetAll(lc);
    },

    // MC only: every saved module, every LC, in one call — the data behind the National Overview.
    async loadNational(){
      if(window.SYNC.enabled){
        const a = auth();
        const out = await call('load', {token:a && a.token}); // no lc → backend returns every LC
        return out.ok ? out.sections : [];
      }
      // No backend yet: the best this browser can do is whatever LCs were tried locally on it.
      const out = [];
      for(let i=0;i<localStorage.length;i++){
        const k = localStorage.key(i);
        if(k && k.indexOf(LOCAL_PREFIX)===0){
          try{ out.push(JSON.parse(localStorage.getItem(k))); }catch(e){}
        }
      }
      return out;
    },

    // Read-only cross-tool read: another tool's saved rows for this LC on the
    // same shared Sheet (e.g. tool:'preplanning' to show what an LCVP already
    // wrote in Pre-Planning, to revisit at NLC Day 1). Returns [] until the
    // backend is pointed at a Sheet shared with that tool.
    async loadFromTool(tool, lc){
      if(window.SYNC.enabled){
        const a = auth();
        const out = await call('load', {token:a && a.token, lc, tool});
        return out.ok ? out.sections : [];
      }
      return [];
    },

    async loadOne(lc, module){
      if(window.SYNC.enabled){
        const a = auth();
        const out = await call('load', {token:a && a.token, lc, module});
        return out.ok && out.sections[0] ? out.sections[0] : null;
      }
      try{ return JSON.parse(localStorage.getItem(localKey(lc, module))); }catch(e){ return null; }
    },

    async save(lc, module, data, by){
      if(window.SYNC.enabled){
        status('Saving…');
        try{
          const a = auth();
          const out = await call('save', {token:a && a.token, lc, module, data, by});
          if(out.ok) status('Saved · '+hhmm(new Date()), 'good');
          else if(out.error==='deadline_passed') status('Deadline passed — no longer saving.', 'bad');
          else status('Could not save to the sheet.', 'bad');
          return out;
        }catch(e){ status('Offline — not saved to the sheet.', 'bad'); return {ok:false, error:'network'}; }
      }
      try{
        localStorage.setItem(localKey(lc, module), JSON.stringify({lc, module, status:'in_progress', updated:new Date().toISOString(), by, data}));
        status('Saved on this device · '+hhmm(new Date()), 'good');
      }catch(e){ status('Could not save.', 'bad'); }
      return {ok:true};
    },
  };

  let saveTimer = null;
  window.SYNC.queueSave = function(lc, module, data, by){
    clearTimeout(saveTimer);
    status('Editing…');
    saveTimer = setTimeout(()=>window.SYNC.save(lc, module, data, by), 900);
  };
})();
