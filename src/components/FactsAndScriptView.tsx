import React from 'react';
import { CheckCircle2, ExternalLink, AlertTriangle } from 'lucide-react';
import type { VideoProject, VideoScene } from '../types/project';

interface FactsAndScriptViewProps {
  project: VideoProject;
  onUpdateScene: (sceneId: string, patch: Partial<VideoScene>) => void;
}

export const FactsAndScriptView: React.FC<FactsAndScriptViewProps> = ({
  project,
  onUpdateScene,
}) => {
  return (
    <div className="max-w-6xl mx-auto px-6 py-6 space-y-8">
      {/* Grounded Fact-Check Verification Section */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-4 border-b border-white/10 pb-3">
          <div>
            <h2 className="text-xl font-bold text-white">
              ผลการเช็กข้อเท็จจริง: {project.subjectName}
            </h2>
            <p className="text-sm text-slate-400 mt-0.5">
              {project.subjectRole} · อ้างอิงข้อมูลจาก Google Search Grounding และบันทึกสาธารณะ
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-4 text-xs text-slate-400">
            {project.groundingSources.slice(0, 3).map((src, i) => (
              <a
                key={i}
                href={src.url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-amber-400 hover:text-amber-300 underline-offset-4 hover:underline"
              >
                <span>{src.title}</span>
                <ExternalLink className="w-3 h-3" aria-hidden="true" />
              </a>
            ))}
          </div>
        </div>

        <div className="border border-white/10 rounded-lg overflow-hidden bg-[#131720]">
          <table className="w-full text-left text-sm border-collapse">
            <thead>
              <tr className="border-b border-white/10 text-xs text-slate-400 bg-[#0F1219]">
                <th className="py-2.5 px-4 font-medium w-32">ปี / ตัวเลข</th>
                <th className="py-2.5 px-4 font-medium">ข้อเท็จจริงที่ตรวจสอบแล้ว</th>
                <th className="py-2.5 px-4 font-medium w-48">แหล่งอ้างอิง</th>
                <th className="py-2.5 px-4 font-medium w-32 text-right">สถานะ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {project.facts.map((fact) => (
                <tr key={fact.id} className="hover:bg-white/[0.02]">
                  <td className="py-3 px-4 font-mono-tabular text-amber-300 font-medium align-top">
                    {fact.verifiedDateOrFigure}
                  </td>
                  <td className="py-3 px-4 text-slate-200 leading-relaxed align-top">
                    {fact.claim}
                  </td>
                  <td className="py-3 px-4 align-top">
                    <a
                      href={fact.sourceUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-xs text-sky-300 hover:text-sky-200"
                    >
                      <span className="truncate max-w-[160px]">{fact.sourceTitle}</span>
                      <ExternalLink className="w-3 h-3 shrink-0" aria-hidden="true" />
                    </a>
                  </td>
                  <td className="py-3 px-4 text-right align-top">
                    {fact.status === 'verified' ? (
                      <span className="inline-flex items-center gap-1 text-xs text-emerald-400">
                        <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>ยืนยันแล้ว</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-xs text-amber-400">
                        <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>ควรตรวจซ้ำ</span>
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Full Thai Script & Subtitle Editor */}
      <section className="space-y-4">
        <div className="flex items-baseline justify-between border-b border-white/10 pb-3">
          <div>
            <h2 className="text-xl font-bold text-white">
              บทพากย์ไทย 1 นาทีและซับไตเติลทุกฉาก
            </h2>
            <p className="text-sm text-slate-400 mt-0.5">
              แก้ไขคำพูดได้ทันที ระบบจะแบ่งช่วงซับไตเติลภาษาไทยให้เข้ากับความยาวฉากโดยอัตโนมัติ
            </p>
          </div>
          <span className="font-mono-tabular text-xs text-slate-300">
            ความยาวรวม {project.totalDurationSec.toFixed(1)} วินาที
          </span>
        </div>

        <div className="border border-white/10 rounded-lg divide-y divide-white/10 bg-[#131720]">
          {project.scenes.map((scene) => (
            <div
              key={scene.id}
              className="p-4 grid grid-cols-1 lg:grid-cols-12 gap-4 items-start"
            >
              <div className="lg:col-span-3 space-y-1">
                <div className="flex items-center gap-2 text-xs text-slate-400">
                  <span className="font-mono-tabular text-amber-400 font-semibold">
                    ฉาก {String(scene.index).padStart(2, '0')}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono-tabular">{scene.durationSec.toFixed(1)}s</span>
                  <span aria-hidden="true">·</span>
                  <span>{scene.motionEffect}</span>
                </div>
                <input
                  type="text"
                  aria-label={`หัวข้อฉากที่ ${scene.index}`}
                  value={scene.headline}
                  onChange={(e) =>
                    onUpdateScene(scene.id, { headline: e.target.value })
                  }
                  className="w-full bg-[#0B0D11] border border-white/10 rounded px-2.5 py-1.5 text-sm font-medium text-white focus:outline-none focus:border-amber-400"
                />
              </div>

              <div className="lg:col-span-6">
                <textarea
                  rows={2}
                  aria-label={`บทพากย์ฉากที่ ${scene.index}`}
                  value={scene.narration}
                  onChange={(e) =>
                    onUpdateScene(scene.id, { narration: e.target.value })
                  }
                  className="w-full bg-[#0B0D11] border border-white/10 rounded px-3 py-2 text-sm text-slate-100 leading-relaxed focus:outline-none focus:border-amber-400"
                />
              </div>

              <div className="lg:col-span-3 space-y-1 text-xs text-slate-400">
                <p className="font-medium text-slate-300">
                  ซับไตเติล ({scene.subtitles.length} ช่วง):
                </p>
                {scene.subtitles.map((cue) => (
                  <p key={cue.id} className="truncate text-slate-400">
                    <span className="font-mono-tabular text-slate-500 mr-1.5">
                      {cue.startOffsetSec.toFixed(1)}s
                    </span>
                    {cue.text}
                  </p>
                ))}
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};
