// Draws every D:GPT for Desktop icon from the D:GPT logo. It takes the place of Paseo's
// assets/brand/build-app-icons.mjs, whose container encoders and tile sizes it follows.
//
//   node scripts/brand/build-icons.mjs

import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

// The logo is a D of square pixels followed by a colon. Measured in pixels of the D.
const MARK_WIDTH = 4.75;
const MARK_HEIGHT = 4;
const MARK = [
  { color: "green", x: 0, y: 0, w: 2, h: 1 },
  { color: "green", x: 0, y: 1, w: 1, h: 1 },
  { color: "green", x: 2, y: 1, w: 1, h: 1 },
  { color: "blue", x: 0, y: 2, w: 1, h: 1 },
  { color: "blue", x: 2, y: 2, w: 1, h: 1 },
  { color: "blue", x: 0, y: 3, w: 2, h: 1 },
  { color: "amber", x: 3.75, y: 0.5, w: 1, h: 1 },
  { color: "amber", x: 3.75, y: 2.5, w: 1, h: 1 },
];
const ON_DARK = { green: "#2EB886", blue: "#4F9ED4", amber: "#EAB65D" };
const ON_LIGHT = { green: "#167E5C", blue: "#1E6AA6", amber: "#A86C0E" };
const WHITE = { green: "#FFFFFF", blue: "#FFFFFF", amber: "#FFFFFF" };
const DARK_TILE = "#15181B";
const LIGHT_TILE = "#F7F8F8";

/** Edges sit on whole pixels. A fraction blurs small icons and leaves seams between the pixels. */
function markRects(size, inkWidth, colors) {
  const unit = Math.round((size * inkWidth) / MARK_WIDTH);
  const at = (value) => Math.floor(value) * unit + Math.round((value % 1) * unit);
  const left = Math.round((size - at(MARK_WIDTH)) / 2);
  const top = Math.round((size - at(MARK_HEIGHT)) / 2);
  return MARK.map(
    ({ color, x, y, w, h }) =>
      `<rect x="${left + at(x)}" y="${top + at(y)}" width="${w * unit}" height="${h * unit}" fill="${colors[color]}"/>`,
  ).join("");
}

/** `tile` is the tile's width on the canvas, or 0 for the logo alone. `ink` is the logo's width. */
function svg({ size, tile = 0, rounded = true, fill = DARK_TILE, ink, colors = ON_DARK, badge }) {
  const width = Math.round((size * tile) / 2) * 2;
  const inset = (size - width) / 2;
  const radius = rounded ? width * 0.225 : 0;
  const dot = badge
    ? `<circle cx="${size * 0.814}" cy="${size * 0.814}" r="${size * 0.186}" fill="${badge}"/>`
    : "";
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">`,
    tile
      ? `<rect x="${inset}" y="${inset}" width="${width}" height="${width}" rx="${radius}" fill="${fill}"/>`
      : "",
    markRects(size, ink, colors),
    dot,
    "</svg>\n",
  ].join("");
}

const render = (options) => sharp(Buffer.from(svg(options)));
const png = (options) => render(options).png({ compressionLevel: 9 }).toBuffer();
const opaquePng = (options) =>
  render(options).removeAlpha().png({ compressionLevel: 9 }).toBuffer();

function write(file, data) {
  const target = path.join(repoRoot, file);
  mkdirSync(path.dirname(target), { recursive: true });
  writeFileSync(target, data);
}

/** ICO: a directory of PNG entries. A size byte of 0 means 256. */
function encodeIco(entries) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(entries.length, 4);
  let offset = header.length + entries.length * 16;
  const directory = entries.map(({ size, data }) => {
    const entry = Buffer.alloc(16);
    entry.writeUInt8(size % 256, 0);
    entry.writeUInt8(size % 256, 1);
    entry.writeUInt16LE(1, 4);
    entry.writeUInt16LE(32, 6);
    entry.writeUInt32LE(data.length, 8);
    entry.writeUInt32LE(offset, 12);
    offset += data.length;
    return entry;
  });
  return Buffer.concat([header, ...directory, ...entries.map((entry) => entry.data)]);
}

function icnsElement(type, data) {
  const header = Buffer.alloc(8);
  header.write(type, 0, "latin1");
  header.writeUInt32BE(header.length + data.length, 4);
  return Buffer.concat([header, data]);
}

/** The 16 and 32 pixel slots hold three run-length-encoded colour planes and an alpha mask. */
function icnsLegacyElements(colorType, maskType, rgba) {
  const pixels = rgba.length / 4;
  const chunks = [];
  for (let channel = 0; channel < 3; channel += 1) {
    for (let start = 0; start < pixels; start += 128) {
      const length = Math.min(128, pixels - start);
      const chunk = Buffer.alloc(length + 1);
      chunk[0] = length - 1;
      for (let index = 0; index < length; index += 1) {
        chunk[index + 1] = rgba[(start + index) * 4 + channel];
      }
      chunks.push(chunk);
    }
  }
  const mask = Buffer.alloc(pixels);
  for (let index = 0; index < pixels; index += 1) mask[index] = rgba[index * 4 + 3];
  return [icnsElement(colorType, Buffer.concat(chunks)), icnsElement(maskType, mask)];
}

