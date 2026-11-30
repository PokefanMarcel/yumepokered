// Run with Node.js 22.2 or later using node docs/render_crystal_mon_canvas.mjs.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, renameSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { crc32, deflateSync, inflateSync } from 'node:zlib';

const signature = Buffer.from('89504e470d0a1a0a', 'hex');
const colors = {
  ice: [195, 229, 248],
  accent: [32, 64, 94],
  artistCredit: [151, 200, 225],
  white: [255, 255, 255],
};

export function readPng(file) {
  const data = readFileSync(file);
  assert.ok(data.subarray(0, 8).equals(signature), file);
  const width = data.readUInt32BE(16);
  const height = data.readUInt32BE(20);
  const depth = data[24];
  const channels = data[25] === 0 ? 1 : data[25] === 2 ? 3 : 0;
  assert.equal(data[28], 0, 'Interlaced PNG: ' + file);
  assert.ok((channels === 1 && [1, 2, 4, 8].includes(depth)) || (channels === 3 && depth === 8),
    'Expected a grayscale or RGB PNG: ' + file);

  const chunks = [];
  for (let pos = 8; pos < data.length;) {
    const size = data.readUInt32BE(pos);
    if (data.toString('ascii', pos + 4, pos + 8) === 'IDAT') {
      chunks.push(data.subarray(pos + 8, pos + 8 + size));
    }
    pos += size + 12;
  }
  const compressed = inflateSync(Buffer.concat(chunks));
  const stride = Math.ceil(width * channels * depth / 8);
  const bytesPerPixel = Math.ceil(channels * depth / 8);
  const rows = Buffer.alloc(stride * height);
  assert.equal(compressed.length, (stride + 1) * height, file);

  for (let y = 0; y < height; y++) {
    const filter = compressed[y * (stride + 1)];
    assert.ok(filter <= 4, file);
    for (let x = 0; x < stride; x++) {
      const pos = y * stride + x;
      const left = x >= bytesPerPixel ? rows[pos - bytesPerPixel] : 0;
      const above = y > 0 ? rows[pos - stride] : 0;
      const upperLeft = y > 0 && x >= bytesPerPixel ? rows[pos - stride - bytesPerPixel] : 0;
      const prediction = left + above - upperLeft;
      const distances = [left, above, upperLeft].map(value => Math.abs(prediction - value));
      const paeth = [left, above, upperLeft][distances.indexOf(Math.min(...distances))];
      rows[pos] = compressed[y * (stride + 1) + 1 + x]
        + [0, left, above, (left + above) >> 1, paeth][filter];
    }
  }

  if (channels === 3) return { width, height, rgb: rows };

  const rgb = Buffer.alloc(width * height * 3);
  const mask = (1 << depth) - 1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const bit = x * depth;
      const level = (rows[y * stride + (bit >> 3)] >> (8 - depth - bit % 8)) & mask;
      const pos = (y * width + x) * 3;
      rgb.fill(level * 255 / mask, pos, pos + 3);
    }
  }
  return { width, height, rgb };
}

function pngChunk(type, contents) {
  const chunk = Buffer.alloc(contents.length + 12);
  chunk.writeUInt32BE(contents.length);
  chunk.write(type, 4, 'ascii');
  contents.copy(chunk, 8);
  chunk.writeUInt32BE(crc32(chunk.subarray(4, -4)), chunk.length - 4);
  return chunk;
}

