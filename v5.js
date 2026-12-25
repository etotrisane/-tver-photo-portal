// FRAME / STUDIO V5: галереи, профили, фотобитва, режимы дизайна
views.push("battle");
const url=p=>db.storage.from("studio-media").getPublicUrl(p).data.publicUrl;
const paths=(first,extra)=>[first,...(extra||[])].filter(Boolean);
const empty=t=>`<div class="empty-state">${esc(t)}</div>`;
const who=(id,name)=>`<button type="button" class="who" data-user="${id}">${esc(name||"Участник")}</button>`;
const strip=(list,cap)=>list.length?`<div class="strip-wrap"><div class="strip">${list.map(p=>`<img class="zoom" loading="lazy" src="${esc(url(p))}" alt="${esc(cap||"")}" data-cap="${esc(cap||"")}">`).join("")}</div>${list.length>1?`<span class="count">${list.length} фото · листай →</span>`:""}</div>`:"";
async function shrink(file){
 if(!/^image\/(jpeg|png|webp)$/.test(file.type))throw Error("Нужен JPG, PNG или WebP");
 if(file.size>8*1024*1024)throw Error("Каждое фото — до 8 МБ");
 const img=await createImageBitmap(file),k=Math.min(1,2000/Math.max(img.width,img.height)),c=document.createElement("canvas");
 c.width=Math.round(img.width*k);c.height=Math.round(img.height*k);
 const x=c.getContext("2d");x.fillStyle="#fff";x.fillRect(0,0,c.width,c.height);x.drawImage(img,0,0,c.width,c.height);
 return new Promise((ok,no)=>c.toBlob(b=>b?ok(b):no(Error("Не удалось обработать фото")),"image/jpeg",.86));
}
async function upload(files,max,prefix=""){
 const list=[...files];if(list.length>max)throw Error(`Можно не больше ${max} фото`);
 const done=[];
 try{for(const f of list){const path=`${user.id}/${prefix}${crypto.randomUUID()}.jpg`;const {error}=await db.storage.from("studio-media").upload(path,await shrink(f),{contentType:"image/jpeg"});if(error)throw error;done.push(path)}}
 catch(e){if(done.length)await db.storage.from("studio-media").remove(done);throw e}
 return done;
}
async function busy(btn,fn){btn.disabled=true;try{await fn()}catch(e){toast(e.message)}finally{btn.disabled=false}}
async function namesFor(ids){if(!ids.length)return{};const {data}=await db.from("profiles").select("id,name").in("id",[...new Set(ids)]);return Object.fromEntries((data||[]).map(p=>[p.id,p.name]))}

loadGallery=async function(){
 const host=$("gallery-grid");
 const {data,error}=await db.from("photos").select("id,user_id,storage_path,extra_paths,caption").eq("status","approved").order("created_at",{ascending:false});
 if(error){host.innerHTML=empty(error.message);return}
 if(!data.length){host.innerHTML=empty("Галерея пока пуста.");return}
 const ids=data.map(p=>p.id);
 await db.from("photo_views").upsert(ids.map(photo_id=>({photo_id,user_id:user.id})),{onConflict:"photo_id,user_id",ignoreDuplicates:true});
 const [names,{data:likes},{data:comments}]=await Promise.all([namesFor(data.map(p=>p.user_id)),db.from("photo_likes").select("photo_id,user_id").in("photo_id",ids),db.from("photo_comments").select("photo_id").in("photo_id",ids)]);
 const n=(l,id)=>(l||[]).filter(x=>x.photo_id===id).length;
 host.innerHTML=data.map(p=>`<article class="photo-card">${strip(paths(p.storage_path,p.extra_paths),p.caption)}<div class="photo-info"><b>${esc(p.caption||"Без названия")}</b><p>Автор: ${who(p.user_id,names[p.user_id])}</p><div class="photo-actions"><button class="like-btn ${likes?.some(x=>x.photo_id===p.id&&x.user_id===user.id)?"liked":""}" data-id="${p.id}">♥ <span>${n(likes,p.id)}</span></button><button class="soft-btn comment-toggle" data-id="${p.id}">Комментарии · ${n(comments,p.id)}</button></div><div id="comments-${p.id}" class="comments-slot hidden"></div></div></article>`).join("");
 host.querySelectorAll(".like-btn").forEach(b=>b.onclick=()=>busy(b,()=>toggleLike(b.dataset.id,b)));
 host.querySelectorAll(".comment-toggle").forEach(b=>b.onclick=()=>toggleComments(b.dataset.id));
};
toggleLike=async function(id,b){
 const on=b.classList.contains("liked"),t=db.from("photo_likes");
 const {error}=on?await t.delete().eq("photo_id",id).eq("user_id",user.id):await t.insert({photo_id:id,user_id:user.id});
 if(error)throw error;b.classList.toggle("liked");const s=b.querySelector("span");s.textContent=+s.textContent+(on?-1:1);
};
$("photo-file").onchange=e=>$("photo-count").textContent=`Выбрано: ${e.target.files.length}`;
$("photo-form").onsubmit=e=>{e.preventDefault();const form=e.target;busy(e.submitter,async()=>{
 const [first,...rest]=await upload($("photo-file").files,10);
 const {error}=await db.from("photos").insert({user_id:user.id,storage_path:first,extra_paths:rest,caption:$("photo-caption").value.trim(),status:"pending"});
 if(error){await db.storage.from("studio-media").remove([first,...rest]);throw error}
 form.reset();$("photo-count").textContent="До 8 МБ каждое";toast("Отправлено на модерацию")})};

