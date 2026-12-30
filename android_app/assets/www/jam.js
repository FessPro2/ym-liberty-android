(() => {
  'use strict';
  const bridge = window.LibertyJam;
  const $ = id => document.getElementById('jam-' + id);
  const panel = document.getElementById('jam');
  let mode = '', epoch = 0, searchId = 0, lastQueue = '', priorMute = [false,false];
  let work = Promise.resolve(), waiting = 0, ticker, receipts = [], request = '';
  const say = msg => { $('note').textContent = msg; };
  const clean = value => String(value || '').slice(0,100);
  const info = t => [clean(t?.title),clean(formatArtistName(t?.artists || t?.artist || t?.track?.artists))];
  const trackId = t => String(t?.id || '');
  const valid = id => /^[1-9][0-9]{0,15}$/.test(id);

  function row(parent, title, artist, add) {
    const song = document.createElement('div'), label = document.createElement('div');
    song.className='jam-row song';
    label.className='jam-info';
    for (const [tag, value] of [['strong',title],['span',artist]]) {
      const field=document.createElement(tag);
      field.textContent=clean(value);
      label.appendChild(field);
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

  function display(data) {
    $('track').textContent=clean(data.now?.[0]) || 'Выберите трек';
    $('artist').textContent=clean(data.now?.[1]);
    $('toggle').textContent=data.playing?'Пауза':'Играть';
    $('toggle').dataset.command=data.playing?'pause':'play';
    const queue=Array.isArray(data.queue)?data.queue.slice(0,30):[];
    const key=JSON.stringify(queue);
    if (lastQueue!==key) {
      lastQueue=key;
      $('list').textContent=queue.length?'':'Очередь пуста';
      for (const item of queue) row($('list'),item?.[0],item?.[1]);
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
    const data={now:info(state.currentTrack),playing:!!state.isPlaying,
      queue:state.queue.slice(start,start+30).map(info),receipts};
    bridge.publish(JSON.stringify(data));
    if (panel.open) display(data);
  }
  window.publishLibertyJam=publish;

  const nearby=new Map();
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
    $('searching').textContent='Ищем джемы в вашей сети…';
    if (!bridge?.discover) {
      $('searching').textContent='Обновите приложение на обоих устройствах';
      return;
    }
    bridge.discover();
    cleanup=setInterval(()=>{
      for (const [ip,item] of nearby) {
        if (Date.now()-item.seen>6500) {
          item.row.remove();
          nearby.delete(ip);
        }
      }
      if (!nearby.size) $('searching').textContent='Пока нет джемов. Проверьте общую сеть Wi-Fi и запустите джем у ведущего.';
    },4000);
  }
  function found(value) {
    const [invite,ip,...model]=value.split(' ');
    if (!ip || !/^YM1-[\w-]{27}$/.test(invite)) return;
    let item=nearby.get(ip);
    if (!item) {
      if (nearby.size>=32) return;
      const row=document.createElement('div'), label=document.createElement('span');
      const button=document.createElement('button');
      row.className='jam-row';
      label.style.overflowWrap='anywhere';
      button.textContent='Войти';
      button.onclick=()=>begin(item.invite);
      row.append(label,button);
      $('rooms').appendChild(row);
      item={row,label};
      nearby.set(ip,item);
    }
    item.seen=Date.now();
    item.invite=invite;
    item.label.textContent=clean(model.join(' '))+' · '+ip;
    $('searching').textContent='Доступные джемы';
  }
  panel.addEventListener('close',()=>{if (!mode && !panel.open) stopScan();});
  $('refresh').onclick=scan;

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
    ++epoch; ++searchId;
    if (mode==='guest') {
      window.handleMediaAction('pause');
      [playerA.muted,playerB.muted]=priorMute;
    }
    mode=''; request=''; receipts=[]; lastQueue='';
    clearInterval(ticker);
    bridge?.leave();
    $('invite').textContent='';
    $('find').reset();
    $('results').textContent=''; $('list').textContent='';
    $('status').textContent=msg || 'Подключитесь к одной сети Wi-Fi. Звук будет только у ведущего.';
    say('');layout();
    if (restart) scan();
  }

  function begin(code) {
    if (!bridge) { $('status').textContent='Обновите приложение на обоих устройствах';return; }
    if (!state.token) { $('status').textContent='Сначала войдите в Яндекс Музыку';return; }
    leave('',false);
    mode=code?'joining':'creating';
    $('status').textContent=code?'Подключение к ведущему…':'Создание джема…';
    layout();
    bridge.start(code);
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

  function apply(command, localTrack) {
    if (mode!=='host') return;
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
    if (mode==='guest' && bridge.send(command)) return true;
    say('Не удалось отправить команду');
    return false;
  }

  window.ymJamEvent=(type,value)=>{
    if (!mode) {
      if (!panel.open) return;
      if (type==='found') found(value);
      if (type==='scanError') {
        stopScan();
        $('searching').textContent='Проверьте подключение к Wi-Fi и нажмите «Обновить».';
      }
      return;
    }
    if (type==='error') {
      leave(({wifi:'Подключитесь к Wi-Fi или включите точку доступа.',
        network:'Проверьте подключение к общей сети Wi-Fi.',
        host:'Не удалось запустить джем. Проверьте сеть.',
        guest:'Ведущий недоступен. Проверьте Wi-Fi. Возможно, джем завершён.'})[value]);
      return;
    }
    if (type==='host' && mode==='creating') {
      mode='host';
      $('status').textContent='Вы ведущий · ждём гостей';
      $('invite').textContent=value;
      layout();publish();
      ticker=setInterval(publish,1500);
    } else if (type==='count' && mode==='host') {
      $('status').textContent=value?'Гости · '+value:'Вы ведущий · ждём гостей';
    } else if (type==='guest' && (mode==='joining'||mode==='guest')) {
      if (mode==='joining') {
        // Silence the guest's own player, including a pending playback attempt.
        window.handleMediaAction('pause');
        priorMute=[playerA.muted,playerB.muted];
        playerA.muted=playerB.muted=true;
        mode='guest';
        $('status').textContent='Вы гость · звук у ведущего';
        layout();
      }
      try {display(JSON.parse(value));} catch (_) {say('Не удалось прочитать очередь');}
    } else if (type==='command') apply(value);
    else if (type==='uncertain') say('Проверьте очередь. Ответ ведущего не получен.');
  };

  document.querySelectorAll('.jam-open').forEach(button=>button.onclick=()=>{
    if (!panel.open) panel.showModal();
    scan();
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
