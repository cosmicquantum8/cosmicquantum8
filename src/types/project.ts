export type SceneMotionEffect =
  | 'zoom-in'
  | 'zoom-out'
  | 'pan-left'
  | 'pan-right'
  | 'whip-zoom'
  | 'satellite-flyover';

export type SceneVisualType =
  | 'commons-photo'
  | 'cutout-over-chart'
  | 'satellite-map'
  | 'remix-highlight';

export interface FactItem {
  id: string;
  claim: string;
  verifiedDateOrFigure: string;
  sourceTitle: string;
  sourceUrl: string;
  status: 'verified' | 'caution';
}

export interface CommonsAsset {
  id: string;
  title: string;
  url: string;
  thumbUrl: string;
  proxyUrl: string;
  artist: string;
  license: string;
  licenseUrl: string;
  creditText: string;
  width: number;
  height: number;
  role: 'portrait' | 'scene' | 'context';
}

export interface RemixClip {
  id: string;
  title: string;
  channelName: string;
  platform: 'YouTube Shorts' | 'Wikimedia Commons' | 'Official Channel';
  url: string;
  licenseNote: string;
  remixPermission: string;
  durationSec: number;
  videoProxyUrl?: string;
}

export interface SatelliteLocation {
  name: string;
  country: string;
  lat: number;
  lng: number;
  zoom: number;
  contextLabel: string;
  tilePreviewUrl: string;
}

export interface CutoutProfile {
  sourceAssetId: string;
  cutoutUrl: string;
  maskMode: 'auto-saliency' | 'center-oval' | 'full-frame';
  rimColor: string;
  featherPx: number;
  scale: number;
  offsetY: number;
}

export interface SubtitleCue {
  id: string;
  startOffsetSec: number;
  endOffsetSec: number;
  text: string;
}

export interface VideoScene {
  id: string;
  index: number;
  headline: string;
  narration: string;
  subtitles: SubtitleCue[];
  durationSec: number;
  visualType: SceneVisualType;
  assetId?: string;
  secondaryAssetId?: string;
  motionEffect: SceneMotionEffect;
  showCutoutOverlay: boolean;
  statBadge?: string;
  creditLabel: string;
  audioUrl?: string;
  audioDurationSec?: number;
}

export interface AudioMixSettings {
  voiceStyle: 'documentary' | 'news-anchor' | 'energetic-shorts';
  voiceName: 'Kore' | 'Puck' | 'Charon' | 'Fenrir' | 'Zephyr';
  bgmPreset: 'ambient-pulse' | 'finance-minimal' | 'cinematic-rise';
  voiceVolume: number;
  bgmVolume: number;
  sfxVolume: number;
  duckingEnabled: boolean;
}

export interface SubtitleStyle {
  fontSize: 'compact' | 'standard' | 'bold';
  position: 'safe-lower' | 'center-focus';
  highlightColor: string;
}

export interface QualityCheckItem {
  id: string;
  category: 'facts' | 'credits' | 'cutout' | 'audio' | 'subtitles' | 'resolution';
  title: string;
  detail: string;
  status: 'pass' | 'warning' | 'fail';
  autoFixable: boolean;
}

export interface VideoProject {
  id: string;
  subjectName: string;
  subjectRole: string;
  category: 'crypto' | 'investment';
  hookTitle: string;
  totalDurationSec: number;
  resolution: '1080x1920';
  fps: 30;
  createdAt: string;
  facts: FactItem[];
  groundingSources: { title: string; url: string }[];
  assets: CommonsAsset[];
  cutout: CutoutProfile;
  satellite: SatelliteLocation;
  remixClips: RemixClip[];
  scenes: VideoScene[];
  audioMix: AudioMixSettings;
  subtitleStyle: SubtitleStyle;
  qualityChecks: QualityCheckItem[];
  renderedMp4Url?: string;
}

export type PipelineStageId =
  | 'facts'
  | 'script'
  | 'commons'
  | 'cutout'
  | 'satellite'
  | 'remix'
  | 'voice'
  | 'qa';

export interface PipelineProgress {
  stage: PipelineStageId;
  label: string;
  percent: number;
}
