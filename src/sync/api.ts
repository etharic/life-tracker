import { fetch } from 'expo/fetch';
import { File } from 'expo-file-system';

import type { FileStore } from '../storage/file-store';
import { accessToken, PRETEND } from './auth';

const HOST = PRETEND ?? 'https://www.googleapis.com';
const API = `${HOST}/drive/v3`;
const UPLOAD = `${HOST}/upload/drive/v3`;
const FOLDER = 'application/vnd.google-apps.folder';

/** A file of the app's in Drive. `props` say what it is: the app never goes by names or folders. */
export interface RemoteFile {
  id: string;
  md5: string;
  made: string;
  props: Record<string, string>;
}
export class GoneError extends Error {}

/** What the copy needs of Drive. Everything made gets its id beforehand, so asking twice makes it once. */
export interface Remote {
  ids(n: number): Promise<string[]>;
  /** The app's files (not in the bin) whose property `key` is this. */
  list(key: string, value: string): Promise<RemoteFile[]>;
  create(id: string, name: string, parent: string | null, props: Record<string, string>): Promise<void>;
  /** Sends a file of the journal folder. `binned`: it was put in Drive's bin meanwhile. */
  upload(id: string, path: string): Promise<{ md5: string; binned: boolean }>;
  copy(id: string, to: string, name: string, parent: string, props: Record<string, string>): Promise<void>;
  bin(id: string): Promise<void>;
  text(id: string): Promise<string>;
  download(id: string, path: string): Promise<void>;
  /** Drive's own earlier versions of a file, newest first. */
  earlier(id: string): AsyncIterable<string>;
}

async function api<T>(
  url: string,
  init: { method?: string; body?: string | File; headers?: Record<string, string> } = {},
): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    const token = await accessToken();
    const res = await fetch(url, {
      method: init.method ?? 'GET',
      body: init.body,
      headers: { Authorization: `Bearer ${token}`, ...(init.headers ?? {}) },
    });
    const text = await res.text();
    if (res.ok) return (url.includes('alt=media') ? text : text ? JSON.parse(text) : {}) as T;
    if (res.status === 404) throw new GoneError('Not in Drive any more');
    // Rate limits and server hiccups: wait and try again a few times.
    const busy =
      res.status === 429 || res.status >= 500 || (res.status === 403 && /rateLimit|userRateLimit/i.test(text));
    if (busy && attempt < 3) {
      await new Promise((r) => setTimeout(r, 800 * 2 ** attempt));
      continue;
    }
    throw Object.assign(new Error(`Google Drive answered ${res.status}: ${text.slice(0, 200)}`), {
      status: res.status,
      full: /storageQuotaExceeded/.test(text),
    });
  }
}

const JSON_TYPE = { 'Content-Type': 'application/json' };
const patch = (id: string, body: object) =>
  api(`${API}/files/${id}?fields=id`, { method: 'PATCH', body: JSON.stringify(body), headers: JSON_TYPE });
/** Making something that is there already is no error: the earlier request arrived after all. */
const once = (e: unknown) => {
  if ((e as { status?: number }).status !== 409) throw e;
};

const TYPES: Record<string, string> = {
  json: 'application/json',
  zip: 'application/zip',
  pdf: 'application/pdf',
  txt: 'text/plain',
  md: 'text/markdown',
  jpg: 'image/jpeg',
  m4a: 'audio/mp4',
};

export function googleDrive(store: FileStore): Remote {
  return {
    async ids(n) {
      return (await api<{ ids: string[] }>(`${API}/files/generateIds?count=${n}`)).ids;
    },
    async list(key, value) {
      const out: RemoteFile[] = [];
      let next: string | undefined;
      do {
        const q = encodeURIComponent(`trashed = false and appProperties has { key='${key}' and value='${value}' }`);
        const fields = encodeURIComponent('nextPageToken, files(id, md5Checksum, createdTime, appProperties)');
        const page = await api<{
          files: { id: string; md5Checksum?: string; createdTime: string; appProperties?: Record<string, string> }[];
          nextPageToken?: string;
        }>(
          `${API}/files?q=${q}&fields=${fields}&pageSize=1000&spaces=drive${next ? `&pageToken=${encodeURIComponent(next)}` : ''}`,
        );
        for (const f of page.files)
          out.push({ id: f.id, md5: f.md5Checksum ?? '', made: f.createdTime, props: f.appProperties ?? {} });
        next = page.nextPageToken;
      } while (next);
      return out;
    },
    async create(id, name, parent, props) {
      const folder = props.lt2 === 'folder';
      await api(`${API}/files?fields=id`, {
        method: 'POST',
        body: JSON.stringify({
          id,
          name,
          ...(parent ? { parents: [parent] } : {}),
          ...(folder ? { mimeType: FOLDER } : {}),
          appProperties: props,
        }),
        headers: JSON_TYPE,
      }).catch(once);
    },
    async upload(id, path) {
      const ext = path.slice(path.lastIndexOf('.') + 1).toLowerCase();
      const r = await api<{ md5Checksum: string; trashed?: boolean }>(
        `${UPLOAD}/files/${id}?uploadType=media&fields=md5Checksum,trashed`,
        {
          method: 'PATCH',
          body: store.fileRef(path),
          headers: { 'Content-Type': TYPES[ext] ?? 'application/octet-stream' },
        },
      );
      return { md5: r.md5Checksum, binned: !!r.trashed };
    },
    async copy(id, to, name, parent, props) {
      await api(`${API}/files/${id}/copy?fields=id`, {
        method: 'POST',
        body: JSON.stringify({ id: to, name, parents: [parent], appProperties: props }),
        headers: JSON_TYPE,
      }).catch(once);
    },
    async bin(id) {
      await patch(id, { trashed: true }).catch((e: unknown) => {
        if (!(e instanceof GoneError)) throw e;
      });
    },
    text: (id) => api<string>(`${API}/files/${id}?alt=media`),
    async download(id, path) {
      const target = store.fileRef(path);
      const tmp = new File(target.parentDirectory, `.${target.name}.download`);
      await File.downloadFileAsync(`${API}/files/${id}?alt=media`, tmp, {
        headers: { Authorization: `Bearer ${await accessToken()}` },
        idempotent: true,
      });
      await tmp.move(target, { overwrite: true });
    },
    async *earlier(id) {
      const fields = encodeURIComponent('revisions(id, modifiedTime)');
      const { revisions = [] } = await api<{ revisions?: { id: string; modifiedTime: string }[] }>(
        `${API}/files/${id}/revisions?fields=${fields}&pageSize=1000`,
      );
      for (const v of revisions.sort((a, b) => (a.modifiedTime < b.modifiedTime ? 1 : -1)))
        yield await api<string>(`${API}/files/${id}/revisions/${v.id}?alt=media`);
    },
  };
}
