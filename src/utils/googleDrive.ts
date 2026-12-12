import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  onAuthStateChanged,
  type User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';
import {
  extractTextFromAnyFile,
  normalizeAllDocuments,
  type NormalizedDocument,
} from './fileExtractor';

export const DRIVE_SCOPES = [
  'https://www.googleapis.com/auth/drive.readonly',
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/drive.metadata.readonly',
] as const;

export function getDriveConfigDiagnostics(): {
  configured: boolean;
  hasApiKey: boolean;
  hasOAuthClientId: boolean;
  projectId: string;
  scopes: readonly string[];
} {
  const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env || {};
  const apiKey = env.VITE_GOOGLE_API_KEY || firebaseConfig.apiKey || '';
  const clientId = env.VITE_GOOGLE_CLIENT_ID || firebaseConfig.oAuthClientId || '';
  const hasApiKey = Boolean(apiKey && !apiKey.startsWith('MY_'));
  const hasOAuthClientId = Boolean(clientId && !clientId.startsWith('MY_'));
  return {
    configured: hasApiKey && hasOAuthClientId,
    hasApiKey,
    hasOAuthClientId,
    projectId: firebaseConfig.projectId || '',
    scopes: DRIVE_SCOPES,
  };
}

export type DriveErrorCode =
  | 'AUTH_EXPIRED'
  | 'INSUFFICIENT_SCOPES'
  | 'API_DISABLED'
  | 'PERMISSION_DENIED'
  | 'NOT_FOUND'
  | 'BAD_REQUEST'
  | 'NETWORK'
  | 'NO_TOKEN'
  | 'CONFIG_MISSING'
  | 'HTTP_ERROR';

export class DriveApiError extends Error {
  code: DriveErrorCode;
  status: number;
  reason: string;
  apiMessage: string;

  constructor(params: {
    code: DriveErrorCode;
    status: number;
    reason?: string;
    apiMessage?: string;
    message?: string;
  }) {
    super(
      params.message ||
        params.apiMessage ||
        `DRIVE_${params.code}_${params.status}`
    );
    this.name = 'DriveApiError';
    this.code = params.code;
    this.status = params.status;
    this.reason = params.reason || '';
    this.apiMessage = params.apiMessage || '';
  }
}

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
const auth = getAuth(app);

// Security safeguard: OAuth access token lives strictly in JS memory (never localStorage/sessionStorage)
let cachedDriveAccessToken: string | null = null;
let cachedDriveTokenExpiresAt: number | null = null;

export interface DriveFileItem {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  modifiedTime?: string;
  iconLink?: string;
  webViewLink?: string;
}

export interface DriveAuthSnapshot {
  user: {
    uid: string;
    displayName: string | null;
    email: string | null;
    photoURL: string | null;
  } | null;
  hasToken: boolean;
}

const GOOGLE_DOC_EXPORT_MAP: Record<
  string,
  { exportMime: string; ext: string }
> = {
  'application/vnd.google-apps.document': {
    exportMime:
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    ext: '.docx',
  },
  'application/vnd.google-apps.spreadsheet': {
    exportMime:
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    ext: '.xlsx',
  },
  'application/vnd.google-apps.presentation': {
    exportMime:
      'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    ext: '.pptx',
  },
  'application/vnd.google-apps.drawing': {
    exportMime: 'application/pdf',
    ext: '.pdf',
  },
};

export function getCachedDriveToken(): string | null {
  if (
    cachedDriveAccessToken &&
    cachedDriveTokenExpiresAt !== null &&
    Date.now() >= cachedDriveTokenExpiresAt - 15_000
  ) {
    cachedDriveAccessToken = null;
    cachedDriveTokenExpiresAt = null;
  }
  return cachedDriveAccessToken;
}

export function clearCachedDriveToken(): void {
  cachedDriveAccessToken = null;
  cachedDriveTokenExpiresAt = null;
}

