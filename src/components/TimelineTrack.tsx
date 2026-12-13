import React, { useMemo } from 'react';
import { Scissors, MapPin, Mic } from 'lucide-react';
import type { VideoProject } from '../types/project';
import { calculateTimelineLayout, formatTimecode } from '../utils/studioLogic';

interface TimelineTrackProps {
  project: VideoProject;
  currentTimeSec: number;
  selectedSceneId: string;
  onSelectScene: (sceneId: string, startSec: number) => void;
}

export const TimelineTrack: React.FC<TimelineTrackProps> = ({
  project,
  currentTimeSec,
  selectedSceneId,
  onSelectScene,
}) => {
  const { totalDurationSec, sceneWindows } = useMemo(
    () => calculateTimelineLayout(project.scenes),
    [project.scenes]
  );

  const playheadPercent =
    totalDurationSec > 0
      ? Math.max(0, Math.min(100, (currentTimeSec / totalDurationSec) * 100))
      : 0;

  return (
    <section
      aria-label="ไทม์ไลน์ตัดต่อคลิป"
      className="border-t border-white/10 bg-[#0E1117] px-5 py-3 shrink-0"
    >
      <div className="flex items-center justify-between mb-2 text-xs text-slate-400">
        <div className="flex items-center gap-3">
          <span className="font-medium text-slate-200">ไทม์ไลน์ตัดไว (Fast-Cut)</span>
          <span aria-hidden="true">·</span>
          <span className="font-mono-tabular">{project.scenes.length} ฉาก</span>
          <span aria-hidden="true">·</span>
          <span className="font-mono-tabular">รวม {formatTimecode(totalDurationSec)}</span>
        </div>
        <div className="hidden sm:flex items-center gap-4 text-[11px] text-slate-400">
          <span>V1 ภาพ/แผนที่</span>
          <span>V2 ไดคัท</span>
          <span>A1 เสียงพากย์ + มิกซ์ BGM</span>
        </div>
      </div>

      {/* Relative timeline container with playhead */}
      <div className="relative select-none">
        {/* Playhead vertical line */}
        <div
          aria-hidden="true"
          className="absolute top-0 bottom-0 w-0.5 bg-amber-400 z-20 pointer-events-none"
          style={{ left: `${playheadPercent}%` }}
        >
          <div className="w-2.5 h-2.5 bg-amber-400 rotate-45 -translate-x-1 -translate-y-1" />
        </div>

        {/* V1 Visual Fast-Cut Track */}
        <div className="flex gap-1 w-full h-12 mb-1">
          {project.scenes.map((scene, idx) => {
            const win = sceneWindows[idx];
            const widthPct =
              totalDurationSec > 0 ? (scene.durationSec / totalDurationSec) * 100 : 10;
            const isSelected = scene.id === selectedSceneId;
            const isSatellite = scene.visualType === 'satellite-map';

            return (
              <button
                key={scene.id}
                type="button"
                onClick={() => onSelectScene(scene.id, win?.startSec || 0)}
                style={{ width: `${widthPct}%` }}
                className={`h-full rounded px-2 py-1 text-left transition-colors overflow-hidden border cursor-pointer flex flex-col justify-between ${
                  isSelected
                    ? 'bg-amber-400/20 border-amber-400 text-white'
                    : isSatellite
                    ? 'bg-sky-950/50 border-sky-500/30 text-sky-100 hover:border-sky-400/60'
                    : 'bg-[#171C27] border-white/10 text-slate-200 hover:border-white/25'
                }`}
              >
                <div className="flex items-center justify-between gap-1 text-[10px]">
                  <span className="font-mono-tabular font-semibold text-amber-300">
                    {String(idx + 1).padStart(2, '0')}
                  </span>
                  <div className="flex items-center gap-1 shrink-0">
                    {scene.showCutoutOverlay && (
                      <Scissors className="w-2.5 h-2.5 text-amber-400" aria-hidden="true" />
                    )}
                    {isSatellite && (
                      <MapPin className="w-2.5 h-2.5 text-sky-400" aria-hidden="true" />
                    )}
                    <span className="font-mono-tabular text-slate-400">
                      {scene.durationSec.toFixed(1)}s
                    </span>
                  </div>
                </div>
                <span className="text-[11px] font-medium truncate">{scene.headline}</span>
              </button>
            );
          })}
        </div>

        {/* A1 Audio & Voiceover Track */}
        <div className="flex gap-1 w-full h-5">
          {project.scenes.map((scene, idx) => {
            const win = sceneWindows[idx];
            const widthPct =
              totalDurationSec > 0 ? (scene.durationSec / totalDurationSec) * 100 : 10;
            const hasRealTts = Boolean(scene.audioUrl);

            return (
              <button
                key={`aud-${scene.id}`}
                type="button"
                onClick={() => onSelectScene(scene.id, win?.startSec || 0)}
                style={{ width: `${widthPct}%` }}
                aria-label={`เสียงพากย์ฉาก ${idx + 1}`}
                className={`h-full rounded px-1.5 flex items-center gap-1 text-[10px] border overflow-hidden cursor-pointer ${
                  hasRealTts
                    ? 'bg-emerald-950/50 border-emerald-500/30 text-emerald-300'
                    : 'bg-[#121620] border-white/5 text-slate-500'
                }`}
              >
                <Mic className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />
                <span className="truncate">
                  {hasRealTts ? 'Gemini TTS' : 'รอพากย์ไทย'}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
};
