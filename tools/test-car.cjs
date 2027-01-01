// Run actual player handlers without Android, network or music credentials.
const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const src = fs.readFileSync('android_app/assets/www/app.js', 'utf8');
for (const [,file] of fs.readFileSync('android_app/assets/www/index.html','utf8').matchAll(/<script src="([\w.-]+\.js)"/g)) {
  new vm.Script(fs.readFileSync('android_app/assets/www/'+file,'utf8'),{filename:file});
}
function section(from,to) {
  const i=src.indexOf(from), j=src.indexOf(to,i);
  assert.ok(i>=0 && j>i,from);
  return src.slice(i,j);
}
let attempts=0, playing=false, like, heart, rating, finish, rows, selected, wave=0, resumed=0;
const player={ pause(){playing=false}, play(){
  if (++attempts===1) return Promise.reject({name:'AbortError'});
  playing=true;
}};
const state={token:'mock', currentTrack:{id:1,title:'A'},queueIndex:0,
  queue:[{id:1,title:'A'},{id:2,title:'B'},{id:2,title:'B'}],
  likedTrackIds:new Set(['2']), tracks:[{id:2}],
  ratings:{token:'mock',ids:new Set(['1']),retryAt:Infinity}};
const window={AndroidBridge:{updateMedia(){},updateQueue(json){rows=JSON.parse(json)},
  updateMediaWithLike(...args){rating=args.at(-1)}}};
const noop=()=>{};
const env={state,window,activePlayer:player, playerA:player,playerB:player,
  clearNoisyAutoResume:noop,resetCrossfadeState:noop,updatePlayButtons:noop,
  playbackRequestId:1, setTimeout, console:{error:noop,warn:noop},
  dom:{btnLike:{addEventListener(_,fn){like=fn}}}, PLACEHOLDER_COVER:'x',
  YandexClient:{like(){return new Promise(r=>finish=r)},search:async()=>({tracks:[{id:9}]})},
  renderTracks:noop, showToast:noop, animatePlayerLikeFeedback:noop,
  syncPlayerLikeButton(v){heart=v},playQueueTrack(t){selected=t},
  handlePlayToggle(){resumed++},startVibe(){wave++}
};
vm.runInNewContext([
  section('function formatArtistName(', '\n}')+'\n}',
  section('async function safeStartPlayback(', '\n}')+'\n}',
  section('function nativeRatings()', 'window.handleMediaAction ='),
  section('window.handleMediaAction =', '\n};')+'\n};',
  section("dom.btnLike.addEventListener('click'", '\n  });')+'\n  });'
].join('\n'),env);
(async()=>{
  const send=window.handleMediaAction;
  const task=like({stopPropagation:noop});
  assert.equal(rating,'unlike:1|dislike:1');
  state.currentTrack={id:2,title:'B'}; heart=true;
  finish({success:false});await task;
  assert.equal(heart,true);
  assert.equal(rating,'unlike:2|dislike:2');
  assert.equal(rows.length,3);
  assert.notEqual(rows[1][0],rows[2][0]);
  const stale=rows[1][0];
  send('queue:'+rows[2][0]);
  assert.equal(state.queueIndex,2);
  assert.equal(selected,state.queue[2]);
  state.queue[1]={id:7};send('queue:'+stale);
  assert.equal(state.queueIndex,2);
  const retry=env.safeStartPlayback(player,1);
  setTimeout(()=>send('pause'),20);
  await retry;
  assert.equal(playing,false);
  assert.equal(attempts,1);
  state.restoringStream=Promise.resolve();
  await send('play');assert.equal(resumed,1);
  state.currentTrack=null;await send('play');assert.equal(wave,1);
  await send('search:test');assert.equal(selected.id,9);
  await testFlac();
  await testLikeCache();
  console.log('Player regression tests passed');
})().catch(err=>{console.error(err); process.exitCode=1});

