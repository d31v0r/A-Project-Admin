const DRAFT_KEY = "a-project-admin-draft-v3";
const ALLOWED_ROOTS = ["mods", "config", "resourcepacks", "shaderpacks", "defaultconfigs", "scripts"];
const KNOWN_LOADERS = ["forge", "neoforge", "fabric"];

const state = {
  catalog: emptyCatalog(),
  manifests: Object.create(null),
  selectedId: "",
  blobs: Object.create(null),
};

const $ = (id) => {
  const node = document.getElementById(id);
  if (!node) throw new Error(`Нет #${id}`);
  return node;
};

let toastTimer = 0;

function emptyCatalog() {
  return { schema_version: 2, builds: [] };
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
  return state.manifests[buildId];
}

function selectedBuild() {
  return state.catalog.builds.find((entry) => entry.id === state.selectedId) || null;
}

function blobKey(buildId, path) {
  return `${buildId}::${path}`;
}

function saveDraft() {
  flushEditorToState();
  const payload = {
    owner: owner(),
    repo: repo(),
    branch: branch(),
    catalog: state.catalog,
    manifests: state.manifests,
    selectedId: state.selectedId,
    filesRoot: $("files-root").value,
  };
  localStorage.setItem(DRAFT_KEY, JSON.stringify(payload));
  setStatus("Черновик сохранён", new Date().toLocaleTimeString("ru-RU"), "ok");
  toast("Черновик сохранён в этом браузере");
}

function loadDraft() {
  const raw = localStorage.getItem(DRAFT_KEY) || localStorage.getItem("a-project-admin-draft-v2");
  if (!raw) return false;
  try {
    const payload = JSON.parse(raw);
    if (payload.owner) $("gh-owner").value = payload.owner;
    if (payload.repo) $("gh-repo").value = payload.repo;
    if (payload.branch) $("gh-branch").value = payload.branch;
    if (payload.filesRoot) $("files-root").value = payload.filesRoot;
    state.catalog = normalizeCatalog(payload.catalog || emptyCatalog());
    state.manifests = payload.manifests || Object.create(null);
    for (const build of state.catalog.builds) {
      const manifest = state.manifests[build.id] || emptyManifest(build);
      manifest.loader = { ...loaderOf(build) };
      state.manifests[build.id] = manifest;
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
    const loader = loaderOf(build);
    meta.textContent = [
      build.id,
      build.version ? `v${build.version}` : null,
      `${loader.type} ${loader.version}`,
      `${files} файлов`,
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
      manifest.files.splice(index, 1);
      renderFiles();
      renderBuildList();
    });
    top.append(title, remove);

    const meta = document.createElement("div");
    meta.className = "file-card-meta";
    const root = (file.path || "").split("/")[0] || "mods";
    const blob = state.blobs[blobKey(build.id, file.path)];
    meta.textContent = [
      root,
      blob ? formatBytes(blob.size) : "из GitHub",
      file.sha256 ? `SHA ${file.sha256.slice(0, 8)}…` : "нет хэша",
    ].join(" · ");

    const where = document.createElement("div");
    where.className = "file-card-where";
    where.textContent = `Release ${releaseTag(build)} → ${(file.path || "").split("/").pop()}`;

    card.append(top, meta, where);
    list.append(card);
  }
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
    for (const [key, blob] of Object.entries(state.blobs)) {
      if (key.startsWith(`${oldId}::`)) {
        nextBlobs[`${nextId}::${key.slice(oldId.length + 2)}`] = blob;
      } else {
        nextBlobs[key] = blob;
      }
    }
    state.blobs = nextBlobs;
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

  for (const file of manifest.files) {
    const filename = (file.path || "").split("/").pop();
    if (filename) file.url = releaseFileUrl(build, filename);
  }
}

function refreshAllUrls() {
  flushEditorToState();
  for (const build of state.catalog.builds) {
    build.manifest_url = defaultManifestUrl(build.id);
    const manifest = ensureManifest(build.id);
    for (const file of manifest.files) {
      const filename = (file.path || "").split("/").pop();
      if (filename) file.url = releaseFileUrl(build, filename);
    }
  }
  fillEditor();
  renderBuildList();
  updateReleasePreview();
}

