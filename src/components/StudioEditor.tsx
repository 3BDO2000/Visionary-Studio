import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Blend,
  Brush,
  Columns2,
  Crop,
  Eraser,
  Eye,
  EyeOff,
  FlipHorizontal2,
  FlipVertical2,
  ImagePlus,
  Images,
  Layers,
  Lock,
  Moon,
  Palette,
  Redo2,
  RotateCcw,
  RotateCw,
  Save,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Trash2,
  Undo2,
  Upload,
  UserCheck,
  Wand2,
} from 'lucide-react';
import type {
  AdjustmentsState,
  AspectRatioOption,
  BlendMode,
  EditorSnapshot,
  Language,
  ResolutionOption,
  RetouchBrushMode,
  StudioLayer,
  ToolCategory,
  TransformState,
} from '../types/studio';
import { getTranslations, SAMPLE_IMAGES } from '../i18n/translations';
import {
  applyRetouchBrushStroke,
  DEFAULT_ADJUSTMENTS,
  DEFAULT_TRANSFORM,
  fileToOptimizedDataUrl,
  getAspectRatioNumber,
  imageUrlToBase64DataUrl,
  renderCompositionToCanvas,
} from '../utils/canvasEngine';
import { apiRequest } from '../utils/api';
import {
  BACKGROUND_CATEGORIES,
  BACKGROUND_PRESETS,
  renderBackgroundToDataUrl,
  type BackgroundPreset,
} from '../utils/backgroundLibrary';
import { replaceBackground } from '../utils/backgroundReplace';

interface StudioEditorProps {
  lang: Language;
  onChangeLang: (lang: Language) => void;
  isDark: boolean;
  onToggleTheme: () => void;
  aiMasterEnabled: boolean;
  onToggleAiMaster: (enabled: boolean) => void;
  snapshot: EditorSnapshot;
  onCommitSnapshot: (next: EditorSnapshot, recordHistory?: boolean) => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onResetAll: () => void;
  onSaveProject: (title: string, thumbnailData: string, width: number, height: number) => Promise<void>;
  canvasDimensions: { width: number; height: number };
  onDimensionsChange: (dims: { width: number; height: number }) => void;
}

const AdjustSlider: React.FC<{
  label: string;
  min: number;
  max: number;
  value: number;
  onChange: (v: number) => void;
  onCommit: () => void;
}> = ({ label, min, max, value, onChange, onCommit }) => (
  <div>
    <div className="flex justify-between text-xs mb-1">
      <span className="text-zinc-600 dark:text-zinc-300">{label}</span>
      <span className="font-mono tabular-nums text-zinc-500">{value}</span>
    </div>
    <input
      type="range"
      min={min}
      max={max}
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
      onPointerUp={onCommit}
      onTouchEnd={onCommit}
      className="w-full studio-slider"
    />
  </div>
);

