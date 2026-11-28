export type Language = 'ar' | 'en' | 'fr';

export type NavTab = 'editor' | 'projects' | 'security' | 'account';

export type ToolCategory =
  | 'crop'
  | 'color'
  | 'filters'
  | 'layers'
  | 'retouch'
  | 'ai_face'
  | 'ai_composite'
  | 'ai_generate';

export type BlendMode = 'source-over' | 'multiply' | 'screen' | 'overlay' | 'soft-light';

export type RetouchBrushMode =
  | 'mask_hide'
  | 'mask_reveal'
  | 'skin_smooth'
  | 'blemish_heal'
  | 'dodge'
  | 'burn'
  | 'hair_beard_detail';

export type AspectRatioOption = 'original' | '1:1' | '3:4' | '4:3' | '9:16' | '16:9';
export type ResolutionOption = '1K' | '2K' | '4K';

export interface AdjustmentsState {
  exposure: number; // -100 to 100
  contrast: number; // -100 to 100
  saturation: number; // -100 to 100
  temperature: number; // -100 to 100
  tint: number; // -100 to 100
  highlights: number; // -100 to 100
  shadows: number; // -100 to 100
  clarity: number; // 0 to 100
  vignette: number; // 0 to 100
  filterId: string;
  filterIntensity: number; // 0 to 100
}

export interface TransformState {
  rotationDeg: number; // -45 to 45 fine
  quarterTurns: number; // 0, 1, 2, 3
  flipH: boolean;
  flipV: boolean;
  crop: {
    x: number; // 0..1 normalized
    y: number;
    w: number;
    h: number;
  };
  aspectRatio: AspectRatioOption;
}

export interface StudioLayer {
  id: string;
  name: string;
  kind: 'subject' | 'background' | 'overlay';
  imageDataUrl: string;
  visible: boolean;
  opacity: number; // 0..1
  blendMode: BlendMode;
  scale: number; // 0.3..2.5
  offsetX: number; // -0.5..0.5
  offsetY: number; // -0.5..0.5
  maskDataUrl?: string; // PNG alpha mask where black=hidden, transparent/white=visible
}

export interface EditorSnapshot {
  layers: StudioLayer[];
  activeLayerId: string;
  adjustments: AdjustmentsState;
  transform: TransformState;
  retouchOverlayDataUrl?: string; // baked retouch strokes canvas layer
}

export interface AuthUser {
  id: string;
  email: string;
  displayName: string;
  role: 'user' | 'admin';
  createdAt: string;
}

export interface SavedProjectSummary {
  id: string;
  owner_id: string;
  title: string;
  thumbnail_data: string;
  width: number;
  height: number;
  aspect_ratio: string;
  created_at: string;
  updated_at: string;
}

export interface SecurityPosture {
  httpsEnforced: boolean;
  debugModeDisabled: boolean;
  geminiKeyConfiguredOnServer: boolean;
  hasAdminClaimed: boolean;
  adminPasscodeConfigured: boolean;
  controls: Record<string, boolean>;
}
