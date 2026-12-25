// Run with "node tests/mobile.cjs". Generates all input locally without a camera.
'use strict';
const assert = require('node:assert/strict');
const sample = require('./silhouettes.cjs');
const mock = {
  drawImage(img,x,y,w,h){
    assert.equal(w,img.width);
    assert.equal(h,img.height);
    this.image=img;
  },
  getImageData(){ return this.image; }
};
global.document = {createElement(){return {getContext(){return mock;}};}};
global.window = {};
require('../src/hand-tracker.js');
const tracker = new window.HandTracker();
function start(base) {
  tracker.reset();
  for(let t=0;t<700;t+=100) assert.ok(tracker.update(base,t).calibrating);
  assert.equal(tracker.update(base,720).gesture,null);
}
let cases=0;
for (const [w,h] of [[152,203],[152,270],[202,152],[270,152]]) {
  for (const r of [12,17,23,29]) {
    for (const wrist of [-1.45,-.84,1.31]) {
      for (const shift of [0,8]) {
        const side = wrist<0 ? 1 : -1;
        const opt = {w,h,r,wrist,x:w*.5+side*r*.85,y:h*.5,faceX:w*.5-side*15,
          face:shift ? [184,133,112] : [201,143,119]};
        const base = sample({...opt,hand:'none',faceX:opt.faceX+shift,faceY:h*(shift ? .41 : .42)});
        const scene = {...opt,noise:shift?12:0,tone:shift?7:0};
        const description = JSON.stringify({w,h,r,wrist,shift});
        start(base);
        function frame(hand,i){
          return tracker.update(sample({...scene,hand,frame:i}),800+40*i);
        }
        // The wrist enters from the side, with the hand overlapping the face.
        // A transient open silhouette may not trigger a scatter command.
        assert.equal(frame('open',0).gesture,null,description);
        assert.equal(frame('open',1).gesture,null,description);
        assert.equal(frame('open',2).gesture,'open',description);
        assert.equal(frame('fist',3).gesture,null,description);
        for(let i=4;i<=6;i++) {
          const reading=frame('fist',i);
          assert.ok(reading.detected,description);
          assert.equal(reading.gesture,'fist',description);
        }
        assert.equal(frame('none',7).gesture,null,description);
        assert.ok(!frame('none',13).detected,description);
        // A fist must also work on its own, with no prior open hand.
        start(base);
        frame('fist',0);
        assert.equal(frame('fist',1).gesture,'fist',description);
        cases++;
      }
    }
  }
  const base=sample({w,h,hand:'none',faceX:w/2});
  start(base);
  for(let dx=0;dx<=36;dx+=4){
    const moved=sample({w,h,hand:'none',faceX:w/2+dx,noise:6,frame:dx});
    const result=tracker.update(moved,800+dx*40);
    assert.equal(result.gesture,null);
    assert.ok(!result.detected);
  }
}

// Duplicate timestamps, ambiguous poses, long gaps, rotation and recalibration.
const opts={w:152,h:203,showFace:false};
const base=sample({...opts,hand:'none'}),open=sample(opts),two=sample({...opts,hand:'two'});
start(base);
for(let i=0;i<5;i++) assert.equal(tracker.update(open,800).gesture,null);
assert.equal(tracker.update(open,880).gesture,'open');
assert.equal(tracker.update(open,1300).gesture,null);
assert.equal(tracker.update(open,1340).gesture,null);
assert.equal(tracker.update(open,1380).gesture,'open');
for(let t=1420;t<2020;t+=40) assert.equal(tracker.update(two,t).gesture,null);
const rotated=tracker.update(sample({w:203,h:152,hand:'none'}),2060);
assert.ok(rotated.calibrating && !rotated.detected && !rotated.gesture);
tracker.clear();
assert.ok(tracker.bg.every(n=>!n));
assert.ok(tracker.calibrating && !tracker.locked && !tracker.gesture);
console.log('Passed',cases,'mobile gesture sequences, face movement, confirmation and reset checks.');
