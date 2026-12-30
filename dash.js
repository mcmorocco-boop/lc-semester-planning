/* LC Semester Planning — "Plan analytics" for the LC Dashboard.
 * Reads everything an LC has planned (STATE.sections, via helpers passed in from
 * app.js) and turns it into charts: exchange, marketing, finance, people, BD/EwA,
 * direction and strategy execution. Pure SVG, no libraries, no network.
 *
 * Colour roles (validated for the dark HAKI surface #140d0d):
 *   series  GV #f85a40 · GTa #0aa3aa · GTe #dd7a1e  (AIESEC product families)
 *   pair    plan A = #f85a40 (red) · plan B = #0aa3aa (teal)
 *   ordinal #8f1c22 → #d12128 → #ff5a52 → #ffa29c   (ordered tiers)
 *   context #6b5a5a (neutral "other")
 * Text always uses text inks, never the series colour.
 */
(function(){
  const NS = 'http://www.w3.org/2000/svg';
  const C = {
    gv:'#f85a40', gta:'#0aa3aa', gte:'#dd7a1e', other:'#6b5a5a',
    a:'#f85a40', b:'#0aa3aa',
    ord:['#8f1c22','#d12128','#ff5a52','#ffa29c'],
    grid:'rgba(255,255,255,0.07)', axis:'rgba(255,255,255,0.18)',
    t1:'#f6f1f1', t2:'#c8b6b6', t3:'#9a8282', surface:'#140d0d',
  };
  const MONTHS = (typeof MONTHS_12!=='undefined') ? MONTHS_12 : ['Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec','Jan'];
  const PRODUCTS = [
    {label:'oGV',  id:'goal_ogv',  fam:'gv'},
    {label:'oGTa', id:'goal_ogta', fam:'gta'},
    {label:'oGTe', id:'goal_ogte', fam:'gte'},
    {label:'iGV',  id:'goal_igv',  fam:'gv'},
    {label:'iGTa', id:'goal_igta', fam:'gta'},
    {label:'iGTe', id:'goal_igte', fam:'gte'},
  ];

  /* ---------------- small utils ---------------- */
  const num = v => { const n = Number(v); return isFinite(n) ? n : 0; };
  const sum = a => (a||[]).reduce((s,v)=> s+num(v), 0);
  const avg = a => { const v=(a||[]).filter(x=>typeof x==='number' && !isNaN(x)); return v.length ? v.reduce((s,x)=>s+x,0)/v.length : NaN; };
  const slug = s => String(s).toLowerCase().replace(/[^a-z0-9]+/g,'_').replace(/^_|_$/g,'');
  const fmt = n => { n = Math.round(n*10)/10; return Math.abs(n)>=1000 ? n.toLocaleString('en-US',{maximumFractionDigits:0}) : String(n); };
  const pct = (a,b) => b ? (a/b*100).toFixed(0)+'%' : '—';
  const months12 = arr => MONTHS.map((_,i)=> num(arr && arr[i]));
  function rowOf(obj, label){ if(!obj || typeof obj!=='object') return null; return obj[slug(label)] || obj[label] || null; }
  function niceMax(v){ if(v<=0) return 1; const p = Math.pow(10, Math.floor(Math.log10(v))); const m = v/p; return (m<=1?1:m<=2?2:m<=5?5:10)*p; }
  function s(tag, attrs, kids){ const n=document.createElementNS(NS,tag); for(const k in attrs||{}) n.setAttribute(k, attrs[k]); (kids||[]).forEach(k=> k && n.appendChild(k)); return n; }
  function txt(x,y,str,o){ o=o||{}; const t=s('text',{x,y,'text-anchor':o.anchor||'start','font-size':o.size||11,fill:o.fill||C.t2,'font-weight':o.weight||500,'dominant-baseline':o.base||'auto'}); t.textContent=str; return t; }
  function svgRoot(W,H,label){ return s('svg',{viewBox:`0 0 ${W} ${H}`,class:'pv-svg',role:'img','aria-label':label||'chart',preserveAspectRatio:'xMidYMid meet'}); }

  /* ---------------- tooltip ---------------- */
  let tip = null;
  function tipEl(){ if(!tip){ tip = document.createElement('div'); tip.className='pv-tip'; document.body.appendChild(tip); } return tip; }
  function showTip(evt, html){ const t=tipEl(); t.innerHTML=html; t.style.opacity='1'; moveTip(evt); }
  function moveTip(evt){ const t=tipEl(); const pad=14; let x=evt.clientX+pad, y=evt.clientY+pad; const r=t.getBoundingClientRect(); if(x+r.width>innerWidth-8) x=evt.clientX-r.width-pad; if(y+r.height>innerHeight-8) y=evt.clientY-r.height-pad; t.style.left=x+'px'; t.style.top=y+'px'; }
  function hideTip(){ if(tip) tip.style.opacity='0'; }
  function hover(node, html){ node.addEventListener('mouseenter', e=>showTip(e, typeof html==='function'?html():html)); node.addEventListener('mousemove', moveTip); node.addEventListener('mouseleave', hideTip); node.style.cursor='default'; return node; }
  const sw = c => `<i class="pv-sw" style="background:${c}"></i>`;

  /* ---------------- chart primitives ---------------- */
  // rounded-end bar path: horizontal (anchored left) or vertical (anchored bottom)
  function barH(x,y,w,h,r){ r=Math.min(r,h/2,w); if(w<=0) return s('path',{d:''}); return s('path',{d:`M${x},${y} h${w-r} a${r},${r} 0 0 1 ${r},${r} v${h-2*r} a${r},${r} 0 0 1 -${r},${r} h-${w-r} Z`}); }
  function barV(x,y,w,h,r){ r=Math.min(r,w/2,h); if(h<=0) return s('path',{d:''}); return s('path',{d:`M${x},${y+h} v-${h-r} a${r},${r} 0 0 1 ${r},-${r} h${w-2*r} a${r},${r} 0 0 1 ${r},${r} v${h-r} Z`}); }

  // Horizontal bars, one or two series per category.
  function hBars(cats, series, opts){
    opts = opts||{};
    const W=560, rowH = series.length>1 ? 34 : 26, top=8, left=opts.left||92, right=58;
    const H = top + cats.length*rowH + 22;
    const max = opts.max || niceMax(Math.max(1, ...series.flatMap(sr=>sr.values)));
    const x = v => left + (v/max)*(W-left-right);
    const svg = svgRoot(W,H,opts.label);
    [0,0.5,1].forEach(f=>{ const gx=left+f*(W-left-right); svg.appendChild(s('line',{x1:gx,y1:top,x2:gx,y2:H-20,stroke:C.grid})); svg.appendChild(txt(gx,H-6,fmt(max*f),{anchor:'middle',size:10,fill:C.t3})); });
    cats.forEach((c,i)=>{
      const y0 = top + i*rowH;
      svg.appendChild(txt(left-10, y0+rowH/2, c, {anchor:'end', size:11.5, fill:C.t1, base:'middle'}));
      const bh = series.length>1 ? 11 : 14, gap = 2;
      series.forEach((sr,si)=>{
        const v = num(sr.values[i]);
        const by = y0 + (rowH - (bh*series.length + gap*(series.length-1)))/2 + si*(bh+gap);
        const b = barH(left, by, Math.max(0, x(v)-left), bh, 4); b.setAttribute('fill', sr.colors ? sr.colors[i] : sr.color);
        svg.appendChild(b);
        if(v) svg.appendChild(txt(x(v)+6, by+bh/2, fmt(v)+(opts.unit||''), {size:10.5, fill:C.t2, base:'middle'}));
        const hit = s('rect',{x:left, y:by-3, width:W-left-right, height:bh+6, fill:'transparent'});
        hover(hit, `<b>${c}</b><br>${sw(sr.colors?sr.colors[i]:sr.color)}${sr.name}: <b>${fmt(v)}${opts.unit||''}</b>`);
        svg.appendChild(hit);
      });
    });
    return svg;
  }

  // Monthly line chart with crosshair tooltip.
  function lineChart(series, opts){
    opts = opts||{};
    const W=560,H=230, l=44, r=16, t=14, b=28;
    const max = niceMax(Math.max(1, ...series.flatMap(sr=>sr.values)));
    const x = i => l + i*(W-l-r)/(MONTHS.length-1);
    const y = v => t + (1-v/max)*(H-t-b);
    const svg = svgRoot(W,H,opts.label);
    [0,0.25,0.5,0.75,1].forEach(f=>{ const gy=y(max*f); svg.appendChild(s('line',{x1:l,y1:gy,x2:W-r,y2:gy,stroke:C.grid})); svg.appendChild(txt(l-8,gy,fmt(max*f),{anchor:'end',size:10,fill:C.t3,base:'middle'})); });
    MONTHS.forEach((m,i)=> svg.appendChild(txt(x(i),H-8,m,{anchor:'middle',size:10,fill:C.t3})));
    series.forEach(sr=>{
      const d = sr.values.map((v,i)=>(i?'L':'M')+x(i).toFixed(1)+','+y(v).toFixed(1)).join(' ');
      svg.appendChild(s('path',{d, fill:'none', stroke:sr.color, 'stroke-width':2, 'stroke-linejoin':'round', 'stroke-linecap':'round'}));
      sr.values.forEach((v,i)=>{ if(v) svg.appendChild(s('circle',{cx:x(i),cy:y(v),r:3.2,fill:sr.color,stroke:C.surface,'stroke-width':2})); });
    });
    const cross = s('line',{x1:0,y1:t,x2:0,y2:H-b,stroke:'rgba(255,255,255,0.35)','stroke-dasharray':'3,3',opacity:0});
    svg.appendChild(cross);
    const hit = s('rect',{x:l,y:t,width:W-l-r,height:H-t-b,fill:'transparent'});
    hit.addEventListener('mousemove', e=>{
      const pt = svg.createSVGPoint(); pt.x=e.clientX; pt.y=e.clientY; const loc = pt.matrixTransform(svg.getScreenCTM().inverse());
      const i = Math.max(0, Math.min(MONTHS.length-1, Math.round((loc.x-l)/((W-l-r)/(MONTHS.length-1)))));
      cross.setAttribute('x1',x(i)); cross.setAttribute('x2',x(i)); cross.setAttribute('opacity',1);
      showTip(e, `<b>${MONTHS[i]}</b>`+series.map(sr=>`<br>${sw(sr.color)}${sr.name}: <b>${fmt(sr.values[i])}${opts.unit||''}</b>`).join(''));
    });
    hit.addEventListener('mouseleave', ()=>{ cross.setAttribute('opacity',0); hideTip(); });
    svg.appendChild(hit);
    return svg;
  }

  // Monthly stacked columns.
  function stackedCols(series, opts){
    opts = opts||{}; const COLS = opts.cols || MONTHS;
    const W=opts.wide?1120:560,H=opts.wide?200:230, l=44, r=12, t=14, b=28;
    const totals = COLS.map((_,i)=> series.reduce((a,sr)=>a+num(sr.values[i]),0));
    const max = niceMax(Math.max(1,...totals));
    const slot = (W-l-r)/COLS.length, bw = Math.min(26, slot*0.62);
    const y = v => t + (1-v/max)*(H-t-b);
    const svg = svgRoot(W,H,opts.label);
    [0,0.5,1].forEach(f=>{ const gy=y(max*f); svg.appendChild(s('line',{x1:l,y1:gy,x2:W-r,y2:gy,stroke:C.grid})); svg.appendChild(txt(l-8,gy,fmt(max*f),{anchor:'end',size:10,fill:C.t3,base:'middle'})); });
    COLS.forEach((m,i)=>{
      const cx = l + slot*i + slot/2; let acc = 0;
      if(!opts.labelEvery || i%opts.labelEvery===0) svg.appendChild(txt(cx,H-8,opts.colLabel?opts.colLabel(m,i):m,{anchor:opts.labelEvery?'start':'middle',size:10,fill:C.t3}));
      const segs = series.map(sr=>({sr, v:num(sr.values[i])})).filter(z=>z.v>0);
      segs.forEach((z,si)=>{
        const y1 = y(acc+z.v), y0 = y(acc); const h = Math.max(0, y0-y1-(si<segs.length-1?2:0));
        const last = si===segs.length-1;
        const node = last ? barV(cx-bw/2, y1, bw, h, 4) : s('rect',{x:cx-bw/2, y:y1+ (si<segs.length-1?2:0), width:bw, height:Math.max(0,y0-y1-2)});
        node.setAttribute('fill', z.sr.color); svg.appendChild(node);
        acc += z.v;
      });
      if(totals[i]) svg.appendChild(txt(cx, y(totals[i])-5, fmt(totals[i]), {anchor:'middle', size:9.5, fill:C.t2}));
      const hit = s('rect',{x:l+slot*i, y:t, width:slot, height:H-t-b, fill:'transparent'});
      hover(hit, ()=> `<b>${opts.tipLabel?opts.tipLabel(m,i):m}</b> · total <b>${fmt(totals[i])}</b>`+series.map(sr=>`<br>${sw(sr.color)}${sr.name}: ${fmt(num(sr.values[i]))}`).join(''));
      svg.appendChild(hit);
    });
    return svg;
  }

  // Products × months heatmap, single hue.
  function heatmap(rows, opts){
    opts = opts||{};
    const cols = opts.cols || MONTHS;
    const W=opts.wide?1120:560, l=opts.left||(opts.wide?60:52), t=6, cell=(W-l-6)/cols.length, ch=opts.wide?30:24, H=t+rows.length*(ch+3)+22;
    const max = Math.max(1, ...rows.flatMap(r=>r.values));
    const svg = svgRoot(W,H,opts.label);
    rows.forEach((r,ri)=>{
      const y0 = t + ri*(ch+3);
      svg.appendChild(txt(l-8, y0+ch/2, r.label, {anchor:'end', size:11, fill:C.t1, base:'middle'}));
      r.values.forEach((v,ci)=>{
        const a = v ? 0.16 + 0.84*(v/max) : 0;
        const rect = s('rect',{x:l+ci*cell+1, y:y0, width:cell-2, height:ch, rx:4, fill: v ? `rgba(255,70,60,${a.toFixed(3)})` : 'rgba(255,255,255,0.035)'});
        hover(rect, `<b>${r.label} · ${cols[ci]}</b><br>${fmt(v)} ${opts.unit||''}`);
        svg.appendChild(rect);
        if(v && (v/max>0.55 || opts.allLabels)) svg.appendChild(txt(l+ci*cell+cell/2, y0+ch/2, fmt(v), {anchor:'middle', size:9.5, fill:'#fff', weight:700, base:'middle'}));
      });
    });
    cols.forEach((m,ci)=> svg.appendChild(txt(l+ci*cell+cell/2, H-6, m, {anchor:'middle', size:10, fill:C.t3})));
    return svg;
  }

  // Funnel: stage bars with step conversion.
  function funnel(stages, opts){
    opts = opts||{};
    const W=560, rowH=30, l=118, r=96, t=4, H=t+stages.length*rowH+4;
    const max = Math.max(1, ...stages.map(z=>z.v));
    const svg = svgRoot(W,H,opts.label);
    stages.forEach((z,i)=>{
      const y0=t+i*rowH, w=(z.v/max)*(W-l-r), bh=18;
      svg.appendChild(txt(l-10, y0+rowH/2, z.label, {anchor:'end', size:11.5, fill:C.t1, base:'middle'}));
      svg.appendChild(s('rect',{x:l, y:y0+(rowH-bh)/2, width:W-l-r, height:bh, rx:4, fill:'rgba(255,255,255,0.04)'}));
      const b = barH(l, y0+(rowH-bh)/2, Math.max(0,w), bh, 4); b.setAttribute('fill', opts.color||C.a); svg.appendChild(b);
      svg.appendChild(txt(W-r+8, y0+rowH/2, fmt(z.v), {size:11.5, fill:C.t1, weight:700, base:'middle'}));
      if(i>0) svg.appendChild(txt(W-6, y0+rowH/2, pct(z.v, stages[i-1].v), {anchor:'end', size:10, fill:C.t3, base:'middle'}));
      const hit = s('rect',{x:0,y:y0,width:W,height:rowH,fill:'transparent'});
      hover(hit, `<b>${z.label}</b>: ${fmt(z.v)}`+(i? `<br>${pct(z.v,stages[i-1].v)} of ${stages[i-1].label}`:'')+(i? `<br>${pct(z.v,stages[0].v)} of ${stages[0].label}`:''));
      svg.appendChild(hit);
    });
    return svg;
  }

  // Impact (y) vs effort (x) scatter with quadrants; points direct-labelled.
  function priorityMap(pts){
    const W=560,H=300,l=46,r=16,t=16,b=36;
    const x = v => l + (v/5)*(W-l-r), y = v => t + (1-v/5)*(H-t-b);
    const svg = svgRoot(W,H,'Impact versus effort by product');
    svg.appendChild(s('rect',{x:l,y:t,width:(W-l-r)/2,height:(H-t-b)/2,fill:'rgba(46,230,166,0.06)'}));
    [0,1,2,3,4,5].forEach(v=>{ svg.appendChild(s('line',{x1:x(v),y1:t,x2:x(v),y2:H-b,stroke:C.grid})); svg.appendChild(s('line',{x1:l,y1:y(v),x2:W-r,y2:y(v),stroke:C.grid})); svg.appendChild(txt(x(v),H-b+14,String(v),{anchor:'middle',size:10,fill:C.t3})); svg.appendChild(txt(l-8,y(v),String(v),{anchor:'end',size:10,fill:C.t3,base:'middle'})); });
    svg.appendChild(s('line',{x1:x(2.5),y1:t,x2:x(2.5),y2:H-b,stroke:C.axis,'stroke-dasharray':'4,4'}));
    svg.appendChild(s('line',{x1:l,y1:y(2.5),x2:W-r,y2:y(2.5),stroke:C.axis,'stroke-dasharray':'4,4'}));
    svg.appendChild(txt(l+8,t+14,'Quick wins — high impact, low effort',{size:10,fill:'#8ff0c9',weight:700}));
    svg.appendChild(txt((l+W-r)/2,H-4,'Effort →',{anchor:'middle',size:10.5,fill:C.t2}));
    const yl = txt(12,(t+H-b)/2,'Impact →',{anchor:'middle',size:10.5,fill:C.t2}); yl.setAttribute('transform',`rotate(-90 12 ${(t+H-b)/2})`); svg.appendChild(yl);
    pts.filter(p=>p.n).forEach(p=>{
      const c = s('circle',{cx:x(p.effort),cy:y(p.impact),r:8,fill:C[p.fam]||C.a,stroke:C.surface,'stroke-width':2});
      hover(c, `<b>${p.product}</b><br>Impact ${p.impact.toFixed(2)} / 5<br>Effort ${p.effort.toFixed(2)} / 5<br>${p.n} EB answer${p.n>1?'s':''}`);
      svg.appendChild(c);
      svg.appendChild(txt(x(p.effort)+12, y(p.impact), p.product, {size:11, fill:C.t1, weight:700, base:'middle'}));
    });
    return svg;
  }

  /* ---------------- layout pieces ---------------- */
  function legend(items){ return h('div',{class:'pv-legend'}, items.map(i=> h('span',{},[h('i',{class:'pv-sw',style:'background:'+i.color}), i.name]))); }
  function h(tag, attrs, kids){ const n=document.createElement(tag); for(const k in attrs||{}){ if(k==='class') n.className=attrs[k]; else if(k.startsWith('on')) n.addEventListener(k.slice(2),attrs[k]); else n.setAttribute(k,attrs[k]); } (kids||[]).forEach(k=>{ if(k!=null) n.appendChild(typeof k==='string'||typeof k==='number'?document.createTextNode(String(k)):k); }); return n; }
  function dataTable(head, rows){
    const t = h('table',{class:'readout pv-table'});
    t.appendChild(h('tr',{}, head.map(x=>h('th',{},[x]))));
    rows.forEach(r=> t.appendChild(h('tr',{}, r.map(x=>h('td',{},[x==null?'—':(typeof x==='number'?fmt(x):String(x))])))));
    return t;
  }
  function card(o){
    // o: {title, takeaway, chart, legend, table:{head,rows}, empty, go, goLabel, wide}
    const c = h('div',{class:'pv-card'+(o.wide?' pv-wide':'')});
    c.appendChild(h('div',{class:'pv-card-head'},[h('div',{class:'pv-title'},[o.title]), o.badge? h('span',{class:'pv-badge'},[o.badge]) : null]));
    if(o.empty){
      c.classList.add('pv-empty');
      c.appendChild(h('p',{class:'pv-empty-msg'},[o.empty]));
      if(o.go) c.appendChild(h('button',{class:'pv-go', onclick:o.go},[(o.goLabel||'Open section')+' →']));
      return c;
    }
    if(o.takeaway) c.appendChild(h('p',{class:'pv-takeaway'},[o.takeaway]));
    if(o.kpis) c.appendChild(o.kpis);
    if(o.legend) c.appendChild(o.legend);
    if(o.chart) c.appendChild(h('div',{class:'pv-chart'},[o.chart]));
    if(o.extra) c.appendChild(o.extra);
    if(o.table){
      const d = h('details',{class:'pv-details'},[h('summary',{},['Show as table'])]);
      d.appendChild(h('div',{class:'pv-table-wrap'},[dataTable(o.table.head, o.table.rows)]));
      c.appendChild(d);
    }
    return c;
  }
  function kpis(items){ return h('div',{class:'pv-kpis'}, items.map(i=> h('div',{class:'pv-kpi'},[h('div',{class:'pv-kpi-v'},[i.v]), h('div',{class:'pv-kpi-l'},[i.l])]))); }
  function section(title, sub){ return h('div',{class:'pv-section'},[h('h3',{},[title]), sub? h('p',{},[sub]) : null]); }
  function grid(cards){ return h('div',{class:'pv-grid'}, cards); }

  /* ---------------- the dashboard ---------------- */
  function render(panel, ctx){
    const D = ctx.sectionData, go = id => ()=>ctx.openModule(id);
    const storage = id => ctx.moduleStorageIds(ctx.moduleById(id));
    const root = h('div',{class:'pv-root'});
    root.appendChild(h('div',{class:'pv-intro'},[
      h('h2',{class:'pv-h2'},['Plan analytics']),
      h('p',{},[ctx.introText || 'Everything your EB has planned so far, turned into numbers and charts. It updates live as sections are filled — hover any mark for the exact value.']),
    ]));

    /* ===== EXCHANGE ===== */
    const ex = PRODUCTS.map(p=>{
      const d = D(p.id), f = d.funnel || {};
      const apdMonthly = months12(f.approvals), reaMonthly = months12(f.realised);
      return Object.assign({}, p, {
        apd: sum(apdMonthly) || num(d.goalApd), rea: sum(reaMonthly) || num(d.goalRea),
        apdMonthly, reaMonthly,
        stages: ['applicants','accepted','approvals','realised','finished','complete'].map(k=> sum(months12(f[k]))),
        projects: Array.isArray(d.focusProjects) ? d.focusProjects : [], ir: Array.isArray(d.focusIR) ? d.focusIR : [],
      });
    });
    const exAny = ex.some(p=>p.apd||p.rea);
    const totApd = sum(ex.map(p=>p.apd)), totRea = sum(ex.map(p=>p.rea));
    root.appendChild(section('🌍 Exchange', 'Goals, monthly rhythm and funnel across all six products'));
    const exCards = [];
    if(!exAny){
      exCards.push(card({title:'Exchange goals by product', wide:true, empty:'No exchange goals yet. Each LCVP sets #APD / #REA and a monthly funnel in their Numerical Goal Setting page.', go:go('goal_ogv'), goLabel:'Open oGV goal setting'}));
    } else {
      const top = ex.slice().sort((a,b)=>b.apd-a.apd)[0];
      exCards.push(card({title:'Term goals by product', badge: fmt(totApd)+' APD · '+fmt(totRea)+' REA',
        takeaway: `${top.label} carries the biggest share: ${fmt(top.apd)} APD (${pct(top.apd,totApd)} of the LC total). Overall APD→REA: ${pct(totRea,totApd)}.`,
        legend: legend([{name:'#APD goal',color:C.a},{name:'#REA goal',color:C.b}]),
        chart: hBars(ex.map(p=>p.label), [{name:'#APD goal',color:C.a,values:ex.map(p=>p.apd)},{name:'#REA goal',color:C.b,values:ex.map(p=>p.rea)}], {label:'APD and REA goals by product'}),
        table:{head:['Product','#APD','#REA','APD→REA'], rows:ex.map(p=>[p.label,p.apd,p.rea,pct(p.rea,p.apd)])}}));
      const apdM = MONTHS.map((_,i)=> sum(ex.map(p=>p.apdMonthly[i]))), reaM = MONTHS.map((_,i)=> sum(ex.map(p=>p.reaMonthly[i])));
      if(sum(apdM)+sum(reaM)){
        const peak = apdM.indexOf(Math.max(...apdM));
        exCards.push(card({title:'Monthly exchange rhythm', badge:'Feb → Jan',
          takeaway:`Peak approvals month: ${MONTHS[peak]} with ${fmt(apdM[peak])} APD planned. ${apdM.filter(v=>!v).length ? apdM.filter(v=>!v).length+' month(s) have no APD planned yet.' : 'Every month has approvals planned.'}`,
          legend: legend([{name:'APD',color:C.a},{name:'REA',color:C.b}]),
          chart: lineChart([{name:'APD',color:C.a,values:apdM},{name:'REA',color:C.b,values:reaM}],{label:'Monthly APD and REA plan'}),
          table:{head:['Month','APD','REA'], rows:MONTHS.map((m,i)=>[m,apdM[i],reaM[i]])}}));
        exCards.push(card({title:'Approvals heatmap — product × month', wide:true,
          takeaway:'Darker = more approvals planned. Gaps show months where a product has nothing planned.',
          chart: heatmap(ex.map(p=>({label:p.label, values:p.apdMonthly})),{unit:'APD',wide:true,label:'Approvals by product and month'}),
          table:{head:['Product'].concat(MONTHS), rows:ex.map(p=>[p.label].concat(p.apdMonthly))}}));
      }
      const st = ['Applicants','Accepted','Approvals','Realised','Finished','Complete'];
      const stv = st.map((_,i)=> sum(ex.map(p=>p.stages[i])));
      if(sum(stv)){
        const weakest = stv.slice(1).map((v,i)=>({i:i+1, r: stv[i]? v/stv[i] : 1})).filter(z=>stv[z.i-1]).sort((a,b)=>a.r-b.r)[0];
        exCards.push(card({title:'Exchange funnel — all products', badge:'term totals',
          takeaway: weakest ? `Biggest drop: ${st[weakest.i-1]} → ${st[weakest.i]} (${(weakest.r*100).toFixed(0)}% convert).` : '',
          chart: funnel(st.map((l,i)=>({label:l, v:stv[i]})),{label:'Exchange funnel totals'}),
          table:{head:['Stage','Total','From previous'], rows:st.map((l,i)=>[l,stv[i],i?pct(stv[i],stv[i-1]):'—'])}}));
      }
      const projects = ex.flatMap(p=> p.projects.filter(r=>r.project).map(r=>({p:p.label, name:r.project, sdg:r.sdg||'', apd:num(r.apd)})));
      const irs = ex.flatMap(p=> p.ir.filter(r=>r.country||r.lc).map(r=>({p:p.label, name:(r.lc? r.lc+', ':'')+(r.country||''), apd:num(r.approvals), rea:num(r.realised), step:r.nextStep||''})));
      if(projects.length || irs.length){
        const box = h('div',{});
        if(projects.length) box.appendChild(hBars(projects.slice().sort((a,b)=>b.apd-a.apd).slice(0,10).map(x=>x.name+' ('+x.p+')'), [{name:'#APD',color:C.a,values:projects.slice().sort((a,b)=>b.apd-a.apd).slice(0,10).map(x=>x.apd)}], {left:190,label:'Focus projects by APD'}));
        exCards.push(card({title:'Focus projects & IR partners', badge: projects.length+' projects · '+irs.length+' partners',
          takeaway: projects.length ? `Top focus project: ${projects.slice().sort((a,b)=>b.apd-a.apd)[0].name}.` : 'No focus projects yet; IR partners listed below.',
          chart: projects.length ? box : null,
          extra: irs.length ? dataTable(['Product','Partner','APD','REA','Next step'], irs.map(x=>[x.p,x.name,x.apd,x.rea,x.step])) : null,
          table: projects.length ? {head:['Product','Project','SDG','#APD'], rows:projects.map(x=>[x.p,x.name,x.sdg,x.apd])} : null}));
      }
    }
    root.appendChild(grid(exCards));

    /* ===== MARKETING ===== */
    const mkt = D('goal_mkt'), camp = D('campaigns');
    root.appendChild(section('📣 Marketing', 'Sign-up plan, channel mix and campaigns'));
    const mCards = [];
    const suN = mkt.suByNature || {};
    const suSeries = [{name:'GV',color:C.gv,values:months12(suN.gv)},{name:'GTa',color:C.gta,values:months12(suN.gta)},{name:'GTe',color:C.gte,values:months12(suN.gte)},{name:'No preference',color:C.other,values:months12(suN.noPref)}];
    const suTot = sum(suSeries.flatMap(x=>x.values));
    if(suTot){
      const byNat = suSeries.map(x=>({n:x.name, v:sum(x.values)})).sort((a,b)=>b.v-a.v);
      mCards.push(card({title:'Sign-ups planned by month', badge: fmt(suTot)+' SUs',
        takeaway:`${byNat[0].n} leads the SU plan with ${fmt(byNat[0].v)} (${pct(byNat[0].v,suTot)}).`,
        legend: legend(suSeries), chart: stackedCols(suSeries,{label:'Sign-ups by month and product'}),
        table:{head:['Month'].concat(suSeries.map(x=>x.name)), rows:MONTHS.map((m,i)=>[m].concat(suSeries.map(x=>x.values[i])))}}));
    }
    const mf = mkt.funnel || {};
    const mst = [['SU','su'],['Applicants','applicants'],['Accepted','accepted'],['Approvals','approvals']].map(([l,k])=>({label:l, v:sum(months12(mf[k]))}));
    if(sum(mst.map(z=>z.v))) mCards.push(card({title:'MKT funnel — SU → APD', badge:'term totals',
      takeaway:`${pct(mst[3].v, mst[0].v)} of sign-ups are planned to become approvals.`,
      chart: funnel(mst,{label:'Marketing funnel totals'}), table:{head:['Stage','Total'], rows:mst.map(z=>[z.label,z.v])}}));
    const chRows = (typeof MODULES!=='undefined' ? (MODULES.find(m=>m.id==='goal_mkt').fields.find(f=>f.key==='channels').fixedRows) : []);
    const ch = chRows.map(l=>({l, v:num((rowOf(mkt.channels,l)||{}).contribution)})).filter(z=>z.v);
    if(ch.length){
      ch.sort((a,b)=>b.v-a.v); const chSum = sum(ch.map(z=>z.v));
      mCards.push(card({title:'Channel mix', badge: fmt(chSum)+'% allocated',
        takeaway: (Math.round(chSum)!==100 ? `Heads-up: channel shares add up to ${fmt(chSum)}%, not 100%. ` : '') + `${ch[0].l} is the main channel (${fmt(ch[0].v)}%).`,
        chart: hBars(ch.map(z=>z.l), [{name:'% of SUs',color:C.a,values:ch.map(z=>z.v)}], {left:150,unit:'%',label:'Channel contribution'}),
        table:{head:['Channel','% contribution'], rows:ch.map(z=>[z.l,z.v+'%'])}}));
    }
    const srcs = (Array.isArray(mkt.sources)?mkt.sources:[]).filter(r=>r.source);
    if(srcs.length){ srcs.sort((a,b)=>num(b.su)-num(a.su));
      mCards.push(card({title:'SUs by university / source', badge: srcs.length+' sources',
        takeaway:`${srcs[0].source} is the biggest source (${fmt(num(srcs[0].su))} SUs).`,
        chart: hBars(srcs.slice(0,10).map(r=>r.source), [{name:'SU goal',color:C.b,values:srcs.slice(0,10).map(r=>num(r.su))}], {left:160,label:'SU goal by source'}),
        table:{head:['Source','SU goal'], rows:srcs.map(r=>[r.source,num(r.su)])}})); }
    const cps = (Array.isArray(camp.campaigns)?camp.campaigns:[]).filter(r=>r.name);
    if(cps.length){ const cSum = sum(cps.map(r=>r.goalSU));
      mCards.push(card({title:'Campaigns', badge: cps.length+' campaigns',
        takeaway:`Campaigns target ${fmt(cSum)} SUs` + (num(camp.overallSU)? ` against an overall campaign goal of ${fmt(num(camp.overallSU))} (${pct(cSum,num(camp.overallSU))}).` : '.'),
        chart: hBars(cps.map(r=>r.name), [{name:'Goal SU',color:C.a,values:cps.map(r=>num(r.goalSU))}], {left:160,label:'SU goal per campaign'}),
        table:{head:['Campaign','Product','Channel','Goal SU','Start','End'], rows:cps.map(r=>[r.name,r.target||'',r.channel||'',num(r.goalSU),r.start||'',r.end||''])}})); }
    if(!mCards.length) mCards.push(card({title:'Marketing plan', wide:true, empty:'Nothing planned yet. The LCVP MKT fills the SU plan, funnel and channel mix in MKT Numerical Goal Setting.', go:go('goal_mkt'), goLabel:'Open MKT goal setting'}));
    root.appendChild(grid(mCards));

    /* ===== FINANCE ===== */
    const fin = D('goal_finance');
    root.appendChild(section('💰 Finance', 'Revenue against direct-marketing cost'));
    const fCards = [];
    const rev = months12((fin.revenue||{}).total), dm = months12((fin.dmCosts||{}).total).map(v=> v + num(fin.fixedDM));
    if(sum(rev)+sum(dm)){
      const net = sum(rev)-sum(dm);
      const neg = MONTHS.filter((_,i)=> rev[i]-dm[i] < 0);
      fCards.push(card({title:'Revenue vs DM cost by month', badge: 'net '+fmt(net),
        takeaway: neg.length ? `Cost exceeds revenue in ${neg.join(', ')}.` : 'Revenue covers DM cost in every month.',
        kpis: kpis([{v:fmt(sum(rev)),l:'Total revenue'},{v:fmt(sum(dm)),l:'Total DM cost'+(num(fin.fixedDM)?' (incl. fixed)':'')},{v:(sum(rev)?(net/sum(rev)*100).toFixed(0)+'%':'—'),l:'Net margin'}]),
        legend: legend([{name:'Revenue',color:C.b},{name:'DM cost',color:C.a}]),
        chart: lineChart([{name:'Revenue',color:C.b,values:rev},{name:'DM cost',color:C.a,values:dm}],{label:'Revenue and DM cost by month'}),
        table:{head:['Month','Revenue','DM cost','Net'], rows:MONTHS.map((m,i)=>[m,rev[i],dm[i],rev[i]-dm[i]])}}));
    }
    const prods = (Array.isArray(fin.products)?fin.products:[]).filter(r=>r.product);
    if(prods.length){
      const rows = prods.map(r=>({n:r.product, rev:num(r.unitPrice)*num(r.goalApd), dm:num(r.unitDM)*num(r.goalApd)}));
      fCards.push(card({title:'Projected revenue by product line', badge: prods.length+' lines',
        takeaway:'Unit price × goal, against unit DM cost × goal.',
        legend: legend([{name:'Projected revenue',color:C.b},{name:'Projected DM cost',color:C.a}]),
        chart: hBars(rows.map(r=>r.n), [{name:'Projected revenue',color:C.b,values:rows.map(r=>r.rev)},{name:'Projected DM cost',color:C.a,values:rows.map(r=>r.dm)}], {left:120,label:'Projected revenue and cost by product line'}),
        table:{head:['Product','Unit price','Unit DM','Goal','Revenue','DM cost'], rows:prods.map(r=>[r.product,num(r.unitPrice),num(r.unitDM),num(r.goalApd),num(r.unitPrice)*num(r.goalApd),num(r.unitDM)*num(r.goalApd)])}}));
    }
    if(!fCards.length) fCards.push(card({title:'Finance plan', wide:true, empty:'No finance plan yet. The LCVP F&L fills monthly revenue, DM costs and product lines in Finance | Goal Setting.', go:go('goal_finance'), goLabel:'Open finance goal setting'}));
    root.appendChild(grid(fCards));

    /* ===== PEOPLE ===== */
    root.appendChild(section('👥 People & membership', 'Team structure and the membership-experience funnel'));
    const pCards = [];
    const hr = D('lc_structure').hr;
    const roles = (typeof ROLES!=='undefined') ? ROLES.map(r=>r.label) : [];
    const hrRows = roles.map(l=>{ const r = rowOf(hr,l)||{}; return {l, tl:num(r.teamLeader), mg:num(r.manager), tm:num(r.teamMember), apd:num(r.goalApd)}; }).filter(r=>r.tl+r.mg+r.tm);
    if(hrRows.length){
      const tot = sum(hrRows.map(r=>r.tl+r.mg+r.tm));
      const big = hrRows.slice().sort((a,b)=>(b.tl+b.mg+b.tm)-(a.tl+a.mg+a.tm))[0];
      const tiers = [{name:'Team leader',color:C.ord[1],k:'tl'},{name:'Manager',color:C.ord[2],k:'mg'},{name:'Team member',color:C.ord[3],k:'tm'}];
      // horizontal stacked bars per department
      const W=560,rowH=26,l=110,r=40,t=4,H=t+hrRows.length*rowH+20; const max=niceMax(Math.max(...hrRows.map(x=>x.tl+x.mg+x.tm)));
      const svg = svgRoot(W,H,'Members by department and tier'); const xs=v=>(v/max)*(W-l-r);
      hrRows.forEach((d,i)=>{ const y0=t+i*rowH; let acc=0; svg.appendChild(txt(l-10,y0+rowH/2,d.l,{anchor:'end',size:11,fill:C.t1,base:'middle'}));
        const segs = tiers.filter(tr=>d[tr.k]);
        segs.forEach((tr,si)=>{ const w=xs(d[tr.k]); const last=si===segs.length-1; const node = last? barH(l+xs(acc),y0+5,Math.max(0,w),rowH-10,4) : s('rect',{x:l+xs(acc),y:y0+5,width:Math.max(0,w-2),height:rowH-10}); node.setAttribute('fill',tr.color); svg.appendChild(node); acc+=d[tr.k]; });
        svg.appendChild(txt(l+xs(acc)+6,y0+rowH/2,fmt(acc),{size:10.5,fill:C.t2,base:'middle'}));
        hover(svg.appendChild(s('rect',{x:0,y:y0,width:W,height:rowH,fill:'transparent'})), `<b>${d.l}</b>`+tiers.map(tr=>`<br>${sw(tr.color)}${tr.name}: ${d[tr.k]}`).join('')+(d.apd?`<br>Dept. APD goal: ${d.apd}`:''));
      });
      pCards.push(card({title:'Team structure by department', badge: fmt(tot)+' members',
        takeaway:`${big.l} is the largest department (${big.tl+big.mg+big.tm} people).` + (num(D('lc_overview').members)? ` LC members goal: ${fmt(num(D('lc_overview').members))}.` : ''),
        legend: legend(tiers), chart: svg,
        table:{head:['Department','Team leaders','Managers','Team members','Dept APD goal'], rows:hrRows.map(r=>[r.l,r.tl,r.mg,r.tm,r.apd])}}));
    }
    const mx = D('experiences_mapping').funnel || {};
    const mxDef = (typeof MODULES!=='undefined') ? MODULES.find(m=>m.id==='experiences_mapping').fields[0].stages : [];
    const mxSt = mxDef.map(z=>({label:z.label, v:sum(months12(mx[z.key]))}));
    if(sum(mxSt.map(z=>z.v))) pCards.push(card({title:'Membership experience funnel', badge:'term totals',
      takeaway:`${pct(mxSt[mxSt.length-1].v, mxSt[0].v)} of member sign-ups are planned to reach "${mxSt[mxSt.length-1].label}".`,
      chart: funnel(mxSt,{color:C.b,label:'Membership funnel'}), table:{head:['Stage','Total'], rows:mxSt.map(z=>[z.label,z.v])}}));
    const sessions = (Array.isArray(D('education_capacity').sessions)?D('education_capacity').sessions:[]).filter(r=>r.name);
    if(sessions.length){ const byM = MONTHS.map(m=> sessions.filter(r=>r.month===m).length);
      pCards.push(card({title:'Education sessions by month', badge: sessions.length+' sessions',
        chart: stackedCols([{name:'Sessions',color:C.b,values:byM}],{label:'Education sessions per month'}),
        table:{head:['Session','Audience','Month','PIC'], rows:sessions.map(r=>[r.name,r.audience||'',r.month||'',r.pic||''])}})); }
    if(!pCards.length) pCards.push(card({title:'People plan', wide:true, empty:'Nothing planned yet. The LCVP TM&IM fills the HR distribution and experience funnel.', go:go('lc_structure'), goLabel:'Open LC structure'}));
    root.appendChild(grid(pCards));

    /* ===== BD & EwA ===== */
    root.appendChild(section('🤝 Business development & EwA', 'Contract pipeline, partner goals and events'));
    const bCards = [];
    const bd = D('goal_bd');
    const bdGoals = ['$Revenue received','#Contracts signed','#Partners','#Events','NPS (partners)'].map(l=>({l, v:(rowOf(bd.goals,l)||{}).value})).filter(z=>z.v);
    const sf = bd.salesFunnel || {};
    const sfSt = [['Suspect','suspect'],['First contact','firstContact'],['Lead','lead'],['Proposal sent','proposal'],['Contract signed','signed']].map(([l,k])=>({label:l, v:sum(months12(sf[k]))}));
    if(sum(sfSt.map(z=>z.v)) || bdGoals.length) bCards.push(card({title:'Contract pipeline', badge: bdGoals.length? 'goals set' : 'term totals',
      takeaway: sfSt[0].v ? `${pct(sfSt[4].v, sfSt[0].v)} of suspects are planned to sign.` : '',
      kpis: bdGoals.length ? kpis(bdGoals.map(z=>({v:String(z.v), l:z.l}))) : null,
      chart: sum(sfSt.map(z=>z.v)) ? funnel(sfSt,{label:'BD contract funnel'}) : null,
      table: sum(sfSt.map(z=>z.v)) ? {head:['Stage','Total'], rows:sfSt.map(z=>[z.label,z.v])} : null}));
    const ev = (Array.isArray(D('goal_ewa').events)?D('goal_ewa').events:[]).filter(r=>r.name);
    if(ev.length) bCards.push(card({title:'EwA events', badge: ev.length+' events',
      kpis: kpis([{v:fmt(sum(ev.map(r=>r.participants))),l:'Participants engaged'},{v:fmt(sum(ev.map(r=>r.eldApproved))),l:'ELD approved'},{v:fmt(sum(ev.map(r=>r.budget))),l:'Total budget'}]),
      legend: legend([{name:'Participants',color:C.a},{name:'ELD applicants',color:C.b}]),
      chart: hBars(ev.map(r=>r.name), [{name:'Participants',color:C.a,values:ev.map(r=>num(r.participants))},{name:'ELD applicants',color:C.b,values:ev.map(r=>num(r.eldApplicants))}], {left:150,label:'Participants and ELD applicants per event'}),
      table:{head:['Event','Budget','Contracts','Participants','ELD applicants','ELD approved','NPS'], rows:ev.map(r=>[r.name,num(r.budget),num(r.contracts),num(r.participants),num(r.eldApplicants),num(r.eldApproved),num(r.nps)])}}));
    if(!bCards.length) bCards.push(card({title:'BD & EwA plan', wide:true, empty:'Nothing planned yet. The LCVP BD&EwA fills goals, the contract funnel and events.', go:go('goal_bd'), goLabel:'Open BD goal setting'}));
    root.appendChild(grid(bCards));

    /* ===== DIRECTION (Day 1) ===== */
    root.appendChild(section('🧭 Direction', 'What the EB agreed on Day 1 — battles, priorities and dream state'));
    const dCards = [];
    const battleCats = ['Membership','Exchange','F&L','Ecosystem','Data'];
    const battleSecs = storage('lc_battles').filter(id=>id.includes('__scores__')).map(id=>D(id)).filter(d=>d.scores);
    const bAgg = battleCats.map(c=>{ const vals = battleSecs.map(d=>{ const r=rowOf(d.scores,c); return r && r.score!=null && r.score!=='' ? Number(r.score) : NaN; }).filter(v=>!isNaN(v)); return {c, a:avg(vals), n:vals.length, min:vals.length?Math.min(...vals):0, max:vals.length?Math.max(...vals):0}; }).filter(z=>z.n);
    if(bAgg.length){ bAgg.sort((a,b)=>b.a-a.a);
      const split = bAgg.slice().sort((a,b)=>(b.max-b.min)-(a.max-a.min))[0];
      dCards.push(card({title:'LC battles — how big each one is', badge: battleSecs.length+' EB votes',
        takeaway:`Biggest battle: ${bAgg[0].c} (${bAgg[0].a.toFixed(1)}/5).` + (split.max-split.min>=2 ? ` The EB disagrees most on ${split.c} (scores from ${split.min} to ${split.max}).` : ''),
        chart: hBars(bAgg.map(z=>z.c), [{name:'Average score',colors:bAgg.map(z=> z.a>=3.5?C.ord[2]: z.a>=2?C.ord[1]:C.ord[0]),values:bAgg.map(z=>Math.round(z.a*10)/10)}], {max:5,unit:'/5',label:'Average battle score by category'}),
        table:{head:['Category','Average','Lowest','Highest','Votes'], rows:bAgg.map(z=>[z.c,z.a.toFixed(2),z.min,z.max,z.n])}})); }
    const opsSecs = storage('operations_focus').map(id=>D(id)).filter(d=>d.scores);
    const opsPts = ['oGV','oGTa','oGTe','iGV','iGTa','iGTe'].map(p=>{
      const imp=[], eff=[];
      opsSecs.forEach(d=>{ const r=rowOf(d.scores,p); if(!r) return; const v=k=> (r[k]===''||r[k]==null)? NaN : Number(r[k]);
        const i=avg([v('profit'),v('marketReach'),v('marketShare'),v('lifecycle')]), e=avg([v('capacity'),v('risk')]); if(!isNaN(i)) imp.push(i); if(!isNaN(e)) eff.push(e); });
      return {product:p, fam: p.slice(1).toLowerCase(), impact:avg(imp), effort:avg(eff), n:Math.min(imp.length,eff.length)};
    });
    if(opsPts.some(p=>p.n)){ const ranked = opsPts.filter(p=>p.n).sort((a,b)=>(b.impact-b.effort)-(a.impact-a.effort));
      dCards.push(card({title:'Operations focus — impact vs effort', badge: opsSecs.length+' EB answers',
        takeaway:`Best bet: ${ranked[0].product} (impact ${ranked[0].impact.toFixed(1)}, effort ${ranked[0].effort.toFixed(1)}). Lowest priority: ${ranked[ranked.length-1].product}.`,
        legend: legend([{name:'GV',color:C.gv},{name:'GTa',color:C.gta},{name:'GTe',color:C.gte}]),
        chart: priorityMap(opsPts),
        table:{head:['Product','Impact','Effort','Answers'], rows:ranked.map(p=>[p.product,p.impact.toFixed(2),p.effort.toFixed(2),p.n])}})); }
    const dream = D('lc_dream_state');
    const dreamRows = (typeof MODULES!=='undefined' ? MODULES.find(m=>m.id==='lc_dream_state').fields[0].fixedRows : []).map(l=>({l, v:(rowOf(dream.metrics,l)||{}).value})).filter(z=>z.v);
    if(dreamRows.length) dCards.push(card({title:'Dream numbers for the term', badge: dreamRows.length+' set',
      kpis: kpis(dreamRows.map(z=>({v:String(z.v), l:z.l.replace(/^#/,'# ')})))}));
    if(!dCards.length) dCards.push(card({title:'Direction', wide:true, empty:'Day 1 isn\u2019t filled yet. Battle scores, operations focus and dream state show up here once the EB fills them.', go:go('lc_battles'), goLabel:'Open LC battles'}));
    root.appendChild(grid(dCards));

    /* ===== STRATEGY & EXECUTION ===== */
    root.appendChild(section('🎯 Strategy & execution', 'Focuses, KPIs and tactics across the EB, and when the work lands'));
    const sCards = [];
    const seats = (typeof LCVP_ROLES!=='undefined' ? LCVP_ROLES : []).map(r=>({id:'strategy_'+r.id, label:r.label.replace('LCVP ','')})).concat([{id:'mogx_synergy', label:'MoGX'}]);
    const stats = seats.map(seat=>{
      const fp = Array.isArray(D(seat.id).focusPlan) ? D(seat.id).focusPlan : [];
      const focuses = fp.filter(f=>f && f.name);
      const kpisL = fp.flatMap(f=> (f.kpis||[]).filter(k=>k && k.name));
      const tactics = fp.flatMap(f=> (f.kpis||[]).flatMap(k=> (k.tactics||[]).filter(t=>t && t.text)));
      return {seat:seat.label, focuses:focuses.length, kpis:kpisL.length, tactics:tactics.length, dated:tactics.filter(t=>t.ddl).length, list:tactics};
    });
    const anyS = stats.some(x=>x.focuses||x.kpis||x.tactics);
    if(anyS){
      const tf = sum(stats.map(x=>x.focuses)), tk=sum(stats.map(x=>x.kpis)), tt=sum(stats.map(x=>x.tactics)), td=sum(stats.map(x=>x.dated));
      const missing = stats.filter(x=>!x.focuses && x.seat!=='MoGX').map(x=>x.seat);
      sCards.push(card({title:'Strategy depth by seat', badge: tf+' focuses · '+tk+' KPIs · '+tt+' tactics',
        takeaway: (missing.length? `No strategy yet: ${missing.join(', ')}. ` : 'Every seat has a strategy. ') + (tt? `${pct(td,tt)} of tactics have a deadline.` : ''),
        kpis: kpis([{v:String(tf),l:'Focuses'},{v:String(tk),l:'KPIs'},{v:String(tt),l:'Tactics'},{v:pct(td,tt),l:'Tactics with a deadline'}]),
        legend: legend([{name:'Tactics written',color:C.a},{name:'With a deadline',color:C.b}]),
        chart: hBars(stats.map(x=>x.seat), [{name:'Tactics written',color:C.a,values:stats.map(x=>x.tactics)},{name:'With a deadline',color:C.b,values:stats.map(x=>x.dated)}], {left:80,label:'Tactics per seat'}),
        table:{head:['Seat','Focuses','KPIs','Tactics','With deadline'], rows:stats.map(x=>[x.seat,x.focuses,x.kpis,x.tactics,x.dated])}}));
      // tactic deadlines by plan month (Feb..Jan)
      const due = MONTHS.map(()=>0); let outside=0;
      stats.forEach(x=> x.list.forEach(t=>{ if(!t.ddl) return; const d = new Date(t.ddl); if(isNaN(d)) return; const mi = (d.getMonth()+11)%12; due[mi]++; }));
      if(sum(due)){ const pk = due.indexOf(Math.max(...due));
        sCards.push(card({title:'When tactics are due', badge: sum(due)+' dated',
          takeaway:`${MONTHS[pk]} is the busiest month with ${due[pk]} tactic deadline${due[pk]>1?'s':''}.`+(due.filter(v=>!v).length? ` ${due.filter(v=>!v).length} month(s) have none.`:''),
          chart: stackedCols([{name:'Tactic deadlines',color:C.a,values:due}],{label:'Tactic deadlines per month'}),
          table:{head:['Month','Deadlines'], rows:MONTHS.map((m,i)=>[m,due[i]])}})); }
    }
    // timelines → activity load per month
    const tlIds = ['experiences_timeline'].concat((typeof LCVP_ROLES!=='undefined'?LCVP_ROLES:[]).map(r=>'jd_'+r.id));
    const load = MONTHS.map(()=>0); let tlRows = 0;
    tlIds.forEach(id=>{ const tl = D(id).timeline; if(!Array.isArray(tl)) return; tl.forEach(r=>{ if(!r) return; let any=false; MONTHS.forEach((m,i)=>{ if(r.cells && String(r.cells[m]||'').trim()){ load[i]++; any=true; } }); if(any) tlRows++; }); });
    if(sum(load)){ const pk = load.indexOf(Math.max(...load));
      sCards.push(card({title:'Activity load across the term', badge: tlRows+' timeline rows',
        takeaway:`Combined LC timeline, experiences timeline and every JD: ${MONTHS[pk]} is the heaviest month (${load[pk]} activities).`,
        chart: stackedCols([{name:'Planned activities',color:C.b,values:load}],{label:'Planned activities per month'}),
        table:{head:['Month','Activities'], rows:MONTHS.map((m,i)=>[m,load[i]])}})); }
    if(!sCards.length) sCards.push(card({title:'Strategy & execution', wide:true, empty:'No strategies or timelines yet. Each LCVP writes focuses → KPIs → tactics in their Strategy page.', go:go('strategy_ogv'), goLabel:'Open oGV strategy'}));
    root.appendChild(grid(sCards));

    /* ===== LC TIMELINE ===== */
    if(typeof TIMELINE_FUNCTIONS!=='undefined' && typeof TIMELINE_WEEKS!=='undefined'){
      root.appendChild(section('📅 LC Timeline', 'What each function planned, week by week — next to the Entity Timeline'));
      const tCards = [];
      const fnRows = TIMELINE_FUNCTIONS.map(fn=>{ const plan = D('lc_timeline__'+fn.id).plan; const acts = Array.isArray(plan) ? plan.filter(a=>a && a.label && (a.weeks||[]).length) : []; return {fn, acts}; });
      const totalActs = sum(fnRows.map(r=>r.acts.length));
      if(!totalActs){
        tCards.push(card({title:'LC Timeline', wide:true, empty:'No timeline yet. Each function adds its activities and weeks in the LC Timeline page (Day 3).', go:go('lc_timeline'), goLabel:'Open LC Timeline'}));
      } else {
        const perWeek = TIMELINE_WEEKS.map((_,i)=> sum(fnRows.map(r=> r.acts.filter(a=>a.weeks.includes(i)).length)));
        const pk = perWeek.indexOf(Math.max(...perWeek));
        const empty = fnRows.filter(r=>!r.acts.length).map(r=>r.fn.label);
        const ganttHost = h('div',{class:'pv-gantt'});
        const toggle = h('label',{class:'stale-toggle pv-gantt-toggle'},[h('input',{type:'checkbox'}), ' Show the Entity Timeline on top']);
        const cb = toggle.querySelector('input');
        function drawGantt(){
          ganttHost.innerHTML = '';
          const scroller = h('div',{class:'table-scroll wk-scroll'});
          const table = h('table',{class:'wk-table pv-gantt-table'});
          const months = h('tr',{class:'wk-months'},[h('th',{class:'wk-first', rowspan:'2'},['Activity'])]);
          TIMELINE_MONTHS.forEach(m=> months.appendChild(h('th',{colspan:'4', class:'wk-month'},[m])));
          const weeks = h('tr',{class:'wk-weeks'}); TIMELINE_WEEKS.forEach((w,i)=> weeks.appendChild(h('th',{class:'wk-w'+(i%4===0?' wk-mstart':'')},[w.week])));
          table.appendChild(months); table.appendChild(weeks);
          const groupRow = (label, color, count) => h('tr',{class:'wk-group'},[h('td',{colspan:String(TIMELINE_WEEKS.length+1), style:'--g:'+color},[label+(count!=null? '  ·  '+count+' activit'+(count===1?'y':'ies') : '')])]);
          const actRow = (label, cellColor, extraClass) => {
            const tr = h('tr',{class:extraClass||''},[h('td',{class:'wk-first'},[label.text])]);
            TIMELINE_WEEKS.forEach((w,i)=>{ const c = cellColor(i); const td = h('td',{class:'wk-cell'+(i%4===0?' wk-mstart':'')}); if(c){ const f = h('span',{class:'wk-fill', style:'background:'+c}); hover(f, `<b>${label.text}</b><br>${label.who} · ${w.month} ${w.week}`); td.appendChild(f); } tr.appendChild(td); });
            return tr;
          };
          if(cb.checked && typeof ENTITY_TIMELINE!=='undefined'){
            table.appendChild(groupRow('Entity Timeline (MC)', '#888888'));
            ENTITY_TIMELINE.items.forEach(it=> table.appendChild(actRow({text:it.label, who:'Entity · '+it.group}, i=> it.cells[i]||null, 'pv-entity-row')));
          }
          fnRows.forEach(r=>{
            if(!r.acts.length) return;
            table.appendChild(groupRow(r.fn.label, '#ff2d2d', r.acts.length));
            r.acts.forEach(a=> table.appendChild(actRow({text:a.label, who:r.fn.label}, i=> a.weeks.includes(i) ? 'linear-gradient(180deg,#ff5a52,#d12128)' : null)));
          });
          scroller.appendChild(table); ganttHost.appendChild(scroller);
        }
        cb.addEventListener('change', drawGantt); drawGantt();
        tCards.push(card({title:'LC Timeline — the whole EB', badge: totalActs+' activities', wide:true,
          takeaway: `Busiest week: ${TIMELINE_WEEKS[pk].month} ${TIMELINE_WEEKS[pk].week} (${perWeek[pk]} activities running).` + (empty.length? ` Not planned yet: ${empty.join(', ')}.` : ' Every function has planned its timeline.'),
          kpis: toggle, chart: ganttHost,
          table:{head:['Function','Activity','Weeks'], rows: fnRows.flatMap(r=> r.acts.map(a=>[r.fn.label, a.label, a.weeks.slice().sort((x,y)=>x-y).map(i=>TIMELINE_WEEKS[i].label).join(', ')]))}}));
        tCards.push(card({title:'Weekly load', badge:'activities running per week', wide:true,
          takeaway:'How many activities are running at the same time each week — watch the peaks against national moments.',
          chart: stackedCols([{name:'Activities running',color:C.a,values:perWeek}], {cols:TIMELINE_WEEKS.map(w=>w.label), wide:true, labelEvery:4, colLabel:(m)=>m.slice(0,3), tipLabel:(m,i)=>TIMELINE_WEEKS[i].month+' '+TIMELINE_WEEKS[i].week, label:'Activities running per week'}),
          table:{head:['Function','Activities','Weeks covered'], rows:fnRows.map(r=>[r.fn.label, r.acts.length, new Set(r.acts.flatMap(a=>a.weeks)).size])}}));
      }
      root.appendChild(grid(tCards));
    }

    panel.appendChild(root);
  }


  /* ---------------- per-LC summary numbers (for the MC overview) ---------------- */
  function lcSummary(D, storage){
    const ex = PRODUCTS.map(p=>{ const d=D(p.id), f=d.funnel||{}; const am=months12(f.approvals), rm=months12(f.realised);
      return {label:p.label, fam:p.fam, apd:sum(am)||num(d.goalApd), rea:sum(rm)||num(d.goalRea), am, rm,
        stages:['applicants','accepted','approvals','realised','finished','complete'].map(k=>sum(months12(f[k])))}; });
    const mkt = D('goal_mkt'), suN = mkt.suByNature||{};
    const su = sum(['gv','gta','gte','noPref'].flatMap(k=>months12(suN[k]))) || sum(months12((mkt.funnel||{}).su));
    const fin = D('goal_finance');
    const rev = sum(months12((fin.revenue||{}).total)), dm = sum(months12((fin.dmCosts||{}).total).map(v=>v+num(fin.fixedDM)));
    const roles = (typeof ROLES!=='undefined') ? ROLES.map(r=>r.label) : [];
    const hr = D('lc_structure').hr; const team = sum(roles.map(l=>{ const r=rowOf(hr,l)||{}; return num(r.teamLeader)+num(r.manager)+num(r.teamMember); }));
    const members = num(D('lc_overview').members);
    const seats = (typeof LCVP_ROLES!=='undefined'?LCVP_ROLES:[]).map(r=>'strategy_'+r.id).concat(['mogx_synergy']);
    let focuses=0, tactics=0, dated=0, seatsWith=0;
    seats.forEach(id=>{ const fp = Array.isArray(D(id).focusPlan)?D(id).focusPlan:[]; const f=fp.filter(x=>x&&x.name).length; if(f && id!=='mogx_synergy') seatsWith++; focuses+=f;
      fp.forEach(x=>(x.kpis||[]).forEach(k=>(k.tactics||[]).forEach(t=>{ if(t&&t.text){ tactics++; if(t.ddl) dated++; } }))); });
    const battleCats = ['Membership','Exchange','F&L','Ecosystem','Data'];
    const battles = storage('lc_battles').filter(id=>id.includes('__scores__')).map(id=>D(id)).filter(d=>d.scores);
    const bScores = battleCats.map(c=> battles.map(d=>{ const r=rowOf(d.scores,c); return r && r.score!=null && r.score!=='' ? Number(r.score) : NaN; }).filter(v=>!isNaN(v)));
    const ops = storage('operations_focus').map(id=>D(id)).filter(d=>d.scores);
    return {ex, apd:sum(ex.map(p=>p.apd)), rea:sum(ex.map(p=>p.rea)), su, rev, dm, team, members, focuses, tactics, dated, seatsWith, seatsTotal:seats.length-1, bScores, battleCats, ops};
  }

  function renderNational(host, ctx){
    // ctx: {lcs, sectionsFor(lc) -> sections[], moduleStorageIds, moduleById, onPick(lc), bhag}
    const storage = id => ctx.moduleStorageIds(ctx.moduleById(id));
    const rows = ctx.lcs.map(lc=>{ const secs = ctx.sectionsFor(lc); const D = id=>{ const x=secs.find(z=>z.module===id); return (x&&x.data)||{}; }; return Object.assign({lc}, lcSummary(D, storage)); });
    const root = h('div',{class:'pv-root'});
    const totApd = sum(rows.map(r=>r.apd)), totRea = sum(rows.map(r=>r.rea));
    root.appendChild(h('div',{class:'pv-intro'},[h('h2',{class:'pv-h2'},['National plan analytics']), h('p',{},['What every LC has planned, side by side. Pick an LC in the dropdown above to see its full dashboard.'])]));
    const head = [{v:fmt(sum(rows.map(r=>r.su))), l:'Sign-ups planned'},{v:pct(totRea,totApd), l:'National APD→REA'},{v:fmt(sum(rows.map(r=>r.tactics))), l:'Tactics written'},{v:rows.filter(r=>r.apd||r.su||r.rev||r.focuses).length+' / '+rows.length, l:'LCs with numbers in'}];
    root.appendChild(kpis(head));

    const pick = lc => ctx.onPick && ctx.onPick(lc);
    const anyEx = totApd || totRea;
    root.appendChild(section('🌍 Exchange', 'Goals per LC, product mix and the national rhythm'));
    const ec = [];
    if(!anyEx) ec.push(card({title:'Exchange goals by LC', wide:true, empty:'No LC has set exchange goals yet. They appear here as soon as LCVPs fill their Numerical Goal Setting pages.'}));
    else {
      const sorted = rows.slice().sort((a,b)=>b.apd-a.apd);
      const share = sorted[0].apd/totApd;
      ec.push(card({title:'APD & REA goals by LC', badge: fmt(totApd)+' APD · '+fmt(totRea)+' REA',
        takeaway:`${sorted[0].lc} plans the most (${fmt(sorted[0].apd)} APD, ${(share*100).toFixed(0)}% of the national total).` + (ctx.bhag ? ` Together the LCs cover ${pct(totApd, ctx.bhag)} of the ${fmt(ctx.bhag)} BHAG.` : ''),
        legend: legend([{name:'#APD goal',color:C.a},{name:'#REA goal',color:C.b}]),
        chart: hBars(sorted.map(r=>r.lc), [{name:'#APD goal',color:C.a,values:sorted.map(r=>r.apd)},{name:'#REA goal',color:C.b,values:sorted.map(r=>r.rea)}], {left:96,label:'APD and REA goals by LC'}),
        table:{head:['LC','#APD','#REA','APD→REA'], rows:sorted.map(r=>[r.lc,r.apd,r.rea,pct(r.rea,r.apd)])}}));
      const prodTot = PRODUCTS.map((p,i)=>({label:p.label, fam:p.fam, v:sum(rows.map(r=>r.ex[i].apd))}));
      const topP = prodTot.slice().sort((a,b)=>b.v-a.v)[0];
      ec.push(card({title:'National product mix', badge:'APD by product',
        takeaway:`${topP.label} is the biggest product nationally (${pct(topP.v,totApd)} of planned APD).`,
        legend: legend([{name:'GV',color:C.gv},{name:'GTa',color:C.gta},{name:'GTe',color:C.gte}]),
        chart: hBars(prodTot.map(p=>p.label), [{name:'#APD goal',colors:prodTot.map(p=>C[p.fam]),values:prodTot.map(p=>p.v)}], {label:'APD goal by product, national'}),
        table:{head:['Product','#APD'], rows:prodTot.map(p=>[p.label,p.v])}}));
      ec.push(card({title:'APD goals — LC × product', wide:true, takeaway:'Each cell is an LC\u2019s APD goal for one product. Empty cells = nothing planned there yet.',
        chart: heatmap(rows.map(r=>({label:r.lc, values:r.ex.map(p=>p.apd)})), {cols:PRODUCTS.map(p=>p.label), wide:true, left:100, allLabels:true, unit:'APD', label:'APD goal by LC and product'}),
        table:{head:['LC'].concat(PRODUCTS.map(p=>p.label)), rows:rows.map(r=>[r.lc].concat(r.ex.map(p=>p.apd)))}}));
      const am = MONTHS.map((_,i)=> sum(rows.flatMap(r=>r.ex.map(p=>p.am[i])))), rm = MONTHS.map((_,i)=> sum(rows.flatMap(r=>r.ex.map(p=>p.rm[i]))));
      if(sum(am)+sum(rm)){ const pk = am.indexOf(Math.max(...am));
        ec.push(card({title:'National monthly rhythm', badge:'all LCs',
          takeaway:`Nationally, ${MONTHS[pk]} is the peak approvals month (${fmt(am[pk])} APD).`,
          legend: legend([{name:'APD',color:C.a},{name:'REA',color:C.b}]),
          chart: lineChart([{name:'APD',color:C.a,values:am},{name:'REA',color:C.b,values:rm}],{label:'National monthly APD and REA'}),
          table:{head:['Month','APD','REA'], rows:MONTHS.map((m,i)=>[m,am[i],rm[i]])}})); }
      const st = ['Applicants','Accepted','Approvals','Realised','Finished','Complete'];
      const stv = st.map((_,i)=> sum(rows.flatMap(r=>r.ex.map(p=>p.stages[i]))));
      if(sum(stv)) ec.push(card({title:'National exchange funnel', badge:'all LCs, all products',
        chart: funnel(st.map((l,i)=>({label:l,v:stv[i]})),{label:'National exchange funnel'}),
        table:{head:['Stage','Total'], rows:st.map((l,i)=>[l,stv[i]])}}));
    }
    root.appendChild(grid(ec));

    root.appendChild(section('📣 Marketing, finance & people', 'Sign-ups, money and team size per LC'));
    const oc = [];
    const bySu = rows.filter(r=>r.su).sort((a,b)=>b.su-a.su);
    if(bySu.length) oc.push(card({title:'Sign-ups planned by LC', badge: fmt(sum(bySu.map(r=>r.su)))+' SUs',
      takeaway:`${bySu[0].lc} plans the most sign-ups (${fmt(bySu[0].su)}).`+(rows.length-bySu.length? ` ${rows.length-bySu.length} LC(s) have no SU plan yet.`:''),
      chart: hBars(bySu.map(r=>r.lc), [{name:'SUs planned',color:C.a,values:bySu.map(r=>r.su)}], {left:96,label:'Sign-ups planned by LC'}),
      table:{head:['LC','SUs planned','APD planned','SU→APD'], rows:bySu.map(r=>[r.lc,r.su,r.apd,pct(r.apd,r.su)])}}));
    const byRev = rows.filter(r=>r.rev||r.dm).sort((a,b)=>b.rev-a.rev);
    if(byRev.length) oc.push(card({title:'Revenue vs DM cost by LC', badge:'net '+fmt(sum(byRev.map(r=>r.rev-r.dm))),
      takeaway: (byRev.filter(r=>r.dm>r.rev).length ? `Planning a loss: ${byRev.filter(r=>r.dm>r.rev).map(r=>r.lc).join(', ')}.` : 'Every LC with a finance plan expects revenue above DM cost.'),
      legend: legend([{name:'Revenue',color:C.b},{name:'DM cost',color:C.a}]),
      chart: hBars(byRev.map(r=>r.lc), [{name:'Revenue',color:C.b,values:byRev.map(r=>r.rev)},{name:'DM cost',color:C.a,values:byRev.map(r=>r.dm)}], {left:96,label:'Revenue and DM cost by LC'}),
      table:{head:['LC','Revenue','DM cost','Net'], rows:byRev.map(r=>[r.lc,r.rev,r.dm,r.rev-r.dm])}}));
    const byPpl = rows.filter(r=>r.members||r.team).sort((a,b)=>(b.members||b.team)-(a.members||a.team));
    if(byPpl.length) oc.push(card({title:'Members goal vs team structure', badge: fmt(sum(byPpl.map(r=>r.members)))+' members goal',
      takeaway:'Members goal (LC Overview) next to the people placed in the HR distribution.',
      legend: legend([{name:'Members goal',color:C.a},{name:'Placed in HR structure',color:C.b}]),
      chart: hBars(byPpl.map(r=>r.lc), [{name:'Members goal',color:C.a,values:byPpl.map(r=>r.members)},{name:'Placed in HR structure',color:C.b,values:byPpl.map(r=>r.team)}], {left:96,label:'Members goal and team structure by LC'}),
      table:{head:['LC','Members goal','In HR structure'], rows:byPpl.map(r=>[r.lc,r.members,r.team])}}));
    if(!oc.length) oc.push(card({title:'Marketing, finance & people', wide:true, empty:'No LC has filled MKT, finance or people numbers yet.'}));
    root.appendChild(grid(oc));

    root.appendChild(section('🧭 Direction & strategy', 'National battles, product priorities and strategy depth'));
    const dc = [];
    const cats = rows[0] ? rows[0].battleCats : [];
    const natB = cats.map((c,i)=>{ const all = rows.flatMap(r=>r.bScores[i]); return {c, a:avg(all), n:all.length}; }).filter(z=>z.n).sort((a,b)=>b.a-a.a);
    if(natB.length) dc.push(card({title:'National battles', badge: natB[0].n+' EB votes',
      takeaway:`Across all LCs, the biggest battle is ${natB[0].c} (${natB[0].a.toFixed(1)}/5).`,
      chart: hBars(natB.map(z=>z.c), [{name:'Average score',colors:natB.map(z=> z.a>=3.5?C.ord[2]: z.a>=2?C.ord[1]:C.ord[0]),values:natB.map(z=>Math.round(z.a*10)/10)}], {max:5,unit:'/5',label:'National average battle score'}),
      table:{head:['Category','Average','Votes'], rows:natB.map(z=>[z.c,z.a.toFixed(2),z.n])}}));
    const allOps = rows.flatMap(r=>r.ops);
    const opsPts = ['oGV','oGTa','oGTe','iGV','iGTa','iGTe'].map(p=>{ const imp=[], eff=[];
      allOps.forEach(d=>{ const r=rowOf(d.scores,p); if(!r) return; const v=k=>(r[k]===''||r[k]==null)?NaN:Number(r[k]);
        const i=avg([v('profit'),v('marketReach'),v('marketShare'),v('lifecycle')]), e=avg([v('capacity'),v('risk')]); if(!isNaN(i)) imp.push(i); if(!isNaN(e)) eff.push(e); });
      return {product:p, fam:p.slice(1).toLowerCase(), impact:avg(imp), effort:avg(eff), n:Math.min(imp.length,eff.length)}; });
    if(opsPts.some(p=>p.n)){ const rk = opsPts.filter(p=>p.n).sort((a,b)=>(b.impact-b.effort)-(a.impact-a.effort));
      dc.push(card({title:'National product priorities', badge: allOps.length+' EB answers',
        takeaway:`Across all EBs, ${rk[0].product} is seen as the best bet; ${rk[rk.length-1].product} the lowest priority.`,
        legend: legend([{name:'GV',color:C.gv},{name:'GTa',color:C.gta},{name:'GTe',color:C.gte}]),
        chart: priorityMap(opsPts), table:{head:['Product','Impact','Effort','Answers'], rows:rk.map(p=>[p.product,p.impact.toFixed(2),p.effort.toFixed(2),p.n])}})); }
    const bySt = rows.filter(r=>r.tactics||r.focuses).sort((a,b)=>b.tactics-a.tactics);
    if(bySt.length){ const none = rows.filter(r=>!r.focuses).map(r=>r.lc);
      dc.push(card({title:'Strategy depth by LC', badge: fmt(sum(rows.map(r=>r.tactics)))+' tactics',
        takeaway: (none.length? `No strategy written yet: ${none.join(', ')}.` : 'Every LC has started its strategies.'),
        legend: legend([{name:'Tactics written',color:C.a},{name:'With a deadline',color:C.b}]),
        chart: hBars(bySt.map(r=>r.lc), [{name:'Tactics written',color:C.a,values:bySt.map(r=>r.tactics)},{name:'With a deadline',color:C.b,values:bySt.map(r=>r.dated)}], {left:96,label:'Tactics per LC'}),
        table:{head:['LC','Seats with a strategy','Focuses','Tactics','With deadline'], rows:rows.map(r=>[r.lc, r.seatsWith+' / '+r.seatsTotal, r.focuses, r.tactics, r.dated])}})); }
    if(!dc.length) dc.push(card({title:'Direction & strategy', wide:true, empty:'No LC has filled Day 1 scores or strategies yet.'}));
    root.appendChild(grid(dc));

    host.appendChild(root);
  }

  window.PlanViz = { render, renderNational };
})();
