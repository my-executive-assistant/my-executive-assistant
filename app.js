const STORE_KEY = "mea_records_v1";
const $ = (id) => document.getElementById(id);
let records = JSON.parse(localStorage.getItem(STORE_KEY) || '{"appointments":[],"tasks":[],"calls":[],"followups":[]}');
let currentType = "appointments";
let language = localStorage.getItem("mea_lang") || "en";
let editingId = null;
const today = new Date();
const isoToday = `${today.getFullYear()}-${String(today.getMonth()+1).padStart(2,"0")}-${String(today.getDate()).padStart(2,"0")}`;
const monthNow = isoToday.slice(0,7);
$("monthFilter").value = monthNow;

const labels = {
  dashboard: ["YOUR WORKSPACE","Good day. Here's your overview."],
  appointments: ["PLANNER","Appointments & meetings"],
  tasks: ["ACTION TRACKER","Pending works"],
  calls: ["CALL LIST","Call reminders"],
  followups: ["FOLLOW-UP TRACKER","Follow-ups"]
};
function save(){ localStorage.setItem(STORE_KEY, JSON.stringify(records)); render(); }
function esc(s=""){return String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
function toast(msg){const t=$("toast");t.textContent=msg;t.classList.add("show");setTimeout(()=>t.classList.remove("show"),2400);}
function nav(view){
  document.querySelectorAll(".view").forEach(v=>v.classList.remove("active"));
  $(view+"View").classList.add("active");
  document.querySelectorAll(".nav-item").forEach(b=>b.classList.toggle("active",b.dataset.view===view));
  $("eyebrow").textContent=labels[view][0]; $("pageTitle").textContent=labels[view][1];
  $("sidebar").classList.remove("open");
  render();
}
document.querySelectorAll(".nav-item").forEach(b=>b.addEventListener("click",()=>nav(b.dataset.view)));
document.querySelectorAll("[data-goto]").forEach(b=>b.addEventListener("click",()=>nav(b.dataset.goto)));
$("menuBtn").addEventListener("click",()=>$("sidebar").classList.toggle("open"));
$("themeBtn").addEventListener("click",()=>{document.body.classList.toggle("dark");localStorage.setItem("mea_theme",document.body.classList.contains("dark")?"dark":"light");});
if(localStorage.getItem("mea_theme")==="dark")document.body.classList.add("dark");
$("langBtn").addEventListener("click",()=>{language=language==="en"?"ta":"en";localStorage.setItem("mea_lang",language);document.querySelectorAll("[data-en]").forEach(el=>el.textContent=el.dataset[language]);toast(language==="ta"?"தமிழ் மொழி தேர்வு செய்யப்பட்டது":"English selected");});
$("quickAdd").addEventListener("click",()=>openDialog("appointments"));
$("addAppointment").addEventListener("click",()=>openDialog("appointments"));
$("addTask").addEventListener("click",()=>openDialog("tasks"));
$("addCall").addEventListener("click",()=>openDialog("calls"));
$("addFollow").addEventListener("click",()=>openDialog("followups"));
$("closeDialog").onclick=$("cancelDialog").onclick=()=>$("recordDialog").close();
$("appointmentSearch").addEventListener("input",renderAppointments);
$("monthFilter").addEventListener("change",renderAppointments);
$("exportPdf").addEventListener("click",exportMonthlyPdf);

function field(name,label,type="text",opts={}) {
  const id="f_"+name, full=opts.full?" full":"";
  let input="";
  if(type==="textarea") input=`<textarea class="field-textarea" id="${id}" ${opts.required?"required":""} placeholder="${opts.placeholder||""}"></textarea>`;
  else if(type==="select") input=`<select class="field-select" id="${id}">${opts.options.map(o=>`<option value="${o}">${o}</option>`).join("")}</select>`;
  else input=`<input class="field-input" id="${id}" type="${type}" ${opts.required?"required":""} ${opts.value?`value="${opts.value}"`:""} placeholder="${opts.placeholder||""}">`;
  return `<div class="field-wrap${full}"><label for="${id}">${label}</label>${input}</div>`;
}
function openDialog(type,id=null){
  currentType=type; editingId=id;
  const existing=id?records[type].find(x=>x.id===id):{};
  const configs={
    appointments:{title:"Add appointment / meeting",fields:
      field("title","Appointment title *","text",{required:true,full:true})+
      field("date","Date *","date",{required:true})+field("time","Time","time")+
      field("location","Location")+field("person","Person to meet")+
      field("phone","Phone number","tel")+field("reminder","Remind before","select",{options:["No reminder","10 minutes","15 minutes","30 minutes","1 hour","1 day"]})+
      field("notes","Notes","textarea",{full:true})},
    tasks:{title:"Add pending work",fields:
      field("title","Work / responsibility *","text",{required:true,full:true})+
      field("date","Deadline","date")+field("priority","Priority","select",{options:["High","Medium","Low"]})+
      field("person","Assigned person / contact")+field("notes","Details","textarea",{full:true})},
    calls:{title:"Add call reminder",fields:
      field("person","Person to call *","text",{required:true})+field("phone","Phone number","tel")+
      field("date","Call date","date")+field("time","Call time","time")+
      field("title","Purpose of call","text",{full:true})+field("notes","Notes","textarea",{full:true})},
    followups:{title:"Add follow-up",fields:
      field("title","Follow-up subject *","text",{required:true,full:true})+
      field("person","Person / branch")+field("date","Follow-up date","date")+
      field("notes","What needs to be followed up?","textarea",{full:true})}
  };
  const c=configs[type]; $("dialogTitle").textContent=id?"Edit record":c.title;
  $("dialogKicker").textContent=type.toUpperCase();
  $("dialogFields").innerHTML=c.fields;
  if(existing) Object.entries(existing).forEach(([k,v])=>{const el=$("f_"+k);if(el)el.value=v;});
  else {const d=$("f_date");if(d)d.value=isoToday;}
  $("recordDialog").showModal();
}
$("recordForm").addEventListener("submit",e=>{
  e.preventDefault();
  const ids=[...$("dialogFields").querySelectorAll("input,select,textarea")];
  const data={}; ids.forEach(el=>data[el.id.replace("f_","")]=el.value.trim());
  const title=data.title || data.person;
  if(!title){toast("Please enter a title or person's name.");return;}
  const old=editingId?records[currentType].find(x=>x.id===editingId):null;
  const record={...old,...data,id:editingId||crypto.randomUUID(),status:old?.status||"Pending",createdAt:old?.createdAt||Date.now()};
  if(editingId)records[currentType]=records[currentType].map(x=>x.id===editingId?record:x);
  else records[currentType].push(record);
  $("recordDialog").close();save();toast("Saved successfully");
});
function card(item,type){
  const title=item.title||item.person||"Untitled";
  const date=item.date||"No date", time=item.time||"";
  const meta=[date,time,item.location,item.person,item.phone].filter(Boolean).map(esc).join(" · ");
  return `<article class="record-card"><h4>${esc(title)}</h4><p>${meta||"No additional details"}</p>${item.notes?`<p>${esc(item.notes)}</p>`:""}<div class="card-meta"><span class="status ${item.status==="Completed"?"done":""}">${esc(item.status||"Pending")}</span>${item.priority?`<span class="status">${esc(item.priority)} priority</span>`:""}</div><div class="card-actions">${type==="calls"&&item.phone?`<a class="small-btn" href="tel:${esc(item.phone)}">Call</a>`:""}<button class="small-btn complete" data-action="done" data-type="${type}" data-id="${item.id}">✓ Done</button><button class="small-btn" data-action="edit" data-type="${type}" data-id="${item.id}">Edit</button><button class="small-btn" data-action="delete" data-type="${type}" data-id="${item.id}">Delete</button></div></article>`;
}
function bindCards(){document.querySelectorAll("[data-action]").forEach(b=>b.onclick=()=>{
  const {action,type,id}=b.dataset, item=records[type].find(x=>x.id===id);
  if(action==="delete"){if(confirm("Delete this record?")){records[type]=records[type].filter(x=>x.id!==id);save();}}
  if(action==="edit")openDialog(type,id);
  if(action==="done"){item.status="Completed";save();toast("Marked as completed");}
});}
function renderAppointments(){
  const q=$("appointmentSearch").value.toLowerCase(), m=$("monthFilter").value;
  const list=records.appointments.filter(x=>(!m||!x.date||x.date.startsWith(m))&&[x.title,x.person,x.location].join(" ").toLowerCase().includes(q));
  $("appointmentsList").innerHTML=list.length?list.sort((a,b)=>(a.date+a.time).localeCompare(b.date+b.time)).map(x=>card(x,"appointments")).join(""):`<div class="empty-state">No appointments found for this filter.</div>`;
  bindCards();
}
function render(){
  const todayList=records.appointments.filter(x=>x.date===isoToday&&x.status!=="Completed");
  $("todayCount").textContent=todayList.length;
  $("pendingCount").textContent=records.tasks.filter(x=>x.status!=="Completed").length;
  $("callsCount").textContent=records.calls.filter(x=>x.status!=="Completed").length;
  $("followCount").textContent=records.followups.filter(x=>x.status!=="Completed").length;
  const upcoming=records.appointments.filter(x=>x.status!=="Completed").sort((a,b)=>(a.date+a.time).localeCompare(b.date+b.time)).slice(0,4);
  $("upcomingList").classList.toggle("empty-state",!upcoming.length);
  $("upcomingList").innerHTML=upcoming.length?upcoming.map(x=>`<div class="record-row"><div class="date-tile"><b>${esc((x.date||"--").slice(8,10))}</b><small>${esc((x.date||"").slice(5,7)||"DATE")}</small></div><div class="record-info"><strong>${esc(x.title)}</strong><small>${esc([x.time,x.location].filter(Boolean).join(" · ")||"Time / location not set")}</small></div><span class="status">Upcoming</span></div>`).join(""):"No appointments yet. Add your first appointment.";
  const priority=records.tasks.filter(x=>x.status!=="Completed").sort((a,b)=>({High:0,Medium:1,Low:2}[a.priority]??1)-({High:0,Medium:1,Low:2}[b.priority]??1)).slice(0,3);
  $("priorityList").classList.toggle("empty-state",!priority.length);
  $("priorityList").innerHTML=priority.length?priority.map(x=>`<div class="record-row"><div class="record-info"><strong>${esc(x.title)}</strong><small>${esc(x.date||"No deadline")} · ${esc(x.priority||"Medium")} priority</small></div><span class="status">${esc(x.status)}</span></div>`).join(""):"Your priority list is clear.";
  renderAppointments();
  [["tasks","tasksList"],["calls","callsList"],["followups","followupsList"]].forEach(([type,id])=>{
    const list=records[type].filter(x=>x.status!=="Completed");
    $(id).innerHTML=list.length?list.map(x=>card(x,type)).join(""):`<div class="empty-state">Nothing here yet. Add your first record.</div>`;
  });
  bindCards();
}
function exportMonthlyPdf(){
  const month=$("monthFilter").value||monthNow;
  const list=records.appointments.filter(x=>x.date&&x.date.startsWith(month)).sort((a,b)=>(a.date+a.time).localeCompare(b.date+b.time));
  const completed=list.filter(x=>x.status==="Completed").length;
  const rows=list.map((x,i)=>`<tr><td>${i+1}</td><td>${esc(x.date)}</td><td>${esc(x.time||"—")}</td><td>${esc(x.title)}</td><td>${esc(x.location||"—")}</td><td>${esc(x.person||"—")}</td><td>${esc(x.status||"Pending")}</td></tr>`).join("");
  const w=window.open("","_blank");
  if(!w){toast("Allow pop-ups to export the PDF.");return;}
  w.document.write(`<!doctype html><html><head><title>Appointments ${month}</title><style>body{font:12px Arial,sans-serif;color:#17352a;padding:30px}h1{color:#08785d;margin-bottom:4px}p{color:#66776e}table{width:100%;border-collapse:collapse;margin-top:25px}th,td{border:1px solid #d9e3dc;padding:9px;text-align:left}th{background:#eaf3ed;color:#14513d}.summary{padding:12px;background:#f1f6f2;border-radius:8px;margin-top:20px}@media print{button{display:none}}</style></head><body><h1>MY EXECUTIVE ASSISTANT</h1><p>Monthly Appointment Report · ${month}</p><div class="summary">Total: ${list.length} &nbsp; | &nbsp; Completed: ${completed} &nbsp; | &nbsp; Pending: ${list.length-completed}</div><table><thead><tr><th>#</th><th>Date</th><th>Time</th><th>Appointment</th><th>Location</th><th>Person</th><th>Status</th></tr></thead><tbody>${rows||'<tr><td colspan="7">No appointments for this month.</td></tr>'}</tbody></table><p>Generated from your local device.</p><script>window.onload=()=>window.print()<\/script></body></html>`);
  w.document.close();
}
function checkReminders(){
  if(!("Notification" in window)||Notification.permission!=="granted")return;
  const now=Date.now();
  ["appointments","calls","followups","tasks"].forEach(type=>records[type].forEach(x=>{
    if(!x.date||x.status==="Completed"||x.notified)return;
    const time=x.time||"09:00", at=new Date(`${x.date}T${time}`).getTime();
    const mins=type==="appointments"?(x.reminder==="10 minutes"?10:x.reminder==="15 minutes"?15:x.reminder==="1 hour"?60:x.reminder==="1 day"?1440:30):0;
    if(at>now && at-now<=mins*60000){new Notification("My Executive Assistant",{body:`${x.title||x.person} · ${x.location||x.phone||"Reminder"}`});x.notified=true;localStorage.setItem(STORE_KEY,JSON.stringify(records));}
  }));
}
if("Notification" in window && Notification.permission==="default"){setTimeout(()=>Notification.requestPermission().catch(()=>{}),1800);}
setInterval(checkReminders,60000);
if("serviceWorker" in navigator)window.addEventListener("load",()=>navigator.serviceWorker.register("./sw.js").catch(()=>{}));
render();
