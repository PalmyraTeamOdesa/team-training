/* ===================== v18: manual activity form (per-sport fields) — shared by «Новий допис» and the diary «Додати / Редагувати тренування» ===================== */
const ACT_SP=[['bike','Вело'],['run','Біг'],['swim','Плавання'],['gym','Зал / інше']];
const ACT_BIKE=[['road','Шосе'],['gravel','Гревел'],['mtb','МТБ'],['trainer','Станок'],['city','Місто']];
const ACT_SURF=[['road','Дорога'],['trail','Трейл'],['track','Стадіон'],['treadmill','Доріжка']];
const ACT_STROKE=[['free','Вільний'],['breast','Брас'],['back','На спині'],['fly','Батерфляй'],['im','Комплекс']];
const ACT_GYM=[['strength','Силове'],['functional','Функціональне'],['stretch','Розтяжка / йога'],['other','Інше']];
const ACT_FEEL=[[1,'😫','Погано'],[2,'😕','Так собі'],[3,'🙂','Нормально'],[4,'😀','Добре'],[5,'🤩','Супер']];
const ACT_WX=[['sun','☀️ Сонячно'],['cloud','☁️ Хмарно'],['rain','🌧 Дощ'],['wind','💨 Вітер'],['snow','❄️ Сніг'],['heat','🔥 Спека'],['indoor','🏠 У приміщенні']];
const ACT_LBL={bike:Object.fromEntries(ACT_BIKE),surface:Object.fromEntries(ACT_SURF),stroke:Object.fromEntries(ACT_STROKE),gym:Object.fromEntries(ACT_GYM),wx:Object.fromEntries(ACT_WX)};

