import { CanvasTexture, Mesh, PlaneGeometry, SRGBColorSpace } from 'three/webgpu';
import { type LightVolume, LitMaterial } from '../light/volume.ts';
import type { Sign } from './building.ts';

/** Enamel signs over the doors. All of them share one drawn picture. */
export function buildSigns(signs: Sign[], light: LightVolume) {
  const canvas = document.createElement('canvas');
  const [w, h] = [512, 96];
  canvas.width = w * 2;
  canvas.height = Math.max(1, Math.ceil(signs.length / 2)) * h;
  const c = canvas.getContext('2d')!;
  const cells = signs.map((s, i) => {
    const x = (i % 2) * w;
    const y = Math.floor(i / 2) * h;
    c.fillStyle = s.red ? '#7c1a10' : '#d3cdb4';
    c.fillRect(x, y, w, h);
    c.strokeStyle = s.red ? '#d3cdb4' : '#23291f';
    c.lineWidth = 5;
    c.strokeRect(x + 9, y + 9, w - 18, h - 18);
    c.fillStyle = c.strokeStyle;
    c.font = '800 68px "Sofia Sans Extra Condensed", sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.letterSpacing = '6px';
    c.fillText(s.text, x + w / 2, y + h / 2 + 5);
    // Chips and rust from the screws.
    for (let k = 0; k < 26; k++) {
      const a = Math.sin(i * 91.7 + k * 12.9898) * 43758.5453;
      const b = Math.sin(i * 47.3 + k * 78.233) * 12543.123;
      const px = x + (a - Math.floor(a)) * w;
      const side = b - Math.floor(b);
      c.fillStyle = `rgb(58 34 20 / ${0.35 + side * 0.5})`;
      c.beginPath();
      c.ellipse(
        px,
        y + (side < 0.5 ? side * 16 : h - (1 - side) * 16),
        3 + side * 9,
        2 + side * 5,
        a,
        0,
        7,
      );
      c.fill();
    }
    return [x, y] as const;
  });
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  map.anisotropy = 8;
  const material = new LitMaterial(light, { map, roughness: 0.35 });
  material.addEventListener('dispose', () => map.dispose());
  return signs.map((s, i) => {
    const g = new PlaneGeometry(0.86, 0.16);
    const uv = g.getAttribute('uv');
    const [x, y] = cells[i]!;
    for (let k = 0; k < uv.count; k++)
      uv.setXY(
        k,
        (x + uv.getX(k) * w) / canvas.width,
        1 - (y + (1 - uv.getY(k)) * h) / canvas.height,
      );
    const m = new Mesh(g, material);
    m.position.set(s.x, s.y, s.z);
    m.rotation.y = s.yaw;
    return m;
  });
}
