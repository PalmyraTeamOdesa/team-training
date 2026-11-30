/* ---------- OFFLINE MODE (v22): read cache of the last loaded data + write queue in IndexedDB ----------
   Read: after every successful loadAll() the data part of `st` is saved per user; when loading fails because there is no network,
   the app starts from that copy and shows «офлайн · дані на HH:MM».
   Write: marking a plan workout done/skipped, wellbeing answers, manual workouts (incl. photos + caption for «Новий допис») and edits
   of own workouts are queued when offline or when the request fails for network reasons; they show at once with «не надіслано»
   and are sent in order on «online», app focus, Background Sync (SW) or «Надіслати зараз». Every queued insert carries
   details.oq=<uuid> and is looked up before inserting, so a retry never creates a second copy. */
const OFF={items:[],offline:false,live:false,at:0,flushing:false,retry:null,_db:null,_t:null};
const OFF_UI=['screen','user','tab','ctab','wk','busy','ob','parsed','wellStep','wellAns','authMode','coachSelf'];
function offNow(){return (typeof navigator!=='undefined'&&navigator.onLine===false)||OFF.offline}
function offNetErr(e){if(typeof navigator!=='undefined'&&navigator.onLine===false)return true;const m=String((e&&(e.message||e.details))||e||'');
 return /Failed to fetch|NetworkError|Load failed|Network request failed|fetch failed|ERR_INTERNET|ERR_NETWORK|ERR_NAME_NOT_RESOLVED|network connection/i.test(m)}
function offUuid(){try{return crypto.randomUUID()}catch(e){return Date.now().toString(36)+'-'+Math.random().toString(36).slice(2)+'-'+Math.random().toString(36).slice(2)}}
function offDb(){if(OFF._db)return OFF._db;OFF._db=new Promise((res,rej)=>{let r;try{r=indexedDB.open('triton-offline',1)}catch(e){rej(e);return}
 r.onupgradeneeded=()=>{const d=r.result;if(!d.objectStoreNames.contains('snap'))d.createObjectStore('snap');if(!d.objectStoreNames.contains('q'))d.createObjectStore('q',{keyPath:'qid'})};
 r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)});OFF._db.catch(()=>{OFF._db=null});return OFF._db}
async function offTx(store,mode,fn){const d=await offDb();return new Promise((res,rej)=>{const t=d.transaction(store,mode);const s=t.objectStore(store);let out;const r=fn(s);if(r)r.onsuccess=()=>{out=r.result};
 t.oncomplete=()=>res(out);t.onerror=()=>rej(t.error);t.onabort=()=>rej(t.error)})}
const offPut=it=>offTx('q','readwrite',s=>s.put(it)).catch(e=>console.warn('offline queue',e));
const offDel=qid=>offTx('q','readwrite',s=>s.delete(qid)).catch(e=>console.warn('offline queue',e));
async function offLoadQueue(){try{OFF.items=((await offTx('q','readonly',s=>s.getAll()))||[]).sort((a,b)=>a.at-b.at)}catch(e){OFF.items=OFF.items||[]}return OFF.items}
function offMine(){return st.me?OFF.items.filter(x=>x.uid===st.me.id):[]}

/* ---- read cache ---- */
function offStrip(k,v){if(k==='logs')return (v||[]).filter(l=>!(l.id<0)).map(l=>{if(!l._q)return l;const c=Object.assign({},l,l._orig||{});delete c._q;delete c._orig;return c});
 if(k==='well'){const o={};Object.keys(v||{}).forEach(d=>{if(!v[d]._q)o[d]=v[d]});return o}return v}
async function offSaveSnap(){if(!st.user||!st.me||OFF.offline)return;const data={};
 for(const k of Object.keys(st)){if(k[0]==='_'||OFF_UI.includes(k))continue;try{const s=JSON.stringify(offStrip(k,st[k]));if(s!==undefined)data[k]=JSON.parse(s)}catch(e){}}
 const at=Date.now();try{await offTx('snap','readwrite',s=>s.put({uid:st.user.id,at,data},'u:'+st.user.id));localStorage.setItem('triton-off-uid',st.user.id);OFF.at=at}catch(e){console.warn('offline snapshot',e)}}
