import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { GoogleGenAI, Type, ThinkingLevel } from '@google/genai';
import { AUDIO_CACHE_DIR, type SubjectBounds } from './mediaProcessor';
import type { AudioMixSettings, FactItem, RemixClip, SatelliteLocation } from '../src/types/project';

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

// Dedicated v1beta client for Gemini 3.8 TTS (speechMetadata & speechConfig)
const ttsAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

export interface GroundedBiographyResearch {
  subjectName: string;
  subjectRole: string;
  category: 'crypto' | 'investment';
  summaryFactsText: string;
  facts: FactItem[];
  groundingSources: { title: string; url: string }[];
  wikimediaQueries: string[];
  satellite: Omit<SatelliteLocation, 'tilePreviewUrl'>;
  officialRemixSuggestions: Omit<RemixClip, 'id'>[];
}

export async function researchPersonWithGrounding(
  subjectName: string
): Promise<GroundedBiographyResearch> {
  if (!process.env.GEMINI_API_KEY) {
    throw new Error('ไม่พบ GEMINI_API_KEY ในระบบ กรุณาตรวจสอบ Settings > Secrets');
  }

  // Step 1A: Search-grounded fact research (Search tool cannot be combined with responseSchema in the same call reliably, so we do Search first, then structure cleanly)
  const searchResponse = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: `Research accurate, verified biographical facts about "${subjectName}" in cryptocurrency, blockchain, or finance/investing.
Include:
1. Full name, primary role/title in Thai, and category (crypto or investment).
2. 5 key verified chronological milestones with exact years and figures (birthplace/year, early career, breakthrough project/company, major market milestone/net worth or impact, recent role).
3. Key geographic city/headquarters most associated with their story and its exact latitude/longitude.
4. Official YouTube channels, interviews, or Creative Commons talks where creators can find remixable clips.
Write concisely with exact dates and numbers.`,
    config: {
      tools: [{ googleSearch: {} }],
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
    },
  });

  const researchText = searchResponse.text || '';
  const chunks =
    searchResponse.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
  const groundingSources = chunks
    .map((c) => c.web)
    .filter((w): w is { uri: string; title?: string } => Boolean(w?.uri))
    .slice(0, 6)
    .map((w) => ({
      title: w.title || new URL(w.uri).hostname,
      url: w.uri,
    }));

  // Step 1B: Structure the grounded facts into strict JSON
  const structuredResponse = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: `Convert this verified research about "${subjectName}" into structured JSON in Thai (keeping proper English names/locations where appropriate).
Research notes:
${researchText}

Sources available:
${JSON.stringify(groundingSources)}`,
    config: {
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          subjectName: { type: Type.STRING },
          subjectRole: { type: Type.STRING, description: 'สั้นกระชับเป็นภาษาไทย เช่น ผู้ร่วมก่อตั้ง Ethereum' },
          category: { type: Type.STRING, description: 'crypto or investment' },
          facts: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                claim: { type: Type.STRING, description: 'ข้อเท็จจริงภาษาไทย 1 ประโยคกระชับ' },
                verifiedDateOrFigure: { type: Type.STRING, description: 'ปีหรือตัวเลขสำคัญ' },
                sourceTitle: { type: Type.STRING },
                sourceUrl: { type: Type.STRING },
              },
            },
          },
          wikimediaQueries: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: '4 English search queries for Wikimedia Commons photos: [person portrait, person conference/event, key company/city/landmark, crypto/finance context]',
          },
          satellite: {
            type: Type.OBJECT,
            properties: {
              name: { type: Type.STRING },
              country: { type: Type.STRING },
              lat: { type: Type.NUMBER },
              lng: { type: Type.NUMBER },
              zoom: { type: Type.INTEGER },
              contextLabel: { type: Type.STRING, description: 'คำอธิบายสถานที่ภาษาไทยสั้นๆ' },
            },
          },
          officialRemixSuggestions: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING },
                channelName: { type: Type.STRING },
                platform: { type: Type.STRING, description: 'YouTube Shorts or Official Channel' },
                url: { type: Type.STRING },
                licenseNote: { type: Type.STRING },
                remixPermission: { type: Type.STRING },
                durationSec: { type: Type.INTEGER },
              },
            },
          },
        },
      },
    },
  });

  const parsed = JSON.parse((structuredResponse.text || '{}').trim());
  const defaultSource = groundingSources[0] || {
    title: 'Wikipedia / Public Records',
    url: `https://en.wikipedia.org/wiki/Special:Search?search=${encodeURIComponent(subjectName)}`,
  };

  const facts: FactItem[] = (parsed.facts || []).slice(0, 6).map(
    (f: Record<string, string>, i: number) => ({
      id: `fact-${i + 1}`,
      claim: f.claim || '',
      verifiedDateOrFigure: f.verifiedDateOrFigure || 'ยืนยันแล้ว',
      sourceTitle: f.sourceTitle || defaultSource.title,
      sourceUrl:
        f.sourceUrl && f.sourceUrl.startsWith('http')
          ? f.sourceUrl
          : defaultSource.url,
      status: 'verified' as const,
    })
  );

  return {
    subjectName: parsed.subjectName || subjectName,
    subjectRole: parsed.subjectRole || 'บุคคลสำคัญในโลกการเงินและคริปโต',
    category: parsed.category === 'investment' ? 'investment' : 'crypto',
    summaryFactsText: researchText,
    facts,
    groundingSources,
    wikimediaQueries:
      Array.isArray(parsed.wikimediaQueries) && parsed.wikimediaQueries.length >= 2
        ? parsed.wikimediaQueries
        : [subjectName, `${subjectName} conference`, 'Bitcoin financial district'],
    satellite: {
      name: parsed.satellite?.name || 'Financial Hub',
      country: parsed.satellite?.country || 'Global',
      lat: typeof parsed.satellite?.lat === 'number' ? parsed.satellite.lat : 40.7074,
      lng: typeof parsed.satellite?.lng === 'number' ? parsed.satellite.lng : -74.0113,
      zoom: Math.max(6, Math.min(15, Number(parsed.satellite?.zoom) || 12)),
      contextLabel: parsed.satellite?.contextLabel || 'จุดยุทธศาสตร์สำคัญของเรื่องราว',
    },
    officialRemixSuggestions: (parsed.officialRemixSuggestions || []).slice(0, 3).map(
      (r: Record<string, unknown>) => ({
        title: String(r.title || `${subjectName} Official Talk`),
        channelName: String(r.channelName || 'Official Channel'),
        platform:
          r.platform === 'YouTube Shorts' ? 'YouTube Shorts' : 'Official Channel',
        url:
          typeof r.url === 'string' && r.url.startsWith('http')
            ? r.url
            : `https://www.youtube.com/results?search_query=${encodeURIComponent(subjectName + ' official interview')}`,
        licenseNote: String(r.licenseNote || 'ใช้ฟังก์ชัน Remix บน YouTube Shorts จากช่องทางการ'),
        remixPermission: String(r.remixPermission || 'Official Shorts Remix / Quote'),
        durationSec: Number(r.durationSec) || 45,
      })
    ),
  };
}

