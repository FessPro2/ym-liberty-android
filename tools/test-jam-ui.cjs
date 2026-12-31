const {chromium}=require('playwright-core'),fs=require('fs'),assert=require('node:assert/strict');
(async()=>{
const browser=await chromium.launch({channel:'chrome'});
try {
const p=await browser.newPage({viewport:{width:360,height:720}});
const errors=[];p.on('pageerror',err=>errors.push(err.message));
const dialog=fs.readFileSync('android_app/assets/www/index.html','utf8').match(/<dialog id="jam"[^]*?<\/dialog>/)[0];
const header=fs.readFileSync('android_app/assets/www/index.html','utf8').match(/<div class="full-player-header player-top">[^]*?(?=<div class="full-cover-container)/)[0];
await p.setContent('<div id="full-player" class="player-view" style="position:static;transform:none;display:block;visibility:visible;opacity:1;pointer-events:auto;width:100%">'+header+'</div>'+dialog);
await p.addStyleTag({path:'android_app/assets/www/app.css'});
await p.addStyleTag({path:'android_app/assets/www/jam.css'});
await p.evaluate(()=>{
Object.assign(window,{sent:[],activePlayer:{paused:true,currentTime:0,duration:200,readyState:1,pause(){this.paused=true},play(){this.paused=false;return Promise.resolve()},load(){},addEventListener(){}},
lastAudioSampleTime:0,fetchTrackStream:async id=>({streamUrl:'local:'+id}),getTrackArtistId(){},PLACEHOLDER_COVER:'placeholder',
updateTrackUI(t){state.currentTrack=t},applyResolvedAudioSource(){},playerA:{muted:false},playerB:{muted:false},state:{token:'fake',queue:[],queueIndex:0,currentTrack:{title:'Тест',artists:'Автор'}},formatArtistName:v=>v,clearNoisyAutoResume(){},playPrev(){sent.push('prev')},handleMediaAction(cmd){sent.push(cmd)},YandexClient:{getHeaders:()=>({}),search:async()=>({tracks:[{id:123,title:'Music',artists:'Artist'}]})},yandexFetch:async()=>({ok:true,json:async()=>({result:[{id:123,title:'Music',artists:'Artist'}]})}),FckCatalog:{image:()=>'',present:t=>({...t})},isCrossfading:false,preloadPlayer:{pause(){},removeAttribute(){}},
renderQueuePanel(){},syncNativeMedia(){},savePlaybackState(){},showToast(){},resetCrossfadeState(){},isNavigating:false,playbackRequestId:0,playQueueTrack(t){window.played=t.id},LibertyJam:{discover(){for(let i=0;i<2;i++)ymJamEvent('found','YM1-'+'a'.repeat(27)+' 192.168.1.5 Phone')},leave(){},start(code){ymJamEvent(code?'guest':'host',code?'{"id":"456","position":27000,"duration":200000,"now":["Music","Artist"],"playing":true,"queue":[["ABC","DEF"]]}':'YM1-'+'a'.repeat(27))},publish(s){window.data=JSON.parse(s)},send(cmd){sent.push(cmd);return true}}})
});
const app=fs.readFileSync('android_app/assets/www/app.js','utf8');
for(const name of ['nextPriorityIndex','enqueuePlayback','getNextTrack','playNext']){
  const start=app.indexOf((name==='playNext'?'async ':'')+'function '+name+'(');
  assert.ok(start>=0);
  await p.addScriptTag({content:app.slice(start,app.indexOf('\n}',start)+2)});
}
await p.evaluate(()=>{
  state.queue=Array.from({length:50},(_,id)=>({id:id+1,title:'Song '+id}));
  state.queueIndex=4;
  state.currentTrack=state.queue[4];
  state.isShuffle=true;
  state.nextShuffleIndex=22;
});
await p.addScriptTag({path:'android_app/assets/www/jam.js'});
for (const [width,height] of [[320,680],[800,390],[360,720]]) {
  await p.setViewportSize({width,height});
  const jam=await p.locator('#player-jam').boundingBox();
  const menu=await p.locator('#btn-track-menu').boundingBox();
  assert.ok(jam && menu && jam.x>=0 && jam.x+jam.width<=menu.x && menu.x+menu.width<=width);
}
await p.click('#player-jam');await p.click('#jam-create');
await p.fill('#jam-find input','song');await p.click('#jam-find button');await p.click('#jam-results button');
assert.deepEqual(await p.evaluate(()=>[state.queue.length,state.queueIndex,getNextTrack().id,data.queue[0][0],state.queue[6].id]),[51,4,123,'Music',6]);
await p.evaluate(()=>{
  window.yandexFetch=async()=>({ok:true,json:async()=>({result:[{id:456,title:'Guest',artists:'Artist'}]})});
  ymJamEvent('command','add:456:abcdef');ymJamEvent('command','next');ymJamEvent('command','pause');ymJamEvent('command','play');ymJamEvent('command','prev');ymJamEvent('command','delete');});
assert.deepEqual(await p.evaluate(()=>sent),['next','pause','play','prev']);
await p.waitForFunction(()=>data.receipts.some(([id,ok])=>id==='abcdef'&&ok));
assert.deepEqual(await p.evaluate(()=>[getNextTrack().id,data.queue[0][0],state.queue[6].id]),[456,'Guest',123]);
await p.evaluate(()=>playNext());
assert.deepEqual(await p.evaluate(()=>[played,state.queueIndex,getNextTrack().id]),[456,5,123]);
await p.click('#jam-leave');
assert.equal(await p.locator('#jam-rooms button').count(),1);
assert.equal(await p.locator('#jam-rooms span').innerText(),'Phone · 192.168.1.5');
await p.click('#jam-rooms button');
await p.waitForFunction(()=>activePlayer.src==='local:456'&&!activePlayer.paused,{},{timeout:4000});
assert.ok(await p.evaluate(()=>Math.abs(activePlayer.currentTime-27)<0.6));
await p.evaluate(()=>{
  window.snapshot=(id,playing,position)=>ymJamEvent('guest',JSON.stringify({id,playing,position,duration:200000,now:['Music','Artist']}));
  snapshot('456',false,49000);
});
assert.deepEqual(await p.evaluate(()=>[activePlayer.paused,activePlayer.currentTime]),[true,49]);
await p.evaluate(()=>{
  window.fetchTrackStream=id=>id==='457'?new Promise(r=>window.finishOld=r):Promise.resolve({streamUrl:'local:'+id});
  window.yandexFetch=async(_,opts)=>({ok:true,json:async()=>({result:[{id:opts.body.split('=')[1],title:'Music',artists:'Artist'}]})});
  snapshot('457',true,0);snapshot('458',true,7000);
  finishOld({streamUrl:'stale'});
});
await p.waitForFunction(()=>activePlayer.src==='local:458'&&!activePlayer.paused,{},{timeout:4000});
await p.evaluate(()=>{jamControl('play_pause');jamControl('seek:21000');playNext()});
assert.deepEqual(await p.evaluate(()=>sent.slice(-3)),['pause','seek:21000','next']);
assert.equal(await p.innerText('#jam-track'),'Music');
await p.click('#jam-toggle');await p.click('[data-command=next]');
await p.fill('#jam-find input','song');await p.click('#jam-find button');await p.click('#jam-results button');
assert.match(await p.evaluate(()=>sent.at(-1)),/^add:123:/);
assert.deepEqual(await p.evaluate(()=>sent.slice(-3,-1)),['pause','next']);
assert.equal(await p.evaluate(()=>document.querySelector('#jam').scrollWidth<=document.querySelector('#jam').clientWidth),true);
await p.click('#jam-leave');assert.equal(await p.evaluate(()=>playerA.muted||playerB.muted),false);
assert.deepEqual(errors,[]);console.log('Jam UI tests passed')
}finally{await browser.close()}})().catch(e=>{console.error(e);process.exitCode=1});