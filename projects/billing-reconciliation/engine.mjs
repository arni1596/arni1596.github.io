// All amounts are integer minor units. The input is fictional charge evidence.
export function sample(count=12, broken=false) {
  if (!Number.isSafeInteger(count) || count<1 || count>100000) throw Error('Invalid sample size');
  const charges=Array.from({length:count},(_,i)=>({id:'CH-'+String(i+1).padStart(5,'0'),order:'ORD-'+String(i+1).padStart(5,'0'),currency:'USD',expected:1000+(i%17)*125}));
  const posted=charges.map((c,i)=>({id:'INV-'+String(i+1).padStart(5,'0'),charge:c.id,currency:c.currency,amount:c.expected}));
  if(broken&&count>=4){posted[0]={...posted[0],amount:posted[0].amount+250};posted[1]={...posted[1],currency:'EUR'};posted.splice(2,1);posted.push({...posted[2],id:'INV-DUPLICATE'});}
  return {charges,posted};
}
export const ruleIds = Object.freeze({"Orphan invoice":"ORPHAN_INVOICE","Missing invoice":"MISSING_INVOICE","Currency mismatch":"CURRENCY_MISMATCH","Repeated charge":"REPEATED_CHARGE","Amount mismatch":"AMOUNT_MISMATCH"});
export function reconcile({charges,posted}) {
  if(!Array.isArray(charges)||!Array.isArray(posted)) throw Error('Expected charges and posted arrays');
  const chargeMap=new Map(),invoiceIds=new Set(),byCharge=new Map(),findings=[];
  const add=(charge,rule,expected,actual,detail,currency)=>findings.push({charge,rule,expected,actual,detail,currency,ruleId:ruleIds[rule]});
  const money=x=>Number.isSafeInteger(x)&&x>=0&&x<=1e10;
  const validCurrency=x=>typeof x==='string'&&/^[A-Z]{3}$/.test(x);
  for(const c of charges){
    if(!c.id||chargeMap.has(c.id)||!money(c.expected)||!validCurrency(c.currency)) throw Error('Invalid or duplicate charge: '+c.id);
    chargeMap.set(c.id,c);
  }
  for(const p of posted){
    if(!p.id||invoiceIds.has(p.id)||!money(p.amount)||!validCurrency(p.currency)) throw Error('Invalid or duplicate invoice ID: '+p.id);
    invoiceIds.add(p.id);
    if(!chargeMap.has(p.charge)){add(p.charge,'Orphan invoice',null,p.amount,p.id,p.currency);continue;}
    if(!byCharge.has(p.charge)) byCharge.set(p.charge,[]);
    byCharge.get(p.charge).push(p);
  }
  const totals={};
  for(const c of charges){
    const rows=byCharge.get(c.id)||[];
    if(!rows.length){add(c.id,'Missing invoice',c.expected,0,'No posted invoice refers to this charge',c.currency);continue;}
    const same=rows.filter(r=>r.currency===c.currency);
    if(same.length!==rows.length){add(c.id,'Currency mismatch',c.expected,null,rows.map(r=>r.id+' '+r.currency).join(', '),c.currency);continue;}
    const actual=same.reduce((s,r)=>s+r.amount,0);
    if(!Number.isSafeInteger(actual)) throw Error('Amount overflow');
    if(rows.length>1)add(c.id,'Repeated charge',c.expected,actual,rows.map(r=>r.id).join(', '),c.currency);
    else if(actual!==c.expected)add(c.id,'Amount mismatch',c.expected,actual,rows[0].id,c.currency);
  }
  for(const c of charges){totals[c.currency]??={expected:0,posted:0};totals[c.currency].expected+=c.expected;}
  for(const p of posted){totals[p.currency]??={expected:0,posted:0};totals[p.currency].posted+=p.amount;}
  for(const t of Object.values(totals)) if(!Number.isSafeInteger(t.expected)||!Number.isSafeInteger(t.posted)) throw Error('Total overflow');
  return {charges:charges.length,invoices:posted.length,findings,totals};
}
export function verifyManifest(expected,actual){
  const ids=actual.map(x=>x.id), set=new Set(ids), expectedSet=new Set(expected);
  const missing=expected.filter(x=>!set.has(x)), unexpected=ids.filter(x=>!expectedSet.has(x));
  return {passed:missing.length===0&&unexpected.length===0&&set.size===ids.length&&expectedSet.size===expected.length,missing,unexpected,duplicates:ids.length-set.size};
}
