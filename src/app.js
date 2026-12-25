const $=id=>document.getElementById(id);
// Some embedded WebViews support canvas and touch but lack native dialogs.
for (const panel of document.querySelectorAll('dialog')) {
  if (!panel.showModal) {
    panel.showModal=()=>panel.setAttribute('open','');
    panel.close=()=>panel.removeAttribute('open');
  }
}
const stage=$('stage'),bg=$('sky'),fx=$('fx'),ctx=fx.getContext('2d');
let treeCanvas=$('tree'),particles;
try{particles=new Particles(treeCanvas)}catch(err){
  const other=treeCanvas.cloneNode();treeCanvas.replaceWith(other);treeCanvas=other;
  particles=Object.create(Particles.prototype);particles.ctx=other.getContext('2d');
}
let L,A,clock=0,turn=.4,scatter=0,goal=0,dx=0,dy=0,aimX=0,aimY=0,zoom=1,moving=null,auto=false,started=0,theme=0;
const reduced=matchMedia('(prefers-reduced-motion:reduce)').matches;
let rate=reduced?0:1,snow=reduced?0:1,size=1;
function layout(){
  const w=stage.clientWidth,h=stage.clientHeight,dpr=Math.min(Math.max(1.18,window.devicePixelRatio||1),2.25,Math.sqrt(3400000/(w*h)));
  const mobile=w/h<=1.1,scale=mobile?Math.min(h*.455,w*.948):Math.min(h*.698,w*.515);
  const cx=w*(mobile?.5:.672),cy=h*(mobile?.498:.511);
  L={w,h,cx,cy,dpr,mobile,scale,ground:cy+.49*scale};
  for(const cv of [bg,treeCanvas,fx]){
    cv.width=Math.max(1,Math.round(w*dpr));cv.height=Math.max(1,Math.round(h*dpr));
  }
  sky(bg,L);
}
let timer;
window.addEventListener('resize',()=>{clearTimeout(timer);timer=setTimeout(layout,80)});
function updatePalette(i){
  theme=i;const P=palettes[i];A=makeAssets(P);particles.set(P);
  $('paletteName').textContent=P.name;
  Array.from($('colors').children).forEach((el,n)=>el.setAttribute('aria-pressed',n===i));
}
palettes.forEach((p,i)=>{
  const b=document.createElement('button');
  b.className='swatch';b.setAttribute('aria-label',p.name);b.title=p.name;
  b.style.cssText='--sw:'+['#ffd17a','#84cbff','#ff9abe','#7aeecb'][i]+';--deep:'+p.base+';--light:'+p.beam+'55';
  b.onclick=()=>updatePalette(i);$('colors').appendChild(b);
});
const measure=document.createElement('canvas').getContext('2d');
measure.font='88px monospace';const plain=measure.measureText('Merry').width;
measure.font='88px "Edwardian Script ITC", "Snell Roundhand", monospace';
document.body.classList.toggle('serif',plain===measure.measureText('Merry').width);
if(!document.documentElement.requestFullscreen&&!document.documentElement.webkitRequestFullscreen)$('full').hidden=true;
const touch=matchMedia('(pointer:coarse)').matches;
if(touch){$('dragMsg').textContent='滑动旋转';$('clickMsg').textContent='轻点聚散'}
let toastTimer;
function notify(msg,ms=4400){
  clearTimeout(toastTimer);
  $('notice').querySelector('span').textContent=msg;$('notice').hidden=false;
  toastTimer=setTimeout(()=>$('notice').hidden=true,ms);
}
$('dismiss').onclick=()=>$('notice').hidden=true;
const ico=(id,name)=>$(id).querySelector('use').setAttribute('href','#i-'+name);
function settings(v){
  $('settingsBtn').setAttribute('aria-expanded',String(v));$('settings').hidden=!v;
}
$('settingsBtn').onclick=()=>settings($('settings').hidden);
document.addEventListener('pointerdown',e=>{if(!e.target.closest('#settings,#settingsBtn'))settings(false)});
$('guideBtn').onclick=()=>$('guide').showModal();
$('closeGuide').onclick=$('understood').onclick=()=>$('guide').close();
for(const dialog of document.querySelectorAll('dialog')){
  dialog.addEventListener('click',e=>{
    if(e.target===dialog){const r=dialog.getBoundingClientRect();
      if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close();
    }
  });
}
function controls(){
  rate=+$('rate').value/10;snow=+$('snow').value/100;size=+$('size').value/100;
  $('rateOut').textContent=rate.toFixed(1)+'×';
  $('snowOut').textContent=$('snow').value+'%';$('sizeOut').textContent=$('size').value+'%';
}
function defaults(){
  $('rate').value=reduced?0:10;$('snow').value=reduced?0:100;$('size').value=100;controls();
}
$('reset').onclick=defaults;
['rate','size','snow'].forEach(id=>$(id).oninput=controls);defaults();
$('full').onclick=async()=>{
  try{const el=document.documentElement;
    if(document.fullscreenElement||document.webkitFullscreenElement)await (document.exitFullscreen||document.webkitExitFullscreen).call(document);
    else await (el.requestFullscreen||el.webkitRequestFullscreen).call(el);
  }catch{notify('当前窗口不支持全屏，可在系统浏览器中打开。')}
};
function fullscreen(){
  const yes=document.fullscreenElement||document.webkitFullscreenElement;
  $('full').title=yes?'退出全屏':'全屏';$('full').setAttribute('aria-label',$('full').title);ico('full',yes?'exit':'full');
}
document.addEventListener('fullscreenchange',fullscreen);document.addEventListener('webkitfullscreenchange',fullscreen);
function demo(v){
  auto=v;started=clock;goal=0;
  if(v&&camState)stopCamera();
  ico('demo',v?'stop':'play');$('demoTxt').textContent=v?'结束演示':'播放演示';
  $('demo').setAttribute('aria-pressed',String(v));
  if(v){goal=1;$('notice').hidden=true}
}
$('demo').onclick=()=>demo(!auto);
function manual(){
  if(auto){demo(false);goal=scatter<.5?1:0;return}
  goal=goal===0?1:0;
  if(camState===2) {
    // Let a tap override the current pose until the user changes gesture.
    manualPose=lastPose;
    cameraScatter=false;
  }
}
stage.onpointerdown=e=>{
  if(moving||e.button!==0)return;
  stage.setPointerCapture(e.pointerId);
  moving={id:e.pointerId,x:e.clientX,y:e.clientY,angle:turn,drag:false};
};
stage.onpointermove=e=>{
  if(moving?.id!==e.pointerId)return;
  const x=e.clientX-moving.x,y=e.clientY-moving.y;
  if(Math.hypot(x,y)>5||moving.drag){
    if(auto)demo(false);
    moving.drag=true;turn=moving.angle+5.1*x/L.scale;
    aimY=clamp(y/L.scale*3,-.68,.68);
  }
};
stage.onpointerup=e=>{
  if(moving?.id!==e.pointerId)return;
  if(!moving.drag)manual();
  moving=null;aimY=0;
};
stage.onlostpointercapture=stage.onpointercancel=()=>{moving=null;aimY=0};
document.addEventListener('keydown',e=>{
  if(document.querySelector('dialog[open]')||e.target.matches('input'))return;
  if(e.key==='Escape'){settings(false);if(auto)demo(false);$('notice').hidden=true}
  if(e.code==='Space'&&!(e.target.matches('button')&&e.target.matches(':focus-visible'))){
    e.preventDefault();if(!e.repeat)manual();
  }
  if(e.key==='ArrowLeft'||e.key==='ArrowRight'){turn+=e.key==='ArrowLeft'?-.23:.23}
});
const tracker=new HandTracker(),video=$('feed');
let camState=0,req=0,stream=null,was=0,lastScan=0,handTurn=0;
let lastPose=null,manualPose=null,lastPoseAt=0,cameraScatter=false;
let lastVideoTime=-1,feedAspect=0;
// A live video clock can advance even if the camera has stopped delivering frames.
let frameWatch=null,frameSerial=0,scannedSerial=0;
function watchFrames(id){
  if(!video.requestVideoFrameCallback)return;
  const arrived=()=>{
    if(req!==id || camState!==2)return;
    frameSerial++;
    frameWatch=video.requestVideoFrameCallback(arrived);
  };
  frameWatch=video.requestVideoFrameCallback(arrived);
}
function clearGesture(){
  lastPose=manualPose=null;
  lastPoseAt=-Infinity;
  cameraScatter=false;
  handTurn=aimX=aimY=0;
}
function camLabel(txt,icon='camera'){
  ico('camera',icon);$('camera').querySelector('span').textContent=txt;
}
function stopCamera(){
  req++;camState=0;
  if(frameWatch!==null)video.cancelVideoFrameCallback?.(frameWatch);
  frameWatch=null;frameSerial=scannedSerial=0;
  if(stream)stream.getTracks().forEach(t=>t.stop());
  stream=null;video.srcObject=null;$('preview').hidden=true;$('ring').hidden=true;
  clearGesture();tracker.clear();goal=0;camLabel('开启手势控制');$('notice').hidden=true;
  $('subtitle').textContent='挥动手掌，让星光汇成圣诞树';
}
function resetCam(){
  tracker.reset();$('ring').hidden=true;$('camStatus').textContent='请先放下手';handTurn=0;
  goal=0;clearGesture();
  lastVideoTime=-1;lastScan=performance.now();resizePreview();
}
$('calib').onclick=resetCam;
async function camera(){
  if(camState){stopCamera();return}
  if(auto)demo(false);
  const id=++req;
  camLabel('取消开启','close');camState=1;
  $('subtitle').textContent='请允许使用摄像头，先放下手';
  try{
    if(!navigator.mediaDevices?.getUserMedia)throw new Error('unavailable');
    const src=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'user'},width:{ideal:640},height:{ideal:480},aspectRatio:{ideal:4/3}},audio:false});
    if(req!==id){src.getTracks().forEach(t=>t.stop());return}
    stream=src;
    src.getVideoTracks()[0].onended=()=>{if(req===id){stopCamera();notify('摄像头已断开，你仍可以点按或拖动。')}};
    video.srcObject=src;await video.play();
    if(req!==id)return;
    $('preview').hidden=false;camLabel('关闭手势控制','close');camState=2;resetCam();watchFrames(id);
    $('subtitle').textContent='张手散开 · 握拳成树 · 左右移动旋转';
  }catch(err){
    if(req!==id)return;
    stopCamera();
    const why=err.name==='NotAllowedError'?'未获得摄像头权限。请允许访问，或在系统浏览器中打开。':
     err.name==='NotFoundError'?'未找到摄像头。':err.name==='NotReadableError'?'摄像头可能正被占用。':'当前环境无法使用摄像头，试试系统浏览器。';
    notify(why+' 也可以直接点按画面切换聚散，拖动旋转。',6800);
  }
}
$('camera').onclick=camera;
window.addEventListener('pagehide',stopCamera);
function resizePreview(){
  if(!video.videoWidth || !video.videoHeight)return;
  const ratio=video.videoWidth/video.videoHeight;
  if(ratio!==feedAspect){
    feedAspect=ratio;
    $('preview').style.setProperty('--feed-ratio',String(ratio));
  }
}

