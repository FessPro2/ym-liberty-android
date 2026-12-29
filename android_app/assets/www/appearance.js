// Apply saved colors before the first frame, even when launched by Android Auto.
(() => {
  const themes = [
    // key, label, background, panel, highlight, suggested accent
    ['graphite','Графит','#0b0c0f','#1c1e23','#363944','#ffffff'],
    ['oled','AMOLED','#000000','#101010','#252525','#ffffff'],
    ['midnight','Полночь','#070d21','#131f40','#2c447e','#85baff'],
    ['ocean','Океан','#031622','#0b2b3c','#10516c','#60e1ff'],
    ['mint','Мята','#051916','#10342e','#195b4d','#60ecc1'],
    ['forest','Лес','#0b160e','#192e1d','#335c34','#aaea74'],
    ['iris','Ирис','#150d27','#291d45','#503680','#c3a2ff'],
    ['plum','Слива','#200c20','#391935','#652a5c','#ff9bd6'],
    ['cherry','Вишня','#20090f','#3e151e','#76273b','#ff2d55'],
    ['sunset','Закат','#211009','#402017','#7d3822','#ffab72'],
    ['coffee','Кофе','#19110d','#30221b','#57402f','#ffdb8d'],
    ['steel','Сталь','#121b25','#223343','#405773','#aeb8ff']
  ];
  const accents = [
    ['Белый','#ffffff'], ['Лаванда','#aeb8ff'], ['Синий','#85baff'],
    ['Голубой','#60e1ff'], ['Бирюза','#60ecc1'], ['Зелёный','#1db954'],
    ['Лайм','#aaea74'], ['Мёд','#ffdb8d'], ['Персик','#ffab72'],
    ['Красный','#ff2d55'], ['Розовый','#ff9bd6'],
    ['Сирень','#c3a2ff']
  ];
  const root=document.documentElement;
  const read=k=>{try{return localStorage.getItem(k);}catch(_){return null;}};
  const save=(k,v)=>{try{localStorage.setItem(k,v);}catch(_){}};
  const rgb=hex=>hex.slice(1).match(/../g).map(x=>parseInt(x,16));
  const mix=(a,b,t)=>'rgb('+rgb(a).map((v,i)=>Math.round(v*(1-t)+rgb(b)[i]*t)).join(',')+')';
  let theme=themes.find(t=>t[0]===read('ym_theme'))||themes[0];
  let accent=accents.find(c=>c[1]===read('ym_accent_color'))?.[1]||theme[5];
  const set=(key,value)=>root.style.setProperty('--'+key,value);
  function paint() {
    const [key,,bg,card,glow]=theme;
    root.dataset.theme=key;
    set('bg-color',bg);
    set('surface-color',card);
    set('surface-color-light',mix(card,glow,.54));
    set('theme-glow',glow);
    set('theme-base-rgb',rgb(bg).join(','));
    set('theme-panel-rgb',rgb(card).join(','));
    set('theme-line',mix(card,'#ffffff',.14));
    set('theme-top',key==='oled'?bg:mix(glow,accent,.07));
    set('accent-color',accent);
    set('accent-hover',mix(accent,'#ffffff',.16));
    set('accent-text',mix(accent,'#ffffff',.36));
    set('accent-soft',mix(card,accent,.17));
    set('accent-rgb',rgb(accent).join(','));
    set('text-secondary',mix(card,'#ffffff',.70));
    set('text-tertiary',mix(card,'#ffffff',.59));
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content',bg);
    root.dataset.dynamic=String(read('ym_dynamic_bg')!=='false');
  }
  paint();

  document.addEventListener('DOMContentLoaded',()=>{
    const choices=document.getElementById('theme-choices');
    const colors=document.getElementById('accent-choices');
    const dynamic=document.getElementById('toggle-dynamic-bg');
    if (!choices || !colors) return;
    function refresh(persist=true) {
      if (persist) {save('ym_theme',theme[0]);save('ym_accent_color',accent);}
      paint();
      for (const b of choices.children) b.setAttribute('aria-pressed',String(b.value===theme[0]));
      for (const b of colors.children) b.setAttribute('aria-pressed',String(b.value===accent));
      document.getElementById('accent-name').textContent=accents.find(c=>c[1]===accent)[0];
    }
    function button(container,label,value,select) {
      const b=document.createElement('button');
      b.type='button'; b.value=value; b.title=label;
      b.setAttribute('aria-label',label);
      b.addEventListener('click',()=>{select();refresh();});
      container.appendChild(b);
      return b;
    }
    for (const t of themes) {
      const b=button(choices,t[1],t[0],()=>{if (theme!==t) {theme=t;accent=t[5];}});
      b.style.setProperty('--preview',t[2]);
      b.style.setProperty('--preview-panel',t[3]);
      b.style.setProperty('--preview-glow',t[4]);
      b.style.setProperty('--preview-accent',t[5]);
      b.innerHTML='<span class="theme-sample" aria-hidden="true"><i></i></span><span>'+t[1]+'</span>';
    }
    for (const [label,color] of accents) {
      const b=button(colors,label,color,()=>{accent=color;});
      b.style.setProperty('--swatch',color);
    }
    document.getElementById('theme-reset').onclick=()=>{
      theme=themes[0];accent=theme[5];refresh();
    };
    dynamic?.addEventListener('change',()=>{root.dataset.dynamic=String(dynamic.checked);});
    refresh(false);
  },{once:true});
})();
