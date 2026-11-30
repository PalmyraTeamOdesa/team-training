/* ===================== v12: activity feed «Стрічка» (workouts + posts, stories, detail with map/charts, profiles, compose) ===================== */
Object.assign(I,{
 feed:'<path d="M4 5a1 1 0 0 1 1-1h11a1 1 0 0 1 1 1v14a2 2 0 0 0 2 2H6a2 2 0 0 1-2-2Z"/><path d="M17 8h2a1 1 0 0 1 1 1v10a2 2 0 0 1-2 2"/><path d="M8 8h5M8 12h5M8 16h3"/>',
 camera:'<path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3Z"/><circle cx="12" cy="13" r="3.5"/>',
 clap:'<path d="M8.2 10.6 5.9 8.3a1.4 1.4 0 0 0-2 2l5.3 5.3a5.3 5.3 0 0 0 7.5 0l.6-.6a5.3 5.3 0 0 0 0-7.5l-3.2-3.2a1.4 1.4 0 0 0-2 2l.9.9"/><path d="M11 8.1 8.6 5.7a1.4 1.4 0 0 0-2 2l3.4 3.4"/><path d="M15.8 3.2l.6-1.6M18.6 5l1.5-.9M19.8 8.3h1.7"/>',
 expand:'<path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/>',
 img:'<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-5-5L5 21"/>',
 trash:'<path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/>'});

const FD_PAGE=12,FD_DAYS=7,FP_DAYS=30;
const FD={scope:(()=>{try{const v=localStorage.getItem('fdScope');return ['team','section','follow'].includes(v)?v:'team'}catch(e){return 'team'}})(),sport:'all',items:[],more:true,loading:false,loaded:false,err:null,stories:[],seq:0,refreshing:false,at:0,axis:'d'};
const FLOG={},FPOST={},FPROF={};let _flogQ={};
const MON_SH=['січ.','лют.','бер.','квіт.','трав.','черв.','лип.','серп.','вер.','жовт.','лист.','груд.'];
function fdActive(){return st.screen==='app'&&(isCoach()?st.ctab:st.tab)==='feed'}
function fdMember(){return isCoach()||!!(st.me&&st.me.status==='active')}

/* ---------- formatting ---------- */
function fdDayKey(ts){return iso(new Date(ts))}
function fdDayLabel(k){const t=iso(new Date());if(k===t)return 'Сьогодні';const y=new Date();y.setDate(y.getDate()-1);if(k===iso(y))return 'Вчора';const d=parseIso(k);return DAYS[idxOfIso(k)]+' '+d.getDate()+' '+MON_SH[d.getMonth()]}
function fdWhen(ts){const k=fdDayKey(ts);const l=fdDayLabel(k);return (l==='Сьогодні'||l==='Вчора'?l:fmtDate(parseIso(k)))+' · '+hhmm(ts)}
function fdKm(x){if(!(+x.distance>0))return null;const km=x.sport==='swim'?x.distance/1000:+x.distance;return km.toFixed(1).replace('.',',')+' км'}
function fdDur(m){m=Math.round(+m||0);if(!m)return null;if(m<60)return m+' хв';return Math.floor(m/60)+':'+String(m%60).padStart(2,'0')}
function fdMs(s){s=Math.round(+s||0);return Math.floor(s/60)+':'+String(s%60).padStart(2,'0')}
function fdHms(s){s=Math.round(s);const h=Math.floor(s/3600),m=Math.floor(s%3600/60),x=s%60;return (h?h+':'+String(m).padStart(2,'0'):m)+':'+String(x).padStart(2,'0')}
function fdSpeed(x){if(x.details&&+x.details.avg_speed>0&&x.sport!=='swim')return (+x.details.avg_speed).toFixed(1).replace('.',',');const sec=+x.moving_sec||(+x.duration_min||0)*60;if(!(+x.distance>0)||!(sec>0)||x.sport==='swim')return null;const v=+x.distance/(sec/3600);return v.toFixed(1).replace('.',',')}
function fdSecName(x){const secs=x.secs||[];const pick=secs.find(id=>(secInfo(id).sport||id)===x.sport)||secs[0];if(pick)return secInfo(pick).name||'';const m=memberById(x.author);return m&&m.is_coach?'Тренер':(m&&m.group_name)||''}
function fdStats(x){const s=[];const add=(v,l)=>{if(v!=null&&v!=='')s.push([v,l])};
 if(!x.full){add(fdDur(x.duration_min),'Час');return s}
 if(x.sport==='gym'){add(fdDur(x.duration_min),'Час');if(x.avg_hr)add(x.avg_hr+'','Пульс сер.');if(x.kcal)add(x.kcal+'','ккал');if(x.tss)add(x.tss+'','TSS');return s.slice(0,4)}
 add(fdKm(x),'Дистанція');add(fdDur(x.duration_min),'Час');
 if(x.sport==='bike'){if(x.np||x.avg_power)add((x.np||x.avg_power)+' Вт',x.np?'NP':'Потужність');else add(fdSpeed(x),'км/год')}
 else if(x.pace_sec)add(fdMs(x.pace_sec),x.sport==='swim'?'Темп /100 м':'Темп /км');
 if(x.sport!=='swim'&&x.elevation_m)add(x.elevation_m+' м','Набір');else if(x.avg_hr&&s.length<4)add(x.avg_hr+'','Пульс');
 if(s.length<4&&x.sport==='bike'&&(x.np||x.avg_power)&&fdSpeed(x))add(fdSpeed(x),'км/год');if(s.length<4&&x.avg_hr&&!s.some(z=>z[1]==='Пульс'))add(x.avg_hr+'','Пульс');
 return s.slice(0,4)}

/* ---------- data ---------- */
async function feedLoad(reset){if(!fdMember())return;if(FD.loading&&!reset)return;const seq=++FD.seq;FD.loading=true;FD.err=null;
 const last=reset?null:FD.items[FD.items.length-1];
 try{const [page,stories]=await Promise.all([
   sb.rpc('feed_page',{p_scope:FD.scope,p_sport:FD.sport==='all'?null:FD.sport,p_before_ts:last?last.ts:null,p_before_key:last?last.key:null,p_limit:FD_PAGE,p_days:FD_DAYS}),
   reset?sb.rpc('feed_stories'):Promise.resolve(null)]);
  if(seq!==FD.seq)return;const arr=D(page)||[];
  FD.items=reset?arr:FD.items.concat(arr.filter(x=>!FD.items.some(y=>y.type===x.type&&y.id===x.id)));
  FD.more=arr.length===FD_PAGE;if(stories)FD.stories=D(stories)||[];FD.loaded=true;FD.at=Date.now();fdSign(arr)}
 catch(e){if(seq===FD.seq){FD.err=e;console.warn(e)}}
 finally{if(seq===FD.seq){FD.loading=false;FD.refreshing=false;if(fdActive())render()}}}
function feedRefresh(){if(FD.refreshing)return;FD.refreshing=true;render();feedLoad(true)}
function feedOnTab(){if(!FD.loaded&&!FD.loading)feedLoad(true);else if(Date.now()-FD.at>60000&&!FD.loading)feedLoad(true)}
function fdScope(v){if(FD.scope===v)return;FD.scope=v;try{localStorage.setItem('fdScope',v)}catch(e){}FD.items=[];FD.loaded=false;feedLoad(true);render()}
function fdSport(v){if(FD.sport===v)return;FD.sport=v;FD.items=[];FD.loaded=false;feedLoad(true);render()}
async function fdSign(items){const paths=[];(items||[]).forEach(x=>(x.photos||[]).forEach(p=>{if(p&&!PHOTO_URL[p]&&!paths.includes(p))paths.push(p)}));if(!paths.length)return;
 try{const {data}=await sb.storage.from('photos').createSignedUrls(paths,3600);(data||[]).forEach(x=>{if(x.signedUrl)PHOTO_URL[x.path]=x.signedUrl});render()}catch(e){console.warn(e)}}
