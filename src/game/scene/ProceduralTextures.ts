import * as THREE from 'three';

/**
 * Generates crisp procedural storybook canvas textures applied on top of Blender GLB meshes
 * (arched marquee sign, dial faces, jar labels, recipe/special wall boards, wood grain, knit sleeve, frost sheen).
 */
export function makeSignTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 192;
  const ctx = c.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 0, c.height);
  grad.addColorStop(0, '#6a3c22');
  grad.addColorStop(0.5, '#4b2714');
  grad.addColorStop(1, '#2f160b');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, c.width, c.height);

  // Inner warm brass double border
  ctx.strokeStyle = '#d9a441';
  ctx.lineWidth = 8;
  ctx.strokeRect(10, 10, c.width - 20, c.height - 20);
  ctx.strokeStyle = '#f5d27a';
  ctx.lineWidth = 3;
  ctx.strokeRect(22, 22, c.width - 44, c.height - 44);

  // Corner brass rivets
  for (const [rx, ry] of [
    [34, 34],
    [c.width - 34, 34],
    [34, c.height - 34],
    [c.width - 34, c.height - 34],
  ]) {
    ctx.fillStyle = '#e8be63';
    ctx.beginPath();
    ctx.arc(rx, ry, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#3d210f';
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  ctx.font = '800 84px Fraunces, Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  // Soft warm glow behind lettering
  ctx.shadowColor = 'rgba(255, 198, 96, 0.45)';
  ctx.shadowBlur = 16;
  ctx.fillStyle = '#241108';
  ctx.fillText('WARMTH-O-MATIC', c.width / 2, c.height / 2 + 5);

  ctx.shadowBlur = 0;
  ctx.lineWidth = 4;
  ctx.strokeStyle = '#2c160c';
  ctx.strokeText('WARMTH-O-MATIC', c.width / 2, c.height / 2);

  const textGrad = ctx.createLinearGradient(0, 44, 0, c.height - 44);
  textGrad.addColorStop(0, '#fff2c9');
  textGrad.addColorStop(0.55, '#f8d585');
  textGrad.addColorStop(1, '#d99e3e');
  ctx.fillStyle = textGrad;
  ctx.fillText('WARMTH-O-MATIC', c.width / 2, c.height / 2);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export function makeDialTexture(title: string, cozyArc = false): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  const cx = 256;
  const cy = 256;
  const r = 240;

  // Aged parchment dial face with subtle radial vignette
  const bg = ctx.createRadialGradient(cx, cy - 28, 30, cx, cy, r);
  bg.addColorStop(0, '#fff6df');
  bg.addColorStop(0.82, '#f2dfb8');
  bg.addColorStop(1, '#d7b57d');
  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();

  if (cozyArc) {
    // Cool left arc
    ctx.strokeStyle = '#6c98b8';
    ctx.lineWidth = 34;
    ctx.beginPath();
    ctx.arc(cx, cy, r - 48, Math.PI * 0.8, Math.PI * 1.35);
    ctx.stroke();

    // Warm middle arc
    ctx.strokeStyle = '#e5aa45';
    ctx.lineWidth = 34;
    ctx.beginPath();
    ctx.arc(cx, cy, r - 48, Math.PI * 1.35, Math.PI * 1.75);
    ctx.stroke();

    // Cozy Zone right arc
    ctx.strokeStyle = '#cf5c28';
    ctx.lineWidth = 38;
    ctx.beginPath();
    ctx.arc(cx, cy, r - 48, Math.PI * 1.75, Math.PI * 2.2);
    ctx.stroke();
  }

  // Ink tick marks
  ctx.strokeStyle = '#2c160c';
  for (let i = 0; i <= 10; i++) {
    const a = Math.PI * 0.8 + (i / 10) * Math.PI * 1.4;
    const inner = i % 2 === 0 ? r - 66 : r - 44;
    ctx.lineWidth = i % 2 === 0 ? 10 : 5;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * inner, cy + Math.sin(a) * inner);
    ctx.lineTo(cx + Math.cos(a) * (r - 18), cy + Math.sin(a) * (r - 18));
    ctx.stroke();
  }

  ctx.fillStyle = '#341c10';
  ctx.font = '800 38px Nunito, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(title, cx, cy + 98);
  if (cozyArc) {
    ctx.fillStyle = '#a83f18';
    ctx.font = '800 28px Nunito, sans-serif';
    ctx.fillText('COZY', cx + 102, cy - 8);
    ctx.fillStyle = '#4c6d85';
    ctx.fillText('0', cx - 125, cy + 92);
  }

  // Center pivot cap
  ctx.fillStyle = '#8b5e27';
  ctx.beginPath();
  ctx.arc(cx, cy, 18, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#2c160c';
  ctx.lineWidth = 5;
  ctx.stroke();

  // Outer brass bezel
  ctx.strokeStyle = '#8b5e27';
  ctx.lineWidth = 16;
  ctx.beginPath();
  ctx.arc(cx, cy, r - 8, 0, Math.PI * 2);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export function makeLabelTexture(line1: string, line2?: string, accent = '#8b3e1c'): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 220;
  const ctx = c.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 0, c.height);
  grad.addColorStop(0, '#fcf2dc');
  grad.addColorStop(1, '#ecd6b0');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, c.width, c.height);

  ctx.strokeStyle = '#472816';
  ctx.lineWidth = 12;
  ctx.strokeRect(8, 8, c.width - 16, c.height - 16);
  ctx.strokeStyle = '#b68344';
  ctx.lineWidth = 4;
  ctx.strokeRect(20, 20, c.width - 40, c.height - 40);

  ctx.fillStyle = accent;
  ctx.font = '800 58px Fraunces, Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(line1, c.width / 2, line2 ? 84 : 112);

  if (line2) {
    ctx.fillStyle = '#3b2416';
    ctx.font = '700 40px Nunito, sans-serif';
    ctx.fillText(line2, c.width / 2, 152);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export function makeRecipeBoardTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 640;
  const ctx = c.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 0, c.height);
  grad.addColorStop(0, '#f8ebd1');
  grad.addColorStop(1, '#e7cda0');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, c.width, c.height);

  ctx.strokeStyle = '#5a331a';
  ctx.lineWidth = 14;
  ctx.strokeRect(10, 10, c.width - 20, c.height - 20);

  ctx.fillStyle = '#3b1e0e';
  ctx.font = '800 48px Fraunces, Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText('RECIPES', c.width / 2, 82);

  ctx.strokeStyle = '#a06a32';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(64, 112);
  ctx.lineTo(c.width - 64, 112);
  ctx.stroke();

  const items = [
    ['Rich Cocoa', 'Cocoa + Milk'],
    ['Deluxe Cocoa', 'Cocoa + Double Mallows'],
    ['Spiced Cider', 'Apple Cider + Cinnamon'],
    ['Cozy Tip', 'Keep Heater in Cozy Zone!'],
  ];
  ctx.textAlign = 'left';
  let y = 178;
  for (const [title, desc] of items) {
    ctx.fillStyle = '#6c2f16';
    ctx.font = '800 32px Nunito, sans-serif';
    ctx.fillText(`• ${title}`, 48, y);
    ctx.fillStyle = '#4e331f';
    ctx.font = '700 26px Nunito, sans-serif';
    ctx.fillText(desc, 72, y + 36);
    y += 108;
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function makeSpecialBoardTexture(gustActive = false): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 640;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = '#252e2d';
  ctx.fillRect(0, 0, c.width, c.height);

  // Subtle chalk smudge
  const g = ctx.createRadialGradient(256, 280, 40, 256, 300, 320);
  g.addColorStop(0, 'rgba(255,248,225,0.08)');
  g.addColorStop(1, 'rgba(0,0,0,0.22)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, c.width, c.height);

  ctx.strokeStyle = '#d4b584';
  ctx.lineWidth = 8;
  ctx.strokeRect(18, 18, c.width - 36, c.height - 36);

  ctx.textAlign = 'center';
  ctx.fillStyle = '#f8e3ab';
  ctx.font = '800 42px Fraunces, Georgia, serif';
  ctx.fillText("TODAY'S", c.width / 2, 92);
  ctx.fillText('SPECIAL', c.width / 2, 144);

  ctx.fillStyle = '#f2ede0';
  ctx.font = '700 32px Nunito, sans-serif';
  ctx.fillText('Double', c.width / 2, 236);
  ctx.fillText('Marshmallows', c.width / 2, 278);
  ctx.fillStyle = '#ffd584';
  ctx.font = '700 26px Nunito, sans-serif';
  ctx.fillText('for chilly travelers!', c.width / 2, 324);

  ctx.strokeStyle = 'rgba(248, 227, 171, 0.45)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(80, 378);
  ctx.lineTo(c.width - 80, 378);
  ctx.stroke();

  ctx.fillStyle = gustActive ? '#9fd5ff' : '#d6e9f8';
  ctx.font = '800 30px Nunito, sans-serif';
  ctx.fillText('Weather:', c.width / 2, 438);
  ctx.font = '800 34px Fraunces, Georgia, serif';
  ctx.fillText(gustActive ? 'GUSTY SNOW!' : 'Blizzard Gusts', c.width / 2, 488);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function makeWoodTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#7e4d29';
  ctx.fillRect(0, 0, c.width, c.height);

  for (let i = 0; i < 72; i++) {
    const y = (i / 72) * c.height;
    ctx.strokeStyle = i % 3 === 0 ? 'rgba(44,22,12,0.30)' : 'rgba(176,118,68,0.22)';
    ctx.lineWidth = 2 + (i % 4);
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.bezierCurveTo(
      170,
      y + Math.sin(i * 0.7) * 7,
      340,
      y - Math.cos(i * 0.5) * 7,
      512,
      y + Math.sin(i * 0.9) * 4,
    );
    ctx.stroke();
  }

  // Plank seam hints
  ctx.strokeStyle = 'rgba(38,18,9,0.45)';
  ctx.lineWidth = 3;
  for (let py = 64; py < c.height; py += 64) {
    ctx.beginPath();
    ctx.moveTo(0, py);
    ctx.lineTo(c.width, py);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 1);
  return tex;
}

export function makeKnitPatternTexture(base = '#b3422e', stripe = '#f2e4c9'): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, c.width, c.height);

  // Subtle knit stitches
  ctx.strokeStyle = 'rgba(0,0,0,0.14)';
  ctx.lineWidth = 3;
  for (let y = 8; y < c.height; y += 16) {
    for (let x = 0; x < c.width; x += 20) {
      ctx.beginPath();
      ctx.moveTo(x + 2, y);
      ctx.lineTo(x + 10, y + 10);
      ctx.lineTo(x + 18, y);
      ctx.stroke();
    }
  }

  // Nordic band
  ctx.fillStyle = stripe;
  ctx.fillRect(0, 34, c.width, 14);
  ctx.fillRect(0, c.height - 48, c.width, 14);
  for (let x = 32; x < c.width; x += 64) {
    ctx.beginPath();
    ctx.moveTo(x, 76);
    ctx.lineTo(x + 22, 128);
    ctx.lineTo(x, 180);
    ctx.lineTo(x - 22, 128);
    ctx.closePath();
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  return tex;
}

