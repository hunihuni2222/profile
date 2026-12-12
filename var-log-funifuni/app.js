'use strict';
const $ = selector => document.querySelector(selector);
const slides = Array.from(document.querySelectorAll('#stage section'));
const modal = $('dialog');
const number = n => String(n).padStart(2, '0');
const hashIndex = () => /^#[1-8]$/.test(location.hash) ? Number(location.hash.slice(1)) - 1 : 0;
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
let current = hashIndex(), auto = !reduceMotion.matches, sound = true, audio;
let timer, progress, held = false, lastTick = 0, remaining = 0, rhythm;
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
// Drop blocked sounds instead of queuing them until a visitor touches the page.
function unlockSound() {
  if (sound && audio && audio.state !== 'running') audio.resume().catch(() => {});
}
for (const type of ['pointerup','touchend','keydown','click']) {
  document.addEventListener(type, unlockSound, {capture:true, passive:true});
}
async function chime(notes = [523, 784]) {
  if (!sound || document.hidden) return;
  try {
    audio ??= new (window.AudioContext || window.webkitAudioContext)();
    if (audio.state !== 'running') {
      if (!navigator.userActivation?.isActive) return;
      const requested = performance.now();
      await audio.resume().catch(() => {});
      if (!sound || document.hidden || audio?.state !== 'running' || performance.now()-requested > 350) return;
    }
    notes.forEach((frequency, n) => {
      const t = audio.currentTime + .082 * n;
      const wave = audio.createOscillator(), gain = audio.createGain();
      wave.type = 'triangle';
      wave.frequency.value = frequency;
      gain.gain.setValueAtTime(0,t);
      gain.gain.linearRampToValueAtTime(.12,t+.012);
      gain.gain.exponentialRampToValueAtTime(.0001,t+.21);
      wave.connect(gain).connect(audio.destination);
      wave.start(t); wave.stop(t+.22);
    });
  } catch { sound = false; paintSound(); }
}
$('#audio').onclick = () => {
  sound = !sound;
  if (sound) chime([660,880,1047]);
  else if (audio) {
    audio.close().catch(() => {});
    audio = null;
  }
  paintSound();
  try { localStorage.setItem('funifuni-sound',sound ? 'on' : 'off'); } catch {}
};
paintSound();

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
  chime(auto ? [523,784] : [784,523]);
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
  if (initial || current !== next) {
    const sounds = [[784,1047],[523,392,262],[523,659,784],[392,523,392,784],
      [784,740,784],[523,659,880],[659,784,988],[523,659,784,1047]];
    chime(sounds[next]);
  }
  clearInterval(rhythm);
  if (next === current && !initial) {
    slides[next].hidden = true;
    void stage.offsetWidth;
  }
  current = next;
  stage.dataset.scene = slides[current].dataset.image;
  if (stage.dataset.scene === 'rapper') {
    let beat = 0;
    rhythm = setInterval(() => {
      if (beat >= 6) return clearInterval(rhythm);
      if (!document.hidden && !held && !modal.open) {
        chime([beat%2 ? 196 : 98]);
        beat++;
      }
    }, 460);
  }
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
$('.brand').onclick = e => { e.preventDefault(); go(0); };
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

for (let i=0;i<40;i++) {
  const star = document.createElement('i');
  const x = (i*37+3)%100, y = (i*61+12)%100;
  if (i%7===0) star.classList.add("shine");
  if (x>7 && x<43 && y>8 && y<92) continue;
  star.style.cssText = 'left:'+x+'%;top:'+y+'%;--s:'+(i%7 ? 2+i%2 : 12)+'px;--t:-'+(i%9)*.5+'s';
  $('.stars').append(star);
}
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
burst($('[data-image=follow] figure'),'hearts',26,340);
for (const scene of ['rapper','stress','panic','fly','avatar','sleep','follow']) {
  const section = $('[data-image="'+scene+'"]');
  const back = document.createElement('div');
  back.className = 'aura';
  back.setAttribute('aria-hidden','true');
  section.prepend(back);
}
go(current,true);
