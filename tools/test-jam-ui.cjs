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
Object.assign(window,{sent:[],playerA:{muted:false},playerB:{muted:false},state:{token:'fake',queue:[],queueIndex:0,currentTrack:{title:'Тест',artists:'Автор'}},formatArtistName:v=>v,clearNoisyAutoResume(){},playPrev(){sent.push('prev')},handleMediaAction(cmd){sent.push(cmd)},YandexClient:{getHeaders:()=>({}),search:async()=>({tracks:[{id:123,title:'Music',artists:'Artist'}]})},yandexFetch:async()=>({ok:true,json:async()=>({result:[{id:123,title:'Music',artists:'Artist'}]})}),enqueuePlayback:([t])=>state.queue.push(t),LibertyJam:{leave(){},start(code){ymJamEvent(code?'guest':'host',code?'{"now":["Music","Artist"],"playing":true,"queue":[["ABC","DEF"]]}':'YM1-'+'a'.repeat(27))},publish(s){window.data=JSON.parse(s)},send(cmd){sent.push(cmd);return true}}})
});
await p.addScriptTag({path:'android_app/assets/www/jam.js'});
for (const [width,height] of [[320,680],[800,390],[360,720]]) {
  await p.setViewportSize({width,height});
  const jam=await p.locator('#player-jam').boundingBox();
  const menu=await p.locator('#btn-track-menu').boundingBox();
  assert.ok(jam && menu && jam.x>=0 && jam.x+jam.width<=menu.x && menu.x+menu.width<=width);
}
await p.click('#player-jam');await p.click('#jam-create');
await p.evaluate(()=>{ymJamEvent('command','add:123:abcdef');ymJamEvent('command','next');ymJamEvent('command','pause');ymJamEvent('command','play');ymJamEvent('command','prev');ymJamEvent('command','delete');});
assert.deepEqual(await p.evaluate(()=>sent),['next','pause','play','prev']);
assert.equal(await p.evaluate(()=>state.queue[0].id),123);
await p.click('#jam-leave');
await p.fill('#jam-join input','YM1-'+'a'.repeat(27));await p.click('#jam-join button');
assert.equal(await p.evaluate(()=>playerA.muted&&playerB.muted),true);
assert.equal(await p.innerText('#jam-track'),'Music');
await p.click('#jam-toggle');await p.click('[data-command=next]');
await p.fill('#jam-find input','song');await p.click('#jam-find button');await p.click('#jam-results button');
assert.match(await p.evaluate(()=>sent.at(-1)),/^add:123:/);
assert.deepEqual(await p.evaluate(()=>sent.slice(-3,-1)),['pause','next']);
assert.equal(await p.evaluate(()=>document.querySelector('#jam').scrollWidth<=document.querySelector('#jam').clientWidth),true);
await p.click('#jam-leave');assert.equal(await p.evaluate(()=>playerA.muted||playerB.muted),false);
assert.deepEqual(errors,[]);console.log('Jam UI tests passed')
}finally{await browser.close()}})().catch(e=>{console.error(e);process.exitCode=1});