function fdEach(type,id,fn){FD.items.forEach(x=>{if(x.type===type&&x.id===id)fn(x)});Object.values(FPROF).forEach(P=>(P.items||[]).forEach(x=>{if(x.type===type&&x.id===id)fn(x)}));
 if(type==='log'&&FLOG[id]&&!FLOG[id].missing)fn(FLOG[id]);if(type==='post'&&FPOST[id]&&!FPOST[id].missing)fn(FPOST[id])}
function fdFind(type,id){if(type==='log'&&FLOG[id]&&!FLOG[id].missing)return FLOG[id];if(type==='post'&&FPOST[id]&&!FPOST[id].missing)return FPOST[id];
 return FD.items.find(x=>x.type===type&&x.id===id)||Object.values(FPROF).flatMap(P=>P.items||[]).find(x=>x.type===type&&x.id===id)}

/* ---------- reactions ---------- */
const _fdPend=new Set();
async function fdReact(type,id,kind){const k=type+id+kind;if(_fdPend.has(k))return;const x=fdFind(type,id);if(!x)return;
 if(kind==='kudos'&&x.author===st.me.id){toast('Кудос дають іншим. Свої тренування не можна','info');return}
 const flag=kind==='like'?'my_like':'my_kudos',cnt=kind==='like'?'likes':'kudos';const on=!x[flag];
 const apply=v=>fdEach(type,id,y=>{if(!!y[flag]===v)return;y[flag]=v;y[cnt]=Math.max(0,(+y[cnt]||0)+(v?1:-1));const arr=kind==='like'?'like_users':'kudos_users';if(Array.isArray(y[arr]))y[arr]=v?y[arr].concat(st.me.id):y[arr].filter(u=>u!==st.me.id)});
 apply(on);_fdPend.add(k);render();
 try{if(type==='log'){if(on)D(await sb.from('workout_reactions').insert({log_id:id,user_id:st.me.id,kind}));else D(await sb.from('workout_reactions').delete().eq('log_id',id).eq('user_id',st.me.id).eq('kind',kind))}
  else{if(on)D(await sb.from('post_likes').insert({post_id:id,user_id:st.me.id}));else D(await sb.from('post_likes').delete().eq('post_id',id).eq('user_id',st.me.id))}
  if(navigator.vibrate&&on)try{navigator.vibrate(8)}catch(e){}}
 catch(e){if(!(e&&e.code==='23505')){apply(!on);fail(e,'Не вдалося зберегти реакцію')}}
 finally{_fdPend.delete(k);render()}}
function fdActs(x,big){const own=x.author===st.me.id;const t=x.type,id=x.id;
 return `<div class="facts${big?' big':''}" onclick="event.stopPropagation()">
  <button class="fact like ${x.my_like?'on':''}" onclick="fdReact('${t}',${id},'like')" aria-label="Вподобайка" aria-pressed="${!!x.my_like}">${ic('heart',20)}<span>${+x.likes||''}</span></button>
  ${t==='log'?`<button class="fact kudos ${x.my_kudos?'on':''} ${own?'own':''}" onclick="fdReact('log',${id},'kudos')" aria-label="Кудос" aria-pressed="${!!x.my_kudos}">${ic('clap',20)}<span>${+x.kudos||''}</span></button>`:''}
  <button class="fact" onclick="fdOpen('${t}',${id},1)" aria-label="Коментарі">${ic('msg',20)}<span>${+x.comments||''}</span></button></div>`}

/* ---------- route thumbnails ---------- */
function fdProj(pts,W,H,pad){let a=1e9,b=-1e9,c=1e9,d=-1e9;const k=Math.cos((pts.reduce((s,p)=>s+p[0],0)/pts.length)*Math.PI/180)||1;
 const P=pts.map(p=>[p[1]*k,-p[0]]);P.forEach(p=>{a=Math.min(a,p[0]);b=Math.max(b,p[0]);c=Math.min(c,p[1]);d=Math.max(d,p[1])});
 const s=Math.min((W-2*pad)/((b-a)||1e-9),(H-2*pad)/((d-c)||1e-9));const ox=(W-(b-a)*s)/2,oy=(H-(d-c)*s)/2;
 return P.map(p=>[(p[0]-a)*s+ox,(p[1]-c)*s+oy])}
function fdThumb(x){const r=x.route&&x.route.p;
 if(r&&r.length>1){const P=fdProj(r,72,72,9);const dd='M'+P.map(p=>p[0].toFixed(1)+' '+p[1].toFixed(1)).join('L');
  return `<div class="fthumb" aria-hidden="true"><svg viewBox="0 0 72 72" width="72" height="72"><defs><pattern id="fg" width="12" height="12" patternUnits="userSpaceOnUse"><path d="M12 0H0V12" fill="none" stroke="rgba(255,255,255,.05)"/></pattern></defs><rect width="72" height="72" fill="url(#fg)"/><path d="${dd}" fill="none" stroke="rgba(124,149,255,.35)" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/><path d="${dd}" fill="none" stroke="#C9D3FF" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/><circle cx="${P[0][0].toFixed(1)}" cy="${P[0][1].toFixed(1)}" r="2.4" fill="#3DD68C"/><circle cx="${P[P.length-1][0].toFixed(1)}" cy="${P[P.length-1][1].toFixed(1)}" r="2.4" fill="#F47C7C"/></svg></div>`}
 if(x.photos&&x.photos.length&&PHOTO_URL[x.photos[0]])return `<div class="fthumb"><img src="${esc(PHOTO_URL[x.photos[0]])}" alt="" loading="lazy"></div>`;
 if(x.sport==='swim')return `<div class="fthumb pool" aria-hidden="true"></div>`;
 return `<div class="fthumb ico-t" aria-hidden="true">${ic((SPORT[x.sport]||SPORT.bike).i,26)}</div>`}
function fdSportIco(s){const c={bike:'#7C95FF',run:'#3DD68C',swim:'#2DC7D6',gym:'#B99BF7'}[s]||'#9BA4B4';return `<span class="fsport" style="--c:${c}">${ic((SPORT[s]||{i:'cal'}).i,18)}</span>`}

/* ---------- cards ---------- */
function fdHead(x,right){return `<div class="fhead"><button class="fav" onclick="event.stopPropagation();fdProfile('${x.author}')" aria-label="Профіль">${avOf(x.author,'sm')}</button>
 <div class="grow" style="min-width:0"><div class="t14 w6 ell">${esc(nameOf(x.author))}</div><div class="t12 ter ell">${(s=>s?esc(s)+' · ':'')(fdSecName(x))}${hhmm(x.ts)}</div></div>${right||''}</div>`}
function fdCard(x){if(x.type==='post')return fdPostCard(x);const S=fdStats(x);
 return `<div class="card fcard tapc" onclick="fdOpen('log',${x.id})">${fdHead(x,fdSportIco(x.sport))}
  <div class="t16 w6 ftitle">${esc(x.title||(SPORT[x.sport]||{}).n||'Тренування')}</div>
  ${x.full&&typeof actTags==='function'&&actTags(x).length?`<div class="ftags">${actTags(x).slice(0,4).map(t=>`<span>${esc(t)}</span>`).join('')}</div>`:''}
  <div class="fbody"><div class="fstats">${S.map(s=>`<div><div class="t14 w7 num">${esc(s[0])}</div><div class="t11 ter">${esc(s[1])}</div></div>`).join('')}</div>${fdThumb(x)}</div>
  ${!x.full?`<div class="row t12 ter">${ic('eyeoff',14)} Цифри приховані налаштуваннями приватності</div>`:''}
  ${x.caption?`<div class="t14 sec fcap">${esc(x.caption)}</div>`:''}
  ${(x.photos||[]).length?`<div class="t12 ter row">${ic('img',14)} ${x.photos.length} фото</div>`:''}
  ${fdActs(x)}</div>`}
