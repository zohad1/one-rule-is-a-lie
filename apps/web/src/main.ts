import { Node } from 'three/webgpu';
import { Body, BodyMaterial, type BodyName, loadBody } from './engine/body.ts';
import { EYES, Floor } from './engine/floor.ts';
import { loadSurfaces } from './engine/materials.ts';
import { type Motion, Rig } from './engine/rig.ts';
import { type Quality, Stage } from './engine/stage.ts';
import { LightVolume } from './light/volume.ts';

const q = new URLSearchParams(location.search);
if (q.has('trace')) (Node as unknown as { captureStackTrace: boolean }).captureStackTrace = true;
const canvas = document.querySelector<HTMLCanvasElement>('#view')!;
canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%';
document.body.style.margin = '0';
const seed = Number(q.get('seed') ?? 3);
const light = new LightVolume();
const stage = new Stage(canvas, (q.get('q') as Quality) ?? 'high', light, q.has('gl'));
const t0 = performance.now();
const [maps] = await Promise.all([loadSurfaces(), light.load(seed), stage.start()]);
const t1 = performance.now();
const floor = new Floor(seed, maps, light, stage.tier.mirror);
stage.scene.add(floor.group);
stage.camera.layers.enable(EYES);
floor.swing(
  floor.level.doors.map((d) => d.id % 3 !== 0),
  9,
);
const t2 = performance.now();
stage.resize(innerWidth, innerHeight);
let frames = 0;
let from = performance.now();
const pose = (x: number, z: number, yaw: number, pitch = -0.05, torch = 1, y = 1.62) => {
  stage.camera.position.set(x, y, z);
  stage.camera.rotation.set(pitch, yaw, 0, 'YXZ');
  stage.setTorch(
    0,
    x + 0.18 * Math.cos(yaw),
    y - 0.22,
    z - 0.18 * Math.sin(yaw),
    yaw,
    pitch,
    torch,
  );
};
pose(floor.level.start.x, floor.level.start.z, 0);
const cast: { rig: Rig; motion: Motion }[] = [];
const put = async (
  name: BodyName,
  x: number,
  z: number,
  yaw: number,
  motion: Partial<Motion> = {},
  paint?: never,
) => {
  const body = new Body(await loadBody(name), new BodyMaterial(maps, light, paint));
  body.mesh.position.set(x, 0, z);
  body.mesh.rotation.y = yaw;
  stage.scene.add(body.mesh);
  cast.push({
    rig: new Rig(body, name),
    motion: {
      speed: 0,
      crouch: 0,
      pitch: 0,
      rage: 0,
      mouth: 0,
      torch: false,
      down: 0,
      frozen: false,
      ...motion,
    },
  });
};
stage.renderer.setAnimationLoop(() => {
  for (const c of cast) c.rig.update(1 / 60, c.motion);
  stage.render();
  frames++;
});
const room = (kind: string, torch = 1, n = 0) => {
  const { level } = floor;
  const o = level.rooms.filter((r) => r.kind === kind)[n]!;
  const d =
    level.doors.find((e) => e.rooms.includes(o.id) && e.rooms.includes(0)) ??
    level.doors.find((e) => e.rooms.includes(o.id))!;
  const [cx, cz] = [(o.x + o.w / 2) / 4, (o.z + o.h / 2) / 4];
  const l = Math.hypot(cx - d.x, cz - d.z);
  const [x, z] = [d.x + ((cx - d.x) / l) * 0.5, d.z + ((cz - d.z) / l) * 0.5];
  pose(x, z, Math.atan2(-(cx - x), -(cz - z)), -0.12, torch);
};
Object.assign(window, {
  game: {
    stage,
    floor,
    light,
    pose,
    room,
    put,
    cast,
    load: [t1 - t0, t2 - t1],
    fps: () => {
      const f = (frames * 1000) / (performance.now() - from);
      frames = 0;
      from = performance.now();
      return f;
    },
    ready: true,
  },
});
