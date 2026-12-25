// Synthetic frames for camera-independent integration tests.
// In the browser: drawSyntheticHand({hand:'none'|'open'|'fist'}, canvas).
// In Node: node work/test-hand.cjs
(() => {
const W=202,H=152;
function drawSyntheticHand({x=53,y=78,r=15,hand='open',skin=[204,131,99],bg=[178,190,206],faceX=109,forearm=true}={},canvas){
 const data=new Uint8ClampedArray(4*W*H);
 function ellipse(cx,cy,rx,ry,ang,c=skin){
   for(let py=0;py<H;py++)for(let px=0;px<W;px++){
     const u=(px-cx)*Math.cos(ang)+(py-cy)*Math.sin(ang),v=(py-cy)*Math.cos(ang)-(px-cx)*Math.sin(ang);
     if(u*u/(rx*rx)+v*v/(ry*ry)<1) data.set([...c,255],4*(py*W+px));
   }
 }
 for(let i=0;i<data.length;i+=4)data.set([...bg,255],i);
 ellipse(faceX,64,21,28,0);
 if(hand!=='none'){
   if(forearm)ellipse(x,y+3.35*r,.77*r,3.2*r,0);
   if(hand==='open'||hand==='flat'){
     let angle=hand==='flat'?[0,0,0,0]:[-.43,-.13,.17,.46];
     for(let i=0;i<4;i++){
       const a=angle[i],l=[1.2,1.3,1.15,1][i],cx=(i-1.5)*.47+.14;
       ellipse(x+r*(cx+Math.sin(a)*.8),y-r*(.7+Math.cos(a)*.8),r*.235,r*l,a);
     }
     ellipse(x-r*1.2,y-r*.24,r*.31,r*1.08,-1.02);
     ellipse(x,y,r,r*1.13,0);
   }else{
     ellipse(x,y,r*1.14,r*.99,0);
     ellipse(x-r*.84,y+r*.085,r*.34,r*.78,-.03);
   }
 }
 if(canvas) {
   canvas.width=W;
   canvas.height=H;
   canvas.getContext('2d').putImageData(new ImageData(data,W,H),0,0);
   return canvas;
 }
 return {width:W,height:H,data};
}

if (typeof window !== 'undefined') window.drawSyntheticHand = drawSyntheticHand;
if (typeof module !== 'undefined') module.exports = drawSyntheticHand;
if (typeof require === 'function' && require.main === module) {
  const assert = require('node:assert/strict');
  const mock = {drawImage(source){this.image=source;}, getImageData(){return this.image;}};
  global.document = {createElement(){return {getContext(){return mock;}};}};
  global.window = {};
  require('../src/hand-tracker.js');
  const tracker = new window.HandTracker();
  const empty = drawSyntheticHand({hand:'none'});
  function run(opts) {
    tracker.reset();
    const base = drawSyntheticHand({...opts, faceX:109, hand:'none'});
    const posed = drawSyntheticHand(opts);
    for(let i=0;i<16;i++) assert.ok(tracker.update(base,i*40).calibrating);
    tracker.update(posed,770);
    return tracker.update(posed,810);
  }
  for (const r of [6,8,12,16,20,24,28]) {
    for(const hand of ['open','fist']) {
      const reading = run({r,hand});
      assert.ok(reading.detected, JSON.stringify({r,hand,reading}));
      assert.ok(Math.abs(reading.x - 53/W) < 0.04);
      assert.ok(Math.abs(reading.y - 78/H) < 0.06);
      assert.ok(hand === 'open' ? reading.openness > 0.76 : reading.openness < 0.24);
    }
  }
  for(const faceX of [109,111,115,119,124,130,140,145])
    assert.ok(!run({hand:'none',faceX}).detected);
  for(const bg of [[178,190,206],[60,60,70],[220,221,222]]) {
    for(const skin of [[242,215,191],[170,113,91],[78,41,31]])
      assert.ok(run({hand:'open',bg,skin}).openness>0.76);
  }
  run({hand:'open'});
  let current;
  for(let i=0;i<10;i++) current=tracker.update(drawSyntheticHand({hand:'fist',x:54+i}),850+i*40);
  assert.ok(current.detected && current.openness<0.1 && current.x>0.29);
  assert.ok(!tracker.update(empty,1500).detected);
  console.log('Passed hand-pose, position, face rejection, color, smoothing and release tests.');
}
})();
