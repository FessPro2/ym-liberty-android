const {chromium}=require('playwright-core');
const fs=require('node:fs'), assert=require('node:assert/strict');
const root='android_app/assets/www/';
(async()=>{
 const browser=await chromium.launch({channel:'chrome'});
 try {
  const page=await browser.newPage({hasTouch:true,viewport:{width:360,height:720}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  // Real layout and styles, without loading the audio backend or external assets.
  await page.route('**/*',route=>{
    const file=new URL(route.request().url()).pathname.slice(1);
    if (!['cover-placeholder.svg','appearance.js','index.html','app.css','plus.css','jam.css','appearance.css'].includes(file)) return route.abort();
    return route.fulfill({path:root+file});
  });
  const url='https://liberty.test/index.html';
  await page.goto(url);
  const show=()=>page.evaluate(()=>{
    document.querySelectorAll('.view').forEach(el=>el.classList.toggle('active',el.id==='view-settings'));
    document.querySelector('#full-player').style.display='none';
    document.querySelectorAll('.modal-overlay,.sheet-layer').forEach(el=>el.style.display='none');
  });
  await show();
  await page.addStyleTag({content:'* {transition:none!important;animation:none!important}'});
  const appSource=fs.readFileSync(root+'app.js','utf8');
  await page.addScriptTag({content:'let toastTimeout;'+appSource.slice(appSource.indexOf('function showToast('),appSource.indexOf('\n}',appSource.indexOf('function showToast('))+2)});
  await page.evaluate(()=>showToast('Загружено · '+'Длинное название '.repeat(15),'bi-check-circle-fill','download'));
  assert.ok(await page.locator('#global-toast').evaluate(el=>{
    const css=getComputedStyle(el);
    return css.pointerEvents==='none' && el.offsetHeight<=34 && css.backgroundColor.endsWith('0.28)');
  }));
  await page.evaluate(()=>showToast('Ошибка загрузки','bi-exclamation-triangle'));
  assert.equal(await page.locator('.lp-download-notice').count(),0);
  await page.evaluate(()=>document.querySelector('#global-toast').classList.add('hidden'));
  const get=()=>page.evaluate(()=>{
    const css=q=>getComputedStyle(document.querySelector(q));
    return {theme:document.documentElement.dataset.theme,
      home:css('#view-vibe').backgroundImage,library:css('#view-library').backgroundImage,
      search:css('#view-search').backgroundImage,settings:css('#view-settings .settings-section').backgroundColor,
      play:css('#btn-full-play').backgroundColor,mini:css('#mini-player').backgroundImage,
      nav:css('.nav-btn.active').color,jam:css('#jam').backgroundColor,queue:css('#queue-panel').backgroundImage,
      eq:css('.eq-slider-fill').backgroundImage,sw:css('#toggle-dynamic-bg + .slider').backgroundColor};
  });
  const themes=page.locator('#theme-choices button'),colors=page.locator('#accent-choices button');
  assert.equal(await themes.count(),12);assert.equal(await colors.count(),12);
  const baseline=await get();
  for(let i=1;i<12;i++){
    await themes.nth(i).click({timeout:4000});
    const after=await get();
    for(const k of ['home','library','search','settings','mini','jam','queue'])
      assert.notEqual(after[k],baseline[k],k+' / '+after.theme);
  }
  assert.equal(baseline.play,'rgb(29, 185, 84)');
  const beforeAccent=await get();
  await colors.nth(5).click();
  const after=await get();
  for(const k of ['play','mini','nav','eq','sw']) assert.notEqual(after[k],beforeAccent[k],k);
  assert.equal(after.play,'rgb(29, 185, 84)');
  await page.reload();await show();
  assert.equal((await get()).theme,'steel');assert.equal((await get()).play,after.play);
  for (const [width,height] of [[320,680],[390,844],[800,390],[1280,720]]) {
    await page.setViewportSize({width,height});
    assert.ok(await page.evaluate(()=>['theme-choices','accent-choices'].every(id=>{
      const el=document.getElementById(id);
      return el.clientWidth>0 && el.scrollWidth<=el.clientWidth+1 &&
        [...el.children].every(b=>b.scrollWidth<=b.clientWidth+1);
    })), 'overflow '+width);
  }
  await page.locator('#theme-reset').click();
  assert.equal((await get()).theme,'graphite');
  async function loadSpectrum(){
    await page.evaluate(()=>{
      const full=document.querySelector('#full-player');
      full.style.display='flex';full.classList.remove('translateY-100');
      const ac=new AudioContext(),node=ac.createGain();
      const p=new EventTarget();
      Object.assign(window,{playerA:p,playerB:new EventTarget(),activePlayer:p,eqAudioCtx:ac,eqFilters:[node],
        initEqualizerAudioNode(){},ensureAudioContextResumed(){ac.resume()}});
      p.paused=true;
      window.noise=()=>{
        const signal=ac.createBuffer(1,ac.sampleRate,ac.sampleRate);
        const samples=signal.getChannelData(0);
        for(let i=0;i<samples.length;i++)samples[i]=Math.random()-.5;
        const src=ac.createBufferSource();src.buffer=signal;src.loop=true;src.connect(node);src.start();
        const silent=ac.createGain();silent.gain.value=0;node.connect(silent);silent.connect(ac.destination);
        p.paused=false;p.dispatchEvent(new Event('play'));
      };
    });
    await page.addScriptTag({content:fs.readFileSync(root+'visualizer.js','utf8')});
  }
  await loadSpectrum();
  await page.evaluate(()=>{
    Object.assign(window,{state:{isPlaying:false,tracks:[{id:1,title:'Like'}],currentTrack:{id:5},token:'test'},dom:{fullCover:document.getElementById('full-cover')},
      isCrossfading:false,playbackRequestId:1,showToast(){},FckNative:{request(op,arg){if(op==='lp-backup')window.backup=arg}},
      LibertyJam:{page(k,v){window.catalog=JSON.parse(v)},refreshLibrary(){},inCar(){return false}},
      readHomeRecentTracks:()=>[{id:3,title:'Recent'}],getDownloadedTrackRegistry:()=>[{id:2,fileName:'test',title:'Offline'}],
      YandexClient:{getPlaylists:async()=>({playlists:[{kind:3,uid:7,title:'List'}]}),getPlaylist:async()=>({tracks:[{id:4,title:'Track'}]})},
      formatArtistName:String,updatePlaybackContextHeader(){},playQueueTrack(t){window.chosen=t.id},
      playDownloadedTrack(id){window.chosen=id},startVibe(){window.chosen='wave'}});
    localStorage.setItem('ym_token','private');
  });
  for(const name of ['car-library.js','plus.js'])await page.addScriptTag({content:fs.readFileSync(root+name,'utf8')});
  await show();
  await page.setViewportSize({width:360,height:720});
  const likes=page.locator('#lp_cacheLikes');
  assert.equal(await likes.isChecked(),true);
  await likes.tap({timeout:4000});
  assert.equal(await page.evaluate(()=>localStorage.getItem('lp_cacheLikes')),'0');
  assert.equal(await likes.isChecked(),false);
  await likes.tap({timeout:4000});
  assert.equal(await page.evaluate(()=>localStorage.getItem('lp_cacheLikes')),'1');
  const pick=async(id,value)=>{
    const field=page.locator('#'+id);
    await field.tap({timeout:4000});
    const menu=page.locator('#lp-picker[open]');
    await menu.locator('[data-value="'+value+'"]').tap({timeout:4000});
    assert.equal(await menu.count(),0);
    assert.equal(await field.evaluate(b=>b.value),value);
    if(id!=='lp-timer')assert.equal(await page.evaluate(k=>localStorage.getItem(k),id),value);
  };
  for(const [id,value] of Object.entries({lp_skip:'15',lp_buffer:'5',lp_style:'circle',lp_color:'#80eaff',lp_opacity:'75',lp_sensitivity:'150','lp-timer':'10'}))await pick(id,value);
  await pick('lp-timer','0');
  await page.locator('#lp_style').tap();
  await page.locator('#lp-picker button:last-child').tap();
  assert.equal(await page.evaluate(()=>localStorage.getItem('lp_style')),'circle');
  console.log('Settings touch selection, persistence and cancellation passed');
  await page.locator('#lp-styles [data-look="night"]').tap({timeout:4000});
  assert.equal(await page.evaluate(()=>localStorage.getItem('lp_look')),'night');
  await page.evaluate(()=>{document.querySelector('#full-player').style.display='';document.querySelector('#btn-lyrics').classList.remove('hidden')});
  for(const [width,height] of [[360,720],[800,390]]){
    await page.setViewportSize({width,height});
    for(const style of ['disc','night','paper','classic']){
      await page.locator('#lp-look').tap({timeout:4000});
      await page.locator('#lp-looks-dialog [data-look="'+style+'"]').tap({timeout:4000});
      assert.equal(await page.evaluate(()=>document.documentElement.dataset.playerLook),style);
      assert.ok(await page.evaluate(()=>['btn-full-play','btn-queue','btn-lyrics','lp-look','full-cover'].every(id=>{
        const r=document.getElementById(id).getBoundingClientRect();
        return r.width>0 && r.height>0 && r.left>=-1 && r.right<=innerWidth+1 && r.bottom<=innerHeight+1 && r.top>=-1;
      })),style+' layout '+width);
    }
  }
  console.log('Four player presets and in-player touch controls passed');
  await page.evaluate(()=>document.querySelector('#full-player').style.display='flex');
  await page.setViewportSize({width:1280,height:720});
  for(const [key,expected] of [['lib:liked',1],['lib:recent',3],['lib:offline',2],['lib:lists',4]]){
    assert.equal(await page.evaluate(async k=>{
      await libCar(k);if(k==='lib:lists')await libCar(catalog[0][0]);
      await libCar(catalog[0][0]);return chosen;
    },key),expected);
  }
  await page.evaluate(()=>{document.querySelector('#lp-save').click()});
  assert.ok(!(await page.evaluate(()=>backup)).includes('private'));
  await page.evaluate(()=>{plusEvent('history',JSON.stringify([{name:'Release',body:'<script>test</script>'}]))});
  assert.equal(await page.locator('#lp-history script').count(),0);
  assert.deepEqual(await page.evaluate(async()=>{
    window.isLibertyJamGuest=()=>true;
    const commands=[];
    window.jamControl=c=>commands.push(c);
    await libCar('lib:offline');await libCar(catalog[0][0]);await libCar('car:wave');
    if(lpRecover(playerA,10))throw Error('Guest recovery');
    window.isLibertyJamGuest=()=>false;
    return commands;
  }),['select:2','wave']);
  await page.evaluate(()=>{
    Object.assign(window,{lastAudioSampleTime:0,fetchTrackStream:async()=>({streamUrl:'mock'})});
    Object.assign(playerA,{load(){},play:async()=>{}});
    if(!lpRecover(playerA,12))throw Error('Recovery');
    window.dispatchEvent(new Event('online'));
  });
  await page.waitForFunction(()=>lastAudioSampleTime===12,null,{timeout:3000});
  const spectrum=page.locator('#track-spectrum');
  await page.evaluate(()=>window.noise());
  await page.waitForFunction(()=>!document.querySelector('#track-spectrum').hidden,{},{timeout:5000});
  assert.ok(await spectrum.evaluate(c=>c.getContext('2d').getImageData(0,0,c.width,c.height).data.some(v=>v>0)));
  for(const style of ['wave','circle','pulse','bars']){
    await page.evaluate(v=>{const el=document.querySelector('#lp_style');el.value=v;el.onchange()},style);
    await page.waitForTimeout(140);
    assert.ok(await spectrum.evaluate(c=>c.getContext('2d').getImageData(0,0,c.width,c.height).data.some(v=>v>0)));
  }
  await page.evaluate(()=>document.querySelector('#full-player').classList.add('lyrics-mode'));
  assert.ok(await spectrum.evaluate(c=>c.hidden));
  await page.evaluate(()=>document.querySelector('#full-player').classList.remove('lyrics-mode'));
  await page.waitForFunction(()=>!document.querySelector('#track-spectrum').hidden,{},{timeout:5000});
  await page.evaluate(()=>{playerA.paused=true;playerA.dispatchEvent(new Event('pause'))});
  assert.ok(await spectrum.evaluate(c=>c.hidden));
  await page.evaluate(()=>document.querySelector('#toggle-visualizer').click());
  await page.reload();await loadSpectrum();
  assert.equal(await page.locator('#toggle-visualizer').isChecked(),false);
  assert.deepEqual(errors,[]);
  console.log('12 themes and 12 accents checked, with persistence and layout tests');
 }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
