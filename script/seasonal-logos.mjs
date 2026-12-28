// Offline only. Requires the libwebp dwebp/cwebp command line tools.
// The masters stay outside Vite's public directory. No resizing or cropping.
import { execFileSync } from "node:child_process";
import { readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";

const masters = new URL("../assets/source/seasonal/", import.meta.url);
const output = new URL("../client/public/logos/", import.meta.url);
const smooth = value => {
  const x = Math.min(1, Math.max(0, value));
  return x * x * (3 - 2 * x);
};

// Flood the matte from the outside, visiting the darkest reachable pixels
// first. Cost is the lowest brightness barrier on any path to the perimeter.
// This protects dark detail enclosed by lettering or illuminated decorations.
function barrier(level, width, height) {
  const cost = new Int16Array(level.length).fill(-1);
  const buckets = Array.from({ length: 256 }, () => []);
  function enqueue(i, previous) {
    if (cost[i] !== -1) return;
    cost[i] = Math.max(previous, level[i]);
    buckets[cost[i]].push(i);
  }
  for (let x = 0; x < width; x++) {
    enqueue(x, 0);
    enqueue(width * (height - 1) + x, 0);
  }
  for (let y = 0; y < height; y++) {
    enqueue(y * width, 0);
    enqueue((y + 1) * width - 1, 0);
  }
  for (const [b, queue] of buckets.entries()) {
    while (queue.length) {
      const i = queue.pop();
      if (i % width) enqueue(i - 1, b);
      if (i % width !== width - 1) enqueue(i + 1, b);
      if (i >= width) enqueue(i - width, b);
      if (i < level.length - width) enqueue(i + width, b);
    }
  }
  return cost;
}

for (const name of readdirSync(masters).filter(f => f.endsWith(".webp"))) {
  const pam = execFileSync("dwebp", [fileURLToPath(new URL(name, masters)), "-quiet", "-pam", "-o", "-"],
    { maxBuffer: 16 * 1024 * 1024 });
  const start = pam.indexOf("ENDHDR\n") + 7;
  const header = pam.toString("ascii", 0, start);
  const width = Number(header.match(/WIDTH (\d+)/)[1]);
  const height = Number(header.match(/HEIGHT (\d+)/)[1]);
  const pixels = pam.subarray(start);
  if (!header.includes("DEPTH 4") || pixels.length !== width * height * 4) throw Error("Unexpected input " + name);
  const level = Uint8Array.from({ length: width * height }, (_, i) =>
    Math.max(pixels[4*i], pixels[4*i+1], pixels[4*i+2]));
  const cost = barrier(level, width, height);
  for (let i = 0; i < level.length; i++) {
    const x = i % width, y = Math.floor(i / width);
    const edge = Math.min(x, y, width - x - 1, height - y - 1);
    // Keep enclosed shadows opaque. Fade only the low-level, open matte.
    const shield = smooth((cost[i] - 25) / 75);
    const v = level[i];
    const signal = smooth((v - 5) / 18);
    const opacity = Math.max(shield, signal * Math.min(1, v / 115));
    // Undo the premultiplication against black before adding transparency.
    // Bright lettering reaching the border is never feathered.
    const gain = opacity ? (shield + (1 - shield) * signal) / opacity : 0;
    for (let c = 0; c < 3; c++) pixels[i*4+c] = Math.min(255, Math.round(pixels[i*4+c] * gain));
    pixels[i*4+3] = Math.round(255 * opacity * Math.max(smooth(edge / 22), smooth((v - 28) / 85)));
  }
  execFileSync("cwebp", ["-quiet", "-q", "95", "-m", "6", "-sharp_yuv", "-alpha_q", "100",
    "-o", fileURLToPath(new URL(name, output)), "--", "-"], { input: pam });
}
