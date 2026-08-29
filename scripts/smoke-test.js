/**
 * Smoke test for the Notely renderer – no Electron required.
 *
 * It loads src/renderer/index.html into jsdom, stubs the `notesAPI` bridge
 * (which Electron's preload script normally provides) and exercises the
 * main user flows: create, type, search, pin, delete, theme, menu actions.
 *
 * Usage:
 *   npm install --no-save jsdom
 *   npm test
 */

const path = require('node:path');
const assert = require('node:assert');

async function main() {
  let JSDOM, VirtualConsole;
  try {
    ({ JSDOM, VirtualConsole } = require('jsdom'));
  } catch {
    console.error('✖ jsdom fehlt. Bitte zuerst ausführen:  npm install --no-save jsdom');
    process.exit(1);
  }

  const persisted = [];
  let menuCallback = null;

  const virtualConsole = new VirtualConsole();
  // jsdom >= 30 calls it forwardTo, older versions sendTo
  const forward = virtualConsole.forwardTo || virtualConsole.sendTo;
  forward.call(virtualConsole, console);

  const indexPath = path.join(__dirname, '..', 'src', 'renderer', 'index.html');

  const dom = await JSDOM.fromFile(indexPath, {
    resources: 'usable',
    runScripts: 'dangerously',
    virtualConsole,
    beforeParse(window) {
      // Stub of the API that src/preload.js exposes in the real app.
      window.notesAPI = {
        load: async () => [],
        save: async (notes) => {
          persisted.length = 0;
          persisted.push(...JSON.parse(JSON.stringify(notes)));
          return { ok: true, count: notes.length };
        },
        exportNote: async () => ({ canceled: true }),
        onMenuAction: (cb) => {
          menuCallback = cb;
          return () => {};
        },
      };
    },
  });

  const { window } = dom;
  const { document } = window;
  const $ = (sel) => document.querySelector(sel);
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  const until = async (fn, what, timeout = 4000) => {
    const start = Date.now();
    while (!fn()) {
      if (Date.now() - start > timeout) throw new Error('Timeout beim Warten auf: ' + what);
      await wait(25);
    }
  };

  const type = (el, value) => {
    el.value = value;
    el.dispatchEvent(new window.Event('input', { bubbles: true }));
  };

  // --- 1. App boots into the empty state --------------------------------
  await until(
    () => $('#saveStatus').textContent === 'Gespeichert ✓',
    'Initialisierung abgeschlossen'
  );
  assert.ok(!$('#emptyState').classList.contains('hidden'), 'Empty State muss sichtbar sein');
  assert.ok($('#editorPane').classList.contains('hidden'), 'Editor muss verborgen sein');
  assert.strictEqual($('#notesCount').textContent, '0 Notizen');
  console.log('✓ Start: Empty State sichtbar, 0 Notizen');

  // --- 2. Create a note ---------------------------------------------------
  $('#newNoteBtn').click();
  assert.ok($('#emptyState').classList.contains('hidden'), 'Empty State muss weg sein');
  assert.ok(!$('#editorPane').classList.contains('hidden'), 'Editor muss sichtbar sein');
  assert.strictEqual(document.querySelectorAll('.note-item').length, 1);
  await until(() => persisted.length === 1, 'Notiz wurde persistiert');
  console.log('✓ Neue Notiz: Editor geöffnet, automatisch gespeichert');

  // --- 3. Type title & content (autosave + word count) --------------------
  type($('#titleInput'), 'Einkaufsliste');
  type($('#contentInput'), 'Milch\nEier\nBrot');
  assert.strictEqual($('.note-item-title').textContent, 'Einkaufsliste');
  assert.ok($('#wordCount').textContent.includes('3 Wörter'), 'Wortzähler: ' + $('#wordCount').textContent);
  await until(() => persisted[0] && persisted[0].content.includes('Milch'), 'Inhalt gespeichert');
  assert.strictEqual(persisted[0].title, 'Einkaufsliste');
  console.log('✓ Tippen: Titel/Inhalt übernommen, Autosave + Wortzähler OK');

  // --- 4. Pin note ---------------------------------------------------------
  $('#pinBtn').click();
  await until(() => persisted[0] && persisted[0].pinned === true, 'Notiz angeheftet');
  assert.ok(document.querySelector('.note-pin'), 'Pin-Symbol in der Liste');
  console.log('✓ Anheften funktioniert');

  // --- 5. Second note – pinned one stays on top ----------------------------
  $('#newNoteBtn').click();
  type($('#titleInput'), 'Zweite Notiz');
  await until(() => persisted.length === 2, 'Zweite Notiz persistiert');
  const firstItemTitle = document.querySelector('.note-item .note-item-title').textContent;
  assert.strictEqual(firstItemTitle, 'Einkaufsliste', 'Angeheftete Notiz muss oben stehen');
  console.log('✓ Sortierung: Angeheftete Notizen stehen oben');

  // --- 6. Search -----------------------------------------------------------
  type($('#searchInput'), 'gibtsnicht');
  assert.strictEqual($('.list-empty').textContent, 'Keine Treffer.');
  type($('#searchInput'), 'Milch');
  assert.strictEqual(document.querySelectorAll('.note-item').length, 1);
  assert.strictEqual($('.note-item-title').textContent, 'Einkaufsliste');
  type($('#searchInput'), '');
  assert.strictEqual(document.querySelectorAll('.note-item').length, 2);
  console.log('✓ Suche filtert Titel und Inhalt');

  // --- 7. Two-step delete ---------------------------------------------------
  document.querySelectorAll('.note-item')[0].click(); // select "Einkaufsliste"
  $('#deleteBtn').click();
  assert.strictEqual($('#deleteBtn').textContent, 'Wirklich löschen?', 'Löschen braucht Bestätigung');
  assert.strictEqual(document.querySelectorAll('.note-item').length, 2, 'Erster Klick darf nicht löschen');
  $('#deleteBtn').click();
  await until(() => persisted.length === 1, 'Notiz gelöscht und persistiert');
  assert.strictEqual($('#notesCount').textContent, '1 Notiz');
  console.log('✓ Löschen mit Bestätigung funktioniert');

  // --- 8. Theme toggle ------------------------------------------------------
  const before = document.documentElement.dataset.theme;
  $('#themeToggle').click();
  const after = document.documentElement.dataset.theme;
  assert.notStrictEqual(before, after, 'Theme muss wechseln');
  assert.ok(['light', 'dark'].includes(after));
  console.log(`✓ Design-Wechsel funktioniert (${before} → ${after})`);

  // --- 9. Menu actions from the main process --------------------------------
  assert.strictEqual(typeof menuCallback, 'function', 'Menü-Callback registriert');
  menuCallback('new-note');
  assert.strictEqual(document.querySelectorAll('.note-item').length, 2);
  menuCallback('focus-search');
  assert.strictEqual(document.activeElement, $('#searchInput'), 'Suche fokussiert');
  menuCallback('toggle-theme');
  menuCallback('export-note'); // stubbed as "canceled" – must not throw
  console.log('✓ Menü-Aktionen (Neu, Suche, Theme, Export) funktionieren');

  window.close();
  console.log('\nAlle Smoke-Tests bestanden. ✔');
}

main().catch((err) => {
  console.error('\n✖ Smoke-Test fehlgeschlagen:');
  console.error(err);
  process.exit(1);
});
