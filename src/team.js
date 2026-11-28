/* ---------- TEAM (athlete) ---------- */
function teamView(){
 if(st.me.status!=='active')return `<div class="stack">${pendingBanner()}${emptyBox('Клуб відкриється після підтвердження','Тренер отримав вашу заявку. Поки можна писати тренеру напряму.')}<button class="btn p" onclick="openSheet('dm','${coachId()||''}')">${ic('msg',20)} Написати тренеру</button></div>`;
 if(!['feed','rate','events'].includes(st.teamSeg))st.teamSeg='feed';
 let h=`<div class="stack">${seg([['feed','Стрічка'],['rate','Рейтинг'],['events','Події']],st.teamSeg,'teamSeg')}`;
 h+=({feed:feedBody,rate:rateBody,events:eventsBody})[st.teamSeg]();
 return h+'</div>'}
function teamSeg(v){st.teamSeg=v;render();if(v==='rate')loadRating()}
function coachId(){const c=st.members.find(m=>m.is_coach);return c?c.id:null}
function feedBody(){
 const myG=st.me.group;
 const list=st.posts.filter(p=>{const a=memberById(p.author_id)||{};if(st.feedF==='all')return true;if(st.feedF==='group')return a.group_name===myG;return p.sport===st.feedF});
 let h=chipRow([['all','Усі'],['group','Моя група'],['bike','Вело'],['run','Біг'],['swim','Плавання'],['gym','Зал']],st.feedF,'feedF',true);
 if(!list.length)return h+emptyBox('Тут поки порожньо','Позначте тренування виконаним і поділіться ним: воно зʼявиться тут');
 return h+list.map(postCard).join('')}
function postCard(p){const a=memberById(p.author_id)||{};const mine=p.author_id===st.me.id;const likes=p.post_likes||[];const liked=likes.some(l=>l.user_id===st.me.id);const cm=(p.post_comments||[]).slice().sort((x,y)=>x.created_at<y.created_at?-1:1);
 return `<div class="card s12">
  <div class="row12">${avOf(p.author_id)}<div class="grow"><div class="t14 w6 ell">${esc(nameOf(p.author_id))}</div><div class="t12 ter">${ago(p.created_at)}${a.group_name?' · '+esc(a.group_name):''}</div></div>${p.section_id&&SEC_DEF[p.section_id]?`<span class="secpill" style="--sc:${secInfo(p.section_id).color}">${ic(secInfo(p.section_id).icon,14)} ${esc(secInfo(p.section_id).name)}</span>`:p.sport&&SPORT[p.sport]?`<span class="ico sm">${ic(SPORT[p.sport].i,18)}</span>`:`<span class="ico sm">${ic('cal',18)}</span>`}${mine||isCoach()?`<button class="ib" onclick="delPost(${p.id})" aria-label="Видалити">${ic('x',18)}</button>`:''}</div>
  <div class="t16">${esc(p.title)}</div>
  ${p.kind==='plan'&&p.body?`<div class="t14 sec" style="white-space:pre-line">${esc(p.body)}</div>`:p.body?`<div class="t14 sec">${esc(p.body)}</div>`:''}
  ${p.photo_path?(PHOTO_URL[p.photo_path]?`<img class="post-photo" src="${PHOTO_URL[p.photo_path]}" alt="Фото тренування" loading="lazy">`:`<div class="post-photo"></div>`):''}
  ${(p.stats||[]).length?`<div class="grid3">${p.stats.map(s=>`<div><div class="t16 num">${esc(s[0])}</div><div class="t12 ter">${esc(s[1])}</div></div>`).join('')}</div>`:p.kind==='workout'?`<div class="row t12 ter">${ic('eyeoff',16)} Цифри приховані налаштуваннями приватності</div>`:''}
  ${cm.length?`<div class="s8">${cm.map(c=>`<div class="t14"><b class="w6">${esc(nameOf(c.author_id).split(' ')[0])}</b> <span class="sec">${esc(c.body)}</span></div>`).join('')}</div>`:''}
  <div class="acts"><button class="act ${liked?'on':''}" onclick="like(${p.id})">${ic('heart',20)} ${likes.length||''}</button><button class="act" onclick="openSheet('comment',${p.id})">${ic('msg',20)} ${cm.length||''}</button></div></div>`}
