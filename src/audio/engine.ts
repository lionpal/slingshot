import type { ArcadyWorld } from '@arcady/sdk';

export function createEngine(world: ArcadyWorld) {
  let lowOsc: OscillatorNode | null = null;
  let highOsc: OscillatorNode | null = null;
  let filterNode: BiquadFilterNode | null = null;
  let gainNode: GainNode | null = null;
  try {
    const audio = world.audio();
    lowOsc = audio.ctx.createOscillator();
    highOsc = audio.ctx.createOscillator();
    filterNode = audio.ctx.createBiquadFilter();
    gainNode = audio.ctx.createGain();
    lowOsc.type = 'sawtooth';
    highOsc.type = 'triangle';
    filterNode.type = 'lowpass';
    gainNode.gain.value = 0;
    lowOsc.connect(filterNode);
    highOsc.connect(filterNode);
    filterNode.connect(gainNode).connect(audio.bed);
    lowOsc.start();
    highOsc.start();
    world.onTeardown(() => {
      lowOsc?.stop();
      highOsc?.stop();
      return audio.close();
    });
  } catch (error) {
    console.warn('Engine audio unavailable', error);
  }
  return (dt: number, fast: number, drive: number, moving: boolean) => {
    if (lowOsc && highOsc && filterNode && gainNode) {
      lowOsc.frequency.value = 40 + fast * 58 + drive * 16;
      highOsc.frequency.value = 118 + fast * 230 + drive * 60;
      filterNode.frequency.value = 180 + fast * 600 + drive * 700;
      gainNode.gain.value +=
        ((moving ? 0.02 + 0.05 * fast + 0.035 * drive : 0) - gainNode.gain.value) * (1 - Math.exp(-dt / 0.3));
    }
  };
}
