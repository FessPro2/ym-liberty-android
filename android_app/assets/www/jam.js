(() => {
  'use strict';
  const bridge = window.LibertyJam;
  const $ = id => document.getElementById('jam-' + id);
  const panel = document.getElementById('jam');
  let mode = '', epoch = 0, searchId = 0, lastQueue = '', target = null, priorMute = [];
  let work = Promise.resolve(), waiting = 0, ticker, receipts = [], request = '';
  const say = msg => { $('note').textContent = msg; };
  const clean = value => String(value || '').slice(0,100);
  const info = t => [clean(t?.title),clean(formatArtistName(t?.artists || t?.artist || t?.track?.artists))];
  const trackId = t => String(t?.id || '');
  const valid = id => /^[1-9][0-9]{0,15}$/.test(id);

  function row(parent, title, artist, add, id) {
    const song = document.createElement('div'), label = document.createElement('div');
    song.className='jam-row song';
    label.className='jam-info';
    for (const [tag, value] of [['strong',title],['span',artist]]) {
      const field=document.createElement(tag);
      field.textContent=clean(value);
      label.appendChild(field);
    }
    if (!add) {
      const art=document.createElement('img');
      art.alt='';
      art.className='jam-thumb';
      const track=mode==='host'?state.queue[Math.max(0,state.queueIndex+1)+parent.children.length]:{id};
      const cover=queueCover(track);
      if (cover===PLACEHOLDER_COVER && valid(id)) art.dataset.artId=id;
      art.onerror=()=>{art.onerror=null;art.src=PLACEHOLDER_COVER;};
      art.src=cover;
      song.append(art);
      if (valid(id)) {
        const jump=document.createElement('button');
        jump.className='jam-jump';
        jump.type='button';
        jump.onclick=()=>send('select:'+id);
        jump.append(label);
        song.append(jump);
        const offset=parent.children.length;
        if(offset>0){
          const up=document.createElement('button');
          up.type='button';up.className='jam-up';up.textContent='↑';
          up.setAttribute('aria-label','Переместить выше · '+clean(title));
          up.onclick=()=>send('up:'+offset+':'+id);
          song.append(up);
        }
        parent.append(song);
        return;
      }
    }
    song.appendChild(label);
    if (add) {
      const button=document.createElement('button');
      button.type='button';
      button.textContent='+ Далее';
      button.onclick=() => {
        if (add()) {
          button.disabled=true;
          setTimeout(()=>{button.disabled=false;},1500);
        }
      };
      song.appendChild(button);
    }
    parent.appendChild(song);
  }

  function clock(ms) {
    const n=Math.max(0,Math.floor(Number(ms)/1000)||0);
    return Math.floor(n/60)+':'+String(n%60).padStart(2,'0');
  }
  function progress() {
    const slider=$('position');
    $('elapsed').textContent=clock(slider.value);
    slider.style.setProperty('--played',(slider.value/Math.max(1,slider.max)*100)+'%');
  }
  function artwork(src) {
    const art=$('art');
    const url=src||'cover-placeholder.svg';
    if (art.getAttribute('src')!==url) art.setAttribute('src',url);
  }
  $('art').onerror=()=>artwork('');
  const profiles=new Map(),rights=new Map();
  let credits=new WeakMap(),votes=new WeakMap(),watch,lastPacket=0,lastProbe=0;
  const myName=()=>clean($('name').value.trim()||state.user?.fullName||'Ведущий').slice(0,24);
  try{$('name').value=localStorage.getItem('lp_nick')||'';}catch(_){}
  function people(names){
    const labels=names.slice(0,19).map(clean);
    const box=$('people');
    const key=JSON.stringify(labels);
    if(box.dataset.names===key)return;
    box.dataset.names=key;box.replaceChildren();
    labels.forEach((name,i)=>{
      const tag=document.createElement('span'),avatar=document.createElement('b');
      avatar.textContent=Array.from(name)[0]?.toUpperCase()||'♪';
      avatar.style.background='hsl('+((i*71+155)%360)+',52%,36%)';
      tag.append(avatar,document.createTextNode(name));box.append(tag);
    });
  }
  function controls(song,item,index){
    const id=String(item[2]);
    const note=song.querySelector('.jam-info span');
    if(note && item[3])note.textContent+=' · '+clean(item[3]);
    const btn=(name,label,fn)=>{
      const b=document.createElement('button');b.type='button';b.textContent=name;
      b.className='jam-mini';b.setAttribute('aria-label',label);b.onclick=fn;song.append(b);return b;
    };
    btn('♡ '+(Number(item[4])||0),'Голос за следующий трек',()=>send('vote:'+index+':'+id));
    btn('×','Удалить из очереди',()=>send('del:'+index+':'+id));
    const grip=btn('☰','Перетащить в очереди',()=>{});
    grip.style.touchAction='none';
    let dest=index;
    grip.onpointerdown=e=>{e.preventDefault();dest=index;grip.setPointerCapture(e.pointerId);song.classList.add('grabbing');};
    grip.onpointermove=e=>{
      if(!grip.hasPointerCapture(e.pointerId))return;
      const bounds=panel.getBoundingClientRect();
      if(e.clientY<bounds.top+70)panel.scrollTop-=14;
      if(e.clientY>bounds.bottom-50)panel.scrollTop+=14;
      const rows=Array.from($('list').children);
      rows.forEach((r,i)=>{
        const rect=r.getBoundingClientRect();
        if(e.clientY>=rect.top && e.clientY<rect.bottom)dest=i;
      });
      rows.forEach((r,i)=>r.classList.toggle('drop-target',dest===i));
    };
    grip.onlostpointercapture=()=>{for(const r of $('list').children)r.classList.remove('grabbing','drop-target');};
    grip.onpointerup=()=>{if(dest!==index)send('move:'+index+':'+id+':'+dest);};
  }
  function edit(cmd,who){
    const m=/^(del|move|vote):(\d{1,2}):(\d{1,16})(?::(\d{1,2}))?$/.exec(cmd);
    if(!m || isCrossfading)return;
    const start=state.queueIndex+1,from=start+Number(m[2]),track=state.queue[from];
    if(Number(m[2])>=30 || trackId(track)!==m[3])return;
    if(m[1]==='vote'){
      const set=votes.get(track)||new Set();
      if(set.has(who))set.delete(who);else set.add(who);
      votes.set(track,set);
      const slice=state.queue.slice(start,start+30);
      slice.sort((a,b)=>(votes.get(b)?.size||0)-(votes.get(a)?.size||0));
      state.queue.splice(start,slice.length,...slice);
      if(slice[0])slice[0].playNext=true;
    }else if(m[1]==='del')state.queue.splice(from,1);
    else{
      const to=start+Number(m[4]);
      if(!Number.isInteger(to)||to>=state.queue.length||Number(m[4])>=30)return;
      state.queue.splice(to,0,state.queue.splice(from,1)[0]);
      for(let i=start;i<=Math.max(to,from);i++)state.queue[i].playNext=true;
    }
    state.nextShuffleIndex=null;preloadedTrack=null;preloadPromise=null;
    preloadPlayer.pause();preloadPlayer.removeAttribute('src');
    renderQueuePanel();syncNativeMedia();savePlaybackState();publish();
  }
  function monitor(){
    if(watch)return;
    watch=setInterval(()=>{
      if(mode!=='guest')return;
      const age=Date.now()-lastPacket;
      $('link').textContent=(bt?'Bluetooth':'Wi-Fi')+' · '+(recovering?'переподключение':age<1400?'связь стабильна':age<3500?'задержка':'нет ответа');
      if(bt && !recovering && selected && Date.now()-lastProbe>20000 && !document.hidden){
        lastProbe=Date.now();bridge.watchWifi?.();
      }
    },1000);
  }
  let guests=[];
  function members(addresses) {
    guests=addresses?[...new Set(addresses.split(', '))].slice(0,18):[];
    $('members').textContent='Участники · '+(guests.length+1);
    $('devices').replaceChildren();
    [$('invite').dataset.host,...guests].forEach((name,i)=>{
      const device=document.createElement('div');
      device.textContent=i?clean(profiles.get(name)||'Гость '+i):'Вы · '+myName();
      if(i){
        const role=document.createElement('select');role.setAttribute('aria-label','Права гостя');
        for(const [key,text] of [['control','Плеер и поиск'],['add','Поиск и голос'],['view','Просмотр'],['edit','Все права']])role.add(new Option(text,key));
        role.value=rights.get(name)||'control';role.onchange=()=>rights.set(name,role.value);device.append(role);
      }
      if(i && bridge?.removeGuest){
        const kick=document.createElement('button');
        kick.textContent='Отключить';kick.onclick=()=>bridge.removeGuest(name);
        device.append(kick);
      }
      $('devices').append(device);
    });
  }
  function display(data) {
    if(mode==='host') artwork(state.currentTrack?.cover);
    $('total').textContent=clock(data.duration);
    if(Array.isArray(data.people))people(data.people);
    const slider=$('position');
    slider.disabled=!(data.duration>0);
    if (!dragging) {
      slider.max=data.duration||1;
      slider.value=data.position||0;
      progress();
    }
    $('track').textContent=clean(data.now?.[0]) || 'Выберите трек';
    $('artist').textContent=clean(data.now?.[1]);
    $('toggle').setAttribute('aria-label',data.playing?'Пауза':'Играть');
    $('toggle').querySelector('use').setAttribute('href','player-icons.svg#'+(data.playing?'pause':'play'));
    $('toggle').dataset.command=data.playing?'pause':'play';
    const queue=Array.isArray(data.queue)?data.queue.slice(0,30):[];
    const key=JSON.stringify(queue);
    if (lastQueue!==key) {
      lastQueue=key;
      $('list').textContent=queue.length?'':'Очередь пуста';
      $('count').textContent=queue.length||'';
      queue.forEach((item,i)=>{
        row($('list'),item?.[0],item?.[1],null,String(item?.[2]||''));
        if(valid(String(item?.[2])))controls($('list').lastElementChild,item,i);
      });
      if (panel.open) fillQueueArt($('list'));
    }
    if (request && Array.isArray(data.receipts)) {
      const result=data.receipts.find(r=>r[0]===request);
      if (result) {
        say(result[1]?'Трек добавлен':'Не удалось добавить трек');
        request='';
      }
    }
  }

  function publish() {
    if (mode!=='host') return;
    const start=Math.max(0,state.queueIndex+1);
    const data={id:trackId(state.currentTrack),position:Math.round((activePlayer.currentTime||0)*1000),
      duration:Math.round((activePlayer.duration||0)*1000),now:info(state.currentTrack),playing:!!state.isPlaying,
      queue:state.queue.slice(start,start+30).map(t=>[...info(t),trackId(t),credits.get(t)||"",votes.get(t)?.size||0]),people:[myName(),...guests.map(g=>profiles.get(g)||"Гость")],receipts};
    lastBackground=Date.now();
    bridge.publish(JSON.stringify(data));
    if (panel.open) display(data);
  }
  window.publishLibertyJam=publish;
  let lastBackground=0;
  window.jamBackgroundTick=()=>{
    if(mode!=='host'||!document.hidden||Date.now()-lastBackground<850)return;
    publish();
  };
  document.addEventListener('visibilitychange',()=>{if(mode==='host')publish()});

  const nearby=new Map();
  let bt=false, selected='', retryTimer, rescan, recovering=false, wifiHost='', btHost='', wifiDown=false, btDown=false;
  const hostTitle=()=>wifiHost && btHost?'Wi-Fi + '+btHost:btHost||wifiHost;
  window.carJam=action=>{
    const [,op,id]=action.split(':');
    if(op==='end'){leave();return;}
    if(mode==='host'){
      if(op==='remove' && guests.includes(id))bridge.removeGuest(id);
      if(op==='yes'||op==='no')bridge.answer(id,op==='yes');
    }
    if(!mode && op==='start')begin('');
  };
  let cleanup;
  function stopScan() {
    clearInterval(cleanup);
    nearby.clear();
    $('rooms').textContent='';
    if (!mode) bridge?.leave();
  }
  function scan() {
    if (mode || !panel.open) return;
    stopScan();
    $('searching').textContent='Ищем джемы по Wi-Fi и Bluetooth…';
    if (!bridge?.discover) {
      $('searching').textContent='Обновите приложение на обоих устройствах';
      return;
    }
    bridge.discover();
    cleanup=setInterval(()=>{
      for(const [key,item] of nearby){
        if(!refreshRoom(item)){item.row.remove();nearby.delete(key);}
      }
      if (!nearby.size && !btDown) $('searching').textContent='Пока нет джемов рядом. Запустите джем у ведущего.';
    },2500);
  }
  function refreshRoom(item){
    for(const k of ['wifi','ble'])if(item[k] && Date.now()-item[k].seen>7000)item[k]=null;
    const best=item.wifi||item.ble;
    if(!best)return null;
    const suffix=item.wifi && item.ble?'Wi-Fi + Bluetooth':item.wifi?item.wifi.ip:'Bluetooth';
    item.label.textContent=best.title+' · '+suffix;
    return best;
  }
  function recoverRoom(){
    recovering=true;
    $('status').textContent='Ищем тот же джем по Wi-Fi и Bluetooth…';
    retryTimer=setTimeout(()=>leave('Не удалось восстановить связь с ведущим.'),15000);
    const search=()=>{if(recovering){bridge.leave();bridge.discover();}};
    rescan=setInterval(search,5000);
    search();
  }
  function found(value){
    const [invite,ip,...model]=value.split(' ');
    const ble=/^BT-([A-F0-9]{4})-[0-9]{3}$/.exec(invite);
    if(!ip || (!ble && !/^YM1-[\w-]{27}$/.test(invite)))return;
    const tag=ble?ble[1]:/^#([A-F0-9]{4})$/.exec(model[model.length-1])?.[1];
    if(!ble && tag)model.pop();
    const key=tag||ip;
    if(recovering){
      if(key===selected){
        clearInterval(rescan);
        recovering=false;clearTimeout(retryTimer);bt=!!ble;
        if(bt)bridge.radio(invite);else bridge.start(invite);
      }
      return;
    }
    let item=nearby.get(key);
    if(!item){
      if(nearby.size>=32)return;
      const row=document.createElement('div'),label=document.createElement('span'),button=document.createElement('button');
      row.className='jam-row';button.textContent='Войти';
      item={row,label};
      button.onclick=()=>{
        const route=refreshRoom(item);
        if(route)begin(route.invite,key);
      };
      row.append(label,button);$('rooms').append(row);nearby.set(key,item);
    }
    item[ble?'ble':'wifi']={invite,ip,title:clean(model.join(' ')),seen:Date.now()};
    refreshRoom(item);
    $('searching').textContent='Доступные джемы';
  }
  panel.addEventListener('close',()=>{if (!mode && !panel.open) stopScan();});
  document.addEventListener('visibilitychange',()=>{
    if(!mode && panel.open){if(document.hidden)stopScan();else scan();}
  });
  $('refresh').onclick=()=>{bridge?.retryPermission?.();btDown=wifiDown=false;scan();};

  function layout() {
    const live=mode==='host'||mode==='guest';
    $('start').hidden=!!mode;
    $('invite').hidden=mode!=='host';
    $('live').hidden=!live;
    $('leave').hidden=!mode;
    $('leave').textContent=mode==='host'?'Завершить джем':live?'Выйти из джема':'Отмена';
    document.querySelectorAll('.jam-open').forEach(b=>b.classList.toggle('live',live));
  }

  function leave(msg, restart=true) {
    stopScan();
    clearInterval(rescan);clearTimeout(retryTimer);recovering=false;bt=false;selected=wifiHost=btHost='';wifiDown=btDown=false;
    ++epoch; ++searchId;
    profiles.clear();rights.clear();credits=new WeakMap();votes=new WeakMap();
    clearInterval(watch);watch=null;$('link').textContent='';$('people').replaceChildren();delete $('people').dataset.names;
    if (mode==='guest') {
      mode='';
      target=null; localTrack=null; queueKey='';
      window.handleMediaAction('pause');
      [playerA.muted,playerB.muted]=priorMute;
    }
    dragging=false;
    guests=[];mode=''; request=''; receipts=[]; lastQueue='';
    clearInterval(ticker);
    bridge?.leave();
    $('requests').replaceChildren();
    $('invite').open=false; artwork('');
    $('find').reset();
    $('results').textContent=''; $('list').textContent='';
    $('status').textContent=msg || 'Wi-Fi и Bluetooth · Звук только у ведущего.';
    say('');layout();
    if (restart) scan();
  }

  function begin(code,key='') {
    if (!bridge) { $('status').textContent='Обновите приложение на обоих устройствах';return; }
    if (!state.token) { $('status').textContent='Сначала войдите в Яндекс Музыку';return; }
    leave('',false);
    try{localStorage.setItem('lp_nick',$('name').value.trim().slice(0,24));}catch(_){}
    bridge.nickname?.($('name').value.trim()||state.user?.fullName||'Гость');
    selected=key;bt=code.startsWith('BT-');
    mode=code?'joining':'creating';
    $('status').textContent=code?'Подключение к ведущему…':'Создание джема…';
    layout();
    if(bt)bridge.radio(code);else bridge.start(code);
  }

  // The host resolves only numeric catalog IDs using its own account.
  // Guest-supplied URLs, local paths and raw player commands are never forwarded.
  async function resolveTrack(id) {
    const response=await yandexFetch('https://api.music.yandex.net/tracks',{
      method:'POST', headers:{...YandexClient.getHeaders(state.token),
        'Content-Type':'application/x-www-form-urlencoded'},body:'track-ids='+id
    });
    const data=await response.json();
    const t=data?.result?.[0];
    if (!response.ok || String(t?.id)!==id || !t.title || t.available===false) throw Error();
    return {...t, artists:formatArtistName(t.artists),track:t,
      coverUri:t.coverUri||t.albums?.[0]?.coverUri||''};
  }

  async function add(id, tag, session, localTrack,who) {
    let ok=false;
    try {
      const track=localTrack || await resolveTrack(id);
      if (mode!=='host'||session!==epoch) return;
      if (track.available===false || track.track?.available===false) throw Error();
      enqueuePlayback([track],'next');
      const queued=state.queue.slice(Math.max(0,state.queueIndex+1)).find(t=>trackId(t)===id)||state.queue[state.queueIndex];
      if(queued)credits.set(queued,who==='host'?myName():(profiles.get(who)||'Гость'));
      say('Добавлено · '+clean(track.title));
      ok=true;
    } catch (_) {
      if (session===epoch) say('Трек недоступен у ведущего');
    } finally {
      if (session===epoch) {
        receipts.push([tag,ok]);
        receipts=receipts.slice(-12);
        publish();
      }
    }
  }

  let dragging=false;
  $('position').oninput=()=>{dragging=true;progress();};
  $('position').onchange=e=>{dragging=false;send('seek:'+Math.round(Number(e.target.value)));};
  $('position').onblur=()=>{dragging=false;};

  window.jamRemote=()=>mode==='guest'?target:null;
  let localTrack=null, queueKey='';
  function mirrorQueue() {
    if (!localTrack || !target || target.id!==trackId(localTrack)) return;
    if (queueKey===lastQueue && state.queue[0]===localTrack && state.queueIndex===0) return;
    queueKey=lastQueue;
    const items=JSON.parse(lastQueue||'[]').filter(item=>valid(String(item?.[2])));
    state.queueMode='queue';
    state.queue=[localTrack,...items.map(([title,artists,id])=>({id:String(id),title:clean(title),artists:clean(artists)}))];
    state.queueIndex=0;
    renderQueuePanel();
    window.publishCarQueue?.();
  }

  function follow(data) {
    const id=valid(String(data.id))?String(data.id):'';
    const position=Number.isSafeInteger(data.position)&&data.position>=0?data.position:0;
    const duration=Number.isSafeInteger(data.duration)&&data.duration>0?data.duration:0;
    const changed=id!==target?.id;
    const refresh=changed || target?.playing!==data.playing;
    target={id,position,playing:data.playing===true,duration};
    if (changed) artwork('');
    if (changed && id) {
      localTrack={id,title:clean(data.now?.[0]),artists:clean(data.now?.[1])};
      const current=localTrack;
      const show=cover=>updateTrackUI({id,title:current.title,artist:current.artists,cover,track:current});
      show(PLACEHOLDER_COVER);
      // Metadata only. Guests never request an audio URL.
      resolveTrack(id).then(t=>{
        if (current!==localTrack || target?.id!==id) return;
        const cover=FckCatalog.image(t.coverUri);
        if (cover) {artwork(cover);show(cover);}
      }).catch(()=>{});
    }
    if (id) mirrorQueue();
    if (refresh) updatePlayButtons();
    updateProgress();
  }

  window.jamControl=cmd=>{
    if (mode!=='guest') return false;
    if (['noisy','stop','output_connected'].includes(cmd)) return true;
    if (cmd==='play_pause') cmd=target?.playing?'pause':'play';
    if (!/^(play|pause|prev|next|wave|seek:[0-9]{1,9}|select:[1-9][0-9]{0,15})$/.test(cmd)) return false;
    send(cmd);
    return true;
  };

  function apply(command, localTrack,who='host') {
    if (mode!=='host') return;
    if(who!=='host'){
      const role=rights.get(who)||'control';
      if(role==='view' || (role==='add' && !/^(add|vote):/.test(command)) ||
         (role!=='edit' && /^(del|move|up):/.test(command)))return;
    }
    if(command==='wave')return startVibe(true);
    if(/^(del|move|vote):/.test(command))return edit(command,who);
    const move=/^up:([1-9]|[12][0-9]):([1-9][0-9]{0,15})$/.exec(command);
    if(move){
      const index=state.queueIndex+1+Number(move[1]);
      if(isCrossfading || trackId(state.queue[index])!==move[2] || !state.queue[index-1])return;
      const before=state.queue[index-1],after=state.queue[index];
      state.queue[index-1]=after;state.queue[index]=before;
      if(state.isShuffle)for(let i=state.queueIndex+1;i<=index;i++)state.queue[i].playNext=true;
      state.nextShuffleIndex=null;
      preloadedTrack=null;preloadPromise=null;
      preloadPlayer.pause();preloadPlayer.removeAttribute('src');
      renderQueuePanel();syncNativeMedia();savePlaybackState();publish();return;
    }
    if (/^seek:[0-9]{1,9}$/.test(command)) {
      window.handleMediaSeek(Number(command.slice(5)));
      publish();return;
    }
    if (/^select:[1-9][0-9]{0,15}$/.test(command)) {
      const session=epoch;
      if (waiting>=8) return;
      waiting++;
      work=work.then(async()=>{
        if (session!==epoch) return;
        const t=await resolveTrack(command.slice(7));
        if (session!==epoch) return;
        const index=state.queue.findIndex((item,i)=>i>state.queueIndex && trackId(item)===trackId(t));
        if (index<0) state.queue.splice(state.queueIndex+1,0,t);
        state.queueIndex=index<0?state.queueIndex+1:index;
        playQueueTrack(t);
      }).catch(()=>{if(session===epoch) say('Трек недоступен у ведущего');}).finally(()=>{waiting--;});
      return;
    }
    const match=/^add:([1-9][0-9]{0,15}):([a-z0-9]{6,24})$/.exec(command);
    if (match) {
      if (waiting>=8) {say('Слишком много запросов. Повторите позже');return;}
      const session=epoch;
      waiting++;
      work=work.then(()=>session===epoch?add(match[1],match[2],session,localTrack,who):null)
        .catch(()=>{}).finally(()=>{waiting--;});
    } else if (['prev','next','pause','play'].includes(command)) {
      if (command==='prev') {clearNoisyAutoResume();playPrev(true);}
      else window.handleMediaAction(command);
      publish();
    }
  }

  function send(command, localTrack) {
    if (mode==='host') {apply(command,localTrack);return true;}
    if (mode==='guest' && !recovering && bridge.send(command)) return true;
    say('Не удалось отправить команду');
    return false;
  }

  window.ymJamEvent=(type,value)=>{
    if(type==='profile'){
      const [id,...name]=value.split(' ');profiles.set(id,clean(name.join(' ')));
      if(mode==='host')members(guests.join(', '));return;
    }
    if(type==='returnWifi' && mode==='guest' && bt && !recovering && selected && value.endsWith(' #'+selected)){
      const invite=value.split(' ')[0];
      if(/^YM1-[\w-]{27}$/.test(invite)){bt=false;lastProbe=Date.now();bridge.start(invite);}
      return;
    }
    if(type==='btError' && value==='guest' && mode==='guest' && bt && bridge.watchWifi && !recovering){
      recoverRoom();return;
    }
    if(recovering && (type==='btError'||type==='scanError'))return;
    if(recovering && type==='found'){found(value);return;}
    if(type==='btError'){
      const message=({off:'Включите Bluetooth и нажмите «Обновить».',version:'Bluetooth доступен с Android 10. Поиск по Wi-Fi продолжится.',
        permission:'Разрешите доступ к устройствам поблизости на телефоне и нажмите «Обновить».',
        location:'Для поиска на Android 10–11 включите геолокацию.',
        scan:'Поиск Bluetooth недоступен. Повторите через 30 секунд.',
        advertise:'Не удалось запустить Bluetooth LE. Попробуйте Wi-Fi или поменяйте ведущего.',
        denied:'Ведущий не подтвердил подключение.',guest:'Соединение Bluetooth закрыто. Нажмите «Обновить».'})[value]||'Bluetooth недоступен. Выберите Wi-Fi.';
      btDown=true;btHost='';
      if(!mode){if(!nearby.size)$('searching').textContent=message;return;}
      if(mode==='host' || mode==='creating'){
        if(!wifiDown){if(wifiHost)$('status').textContent=wifiHost+' · Wi-Fi';return;}
      }
      leave(message,false);$('searching').textContent='';return;
    }
    if(type==='waiting'){$('status').textContent='Ждём подтверждения ведущего…';return;}
    if(type==='resolved'){document.getElementById('request-'+value)?.remove();return;}
    if(type==='request' && mode==='host'){
      const [id,...name]=value.split(' ');
      const line=document.createElement('div');line.id='request-'+id;
      line.textContent='Запрос · '+name.join(' ')+' · '+id;
      line.append(document.createElement('br'));
      for(const ok of [true,false]){
        const b=document.createElement('button');b.textContent=ok?'Принять':'Отклонить';
        if(ok)b.className='accent';
        b.onclick=()=>{bridge.answer(id,ok);line.remove();};
        line.append(b);
      }
      if(bridge.remember){
        const trust=document.createElement('button');trust.textContent='Принять и запомнить';
        trust.onclick=()=>{bridge.remember(id);line.remove();};line.append(trust);
      }
      $('requests').append(line);
      if(!panel.open && !document.hidden)panel.showModal();
      return;
    }
    if (!mode) {
      if (!panel.open) return;
      if (type==='found') found(value);
      if (type==='scanError') {
        wifiDown=true;
        if(!btDown && !nearby.size)$('searching').textContent='Ищем джемы по Bluetooth…';
      }
      return;
    }
    if(type==='error'){
      if(value==='removed'){leave('Ведущий отключил вас от джема.',false);return;}
      if(mode==='creating'||mode==='host'){
        wifiDown=true;wifiHost='';
        if(!btDown){if(btHost)$('status').textContent=btHost;return;}
        leave('Нет доступной связи. Проверьте Wi-Fi, Bluetooth и разрешения.',false);return;
      }
      if(!bt && !recovering && /^[A-F0-9]{4}$/.test(selected)){
        if(mode==='joining'){
          recovering=true;
          retryTimer=setTimeout(()=>leave('Ведущий недоступен.'),9000);
          bridge.radio('scan');return;
        }
        recoverRoom();return;
      }
      leave('Ведущий недоступен. Проверьте соединение.');return;
    }
    if ((type==='host'||type==='btHost') && (mode==='creating'||mode==='host')) {
      if(type==='btHost'){btHost=value;btDown=false;}else{wifiHost=value;wifiDown=false;}
      $('status').textContent=hostTitle()+' · '+(guests.length?'звук у вас':'ждём гостей');
      $('invite').dataset.host=hostTitle();
      if(mode==='host'){members(guests.join(', '));return;}
      mode='host';
      members('');
      layout();publish();
      ticker=setInterval(()=>{if(!document.hidden || Date.now()-lastBackground>=1800)publish()},420);
    } else if (type==='count' && mode==='host') {
      if (guests.join(', ')!==value) members(value);
      $('status').textContent=hostTitle()+(value?' · звук на этом устройстве':' · ждём гостей');
    } else if (type==='guest' && (mode==='joining'||mode==='guest')) {
      if (mode==='joining') {
        window.handleMediaAction('pause');
        priorMute=[playerA.muted,playerB.muted];
        mode='guest';
        for (const player of [playerA,playerB]) {
          player.muted=true;
          player.pause();
          player.removeAttribute('src');
          player.load();
        }

        layout();
      }
      lastPacket=Date.now();monitor();
      $('status').textContent=(bt?'Bluetooth':'Wi-Fi')+' · звук только у ведущего';
      try {const data=JSON.parse(value);display(data);follow(data);} catch (_) {say('Не удалось прочитать очередь');}
    } else if (type==='command'){
      const split=value.indexOf(' ');
      if(split>0)apply(value.slice(split+1),null,value.slice(0,split));else apply(value);
    }
    else if (type==='uncertain') say('Проверьте очередь. Ответ ведущего не получен.');
  };

  document.querySelectorAll('.jam-open').forEach(button=>button.onclick=e=>{
    e.stopPropagation();
    if (!panel.open) panel.showModal();
    scan();
    if (mode==='guest') fillQueueArt($('list'));
    if (mode==='host') publish();
  });
  $('hide').onclick=()=>panel.close();
  $('create').onclick=()=>begin('');
  $('leave').onclick=()=>leave();
  panel.querySelectorAll('[data-command]').forEach(button=>button.onclick=()=>send(button.dataset.command));
  $('find').onsubmit=async e=>{
    e.preventDefault();
    const query=e.target.querySelector('input').value.trim();
    const id=++searchId;
    $('results').textContent='';
    if (!query) {say('');return;}
    say('Ищем…');
    try {
      const data=await YandexClient.search(query,state.token);
      if (id!==searchId) return;
      const tracks=(data.tracks||[]).filter(t=>valid(trackId(t))).slice(0,20);
      say(tracks.length?'':'Ничего не найдено');
      for (const track of tracks) row($('results'),...info(track),()=>{
        return window.addLibertyJamTrack(track);
      });
    } catch (_) {if(id===searchId) say('Ошибка поиска. Проверьте интернет');}
  };
  window.addLibertyJamTrack=track=>{
    if (!panel.open) panel.showModal();
    if (!valid(trackId(track))) {say('Выберите трек из каталога Яндекс Музыки');return false;}
    const tag=Date.now().toString(36)+Math.random().toString(36).slice(2,7);
    if (!send('add:'+trackId(track)+':'+tag,track)) return false;
    request=tag;
    say('Добавляем…');
    setTimeout(()=>{if(request===tag){request='';say('Проверьте очередь у ведущего');}},15000);
    return true;
  };
  window.isLibertyJamGuest=()=>mode==='guest';
  window.addEventListener('pagehide',()=>leave('',false));
  layout();
})();
