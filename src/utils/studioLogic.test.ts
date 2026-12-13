import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateTimelineLayout,
  splitThaiNarrationIntoSubtitles,
  findActiveSceneAtTime,
  latLngToTileCoords,
  runPreRenderQualityAudit,
  autoFixProjectQuality,
  formatTimecode,
} from './studioLogic';
import type { VideoProject } from '../types/project';

function createSampleProject(): VideoProject {
  return {
    id: 'test-proj',
    subjectName: 'Vitalik Buterin',
    subjectRole: 'ผู้ร่วมก่อตั้ง Ethereum',
    category: 'crypto',
    hookTitle: 'เด็กหนุ่มผู้เปลี่ยนโลกบล็อกเชน',
    totalDurationSec: 50,
    resolution: '1080x1920',
    fps: 30,
    createdAt: '2026-12-13T00:00:00Z',
    facts: [
      {
        id: 'f1',
        claim: 'เผยแพร่ Whitepaper ของ Ethereum ในปลายปี 2013',
        verifiedDateOrFigure: '2013',
        sourceTitle: 'Ethereum Whitepaper',
        sourceUrl: 'https://ethereum.org',
        status: 'verified',
      },
      {
        id: 'f2',
        claim: 'เกิดที่เมืองโคลอมนา ประเทศรัสเซีย ปี 1994',
        verifiedDateOrFigure: '1994',
        sourceTitle: 'Wikipedia',
        sourceUrl: 'https://en.wikipedia.org',
        status: 'verified',
      },
      {
        id: 'f3',
        claim: 'เปิดตัวเครือข่าย Ethereum Mainnet ในเดือนกรกฎาคม 2015',
        verifiedDateOrFigure: '2015',
        sourceTitle: 'Ethereum Foundation',
        sourceUrl: 'https://ethereum.org',
        status: 'verified',
      },
    ],
    groundingSources: [{ title: 'Ethereum.org', url: 'https://ethereum.org' }],
    assets: [
      {
        id: 'a1',
        title: 'Vitalik Portrait',
        url: 'https://commons.wikimedia.org/wiki/File:VitalikButerinProfile.jpg',
        thumbUrl: 'https://upload.wikimedia.org/test.jpg',
        proxyUrl: '/api/media/proxy?url=test',
        artist: 'John Doe',
        license: 'CC BY-SA 4.0',
        licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/',
        creditText: 'Photo: John Doe / CC BY-SA 4.0',
        width: 1080,
        height: 1350,
        role: 'portrait',
      },
    ],
    cutout: {
      sourceAssetId: 'a1',
      cutoutUrl: '/api/media/cutout?id=a1',
      maskMode: 'auto-saliency',
      rimColor: '#F59E0B',
      featherPx: 2,
      scale: 1,
      offsetY: 0,
    },
    satellite: {
      name: 'Zug Crypto Valley',
      country: 'Switzerland',
      lat: 47.1662,
      lng: 8.5155,
      zoom: 12,
      contextLabel: 'ศูนย์กลางมูลนิธิ Ethereum',
      tilePreviewUrl: '/api/media/satellite?lat=47.1662&lng=8.5155&zoom=12',
    },
    remixClips: [],
    scenes: [
      {
        id: 's1',
        index: 1,
        headline: 'จุดเริ่มต้น',
        narration: 'ชายคนนี้เขียนไวท์เปเปอร์เปลี่ยนโลกตอนอายุสิบเก้าปีเท่านั้นครับ',
        subtitles: splitThaiNarrationIntoSubtitles(
          'ชายคนนี้เขียนไวท์เปเปอร์เปลี่ยนโลกตอนอายุสิบเก้าปีเท่านั้นครับ',
          15
        ),
        durationSec: 15,
        visualType: 'commons-photo',
        assetId: 'a1',
        motionEffect: 'zoom-in',
        showCutoutOverlay: true,
        creditLabel: '',
      },
      {
        id: 's2',
        index: 2,
        headline: 'แผนที่ดาวเทียม',
        narration: 'จากโตรอนโตสู่หุบเขาคริปโตเมืองซุก สวิตเซอร์แลนด์ ที่พลิกวงการการเงินโลก',
        subtitles: [
          {
            id: 'long-cue',
            startOffsetSec: 0,
            endOffsetSec: 35,
            text: 'ข้อความนี้ยาวเกินสี่สิบแปดตัวอักษรเพื่อทดสอบระบบตรวจเช็กซับไตเติลและการซ่อมอัตโนมัติ',
          },
        ],
        durationSec: 35,
        visualType: 'satellite-map',
        motionEffect: 'satellite-flyover',
        showCutoutOverlay: false,
        creditLabel: '',
      },
    ],
    audioMix: {
      voiceStyle: 'documentary',
      voiceName: 'Kore',
      bgmPreset: 'ambient-pulse',
      voiceVolume: 95,
      bgmVolume: 60,
      sfxVolume: 40,
      duckingEnabled: false,
    },
    subtitleStyle: {
      fontSize: 'standard',
      position: 'safe-lower',
      highlightColor: '#F59E0B',
    },
    qualityChecks: [],
  };
}

test('calculateTimelineLayout sums scene durations accurately', () => {
  const proj = createSampleProject();
  const layout = calculateTimelineLayout(proj.scenes);
  assert.equal(layout.totalDurationSec, 50);
  assert.equal(layout.sceneWindows[0].startSec, 0);
  assert.equal(layout.sceneWindows[0].endSec, 15);
  assert.equal(layout.sceneWindows[1].startSec, 15);
  assert.equal(layout.sceneWindows[1].endSec, 50);
});

test('findActiveSceneAtTime returns correct scene and subtitle cue', () => {
  const proj = createSampleProject();
  const active = findActiveSceneAtTime(proj.scenes, 16);
  assert.equal(active.scene?.id, 's2');
  assert.equal(active.sceneIndex, 1);
  assert.equal(active.localTimeSec, 1);
  assert.ok(active.activeCue);
});

test('latLngToTileCoords computes valid slippy map tile coordinates', () => {
  const zug = latLngToTileCoords(47.1662, 8.5155, 12);
  assert.equal(zug.tileX, 2144);
  assert.equal(zug.tileY, 1437);
  assert.ok(zug.offsetX >= 0 && zug.offsetX < 256);
});

test('runPreRenderQualityAudit detects warnings and autoFixProjectQuality resolves them', () => {
  const proj = createSampleProject();
  const initialChecks = runPreRenderQualityAudit(proj);
  const creditCheck = initialChecks.find((c) => c.id === 'qa-credits');
  const audioCheck = initialChecks.find((c) => c.id === 'qa-audio');
  const subCheck = initialChecks.find((c) => c.id === 'qa-subtitles');

  assert.equal(creditCheck?.status, 'warning');
  assert.equal(audioCheck?.status, 'warning');
  assert.equal(subCheck?.status, 'warning');

  const fixed = autoFixProjectQuality(proj);
  assert.ok(fixed.qualityChecks.every((c) => c.status === 'pass'));
});

test('formatTimecode formats seconds with tabular zero padding', () => {
  assert.equal(formatTimecode(0), '00:00.0');
  assert.equal(formatTimecode(62.4), '01:02.4');
});
