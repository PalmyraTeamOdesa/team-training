/* ===================== v19: yearly cycling distance («🚴 2026: 3 482 км»), editable via a manual offset ===================== */
const BY={};const _byQ={};
function byKm(v){v=Math.round(+v||0);return fmtNum(v)+' км'}
async function byLoad(uid,force){uid=uid||st.me.id;const c=BY[uid];if(_byQ[uid]||(!force&&c&&Date.now()-c.at<20000))return;_byQ[uid]=1;
 try{const r=await sb.rpc('bike_year',{p_user:uid});BY[uid]={d:r.error?null:r.data,at:Date.now()}}catch(e){BY[uid]={d:null,at:Date.now()}}finally{_byQ[uid]=0;render();if(sheetStack.length)renderSheet()}}
function byInvalidate(uid){uid=uid||(st.me&&st.me.id);if(BY[uid])BY[uid].at=0;Object.values(FPROF||{}).forEach(P=>{if(P&&P.head)P.head._byStale=1})}
/* compact line; edit pencil when allowed */
function byLine(uid,o){o=o||{};uid=uid||st.me.id;const c=BY[uid];if(!c||Date.now()-c.at>20000)setTimeout(()=>byLoad(uid),0);const d=c&&c.d;
 if(!d||d.hidden)return '';
 return `<div class="byline ${o.card?'card':''}"><span class="byv">🚴 ${d.year}: <b class="num">${byKm(d.km)}</b></span>${d.manual?`<span class="t11 ter">змінено вручну</span>`:''}${d.can_edit&&o.edit!==false?`<button class="ib" onclick="event.stopPropagation();openSheet('byedit','${uid}')" aria-label="Змінити річний пробіг">${ic('edit',18)}</button>`:''}</div>`}
SHEETS.byedit=uid=>{const d=BY[uid]&&BY[uid].d;if(!d)return {title:'Пробіг за рік',body:''};const self=uid===st.me.id;
 const body=`<div class="stack"><div class="t14 sec">${self?'Вкажіть':'Вкажіть для '+esc(shortName(uid))} загальний пробіг на велосипеді за ${d.year} рік. Нові заїзди й далі додаватимуться до цієї цифри.</div>
  <div class="af"><label for="by-in">Пробіг за ${d.year}</label><div class="nf-box"><input class="nf-inp" id="by-in" inputmode="decimal" autocomplete="off" value="${esc(String(Math.round(+d.km||0)))}"><span class="nf-u">км</span></div></div>
  <div class="t12 ter">Автоматично з тренувань: ${byKm(d.auto_km)} (усі вело-тренування, включно зі станком; дублікати не рахуються).${d.manual?' Зараз цифру змінено вручну'+(d.offset_km?' ('+(d.offset_km>0?'+':'−')+byKm(Math.abs(d.offset_km))+')':'')+'.':''}</div>
  ${d.manual?`<button class="btn s" onclick="bySave(this,'${uid}',true)">${ic('refresh',18)} Скинути до авто</button>`:''}</div>`;
 return {title:'Пробіг за рік',body,foot:`<button class="btn p" style="flex:1" onclick="bySave(this,'${uid}',false)">Зберегти</button>`}};
async function bySave(btn,uid,reset){let v=null;if(!reset){v=nfParse(($('#by-in')||{}).value);if(!isFinite(v)||v<0){toast('Введіть число кілометрів, наприклад 3482','alert');return}if(v>200000){toast('Завелика цифра для одного року','alert');return}}
 await busy(btn,async()=>{const d=D(await sb.rpc('set_bike_year',{p_user:uid,p_total:v}));BY[uid]={d,at:Date.now()};if(FPROF[uid]&&FPROF[uid].head)FPROF[uid].head.bike_year=d;closeSheet();render();toast(reset?'Повернено автоматичний підрахунок':'Пробіг за рік оновлено')})}
/* Прогрес: line under the weekly card */
{const pv=progView;progView=function(){const h=pv.apply(this,arguments);const line=byLine(st.me.id,{card:true});if(!line)return h;const i=h.indexOf('<div class="card s12">');return i>0?h.slice(0,i)+line+h.slice(i):h}}
/* feed profile: line under the 30-day tiles */
{const fp=SHEETS.fprof;SHEETS.fprof=uid=>{const r=fp(uid);const P=FPROF[uid];const H=P&&P.head;let d=H&&H.bike_year;if(H&&BY[uid]&&BY[uid].d&&BY[uid].at>=(P._hAt||0))d=BY[uid].d;
 if(H&&H._byStale){H._byStale=0;setTimeout(()=>byLoad(uid,true),0)}
 if(d&&!d.hidden){BY[uid]=BY[uid]&&BY[uid].d?BY[uid]:{d,at:Date.now()};const line=`<div class="byline card"><span class="byv">🚴 ${d.year}: <b class="num">${byKm(d.km)}</b></span>${d.manual?`<span class="t11 ter">змінено вручну</span>`:''}${d.can_edit?`<button class="ib" onclick="openSheet('byedit','${uid}')" aria-label="Змінити річний пробіг">${ic('edit',18)}</button>`:''}</div>`;
  let k=r.body.indexOf('margin-top:-8px">за ');if(k>=0){const j=r.body.indexOf('</div>',k)+6;r.body=r.body.slice(0,j)+line+r.body.slice(j)}else{k=r.body.indexOf('<div class="fpstats">');if(k>=0){const e=r.body.indexOf('</div></div></div>',k);if(e>0){const j=e+18;r.body=r.body.slice(0,j)+line+r.body.slice(j)}}}}
 return r}}
/* coach athlete card */
{const sa=SHEETS.athlete;SHEETS.athlete=id=>{const r=sa(id);const a=(st.athletes||[]).find(x=>x.id===id);if(!a||a.status!=='active')return r;const line=byLine(id);if(!line)return r;
 const k=r.body.indexOf('<div class="seg">');if(k>0)r.body=r.body.slice(0,k)+line+r.body.slice(k);return r}}
/* new / edited / deleted bike rides refresh the number */
{const s0=typeof actSave==='function'?actSave:null;if(s0)actSave=async function(A){const r=await s0.apply(this,arguments);if(r)byInvalidate();return r}}
{const s1=saveLog;saveLog=async function(){const r=await s1.apply(this,arguments);byInvalidate();return r}}
{const s2=deleteLog;deleteLog=async function(){const r=await s2.apply(this,arguments);byInvalidate();return r}}