function offSaveSoon(){clearTimeout(OFF._t);OFF._t=setTimeout(offSaveSnap,4000)}
async function offRestore(uid){try{const s=await offTx('snap','readonly',x=>x.get('u:'+uid));if(!s||!s.data||!s.data.me)return false;Object.assign(st,s.data);OFF.at=s.at;return true}catch(e){return false}}

/* ---- apply queued items onto the in-memory state (after a load or a restore) ---- */
function offLocalLog(it){return Object.assign({id:it.lid,athlete_id:it.uid,created_at:new Date(it.at).toISOString()},it.row,{_q:it.qid})}
function offApply(){for(const it of offMine()){
  if(it.kind==='log'){if(!st.logs.some(l=>l.id===it.lid))st.logs.push(offLocalLog(it));if(it.clearSkip)st.logs=st.logs.filter(l=>!(l.day===it.row.day&&l.status==='skipped'&&l.id>0))}
  else if(it.kind==='upd'){st.logs=st.logs.map(l=>l.id===it.id?Object.assign({},l,it.row,{_q:it.qid,_orig:l._orig||l}):l)}
  else if(it.kind==='well'){st.well[it.row.day]=Object.assign({},it.row,{_q:it.qid})}}
 st.logs.sort((a,b)=>a.day<b.day?-1:a.day>b.day?1:0)}

{const la=loadAll;loadAll=async function(){await offLoadQueue();
 try{await la.apply(this,arguments);OFF.offline=false;OFF.live=true;offApply();offSaveSnap()}
 catch(e){if(!offNetErr(e)||!st.user)throw e;OFF.lastErr=String((e&&e.message)||e);
  if(OFF.live&&st.me&&st.me.id===st.user.id){OFF.offline=true;offApply();console.warn('offline: reload failed, keeping the data on screen',e);return}
  const ok=await offRestore(st.user.id);if(!ok)throw e;OFF.offline=true;OFF.live=false;offApply();console.warn('offline: started from the saved copy',e)}}}

/* ---- queue ---- */
async function offEnqueue(it){it=Object.assign({qid:offUuid(),uid:st.me.id,at:Date.now(),status:'pending',err:null},it);if((it.kind==='log')&&!it.lid)it.lid=-(Date.now()*100+Math.floor(Math.random()*100));
 OFF.items.push(it);await offPut(it);offSync();return it}
function offSync(){try{if(navigator.serviceWorker&&navigator.serviceWorker.ready)navigator.serviceWorker.ready.then(r=>r.sync&&r.sync.register('triton-q')).catch(()=>{})}catch(e){}}
function offItemByLid(lid){return OFF.items.find(x=>x.lid===lid)}
async function offRemove(qid){const it=OFF.items.find(x=>x.qid===qid);OFF.items=OFF.items.filter(x=>x.qid!==qid);await offDel(qid);if(!it)return;
 if(it.kind==='log')st.logs=st.logs.filter(l=>l.id!==it.lid);
 if(it.kind==='upd')st.logs=st.logs.map(l=>l.id===it.id&&l._q===qid?Object.assign({},l._orig||l):l);
 if(it.kind==='well'&&st.well[it.row.day]&&st.well[it.row.day]._q===qid)delete st.well[it.row.day]}
const OFF_MSG='Збережено на телефоні. Надішлемо, щойно зʼявиться звʼязок';
function offEditedRow(old,row){const r=Object.assign({},old,row);delete r._q;return r}
async function offUpdateQueued(it,row){it.row=Object.assign({},it.row,row);it.status='pending';it.err=null;await offPut(it);
 st.logs=st.logs.map(l=>l.id===it.lid?offLocalLog(it):l);return st.logs.find(l=>l.id===it.lid)}
async function offQueueUpd(id,row){const cur=st.logs.find(l=>l.id===id);const prev=OFF.items.find(x=>x.kind==='upd'&&x.id===id&&x.uid===st.me.id);
 if(prev){prev.row=Object.assign({},prev.row,row);prev.status='pending';prev.err=null;await offPut(prev)}else await offEnqueue({kind:'upd',id,row});
 const q=prev||OFF.items[OFF.items.length-1];st.logs=st.logs.map(l=>l.id===id?Object.assign({},l,row,{_q:q.qid,_orig:l._orig||l}):l);return st.logs.find(l=>l.id===id)||cur}

