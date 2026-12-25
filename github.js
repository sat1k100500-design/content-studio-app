// Minimal GitHub REST client for the browser (token kept only in this device's localStorage).
const API = 'https://api.github.com';

export class GitHub {
  constructor(token, repo) {
    this.token = token;
    this.repo = repo;
    this.blobCache = new Map();
    this.loading = 0;
    this.waiting = [];
  }

  async req(path, { method = 'GET', body, accept, raw = false } = {}) {
    const res = await fetch(API + path, {
      method,
      headers: {
        Authorization: `Bearer ${this.token}`,
        Accept: accept || 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      cache: 'no-store',
    });
    if (!res.ok) {
      let msg = `${res.status}`;
      try { const j = await res.json(); msg += ` ${j.message || ''}`; } catch { /* ignore */ }
      const err = new Error(`GitHub: ${msg}`);
      err.status = res.status;
      throw err;
    }
    if (raw) return res.blob();
    if (res.status === 204) return null;
    return res.json();
  }

  r(path) { return `/repos/${this.repo}${path}`; }

  me() { return this.req('/user'); }
  repoInfo() { return this.req(this.r('')); }

  async config() {
    const blob = await this.req(this.r('/contents/studio.config.json'), { accept: 'application/vnd.github.raw', raw: true });
    return JSON.parse(await blob.text());
  }

  issues() { return this.req(this.r('/issues?state=all&per_page=60&sort=created&direction=desc')); }
  issue(n) { return this.req(this.r(`/issues/${n}`)); }
  comments(n) { return this.req(this.r(`/issues/${n}/comments?per_page=100`)); }
  createIssue(title, body, labels) { return this.req(this.r('/issues'), { method: 'POST', body: { title, body, labels } }); }
  comment(n, body) { return this.req(this.r(`/issues/${n}/comments`), { method: 'POST', body: { body } }); }
  reopen(n) { return this.req(this.r(`/issues/${n}`), { method: 'PATCH', body: { state: 'open' } }); }

  /** A few pictures at a time, each tried again: GitHub turns away a part of two dozen requests sent at once. */
  async loadFile(path) {
    if (this.loading >= 4) await new Promise((r) => this.waiting.push(r)); else this.loading++;
    try {
      for (const pause of [1000, 3000, 0]) {
        try { return await this.req(path, { accept: 'application/vnd.github.raw', raw: true }); } catch (e) {
          if (!pause || e.status === 401) throw e;
          await new Promise((r) => setTimeout(r, pause));
        }
      }
    } finally { const next = this.waiting.shift(); if (next) next(); else this.loading--; }
  }

  /** Private file → Blob, to save or share it. */
  file(path, ref) { return this.loadFile(this.r(`/contents/${encPath(path)}?ref=${encodeURIComponent(ref)}`)); }

  /** Private file → object URL (cached). */
  async fileUrl(path, ref) {
    const key = `${ref}:${path}`;
    if (this.blobCache.has(key)) return this.blobCache.get(key);
    const p = (async () => {
      const blob = await this.loadFile(this.r(`/contents/${encPath(path)}?ref=${encodeURIComponent(ref)}`));
      return URL.createObjectURL(blob);
    })();
    this.blobCache.set(key, p);
    p.catch(() => this.blobCache.delete(key));
    return p;
  }

  async ensureBranch(branch) {
    try {
      await this.req(this.r(`/git/ref/heads/${branch}`));
      return;
    } catch (e) {
      if (e.status !== 404) throw e;
    }
    const readme = branch === 'push'
      ? 'Публичный ключ и подписки на push-уведомления. Ветка обновляется автоматически.\n'
      : 'Фото, загруженные из приложения студии.\n';
    const blob = await this.req(this.r('/git/blobs'), { method: 'POST', body: { content: readme, encoding: 'utf-8' } });
    const tree = await this.req(this.r('/git/trees'), { method: 'POST', body: { tree: [{ path: 'README.md', mode: '100644', type: 'blob', sha: blob.sha }] } });
    const commit = await this.req(this.r('/git/commits'), { method: 'POST', body: { message: `${branch} branch`, tree: tree.sha, parents: [] } });
    try {
      await this.req(this.r('/git/refs'), { method: 'POST', body: { ref: `refs/heads/${branch}`, sha: commit.sha } });
    } catch (e) {
      if (e.status !== 422) throw e; // created concurrently
    }
  }

  /** Upload a File to <branch>/<path>; returns the github.com blob URL the runner understands. */
  async upload(file, branch, path) {
    const content = await fileToBase64(file);
    await this.req(this.r(`/contents/${encPath(path)}`), { method: 'PUT', body: { message: `upload ${path}`, content, branch } });
    return `https://github.com/${this.repo}/blob/${branch}/${encPath(path)}?raw=true`;
  }

  /** List files inside a directory of the default branch (e.g. 'rules'). */
  async listDir(path) {
    const items = await this.req(this.r(`/contents/${encPath(path)}`));
    return Array.isArray(items) ? items.filter((x) => x.type === 'file') : [];
  }

  /** Read a UTF-8 text file from the default branch (or optional ref) → { text, sha, path, name }. */
  async readFile(path, ref) {
    const q = ref ? `?ref=${encodeURIComponent(ref)}` : '';
    const j = await this.req(this.r(`/contents/${encPath(path)}${q}`));
    const bin = atob(String(j.content || '').replace(/\s/g, ''));
    const text = new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
    return { text, sha: j.sha, path: j.path, name: j.name };
  }

  /** Save a UTF-8 text file to the default branch (or optional branch; omit sha when creating). */
  async writeFile(path, text, sha, message, branch) {
    const bytes = new TextEncoder().encode(String(text));
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    const content = btoa(bin);
    return this.req(this.r(`/contents/${encPath(path)}`), {
      method: 'PUT',
      body: { message: message || `update ${path}`, content, ...(sha ? { sha } : {}), ...(branch ? { branch } : {}) },
    });
  }

  /** Delete a file from the default branch (or optional branch). */
  async deleteFile(path, sha, message, branch) {
    return this.req(this.r(`/contents/${encPath(path)}`), {
      method: 'DELETE',
      body: { message: message || `delete ${path}`, sha, ...(branch ? { branch } : {}) },
    });
  }
}

export const encPath = (p) => p.split('/').map(encodeURIComponent).join('/');

function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve(String(fr.result).split(',')[1]);
    fr.onerror = () => reject(fr.error);
    fr.readAsDataURL(file);
  });
}

/** Parse "https://github.com/<repo>/blob/<branch>/<path>?raw=true" of THIS repo → {branch, path}. */
export function repoFileRef(url, repo) {
  const m = String(url).match(/^https:\/\/github\.com\/([^/]+\/[^/]+)\/blob\/([^/]+)\/([^?#]+)/);
  if (!m || m[1].toLowerCase() !== repo.toLowerCase()) return null;
  return { branch: decodeURIComponent(m[2]), path: m[3].split('/').map(decodeURIComponent).join('/') };
}