function fdPostCard(x){const ph=x.photos||[];const sp=x.section_id&&SEC_DEF[x.section_id]?`<span class="secpill" style="--sc:${secInfo(x.section_id).color}">${ic(secInfo(x.section_id).icon,14)} ${esc(secInfo(x.section_id).name)}</span>`:x.sport?fdSportIco(x.sport):`<span class="fsport" style="--c:#B99BF7">${ic('camera',18)}</span>`;
 return `<div class="card fcard tapc" onclick="fdOpen('post',${x.id})">${fdHead(x,sp)}
  ${x.title?`<div class="t16 w6 ftitle">${esc(x.title)}</div>`:''}${x.body?`<div class="t14 sec fcap">${esc(x.body)}</div>`:''}
  ${ph.length?`<div class="fphoto">${PHOTO_URL[ph[0]]?`<img src="${esc(PHOTO_URL[ph[0]])}" alt="Фото" loading="lazy">`:''}${ph.length>1?`<b>+${ph.length-1}</b>`:''}</div>`:''}
  ${(x.stats||[]).length?`<div class="fstats">${x.stats.slice(0,4).map(s=>`<div><div class="t14 w7 num">${esc(s[0])}</div><div class="t11 ter">${esc(s[1])}</div></div>`).join('')}</div>`:''}
  ${fdActs(x)}</div>`}
function fdGroups(items){let h='',cur='';items.forEach(x=>{const k=fdDayKey(x.ts);if(k!==cur){cur=k;h+=`<div class="fday">${fdDayLabel(k)}</div>`}h+=fdCard(x)});return h}
function fdSkel(){return Array.from({length:3},()=>`<div class="card fcard skel"><div class="fhead"><span class="av sm"></span><div class="grow"><i></i><i class="s"></i></div></div><i class="l"></i><div class="fbody"><div class="fstats"><i></i><i></i><i></i></div><div class="fthumb"></div></div></div>`).join('')}

/* ---------- feed screen ---------- */
function fdStories(){const me_=st.me.id;const mine=FD.stories.some(s=>s.id===me_);const ids=FD.stories.map(s=>s.id).filter(id=>id!==me_&&memberById(id));
 return `<div class="fstories" role="list"><button class="fst" onclick="fdCompose()" role="listitem"><span class="fst-av ${mine?'fring':''}">${avOf(me_,'lg')}<i class="fst-plus">${ic('plus',14)}</i></span><span class="ell">Ви</span></button>
  ${ids.map(id=>`<button class="fst" onclick="fdProfile('${id}')" role="listitem"><span class="fst-av fring">${avOf(id,'lg')}</span><span class="ell">${esc(shortName(id))}</span></button>`).join('')}</div>`}
function feedView(){
 if(!fdMember())return `<div class="stack">${typeof pendingBanner==='function'?pendingBanner():''}${emptyBox('Стрічка відкриється після підтвердження')}</div>`;
 if(!FD.loaded&&!FD.loading&&!FD.err)setTimeout(()=>feedLoad(true),0);
 let h=`<div class="fd"><div class="fd-ptr ${FD.refreshing?'on':''}" id="fdptr">${FD.refreshing?'<span class="spin"></span>':ic('refresh',20)}</div>${fdStories()}
  ${seg([['team','Уся команда'],['section','Моя секція'],['follow','Підписки']],FD.scope,'fdScope')}
  ${chipRow([['all','Усі'],['bike','Вело'],['run','Біг'],['swim','Плавання']],FD.sport,'fdSport',true)}`;
 if(FD.err&&!FD.items.length)h+=`<div class="empty"><div class="t16" style="color:var(--tx)">Не вдалося завантажити стрічку</div><button class="btn s sm" style="margin-top:12px" onclick="FD.err=null;feedLoad(true);render()">${ic('refresh',18)} Спробувати ще</button></div>`;
 else if(!FD.loaded)h+=fdSkel();
 else if(!FD.items.length)h+=FD.scope==='follow'?emptyBox('Ви ще ні на кого не підписані','Відкрийте профіль спортсмена (натисніть на аватарку) і натисніть «Стежити»'):FD.scope==='section'?emptyBox('У вашій секції за 7 днів тиші',memberSecs().length?'Тут зʼявляться тренування учасників ваших секцій':'Ви ще не в секції. Оберіть її у вкладці «Секції»'):emptyBox('За 7 днів тренувань ще немає','Синхронізуйте Strava, імпортуйте файл або позначте тренування виконаним');
 else h+=fdGroups(FD.items);
 if(FD.loaded&&FD.items.length){if(FD.more)h+=`<div class="fmore">${FD.loading?'<span class="spin"></span> Завантажуємо старіші…':`<button class="btn t sm" onclick="feedLoad(false);render()">Показати старіші</button>`}</div>`;
  else h+=`<div class="fend">${ic('clock',18)} Стрічка зберігає останні 7 днів</div>`}
 return h+`</div><button class="fab" onclick="fdCompose()" aria-label="Новий допис">${ic('plus',28)}</button>`}
function fdBind(){const m=$('#main');if(!m||m._fd||!fdActive())return;m._fd=1;let y0=null,dy=0;
 m.addEventListener('touchstart',e=>{if(m.scrollTop<=0&&!FD.refreshing&&e.touches.length===1){y0=e.touches[0].clientY;dy=0}else y0=null},{passive:true});
 m.addEventListener('touchmove',e=>{if(y0==null)return;dy=e.touches[0].clientY-y0;const p=$('#fdptr');if(p&&dy>0){const h=Math.min(84,dy*.5);p.style.height=h+'px';p.style.opacity=Math.min(1,h/56);p.classList.toggle('arm',h>=56)}},{passive:true});
 const end=()=>{if(y0==null)return;const ok=dy*.5>=56;y0=null;const p=$('#fdptr');if(p){p.style.height='';p.style.opacity='';p.classList.remove('arm')}if(ok)feedRefresh()};
 m.addEventListener('touchend',end,{passive:true});m.addEventListener('touchcancel',()=>{y0=null;const p=$('#fdptr');if(p){p.style.height='';p.style.opacity=''}},{passive:true});
 m.addEventListener('scroll',()=>{if(!fdActive())return;if(FD.loaded&&FD.more&&!FD.loading&&m.scrollHeight-m.scrollTop-m.clientHeight<700){feedLoad(false);render()}},{passive:true})}
function fdOpen(type,id,focus){st._fcmFocus=!!focus;openSheet(type==='log'?'flog':'fpost',id)}
function fdProfile(uid){if(!uid)return;openSheet('fprof',uid)}

