import { loadImageElement } from './canvasEngine';

export interface SegmentationResult {
  maskCanvas: HTMLCanvasElement;
  width: number;
  height: number;
}

/**
 * Edge-aware subject segmentation: builds a soft alpha mask separating a
 * probable foreground subject (high local contrast / detail) from a smooth
 * background, then feathers the edges for natural blending.
 */
export function segmentSubject(source: HTMLCanvasElement): SegmentationResult {
  const w = source.width;
  const h = source.height;
  const ctx = source.getContext('2d', { willReadFrequently: true })!;
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;

  // 1. Grayscale + border-distance weighting: pixels near the border are
  // likely background; pixels near center with high detail are subject.
  const gray = new Float32Array(w * h);
  for (let i = 0, p = 0; i < d.length; i += 4, p++) {
    gray[p] = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
  }

  // 2. Local detail (gradient magnitude) via simple 4-neighbour difference
  const detail = new Float32Array(w * h);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const p = y * w + x;
      const gx = Math.abs(gray[p + 1] - gray[p - 1]);
      const gy = Math.abs(gray[p + w] - gray[p - w]);
      detail[p] = gx + gy;
    }
  }

  // 3. Distance from image border (normalized), peak at center
  const borderDist = new Float32Array(w * h);
  const cx = w / 2;
  const cy = h / 2;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = (x - cx) / cx;
      const dy = (y - cy) / cy;
      borderDist[y * w + x] = 1 - Math.min(1, Math.sqrt(dx * dx + dy * dy));
    }
  }

  // 4. Combine into probability map
  const prob = new Float32Array(w * h);
  let maxDetail = 1;
  for (let p = 0; p < w * h; p++) if (detail[p] > maxDetail) maxDetail = detail[p];
  for (let p = 0; p < w * h; p++) {
    const dNorm = detail[p] / maxDetail;
    prob[p] = Math.min(1, (dNorm * 1.6 + borderDist[p] * 0.9) / 2.2);
  }

  // 5. Otsu-like threshold split
  const hist = new Array(256).fill(0);
  for (let p = 0; p < w * h; p++) hist[Math.min(255, (prob[p] * 255) | 0)]++;
  const total = w * h;
  let sum = 0;
  for (let i = 0; i < 256; i++) sum += i * hist[i];
  let sumB = 0;
  let wB = 0;
  let bestVar = -1;
  let threshold = 128;
  for (let t = 0; t < 256; t++) {
    wB += hist[t];
    if (wB === 0) continue;
    const wF = total - wB;
    if (wF === 0) break;
    sumB += t * hist[t];
    const mB = sumB / wB;
    const mF = (sum - sumB) / wF;
    const varBetween = wB * wF * (mB - mF) * (mB - mF);
    if (varBetween > bestVar) {
      bestVar = varBetween;
      threshold = t;
    }
  }

  // 6. Build soft alpha mask with feathering
  const maskCanvas = document.createElement('canvas');
  maskCanvas.width = w;
  maskCanvas.height = h;
  const mCtx = maskCanvas.getContext('2d')!;
  const maskImg = mCtx.createImageData(w, h);
  const md = maskImg.data;

  const feather = Math.max(2, Math.round(Math.min(w, h) * 0.01));
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const p = y * w + x;
      // Soft edge: sample threshold difference with a small neighborhood blur
      let acc = 0;
      let count = 0;
      for (let fy = -feather; fy <= feather; fy += 2) {
        const yy = y + fy;
        if (yy < 0 || yy >= h) continue;
        for (let fx = -feather; fx <= feather; fx += 2) {
          const xx = x + fx;
          if (xx < 0 || xx >= w) continue;
          acc += prob[yy * w + xx] > threshold / 255 ? 255 : 0;
          count++;
        }
      }
      const alpha = count > 0 ? acc / count : 0;
      md[p * 4] = 255;
      md[p * 4 + 1] = 255;
      md[p * 4 + 2] = 255;
      md[p * 4 + 3] = alpha;
    }
  }
  mCtx.putImageData(maskImg, 0, 0);
  return { maskCanvas, width: w, height: h };
}

/**
 * Analyze lighting/color of the background swatch so the subject layer can be
 * tinted to match: returns average color temp shift + brightness ratio.
 */
export interface LightingMatch {
  brightness: number; // ratio target/source
  rShift: number;
  bShift: number;
  gShift: number;
}