loadModeration=async function(){
 const host=$("admin-moderation");
 const {data,error}=await db.from("photos").select("id,user_id,storage_path,extra_paths,caption").eq("status","pending").order("created_at");
 if(error){host.innerHTML=empty(error.message);return}
 const names=await namesFor(data.map(p=>p.user_id));
 host.innerHTML=data.length?`<div class="stack">${data.map(p=>`<article class="admin-item">${strip(paths(p.storage_path,p.extra_paths),p.caption)}<h3>${esc(p.caption||"Без названия")}</h3><p>Автор: ${who(p.user_id,names[p.user_id])}</p><div class="button-row"><button class="primary-btn moderate" data-id="${p.id}" data-status="approved">Одобрить</button><button class="soft-btn moderate" data-id="${p.id}" data-status="rejected">Отклонить</button></div></article>`).join("")}</div>`:empty("Новых работ нет.");
 host.querySelectorAll(".moderate").forEach(b=>b.onclick=()=>busy(b,()=>moderatePhoto(b.dataset.id,b.dataset.status)));
 await loadPendingMetric();
};
renderNewsInto=async function(host){
 const {data,error}=await db.from("studio_posts").select("id,title,body,image_path,extra_paths,created_at").order("created_at",{ascending:false}).limit(host.id==="home-news-list"?3:30);
 if(error){host.innerHTML=empty(error.message);return}
 host.innerHTML=data.length?data.map(p=>`<article class="news-card">${strip(paths(p.image_path,p.extra_paths),p.title)}<div class="news-card-body"><small>${dateText(p.created_at)}</small><h3>${esc(p.title)}</h3><p>${esc(p.body)}</p></div></article>`).join(""):empty("Публикаций пока нет.");
};
$("news-form").onsubmit=e=>{e.preventDefault();const form=e.target;busy(e.submitter,async()=>{
 const title=$("news-title").value.trim(),all=await upload($("news-image").files,20,"news-");
 const {error}=await db.from("studio_posts").insert({author_id:user.id,title,body:$("news-body").value.trim(),image_path:all[0]||null,extra_paths:all.slice(1)});
 if(error){if(all.length)await db.storage.from("studio-media").remove(all);throw error}
 form.reset();await audit("Опубликована новость",title);toast("Опубликовано");await loadAdminNews()})};

