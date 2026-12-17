import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const context = vm.createContext({ URL, console });
vm.runInContext(
  readFileSync(new URL("../validators.js", import.meta.url), "utf8"),
  context,
);

const {
  collectExportProblems,
  isCurseForgeUrl,
  isModrinthUrl,
  validateManifestServers,
  validateNewsFeed,
  reorderList,
} = context;

function exportProblems(sample) {
  return Array.from(collectExportProblems(sample.catalog, sample.manifests));
}

function pack(overrides = {}) {
  const build = {
    id: "main",
    name: "Основная сборка",
    version: "1.0.0",
    minecraft_version: "1.20.1",
    loader: { type: "forge", version: "47.4.29" },
    manifest_url: "https://raw.githubusercontent.com/d31v0r/A-Project-Distribution/main/manifests/main.json",
    recommended: true,
    ...overrides.build,
  };
  const file = {
    path: "mods/foo.jar",
    url: "https://cdn.modrinth.com/data/abc/versions/def/foo.jar",
    sha256: "pending",
    ...overrides.file,
  };
  return {
    catalog: { schema_version: 2, builds: [build, ...(overrides.extraBuilds || [])] },
    manifests: {
      [build.id]: { files: overrides.files || [file] },
      ...overrides.extraManifests,
    },
  };
}

test("curseforge downloads are forgecdn only", () => {
  assert.equal(isCurseForgeUrl("https://edge.forgecdn.net/files/1/2/foo.jar"), true);
  assert.equal(isCurseForgeUrl("https://mediafilez.forgecdn.net/files/1/2/foo.jar"), true);
  assert.equal(isCurseForgeUrl("https://media.forgecdn.net/files/1/2/foo.jar"), true);
  assert.equal(isCurseForgeUrl("https://forgecdn.net/files/1/2/foo.jar"), true);
  assert.equal(isCurseForgeUrl("https://www.curseforge.com/minecraft/mc-mods/jei"), false);
  assert.equal(isCurseForgeUrl("https://curseforge.com/minecraft/mc-mods/jei/files/1"), false);
  assert.equal(isCurseForgeUrl("https://edge.forgecdn.net.evil.com/foo.jar"), false);
  assert.equal(isModrinthUrl("https://cdn.modrinth.com/data/abc/versions/def/foo.jar"), true);
  assert.equal(isModrinthUrl("https://cdn.modrinth.com/data/abc/versions/def/foo.jar".replace("cdn.", "api.")), true);
  assert.equal(isModrinthUrl("https://www.curseforge.com/minecraft/mc-mods/jei"), false);
});

test("export accepts one recommended cdn draft", () => {
  assert.deepEqual(exportProblems(pack()), []);
});

test("manifest servers validate name address port and duplicates", () => {
  assert.equal(validateManifestServers([]).length, 0);
  assert.equal(
    validateManifestServers([
      { name: "A-Project", address: "play.example.com", port: 25565 },
      { name: "Tech", address: "tech.example.com", port: 25566 },
    ]).length,
    0,
  );
  assert.ok(
    Array.from(validateManifestServers([{ name: "", address: "play.example.com", port: 25565 }]))
      .some((line) => line.includes("имя")),
  );
  assert.ok(
    Array.from(validateManifestServers([{ name: "A", address: "bad host", port: 25565 }]))
      .some((line) => line.includes("адрес")),
  );
  assert.ok(
    Array.from(validateManifestServers([{ name: "A", address: "play.example.com", port: 0 }]))
      .some((line) => line.includes("порт")),
  );
  assert.ok(
    Array.from(validateManifestServers([
      { name: "A-Project", address: "a.example.com", port: 25565 },
      { name: "a-project", address: "b.example.com", port: 25565 },
    ])).some((line) => line.includes("Повтор")),
  );

  const withServers = pack();
  withServers.manifests.main.servers = [
    { name: "A-Project", address: "play.example.com", port: 25565 },
  ];
  assert.equal(exportProblems(withServers).length, 0);

  withServers.manifests.main.servers = [
    { name: "A-Project", address: "bad host", port: 25565 },
  ];
  assert.ok(exportProblems(withServers).some((line) => line.includes("адрес")));
});

test("admin UI wires server presets into manifests", () => {
  const source = readFileSync(new URL("../app.js", import.meta.url), "utf8");
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  assert.match(html, /id="btn-add-server"/);
  assert.match(html, /id="server-cards"/);
  assert.match(source, /function addServer\b/);
  assert.match(source, /function renderServers\b/);
  assert.match(source, /servers:\s*\[\]/);
  assert.match(source, /normalizeManifestServers/);
  assert.match(source, /btn-add-server/);
});

