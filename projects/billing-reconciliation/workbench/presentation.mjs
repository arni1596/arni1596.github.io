import {TYPES,actions,expected,prorate,detect,controlTieOut,fixture} from './model.mjs';
export const esc=v=>String(v??'—').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const fmt=n=>n===null?'Unquantified':new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(n/100);
export const signed=n=>n===null?'Unquantified':(n>0?'+':'')+fmt(n),num=n=>n.toLocaleString('en-US');
export const metric=(label,value,sub='',id='')=>'<div class="metric"'+(id?' id="'+esc(id)+'"':'')+'><span>'+esc(label)+'</span><strong>'+esc(value)+'</strong>'+(sub?'<small>'+esc(sub)+'</small>':'')+'</div>';
export const facts=entries=>'<dl class="facts">'+entries.map(([k,v])=>'<dt>'+esc(k)+'</dt><dd>'+esc(v)+'</dd>').join('')+'</dl>';
export const CATEGORIES=['','Billing discrepancy','Order discrepancy','Unapplied credit','Open receivable','Evidence required'];
export const route=(c,materiality)=>c.rule==='ROUNDING'&&Math.abs(c.variance??Infinity)<=materiality?'Materiality review':'Human review';
export const SORT=(a,b)=>Math.abs(b.variance??-1)-Math.abs(a.variance??-1)||a.id.localeCompare(b.id);
export function tieMarkup(result,workflows){
  const t=result.totals,{all}=controlTieOut(result.cases,workflows);
  return metric('Contracted Expected ($)',fmt(t.contracted),'Source expected charges','tie-expected')+
    metric('Posted Billed ($)',fmt(t.posted),'Original posted gross','tie-posted')+
    metric('Open Residual Variance ($)',signed(all.net),fmt(all.absolute)+' absolute · '+all.unquantified+' unquantified','tie-open')+
    metric('Verified Closed ($)',fmt(all.closedMagnitude),all.closed+' verified cases · original magnitude','tie-closed');
}
export function chipsMarkup(result,workflows,category){
  const {all,categories}=controlTieOut(result.cases,workflows);
  return CATEGORIES.map(k=>{const g=k?categories[k]:all;return '<button type="button" class="chip" data-category="'+esc(k)+'" aria-pressed="'+(category===k)+'"><span>'+esc(k||'All')+'</span><span class="chip-meta"><b>'+num(g?.count??0)+'</b> · '+esc(signed(g?.net??0))+(g?.unquantified?' · '+g.unquantified+' unquantified':'')+'</span></button>';}).join('');
}
export function queueMarkup(cases,lookup,workflows,selected,materiality){
  return cases.map(c=>{const w=workflows.get(c.id),r=lookup.get(c.id);return '<tr class="'+(c.id===selected?'selected':'')+'"><td><button data-case="'+esc(c.id)+'"'+(c.id===selected?' aria-current="true"':'')+'>'+esc(c.id)+'</button><small>'+esc(r.account)+'</small></td><td>'+esc(TYPES[c.rule][0])+'<small>'+esc(c.category)+' · '+esc(route(c,materiality))+'</small></td><td class="numeric '+(w.residual<0?'negative':w.residual>0?'positive':'')+'">'+esc(signed(w.residual))+'</td><td>'+esc(c.owner)+'</td><td><span class="pill '+(w.status==='Verified Closed'?'closed':'')+'">'+esc(w.status)+'</span></td></tr>';}).join('')||'<tr><td colspan="5">No findings match.</td></tr>';
}
const BASIS={'ACT/365':'Actual/365','ACT/366':'Actual/366','30E/360':'30/360 (European)'};
const explanation=c=>({PRORATION:'Compare the approved effective date and prorated charge with the posted line.',DUPLICATE:'Matching amounts alone are not sufficient. Repeated charge lineage requires investigation.',RAMP:'Correct both the billing schedule and the financial variance.',USAGE:'Bill usage only above the committed units and contractual grace allowance.',CREDIT:'Apply the outstanding approved credit; do not issue it twice.',ROUNDING:'Materiality is a routing policy, not automatic authorization.',EVIDENCE:'Obtain source approval and a valid reference before closing.',RECEIVABLE:'A valid unpaid invoice is an AR item, not billing leakage.',FREQUENCY:'Verify the schedule cadence against the contract.',ORDER:'Correct the upstream order, not the posted invoice.'})[c.rule];
export function evidenceMarkup(c,r,w,comparison=false){
  let formula='Rate × quantity = '+fmt(expected(r));
  if(r.model==='proration'){const p=prorate(r.annual,r.effective,r.periodEnd,r.basis);formula=fmt(r.annual)+' × '+p.n+' / '+p.d+' = '+fmt(p.cents)+' · '+BASIS[r.basis]+' ('+r.basis+')';}
  if(r.model==='usage')formula='max(0, '+r.usage+' − '+r.committed+' − '+Math.floor(r.committed*r.graceBps/10000)+') × '+fmt(r.unitRate)+' = '+fmt(expected(r));
  const cards=[
    ['01','Contract / amendment',[['Contract',r.contract],['Approval',r.approved?'Approved':'Missing'],['Effective date',r.effective],['Day-count basis',r.model==='proration'?BASIS[r.basis]:'Not applicable'],['Contract expected',fmt(c.expected)],['Billing frequency',r.expectedFrequency]]],
    ['02','Billing schedule',[['Order',r.order],['Order amount',fmt(r.orderAmount)],['Period start',r.periodStart],['End (exclusive)',r.periodEnd],['Schedule frequency',r.scheduleFrequency],['Scheduled charge',fmt(r.scheduled)]]],
    ['03','Posted invoice',[['Charge reference',r.chargeRef],['Posted line',fmt(r.posted)],['Prior reference',r.priorRef],['Prior posted line',fmt(r.priorPosted)],['Issued credit',fmt(r.creditIssued)],['Applied credit',fmt(r.creditApplied)],['Unpaid AR',fmt(r.unpaid)]]]
  ];
  let trap='';
  if(comparison&&c.rule==='DUPLICATE'){
    const clean=fixture()[4];const valid=detect(clean)===null;
    trap='<section class="comparison"><h3>Equal amounts, different lineage</h3><div class="comparison-grid"><div><span class="pill">Repeated reference</span>'+facts([['Base',r.chargeRef],['Second',r.priorRef],['Each posted',fmt(r.posted)],['Result','Potential duplicate']])+'</div><div><span class="pill closed">Valid co-term</span>'+facts([['Base',clean.chargeRef],['Expansion',clean.priorRef],['Each posted',fmt(clean.posted)],['Result',valid?'No finding':'Review']])+'</div></div></section>';
  }
  return '<div class="section-head"><div><p class="eyebrow">3-way evidence · '+esc(c.id)+'</p><h2>'+esc(TYPES[c.rule][0])+'</h2><p class="muted">'+esc(r.account)+' · '+esc(c.owner)+'</p></div><span class="pill '+(w.status==='Verified Closed'?'closed':'')+'">'+esc(w.status)+'</span></div>'+trap+'<div class="evidence-grid">'+cards.map(([n,title,data])=>'<section class="evidence-card"><h3><span>'+n+'</span> '+esc(title)+'</h3>'+facts(data)+'</section>').join('')+'</div><div class="calculation"><h3>Calculation &amp; control</h3><div class="formula">'+esc(formula)+'</div>'+facts([['Expected charge',fmt(c.expected)],['Relevant posted amount',fmt(c.posted)],['Original signed variance',signed(c.variance)],['Current residual',signed(w.residual)]])+'<p>'+esc(explanation(c))+'</p></div>';
}
const actionLabel=a=>({'Credit memo':'Credit Memo','Catch-up invoice':'Catch-Up Invoice','Apply open credit':'Apply Open Credit','Policy write-off':'Policy Write-Off','Validate distinct lineage':'Valid Co-Term Override'})[a]??a;
export function resolutionMarkup(c,r,w,materiality){
  const stage=w.status, phase=w.phase;
  const hint=c.rule==='FREQUENCY'?'Approved frequency: '+r.expectedFrequency:c.rule==='EVIDENCE'||c.rule==='ORDER'?'Verified source reference: '+r.contract:c.rule==='RAMP'?'Schedule correction reference: rate:'+c.expected+' (minor units).':c.rule==='DUPLICATE'?'An override requires distinct source lineage; the repeated-reference case itself cannot pass that control.':'';
  const recommended=['RECEIVABLE','ORDER'].includes(c.rule)?w.residual:-(w.residual??0);
  let controls='';
  if(phase==='proposed')controls='<button id="approve" class="primary">Approve proposal (sandbox)</button>';
  else if(phase==='approved')controls='<button id="apply" class="primary">Apply simulated adjustment</button>';
  else if(phase==='applied')controls='<button id="verify" class="primary">Re-Run Reconciliation</button>';
  else if(phase==='closed')controls='<p class="pill closed">Verified Closed · residual $0.00</p>';
  else if(['detected','investigating','checked'].includes(phase)){
    controls='<form id="proposal"><div class="inputs"><label>Action<select id="action">'+actions[c.rule].map(x=>'<option value="'+esc(x)+'">'+esc(actionLabel(x))+'</option>').join('')+'</select></label><label>Adjustment (signed USD)<input id="amount" inputmode="decimal" value="'+((recommended??0)/100).toFixed(2)+'" required></label><label>Owner<select id="owner">'+['Billing Ops','Deal Desk','AR'].map(x=>'<option '+(x===c.owner?'selected':'')+'>'+x+'</option>').join('')+'</select></label><label>Reason code<select id="reasonCode" required><option value="CONTRACT_VARIANCE">Contract variance</option><option value="BILLING_CORRECTION">Billing correction</option><option value="CREDIT_APPLICATION">Credit application</option><option value="SOURCE_EVIDENCE">Source evidence</option><option value="POLICY_EXCEPTION">Policy exception</option></select></label><label>Source reference<input id="reference" placeholder="Evidence reference"></label><label>Decision note<textarea id="note" required placeholder="What does the evidence support?" rows="2"></textarea></label><label class="policy-input" hidden>Policy limit (USD)<input id="threshold" readonly value="'+(materiality/100).toFixed(2)+'" inputmode="decimal"></label><label class="policy-input" hidden>Policy approval reference<input id="approval"></label></div>'+(hint?'<p class="muted">'+esc(hint)+'</p>':'')+'<button class="primary" type="submit">Submit proposal</button></form>';
  }
  return '<div class="section-head"><div><p class="eyebrow">Resolution workflow</p><h2>Non-destructive adjustment</h2></div><span class="pill '+(stage==='Verified Closed'?'closed':'')+'">'+esc(stage)+'</span></div>'+facts([['Current residual',signed(w.residual)],['Proposals',w.proposals.length],['Applied entries',w.applied.length]])+(w.proposal?'<div class="proposal-summary"><strong>Latest proposal</strong><p>'+esc(actionLabel(w.proposal.action))+' · '+fmt(w.proposal.amount)+' · '+esc(w.proposal.owner)+'</p><small>'+esc(w.proposal.reasonCode)+' · '+esc(w.proposal.note)+'</small></div>':'')+'<p id="error" class="error" role="alert"></p>'+controls+'<details class="history"'+(w.events.length?' open':'')+'><summary>Session event history ('+w.events.length+')</summary><ol class="events">'+w.events.map(e=>'<li><strong>'+esc(e.type)+'</strong> · '+esc(e.detail)+'<small> '+esc(e.at)+'</small></li>').join('')+'</ol></details>';
}