export function analyzeLighting(
  source: HTMLCanvasElement,
  backgroundCanvas: HTMLCanvasElement
): LightingMatch {
  const sample = (c: HTMLCanvasElement) => {
    const ctx = c.getContext('2d', { willReadFrequently: true })!;
    const small = document.createElement('canvas');
    small.width = 32;
    small.height = 32;
    small.getContext('2d')!.drawImage(c, 0, 0, 32, 32);
    const d = small.getContext('2d')!.getImageData(0, 0, 32, 32).data;
    let r = 0, g = 0, b = 0;
    const n = d.length / 4;
    for (let i = 0; i < d.length; i += 4) {
      r += d[i];
      g += d[i + 1];
      b += d[i + 2];
    }
    return { r: r / n, g: g / n, b: b / n };
  };

  const s = sample(source);
  const t = sample(backgroundCanvas);

  const sLum = 0.299 * s.r + 0.587 * s.g + 0.114 * s.b;
  const tLum = 0.299 * t.r + 0.587 * t.g + 0.114 * t.b;

  return {
    brightness: sLum > 1 ? Math.max(0.4, Math.min(1.6, tLum / sLum)) : 1,
    rShift: Math.max(-40, Math.min(40, (t.r - s.r) * 0.4)),
    gShift: Math.max(-40, Math.min(40, (t.g - s.g) * 0.4)),
    bShift: Math.max(-40, Math.min(40, (t.b - s.b) * 0.4)),
  };
}

/**
 * Full background replacement: segments the subject from source, composites
 * onto background with feathered edges and lighting-matched tinting.
 */
export async function replaceBackground(params: {
  sourceImageDataUrl: string;
  backgroundDataUrl: string;
  outputWidth: number;
  outputHeight: number;
  matchLighting: boolean;
  featherPx?: number;
}): Promise<string> {
  const srcImg = await loadImageElement(params.sourceImageDataUrl);
  const bgImg = await loadImageElement(params.backgroundDataUrl);

  const W = params.outputWidth;
  const H = params.outputHeight;

  // Stage 1: source at output size (cover)
  const srcCanvas = document.createElement('canvas');
  srcCanvas.width = W;
  srcCanvas.height = H;
  const sCtx = srcCanvas.getContext('2d', { willReadFrequently: true })!;
  const coverScale = Math.max(W / srcImg.naturalWidth, H / srcImg.naturalHeight);
  const dw = srcImg.naturalWidth * coverScale;
  const dh = srcImg.naturalHeight * coverScale;
  sCtx.drawImage(srcImg, (W - dw) / 2, (H - dh) / 2, dw, dh);

  // Stage 2: segment
  const seg = segmentSubject(srcCanvas);

  // Stage 3: background canvas (cover)
  const bgCanvas = document.createElement('canvas');
  bgCanvas.width = W;
  bgCanvas.height = H;
  const bCtx = bgCanvas.getContext('2d')!;
  const bgScale = Math.max(W / bgImg.naturalWidth, H / bgImg.naturalHeight);
  const bw = bgImg.naturalWidth * bgScale;
  const bh = bgImg.naturalHeight * bgScale;
  bCtx.drawImage(bgImg, (W - bw) / 2, (H - bh) / 2, bw, bh);

  // Stage 4: lighting match — tint subject pixels toward background ambience
  const match = params.matchLighting
    ? analyzeLighting(srcCanvas, bgCanvas)
    : { brightness: 1, rShift: 0, gShift: 0, bShift: 0 };

  // Stage 5: compose
  const out = document.createElement('canvas');
  out.width = W;
  out.height = H;
  const oCtx = out.getContext('2d')!;

  // Draw background
  oCtx.drawImage(bgCanvas, 0, 0);

  // Subject with mask applied via destination-in on scratch canvas
  const subjectScratch = document.createElement('canvas');
  subjectScratch.width = W;
  subjectScratch.height = H;
  const scCtx = subjectScratch.getContext('2d')!;
  scCtx.drawImage(srcCanvas, 0, 0);
  scCtx.globalCompositeOperation = 'destination-in';
  scCtx.drawImage(seg.maskCanvas, 0, 0);
  scCtx.globalCompositeOperation = 'source-over';

  // Lighting-match tint on the subject
  if (match.rShift !== 0 || match.gShift !== 0 || match.bShift !== 0 || match.brightness !== 1) {
    const sImg = scCtx.getImageData(0, 0, W, H);
    const sd = sImg.data;
    const mul = match.brightness;
    for (let i = 0; i < sd.length; i += 4) {
      if (sd[i + 3] === 0) continue;
      sd[i] = Math.max(0, Math.min(255, sd[i] * mul + match.rShift));
      sd[i + 1] = Math.max(0, Math.min(255, sd[i + 1] * mul + match.gShift));
      sd[i + 2] = Math.max(0, Math.min(255, sd[i + 2] * mul + match.bShift));
    }
    scCtx.putImageData(sImg, 0, 0);
  }

  // Contact shadow: soft dark ellipse under the subject's feet region
  oCtx.save();
  oCtx.globalAlpha = 0.3;
  oCtx.globalCompositeOperation = 'multiply';
  const shadowGrad = oCtx.createRadialGradient(
    W / 2, H * 0.92, 0, W / 2, H * 0.92, W * 0.4
  );
  shadowGrad.addColorStop(0, 'rgba(0,0,0,0.35)');
  shadowGrad.addColorStop(1, 'rgba(0,0,0,0)');
  oCtx.fillStyle = shadowGrad;
  oCtx.fillRect(0, 0, W, H);
  oCtx.restore();

  // Draw the masked subject
  oCtx.drawImage(subjectScratch, 0, 0);

  return out.toDataURL('image/jpeg', 0.92);
}
