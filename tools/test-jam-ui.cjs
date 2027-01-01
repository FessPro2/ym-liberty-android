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
Object.assign(window,{sent:[],streams:0,updatePlayButtons(){},updateProgress(){},activePlayer:{paused:true,currentTime:0,duration:200,readyState:1,pause(){this.paused=true},play(){this.paused=false;return Promise.resolve()},load(){},addEventListener(){}},
lastAudioSampleTime:0,fetchTrackStream:async id=>{streams++;return {streamUrl:'local:'+id}},getTrackArtistId(){},PLACEHOLDER_COVER:'placeholder',
updateTrackUI(t){state.currentTrack=t},applyResolvedAudioSource(){},playerA:{muted:false,pause(){this.paused=true},removeAttribute(){},load(){}},playerB:{muted:false,pause(){this.paused=true},removeAttribute(){},load(){}},state:{token:'fake',queue:[],queueIndex:0,currentTrack:{title:'Тест',artists:'Автор'}},formatArtistName:v=>v,clearNoisyAutoResume(){},playPrev(){sent.push('prev')},handleMediaAction(cmd){sent.push(cmd)},YandexClient:{getHeaders:()=>({}),search:async()=>({tracks:[{id:123,title:'Music',artists:'Artist'}]})},yandexFetch:async()=>({ok:true,json:async()=>({result:[{id:123,title:'Music',artists:'Artist'}]})}),FckCatalog:{image:()=>'',present:t=>({...t})},isCrossfading:false,preloadPlayer:{pause(){},removeAttribute(){}},
renderQueuePanel(){},syncNativeMedia(){},savePlaybackState(){},showToast(){},resetCrossfadeState(){},isNavigating:false,playbackRequestId:0,playQueueTrack(t){window.played=t.id},LibertyJam:{discover(){for(let i=0;i<2;i++)ymJamEvent('found','YM1-'+'a'.repeat(27)+' 192.168.1.5 Phone')},leave(){},start(code){ymJamEvent(code?'guest':'host',code?'{"id":"456","position":27000,"duration":200000,"now":["Music","Artist"],"playing":true,"queue":[["ABC","DEF","8877"]]}':'YM1-'+'a'.repeat(27))},publish(s){window.data=JSON.parse(s)},send(cmd){sent.push(cmd);return true}}})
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
await p.addScriptTag({content:app.slice(app.indexOf('const queueArtCache ='),app.indexOf('function renderQueuePanel()'))});
await p.addScriptTag({path:'android_app/assets/www/jam.js'});
for (const [width,height] of [[320,680],[800,390],[360,720]]) {
  await p.setViewportSize({width,height});
  const jam=await p.locator('#player-jam').boundingBox();
  const menu=await p.locator('#btn-track-menu').boundingBox();
  assert.ok(jam && menu && jam.x>=0 && jam.x+jam.width<=menu.x && menu.x+menu.width<=width);
}
await p.click('#player-jam');await p.click('#jam-create');
await p.evaluate(()=>ymJamEvent('count','192.168.1.3, 192.168.1.4'));
assert.equal(await p.locator('#jam-devices div').count(),3);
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
await p.evaluate(()=>{
  FckCatalog.image=t=>t?.coverUri||'';
  window.yandexFetch=async(_,o)=>({ok:true,json:async()=>({result:[{id:o.body.split('=')[1],title:'Guest',albums:[{coverUri:'data:image/svg+xml,%3Csvg%20xmlns=%22http://www.w3.org/2000/svg%22/%3E'}]}]})});
});
await p.click('#jam-rooms button');
await p.waitForFunction(()=>document.querySelector('#jam-list img')?.src.startsWith('data:image/'),{},{timeout:4000});
await p.click('#jam-list .jam-jump');
assert.equal(await p.evaluate(()=>sent.at(-1)),'select:8877');
assert.deepEqual(await p.evaluate(()=>[playerA.muted,playerB.muted,playerA.paused,playerB.paused,jamRemote().position]),[true,true,true,true,27000]);
await p.evaluate(()=>{
  window.snapshot=(id,playing,position)=>ymJamEvent('guest',JSON.stringify({id,playing,position,duration:200000,now:['Music','Artist']}));
  snapshot('456',false,49000);
});
assert.deepEqual(await p.evaluate(()=>[jamRemote().playing,jamRemote().position]),[false,49000]);
await p.evaluate(()=>{snapshot('457',true,0);snapshot('458',true,7000);});
assert.deepEqual(await p.evaluate(()=>[streams,activePlayer.paused,state.currentTrack.id,jamRemote().position]),[0,true,'458',7000]);
await p.evaluate(()=>{jamControl('play_pause');jamControl('seek:21000');playNext()});
assert.deepEqual(await p.evaluate(()=>sent.slice(-3)),['pause','seek:21000','next']);
assert.equal(await p.innerText('#jam-track'),'Music');
await p.click('#jam-toggle');await p.click('[data-command=next]');
await p.fill('#jam-find input','song');await p.click('#jam-find button');await p.click('#jam-results button');
assert.match(await p.evaluate(()=>sent.at(-1)),/^add:123:/);
assert.deepEqual(await p.evaluate(()=>sent.slice(-3,-1)),['pause','next']);
assert.equal(await p.evaluate(()=>document.querySelector('#jam').scrollWidth<=document.querySelector('#jam').clientWidth),true);
await p.evaluate(()=>{
  Object.assign(window,{dom:{fullLyricsLines:document.createElement('div')},lyricsUserScrolledAt:0,
    LYRICS_AUTOSCROLL_PAUSE_MS:5000,updateMediaSessionPosition(){},lastAudioSampleTime:0});
  document.querySelector('#jam').appendChild(dom.fullLyricsLines);
  Object.assign(state,{lyricsOpen:true,lyricsTrackId:'458',lyricsLines:[
    {time:0,text:'start'},{time:12.375,text:'middle'},{time:null,text:'plain'},{meta:'verse'}]});
});
for (const name of ['formatTime','renderLyrics','updateLyricsHighlight','handleMediaSeek']) {
  const start=app.indexOf(name==='handleMediaSeek'?'window.handleMediaSeek = function':'function '+name+'(');
  assert.ok(start>=0);
  await p.addScriptTag({content:app.slice(start,app.indexOf('\n}',start)+2)});
}
await p.evaluate(()=>renderLyrics());
assert.equal(await p.locator('button.lyric-line').count(),2);
await p.click('button.lyric-line[data-index="1"]');
assert.deepEqual(await p.evaluate(()=>[sent.at(-1),streams,activePlayer.paused]),['seek:12375',0,true]);
await p.click('#jam-leave');assert.equal(await p.evaluate(()=>playerA.muted||playerB.muted),false);
assert.deepEqual(await p.evaluate(()=>{
  const lines=dom.fullLyricsLines.querySelectorAll('button');
  lines[1].click();
  const result=[activePlayer.currentTime,state.lyricsActiveIndex,activePlayer.paused];
  lines[0].click();
  result.push(activePlayer.currentTime,state.lyricsActiveIndex);
  state.currentTrack={id:'999'};
  lines[1].click();
  return [...result,activePlayer.currentTime];
}),[12.375,1,true,0,0,0]);
await p.evaluate(()=>{
  window.actions=[];
  Object.assign(LibertyJam,{
    discover(){
      actions.push('scan');
      ymJamEvent('found','BT-A1B2-130 Bluetooth-A1B2 Джем A1B2');
      ymJamEvent('found','YM1-'+'a'.repeat(27)+' 192.168.1.5 Phone #A1B2');
    },
    start(code){
      actions.push(code);
      if(!code){ymJamEvent('host','Phone');ymJamEvent('btHost','Bluetooth · Джем A1B2');}
      else ymJamEvent('error','guest');
    },
    radio(code){
      actions.push(code);
      if(code==='scan')ymJamEvent('found','BT-A1B2-130 Bluetooth-A1B2 Джем A1B2');
      else if(!code)ymJamEvent('host','Bluetooth · Джем A1B2');
      else ymJamEvent('guest',JSON.stringify({id:'458',position:1,duration:32000,playing:true,now:['Song','Artist'],queue:[]}));
    },answer(id,ok){actions.push([id,ok])},removeGuest(id){actions.push(id)}
  });
  state.queue=[{id:1,title:'One'},{id:2,title:'Two'},{id:3,title:'Three'}];
  state.queueIndex=0;

});
await p.click('#jam-refresh');
assert.equal(await p.locator('#jam-rooms button').count(),1);
await p.click('#jam-create');
await p.evaluate(()=>ymJamEvent('request','BT1 Guest Phone'));
await p.click('#jam-requests .accent');
await p.evaluate(()=>ymJamEvent('count','BT1'));
await p.click('#jam-members');
await p.click('#jam-devices button');
await p.evaluate(()=>{
  ymJamEvent('profile','BT1 Guest');
  ymJamEvent('command','BT1 del:0:2');
  if(state.queue.length!==3)throw Error('Guest permissions');
  ymJamEvent('command','BT1 vote:1:3');
  if(state.queue[1].id!==3)throw Error('Vote');
  ymJamEvent('command','move:1:2:0');
});
await p.click('#jam-list .jam-up');
assert.deepEqual(await p.evaluate(()=>state.queue.map(t=>t.id)),[1,3,2]);
await p.evaluate(()=>ymJamEvent('command','up:1:3'));
assert.deepEqual(await p.evaluate(()=>state.queue.map(t=>t.id)),[1,3,2]);
assert.deepEqual(await p.evaluate(()=>actions),['scan','',['BT1',true],'BT1']);
await p.click('#jam-leave');
await p.click('#jam-rooms button');
assert.deepEqual(await p.evaluate(()=>[actions.at(-1),playerA.muted,playerB.muted,streams]),['BT-A1B2-130',true,true,0]);
await p.evaluate(()=>ymJamEvent('btError','guest'));
assert.equal(await p.evaluate(()=>playerA.muted||playerB.muted),false);
await p.evaluate(()=>{carJam('jam:start');carJam('jam:yes:BT2');carJam('jam:end')});
assert.deepEqual(await p.evaluate(()=>actions.slice(-3)),['',['BT2',true],'scan']);
assert.deepEqual(await p.evaluate(()=>actions.slice(5,8)),['YM1-'+'a'.repeat(27),'scan','BT-A1B2-130']);
await p.evaluate(()=>{
  LibertyJam.start=()=>ymJamEvent('error','removed');
  LibertyJam.discover();
});
await p.click('#jam-rooms button');
assert.match(await p.innerText('#jam-status'),/отключил/);
await p.evaluate(()=>{
  LibertyJam.start=()=>{ymJamEvent('error','wifi');ymJamEvent('btHost','Bluetooth · Джем A1B2')};
  carJam('jam:start');
});
assert.match(await p.innerText('#jam-status'),/Bluetooth/);
await p.evaluate(()=>carJam('jam:end'));
await p.evaluate(()=>{
  LibertyJam.start=()=>{ymJamEvent('btError','off');ymJamEvent('host','Phone')};
  carJam('jam:start');
});
assert.equal(await p.locator('#jam-live').isVisible(),true);
await p.evaluate(()=>{
  carJam('jam:end');
  LibertyJam.watchWifi=()=>{};
  LibertyJam.discover=()=>{
    ymJamEvent('btError','off');
    ymJamEvent('found','YM1-'+'a'.repeat(27)+' 192.168.1.5 Phone #A1B2');
  };
  LibertyJam.start=code=>{actions.push(code);ymJamEvent('guest',JSON.stringify({id:'458',position:1,duration:32000,playing:true,now:['Song','Artist'],queue:[]}))};
  LibertyJam.discover();
});
await p.click('#jam-rooms button');
assert.deepEqual(await p.evaluate(()=>{
  const n=actions.length;
  ymJamEvent('error','network');
  return [actions.length-n,isLibertyJamGuest(),playerA.muted,playerB.muted,streams];
}),[1,true,true,true,0]);
assert.deepEqual(errors,[]);console.log('Jam UI tests passed')
}finally{await browser.close()}})().catch(e=>{console.error(e);process.exitCode=1});