/* ---------- workout detail ---------- */
async function fdLoadLog(id){if(_flogQ[id])return;_flogQ[id]=1;try{const r=D(await sb.rpc('feed_log',{p_id:id}));FLOG[id]=r||{missing:true};if(r)fdSign([r])}catch(e){console.warn(e);FLOG[id]={missing:true,err:true}}finally{_flogQ[id]=0;renderSheet()}}
function fdSrcBadge(d){if(d.source==='strava')return `<span class="fsrc strava">Strava ${ic('check',14)}${d.started_at?' '+hhmm(d.started_at):''}</span>`;if(d.source==='file')return `<span class="fsrc">${ic('upload',14)} Файл</span>`;if(d.source==='board')return `<span class="fsrc">${ic('target',14)} Дошка</span>`;return `<span class="fsrc">${ic('edit',14)} Вручну</span>`}
function fdDetailStats(d){const s=[];const add=(v,l)=>{if(v!=null&&v!==''&&s.length<16)s.push([v,l])};if(!d.full){add(fdDur(d.duration_min),'Час');return s}
 add(fdKm(d),'Дистанція');add(d.moving_sec?fdHms(d.moving_sec):fdDur(d.duration_min),'Час руху');if(d.sport!=='swim'&&d.elevation_m)add(d.elevation_m+' м','Набір висоти');
 if(d.sport==='bike'){if(d.np)add(d.np+' Вт','Потужність NP');else if(d.avg_power)add(d.avg_power+' Вт','Потужність сер.');add(fdSpeed(d),'Швидкість, км/год')}
 else if(d.pace_sec)add(fdMs(d.pace_sec)+(d.sport==='swim'?' /100 м':' /км'),'Темп');
 if(d.avg_hr)add(d.avg_hr+(d.max_hr?'–'+d.max_hr:''),d.max_hr?'Пульс сер./макс':'Пульс сер.');
 if(d.cadence)add(d.cadence+'',d.sport==='run'?'Каденс, кр/хв':'Каденс, об/хв');if(d.max_power)add(d.max_power+' Вт','Макс. потужність');
 if(d.max_speed)add(String(d.max_speed).replace('.',',')+' км/год','Макс. швидкість');if(d.sport==='bike'&&d.np&&d.avg_power)add(d.avg_power+' Вт','Потужність сер.');
 {const x=d.details||{};if(x.max_cadence)add(x.max_cadence+'','Макс. каденс');if(x.kj)add(x.kj+' кДж','Робота');if(x.steps)add(fmtNum(x.steps),'Кроки');if(x.strokes)add(x.strokes+'','Гребків');if(x.swolf)add(x.swolf+'','SWOLF')}
 if(d.temp_c!=null&&typeof actTemp==='function')add(actTemp(d.temp_c),'Температура');if(d.rpe)add(d.rpe+' / 10','RPE');
 if(d.kcal)add(d.kcal+'','ккал');if(d.tss)add('TSS '+d.tss,'Навантаження');return s}
/* charts: ~300-point series; x = distance (default) or time; touch/mouse scrub shows values in all charts + a dot on the map */
function fdSeries(d){const S=d.streams;if(!S||!Array.isArray(S.t)||S.t.length<5)return [];const sp=d.sport;const out=[];const avg=a=>{const v=a.filter(x=>x>0);return v.length?Math.round(v.reduce((p,q)=>p+q,0)/v.length):0};
 if(S.p)out.push({k:'p',n:'Потужність',col:'#7C95FF',u:'Вт',f:v=>Math.round(v)+' Вт',sub:(d.np?'NP '+d.np+' Вт · ':'')+'сер. '+(d.avg_power||avg(S.p)),ref:d.avg_power||avg(S.p),min0:true});
 if(S.h)out.push({k:'h',n:'Пульс',col:'#F47C7C',f:v=>Math.round(v)+' уд/хв',sub:'сер. '+(d.avg_hr||avg(S.h))+(d.max_hr?' · макс '+d.max_hr:'')});
 if(S.s){if(sp==='run')out.push({k:'s',n:'Темп',col:'#3DD68C',f:v=>v>1?fdMs(3600/v)+' /км':'—',sub:d.pace_sec?'сер. '+fdMs(d.pace_sec)+' /км':''});
  else if(sp==='swim')out.push({k:'s',n:'Темп',col:'#2DC7D6',f:v=>v>.3?fdMs(360/v)+' /100 м':'—',sub:d.pace_sec?'сер. '+fdMs(d.pace_sec)+' /100 м':''});
  else out.push({k:'s',n:'Швидкість',col:'#3DD68C',f:v=>v.toFixed(1).replace('.',',')+' км/год',sub:fdSpeed(d)?'сер. '+fdSpeed(d)+' км/год':'',min0:true})}
 if(S.a&&sp!=='swim')out.push({k:'a',n:'Висота',col:'#9BA4B4',f:v=>Math.round(v)+' м',sub:d.elevation_m?'набір '+d.elevation_m+' м':''});
 if(S.c)out.push({k:'c',n:'Каденс',col:'#B99BF7',f:v=>Math.round(v)+(sp==='run'?' кр/хв':' об/хв'),sub:d.cadence?'сер. '+d.cadence:'',min0:true});
 return out}
function fdX(d){const S=d.streams;return FD.axis==='d'&&Array.isArray(S.d)&&S.d[S.d.length-1]>0?S.d:S.t}
function fdChartPath(X,Y,min0,W,H){const n=Math.min(X.length,Y.length);const x0=X[0],x1=X[n-1]||1;let lo=1e9,hi=-1e9;for(let i=0;i<n;i++){const v=Y[i];if(isFinite(v)){lo=Math.min(lo,v);hi=Math.max(hi,v)}}
 if(min0)lo=Math.min(0,lo);if(hi-lo<1e-6)hi=lo+1;const pad=(hi-lo)*.08;lo=min0?lo:lo-pad;hi+=pad;
 const px=i=>((X[i]-x0)/((x1-x0)||1)*W),py=v=>H-(Math.max(lo,Math.min(hi,v))-lo)/(hi-lo)*H;
 let p='';for(let i=0;i<n;i++)p+=(i?'L':'M')+px(i).toFixed(1)+' '+py(isFinite(Y[i])?Y[i]:lo).toFixed(1);
 return {line:p,area:p+'L'+W+' '+H+'L0 '+H+'Z',py}}
