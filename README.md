# A-Project Admin

Static browser editor for A-Project game builds. Search **Modrinth** / **CurseForge**, drop optional local configs, download a **publish pack**, run one PowerShell script.

The site **never publishes** to GitHub. There is no backend. CurseForge API key stays in your browser `localStorage` only.

**License:** [MIT](LICENSE)  
**Live:** [codexdev.ru/A-Project-Admin](https://codexdev.ru/A-Project-Admin/) · [GitHub Pages](https://d31v0r.github.io/A-Project-Admin/)  
**Writes into:** [A-Project-Distribution](https://github.com/d31v0r/A-Project-Distribution)  
**Consumed by:** [A-Project-Launcher](https://github.com/d31v0r/A-Project-Launcher)

## Simple workflow

1. Open the site → **Load** (optional). A missing sibling `.sig` is only a warning; the catalog still opens. Unsigned drafts in the browser are not blocked.
2. Create/select a build (Minecraft + loader matter for Modrinth filters).
3. Paste CurseForge API key once (from [console.curseforge.com](https://console.curseforge.com/)) if you need CF search.
4. Search Modrinth or CurseForge → **Add**. JAR stays on that CDN; Admin only stores the URL.
5. Optionally drop local configs / custom JARs (those go to GitHub Releases).
6. Optionally add **Servers** (name / address / port) — they land in the manifest and the launcher writes them into the player’s `servers.dat`.
7. Optionally edit **News** (id / title / body / author / date / link). **Load** pulls `news/index.json`; pack writes it only if the feed was loaded or edited.
8. **Download pack**.
9. Unzip and run **`publish.cmd`** from that folder. Everything happens **inside the pack folder** — no hunting for `D:\Github\...`.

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
3. Downloads Modrinth and `forgecdn.net` files to a GUID temp name (so JAR names with `[]` like `RELDA[1.20.1]+FORGE.jar` do not break PowerShell wildcards), writes SHA-256, and uploads local Release assets with `gh` if any.
4. Deletes `manifests/*.json` and the matching `.json.sig` from the Distribution clone when that manifest is not in this pack. `news/` and other files stay. Those deletions go into the publish commit.
5. Signs JSON with the bundled signer + key in `%USERPROFILE%\.aproject\`.
6. Creates a **local** commit. **Does not push** — the person runs `git push` themselves.

Requirements: Windows PowerShell 5.1+, `git`, signing key in `%USERPROFILE%\.aproject\` (exact folder: `C:\Users\<you>\.aproject\`, not `C:\Users\<you>.aproject\`). Files: `distribution-ed25519.private` + `distribution-ed25519.public`. `gh` only if the pack has local (non-CDN) assets. **Rust is not required.**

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
- Manifest `url` for a CDN file must be `cdn.modrinth.com` (or another `*.modrinth.com` host) or `forgecdn.net`, including subdomains such as `edge.forgecdn.net`. A `curseforge.com` page is HTML, not a mod file, and is not downloaded or hashed.
- CurseForge Core key: [console.curseforge.com](https://console.curseforge.com/) → API Keys (`$2a$10$…`). Account **My API Tokens** (UUID) are for uploading your own mods only — they will not work here. Never commit the key.

## Catalog export

Catalog is always `schema_version: 2` with:

```json
"loader": { "type": "forge", "version": "47.4.29" }
```

Build ids match `[A-Za-z0-9_-]{1,48}`. The first build you add defaults to `main`; later ones default to `build2`, `build3`, and so on. There is no required `technical` id. At most one build may have `recommended: true`.

**Download pack** checks the export. Editing a draft still saves. Pack `version` must match `[0-9A-Za-z.+-]{1,32}`. Minecraft and loader versions match `[0-9.+-]{1,32}` (digits, `.`, `+`, `-`), which is what the launcher accepts. HTTPS URLs cannot use `localhost`, `127.0.0.1`, `::1`, or a username/password. `sha256: "pending"` is allowed only for Modrinth and forgecdn URLs, because `publish.ps1` hashes those. A local file needs a 64-character lowercase SHA-256 before export.

## Hosting

Pure static files. Host on GitHub Pages / any static host. JSZip from jsDelivr.

## License

MIT — see [LICENSE](LICENSE). Copyright (c) 2026 codexdev.ru.