function renderAll() {
  renderBuildList();
  fillEditor();
  const count = state.catalog.builds.length;
  const files = state.selectedId ? (state.manifests[state.selectedId]?.files?.length || 0) : 0;
  $("status-meta").textContent = count ? `сборок: ${count}${state.selectedId ? ` · файлов: ${files}` : ""}` : "";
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
    const existing = manifest.files.find((entry) => entry.path === path);
    if (existing) {
      existing.sha256 = hash;
      existing.url = url;
    } else {
      manifest.files.push({ path, url, sha256: hash });
    }
    state.blobs[blobKey(build.id, path)] = {
      name: filename,
      size: file.size,
      buffer,
    };
  }

  renderFiles();
  renderBuildList();
  updateReleasePreview();
  setStatus("Файлы добавлены", `${fileList.length}`, "ok");
  toast(`Готово: ${fileList.length}. Ссылки на Release уже проставлены.`);
}

function isHttpsUrl(value) {
  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
}

function validateManagedPath(value) {
  if (!value || value.includes("\\") || value.includes(":") || value.startsWith("/")) {
    return `Плохой путь: ${value}`;
  }
  const parts = value.split("/");
  if (parts.length < 2 || parts.some((part) => !part || part === "." || part === "..")) {
    return `Путь должен быть внутри папки: ${value}`;
  }
  const root = parts[0].toLowerCase();
  if (!ALLOWED_ROOTS.includes(root)) return `Нельзя класть в ${root}/`;
  if (root === "mods" && !value.toLowerCase().endsWith(".jar")) return `В mods/ нужен .jar`;
  return "";
}

function validateAll() {
  flushEditorToState();
  refreshAllUrls();
  const problems = [];
  if (!state.catalog.builds.length) problems.push("Нет ни одной сборки");

  const ids = new Set();
  for (const build of state.catalog.builds) {
    if (!build.id || build.id.length > 48 || !/^[A-Za-z0-9_-]+$/.test(build.id)) {
      problems.push(`Странный ID: ${build.id}`);
    }
    if (ids.has(build.id.toLowerCase())) problems.push(`Дубликат ID: ${build.id}`);
    ids.add(build.id.toLowerCase());
    if (!build.name?.trim()) problems.push(`Нет названия у ${build.id}`);
    if (!build.version?.trim()) problems.push(`Нет версии у ${build.id}`);
    const loader = loaderOf(build);
    if (!KNOWN_LOADERS.includes(loader.type)) problems.push(`Неизвестный loader у ${build.id}`);
    if (!loader.version?.trim()) problems.push(`Нет версии loader у ${build.id}`);

    const manifest = state.manifests[build.id];
    if (!manifest) {
      problems.push(`Нет манифеста у ${build.id}`);
      continue;
    }
    if (!manifest.files.length) problems.push(`В сборке ${build.id} нет файлов`);
    const paths = new Set();
    for (const file of manifest.files) {
      const pathError = validateManagedPath(file.path || "");
      if (pathError) problems.push(`${build.id}: ${pathError}`);
      if (paths.has((file.path || "").toLowerCase())) problems.push(`${build.id}: повтор ${file.path}`);
      paths.add((file.path || "").toLowerCase());
      if (!isHttpsUrl(file.url || "")) problems.push(`${build.id}: нет HTTPS URL у ${file.path}`);
      if (!/^[0-9a-f]{64}$/.test(file.sha256 || "")) problems.push(`${build.id}: нет SHA у ${file.path}`);
    }
  }

  if (problems.length) {
    setStatus("Нужно поправить", `${problems.length}`, "bad");
    toast(problems[0] + (problems.length > 1 ? ` (+${problems.length - 1})` : ""), true);
    console.warn(problems);
    return problems;
  }
  setStatus("Всё ок", `${state.catalog.builds.length} сборок`, "ok");
  return [];
}

async function fetchJson(url) {
  const response = await fetch(url, { cache: "no-store" });
  if (!response.ok) throw new Error(`Не удалось загрузить (${response.status})`);
  return response.json();
}

