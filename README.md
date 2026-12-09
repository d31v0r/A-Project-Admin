# A-Project Admin

Static browser editor for A-Project game builds. Search Modrinth, drop optional local configs, download a **publish pack**, run one PowerShell script.

The site **never publishes** to GitHub. There is no backend and no token in the page.

**License:** [MIT](LICENSE)  
**Live:** [codexdev.ru/A-Project-Admin](https://codexdev.ru/A-Project-Admin/) · [GitHub Pages](https://d31v0r.github.io/A-Project-Admin/)  
**Writes into:** [A-Project-Distribution](https://github.com/d31v0r/A-Project-Distribution)  
**Consumed by:** [A-Project-Launcher](https://github.com/d31v0r/A-Project-Launcher)

## Simple workflow

1. Open the site → **1. Load current** (optional).
2. Create/select a build (Minecraft + loader matter for Modrinth filters).
3. Search Modrinth → **Add**. JAR stays on Modrinth CDN; Admin only stores the URL.
4. Optionally drop local configs / custom JARs (those go to GitHub Releases).
5. **2. Download publish pack**.
6. Unzip and run **`publish.cmd`** (double-click or from a terminal). Do **not** run bare `.\publish.ps1` — Windows ExecutionPolicy blocks it. The `.cmd` wrapper starts PowerShell with `-ExecutionPolicy Bypass` for this run only (does not change system policy).

```bat
.\publish.cmd
```

Defaults assume:

```text
D:\Github\A-Project-Distribution
D:\Github\A-Project-Launcher
```

Override if needed:

```bat
.\publish.cmd -DistributionPath D:\Github\A-Project-Distribution -LauncherPath D:\Github\A-Project-Launcher
```

Dry-run commit without push:

```bat
.\publish.cmd -SkipPush
```

### What `publish.ps1` does (via `publish.cmd`)

1. Reads `pack/catalog` + `pack/manifests` + `pack/sources.json`.
2. For each Modrinth CDN URL: downloads the JAR once, writes **SHA-256** into the manifest (launcher still requires sha256; Modrinth API only exposes sha1/sha512).
3. For local assets under `upload-to-release/<tag>/`: creates/uploads a GitHub Release via `gh`, sets Release URLs + hashes.
4. Copies final JSON into the Distribution clone.
5. Runs `tools/sign-distribution.ps1` from the Launcher clone.
6. `git add` of specific JSON/`.sig` paths → commit → `git push` (unless `-SkipPush`).

Requirements: Windows PowerShell 5.1+ (or pwsh), `git`, local Distribution + Launcher clones with the Distribution signing key already set up. `gh` is required **only** if the pack contains local (non-Modrinth) assets.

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

Modrinth JARs are **not** packed into the ZIP.

## Modrinth notes

- Search facets use the build’s Minecraft version and loader (`forge` / `neoforge` / `fabric`).
- Dependencies are **not** auto-resolved — add each required mod yourself.
- Manifest `url` points at `cdn.modrinth.com`; players download from Modrinth through the signed manifest.

## Catalog export

Catalog is always `schema_version: 2` with:

```json
"loader": { "type": "forge", "version": "47.4.29" }
```

## Hosting

Pure static files. Host on GitHub Pages / any static host. JSZip from jsDelivr.

## License

MIT — see [LICENSE](LICENSE). Copyright (c) 2026 codexdev.ru.