export function subscribeDriveAuth(
  callback: (snapshot: DriveAuthSnapshot) => void
): () => void {
  return onAuthStateChanged(auth, (user: User | null) => {
    if (!user) {
      clearCachedDriveToken();
      callback({ user: null, hasToken: false });
      return;
    }
    callback({
      user: {
        uid: user.uid,
        displayName: user.displayName,
        email: user.email,
        photoURL: user.photoURL,
      },
      hasToken: Boolean(getCachedDriveToken()),
    });
  });
}

async function inspectGrantedDriveScopes(accessToken: string): Promise<{
  checked: boolean;
  hasDriveScope: boolean;
  grantedScopes: string[];
  expiresInSec: number | null;
}> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 2500);
  try {
    const res = await fetch(
      `https://www.googleapis.com/oauth2/v3/tokeninfo?access_token=${encodeURIComponent(
        accessToken
      )}`,
      { signal: controller.signal }
    );
    if (!res.ok) {
      return { checked: false, hasDriveScope: true, grantedScopes: [], expiresInSec: null };
    }
    const info = (await res.json()) as { scope?: string; expires_in?: string | number };
    const grantedScopes = (info.scope || '')
      .split(/\s+/)
      .map((s) => s.trim())
      .filter(Boolean);
    const hasDriveScope = grantedScopes.some(
      (s) =>
        s === 'https://www.googleapis.com/auth/drive' ||
        s === 'https://www.googleapis.com/auth/drive.readonly' ||
        s === 'https://www.googleapis.com/auth/drive.metadata.readonly' ||
        s === 'https://www.googleapis.com/auth/drive.file'
    );
    const expNum = Number(info.expires_in);
    return {
      checked: true,
      hasDriveScope,
      grantedScopes,
      expiresInSec: Number.isFinite(expNum) && expNum > 0 ? expNum : null,
    };
  } catch {
    return { checked: false, hasDriveScope: true, grantedScopes: [], expiresInSec: null };
  } finally {
    clearTimeout(timeout);
  }
}

export async function signInGoogleDrive(): Promise<{
  user: DriveAuthSnapshot['user'];
  accessToken: string;
  hasDriveScope: boolean;
  grantedScopes: string[];
}> {
  const diag = getDriveConfigDiagnostics();
  if (!diag.hasApiKey) {
    throw new DriveApiError({
      code: 'CONFIG_MISSING',
      status: 0,
      apiMessage: 'Missing Firebase / Google API configuration.',
    });
  }

  const provider = new GoogleAuthProvider();
  for (const scope of DRIVE_SCOPES) {
    provider.addScope(scope);
  }
  provider.setCustomParameters({
    prompt: 'consent',
    include_granted_scopes: 'true',
  });

  const result = await signInWithPopup(auth, provider);
  const credential = GoogleAuthProvider.credentialFromResult(result);
  const token = credential?.accessToken || '';
  if (!token) {
    throw new DriveApiError({
      code: 'NO_TOKEN',
      status: 401,
      apiMessage: 'Google sign-in did not return an OAuth Drive access token.',
    });
  }
  cachedDriveAccessToken = token;
  const scopeInfo = await inspectGrantedDriveScopes(token);
  const ttlSec = scopeInfo.expiresInSec ?? 3500;
  cachedDriveTokenExpiresAt = Date.now() + ttlSec * 1000;
  return {
    user: {
      uid: result.user.uid,
      displayName: result.user.displayName,
      email: result.user.email,
      photoURL: result.user.photoURL,
    },
    accessToken: token,
    hasDriveScope: scopeInfo.hasDriveScope,
    grantedScopes: scopeInfo.grantedScopes,
  };
}

export async function signOutGoogleDrive(): Promise<void> {
  clearCachedDriveToken();
  await signOut(auth);
}

export interface ParsedDriveUrl {
  id: string;
  isFolder: boolean;
  kind: 'document' | 'spreadsheets' | 'presentation' | 'folder' | 'file';
}

