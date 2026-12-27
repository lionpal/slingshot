import type { ArcadyWorld } from '@arcady/sdk';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { length, pass, screenUV, smoothstep, vec2, vec4 } from 'three/tsl';
import * as THREE from 'three/webgpu';
import { quality } from './quality';

type Vec2 = THREE.Node<'vec2'>;
type Vec4 = THREE.Node<'vec4'>;
export interface StageOptions {
  sun: THREE.Vector3;
  sunColor?: string;
  sunStrength?: number;
  exposure?: number;
  fill?: {
    sky: string;
    ground: string;
    strength: number;
  };
  reach?: number;
  bloom?: {
    strength: number;
    radius: number;
    threshold: number;
  };
  lens?: (
    picture: (uv: Vec2) => Vec4,
    uv: Vec2,
    viewZ: THREE.Node<'float'>,
    depth: (uv: Vec2) => THREE.Node<'float'>,
  ) => Vec4;
}

export interface Stage {
  renderer: THREE.WebGPURenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  update(dt: number, focus: THREE.Vector3): void;
  render(): void;
}

export async function createStage(
  canvas: HTMLCanvasElement,
  world: ArcadyWorld,
  opts: StageOptions,
): Promise<Stage> {
  const reach = opts.reach ?? 40000;
  const forceWebGL =
    typeof navigator === 'undefined' || !navigator.gpu || new URLSearchParams(location.search).has('gl');
  let renderer = new THREE.WebGPURenderer({
    canvas,
    antialias: quality.antialias,
    forceWebGL,
  });
  let ratio = Math.min(window.devicePixelRatio || 1, quality.pixelRatio);
  renderer.setPixelRatio(ratio);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = opts.exposure ?? 0.92;
  renderer.shadowMap.enabled = false;
  try {
    await renderer.init();
  } catch (err) {
    if (!forceWebGL) {
      renderer = new THREE.WebGPURenderer({ canvas, antialias: quality.antialias, forceWebGL: true });
      renderer.setPixelRatio(ratio);
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = opts.exposure ?? 0.92;
      renderer.shadowMap.enabled = false;
      await renderer.init();
    } else {
      const fail = canvas.ownerDocument.getElementById('fail');
      if (fail) {
        fail.textContent = 'Your browser could not start WebGPU or WebGL2 for this ride.';
        fail.style.display = 'grid';
      }
      throw err;
    }
  }
  world.onTeardown(async () => {
    renderer.setAnimationLoop(null);
    const backend = renderer.backend as unknown as {
      device?: GPUDevice;
      gl?: WebGL2RenderingContext;
    };
    try {
      await renderer.dispose();
    } catch {}
    backend.device?.destroy();
    backend.gl?.getExtension('WEBGL_lose_context')?.loseContext();
  });
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(60, 1, 0.4, reach);
  const sunDir = opts.sun.clone().normalize();
  const sun = new THREE.DirectionalLight(opts.sunColor ?? '#9fbfff', opts.sunStrength ?? 2.6);
  const fill = opts.fill ?? { sky: '#3a4a90', ground: '#3a1f2a', strength: 1.5 };
  scene.add(sun, sun.target, new THREE.HemisphereLight(fill.sky, fill.ground, fill.strength));
  const pipeline = new THREE.RenderPipeline(renderer);
  const scenePass = pass(scene, camera);
  const drawn = scenePass.getTextureNode('output');
  const sceneColor = opts.lens
    ? opts.lens(
        (at) => drawn.sample(at),
        screenUV,
        scenePass.getViewZNode(),
        (at) => scenePass.getTextureNode('depth').sample(at) as unknown as THREE.Node<'float'>,
      )
    : drawn;
  const glow = { strength: 0.26, radius: 0.6, threshold: 1.3, ...opts.bloom };
  const vignette = smoothstep(1.3, 0.3, length(screenUV.sub(vec2(0.5, 0.5))).mul(1.5));
  const graded = (
    quality.bloom
      ? sceneColor.add(bloom(vec4(sceneColor.rgb.min(5), 1), glow.strength, glow.radius, glow.threshold))
      : sceneColor
  ).mul(vignette.mul(0.35).add(0.65));
  pipeline.outputNode = vec4(graded.rgb, 1);
  const resize = () => {
    const w = Math.max(1, canvas.clientWidth);
    const h = Math.max(1, canvas.clientHeight);
    renderer.setPixelRatio(ratio);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  window.addEventListener('resize', resize);
  world.onTeardown(() => window.removeEventListener('resize', resize));
  resize();
  let last = 0;
  let since = performance.now();
  let frames = 0;
  let slow = 0;
  let struggling = 0;
  let reportedSlow = false;
  const born = performance.now();
  return {
    renderer,
    scene,
    camera,
    update(_dt, focus) {
      const now = performance.now();
      if (last) {
        frames++;
        if (now - last > 34) slow++;
      }
      last = now;
      if (now - since > (slow ? 1000 : 4000) && frames > 20) {
        const top = Math.min(window.devicePixelRatio || 1, quality.pixelRatio);
        const least = Math.min(top, quality.leastPixelRatio);
        const want =
          slow / frames > 0.25
            ? Math.max(least, ratio * 0.85)
            : slow === 0 && frames / ((now - since) / 1000) > 55
              ? Math.min(top, ratio * 1.08)
              : ratio;
        if (Math.abs(want - ratio) > 0.01) {
          ratio = want;
          resize();
        }
        struggling = now - born > 6000 && ratio <= least + 0.01 && slow / frames > 0.4 ? struggling + 1 : 0;
        if (struggling >= 3 && !reportedSlow && quality.level !== 'basic') {
          reportedSlow = true;
          world.reportSlow(quality.level, Math.round(frames / ((now - since) / 1000)));
        }
        since = now;
        frames = 0;
        slow = 0;
      }
      sun.target.position.copy(focus);
      sun.position.copy(focus).addScaledVector(sunDir, 420);
    },
    render() {
      pipeline.render();
    },
  };
}
