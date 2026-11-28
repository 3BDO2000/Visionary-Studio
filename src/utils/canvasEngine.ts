import type {
  AdjustmentsState,
  AspectRatioOption,
  ResolutionOption,
  RetouchBrushMode,
  StudioLayer,
  TransformState,
} from '../types/studio';

export const DEFAULT_ADJUSTMENTS: AdjustmentsState = {
  exposure: 0,
  contrast: 0,
  highlights: 0,
  shadows: 0,
  whites: 0,
  blacks: 0,
  temperature: 0,
  tint: 0,
  saturation: 0,
  vibrance: 0,
  clarity: 0,
  structure: 0,
  noiseReduction: 0,
  vignette: 0,
  blur: 0,
  filterId: 'none',
  filterIntensity: 100,
};

export const DEFAULT_TRANSFORM: TransformState = {
  rotationDeg: 0,
  quarterTurns: 0,
  flipH: false,
  flipV: false,
  crop: { x: 0, y: 0, w: 1, h: 1 },
  aspectRatio: 'original',
};

const imageCache = new Map<string, HTMLImageElement>();

export function loadImageElement(src: string): Promise<HTMLImageElement> {
  const cached = imageCache.get(src);
  if (cached && cached.complete && cached.naturalWidth > 0) {
    return Promise.resolve(cached);
  }
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      imageCache.set(src, img);
      resolve(img);
    };
    img.onerror = () => reject(new Error('Failed to load image'));
    img.src = src;
  });
}

export function getAspectRatioNumber(
  ratio: AspectRatioOption,
  naturalW: number,
  naturalH: number
): number {
  switch (ratio) {
    case '1:1':
      return 1;
    case '3:4':
      return 3 / 4;
    case '4:3':
      return 4 / 3;
    case '9:16':
      return 9 / 16;
    case '16:9':
      return 16 / 9;
    case '4:5':
      return 4 / 5;
    case 'free':
      return naturalW > 0 && naturalH > 0 ? naturalW / naturalH : 3 / 4;
    default:
      return naturalW > 0 && naturalH > 0 ? naturalW / naturalH : 3 / 4;
  }
}

export function getExportDimensions(
  resolution: ResolutionOption | 'original',
  ratio: AspectRatioOption,
  baseW: number,
  baseH: number
): { width: number; height: number } {
  if (resolution === 'original') {
    return { width: Math.max(64, baseW), height: Math.max(64, baseH) };
  }
  const longEdge = resolution === '4K' ? 3840 : resolution === '2K' ? 2048 : 1024;
  const aspect = getAspectRatioNumber(ratio, baseW, baseH);
  if (aspect >= 1) {
    return {
      width: longEdge,
      height: Math.max(64, Math.round(longEdge / aspect)),
    };
  }
  return {
    width: Math.max(64, Math.round(longEdge * aspect)),
    height: longEdge,
  };
}

function getFilterPresetMatrix(filterId: string): {
  rMul: number;
  gMul: number;
  bMul: number;
  satMul: number;
  contrastAdd: number;
  warmth: number;
  matteLift: number;
  mono: boolean;
} {
  switch (filterId) {
    case 'portra':
      return { rMul: 1.04, gMul: 1.01, bMul: 0.95, satMul: 1.06, contrastAdd: 6, warmth: 10, matteLift: 6, mono: false };
    case 'velvia':
      return { rMul: 1.02, gMul: 1.02, bMul: 1.03, satMul: 1.32, contrastAdd: 16, warmth: 4, matteLift: 0, mono: false };
    case 'noir':
      return { rMul: 1, gMul: 1, bMul: 1, satMul: 0, contrastAdd: 24, warmth: 0, matteLift: 8, mono: true };
    case 'editorial':
      return { rMul: 0.99, gMul: 1.0, bMul: 1.02, satMul: 0.78, contrastAdd: 8, warmth: -4, matteLift: 10, mono: false };
    case 'tealOrange':
      return { rMul: 1.06, gMul: 0.98, bMul: 1.04, satMul: 1.15, contrastAdd: 18, warmth: 8, matteLift: 2, mono: false };
    case 'goldenHour':
      return { rMul: 1.08, gMul: 1.02, bMul: 0.88, satMul: 1.12, contrastAdd: 8, warmth: 20, matteLift: 4, mono: false };
    case 'matte':
      return { rMul: 1.0, gMul: 1.0, bMul: 0.98, satMul: 0.9, contrastAdd: -6, warmth: 4, matteLift: 18, mono: false };
    default:
      return { rMul: 1, gMul: 1, bMul: 1, satMul: 1, contrastAdd: 0, warmth: 0, matteLift: 0, mono: false };
  }
}

