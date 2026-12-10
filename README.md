# A-Project Admin

Static browser editor for A-Project game builds. Search **Modrinth** / **CurseForge**, drop optional local configs, download a **publish pack**, run one PowerShell script.

The site **never publishes** to GitHub. There is no backend. CurseForge API key stays in your browser `localStorage` only.

**License:** [MIT](LICENSE)  
**Live:** [codexdev.ru/A-Project-Admin](https://codexdev.ru/A-Project-Admin/) · [GitHub Pages](https://d31v0r.github.io/A-Project-Admin/)  
**Writes into:** [A-Project-Distribution](https://github.com/d31v0r/A-Project-Distribution)  
**Consumed by:** [A-Project-Launcher](https://github.com/d31v0r/A-Project-Launcher)

## Simple workflow

1. Open the site → **1. Load current** (optional).
2. Create/select a build (Minecraft + loader matter for Modrinth filters).
3. Paste CurseForge API key once (from [console.curseforge.com](https://console.curseforge.com/)) if you need CF search.
4. Search Modrinth or CurseForge → **Add**. JAR stays on that CDN; Admin only stores the URL.
5. Optionally drop local configs / custom JARs (those go to GitHub Releases).
6. **2. Download publish pack**.
7. Unzip and run **`publish.cmd`** from that folder. Everything happens **inside the pack folder** — no hunting for `D:\Github\...`.

```bat
.\publish.cmd
```

Then push yourself:

```bat
cd _repos\distribution
git push origin HEAD
```

### What `publish.ps1` does (via `publish.cmd`)

1. Uses bundled `tools/aproject-distribution-sign.exe` (or downloads it) — **no Rust**.
2. Clones only Distribution into `_repos\distribution` inside the pack folder.
3. Hashes Modrinth JARs, uploads local Release assets with `gh` if any.
4. Signs JSON with the bundled signer + key in `%USERPROFILE%\.aproject\`.
5. Creates a **local** commit. **Does not push** — the person runs `git push` themselves.

Requirements: Windows PowerShell 5.1+, `git`, signing key in `%USERPROFILE%\.aproject\`. `gh` only if the pack has local (non-CDN) assets. **Rust is not required.**

## Pack layout

```text
a-project-publish-<timestamp>.zip
├── publish.cmd                 # run this
├── publish.ps1
├── README.txt
├── pack/
│   ├── catalog/index.json
│   ├── manifests/<id>.json
│   └── sources.json
└── upload-to-release/          # only for local files
    └── <id>-<version>/
```

CDN JARs (Modrinth / CurseForge) are **not** packed into the ZIP.

## Modrinth / CurseForge notes

- Modrinth: text search filtered by the build’s Minecraft version and loader.
- CurseForge: many API keys cannot call `/mods/search`. Admin accepts **Project ID** or mod URL / slug, then loads files for the build’s MC + loader.
- Dependencies are **not** auto-resolved — add each required mod yourself.
- Manifest `url` points at `cdn.modrinth.com` or `*.forgecdn.net`; players download through the signed manifest.
- CurseForge Core key: [console.curseforge.com](https://console.curseforge.com/) → API Keys (`$2a$10$…`). Account **My API Tokens** (UUID) are for uploading your own mods only — they will not work here. Never commit the key.

## Catalog export

Catalog is always `schema_version: 2` with:

```json
"loader": { "type": "forge", "version": "47.4.29" }
```

## Hosting

Pure static files. Host on GitHub Pages / any static host. JSZip from jsDelivr.

## License

MIT — see [LICENSE](LICENSE). Copyright (c) 2026 codexdev.ru.
