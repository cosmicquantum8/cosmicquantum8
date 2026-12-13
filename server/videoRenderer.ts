import fs from 'fs';
import path from 'path';
import { execFile } from 'child_process';
import { promisify } from 'util';
import sharp, { type OverlayOptions } from 'sharp';
import type { VideoProject, VideoScene } from '../src/types/project';
import { calculateTimelineLayout } from '../src/utils/studioLogic';
import {
  AUDIO_CACHE_DIR,
  CUTOUTS_CACHE_DIR,
  RENDERS_CACHE_DIR,
  escapeXml,
  fetchAndCacheRemoteMedia,
  generateSatelliteImage,
} from './mediaProcessor';

const execFileAsync = promisify(execFile);

function wrapThaiLines(text: string, maxChars = 28): string {
  const clean = text.trim();
  if (clean.length <= maxChars) return clean;
  if (typeof Intl !== 'undefined' && 'Segmenter' in Intl) {
    const segmenter = new Intl.Segmenter('th', { granularity: 'word' });
    const words = Array.from(segmenter.segment(clean)).map((s) => s.segment);
    const lines: string[] = [];
    let current = '';
    for (const w of words) {
      if ((current + w).length > maxChars && current.trim()) {
        lines.push(current.trim());
        current = w.trimStart();
      } else {
        current += w;
      }
    }
    if (current.trim()) lines.push(current.trim());
    return lines.slice(0, 2).join('\\N');
  }
  return clean;
}

function toAssTimestamp(sec: number): string {
  const safe = Math.max(0, sec);
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = Math.floor(safe % 60);
  const cs = Math.floor((safe % 1) * 100);
  return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
}

function buildAssSubtitles(project: VideoProject): string {
  const { sceneWindows } = calculateTimelineLayout(project.scenes);
  const fontSize =
    project.subtitleStyle.fontSize === 'bold'
      ? 62
      : project.subtitleStyle.fontSize === 'compact'
      ? 48
      : 56;
  const marginV = project.subtitleStyle.position === 'center-focus' ? 680 : 370;

  const header = `[Script Info]
Title: ${project.subjectName}
ScriptType: v4.00+
PlayResX: 1080
PlayResY: 1920
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: ThaiSub,Noto Sans Thai,${fontSize},&H00FFFFFF,&H0000BFFF,&H000B0D11,&H900B0D11,-1,0,0,0,100,100,0,0,1,4,2,2,72,140,${marginV},1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
`;

  const events: string[] = [];
  project.scenes.forEach((scene, idx) => {
    const win = sceneWindows[idx];
    if (!win) return;
    for (const cue of scene.subtitles) {
      const start = toAssTimestamp(win.startSec + cue.startOffsetSec);
      const end = toAssTimestamp(win.startSec + cue.endOffsetSec);
      const wrapped = wrapThaiLines(cue.text, 26);
      events.push(`Dialogue: 0,${start},${end},ThaiSub,,0,0,0,,${wrapped}`);
    }
  });

  return header + events.join('\n') + '\n';
}