export async function renderCompositionToCanvas(
  canvas: HTMLCanvasElement,
  params: {
    layers: StudioLayer[];
    adjustments: AdjustmentsState;
    transform: TransformState;
    retouchOverlayDataUrl?: string;
    targetWidth?: number;
    targetHeight?: number;
    overrideAspectRatio?: AspectRatioOption;
    bypassAdjustments?: boolean;
  }
): Promise<{ width: number; height: number; histogram: { r: number[]; g: number[]; b: number[]; l: number[] } }> {
  const { layers, adjustments, transform, retouchOverlayDataUrl, bypassAdjustments } = params;
  const visibleLayers = layers.filter((l) => l.visible);

  // Determine base dimensions from primary visible layer
  let baseW = 1080;
  let baseH = 1440;
  const loadedImages = new Map<string, HTMLImageElement>();

  for (const layer of visibleLayers) {
    try {
      const img = await loadImageElement(layer.imageDataUrl);
      loadedImages.set(layer.id, img);
    } catch {
      // Skip broken layer gracefully
    }
  }

  const primaryLayer =
    visibleLayers.find((l) => l.kind === 'background' && loadedImages.has(l.id)) ||
    visibleLayers.find((l) => l.kind === 'subject' && loadedImages.has(l.id)) ||
    visibleLayers.find((l) => loadedImages.has(l.id));

  if (primaryLayer) {
    const primaryImg = loadedImages.get(primaryLayer.id)!;
    const rotated90 = transform.quarterTurns % 2 === 1;
    baseW = rotated90 ? primaryImg.naturalHeight : primaryImg.naturalWidth;
    baseH = rotated90 ? primaryImg.naturalWidth : primaryImg.naturalHeight;
  }

  const crop = transform.crop;
  const croppedW = Math.max(64, Math.round(baseW * crop.w));
  const croppedH = Math.max(64, Math.round(baseH * crop.h));

  const outW = params.targetWidth ?? croppedW;
  const outH = params.targetHeight ?? croppedH;

  canvas.width = outW;
  canvas.height = outH;

  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    return {
      width: outW,
      height: outH,
      histogram: { r: [], g: [], b: [], l: [] },
    };
  }

  ctx.clearRect(0, 0, outW, outH);

  // Offscreen uncropped stage
  const stage = document.createElement('canvas');
  stage.width = baseW;
  stage.height = baseH;
  const sCtx = stage.getContext('2d')!;

  // Draw layers bottom-to-top (background first, then subject, then overlays)
  const ordered = [...visibleLayers].sort((a, b) => {
    const rank = (k: StudioLayer['kind']) => (k === 'background' ? 0 : k === 'subject' ? 1 : 2);
    return rank(a.kind) - rank(b.kind);
  });

  const layerScratch = document.createElement('canvas');
  layerScratch.width = baseW;
  layerScratch.height = baseH;
  const lsCtx = layerScratch.getContext('2d')!;

  for (const layer of ordered) {
    const img = loadedImages.get(layer.id);
    if (!img) continue;

    lsCtx.clearRect(0, 0, baseW, baseH);
    lsCtx.save();
    lsCtx.translate(baseW / 2 + layer.offsetX * baseW, baseH / 2 + layer.offsetY * baseH);
    const totalAngle = ((transform.quarterTurns * 90 + transform.rotationDeg) * Math.PI) / 180;
    lsCtx.rotate(totalAngle);
    lsCtx.scale(
      (transform.flipH ? -1 : 1) * layer.scale,
      (transform.flipV ? -1 : 1) * layer.scale
    );

    const coverScale =
      layer.kind === 'background'
        ? Math.max(baseW / img.naturalWidth, baseH / img.naturalHeight)
        : Math.min(baseW / img.naturalWidth, baseH / img.naturalHeight);
    const drawW = img.naturalWidth * coverScale;
    const drawH = img.naturalHeight * coverScale;
    lsCtx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
    lsCtx.restore();

    if (layer.maskDataUrl) {
      try {
        const maskImg = await loadImageElement(layer.maskDataUrl);
        lsCtx.save();
        lsCtx.globalCompositeOperation = 'destination-out';
        lsCtx.drawImage(maskImg, 0, 0, baseW, baseH);
        lsCtx.restore();
      } catch {
        // Ignore invalid mask
      }
    }

    sCtx.save();
    sCtx.globalAlpha = layer.opacity;
    sCtx.globalCompositeOperation = layer.blendMode;
    sCtx.drawImage(layerScratch, 0, 0);
    sCtx.restore();
  }

  // Draw baked retouch layer if present and not bypassing
  if (retouchOverlayDataUrl && !bypassAdjustments) {
    try {
      const retouchImg = await loadImageElement(retouchOverlayDataUrl);
      sCtx.drawImage(retouchImg, 0, 0, baseW, baseH);
    } catch {
      // ignore
    }
  }

  // Crop + scale to final output canvas (supporting aspect-ratio cover if overridden)
  const sx = Math.round(crop.x * baseW);
  const sy = Math.round(crop.y * baseH);
  const sw = Math.max(1, Math.round(crop.w * baseW));
  const sh = Math.max(1, Math.round(crop.h * baseH));

  if (params.overrideAspectRatio && params.overrideAspectRatio !== 'original') {
    const srcAspect = sw / sh;
    const dstAspect = outW / outH;
    let cx = sx;
    let cy = sy;
    let cw = sw;
    let ch = sh;
    if (srcAspect > dstAspect) {
      cw = Math.round(sh * dstAspect);
      cx = sx + Math.round((sw - cw) / 2);
    } else if (srcAspect < dstAspect) {
      ch = Math.round(sw / dstAspect);
      cy = sy + Math.round((sh - ch) / 2);
    }
    ctx.drawImage(stage, cx, cy, cw, ch, 0, 0, outW, outH);
  } else {
    ctx.drawImage(stage, sx, sy, sw, sh, 0, 0, outW, outH);
  }

  // Apply non-destructive color grading & filters per-pixel
  const imgData = ctx.getImageData(0, 0, outW, outH);
  const data = imgData.data;

  const histR = new Array<number>(32).fill(0);
  const histG = new Array<number>(32).fill(0);
  const histB = new Array<number>(32).fill(0);
  const histL = new Array<number>(32).fill(0);

  if (!bypassAdjustments) {
    const preset = getFilterPresetMatrix(adjustments.filterId);
    const fWeight = adjustments.filterIntensity / 100;

    const expMul = Math.pow(2, adjustments.exposure / 60);
    const contrastVal = adjustments.contrast + preset.contrastAdd * fWeight;
    const cFactor = (259 * (contrastVal + 255)) / (255 * (259 - contrastVal));
    const baseSatMul = Math.max(0, 1 + adjustments.saturation / 100);
    const filterSatMul = 1 + (preset.satMul - 1) * fWeight;
    const tempShift = adjustments.temperature * 0.55 + preset.warmth * fWeight;
    const tintShift = adjustments.tint * 0.45;
    const hiShift = adjustments.highlights * 0.4;
    const shShift = adjustments.shadows * 0.45;
    const whitesShift = adjustments.whites * 0.35;
    const blacksShift = adjustments.blacks * 0.35;
    const vibranceAmt = adjustments.vibrance / 100;
    const matteLift = preset.matteLift * fWeight;
    const rMul = 1 + (preset.rMul - 1) * fWeight;
    const gMul = 1 + (preset.gMul - 1) * fWeight;
    const bMul = 1 + (preset.bMul - 1) * fWeight;

    const vignetteAmt = adjustments.vignette / 100;
    const halfW = outW / 2;
    const halfH = outH / 2;

    for (let y = 0; y < outH; y++) {
      const dy = (y - halfH) / halfH;
      for (let x = 0; x < outW; x++) {
        const i = (y * outW + x) * 4;
        if (data[i + 3] === 0) continue;

        let r = data[i] * expMul * rMul;
        let g = data[i + 1] * expMul * gMul;
        let b = data[i + 2] * expMul * bMul;

        // Temperature & Tint
        r += tempShift;
        b -= tempShift;
        g += tintShift;

        // Shadows & Highlights tonal curve
        const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
        if (lum < 128 && shShift !== 0) {
          const w = (1 - lum / 128) * shShift;
          r += w;
          g += w;
          b += w;
        } else if (lum >= 128 && hiShift !== 0) {
          const w = ((lum - 128) / 127) * hiShift;
          r += w;
          g += w;
          b += w;
        }

        // Whites & Blacks
        if (whitesShift !== 0) {
          const ww = (lum / 255) * whitesShift;
          r += ww;
          g += ww;
          b += ww;
        }
        if (blacksShift !== 0) {
          const wb = ((255 - lum) / 255) * blacksShift;
          r += wb;
          g += wb;
          b += wb;
        }

        // Contrast
        r = cFactor * (r - 128) + 128 + matteLift;
        g = cFactor * (g - 128) + 128 + matteLift;
        b = cFactor * (b - 128) + 128 + matteLift;

        // Saturation / Vibrance / Monochrome
        const gray = 0.299 * r + 0.587 * g + 0.114 * b;
        if (preset.mono && fWeight > 0.01) {
          const monoR = gray;
          const monoG = gray;
          const monoB = gray;
          r = r * (1 - fWeight) + monoR * fWeight;
          g = g * (1 - fWeight) + monoG * fWeight;
          b = b * (1 - fWeight) + monoB * fWeight;
        } else {
          const satMul = baseSatMul * filterSatMul;
          r = gray + (r - gray) * satMul;
          g = gray + (g - gray) * satMul;
          b = gray + (b - gray) * satMul;
          // Vibrance: scale saturation boost by how far the pixel is from gray
          if (vibranceAmt !== 0) {
            const mx = Math.max(r, g, b);
            const mn = Math.min(r, g, b);
            const sat = mx - mn;
            const vibFactor = 1 + vibranceAmt * (1 - sat / 255);
            r = gray + (r - gray) * vibFactor;
            g = gray + (g - gray) * vibFactor;
            b = gray + (b - gray) * vibFactor;
          }
        }

        // Vignette
        if (vignetteAmt > 0.01) {
          const dx = (x - halfW) / halfW;
          const dist2 = dx * dx + dy * dy;
          const vig = Math.max(0.25, 1 - dist2 * vignetteAmt * 0.55);
          r *= vig;
          g *= vig;
          b *= vig;
        }

        const fr = r < 0 ? 0 : r > 255 ? 255 : r | 0;
        const fg = g < 0 ? 0 : g > 255 ? 255 : g | 0;
        const fb = b < 0 ? 0 : b > 255 ? 255 : b | 0;

        data[i] = fr;
        data[i + 1] = fg;
        data[i + 2] = fb;

        histR[fr >> 3]++;
        histG[fg >> 3]++;
        histB[fb >> 3]++;
        histL[((0.2126 * fr + 0.7152 * fg + 0.0722 * fb) | 0) >> 3]++;
      }
    }

    // Blur (Gaussian-ish via box blur passes)
    if (adjustments.blur > 1) {
      const radius = Math.max(1, Math.round((adjustments.blur / 100) * 6));
      boxBlur(data, outW, outH, radius);
    }

    // Noise reduction (simple luminance smoothing)
    if (adjustments.noiseReduction > 5) {
      const strength = adjustments.noiseReduction / 100;
      luminanceDenoise(data, outW, outH, strength);
    }

    // Clarity (midtone contrast / unsharp) — supports negative clarity
    if (Math.abs(adjustments.clarity) > 3 && outW <= 2200) {
      const amount = (adjustments.clarity / 100) * 0.35;
      const copy = new Uint8ClampedArray(data);
      const stride = outW * 4;
      for (let y = 1; y < outH - 1; y++) {
        for (let x = 1; x < outW - 1; x++) {
          const idx = y * stride + x * 4;
          for (let c = 0; c < 3; c++) {
            const blur =
              (copy[idx - stride + c] +
                copy[idx + stride + c] +
                copy[idx - 4 + c] +
                copy[idx + 4 + c]) *
              0.25;
            const sharpened = copy[idx + c] + (copy[idx + c] - blur) * amount;
            data[idx + c] = sharpened < 0 ? 0 : sharpened > 255 ? 255 : sharpened;
          }
        }
      }
    }

    // Structure (stronger high-frequency detail boost)
    if (adjustments.structure > 3 && outW <= 2200) {
      const amount = (adjustments.structure / 100) * 0.7;
      const copy = new Uint8ClampedArray(data);
      const stride = outW * 4;
      for (let y = 2; y < outH - 2; y++) {
        for (let x = 2; x < outW - 2; x++) {
          const idx = y * stride + x * 4;
          for (let c = 0; c < 3; c++) {
            let sum = 0;
            for (let dy2 = -2; dy2 <= 2; dy2++) {
              for (let dx2 = -2; dx2 <= 2; dx2++) {
                sum += copy[idx + dy2 * stride + dx2 * 4 + c];
              }
            }
            const blur = sum / 25;
            const sharpened = copy[idx + c] + (copy[idx + c] - blur) * amount;
            data[idx + c] = sharpened < 0 ? 0 : sharpened > 255 ? 255 : sharpened;
          }
        }
      }
    }

    ctx.putImageData(imgData, 0, 0);
  } else {
    for (let i = 0; i < data.length; i += 16) {
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      histR[r >> 3]++;
      histG[g >> 3]++;
      histB[b >> 3]++;
      histL[((0.2126 * r + 0.7152 * g + 0.0722 * b) | 0) >> 3]++;
    }
  }

  return {
    width: outW,
    height: outH,
    histogram: { r: histR, g: histG, b: histB, l: histL },
  };
}

