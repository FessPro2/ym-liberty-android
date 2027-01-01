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
  let guests=[];
  function members(addresses) {
    guests=addresses?addresses.split(', ').slice(0,12):[];
    $('members').textContent='Участники · '+(guests.length+1);
    $('devices').replaceChildren();
    [$('invite').dataset.host,...guests].forEach((name,i)=>{
      const device=document.createElement('div');
      device.textContent=(i?'Гость '+i:'Вы')+' · '+clean(name);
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
      for (const item of queue) row($('list'),item?.[0],item?.[1],null,String(item?.[2]||''));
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
      queue:state.queue.slice(start,start+30).map(t=>[...info(t), trackId(t)]),receipts};
    bridge.publish(JSON.stringify(data));
    if (panel.open) display(data);
  }
  window.publishLibertyJam=publish;

  const nearby=new Map();
  let bt=false, selected='', retryTimer, recovering=false, wifiHost='', btHost='', wifiDown=false, btDown=false;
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
  function found(value){
    const [invite,ip,...model]=value.split(' ');
    const ble=/^BT-([A-F0-9]{4})-[0-9]{3}$/.exec(invite);
    if(!ip || (!ble && !/^YM1-[\w-]{27}$/.test(invite)))return;
    const tag=ble?ble[1]:/^#([A-F0-9]{4})$/.exec(model[model.length-1])?.[1];
    if(!ble && tag)model.pop();
    const key=tag||ip;
    if(recovering){
      if(ble && key===selected){
        recovering=false;clearTimeout(retryTimer);bt=true;
        bridge.radio(invite);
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
    clearTimeout(retryTimer);recovering=false;bt=false;selected=wifiHost=btHost='';wifiDown=btDown=false;
    ++epoch; ++searchId;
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

  async function add(id, tag, session, localTrack) {
    let ok=false;
    try {
      const track=localTrack || await resolveTrack(id);
      if (mode!=='host'||session!==epoch) return;
      if (track.available===false || track.track?.available===false) throw Error();
      enqueuePlayback([track],'next');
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
    if (!/^(play|pause|prev|next|seek:[0-9]{1,9}|select:[1-9][0-9]{0,15})$/.test(cmd)) return false;
    send(cmd);
    return true;
  };

  function apply(command, localTrack) {
    if (mode!=='host') return;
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
      work=work.then(()=>session===epoch?add(match[1],match[2],session,localTrack):null)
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
        recovering=true;
        $('status').textContent='Wi-Fi недоступен. Ищем тот же джем по Bluetooth…';
        retryTimer=setTimeout(()=>leave('Не удалось восстановить связь с ведущим.'),9000);
        bridge.radio('scan');return;
      }
      leave('Ведущий недоступен. Проверьте соединение.');return;
    }
    if ((type==='host'||type==='btHost') && (mode==='creating'||mode==='host')) {
      if(type==='btHost')btHost=value;else wifiHost=value;
      $('status').textContent=hostTitle()+' · '+(guests.length?'звук у вас':'ждём гостей');
      $('invite').dataset.host=hostTitle();
      if(mode==='host'){members(guests.join(', '));return;}
      mode='host';
      members('');
      layout();publish();
      ticker=setInterval(publish,250);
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
      $('status').textContent=(bt?'Bluetooth':'Wi-Fi')+' · звук только у ведущего';
      try {const data=JSON.parse(value);display(data);follow(data);} catch (_) {say('Не удалось прочитать очередь');}
    } else if (type==='command') apply(value);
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
