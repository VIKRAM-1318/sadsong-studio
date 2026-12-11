import type { LanguageTab, YouTubeSearchResult } from '@/types/studio';

const API_KEY_STORAGE = 'sadsong_yt_api_key';
const SEARCH_CACHE_STORAGE = 'sadsong_yt_search_cache_v1';

export interface PresetOption {
  id: string;
  label: string;
  language: LanguageTab;
  query: string;
}

export const SONG_PRESETS: PresetOption[] = [
  {
    id: 'trending-telugu-sad',
    label: 'Trending Telugu Sad',
    language: 'Telugu',
    query: 'Trending Telugu sad songs lyrical',
  },
  {
    id: 'trending-tamil-sad',
    label: 'Trending Tamil Sad',
    language: 'Tamil',
    query: 'Trending Tamil sad songs lyrical',
  },
  {
    id: 'trending-hindi-sad',
    label: 'Trending Hindi Sad',
    language: 'Hindi',
    query: 'Trending Hindi sad songs lyrical',
  },
  {
    id: '90s-sad-hits',
    label: '90s Sad Hits',
    language: 'All',
    query: '90s Bollywood Telugu Tamil sad songs hits',
  },
];

export function getStoredYoutubeApiKey(): string {
  if (typeof window === 'undefined') return '';
  return window.localStorage.getItem(API_KEY_STORAGE) || '';
}

export function saveYoutubeApiKey(key: string): void {
  if (typeof window === 'undefined') return;
  const trimmed = key.trim();
  if (trimmed) {
    window.localStorage.setItem(API_KEY_STORAGE, trimmed);
  } else {
    window.localStorage.removeItem(API_KEY_STORAGE);
  }
}

function parseIsoDurationToSeconds(iso: string): number {
  const match = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(iso || '');
  if (!match) return 0;
  const h = Number(match[1] || 0);
  const m = Number(match[2] || 0);
  const s = Number(match[3] || 0);
  return h * 3600 + m * 60 + s;
}

function decodeHtmlEntities(str: string): string {
  if (typeof document === 'undefined') return str;
  const txt = document.createElement('textarea');
  txt.innerHTML = str;
  return txt.value;
}

function getCachedSearch(cacheKey: string): YouTubeSearchResult[] | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(SEARCH_CACHE_STORAGE);
    if (!raw) return null;
    const map = JSON.parse(raw) as Record<string, { ts: number; results: YouTubeSearchResult[] }>;
    const entry = map[cacheKey];
    if (!entry) return null;
    if (Date.now() - entry.ts > 30 * 60 * 1000) return null;
    return entry.results;
  } catch {
    return null;
  }
}

