import { GoogleGenAI, Type } from '@google/genai';

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    const err = new Error('GEMINI_API_KEY is not configured on the server.');
    (err as Error & { statusCode?: number; code?: string }).statusCode = 503;
    (err as Error & { statusCode?: number; code?: string }).code = 'AI_KEY_MISSING';
    throw err;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function parseDataUrl(dataUrl: string): { mimeType: string; data: string } {
  const match = /^data:(image\/(?:png|jpeg|webp));base64,(.+)$/.exec(dataUrl);
  if (!match) {
    throw new Error('Invalid image data URL');
  }
  return { mimeType: match[1], data: match[2] };
}

export interface SmartAnalysisResult {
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
}

export async function analyzeImageWithGemini(params: {
  imageDataUrl: string;
  goal: 'portrait_enhance' | 'color_match' | 'lighting_balance' | 'hair_beard_detail';
  language: 'ar' | 'en' | 'fr' | 'es' | 'de' | 'pt' | 'zh' | 'hi' | 'ru' | 'ja';
}): Promise<SmartAnalysisResult> {
  const ai = getGeminiClient();
  const { mimeType, data } = parseDataUrl(params.imageDataUrl);

  const langLabels: Record<string, string> = {
    ar: 'Arabic',
    en: 'English',
    fr: 'French',
    es: 'Spanish',
    de: 'German',
    pt: 'Portuguese',
    zh: 'Simplified Chinese',
    hi: 'Hindi',
    ru: 'Russian',
    ja: 'Japanese',
  };
  const langLabel = langLabels[params.language] ?? 'English';

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: {
      parts: [
        {
          inlineData: { mimeType, data },
        },
        {
          text:
            `Analyze this photograph for professional color grading and retouching with focus on "${params.goal}". ` +
            `Return calibrated non-destructive adjustment sliders in the specified numeric ranges and a concise 2-sentence editorial recommendation in ${langLabel}.`,
        },
      ],
    },
    config: {
      systemInstruction:
        'You are a master photo retoucher and colorist. Never exaggerate adjustments; preserve natural skin tones and facial fidelity.',
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          exposure: { type: Type.INTEGER, description: 'Range -40 to 40' },
          contrast: { type: Type.INTEGER, description: 'Range -30 to 40' },
          saturation: { type: Type.INTEGER, description: 'Range -30 to 30' },
          temperature: { type: Type.INTEGER, description: 'Range -35 to 35' },
          tint: { type: Type.INTEGER, description: 'Range -20 to 20' },
          highlights: { type: Type.INTEGER, description: 'Range -40 to 40' },
          shadows: { type: Type.INTEGER, description: 'Range -40 to 40' },
          clarity: { type: Type.INTEGER, description: 'Range 0 to 40' },
          vignette: { type: Type.INTEGER, description: 'Range 0 to 35' },
          skinSmooth: { type: Type.INTEGER, description: 'Range 0 to 35' },
          summary: { type: Type.STRING, description: `Concise summary in ${langLabel}` },
        },
        required: [
          'exposure',
          'contrast',
          'saturation',
          'temperature',
          'tint',
          'highlights',
          'shadows',
          'clarity',
          'vignette',
          'skinSmooth',
          'summary',
        ],
      },
    },
  });

  const parsed = JSON.parse((response.text ?? '{}').trim()) as Partial<SmartAnalysisResult>;
  const clamp = (v: unknown, min: number, max: number) =>
    typeof v === 'number' && Number.isFinite(v) ? Math.max(min, Math.min(max, Math.round(v))) : 0;

  return {
    exposure: clamp(parsed.exposure, -50, 50),
    contrast: clamp(parsed.contrast, -50, 50),
    saturation: clamp(parsed.saturation, -50, 50),
    temperature: clamp(parsed.temperature, -50, 50),
    tint: clamp(parsed.tint, -50, 50),
    highlights: clamp(parsed.highlights, -50, 50),
    shadows: clamp(parsed.shadows, -50, 50),
    clarity: clamp(parsed.clarity, 0, 50),
    vignette: clamp(parsed.vignette, 0, 50),
    skinSmooth: clamp(parsed.skinSmooth, 0, 50),
    summary: typeof parsed.summary === 'string' ? parsed.summary.slice(0, 500) : '',
  };
}

function selectImageModel(resolution: '1K' | '2K' | '4K', highPrecision: boolean): string {
  if (resolution === '2K' || resolution === '4K' || highPrecision) {
    return 'gemini-nano-banana-2.1';
  }
  return 'gemini-3.1-flash-lite-image';
}

function extractImageDataUrl(response: {
  candidates?: Array<{
    content?: {
      parts?: Array<{
        inlineData?: { data?: string; mimeType?: string };
        text?: string;
      }>;
    };
  }>;
}): { imageDataUrl: string | null; note: string } {
  let imageDataUrl: string | null = null;
  let note = '';
  for (const part of response.candidates?.[0]?.content?.parts ?? []) {
    if (part.inlineData?.data && !imageDataUrl) {
      const mime = part.inlineData.mimeType ?? 'image/png';
      imageDataUrl = `data:${mime};base64,${part.inlineData.data}`;
    } else if (part.text) {
      note += part.text;
    }
  }
  return { imageDataUrl, note: note.trim() };
}

