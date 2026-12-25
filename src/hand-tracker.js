/* Offline, single-hand silhouette tracker. Coordinates follow the original
   video frame. Neither the frame buffer nor the background leaves this page. */
(() => {
  'use strict';
  const clamp = v => Math.min(1, Math.max(0, v));
  const warm = (r,g,b) => r > 31 && r >= g-2 && r-b > 5 && g >= b-19 &&
    r-g < 98 && r-b < 147 && g-b < 83;

  // At each radius look for separate narrow strips. A forearm may extend
  // sideways all the way to the frame edge, but it is one wide strip.
  const N = 144, step = 2*Math.PI/N;
  const vx = Float32Array.from({length:N}, (_,i)=> Math.sin(i*step));
  const vy = Float32Array.from({length:N}, (_,i)=> -Math.cos(i*step));
  const arc = (a,b) => Math.min(Math.abs(a-b), N-Math.abs(a-b));

  function inspectHand(labels, id, w, h, px, py, r, ring, data) {
    let prev = [], fingers = 0, arm = false, strongest = 0, pair = false;
    function index(angle,radius){
      const j=(Math.round(angle)+N*2)%N;
      const x=Math.round(px+vx[j]*radius), y=Math.round(py+vy[j]*radius);
      return x>=0 && x<w && y>=0 && y<h ? 4*(y*w+x) : -1;
    }
    function contrast(a,b){
      if(a<0||b<0) return 0;
      return Math.abs(data[a]-data[b])+Math.abs(data[a+1]-data[b+1])+Math.abs(data[a+2]-data[b+2]);
    }
    // Follow protrusions across adjacent rings, not just a single row of
    // pixels. This rejects highlights and small gaps in a closed fist.
    for(let layer=0; layer<11; layer++){
      const reach = 1.23 + layer*.21, radius = r*reach;
      let gap = -1, hits = 0;
      for(let j=0; j<N; j++){
        const x = Math.round(px+vx[j]*radius), y = Math.round(py+vy[j]*radius);
        const on = x>=0 && x<w && y>=0 && y<h && labels[y*w+x]===id;
        ring[j] = +on;
        if(on) hits++;
        else gap = j;
      }
      if(!hits) break;
      if(gap<0){ prev=[]; continue; }
      const strips = [];
      for(let j=1; j<=N; ){
        if(!ring[(gap+j)%N]) { j++; continue; }
        const from = j;
        while(j<N && ring[(gap+j)%N]) j++;
        const width = (j-from)*step*reach;
        const mid = (gap + (from+j-1)/2) % N;
        if(reach>=2.46 && width>.81 && width<2.15 && vy[Math.floor(mid)]>-.32) arm=true;
        if(width<.115 || width>.84 || width*r<1.1) continue;
        let nearest = null, offset = Infinity;
        for(const s of prev) {
          const diff = arc(s.mid,mid)*step*reach;
          if(!s.used && diff<.32 && diff<offset){nearest=s;offset=diff;}
        }
        if(nearest) nearest.used=true;
        const center=index(mid,radius);
        const left=index(gap+from-1,radius),right=index(gap+j,radius);
        const edges=contrast(center,left)>42 && contrast(center,right)>42 ? 1 : 0;
        strips.push({mid,run:(nearest?.run||0)+1,edges:(nearest?.edges||0)+edges});
      }
      // Long, distinct fingertips should share an arc on the same side of
      // the palm. Never combine a thumb, a wrist and the opposite cheek.
      if(reach>=1.65){
        // A partly occluded fingertip may only separate at its very end.
        // Accept two outer samples only alongside two longer distinct fingers.
        const long = strips.filter(s=>s.run>=(r<8.5?2:3));
        const tips = reach>=2.25 && long.filter(s=>s.edges>=2).length>=2 ?
          strips.filter(s=>s.run>=3 || (s.run>=2 && s.edges>0)) : long;
        if(reach>=2.07 && tips.filter(s=>s.run>=4 && s.edges>=2).length>=2) pair=true;
        for(let start=0;start<tips.length;start++){
          const anchor=tips[start];
          let count=1,last=0,clear=+(anchor.edges>0);
          for(let j=1;j<tips.length;j++){
            const tip=tips[(start+j)%tips.length];
            const da=(tip.mid-anchor.mid+N)%N;
            if(da*step>2.42) break;
            if((da-last)*step*reach>.33){count++;last=da;clear+=+(tip.edges>0);}
          }
          if(clear<2) continue;
          fingers=Math.max(fingers,count);
          if(count>=3) strongest=Math.max(strongest,reach);
        }
      }
      prev=strips;
    }
    return {fingers,arm,strongest,pair};
  }

  // Align high-contrast background points so small camera shifts do not
  // turn the edge of a stationary face into a false hand.
  function sampleBackground(bg,w,h){
    const points=[];
    const stride = 4*w;
    for(let y=2;y<h-2;y+=3){
      for(let x=2;x<w-2;x+=3){
        const j=(y*w+x)*4;
        const contrast=Math.abs(bg[j+8]-bg[j-8])+Math.abs(bg[j+2*stride+1]-bg[j-2*stride+1]);
        if(contrast>29)points.push(j);
      }
    }
    if(points.length<=240) return points;
    return Array.from({length:240},(_,i)=>points[Math.floor(i*points.length/240)]);
  }

  function cameraOffset(points,bg,data,exposure,w){
    if(points.length<10) return 0;
    let best=Infinity,dx=0,dy=0;
    function probe(x,y){
      let error=0;
      const shift=(x+y*w)*4;
      for(let i=0;i<points.length;i++){
        const j=points[i],k=j+shift,u=(j>>2)%w+x;
        if(k<0 || k>=data.length || u<0 || u>=w){error+=36;continue;}
        const red=Math.abs(data[k]-bg[j]-exposure);
        const green=Math.abs(data[k+1]-bg[j+1]-exposure);
        error+=Math.min(36,(red+green)*.5);
      }
      error=error/points.length+.045*(Math.abs(x)+Math.abs(y));
      if(error<best){best=error;dx=x;dy=y;}
    }
    probe(0,0);
    const original=best;
    if(original<3)return 0;
    for(let y=-32;y<=32;y+=4) for(let x=-32;x<=32;x+=4) {
      if((Math.abs(x)<=16 && Math.abs(y)<=16) || (x%8===0 && y%8===0)) probe(x,y);
    }
    for(const delta of [4,2,1]){
      const a=dx,b=dy;
      for(let y=-delta;y<=delta;y+=delta)for(let x=-delta;x<=delta;x+=delta)probe(a+x,b+y);
    }
    return best<original*.82 && best<22 ? (dx+dy*w) : 0;
  }

  class HandTracker {
    constructor(){
      this.canvas=document.createElement('canvas');
      this.ctx=this.canvas.getContext('2d',{willReadFrequently:true,alpha:false});
      this.reset();
    }
    reset(){
      this.start=null;
      this.last=-Infinity;
      this.hit=0;
      this.locked=false;
      this.x=this.y=this.openness=.5;
      this.confidence=this.radius=0;
      this.calibrating=true;
      this.gesture=null;
      this.candidate=null;
      this.since=0;
      this.count=0;
    }
    clear(){
      this.reset();
      for(const key of ['bg','previous','raw','skin','distance','labels','queue','integral','ring']){
        this[key]?.fill(0);
      }
      this.anchors=[];
      this.ctx.clearRect?.(0,0,this.canvas.width,this.canvas.height);
    }
    result(){
      const {x,y,openness,confidence,calibrating,radius,gesture}=this;
      return {detected:this.locked,x,y,openness,confidence,calibrating,radius,gesture};
    }
    resize(w,h){
      this.canvas.width=w;this.canvas.height=h;
      const n=w*h;
      this.bg=new Float32Array(n*4);
      this.previous=new Uint8Array(n);
      this.raw=new Uint8Array(n);
      this.skin=new Uint8Array(n);
      this.distance=new Uint16Array(n);
      this.labels=new Int32Array(n);
      this.queue=new Int32Array(n);
      this.integral=new Int32Array((w+1)*(h+1));
      this.ring=new Uint8Array(N);
      this.steps=[-w-1,-w,-w+1,-1,1,w-1,w,w+1];
      this.reset();
    }
    // Require a little more evidence to scatter than to gather. Do not keep
    // reporting a previous gesture while the current pose is inconclusive.
    confirm(pose,now){
      if(!pose || pose!==this.candidate || now-this.last>320){
        this.candidate=pose;
        this.since=now;
        this.count=0;
        this.gesture=null;
      }
      if(!pose) return;
      this.count++;
      const open=pose==='open';
      if(this.count>=(open?3:2) && now-this.since>=(open?76:35)) this.gesture=pose;
    }
    update(source,now=performance.now()){
      const sw=source.videoWidth ?? source.width, sh=source.videoHeight ?? source.height;
      if(!sw || !sh || source.readyState<2) return this.result();
      const scale=Math.min(152/Math.min(sw,sh),272/Math.max(sw,sh));
      const w=Math.round(sw*scale),h=Math.round(sh*scale),n=w*h;
      if(!this.bg || w!==this.canvas.width || h!==this.canvas.height) this.resize(w,h);
      this.ctx.drawImage(source,0,0,w,h);
      const data=this.ctx.getImageData(0,0,w,h).data;
      const {bg,raw,skin,distance:d,labels,steps,queue,integral}=this;
      if(this.start===null){this.start=now;bg.set(data);}
      if(now-this.start<700){
        for(let i=0;i<data.length;i++) bg[i]+=.33*(data[i]-bg[i]);
        return this.result();
      }
      if(this.calibrating) this.anchors=sampleBackground(bg,w,h);
      this.calibrating=false;
      const shifts=[];
      for(let i=4;i<data.length;i+=4*113) shifts.push(data[i+1]-bg[i+1]);
      shifts.sort((a,b)=>a-b);
      const exposure=shifts[shifts.length>>1], stride=w+1;
      const offset=cameraOffset(this.anchors,bg,data,exposure,w);
      const dy=Math.round(offset/w),dx=offset-dy*w;
      // Fill small holes where the hand crosses skin of similar colour
      // without closing the spaces between fingers.
      for(let y=0,i=0;y<h;y++){
        let line=0;
        for(let x=0;x<w;x++,i++){
          const j=i*4,r=data[j],g=data[j+1],b=data[j+2];
          const bIndex=(x-dx<0||x-dx>=w||y-dy<0||y-dy>=h)?j:j-offset*4;
          const dr=r-bg[bIndex],dg=g-bg[bIndex+1],db=b-bg[bIndex+2];
          this.previous[i]=+warm(bg[bIndex],bg[bIndex+1],bg[bIndex+2]);
          const light=Math.abs((dr+2*dg+db)/4-exposure);
          const color=Math.max(Math.abs(dr-dg),Math.abs(dr-db),Math.abs(dg-db));
          skin[i]=!warm(r,g,b) ? 0 : (r-b>Math.max(10,.073*r) && r-g>3) ? 2 : 1;
          raw[i]=skin[i] && (light>19 || color>15 || light+color>(this.previous[i]?14:23)) ? 1 : 0;
          line+=raw[i];
          const at=(y+1)*stride+x+1;
          integral[at]=integral[at-stride]+line;
        }
      }
      // Two-pass distance transform to locate the thick palm core.
      labels.fill(0);d.fill(0);
      for(let y=1;y<h-1;y++) for(let x=1;x<w-1;x++){
        const i=y*w+x;
        const count=raw[i-w-1]+raw[i-w]+raw[i-w+1]+raw[i-1]+
          raw[i]+raw[i+1]+raw[i+w-1]+raw[i+w]+raw[i+w+1];
        if(count<4){
          if(!skin[i] || x<4 || x>=w-4 || y<4 || y>=h-4) continue;
          const j=(y-4)*stride+x-4,k=j+9*stride;
          if(integral[k+9]-integral[k]-integral[j+9]+integral[j]<42) continue;
        }
        d[i]=Math.min(d[i-w]+3,d[i-1]+3,d[i-w-1]+4,d[i-w+1]+4);
      }
      for(let i=n-w-2;i>w;i--){
        if(d[i]) d[i]=Math.min(d[i],d[i+w]+3,d[i+1]+3,d[i+w+1]+4,d[i+w-1]+4);
      }
      const unit=Math.min(w,h),minRadius=.033*unit;
      const recent=now-this.last<380;
      let best=null,id=0;
      for(let i=w;i<n-w;i++){
        if(d[i]<3*minRadius || labels[i]) continue;
        let len=1,peak=i,value=0,prevSkin=0,strong=0,left=w,right=0,bottom=0;
        queue[0]=i;labels[i]=++id;
        for(let k=0;k<len;k++){
          const p=queue[k],py=p/w|0,px=p%w;
          left=Math.min(left,px);right=Math.max(right,px);
          bottom=Math.max(bottom,py);
          prevSkin+=this.previous[p];
          if(skin[p]===2)strong++;
          const v=d[p]*(1-.26*py/h);
          if(v>value){peak=p;value=v;}
          for(const offset of steps){
            const q=p+offset;
            if(d[q]&&!labels[q]){labels[q]=id;queue[len++]=q;}
          }
        }
        const r=d[peak]/3-.3;
        if(len<4*minRadius**2 || len>n*.49 || r>unit*.345 || r<minRadius-.5 || strong<len*.14) continue;
        // Average the thick core instead of picking the first pixel of a
        // plateau, which can be a knuckle or the side of the wrist.
        let sx=0,sy=0,total=0;
        const cut=.8*d[peak];
        for(let k=0;k<len;k++){
          const p=queue[k];
          if(d[p]<cut) continue;
          const dx=p%w-peak%w,dy=(p/w|0)-(peak/w|0);
          if(dx*dx+dy*dy>2.25*r*r) continue;
          const weight=d[p]-cut;
          sx+=dx*weight;sy+=dy*weight;total+=weight;
        }
        const px=peak%w+sx/total,py=(peak/w|0)+sy/total;
        const x=(px+.5)/w,y=(py+.5)/h;
        const close=recent ? clamp(1-Math.hypot(x-this.x,y-this.y)/.36) : 0;
        const shape=inspectHand(labels,id,w,h,px,py,r,this.ring,data);
        const {fingers,arm,strongest}=shape;
        const open=fingers>=3 && (strongest>=1.85 || fingers>=4 || r<8.5);
        const side=(left<=2 || right>=w-3) && right-left>1.92*r;
        const wrist=side || bottom>=h-3 || (arm && Math.max(bottom-py,right-px,px-left)>3.16*r);
        const central=Math.abs(x-.5)<.275 && y<.66;
        if(!close && central && !open && !wrist) continue;
        if(!close && !open && !wrist && prevSkin>len*.7) continue;
        const unsure=!open && shape.pair;
        const pose=open ? 'open' : unsure ? null : 'fist';
        const openness=open ? .95 : unsure ? .46 : .04;
        const confidence=clamp(.29+.28*clamp((r-minRadius)/6)+.22*open+.21*wrist+
            .31*close+.1*strong/len-.2*prevSkin/len);
        const score=confidence+.6*close+.15*Math.min(r/16,1);
        if(confidence>=.36 && (!best || score>best.score))
          best={x,y,openness,radius:r/unit,confidence,score,pose};
      }
      this.confirm(best?.pose||null,now);
      if(best){
        if(!recent) this.hit=0;
        const dt=Math.max(8,now-this.last);
        const a=recent?1-Math.exp(-dt/68):1;
        this.x+=a*(best.x-this.x);
        this.y+=a*(best.y-this.y);
        this.radius+=a*(best.radius-this.radius);
        this.openness+=a*(best.openness-this.openness);
        this.confidence=best.confidence;
        this.last=now;this.hit++;this.locked=this.hit>=2;
      }else if(now-this.last>165){
        this.locked=false;
        this.hit=this.confidence=0;
      }
      return this.result();
    }
  }
  window.HandTracker=HandTracker;
})();