export function parseDriveIdFromUrl(input: string): ParsedDriveUrl | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  // Folder URL: https://drive.google.com/drive/folders/<ID>
  const folderMatch = trimmed.match(/\/folders\/([a-zA-Z0-9_-]{10,})/);
  if (folderMatch) {
    return { id: folderMatch[1], isFolder: true, kind: 'folder' };
  }
  // Google Docs / Sheets / Slides URLs
  const docsMatch = trimmed.match(
    /\/(document|spreadsheets|presentation)\/d\/([a-zA-Z0-9_-]{10,})/
  );
  if (docsMatch) {
    return {
      id: docsMatch[2],
      isFolder: false,
      kind: docsMatch[1] as 'document' | 'spreadsheets' | 'presentation',
    };
  }
  // File URL: /d/<ID>/ or ?id=<ID>
  const dMatch = trimmed.match(/\/d\/([a-zA-Z0-9_-]{10,})/);
  if (dMatch) {
    return { id: dMatch[1], isFolder: false, kind: 'file' };
  }
  const queryMatch = trimmed.match(/[?&]id=([a-zA-Z0-9_-]{10,})/);
  if (queryMatch) {
    return { id: queryMatch[1], isFolder: false, kind: 'file' };
  }
  if (/^[a-zA-Z0-9_-]{18,}$/.test(trimmed)) {
    return { id: trimmed, isFolder: false, kind: 'file' };
  }
  return null;
}

async function parseGoogleApiError(res: Response): Promise<DriveApiError> {
  let reason = '';
  let apiMessage = '';
  try {
    const data = (await res.json()) as {
      error?: {
        message?: string;
        status?: string;
        errors?: Array<{ reason?: string; message?: string }>;
        details?: Array<{ reason?: string }>;
      };
    };
    apiMessage = data?.error?.message || '';
    reason =
      data?.error?.errors?.[0]?.reason ||
      data?.error?.details?.[0]?.reason ||
      data?.error?.status ||
      '';
  } catch {
    // Non-JSON response body
  }

  const combined = `${reason} ${apiMessage}`.toLowerCase();

  if (res.status === 401) {
    cachedDriveAccessToken = null;
    return new DriveApiError({
      code: 'AUTH_EXPIRED',
      status: 401,
      reason: reason || 'authError',
      apiMessage,
    });
  }
  if (res.status === 403) {
    if (
      combined.includes('insufficient') ||
      combined.includes('scope') ||
      reason === 'insufficientPermissions' ||
      reason === 'ACCESS_TOKEN_SCOPE_INSUFFICIENT'
    ) {
      return new DriveApiError({
        code: 'INSUFFICIENT_SCOPES',
        status: 403,
        reason: reason || 'insufficientPermissions',
        apiMessage,
      });
    }
    if (
      combined.includes('accessnotconfigured') ||
      combined.includes('has not been used in project') ||
      combined.includes('is disabled') ||
      reason === 'accessNotConfigured'
    ) {
      return new DriveApiError({
        code: 'API_DISABLED',
        status: 403,
        reason: reason || 'accessNotConfigured',
        apiMessage,
      });
    }
    return new DriveApiError({
      code: 'PERMISSION_DENIED',
      status: 403,
      reason: reason || 'forbidden',
      apiMessage,
    });
  }
  if (res.status === 404) {
    return new DriveApiError({
      code: 'NOT_FOUND',
      status: 404,
      reason: reason || 'notFound',
      apiMessage,
    });
  }
  if (res.status === 400) {
    return new DriveApiError({
      code: 'BAD_REQUEST',
      status: 400,
      reason: reason || 'badRequest',
      apiMessage,
    });
  }
  return new DriveApiError({
    code: 'HTTP_ERROR',
    status: res.status,
    reason,
    apiMessage,
  });
}

