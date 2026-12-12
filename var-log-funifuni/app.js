'use strict';
const $ = selector => document.querySelector(selector);
const slides = Array.from(document.querySelectorAll('#stage section'));
const modal = $('dialog');
const number = n => String(n).padStart(2, '0');
const hashIndex = () => /^#[1-8]$/.test(location.hash) ? Number(location.hash.slice(1)) - 1 : 0;
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
let current = hashIndex(), auto = !reduceMotion.matches, sound = true, audio;
let timer, progress, held = false, lastTick = 0, remaining = 0;
const stage = $('#stage');
try { sound = localStorage.getItem('funifuni-sound') !== 'off'; } catch {}

function pressed(button, state, icon, label) {
  button.setAttribute('aria-pressed', String(state));
  button.querySelector('use').setAttribute('href', '#' + icon);
  button.querySelector('span').textContent = label;
}
function paintSound() {
  pressed($('#audio'), sound, sound ? 'loud' : 'sound', sound ? 'SE ON' : 'SE OFF');
}
// Trigger the short effects from the visual events, so a held frame also holds its cue.
const cues = [
  ['.sky .obi', 'enter', 'swoop'],
  ['.hp', 'exhaust', 'drop'],
  ['.gauge strong', 'pop', 'bubble'],
  ['.banner dl div', 'enter', 'key'],
  ['.rapper h2', 'hit', 'punch'],
  ['.bubbles i:first-child', 'pop', 'blip'],
  ['.bubbles i:nth-child(2)', 'pop', 'pip'],
  ['.bubbles i:last-child', 'pop', 'bubble'],
  ['.dusk h2', 'enter', 'paper'],
  ['.stress .art', 'shake', 'snap'],
  ['.night .link', 'enter', 'shine']
];

// Make each one-shot on demand. There is no continuous audio source.
function samples(name, rate) {
  const data = new Float32Array(Math.ceil(rate*.30));
  let end = 0, seed = 8167;
  const sin = Math.sin;
  const noise = () => (seed = (Math.imul(seed,1664525)+1013904223)>>>0)/2147483648-1;
  function layer(start, length, volume, wave) {
    const at = Math.round(start*rate), size=Math.floor(length*rate);
    for(let k=0;k<size;k++) {
      const t=k/rate;
      const fade=Math.min(1,t/.002,(length-t)/.008);
      data[at+k]+=volume*fade*wave(t,t/length);
    }
    end=Math.max(end,at+size);
  }
  function sweep(at,len,amp,from,to,decay=4){
    let phase = 0;
    layer(at,len,amp,(t,u)=>{
      phase+=2*Math.PI/rate*(to+(from-to)*(1-u)**3);
      return (sin(phase)+.13*sin(phase*2))*Math.exp(-decay*u);
    });
  }
  function rustle(at,len,amp,cutoff,attack=0){
    let smooth=0, slow=0;
    layer(at,len,amp,(t,u)=>{
      smooth+=(noise()-smooth)*cutoff;
      slow+=(smooth-slow)*.045;
      return (smooth-slow)*(u<attack ? (u/attack)**2 : Math.exp(-5*(u-attack)));
    });
  }
  switch(name){
    case 'swoop':
      rustle(0,.21,.42,.29,.46);
      sweep(.084,.125,.27,235,86);
      break;
    case 'drop':
      sweep(0,.24,.17,825,122,2.3);
      sweep(.135,.116,.12,170,68);
      break;
    case 'blip': case 'pip': case 'bubble': {
      const f={blip:730,pip:985,bubble:580}[name];
      sweep(0,.112,.19,f*.32,f);
      break;
    }
    case 'key':
      rustle(0,.039,.16,.68);
      sweep(0,.04,.08,1320,860);
      sweep(.012,.045,.06,390,280);
      break;
    case 'punch':
      sweep(0,.19,.32,220,62,5);
      rustle(0,.074,.26,.42);
      break;
    case 'paper':
      rustle(0,.16,.19,.64,.28);
      rustle(.07,.14,.2,.32,.36);
      rustle(.162,.07,.09,.7);
      break;
    case 'snap':
      rustle(0,.06,.32,.75);
      sweep(0,.058,.16,530,214);
      for(const offset of [.027,.04,.071,.119])rustle(offset,.055,.17,.4+noise()*.27);
      break;
    case 'shine':
      sweep(0,.27,.108,1280,1270,5);
      sweep(.002,.112,.047,2875,2830);
      sweep(.047,.24,.065,1905,1900,5);
      break;
  }
  return data.subarray(0,end);
}

