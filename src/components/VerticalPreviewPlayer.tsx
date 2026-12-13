import React, { useMemo } from 'react';
import {
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
  Grid,
  Scissors,
  MapPin,
} from 'lucide-react';
import type { VideoProject } from '../types/project';
import {
  calculateTimelineLayout,
  findActiveSceneAtTime,
  formatTimecode,
} from '../utils/studioLogic';

interface VerticalPreviewPlayerProps {
  project: VideoProject;
  currentTimeSec: number;
  isPlaying: boolean;
  isMuted: boolean;
  showSafeZone: boolean;
  onTogglePlay: () => void;
  onToggleMute: () => void;
  onToggleSafeZone: () => void;
  onSeek: (timeSec: number) => void;
  onStepScene: (delta: number) => void;
}

export const VerticalPreviewPlayer: React.FC<VerticalPreviewPlayerProps> = ({
  project,
  currentTimeSec,
  isPlaying,
  isMuted,
  showSafeZone,
  onTogglePlay,
  onToggleMute,
  onToggleSafeZone,
  onSeek,
  onStepScene,
}) => {
  const { totalDurationSec, sceneWindows } = useMemo(
    () => calculateTimelineLayout(project.scenes),
    [project.scenes]
  );

  const active = useMemo(
    () => findActiveSceneAtTime(project.scenes, currentTimeSec),
    [project.scenes, currentTimeSec]
  );

  const activeScene = active.scene;
  const activeAsset = useMemo(() => {
    if (!activeScene) return project.assets[0];
    // Rapid mid-scene photo swap at 55% progress when secondaryAssetId exists to feel like fast-cut video
    if (
      activeScene.secondaryAssetId &&
      active.progress01 > 0.55 &&
      activeScene.visualType !== 'satellite-map'
    ) {
      const sec = project.assets.find((a) => a.id === activeScene.secondaryAssetId);
      if (sec) return sec;
    }
    return (
      project.assets.find((a) => a.id === activeScene.assetId) || project.assets[0]
    );
  }, [activeScene, active.progress01, project.assets]);

  // Compute smooth CSS transform for fast-cut Ken Burns / whip-zoom / pan
  const motionTransform = useMemo(() => {
    const p = active.progress01;
    const effect = activeScene?.motionEffect || 'zoom-in';
    switch (effect) {
      case 'zoom-in':
        return `scale(${(1.02 + p * 0.14).toFixed(4)})`;
      case 'zoom-out':
        return `scale(${(1.16 - p * 0.12).toFixed(4)})`;
      case 'pan-left':
        return `scale(1.14) translateX(${(4 - p * 8).toFixed(2)}%)`;
      case 'pan-right':
        return `scale(1.14) translateX(${(-4 + p * 8).toFixed(2)}%)`;
      case 'whip-zoom': {
        const whip = p < 0.2 ? 1.24 - p * 0.6 : 1.12 + (p - 0.2) * 0.1;
        return `scale(${whip.toFixed(4)})`;
      }
      case 'satellite-flyover':
        return `scale(${(1.0 + p * 0.28).toFixed(4)}) translateY(${(2 - p * 4).toFixed(2)}%)`;
      default:
        return 'scale(1.04)';
    }
  }, [active.progress01, activeScene?.motionEffect]);

  const bgImageSrc =
    activeScene?.visualType === 'satellite-map'
      ? project.satellite.tilePreviewUrl
      : activeAsset?.proxyUrl || '';

  const subtitleTopClass =
    project.subtitleStyle.position === 'center-focus' ? 'bottom-[34%]' : 'bottom-[19%]';
  const subtitleTextSize =
    project.subtitleStyle.fontSize === 'bold'
      ? 'text-[17px]'
      : project.subtitleStyle.fontSize === 'compact'
      ? 'text-[13px]'
      : 'text-[15px]';

  return (
    <div className="flex flex-col items-center justify-between h-full gap-3">
      {/* Top Player Utility Strip */}
      <div className="w-full flex items-center justify-between text-xs text-slate-400">
        <div className="flex items-center gap-2">
          <span className="font-mono-tabular text-slate-200 font-medium">1080×1920</span>
          <span aria-hidden="true">·</span>
          <span>9:16 แนวตั้ง</span>
          <span aria-hidden="true">·</span>
          <span className="font-mono-tabular">{project.fps}fps</span>
        </div>
        <button
          type="button"
          onClick={onToggleSafeZone}
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded border text-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            showSafeZone
              ? 'border-amber-400/60 bg-amber-400/10 text-amber-300'
              : 'border-white/10 bg-[#151923] text-slate-300 hover:text-white'
          }`}
        >
          <Grid className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Safe-Zone 9:16</span>
        </button>
      </div>

      {/* 9:16 Vertical Phone Stage */}
      <div
        data-testid="vertical-preview-stage"
        className="relative w-full max-w-[244px] aspect-[9/16] rounded-xl overflow-hidden bg-[#06080C] border border-white/15 shadow-2xl select-none"
      >
        {/* Background Media Layer with Dynamic Motion */}
        {bgImageSrc ? (
          <img
            src={bgImageSrc}
            alt={activeScene?.headline || project.subjectName}
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover transition-transform duration-75 ease-linear will-change-transform"
            style={{ transform: motionTransform }}
          />
        ) : (
          <div className="absolute inset-0 bg-gradient-to-br from-slate-900 via-[#0F172A] to-slate-950" />
        )}

        {/* Animated Candlestick / Finance Chart Backdrop when visualType is cutout-over-chart */}
        {activeScene?.visualType === 'cutout-over-chart' && (
          <svg
            aria-hidden="true"
            viewBox="0 0 360 640"
            className="absolute inset-0 w-full h-full opacity-55 mix-blend-screen pointer-events-none"
          >
            <defs>
              <linearGradient id="chartFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#F59E0B" stopOpacity="0.4" />
                <stop offset="100%" stopColor="#F59E0B" stopOpacity="0" />
              </linearGradient>
            </defs>
            <path
              d="M0 440 L55 415 L105 430 L155 360 L210 375 L265 280 L320 295 L360 210 L360 640 L0 640 Z"
              fill="url(#chartFill)"
            />
            <path
              d="M0 440 L55 415 L105 430 L155 360 L210 375 L265 280 L320 295 L360 210"
              fill="none"
              stroke="#F59E0B"
              strokeWidth="2.5"
            />
          </svg>
        )}

        {/* Contrast Scrims (Top + Bottom) */}
        <div className="absolute inset-x-0 top-0 h-36 bg-gradient-to-b from-black/85 via-black/45 to-transparent pointer-events-none" />
        <div className="absolute inset-x-0 bottom-0 h-56 bg-gradient-to-t from-black/92 via-black/55 to-transparent pointer-events-none" />

        {/* Subject Cutout PNG Layer */}
        {activeScene?.showCutoutOverlay && project.cutout?.cutoutUrl && (
          <div
            className="absolute inset-x-0 bottom-[14%] flex justify-center pointer-events-none"
            style={{
              transform: `scale(${project.cutout.scale}) translateY(${project.cutout.offsetY}px)`,
            }}
          >
            <img
              src={project.cutout.cutoutUrl}
              alt={`ไดคัท ${project.subjectName}`}
              className="w-[74%] max-h-[290px] object-contain drop-shadow-[0_12px_28px_rgba(0,0,0,0.85)]"
            />
          </div>
        )}

        {/* Top Editorial Subject & Scene Headline */}
        <div className="absolute inset-x-0 top-0 p-4 pt-5 pointer-events-none">
          <div className="flex items-center gap-1.5 text-[10px] font-semibold tracking-wide text-amber-400">
            <span className="truncate">{project.subjectName}</span>
            {activeScene?.statBadge && (
              <>
                <span aria-hidden="true">·</span>
                <span className="truncate text-amber-200">{activeScene.statBadge}</span>
              </>
            )}
          </div>
          <h3 className="mt-1 text-base font-bold leading-snug text-white drop-shadow text-balance">
            {activeScene?.headline || project.hookTitle}
          </h3>
          {activeScene?.visualType === 'satellite-map' && (
            <div className="mt-1.5 inline-flex items-center gap-1 text-[10px] font-mono-tabular text-sky-300 bg-black/65 px-2 py-0.5 rounded border border-sky-400/40">
              <MapPin className="w-3 h-3" aria-hidden="true" />
              <span>
                {project.satellite.name} ({project.satellite.lat.toFixed(2)}°,{' '}
                {project.satellite.lng.toFixed(2)}°)
              </span>
            </div>
          )}
          {activeScene?.showCutoutOverlay && (
            <div className="mt-1 inline-flex items-center gap-1 text-[10px] text-slate-300 ml-1">
              <Scissors className="w-2.5 h-2.5 text-amber-400" aria-hidden="true" />
              <span>Cutout Active</span>
            </div>
          )}
        </div>

        {/* Live Thai Subtitle Cue inside 9:16 Safe Zone */}
        <div
          className={`absolute inset-x-4 ${subtitleTopClass} flex justify-center pointer-events-none`}
        >
          {active.activeCue && (
            <div className="bg-black/80 border border-white/10 px-3 py-1.5 rounded-lg text-center max-w-[92%] shadow-lg">
              <p className={`${subtitleTextSize} font-semibold leading-snug text-white`}>
                {active.activeCue.text}
              </p>
            </div>
          )}
        </div>

        {/* Automatic Wikimedia Commons Attribution Credit */}
        <div className="absolute inset-x-3 bottom-2.5 pr-[25%] pointer-events-none">
          <p className="text-[9px] text-slate-300/90 truncate">
            {activeScene?.creditLabel || 'Wikimedia Commons · CC BY-SA'}
          </p>
        </div>

        {/* Fixed Channel Logo Watermark (bottom-right matching reference size & position) */}
        <img
          src="/assets/aistudio/logoCATz_________c1083af1.png"
          alt="Channel Logo"
          className="absolute right-[9.3%] bottom-[5%] w-[12.9%] h-auto object-contain pointer-events-none select-none z-10 drop-shadow-[0_2px_8px_rgba(0,0,0,0.45)]"
        />

        {/* Optional TikTok/Reels/Shorts Safe-Zone Overlay Guide */}
        {showSafeZone && (
          <div className="absolute inset-0 pointer-events-none border-2 border-dashed border-amber-400/50">
            <div className="absolute inset-x-0 top-0 h-[11%] bg-rose-500/15 border-b border-rose-400/40 flex items-center justify-center text-[9px] text-rose-200">
              Top UI Zone
            </div>
            <div className="absolute right-0 top-[42%] bottom-[20%] w-[15%] bg-rose-500/15 border-l border-rose-400/40 flex items-center justify-center text-[9px] text-rose-200 [writing-mode:vertical-rl]">
              Like / Share
            </div>
            <div className="absolute inset-x-0 bottom-0 h-[18%] bg-rose-500/15 border-t border-rose-400/40 flex items-center justify-center text-[9px] text-rose-200">
              Caption & Sound Bar
            </div>
          </div>
        )}
      </div>

      {/* Transport & Scrubber Controls */}
      <div className="w-full max-w-[340px] bg-[#131720] border border-white/10 rounded-lg p-3 space-y-2">
        <div className="flex items-center gap-2">
          <input
            type="range"
            aria-label="เลื่อนเวลาคลิป"
            min={0}
            max={Math.max(0.1, totalDurationSec)}
            step={0.1}
            value={Math.min(currentTimeSec, totalDurationSec)}
            onChange={(e) => onSeek(Number(e.target.value))}
            className="w-full accent-amber-400 cursor-pointer h-1.5 bg-slate-800 rounded-lg"
          />
        </div>
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => onStepScene(-1)}
              aria-label="ฉากก่อนหน้า"
              className="p-1.5 text-slate-300 hover:text-white hover:bg-white/5 rounded transition-colors cursor-pointer"
            >
              <SkipBack className="w-4 h-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={onTogglePlay}
              aria-label={isPlaying ? 'หยุดชั่วคราว' : 'เล่นตัวอย่างคลิป'}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-amber-400 hover:bg-amber-300 text-slate-950 font-semibold text-xs rounded transition-colors cursor-pointer"
            >
              {isPlaying ? (
                <Pause className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <Play className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span>{isPlaying ? 'หยุด' : 'เล่น'}</span>
            </button>
            <button
              type="button"
              onClick={() => onStepScene(1)}
              aria-label="ฉากถัดไป"
              className="p-1.5 text-slate-300 hover:text-white hover:bg-white/5 rounded transition-colors cursor-pointer"
            >
              <SkipForward className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          <div className="flex items-center gap-2">
            <span className="font-mono-tabular text-xs text-slate-200">
              {formatTimecode(currentTimeSec)}{' '}
              <span className="text-slate-500">/ {formatTimecode(totalDurationSec)}</span>
            </span>
            <button
              type="button"
              onClick={onToggleMute}
              aria-label={isMuted ? 'เปิดเสียง' : 'ปิดเสียง'}
              className="p-1.5 text-slate-300 hover:text-white hover:bg-white/5 rounded transition-colors cursor-pointer"
            >
              {isMuted ? (
                <VolumeX className="w-4 h-4 text-rose-400" aria-hidden="true" />
              ) : (
                <Volume2 className="w-4 h-4 text-emerald-400" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>
        {sceneWindows[active.sceneIndex] && (
          <div className="flex items-center justify-between text-[11px] text-slate-400 pt-1 border-t border-white/5">
            <span>
              ฉากที่ {active.sceneIndex + 1}/{project.scenes.length}
            </span>
            <span className="font-mono-tabular">
              {activeScene?.motionEffect} · {activeScene?.durationSec.toFixed(1)}s
            </span>
          </div>
        )}
      </div>
    </div>
  );
};