/* ---- sending ---- */
async function offSendLog(it){const uid=it.uid;const row=Object.assign({},it.row,{athlete_id:uid,details:Object.assign({},it.row.details||{},{oq:it.qid})});
 let saved=D(await sb.from('workout_logs').select('*').eq('athlete_id',uid).eq('details->>oq',it.qid).limit(1))[0];
 if(!saved){if(it.file&&!row.file_path){const fp=uid+'/off_'+it.qid+'_'+String(it.fileName||'workout.fit').replace(/[^\w.\-]+/g,'_');D(await sb.storage.from('activity-files').upload(fp,it.file,{contentType:'application/octet-stream',upsert:true}));row.file_path=fp;row.source='file'}
  saved=D(await sb.from('workout_logs').insert(row).select().single())}
 if(it.clearSkip)await sb.from('workout_logs').delete().eq('athlete_id',uid).eq('day',row.day).eq('status','skipped');
 if(it.post&&st.me&&st.me.status==='active'){const ex=D(await sb.from('posts').select('id').eq('author_id',uid).eq('log_id',saved.id).limit(1));
  if(!ex.length){const paths=[];const ph=it.post.photos||[];for(let i=0;i<ph.length;i++){const p=uid+'/off_'+it.qid+'_'+i+'.jpg';D(await sb.storage.from('photos').upload(p,ph[i],{contentType:'image/jpeg',upsert:true}));paths.push(p)}
   const post=D(await sb.from('posts').insert({kind:'workout',sport:saved.sport,title:saved.title||'',body:it.post.body||null,stats:st.me.hide?[]:postStats(saved),photo_path:paths[0]||null,photo_paths:paths,log_id:saved.id}).select('*, post_likes(user_id), post_comments(id,author_id,body,created_at)').single());
   if(st.posts)st.posts.unshift(post)}}
 return saved}
async function offSend(it){
 if(it.kind==='log')return offSendLog(it);
 if(it.kind==='upd'){const saved=D(await sb.from('workout_logs').update(it.row).eq('id',it.id).eq('athlete_id',it.uid).select().maybeSingle());if(!saved)throw new Error('Тренування вже видалено на сервері');try{await syncLogPosts(saved)}catch(e){}return saved}
 if(it.kind==='well'){const row=Object.assign({},it.row,{athlete_id:it.uid});delete row._q;D(await sb.from('wellness').upsert(row,{onConflict:'athlete_id,day'}));
  if(row.day===todayIso()&&typeof saveReadiness==='function'){st.well[row.day]=row;await saveReadiness(row)}return row}}
function offErrTxt(e){const m=String((e&&e.message)||e||'помилка');const c=m.match(/check constraint "workout_logs_(\w+?)_check"/);
 const L={temp_c:'температура',duration_min:'тривалість',rpe:'RPE',max_speed:'макс. швидкість',moving_sec:'час руху',sport:'вид спорту',status:'статус',source:'джерело'};
 if(c)return 'Неприпустиме значення: '+(L[c[1]]||c[1])+'. Виправте і надішліть ще раз';if(/row-level security|42501/i.test(m))return 'Немає прав на цей запис';return m.slice(0,200)}
function offAuthErr(e){const m=String((e&&(e.message||e.code))||'');return /JWT|expired|PGRST30|401|Auth session/i.test(m)}
async function offFlush(manual){if(OFF.flushing||!st.me||st.screen!=='app')return;if(navigator.onLine===false){if(manual)toast('Немає інтернету. Надішлемо автоматично, щойно він зʼявиться','info');return}
 OFF.flushing=true;let sent=0,net=false,bad=0;if(manual)render();
 try{await offLoadQueue();
  for(const it of offMine()){if(it.status==='error'&&!manual)continue;
   try{await offSend(it);OFF.items=OFF.items.filter(x=>x.qid!==it.qid);await offDel(it.qid);sent++}
   catch(e){if(offNetErr(e)||offAuthErr(e)){net=true;OFF.lastErr=String((e&&e.message)||e);break}it.status='error';it.err=offErrTxt(e);await offPut(it);bad++}}
  if(!net&&OFF.offline){try{D(await sb.from('profiles').select('id').eq('id',st.me.id).maybeSingle())}catch(e){net=offNetErr(e)||offAuthErr(e)}}
  if(net){OFF.offline=true;if(manual)toast('Звʼязок нестабільний. Спробуємо ще раз пізніше','info');return}
  const was=OFF.offline;OFF.offline=false;render();
  if(sent)toast(bad?'Надіслано: '+sent+'. Не прийнято сервером: '+bad:'Надіслано: '+sent+' з черги',bad?'alert':'check');else if(bad)toast('Сервер не прийняв '+bad+'. Відкрийте «В черзі», щоб виправити','alert');else if(manual)toast('Черга порожня');
  if(sent||was){try{await loadAll()}catch(e){console.warn(e)}if(typeof byInvalidate==='function')try{byInvalidate()}catch(e){}if(typeof FD!=='undefined'&&typeof feedLoad==='function'&&fdActive())feedLoad(true)}
 }finally{OFF.flushing=false;render();if(sheetStack.length&&sheetStack[sheetStack.length-1].name==='offq')renderSheet()}}

