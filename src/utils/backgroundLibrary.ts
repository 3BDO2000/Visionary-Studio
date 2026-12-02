export type BackgroundStyle =
  | 'gradient'
  | 'radialSpot'
  | 'mesh'
  | 'bokeh'
  | 'horizon'
  | 'bands'
  | 'spotlight'
  | 'aurora';

export interface BackgroundPreset {
  id: string;
  name: string;
  category: string;
  style: BackgroundStyle;
  colors: string[];
}

// name|category|style|color1;color2(;color3)
const PRESET_DATA = `
Studio White|Studio|gradient|#F5F5F4;#E7E5E4
Studio Grey|Studio|radialSpot|#D4D4D8;#A1A1AA
Studio Black|Studio|radialSpot|#3F3F46;#09090B
Warm Grey Backdrop|Studio|gradient|#D6D3D1;#78716C
Charcoal Vignette|Studio|spotlight|#52525B;#18181B
Soft White Sweep|Studio|gradient|#FFFFFF;#E4E4E7
Bronze Spotlight|Studio|spotlight|#B98A4B;#1C1310
Ivory Glow|Studio|radialSpot|#FDF6EC;#E8D9C0
Infinite Grey|Studio|gradient|#9CA3AF;#4B5563
Rose Studio|Studio|radialSpot|#FADADD;#E8A0A8
Sky Blue Backdrop|Studio|gradient|#BAE6FD;#7DD3FC
Sage Backdrop|Studio|gradient|#D1DCc8;#A3B18A
Terracotta Wall|Studio|gradient|#E8A87C;#C1663E
Navy Seamless|Studio|radialSpot|#1E3A5F;#0A1420
Emerald Sweep|Studio|radialSpot|#10B981;#064E3B
Warm Beige|Studio|gradient|#F5EBDC;#E0CDB4
Purple Velvet|Studio|radialSpot|#7C5CBF;#2D1B4E
Teal Studio|Studio|radialSpot|#14B8A6;#134E4A
Crimson Drape|Studio|gradient|#DC2626;#7F1D1D
Golden Silk|Studio|gradient|#FCD34D;#B45309
Alps Dawn|Nature|gradient|#FDBA74;#7C3AED
Forest Mist|Nature|gradient|#A7C4A0;#2D4A2B
Autumn Grove|Nature|gradient|#F59E0B;#92400E
Cherry Blossom|Nature|gradient|#FBCFE8;#F472B6
Lavender Fields|Nature|gradient|#C4B5FD;#7C3AED
Misty Mountains|Nature|mesh|#94A3B8;#475569;#E2E8F0
Deep Forest|Nature|gradient|#14532D;#052E16
Desert Dunes|Nature|gradient|#FBBF24;#B45309
Ocean Breeze|Nature|gradient|#67E8F9;#0E7490
Bamboo Grove|Nature|gradient|#BEF264;#3F6212
Savanna Plains|Nature|gradient|#FDE68A;#D97706
Arctic Frost|Nature|gradient|#E0F2FE;#7DD3FC
Volcanic Ridge|Nature|gradient|#EF4444;#1C1917
Redwood Canyon|Nature|gradient|#7C2D12;#431407
Meadow Sunrise|Nature|radialSpot|#FDE047;#65A30D
Northern Pines|Nature|gradient|#166534;#022C22
Bluebell Wood|Nature|bokeh|#818CF8;#312E81
Sakura Petals|Nature|bokeh|#F9A8D4;#BE185D
Golden Wheat|Nature|gradient|#FCD34D;#A16207
Tropic Foliage|Nature|gradient|#22C55E;#14532D
Coral Reef|Nature|bokeh|#F472B6;#0891B2
Moss Valley|Nature|gradient|#84CC16;#365314
Peaks at Dusk|Nature|mesh|#6366F1;#312E81;#F59E0B
Riverstone|Nature|gradient|#A8A29E;#44403C
Sahara Gold|Nature|gradient|#F59E0B;#78350F
Evergreen Hills|Nature|mesh|#4D7C0F;#1A2E05;#A3E635
Lagoon Water|Water|gradient|#22D3EE;#0369A1
Deep Ocean|Water|gradient|#0284C7;#0C4A6E
Tide Pools|Water|bokeh|#2DD4BF;#155E75
Stormy Seas|Water|mesh|#475569;#1E293B;#94A3B8
Waterfall Mist|Water|gradient|#BAE6FD;#0369A1
Calm Lake Dawn|Water|horizon|#FDBA74;#0C4A6E
Tropical Shallows|Water|gradient|#7DD3FC;#0891B2
Aqua Ripple|Water|bands|#67E8F9;#155E75
Midnight Ocean|Water|gradient|#1E40AF;#020617
Sea Foam|Water|gradient|#CCFBF1;#14B8A6
City Skyline|Urban|horizon|#818CF8;#0F172A
Neon Streets|Urban|bokeh|#EC4899;#7C3AED
Rainy Asphalt|Urban|gradient|#334155;#0F172A
Subway Tiles|Urban|bands|#E5E7EB;#6B7280
Brick Loft|Urban|gradient|#C2410C;#7C2D12
Rooftop Dusk|Urban|horizon|#F97316;#1E1B4B
Concrete Minimal|Urban|gradient|#D4D4D8;#52525B
Night Traffic|Urban|bokeh|#F59E0B;#DC2626
Bridge at Dusk|Urban|horizon|#F472B6;#312E81
Downtown Blue|Urban|gradient|#3B82F6;#172554
Industrial Steel|Urban|gradient|#9CA3AF;#27272A
Cafe Window|Urban|radialSpot|#FDE68A;#78350F
Metro Lights|Urban|bokeh|#22D3EE;#4C1D95
Warehouse Glass|Urban|gradient|#A5B4FC;#1E1B4B
Urban Twilight|Urban|horizon|#C084FC;#0F172A
Golden Gate Fog|Urban|gradient|#FCA5A5;#7F1D1D
Sunset Boulevard|Urban|horizon|#FB923C;#4C1D95
Aurora Borealis|Sky|aurora|#34D399;#6366F1;#020617
Starry Night|Sky|gradient|#1E1B4B;#020617
Sunset Blaze|Sky|gradient|#FB923C;#BE185D
Cloud Nine|Sky|radialSpot|#F8FAFC;#93C5FD
Cotton Candy Sky|Sky|gradient|#F9A8D4;#A5F3FC
Storm Clouds|Sky|mesh|#64748B;#1E293B;#CBD5E1
Full Moon Rise|Sky|spotlight|#E2E8F0;#0F172A
Dawn Break|Sky|horizon|#FDE68A;#7C3AED
Solar Flare|Sky|radialSpot|#FDE047;#B45309
Nebula Dreams|Sky|aurora|#A78BFA;#EC4899;#020617
Pastel Sunrise|Sky|horizon|#FBCFE8;#818CF8
Twilight Zone|Sky|gradient|#6366F1;#020617
Golden Hour|Sky|radialSpot|#FBBF24;#92400E
Blue Hour|Sky|gradient|#60A5FA;#1E3A8A
Space Deep Field|Sky|bokeh|#818CF8;#020617
Crimson Sunset|Sky|horizon|#EF4444;#450A0A
Silk Smooth|Abstract|gradient|#E879F9;#4F46E5
Liquid Gold|Abstract|mesh|#FBBF24;#B45309;#FDE68A
Coral Gradient|Abstract|gradient|#FB7185;#F97316
Electric Blue|Abstract|radialSpot|#38BDF8;#1D4ED8
Velvet Waves|Abstract|bands|#7C3AED;#2E1065
Prism Light|Abstract|aurora|#F87171;#60A5FA;#4ADE80
Chrome Silver|Abstract|gradient|#F1F5F9;#64748B
Rose Gold|Abstract|gradient|#FDA4AF;#BE123C
Emerald Silk|Abstract|bands|#10B981;#064E3B
Ink in Water|Abstract|mesh|#1E293B;#475569;#94A3B8
Candy Pop|Abstract|bokeh|#F472B6;#FDE047
Midnight Oil|Abstract|gradient|#1E293B;#020617
Marble White|Abstract|gradient|#FFFFFF;#CBD5E1
Molten Lava|Abstract|mesh|#F97316;#450A0A;#FCD34D
Frozen Glass|Abstract|gradient|#E0F2FE;#38BDF8
Copper Rust|Abstract|gradient|#D97706;#7C2D12
Ultraviolet|Abstract|aurora|#8B5CF6;#EC4899;#312E81
Graphite Dust|Abstract|bokeh|#71717A;#18181B
Papaya Punch|Abstract|gradient|#FDBA74;#EA580C
Wildflower|Floral|bokeh|#FDE047;#F472B6
Sunflower Field|Floral|gradient|#FACC15;#A16207
Rose Garden|Floral|bokeh|#F43F5E;#881337
White Lilies|Floral|gradient|#FFFFFF;#A3E635
Tulip Festival|Floral|mesh|#EF4444;#FDE047;#A855F7
Orchid Dream|Floral|radialSpot|#E879F9;#701A75
Dried Petals|Floral|gradient|#D6BFA8;#7C5E43
Botanical Leaves|Floral|gradient|#4ADE80;#166534
Peony Blush|Floral|radialSpot|#FCC6D0;#D96A7B
Marigold Glow|Floral|bokeh|#FB923C;#C2410C
Snowy Pines|Seasonal|gradient|#E2E8F0;#1E293B
Autumn Leaves|Seasonal|bokeh|#F97316;#7C2D12
Summer Beach|Seasonal|horizon|#FDE047;#0284C7
Spring Bloom|Seasonal|bokeh|#F9A8D4;#84CC16
Winter Frost|Seasonal|gradient|#F0F9FF;#7DD3FC
Harvest Moon|Seasonal|radialSpot|#FDBA74;#431407
Monsoon Rain|Seasonal|bands|#64748B;#1E293B
Dry Heat|Seasonal|gradient|#FDE68A;#B45309
Cozy Cabin|Seasonal|radialSpot|#F59E0B;#292524
Lotus Pond|Seasonal|gradient|#A5F3FC;#2DD4BF
Marble Gold|Textures|bands|#F5F5F4;#B98A4B
Wood Grain|Textures|bands|#D6BFA8;#7C5E43
Linen Weave|Textures|gradient|#FAF7F2;#D6CDBF
Stone Slate|Textures|gradient|#94A3B8;#334155
Raw Concrete|Textures|gradient|#D4D4D8;#78716C
Leather Tan|Textures|radialSpot|#B4783A;#452312
Silk Damask|Textures|mesh|#C084FC;#4C1D95;#F5D0FE
Brushed Metal|Textures|bands|#CBD5E1;#64748B
Ceramic Crackle|Textures|gradient|#F5F5F4;#A8A29E
Velvet Crimson|Textures|radialSpot|#DC2626;#450A0A
Tokyo Night|Travel|bokeh|#EC4899;#312E81
Paris Dawn|Travel|horizon|#FDBA74;#1E1B4B
Venetian Canal|Travel|gradient|#0EA5E9;#7C2D12
Santorini White|Travel|gradient|#F8FAFC;#0EA5E9
Moroccan Arch|Travel|radialSpot|#F59E0B;#7C2D12
Iceland Springs|Travel|bokeh|#2DD4BF;#0369A1
Kyoto Temple|Travel|gradient|#DC2626;#292524
Swiss Alps|Travel|mesh|#F8FAFC;#64748B;#0EA5E9
Egyptian Sand|Travel|gradient|#FDE68A;#92400E
Amalfi Coast|Travel|horizon|#FCD34D;#0369A1
Istanbul Spice|Travel|bokeh|#FB923C;#9F1239
Machu Picchu|Travel|mesh|#4ADE80;#166534;#78716C
Petra Rose|Travel|gradient|#FDA4AF;#7C2D12
Bali Rice Fields|Travel|gradient|#84CC16;#365314
Serengeti Dawn|Travel|horizon|#FBBF24;#7C2D12
Himalayan Peaks|Travel|mesh|#F8FAFC;#38BDF8;#1E3A8A
Cyberpunk Hologram|Digital|aurora|#22D3EE;#E879F9;#020617
Vapor Grid|Digital|gradient|#F0ABFC;#4F46E5
Digital Rain|Digital|bands|#4ADE80;#022C22
Glitch Static|Digital|mesh|#22D3EE;#EC4899;#020617
Circuit Board|Digital|bokeh|#10B981;#022C22
Wireframe Blue|Digital|gradient|#60A5FA;#172554
Pixel Sunset|Digital|horizon|#F97316;#7C3AED
Synth Wave|Digital|aurora|#EC4899;#38BDF8;#171717
Holographic Foil|Digital|mesh|#A5F3FC;#F0ABFC;#C7D2FE
Data Sphere|Digital|radialSpot|#7DD3FC;#0C4A6E
Pearl Chamber|Monochrome|radialSpot|#F5F5F4;#A1A1AA
Silver Mist|Monochrome|gradient|#E5E7EB;#6B7280
Noir Contrast|Monochrome|spotlight|#A3A3A3;#0A0A0A
Fog Documentary|Monochrome|gradient|#D1D5DB;#374151
Charcoal Study|Monochrome|mesh|#52525B;#171717;#A3A3A3
Ghost White|Monochrome|gradient|#FFFFFF;#94A3B8
Steel Rain|Monochrome|bands|#71717A;#27272A
Ash and Smoke|Monochrome|bokeh|#A1A1AA;#171717
Snow on Stone|Monochrome|gradient|#F8FAFC;#52525B
Etched Shadow|Monochrome|radialSpot|#D4D4D8;#1C1917
`;