function scan(now){
  if(camState!==2)return;
  // If the hand leaves, the silhouette is ambiguous or the camera stalls,
  // an old "open" command must not leave the tree scattered indefinitely.
  if(lastPose && now-lastPoseAt>320){
    if(cameraScatter)goal=0;
    clearGesture();
  }
  if(now-lastScan<40)return;
  const ring=$('ring'), status=$('camStatus');
  const repeated=frameSerial>0 ? frameSerial===scannedSerial :
    video.currentTime>0 && video.currentTime===lastVideoTime;
  if(video.readyState<2 || video.paused || repeated){
    if(now-lastScan>380){
      clearGesture();
      ring.hidden=true;
      if(status.textContent!=='等待画面')status.textContent='等待画面';
    }
    return;
  }
  lastScan=now;
  scannedSerial=frameSerial;
  lastVideoTime=video.currentTime;
  resizePreview();
  const info=tracker.update(video,now);
  let text=info.calibrating?'请先放下手':'请在脸侧举手';
  ring.hidden=!info.detected;
  if(info.detected){
    const pose=info.gesture;
    const x=1-info.x;
    const d=x-.5;
    handTurn=Math.sign(d)*Math.max(Math.abs(d)-.12,0)*5.7;
    aimX=d*1.2;aimY=(info.y-.5)*.74;
    ring.style.left=x*100+'%';ring.style.top=info.y*100+'%';
    ring.style.width=clamp(200*info.radius/Math.max(1,feedAspect),7,72)+'%';
    ring.dataset.state=pose||'pending';
    if(pose){
      lastPose=pose;lastPoseAt=now;
      if(pose!==manualPose)manualPose=null;
      if(!manualPose){
        cameraScatter=pose==='open';
        goal=cameraScatter?1:0;
      }
      text=manualPose ? (goal?'点按 · 散开':'点按 · 成树') :
        (pose==='open'?'张手 · 散开':'握拳 · 成树');
    }else{
      text='确认手势中';
    }
  }else{
    handTurn=aimX=aimY=0;
  }
  if(status.textContent!==text)status.textContent=text;
}

