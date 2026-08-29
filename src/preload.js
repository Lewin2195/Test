const { contextBridge, ipcRenderer } = require('electron');

/**
 * Safe bridge between the sandboxed renderer (UI) and the main process
 * (file system, dialogs). The renderer only sees `window.notesAPI`.
 */
contextBridge.exposeInMainWorld('notesAPI', {
  /** Loads all notes from disk. */
  load: () => ipcRenderer.invoke('notes:load'),

  /** Persists the complete notes array. */
  save: (notes) => ipcRenderer.invoke('notes:save', notes),

  /** Opens a save dialog and exports a single note as Markdown/text. */
  exportNote: (note) => ipcRenderer.invoke('notes:export', note),

  /**
   * Subscribes to menu actions sent by the main process
   * (e.g. "new-note", "export-note", "focus-search", "toggle-theme").
   * Returns an unsubscribe function.
   */
  onMenuAction: (callback) => {
    const handler = (_event, action) => callback(action);
    ipcRenderer.on('menu:action', handler);
    return () => ipcRenderer.removeListener('menu:action', handler);
  },
});