async function importFromRemote() {
  flushEditorToState();
  const catalogUrl = defaultCatalogUrl();
  setStatus("Загрузка…", catalogUrl);
  try {
    const catalog = await fetchJson(catalogUrl);
    if (!Array.isArray(catalog.builds)) throw new Error("В каталоге нет списка сборок");
    const manifests = Object.create(null);
    for (const build of catalog.builds) {
      const manifestUrl = build.manifest_url || defaultManifestUrl(build.id);
      try {
        manifests[build.id] = await fetchJson(manifestUrl);
      } catch {
        manifests[build.id] = emptyManifest(build);
        toast(`Манифест ${build.id} не найден — будет новый`, true);
      }
    }
    state.catalog = normalizeCatalog({
      schema_version: 2,
      builds: catalog.builds,
    });
    for (const build of state.catalog.builds) {
      const manifest = manifests[build.id] || emptyManifest(build);
      manifest.loader = { ...loaderOf(build) };
      manifests[build.id] = manifest;
    }
    state.manifests = manifests;
    state.blobs = Object.create(null);
    state.selectedId = state.catalog.builds[0]?.id || "";
    refreshAllUrls();
    renderAll();
    setStatus("Загружено", `${state.catalog.builds.length} сборок`, "ok");
    toast("Текущее состояние подтянуто с GitHub");
  } catch (error) {
    setStatus("Не загрузилось", "", "bad");
    toast(String(error.message || error), true);
  }
}

function stableStringify(value) {
  return `${JSON.stringify(value, null, 2)}\n`;
}

async function exportPack() {
  flushEditorToState();
  refreshAllUrls();
  const problems = validateAll();
  if (problems.length) return;
  if (typeof JSZip === "undefined") {
    toast("Не загрузился упаковщик ZIP", true);
    return;
  }

  normalizeCatalog(state.catalog);
  const zip = new JSZip();
  zip.file("distribution/catalog/index.json", stableStringify(state.catalog));

  for (const build of state.catalog.builds) {
    const manifest = ensureManifest(build.id);
    manifest.loader = { ...loaderOf(build) };
    zip.file(`distribution/manifests/${build.id}.json`, stableStringify(manifest));
    const tag = releaseTag(build);
    for (const file of manifest.files) {
      const filename = file.path.split("/").pop();
      const blob = state.blobs[blobKey(build.id, file.path)];
      if (blob?.buffer) {
        zip.file(`upload-to-release/${tag}/${filename}`, blob.buffer);
      }
    }
  }

  const steps = [
    "A-Project Admin — next steps",
    "",
    "This site never publishes to GitHub by itself.",
    "Exported catalog uses schema_version 2 with loader { type, version }.",
    "",
    "1) Create a GitHub Release in the Distribution repository.",
    "   Tag name = folder name under upload-to-release/ (example: main-1.0.0).",
    "2) Upload EVERY file from that folder into the release assets (keep exact names).",
    "3) Copy the distribution/ folder into your local A-Project-Distribution clone.",
    "4) Sign JSON from the launcher repository:",
    "   .\\tools\\sign-distribution.ps1 -DistributionPath <path-to-Distribution>",
    "5) Commit JSON + .sig together, then git push.",
    "",
    "File URLs in manifests already point to:",
    `https://github.com/${owner()}/${repo()}/releases/download/<tag>/<filename>`,
    "",
  ];
  zip.file("HOW-TO-UPLOAD.txt", steps.join("\n"));
  zip.file("КАК-ЗАЛИТЬ.txt", steps.join("\n"));

  const blob = await zip.generateAsync({ type: "blob" });
  const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-");
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = `a-project-pack-${stamp}.zip`;
  link.click();
  URL.revokeObjectURL(link.href);
  saveDraft();
  setStatus("Пакет скачан", "JSON + файлы для Release", "ok");
  toast("Скачан пакет. Дальше — Release и локальная подпись.");
}

function wireUi() {
  $("btn-load").addEventListener("click", () => void importFromRemote());
  $("btn-pack").addEventListener("click", () => void exportPack());
  $("btn-add-build").addEventListener("click", addBuild);
  $("btn-delete-build").addEventListener("click", deleteBuild);
  $("btn-pick-files").addEventListener("click", () => $("file-picker").click());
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
  const restored = loadDraft();
  if (!restored) {
    state.catalog = emptyCatalog();
    state.manifests = Object.create(null);
    state.selectedId = "";
  }
  renderAll();
  setStatus(restored ? "Черновик восстановлен" : "Готово", restored ? "localStorage" : "");
}

boot();
