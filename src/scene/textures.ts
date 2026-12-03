import * as THREE from 'three';

export interface ProceduralTextureSet {
  orangeBallAlbedo: THREE.CanvasTexture;
  orangeBallBump: THREE.CanvasTexture;
  woodPlankAlbedo: THREE.CanvasTexture;
  woodPlankBump: THREE.CanvasTexture;
  roadAlbedo: THREE.CanvasTexture;
  roadBump: THREE.CanvasTexture;
  curbAlbedo: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  noteLabels: Map<string, THREE.CanvasTexture>;
  dispose: () => void;
}

function makeCanvas(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function createOrangeBallTextures(maxAnisotropy: number): {
  albedo: THREE.CanvasTexture;
  bump: THREE.CanvasTexture;
} {
  const size = 512;
  const [albedoCanvas, aCtx] = makeCanvas(size, size);
  const [bumpCanvas, bCtx] = makeCanvas(size, size);

  // Rich vibrant tangerine-orange fuzzy/pebbled sphere base
  const grad = aCtx.createLinearGradient(0, 0, 0, size);
  grad.addColorStop(0, '#fb923c');
  grad.addColorStop(0.45, '#f97316');
  grad.addColorStop(1, '#dc4c08');
  aCtx.fillStyle = grad;
  aCtx.fillRect(0, 0, size, size);

  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  // Tactile organic orange peel / tennis-grip dimples so spin reads clearly
  const step = 14;
  for (let y = 7; y < size; y += step) {
    const rowOffset = ((y / step) % 2) * (step / 2);
    for (let x = 7; x < size; x += step) {
      const px = (x + rowOffset) % size;
      aCtx.fillStyle = 'rgba(255, 237, 213, 0.22)';
      aCtx.beginPath();
      aCtx.arc(px - 1, y - 1, 3.0, 0, Math.PI * 2);
      aCtx.fill();

      aCtx.fillStyle = 'rgba(154, 52, 18, 0.24)';
      aCtx.beginPath();
      aCtx.arc(px + 1, y + 1, 2.8, 0, Math.PI * 2);
      aCtx.fill();

      bCtx.fillStyle = '#d4d4d4';
      bCtx.beginPath();
      bCtx.arc(px, y, 3.8, 0, Math.PI * 2);
      bCtx.fill();
    }
  }

  // Subtle curved meridian texture lines for crisp rolling motion read
  aCtx.strokeStyle = 'rgba(124, 45, 18, 0.45)';
  aCtx.lineWidth = 6;
  aCtx.beginPath();
  aCtx.moveTo(0, size / 2);
  aCtx.lineTo(size, size / 2);
  aCtx.moveTo(size * 0.25, 0);
  aCtx.lineTo(size * 0.25, size);
  aCtx.moveTo(size * 0.75, 0);
  aCtx.lineTo(size * 0.75, size);
  aCtx.stroke();

  const albedo = new THREE.CanvasTexture(albedoCanvas);
  albedo.colorSpace = THREE.SRGBColorSpace;
  albedo.wrapS = THREE.RepeatWrapping;
  albedo.wrapT = THREE.RepeatWrapping;
  albedo.anisotropy = maxAnisotropy;

  const bump = new THREE.CanvasTexture(bumpCanvas);
  bump.wrapS = THREE.RepeatWrapping;
  bump.wrapT = THREE.RepeatWrapping;
  bump.anisotropy = maxAnisotropy;

  return { albedo, bump };
}

function createWoodPlankTextures(maxAnisotropy: number): {
  albedo: THREE.CanvasTexture;
  bump: THREE.CanvasTexture;
} {
  const size = 512;
  const [albedoCanvas, aCtx] = makeCanvas(size, size);
  const [bumpCanvas, bCtx] = makeCanvas(size, size);

  // Rich warm golden honey-oak vertical grain matching the viral wooden panels
  const baseGrad = aCtx.createLinearGradient(0, 0, size, 0);
  baseGrad.addColorStop(0, '#be8247');
  baseGrad.addColorStop(0.35, '#c98e52');
  baseGrad.addColorStop(0.7, '#b5793f');
  baseGrad.addColorStop(1, '#c4884c');
  aCtx.fillStyle = baseGrad;
  aCtx.fillRect(0, 0, size, size);

  bCtx.fillStyle = '#888888';
  bCtx.fillRect(0, 0, size, size);

  // Flowing organic vertical cathedral wood grain fibers
  for (let i = 0; i < 64; i++) {
    const xBase = (i / 64) * size;
    const isDark = i % 3 !== 0;
    const alpha = 0.12 + ((i * 11) % 7) * 0.022;
    aCtx.strokeStyle = isDark
      ? `rgba(112, 58, 18, ${alpha})`
      : `rgba(248, 210, 158, ${alpha * 0.8})`;
    aCtx.lineWidth = 1.6 + (i % 3) * 0.9;

    aCtx.beginPath();
    for (let y = 0; y <= size; y += 24) {
      const wave =
        Math.sin((y / size) * Math.PI * 2 + i * 0.45) * 7 +
        Math.sin((y / size) * Math.PI * 4 + i * 0.9) * 3;
      if (y === 0) aCtx.moveTo(xBase + wave, y);
      else aCtx.lineTo(xBase + wave, y);
    }
    aCtx.stroke();

    bCtx.strokeStyle = isDark ? '#767676' : '#9c9c9c';
    bCtx.lineWidth = 2;
    bCtx.beginPath();
    bCtx.moveTo(xBase, 0);
    bCtx.lineTo(xBase, size);
    bCtx.stroke();
  }

  // Subtle vertical plank join lines
  for (const xJoin of [size * 0.33, size * 0.67]) {
    aCtx.fillStyle = 'rgba(104, 58, 22, 0.22)';
    aCtx.fillRect(xJoin, 0, 2, size);
  }

  const albedo = new THREE.CanvasTexture(albedoCanvas);
  albedo.colorSpace = THREE.SRGBColorSpace;
  albedo.wrapS = THREE.RepeatWrapping;
  albedo.wrapT = THREE.RepeatWrapping;
  albedo.anisotropy = maxAnisotropy;

  const bump = new THREE.CanvasTexture(bumpCanvas);
  bump.wrapS = THREE.RepeatWrapping;
  bump.wrapT = THREE.RepeatWrapping;
  bump.anisotropy = maxAnisotropy;

  return { albedo, bump };
}

function createRoadTextures(maxAnisotropy: number): {
  albedo: THREE.CanvasTexture;
  bump: THREE.CanvasTexture;
} {
  const width = 512;
  const height = 512;
  const [albedoCanvas, aCtx] = makeCanvas(width, height);
  const [bumpCanvas, bCtx] = makeCanvas(width, height);

  // Sleek mid-charcoal asphalt road matching the reference video
  aCtx.fillStyle = '#4b5058';
  aCtx.fillRect(0, 0, width, height);

  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, width, height);

  // Subtle asphalt grain
  for (let i = 0; i < 3600; i++) {
    const x = (i * 197) % width;
    const y = (i * 353 + (i % 19) * 7) % height;
    const bright = i % 3 === 0;
    aCtx.fillStyle = bright ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.12)';
    aCtx.fillRect(x, y, 2, 2);

    bCtx.fillStyle = bright ? '#989898' : '#686868';
    bCtx.fillRect(x, y, 2, 2);
  }

  // Crisp white solid outer edge lines
  aCtx.fillStyle = '#f8fafc';
  aCtx.fillRect(20, 0, 14, height);
  aCtx.fillRect(width - 34, 0, 14, height);

  // Crisp white dashed center lane markings (matching the reference road)
  aCtx.fillStyle = '#ffffff';
  const dashH = 128;
  aCtx.fillRect(width / 2 - 9, 44, 18, dashH);
  aCtx.fillRect(width / 2 - 9, 300, 18, dashH);

  const albedo = new THREE.CanvasTexture(albedoCanvas);
  albedo.colorSpace = THREE.SRGBColorSpace;
  albedo.wrapS = THREE.RepeatWrapping;
  albedo.wrapT = THREE.RepeatWrapping;
  albedo.repeat.set(1, 14);
  albedo.anisotropy = maxAnisotropy;

  const bump = new THREE.CanvasTexture(bumpCanvas);
  bump.wrapS = THREE.RepeatWrapping;
  bump.wrapT = THREE.RepeatWrapping;
  bump.repeat.set(1, 14);
  bump.anisotropy = maxAnisotropy;

  return { albedo, bump };
}

function createCurbTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(128, 512);
  // Crisp white segmented concrete curb matching the reference screenshot
  ctx.fillStyle = '#eef2f6';
  ctx.fillRect(0, 0, 128, 512);

  const blockCount = 10;
  const blockH = 512 / blockCount;
  for (let i = 0; i < blockCount; i++) {
    const y = i * blockH;
    ctx.fillStyle = 'rgba(100, 116, 139, 0.42)';
    ctx.fillRect(0, y, 128, 4);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.7)';
    ctx.fillRect(0, y + 4, 128, 3);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 16);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 128;
  const [canvas, ctx] = makeCanvas(size, size);
  const grad = ctx.createRadialGradient(
    size / 2,
    size / 2,
    4,
    size / 2,
    size / 2,
    size / 2,
  );
  grad.addColorStop(0, 'rgba(12, 10, 9, 0.68)');
  grad.addColorStop(0.55, 'rgba(12, 10, 9, 0.3)');
  grad.addColorStop(1, 'rgba(12, 10, 9, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Transparent overlay decal with big bold white text + clean dark outline
 * painted directly onto the wooden wall right above the cutout gap (like the reference "Do").
 */
function createNoteLabelDecalTexture(
  syllable: string,
  isHighDo: boolean,
  maxAnisotropy: number,
): THREE.CanvasTexture {
  const width = 512;
  const height = 256;
  const [canvas, ctx] = makeCanvas(width, height);
  ctx.clearRect(0, 0, width, height);

  const displayLabel = isHighDo ? 'Do↑' : syllable;
  ctx.font = '800 162px "Outfit", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';

  // Bold dark outline for instant readability over honey-oak wood
  ctx.strokeStyle = '#1c120a';
  ctx.lineWidth = 22;
  ctx.strokeText(displayLabel, width / 2, height / 2);

  // Crisp bright white fill
  ctx.fillStyle = '#ffffff';
  ctx.fillText(displayLabel, width / 2, height / 2);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createProceduralTextures(
  renderer: THREE.WebGLRenderer,
  scaleDefinitions: readonly { index: number; syllable: string; accentHex: string }[],
): ProceduralTextureSet {
  const maxAnisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const orange = createOrangeBallTextures(maxAnisotropy);
  const wood = createWoodPlankTextures(maxAnisotropy);
  const road = createRoadTextures(maxAnisotropy);
  const curbAlbedo = createCurbTexture(maxAnisotropy);
  const contactShadow = createContactShadowTexture();

  const noteLabels = new Map<string, THREE.CanvasTexture>();
  for (const def of scaleDefinitions) {
    const key = `${def.index}_${def.syllable}`;
    noteLabels.set(
      key,
      createNoteLabelDecalTexture(def.syllable, def.index === 7, maxAnisotropy),
    );
  }

  return {
    orangeBallAlbedo: orange.albedo,
    orangeBallBump: orange.bump,
    woodPlankAlbedo: wood.albedo,
    woodPlankBump: wood.bump,
    roadAlbedo: road.albedo,
    roadBump: road.bump,
    curbAlbedo,
    contactShadow,
    noteLabels,
    dispose: () => {
      orange.albedo.dispose();
      orange.bump.dispose();
      wood.albedo.dispose();
      wood.bump.dispose();
      road.albedo.dispose();
      road.bump.dispose();
      curbAlbedo.dispose();
      contactShadow.dispose();
      noteLabels.forEach((tex) => tex.dispose());
    },
  };
}