export function applyRetouchBrushStroke(params: {
  sourceCanvas: HTMLCanvasElement;
  retouchCanvas: HTMLCanvasElement;
  maskCanvas?: HTMLCanvasElement;
  normX: number;
  normY: number;
  brushRadiusPx: number;
  strength: number; // 0..1
  mode: RetouchBrushMode;
}): void {
  const { sourceCanvas, retouchCanvas, maskCanvas, normX, normY, brushRadiusPx, strength, mode } =
    params;
  const w = retouchCanvas.width;
  const h = retouchCanvas.height;
  const cx = Math.round(normX * w);
  const cy = Math.round(normY * h);
  const r = Math.max(4, Math.round(brushRadiusPx));

  if (mode === 'mask_hide' || mode === 'mask_reveal') {
    if (!maskCanvas) return;
    const mCtx = maskCanvas.getContext('2d');
    if (!mCtx) return;
    mCtx.save();
    mCtx.globalCompositeOperation = mode === 'mask_hide' ? 'source-over' : 'destination-out';
    const grad = mCtx.createRadialGradient(cx, cy, 0, cx, cy, r);
    grad.addColorStop(0, `rgba(0,0,0,${Math.min(1, strength)})`);
    grad.addColorStop(0.7, `rgba(0,0,0,${Math.min(1, strength * 0.6)})`);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    mCtx.fillStyle = grad;
    mCtx.beginPath();
    mCtx.arc(cx, cy, r, 0, Math.PI * 2);
    mCtx.fill();
    mCtx.restore();
    return;
  }

  const rCtx = retouchCanvas.getContext('2d');
  const sCtx = sourceCanvas.getContext('2d');
  if (!rCtx || !sCtx) return;

  const x0 = Math.max(0, cx - r);
  const y0 = Math.max(0, cy - r);
  const x1 = Math.min(w, cx + r);
  const y1 = Math.min(h, cy + r);
  const bw = x1 - x0;
  const bh = y1 - y0;
  if (bw <= 2 || bh <= 2) return;

  rCtx.save();
  rCtx.beginPath();
  rCtx.arc(cx, cy, r, 0, Math.PI * 2);
  rCtx.clip();

  if (mode === 'skin_smooth') {
    rCtx.globalAlpha = strength * 0.45;
    rCtx.filter = 'blur(5px)';
    rCtx.drawImage(sourceCanvas, x0, y0, bw, bh, x0, y0, bw, bh);
    rCtx.filter = 'none';
  } else if (mode === 'blemish_heal') {
    // Sample surrounding ring patch and blend softly
    const sx = Math.max(0, Math.min(w - bw, x0 + Math.round(r * 0.45)));
    const sy = Math.max(0, Math.min(h - bh, y0 - Math.round(r * 0.35)));
    rCtx.globalAlpha = strength * 0.65;
    rCtx.filter = 'blur(1.5px)';
    rCtx.drawImage(sourceCanvas, sx, sy, bw, bh, x0, y0, bw, bh);
    rCtx.filter = 'none';
  } else if (mode === 'dodge') {
    const grad = rCtx.createRadialGradient(cx, cy, 0, cx, cy, r);
    grad.addColorStop(0, `rgba(255, 248, 235, ${strength * 0.22})`);
    grad.addColorStop(1, 'rgba(255, 248, 235, 0)');
    rCtx.globalCompositeOperation = 'screen';
    rCtx.fillStyle = grad;
    rCtx.fillRect(x0, y0, bw, bh);
  } else if (mode === 'burn') {
    const grad = rCtx.createRadialGradient(cx, cy, 0, cx, cy, r);
    grad.addColorStop(0, `rgba(25, 20, 18, ${strength * 0.26})`);
    grad.addColorStop(1, 'rgba(25, 20, 18, 0)');
    rCtx.globalCompositeOperation = 'multiply';
    rCtx.fillStyle = grad;
    rCtx.fillRect(x0, y0, bw, bh);
  } else if (mode === 'hair_beard_detail') {
    rCtx.globalCompositeOperation = 'overlay';
    rCtx.globalAlpha = strength * 0.32;
    rCtx.filter = 'contrast(145%) brightness(92%)';
    rCtx.drawImage(sourceCanvas, x0, y0, bw, bh, x0, y0, bw, bh);
    rCtx.filter = 'none';
  }

  rCtx.restore();
}

