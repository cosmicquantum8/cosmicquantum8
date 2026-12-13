import React from 'react';
import {
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Wrench,
  Film,
  Download,
} from 'lucide-react';
import type { VideoProject } from '../types/project';
import { formatTimecode } from '../utils/studioLogic';

interface QualityExportViewProps {
  project: VideoProject;
  isRendering: boolean;
  renderError: string | null;
  renderedInfo: { mp4Url: string; sizeBytes: number; durationSec: number } | null;
  onAutoFixQuality: () => void;
  onStartRender: () => void;
}

export const QualityExportView: React.FC<QualityExportViewProps> = ({
  project,
  isRendering,
  renderError,
  renderedInfo,
  onAutoFixQuality,
  onStartRender,
}) => {
  const passCount = project.qualityChecks.filter((c) => c.status === 'pass').length;
  const hasAutoFixable = project.qualityChecks.some(
    (c) => c.status !== 'pass' && c.autoFixable
  );
  const hasFailures = project.qualityChecks.some((c) => c.status === 'fail');

  return (
    <div className="max-w-5xl mx-auto px-6 py-6 space-y-8">
      {/* 1. Pre-render Quality Check Gate */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-3">
          <div>
            <h2 className="text-xl font-bold text-white">
              ตรวจคุณภาพก่อนเรนเดอร์ (Pre-Render Quality Check)
            </h2>
            <p className="text-sm text-slate-400 mt-0.5">
              ผ่านการตรวจสอบ {passCount}/{project.qualityChecks.length} รายการก่อนส่งออกเป็น MP4 แนวตั้ง 1080p
            </p>
          </div>
          {hasAutoFixable && (
            <button
              type="button"
              onClick={onAutoFixQuality}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold bg-[#1B2230] hover:bg-[#242D40] border border-amber-400/40 text-amber-300 rounded-lg cursor-pointer whitespace-nowrap shrink-0"
            >
              <Wrench className="w-3.5 h-3.5" aria-hidden="true" />
              <span>แก้ไขรายการเตือนอัตโนมัติ</span>
            </button>
          )}
        </div>

        <div className="border border-white/10 rounded-lg divide-y divide-white/10 bg-[#131720]">
          {project.qualityChecks.map((item) => (
            <div
              key={item.id}
              className="p-4 flex items-start justify-between gap-4"
            >
              <div className="space-y-1">
                <h3 className="text-sm font-semibold text-white">{item.title}</h3>
                <p className="text-xs text-slate-400">{item.detail}</p>
              </div>
              <div className="shrink-0">
                {item.status === 'pass' ? (
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-400">
                    <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                    <span>ผ่านเกณฑ์</span>
                  </span>
                ) : item.status === 'warning' ? (
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-400">
                    <AlertTriangle className="w-4 h-4" aria-hidden="true" />
                    <span>ควรปรับปรุง</span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-rose-400">
                    <XCircle className="w-4 h-4" aria-hidden="true" />
                    <span>ต้องแก้ไข</span>
                  </span>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* 2. 1080p Vertical MP4 Render & Download */}
      <section className="bg-[#131720] border border-white/10 rounded-lg p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <h3 className="text-lg font-bold text-white">
              เรนเดอร์ไฟล์ MP4 แนวตั้ง 1080p พร้อมโพสต์
            </h3>
            <p className="text-xs text-slate-400">
              1080×1920 (H.264) · {project.fps}fps · ความยาว{' '}
              <span className="font-mono-tabular text-slate-200">
                {formatTimecode(project.totalDurationSec)}
              </span>{' '}
              · ฝังซับไตเติลไทย + เครดิต Wikimedia + มิกซ์เสียงพากย์
            </p>
          </div>

          <button
            type="button"
            disabled={isRendering || hasFailures}
            onClick={onStartRender}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold bg-amber-400 hover:bg-amber-300 disabled:opacity-50 text-slate-950 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Film className="w-4 h-4" aria-hidden="true" />
            <span>
              {isRendering ? 'กำลังเรนเดอร์ MP4 1080p...' : 'เริ่มเรนเดอร์ MP4 1080p'}
            </span>
          </button>
        </div>

        {renderError && (
          <div
            role="alert"
            className="p-3 rounded-lg bg-rose-950/60 border border-rose-500/40 text-xs text-rose-200"
          >
            {renderError}
          </div>
        )}

        {renderedInfo && (
          <div className="pt-4 border-t border-white/10 grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
            <div className="md:col-span-4 flex justify-center">
              <video
                controls
                src={renderedInfo.mp4Url}
                className="w-full max-w-[230px] aspect-[9/16] rounded-lg border border-white/15 bg-black"
              />
            </div>
            <div className="md:col-span-8 space-y-4">
              <div>
                <h4 className="text-base font-bold text-emerald-400">
                  เรนเดอร์คลิป MP4 1080p สำเร็จพร้อมโพสต์
                </h4>
                <p className="text-xs text-slate-300 mt-1">
                  ความละเอียด 1080×1920 · ความยาว{' '}
                  <span className="font-mono-tabular">
                    {renderedInfo.durationSec.toFixed(1)}s
                  </span>{' '}
                  · ขนาดไฟล์{' '}
                  <span className="font-mono-tabular">
                    {(renderedInfo.sizeBytes / (1024 * 1024)).toFixed(2)} MB
                  </span>
                </p>
              </div>
              <a
                href={renderedInfo.mp4Url}
                download={`${project.subjectName.replace(/\s+/g, '_')}_1080p.mp4`}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold bg-emerald-500 hover:bg-emerald-400 text-slate-950 rounded-lg transition-colors"
              >
                <Download className="w-4 h-4" aria-hidden="true" />
                <span>ดาวน์โหลด MP4 (1080×1920)</span>
              </a>
            </div>
          </div>
        )}
      </section>
    </div>
  );
};
