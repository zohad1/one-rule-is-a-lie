import { mkdir, stat, writeFile } from 'node:fs/promises';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { isMainThread, Worker, workerData } from 'node:worker_threads';
import sharp from 'sharp';
import { FIGURES } from './bodies/figures.ts';
import { skin } from './bodies/skin.ts';
import { LIBRARY } from './textures/library.ts';
import { bake } from './textures/surface.ts';

/** `npm run forge` makes every texture and every body of the game out of nothing but numbers. */
const OUT = fileURLToPath(new URL('../../../apps/web/public/textures/', import.meta.url));
const BODIES = fileURLToPath(new URL('../../../apps/web/public/bodies/', import.meta.url));
const SIZE = 1024;

if (isMainThread) {
  await mkdir(OUT, { recursive: true });
  const only = process.argv.slice(2);
  const jobs = LIBRARY.map((s, i) => ({ name: s.name, i })).filter(
    (j) => !only.length || only.includes(j.name),
  );
  const run = async () => {
    for (let job = jobs.shift(); job; job = jobs.shift()) {
      const { i, name } = job;
      await new Promise((done, fail) => {
        new Worker(new URL(import.meta.url), { workerData: i }).on('exit', done).on('error', fail);
      });
      const sizes = await Promise.all(
        ['color', 'detail'].map(async (k) => (await stat(`${OUT}${name}-${k}.avif`)).size),
      );
      console.log(name.padEnd(10), sizes.map((s) => `${Math.round(s / 1024)} KB`).join(' + '));
    }
  };
  await mkdir(BODIES, { recursive: true });
  for (const f of FIGURES.filter((o) => !only.length || only.includes(o.name))) {
    const data = await skin(f);
    await writeFile(`${BODIES}${f.name}.bin`, data);
    console.log(f.name.padEnd(10), `${Math.round(data.length / 1024)} KB`);
  }
  await Promise.all(Array.from({ length: Math.min(6, availableParallelism() - 1) }, run));
  await writeFile(
    `${OUT}index.json`,
    `${JSON.stringify(LIBRARY.map(({ name, size }) => ({ name, size })))}\n`,
  );
} else {
  const surface = LIBRARY[workerData as number]!;
  const maps = bake(surface, SIZE);
  for (const kind of ['color', 'detail'] as const)
    await sharp(maps[kind], { raw: { width: SIZE, height: SIZE, channels: 3 } })
      .avif({ quality: kind === 'color' ? 58 : 62, chromaSubsampling: '4:4:4', effort: 4 })
      .toFile(`${OUT}${surface.name}-${kind}.avif`);
}
