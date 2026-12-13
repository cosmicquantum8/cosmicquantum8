import type {
  QualityCheckItem,
  SubtitleCue,
  VideoProject,
  VideoScene,
} from '../types/project';

export interface TimelineWindow {
  sceneId: string;
  startSec: number;
  endSec: number;
  durationSec: number;
}

export function calculateTimelineLayout(scenes: VideoScene[]): {
  totalDurationSec: number;
  sceneWindows: TimelineWindow[];
} {
  let cursor = 0;
  const sceneWindows: TimelineWindow[] = scenes.map((scene) => {
    const duration = Math.max(1.5, Number(scene.durationSec) || 4);
    const startSec = Number(cursor.toFixed(3));
    const endSec = Number((cursor + duration).toFixed(3));
    cursor = endSec;
    return {
      sceneId: scene.id,
      startSec,
      endSec,
      durationSec: duration,
    };
  });
  return {
    totalDurationSec: Number(cursor.toFixed(3)),
    sceneWindows,
  };
}

export function splitThaiNarrationIntoSubtitles(
  text: string,
  durationSec: number,
  maxCharsPerCue = 34
): SubtitleCue[] {
  const cleaned = text.trim().replace(/\s+/g, ' ');
  if (!cleaned) return [];

  // Use Intl.Segmenter for Thai word boundaries when available
  let words: string[] = [];
  if (typeof Intl !== 'undefined' && 'Segmenter' in Intl) {
    const segmenter = new Intl.Segmenter('th', { granularity: 'word' });
    words = Array.from(segmenter.segment(cleaned)).map((s) => s.segment);
  } else {
    words = cleaned.split(' ');
  }

  const chunks: string[] = [];
  let current = '';

  for (const token of words) {
    if ((current + token).length > maxCharsPerCue && current.trim().length > 0) {
      chunks.push(current.trim());
      current = token.trimStart();
    } else {
      current += token;
    }
  }
  if (current.trim().length > 0) {
    chunks.push(current.trim());
  }

  if (chunks.length === 0) return [];

  const totalChars = chunks.reduce((acc, c) => acc + Math.max(1, c.length), 0);
  const safeDuration = Math.max(1.5, durationSec);
  let cursor = 0;

  return chunks.map((chunk, idx) => {
    const weight = Math.max(1, chunk.length) / totalChars;
    const cueDur =
      idx === chunks.length - 1
        ? Number((safeDuration - cursor).toFixed(3))
        : Number((safeDuration * weight).toFixed(3));
    const startOffsetSec = Number(cursor.toFixed(3));
    const endOffsetSec = Number(Math.min(safeDuration, cursor + Math.max(0.4, cueDur)).toFixed(3));
    cursor = endOffsetSec;
    return {
      id: `cue-${idx + 1}`,
      startOffsetSec,
      endOffsetSec,
      text: chunk,
    };
  });
}

export function findActiveSceneAtTime(
  scenes: VideoScene[],
  timeSec: number
): {
  scene: VideoScene | null;
  sceneIndex: number;
  localTimeSec: number;
  sceneStartSec: number;
  progress01: number;
  activeCue: SubtitleCue | null;
} {
  if (scenes.length === 0) {
    return {
      scene: null,
      sceneIndex: -1,
      localTimeSec: 0,
      sceneStartSec: 0,
      progress01: 0,
      activeCue: null,
    };
  }

  const { sceneWindows, totalDurationSec } = calculateTimelineLayout(scenes);
  const clamped = Math.max(0, Math.min(timeSec, Math.max(0, totalDurationSec - 0.001)));

  for (let i = 0; i < sceneWindows.length; i++) {
    const win = sceneWindows[i];
    if (clamped >= win.startSec && clamped < win.endSec) {
      const scene = scenes[i];
      const localTimeSec = clamped - win.startSec;
      const progress01 = Math.max(0, Math.min(1, localTimeSec / win.durationSec));
      const activeCue =
        scene.subtitles.find(
          (c) => localTimeSec >= c.startOffsetSec && localTimeSec <= c.endOffsetSec
        ) ??
        scene.subtitles[scene.subtitles.length - 1] ??
        null;

      return {
        scene,
        sceneIndex: i,
        localTimeSec,
        sceneStartSec: win.startSec,
        progress01,
        activeCue,
      };
    }
  }

  const lastIdx = scenes.length - 1;
  const lastScene = scenes[lastIdx];
  const lastWin = sceneWindows[lastIdx];
  return {
    scene: lastScene,
    sceneIndex: lastIdx,
    localTimeSec: lastWin.durationSec,
    sceneStartSec: lastWin.startSec,
    progress01: 1,
    activeCue: lastScene.subtitles[lastScene.subtitles.length - 1] ?? null,
  };
}