test("news feed validation matches launcher limits", () => {
  assert.equal(validateNewsFeed({
    schema_version: 1,
    source: "Discord",
    items: [{
      id: "welcome",
      title: "Hello",
      body: "Body text",
      author: "A-Project",
      published_at: "2026-12-17T12:00:00Z",
      url: null,
    }],
  }).length, 0);

  assert.ok(
    Array.from(validateNewsFeed({
      schema_version: 1,
      source: "Discord",
      items: [{
        id: "welcome",
        title: "",
        body: "Body",
        author: "A-Project",
        published_at: "2026-12-17T12:00:00Z",
      }],
    })).some((line) => line.includes("заголовок")),
  );

  assert.ok(
    Array.from(validateNewsFeed({
      schema_version: 1,
      source: "Discord",
      items: [{
        id: "welcome",
        title: "Hi",
        body: "Body",
        author: "A-Project",
        published_at: "2026-12-17T12:00:00Z",
        url: "http://example.com",
      }],
    })).some((line) => line.includes("HTTPS")),
  );

  const withNews = pack();
  withNews.manifests.main.servers = [];
  assert.equal(
    collectExportProblems(withNews.catalog, withNews.manifests, {
      schema_version: 1,
      source: "Discord",
      items: [{
        id: "welcome",
        title: "Hi",
        body: "Body",
        author: "A-Project",
        published_at: "2026-12-17T12:00:00Z",
        url: null,
      }],
    }).length,
    0,
  );
});