/* ---- network fallback: an online save that fails for network reasons is repeated through the queue ---- */
{const b0=busy;busy=async function(btn,fn){const retry=OFF.retry;OFF.retry=null;
 return b0(btn,async()=>{try{return await fn()}catch(e){if(retry&&offNetErr(e)){OFF.offline=true;console.warn('offline fallback',e);return retry()}throw e}})}}
function offWrap(name,offFn,guard){const f0=window[name];if(typeof f0!=='function')return;
 window[name]=function(){const a=arguments;if(guard&&guard.apply(this,a))return offFn.apply(this,a);if(offNow())return offFn.apply(this,a);OFF.retry=()=>offFn.apply(this,[null].concat([].slice.call(a,1)));try{return f0.apply(this,a)}finally{OFF.retry=null}}}

/* wellbeing (4 questions on «Сьогодні») */
{const wa0=wellAns;wellAns=async function(k){if(st.wellStep<3)return wa0(k);
 const a=st.wellAns.concat([k]);const row={athlete_id:st.me.id,day:dayIso(0,TODAY),sleep:a[0],energy:a[1],legs:a[2],pain:a[3]};
 if(!offNow()){try{D(await sb.from('wellness').upsert(row,{onConflict:'athlete_id,day'}))}catch(e){if(!offNetErr(e)){st.wellStep=0;st.wellAns=[];fail(e);render();return}OFF.offline=true}
  if(!OFF.offline){st.wellStep=0;st.wellAns=[];st.well[row.day]=row;try{const c=await saveReadiness(row);toast(c.level==='good'?'Готовність '+c.score+'%. Тренуємось за планом':'Готовність '+c.score+'%. План підлаштовано, тренер отримав сповіщення',c.level==='good'?'check':'info')}catch(e){fail(e)}render();return}}
 st.wellStep=0;st.wellAns=[];const old=OFF.items.find(x=>x.kind==='well'&&x.uid===st.me.id&&x.row.day===row.day);if(old)await offRemove(old.qid);
 const it=await offEnqueue({kind:'well',row});st.well[row.day]=Object.assign({},row,{_q:it.qid});
 try{const c=readyCalc(row);const base=weekPlan(st.me.id,0,true).days[TODAY];const ad=c.level==='good'?base:adaptDay(base,c.level);
  st.ready={athlete_id:st.me.id,day:todayIso(),score:c.score,level:c.level,reasons:c.reasons,original:dayText(base),adapted:c.level!=='good'&&ad!==base?dayText(ad):null,override:false,_local:true}}catch(e){console.warn(e)}
 render();toast(OFF_MSG,'info')}}

/* «Звіт про тренування» (Виконано in the plan, older diary form) */
function offReadLogForm(){const L=st._log;if(!L)return null;if($('#lnote'))L.note=$('#lnote').value.trim();if($('#ltitle'))L.title=$('#ltitle').value.trim()||SPORT[L.sport].n;if($('#lday'))L.day=$('#lday').value||L.day;
 if($('#ltime'))L.started_at=dayTimeIso(L.day,$('#ltime').value);return L}
