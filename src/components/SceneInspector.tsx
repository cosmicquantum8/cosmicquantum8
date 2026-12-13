import React from 'react';
import { Mic, Sliders, Scissors } from 'lucide-react';
import type {
  AudioMixSettings,
  CutoutProfile,
  SceneMotionEffect,
  SceneVisualType,
  SubtitleStyle,
  VideoProject,
  VideoScene,
} from '../types/project';

interface SceneInspectorProps {
  project: VideoProject;
  scene: VideoScene;
  isSynthesizingVoice: boolean;
  onUpdateScene: (sceneId: string, patch: Partial<VideoScene>) => void;
  onUpdateAudioMix: (patch: Partial<AudioMixSettings>) => void;
  onUpdateCutout: (patch: Partial<CutoutProfile>) => void;
  onUpdateSubtitleStyle: (patch: Partial<SubtitleStyle>) => void;
  onSynthesizeAllVoices: () => void;
}

export const SceneInspector: React.FC<SceneInspectorProps> = ({
  project,
  scene,
  isSynthesizingVoice,
  onUpdateScene,
  onUpdateAudioMix,
  onUpdateCutout,
  onUpdateSubtitleStyle,
  onSynthesizeAllVoices,
}) => {
  return (
    <div className="space-y-5 text-sm">
      {/* Section 1: Active Scene Editor */}
      <section className="space-y-3">
        <div className="flex items-center justify-between border-b border-white/10 pb-2">
          <h2 className="text-sm font-semibold text-white">
            ตั้งค่าฉากที่ {scene.index}
          </h2>
          <span className="font-mono-tabular text-xs text-slate-400">
            {scene.durationSec.toFixed(1)} วินาที
          </span>
        </div>

        <div>
          <label
            htmlFor="scene-headline"
            className="block text-xs text-slate-400 mb-1"
          >
            หัวข้อบนจอ (Headline)
          </label>
          <input
            id="scene-headline"
            type="text"
            value={scene.headline}
            onChange={(e) => onUpdateScene(scene.id, { headline: e.target.value })}
            className="w-full bg-[#0B0D11] border border-white/10 rounded px-3 py-1.5 text-sm text-white focus:outline-none focus:border-amber-400"
          />
        </div>

        <div>
          <label
            htmlFor="scene-narration"
            className="block text-xs text-slate-400 mb-1"
          >
            บทพากย์และซับไตเติลไทย (แยกบรรทัดอัตโนมัติ)
          </label>
          <textarea
            id="scene-narration"
            rows={3}
            value={scene.narration}
            onChange={(e) => onUpdateScene(scene.id, { narration: e.target.value })}
            className="w-full bg-[#0B0D11] border border-white/10 rounded px-3 py-2 text-sm text-white leading-relaxed focus:outline-none focus:border-amber-400"
          />
          <p className="mt-1 text-[11px] text-slate-400">
            แบ่งเป็น {scene.subtitles.length} ช่วงซับไตเติลใน Safe-Zone 9:16
          </p>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label
              htmlFor="scene-visual-type"
              className="block text-xs text-slate-400 mb-1"
            >
              ประเภทภาพฉาก
            </label>
            <select
              id="scene-visual-type"
              value={scene.visualType}
              onChange={(e) =>
                onUpdateScene(scene.id, {
                  visualType: e.target.value as SceneVisualType,
                })
              }
              className="w-full bg-[#0B0D11] border border-white/10 rounded px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-amber-400"
            >
              <option value="commons-photo">ภาพ Wikimedia เต็มจอ</option>
              <option value="cutout-over-chart">ไดคัทบนกราฟการเงิน</option>
              <option value="satellite-map">แผนที่ดาวเทียม</option>
              <option value="remix-highlight">ไฮไลท์คลิปรีมิกซ์</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="scene-motion"
              className="block text-xs text-slate-400 mb-1"
            >
              จังหวะเคลื่อนไหว (Fast-Cut)
            </label>
            <select
              id="scene-motion"
              value={scene.motionEffect}
              onChange={(e) =>
                onUpdateScene(scene.id, {
                  motionEffect: e.target.value as SceneMotionEffect,
                })
              }
              className="w-full bg-[#0B0D11] border border-white/10 rounded px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-amber-400"
            >
              <option value="zoom-in">Zoom In ชวนลุ้น</option>
              <option value="zoom-out">Zoom Out เปิดมุมกว้าง</option>
              <option value="pan-left">Pan Left สไลด์ซ้าย</option>
              <option value="pan-right">Pan Right สไลด์ขวา</option>
              <option value="whip-zoom">Whip Zoom ตัดเร็ว</option>
              <option value="satellite-flyover">Satellite Flyover</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 items-center">
          <div>
            <label
              htmlFor="scene-duration"
              className="block text-xs text-slate-400 mb-1"
            >
              ความยาวฉาก ({scene.durationSec.toFixed(1)}s)
            </label>
            <input
              id="scene-duration"
              type="range"
              min={2}
              max={10}
              step={0.5}
              value={scene.durationSec}
              onChange={(e) =>
                onUpdateScene(scene.id, { durationSec: Number(e.target.value) })
              }
              className="w-full accent-amber-400 cursor-pointer"
            />
          </div>

          <label className="flex items-center gap-2 text-xs text-slate-200 cursor-pointer pt-4">
            <input
              type="checkbox"
              checked={scene.showCutoutOverlay}
              onChange={(e) =>
                onUpdateScene(scene.id, { showCutoutOverlay: e.target.checked })
              }
              className="accent-amber-400 w-4 h-4 rounded"
            />
            <Scissors className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
            <span>ซ้อนไดคัทตัวบุคคล</span>
          </label>
        </div>
      </section>

      {/* Section 2: Cutout & Subtitle Placement */}
      <section className="space-y-3 pt-4 border-t border-white/10">
        <h3 className="text-xs font-semibold text-slate-300">
          ขนาดไดคัทและซับไตเติล
        </h3>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label
              htmlFor="cutout-scale"
              className="block text-xs text-slate-400 mb-1"
            >
              ขนาดตัวบุคคล ({Math.round(project.cutout.scale * 100)}%)
            </label>
            <input
              id="cutout-scale"
              type="range"
              min={0.75}
              max={1.25}
              step={0.05}
              value={project.cutout.scale}
              onChange={(e) => onUpdateCutout({ scale: Number(e.target.value) })}
              className="w-full accent-amber-400 cursor-pointer"
            />
          </div>
          <div>
            <label
              htmlFor="subtitle-size"
              className="block text-xs text-slate-400 mb-1"
            >
              ขนาดซับไตเติล
            </label>
            <select
              id="subtitle-size"
              value={project.subtitleStyle.fontSize}
              onChange={(e) =>
                onUpdateSubtitleStyle({
                  fontSize: e.target.value as SubtitleStyle['fontSize'],
                })
              }
              className="w-full bg-[#0B0D11] border border-white/10 rounded px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-amber-400"
            >
              <option value="compact">กะทัดรัด</option>
              <option value="standard">มาตรฐาน Shorts/Reels</option>
              <option value="bold">ตัวใหญ่เด่นชัด</option>
            </select>
          </div>
        </div>
      </section>

      {/* Section 3: Thai Voiceover & Audio Mix */}
      <section className="space-y-3 pt-4 border-t border-white/10">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-200">
            <Sliders className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
            <span>เสียงพากย์ไทยและมิกซ์เสียง</span>
          </div>
          <button
            type="button"
            onClick={onSynthesizeAllVoices}
            disabled={isSynthesizingVoice}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium bg-[#1D2330] hover:bg-[#262E3F] text-amber-300 border border-amber-400/30 rounded transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Mic className="w-3 h-3" aria-hidden="true" />
            <span>{isSynthesizingVoice ? 'กำลังพากย์...' : 'พากย์เสียง Gemini'}</span>
          </button>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label
              htmlFor="voice-persona"
              className="block text-xs text-slate-400 mb-1"
            >
              โทนเสียง Gemini TTS
            </label>
            <select
              id="voice-persona"
              value={project.audioMix.voiceName}
              onChange={(e) =>
                onUpdateAudioMix({
                  voiceName: e.target.value as AudioMixSettings['voiceName'],
                })
              }
              className="w-full bg-[#0B0D11] border border-white/10 rounded px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-amber-400"
            >
              <option value="Kore">Kore (คมชัด สุขุม)</option>
              <option value="Puck">Puck (กระฉับกระเฉง)</option>
              <option value="Charon">Charon (ทุ้มลึก สารคดี)</option>
              <option value="Fenrir">Fenrir (หนักแน่น ข่าว)</option>
              <option value="Zephyr">Zephyr (เล่าเรื่องนุ่มนวล)</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="bgm-preset"
              className="block text-xs text-slate-400 mb-1"
            >
              เพลงประกอบ (BGM)
            </label>
            <select
              id="bgm-preset"
              value={project.audioMix.bgmPreset}
              onChange={(e) =>
                onUpdateAudioMix({
                  bgmPreset: e.target.value as AudioMixSettings['bgmPreset'],
                })
              }
              className="w-full bg-[#0B0D11] border border-white/10 rounded px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-amber-400"
            >
              <option value="ambient-pulse">Ambient Pulse</option>
              <option value="finance-minimal">Finance Minimal</option>
              <option value="cinematic-rise">Cinematic Rise</option>
            </select>
          </div>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs">
            <label htmlFor="mix-voice" className="text-slate-400">
              เสียงพากย์
            </label>
            <span className="font-mono-tabular text-slate-200">
              {project.audioMix.voiceVolume}%
            </span>
          </div>
          <input
            id="mix-voice"
            type="range"
            min={0}
            max={100}
            value={project.audioMix.voiceVolume}
            onChange={(e) =>
              onUpdateAudioMix({ voiceVolume: Number(e.target.value) })
            }
            className="w-full accent-amber-400 cursor-pointer"
          />

          <div className="flex items-center justify-between text-xs">
            <label htmlFor="mix-bgm" className="text-slate-400">
              เพลงพื้นหลัง
            </label>
            <span className="font-mono-tabular text-slate-200">
              {project.audioMix.bgmVolume}%
            </span>
          </div>
          <input
            id="mix-bgm"
            type="range"
            min={0}
            max={80}
            value={project.audioMix.bgmVolume}
            onChange={(e) =>
              onUpdateAudioMix({ bgmVolume: Number(e.target.value) })
            }
            className="w-full accent-amber-400 cursor-pointer"
          />

          <div className="flex items-center justify-between pt-1">
            <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={project.audioMix.duckingEnabled}
                onChange={(e) =>
                  onUpdateAudioMix({ duckingEnabled: e.target.checked })
                }
                className="accent-amber-400 w-4 h-4 rounded"
              />
              <span>ลดเสียงดนตรีอัตโนมัติขณะพากย์ (Ducking)</span>
            </label>
          </div>
        </div>
      </section>
    </div>
  );
};