async function testFlac(){
  const calls=[],loads=[];
  let ahead=1,guest=false,quality='1000';
  const next={id:7,title:'Next'};
  const context=vm.createContext({
    console, window:{AndroidBridge:{getDownloadedTrackUrl:n=>n==='ok.flac'?'file:ok':''},isLibertyJamGuest:()=>guest},
    localStorage:{getItem:k=>k==='ym_audio_quality'?quality:JSON.stringify([
      {id:5,fileName:'ok.flac',codec:'flac'},{id:6,fileName:'missing.flac',codec:'flac'}])},
    DOWNLOADED_TRACKS_KEY:'tracks',FckCatalog:{audioFor:()=>null,image:x=>x},PLACEHOLDER_COVER:'empty',
    YandexClient:{getStreamUrl:async(id,t,q)=>{calls.push([id,q]);return {streamUrl:'https://mock/'+id}}},
    state:{token:'test',queue:[{},next],queueIndex:0},getNextTrack:()=>next,extendArtistPlayback:async()=>{},
    isCrossfading:false,playbackRequestId:1,preloadPlayer:{load(){loads.push(this.src)}},
    activePlayer:{duration:210,currentTime:0,buffered:{length:1,start:()=>0,end:()=>ahead}}
  });
  vm.runInContext(section('const streamCacheTimes =','// Ordered inserts')+
    section('let preloadTimer =','// --- Crossfade Transition Engine'),context);
  assert.equal((await context.fetchTrackStream(5)).streamUrl,'file:ok');
  assert.equal(calls.length,0);
  await Promise.all([context.fetchTrackStream(6),context.fetchTrackStream(6)]);
  assert.deepEqual(calls,[['6','1000']]);
  await context.preloadNextTrack();
  assert.equal(loads.length,0);
  ahead=6;guest=true;context.startBufferedFlac();
  assert.equal(loads.length,0);
  guest=false;next.id=8;await context.preloadNextTrack();
  assert.deepEqual(loads,['https://mock/8']);
  quality='320';await context.fetchTrackStream(8);
  assert.deepEqual(calls.at(-1),['8','320']);
  console.log('FLAC local, missing file, shared request, buffer and guest tests passed');
}

async function testLikeCache(){
  const downloads=[],requests=[];
  let enabled='0',saved='[]';
  const context=vm.createContext({
    URL,console,state:{token:'account',tracks:[{id:2,title:'Title',artists:'Artist'}],likedTrackIds:new Set(['2'])},
    localStorage:{getItem:k=>k==='lp_cacheLikes'?enabled:k==='ym_audio_quality'?'1000':saved},
    playbackQuality:()=> '1000',window:{AndroidBridge:{downloadTrack(...args){downloads.push(args);return true},getDownloadedTrackUrl:()=> 'file:ok'}},
    YandexClient:{async getDownloadInfo(id,token,q){requests.push(q);return {url:'https://mock.invalid/file',codec:'flac'}}},
    PLACEHOLDER_COVER:'-',FckCatalog:{image:()=>''},ylog:noop,ylogError:noop,getTrackAlbum:noop,getTrackArtistId:noop,
    showToast:msg=>assert.fail(msg)
  });
  vm.runInContext(section('async function cacheConfirmedLike','function setDownloadButtonsProgress')+
    section('function buildDownloadFileName','async function downloadTrackToDevice'),context);
  const save=()=>context.cacheConfirmedLike('2','account');
  await save();assert.equal(requests.length,0);
  enabled=null;await context.cacheConfirmedLike('2','different');assert.equal(requests.length,0);
  saved=JSON.stringify([{id:2,toCache:true,codec:'flac',fileName:'ok.flac'}]);
  await save();assert.equal(requests.length,0);
  saved='[]';const pending=save();context.state.likedTrackIds.clear();await pending;
  assert.equal(downloads.length,0);
  context.state.likedTrackIds.add('2');await Promise.all([save(),save()]);
  assert.deepEqual(requests,['lossless','lossless']);
  assert.equal(downloads.length,1);assert.equal(downloads[0][3],true);
  assert.match(downloads[0][1],/\[cache\]\.flac$/);
  console.log('Like cache default-on and opt-out, cancellation, FLAC and duplicate prevention passed');
}