async function driveFetchJson<T>(url: string, accessToken: string): Promise<T> {
  if (
    !accessToken ||
    (cachedDriveAccessToken === accessToken &&
      cachedDriveTokenExpiresAt !== null &&
      Date.now() >= cachedDriveTokenExpiresAt - 15_000)
  ) {
    clearCachedDriveToken();
    throw new DriveApiError({
      code: 'AUTH_EXPIRED',
      status: 401,
      reason: 'tokenExpired',
      apiMessage: 'Google Drive access token is missing or expired.',
    });
  }
  let res: Response;
  try {
    res = await fetch(url, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
  } catch (err) {
    throw new DriveApiError({
      code: 'NETWORK',
      status: 0,
      apiMessage: err instanceof Error ? err.message : 'Network error',
    });
  }
  if (!res.ok) {
    throw await parseGoogleApiError(res);
  }
  return (await res.json()) as T;
}

export async function getDriveFileMetadata(
  accessToken: string,
  fileId: string
): Promise<DriveFileItem> {
  const fields = 'id,name,mimeType,size,modifiedTime,iconLink,webViewLink';
  const url = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
    fileId
  )}?fields=${encodeURIComponent(fields)}&supportsAllDrives=true`;
  return driveFetchJson<DriveFileItem>(url, accessToken);
}

export async function listDriveFiles(
  accessToken: string,
  options?: { query?: string; folderId?: string; pageSize?: number }
): Promise<DriveFileItem[]> {
  const clauses: string[] = ['trashed = false'];
  if (options?.folderId) {
    clauses.push(`'${options.folderId.replace(/'/g, "\\'")}' in parents`);
  }
  if (options?.query && options.query.trim()) {
    const safeQ = options.query.trim().replace(/'/g, "\\'");
    clauses.push(`name contains '${safeQ}'`);
  }
  const q = clauses.join(' and ');
  const fields =
    'files(id,name,mimeType,size,modifiedTime,iconLink,webViewLink)';
  const pageSize = Math.min(Math.max(options?.pageSize ?? 30, 5), 60);
  const primaryUrl = `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(
    q
  )}&fields=${encodeURIComponent(
    fields
  )}&pageSize=${pageSize}&orderBy=folder,modifiedTime desc&includeItemsFromAllDrives=true&supportsAllDrives=true`;

  try {
    const data = await driveFetchJson<{ files?: DriveFileItem[] }>(
      primaryUrl,
      accessToken
    );
    return data.files || [];
  } catch (err) {
    if (
      err instanceof DriveApiError &&
      (err.code === 'BAD_REQUEST' || err.code === 'PERMISSION_DENIED')
    ) {
      // Fallback without shared-drive / composite orderBy flags if a workspace policy rejects them
      const simpleUrl = `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(
        q
      )}&fields=${encodeURIComponent(
        fields
      )}&pageSize=${pageSize}&orderBy=modifiedTime desc`;
      const data = await driveFetchJson<{ files?: DriveFileItem[] }>(
        simpleUrl,
        accessToken
      );
      return data.files || [];
    }
    throw err;
  }
}

let gapiPickerPromise: Promise<void> | null = null;

function loadGooglePickerApi(): Promise<void> {
  if (gapiPickerPromise) return gapiPickerPromise;
  gapiPickerPromise = new Promise<void>((resolve, reject) => {
    const win = window as unknown as {
      gapi?: {
        load: (name: string, opts: { callback: () => void; onerror?: () => void }) => void;
      };
      google?: { picker?: unknown };
    };
    if (win.google?.picker) {
      resolve();
      return;
    }
    const existing = document.querySelector<HTMLScriptElement>(
      'script[data-maestro-gapi="true"]'
    );
    const onScriptReady = () => {
      if (!win.gapi) {
        reject(new Error('GAPI_UNAVAILABLE'));
        return;
      }
      win.gapi.load('picker', {
        callback: () => resolve(),
        onerror: () => reject(new Error('PICKER_LOAD_FAILED')),
      });
    };

    if (existing) {
      existing.addEventListener('load', onScriptReady, { once: true });
      if (win.gapi) onScriptReady();
      return;
    }

    const script = document.createElement('script');
    script.src = 'https://apis.google.com/js/api.js';
    script.async = true;
    script.defer = true;
    script.dataset.maestroGapi = 'true';
    script.onload = onScriptReady;
    script.onerror = () => reject(new Error('GAPI_SCRIPT_ERROR'));
    document.head.appendChild(script);
  });
  return gapiPickerPromise;
}

