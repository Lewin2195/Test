const { app, BrowserWindow, Menu, ipcMain, dialog, nativeTheme } = require('electron');
const path = require('path');
const fs = require('fs');

let mainWindow = null;

/** Path to the JSON file that stores all notes (inside the OS-specific userData dir). */
const storeFile = () => path.join(app.getPath('userData'), 'notes.json');

/** Reads all notes from disk. Returns an empty array if none exist yet or the file is corrupt. */
async function readNotes() {
  try {
    const raw = await fs.promises.readFile(storeFile(), 'utf-8');
    const data = JSON.parse(raw);
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

/** Sanitizes an arbitrary value into a clean note object (or null if unusable). */
function sanitizeNote(value) {
  if (!value || typeof value !== 'object') return null;
  const now = Date.now();
  return {
    id: String(value.id || `n-${now}-${Math.random().toString(36).slice(2, 10)}`),
    title: typeof value.title === 'string' ? value.title.slice(0, 500) : '',
    content: typeof value.content === 'string' ? value.content : '',
    pinned: Boolean(value.pinned),
    createdAt: Number.isFinite(value.createdAt) ? value.createdAt : now,
    updatedAt: Number.isFinite(value.updatedAt) ? value.updatedAt : now,
  };
}

/** Atomically writes the notes array to disk (write to temp file, then rename). */
async function writeNotes(notes) {
  const clean = (Array.isArray(notes) ? notes : []).map(sanitizeNote).filter(Boolean);
  const tmp = storeFile() + '.tmp';
  await fs.promises.mkdir(path.dirname(storeFile()), { recursive: true });
  await fs.promises.writeFile(tmp, JSON.stringify(clean, null, 2), 'utf-8');
  await fs.promises.rename(tmp, storeFile());
  return clean.length;
}

function sendToRenderer(action) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('menu:action', action);
  }
}

function buildMenu() {
  const isMac = process.platform === 'darwin';

  const template = [
    ...(isMac ? [{ role: 'appMenu' }] : []),
    {
      label: 'Datei',
      submenu: [
        { label: 'Neue Notiz', accelerator: 'CmdOrCtrl+N', click: () => sendToRenderer('new-note') },
        { label: 'Notiz exportieren…', accelerator: 'CmdOrCtrl+E', click: () => sendToRenderer('export-note') },
        { type: 'separator' },
        isMac ? { role: 'close', label: 'Fenster schließen' } : { role: 'quit', label: 'Beenden' },
      ],
    },
    {
      label: 'Bearbeiten',
      submenu: [
        { role: 'undo', label: 'Rückgängig' },
        { role: 'redo', label: 'Wiederholen' },
        { type: 'separator' },
        { role: 'cut', label: 'Ausschneiden' },
        { role: 'copy', label: 'Kopieren' },
        { role: 'paste', label: 'Einfügen' },
        { role: 'selectAll', label: 'Alles auswählen' },
      ],
    },
    {
      label: 'Ansicht',
      submenu: [
        { label: 'Suche fokussieren', accelerator: 'CmdOrCtrl+F', click: () => sendToRenderer('focus-search') },
        { label: 'Design wechseln', accelerator: 'CmdOrCtrl+Shift+T', click: () => sendToRenderer('toggle-theme') },
        { type: 'separator' },
        { role: 'reload', label: 'Neu laden' },
        { role: 'toggleDevTools', label: 'Entwicklertools umschalten' },
        { type: 'separator' },
        { role: 'resetZoom', label: 'Originalgröße' },
        { role: 'zoomIn', label: 'Vergrößern' },
        { role: 'zoomOut', label: 'Verkleinern' },
        { type: 'separator' },
        { role: 'togglefullscreen', label: 'Vollbild umschalten' },
      ],
    },
    {
      label: 'Fenster',
      submenu: [
        { role: 'minimize', label: 'Minimieren' },
        ...(isMac ? [{ role: 'zoom', label: 'Zoomen' }] : [{ role: 'close', label: 'Schließen' }]),
      ],
    },
  ];

  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 940,
    minHeight: 600,
    show: false,
    title: 'Notely',
    icon: path.join(__dirname, '..', 'assets', 'icon.png'),
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#101216' : '#f6f7f9',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: true,
    },
  });

  mainWindow.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  mainWindow.once('ready-to-show', () => mainWindow.show());

  if (process.argv.includes('--devtools')) {
    mainWindow.webContents.openDevTools({ mode: 'detach' });
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

// ----------------------------- IPC handlers -----------------------------

ipcMain.handle('notes:load', async () => {
  const notes = await readNotes();
  return notes.map(sanitizeNote).filter(Boolean);
});

ipcMain.handle('notes:save', async (_event, notes) => {
  const count = await writeNotes(notes);
  return { ok: true, count };
});

ipcMain.handle('notes:export', async (_event, note) => {
  if (!note || typeof note.content !== 'string') return { canceled: true };

  const safeTitle =
    String(note.title || 'notiz')
      .trim()
      .replace(/[\\/:*?"<>|]/g, '-')
      .slice(0, 60) || 'notiz';

  const win = BrowserWindow.getFocusedWindow() || mainWindow;
  const { canceled, filePath } = await dialog.showSaveDialog(win, {
    title: 'Notiz exportieren',
    defaultPath: path.join(app.getPath('documents'), `${safeTitle}.md`),
    filters: [
      { name: 'Markdown', extensions: ['md'] },
      { name: 'Textdatei', extensions: ['txt'] },
      { name: 'Alle Dateien', extensions: ['*'] },
    ],
  });

  if (canceled || !filePath) return { canceled: true };

  const header = note.title ? `# ${note.title}\n\n` : '';
  await fs.promises.writeFile(filePath, header + note.content, 'utf-8');
  return { canceled: false, filePath };
});

// --------------------------- App lifecycle -----------------------------

app.whenReady().then(() => {
  buildMenu();
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