function fdChartsHtml(d){const ser=fdSeries(d);if(!ser.length)return '';const S=d.streams;const X=fdX(d);const W=300,H=72;const hasD=Array.isArray(S.d)&&S.d[S.d.length-1]>0;
 return `<div class="fcharts" id="fcharts" data-id="${d.id}">${hasD?`<div class="between"><div class="over">Графіки</div><div class="fax">${[['d','Дистанція'],['t','Час']].map(a=>`<button class="${FD.axis===a[0]?'on':''}" onclick="FD.axis='${a[0]}';renderSheet()">${a[1]}</button>`).join('')}</div></div>`:'<div class="over">Графіки</div>'}
  <div class="fscrub t12 sec" id="fscrub">Ведіть пальцем по графіку, щоб побачити значення в точці</div>
  ${ser.map(s=>{const g=fdChartPath(X,S[s.k],s.min0,W,H);return `<div class="card fch" data-k="${s.k}"><div class="between"><div class="over" style="color:${s.col}">${s.n}</div><div class="t12 ter fch-v" id="fchv-${s.k}">${esc(s.sub)}</div></div>
   <svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" class="fch-svg"><path d="${g.area}" fill="${s.col}" fill-opacity=".18"/><path d="${g.line}" fill="none" stroke="${s.col}" stroke-width="1.6" vector-effect="non-scaling-stroke"/>${s.ref?`<line x1="0" x2="${W}" y1="${g.py(s.ref).toFixed(1)}" y2="${g.py(s.ref).toFixed(1)}" stroke="rgba(255,255,255,.35)" stroke-dasharray="4 4" vector-effect="non-scaling-stroke"/>`:''}<line class="fch-cur" x1="0" x2="0" y1="0" y2="${H}" stroke="#fff" stroke-width="1" vector-effect="non-scaling-stroke" style="display:none"/></svg></div>`}).join('')}</div>`}
function fdChartsBind(){const box=$('#fcharts');if(!box||box._b)return;box._b=1;const id=+box.dataset.id;const d=FLOG[id];if(!d||!d.streams)return;const ser=fdSeries(d);const X=fdX(d),S=d.streams,n=X.length;
 const at=e=>{const svg=box.querySelector('.fch-svg');if(!svg)return -1;const r=svg.getBoundingClientRect();const f=Math.max(0,Math.min(1,(e.clientX-r.left)/r.width));const tx=X[0]+f*(X[n-1]-X[0]);let lo=0,hi=n-1;while(lo<hi){const m=(lo+hi)>>1;if(X[m]<tx)lo=m+1;else hi=m}return lo};
 const show=i=>{if(i<0)return;const xf=(X[i]-X[0])/((X[n-1]-X[0])||1)*300;box.querySelectorAll('.fch-cur').forEach(l=>{l.setAttribute('x1',xf);l.setAttribute('x2',xf);l.style.display=''});
  ser.forEach(s=>{const el=document.getElementById('fchv-'+s.k);if(el){const v=S[s.k][i];el.textContent=isFinite(v)?s.f(v):'—';el.classList.add('live')}});
  const sc=$('#fscrub');if(sc)sc.textContent=(Array.isArray(S.d)&&S.d[i]!=null?(S.d[i]/1000).toFixed(2).replace('.',',')+' км · ':'')+fdHms(S.t[i]);fdMapDot(d,i)};
 const hide=()=>{box.querySelectorAll('.fch-cur').forEach(l=>l.style.display='none');ser.forEach(s=>{const el=document.getElementById('fchv-'+s.k);if(el){el.textContent=s.sub;el.classList.remove('live')}});const sc=$('#fscrub');if(sc)sc.textContent='Ведіть пальцем по графіку, щоб побачити значення в точці';fdMapDot(d,-1)};
 let down=false;box.addEventListener('pointerdown',e=>{if(!e.target.closest('.fch'))return;down=true;show(at(e))});
 box.addEventListener('pointermove',e=>{if(!e.target.closest('.fch'))return;if(down||e.pointerType==='mouse')show(at(e))});
 const up=()=>{down=false;setTimeout(()=>{if(!down)hide()},1800)};box.addEventListener('pointerup',up);box.addEventListener('pointercancel',up);box.addEventListener('pointerleave',e=>{if(e.pointerType==='mouse')hide()})}
function fdElevSvg(d){const S=d.streams;if(!S||!S.a||d.sport==='swim')return '';const X=fdX(d);const g=fdChartPath(X,S.a,false,300,34);return `<svg class="felev" viewBox="0 0 300 34" preserveAspectRatio="none"><path d="${g.area}" fill="rgba(236,239,244,.22)"/><path d="${g.line}" fill="none" stroke="rgba(236,239,244,.6)" stroke-width="1.2" vector-effect="non-scaling-stroke"/></svg>`}
SHEETS.flog=id=>{const d=FLOG[id];if(!d){fdLoadLog(id);const x=fdFind('log',id);return {title:'Тренування',full:true,body:x?`<div class="stack">${fdHead(x,'')}<div class="t20">${esc(x.title)}</div><div class="empty"><span class="spin"></span></div></div>`:'<div class="empty"><span class="spin"></span></div>'}}
 if(d.missing)return {title:'Тренування',full:true,body:emptyBox(d.err?'Не вдалося завантажити':'Тренування недоступне',d.err?'Перевірте інтернет і спробуйте ще раз':'Можливо, його видалили')};
 const r=d.route&&d.route.p&&d.route.p.length>1;const own=d.author===st.me.id;const ph=d.photos||[];
 const body=`<div class="stack fdet">
  <div class="fhead"><button class="fav" onclick="fdProfile('${d.author}')">${avOf(d.author)}</button><div class="grow" style="min-width:0"><div class="t16 w6 ell">${esc(nameOf(d.author))}</div><div class="t12 ter ell">${fdWhen(d.ts)}${(s=>s?' · '+esc(s):'')(fdSecName(d))}</div></div>${fdSrcBadge(d)}</div>
  <div class="row" style="gap:8px">${ic((SPORT[d.sport]||SPORT.bike).i,20)}<div class="t20" style="min-width:0">${esc(d.title||'Тренування')}</div></div>
  ${r?`<div class="fmapw"><div id="fmap-slot" class="fmap" onclick="openSheet('fmap',${d.id})"></div>${fdElevSvg(d)}<button class="fmap-exp" onclick="openSheet('fmap',${d.id})" aria-label="Відкрити карту">${ic('expand',18)}</button></div>${!own&&!isCoach()&&d.route.o>0?`<div class="t11 ter" style="margin-top:-8px">${ic('lock',12)} Перші й останні 200 м маршруту приховані</div>`:''}`:''}
  ${!d.full?`<div class="card flat row t14 sec">${ic('eyeoff',18)} Спортсмен приховав цифри тренування</div>`:''}
  <div class="fgrid">${fdDetailStats(d).map(s=>`<div class="fcell"><div class="t16 w7 num">${esc(s[0])}</div><div class="t11 ter">${esc(s[1])}</div></div>`).join('')}</div>${d.full&&typeof actTags==='function'&&actTags(Object.assign({},d,{temp_c:null,rpe:null})).length?`<div class="ftags">${actTags(Object.assign({},d,{temp_c:null,rpe:null})).map(t=>`<span>${esc(t)}</span>`).join('')}</div>`:''}
  ${d.full?fdChartsHtml(d):''}
  ${d.caption?`<div class="t14">${esc(d.caption)}</div>`:''}
  ${ph.length?`<div><div class="over" style="margin-bottom:8px">Фото</div><div class="fgal">${ph.map((p,i)=>`<button class="fgi" onclick="openSheet('fphoto',{p:${esc(JSON.stringify(ph))},i:${i}})">${PHOTO_URL[p]?`<img src="${esc(PHOTO_URL[p])}" alt="Фото ${i+1}" loading="lazy">`:''}</button>`).join('')}</div></div>`:''}
  ${own?`<button class="btn s sm" onclick="fdCompose(${d.id})">${ic('camera',18)} Додати фото чи підпис</button>`:''}
  ${fdActs(d,true)}${fdWho(d)}
  ${fdComments('log',d.id,(d.comment_list||[]))}</div>`;
 return {title:'Тренування',full:true,body,foot:fdComposer('log',d.id)}};
function fdWho(d){const u=(d.kudos_users||[]).concat((d.like_users||[]).filter(x=>!(d.kudos_users||[]).includes(x)));if(!u.length)return '';
 return `<div class="row fwho">${u.slice(0,8).map(id=>`<span title="${esc(nameOf(id))}">${avOf(id,'xs')}</span>`).join('')}<span class="t12 ter">${u.length>8?'+'+(u.length-8)+' · ':''}${(d.kudos_users||[]).length?'кудос від '+esc(shortName(d.kudos_users[0]))+((d.kudos_users.length>1)?' та ін.':''):'вподобали'}</span></div>`}
function fdComments(type,id,list){return `<div class="s12 fcm"><div class="over">Коментарі${list.length?' · '+list.length:''}</div>${list.length?list.map(c=>`<div class="row12 fcmi">${avOf(c.author||c.author_id,'sm')}<div class="grow" style="min-width:0"><div class="t14"><b class="w6">${esc(shortName(c.author||c.author_id))}</b> <span class="sec">${esc(c.body)}</span></div><div class="t11 ter">${ago(c.created_at)}</div></div>${(c.author||c.author_id)===st.me.id||isCoach()?`<button class="ib sm" onclick="fdDelComment('${type}',${id},${c.id})" aria-label="Видалити коментар">${ic('x',16)}</button>`:''}</div>`).join(''):'<div class="t14 ter">Ще немає коментарів. Підтримайте спортсмена!</div>'}</div>`}
function fdComposer(type,id){if(st._fcmFor!==type+id){st._fcmFor=type+id;st._fcm=''}return `<div class="composer" style="flex:1"><input class="inp" id="fcin" maxlength="2000" placeholder="Коментар" value="${esc(st._fcm||'')}" oninput="st._fcm=this.value" onkeydown="if(event.key==='Enter')fdComment('${type}',${id})"><button class="sendb" onclick="fdComment('${type}',${id})" aria-label="Надіслати">${ic('send',20)}</button></div>`}
async function fdComment(type,id){const i=$('#fcin');const v=(i?i.value:st._fcm||'').trim();if(!v)return;st._fcm='';if(i)i.value='';
 try{if(type==='log'){const c=D(await sb.from('workout_comments').insert({log_id:id,author_id:st.me.id,body:v}).select().single());if(FLOG[id]&&FLOG[id].comment_list)FLOG[id].comment_list.push({id:c.id,author:c.author_id,body:c.body,created_at:c.created_at})}
  else{const c=D(await sb.from('post_comments').insert({post_id:id,author_id:st.me.id,body:v}).select().single());if(FPOST[id]&&FPOST[id].comment_list)FPOST[id].comment_list.push({id:c.id,author:c.author_id,body:c.body,created_at:c.created_at});const p=(st.posts||[]).find(x=>x.id===id);if(p)(p.post_comments=p.post_comments||[]).push(c)}
  fdEach(type,id,x=>{if(x!==FLOG[id]&&x!==FPOST[id])x.comments=(+x.comments||0)+1});const dd=type==='log'?FLOG[id]:FPOST[id];if(dd)dd.comments=(dd.comment_list||[]).length;
  render();setTimeout(()=>{const b=document.querySelector('.sh-body');if(b)b.scrollTop=b.scrollHeight},30)}
 catch(e){st._fcm=v;if(i)i.value=v;fail(e,'Коментар не надіслано')}}
async function fdDelComment(type,id,cid){if(!confirm('Видалити коментар?'))return;try{D(await sb.from(type==='log'?'workout_comments':'post_comments').delete().eq('id',cid));
 const dd=type==='log'?FLOG[id]:FPOST[id];if(dd&&dd.comment_list){dd.comment_list=dd.comment_list.filter(c=>c.id!==cid);dd.comments=dd.comment_list.length}
 fdEach(type,id,x=>{if(x!==dd)x.comments=Math.max(0,(+x.comments||0)-1)});render()}catch(e){fail(e)}}

/* ---------- map (Leaflet, lazy; OpenStreetMap tiles darkened with a CSS filter; no keys/tokens) ---------- */
let _lfP=null,LF=null;const FMAP={};
function lfLoad(){if(LF)return Promise.resolve(LF);if(_lfP)return _lfP;_lfP=new Promise((res,rej)=>{const c=document.createElement('link');c.rel='stylesheet';c.href='leaflet/leaflet.css?v=1.9.4';document.head.appendChild(c);
 const s=document.createElement('script');s.src='leaflet/leaflet.js?v=1.9.4';s.onload=()=>{try{LF=window.L&&window.L.noConflict?window.L.noConflict():window.L;res(LF)}catch(e){rej(e)}};s.onerror=e=>{_lfP=null;rej(e)};document.head.appendChild(s)});return _lfP}
function fdMapMount(slotId,key,d,interactive){const slot=document.getElementById(slotId);if(!slot)return;const M=FMAP[key];
 if(M&&M.id===d.id&&M.el){if(M.el.parentNode!==slot){slot.appendChild(M.el);setTimeout(()=>{try{M.map.invalidateSize()}catch(e){}},0)}return}
 if(M&&M.map){try{M.map.remove()}catch(e){}}const el=document.createElement('div');el.className='fmap-in';slot.appendChild(el);FMAP[key]={id:d.id,el,map:null};
 lfLoad().then(L_=>{const Mx=FMAP[key];if(!Mx||Mx.el!==el)return;const pts=d.route.p;
  const map=L_.map(el,{zoomControl:interactive,attributionControl:true,dragging:interactive,touchZoom:interactive,scrollWheelZoom:interactive,doubleClickZoom:interactive,boxZoom:false,keyboard:false,tap:false});
  L_.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,className:'fdark',attribution:'© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>'}).addTo(map);
  L_.polyline(pts,{color:'#7C95FF',weight:10,opacity:.25,interactive:false}).addTo(map);const line=L_.polyline(pts,{color:'#C9D3FF',weight:3.5,opacity:1,interactive:false}).addTo(map);
  L_.circleMarker(pts[0],{radius:6,color:'#0E1116',weight:2,fillColor:'#3DD68C',fillOpacity:1}).addTo(map);L_.circleMarker(pts[pts.length-1],{radius:6,color:'#0E1116',weight:2,fillColor:'#F47C7C',fillOpacity:1}).addTo(map);
  map.fitBounds(line.getBounds(),{padding:[22,22]});Mx.map=map;Mx.L=L_;
  const cum=[0];for(let i=1;i<pts.length;i++)cum.push(cum[i-1]+map.distance(pts[i-1],pts[i]));Mx.cum=cum;
  setTimeout(()=>{try{map.invalidateSize();map.fitBounds(line.getBounds(),{padding:[22,22]})}catch(e){}},120)}).catch(e=>{console.warn(e);el.innerHTML='<div class="empty t12">Карта недоступна офлайн</div>'})}
