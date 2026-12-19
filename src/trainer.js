/* ===================== TRITON: BLE TRAINER / POWER / HR + LIVE WORKOUT PLAYER ===================== */
(function(root){
'use strict';

/* ---------- ICONS (register into TRITON's global I map when running in browser) ---------- */
if(typeof I!=='undefined'){
 Object.assign(I,{
  play:'<polygon points="6 4 20 12 6 20 6 4" fill="currentColor" stroke="none"/>',
  pause:'<rect x="6" y="4" width="4" height="16" rx="1" fill="currentColor" stroke="none"/><rect x="14" y="4" width="4" height="16" rx="1" fill="currentColor" stroke="none"/>',
  skip:'<polygon points="5 4 15 12 5 20 5 4" fill="currentColor" stroke="none"/><line x1="19" y1="5" x2="19" y2="19" stroke-width="2.4"/>',
  bt:'<path d="m6.5 6.5 11 11L12 23V1l5.5 5.5-11 11"/>',
  vol:'<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/>',
  mute:'<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/>',
  bolt:'<polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>'
 });
}

/* ---------- 1. PURE BLE GATT PARSERS & ENCODERS ---------- */
const BLE_UUID={
 FTMS_SVC:0x1826,
 FTMS_INDOOR_BIKE:0x2AD2,
 FTMS_CONTROL:0x2AD9,
 CPS_SVC:0x1818,
 CPS_MEAS:0x2A63,
 HRS_SVC:0x180D,
 HRS_MEAS:0x2A37,
 BAT_SVC:0x180F,
 BAT_LVL:0x2A19
};

function toDataView(v){
 if(v instanceof DataView)return v;
 if(ArrayBuffer.isView(v))return new DataView(v.buffer,v.byteOffset,v.byteLength);
 if(v instanceof ArrayBuffer)return new DataView(v);
 return new DataView(new Uint8Array(v).buffer);
}

/**
 * FTMS Indoor Bike Data (0x2AD2) parser per Bluetooth GATT FTMS 1.0 spec.
 * Bit 0 (More Data) is inverted: 0 => Instantaneous Speed IS present.
 */
function parseFtmsIndoorBikeData(raw){
 const dv=toDataView(raw);
 const out={power:null,cadence:null,speed:null,hr:null};
 if(dv.byteLength<2)return out;
 const flags=dv.getUint16(0,true);
 let off=2;
 if((flags&0x0001)===0){
  if(off+2<=dv.byteLength)out.speed=+(dv.getUint16(off,true)*0.01).toFixed(2);
  off+=2;
 }
 if(flags&0x0002)off+=2;
 if(flags&0x0004){
  if(off+2<=dv.byteLength)out.cadence=Math.round(dv.getUint16(off,true)*0.5);
  off+=2;
 }
 if(flags&0x0008)off+=2;
 if(flags&0x0010)off+=3;
 if(flags&0x0020)off+=2;
 if(flags&0x0040){
  if(off+2<=dv.byteLength)out.power=Math.max(0,dv.getInt16(off,true));
  off+=2;
 }
 if(flags&0x0080)off+=2;
 if(flags&0x0100)off+=5;
 if(flags&0x0200){
  if(off+1<=dv.byteLength){
   const h=dv.getUint8(off);
   if(h>0)out.hr=h;
  }
  off+=1;
 }
 return out;
}

/**
 * FTMS Fitness Machine Control Point (0x2AD9) packet encoders.
 */
function encodeFtmsRequestControl(){return new Uint8Array([0x00])}
function encodeFtmsStart(){return new Uint8Array([0x07])}
function encodeFtmsPause(){return new Uint8Array([0x08,0x02])}
function encodeFtmsStop(){return new Uint8Array([0x08,0x01])}
function encodeFtmsSetTargetPower(watts){
 const w=Math.max(0,Math.min(2000,Math.round(Number(watts)||0)));
 const buf=new ArrayBuffer(3);
 const dv=new DataView(buf);
 dv.setUint8(0,0x05);
 dv.setInt16(1,w,true);
 return new Uint8Array(buf);
}

/**
 * Cycling Power Service Measurement (0x2A63) parser per Bluetooth GATT CPS 1.1 spec.
 * Extracts instantaneous power (watts) and cadence from Crank Revolution Data (bit 5) when present.
 */
function parseCyclingPower(raw,prevCrank){
 const dv=toDataView(raw);
 const out={power:null,cadence:null,crankRevs:null,crankTime:null};
 if(dv.byteLength<4)return out;
 const flags=dv.getUint16(0,true);
 out.power=Math.max(0,dv.getInt16(2,true));
 let off=4;
 if(flags&0x0001)off+=1;
 if(flags&0x0004)off+=2;
 if(flags&0x0010)off+=6;
 if((flags&0x0020)&&off+4<=dv.byteLength){
  const revs=dv.getUint16(off,true);
  const time=dv.getUint16(off+2,true);
  out.crankRevs=revs;
  out.crankTime=time;
  if(prevCrank&&prevCrank.crankRevs!=null&&prevCrank.crankTime!=null){
   const dRevs=(revs-prevCrank.crankRevs+65536)&0xFFFF;
   const dTime=(time-prevCrank.crankTime+65536)&0xFFFF;
   if(dRevs>0&&dTime>0){
    const rpm=Math.round((dRevs/(dTime/1024))*60);
    if(rpm>=0&&rpm<=220)out.cadence=rpm;
   }else if(dRevs===0&&dTime===0){
    out.cadence=0;
   }
  }
 }
 return out;
}

/**
 * Heart Rate Service Measurement (0x2A37) parser per Bluetooth GATT HRS 1.0 spec.
 * Bit 0 == 0 => uint8 HR at byte 1; Bit 0 == 1 => uint16 LE HR at bytes 1..2.
 */
function parseHeartRate(raw){
 const dv=toDataView(raw);
 const out={hr:null};
 if(dv.byteLength<2)return out;
 const flags=dv.getUint8(0);
 if(flags&0x01){
  if(dv.byteLength>=3)out.hr=dv.getUint16(1,true);
 }else{
  out.hr=dv.getUint8(1);
 }
 if(out.hr!=null&&(out.hr<25||out.hr>250))out.hr=null;
 return out;
}

/* ---------- 2. WORKOUT TIMELINE & COMPLETION % SCORING ENGINE ---------- */
const TR_ZONES=[
 {id:1,name:'Відновлення',short:'Z1',max:0.56,col:'#3B4A7A'},
 {id:2,name:'Витривалість',short:'Z2',max:0.76,col:'#4E66C9'},
 {id:3,name:'Темп',short:'Z3',max:0.90,col:'#7C95FF'},
 {id:4,name:'Поріг',short:'Z4',max:1.05,col:'#9C8CF5'},
 {id:5,name:'VO2max',short:'Z5',max:1.20,col:'#B99BF7'},
 {id:6,name:'Анаеробна',short:'Z6',max:99,col:'#D9C6FF'}
];

function trZoneOf(p){
 for(let i=0;i<TR_ZONES.length;i++)if(p<TR_ZONES[i].max)return TR_ZONES[i];
 return TR_ZONES[TR_ZONES.length-1];
}

function expandWorkoutBlocks(w){
 const blocks=[];
 let cursor=0;
 const push=(dur,p0,p1,label)=>{
  const d=Math.max(1,Math.round(dur));
  const avg=(p0+p1)/2;
  const z=trZoneOf(avg);
  blocks.push({idx:blocks.length,startSec:cursor,endSec:cursor+d,durSec:d,p0,p1,zone:z,label:label||z.name});
  cursor+=d;
 };
 (w&&w.segs||[]).forEach(s=>{
  if(s.t==='i'){
   for(let n=0;n<s.n;n++){
    push(s.on,s.onP,s.onP,'Інтервал '+(n+1)+'/'+s.n);
    push(s.off,s.offP,s.offP,'Відновлення');
   }
  }else if(s.t==='s'){
   push(s.d,s.p,s.p,trZoneOf(s.p).name);
  }else if(s.t==='w'){
   push(s.d,s.lo,s.hi,'Розминка');
  }else if(s.t==='c'){
   push(s.d,s.lo,s.hi,'Заминка');
  }else{
   push(s.d||60,s.lo||0.6,s.hi||0.6,'Блок');
  }
 });
 return {blocks,totalSec:cursor};
}

function blockAtTime(blocks,t){
 if(!blocks.length)return null;
 for(let i=0;i<blocks.length;i++){
  if(t<blocks[i].endSec)return blocks[i];
 }
 return blocks[blocks.length-1];
}

function targetWattsAt(blocks,t,ftp,biasPct){
 const b=blockAtTime(blocks,t);
 if(!b)return 0;
 const frac=Math.max(0,Math.min(1,(t-b.startSec)/Math.max(1,b.durSec)));
 const p=b.p0+(b.p1-b.p0)*frac;
 const scale=1+((biasPct||0)/100);
 return Math.max(20,Math.round(p*(ftp||200)*scale));
}

function scoreSecond(actualW,targetW){
 const act=Math.max(0,Number(actualW)||0);
 const tgt=Math.max(20,Number(targetW)||0);
 const err=Math.abs(act-tgt);
 const tol=Math.max(12,tgt*0.10);
 if(err<=tol)return 1.0;
 if(err<=tol*3){
  const ratio=(err-tol)/(tol*2);
  return 1.0-ratio*0.75;
 }
 return act>=20?0.15:0.0;
}

function computeWorkoutSummary(samples,totalWorkoutSec,ftp,totalBlocks){
 const n=samples.length;
 const totSec=Math.max(1,Number(totalWorkoutSec)||1);
 const f=Math.max(50,Number(ftp)||200);
 if(!n){
  return {
   activeSec:0,totalWorkoutSec:totSec,completionPct:0,accuracyPct:0,timePct:0,
   blocksCompleted:0,totalBlocks:totalBlocks||0,
   avgPower:0,maxPower:0,np:0,avgHr:0,maxHr:0,avgCadence:0,maxCadence:0,
   kj:0,kcal:0,tss:0,estDistKm:0
  };
 }
 let sumScore=0,sumPow=0,maxPow=0;
 let sumHr=0,cntHr=0,maxHr=0;
 let sumCad=0,cntCad=0,maxCad=0;
 let sumSpd=0,cntSpd=0;
 const blockHits={};
 for(let i=0;i<n;i++){
  const s=samples[i];
  const pw=Math.max(0,Number(s.actualW)||0);
  sumScore+=scoreSecond(pw,s.targetW);
  sumPow+=pw;
  if(pw>maxPow)maxPow=pw;
  if(s.hr&&s.hr>0){sumHr+=s.hr;cntHr++;if(s.hr>maxHr)maxHr=s.hr}
  if(s.cadence&&s.cadence>0){sumCad+=s.cadence;cntCad++;if(s.cadence>maxCad)maxCad=s.cadence}
  if(s.speed&&s.speed>0){sumSpd+=s.speed;cntSpd++}
  if(s.blockIdx!=null)blockHits[s.blockIdx]=(blockHits[s.blockIdx]||0)+1;
 }
 const avgPower=Math.round(sumPow/n);
 let np=avgPower;
 if(n>=30){
  let win=0,sum4=0,cnt4=0;
  for(let i=0;i<n;i++){
   win+=Math.max(0,Number(samples[i].actualW)||0);
   if(i>=30)win-=Math.max(0,Number(samples[i-30].actualW)||0);
   if(i>=29){
    const avg30=win/30;
    sum4+=avg30*avg30*avg30*avg30;
    cnt4++;
   }
  }
  if(cnt4>0)np=Math.round(Math.pow(sum4/cnt4,0.25));
 }
 const accuracyPct=Math.round((sumScore/n)*100);
 const timePct=Math.min(100,Math.round((n/totSec)*100));
 const completionPct=Math.min(100,Math.max(0,Math.round(timePct*(0.35+0.65*(accuracyPct/100)))));
 const kj=Math.round(sumPow/1000);
 const kcal=Math.round(kj*1.05);
 const IF=(np||avgPower)/f;
 const tss=Math.round((n/3600)*IF*IF*100);
 const avgKmh=cntSpd>0?(sumSpd/cntSpd):(avgPower>0?Math.min(48,Math.max(12,14+Math.pow(avgPower,0.48)*1.35)):0);
 const estDistKm=+((avgKmh*(n/3600)).toFixed(1));
 const blocksCompleted=Object.keys(blockHits).length;
 return {
  activeSec:n,totalWorkoutSec:totSec,completionPct,accuracyPct,timePct,
  blocksCompleted,totalBlocks:totalBlocks||blocksCompleted,
  avgPower,maxPower:Math.round(maxPow),np,
  avgHr:cntHr?Math.round(sumHr/cntHr):0,maxHr:Math.round(maxHr),
  avgCadence:cntCad?Math.round(sumCad/cntCad):0,maxCadence:Math.round(maxCad),
  kj,kcal,tss,estDistKm
 };
}

/* Export pure API for Node unit tests when running outside browser */
const TR_CORE={
 BLE_UUID,parseFtmsIndoorBikeData,encodeFtmsRequestControl,encodeFtmsStart,
 encodeFtmsPause,encodeFtmsStop,encodeFtmsSetTargetPower,
 parseCyclingPower,parseHeartRate,
 TR_ZONES,trZoneOf,expandWorkoutBlocks,blockAtTime,targetWattsAt,
 scoreSecond,computeWorkoutSummary
};
if(typeof module!=='undefined'&&module.exports){
 module.exports=TR_CORE;
 return;
}
root.TR_CORE=TR_CORE;

/* ---------- 3. BROWSER RUNTIME: BLE DEVICE MANAGER, AUDIO, WAKE LOCK, DEMO SIM ---------- */
const TR={
 open:false,
 workout:null,
 planCtx:null,
 blocks:[],
 totalSec:0,
 ftp:200,
 ftpManual:false,
 biasPct:0,
 ergOn:true,
 phase:'ready',
 elapsedSec:0,
 startedAt:null,
 samples:[],
 tracePts:[],
 live:{power:0,cadence:0,hr:0,speed:0,powerAt:0,hrAt:0},
 demo:false,
 demoSpeed:1,
 sim:{power:0,hr:92,cadence:85},
 muted:false,
 lastBeepSec:-1,
 lastErgW:null,
 lastErgAt:0,
 tickTimer:null,
 wakeLock:null,
 audioCtx:null,
 summary:null,
 saveRpe:6,
 saveShare:true,
 confirmStop:false,
 editFtp:false,
 powerDev:{device:null,server:null,type:null,name:'',battery:null,ftmsCtrl:null,connected:false,prevCrank:null,writeQ:Promise.resolve()},
 hrDev:{device:null,server:null,name:'',battery:null,connected:false}
};
root.TR=TR;

function trHasBle(){
 return !!(typeof navigator!=='undefined'&&navigator.bluetooth&&typeof navigator.bluetooth.requestDevice==='function');
}
function trIsIos(){
 return typeof navigator!=='undefined'&&/iPhone|iPad|iPod/i.test(navigator.userAgent||'');
}
function trFmtClock(sec){
 sec=Math.max(0,Math.floor(sec||0));
 const h=Math.floor(sec/3600),m=Math.floor((sec%3600)/60),s=sec%60;
 if(h>0)return h+':'+String(m).padStart(2,'0')+':'+String(s).padStart(2,'0');
 return String(m).padStart(2,'0')+':'+String(s).padStart(2,'0');
}

function trBeep(freq,durMs){
 if(TR.muted)return;
 try{
  const AC=window.AudioContext||window.webkitAudioContext;
  if(!AC)return;
  if(!TR.audioCtx)TR.audioCtx=new AC();
  if(TR.audioCtx.state==='suspended')TR.audioCtx.resume().catch(function(){});
  const osc=TR.audioCtx.createOscillator();
  const gain=TR.audioCtx.createGain();
  osc.type='sine';
  osc.frequency.value=freq||660;
  gain.gain.setValueAtTime(0.001,TR.audioCtx.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.14,TR.audioCtx.currentTime+0.015);
  gain.gain.exponentialRampToValueAtTime(0.001,TR.audioCtx.currentTime+(durMs||120)/1000);
  osc.connect(gain);gain.connect(TR.audioCtx.destination);
  osc.start();osc.stop(TR.audioCtx.currentTime+(durMs||120)/1000+0.02);
 }catch(e){}
}

async function trAcquireWakeLock(){
 try{
  if(navigator.wakeLock&&navigator.wakeLock.request&&!TR.wakeLock){
   TR.wakeLock=await navigator.wakeLock.request('screen');
   TR.wakeLock.addEventListener('release',function(){TR.wakeLock=null;trPatchUi()});
  }
 }catch(e){}
}
async function trReleaseWakeLock(){
 try{if(TR.wakeLock){await TR.wakeLock.release();TR.wakeLock=null}}catch(e){}
}
document.addEventListener('visibilitychange',function(){
 if(document.visibilityState==='visible'&&TR.open&&TR.phase==='running')trAcquireWakeLock();
});

function trFtmsWrite(bytes){
 const pd=TR.powerDev;
 if(!pd.connected||!pd.ftmsCtrl)return Promise.resolve();
 pd.writeQ=pd.writeQ.then(async function(){
  try{
   if(typeof pd.ftmsCtrl.writeValueWithResponse==='function')await pd.ftmsCtrl.writeValueWithResponse(bytes);
   else await pd.ftmsCtrl.writeValue(bytes);
  }catch(e){console.warn('FTMS write failed',e)}
 });
 return pd.writeQ;
}

function trSendErgTarget(force){
 if(!TR.ergOn||!TR.powerDev.connected||!TR.powerDev.ftmsCtrl)return;
 const w=targetWattsAt(TR.blocks,TR.elapsedSec,TR.ftp,TR.biasPct);
 const now=Date.now();
 if(!force&&TR.lastErgW===w&&now-TR.lastErgAt<4000)return;
 TR.lastErgW=w;
 TR.lastErgAt=now;
 trFtmsWrite(encodeFtmsSetTargetPower(w));
}

async function trReadBattery(server){
 try{
  const svc=await server.getPrimaryService(BLE_UUID.BAT_SVC);
  const ch=await svc.getCharacteristic(BLE_UUID.BAT_LVL);
  const val=await ch.readValue();
  return val.getUint8(0);
 }catch(e){return null}
}

async function trConnectPower(){
 if(!trHasBle()){
  toast(trIsIos()?'На iPhone відкрийте TRITON у браузері Bluefy для Bluetooth':'Web Bluetooth недоступний у цьому браузері','info');
  return;
 }
 try{
  const dev=await navigator.bluetooth.requestDevice({
   filters:[{services:[BLE_UUID.FTMS_SVC]},{services:[BLE_UUID.CPS_SVC]}],
   optionalServices:[BLE_UUID.FTMS_SVC,BLE_UUID.CPS_SVC,BLE_UUID.HRS_SVC,BLE_UUID.BAT_SVC]
  });
  await trAttachPowerDevice(dev);
 }catch(e){
  if(e&&e.name==='NotFoundError')return;
  fail(e,'Не вдалося підключити станок / ватметр');
 }
}

async function trAttachPowerDevice(dev){
 const pd=TR.powerDev;
 if(pd.device&&pd.device.gatt&&pd.device.gatt.connected&&pd.device!==dev){
  try{pd.device.gatt.disconnect()}catch(e){}
 }
 pd.device=dev;
 pd.name=dev.name||'Велостанок';
 pd.connected=false;
 pd.ftmsCtrl=null;
 pd.type=null;
 pd.prevCrank=null;
 trRender();
 dev.addEventListener('gattserverdisconnected',function(){
  pd.connected=false;
  pd.ftmsCtrl=null;
  toast('Пристрій відключився: '+pd.name,'info');
  trRender();
 });
 const server=await dev.gatt.connect();
 pd.server=server;
 let gotFtms=false;
 try{
  const ftms=await server.getPrimaryService(BLE_UUID.FTMS_SVC);
  const bikeCh=await ftms.getCharacteristic(BLE_UUID.FTMS_INDOOR_BIKE);
  await bikeCh.startNotifications();
  bikeCh.addEventListener('characteristicvaluechanged',function(ev){
   const d=parseFtmsIndoorBikeData(ev.target.value);
   if(d.power!=null){TR.live.power=d.power;TR.live.powerAt=Date.now()}
   if(d.cadence!=null)TR.live.cadence=d.cadence;
   if(d.speed!=null)TR.live.speed=d.speed;
   if(d.hr!=null&&!TR.hrDev.connected){TR.live.hr=d.hr;TR.live.hrAt=Date.now()}
   trPatchUi();
  });
  try{
   const ctrl=await ftms.getCharacteristic(BLE_UUID.FTMS_CONTROL);
   try{await ctrl.startNotifications()}catch(e){}
   pd.ftmsCtrl=ctrl;
   pd.type='ftms';
   await trFtmsWrite(encodeFtmsRequestControl());
   await trFtmsWrite(encodeFtmsStart());
  }catch(e){pd.type='ftms-read'}
  gotFtms=true;
 }catch(e){}

 if(!gotFtms){
  const cps=await server.getPrimaryService(BLE_UUID.CPS_SVC);
  const meas=await cps.getCharacteristic(BLE_UUID.CPS_MEAS);
  await meas.startNotifications();
  meas.addEventListener('characteristicvaluechanged',function(ev){
   const d=parseCyclingPower(ev.target.value,pd.prevCrank);
   if(d.crankRevs!=null)pd.prevCrank={crankRevs:d.crankRevs,crankTime:d.crankTime};
   if(d.power!=null){TR.live.power=d.power;TR.live.powerAt=Date.now()}
   if(d.cadence!=null)TR.live.cadence=d.cadence;
   trPatchUi();
  });
  pd.type='cps';
 }

 pd.battery=await trReadBattery(server);
 pd.connected=true;
 if(TR.demo)TR.demo=false;
 if(pd.ftmsCtrl&&TR.ergOn&&TR.phase==='running')trSendErgTarget(true);
 toast('Підключено: '+pd.name+(pd.ftmsCtrl?' (ERG готовий)':''));
 trRender();
}

function trDisconnectPower(){
 const pd=TR.powerDev;
 if(pd.ftmsCtrl)trFtmsWrite(encodeFtmsStop());
 try{if(pd.device&&pd.device.gatt&&pd.device.gatt.connected)pd.device.gatt.disconnect()}catch(e){}
 pd.connected=false;pd.ftmsCtrl=null;pd.type=null;pd.battery=null;
 trRender();
}

async function trConnectHr(){
 if(!trHasBle()){
  toast(trIsIos()?'На iPhone відкрийте TRITON у браузері Bluefy для Bluetooth':'Web Bluetooth недоступний у цьому браузері','info');
  return;
 }
 try{
  const dev=await navigator.bluetooth.requestDevice({
   filters:[{services:[BLE_UUID.HRS_SVC]}],
   optionalServices:[BLE_UUID.HRS_SVC,BLE_UUID.BAT_SVC]
  });
  await trAttachHrDevice(dev);
 }catch(e){
  if(e&&e.name==='NotFoundError')return;
  fail(e,'Не вдалося підключити пульсометр');
 }
}

async function trAttachHrDevice(dev){
 const hd=TR.hrDev;
 if(hd.device&&hd.device.gatt&&hd.device.gatt.connected&&hd.device!==dev){
  try{hd.device.gatt.disconnect()}catch(e){}
 }
 hd.device=dev;
 hd.name=dev.name||'Пульсометр';
 hd.connected=false;
 trRender();
 dev.addEventListener('gattserverdisconnected',function(){
  hd.connected=false;
  toast('Пульсометр відключився: '+hd.name,'info');
  trRender();
 });
 const server=await dev.gatt.connect();
 hd.server=server;
 const hrs=await server.getPrimaryService(BLE_UUID.HRS_SVC);
 const ch=await hrs.getCharacteristic(BLE_UUID.HRS_MEAS);
 await ch.startNotifications();
 ch.addEventListener('characteristicvaluechanged',function(ev){
  const d=parseHeartRate(ev.target.value);
  if(d.hr!=null){TR.live.hr=d.hr;TR.live.hrAt=Date.now();trPatchUi()}
 });
 hd.battery=await trReadBattery(server);
 hd.connected=true;
 toast('Пульсометр підключено: '+hd.name);
 trRender();
}

function trDisconnectHr(){
 const hd=TR.hrDev;
 try{if(hd.device&&hd.device.gatt&&hd.device.gatt.connected)hd.device.gatt.disconnect()}catch(e){}
 hd.connected=false;hd.battery=null;
 trRender();
}

function trStepSim(targetW){
 const s=TR.sim;
 const alpha=TR.ergOn?0.42:0.25;
 const jitter=(Math.random()-0.5)*(TR.ergOn?8:18);
 s.power=Math.max(40,Math.round(s.power+(targetW-s.power)*alpha+jitter));
 const ratio=s.power/Math.max(100,TR.ftp);
 const p=typeof me==='function'?me():null;
 const hrMax=(p&&p.form&&p.form.hrMax)||188;
 const hrRest=(p&&p.form&&p.form.hrRest)||56;
 const targetHr=Math.min(hrMax-2,Math.max(hrRest+30,Math.round(hrRest+(hrMax-hrRest)*Math.min(0.95,0.34+ratio*0.56))));
 s.hr=s.hr+(targetHr-s.hr)*0.07+(Math.random()-0.5)*0.8;
 const targetCad=ratio<0.65?82:ratio<0.9?88:93;
 s.cadence=Math.round(s.cadence+(targetCad-s.cadence)*0.25+(Math.random()-0.5)*2);
 TR.live.power=s.power;
 TR.live.hr=Math.round(s.hr);
 TR.live.cadence=Math.max(60,Math.min(115,s.cadence));
 TR.live.speed=+(Math.min(48,Math.max(14,15+Math.pow(s.power,0.48)*1.35))).toFixed(1);
 TR.live.powerAt=Date.now();
 TR.live.hrAt=Date.now();
}

/* ---------- 4. WORKOUT SESSION CONTROLLER ---------- */
function trOpen(workoutId,planCtx){
 const w=typeof libById==='function'?libById(workoutId):null;
 if(!w||w.sport!=='bike'){toast('Велотренування не знайдено','alert');return}
 trStopTimer();
 const p=typeof me==='function'?me():null;
 const exp=expandWorkoutBlocks(w);
 TR.open=true;
 TR.workout=w;
 TR.planCtx=planCtx||null;
 TR.blocks=exp.blocks;
 TR.totalSec=exp.totalSec;
 TR.ftp=(p&&p.form&&p.form.ftp)||200;
 TR.ftpManual=!(p&&p.form&&p.form.ftp);
 TR.biasPct=0;
 TR.ergOn=true;
 TR.phase='ready';
 TR.elapsedSec=0;
 TR.startedAt=null;
 TR.samples=[];
 TR.tracePts=[];
 TR.summary=null;
 TR.confirmStop=false;
 TR.editFtp=false;
 TR.lastBeepSec=-1;
 TR.lastErgW=null;
 TR.lastErgAt=0;
 TR.demoSpeed=1;
 TR.saveShare=!!(typeof st!=='undefined'&&st.me&&st.me.status==='active');
 TR.saveRpe=({rec:3,z2:4,cad:4,tempo:6,ss:7,thr:8,vo2:9,ana:9,test:8}[w.cat])||6;
 TR.sim={power:targetWattsAt(exp.blocks,0,TR.ftp,0),hr:96,cadence:86};
 if(!TR.powerDev.connected&&!TR.hrDev.connected){
  TR.live={power:0,cadence:0,hr:0,speed:0,powerAt:0,hrAt:0};
 }
 trRender();
}

function trStopTimer(){
 if(TR.tickTimer){clearInterval(TR.tickTimer);TR.tickTimer=null}
}

function trToggleDemo(){
 TR.demo=!TR.demo;
 if(TR.demo){
  TR.sim.power=targetWattsAt(TR.blocks,TR.elapsedSec,TR.ftp,TR.biasPct);
  TR.live.power=TR.sim.power;
  TR.live.hr=Math.round(TR.sim.hr);
  TR.live.cadence=TR.sim.cadence;
  toast('Демо-режим увімкнено (симуляція станка)','info');
 }else{
  TR.demoSpeed=1;
  if(!TR.powerDev.connected)TR.live.power=0;
  if(!TR.hrDev.connected)TR.live.hr=0;
 }
 trRender();
}

function trSetDemoSpeed(sp){
 TR.demoSpeed=sp;
 trRender();
}

function trToggleMute(){
 TR.muted=!TR.muted;
 trRender();
}

function trToggleErg(){
 TR.ergOn=!TR.ergOn;
 if(TR.ergOn&&TR.phase==='running')trSendErgTarget(true);
 toast(TR.ergOn?'Режим ERG увімкнено':'Режим ERG вимкнено','info');
 trRender();
}

function trAdjustBias(delta){
 TR.biasPct=Math.max(-30,Math.min(30,TR.biasPct+delta));
 if(TR.phase==='running')trSendErgTarget(true);
 trPatchUi();
}

function trToggleFtpEdit(){
 TR.editFtp=!TR.editFtp;
 trRender();
}

async function trApplyFtp(){
 const inp=document.getElementById('tr-ftp-inp');
 const v=Math.round(Number(inp&&inp.value)||0);
 if(v<50||v>600){toast('FTP має бути від 50 до 600 Вт','alert');return}
 TR.ftp=v;
 TR.ftpManual=false;
 TR.editFtp=false;
 if(TR.phase==='running')trSendErgTarget(true);
 try{
  if(typeof st!=='undefined'&&st.me&&typeof saveMe==='function'&&!isCoach()){
   st.me.form=st.me.form||{};
   st.me.form.ftp=v;
   saveMe().catch(function(){});
  }
 }catch(e){}
 toast('FTP оновлено: '+v+' Вт');
 trRender();
}

function trStart(){
 if(TR.phase==='running')return;
 if(!TR.powerDev.connected&&!TR.demo){
  toast('Станок не підключено — увімкніть «Демо без станка» або підключіть Bluetooth','info');
 }
 if(!TR.startedAt)TR.startedAt=new Date().toISOString();
 TR.phase='running';
 TR.confirmStop=false;
 trAcquireWakeLock();
 if(TR.powerDev.ftmsCtrl){
  trFtmsWrite(encodeFtmsStart());
  trSendErgTarget(true);
 }
 trBeep(880,140);
 trStopTimer();
 TR.tickTimer=setInterval(trTick,1000);
 trRender();
}

function trPause(){
 if(TR.phase!=='running')return;
 TR.phase='paused';
 trStopTimer();
 trReleaseWakeLock();
 if(TR.powerDev.ftmsCtrl)trFtmsWrite(encodeFtmsPause());
 trRender();
}

function trSkipBlock(){
 if(TR.phase==='summary')return;
 const cur=blockAtTime(TR.blocks,TR.elapsedSec);
 if(!cur)return;
 const next=TR.blocks[cur.idx+1];
 if(!next){trFinish();return}
 TR.elapsedSec=next.startSec;
 TR.lastBeepSec=-1;
 if(TR.phase==='running')trSendErgTarget(true);
 trBeep(740,100);
 trPatchUi();
}

function trTick(){
 if(TR.phase!=='running')return;
 const steps=TR.demo?TR.demoSpeed:1;
 const prevBlock=blockAtTime(TR.blocks,TR.elapsedSec);
 for(let k=0;k<steps;k++){
  if(TR.elapsedSec>=TR.totalSec)break;
  const blk=blockAtTime(TR.blocks,TR.elapsedSec);
  const tgt=targetWattsAt(TR.blocks,TR.elapsedSec,TR.ftp,TR.biasPct);
  if(TR.demo)trStepSim(tgt);
  else{
   if(TR.live.powerAt&&Date.now()-TR.live.powerAt>4000)TR.live.power=0;
  }
  TR.samples.push({
   targetW:tgt,
   actualW:TR.live.power||0,
   hr:TR.live.hr||0,
   cadence:TR.live.cadence||0,
   speed:TR.live.speed||0,
   blockIdx:blk?blk.idx:0
  });
  if(TR.elapsedSec%3===0||TR.elapsedSec===TR.totalSec-1){
   TR.tracePts.push({t:TR.elapsedSec,w:TR.live.power||0});
  }
  TR.elapsedSec++;
 }
 const curBlock=blockAtTime(TR.blocks,TR.elapsedSec);
 if(curBlock){
  const rem=curBlock.endSec-TR.elapsedSec;
  if(rem<=3&&rem>=1&&TR.lastBeepSec!==TR.elapsedSec){
   TR.lastBeepSec=TR.elapsedSec;
   trBeep(580,90);
  }
  if(prevBlock&&curBlock.idx!==prevBlock.idx){
   trBeep(980,180);
   trSendErgTarget(true);
  }else if(TR.elapsedSec%2===0){
   trSendErgTarget(false);
  }
 }
 if(TR.elapsedSec>=TR.totalSec){
  trFinish();
  return;
 }
 trPatchUi();
}

function trAskFinish(){
 if(TR.phase==='ready'||TR.samples.length<3){
  trClose(true);
  return;
 }
 TR.confirmStop=true;
 trRender();
}

function trCancelFinish(){
 TR.confirmStop=false;
 trRender();
}

function trFinish(){
 trStopTimer();
 trReleaseWakeLock();
 if(TR.powerDev.ftmsCtrl)trFtmsWrite(encodeFtmsStop());
 TR.phase='summary';
 TR.confirmStop=false;
 TR.summary=computeWorkoutSummary(TR.samples,TR.totalSec,TR.ftp,TR.blocks.length);
 trBeep(1046,240);
 trRender();
}

function trClose(force){
 if(!force&&(TR.phase==='running'||TR.phase==='paused')&&TR.samples.length>=3){
  TR.confirmStop=true;
  trRender();
  return;
 }
 trStopTimer();
 trReleaseWakeLock();
 TR.open=false;
 const host=document.getElementById('tr-root');
 if(host)host.remove();
}

function trSetRpe(n){TR.saveRpe=n;trRender()}
function trToggleShare(){TR.saveShare=!TR.saveShare;trRender()}

async function trSaveWorkout(btn){
 const S=TR.summary,w=TR.workout;
 if(!S||!w)return;
 if(typeof sb==='undefined'||typeof st==='undefined'||!st.me){
  toast('Увійдіть у профіль, щоб зберегти тренування','alert');
  return;
 }
 await busy(btn,async function(){
  const planDay=TR.planCtx&&typeof dayIso==='function'?dayIso(TR.planCtx.wk,TR.planCtx.i):null;
  const todayIso=typeof dayIso==='function'?dayIso(0,TODAY):new Date().toISOString().slice(0,10);
  const day=(planDay&&planDay<=todayIso)?planDay:todayIso;
  const durMin=Math.max(1,Math.round(S.activeSec/60));
  const modeLbl=TR.demo?'демо-режим':(TR.powerDev.name||'Bluetooth-станок');
  const note='Виконання: '+S.completionPct+'% (точність '+S.accuracyPct+'% · час '+S.timePct+'%) · TRITON Велостанок ('+modeLbl+')';
  const details={
   bike_type:'trainer',
   weather:['indoor'],
   kj:S.kj||undefined,
   max_cadence:S.maxCadence||undefined,
   trainer_completion:S.completionPct,
   trainer_accuracy:S.accuracyPct,
   trainer_time_pct:S.timePct,
   trainer_mode:TR.demo?'demo':'ble',
   trainer_device:TR.powerDev.name||undefined,
   hr_device:TR.hrDev.name||undefined
  };
  const row={
   athlete_id:st.me.id,
   day,
   sport:'bike',
   workout_id:w.id,
   title:w.name,
   status:'done',
   source:'manual',
   duration_min:durMin,
   moving_sec:S.activeSec,
   distance:S.estDistKm||null,
   avg_power:S.avgPower||null,
   np:S.np||null,
   max_power:S.maxPower||null,
   avg_hr:S.avgHr||null,
   max_hr:S.maxHr||null,
   cadence:S.avgCadence||null,
   kcal:S.kcal||null,
   rpe:TR.saveRpe||6,
   tss:S.tss||null,
   note,
   started_at:TR.startedAt||new Date().toISOString(),
   details
  };
  const saved=D(await sb.from('workout_logs').insert(row).select().single());
  if(!st.logs)st.logs=[];
  st.logs.push(saved);
  if(TR.planCtx){
   st.logs=st.logs.filter(function(l){return !(l.day===day&&l.status==='skipped')});
   await sb.from('workout_logs').delete().eq('athlete_id',st.me.id).eq('day',day).eq('status','skipped');
  }
  if(TR.saveShare&&st.me.status==='active'){
   const stats=st.me.hide?[]:(typeof postStats==='function'?postStats(row):[]);
   stats.unshift([S.completionPct+'%','виконання']);
   try{
    const post=D(await sb.from('posts').insert({kind:'workout',sport:'bike',title:row.title,body:row.note,stats,log_id:saved.id}).select('*, post_likes(user_id), post_comments(id,author_id,body,created_at)').single());
    if(st.posts)st.posts.unshift(post);
   }catch(e){console.warn('post insert skipped',e)}
  }
  trClose(true);
  if(typeof closeAll==='function')closeAll();
  if(typeof render==='function')render();
  toast('Тренування збережено! Виконання: '+S.completionPct+'%');
  if(typeof checkNewAch==='function')checkNewAch();
 });
}

/* ---------- 5. LIVE SVG CHART & UI RENDERING ---------- */
function trChartSvg(){
 const W=360,H=136,padT=10,padB=6;
 const tot=Math.max(1,TR.totalSec);
 const scale=1+TR.biasPct/100;
 const maxP=Math.max(1.35,...TR.blocks.map(function(b){return Math.max(b.p0,b.p1)*scale}));
 const curBlk=blockAtTime(TR.blocks,TR.elapsedSec);
 const X=function(sec){return (sec/tot)*W};
 const Y=function(p){return H-padB-(p/maxP)*(H-padT-padB)};
 let bars='';
 for(let i=0;i<TR.blocks.length;i++){
  const b=TR.blocks[i];
  const x0=X(b.startSec),x1=X(b.endSec);
  const y0=Y(b.p0*scale),y1=Y(b.p1*scale);
  const active=curBlk&&curBlk.idx===b.idx;
  const done=TR.elapsedSec>=b.endSec;
  const op=active?1:(done?0.42:0.78);
  bars+='<path d="M'+x0.toFixed(1)+' '+(H-padB)+' L'+x0.toFixed(1)+' '+y0.toFixed(1)+' L'+x1.toFixed(1)+' '+y1.toFixed(1)+' L'+x1.toFixed(1)+' '+(H-padB)+'Z" fill="'+b.zone.col+'" opacity="'+op+'"'+(active?' stroke="#FFFFFF" stroke-width="1.4"':'')+'/>';
 }
 const ftpY=Y(1.0);
 let trace='';
 if(TR.tracePts.length>1){
  const pts=TR.tracePts.map(function(pt){return X(pt.t).toFixed(1)+','+Y(Math.min(maxP,pt.w/Math.max(50,TR.ftp))).toFixed(1)}).join(' ');
  trace='<polyline points="'+pts+'" fill="none" stroke="#FFFFFF" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" opacity="0.9"/>';
 }
 const px=Math.min(W,Math.max(0,X(TR.elapsedSec)));
 return '<svg class="tr-svg" viewBox="0 0 '+W+' '+H+'" preserveAspectRatio="none" width="100%" height="'+H+'">'+
  bars+
  '<line x1="0" x2="'+W+'" y1="'+ftpY.toFixed(1)+'" y2="'+ftpY.toFixed(1)+'" stroke="rgba(255,255,255,.35)" stroke-dasharray="4 3" stroke-width="1"/>'+
  trace+
  '<line x1="'+px.toFixed(1)+'" x2="'+px.toFixed(1)+'" y1="2" y2="'+(H-padB)+'" stroke="#3DD68C" stroke-width="2.2"/>'+
  '<circle cx="'+px.toFixed(1)+'" cy="5" r="3.5" fill="#3DD68C"/></svg>';
}

function trLiveAccuracy(){
 if(!TR.samples.length)return null;
 let s=0;
 for(let i=0;i<TR.samples.length;i++)s+=scoreSecond(TR.samples[i].actualW,TR.samples[i].targetW);
 return Math.round((s/TR.samples.length)*100);
}

function trPowerCue(actualW,targetW){
 if(TR.phase==='ready')return {cls:'idle',txt:'Готово до старту'};
 const tol=Math.max(12,targetW*0.10);
 const diff=actualW-targetW;
 if(Math.abs(diff)<=tol)return {cls:'ok',txt:'В зоні ✓'};
 if(diff<0)return {cls:'low',txt:'Додайте +'+Math.round(-diff)+' Вт ↑'};
 return {cls:'high',txt:'Зменште −'+Math.round(diff)+' Вт ↓'};
}

function trEnsureHost(){
 let host=document.getElementById('tr-root');
 if(!host){
  const phone=document.querySelector('.phone')||document.body;
  host=document.createElement('div');
  host.id='tr-root';
  host.className='tr-overlay';
  phone.appendChild(host);
 }
 return host;
}

function trPatchUi(){
 if(!TR.open||TR.phase==='summary')return;
 const host=document.getElementById('tr-root');
 if(!host){trRender();return}
 const curBlk=blockAtTime(TR.blocks,TR.elapsedSec);
 const nextBlk=curBlk?TR.blocks[curBlk.idx+1]:null;
 const tgtW=targetWattsAt(TR.blocks,TR.elapsedSec,TR.ftp,TR.biasPct);
 const actW=TR.live.power||0;
 const cue=trPowerCue(actW,tgtW);
 const acc=trLiveAccuracy();
 const set=function(id,val){const el=document.getElementById(id);if(el)el.textContent=val};
 set('tr-cur-w',String(actW));
 set('tr-tgt-w',tgtW+' Вт');
 set('tr-hr',TR.live.hr?String(TR.live.hr):'—');
 set('tr-cad',TR.live.cadence?String(TR.live.cadence):'—');
 set('tr-acc',acc!=null?acc+'%':'—');
 set('tr-blk-rem',trFmtClock(curBlk?curBlk.endSec-TR.elapsedSec:0));
 set('tr-tot-el',trFmtClock(TR.elapsedSec));
 set('tr-tot-rem','−'+trFmtClock(TR.totalSec-TR.elapsedSec));
 set('tr-bias-val',(100+TR.biasPct)+'%');
 const cueEl=document.getElementById('tr-cue');
 if(cueEl){cueEl.className='tr-cue '+cue.cls;cueEl.textContent=cue.txt}
 const pbox=document.getElementById('tr-pbox');
 if(pbox)pbox.className='tr-pbox '+cue.cls;
 const bTitle=document.getElementById('tr-blk-title');
 if(bTitle&&curBlk)bTitle.textContent='Блок '+(curBlk.idx+1)+'/'+TR.blocks.length+' · '+curBlk.label+' ('+curBlk.zone.short+')';
 const bNext=document.getElementById('tr-blk-next');
 if(bNext){
  if(nextBlk){
   const nw=Math.round(((nextBlk.p0+nextBlk.p1)/2)*TR.ftp*(1+TR.biasPct/100));
   bNext.textContent='Далі: '+nextBlk.label+' · '+nw+' Вт ('+trFmtClock(nextBlk.durSec)+')';
  }else bNext.textContent='Фінальний блок тренування';
 }
 const ch=document.getElementById('tr-chart-box');
 if(ch)ch.innerHTML=trChartSvg();
}

function trRender(){
 if(!TR.open)return;
 const host=trEnsureHost();
 if(TR.phase==='summary'){
  host.innerHTML=trRenderSummary();
  return;
 }
 const w=TR.workout;
 const curBlk=blockAtTime(TR.blocks,TR.elapsedSec);
 const nextBlk=curBlk?TR.blocks[curBlk.idx+1]:null;
 const tgtW=targetWattsAt(TR.blocks,TR.elapsedSec,TR.ftp,TR.biasPct);
 const actW=TR.live.power||0;
 const cue=trPowerCue(actW,tgtW);
 const acc=trLiveAccuracy();
 const pd=TR.powerDev,hd=TR.hrDev;
 const hasBle=trHasBle();

 const statusTag=TR.phase==='running'
  ?(TR.demo?'<span class="tag warn">ДЕМО</span>':'<span class="tag ok">LIVE</span>')
  :(TR.phase==='paused'?'<span class="tag warn">ПАУЗА</span>':'<span class="tag a">ГОТОВО</span>');

 const bleBanner=!hasBle?('<div class="tr-hint">'+ic('info',16)+'<span>'+(trIsIos()
  ?'На iPhone Bluetooth-станок працює через браузер <b>Bluefy</b>. На Android (Chrome) та ПК (Chrome/Edge) — напряму. Зараз можна перевірити плеєр у режимі <b>«Демо без станка»</b>.'
  :'Web Bluetooth недоступний у цьому браузері (працює в Chrome / Edge на Android та ПК). Можна протестувати плеєр у режимі <b>«Демо без станка»</b>.')+'</span></div>'):'';

 const ftpRow=TR.editFtp
  ?('<div class="tr-ftp-edit"><input id="tr-ftp-inp" type="number" min="50" max="600" value="'+TR.ftp+'" inputmode="numeric"><span class="t12 sec">Вт</span><button class="btn p sm" style="width:auto" onclick="trApplyFtp()">OK</button><button class="btn t sm" style="width:auto" onclick="trToggleFtpEdit()">Скасувати</button></div>')
  :('<button class="tr-pill" onclick="trToggleFtpEdit()">FTP: <b>'+TR.ftp+' Вт</b>'+(TR.ftpManual?' (баз.)':'')+' ✎</button>');

 const nextTxt=nextBlk
  ?('Далі: '+nextBlk.label+' · '+Math.round(((nextBlk.p0+nextBlk.p1)/2)*TR.ftp*(1+TR.biasPct/100))+' Вт ('+trFmtClock(nextBlk.durSec)+')')
  :'Фінальний блок тренування';

 const confirmModal=TR.confirmStop?('<div class="tr-confirm-bg" onclick="trCancelFinish()"><div class="tr-confirm" onclick="event.stopPropagation()">'+
  '<div class="t16 w7">Завершити тренування?</div>'+
  '<div class="t14 sec" style="margin-top:6px">Пройдено '+trFmtClock(TR.elapsedSec)+' з '+trFmtClock(TR.totalSec)+'. Ми порахуємо відсоток виконання і ви зможете зберегти результат у щоденник.</div>'+
  '<div class="row" style="margin-top:16px">'+
   '<button class="btn s" onclick="trCancelFinish()">Продовжити</button>'+
   '<button class="btn p" id="tr-confirm-finish" onclick="trFinish()">Завершити</button>'+
  '</div></div></div>'):'';

 const demoSpdHtml=TR.demo?('<div class="tr-spd">'+[1,5,20].map(function(sp){return '<button class="'+(TR.demoSpeed===sp?'on':'')+'" onclick="trSetDemoSpeed('+sp+')">'+sp+'×</button>'}).join('')+'</div>'):'';

 const footHtml=TR.phase==='running'
  ?('<button class="btn s" id="tr-pause-btn" onclick="trPause()">'+ic('pause',18)+' Пауза</button><button class="btn d" id="tr-stop-btn" style="width:auto;padding:0 18px" onclick="trAskFinish()">Завершити</button>')
  :('<button class="btn p" id="tr-start-btn" onclick="trStart()">'+ic('play',18)+' '+(TR.phase==='paused'?'Продовжити':'Старт')+'</button>'+(TR.samples.length>=3?'<button class="btn s" id="tr-stop-btn" style="width:auto;padding:0 18px" onclick="trAskFinish()">Завершити</button>':''));

 host.innerHTML=
  '<div class="tr-head">'+
   '<div class="grow ell"><div class="row" style="gap:6px">'+statusTag+'<span class="t12 ter ell">'+esc(w.name)+'</span></div></div>'+
   '<button class="ib" onclick="trToggleMute()" aria-label="'+(TR.muted?'Увімкнути звук':'Вимкнути звук')+'" title="Звук таймера">'+ic(TR.muted?'mute':'vol',20)+'</button>'+
   '<button class="ib" onclick="trClose(false)" aria-label="Закрити">'+ic('x',22)+'</button>'+
  '</div>'+
  '<div class="tr-body">'+
   '<div class="tr-devs">'+
    '<button class="tr-dev '+(pd.connected?'on':'')+'" onclick="'+(pd.connected?'trDisconnectPower()':'trConnectPower()')+'">'+
     '<span class="tr-dev-ic">'+ic('bt',16)+'</span>'+
     '<span class="grow ell">'+
      '<span class="t12 w6 ell" style="display:block">'+(pd.connected?esc(pd.name):'Станок / Ватметр')+'</span>'+
      '<span class="t11 '+(pd.connected?'c-ok':'ter')+'">'+(pd.connected?(pd.ftmsCtrl?'FTMS · ERG':'Ватметр')+(pd.battery!=null?' · '+pd.battery+'%':''):'Підключити BLE')+'</span>'+
     '</span>'+
    '</button>'+
    '<button class="tr-dev '+(hd.connected?'on':'')+'" onclick="'+(hd.connected?'trDisconnectHr()':'trConnectHr()')+'">'+
     '<span class="tr-dev-ic">'+ic('heart',16)+'</span>'+
     '<span class="grow ell">'+
      '<span class="t12 w6 ell" style="display:block">'+(hd.connected?esc(hd.name):'Пульсометр')+'</span>'+
      '<span class="t11 '+(hd.connected?'c-ok':'ter')+'">'+(hd.connected?'Підключено'+(hd.battery!=null?' · '+hd.battery+'%':''):'Ремінь / годинник')+'</span>'+
     '</span>'+
    '</button>'+
   '</div>'+
   '<div class="tr-bar-row">'+
    '<button class="tr-pill '+(TR.demo?'on':'')+'" id="tr-demo-btn" onclick="trToggleDemo()">'+ic('bolt',14)+' Демо без станка</button>'+
    demoSpdHtml+
    ftpRow+
   '</div>'+
   bleBanner+
   '<div class="tr-chart-card">'+
    '<div class="between" style="margin-bottom:6px">'+
     '<span class="t12 w6" id="tr-blk-title">'+(curBlk?'Блок '+(curBlk.idx+1)+'/'+TR.blocks.length+' · '+curBlk.label+' ('+curBlk.zone.short+')':'')+'</span>'+
     '<span class="t11 ter">FTP '+TR.ftp+' Вт</span>'+
    '</div>'+
    '<div id="tr-chart-box">'+trChartSvg()+'</div>'+
    '<div class="t12 sec ell" id="tr-blk-next" style="margin-top:6px">'+esc(nextTxt)+'</div>'+
   '</div>'+
   '<div id="tr-pbox" class="tr-pbox '+cue.cls+'">'+
    '<div class="tr-pbox-main">'+
     '<div class="tr-pbox-col"><div class="over">Потужність</div><div class="tr-big num"><span id="tr-cur-w">'+actW+'</span><span class="tr-unit">Вт</span></div></div>'+
     '<div class="tr-pbox-div"></div>'+
     '<div class="tr-pbox-col right"><div class="over">Ціль</div><div class="tr-tgt num" id="tr-tgt-w">'+tgtW+' Вт</div><div id="tr-cue" class="tr-cue '+cue.cls+'">'+cue.txt+'</div></div>'+
    '</div>'+
   '</div>'+
   '<div class="tr-metrics">'+
    '<div class="tr-tile"><div class="tr-mv num" id="tr-hr">'+(TR.live.hr||'—')+'</div><div class="tr-ml">Пульс · уд/хв</div></div>'+
    '<div class="tr-tile"><div class="tr-mv num" id="tr-cad">'+(TR.live.cadence||'—')+'</div><div class="tr-ml">Каденс · об/хв</div></div>'+
    '<div class="tr-tile"><div class="tr-mv num" id="tr-acc">'+(acc!=null?acc+'%':'—')+'</div><div class="tr-ml">Точність</div></div>'+
   '</div>'+
   '<div class="tr-timers">'+
    '<div class="tr-tbox"><span class="t11 ter">ІНТЕРВАЛ</span><span class="t20 num w7" id="tr-blk-rem">'+trFmtClock(curBlk?curBlk.endSec-TR.elapsedSec:0)+'</span></div>'+
    '<div class="tr-tbox"><span class="t11 ter">ПРОЙДЕНО</span><span class="t20 num w7" id="tr-tot-el">'+trFmtClock(TR.elapsedSec)+'</span></div>'+
    '<div class="tr-tbox"><span class="t11 ter">ЗАЛИШИЛОСЬ</span><span class="t20 num w7 sec" id="tr-tot-rem">−'+trFmtClock(TR.totalSec-TR.elapsedSec)+'</span></div>'+
   '</div>'+
   '<div class="tr-tune">'+
    '<button class="tr-tbtn" onclick="trAdjustBias(-5)" aria-label="Зменшити інтенсивність на 5%">−5%</button>'+
    '<span class="tr-bias num" id="tr-bias-val">'+(100+TR.biasPct)+'%</span>'+
    '<button class="tr-tbtn" onclick="trAdjustBias(5)" aria-label="Збільшити інтенсивність на 5%">+5%</button>'+
    '<button class="tr-tbtn '+(TR.ergOn?'on':'')+'" onclick="trToggleErg()">ERG '+(TR.ergOn?'ВКЛ':'ВИМК')+'</button>'+
    '<button class="tr-tbtn" onclick="trSkipBlock()" title="Наступний інтервал">'+ic('skip',15)+' Далі</button>'+
   '</div>'+
  '</div>'+
  '<div class="tr-foot">'+footHtml+'</div>'+
  confirmModal;
}

function trRenderSummary(){
 const S=TR.summary,w=TR.workout;
 const col=S.completionPct>=85?'var(--ok)':S.completionPct>=65?'var(--warn)':'var(--bad)';
 const verdict=S.completionPct>=90?'Ідеальне виконання!':S.completionPct>=75?'Чудова робота!':S.completionPct>=50?'Непогано, рухаємось далі':'Коротка сесія зарахована';
 const rpeBtns=[1,2,3,4,5,6,7,8,9,10].map(function(n){return '<button type="button" class="'+(TR.saveRpe===n?'on':'')+'" onclick="trSetRpe('+n+')">'+n+'</button>'}).join('');
 const shareHtml=(typeof st!=='undefined'&&st.me&&st.me.status==='active')?('<label class="row" style="margin-top:6px;cursor:pointer"><input type="checkbox" '+(TR.saveShare?'checked':'')+' onchange="trToggleShare()"><span class="t14">Опублікувати у стрічці команди</span></label>'):'';
 return '<div class="tr-head">'+
   '<div class="grow ell"><div class="t16 w7 ell">Підсумок тренування</div></div>'+
   '<button class="ib" onclick="trClose(true)" aria-label="Закрити">'+ic('x',22)+'</button>'+
  '</div>'+
  '<div class="tr-body">'+
   '<div class="tr-sum-hero">'+
    '<div class="tr-ring" style="--tr-pct:'+S.completionPct+';--tr-col:'+col+'">'+
     '<div class="tr-ring-in"><div class="tr-ring-v num" id="tr-sum-pct" style="color:'+col+'">'+S.completionPct+'%</div><div class="t11 ter">виконання</div></div>'+
    '</div>'+
    '<div class="t20 w7" style="margin-top:12px">'+esc(w.name)+'</div>'+
    '<div class="t14 sec" style="margin-top:4px">'+verdict+'</div>'+
   '</div>'+
   '<div class="tr-sum-grid">'+
    '<div class="tr-tile"><div class="tr-mv num">'+S.accuracyPct+'%</div><div class="tr-ml">Точність ват</div></div>'+
    '<div class="tr-tile"><div class="tr-mv num">'+S.timePct+'%</div><div class="tr-ml">Часу пройдено</div></div>'+
    '<div class="tr-tile"><div class="tr-mv num">'+trFmtClock(S.activeSec)+'</div><div class="tr-ml">Час роботи</div></div>'+
    '<div class="tr-tile"><div class="tr-mv num">'+S.avgPower+(S.np?' / '+S.np:'')+'</div><div class="tr-ml">Сер / NP Вт</div></div>'+
    '<div class="tr-tile"><div class="tr-mv num">'+(S.avgHr||'—')+(S.maxHr?' / '+S.maxHr:'')+'</div><div class="tr-ml">Пульс сер / макс</div></div>'+
    '<div class="tr-tile"><div class="tr-mv num">'+(S.avgCadence||'—')+'</div><div class="tr-ml">Каденс · об/хв</div></div>'+
    '<div class="tr-tile"><div class="tr-mv num">'+S.tss+'</div><div class="tr-ml">TSS</div></div>'+
    '<div class="tr-tile"><div class="tr-mv num">'+S.kj+' кДж</div><div class="tr-ml">'+S.kcal+' ккал</div></div>'+
    '<div class="tr-tile"><div class="tr-mv num">'+S.estDistKm+' км</div><div class="tr-ml">Вірт. дистанція</div></div>'+
   '</div>'+
   '<div class="card flat s8">'+
    '<div class="over">Відчуття навантаження (RPE)</div>'+
    '<div class="arpe">'+rpeBtns+'</div>'+
    shareHtml+
   '</div>'+
  '</div>'+
  '<div class="tr-foot">'+
   '<button class="btn s" style="width:auto;padding:0 16px" onclick="trClose(true)">Не зберігати</button>'+
   '<button class="btn p" id="tr-save-btn" onclick="trSaveWorkout(this)">'+ic('check',20)+' Зберегти в щоденник</button>'+
  '</div>';
}

Object.assign(root,{
 trOpen,trClose,trStart,trPause,trSkipBlock,trAskFinish,trCancelFinish,trFinish,
 trConnectPower,trDisconnectPower,trConnectHr,trDisconnectHr,
 trToggleDemo,trSetDemoSpeed,trToggleMute,trToggleErg,trAdjustBias,
 trToggleFtpEdit,trApplyFtp,trSetRpe,trToggleShare,trSaveWorkout
});
})(typeof window!=='undefined'?window:globalThis);