export async function editImageWithGemini(params: {
  imageDataUrl: string;
  maskDataUrl?: string;
  mode: 'face_hair_beard' | 'style_transfer' | 'object_remove' | 'enhance_4k';
  prompt: string;
  preserveFace: boolean;
  resolution: '1K' | '2K' | '4K';
  aspectRatio: '1:1' | '3:4' | '4:3' | '9:16' | '16:9' | '4:5';
}): Promise<{ imageDataUrl: string; note: string; modelUsed: string }> {
  const ai = getGeminiClient();
  const baseImage = parseDataUrl(params.imageDataUrl);
  const model = selectImageModel(
    params.resolution,
    params.mode === 'face_hair_beard' || params.mode === 'enhance_4k'
  );

  const identityRule = params.preserveFace
    ? 'CRITICAL IDENTITY LOCK: Preserve the exact facial identity, eye shape, nose, mouth, skin tone, bone structure, and natural expression of the person without any facial distortion or morphing. '
    : '';

  let modeInstruction = '';
  if (params.mode === 'face_hair_beard') {
    modeInstruction =
      `${identityRule}Perform precise hair and beard refinement/adjustment according to the user request while maintaining photorealistic strand detail, natural studio lighting, and crisp skin texture: ${params.prompt}`;
  } else if (params.mode === 'object_remove') {
    modeInstruction =
      `${identityRule}Remove the indicated unwanted objects cleanly and fill the region seamlessly matching surrounding textures, shadows, and lighting. ${params.prompt}`;
  } else if (params.mode === 'style_transfer') {
    modeInstruction =
      `${identityRule}Apply the requested artistic photography/color style while keeping structural sharpness and authentic textures: ${params.prompt}`;
  } else {
    modeInstruction =
      `${identityRule}Enhance overall photographic resolution, dynamic range, micro-contrast, and natural lighting clarity to studio master quality: ${params.prompt}`;
  }

  const parts: Array<{ inlineData?: { mimeType: string; data: string }; text?: string }> = [
    { inlineData: baseImage },
  ];
  if (params.maskDataUrl) {
    parts.push({ inlineData: parseDataUrl(params.maskDataUrl) });
    modeInstruction += ' Use the second image as the painted mask highlighting the target edit region.';
  }
  parts.push({ text: modeInstruction });

  const config: Record<string, unknown> = {
    imageConfig: {
      aspectRatio: params.aspectRatio,
      ...(model === 'gemini-nano-banana-2.1' ? { imageSize: params.resolution } : {}),
    },
  };

  const response = await ai.models.generateContent({
    model,
    contents: { parts },
    config,
  });

  const { imageDataUrl, note } = extractImageDataUrl(response);
  if (!imageDataUrl) {
    throw new Error('The AI model did not return an edited image.');
  }
  return { imageDataUrl, note, modelUsed: model };
}

export async function compositeImageWithGemini(params: {
  subjectDataUrl: string;
  backgroundDataUrl: string;
  instruction: string;
  preserveFace: boolean;
  resolution: '1K' | '2K' | '4K';
  aspectRatio: '1:1' | '3:4' | '4:3' | '9:16' | '16:9' | '4:5';
}): Promise<{ imageDataUrl: string; note: string; modelUsed: string }> {
  const ai = getGeminiClient();
  const subject = parseDataUrl(params.subjectDataUrl);
  const background = parseDataUrl(params.backgroundDataUrl);
  const model = selectImageModel(params.resolution, true);

  const identityRule = params.preserveFace
    ? 'STRICT FACE PRESERVATION: Keep the exact facial identity, features, expression, hair, and likeness of the person from the first image completely unaltered. '
    : '';

  const prompt =
    `${identityRule}Seamlessly composite the person from the first image into the environment of the second background image. ` +
    'Match directional lighting, color temperature, ambient shadows, depth of field, and scale naturally so the person looks authentically photographed on location. ' +
    (params.instruction ? `Additional direction: ${params.instruction}` : '');

  const response = await ai.models.generateContent({
    model,
    contents: {
      parts: [
        { inlineData: subject },
        { inlineData: background },
        { text: prompt },
      ],
    },
    config: {
      imageConfig: {
        aspectRatio: params.aspectRatio,
        ...(model === 'gemini-nano-banana-2.1' ? { imageSize: params.resolution } : {}),
      },
    },
  });

  const { imageDataUrl, note } = extractImageDataUrl(response);
  if (!imageDataUrl) {
    throw new Error('The AI model did not return a composited image.');
  }
  return { imageDataUrl, note, modelUsed: model };
}

export async function generateImageWithGemini(params: {
  prompt: string;
  style?: string;
  resolution: '1K' | '2K' | '4K';
  aspectRatio: '1:1' | '3:4' | '4:3' | '9:16' | '16:9' | '4:5';
}): Promise<{ imageDataUrl: string; note: string; modelUsed: string }> {
  const ai = getGeminiClient();
  const model = selectImageModel(params.resolution, false);
  const fullPrompt = params.style ? `${params.prompt}. Photography style: ${params.style}.` : params.prompt;

  const response = await ai.models.generateContent({
    model,
    contents: { parts: [{ text: fullPrompt }] },
    config: {
      imageConfig: {
        aspectRatio: params.aspectRatio,
        ...(model === 'gemini-nano-banana-2.1' ? { imageSize: params.resolution } : {}),
      },
    },
  });

  const { imageDataUrl, note } = extractImageDataUrl(response);
  if (!imageDataUrl) {
    throw new Error('The AI model did not return a generated image.');
  }
  return { imageDataUrl, note, modelUsed: model };
}