function fdMapDot(d,i){const M=FMAP.inline;if(!M||!M.map||M.id!==d.id||!M.cum)return;if(i<0){if(M.dot){M.map.removeLayer(M.dot);M.dot=null}return}
 const S=d.streams,pts=d.route.p,cum=M.cum;let pos;const tot=+d.route.t||cum[cum.length-1]+2*(+d.route.o||0);
 if(Array.isArray(S.d)&&S.d[S.d.length-1]>0)pos=S.d[i]*(tot/S.d[S.d.length-1]);else pos=S.t[i]/(S.t[S.t.length-1]||1)*tot;
 pos-=(+d.route.o||0);if(pos<0||pos>cum[cum.length-1]){if(M.dot){M.map.removeLayer(M.dot);M.dot=null}return}
 let j=1;while(j<cum.length-1&&cum[j]<pos)j++;const f=(pos-cum[j-1])/((cum[j]-cum[j-1])||1);const ll=[pts[j-1][0]+(pts[j][0]-pts[j-1][0])*f,pts[j-1][1]+(pts[j][1]-pts[j-1][1])*f];
 if(!M.dot)M.dot=M.L.circleMarker(ll,{radius:7,color:'#fff',weight:2,fillColor:'#7C95FF',fillOpacity:1}).addTo(M.map);else M.dot.setLatLng(ll)}
SHEETS.fmap=id=>{const d=FLOG[id];return {title:'Маршрут',full:true,body:d&&d.route?`<div id="fmapfull-slot" class="fmap full"></div><div class="t11 ter" style="margin-top:8px">Карта © OpenStreetMap${d.author!==st.me.id&&!isCoach()&&d.route.o>0?' · перші й останні 200 м приховані':''}</div>`:emptyBox('Маршруту немає')}};

/* ---------- photo viewer ---------- */
SHEETS.fphoto=a=>{const p=(a&&a.p)||[];const i=Math.max(0,Math.min(p.length-1,(a&&a.i)||0));const u=PHOTO_URL[p[i]];
 return {title:'Фото '+(i+1)+' з '+p.length,full:true,body:`<div class="fview">${u?`<img src="${esc(u)}" alt="Фото ${i+1}">`:'<span class="spin"></span>'}</div>`,
  foot:p.length>1?`<button class="btn s" style="flex:1" ${i===0?'disabled':''} onclick='replaceSheet("fphoto",{p:${esc(JSON.stringify(p))},i:${i-1}})'>${ic('back',20)} Назад</button><button class="btn s" style="flex:1" ${i>=p.length-1?'disabled':''} onclick='replaceSheet("fphoto",{p:${esc(JSON.stringify(p))},i:${i+1}})'>Далі ${ic('chev',20)}</button>`:''}};