export const StudioEditor: React.FC<StudioEditorProps> = ({
  lang,
  onChangeLang,
  isDark,
  onToggleTheme,
  aiMasterEnabled,
  onToggleAiMaster,
  snapshot,
  onCommitSnapshot,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onResetAll,
  onSaveProject,
  canvasDimensions,
  onDimensionsChange,
}) => {
  const t = getTranslations(lang);
  const [activeTool, setActiveTool] = useState<ToolCategory>('color');
  const [compareMode, setCompareMode] = useState(false);
  const [compareSplit, setCompareSplit] = useState(50);

  // Brush controls
  const [brushMode, setBrushMode] = useState<RetouchBrushMode>('skin_smooth');
  const [brushSize, setBrushSize] = useState(36);
  const [brushStrength, setBrushStrength] = useState(65);
  const [cursorPos, setCursorPos] = useState<{ x: number; y: number } | null>(null);
  const isDrawingRef = useRef(false);

  // AI controls
  const [preserveFace, setPreserveFace] = useState(true);
  const [facePrompt, setFacePrompt] = useState('');
  const [compositeBgUrl, setCompositeBgUrl] = useState<string>(SAMPLE_IMAGES.bgSavannahLion);
  const [compositeInstruction, setCompositeInstruction] = useState('');
  const [genSubmode, setGenSubmode] = useState<'textToImage' | 'styleTransfer' | 'objectRemove'>(
    'textToImage'
  );
  const [genPrompt, setGenPrompt] = useState('');
  const [aiResolution, setAiResolution] = useState<ResolutionOption>('2K');
  const [aiAspectRatio, setAiAspectRatio] = useState<AspectRatioOption>('3:4');

  const [aiBusy, setAiBusy] = useState(false);
  const [statusBanner, setStatusBanner] = useState<{
    type: 'info' | 'error' | 'success';
    text: string;
  } | null>(null);
  const [saveTitle, setSaveTitle] = useState('');
  const [showSamplesMenu, setShowSamplesMenu] = useState(false);

  // Background studio + mobile panel visibility
  const [panelOpen, setPanelOpen] = useState(false);
  const [bgSearch, setBgSearch] = useState('');
  const [bgCategory, setBgCategory] = useState<string | null>(null);
  const [bgMatchLighting, setBgMatchLighting] = useState(true);
  const [bgBusy, setBgBusy] = useState(false);
  const [selectedPresetId, setSelectedPresetId] = useState<string | null>(null);

  // Canvas refs
  const mainCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const beforeCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const histogramCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const retouchBufferRef = useRef<HTMLCanvasElement | null>(null);
  const maskBufferRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const layerFileInputRef = useRef<HTMLInputElement | null>(null);
  const bgFileInputRef = useRef<HTMLInputElement | null>(null);

  const activeLayer =
    snapshot.layers.find((l) => l.id === snapshot.activeLayerId) ?? snapshot.layers[0];

  // If AI master switch is disabled while on an AI tab, move to Color tool
  useEffect(() => {
    if (!aiMasterEnabled && activeTool.startsWith('ai_')) {
      setActiveTool('color');
    }
  }, [aiMasterEnabled, activeTool]);

  const drawHistogram = useCallback((hist: { r: number[]; g: number[]; b: number[]; l: number[] }) => {
    const hc = histogramCanvasRef.current;
    if (!hc || hist.l.length === 0) return;
    const ctx = hc.getContext('2d');
    if (!ctx) return;
    const w = hc.width;
    const h = hc.height;
    ctx.clearRect(0, 0, w, h);

    const maxVal = Math.max(1, ...hist.r, ...hist.g, ...hist.b, ...hist.l);
    const drawChannel = (bins: number[], color: string) => {
      ctx.beginPath();
      ctx.moveTo(0, h);
      bins.forEach((v, idx) => {
        const x = (idx / (bins.length - 1)) * w;
        const y = h - (v / maxVal) * (h - 6);
        ctx.lineTo(x, y);
      });
      ctx.lineTo(w, h);
      ctx.closePath();
      ctx.fillStyle = color;
      ctx.fill();
    };

    drawChannel(hist.r, 'rgba(239, 68, 68, 0.28)');
    drawChannel(hist.g, 'rgba(34, 197, 94, 0.28)');
    drawChannel(hist.b, 'rgba(59, 130, 246, 0.28)');
    drawChannel(hist.l, 'rgba(229, 169, 60, 0.35)');
  }, []);

  // Re-render canvas whenever snapshot or compare mode changes
  useEffect(() => {
    let cancelled = false;
    const render = async () => {
      const canvas = mainCanvasRef.current;
      if (!canvas) return;
      const result = await renderCompositionToCanvas(canvas, {
        layers: snapshot.layers,
        adjustments: snapshot.adjustments,
        transform: snapshot.transform,
        retouchOverlayDataUrl: snapshot.retouchOverlayDataUrl,
      });
      if (cancelled) return;
      if (
        result.width !== canvasDimensions.width ||
        result.height !== canvasDimensions.height
      ) {
        onDimensionsChange({ width: result.width, height: result.height });
      }
      drawHistogram(result.histogram);

      if (compareMode && beforeCanvasRef.current) {
        await renderCompositionToCanvas(beforeCanvasRef.current, {
          layers: snapshot.layers,
          adjustments: DEFAULT_ADJUSTMENTS,
          transform: snapshot.transform,
          bypassAdjustments: true,
        });
      }
    };
    render();
    return () => {
      cancelled = true;
    };
  }, [snapshot, compareMode, drawHistogram]);

  const updateAdjustments = (patch: Partial<AdjustmentsState>, recordHistory = false) => {
    onCommitSnapshot(
      {
        ...snapshot,
        adjustments: { ...snapshot.adjustments, ...patch },
      },
      recordHistory
    );
  };

  const updateTransform = (patch: Partial<TransformState>, recordHistory = true) => {
    onCommitSnapshot(
      {
        ...snapshot,
        transform: { ...snapshot.transform, ...patch },
      },
      recordHistory
    );
  };

  const updateLayer = (layerId: string, patch: Partial<StudioLayer>, recordHistory = false) => {
    onCommitSnapshot(
      {
        ...snapshot,
        layers: snapshot.layers.map((l) => (l.id === layerId ? { ...l, ...patch } : l)),
      },
      recordHistory
    );
  };

  const handleUploadPrimaryPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const dataUrl = await fileToOptimizedDataUrl(file, 2048);
    const newLayer: StudioLayer = {
      id: `layer-${Date.now()}`,
      name: file.name.slice(0, 28),
      kind: 'subject',
      imageDataUrl: dataUrl,
      visible: true,
      opacity: 1,
      blendMode: 'source-over',
      scale: 1,
      offsetX: 0,
      offsetY: 0,
    };
    onCommitSnapshot(
      {
        layers: [newLayer],
        activeLayerId: newLayer.id,
        adjustments: DEFAULT_ADJUSTMENTS,
        transform: DEFAULT_TRANSFORM,
        retouchOverlayDataUrl: undefined,
      },
      true
    );
    e.target.value = '';
  };

  const handleAddOverlayLayer = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const dataUrl = await fileToOptimizedDataUrl(file, 1600);
    const layer: StudioLayer = {
      id: `layer-${Date.now()}`,
      name: file.name.slice(0, 24),
      kind: 'overlay',
      imageDataUrl: dataUrl,
      visible: true,
      opacity: 0.85,
      blendMode: 'source-over',
      scale: 0.75,
      offsetX: 0,
      offsetY: 0,
    };
    onCommitSnapshot(
      {
        ...snapshot,
        layers: [...snapshot.layers, layer],
        activeLayerId: layer.id,
      },
      true
    );
    e.target.value = '';
  };

  const handleSetManualBackground = (bgSrc: string, bgName: string) => {
    const existingBg = snapshot.layers.find((l) => l.kind === 'background');
    let nextLayers: StudioLayer[];
    if (existingBg) {
      nextLayers = snapshot.layers.map((l) =>
        l.id === existingBg.id ? { ...l, imageDataUrl: bgSrc, name: bgName, visible: true } : l
      );
    } else {
      const bgLayer: StudioLayer = {
        id: `bg-${Date.now()}`,
        name: bgName,
        kind: 'background',
        imageDataUrl: bgSrc,
        visible: true,
        opacity: 1,
        blendMode: 'source-over',
        scale: 1,
        offsetX: 0,
        offsetY: 0,
      };
      nextLayers = [bgLayer, ...snapshot.layers];
    }
    onCommitSnapshot({ ...snapshot, layers: nextLayers }, true);
  };

  const handleLoadSample = (src: string, label: string) => {
    const layer: StudioLayer = {
      id: `sample-${Date.now()}`,
      name: label,
      kind: 'subject',
      imageDataUrl: src,
      visible: true,
      opacity: 1,
      blendMode: 'source-over',
      scale: 1,
      offsetX: 0,
      offsetY: 0,
    };
    onCommitSnapshot(
      {
        layers: [layer],
        activeLayerId: layer.id,
        adjustments: DEFAULT_ADJUSTMENTS,
        transform: DEFAULT_TRANSFORM,
        retouchOverlayDataUrl: undefined,
      },
      true
    );
    setShowSamplesMenu(false);
  };

  // Interactive Retouch & Mask Brush Painting
  const prepareBrushBuffers = async () => {
    const main = mainCanvasRef.current;
    if (!main) return;
    if (!retouchBufferRef.current) {
      retouchBufferRef.current = document.createElement('canvas');
    }
    const rBuf = retouchBufferRef.current;
    if (rBuf.width !== main.width || rBuf.height !== main.height) {
      rBuf.width = main.width;
      rBuf.height = main.height;
      if (snapshot.retouchOverlayDataUrl) {
        const img = new Image();
        img.src = snapshot.retouchOverlayDataUrl;
        await new Promise((res) => {
          img.onload = res;
          img.onerror = res;
        });
        rBuf.getContext('2d')?.drawImage(img, 0, 0, rBuf.width, rBuf.height);
      }
    }

    if (!maskBufferRef.current) {
      maskBufferRef.current = document.createElement('canvas');
    }
    const mBuf = maskBufferRef.current;
    if (mBuf.width !== main.width || mBuf.height !== main.height) {
      mBuf.width = main.width;
      mBuf.height = main.height;
      if (activeLayer?.maskDataUrl) {
        const mImg = new Image();
        mImg.src = activeLayer.maskDataUrl;
        await new Promise((res) => {
          mImg.onload = res;
          mImg.onerror = res;
        });
        mBuf.getContext('2d')?.drawImage(mImg, 0, 0, mBuf.width, mBuf.height);
      }
    }
  };

  const paintAtPointer = (clientX: number, clientY: number) => {
    const canvas = mainCanvasRef.current;
    if (!canvas || !retouchBufferRef.current || !maskBufferRef.current) return;
    const rect = canvas.getBoundingClientRect();
    const normX = (clientX - rect.left) / rect.width;
    const normY = (clientY - rect.top) / rect.height;
    if (normX < 0 || normX > 1 || normY < 0 || normY > 1) return;

    const scaleRatio = canvas.width / rect.width;
    applyRetouchBrushStroke({
      sourceCanvas: canvas,
      retouchCanvas: retouchBufferRef.current,
      maskCanvas: maskBufferRef.current,
      normX,
      normY,
      brushRadiusPx: (brushSize / 2) * scaleRatio,
      strength: brushStrength / 100,
      mode: brushMode,
    });

    // Live visual preview on main canvas
    const ctx = canvas.getContext('2d');
    if (ctx && brushMode !== 'mask_hide' && brushMode !== 'mask_reveal') {
      ctx.drawImage(retouchBufferRef.current, 0, 0);
    } else if (ctx && (brushMode === 'mask_hide' || brushMode === 'mask_reveal')) {
      ctx.save();
      ctx.globalAlpha = 0.45;
      ctx.fillStyle = 'rgba(239, 68, 68, 0.35)';
      ctx.drawImage(maskBufferRef.current, 0, 0);
      ctx.restore();
    }
  };

  const handlePointerDown = async (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (activeTool !== 'retouch') return;
    isDrawingRef.current = true;
    await prepareBrushBuffers();
    paintAtPointer(e.clientX, e.clientY);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = mainCanvasRef.current;
    if (canvas) {
      const rect = canvas.getBoundingClientRect();
      setCursorPos({ x: e.clientX - rect.left, y: e.clientY - rect.top });
    }
    if (!isDrawingRef.current || activeTool !== 'retouch') return;
    paintAtPointer(e.clientX, e.clientY);
  };

  const handlePointerUp = () => {
    if (!isDrawingRef.current) return;
    isDrawingRef.current = false;
    if (brushMode === 'mask_hide' || brushMode === 'mask_reveal') {
      if (maskBufferRef.current && activeLayer) {
        const maskDataUrl = maskBufferRef.current.toDataURL('image/png');
        updateLayer(activeLayer.id, { maskDataUrl }, true);
      }
    } else if (retouchBufferRef.current) {
      const retouchOverlayDataUrl = retouchBufferRef.current.toDataURL('image/png');
      onCommitSnapshot({ ...snapshot, retouchOverlayDataUrl }, true);
    }
  };

  // Aspect Ratio Crop Helper
  const handleSelectAspectRatio = (ratio: AspectRatioOption) => {
    if (ratio === 'original' || ratio === 'free') {
      updateTransform({ aspectRatio: ratio, crop: { x: 0, y: 0, w: 1, h: 1 } });
      return;
    }
    const targetAspect = getAspectRatioNumber(
      ratio,
      canvasDimensions.width,
      canvasDimensions.height
    );
    const currentAspect = canvasDimensions.width / Math.max(1, canvasDimensions.height);
    let w = 1;
    let h = 1;
    if (currentAspect > targetAspect) {
      w = targetAspect / currentAspect;
    } else {
      h = currentAspect / targetAspect;
    }
    updateTransform({
      aspectRatio: ratio,
      crop: { x: (1 - w) / 2, y: (1 - h) / 2, w, h },
    });
  };

  // Export current canvas snapshot for AI requests
  const getCurrentCanvasDataUrl = (): string => {
    const canvas = mainCanvasRef.current;
    if (!canvas) return '';
    return canvas.toDataURL('image/jpeg', 0.9);
  };

  const handleAiAnalyze = async (goal: 'portrait_enhance' | 'color_match' | 'lighting_balance' | 'hair_beard_detail') => {
    if (!aiMasterEnabled) return;
    setAiBusy(true);
    setStatusBanner(null);
    try {
      const imageDataUrl = getCurrentCanvasDataUrl();
      const res = await apiRequest<{
        analysis: {
          exposure: number;
          contrast: number;
          saturation: number;
          temperature: number;
          tint: number;
          highlights: number;
          shadows: number;
          clarity: number;
          vignette: number;
          skinSmooth: number;
          summary: string;
        };
      }>('/api/ai/analyze', {
        method: 'POST',
        body: JSON.stringify({ imageDataUrl, goal, language: lang }),
      });

      const a = res.analysis;
      updateAdjustments(
        {
          exposure: a.exposure,
          contrast: a.contrast,
          saturation: a.saturation,
          temperature: a.temperature,
          tint: a.tint,
          highlights: a.highlights,
          shadows: a.shadows,
          clarity: a.clarity,
          vignette: a.vignette,
        },
        true
      );
      setStatusBanner({
        type: 'success',
        text: a.summary || t.messages.analysisApplied,
      });
    } catch (err) {
      const e = err as Error & { needsPaidKey?: boolean };
      setStatusBanner({
        type: 'error',
        text: e.needsPaidKey ? t.messages.paidKeyHint : e.message,
      });
    } finally {
      setAiBusy(false);
    }
  };

  const handleAiEdit = async (
    mode: 'face_hair_beard' | 'style_transfer' | 'object_remove' | 'enhance_4k',
    promptText: string
  ) => {
    if (!aiMasterEnabled || !promptText.trim()) return;
    setAiBusy(true);
    setStatusBanner(null);
    try {
      const imageDataUrl = getCurrentCanvasDataUrl();
      const maskDataUrl =
        mode === 'object_remove' && activeLayer?.maskDataUrl ? activeLayer.maskDataUrl : undefined;
      const res = await apiRequest<{ imageDataUrl: string; note: string }>('/api/ai/edit', {
        method: 'POST',
        body: JSON.stringify({
          imageDataUrl,
          maskDataUrl,
          mode,
          prompt: promptText,
          preserveFace,
          resolution: aiResolution,
          aspectRatio: aiAspectRatio === 'original' ? '3:4' : aiAspectRatio,
        }),
      });
      const editedLayer: StudioLayer = {
        id: `ai-edit-${Date.now()}`,
        name: mode === 'face_hair_beard' ? 'AI Face & Hair' : 'AI Master Edit',
        kind: 'subject',
        imageDataUrl: res.imageDataUrl,
        visible: true,
        opacity: 1,
        blendMode: 'source-over',
        scale: 1,
        offsetX: 0,
        offsetY: 0,
      };
      onCommitSnapshot(
        {
          layers: [editedLayer],
          activeLayerId: editedLayer.id,
          adjustments: DEFAULT_ADJUSTMENTS,
          transform: DEFAULT_TRANSFORM,
          retouchOverlayDataUrl: undefined,
        },
        true
      );
      setStatusBanner({ type: 'success', text: res.note || t.messages.aiApplied });
    } catch (err) {
      const e = err as Error & { needsPaidKey?: boolean };
      setStatusBanner({
        type: 'error',
        text: e.needsPaidKey ? t.messages.paidKeyHint : e.message,
      });
    } finally {
      setAiBusy(false);
    }
  };

  const handleAiComposite = async () => {
    if (!aiMasterEnabled) return;
    setAiBusy(true);
    setStatusBanner(null);
    try {
      const subjectLayer =
        snapshot.layers.find((l) => l.kind === 'subject') ?? snapshot.layers[0];
      const subjectDataUrl = await imageUrlToBase64DataUrl(subjectLayer.imageDataUrl, 1400);
      const backgroundDataUrl = await imageUrlToBase64DataUrl(compositeBgUrl, 1400);

      const res = await apiRequest<{ imageDataUrl: string; note: string }>('/api/ai/composite', {
        method: 'POST',
        body: JSON.stringify({
          subjectDataUrl,
          backgroundDataUrl,
          instruction: compositeInstruction,
          preserveFace,
          resolution: aiResolution,
          aspectRatio: aiAspectRatio === 'original' ? '3:4' : aiAspectRatio,
        }),
      });

      const compLayer: StudioLayer = {
        id: `ai-comp-${Date.now()}`,
        name: 'AI Composite',
        kind: 'subject',
        imageDataUrl: res.imageDataUrl,
        visible: true,
        opacity: 1,
        blendMode: 'source-over',
        scale: 1,
        offsetX: 0,
        offsetY: 0,
      };
      onCommitSnapshot(
        {
          layers: [compLayer],
          activeLayerId: compLayer.id,
          adjustments: DEFAULT_ADJUSTMENTS,
          transform: DEFAULT_TRANSFORM,
          retouchOverlayDataUrl: undefined,
        },
        true
      );
      setStatusBanner({ type: 'success', text: res.note || t.messages.aiApplied });
    } catch (err) {
      const e = err as Error & { needsPaidKey?: boolean };
      setStatusBanner({
        type: 'error',
        text: e.needsPaidKey ? t.messages.paidKeyHint : e.message,
      });
    } finally {
      setAiBusy(false);
    }
  };

  const handleAiGenerate = async () => {
    if (!aiMasterEnabled || !genPrompt.trim()) return;
    if (genSubmode === 'styleTransfer') {
      await handleAiEdit('style_transfer', genPrompt);
      return;
    }
    if (genSubmode === 'objectRemove') {
      await handleAiEdit('object_remove', genPrompt);
      return;
    }

    setAiBusy(true);
    setStatusBanner(null);
    try {
      const res = await apiRequest<{ imageDataUrl: string; note: string }>('/api/ai/generate', {
        method: 'POST',
        body: JSON.stringify({
          prompt: genPrompt,
          resolution: aiResolution,
          aspectRatio: aiAspectRatio === 'original' ? '3:4' : aiAspectRatio,
        }),
      });
      const newLayer: StudioLayer = {
        id: `ai-gen-${Date.now()}`,
        name: genPrompt.slice(0, 24),
        kind: 'subject',
        imageDataUrl: res.imageDataUrl,
        visible: true,
        opacity: 1,
        blendMode: 'source-over',
        scale: 1,
        offsetX: 0,
        offsetY: 0,
      };
      onCommitSnapshot(
        {
          layers: [newLayer],
          activeLayerId: newLayer.id,
          adjustments: DEFAULT_ADJUSTMENTS,
          transform: DEFAULT_TRANSFORM,
          retouchOverlayDataUrl: undefined,
        },
        true
      );
      setStatusBanner({ type: 'success', text: res.note || t.messages.aiApplied });
    } catch (err) {
      const e = err as Error & { needsPaidKey?: boolean };
      setStatusBanner({
        type: 'error',
        text: e.needsPaidKey ? t.messages.paidKeyHint : e.message,
      });
    } finally {
      setAiBusy(false);
    }
  };

  const bgThumbs = useMemo(() => {
    const map: Record<string, string> = {};
    for (const p of BACKGROUND_PRESETS) {
      map[p.id] = renderBackgroundToDataUrl(p, 96, 96);
    }
    return map;
  }, []);

  const filteredPresets = useMemo(() => {
    const q = bgSearch.trim().toLowerCase();
    return BACKGROUND_PRESETS.filter(
      (p) =>
        (!bgCategory || p.category === bgCategory) &&
        (!q || p.name.toLowerCase().includes(q) || p.category.toLowerCase().includes(q))
    );
  }, [bgSearch, bgCategory]);

  const selectedPreset =
    filteredPresets.find((p) => p.id === selectedPresetId) ??
    BACKGROUND_PRESETS.find((p) => p.id === selectedPresetId) ??
    null;

  const commitSubjectLayer = (imageDataUrl: string, name: string) => {
    const newLayer: StudioLayer = {
      id: `bg-${Date.now()}`,
      name,
      kind: 'subject',
      imageDataUrl,
      visible: true,
      opacity: 1,
      blendMode: 'source-over',
      scale: 1,
      offsetX: 0,
      offsetY: 0,
    };
    onCommitSnapshot(
      {
        layers: [newLayer],
        activeLayerId: newLayer.id,
        adjustments: DEFAULT_ADJUSTMENTS,
        transform: DEFAULT_TRANSFORM,
        retouchOverlayDataUrl: undefined,
      },
      true
    );
  };

  const handleLocalBgReplace = async (preset: BackgroundPreset) => {
    if (bgBusy) return;
    setBgBusy(true);
    setStatusBanner(null);
    try {
      const subjectLayer =
        snapshot.layers.find((l) => l.kind === 'subject') ?? snapshot.layers[0];
      const outW = Math.min(1600, canvasDimensions.width || 1600);
      const outH =
        canvasDimensions.width > 0 && canvasDimensions.height > 0
          ? Math.round((canvasDimensions.height / canvasDimensions.width) * outW)
          : Math.round(outW * 1.25);
      const backgroundDataUrl = renderBackgroundToDataUrl(preset, outW, outH);
      const subjectDataUrl = await imageUrlToBase64DataUrl(subjectLayer.imageDataUrl, outW);
      const result = await replaceBackground({
        sourceImageDataUrl: subjectDataUrl,
        backgroundDataUrl,
        outputWidth: outW,
        outputHeight: outH,
        matchLighting: bgMatchLighting,
      });
      commitSubjectLayer(result, preset.name);
      setStatusBanner({ type: 'success', text: t.bgStudio.title });
      setPanelOpen(false);
    } catch (err) {
      setStatusBanner({ type: 'error', text: (err as Error).message });
    } finally {
      setBgBusy(false);
    }
  };

  const handleAiBgReplace = async (preset: BackgroundPreset) => {
    if (!aiMasterEnabled || aiBusy) return;
    setAiBusy(true);
    setBgBusy(true);
    setStatusBanner(null);
    try {
      const subjectLayer =
        snapshot.layers.find((l) => l.kind === 'subject') ?? snapshot.layers[0];
      const subjectDataUrl = await imageUrlToBase64DataUrl(subjectLayer.imageDataUrl, 1400);
      const backgroundDataUrl = renderBackgroundToDataUrl(preset, 1024, 1280);
      const res = await apiRequest<{ imageDataUrl: string; note: string }>('/api/ai/bg-replace', {
        method: 'POST',
        body: JSON.stringify({
          subjectDataUrl,
          backgroundDataUrl,
          instruction: `Place the subject seamlessly on a ${preset.name} background (${preset.category} style). Keep edges clean and natural.`,
          preserveFace,
          resolution: aiResolution,
          aspectRatio:
            aiAspectRatio === 'original' || aiAspectRatio === 'free' ? '3:4' : aiAspectRatio,
        }),
      });
      commitSubjectLayer(res.imageDataUrl, preset.name);
      setStatusBanner({ type: 'success', text: res.note || t.messages.aiApplied });
      setPanelOpen(false);
    } catch (err) {
      const e = err as Error & { needsPaidKey?: boolean };
      setStatusBanner({
        type: 'error',
        text: e.needsPaidKey ? t.messages.paidKeyHint : e.message,
      });
    } finally {
      setAiBusy(false);
      setBgBusy(false);
    }
  };

  const handleTriggerSave = async () => {
    const canvas = mainCanvasRef.current;
    if (!canvas) return;
    const thumb = document.createElement('canvas');
    const scale = Math.min(1, 480 / Math.max(canvas.width, canvas.height));
    thumb.width = Math.round(canvas.width * scale);
    thumb.height = Math.round(canvas.height * scale);
    thumb.getContext('2d')?.drawImage(canvas, 0, 0, thumb.width, thumb.height);
    const thumbnailData = thumb.toDataURL('image/jpeg', 0.8);
    const title = saveTitle.trim() || `${t.projects.defaultName} ${new Date().toLocaleTimeString()}`;
    await onSaveProject(title, thumbnailData, canvasDimensions.width, canvasDimensions.height);
    setStatusBanner({ type: 'success', text: t.messages.saved });
  };

  const toolItems: Array<{
    id: ToolCategory;
    label: string;
    icon: React.FC<{ className?: string }>;
    isAi?: boolean;
  }> = [
    { id: 'crop', label: t.tools.crop, icon: Crop },
    { id: 'color', label: t.tools.color, icon: SlidersHorizontal },
    { id: 'filters', label: t.tools.filters, icon: Palette },
    { id: 'layers', label: t.tools.layers, icon: Layers },
    { id: 'retouch', label: t.tools.retouch, icon: Brush },
    { id: 'background', label: t.tools.background, icon: Images },
    { id: 'ai_face', label: t.tools.ai_face, icon: UserCheck, isAi: true },
    { id: 'ai_composite', label: t.tools.ai_composite, icon: Blend, isAi: true },
    { id: 'ai_generate', label: t.tools.ai_generate, icon: Wand2, isAi: true },
  ];

  const filterKeys: Array<keyof typeof t.filters.items> = [
    'none',
    'portra',
    'velvia',
    'noir',
    'editorial',
    'tealOrange',
    'goldenHour',
    'matte',
  ];

  return (
    <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
      {/* Workspace Action Toolbar (below top bar) */}
      <div className="min-h-12 border-b border-zinc-200 dark:border-white/10 bg-zinc-100/80 dark:bg-[#13161B] px-4 py-1.5 flex flex-wrap items-center justify-between gap-3 shrink-0">
        {/* Master AI vs Manual Toggle + File Upload + Samples */}
        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="AI Mode Switch"
            className="inline-flex items-center p-0.5 rounded-lg bg-zinc-200 dark:bg-[#0B0D10] border border-zinc-300 dark:border-white/10"
          >
            <button
              type="button"
              onClick={() => onToggleAiMaster(false)}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                !aiMasterEnabled
                  ? 'bg-white dark:bg-[#1E232B] text-zinc-950 dark:text-zinc-50 shadow-sm'
                  : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
              }`}
            >
              {t.modes.manualOnly}
            </button>
            <button
              type="button"
              onClick={() => onToggleAiMaster(true)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                aiMasterEnabled
                  ? 'bg-amber-500 text-zinc-950 shadow-sm'
                  : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>{t.modes.aiEnabled}</span>
            </button>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            onChange={handleUploadPrimaryPhoto}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-zinc-300 dark:border-white/10 bg-white dark:bg-[#1A1E25] hover:border-amber-500/60 whitespace-nowrap cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>{t.toolbar.upload}</span>
          </button>

          <div className="relative">
            <button
              type="button"
              onClick={() => setShowSamplesMenu((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-zinc-300 dark:border-white/10 bg-white dark:bg-[#1A1E25] hover:border-amber-500/60 whitespace-nowrap cursor-pointer"
            >
              <ImagePlus className="w-3.5 h-3.5" />
              <span>{t.toolbar.samples}</span>
            </button>
            {showSamplesMenu && (
              <div className="absolute top-full mt-1.5 start-0 z-30 w-52 rounded-lg border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#1A1E25] shadow-xl p-1.5 space-y-1">
                <button
                  type="button"
                  onClick={() => handleLoadSample(SAMPLE_IMAGES.portraitStudio, 'Portrait Studio')}
                  className="w-full text-start px-3 py-2 rounded-md text-xs hover:bg-zinc-100 dark:hover:bg-white/5 cursor-pointer"
                >
                  Portrait Studio (3:4)
                </button>
                <button
                  type="button"
                  onClick={() =>
                    handleLoadSample(SAMPLE_IMAGES.portraitEditorial, 'Editorial Window')
                  }
                  className="w-full text-start px-3 py-2 rounded-md text-xs hover:bg-zinc-100 dark:hover:bg-white/5 cursor-pointer"
                >
                  Editorial Portrait (3:4)
                </button>
              </div>
            )}
          </div>
        </div>

        {/* History + Compare + Save + Language + Theme */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setPanelOpen((v) => !v)}
            title={t.tools.color}
            aria-expanded={panelOpen}
            className={`lg:hidden p-1.5 rounded-lg border cursor-pointer ${
              panelOpen
                ? 'bg-amber-500/20 border-amber-500 text-amber-600 dark:text-amber-300'
                : 'border-zinc-300 dark:border-white/10 bg-white dark:bg-[#1A1E25]'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            disabled={!canUndo}
            onClick={onUndo}
            title={t.toolbar.undo}
            className="p-1.5 rounded-lg border border-zinc-300 dark:border-white/10 bg-white dark:bg-[#1A1E25] disabled:opacity-35 hover:border-amber-500/50 cursor-pointer"
          >
            <Undo2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            disabled={!canRedo}
            onClick={onRedo}
            title={t.toolbar.redo}
            className="p-1.5 rounded-lg border border-zinc-300 dark:border-white/10 bg-white dark:bg-[#1A1E25] disabled:opacity-35 hover:border-amber-500/50 cursor-pointer"
          >
            <Redo2 className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => setCompareMode((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap cursor-pointer ${
              compareMode
                ? 'bg-amber-500/20 border-amber-500 text-amber-600 dark:text-amber-300'
                : 'border-zinc-300 dark:border-white/10 bg-white dark:bg-[#1A1E25]'
            }`}
          >
            <Columns2 className="w-3.5 h-3.5" />
            <span>{t.toolbar.compare}</span>
          </button>

          <button
            type="button"
            onClick={onResetAll}
            className="px-2.5 py-1.5 rounded-lg text-xs font-medium border border-zinc-300 dark:border-white/10 bg-white dark:bg-[#1A1E25] hover:border-red-500/50 whitespace-nowrap cursor-pointer"
          >
            {t.toolbar.reset}
          </button>

          <div className="flex items-center gap-1">
            <input
              type="text"
              value={saveTitle}
              onChange={(e) => setSaveTitle(e.target.value)}
              placeholder={t.projects.defaultName}
              className="w-28 md:w-36 px-2.5 py-1.5 rounded-lg text-xs border border-zinc-300 dark:border-white/10 bg-white dark:bg-[#0B0D10]"
            />
            <button
              type="button"
              onClick={handleTriggerSave}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950 hover:opacity-90 whitespace-nowrap cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{t.toolbar.saveProject}</span>
            </button>
          </div>

          {/* Language Switcher */}
          <select
            value={lang}
            onChange={(e) => onChangeLang(e.target.value as Language)}
            className="rounded-lg border border-zinc-300 dark:border-white/10 bg-white dark:bg-[#0B0D10] px-2 py-1.5 text-[11px] font-semibold cursor-pointer"
          >
            <option value="ar">العربية</option>
            <option value="en">English</option>
            <option value="fr">Français</option>
            <option value="es">Español</option>
            <option value="de">Deutsch</option>
            <option value="pt">Português</option>
            <option value="zh">中文</option>
            <option value="hi">हिन्दी</option>
            <option value="ru">Русский</option>
            <option value="ja">日本語</option>
          </select>

          <button
            type="button"
            onClick={onToggleTheme}
            className="p-1.5 rounded-lg border border-zinc-300 dark:border-white/10 bg-white dark:bg-[#1A1E25] cursor-pointer"
            aria-label={isDark ? t.toolbar.lightMode : t.toolbar.darkMode}
          >
            {isDark ? <Sun className="w-3.5 h-3.5 text-amber-400" /> : <Moon className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {/* Main 3-Pane Workspace */}
      <div className="flex-1 flex flex-col-reverse lg:flex-row min-h-0 overflow-hidden">
        {/* Left Tool Rail + Inspector (collapsible on mobile, canvas stays on top) */}
        <aside
          className={`${
            panelOpen ? 'flex max-h-[46vh] lg:max-h-none' : 'hidden'
          } lg:flex w-full lg:w-80 xl:w-88 border-b lg:border-b-0 lg:border-e border-zinc-200 dark:border-white/10 bg-white dark:bg-[#13161B] flex-col min-h-0 shrink-0`}
        >
          {/* Tool Tabs */}
          <div className="grid grid-cols-4 border-b border-zinc-200 dark:border-white/10 p-1.5 gap-1">
            {toolItems.map((item) => {
              const Icon = item.icon;
              const disabled = Boolean(item.isAi && !aiMasterEnabled);
              const active = activeTool === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  disabled={disabled}
                  onClick={() => {
                    setActiveTool(item.id);
                    setPanelOpen(true);
                  }}
                  title={item.label}
                  className={`flex flex-col items-center justify-center gap-1 py-2 px-1 rounded-lg text-[11px] font-medium transition-colors cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed ${
                    active
                      ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/40'
                      : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-white/5 border border-transparent'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate w-full text-center">{item.label}</span>
                </button>
              );
            })}
          </div>

          {!aiMasterEnabled && (
            <div className="px-3.5 py-2 border-b border-zinc-200 dark:border-white/10 bg-zinc-100 dark:bg-white/5 text-[11px] text-zinc-600 dark:text-zinc-400 flex items-center gap-2">
              <Lock className="w-3.5 h-3.5 shrink-0 text-amber-500" />
              <span>{t.modes.aiDisabledNotice}</span>
            </div>
          )}

          {/* Tool Parameter Controls */}
          <div className="flex-1 overflow-y-auto p-4 space-y-5">
            {statusBanner && (
              <div
                className={`p-3 rounded-lg text-xs border ${
                  statusBanner.type === 'error'
                    ? 'border-red-500/30 bg-red-500/10 text-red-600 dark:text-red-300'
                    : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                }`}
              >
                {statusBanner.text}
              </div>
            )}

            {/* 1. CROP & ROTATE */}
            {activeTool === 'crop' && (
              <div className="space-y-5">
                <div>
                  <label className="block text-xs font-medium text-zinc-500 dark:text-zinc-400 mb-2">
                    {t.crop.aspectRatio}
                  </label>
                  <select
                    value={snapshot.transform.aspectRatio}
                    onChange={(e) => handleSelectAspectRatio(e.target.value as AspectRatioOption)}
                    className="w-full rounded-lg border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#13161B] px-3 py-2 text-xs font-medium cursor-pointer"
                  >
                    <option value="free">{t.crop.free}</option>
                    <option value="original">{t.crop.original}</option>
                    <option value="1:1">1:1 Square</option>
                    <option value="9:16">9:16 Story</option>
                    <option value="4:5">4:5 Post</option>
                    <option value="16:9">16:9 Cover</option>
                    <option value="3:4">3:4 Portrait</option>
                    <option value="4:3">4:3 Landscape</option>
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      updateTransform({
                        quarterTurns: (snapshot.transform.quarterTurns + 3) % 4,
                      })
                    }
                    className="inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg text-xs border border-zinc-200 dark:border-white/10 hover:bg-zinc-100 dark:hover:bg-white/5 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>{t.crop.rotateLeft}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      updateTransform({
                        quarterTurns: (snapshot.transform.quarterTurns + 1) % 4,
                      })
                    }
                    className="inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg text-xs border border-zinc-200 dark:border-white/10 hover:bg-zinc-100 dark:hover:bg-white/5 cursor-pointer"
                  >
                    <RotateCw className="w-3.5 h-3.5" />
                    <span>{t.crop.rotateRight}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => updateTransform({ flipH: !snapshot.transform.flipH })}
                    className="inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg text-xs border border-zinc-200 dark:border-white/10 hover:bg-zinc-100 dark:hover:bg-white/5 cursor-pointer"
                  >
                    <FlipHorizontal2 className="w-3.5 h-3.5" />
                    <span>{t.crop.flipH}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => updateTransform({ flipV: !snapshot.transform.flipV })}
                    className="inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg text-xs border border-zinc-200 dark:border-white/10 hover:bg-zinc-100 dark:hover:bg-white/5 cursor-pointer"
                  >
                    <FlipVertical2 className="w-3.5 h-3.5" />
                    <span>{t.crop.flipV}</span>
                  </button>
                </div>

                <div>
                  <div className="flex justify-between text-xs mb-1.5">
                    <span className="text-zinc-500 dark:text-zinc-400">{t.crop.straighten}</span>
                    <span className="font-mono tabular-nums">{snapshot.transform.rotationDeg}°</span>
                  </div>
                  <input
                    type="range"
                    min={-45}
                    max={45}
                    value={snapshot.transform.rotationDeg}
                    onChange={(e) => updateTransform({ rotationDeg: Number(e.target.value) }, false)}
                    onMouseUp={() => onCommitSnapshot(snapshot, true)}
                    className="w-full studio-slider"
                  />
                </div>

                <div className="space-y-2 pt-2 border-t border-zinc-200 dark:border-white/10">
                  <div className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                    {t.crop.cropFrame}
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <label className="space-y-1">
                      <span className="text-zinc-500">X ({Math.round(snapshot.transform.crop.x * 100)}%)</span>
                      <input
                        type="range"
                        min={0}
                        max={60}
                        value={Math.round(snapshot.transform.crop.x * 100)}
                        onChange={(e) => {
                          const x = Number(e.target.value) / 100;
                          const w = Math.min(snapshot.transform.crop.w, 1 - x);
                          updateTransform({ crop: { ...snapshot.transform.crop, x, w } }, false);
                        }}
                        className="w-full studio-slider"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-zinc-500">W ({Math.round(snapshot.transform.crop.w * 100)}%)</span>
                      <input
                        type="range"
                        min={20}
                        max={100}
                        value={Math.round(snapshot.transform.crop.w * 100)}
                        onChange={(e) => {
                          const w = Number(e.target.value) / 100;
                          const x = Math.min(snapshot.transform.crop.x, 1 - w);
                          updateTransform({ crop: { ...snapshot.transform.crop, x, w } }, false);
                        }}
                        className="w-full studio-slider"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-zinc-500">Y ({Math.round(snapshot.transform.crop.y * 100)}%)</span>
                      <input
                        type="range"
                        min={0}
                        max={60}
                        value={Math.round(snapshot.transform.crop.y * 100)}
                        onChange={(e) => {
                          const y = Number(e.target.value) / 100;
                          const h = Math.min(snapshot.transform.crop.h, 1 - y);
                          updateTransform({ crop: { ...snapshot.transform.crop, y, h } }, false);
                        }}
                        className="w-full studio-slider"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-zinc-500">H ({Math.round(snapshot.transform.crop.h * 100)}%)</span>
                      <input
                        type="range"
                        min={20}
                        max={100}
                        value={Math.round(snapshot.transform.crop.h * 100)}
                        onChange={(e) => {
                          const h = Number(e.target.value) / 100;
                          const y = Math.min(snapshot.transform.crop.y, 1 - h);
                          updateTransform({ crop: { ...snapshot.transform.crop, y, h } }, false);
                        }}
                        className="w-full studio-slider"
                      />
                    </label>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleSelectAspectRatio('original')}
                    className="w-full py-2 rounded-lg text-xs border border-zinc-200 dark:border-white/10 hover:bg-zinc-100 dark:hover:bg-white/5 cursor-pointer"
                  >
                    {t.crop.resetCrop}
                  </button>
                </div>
              </div>
            )}

            {/* 2. COLOR & TONE */}
            {activeTool === 'color' && (
              <div className="space-y-5">
                {aiMasterEnabled && (
                  <button
                    type="button"
                    disabled={aiBusy}
                    onClick={() => handleAiAnalyze('lighting_balance')}
                    className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg text-xs font-semibold bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-zinc-950 transition-colors cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>{aiBusy ? t.color.analyzing : t.color.autoBalanceAi}</span>
                  </button>
                )}

                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-zinc-400 dark:text-zinc-500 mb-2">
                    {t.color.basic}
                  </div>
                  <div className="space-y-3">
                    {(
                      [
                        ['exposure', t.color.exposure, -100, 100],
                        ['contrast', t.color.contrast, -100, 100],
                        ['highlights', t.color.highlights, -100, 100],
                        ['shadows', t.color.shadows, -100, 100],
                        ['whites', t.color.whites, -100, 100],
                        ['blacks', t.color.blacks, -100, 100],
                      ] as Array<[keyof AdjustmentsState, string, number, number]>
                    ).map(([key, label, min, max]) => (
                      <AdjustSlider
                        key={key}
                        label={label}
                        min={min}
                        max={max}
                        value={Number(snapshot.adjustments[key])}
                        onChange={(v) => updateAdjustments({ [key]: v }, false)}
                        onCommit={() => onCommitSnapshot(snapshot, true)}
                      />
                    ))}
                  </div>
                </div>

                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-zinc-400 dark:text-zinc-500 mb-2">
                    {t.color.advanced}
                  </div>
                  <div className="space-y-3">
                    {(
                      [
                        ['temperature', t.color.temperature, -100, 100],
                        ['tint', t.color.tint, -100, 100],
                        ['saturation', t.color.saturation, -100, 100],
                        ['vibrance', t.color.vibrance, -100, 100],
                      ] as Array<[keyof AdjustmentsState, string, number, number]>
                    ).map(([key, label, min, max]) => (
                      <AdjustSlider
                        key={key}
                        label={label}
                        min={min}
                        max={max}
                        value={Number(snapshot.adjustments[key])}
                        onChange={(v) => updateAdjustments({ [key]: v }, false)}
                        onCommit={() => onCommitSnapshot(snapshot, true)}
                      />
                    ))}
                  </div>
                </div>

                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-zinc-400 dark:text-zinc-500 mb-2">
                    {t.color.detail}
                  </div>
                  <div className="space-y-3">
                    {(
                      [
                        ['clarity', t.color.clarity, -100, 100],
                        ['structure', t.color.structure, 0, 100],
                        ['noiseReduction', t.color.noiseReduction, 0, 100],
                      ] as Array<[keyof AdjustmentsState, string, number, number]>
                    ).map(([key, label, min, max]) => (
                      <AdjustSlider
                        key={key}
                        label={label}
                        min={min}
                        max={max}
                        value={Number(snapshot.adjustments[key])}
                        onChange={(v) => updateAdjustments({ [key]: v }, false)}
                        onCommit={() => onCommitSnapshot(snapshot, true)}
                      />
                    ))}
                  </div>
                </div>

                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-zinc-400 dark:text-zinc-500 mb-2">
                    {t.color.effects}
                  </div>
                  <div className="space-y-3">
                    {(
                      [
                        ['vignette', t.color.vignette, 0, 100],
                        ['blur', t.color.blur, 0, 100],
                      ] as Array<[keyof AdjustmentsState, string, number, number]>
                    ).map(([key, label, min, max]) => (
                      <AdjustSlider
                        key={key}
                        label={label}
                        min={min}
                        max={max}
                        value={Number(snapshot.adjustments[key])}
                        onChange={(v) => updateAdjustments({ [key]: v }, false)}
                        onCommit={() => onCommitSnapshot(snapshot, true)}
                      />
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* 3. FILM FILTERS */}
            {activeTool === 'filters' && (
              <div className="space-y-4">
                <div>
                  <div className="flex justify-between text-xs mb-1.5">
                    <span className="text-zinc-500 dark:text-zinc-400">{t.filters.intensity}</span>
                    <span className="font-mono tabular-nums">
                      {snapshot.adjustments.filterIntensity}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={snapshot.adjustments.filterIntensity}
                    onChange={(e) =>
                      updateAdjustments({ filterIntensity: Number(e.target.value) }, false)
                    }
                    className="w-full studio-slider"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  {filterKeys.map((fk) => {
                    const active = snapshot.adjustments.filterId === fk;
                    return (
                      <button
                        key={fk}
                        type="button"
                        onClick={() => updateAdjustments({ filterId: fk }, true)}
                        className={`p-3 rounded-lg text-xs font-medium text-start border transition-colors cursor-pointer ${
                          active
                            ? 'bg-amber-500/15 border-amber-500 text-amber-600 dark:text-amber-300'
                            : 'border-zinc-200 dark:border-white/10 hover:bg-zinc-100 dark:hover:bg-white/5'
                        }`}
                      >
                        {t.filters.items[fk]}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* 4. LAYERS & MASKS */}
            {activeTool === 'layers' && (
              <div className="space-y-4">
                <input
                  ref={layerFileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleAddOverlayLayer}
                  className="hidden"
                />
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => layerFileInputRef.current?.click()}
                    className="py-2 px-3 rounded-lg text-xs font-medium border border-zinc-200 dark:border-white/10 hover:border-amber-500/50 cursor-pointer"
                  >
                    + {t.layers.addOverlay}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      handleSetManualBackground(SAMPLE_IMAGES.bgSavannahLion, 'Savannah Lion')
                    }
                    className="py-2 px-3 rounded-lg text-xs font-medium border border-zinc-200 dark:border-white/10 hover:border-amber-500/50 cursor-pointer"
                  >
                    + {t.layers.addBackground}
                  </button>
                </div>

                {activeLayer && (
                  <div className="p-3 rounded-lg border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-[#0B0D10] space-y-3">
                    <div className="text-xs font-semibold truncate">{activeLayer.name}</div>
                    <div>
                      <div className="flex justify-between text-xs mb-1">
                        <span className="text-zinc-500">{t.layers.opacity}</span>
                        <span className="font-mono tabular-nums">
                          {Math.round(activeLayer.opacity * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={Math.round(activeLayer.opacity * 100)}
                        onChange={(e) =>
                          updateLayer(activeLayer.id, { opacity: Number(e.target.value) / 100 })
                        }
                        className="w-full studio-slider"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-zinc-500 mb-1">
                        {t.layers.blendMode}
                      </label>
                      <select
                        value={activeLayer.blendMode}
                        onChange={(e) =>
                          updateLayer(
                            activeLayer.id,
                            { blendMode: e.target.value as BlendMode },
                            true
                          )
                        }
                        className="w-full rounded-lg border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#13161B] px-2.5 py-1.5 text-xs"
                      >
                        <option value="source-over">Normal</option>
                        <option value="multiply">Multiply</option>
                        <option value="screen">Screen</option>
                        <option value="overlay">Overlay</option>
                        <option value="soft-light">Soft Light</option>
                      </select>
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      <label className="text-[11px] text-zinc-500">
                        {t.layers.scale}
                        <input
                          type="range"
                          min={30}
                          max={200}
                          value={Math.round(activeLayer.scale * 100)}
                          onChange={(e) =>
                            updateLayer(activeLayer.id, { scale: Number(e.target.value) / 100 })
                          }
                          className="w-full studio-slider mt-1"
                        />
                      </label>
                      <label className="text-[11px] text-zinc-500">
                        {t.layers.offsetX}
                        <input
                          type="range"
                          min={-50}
                          max={50}
                          value={Math.round(activeLayer.offsetX * 100)}
                          onChange={(e) =>
                            updateLayer(activeLayer.id, { offsetX: Number(e.target.value) / 100 })
                          }
                          className="w-full studio-slider mt-1"
                        />
                      </label>
                      <label className="text-[11px] text-zinc-500">
                        {t.layers.offsetY}
                        <input
                          type="range"
                          min={-50}
                          max={50}
                          value={Math.round(activeLayer.offsetY * 100)}
                          onChange={(e) =>
                            updateLayer(activeLayer.id, { offsetY: Number(e.target.value) / 100 })
                          }
                          className="w-full studio-slider mt-1"
                        />
                      </label>
                    </div>
                    {activeLayer.maskDataUrl && (
                      <button
                        type="button"
                        onClick={() => updateLayer(activeLayer.id, { maskDataUrl: undefined }, true)}
                        className="w-full py-1.5 rounded text-xs text-red-500 border border-red-500/30 hover:bg-red-500/10 cursor-pointer"
                      >
                        {t.layers.clearMask}
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* 5. RETOUCH & MASKING BRUSH */}
            {activeTool === 'retouch' && (
              <div className="space-y-4">
                <p className="text-xs text-zinc-500 dark:text-zinc-400">{t.retouch.hint}</p>
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-zinc-500 dark:text-zinc-400">
                    {t.retouch.brushMode}
                  </label>
                  {(
                    [
                      'skin_smooth',
                      'blemish_heal',
                      'dodge',
                      'burn',
                      'hair_beard_detail',
                      'mask_hide',
                      'mask_reveal',
                    ] as RetouchBrushMode[]
                  ).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setBrushMode(m)}
                      className={`w-full text-start px-3 py-2 rounded-lg text-xs font-medium border cursor-pointer ${
                        brushMode === m
                          ? 'bg-amber-500/15 border-amber-500 text-amber-600 dark:text-amber-300'
                          : 'border-zinc-200 dark:border-white/10 hover:bg-zinc-100 dark:hover:bg-white/5'
                      }`}
                    >
                      {t.retouch.modes[m]}
                    </button>
                  ))}
                </div>

                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="text-zinc-500">{t.retouch.brushSize}</span>
                    <span className="font-mono tabular-nums">{brushSize}px</span>
                  </div>
                  <input
                    type="range"
                    min={10}
                    max={140}
                    value={brushSize}
                    onChange={(e) => setBrushSize(Number(e.target.value))}
                    className="w-full studio-slider"
                  />
                </div>

                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="text-zinc-500">{t.retouch.brushStrength}</span>
                    <span className="font-mono tabular-nums">{brushStrength}%</span>
                  </div>
                  <input
                    type="range"
                    min={10}
                    max={100}
                    value={brushStrength}
                    onChange={(e) => setBrushStrength(Number(e.target.value))}
                    className="w-full studio-slider"
                  />
                </div>

                <button
                  type="button"
                  onClick={() => {
                    if (retouchBufferRef.current) {
                      retouchBufferRef.current
                        .getContext('2d')
                        ?.clearRect(0, 0, retouchBufferRef.current.width, retouchBufferRef.current.height);
                    }
                    onCommitSnapshot({ ...snapshot, retouchOverlayDataUrl: undefined }, true);
                  }}
                  className="w-full inline-flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs border border-zinc-200 dark:border-white/10 hover:border-red-500/50 cursor-pointer"
                >
                  <Eraser className="w-3.5 h-3.5" />
                  <span>{t.retouch.clearRetouch}</span>
                </button>
              </div>
            )}

            {/* 5b. BACKGROUND STUDIO (local preset library + local/AI blending) */}
            {activeTool === 'background' && (
              <div className="space-y-4">
                <div>
                  <h3 className="text-sm font-semibold">{t.bgStudio.title}</h3>
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-1">
                    {t.bgStudio.presets} · {BACKGROUND_PRESETS.length}
                  </p>
                </div>

                <input
                  type="text"
                  value={bgSearch}
                  onChange={(e) => setBgSearch(e.target.value)}
                  placeholder={t.bgStudio.searchPlaceholder}
                  className="w-full rounded-lg border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-[#0B0D10] px-3 py-2 text-xs"
                />

                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => setBgCategory(null)}
                    className={`px-2.5 py-1 rounded-full text-[11px] font-medium border cursor-pointer ${
                      bgCategory === null
                        ? 'bg-amber-500/15 border-amber-500 text-amber-600 dark:text-amber-300'
                        : 'border-zinc-200 dark:border-white/10 hover:bg-zinc-100 dark:hover:bg-white/5'
                    }`}
                  >
                    {t.bgStudio.allCategories}
                  </button>
                  {BACKGROUND_CATEGORIES.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setBgCategory(cat === bgCategory ? null : cat)}
                      className={`px-2.5 py-1 rounded-full text-[11px] font-medium border cursor-pointer ${
                        bgCategory === cat
                          ? 'bg-amber-500/15 border-amber-500 text-amber-600 dark:text-amber-300'
                          : 'border-zinc-200 dark:border-white/10 hover:bg-zinc-100 dark:hover:bg-white/5'
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-3 gap-2 max-h-64 overflow-y-auto pe-1">
                  {filteredPresets.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setSelectedPresetId(p.id)}
                      title={p.name}
                      className={`rounded-lg overflow-hidden border cursor-pointer ${
                        selectedPresetId === p.id
                          ? 'border-amber-500 ring-1 ring-amber-500'
                          : 'border-zinc-200 dark:border-white/10 hover:border-amber-500/40'
                      }`}
                    >
                      <img
                        src={bgThumbs[p.id]}
                        alt={p.name}
                        className="w-full aspect-square object-cover"
                      />
                      <div className="px-1 py-1 text-[10px] truncate text-center">{p.name}</div>
                    </button>
                  ))}
                  {filteredPresets.length === 0 && (
                    <p className="col-span-3 text-xs text-zinc-500 py-4 text-center">
                      {t.bgStudio.searchPlaceholder}
                    </p>
                  )}
                </div>

                <label className="flex items-center justify-between p-3 rounded-lg border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-[#0B0D10] cursor-pointer">
                  <span className="text-xs font-medium">{t.bgStudio.matchLighting}</span>
                  <input
                    type="checkbox"
                    checked={bgMatchLighting}
                    onChange={(e) => setBgMatchLighting(e.target.checked)}
                    className="accent-amber-500 w-4 h-4"
                  />
                </label>

                <div className="space-y-2">
                  <button
                    type="button"
                    disabled={bgBusy || !selectedPreset}
                    onClick={() => selectedPreset && handleLocalBgReplace(selectedPreset)}
                    className="w-full py-2.5 px-4 rounded-lg text-xs font-semibold bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-zinc-950 cursor-pointer"
                  >
                    {bgBusy ? t.bgStudio.processing : t.bgStudio.applyLocal}
                  </button>
                  <button
                    type="button"
                    disabled={!aiMasterEnabled || aiBusy || bgBusy || !selectedPreset}
                    onClick={() => selectedPreset && handleAiBgReplace(selectedPreset)}
                    className="w-full py-2.5 px-4 rounded-lg text-xs font-semibold border border-amber-500/50 text-amber-600 dark:text-amber-300 hover:bg-amber-500/10 disabled:opacity-50 cursor-pointer"
                  >
                    {aiBusy ? t.messages.loading : t.bgStudio.applyAi}
                  </button>
                  <button
                    type="button"
                    disabled={!selectedPreset}
                    onClick={() =>
                      selectedPreset &&
                      handleSetManualBackground(bgThumbs[selectedPreset.id], selectedPreset.name)
                    }
                    className="w-full py-2 px-4 rounded-lg text-xs font-medium border border-zinc-200 dark:border-white/10 hover:bg-zinc-100 dark:hover:bg-white/5 disabled:opacity-50 cursor-pointer"
                  >
                    {t.bgStudio.useInBackground}
                  </button>
                </div>
              </div>
            )}

            {/* 6. AI FACE, HAIR & BEARD */}
            {activeTool === 'ai_face' && aiMasterEnabled && (
              <div className="space-y-4">
                <div>
                  <h3 className="text-sm font-semibold">{t.aiFace.title}</h3>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
                    {t.aiFace.identityDesc}
                  </p>
                </div>

                <label className="flex items-center justify-between p-3 rounded-lg border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-[#0B0D10] cursor-pointer">
                  <span className="text-xs font-medium">{t.aiFace.identityLock}</span>
                  <input
                    type="checkbox"
                    checked={preserveFace}
                    onChange={(e) => setPreserveFace(e.target.checked)}
                    className="accent-amber-500 w-4 h-4"
                  />
                </label>

                <button
                  type="button"
                  disabled={aiBusy}
                  onClick={() => handleAiAnalyze('hair_beard_detail')}
                  className="w-full py-2 px-3 rounded-lg text-xs font-semibold border border-amber-500/50 text-amber-600 dark:text-amber-300 hover:bg-amber-500/10 cursor-pointer"
                >
                  {aiBusy ? t.messages.loading : t.aiFace.analyzeBtn}
                </button>

                <div className="space-y-1.5">
                  <div className="text-xs font-medium text-zinc-500">{t.aiFace.presetsLabel}</div>
                  {(
                    [
                      'beardTrim',
                      'hairVolume',
                      'studioRelight',
                      'cleanGroom',
                    ] as Array<keyof typeof t.aiFace.presets>
                  ).map((pk) => (
                    <button
                      key={pk}
                      type="button"
                      onClick={() => setFacePrompt(t.aiFace.presets[pk])}
                      className="w-full text-start px-3 py-2 rounded-lg text-xs border border-zinc-200 dark:border-white/10 hover:border-amber-500/50 cursor-pointer"
                    >
                      {t.aiFace.presets[pk]}
                    </button>
                  ))}
                </div>

                <div>
                  <label className="block text-xs font-medium text-zinc-500 mb-1.5">
                    {t.aiFace.promptLabel}
                  </label>
                  <textarea
                    rows={3}
                    value={facePrompt}
                    onChange={(e) => setFacePrompt(e.target.value)}
                    placeholder={t.aiFace.promptPlaceholder}
                    className="w-full rounded-lg border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-[#0B0D10] p-2.5 text-xs"
                  />
                </div>

                <button
                  type="button"
                  disabled={aiBusy || !facePrompt.trim()}
                  onClick={() => handleAiEdit('face_hair_beard', facePrompt)}
                  className="w-full py-2.5 px-4 rounded-lg text-xs font-semibold bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-zinc-950 cursor-pointer"
                >
                  {aiBusy ? t.messages.loading : t.aiFace.applyBtn}
                </button>
              </div>
            )}

            {/* 7. AI COMPOSITING & BACKGROUNDS */}
            {activeTool === 'ai_composite' && aiMasterEnabled && (
              <div className="space-y-4">
                <h3 className="text-sm font-semibold">{t.aiComposite.title}</h3>

                <div className="space-y-2">
                  <div className="text-xs font-medium text-zinc-500">{t.aiComposite.bgPresets}</div>
                  <div className="grid grid-cols-3 gap-2">
                    {[
                      { url: SAMPLE_IMAGES.bgSavannahLion, label: t.aiComposite.lionPreset },
                      { url: SAMPLE_IMAGES.bgAtelierParis, label: t.aiComposite.parisPreset },
                      { url: SAMPLE_IMAGES.bgDesertDunes, label: t.aiComposite.desertPreset },
                    ].map((bg) => (
                      <button
                        key={bg.url}
                        type="button"
                        onClick={() => setCompositeBgUrl(bg.url)}
                        className={`rounded-lg overflow-hidden border text-center cursor-pointer ${
                          compositeBgUrl === bg.url
                            ? 'border-amber-500 ring-1 ring-amber-500'
                            : 'border-zinc-200 dark:border-white/10'
                        }`}
                      >
                        <img
                          src={bg.url}
                          alt={bg.label}
                          referrerPolicy="no-referrer"
                          className="w-full h-14 object-cover"
                        />
                        <div className="px-1 py-1 text-[10px] truncate">{bg.label}</div>
                      </button>
                    ))}
                  </div>
                </div>

                <input
                  ref={bgFileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    const dataUrl = await fileToOptimizedDataUrl(f, 1600);
                    setCompositeBgUrl(dataUrl);
                    e.target.value = '';
                  }}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => bgFileInputRef.current?.click()}
                  className="w-full py-2 px-3 rounded-lg text-xs border border-zinc-200 dark:border-white/10 hover:border-amber-500/50 cursor-pointer"
                >
                  {t.aiComposite.uploadBg}
                </button>

                <div>
                  <label className="block text-xs font-medium text-zinc-500 mb-1.5">
                    {t.aiComposite.instructionLabel}
                  </label>
                  <textarea
                    rows={3}
                    value={compositeInstruction}
                    onChange={(e) => setCompositeInstruction(e.target.value)}
                    placeholder={t.aiComposite.instructionPlaceholder}
                    className="w-full rounded-lg border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-[#0B0D10] p-2.5 text-xs"
                  />
                </div>

                <div className="space-y-2">
                  <button
                    type="button"
                    disabled={aiBusy}
                    onClick={handleAiComposite}
                    className="w-full py-2.5 px-4 rounded-lg text-xs font-semibold bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-zinc-950 cursor-pointer"
                  >
                    {aiBusy ? t.messages.loading : t.aiComposite.applyAiComposite}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSetManualBackground(compositeBgUrl, 'Backdrop Layer')}
                    className="w-full py-2 px-4 rounded-lg text-xs font-medium border border-zinc-200 dark:border-white/10 hover:bg-zinc-100 dark:hover:bg-white/5 cursor-pointer"
                  >
                    {t.aiComposite.applyManualComposite}
                  </button>
                </div>
              </div>
            )}

            {/* 8. GENERATIVE AI, STYLE TRANSFER & OBJECT REMOVAL */}
            {activeTool === 'ai_generate' && aiMasterEnabled && (
              <div className="space-y-4">
                <h3 className="text-sm font-semibold">{t.aiGenerate.title}</h3>
                <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-zinc-100 dark:bg-[#0B0D10]">
                  {(
                    [
                      ['textToImage', t.aiGenerate.textToImage],
                      ['styleTransfer', t.aiGenerate.styleTransfer],
                      ['objectRemove', t.aiGenerate.objectRemove],
                    ] as const
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setGenSubmode(id)}
                      className={`py-1.5 px-1 rounded text-[11px] font-medium cursor-pointer ${
                        genSubmode === id
                          ? 'bg-white dark:bg-[#1E232B] text-zinc-900 dark:text-zinc-50 shadow-sm'
                          : 'text-zinc-500'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                {genSubmode === 'objectRemove' && (
                  <p className="text-xs text-amber-600 dark:text-amber-300 bg-amber-500/10 p-2.5 rounded-lg">
                    {t.aiGenerate.maskNote}
                  </p>
                )}

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-xs text-zinc-500 mb-1">
                      {t.aiGenerate.resolution}
                    </label>
                    <select
                      value={aiResolution}
                      onChange={(e) => setAiResolution(e.target.value as ResolutionOption)}
                      className="w-full rounded-lg border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-[#0B0D10] px-2.5 py-1.5 text-xs font-mono"
                    >
                      <option value="1K">1K</option>
                      <option value="2K">2K</option>
                      <option value="4K">4K</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs text-zinc-500 mb-1">
                      {t.aiGenerate.aspectRatio}
                    </label>
                    <select
                      value={aiAspectRatio}
                      onChange={(e) => setAiAspectRatio(e.target.value as AspectRatioOption)}
                      className="w-full rounded-lg border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-[#0B0D10] px-2.5 py-1.5 text-xs font-mono"
                    >
                      <option value="3:4">3:4</option>
                      <option value="1:1">1:1</option>
                      <option value="4:3">4:3</option>
                      <option value="9:16">9:16</option>
                      <option value="16:9">16:9</option>
                      <option value="4:5">4:5</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-zinc-500 mb-1.5">
                    {t.aiGenerate.promptLabel}
                  </label>
                  <textarea
                    rows={3}
                    value={genPrompt}
                    onChange={(e) => setGenPrompt(e.target.value)}
                    placeholder={t.aiGenerate.promptPlaceholder}
                    className="w-full rounded-lg border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-[#0B0D10] p-2.5 text-xs"
                  />
                </div>

                <button
                  type="button"
                  disabled={aiBusy || !genPrompt.trim()}
                  onClick={handleAiGenerate}
                  className="w-full py-2.5 px-4 rounded-lg text-xs font-semibold bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-zinc-950 cursor-pointer"
                >
                  {aiBusy ? t.messages.loading : t.aiGenerate.runBtn}
                </button>
              </div>
            )}
          </div>
        </aside>

        {/* Central Canvas Viewport */}
        <main className="flex-1 flex flex-col min-w-0 min-h-0 bg-zinc-200/70 dark:bg-[#0B0D10] relative overflow-hidden">
          <div className="flex-1 flex items-center justify-center p-4 md:p-8 overflow-auto">
            <div className="relative inline-flex items-center justify-center rounded-lg overflow-hidden shadow-2xl border border-zinc-300 dark:border-white/10 canvas-checkerboard max-w-full max-h-full">
              <canvas
                ref={mainCanvasRef}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerLeave={() => {
                  setCursorPos(null);
                  handlePointerUp();
                }}
                className={`max-w-full max-h-[55vh] sm:max-h-[65vh] lg:max-h-[75vh] w-auto h-auto block ${
                  activeTool === 'retouch' ? 'cursor-crosshair' : 'cursor-default'
                }`}
              />

              {/* Before/After Comparison Overlay */}
              {compareMode && (
                <>
                  <div
                    className="absolute inset-y-0 start-0 overflow-hidden pointer-events-none"
                    style={{ width: `${compareSplit}%` }}
                  >
                    <canvas
                      ref={beforeCanvasRef}
                      className="max-w-none h-full w-auto block"
                    />
                  </div>
                  <div
                    className="absolute inset-y-0 w-0.5 bg-amber-400 pointer-events-none"
                    style={{ insetInlineStart: `${compareSplit}%` }}
                  />
                  <input
                    type="range"
                    min={5}
                    max={95}
                    value={compareSplit}
                    onChange={(e) => setCompareSplit(Number(e.target.value))}
                    className="absolute bottom-3 inset-x-6 z-20 accent-amber-500 cursor-ew-resize"
                    aria-label={t.toolbar.compare}
                  />
                </>
              )}

              {/* Live Brush Cursor Ring */}
              {activeTool === 'retouch' && cursorPos && (
                <div
                  className="pointer-events-none absolute rounded-full border border-amber-400/90"
                  style={{
                    width: brushSize,
                    height: brushSize,
                    left: cursorPos.x - brushSize / 2,
                    top: cursorPos.y - brushSize / 2,
                  }}
                />
              )}
            </div>
          </div>

          {/* Unboxed Canvas Metadata Footer Strip */}
          <div className="h-9 px-4 border-t border-zinc-200 dark:border-white/10 bg-white dark:bg-[#0F1216] flex items-center justify-between text-xs text-zinc-500 dark:text-zinc-400 shrink-0">
            <div className="flex items-center gap-2 font-mono tabular-nums">
              <span>
                {canvasDimensions.width} × {canvasDimensions.height} px
              </span>
              <span aria-hidden="true">·</span>
              <span>
                {snapshot.transform.aspectRatio === 'original'
                  ? t.crop.original
                  : snapshot.transform.aspectRatio === 'free'
                  ? t.crop.free
                  : snapshot.transform.aspectRatio}
              </span>
              <span aria-hidden="true">·</span>
              <span>{snapshot.layers.length} layers</span>
            </div>
            <div className="text-[11px]">
              {aiMasterEnabled ? t.modes.aiEnabled : t.modes.manualOnly}
            </div>
          </div>
        </main>

        {/* Right Inspector: Histogram & Layer Stack */}
        <aside className="hidden xl:flex w-72 border-s border-zinc-200 dark:border-white/10 bg-white dark:bg-[#13161B] flex-col min-h-0 shrink-0">
          <div className="p-4 border-b border-zinc-200 dark:border-white/10">
            <div className="text-xs font-medium text-zinc-500 dark:text-zinc-400 mb-2">
              {t.layers.histogram}
            </div>
            <canvas
              ref={histogramCanvasRef}
              width={240}
              height={76}
              className="w-full h-20 rounded-lg border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-[#0B0D10]"
            />
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                {t.layers.title}
              </span>
            </div>

            {snapshot.layers.map((layer) => {
              const isSelected = layer.id === snapshot.activeLayerId;
              return (
                <div
                  key={layer.id}
                  onClick={() => onCommitSnapshot({ ...snapshot, activeLayerId: layer.id }, false)}
                  className={`flex items-center gap-2.5 p-2 rounded-lg border cursor-pointer transition-colors ${
                    isSelected
                      ? 'border-amber-500/60 bg-amber-500/10'
                      : 'border-zinc-200 dark:border-white/10 hover:bg-zinc-50 dark:hover:bg-white/5'
                  }`}
                >
                  <img
                    src={layer.imageDataUrl}
                    alt={layer.name}
                    referrerPolicy="no-referrer"
                    className="w-9 h-9 rounded object-cover shrink-0 bg-zinc-900"
                  />
                  <div className="flex-1 min-w-0">
                    <div className="text-xs font-medium truncate">{layer.name}</div>
                    <div className="text-[11px] font-mono tabular-nums text-zinc-500">
                      {Math.round(layer.opacity * 100)}% · {layer.blendMode}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      updateLayer(layer.id, { visible: !layer.visible }, true);
                    }}
                    className="p-1 text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 cursor-pointer"
                    aria-label={t.layers.visible}
                  >
                    {layer.visible ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                  </button>
                  {snapshot.layers.length > 1 && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        const remaining = snapshot.layers.filter((l) => l.id !== layer.id);
                        onCommitSnapshot(
                          {
                            ...snapshot,
                            layers: remaining,
                            activeLayerId: remaining[0]?.id ?? '',
                          },
                          true
                        );
                      }}
                      className="p-1 text-zinc-400 hover:text-red-500 cursor-pointer"
                      aria-label={t.layers.removeLayer}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </aside>
      </div>
    </div>
  );
};
