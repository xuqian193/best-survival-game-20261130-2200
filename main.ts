// Emberfall — Last Light: hand-in program. Copies game/ and screenshots/
// into the output directory and writes dossier.json with the vendored
// dossier builder. Node 22, standard library only.
//
//   MAKEFUN_OUTPUT_DIR=out node main.ts
//
// Only ever removes the game/ and screenshots/ subdirectories inside the
// output directory — never the output directory itself, and never changes
// permissions on it.
import { cp, mkdir, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const repoRoot = dirname(fileURLToPath(import.meta.url));
const outDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';

async function main() {
  await mkdir(outDir, { recursive: true });
  const outGame = join(outDir, 'game');
  const outShots = join(outDir, 'screenshots');
  await rm(outGame, { recursive: true, force: true });
  await rm(outShots, { recursive: true, force: true });
  await cp(join(repoRoot, 'game'), outGame, { recursive: true });
  await cp(join(repoRoot, 'screenshots'), outShots, { recursive: true });
  const dossier = await buildDossier(outDir, { text_max_bytes: 163840 });
  await writeFile(join(outDir, 'dossier.json'), dossier);
  console.log('wrote ' + outDir + ' (game/, screenshots/, dossier.json ' + dossier.length + ' bytes)');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
