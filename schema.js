/* LC Semester Planning — module schema.
 * This file is pure data: it describes every planning section, who owns it,
 * and what fields it holds. app.js reads this to render forms, nothing here
 * talks to the network. Field types implemented by app.js:
 *   text, textarea, number, select, list, table, funnel, timeline, scores
 */

const ROLES = [
  {id:'lcp',    label:'LCP'},
  {id:'ogv',    label:'LCVP oGV'},
  {id:'ogta',   label:'LCVP oGTa'},
  {id:'ogte',   label:'LCVP oGTe'},
  {id:'icx',    label:'LCVP iCX'},
  {id:'mkt',    label:'LCVP MKT'},
  {id:'fl',     label:'LCVP F&L'},
  {id:'bdewa',  label:'LCVP BD&EwA'},
  {id:'tmim',   label:'LCVP TM&IM'},
];
const LCVP_ROLES = ROLES.filter(r=>r.id!=='lcp'); // the 8 seats that get a Strategy + JD page
const ROLE_LABEL = Object.fromEntries(ROLES.map(r=>[r.id,r.label]));

const MONTHS_12 = ['Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec','Jan'];

// Week calendar shared by the Entity Timeline and the LC Timeline (Dec W1 … Jun W4).
const TIMELINE_MONTHS = ['December','January','February','March','April','May','June'];
const TIMELINE_WEEKS = TIMELINE_MONTHS.flatMap(m=>['W1','W2','W3','W4'].map(w=>({month:m, week:w, label:m.slice(0,3)+' '+w})));
// One LC Timeline part per function; owner = who can edit it ('ogt' = oGTa or oGTe seat).
const TIMELINE_FUNCTIONS = [
  {id:'lc',    label:'LC-wide (LCP)',  owner:'lcp',   hint:'LC-wide moments: conferences, EB spaces, recruitment, key deadlines'},
  {id:'ogv',   label:'oGV',            owner:'ogv',   hint:'oGV activities across the term'},
  {id:'ogt',   label:'oGT',            owner:'ogt',   hint:'oGTa / oGTe activities across the term'},
  {id:'icx',   label:'iCX',            owner:'icx',   hint:'iGV / iGTa / iGTe activities across the term'},
  {id:'mkt',   label:'MKT',            owner:'mkt',   hint:'Campaigns, events and attraction pushes'},
  {id:'tm',    label:'TM&IM',          owner:'tmim',  hint:'Membership touchpoints, education, recruitment rounds'},
  {id:'fl',    label:'F&L',            owner:'fl',    hint:'Finance & legal deadlines and checkpoints'},
  {id:'bdewa', label:'BD&EwA',         owner:'bdewa', hint:'Partner pipeline moments and EwA events'},
];

const EXCHANGE_FUNNEL = [
  {key:'applicants', label:'Applicants'},
  {key:'accepted',    label:'Accepted'},
  {key:'approvals',   label:'Approvals (APD)'},
  {key:'realised',    label:'Realised (REA)'},
  {key:'finished',    label:'Finished'},
  {key:'complete',    label:'Complete'},
];
const FOCUS_PROJECTS_TABLE = {key:'focusProjects', label:'Focus project planning', type:'table', addLabel:'Add project',
  columns:[
    {key:'project', label:'Project', type:'text'},
    {key:'sdg', label:'SDG target', type:'text'},
    {key:'apd', label:'#APD', type:'number'},
  ]};
const FOCUS_IR_TABLE = {key:'focusIR', label:'Focus IR / partner planning', type:'table', addLabel:'Add entity',
  columns:[
    {key:'country', label:'Country', type:'text'},
    {key:'lc', label:'Partner LC', type:'text'},
    {key:'approvals', label:'Approvals', type:'number'},
    {key:'realised', label:'Realised', type:'number'},
    {key:'status', label:'Current IR partner?', type:'select', options:['Yes','No']},
    {key:'nextStep', label:'Next step', type:'select', options:['understand','invest','grow','upscale']},
  ]};

function exchangeGoalModule(id, label, role){
  return {id, label, owner:role, group:'goals',
    fields:[
      {key:'goalApd', label:'Term goal — #APD', type:'number'},
      {key:'goalRea', label:'Term goal — #REA', type:'number'},
      {key:'prevTermRea', label:'Expected #realisation carried from last term', type:'number'},
      {key:'funnel', label:'Monthly funnel plan', type:'funnel', months:MONTHS_12, stages:EXCHANGE_FUNNEL},
      FOCUS_PROJECTS_TABLE, FOCUS_IR_TABLE,
    ]};
}