function feedF(v){st.feedF=v;render()}
async function like(id){const p=st.posts.find(x=>x.id===id);const likes=p.post_likes=p.post_likes||[];const k=likes.findIndex(l=>l.user_id===st.me.id);
 try{if(k>=0){likes.splice(k,1);render();D(await sb.from('post_likes').delete().eq('post_id',id).eq('user_id',st.me.id))}else{likes.push({user_id:st.me.id});render();D(await sb.from('post_likes').insert({post_id:id,user_id:st.me.id}))}}catch(e){fail(e)}}
async function delPost(id){if(!confirm('Видалити публікацію?'))return;try{D(await sb.from('posts').delete().eq('id',id));st.posts=st.posts.filter(p=>p.id!==id);render()}catch(e){fail(e)}}
SHEETS.comment=id=>({title:'Коментар',body:`<div class="s12"><textarea class="inp" id="ctx" maxlength="1000" placeholder="Підтримайте одноклубника"></textarea><div class="chips">${['Сильно!','Так тримати','Гарний темп'].map(t=>`<button class="chip" onclick="$('#ctx').value='${t}'">${t}</button>`).join('')}</div></div>`,
 foot:`<button class="btn p" onclick="addComment(this,${id})">Надіслати</button>`});
async function addComment(btn,id){const t=$('#ctx').value.trim();if(!t)return;await busy(btn,async()=>{const c=D(await sb.from('post_comments').insert({post_id:id,author_id:st.me.id,body:t}).select().single());const p=st.posts.find(x=>x.id===id);(p.post_comments=p.post_comments||[]).push(c);closeAll();render();toast('Коментар додано');checkNewAch()})}

/* weekly rating: plan completion 70% + consistency 30% (not kilometres) */
st.rating=null;
async function loadRating(){try{st.rating=D(await sb.rpc('weekly_rating',{ws:wkIso(0)}));render()}catch(e){fail(e)}}
function rateList(){
 const kid=st.rateAge==='kid';let arr=(st.rating||[]).filter(a=>!(memberById(a.athlete_id)||{}).is_coach).filter(a=>kid?a.is_kid:!a.is_kid).map(a=>{const compl=a.planned?Math.min(100,Math.round(a.done/a.planned*100)):0;const cons=Math.round(Math.min(TODAY+1,a.active_days)/(TODAY+1)*100);return {id:a.athlete_id,name:a.full_name,group:a.group_name,sports:a.sports||[],compl,cons,score:Math.round(compl*.7+cons*.3)}});
 if(st.rateBy!=='all')arr=arr.filter(a=>['bike','run','swim','gym'].includes(st.rateBy)?a.sports.includes(st.rateBy):a.group===st.rateBy);
 arr.sort((x,y)=>y.score-x.score);return arr}
function rateBody(){
 const rm=seg([['week','Тиждень'],['month','Клуб · місяць']],st.rateMode,'rateMode');if(st.rateMode==='month')return rm+clubRateBody();
 if(!st.rating){loadRating();return rm+`<div class="empty">Завантаження…</div>`}
 const arr=rateList();const myId=st.me.id;
 let h=rm+seg([['adult','Дорослі'],['kid','Діти']],st.rateAge,'rateAge')+chipRow([['all','Уся команда'],['bike','Вело'],['run','Біг'],['swim','Плавання'],['Шосе','Шосе'],['Тріатлон','Тріатлон'],['Новачки','Новачки']],st.rateBy,'rateBy',true);
 h+=`<div class="t12 ter">Тиждень ${weekRange(0)} · рахуємо виконання плану (70%) і регулярність (30%), а не кілометри</div>`;
 if(!arr.length)return h+emptyBox('Нікого в цьому фільтрі');
 h+=`<div class="list">${arr.map((a,k)=>`<div class="li" style="${a.id===myId?'background:var(--acc-soft)':''}"><div class="t16 num ${k<3?'acc':'ter'}" style="width:20px;text-align:center">${k+1}</div><span class="av sm ${a.id===myId?'me':''}">${avIn(a.id,initials(a.name))}</span><div class="grow"><div class="t14 w6 ell">${esc(a.name)}${a.id===myId?' · ви':''}</div><div class="t12 sec">План ${a.compl}% · регулярність ${a.cons}%</div></div><div class="t16 num">${a.score}</div></div>`).join('')}</div>`;
 return h}
