export type BookmarkEntry = { url: string; title: string; updatedAt: number };
const key = 'yunyue:bookmarks:v1';
const legacy = 'yunyue:reading:v1';

function normalize(rows: unknown): BookmarkEntry[] {
  if (!Array.isArray(rows)) return [];
  const seen = new Set<string>();
  return rows
    .filter((row): row is BookmarkEntry => {
      if (
        typeof row?.url !== 'string' ||
        !/^\/(posts|chatter)\/[^/?#\\]+$/.test(row.url) ||
        row.url.includes('..') ||
        seen.has(row.url)
      )
        return false;
      if (typeof row.title !== 'string' || !row.title.trim() || !Number.isFinite(row.updatedAt))
        return false;
      seen.add(row.url);
      return true;
    })
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, 80)
    .map(({ title, url, updatedAt }) => ({ title: title.slice(0, 200), url, updatedAt }));
}
export function readBookmarks() {
  try {
    const current = localStorage.getItem(key);
    const value: unknown = JSON.parse(current ?? localStorage.getItem(legacy) ?? '[]');
    return {
      available: true,
      items: normalize(
        current === null && Array.isArray(value)
          ? value.filter((row) => row?.bookmarked === true)
          : value,
      ),
    };
  } catch {
    return { available: false, items: [] as BookmarkEntry[] };
  }
}
export function saveBookmarks(rows: BookmarkEntry[]) {
  try {
    localStorage.setItem(key, JSON.stringify(normalize(rows)));
    window.dispatchEvent(new Event('yunyue:bookmarks'));
    return true;
  } catch {
    return false;
  }
}