async function openMember(id){
 const [{data:p,error},{data:roles},{data:works}]=await Promise.all([db.from("profiles").select("*").eq("id",id).single(),db.rpc("get_studio_roles"),db.from("photos").select("id,storage_path,extra_paths,caption").eq("user_id",id).eq("status","approved").order("created_at",{ascending:false})]);
 if(error){toast(error.message);return}
 const role=(roles||[]).find(x=>x.user_id===id)?.role||"member",box=document.querySelector(".member-box");
 const color=/^#[0-9a-f]{6}$/i.test(p.accent)?p.accent:"#8dc8ff";
 box.style.setProperty("--accent",color);
 box.innerHTML=`<button class="round-action close" aria-label="Закрыть">×</button><div class="cover">${p.cover_url?`<img src="${esc(p.cover_url)}" alt="">`:""}</div><div class="avatar">${p.avatar_url?`<img src="${esc(p.avatar_url)}" alt="">`:esc((p.name||"У")[0])}</div><h2>${esc(p.name)}</h2><span class="role-badge">${roleLabel(role)}</span><p>${esc(p.bio||"")}</p><p class="muted">${[p.city,p.gear,p.contact].filter(Boolean).map(esc).join(" · ")}</p>${id!==user.id?'<button class="primary-btn write">Написать</button>':""}<h3>Портфолио</h3><div class="folio">${(works||[]).flatMap(w=>paths(w.storage_path,w.extra_paths).map(x=>`<img class="zoom" loading="lazy" src="${esc(url(x))}" data-cap="${esc(w.caption||"")}" alt="">`)).join("")||empty("Пока нет одобренных работ.")}</div>`;
 box.querySelector(".close").onclick=()=>$("member").classList.add("hidden");
 const w=box.querySelector(".write");if(w)w.onclick=()=>{$("member").classList.add("hidden");showScreen("app-screen");showView("messages");loadThread(id,p.name)};
 $("member").classList.remove("hidden");box.scrollTop=0;
}
document.addEventListener("click",e=>{
 const u=e.target.closest("[data-user]");if(u)return openMember(u.dataset.user);
 if(e.target.classList.contains("zoom")){const all=[...e.target.parentElement.querySelectorAll(".zoom")];openLightbox(all.map(i=>({url:i.src,caption:i.dataset.cap})),all.indexOf(e.target))}
 if(e.target.id==="member")$("member").classList.add("hidden");
});
const oldTeam=loadTeam;
loadTeam=async function(){await oldTeam();const {data}=await db.from("profiles").select("id,name,bio,avatar_url").order("name");[...$("team-grid").querySelectorAll(".team-card")].forEach((c,i)=>{if(data?.[i]){c.dataset.user=data[i].id;c.tabIndex=0;c.onkeydown=e=>e.key==="Enter"&&openMember(c.dataset.user)}})};
const oldProfile=loadProfile;
loadProfile=async function(){await oldProfile();for(const k of ["city","gear","contact"])$("profile-"+k).value=profile[k]||"";$("profile-accent").value=profile.accent||"#8dc8ff"};
$("my-page").onclick=()=>openMember(user.id);
$("profile-form").onsubmit=e=>{e.preventDefault();busy(e.submitter,async()=>{
 const row={};for(const k of ["name","bio","city","gear","contact","accent"])row[k]=$("profile-"+k).value.trim();
 if(row.name.length<2)throw Error("Имя — минимум 2 символа");
 for(const [input,col] of [["avatar-file","avatar_url"],["cover-file","cover_url"]])if($(input).files[0]){const [p]=await upload($(input).files,1,col+"-");row[col]=url(p)}
 const {error}=await db.from("profiles").update(row).eq("id",user.id);if(error)throw error;
 Object.assign(profile,row);$("avatar-file").value=$("cover-file").value="";$("welcome-name").textContent=$("user-chip").textContent=row.name;toast("Профиль обновлён");await loadProfile()})};

