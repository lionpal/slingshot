import { worldAudio } from '@arcady/sdk';

export interface Sound {
  play(name: string, volume?: number, cooldown?: number): void;
  voice(id: string, volume?: number): void;
  beds(levels: Record<string, number>, dt: number): void;
  dispose(): void;
}

export interface Music {
  play(track: string | null, next?: string): void;
  set(volume: number, energy: number, dt: number): void;
  dispose(): void;
}

export function createSound(basePath = './sounds/slingshot'): Sound {
  const lastAt = new Map<string, number>();
  const buffers = new Map<string, AudioBuffer>();
  const inflight = new Map<string, Promise<AudioBuffer | null>>();
  let disposed = false;
  const fetchBuffer = (url: string): Promise<AudioBuffer | null> => {
    if (disposed) return Promise.resolve(null);
    const hit = buffers.get(url);
    if (hit) return Promise.resolve(hit);
    const pending = inflight.get(url);
    if (pending) return pending;
    const p = (async () => {
      try {
        const res = await fetch(url);
        if (!res.ok) return null;
        const arr = await res.arrayBuffer();
        if (disposed) return null;
        const audio = worldAudio();
        const decoded = await audio.ctx.decodeAudioData(arr);
        buffers.set(url, decoded);
        return decoded;
      } catch {
        return null;
      } finally {
        inflight.delete(url);
      }
    })();
    inflight.set(url, p);
    return p;
  };
  const triggerUrl = (url: string, volume: number) => {
    void fetchBuffer(url).then((buf) => {
      if (!buf || disposed) return;
      try {
        const audio = worldAudio();
        if ((audio.ctx.state as string) !== 'running') return;
        const src = audio.ctx.createBufferSource();
        const gain = audio.ctx.createGain();
        src.buffer = buf;
        gain.gain.value = Math.max(0, Math.min(1, volume));
        src.connect(gain).connect(audio.bed);
        src.start();
      } catch {}
    });
  };
  return {
    play(name, volume = 0.5, cooldown = 0.08) {
      const now = performance.now() / 1000;
      if (now - (lastAt.get(name) ?? -10) < cooldown) return;
      lastAt.set(name, now);
      triggerUrl(`${basePath}/${name}.mp3`, volume);
    },
    voice(id, volume = 0.9) {
      triggerUrl(`${basePath}/voice/${id}.mp3`, volume);
    },
    beds(_levels, _dt) {},
    dispose() {
      disposed = true;
      buffers.clear();
      inflight.clear();
    },
  };
}

export function createMusic(basePath = './sounds/slingshot'): Music {
  let currentTrack: string | null = null;
  let el: HTMLAudioElement | null = null;
  let targetVol = 0.35;
  let disposed = false;
  const stopEl = () => {
    if (!el) return;
    try {
      el.pause();
      el.removeAttribute('src');
      el.load();
    } catch {}
    el = null;
  };
  return {
    play(track, _next) {
      if (disposed || track === currentTrack) return;
      currentTrack = track;
      stopEl();
      if (!track) return;
      try {
        const audio = new Audio();
        audio.preload = 'metadata';
        audio.loop = true;
        audio.volume = Math.max(0, Math.min(1, targetVol));
        audio.src = `${basePath}/${track}.mp3`;
        el = audio;
        void audio.play().catch(() => {});
      } catch {}
    },
    set(volume, _energy, dt) {
      targetVol = Math.max(0, Math.min(1, volume));
      if (el) {
        el.volume += (targetVol - el.volume) * Math.min(1, dt * 3);
      }
    },
    dispose() {
      disposed = true;
      stopEl();
    },
  };
}
