/* Presentation-only celebration. No account, league or scoring data is read here. */
(() => {
  'use strict';
  const animated = 'iceman-player.webp';
  const still = 'iceman-player-still.png';
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let stop = null;
  function preload() {
    const image = new Image();
    image.src = motion.matches ? still : animated;
  }
  function play(trigger) {
    if (stop) return;
    const reduced = motion.matches;
    const duration = reduced ? 2000 : 8000;
    const template = document.createElement('template');
    template.innerHTML = `<div id="scc-iceman" role="dialog" aria-modal="true" aria-label="Iceman celebration"><div class="ice"></div><div class="ice-edges"></div><svg class="crystals" aria-hidden="true" viewBox="0 0 1000 1000" preserveAspectRatio="none"><g stroke="#d6f4ff" stroke-width="1.2" fill="none" vector-effect="non-scaling-stroke"><path d="M0 0L70 67 100 130 150 166M70 67L108 40 145 40M100 130L55 155 30 196M0 200L48 245 65 315M48 245L82 238 116 207M1000 0L927 79 910 139 858 180M927 79L878 60 835 60M910 139L948 188 970 240M1000 725L946 779 930 850 882 898M946 779L907 749 873 750M1000 1000L932 934 882 898 815 900M0 1000L70 934 98 855 153 822M70 934L121 955 170 945M98 855L59 810 20 782"/><path d="M0 38L55 18 90 20M0 95L31 69 70 67M1000 100L965 65 927 79M0 950L42 932 70 934M1000 950L961 932 932 934" opacity=".55"/></g></svg><canvas data-iceman="snowBack" class="snow" aria-hidden="true"></canvas><div class="figure" aria-hidden="true"><img data-iceman="player" alt=""></div><div class="mist"></div><canvas data-iceman="snowFront" class="snow" aria-hidden="true"></canvas><button class="skip" data-iceman="skip">Skip celebration <span aria-hidden="true">&times;</span></button><span class="iceman-sr">Celebration playing. Use Skip or Escape to return.</span></div>`;
    const overlay = template.content.firstElementChild;
    overlay.classList.toggle('reduced', reduced);
    const player = overlay.querySelector('[data-iceman="player"]');
    const skip = overlay.querySelector('[data-iceman="skip"]');
    const canvases = [...overlay.querySelectorAll('canvas')];
    const ctxs = canvases.map(c => c.getContext('2d'));
    const events = new AbortController();
    const signal = events.signal;
    const savedOverflow = document.body.style.overflow;
    const previousFocus = trigger || document.activeElement;
    const siblings = [...document.body.children].filter(el => !['SCRIPT', 'STYLE', 'LINK'].includes(el.tagName));
    const previousInert = siblings.map(el => [el, el.inert]);
    let raf=0,timer=0,active=true,previous=0,deadline=0,w=0,h=0,particles=[[],[]];
    function finish() {
      if (!active) return;
      active = false;
      stop = null;
      clearTimeout(timer);
      cancelAnimationFrame(raf);
      events.abort();
      player.removeAttribute('src');
      overlay.remove();
      previousInert.forEach(([el, value]) => { el.inert = value; });
      document.body.style.overflow = savedOverflow;
      if (previousFocus?.isConnected) previousFocus.focus({preventScroll:true});
    }
    stop = finish;
    // Fail closed: a missing image or canvas must not strand the dashboard.
    try {
      player.addEventListener('error', () => { player.hidden = true; }, {signal});
      player.src = reduced ? still : animated;
      document.body.append(overlay);
      previousInert.forEach(([el]) => { el.inert = true; });
      document.body.style.overflow = 'hidden';
      skip.focus({preventScroll:true});
      deadline = performance.now() + duration;
      timer = setTimeout(finish, duration);
      skip.addEventListener('click', finish, {signal});
      window.addEventListener('keydown', event => {
        if (event.key === 'Escape') { event.preventDefault(); finish(); }
        else if (event.key === 'Tab') { event.preventDefault(); skip.focus(); }
      }, {signal});
      window.addEventListener('resize', () => { if (active && !reduced) resizeSnow(); }, {signal});
      document.addEventListener('visibilitychange', () => { if (document.hidden) finish(); }, {signal});
      motion.addEventListener('change', finish, {signal});
      window.addEventListener('pagehide', finish, {signal});
      if (!reduced) { resizeSnow(); previous=performance.now(); raf=requestAnimationFrame(drawSnow); }
    } catch (error) {
      finish();
      console.warn('Iceman celebration unavailable:', error);
    }
function resizeSnow(){w=window.innerWidth;h=window.innerHeight;const dpr=Math.min(devicePixelRatio||1,1.5);canvases.forEach((c,i)=>{c.width=Math.ceil(w*dpr);c.height=Math.ceil(h*dpr);ctxs[i]?.setTransform(dpr,0,0,dpr,0,0)});particles=[0,1].map(layer=>Array.from({length:Math.round(Math.min(190,Math.max(50,w*h/6900))*(layer?0.38:0.92))},()=>{const r=layer?1.7+Math.random()*2.4:.65+Math.random()*1.6;return{x:Math.random()*w,y:Math.random()*h,r,vy:(layer?66:40)+Math.random()*75,vx:-17+Math.random()*38,phase:Math.random()*Math.PI*2,opacity:.32+Math.random()*.64,flake:Math.random()<(layer?.24:.09)}}))}
function drawSnow(now){if(!active)return;if(now>=deadline){finish();return}const dt=Math.min((now-previous)/1000,.05);previous=now;ctxs.forEach((ctx,layer)=>{if(!ctx)return;ctx.clearRect(0,0,w,h);for(const p of particles[layer]){p.y+=p.vy*dt;p.x+=(p.vx+Math.sin(now/1100+p.phase)*18)*dt;if(p.y>h+12){p.y=-12;p.x=Math.random()*w}if(p.x< -16)p.x=w+16;if(p.x>w+16)p.x=-16;ctx.globalAlpha=p.opacity;ctx.strokeStyle='#e9f8ff';ctx.fillStyle='#eefaff';ctx.lineWidth=.75;if(p.flake){ctx.save();ctx.translate(p.x,p.y);ctx.rotate(now*.00024+p.phase);ctx.beginPath();for(let j=0;j<3;j++){const a=j*Math.PI/3;const x=Math.cos(a)*p.r*1.8,y=Math.sin(a)*p.r*1.8;ctx.moveTo(-x,-y);ctx.lineTo(x,y)}ctx.stroke();ctx.restore()}else{ctx.beginPath();ctx.arc(p.x,p.y,p.r,0,Math.PI*2);ctx.fill()}}ctx.globalAlpha=1});raf=requestAnimationFrame(drawSnow)}
  }
  window.SCCIceman = Object.freeze({play, preload, cancel: () => stop?.()});
})();
