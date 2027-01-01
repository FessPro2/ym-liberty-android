(() => {
  const $=id=>document.getElementById('lp-'+id);
  const invoke=(op,arg='')=>window.FckNative?.request('lp-'+op,arg);
  const api={check:()=>invoke('check'),settings:s=>invoke('backup',s),
    cache:clear=>invoke(clear?'clear':'size'),installUpdate:()=>invoke('update')};
  const get=(k,f='')=>localStorage.getItem('lp_'+k)??f;
  const set=(k,v)=>localStorage.setItem('lp_'+k,String(v));
  const checked=k=>get(k)==='1';
  const fields={};
  const cacheLikes=document.getElementById('lp_cacheLikes');
  cacheLikes.checked=get('cacheLikes','1')!=='0';
  cacheLikes.onchange=()=>set('cacheLikes',Number(cacheLikes.checked));
  // A hosted WebView may lack an Activity window for native select popups.
  const sheet=document.createElement('dialog');
  sheet.id='lp-picker';sheet.setAttribute('aria-labelledby','lp-picker-title');
  document.body.append(sheet);
  sheet.onclick=e=>{if(e.target===sheet)sheet.close()};
  function picker(id,title,choices,initial){
    const button=document.createElement('button');
    button.type='button';button.id=id;button.className='lp-choice';
    button.setAttribute('aria-haspopup','dialog');
    const values=choices.map(([v,t])=>[String(v),t]);
    button.value=String(initial);
    function render(){
      const [value,label]=values.find(([v])=>v===button.value)||values[0];
      button.value=value;button.textContent=label;
      button.setAttribute('aria-label',title+' · '+label);
    }
    button.addEventListener('change',render);
    render();
    button.onclick=()=>{
      if(sheet.open)return;
      const box=document.createElement('div'),heading=document.createElement('h3');
      heading.id='lp-picker-title';heading.textContent=title;box.append(heading);
      for(const [v,t] of values){
        const item=document.createElement('button');item.type='button';item.dataset.value=v;
        item.textContent=t;item.setAttribute('aria-pressed',String(v===button.value));
        item.onclick=()=>{
          sheet.close();button.value=v;
          button.dispatchEvent(new Event('change',{bubbles:true}));
        };
        box.append(item);
      }
      const close=document.createElement('button');close.type='button';close.textContent='Отмена';
      close.onclick=()=>sheet.close();box.append(close);sheet.replaceChildren(box);
      sheet.showModal();sheet.scrollTop=0;
    };
    return button;
  }
  const looks={classic:'Классика',disc:'Винил',night:'Неон',paper:'Минимал'};
  fields.lp_look=Object.keys(looks);
  const lookSheet=document.createElement('dialog');
  lookSheet.id='lp-looks-dialog';
  lookSheet.setAttribute('aria-label','Стиль плеера');
  lookSheet.innerHTML='<h3>Стиль плеера</h3><div class="lp-style-grid"></div><button type="button">Закрыть</button>';
  document.body.append(lookSheet);
  const panels=[$('styles'),lookSheet.querySelector('div')];
  function applyLook(key){
    document.documentElement.dataset.playerLook=key;
    for(const panel of panels)for(const card of panel.children)
      card.setAttribute('aria-pressed',String(card.dataset.look===key));
    window.dispatchEvent(new Event('spectrum-options'));
  }
  for(const panel of panels)for(const [key,title] of Object.entries(looks)){
    const card=document.createElement('button');
    card.type='button';card.dataset.look=key;
    card.innerHTML='<span class="lp-sample" aria-hidden="true"><i></i><b></b></span><span></span>';
    card.lastChild.textContent=title;
    card.onclick=()=>{set('look',key);applyLook(key);if(lookSheet.open)lookSheet.close()};
    panel.append(card);
  }
  applyLook(fields.lp_look.includes(get('look'))?get('look'):'classic');
  $('look').onclick=()=>{if(!lookSheet.open)lookSheet.showModal()};
  lookSheet.lastChild.onclick=()=>lookSheet.close();
  lookSheet.onclick=e=>{if(e.target===lookSheet)lookSheet.close()};
  function option(section,k,title,choices,def){
    const row=document.createElement('label');
    row.className='setting-item';
    const name=document.createElement('span');name.textContent=title;
    const field=choices?picker('lp_'+k,title,choices,get(k,String(def))):document.createElement('input');
    if(!choices){
      field.id='lp_'+k;field.setAttribute('aria-label',title);
      field.type='checkbox';field.checked=checked(k);
    }
    fields['lp_'+k]=choices?choices.map(c=>String(c[0])):['1','0'];
    field.onchange=()=>{
      set(k,choices?field.value:Number(field.checked));configure();
      window.dispatchEvent(new Event('spectrum-options'));
    };
    if(choices)row.append(name,field);
    else{
      const wrapper=document.createElement('span');wrapper.className='switch';
      const slider=document.createElement('span');slider.className='slider round';
      wrapper.append(field,slider);row.append(name,wrapper);
    }
    $(section).append(row);
  }
  const numbers=(list,unit)=>list.map(n=>[n,n+' '+unit]);
  option('audio','normalize','Выравнивание громкости');
  option('audio','fade','Плавный старт и пауза');
  option('audio','double','Двойное касание края обложки меняет трек');
  option('audio','skip','Шаг перемотки',numbers([5,10,15,30],'с'),10);
  option('audio','buffer','Запас перед стартом',[[0,'Авто'],...numbers([2,5,10],'с')],0);
  option('visual','motion','Плавное движение обложки');
  option('visual','style','Визуализатор',[['bars','Спектр'],['wave','Волна'],['circle','Круг'],['pulse','Пульсация']],'bars');
  option('visual','color','Цвет',[['theme','Как в теме'],['#80eaff','Лёд'],['#ffb27b','Закат'],['#d599ff','Сирень'],['#ffffff','Белый']],'theme');
  option('visual','opacity','Непрозрачность',numbers([25,50,75,100],'%'),100);
  option('visual','sensitivity','Чувствительность',numbers([50,75,100,125,150,200],'%'),100);
  const controls=document.createElement('div');controls.id='lp-step';
  function seek(sign){
    const position=window.jamRemote?.()?.position??activePlayer.currentTime*1000;
    window.handleMediaSeek(Math.max(0,position+sign*Number(get('skip',10))*1000));
  }
  const timer=picker('lp-timer','Таймер сна',[[0,'Таймер сна'],...numbers([5,10,15,30,45,60,90],'мин')],0);
  let alarm;
  timer.onchange=()=>{
    clearTimeout(alarm);
    if(Number(timer.value))alarm=setTimeout(()=>{
      timer.value='0';timer.dispatchEvent(new Event('change'));
      if(window.isLibertyJamGuest?.())document.getElementById('jam-leave').click();
      else window.handleMediaAction('pause');
    },Number(timer.value)*60000);
    showToast(timer.value==='0'?'Таймер выключен':'Пауза через '+timer.value+' мин');
  };
  $('audio').append(timer);
  for(const sign of [-1,1]){
    const b=document.createElement('button');b.type='button';b.onclick=()=>seek(sign);controls.append(b);
  }
  const progress=document.querySelector('#full-player .time-row');
  if(progress)progress.insertBefore(controls,progress.lastElementChild);
  let tap=null;
  dom.fullCover.addEventListener('pointerup',e=>{
    if(!checked('double')||state.lyricsOpen)return;
    const box=dom.fullCover.getBoundingClientRect(),x=(e.clientX-box.left)/box.width;
    const side=x<.32?'prev':x>.68?'next':'';
    if(side && tap?.side===side && performance.now()-tap.time<300 && Math.hypot(e.clientX-tap.x,e.clientY-tap.y)<32){
      tap=null;window.handleMediaAction(side);
    }else tap={side,time:performance.now(),x:e.clientX,y:e.clientY};
  });
  const errors=()=>{
    try{return JSON.parse(localStorage.getItem('lp_errors')||'[]').slice(-60)}catch(_){return []}
  };
  function log(msg){
    const items=errors();items.push(new Date().toLocaleString('ru-RU')+' · '+msg);
    try{set('errors',JSON.stringify(items.slice(-60)))}catch(_){}
    $('log').textContent=items.join('\n');
  }
  $('log').textContent=errors().join('\n')||'Ошибок нет';
  $('clear').onclick=()=>{localStorage.removeItem('lp_errors');$('log').textContent='Ошибок нет'};
  window.addEventListener('error',e=>log('Ошибка интерфейса · строка '+Number(e.lineno||0)));
  window.addEventListener('unhandledrejection',()=>log('Ошибка фоновой операции'));
  window.addEventListener('offline',()=>log('Потеря сети'));
  window.plusLog=log;
  const oldKeys=['ym_theme','ym_accent_color','ym_dynamic_bg','ym_track_spectrum','ym_eq_enabled','ym_eq_bands','ym_eq_preset','ym_audio_quality','ym_crossfade_sec','ym_crossfade_enabled'];
  option('service','updates','Проверять GitHub раз в сутки');
  const keys=[...Object.keys(fields),...oldKeys];
  function backup(){
    const values={};
    for(const k of keys)if(localStorage.getItem(k)!==null)values[k]=localStorage.getItem(k);
    return JSON.stringify({format:'liberty-settings-1',values});
  }
  function restore(raw){
    const data=JSON.parse(raw);
    if(data.format!=='liberty-settings-1'||!data.values)throw Error();
    const pairs=Object.entries(data.values).filter(([k])=>keys.includes(k));
    for(const [k,v] of pairs){
      if(typeof v!=='string'||v.length>100 || (fields[k]&&!fields[k].includes(v)))throw Error();
      if(k==='ym_eq_bands'){
        const bands=JSON.parse(v);
        if(!Array.isArray(bands)||bands.length!==5||!bands.every(n=>Number.isFinite(n)&&Math.abs(n)<=12))throw Error();
      }else if(!/^[a-zA-Z0-9_#.-]{1,48}$/.test(v))throw Error();
    }
    if(!pairs.length)throw Error();
    for(const k of keys)localStorage.removeItem(k);
    for(const [k,v] of pairs)localStorage.setItem(k,v);
    location.reload();
  }
  window.plusEvent=(kind,value)=>{
    if(kind==='power')$('power').textContent=value;
    if(kind==='history'){
      $('history').replaceChildren();
      for(const r of JSON.parse(value)){
        const title=document.createElement('strong');title.textContent=r.name;
        const body=document.createElement('p');body.textContent=r.body.replace(/\[([^\]]+)\]\([^)]+\)/g,'$1').replace(/[*#`]/g,'');
        $('history').append(title,body);
      }
    }
    if(kind==='available'){$('install').hidden=false;$('status').textContent='Релиз GitHub · '+value;}
    if(kind==='cache')$('size').textContent=(Number(value)/1048576).toFixed(1)+' МБ';
    if(kind==='status'){$('status').textContent=value;if(/ошибка|не удалось|не удалась/i.test(value))log(value);}
    if(kind==='restore'){try{restore(value)}catch(_){$('status').textContent='Файл настроек не подходит';}}
  };
  const refreshPower=()=>{if(!document.hidden)invoke('power')};
  $('details').onclick=()=>invoke('details');
  $('battery').onclick=()=>invoke('battery');
  document.addEventListener('visibilitychange',refreshPower);
  window.addEventListener('focus',refreshPower);
  document.querySelector('[data-target="view-settings"]')?.addEventListener('click',refreshPower);
  refreshPower();
  $('check').onclick=()=>{$('install').hidden=true;$('status').textContent='Проверяем релизы…';api?.check()};
  $('install').onclick=()=>{$('status').textContent='Загружаем и проверяем APK…';api?.installUpdate()};
  $('save').onclick=()=>api?.settings(backup());
  $('load').onclick=()=>api?.settings('');
  $('cache').onclick=()=>{streamCache.clear();streamCacheTimes.clear();queueArtCache.clear();api?.cache(true);showToast('Кеш очищен. Загрузки сохранены')};
  document.querySelector('[data-target="view-settings"]')?.addEventListener('click',()=>api?.cache(false));
  api?.cache(false);
  if(checked('updates') && Date.now()-Number(get('lastCheck',0))>86400000 && !document.hidden){
    set('lastCheck',Date.now());setTimeout(()=>api?.check(),2500);
  }
  let fading=0,fadeId=0;
  function resetFade(){
    fadeId++;clearTimeout(fading);fading=0;
    if(!isCrossfading)activePlayer.volume=1;
  }
  window.lpPause=()=>{
    if(!checked('fade')||isCrossfading||activePlayer.paused)return false;
    const player=activePlayer,request=playbackRequestId;
    if(fading){resetFade();return true;}
    const start=performance.now(),id=++fadeId;
    function step(){
      if(id!==fadeId || player!==activePlayer || request!==playbackRequestId || isCrossfading){resetFade();return;}
      const amount=Math.max(0,1-(performance.now()-start)/220);
      player.volume=amount;
      if(amount>0)fading=setTimeout(step,18);
      else{player.pause();resetFade();}
    }
    step();return true;
  };
  function fadeIn(player){
    if(!checked('fade')||isCrossfading||player!==activePlayer)return;
    const id=++fadeId,start=performance.now();
    function step(){
      if(id!==fadeId || isCrossfading || player!==activePlayer)return;
      const amount=Math.min(1,(performance.now()-start)/240);
      player.volume=amount;
      if(amount<1)setTimeout(step,18);
    }
    step();
  }
  function configure(){
    document.documentElement.classList.toggle('lp-motion',checked('motion'));
    controls.firstChild.textContent='−'+get('skip',10);
    controls.lastChild.textContent='+'+get('skip',10);
    if(checked('normalize') && state.isPlaying)initEqualizerAudioNode();
    if(eqAudioCtx && checked('normalize') && !window.libCompressor && eqFilters.length){
      const master=eqFilters[eqFilters.length-1];
      try{
        const compressor=eqAudioCtx.createDynamicsCompressor(),makeup=eqAudioCtx.createGain();
        compressor.ratio.value=1;compressor.knee.value=0;compressor.threshold.value=0;
        compressor.connect(makeup);makeup.connect(eqAudioCtx.destination);
        master.disconnect(eqAudioCtx.destination);
        master.connect(compressor);
        window.libCompressor=compressor;window.libMakeup=makeup;
      }catch(_){master.connect(eqAudioCtx.destination);log('Обработка громкости недоступна');}
    }
    if(eqAudioCtx && window.libCompressor){
      const on=checked('normalize'),t=eqAudioCtx.currentTime;
      window.libCompressor.threshold.setTargetAtTime(on?-19:0,t,.05);
      window.libCompressor.ratio.setTargetAtTime(on?3:1,t,.05);
      window.libCompressor.knee.setTargetAtTime(on?12:0,t,.05);
      window.libMakeup.gain.setTargetAtTime(on?1.32:1,t,.05);
    }
  }
  configure();
  window.lpBuffer=async(player,req)=>{
    const goal=Number(get('buffer',0)),end=performance.now()+Math.min(12000,goal*1500);
    if(!goal || state.queueMode==='downloads')return;
    while(req===playbackRequestId && !player.error && performance.now()<end){
      const time=player.currentTime||0,b=player.buffered;
      let ready=false;
      for(let i=0;i<b.length;i++)if(b.start(i)<=time+.1 && b.end(i)>=Math.min(time+goal,(player.duration||Infinity)-.05))ready=true;
      if(ready)break;
      await new Promise(resolve=>setTimeout(resolve,125));
    }
  };
  let recovery=null,stall=0,position=0;
  const valid=r=>recovery===r && r.request===playbackRequestId && activePlayer===r.player &&
    state.currentTrack===r.track && !state.mediaStopped && !window.isLibertyJamGuest?.();
  function cancel(){
    clearTimeout(stall);
    if(recovery)clearTimeout(recovery.timer);
    recovery=null;
  }
  window.lpCancel=()=>{cancel();resetFade();position=0};
  function plan(r){
    if(!valid(r))return;
    if(r.tries>=6){log('Не удалось восстановить поток');cancel();showToast('Нет связи. Нажмите воспроизведение для повтора');return;}
    clearTimeout(r.timer);
    r.timer=setTimeout(()=>retry(r),Math.min(20000,1000*2**r.tries));
  }
  async function retry(r){
    if(!valid(r)||r.busy)return;
    if(!navigator.onLine){plan(r);return;}
    r.busy=true;r.tries++;
    try{
      const data=await Promise.race([fetchTrackStream(String(r.track.id),true),
        new Promise((_,reject)=>setTimeout(()=>reject(Error('timeout')),13000))]);
      if(!valid(r))return;
      if(!data?.streamUrl)throw Error();
      const p=r.player;
      p.src=data.streamUrl;p.load();p.currentTime=r.pos;
      lastAudioSampleTime=r.pos;
      await Promise.race([p.play(),new Promise((_,reject)=>setTimeout(()=>reject(Error()),14000))]);
      if(valid(r))cancel();
    }catch(_){if(valid(r))plan(r);}
    finally{r.busy=false;}
  }
  window.lpRecover=(player,pos)=>{
    const track=state.currentTrack;
    if(!track?.id||player!==activePlayer||isCrossfading||state.mediaStopped||track.track?.offlineUrl||track.offlineUrl||window.isLibertyJamGuest?.())return false;
    if(recovery && valid(recovery))return true;
    cancel();
    log('Повторная загрузка аудио');
    recovery={player,track,pos:Math.max(0,pos??(player.currentTime||position)),request:playbackRequestId,tries:0};
    plan(recovery);return true;
  };
  window.addEventListener('online',()=>{if(recovery && valid(recovery))retry(recovery)});
  for(const p of [playerA,playerB]){
    p.addEventListener('play',()=>{if(p===activePlayer){configure();fadeIn(p)}});
    p.addEventListener('playing',()=>{if(p===activePlayer){clearTimeout(stall);if(recovery && valid(recovery))cancel()}});
    p.addEventListener('timeupdate',()=>{if(p===activePlayer && p.currentTime>0 && !p.paused){position=p.currentTime;}});
    p.addEventListener('pause',()=>{if(p===activePlayer && !p.error && !recovery)clearTimeout(stall)});
    for(const ev of ['waiting','stalled'])p.addEventListener(ev,()=>{
      if(p!==activePlayer||p.paused||p.ended||p.seeking)return;
      const req=playbackRequestId,at=p.currentTime;
      clearTimeout(stall);
      stall=setTimeout(()=>{
        if(req===playbackRequestId && p===activePlayer && !p.paused && !p.ended && Math.abs(p.currentTime-at)<.2)window.lpRecover(p,at);
      },12000);
    });
  }
})();