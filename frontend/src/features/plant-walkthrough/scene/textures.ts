import * as THREE from "three";

/** Deterministic noise, so every visit (and every screenshot test) looks the same. */
export function seededRandom(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function paint(width: number, height: number, draw: (ctx: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("2D canvas is not available");
  draw(ctx);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

function speckle(ctx: CanvasRenderingContext2D, size: number, count: number, seed: number) {
  const random = seededRandom(seed);
  for (let i = 0; i < count; i++) {
    const r = 6 + random() * 70;
    const x = random() * size;
    const y = random() * size;
    const shade = random() > 0.5 ? "255,255,255" : "0,0,0";
    const blot = ctx.createRadialGradient(x, y, 0, x, y, r);
    blot.addColorStop(0, `rgba(${shade},0.05)`);
    blot.addColorStop(1, `rgba(${shade},0)`);
    ctx.fillStyle = blot;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  for (let i = 0; i < count * 12; i++) {
    ctx.fillStyle = `rgba(${random() > 0.5 ? "255,255,255" : "0,0,0"},${random() * 0.07})`;
    ctx.fillRect(random() * size, random() * size, 1.5, 1.5);
  }
}

/** Cast slabs with expansion joints. One tile covers 4 x 4 m. */
export function concreteTexture(base: string, joint: string) {
  const texture = paint(1024, 1024, (ctx) => {
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, 1024, 1024);
    speckle(ctx, 1024, 260, 7);
    ctx.strokeStyle = joint;
    ctx.lineWidth = 7;
    ctx.strokeRect(0, 0, 1024, 1024);
  });
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  return texture;
}

/** Folded steel cladding, used both as colour and as bump. One tile is one metre wide. */
export function claddingTexture() {
  const texture = paint(256, 8, (ctx) => {
    for (let rib = 0; rib < 4; rib++) {
      const x = rib * 64;
      const fold = ctx.createLinearGradient(x, 0, x + 64, 0);
      fold.addColorStop(0, "#5d6a75");
      fold.addColorStop(0.12, "#c3ccd3");
      fold.addColorStop(0.5, "#b2bcc4");
      fold.addColorStop(0.62, "#8b97a1");
      fold.addColorStop(0.72, "#74808b");
      fold.addColorStop(1, "#7d8994");
      ctx.fillStyle = fold;
      ctx.fillRect(x, 0, 64, 8);
    }
  });
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  return texture;
}

export function skyTexture() {
  return paint(1024, 512, (ctx) => {
    const sky = ctx.createLinearGradient(0, 0, 0, 512);
    sky.addColorStop(0, "#050c18");
    sky.addColorStop(0.28, "#0e2238");
    sky.addColorStop(0.4, "#234860");
    sky.addColorStop(0.46, "#5f7f8c");
    sky.addColorStop(0.49, "#e2a26b");
    sky.addColorStop(0.505, "#c97f52");
    sky.addColorStop(0.53, "#3a3f47");
    sky.addColorStop(1, "#222a32");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, 1024, 512);
    const random = seededRandom(21);
    for (let i = 0; i < 90; i++) {
      const x = random() * 1024;
      const y = 212 + random() * 36;
      const w = 60 + random() * 200;
      const h = 1.5 + random() * 4;
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(w, h);
      const cloud = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
      const tint = y > 228 ? "255,196,140" : "30,56,78";
      cloud.addColorStop(0, `rgba(${tint},0.3)`);
      cloud.addColorStop(1, `rgba(${tint},0)`);
      ctx.fillStyle = cloud;
      ctx.fillRect(-1, -1, 2, 2);
      ctx.restore();
    }
  });
}

/** Soft round falloff: contact shadows, lamp glow and light pools all use it. */
export function falloffTexture() {
  return paint(128, 128, (ctx) => {
    const glow = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    glow.addColorStop(0, "rgba(255,255,255,1)");
    glow.addColorStop(0.35, "rgba(255,255,255,0.45)");
    glow.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, 128, 128);
  });
}

/** Wraps once around the torso: u = 0.5 is the middle of the back. */
export function vestTexture() {
  return paint(1024, 512, (ctx) => {
    ctx.fillStyle = "#f26a12";
    ctx.fillRect(0, 0, 1024, 512);
    const band = (x: number, y: number, w: number, h: number) => {
      ctx.fillStyle = "#e6e94a";
      ctx.fillRect(x - 9, y - 9, w + 18, h + 18);
      ctx.fillStyle = "#e9eef1";
      ctx.fillRect(x, y, w, h);
    };
    for (const x of [130, 380, 612, 862]) band(x - 21, 0, 42, 300);
    band(0, 268, 1024, 46);
    band(0, 382, 1024, 46);
  });
}

export function signTexture(text: string) {
  return paint(1024, 128, (ctx) => {
    ctx.clearRect(0, 0, 1024, 128);
    ctx.fillStyle = "#ffffff";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = "600 84px 'Archivo Variable', Arial, sans-serif";
    ctx.fillText(text, 512, 68, 1000);
  });
}

export function hazardTexture() {
  const texture = paint(128, 32, (ctx) => {
    ctx.fillStyle = "#f4b400";
    ctx.fillRect(0, 0, 128, 32);
    ctx.fillStyle = "#15191d";
    for (let x = -32; x < 128; x += 64) {
      ctx.beginPath();
      ctx.moveTo(x, 32);
      ctx.lineTo(x + 32, 0);
      ctx.lineTo(x + 64, 0);
      ctx.lineTo(x + 32, 32);
      ctx.fill();
    }
  });
  texture.wrapS = THREE.RepeatWrapping;
  return texture;
}

/** Shared readout for control pendants, the tablet and the operator screen. */
export function screenTexture() {
  return paint(256, 160, (ctx) => {
    ctx.fillStyle = "#0b2a35";
    ctx.fillRect(0, 0, 256, 160);
    ctx.fillStyle = "#124354";
    ctx.fillRect(0, 0, 256, 22);
    ctx.fillStyle = "#c8f2f7";
    ctx.fillRect(10, 8, 70, 6);
    ctx.fillStyle = "#38d39a";
    ctx.fillRect(222, 7, 24, 8);
    ctx.strokeStyle = "#5fd3e6";
    ctx.lineWidth = 3;
    ctx.beginPath();
    for (let x = 0; x <= 140; x += 7) {
      const y = 88 - Math.sin(x * 0.09) * 18 - (x > 84 && x < 110 ? 26 : 0);
      if (x === 0) ctx.moveTo(12, y);
      else ctx.lineTo(12 + x, y);
    }
    ctx.stroke();
    const random = seededRandom(4);
    for (let row = 0; row < 7; row++) {
      ctx.fillStyle = row === 2 ? "#ff7a3d" : "#7fc4d2";
      ctx.fillRect(172, 36 + row * 16, 26 + random() * 46, 7);
    }
    ctx.fillStyle = "#1d5a6d";
    ctx.fillRect(12, 124, 140, 24);
  });
}
