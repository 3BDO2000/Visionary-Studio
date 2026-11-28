import React, { useMemo, useState } from 'react';
import { Download, X } from 'lucide-react';
import type {
  AdjustmentsState,
  AspectRatioOption,
  Language,
  ResolutionOption,
  StudioLayer,
  TransformState,
} from '../types/studio';
import { getTranslations } from '../i18n/translations';
import { getExportDimensions, renderCompositionToCanvas } from '../utils/canvasEngine';

export type ExportResolution = ResolutionOption | 'original';

interface ExportModalProps {
  isOpen: boolean;
  onClose: () => void;
  lang: Language;
  layers: StudioLayer[];
  adjustments: AdjustmentsState;
  transform: TransformState;
  retouchOverlayDataUrl?: string;
  baseWidth: number;
  baseHeight: number;
}

export const ExportModal: React.FC<ExportModalProps> = ({
  isOpen,
  onClose,
  lang,
  layers,
  adjustments,
  transform,
  retouchOverlayDataUrl,
  baseWidth,
  baseHeight,
}) => {
  const t = getTranslations(lang);
  const [resolution, setResolution] = useState<ExportResolution>('4K');
  const [aspectRatio, setAspectRatio] = useState<AspectRatioOption>(transform.aspectRatio);
  const [format, setFormat] = useState<'image/jpeg' | 'image/png' | 'image/webp'>('image/jpeg');
  const [quality, setQuality] = useState<number>(94);
  const [exporting, setExporting] = useState(false);

  const dims = useMemo(
    () => getExportDimensions(resolution, aspectRatio, baseWidth, baseHeight),
    [resolution, aspectRatio, baseWidth, baseHeight]
  );

  if (!isOpen) return null;

  const handleDownload = async () => {
    setExporting(true);
    try {
      const offscreen = document.createElement('canvas');
      await renderCompositionToCanvas(offscreen, {
        layers,
        adjustments,
        transform,
        retouchOverlayDataUrl,
        targetWidth: dims.width,
        targetHeight: dims.height,
        overrideAspectRatio: aspectRatio,
      });
      const ext = format === 'image/png' ? 'png' : format === 'image/webp' ? 'webp' : 'jpg';
      const qualityVal = format === 'image/png' ? undefined : quality / 100;
      const dataUrl = offscreen.toDataURL(format, qualityVal);
      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = `noor-studio-${resolution.toLowerCase()}-${Date.now()}.${ext}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      onClose();
    } finally {
      setExporting(false);
    }
  };

  const ratios: AspectRatioOption[] = ['free', 'original', '1:1', '9:16', '4:5', '16:9', '3:4', '4:3'];
  const resolutions: ExportResolution[] = ['original', '1K', '2K', '4K'];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
      <div className="w-full max-w-md rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#13161B] p-6 shadow-2xl">
        <div className="flex items-center justify-between pb-4 border-b border-zinc-200 dark:border-white/10">
          <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
            {t.exportModal.title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-white/5 cursor-pointer"
            aria-label={t.exportModal.cancel}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-5 py-5">
          <div>
            <label className="block text-xs font-medium text-zinc-500 dark:text-zinc-400 mb-2">
              {t.exportModal.resolution}
            </label>
            <div className="grid grid-cols-4 gap-2">
              {resolutions.map((res) => (
                <button
                  key={res}
                  type="button"
                  onClick={() => setResolution(res)}
                  className={`py-2 px-2 rounded-lg text-xs font-semibold font-mono tabular-nums border transition-colors cursor-pointer ${
                    resolution === res
                      ? 'bg-amber-500 text-zinc-950 border-amber-500'
                      : 'bg-zinc-100 dark:bg-white/5 text-zinc-700 dark:text-zinc-300 border-zinc-200 dark:border-white/10 hover:border-amber-500/50'
                  }`}
                >
                  {res === 'original' ? t.crop.original : res}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-500 dark:text-zinc-400 mb-2">
              {t.exportModal.aspectRatio}
            </label>
            <div className="grid grid-cols-4 gap-2">
              {ratios.map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setAspectRatio(r)}
                  className={`py-2 px-1 rounded-lg text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                    aspectRatio === r
                      ? 'bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950 border-transparent'
                      : 'bg-zinc-100 dark:bg-white/5 text-zinc-700 dark:text-zinc-300 border-zinc-200 dark:border-white/10'
                  }`}
                >
                  {r === 'original' ? t.crop.original : r === 'free' ? t.crop.free : r}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-zinc-500 dark:text-zinc-400 mb-1.5">
                {t.exportModal.format}
              </label>
              <select
                value={format}
                onChange={(e) => setFormat(e.target.value as 'image/jpeg' | 'image/png' | 'image/webp')}
                className="w-full rounded-lg border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-[#0B0D10] px-3 py-2 text-xs text-zinc-900 dark:text-zinc-100"
              >
                <option value="image/jpeg">JPEG</option>
                <option value="image/png">PNG (Lossless)</option>
                <option value="image/webp">WebP</option>
              </select>
            </div>
            <div>
              <div className="flex items-center justify-between text-xs text-zinc-500 dark:text-zinc-400 mb-1.5">
                <span>{t.exportModal.quality}</span>
                <span className="font-mono tabular-nums">{quality}%</span>
              </div>
              <input
                type="range"
                min={10}
                max={100}
                value={quality}
                disabled={format === 'image/png'}
                onChange={(e) => setQuality(Number(e.target.value))}
                className="w-full studio-slider mt-2"
              />
            </div>
          </div>

          <div className="flex items-center justify-between py-2.5 px-3 rounded-lg bg-zinc-100 dark:bg-white/5 text-xs">
            <span className="text-zinc-500 dark:text-zinc-400">{t.exportModal.dimensions}</span>
            <span className="font-mono tabular-nums font-semibold text-zinc-900 dark:text-zinc-100">
              {dims.width} × {dims.height} px
            </span>
          </div>
        </div>

        <div className="flex items-center justify-end gap-3 pt-4 border-t border-zinc-200 dark:border-white/10">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg text-xs font-medium text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/5 cursor-pointer"
          >
            {t.exportModal.cancel}
          </button>
          <button
            type="button"
            disabled={exporting}
            onClick={handleDownload}
            className="inline-flex items-center gap-2 px-5 py-2 rounded-lg text-xs font-semibold bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-zinc-950 transition-colors cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{exporting ? t.messages.loading : t.exportModal.downloadBtn}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