export async function openGoogleDrivePicker(
  accessToken: string
): Promise<DriveFileItem[]> {
  await loadGooglePickerApi();

  const win = window as unknown as {
    google?: {
      picker: {
        PickerBuilder: new () => {
          addView: (view: unknown) => unknown;
          enableFeature: (feat: unknown) => unknown;
          setOAuthToken: (token: string) => unknown;
          setOrigin: (origin: string) => unknown;
          setCallback: (cb: (data: PickerCallbackData) => void) => unknown;
          build: () => { setVisible: (v: boolean) => void };
        };
        DocsView: new (viewId?: unknown) => {
          setIncludeFolders: (inc: boolean) => unknown;
          setSelectFolderEnabled: (sel: boolean) => unknown;
        };
        ViewId: { DOCS: unknown };
        Feature: { MULTISELECT_ENABLED: unknown };
        Action: { PICKED: string; CANCEL: string };
      };
    };
  };

  interface PickerCallbackData {
    action: string;
    docs?: Array<{
      id: string;
      name?: string;
      mimeType?: string;
      sizeBytes?: number;
      url?: string;
    }>;
  }

  const pickerNs = win.google?.picker;
  if (!pickerNs) {
    throw new Error('PICKER_UNAVAILABLE');
  }

  const origin =
    window.location.ancestorOrigins && window.location.ancestorOrigins.length > 0
      ? window.location.ancestorOrigins[0]
      : window.location.origin;

  return new Promise<DriveFileItem[]>((resolve) => {
    const view = new pickerNs.DocsView(pickerNs.ViewId.DOCS);
    view.setIncludeFolders(true);
    view.setSelectFolderEnabled(true);

    const builder = new pickerNs.PickerBuilder();
    builder.addView(view);
    builder.enableFeature(pickerNs.Feature.MULTISELECT_ENABLED);
    builder.setOAuthToken(accessToken);
    builder.setOrigin(origin);
    builder.setCallback((data: PickerCallbackData) => {
      if (data.action === pickerNs.Action.PICKED && Array.isArray(data.docs)) {
        resolve(
          data.docs.map((d) => ({
            id: d.id,
            name: d.name || `drive-${d.id}`,
            mimeType: d.mimeType || 'application/octet-stream',
            size: typeof d.sizeBytes === 'number' ? String(d.sizeBytes) : undefined,
            webViewLink: d.url,
          }))
        );
      } else if (data.action === pickerNs.Action.CANCEL) {
        resolve([]);
      }
    });
    const picker = builder.build();
    picker.setVisible(true);
  });
}

async function expandFolderFiles(
  accessToken: string,
  folderId: string,
  depth = 0,
  acc: DriveFileItem[] = []
): Promise<DriveFileItem[]> {
  if (depth > 2 || acc.length >= 20) return acc;
  const children = await listDriveFiles(accessToken, {
    folderId,
    pageSize: 25,
  });
  for (const item of children) {
    if (acc.length >= 20) break;
    if (item.mimeType === 'application/vnd.google-apps.folder') {
      await expandFolderFiles(accessToken, item.id, depth + 1, acc);
    } else {
      acc.push(item);
    }
  }
  return acc;
}

