import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { createServer as createViteServer } from 'vite';
import {
  AUDIO_CACHE_DIR,
  CUTOUTS_CACHE_DIR,
  RENDERS_CACHE_DIR,
  createSubjectCutout,
  fetchAndCacheRemoteMedia,
  generateSatelliteImage,
  isAllowedMediaUrl,
} from './server/mediaProcessor';
import {
  searchWikimediaImages,
  searchWikimediaRemixVideos,
} from './server/wikimediaService';
import {
  detectPortraitBoundsWithGemini,
  generateThaiDocumentaryScript,
  researchPersonWithGrounding,
  synthesizeThaiSpeech,
} from './server/geminiPipeline';
import { renderProjectMp4 } from './server/videoRenderer';
import { getInitialDemoProject } from './server/demoProject';
import {
  calculateTimelineLayout,
  runPreRenderQualityAudit,
  splitThaiNarrationIntoSubtitles,
} from './src/utils/studioLogic';
import type { AudioMixSettings, VideoProject, VideoScene } from './src/types/project';

const PORT = 3000;

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '15mb' }));

  // Serve cached cutouts, audio, and rendered MP4s
  app.use('/api/media/cutouts', express.static(CUTOUTS_CACHE_DIR));
  app.use('/api/media/audio', express.static(AUDIO_CACHE_DIR));
  app.use('/api/media/renders', express.static(RENDERS_CACHE_DIR));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, hasGeminiKey: Boolean(process.env.GEMINI_API_KEY) });
  });

  app.get('/api/demo-project', async (_req, res) => {
    try {
      const demo = await getInitialDemoProject();
      res.json({ project: demo });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'ไม่สามารถโหลดโปรเจกต์ตัวอย่างได้',
      });
    }
  });

  app.get('/api/media/proxy', async (req, res) => {
    const rawUrl = String(req.query.url || '');
    if (!rawUrl || !isAllowedMediaUrl(rawUrl)) {
      res.status(400).json({ error: 'Invalid or disallowed media URL' });
      return;
    }
    try {
      const { filePath, contentType } = await fetchAndCacheRemoteMedia(rawUrl);
      res.setHeader('Content-Type', contentType);
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.sendFile(filePath);
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Failed to proxy media',
      });
    }
  });

  app.get('/api/media/satellite', async (req, res) => {
    const lat = Number(req.query.lat ?? 47.1662);
    const lng = Number(req.query.lng ?? 8.5155);
    const zoom = Number(req.query.zoom ?? 12);
    const label = String(req.query.label || 'Location');
    try {
      const buf = await generateSatelliteImage(lat, lng, zoom, label);
      res.setHeader('Content-Type', 'image/jpeg');
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.send(buf);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Satellite tile render failed',
      });
    }
  });

  app.get('/api/wikimedia/search', async (req, res) => {
    const q = String(req.query.q || '').trim();
    if (!q) {
      res.status(400).json({ error: 'กรุณาระบุคำค้นหา' });
      return;
    }
    try {
      const assets = await searchWikimediaImages([q], 8);
      res.json({ assets });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'ค้นหา Wikimedia Commons ไม่สำเร็จ',
      });
    }
  });

  app.post('/api/cutout', async (req, res) => {
    try {
      const {
        sourceUrl,
        assetId,
        rimColor = '#F59E0B',
        featherPx = 3,
        maskMode = 'auto-saliency',
      } = req.body as {
        sourceUrl: string;
        assetId: string;
        rimColor?: string;
        featherPx?: number;
        maskMode?: 'auto-saliency' | 'center-oval' | 'full-frame';
      };

      if (!sourceUrl || !isAllowedMediaUrl(sourceUrl)) {
        res.status(400).json({ error: 'URL ภาพสำหรับไดคัทไม่ถูกต้อง' });
        return;
      }

      const cached = await fetchAndCacheRemoteMedia(sourceUrl);
      const buf = fs.readFileSync(cached.filePath);

      let bounds = { cx: 0.5, cy: 0.44, rx: 0.34, ry: 0.46 };
      if (maskMode === 'auto-saliency' && process.env.GEMINI_API_KEY) {
        bounds = await detectPortraitBoundsWithGemini(buf, cached.contentType);
      } else if (maskMode === 'full-frame') {
        bounds = { cx: 0.5, cy: 0.5, rx: 0.48, ry: 0.5 };
      }

      const hash = crypto
        .createHash('md5')
        .update(`${assetId}_${rimColor}_${featherPx}_${maskMode}`)
        .digest('hex')
        .slice(0, 12);
      const cutoutId = `cutout_${hash}`;
      await createSubjectCutout(sourceUrl, cutoutId, bounds, rimColor, featherPx);

      res.json({
        cutoutUrl: `/api/media/cutouts/${cutoutId}.png?t=${Date.now()}`,
        bounds,
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'ไดคัทตัวบุคคลไม่สำเร็จ',
      });
    }
  });

  app.post('/api/synthesize-voices', async (req, res) => {
    try {
      const { project } = req.body as { project: VideoProject };
      if (!project || !Array.isArray(project.scenes)) {
        res.status(400).json({ error: 'ข้อมูลโปรเจกต์ไม่ถูกต้อง' });
        return;
      }

      const updatedScenes: VideoScene[] = [];
      for (const scene of project.scenes) {
        const tts = await synthesizeThaiSpeech(
          scene.narration,
          project.audioMix.voiceName,
          project.audioMix.voiceStyle
        );
        const adjustedDur = Math.max(scene.durationSec, Number((tts.durationSec + 0.4).toFixed(1)));
        updatedScenes.push({
          ...scene,
          audioUrl: tts.audioUrl,
          audioDurationSec: tts.durationSec,
          durationSec: adjustedDur,
          subtitles: splitThaiNarrationIntoSubtitles(scene.narration, adjustedDur, 32),
        });
      }

      const { totalDurationSec } = calculateTimelineLayout(updatedScenes);
      const nextProject: VideoProject = {
        ...project,
        scenes: updatedScenes,
        totalDurationSec,
      };
      nextProject.qualityChecks = runPreRenderQualityAudit(nextProject);

      res.json({ project: nextProject });
    } catch (err) {
      res.status(500).json({
        error:
          err instanceof Error
            ? err.message
            : 'สังเคราะห์เสียงพากย์ Gemini TTS ไม่สำเร็จ',
      });
    }
  });

  app.post('/api/generate-project', async (req, res) => {
    const {
      subjectName,
      voiceStyle = 'documentary',
      voiceName = 'Kore',
      bgmPreset = 'ambient-pulse',
    } = req.body as {
      subjectName?: string;
      voiceStyle?: AudioMixSettings['voiceStyle'];
      voiceName?: AudioMixSettings['voiceName'];
      bgmPreset?: AudioMixSettings['bgmPreset'];
    };

    if (!subjectName || subjectName.trim().length < 2) {
      res.status(400).json({ error: 'กรุณาพิมพ์ชื่อบุคคลในวงการคริปโตหรือการลงทุน' });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');

    const sendEvent = (payload: Record<string, unknown>) => {
      res.write(`data: ${JSON.stringify(payload)}\n\n`);
    };

    try {
      const cleanName = subjectName.trim();

      sendEvent({
        type: 'progress',
        stage: 'facts',
        label: `กำลังเช็กข้อเท็จจริงและแหล่งอ้างอิงของ ${cleanName}...`,
        percent: 14,
      });
      const research = await researchPersonWithGrounding(cleanName);

      sendEvent({
        type: 'progress',
        stage: 'script',
        label: 'กำลังแต่งบทเล่าเรื่อง 1 นาที และซับไตเติลภาษาไทย...',
        percent: 30,
      });
      const scriptDraft = await generateThaiDocumentaryScript(research, voiceStyle);

      sendEvent({
        type: 'progress',
        stage: 'commons',
        label: 'กำลังค้นหารูปฟรีจาก Wikimedia Commons พร้อมเครดิตอัตโนมัติ...',
        percent: 48,
      });
      const [assets, wikiVideos] = await Promise.all([
        searchWikimediaImages(research.wikimediaQueries, 4),
        searchWikimediaRemixVideos(cleanName, 3),
      ]);

      const safeAssets =
        assets.length > 0
          ? assets
          : [
              {
                id: 'wm-generic-1',
                title: `${cleanName} Finance Context`,
                url: 'https://commons.wikimedia.org',
                thumbUrl:
                  'https://upload.wikimedia.org/wikipedia/commons/thumb/4/46/Bitcoin.svg/1024px-Bitcoin.svg.png',
                proxyUrl:
                  '/api/media/proxy?url=' +
                  encodeURIComponent(
                    'https://upload.wikimedia.org/wikipedia/commons/thumb/4/46/Bitcoin.svg/1024px-Bitcoin.svg.png'
                  ),
                artist: 'Wikimedia Commons',
                license: 'Public Domain',
                licenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/',
                creditText: 'Wikimedia Commons · Public Domain',
                width: 1024,
                height: 1024,
                role: 'portrait' as const,
              },
            ];

      sendEvent({
        type: 'progress',
        stage: 'cutout',
        label: 'กำลังไดคัทตัวบุคคลและสร้างขอบเรืองแสงสตูดิโอ...',
        percent: 62,
      });
      const portraitAsset = safeAssets[0];
      let portraitBounds = { cx: 0.5, cy: 0.44, rx: 0.34, ry: 0.46 };
      try {
        const cached = await fetchAndCacheRemoteMedia(portraitAsset.thumbUrl);
        const buf = fs.readFileSync(cached.filePath);
        portraitBounds = await detectPortraitBoundsWithGemini(
          buf,
          cached.contentType
        );
      } catch {
        // Use default portrait bounds
      }

      const projectId = `proj_${Date.now()}`;
      const cutoutId = `${projectId}_cutout`;
      await createSubjectCutout(
        portraitAsset.thumbUrl,
        cutoutId,
        portraitBounds,
        '#F59E0B',
        3
      );

      sendEvent({
        type: 'progress',
        stage: 'satellite',
        label: `กำลังดึงภาพแผนที่ดาวเทียม ${research.satellite.name}...`,
        percent: 72,
      });
      await generateSatelliteImage(
        research.satellite.lat,
        research.satellite.lng,
        research.satellite.zoom,
        research.satellite.name
      );

      sendEvent({
        type: 'progress',
        stage: 'voice',
        label: 'กำลังพากย์เสียงไทยด้วย Gemini TTS และซิงก์ซับไตเติล...',
        percent: 84,
      });

      const scenes: VideoScene[] = [];
      for (let i = 0; i < scriptDraft.scenes.length; i++) {
        const draft = scriptDraft.scenes[i];
        const linkedAsset = safeAssets[i % safeAssets.length];
        const secondaryAsset =
          safeAssets.length > 1 ? safeAssets[(i + 1) % safeAssets.length] : undefined;

        let audioUrl: string | undefined;
        let audioDurationSec: number | undefined;
        let finalDur = draft.durationSec;

        try {
          const tts = await synthesizeThaiSpeech(
            draft.narration,
            voiceName,
            voiceStyle
          );
          audioUrl = tts.audioUrl;
          audioDurationSec = tts.durationSec;
          finalDur = Math.max(draft.durationSec, Number((tts.durationSec + 0.35).toFixed(1)));
        } catch (ttsErr) {
          // Propagate fatal API errors cleanly if first scene fails
          if (i === 0) {
            throw ttsErr;
          }
        }

        const creditLabel =
          draft.visualType === 'satellite-map'
            ? `Satellite Imagery · Esri World Imagery (${research.satellite.name})`
            : linkedAsset.creditText;

        scenes.push({
          id: `scene-${i + 1}`,
          index: i + 1,
          headline: draft.headline,
          narration: draft.narration,
          subtitles: splitThaiNarrationIntoSubtitles(draft.narration, finalDur, 32),
          durationSec: finalDur,
          visualType: draft.visualType,
          assetId: linkedAsset.id,
          secondaryAssetId: secondaryAsset?.id,
          motionEffect: draft.motionEffect,
          showCutoutOverlay: draft.showCutoutOverlay,
          statBadge: draft.statBadge,
          creditLabel,
          audioUrl,
          audioDurationSec,
        });
      }

      sendEvent({
        type: 'progress',
        stage: 'qa',
        label: 'กำลังตรวจคุณภาพก่อนเรนเดอร์ 1080p...',
        percent: 96,
      });

      const { totalDurationSec } = calculateTimelineLayout(scenes);
      const remixClips = [
        ...wikiVideos,
        ...research.officialRemixSuggestions.map((r, idx) => ({
          id: `rem-${idx + 1}`,
          ...r,
        })),
      ];

      const project: VideoProject = {
        id: projectId,
        subjectName: research.subjectName,
        subjectRole: research.subjectRole,
        category: research.category,
        hookTitle: scriptDraft.hookTitle,
        totalDurationSec,
        resolution: '1080x1920',
        fps: 30,
        createdAt: new Date().toISOString(),
        facts: research.facts,
        groundingSources: research.groundingSources,
        assets: safeAssets,
        cutout: {
          sourceAssetId: portraitAsset.id,
          cutoutUrl: `/api/media/cutouts/${cutoutId}.png`,
          maskMode: 'auto-saliency',
          rimColor: '#F59E0B',
          featherPx: 3,
          scale: 1,
          offsetY: 0,
        },
        satellite: {
          ...research.satellite,
          tilePreviewUrl: `/api/media/satellite?lat=${research.satellite.lat}&lng=${research.satellite.lng}&zoom=${research.satellite.zoom}&label=${encodeURIComponent(
            research.satellite.name
          )}`,
        },
        remixClips,
        scenes,
        audioMix: {
          voiceStyle,
          voiceName,
          bgmPreset,
          voiceVolume: 95,
          bgmVolume: 22,
          sfxVolume: 45,
          duckingEnabled: true,
        },
        subtitleStyle: {
          fontSize: 'standard',
          position: 'safe-lower',
          highlightColor: '#F59E0B',
        },
        qualityChecks: [],
      };

      project.qualityChecks = runPreRenderQualityAudit(project);

      sendEvent({
        type: 'complete',
        project,
      });
      res.end();
    } catch (err) {
      sendEvent({
        type: 'error',
        error:
          err instanceof Error
            ? err.message
            : 'เกิดข้อผิดพลาดระหว่างสร้างโปรเจกต์ด้วย AI',
      });
      res.end();
    }
  });

  app.post('/api/render-mp4', async (req, res) => {
    try {
      const { project } = req.body as { project: VideoProject };
      if (!project || !Array.isArray(project.scenes) || project.scenes.length === 0) {
        res.status(400).json({ error: 'ไม่มีฉากสำหรับเรนเดอร์ MP4' });
        return;
      }

      const result = await renderProjectMp4(project);
      res.json(result);
    } catch (err) {
      res.status(500).json({
        error:
          err instanceof Error
            ? err.message
            : 'การเรนเดอร์ MP4 แนวตั้ง 1080p ล้มเหลว',
      });
    }
  });

  // Vite middleware in development, static dist in production
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`FinBio Studio server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
