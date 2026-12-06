export interface GithubUserProfile {
  login: string;
  name: string | null;
  avatarUrl: string;
  htmlUrl: string;
}

export interface GithubRepoSummary {
  fullName: string;
  name: string;
  defaultBranch: string;
  private: boolean;
  htmlUrl: string;
}

export interface GithubRepoFileItem {
  name: string;
  path: string;
  sha: string;
  downloadUrl: string | null;
}

export interface GithubUploadResult {
  fileUrl: string;
  commitUrl: string;
  path: string;
}

function encodeUtf8Base64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function decodeUtf8Base64(base64: string): string {
  const cleaned = base64.replace(/\s+/g, '');
  const binary = atob(cleaned);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

function authHeaders(token: string): HeadersInit {
  return {
    Accept: 'application/vnd.github+json',
    Authorization: `Bearer ${token.trim()}`,
    'X-GitHub-Api-Version': '2022-11-28',
  };
}

export async function connectGithubAccount(token: string): Promise<{
  user: GithubUserProfile;
  repos: GithubRepoSummary[];
}> {
  const cleanToken = token.trim();
  if (!cleanToken) {
    throw new Error('Token GitHub diperlukan.');
  }

  const userRes = await fetch('https://api.github.com/user', {
    headers: authHeaders(cleanToken),
  });
  if (!userRes.ok) {
    if (userRes.status === 401) {
      throw new Error('Token GitHub tidak sah atau telah tamat tempoh (401).');
    }
    throw new Error(`GitHub Auth HTTP ${userRes.status}`);
  }

  const userDto = (await userRes.json()) as {
    login: string;
    name?: string | null;
    avatar_url?: string;
    html_url?: string;
  };

  const reposRes = await fetch(
    'https://api.github.com/user/repos?sort=updated&per_page=50&affiliation=owner,collaborator',
    { headers: authHeaders(cleanToken) }
  );

  let repos: GithubRepoSummary[] = [];
  if (reposRes.ok) {
    const repoDtos = (await reposRes.json()) as Array<{
      full_name: string;
      name: string;
      default_branch?: string;
      private?: boolean;
      html_url?: string;
    }>;
    repos = repoDtos.map((r) => ({
      fullName: r.full_name,
      name: r.name,
      defaultBranch: r.default_branch || 'main',
      private: Boolean(r.private),
      htmlUrl: r.html_url || `https://github.com/${r.full_name}`,
    }));
  }

  return {
    user: {
      login: userDto.login,
      name: userDto.name ?? null,
      avatarUrl: userDto.avatar_url || '',
      htmlUrl: userDto.html_url || `https://github.com/${userDto.login}`,
    },
    repos,
  };
}

export async function createGithubRepository(
  token: string,
  name: string,
  isPrivate: boolean
): Promise<GithubRepoSummary> {
  const cleanName = name.trim().replace(/[^a-zA-Z0-9._-]/g, '-');
  if (!cleanName) {
    throw new Error('Nama repositori tidak sah.');
  }

  const res = await fetch('https://api.github.com/user/repos', {
    method: 'POST',
    headers: {
      ...authHeaders(token),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      name: cleanName,
      description: 'Arduino & Electronics Simulator Sketches (ArduinoSim Droid)',
      private: isPrivate,
      auto_init: true,
    }),
  });

  if (!res.ok) {
    const errDto = (await res.json().catch(() => ({}))) as { message?: string };
    throw new Error(errDto.message || `Gagal mencipta repositori (HTTP ${res.status})`);
  }

  const r = (await res.json()) as {
    full_name: string;
    name: string;
    default_branch?: string;
    private?: boolean;
    html_url?: string;
  };
  return {
    fullName: r.full_name,
    name: r.name,
    defaultBranch: r.default_branch || 'main',
    private: Boolean(r.private),
    htmlUrl: r.html_url || `https://github.com/${r.full_name}`,
  };
}

