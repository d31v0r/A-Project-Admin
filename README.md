# A-Project Admin

Static browser editor for A-Project game builds. Open it, drop mods/configs, download a ZIP — then **you** upload the Release and push signed JSON.

The site **never publishes** to GitHub. There is no backend, no token, and no write API.

**License:** [MIT](LICENSE)  
**Live:** [codexdev.ru/A-Project-Admin](https://codexdev.ru/A-Project-Admin/) · [GitHub Pages](https://d31v0r.github.io/A-Project-Admin/)  
**Writes into:** [A-Project-Distribution](https://github.com/d31v0r/A-Project-Distribution)  
**Consumed by:** [A-Project-Launcher](https://github.com/d31v0r/A-Project-Launcher)

## Why this exists

Hand-editing catalog/manifest JSON and computing SHA-256 for every JAR is error-prone. Admin:

1. Loads the current public catalog + manifests from GitHub Raw (optional).
2. Lets you edit builds, loader metadata, and managed files.
3. Computes SHA-256 locally in the browser.
4. Builds Release asset URLs automatically.
5. Packs everything into a ZIP you download and finish offline.

## Workflow

1. Open the site.
2. Confirm **GitHub owner**, **Distribution repo**, and **branch** (defaults: `d31v0r` / `A-Project-Distribution` / `main`).
3. Click **1. Load current** to pull live catalog + manifests (or create a new build).
4. Select a build. Set name, short ID, version, Minecraft version, **loader type**, **loader version**, description, recommended flag.
5. Drag mods/configs into the drop zone (or pick files). Choose the target root (`mods`, `config`, …).
6. Click **2. Download pack**.

### What the ZIP contains

```text
a-project-pack-<timestamp>.zip
├── distribution/
│   ├── catalog/index.json          # schema_version 2
│   └── manifests/<id>.json
├── upload-to-release/
│   └── <id>-<version>/
│       └── <exact filenames to attach>
├── HOW-TO-UPLOAD.txt
└── КАК-ЗАЛИТЬ.txt
```

Manifest file URLs are already shaped as:

```text
https://github.com/<owner>/<repo>/releases/download/<id>-<version>/<filename>
```

### Finish offline

1. Create a GitHub Release in **A-Project-Distribution** whose **tag** equals the folder name under `upload-to-release/` (example: `main-1.0.5`).
2. Upload every file from that folder into the Release assets — keep filenames unchanged.
3. Copy `distribution/` into your local Distribution clone (overwrite the matching JSON).
4. Sign from the **launcher** repository:

```powershell
.\tools\sign-distribution.ps1 -DistributionPath D:\Github\A-Project-Distribution
```

5. Commit JSON + `.sig` together and push.
6. Refresh the launcher catalog and Play.

## Catalog export (schema v2)

Admin always exports catalog `schema_version: 2` with a loader object:

```json
{
  "schema_version": 2,
  "builds": [
    {
      "id": "main",
      "name": "Main build",
      "version": "1.0.5",
      "minecraft_version": "1.20.1",
      "loader": { "type": "forge", "version": "47.4.29" },
      "manifest_url": "https://raw.githubusercontent.com/.../manifests/main.json",
      "recommended": true
    }
  ]
}
```

Loader choices in the UI: **Forge**, **NeoForge**, **Fabric**.  
The launcher currently **installs Forge only**. NeoForge/Fabric can be described for future readiness; Play will refuse them until installers ship.

Legacy drafts or remote catalogs that still use `forge_version` are normalized to `loader` when loaded.

## Managed file roots

Same rules as the launcher:

| Root | Notes |
|---|---|
| `mods` | `.jar` only |
| `config` | any managed config files |
| `resourcepacks` | |
| `shaderpacks` | |
| `defaultconfigs` | |
| `scripts` | |

Hashes are computed in-browser. Blobs for packing stay in memory for the session (and draft metadata is stored in `localStorage`; file bytes are not persisted across reloads).

## Drafts

Editor state (owner/repo/branch, catalog, manifests, selected build) is saved under a localStorage key (`a-project-admin-draft-v3`). Older `draft-v2` payloads are still imported once and upgraded to schema v2.

## Hosting

Pure static files: `index.html`, `styles.css`, `app.js`, background asset.  
Host on GitHub Pages, Cloudflare Pages, or any static host — including the custom domain under codexdev.ru.

No build step. JSZip is loaded from jsDelivr CDN.

## Security notes

- The page has **no** credentials and cannot push to GitHub.
- Signing stays on the publisher machine with the Distribution private key.
- Treat downloaded packs as local artifacts: verify Release asset names/hashes before publishing if you edited them outside Admin.
- Do not paste Discord bot tokens, GitHub PATs, or Ed25519 private keys into this UI (there is nowhere to put them — keep it that way).

## Local preview

```powershell
cd D:\Github\A-Project-Admin
# any static server, e.g.:
npx --yes serve .
```

Or open `index.html` directly; some browsers restrict module/CDN behavior on `file://` — prefer a tiny local server if something fails to load.

## License

MIT — see [LICENSE](LICENSE). Copyright (c) 2026 codexdev.ru.
