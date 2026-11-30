/* ---------- «Навантаження секцій»: load summary for the admin and section coaches (v21) ----------
   Server: public.section_load(p_period) → per section: hours, TSS, plan %, athletes; per athlete: CTL/ATL/TSB
   (same 42/7-day model as prog.js fitness()), last log and flags. Admin sees all sections, a section coach only theirs. */
const SL_PER=[['week','Цей тиждень'],['last','Минулий'],['4w','4 тижні']];
const SL_TSB=-30,SL_JUMP=1.5,SL_PLAN=50,SL_IDLE=7;
st.sl=st.sl||{per:'week',data:{},open:{},busy:false};
function canSeeLoad(){if(st.me&&st.sl.uid!==st.me.id){st.sl.uid=st.me.id;st.sl.data={};st.sl.open={}}return !!st.me&&(isCoach()||(typeof coachSecs==='function'&&coachSecs().length>0))}
async function slLoad(per,force){const S=st.sl;per=per||S.per;if(S.data[per]&&!force)return S.data[per];
 const {data,error}=await sb.rpc('section_load',{p_period:per});if(error)throw error;S.data[per]=Object.assign(data||{},{at:Date.now()});return S.data[per]}
function slFmtH(m){m=+m||0;if(!m)return '0 год';const h=m/60;return (h<10?h.toFixed(1).replace('.',','):Math.round(h))+' год'}
function slPct(done,pl){return pl?Math.round(done/pl*100):null}
function slPctCls(p){return p==null?'ter':p>=80?'c-ok':p>=SL_PLAN?'c-warn':'c-bad'}
function slSigned(v){v=Math.round(+v||0);return (v>0?'+':v<0?'−':'')+Math.abs(v)}
function slAgo(d,today){if(!d)return 'ще немає тренувань';const n=Math.round((parseIso(today)-parseIso(d))/864e5);return n<=0?'останнє сьогодні':n===1?'останнє вчора':'останнє '+n+' дн. тому'}
function slFlags(m,today){const f=[];
 if(m.over){if(+m.tsb<SL_TSB)f.push(['bad','перевантаження · TSB '+slSigned(m.tsb)]);if(+m.base4>=30&&+m.w7>SL_JUMP*+m.base4)f.push(['bad','перевантаження · ×'+(m.w7/m.base4).toFixed(1).replace('.',',')+' за 7 днів'])}
 if(m.under){if(!m.last_day||m.last_day<isoAdd(today,-SL_IDLE))f.push(['warn',m.last_day?'пропуски · '+Math.round((parseIso(today)-parseIso(m.last_day))/864e5)+' дн. без тренувань':'недовантаження · немає тренувань']);
  if(m.planned>=2&&(m.pct||0)<SL_PLAN)f.push(['warn','недовантаження · план '+(m.pct||0)+'%'])}
 return f}
/* prominent card: Люди (admin) and the Секції tab (admin and section coaches) */
function loadCard(){if(!canSeeLoad())return '';const d=st.sl.data.week;
 if((!d||Date.now()-d.at>300000)&&!st.sl.busy){st.sl.busy=true;slLoad('week').then(()=>{st.sl.busy=false;render()}).catch(e=>{st.sl.busy=false;console.warn(e)})}
 const secs=d?d.sections||[]:[];const over=secs.reduce((a,s)=>a+(+s.over||0),0),under=secs.reduce((a,s)=>a+(+s.under||0),0);
 const tss=secs.reduce((a,s)=>a+(+s.tss||0),0),min=secs.reduce((a,s)=>a+(+s.minutes||0),0);
 const sub=d?`${secs.length===1?esc(secs[0].name)+' · ':''}цей тиждень: ${slFmtH(min)} · TSS ${fmtNum(tss)}`:'Години, TSS і виконання плану по секціях';
 return `<button class="slcard" onclick="openSheet('secLoad')"><span class="ico a">${ic('chart',22)}</span><span class="grow" style="min-width:0;text-align:left"><span class="t16 w7" style="display:block">Навантаження секцій</span><span class="t12 sec ell" style="display:block">${sub}</span>
  ${d&&(over||under)?`<span class="row" style="gap:6px;margin-top:6px;flex-wrap:wrap">${over?tag('🔴 '+over+' перевантаж.','bad'):''}${under?tag('🟡 '+under+' пропуски','warn'):''}</span>`:d?`<span class="row" style="margin-top:6px">${tag('усі в нормі','ok')}</span>`:''}</span><span class="chev">${ic('chev',20)}</span></button>`}