const clips = new Map();
const playing = new Set();
function stopEffects() {
  for (const source of playing) source.stop();
  playing.clear();
}
function enableEffects() {
  if (!sound || document.hidden) return;
  const Context = window.AudioContext || window.webkitAudioContext;
  if (!Context) return;
  try {
    audio ??= new Context();
    if (audio.state !== 'running' && navigator.userActivation?.isActive)
      audio.resume().catch(()=>{});
  } catch {}
}
function effect(name) {
  if (!sound || held || modal.open || document.hidden) return;
  enableEffects();
  if (audio?.state !== 'running') return;
  if (!clips.has(name)) {
    const pcm=samples(name,audio.sampleRate);
    const clip=audio.createBuffer(1,pcm.length,audio.sampleRate);
    clip.getChannelData(0).set(pcm);
    clips.set(name,clip);
  }
  const source=audio.createBufferSource();
  source.buffer=clips.get(name);
  source.connect(audio.destination);
  playing.add(source);
  source.onended=()=>playing.delete(source);
  source.start();
}
for (const type of ['pointerup','touchend','keydown','click']) {
  document.addEventListener(type,enableEffects,{capture:true,passive:true});
}
stage.addEventListener('animationstart', event=>{
  if (event.target.closest('section') !== slides[current]) return;
  const cue=cues.find(([selector,anim])=>anim===event.animationName && event.target.matches(selector));
  if(cue) effect(cue[2]);
});
$('#audio').onclick = () => {
  sound=!sound;
  if (sound) effect('blip');
  else stopEffects();
  paintSound();
  try { localStorage.setItem('funifuni-sound',sound?'on':'off'); } catch {}
};
paintSound();
enableEffects();
// Freeze the same clock during a long press, a background tab or an open index.
function schedule(reset = false) {
  const duration = Number(slides[current].dataset.time)*1000;
  const now = performance.now();
  if (timer != null) {
    clearTimeout(timer);
    remaining -= now - lastTick;
    timer = null;
  }
  if (reset) {
    progress?.cancel();
    progress = null;
    remaining = duration;
  }
  const blocked = document.hidden || modal.open || held;
  stage.classList.toggle('frozen', blocked);
  if (blocked) stopEffects();
  if (blocked || !auto) {
    progress?.pause();
    return;
  }
  if (!reduceMotion.matches) {
    if (progress) progress.play();
    else progress = $('#timer').animate([{transform:'scaleX(0)'},{transform:'scaleX(1)'}],{duration,fill:'forwards'});
  }
  lastTick = now;
  timer = setTimeout(() => go(current+1),Math.max(0,remaining));
}
function showAuto() {
  const title = auto ? '一時停止' : '自動再生';
  pressed($('#auto'),auto,auto ? 'pause' : 'play',title);
  $('#auto').title = title;
  $('#auto').setAttribute('aria-label',title);
  $('#status').setAttribute('aria-live',auto ? 'off' : 'polite');
}
$('#auto').onclick = () => {
  auto = !auto;
  showAuto();
  effect('key');
  schedule();
};
reduceMotion.addEventListener('change',() => {
  if (reduceMotion.matches) {
    auto=false;
    showAuto();
    schedule(true);
  }
});
document.addEventListener('visibilitychange', () => schedule());
showAuto();

function go(index, initial = false) {
  const next = (index + slides.length) % slides.length;
  stopEffects();
  if (reduceMotion.matches && !initial) effect('key');

  if (next === current && !initial) {
    slides[next].hidden = true;
    void stage.offsetWidth;
  }
  current = next;
  stage.dataset.scene = slides[current].dataset.image;
  slides.forEach((slide,i) => {
    slide.hidden = i !== current;
    for (const group of [$('#thumbs'),$('#list')])
      group.children[i].setAttribute('aria-current',String(i === current));
  });
  $('#number').textContent = number(current+1);
  $('#status').textContent = (current+1) + ' / 8　' + slides[current].dataset.name;
  if (!initial && location.hash !== '#' + (current+1)) {
    try { history.replaceState(null,'','#' + (current+1)); } catch {}
  }
  schedule(true);
}
slides.forEach((slide,i) => {
  const {image,name} = slide.dataset;
  slide.setAttribute('aria-label',(i+1) + ' / 8　' + name);
  for (const parent of [$('#thumbs'),$('#list')]) {
    const button = document.createElement('button');
    button.title = name;
    button.setAttribute('aria-label', (i+1) + '　' + name);
    const img = new Image();
    img.src = 'img/' + image + '.webp'; img.alt = '';
    button.append(img);
    if (parent === $('#list')) {
      const small = document.createElement('small');
      small.textContent = number(i+1); button.append(small, name);
    }
    button.onclick = () => { if (modal.open) modal.close(); go(i); };
    parent.append(button);
  }
});
$('#index').onclick = () => {
  modal.showModal();
  schedule();
  $('#list').children[current].focus();
};
$('#close').onclick = () => modal.close();
modal.onclose = () => schedule();
modal.onclick = e => {
  const b = modal.getBoundingClientRect();
  if (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom) modal.close();
};