async function loadBattles(){
 const host=$("battle-list");$("battle-form").classList.toggle("hidden",!(isDirector()||isAdmin()));
 const {data,error}=await db.from("battles").select("*,battle_entries!battle_entries_battle_id_fkey(id,user_id,photo_path),battle_votes!battle_votes_battle_id_fkey(user_id,entry_id)").order("created_at",{ascending:false}).limit(5);
 if(error){host.innerHTML=empty(error.message);return}
 const names=await namesFor(data.flatMap(b=>b.battle_entries.map(x=>x.user_id)));
 host.innerHTML=data.length?data.map(b=>{const open=new Date(b.ends_at)>new Date(),votes=id=>b.battle_votes.filter(v=>v.entry_id===id).length,mine=b.battle_votes.find(v=>v.user_id===user.id)?.entry_id,joined=b.battle_entries.some(x=>x.user_id===user.id);
  return `<article class="glass-card pad"><h3>${esc(b.title)}</h3><p class="muted">${open?"Голосование до "+dateText(b.ends_at):"Завершена"}</p>${open&&!joined?`<label class="primary-btn pick">+ Участвовать<input type="file" accept="image/*" data-join="${b.id}" hidden></label>`:""}<div class="entries">${[...b.battle_entries].sort((x,y)=>votes(y.id)-votes(x.id)).map(x=>`<figure><div><img class="zoom" src="${esc(url(x.photo_path))}" data-cap="${esc(b.title)}" alt=""></div><figcaption>${who(x.user_id,names[x.user_id])} · ♥ ${votes(x.id)}</figcaption>${open&&x.user_id!==user.id?`<button class="soft-btn" data-vote="${x.id}" data-battle="${b.id}">${mine===x.id?"✓ Твой голос":"Голосовать"}</button>`:""}${x.user_id===user.id||isStaff()?`<button class="mini-btn" data-del="${x.id}">Убрать</button>`:""}</figure>`).join("")||empty("Работ пока нет.")}</div></article>`}).join(""):empty("Битв пока нет.");
 const run=(sel,fn,ev="onclick")=>host.querySelectorAll(sel).forEach(el=>el[ev]=()=>busy(el,async()=>{const r=await fn(el);if(r?.error)throw r.error;await loadBattles()}));
 run("[data-vote]",el=>db.from("battle_votes").upsert({battle_id:el.dataset.battle,user_id:user.id,entry_id:el.dataset.vote},{onConflict:"battle_id,user_id"}));
 run("[data-del]",async el=>confirm("Убрать работу из битвы?")?db.from("battle_entries").delete().eq("id",el.dataset.del):null);
 run("[data-join]",async el=>{if(!el.files[0])return;const [p]=await upload(el.files,1,"battle-");const r=await db.from("battle_entries").insert({battle_id:el.dataset.join,user_id:user.id,photo_path:p});if(r.error)await db.storage.from("studio-media").remove([p]);return r},"onchange");
}
async function loadWinner(){
 const host=$("winner");host.classList.add("hidden");
 const {data}=await db.from("battles").select("title,battle_entries!battle_entries_battle_id_fkey(id,user_id,photo_path),battle_votes!battle_votes_battle_id_fkey(entry_id)").lt("ends_at",new Date().toISOString()).order("ends_at",{ascending:false}).limit(1);
 const b=data?.[0];if(!b)return;
 const score=x=>b.battle_votes.filter(v=>v.entry_id===x.id).length,top=Math.max(0,...b.battle_entries.map(score));if(!top)return;
 const best=b.battle_entries.filter(x=>score(x)===top),names=await namesFor(best.map(x=>x.user_id));
 host.innerHTML=`<span class="kicker">🏆 ПОБЕДИТЕЛЬ · ${esc(b.title)}</span><div class="entries">${best.map(x=>`<figure><div><img class="zoom" src="${esc(url(x.photo_path))}" data-cap="${esc(b.title)}" alt=""></div><figcaption>${who(x.user_id,names[x.user_id])} · ♥ ${top}</figcaption></figure>`).join("")}</div>`;
 host.classList.remove("hidden");
}
$("battle-form").onsubmit=e=>{e.preventDefault();const form=e.target;busy(e.submitter,async()=>{const {error}=await db.from("battles").insert({title:$("battle-title").value.trim(),created_by:user.id,ends_at:new Date(Date.now()+7*864e5).toISOString()});if(error)throw error;form.reset();await loadBattles()})};
const oldView=showView;
showView=function(name){if(name==="admin"){showScreen("admin-screen");loadAdmin();return}oldView(name);if(name==="battle")loadBattles();if(name==="home")loadWinner()};
$("to-studio").onclick=()=>{showScreen("app-screen");showView("home");loadUserData()};

// Кнопки шапки и вкладки входа
$("to-admin").onclick=()=>showView("admin");
$("logout-btn").onclick=async()=>{await db.auth.signOut();location.reload()};
document.querySelectorAll("[data-auth]").forEach(b=>b.onclick=()=>{document.querySelectorAll("[data-auth]").forEach(x=>x.classList.toggle("active",x===b));$(b.dataset.auth).querySelector("input").focus()});
$("to-profile").onclick=()=>{showScreen("app-screen");showView("profile")};
$("nav-apps").onclick=()=>{showView("home");$("my-applications").previousElementSibling.scrollIntoView({behavior:"smooth"})};
const oldSigned=signedInUI;
signedInUI=function(){oldSigned();$("to-profile").classList.remove("hidden")};
const oldScreen=showScreen;
showScreen=function(id){oldScreen(id);document.body.dataset.screen=id};
startApp();