const MODULES = [
  // ---------------- General Context ----------------
  {id:'eb_identity', label:'EB Identity & LC Vision', emoji:'📃', group:'context', owner:'lcp',
    fields:[
      {key:'ebName', label:'EB name', type:'text'},
      {key:'ebVision', label:'EB vision (the why)', type:'textarea'},
      {key:'teamStand', label:'Team stand', type:'text'},
      {key:'lcVision', label:'LC vision (the why)', type:'textarea'},
      {key:'pillars', label:'Pillars — how & what', type:'table', addLabel:'Add pillar',
        columns:[{key:'name',label:'Pillar',type:'text'},{key:'how',label:'How (implementation)',type:'textarea'},{key:'what',label:'What (specific actions)',type:'textarea'}]},
      {key:'values', label:'Team values', type:'table', addLabel:'Add value',
        columns:[{key:'name',label:'Value',type:'text'},{key:'definition',label:'Definition',type:'text'}]},
      {key:'behaviours', label:'Team behaviours', type:'table', addLabel:'Add behaviour',
        columns:[{key:'name',label:'Behaviour',type:'text'},{key:'description',label:'Description',type:'text'}]},
      {key:'rules', label:'Team rules', type:'list', addLabel:'Add rule'},
      {key:'channels', label:'Communication channels', type:'table', addLabel:'Add channel',
        columns:[{key:'channel',label:'Channel',type:'text'},{key:'use',label:'Used for',type:'text'}]},
      {key:'contribution', label:'Specific contribution per key area, per pillar', type:'table', fixedRows:ROLES.map(r=>r.label), rowKey:'role', addLabel:null,
        columns:[{key:'role',label:'Key area',type:'fixed'},{key:'pillar1',label:'Pillar 1',type:'text'},{key:'pillar2',label:'Pillar 2',type:'text'},{key:'pillar3',label:'Pillar 3',type:'text'}]},
    ]},

  {id:'lc_battles', label:'LC Battles', emoji:'⚔️', group:'context', owner:'lcp', parts:[
    {id:'context', label:'Battle descriptions', owner:'lcp', fields:[
      {key:'categories', label:'Main battles per category', type:'table', addLabel:null,
        fixedRows:['Membership','Exchange','F&L','Ecosystem','Data'], rowKey:'category',
        columns:[{key:'category',label:'Category',type:'fixed'},{key:'description',label:'Main battles description',type:'textarea'}]},
    ]},
    {id:'scores', label:'Scores (every EB member, 0–5)', instancing:'perRole', roles:ROLES, fields:[
      {key:'scores', label:'Score each category 0 (no battle) – 5 (major battle)', type:'table', addLabel:null,
        fixedRows:['Membership','Exchange','F&L','Ecosystem','Data'], rowKey:'category',
        columns:[{key:'category',label:'Category',type:'fixed'},{key:'score',label:'Score',type:'number',min:0,max:5,step:0.5}]},
    ]},
  ]},

  {id:'our_success', label:'Our Success (as LCVPEB)', emoji:'🚀', group:'context', instancing:'perRole', roles:ROLES, fields:[
    {key:'contributions', label:'My main contribution to the LC success', type:'list', addLabel:'Add a contribution'},
    {key:'threeWords', label:'What I want my EB to be, in 3 words', type:'list', max:3, addLabel:'Add a word'},
    {key:'aspiration', label:'Where I want my LC to go, in one short sentence', type:'text'},
  ]},

  {id:'lc_dream_state', label:'LC Dream State', emoji:'✨', group:'context', owner:'lcp', fields:[
    {key:'metrics', label:'Dream numbers for the term', type:'table', addLabel:null, rowKey:'metric',
      fixedRows:['#Members','#ELD APD','#Events & Projects','#Approved (membership experience)','#ELD REA','#Revenues','#Advanced (membership experience)','#ELD Completed','#Partners'],
      columns:[{key:'metric',label:'Metric',type:'fixed'},{key:'value',label:'Goal',type:'text'}]},
    {key:'capacityStatement', label:'Capacity statement — by the end of the term, our members will…', type:'textarea'},
    {key:'impactStatement', label:'Impact statement — by the end of the term, our impact will…', type:'textarea'},
    {key:'brandStatement', label:'Brand statement — by the end of the term, our brand will…', type:'textarea'},
    {key:'cultureStatement', label:'Culture statement — by the end of the term, our LC will…', type:'textarea'},
    {key:'cultureName', label:'LC culture strategy name', type:'text'},
    {key:'cultureDescription', label:'LC culture strategy description', type:'textarea'},
    {key:'tactics', label:'Tactics / activities', type:'table', addLabel:'Add tactic',
      columns:[{key:'tactic',label:'Tactic / activity',type:'text'},{key:'pic',label:'Person in charge',type:'text'},{key:'ddl',label:'Deadline',type:'text'},{key:'kpi',label:'KPI',type:'text'}]},
  ]},

  {id:'operations_focus', label:'Operations Focus', emoji:'🏹', group:'context', instancing:'perRole', roles:ROLES, intro:'Score each exchange product from 0 (low) to 5 (high) on each criterion, from your own perspective. Impact = average of Profit/Market Reach/Market Share/Product Life Cycle. Effort = average of Capacity/Risk. The dashboard combines every EB member\'s view into one priority map.', fields:[
    {key:'scores', label:'Impact & effort scores', type:'table', addLabel:null, rowKey:'product',
      fixedRows:['oGTa','iGTa','oGTe','iGTe','oGV','iGV'],
      columns:[
        {key:'product',label:'Product',type:'fixed'},
        {key:'profit',label:'Profit',type:'number',min:0,max:5},
        {key:'marketReach',label:'Market reach',type:'number',min:0,max:5},
        {key:'marketShare',label:'Market share',type:'number',min:0,max:5},
        {key:'lifecycle',label:'Product life cycle',type:'number',min:0,max:5},
        {key:'capacity',label:'Capacity (effort)',type:'number',min:0,max:5},
        {key:'risk',label:'Risk (effort)',type:'number',min:0,max:5},
      ]},
  ]},

  // ---------------- Individual Goal Setting ----------------
  exchangeGoalModule('goal_ogv','oGV Numerical Goal Setting','ogv'),
  exchangeGoalModule('goal_ogta','oGTa Numerical Goal Setting','ogta'),
  exchangeGoalModule('goal_ogte','oGTe Numerical Goal Setting','ogte'),
  exchangeGoalModule('goal_igv','iGV Numerical Goal Setting','icx'),
  exchangeGoalModule('goal_igta','iGTa Numerical Goal Setting','icx'),
  exchangeGoalModule('goal_igte','iGTe Numerical Goal Setting','icx'),

  {id:'goal_mkt', label:'MKT Numerical Goal Setting', emoji:'🎯', group:'goals', owner:'mkt', fields:[
    {key:'suByNature', label:'SU (sign-up) planning by nature', type:'funnel', months:MONTHS_12,
      stages:[{key:'gv',label:'GV'},{key:'gta',label:'GTa'},{key:'gte',label:'GTe'},{key:'noPref',label:'Without preference'}]},
    {key:'funnel', label:'MKT funnel planning (SU → APD)', type:'funnel', months:MONTHS_12,
      stages:[{key:'su',label:'SU'},{key:'applicants',label:'Applicants'},{key:'accepted',label:'Accepted'},{key:'approvals',label:'Approvals'}]},
    {key:'channels', label:'Referral / channel mix', type:'table', addLabel:'Add channel', rowKey:'channel',
      fixedRows:['Infostand/Infobooth','Class shout','Instagram','Facebook','LinkedIn','Mass mail','Event','Word of mouth / organic','Others'],
      columns:[{key:'channel',label:'Channel',type:'fixed'},{key:'contribution',label:'% contribution',type:'number'}]},
    {key:'sources', label:'SU by university / source', type:'table', addLabel:'Add source',
      columns:[{key:'source',label:'University / source',type:'text'},{key:'su',label:'SU goal (total)',type:'number'}]},
  ]},

  {id:'campaigns', label:'Campaigns Planning', emoji:'📣', group:'goals', owner:'mkt', fields:[
    {key:'overallSU', label:'Overall SU targeted from campaigns', type:'number'},
    {key:'campaigns', label:'Campaigns', type:'table', addLabel:'Add campaign',
      columns:[
        {key:'name',label:'Attraction name',type:'text'},
        {key:'audience',label:'Target audience',type:'text'},
        {key:'objective',label:'Objective',type:'text'},
        {key:'contentType',label:'Content type',type:'text'},
        {key:'target',label:'Target product(s)',type:'text'},
        {key:'channel',label:'Channel',type:'text'},
        {key:'goalSU',label:'Goal #SU',type:'number'},
        {key:'description',label:'Description',type:'textarea'},
        {key:'start',label:'Start date',type:'text'},
        {key:'end',label:'End date',type:'text'},
      ]},
  ]},

  {id:'goal_finance', label:'Finance | Goal Setting', emoji:'🎯', group:'goals', owner:'fl', fields:[
    {key:'products', label:'Product lines', type:'table', addLabel:'Add product',
      columns:[{key:'product',label:'Product',type:'text'},{key:'unitPrice',label:'Unit price',type:'number'},{key:'unitDM',label:'Unit DM cost',type:'number'},{key:'goalApd',label:'Goal #APD/REA',type:'number'}]},
    {key:'revenue', label:'Revenue by month', type:'funnel', months:MONTHS_12, stages:[{key:'total',label:'Total $ revenue'}]},
    {key:'dmCosts', label:'Direct marketing cost by month', type:'funnel', months:MONTHS_12, stages:[{key:'total',label:'Total $ DM cost'}]},
    {key:'fixedDM', label:'Fixed DM cost (per month)', type:'number'},
    {key:'budgetLink', label:'Link to the planning budget draft', type:'text'},
  ]},

  {id:'goal_bd', label:'BD | Goal Setting', emoji:'🎯', group:'goals', owner:'bdewa', fields:[
    {key:'goals', label:'Term goals', type:'table', addLabel:null, rowKey:'metric',
      fixedRows:['$Revenue received','#Contracts signed','#Partners','#Events','NPS (partners)'],
      columns:[{key:'metric',label:'Metric',type:'fixed'},{key:'value',label:'Goal',type:'text'}]},
    {key:'salesFunnel', label:'Contract-signed funnel', type:'funnel', months:MONTHS_12,
      stages:[{key:'suspect',label:'Suspect'},{key:'firstContact',label:'First contact'},{key:'lead',label:'Lead'},{key:'proposal',label:'Proposal sent'},{key:'signed',label:'Contract signed'}]},
    {key:'portfolio', label:'Portfolio & revenue sources', type:'table', addLabel:'Add component',
      columns:[{key:'component',label:'Portfolio component',type:'text'},{key:'description',label:'Description & value proposition',type:'textarea'},{key:'estSponsors',label:'Est. revenue — sponsors',type:'number'},{key:'estPartners',label:'Est. revenue — partners',type:'number'}]},
    {key:'partners', label:'Partner experience', type:'table', addLabel:'Add partner metric',
      columns:[{key:'item',label:'Value delivery',type:'text'},{key:'plannedNPS',label:'Planned NPS',type:'number'}]},
  ]},

  {id:'goal_ewa', label:'EwA | Goal Setting', emoji:'🎯', group:'goals', owner:'bdewa', fields:[
    {key:'events', label:'Events for the term', type:'table', addLabel:'Add event',
      columns:[
        {key:'name',label:'EwA initiative',type:'text'},
        {key:'budget',label:'Budget',type:'number'},
        {key:'contracts',label:'Contracts signed',type:'number'},
        {key:'participants',label:'#Participants engaged',type:'number'},
        {key:'eldApplicants',label:'#ELD applicants',type:'number'},
        {key:'eldApproved',label:'#ELD approved',type:'number'},
        {key:'nps',label:'NPS participants',type:'number'},
      ]},
    {key:'potential', label:'Potential partners & revenue to engage', type:'table', addLabel:'Add line',
      columns:[{key:'item',label:'Opportunity',type:'text'},{key:'partners',label:'Potential partners',type:'number'},{key:'revenue',label:'Potential revenue',type:'number'}]},
  ]},

  {id:'lc_structure', label:'LC Structure — HR Distribution', emoji:'🏠', group:'goals', owner:'tmim', fields:[
    {key:'hr', label:'HR distribution by department', type:'table', addLabel:null, rowKey:'department',
      fixedRows:ROLES.map(r=>r.label),
      columns:[
        {key:'department',label:'Department',type:'fixed'},
        {key:'teamLeader',label:'Team leader (long-term MX)',type:'number'},
        {key:'manager',label:'Manager (mid-term MX)',type:'number'},
        {key:'teamMember',label:'Team member (short-term MX)',type:'number'},
        {key:'goalApd',label:'Dept. TOTAL #APD goal',type:'number'},
      ]},
    {key:'deptTracking', label:'Monthly contribution to department goals', type:'table', addLabel:'Add month',
      columns:[{key:'department',label:'Department',type:'text'},{key:'month',label:'Month',type:'select',options:MONTHS_12},{key:'goal',label:'Goal',type:'number'},{key:'tms',label:'#TMs',type:'number'},{key:'achieved',label:'#Achieved',type:'number'}]},
  ]},

  {id:'experiences_mapping', label:'Experiences Mapping', emoji:'🚶', group:'goals', owner:'tmim', fields:[
    {key:'funnel', label:'Membership experience funnel (plan)', type:'funnel', months:MONTHS_12,
      stages:[{key:'sus',label:'SUs'},{key:'applicants',label:'Applicants'},{key:'accepted',label:'Accepted'},{key:'approvals',label:'Approvals'},{key:'realised',label:'Realised'},{key:'finished',label:'Finished'},{key:'complete',label:'Complete'},{key:'advanced',label:'Advanced'},{key:'alumni',label:'Alumni'}]},
  ]},

  {id:'experiences_timeline', label:'Experiences Timeline', emoji:'🕰️', group:'goals', owner:'tmim', fields:[
    {key:'timeline', label:'Membership touchpoints across the term', type:'timeline', months:MONTHS_12, addLabel:'Add touchpoint'},
  ]},

  {id:'education_capacity', label:'Education and Capacity Tool', emoji:'📖', group:'goals', owner:'tmim', optional:true, fields:[
    {key:'sessions', label:'Education sessions / capacity building', type:'table', addLabel:'Add session',
      columns:[{key:'name',label:'Session / training',type:'text'},{key:'audience',label:'Audience',type:'text'},{key:'month',label:'Month',type:'select',options:MONTHS_12},{key:'pic',label:'Person in charge',type:'text'},{key:'kpi',label:'KPI',type:'text'}]},
  ]},

  {id:'lcp_strategies', label:'LCP Strategies', emoji:'🏛️', group:'goals', owner:'lcp', fields:[
    {key:'projects', label:'LCP projects aligned to LC direction', type:'table', addLabel:'Add project',
      columns:[{key:'project',label:'Project',type:'text'},{key:'objective',label:'Objective',type:'text'},{key:'metric',label:'Metric / KPI',type:'text'},{key:'pic',label:'Person in charge',type:'text'},{key:'ddl',label:'Deadline',type:'text'}]},
  ]},

  // ---------------- Communication ----------------
  {id:'routines', label:'Routines Planning', emoji:'🔄', group:'comms', owner:'any', fields:[
    {key:'spaces', label:'Recurring spaces', type:'table', addLabel:'Add space',
      columns:[{key:'space',label:'Space',type:'text'},{key:'frequency',label:'Frequency',type:'select',options:['Weekly','Bi-Weekly','Monthly','Quarterly']},{key:'day',label:'Day',type:'select',options:['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday']},{key:'time',label:'Start time',type:'text'},{key:'notes',label:'Notes',type:'text'}]},
    {key:'conferences', label:'Local conferences', type:'table', addLabel:'Add conference',
      columns:[{key:'name',label:'Local conference',type:'text'},{key:'objective',label:'Overall objective',type:'text'},{key:'start',label:'Start',type:'select',options:MONTHS_12},{key:'end',label:'End',type:'select',options:MONTHS_12}]},
  ]},

  {id:'team_synergies', label:'Team Synergies', emoji:'⚡️', group:'comms', owner:'any', fields:[
    {key:'synergies', label:'Synergy groups', type:'table', addLabel:'Add synergy',
      columns:[{key:'name',label:'Synergy name',type:'text'},{key:'stand',label:'Stand',type:'text'},{key:'frequency',label:'How often?',type:'text'},{key:'objective',label:'Objective',type:'text'},{key:'kpi',label:'KPI',type:'text'},{key:'deadline',label:'By when?',type:'text'}]},
    {key:'meetingLog', label:'Meeting log', type:'table', addLabel:'Add meeting',
      columns:[{key:'synergy',label:'Synergy',type:'text'},{key:'date',label:'Date',type:'text'},{key:'topic',label:'Topic',type:'text'},{key:'notes',label:'Notes',type:'text'}]},
  ]},

  {id:'lc_timeline', label:'LC Timeline', emoji:'📅', group:'comms', owner:'any',
    intro:'Plan your LC\u2019s term week by week, on the same calendar as the Entity Timeline above. Each function fills its own part: add an activity, then click the weeks it runs in (click again to clear).',
    parts: TIMELINE_FUNCTIONS.map(fn=>({id:fn.id, label:fn.label, owner:fn.owner, fields:[
      {key:'plan', label:fn.hint, type:'weekplan', addLabel:'Add activity'},
    ]}))},

  {id:'eb_activities', label:'EB Activities', emoji:'🧩', group:'comms', owner:'any', optional:true, fields:[
    {key:'activities', label:'EB space activities', type:'table', addLabel:'Add activity',
      columns:[{key:'activity',label:'Activity',type:'text'},{key:'objective',label:'Objective',type:'text'},{key:'steps',label:'Steps',type:'textarea'}]},
  ]},

  {id:'lc_overview', label:'LC Overview', emoji:'✨', group:'comms', owner:'any', fields:[
    {key:'vision', label:'Vision for the LC for the next term', type:'text'},
    {key:'members', label:'#Members', type:'number'},
    {key:'promises', label:'Promise to the LC', type:'table', addLabel:null, rowKey:'role', fixedRows:ROLES.map(r=>r.label),
      columns:[{key:'role',label:'Role',type:'fixed'},{key:'promise',label:'Promise',type:'text'}]},
  ]},
];

