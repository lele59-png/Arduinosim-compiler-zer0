import type { ReleaseUpdateInfo } from '../types/models';

export const DEFAULT_GITHUB_REPO = 'lele59-png/Arduinosim-compiler-zer0';
export const INSTALLED_VERSION_NAME = '1.0.1';
export const INSTALLED_VERSION_CODE = 2;

export function normalizeRepoSlug(raw: string): string {
  const trimmed = raw
    .trim()
    .replace(/^https?:\/\/github\.com\//i, '')
    .replace(/\.git$/i, '')
    .replace(/^\/+|\/+$/g, '');
  const parts = trimmed.split('/').filter(Boolean);
  return parts.length >= 2 ? `${parts[0]}/${parts[1]}` : DEFAULT_GITHUB_REPO;
}

function parseVersionSegments(raw: string): number[] {
  const cleaned = raw.trim().replace(/^[vV]/, '').split('-')[0].split('+')[0];
  const matches = cleaned.match(/\d+/g);
  return matches ? matches.map(Number) : [0];
}

export function compareSemVer(remote: string, local: string): number {
  const rNums = parseVersionSegments(remote);
  const lNums = parseVersionSegments(local);
  const maxLen = Math.max(rNums.length, lNums.length);
  for (let i = 0; i < maxLen; i++) {
    const rv = rNums[i] ?? 0;
    const lv = lNums[i] ?? 0;
    if (rv !== lv) return rv > lv ? 1 : -1;
  }
  return 0;
}

export async function checkLatestRelease(repoInput: string): Promise<ReleaseUpdateInfo> {
  const repoSlug = normalizeRepoSlug(repoInput);
  const res = await fetch(`https://api.github.com/repos/${repoSlug}/releases/latest`, {
    headers: { Accept: 'application/vnd.github+json' },
  });

  if (res.status === 404) {
    throw new Error(`No published GitHub Release yet for ${repoSlug}.`);
  }
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`GitHub API HTTP ${res.status} ${errText.slice(0, 120)}`);
  }

  const dto = (await res.json()) as {
    tag_name?: string;
    name?: string;
    html_url?: string;
    body?: string;
    assets?: Array<{ name?: string; browser_download_url?: string }>;
  };

  const remoteTag = dto.tag_name || dto.name || `v${INSTALLED_VERSION_NAME}`;
  const remoteVer = remoteTag.trim().replace(/^[vV]/, '') || INSTALLED_VERSION_NAME;
  const assets = dto.assets ?? [];
  const apkAsset =
    assets.find((a) => a.name?.toLowerCase().endsWith('.apk') && !a.name.toLowerCase().includes('latest')) ??
    assets.find((a) => a.name?.toLowerCase().endsWith('.apk'));

  return {
    repoSlug,
    installedVersionName: INSTALLED_VERSION_NAME,
    installedVersionCode: INSTALLED_VERSION_CODE,
    latestTag: remoteTag,
    latestVersionName: remoteVer,
    hasUpdate: compareSemVer(remoteVer, INSTALLED_VERSION_NAME) > 0,
    releaseUrl: dto.html_url || `https://github.com/${repoSlug}/releases/latest`,
    apkDownloadUrl: apkAsset?.browser_download_url || null,
    releaseNotes: (dto.body || '').trim(),
  };
}
