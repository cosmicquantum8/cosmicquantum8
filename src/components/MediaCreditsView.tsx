import React, { useState } from 'react';
import {
  Search,
  Scissors,
  MapPin,
  ExternalLink,
  Video,
  Image as ImageIcon,
} from 'lucide-react';
import type {
  CommonsAsset,
  CutoutProfile,
  SatelliteLocation,
  VideoProject,
  VideoScene,
} from '../types/project';

interface MediaCreditsViewProps {
  project: VideoProject;
  selectedSceneId: string;
  onAddAssets: (assets: CommonsAsset[]) => void;
  onAssignAssetToScene: (sceneId: string, asset: CommonsAsset) => void;
  onRegenerateCutout: (
    asset: CommonsAsset,
    maskMode: CutoutProfile['maskMode'],
    rimColor: string
  ) => Promise<void>;
  onUpdateSatellite: (sat: SatelliteLocation) => void;
}

export const MediaCreditsView: React.FC<MediaCreditsViewProps> = ({
  project,
  selectedSceneId,
  onAddAssets,
  onAssignAssetToScene,
  onRegenerateCutout,
  onUpdateSatellite,
}) => {
  const [searchQuery, setSearchQuery] = useState(project.subjectName);
  const [searching, setSearching] = useState(false);
  const [cutoutBusy, setCutoutBusy] = useState(false);
  const [satLat, setSatLat] = useState(String(project.satellite.lat));
  const [satLng, setSatLng] = useState(String(project.satellite.lng));
  const [satZoom, setSatZoom] = useState(String(project.satellite.zoom));
  const [satLabel, setSatLabel] = useState(project.satellite.name);

  const selectedScene: VideoScene =
    project.scenes.find((s) => s.id === selectedSceneId) || project.scenes[0];

  const handleCommonsSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchQuery.trim()) return;
    setSearching(true);
    try {
      const res = await fetch(
        `/api/wikimedia/search?q=${encodeURIComponent(searchQuery.trim())}`
      );
      const data = (await res.json()) as { assets?: CommonsAsset[] };
      if (Array.isArray(data.assets) && data.assets.length > 0) {
        onAddAssets(data.assets);
      }
    } finally {
      setSearching(false);
    }
  };

  const handleApplyCutout = async (
    asset: CommonsAsset,
    maskMode: CutoutProfile['maskMode'] = project.cutout.maskMode,
    rimColor: string = project.cutout.rimColor
  ) => {
    setCutoutBusy(true);
    try {
      await onRegenerateCutout(asset, maskMode, rimColor);
    } finally {
      setCutoutBusy(false);
    }
  };

  const handleSaveSatellite = (e: React.FormEvent) => {
    e.preventDefault();
    const lat = Number(satLat) || project.satellite.lat;
    const lng = Number(satLng) || project.satellite.lng;
    const zoom = Math.max(4, Math.min(16, Number(satZoom) || 12));
    const name = satLabel.trim() || project.satellite.name;
    onUpdateSatellite({
      ...project.satellite,
      name,
      lat,
      lng,
      zoom,
      tilePreviewUrl: `/api/media/satellite?lat=${lat}&lng=${lng}&zoom=${zoom}&label=${encodeURIComponent(
        name
      )}&t=${Date.now()}`,
    });
  };

  return (
    <div className="max-w-6xl mx-auto px-6 py-6 space-y-10">
      {/* 1. Wikimedia Commons Search & Credits Gallery */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-3">
          <div>
            <h2 className="text-xl font-bold text-white">
              คลังภาพฟรี Wikimedia Commons พร้อมเครดิตอัตโนมัติ
            </h2>
            <p className="text-sm text-slate-400 mt-0.5">
              ภาพทั้งหมดมีสัญญาอนุญาตสาธารณะและแนบชื่อผู้ถ่าย/ใบอนุญาตให้ฉากที่ {selectedScene.index} อัตโนมัติ
            </p>
          </div>
          <form onSubmit={handleCommonsSearch} className="flex items-center gap-2">
            <input
              type="text"
              aria-label="ค้นหาภาพจาก Wikimedia Commons"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="ค้นหาภาพเพิ่มเติม..."
              className="w-60 bg-[#0B0D11] border border-white/10 rounded-lg px-3 py-1.5 text-sm text-white focus:outline-none focus:border-amber-400"
            />
            <button
              type="submit"
              disabled={searching}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#1C2230] hover:bg-[#252D3F] border border-white/10 text-sm text-white rounded-lg cursor-pointer whitespace-nowrap shrink-0"
            >
              <Search className="w-4 h-4 text-amber-400" aria-hidden="true" />
              <span>{searching ? 'กำลังค้น...' : 'ค้นหาภาพ'}</span>
            </button>
          </form>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {project.assets.map((asset) => {
            const isUsedInScene = selectedScene.assetId === asset.id;
            const isCutoutSource = project.cutout.sourceAssetId === asset.id;
            return (
              <div
                key={asset.id}
                className="bg-[#131720] border border-white/10 rounded-lg overflow-hidden flex flex-col justify-between"
              >
                <div className="aspect-[4/3] bg-slate-900 relative overflow-hidden">
                  <img
                    src={asset.proxyUrl}
                    alt={asset.title}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="p-3 space-y-2 flex-1 flex flex-col justify-between">
                  <div>
                    <h3 className="text-xs font-semibold text-white truncate">
                      {asset.title}
                    </h3>
                    <p className="text-[11px] text-slate-400 mt-0.5 line-clamp-2">
                      {asset.creditText}
                    </p>
                    <p className="font-mono-tabular text-[10px] text-slate-500 mt-1">
                      {asset.width}×{asset.height} · {asset.license}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 pt-2 border-t border-white/5">
                    <button
                      type="button"
                      onClick={() => onAssignAssetToScene(selectedScene.id, asset)}
                      className={`flex-1 inline-flex items-center justify-center gap-1 px-2 py-1.5 text-[11px] font-medium rounded border transition-colors cursor-pointer whitespace-nowrap ${
                        isUsedInScene
                          ? 'bg-amber-400/15 border-amber-400 text-amber-300'
                          : 'bg-[#0B0D11] border-white/10 text-slate-200 hover:border-white/25'
                      }`}
                    >
                      <ImageIcon className="w-3 h-3" aria-hidden="true" />
                      <span>{isUsedInScene ? 'ใช้อยู่ในฉากนี้' : `ใส่ฉาก ${selectedScene.index}`}</span>
                    </button>
                    <button
                      type="button"
                      disabled={cutoutBusy}
                      onClick={() => handleApplyCutout(asset)}
                      className={`inline-flex items-center justify-center gap-1 px-2 py-1.5 text-[11px] font-medium rounded border transition-colors cursor-pointer whitespace-nowrap ${
                        isCutoutSource
                          ? 'bg-emerald-500/15 border-emerald-400 text-emerald-300'
                          : 'bg-[#0B0D11] border-white/10 text-slate-200 hover:border-white/25'
                      }`}
                    >
                      <Scissors className="w-3 h-3" aria-hidden="true" />
                      <span>ไดคัท</span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* 2. Cutout Lab & Satellite Map Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Cutout Studio */}
        <section className="bg-[#131720] border border-white/10 rounded-lg p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-white/10 pb-3">
            <div className="flex items-center gap-2">
              <Scissors className="w-4 h-4 text-amber-400" aria-hidden="true" />
              <h3 className="text-base font-bold text-white">
                สตูดิโอไดคัทตัวบุคคล (Transparent Cutout)
              </h3>
            </div>
            <span className="text-xs text-slate-400">{project.cutout.maskMode}</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
            <div className="aspect-[4/5] rounded-lg border border-white/10 bg-[radial-gradient(#262D3D_1px,transparent_1px)] [background-size:14px_14px] bg-[#0B0D11] flex items-center justify-center overflow-hidden p-2">
              <img
                src={project.cutout.cutoutUrl}
                alt={`ภาพไดคัท ${project.subjectName}`}
                className="max-h-full object-contain"
              />
            </div>
            <div className="space-y-3 text-xs">
              <p className="text-slate-300 leading-relaxed">
                ระบบใช้ AI ตรวจจับใบหน้าและช่วงไหล่ร่วมกับการตัดพื้นหลังแบบขอบฟุ้ง พร้อมเส้นแสง Rim-Light เพื่อซ้อนทับบนกราฟราคาหรือฉากข่าว
              </p>
              <div className="space-y-1.5">
                <span className="block text-slate-400">โหมดตรวจจับขอบไดคัท</span>
                <div className="flex flex-wrap gap-1.5">
                  {(
                    [
                      ['auto-saliency', 'AI Auto Portrait'],
                      ['center-oval', 'เจาะกลางทรงรี'],
                      ['full-frame', 'เต็มเฟรมนุ่มนวล'],
                    ] as const
                  ).map(([mode, label]) => {
                    const activeAsset =
                      project.assets.find(
                        (a) => a.id === project.cutout.sourceAssetId
                      ) || project.assets[0];
                    return (
                      <button
                        key={mode}
                        type="button"
                        disabled={cutoutBusy || !activeAsset}
                        onClick={() =>
                          activeAsset &&
                          handleApplyCutout(activeAsset, mode, project.cutout.rimColor)
                        }
                        className={`px-2.5 py-1.5 rounded border text-xs cursor-pointer ${
                          project.cutout.maskMode === mode
                            ? 'bg-amber-400/15 border-amber-400 text-amber-300'
                            : 'bg-[#0B0D11] border-white/10 text-slate-300'
                        }`}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-1.5">
                <span className="block text-slate-400">สีขอบแสง Rim-Light</span>
                <div className="flex items-center gap-2">
                  {['#F59E0B', '#38BDF8', '#10B981', '#F43F5E'].map((hex) => {
                    const activeAsset =
                      project.assets.find(
                        (a) => a.id === project.cutout.sourceAssetId
                      ) || project.assets[0];
                    return (
                      <button
                        key={hex}
                        type="button"
                        aria-label={`เลือกสีขอบ ${hex}`}
                        disabled={cutoutBusy || !activeAsset}
                        onClick={() =>
                          activeAsset &&
                          handleApplyCutout(activeAsset, project.cutout.maskMode, hex)
                        }
                        className={`w-7 h-7 rounded-full border-2 cursor-pointer ${
                          project.cutout.rimColor === hex
                            ? 'border-white scale-110'
                            : 'border-white/20'
                        }`}
                        style={{ backgroundColor: hex }}
                      />
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Satellite Map Scene Configurator */}
        <section className="bg-[#131720] border border-white/10 rounded-lg p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-white/10 pb-3">
            <div className="flex items-center gap-2">
              <MapPin className="w-4 h-4 text-sky-400" aria-hidden="true" />
              <h3 className="text-base font-bold text-white">
                ฉากแผนที่ดาวเทียม (Satellite Flyover)
              </h3>
            </div>
            <span className="font-mono-tabular text-xs text-slate-400">
              {project.satellite.country}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
            <div className="aspect-square rounded-lg overflow-hidden border border-white/10 bg-[#0B0D11]">
              <img
                src={project.satellite.tilePreviewUrl}
                alt={`แผนที่ดาวเทียม ${project.satellite.name}`}
                className="w-full h-full object-cover"
              />
            </div>

            <form onSubmit={handleSaveSatellite} className="space-y-3 text-xs">
              <div>
                <label htmlFor="sat-label" className="block text-slate-400 mb-1">
                  ชื่อสถานที่บนแผนที่
                </label>
                <input
                  id="sat-label"
                  type="text"
                  value={satLabel}
                  onChange={(e) => setSatLabel(e.target.value)}
                  className="w-full bg-[#0B0D11] border border-white/10 rounded px-2.5 py-1.5 text-white focus:outline-none focus:border-amber-400"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label htmlFor="sat-lat" className="block text-slate-400 mb-1">
                    Latitude
                  </label>
                  <input
                    id="sat-lat"
                    type="text"
                    value={satLat}
                    onChange={(e) => setSatLat(e.target.value)}
                    className="w-full font-mono-tabular bg-[#0B0D11] border border-white/10 rounded px-2.5 py-1.5 text-white"
                  />
                </div>
                <div>
                  <label htmlFor="sat-lng" className="block text-slate-400 mb-1">
                    Longitude
                  </label>
                  <input
                    id="sat-lng"
                    type="text"
                    value={satLng}
                    onChange={(e) => setSatLng(e.target.value)}
                    className="w-full font-mono-tabular bg-[#0B0D11] border border-white/10 rounded px-2.5 py-1.5 text-white"
                  />
                </div>
              </div>
              <div>
                <label htmlFor="sat-zoom" className="block text-slate-400 mb-1">
                  ระดับซูมดาวเทียม ({satZoom})
                </label>
                <input
                  id="sat-zoom"
                  type="range"
                  min={4}
                  max={16}
                  value={satZoom}
                  onChange={(e) => setSatZoom(e.target.value)}
                  className="w-full accent-sky-400 cursor-pointer"
                />
              </div>
              <button
                type="submit"
                className="w-full py-2 bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/40 text-sky-200 font-medium rounded-lg cursor-pointer"
              >
                อัปเดตพิกัดดาวเทียม
              </button>
            </form>
          </div>
        </section>
      </div>

      {/* 3. Official Remixable Clips Finder */}
      <section className="space-y-4">
        <div className="border-b border-white/10 pb-3">
          <h2 className="text-xl font-bold text-white">
            คลิปรีมิกซ์ได้จากช่องทางการและ Wikimedia Commons
          </h2>
          <p className="text-sm text-slate-400 mt-0.5">
            แหล่งคลิปสาธารณะและช่องทางการที่อนุญาตให้ตัดต่อรีมิกซ์หรืออ้างอิงในคลิปแนวตั้ง
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {project.remixClips.map((clip) => (
            <div
              key={clip.id}
              className="bg-[#131720] border border-white/10 rounded-lg p-4 space-y-2.5"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-xs text-amber-300">
                    <Video className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{clip.platform}</span>
                    <span aria-hidden="true">·</span>
                    <span className="text-slate-300">{clip.channelName}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono-tabular text-slate-400">
                      {clip.durationSec}s
                    </span>
                  </div>
                  <h3 className="text-sm font-semibold text-white">{clip.title}</h3>
                </div>
                <a
                  href={clip.url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs bg-[#0B0D11] border border-white/10 hover:border-amber-400/50 text-slate-200 rounded whitespace-nowrap shrink-0"
                >
                  <span>เปิดต้นฉบับ</span>
                  <ExternalLink className="w-3 h-3" aria-hidden="true" />
                </a>
              </div>
              <p className="text-xs text-slate-400">
                {clip.remixPermission} — {clip.licenseNote}
              </p>
              {clip.videoProxyUrl && (
                <video
                  controls
                  preload="metadata"
                  src={clip.videoProxyUrl}
                  className="w-full max-h-44 rounded bg-black border border-white/10"
                />
              )}
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};