// ---- JD reference content (user-supplied, verbatim per role) ----
// Shown read-only on each role's JD page. An item is either a plain string
// (one bullet) or {group, items} (a labelled sub-section of bullets).
const JD_REFERENCE = {
  ogv: [
    'IR management and tracking', 'Matching process and tracking', 'CXP management and tracking',
    'Strategic thinking', 'Data analysis and tracking', 'Funnel management', 'Department management',
    'Synergies management', 'Representing', 'Process enhancement and tracking',
  ],
  ogta: [
    'IR management and tracking', 'CXP management and tracking', 'Product management and evaluation',
    'Strategy making and tracking', 'Data analysis', 'SnD aligning and matching', 'Funnel boosting',
    'Department management', 'Synergies making', 'Representing',
  ],
  ogte: [
    'IR management and tracking', 'CXP management and tracking', 'Product management and evaluation',
    'Strategy making and tracking', 'Data analysis', 'SnD aligning and matching', 'Funnel boosting',
    'Department management', 'Synergies making', 'Representing',
  ],
  icx: [
    'Sales process tracking & management', 'Matching process management & tracking', 'CXP management & tracking',
    'IR management', 'Key area process standardization', 'Department management', 'Synergies management',
  ],
  mkt: [
    "Develop strategic marketing plans that align with the LC's overall objectives, focused on awareness and lead generation",
    'Coordinate with the national MC to align local marketing strategies with national campaigns and initiatives',
    "Ensure brand consistency — AIESEC's guidelines applied across all communication and marketing materials",
    'UR management: develop university partnerships to enhance marketing, in synergy with BD',
    'Oversee content strategy — engaging, impactful content (blogs, videos, posts) that supports marketing objectives',
    'Lead the marketing team: manage, mentor and develop middle managers and members',
    'Oversee digital marketing across social, email and content, to maintain the LC\'s online presence',
    'Data analysis: track and analyze marketing KPIs (traffic, leads, engagement) to make data-driven decisions',
    'Event promotion: collaborate with OC teams to market events and maximize turnout',
    'Team development: identify growth opportunities for team members and delegate to empower them',
  ],
  tmim: [
    'Design the local incentive system', 'Track and analyze the membership-experience funnel',
    'Map local experiences and set the timeline', 'Develop strategies to enhance the pipeline across all key areas',
    'Build and attract the local member persona', 'Implement the Talent Management Process and create its outputs',
    'Align the national education cycle to local needs and capacity', 'Evaluate membership capacity and development',
    'Track membership performance and assess productivity',
  ],
  fl: [
    {group:'Planning & analysis', items:['Financial forecasting and budgeting', 'Analyzing financial data', 'Investment-plan preparation']},
    {group:'Budget management', items:['Creating and managing the annual budget', 'Tracking budget execution', 'Adjusting the budget based on financial performance and changes']},
    {group:'Reporting', items:['Preparing monthly, quarterly and annual financial reports to the EB, LC and MC']},
    {group:'Accounting & bookkeeping', items:['Daily transaction record-keeping', 'Tracking opening and closing balances']},
    {group:'Cash flow management', items:['Managing and monitoring cash flow']},
    {group:'Proofs gathering', items:['Weekly proofs and contracts gathering']},
    {group:'Investment management', items:['Evaluating potential investment opportunities', 'Managing investments and tracking ROI']},
    {group:'External stakeholders management', items:['Managing relationships with banks, investors and other institutions']},
    {group:'Auditing', items:['Staying in touch with the accountant and auditor', 'Weekly synergy meeting']},
  ],
  bdewa: [
    {group:'Position summary', items:["Minimize effort and maximize the LC's impact by building strategic partnerships, securing resources, and strengthening relationships with external stakeholders — aligned with the LC's and the entity's vision"]},
    {group:'Strategic planning', items:["Develop and implement the LC's BD&EwA strategy aligned with national and global priorities"]},
  ],
};

