(() => {
  const bridge=window.LibertyJam;
  if(!bridge?.page)return;
  const lists=new Map();
  let epoch=0,lastConnect=0;
  const text=v=>String(v||'').slice(0,100);
  const option=k=>localStorage.getItem('lp_'+k)==='1';
  for(const name of ['autoJam','autoResume']){
    const el=document.getElementById('lp_'+name);
    el.checked=option(name);
    el.onchange=()=>localStorage.setItem(el.id,el.checked?'1':'0');
  }
  const bind=document.getElementById('lp-bind');
  const label=()=>bind.textContent=localStorage.getItem('lp_speaker')?'Забыть · '+localStorage.getItem('lp_speaker'):'Запомнить подключённую магнитолу';
  label();
  bind.onclick=()=>{
    if(localStorage.getItem('lp_speaker'))localStorage.removeItem('lp_speaker');
    else if(bridge.speaker())localStorage.setItem('lp_speaker',bridge.speaker());
    else return showToast('Сначала подключите Bluetooth-аудио');
    label();
  };
  document.getElementById('lp-forget').onclick=()=>{bridge.forget();showToast('Доверенные устройства удалены')};
  const refresh=window.carRefresh=()=>{epoch++;lists.clear();bridge.refreshLibrary()};
  async function rows(group){
    if(lists.has(group))return lists.get(group);
    const token=state.token;
    let items;
    if(group==='recent')items=readHomeRecentTracks();
    else if(group==='offline')items=getDownloadedTrackRegistry().filter(t=>t.id && t.fileName);
    else if(!token)items=[];
    else if(group==='liked')items=state.tracks||[];
    else if(group==='lists')items=(await YandexClient.getPlaylists(token)).playlists||[];
    else if(/^p_[0-9]+_[0-9]+$/.test(group)){
      const [,uid,kind]=group.split('_');
      items=(await YandexClient.getPlaylist(kind,token,uid)).tracks||[];
    }else return [];
    if(token!==state.token)return [];
    return items;
  }
  async function buildPage(key){
    const [,group,page='0']=key.split(':'),offset=Number(page)*40,version=epoch;
    try{
      const data=await rows(group);
      if(version!==epoch)return;
      lists.set(group,data);
      const part=data.slice(offset,offset+40).map((t,i)=>group==='lists'?
        ['lib:p_'+t.uid+'_'+t.kind,text(t.title),String(t.trackCount||0)+' тр.']:
        ['car:track:'+version+':'+group+':'+(offset+i),text(t.title),text(formatArtistName(t.artists||t.artist||''))]);
      if(offset+40<data.length)part.push(['lib:'+group+':'+(Number(page)+1),'Дальше →',(offset+41)+' из '+data.length]);
      if(!part.length)part.push(['car:refresh','Пока пусто','Нажмите, чтобы обновить']);
      bridge.page(key,JSON.stringify(part));
    }catch(_){if(version===epoch)bridge.page(key,JSON.stringify([['car:refresh','Повторить загрузку','Проверьте интернет']]))}
  }
  function connect(){
    if(Date.now()-lastConnect<4000)return;
    lastConnect=Date.now();
    if(option('autoJam') && state.token)window.carJam?.('jam:start');
    if(option('autoResume') && !state.isPlaying && !window.isLibertyJamGuest?.())playFromCar();
  }
  window.carSpeaker=()=>{
    const saved=localStorage.getItem('lp_speaker');
    if(saved && saved===bridge.speaker())connect();
  };
  window.libCar=async key=>{
    if(key==='connected')return connect();
    if(key.startsWith('lib:'))return buildPage(key);
    if(key==='car:refresh'){refresh();if(state.token)fetchLibrary(state.token);return;}
    if(key==='car:wave')return window.isLibertyJamGuest?.()?window.jamControl('wave'):startVibe(true);
    const [,action,version,group,index]=key.split(':');
    if(action!=='track'||Number(version)!==epoch)return;
    const queue=lists.get(group),track=queue?.[Number(index)];
    if(!track)return;
    if(window.isLibertyJamGuest?.())return window.jamControl('select:'+track.id);
    if(group==='offline')return playDownloadedTrack(track.id,track.fileName);
    state.queueMode='queue';state.queue=queue.slice();state.queueIndex=Number(index);
    state.nextShuffleIndex=null;
    updatePlaybackContextHeader('ANDROID AUTO',({liked:'Мне нравится',recent:'Недавно слушали'})[group]||'Плейлист');
    playQueueTrack(track);
  };
  refresh();
  if(bridge.inCar())setTimeout(connect,500);
})();