async function offSaveLog(){const L=offReadLogForm();if(!L)return;if(L.day&&L.day>dayIso(0,TODAY)){toast('Дата не може бути в майбутньому','alert');return}
 try{const row=logRowOf(L);
  if(L.id<0){const it=offItemByLid(L.id);if(it)await offUpdateQueued(it,row)}
  else if(L.id)await offQueueUpd(L.id,row);
  else{const share=!!(L.share&&st.me.status==='active');
   const it=await offEnqueue({kind:'log',row:Object.assign({source:L.file?'file':'manual',file_path:null},row),clearSkip:!L.extra&&!L.file,file:L.file||null,fileName:L.file?L.file.name:null,post:share?{body:row.note||null,photos:L.photo?[L.photo]:[]}:null});
   st.logs.push(offLocalLog(it));if(it.clearSkip)st.logs=st.logs.filter(l=>!(l.day===row.day&&l.status==='skipped'&&l.id>0))}
  st._log=null;closeAll();render();toast(OFF_MSG,'info')}catch(e){fail(e)}}
{const sl0=saveLog;window.saveLog=function(btn){const L=st._log;const n0=(st.logs||[]).length;
 if(L&&(L.id<0||offNow()))return offSaveLog();
 OFF.retry=()=>{if((st.logs||[]).length>n0){st._log=null;closeAll();render();toast('Тренування збережено, а допис не опубліковано: немає звʼязку','alert');return}return offSaveLog()};
 try{return sl0.apply(this,arguments)}finally{OFF.retry=null}}}

/* «Пропустити» */
offWrap('doSkip',async function(btn,wk,i){try{const d=weekPlan(st.me.id,wk).days[i];const it0=d.items[0]||{sport:'bike'};
 const row={day:dayIso(wk,i),sport:it0.sport,workout_id:it0.w||null,title:itemName(it0),status:'skipped',skip_reason:(st._skipR||'інше').toLowerCase()};
 const it=await offEnqueue({kind:'log',row});st.logs.push(offLocalLog(it));st._skipR=null;closeAll();render();toast('Пропуск збережено на телефоні. Тренер отримає сповіщення, коли зʼявиться звʼязок','info')}catch(e){fail(e)}});

/* manual activity form (diary «Додати тренування» / «Редагувати», «Новий допис» → «Тренування») */
{const as0=actSave;actSave=async function(A){if(!(A&&(A.id<0||offNow())))return as0.apply(this,arguments);
 const b=actBuild(A);if(b.err){toast(b.err,'alert');return null}const row=b.row;
 const dup=actDup(row,A.id);if(dup&&!confirm('Схоже, це тренування вже є: «'+(dup.title||SPORT[dup.sport].n)+'», '+fmtDate(parseIso(dup.day))+' '+timeLocal(dup.started_at)+'. Все одно зберегти?'))return null;
 if(A.id<0){const it=offItemByLid(A.id);return it?offUpdateQueued(it,row):null}
 if(A.id)return offQueueUpd(A.id,row);
 let wid=null,title=row.title;if(typeof impPlanMatch==='function'){try{const m=impPlanMatch(row.day,row.sport,new Set());if(m){wid=m.w;if(!(A.title||'').trim()&&m.name)title=m.name}}catch(e){}}
 const it=await offEnqueue({kind:'log',row:Object.assign({source:'manual',file_path:null,workout_id:wid},row,{title})});const l=offLocalLog(it);st.logs.push(l);return l}}
offWrap('actSaveDiary',async function(btn){const A=st._act;if(!A)return;try{const edit=!!A.id;const s=await actSave(A);if(!s)return;st._act=null;closeAll();render();toast(edit&&!(A.id<0)?'Зміни збережено на телефоні. Надішлемо, щойно зʼявиться звʼязок':OFF_MSG,'info')}catch(e){fail(e)}},function(){const A=st._act;return A&&A.id<0});
offWrap('fdPublishAct',async function(btn){const c=st._fc,A=st._act;if(!c||!A)return;const cap=(($('#fccap')||{}).value||c.cap||'').trim();c.cap=cap;if(cap&&!A.note)A.note=cap;
 const b=actBuild(A);if(b.err){toast(b.err,'alert');return}
 try{const photos=[];for(let i=0;i<c.files.length;i++){try{photos.push(await fdCompress(c.files[i]))}catch(e){toast(e.message==='big'?'Фото завелике навіть після стиснення':'Не вдалося відкрити фото. Спробуйте JPG або PNG','alert');return}}
  const saved=await actSave(A);if(!saved)return;
  const it=OFF.items.find(x=>x.qid===saved._q);if(it&&it.kind==='log'&&(photos.length||cap)&&st.me.status==='active'){it.post={body:cap||null,photos};await offPut(it)}
  c.urls.forEach(u=>{try{URL.revokeObjectURL(u)}catch(e){}});st._fc=null;st._act=null;closeAll();render();
  toast(photos.length||cap?'Збережено на телефоні. Тренування і допис надішлемо, щойно зʼявиться звʼязок':OFF_MSG,'info')}catch(e){fail(e)}});

