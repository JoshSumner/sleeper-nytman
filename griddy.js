/* Approved V4 sprite and timing; presentation only. */
(() => {
  'use strict';
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  let run = null, context = null, decoded = null, image = null;
  function preload() { image = image || new Image(); image.src = 'griddy-player.webp'; }
  async function audio(r) {
    if (r.reduced) return;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      context = context || new AC();
      const resumed = context.resume();
      if (!decoded) decoded = fetch('griddy-chime.wav').then(response => {
        if (!response.ok) throw Error('Chime unavailable');
        return response.arrayBuffer();
      }).then(bytes => context.decodeAudioData(bytes)).catch(error => { decoded = null; throw error; });
      const [buffer] = await Promise.all([decoded, resumed]);
      if (run !== r) return;
      const remaining = (r.started + 4000 - performance.now()) / 1000;
      if (remaining < -.5) return;
      r.source = context.createBufferSource();
      r.gain = context.createGain();
      r.source.buffer = buffer;
      r.gain.gain.value = r.muted ? 0 : 1;
      r.source.connect(r.gain); r.gain.connect(context.destination);
      r.source.start(context.currentTime + Math.max(0, remaining));
    } catch (_) { /* Audio failure must not interrupt the celebration. */ }
  }
  function cancel() { run?.finish(); }
  function play(trigger) {
    if (run) return;
    const reduced = motion.matches, duration = reduced ? 2000 : 8000;
    const overlay = document.createElement('div');
    overlay.id = 'scc-griddy'; overlay.setAttribute('role','dialog'); overlay.setAttribute('aria-modal','true'); overlay.setAttribute('aria-label','Griddy celebration');
    overlay.classList.toggle('reduced', reduced);
    overlay.innerHTML = '<div class="griddy-player" aria-hidden="true"><div class="griddy-sprite"></div></div><div class="griddy-controls"><button type="button" data-griddy="mute" aria-pressed="false">Mute</button><button type="button" data-griddy="skip">Skip celebration</button></div>';
    const player = overlay.querySelector('.griddy-player'), sprite = overlay.querySelector('.griddy-sprite');
    const mute = overlay.querySelector('[data-griddy="mute"]'), skip = overlay.querySelector('[data-griddy="skip"]');
    mute.hidden = reduced;
    const events = new AbortController(), signal = events.signal;
    const siblings = [...document.body.children].filter(el => !['SCRIPT','STYLE','LINK'].includes(el.tagName)).map(el => [el,el.inert]);
    const overflow = document.body.style.overflow, focus = trigger || document.activeElement;
    const r = { reduced, started: performance.now(), muted:false, raf:0, timer:0, finish };
    run = r;
    function finish() {
      if (run !== r) return;
      run = null; clearTimeout(r.timer); cancelAnimationFrame(r.raf); events.abort();
      try { r.source?.stop(); } catch (_) {}
      try { r.source?.disconnect(); r.gain?.disconnect(); } catch (_) {}
      overlay.remove(); siblings.forEach(([el,value]) => { el.inert = value; });
      document.body.style.overflow = overflow;
      if (focus?.isConnected) focus.focus({preventScroll:true});
    }
    function tick(now) {
      if (run !== r) return;
      const elapsed = Math.max(0,now-r.started), p = Math.min(1,elapsed/duration);
      const w=player.offsetWidth,h=player.offsetHeight,W=overlay.clientWidth,H=overlay.clientHeight;
      const x=reduced?(W-w)/2:W-w*.12-(W+w*.76)*p;
      const y=reduced?(H-h)/2:(H-h)*(.34+.32*p);
      player.style.transform=`translate3d(${x}px,${y}px,0)`;
      player.style.opacity=String(Math.max(0,Math.min(1,p*(reduced?5:14),(1-p)*(reduced?5:14))));
      const f=reduced?7:Math.floor(elapsed%2000/100);
      sprite.style.backgroundPosition=`${(f%5)*25}% ${Math.floor(f/5)*100/3}%`;
      sprite.dataset.frame=String(f);
      if(p>=1) finish(); else r.raf=requestAnimationFrame(tick);
    }
    try {
      document.body.append(overlay); siblings.forEach(([el]) => {el.inert=true;}); document.body.style.overflow='hidden'; skip.focus({preventScroll:true});
      r.timer=setTimeout(finish,duration);
      skip.addEventListener('click',finish,{signal});
      mute.addEventListener('click',()=>{r.muted=!r.muted;mute.textContent=r.muted?'Unmute':'Mute';mute.setAttribute('aria-pressed',String(r.muted));if(r.gain)r.gain.gain.setValueAtTime(r.muted?0:1,context.currentTime);},{signal});
      window.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();finish();}else if(e.key==='Tab'){e.preventDefault();(reduced||document.activeElement===mute?skip:mute).focus();}},{signal});
      document.addEventListener('visibilitychange',()=>{if(document.hidden)finish();},{signal});
      window.addEventListener('pagehide',finish,{signal}); motion.addEventListener('change',finish,{signal});
      audio(r); tick(r.started);
    } catch (_) { finish(); }
  }
  window.SCCGriddy=Object.freeze({play,preload,cancel});
})();
