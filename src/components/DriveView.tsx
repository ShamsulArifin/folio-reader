import { useEffect, useMemo, useState } from 'react';
import {
  CircleAlert,
  CloudDownload,
  ExternalLink,
  FileText,
  FileType2,
  FolderOpen,
  Loader2,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import type { DocMeta, ImportInput } from '../types';
import {
  clearSession,
  driveConfig,
  downloadDriveFile,
  getAccessToken,
  hasSession,
  listFolderFiles,
  pickFolder,
  type DriveFile,
  type DriveFolder,
} from '../lib/drive';
import { formatBytes, formatDate } from '../lib/storage';

interface Props {
  docs: DocMeta[];
  onImport: (items: ImportInput[]) => Promise<void>;
  onOpenDoc: (docId: string) => void;
  onToast: (message: string) => void;
}

function storedFolder(): DriveFolder | null {
  try {
    const raw = localStorage.getItem('folio.driveFolder');
    return raw ? (JSON.parse(raw) as DriveFolder) : null;
  } catch {
    return null;
  }
}

export function DriveView({ docs, onImport, onOpenDoc, onToast }: Props) {
  const config = driveConfig();
  const [folder, setFolder] = useState<DriveFolder | null>(storedFolder);
  const [files, setFiles] = useState<DriveFile[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [connected, setConnected] = useState(() => hasSession());
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [report, setReport] = useState<string>('');

  useEffect(() => {
    if (connected && folder && files.length === 0) void refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const knownIds = useMemo(
    () => new Set(docs.filter((d) => d.driveFileId).map((d) => d.driveFileId)),
    [docs],
  );

  const refresh = async (token?: string, target: DriveFolder | null = folder) => {
    if (!target) return;
    setBusy('Reading folder…');
    setError('');
    try {
      const auth = token ?? await getAccessToken(false).catch(() => getAccessToken(true));
      const list = await listFolderFiles(auth, target.id);
      setFiles(list);
      setSelected(new Set(list.map((f) => f.id)));
      setConnected(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not read this folder.');
    } finally {
      setBusy('');
    }
  };

  const connect = async () => {
    setBusy('Connecting to Google…');
    setError('');
    try {
      const token = await getAccessToken(true);
      const picked = await pickFolder(token);
      if (!picked) return;
      localStorage.setItem('folio.driveFolder', JSON.stringify(picked));
      setFolder(picked);
      setReport('');
      await refresh(token, picked);
      onToast(`Connected to ${picked.name}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not connect to Google Drive.');
    } finally {
      setBusy('');
    }
  };

  const signOut = () => {
    clearSession();
    setConnected(false);
    setFiles([]);
    setSelected(new Set());
    setReport('Signed out of Google Drive.');
  };

  const toggle = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const importSelected = async () => {
    const chosen = files.filter((f) => selected.has(f.id));
    if (!chosen.length) return;
    setBusy(`Importing 0 of ${chosen.length}…`);
    setError('');
    setReport('');
    try {
      const token = await getAccessToken(false).catch(() => getAccessToken(true));
      const inputs: ImportInput[] = [];
      for (let i = 0; i < chosen.length; i++) {
        inputs.push(await downloadDriveFile(token, chosen[i]));
        setBusy(`Importing ${i + 1} of ${chosen.length}…`);
      }
      await onImport(inputs);
      setReport(`${chosen.length} ${chosen.length === 1 ? 'file' : 'files'} imported from Drive.`);
      onToast(`${chosen.length} ${chosen.length === 1 ? 'file' : 'files'} imported`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Import failed.');
    } finally {
      setBusy('');
    }
  };

  const unsupportedCount = 0;

  return (
    <div className="drive-view">
      <header className="page-head">
        <div>
          <h1>Google Drive</h1>
          <p className="page-sub">Import PDFs, text files and Google Docs from a folder you choose</p>
        </div>
        <div className="head-actions">
          {connected ? (
            <button className="btn" onClick={signOut}>Sign out</button>
          ) : (
            <button className="btn primary" onClick={connect} disabled={!config.configured || Boolean(busy)}>
              <CloudDownload size={16} /> Connect Drive
            </button>
          )}
        </div>
      </header>

      <div className="drive-board">
        {!config.configured && (
          <div className="drive-notice setup">
            <CircleAlert size={18} />
            <div>
              <strong>Drive isn't configured yet</strong>
              <p>
                Add your Google Cloud credentials to <code>.env</code> and restart the dev server:
              </p>
              <ul>
                {config.missing.map((key) => <li key={key}><code>{key}</code></li>)}
              </ul>
              <p className="drive-hint">See the “Google Drive setup” section in <code>README.md</code> for step-by-step instructions.</p>
            </div>
          </div>
        )}

        {error && (
          <div className="drive-notice error">
            <CircleAlert size={18} />
            <div><strong>Something went wrong</strong><p>{error}</p></div>
          </div>
        )}
        {report && <div className="drive-notice success">{report}</div>}

        <div className="drive-connection">
          <div className="drive-folder-icon"><FolderOpen size={22} strokeWidth={1.5} /></div>
          <div className="drive-folder-text">
            <strong>{folder ? folder.name : 'No folder selected'}</strong>
            <span>
              {folder
                ? `Folder ID ${folder.id} · ${connected ? 'Connected' : 'Not connected'}`
                : 'Choose a folder in your Drive to see its documents'}
            </span>
          </div>
          {folder && (
            <div className="drive-folder-actions">
              <button className="btn subtle" onClick={connect} disabled={Boolean(busy)}>
                {connected ? <RefreshCw size={14} /> : <ExternalLink size={14} />}
                {connected ? 'Change folder' : 'Connect'}
              </button>
              {connected && <button className="btn subtle" onClick={() => refresh()} disabled={Boolean(busy)}>Refresh</button>}
            </div>
          )}
        </div>

        <div className="drive-file-bar">
          <div>
            <strong>{files.length} supported {files.length === 1 ? 'file' : 'files'}</strong>
            <span>PDF, TXT, Markdown and Google Docs</span>
          </div>
          <div className="drive-file-actions">
            <button className="btn subtle" onClick={() => setSelected(selected.size === files.length ? new Set() : new Set(files.map((f) => f.id)))}>
              {selected.size === files.length && files.length ? 'Clear selection' : 'Select all'}
            </button>
            <button className="btn primary" onClick={importSelected} disabled={!selected.size || Boolean(busy)}>
              <CloudDownload size={15} /> Import {selected.size || ''}
            </button>
          </div>
        </div>

        {busy && (
          <div className="drive-busy"><Loader2 size={15} className="spin" /> {busy}</div>
        )}

        {connected && files.length === 0 && !busy && (
          <div className="drive-empty">
            <FileType2 size={32} strokeWidth={1.3} />
            <h2>No supported files in this folder</h2>
            <p>Try another folder, or add a PDF, text file or Google Doc to it.</p>
          </div>
        )}

        {files.length > 0 && (
          <div className="drive-file-list">
            {files.map((file) => {
              const inLibrary = knownIds.has(file.id);
              const linked = docs.find((d) => d.driveFileId === file.id);
              return (
                <label key={file.id} className={`drive-file-row ${selected.has(file.id) ? 'selected' : ''}`}>
                  <input
                    type="checkbox"
                    checked={selected.has(file.id)}
                    onChange={() => toggle(file.id)}
                  />
                  <span className={`drive-file-icon kind-${file.kind}`}>
                    <FileText size={17} />
                  </span>
                  <span className="drive-file-name">
                    <strong>{file.name}</strong>
                    <small>
                      {file.kind === 'gdoc' ? 'Google Doc' : file.kind.toUpperCase()}
                      {file.size ? ` · ${formatBytes(file.size)}` : ''}
                      {file.modifiedTime ? ` · ${formatDate(new Date(file.modifiedTime).getTime())}` : ''}
                    </small>
                  </span>
                  {linked ? (
                    <button
                      className="drive-linked"
                      onClick={(e) => { e.preventDefault(); onOpenDoc(linked.id); }}
                      title="Open in library"
                    >
                      In library · open
                    </button>
                  ) : (
                    <span className="drive-new">New</span>
                  )}
                </label>
              );
            })}
          </div>
        )}

        {!connected && (
          <div className="drive-how">
            <h2>How it works</h2>
            <div className="drive-how-grid">
              <div><span>1</span><strong>Connect</strong><p>Sign in with the Google account that owns the folder.</p></div>
              <div><span>2</span><strong>Choose a folder</strong><p>Pick any folder from the Google Picker dialog.</p></div>
              <div><span>3</span><strong>Import</strong><p>Select the files you want and they appear in your Folio library.</p></div>
            </div>
          </div>
        )}

        <div className="drive-footnote">
          <Trash2 size={13} />
          <span>Imports copy files into Folio's local storage. Notes and highlights stay on this device; no changes are written back to Drive.</span>
          {unsupportedCount > 0 && <span>{unsupportedCount} skipped</span>}
        </div>
      </div>
    </div>
  );
}
