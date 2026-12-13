import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Scissors,
  MapPin,
  Search,
  AlertCircle,
  Loader2,
  History,
} from 'lucide-react';
import type {
  AudioMixSettings,
  CommonsAsset,
  CutoutProfile,
  PipelineProgress,
  SatelliteLocation,
  SubtitleStyle,
  VideoProject,
  VideoScene,
} from './types/project';
import {
  autoFixProjectQuality,
  calculateTimelineLayout,
  findActiveSceneAtTime,
  runPreRenderQualityAudit,
  splitThaiNarrationIntoSubtitles,
} from './utils/studioLogic';
import { StudioAudioEngine } from './utils/audioPlayer';
import { TopBar, type StudioTabId } from './components/TopBar';
import { VerticalPreviewPlayer } from './components/VerticalPreviewPlayer';
import { TimelineTrack } from './components/TimelineTrack';
import { SceneInspector } from './components/SceneInspector';
import { FactsAndScriptView } from './components/FactsAndScriptView';
import { MediaCreditsView } from './components/MediaCreditsView';
import { QualityExportView } from './components/QualityExportView';

const STORAGE_KEY = 'finbio_saved_projects_v1';

const PRESET_FIGURES = [
  'Vitalik Buterin',
  'Warren Buffett',
  'Changpeng Zhao',
  'Satoshi Nakamoto',
  'Ray Dalio',
];