export async function fileToOptimizedDataUrl(
  file: File,
  maxDimension = 2048
): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await loadImageElement(url);
    const scale = Math.min(1, maxDimension / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.max(1, Math.round(img.naturalWidth * scale));
    const h = Math.max(1, Math.round(img.naturalHeight * scale));
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d')!;
    ctx.drawImage(img, 0, 0, w, h);
    return c.toDataURL('image/jpeg', 0.92);
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function imageUrlToBase64DataUrl(src: string, maxDimension = 1600): Promise<string> {
  if (src.startsWith('data:image/')) return src;
  const img = await loadImageElement(src);
  const scale = Math.min(1, maxDimension / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.max(1, Math.round(img.naturalWidth * scale));
  const h = Math.max(1, Math.round(img.naturalHeight * scale));
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  c.getContext('2d')!.drawImage(img, 0, 0, w, h);
  return c.toDataURL('image/jpeg', 0.9);
}

function boxBlur(data: Uint8ClampedArray, w: number, h: number, radius: number): void {
  const tmp = new Uint8ClampedArray(data.length);
  // Horizontal pass
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let r = 0, g = 0, b = 0, count = 0;
      const row = y * w;
      for (let k = -radius; k <= radius; k++) {
        const xx = x + k;
        if (xx < 0 || xx >= w) continue;
        const idx = (row + xx) * 4;
        r += data[idx];
        g += data[idx + 1];
        b += data[idx + 2];
        count++;
      }
      const o = (row + x) * 4;
      tmp[o] = r / count;
      tmp[o + 1] = g / count;
      tmp[o + 2] = b / count;
      tmp[o + 3] = data[o + 3];
    }
  }
  // Vertical pass
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let r = 0, g = 0, b = 0, count = 0;
      for (let k = -radius; k <= radius; k++) {
        const yy = y + k;
        if (yy < 0 || yy >= h) continue;
        const idx = (yy * w + x) * 4;
        r += tmp[idx];
        g += tmp[idx + 1];
        b += tmp[idx + 2];
        count++;
      }
      const o = (y * w + x) * 4;
      data[o] = r / count;
      data[o + 1] = g / count;
      data[o + 2] = b / count;
    }
  }
}

function luminanceDenoise(
  data: Uint8ClampedArray,
  w: number,
  h: number,
  strength: number
): void {
  const copy = new Uint8ClampedArray(data);
  const stride = w * 4;
  const blend = Math.min(0.8, strength * 0.5);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const idx = y * stride + x * 4;
      for (let c = 0; c < 3; c++) {
        const neighbors =
          (copy[idx - stride + c] +
            copy[idx + stride + c] +
            copy[idx - 4 + c] +
            copy[idx + 4 + c]) *
          0.25;
        data[idx + c] = copy[idx + c] * (1 - blend) + neighbors * blend;
      }
    }
  }
}
