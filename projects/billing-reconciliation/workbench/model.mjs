// Financial amounts are integer cents. All records and workflow events are fictional.
export const VERSION = 'workbench-v2';
export const TYPES = {
  PRORATION: ['Amendment proration','Billing Ops','Billing discrepancy'],
  DUPLICATE: ['Repeated charge reference','Billing Ops','Billing discrepancy'],
  RAMP: ['Contracted rate step-up','Deal Desk','Billing discrepancy'],
  USAGE: ['Unbilled overage','Billing Ops','Billing discrepancy'],
  CREDIT: ['Unapplied credit','AR','Unapplied credit'],
  ROUNDING: ['Rounding difference','Billing Ops','Billing discrepancy'],
  EVIDENCE: ['Missing approval or source reference','Deal Desk','Evidence required'],
  RECEIVABLE: ['Open receivable','AR','Open receivable'],
  FREQUENCY: ['Billing frequency mismatch','Billing Ops','Billing discrepancy'],
  ORDER: ['Quote/order mismatch','Deal Desk','Order discrepancy']
};
const DAY = 86400000;
const days = (a,b) => (Date.parse(b+'T00:00:00Z')-Date.parse(a+'T00:00:00Z'))/DAY;
const money = v => Number.isSafeInteger(v);
export function prorate(annual, start, end, basis) {
  if (!money(annual) || annual<0 || !['ACT/365','ACT/366','30E/360'].includes(basis)) throw Error('Invalid proration input');
  let n=days(start,end), d=basis==='ACT/365'?365:basis==='ACT/366'?366:360;
  if(basis==='30E/360'){
    const [y,m,a]=start.split('-').map(Number),[Y,M,b]=end.split('-').map(Number);
    n=(Y-y)*360+(M-m)*30+Math.min(b,30)-Math.min(a,30);
  }
  if(!Number.isInteger(n)||n<0) throw Error('Invalid effective period');
  const numerator=BigInt(annual)*BigInt(n),denominator=BigInt(d);
  const cents=Number((numerator*2n+denominator)/(2n*denominator));
  if(!money(cents))throw Error('Proration overflow');
  return {cents,n,d};
}
function base(i, size=0){
  const amount=100000+((i*7919+size*137)%1900000);
  const id='C-'+String(i+1).padStart(6,'0');
  return {id,account:'Account '+String(1+i%1200).padStart(4,'0'),contract:'CT-'+id,order:'ORD-'+id,
    periodStart:'2026-12-01',periodEnd:'2027-01-01',effective:'2026-12-15',basis:'ACT/365',
    model:'fixed',approved:true,annual:0,rate:amount,qty:1,scheduled:amount,posted:amount,quoteAmount:amount,orderAmount:amount,
    expectedFrequency:'monthly',scheduleFrequency:'monthly',chargeRef:'CH-'+id,priorRef:null,priorPosted:0,
    committed:0,usage:0,graceBps:0,unitRate:0,creditIssued:0,creditApplied:0,unpaid:0,rounding:false,
    label:null};
}
function injected(i,kind,size){
  const r=base(i,size);
  switch(kind){
    case 'PRORATION': {
      r.model='proration';r.annual=3650000+(i%9)*36500;r.basis=['ACT/365','ACT/366','30E/360'][i%3];
      r.scheduled=prorate(r.annual,r.effective,r.periodEnd,r.basis).cents;
      r.posted=r.scheduled+1000+(i%20)*137;r.label='PRORATION';break;}
    case 'DUPLICATE':r.posted=r.scheduled;r.priorRef=r.chargeRef;r.priorPosted=r.posted;r.label='DUPLICATE';break;
    case 'VALID_COTERM':r.priorRef='AMD-'+r.id;r.priorPosted=r.posted;break;
    case 'RAMP':r.model='ramp';r.rate=11000;r.qty=10+i%90;r.scheduled=8000*r.qty;r.posted=r.scheduled;r.label='RAMP';break;
    case 'USAGE':r.model='usage';r.committed=10000;r.usage=10501+i%2500;r.graceBps=500;r.unitRate=12;r.scheduled=0;r.posted=0;r.label='USAGE';break;
    case 'GRACE':r.model='usage';r.committed=10000;r.usage=10400;r.graceBps=500;r.unitRate=12;r.scheduled=0;r.posted=0;break;
    case 'CREDIT':r.creditIssued=5000+i%50000;r.creditApplied=0;r.label='CREDIT';break;
    case 'ROUNDING':r.rounding=true;r.posted+=14+(i%80);r.label='ROUNDING';break;
    case 'EVIDENCE':r.approved=false;r.label='EVIDENCE';break;
    case 'RECEIVABLE':r.unpaid=r.posted;r.label='RECEIVABLE';break;
    case 'FREQUENCY':r.scheduleFrequency='annual';r.label='FREQUENCY';break;
    case 'ORDER':r.orderAmount+=2500;r.label='ORDER';break;
  }
  return r;
}
export function fixture(){
  const kinds=['ORDER','PRORATION','USAGE','DUPLICATE','VALID_COTERM','GRACE','RAMP','CREDIT','ROUNDING','EVIDENCE','RECEIVABLE','FREQUENCY'];
  // The original PostgreSQL $77 / 16-scenario baseline remains separate; this is the expanded workbench fixture.
  const rows=kinds.map((k,i)=>injected(i,k,0));
  rows[0].orderAmount=rows[0].quoteAmount+2500;
  rows[1].posted=rows[1].scheduled+1000;
  rows[2].usage=10850; // 350 billable units × $0.12 = $42
  rows[3].quoteAmount=rows[3].orderAmount=rows[3].rate=rows[3].scheduled=rows[3].posted=rows[3].priorPosted=500000;
  rows[4].quoteAmount=rows[4].orderAmount=rows[4].rate=rows[4].scheduled=rows[4].posted=rows[4].priorPosted=500000;
  return rows;
}
export function enterprise(size=50000,seed=42){
  if(!Number.isInteger(size)||size<1||size>50000||!Number.isInteger(seed))throw Error('Invalid batch');
  let state=seed>>>0; const next=()=>{state=(Math.imul(1664525,state)+1013904223)>>>0;return state;};
  const kinds=['PRORATION','DUPLICATE','RAMP','USAGE','CREDIT','ROUNDING','EVIDENCE','RECEIVABLE','FREQUENCY','ORDER','VALID_COTERM','GRACE'];
  return Array.from({length:size},(_,i)=>{const draw=next();return draw%1000<25?injected(i,kinds[next()%kinds.length],seed):base(i,seed);});
}
export function stress(){
  // Explicit holdout inputs and labels, independent of the scale generator's injected cases.
  const row=(i,patch)=>({...base(100+i),id:'S-'+String(i).padStart(3,'0'),...patch});
  return [
    row(1,{model:'proration',annual:3660000,effective:'2028-02-15',periodStart:'2028-02-01',periodEnd:'2028-03-01',basis:'ACT/366',scheduled:150000,posted:149999,label:'PRORATION'}),
    row(2,{model:'proration',annual:3600000,effective:'2027-01-30',periodStart:'2027-01-01',periodEnd:'2027-02-28',basis:'30E/360',scheduled:280000,posted:280000}),
    row(3,{model:'usage',committed:10000,usage:10500,graceBps:500,unitRate:12,scheduled:0,posted:0}),
    row(4,{model:'usage',committed:10000,usage:10501,graceBps:500,unitRate:12,scheduled:0,posted:0,label:'USAGE'}),
    row(5,{priorRef:'EXPANSION-5',priorPosted:500000,rate:500000,scheduled:500000,posted:500000}),
    row(6,{chargeRef:'DUP-6',priorRef:'DUP-6',priorPosted:500000,rate:500000,scheduled:500000,posted:500000,label:'DUPLICATE'}),
    row(7,{model:'ramp',rate:11000,qty:2,scheduled:16000,posted:16000,label:'RAMP'}),
    row(8,{creditIssued:1000,creditApplied:999,label:'CREDIT'}),
    row(9,{rounding:true,rate:10000,scheduled:10000,posted:10001,label:'ROUNDING'}),
    row(10,{approved:false,posted:0,label:'EVIDENCE'}),
    row(11,{chargeRef:'',label:'EVIDENCE'}),
    row(12,{unpaid:10000,label:'RECEIVABLE'}),
    row(13,{expectedFrequency:'quarterly',scheduleFrequency:'monthly',label:'FREQUENCY'}),
    row(14,{quoteAmount:15000,orderAmount:14000,label:'ORDER'}),
    row(15,{model:'ramp',rate:11000,qty:2,scheduled:16000,posted:22000,label:'RAMP'})
  ];
}
export function expected(r){
  if(r.model==='proration')return prorate(r.annual,r.effective,r.periodEnd,r.basis).cents;
  if(r.model==='usage')return Math.max(0,r.usage-r.committed-Math.floor(r.committed*r.graceBps/10000))*r.unitRate;
  return r.rate*r.qty;
}
export function detect(r){
  const e=expected(r), sameRef=r.priorRef!==null&&r.priorRef===r.chargeRef;
  const posted=r.posted+(sameRef?r.priorPosted:0);
  let rule=null,variance=null;
  if(!r.approved||!r.chargeRef)rule='EVIDENCE';
  else if(r.orderAmount!==r.quoteAmount){rule='ORDER';variance=r.orderAmount-r.quoteAmount;}
  else if(r.scheduleFrequency!==r.expectedFrequency)rule='FREQUENCY';
  else if(sameRef){rule='DUPLICATE';variance=posted-e;}
  else if(r.model==='proration'&&posted!==e){rule='PRORATION';variance=posted-e;}
  else if(r.model==='ramp'&&(r.scheduled!==e||posted!==e)){rule='RAMP';variance=posted-e;}
  else if(r.model==='usage'&&posted!==e){rule='USAGE';variance=posted-e;}
  else if(r.creditIssued!==r.creditApplied){rule='CREDIT';variance=r.creditApplied-r.creditIssued;}
  else if(r.unpaid>0){rule='RECEIVABLE';variance=r.unpaid;}
  else if(posted!==e){rule=r.rounding?'ROUNDING':'RAMP';variance=posted-e;}
  return rule?{id:r.id,rule,variance,expected:e,posted,owner:TYPES[rule][1],category:TYPES[rule][2]}:null;
}
export function reconcile(rows){
  const cases=[],totals={contracted:0,scheduled:0,posted:0,issued:0,applied:0,receivable:0,confirmed:0,potential:0,ar:0,order:0,signed:0};
  for(const r of rows){
    const c=detect(r);totals.contracted+=expected(r)+(r.priorRef&&r.priorRef!==r.chargeRef?r.priorPosted:0);
    totals.scheduled+=r.scheduled+(r.priorRef&&r.priorRef!==r.chargeRef?r.priorPosted:0);totals.posted+=r.posted+r.priorPosted;
    totals.issued+=r.creditIssued;totals.applied+=r.creditApplied;totals.receivable+=r.unpaid;
    if(c){cases.push(c);if(c.variance!==null){if(c.rule==='DUPLICATE')totals.potential+=Math.abs(c.variance);else if(c.category==='Billing discrepancy'){totals.confirmed+=Math.abs(c.variance);totals.signed+=c.variance;}else if(c.category==='Order discrepancy')totals.order+=Math.abs(c.variance);else totals.ar+=Math.abs(c.variance);}}
  }
  return {cases,totals};
}
export function evaluate(rows){
  let tp=0,fp=0,fn=0,tn=0;
  for(const r of rows){const predicted=detect(r)?.rule??null;if(predicted===r.label){if(predicted)tp++;else tn++;}else{if(predicted)fp++;if(r.label)fn++;}}
  return {tp,fp,fn,tn,precision:tp/(tp+fp)||0,recall:tp/(tp+fn)||0};
}
export const actions={PRORATION:['Credit memo','Catch-up invoice'],DUPLICATE:['Credit memo','Validate distinct lineage'],RAMP:['Credit memo','Catch-up invoice'],USAGE:['Credit memo','Catch-up invoice'],CREDIT:['Apply open credit'],ROUNDING:['Credit memo','Catch-up invoice','Policy write-off'],EVIDENCE:['Supply source evidence'],RECEIVABLE:['Record payment'],FREQUENCY:['Correct schedule frequency'],ORDER:['Correct order amount']};
export function newWorkflow(c){return {caseId:c.id,status:'Detected',phase:'detected',events:[],proposal:null,proposals:[],applied:[],residual:c.variance};}
function event(w,type,detail){return {...w,events:[...w.events,{seq:w.events.length+1,type,detail,at:new Date().toISOString()}]};}
export function investigate(w){if(w.status!=='Detected')throw Error('Already investigated');return event({...w,status:'Investigating',phase:'investigating'},'investigated','Evidence reviewed');}
export function propose(w,c,{action,amount=0,note,owner,reference='',threshold=500,approval='',reasonCode='OTHER'}) {
  if(!['investigating','checked'].includes(w.phase)||w.status==='Verified Closed'||!actions[c.rule]?.includes(action)||!note?.trim()||!reasonCode?.trim()||!owner?.trim()||!money(amount)||!money(threshold)||threshold<0)throw Error('Invalid proposal');
  if(action==='Policy write-off'&&(!approval.trim()||Math.abs(amount)>threshold||Math.abs(w.residual??Infinity)>threshold))throw Error('Write-off requires policy approval, within threshold');
  if(['Credit memo','Policy write-off'].includes(action)&&amount>=0||action==='Catch-up invoice'&&amount<=0||['Apply open credit','Record payment'].includes(action)&&amount<=0)throw Error('Invalid adjustment direction');
  if(['Validate distinct lineage','Supply source evidence','Correct schedule frequency','Correct scheduled rate','Correct order amount'].includes(action)&&!reference.trim())throw Error('Source reference required');
  const proposal={action,amount,note,reasonCode,owner,reference,threshold,approval};
  return event({...w,status:'Pending Verification',phase:'proposed',proposal,proposals:[...w.proposals,proposal]},'proposed',action+' · '+reasonCode);
}
export function approve(w){if(w.phase!=='proposed')throw Error('No proposal');return event({...w,phase:'approved'},'approved','Explicit simulated approval');}
export function apply(w){if(w.phase!=='approved')throw Error('Approval required');return event({...w,status:'Pending Verification',phase:'applied',applied:[...w.applied,{...w.proposal}]},'applied','Simulated append-only adjustment');}
export function verify(w,c,r){
  if(w.status!=='Pending Verification'||w.phase!=='applied')throw Error('No applied adjustment');
  const a=w.applied;let residual=c.variance,ok=false;
  if(c.rule==='FREQUENCY'){ok=a.some(p=>p.action==='Correct schedule frequency'&&p.reference===r.expectedFrequency);if(ok)residual=0;}
  else if(c.rule==='ORDER'){residual=c.variance-a.filter(p=>p.action==='Correct order amount'&&p.reference===r.contract).reduce((n,p)=>n+p.amount,0);ok=residual===0;}
  else if(c.rule==='EVIDENCE'){ok=a.some(p=>p.action==='Supply source evidence'&&p.reference===r.contract);if(ok)residual=0;}
  else if(c.rule==='DUPLICATE'&&a.some(p=>p.action==='Validate distinct lineage'&&p.reference==='AMD-'+r.id&&r.priorRef!==r.chargeRef)){ok=true;residual=0;}
  else if(c.rule==='CREDIT'){residual=c.variance+a.filter(p=>p.action==='Apply open credit').reduce((n,p)=>n+p.amount,0);ok=residual===0;}
  else if(c.rule==='RECEIVABLE'){residual=c.variance-a.filter(p=>p.action==='Record payment').reduce((n,p)=>n+p.amount,0);ok=residual===0;}
  else if(residual!==null){residual+=a.filter(p=>['Credit memo','Catch-up invoice','Policy write-off'].includes(p.action)).reduce((n,p)=>n+p.amount,0);ok=residual===0&&!(c.rule==='RAMP'&&r.scheduled!==c.expected); }
  return event({...w,status:ok?'Verified Closed':'Pending Verification',phase:ok?'closed':'checked',residual},'verified',ok?'Rule satisfied':'Residual or source control still outstanding');
}
// Ramped billing needs both corrected schedule and financial adjustment.
export function verifyCase(w,c,r){
  if(c.rule!=='RAMP'||r.scheduled===c.expected)return verify(w,c,r);
  const fixed=w.applied.some(p=>p.action==='Correct scheduled rate'&&p.reference==='rate:'+c.expected);
  return verify(w,c,fixed?{...r,scheduled:c.expected}:r);
}
actions.RAMP.push('Correct scheduled rate');

// An operational tally, not recovered revenue: net and magnitude are computed from
// the individual rule residuals; unquantified controls remain explicitly separate.
export function controlTieOut(cases, workflows){
  const all={count:0,net:0,absolute:0,unquantified:0,closed:0,closedMagnitude:0};
  const categories={};for(const c of cases){
    const w=workflows.get(c.id);if(!w)throw Error('Missing workflow for '+c.id);
    const group=categories[c.category]??={count:0,net:0,absolute:0,unquantified:0,closed:0,closedMagnitude:0};
    for(const bucket of [all,group]){
      bucket.count++;
      if(w.status==='Verified Closed'){bucket.closed++;bucket.closedMagnitude+=Math.abs(c.variance??0);}
      else if(w.residual===null)bucket.unquantified++;
      else{bucket.net+=w.residual;bucket.absolute+=Math.abs(w.residual);}
    }
  }
  return {all,categories};
}