// Per-function planning topics for the Day-2 NLC sessions — the lenses each
// seat's 3 Focuses (in the Focus→KPI→Tactics plan below) should be chosen
// from. "oGX" = oGV/oGTa/oGTe collectively, so the three share one list.
// BD&EwA intentionally left out for now (reference content pending).
const TOPIC_FRAMEWORK = {
  ogv:  ['SnD (IR)', 'Goal setting', 'Strategies', 'Department management', 'Operational excellence system'],
  ogta: ['SnD (IR)', 'Goal setting', 'Strategies', 'Department management', 'Operational excellence system'],
  ogte: ['SnD (IR)', 'Goal setting', 'Strategies', 'Department management', 'Operational excellence system'],
  mkt:  ['SnD', 'Market understanding', 'Events management', 'Campaigns mapping', 'Blue Book understanding',
         'Numerical setting and strategies for market penetration and SUs generation'],
  icx:  ['Sales', 'Numericals', 'Strategies', 'CXP', 'IR management', 'Branding'],
  tmim: ['Experience mapping', 'HR system', 'MM management', 'Data-based decisions', 'ICOMM'],
  fl:   ['Financial management', 'Events management', 'Investments', 'Legalities'],
};

// MoGX — the oGX (oGV/oGTa/oGTe) ↔ MKT alignment session. Shared by all four
// seats rather than owned by one; see canEditPart's 'mogx' special case in app.js.
MODULES.push({id:'mogx_synergy', label:'MoGX Synergy — oGX × MKT', emoji:'🔗', group:'strategy', owner:'mogx',
  intro:'Joint session: oGV, oGTa, oGTe and MKT plan together how attraction (MKT) and conversion (oGX) stay aligned this term — shared targets, a shared SU→APD funnel, and a weekly synergy meeting.',
  fields:[
    {key:'cadence', label:'Synergy meeting cadence this term', type:'list', addLabel:'Add a recurring meeting (who, how often)'},
    {key:'sharedCheckpoints', label:'Shared funnel checkpoints to review together (SU → contact → allocation → APD)', type:'list', addLabel:'Add a checkpoint'},
    {key:'focusPlan', label:'Joint focuses → KPIs → Tactics', type:'focusplan', addLabel:'Add joint focus'},
  ]});