function rateAge(v){st.rateAge=v;st.rateBy='all';render()}
function rateBy(v){st.rateBy=v;render()}

/* events: rides, challenge, lessons */
function rideWhen(r){if(!r||!r.starts_at)return '';const d=new Date(r.starts_at);return DAYS_FULL[(d.getDay()+6)%7]+', '+fmtDate(d)+' · '+hhmm(r.starts_at)}
function localDT(ts){if(!ts)return '';const d=new Date(ts);const z=new Date(d.getTime()-d.getTimezoneOffset()*6e4);return z.toISOString().slice(0,16)}
function rideIsTest(r){return /\[ТЕСТ\]/i.test((r&&r.title)||'')}
function rideEdited(r){return !!(r&&r.updated_by)}
function canCreateRide(){return !!(st.coach||(typeof coachSecs==='function'&&coachSecs().length))}
function canManageRide(r){if(!r||!st.me)return false;if(st.coach)return true;const secs=typeof coachSecs==='function'?coachSecs():[];if(r.section_id&&secs.includes(r.section_id))return true;if(r.created_by===st.me.id&&r.section_id&&secs.length)return true;return false}
function rideSecOptions(){const all=!!st.coach;const mine=typeof coachSecs==='function'?coachSecs():[];const o=all?[['','Уся команда']]:[];(typeof SEC_ORDER!=='undefined'?SEC_ORDER:[]).filter(s=>all||mine.includes(s)).forEach(s=>o.push([s,(typeof secInfo==='function'?secInfo(s).name:s)]));return o}
function rideSecSet(btn){st._rideSec=btn.dataset.s||'';btn.parentNode.querySelectorAll('.chip').forEach(c=>c.classList.toggle('on',c===btn))}
function rideForm(r){
 const opts=rideSecOptions();
 const cur=r?(r.section_id||''):(opts.some(x=>x[0]==='')?'':(opts[0]?opts[0][0]:''));
 st._rideSec=cur;
 const chips=opts.length?`<div class="field"><label>Для кого</label><div class="chips" id="rideSecs">${opts.map(([id,name])=>`<button type="button" class="chip ${id===cur?'on':''}" data-s="${id}" onclick="rideSecSet(this)">${esc(name)}</button>`).join('')}</div></div>`:'';
 return `<div class="stack"><div class="field"><label>Назва</label><input class="inp" id="nrt" maxlength="80" placeholder="Затока, 120 км" value="${r?esc(r.title):''}"></div>
 <div class="field"><label>Дата і час</label><input class="inp" id="nrd" type="datetime-local" value="${r?esc(localDT(r.starts_at)):''}"></div>
 <div class="field"><label>Місце збору</label><input class="inp" id="nrp" maxlength="120" placeholder="Аркадія, біля колони" value="${r?esc(r.place||''):''}"></div>
 <div class="field"><label>Опис</label><textarea class="inp" id="nrx" rows="3" maxlength="500" placeholder="Темп 28–30, що взяти з собою">${r?esc(r.details||''):''}</textarea></div>
 ${chips}</div>`}