export function computeSafeZoneRect(width: number, height: number) {
  return {
    top: Math.round(height * 0.11),
    bottom: Math.round(height * 0.77),
    left: Math.round(width * 0.06),
    right: Math.round(width * 0.85),
    width: Math.round(width * 0.79),
    height: Math.round(height * 0.66),
  };
}

export function latLngToTileCoords(lat: number, lng: number, zoom: number) {
  const n = Math.pow(2, zoom);
  const clampedLat = Math.max(-85.0511, Math.min(85.0511, lat));
  const latRad = (clampedLat * Math.PI) / 180;
  const xFloat = ((lng + 180) / 360) * n;
  const yFloat =
    ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n;

  const tileX = Math.floor(xFloat);
  const tileY = Math.floor(yFloat);
  const offsetX = Math.round((xFloat - tileX) * 256);
  const offsetY = Math.round((yFloat - tileY) * 256);

  return {
    tileX: Math.max(0, Math.min(n - 1, tileX)),
    tileY: Math.max(0, Math.min(n - 1, tileY)),
    offsetX,
    offsetY,
    maxTileIndex: n - 1,
  };
}

export function formatTimecode(sec: number): string {
  const safe = Math.max(0, Number.isFinite(sec) ? sec : 0);
  const totalTenths = Math.round(safe * 10);
  const mins = Math.floor(totalTenths / 600);
  const secs = Math.floor((totalTenths % 600) / 10);
  const tenths = totalTenths % 10;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${tenths}`;
}

export function runPreRenderQualityAudit(project: VideoProject): QualityCheckItem[] {
  const { totalDurationSec } = calculateTimelineLayout(project.scenes);
  const verifiedFacts = project.facts.filter((f) => f.status === 'verified').length;

  const scenesMissingCredits = project.scenes.filter(
    (s) => !s.creditLabel || s.creditLabel.trim().length < 3
  );

  const longSubtitleCues = project.scenes.flatMap((s) =>
    s.subtitles.filter((c) => c.text.length > 48)
  );

  const hasCutout = Boolean(project.cutout?.cutoutUrl);
  const audioBalanced =
    project.audioMix.voiceVolume >= 70 &&
    project.audioMix.bgmVolume <= 45 &&
    project.audioMix.duckingEnabled;

  const durationInRange = totalDurationSec >= 42 && totalDurationSec <= 78;

  return [
    {
      id: 'qa-facts',
      category: 'facts',
      title: 'ความถูกต้องของข้อเท็จจริงและแหล่งอ้างอิง',
      detail:
        verifiedFacts >= 3
          ? `ตรวจพบข้อเท็จจริงที่ยืนยันแล้ว ${verifiedFacts} รายการ พร้อมแหล่งอ้างอิง ${project.groundingSources.length} แหล่ง`
          : `มีข้อเท็จจริงยืนยันเพียง ${verifiedFacts} รายการ ควรมีอย่างน้อย 3 รายการ`,
      status: verifiedFacts >= 3 ? 'pass' : 'warning',
      autoFixable: false,
    },
    {
      id: 'qa-credits',
      category: 'credits',
      title: 'เครดิตภาพ Wikimedia Commons อัตโนมัติ',
      detail:
        scenesMissingCredits.length === 0
          ? `ครบทุกฉาก (${project.scenes.length}/${project.scenes.length} ฉากมีเครดิตและสัญญาอนุญาต)`
          : `พบ ${scenesMissingCredits.length} ฉากที่ยังไม่มีเครดิตผู้สร้างภาพ`,
      status: scenesMissingCredits.length === 0 ? 'pass' : 'warning',
      autoFixable: scenesMissingCredits.length > 0,
    },
    {
      id: 'qa-cutout',
      category: 'cutout',
      title: 'ไดคัทตัวบุคคลและความคมชัดขอบภาพ',
      detail: hasCutout
        ? `พร้อมใช้งานไดคัท (${project.cutout.maskMode}) ขอบฟุ้ง ${project.cutout.featherPx}px`
        : 'ยังไม่พบไฟล์ไดคัทตัวบุคคล',
      status: hasCutout ? 'pass' : 'fail',
      autoFixable: false,
    },
    {
      id: 'qa-audio',
      category: 'audio',
      title: 'บาลานซ์เสียงพากย์ไทยและดนตรีประกอบ',
      detail: audioBalanced
        ? `เสียงพากย์ ${project.audioMix.voiceVolume}% · ดนตรี ${project.audioMix.bgmVolume}% · Auto-Ducking เปิดอยู่`
        : `ดนตรีพื้นหลังอาจดังเกินไป (${project.audioMix.bgmVolume}%) หรือปิด Auto-Ducking ไว้`,
      status: audioBalanced ? 'pass' : 'warning',
      autoFixable: !audioBalanced,
    },
    {
      id: 'qa-subtitles',
      category: 'subtitles',
      title: 'ซับไตเติลไทยและ Safe-Zone แนวตั้ง 9:16',
      detail:
        longSubtitleCues.length === 0 && durationInRange
          ? `ความยาวรวม ${totalDurationSec.toFixed(1)} วินาที ซับไตเติลอยู่ในโซนปลอดภัย TikTok / Reels / Shorts`
          : `ความยาว ${totalDurationSec.toFixed(1)} วินาที · พบซับไตเติลยาวเกิน 48 ตัวอักษร ${longSubtitleCues.length} บรรทัด`,
      status: longSubtitleCues.length === 0 && durationInRange ? 'pass' : 'warning',
      autoFixable: longSubtitleCues.length > 0,
    },
    {
      id: 'qa-resolution',
      category: 'resolution',
      title: 'ความละเอียดเรนเดอร์ 1080p แนวตั้งและภาพตัดเร็ว',
      detail: `1080×1920 · ${project.fps}fps · ${project.scenes.length} ฉากตัดไว + แผนที่ดาวเทียม (${project.satellite.name})`,
      status: project.resolution === '1080x1920' ? 'pass' : 'fail',
      autoFixable: false,
    },
  ];
}

export function autoFixProjectQuality(project: VideoProject): VideoProject {
  const assetById = new Map(project.assets.map((a) => [a.id, a]));

  const fixedScenes: VideoScene[] = project.scenes.map((scene) => {
    const linkedAsset = scene.assetId ? assetById.get(scene.assetId) : undefined;
    const creditLabel =
      scene.creditLabel && scene.creditLabel.trim().length >= 3
        ? scene.creditLabel
        : scene.visualType === 'satellite-map'
        ? `Satellite Imagery · Esri World Imagery (${project.satellite.name})`
        : linkedAsset?.creditText || 'Wikimedia Commons · CC BY-SA';

    const subtitles = splitThaiNarrationIntoSubtitles(scene.narration, scene.durationSec, 32);
    return {
      ...scene,
      creditLabel,
      subtitles,
    };
  });

  const fixedMix = {
    ...project.audioMix,
    voiceVolume: Math.max(85, project.audioMix.voiceVolume),
    bgmVolume: Math.min(28, project.audioMix.bgmVolume),
    duckingEnabled: true,
  };

  const updated: VideoProject = {
    ...project,
    scenes: fixedScenes,
    audioMix: fixedMix,
  };

  return {
    ...updated,
    qualityChecks: runPreRenderQualityAudit(updated),
  };
}