function encodePng({ width, height, rgb }) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 2;
  const stride = width * 3;
  const scanlines = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    rgb.copy(scanlines, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  return Buffer.concat([
    signature,
    pngChunk('IHDR', header),
    pngChunk('IDAT', deflateSync(scanlines, { level: 9 })),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

// Entries follow Pokédex order. The credit field appears on the sheet.
export const roster = [
  {
    name: "Bulbasaur",
    back: {
      path: "gfx/pokemon/back_gsc/bulbasaurb.png",
      credit: "GSC",
      provenance: "[Gold/Silver](https://github.com/pret/pokegold/blob/master/gfx/pokemon/bulbasaur/back.png) / [Crystal](https://github.com/pret/pokecrystal/blob/master/gfx/pokemon/bulbasaur/back.png) · Game Freak",
    },
    front: {
      path: "gfx/pokemon/front_gsc/bulbasaur.png",
      credit: "Silver",
      provenance: "[Silver](https://github.com/pret/pokegold/blob/master/gfx/pokemon/bulbasaur/front_silver.png) · Game Freak",
    },
  },
  {
    name: "Ivysaur",
    back: {
      path: "gfx/pokemon/back_gsc/ivysaurb.png",
      credit: "SourApple",
      provenance: "[Polished Crystal](https://github.com/Rangi42/polishedcrystal/blob/c68502193b3a67e9cc10a6e399fa1e3c9d813d09/gfx/pokemon/ivysaur/back.png) · [SourApple](https://github.com/Rangi42/polishedcrystal/pull/733)",
    },
    front: {
      path: "gfx/pokemon/front_gsc/ivysaur.png",
      credit: "SourApple",
      provenance: "[Polished Crystal, frame 0](https://github.com/Rangi42/polishedcrystal/blob/c68502193b3a67e9cc10a6e399fa1e3c9d813d09/gfx/pokemon/ivysaur/front.png) · [SourApple](https://github.com/Rangi42/polishedcrystal/pull/733)",
    },
  },
  {
    name: "Venusaur",
    back: {
      path: "gfx/pokemon/back_gsc/venusaurb.png",
      credit: "GSC",
      provenance: "[Gold/Silver](https://github.com/pret/pokegold/blob/master/gfx/pokemon/venusaur/back.png) / [Crystal](https://github.com/pret/pokecrystal/blob/master/gfx/pokemon/venusaur/back.png) · Game Freak",
    },
    front: {
      path: "gfx/pokemon/front_gsc/venusaur.png",
      credit: "Crystal",
      provenance: "[Crystal, frame 1](https://github.com/pret/pokecrystal/blob/master/gfx/pokemon/venusaur/front.png) · Game Freak",
    },
  },
  {
    name: "Charmander",
    back: {
      path: "gfx/pokemon/back_gsc/charmanderb.png",
      credit: "GSC",
      provenance: "[Gold/Silver](https://github.com/pret/pokegold/blob/master/gfx/pokemon/charmander/back.png) / [Crystal](https://github.com/pret/pokecrystal/blob/master/gfx/pokemon/charmander/back.png) · Game Freak",
    },
    front: {
      path: "gfx/pokemon/front_gsc/charmander.png",
      credit: "Gold",
      provenance: "[Gold](https://github.com/pret/pokegold/blob/master/gfx/pokemon/charmander/front_gold.png) · Game Freak",
    },
  },
  {
    name: "Charmeleon",
    back: {
      path: "gfx/pokemon/back_gsc/charmeleonb.png",
      credit: "SourApple",
      provenance: "[Polished Crystal](https://github.com/Rangi42/polishedcrystal/blob/c68502193b3a67e9cc10a6e399fa1e3c9d813d09/gfx/pokemon/charmeleon/back.png) · [SourApple](https://github.com/Rangi42/polishedcrystal/pull/733)",
    },
    front: {
      path: "gfx/pokemon/front_gsc/charmeleon.png",
      credit: "SourApple",
      provenance: "[Polished Crystal, frame 0](https://github.com/Rangi42/polishedcrystal/blob/dc81fb9b7912b9de2933d87c5c709ed809203d6f/gfx/pokemon/charmeleon/front.png) · [SourApple](https://github.com/Rangi42/polishedcrystal/commit/dc81fb9b7912b9de2933d87c5c709ed809203d6f)",
    },
  },
  {
    name: "Charizard",
    back: {
      path: "gfx/pokemon/back_gsc/charizardb.png",
      credit: "GSC",
      provenance: "[Gold/Silver](https://github.com/pret/pokegold/blob/master/gfx/pokemon/charizard/back.png) / [Crystal](https://github.com/pret/pokecrystal/blob/master/gfx/pokemon/charizard/back.png) · Game Freak",
    },
    front: {
      path: "gfx/pokemon/front_gsc/charizard.png",
      credit: "SourApple",
      provenance: "[Polished Crystal, frame 1](https://github.com/Rangi42/polishedcrystal/blob/c68502193b3a67e9cc10a6e399fa1e3c9d813d09/gfx/pokemon/charizard/front.png) · [SourApple](https://github.com/Rangi42/polishedcrystal/pull/1017)",
    },
  },
  {
    name: "Squirtle",
    back: {
      path: "gfx/pokemon/back_gsc/squirtleb.png",
      credit: "SourApple",
      provenance: "[Polished Crystal](https://github.com/Rangi42/polishedcrystal/blob/c68502193b3a67e9cc10a6e399fa1e3c9d813d09/gfx/pokemon/squirtle/back.png) · [SourApple](https://github.com/Rangi42/polishedcrystal/pull/1017)",
    },
    front: {
      path: "gfx/pokemon/front_gsc/squirtle.png",
      credit: "SourApple",
      provenance: "[Polished Crystal, frame 0](https://github.com/Rangi42/polishedcrystal/blob/c68502193b3a67e9cc10a6e399fa1e3c9d813d09/gfx/pokemon/squirtle/front.png) · [SourApple](https://github.com/Rangi42/polishedcrystal/pull/733)",
    },
  },
  {
    name: "Wartortle",
    back: {
      path: "gfx/pokemon/back_gsc/wartortleb.png",
      credit: "SourApple",
      provenance: "[Polished Crystal](https://github.com/Rangi42/polishedcrystal/blob/c68502193b3a67e9cc10a6e399fa1e3c9d813d09/gfx/pokemon/wartortle/back.png) · [SourApple](https://github.com/Rangi42/polishedcrystal/commit/7cd012b04b68d9dda8e6f788e90f0beb0931d26e)",
    },
    front: {
      path: "gfx/pokemon/front_gsc/wartortle.png",
      credit: "Crystal",
      provenance: "[Crystal, frame 0](https://github.com/pret/pokecrystal/blob/master/gfx/pokemon/wartortle/front.png) · Game Freak",
    },
  },
  {
    name: "Blastoise",
    back: {
      path: "gfx/pokemon/back_gsc/blastoiseb.png",
      credit: "SourApple",
      provenance: "[Polished Crystal](https://github.com/Rangi42/polishedcrystal/blob/c68502193b3a67e9cc10a6e399fa1e3c9d813d09/gfx/pokemon/blastoise/back.png) · [SourApple](https://github.com/Rangi42/polishedcrystal/pull/1017)",
    },
    front: {
      path: "gfx/pokemon/front_gsc/blastoise.png",
      credit: "SourApple",
      provenance: "[Polished Crystal, frame 0](https://github.com/Rangi42/polishedcrystal/blob/c68502193b3a67e9cc10a6e399fa1e3c9d813d09/gfx/pokemon/blastoise/front.png) · [SourApple](https://github.com/Rangi42/polishedcrystal/pull/1017)",
    },
  },
  {
    name: "Caterpie",
    back: {
      path: "gfx/pokemon/back_gsc/caterpieb.png",
      credit: "GSC",
      provenance: "[Gold/Silver](https://github.com/pret/pokegold/blob/master/gfx/pokemon/caterpie/back.png) / [Crystal](https://github.com/pret/pokecrystal/blob/master/gfx/pokemon/caterpie/back.png) · Game Freak",
    },
    front: {
      path: "gfx/pokemon/front_gsc/caterpie.png",
      credit: "Silver",
      provenance: "[Silver](https://github.com/pret/pokegold/blob/master/gfx/pokemon/caterpie/front_silver.png) · Game Freak",
    },
  },
  {
    name: "Metapod",
    back: {
      path: "gfx/pokemon/back_gsc/metapodb.png",
      credit: "SourApple",
      provenance: "[Polished Crystal](https://github.com/Rangi42/polishedcrystal/blob/c68502193b3a67e9cc10a6e399fa1e3c9d813d09/gfx/pokemon/metapod/back.png) · [SourApple](https://github.com/Rangi42/polishedcrystal/pull/1017)",
    },
    front: {
      path: "gfx/pokemon/front_gsc/metapod.png",
      credit: "Crystal",
      provenance: "[Crystal, frame 0](https://github.com/pret/pokecrystal/blob/master/gfx/pokemon/metapod/front.png) · Game Freak",
    },
  },
  {
    name: "Butterfree",
    back: {
      path: "gfx/pokemon/back_gsc/butterfreeb.png",
      credit: "SourApple",
      provenance: "[Polished Crystal](https://github.com/Rangi42/polishedcrystal/blob/c68502193b3a67e9cc10a6e399fa1e3c9d813d09/gfx/pokemon/butterfree/back.png) · [SourApple](https://github.com/Rangi42/polishedcrystal/pull/733)",
    },
    front: {
      path: "gfx/pokemon/front_gsc/butterfree.png",
      credit: "SourApple",
      provenance: "[Polished Crystal, frame 0](https://github.com/Rangi42/polishedcrystal/blob/c68502193b3a67e9cc10a6e399fa1e3c9d813d09/gfx/pokemon/butterfree/front.png) · [SourApple](https://github.com/Rangi42/polishedcrystal/pull/733)",
    },
  },
  {
    name: "Weedle",
    back: {
      path: "gfx/pokemon/back_gsc/weedleb.png",
      credit: "SourApple",
      provenance: "[Polished Crystal](https://github.com/Rangi42/polishedcrystal/blob/c68502193b3a67e9cc10a6e399fa1e3c9d813d09/gfx/pokemon/weedle/back.png) · [SourApple](https://github.com/Rangi42/polishedcrystal/pull/733)",
    },
    front: {
      path: "gfx/pokemon/front_gsc/weedle.png",
      credit: "SourApple",
      provenance: "[Polished Crystal, frame 0](https://github.com/Rangi42/polishedcrystal/blob/c68502193b3a67e9cc10a6e399fa1e3c9d813d09/gfx/pokemon/weedle/front.png) · [SourApple](https://github.com/Rangi42/polishedcrystal/pull/733)",
    },
  },
  {
    name: "Kakuna",
    back: {
      path: "gfx/pokemon/back_gsc/kakunab.png",
      credit: "GSC",
      provenance: "[Gold/Silver](https://github.com/pret/pokegold/blob/master/gfx/pokemon/kakuna/back.png) / [Crystal](https://github.com/pret/pokecrystal/blob/master/gfx/pokemon/kakuna/back.png) · Game Freak",
    },
    front: {
      path: "gfx/pokemon/front_gsc/kakuna.png",
      credit: "Gold",
      provenance: "[Gold](https://github.com/pret/pokegold/blob/master/gfx/pokemon/kakuna/front_gold.png) / [Crystal, frame 0](https://github.com/pret/pokecrystal/blob/master/gfx/pokemon/kakuna/front.png) · Game Freak",
    },
  },
  {
    name: "Beedrill",
    back: {
      path: "gfx/pokemon/back_gsc/beedrillb.png",
      credit: "SourApple",
      provenance: "[Polished Crystal](https://github.com/Rangi42/polishedcrystal/blob/c68502193b3a67e9cc10a6e399fa1e3c9d813d09/gfx/pokemon/beedrill/back.png) · [SourApple](https://github.com/Rangi42/polishedcrystal/pull/1017)",
    },
    front: {
      path: "gfx/pokemon/front_gsc/beedrill.png",
      credit: "SourApple",
      provenance: "[Polished Crystal, frame 0](https://github.com/Rangi42/polishedcrystal/blob/c68502193b3a67e9cc10a6e399fa1e3c9d813d09/gfx/pokemon/beedrill/front.png) · [SourApple](https://github.com/Rangi42/polishedcrystal/pull/1017)",
    },
  },
  {
    name: "Pidgey",
    back: {
      path: "gfx/pokemon/back_gsc/pidgeyb.png",
      credit: "GSC",
      provenance: "[Gold/Silver](https://github.com/pret/pokegold/blob/master/gfx/pokemon/pidgey/back.png) / [Crystal](https://github.com/pret/pokecrystal/blob/master/gfx/pokemon/pidgey/back.png) · Game Freak",
    },
    front: {
      path: "gfx/pokemon/front_gsc/pidgey.png",
      credit: "SourApple",
      provenance: "[Polished Crystal, frame 0](https://github.com/Rangi42/polishedcrystal/blob/c68502193b3a67e9cc10a6e399fa1e3c9d813d09/gfx/pokemon/pidgey/front.png) · [SourApple](https://github.com/Rangi42/polishedcrystal/commit/850418444fd9d2d5f596925065429fec51b34389)",
    },
  },
  {
    name: "Pidgeotto",
    back: {
      path: "gfx/pokemon/back_gsc/pidgeottob.png",
      credit: "SourApple",
      provenance: "[Polished Crystal](https://github.com/Rangi42/polishedcrystal/blob/dc81fb9b7912b9de2933d87c5c709ed809203d6f/gfx/pokemon/pidgeotto/back.png) · [SourApple](https://github.com/Rangi42/polishedcrystal/commit/dc81fb9b7912b9de2933d87c5c709ed809203d6f)",
    },
    front: {
      path: "gfx/pokemon/front_gsc/pidgeotto.png",
      credit: "SourApple",
      provenance: "[Polished Crystal, frame 0](https://github.com/Rangi42/polishedcrystal/blob/c68502193b3a67e9cc10a6e399fa1e3c9d813d09/gfx/pokemon/pidgeotto/front.png) · [SourApple](https://github.com/Rangi42/polishedcrystal/pull/733)",
    },
  },
  {
    name: "Pidgeot",
    back: {
      path: "gfx/pokemon/back_gsc/pidgeotb.png",
      credit: "SourApple",
      provenance: "[Polished Crystal](https://github.com/Rangi42/polishedcrystal/blob/c68502193b3a67e9cc10a6e399fa1e3c9d813d09/gfx/pokemon/pidgeot/back.png) · [SourApple](https://github.com/Rangi42/polishedcrystal/pull/1017)",
    },
    front: {
      path: "gfx/pokemon/front_gsc/pidgeot.png",
      credit: "SourApple",
      provenance: "[Polished Crystal, frame 0](https://github.com/Rangi42/polishedcrystal/blob/c68502193b3a67e9cc10a6e399fa1e3c9d813d09/gfx/pokemon/pidgeot/front.png) · [SourApple](https://github.com/Rangi42/polishedcrystal/pull/1017)",
    },
  },
  {
    name: "Rattata",
    back: {
      path: "gfx/pokemon/back_gsc/rattatab.png",
      credit: "GSC",
      provenance: "[Gold/Silver](https://github.com/pret/pokegold/blob/master/gfx/pokemon/rattata/back.png) / [Crystal](https://github.com/pret/pokecrystal/blob/master/gfx/pokemon/rattata/back.png) · Game Freak",
    },
    front: {
      path: "gfx/pokemon/front_gsc/rattata.png",
      credit: "Silver",
      provenance: "[Silver](https://github.com/pret/pokegold/blob/master/gfx/pokemon/rattata/front_silver.png) · Game Freak",
    },
  },
  {
    name: "Raticate",
    back: {
      path: "gfx/pokemon/back_gsc/raticateb.png",
      credit: "SourApple",
      provenance: "[Polished Crystal](https://github.com/Rangi42/polishedcrystal/blob/c68502193b3a67e9cc10a6e399fa1e3c9d813d09/gfx/pokemon/raticate_plain/back.png) · [SourApple](https://github.com/Rangi42/polishedcrystal/pull/733)",
    },
    front: {
      path: "gfx/pokemon/front_gsc/raticate.png",
      credit: "Silver",
      provenance: "[Silver](https://github.com/pret/pokegold/blob/master/gfx/pokemon/raticate/front_silver.png) · Game Freak",
    },
  },
  {
    name: "Spearow",
    back: {
      path: "gfx/pokemon/back_gsc/spearowb.png",
      credit: "Crystal",
      provenance: "[Crystal](https://github.com/pret/pokecrystal/blob/master/gfx/pokemon/spearow/back.png) · Game Freak",
    },
    front: {
      path: "gfx/pokemon/front_gsc/spearow.png",
      credit: "Crystal",
      provenance: "[Crystal, frame 1](https://github.com/pret/pokecrystal/blob/master/gfx/pokemon/spearow/front.png) · Game Freak",
    },
  },
  {
    name: "Fearow",
    back: {
      path: "gfx/pokemon/back_gsc/fearowb.png",
      credit: "SourApple",
      provenance: "[Polished Crystal](https://github.com/Rangi42/polishedcrystal/blob/c68502193b3a67e9cc10a6e399fa1e3c9d813d09/gfx/pokemon/fearow/back.png) · [SourApple](https://github.com/Rangi42/polishedcrystal/pull/1017)",
    },
    front: {
      path: "gfx/pokemon/front_gsc/fearow.png",
      credit: "Silver",
      provenance: "[Silver](https://github.com/pret/pokegold/blob/master/gfx/pokemon/fearow/front_silver.png) · Game Freak",
    },
  },
  {
    name: "Ekans",
    back: {
      path: "gfx/pokemon/back_gsc/ekansb.png",
      credit: "GSC",
      provenance: "[Gold/Silver](https://github.com/pret/pokegold/blob/master/gfx/pokemon/ekans/back.png) / [Crystal](https://github.com/pret/pokecrystal/blob/master/gfx/pokemon/ekans/back.png) · Game Freak",
    },
    front: {
      path: "gfx/pokemon/front_gsc/ekans.png",
      credit: "SourApple",
      provenance: "[Polished Crystal (2025), frame 0](https://github.com/Rangi42/polishedcrystal/blob/d6a4e68167467a6927967e507bb20f9a12898297/gfx/pokemon/ekans/front.png) · [SourApple](https://github.com/Rangi42/polishedcrystal/pull/733) · [Historical match](https://github.com/Rangi42/polishedcrystal/commit/690c884791ac98983c2b2610d4fe4517e2874550)",
    },
  },
  {
    name: "Arbok",
    back: {
      path: "gfx/pokemon/back_gsc/arbokb.png",
      credit: "SourApple",
      provenance: "[Polished Crystal](https://github.com/Rangi42/polishedcrystal/blob/c68502193b3a67e9cc10a6e399fa1e3c9d813d09/gfx/pokemon/arbok/back.png) · [SourApple](https://github.com/Rangi42/polishedcrystal/pull/733)",
    },
    front: {
      path: "gfx/pokemon/front_gsc/arbok.png",
      credit: "SourApple",
      provenance: "[Polished Crystal, Koga pattern, frame 0](https://github.com/Rangi42/polishedcrystal/blob/c68502193b3a67e9cc10a6e399fa1e3c9d813d09/gfx/pokemon/arbok_koga/front.png) · [SourApple](https://github.com/Rangi42/polishedcrystal/pull/746)",
    },
  },
  {
    name: "Pikachu",
    back: {
      path: "gfx/pokemon/back_gsc/pikachub.png",
      credit: "SourApple",
      provenance: "[Polished Crystal](https://github.com/Rangi42/polishedcrystal/blob/c68502193b3a67e9cc10a6e399fa1e3c9d813d09/gfx/pokemon/pikachu_plain/back.png) · [SourApple](https://github.com/Rangi42/polishedcrystal/pull/733)",
    },
    front: {
      path: "gfx/pokemon/front_gsc/pikachu.png",
      credit: "Gold",
      provenance: "[Gold](https://github.com/pret/pokegold/blob/master/gfx/pokemon/pikachu/front_gold.png) · Game Freak",
    },
  },
  {
    name: "Raichu",
    back: {
      path: "gfx/pokemon/back_gsc/raichub.png",
      credit: "SourApple",
      provenance: "[Polished Crystal](https://github.com/Rangi42/polishedcrystal/blob/c68502193b3a67e9cc10a6e399fa1e3c9d813d09/gfx/pokemon/raichu_plain/back.png) · [SourApple](https://github.com/Rangi42/polishedcrystal/pull/733)",
    },
    front: {
      path: "gfx/pokemon/front_gsc/raichu.png",
      credit: "Silver",
      provenance: "[Silver](https://github.com/pret/pokegold/blob/master/gfx/pokemon/raichu/front_silver.png) · Game Freak",
    },
  },
  {
    name: "Sandshrew",
    back: {
      path: "gfx/pokemon/back_gsc/sandshrewb.png",
      credit: "GSC",
      provenance: "[Gold/Silver](https://github.com/pret/pokegold/blob/master/gfx/pokemon/sandshrew/back.png) / [Crystal](https://github.com/pret/pokecrystal/blob/master/gfx/pokemon/sandshrew/back.png) · Game Freak",
    },
    front: {
      path: "gfx/pokemon/front_gsc/sandshrew.png",
      credit: "Crystal",
      provenance: "[Crystal, frame 0](https://github.com/pret/pokecrystal/blob/master/gfx/pokemon/sandshrew/front.png) · Game Freak",
    },
  },
  {
    name: "Sandslash",
    back: {
      path: "gfx/pokemon/back_gsc/sandslashb.png",
      credit: "SourApple",
      provenance: "[Polished Crystal](https://github.com/Rangi42/polishedcrystal/blob/c68502193b3a67e9cc10a6e399fa1e3c9d813d09/gfx/pokemon/sandslash_plain/back.png) · [SourApple](https://github.com/Rangi42/polishedcrystal/pull/733)",
    },
    front: {
      path: "gfx/pokemon/front_gsc/sandslash.png",
      credit: "Gold",
      provenance: "[Gold](https://github.com/pret/pokegold/blob/master/gfx/pokemon/sandslash/front_gold.png) · Game Freak",
    },
  },
  {
    name: "Nidoran♀",
    back: {
      path: "gfx/pokemon/back_gsc/nidoranfb.png",
      credit: "GSC",
      provenance: "[Gold/Silver](https://github.com/pret/pokegold/blob/master/gfx/pokemon/nidoran_f/back.png) / [Crystal](https://github.com/pret/pokecrystal/blob/master/gfx/pokemon/nidoran_f/back.png) · Game Freak",
    },
    front: {
      path: "gfx/pokemon/front_gsc/nidoranf.png",
      credit: "Gold",
      provenance: "[Gold](https://github.com/pret/pokegold/blob/master/gfx/pokemon/nidoran_f/front_gold.png) · Game Freak",
    },
  },
  {
    name: "Nidorina",
    back: {
      path: "gfx/pokemon/back_gsc/nidorinab.png",
      credit: "SourApple",
      provenance: "[Polished Crystal](https://github.com/Rangi42/polishedcrystal/blob/c68502193b3a67e9cc10a6e399fa1e3c9d813d09/gfx/pokemon/nidorina/back.png) · [SourApple](https://github.com/Rangi42/polishedcrystal/pull/1017)",
    },
    front: {
      path: "gfx/pokemon/front_gsc/nidorina.png",
      credit: "Silver",
      provenance: "[Silver](https://github.com/pret/pokegold/blob/master/gfx/pokemon/nidorina/front_silver.png) · Game Freak",
    },
  },
  {
    name: "Nidoqueen",
    back: {
      path: "gfx/pokemon/back_gsc/nidoqueenb.png",
      credit: "GSC",
      provenance: "[Gold/Silver](https://github.com/pret/pokegold/blob/master/gfx/pokemon/nidoqueen/back.png) / [Crystal](https://github.com/pret/pokecrystal/blob/master/gfx/pokemon/nidoqueen/back.png) · Game Freak",
    },
    front: {
      path: "gfx/pokemon/front_gsc/nidoqueen.png",
      credit: "SourApple",
      provenance: "[Polished Crystal, frame 6](https://github.com/Rangi42/polishedcrystal/blob/c68502193b3a67e9cc10a6e399fa1e3c9d813d09/gfx/pokemon/nidoqueen/front.png) · [SourApple](https://github.com/Rangi42/polishedcrystal/pull/1017)",
    },
  },
  {
    name: "Nidoran♂",
    back: {
      path: "gfx/pokemon/back_gsc/nidoranmb.png",
      credit: "SourApple",
      provenance: "[Polished Crystal](https://github.com/Rangi42/polishedcrystal/blob/c68502193b3a67e9cc10a6e399fa1e3c9d813d09/gfx/pokemon/nidoran_m/back.png) · [SourApple](https://github.com/Rangi42/polishedcrystal/pull/1017)",
    },
    front: {
      path: "gfx/pokemon/front_gsc/nidoranm.png",
      credit: "Gold",
      provenance: "[Gold](https://github.com/pret/pokegold/blob/master/gfx/pokemon/nidoran_m/front_gold.png) / [Crystal, frame 0](https://github.com/pret/pokecrystal/blob/master/gfx/pokemon/nidoran_m/front.png) · Game Freak",
    },
  },
  {
    name: "Nidorino",
    back: {
      path: "gfx/pokemon/back_gsc/nidorinob.png",
      credit: "GSC",
      provenance: "[Gold/Silver](https://github.com/pret/pokegold/blob/master/gfx/pokemon/nidorino/back.png) / [Crystal](https://github.com/pret/pokecrystal/blob/master/gfx/pokemon/nidorino/back.png) · Game Freak",
    },
    front: {
      path: "gfx/pokemon/front_gsc/nidorino.png",
      credit: "Crystal",
      provenance: "[Crystal, frame 0](https://github.com/pret/pokecrystal/blob/master/gfx/pokemon/nidorino/front.png) · Game Freak",
    },
  },
  {
    name: "Nidoking",
    back: {
      path: "gfx/pokemon/back_gsc/nidokingb.png",
      credit: "SourApple",
      provenance: "[Polished Crystal](https://github.com/Rangi42/polishedcrystal/blob/c68502193b3a67e9cc10a6e399fa1e3c9d813d09/gfx/pokemon/nidoking/back.png) · [SourApple](https://github.com/Rangi42/polishedcrystal/commit/850418444fd9d2d5f596925065429fec51b34389)",
    },
    front: {
      path: "gfx/pokemon/front_gsc/nidoking.png",
      credit: "Gold",
      provenance: "[Gold](https://github.com/pret/pokegold/blob/master/gfx/pokemon/nidoking/front_gold.png) · Game Freak",
    },
  },
  {
    name: "Clefairy",
    back: {
      path: "gfx/pokemon/back_gsc/clefairyb.png",
      credit: "GSC",
      provenance: "[Gold/Silver](https://github.com/pret/pokegold/blob/master/gfx/pokemon/clefairy/back.png) / [Crystal](https://github.com/pret/pokecrystal/blob/master/gfx/pokemon/clefairy/back.png) · Game Freak",
    },
    front: {
      path: "gfx/pokemon/front_gsc/clefairy.png",
      credit: "Gold",
      provenance: "[Gold](https://github.com/pret/pokegold/blob/master/gfx/pokemon/clefairy/front_gold.png) · Game Freak",
    },
  },
  {
    name: "Clefable",
    back: {
      path: "gfx/pokemon/back_gsc/clefableb.png",
      credit: "SourApple",
      provenance: "[Polished Crystal](https://github.com/Rangi42/polishedcrystal/blob/690c884791ac98983c2b2610d4fe4517e2874550/gfx/pokemon/clefable/back.png) · [SourApple](https://github.com/Rangi42/polishedcrystal/commit/690c884791ac98983c2b2610d4fe4517e2874550)",
    },
    front: {
      path: "gfx/pokemon/front_gsc/clefable.png",
      credit: "Silver",
      provenance: "[Silver](https://github.com/pret/pokegold/blob/master/gfx/pokemon/clefable/front_silver.png) · Game Freak",
    },
  },
  {
    name: "Vulpix",
    back: {
      path: "gfx/pokemon/back_gsc/vulpixb.png",
      credit: "SourApple",
      provenance: "[Polished Crystal](https://github.com/Rangi42/polishedcrystal/blob/c68502193b3a67e9cc10a6e399fa1e3c9d813d09/gfx/pokemon/vulpix_plain/back.png) · [SourApple](https://github.com/Rangi42/polishedcrystal/pull/733)",
    },
    front: {
      path: "gfx/pokemon/front_gsc/vulpix.png",
      credit: "Gold",
      provenance: "[Gold](https://github.com/pret/pokegold/blob/master/gfx/pokemon/vulpix/front_gold.png) · Game Freak",
    },
  },
  {
    name: "Ninetales",
    back: {
      path: "gfx/pokemon/back_gsc/ninetalesb.png",
      credit: "Crystal",
      provenance: "[Crystal](https://github.com/pret/pokecrystal/blob/master/gfx/pokemon/ninetales/back.png) · Game Freak",
    },
    front: {
      path: "gfx/pokemon/front_gsc/ninetales.png",
      credit: "Gold",
      provenance: "[Gold](https://github.com/pret/pokegold/blob/master/gfx/pokemon/ninetales/front_gold.png) · Game Freak",
    },
  },
  {
    name: "Jigglypuff",
    back: {
      path: "gfx/pokemon/back_gsc/jigglypuffb.png",
      credit: "GSC",
      provenance: "[Gold/Silver](https://github.com/pret/pokegold/blob/master/gfx/pokemon/jigglypuff/back.png) / [Crystal](https://github.com/pret/pokecrystal/blob/master/gfx/pokemon/jigglypuff/back.png) · Game Freak",
    },
    front: {
      path: "gfx/pokemon/front_gsc/jigglypuff.png",
      credit: "Silver",
      provenance: "[Silver](https://github.com/pret/pokegold/blob/master/gfx/pokemon/jigglypuff/front_silver.png) · Game Freak",
    },
  },
  {
    name: "Wigglytuff",
    back: {
      path: "gfx/pokemon/back_gsc/wigglytuffb.png",
      credit: "SourApple",
      provenance: "[Polished Crystal](https://github.com/Rangi42/polishedcrystal/blob/c68502193b3a67e9cc10a6e399fa1e3c9d813d09/gfx/pokemon/wigglytuff/back.png) · [SourApple](https://github.com/Rangi42/polishedcrystal/pull/733)",
    },
    front: {
      path: "gfx/pokemon/front_gsc/wigglytuff.png",
      credit: "SourApple",
      provenance: "[Polished Crystal, frame 0](https://github.com/Rangi42/polishedcrystal/blob/c68502193b3a67e9cc10a6e399fa1e3c9d813d09/gfx/pokemon/wigglytuff/front.png) · [SourApple](https://github.com/Rangi42/polishedcrystal/pull/733)",
    },
  },
  {
    name: "Zubat",
    back: {
      path: "gfx/pokemon/back_gsc/zubatb.png",
      credit: "GSC",
      provenance: "[Gold/Silver](https://github.com/pret/pokegold/blob/master/gfx/pokemon/zubat/back.png) / [Crystal](https://github.com/pret/pokecrystal/blob/master/gfx/pokemon/zubat/back.png) · Game Freak",
    },
    front: {
      path: "gfx/pokemon/front_gsc/zubat.png",
      credit: "SourApple",
      provenance: "[Polished Crystal, frame 0](https://github.com/Rangi42/polishedcrystal/blob/c68502193b3a67e9cc10a6e399fa1e3c9d813d09/gfx/pokemon/zubat/front.png) · [SourApple](https://github.com/Rangi42/polishedcrystal/pull/733)",
    },
  },
  {
    name: "Golbat",
    back: {
      path: "gfx/pokemon/back_gsc/golbatb.png",
      credit: "SourApple",
      provenance: "[Polished Crystal](https://github.com/Rangi42/polishedcrystal/blob/c68502193b3a67e9cc10a6e399fa1e3c9d813d09/gfx/pokemon/golbat/back.png) · [SourApple](https://github.com/Rangi42/polishedcrystal/pull/733)",
    },
    front: {
      path: "gfx/pokemon/front_gsc/golbat.png",
      credit: "SourApple",
      provenance: "[Polished Crystal, frame 0](https://github.com/Rangi42/polishedcrystal/blob/c68502193b3a67e9cc10a6e399fa1e3c9d813d09/gfx/pokemon/golbat/front.png) · [SourApple](https://github.com/Rangi42/polishedcrystal/pull/733)",
    },
  },
  {
    name: "Oddish",
    back: {
      path: "gfx/pokemon/back_gsc/oddishb.png",
      credit: "GSC",
      provenance: "[Gold/Silver](https://github.com/pret/pokegold/blob/master/gfx/pokemon/oddish/back.png) / [Crystal](https://github.com/pret/pokecrystal/blob/master/gfx/pokemon/oddish/back.png) · Game Freak",
    },
    front: {
      path: "gfx/pokemon/front_gsc/oddish.png",
      credit: "Crystal",
      provenance: "[Crystal, frame 0](https://github.com/pret/pokecrystal/blob/master/gfx/pokemon/oddish/front.png) · Game Freak",
    },
  },
  {
    name: "Gloom",
    back: {
      path: "gfx/pokemon/back_gsc/gloomb.png",
      credit: "SourApple",
      provenance: "[Polished Crystal](https://github.com/Rangi42/polishedcrystal/blob/c68502193b3a67e9cc10a6e399fa1e3c9d813d09/gfx/pokemon/gloom/back.png) · [SourApple](https://github.com/Rangi42/polishedcrystal/pull/733)",
    },
    front: {
      path: "gfx/pokemon/front_gsc/gloom.png",
      credit: "Silver",
      provenance: "[Silver](https://github.com/pret/pokegold/blob/master/gfx/pokemon/gloom/front_silver.png) · Game Freak",
    },
  },
  {
    name: "Vileplume",
    back: {
      path: "gfx/pokemon/back_gsc/vileplumeb.png",
      credit: "GSC",
      provenance: "[Gold/Silver](https://github.com/pret/pokegold/blob/master/gfx/pokemon/vileplume/back.png) / [Crystal](https://github.com/pret/pokecrystal/blob/master/gfx/pokemon/vileplume/back.png) · Game Freak",
    },
    front: {
      path: "gfx/pokemon/front_gsc/vileplume.png",
      credit: "Gold",
      provenance: "[Gold](https://github.com/pret/pokegold/blob/master/gfx/pokemon/vileplume/front_gold.png) · Game Freak",
    },
  },
  {
    name: "Paras",
    back: {
      path: "gfx/pokemon/back_gsc/parasb.png",
      credit: "SourApple",
      provenance: "[Polished Crystal](https://github.com/Rangi42/polishedcrystal/blob/c68502193b3a67e9cc10a6e399fa1e3c9d813d09/gfx/pokemon/paras/back.png) · [SourApple](https://github.com/Rangi42/polishedcrystal/pull/1017)",
    },
    front: {
      path: "gfx/pokemon/front_gsc/paras.png",
      credit: "Silver",
      provenance: "[Silver](https://github.com/pret/pokegold/blob/master/gfx/pokemon/paras/front_silver.png) · Game Freak",
    },
  },
  {
    name: "Parasect",
    back: {
      path: "gfx/pokemon/back_gsc/parasectb.png",
      credit: "SourApple",
      provenance: "[Polished Crystal](https://github.com/Rangi42/polishedcrystal/blob/c68502193b3a67e9cc10a6e399fa1e3c9d813d09/gfx/pokemon/parasect/back.png) · [SourApple](https://github.com/Rangi42/polishedcrystal/pull/1017)",
    },
    front: {
      path: "gfx/pokemon/front_gsc/parasect.png",
      credit: "Gold",
      provenance: "[Gold](https://github.com/pret/pokegold/blob/master/gfx/pokemon/parasect/front_gold.png) · Game Freak",
    },
  },
  {
    name: "Venonat",
    back: {
      path: "gfx/pokemon/back_gsc/venonatb.png",
      credit: "GSC",
      provenance: "[Gold/Silver](https://github.com/pret/pokegold/blob/master/gfx/pokemon/venonat/back.png) / [Crystal](https://github.com/pret/pokecrystal/blob/master/gfx/pokemon/venonat/back.png) · Game Freak",
    },
    front: {
      path: "gfx/pokemon/front_gsc/venonat.png",
      credit: "Gold",
      provenance: "[Gold](https://github.com/pret/pokegold/blob/master/gfx/pokemon/venonat/front_gold.png) · Game Freak",
    },
  },
  {
    name: "Venomoth",
    back: {
      path: "gfx/pokemon/back_gsc/venomothb.png",
      credit: "SourApple",
      provenance: "[Polished Crystal](https://github.com/Rangi42/polishedcrystal/blob/14e1f3b68cfd40bc5cd74a9d6fc72c634de9ac9c/gfx/pokemon/venomoth/back.png) · [SourApple](https://github.com/Rangi42/polishedcrystal/commit/14e1f3b68cfd40bc5cd74a9d6fc72c634de9ac9c)",
    },
    front: {
      path: "gfx/pokemon/front_gsc/venomoth.png",
      credit: "SourApple",
      provenance: "[Polished Crystal, frame 0](https://github.com/Rangi42/polishedcrystal/blob/14e1f3b68cfd40bc5cd74a9d6fc72c634de9ac9c/gfx/pokemon/venomoth/front.png) · [SourApple](https://github.com/Rangi42/polishedcrystal/commit/14e1f3b68cfd40bc5cd74a9d6fc72c634de9ac9c)",
    },
  },
  {
    name: "Diglett",
    back: {
      path: "gfx/pokemon/back_gsc/diglettb.png",
      credit: "SourApple",
      provenance: "[Polished Crystal](https://github.com/Rangi42/polishedcrystal/blob/c68502193b3a67e9cc10a6e399fa1e3c9d813d09/gfx/pokemon/diglett_plain/back.png) · [SourApple](https://github.com/Rangi42/polishedcrystal/pull/733)",
    },
    front: {
      path: "gfx/pokemon/front_gsc/diglett.png",
      credit: "Gold",
      provenance: "[Gold](https://github.com/pret/pokegold/blob/master/gfx/pokemon/diglett/front_gold.png) · Game Freak",
    },
  },
  {
    name: "Dugtrio",
    back: {
      path: "gfx/pokemon/back_gsc/dugtriob.png",
      credit: "SourApple",
      provenance: "[Polished Crystal](https://github.com/Rangi42/polishedcrystal/blob/c68502193b3a67e9cc10a6e399fa1e3c9d813d09/gfx/pokemon/dugtrio_plain/back.png) · [SourApple](https://github.com/Rangi42/polishedcrystal/pull/733)",
    },
    front: {
      path: "gfx/pokemon/front_gsc/dugtrio.png",
      credit: "Silver",
      provenance: "[Silver](https://github.com/pret/pokegold/blob/master/gfx/pokemon/dugtrio/front_silver.png) · Game Freak",
    },
  },
  {
    name: "Meowth",
    back: {
      path: "gfx/pokemon/back_gsc/meowthb.png",
      credit: "SourApple",
      provenance: "[Polished Crystal](https://github.com/Rangi42/polishedcrystal/blob/c68502193b3a67e9cc10a6e399fa1e3c9d813d09/gfx/pokemon/meowth_plain/back.png) · [SourApple](https://github.com/Rangi42/polishedcrystal/commit/1d7929c7e5b88a3eb6a83e710933d71c879ae8ba)",
    },
    front: {
      path: "gfx/pokemon/front_gsc/meowth.png",
      credit: "Silver",
      provenance: "[Silver](https://github.com/pret/pokegold/blob/master/gfx/pokemon/meowth/front_silver.png) · Game Freak",
    },
  },
  {
    name: "Persian",
    back: {
      path: "gfx/pokemon/back_gsc/persianb.png",
      credit: "GSC",
      provenance: "[Gold/Silver](https://github.com/pret/pokegold/blob/master/gfx/pokemon/persian/back.png) / [Crystal](https://github.com/pret/pokecrystal/blob/master/gfx/pokemon/persian/back.png) · Game Freak",
    },
    front: {
      path: "gfx/pokemon/front_gsc/persian.png",
      credit: "Crystal",
      provenance: "[Crystal, frame 0](https://github.com/pret/pokecrystal/blob/master/gfx/pokemon/persian/front.png) · Game Freak",
    },
  },
  {
    name: "Psyduck",
    back: {
      path: "gfx/pokemon/back_gsc/psyduckb.png",
      credit: "GSC",
      provenance: "[Gold/Silver](https://github.com/pret/pokegold/blob/master/gfx/pokemon/psyduck/back.png) / [Crystal](https://github.com/pret/pokecrystal/blob/master/gfx/pokemon/psyduck/back.png) · Game Freak",
    },
    front: {
      path: "gfx/pokemon/front_gsc/psyduck.png",
      credit: "SourApple",
      provenance: "[Polished Crystal, frame 0](https://github.com/Rangi42/polishedcrystal/blob/c68502193b3a67e9cc10a6e399fa1e3c9d813d09/gfx/pokemon/psyduck/front.png) · [SourApple](https://github.com/Rangi42/polishedcrystal/pull/1017)",
    },
  },
  {
    name: "Golduck",
    back: {
      path: "gfx/pokemon/back_gsc/golduckb.png",
      credit: "SourApple",
      provenance: "[Polished Crystal](https://github.com/Rangi42/polishedcrystal/blob/c68502193b3a67e9cc10a6e399fa1e3c9d813d09/gfx/pokemon/golduck/back.png) · [SourApple](https://github.com/Rangi42/polishedcrystal/pull/1017)",
    },
    front: {
      path: "gfx/pokemon/front_gsc/golduck.png",
      credit: "SourApple",
      provenance: "[Polished Crystal, frame 1](https://github.com/Rangi42/polishedcrystal/blob/c68502193b3a67e9cc10a6e399fa1e3c9d813d09/gfx/pokemon/golduck/front.png) · [SourApple](https://github.com/Rangi42/polishedcrystal/pull/1017)",
    },
  },
  {
    name: "Mankey",
    back: {
      path: "gfx/pokemon/back_gsc/mankeyb.png",
      credit: "GSC",
      provenance: "[Gold/Silver](https://github.com/pret/pokegold/blob/master/gfx/pokemon/mankey/back.png) / [Crystal](https://github.com/pret/pokecrystal/blob/master/gfx/pokemon/mankey/back.png) · Game Freak",
    },
    front: {
      path: "gfx/pokemon/front_gsc/mankey.png",
      credit: "Gold",
      provenance: "[Gold](https://github.com/pret/pokegold/blob/master/gfx/pokemon/mankey/front_gold.png) · Game Freak",
    },
  },
  {
    name: "Primeape",
    back: {
      path: "gfx/pokemon/back_gsc/primeapeb.png",
      credit: "GSC",
      provenance: "[Gold/Silver](https://github.com/pret/pokegold/blob/master/gfx/pokemon/primeape/back.png) / [Crystal](https://github.com/pret/pokecrystal/blob/master/gfx/pokemon/primeape/back.png) · Game Freak",
    },
    front: {
      path: "gfx/pokemon/front_gsc/primeape.png",
      credit: "Gold",
      provenance: "[Gold](https://github.com/pret/pokegold/blob/master/gfx/pokemon/primeape/front_gold.png) · Game Freak",
    },
  },
  {
    name: "Growlithe",
    back: {
      path: "gfx/pokemon/back_gsc/growlitheb.png",
      credit: "GSC",
      provenance: "[Gold/Silver](https://github.com/pret/pokegold/blob/master/gfx/pokemon/growlithe/back.png) / [Crystal](https://github.com/pret/pokecrystal/blob/master/gfx/pokemon/growlithe/back.png) · Game Freak",
    },
    front: {
      path: "gfx/pokemon/front_gsc/growlithe.png",
      credit: "Gold",
      provenance: "[Gold](https://github.com/pret/pokegold/blob/master/gfx/pokemon/growlithe/front_gold.png) / [Crystal, frame 0](https://github.com/pret/pokecrystal/blob/master/gfx/pokemon/growlithe/front.png) · Game Freak",
    },
  },
  {
    name: "Arcanine",
    back: {
      path: "gfx/pokemon/back_gsc/arcanineb.png",
      credit: "GSC",
      provenance: "[Gold/Silver](https://github.com/pret/pokegold/blob/master/gfx/pokemon/arcanine/back.png) / [Crystal](https://github.com/pret/pokecrystal/blob/master/gfx/pokemon/arcanine/back.png) · Game Freak",
    },
    front: {
      path: "gfx/pokemon/front_gsc/arcanine.png",
      credit: "Silver",
      provenance: "[Silver](https://github.com/pret/pokegold/blob/master/gfx/pokemon/arcanine/front_silver.png) · Game Freak",
    },
  },
  {
    name: "Poliwag",
    back: {
      path: "gfx/pokemon/back_gsc/poliwagb.png",
      credit: "SourApple",
      provenance: "[Polished Crystal](https://github.com/Rangi42/polishedcrystal/blob/c68502193b3a67e9cc10a6e399fa1e3c9d813d09/gfx/pokemon/poliwag/back.png) · [SourApple](https://github.com/Rangi42/polishedcrystal/pull/733)",
    },
    front: {
      path: "gfx/pokemon/front_gsc/poliwag.png",
      credit: "Silver",
      provenance: "[Silver](https://github.com/pret/pokegold/blob/master/gfx/pokemon/poliwag/front_silver.png) · Game Freak",
    },
  },
  {
    name: "Poliwhirl",
    back: {
      path: "gfx/pokemon/back_gsc/poliwhirlb.png",
      credit: "SourApple",
      provenance: "[Polished Crystal](https://github.com/Rangi42/polishedcrystal/blob/c68502193b3a67e9cc10a6e399fa1e3c9d813d09/gfx/pokemon/poliwhirl/back.png) · [SourApple](https://github.com/Rangi42/polishedcrystal/pull/733)",
    },
    front: {
      path: "gfx/pokemon/front_gsc/poliwhirl.png",
      credit: "Gold",
      provenance: "[Gold](https://github.com/pret/pokegold/blob/master/gfx/pokemon/poliwhirl/front_gold.png) · Game Freak",
    },
  },
  {
    name: "Poliwrath",
    back: {
      path: "gfx/pokemon/back_gsc/poliwrathb.png",
      credit: "SourApple",
      provenance: "[Polished Crystal](https://github.com/Rangi42/polishedcrystal/blob/c68502193b3a67e9cc10a6e399fa1e3c9d813d09/gfx/pokemon/poliwrath/back.png) · [SourApple](https://github.com/Rangi42/polishedcrystal/pull/733)",
    },
    front: {
      path: "gfx/pokemon/front_gsc/poliwrath.png",
      credit: "Gold",
      provenance: "[Gold](https://github.com/pret/pokegold/blob/master/gfx/pokemon/poliwrath/front_gold.png) · Game Freak",
    },
  },
  {
    name: "Abra",
    back: {
      path: "gfx/pokemon/back_gsc/abrab.png",
      credit: "GSC",
      provenance: "[Gold/Silver](https://github.com/pret/pokegold/blob/master/gfx/pokemon/abra/back.png) / [Crystal](https://github.com/pret/pokecrystal/blob/master/gfx/pokemon/abra/back.png) · Game Freak",
    },
    front: {
      path: "gfx/pokemon/front_gsc/abra.png",
      credit: "Gold",
      provenance: "[Gold](https://github.com/pret/pokegold/blob/master/gfx/pokemon/abra/front_gold.png) · Game Freak",
    },
  },
  {
    name: "Kadabra",
    back: {
      path: "gfx/pokemon/back_gsc/kadabrab.png",
      credit: "GSC",
      provenance: "[Gold/Silver](https://github.com/pret/pokegold/blob/master/gfx/pokemon/kadabra/back.png) / [Crystal](https://github.com/pret/pokecrystal/blob/master/gfx/pokemon/kadabra/back.png) · Game Freak",
    },
    front: {
      path: "gfx/pokemon/front_gsc/kadabra.png",
      credit: "Gold",
      provenance: "[Gold](https://github.com/pret/pokegold/blob/master/gfx/pokemon/kadabra/front_gold.png) / [Crystal, frame 0](https://github.com/pret/pokecrystal/blob/master/gfx/pokemon/kadabra/front.png) · Game Freak",
    },
  },
  {
    name: "Alakazam",
    back: {
      path: "gfx/pokemon/back_gsc/alakazamb.png",
      credit: "SourApple",
      provenance: "[Polished Crystal](https://github.com/Rangi42/polishedcrystal/blob/c68502193b3a67e9cc10a6e399fa1e3c9d813d09/gfx/pokemon/alakazam/back.png) · [SourApple](https://github.com/Rangi42/polishedcrystal/commit/b5d22f74948f01ff28dd521de5969e829b11f876)",
    },
    front: {
      path: "gfx/pokemon/front_gsc/alakazam.png",
      credit: "Crystal",
      provenance: "[Crystal, frame 0](https://github.com/pret/pokecrystal/blob/master/gfx/pokemon/alakazam/front.png) · Game Freak",
    },
  },
  {
    name: "Machop",
    back: {
      path: "gfx/pokemon/back_gsc/machopb.png",
      credit: "GSC",
      provenance: "[Gold/Silver](https://github.com/pret/pokegold/blob/master/gfx/pokemon/machop/back.png) / [Crystal](https://github.com/pret/pokecrystal/blob/master/gfx/pokemon/machop/back.png) · Game Freak",
    },
    front: {
      path: "gfx/pokemon/front_gsc/machop.png",
      credit: "Gold",
      provenance: "[Gold](https://github.com/pret/pokegold/blob/master/gfx/pokemon/machop/front_gold.png) · Game Freak",
    },
  },
  {
    name: "Machoke",
    back: {
      path: "gfx/pokemon/back_gsc/machokeb.png",
      credit: "SourApple",
      provenance: "[Polished Crystal](https://github.com/Rangi42/polishedcrystal/blob/c68502193b3a67e9cc10a6e399fa1e3c9d813d09/gfx/pokemon/machoke/back.png) · [SourApple](https://github.com/Rangi42/polishedcrystal/pull/733)",
    },
    front: {
      path: "gfx/pokemon/front_gsc/machoke.png",
      credit: "Crystal",
      provenance: "[Crystal, frame 1](https://github.com/pret/pokecrystal/blob/master/gfx/pokemon/machoke/front.png) · Game Freak",
    },
  },
  {
    name: "Machamp",
    back: {
      path: "gfx/pokemon/back_gsc/machampb.png",
      credit: "GSC",
      provenance: "[Gold/Silver](https://github.com/pret/pokegold/blob/master/gfx/pokemon/machamp/back.png) / [Crystal](https://github.com/pret/pokecrystal/blob/master/gfx/pokemon/machamp/back.png) · Game Freak",
    },
    front: {
      path: "gfx/pokemon/front_gsc/machamp.png",
      credit: "Silver",
      provenance: "[Silver](https://github.com/pret/pokegold/blob/master/gfx/pokemon/machamp/front_silver.png) · Game Freak",
    },
  },
  {
    name: "Bellsprout",
    back: {
      path: "gfx/pokemon/back_gsc/bellsproutb.png",
      credit: "Crystal",
      provenance: "[Crystal](https://github.com/pret/pokecrystal/blob/master/gfx/pokemon/bellsprout/back.png) · Game Freak",
    },
    front: {
      path: "gfx/pokemon/front_gsc/bellsprout.png",
      credit: "Gold",
      provenance: "[Gold](https://github.com/pret/pokegold/blob/master/gfx/pokemon/bellsprout/front_gold.png) · Game Freak",
    },
  },
  {
    name: "Weepinbell",
    back: {
      path: "gfx/pokemon/back_gsc/weepinbellb.png",
      credit: "SourApple",
      provenance: "[Polished Crystal](https://github.com/Rangi42/polishedcrystal/blob/c68502193b3a67e9cc10a6e399fa1e3c9d813d09/gfx/pokemon/weepinbell/back.png) · [SourApple](https://github.com/Rangi42/polishedcrystal/pull/733)",
    },
    front: {
      path: "gfx/pokemon/front_gsc/weepinbell.png",
      credit: "Silver",
      provenance: "[Silver](https://github.com/pret/pokegold/blob/master/gfx/pokemon/weepinbell/front_silver.png) · Game Freak",
    },
  },
  {
    name: "Victreebel",
    back: {
      path: "gfx/pokemon/back_gsc/victreebelb.png",
      credit: "SourApple",
      provenance: "[Polished Crystal](https://github.com/Rangi42/polishedcrystal/blob/c68502193b3a67e9cc10a6e399fa1e3c9d813d09/gfx/pokemon/victreebel/back.png) · [SourApple](https://github.com/Rangi42/polishedcrystal/pull/1017)",
    },
    front: {
      path: "gfx/pokemon/front_gsc/victreebel.png",
      credit: "SourApple",
      provenance: "[Polished Crystal, frame 0](https://github.com/Rangi42/polishedcrystal/blob/c68502193b3a67e9cc10a6e399fa1e3c9d813d09/gfx/pokemon/victreebel/front.png) · [SourApple](https://github.com/Rangi42/polishedcrystal/pull/733)",
    },
  },
  {
    name: "Tentacool",
    back: {
      path: "gfx/pokemon/back_gsc/tentacoolb.png",
      credit: "GSC",
      provenance: "[Gold/Silver](https://github.com/pret/pokegold/blob/master/gfx/pokemon/tentacool/back.png) / [Crystal](https://github.com/pret/pokecrystal/blob/master/gfx/pokemon/tentacool/back.png) · Game Freak",
    },
    front: {
      path: "gfx/pokemon/front_gsc/tentacool.png",
      credit: "Silver",
      provenance: "[Silver](https://github.com/pret/pokegold/blob/master/gfx/pokemon/tentacool/front_silver.png) · Game Freak",
    },
  },
  {
    name: "Tentacruel",
    back: {
      path: "gfx/pokemon/back_gsc/tentacruelb.png",
      credit: "GSC",
      provenance: "[Gold/Silver](https://github.com/pret/pokegold/blob/master/gfx/pokemon/tentacruel/back.png) / [Crystal](https://github.com/pret/pokecrystal/blob/master/gfx/pokemon/tentacruel/back.png) · Game Freak",
    },
    front: {
      path: "gfx/pokemon/front_gsc/tentacruel.png",
      credit: "Silver",
      provenance: "[Silver](https://github.com/pret/pokegold/blob/master/gfx/pokemon/tentacruel/front_silver.png) · Game Freak",
    },
  },
  {
    name: "Geodude",
    back: {
      path: "gfx/pokemon/back_gsc/geodudeb.png",
      credit: "GSC",
      provenance: "[Gold/Silver](https://github.com/pret/pokegold/blob/master/gfx/pokemon/geodude/back.png) / [Crystal](https://github.com/pret/pokecrystal/blob/master/gfx/pokemon/geodude/back.png) · Game Freak",
    },
    front: {
      path: "gfx/pokemon/front_gsc/geodude.png",
      credit: "SourApple",
      provenance: "[Polished Crystal, frame 0](https://github.com/Rangi42/polishedcrystal/blob/c68502193b3a67e9cc10a6e399fa1e3c9d813d09/gfx/pokemon/geodude_plain/front.png) · [SourApple](https://github.com/Rangi42/polishedcrystal/pull/733)",
    },
  },
  {
    name: "Graveler",
    back: {
      path: "gfx/pokemon/back_gsc/gravelerb.png",
      credit: "GSC",
      provenance: "[Gold/Silver](https://github.com/pret/pokegold/blob/master/gfx/pokemon/graveler/back.png) / [Crystal](https://github.com/pret/pokecrystal/blob/master/gfx/pokemon/graveler/back.png) · Game Freak",
    },
    front: {
      path: "gfx/pokemon/front_gsc/graveler.png",
      credit: "Silver",
      provenance: "[Silver](https://github.com/pret/pokegold/blob/master/gfx/pokemon/graveler/front_silver.png) · Game Freak",
    },
  },
  {
    name: "Golem",
    back: {
      path: "gfx/pokemon/back_gsc/golemb.png",
      credit: "SourApple",
      provenance: "[Polished Crystal](https://github.com/Rangi42/polishedcrystal/blob/c68502193b3a67e9cc10a6e399fa1e3c9d813d09/gfx/pokemon/golem_plain/back.png) · [SourApple](https://github.com/Rangi42/polishedcrystal/pull/733)",
    },
    front: {
      path: "gfx/pokemon/front_gsc/golem.png",
      credit: "Gold",
      provenance: "[Gold](https://github.com/pret/pokegold/blob/master/gfx/pokemon/golem/front_gold.png) · Game Freak",
    },
  },
  {
    name: "Ponyta",
    back: {
      path: "gfx/pokemon/back_gsc/ponytab.png",
      credit: "GSC",
      provenance: "[Gold/Silver](https://github.com/pret/pokegold/blob/master/gfx/pokemon/ponyta/back.png) / [Crystal](https://github.com/pret/pokecrystal/blob/master/gfx/pokemon/ponyta/back.png) · Game Freak",
    },
    front: {
      path: "gfx/pokemon/front_gsc/ponyta.png",
      credit: "SourApple",
      provenance: "[Polished Crystal, frame 0](https://github.com/Rangi42/polishedcrystal/blob/c68502193b3a67e9cc10a6e399fa1e3c9d813d09/gfx/pokemon/ponyta_plain/front.png) · [SourApple](https://github.com/Rangi42/polishedcrystal/pull/733)",
    },
  },
  {
    name: "Rapidash",
    back: {
      path: "gfx/pokemon/back_gsc/rapidashb.png",
      credit: "GSC",
      provenance: "[Gold/Silver](https://github.com/pret/pokegold/blob/master/gfx/pokemon/rapidash/back.png) / [Crystal](https://github.com/pret/pokecrystal/blob/master/gfx/pokemon/rapidash/back.png) · Game Freak",
    },
    front: {
      path: "gfx/pokemon/front_gsc/rapidash.png",
      credit: "Silver",
      provenance: "[Silver](https://github.com/pret/pokegold/blob/master/gfx/pokemon/rapidash/front_silver.png) · Game Freak",
    },
  },
  {
    name: "Slowpoke",
    back: {
      path: "gfx/pokemon/back_gsc/slowpokeb.png",
      credit: "SourApple",
      provenance: "[Polished Crystal](https://github.com/Rangi42/polishedcrystal/blob/c68502193b3a67e9cc10a6e399fa1e3c9d813d09/gfx/pokemon/slowpoke_plain/back.png) · [SourApple](https://github.com/Rangi42/polishedcrystal/pull/733)",
    },
    front: {
      path: "gfx/pokemon/front_gsc/slowpoke.png",
      credit: "Gold",
      provenance: "[Gold](https://github.com/pret/pokegold/blob/master/gfx/pokemon/slowpoke/front_gold.png) · Game Freak",
    },
  },
  {
    name: "Slowbro",
    back: {
      path: "gfx/pokemon/back_gsc/slowbrob.png",
      credit: "SourApple",
      provenance: "[Polished Crystal](https://github.com/Rangi42/polishedcrystal/blob/c68502193b3a67e9cc10a6e399fa1e3c9d813d09/gfx/pokemon/slowbro_plain/back.png) · [SourApple](https://github.com/Rangi42/polishedcrystal/pull/1017)",
    },
    front: {
      path: "gfx/pokemon/front_gsc/slowbro.png",
      credit: "SourApple",
      provenance: "[Polished Crystal, frame 0](https://github.com/Rangi42/polishedcrystal/blob/dc81fb9b7912b9de2933d87c5c709ed809203d6f/gfx/pokemon/slowbro_plain/front.png) · [SourApple](https://github.com/Rangi42/polishedcrystal/commit/dc81fb9b7912b9de2933d87c5c709ed809203d6f)",
    },
  },
  {
    name: "Magnemite",
    back: {
      path: "gfx/pokemon/back_gsc/magnemiteb.png",
      credit: "SourApple",
      provenance: "[Polished Crystal](https://github.com/Rangi42/polishedcrystal/blob/c68502193b3a67e9cc10a6e399fa1e3c9d813d09/gfx/pokemon/magnemite/back.png) · [SourApple](https://github.com/Rangi42/polishedcrystal/pull/733)",
    },
    front: {
      path: "gfx/pokemon/front_gsc/magnemite.png",
      credit: "SourApple",
      provenance: "[Polished Crystal, frame 0](https://github.com/Rangi42/polishedcrystal/blob/c68502193b3a67e9cc10a6e399fa1e3c9d813d09/gfx/pokemon/magnemite/front.png) · [SourApple](https://github.com/Rangi42/polishedcrystal/pull/733)",
    },
  },
  {
    name: "Magneton",
    back: {
      path: "gfx/pokemon/back_gsc/magnetonb.png",
      credit: "SourApple",
      provenance: "[Polished Crystal](https://github.com/Rangi42/polishedcrystal/blob/c68502193b3a67e9cc10a6e399fa1e3c9d813d09/gfx/pokemon/magneton/back.png) · [SourApple](https://github.com/Rangi42/polishedcrystal/pull/733)",
    },
    front: {
      path: "gfx/pokemon/front_gsc/magneton.png",
      credit: "Gold",
      provenance: "[Gold](https://github.com/pret/pokegold/blob/master/gfx/pokemon/magneton/front_gold.png) / [Crystal, frame 0](https://github.com/pret/pokecrystal/blob/master/gfx/pokemon/magneton/front.png) · Game Freak",
    },
  },
  {
    name: "Farfetch’d",
    back: {
      path: "gfx/pokemon/back_gsc/farfetchdb.png",
      credit: "GSC",
      provenance: "[Gold/Silver](https://github.com/pret/pokegold/blob/master/gfx/pokemon/farfetch_d/back.png) / [Crystal](https://github.com/pret/pokecrystal/blob/master/gfx/pokemon/farfetch_d/back.png) · Game Freak",
    },
    front: {
      path: "gfx/pokemon/front_gsc/farfetchd.png",
      credit: "SourApple",
      provenance: "[Polished Crystal, frame 0](https://github.com/Rangi42/polishedcrystal/blob/c68502193b3a67e9cc10a6e399fa1e3c9d813d09/gfx/pokemon/farfetch_d_plain/front.png) · [SourApple](https://github.com/Rangi42/polishedcrystal/pull/733)",
    },
  },
  {
    name: "Doduo",
    back: {
      path: "gfx/pokemon/back_gsc/doduob.png",
      credit: "GSC",
      provenance: "[Gold/Silver](https://github.com/pret/pokegold/blob/master/gfx/pokemon/doduo/back.png) / [Crystal](https://github.com/pret/pokecrystal/blob/master/gfx/pokemon/doduo/back.png) · Game Freak",
    },
    front: {
      path: "gfx/pokemon/front_gsc/doduo.png",
      credit: "Silver",
      provenance: "[Silver](https://github.com/pret/pokegold/blob/master/gfx/pokemon/doduo/front_silver.png) · Game Freak",
    },
  },
  {
    name: "Dodrio",
    back: {
      path: "gfx/pokemon/back_gsc/dodriob.png",
      credit: "SourApple",
      provenance: "[Polished Crystal](https://github.com/Rangi42/polishedcrystal/blob/c68502193b3a67e9cc10a6e399fa1e3c9d813d09/gfx/pokemon/dodrio/back.png) · [SourApple](https://github.com/Rangi42/polishedcrystal/pull/1017)",
    },
    front: {
      path: "gfx/pokemon/front_gsc/dodrio.png",
      credit: "Gold",
      provenance: "[Gold](https://github.com/pret/pokegold/blob/master/gfx/pokemon/dodrio/front_gold.png) · Game Freak",
    },
  },
  {
    name: "Seel",
    back: {
      path: "gfx/pokemon/back_gsc/seelb.png",
      credit: "GSC",
      provenance: "[Gold/Silver](https://github.com/pret/pokegold/blob/master/gfx/pokemon/seel/back.png) / [Crystal](https://github.com/pret/pokecrystal/blob/master/gfx/pokemon/seel/back.png) · Game Freak",
    },
    front: {
      path: "gfx/pokemon/front_gsc/seel.png",
      credit: "Silver",
      provenance: "[Silver](https://github.com/pret/pokegold/blob/master/gfx/pokemon/seel/front_silver.png) · Game Freak",
    },
  },
  {
    name: "Dewgong",
    back: {
      path: "gfx/pokemon/back_gsc/dewgongb.png",
      credit: "GSC",
      provenance: "[Gold/Silver](https://github.com/pret/pokegold/blob/master/gfx/pokemon/dewgong/back.png) / [Crystal](https://github.com/pret/pokecrystal/blob/master/gfx/pokemon/dewgong/back.png) · Game Freak",
    },
    front: {
      path: "gfx/pokemon/front_gsc/dewgong.png",
      credit: "Silver",
      provenance: "[Silver](https://github.com/pret/pokegold/blob/master/gfx/pokemon/dewgong/front_silver.png) · Game Freak",
    },
  },
  {
    name: "Grimer",
    back: {
      path: "gfx/pokemon/back_gsc/grimerb.png",
      credit: "Crystal",
      provenance: "[Crystal](https://github.com/pret/pokecrystal/blob/master/gfx/pokemon/grimer/back.png) · Game Freak",
    },
    front: {
      path: "gfx/pokemon/front_gsc/grimer.png",
      credit: "Silver",
      provenance: "[Silver](https://github.com/pret/pokegold/blob/master/gfx/pokemon/grimer/front_silver.png) · Game Freak",
    },
  },
  {
    name: "Muk",
    back: {
      path: "gfx/pokemon/back_gsc/mukb.png",
      credit: "SourApple",
      provenance: "[Polished Crystal](https://github.com/Rangi42/polishedcrystal/blob/c68502193b3a67e9cc10a6e399fa1e3c9d813d09/gfx/pokemon/muk_plain/back.png) · [SourApple](https://github.com/Rangi42/polishedcrystal/pull/733)",
    },
    front: {
      path: "gfx/pokemon/front_gsc/muk.png",
      credit: "SourApple",
      provenance: "[Polished Crystal, frame 0](https://github.com/Rangi42/polishedcrystal/blob/c68502193b3a67e9cc10a6e399fa1e3c9d813d09/gfx/pokemon/muk_plain/front.png) · [SourApple](https://github.com/Rangi42/polishedcrystal/pull/733)",
    },
  },
  {
    name: "Shellder",
    back: {
      path: "gfx/pokemon/back_gsc/shellderb.png",
      credit: "SourApple",
      provenance: "[Polished Crystal](https://github.com/Rangi42/polishedcrystal/blob/c68502193b3a67e9cc10a6e399fa1e3c9d813d09/gfx/pokemon/shellder/back.png) · [SourApple](https://github.com/Rangi42/polishedcrystal/pull/733)",
    },
    front: {
      path: "gfx/pokemon/front_gsc/shellder.png",
      credit: "SourApple",
      provenance: "[Polished Crystal, frame 0](https://github.com/Rangi42/polishedcrystal/blob/c68502193b3a67e9cc10a6e399fa1e3c9d813d09/gfx/pokemon/shellder/front.png) · [SourApple](https://github.com/Rangi42/polishedcrystal/pull/1017)",
    },
  },
  {
    name: "Cloyster",
    back: {
      path: "gfx/pokemon/back_gsc/cloysterb.png",
      credit: "SourApple",
      provenance: "[Polished Crystal](https://github.com/Rangi42/polishedcrystal/blob/c68502193b3a67e9cc10a6e399fa1e3c9d813d09/gfx/pokemon/cloyster/back.png) · [SourApple](https://github.com/Rangi42/polishedcrystal/pull/1017)",
    },
    front: {
      path: "gfx/pokemon/front_gsc/cloyster.png",
      credit: "Silver",
      provenance: "[Silver](https://github.com/pret/pokegold/blob/master/gfx/pokemon/cloyster/front_silver.png) · Game Freak",
    },
  },
  {
    name: "Gastly",
    back: {
      path: "gfx/pokemon/back_gsc/gastlyb.png",
      credit: "SourApple",
      provenance: "[Polished Crystal](https://github.com/Rangi42/polishedcrystal/blob/dc81fb9b7912b9de2933d87c5c709ed809203d6f/gfx/pokemon/gastly/back.png) · [SourApple](https://github.com/Rangi42/polishedcrystal/commit/dc81fb9b7912b9de2933d87c5c709ed809203d6f)",
    },
    front: {
      path: "gfx/pokemon/front_gsc/gastly.png",
      credit: "Silver",
      provenance: "[Silver](https://github.com/pret/pokegold/blob/master/gfx/pokemon/gastly/front_silver.png) · Game Freak",
    },
  },
  {
    name: "Haunter",
    back: {
      path: "gfx/pokemon/back_gsc/haunterb.png",
      credit: "GSC",
      provenance: "[Gold/Silver](https://github.com/pret/pokegold/blob/master/gfx/pokemon/haunter/back.png) / [Crystal](https://github.com/pret/pokecrystal/blob/master/gfx/pokemon/haunter/back.png) · Game Freak",
    },
    front: {
      path: "gfx/pokemon/front_gsc/haunter.png",
      credit: "Gold",
      provenance: "[Gold](https://github.com/pret/pokegold/blob/master/gfx/pokemon/haunter/front_gold.png) · Game Freak",
    },
  },
  {
    name: "Gengar",
    back: {
      path: "gfx/pokemon/back_gsc/gengarb.png",
      credit: "GSC",
      provenance: "[Gold/Silver](https://github.com/pret/pokegold/blob/master/gfx/pokemon/gengar/back.png) / [Crystal](https://github.com/pret/pokecrystal/blob/master/gfx/pokemon/gengar/back.png) · Game Freak",
    },
    front: {
      path: "gfx/pokemon/front_gsc/gengar.png",
      credit: "SourApple",
      provenance: "[Polished Crystal (2025), frame 0](https://github.com/Rangi42/polishedcrystal/blob/087c4d95dcfd7c0bcb7212cf31f00d4e23f80d76/gfx/pokemon/gengar/front.png) · [SourApple](https://github.com/Rangi42/polishedcrystal/commit/087c4d95dcfd7c0bcb7212cf31f00d4e23f80d76)",
    },
  },
  {
    name: "Onix",
    back: {
      path: "gfx/pokemon/back_gsc/onixb.png",
      credit: "GSC",
      provenance: "[Gold/Silver](https://github.com/pret/pokegold/blob/master/gfx/pokemon/onix/back.png) / [Crystal](https://github.com/pret/pokecrystal/blob/master/gfx/pokemon/onix/back.png) · Game Freak",
    },
    front: {
      path: "gfx/pokemon/front_gsc/onix.png",
      credit: "Crystal",
      provenance: "[Crystal, frame 1](https://github.com/pret/pokecrystal/blob/master/gfx/pokemon/onix/front.png) · Game Freak",
    },
  },
  {
    name: "Drowzee",
    back: {
      path: "gfx/pokemon/back_gsc/drowzeeb.png",
      credit: "SourApple",
      provenance: "[Polished Crystal](https://github.com/Rangi42/polishedcrystal/blob/dc81fb9b7912b9de2933d87c5c709ed809203d6f/gfx/pokemon/drowzee/back.png) · [SourApple](https://github.com/Rangi42/polishedcrystal/commit/dc81fb9b7912b9de2933d87c5c709ed809203d6f)",
    },
    front: {
      path: "gfx/pokemon/front_gsc/drowzee.png",
      credit: "Silver",
      provenance: "[Silver](https://github.com/pret/pokegold/blob/master/gfx/pokemon/drowzee/front_silver.png) · Game Freak",
    },
  },
  {
    name: "Hypno",
    back: {
      path: "gfx/pokemon/back_gsc/hypnob.png",
      credit: "GSC",
      provenance: "[Gold/Silver](https://github.com/pret/pokegold/blob/master/gfx/pokemon/hypno/back.png) / [Crystal](https://github.com/pret/pokecrystal/blob/master/gfx/pokemon/hypno/back.png) · Game Freak",
    },
    front: {
      path: "gfx/pokemon/front_gsc/hypno.png",
      credit: "Gold",
      provenance: "[Gold](https://github.com/pret/pokegold/blob/master/gfx/pokemon/hypno/front_gold.png) · Game Freak",
    },
  },
  {
    name: "Krabby",
    back: {
      path: "gfx/pokemon/back_gsc/krabbyb.png",
      credit: "GSC",
      provenance: "[Gold/Silver](https://github.com/pret/pokegold/blob/master/gfx/pokemon/krabby/back.png) / [Crystal](https://github.com/pret/pokecrystal/blob/master/gfx/pokemon/krabby/back.png) · Game Freak",
    },
    front: {
      path: "gfx/pokemon/front_gsc/krabby.png",
      credit: "SourApple",
      provenance: "[Polished Crystal, frame 0](https://github.com/Rangi42/polishedcrystal/blob/c68502193b3a67e9cc10a6e399fa1e3c9d813d09/gfx/pokemon/krabby/front.png) · [SourApple](https://github.com/Rangi42/polishedcrystal/pull/733)",
    },
  },
  {
    name: "Kingler",
    back: {
      path: "gfx/pokemon/back_gsc/kinglerb.png",
      credit: "SourApple",
      provenance: "[Polished Crystal](https://github.com/Rangi42/polishedcrystal/blob/dc81fb9b7912b9de2933d87c5c709ed809203d6f/gfx/pokemon/kingler/back.png) · [SourApple](https://github.com/Rangi42/polishedcrystal/commit/dc81fb9b7912b9de2933d87c5c709ed809203d6f)",
    },
    front: {
      path: "gfx/pokemon/front_gsc/kingler.png",
      credit: "Gold",
      provenance: "[Gold](https://github.com/pret/pokegold/blob/master/gfx/pokemon/kingler/front_gold.png) · Game Freak",
    },
  },
  {
    name: "Voltorb",
    back: {
      path: "gfx/pokemon/back_gsc/voltorbb.png",
      credit: "SourApple",
      provenance: "[Polished Crystal](https://github.com/Rangi42/polishedcrystal/blob/c68502193b3a67e9cc10a6e399fa1e3c9d813d09/gfx/pokemon/voltorb_plain/back.png) · [SourApple](https://github.com/Rangi42/polishedcrystal/pull/733)",
    },
    front: {
      path: "gfx/pokemon/front_gsc/voltorb.png",
      credit: "Gold",
      provenance: "[Gold](https://github.com/pret/pokegold/blob/master/gfx/pokemon/voltorb/front_gold.png) / [Crystal, frame 0](https://github.com/pret/pokecrystal/blob/master/gfx/pokemon/voltorb/front.png) · Game Freak",
    },
  },
  {
    name: "Electrode",
    back: {
      path: "gfx/pokemon/back_gsc/electrodeb.png",
      credit: "SourApple",
      provenance: "[Polished Crystal](https://github.com/Rangi42/polishedcrystal/blob/c68502193b3a67e9cc10a6e399fa1e3c9d813d09/gfx/pokemon/electrode_plain/back.png) · [SourApple](https://github.com/Rangi42/polishedcrystal/pull/733)",
    },
    front: {
      path: "gfx/pokemon/front_gsc/electrode.png",
      credit: "Silver",
      provenance: "[Silver](https://github.com/pret/pokegold/blob/master/gfx/pokemon/electrode/front_silver.png) · Game Freak",
    },
  },
  {
    name: "Exeggcute",
    back: {
      path: "gfx/pokemon/back_gsc/exeggcuteb.png",
      credit: "GSC",
      provenance: "[Gold/Silver](https://github.com/pret/pokegold/blob/master/gfx/pokemon/exeggcute/back.png) / [Crystal](https://github.com/pret/pokecrystal/blob/master/gfx/pokemon/exeggcute/back.png) · Game Freak",
    },
    front: {
      path: "gfx/pokemon/front_gsc/exeggcute.png",
      credit: "Silver",
      provenance: "[Silver](https://github.com/pret/pokegold/blob/master/gfx/pokemon/exeggcute/front_silver.png) · Game Freak",
    },
  },
  {
    name: "Exeggutor",
    back: {
      path: "gfx/pokemon/back_gsc/exeggutorb.png",
      credit: "GSC",
      provenance: "[Gold/Silver](https://github.com/pret/pokegold/blob/master/gfx/pokemon/exeggutor/back.png) / [Crystal](https://github.com/pret/pokecrystal/blob/master/gfx/pokemon/exeggutor/back.png) · Game Freak",
    },
    front: {
      path: "gfx/pokemon/front_gsc/exeggutor.png",
      credit: "SourApple",
      provenance: "[Polished Crystal, frame 0](https://github.com/Rangi42/polishedcrystal/blob/c68502193b3a67e9cc10a6e399fa1e3c9d813d09/gfx/pokemon/exeggutor_plain/front.png) · [SourApple](https://github.com/Rangi42/polishedcrystal/pull/733)",
    },
  },
  {
    name: "Cubone",
    back: {
      path: "gfx/pokemon/back_gsc/cuboneb.png",
      credit: "GSC",
      provenance: "[Gold/Silver](https://github.com/pret/pokegold/blob/master/gfx/pokemon/cubone/back.png) / [Crystal](https://github.com/pret/pokecrystal/blob/master/gfx/pokemon/cubone/back.png) · Game Freak",
    },
    front: {
      path: "gfx/pokemon/front_gsc/cubone.png",
      credit: "Gold",
      provenance: "[Gold](https://github.com/pret/pokegold/blob/master/gfx/pokemon/cubone/front_gold.png) · Game Freak",
    },
  },
  {
    name: "Marowak",
    back: {
      path: "gfx/pokemon/back_gsc/marowakb.png",
      credit: "SourApple",
      provenance: "[Polished Crystal](https://github.com/Rangi42/polishedcrystal/blob/c68502193b3a67e9cc10a6e399fa1e3c9d813d09/gfx/pokemon/marowak_plain/back.png) · [SourApple](https://github.com/Rangi42/polishedcrystal/pull/1017)",
    },
    front: {
      path: "gfx/pokemon/front_gsc/marowak.png",
      credit: "SourApple",
      provenance: "[Polished Crystal, frame 5](https://github.com/Rangi42/polishedcrystal/blob/87a142599499439d8927ec61e87041990b008e4e/gfx/pokemon/marowak_plain/front.png) · [SourApple](https://github.com/Rangi42/polishedcrystal/commit/87a142599499439d8927ec61e87041990b008e4e)",
    },
  },
  {
    name: "Hitmonlee",
    back: {
      path: "gfx/pokemon/back_gsc/hitmonleeb.png",
      credit: "GSC",
      provenance: "[Gold/Silver](https://github.com/pret/pokegold/blob/master/gfx/pokemon/hitmonlee/back.png) / [Crystal](https://github.com/pret/pokecrystal/blob/master/gfx/pokemon/hitmonlee/back.png) · Game Freak",
    },
    front: {
      path: "gfx/pokemon/front_gsc/hitmonlee.png",
      credit: "Silver",
      provenance: "[Silver](https://github.com/pret/pokegold/blob/master/gfx/pokemon/hitmonlee/front_silver.png) / [Crystal, frame 0](https://github.com/pret/pokecrystal/blob/master/gfx/pokemon/hitmonlee/front.png) · Game Freak",
    },
  },
  {
    name: "Hitmonchan",
    back: {
      path: "gfx/pokemon/back_gsc/hitmonchanb.png",
      credit: "ShadowOne333",
      provenance: "[Polished Crystal](https://github.com/Rangi42/polishedcrystal/blob/c68502193b3a67e9cc10a6e399fa1e3c9d813d09/gfx/pokemon/hitmonchan/back.png) · [ShadowOne333](https://github.com/Rangi42/polishedcrystal/pull/1164)",
    },
    front: {
      path: "gfx/pokemon/front_gsc/hitmonchan.png",
      credit: "Silver",
      provenance: "[Silver](https://github.com/pret/pokegold/blob/master/gfx/pokemon/hitmonchan/front_silver.png) · Game Freak",
    },
  },
  {
    name: "Lickitung",
    back: {
      path: "gfx/pokemon/back_gsc/lickitungb.png",
      credit: "GSC",
      provenance: "[Gold/Silver](https://github.com/pret/pokegold/blob/master/gfx/pokemon/lickitung/back.png) / [Crystal](https://github.com/pret/pokecrystal/blob/master/gfx/pokemon/lickitung/back.png) · Game Freak",
    },
    front: {
      path: "gfx/pokemon/front_gsc/lickitung.png",
      credit: "SourApple",
      provenance: "[Polished Crystal, frame 0](https://github.com/Rangi42/polishedcrystal/blob/c68502193b3a67e9cc10a6e399fa1e3c9d813d09/gfx/pokemon/lickitung/front.png) · [SourApple](https://github.com/Rangi42/polishedcrystal/pull/733)",
    },
  },
  {
    name: "Koffing",
    back: {
      path: "gfx/pokemon/back_gsc/koffingb.png",
      credit: "SourApple",
      provenance: "[Polished Crystal](https://github.com/Rangi42/polishedcrystal/blob/dc81fb9b7912b9de2933d87c5c709ed809203d6f/gfx/pokemon/koffing/back.png) · [SourApple](https://github.com/Rangi42/polishedcrystal/commit/dc81fb9b7912b9de2933d87c5c709ed809203d6f)",
    },
    front: {
      path: "gfx/pokemon/front_gsc/koffing.png",
      credit: "SourApple",
      provenance: "[Polished Crystal, frame 0](https://github.com/Rangi42/polishedcrystal/blob/c68502193b3a67e9cc10a6e399fa1e3c9d813d09/gfx/pokemon/koffing/front.png) · [SourApple](https://github.com/Rangi42/polishedcrystal/pull/733)",
    },
  },
  {
    name: "Weezing",
    back: {
      path: "gfx/pokemon/back_gsc/weezingb.png",
      credit: "GSC",
      provenance: "[Gold/Silver](https://github.com/pret/pokegold/blob/master/gfx/pokemon/weezing/back.png) / [Crystal](https://github.com/pret/pokecrystal/blob/master/gfx/pokemon/weezing/back.png) · Game Freak",
    },
    front: {
      path: "gfx/pokemon/front_gsc/weezing.png",
      credit: "Silver",
      provenance: "[Silver](https://github.com/pret/pokegold/blob/master/gfx/pokemon/weezing/front_silver.png) · Game Freak",
    },
  },
  {
    name: "Rhyhorn",
    back: {
      path: "gfx/pokemon/back_gsc/rhyhornb.png",
      credit: "Crystal",
      provenance: "[Crystal](https://github.com/pret/pokecrystal/blob/master/gfx/pokemon/rhyhorn/back.png) · Game Freak",
    },
    front: {
      path: "gfx/pokemon/front_gsc/rhyhorn.png",
      credit: "Crystal",
      provenance: "[Crystal, frame 1](https://github.com/pret/pokecrystal/blob/master/gfx/pokemon/rhyhorn/front.png) · Game Freak",
    },
  },
  {
    name: "Rhydon",
    back: {
      path: "gfx/pokemon/back_gsc/rhydonb.png",
      credit: "GSC",
      provenance: "[Gold/Silver](https://github.com/pret/pokegold/blob/master/gfx/pokemon/rhydon/back.png) / [Crystal](https://github.com/pret/pokecrystal/blob/master/gfx/pokemon/rhydon/back.png) · Game Freak",
    },
    front: {
      path: "gfx/pokemon/front_gsc/rhydon.png",
      credit: "Gold",
      provenance: "[Gold](https://github.com/pret/pokegold/blob/master/gfx/pokemon/rhydon/front_gold.png) · Game Freak",
    },
  },
  {
    name: "Chansey",
    back: {
      path: "gfx/pokemon/back_gsc/chanseyb.png",
      credit: "GSC",
      provenance: "[Gold/Silver](https://github.com/pret/pokegold/blob/master/gfx/pokemon/chansey/back.png) / [Crystal](https://github.com/pret/pokecrystal/blob/master/gfx/pokemon/chansey/back.png) · Game Freak",
    },
    front: {
      path: "gfx/pokemon/front_gsc/chansey.png",
      credit: "SourApple*",
      provenance: "[Polished Crystal, frame 0](https://github.com/Rangi42/polishedcrystal/blob/c68502193b3a67e9cc10a6e399fa1e3c9d813d09/gfx/pokemon/chansey/front.png) · [SourApple](https://github.com/Rangi42/polishedcrystal/pull/733) · Custom edit by **PokéfanMarcel** to fit Yume’s smaller sprite box",
    },
  },
  {
    name: "Tangela",
    back: {
      path: "gfx/pokemon/back_gsc/tangelab.png",
      credit: "SourApple",
      provenance: "[Polished Crystal](https://github.com/Rangi42/polishedcrystal/blob/690c884791ac98983c2b2610d4fe4517e2874550/gfx/pokemon/tangela/back.png) · [SourApple](https://github.com/Rangi42/polishedcrystal/commit/690c884791ac98983c2b2610d4fe4517e2874550)",
    },
    front: {
      path: "gfx/pokemon/front_gsc/tangela.png",
      credit: "Gold",
      provenance: "[Gold](https://github.com/pret/pokegold/blob/master/gfx/pokemon/tangela/front_gold.png) · Game Freak",
    },
  },
  {
    name: "Kangaskhan",
    back: {
      path: "gfx/pokemon/back_gsc/kangaskhanb.png",
      credit: "GSC",
      provenance: "[Gold/Silver](https://github.com/pret/pokegold/blob/master/gfx/pokemon/kangaskhan/back.png) / [Crystal](https://github.com/pret/pokecrystal/blob/master/gfx/pokemon/kangaskhan/back.png) · Game Freak",
    },
    front: {
      path: "gfx/pokemon/front_gsc/kangaskhan.png",
      credit: "SourApple",
      provenance: "[Polished Crystal, frame 1](https://github.com/Rangi42/polishedcrystal/blob/c68502193b3a67e9cc10a6e399fa1e3c9d813d09/gfx/pokemon/kangaskhan/front.png) · [SourApple](https://github.com/Rangi42/polishedcrystal/pull/733)",
    },
  },
  {
    name: "Horsea",
    back: {
      path: "gfx/pokemon/back_gsc/horseab.png",
      credit: "GSC",
      provenance: "[Gold/Silver](https://github.com/pret/pokegold/blob/master/gfx/pokemon/horsea/back.png) / [Crystal](https://github.com/pret/pokecrystal/blob/master/gfx/pokemon/horsea/back.png) · Game Freak",
    },
    front: {
      path: "gfx/pokemon/front_gsc/horsea.png",
      credit: "Silver",
      provenance: "[Silver](https://github.com/pret/pokegold/blob/master/gfx/pokemon/horsea/front_silver.png) · Game Freak",
    },
  },
  {
    name: "Seadra",
    back: {
      path: "gfx/pokemon/back_gsc/seadrab.png",
      credit: "SourApple",
      provenance: "[Polished Crystal](https://github.com/Rangi42/polishedcrystal/blob/c68502193b3a67e9cc10a6e399fa1e3c9d813d09/gfx/pokemon/seadra/back.png) · [SourApple](https://github.com/Rangi42/polishedcrystal/pull/733)",
    },
    front: {
      path: "gfx/pokemon/front_gsc/seadra.png",
      credit: "SourApple",
      provenance: "[Polished Crystal, frame 0](https://github.com/Rangi42/polishedcrystal/blob/c68502193b3a67e9cc10a6e399fa1e3c9d813d09/gfx/pokemon/seadra/front.png) · [SourApple](https://github.com/Rangi42/polishedcrystal/pull/733)",
    },
  },
  {
    name: "Goldeen",
    back: {
      path: "gfx/pokemon/back_gsc/goldeenb.png",
      credit: "GSC",
      provenance: "[Gold/Silver](https://github.com/pret/pokegold/blob/master/gfx/pokemon/goldeen/back.png) / [Crystal](https://github.com/pret/pokecrystal/blob/master/gfx/pokemon/goldeen/back.png) · Game Freak",
    },
    front: {
      path: "gfx/pokemon/front_gsc/goldeen.png",
      credit: "Silver",
      provenance: "[Silver](https://github.com/pret/pokegold/blob/master/gfx/pokemon/goldeen/front_silver.png) / [Crystal, frame 0](https://github.com/pret/pokecrystal/blob/master/gfx/pokemon/goldeen/front.png) · Game Freak",
    },
  },
  {
    name: "Seaking",
    back: {
      path: "gfx/pokemon/back_gsc/seakingb.png",
      credit: "SourApple",
      provenance: "[Polished Crystal](https://github.com/Rangi42/polishedcrystal/blob/c68502193b3a67e9cc10a6e399fa1e3c9d813d09/gfx/pokemon/seaking/back.png) · [SourApple](https://github.com/Rangi42/polishedcrystal/pull/1017)",
    },
    front: {
      path: "gfx/pokemon/front_gsc/seaking.png",
      credit: "Silver",
      provenance: "[Silver](https://github.com/pret/pokegold/blob/master/gfx/pokemon/seaking/front_silver.png) · Game Freak",
    },
  },
  {
    name: "Staryu",
    back: {
      path: "gfx/pokemon/back_gsc/staryub.png",
      credit: "SourApple",
      provenance: "[Polished Crystal](https://github.com/Rangi42/polishedcrystal/blob/c68502193b3a67e9cc10a6e399fa1e3c9d813d09/gfx/pokemon/staryu/back.png) · [SourApple](https://github.com/Rangi42/polishedcrystal/pull/733)",
    },
    front: {
      path: "gfx/pokemon/front_gsc/staryu.png",
      credit: "SourApple",
      provenance: "[Polished Crystal, frame 0](https://github.com/Rangi42/polishedcrystal/blob/c68502193b3a67e9cc10a6e399fa1e3c9d813d09/gfx/pokemon/staryu/front.png) · [SourApple](https://github.com/Rangi42/polishedcrystal/pull/733)",
    },
  },
  {
    name: "Starmie",
    back: {
      path: "gfx/pokemon/back_gsc/starmieb.png",
      credit: "SourApple",
      provenance: "[Polished Crystal](https://github.com/Rangi42/polishedcrystal/blob/690c884791ac98983c2b2610d4fe4517e2874550/gfx/pokemon/starmie/back.png) · [SourApple](https://github.com/Rangi42/polishedcrystal/commit/690c884791ac98983c2b2610d4fe4517e2874550)",
    },
    front: {
      path: "gfx/pokemon/front_gsc/starmie.png",
      credit: "SourApple",
      provenance: "[Polished Crystal, frame 0](https://github.com/Rangi42/polishedcrystal/blob/c68502193b3a67e9cc10a6e399fa1e3c9d813d09/gfx/pokemon/starmie/front.png) · [SourApple](https://github.com/Rangi42/polishedcrystal/pull/733)",
    },
  },
  {
    name: "Mr. Mime",
    back: {
      path: "gfx/pokemon/back_gsc/mr.mimeb.png",
      credit: "GSC",
      provenance: "[Gold/Silver](https://github.com/pret/pokegold/blob/master/gfx/pokemon/mr__mime/back.png) / [Crystal](https://github.com/pret/pokecrystal/blob/master/gfx/pokemon/mr__mime/back.png) · Game Freak",
    },
    front: {
      path: "gfx/pokemon/front_gsc/mr.mime.png",
      credit: "Silver",
      provenance: "[Silver](https://github.com/pret/pokegold/blob/master/gfx/pokemon/mr__mime/front_silver.png) · Game Freak",
    },
  },
  {
    name: "Scyther",
    back: {
      path: "gfx/pokemon/back_gsc/scytherb.png",
      credit: "SourApple",
      provenance: "[Polished Crystal](https://github.com/Rangi42/polishedcrystal/blob/c68502193b3a67e9cc10a6e399fa1e3c9d813d09/gfx/pokemon/scyther/back.png) · [SourApple](https://github.com/Rangi42/polishedcrystal/pull/733)",
    },
    front: {
      path: "gfx/pokemon/front_gsc/scyther.png",
      credit: "Crystal",
      provenance: "[Crystal, frame 0](https://github.com/pret/pokecrystal/blob/master/gfx/pokemon/scyther/front.png) · Game Freak",
    },
  },
  {
    name: "Jynx",
    back: {
      path: "gfx/pokemon/back_gsc/jynxb.png",
      credit: "SourApple",
      provenance: "[Polished Crystal](https://github.com/Rangi42/polishedcrystal/blob/c68502193b3a67e9cc10a6e399fa1e3c9d813d09/gfx/pokemon/jynx/back.png) · [SourApple](https://github.com/Rangi42/polishedcrystal/pull/1017)",
    },
    front: {
      path: "gfx/pokemon/front_gsc/jynx.png",
      credit: "SourApple",
      provenance: "[Polished Crystal, frame 0](https://github.com/Rangi42/polishedcrystal/blob/c68502193b3a67e9cc10a6e399fa1e3c9d813d09/gfx/pokemon/jynx/front.png) · [SourApple](https://github.com/Rangi42/polishedcrystal/pull/1017)",
    },
  },
  {
    name: "Electabuzz",
    back: {
      path: "gfx/pokemon/back_gsc/electabuzzb.png",
      credit: "SourApple",
      provenance: "[Polished Crystal](https://github.com/Rangi42/polishedcrystal/blob/dc81fb9b7912b9de2933d87c5c709ed809203d6f/gfx/pokemon/electabuzz/back.png) · [SourApple](https://github.com/Rangi42/polishedcrystal/commit/dc81fb9b7912b9de2933d87c5c709ed809203d6f)",
    },
    front: {
      path: "gfx/pokemon/front_gsc/electabuzz.png",
      credit: "SourApple",
      provenance: "[Polished Crystal, frame 0](https://github.com/Rangi42/polishedcrystal/blob/c68502193b3a67e9cc10a6e399fa1e3c9d813d09/gfx/pokemon/electabuzz/front.png) · [SourApple](https://github.com/Rangi42/polishedcrystal/pull/733)",
    },
  },
  {
    name: "Magmar",
    back: {
      path: "gfx/pokemon/back_gsc/magmarb.png",
      credit: "Crystal",
      provenance: "[Crystal](https://github.com/pret/pokecrystal/blob/master/gfx/pokemon/magmar/back.png) · Game Freak",
    },
    front: {
      path: "gfx/pokemon/front_gsc/magmar.png",
      credit: "Silver",
      provenance: "[Silver](https://github.com/pret/pokegold/blob/master/gfx/pokemon/magmar/front_silver.png) / [Crystal, frame 0](https://github.com/pret/pokecrystal/blob/master/gfx/pokemon/magmar/front.png) · Game Freak",
    },
  },
  {
    name: "Pinsir",
    back: {
      path: "gfx/pokemon/back_gsc/pinsirb.png",
      credit: "Crystal",
      provenance: "[Crystal](https://github.com/pret/pokecrystal/blob/master/gfx/pokemon/pinsir/back.png) · Game Freak",
    },
    front: {
      path: "gfx/pokemon/front_gsc/pinsir.png",
      credit: "Crystal",
      provenance: "[Crystal, frame 0](https://github.com/pret/pokecrystal/blob/master/gfx/pokemon/pinsir/front.png) · Game Freak",
    },
  },
  {
    name: "Tauros",
    back: {
      path: "gfx/pokemon/back_gsc/taurosb.png",
      credit: "GSC",
      provenance: "[Gold/Silver](https://github.com/pret/pokegold/blob/master/gfx/pokemon/tauros/back.png) / [Crystal](https://github.com/pret/pokecrystal/blob/master/gfx/pokemon/tauros/back.png) · Game Freak",
    },
    front: {
      path: "gfx/pokemon/front_gsc/tauros.png",
      credit: "Crystal",
      provenance: "[Crystal, frame 0](https://github.com/pret/pokecrystal/blob/master/gfx/pokemon/tauros/front.png) · Game Freak",
    },
  },
  {
    name: "Magikarp",
    back: {
      path: "gfx/pokemon/back_gsc/magikarpb.png",
      credit: "GSC",
      provenance: "[Gold/Silver](https://github.com/pret/pokegold/blob/master/gfx/pokemon/magikarp/back.png) / [Crystal](https://github.com/pret/pokecrystal/blob/master/gfx/pokemon/magikarp/back.png) · Game Freak",
    },
    front: {
      path: "gfx/pokemon/front_gsc/magikarp.png",
      credit: "Silver",
      provenance: "[Silver](https://github.com/pret/pokegold/blob/master/gfx/pokemon/magikarp/front_silver.png) · Game Freak",
    },
  },
  {
    name: "Gyarados",
    back: {
      path: "gfx/pokemon/back_gsc/gyaradosb.png",
      credit: "SourApple",
      provenance: "[Polished Crystal](https://github.com/Rangi42/polishedcrystal/blob/c68502193b3a67e9cc10a6e399fa1e3c9d813d09/gfx/pokemon/gyarados/back.png) · [SourApple](https://github.com/Rangi42/polishedcrystal/pull/1017)",
    },
    front: {
      path: "gfx/pokemon/front_gsc/gyarados.png",
      credit: "Gold",
      provenance: "[Gold](https://github.com/pret/pokegold/blob/master/gfx/pokemon/gyarados/front_gold.png) · Game Freak",
    },
  },
  {
    name: "Lapras",
    back: {
      path: "gfx/pokemon/back_gsc/laprasb.png",
      credit: "GSC",
      provenance: "[Gold/Silver](https://github.com/pret/pokegold/blob/master/gfx/pokemon/lapras/back.png) / [Crystal](https://github.com/pret/pokecrystal/blob/master/gfx/pokemon/lapras/back.png) · Game Freak",
    },
    front: {
      path: "gfx/pokemon/front_gsc/lapras.png",
      credit: "Silver",
      provenance: "[Silver](https://github.com/pret/pokegold/blob/master/gfx/pokemon/lapras/front_silver.png) · Game Freak",
    },
  },
  {
    name: "Ditto",
    back: {
      path: "gfx/pokemon/back_gsc/dittob.png",
      credit: "GSC",
      provenance: "[Gold/Silver](https://github.com/pret/pokegold/blob/master/gfx/pokemon/ditto/back.png) / [Crystal](https://github.com/pret/pokecrystal/blob/master/gfx/pokemon/ditto/back.png) · Game Freak",
    },
    front: {
      path: "gfx/pokemon/front_gsc/ditto.png",
      credit: "Silver",
      provenance: "[Silver](https://github.com/pret/pokegold/blob/master/gfx/pokemon/ditto/front_silver.png) · Game Freak",
    },
  },
  {
    name: "Eevee",
    back: {
      path: "gfx/pokemon/back_gsc/eeveeb.png",
      credit: "GSC",
      provenance: "[Gold/Silver](https://github.com/pret/pokegold/blob/master/gfx/pokemon/eevee/back.png) / [Crystal](https://github.com/pret/pokecrystal/blob/master/gfx/pokemon/eevee/back.png) · Game Freak",
    },
    front: {
      path: "gfx/pokemon/front_gsc/eevee.png",
      credit: "Silver",
      provenance: "[Silver](https://github.com/pret/pokegold/blob/master/gfx/pokemon/eevee/front_silver.png) · Game Freak",
    },
  },
  {
    name: "Vaporeon",
    back: {
      path: "gfx/pokemon/back_gsc/vaporeonb.png",
      credit: "SourApple",
      provenance: "[Polished Crystal](https://github.com/Rangi42/polishedcrystal/blob/15a12224233878c1e44f6e34b80be67c2698a64e/gfx/pokemon/vaporeon/back.png) · [SourApple](https://github.com/Rangi42/polishedcrystal/commit/15a12224233878c1e44f6e34b80be67c2698a64e)",
    },
    front: {
      path: "gfx/pokemon/front_gsc/vaporeon.png",
      credit: "Gold",
      provenance: "[Gold](https://github.com/pret/pokegold/blob/master/gfx/pokemon/vaporeon/front_gold.png) · Game Freak",
    },
  },
  {
    name: "Jolteon",
    back: {
      path: "gfx/pokemon/back_gsc/jolteonb.png",
      credit: "GSC",
      provenance: "[Gold/Silver](https://github.com/pret/pokegold/blob/master/gfx/pokemon/jolteon/back.png) / [Crystal](https://github.com/pret/pokecrystal/blob/master/gfx/pokemon/jolteon/back.png) · Game Freak",
    },
    front: {
      path: "gfx/pokemon/front_gsc/jolteon.png",
      credit: "Gold",
      provenance: "[Gold](https://github.com/pret/pokegold/blob/master/gfx/pokemon/jolteon/front_gold.png) · Game Freak",
    },
  },
  {
    name: "Flareon",
    back: {
      path: "gfx/pokemon/back_gsc/flareonb.png",
      credit: "GSC",
      provenance: "[Gold/Silver](https://github.com/pret/pokegold/blob/master/gfx/pokemon/flareon/back.png) / [Crystal](https://github.com/pret/pokecrystal/blob/master/gfx/pokemon/flareon/back.png) · Game Freak",
    },
    front: {
      path: "gfx/pokemon/front_gsc/flareon.png",
      credit: "SourApple",
      provenance: "[Polished Crystal, frame 0](https://github.com/Rangi42/polishedcrystal/blob/c68502193b3a67e9cc10a6e399fa1e3c9d813d09/gfx/pokemon/flareon/front.png) · [SourApple](https://github.com/Rangi42/polishedcrystal/pull/733)",
    },
  },
  {
    name: "Porygon",
    back: {
      path: "gfx/pokemon/back_gsc/porygonb.png",
      credit: "SourApple",
      provenance: "[Polished Crystal](https://github.com/Rangi42/polishedcrystal/blob/c68502193b3a67e9cc10a6e399fa1e3c9d813d09/gfx/pokemon/porygon/back.png) · [SourApple](https://github.com/Rangi42/polishedcrystal/pull/1017)",
    },
    front: {
      path: "gfx/pokemon/front_gsc/porygon.png",
      credit: "SourApple",
      provenance: "[Polished Crystal, frame 0](https://github.com/Rangi42/polishedcrystal/blob/c68502193b3a67e9cc10a6e399fa1e3c9d813d09/gfx/pokemon/porygon/front.png) · [SourApple](https://github.com/Rangi42/polishedcrystal/pull/733)",
    },
  },
  {
    name: "Omanyte",
    back: {
      path: "gfx/pokemon/back_gsc/omanyteb.png",
      credit: "GSC",
      provenance: "[Gold/Silver](https://github.com/pret/pokegold/blob/master/gfx/pokemon/omanyte/back.png) / [Crystal](https://github.com/pret/pokecrystal/blob/master/gfx/pokemon/omanyte/back.png) · Game Freak",
    },
    front: {
      path: "gfx/pokemon/front_gsc/omanyte.png",
      credit: "Gold",
      provenance: "[Gold](https://github.com/pret/pokegold/blob/master/gfx/pokemon/omanyte/front_gold.png) / [Crystal, frame 0](https://github.com/pret/pokecrystal/blob/master/gfx/pokemon/omanyte/front.png) · Game Freak",
    },
  },
  {
    name: "Omastar",
    back: {
      path: "gfx/pokemon/back_gsc/omastarb.png",
      credit: "SourApple",
      provenance: "[Polished Crystal](https://github.com/Rangi42/polishedcrystal/blob/c68502193b3a67e9cc10a6e399fa1e3c9d813d09/gfx/pokemon/omastar/back.png) · [SourApple](https://github.com/Rangi42/polishedcrystal/pull/733)",
    },
    front: {
      path: "gfx/pokemon/front_gsc/omastar.png",
      credit: "Silver",
      provenance: "[Silver](https://github.com/pret/pokegold/blob/master/gfx/pokemon/omastar/front_silver.png) · Game Freak",
    },
  },
  {
    name: "Kabuto",
    back: {
      path: "gfx/pokemon/back_gsc/kabutob.png",
      credit: "GSC",
      provenance: "[Gold/Silver](https://github.com/pret/pokegold/blob/master/gfx/pokemon/kabuto/back.png) / [Crystal](https://github.com/pret/pokecrystal/blob/master/gfx/pokemon/kabuto/back.png) · Game Freak",
    },
    front: {
      path: "gfx/pokemon/front_gsc/kabuto.png",
      credit: "Gold",
      provenance: "[Gold](https://github.com/pret/pokegold/blob/master/gfx/pokemon/kabuto/front_gold.png) · Game Freak",
    },
  },
  {
    name: "Kabutops",
    back: {
      path: "gfx/pokemon/back_gsc/kabutopsb.png",
      credit: "SourApple",
      provenance: "[Polished Crystal](https://github.com/Rangi42/polishedcrystal/blob/dc81fb9b7912b9de2933d87c5c709ed809203d6f/gfx/pokemon/kabutops/back.png) · [SourApple](https://github.com/Rangi42/polishedcrystal/commit/dc81fb9b7912b9de2933d87c5c709ed809203d6f)",
    },
    front: {
      path: "gfx/pokemon/front_gsc/kabutops.png",
      credit: "Crystal",
      provenance: "[Crystal, frame 0](https://github.com/pret/pokecrystal/blob/master/gfx/pokemon/kabutops/front.png) · Game Freak · [Also in Polished Crystal, frame 0](https://github.com/Rangi42/polishedcrystal/blob/c68502193b3a67e9cc10a6e399fa1e3c9d813d09/gfx/pokemon/kabutops/front.png)",
    },
  },
  {
    name: "Aerodactyl",
    back: {
      path: "gfx/pokemon/back_gsc/aerodactylb.png",
      credit: "GSC",
      provenance: "[Gold/Silver](https://github.com/pret/pokegold/blob/master/gfx/pokemon/aerodactyl/back.png) / [Crystal](https://github.com/pret/pokecrystal/blob/master/gfx/pokemon/aerodactyl/back.png) · Game Freak",
    },
    front: {
      path: "gfx/pokemon/front_gsc/aerodactyl.png",
      credit: "SourApple",
      provenance: "[Polished Crystal, frame 0](https://github.com/Rangi42/polishedcrystal/blob/c68502193b3a67e9cc10a6e399fa1e3c9d813d09/gfx/pokemon/aerodactyl/front.png) · [SourApple](https://github.com/Rangi42/polishedcrystal/pull/1017)",
    },
  },
  {
    name: "Snorlax",
    back: {
      path: "gfx/pokemon/back_gsc/snorlaxb.png",
      credit: "GSC",
      provenance: "[Gold/Silver](https://github.com/pret/pokegold/blob/master/gfx/pokemon/snorlax/back.png) / [Crystal](https://github.com/pret/pokecrystal/blob/master/gfx/pokemon/snorlax/back.png) · Game Freak",
    },
    front: {
      path: "gfx/pokemon/front_gsc/snorlax.png",
      credit: "Gold",
      provenance: "[Gold](https://github.com/pret/pokegold/blob/master/gfx/pokemon/snorlax/front_gold.png) · Game Freak",
    },
  },
  {
    name: "Articuno",
    back: {
      path: "gfx/pokemon/back_gsc/articunob.png",
      credit: "Crystal",
      provenance: "[Crystal](https://github.com/pret/pokecrystal/blob/master/gfx/pokemon/articuno/back.png) · Game Freak",
    },
    front: {
      path: "gfx/pokemon/front_gsc/articuno.png",
      credit: "Crystal",
      provenance: "[Crystal, frame 0](https://github.com/pret/pokecrystal/blob/master/gfx/pokemon/articuno/front.png) · Game Freak",
    },
  },
  {
    name: "Zapdos",
    back: {
      path: "gfx/pokemon/back_gsc/zapdosb.png",
      credit: "GSC",
      provenance: "[Gold/Silver](https://github.com/pret/pokegold/blob/master/gfx/pokemon/zapdos/back.png) / [Crystal](https://github.com/pret/pokecrystal/blob/master/gfx/pokemon/zapdos/back.png) · Game Freak",
    },
    front: {
      path: "gfx/pokemon/front_gsc/zapdos.png",
      credit: "Rangi",
      provenance: "[Polished Crystal, frame 0](https://github.com/Rangi42/polishedcrystal/blob/c68502193b3a67e9cc10a6e399fa1e3c9d813d09/gfx/pokemon/zapdos_plain/front.png) · [beak edit by Rangi](https://github.com/Rangi42/polishedcrystal/commit/c02ee90411598a1981d210a591c49182520cf87d)",
    },
  },
  {
    name: "Moltres",
    back: {
      path: "gfx/pokemon/back_gsc/moltresb.png",
      credit: "GSC",
      provenance: "[Gold/Silver](https://github.com/pret/pokegold/blob/master/gfx/pokemon/moltres/back.png) / [Crystal](https://github.com/pret/pokecrystal/blob/master/gfx/pokemon/moltres/back.png) · Game Freak",
    },
    front: {
      path: "gfx/pokemon/front_gsc/moltres.png",
      credit: "SourApple",
      provenance: "[Polished Crystal, frame 4](https://github.com/Rangi42/polishedcrystal/blob/c68502193b3a67e9cc10a6e399fa1e3c9d813d09/gfx/pokemon/moltres_plain/front.png) · [SourApple](https://github.com/Rangi42/polishedcrystal/pull/733)",
    },
  },
  {
    name: "Dratini",
    back: {
      path: "gfx/pokemon/back_gsc/dratinib.png",
      credit: "GSC",
      provenance: "[Gold/Silver](https://github.com/pret/pokegold/blob/master/gfx/pokemon/dratini/back.png) / [Crystal](https://github.com/pret/pokecrystal/blob/master/gfx/pokemon/dratini/back.png) · Game Freak",
    },
    front: {
      path: "gfx/pokemon/front_gsc/dratini.png",
      credit: "Silver",
      provenance: "[Silver](https://github.com/pret/pokegold/blob/master/gfx/pokemon/dratini/front_silver.png) · Game Freak",
    },
  },
  {
    name: "Dragonair",
    back: {
      path: "gfx/pokemon/back_gsc/dragonairb.png",
      credit: "GSC",
      provenance: "[Gold/Silver](https://github.com/pret/pokegold/blob/master/gfx/pokemon/dragonair/back.png) / [Crystal](https://github.com/pret/pokecrystal/blob/master/gfx/pokemon/dragonair/back.png) · Game Freak",
    },
    front: {
      path: "gfx/pokemon/front_gsc/dragonair.png",
      credit: "Silver",
      provenance: "[Silver](https://github.com/pret/pokegold/blob/master/gfx/pokemon/dragonair/front_silver.png) · Game Freak",
    },
  },
  {
    name: "Dragonite",
    back: {
      path: "gfx/pokemon/back_gsc/dragoniteb.png",
      credit: "GSC",
      provenance: "[Gold/Silver](https://github.com/pret/pokegold/blob/master/gfx/pokemon/dragonite/back.png) / [Crystal](https://github.com/pret/pokecrystal/blob/master/gfx/pokemon/dragonite/back.png) · Game Freak",
    },
    front: {
      path: "gfx/pokemon/front_gsc/dragonite.png",
      credit: "Gold",
      provenance: "[Gold](https://github.com/pret/pokegold/blob/master/gfx/pokemon/dragonite/front_gold.png) · Game Freak",
    },
  },
  {
    name: "Mewtwo",
    back: {
      path: "gfx/pokemon/back_gsc/mewtwob.png",
      credit: "Rangi",
      provenance: "[Polished Crystal](https://github.com/Rangi42/polishedcrystal/blob/c68502193b3a67e9cc10a6e399fa1e3c9d813d09/gfx/pokemon/mewtwo_plain/back.png) · [eye edit by Rangi](https://github.com/Rangi42/polishedcrystal/commit/c3d325899a0ce73b40bc4e1cd27fe1cfe61fa7ea)",
    },
    front: {
      path: "gfx/pokemon/front_gsc/mewtwo.png",
      credit: "SourApple",
      provenance: "[Polished Crystal, frame 0](https://github.com/Rangi42/polishedcrystal/blob/c68502193b3a67e9cc10a6e399fa1e3c9d813d09/gfx/pokemon/mewtwo_plain/front.png) · [SourApple](https://github.com/Rangi42/polishedcrystal/pull/733)",
    },
  },
  {
    name: "Mew",
    back: {
      path: "gfx/pokemon/back_gsc/mewb.png",
      credit: "GSC",
      provenance: "[Gold/Silver](https://github.com/pret/pokegold/blob/master/gfx/pokemon/mew/back.png) / [Crystal](https://github.com/pret/pokecrystal/blob/master/gfx/pokemon/mew/back.png) · Game Freak",
    },
    front: {
      path: "gfx/pokemon/front_gsc/mew.png",
      credit: "Silver",
      provenance: "[Silver](https://github.com/pret/pokegold/blob/master/gfx/pokemon/mew/front_silver.png) · Game Freak",
    },
  },
];

const originalGames = new Set(['GSC', 'Gold', 'Silver', 'Crystal', 'Gold/Silver']);

export function readFont(root) {
  const sheet = readPng(join(root, 'gfx/font/font.png'));
  const up = readPng(join(root, 'gfx/town_map/up_arrow.png'));
  const charmap = readFileSync(join(root, 'constants/charmap.asm'), 'utf8')
    .split('; Actual characters (from gfx/font/font.png)')[1];
  assert.ok(charmap);
  const mapping = new Map();
  for (const [, char, number] of charmap.matchAll(/^\s*charmap "([^"])",\s*\$([0-9a-f]{2})/gim)) {
    mapping.set(char, parseInt(number, 16) - 0x80);
  }
  const star = [
    '........',
    '..#.#...',
    '...#....',
    '.#####..',
    '...#....',
    '..#.#...',
    '........',
    '........',
  ];

  return (char, x, y) => {
    if (char === ' ') return false;
    if (char === '*') return star[y][x] === '#';
    if (char === '▲') return up.rgb[(y * up.width + x) * 3] < 128;
    const glyph = mapping.get(char);
    const columns = sheet.width / 8;
    assert.ok(glyph >= 0 && glyph < columns * (sheet.height / 8), 'Missing bitmap glyph: ' + char);
    const startX = (glyph % columns) * 8;
    const startY = Math.floor(glyph / columns) * 8;
    return sheet.rgb[((startY + y) * sheet.width + startX + x) * 3] < 128;
  };
}

export function frontSpriteOffset({ width, height }) {
  assert.ok(width === height && [40, 48, 56].includes(width),
    'Unsupported front sprite size: ' + width + ' × ' + height);
  // LoadMonFrontPic in home/pics.asm starts 5×5 and 6×6 sprites one tile in from the left.
  return { left: width < 56 ? 8 : 0, top: 56 - height };
}

export function renderCanvas(root) {
  const mons = roster;
  const glyph = readFont(root);
  const columns = 6;
  const margin = 12;
  const cellWidth = 120;
  const cellHeight = 80;
  const columnGap = 16;
  const rowGap = 8;
  const columnStride = cellWidth + columnGap;
  const rowStride = cellHeight + rowGap;
  const rows = Math.ceil(mons.length / columns);
  const gridTop = 40;
  const gridBottom = gridTop + rows * rowStride - rowGap;
  const width = 2 * margin + columns * columnStride - columnGap;
  const height = gridBottom + margin;
  const rgb = Buffer.alloc(width * height * 3);

  function fill(x, y, w, h, color) {
    assert.ok(x >= 0 && y >= 0 && x + w <= width && y + h <= height, 'Drawing outside the canvas');
    for (let row = y; row < y + h; row++) {
      for (let col = x; col < x + w; col++) rgb.set(color, (row * width + col) * 3);
    }
  }

  function text(value, x, y, color, scale = 1) {
    for (const [i, char] of [...value].entries()) {
      const glyphX = x + i * 8 * scale + (char === '▲' ? 1 : 0);
      for (let dy = 0; dy < 8; dy++) {
        for (let dx = 0; dx < 8; dx++) {
          if (glyph(char, dx, dy)) fill(glyphX + dx * scale, y + dy * scale, scale, scale, color);
        }
      }
    }
  }

  function center(value, y, color, scale = 1) {
    text(value, Math.floor((width - [...value].length * 8 * scale) / 2), y, color, scale);
  }

  function portrait(file, x, y, size, frameColor) {
    const image = readPng(file);
    assert.ok(image.width <= size && image.height <= size, 'Sprite exceeds its tile: ' + file);
    fill(x, y, size, size, colors.white);
    const offset = size === 56
      ? frontSpriteOffset(image)
      : { left: Math.floor((size - image.width) / 2), top: size - image.height };
    const left = x + offset.left;
    const top = y + offset.top;
    if (frameColor && (image.width < size || image.height < size)) {
      fill(left - 1, top - 1, image.width + 2, image.height + 2, frameColor);
    }
    const stride = image.width * 3;
    for (let row = 0; row < image.height; row++) {
      image.rgb.copy(rgb, ((top + row) * width + left) * 3, row * stride, (row + 1) * stride);
    }
  }

  function credit(side, entry, cellX, cellY) {
    const value = side === 'front' ? entry.credit + ' ▼' : '▲ ' + entry.credit;
    const w = [...value].length * 8;
    const x = side === 'front' ? cellX + 114 - w : cellX + 6;
    const y = cellY + (side === 'front' ? 3 : 70);
    assert.ok(x >= cellX + 2 && x + w <= cellX + 118, 'Credit exceeds its cell: ' + value);
    const official = originalGames.has(entry.credit);
    text(value, x, y, official ? colors.white : colors.artistCredit);
  }

  fill(0, 0, width, height, colors.ice);
  center('POKéMON YUME - CRYSTAL SPRITES', 12, colors.accent, 2);

  for (const [i, mon] of mons.entries()) {
    const row = Math.floor(i / columns);
    const col = i % columns;
    const x = margin + col * columnStride;
    const y = gridTop + row * rowStride;
    portrait(join(root, mon.back.path), x + 6, y + 20, 48);
    portrait(join(root, mon.front.path), x + 58, y + 12, 56, colors.ice);
    credit('front', mon.front, x, y);
    credit('back', mon.back, x, y);
  }

  const legendX = margin + columnStride;
  const legendY = gridBottom - cellHeight;
  text('CREDITS', legendX + 16, legendY + 10, colors.accent);
  text('Original Gold, Silver and Crystal artwork by Game Freak.', legendX + 16, legendY + 24, colors.accent);
  text('Sprites by Rangi, ShadowOne333 and SourApple recovered from Polished Crystal.', legendX + 16, legendY + 36, colors.accent);
  text('* Custom edit by PokéfanMarcel.', legendX + 16, legendY + 48, colors.accent);
  if (mons.some(mon => mon.back.credit === 'Unverified' || mon.front.credit === 'Unverified')) {
    text('Unverified marks an artist credit that is still pending.', legendX + 16, legendY + 60, colors.accent);
  }

  return { width, height, rgb };
}

export function writeCanvasPng(output, canvas) {
  const png = encodePng(canvas);
  const temporary = mkdtempSync(join(dirname(output), '.mon-canvas-'));
  const staged = join(temporary, 'canvas.png');
  try {
    writeFileSync(staged, png);
    renameSync(staged, output);
  } finally {
    try {
      unlinkSync(staged);
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
    rmdirSync(temporary);
  }
}

function main() {
  const { values } = parseArgs({ options: { root: { type: 'string' }, output: { type: 'string' } } });
  const root = values.root ? resolve(values.root) : resolve(dirname(fileURLToPath(import.meta.url)), '..');
  const output = values.output ? resolve(values.output) : join(root, 'docs/crystal_mon_canvas.png');
  writeCanvasPng(output, renderCanvas(root));
  console.log('Wrote ' + output);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
