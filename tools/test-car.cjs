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
  console.log('Player regression tests passed');
})().catch(err=>{console.error(err); process.exitCode=1});
