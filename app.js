const DRAFT_KEY = "a-project-admin-draft-v5";
const DRAFT_KEYS_LEGACY = [
  "a-project-admin-draft-v4",
  "a-project-admin-draft-v3",
  "a-project-admin-draft-v2",
];
const CF_KEY_STORAGE = "a-project-admin-cf-api-key";
const KNOWN_LOADERS = ["forge", "neoforge", "fabric"];
const MODRINTH_API = "https://api.modrinth.com/v2";
const CURSEFORGE_API = "https://api.curseforge.com/v1";
const CURSEFORGE_GAME_ID = 432;
const CURSEFORGE_LOADERS = { forge: 1, fabric: 4, quilt: 5, neoforge: 6 };
const PENDING_SHA = "pending";
const FETCH_CACHE_HEADERS = {
  "Cache-Control": "no-cache, no-store, must-revalidate",
  Pragma: "no-cache",
};

const state = {
  catalog: emptyCatalog(),
  manifests: Object.create(null),
  selectedId: "",
  blobs: Object.create(null),
  sources: Object.create(null),
  news: emptyNewsFeed(),
  newsDirty: false,
};

const $ = (id) => {
  const node = document.getElementById(id);
  if (!node) throw new Error(`Нет #${id}`);
  return node;
};

let toastTimer = 0;
let modrinthHits = [];
let curseforgeHits = [];
let activeMainTab = "builds";
let activeBuildTab = "info";

function emptyCatalog() {
  return { schema_version: 2, builds: [] };
}

function emptyNewsFeed() {
  return {
    schema_version: 1,
    source: "Discord",
    items: [],
  };
}

function emptyNewsItem() {
  const stamp = new Date().toISOString();
  return {
    id: `news-${stamp.slice(0, 10).replace(/-/g, "")}-${Math.random().toString(36).slice(2, 7)}`,
    title: "",
    body: "",
    author: "A-Project",
    published_at: stamp,
    url: "",
  };
}

function normalizeNewsFeed(raw) {
  const feed = raw && typeof raw === "object" ? raw : emptyNewsFeed();
  const items = Array.isArray(feed.items) ? feed.items : [];
  return {
    schema_version: 1,
    source: String(feed.source || "Discord").trim() || "Discord",
    items: items.map((entry) => ({
      id: String(entry?.id || "").trim(),
      title: String(entry?.title || "").trim(),
      body: String(entry?.body || "").trim(),
      author: String(entry?.author || "").trim(),
      published_at: String(entry?.published_at || "").trim() || new Date().toISOString(),
      url: String(entry?.url || "").trim(),
    })),
  };
}

function draftNewsForExport() {
  const feed = normalizeNewsFeed(state.news);
  return {
    schema_version: 1,
    source: feed.source,
    items: feed.items.map((entry) => ({
      id: entry.id,
      title: entry.title,
      body: entry.body,
      author: entry.author,
      published_at: entry.published_at,
      url: entry.url ? entry.url : null,
    })),
  };
}

function shouldExportNews() {
  return state.newsDirty || state.news.items.length > 0;
}

function markNewsDirty() {
  state.newsDirty = true;
}

function loaderOf(build) {
  const type = String(build?.loader?.type || "forge").toLowerCase();
  const version = String(build?.loader?.version || build?.forge_version || "47.4.29").trim() || "47.4.29";
  return {
    type: KNOWN_LOADERS.includes(type) ? type : "forge",
    version,
  };
}

function normalizeBuildEntry(build) {
  const loader = loaderOf(build);
  build.loader = loader;
  delete build.forge_version;
  return build;
}

function normalizeCatalog(catalog) {
  catalog.schema_version = 2;
  catalog.builds = (catalog.builds || []).map((build) => normalizeBuildEntry({ ...build }));
  return catalog;
}

function emptyServer() {
  return {
    name: "A-Project",
    address: "play.example.com",
    port: 25565,
  };
}

function normalizeManifestServers(manifest) {
  if (!manifest) return;
  if (!Array.isArray(manifest.servers)) {
    manifest.servers = [];
    return;
  }
  manifest.servers = manifest.servers.map((server) => ({
    name: String(server?.name || "").trim(),
    address: String(server?.address || "").trim(),
    port: Number(server?.port) > 0 ? Number(server.port) : 25565,
  }));
}

function emptyManifest(build) {
  const loader = loaderOf(build);
  return {
    schema_version: 1,
    id: build?.id || "",
    name: build?.name || "",
    version: build?.version || "1.0.0",
    minecraft_version: build?.minecraft_version || "1.20.1",
    loader: { ...loader },
    java_major: 17,
    servers: [],
    files: [],
  };
}

function toast(message, isError = false) {
  const node = $("toast");
  node.hidden = false;
  node.textContent = message;
  node.classList.toggle("error", isError);
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => { node.hidden = true; }, 4200);
}

function setStatus(text, meta = "", tone = "") {
  const status = $("status-text");
  status.textContent = text;
  status.className = tone;
  $("status-meta").textContent = meta;
}

function owner() { return $("gh-owner").value.trim() || "d31v0r"; }
function repo() { return $("gh-repo").value.trim() || "A-Project-Distribution"; }
function branch() { return $("gh-branch").value.trim() || "main"; }

function rawBase() {
  return `https://raw.githubusercontent.com/${owner()}/${repo()}/${branch()}`;
}

function defaultCatalogUrl() {
  return `${rawBase()}/catalog/index.json`;
}

function defaultManifestUrl(buildId) {
  return `${rawBase()}/manifests/${buildId}.json`;
}

function releaseTag(build) {
  const id = (build?.id || "build").trim() || "build";
  const version = (build?.version || "1.0.0").trim() || "1.0.0";
  return `${id}-${version}`;
}

function releaseFileUrl(build, filename) {
  const safeName = encodeURIComponent(filename).replace(/%2F/gi, "/");
  return `https://github.com/${owner()}/${repo()}/releases/download/${releaseTag(build)}/${safeName}`;
}

function updateReleasePreview() {
  const build = selectedBuild();
  $("release-preview").textContent = build ? releaseTag(build) : "main-1.0.0";
}

function ensureManifest(buildId) {
  if (!state.manifests[buildId]) {
    const build = state.catalog.builds.find((entry) => entry.id === buildId);
    state.manifests[buildId] = emptyManifest(build);
  }
  normalizeManifestServers(state.manifests[buildId]);
  return state.manifests[buildId];
}

function selectedBuild() {
  return state.catalog.builds.find((entry) => entry.id === state.selectedId) || null;
}

function blobKey(buildId, path) {
  return `${buildId}::${path}`;
}

function isModrinthFile(buildId, file) {
  return isModrinthUrl(file.url || "");
}

function isCurseForgeFile(buildId, file) {
  return isCurseForgeUrl(file.url || "");
}

function isCdnFile(buildId, file) {
  return isModrinthFile(buildId, file) || isCurseForgeFile(buildId, file);
}

function cdnLabel(buildId, file) {
  if (isModrinthFile(buildId, file)) return "Modrinth CDN";
  if (isCurseForgeFile(buildId, file)) return "CurseForge CDN";
  return "Release";
}