/* delete / undo of items that are still only on the phone */
{const dl0=deleteLog;window.deleteLog=async function(btn,id){if(id<0){const it=offItemByLid(id);if(!it)return;if(!confirm('Видалити це тренування? Воно ще не надіслане, тож зникне лише з телефона.'))return;await offRemove(it.qid);closeAll();render();toast('Видалено з черги','info');return}
 if(offNow()){toast('Видалення потребує інтернету','info');return}return dl0.apply(this,arguments)}}
{const ud0=undoDay;window.undoDay=async function(btn,wk,i){const day=dayIso(wk,i);const rows=st.logs.filter(l=>l.day===day);
 if(rows.length&&rows.every(l=>l.id<0)){if(!confirm(rows.every(l=>l.status==='skipped')?'Скасувати пропуск за цей день?':'Скасувати зарахування за цей день?'))return;for(const l of rows){const it=offItemByLid(l.id);if(it)await offRemove(it.qid)}closeAll();render();toast('Скасовано','info');return}
 if(offNow()){toast('Скасування потребує інтернету','info');return}return ud0.apply(this,arguments)}}

/* ---- UI: «офлайн · дані на HH:MM», «В черзі: N», «Надіслати зараз», «не надіслано» ---- */
function offTag(l){if(!l||!l._q)return '';const it=OFF.items.find(x=>x.qid===l._q);return it&&it.status==='error'?`<span class="tag bad" title="${esc(it.err||'')}">⚠ не прийнято</span>`:`<span class="tag warn">⏳ не надіслано</span>`}
function offAtTxt(){if(!OFF.at)return '';const d=new Date(OFF.at);return (iso(d)===iso(new Date())?'':fmtDate(d)+' ')+hhmm(OFF.at)}
function offBarHtml(){if(!st.me||st.screen!=='app')return '';const q=offMine(),n=q.length,errs=q.filter(x=>x.status==='error').length;const off=offNow();if(!off&&!n)return '';
 return `<div class="offbar ${off?'off':''}" role="status">${off?`<span class="offpill">📡 офлайн${OFF.at?' · дані на '+offAtTxt():''}</span>`:''}${n?`<button class="offq" onclick="openSheet('offq')">${errs?'⚠ ':''}В черзі: ${n}</button>`:''}<span class="grow"></span>${n?`<button class="offsend" onclick="offFlush(true)" ${OFF.flushing?'disabled':''}>${OFF.flushing?'<span class="spin"></span>':'Надіслати зараз'}</button>`:''}</div>`}
{const hv0=headerView;headerView=function(){return hv0.apply(this,arguments)+offBarHtml()}}
{const s0=stravaTag;stravaTag=function(l){return offTag(l)+s0.apply(this,arguments)}}
{const tv0=todayView;todayView=function(){let h=tv0.apply(this,arguments);const t=dayIso(0,TODAY);const rows=logsOn(t,st.me.id);
 const dl=rows.find(l=>l.status==='done');if(dl&&dl._q)h=h.replace('Тренування зараховано</div>','Тренування зараховано</div>'+offTag(dl));
 const sk=rows.find(l=>l.status==='skipped');if(sk&&sk._q)h=h.replace('Тренер отримав сповіщення.</span></div><button class="btn t" style="align-self:center" onclick="undoDay','Тренер отримає сповіщення, коли зʼявиться звʼязок. '+offTag(sk)+'</span></div><button class="btn t" style="align-self:center" onclick="undoDay');
 const w=st.well[t];if(w&&w._q&&h.indexOf('class="card ready')>=0)h=h.replace('class="card ready','data-offwell="1" class="card ready');
 return h}}