async function resolveSceneBaseImage(
  project: VideoProject,
  scene: VideoScene,
  width: number,
  height: number
): Promise<Buffer> {
  if (scene.visualType === 'satellite-map') {
    const satBuf = await generateSatelliteImage(
      project.satellite.lat,
      project.satellite.lng,
      project.satellite.zoom,
      project.satellite.name
    );
    return sharp(satBuf)
      .resize(width, height, { fit: 'cover', position: 'center' })
      .jpeg({ quality: 90 })
      .toBuffer();
  }

  const asset =
    project.assets.find((a) => a.id === scene.assetId) || project.assets[0];
  if (asset?.thumbUrl) {
    try {
      const cached = await fetchAndCacheRemoteMedia(asset.thumbUrl);
      const rawBuf = fs.readFileSync(cached.filePath);
      // Create atmospheric blurred fill + sharp centered subject layer
      const blurredBg = await sharp(rawBuf)
        .rotate()
        .resize(width, height, { fit: 'cover' })
        .blur(26)
        .modulate({ brightness: 0.48 })
        .toBuffer();

      const fg = await sharp(rawBuf)
        .rotate()
        .resize(width, Math.round(height * 0.68), {
          fit: 'cover',
          position: 'attention',
        })
        .toBuffer();

      return sharp(blurredBg)
        .composite([
          {
            input: fg,
            top: Math.round(height * 0.14),
            left: 0,
          },
        ])
        .jpeg({ quality: 90 })
        .toBuffer();
    } catch {
      // Fallback below
    }
  }

  // Fallback high-contrast financial studio chart backdrop
  const fallbackSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
    <defs>
      <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#0B0F1A"/>
        <stop offset="100%" stop-color="#172033"/>
      </linearGradient>
    </defs>
    <rect width="${width}" height="${height}" fill="url(#bg)"/>
    <path d="M0 1120 L180 1050 L360 1090 L560 880 L760 930 L960 680 L1080 620" fill="none" stroke="#F59E0B" stroke-width="5" stroke-opacity="0.65"/>
  </svg>`;
  return sharp(Buffer.from(fallbackSvg)).jpeg({ quality: 90 }).toBuffer();
}

async function buildSceneFramePng(
  project: VideoProject,
  scene: VideoScene,
  outPath: string
): Promise<void> {
  // Render at 1080x1920 base canvas
  const w = 1080;
  const h = 1920;
  const baseBuf = await resolveSceneBaseImage(project, scene, w, h);

  const composites: OverlayOptions[] = [];

  // Optional cutout overlay
  if (scene.showCutoutOverlay && project.cutout?.cutoutUrl) {
    const filename = path.basename(project.cutout.cutoutUrl.split('?')[0]);
    const cutoutPath = path.join(CUTOUTS_CACHE_DIR, filename);
    if (fs.existsSync(cutoutPath)) {
      const scaledCutout = await sharp(cutoutPath)
        .resize(780, 975, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
        .toBuffer();
      composites.push({
        input: scaledCutout,
        left: 150,
        top: 620,
      });
    }
  }

  // Editorial scrim + Top headline card + Bottom Commons credit attribution
  const overlaySvg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
    <defs>
      <linearGradient id="topScrim" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#07090E" stop-opacity="0.88"/>
        <stop offset="100%" stop-color="#07090E" stop-opacity="0"/>
      </linearGradient>
      <linearGradient id="botScrim" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#07090E" stop-opacity="0"/>
        <stop offset="100%" stop-color="#07090E" stop-opacity="0.92"/>
      </linearGradient>
    </defs>
    <rect x="0" y="0" width="${w}" height="440" fill="url(#topScrim)"/>
    <rect x="0" y="1300" width="${w}" height="620" fill="url(#botScrim)"/>

    <text x="72" y="160" font-family="Outfit, Noto Sans Thai, sans-serif" font-size="30" font-weight="700" fill="#F59E0B">${escapeXml(
      project.subjectName.toUpperCase()
    )} · ${escapeXml(scene.statBadge || project.subjectRole)}</text>

    <text x="72" y="232" font-family="Noto Sans Thai, sans-serif" font-size="56" font-weight="700" fill="#FFFFFF">${escapeXml(
      scene.headline
    )}</text>

    <text x="72" y="1852" font-family="Noto Sans Thai, sans-serif" font-size="22" font-weight="500" fill="#CBD5E1">${escapeXml(
      (scene.creditLabel || 'Wikimedia Commons · CC BY-SA').slice(0, 56)
    )}</text>
  </svg>`;

  composites.push({ input: Buffer.from(overlaySvg), top: 0, left: 0 });

  await sharp(baseBuf)
    .composite(composites)
    .png()
    .toFile(outPath);
}

