# Research: Restricting Minecraft Join to a Specific Custom Launcher

**Date:** 2026-12-11  
**Goal:** Catalogue **existing** mods/plugins/launchers that can restrict (or approximate restricting) server join to a specific custom launcher (Forge pack via Tauri/Electron), for Forge / Paper / Spigot / Velocity stacks.  
**Scope:** Primary sources preferred (GitHub, Modrinth, SpigotMC, official docs). Theory alone is insufficient; each concrete product is listed with how it works and security notes.

---

## Executive verdict

**There is no drop-in product that means “only my custom Tauri/Electron Forge launcher may join.”**

What exists instead:

| Approach | Binds to *one* custom launcher? | Typical stack |
| --- | --- | --- |
| Client brand whitelist/blacklist | No — any client can spoof brand | Paper / Spigot plugins |
| Required-mod / modlist handshake | No — binds to *having mod X / pack Y* | Forge/Fabric/NeoForge mods |
| Commercial launcher server APIs (Lunar Apollo, Feather Server API) | No — unlock features for *their* clients; do not force “only us” | Paper / Velocity plugins |
| ModSeeker + Hidder launcher whitelist | Partial — whitelist of **known** launchers (Prism, SKLauncher, …); custom Tauri = `unknown` unless you fork Hidder | Fabric client + Paper |
| LimboAuth + ClientMod + launcher-issued token | Closest ready pattern for *custom launchers* | Velocity + Fabric/Forge client mod |
| Custom crypto handshake (Sigil, BakeryAuth, rverify-style) | Yes, if *you* provision tokens/certs via your launcher | Forge/NeoForge client+server mods |

**Practical answer for a custom Tauri Forge launcher + Paper/Forge server:** you must ship a **custom client mod** (or fork an existing handshake mod) plus a **server plugin/mod**, and have the **launcher inject secrets** (token/cert/env). Closest ready-made templates: LimboAuth-ClientMod token injection, Sigil certificates, BakeryAuth challenge reports, Mod Access Control / Modwhitelist for pack lock (not launcher lock).

---

## 1. Client brand / brand plugins

### Protocol background