export default function App() {
  const [project, setProject] = useState<VideoProject | null>(null);
  const [savedProjects, setSavedProjects] = useState<VideoProject[]>([]);
  const [loadingDemo, setLoadingDemo] = useState(true);
  const [activeTab, setActiveTab] = useState<StudioTabId>('studio');

  const [subjectInput, setSubjectInput] = useState('');
  const [voiceStyleInput, setVoiceStyleInput] =
    useState<AudioMixSettings['voiceStyle']>('documentary');
  const [isGenerating, setIsGenerating] = useState(false);
  const [pipelineProgress, setPipelineProgress] =
    useState<PipelineProgress | null>(null);
  const [pipelineError, setPipelineError] = useState<string | null>(null);

  const [selectedSceneId, setSelectedSceneId] = useState<string>('scene-1');
  const [currentTimeSec, setCurrentTimeSec] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [showSafeZone, setShowSafeZone] = useState(false);

  const [isSynthesizingVoice, setIsSynthesizingVoice] = useState(false);
  const [isRendering, setIsRendering] = useState(false);
  const [renderError, setRenderError] = useState<string | null>(null);
  const [renderedInfo, setRenderedInfo] = useState<{
    mp4Url: string;
    sizeBytes: number;
    durationSec: number;
  } | null>(null);

  const audioEngineRef = useRef<StudioAudioEngine | null>(null);
  const lastSceneIdDuringPlayRef = useRef<string | null>(null);
  const currentTimeRef = useRef(0);
  currentTimeRef.current = currentTimeSec;

  // Load saved history and initial Wikimedia-backed demo project
  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as VideoProject[];
        if (Array.isArray(parsed)) {
          setSavedProjects(parsed.slice(0, 8));
        }
      }
    } catch {
      // Ignore storage parse error
    }

    let cancelled = false;
    (async () => {
      try {
        const res = await fetch('/api/demo-project');
        const data = (await res.json()) as { project?: VideoProject; error?: string };
        if (!cancelled && data.project) {
          setProject(data.project);
          setSelectedSceneId(data.project.scenes[0]?.id || 'scene-1');
        } else if (!cancelled && data.error) {
          setPipelineError(data.error);
        }
      } catch (err) {
        if (!cancelled) {
          setPipelineError(
            err instanceof Error ? err.message : 'ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้'
          );
        }
      } finally {
        if (!cancelled) setLoadingDemo(false);
      }
    })();

    return () => {
      cancelled = true;
      audioEngineRef.current?.stopAll();
    };
  }, []);

  // Persist current project to localStorage history whenever generated/updated
  const persistProject = useCallback((proj: VideoProject) => {
    setSavedProjects((prev) => {
      const filtered = prev.filter((p) => p.id !== proj.id);
      const next = [proj, ...filtered].slice(0, 8);
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage quota error
      }
      return next;
    });
  }, []);

  // Playback loop via requestAnimationFrame
  useEffect(() => {
    if (!isPlaying || !project) {
      audioEngineRef.current?.stopAll();
      lastSceneIdDuringPlayRef.current = null;
      return;
    }

    if (!audioEngineRef.current) {
      audioEngineRef.current = new StudioAudioEngine();
    }
    const engine = audioEngineRef.current;
    engine.startBgm(project.audioMix, isMuted);

    const { totalDurationSec } = calculateTimelineLayout(project.scenes);
    let lastTs = performance.now();
    let rafId = 0;

    const tick = (now: number) => {
      const dt = Math.min(0.1, (now - lastTs) / 1000);
      lastTs = now;
      const nextTime = currentTimeRef.current + dt;

      if (nextTime >= totalDurationSec) {
        setCurrentTimeSec(0);
        setIsPlaying(false);
        return;
      }

      const active = findActiveSceneAtTime(project.scenes, nextTime);
      if (active.scene && active.scene.id !== lastSceneIdDuringPlayRef.current) {
        if (lastSceneIdDuringPlayRef.current !== null) {
          engine.playTransitionSfx(project.audioMix);
        }
        lastSceneIdDuringPlayRef.current = active.scene.id;
        setSelectedSceneId(active.scene.id);
        engine.playSceneVoice(
          active.scene.audioUrl,
          active.localTimeSec,
          project.audioMix
        );
      }

      setCurrentTimeSec(nextTime);
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      engine.stopAll();
    };
  }, [isPlaying, project, isMuted]);

  // Keep audio volume live while playing
  useEffect(() => {
    if (project && audioEngineRef.current) {
      audioEngineRef.current.updateMix(project.audioMix, isMuted);
    }
  }, [project?.audioMix, isMuted, project]);

  const activeScene = useMemo(() => {
    if (!project) return null;
    return (
      project.scenes.find((s) => s.id === selectedSceneId) || project.scenes[0] || null
    );
  }, [project, selectedSceneId]);

  const updateProjectWithAudit = useCallback(
    (updater: (prev: VideoProject) => VideoProject) => {
      setProject((prev) => {
        if (!prev) return prev;
        const next = updater(prev);
        const { totalDurationSec } = calculateTimelineLayout(next.scenes);
        const withTotal: VideoProject = {
          ...next,
          totalDurationSec,
        };
        withTotal.qualityChecks = runPreRenderQualityAudit(withTotal);
        persistProject(withTotal);
        return withTotal;
      });
    },
    [persistProject]
  );

  const handleUpdateScene = useCallback(
    (sceneId: string, patch: Partial<VideoScene>) => {
      updateProjectWithAudit((prev) => ({
        ...prev,
        scenes: prev.scenes.map((s) => {
          if (s.id !== sceneId) return s;
          const nextNarration =
            patch.narration !== undefined ? patch.narration : s.narration;
          const nextDur =
            patch.durationSec !== undefined ? patch.durationSec : s.durationSec;
          const subtitles =
            patch.narration !== undefined || patch.durationSec !== undefined
              ? splitThaiNarrationIntoSubtitles(nextNarration, nextDur, 32)
              : s.subtitles;
          return {
            ...s,
            ...patch,
            subtitles,
          };
        }),
      }));
    },
    [updateProjectWithAudit]
  );

  const handleUpdateAudioMix = useCallback(
    (patch: Partial<AudioMixSettings>) => {
      updateProjectWithAudit((prev) => ({
        ...prev,
        audioMix: { ...prev.audioMix, ...patch },
      }));
    },
    [updateProjectWithAudit]
  );

  const handleUpdateCutout = useCallback(
    (patch: Partial<CutoutProfile>) => {
      updateProjectWithAudit((prev) => ({
        ...prev,
        cutout: { ...prev.cutout, ...patch },
      }));
    },
    [updateProjectWithAudit]
  );

  const handleUpdateSubtitleStyle = useCallback(
    (patch: Partial<SubtitleStyle>) => {
      updateProjectWithAudit((prev) => ({
        ...prev,
        subtitleStyle: { ...prev.subtitleStyle, ...patch },
      }));
    },
    [updateProjectWithAudit]
  );

  const handleGenerateProject = async (targetName?: string) => {
    const query = (targetName ?? subjectInput).trim();
    if (query.length < 2) {
      setPipelineError('กรุณาพิมพ์ชื่อบุคคลในวงการคริปโตหรือการลงทุนอย่างน้อย 2 ตัวอักษร');
      return;
    }

    setSubjectInput(query);
    setPipelineError(null);
    setIsGenerating(true);
    setIsPlaying(false);
    setRenderedInfo(null);
    setPipelineProgress({
      stage: 'facts',
      label: `กำลังเริ่มต้นโปรเจกต์ของ ${query}...`,
      percent: 8,
    });

    try {
      const response = await fetch('/api/generate-project', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          subjectName: query,
          voiceStyle: voiceStyleInput,
          voiceName: project?.audioMix.voiceName || 'Kore',
          bgmPreset: project?.audioMix.bgmPreset || 'ambient-pulse',
        }),
      });

      if (!response.ok || !response.body) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(errData.error || 'การสร้างคลิปด้วย AI ล้มเหลว');
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split('\n\n');
        buffer = events.pop() || '';

        for (const evt of events) {
          const line = evt.trim();
          if (!line.startsWith('data:')) continue;
          const payload = JSON.parse(line.slice(5).trim()) as {
            type: 'progress' | 'complete' | 'error';
            stage?: PipelineProgress['stage'];
            label?: string;
            percent?: number;
            project?: VideoProject;
            error?: string;
          };

          if (payload.type === 'progress' && payload.stage) {
            setPipelineProgress({
              stage: payload.stage,
              label: payload.label || 'กำลังประมวลผล...',
              percent: payload.percent || 20,
            });
          } else if (payload.type === 'error') {
            throw new Error(payload.error || 'เกิดข้อผิดพลาดในขั้นตอน AI');
          } else if (payload.type === 'complete' && payload.project) {
            setProject(payload.project);
            persistProject(payload.project);
            setSelectedSceneId(payload.project.scenes[0]?.id || 'scene-1');
            setCurrentTimeSec(0);
            setActiveTab('studio');
          }
        }
      }
    } catch (err) {
      setPipelineError(
        err instanceof Error ? err.message : 'ไม่สามารถสร้างโปรเจกต์ได้'
      );
    } finally {
      setIsGenerating(false);
      setPipelineProgress(null);
    }
  };

  const handleSynthesizeAllVoices = async () => {
    if (!project) return;
    setIsSynthesizingVoice(true);
    setPipelineError(null);
    try {
      const res = await fetch('/api/synthesize-voices', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ project }),
      });
      const data = (await res.json()) as { project?: VideoProject; error?: string };
      if (!res.ok || !data.project) {
        throw new Error(data.error || 'สังเคราะห์เสียงพากย์ไม่สำเร็จ');
      }
      setProject(data.project);
      persistProject(data.project);
    } catch (err) {
      setPipelineError(
        err instanceof Error ? err.message : 'ไม่สามารถพากย์เสียง Gemini TTS ได้'
      );
    } finally {
      setIsSynthesizingVoice(false);
    }
  };

  const handleRegenerateCutout = async (
    asset: CommonsAsset,
    maskMode: CutoutProfile['maskMode'],
    rimColor: string
  ) => {
    const res = await fetch('/api/cutout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sourceUrl: asset.thumbUrl,
        assetId: asset.id,
        maskMode,
        rimColor,
        featherPx: project?.cutout.featherPx || 3,
      }),
    });
    const data = (await res.json()) as { cutoutUrl?: string; error?: string };
    if (res.ok && data.cutoutUrl) {
      updateProjectWithAudit((prev) => ({
        ...prev,
        cutout: {
          ...prev.cutout,
          sourceAssetId: asset.id,
          cutoutUrl: data.cutoutUrl!,
          maskMode,
          rimColor,
        },
      }));
    }
  };

  const handleStartRender = async () => {
    if (!project) return;
    setActiveTab('export');
    setIsRendering(true);
    setRenderError(null);
    setIsPlaying(false);

    try {
      const res = await fetch('/api/render-mp4', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ project }),
      });
      const data = (await res.json()) as {
        mp4Url?: string;
        sizeBytes?: number;
        durationSec?: number;
        error?: string;
      };
      if (!res.ok || !data.mp4Url) {
        throw new Error(data.error || 'เรนเดอร์ MP4 ไม่สำเร็จ');
      }
      setRenderedInfo({
        mp4Url: data.mp4Url,
        sizeBytes: data.sizeBytes || 0,
        durationSec: data.durationSec || project.totalDurationSec,
      });
    } catch (err) {
      setRenderError(
        err instanceof Error ? err.message : 'เกิดข้อผิดพลาดระหว่างเรนเดอร์ MP4 1080p'
      );
    } finally {
      setIsRendering(false);
    }
  };

  const handleStepScene = (delta: number) => {
    if (!project) return;
    const { sceneWindows } = calculateTimelineLayout(project.scenes);
    const curIdx = project.scenes.findIndex((s) => s.id === selectedSceneId);
    const nextIdx = Math.max(
      0,
      Math.min(project.scenes.length - 1, (curIdx === -1 ? 0 : curIdx) + delta)
    );
    const target = project.scenes[nextIdx];
    const win = sceneWindows[nextIdx];
    if (target && win) {
      setSelectedSceneId(target.id);
      setCurrentTimeSec(win.startSec);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#0B0D11] text-[#F1F3F6]">
      <TopBar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onOpenRender={handleStartRender}
        isRendering={isRendering}
      />

      {/* Mobile Tab Bar */}
      <nav
        aria-label="เมนูมือถือ"
        className="flex md:hidden items-center gap-4 px-4 py-2 border-b border-white/10 bg-[#0E1117] overflow-x-auto"
      >
        {(
          [
            ['studio', 'สตูดิโอ'],
            ['facts', 'ข้อเท็จจริง/บท'],
            ['media', 'ภาพ/รีมิกซ์'],
            ['export', 'เรนเดอร์ MP4'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setActiveTab(id)}
            className={`text-xs font-medium whitespace-nowrap shrink-0 pb-1 border-b-2 ${
              activeTab === id
                ? 'text-amber-400 border-amber-400'
                : 'text-slate-400 border-transparent'
            }`}
          >
            {label}
          </button>
        ))}
      </nav>

      {/* Single-Name Prompt & Preset Command Bar */}
      <section
        aria-label="สร้างโปรเจกต์ใหม่ด้วยชื่อเดียว"
        className="border-b border-white/10 bg-[#10141C] px-6 py-3.5 shrink-0"
      >
        <div className="max-w-[1440px] mx-auto flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleGenerateProject();
            }}
            className="flex flex-1 flex-wrap sm:flex-nowrap items-center gap-2"
          >
            <div className="relative flex-1 min-w-[220px]">
              <Search
                className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="text"
                aria-label="พิมพ์ชื่อบุคคลในวงการคริปโตหรือการลงทุน"
                value={subjectInput}
                onChange={(e) => setSubjectInput(e.target.value)}
                placeholder="พิมพ์ชื่อเดียว เช่น Vitalik Buterin, Warren Buffett, Satoshi Nakamoto..."
                className="w-full bg-[#0B0D11] border border-white/15 rounded-lg pl-9 pr-3 py-2 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-400"
              />
            </div>

            <select
              aria-label="สไตล์การเล่าเรื่อง"
              value={voiceStyleInput}
              onChange={(e) =>
                setVoiceStyleInput(
                  e.target.value as AudioMixSettings['voiceStyle']
                )
              }
              className="bg-[#0B0D11] border border-white/15 rounded-lg px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-amber-400 shrink-0"
            >
              <option value="documentary">สารคดีเจาะลึก 1 นาที</option>
              <option value="news-anchor">ข่าวการเงินกระชับ</option>
              <option value="energetic-shorts">Shorts/Reels ชวนติดตาม</option>
            </select>

            <button
              type="submit"
              disabled={isGenerating}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold bg-amber-400 hover:bg-amber-300 disabled:opacity-60 text-slate-950 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {isGenerating && (
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              )}
              <span>{isGenerating ? 'AI กำลังผลิตคลิป...' : 'สร้างคลิป 1 นาที'}</span>
            </button>
          </form>

          {/* Quick Presets & Saved History */}
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="text-slate-400 mr-1">ตัวอย่าง:</span>
            {PRESET_FIGURES.map((name) => (
              <button
                key={name}
                type="button"
                disabled={isGenerating}
                onClick={() => void handleGenerateProject(name)}
                className="px-2.5 py-1 rounded bg-[#181D29] hover:bg-[#22293A] border border-white/10 text-slate-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {name}
              </button>
            ))}

            {savedProjects.length > 0 && (
              <div className="flex items-center gap-1.5 ml-1 pl-2 border-l border-white/10">
                <History className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                <select
                  aria-label="ประวัติโปรเจกต์ที่บันทึกไว้"
                  value={project?.id || ''}
                  onChange={(e) => {
                    const found = savedProjects.find((p) => p.id === e.target.value);
                    if (found) {
                      setIsPlaying(false);
                      setProject(found);
                      setSelectedSceneId(found.scenes[0]?.id || 'scene-1');
                      setCurrentTimeSec(0);
                    }
                  }}
                  className="bg-[#0B0D11] border border-white/10 rounded px-2 py-1 text-xs text-slate-300 max-w-[150px]"
                >
                  {savedProjects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.subjectName}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
        </div>

        {/* Live Multi-Stage AI Pipeline Progress */}
        {pipelineProgress && (
          <div className="max-w-[1440px] mx-auto mt-3 pt-3 border-t border-white/10 space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-amber-300 font-medium">
                {pipelineProgress.label}
              </span>
              <span className="font-mono-tabular text-slate-300">
                {pipelineProgress.percent}%
              </span>
            </div>
            <div className="w-full h-1.5 bg-slate-800 rounded-full overflow-hidden">
              <div
                className="h-full bg-amber-400 transition-all duration-300"
                style={{ width: `${pipelineProgress.percent}%` }}
              />
            </div>
          </div>
        )}

        {/* Explicit Error Feedback Banner */}
        {pipelineError && (
          <div
            role="alert"
            className="max-w-[1440px] mx-auto mt-3 p-3 rounded-lg bg-rose-950/60 border border-rose-500/40 flex items-center justify-between gap-4 text-xs text-rose-200"
          >
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" aria-hidden="true" />
              <span>{pipelineError}</span>
            </div>
            <button
              type="button"
              onClick={() => setPipelineError(null)}
              className="text-rose-200 hover:text-white underline shrink-0 cursor-pointer"
            >
              ปิด
            </button>
          </div>
        )}
      </section>

      {/* Main Content Viewport */}
      <main className="flex-1 flex flex-col min-h-0">
        {loadingDemo && !project ? (
          <div className="flex-1 flex items-center justify-center p-12 text-sm text-slate-400 gap-2">
            <Loader2 className="w-4 h-4 animate-spin text-amber-400" aria-hidden="true" />
            <span>กำลังเตรียมสตูดิโอและดึงภาพตัวอย่างจาก Wikimedia Commons...</span>
          </div>
        ) : !project ? (
          <div className="flex-1 flex flex-col items-center justify-center p-12 text-center space-y-3">
            <h1 className="text-xl font-bold text-white">
              พร้อมสร้างคลิปเล่าประวัติคริปโตและการลงทุน 1 นาที
            </h1>
            <p className="text-sm text-slate-400 max-w-md">
              พิมพ์ชื่อบุคคลด้านบนเพื่อเช็กข้อเท็จจริง แต่งบท หารูปฟรีพร้อมเครดิต ไดคัทตัวบุคคล และเรนเดอร์เป็น MP4 แนวตั้ง
            </p>
          </div>
        ) : activeTab === 'studio' ? (
          <div className="flex-1 flex flex-col min-h-0">
            {/* 3-Column Studio Workspace */}
            <div className="flex-1 max-w-[1440px] w-full mx-auto px-6 py-3 grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
              {/* Left Column: Storyboard Scenes & Project Overview */}
              <aside className="lg:col-span-3 bg-[#131720] border border-white/10 rounded-lg p-3.5 space-y-2.5 max-h-[545px] overflow-y-auto">
                <div className="border-b border-white/10 pb-2.5">
                  <h1 className="text-base font-bold text-white truncate">
                    {project.subjectName}
                  </h1>
                  <p className="text-xs text-slate-400 mt-0.5 truncate">
                    {project.subjectRole} · {project.scenes.length} ฉาก
                  </p>
                </div>

                <div className="space-y-1.5" role="list" aria-label="รายการฉากในคลิป">
                  {calculateTimelineLayout(project.scenes).sceneWindows.map(
                    (win, idx) => {
                      const scene = project.scenes[idx];
                      const isSelected = scene.id === activeScene?.id;
                      return (
                        <button
                          key={scene.id}
                          type="button"
                          onClick={() => {
                            setSelectedSceneId(scene.id);
                            setCurrentTimeSec(win.startSec);
                          }}
                          className={`w-full text-left p-2.5 rounded-lg border transition-colors cursor-pointer ${
                            isSelected
                              ? 'bg-amber-400/12 border-amber-400/70 text-white'
                              : 'bg-[#0E1118] border-white/5 text-slate-300 hover:border-white/20'
                          }`}
                        >
                          <div className="flex items-center justify-between text-[11px] mb-0.5">
                            <span className="font-mono-tabular text-amber-400 font-semibold">
                              ฉาก {String(idx + 1).padStart(2, '0')}
                            </span>
                            <div className="flex items-center gap-1.5 text-slate-400">
                              {scene.showCutoutOverlay && (
                                <Scissors
                                  className="w-3 h-3 text-amber-400"
                                  aria-hidden="true"
                                />
                              )}
                              {scene.visualType === 'satellite-map' && (
                                <MapPin
                                  className="w-3 h-3 text-sky-400"
                                  aria-hidden="true"
                                />
                              )}
                              <span className="font-mono-tabular">
                                {scene.durationSec.toFixed(1)}s
                              </span>
                            </div>
                          </div>
                          <p className="text-xs font-medium truncate">
                            {scene.headline}
                          </p>
                          <p className="text-[11px] text-slate-400 truncate mt-0.5">
                            {scene.narration}
                          </p>
                        </button>
                      );
                    }
                  )}
                </div>
              </aside>

              {/* Center Column: Dominant 9:16 Vertical Preview Player */}
              <section
                aria-label="หน้าจอแสดงผลวิดีโอแนวตั้ง 9:16"
                className="lg:col-span-5 bg-[#131720] border border-white/10 rounded-lg p-4 flex flex-col items-center justify-center"
              >
                <VerticalPreviewPlayer
                  project={project}
                  currentTimeSec={currentTimeSec}
                  isPlaying={isPlaying}
                  isMuted={isMuted}
                  showSafeZone={showSafeZone}
                  onTogglePlay={() => setIsPlaying((p) => !p)}
                  onToggleMute={() => setIsMuted((m) => !m)}
                  onToggleSafeZone={() => setShowSafeZone((s) => !s)}
                  onSeek={(sec) => {
                    setCurrentTimeSec(sec);
                    const active = findActiveSceneAtTime(project.scenes, sec);
                    if (active.scene) setSelectedSceneId(active.scene.id);
                  }}
                  onStepScene={handleStepScene}
                />
              </section>

              {/* Right Column: Scene Editor & Audio Mixing */}
              <aside className="lg:col-span-4 bg-[#131720] border border-white/10 rounded-lg p-3.5 max-h-[545px] overflow-y-auto">
                {activeScene && (
                  <SceneInspector
                    project={project}
                    scene={activeScene}
                    isSynthesizingVoice={isSynthesizingVoice}
                    onUpdateScene={handleUpdateScene}
                    onUpdateAudioMix={handleUpdateAudioMix}
                    onUpdateCutout={handleUpdateCutout}
                    onUpdateSubtitleStyle={handleUpdateSubtitleStyle}
                    onSynthesizeAllVoices={handleSynthesizeAllVoices}
                  />
                )}
              </aside>
            </div>

            {/* Bottom Fast-Cut Multi-Track Timeline */}
            <TimelineTrack
              project={project}
              currentTimeSec={currentTimeSec}
              selectedSceneId={activeScene?.id || ''}
              onSelectScene={(sceneId, startSec) => {
                setSelectedSceneId(sceneId);
                setCurrentTimeSec(startSec);
              }}
            />
          </div>
        ) : activeTab === 'facts' ? (
          <FactsAndScriptView project={project} onUpdateScene={handleUpdateScene} />
        ) : activeTab === 'media' ? (
          <MediaCreditsView
            project={project}
            selectedSceneId={activeScene?.id || project.scenes[0]?.id}
            onAddAssets={(newAssets) =>
              updateProjectWithAudit((prev) => {
                const existingIds = new Set(prev.assets.map((a) => a.id));
                const unique = newAssets.filter((a) => !existingIds.has(a.id));
                return { ...prev, assets: [...unique, ...prev.assets] };
              })
            }
            onAssignAssetToScene={(sceneId, asset) => {
              handleUpdateScene(sceneId, {
                assetId: asset.id,
                creditLabel: asset.creditText,
              });
            }}
            onRegenerateCutout={handleRegenerateCutout}
            onUpdateSatellite={(sat) =>
              updateProjectWithAudit((prev) => ({
                ...prev,
                satellite: sat,
                scenes: prev.scenes.map((s) =>
                  s.visualType === 'satellite-map'
                    ? {
                        ...s,
                        creditLabel: `Satellite Imagery · Esri World Imagery (${sat.name})`,
                      }
                    : s
                ),
              }))
            }
          />
        ) : (
          <QualityExportView
            project={project}
            isRendering={isRendering}
            renderError={renderError}
            renderedInfo={renderedInfo}
            onAutoFixQuality={() =>
              setProject((prev) => {
                if (!prev) return prev;
                const fixed = autoFixProjectQuality(prev);
                persistProject(fixed);
                return fixed;
              })
            }
            onStartRender={handleStartRender}
          />
        )}
      </main>
    </div>
  );
}