function rideReadForm(){const t=($('#nrt')&&$('#nrt').value||'').trim(),d=$('#nrd')&&$('#nrd').value||'',place=($('#nrp')&&$('#nrp').value||'').trim(),details=($('#nrx')&&$('#nrx').value||'').trim(),section_id=st._rideSec||null;return {t,d,place,details,section_id:section_id||null}}
function rideMarks(r){const bits=[];if(r.cancelled_at)bits.push('<span class="tag bad">Скасовано</span>');else if(rideEdited(r))bits.push('<span class="tag">змінено</span>');if(r.section_id&&typeof secInfo==='function'){const s=secInfo(r.section_id);bits.push(`<span class="tag">${esc(s.name||r.section_id)}</span>`)}return bits.length?`<div class="row" style="gap:6px;flex-wrap:wrap;margin-top:4px">${bits.join('')}</div>`:''}
function upRides(){return st.rides.filter(r=>!r.starts_at||new Date(r.starts_at)>Date.now()-6*36e5||(r.cancelled_at&&new Date(r.cancelled_at)>Date.now()-2*864e5))}
function rideCard(r){const g=(r.ride_participants||[]).map(x=>x.user_id);const me_=g.includes(st.me.id);const sub=[rideWhen(r),r.place].filter(Boolean).map(esc).join(' · ');const go=r.cancelled_at?`<span class="tag bad">Скасовано</span>`:`<button class="btn ${me_?'s':'p'} sm" style="width:auto;min-width:96px" onclick="toggleRide(this,${r.id})">${me_?ic('check',18)+' Їду':ic('plus',18)+' Їду'}</button>`;
 return `<div class="card s12 ${r.cancelled_at?'dim':''}"><div class="row12"><span class="ico a">${ic('bike',20)}</span><div class="grow"><div class="t16">${esc(r.title)}</div><div class="t14 sec">${sub}${!r.place&&r.details?' · '+esc(r.details):''}</div>${r.place&&r.details?`<div class="t12 ter">${esc(r.details)}</div>`:''}${rideMarks(r)}</div></div>
  <div class="between"><button class="row" style="background:none;border:0;min-height:44px;color:inherit" onclick="openSheet('ride',${r.id})"><div class="avstack">${g.slice(0,5).map(id=>avOf(id)).join('')}</div><span class="t12 sec">${g.length} їдуть</span></button>
  <div class="row" style="gap:8px;flex-shrink:0">${canManageRide(r)?`<button class="btn t sm" style="width:auto" onclick="openSheet('editRide',${r.id})">Редагувати</button>`:''}${go}</div></div></div>`}
function todayRides(){const up=upRides().filter(r=>!r.starts_at||new Date(r.starts_at)<Date.now()+8*864e5);return up.length?`<div class="between"><div class="over">Командні заїзди</div><button class="btn t sm" style="width:auto" onclick="goClub('events')">Усі події</button></div>`+up.map(rideCard).join(''):''}
function eventsBody(){
 const up=upRides();
 const manage=isCoach()?`<button class="btn t sm" style="width:auto" onclick="go('events')">Керувати</button>`:(canCreateRide()?`<button class="btn t sm" style="width:auto" onclick="openSheet('newRide')">Нова подія</button>`:'');
 let h=`<div class="between"><div class="over">Командні заїзди</div>${manage}</div>`+(up.length?up.map(rideCard).join(''):emptyBox('Заїздів поки немає','Тренер додасть найближчий'));
 if(0)h+=(up.length?up.map(r=>{const g=(r.ride_participants||[]).map(x=>x.user_id);const me_=g.includes(st.me.id);return `<div class="card s12"><div class="t16">${esc(r.title)}</div><div class="t14 sec">${esc(rideWhen(r))}${r.details?' · '+esc(r.details):''}</div>
  <div class="between"><button class="row" style="background:none;border:0;min-height:44px;color:inherit" onclick="openSheet('ride',${r.id})"><div class="avstack">${g.slice(0,5).map(id=>avOf(id)).join('')}</div><span class="t12 sec">${g.length} їдуть</span></button>
  <button class="btn ${me_?'s':'p'} sm" onclick="toggleRide(this,${r.id})">${me_?ic('check',18)+' Їду':ic('plus',18)+' їду'}</button></div></div>`}).join(''):emptyBox('Заїздів поки немає','Тренер додасть найближчий'));
 const c=st.challenges[0];
 if(c)h+=`<div class="over">Челендж місяця</div><div class="card s12"><div class="t16">${esc(c.title)}</div>${bar(c.cur/c.goal*100)}<div class="t12 sec">${fmtNum(c.cur)} з ${fmtNum(c.goal)} ${{km:'км',days:'днів',hours:'год',workouts:'тренувань'}[c.metric]}</div></div>`;
 h+=`<div class="over">Міні-уроки</div><div class="hscroll">${LESSONS.map((l,k)=>`<button class="lesson" onclick="openSheet('lesson',${k})"><span class="ico a sm">${ic('book',18)}</span><div class="t16">${l.t}</div><div class="t12 ter">${l.m} читання</div></button>`).join('')}</div>`;
 return h}
async function toggleRide(btn,id){const r=st.rides.find(x=>x.id===id);if(!r)return;if(r.cancelled_at)return toast('Подію скасовано','info');const ps=r.ride_participants=r.ride_participants||[];const k=ps.findIndex(x=>x.user_id===st.me.id);
 await busy(btn,async()=>{if(k>=0){D(await sb.from('ride_participants').delete().eq('ride_id',id).eq('user_id',st.me.id));ps.splice(k,1)}else{D(await sb.from('ride_participants').insert({ride_id:id,user_id:st.me.id}));ps.push({user_id:st.me.id});toast('Ви в списку учасників')}});render()}