// Generate the 10 per-LCVP Strategy and JD pages.
LCVP_ROLES.forEach(role=>{
  MODULES.push({id:'strategy_'+role.id, label:'LCVP '+role.label.replace('LCVP ','')+' | Strategy', emoji:'🧭', group:'strategy', owner:role.id,
    intro:'Scaling-Up style: pick your focuses for the term, name the KPI(s) each one lives or dies by, then set exactly 3 tactics per KPI with a deadline.',
    topicList: TOPIC_FRAMEWORK[role.id], topicTitle:"This term's planning focus areas — choose your 3 Focuses from here",
    fields:[
      {key:'positiveInferences', label:'Main positive inferences (previous strategies)', type:'textarea'},
      {key:'negativeInferences', label:'Main negative inferences (previous strategies)', type:'textarea'},
      {key:'changes', label:'Main changes to make this term', type:'list', addLabel:'Add a change'},
      {key:'focusPlan', label:'Focuses → KPIs → Tactics', type:'focusplan', addLabel:'Add focus'},
  ]});
  MODULES.push({id:'jd_'+role.id, label:'LCVP '+role.label.replace('LCVP ','')+' | JD', emoji:'📝', group:'strategy', owner:role.id,
    refList: JD_REFERENCE[role.id], refTitle:'Job description — what this seat owns',
    fields:[
      {key:'timeline', label:'Individual JD — strategy activities across the term', type:'timeline', months:MONTHS_12, addLabel:'Add activity'},
  ]});
});