function actNum(v){if(v==null||v==='')return NaN;return nfParse(String(v))}
function actStr(n,d){if(n==null||n===''||!isFinite(+n))return '';d=d||0;let x=(+n).toFixed(d);if(d)x=x.replace(/\.?0+$/,'');return x.replace('.',',')}
function actDefSport(){if(typeof FD!=='undefined'&&FD.sport&&FD.sport!=='all'&&SPORT[FD.sport])return FD.sport;const s=(typeof memberSecs==='function'?memberSecs():[]).find(x=>SPORT[x]);return s||'bike'}
function actNow(){const d=new Date();return {day:iso(d),time:String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0')}}
function actNew(sport,day){const n=actNow();return {sport:sport||actDefSport(),title:'',day:day||n.day,time:day&&day!==n.day?'':n.time,h:'',m:'',s:'',dist:'',spd:'',spdAuto:true,pm:'',ps:'',paceAuto:true,
 maxSpd:'',elev:'',pow:'',np:'',maxPow:'',hr:'',maxHr:'',cad:'',maxCad:'',kcal:'',kj:'',rpe:null,temp:'',note:'',bikeType:'',surface:'',steps:'',water:'pool',pool:'25',stroke:'',strokes:'',swolf:'',gymType:'',feel:null,wx:[],more:false,det0:{}}}
function actFromRow(l){const d=l.details||{};const sec=l.moving_sec||((l.duration_min||0)*60);const A=actNew(l.sport,l.day);
 Object.assign(A,{id:l.id,edit:true,source:l.source,workout_id:l.workout_id,title:l.title||'',day:l.day,time:timeLocal(l.started_at),
  h:sec?String(Math.floor(sec/3600)):'',m:sec?String(Math.floor(sec%3600/60)):'',s:sec?String(sec%60):'',
  dist:l.distance!=null?actStr(l.distance,l.sport==='swim'?0:2):'',maxSpd:actStr(l.max_speed,1),elev:actStr(l.elevation_m),pow:actStr(l.avg_power),np:actStr(l.np),maxPow:actStr(l.max_power),
  hr:actStr(l.avg_hr),maxHr:actStr(l.max_hr),cad:actStr(l.cadence),maxCad:actStr(d.max_cadence),kcal:actStr(l.kcal),kj:actStr(d.kj),rpe:l.rpe||null,temp:actStr(l.temp_c,1),note:l.note||'',
  bikeType:d.bike_type||'',surface:d.surface||'',steps:actStr(d.steps),water:d.water||'pool',pool:d.pool_m?String(d.pool_m):'25',stroke:d.stroke||'',strokes:actStr(d.strokes),swolf:actStr(d.swolf),gymType:d.gym_type||'',
  feel:d.feel||null,wx:Array.isArray(d.weather)?d.weather.slice():[],det0:Object.assign({},d)});
 if(d.avg_speed){A.spd=actStr(d.avg_speed,1);A.spdAuto=false}
 if(l.pace_sec&&(l.sport==='run'||l.sport==='swim')){A.pm=String(Math.floor(l.pace_sec/60));A.ps=String(l.pace_sec%60).padStart(2,'0');A.paceAuto=false}
 actAuto(A,true);
 A.more=!!(A.maxSpd||A.np||A.maxPow||A.maxHr||A.cad||A.maxCad||A.kj||A.steps||A.strokes||A.swolf||A.feel||A.wx.length||(A.kcal&&l.sport!=='gym')||A.bikeType||A.surface);return A}
function actSec(A){const h=actNum(A.h)||0,m=actNum(A.m)||0,s=actNum(A.s)||0;return Math.round(h*3600+m*60+s)}
function actDistKm(A){const d=actNum(A.dist);if(!(d>0))return 0;return A.sport==='swim'?d/1000:d}
/* recompute the auto fields (speed / pace) and push them into the inputs without re-rendering */
function actAuto(A,silent){const sec=actSec(A),d=actNum(A.dist);
 if(A.sport==='bike'&&A.spdAuto){A.spd=sec>0&&d>0?actStr(d/(sec/3600),1):'';if(!silent){const e=$('#af-spd');if(e)e.value=A.spd}}
 if((A.sport==='run'||A.sport==='swim')&&A.paceAuto){let p=0;if(sec>0&&d>0)p=Math.round(A.sport==='run'?sec/d:sec/(d/100));
  A.pm=p?String(Math.floor(p/60)):'';A.ps=p?String(p%60).padStart(2,'0'):'';if(!silent){const a=$('#af-pm'),b=$('#af-ps');if(a)a.value=A.pm;if(b)b.value=A.ps}}
 if(!silent){const k=$('#af-kj');if(k){const pw=actNum(A.pow);k.placeholder=pw>0&&sec>0?'≈ '+Math.round(pw*sec/1000):'—'}
  const t=$('#af-auto');if(t)t.textContent=A.sport==='bike'?(A.spdAuto?'рахується автоматично':'введено вручну'):(A.paceAuto?'рахується автоматично':'введено вручну')}}
function actIn(k,v){const A=st._act;if(!A)return;A[k]=v;
 if(k==='spd'){A.spdAuto=!String(v).trim()}if(k==='pm'||k==='ps'){A.paceAuto=!String(A.pm).trim()&&!String(A.ps).trim()}
 if(['h','m','s','dist','spd','pm','ps','pow'].includes(k))actAuto(A)}
function actPick(k,v){const A=st._act;if(!A)return;if(k==='wx'){const i=A.wx.indexOf(v);if(i>=0)A.wx.splice(i,1);else A.wx.push(v)}else if(k==='rpe'||k==='feel')A[k]=A[k]===+v?null:+v;else A[k]=A[k]===v&&k!=='water'&&k!=='pool'?'':v;actKeep();renderSheet()}
function actSport(v){const A=st._act;if(!A||A.sport===v)return;actKeep();const km=actDistKm(A);A.sport=v;
 if(v==='swim'&&km)A.dist=String(Math.round(km*1000));else if(v!=='swim'&&v!=='gym'&&km)A.dist=actStr(km,2);
 A.spdAuto=true;A.paceAuto=true;actAuto(A,true);renderSheet()}
function actMore(){const A=st._act;if(!A)return;actKeep();A.more=!A.more;renderSheet()}
function actTempSign(){const A=st._act;if(!A)return;let t=String(A.temp||'').trim();t=t.startsWith('-')||t.startsWith('−')?t.slice(1):'-'+(t||'');A.temp=t;const e=$('#af-temp');if(e){e.value=t;e.focus()}}
/* read text inputs that are not bound by oninput (title, note, date/time) */
function actKeep(){const A=st._act;if(!A)return;const g=id=>{const e=$('#'+id);return e?e.value:null};
 const t=g('af-title');if(t!=null)A.title=t;const n=g('af-note');if(n!=null)A.note=n;const d=g('af-day');if(d!=null)A.day=d;const tm=g('af-time');if(tm!=null)A.time=tm}

/* ---------- rendering ---------- */
function afIn(k,label,unit,o){o=o||{};const A=st._act;return `<div class="af${o.wide?' wide':''}"><label for="af-${k}">${label}</label><div class="nf-box"><input class="nf-inp" id="af-${k}" inputmode="${o.im||'decimal'}" autocomplete="off" enterkeyhint="next" value="${esc(A[k]==null?'':String(A[k]))}" placeholder="${esc(o.ph||'')}" oninput="actIn('${k}',this.value)">${unit?`<span class="nf-u">${unit}</span>`:''}${o.btn||''}</div>${o.hint?`<div class="t11 ter" ${o.hintId?`id="${o.hintId}"`:''}>${o.hint}</div>`:''}</div>`}
function afChips(k,opts,cur){return `<div class="chips">${opts.map(x=>`<button type="button" class="chip ${cur===x[0]?'on':''}" onclick="actPick('${k}','${x[0]}')">${x[1]}</button>`).join('')}</div>`}
function afGroup(label,inner){return `<div class="field"><label>${label}</label>${inner}</div>`}
function afTime(){const A=st._act;const b=(k,u,ph,max)=>`<div class="nf-box ahms-b"><input class="nf-inp" id="af-${k}" inputmode="numeric" maxlength="${max}" autocomplete="off" placeholder="${ph}" value="${esc(String(A[k]||''))}" oninput="actIn('${k}',this.value.replace(/\\D/g,''))" aria-label="${u}"><span class="nf-u">${u}</span></div>`;
 return afGroup(A.sport==='gym'?'Тривалість':'Час руху',`<div class="ahms">${b('h','год','0',2)}${b('m','хв','00',2)}${b('s','с','00',2)}</div>`)}
function afPace(){const A=st._act;const unit=A.sport==='swim'?'/100 м':'/км';
 return `<div class="af wide"><label for="af-pm">${A.sport==='swim'?'Темп на 100 м':'Середній темп'}</label><div class="ahms"><div class="nf-box ahms-b"><input class="nf-inp" id="af-pm" inputmode="numeric" maxlength="2" placeholder="хв" value="${esc(A.pm)}" oninput="actIn('pm',this.value.replace(/\\D/g,''))" aria-label="хвилин"><span class="nf-u">:</span></div><div class="nf-box ahms-b"><input class="nf-inp" id="af-ps" inputmode="numeric" maxlength="2" placeholder="сс" value="${esc(A.ps)}" oninput="actIn('ps',this.value.replace(/\\D/g,''))" aria-label="секунд"><span class="nf-u">${unit}</span></div></div><div class="t11 ter" id="af-auto">${A.paceAuto?'рахується автоматично':'введено вручну'}</div></div>`}
function afTemp(){const A=st._act;return afIn('temp',A.sport==='swim'&&A.water==='open'?'Температура води':'Температура','°C',{im:'decimal',ph:'напр. 8',btn:`<button type="button" class="af-sign" onclick="actTempSign()" aria-label="Змінити знак (мінус)">±</button>`})}
function afRpe(){const A=st._act;return afGroup('Відчуття навантаження (RPE)',`<div class="arpe">${[1,2,3,4,5,6,7,8,9,10].map(n=>`<button type="button" class="${A.rpe===n?'on':''}" onclick="actPick('rpe',${n})">${n}</button>`).join('')}</div><div class="t11 ter">1 — дуже легко, 10 — максимум</div>`)}
function afFeel(){const A=st._act;return afGroup('Самопочуття',`<div class="afeel">${ACT_FEEL.map(f=>`<button type="button" class="${A.feel===f[0]?'on':''}" onclick="actPick('feel',${f[0]})" aria-label="${f[2]}"><span>${f[1]}</span><span class="t11">${f[2]}</span></button>`).join('')}</div>`)}
function afWx(){const A=st._act;return afGroup('Погода / умови',`<div class="chips">${ACT_WX.map(x=>`<button type="button" class="chip ${A.wx.includes(x[0])?'on':''}" onclick="actPick('wx','${x[0]}')">${x[1]}</button>`).join('')}</div>`)}
function actForm(opt){opt=opt||{};const A=st._act;const sp=A.sport;const g=(...x)=>`<div class="agrid">${x.join('')}</div>`;
 let h=`<div class="field"><label>Вид спорту</label><div class="asport">${ACT_SP.map(x=>`<button type="button" class="${sp===x[0]?'on':''}" onclick="actSport('${x[0]}')">${ic(SPORT[x[0]].i,22)}<span>${x[1]}</span></button>`).join('')}</div></div>
 <div class="field"><label for="af-title">Назва</label><input class="inp" id="af-title" maxlength="120" value="${esc(A.title||'')}" placeholder="${esc({bike:'Наприклад: ранковий заїзд',run:'Наприклад: легкий біг у парку',swim:'Наприклад: басейн, техніка',gym:'Наприклад: силове на ноги'}[sp])}"></div>
 <div class="agrid"><div class="field"><label for="af-day">Дата</label><input class="inp" id="af-day" type="date" value="${A.day}" max="${iso(new Date())}" onchange="st._act.day=this.value"></div><div class="field"><label for="af-time">Час початку</label><input class="inp" id="af-time" type="time" value="${A.time||''}" onchange="st._act.time=this.value"></div></div>
 ${afTime()}`;
 let main='',more='';
 if(sp==='bike'){
  main=g(afIn('dist','Дистанція','км',{ph:'0,0'}),afIn('spd','Сер. швидкість','км/год',{ph:'авто',hint:A.spdAuto?'рахується автоматично':'введено вручну',hintId:'af-auto'}),
   afIn('pow','Сер. потужність','Вт',{im:'numeric',ph:'—'}),afIn('elev','Набір висоти','м',{im:'numeric',ph:'—'}),afIn('hr','Сер. пульс','уд/хв',{im:'numeric',ph:'—'}),afTemp());
  more=afGroup('Тип заїзду',afChips('bikeType',ACT_BIKE,A.bikeType))+g(afIn('maxSpd','Макс. швидкість','км/год',{ph:'—'}),afIn('np','NP','Вт',{im:'numeric',ph:'—'}),afIn('maxPow','Макс. потужність','Вт',{im:'numeric',ph:'—'}),
   afIn('maxHr','Макс. пульс','уд/хв',{im:'numeric',ph:'—'}),afIn('cad','Сер. каденс','об/хв',{im:'numeric',ph:'—'}),afIn('maxCad','Макс. каденс','об/хв',{im:'numeric',ph:'—'}),afIn('kj','Робота','кДж',{im:'numeric',ph:(actNum(A.pow)>0&&actSec(A)>0)?'≈ '+Math.round(actNum(A.pow)*actSec(A)/1000):'—'}),afIn('kcal','Калорії','ккал',{im:'numeric',ph:'—'}))}
 else if(sp==='run'){
  main=g(afIn('dist','Дистанція','км',{ph:'0,0'}),afIn('elev','Набір висоти','м',{im:'numeric',ph:'—'}),afPace(),afIn('hr','Сер. пульс','уд/хв',{im:'numeric',ph:'—'}),afTemp());
  more=afGroup('Покриття',afChips('surface',ACT_SURF,A.surface))+g(afIn('maxHr','Макс. пульс','уд/хв',{im:'numeric',ph:'—'}),afIn('cad','Каденс','кр/хв',{im:'numeric',ph:'—'}),afIn('steps','Кроки','',{im:'numeric',ph:'—'}),afIn('kcal','Калорії','ккал',{im:'numeric',ph:'—'}))}
 else if(sp==='swim'){
  main=afGroup('Де плавали',afChips('water',[['pool','Басейн'],['open','Відкрита вода']],A.water))+(A.water==='pool'?afGroup('Довжина басейну',afChips('pool',[['25','25 м'],['50','50 м'],['33','33 м'],['20','20 м']],A.pool)):'')
   +g(afIn('dist','Дистанція','м',{im:'numeric',ph:'0'}),afIn('hr','Сер. пульс','уд/хв',{im:'numeric',ph:'—'}),afPace(),afTemp())+afGroup('Основний стиль',afChips('stroke',ACT_STROKE,A.stroke));
  more=g(afIn('maxHr','Макс. пульс','уд/хв',{im:'numeric',ph:'—'}),afIn('strokes','Гребків усього','',{im:'numeric',ph:'—'}),afIn('swolf','SWOLF','',{im:'numeric',ph:'—'}),afIn('kcal','Калорії','ккал',{im:'numeric',ph:'—'}))}
 else{
  main=afGroup('Тип тренування',afChips('gymType',ACT_GYM,A.gymType))+g(afIn('hr','Сер. пульс','уд/хв',{im:'numeric',ph:'—'}),afIn('kcal','Калорії','ккал',{im:'numeric',ph:'—'}),afTemp());
  more=g(afIn('maxHr','Макс. пульс','уд/хв',{im:'numeric',ph:'—'}))}
 h+=main+afRpe();
 h+=`<button type="button" class="amore ${A.more?'on':''}" onclick="actMore()" aria-expanded="${A.more}"><span>Більше параметрів</span>${ic('chev',18)}</button>`;
 if(A.more)h+=`<div class="stack amore-b">${more}${afFeel()}${afWx()}</div>`;
 if(!opt.noNote)h+=`<div class="field"><label for="af-note">Нотатка (необовʼязково)</label><textarea class="inp" id="af-note" rows="2" maxlength="2000" placeholder="Наприклад: тримав каденс 90, вітер у спину">${esc(A.note||'')}</textarea></div>`;
 return h}

/* ---------- validation + row ---------- */
function actBuild(A){actKeep();const sp=A.sport;const n=k=>{const v=actNum(A[k]);return isFinite(v)?v:null};const has=k=>String(A[k]==null?'':A[k]).trim()!=='';
 const bad=(k,lbl)=>has(k)&&n(k)==null?'Перевірте поле «'+lbl+'»: потрібне число':null;
 const today=iso(new Date());if(!A.day)return {err:'Вкажіть дату'};if(A.day>today)return {err:'Дата не може бути в майбутньому'};
 const started=A.time?dayTimeIso(A.day,A.time):null;if(started&&Date.parse(started)>Date.now()+5*60e3)return {err:'Час початку ще не настав'};
 const sec=actSec(A);if(!(sec>0))return {err:sp==='gym'?'Вкажіть тривалість тренування':'Вкажіть час руху (години, хвилини чи секунди)'};
 if((actNum(A.m)||0)>59||(actNum(A.s)||0)>59)return {err:'Хвилини і секунди — від 0 до 59'};if(sec>24*3600)return {err:'Тривалість не може бути більшою за 24 години'};
 for(const [k,l] of [['dist','Дистанція'],['spd','Сер. швидкість'],['maxSpd','Макс. швидкість'],['elev','Набір висоти'],['pow','Сер. потужність'],['np','NP'],['maxPow','Макс. потужність'],['hr','Сер. пульс'],['maxHr','Макс. пульс'],['cad','Каденс'],['maxCad','Макс. каденс'],['kcal','Калорії'],['kj','Робота'],['temp','Температура'],['steps','Кроки'],['strokes','Гребків усього'],['swolf','SWOLF']]){const e=bad(k,l);if(e)return {err:e}}
 const dist=sp==='gym'?null:n('dist');const km=dist?(sp==='swim'?dist/1000:dist):0;
 const lim={bike:[0,1000],run:[0,300],swim:[0,30000]}[sp];if(dist!=null&&lim&&(dist<0||dist>lim[1]))return {err:sp==='swim'?'Дистанція плавання — до 30 000 м':'Дистанція виглядає завеликою'};
 const hr=n('hr'),mhr=n('maxHr');if(hr!=null&&(hr<30||hr>230))return {err:'Середній пульс — від 30 до 230 уд/хв'};if(mhr!=null&&(mhr<30||mhr>240))return {err:'Макс. пульс — від 30 до 240 уд/хв'};if(hr&&mhr&&mhr<hr)return {err:'Макс. пульс не може бути меншим за середній'};
 const temp=n('temp');if(temp!=null&&(temp<-50||temp>55))return {err:'Температура — від −50 до 55 °C'};
 let spd=null,pace=null;
 if(sp==='bike'){spd=n('spd');if(spd!=null&&(spd<=0||spd>90))return {err:'Середня швидкість — до 90 км/год'};const ms=n('maxSpd');if(ms!=null&&(ms<0||ms>130))return {err:'Макс. швидкість — до 130 км/год'};if(ms&&spd&&ms<spd)return {err:'Макс. швидкість не може бути меншою за середню'};
  for(const [k,l,mx] of [['pow','Сер. потужність',2000],['np','NP',2000],['maxPow','Макс. потужність',3000]]){const v=n(k);if(v!=null&&(v<0||v>mx))return {err:'«'+l+'» — до '+mx+' Вт'}}
  if(n('pow')&&n('maxPow')&&n('maxPow')<n('pow'))return {err:'Макс. потужність не може бути меншою за середню'}}
 if(sp==='run'||sp==='swim'){if(has('pm')||has('ps')){const p=(actNum(A.pm)||0)*60+(actNum(A.ps)||0);if((actNum(A.ps)||0)>59)return {err:'Секунди темпу — від 0 до 59'};pace=p>0?Math.round(p):null}
  if(pace&&sp==='run'&&(pace<120||pace>1800))return {err:'Темп бігу — від 2:00 до 30:00 хв/км'};if(pace&&sp==='swim'&&(pace<40||pace>600))return {err:'Темп плавання — від 0:40 до 10:00 на 100 м'}}
 const cad=n('cad');if(cad!=null&&(cad<0||cad>(sp==='run'?260:200)))return {err:'Каденс виглядає завеликим'};
 const ri=v=>v==null?null:Math.round(v);
 const det=Object.assign({},A.det0||{});['avg_speed','bike_type','max_cadence','kj','surface','steps','pool_m','water','stroke','strokes','swolf','gym_type','feel','weather'].forEach(k=>delete det[k]);
 if(sp==='bike'){if(spd&&!A.spdAuto)det.avg_speed=+spd.toFixed(1);if(A.bikeType)det.bike_type=A.bikeType;if(n('maxCad'))det.max_cadence=ri(n('maxCad'));const kj=n('kj')||(n('pow')?Math.round(n('pow')*sec/1000):null);if(kj)det.kj=ri(kj)}
 if(sp==='run'){if(A.surface)det.surface=A.surface;if(n('steps'))det.steps=ri(n('steps'))}
 if(sp==='swim'){det.water=A.water||'pool';if(A.water!=='open'&&A.pool)det.pool_m=+A.pool;if(A.stroke)det.stroke=A.stroke;if(n('strokes'))det.strokes=ri(n('strokes'));if(n('swolf'))det.swolf=ri(n('swolf'))}
 if(sp==='gym'&&A.gymType)det.gym_type=A.gymType;
 if(A.feel)det.feel=A.feel;if(A.wx&&A.wx.length)det.weather=A.wx.slice();
 if(!pace&&km&&(sp==='run'||sp==='swim'))pace=Math.round(sp==='run'?sec/km:sec/(dist/100));
 const dur=Math.max(1,Math.round(sec/60));const pow=sp==='bike'?ri(n('pow')):null,np=sp==='bike'?ri(n('np')):null;
 const kcal=ri(n('kcal'))||(sp==='bike'&&det.kj?det.kj:null);
 const row={day:A.day,sport:sp,title:(A.title||'').trim()||SPORT[sp].n,status:'done',duration_min:dur,moving_sec:sec,distance:dist?+dist.toFixed(sp==='swim'?0:2):null,
  avg_power:pow,np,max_power:sp==='bike'?ri(n('maxPow')):null,avg_hr:ri(hr),max_hr:ri(mhr),cadence:sp==='bike'||sp==='run'?ri(cad):null,elevation_m:sp==='bike'||sp==='run'?ri(n('elev')):null,
  kcal,rpe:A.rpe||null,pace_sec:sp==='run'||sp==='swim'?pace:null,max_speed:sp==='bike'&&n('maxSpd')?+n('maxSpd').toFixed(1):null,temp_c:temp!=null?+temp.toFixed(1):null,
  note:(A.note||'').trim()||null,started_at:started,details:Object.keys(det).length?det:null};
 row.tss=tssOf({sport:sp,dur:sec/60,np,pow,rpe:A.rpe||5});
 return {row}}
/* same ±5 min rule as the file import (start within 5 min and similar duration) */
function actDup(row,exceptId){if(!row.started_at)return null;const t=Date.parse(row.started_at);
 return (st.logs||[]).find(l=>l.id!==exceptId&&l.status==='done'&&l.started_at&&Math.abs(Date.parse(l.started_at)-t)<=5*60e3&&(!l.duration_min||Math.abs(l.duration_min-row.duration_min)<=Math.max(5,l.duration_min*.15)))}
/* insert a new manual log (with plan auto-match like the import) or update an existing one; returns the saved row */
async function actSave(A){const b=actBuild(A);if(b.err){toast(b.err,'alert');return null}const row=b.row;
 const dup=actDup(row,A.id);if(dup&&!confirm('Схоже, це тренування вже є: «'+(dup.title||SPORT[dup.sport].n)+'», '+fmtDate(parseIso(dup.day))+' '+timeLocal(dup.started_at)+'. Все одно зберегти?'))return null;
 if(A.id){const saved=D(await sb.from('workout_logs').update(row).eq('id',A.id).eq('athlete_id',st.me.id).select().single());
  st.logs=st.logs.map(l=>l.id===saved.id?saved:l);if(typeof _logv!=='undefined')_logv[saved.id]=saved;await syncLogPosts(saved);if(typeof FLOG!=='undefined')delete FLOG[saved.id];return saved}
 let wid=null,title=row.title;if(typeof impPlanMatch==='function'){try{const m=impPlanMatch(row.day,row.sport,new Set());if(m){wid=m.w;if(!(A.title||'').trim()&&m.name)title=m.name}}catch(e){}}
 const saved=D(await sb.from('workout_logs').insert(Object.assign({athlete_id:st.me.id,source:'manual',file_path:null,workout_id:wid},row,{title})).select().single());
 st.logs.push(saved);return saved}

/* ---------- diary: «Додати тренування» and «Редагувати» use the same form ---------- */
openExtraLog=function(day){st._act=actNew(null,day);st._act.diary=true;openSheet('actlog')};
{const oe=openEditLog;openEditLog=function(id){const l=(st.logs||[]).find(x=>x.id===id)||(typeof _logv!=='undefined'&&_logv[id]);if(!l||(l.athlete_id&&l.athlete_id!==st.me.id))return;if(l.status!=='done')return oe(id);st._act=actFromRow(l);st._act.diary=true;openSheet('actlog')}}
SHEETS.actlog=()=>{const A=st._act;if(!A)return {title:'Тренування',body:''};
 const hint=A.edit&&A.source==='strava'?`<div class="note">${ic('info',20)}<span>Це тренування зі Strava. Після збереження наступна синхронізація не перезапише ваші правки.</span></div>`:A.edit?`<div class="t14 sec">Виправте цифри, дату чи нотатку і збережіть.</div>`:`<div class="t14 sec">Оберіть вид спорту — покажемо лише потрібні поля. Заповнюйте те, що знаєте.</div>`;
 return {title:A.edit?'Редагувати тренування':'Додати тренування',full:true,body:`<div class="stack">${hint}${actForm()}</div>`,foot:`<button class="btn p" onclick="actSaveDiary(this)">${A.edit?'Зберегти':'Зарахувати'}</button>`}};
async function actSaveDiary(btn){const A=st._act;await busy(btn,async()=>{const edit=!!A.id;const s=await actSave(A);if(!s)return;st._act=null;closeAll();render();toast(edit?'Зміни збережено':'Чудово! Тренування зараховано');if(!edit&&typeof checkNewAch==='function')checkNewAch()})}

/* ---------- «Новий допис»: tab «Тренування» (manual activity + photos + caption) or «Допис» (photos / text, optionally linked) ---------- */
{const fc0=fdCompose;fdCompose=function(logId){fc0(logId);st._fc.mode=logId?'post':'act';st._act=actNew();renderSheet()}}
{const S0=SHEETS.fcompose;SHEETS.fcompose=a=>{const c=st._fc||(st._fc={files:[],urls:[],cap:'',log:null,mode:'act'});if(!c.mode)c.mode='act';
 const tabs=`<div class="seg">${[['act','Тренування'],['post','Лише фото / текст']].map(x=>`<button class="${c.mode===x[0]?'on':''}" onclick="fdMode('${x[0]}')">${x[1]}</button>`).join('')}</div>`;
 if(c.mode!=='act'){const r=S0(a);r.body=`<div class="stack">${tabs}${r.body}</div>`;return r}
 if(!st._act)st._act=actNew();
 const photos=c.files.length?`<div class="fcgrid">${c.urls.map((u,i)=>`<div class="fcph"><img src="${u}" alt=""><button class="ib" onclick="fdUnpick(${i})" aria-label="Прибрати фото">${ic('x',16)}</button></div>`).join('')}${c.files.length<6?`<button class="fcph add" onclick="fdPick()" aria-label="Додати ще фото">${ic('plus',24)}</button>`:''}</div>`
   :`<button class="fdrop sm" onclick="fdPick()">${ic('camera',24)}<span class="t14 w6">Додати фото (необовʼязково)</span><span class="t12 ter">JPEG, до 1 МБ · до 6 фото</span></button>`;
 const body=`<div class="stack">${tabs}${actForm({noNote:true})}
  <div class="over" style="margin-top:4px">Фото і підпис</div>${photos}
  <div class="s8"><textarea class="inp" id="fccap" rows="3" maxlength="2000" placeholder="Що було цікавого на тренуванні? (необовʼязково)" oninput="st._fc.cap=this.value">${esc(c.cap)}</textarea></div>
  ${st.me.hide?`<div class="t12 ter">${ic('eyeoff',14)} Цифри в стрічці приховані вашими налаштуваннями приватності</div>`:''}</div>`;
 return {title:'Новий допис',full:true,body,foot:`<button class="btn p" style="flex:1" onclick="fdPublishAct(this)">Опублікувати</button>`}}}
function fdMode(m){if(!st._fc)return;actKeep();const cap=$('#fccap');if(cap)st._fc.cap=cap.value;st._fc.mode=m;renderSheet()}
async function fdPublishAct(btn){const c=st._fc,A=st._act;if(!c||!A)return;const cap=(($('#fccap')||{}).value||c.cap||'').trim();c.cap=cap;if(cap&&!A.note)A.note=cap;
 const b=actBuild(A);if(b.err){toast(b.err,'alert');return}
 await busy(btn,async()=>{const paths=[];let saved=null;try{
   saved=await actSave(A);if(!saved)return;
   for(let i=0;i<c.files.length;i++){let bl;try{bl=await fdCompress(c.files[i])}catch(e){throw new Error(e.message==='big'?'Фото завелике навіть після стиснення':'Не вдалося відкрити фото. Спробуйте JPG або PNG')}
    const path=st.me.id+'/'+Date.now()+'_'+i+'.jpg';D(await sb.storage.from('photos').upload(path,bl,{contentType:'image/jpeg',upsert:false}));paths.push(path)}
   if(paths.length||cap){const p=D(await sb.from('posts').insert({kind:'workout',sport:saved.sport,title:saved.title||'',body:cap||null,stats:st.me.hide?[]:postStats(saved),photo_path:paths[0]||null,photo_paths:paths,log_id:saved.id}).select('*, post_likes(user_id), post_comments(id,author_id,body,created_at)').single());if(st.posts)st.posts.unshift(p)}
   c.urls.forEach(u=>{try{URL.revokeObjectURL(u)}catch(e){}});st._fc=null;st._act=null;closeAll();render();toast('Опубліковано. Тренування є і в щоденнику');if(typeof checkNewAch==='function')checkNewAch();
   if(!fdActive())go('feed');feedLoad(true)}
  catch(e){if(paths.length)try{await sb.storage.from('photos').remove(paths)}catch(_){}
   if(saved){toast('Тренування збережено, але фото не завантажилось: '+(e.message||'помилка'),'alert');st._fc=null;st._act=null;closeAll();render();feedLoad(true);return}throw e}})}

/* ---------- display helpers for the feed card, detail and diary ---------- */
function actTemp(t){if(t==null||t==='')return null;const v=+t;return (v<0?'−':v>0?'+':'')+String(Math.abs(Math.round(v*10)/10)).replace('.',',')+' °C'}
function actTags(x){const d=x.details||{};const s=[];const t=actTemp(x.temp_c);if(t)s.push('🌡 '+t);
 if(d.bike_type)s.push(ACT_LBL.bike[d.bike_type]);if(d.surface)s.push(ACT_LBL.surface[d.surface]);if(d.water)s.push(d.water==='open'?'Відкрита вода':'Басейн'+(d.pool_m?' '+d.pool_m+' м':''));if(d.stroke)s.push(ACT_LBL.stroke[d.stroke]);if(d.gym_type)s.push(ACT_LBL.gym[d.gym_type]);
 if(Array.isArray(d.weather))d.weather.forEach(w=>{if(ACT_LBL.wx[w])s.push(ACT_LBL.wx[w])});if(d.feel){const f=ACT_FEEL.find(z=>z[0]===d.feel);if(f)s.push(f[1]+' '+f[2])}if(x.rpe)s.push('RPE '+x.rpe);return s.filter(Boolean)}
function actLogvRows(l){const d=l.details||{};return [['Час руху',l.moving_sec?fdHms(l.moving_sec):''],['Сер. швидкість',l.sport==='bike'&&fdSpeed(l)?fdSpeed(l)+' км/год':''],['Макс. швидкість',l.max_speed?String(l.max_speed).replace('.',',')+' км/год':''],
 ['Температура',actTemp(l.temp_c)||''],['Макс. каденс',d.max_cadence?d.max_cadence+' об/хв':''],['Робота',d.kj?d.kj+' кДж':''],['Кроки',d.steps?fmtNum(d.steps):''],['Гребків',d.strokes||''],['SWOLF',d.swolf||''],
 ['Умови',actTags(Object.assign({},l,{temp_c:null,rpe:null})).join(' · ')]]}
