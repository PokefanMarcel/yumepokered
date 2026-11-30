// Run with Node.js 22.2 or later using node docs/render_blue_mon_canvas.mjs.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { frontSpriteOffset, readFont, readPng, writeCanvasPng } from './render_crystal_mon_canvas.mjs';

const colors = {
  background: Buffer.from([165, 175, 231]),
  sideCredit: Buffer.from([80, 99, 166]),
  ink: Buffer.from([37, 50, 101]),
  white: Buffer.from([255, 255, 255]),
};

const backCredits = {
  bulbasaur: 'PM',
  rattata: 'PM',
  ekans: 'PM',
  zubat: 'NW',
  venonat: 'GF',
  magnemite: 'PM',
  muk: 'NW',
  tangela: 'NW',
  horsea: 'NW',
  dragonair: 'PM',
};

export function renderCanvas(root) {
  // The BLUE front entries in gfx/pics.asm are listed in Pokédex order.
  const pics = readFileSync(join(root, 'gfx/pics.asm'), 'utf8');
  const species = [...pics.matchAll(/^\w+PicFront::[ \t]+INCBIN[ \t]+"gfx\/pokemon\/front\/([^"\r\n]+)\.2bpp"/gm)]
    .map(([, name]) => name);
  assert.equal(species.length, 151, 'Expected 151 BLUE front sprite entries in gfx/pics.asm');
  assert.equal(new Set(species).size, species.length, 'Duplicate BLUE front sprite entry');
  for (const name of Object.keys(backCredits)) {
    assert.ok(species.includes(name), 'Unknown BLUE back sprite credit: ' + name);
  }

  const glyph = readFont(root);
  const columns = 6;
  const frontSize = 56;
  const backSize = 28;
  const margin = 16;
  const spriteGap = 4;
  const columnGap = 16;
  const rowGap = 16;
  const columnStride = backSize + spriteGap + frontSize + columnGap;
  const rowStride = frontSize + rowGap;
  const gridTop = 40;
  const rows = Math.ceil(species.length / columns);
  const width = 2 * margin + columns * columnStride - columnGap;
  const height = gridTop + rows * rowStride - rowGap + margin;
  const rgb = Buffer.alloc(width * height * 3, colors.background);

  function fill(x, y, w, h, color) {
    for (let row = y; row < y + h; row++) {
      const start = (row * width + x) * 3;
      rgb.fill(color, start, start + w * 3);
    }
  }

  function text(value, x, y, color = colors.ink, scale = 1) {
    for (const [i, char] of [...value].entries()) {
      for (let dy = 0; dy < 8; dy++) {
        for (let dx = 0; dx < 8; dx++) {
          if (glyph(char, dx, dy)) fill(x + (i * 8 + dx) * scale, y + dy * scale, scale, scale, color);
        }
      }
    }
  }

  function blit(image, x, y, w = image.width, h = image.height) {
    const stride = image.width * 3;
    for (let dy = 0; dy < h; dy++) {
      const target = ((y + dy) * width + x) * 3;
      image.rgb.copy(rgb, target, dy * stride, dy * stride + w * 3);
    }
  }

  const title = 'POKéMON YUME - BLUE SPRITES';
  text(title, Math.floor((width - title.length * 16) / 2), 8, colors.ink, 2);

  for (const [i, name] of species.entries()) {
    const x = margin + (i % columns) * columnStride;
    const y = gridTop + Math.floor(i / columns) * rowStride;
    const frontX = x + backSize + spriteGap;
    const backY = y + frontSize - backSize;

    const front = readPng(join(root, 'gfx/pokemon/front', name + '.png'));
    const offset = frontSpriteOffset(front);
    fill(frontX, y, frontSize, frontSize, colors.white);
    const left = frontX + offset.left;
    const top = y + offset.top;
    if (front.width < frontSize || front.height < frontSize) {
      fill(left - 1, top - 1, front.width + 2, front.height + 2, colors.background);
    }
    blit(front, left, top);

    fill(x, backY, backSize, backSize, colors.white);
    const credit = backCredits[name];
    if (credit) {
      const back = readPng(join(root, 'gfx/pokemon/back', name + 'b.png'));
      assert.ok(back.width >= backSize && back.height >= backSize, 'BLUE back sprite is smaller than its crop: ' + name);
      // The reference shows the upper-left 28 × 28 pixels of each credited back sprite.
      blit(back, x, backY, backSize, backSize);
      text('▼' + credit, x + 3, y + 19, credit === 'GF' ? colors.white : colors.sideCredit);
    }
  }

  const footerX = margin + columnStride + 8;
  const footerY = gridTop + (rows - 1) * rowStride;
  text('CREDITS', footerX, footerY + 8);
  text('Original sprite artwork by Game Freak (GF).', footerX, footerY + 22);
  text('Custom back sprites by NunWinter (NW) and PokéfanMarcel (PM).', footerX, footerY + 34);

  return { width, height, rgb };
}

function main() {
  const { values } = parseArgs({ options: { root: { type: 'string' }, output: { type: 'string' } } });
  const root = values.root ? resolve(values.root) : resolve(dirname(fileURLToPath(import.meta.url)), '..');
  const output = values.output ? resolve(values.output) : join(root, 'docs/blue_mon_canvas.png');
  writeCanvasPng(output, renderCanvas(root));
  console.log('Wrote ' + output);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