// ---- NLC day / pillar mapping ----
// Day 1 (LCP-led): identity, vision, direction, name.
// Day 2 (MCVP/FACI-led, per function pillar): numericals + strategies.
// Day 3: culture, routines, LC timeline.
const DAY1_IDS = new Set(['eb_identity','lc_battles','our_success','lc_dream_state','operations_focus']);
const DAY3_IDS = new Set(['routines','team_synergies','lc_timeline','eb_activities','lc_overview']);
const PILLAR_BY_OWNER = {
  ogv:'oGV', ogta:'oGTa', ogte:'oGTe',
  icx:'iCX',
  mkt:'MKT',
  mogx:'MoGX',
  tmim:'TM',
  fl:'FnL',
  bdewa:'BD&EwA',
  lcp:'LCP',
};
const PILLAR_LABEL = {
  oGV:'oGV — Outgoing GV', oGTa:'oGTa — Outgoing GTa', oGTe:'oGTe — Outgoing GTe',
  iCX:'iCX — Incoming Exchange', MKT:'Marketing', MoGX:'MoGX — oGX × MKT synergy', TM:'Talent Management', FnL:'Finance & Legal',
  'BD&EwA':'Business Development & EwA', LCP:'LCP', General:'General',
};
const PILLAR_ORDER = ['oGV','oGTa','oGTe','MKT','MoGX','TM','FnL','iCX','BD&EwA','LCP','General'];
MODULES.forEach(m=>{
  if(DAY1_IDS.has(m.id)) m.day = 1;
  else if(DAY3_IDS.has(m.id)) m.day = 3;
  else { m.day = 2; m.pillar = PILLAR_BY_OWNER[m.owner] || 'General'; }
});

