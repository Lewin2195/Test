# 📝 Notely

Eine schlanke Desktop-Notizen-App auf Basis von **Electron** – für Windows, macOS und Linux.

![Notely Icon](assets/icon.png)

## ✨ Funktionen

- **Notizen erstellen, bearbeiten und löschen** (Löschen mit Bestätigungs-Schritt)
- **Autosave** – jede Änderung wird automatisch und atomar auf der Festplatte gespeichert
- **Volltextsuche** über Titel und Inhalt (`Strg+F`)
- **Notizen anheften** 📌 – wichtige Notizen bleiben oben
- **Dark- & Light-Mode** 🌙 – folgt dem System oder wird manuell umgeschaltet
- **Export als Markdown** (`Strg+E`) über den nativen Speichern-Dialog
- **Wort- und Zeichenzähler** sowie Erstellt-/Bearbeitet-Zeitstempel
- **Deutsche Menüleiste** mit Tastaturkürzeln (`Strg+N`, `Strg+F`, `Strg+E`, …)
- **Sichere Architektur**: Context Isolation, Sandbox, kein Node im Renderer,
  Zugriff auf Dateisystem nur über eine schmale IPC-Brücke (`preload.js`)

## 🚀 Schnellstart

Voraussetzung: [Node.js](https://nodejs.org) (Version 18 oder neuer)

```bash
npm install     # lädt u. a. die Electron-Binärdatei herunter
npm start       # startet die App
```

Entwicklungsmodus mit geöffneten DevTools:

```bash
npm run dev
```

## 🧪 Tests

Ein Smoke-Test prüft die komplette UI-Logik (Erstellen, Tippen, Suchen,
Anheften, Löschen, Theme, Menü-Aktionen) ohne Electron – via jsdom:

```bash
npm install --no-save jsdom
npm test
```

## 📦 Installer / Pakete bauen

Die `package.json` enthält bereits eine fertige Konfiguration für
[electron-builder](https://www.electron.build):

```bash
npm install --save-dev electron-builder
npx electron-builder          # erzeugt Pakete für das aktuelle OS
npx electron-builder --win    # Windows (NSIS-Installer)
npx electron-builder --mac    # macOS
npx electron-builder --linux  # Linux (AppImage)
```

Die fertigen Pakete landen im Ordner `dist/`.

## 🗂️ Projektstruktur

```
├── assets/
│   └── icon.png            # App-Icon
├── src/
│   ├── main.js             # Hauptprozess: Fenster, Menü, Speicher, Export-Dialog
│   ├── preload.js          # Sichere IPC-Brücke (window.notesAPI)
│   └── renderer/
│       ├── index.html      # Oberfläche (deutsch)
│       ├── styles.css      # Design mit Light-/Dark-Thema
│       └── renderer.js     # UI-Logik: Liste, Editor, Autosave, Suche …
├── scripts/
│   └── smoke-test.js       # Headless-Test der UI-Logik (jsdom)
└── package.json
```

## 💾 Wo werden die Notizen gespeichert?

Alle Notizen liegen als `notes.json` im jeweiligen Benutzerdaten-Ordner:

| Betriebssystem | Pfad |
|----------------|------|
| Windows | `%APPDATA%/Notely/notes.json` |
| macOS | `~/Library/Application Support/Notely/notes.json` |
| Linux | `~/.config/Notely/notes.json` |

## ⌨️ Tastaturkürzel

| Kürzel | Aktion |
|--------|--------|
| `Strg/Cmd + N` | Neue Notiz |
| `Strg/Cmd + F` | Suche fokussieren |
| `Strg/Cmd + E` | Notiz exportieren |
| `Strg/Cmd + Umschalt + T` | Design wechseln |

## 📄 Lizenz

MIT – siehe [LICENSE](LICENSE).