export interface GeneratedSceneDraft {
  headline: string;
  narration: string;
  durationSec: number;
  visualType: 'commons-photo' | 'cutout-over-chart' | 'satellite-map' | 'remix-highlight';
  motionEffect: 'zoom-in' | 'zoom-out' | 'pan-left' | 'pan-right' | 'whip-zoom' | 'satellite-flyover';
  showCutoutOverlay: boolean;
  statBadge: string;
}

export async function generateThaiDocumentaryScript(
  research: GroundedBiographyResearch,
  voiceStyle: AudioMixSettings['voiceStyle']
): Promise<{
  hookTitle: string;
  scenes: GeneratedSceneDraft[];
}> {
  const toneGuide =
    voiceStyle === 'news-anchor'
      ? 'น้ำเสียงผู้ประกาศข่าวการเงิน กระชับ ชัดเจน น่าเชื่อถือ'
      : voiceStyle === 'energetic-shorts'
      ? 'จังหวะเล่าเรื่อง TikTok/Reels กระชับ ตื่นเต้น ดึงความสนใจตั้งแต่วินาทีแรก'
      : 'สไตล์สารคดีชีวประวัติการเงิน ชวนติดตาม เล่าเป็นลำดับเหตุการณ์ชัดเจน';

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: `Create a 60-second Thai vertical biography video script (10 fast-cut scenes totaling ~56-62 seconds) for "${research.subjectName}" (${research.subjectRole}).
Tone: ${toneGuide}

Verified facts to include accurately (do NOT invent unverified numbers):
${research.facts.map((f) => `- [${f.verifiedDateOrFigure}] ${f.claim}`).join('\n')}
Satellite location: ${research.satellite.name}, ${research.satellite.country} (${research.satellite.contextLabel})

Rules:
1. Write natural spoken Thai suitable for Thai TTS (no English abbreviations that read awkwardly; write out key terms smoothly, e.g. บิตคอยน์, อีเธอเรียม, วอลล์สตรีท).
2. Scene 1 must be a strong 3.5-5s Hook with cutout overlay over chart/backdrop.
3. Include 1 dedicated "satellite-map" scene (scene 4 or 5) using "satellite-flyover" motion about ${research.satellite.name}.
4. Include 1 "remix-highlight" scene referencing their public talk/interview milestone.
5. Make cuts fast (3.5s to 7.0s per scene across 10 scenes) so still images feel like dynamic video.
6. Each scene needs: headline (short 3-6 Thai words), narration (1-2 crisp Thai sentences matching the scene duration), durationSec, visualType, motionEffect, showCutoutOverlay (true on 3-4 key scenes), statBadge (short milestone label like "2013 · จุดเปลี่ยนสำคัญ").`,
    config: {
      thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          hookTitle: { type: Type.STRING },
          scenes: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                headline: { type: Type.STRING },
                narration: { type: Type.STRING },
                durationSec: { type: Type.NUMBER },
                visualType: { type: Type.STRING },
                motionEffect: { type: Type.STRING },
                showCutoutOverlay: { type: Type.BOOLEAN },
                statBadge: { type: Type.STRING },
              },
            },
          },
        },
      },
    },
  });

  const parsed = JSON.parse((response.text || '{}').trim());
  const validVisualTypes = new Set([
    'commons-photo',
    'cutout-over-chart',
    'satellite-map',
    'remix-highlight',
  ]);
  const validMotions = new Set([
    'zoom-in',
    'zoom-out',
    'pan-left',
    'pan-right',
    'whip-zoom',
    'satellite-flyover',
  ]);

  const rawScenes: GeneratedSceneDraft[] = (parsed.scenes || []).slice(0, 12).map(
    (s: Record<string, unknown>, idx: number) => ({
      headline: String(s.headline || `ตอนที่ ${idx + 1}`),
      narration: String(s.narration || ''),
      durationSec: Math.max(3, Math.min(8, Number(s.durationSec) || 5.5)),
      visualType: validVisualTypes.has(String(s.visualType))
        ? (String(s.visualType) as GeneratedSceneDraft['visualType'])
        : idx === 0
        ? 'cutout-over-chart'
        : 'commons-photo',
      motionEffect: validMotions.has(String(s.motionEffect))
        ? (String(s.motionEffect) as GeneratedSceneDraft['motionEffect'])
        : idx % 2 === 0
        ? 'zoom-in'
        : 'pan-right',
      showCutoutOverlay: Boolean(s.showCutoutOverlay),
      statBadge: String(s.statBadge || ''),
    })
  );

  return {
    hookTitle: parsed.hookTitle || `${research.subjectName}: เรื่องจริงเปลี่ยนโลกการเงิน`,
    scenes: rawScenes,
  };
}