export function makeSoftCircleTexture(
  inner = 'rgba(255,255,255,0.9)',
  outer = 'rgba(255,255,255,0)',
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  grad.addColorStop(0, inner);
  grad.addColorStop(1, outer);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Generates an alpha-blended icy frost sheen texture for side window panes that brightens during Blizzard Gusts.
 */
export function makeFrostSheenTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 256);

  // Corner & edge crystalline frost vignettes
  const corners = [
    [0, 0],
    [256, 0],
    [0, 256],
    [256, 256],
  ];
  for (const [cx, cy] of corners) {
    const g = ctx.createRadialGradient(cx, cy, 8, cx, cy, 130);
    g.addColorStop(0, 'rgba(218, 238, 255, 0.72)');
    g.addColorStop(0.5, 'rgba(195, 224, 248, 0.28)');
    g.addColorStop(1, 'rgba(195, 224, 248, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 256);
  }

  // Subtle diagonal wind streaks
  ctx.strokeStyle = 'rgba(235, 248, 255, 0.35)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 16; i++) {
    const sx = (i * 23) % 256;
    const sy = (i * 41) % 256;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(sx + 28, sy - 22);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Adds a subtle storybook warm-ink inverted-hull outline (`#2c160c`, `THREE.BackSide`) to a hero mesh
 * so 3D props blend cohesively with the 2D illustrated customers and concept art.
 */
export function addStorybookOutline(
  mesh: THREE.Mesh,
  thickness = 1.032,
  color = '#2c160c',
  opacity = 0.78,
): THREE.Mesh | null {
  if (!mesh.geometry || mesh.userData.__hasOutline) return null;
  const mat = new THREE.MeshBasicMaterial({
    color,
    side: THREE.BackSide,
    transparent: opacity < 1,
    opacity,
    depthWrite: true,
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 1,
  });
  const outline = new THREE.Mesh(mesh.geometry, mat);
  outline.name = `${mesh.name || 'mesh'}_InkOutline`;
  outline.scale.setScalar(thickness);
  outline.castShadow = false;
  outline.receiveShadow = false;
  outline.renderOrder = 0;
  outline.userData.__isOutline = true;
  mesh.add(outline);
  mesh.userData.__hasOutline = true;
  return outline;
}
