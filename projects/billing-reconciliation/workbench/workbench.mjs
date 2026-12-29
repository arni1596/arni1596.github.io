import {fixture,enterprise,stress,reconcile,evaluate,TYPES,newWorkflow,investigate,propose,approve,apply,verifyCase,controlTieOut} from './model.mjs';
import {fmt,signed,num,metric,facts,route,SORT,tieMarkup,chipsMarkup,queueMarkup,evidenceMarkup,resolutionMarkup} from './presentation.mjs';
import {workbook} from './xlsx.mjs';
const $=id=>document.getElementById(id);
const PAGE=16, datasets=new Map(), jumps={proration:'C-000002',duplicate:'C-000004',credit:'C-000008'};
let rows=[],result,lookup=new Map(),workflows=new Map(),selected=null,page=0,view='queue',category='',scenario=null,materiality=500;
function load(){
 const mode=$('mode').value;
 if(!datasets.has(mode)){
  const data=({fixture,enterprise,stress})[mode](), rec=reconcile(data);
  datasets.set(mode,{rows:data,result:rec,lookup:new Map(data.map(r=>[r.id,r])),workflows:new Map(rec.cases.map(c=>[c.id,newWorkflow(c)]))});
 }
 ({rows,result,lookup,workflows}=datasets.get(mode));
 selected=result.cases.filter(c=>workflows.get(c.id).status!=='Verified Closed').sort((a,b)=>Math.abs(workflows.get(b.id).residual??-1)-Math.abs(workflows.get(a.id).residual??-1)||SORT(a,b))[0]?.id??result.cases[0]?.id;
 page=0;category='';scenario=null;$('search').value='';
 $('status').textContent=num(rows.length)+' rows loaded';
 render();
}
function active(){const c=result.cases.find(c=>c.id===selected);return c?{c,r:lookup.get(c.id),w:workflows.get(c.id)}:null;}
function setView(n,scroll=true){
 view=n;$('queue').hidden=n==='batch';$('batch').hidden=n!=='batch';
 document.querySelectorAll('.tabs button').forEach(b=>{if(b.dataset.view===n)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');});
 render();if(scroll&&['evidence','resolve'].includes(n))$(n==='evidence'?'detail':'resolution').scrollIntoView({block:'nearest'});
}
function render(){
 $('summary').innerHTML=tieMarkup(result,workflows);
 document.querySelectorAll('[data-scenario]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.scenario===scenario)));
 if(view==='batch')renderBatch();else renderQueue();
}
function renderQueue(){
 const search=$('search').value.toLowerCase();
 const filtered=result.cases.filter(c=>(!category||c.category===category)&&[c.id,lookup.get(c.id).account,TYPES[c.rule][0],c.owner,workflows.get(c.id).status].join(' ').toLowerCase().includes(search)).sort((a,b)=>{
 const wa=workflows.get(a.id),wb=workflows.get(b.id);return Number(wa.status==='Verified Closed')-Number(wb.status==='Verified Closed')||Math.abs(wb.residual??-1)-Math.abs(wa.residual??-1)||SORT(a,b);});
 const pages=Math.max(1,Math.ceil(filtered.length/PAGE));page=Math.max(0,Math.min(page,pages-1));
 const visible=filtered.slice(page*PAGE,(page+1)*PAGE);
 if(!filtered.some(c=>c.id===selected))selected=visible[0]?.id;
 $('chips').innerHTML=chipsMarkup(result,workflows,category);
 $('rows').innerHTML=queueMarkup(visible,lookup,workflows,selected,materiality);
 $('page').textContent='Page '+(page+1)+' of '+pages+' · '+num(filtered.length)+' cases';$('prev').disabled=page===0;$('next').disabled=page>=pages-1;
 const a=active();$('detail').innerHTML=a?evidenceMarkup(a.c,a.r,a.w,scenario==='duplicate'):'<h2>Evidence inspector</h2><p class="muted">No case selected.</p>';
 $('resolution').innerHTML=a?resolutionMarkup(a.c,a.r,a.w,materiality):'<h2>Resolution workflow</h2><p class="muted">Select a case.</p>';
 if(a)bindResolution(a);
}
function bindResolution({c,r}){
 const change=fn=>{try{workflows.set(c.id,fn(workflows.get(c.id)));render();}catch(e){$('error').textContent=e.message;}};
 $('approve')?.addEventListener('click',()=>change(approve));$('apply')?.addEventListener('click',()=>change(apply));$('verify')?.addEventListener('click',()=>change(w=>verifyCase(w,c,r)));
 $('action')?.addEventListener('change',()=>document.querySelectorAll('.policy-input').forEach(el=>el.hidden=$('action').value!=='Policy write-off'));
 $('proposal')?.addEventListener('submit',e=>{e.preventDefault();change(w=>{
 const action=$('action').value,reference=$('reference').value.trim();
 if(action==='Validate distinct lineage'&&r.chargeRef===r.priorRef)throw Error('Duplicate reference '+r.chargeRef+' cannot be overridden.');
 const requiredReference=action==='Correct schedule frequency'?r.expectedFrequency:action==='Correct scheduled rate'?'rate:'+c.expected:['Supply source evidence','Correct order amount'].includes(action)?r.contract:null;
 if(requiredReference!==null&&reference!==requiredReference)throw Error('Source reference must be '+requiredReference+'.');
 return propose(w.phase==='detected'?investigate(w):w,c,{action,amount:cents($('amount').value),note:$('note').value,owner:$('owner').value,reasonCode:$('reasonCode').value,reference,threshold:cents($('threshold').value),approval:$('approval').value});
 });});
}
function jump(key){if($('mode').value!=='fixture'){$('mode').value='fixture';load();}scenario=key;category='';selected=jumps[key];$('search').value=selected;page=0;setView('queue',false);}
function cents(s){if(!/^-?\d+(\.\d{1,2})?$/.test(s.trim()))throw Error('Enter currency with at most two decimal places.');const [a,b='']=s.trim().replace(/^-/,'').split('.');const v=Number(a)*100+Number(b.padEnd(2,'0'));if(!Number.isSafeInteger(v))throw Error('Amount too large');return s.trim().startsWith('-')?-v:v;}
function renderBatch(){const t=result.totals,e=evaluate(rows),hold=evaluate(stress());$('batchcontent').innerHTML='<div class="panel"><h3>Original source control totals (before simulation adjustments)</h3>'+facts([['Expected charge total',fmt(t.contracted)],['Scheduled charge total',fmt(t.scheduled)],['Posted gross',fmt(t.posted)],['Credits issued',fmt(t.issued)],['Credits applied',fmt(t.applied)],['Open receivable',fmt(t.receivable)],['Confirmed billing signed variance',signed(t.signed)],['Confirmed billing absolute magnitude',fmt(t.confirmed)],['Potential duplicate magnitude',fmt(t.potential)],['Order discrepancy magnitude (not invoiced exposure)',fmt(t.order)],['Simulated posted adjustments',fmt(adjustmentTotal())],['Simulated adjusted gross',fmt(t.posted+adjustmentTotal())]])+'<p class="muted">Period transactions; original posted amounts retained.</p><button id="export" class="primary">Export case workpaper (.xlsx)</button> <a href="https://github.com/arni1596/billing-reconciliation/raw/main/outputs/q2i_review.xlsx">Original PostgreSQL Excel workbook</a></div><div class="panel"><h3>Rule validation</h3>'+facts([['Current batch precision',(e.precision*100).toFixed(1)+'%'],['Current batch recall',(e.recall*100).toFixed(1)+'%'],['Hand-authored stress records',stress().length],['Stress precision',(hold.precision*100).toFixed(1)+'%'],['Stress recall',(hold.recall*100).toFixed(1)+'%'],['Stress TP / FP / FN / TN',[hold.tp,hold.fp,hold.fn,hold.tn].join(' / ')]])+'<p class="muted">Synthetic labeled evaluation.</p></div><div class="panel"><h3>Materiality routing policy</h3><label>Illustrative threshold (USD)<input id="policy" inputmode="decimal" value="'+(materiality/100).toFixed(2)+'"></label><p>'+result.cases.filter(c=>route(c,materiality).startsWith('Materiality')).length+' rounding candidates within threshold.</p><button id="savePolicy">Apply routing policy</button><p id="policyError" class="error" role="alert"></p></div><div class="panel"><h3>Negative controls: valid transactions</h3>'+facts([['Distinct $5,000 obligations','No finding'],['10,400 / 10,000 units · 5% grace','No overage']])+'</div>';$('export').onclick=exportXlsx;$('savePolicy').onclick=()=>{try{const n=cents($('policy').value);if(n<0||n>100000)throw Error('Choose a threshold from $0 to $1,000.');materiality=n;renderBatch();}catch(e){$('policyError').textContent=e.message;}};workload();}
function adjustmentTotal(){return [...workflows.values()].reduce((n,w)=>n+w.applied.filter(p=>['Credit memo','Catch-up invoice','Policy write-off'].includes(p.action)).reduce((sum,p)=>sum+p.amount,0),0);}
function exportXlsx(){
 const queue=[['case_id','account','rule','category','owner','original_variance_usd','residual_usd','status'],...result.cases.map(c=>{const w=workflows.get(c.id);return [c.id,lookup.get(c.id).account,c.rule,c.category,c.owner,c.variance===null?'':c.variance/100,w.residual===null?'':w.residual/100,w.status];})];
 const events=[['case_id','event','detail','timestamp'],...[...workflows.values()].flatMap(w=>w.events.map(e=>[w.caseId,e.type,e.detail,e.at]))];
 const adjustments=[['case_id','action','signed_amount_usd','owner','reason_code','reason','reference'],...[...workflows.values()].flatMap(w=>w.applied.map(a=>[w.caseId,a.action,a.amount/100,a.owner,a.reasonCode,a.note,a.reference]))];
 const t=result.totals,controls=[['Metric','USD'],['Expected period charges',t.contracted/100],['Scheduled period charges',t.scheduled/100],['Posted gross',t.posted/100],['Applied simulated invoice adjustments',adjustmentTotal()/100],['Simulated adjusted gross',{formula:'B4+B5',value:(t.posted+adjustmentTotal())/100}],['Credits issued',t.issued/100],['Credits applied',t.applied/100],['Open receivable',t.receivable/100],['Confirmed billing magnitude',t.confirmed/100],['Potential duplicate magnitude',t.potential/100],['Upstream order magnitude',t.order/100]];
 const tie=controlTieOut(result.cases,workflows).all; controls.push(["Open residual net",tie.net/100],["Open residual absolute",tie.absolute/100],["Verified closed original magnitude",tie.closedMagnitude/100]);
 const proposals=[["case_id","action","signed_amount_usd","owner","reason_code","note","source_reference"],...[...workflows.values()].flatMap(w=>w.proposals.map(a=>[w.caseId,a.action,a.amount/100,a.owner,a.reasonCode,a.note,a.reference]))];
 const bytes=workbook({Controls:controls,Queue:queue,Proposals:proposals,Adjustments:adjustments,Events:events});
 const u=URL.createObjectURL(new Blob([bytes],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));const a=document.createElement('a');a.href=u;a.download='billing-review-workpaper.xlsx';a.click();setTimeout(()=>URL.revokeObjectURL(u),1000);
}
function workload(){const v=id=>Math.max(0,Math.min(Number($(id).max),Number($(id).value)||0));const manual=v('weekly')*v('minutes')/60,released=manual*v('eligibility')/100;$('percent').value=v('eligibility')+'%';$('workload').innerHTML=metric('Manual review',manual.toFixed(1)+' h')+metric('Remaining review',(manual-released).toFixed(1)+' h')+metric('Capacity released',released.toFixed(1)+' h')+metric('Gross labor equivalent',fmt(Math.round(released*v('hourly')*100)));}

$('mode').onchange=load;
$('search').oninput=()=>{page=0;scenario=null;render();};
$('prev').onclick=()=>{page--;renderQueue();};$('next').onclick=()=>{page++;renderQueue();};
document.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;
 if(b.dataset.case){selected=b.dataset.case;renderQueue();}
 if(b.dataset.view)setView(b.dataset.view);
 if(b.hasAttribute('data-category')){category=b.dataset.category;scenario=null;page=0;$('search').value='';render();}
 if(b.dataset.scenario)jump(b.dataset.scenario);
});
for(const id of ['weekly','minutes','hourly','eligibility'])$(id).addEventListener('input',workload);
load();
