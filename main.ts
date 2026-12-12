// Glowhedge entry program (Node 22, standard library only).
//
// The game itself is the static site in game/ beside this file: open
// game/index.html through any static server and it plays offline, with no
// build step and no network request. This program hands the entry in: it
// copies game/ and screenshots/ to the output directory (MAKEFUN_OUTPUT_DIR
// when set, otherwise /output) and writes dossier.json there using the
// vendored make.fun library, so the dossier always describes exactly the
// files that were copied. Running it twice over the same inputs produces
// byte-identical output.
//
// Local check:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The caps the scorer applies: dossier text budget, at most 4 screenshots
// of at most 256 KiB each, and generous bounds on the game tree.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

try {
  writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
  console.log(`Glowhedge: game, screenshots and dossier.json written to ${out}`);
} catch (err) {
  if (err instanceof DossierError) {
    console.error(`Glowhedge: buildDossier refused this entry: ${err.message}`);
    process.exitCode = 1;
  } else {
    throw err;
  }
}
