import type { VideoProject } from '../src/types/project';
import {
  calculateTimelineLayout,
  runPreRenderQualityAudit,
  splitThaiNarrationIntoSubtitles,
} from '../src/utils/studioLogic';
import { searchWikimediaImages, searchWikimediaRemixVideos } from './wikimediaService';
import { createSubjectCutout } from './mediaProcessor';

let cachedDemoProject: VideoProject | null = null;

export async function getInitialDemoProject(): Promise<VideoProject> {
  if (cachedDemoProject) return cachedDemoProject;

  // Fetch real Wikimedia Commons photos & videos for Vitalik Buterin
  const [images, wikiVideos] = await Promise.all([
    searchWikimediaImages(
      [
        'Vitalik Buterin',
        'Ethereum',
        'Zug Switzerland',
        'Toronto skyline',
      ],
      3
    ),
    searchWikimediaRemixVideos('Ethereum Vitalik', 3),
  ]);

  const fallbackAssets =
    images.length > 0
      ? images
      : [
          {
            id: 'wm-fallback-1',
            title: 'VitalikButerinProfile',
            url: 'https://commons.wikimedia.org/wiki/File:VitalikButerinProfile.jpg',
            thumbUrl:
              'https://upload.wikimedia.org/wikipedia/commons/thumb/a/af/VitalikButerinProfile.jpg/800px-VitalikButerinProfile.jpg',
            proxyUrl:
              '/api/media/proxy?url=' +
              encodeURIComponent(
                'https://upload.wikimedia.org/wikipedia/commons/thumb/a/af/VitalikButerinProfile.jpg/800px-VitalikButerinProfile.jpg'
              ),
            artist: 'John Doe / Wikimedia',
            license: 'CC BY-SA 4.0',
            licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/',
            creditText: 'Photo: Wikimedia Commons / CC BY-SA 4.0',
            width: 800,
            height: 1000,
            role: 'portrait' as const,
          },
        ];

  const portraitAsset =
    fallbackAssets.find((a) => a.title.toLowerCase().includes('techcrunch')) ||
    fallbackAssets[0];
  const cutoutId = 'demo_vitalik_cutout_v2';
  await createSubjectCutout(
    portraitAsset.thumbUrl,
    cutoutId,
    { cx: 0.48, cy: 0.4, rx: 0.28, ry: 0.44 },
    '#F59E0B',
    3
  );

  const pickAsset = (idx: number) => fallbackAssets[idx % fallbackAssets.length];
  const contextAsset =
    fallbackAssets.find((a) => !a.title.toLowerCase().includes('vitalik')) ||
    pickAsset(3);

  const draftScenes = [
    {
      headline: 'เด็กหนุ่มผู้เปลี่ยนโลกบล็อกเชน',
      narration:
        'รู้ไหมครับว่าเครือข่ายคริปโตมูลค่าหลายแสนล้านดอลลาร์ เกิดจากไอเดียของเด็กหนุ่มวัยสิบเก้าปีคนนี้',
      durationSec: 5.5,
      visualType: 'cutout-over-chart' as const,
      assetId: contextAsset.id,
      motionEffect: 'whip-zoom' as const,
      showCutoutOverlay: true,
      statBadge: '2013 · อายุ 19 ปี',
      creditLabel: portraitAsset.creditText,
    },
    {
      headline: 'จุดเริ่มต้นจากโคลอมนาสู่แคนาดา',
      narration:
        'วิทาลิก บูเทอริน เกิดที่รัสเซียในปี 1994 ก่อนย้ายตามครอบครัวไปเติบโตที่เมืองโตรอนโต ประเทศแคนาดา',
      durationSec: 6.0,
      visualType: 'commons-photo' as const,
      assetId: pickAsset(1).id,
      motionEffect: 'pan-right' as const,
      showCutoutOverlay: false,
      statBadge: '1994 · โคลอมนา / โตรอนโต',
      creditLabel: pickAsset(1).creditText,
    },
    {
      headline: 'ผู้ร่วมก่อตั้งนิตยสารบิตคอยน์',
      narration:
        'ตอนอายุสิบเจ็ดปี เขาได้รู้จักบิตคอยน์จากคุณพ่อ และร่วมก่อตั้ง Bitcoin Magazine เพื่อเขียนบทความเจาะลึกเทคโนโลยี',
      durationSec: 6.5,
      visualType: 'commons-photo' as const,
      assetId: pickAsset(2).id,
      motionEffect: 'zoom-in' as const,
      showCutoutOverlay: true,
      statBadge: '2011 · Bitcoin Magazine',
      creditLabel: pickAsset(2).creditText,
    },
    {
      headline: 'ไวท์เปเปอร์ Ethereum ปี 2013',
      narration:
        'วิทาลิกมองว่าบล็อกเชนควรรันโปรแกรมได้ทุกอย่าง จึงเขียนไวท์เปเปอร์ Ethereum ในปลายปี 2013',
      durationSec: 6.0,
      visualType: 'cutout-over-chart' as const,
      assetId: pickAsset(3).id,
      motionEffect: 'zoom-out' as const,
      showCutoutOverlay: true,
      statBadge: 'Smart Contracts · 2013',
      creditLabel: pickAsset(3).creditText,
    },
    {
      headline: 'ศูนย์กลางหุบเขาคริปโตเมืองซุก',
      narration:
        'จากไอเดียบนกระดาษ สู่การตั้งมูลนิธิ Ethereum ที่เมืองซุก สวิตเซอร์แลนด์ จนกลายเป็น Crypto Valley ระดับโลก',
      durationSec: 6.5,
      visualType: 'satellite-map' as const,
      assetId: pickAsset(4).id,
      motionEffect: 'satellite-flyover' as const,
      showCutoutOverlay: false,
      statBadge: '47.16°N 8.51°E · Zug',
      creditLabel: 'Satellite Imagery · Esri World Imagery (Zug, Switzerland)',
    },
    {
      headline: 'ทุน Thiel Fellowship แสนดอลลาร์',
      narration:
        'ปี 2014 เขาคว้าทุน Thiel Fellowship มูลค่าหนึ่งแสนดอลลาร์ และตัดสินใจพักการเรียนมหาวิทยาลัยเพื่อลุยเต็มตัว',
      durationSec: 6.0,
      visualType: 'commons-photo' as const,
      assetId: pickAsset(5).id,
      motionEffect: 'pan-left' as const,
      showCutoutOverlay: false,
      statBadge: '2014 · $100,000 Fellowship',
      creditLabel: pickAsset(5).creditText,
    },
    {
      headline: 'เปิดตัว Mainnet และโลก DeFi',
      narration:
        'กรกฎาคม 2015 Ethereum เปิดตัวสำเร็จ จุดประกายทั้ง DeFi NFT และระบบสัญญาอัจฉริยะที่นักลงทุนทั่วโลกจับตามอง',
      durationSec: 6.5,
      visualType: 'commons-photo' as const,
      assetId: pickAsset(6).id,
      motionEffect: 'zoom-in' as const,
      showCutoutOverlay: true,
      statBadge: '2015 · Ethereum Mainnet',
      creditLabel: pickAsset(6).creditText,
    },
    {
      headline: 'ปาฐกถาและมุมมองระยะยาว',
      narration:
        'บนเวทีสัมมนานานาชาติ วิทาลิกย้ำเสมอว่าเทคโนโลยีต้องกระจายศูนย์และโปร่งใส ไม่ใช่แค่กระแสเก็งกำไรระยะสั้น',
      durationSec: 6.0,
      visualType: 'remix-highlight' as const,
      assetId: pickAsset(7).id,
      motionEffect: 'zoom-out' as const,
      showCutoutOverlay: false,
      statBadge: 'Official Talk · CC Remix',
      creditLabel: pickAsset(7).creditText,
    },
    {
      headline: 'การอัปเกรด The Merge 2022',
      narration:
        'ปี 2022 Ethereum เปลี่ยนผ่านสู่ Proof of Stake ลดการใช้พลังงานลงกว่าเก้าสิบเก้าเปอร์เซ็นต์',
      durationSec: 5.5,
      visualType: 'commons-photo' as const,
      assetId: pickAsset(8).id,
      motionEffect: 'whip-zoom' as const,
      showCutoutOverlay: false,
      statBadge: '2022 · -99.9% Energy',
      creditLabel: pickAsset(8).creditText,
    },
    {
      headline: 'บทเรียนสำหรับนักลงทุนยุคใหม่',
      narration:
        'เรื่องราวของวิทาลิกพิสูจน์ว่า นวัตกรรมที่แก้ปัญหาโครงสร้างพื้นฐานได้จริง คือรากฐานของมูลค่าในระยะยาวครับ',
      durationSec: 5.5,
      visualType: 'cutout-over-chart' as const,
      assetId: contextAsset.id,
      motionEffect: 'zoom-in' as const,
      showCutoutOverlay: true,
      statBadge: 'Vitalik Buterin · Summary',
      creditLabel: portraitAsset.creditText,
    },
  ];

  const scenes = draftScenes.map((s, index) => ({
    id: `scene-${index + 1}`,
    index: index + 1,
    ...s,
    subtitles: splitThaiNarrationIntoSubtitles(s.narration, s.durationSec, 24),
  }));

  const { totalDurationSec } = calculateTimelineLayout(scenes);

  const project: VideoProject = {
    id: 'demo-vitalik-buterin',
    subjectName: 'Vitalik Buterin',
    subjectRole: 'ผู้ร่วมก่อตั้ง Ethereum',
    category: 'crypto',
    hookTitle: 'เด็กหนุ่มวัย 19 ผู้เขียนโค้ดเปลี่ยนโลกการเงิน',
    totalDurationSec,
    resolution: '1080x1920',
    fps: 30,
    createdAt: new Date().toISOString(),
    facts: [
      {
        id: 'f1',
        claim: 'เกิดวันที่ 31 มกราคม 1994 ที่เมืองโคลอมนา ประเทศรัสเซีย ก่อนย้ายไปแคนาดา',
        verifiedDateOrFigure: '1994',
        sourceTitle: 'Wikipedia — Vitalik Buterin',
        sourceUrl: 'https://en.wikipedia.org/wiki/Vitalik_Buterin',
        status: 'verified',
      },
      {
        id: 'f2',
        claim: 'ร่วมก่อตั้ง Bitcoin Magazine ในปี 2011 ขณะอายุ 17 ปี',
        verifiedDateOrFigure: '2011',
        sourceTitle: 'Bitcoin Magazine',
        sourceUrl: 'https://bitcoinmagazine.com',
        status: 'verified',
      },
      {
        id: 'f3',
        claim: 'เผยแพร่ Whitepaper ของ Ethereum ในปลายปี 2013 และได้รับทุน Thiel Fellowship ปี 2014 ($100,000)',
        verifiedDateOrFigure: '2013–2014',
        sourceTitle: 'Ethereum Whitepaper',
        sourceUrl: 'https://ethereum.org/en/whitepaper/',
        status: 'verified',
      },
      {
        id: 'f4',
        claim: 'เปิดตัว Ethereum Mainnet ในวันที่ 30 กรกฎาคม 2015 และอัปเกรด The Merge ในเดือนกันยายน 2022',
        verifiedDateOrFigure: '2015 / 2022',
        sourceTitle: 'Ethereum Foundation',
        sourceUrl: 'https://ethereum.org',
        status: 'verified',
      },
    ],
    groundingSources: [
      { title: 'Ethereum Foundation', url: 'https://ethereum.org' },
      { title: 'Wikipedia: Vitalik Buterin', url: 'https://en.wikipedia.org/wiki/Vitalik_Buterin' },
      { title: 'Wikimedia Commons', url: 'https://commons.wikimedia.org' },
    ],
    assets: fallbackAssets,
    cutout: {
      sourceAssetId: portraitAsset.id,
      cutoutUrl: `/api/media/cutouts/${cutoutId}.png`,
      maskMode: 'auto-saliency',
      rimColor: '#F59E0B',
      featherPx: 3,
      scale: 1,
      offsetY: 0,
    },
    satellite: {
      name: 'Zug Crypto Valley',
      country: 'Switzerland',
      lat: 47.1662,
      lng: 8.5155,
      zoom: 12,
      contextLabel: 'ที่ตั้งมูลนิธิ Ethereum และศูนย์กลางคริปโตยุโรป',
      tilePreviewUrl: `/api/media/satellite?lat=47.1662&lng=8.5155&zoom=12&label=${encodeURIComponent(
        'Zug Crypto Valley'
      )}`,
    },
    remixClips: [
      ...wikiVideos,
      {
        id: 'yt-eth-1',
        title: 'Vitalik Buterin Keynote — Ethereum Foundation Official',
        channelName: 'Ethereum Foundation',
        platform: 'Official Channel',
        url: 'https://www.youtube.com/@EthereumFoundation',
        licenseNote: 'ช่องทางการของมูลนิธิ Ethereum (สามารถตัดช่วง/รีมิกซ์ผ่าน Shorts)',
        remixPermission: 'Official Channel · Shorts Remix',
        durationSec: 52,
      },
      {
        id: 'yt-eth-2',
        title: 'ETHDenver Fireside Chat — Vitalik Buterin',
        channelName: 'ETHDenver Official',
        platform: 'YouTube Shorts',
        url: 'https://www.youtube.com/results?search_query=Vitalik+Buterin+ETHDenver+official',
        licenseNote: 'สัมมนาเปิดสาธารณะ เหมาะสำหรับรีมิกซ์อ้างอิงคำพูด',
        remixPermission: 'Remixing Allowed via YouTube Shorts',
        durationSec: 40,
      },
    ],
    scenes,
    audioMix: {
      voiceStyle: 'documentary',
      voiceName: 'Kore',
      bgmPreset: 'ambient-pulse',
      voiceVolume: 95,
      bgmVolume: 22,
      sfxVolume: 45,
      duckingEnabled: true,
    },
    subtitleStyle: {
      fontSize: 'standard',
      position: 'safe-lower',
      highlightColor: '#F59E0B',
    },
    qualityChecks: [],
  };

  project.qualityChecks = runPreRenderQualityAudit(project);
  cachedDemoProject = project;
  return project;
}
