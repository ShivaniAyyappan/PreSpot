import * as THREE from 'three';

/**
 * Deterministic PRNG (Park-Miller) so every corridor window renders reproducibly.
 */
export function createSeededRng(initialSeed: number): () => number {
  let seed = Math.max(1, initialSeed % 2147483647);
  return () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
}

/**
 * Fast 2D value noise for procedural terrain, asphalt grain, cracks, and rock variation.
 */
function hash2(ix: number, iy: number): number {
  const n = Math.sin(ix * 127.1 + iy * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

export function noise2D(x: number, y: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy);
  const b = hash2(ix + 1, iy);
  const c = hash2(ix, iy + 1);
  const d = hash2(ix + 1, iy + 1);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

export function fbm2D(x: number, y: number, octaves = 4): number {
  let val = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    val += amp * noise2D(x * freq, y * freq);
    freq *= 2.02;
    amp *= 0.5;
  }
  return val;
}

/**
 * Converts a grayscale heightfield Float32Array into a linear tangent-space normal map DataTexture.
 */
function heightToNormalTexture(
  heights: Float32Array,
  width: number,
  height: number,
  strength: number,
  wrapS: THREE.Wrapping,
  wrapT: THREE.Wrapping,
  maxAnisotropy: number
): THREE.DataTexture {
  const data = new Uint8Array(width * height * 4);
  const sample = (x: number, y: number) => {
    const wx = wrapS === THREE.RepeatWrapping ? ((x % width) + width) % width : Math.max(0, Math.min(width - 1, x));
    const wy = wrapT === THREE.RepeatWrapping ? ((y % height) + height) % height : Math.max(0, Math.min(height - 1, y));
    return heights[wy * width + wx];
  };

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const hL = sample(x - 1, y);
      const hR = sample(x + 1, y);
      const hD = sample(x, y - 1);
      const hU = sample(x, y + 1);
      let nx = (hL - hR) * strength;
      let ny = (hD - hU) * strength;
      const nz = 1.0;
      const invLen = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz);
      nx *= invLen;
      ny *= invLen;
      const outZ = nz * invLen;
      const idx = (y * width + x) * 4;
      data[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      data[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      data[idx + 2] = Math.round((outZ * 0.5 + 0.5) * 255);
      data[idx + 3] = 255;
    }
  }

  const tex = new THREE.DataTexture(data, width, height, THREE.RGBAFormat);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = wrapS;
  tex.wrapT = wrapT;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = Math.min(8, maxAnisotropy);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates an atmospheric late-afternoon South Indian daylight sky dome texture
 * with realistic Rayleigh zenith-to-horizon scatter, soft cloud strata, and low warm sun.
 */
export function createSkyDomeTexture(sunUvX = 0.72, sunUvY = 0.39): {
  texture: THREE.CanvasTexture;
  horizonColor: number;
} {
  const w = 1024;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0.0, '#4f6478');
  grad.addColorStop(0.24, '#768999');
  grad.addColorStop(0.41, '#b1bbb9');
  grad.addColorStop(0.485, '#ddd2c1'); // golden coastal haze band
  grad.addColorStop(0.515, '#c7bfb0');
  grad.addColorStop(0.58, '#6e726b');
  grad.addColorStop(1.0, '#2b302d');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Subtle layered high cirrus / fair-weather cumulus clouds
  const rng = createSeededRng(4207);
  for (let i = 0; i < 65; i++) {
    const cx = rng() * w;
    const cy = h * (0.12 + rng() * 0.31);
    const rx = 38 + rng() * 140;
    const ry = 5 + rng() * 16;
    const warmFactor = Math.max(0, 1 - Math.abs(cx / w - sunUvX) * 2.6);
    const alpha = 0.08 + rng() * 0.14;
    const g = ctx.createRadialGradient(cx, cy, 4, cx, cy, rx);
    const r = Math.round(236 + warmFactor * 16);
    const gr = Math.round(235 - warmFactor * 4);
    const b = Math.round(238 - warmFactor * 28);
    g.addColorStop(0, `rgba(${r},${gr},${b},${alpha})`);
    g.addColorStop(0.65, `rgba(${r},${gr},${b},${alpha * 0.4})`);
    g.addColorStop(1, `rgba(${r},${gr},${b},0)`);
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(1, ry / rx);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Warm Mie scatter halo around the afternoon sun
  const sx = w * sunUvX;
  const sy = h * sunUvY;
  const halo = ctx.createRadialGradient(sx, sy, 3, sx, sy, 210);
  halo.addColorStop(0.0, 'rgba(255, 248, 224, 0.96)');
  halo.addColorStop(0.04, 'rgba(255, 232, 186, 0.72)');
  halo.addColorStop(0.18, 'rgba(248, 210, 152, 0.28)');
  halo.addColorStop(0.55, 'rgba(232, 198, 156, 0.07)');
  halo.addColorStop(1.0, 'rgba(142, 177, 206, 0)');
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, w, h);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return { texture: tex, horizonColor: 0xc2c6c4 };
}

/**
 * Generates paired PBR maps (albedo + tangent-space normalMap + linear roughnessMap)
 * for a 4-lane divided Indian National Highway (bituminous concrete, gravel shoulders, tire wear,
 * micro-cracks, thermoplastic IRC markings, and subtle oil darkening).
 */