SHEETS.ride=id=>{const r=st.rides.find(x=>x.id===id);if(!r)return {title:'Учасники',body:''};const g=(r.ride_participants||[]).map(x=>x.user_id);return {title:'Учасники',body:`<div class="s12"><div class="t14 sec">${esc(r.title)} · ${esc(rideWhen(r))}${r.place?' · '+esc(r.place):''}${r.cancelled_at?' · скасовано':''}</div>${g.length?`<div class="list">${g.map(u=>li({left:avOf(u),t:esc(nameOf(u)),s:(memberById(u)||{}).group_name||'',right:''})).join('')}</div>`:emptyBox('Ще ніхто не відмітився')}</div>`}};
SHEETS.newRide=()=>({title:'Командна подія',body:rideForm(null),foot:`<button class="btn p" onclick="addRide(this)">Створити</button>`});
SHEETS.editRide=id=>{const r=st.rides.find(x=>x.id===id);if(!r)return {title:'Подія',body:''};return {title:'Редагувати подію',body:rideForm(r),foot:`<div class="stack" style="gap:8px"><button class="btn p" onclick="saveRide(this,${r.id})">Зберегти</button>${r.cancelled_at?`<button class="btn s" onclick="restoreRide(this,${r.id})">Відновити подію</button>`:`<button class="btn s" onclick="cancelRide(this,${r.id})">Скасувати подію</button>`}<button class="btn d" onclick="delRide(${r.id})">Видалити</button></div>`}};
function ridePayload(f){return {title:f.t,details:f.details,place:f.place,starts_at:new Date(f.d).toISOString(),section_id:f.section_id}}
function rideUpsertLocal(r){const i=st.rides.findIndex(x=>x.id===r.id);if(i>=0){r.ride_participants=r.ride_participants||st.rides[i].ride_participants||[];st.rides[i]=r}else st.rides.push(r);st.rides.sort((a,b)=>(a.starts_at||'')<(b.starts_at||'')?-1:1)}
async function addRide(btn){const f=rideReadForm();if(!f.t||!f.d)return toast('Вкажіть назву і дату','info');if(!st.coach&&!f.section_id)return toast('Оберіть секцію','info');await busy(btn,async()=>{const r=D(await sb.from('rides').insert(ridePayload(f)).select('*, ride_participants(user_id)').single());rideUpsertLocal(r);
 if(!rideIsTest(r)&&!r.section_id)await sb.from('messages').insert({kind:'announce',body:'Новий командний заїзд: '+r.title+', '+rideWhen(r)+(r.place?'. '+r.place:'')+'. Відмічайтесь «Їду» на головній або в Секції → Клуб → Події.'});
 closeAll();render();toast('Подію створено')})}
async function saveRide(btn,id){const r=st.rides.find(x=>x.id===id);const f=rideReadForm();if(!f.t||!f.d)return toast('Вкажіть назву і дату','info');if(!st.coach&&!f.section_id)return toast('Оберіть секцію','info');await busy(btn,async()=>{const u=D(await sb.from('rides').update(ridePayload(f)).eq('id',id).select('*, ride_participants(user_id)').single());rideUpsertLocal(u);closeAll();render();
 const told=!rideIsTest(u)&&(u.title!==r.title||u.place!==(r.place||'')||u.section_id!==(r.section_id||null)||+new Date(u.starts_at)!==+new Date(r.starts_at));
 toast(told?'Збережено. Учасників повідомлено':'Збережено')})}