function slPer(v){st.sl.per=v;renderSheet()}
function slToggle(id){st.sl.open[id]=!st.sl.open[id];renderSheet()}
async function slRefresh(btn){await busy(btn,async()=>{await slLoad(st.sl.per,true);if(st.sl.per!=='week')delete st.sl.data.week;renderSheet();render()})}
function slAthRow(sec,m,today){const f=slFlags(m,today);const p=m.pct;
 return `<button class="li slath ${m.over?'slov':m.under?'slun':''}" onclick="openSheet('secAth',{sec:'${sec}',id:'${m.id}'})"><span class="sd ${m.over?'bad':m.under?'warn':'ok'}"></span>
  <div class="grow" style="min-width:0"><div class="row" style="gap:6px;flex-wrap:wrap"><span class="t14 w6 ell">${esc(cleanName(m.name))}</span>${m.paused?'<span class="rb pz">пауза</span>':''}</div>
  <div class="t12 sec">${slFmtH(m.minutes)} · TSS ${fmtNum(m.tss)} · план ${m.planned?m.done+'/'+m.planned+' <b class="'+slPctCls(p)+'">'+p+'%</b>':'—'}</div>
  <div class="t12 ter">TSB <b class="${+m.tsb<=SL_TSB?'c-bad':+m.tsb<=-10?'c-warn':+m.tsb>=12?'c-ok':''}">${slSigned(m.tsb)}</b> · ATL ${Math.round(m.atl)} · CTL ${Math.round(m.ctl)} · ${slAgo(m.last_day,today)}${m.full===false?' · лише '+esc((secInfo(sec)||{}).name||'')+'':''}</div>
  ${f.length?`<div class="row" style="gap:6px;margin-top:6px;flex-wrap:wrap">${f.map(x=>tag(x[1],x[0])).join('')}</div>`:''}</div></button>`}
function slSecCard(s,today){const open=!!st.sl.open[s.id];const p=slPct(s.done,s.planned);
 return `<div class="slsec" style="--sc:${s.color}"><button class="slhead" onclick="slToggle('${s.id}')" aria-expanded="${open}"><span class="secico">${ic(s.icon,20)}</span><span class="grow" style="min-width:0;text-align:left"><span class="t16 w7" style="display:block">${esc(s.name)}</span><span class="t12 sec" style="display:block">${s.athletes} спортсм.${s.over?' · <b class="c-bad">'+s.over+' перевантаж.</b>':''}${s.under?' · <b class="c-warn">'+s.under+' пропуски</b>':''}</span></span><span class="chev" style="transform:rotate(${open?90:0}deg)">${ic('chev',20)}</span></button>
  <div class="grid4"><div class="tile"><div class="v">${slFmtH(s.minutes).replace(' год','')}</div><div class="l">годин</div></div><div class="tile"><div class="v">${fmtNum(s.tss)}</div><div class="l">TSS</div></div><div class="tile"><div class="v ${slPctCls(p)}">${p==null?'—':p+'%'}</div><div class="l">план${s.planned?' '+s.done+'/'+s.planned:''}</div></div><div class="tile"><div class="v">${s.athletes}</div><div class="l">спортсм.</div></div></div>
  ${open?(s.members.length?`<div class="list">${s.members.map(m=>slAthRow(s.id,m,today)).join('')}</div>`:emptyBox('У секції ще немає спортсменів')):''}</div>`}
SHEETS.secLoad=()=>{const S=st.sl,d=S.data[S.per];
 if(!d){slLoad(S.per).then(()=>renderSheet()).catch(e=>{fail(e,'Не вдалося завантажити навантаження');closeSheet()})}
 const range=d?fmtDate(parseIso(d.from))+' – '+fmtDate(parseIso(d.to)):'';
 let b=`<div class="stack">${seg(SL_PER,S.per,'slPer')}`;
 if(!d)return {title:'Навантаження секцій',full:true,body:b+`<div class="empty"><span class="spin"></span></div></div>`};
 const secs=d.sections||[];
 b+=`<div class="t12 ter">${range}${d.admin?' · усі секції':' · ваші секції'} · натисніть на секцію, щоб побачити спортсменів</div>`;
 b+=secs.length?secs.map(s=>slSecCard(s,d.today)).join(''):emptyBox('Немає секцій','Адміністратор ще не призначив вас тренером секції');
 b+=`<div class="note">${ic('info',20)}<span><b class="c-bad">Перевантаження</b>: форма TSB нижче ${SL_TSB} або TSS за 7 днів більше ніж у ${String(SL_JUMP).replace('.',',')} раза від середнього тижня за попередні 4. <b class="c-warn">Недовантаження / пропуски</b>: виконано менше ${SL_PLAN}% плану (від 2 запланованих днів) або ${SL_IDLE}+ днів без тренувань. План — дні з планом і рядки дошки секції до сьогодні. TSB/ATL — на сьогодні. Дублікати рахуються один раз.${d.admin?'':' Інші види спорту спортсмена видно, лише якщо він увімкнув повний доступ для вас.'}</span></div>`;
 return {title:'Навантаження секцій',full:true,headR:`<button class="ib" onclick="slRefresh(this)" aria-label="Оновити">${ic('refresh',20)}</button>`,body:b+'</div>'}};
