/* Google Drive import — GIS OAuth + Drive API v3 + classic Picker */

const CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID?.trim() ?? '';
const API_KEY = import.meta.env.VITE_GOOGLE_API_KEY?.trim() ?? '';
const APP_ID = import.meta.env.VITE_GOOGLE_APP_ID?.trim() ?? '';
const SCOPE = 'https://www.googleapis.com/auth/drive.readonly';

export interface DriveConfig {
  clientId: string;
  apiKey: string;
  appId: string;
  configured: boolean;
  missing: string[];
}

export function driveConfig(): DriveConfig {
  const missing: string[] = [];
  if (!CLIENT_ID) missing.push('VITE_GOOGLE_CLIENT_ID');
  if (!API_KEY) missing.push('VITE_GOOGLE_API_KEY');
  return {
    clientId: CLIENT_ID,
    apiKey: API_KEY,
    appId: APP_ID,
    configured: missing.length === 0,
    missing,
  };
}

export interface DriveFolder {
  id: string;
  name: string;
}

export type DriveKind = 'pdf' | 'text' | 'gdoc';

export interface DriveFile {
  id: string;
  name: string;
  mimeType: string;
  size?: number;
  modifiedTime?: string;
  kind: DriveKind;
}

interface DownloadedFile {
  blob: Blob;
  name: string;
  driveFileId: string;
}

const scripts = new Map<string, Promise<void>>();

function loadScript(src: string, id: string): Promise<void> {
  const existing = scripts.get(id);
  if (existing) return existing;
  const promise = new Promise<void>((resolve, reject) => {
    if (document.getElementById(id)) {
      resolve();
      return;
    }
    const script = document.createElement('script');
    script.id = id;
    script.src = src;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error(`Could not load ${src}`));
    document.head.appendChild(script);
  });
  scripts.set(id, promise);
  return promise;
}

let tokenClient: google.accounts.oauth2.TokenClient | null = null;
let accessToken = '';
let expiresAt = 0;

export function hasSession(): boolean {
  return Boolean(accessToken && Date.now() < expiresAt - 30_000);
}

export function clearSession(): void {
  accessToken = '';
  expiresAt = 0;
}

export async function getAccessToken(interactive = true): Promise<string> {
  if (hasSession()) return accessToken;
  const config = driveConfig();
  if (!config.configured) throw new Error('Google Drive is not configured. See the setup guide in README.md.');

  await loadScript('https://accounts.google.com/gsi/client', 'folio-gis');
  if (!google?.accounts?.oauth2?.initTokenClient) {
    throw new Error('Google Identity Services failed to load. Check your network connection.');
  }

  if (!tokenClient) {
    tokenClient = google.accounts.oauth2.initTokenClient({
      client_id: config.clientId,
      scope: SCOPE,
      callback: () => undefined,
    });
  }

  return new Promise<string>((resolve, reject) => {
    let settled = false;
    tokenClient!.callback = (response) => {
      if (settled) return;
      settled = true;
      if (response.error || !response.access_token) {
        reject(new Error(response.error_description || response.error || 'Sign-in was cancelled.'));
        return;
      }
      accessToken = response.access_token;
      expiresAt = Date.now() + (response.expires_in ?? 3600) * 1000;
      resolve(accessToken);
    };
    tokenClient!.requestAccessToken({ prompt: interactive ? '' : 'none' });
  });
}

export async function pickFolder(token: string): Promise<DriveFolder | null> {
  await loadScript('https://apis.google.com/js/api.js', 'folio-gapi');
  await new Promise<void>((resolve, reject) => {
    try {
      gapi.load('picker', resolve);
    } catch (e) {
      reject(e instanceof Error ? e : new Error('Picker failed to load.'));
    }
  });
  if (!google?.picker?.PickerBuilder) {
    throw new Error('Google Picker is unavailable. Check that the Picker API is enabled for your project.');
  }

  const config = driveConfig();
  const view = new google.picker.DocsView(google.picker.ViewId.FOLDERS)
    .setIncludeFolders(true)
    .setSelectFolderEnabled(true)
    .setMimeTypes('application/vnd.google-apps.folder');

  return new Promise<DriveFolder | null>((resolve) => {
    const builder = new google.picker.PickerBuilder()
      .addView(view)
      .setOAuthToken(token)
      .setDeveloperKey(config.apiKey)
      .setCallback((data) => {
        const action = String(data.action ?? '');
        if (action === google.picker.Action.PICKED || action === 'picked') {
          resolve({
            id: String(data.id ?? ''),
            name: String(data.name ?? 'Drive folder'),
          });
        } else if (action === google.picker.Action.CANCEL || action === 'cancel') {
          resolve(null);
        }
      });
    if (config.appId) builder.setAppId(config.appId);
    builder.build().setVisible(true);
  });
}

function inferKind(file: { name: string; mimeType: string }): DriveKind | null {
  if (file.mimeType === 'application/pdf' || /\.pdf$/i.test(file.name)) return 'pdf';
  if (file.mimeType === 'application/vnd.google-apps.document') return 'gdoc';
  if (/\.(txt|md|text)$/i.test(file.name) || file.mimeType.startsWith('text/')) return 'text';
  return null;
}

const PAGE_SIZE = 1000;

export async function listFolderFiles(token: string, folderId: string): Promise<DriveFile[]> {
  const safeId = folderId.replace(/['\\]/g, '\\$&');
  const query = `'${safeId}' in parents and trashed = false`;
  const fields = 'nextPageToken,files(id,name,mimeType,size,modifiedTime)';
  const files: DriveFile[] = [];
  let pageToken = '';

  do {
    const params = new URLSearchParams({
      q: query,
      fields,
      pageSize: String(PAGE_SIZE),
      orderBy: 'name',
    });
    if (pageToken) params.set('pageToken', pageToken);
    const response = await fetch(`https://www.googleapis.com/drive/v3/files?${params}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!response.ok) throw new Error(await driveError(response, 'Could not list this folder.'));
    const data = (await response.json()) as {
      files?: Array<{ id: string; name: string; mimeType: string; size?: string; modifiedTime?: string }>;
      nextPageToken?: string;
    };
    for (const file of data.files ?? []) {
      const kind = inferKind(file);
      if (!kind) continue;
      files.push({
        id: file.id,
        name: file.name,
        mimeType: file.mimeType,
        size: file.size ? Number(file.size) : undefined,
        modifiedTime: file.modifiedTime,
        kind,
      });
    }
    pageToken = data.nextPageToken ?? '';
  } while (pageToken);

  return files;
}

export async function downloadDriveFile(token: string, file: DriveFile): Promise<DownloadedFile> {
  const url = file.kind === 'gdoc'
    ? `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(file.id)}/export?mimeType=text%2Fplain`
    : `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(file.id)}?alt=media`;
  const response = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  if (!response.ok) throw new Error(await driveError(response, `Could not download ${file.name}.`));
  const blob = await response.blob();
  const name = file.kind === 'gdoc' && !/\.txt$/i.test(file.name) ? `${file.name}.txt` : file.name;
  return { blob, name, driveFileId: file.id };
}

async function driveError(response: Response, fallback: string): Promise<string> {
  try {
    const data = (await response.json()) as { error?: { message?: string } };
    return data.error?.message || `${fallback} (${response.status})`;
  } catch {
    return `${fallback} (${response.status})`;
  }
}