export const BACKGROUND_PRESETS: BackgroundPreset[] = PRESET_DATA.trim()
  .split('\n')
  .map((line, i) => {
    const [name, category, style, colorStr] = line.split('|');
    return {
      id: `bg-${i}`,
      name,
      category,
      style: style as BackgroundStyle,
      colors: colorStr.split(';'),
    };
  });

export const BACKGROUND_CATEGORIES = Array.from(
  new Set(BACKGROUND_PRESETS.map((p) => p.category))
);

// Deterministic pseudo-random per preset id so thumbnails are stable
function seededRandom(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 9301 + 49297) % 233280;
    return s / 233280;
  };
}

function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgba(hex: string, alpha: number): string {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r},${g},${b},${alpha})`;
}

export function renderBackgroundToCanvas(
  canvas: HTMLCanvasElement,
  preset: BackgroundPreset,
  width: number,
  height: number
): void {
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const rand = seededRandom(preset.id.length * 7919 + preset.colors.join('').length);
  const [c1, c2 = c1, c3 = c2] = preset.colors;

  // Base fill
  ctx.fillStyle = c2;
  ctx.fillRect(0, 0, width, height);

  switch (preset.style) {
    case 'gradient': {
      const g = ctx.createLinearGradient(0, 0, width * 0.3, height);
      g.addColorStop(0, c1);
      g.addColorStop(1, c2);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, width, height);
      break;
    }
    case 'radialSpot': {
      const g = ctx.createRadialGradient(
        width / 2, height * 0.42, 0,
        width / 2, height * 0.42, Math.max(width, height) * 0.75
      );
      g.addColorStop(0, c1);
      g.addColorStop(1, c2);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, width, height);
      break;
    }
    case 'spotlight': {
      ctx.fillStyle = c2;
      ctx.fillRect(0, 0, width, height);
      const g = ctx.createRadialGradient(
        width / 2, height * 0.3, 0,
        width / 2, height * 0.5, height * 0.9
      );
      g.addColorStop(0, rgba(c1, 0.85));
      g.addColorStop(0.5, rgba(c1, 0.25));
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, width, height);
      break;
    }
    case 'horizon': {
      const g = ctx.createLinearGradient(0, 0, 0, height);
      g.addColorStop(0, c1);
      g.addColorStop(0.62, c1);
      g.addColorStop(0.62, c2);
      g.addColorStop(1, c2);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, width, height);
      // Sun glow at the horizon line
      const sun = ctx.createRadialGradient(
        width * (0.3 + rand() * 0.4), height * 0.62, 0,
        width * 0.5, height * 0.62, width * 0.3
      );
      sun.addColorStop(0, rgba(c1, 0.7));
      sun.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = sun;
      ctx.fillRect(0, 0, width, height);
      break;
    }
    case 'bands': {
      const bandCount = 7;
      const bandH = height / bandCount;
      for (let i = 0; i < bandCount; i++) {
        ctx.fillStyle = i % 2 === 0 ? c1 : c2;
        ctx.globalAlpha = 0.85 - i * 0.08;
        ctx.fillRect(0, i * bandH, width, bandH + 1);
      }
      ctx.globalAlpha = 1;
      break;
    }
    case 'mesh': {
      ctx.fillStyle = c2;
      ctx.fillRect(0, 0, width, height);
      const blobs = [
        { c: c1, x: 0.25, y: 0.3, r: 0.55 },
        { c: c3, x: 0.78, y: 0.25, r: 0.45 },
        { c: c1, x: 0.6, y: 0.85, r: 0.6 },
      ];
      for (const b of blobs) {
        const g = ctx.createRadialGradient(
          width * b.x, height * b.y, 0,
          width * b.x, height * b.y, width * b.r
        );
        g.addColorStop(0, rgba(b.c, 0.9));
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, width, height);
      }
      break;
    }
    case 'aurora': {
      ctx.fillStyle = c3;
      ctx.fillRect(0, 0, width, height);
      for (let i = 0; i < 3; i++) {
        const color = [c1, c2, c1][i];
        const baseY = height * (0.25 + i * 0.16);
        ctx.beginPath();
        ctx.moveTo(0, height);
        for (let x = 0; x <= width; x += width / 24) {
          const y = baseY + Math.sin(x / width * Math.PI * (2 + i) + i * 2) * height * 0.12;
          ctx.lineTo(x, y);
        }
        ctx.lineTo(width, height);
        ctx.closePath();
        const g = ctx.createLinearGradient(0, baseY - height * 0.2, 0, height);
        g.addColorStop(0, rgba(color, 0.55));
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.fill();
      }
      break;
    }
    case 'bokeh': {
      ctx.fillStyle = c2;
      ctx.fillRect(0, 0, width, height);
      for (let i = 0; i < 60; i++) {
        const x = rand() * width;
        const y = rand() * height;
        const r = (rand() * 0.06 + 0.01) * Math.min(width, height);
        const g = ctx.createRadialGradient(x, y, 0, x, y, r);
        g.addColorStop(0, rgba(i % 2 === 0 ? c1 : c2, 0.5 + rand() * 0.3));
        g.addColorStop(0.7, rgba(i % 2 === 0 ? c1 : c2, 0.12));
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }
  }

  // Subtle grain for realism
  ctx.globalAlpha = 0.04;
  for (let i = 0; i < (width * height) / 220; i++) {
    const gx = rand() * width;
    const gy = rand() * height;
    ctx.fillStyle = rand() > 0.5 ? '#000000' : '#FFFFFF';
    ctx.fillRect(gx, gy, 1.5, 1.5);
  }
  ctx.globalAlpha = 1;
}

export function renderBackgroundToDataUrl(
  preset: BackgroundPreset,
  width: number,
  height: number
): string {
  const c = document.createElement('canvas');
  renderBackgroundToCanvas(c, preset, width, height);
  return c.toDataURL('image/jpeg', 0.92);
}
