import { resolvePublicAsset } from './publicAsset';

let audioCtx: AudioContext | null = null;
let downBuffer: AudioBuffer | null = null;
let upBuffer: AudioBuffer | null = null;
let clickBuffer: AudioBuffer | null = null;
let preloadStarted = false;

const SOUND_ENABLED_KEY = 'supercanvas-sound-enabled';
const SOUND_DOWN = 'extracted_1.mp3';
const SOUND_UP = 'extracted_2.mp3';
const SOUND_CLICK = 'clack.wav';

let soundEnabledCache: boolean | null = null;

export function getSoundEnabled(): boolean {
  if (soundEnabledCache !== null) return soundEnabledCache;
  if (typeof window === 'undefined') return true;
  try {
    const raw = window.localStorage.getItem(SOUND_ENABLED_KEY);
    soundEnabledCache = raw === null ? true : raw === 'true';
  } catch {
    soundEnabledCache = true;
  }
  return soundEnabledCache;
}

export function setSoundEnabled(enabled: boolean): void {
  soundEnabledCache = enabled;
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SOUND_ENABLED_KEY, String(enabled));
    window.dispatchEvent(new CustomEvent('supercanvas-sound-change', { detail: { enabled } }));
  } catch {
    // ignore storage errors
  }
}

function loadAudioBuffer(filename: string, assignBuffer: (buffer: AudioBuffer) => void, label: string) {
  fetch(resolvePublicAsset(`sound/${filename}`))
    .then(res => res.arrayBuffer())
    .then(buf => audioCtx!.decodeAudioData(buf))
    .then(decodedBuf => {
      assignBuffer(decodedBuf);
    })
    .catch(err => console.error(`Failed to load ${label} audio`, err));
}

function preloadAudioBuffers() {
  if (preloadStarted || !audioCtx) return;
  preloadStarted = true;

  loadAudioBuffer(SOUND_DOWN, buffer => {
    downBuffer = buffer;
  }, 'down');

  loadAudioBuffer(SOUND_UP, buffer => {
    upBuffer = buffer;
  }, 'up');

  loadAudioBuffer(SOUND_CLICK, buffer => {
    clickBuffer = buffer;
  }, 'click');
}

function initAudio() {
  if (!audioCtx) {
    audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
  }
  if (audioCtx.state === 'suspended') {
    void audioCtx.resume().catch(() => {});
  }
  preloadAudioBuffers();
  return audioCtx;
}

function warmUpAudio() {
  if (!getSoundEnabled()) return;
  try {
    initAudio();
  } catch (e) {
    console.warn('Audio warm-up failed', e);
  }
}

export function playThock(type: 'down' | 'up' = 'down') {
  if (!getSoundEnabled()) return;
  try {
    const ctx = initAudio();
    if (!ctx) return;

    const buffer = type === 'down' ? downBuffer : upBuffer;
    if (!buffer) return;

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = 1.0;

    const gainNode = ctx.createGain();
    gainNode.gain.value = 0.85;

    source.connect(gainNode);
    gainNode.connect(ctx.destination);
    source.start(0);
  } catch (e) {
    console.warn('Audio play failed', e);
  }
}

export function playClick() {
  if (!getSoundEnabled()) return;
  try {
    const ctx = initAudio();
    if (!ctx || !clickBuffer) return;

    const source = ctx.createBufferSource();
    source.buffer = clickBuffer;

    const gainNode = ctx.createGain();
    gainNode.gain.value = 0.65;

    source.connect(gainNode);
    gainNode.connect(ctx.destination);
    source.start(0);
  } catch (e) {
    console.warn('Audio play click failed', e);
  }
}

if (typeof window !== 'undefined') {
  const unlockAudio = () => {
    warmUpAudio();
    window.removeEventListener('pointerdown', unlockAudio, true);
    window.removeEventListener('keydown', unlockAudio, true);
  };

  window.addEventListener('pointerdown', unlockAudio, { capture: true, passive: true });
  window.addEventListener('keydown', unlockAudio, true);

  window.addEventListener('click', (e) => {
    if (!getSoundEnabled()) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('button')) {
      playClick();
    }
  });
}