export function createAsphaltPBR(maxAnisotropy: number): {
  map: THREE.CanvasTexture;
  normalMap: THREE.DataTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const width = 1024;
  const height = 1024;

  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = width;
  albedoCanvas.height = height;
  const ctx = albedoCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = width;
  roughCanvas.height = height;
  const rctx = roughCanvas.getContext('2d')!;

  // Base bituminous concrete (realistic sunlit mid-charcoal, not black!)
  ctx.fillStyle = '#40454c';
  ctx.fillRect(0, 0, width, height);
  rctx.fillStyle = 'rgb(218,218,218)';
  rctx.fillRect(0, 0, width, height);

  // Heightfield at half-res (512x512) for crisp normal mapping while staying super fast
  const nw = 512;
  const nh = 512;
  const heights = new Float32Array(nw * nh);
  const rng = createSeededRng(2026);

  // Mineral aggregate speckles on albedo + roughness
  for (let i = 0; i < 28000; i++) {
    const x = rng() * width;
    const y = rng() * height;
    const sz = rng() > 0.8 ? 2.5 : 1.5;
    const s = 48 + Math.floor(rng() * 44);
    ctx.fillStyle = `rgb(${s},${s + 2},${s + 4})`;
    ctx.fillRect(x, y, sz, sz);

    const rs = 185 + Math.floor(rng() * 58);
    rctx.fillStyle = `rgb(${rs},${rs},${rs})`;
    rctx.fillRect(x, y, sz, sz);
  }

  // Broad asphalt patchiness & repair overlays
  for (let i = 0; i < 16; i++) {
    const px = rng() * (width - 180) + 90;
    const py = rng() * height;
    const pw = 50 + rng() * 140;
    const ph = 40 + rng() * 180;
    ctx.fillStyle = rng() > 0.5 ? 'rgba(38,42,48,0.22)' : 'rgba(78,82,88,0.16)';
    ctx.fillRect(px, py, pw, ph);
    rctx.fillStyle = rng() > 0.5 ? 'rgb(192,192,192)' : 'rgb(232,232,232)';
    rctx.fillRect(px, py, pw, ph);
  }

  // Paved gravel-tinted shoulders (left/right edges)
  ctx.fillStyle = '#5a5750';
  ctx.fillRect(0, 0, 88, height);
  ctx.fillRect(width - 88, 0, 88, height);
  rctx.fillStyle = 'rgb(242,242,242)';
  rctx.fillRect(0, 0, 88, height);
  rctx.fillRect(width - 88, 0, 88, height);

  // Dusty laterite bleed on outermost shoulder edges
  const leftDust = ctx.createLinearGradient(0, 0, 52, 0);
  leftDust.addColorStop(0, 'rgba(132, 108, 84, 0.72)');
  leftDust.addColorStop(1, 'rgba(132, 108, 84, 0)');
  ctx.fillStyle = leftDust;
  ctx.fillRect(0, 0, 52, height);
  const rightDust = ctx.createLinearGradient(width, 0, width - 52, 0);
  rightDust.addColorStop(0, 'rgba(132, 108, 84, 0.72)');
  rightDust.addColorStop(1, 'rgba(132, 108, 84, 0)');
  ctx.fillStyle = rightDust;
  ctx.fillRect(width - 52, 0, 52, height);

  // Central concrete median plinth base
  ctx.fillStyle = '#686b6e';
  ctx.fillRect(width / 2 - 44, 0, 88, height);

  // Tire wear tracks & subtle oil strip along the 4 lanes
  const laneCenters = [196, 360, 664, 828];
  for (const cx of laneCenters) {
    for (const wheelOff of [-32, 32]) {
      const grad = ctx.createLinearGradient(cx + wheelOff - 24, 0, cx + wheelOff + 24, 0);
      grad.addColorStop(0, 'rgba(26,30,36,0)');
      grad.addColorStop(0.5, 'rgba(26,30,36,0.28)');
      grad.addColorStop(1, 'rgba(26,30,36,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(cx + wheelOff - 24, 0, 48, height);

      const rg = rctx.createLinearGradient(cx + wheelOff - 24, 0, cx + wheelOff + 24, 0);
      rg.addColorStop(0, 'rgba(128,128,128,0)');
      rg.addColorStop(0.5, 'rgba(128,128,128,0.68)');
      rg.addColorStop(1, 'rgba(128,128,128,0)');
      rctx.fillStyle = rg;
      rctx.fillRect(cx + wheelOff - 24, 0, 48, height);
    }
    // Faint dark oil center track
    const oil = ctx.createLinearGradient(cx - 12, 0, cx + 12, 0);
    oil.addColorStop(0, 'rgba(18,20,22,0)');
    oil.addColorStop(0.5, 'rgba(18,20,22,0.16)');
    oil.addColorStop(1, 'rgba(18,20,22,0)');
    ctx.fillStyle = oil;
    ctx.fillRect(cx - 12, 0, 24, height);
  }

  // Tarred construction cracks & longitudinal joint lines
  ctx.strokeStyle = 'rgba(22, 24, 28, 0.52)';
  ctx.lineWidth = 2.2;
  for (let c = 0; c < 6; c++) {
    ctx.beginPath();
    let cx = 110 + rng() * 320 + (c % 2) * 460;
    let cy = rng() * height;
    ctx.moveTo(cx, cy);
    for (let s = 0; s < 10; s++) {
      cx += (rng() - 0.5) * 26;
      cy += 18 + rng() * 22;
      ctx.lineTo(cx, cy);
    }
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(24,26,30,0.45)';
  ctx.fillRect(276, 0, 3, height);
  ctx.fillRect(745, 0, 3, height);

  // Outer continuous thermoplastic white shoulder edge lines (IRC standard)
  ctx.fillStyle = 'rgba(238, 240, 236, 0.94)';
  ctx.fillRect(92, 0, 12, height);
  ctx.fillRect(width - 104, 0, 12, height);

  // Inner yellow median edge lines (Indian NH standard)
  ctx.fillStyle = 'rgba(232, 174, 52, 0.92)';
  ctx.fillRect(width / 2 - 58, 0, 10, height);
  ctx.fillRect(width / 2 + 48, 0, 10, height);

  // Dashed lane dividers
  ctx.fillStyle = 'rgba(238, 240, 236, 0.92)';
  const dashCount = 4;
  const step = height / dashCount;
  for (let i = 0; i < dashCount; i++) {
    const y0 = i * step + 34;
    const hDash = step * 0.46;
    ctx.fillRect(273, y0, 10, hDash);
    ctx.fillRect(739, y0, 10, hDash);
    // Slightly smoother paint roughness
    rctx.fillStyle = 'rgb(112,112,112)';
    rctx.fillRect(273, y0, 10, hDash);
    rctx.fillRect(739, y0, 10, hDash);
  }
  rctx.fillStyle = 'rgb(112,112,112)';
  rctx.fillRect(92, 0, 12, height);
  rctx.fillRect(width - 104, 0, 12, height);
  rctx.fillRect(width / 2 - 58, 0, 10, height);
  rctx.fillRect(width / 2 + 48, 0, 10, height);

  // Build normal heightfield: coarse aggregate + longitudinal paving ruts + raised markings
  for (let y = 0; y < nh; y++) {
    for (let x = 0; x < nw; x++) {
      const u = x / nw;
      const v = y / nh;
      const grain = (hash2(x * 1.7, y * 1.7) - 0.5) * 0.34;
      const medium = (fbm2D(u * 28, v * 28, 3) - 0.5) * 0.25;
      // Tire rut depression along the 4 lanes
      let rut = 0;
      for (const lc of [0.191, 0.351, 0.648, 0.808]) {
        const d1 = Math.abs(u - (lc - 0.031));
        const d2 = Math.abs(u - (lc + 0.031));
        if (d1 < 0.024) rut -= (1 - d1 / 0.024) * 0.18;
        if (d2 < 0.024) rut -= (1 - d2 / 0.024) * 0.18;
      }
      // Subtle seam trough
      const seam = Math.abs(u - 0.27) < 0.004 || Math.abs(u - 0.73) < 0.004 ? -0.25 : 0;
      // Coarse gravel bump on outer shoulders
      const shoulder = u < 0.085 || u > 0.915 ? (hash2(x * 0.9, y * 0.9) - 0.5) * 0.48 : 0;
      // Raised thermoplastic paint lines
      const edgeLine =
        (u > 0.09 && u < 0.102) ||
        (u > 0.898 && u < 0.91) ||
        (u > 0.443 && u < 0.453) ||
        (u > 0.547 && u < 0.557)
          ? 0.26
          : 0;
      heights[y * nw + x] = grain + medium + rut + seam + shoulder + edgeLine;
    }
  }

  const map = new THREE.CanvasTexture(albedoCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.ClampToEdgeWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = Math.min(8, maxAnisotropy);
  map.needsUpdate = true;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.colorSpace = THREE.NoColorSpace;
  roughnessMap.wrapS = THREE.ClampToEdgeWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.anisotropy = Math.min(8, maxAnisotropy);
  roughnessMap.needsUpdate = true;

  const normalMap = heightToNormalTexture(
    heights,
    nw,
    nh,
    3.6,
    THREE.ClampToEdgeWrapping,
    THREE.RepeatWrapping,
    maxAnisotropy
  );

  return { map, normalMap, roughnessMap };
}

/**
 * Generates weathered cast-concrete Jersey barrier PBR maps with black/amber Indian NH curbing bands.
 */
export function createConcreteBarrierPBR(maxAnisotropy: number): {
  map: THREE.CanvasTexture;
  normalMap: THREE.DataTexture;
} {
  const w = 512;
  const h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#a0a4a7';
  ctx.fillRect(0, 0, w, h);

  const rng = createSeededRng(771);
  // Concrete mottling & rain streaks
  for (let i = 0; i < 160; i++) {
    const x = rng() * w;
    const y = rng() * h;
    const r = 6 + rng() * 20;
    const shade = 125 + Math.floor(rng() * 55);
    ctx.fillStyle = `rgba(${shade},${shade - 2},${shade - 5},0.18)`;
    ctx.fillRect(x, y, r, 6 + rng() * 34);
  }

  // Indian NH alternating black/yellow reflective curbing band along lower face
  const bandW = 64;
  for (let x = 0; x < w; x += bandW) {
    ctx.fillStyle = (x / bandW) % 2 === 0 ? '#dca428' : '#262a2e';
    ctx.fillRect(x, h * 0.62, bandW, h * 0.38);
  }

  // Road grime splash at bottom
  const grime = ctx.createLinearGradient(0, h, 0, h * 0.68);
  grime.addColorStop(0, 'rgba(42,38,34,0.68)');
  grime.addColorStop(1, 'rgba(42,38,34,0)');
  ctx.fillStyle = grime;
  ctx.fillRect(0, h * 0.68, w, h * 0.32);

  // Precast expansion joints
  ctx.fillStyle = 'rgba(32,36,40,0.65)';
  ctx.fillRect(0, 0, 4, h);
  ctx.fillRect(w / 2, 0, 4, h);

  const nw = 256;
  const nh = 64;
  const heights = new Float32Array(nw * nh);
  for (let y = 0; y < nh; y++) {
    for (let x = 0; x < nw; x++) {
      const joint = x < 3 || Math.abs(x - nw / 2) < 2 ? -0.8 : 0;
      const pit = (hash2(x * 1.3, y * 1.3) - 0.5) * 0.25;
      heights[y * nw + x] = joint + pit;
    }
  }

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.ClampToEdgeWrapping;
  map.anisotropy = Math.min(4, maxAnisotropy);

  const normalMap = heightToNormalTexture(
    heights,
    nw,
    nh,
    2.4,
    THREE.RepeatWrapping,
    THREE.ClampToEdgeWrapping,
    maxAnisotropy
  );

  return { map, normalMap };
}

/**
 * Generates South Indian semi-rural terrain PBR maps (muted olive paddy plots, dry golden scrub,
 * red-ochre Tamil Nadu laterite soil patches, dusty rural field tracks) — zero synthetic grids.
 */
export function createTerrainPBR(maxAnisotropy: number): {
  map: THREE.CanvasTexture;
  normalMap: THREE.DataTexture;
} {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#5c6648';
  ctx.fillRect(0, 0, size, size);

  const rng = createSeededRng(31415);
  // Natural agricultural field parcels (irregular rectangles + organic soil variation)
  for (let i = 0; i < 190; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const w = 22 + rng() * 68;
    const h = 18 + rng() * 58;
    const pick = rng();
    ctx.fillStyle =
      pick > 0.72
        ? 'rgba(84, 98, 60, 0.56)' // olive-green crop plot
        : pick > 0.44
          ? 'rgba(128, 102, 74, 0.48)' // warm Tamil Nadu red-ochre soil
          : pick > 0.22
            ? 'rgba(116, 114, 78, 0.44)' // dry seasonal scrub
            : 'rgba(62, 76, 48, 0.52)'; // deeper shaded brush
    ctx.fillRect(x, y, w, h);
    // Faint mud bund border between agricultural fields
    ctx.strokeStyle = 'rgba(98, 86, 62, 0.28)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(x, y, w, h);
  }

  // Fine organic soil grain speckles
  for (let i = 0; i < 14000; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const dark = rng() > 0.5;
    ctx.fillStyle = dark ? 'rgba(38,44,28,0.22)' : 'rgba(154,132,96,0.18)';
    ctx.fillRect(x, y, 2, 2);
  }

  const nw = 256;
  const nh = 256;
  const heights = new Float32Array(nw * nh);
  for (let y = 0; y < nh; y++) {
    for (let x = 0; x < nw; x++) {
      heights[y * nw + x] = fbm2D(x * 0.08, y * 0.08, 3) * 0.65 + (hash2(x, y) - 0.5) * 0.18;
    }
  }

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(36, 36);
  map.anisotropy = Math.min(4, maxAnisotropy);

  const normalMap = heightToNormalTexture(
    heights,
    nw,
    nh,
    2.2,
    THREE.RepeatWrapping,
    THREE.RepeatWrapping,
    maxAnisotropy
  );
  normalMap.repeat.set(36, 36);

  return { map, normalMap };
}

/**
 * Generates realistic Tamil Nadu highway-side building facade textures (commercial shutter strip,
 * residential concrete plaster, institutional block) with paired normalMap and roughnessMap.
 */
export interface FacadePBR {
  map: THREE.CanvasTexture;
  normalMap: THREE.DataTexture;
  roughnessMap: THREE.CanvasTexture;
}

export function createBuildingFacadePBRSet(maxAnisotropy: number): {
  commercial: FacadePBR;
  residential: FacadePBR;
  institutional: FacadePBR;
} {
  const build = (
    wallHex: string,
    trimHex: string,
    accentHex: string,
    kind: 'commercial' | 'residential' | 'institutional',
    seed: number
  ): FacadePBR => {
    const w = 256;
    const h = 256;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d')!;

    const rc = document.createElement('canvas');
    rc.width = w;
    rc.height = h;
    const rctx = rc.getContext('2d')!;

    const rng = createSeededRng(seed);
    ctx.fillStyle = wallHex;
    ctx.fillRect(0, 0, w, h);
    rctx.fillStyle = 'rgb(218,218,218)';
    rctx.fillRect(0, 0, w, h);

    // Subtle plaster weathering mottling
    for (let i = 0; i < 420; i++) {
      const shade = rng() > 0.5 ? 'rgba(255,255,255,0.045)' : 'rgba(28,32,36,0.065)';
      ctx.fillStyle = shade;
      ctx.fillRect(rng() * w, rng() * h, 10 + rng() * 24, 8 + rng() * 22);
    }

    const nw = 128;
    const nh = 128;
    const heights = new Float32Array(nw * nh);

    const floors = 4;
    const cols = 4;
    const floorH = h / floors;
    const colW = w / cols;

    for (let r = 0; r < floors; r++) {
      const y0 = r * floorH;
      // Horizontal floor slab / concrete cornice band
      ctx.fillStyle = trimHex;
      ctx.fillRect(0, y0, w, 6);
      // Rain drip line beneath cornice
      ctx.fillStyle = 'rgba(24,28,32,0.22)';
      ctx.fillRect(0, y0 + 6, w, 3);

      for (let col = 0; col < cols; col++) {
        const x0 = col * colW;
        if (kind === 'commercial' && r === floors - 1) {
          // Ground floor rolling metal shop shutters + colored fascia signboard
          ctx.fillStyle = accentHex;
          ctx.fillRect(x0 + 4, y0 + 7, colW - 8, 12);
          ctx.fillStyle = '#4e5862';
          ctx.fillRect(x0 + 6, y0 + 21, colW - 12, floorH - 23);
          for (let slat = y0 + 24; slat < y0 + floorH - 2; slat += 5) {
            ctx.fillStyle = 'rgba(26,30,36,0.45)';
            ctx.fillRect(x0 + 6, slat, colW - 12, 2);
          }
          rctx.fillStyle = 'rgb(145,145,145)';
          rctx.fillRect(x0 + 6, y0 + 21, colW - 12, floorH - 23);
        } else {
          // Sun-shade concrete chajja lintel above window
          ctx.fillStyle = trimHex;
          ctx.fillRect(x0 + 10, y0 + 14, colW - 20, 5);
          // Recessed glazed window with sky reflection gradient
          const wx = x0 + 13;
          const wy = y0 + 19;
          const ww = colW - 26;
          const wh = floorH - 34;
          const wGrad = ctx.createLinearGradient(wx, wy, wx + ww, wy + wh);
          if (rng() > 0.78) {
            wGrad.addColorStop(0, '#44586c');
            wGrad.addColorStop(1, '#263442');
          } else {
            wGrad.addColorStop(0, '#2a3d50');
            wGrad.addColorStop(0.55, '#192633');
            wGrad.addColorStop(1, '#121b24');
          }
          ctx.fillStyle = wGrad;
          ctx.fillRect(wx, wy, ww, wh);
          // Window mullions
          ctx.fillStyle = trimHex;
          ctx.fillRect(wx + ww / 2 - 1, wy, 2, wh);
          ctx.fillRect(wx, wy + wh * 0.55, ww, 2);
          // Glass is glossy!
          rctx.fillStyle = 'rgb(34,34,34)';
          rctx.fillRect(wx, wy, ww, wh);
        }
      }
    }

    // Build matching normal heightfield (windows recessed, lintels/slabs protruding)
    for (let y = 0; y < nh; y++) {
      const fy = y % (nh / floors);
      for (let x = 0; x < nw; x++) {
        const fx = x % (nw / cols);
        let hv = (hash2(x * 1.1, y * 1.1) - 0.5) * 0.08;
        if (fy < 3) hv += 0.35; // floor slab ledge
        else if (fy >= 7 && fy < 10 && fx >= 5 && fx < nw / cols - 5) hv += 0.45; // sun-shade chajja
        else if (fy >= 10 && fy < nh / floors - 8 && fx >= 6 && fx < nw / cols - 6) hv -= 0.42; // window recess
        heights[y * nw + x] = hv;
      }
    }

    const map = new THREE.CanvasTexture(c);
    map.colorSpace = THREE.SRGBColorSpace;
    map.wrapS = THREE.RepeatWrapping;
    map.wrapT = THREE.RepeatWrapping;
    map.anisotropy = Math.min(4, maxAnisotropy);

    const roughnessMap = new THREE.CanvasTexture(rc);
    roughnessMap.colorSpace = THREE.NoColorSpace;
    roughnessMap.wrapS = THREE.RepeatWrapping;
    roughnessMap.wrapT = THREE.RepeatWrapping;
    roughnessMap.anisotropy = Math.min(4, maxAnisotropy);

    const normalMap = heightToNormalTexture(
      heights,
      nw,
      nh,
      2.6,
      THREE.RepeatWrapping,
      THREE.RepeatWrapping,
      maxAnisotropy
    );

    return { map, normalMap, roughnessMap };
  };

  return {
    commercial: build('#b8b0a0', '#8d8678', '#2f5d7c', 'commercial', 101),
    residential: build('#c2b59e', '#928876', '#7c533c', 'residential', 202),
    institutional: build('#b8c1c8', '#7d8a96', '#335d82', 'institutional', 303),
  };
}

/**
 * Generates an authentic IRC green/white overhead National Highway gantry direction signboard.
 */
export function createGantrySignTexture(
  locality: string,
  kmLabel: string,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const w = 512;
  const h = 160;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#0e6042';
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = '#eef2f5';
  ctx.lineWidth = 6;
  ctx.strokeRect(8, 8, w - 16, h - 16);

  // Left NH 32 shield
  ctx.fillStyle = '#f2c14e';
  ctx.fillRect(26, 30, 82, 54);
  ctx.strokeStyle = '#14201a';
  ctx.lineWidth = 3;
  ctx.strokeRect(26, 30, 82, 54);
  ctx.fillStyle = '#14201a';
  ctx.font = '700 22px "IBM Plex Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('NH 32', 67, 65);

  ctx.fillStyle = '#eef2f5';
  ctx.font = '600 18px "IBM Plex Mono", monospace';
  ctx.fillText(kmLabel, 67, 118);

  // Destinations
  ctx.textAlign = 'left';
  ctx.font = '700 28px "IBM Plex Sans", sans-serif';
  ctx.fillText(locality.slice(0, 20), 132, 62);
  ctx.font = '500 20px "IBM Plex Sans", sans-serif';
  ctx.fillStyle = '#dbe7e1';
  ctx.fillText('↑ Chengalpattu   |   Tindivanam ↓', 132, 102);
  ctx.font = '500 15px "IBM Plex Mono", monospace';
  ctx.fillStyle = '#b9d4c7';
  ctx.fillText('4-LANE DIVIDED CARRIAGEWAY · IRC STD', 132, 130);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, maxAnisotropy);
  return tex;
}

/**
 * Generates an Indian NH highway milestone face texture (yellow cap + white shaft).
 */
export function createMilestoneTexture(kmValue: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 192;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#e5e8eb';
  ctx.fillRect(0, 0, 128, 192);
  ctx.fillStyle = '#d9a429';
  ctx.fillRect(0, 0, 128, 62);
  ctx.fillStyle = '#1f262c';
  ctx.font = '700 28px "IBM Plex Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('NH 32', 64, 42);
  ctx.font = '700 40px "IBM Plex Mono", monospace';
  ctx.fillText(kmValue, 64, 128);
  ctx.font = '600 18px "IBM Plex Sans", sans-serif';
  ctx.fillText('KM', 64, 158);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Soft radial ground contact shadow texture for vehicles and roadside props.
 */
export function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 8, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(10, 12, 14, 0.62)');
  grad.addColorStop(0.62, 'rgba(10, 12, 14, 0.28)');
  grad.addColorStop(1, 'rgba(10, 12, 14, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Builds a swept 2D cross-section profile along a CatmullRomCurve3.
 * Used for realistic crowned road decks, sloped embankments, Jersey concrete barriers,
 * and corrugated W-beam steel guardrails!
 */
export function buildSweptProfileGeometry(
  curve: THREE.CatmullRomCurve3,
  profile: Array<{ x: number; y: number; u: number }>,
  steps: number,
  tStart = 0,
  tEnd = 1,
  vRepeatLenMeters = 22
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const up = new THREE.Vector3(0, 1, 0);
  const p = new THREE.Vector3();
  const tan = new THREE.Vector3();
  const right = new THREE.Vector3();

  const totalLen = curve.getLength();
  const pCount = profile.length;

  for (let i = 0; i <= steps; i++) {
    const t = Math.max(0, Math.min(1, tStart + (tEnd - tStart) * (i / steps)));
    curve.getPointAt(t, p);
    curve.getTangentAt(t, tan).setY(0).normalize();
    right.crossVectors(tan, up).normalize();
    const vCoord = (t * totalLen) / vRepeatLenMeters;

    for (let j = 0; j < pCount; j++) {
      const pt = profile[j];
      positions.push(
        p.x + right.x * pt.x,
        p.y + pt.y,
        p.z + right.z * pt.x
      );
      uvs.push(pt.u, vCoord);
    }

    if (i < steps) {
      for (let j = 0; j < pCount - 1; j++) {
        const a = i * pCount + j;
        const b = a + 1;
        const c = (i + 1) * pCount + j;
        const d = c + 1;
        indices.push(a, b, c, b, d, c);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Generates a realistic curved flat road ribbon (or shoulder overlay) with tangent-ready UVs.
 */
export function buildRoadRibbonGeometry(
  curve: THREE.CatmullRomCurve3,
  halfWidth: number,
  segments: number,
  yOffset: number
): THREE.BufferGeometry {
  return buildSweptProfileGeometry(
    curve,
    [
      { x: -halfWidth, y: yOffset, u: 0 },
      { x: -halfWidth * 0.45, y: yOffset + 0.06, u: 0.275 },
      { x: 0, y: yOffset + 0.09, u: 0.5 },
      { x: halfWidth * 0.45, y: yOffset + 0.06, u: 0.725 },
      { x: halfWidth, y: yOffset, u: 1 },
    ],
    segments,
    0,
    1,
    22
  );
}

/**
 * Generates a narrow raised strip offset laterally along the curve (for risk bands & curb edges).
 */
export function buildOffsetStripGeometry(
  curve: THREE.CatmullRomCurve3,
  lateralOffset: number,
  width: number,
  height: number,
  tStart: number,
  tEnd: number,
  steps: number,
  yBase: number,
  uvRepeatLen = 10
): THREE.BufferGeometry {
  const hw = width / 2;
  return buildSweptProfileGeometry(
    curve,
    [
      { x: lateralOffset - hw, y: yBase, u: 0 },
      { x: lateralOffset - hw * 0.92, y: yBase + height, u: 0.25 },
      { x: lateralOffset + hw * 0.92, y: yBase + height, u: 0.75 },
      { x: lateralOffset + hw, y: yBase, u: 1 },
    ],
    steps,
    tStart,
    tEnd,
    uvRepeatLen
  );
}

/**
 * Generates a sculpted broad neem / rain-tree canopy geometry (merged displaced organic lobes)
 * so instanced shade trees never look like spheres or single dodecahedrons.
 */
export function createNeemCanopyGeometry(): THREE.BufferGeometry {
  const parts: Array<{ pos: [number, number, number]; rx: number; ry: number; rz: number }> = [
    { pos: [0, 0.35, 0], rx: 2.35, ry: 1.55, rz: 2.2 },
    { pos: [-1.45, -0.05, 0.65], rx: 1.45, ry: 1.08, rz: 1.4 },
    { pos: [1.5, -0.1, -0.45], rx: 1.55, ry: 1.12, rz: 1.45 },
    { pos: [0.35, 0.05, 1.35], rx: 1.35, ry: 0.98, rz: 1.25 },
    { pos: [-0.3, 0.88, -0.65], rx: 1.3, ry: 0.95, rz: 1.2 },
  ];
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];
  let vertOffset = 0;

  for (const lobe of parts) {
    const g = new THREE.IcosahedronGeometry(1, 1);
    const posAttr = g.attributes.position;
    for (let i = 0; i < posAttr.count; i++) {
      const vx = posAttr.getX(i);
      const vy = posAttr.getY(i);
      const vz = posAttr.getZ(i);
      const bump = 0.88 + noise2D(vx * 2.1 + lobe.pos[0], vz * 2.1 + lobe.pos[2]) * 0.28;
      positions.push(
        lobe.pos[0] + vx * lobe.rx * bump,
        lobe.pos[1] + vy * lobe.ry * bump,
        lobe.pos[2] + vz * lobe.rz * bump
      );
    }
    g.computeVertexNormals();
    const nAttr = g.attributes.normal;
    for (let i = 0; i < nAttr.count; i++) {
      normals.push(nAttr.getX(i), nAttr.getY(i), nAttr.getZ(i));
    }
    const idx = g.index;
    if (idx) {
      for (let i = 0; i < idx.count; i++) indices.push(idx.getX(i) + vertOffset);
    } else {
      for (let i = 0; i < posAttr.count; i++) indices.push(i + vertOffset);
    }
    vertOffset += posAttr.count;
    g.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  merged.setIndex(indices);
  merged.computeBoundingSphere();
  return merged;
}

/**
 * Generates an iconic South Indian coconut / palmyra palm crown of 7 arched drooping fronds.
 */
export function createPalmCrownGeometry(): THREE.BufferGeometry {
  const frondCount = 7;
  const segs = 7;
  const positions: number[] = [];
  const indices: number[] = [];
  let vOff = 0;

  for (let f = 0; f < frondCount; f++) {
    const yaw = (f / frondCount) * Math.PI * 2 + (f % 2) * 0.14;
    const droop = 1.05 + (f % 3) * 0.22;
    const len = 3.1 + (f % 2) * 0.35;
    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);

    for (let s = 0; s <= segs; s++) {
      const t = s / segs;
      const dist = t * len;
      const archY = Math.sin(t * Math.PI * 0.72) * 0.95 - t * t * droop * 1.1;
      const halfW = Math.sin(Math.pow(t, 0.7) * Math.PI) * 0.42 + 0.04;
      const spineDrop = halfW * 0.35;

      // 3 verts per cross section: left edge, center spine, right edge
      const px = dist * sinY;
      const pz = dist * cosY;
      const rx = cosY;
      const rz = -sinY;

      positions.push(
        px - rx * halfW, archY - spineDrop, pz - rz * halfW,
        px, archY + 0.06, pz,
        px + rx * halfW, archY - spineDrop, pz + rz * halfW
      );
      if (s < segs) {
        const a = vOff + s * 3;
        const b = a + 3;
        indices.push(a, b, a + 1, a + 1, b, b + 1);
        indices.push(a + 1, b + 1, a + 2, a + 2, b + 1, b + 2);
      }
    }
    vOff += (segs + 1) * 3;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Generates a curved tapering palm trunk geometry (grounded at y = 0).
 */
export function createCurvedPalmTrunkGeometry(): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0.32, 2.8, 0.12),
    new THREE.Vector3(0.68, 5.8, -0.1),
    new THREE.Vector3(0.95, 8.6, 0.05),
  ]);
  const geo = new THREE.TubeGeometry(curve, 12, 0.24, 7, false);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const t = Math.max(0, Math.min(1, y / 8.6));
    const center = curve.getPointAt(t);
    const taper = 1.18 - t * 0.56;
    pos.setX(i, center.x + (pos.getX(i) - center.x) * taper);
    pos.setZ(i, center.z + (pos.getZ(i) - center.z) * taper);
  }
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Builds an extruded, beveled car/SUV/bus/truck side profile centered on X=0 pointing +Z.
 */
function buildBeveledSideProfile(
  points: Array<[number, number]>,
  width: number,
  bevelSize = 0.06
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) {
    shape.lineTo(points[i][0], points[i][1]);
  }
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: width - bevelSize * 2,
    bevelEnabled: true,
    bevelThickness: bevelSize,
    bevelSize,
    bevelSegments: 2,
    curveSegments: 6,
  });
  // Shape XY is (Z, Y); extrude is along +Z -> rotate Y +90 deg so shape +X aligns to +Z
  geo.translate(0, 0, -(width - bevelSize * 2) / 2);
  geo.rotateY(-Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

export type VehicleKind = 'car' | 'suv' | 'bus' | 'truck' | 'bike';

export interface SharedVehicleAssets {
  geometries: THREE.BufferGeometry[];
  materials: THREE.Material[];
  carBodyGeo: THREE.BufferGeometry;
  carGlassGeo: THREE.BufferGeometry;
  suvBodyGeo: THREE.BufferGeometry;
  suvGlassGeo: THREE.BufferGeometry;
  busBodyGeo: THREE.BufferGeometry;
  busGlassGeo: THREE.BufferGeometry;
  truckCabGeo: THREE.BufferGeometry;
  truckCargoGeo: THREE.BufferGeometry;
  wheelTireCarGeo: THREE.BufferGeometry;
  wheelRimCarGeo: THREE.BufferGeometry;
  wheelTireHeavyGeo: THREE.BufferGeometry;
  wheelRimHeavyGeo: THREE.BufferGeometry;
  trimMat: THREE.MeshStandardMaterial;
  glassMat: THREE.MeshPhysicalMaterial;
  rimMat: THREE.MeshStandardMaterial;
  tireMat: THREE.MeshStandardMaterial;
  chromeMat: THREE.MeshStandardMaterial;
  headMat: THREE.MeshBasicMaterial;
  tailMat: THREE.MeshBasicMaterial;
  amberMat: THREE.MeshBasicMaterial;
  plateMat: THREE.MeshStandardMaterial;
  safetyTapeYellowMat: THREE.MeshBasicMaterial;
  safetyTapeRedMat: THREE.MeshBasicMaterial;
  shadowMat: THREE.MeshBasicMaterial;
}

export function createSharedVehicleAssets(shadowTex: THREE.Texture): SharedVehicleAssets {
  // Aerodynamic sedan body profile (Z forward, Y up)
  const carBodyGeo = buildBeveledSideProfile(
    [
      [-2.15, 0.34],
      [-2.08, 0.88],
      [-1.42, 0.96],
      [-0.78, 1.42],
      [0.42, 1.42],
      [1.08, 0.94],
      [2.04, 0.84],
      [2.18, 0.62],
      [2.12, 0.32],
    ],
    1.84,
    0.065
  );
  const carGlassGeo = buildBeveledSideProfile(
    [
      [-1.28, 0.98],
      [-0.76, 1.38],
      [0.36, 1.38],
      [0.98, 0.96],
    ],
    1.62,
    0.02
  );

  // SUV / MPV body profile (common Innova / Creta shape on NH 32)
  const suvBodyGeo = buildBeveledSideProfile(
    [
      [-2.24, 0.42],
      [-2.18, 1.66],
      [-0.95, 1.72],
      [0.62, 1.7],
      [1.22, 1.12],
      [2.12, 1.02],
      [2.24, 0.72],
      [2.18, 0.42],
    ],
    1.94,
    0.07
  );
  const suvGlassGeo = buildBeveledSideProfile(
    [
      [-2.02, 1.14],
      [-1.98, 1.6],
      [0.54, 1.6],
      [1.14, 1.12],
    ],
    1.76,
    0.02
  );

  // Intercity AC bus coach profile (sloped windshield, sculpted roof fascia)
  const busBodyGeo = buildBeveledSideProfile(
    [
      [-5.25, 0.48],
      [-5.25, 3.02],
      [-4.95, 3.16],
      [4.75, 3.16],
      [5.18, 2.75],
      [5.28, 1.25],
      [5.22, 0.48],
    ],
    2.5,
    0.08
  );
  const busGlassGeo = buildBeveledSideProfile(
    [
      [-4.88, 1.78],
      [-4.88, 2.72],
      [4.62, 2.72],
      [5.08, 2.52],
      [5.12, 1.78],
    ],
    2.54,
    0.015
  );

  // Indian highway forward-control truck cab profile
  const truckCabGeo = buildBeveledSideProfile(
    [
      [1.6, 0.6],
      [1.6, 2.68],
      [3.38, 2.68],
      [3.92, 2.02],
      [4.05, 0.95],
      [3.95, 0.58],
    ],
    2.36,
    0.06
  );
  const truckCargoGeo = new THREE.BoxGeometry(2.48, 2.65, 6.75);

  const wheelTireCarGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.22, 14).rotateZ(Math.PI / 2);
  const wheelRimCarGeo = new THREE.CylinderGeometry(0.19, 0.19, 0.235, 8).rotateZ(Math.PI / 2);
  const wheelTireHeavyGeo = new THREE.CylinderGeometry(0.47, 0.47, 0.3, 14).rotateZ(Math.PI / 2);
  const wheelRimHeavyGeo = new THREE.CylinderGeometry(0.26, 0.26, 0.315, 8).rotateZ(Math.PI / 2);

  const trimMat = new THREE.MeshStandardMaterial({ color: 0x22282e, roughness: 0.78, metalness: 0.18 });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x162432,
    roughness: 0.08,
    metalness: 0.72,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
  });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0xc2cad2, roughness: 0.28, metalness: 0.85 });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x171a1d, roughness: 0.92, metalness: 0.05 });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xd9e0e7, roughness: 0.18, metalness: 0.92 });
  const headMat = new THREE.MeshBasicMaterial({ color: 0xfff3d0 });
  const tailMat = new THREE.MeshBasicMaterial({ color: 0xd93838 });
  const amberMat = new THREE.MeshBasicMaterial({ color: 0xe6a130 });
  const plateMat = new THREE.MeshStandardMaterial({ color: 0xeef1f3, roughness: 0.45, metalness: 0.1 });
  const safetyTapeYellowMat = new THREE.MeshBasicMaterial({ color: 0xf4c430 });
  const safetyTapeRedMat = new THREE.MeshBasicMaterial({ color: 0xd63636 });
  const shadowMat = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    depthWrite: false,
  });

  return {
    geometries: [
      carBodyGeo,
      carGlassGeo,
      suvBodyGeo,
      suvGlassGeo,
      busBodyGeo,
      busGlassGeo,
      truckCabGeo,
      truckCargoGeo,
      wheelTireCarGeo,
      wheelRimCarGeo,
      wheelTireHeavyGeo,
      wheelRimHeavyGeo,
    ],
    materials: [
      trimMat,
      glassMat,
      rimMat,
      tireMat,
      chromeMat,
      headMat,
      tailMat,
      amberMat,
      plateMat,
      safetyTapeYellowMat,
      safetyTapeRedMat,
      shadowMat,
    ],
    carBodyGeo,
    carGlassGeo,
    suvBodyGeo,
    suvGlassGeo,
    busBodyGeo,
    busGlassGeo,
    truckCabGeo,
    truckCargoGeo,
    wheelTireCarGeo,
    wheelRimCarGeo,
    wheelTireHeavyGeo,
    wheelRimHeavyGeo,
    trimMat,
    glassMat,
    rimMat,
    tireMat,
    chromeMat,
    headMat,
    tailMat,
    amberMat,
    plateMat,
    safetyTapeYellowMat,
    safetyTapeRedMat,
    shadowMat,
  };
}