const GROUPS = [
  {id:'day1', label:'Day 1 — Identity, Vision & Direction', day:1},
  {id:'day2', label:'Day 2 — Numerical Goals & Strategies', day:2},
  {id:'day3', label:'Day 3 — Culture, Routines & Timeline', day:3},
];

function moduleById(id){ return MODULES.find(m=>m.id===id); }

// ---- National Direction 26.27 reference ----
// Shown as read-only context at the top of each Day 2 pillar page, so the
// LCVP sets local numbers/strategies against what the MC has already asked
// of that function this term. Paraphrased from the national-direction deck,
// not reproduced verbatim.
const NATIONAL_DIRECTION = {
  bhag: '1,500 exchanges nationally this term — "One Morocco. One Movement. One Comeback."',
  priorities: [
    'Grow the Movement — stronger recruitment, onboarding and retention, targeting 300 people who can contribute',
    'Build Intentional Journeys — every membership experience designed around learning outcomes, competencies and measurable change',
    'Scale Exchange — every LC run as a focused, productive, connected, data-driven exchange engine',
    'Reposition AIESEC — rebuild visibility and trust with universities, partners, media and communities',
    'Build to Last — financial responsibility, governance, legalities and systems that survive the term',
  ],
  byPillar: {
    oGV: {
      metrics: ['#APDs', '%CR App→Acc', '%Growth in APDs'],
      focus: ['Re-sell the product: tailor the value proposition per product/SDG/LC/EP rather than one pitch for everyone', 'IR building and management; hit the IR goal set for the LC', 'EP management process and tracking'],
    },
    oGTa: {
      metrics: ['#APDs', '%CR App→Acc', '%Growth in APDs'],
      focus: ['Persona and market understanding (SnD)', 'Invest in CV understanding, CV pools and CV enhancement', 'IR building and management', 'EP management process and tracking'],
    },
    oGTe: {
      metrics: ['#APDs', '%CR App→Acc', '%Growth in APDs'],
      focus: ['Persona and market understanding (SnD)', 'Invest in CV understanding, CV pools and CV enhancement', 'IR building and management', 'EP management process and tracking'],
    },
    iCX: {
      metrics: ['#APDs', '%CR App→Acc', '#APP', '#Partners'],
      focus: ['Market research and UR penetration and branding, locally', 'Both quality and quantity of SUs — track and analyse online vs offline SUs', 'IR diversification', 'Opens and partners, with clear expectations set for each partner', 'Matching-process optimisation; iCX synergy, especially for CXP'],
    },
    MKT: {
      metrics: ['#SU', '#UR Partners', '%CR SU→App (per product)'],
      focus: ['Persona understanding and market penetration per product', 'Digital and offline branding across all channels, including physical presence in universities', 'Good market research — UR plus the people responsible at each (BDE, club presidents, etc.)', 'MoGX synergy with oGX: shared targets, weekly alignment, a shared funnel from SU to APD (see MoGX session)'],
    },
    TM: {
      metrics: ['%MX standards', '#IXP APDs', '#ADV (advancements)', '%RR (retention rate)'],
      focus: ['Productivity = #APDs / #HR — more performance for fewer members, not headcount for its own sake', 'Practical JDs and regular routines for every member', 'A clear accountability system that is actually followed', 'RnR systems that turn cost into results and membership investment', 'LCM synergy with MKT for content and capacity'],
    },
    'BD&EwA': {
      metrics: ['Partnership revenue/investment secured', 'EwA events delivered'],
      focus: ['Build the finance/BD culture and visibility inside the LC', 'Balance quick-return investments against longer-term ones that boost exchange'],
    },
    FnL: {
      metrics: ['$Revenue', '$Investments', 'CorePerformance = Revenue from operations / Total revenue'],
      focus: ['Finance exists to fund LC performance and membership development, not just to balance books', 'Plan vs. Achieved tracking for the whole LC (APDs, RR execution, SU per product, ROI per investment)', 'Invest to push oGX/iCX branding and experiences, TM development, and MKT visibility'],
    },
    LCP: {
      metrics: ['Overall LC contribution to the 1,500', 'Capacity/system/culture left behind for the next LCP'],
      focus: ['Every LCP answers 3 questions this term: what is our contribution to 1.5K, what number are we responsible for, and what are we building (capacity, system or culture) that outlasts this term'],
    },
  },
};

// Exposed for devtools/debugging convenience (not required for app.js, which
// reads these as plain top-level identifiers in the same script scope).
if(typeof window!=='undefined') Object.assign(window, {ROLES, LCVP_ROLES, ROLE_LABEL, MONTHS_12, MODULES, GROUPS, moduleById, PILLAR_LABEL, PILLAR_ORDER, NATIONAL_DIRECTION});