/* ---------- post detail ---------- */
async function fdLoadPost(id){if(_flogQ['p'+id])return;_flogQ['p'+id]=1;try{const r=D(await sb.from('posts').select('*, post_likes(user_id), post_comments(id,author_id,body,created_at)').eq('id',id).maybeSingle());
 if(!r){FPOST[id]={missing:true};return}const base=fdFind('post',id)||{};const photos=(r.photo_paths&&r.photo_paths.length)?r.photo_paths:r.photo_path?[r.photo_path]:[];
 FPOST[id]=Object.assign({},base,{type:'post',id,key:-id,ts:r.created_at,author:r.author_id,kind:r.kind,sport:r.sport,title:r.title,body:r.body,stats:r.stats||[],section_id:r.section_id,photos,secs:base.secs||[],
  likes:(r.post_likes||[]).length,my_like:(r.post_likes||[]).some(l=>l.user_id===st.me.id),like_users:(r.post_likes||[]).map(l=>l.user_id),comment_list:(r.post_comments||[]).sort((a,b)=>a.created_at<b.created_at?-1:1).map(c=>({id:c.id,author:c.author_id,body:c.body,created_at:c.created_at})),comments:(r.post_comments||[]).length});fdSign([FPOST[id]])}
 catch(e){console.warn(e);FPOST[id]={missing:true,err:true}}finally{_flogQ['p'+id]=0;renderSheet()}}
SHEETS.fpost=id=>{const d=FPOST[id];if(!d){fdLoadPost(id);return {title:'Допис',full:true,body:'<div class="empty"><span class="spin"></span></div>'}}
 if(d.missing)return {title:'Допис',full:true,body:emptyBox('Допис недоступний','Можливо, його видалили')};const ph=d.photos||[];const own=d.author===st.me.id;
 return {title:'Допис',full:true,headR:own||isCoach()?`<button class="ib" onclick="fdDelPost(${id})" aria-label="Видалити допис">${ic('trash',20)}</button>`:'',
  body:`<div class="stack fdet"><div class="fhead"><button class="fav" onclick="fdProfile('${d.author}')">${avOf(d.author)}</button><div class="grow" style="min-width:0"><div class="t16 w6 ell">${esc(nameOf(d.author))}</div><div class="t12 ter">${fdWhen(d.ts)}</div></div></div>
  ${d.title?`<div class="t20">${esc(d.title)}</div>`:''}${d.body?`<div class="t14" style="white-space:pre-line">${esc(d.body)}</div>`:''}
  ${ph.map((p,i)=>`<button class="fphoto big" onclick="openSheet('fphoto',{p:${esc(JSON.stringify(ph))},i:${i}})">${PHOTO_URL[p]?`<img src="${esc(PHOTO_URL[p])}" alt="Фото ${i+1}" loading="lazy">`:''}</button>`).join('')}
  ${(d.stats||[]).length?`<div class="fgrid">${d.stats.map(s=>`<div class="fcell"><div class="t16 w7 num">${esc(s[0])}</div><div class="t11 ter">${esc(s[1])}</div></div>`).join('')}</div>`:''}
  ${fdActs(d,true)}${fdComments('post',id,d.comment_list||[])}</div>`,foot:fdComposer('post',id)}};
async function fdDelPost(id){if(!confirm('Видалити допис?'))return;try{D(await sb.from('posts').delete().eq('id',id));delete FPOST[id];FD.items=FD.items.filter(x=>!(x.type==='post'&&x.id===id));st.posts=(st.posts||[]).filter(p=>p.id!==id);
 Object.keys(FLOG).forEach(k=>delete FLOG[k]);closeSheet();feedLoad(true);toast('Допис видалено')}catch(e){fail(e)}}

/* ---------- athlete profile ---------- */
async function fdProfLoad(uid,reset){const P=FPROF[uid];if(P.loading)return;P.loading=true;const last=reset?null:P.items[P.items.length-1];
 try{const [h,pg]=await Promise.all([reset?sb.rpc('feed_profile',{p_user:uid,p_days:FP_DAYS}):Promise.resolve(null),sb.rpc('feed_page',{p_athlete:uid,p_before_ts:last?last.ts:null,p_before_key:last?last.key:null,p_limit:FD_PAGE,p_days:FP_DAYS})]);
  if(h)P.head=D(h);const arr=D(pg)||[];P.items=reset?arr:P.items.concat(arr);P.more=arr.length===FD_PAGE;P.loaded=true;fdSign(arr)}
 catch(e){console.warn(e);P.err=true}finally{P.loading=false;renderSheet()}}
SHEETS.fprof=uid=>{const P=FPROF[uid]||(FPROF[uid]={head:null,items:[],more:true,loading:false,loaded:false});if(!P.loaded&&!P.loading&&!P.err)setTimeout(()=>fdProfLoad(uid,true),0);
 const H=P.head;const self=uid===st.me.id;const secs=H&&H.sections?H.sections.map(s=>secInfo(s).name).filter(Boolean):[];const m=memberById(uid)||{};
 const hrs=H&&H.minutes!=null?Math.floor(H.minutes/60)+':'+String(H.minutes%60).padStart(2,'0'):'—';
 let body=`<div class="stack fprof"><div class="fph"><span class="av xl">${avIn(uid)}</span><div class="t20">${esc(nameOf(uid))}</div><div class="t14 ter">${esc(secs.join(' · ')||(m.is_coach?'Тренер':m.group_name||''))}</div></div>
  <div class="fpstats"><div class="card"><div class="t20 num">${H?H.count:'—'}</div><div class="t11 ter">Тренування</div></div><div class="card"><div class="t20 num">${H&&H.km!=null?String(H.km).replace('.',','):'—'}${H&&H.km!=null?' км':''}</div><div class="t11 ter">Дистанція</div></div><div class="card"><div class="t20 num">${hrs}</div><div class="t11 ter">Години</div></div></div>
  <div class="t11 ter" style="text-align:center;margin-top:-8px">за ${FP_DAYS} днів${H&&H.followers?' · стежать: '+H.followers:''}${H&&!H.full&&!self?' · цифри приховані':''}</div>
  ${self?'':`<button class="btn ${H&&H.following?'s':'p'}" ${H?'':'disabled'} onclick="fdFollow(this,'${uid}')">${H&&H.following?ic('check',20)+' Ви стежите':ic('plus',20)+' Стежити'}</button>`}`;
 if(!P.loaded)body+=fdSkel();else if(P.err&&!P.items.length)body+=emptyBox('Не вдалося завантажити');else if(!P.items.length)body+=emptyBox('За '+FP_DAYS+' днів активностей немає');
 else{body+=fdGroups(P.items);body+=P.more?`<div class="fmore">${P.loading?'<span class="spin"></span>':`<button class="btn t sm" onclick="fdProfLoad('${uid}',false)">Показати ще</button>`}</div>`:`<div class="fend">${ic('clock',18)} Показано останні ${FP_DAYS} днів</div>`}
 return {title:esc(nameOf(uid)),full:true,body:body+'</div>'}};
async function fdFollow(btn,uid){const P=FPROF[uid];if(!P||!P.head)return;await busy(btn,async()=>{const on=!P.head.following;
 if(on)D(await sb.from('follows').insert({follower_id:st.me.id,followee_id:uid}));else D(await sb.from('follows').delete().eq('follower_id',st.me.id).eq('followee_id',uid));
 P.head.following=on;P.head.followers=Math.max(0,(+P.head.followers||0)+(on?1:-1));if(FD.scope==='follow'){FD.loaded=false;FD.items=[];feedLoad(true)}toast(on?'Ви стежите за '+shortName(uid):'Ви більше не стежите');});renderSheet()}