export async function uploadFileToGithubRepo(
  token: string,
  ownerRepo: string,
  branch: string,
  filePath: string,
  content: string,
  commitMessage: string
): Promise<GithubUploadResult> {
  const cleanRepo = ownerRepo.trim().replace(/^\/+|\/+$/g, '');
  if (!cleanRepo.includes('/')) {
    throw new Error('Format repositori mestilah owner/repo.');
  }
  const cleanPath = filePath
    .trim()
    .replace(/^\/+|\/+$/g, '')
    .replace(/\/+/g, '/');
  if (!cleanPath) {
    throw new Error('Laluan fail (.ino) tidak sah.');
  }

  const encodedPath = cleanPath
    .split('/')
    .map((seg) => encodeURIComponent(seg))
    .join('/');
  const baseUrl = `https://api.github.com/repos/${cleanRepo}/contents/${encodedPath}`;
  const refQuery = branch.trim() ? `?ref=${encodeURIComponent(branch.trim())}` : '';

  // Check if file already exists to retrieve sha for update
  let existingSha: string | undefined;
  const checkRes = await fetch(`${baseUrl}${refQuery}`, {
    headers: authHeaders(token),
  });
  if (checkRes.ok) {
    const existing = (await checkRes.json()) as { sha?: string };
    existingSha = existing.sha;
  }

  const putRes = await fetch(baseUrl, {
    method: 'PUT',
    headers: {
      ...authHeaders(token),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      message: commitMessage.trim() || `Upload ${cleanPath} from ArduinoSim Droid`,
      content: encodeUtf8Base64(content),
      branch: branch.trim() || 'main',
      ...(existingSha ? { sha: existingSha } : {}),
    }),
  });

  if (!putRes.ok) {
    const errDto = (await putRes.json().catch(() => ({}))) as { message?: string };
    throw new Error(errDto.message || `Muat naik gagal (HTTP ${putRes.status})`);
  }

  const dto = (await putRes.json()) as {
    content?: { html_url?: string; path?: string };
    commit?: { html_url?: string };
  };

  return {
    fileUrl: dto.content?.html_url || `https://github.com/${cleanRepo}/blob/${branch || 'main'}/${cleanPath}`,
    commitUrl: dto.commit?.html_url || `https://github.com/${cleanRepo}/commits/${branch || 'main'}`,
    path: dto.content?.path || cleanPath,
  };
}

export async function listRepoSketchFiles(
  token: string,
  ownerRepo: string,
  branch: string,
  folderPath = ''
): Promise<GithubRepoFileItem[]> {
  const cleanRepo = ownerRepo.trim().replace(/^\/+|\/+$/g, '');
  if (!cleanRepo.includes('/')) return [];

  const cleanFolder = folderPath.trim().replace(/^\/+|\/+$/g, '');
  const encodedFolder = cleanFolder
    ? `/${cleanFolder.split('/').map((s) => encodeURIComponent(s)).join('/')}`
    : '';
  const refQuery = branch.trim() ? `?ref=${encodeURIComponent(branch.trim())}` : '';

  const res = await fetch(`https://api.github.com/repos/${cleanRepo}/contents${encodedFolder}${refQuery}`, {
    headers: token.trim() ? authHeaders(token) : { Accept: 'application/vnd.github+json' },
  });
  if (!res.ok) {
    throw new Error(`Gagal membaca kandungan repo (HTTP ${res.status})`);
  }

  const items = (await res.json()) as Array<{
    type: string;
    name: string;
    path: string;
    sha: string;
    download_url?: string | null;
  }>;

  if (!Array.isArray(items)) return [];

  return items
    .filter(
      (it) =>
        it.type === 'dir' ||
        /\.(ino|cpp|c|h|hpp|py|json)$/i.test(it.name)
    )
    .map((it) => ({
      name: it.type === 'dir' ? `${it.name}/` : it.name,
      path: it.path,
      sha: it.sha,
      downloadUrl: it.type === 'dir' ? null : (it.download_url ?? null),
    }));
}

export async function fetchGithubFileContent(
  token: string,
  ownerRepo: string,
  branch: string,
  filePath: string
): Promise<string> {
  const cleanRepo = ownerRepo.trim().replace(/^\/+|\/+$/g, '');
  const encodedPath = filePath
    .trim()
    .replace(/^\/+|\/+$/g, '')
    .split('/')
    .map((s) => encodeURIComponent(s))
    .join('/');
  const refQuery = branch.trim() ? `?ref=${encodeURIComponent(branch.trim())}` : '';
  const res = await fetch(`https://api.github.com/repos/${cleanRepo}/contents/${encodedPath}${refQuery}`, {
    headers: token.trim() ? authHeaders(token) : { Accept: 'application/vnd.github+json' },
  });
  if (!res.ok) {
    throw new Error(`Gagal memuat turun fail (HTTP ${res.status})`);
  }
  const dto = (await res.json()) as { content?: string; encoding?: string };
  if (dto.content && dto.encoding === 'base64') {
    return decodeUtf8Base64(dto.content);
  }
  throw new Error('Format kandungan fail GitHub tidak disokong.');
}
