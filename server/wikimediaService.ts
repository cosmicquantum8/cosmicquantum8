import type { CommonsAsset, RemixClip } from '../src/types/project';

const WIKIMEDIA_USER_AGENT =
  'FinBioStudio/1.0 (https://github.com/finbio-studio; contact@finbiostudio.local)';

function stripHtml(raw: string | undefined): string {
  if (!raw) return '';
  return raw
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#039;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

export async function searchWikimediaImages(
  queries: string[],
  limitPerQuery = 5
): Promise<CommonsAsset[]> {
  const results: CommonsAsset[] = [];
  const seenUrls = new Set<string>();

  for (let qIdx = 0; qIdx < queries.length; qIdx++) {
    const query = queries[qIdx].trim();
    if (!query) continue;

    try {
      const apiUrl = new URL('https://commons.wikimedia.org/w/api.php');
      apiUrl.searchParams.set('action', 'query');
      apiUrl.searchParams.set('generator', 'search');
      apiUrl.searchParams.set('gsrsearch', `${query} filetype:bitmap`);
      apiUrl.searchParams.set('gsrnamespace', '6');
      apiUrl.searchParams.set('gsrlimit', String(limitPerQuery));
      apiUrl.searchParams.set('prop', 'imageinfo');
      apiUrl.searchParams.set('iiprop', 'url|extmetadata|size|mime');
      apiUrl.searchParams.set('iiurlwidth', '1080');
      apiUrl.searchParams.set('format', 'json');

      const res = await fetch(apiUrl.toString(), {
        headers: { 'User-Agent': WIKIMEDIA_USER_AGENT },
      });
      if (!res.ok) continue;
      const data = (await res.json()) as {
        query?: {
          pages?: Record<
            string,
            {
              pageid: number;
              title: string;
              imageinfo?: Array<{
                url: string;
                thumburl?: string;
                descriptionurl?: string;
                width: number;
                height: number;
                mime: string;
                extmetadata?: {
                  Artist?: { value?: string };
                  LicenseShortName?: { value?: string };
                  LicenseUrl?: { value?: string };
                  Credit?: { value?: string };
                };
              }>;
            }
          >;
        };
      };

      const pages = Object.values(data.query?.pages || {});
      for (const page of pages) {
        const info = page.imageinfo?.[0];
        if (!info) continue;
        if (!info.mime?.startsWith('image/')) continue;
        if (info.mime.includes('svg') || info.mime.includes('gif')) continue;
        if ((info.width || 0) < 350 || (info.height || 0) < 350) continue;

        const thumbUrl = info.thumburl || info.url;
        if (!thumbUrl || seenUrls.has(thumbUrl)) continue;
        seenUrls.add(thumbUrl);

        const artist =
          stripHtml(info.extmetadata?.Artist?.value) ||
          stripHtml(info.extmetadata?.Credit?.value) ||
          'Wikimedia Commons Contributor';
        const license =
          stripHtml(info.extmetadata?.LicenseShortName?.value) || 'CC BY-SA';
        const licenseUrl =
          info.extmetadata?.LicenseUrl?.value ||
          'https://creativecommons.org/licenses/by-sa/4.0/';

        const cleanArtist = artist.slice(0, 42);
        const role: CommonsAsset['role'] =
          qIdx === 0 && results.length === 0
            ? 'portrait'
            : qIdx === 0
            ? 'scene'
            : 'context';

        results.push({
          id: `wm-${page.pageid}`,
          title: page.title.replace(/^File:/, '').replace(/\.[^.]+$/, ''),
          url: info.descriptionurl || `https://commons.wikimedia.org/wiki/${encodeURIComponent(page.title)}`,
          thumbUrl,
          proxyUrl: `/api/media/proxy?url=${encodeURIComponent(thumbUrl)}`,
          artist: cleanArtist,
          license,
          licenseUrl,
          creditText: `Photo: ${cleanArtist} / ${license} (Wikimedia Commons)`,
          width: info.width,
          height: info.height,
          role,
        });
      }
    } catch {
      // Continue with remaining queries
    }
  }

  return results;
}

export async function searchWikimediaRemixVideos(
  query: string,
  limit = 4
): Promise<RemixClip[]> {
  try {
    const apiUrl = new URL('https://commons.wikimedia.org/w/api.php');
    apiUrl.searchParams.set('action', 'query');
    apiUrl.searchParams.set('generator', 'search');
    apiUrl.searchParams.set('gsrsearch', `${query} filetype:video`);
    apiUrl.searchParams.set('gsrnamespace', '6');
    apiUrl.searchParams.set('gsrlimit', String(limit));
    apiUrl.searchParams.set('prop', 'imageinfo');
    apiUrl.searchParams.set('iiprop', 'url|extmetadata|size|mime|duration');
    apiUrl.searchParams.set('format', 'json');

    const res = await fetch(apiUrl.toString(), {
      headers: { 'User-Agent': WIKIMEDIA_USER_AGENT },
    });
    if (!res.ok) return [];

    const data = (await res.json()) as {
      query?: {
        pages?: Record<
          string,
          {
            pageid: number;
            title: string;
            imageinfo?: Array<{
              url: string;
              descriptionurl?: string;
              duration?: number;
              mime?: string;
              extmetadata?: {
                Artist?: { value?: string };
                LicenseShortName?: { value?: string };
              };
            }>;
          }
        >;
      };
    };

    const pages = Object.values(data.query?.pages || {});
    return pages
      .map((page) => {
        const info = page.imageinfo?.[0];
        if (!info || !info.url) return null;
        const artist =
          stripHtml(info.extmetadata?.Artist?.value) || 'Wikimedia Commons';
        const license =
          stripHtml(info.extmetadata?.LicenseShortName?.value) || 'CC BY-SA';
        return {
          id: `wmv-${page.pageid}`,
          title: page.title.replace(/^File:/, '').replace(/\.[^.]+$/, ''),
          channelName: artist.slice(0, 36),
          platform: 'Wikimedia Commons' as const,
          url:
            info.descriptionurl ||
            `https://commons.wikimedia.org/wiki/${encodeURIComponent(page.title)}`,
          licenseNote: `${license} · อนุญาตดัดแปลง/รีมิกซ์พร้อมเครดิต`,
          remixPermission: 'Remixing Allowed (CC)',
          durationSec: Math.round(info.duration || 30),
          videoProxyUrl: `/api/media/proxy?url=${encodeURIComponent(info.url)}`,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);
  } catch {
    return [];
  }
}
