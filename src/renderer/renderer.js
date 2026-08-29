(() => {
  'use strict';

  // ------------------------------- DOM refs -------------------------------

  const $ = (sel) => document.querySelector(sel);

  const els = {
    list: $('#notesList'),
    search: $('#searchInput'),
    newBtn: $('#newNoteBtn'),
    emptyNewBtn: $('#emptyNewBtn'),
    themeBtn: $('#themeToggle'),
    count: $('#notesCount'),
    empty: $('#emptyState'),
    editor: $('#editorPane'),
    title: $('#titleInput'),
    content: $('#contentInput'),
    saveStatus: $('#saveStatus'),
    pinBtn: $('#pinBtn'),
    exportBtn: $('#exportBtn'),
    deleteBtn: $('#deleteBtn'),
    meta: $('#metaInfo'),
    words: $('#wordCount'),
  };

  // ------------------------------- State ----------------------------------

  let notes = [];
  let selectedId = null;
  let searchQuery = '';
  let saveTimer = null;
  let deleteArmed = false;
  let deleteTimer = null;

  // ------------------------------ Helpers ---------------------------------

  const uid = () =>
    globalThis.crypto && typeof globalThis.crypto.randomUUID === 'function'
      ? globalThis.crypto.randomUUID()
      : 'n-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);

  const fmtDateTime = new Intl.DateTimeFormat('de-DE', { dateStyle: 'medium', timeStyle: 'short' });
  const rtf = new Intl.RelativeTimeFormat('de-DE', { numeric: 'auto' });

  /** Formats a timestamp as German relative time ("vor 5 Minuten", "gestern", …). */
  function relTime(ts) {
    const diff = ts - Date.now();
    const abs = Math.abs(diff);
    if (abs < 45_000) return 'gerade eben';
    if (abs < 3_600_000) return rtf.format(Math.round(diff / 60_000), 'minute');
    if (abs < 86_400_000) return rtf.format(Math.round(diff / 3_600_000), 'hour');
    if (abs < 7 * 86_400_000) return rtf.format(Math.round(diff / 86_400_000), 'day');
    return fmtDateTime.format(ts);
  }

  const selected = () => notes.find((n) => n.id === selectedId) || null;

  function wordCount(text) {
    const m = text.trim().match(/\S+/g);
    return m ? m.length : 0;
  }

  function excerpt(text) {
    const s = text.replace(/\s+/g, ' ').trim();
    if (!s) return 'Keine Inhalte';
    return s.length > 90 ? s.slice(0, 90) + '…' : s;
  }

  // ------------------------------- Theme ----------------------------------

  function applyTheme(theme) {
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem('notely-theme', theme);
    } catch {
      /* storage unavailable – ignore */
    }
    els.themeBtn.textContent = theme === 'dark' ? '☀️' : '🌙';
    els.themeBtn.title = theme === 'dark' ? 'Helles Design' : 'Dunkles Design';
  }

  function toggleTheme() {
    applyTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');
  }

  function initTheme() {
    let theme = null;
    try {
      theme = localStorage.getItem('notely-theme');
    } catch {
      /* ignore */
    }
    if (theme !== 'dark' && theme !== 'light') {
      const prefersDark =
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-color-scheme: dark)').matches;
      theme = prefersDark ? 'dark' : 'light';
    }
    applyTheme(theme);
  }

  // --------------------------- Persistence --------------------------------

  function setStatus(state) {
    const labels = {
      saved: 'Gespeichert ✓',
      saving: 'Speichern …',
      error: '⚠ Fehler beim Speichern',
    };
    els.saveStatus.textContent = labels[state] || '';
    els.saveStatus.dataset.state = state;
  }

  async function persist() {
    setStatus('saving');
    try {
      await window.notesAPI.save(notes);
      setStatus('saved');
    } catch (err) {
      console.error('Speichern fehlgeschlagen:', err);
      setStatus('error');
    }
  }

  /** Debounced save – typing feels instant, disk writes stay rare. */
  function schedulePersist() {
    setStatus('saving');
    clearTimeout(saveTimer);
    saveTimer = setTimeout(persist, 500);
  }

  // ----------------------------- Rendering --------------------------------

  /** Notes matching the current search, pinned first, newest changes first. */
  function visibleNotes() {
    const q = searchQuery.trim().toLowerCase();
    const list = !q
      ? notes.slice()
      : notes.filter(
          (n) => n.title.toLowerCase().includes(q) || n.content.toLowerCase().includes(q)
        );
    list.sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAt - a.updatedAt);
    return list;
  }

  function renderItem(note) {
    const li = document.createElement('li');
    li.className = 'note-item';
    if (note.id === selectedId) li.classList.add('active');
    li.dataset.id = note.id;

    const top = document.createElement('div');
    top.className = 'note-item-top';

    const title = document.createElement('span');
    title.className = 'note-item-title';
    title.textContent = note.title.trim() || 'Ohne Titel';
    top.appendChild(title);

    if (note.pinned) {
      const pin = document.createElement('span');
      pin.className = 'note-pin';
      pin.textContent = '📌';
      top.appendChild(pin);
    }

    const ex = document.createElement('p');
    ex.className = 'note-item-excerpt';
    ex.textContent = excerpt(note.content);

    const time = document.createElement('span');
    time.className = 'note-item-time';
    time.textContent = relTime(note.updatedAt);

    li.append(top, ex, time);
    li.addEventListener('click', () => selectNote(note.id));
    return li;
  }

  /** Updates a single sidebar entry in place (called while typing). */
  function updateListItem(note) {
    const li = Array.from(els.list.children).find((el) => el.dataset.id === note.id);
    if (!li) return;
    const titleEl = li.querySelector('.note-item-title');
    if (titleEl) titleEl.textContent = note.title.trim() || 'Ohne Titel';
    const exEl = li.querySelector('.note-item-excerpt');
    if (exEl) exEl.textContent = excerpt(note.content);
    const timeEl = li.querySelector('.note-item-time');
    if (timeEl) timeEl.textContent = relTime(note.updatedAt);
  }

  function updateFooter(note) {
    const w = wordCount(note.content);
    els.words.textContent = `${w} ${w === 1 ? 'Wort' : 'Wörter'} · ${note.content.length} Zeichen`;
    els.meta.textContent = `Erstellt: ${fmtDateTime.format(note.createdAt)} · Zuletzt bearbeitet: ${relTime(note.updatedAt)}`;
  }

  function renderEditor() {
    const note = selected();
    els.empty.classList.toggle('hidden', !!note);
    els.editor.classList.toggle('hidden', !note);
    if (!note) return;

    // Only touch the inputs when values actually differ (keeps caret stable).
    if (els.title.value !== note.title) els.title.value = note.title;
    if (els.content.value !== note.content) els.content.value = note.content;

    els.pinBtn.classList.toggle('active', note.pinned);
    els.pinBtn.textContent = note.pinned ? '📌 Angeheftet' : '📌 Anheften';
    updateFooter(note);
    disarmDelete();
  }

  function renderList() {
    const list = visibleNotes();
    els.list.textContent = '';
    for (const note of list) els.list.appendChild(renderItem(note));

    if (list.length === 0) {
      const li = document.createElement('li');
      li.className = 'list-empty';
      li.textContent = searchQuery.trim() ? 'Keine Treffer.' : 'Noch keine Notizen.';
      els.list.appendChild(li);
    }

    els.count.textContent = notes.length === 1 ? '1 Notiz' : `${notes.length} Notizen`;
    renderEditor();
  }

  // ------------------------------ Actions ---------------------------------

  function selectNote(id) {
    if (selectedId === id) return;
    selectedId = id;
    renderList();
  }

  function createNote() {
    const now = Date.now();
    const note = { id: uid(), title: '', content: '', pinned: false, createdAt: now, updatedAt: now };
    notes.unshift(note);
    selectedId = note.id;
    searchQuery = '';
    els.search.value = '';
    renderList();
    els.title.focus();
    schedulePersist();
  }

  function armDelete() {
    deleteArmed = true;
    els.deleteBtn.classList.add('confirm');
    els.deleteBtn.textContent = 'Wirklich löschen?';
    clearTimeout(deleteTimer);
    deleteTimer = setTimeout(disarmDelete, 3000);
  }

  function disarmDelete() {
    deleteArmed = false;
    clearTimeout(deleteTimer);
    els.deleteBtn.classList.remove('confirm');
    els.deleteBtn.textContent = '🗑 Löschen';
  }

  /** Two-step delete: first click asks for confirmation, second click deletes. */
  async function deleteSelected() {
    const note = selected();
    if (!note) return;
    if (!deleteArmed) {
      armDelete();
      return;
    }
    disarmDelete();
    notes = notes.filter((n) => n.id !== note.id);
    const remaining = visibleNotes();
    selectedId = remaining.length ? remaining[0].id : null;
    renderList();
    await persist();
  }

  function togglePin() {
    const note = selected();
    if (!note) return;
    note.pinned = !note.pinned;
    note.updatedAt = Date.now();
    renderList();
    schedulePersist();
  }

  async function exportSelected() {
    const note = selected();
    if (!note) return;
    try {
      const res = await window.notesAPI.exportNote({ title: note.title, content: note.content });
      if (res && !res.canceled && res.filePath) {
        els.saveStatus.textContent = 'Exportiert ✓';
        els.saveStatus.dataset.state = 'saved';
        setTimeout(() => setStatus('saved'), 2500);
      }
    } catch (err) {
      console.error('Export fehlgeschlagen:', err);
      setStatus('error');
    }
  }

  // ------------------------------ Events ----------------------------------

  els.newBtn.addEventListener('click', createNote);
  els.emptyNewBtn.addEventListener('click', createNote);
  els.themeBtn.addEventListener('click', toggleTheme);
  els.pinBtn.addEventListener('click', togglePin);
  els.deleteBtn.addEventListener('click', deleteSelected);
  els.exportBtn.addEventListener('click', exportSelected);

  els.search.addEventListener('input', () => {
    searchQuery = els.search.value;
    renderList();
  });

  els.title.addEventListener('input', () => {
    const note = selected();
    if (!note) return;
    note.title = els.title.value;
    note.updatedAt = Date.now();
    updateListItem(note);
    schedulePersist();
  });

  els.content.addEventListener('input', () => {
    const note = selected();
    if (!note) return;
    note.content = els.content.value;
    note.updatedAt = Date.now();
    updateListItem(note);
    updateFooter(note);
    schedulePersist();
  });

  // Menu actions sent from the main process (menu bar accelerators)
  if (window.notesAPI && typeof window.notesAPI.onMenuAction === 'function') {
    window.notesAPI.onMenuAction((action) => {
      switch (action) {
        case 'new-note':
          createNote();
          break;
        case 'export-note':
          exportSelected();
          break;
        case 'toggle-theme':
          toggleTheme();
          break;
        case 'focus-search':
          els.search.focus();
          els.search.select();
          break;
      }
    });
  }

  // -------------------------------- Init -----------------------------------

  async function init() {
    initTheme();
    try {
      const loaded = await window.notesAPI.load();
      if (Array.isArray(loaded)) {
        const now = Date.now();
        notes = loaded
          .filter((n) => n && typeof n === 'object')
          .map((n) => ({
            id: String(n.id || uid()),
            title: typeof n.title === 'string' ? n.title : '',
            content: typeof n.content === 'string' ? n.content : '',
            pinned: Boolean(n.pinned),
            createdAt: Number.isFinite(n.createdAt) ? n.createdAt : now,
            updatedAt: Number.isFinite(n.updatedAt) ? n.updatedAt : now,
          }));
      }
    } catch (err) {
      console.error('Laden fehlgeschlagen:', err);
    }

    const list = visibleNotes();
    selectedId = list.length ? list[0].id : null;
    renderList();
    setStatus('saved');
  }

  init();
})();