export async function detectPortraitBoundsWithGemini(
  imageBuffer: Buffer,
  mimeType: string
): Promise<SubjectBounds> {
  try {
    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: {
        parts: [
          {
            inlineData: {
              mimeType: mimeType || 'image/jpeg',
              data: imageBuffer.toString('base64'),
            },
          },
          {
            text: 'Locate the main human person (head and upper torso) in this portrait in normalized 0..1 coordinates so we can create a tight foreground cutout. Return cx (center x), cy (center y), rx (half-width), ry (half-height).',
          },
        ],
      },
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            cx: { type: Type.NUMBER },
            cy: { type: Type.NUMBER },
            rx: { type: Type.NUMBER },
            ry: { type: Type.NUMBER },
          },
        },
      },
    });
    const parsed = JSON.parse((response.text || '{}').trim());
    return {
      cx: Math.max(0.25, Math.min(0.75, Number(parsed.cx) || 0.5)),
      cy: Math.max(0.25, Math.min(0.65, Number(parsed.cy) || 0.44)),
      rx: Math.max(0.2, Math.min(0.45, Number(parsed.rx) || 0.34)),
      ry: Math.max(0.3, Math.min(0.55, Number(parsed.ry) || 0.46)),
    };
  } catch {
    return { cx: 0.5, cy: 0.44, rx: 0.34, ry: 0.46 };
  }
}