async function encodeIcns(look) {
  const rgba = (size) =>
    render({ size, ...look })
      .ensureAlpha()
      .raw()
      .toBuffer();
  const elements = [
    ...icnsLegacyElements("is32", "s8mk", await rgba(16)),
    ...icnsLegacyElements("il32", "l8mk", await rgba(32)),
  ];
  const slots = { ic07: 128, ic08: 256, ic09: 512, ic10: 1024, ic11: 32, ic12: 64, ic13: 256 };
  for (const [type, size] of Object.entries({ ...slots, ic14: 512 })) {
    elements.push(icnsElement(type, await png({ size, ...look })));
  }
  const body = Buffer.concat(elements);
  const header = Buffer.alloc(8);
  header.write("icns", 0, "latin1");
  header.writeUInt32BE(header.length + body.length, 4);
  return Buffer.concat([header, body]);
}

/** An Icon Composer document. The system adds the mask, the margin and the lighting. */
function writeIconComposer(directory, squares) {
  const document = {
    fill: { solid: "srgb:0.08235,0.09412,0.10588,1.00000" },
    groups: [
      {
        layers: [{ "image-name": "mark.svg", name: "mark" }],
        shadow: { kind: "neutral", opacity: 0.5 },
        translucency: { enabled: false, value: 0.5 },
      },
    ],
    "supported-platforms": { squares },
  };
  write(`${directory}/icon.json`, `${JSON.stringify(document, null, 2)}\n`);
  write(`${directory}/Assets/mark.svg`, svg({ size: 1024, ink: 0.62 }));
}

async function buildDesktopIcons() {
  const assets = "packages/desktop/assets";
  // Windows and Linux have no icon grid, so their tile fills more of the canvas than on macOS.
  const look = { tile: 928 / 1024, ink: 0.58 };
  const macLook = { tile: 824 / 1024, ink: 0.52 };
  const files = {
    "icon.png": 512,
    "32x32.png": 32,
    "64x64.png": 64,
    "128x128.png": 128,
    "128x128@2x.png": 256,
  };
  for (const [file, size] of Object.entries(files)) {
    write(`${assets}/${file}`, await png({ size, ...look }));
  }
  const entries = [];
  for (const size of [32, 16, 24, 48, 64, 256]) {
    entries.push({ size, data: await png({ size, ...look }) });
  }
  write(`${assets}/icon.ico`, encodeIco(entries));
  write(`${assets}/icon.icns`, await encodeIcns(macLook));
  // A light tile, so a development build is never mistaken for the installed app.
  write(
    `${assets}/icon-dev.png`,
    await png({ size: 1024, ...macLook, fill: LIGHT_TILE, colors: ON_LIGHT }),
  );
  writeIconComposer(`${assets}/icon.icon`, ["macOS"]);
}

async function buildAppIcons() {
  const images = "packages/app/assets/images";
  const pages = "packages/app/public";
  const square = { tile: 1, rounded: false, ink: 0.62 };
  const masked = { tile: 1, ink: 0.62 };
  // A maskable icon keeps its artwork inside a circle 80% as wide as the canvas.
  const maskable = { tile: 1, rounded: false, ink: 0.56 };
  // Android shows 72dp of a 108dp canvas and guarantees a 66dp circle.
  const adaptive = { ink: 0.44 };

  write(`${images}/icon.png`, await opaquePng({ size: 1024, ...square }));
  write(`${images}/splash-icon.png`, await png({ size: 1024, ...masked }));
  write(`${images}/android-icon-foreground.png`, await png({ size: 1024, ...adaptive }));
  write(
    `${images}/android-icon-monochrome.png`,
    await png({ size: 1024, ...adaptive, colors: WHITE }),
  );
  write(`${images}/notification-icon.png`, await png({ size: 96, ink: 0.8, colors: WHITE }));
  write(`${pages}/apple-touch-icon.png`, await opaquePng({ size: 180, ...square }));
  for (const size of [192, 512]) {
    write(`${pages}/pwa-icon-${size}.png`, await png({ size, ...masked }));
    write(`${pages}/pwa-icon-maskable-${size}.png`, await opaquePng({ size, ...maskable }));
  }
  writeIconComposer(`${images}/AppIcon.icon`, "shared");

  const badges = { "": undefined, "-running": "#3b82f6", "-attention": "#22c55e" };
  for (const scheme of ["dark", "light"]) {
    for (const [suffix, badge] of Object.entries(badges)) {
      const favicon = { size: 48, tile: 1, ink: 0.72, badge };
      write(`${images}/favicon-${scheme}${suffix}.svg`, svg(favicon));
      write(`${images}/favicon-${scheme}${suffix}.png`, await png(favicon));
    }
  }
  write(`${images}/favicon.png`, await png({ size: 48, tile: 1, ink: 0.72 }));
}

await buildDesktopIcons();
await buildAppIcons();
