import {TYPES,actions,expected,prorate,detect,controlTieOut,fixture} from './model.mjs';
export const esc=v=>String(v??'—').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const fmt=n=>n===null?'Unquantified':new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(n/100);
export const signed=n=>n===null?'Unquantified':(n>0?'+':'')+fmt(n),num=n=>n.toLocaleString('en-US');
export const metric=(label,value,sub='',id='')=>'<div class="metric"'+(id?' id="'+esc(id)+'"':'')+'><div class="metric-label">'+esc(label)+'</div>\n<strong class="metric-value">'+esc(value)+'</strong>'+(sub?'\n<div class="metric-sub">'+esc(sub)+'</div>':'')+'</div>';
export const facts=entries=>'<dl class="facts">'+entries.map(([k,v])=>'<dt>'+esc(k)+'</dt><dd>'+esc(v)+'</dd>').join('')+'</dl>';
export const CATEGORIES=['','Billing discrepancy','Order discrepancy','Unapplied credit','Open receivable','Evidence required'];
export const route=(c,materiality)=>c.rule==='ROUNDING'&&Math.abs(c.variance??Infinity)<=materiality?'Materiality review':'Human review';
export const SORT=(a,b)=>Math.abs(b.variance??-1)-Math.abs(a.variance??-1)||a.id.localeCompare(b.id);
export function tieMarkup(result,workflows){
  const t=result.totals,{all}=controlTieOut(result.cases,workflows);
  return metric('Contracted Expected ($)',fmt(t.contracted),'','tie-expected')+
    metric('Posted Billed ($)',fmt(t.posted),'','tie-posted')+
    metric('Open Residual Variance ($)',signed(all.net),fmt(all.absolute)+' absolute · '+all.unquantified+' unquantified','tie-open')+
    metric('Verified Closed ($)',fmt(all.closedMagnitude),all.closed+' verified cases · initial variance','tie-closed');
}
export function chipsMarkup(result,workflows,category){
  const {all,categories}=controlTieOut(result.cases,workflows);
  return CATEGORIES.map(k=>{const g=k?categories[k]:all;return '<button type="button" class="chip" data-category="'+esc(k)+'" aria-pressed="'+(category===k)+'"><span>'+esc(k||'All')+'</span><span class="chip-meta"><b>'+num(g?.count??0)+'</b> · '+esc(signed(g?.net??0))+(g?.unquantified?' · '+g.unquantified+' unquantified':'')+'</span></button>';}).join('');
}
export function queueMarkup(cases,lookup,workflows,selected,materiality){
  return cases.map(c=>{const w=workflows.get(c.id),r=lookup.get(c.id);return '<tr class="'+(c.id===selected?'selected':'')+'"><td><button data-case="'+esc(c.id)+'"'+(c.id===selected?' aria-current="true"':'')+'>'+esc(c.id)+'</button><small>'+esc(r.account)+'</small></td><td>'+esc(TYPES[c.rule][0])+'<small>'+esc(c.category)+' · '+esc(route(c,materiality))+'</small></td><td class="numeric '+(w.residual<0?'negative':w.residual>0?'positive':'')+'">'+esc(signed(w.residual))+'</td><td>'+esc(c.owner)+'</td><td><span class="pill '+(w.status==='Verified Closed'?'closed':'')+'">'+esc(w.status)+'</span></td></tr>';}).join('')||'<tr><td colspan="5">No findings match.</td></tr>';
}
const BASIS={'ACT/365':'Actual/365','ACT/366':'Actual/366','30E/360':'30/360 (European)'};
export function evidenceMarkup(c,r,w,comparison=false){
  let formula='Rate × quantity = '+fmt(expected(r));
  if(r.model==='proration'){const p=prorate(r.annual,r.effective,r.periodEnd,r.basis);formula=fmt(r.annual)+' × '+p.n+' / '+p.d+' = '+fmt(p.cents)+' · '+BASIS[r.basis]+' ('+r.basis+')';}
  if(c.rule==='DUPLICATE')formula=fmt(r.posted)+' + '+fmt(r.priorPosted)+' − '+fmt(c.expected)+' = '+signed(c.variance);
  if(r.model==='usage')formula='max(0, '+r.usage+' − '+r.committed+' − '+Math.floor(r.committed*r.graceBps/10000)+') × '+fmt(r.unitRate)+' = '+fmt(expected(r));
  const cards=[
    ['01','Contract / Amendment',[['Contract',r.contract],['Approval',r.approved?'Approved':'Missing'],['Effective',r.effective],...(r.model==='proration'?[['Day-count',BASIS[r.basis]]]:[]),['Expected',fmt(c.expected)],['Frequency',r.expectedFrequency]]],
    ['02','Billing Schedule',[['Order',r.order],['Order amount',fmt(r.orderAmount)],['Period start',r.periodStart],['End (exclusive)',r.periodEnd],['Frequency',r.scheduleFrequency],['Scheduled',fmt(r.scheduled)]]],
    ['03','Posted Invoice',[['Charge ref.',r.chargeRef],['Posted line',fmt(r.posted)],...(r.priorRef?[['Prior ref.',r.priorRef],['Prior line',fmt(r.priorPosted)]]:[]),...(r.creditIssued||r.creditApplied||c.rule==='CREDIT'?[['Credit issued',fmt(r.creditIssued)],['Credit applied',fmt(r.creditApplied)]]:[]),...(r.unpaid||c.rule==='RECEIVABLE'?[['Unpaid AR',fmt(r.unpaid)]]:[]),['Relevant total',fmt(c.posted)]]]
  ];
  let trap='';
  if(comparison&&c.rule==='DUPLICATE'){
    const clean=fixture()[4];const valid=detect(clean)===null;
    trap='<section class="comparison"><h3>Equal amounts, different lineage</h3><div class="comparison-grid"><div><span class="pill">Repeated reference</span>'+facts([['Base',r.chargeRef],['Second',r.priorRef],['Each posted',fmt(r.posted)],['Result','Potential duplicate']])+'</div><div><span class="pill closed">Valid co-term</span>'+facts([['Base',clean.chargeRef],['Expansion',clean.priorRef],['Each posted',fmt(clean.posted)],['Result',valid?'No finding':'Review']])+'</div></div></section>';
  }
  return '<div class="section-head"><div><h2>'+esc(TYPES[c.rule][0])+'</h2><p class="muted">'+esc(c.id)+' · '+esc(r.account)+' · '+esc(c.owner)+'</p></div><span class="pill '+(w.status==='Verified Closed'?'closed':'')+'">'+esc(w.status)+'</span></div><div class="evidence-grid">'+cards.map(([n,title,data])=>'<section class="evidence-card"><h3><span>'+n+'</span> '+esc(title)+'</h3>'+facts(data)+'</section>').join('')+'</div>'+trap+'<div class="calculation"><h3>Calculation &amp; control</h3><div class="formula">'+esc(formula)+'</div>'+facts([['Expected',fmt(c.expected)],['Posted',fmt(c.posted)],['Variance',signed(c.variance)],['Residual',signed(w.residual)]])+'</div>';
}
const actionLabel=a=>({'Credit memo':'Credit Memo','Catch-up invoice':'Catch-Up Invoice','Apply open credit':'Apply Open Credit','Policy write-off':'Policy Write-Off','Validate distinct lineage':'Valid Co-Term Override'})[a]??a;
export function resolutionMarkup(c,r,w,materiality){
  const stage=w.status, phase=w.phase;
  const recommended=['RECEIVABLE','ORDER'].includes(c.rule)?w.residual:-(w.residual??0);
  let controls='';
  if(phase==='proposed')controls='<button id="approve" class="primary">Approve proposal (sandbox)</button>';
  else if(phase==='approved')controls='<button id="apply" class="primary">Apply simulated adjustment</button>';
  else if(phase==='applied')controls='<button id="verify" class="primary">Re-Run Reconciliation</button>';
  else if(phase==='closed')controls='<p class="pill closed">Verified Closed · residual $0.00</p>';
  else if(['detected','investigating','checked'].includes(phase)){
    controls='<form id="proposal"><div class="inputs"><label>Action<select id="action">'+actions[c.rule].map(x=>'<option value="'+esc(x)+'">'+esc(actionLabel(x))+'</option>').join('')+'</select></label><label>Adjustment (signed USD)<input id="amount" inputmode="decimal" value="'+((recommended??0)/100).toFixed(2)+'" required></label><label>Owner<select id="owner">'+['Billing Ops','Deal Desk','AR'].map(x=>'<option '+(x===c.owner?'selected':'')+'>'+x+'</option>').join('')+'</select></label><label>Reason code<select id="reasonCode" required><option value="CONTRACT_VARIANCE">Contract variance</option><option value="BILLING_CORRECTION">Billing correction</option><option value="CREDIT_APPLICATION">Credit application</option><option value="SOURCE_EVIDENCE">Source evidence</option><option value="POLICY_EXCEPTION">Policy exception</option></select></label><label>Source reference<input id="reference" placeholder="Reference ID"></label><label>Decision note<textarea id="note" required rows="1"></textarea></label><label class="policy-input" hidden>Policy limit (USD)<input id="threshold" readonly value="'+(materiality/100).toFixed(2)+'" inputmode="decimal"></label><label class="policy-input" hidden>Policy approval reference<input id="approval"></label></div>'+'<button class="primary" type="submit">Submit proposal</button></form>';
  }
  return '<div class="section-head"><div><h2>Resolution workflow</h2></div><span class="pill '+(stage==='Verified Closed'?'closed':'')+'">'+esc(stage)+'</span></div>'+(w.proposals.length?'<div class="resolution-counts">'+w.proposals.length+' proposals · '+w.applied.length+' applied</div>':'')+(w.proposal?'<div class="proposal-summary"><strong>Latest proposal</strong><p>'+esc(actionLabel(w.proposal.action))+' · '+fmt(w.proposal.amount)+' · '+esc(w.proposal.owner)+'</p><small>'+esc(w.proposal.reasonCode)+' · '+esc(w.proposal.note)+'</small></div>':'')+'<p id="error" class="error" role="alert"></p>'+controls+'<details class="history"'+(w.events.length?' open':'')+'><summary>Session event history ('+w.events.length+')</summary><ol class="events">'+w.events.map(e=>'<li><strong>'+esc(e.type)+'</strong> · '+esc(e.detail)+'<small> '+esc(e.at)+'</small></li>').join('')+'</ol></details>';
}
