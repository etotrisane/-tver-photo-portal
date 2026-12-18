/* Настройки хранятся в localStorage только как URL и публичный anon key. */
const $ = (id) => document.getElementById(id);
const screens = ["setup-screen","register-screen","admin-login-screen","forum-screen","application-screen","admin-screen"];
let db = null, currentUser = null, currentProfile = null, currentRole = "photographer";
let signatureCanvas, ctx, strokes = [], drawing = false, currentStroke = [];
const cfg = {
  url: "https://cvebsnxtaqmjhbusdhje.supabase.co/rest/v1/",
  key: "sb_publishable_huXV7f844kiIousJffwLyA_ed7QgAtI"
};
function showScreen(id){ screens.forEach(x => $(x).classList.toggle("hidden",x!==id)); }
function toast(msg){ const t=$("toast");t.textContent=msg;t.classList.add("show");setTimeout(()=>t.classList.remove("show"),3000); }
function escapeHtml(s=""){return String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
function roleName(role){return role==="editor"?"фоторедактора":"фотографа";}
function dateText(v){return new Date(v).toLocaleString("ru-RU",{dateStyle:"medium",timeStyle:"short"});}
function isAdmin(){return currentProfile?.is_admin===true;}

async function init(){
  const theme=localStorage.getItem("tver-photo-theme"); if(theme==="light")document.body.classList.add("light");
  $("theme-toggle").onclick=()=>{document.body.classList.toggle("light");localStorage.setItem("tver-photo-theme",document.body.classList.contains("light")?"light":"dark");};
  if(!cfg?.url||!cfg?.key){showScreen("setup-screen");return;}
  db=window.supabase.createClient(cfg.url,cfg.key);
  const {data:{session}}=await db.auth.getSession();
  if(session?.user){currentUser=session.user;await loadProfileAndRoute();}else showScreen("register-screen");
}
$("save-config").onclick=()=>{const url=$("config-url").value.trim(),key=$("config-key").value.trim();if(!url.startsWith("https://")||!key){toast("Проверь URL и публичный ключ");return;}localStorage.setItem("tver-photo-config",JSON.stringify({url,key}));location.reload();};
$("register-form").onsubmit=async e=>{e.preventDefault();const name=$("display-name").value.trim();if(name.length<2){toast("Имя должно быть не короче двух символов");return;}const btn=e.submitter;btn.disabled=true;try{const {data,error}=await db.auth.signInAnonymously();if(error)throw error;currentUser=data.user;const {error:pe}=await db.from("profiles").insert({id:currentUser.id,name});if(pe)throw pe;currentProfile={id:currentUser.id,name};await loadProfileAndRoute();}catch(err){toast(err.message||"Не удалось войти");}finally{btn.disabled=false;}};
$("admin-login-open").onclick=()=>showScreen("admin-login-screen");
$("back-register").onclick=()=>showScreen("register-screen");
$("admin-login-form").onsubmit=async e=>{e.preventDefault();const btn=e.submitter;btn.disabled=true;try{const {data,error}=await db.auth.signInWithPassword({email:$("admin-email").value.trim(),password:$("admin-password").value});if(error)throw error;currentUser=data.user;await loadProfileAndRoute();if(!isAdmin()){await db.auth.signOut();currentUser=null;currentProfile=null;showScreen("register-screen");throw new Error("У этой учётной записи нет прав директора.");}}catch(err){toast(err.message||"Ошибка входа");}finally{btn.disabled=false;}};
$("logout-btn").onclick=async()=>{await db.auth.signOut();currentUser=null;currentProfile=null;showScreen("register-screen");$("logout-btn").classList.add("hidden");$("user-chip").classList.add("hidden");};
async function loadProfileAndRoute(){
  const {data:adminData,error:ae}=await db.from("admins").select("user_id").eq("user_id",currentUser.id).maybeSingle();
  if(ae)console.warn(ae);
  const {data:profile,error}=await db.from("profiles").select("id,name").eq("id",currentUser.id).maybeSingle();
  if(error)throw error;
  currentProfile={id:currentUser.id,name:profile?.name||"Директор",is_admin:!!adminData};
  $("logout-btn").classList.remove("hidden");$("user-chip").classList.remove("hidden");$("user-chip").textContent=currentProfile.name;
  if(isAdmin()){showScreen("admin-screen");await loadAdmin();}else{showScreen("forum-screen");$("welcome-name").textContent=currentProfile.name;await loadUserData();}
}
async function loadCount(target){const {count,error}=await db.from("profiles").select("*",{count:"exact",head:true});if(!error)$(target).textContent=count??0;}
async function loadUserData(){await loadCount("user-count");const {data,error}=await db.from("submissions").select("id,role,full_name,status,created_at").eq("user_id",currentUser.id).order("created_at",{ascending:false});if(error){toast(error.message);return;}const host=$("my-applications");if(!data.length){host.innerHTML='<div class="empty-state">Пока заявлений нет. Выбери должность выше, чтобы подать первое.</div>';return;}host.innerHTML=data.map(a=>`<div class="application-item"><div><b>${escapeHtml(roleName(a.role))} · ${escapeHtml(a.full_name)}</b><p>Отправлено: ${dateText(a.created_at)}</p></div><span class="status">${a.status==="answered"?"Есть ответ":"На рассмотрении"}</span><button class="ghost-btn view-replies" data-id="${a.id}">Ответ директора</button><div class="reply-slot" id="reply-${a.id}"></div></div>`).join("");host.querySelectorAll(".view-replies").forEach(b=>b.onclick=()=>loadReplies(b.dataset.id,`reply-${b.dataset.id}`));}
async function loadReplies(submissionId,targetId){const {data,error}=await db.from("replies").select("body,created_at").eq("submission_id",submissionId).order("created_at");if(error){toast(error.message);return;}$(targetId).innerHTML=data.length?data.map(r=>`<div class="reply-box"><b>Ответ директора:</b><br>${escapeHtml(r.body)}<br><small>${dateText(r.created_at)}</small></div>`).join(""):'<div class="reply-box">Ответов пока нет.</div>';}
$("refresh-user").onclick=loadUserData;
document.querySelectorAll(".apply-btn").forEach(b=>b.onclick=()=>openApplication(b.dataset.role));
$("back-forum").onclick=()=>{showScreen("forum-screen");};
function openApplication(role){currentRole=role;$("application-title").textContent="Заявление на должность "+(role==="editor"?"фоторедактора":"фотографа");$("paper-role").textContent=roleName(role);$("today-date").textContent=new Date().toLocaleDateString("ru-RU");$("app-fullname").value=currentProfile?.name||"";showScreen("application-screen");initPad();}
function initPad(){signatureCanvas=$("signature-pad");ctx=signatureCanvas.getContext("2d");ctx.lineWidth=3;ctx.lineCap="round";ctx.lineJoin="round";ctx.strokeStyle="#18365d";strokes=[];redraw();const pos=e=>{const r=signatureCanvas.getBoundingClientRect();return{x:(e.clientX-r.left)*signatureCanvas.width/r.width,y:(e.clientY-r.top)*signatureCanvas.height/r.height};};signatureCanvas.onpointerdown=e=>{drawing=true;currentStroke=[pos(e)];signatureCanvas.setPointerCapture(e.pointerId);};signatureCanvas.onpointermove=e=>{if(!drawing)return;const p=pos(e);currentStroke.push(p);redraw(true);};signatureCanvas.onpointerup=()=>{if(!drawing)return;drawing=false;strokes.push(currentStroke);currentStroke=[];redraw();};signatureCanvas.onpointercancel=()=>{drawing=false;currentStroke=[];redraw();};}
function drawStroke(stroke){if(!stroke?.length)return;ctx.beginPath();ctx.moveTo(stroke[0].x,stroke[0].y);for(let i=1;i<stroke.length;i++)ctx.lineTo(stroke[i].x,stroke[i].y);if(stroke.length===1){ctx.lineTo(stroke[0].x+0.1,stroke[0].y+0.1);}ctx.stroke();}
function redraw(includeCurrent=false){ctx.clearRect(0,0,signatureCanvas.width,signatureCanvas.height);strokes.forEach(drawStroke);if(includeCurrent)drawStroke(currentStroke);}
$("undo-sign").onclick=()=>{strokes.pop();redraw();};
$("clear-sign").onclick=()=>{strokes=[];redraw();};
$("send-application").onclick=async()=>{const fullName=$("app-fullname").value.trim();if(fullName.length<5){toast("Впиши ФИО полностью");return;}if(!strokes.length){toast("Поставь подпись в поле справа");return;}const btn=$("send-application");btn.disabled=true;try{const {error}=await db.from("submissions").insert({user_id:currentUser.id,role:currentRole,full_name:fullName,signature_data:signatureCanvas.toDataURL("image/png")});if(error)throw error;toast("Заявление отправлено директору!");showScreen("forum-screen");await loadUserData();}catch(err){toast(err.message||"Не удалось отправить заявление");}finally{btn.disabled=false;}};

document.querySelectorAll(".tab-btn").forEach(b=>b.onclick=()=>{document.querySelectorAll(".tab-btn").forEach(x=>x.classList.toggle("active",x===b));$("admin-applications").classList.toggle("hidden",b.dataset.tab!=="applications");$("admin-users").classList.toggle("hidden",b.dataset.tab!=="users");});
async function loadAdmin(){await loadCount("admin-user-count");await loadAdminApplications();await loadAdminUsers();}
async function loadAdminApplications(){const {data,error}=await db.from("submissions").select("id,user_id,role,full_name,signature_data,status,created_at").order("created_at",{ascending:false});if(error){$("admin-applications").innerHTML=`<div class="empty-state">${escapeHtml(error.message)}</div>`;return;}if(!data.length){$("admin-applications").innerHTML='<div class="empty-state">Входящих заявлений пока нет.</div>';return;}const userIds=[...new Set(data.map(x=>x.user_id))];const {data:profiles}=await db.from("profiles").select("id,name").in("id",userIds);const names=Object.fromEntries((profiles||[]).map(p=>[p.id,p.name]));$("admin-applications").innerHTML='<div class="admin-list">'+data.map(a=>`<article class="admin-item"><h3>${escapeHtml(roleName(a.role))} · ${escapeHtml(a.full_name)}</h3><div class="admin-meta"><span>Аккаунт: ${escapeHtml(names[a.user_id]||"Участник")}</span><span>${dateText(a.created_at)}</span><span>${a.status==="answered"?"Отвечено":"Ожидает ответа"}</span></div><details><summary style="cursor:pointer;color:var(--blue);font-size:12px;margin-top:12px">Посмотреть подпись</summary><img alt="Подпись заявителя" src="${a.signature_data}" style="display:block;max-width:260px;width:100%;background:#fff;border-radius:8px;margin-top:10px"></details><div class="admin-reply"><label>Ответ заявителю</label><textarea id="reply-text-${a.id}" placeholder="Напиши ответ…"></textarea><button class="primary-btn send-reply" data-id="${a.id}" data-user="${a.user_id}">Отправить ответ</button><div id="admin-replies-${a.id}"></div></div></article>`).join("")+'</div>';for(const a of data){loadReplies(a.id,`admin-replies-${a.id}`);}document.querySelectorAll(".send-reply").forEach(b=>b.onclick=()=>sendReply(b.dataset.id));}
async function sendReply(id){const body=$("reply-text-"+id).value.trim();if(body.length<2){toast("Напиши текст ответа");return;}const {error}=await db.from("replies").insert({submission_id:id,admin_id:currentUser.id,body});if(error){toast(error.message);return;}await db.from("submissions").update({status:"answered"}).eq("id",id);$("reply-text-"+id).value="";toast("Ответ отправлен пользователю");await loadAdminApplications();}
async function loadAdminUsers(){const {data,error}=await db.from("profiles").select("id,name,created_at").order("created_at",{ascending:false});if(error){$("admin-users").innerHTML=`<div class="empty-state">${escapeHtml(error.message)}</div>`;return;}$("admin-users").innerHTML=data.length?data.map(p=>`<div class="user-item"><b>${escapeHtml(p.name)}</b><span>В фотослужбе с ${new Date(p.created_at).toLocaleDateString("ru-RU")}</span></div>`).join(""):'<div class="empty-state">Пользователей пока нет.</div>';}
init().catch(e=>{console.error(e);toast(e.message||"Ошибка запуска");});