function offItemTitle(it){if(it.kind==='well')return 'Самопочуття';const r=it.kind==='upd'?Object.assign({},(st.logs.find(l=>l.id===it.id)||{}),it.row):it.row;
 return (it.kind==='upd'?'Зміни: ':'')+(r.status==='skipped'?'Пропуск: ':'')+(r.title||(SPORT[r.sport]||{}).n||'Тренування')}
function offItemSub(it){const r=it.row||{};const parts=[];if(r.day)parts.push(fmtDate(parseIso(r.day)));if(r.duration_min&&it.kind!=='well')parts.push(fmtMin(r.duration_min));if(r.distance)parts.push(r.sport==='swim'?fmtNum(r.distance)+' м':String(r.distance).replace('.',',')+' км');
 if(it.post)parts.push('допис'+(it.post.photos&&it.post.photos.length?' + фото '+it.post.photos.length:''));if(it.file)parts.push('файл');return parts.join(' · ')}
SHEETS.offq=()=>{const q=offMine();const rows=q.map(it=>{const err=it.status==='error';const lid=it.kind==='log'?it.lid:it.kind==='upd'?it.id:null;
  return `<div class="card offitem"><div class="between" style="gap:8px"><div class="grow" style="min-width:0"><div class="t16 ell">${esc(offItemTitle(it))}</div><div class="t12 sec ell">${esc(offItemSub(it))}</div></div>${err?`<span class="tag bad">⚠ не прийнято</span>`:`<span class="tag warn">⏳ не надіслано</span>`}</div>
  ${err?`<div class="t12 c-bad" style="margin-top:6px">Сервер: ${esc(it.err||'помилка')}</div>`:''}
  <div class="row" style="gap:8px;margin-top:10px;flex-wrap:wrap">${lid!=null&&(it.row||{}).status!=='skipped'?`<button class="btn s" style="width:auto" onclick="offEdit(${lid})">Редагувати</button>`:''}<button class="btn t" style="width:auto" onclick="offAskDel('${it.qid}')">Видалити</button></div></div>`}).join('');
 return {title:'В черзі: '+q.length,body:`<div class="stack"><div class="t14 sec">${offNow()?'Зараз немає звʼязку. Усе збережено на телефоні й надішлеться автоматично, щойно зʼявиться інтернет.':'Ці записи ще не на сервері. Вони надсилаються по черзі, у тому порядку, в якому ви їх зробили.'}</div>${rows||emptyBox('Черга порожня','Усе надіслано')}</div>`,
  foot:q.length?`<button class="btn p" onclick="offFlush(true).then(()=>{if(sheetStack.length&&sheetStack[sheetStack.length-1].name==='offq')renderSheet()})">Надіслати зараз</button>`:''}};
function offEdit(id){closeAll();setTimeout(()=>openEditLog(id),0)}
async function offAskDel(qid){const it=OFF.items.find(x=>x.qid===qid);if(!it)return;if(!confirm('Видалити «'+offItemTitle(it)+'» з черги? Цей запис не потрапить на сервер.'))return;await offRemove(qid);render();renderSheet();toast('Видалено з черги','info')}

/* ---- triggers ---- */
{const r0=render;render=function(){r0.apply(this,arguments);if(OFF.live&&!OFF.offline&&st.screen==='app')offSaveSoon()}}
addEventListener('online',()=>{setTimeout(()=>offFlush(),800)});
addEventListener('offline',()=>{if(st.screen==='app')render()});
addEventListener('focus',()=>{if(offMine().length||OFF.offline)offFlush()});
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&(offMine().length||OFF.offline))offFlush()});
setInterval(()=>{if(navigator.onLine!==false&&(OFF.offline||offMine().some(x=>x.status!=='error')))offFlush()},30000);
if(typeof navigator!=='undefined'&&navigator.serviceWorker)navigator.serviceWorker.addEventListener('message',e=>{if(e.data&&e.data.type==='triton-flush')offFlush()});
{const ss0=startSession;startSession=async function(){const r=await ss0.apply(this,arguments);if(st.screen==='app'&&offMine().some(x=>x.status!=='error')&&!offNow())setTimeout(()=>offFlush(),1500);return r}}
