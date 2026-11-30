/* ---------- «ПЕРШИЙ ДЕНЬ»: майстер після підтвердження заявки ---------- */
const FD_STEPS={inst:['phone','Встановити застосунок'],push:['bell','Сповіщення'],strava:['link','Strava'],well:['heart','Самопочуття']};
function fdKey(){return 'triton_fd_'+((st.me&&st.me.id)||'')}
function fdRow(){return (st.me&&st.me.row)||{}}
function fdDue(){return !!(st.me&&!st.coach&&st.me.status==='active'&&st.me.onboarded&&fdRow().onboarding_due&&!fdRow().onboarding_done_at)}
function fdOpen(auto){
 const steps=['inst','push','strava','well'].filter(k=>!(k==='inst'&&typeof instStandalone==='function'&&instStandalone()));
 let i=0;try{const s=JSON.parse(localStorage.getItem(fdKey())||'null');if(s&&auto&&steps[s.i])i=s.i}catch(e){}
 st._fd={steps,i,auto:!!auto};
 openSheet('firstday');if(!st.strava&&typeof stravaLoad==='function')stravaLoad()}
function fdSave(){try{localStorage.setItem(fdKey(),JSON.stringify({i:st._fd.i}))}catch(e){}}
function fdGo(d){const f=st._fd;if(!f)return;f.i=Math.max(0,Math.min(f.steps.length,f.i+d));fdSave();renderSheet(true)}
async function fdFinish(btn){
 const done=new Date().toISOString();
 await busy(btn,async()=>{try{const r=await sb.from('profiles').update({onboarding_done_at:done,onboarding_due:false}).eq('id',st.me.id).select('onboarding_done_at,onboarding_due').single();if(r.error)throw r.error;Object.assign(st.me.row,r.data)}catch(e){console.warn(e);st.me.row.onboarding_done_at=done}
  try{localStorage.setItem(fdKey(),JSON.stringify({i:0,done}))}catch(e){}
  st._fd=null;closeAll();render();toast('Готово! Гарних тренувань')})}
function fdDots(){const f=st._fd;return `<div class="fd-dots" aria-label="Крок ${Math.min(f.i+1,f.steps.length)} з ${f.steps.length}">${f.steps.map((k,j)=>`<span class="${j<f.i?'ok':j===f.i?'on':''}"></span>`).join('')}</div>`}
function fdState(ok,t){return ok?`<div class="note">${ic('check',20)}<span>${t}</span></div>`:''}
function fdInst(){const i=instInfo();
 if(instStandalone())return fdState(true,'Застосунок уже встановлено на цьому пристрої.');
 if(i.canApk)return `<div class="t14 sec">Іконка TRITON на головному екрані, як у магазині. Відкривається без адресного рядка, оновлюється сама.</div>
  <a class="btn p" href="${APK_URL}" rel="noopener" onclick="toast('Завантаження почалося. Відкрийте файл triton.apk','download')">${ic('download',20)} Завантажити додаток (APK)</a>
  ${i.canPrompt?`<button class="btn s" onclick="instInstall(this)">${ic('phone',20)} Або ярлик на головний екран</button>`:`<button class="btn t" onclick="openSheet('phome')">Інші способи встановлення</button>`}`;
 if(i.canPrompt)return `<div class="t14 sec">Ярлик TRITON на головному екрані відкриває стрічку, як звичайний застосунок.</div><button class="btn p" onclick="instInstall(this)">${ic('phone',20)} Встановити</button>`;
 if(i.iOS&&!i.iosSafari)return `<div class="note">${ic('info',20)}<span>На iPhone додати на екран Додому можна лише в Safari.</span></div><button class="btn p" onclick="instOpenSafari()">Відкрити в Safari</button>`;
 if(i.iOS)return `<div class="t14 sec">У Safari натисніть «Поділитися» ${ic('upload',16)} внизу екрана, далі «На екран Додому» і «Додати».</div><button class="btn p" onclick="openSheet('phome')">${ic('phone',20)} Показати як</button>`;
 return `<div class="t14 sec">Додайте ярлик TRITON на головний екран, щоб відкривати застосунок одним дотиком.</div><button class="btn p" onclick="openSheet('phome')">${ic('phone',20)} Як додати</button>`}