/* ---------- compose («Новий допис») ---------- */
function fdMyLogs(){const since=iso(new Date(Date.now()-7*864e5));return (st.logs||[]).filter(l=>l.status==='done'&&l.day>=since).sort((a,b)=>(b.started_at||b.created_at||'')>(a.started_at||a.created_at||'')?1:-1).slice(0,6)}
function fdCompose(logId){const L_=fdMyLogs();const today=iso(new Date());st._fc={files:[],urls:[],cap:'',log:logId||(L_[0]&&L_[0].day>=isoAdd(today,-1)?L_[0].id:null)};if(logId&&!L_.some(l=>l.id===logId)){const x=FLOG[logId];if(x)st._fcExtra={id:x.id,title:x.title,day:x.day,sport:x.sport,distance:x.distance,duration_min:x.duration_min}}else st._fcExtra=null;openSheet('fcompose')}
SHEETS.fcompose=()=>{const c=st._fc||(st._fc={files:[],urls:[],cap:'',log:null});let L_=fdMyLogs();if(st._fcExtra&&!L_.some(l=>l.id===st._fcExtra.id))L_=[st._fcExtra].concat(L_);
 const body=`<div class="stack">
  ${c.files.length?`<div class="fcgrid">${c.urls.map((u,i)=>`<div class="fcph"><img src="${u}" alt=""><button class="ib" onclick="fdUnpick(${i})" aria-label="Прибрати фото">${ic('x',16)}</button></div>`).join('')}${c.files.length<6?`<button class="fcph add" onclick="fdPick()" aria-label="Додати ще фото">${ic('plus',24)}</button>`:''}</div>`
   :`<button class="fdrop" onclick="fdPick()">${ic('camera',30)}<span class="t16 w6">Додати фото</span><span class="t12 ter">JPEG, до 1 МБ (стиснемо автоматично) · до 6 фото</span></button>`}
  <div class="s8"><div class="over">Підпис</div><textarea class="inp" id="fccap" rows="3" maxlength="2000" placeholder="Що було цікавого на тренуванні?" oninput="st._fc.cap=this.value">${esc(c.cap)}</textarea></div>
  ${L_.length?`<div class="s8"><div class="over">Привʼязати тренування</div>${L_.map(l=>`<button class="fclog ${c.log===l.id?'on':''}" onclick="st._fc.log=st._fc.log===${l.id}?null:${l.id};renderSheet()">${ic((SPORT[l.sport]||SPORT.bike).i,20)}<div class="grow" style="min-width:0;text-align:left"><div class="t14 w6 ell">${esc(l.title||SPORT[l.sport].n)}</div><div class="t12 ter">${fdDayLabel(l.day)}${fdKm(l)?' · '+fdKm(l):''}${fdDur(l.duration_min)?' · '+fdDur(l.duration_min):''}</div></div><span class="fcchk">${c.log===l.id?ic('check',16):''}</span></button>`).join('')}</div>`:''}
 </div>`;
 return {title:'Новий допис',body,foot:`<button class="btn p" style="flex:1" onclick="fdPublish(this)">Опублікувати</button>`}};
function fdPick(){let i=$('#fcfile');if(i)i.remove();i=document.createElement('input');i.type='file';i.id='fcfile';i.accept='image/*';i.multiple=true;i.style.display='none';document.body.appendChild(i);
 i.onchange=()=>{const c=st._fc;Array.from(i.files||[]).slice(0,6-c.files.length).forEach(f=>{c.files.push(f);c.urls.push(URL.createObjectURL(f))});renderSheet()};i.click()}
function fdUnpick(k){const c=st._fc;try{URL.revokeObjectURL(c.urls[k])}catch(e){}c.files.splice(k,1);c.urls.splice(k,1);renderSheet()}
async function fdCompress(f){let img;try{img=await createImageBitmap(f,{imageOrientation:'from-image'})}catch(e){img=await new Promise((res,rej)=>{const im=new Image();im.onload=()=>res(im);im.onerror=()=>rej(new Error('fmt'));im.src=URL.createObjectURL(f)})}
 const w=img.width||img.naturalWidth,h=img.height||img.naturalHeight;if(!w||!h)throw new Error('fmt');let max=1920,q=.86,blob=null;
 for(let k=0;k<8;k++){const s=Math.min(1,max/Math.max(w,h));const cv=document.createElement('canvas');cv.width=Math.round(w*s);cv.height=Math.round(h*s);const x=cv.getContext('2d');x.fillStyle='#000';x.fillRect(0,0,cv.width,cv.height);x.drawImage(img,0,0,cv.width,cv.height);
  blob=await new Promise(r=>cv.toBlob(r,'image/jpeg',q));if(blob&&blob.size<=950*1024)return blob;if(q>.62)q-=.08;else max=Math.round(max*.8)}
 if(blob&&blob.size<1024*1024)return blob;throw new Error('big')}
async function fdPublish(btn){const c=st._fc;const cap=(($('#fccap')||{}).value||c.cap||'').trim();if(!c.files.length&&!cap){toast('Додайте фото або підпис','info');return}
 await busy(btn,async()=>{const paths=[];try{
   for(let i=0;i<c.files.length;i++){let b;try{b=await fdCompress(c.files[i])}catch(e){throw new Error(e.message==='big'?'Фото завелике навіть після стиснення':'Не вдалося відкрити фото. Спробуйте JPG або PNG')}
    const path=st.me.id+'/'+Date.now()+'_'+i+'.jpg';D(await sb.storage.from('photos').upload(path,b,{contentType:'image/jpeg',upsert:false}));paths.push(path)}
   const lg=(st.logs||[]).find(l=>l.id===c.log)||(st._fcExtra&&st._fcExtra.id===c.log?st._fcExtra:null);
   const row={kind:lg?'workout':'text',sport:lg?lg.sport:null,title:lg?(lg.title||''):'',body:cap||null,stats:lg&&!st.me.hide&&typeof postStats==='function'&&lg.duration_min?postStats(lg):[],photo_path:paths[0]||null,photo_paths:paths,log_id:lg?lg.id:null};
   const p=D(await sb.from('posts').insert(row).select('*, post_likes(user_id), post_comments(id,author_id,body,created_at)').single());if(st.posts)st.posts.unshift(p);
   if(lg){delete FLOG[lg.id]}c.urls.forEach(u=>{try{URL.revokeObjectURL(u)}catch(e){}});st._fc=null;closeAll();toast('Опубліковано');
   if(!fdActive())go('feed');feedLoad(true)}
  catch(e){if(paths.length)try{await sb.storage.from('photos').remove(paths)}catch(_){}throw e}})}

/* ---------- glue: hooks into render/renderSheet, notification deep links ---------- */
function fdSheetAfter(){const top=sheetStack[sheetStack.length-1];if(!top)return;
 if(top.name==='flog'){const d=FLOG[top.arg];if(d&&d.route&&d.route.p)fdMapMount('fmap-slot','inline',d,false);fdChartsBind();
  if(st._fcmFocus){st._fcmFocus=false;setTimeout(()=>{const i=$('#fcin');if(i)i.focus()},250)}}
 else if(top.name==='fpost'){if(st._fcmFocus&&FPOST[top.arg]){st._fcmFocus=false;setTimeout(()=>{const i=$('#fcin');if(i)i.focus()},250)}}
 else if(top.name==='fmap'){const d=FLOG[top.arg];if(d&&d.route&&d.route.p)fdMapMount('fmapfull-slot','full',d,true)}}
{const r0=render;render=function(){r0.apply(this,arguments);try{fdBind()}catch(e){console.warn(e)}}}
{const s0=renderSheet;renderSheet=function(){s0.apply(this,arguments);try{fdSheetAfter()}catch(e){console.warn(e)}}}
{const n0=notifLink;notifLink=function(n){const L_=n&&n.link;if(L_&&L_.t==='flog'&&L_.id){closeAll();if(fdMember()){go('feed');setTimeout(()=>fdOpen('log',+L_.id),60);return true}}return n0(n)}}