function curseforgeApiKey() {
  return ($("cf-api-key").value || "")
    .trim()
    .replace(/^["']+|["']+$/g, "")
    .replace(/\s+/g, "");
}

function loadCurseForgeKey() {
  const saved = localStorage.getItem(CF_KEY_STORAGE) || "";
  if (saved) $("cf-api-key").value = saved;
}

function saveCurseForgeKey() {
  const key = curseforgeApiKey();
  if (key) localStorage.setItem(CF_KEY_STORAGE, key);
  else localStorage.removeItem(CF_KEY_STORAGE);
}

function saveDraft() {
  flushEditorToState();
  flushNewsToState();
  const payload = {
    owner: owner(),
    repo: repo(),
    branch: branch(),
    catalog: state.catalog,
    manifests: state.manifests,
    sources: state.sources,
    news: state.news,
    newsDirty: state.newsDirty,
    selectedId: state.selectedId,
    filesRoot: $("files-root").value,
  };
  localStorage.setItem(DRAFT_KEY, JSON.stringify(payload));
  setStatus("Черновик сохранён", new Date().toLocaleTimeString("ru-RU"), "ok");
  toast("Черновик сохранён");
}

function loadDraft() {
  const raw = localStorage.getItem(DRAFT_KEY)
    || localStorage.getItem("a-project-admin-draft-v4")
    || localStorage.getItem("a-project-admin-draft-v3")
    || localStorage.getItem("a-project-admin-draft-v2");
  if (!raw) return false;
  try {
    const payload = JSON.parse(raw);
    if (payload.owner) $("gh-owner").value = payload.owner;
    if (payload.repo) $("gh-repo").value = payload.repo;
    if (payload.branch) $("gh-branch").value = payload.branch;
    if (payload.filesRoot) $("files-root").value = payload.filesRoot;
    state.catalog = normalizeCatalog(payload.catalog || emptyCatalog());
    state.manifests = payload.manifests || Object.create(null);
    state.sources = payload.sources || Object.create(null);
    state.news = normalizeNewsFeed(payload.news || emptyNewsFeed());
    state.newsDirty = Boolean(payload.newsDirty) || state.news.items.length > 0;
    for (const build of state.catalog.builds) {
      const manifest = state.manifests[build.id] || emptyManifest(build);
      manifest.loader = { ...loaderOf(build) };
      normalizeManifestServers(manifest);
      state.manifests[build.id] = manifest;
      for (const file of manifest.files || []) {
        const key = blobKey(build.id, file.path);
        if (state.sources[key]) continue;
        if (isModrinthUrl(file.url || "")) {
          state.sources[key] = {
            kind: "modrinth",
            project_id: "",
            version_id: "",
            filename: (file.path || "").split("/").pop() || "",
          };
        } else if (isCurseForgeUrl(file.url || "")) {
          state.sources[key] = {
            kind: "curseforge",
            project_id: "",
            file_id: "",
            filename: (file.path || "").split("/").pop() || "",
          };
        }
      }
    }
    state.selectedId = payload.selectedId || state.catalog.builds[0]?.id || "";
    return true;
  } catch {
    return false;
  }
}

function renderBuildList() {
  const list = $("build-list");
  list.replaceChildren();
  for (const build of state.catalog.builds) {
    const row = document.createElement("button");
    row.type = "button";
    row.className = `build-item${build.id === state.selectedId ? " active" : ""}`;
    const title = document.createElement("strong");
    title.textContent = build.name || build.id || "без имени";
    const meta = document.createElement("span");
    const files = state.manifests[build.id]?.files?.length || 0;
    const servers = state.manifests[build.id]?.servers?.length || 0;
    const loader = loaderOf(build);
    meta.textContent = [
      build.id,
      build.version ? `v${build.version}` : null,
      `${loader.type} ${loader.version}`,
      `${files} файлов`,
      servers ? `${servers} серв.` : null,
      build.recommended ? "главная" : null,
    ].filter(Boolean).join(" · ");
    row.append(title, meta);
    row.addEventListener("click", () => {
      flushEditorToState();
      state.selectedId = build.id;
      renderAll();
    });
    list.append(row);
  }
}

function formatBytes(size) {
  if (!Number.isFinite(size)) return "";
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} КБ`;
  return `${(size / (1024 * 1024)).toFixed(1)} МБ`;
}

function formatDownloads(count) {
  if (!Number.isFinite(count)) return "";
  if (count >= 1_000_000) return `${(count / 1_000_000).toFixed(1)}M`;
  if (count >= 1_000) return `${(count / 1_000).toFixed(1)}K`;
  return String(count);
}

function renderFiles() {
  const list = $("file-cards");
  const empty = $("empty-files");
  list.replaceChildren();
  const build = selectedBuild();
  if (!build) return;
  const manifest = ensureManifest(build.id);

  if (!manifest.files.length) {
    empty.hidden = false;
    return;
  }
  empty.hidden = true;

  for (const [index, file] of manifest.files.entries()) {
    const card = document.createElement("li");
    card.className = "file-card";

    const top = document.createElement("div");
    top.className = "file-card-top";

    const title = document.createElement("strong");
    title.textContent = (file.path || "").split("/").pop() || "файл";

    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "ghost compact danger";
    remove.textContent = "Убрать";
    remove.addEventListener("click", () => {
      const key = blobKey(build.id, file.path);
      delete state.blobs[key];
      delete state.sources[key];
      manifest.files.splice(index, 1);
      renderFiles();
      renderBuildList();
    });
    top.append(title, remove);

    const cdn = isCdnFile(build.id, file);
    const blob = state.blobs[blobKey(build.id, file.path)];
    const meta = document.createElement("div");
    meta.className = "file-card-meta";
    const root = (file.path || "").split("/")[0] || "mods";
    meta.textContent = [
      root,
      cdn ? cdnLabel(build.id, file) : (blob ? formatBytes(blob.size) : "Release"),
      /^[0-9a-f]{64}$/.test(file.sha256 || "") ? `SHA ${file.sha256.slice(0, 8)}…` : "SHA → publish.ps1",
    ].join(" · ");

    const where = document.createElement("div");
    where.className = "file-card-where";
    where.textContent = cdn
      ? (file.url || cdnLabel(build.id, file))
      : `Release ${releaseTag(build)} → ${(file.path || "").split("/").pop()}`;

    card.append(top, meta, where);
    list.append(card);
  }
}

function renderServers() {
  const list = $("server-cards");
  const empty = $("empty-servers");
  list.replaceChildren();
  const build = selectedBuild();
  if (!build) return;
  const manifest = ensureManifest(build.id);
  const servers = manifest.servers;

  if (!servers.length) {
    empty.hidden = false;
    return;
  }
  empty.hidden = true;

  for (const [index, server] of servers.entries()) {
    const card = document.createElement("li");
    card.className = "server-card";

    const nameLabel = document.createElement("label");
    const nameSpan = document.createElement("span");
    nameSpan.textContent = "Имя";
    const nameInput = document.createElement("input");
    nameInput.type = "text";
    nameInput.value = server.name || "";
    nameInput.placeholder = "A-Project";
    nameInput.spellcheck = false;
    nameInput.addEventListener("input", () => {
      server.name = nameInput.value;
      renderBuildList();
    });
    nameLabel.append(nameSpan, nameInput);

    const addressLabel = document.createElement("label");
    const addressSpan = document.createElement("span");
    addressSpan.textContent = "Адрес";
    const addressInput = document.createElement("input");
    addressInput.type = "text";
    addressInput.value = server.address || "";
    addressInput.placeholder = "play.example.com";
    addressInput.spellcheck = false;
    addressInput.addEventListener("input", () => {
      server.address = addressInput.value.trim();
    });
    addressLabel.append(addressSpan, addressInput);

    const portLabel = document.createElement("label");
    const portSpan = document.createElement("span");
    portSpan.textContent = "Порт";
    const portInput = document.createElement("input");
    portInput.type = "number";
    portInput.min = "1";
    portInput.max = "65535";
    portInput.value = String(server.port || 25565);
    portInput.addEventListener("input", () => {
      const port = Number(portInput.value);
      server.port = Number.isInteger(port) && port > 0 ? port : 25565;
    });
    portLabel.append(portSpan, portInput);

    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "ghost compact danger";
    remove.textContent = "Убрать";
    remove.addEventListener("click", () => {
      servers.splice(index, 1);
      renderServers();
      renderBuildList();
    });

    card.append(nameLabel, addressLabel, portLabel, remove);
    list.append(card);
  }
}

function flushNewsToState() {
  state.news.source = $("news-source").value.trim() || "Discord";
  state.news.schema_version = 1;
}

function formatNewsDate(value) {
  const parsed = Date.parse(value);
  if (Number.isNaN(parsed)) return value || "";
  return new Date(parsed).toLocaleString("ru-RU", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function httpsNewsUrl(value) {
  const url = String(value || "").trim();
  return url.startsWith("https://") ? url : "";
}

function renderNewsPreview() {
  const list = $("news-preview-list");
  const previewState = $("news-preview-state");
  list.replaceChildren();
  const source = String(state.news.source || "").trim();
  const items = state.news.items || [];
  if (!items.length) {
    previewState.textContent = source
      ? `Пока нет новостей · ${source}`
      : "Пока нет опубликованных новостей";
    return;
  }
  previewState.textContent = source || "Discord";
  for (const entry of items) {
    const row = document.createElement("li");
    row.className = "news-item";

    const meta = document.createElement("div");
    meta.className = "news-meta";
    const author = document.createElement("span");
    author.className = "news-author";
    author.textContent = String(entry.author || "").trim() || "A-Project";
    const published = document.createElement("time");
    published.dateTime = entry.published_at || "";
    published.textContent = formatNewsDate(entry.published_at);
    meta.append(author, published);

    const title = document.createElement("h3");
    title.className = "news-title";
    title.textContent = entry.title || "";

    const body = document.createElement("p");
    body.className = "news-body";
    body.textContent = entry.body || "";

    row.append(meta, title, body);
    const url = httpsNewsUrl(entry.url);
    if (url) {
      const link = document.createElement("a");
      link.className = "news-link";
      link.href = url;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.textContent = "Открыть в Discord";
      row.append(link);
    }
    list.append(row);
  }
}

function moveNewsItem(fromIndex, toIndex) {
  state.news.items = reorderList(state.news.items, fromIndex, toIndex);
  markNewsDirty();
  renderNews();
}

function renderNews() {
  const list = $("news-cards");
  const empty = $("empty-news");
  list.replaceChildren();
  $("news-source").value = state.news.source || "Discord";
  const items = state.news.items || [];
  if (!items.length) {
    empty.hidden = false;
    renderNewsPreview();
    return;
  }
  empty.hidden = true;

  for (const [index, entry] of items.entries()) {
    const card = document.createElement("li");
    card.className = "news-card";
    card.dataset.index = String(index);
    card.draggable = false;

    const top = document.createElement("div");
    top.className = "news-card-top";
    const heading = document.createElement("strong");
    heading.textContent = entry.title || entry.id || `Новость ${index + 1}`;

    const actions = document.createElement("div");
    actions.className = "news-card-actions";
    const handle = document.createElement("button");
    handle.type = "button";
    handle.className = "news-drag-handle";
    handle.title = "Перетащить";
    handle.textContent = "⋮⋮";
    handle.draggable = true;
    handle.addEventListener("dragstart", (event) => {
      event.dataTransfer.effectAllowed = "move";
      event.dataTransfer.setData("text/plain", String(index));
      card.classList.add("is-dragging");
    });
    handle.addEventListener("dragend", () => {
      card.classList.remove("is-dragging");
      for (const node of list.querySelectorAll(".news-card.is-drag-over")) {
        node.classList.remove("is-drag-over");
      }
    });

    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "ghost compact danger";
    remove.textContent = "Убрать";
    remove.addEventListener("click", () => {
      state.news.items.splice(index, 1);
      markNewsDirty();
      renderNews();
    });
    actions.append(handle, remove);
    top.append(heading, actions);

    card.addEventListener("dragover", (event) => {
      event.preventDefault();
      event.dataTransfer.dropEffect = "move";
      card.classList.add("is-drag-over");
    });
    card.addEventListener("dragleave", () => card.classList.remove("is-drag-over"));
    card.addEventListener("drop", (event) => {
      event.preventDefault();
      card.classList.remove("is-drag-over");
      const fromIndex = Number(event.dataTransfer.getData("text/plain"));
      if (!Number.isInteger(fromIndex)) return;
      moveNewsItem(fromIndex, index);
    });

    const grid = document.createElement("div");
    grid.className = "simple-grid";

    const fields = [
      ["id", "ID", entry.id, "welcome-2026-12", false],
      ["title", "Заголовок", entry.title, "Заголовок", true],
      ["author", "Автор", entry.author, "A-Project", false],
      ["url", "Ссылка HTTPS", entry.url || "", "https://discord.gg/...", true],
    ];
    for (const [key, labelText, value, placeholder, full] of fields) {
      const label = document.createElement("label");
      if (full) label.className = "full";
      const span = document.createElement("span");
      span.textContent = labelText;
      const input = document.createElement("input");
      input.type = "text";
      input.value = value;
      input.placeholder = placeholder;
      input.spellcheck = key === "title";
      input.addEventListener("input", () => {
        entry[key] = input.value;
        markNewsDirty();
        if (key === "title" || key === "id") {
          heading.textContent = entry.title || entry.id || `Новость ${index + 1}`;
        }
        renderNewsPreview();
      });
      label.append(span, input);
      grid.append(label);
    }

    const dateWrap = document.createElement("div");
    dateWrap.className = "news-date-row full";
    const dateLabel = document.createElement("label");
    dateLabel.className = "full";
    const dateSpan = document.createElement("span");
    dateSpan.textContent = "Дата (ISO)";
    const dateInput = document.createElement("input");
    dateInput.type = "text";
    dateInput.value = entry.published_at || "";
    dateInput.placeholder = "2026-12-17T12:00:00Z";
    dateInput.spellcheck = false;
    dateInput.addEventListener("input", () => {
      entry.published_at = dateInput.value;
      markNewsDirty();
      renderNewsPreview();
    });
    dateLabel.append(dateSpan, dateInput);
    const nowButton = document.createElement("button");
    nowButton.type = "button";
    nowButton.className = "ghost compact";
    nowButton.textContent = "Сейчас";
    nowButton.title = "Подставить текущее время UTC";
    nowButton.addEventListener("click", () => {
      const stamp = new Date().toISOString();
      entry.published_at = stamp;
      dateInput.value = stamp;
      markNewsDirty();
      renderNewsPreview();
    });
    dateWrap.append(dateLabel, nowButton);
    grid.append(dateWrap);

    const bodyLabel = document.createElement("label");
    bodyLabel.className = "full";
    const bodySpan = document.createElement("span");
    bodySpan.textContent = "Текст";
    const body = document.createElement("textarea");
    body.value = entry.body || "";
    body.placeholder = "Текст новости для лаунчера";
    body.addEventListener("input", () => {
      entry.body = body.value;
      markNewsDirty();
      renderNewsPreview();
    });
    bodyLabel.append(bodySpan, body);

    card.append(top, grid, bodyLabel);
    list.append(card);
  }
  renderNewsPreview();
}

function addNewsItem() {
  flushNewsToState();
  if (state.news.items.length >= 50) {
    toast("Максимум 50 новостей", true);
    return;
  }
  state.news.items.unshift(emptyNewsItem());
  markNewsDirty();
  renderNews();
}

function renderSourceHits(listId, emptyId, hits, mapHit) {
  const list = $(listId);
  const empty = $(emptyId);
  list.replaceChildren();
  if (!hits.length) {
    empty.hidden = false;
    return;
  }
  empty.hidden = true;
  for (const hit of hits) {
    const mapped = mapHit(hit);
    const row = document.createElement("li");
    row.className = "source-hit";

    const icon = document.createElement("img");
    icon.alt = "";
    icon.src = mapped.icon || "";
    icon.loading = "lazy";

    const info = document.createElement("div");
    const title = document.createElement("strong");
    title.textContent = mapped.title;
    const meta = document.createElement("span");
    meta.textContent = mapped.meta;
    info.append(title, meta);

    const add = document.createElement("button");
    add.type = "button";
    add.className = "ghost compact";
    add.textContent = "Добавить";
    add.addEventListener("click", () => void mapped.onAdd());

    row.append(icon, info, add);
    list.append(row);
  }
}

function renderModrinthHits() {
  renderSourceHits("modrinth-hits", "empty-modrinth", modrinthHits, (hit) => ({
    icon: hit.icon_url || "",
    title: hit.title || hit.slug || hit.project_id,
    meta: [hit.slug, hit.downloads != null ? `${formatDownloads(hit.downloads)} dl` : null]
      .filter(Boolean).join(" · "),
    onAdd: () => addModrinthProject(hit),
  }));
}

function renderCurseForgeHits() {
  renderSourceHits("curseforge-hits", "empty-curseforge", curseforgeHits, (hit) => ({
    icon: hit.logo?.thumbnailUrl || hit.logo?.url || "",
    title: hit.name || String(hit.id),
    meta: [
      hit.slug,
      hit.downloadCount != null ? `${formatDownloads(hit.downloadCount)} dl` : null,
    ].filter(Boolean).join(" · "),
    onAdd: () => addCurseForgeProject(hit),
  }));
}

function fillEditor() {
  const build = selectedBuild();
  const empty = $("empty-state");
  const editor = $("editor");
  if (!build) {
    empty.hidden = false;
    editor.hidden = true;
    updateReleasePreview();
    return;
  }
  empty.hidden = true;
  editor.hidden = false;
  const manifest = ensureManifest(build.id);

  $("build-id").value = build.id || "";
  $("build-version").value = build.version || "";
  $("build-name").value = build.name || "";
  $("build-description").value = build.description || "";
  $("build-mc").value = build.minecraft_version || "1.20.1";
  const loader = loaderOf(build);
  $("build-loader-type").value = loader.type;
  $("build-loader-version").value = loader.version;
  $("build-recommended").checked = Boolean(build.recommended);
  $("build-manifest-url").value = build.manifest_url || defaultManifestUrl(build.id);
  $("manifest-java").value = String(manifest.java_major || 17);
  updateReleasePreview();
  renderFiles();
  renderServers();
}

function assignFileUrl(build, file, filename) {
  if (isCdnFile(build.id, file)) return;
  if (filename) file.url = releaseFileUrl(build, filename);
}

function flushEditorToState() {
  const build = selectedBuild();
  if (!build) return;
  const oldId = build.id;
  const nextId = $("build-id").value.trim() || oldId;
  build.id = nextId;
  build.version = $("build-version").value.trim() || "1.0.0";
  build.name = $("build-name").value.trim() || nextId;
  build.description = $("build-description").value.trim();
  build.minecraft_version = $("build-mc").value.trim() || "1.20.1";
  build.loader = {
    type: $("build-loader-type").value.trim() || "forge",
    version: $("build-loader-version").value.trim() || "47.4.29",
  };
  delete build.forge_version;
  build.manifest_url = $("build-manifest-url").value.trim() || defaultManifestUrl(nextId);
  build.recommended = $("build-recommended").checked;

  const manifest = ensureManifest(oldId);
  if (oldId !== nextId) {
    const nextBlobs = Object.create(null);
    const nextSources = Object.create(null);
    for (const [key, blob] of Object.entries(state.blobs)) {
      if (key.startsWith(`${oldId}::`)) {
        nextBlobs[`${nextId}::${key.slice(oldId.length + 2)}`] = blob;
      } else {
        nextBlobs[key] = blob;
      }
    }
    for (const [key, source] of Object.entries(state.sources)) {
      if (key.startsWith(`${oldId}::`)) {
        nextSources[`${nextId}::${key.slice(oldId.length + 2)}`] = source;
      } else {
        nextSources[key] = source;
      }
    }
    state.blobs = nextBlobs;
    state.sources = nextSources;
    delete state.manifests[oldId];
    state.manifests[nextId] = manifest;
    state.selectedId = nextId;
  }

  manifest.schema_version = 1;
  manifest.id = nextId;
  manifest.name = build.name;
  manifest.version = build.version;
  manifest.minecraft_version = build.minecraft_version;
  manifest.loader = { ...build.loader };
  manifest.java_major = Number($("manifest-java").value) || 17;
  normalizeManifestServers(manifest);

  for (const file of manifest.files) {
    const filename = (file.path || "").split("/").pop();
    assignFileUrl(build, file, filename);
  }
}

function refreshAllUrls() {
  flushEditorToState();
  for (const build of state.catalog.builds) {
    build.manifest_url = defaultManifestUrl(build.id);
    const manifest = ensureManifest(build.id);
    for (const file of manifest.files) {
      const filename = (file.path || "").split("/").pop();
      assignFileUrl(build, file, filename);
    }
  }
  fillEditor();
  renderBuildList();
  updateReleasePreview();
}

function renderAll() {
  renderBuildList();
  fillEditor();
  renderNews();
  const count = state.catalog.builds.length;
  const selected = state.selectedId ? state.manifests[state.selectedId] : null;
  const files = selected?.files?.length || 0;
  const servers = selected?.servers?.length || 0;
  const news = state.news.items?.length || 0;
  $("status-meta").textContent = count
    ? `сборок: ${count}${state.selectedId ? ` · файлов: ${files} · серверов: ${servers}` : ""} · новостей: ${news}`
    : (news ? `новостей: ${news}` : "");
}

function addServer() {
  flushEditorToState();
  const build = selectedBuild();
  if (!build) {
    toast("Сначала выбери сборку", true);
    return;
  }
  const manifest = ensureManifest(build.id);
  if (manifest.servers.length >= 16) {
    toast("Максимум 16 серверов в манифесте", true);
    return;
  }
  const stub = emptyServer();
  if (manifest.servers.some((entry) => entry.name.trim().toLowerCase() === stub.name.toLowerCase())) {
    stub.name = `A-Project ${manifest.servers.length + 1}`;
  }
  manifest.servers.push(stub);
  renderServers();
  renderBuildList();
  const files = manifest.files?.length || 0;
  $("status-meta").textContent = `сборок: ${state.catalog.builds.length} · файлов: ${files} · серверов: ${manifest.servers.length}`;
}

function addBuild() {
  flushEditorToState();
  let index = state.catalog.builds.length + 1;
  let id = index === 1 ? "main" : `build${index}`;
  while (state.catalog.builds.some((entry) => entry.id === id)) {
    index += 1;
    id = `build${index}`;
  }
  const build = {
    id,
    name: index === 1 ? "Основная сборка" : `Сборка ${index}`,
    description: "",
    version: "1.0.0",
    minecraft_version: "1.20.1",
    loader: { type: "forge", version: "47.4.29" },
    manifest_url: defaultManifestUrl(id),
    recommended: state.catalog.builds.length === 0,
  };
  state.catalog.builds.push(build);
  state.manifests[id] = emptyManifest(build);
  state.selectedId = id;
  renderAll();
}

function deleteBuild() {
  flushEditorToState();
  if (!state.selectedId) return;
  if (!window.confirm(`Удалить сборку ${state.selectedId}?`)) return;
  const id = state.selectedId;
  for (const key of Object.keys(state.blobs)) {
    if (key.startsWith(`${id}::`)) delete state.blobs[key];
  }
  for (const key of Object.keys(state.sources)) {
    if (key.startsWith(`${id}::`)) delete state.sources[key];
  }
  state.catalog.builds = state.catalog.builds.filter((entry) => entry.id !== id);
  delete state.manifests[id];
  state.selectedId = state.catalog.builds[0]?.id || "";
  renderAll();
}

function suggestPath(filename, root) {
  const safe = filename.replace(/\\/g, "/").split("/").pop();
  if (root === "mods" && !safe.toLowerCase().endsWith(".jar")) return `mods/${safe}.jar`;
  return `${root}/${safe}`;
}

async function sha256Hex(buffer) {
  const digest = await crypto.subtle.digest("SHA-256", buffer);
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function ingestLocalFiles(fileList) {
  flushEditorToState();
  const build = selectedBuild();
  if (!build) {
    toast("Сначала выбери или создай сборку", true);
    return;
  }
  const manifest = ensureManifest(build.id);
  const root = $("files-root").value;
  setStatus("Считаем хэши…", `${fileList.length}`);

  for (const file of fileList) {
    const buffer = await file.arrayBuffer();
    const hash = await sha256Hex(buffer);
    const path = suggestPath(file.name, root);
    const filename = path.split("/").pop();
    const url = releaseFileUrl(build, filename);
    const key = blobKey(build.id, path);
    const existing = manifest.files.find((entry) => entry.path === path);
    if (existing) {
      existing.sha256 = hash;
      existing.url = url;
    } else {
      manifest.files.push({ path, url, sha256: hash });
    }
    delete state.sources[key];
    state.blobs[key] = {
      name: filename,
      size: file.size,
      buffer,
    };
  }

  renderFiles();
  renderBuildList();
  updateReleasePreview();
  setStatus("Файлы добавлены", `${fileList.length}`, "ok");
  toast(`Добавлено: ${fileList.length}`);
}

function validateAll() {
  flushEditorToState();
  for (const build of state.catalog.builds) {
    build.manifest_url = defaultManifestUrl(build.id);
    const manifest = ensureManifest(build.id);
    for (const file of manifest.files) {
      const filename = (file.path || "").split("/").pop();
      assignFileUrl(build, file, filename);
    }
  }
  fillEditor();
  renderBuildList();
  updateReleasePreview();

  flushNewsToState();
  const newsForCheck = shouldExportNews() ? draftNewsForExport() : null;
  const problems = collectExportProblems(state.catalog, state.manifests, newsForCheck);

  if (problems.length) {
    setStatus("Нужно поправить", `${problems.length}`, "bad");
    toast(problems[0] + (problems.length > 1 ? ` (+${problems.length - 1})` : ""), true);
    console.warn(problems);
    return problems;
  }
  setStatus("Всё ок", `${state.catalog.builds.length} сборок`, "ok");
  return [];
}

function withCacheBust(url) {
  try {
    const parsed = new URL(String(url || ""), window.location.href);
    parsed.searchParams.set("_ts", String(Date.now()));
    return parsed.toString();
  } catch {
    const base = String(url || "");
    return `${base}${base.includes("?") ? "&" : "?"}_ts=${Date.now()}`;
  }
}

function clearDraftStorage() {
  localStorage.removeItem(DRAFT_KEY);
  for (const key of DRAFT_KEYS_LEGACY) localStorage.removeItem(key);
}

async function fetchJson(url, init = {}) {
  const { headers: initHeaders, cache: _ignoredCache, ...rest } = init;
  const headers = new Headers(initHeaders || {});
  for (const [key, value] of Object.entries(FETCH_CACHE_HEADERS)) {
    if (!headers.has(key)) headers.set(key, value);
  }
  const response = await fetch(withCacheBust(url), {
    ...rest,
    cache: "no-store",
    headers,
  });
  if (!response.ok) {
    let detail = "";
    try { detail = (await response.text()).trim(); } catch { /* ignore */ }
    if (response.status === 403) {
      throw new Error(detail || "403: ключ отклонён или метод недоступен для этого ключа");
    }
    throw new Error(detail || `Не удалось загрузить (${response.status})`);
  }
  return response.json();
}

async function missingSignatureLabel(url) {
  const sigUrl = `${url}.sig`;
  let label = sigUrl;
  try {
    label = new URL(sigUrl).pathname.split("/").filter(Boolean).slice(-2).join("/");
  } catch {
    label = sigUrl;
  }
  try {
    const response = await fetch(withCacheBust(sigUrl), {
      cache: "no-store",
      headers: FETCH_CACHE_HEADERS,
    });
    if (!response.ok) return label;
    const body = (await response.text()).trim();
    if (!body) return label;
    return "";
  } catch {
    return label;
  }
}

async function importFromRemote() {
  flushEditorToState();
  const catalogUrl = defaultCatalogUrl();
  setStatus("Загрузка…", catalogUrl);
  try {
    const catalog = await fetchJson(catalogUrl);
    if (!Array.isArray(catalog.builds)) throw new Error("В каталоге нет списка сборок");
    const missingSigs = [];
    const catalogSig = await missingSignatureLabel(catalogUrl);
    if (catalogSig) missingSigs.push(catalogSig);
    const manifests = Object.create(null);
    for (const build of catalog.builds) {
      const manifestUrl = build.manifest_url || defaultManifestUrl(build.id);
      try {
        manifests[build.id] = await fetchJson(manifestUrl);
        const manifestSig = await missingSignatureLabel(manifestUrl);
        if (manifestSig) missingSigs.push(manifestSig);
      } catch {
        manifests[build.id] = emptyManifest(build);
        toast(`Манифест ${build.id} не найден — будет новый`, true);
      }
      normalizeManifestServers(manifests[build.id]);
    }
    state.catalog = normalizeCatalog({
      schema_version: 2,
      builds: catalog.builds,
    });
    const sources = Object.create(null);
    for (const build of state.catalog.builds) {
      const manifest = manifests[build.id] || emptyManifest(build);
      manifest.loader = { ...loaderOf(build) };
      normalizeManifestServers(manifest);
      manifests[build.id] = manifest;
      for (const file of manifest.files || []) {
        const key = blobKey(build.id, file.path);
        if (isModrinthUrl(file.url || "")) {
          sources[key] = {
            kind: "modrinth",
            project_id: "",
            version_id: "",
            filename: (file.path || "").split("/").pop() || "",
          };
        } else if (isCurseForgeUrl(file.url || "")) {
          sources[key] = {
            kind: "curseforge",
            project_id: "",
            file_id: "",
            filename: (file.path || "").split("/").pop() || "",
          };
        }
      }
    }
    state.manifests = manifests;
    state.sources = sources;
    state.blobs = Object.create(null);
    state.selectedId = state.catalog.builds[0]?.id || "";
    try {
      const newsUrl = `${rawBase()}/news/index.json`;
      state.news = normalizeNewsFeed(await fetchJson(newsUrl));
      state.newsDirty = true;
      const newsSig = await missingSignatureLabel(newsUrl);
      if (newsSig) missingSigs.push(newsSig);
    } catch {
      state.news = emptyNewsFeed();
      state.newsDirty = false;
      toast("news/index.json не найден — можно создать в админке", true);
    }
    refreshAllUrls();
    renderAll();
    clearDraftStorage();
    flushEditorToState();
    flushNewsToState();
    localStorage.setItem(DRAFT_KEY, JSON.stringify({
      owner: owner(),
      repo: repo(),
      branch: branch(),
      catalog: state.catalog,
      manifests: state.manifests,
      sources: state.sources,
      news: state.news,
      newsDirty: state.newsDirty,
      selectedId: state.selectedId,
      filesRoot: $("files-root").value,
    }));
    setStatus("Загружено", `${state.catalog.builds.length} сборок · без кеша`, "ok");
    if (missingSigs.length) toast(`Нет подписи: ${missingSigs.join(", ")}`, true);
    else toast("Свежее состояние с GitHub (кеш сброшен)");
  } catch (error) {
    setStatus("Не загрузилось", "", "bad");
    toast(String(error.message || error), true);
  }
}

async function searchModrinth() {
  flushEditorToState();
  const build = selectedBuild();
  if (!build) {
    toast("Сначала выбери сборку", true);
    return;
  }
  const query = $("modrinth-query").value.trim();
  if (!query) {
    toast("Введи название мода", true);
    return;
  }
  const loader = loaderOf(build);
  const facets = JSON.stringify([
    ["project_type:mod"],
    [`versions:${build.minecraft_version}`],
    [`categories:${loader.type}`],
  ]);
  const url = `${MODRINTH_API}/search?query=${encodeURIComponent(query)}&limit=12&index=relevance&facets=${encodeURIComponent(facets)}`;
  setStatus("Modrinth…", query);
  try {
    const payload = await fetchJson(url);
    modrinthHits = Array.isArray(payload.hits) ? payload.hits : [];
    renderModrinthHits();
    setStatus("Modrinth", `${modrinthHits.length} результатов`, "ok");
    if (!modrinthHits.length) toast("Ничего не нашлось под MC/loader сборки", true);
  } catch (error) {
    setStatus("Modrinth ошибка", "", "bad");
    toast(String(error.message || error), true);
  }
}

function pickPrimaryFile(version) {
  const files = Array.isArray(version?.files) ? version.files : [];
  return files.find((entry) => entry.primary) || files[0] || null;
}

async function addModrinthProject(hit) {
  flushEditorToState();
  const build = selectedBuild();
  if (!build) {
    toast("Сначала выбери сборку", true);
    return;
  }
  const loader = loaderOf(build);
  const projectId = hit.project_id || hit.slug;
  setStatus("Версия Modrinth…", hit.title || projectId);
  try {
    const params = new URLSearchParams({
      loaders: JSON.stringify([loader.type]),
      game_versions: JSON.stringify([build.minecraft_version]),
    });
    const versions = await fetchJson(`${MODRINTH_API}/project/${encodeURIComponent(projectId)}/version?${params}`);
    if (!Array.isArray(versions) || !versions.length) {
      throw new Error(`Нет версии для ${loader.type} / ${build.minecraft_version}`);
    }
    const version = versions[0];
    const primary = pickPrimaryFile(version);
    if (!primary?.url || !primary?.filename) throw new Error("У версии нет primary-файла");

    const path = suggestPath(primary.filename, "mods");
    const key = blobKey(build.id, path);
    const manifest = ensureManifest(build.id);
    const entry = {
      path,
      url: primary.url,
      sha256: PENDING_SHA,
    };
    const existing = manifest.files.find((file) => file.path === path);
    if (existing) {
      existing.url = entry.url;
      existing.sha256 = PENDING_SHA;
    } else {
      manifest.files.push(entry);
    }
    delete state.blobs[key];
    state.sources[key] = {
      kind: "modrinth",
      project_id: version.project_id || projectId,
      version_id: version.id || "",
      filename: primary.filename,
    };
    renderFiles();
    renderBuildList();
    setStatus("Мод добавлен", primary.filename, "ok");
    toast(`${hit.title || primary.filename} → mods/`);
  } catch (error) {
    setStatus("Modrinth ошибка", "", "bad");
    toast(String(error.message || error), true);
  }
}

async function curseforgeFetch(path, params = {}) {
  const key = curseforgeApiKey();
  if (!key) throw new Error("Сначала вставь CurseForge API key в настройках сверху");
  const url = new URL(`${CURSEFORGE_API}${path}`);
  for (const [name, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === "") continue;
    url.searchParams.set(name, String(value));
  }
  return fetchJson(url.toString(), {
    headers: {
      Accept: "application/json",
      "x-api-key": key,
    },
  });
}

function parseCurseForgeRef(raw) {
  const text = String(raw || "").trim();
  if (!text) return null;
  if (/^\d+$/.test(text)) return { kind: "id", value: text };
  try {
    const url = new URL(text);
    const idParam = url.searchParams.get("projectId") || url.searchParams.get("id");
    if (idParam && /^\d+$/.test(idParam)) return { kind: "id", value: idParam };
    const pathMatch = url.pathname.match(/\/(?:minecraft\/)?(?:mc-mods|modpacks|texture-packs|worlds|customization|bukkit-plugins)\/([^/?#]+)/i);
    if (pathMatch?.[1] && /^\d+$/.test(pathMatch[1])) return { kind: "id", value: pathMatch[1] };
    if (pathMatch?.[1]) return { kind: "slug", value: decodeURIComponent(pathMatch[1]) };
  } catch {
    /* not a URL */
  }
  if (/^[a-z0-9_-]+$/i.test(text)) return { kind: "slug", value: text };
  return null;
}

async function resolveCurseForgeModId(ref) {
  if (ref.kind === "id") return Number(ref.value);
  setStatus("CurseForge slug…", ref.value);
  const payload = await fetchJson(`https://api.cfwidget.com/minecraft/mc-mods/${encodeURIComponent(ref.value)}`);
  const modId = Number(payload?.id);
  if (!Number.isFinite(modId) || modId <= 0) {
    throw new Error(`Не удалось найти Project ID для slug «${ref.value}»`);
  }
  return modId;
}

async function searchCurseForge() {
  flushEditorToState();
  const build = selectedBuild();
  if (!build) {
    toast("Сначала выбери сборку", true);
    return;
  }
  const query = $("curseforge-query").value.trim();
  const ref = parseCurseForgeRef(query);
  if (!ref) {
    toast("Нужен Project ID (число) или ссылка на мод CurseForge", true);
    return;
  }
  const loader = loaderOf(build);
  if (CURSEFORGE_LOADERS[loader.type] == null) {
    toast(`CurseForge не знает loader ${loader.type}`, true);
    return;
  }
  setStatus("CurseForge…", query);
  try {
    const modId = await resolveCurseForgeModId(ref);
    const payload = await curseforgeFetch(`/mods/${encodeURIComponent(modId)}`);
    const mod = payload?.data;
    if (!mod?.id) throw new Error(`Мод ${modId} не найден`);
    curseforgeHits = [mod];
    renderCurseForgeHits();
    setStatus("CurseForge", mod.name || String(mod.id), "ok");
    await addCurseForgeProject(mod);
  } catch (error) {
    setStatus("CurseForge ошибка", "", "bad");
    toast(String(error.message || error), true);
  }
}

function pickCurseForgeFile(files) {
  const list = Array.isArray(files) ? files : [];
  return list.find((entry) => entry.downloadUrl && entry.fileName) || list[0] || null;
}

async function addCurseForgeProject(hit) {
  flushEditorToState();
  const build = selectedBuild();
  if (!build) {
    toast("Сначала выбери сборку", true);
    return;
  }
  const loader = loaderOf(build);
  const modLoaderType = CURSEFORGE_LOADERS[loader.type];
  const modId = hit.id;
  setStatus("Файл CurseForge…", hit.name || String(modId));
  try {
    const payload = await curseforgeFetch(`/mods/${encodeURIComponent(modId)}/files`, {
      gameVersion: build.minecraft_version,
      modLoaderType,
      pageSize: 20,
      index: 0,
    });
    const file = pickCurseForgeFile(payload.data);
    if (!file?.downloadUrl || !file?.fileName) {
      throw new Error(`Нет файла для ${loader.type} / ${build.minecraft_version}`);
    }
    const path = suggestPath(file.fileName, "mods");
    const key = blobKey(build.id, path);
    const manifest = ensureManifest(build.id);
    const entry = {
      path,
      url: file.downloadUrl,
      sha256: PENDING_SHA,
    };
    const existing = manifest.files.find((item) => item.path === path);
    if (existing) {
      existing.url = entry.url;
      existing.sha256 = PENDING_SHA;
    } else {
      manifest.files.push(entry);
    }
    delete state.blobs[key];
    state.sources[key] = {
      kind: "curseforge",
      project_id: String(modId),
      file_id: String(file.id || ""),
      filename: file.fileName,
    };
    renderFiles();
    renderBuildList();
    setStatus("Мод добавлен", file.fileName, "ok");
    toast(`${hit.name || file.fileName} → mods/`);
  } catch (error) {
    setStatus("CurseForge ошибка", "", "bad");
    toast(String(error.message || error), true);
  }
}

function stableStringify(value) {
  return `${JSON.stringify(value, null, 2)}\n`;
}

function draftManifestForExport(build) {
  const manifest = structuredClone(ensureManifest(build.id));
  manifest.loader = { ...loaderOf(build) };
  normalizeManifestServers(manifest);
  for (const file of manifest.files) {
    if (isCdnFile(build.id, file) && (!file.sha256 || file.sha256 === PENDING_SHA)) {
      file.sha256 = PENDING_SHA;
    }
  }
  if (!manifest.servers.length) delete manifest.servers;
  return manifest;
}

function buildSourcesExport() {
  const payload = Object.create(null);
  for (const build of state.catalog.builds) {
    const manifest = ensureManifest(build.id);
    for (const file of manifest.files) {
      const key = blobKey(build.id, file.path);
      if (state.sources[key]) {
        payload[key] = state.sources[key];
      } else if (isModrinthUrl(file.url || "")) {
        payload[key] = {
          kind: "modrinth",
          project_id: "",
          version_id: "",
          filename: (file.path || "").split("/").pop() || "",
        };
      } else if (isCurseForgeUrl(file.url || "")) {
        payload[key] = {
          kind: "curseforge",
          project_id: "",
          file_id: "",
          filename: (file.path || "").split("/").pop() || "",
        };
      } else {
        payload[key] = { kind: "local", filename: (file.path || "").split("/").pop() || "" };
      }
    }
  }
  return payload;
}

function generatePublishCmd() {
  return [
    "@echo off",
    "setlocal",
    "cd /d \"%~dp0\"",
    "where pwsh >nul 2>&1",
    "if %ERRORLEVEL%==0 (",
    "  pwsh -NoProfile -ExecutionPolicy Bypass -File \"%~dp0publish.ps1\" %*",
    ") else (",
    "  powershell -NoProfile -ExecutionPolicy Bypass -File \"%~dp0publish.ps1\" %*",
    ")",
    "set EXITCODE=%ERRORLEVEL%",
    "if not %EXITCODE%==0 (",
    "  echo.",
    "  echo publish.ps1 failed with code %EXITCODE%",
    "  pause",
    ")",
    "exit /b %EXITCODE%",
    "",
  ].join("\r\n");
}

function generatePublishScript() {
  const ghOwner = JSON.stringify(owner());
  const ghRepo = JSON.stringify(repo());
  const ghBranch = JSON.stringify(branch());
  const signerDownload = JSON.stringify(
    `https://raw.githubusercontent.com/${owner()}/A-Project-Admin/main/tools/aproject-distribution-sign.exe`
  );
  return [
    '$ErrorActionPreference = "Stop"',
    "",
    '$UserAgent = "A-Project-Admin/1.0 (codexdev.ru)"',
    "$PackRoot = $PSScriptRoot",
    'if (-not $PackRoot) { $PackRoot = Split-Path -Parent $MyInvocation.MyCommand.Path }',
    '$DraftRoot = Join-Path $PackRoot "pack"',
    '$AssetsRoot = Join-Path $PackRoot "upload-to-release"',
    '$WorkRoot = Join-Path $PackRoot "_work"',
    '$DistributionPath = Join-Path $PackRoot "_repos\\distribution"',
    '$SignerPath = Join-Path $PackRoot "tools\\aproject-distribution-sign.exe"',
    "$AprojectDir = [IO.Path]::Combine([Environment]::GetFolderPath('UserProfile'), '.aproject')",
    "$PrivateKeyPath = [IO.Path]::Combine($AprojectDir, 'distribution-ed25519.private')",
    "$PublicKeyPath = [IO.Path]::Combine($AprojectDir, 'distribution-ed25519.public')",
    `$GhOwner = ${ghOwner}`,
    `$GhRepo = ${ghRepo}`,
    `$GhBranch = ${ghBranch}`,
    `$SignerDownload = ${signerDownload}`,
    "",
    "function Write-Info([string]$Message) { Write-Host $Message -ForegroundColor Cyan }",
    "function Write-Ok([string]$Message) { Write-Host $Message -ForegroundColor Green }",
    "",
    "function Ensure-Signer {",
    "  if (Test-Path -LiteralPath $SignerPath) { return }",
    '  Write-Info "Downloading signer (no Rust required)..."',
    "  New-Item -ItemType Directory -Force -Path (Split-Path -Parent $SignerPath) | Out-Null",
    "  Invoke-WebRequest -Uri $SignerDownload -OutFile $SignerPath -UserAgent $UserAgent -UseBasicParsing",
    "  if (-not (Test-Path -LiteralPath $SignerPath)) { throw 'Failed to download aproject-distribution-sign.exe' }",
    "}",
    "",
    "function Ensure-DistributionRepo {",
    '  $repoUrl = "https://github.com/{0}/{1}.git" -f $GhOwner, $GhRepo',
    "  if (-not (Test-Path -LiteralPath (Join-Path $DistributionPath '.git'))) {",
    '    Write-Info ("Cloning {0}/{1} into this pack folder..." -f $GhOwner, $GhRepo)',
    "    New-Item -ItemType Directory -Force -Path (Split-Path -Parent $DistributionPath) | Out-Null",
    "    if (Test-Path -LiteralPath $DistributionPath) { Remove-Item -LiteralPath $DistributionPath -Recurse -Force }",
    "    git clone --branch $GhBranch --single-branch --depth 1 $repoUrl $DistributionPath",
    "    if ($LASTEXITCODE -ne 0) { throw ('git clone failed: ' + $repoUrl) }",
    "  } else {",
    '    Write-Info ("Updating {0}/{1}..." -f $GhOwner, $GhRepo)',
    "    git -C $DistributionPath fetch origin $GhBranch",
    "    if ($LASTEXITCODE -ne 0) { throw ('git fetch failed for ' + $DistributionPath) }",
    "    git -C $DistributionPath checkout $GhBranch",
    "    git -C $DistributionPath reset --hard ('origin/' + $GhBranch)",
    "    if ($LASTEXITCODE -ne 0) { throw ('git reset failed for ' + $DistributionPath) }",
    "  }",
    "}",
    "",
    "function Sign-DistributionJson {",
    "  if (-not (Test-Path -LiteralPath $PrivateKeyPath)) {",
    '    throw ("Private signing key not found: $PrivateKeyPath`nPut distribution-ed25519.private and .public into %USERPROFILE%\\.aproject\\ (one-time setup on this PC). Wrong folder example: C:\\Users\\<you>.aproject\\ — needs a slash before .aproject.")',
    "  }",
    "  if (-not (Test-Path -LiteralPath $PublicKeyPath)) {",
    '    throw ("Public signing key not found: $PublicKeyPath`nExpected beside the private key in %USERPROFILE%\\.aproject\\")',
    "  }",
    '  $jsonFiles = @((Join-Path $DistributionPath "catalog\\index.json"))',
    '  $jsonFiles += @(Get-ChildItem (Join-Path $DistributionPath "manifests") -Filter "*.json" -File | ForEach-Object { $_.FullName })',
    '  $newsJson = Join-Path $DistributionPath "news\\index.json"',
    "  if (Test-Path -LiteralPath $newsJson) { $jsonFiles += $newsJson }",
    "  foreach ($jsonFile in $jsonFiles) {",
    '    Write-Info ("Signing {0}" -f $jsonFile)',
    "    & $SignerPath sign $PrivateKeyPath $jsonFile",
    "    if ($LASTEXITCODE -ne 0) { throw ('Failed to sign ' + $jsonFile) }",
    "    & $SignerPath verify $PublicKeyPath $jsonFile",
    "    if ($LASTEXITCODE -ne 0) { throw ('Signature verification failed for ' + $jsonFile) }",
    "  }",
    "}",
    "",
    'if (-not (Test-Path -LiteralPath $DraftRoot)) { throw "Missing pack/ folder next to script: $DraftRoot" }',
    "if (-not (Get-Command git -ErrorAction SilentlyContinue)) { throw 'git is required' }",
    "",
    "Ensure-Signer",
    "Ensure-DistributionRepo",
    'Write-Info ("Pack:         {0}" -f $PackRoot)',
    'Write-Info ("Distribution: {0}" -f $DistributionPath)',
    'Write-Info ("Signer:       {0}" -f $SignerPath)',
    "",
    "New-Item -ItemType Directory -Force -Path $WorkRoot | Out-Null",
    '$catalogPath = Join-Path $DraftRoot "catalog\\index.json"',
    "$catalog = Get-Content -LiteralPath $catalogPath -Raw -Encoding UTF8 | ConvertFrom-Json",
    "",
    "function Get-FileSha256([string]$Path) {",
    "  return (Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash.ToLowerInvariant()",
    "}",
    "",
    "function Test-CdnUrl([string]$Url) {",
    "  try {",
    "    $hostName = ([uri]$Url).Host.ToLowerInvariant()",
    '    if (($hostName -eq "cdn.modrinth.com") -or $hostName.EndsWith(".modrinth.com")) { return $true }',
    '    if (($hostName -eq "forgecdn.net") -or $hostName.EndsWith(".forgecdn.net")) { return $true }',
    "    return $false",
    "  } catch {",
    "    return $false",
    "  }",
    "}",
    "",
    "$localReleaseTags = New-Object 'System.Collections.Generic.HashSet[string]'",
    "",
    "foreach ($build in $catalog.builds) {",
    '  $manifestPath = Join-Path $DraftRoot ("manifests\\" + $build.id + ".json")',
    '  if (-not (Test-Path -LiteralPath $manifestPath)) { throw "Missing manifest: $manifestPath" }',
    "  $manifest = Get-Content -LiteralPath $manifestPath -Raw -Encoding UTF8 | ConvertFrom-Json",
    '  $tag = "{0}-{1}" -f $build.id, $build.version',
    "",
    "  foreach ($file in $manifest.files) {",
    '    $isCdn = Test-CdnUrl ([string]$file.url)',
    "    if ($isCdn) {",
    '      Write-Info ("CDN hash: {0}" -f $file.path)',
    '      $tmp = Join-Path $WorkRoot ("{0}.bin" -f [guid]::NewGuid().ToString("N"))',
    "      try {",
    "        Invoke-WebRequest -Uri $file.url -OutFile $tmp -UserAgent $UserAgent -UseBasicParsing",
    "        $file | Add-Member -NotePropertyName sha256 -NotePropertyValue (Get-FileSha256 $tmp) -Force",
    "      } finally {",
    "        if (Test-Path -LiteralPath $tmp) { Remove-Item -LiteralPath $tmp -Force }",
    "      }",
    "      continue",
    "    }",
    "",
    "    $filename = [IO.Path]::GetFileName($file.path)",
    "    $asset = Join-Path $AssetsRoot (Join-Path $tag $filename)",
    "    if (-not (Test-Path -LiteralPath $asset)) {",
    '      if ([string]$file.sha256 -match "^[0-9a-f]{64}$") {',
    '        Write-Info ("Keep existing release file: {0}" -f $file.path)',
    "        continue",
    "      }",
    '      throw ("Missing local asset for {0}: {1}" -f $file.path, $asset)',
    "    }",
    "    $file | Add-Member -NotePropertyName sha256 -NotePropertyValue (Get-FileSha256 $asset) -Force",
    "    $escaped = [uri]::EscapeDataString($filename).Replace('%2F','/')",
    '    $releaseUrl = "https://github.com/{0}/{1}/releases/download/{2}/{3}" -f $GhOwner, $GhRepo, $tag, $escaped',
    "    $file | Add-Member -NotePropertyName url -NotePropertyValue $releaseUrl -Force",
    "    [void]$localReleaseTags.Add($tag)",
    "  }",
    "",
    "  $manifestJson = ($manifest | ConvertTo-Json -Depth 20)",
    '  $manifestJson = $manifestJson -replace "`r`n", "`n" -replace "`r", "`n"',
    '  if (-not $manifestJson.EndsWith("`n")) { $manifestJson += "`n" }',
    "  $utf8NoBom = New-Object System.Text.UTF8Encoding $false",
    "  [IO.File]::WriteAllText($manifestPath, $manifestJson, $utf8NoBom)",
    "}",
    "",
    "function Ensure-GitHubRelease([string]$Tag, [string]$RepoSlug) {",
    "  $prevEap = $ErrorActionPreference",
    "  $prevNative = $null",
    "  if (Get-Variable -Name PSNativeCommandUseErrorActionPreference -ErrorAction SilentlyContinue) {",
    "    $prevNative = $PSNativeCommandUseErrorActionPreference",
    "    $PSNativeCommandUseErrorActionPreference = $false",
    "  }",
    "  $ErrorActionPreference = 'Continue'",
    "  try {",
    "    & gh release view $Tag --repo $RepoSlug 1>$null 2>$null",
    "    if ($LASTEXITCODE -eq 0) { return }",
    '    Write-Info ("Creating GitHub Release {0}" -f $Tag)',
    '    & gh release create $Tag --repo $RepoSlug --title $Tag --notes "A-Project Admin publish" 1>$null 2>$null',
    "    if ($LASTEXITCODE -ne 0) {",
    '      throw ("Failed to create GitHub Release {0} in {1}" -f $Tag, $RepoSlug)',
    "    }",
    "  } finally {",
    "    $ErrorActionPreference = $prevEap",
    "    if ($null -ne $prevNative) { $PSNativeCommandUseErrorActionPreference = $prevNative }",
    "  }",
    "}",
    "",
    "if ($localReleaseTags.Count -gt 0) {",
    "  if (-not (Get-Command gh -ErrorAction SilentlyContinue)) {",
    '    throw "GitHub CLI (gh) is required to upload local assets to Release"',
    "  }",
    "  foreach ($tag in $localReleaseTags) {",
    "    $folder = Join-Path $AssetsRoot $tag",
    "    $assetFiles = @(Get-ChildItem -LiteralPath $folder -File)",
    "    if ($assetFiles.Count -eq 0) { continue }",
    '    Write-Info ("GitHub Release {0} ({1} files)" -f $tag, $assetFiles.Count)',
    '    $repoSlug = "{0}/{1}" -f $GhOwner, $GhRepo',
    "    Ensure-GitHubRelease -Tag $tag -RepoSlug $repoSlug",
    "    $prevEap = $ErrorActionPreference",
    "    $prevNative = $null",
    "    if (Get-Variable -Name PSNativeCommandUseErrorActionPreference -ErrorAction SilentlyContinue) {",
    "      $prevNative = $PSNativeCommandUseErrorActionPreference",
    "      $PSNativeCommandUseErrorActionPreference = $false",
    "    }",
    "    $ErrorActionPreference = 'Continue'",
    "    try {",
    "      foreach ($assetFile in $assetFiles) {",
    "        & gh release upload $tag $assetFile.FullName --repo $repoSlug --clobber",
    "        if ($LASTEXITCODE -ne 0) {",
    '          throw ("Failed to upload {0} to release {1}" -f $assetFile.Name, $tag)',
    "        }",
    "      }",
    "    } finally {",
    "      $ErrorActionPreference = $prevEap",
    "      if ($null -ne $prevNative) { $PSNativeCommandUseErrorActionPreference = $prevNative }",
    "    }",
    "  }",
    "}",
    "",
    '$destCatalog = Join-Path $DistributionPath "catalog"',
    '$destManifests = Join-Path $DistributionPath "manifests"',
    '$destNews = Join-Path $DistributionPath "news"',
    "New-Item -ItemType Directory -Force -Path $destCatalog, $destManifests | Out-Null",
    'Copy-Item -LiteralPath $catalogPath -Destination (Join-Path $destCatalog "index.json") -Force',
    'Get-ChildItem -LiteralPath (Join-Path $DraftRoot "manifests") -Filter *.json | ForEach-Object {',
    "  Copy-Item -LiteralPath $_.FullName -Destination (Join-Path $destManifests $_.Name) -Force",
    "}",
    '$packedNews = Join-Path $DraftRoot "news\\index.json"',
    "if (Test-Path -LiteralPath $packedNews) {",
    "  New-Item -ItemType Directory -Force -Path $destNews | Out-Null",
    '  Copy-Item -LiteralPath $packedNews -Destination (Join-Path $destNews "index.json") -Force',
    '  Write-Info "Copied news/index.json from pack"',
    "}",
    "",
    '$packedManifestNames = @(Get-ChildItem -LiteralPath (Join-Path $DraftRoot "manifests") -Filter *.json -File | ForEach-Object { $_.Name })',
    '$staleManifestPaths = New-Object System.Collections.Generic.List[string]',
    'Get-ChildItem -LiteralPath $destManifests -File | ForEach-Object {',
    '  $jsonName = $null',
    '  if ($_.Name.EndsWith(".json.sig", [StringComparison]::OrdinalIgnoreCase)) {',
    '    $jsonName = $_.Name.Substring(0, $_.Name.Length - 4)',
    '  } elseif ($_.Name.EndsWith(".json", [StringComparison]::OrdinalIgnoreCase)) {',
    '    $jsonName = $_.Name',
    '  } else {',
    '    return',
    '  }',
    '  if ($packedManifestNames -contains $jsonName) { return }',
    '  $rel = "manifests/{0}" -f $_.Name',
    '  $tracked = @(git -C $DistributionPath ls-files -- $rel | Where-Object { $_ })',
    '  if ($tracked.Count -gt 0) { [void]$staleManifestPaths.Add($rel) }',
    '  Write-Info ("Removing stale manifest: {0}" -f $rel)',
    '  Remove-Item -LiteralPath $_.FullName -Force',
    '}',
    "",
    'Write-Info "Signing with bundled signer (no Rust)..."',
    "Sign-DistributionJson",
    "",
    "Push-Location $DistributionPath",
    "try {",
    '  $paths = New-Object System.Collections.Generic.List[string]',
    '  $paths.Add("catalog/index.json") | Out-Null',
    '  $paths.Add("catalog/index.json.sig") | Out-Null',
    '  if (-not (Test-Path -LiteralPath "catalog/index.json.sig")) { throw "Missing catalog/index.json.sig after signing" }',
    '  Get-ChildItem -LiteralPath "manifests" -Filter *.json | ForEach-Object {',
    '    $sigName = "{0}.sig" -f $_.Name',
    '    $sigPath = Join-Path "manifests" $sigName',
    '    if (-not (Test-Path -LiteralPath $sigPath)) { throw "Missing $sigPath after signing" }',
    '    $paths.Add(("manifests/{0}" -f $_.Name)) | Out-Null',
    '    $paths.Add(("manifests/{0}" -f $sigName)) | Out-Null',
    "  }",
    '  if (Test-Path -LiteralPath "news/index.json") {',
    '    $paths.Add("news/index.json") | Out-Null',
    '    $paths.Add("news/index.json.sig") | Out-Null',
    '    if (-not (Test-Path -LiteralPath "news/index.json.sig")) { throw "Missing news/index.json.sig after signing" }',
    "  }",
    '  foreach ($staleRel in $staleManifestPaths) {',
    '    if (-not $paths.Contains($staleRel)) { [void]$paths.Add($staleRel) }',
    '  }',
    "  $pathArray = @($paths)",
    "  git add -- $pathArray",
    "  $pending = git status --porcelain -- $pathArray",
    "  if (-not $pending) {",
    '    Write-Ok "Nothing to commit; JSON already up to date."',
    "  } else {",
    '    git commit -m "Publish builds from A-Project Admin"',
    '    Write-Ok "Local commit created."',
    "  }",
    '  Write-Host ""',
    '  Write-Ok "Signed. Push yourself:"',
    '  Write-Host ("  cd `"{0}`"" -f $DistributionPath)',
    '  Write-Host "  git push origin HEAD"',
    "} finally {",
    "  Pop-Location",
    "}",
    "",
    "Remove-Item -LiteralPath $WorkRoot -Recurse -Force -ErrorAction SilentlyContinue",
    'Write-Ok "Done. No Rust, no auto-push."',
    "",
  ].join("\r\n");
}

async function exportPack() {
  flushEditorToState();
  const problems = validateAll();
  if (problems.length) return;
  if (typeof JSZip === "undefined") {
    toast("Не загрузился упаковщик ZIP", true);
    return;
  }

  normalizeCatalog(state.catalog);
  const zip = new JSZip();
  zip.file("pack/catalog/index.json", stableStringify(state.catalog));
  zip.file("pack/sources.json", stableStringify(buildSourcesExport()));

  for (const build of state.catalog.builds) {
    const manifest = draftManifestForExport(build);
    zip.file(`pack/manifests/${build.id}.json`, stableStringify(manifest));
    const tag = releaseTag(build);
    for (const file of manifest.files) {
      if (isCdnFile(build.id, file)) continue;
      const filename = file.path.split("/").pop();
      const blob = state.blobs[blobKey(build.id, file.path)];
      if (blob?.buffer) {
        zip.file(`upload-to-release/${tag}/${filename}`, blob.buffer);
      }
    }
  }

  flushNewsToState();
  const exportNews = shouldExportNews();
  if (exportNews) {
    zip.file("pack/news/index.json", stableStringify(draftNewsForExport()));
  }

  zip.file("publish.ps1", `\uFEFF${generatePublishScript()}`);
  zip.file("publish.cmd", generatePublishCmd());
  try {
    const signerResponse = await fetch(new URL("tools/aproject-distribution-sign.exe", window.location.href));
    if (!signerResponse.ok) throw new Error(`signer HTTP ${signerResponse.status}`);
    zip.file("tools/aproject-distribution-sign.exe", await signerResponse.arrayBuffer());
  } catch (error) {
    console.warn("Could not embed signer into pack; publish.cmd will download it", error);
  }
  zip.file("README.txt", [
    "A-Project Admin publish pack",
    "",
    "1) Unzip so publish.cmd sits next to pack/ and tools/.",
    "2) Run publish.cmd — hashes, drops stale manifests, signs, makes a local commit.",
    "   Stale manifests/*.json and their .sig are removed and committed.",
    exportNews
      ? "   news/index.json from this pack overwrites Distribution news."
      : "   news/ is left unchanged unless pack/news/index.json is present.",
    "3) Push yourself:",
    "     cd _repos\\distribution",
    "     git push origin HEAD",
    "",
    "No Rust. No auto-push.",
    "Needs: git, signing key in %USERPROFILE%\\.aproject\\",
    "Optional: gh only for local Release uploads.",
    "",
  ].join("\n"));

  const blob = await zip.generateAsync({ type: "blob" });
  const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-");
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = `a-project-publish-${stamp}.zip`;
  link.click();
  URL.revokeObjectURL(link.href);
  saveDraft();
  setStatus("Pack скачан", "publish.cmd + JSON", "ok");
  toast("Pack скачан — publish.cmd");
}

function setMainTab(tabId) {
  activeMainTab = tabId;
  for (const button of document.querySelectorAll(".main-tab")) {
    button.classList.toggle("is-active", button.dataset.mainTab === tabId);
  }
  for (const panel of document.querySelectorAll("[data-main-panel]")) {
    const active = panel.dataset.mainPanel === tabId;
    panel.classList.toggle("is-active", active);
    panel.hidden = !active;
  }
  if (tabId === "news") renderNews();
}

function setBuildTab(tabId) {
  activeBuildTab = tabId;
  for (const button of document.querySelectorAll(".build-tab")) {
    button.classList.toggle("is-active", button.dataset.buildTab === tabId);
  }
  for (const panel of document.querySelectorAll("[data-build-panel]")) {
    const active = panel.dataset.buildPanel === tabId;
    panel.classList.toggle("is-active", active);
    panel.hidden = !active;
  }
}

function wireUi() {
  $("btn-load").addEventListener("click", () => void importFromRemote());
  $("btn-pack").addEventListener("click", () => void exportPack());
  $("btn-add-build").addEventListener("click", addBuild);
  $("btn-add-server").addEventListener("click", addServer);
  $("btn-add-news").addEventListener("click", addNewsItem);
  $("news-source").addEventListener("input", () => {
    state.news.source = $("news-source").value;
    markNewsDirty();
    renderNewsPreview();
  });
  for (const button of document.querySelectorAll(".main-tab")) {
    button.addEventListener("click", () => setMainTab(button.dataset.mainTab));
  }
  for (const button of document.querySelectorAll(".build-tab")) {
    button.addEventListener("click", () => setBuildTab(button.dataset.buildTab));
  }
  $("btn-delete-build").addEventListener("click", deleteBuild);
  $("btn-pick-files").addEventListener("click", () => $("file-picker").click());
  $("btn-modrinth-search").addEventListener("click", () => void searchModrinth());
  $("modrinth-query").addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      void searchModrinth();
    }
  });
  $("btn-curseforge-search").addEventListener("click", () => void searchCurseForge());
  $("curseforge-query").addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      void searchCurseForge();
    }
  });
  $("cf-api-key").addEventListener("change", saveCurseForgeKey);
  $("cf-api-key").addEventListener("blur", saveCurseForgeKey);
  $("file-picker").addEventListener("change", () => {
    const files = [...($("file-picker").files || [])];
    if (files.length) void ingestLocalFiles(files);
    $("file-picker").value = "";
  });

  const dropzone = $("dropzone");
  dropzone.addEventListener("dragover", (event) => {
    event.preventDefault();
    dropzone.classList.add("dragover");
  });
  dropzone.addEventListener("dragleave", () => dropzone.classList.remove("dragover"));
  dropzone.addEventListener("drop", (event) => {
    event.preventDefault();
    dropzone.classList.remove("dragover");
    const files = [...(event.dataTransfer?.files || [])];
    if (files.length) void ingestLocalFiles(files);
  });

  ["gh-owner", "gh-repo", "gh-branch"].forEach((id) => {
    $(id).addEventListener("change", () => {
      refreshAllUrls();
      saveDraft();
    });
  });

  [
    "build-id", "build-version", "build-name", "build-description",
    "build-mc", "build-loader-type", "build-loader-version", "build-recommended",
    "build-manifest-url", "manifest-java",
  ].forEach((id) => {
    const node = $(id);
    node.addEventListener("change", () => {
      flushEditorToState();
      updateReleasePreview();
      renderBuildList();
      renderFiles();
    });
  });

  window.addEventListener("beforeunload", saveDraft);
}

function boot() {
  wireUi();
  setMainTab("builds");
  setBuildTab("info");
  loadCurseForgeKey();
  const restored = loadDraft();
  if (!restored) {
    state.catalog = emptyCatalog();
    state.manifests = Object.create(null);
    state.sources = Object.create(null);
    state.news = emptyNewsFeed();
    state.newsDirty = false;
    state.selectedId = "";
  }
  renderModrinthHits();
  renderCurseForgeHits();
  renderAll();
  setStatus(restored ? "Черновик восстановлен" : "Готово", restored ? "localStorage" : "");
}

boot();