After join, client and server exchange a `minecraft:brand` plugin-channel payload (legacy: `MC|Brand`). Vanilla sends `"vanilla"`; Forge commonly sends `"forge"`; Fabric `"fabric"`; many PvP clients send a custom string (e.g. Lunar). The brand is **self-reported** and **not authenticated**. Spec/history: [wiki.vg Plugin channels — `minecraft:brand`](https://wiki.vg/Plugin_channels) (also mirrored in community docs). Launchers alone cannot change brand without modifying the client/mod ([CmlLib.Core issue #45](https://github.com/CmlLib/CmlLib.Core/issues/45)). Spoof mods exist (e.g. [brandpacket on CurseForge](https://www.curseforge.com/minecraft/mc-mods/brandpacket)).

**Bypass difficulty:** trivial for anyone who can install a mod or edit client code.

---

### BrandBlocker

| Field | Value |
| --- | --- |
| **Link** | [SpigotMC resource](https://www.spigotmc.org/resources/brandblocker.94346/) · [GitHub](https://github.com/VictorGamer15/BrandBlocker) |
| **Platform** | Spigot / Paper plugin |
| **How it works** | Reads the client brand from the brand plugin message. Config `mode: blacklist` or `whitelist` against `blocked-brands` (prefix matching; e.g. `lunarclient` matches Lunar build suffixes). Optional Geyser support. Bypass permission `brandblocker.bypass`. |
| **Security** | **Trivial spoof** — brand is client-controlled. Author notes Fabric/Forge brands do not identify individual Fabric mods ([discussion](https://www.spigotmc.org/threads/brandblocker.516404/)). |
| **Binds to one launcher?** | No — only to a brand string anyone can set. |
| **Versions** | Native listing 1.21; history covers 1.8–1.21 era (author: channel unchanged ⇒ keeps working). |
| **Maintenance** | Last update **2025-11-16** (v1.9) on SpigotMC. |

---

### BrandBlock (Fabric server-side)

| Field | Value |
| --- | --- |
| **Link** | [GitHub Londiuh/BrandBlock](https://github.com/Londiuh/BrandBlock) · [Modrinth](https://modrinth.com/mod/brandblock) |
| **Platform** | Fabric (server) / Quilt |
| **How it works** | On configuration-phase brand payload, kicks if brand is in `blockedBrands`. README states this **can be easily bypassed** and clients may omit the packet. |
| **Security** | **Trivial spoof** (author-acknowledged). |
| **Binds to one launcher?** | No. |
| **Versions** | Modrinth lists builds for 1.20.5–1.21.1 (e.g. `1.4.0+1.20.5`). |
| **Maintenance** | Modrinth “Updated 2 years ago” relative to page snapshot; GitHub default branch `1.20.5`. |

---

### ClientBrand

| Field | Value |
| --- | --- |
| **Link** | [Modrinth](https://modrinth.com/plugin/client-brand) · [Hangar](https://hangar.papermc.io/Atomatrix/ClientBrand) · [SpigotMC](https://www.spigotmc.org/resources/clientbrand.126933/) |
| **Platform** | Paper / Purpur / Spigot |
| **How it works** | Detects reported brand; whitelist/blacklist with `**` wildcards; PlaceholderAPI; join alerts. **Disclaimer on the project page:** cannot know true client — only what the client claims; hacked clients often report `vanilla`/`forge`. |
| **Security** | **Trivial spoof**. |
| **Binds to one launcher?** | No. |
| **Versions** | Spigot lists 1.20.6 / 1.21; Modrinth lists broad 1.21.x / “26.x” Paper lines. |
| **Maintenance** | Modrinth showed “Updated 17 months ago” on fetch; treat as lightly maintained vs BrandBlocker. |

---

### ClientChecker

| Field | Value |
| --- | --- |
| **Link** | [SpigotMC ClientChecker](https://www.spigotmc.org/resources/clientchecker.97008/) |
| **Platform** | Spigot / Paper |
| **How it works** | Matches brands and optional **plugin messaging channels** (e.g. Lunar `lunarclient:pm`, Forge `FML`). Can run commands/permissions on join/leave. Version info via ViaVersion / ProtocolLib / ProtocolSupport. |
| **Security** | Brand: **trivial spoof**. Channel presence: **medium for casuals** (must register correct channels); still spoofable by custom clients ([same class of limitation as AntiSpoof](https://github.com/GigaZelensky/AntiSpoof)). |
| **Binds to one launcher?** | No — detects known clients / channels. |
| **Versions** | Listed 1.8–1.21. |
| **Maintenance** | Spigot resource active historically; verify latest jar on page before use. |

---

### AntiSpoof

| Field | Value |
| --- | --- |
| **Link** | [GitHub GigaZelensky/AntiSpoof](https://github.com/GigaZelensky/AntiSpoof) |
| **Platform** | Spigot / Paper (1.8.9–1.21.5 listed; README emphasizes 1.20.4+) |
| **How it works** | Brand filtering + plugin-channel monitoring; flags “vanilla” brand with non-vanilla channels; Geyser/Bedrock pretenders; optional ViaVersion. README explicitly: sophisticated clients can spoof brand+channels. |
| **Security** | **Medium for casuals** / trivial for determined custom clients. |
| **Binds to one launcher?** | No. |
| **Versions** | See README requirements (Java 21+, Spigot/Paper). |
| **Maintenance** | Active GitHub project as of research date; confirm releases on repo. |

---

### ClientDetectorPlus

| Field | Value |
| --- | --- |
| **Link** | [SpigotMC ClientDetectorPlus](https://www.spigotmc.org/resources/clientdetectorplus-26-x-x-support.90375/) |
| **Platform** | Spigot / Paper / Folia (PacketEvents required) |
| **How it works** | Intercepts plugin-message / brand-like payloads via PacketEvents; punish/manage clients; ViaVersion-compatible; Geyser support. Author states spoofed packets cannot be stopped. |
| **Security** | **Trivial–medium** depending on detection depth; not cryptographic. |
| **Binds to one launcher?** | No. |
| **Versions** | Listed from 1.16 through 1.21 / 26.1. |
| **Maintenance** | Resource advertises 26.x support — check latest release on SpigotMC. |

---

### ViaVersion (related, not a brand lock)

| Field | Value |
| --- | --- |
| **Link** | [ViaVersion wiki — Basic API](https://github.com/ViaVersion/ViaVersion/wiki/Basic+API+usage) · [ViaAPI Javadoc](https://jd.viaversion.com/com/viaversion/viaversion/api/ViaAPI.html) |
| **Platform** | Proxy / backend plugin |
| **How it works** | Exposes **protocol version**, not brand. Used by ClientDetection-style plugins for version display. |
| **Security** | N/A for launcher lock. |
| **Binds to one launcher?** | No. |

---

### ModChecker + ClientChecker (combo resource)

| Field | Value |
| --- | --- |
| **Link** | [SpigotMC ModChecker + ClientChecker](https://www.spigotmc.org/resources/modchecker-clientchecker.137938/) |
| **Platform** | Spigot / Paper / Purpur |
| **How it works** | Resource description: client brand via `minecraft:brand`; marketed with mod checking for 1.21 / 26.x. Treat as brand+mod tooling; verify implementation in jar/docs before trusting “mod check” claims. |
| **Security** | Brand path: **trivial spoof**. |
| **Binds to one launcher?** | No. |

---

## 2. Mod list / required mods (Forge handshake, Fabric, Hidder/ModSeeker, “ServerCore-like”)

### Forge handshake (built-in)

| Field | Value |
| --- | --- |
| **Link** | [wiki.vg Minecraft Forge Handshake](https://wiki.vg/Minecraft_Forge_Handshake) · Forge issue declining optional disable: [MinecraftForge#9512](https://github.com/MinecraftForge/MinecraftForge/issues/9512) · modern `FORGE` host token notes in [minekube/gate](https://github.com/minekube/gate/blob/v0.83.4/pkg/edition/java/forge/modernforge/modern.go) |
| **Platform** | Forge / NeoForge client ↔ Forge server |
| **How it works** | During login, Forge exchanges ModList (and related registry handshake). Server rejects incompatible mod sets. Marker tokens (`FML` / `FML2` / `FML3` / `FORGE`) appear in handshake hostname. |
| **Security** | **Medium for casuals** on matched Forge↔Forge; clients can lie about mod lists with enough effort; modern networking made **server-only** verification unreliable (see Modwhitelist README). Does **not** identify launcher. |
| **Binds to one launcher?** | No — binds to Forge + compatible mods. |
| **Note** | Paper (Bukkit) does **not** run the Forge ModList handshake; a Paper backend alone cannot enforce Forge modlists without a client reporting mod. |

---

### Mod Access Control

| Field | Value |
| --- | --- |
| **Link** | [CurseForge — Mod Access Control](https://www.curseforge.com/minecraft/mc-mods/mod-access-control) |
| **Platform** | Forge / Fabric / NeoForge (client **and** server; `requireClientMod` default true) |
| **How it works** | Two-stage handshake: loader exchange at login, full mod-list before world entry, periodic re-check. Policies: whitelist / blacklist / switch; required modes presence / version_range / strict. `/mac` admin commands, dry-run, audit logs. |
| **Security** | **Medium–hard for casuals** (needs companion client mod + signed protocol of that mod). Determined clients can still forge reports if they reverse the protocol (same honesty problem as all client-side attestations). |
| **Binds to one launcher?** | No — binds to allowed/required **mods**. Can require your secret companion mod as a weak “launcher marker” if only your launcher ships it. |
| **Versions** | CurseForge lists 1.21.x through **26.3** (files dated ~2026-09/10). |
| **Maintenance** | Last update **2026-10-01** on CurseForge snapshot. |

---

### Mods Whitelist (Modwhitelist)

| Field | Value |
| --- | --- |
| **Link** | [CurseForge](https://www.curseforge.com/minecraft/mc-mods/mod-whitelist-forgeneoforge) · [GitHub kferrano/modwhitelist](https://github.com/kferrano/modwhitelist) |
| **Platform** | Forge / NeoForge — **server + lightweight client verification mod** |
| **How it works** | Explicitly: modern networking broke reliable server-only checks. Uses multi-file config (`both_side_required`, `client_required`, `client_optional`, `server_only`, `deny`), optional SHA-256 file integrity, collect mode from a trusted reference client, strict mode. |
| **Security** | **Medium–hard for casuals** with hash mode; still client-attestation based. |
| **Binds to one launcher?** | No — binds to modpack/file set. Ideal for “must use our distributed pack,” not “must use our .exe.” |
| **Versions** | README notes 1.21.1-2.0.0+ feature set; check CurseForge files for your MC version. |
| **Maintenance** | Active CurseForge/GitHub project; confirm latest for your loader. |

---

### RequiredMods (Fabric)

| Field | Value |
| --- | --- |
| **Link** | [Modrinth RequiredMods](https://modrinth.com/mod/requiredmods) |
| **Platform** | Fabric client + server |
| **How it works** | ALLOW / DENY / STRICT modes; optional pack version file notify; can kick without companion mod (`kickWithoutMod`). |
| **Security** | **Medium for casuals** (requires companion); spoofable by custom Fabric client. |
| **Binds to one launcher?** | No. |
| **Versions** | Modrinth: 1.21.1, 1.21.11, 26.1.2, 26.2, 26.3. |
| **Maintenance** | “Updated 4 days ago” on Modrinth fetch — actively maintained. |

---

### ModSeeker + Hidder (mod list + launcher labels)

Covered in depth in §3; also belongs here as the most complete **ready-made** “report mods + launcher” stack. **Fabric client only**, Paper plugin. Not Forge.

---

### ServerCore (clarification)

| Field | Value |
| --- | --- |
| **Link** | [Modrinth ServerCore](https://modrinth.com/mod/servercore) · [CurseForge](https://www.curseforge.com/minecraft/mc-mods/servercore) |
| **Platform** | Fabric / NeoForge (Forge lagged) |
| **How it works** | **Server performance optimization** (entity/chunk/spawn tuning). **Not** a modlist or launcher gate. |
| **Relevance** | Name collision only — do not use for join restriction. |

---

### Simple Voice Chat `force_voice_chat` (related pattern)

| Field | Value |
| --- | --- |
| **Link** | [Server config — `force_voice_chat`](https://modrepo.de/minecraft/voicechat/wiki/server_config) |
| **Platform** | Fabric/Forge/NeoForge mod or Paper plugin + matching client mod |
| **How it works** | Optional kick if voice-chat mod missing after timeout — example of “require companion mod,” not launcher lock. |
| **Security** | **Medium for casuals** (must install that mod). |
| **Binds to one launcher?** | No. |

---

## 3. Challenge-response / crypto handshake mods

### ModSeeker (Paper) + Hidder (Fabric)

| Field | Value |
| --- | --- |
| **Link** | [ModSeeker Modrinth](https://modrinth.com/plugin/modseeker) · [GitHub RAFIN-G/ModSeeker](https://github.com/RAFIN-G/ModSeeker) · [Hidder Modrinth](https://modrinth.com/mod/hidder) · [GitHub RAFIN-G/Hidder](https://github.com/RAFIN-G/Hidder) |
| **Platform** | Paper/Purpur plugin + **Fabric** client mod (Windows x64; native `hidder_vault`-style DLL) |
| **How it works** | Layered verification: (1) cryptographic challenge — client signs with native module; (2) launcher detection via OS APIs, whitelist in `client-list.yml` (Prism, MultiMC, CurseForge, Modrinth App, ATLauncher, GDLauncher, Technic, FTB, Lunar, Badlion, Feather, LabyMod, TLauncher, SKLauncher, Pojav); (3) encrypted mod list (RSA/AES + session HMAC). Custom builds: ModSeeker ships `Tools/StartCustomBuild.ps1` to generate **pairing keys** so only your Hidder build talks to your plugin ([Hidder README](https://raw.githubusercontent.com/RAFIN-G/Hidder/main/README.md)). |
| **Security** | **Hard for casuals** (native crypto + custom keypair if rebuilt). Still not TPM-level; a reverse-engineered / patched Hidder can lie about launcher/mods. Custom Tauri launchers are typically **`unknown`**, not a first-class whitelist entry unless you extend native detection. |
| **Binds to one launcher?** | **Known public launchers only** out of the box. Custom launcher: fork Hidder detection **or** rely on “must have our signed Hidder” (binds to mod, not `.exe`). |
| **Versions** | Paper 1.21.4–1.21.11 / 26.x; Hidder Fabric for matching MC lines; Java 21 / 25. |
| **Maintenance** | Modrinth ModSeeker “Updated 6 weeks ago”; Hidder “Updated 4 weeks ago” on fetch — actively maintained. |

---

### Sigil

| Field | Value |
| --- | --- |
| **Link** | [GitHub griffinpuc/sigil](https://github.com/griffinpuc/sigil) |
| **Platform** | Forge **1.20.1** client+server security mod |
| **How it works** | Server-signed player certificates (Ed25519); ONLINE_UUID or OFFLINE_KEYPAIR modes; challenge–response `protocolVersion \|\| serverFingerprint \|\| challenge`; trust pinning; revocation; admin provisioning of issue bundles. Disconnects if handshake fails. |
| **Security** | **Hard for casuals** if certificates are provisioned only via your launcher/ops process. Compromised client can still extract keys from disk unless hardware-backed (not claimed). |
| **Binds to one launcher?** | **Can**, if only your launcher installs/refreshes certificates into the per-server credential folder. The mod itself authenticates **certs**, not the launcher binary. |
| **Versions** | Explicitly **1.20.1 Forge only** per project description. |
| **Maintenance** | Niche/small project — verify commit activity before adopting. |

---

### BakeryAuth

| Field | Value |
| --- | --- |
| **Link** | [GitHub EyeCrasher07/BakeryAuth](https://github.com/EyeCrasher07/BakeryAuth) |
| **Platform** | NeoForge private-server security mod (client+server); Discord linking |
| **How it works** | In-server limbo; mandatory client report bound to one-time challenge; Discord login approval; manual mod/resource-pack review. README states: modified clients can still lie; **true binding needs trusted launcher or external attestation**. |
| **Security** | **Medium–hard for casuals**; honest about limits. |
| **Binds to one launcher?** | Designed to pair with a trusted distribution path; not a public “Tauri plugin.” |
| **Versions** | See repo for NeoForge/MC targets. |
| **Maintenance** | Niche; check GitHub activity. |

---

### ModSync (Paper + Fabric)

| Field | Value |
| --- | --- |
| **Link** | [GitHub dark-yoddha/ModSync-Server](https://github.com/dark-yoddha/ModSync-Server) (listed as ModSync) |
| **Platform** | Spigot/Paper plugin + Fabric client mod |
| **How it works** | SHA-512 challenge-response with server pepper + challenge UUID; required/banned mods; optional HWID-style linking. |
| **Security** | **Medium–hard for casuals**. |
| **Binds to one launcher?** | No — companion mod + optional HWID. |
| **Maintenance** | Verify repo status before production use. |

---

### R-Launcher `rverify` (Electron + NeoForge)

| Field | Value |
| --- | --- |
| **Link** | [GitHub R0319/r-launcher](https://github.com/R0319/r-launcher) |
| **Platform** | Electron launcher + Fastify backend + NeoForge **1.21.1** verification mod (`verification-mod` / rverify) |
| **How it works** | Launcher syncs modpack; server-side mod compares client mod list + SHA-256 to server manifest; mismatch ⇒ reject. End-to-end pattern closest to “custom launcher distributing a pack.” |
| **Security** | **Medium–hard for casuals** (hash allowlist). Does not cryptographically prove the Electron app launched the game unless you add extra tokens. |
| **Binds to one launcher?** | Operationally yes (players use R-Launcher to get the pack); technically enforces **pack hashes**, not launcher identity. |
| **Versions** | NeoForge 1.21.1 in README. |
| **Maintenance** | Community project; Japanese README; confirm releases. |

---

## 4. Session token injection from launcher (LimboAuth-ClientMod style)

### LimboAuth + LimboAuth-ClientMod

| Field | Value |
| --- | --- |
| **Link** | [LimboAuth GitHub](https://github.com/Elytrium/LimboAuth) · [LimboAuth Modrinth](https://modrinth.com/plugin/limboauth) · [LimboAuth-ClientMod GitHub](https://github.com/Elytrium/LimboAuth-ClientMod) · [Elytrium wiki](https://wiki.elytrium.net/limboauth-clientmod/info) · release [1.1.14](https://github.com/Elytrium/LimboAuth/releases/tag/1.1.14) |
| **Platform** | **Velocity** proxy plugin (LimboAPI) + Architectury **Fabric/Forge** client mod |
| **How it works** | Proxy holds players in limbo for `/register`/`/login`. Optional mod: server signs a session token with `mod.verify-key` (SipHash over username+timestamp); client stores `.minecraft/config/limboauth.yml`. On join, client sends token; server verifies. **Custom launcher can pre-write the token.** Config: `mod.enabled`, `mod.login-only-by-mod` (forbid login without mod), `mod.verify-key` ([issue #104 config excerpt](https://github.com/Elytrium/LimboAuth/issues/104)). |
| **Security** | **Medium–hard for casuals** if `login-only-by-mod: true` and only your launcher knows `verify-key` / issues tokens. Anyone who extracts the key or steals a valid token can forge. Token expires on password change / ISSUEDTIME rules. |
| **Binds to one launcher?** | **Closest ready-made “custom launcher” hook** — binds to **token presence + client mod**, not to a specific `.exe`. If only your Tauri app can mint tokens (key stays server-side; launcher calls your API), this effectively gates launches. |
| **Versions** | LimboAuth: Velocity; Modrinth compatibility listing is coarse (1.7.2–1.19.3 style ranges — proxy plugins track protocol via LimboAPI). ClientMod Modrinth historically listed 1.14.4–1.19.x Fabric/Forge; **verify jars for your MC version** (project may lag newer versions). |
| **Maintenance** | Stable release **1.1.14 (2024-06-19)**; Modrinth “Updated ~20 months ago”; dev-builds exist on GitHub Releases. Still widely used on cracked/hybrid networks. |

**Implementation sketch for a custom launcher (from official pseudocode):**

1. Keep `verify-key` secret on your backend (same as LimboAuth config).  
2. On “Play,” after user auth, mint token: SipHash(key, lower(username) ‖ be64(timestamp_ms)), base64(timestamp ‖ hash).  
3. Write `config/limboauth.yml` in the instance directory before starting the game.  
4. Require LimboAuth-ClientMod in the pack; set `login-only-by-mod: true`.

---

## 5. Commercial / popular launchers — server-side “must use our launcher”?

| Launcher | Official server lock for “only us”? | What exists | Sources |
| --- | --- | --- | --- |
| **Lunar Client** | **No** | [Apollo](https://modrinth.com/plugin/lunar-client-apollo) unlocks Lunar-only features; `/lunarclient <player>` detects Lunar. Features do not apply to non-Lunar; **non-Lunar players can still join**. | [Apollo Modrinth](https://modrinth.com/plugin/lunar-client-apollo), [Apollo FAQ](https://lunarclient.dev/apollo/server-owners/faq), [commands](https://lunarclient.dev/apollo/server-owners/commands) |
| **Feather** | **No** | [Feather Server API](https://docs.feathermc.com/) + plugin: detect Feather via `PlayerHelloEvent`, control Feather mods/UI. Does not kick non-Feather by itself. | [docs.feathermc.com](https://docs.feathermc.com/) |
| **ClientLink** | **No** | Spigot plugin integrating Feather/Lunar/Animatium **features** (mod toggles, Discord RPC). Archived repo. Requires FeatherServerAPI. | [misieur/ClientLink](https://github.com/misieur/ClientLink) |
| **SKLauncher** | **No** | Launcher docs cover joining servers / mods; **no** official “SKLauncher-only” server plugin. Can appear in **ModSeeker** launcher whitelist via Hidder detection. | [SKlauncher docs](https://docs.skmedix.pl/faq/launcher-related), [ModSeeker client-list](https://modrinth.com/plugin/modseeker) |
| **TLauncher** | **No** | Same pattern: detectable by Hidder as a label; no official exclusive-server product found. | ModSeeker/Hidder launcher tables |
| **Prism / MultiMC / ATLauncher / GDLauncher / Technic / FTB / CurseForge App / Modrinth App** | **No** | Open launchers; no server plugin forcing “Prism only.” Hidder may label them for ModSeeker whitelist. | [Hidder / ModSeeker docs](https://modrinth.com/mod/hidder) |
| **Pojav** | **No** | Listed in Hidder detection table only. | Hidder Modrinth |

**Conclusion:** Popular launchers sell **integration APIs**, not **exclusive-join locks**. The only public stack that whitelists launchers by name is **ModSeeker+Hidder**, and it targets a fixed list of known apps — not arbitrary custom Tauri builds.

---

## 6. Offline-mode + custom auth proxies

### AuthMe Reloaded

| Field | Value |
| --- | --- |
| **Link** | [GitHub AuthMe/AuthMeReloaded](https://github.com/AuthMe/AuthMeReloaded) · [Proxy wiki](https://github.com/AuthMe/AuthMeReloaded/wiki/Proxy-Configuration) · [config docs](https://github.com/AuthMe/AuthMeReloaded/blob/master/docs/config.md) |
| **Platform** | Paper/Spigot (+ Velocity/Bungee companion plugins) |
| **How it works** | Offline-mode password auth (`/register`, `/login`), sessions, DB backends. Proxy shared secret for auto-login sync. **No built-in launcher token protocol.** |
| **Security** | Protects name theft on offline servers; **does not** prove launcher. Chat-command passwords on unencrypted offline connections are weak ([community writeup](https://renode.space/blog/minecraft-authme-login-plugin-offline-mode-setup)). |
| **Binds to one launcher?** | No — unless you build a custom bridge that auto-`/login`s only after your launcher API succeeds. |
| **Maintenance** | Long-lived project; check releases for your Paper version. |

---

### LimboAuth (Velocity offline/hybrid)

See §4. Best existing offline/hybrid proxy auth with **documented custom-launcher token injection**.

---

### Hybrid notes

- `online-mode=false` on Velocity/Paper accepts any client claiming a name; auth plugins restore a password/session layer.  
- Forcing a launcher still requires a **client-side channel** (mod) or **out-of-band token** into that channel. AuthMe alone is insufficient.

---

## 7. Tauri / Electron custom launchers distributing Forge packs

| Project | Stack | Join / pack enforcement | Link |
| --- | --- | --- | --- |
| **Corvus** | Tauri v2 + Leptos; Fabric/Forge/NeoForge/Quilt; remote manifests | Syncs instances from backend; **no** documented cryptographic join gate | [huskago/corvus](https://github.com/huskago/corvus) |
| **KB MC Launcher** | Tauri v2 + React; Forge/NeoForge/Fabric; SHA-256 content-addressed manifests | Strong **pack integrity at install**; join lock would still need a game mod | [JonayKB/KB_MC_LAUNCHER](https://github.com/JonayKB/KB_MC_LAUNCHER) |
| **R-Launcher** | Electron + NeoForge `rverify` | Manifest SHA-256 at join — best open **launcher+verify-mod** reference | [R0319/r-launcher](https://github.com/R0319/r-launcher) |
| **Moldavia VIP Launcher** | Electron; Forge/NeoForge/Fabric packs; bundled menu mods | Distribution + forced connect UX; not a universal auth product | [r6h46tgt7z-dev/moldavia-launcher](https://github.com/r6h46tgt7z-dev/moldavia-launcher) |

**Pattern that works for Tauri + Forge + Paper:**

1. **Launcher** (Tauri): install exact Forge pack; call your API; receive short-lived token/cert.  
2. **Client Forge mod**: on server connect, complete challenge-response or present token (LimboAuth-style, Sigil-style, or custom plugin channel).  
3. **Server**: Paper plugin **or** Forge/NeoForge mod validates; kick otherwise.  
4. Optional: **Modwhitelist / Mod Access Control** so even stolen tokens cannot use a modified pack easily.

Paper alone cannot see Forge modlists; either run a **modded proxy/backend** that speaks Forge handshake, or use a **client reporting mod** talking to a Paper plugin channel.

---

## Cross-cutting security model

```
Strength ladder (approximate)

Trivial:  minecraft:brand whitelist (BrandBlocker, ClientBrand, …)
          └─ spoof with brandpacket / mixin / custom client

Medium:   require companion mod + channel (SVC force, RequiredMods,
          channel checks in ClientChecker/AntiSpoof)
          └─ casuals blocked; custom client can fake presence

Hard*:    crypto challenge + native module / custom keypair
          (Hidder custom build, Sigil, BakeryAuth, LimboAuth tokens
           minted only by your backend)
          └─ still: player-controlled PC ⇒ secrets extractable;
             not equivalent to Secure Boot / Play Integrity
```

\*“Hard for casuals,” not “impossible for reverse engineers.”

---

## Direct answer to the product question

| Question | Answer |
| --- | --- |
| Is there a drop-in “only my custom launcher” product? | **No.** |
| Can commercial launchers force exclusive join? | **No** (Apollo/Feather enhance their users; they do not exclusive-lock). |
| Closest drop-in for *custom* launchers? | **LimboAuth + ClientMod + launcher-written token** (`login-only-by-mod`). |
| Closest drop-in for *known* public launchers? | **ModSeeker + Hidder** launcher whitelist (Fabric/Windows). |
| Closest drop-in for *Forge pack integrity*? | **Modwhitelist / Mod Access Control / rverify**. |
| Must you build custom pieces for Tauri+Forge+Paper? | **Yes** — at least: Forge client attestation mod + Paper/Velocity validator; preferably launcher-minted secrets. |

---

## Top 5 realistic options (Tauri Forge launcher + Paper/Forge server)

1. **Custom Forge client mod + Paper plugin (challenge-response or HMAC token)** — Launcher mints token via your API; mod sends on join; Paper kicks failures. Full control; Forge-native; required engineering. Inspired by LimboAuth token math and BakeryAuth challenge binding.

2. **LimboAuth (`login-only-by-mod`) + Architectury ClientMod + Tauri writes `limboauth.yml`** — Fastest existing auth+launcher pattern if you already use / can add **Velocity**. Confirm ClientMod builds for your MC version; otherwise reimplement the same channel on Forge.

3. **Mod Access Control or Modwhitelist on Forge (and matching client)** — Enforces your distributed pack (IDs/hashes). Combine with (1) or (2) so “correct pack + valid launcher token.” Does not alone prove Tauri.

4. **R-Launcher / rverify-style hash verification mod** — Open reference for Electron→NeoForge pack lock; port idea to Forge + your Tauri syncer. Strong pack lock, weak pure-launcher identity unless extended.

5. **ModSeeker+Hidder** — Only if you can accept **Fabric** clients (or dual stack). Best ready **launcher label** whitelist for Prism/SKLauncher/etc.; for custom Tauri either fork native detection or treat “signed Hidder only” as the gate. **Not ideal for Forge-primary packs.**

**Avoid as sole control:** BrandBlocker / ClientBrand / Apollo / Feather API / AuthMe-alone — none meaningfully bind to your Tauri binary.

---

## Source index (primary)

- Brand / protocol: [wiki.vg Plugin channels](https://wiki.vg/Plugin_channels), [BrandBlocker Spigot](https://www.spigotmc.org/resources/brandblocker.94346/), [BrandBlock GitHub](https://github.com/Londiuh/BrandBlock), [ClientBrand Modrinth](https://modrinth.com/plugin/client-brand), [AntiSpoof](https://github.com/GigaZelensky/AntiSpoof), [ClientDetectorPlus](https://www.spigotmc.org/resources/clientdetectorplus-26-x-x-support.90375/), [brandpacket](https://www.curseforge.com/minecraft/mc-mods/brandpacket), [CmlLib brand issue](https://github.com/CmlLib/CmlLib.Core/issues/45)
- Forge handshake: [wiki.vg Forge Handshake](https://wiki.vg/Minecraft_Forge_Handshake), [Forge#9512](https://github.com/MinecraftForge/MinecraftForge/issues/9512)
- Mod enforcement: [Mod Access Control](https://www.curseforge.com/minecraft/mc-mods/mod-access-control), [Modwhitelist CurseForge](https://www.curseforge.com/minecraft/mc-mods/mod-whitelist-forgeneoforge), [RequiredMods](https://modrinth.com/mod/requiredmods)
- Crypto / launcher detect: [ModSeeker](https://modrinth.com/plugin/modseeker), [Hidder](https://modrinth.com/mod/hidder), [Sigil](https://github.com/griffinpuc/sigil), [BakeryAuth](https://github.com/EyeCrasher07/BakeryAuth), [ModSync](https://github.com/dark-yoddha/ModSync-Server)
- Token / proxy auth: [LimboAuth](https://github.com/Elytrium/LimboAuth), [LimboAuth-ClientMod](https://github.com/Elytrium/LimboAuth-ClientMod), [Elytrium wiki](https://wiki.elytrium.net/limboauth-clientmod/info), [AuthMe](https://github.com/AuthMe/AuthMeReloaded)
- Commercial APIs: [Apollo](https://lunarclient.dev/apollo/server-owners/faq), [Feather Server API](https://docs.feathermc.com/), [ClientLink](https://github.com/misieur/ClientLink)
- Custom launchers: [Corvus](https://github.com/huskago/corvus), [KB MC Launcher](https://github.com/JonayKB/KB_MC_LAUNCHER), [R-Launcher](https://github.com/R0319/r-launcher), [Moldavia](https://github.com/r6h46tgt7z-dev/moldavia-launcher)
- Non-goals: [ServerCore](https://modrinth.com/mod/servercore) (optimization only)

---

*End of research note.*
