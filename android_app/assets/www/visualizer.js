// A read-only tap on the existing dual-player EQ output. Never route audio through this canvas.
(() => {
  const panel=document.getElementById('full-player');
  const cover=document.getElementById('full-cover');
  const canvas=document.getElementById('track-spectrum');
  const toggle=document.getElementById('toggle-visualizer');
  const ctx=canvas.getContext('2d');
  if(!ctx)return;
  const key='ym_track_spectrum';
  try{toggle.checked=localStorage.getItem(key)!=='off';}catch(_){}
  let frame=0,last=0,source,analyser,bins,ink,w,h;
  let style='bars',opacity=1,sensitivity=1,accent;
  function options(){
    style=localStorage.getItem('lp_style')||'bars';
    opacity=Number(localStorage.getItem('lp_opacity')||100)/100;
    sensitivity=Number(localStorage.getItem('lp_sensitivity')||100)/100;
    canvas.style.opacity=opacity;
    if(frame)layout();
  }
  window.addEventListener('spectrum-options',options);
  options();
  const levels=new Float32Array(44);
  const peaks=new Float32Array(44);
  const ranges=[];
  function layout(){
    const width=cover.offsetWidth,height=cover.offsetHeight;
    if(!width||!height)return;
    w=width;h=style==='circle'||style==='pulse'?height:Math.round(height*.285);
    canvas.style.setProperty('--disc-radius',(Math.min(width,height)/2-9)+'px');
    canvas.style.setProperty('--disc-y',(h-height/2)+'px');
    const scale=Math.min(2,window.devicePixelRatio||1);
    canvas.width=Math.round(w*scale);canvas.height=Math.round(h*scale);
    Object.assign(canvas.style,{left:cover.offsetLeft+'px',top:(cover.offsetTop+height-h)+'px',
      width:w+'px',height:h+'px',transformOrigin:'50% '+(h-height/2)+'px'});
    ctx.setTransform(scale,0,0,scale,0,0);
    accent=getComputedStyle(document.documentElement).getPropertyValue('--accent-color').trim()||'#1ed760';
    const custom=localStorage.getItem('lp_color');
    if(/^#[a-f0-9]{6}$/i.test(custom))accent=custom;
    ink=ctx.createLinearGradient(0,h*.88,0,h*.09);
    ink.addColorStop(0,accent);ink.addColorStop(.82,'#f8fffe');
    canvas.style.background=h===height?'radial-gradient(transparent 25%,#0004 46%,transparent 68%)':'linear-gradient(transparent,rgba(0,0,0,.2) 42%,rgba(0,0,0,.67))';
  }
  function stop(){
    cancelAnimationFrame(frame);frame=0;last=0;
    canvas.hidden=true;levels.fill(0);peaks.fill(0);
    if(analyser){try{source.disconnect(analyser);}catch(_){}analyser=null;}
  }
  function visible(){
    return toggle.checked && !document.hidden && !panel.classList.contains('translateY-100') &&
      !panel.classList.contains('lyrics-mode') && !window.isLibertyJamGuest?.() &&
      typeof activePlayer!=='undefined' && !activePlayer.paused && !activePlayer.ended;
  }
  function sync(){
    if(!visible()){stop();return;}
    if(frame)return;
    try{
      initEqualizerAudioNode();
      if(!eqAudioCtx||!eqFilters.length)return;
      ensureAudioContextResumed();
      source=eqFilters[eqFilters.length-1];
      analyser=eqAudioCtx.createAnalyser();
      analyser.fftSize=1024;analyser.smoothingTimeConstant=.65;
      analyser.minDecibels=-89;analyser.maxDecibels=-18;
      bins=new Uint8Array(analyser.frequencyBinCount);
      ranges.length=0;
      const hz=eqAudioCtx.sampleRate/analyser.fftSize;
      for(let i=0;i<=levels.length;i++){
        ranges.push(Math.min(bins.length-1,Math.max(i+1,Math.round(40*Math.pow(375,i/levels.length)/hz))));
      }
      source.connect(analyser);
      layout();frame=requestAnimationFrame(draw);
    }catch(_){stop();}
  }
  function draw(now){
    if(!visible()){stop();return;}
    frame=requestAnimationFrame(draw);
    if(now-last<32 || !w)return;
    const dt=Math.min(.09,(now-last)/1000);last=now;
    analyser.getByteFrequencyData(bins);
    ctx.clearRect(0,0,w,h);
    const step=w*.88/levels.length,base=h*.82,bar=step*.54;
    let energy=0;
    for(let i=0;i<levels.length;i++){
      let v=0;
      for(let k=ranges[i];k<ranges[i+1];k++)v=Math.max(v,bins[k]);
      const t=i/(levels.length-1);
      const power=Math.pow(Math.min(1,sensitivity*v/255),1.55)*(.77+.23*Math.sin(Math.PI*t));
      levels[i]+=(power-levels[i])*(power>levels[i] ? .68 : .22);
      peaks[i]=Math.max(levels[i],peaks[i]-dt*.65);
      energy+=levels[i];
      if(style!=='bars')continue;
      const x=w*.06+(i+.5)*step,amp=levels[i]*h*.78;
      ctx.strokeStyle=ink;ctx.lineWidth=bar;ctx.lineCap='round';
      ctx.beginPath();ctx.moveTo(x,base);ctx.lineTo(x,base-Math.max(1,amp));ctx.stroke();
      if(peaks[i]-levels[i]>.07){
        ctx.fillStyle='rgba(255,255,255,.82)';
        ctx.fillRect(x-bar/2,base-peaks[i]*h*.78,bar,1.4);
      }
    }
    ctx.strokeStyle=ink;ctx.lineWidth=2.5;
    if(style==='wave'){
      for(const sign of [-1,1]){
        ctx.beginPath();ctx.moveTo(0,h*.59);
        for(let i=0;i<levels.length;i++){
          const t=i/(levels.length-1);
          const y=h*(.59+sign*.38*levels[i]*Math.sin(t*Math.PI));
          ctx.lineTo(w*t,y);
        }
        ctx.stroke();ctx.fillStyle=ink;ctx.globalAlpha=.22;ctx.fill();ctx.globalAlpha=1;
      }
    }else if(style==='circle'||style==='pulse'){
      const r=Math.min(w,h)*.34;
      ctx.save();ctx.translate(w/2,h/2);ctx.strokeStyle=accent;
      if(style==='circle'){
        for(let i=0;i<88;i++){
          const a=i*Math.PI/44,extent=r*(1+.31*levels[i<44?i:87-i]);
          ctx.beginPath();ctx.moveTo(r*Math.sin(a),r*Math.cos(a));
          ctx.lineTo(extent*Math.sin(a),extent*Math.cos(a));ctx.stroke();
        }
      }else{
        const bass=(levels[0]+levels[1]+levels[2]+levels[3])/4;
        for(let i=0;i<3;i++){
          ctx.beginPath();ctx.globalAlpha=.95-i*.25;ctx.lineWidth=1+i;
          ctx.arc(0,0,r*(.75+i*.12+bass*.24),0,Math.PI*2);ctx.stroke();
        }
      }
      ctx.restore();
    }
    canvas.hidden=energy<.015;
  }
  toggle.addEventListener('change',()=>{
    try{localStorage.setItem(key,toggle.checked?'on':'off');}catch(_){}
    sync();
  });
  for(const p of [playerA,playerB])for(const event of ['play','playing','pause','ended','emptied'])p.addEventListener(event,sync);
  document.addEventListener('visibilitychange',sync);
  window.addEventListener('pagehide',stop);
  window.addEventListener('pageshow',sync);
  window.addEventListener('resize',layout);
  new MutationObserver(sync).observe(panel,{attributes:true,attributeFilter:['class']});
  new MutationObserver(()=>{if(frame)layout();}).observe(document.documentElement,{attributes:true,attributeFilter:['style','data-theme']});
  new MutationObserver(()=>{
    canvas.style.transform=cover.style.transform;
    canvas.style.transition=cover.style.transition;
    canvas.style.opacity=opacity*Number(cover.style.opacity||1);
  }).observe(cover,{attributes:true,attributeFilter:['style']});
  if(window.ResizeObserver){
    const resize=new ResizeObserver(()=>{if(frame)layout();});
    resize.observe(cover);resize.observe(cover.parentElement);
  }
  sync();
})();
