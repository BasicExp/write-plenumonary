# You Are Write

*by [Plenumonary Studios](https://plenumonary.com)*

**No subscription, just writing.**

You Are Write is a distraction-free, local-first writing app that stores your manuscripts as plain Markdown files inside a folder you own.

---

## Download

**[Download the Latest Release →](https://github.com/BasicExp/write-plenumonary/releases/latest)**

On the release page, use the **Downloads** table at the top to grab the installer for your system:

- **macOS** (Apple Silicon & Intel): `.dmg`
- **Windows** (`x64` or `arm64`): `-setup.exe`
- **Linux** (`amd64` or `aarch64`): `.AppImage`

*(The `.sig` files, `.app.tar.gz` archive, and `latest.json` in the Assets list are used automatically by the in-app updater and can be ignored.)*

---

## First-time install

Builds are not yet OS code-signed, so your computer may show a warning the first time you open You Are Write:

- **Windows:** Click **More info → Run anyway** on the SmartScreen prompt.
- **macOS:** After dragging to Applications, if blocked, go to **System Settings → Privacy & Security → Open Anyway**. If macOS says the app is "damaged", run `xattr -cr "/Applications/You Are Write.app"` in Terminal.
- **Linux:** Mark the `.AppImage` as executable (`chmod +x You.Are.Write_*.AppImage`) and run it.

---

## Build from source

If you prefer to build You Are Write yourself instead of using the prebuilt installers, install [Node.js 22+](https://nodejs.org/), [Rust](https://rustup.rs/), and [Tauri's system prerequisites](https://v2.tauri.app/start/prerequisites/), then run:

```bash
git clone https://github.com/BasicExp/write-plenumonary.git
cd write-plenumonary
npm ci
npm run tauri build
```

---

## Local development

```bash
npm run dev        # Web dev server (demo mode available)
npm run tauri dev  # Desktop app dev mode
npm test           # Run unit tests
```