export async function renderProjectMp4(project: VideoProject): Promise<{
  mp4Url: string;
  filePath: string;
  sizeBytes: number;
  durationSec: number;
}> {
  const workDir = path.join(RENDERS_CACHE_DIR, `job_${project.id}`);
  fs.mkdirSync(workDir, { recursive: true });

  const finalName = `${project.id.replace(/[^a-zA-Z0-9_-]/g, '')}.mp4`;
  const finalOutPath = path.join(RENDERS_CACHE_DIR, finalName);

  const segmentPaths: string[] = [];
  const audioPaths: string[] = [];

  // Build scene PNG frames and encode segments in parallel batches of 3 for fast 1080p export
  const buildOneScene = async (i: number) => {
    const scene = project.scenes[i];
    const framePng = path.join(workDir, `frame_${i}.png`);
    const segMp4 = path.join(workDir, `seg_${i}.mp4`);
    await buildSceneFramePng(project, scene, framePng);

    const dur = Math.max(1.5, scene.durationSec);
    const totalFrames = Math.max(30, Math.round(dur * 30));

    let zoomExpr = `min(zoom+0.0014,1.18)`;
    let xExpr = `iw/2-(iw/zoom/2)`;
    let yExpr = `ih/2-(ih/zoom/2)`;

    if (scene.motionEffect === 'zoom-out') {
      zoomExpr = `if(eq(on,1),1.16,max(1.0,zoom-0.0012))`;
    } else if (scene.motionEffect === 'pan-left') {
      zoomExpr = `1.12`;
      xExpr = `(iw-iw/zoom)*on/${totalFrames}`;
    } else if (scene.motionEffect === 'pan-right') {
      zoomExpr = `1.12`;
      xExpr = `(iw-iw/zoom)*(1-on/${totalFrames})`;
    } else if (scene.motionEffect === 'whip-zoom') {
      zoomExpr = `min(zoom+0.0022,1.24)`;
    } else if (scene.motionEffect === 'satellite-flyover') {
      zoomExpr = `min(zoom+0.0020,1.26)`;
    }

    const vf = `scale=1280:2276,zoompan=z='${zoomExpr}':x='${xExpr}':y='${yExpr}':d=${totalFrames}:s=1080x1920:fps=30,format=yuv420p`;

    await execFileAsync('ffmpeg', [
      '-y',
      '-loop',
      '1',
      '-i',
      framePng,
      '-vf',
      vf,
      '-t',
      dur.toFixed(3),
      '-c:v',
      'libx264',
      '-preset',
      'veryfast',
      '-crf',
      '22',
      '-an',
      segMp4,
    ]);

    const sceneWavOut = path.join(workDir, `voice_${i}.wav`);
    const audioFilename = scene.audioUrl
      ? path.basename(scene.audioUrl.split('?')[0])
      : '';
    const existingWav = audioFilename
      ? path.join(AUDIO_CACHE_DIR, audioFilename)
      : '';

    if (existingWav && fs.existsSync(existingWav)) {
      await execFileAsync('ffmpeg', [
        '-y',
        '-i',
        existingWav,
        '-af',
        `aresample=44100,apad=whole_dur=${dur.toFixed(3)}`,
        '-t',
        dur.toFixed(3),
        '-ac',
        '2',
        '-ar',
        '44100',
        sceneWavOut,
      ]);
    } else {
      await execFileAsync('ffmpeg', [
        '-y',
        '-f',
        'lavfi',
        '-i',
        `anullsrc=channel_layout=stereo:sample_rate=44100`,
        '-t',
        dur.toFixed(3),
        sceneWavOut,
      ]);
    }

    return { segMp4, sceneWavOut };
  };

  for (let start = 0; start < project.scenes.length; start += 3) {
    const batchIndices = [start, start + 1, start + 2].filter(
      (idx) => idx < project.scenes.length
    );
    const results = await Promise.all(batchIndices.map(buildOneScene));
    for (const r of results) {
      segmentPaths.push(r.segMp4);
      audioPaths.push(r.sceneWavOut);
    }
  }

  // Concat video segments
  const videoConcatList = path.join(workDir, 'videos.txt');
  fs.writeFileSync(
    videoConcatList,
    segmentPaths.map((p) => `file '${p.replace(/'/g, "'\\''")}'`).join('\n')
  );
  const rawVideoPath = path.join(workDir, 'concat_video.mp4');
  await execFileAsync('ffmpeg', [
    '-y',
    '-f',
    'concat',
    '-safe',
    '0',
    '-i',
    videoConcatList,
    '-c',
    'copy',
    rawVideoPath,
  ]);

  // Concat voiceover tracks
  const audioConcatList = path.join(workDir, 'audios.txt');
  fs.writeFileSync(
    audioConcatList,
    audioPaths.map((p) => `file '${p.replace(/'/g, "'\\''")}'`).join('\n')
  );
  const voiceTrackPath = path.join(workDir, 'voice_full.wav');
  await execFileAsync('ffmpeg', [
    '-y',
    '-f',
    'concat',
    '-safe',
    '0',
    '-i',
    audioConcatList,
    '-c',
    'copy',
    voiceTrackPath,
  ]);

  const { totalDurationSec } = calculateTimelineLayout(project.scenes);

  // Generate procedural BGM track matching preset
  const bgmPath = path.join(workDir, 'bgm.wav');
  const freqA =
    project.audioMix.bgmPreset === 'finance-minimal'
      ? 110
      : project.audioMix.bgmPreset === 'cinematic-rise'
      ? 98
      : 130.81;
  const freqB = freqA * 1.5;
  await execFileAsync('ffmpeg', [
    '-y',
    '-f',
    'lavfi',
    '-i',
    `sine=frequency=${freqA}:sample_rate=44100:duration=${totalDurationSec.toFixed(2)}`,
    '-f',
    'lavfi',
    '-i',
    `sine=frequency=${freqB}:sample_rate=44100:duration=${totalDurationSec.toFixed(2)}`,
    '-filter_complex',
    `[0:a][1:a]amix=inputs=2:weights=0.6 0.4,lowpass=f=520,tremolo=f=1.6:d=0.35,afade=t=in:st=0:d=1.2,afade=t=out:st=${Math.max(
      0,
      totalDurationSec - 1.5
    ).toFixed(2)}:d=1.5`,
    '-ac',
    '2',
    '-ar',
    '44100',
    bgmPath,
  ]);

  // Mix voice + BGM with explicit aformat for FFmpeg 4.4 sidechaincompress compatibility
  const voiceGain = (project.audioMix.voiceVolume / 100).toFixed(2);
  const bgmGain = ((project.audioMix.bgmVolume / 100) * 0.42).toFixed(2);
  const mixedAudioPath = path.join(workDir, 'mixed_audio.wav');

  const audioFilter = project.audioMix.duckingEnabled
    ? `[0:a]aformat=sample_fmts=fltp:sample_rates=44100:channel_layouts=stereo,volume=${voiceGain},asplit=2[v1][v2];[1:a]aformat=sample_fmts=fltp:sample_rates=44100:channel_layouts=stereo,volume=${bgmGain}[bgm];[bgm][v2]sidechaincompress=threshold=0.03:ratio=5:attack=40:release=350[ducked];[v1][ducked]amix=inputs=2:duration=first:normalize=0[outa]`
    : `[0:a]aformat=sample_fmts=fltp:sample_rates=44100:channel_layouts=stereo,volume=${voiceGain}[v1];[1:a]aformat=sample_fmts=fltp:sample_rates=44100:channel_layouts=stereo,volume=${bgmGain}[bgm];[v1][bgm]amix=inputs=2:duration=first:normalize=0[outa]`;

  await execFileAsync('ffmpeg', [
    '-y',
    '-i',
    voiceTrackPath,
    '-i',
    bgmPath,
    '-filter_complex',
    audioFilter,
    '-map',
    '[outa]',
    '-ac',
    '2',
    '-ar',
    '44100',
    mixedAudioPath,
  ]);

  // Write ASS subtitle file and overlay fixed bottom-right brand logo matching reference (12.9% width, 9.3% right, 5% bottom)
  const assPath = path.join(workDir, 'subtitles.ass');
  fs.writeFileSync(assPath, buildAssSubtitles(project), 'utf8');

  const escapedAss = assPath.replace(/\\/g, '/').replace(/:/g, '\\:');
  const logoSrcPath = path.resolve(
    process.cwd(),
    'public/assets/aistudio/logoCATz_________c1083af1.png'
  );
  const preparedLogoPath = path.join(workDir, 'brand_logo.png');
  const hasBrandLogo = fs.existsSync(logoSrcPath);

  if (hasBrandLogo) {
    // 1080 * 0.129 ≈ 139px wide; margins: 1080 * 0.093 ≈ 100px right, 1920 * 0.05 = 96px bottom
    await sharp(logoSrcPath)
      .resize({ width: 139 })
      .png()
      .toFile(preparedLogoPath);
  }

  const finalArgs = hasBrandLogo
    ? [
        '-y',
        '-i',
        rawVideoPath,
        '-i',
        mixedAudioPath,
        '-i',
        preparedLogoPath,
        '-filter_complex',
        `[0:v]ass='${escapedAss}'[sub];[sub][2:v]overlay=W-w-100:H-h-96[outv]`,
        '-map',
        '[outv]',
        '-map',
        '1:a',
        '-c:v',
        'libx264',
        '-preset',
        'veryfast',
        '-crf',
        '21',
        '-pix_fmt',
        'yuv420p',
        '-c:a',
        'aac',
        '-b:a',
        '192k',
        '-movflags',
        '+faststart',
        '-shortest',
        finalOutPath,
      ]
    : [
        '-y',
        '-i',
        rawVideoPath,
        '-i',
        mixedAudioPath,
        '-vf',
        `ass='${escapedAss}'`,
        '-c:v',
        'libx264',
        '-preset',
        'veryfast',
        '-crf',
        '21',
        '-pix_fmt',
        'yuv420p',
        '-c:a',
        'aac',
        '-b:a',
        '192k',
        '-movflags',
        '+faststart',
        '-shortest',
        finalOutPath,
      ];

  await execFileAsync('ffmpeg', finalArgs);

  const stats = fs.statSync(finalOutPath);
  return {
    mp4Url: `/api/media/renders/${finalName}?t=${Date.now()}`,
    filePath: finalOutPath,
    sizeBytes: stats.size,
    durationSec: totalDurationSec,
  };
}
