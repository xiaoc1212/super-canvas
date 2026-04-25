let audioCtx: AudioContext | null = null;
let downBuffer: AudioBuffer | null = null;
let upBuffer: AudioBuffer | null = null;
let clickBuffer: AudioBuffer | null = null;
let preloadStarted = false;

// ==========================================
// 💡 你可以在这里更换音效文件！
// 分别配置“按下（拿起）”、“抬起（放下）”和“普通点击”的音效：
const SOUND_DOWN = 'extracted_1.mp3';
const SOUND_UP = 'extracted_2.mp3';
const SOUND_CLICK = 'clack.wav'; // 用作普通点击的音效
// ==========================================

function loadAudioBuffer(filename: string, assignBuffer: (buffer: AudioBuffer) => void, label: string) {
    fetch(`/sound/${filename}`)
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
    try {
        initAudio();
    } catch (e) {
        console.warn('Audio warm-up failed', e);
    }
}

export function playThock(type: 'down' | 'up' = 'down') {
    try {
        const ctx = initAudio();
        if (!ctx) return;

        const buffer = type === 'down' ? downBuffer : upBuffer;
        if (!buffer) return;

        const source = ctx.createBufferSource();
        source.buffer = buffer;
        
        // 既然已经有分别的两个音效文件了，就不需要再通过速率强行修改音调了
        source.playbackRate.value = 1.0;
        
        const gainNode = ctx.createGain();
        gainNode.gain.value = 1.0;

        source.connect(gainNode);
        gainNode.connect(ctx.destination);
        
        source.start(0);
    } catch (e) {
        console.warn('Audio play failed', e);
    }
}

export function playClick() {
    try {
        const ctx = initAudio();
        if (!ctx || !clickBuffer) return;

        const source = ctx.createBufferSource();
        source.buffer = clickBuffer;
        
        const gainNode = ctx.createGain();
        gainNode.gain.value = 0.8; // 点击音量可稍微小一点

        source.connect(gainNode);
        gainNode.connect(ctx.destination);
        
        source.start(0);
    } catch (e) {
        console.warn('Audio play click failed', e);
    }
}

// 自动向普通的按钮点击附加音效
if (typeof window !== 'undefined') {
    const unlockAudio = () => {
        warmUpAudio();
        window.removeEventListener('pointerdown', unlockAudio, true);
        window.removeEventListener('keydown', unlockAudio, true);
    };

    window.addEventListener('pointerdown', unlockAudio, { capture: true, passive: true });
    window.addEventListener('keydown', unlockAudio, true);

    window.addEventListener('click', (e) => {
        const target = e.target as HTMLElement;
        // 如果点击的是按钮，或者是带有交互性质的元素（a标签等）
        if (target.closest('button')) {
            playClick();
        }
    });
}