async function downloadDriveItemAsFile(
  accessToken: string,
  item: DriveFileItem
): Promise<File> {
  const exportConfig = GOOGLE_DOC_EXPORT_MAP[item.mimeType];
  let fetchUrl = '';
  let fileName = item.name || `drive-${item.id}`;
  let finalMime = item.mimeType || 'application/octet-stream';

  if (exportConfig) {
    fetchUrl = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
      item.id
    )}/export?mimeType=${encodeURIComponent(exportConfig.exportMime)}`;
    finalMime = exportConfig.exportMime;
    if (!fileName.toLowerCase().endsWith(exportConfig.ext)) {
      fileName = `${fileName}${exportConfig.ext}`;
    }
  } else if (item.mimeType.startsWith('application/vnd.google-apps.')) {
    // Fallback text export for other Google Workspace types (Forms/Scripts/etc.)
    fetchUrl = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
      item.id
    )}/export?mimeType=text/plain`;
    finalMime = 'text/plain';
    if (!fileName.toLowerCase().endsWith('.txt')) {
      fileName = `${fileName}.txt`;
    }
  } else {
    fetchUrl = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
      item.id
    )}?alt=media&supportsAllDrives=true`;
  }

  let res: Response;
  try {
    res = await fetch(fetchUrl, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
  } catch (err) {
    throw new DriveApiError({
      code: 'NETWORK',
      status: 0,
      apiMessage: err instanceof Error ? err.message : 'Network error',
    });
  }
  if (!res.ok) {
    throw await parseGoogleApiError(res);
  }
  const blob = await res.blob();
  return new File([blob], fileName, { type: finalMime });
}

export async function importDriveItemsToNormalizedDocs(
  accessToken: string,
  items: DriveFileItem[],
  onProgress?: (current: number, total: number, fileName: string) => void
): Promise<{
  files: File[];
  normalizedDocs: NormalizedDocument[];
  combinedText: string;
  failedNames: string[];
}> {
  const flatItems: DriveFileItem[] = [];
  for (const item of items) {
    if (flatItems.length >= 20) break;
    if (item.mimeType === 'application/vnd.google-apps.folder') {
      const nested = await expandFolderFiles(accessToken, item.id, 0, []);
      for (const n of nested) {
        if (flatItems.length < 20 && !flatItems.some((x) => x.id === n.id)) {
          flatItems.push(n);
        }
      }
    } else if (!flatItems.some((x) => x.id === item.id)) {
      flatItems.push(item);
    }
  }

  const files: File[] = [];
  const extractedPairs: Array<{ name: string; text: string }> = [];
  const failedNames: string[] = [];

  for (let i = 0; i < flatItems.length; i++) {
    const item = flatItems[i];
    onProgress?.(i + 1, flatItems.length, item.name);
    try {
      const file = await downloadDriveItemAsFile(accessToken, item);
      files.push(file);
      const text = await extractTextFromAnyFile(file);
      if (text && text.trim()) {
        extractedPairs.push({ name: file.name, text });
      } else {
        failedNames.push(item.name);
      }
    } catch {
      failedNames.push(item.name);
    }
  }

  const corpus = await normalizeAllDocuments(extractedPairs);
  const normalizedDocs: NormalizedDocument[] = corpus.documents;
  const combinedText = corpus.mergedText.slice(0, 120000);

  return {
    files,
    normalizedDocs,
    combinedText,
    failedNames,
  };
}

export const DRIVE_SYNC_FOLDER_KEY = 'maestro_drive_sync_v1';

export interface SyncedDriveFolderMeta {
  id: string;
  name: string;
  target: 'project' | 'study';
  lastSyncedAt: string;
}

export function loadSyncedDriveFolder(): SyncedDriveFolderMeta | null {
  try {
    const raw = localStorage.getItem(DRIVE_SYNC_FOLDER_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SyncedDriveFolderMeta>;
    if (!parsed.id || !parsed.name) return null;
    return {
      id: parsed.id,
      name: parsed.name,
      target: parsed.target === 'study' ? 'study' : 'project',
      lastSyncedAt: parsed.lastSyncedAt || new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

export function saveSyncedDriveFolder(meta: SyncedDriveFolderMeta | null) {
  try {
    if (!meta) {
      localStorage.removeItem(DRIVE_SYNC_FOLDER_KEY);
    } else {
      localStorage.setItem(DRIVE_SYNC_FOLDER_KEY, JSON.stringify(meta));
    }
  } catch {
    // Ignore storage quota errors
  }
}

export async function downloadDriveFileAsModulePayload(
  accessToken: string,
  item: DriveFileItem
): Promise<{
  name: string;
  mode: 'html' | 'react';
  code: string;
}> {
  const file = await downloadDriveItemAsFile(accessToken, item);
  const raw = await file.text();
  const lower = file.name.toLowerCase();

  if (lower.endsWith('.json')) {
    try {
      const parsed = JSON.parse(raw) as {
        name?: string;
        mode?: string;
        code?: string;
      };
      if (typeof parsed.code === 'string') {
        return {
          name: parsed.name || file.name.replace(/\.json$/i, ''),
          mode: parsed.mode === 'react' ? 'react' : 'html',
          code: parsed.code,
        };
      }
    } catch {
      // Fallback to raw text display
    }
  }

  const isReact =
    lower.endsWith('.js') ||
    lower.endsWith('.jsx') ||
    (/\bfunction\s+App\b/.test(raw) && /\bmount\s*\(/.test(raw));

  return {
    name: file.name.replace(/\.[^/.]+$/, ''),
    mode: isReact ? 'react' : 'html',
    code:
      lower.endsWith('.html') || lower.endsWith('.htm') || isReact
        ? raw
        : `<div style="max-width:720px;margin:0 auto;font-family:monospace;white-space:pre-wrap;background:rgba(255,255,255,0.03);border:1px solid rgba(255,255,255,0.12);border-radius:12px;padding:18px;color:#e4e4e7;">${raw
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')}</div>`,
  };
}

