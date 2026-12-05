(function(root){
"use strict";
const validDate = d => typeof d==="string" && /^\d{4}-\d{2}-\d{2}$/.test(d);
const amount = n => Number.isFinite(Number(n)) ? Math.max(0,Math.round(Number(n))) : 0;
const signed = n => Number.isFinite(Number(n)) ? Math.round(Number(n)) : 0;
const shift = (d,n) => {const x=new Date(d+"T00:00:00Z");x.setUTCDate(x.getUTCDate()+n);return x.toISOString().slice(0,10);};
const end = m => new Date(Date.UTC(+m.slice(0,4),+m.slice(5,7),0)).toISOString().slice(0,10);
const due = (m,d) => m+"-"+String(Math.min(Math.max(1,amount(d)),+end(m).slice(-2))).padStart(2,"0");
const budgetItem = r => r.type==="expense" && ["生活費","水電共同"].includes(r.category);
const posted = (r,asOf) => validDate(r.date) && r.date<=asOf && r.status!=="confirmed" && r.status!=="pending";
const billRecords = (records,m) => records.filter(r=>r.type==="expense" && (r.fixedId || r.category==="固定還款") && (r.fixedMonth || r.date.slice(0,7))===m);
const name = v => String(v||"").trim().toLowerCase().replace(/[\s_\-－—｜|()（）]/g,"");
const sum = (arr,fn) => arr.reduce((n,r)=>n+fn(r),0);
const totalFor = (x,m) => amount(x.special && x.special[m]!=null ? x.special[m] : x.amount);
function billsFor(state,m,asOf) {
  const bills=(state.fixed||[]).filter(x=>x.type==="expense").map(x=>({...x,
    month:m,date:due(m,x.day),total:totalFor(x,m),paid:0,left:0
  }));
  const byId=new Map(bills.map(b=>[b.id,b]));
  const seen=new Set(); let uncertain=0;
  for(const r of billRecords((state.records||[]).filter(x=>posted(x,asOf)),m)){
    if(r.id && seen.has(r.id))continue;
    if(r.id)seen.add(r.id);
    const k=name(r.name);
    const matches=r.fixedId ? [byId.get(r.fixedId)].filter(Boolean) :
      k && !["貸款","信貸","信用卡","固定還款"].includes(k) ? bills.filter(b=>name(b.name)===k) : [];
    if(matches.length===1) matches[0].paid+=amount(r.amount);
    else uncertain++;
  }
  bills.forEach(b=>{b.left=Math.max(0,b.total-b.paid);});
  return {bills,uncertain};
}
function actualCash(state,asOf){
  return signed(state.cash)+sum((state.records||[]).filter(r=>posted(r,asOf)),r=>r.type==="income"?amount(r.amount):r.type==="expense"?-amount(r.amount):0);
}
function forecast(state,asOf) {
  const month=asOf.slice(0,7), nextMonth=shift(end(month),1).slice(0,7);
  const records=state.records||[], open=actualCash(state,asOf);
  const {bills:current,uncertain}=billsFor(state,month,asOf);
  const {bills:next,uncertain:nextUncertain}=billsFor(state,nextMonth,asOf);
  const horizon=Array.from({length:7},(_,i)=>shift(asOf,i));
  const currentBills=current.filter(b=>b.left>0).map(b=>({...b,schedule:b.date<asOf?asOf:b.date,overdue:b.date<asOf}));
  const upcoming=currentBills.concat(next.filter(b=>b.left>0).map(b=>({...b,schedule:b.date,overdue:false}))).sort((a,b)=>a.schedule.localeCompare(b.schedule)||a.date.localeCompare(b.date));
  const first=upcoming[0];
  const last=first && first.schedule>horizon[6] ? first.schedule : horizon[6];
  const entries=new Map();
  const pendingIncome=records.filter(r=>r.type==="income" && validDate(r.date) &&
    ((r.date>asOf && r.status!=="confirmed") || r.status==="pending" || (r.status==="confirmed" && r.date<asOf)));
  function add(date,k,item){if(date<asOf || date>last)return; if(!entries.has(date))entries.set(date,{bills:[],out:[],confirmed:[],pending:[]});entries.get(date)[k].push(item);}
  for(const b of upcoming) add(b.schedule,"bills",b);
  const paidByPlan=new Map();
  for(const r of [...records].sort((a,b)=>String(a.date).localeCompare(String(b.date)))){
    if(!validDate(r.date))continue;
    if(r.type==="income" && r.status==="confirmed" && r.date>=asOf) add(r.date,"confirmed",r);
    if(r.type!=="expense" || r.date<=asOf || r.date>last) continue;
    const m=r.fixedMonth||r.date.slice(0,7), b=r.fixedId && upcoming.find(x=>x.id===r.fixedId && x.month===m);
    if(!b){add(r.date,"out",r);continue;}
    // The same bill money appears once. Proposed payments before the due day
    // move that portion earlier; after-due plans do not defer the obligation.
    const p=paidByPlan.get(b)||0, taken=Math.min(Math.max(0,b.left-p),amount(r.amount));
    paidByPlan.set(b,p+taken);
    if(r.date<b.schedule && taken){
      b.earlier=(b.earlier||0)+taken;
      add(r.date,"out",{...r,amount:taken});
    }
    if(amount(r.amount)>taken) add(r.date,"out",{...r,amount:amount(r.amount)-taken});
  }
  pendingIncome.forEach(r=>add(r.date<asOf?asOf:r.date,"pending",r));
  const remainingBudget=new Map();
  const flexCap=amount(state.livingBudget)+amount(state.utilityBudget);
  const sequence=[]; let balance=open;
  for(let date=asOf;date<=last;date=shift(date,1)){
    const m=date.slice(0,7), e=entries.get(date)||{bills:[],out:[],confirmed:[],pending:[]};
    if(!remainingBudget.has(m)){
      const prior=sum(records.filter(r=>posted(r,asOf)&&r.date.slice(0,7)===m&&budgetItem(r)),r=>amount(r.amount));
      // Hold only the unspent budget. Dated planned essential expenses are
      // already reserved separately, so remove them from the spread budget.
      const future=sum(records.filter(r=>validDate(r.date)&&r.date>asOf&&r.date<=last&&r.date.slice(0,7)===m&&budgetItem(r)),r=>amount(r.amount));
      const days=+end(m).slice(-2)-(m===month?+asOf.slice(-2):1)+1;
      remainingBudget.set(m,{left:Math.max(0,flexCap-prior-future),days});
    }
    const budget=remainingBudget.get(m), reserve=Math.ceil(budget.left/budget.days);
    budget.days--;budget.left-=reserve;
    const billTotal=sum(e.bills,b=>Math.max(0,b.left-(b.earlier||0)));
    const outTotal=sum(e.out,r=>amount(r.amount)), confirmed=sum(e.confirmed,r=>amount(r.amount)), pending=sum(e.pending,r=>amount(r.amount));
    const beforeIncome=balance-reserve-billTotal-outTotal, close=beforeIncome+confirmed;
    sequence.push({date,billTotal,outTotal,reserve,confirmed,pending,beforeIncome,close,gap:Math.max(0,-beforeIncome)});
    balance=close;
  }
  const days=sequence.slice(0,7), firstGap=days.find(x=>x.gap>0), lowest=Math.min(open,...days.map(x=>x.beforeIncome));
  const nextDay=first && sequence.find(d=>d.date===first.schedule);
  return {open,days,safeWeek:Math.max(0,lowest),firstGap,
    upcoming:first?{...first,sameDay:upcoming.filter(b=>b.schedule===first.schedule).length,gap:nextDay.gap,dayDue:nextDay.billTotal}:null,
    uncertain:uncertain+nextUncertain, pendingTotal:sum(days,d=>d.pending)};
}
const api={actualCash,billsFor,forecast,posted,due};
if(typeof module!=="undefined")module.exports=api;else root.PersonalBillForecast=api;
})(typeof globalThis==="undefined"?window:globalThis);