function fdPush(){const on=!!st.pushOn,den=typeof Notification!=='undefined'&&Notification.permission==='denied';
 return `<div class="t14 sec">Нові тренування від тренера, повідомлення в чаті, події секцій і нагороди.</div>
 ${on?fdState(true,'Сповіщення увімкнено на цьому пристрої.')
  :pushIosNeedsInstall()?`<div class="note">${ic('phone',20)}<span>На iPhone сповіщення працюють після додавання TRITON на екран Додому в Safari.</span></div>`
  :!pushSupported()?`<div class="note">${ic('info',20)}<span>Цей браузер не підтримує сповіщення.</span></div>`
  :den?`<div class="note warn">${ic('info',20)}<span>${esc(pushDeniedHelp())}</span></div>`
  :`<button class="btn p" onclick="pushEnable(this)">${ic('bell',20)} Увімкнути сповіщення</button>`}
 <div class="t12 ter">Стан: ${esc(pushStatusLabel())}. Налаштувати можна будь-коли в Профіль → Сповіщення.</div>`}
function fdStrava(){const s=st.strava;
 const imp=`<button class="btn s" onclick="closeAll();setTimeout(pickActivityFile,50)">${ic('upload',20)} Імпорт файлу .fit, .gpx, .tcx</button>`;
 if(!s||s.loading)return `<div class="row12"><span class="spin"></span><span class="t14 sec">Перевіряю Strava…</span></div>${imp}`;
 if(s.connected)return fdState(true,'Strava підключено'+(s.name?' як '+esc(s.name):'')+'. Нові тренування зʼявлятимуться самі.')+imp;
 return `<div class="t14 sec">Тренування з годинника чи велокомпʼютера потраплять у щоденник самі, і план зарахується автоматично.</div>
 ${s.enabled?`<button class="btn p" onclick="stravaConnect(this)">${ic('link',20)} Підключити Strava</button>`:`<div class="note">${ic('info',20)}<span>Автоімпорт Strava адміністратор ще налаштовує.</span></div>`}
 <div class="t12 ter">Без Strava можна завантажувати файли з годинника, Zwift чи Garmin:</div>${imp}`}
function fdWell(){const w=st.well&&st.well[dayIso(0,TODAY)];
 if(w)return fdState(true,'Самопочуття на сьогодні записано. План підлаштовано під нього.');
 return `<div class="t14 sec">Чотири короткі питання щоранку. Тренер бачить, як ви, а план підлаштовується під самопочуття.</div>${wellQHtml()}`}
SHEETS.firstday=()=>{const f=st._fd;if(!f)return {title:'Перший день',body:''};
 if(f.i>=f.steps.length)return {title:'Перший день',body:`<div class="stack" style="text-align:center;padding-top:16px">${fdDots()}<div class="okcircle" style="margin:8px auto 0">${ic('check',28)}</div><div class="t20">Усе готово!</div><div class="t14 sec">Ваш план — у вкладці «План», команда — у «Стрічці». Повернутися до цих кроків можна в Профіль → Перший день.</div></div>`,
  foot:`<button class="btn p" style="width:100%" onclick="fdFinish(this)">Готово</button>`};
 const k=f.steps[f.i],S=FD_STEPS[k];
 const body={inst:fdInst,push:fdPush,strava:fdStrava,well:fdWell}[k]();
 return {title:'Перший день',body:`<div class="stack">${fdDots()}<div class="row12"><span class="ico a">${ic(S[0],20)}</span><div><div class="over">Крок ${f.i+1} / ${f.steps.length}</div><div class="t20">${S[1]}</div></div></div>${body}</div>`,
  foot:`<div class="row" style="gap:8px;width:100%">${f.i>0?`<button class="btn t" onclick="fdGo(-1)">Назад</button>`:''}${fdStepDone(k)?`<button class="btn p" style="flex:1" onclick="fdGo(1)">Далі</button>`:`<button class="btn s" style="flex:1" onclick="fdGo(1)">Пропустити</button>`}</div>`}};
function fdStepDone(k){if(k==='inst')return instStandalone();if(k==='push')return !!st.pushOn;if(k==='strava')return !!(st.strava&&st.strava.connected);if(k==='well')return !!(st.well&&st.well[dayIso(0,TODAY)]);return false}
function fdAuto(){if(!fdDue()||st.screen!=='app'||st._fdShown)return;st._fdShown=true;
 const k=fdKey()+'_n';let n=0;try{n=+localStorage.getItem(k)||0;if(n>=3)return;localStorage.setItem(k,String(n+1))}catch(e){}
 fdOpen(true)}