export async function importDriveUrlFallback(parsed: ParsedDriveUrl): Promise<{
  files: File[];
  normalizedDocs: NormalizedDocument[];
  combinedText: string;
}> {
  if (parsed.isFolder) {
    throw new DriveApiError({
      code: 'PERMISSION_DENIED',
      status: 403,
      reason: 'folderRequiresAuth',
      apiMessage: 'Google Drive folders require Google authentication.',
    });
  }

  let resp: Response;
  try {
    resp = await fetch('/api/drive/public-import', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: parsed.id, kind: parsed.kind }),
    });
  } catch (err) {
    throw new DriveApiError({
      code: 'NETWORK',
      status: 0,
      apiMessage: err instanceof Error ? err.message : 'Network error',
    });
  }

  const payload = (await resp.json().catch(() => ({}))) as {
    error?: string;
    code?: string;
    fileName?: string;
    mimeType?: string;
    base64?: string;
  };

  if (!resp.ok || !payload.base64) {
    const isPrivate =
      resp.status === 401 ||
      resp.status === 403 ||
      payload.code === 'PRIVATE_DRIVE_FILE';
    throw new DriveApiError({
      code: isPrivate ? 'PERMISSION_DENIED' : 'HTTP_ERROR',
      status: resp.status,
      reason: payload.code || (isPrivate ? 'privateFile' : 'publicImportFailed'),
      apiMessage: payload.error || 'Unable to import public Google Drive link.',
    });
  }

  const binary = atob(payload.base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const fileName = payload.fileName || `drive-${parsed.id}.txt`;
  const mimeType = payload.mimeType || 'application/octet-stream';
  const file = new File([bytes], fileName, { type: mimeType });

  const text = await extractTextFromAnyFile(file);
  if (!text || !text.trim()) {
    throw new DriveApiError({
      code: 'HTTP_ERROR',
      status: 422,
      reason: 'emptyDocument',
      apiMessage: 'No readable text extracted from the Drive link.',
    });
  }

  const corpus = await normalizeAllDocuments([{ name: file.name, text }]);
  return {
    files: [file],
    normalizedDocs: corpus.documents,
    combinedText: corpus.mergedText.slice(0, 120000),
  };
}