export interface VehicleInstance {
  group: THREE.Group;
  wheels: THREE.Object3D[];
  wheelRadius: number;
}

/**
 * Assembles a multi-part clearcoated vehicle using shared geometries/materials for low Iris Xe overhead.
 */
export function buildVehicleInstance(
  kind: VehicleKind,
  bodyColor: number,
  shared: SharedVehicleAssets,
  extraGeos: THREE.BufferGeometry[],
  extraMats: THREE.Material[],
  castShadow: boolean
): VehicleInstance {
  const group = new THREE.Group();
  const wheels: THREE.Object3D[] = [];

  const bodyMat = new THREE.MeshPhysicalMaterial({
    color: bodyColor,
    roughness: 0.34,
    metalness: 0.38,
    clearcoat: 0.85,
    clearcoatRoughness: 0.14,
  });
  extraMats.push(bodyMat);

  const attachWheel = (wx: number, wy: number, wz: number, heavy: boolean) => {
    const wPivot = new THREE.Group();
    wPivot.position.set(wx, wy, wz);
    const tire = new THREE.Mesh(heavy ? shared.wheelTireHeavyGeo : shared.wheelTireCarGeo, shared.tireMat);
    const rim = new THREE.Mesh(heavy ? shared.wheelRimHeavyGeo : shared.wheelRimCarGeo, shared.rimMat);
    wPivot.add(tire, rim);
    group.add(wPivot);
    wheels.push(wPivot);
  };

  if (kind === 'car' || kind === 'suv') {
    const isSuv = kind === 'suv';
    const shGeo = new THREE.PlaneGeometry(isSuv ? 2.95 : 2.8, isSuv ? 5.3 : 5.1);
    extraGeos.push(shGeo);
    const shadow = new THREE.Mesh(shGeo, shared.shadowMat);
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.025;
    group.add(shadow);

    const body = new THREE.Mesh(isSuv ? shared.suvBodyGeo : shared.carBodyGeo, bodyMat);
    body.castShadow = castShadow;
    body.receiveShadow = true;
    const glass = new THREE.Mesh(isSuv ? shared.suvGlassGeo : shared.carGlassGeo, shared.glassMat);
    group.add(body, glass);

    // Side mirrors, grille, bumpers, sill skirts, license plates & SUV roof rails
    const gGeo = new THREE.BoxGeometry(1.18, 0.24, 0.08);
    const mGeo = new THREE.BoxGeometry(0.18, 0.12, 0.14);
    const lGeo = new THREE.BoxGeometry(0.32, 0.11, 0.06);
    const pGeo = new THREE.BoxGeometry(0.52, 0.11, 0.04);
    const sillGeo = new THREE.BoxGeometry(0.08, 0.12, isSuv ? 2.18 : 2.02);
    extraGeos.push(gGeo, mGeo, lGeo, pGeo, sillGeo);

    const grille = new THREE.Mesh(gGeo, shared.trimMat);
    grille.position.set(0, isSuv ? 0.66 : 0.56, isSuv ? 2.26 : 2.2);
    const fPlate = new THREE.Mesh(pGeo, shared.plateMat);
    fPlate.position.set(0, isSuv ? 0.49 : 0.41, isSuv ? 2.28 : 2.22);
    const rPlate = new THREE.Mesh(pGeo, shared.plateMat);
    rPlate.position.set(0, isSuv ? 0.72 : 0.58, isSuv ? -2.29 : -2.19);
    group.add(grille, fPlate, rPlate);

    if (isSuv) {
      const railGeo = new THREE.BoxGeometry(0.07, 0.06, 2.35);
      extraGeos.push(railGeo);
      for (const sx of [-1, 1]) {
        const rr = new THREE.Mesh(railGeo, shared.chromeMat);
        rr.position.set(sx * 0.68, 1.78, -0.35);
        group.add(rr);
      }
    }

    for (const sx of [-1, 1]) {
      const mirror = new THREE.Mesh(mGeo, bodyMat);
      mirror.position.set(sx * (isSuv ? 1.05 : 0.99), isSuv ? 1.18 : 1.02, 0.55);
      group.add(mirror);

      const sill = new THREE.Mesh(sillGeo, shared.trimMat);
      sill.position.set(sx * (isSuv ? 0.98 : 0.93), isSuv ? 0.4 : 0.31, 0.02);
      group.add(sill);

      const hl = new THREE.Mesh(lGeo, shared.headMat);
      hl.position.set(sx * 0.64, isSuv ? 0.8 : 0.66, isSuv ? 2.22 : 2.16);
      group.add(hl);

      const tl = new THREE.Mesh(lGeo, shared.tailMat);
      tl.position.set(sx * 0.64, isSuv ? 0.98 : 0.72, isSuv ? -2.28 : -2.18);
      group.add(tl);
    }

    const zFront = isSuv ? 1.4 : 1.32;
    const zRear = isSuv ? -1.36 : -1.28;
    const wx = isSuv ? 0.95 : 0.91;
    attachWheel(-wx, 0.32, zFront, false);
    attachWheel(wx, 0.32, zFront, false);
    attachWheel(-wx, 0.32, zRear, false);
    attachWheel(wx, 0.32, zRear, false);
    return { group, wheels, wheelRadius: 0.32 };
  }

  if (kind === 'bus') {
    const shGeo = new THREE.PlaneGeometry(3.6, 11.8);
    extraGeos.push(shGeo);
    const shadow = new THREE.Mesh(shGeo, shared.shadowMat);
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.025;
    group.add(shadow);

    const body = new THREE.Mesh(shared.busBodyGeo, bodyMat);
    body.castShadow = castShadow;
    body.receiveShadow = true;
    const glass = new THREE.Mesh(shared.busGlassGeo, shared.glassMat);
    group.add(body, glass);

    // Roof AC pod & side livery belt
    const acGeo = new THREE.BoxGeometry(1.55, 0.32, 3.6);
    const beltGeo = new THREE.BoxGeometry(2.68, 0.16, 10.2);
    const lGeo = new THREE.BoxGeometry(0.42, 0.18, 0.08);
    extraGeos.push(acGeo, beltGeo, lGeo);
    const acMat = new THREE.MeshStandardMaterial({ color: 0xd0d6dc, roughness: 0.55, metalness: 0.25 });
    const beltMat = new THREE.MeshStandardMaterial({ color: 0xdce2e8, roughness: 0.45, metalness: 0.2 });
    extraMats.push(acMat, beltMat);

    const acPod = new THREE.Mesh(acGeo, acMat);
    acPod.position.set(0, 3.36, 0.4);
    const belt = new THREE.Mesh(beltGeo, beltMat);
    belt.position.set(0, 1.56, 0);
    group.add(acPod, belt);

    const flapGeo = new THREE.BoxGeometry(0.4, 0.34, 0.05);
    const tapeGeo = new THREE.BoxGeometry(2.35, 0.09, 0.05);
    const sideMarkerGeo = new THREE.BoxGeometry(0.05, 0.08, 0.22);
    const plateBusGeo = new THREE.BoxGeometry(0.68, 0.14, 0.05);
    extraGeos.push(flapGeo, tapeGeo, sideMarkerGeo, plateBusGeo);

    const rearTape = new THREE.Mesh(tapeGeo, shared.safetyTapeRedMat);
    rearTape.position.set(0, 0.72, -5.34);
    const fPlate = new THREE.Mesh(plateBusGeo, shared.plateMat);
    fPlate.position.set(0, 0.68, 5.31);
    const rPlate = new THREE.Mesh(plateBusGeo, shared.plateMat);
    rPlate.position.set(0, 0.9, -5.34);
    group.add(rearTape, fPlate, rPlate);

    for (const sx of [-1, 1]) {
      const hl = new THREE.Mesh(lGeo, shared.headMat);
      hl.position.set(sx * 0.88, 0.92, 5.31);
      const tl = new THREE.Mesh(lGeo, shared.tailMat);
      tl.position.set(sx * 0.92, 1.05, -5.33);
      const flap = new THREE.Mesh(flapGeo, shared.tireMat);
      flap.position.set(sx * 1.15, 0.32, -3.55);
      const sm = new THREE.Mesh(sideMarkerGeo, shared.amberMat);
      sm.position.set(sx * 1.32, 0.84, 0);
      group.add(hl, tl, flap, sm);
    }

    attachWheel(-1.28, 0.47, 3.25, true);
    attachWheel(1.28, 0.47, 3.25, true);
    attachWheel(-1.28, 0.47, -2.95, true);
    attachWheel(1.28, 0.47, -2.95, true);
    return { group, wheels, wheelRadius: 0.47 };
  }

  if (kind === 'truck') {
    const shGeo = new THREE.PlaneGeometry(3.6, 11.4);
    extraGeos.push(shGeo);
    const shadow = new THREE.Mesh(shGeo, shared.shadowMat);
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.025;
    group.add(shadow);

    const cab = new THREE.Mesh(shared.truckCabGeo, bodyMat);
    cab.castShadow = castShadow;
    cab.receiveShadow = true;
    group.add(cab);

    const cargoMat = new THREE.MeshStandardMaterial({
      color: 0x5c6874,
      roughness: 0.72,
      metalness: 0.34,
    });
    const ribMat = new THREE.MeshStandardMaterial({
      color: 0x454f59,
      roughness: 0.68,
      metalness: 0.42,
    });
    extraMats.push(cargoMat, ribMat);

    const cargo = new THREE.Mesh(shared.truckCargoGeo, cargoMat);
    cargo.position.set(0, 2.08, -1.9);
    cargo.castShadow = castShadow;
    cargo.receiveShadow = true;
    group.add(cargo);

    // Corrugated container ribs & steel chassis rail
    const railGeo = new THREE.BoxGeometry(1.9, 0.32, 9.0);
    const windGeo = new THREE.BoxGeometry(2.14, 0.76, 0.14);
    const grilleGeo = new THREE.BoxGeometry(1.88, 0.72, 0.12);
    const ribGeo = new THREE.BoxGeometry(2.54, 2.66, 0.14);
    const lGeo = new THREE.BoxGeometry(0.32, 0.16, 0.08);
    extraGeos.push(railGeo, windGeo, grilleGeo, ribGeo, lGeo);

    const rail = new THREE.Mesh(railGeo, shared.trimMat);
    rail.position.set(0, 0.62, -0.6);
    const windshield = new THREE.Mesh(windGeo, shared.glassMat);
    windshield.position.set(0, 2.15, 3.85);
    windshield.rotation.x = -0.35;
    const grille = new THREE.Mesh(grilleGeo, shared.chromeMat);
    grille.position.set(0, 1.08, 4.08);
    group.add(rail, windshield, grille);

    for (let z = -4.6; z <= 0.8; z += 1.35) {
      const rib = new THREE.Mesh(ribGeo, ribMat);
      rib.position.set(0, 2.08, z);
      group.add(rib);
    }

    // Authentic Indian NH reflective yellow/red rear safety tape, mudflaps & plates
    const tTapeGeo = new THREE.BoxGeometry(2.44, 0.14, 0.05);
    const tFlapGeo = new THREE.BoxGeometry(0.42, 0.38, 0.05);
    const tPlateGeo = new THREE.BoxGeometry(0.68, 0.14, 0.05);
    const tSideTapeGeo = new THREE.BoxGeometry(0.05, 0.09, 6.6);
    extraGeos.push(tTapeGeo, tFlapGeo, tPlateGeo, tSideTapeGeo);

    const tTapeY = new THREE.Mesh(tTapeGeo, shared.safetyTapeYellowMat);
    tTapeY.position.set(0, 1.04, -5.31);
    const tTapeR = new THREE.Mesh(tTapeGeo, shared.safetyTapeRedMat);
    tTapeR.position.set(0, 0.86, -5.31);
    const fPlate = new THREE.Mesh(tPlateGeo, shared.plateMat);
    fPlate.position.set(0, 0.72, 4.1);
    const rPlate = new THREE.Mesh(tPlateGeo, shared.plateMat);
    rPlate.position.set(0, 0.66, -5.31);
    group.add(tTapeY, tTapeR, fPlate, rPlate);

    for (const sx of [-1, 1]) {
      const hl = new THREE.Mesh(lGeo, shared.headMat);
      hl.position.set(sx * 0.82, 0.9, 4.1);
      const tl = new THREE.Mesh(lGeo, shared.tailMat);
      tl.position.set(sx * 0.82, 0.78, -5.3);
      const flap = new THREE.Mesh(tFlapGeo, shared.tireMat);
      flap.position.set(sx * 1.15, 0.34, -4.05);
      const sideTape = new THREE.Mesh(tSideTapeGeo, shared.safetyTapeYellowMat);
      sideTape.position.set(sx * 1.27, 0.86, -1.9);
      group.add(hl, tl, flap, sideTape);
    }

    for (const wz of [2.8, -1.65, -3.25]) {
      attachWheel(-1.26, 0.47, wz, true);
      attachWheel(1.26, 0.47, wz, true);
    }
    return { group, wheels, wheelRadius: 0.47 };
  }

  // Two-wheeler commuter motorcycle + rider
  const shGeo = new THREE.PlaneGeometry(1.15, 2.35);
  const frameGeo = new THREE.BoxGeometry(0.32, 0.46, 1.48);
  const tankGeo = new THREE.BoxGeometry(0.36, 0.28, 0.56);
  const riderGeo = new THREE.CapsuleGeometry(0.2, 0.52, 4, 8);
  const helmetGeo = new THREE.SphereGeometry(0.175, 10, 8);
  const wGeo = new THREE.CylinderGeometry(0.29, 0.29, 0.11, 12).rotateZ(Math.PI / 2);
  const hlGeo = new THREE.BoxGeometry(0.16, 0.11, 0.06);
  extraGeos.push(shGeo, frameGeo, tankGeo, riderGeo, helmetGeo, wGeo, hlGeo);

  const riderMat = new THREE.MeshStandardMaterial({ color: 0x33475b, roughness: 0.8, metalness: 0.06 });
  const helmetMat = new THREE.MeshPhysicalMaterial({ color: 0xd9e0e7, roughness: 0.24, metalness: 0.2, clearcoat: 0.8 });
  extraMats.push(riderMat, helmetMat);

  const shadow = new THREE.Mesh(shGeo, shared.shadowMat);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.025;
  const frame = new THREE.Mesh(frameGeo, shared.trimMat);
  frame.position.set(0, 0.56, 0);
  const tank = new THREE.Mesh(tankGeo, bodyMat);
  tank.position.set(0, 0.82, 0.22);
  const rider = new THREE.Mesh(riderGeo, riderMat);
  rider.position.set(0, 1.24, -0.08);
  rider.rotation.x = 0.18;
  const helmet = new THREE.Mesh(helmetGeo, helmetMat);
  helmet.position.set(0, 1.78, 0.04);
  const fw = new THREE.Mesh(wGeo, shared.tireMat);
  fw.position.set(0, 0.29, 0.66);
  const rw = new THREE.Mesh(wGeo, shared.tireMat);
  rw.position.set(0, 0.29, -0.66);
  const hl = new THREE.Mesh(hlGeo, shared.headMat);
  hl.position.set(0, 0.88, 0.82);
  const tl = new THREE.Mesh(hlGeo, shared.tailMat);
  tl.position.set(0, 0.72, -0.84);
  group.add(shadow, frame, tank, rider, helmet, fw, rw, hl, tl);
  wheels.push(fw, rw);
  return { group, wheels, wheelRadius: 0.29 };
}
