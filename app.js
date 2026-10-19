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
  var fixedKey=function(v){return String(v||"").toLowerCase().replace(/信用卡(分期|費)/g,"信用卡").replace(/[\s_\-－—｜|()（）]/g,"");};
  var matchedFixedIds=function(m){
    var items=dueItems(m), records=monthRecords(m).filter(function(r){return r.type==="expense"&&r.category==="固定還款";}), matched={};
    records.forEach(function(r){if(r.fixedId&&items.some(function(x){return x.id===r.fixedId;}))matched[r.fixedId]=true;});
    records.filter(function(r){return !r.fixedId;}).forEach(function(r){
      var key=fixedKey(r.name), candidates=items.filter(function(x){return !matched[x.id];});
      var exact=candidates.find(function(x){var xKey=fixedKey(x.name);return key===xKey||key.indexOf(xKey)>=0||xKey.indexOf(key)>=0;});
      if(exact&&key!=="貸款"){matched[exact.id]=true;return;}
      var amountMatches=candidates.filter(function(x){return amountFor(x,m)===Number(r.amount);});
      if(amountMatches.length===1){matched[amountMatches[0].id]=true;return;}
      if(/貸款|信貸/.test(key)){
        var loans=candidates.filter(function(x){return /貸款|信貸/.test(fixedKey(x.name));}), target=Number(r.amount), found=null;
        (function search(i,sum,picked){if(found||sum>target)return;if(i===loans.length){if(sum===target&&picked.length)found=picked.slice();return;}search(i+1,sum,picked);picked.push(loans[i]);search(i+1,sum+amountFor(loans[i],m),picked);picked.pop();})(0,0,[]);
        if(found)found.forEach(function(x){matched[x.id]=true;});
      }
    });
    return matched;
  };
  var paidFor=function(item,m){return !!matchedFixedIds(m)[item.id];};
  var safeData=function(m){
    var rec=monthRecords(m), income=rec.filter(function(r){return r.type==="income";}).reduce(function(a,r){return a+Number(r.amount);},0);
    var expense=rec.filter(function(r){return r.type==="expense";}).reduce(function(a,r){return a+Number(r.amount);},0);
    var unpaid=dueItems(m).filter(function(x){return !paidFor(x,m);}).reduce(function(a,x){return a+x.effectiveAmount;},0);
    var flexibleSpent=rec.filter(function(r){return r.type==="expense"&&(r.category==="生活費"||r.category==="水電共同");}).reduce(function(a,r){return a+Number(r.amount);},0);
    var flexibleCap=Number(state.livingBudget)+Number(state.utilityBudget);
    var currentCash=Number(state.cash)+state.records.filter(function(r){return r.type==="income";}).reduce(function(a,r){return a+Number(r.amount);},0)-state.records.filter(function(r){return r.type==="expense";}).reduce(function(a,r){return a+Number(r.amount);},0);
    var base=currentCash-unpaid-Math.max(0,flexibleCap-flexibleSpent);
    return {income:income,expense:expense,unpaid:unpaid,safe:Math.max(0,base),gap:Math.max(0,-base),flexibleSpent:flexibleSpent};
  };
  function render(){
    var now=new Date(), m=selectedMonth, sd=safeData(m), daysLeft=Math.max(1,new Date(now.getFullYear(),now.getMonth()+1,0).getDate()-now.getDate()+1);
    $("todayLabel").textContent=new Intl.DateTimeFormat("zh-TW",{dateStyle:"full"}).format(now);
    $("cashNow").textContent=money(Number(state.cash)+state.records.filter(function(r){return r.type==="income";}).reduce(function(a,r){return a+Number(r.amount);},0)-state.records.filter(function(r){return r.type==="expense";}).reduce(function(a,r){return a+Number(r.amount);},0)); $("safeMonth").textContent=money(sd.safe); $("safeToday").textContent=money(sd.safe/daysLeft); $("safeWeek").textContent=money(sd.safe*Math.min(7,daysLeft)/daysLeft);
    $("fundStatus").textContent=money(state.emergencyFund)+" / "+money(state.emergencyTarget); $("fundBar").style.width=Math.min(100,state.emergencyFund/state.emergencyTarget*100)+"%";
    var upcoming=dueItems(monthKey(now)).filter(function(x){return !paidFor(x,monthKey(now))&&x.day>=now.getDate();}).sort(function(a,b){return a.day-b.day;})[0];
    $("nextDue").textContent=upcoming?upcoming.day+"日 "+upcoming.name:"本月固定款已處理"; $("nextDueMeta").textContent=upcoming?money(upcoming.effectiveAmount):"";
    renderBudgets(m); renderRecords(); renderFixed(); renderCalendar();
    var totalFixed=dueItems(m).reduce(function(a,x){return a+x.effectiveAmount;},0)+Number(state.livingBudget)+Number(state.utilityBudget);
    var salary=state.fixed.filter(function(x){return x.type==="income";}).reduce(function(a,x){return a+amountFor(x,m);},0);
    $("cashflowHealth").textContent="本月固定支出與生活上限合計 "+money(totalFixed)+"，相較固定收入 "+money(salary)+"，每月基礎缺口約 "+money(Math.max(0,totalFixed-salary))+"。安全可花已先保留未繳款與生活／共同支出預算。";
  }
  function renderBudgets(m){
    var rec=monthRecords(m), items=[{name:"生活費",cap:Number(state.livingBudget)},{name:"水電共同",cap:Number(state.utilityBudget)}];
    dueItems(m).forEach(function(x){items.push({name:x.name,cap:x.effectiveAmount,fixedId:x.id});});
    $("budgetList").innerHTML=""; items.forEach(function(x){var spent=x.fixedId?(paidFor({id:x.fixedId},m)?x.cap:0):rec.filter(function(r){return r.category===x.name;}).reduce(function(a,r){return a+Number(r.amount);},0),remain=Math.max(0,x.cap-spent),el=document.createElement("article");el.className="card budget-row";el.innerHTML="<header><div><strong>"+escapeHtml(x.name)+"</strong><small>預算 "+money(x.cap)+"</small></div><strong>剩 "+money(remain)+"</strong></header><div class=\"bar\"><i style=\"width:"+Math.min(100,spent/x.cap*100)+"%\"></i></div>";$("budgetList").appendChild(el);});
  }
  function escapeHtml(v){var d=document.createElement("div");d.textContent=v;return d.innerHTML;}
  function renderRecords(){var list=$("recordList"),rec=state.records.slice().sort(function(a,b){return b.date.localeCompare(a.date);});list.innerHTML="";if(!rec.length){list.innerHTML="<div class=\"card muted\">尚無手動收支紀錄。固定款請到「固定款與資料」管理。</div>";return;}rec.forEach(function(r){var el=document.createElement("div");el.className="record";el.innerHTML="<div class=\"record-main\"><strong>"+escapeHtml(r.name)+"</strong><small>"+r.date+" · "+escapeHtml(r.category||"其他")+"</small></div><div class=\"record-actions\"><span class=\"amount "+r.type+"\">"+(r.type==="income"?"+":"−")+money(r.amount)+"</span><button class=\"icon edit-record\" data-id=\""+r.id+"\" aria-label=\"編輯\">✎</button><button class=\"icon delete-record\" data-id=\""+r.id+"\" aria-label=\"刪除\">×</button></div>";list.appendChild(el);});}
  function renderFixed(){var list=$("fixedList");list.innerHTML="";state.fixed.forEach(function(x){var el=document.createElement("div");el.className="record";el.innerHTML="<div class=\"record-main\"><strong>每月 "+x.day+"日｜"+escapeHtml(x.name)+"</strong><small>"+escapeHtml(x.note||"")+"</small></div><div class=\"record-actions\"><span class=\"amount "+x.type+"\">"+money(x.amount)+"</span><button class=\"icon edit-fixed\" data-id=\""+x.id+"\">✎</button><button class=\"icon delete-fixed\" data-id=\""+x.id+"\">×</button></div>";list.appendChild(el);});}
  function renderCalendar(){var y=calendarMonth.getFullYear(),mo=calendarMonth.getMonth(),m=y+"-"+pad(mo+1),first=new Date(y,mo,1),start=new Date(y,mo,1-first.getDay()),names=["日","一","二","三","四","五","六"],grid=$("calendarGrid");grid.innerHTML="";names.forEach(function(n){var e=document.createElement("div");e.className="weekday";e.textContent=n;grid.appendChild(e);});for(var i=0;i<42;i++){var d=new Date(start);d.setDate(start.getDate()+i);var el=document.createElement("div");el.className="day"+(d.getMonth()!==mo?" other":"")+(localDate(d)===localDate(new Date())?" today":"");el.innerHTML="<b>"+d.getDate()+"</b>";dueItems(monthKey(d)).filter(function(x){return x.day===d.getDate();}).forEach(function(x){var c=document.createElement("span");c.className="due-chip";c.textContent=x.name+" "+money(x.effectiveAmount);el.appendChild(c);});grid.appendChild(el);}$("calendarTitle").textContent=y+"年 "+(mo+1)+"月";var due=$("dueList");due.innerHTML="";dueItems(m).sort(function(a,b){return a.day-b.day;}).forEach(function(x){var el=document.createElement("div"),paid=paidFor(x,m);el.className="record";el.innerHTML="<div class=\"record-main\"><strong>"+x.day+"日｜"+escapeHtml(x.name)+"</strong><small>"+(paid?"已記錄付款":escapeHtml(x.note||"待付款"))+"</small></div><div class=\"record-actions\"><span class=\"amount\">"+money(x.effectiveAmount)+"</span>"+(paid?"":"<button class=\"ghost mark-paid\" data-id=\""+x.id+"\">記為已繳</button>")+"</div>";due.appendChild(el);});}
  var categoryOptions=function(type){return type==="income"?["薪資","課費","接案","其他"]:["生活費","水電共同","固定還款","緊急預備金","其他"];};
  function refreshCategories(value){var select=$("recordCategory"),values=categoryOptions($("recordType").value);select.innerHTML="";values.forEach(function(v){var o=document.createElement("option");o.value=v;o.textContent=v;select.appendChild(o);});select.value=values.indexOf(value)>=0?value:values[0];}
  function refreshFixedLink(value){var label=$("recordFixedLinkLabel"),select=$("recordFixedLink"),show=$("recordType").value==="expense"&&$("recordCategory").value==="固定還款";label.hidden=!show;select.innerHTML='<option value="">請選擇固定款</option>';state.fixed.filter(function(x){return x.type==="expense";}).forEach(function(x){var o=document.createElement("option");o.value=x.id;o.textContent=x.name+"｜"+money(amountFor(x,$("recordDate").value.slice(0,7)||monthKey(new Date())));select.appendChild(o);});select.value=value||"";}
  function openRecord(r){r=r||{id:"",type:"expense",date:localDate(new Date()),name:"",amount:"",category:"生活費"};$("recordId").value=r.id;$("recordType").value=r.type;refreshCategories(r.category);$("recordDate").value=r.date;$("recordName").value=r.name;$("recordAmount").value=r.amount;refreshFixedLink(r.fixedId);$("recordDialogTitle").textContent=r.id?"修改收支":"新增收支";$("recordDialog").showModal();}
  function openFixed(x){x=x||{id:"",name:"",day:"",amount:"",note:"",debt:false};$("fixedId").value=x.id;$("fixedName").value=x.name;$("fixedDay").value=x.day;$("fixedAmount").value=x.amount;$("fixedNote").value=x.note||"";$("fixedDebt").checked=!!x.debt;$("fixedDialog").showModal();}
  document.addEventListener("click",function(e){var b=e.target.closest("button");if(!b)return;if(b.dataset.tab){document.querySelectorAll(".tabs button,.panel").forEach(function(x){x.classList.remove("active");});b.classList.add("active");$(b.dataset.tab).classList.add("active");}if(b.id==="addRecord")openRecord();if(b.id==="quickIncome")openRecord({id:"",type:"income",date:localDate(new Date()),name:"新收入",amount:"",category:"其他"});if(b.id==="addFixed")openFixed();if(b.classList.contains("close-dialog"))$("recordDialog").close();if(b.classList.contains("close-fixed"))$("fixedDialog").close();if(b.classList.contains("edit-record"))openRecord(state.records.find(function(r){return r.id===b.dataset.id;}));if(b.classList.contains("delete-record")&&confirm("確定刪除這筆紀錄？")){state.records=state.records.filter(function(r){return r.id!==b.dataset.id;});save();}if(b.classList.contains("edit-fixed"))openFixed(state.fixed.find(function(x){return x.id===b.dataset.id;}));if(b.classList.contains("delete-fixed")&&confirm("確定刪除這筆固定款？")){state.fixed=state.fixed.filter(function(x){return x.id!==b.dataset.id;});save();}if(b.classList.contains("mark-paid")){var x=state.fixed.find(function(v){return v.id===b.dataset.id;}),m=monthKey(calendarMonth);state.records.push({id:uid(),fixedId:x.id,type:"expense",date:m+"-"+pad(Math.min(x.day,new Date(calendarMonth.getFullYear(),calendarMonth.getMonth()+1,0).getDate())),name:x.name,amount:amountFor(x,m),category:"固定還款"});save();}if(b.id==="prevMonth"){calendarMonth.setMonth(calendarMonth.getMonth()-1);renderCalendar();}if(b.id==="nextMonth"){calendarMonth.setMonth(calendarMonth.getMonth()+1);renderCalendar();}});
  $("recordForm").addEventListener("submit",function(e){e.preventDefault();var id=$("recordId").value||uid(),r={id:id,type:$("recordType").value,date:$("recordDate").value,name:$("recordName").value.trim(),amount:Number($("recordAmount").value),category:$("recordCategory").value},fixedId=$("recordFixedLink").value,idx=state.records.findIndex(function(x){return x.id===id;});if(r.type==="expense"&&r.category==="固定還款"&&fixedId)r.fixedId=fixedId;if(idx>=0)state.records[idx]=r;else state.records.push(r);$("recordDialog").close();save();});
  $("fixedForm").addEventListener("submit",function(e){e.preventDefault();var id=$("fixedId").value||uid(),old=state.fixed.find(function(x){return x.id===id;}),x={id:id,name:$("fixedName").value.trim(),day:Number($("fixedDay").value),amount:Number($("fixedAmount").value),type:old?old.type:"expense",note:$("fixedNote").value.trim(),debt:$("fixedDebt").checked};if(old&&old.special)x.special=old.special;var idx=state.fixed.findIndex(function(v){return v.id===id;});if(idx>=0)state.fixed[idx]=x;else state.fixed.push(x);$("fixedDialog").close();save();});
  $("monthPicker").value=selectedMonth;$("monthPicker").addEventListener("change",function(){selectedMonth=this.value;render();});
  $("recordType").addEventListener("change",function(){refreshCategories();refreshFixedLink();});
  $("recordCategory").addEventListener("change",function(){refreshFixedLink();});
  $("recordDate").addEventListener("change",function(){refreshFixedLink($("recordFixedLink").value);});
  $("recordFixedLink").addEventListener("change",function(){var x=state.fixed.find(function(v){return v.id===$("recordFixedLink").value;});if(!x)return;$("recordName").value=x.name;$("recordAmount").value=amountFor(x,$("recordDate").value.slice(0,7)||monthKey(new Date()));});
  $("allocationForm").addEventListener("submit",function(e){e.preventDefault();var remaining=Number($("newIncomeAmount").value),sd=safeData(selectedMonth),steps=[],overdue=dueItems(selectedMonth).filter(function(x){return !paidFor(x,selectedMonth)&&x.day<new Date().getDate();}).reduce(function(a,x){return a+x.effectiveAmount;},0);function take(label,need,note){var v=Math.min(remaining,Math.max(0,need));if(v>0){steps.push({label:label,value:v,note:note});remaining-=v;}}take("避免逾期",overdue,"先補已到期但尚未記錄付款的固定款");take("補本月現金流缺口",sd.gap,"讓固定支出與基本生活費不再赤字");take("建立緊急預備金",state.emergencyTarget-state.emergencyFund,"依設定的預備金目標補足");if(remaining>0)steps.push({label:"優先處理高利債或保留",value:remaining,note:"提前還款前先向債權人確認當日清償金額、利率與違約金"});var box=$("allocationResult");box.innerHTML="<h2>建議分配 "+money(Number($("newIncomeAmount").value))+"</h2>";if(!steps.length)box.innerHTML+="<p>請輸入大於 0 的金額。</p>";steps.forEach(function(s,i){box.innerHTML+="<div class=\"allocation-step\"><strong>"+(i+1)+". "+escapeHtml(s.label)+"｜"+money(s.value)+"</strong><small>"+escapeHtml(s.note)+"</small></div>";});});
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
