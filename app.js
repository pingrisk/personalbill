(function () {
  "use strict";
  var KEY = "yingping-cashflow-v1";
  var pad = function(n){ return String(n).padStart(2,"0"); };
  var localDate = function(d){ return d.getFullYear()+"-"+pad(d.getMonth()+1)+"-"+pad(d.getDate()); };
  var monthKey = function(d){ return d.getFullYear()+"-"+pad(d.getMonth()+1); };
  var money = function(n){ return new Intl.NumberFormat("zh-TW",{style:"currency",currency:"TWD",maximumFractionDigits:0}).format(Math.round(n||0)); };
  var uid = function(){ return Date.now().toString(36)+Math.random().toString(36).slice(2,7); };
  var defaults = function(){ return {
    cash:0, emergencyFund:0, emergencyTarget:10000, livingBudget:0, utilityBudget:0,
    fixed:[], records:[]
  }; };
  var load = function(){ try { var v=JSON.parse(localStorage.getItem(KEY)); return v&&v.fixed&&v.records?v:defaults(); } catch(e){ return defaults(); } };
  var state=load(), selectedMonth=monthKey(new Date()), calendarMonth=new Date(new Date().getFullYear(),new Date().getMonth(),1);
  var $=function(id){return document.getElementById(id);};
  var save=function(){localStorage.setItem(KEY,JSON.stringify(state));render();if(window.CashflowCloud)window.CashflowCloud.save(state);};
  var amountFor=function(item,m){return item.special&&item.special[m]!=null?Number(item.special[m]):Number(item.amount);};
  var monthRecords=function(m){return state.records.filter(function(r){return r.date.slice(0,7)===m;});};
  var dueItems=function(m){return state.fixed.filter(function(x){return x.type==="expense";}).map(function(x){return Object.assign({},x,{effectiveAmount:amountFor(x,m)});});};
  var model=window.PersonalBillForecast;
  var billData=function(m){return model.billsFor(state,m,localDate(new Date())).bills;};
  var billFor=function(x,m){return billData(m).find(function(b){return b.id===x.id;});};
  var paidAmount=function(x,m){var b=billFor(x,m);return b?Math.min(b.total,b.paid):0;};
  var leftFor=function(x,m){var b=billFor(x,m);return b?b.left:0;};
  var safeData=function(m){
    var rec=monthRecords(m).filter(function(r){return model.posted(r,localDate(new Date()));}), income=rec.filter(function(r){return r.type==="income";}).reduce(function(a,r){return a+Number(r.amount);},0);
    var expense=rec.filter(function(r){return r.type==="expense";}).reduce(function(a,r){return a+Number(r.amount);},0);
    var unpaid=billData(m).reduce(function(n,b){return n+b.left;},0);
    var flexibleSpent=rec.filter(function(r){return r.type==="expense"&&(r.category==="生活費"||r.category==="水電共同");}).reduce(function(a,r){return a+Number(r.amount);},0);
    var flexibleCap=Number(state.livingBudget)+Number(state.utilityBudget);
    var currentCash=model.actualCash(state,localDate(new Date()));
    var base=currentCash-unpaid-Math.max(0,flexibleCap-flexibleSpent);
    return {income:income,expense:expense,unpaid:unpaid,safe:Math.max(0,base),gap:Math.max(0,-base),flexibleSpent:flexibleSpent};
  };
  function render(){
    var now=new Date(), m=selectedMonth, sd=safeData(m), daysLeft=Math.max(1,new Date(now.getFullYear(),now.getMonth()+1,0).getDate()-now.getDate()+1);
    $("todayLabel").textContent=new Intl.DateTimeFormat("zh-TW",{dateStyle:"full"}).format(now);
    var projected=model.forecast(state,localDate(now)), next=projected.upcoming;
    $("cashNow").textContent=money(projected.open);
    $("safeMonth").textContent=money(sd.safe);
    $("safeToday").textContent=money(Math.min(Math.floor(sd.safe/daysLeft),projected.safeWeek));
    $("safeWeek").textContent=money(projected.safeWeek);
    $("fundStatus").textContent=money(state.emergencyFund)+" / "+money(state.emergencyTarget); $("fundBar").style.width=Math.min(100,state.emergencyFund/state.emergencyTarget*100)+"%";
    $("nextDue").textContent=next?((next.overdue?"已到期｜":shortDate(next.date)+"｜")+next.name):"近期無待繳固定款";
    $("nextDueMeta").textContent=next?("尚需 "+money(next.left)+(next.sameDay>1?"，同日另有待繳款":"")+(next.gap?"；當天預估差 "+money(next.gap):"；預估可足額")):"";
    renderForecast(projected);
    renderBudgets(m); renderRecords(); renderFixed(); renderCalendar();
    var totalFixed=dueItems(m).reduce(function(a,x){return a+x.effectiveAmount;},0)+Number(state.livingBudget)+Number(state.utilityBudget);
    var salary=state.fixed.filter(function(x){return x.type==="income";}).reduce(function(a,x){return a+amountFor(x,m);},0);
    $("cashflowHealth").textContent="本月固定支出與生活上限合計 "+money(totalFixed)+"，相較固定收入 "+money(salary)+"，每月基礎缺口約 "+money(Math.max(0,totalFixed-salary))+"。安全可花已先保留未繳款與生活／共同支出預算。";
  }
  function shortDate(date){return Number(date.slice(5,7))+"/"+Number(date.slice(-2));}
  function renderForecast(result){
    var gap=result.firstGap, next=result.upcoming;
    $("forecastHeadline").textContent=gap ? (shortDate(gap.date)+" 預估差 "+money(gap.gap)+"，建議先不安排額外支出。") :
      (next?"七天內未見缺口；扣掉預留支出後，最多可花 "+money(result.safeWeek)+"。":"依目前已記錄的收支，未來七天可花 "+money(result.safeWeek)+"。");
    var list=$("forecastDays"); list.textContent="";
    result.days.forEach(function(d){
      var li=document.createElement("li");
      li.textContent=shortDate(d.date)+"｜帳單 "+money(d.billTotal)+"／其他支出及預留 "+money(d.outTotal+d.reserve)+
        "／確定日期收入 "+money(d.confirmed)+"／日末 "+money(d.close)+(d.gap?"（入帳前預估差 "+money(d.gap)+"）":"");
      list.appendChild(li);
    });
    $("forecastPending").textContent=result.pendingTotal?"另有 "+money(result.pendingTotal)+" 尚不能列入試算。":"只依已記帳及有確定入帳日期的資料估算。";
    $("forecastUnmatched").hidden=!result.uncertain;
    $("forecastUnmatched").textContent=result.uncertain?"有 "+result.uncertain+" 筆固定還款無法可靠對應帳單，暫未從待繳金額抵扣；可回原紀錄選「對應固定款」。":"";
  }
  function renderBudgets(m){
    var rec=monthRecords(m).filter(function(r){return model.posted(r,localDate(new Date()));}), items=[{name:"生活費",cap:Number(state.livingBudget)},{name:"水電共同",cap:Number(state.utilityBudget)}];
    dueItems(m).forEach(function(x){items.push({name:x.name,cap:x.effectiveAmount,fixedId:x.id});});
    $("budgetList").innerHTML=""; items.forEach(function(x){var spent=x.fixedId?paidAmount({id:x.fixedId},m):rec.filter(function(r){return r.category===x.name;}).reduce(function(a,r){return a+Number(r.amount);},0),remain=Math.max(0,x.cap-spent),el=document.createElement("article");el.className="card budget-row";el.innerHTML="<header><div><strong>"+escapeHtml(x.name)+"</strong><small>預算 "+money(x.cap)+"</small></div><strong>剩 "+money(remain)+"</strong></header><div class=\"bar\"><i style=\"width:"+(x.cap>0?Math.min(100,spent/x.cap*100):0)+"%\"></i></div>";$("budgetList").appendChild(el);});
  }
  function escapeHtml(v){var d=document.createElement("div");d.textContent=v;return d.innerHTML;}
  function renderRecords(){var list=$("recordList"),rec=state.records.slice().sort(function(a,b){return b.date.localeCompare(a.date);});list.innerHTML="";if(!rec.length){list.innerHTML="<div class=\"card muted\">尚無手動收支紀錄。固定款請到「固定款與資料」管理。</div>";return;}rec.forEach(function(r){var el=document.createElement("div");el.className="record";el.innerHTML="<div class=\"record-main\"><strong>"+escapeHtml(r.name)+"</strong><small>"+r.date+" · "+escapeHtml(r.category||"其他")+(r.status==="confirmed"?" · 尚未入帳":r.date>localDate(new Date())?" · 未到日期":"")+"</small></div><div class=\"record-actions\"><span class=\"amount "+r.type+"\">"+(r.type==="income"?"+":"−")+money(r.amount)+"</span><button class=\"icon edit-record\" data-id=\""+r.id+"\" aria-label=\"編輯\">✎</button><button class=\"icon delete-record\" data-id=\""+r.id+"\" aria-label=\"刪除\">×</button></div>";list.appendChild(el);});}
  function renderFixed(){var list=$("fixedList");list.innerHTML="";state.fixed.forEach(function(x){var el=document.createElement("div");el.className="record";el.innerHTML="<div class=\"record-main\"><strong>每月 "+x.day+"日｜"+escapeHtml(x.name)+"</strong><small>"+escapeHtml(x.note||"")+"</small></div><div class=\"record-actions\"><span class=\"amount "+x.type+"\">"+money(x.amount)+"</span><button class=\"icon edit-fixed\" data-id=\""+x.id+"\">✎</button><button class=\"icon delete-fixed\" data-id=\""+x.id+"\">×</button></div>";list.appendChild(el);});}
  function renderCalendar(){var y=calendarMonth.getFullYear(),mo=calendarMonth.getMonth(),m=y+"-"+pad(mo+1),first=new Date(y,mo,1),start=new Date(y,mo,1-first.getDay()),names=["日","一","二","三","四","五","六"],grid=$("calendarGrid");grid.innerHTML="";names.forEach(function(n){var e=document.createElement("div");e.className="weekday";e.textContent=n;grid.appendChild(e);});for(var i=0;i<42;i++){var d=new Date(start);d.setDate(start.getDate()+i);var el=document.createElement("div");el.className="day"+(d.getMonth()!==mo?" other":"")+(localDate(d)===localDate(new Date())?" today":"");el.innerHTML="<b>"+d.getDate()+"</b>";dueItems(monthKey(d)).filter(function(x){return model.due(monthKey(d),x.day)===localDate(d);}).forEach(function(x){var c=document.createElement("span");c.className="due-chip";c.textContent=x.name+" "+money(x.effectiveAmount);el.appendChild(c);});grid.appendChild(el);}$("calendarTitle").textContent=y+"年 "+(mo+1)+"月";var due=$("dueList");due.innerHTML="";dueItems(m).sort(function(a,b){return a.day-b.day;}).forEach(function(x){var el=document.createElement("div"),left=leftFor(x,m),paid=left===0;el.className="record";el.innerHTML="<div class=\"record-main\"><strong>"+Number(model.due(m,x.day).slice(-2))+"日｜"+escapeHtml(x.name)+"</strong><small>"+(paid?"已記錄繳清":("剩 "+money(left)+(x.note?"｜"+escapeHtml(x.note):"")))+"</small></div><div class=\"record-actions\"><span class=\"amount\">"+money(x.effectiveAmount)+"</span>"+(paid?"":"<button class=\"ghost mark-paid\" data-id=\""+x.id+"\">登錄剩餘款</button>")+"</div>";due.appendChild(el);});}
  var categoryOptions=function(type){return type==="income"?["薪資","課費","接案","其他"]:["生活費","水電共同","固定還款","緊急預備金","其他"];};
  function refreshCategories(value){var select=$("recordCategory"),values=categoryOptions($("recordType").value);select.innerHTML="";values.forEach(function(v){var o=document.createElement("option");o.value=v;o.textContent=v;select.appendChild(o);});select.value=values.indexOf(value)>=0?value:values[0];}
  function refreshFixedLink(value){var label=$("recordFixedLinkLabel"),select=$("recordFixedLink"),show=$("recordType").value==="expense"&&$("recordCategory").value==="固定還款";label.hidden=!show;select.innerHTML='<option value="">請選擇固定款</option>';state.fixed.filter(function(x){return x.type==="expense";}).forEach(function(x){var o=document.createElement("option");o.value=x.id;o.textContent=x.name+"｜"+money(amountFor(x,$("recordDate").value.slice(0,7)||monthKey(new Date())));select.appendChild(o);});select.value=value||"";}
  function refreshIncomePlan(r){$("recordIncomePlanLabel").hidden=$("recordType").value!=="income";if(r)$("recordIncomePlan").checked=r.status==="confirmed";}
  function openRecord(r){r=r||{id:"",type:"expense",date:localDate(new Date()),name:"",amount:"",category:"生活費"};$("recordId").value=r.id;$("recordType").value=r.type;refreshCategories(r.category);$("recordDate").value=r.date;$("recordName").value=r.name;$("recordAmount").value=r.amount;refreshFixedLink(r.fixedId);refreshIncomePlan(r);$("recordDialogTitle").textContent=r.id?"修改收支":"新增收支";$("recordDialog").showModal();}
  function openFixed(x){x=x||{id:"",name:"",day:"",amount:"",note:"",debt:false};$("fixedId").value=x.id;$("fixedName").value=x.name;$("fixedDay").value=x.day;$("fixedAmount").value=x.amount;$("fixedNote").value=x.note||"";$("fixedDebt").checked=!!x.debt;$("fixedDialog").showModal();}
  document.addEventListener("click",function(e){var b=e.target.closest("button");if(!b)return;if(b.dataset.tab){document.querySelectorAll(".tabs button,.panel").forEach(function(x){x.classList.remove("active");});b.classList.add("active");$(b.dataset.tab).classList.add("active");}if(b.id==="addRecord")openRecord();if(b.id==="quickIncome")openRecord({id:"",type:"income",date:localDate(new Date()),name:"新收入",amount:"",category:"其他"});if(b.id==="addFixed")openFixed();if(b.classList.contains("close-dialog"))$("recordDialog").close();if(b.classList.contains("close-fixed"))$("fixedDialog").close();if(b.classList.contains("edit-record"))openRecord(state.records.find(function(r){return r.id===b.dataset.id;}));if(b.classList.contains("delete-record")&&confirm("確定刪除這筆紀錄？")){state.records=state.records.filter(function(r){return r.id!==b.dataset.id;});save();}if(b.classList.contains("edit-fixed"))openFixed(state.fixed.find(function(x){return x.id===b.dataset.id;}));if(b.classList.contains("delete-fixed")&&confirm("確定刪除這筆固定款？")){state.fixed=state.fixed.filter(function(x){return x.id!==b.dataset.id;});save();}if(b.classList.contains("mark-paid")){var x=state.fixed.find(function(v){return v.id===b.dataset.id;}),m=monthKey(calendarMonth),left=x?leftFor(x,m):0;if(left>0&&confirm("確定已付清 "+m+" 的「"+x.name+"」剩餘 "+money(left)+"？")){ state.records.push({id:uid(),fixedId:x.id,fixedMonth:m,type:"expense",date:localDate(new Date()),name:x.name,amount:left,category:"固定還款"});save();}}if(b.id==="prevMonth"){calendarMonth.setMonth(calendarMonth.getMonth()-1);renderCalendar();}if(b.id==="nextMonth"){calendarMonth.setMonth(calendarMonth.getMonth()+1);renderCalendar();}});
  $("recordForm").addEventListener("submit",function(e){e.preventDefault();var id=$("recordId").value||uid(),r={id:id,type:$("recordType").value,date:$("recordDate").value,name:$("recordName").value.trim(),amount:Number($("recordAmount").value),category:$("recordCategory").value},fixedId=$("recordFixedLink").value,idx=state.records.findIndex(function(x){return x.id===id;});if(r.type==="expense"&&r.category==="固定還款"&&fixedId){r.fixedId=fixedId;if(idx>=0&&state.records[idx].fixedId===fixedId&&state.records[idx].fixedMonth)r.fixedMonth=state.records[idx].fixedMonth;}if(r.type==="income"&&$("recordIncomePlan").checked)r.status="confirmed";if(idx>=0)state.records[idx]=r;else state.records.push(r);$("recordDialog").close();save();});
  $("fixedForm").addEventListener("submit",function(e){e.preventDefault();var id=$("fixedId").value||uid(),old=state.fixed.find(function(x){return x.id===id;}),x={id:id,name:$("fixedName").value.trim(),day:Number($("fixedDay").value),amount:Number($("fixedAmount").value),type:old?old.type:"expense",note:$("fixedNote").value.trim(),debt:$("fixedDebt").checked};if(old&&old.special)x.special=old.special;var idx=state.fixed.findIndex(function(v){return v.id===id;});if(idx>=0)state.fixed[idx]=x;else state.fixed.push(x);$("fixedDialog").close();save();});
  $("monthPicker").value=selectedMonth;$("monthPicker").addEventListener("change",function(){selectedMonth=this.value;render();});
  $("recordType").addEventListener("change",function(){refreshCategories();refreshFixedLink();refreshIncomePlan();});
  $("recordCategory").addEventListener("change",function(){refreshFixedLink();});
  $("recordDate").addEventListener("change",function(){refreshFixedLink($("recordFixedLink").value);});
  $("recordFixedLink").addEventListener("change",function(){var x=state.fixed.find(function(v){return v.id===$("recordFixedLink").value;});if(!x)return;$("recordName").value=x.name;$("recordAmount").value=amountFor(x,$("recordDate").value.slice(0,7)||monthKey(new Date()));});
  $("allocationForm").addEventListener("submit",function(e){e.preventDefault();var remaining=Number($("newIncomeAmount").value),sd=safeData(selectedMonth),steps=[],overdue=billData(selectedMonth).filter(function(x){return x.date<localDate(new Date());}).reduce(function(a,x){return a+x.left;},0);function take(label,need,note){var v=Math.min(remaining,Math.max(0,need));if(v>0){steps.push({label:label,value:v,note:note});remaining-=v;}}take("避免逾期",overdue,"先補已到期但尚未記錄付款的固定款");take("補本月現金流缺口",sd.gap,"讓固定支出與基本生活費不再赤字");take("建立緊急預備金",state.emergencyTarget-state.emergencyFund,"依設定的預備金目標補足");if(remaining>0)steps.push({label:"優先處理高利債或保留",value:remaining,note:"提前還款前先向債權人確認當日清償金額、利率與違約金"});var box=$("allocationResult");box.innerHTML="<h2>建議分配 "+money(Number($("newIncomeAmount").value))+"</h2>";if(!steps.length)box.innerHTML+="<p>請輸入大於 0 的金額。</p>";steps.forEach(function(s,i){box.innerHTML+="<div class=\"allocation-step\"><strong>"+(i+1)+". "+escapeHtml(s.label)+"｜"+money(s.value)+"</strong><small>"+escapeHtml(s.note)+"</small></div>";});});
  $("exportData").addEventListener("click",function(){var blob=new Blob([JSON.stringify(state,null,2)],{type:"application/json"}),a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download="現金流控制台備份-"+localDate(new Date())+".json";a.click();URL.revokeObjectURL(a.href);});
  $("importData").addEventListener("change",function(){var file=this.files[0];if(!file)return;var reader=new FileReader();reader.onload=function(){try{var v=JSON.parse(reader.result);if(!v.fixed||!v.records)throw new Error();state=v;save();alert("匯入完成");}catch(e){alert("無法匯入：檔案格式不正確");}};reader.readAsText(file);});
  $("resetData").addEventListener("click",function(){if(confirm("確定重設？目前資料會被預設值取代，建議先匯出備份。")){state=defaults();save();}});
  window.CashflowApp={
    getState:function(){return JSON.parse(JSON.stringify(state));},
    applyCloudState:function(value){state=value;localStorage.setItem(KEY,JSON.stringify(state));render();}
  };
  if(window.CashflowCloud){
    window.CashflowCloud.onData(function(value){window.CashflowApp.applyCloudState(value);});
    window.CashflowCloud.onStatus(function(info){
      $("syncStatus").textContent=info.text;
      $("syncStatus").dataset.mode=info.mode;
      $("cloudLogin").hidden=!!info.user;
      $("cloudLogout").hidden=!info.user;
      $("storageDescription").textContent=info.user?"資料已透過你的 Google 帳號跨裝置同步；本工具不連接銀行。":"尚未登入時，資料只保存在這台裝置的瀏覽器；本工具不連接銀行。";
    });
    $("cloudLogin").addEventListener("click",function(){window.CashflowCloud.login();});
    $("cloudLogout").addEventListener("click",function(){window.CashflowCloud.logout();});
    window.CashflowCloud.init();
  }
  render();
})();