test("admin UI wires news feed editor and pack export", () => {
  const source = readFileSync(new URL("../app.js", import.meta.url), "utf8");
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  assert.match(html, /id="btn-add-news"/);
  assert.match(html, /id="news-cards"/);
  assert.match(html, /id="news-preview-list"/);
  assert.match(html, /data-main-tab="builds"/);
  assert.match(html, /data-main-tab="news"/);
  assert.match(html, /data-main-tab="settings"/);
  assert.match(html, /data-build-tab="mods"/);
  assert.match(html, /data-build-tab="servers"/);
  assert.match(source, /function addNewsItem\b/);
  assert.match(source, /function renderNews\b/);
  assert.match(source, /function renderNewsPreview\b/);
  assert.match(source, /function moveNewsItem\b/);
  assert.match(source, /function setMainTab\b/);
  assert.match(source, /function setBuildTab\b/);
  assert.match(source, /news-drag-handle/);
  assert.match(source, /Сейчас/);
  assert.match(source, /Открыть в Discord/);
  assert.match(source, /pack\/news\/index\.json/);
  assert.match(source, /Copied news\/index\.json from pack/);
  assert.match(source, /shouldExportNews/);
  assert.doesNotMatch(source, /const MAX_NEWS_ITEMS/);
  assert.match(source, /function withCacheBust\b/);
  assert.match(source, /clearDraftStorage/);
  assert.match(source, /purgeLegacyDrafts/);
  assert.match(source, /a-project-admin-draft-v6/);
  assert.match(source, /void importFromRemote\(\)/);
  assert.match(source, /_ts/);
  assert.doesNotMatch(source, /FETCH_CACHE_HEADERS/);
  assert.doesNotMatch(source, /headers:\s*FETCH_CACHE_HEADERS/);
  assert.doesNotMatch(source, /["']Cache-Control["']\s*:/);
});

test("admin assets are cache-busted in index.html", () => {
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  assert.match(html, /styles\.css\?v=/);
  assert.match(html, /validators\.js\?v=/);
  assert.match(html, /app\.js\?v=/);
  assert.match(html, /Cache-Control/i);
});

test("news list reorder keeps relative order", () => {
  assert.deepEqual(reorderList(["a", "b", "c"], 0, 2), ["b", "c", "a"]);
  assert.deepEqual(reorderList(["a", "b", "c"], 2, 0), ["c", "a", "b"]);
  assert.deepEqual(reorderList(["a", "b", "c"], 1, 1), ["a", "b", "c"]);
});

test("version, id, and a single recommended flag", () => {
  const badVersion = pack({ build: { version: "1.0.0 beta" } });
  assert.ok(exportProblems(badVersion).some((line) => line.includes("Некорректная версия")));

  const beta = pack({ build: { version: "1.0.0-beta2" } });
  assert.deepEqual(exportProblems(beta), []);

  const longVersion = pack({ build: { version: "1".repeat(33) } });
  assert.ok(exportProblems(longVersion).some((line) => line.includes("Некорректная версия")));

  const badMc = pack({ build: { minecraft_version: "1.20.1a" } });
  assert.ok(exportProblems(badMc).some((line) => line.includes("Minecraft")));

  const badId = pack({ build: { id: "main build" } });
  assert.ok(exportProblems(badId).some((line) => line.includes("Странный ID")));

  const longId = pack({ build: { id: "a".repeat(49) } });
  assert.ok(exportProblems(longId).some((line) => line.includes("Странный ID")));

  const second = {
    id: "build2",
    name: "Вторая",
    version: "1.0.0",
    minecraft_version: "1.20.1",
    loader: { type: "forge", version: "47.4.29" },
    manifest_url: "https://raw.githubusercontent.com/d31v0r/A-Project-Distribution/main/manifests/build2.json",
    recommended: true,
  };
  const doubled = pack({
    extraBuilds: [second],
    extraManifests: {
      build2: {
        files: [{
          path: "mods/bar.jar",
          url: "https://edge.forgecdn.net/files/1/2/bar.jar",
          sha256: "pending",
        }],
      },
    },
  });
  assert.ok(exportProblems(doubled).some((line) => line.includes("рекомендован")));

  doubled.catalog.builds[1].recommended = false;
  assert.deepEqual(exportProblems(doubled), []);
});

test("https rejects loopback and userinfo; pending sha is cdn-only", () => {
  const localhost = pack({
    file: {
      url: "https://localhost/mods/foo.jar",
      sha256: "a".repeat(64),
    },
  });
  assert.ok(exportProblems(localhost).some((line) => line.includes("локальный адрес")));

  const loopback = pack({
    file: {
      url: "https://127.0.0.1/mods/foo.jar",
      sha256: "a".repeat(64),
    },
  });
  assert.ok(exportProblems(loopback).some((line) => line.includes("локальный адрес")));

  const ipv6 = pack({
    file: {
      url: "https://[::1]/mods/foo.jar",
      sha256: "a".repeat(64),
    },
  });
  assert.ok(exportProblems(ipv6).some((line) => line.includes("локальный адрес")));

  const userinfo = pack({
    file: {
      url: "https://user:pass@cdn.modrinth.com/data/abc/versions/def/foo.jar",
      sha256: "pending",
    },
  });
  assert.ok(exportProblems(userinfo).some((line) => line.includes("логином")));

  const page = pack({
    file: {
      url: "https://www.curseforge.com/minecraft/mc-mods/jei",
      sha256: "pending",
    },
  });
  assert.ok(exportProblems(page).some((line) => line.includes("SHA-256")));

  const localPending = pack({
    file: {
      url: "https://github.com/d31v0r/A-Project-Distribution/releases/download/main-1.0.0/foo.jar",
      sha256: "pending",
    },
  });
  assert.ok(exportProblems(localPending).some((line) => line.includes("SHA-256")));

  const localHashed = pack({
    file: {
      url: "https://github.com/d31v0r/A-Project-Distribution/releases/download/main-1.0.0/foo.jar",
      sha256: "ab".repeat(32),
    },
  });
  assert.deepEqual(exportProblems(localHashed), []);

  const forge = pack({
    file: {
      url: "https://edge.forgecdn.net/files/9/8/foo.jar",
      sha256: "pending",
    },
  });
  assert.deepEqual(exportProblems(forge), []);
});

test("publish script drops stale manifests and ignores curseforge pages", () => {
  const source = readFileSync(new URL("../app.js", import.meta.url), "utf8");
  const validators = readFileSync(new URL("../validators.js", import.meta.url), "utf8");
  const pruneAt = source.indexOf("Removing stale manifest");
  const signAt = source.indexOf("Signing with bundled signer");
  assert.ok(pruneAt > 0 && signAt > pruneAt);
  assert.match(source, /\$hostName -eq "forgecdn\.net"/);
  assert.match(source, /staleManifestPaths/);
  assert.match(source, /news\/index\.json/);
  assert.match(source, /\[guid\]::NewGuid\(\)\.ToString\("N"\)/);
  assert.doesNotMatch(source, /OutFile \$tmp[\s\S]{0,80}GetFileName\(\$file\.path\)/);
  assert.doesNotMatch(source, /www\.curseforge\.com/);
  assert.match(source, /packedNews/);
  assert.match(validators, /forgecdn\.net/);
  assert.doesNotMatch(validators, /curseforge\.com/);
});

test("signing key paths use Path.Combine under UserProfile .aproject", () => {
  const source = readFileSync(new URL("../app.js", import.meta.url), "utf8");
  const keyBlockStart = source.indexOf("$AprojectDir = [IO.Path]::Combine");
  const keyBlockEnd = source.indexOf("$GhOwner =", keyBlockStart);
  assert.ok(keyBlockStart > 0 && keyBlockEnd > keyBlockStart);
  const keyBlock = source.slice(keyBlockStart, keyBlockEnd);
  assert.match(keyBlock, /GetFolderPath\('UserProfile'\)/);
  assert.match(keyBlock, /\[IO\.Path\]::Combine\(\$AprojectDir, 'distribution-ed25519\.private'\)/);
  assert.match(keyBlock, /\[IO\.Path\]::Combine\(\$AprojectDir, 'distribution-ed25519\.public'\)/);
  assert.doesNotMatch(keyBlock, /Join-Path \$HOME/);
  assert.doesNotMatch(keyBlock, /\$HOME\.aproject/);
});

test("cdn temp download avoids powershell wildcard filenames", () => {
  const source = readFileSync(new URL("../app.js", import.meta.url), "utf8");
  const cdnBlockStart = source.indexOf('Write-Info ("CDN hash: {0}" -f $file.path)');
  const cdnBlockEnd = source.indexOf('"      continue"', cdnBlockStart);
  assert.ok(cdnBlockStart > 0 && cdnBlockEnd > cdnBlockStart);
  const cdnBlock = source.slice(cdnBlockStart, cdnBlockEnd);
  assert.match(cdnBlock, /NewGuid/);
  assert.match(cdnBlock, /OutFile \$tmp/);
  assert.match(cdnBlock, /Test-Path -LiteralPath \$tmp/);
  assert.doesNotMatch(cdnBlock, /GetFileName\(\$file\.path\)/);
});