$('#prev').onclick = () => go(current-1);
$('#next').onclick = $('#start').onclick = () => go(current+1);
window.addEventListener('hashchange', () => go(hashIndex()));
window.addEventListener('keydown', e => {
  if (modal.open || e.ctrlKey || e.metaKey || e.altKey) return;
  const interactive = e.target.closest('a,button');
  if (['ArrowRight','ArrowDown','PageDown'].includes(e.key) || (!interactive && [' ','Enter'].includes(e.key))) go(current+1);
  else if (['ArrowLeft','ArrowUp','PageUp'].includes(e.key)) go(current-1);
  else if (e.key === 'Home') go(0);
  else if (e.key === 'End') go(slides.length-1);
  else if (e.key.toLowerCase() === 'r') {
    go(current);
  } else return;
  e.preventDefault();
});
let origin;
function release() {
  origin = null;
  if (held) { held=false; schedule(); }
}
stage.addEventListener('pointerdown', e => {
  if (!e.isPrimary || e.button !== 0 || e.target.closest('button,a')) return;
  origin = {x:e.clientX, y:e.clientY, id:e.pointerId, time:performance.now()};
  held = true;
  stage.setPointerCapture(e.pointerId);
  schedule();
});
stage.addEventListener('pointercancel', release);
stage.addEventListener('lostpointercapture', release);
stage.addEventListener('pointerup', e => {
  if (origin?.id !== e.pointerId) return;
  const dx = e.clientX - origin.x, dy = e.clientY - origin.y;
  const elapsed = performance.now() - origin.time;
  release();
  if (Math.abs(dx) > 38 && Math.abs(dx) > Math.abs(dy)*1.25) go(current + (dx < 0 ? 1 : -1));
  else if (elapsed < 330 && Math.hypot(dx,dy) < 9 && !window.getSelection()?.toString())
    go(current + (e.clientX < innerWidth*.28 ? -1 : 1));
});
stage.addEventListener('dragstart', e => { if (e.target.tagName === 'IMG') e.preventDefault(); });

const full = $('#fullscreen'), root = document.documentElement;
const isFull = () => !!(document.fullscreenElement || document.webkitFullscreenElement);
if (document.fullscreenEnabled || document.webkitFullscreenEnabled) full.hidden = false;
full.onclick = async () => {
  try {
    if (isFull()) await (document.exitFullscreen || document.webkitExitFullscreen).call(document);
    else await (root.requestFullscreen || root.webkitRequestFullscreen).call(root);
  } catch { full.hidden = true; }
};
function paintFull() {
  full.title = isFull() ? '全画面を終了' : '全画面表示';
  full.setAttribute('aria-label',full.title);
  full.querySelector('use').setAttribute('href',isFull() ? '#shrink' : '#expand');
}
document.addEventListener('fullscreenchange',paintFull);
document.addEventListener('webkitfullscreenchange',paintFull);

// Leave space for the X in-app browser panel. ?fit=x and ?fit=full override detection.
const fit = new URLSearchParams(location.search).get('fit');
const fromX = /Twitter/i.test(navigator.userAgent) || /^https?:\/\/(?:[\w-]+\.)*(?:t\.co|x\.com|twitter\.com)(?:\/|$)/i.test(document.referrer);
let compact = fit === 'x' || (fit !== 'full' && fromX && matchMedia('(pointer:coarse)').matches);
function paintFit() {
  $('#site').classList.toggle('compact',compact);
  $('#fit').textContent = compact ? '大きく' : '小さく';
}
$('#fit').hidden = !(fromX || fit);
$('#fit').onclick = () => { compact = !compact; paintFit(); };
paintFit();

for (let i=0;i<20;i++) {
  const bar = document.createElement('i');
  bar.style.animationDelay = -i*.17+'s';
  $('.eq').append(bar);
}
// Bursts use fixed trajectories so replay and quick swipes never accumulate particles.
function burst(parent, type, count, delay) {
  const box = document.createElement('div');
  box.className = 'burst ' + type;
  box.setAttribute('aria-hidden','true');
  for (let i=0; i<count; i++) {
    const piece = document.createElement('i');
    const angle = i * 2.4;
    const reach = 44 + (i*23)%53;
    const style = piece.style;
    style.setProperty('--dx',(Math.cos(angle)*reach).toFixed(2)+'em');
    style.setProperty('--dy',(Math.sin(angle)*reach*.74 - 13).toFixed(2)+'em');
    style.setProperty('--spin', (i%2 ? 1 : -1)*(65+(i*37)%230)+'deg');
    style.setProperty('--wait',(delay+(i%5)*19)+'ms');
    style.setProperty('--size',(1.4+i%4*.7)+'em');
    box.append(piece);
  }
  parent.append(box);
}
burst($('h1'),'opening',26,290);
burst($('.track'),'charge',21,1030);
burst($('.night h2'),'hearts',18,320);

for (const layer of document.querySelectorAll('.sky .art,.night .art,.dusk .art')) {
  for(let i=0;i<14;i++) {
    const fleck=document.createElement('i');
    fleck.style.cssText='left:'+((i*29+3)%100)+'%;top:'+((i*43+2)%100)+'%;animation-delay:-'+i*.35+'s';
    layer.append(fleck);
  }
}
go(current,true);