async function cancelRide(btn,id){if(!confirm('Скасувати подію? Вона залишиться в списку як скасована. Учасники отримають сповіщення.'))return;await busy(btn,async()=>{const u=D(await sb.from('rides').update({cancelled_at:new Date().toISOString()}).eq('id',id).select('*, ride_participants(user_id)').single());rideUpsertLocal(u);closeAll();render();toast(rideIsTest(u)?'Подію скасовано':'Подію скасовано. Учасників повідомлено')})}
async function restoreRide(btn,id){if(!confirm('Відновити подію?'))return;await busy(btn,async()=>{const u=D(await sb.from('rides').update({cancelled_at:null}).eq('id',id).select('*, ride_participants(user_id)').single());rideUpsertLocal(u);closeAll();render();toast('Подію відновлено')})}
async function delRide(id){const r=st.rides.find(x=>x.id===id);if(!confirm('Видалити подію остаточно? '+(r&&r.cancelled_at?'':'Учасники отримають сповіщення.')))return;try{D(await sb.from('rides').delete().eq('id',id));st.rides=st.rides.filter(x=>x.id!==id);closeAll();render();toast('Подію видалено')}catch(e){fail(e)}}
SHEETS.lesson=k=>({title:LESSONS[k].t,body:`<div class="s12"><div class="t12 ter">${LESSONS[k].m} читання</div><div class="t16" style="font-weight:400;line-height:24px">${LESSONS[k].body}</div></div>`,foot:`<button class="btn s" onclick="closeAll()">Зрозуміло</button>`});

/* chat: team + private with coach */
function msgBubble(m,showWho){const mine=m.sender_id===st.me.id;if(m.kind==='announce')return `<div class="note">${ic('mega',20)}<span><b style="color:var(--tx)">Оголошення тренера</b> · ${hhmm(m.created_at)}<br>${esc(m.body)}</span></div>`;
 return `<div class="msg ${mine?'me':'them'}">${!mine&&showWho?`<div class="who">${esc(nameOf(m.sender_id).split(' ')[0])} · ${hhmm(m.created_at)}</div>`:''}<span style="white-space:pre-line">${esc(m.body)}</span></div>`}
function chatBody(){const cid=coachId();
 let h=seg([['team','Команда'],['coach','Тренер']],st.chatSeg,'chatSeg');
 if(st.chatSeg==='coach')return h+coachesCard(null,'Тренери клубу')+dmThread(cid);
 return h+`<div class="s8" style="display:flex;flex-direction:column">${st.chat.length?st.chat.slice(-100).map(m=>msgBubble(m,true)).join(''):emptyBox('Напишіть першим','Тут спілкується вся команда')}</div>
 <div class="composer"><input class="inp" id="tchat" maxlength="4000" placeholder="Повідомлення команді" onkeydown="if(event.key==='Enter')sendTeam(this)"><button class="sendb" onclick="sendTeam(this)" aria-label="Надіслати">${ic('send',20)}</button></div>`}
function chatSeg(v){st.chatSeg=v;render();if(v==='team'){const m=$('main');if(m)setTimeout(()=>m.scrollTop=m.scrollHeight,0)}}
function dmWith(id){return st.dms.filter(m=>(m.sender_id===id&&m.recipient_id===st.me.id)||(m.sender_id===st.me.id&&m.recipient_id===id))}
function dmThread(id){if(!id)return emptyBox('Тренер ще не підключений');const th=dmWith(id);
 return `<div class="s8" style="display:flex;flex-direction:column">${th.length?th.map(m=>msgBubble(m,false)).join(''):emptyBox('Напишіть '+esc(nameOf(id).split(' ')[0]),'Особисте повідомлення бачите лише ви двоє')}</div>
 <div class="composer"><input class="inp" id="dmin" maxlength="4000" placeholder="Повідомлення" onkeydown="if(event.key==='Enter')sendDm(this,'${id}')"><button class="sendb" onclick="sendDm(this,'${id}')" aria-label="Надіслати">${ic('send',20)}</button></div>`}
async function sendTeam(el){const i=$('#tchat');const v=i.value.trim();if(!v)return;i.value='';try{const m=D(await sb.from('messages').insert({kind:'chat',body:v}).select().single());if(!st.chat.some(x=>x.id===m.id))st.chat.push(m);render();const n=$('#tchat');if(n)n.focus()}catch(e){i.value=v;fail(e)}}
async function sendDm(el,id){const i=$('#dmin');const v=i.value.trim();if(!v)return;i.value='';try{const m=D(await sb.from('messages').insert({kind:'dm',recipient_id:id,body:v}).select().single());if(!st.dms.some(x=>x.id===m.id))st.dms.push(m);render();renderSheet();const n=$('#dmin');if(n)n.focus()}catch(e){i.value=v;fail(e)}}
SHEETS.dm=id=>({title:esc(nameOf(id)),full:true,body:dmThread(id)});