function getWavDurationSec(wavBuffer: Buffer): number {
  if (wavBuffer.length < 44) return 4;
  // ByteRate is at offset 28 (4 bytes LE), Data size is at offset 40 (or buffer.length - 44)
  const byteRate = wavBuffer.readUInt32LE(28) || 48000;
  const dataBytes = Math.max(0, wavBuffer.length - 44);
  return Number((dataBytes / byteRate).toFixed(2));
}

export async function synthesizeThaiSpeech(
  text: string,
  voiceName: AudioMixSettings['voiceName'] = 'Kore',
  voiceStyle: AudioMixSettings['voiceStyle'] = 'documentary'
): Promise<{
  audioUrl: string;
  filePath: string;
  durationSec: number;
}> {
  if (!process.env.GEMINI_API_KEY) {
    throw new Error('ไม่พบ GEMINI_API_KEY สำหรับพากย์เสียง Gemini TTS');
  }

  const stylePrompt =
    voiceStyle === 'news-anchor'
      ? 'Clear, authoritative Thai financial news anchor, crisp pacing'
      : voiceStyle === 'energetic-shorts'
      ? 'Engaging, dynamic Thai short-form documentary storyteller, brisk rhythm'
      : 'Warm, articulate Thai documentary narrator, steady engaging tone';

  const hash = crypto
    .createHash('sha256')
    .update(`${text}__${voiceName}__${voiceStyle}`)
    .digest('hex')
    .slice(0, 20);
  const outPath = path.join(AUDIO_CACHE_DIR, `tts_${hash}.wav`);

  if (fs.existsSync(outPath)) {
    const buf = fs.readFileSync(outPath);
    return {
      audioUrl: `/api/media/audio/tts_${hash}.wav`,
      filePath: outPath,
      durationSec: getWavDurationSec(buf),
    };
  }

  const response = await ttsAi.models.generateContent({
    model: 'gemini-3.8-flash-lite-tts',
    contents: [
      {
        role: 'user',
        parts: [
          {
            text,
            speechMetadata: {
              style: stylePrompt,
            },
          },
        ],
      },
    ],
    config: {
      responseModalities: ['AUDIO'],
      speechConfig: {
        voiceConfig: {
          prebuiltVoiceConfig: { voiceName },
        },
      },
    },
  });

  const base64Audio =
    response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;

  if (!base64Audio) {
    throw new Error('Gemini TTS ไม่ได้ส่งข้อมูลเสียงกลับมา');
  }

  const wavBuffer = Buffer.from(base64Audio, 'base64');
  fs.writeFileSync(outPath, wavBuffer);

  return {
    audioUrl: `/api/media/audio/tts_${hash}.wav`,
    filePath: outPath,
    durationSec: getWavDurationSec(wavBuffer),
  };
}
