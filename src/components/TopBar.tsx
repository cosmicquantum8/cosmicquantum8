import React from 'react';
import { Film } from 'lucide-react';

export type StudioTabId = 'studio' | 'facts' | 'media' | 'export';

interface TopBarProps {
  activeTab: StudioTabId;
  onSelectTab: (tab: StudioTabId) => void;
  onOpenRender: () => void;
  isRendering: boolean;
}

const NAV_ITEMS: { id: StudioTabId; label: string }[] = [
  { id: 'studio', label: 'สตูดิโอตัดต่อ' },
  { id: 'facts', label: 'ข้อเท็จจริงและบท' },
  { id: 'media', label: 'ภาพ เครดิต และรีมิกซ์' },
  { id: 'export', label: 'ตรวจคุณภาพและเรนเดอร์' },
];

export const TopBar: React.FC<TopBarProps> = ({
  activeTab,
  onSelectTab,
  onOpenRender,
  isRendering,
}) => {
  return (
    <header className="h-14 border-b border-white/10 bg-[#0E1117] px-6 flex items-center justify-between gap-8 shrink-0">
      {/* Zone 1: Single text element wordmark */}
      <a
        href="#top"
        onClick={(e) => {
          e.preventDefault();
          onSelectTab('studio');
        }}
        className="font-display text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0"
      >
        FinBio Studio
      </a>

      {/* Zone 2: Clean single-line text nav links */}
      <nav aria-label="Primary" className="hidden md:flex items-center gap-6">
        {NAV_ITEMS.map((item) => {
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`py-1.5 text-sm font-medium transition-colors whitespace-nowrap shrink-0 border-b-2 ${
                isActive
                  ? 'text-amber-400 border-amber-400'
                  : 'text-slate-400 border-transparent hover:text-slate-100'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </nav>

      {/* Zone 3: Single primary action */}
      <div className="shrink-0">
        <button
          type="button"
          onClick={onOpenRender}
          disabled={isRendering}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-slate-950 bg-amber-400 hover:bg-amber-300 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Film className="w-3.5 h-3.5" aria-hidden="true" />
          <span>{isRendering ? 'กำลังเรนเดอร์...' : 'เรนเดอร์ MP4 1080p'}</span>
        </button>
      </div>
    </header>
  );
};