function frame(now){
  const dt=was?clamp((now-was)/1000,0,.1):.016;
  was=now;clock+=dt;
  scan(now);
  if(auto){
    const t=(clock-started)%10;
    goal=t<3.45?1:0;
    turn+=dt*(t<3.45?.43:.27);
  }
  if(!moving)turn+=dt*(handTurn+rate*.107);
  const k=1-Math.exp(-dt*5);
  dx+=(aimX-dx)*k;dy+=(aimY-dy)*k;zoom+=(size-zoom)*k;
  const response=camState===2 ? (goal?3.15:4.7) : (goal?1.65:1.97);
  scatter+=(goal-scatter)*(1-Math.exp(-dt*response));
  const t=reduced&&!auto?clock*.22:clock;
  particles.draw(L,t,turn,scatter,dx,dy,zoom);
  scenery(ctx,L,A,t,scatter,dx,zoom,snow);
  requestAnimationFrame(frame);
}
layout();updatePalette(0);requestAnimationFrame(frame);
// Share the actual deployed address on mirrors without passing along query parameters.
if (/^https?:$/.test(location.protocol)) {
  const original = $('link').value;
  const current = (location.origin + location.pathname).replace(/index\.html$/i,'');
  if(current === original) {
    $('cardLink').hidden=false;
  } else {
    $('link').value=current;
    $('qr').hidden=true;
    $('share').querySelector('p').textContent='复制链接，在微信中分享给朋友';
  }
}
$('shareBtn').onclick=()=>{$('link').hidden=true;$('copy').textContent='复制分享链接';$('share').showModal()};
$('closeShare').onclick=()=>$('share').close();
$('copy').onclick=async()=>{
  const link=$('link');
  try{
    await navigator.clipboard.writeText(link.value);
    $('copy').textContent='链接已复制，去微信粘贴';
  }catch{
    link.hidden=false;link.select();link.setSelectionRange(0,link.value.length);
    let ok=false;try{ok=document.execCommand('copy')}catch{}
    $('copy').textContent=ok?'链接已复制，去微信粘贴':'请长按下方链接复制';
  }
};