function setCachedSearch(cacheKey: string, results: YouTubeSearchResult[]): void {
  if (typeof window === 'undefined') return;
  try {
    const raw = window.sessionStorage.getItem(SEARCH_CACHE_STORAGE);
    const map = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
    map[cacheKey] = { ts: Date.now(), results };
    window.sessionStorage.setItem(SEARCH_CACHE_STORAGE, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors
  }
}

export function buildSearchQuery(rawQuery: string, language: LanguageTab): string {
  const trimmed = rawQuery.trim();
  if (!trimmed) {
    return language === 'All' ? 'Indian sad songs lyrical' : `${language} sad songs`;
  }
  if (language === 'All') {
    return trimmed;
  }
  const lower = trimmed.toLowerCase();
  if (lower.includes(language.toLowerCase())) {
    return trimmed;
  }
  return `${language} ${trimmed}`;
}

/**
 * Calls YouTube Data API v3 directly from the user's browser.
 * The API key is NEVER sent to our backend server.
 */
export async function searchYoutubeSongs(
  apiKey: string,
  query: string,
  language: LanguageTab,
  maxResults = 12
): Promise<YouTubeSearchResult[]> {
  const key = apiKey.trim();
  if (!key) {
    throw new Error('Missing YouTube Data API v3 key. Add it in Settings.');
  }

  const finalQuery = buildSearchQuery(query, language);
  const cacheKey = `${language}:${finalQuery.toLowerCase()}`;
  const cached = getCachedSearch(cacheKey);
  if (cached) return cached;

  const searchUrl = new URL('https://www.googleapis.com/youtube/v3/search');
  searchUrl.searchParams.set('part', 'snippet');
  searchUrl.searchParams.set('type', 'video');
  searchUrl.searchParams.set('videoCategoryId', '10'); // Music
  searchUrl.searchParams.set('maxResults', String(maxResults));
  searchUrl.searchParams.set('q', finalQuery);
  searchUrl.searchParams.set('key', key);

  const searchRes = await fetch(searchUrl.toString());
  const searchJson = await searchRes.json();
  if (!searchRes.ok) {
    const msg = searchJson?.error?.message || 'YouTube search request failed.';
    throw new Error(msg);
  }

  const items = Array.isArray(searchJson.items) ? searchJson.items : [];
  const videoIds = items
    .map((item: { id?: { videoId?: string } }) => item?.id?.videoId)
    .filter((id: unknown): id is string => typeof id === 'string' && id.length > 0);

  if (videoIds.length === 0) {
    return [];
  }

  // Fetch exact durations (costs only 1 quota unit)
  const detailsUrl = new URL('https://www.googleapis.com/youtube/v3/videos');
  detailsUrl.searchParams.set('part', 'contentDetails,snippet');
  detailsUrl.searchParams.set('id', videoIds.join(','));
  detailsUrl.searchParams.set('key', key);

  const detailsRes = await fetch(detailsUrl.toString());
  const detailsJson = await detailsRes.json();
  const detailMap = new Map<string, { durationSec: number; title?: string; channelTitle?: string }>();

  if (detailsRes.ok && Array.isArray(detailsJson.items)) {
    for (const d of detailsJson.items) {
      detailMap.set(d.id, {
        durationSec: parseIsoDurationToSeconds(d.contentDetails?.duration || ''),
        title: d.snippet?.title,
        channelTitle: d.snippet?.channelTitle,
      });
    }
  }

  const results: YouTubeSearchResult[] = items
    .map(
      (item: {
        id?: { videoId?: string };
        snippet?: {
          title?: string;
          channelTitle?: string;
          thumbnails?: { medium?: { url?: string }; default?: { url?: string }; high?: { url?: string } };
        };
      }) => {
        const videoId = item.id?.videoId || '';
        const detail = detailMap.get(videoId);
        const thumbs = item.snippet?.thumbnails;
        const thumbnailUrl = thumbs?.medium?.url || thumbs?.high?.url || thumbs?.default?.url || '';
        return {
          videoId,
          title: decodeHtmlEntities(detail?.title || item.snippet?.title || 'Untitled Song'),
          channelTitle: decodeHtmlEntities(detail?.channelTitle || item.snippet?.channelTitle || 'YouTube'),
          thumbnailUrl,
          durationSec: detail?.durationSec || 0,
        };
      }
    )
    .filter((r: YouTubeSearchResult) => r.videoId && r.durationSec > 0 && r.durationSec <= 1200);

  setCachedSearch(cacheKey, results);
  return results;
}

export async function testYoutubeApiKey(apiKey: string): Promise<void> {
  const key = apiKey.trim();
  if (!key) throw new Error('Please paste an API key first.');
  const url = new URL('https://www.googleapis.com/youtube/v3/search');
  url.searchParams.set('part', 'snippet');
  url.searchParams.set('type', 'video');
  url.searchParams.set('maxResults', '1');
  url.searchParams.set('q', 'Telugu sad songs');
  url.searchParams.set('key', key);
  const res = await fetch(url.toString());
  const json = await res.json();
  if (!res.ok) {
    throw new Error(json?.error?.message || 'Invalid YouTube API key');
  }
}
