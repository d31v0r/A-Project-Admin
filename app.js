const DRAFT_KEY = "a-project-admin-draft-v1";
const ALLOWED_ROOTS = ["mods", "config", "resourcepacks", "shaderpacks", "defaultconfigs", "scripts"];

const state = {
  catalog: emptyCatalog(),
  manifests: Object.create(null),
  selectedId: "",
};

const $ = (id) => {
  const node = document.getElementById(id);
  if (!node) throw new Error(`Нет #${id}`);
  return node;
};

let toastTimer = 0;

function emptyCatalog() {
  return { schema_version: 1, builds: [] };
}

function emptyManifest(build) {
  return {
    schema_version: 1,
    id: build?.id || "",
    name: build?.name || "",
    version: build?.version || "1.0.0",
    minecraft_version: build?.minecraft_version || "1.20.1",
    loader: {
      type: "forge",
      version: build?.forge_version || "47.4.29",
    },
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
  toastTimer = window.setTimeout(() => { node.hidden = true; }, 3800);
}

function setStatus(text, meta = "", tone = "") {
  const status = $("status-text");
  status.textContent = text;
  status.className = tone;
  $("status-meta").textContent = meta;
}

function rawBase() {
  const owner = $("dist-owner").value.trim();
  const repo = $("dist-repo").value.trim();
  const branch = $("dist-branch").value.trim() || "main";
  return `https://raw.githubusercontent.com/${owner}/${repo}/${branch}`;
}

function defaultCatalogUrl() {
  return `${rawBase()}/catalog/index.json`;
}

function defaultManifestUrl(buildId) {
  return `${rawBase()}/manifests/${buildId}.json`;
}

function syncCatalogUrlField() {
  const field = $("catalog-url");
  if (!field.dataset.touched) field.value = defaultCatalogUrl();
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

function saveDraft() {
  const payload = {
    owner: $("dist-owner").value.trim(),
    repo: $("dist-repo").value.trim(),
    branch: $("dist-branch").value.trim(),
    catalogUrl: $("catalog-url").value.trim(),
    catalog: state.catalog,
    manifests: state.manifests,
    selectedId: state.selectedId,
    filesBaseUrl: $("files-base-url").value.trim(),
    filesRoot: $("files-root").value,
  };
  localStorage.setItem(DRAFT_KEY, JSON.stringify(payload));
  setStatus("Черновик сохранён", new Date().toLocaleTimeString("ru-RU"), "ok");
  toast("Черновик сохранён в localStorage");
}

function loadDraft() {
  const raw = localStorage.getItem(DRAFT_KEY);
  if (!raw) return false;
  try {
    const payload = JSON.parse(raw);
    if (payload.owner) $("dist-owner").value = payload.owner;
    if (payload.repo) $("dist-repo").value = payload.repo;
    if (payload.branch) $("dist-branch").value = payload.branch;
    syncCatalogUrlField();
    if (payload.catalogUrl) {
      $("catalog-url").value = payload.catalogUrl;
      $("catalog-url").dataset.touched = "1";
    }
    if (payload.filesBaseUrl) $("files-base-url").value = payload.filesBaseUrl;
    if (payload.filesRoot) $("files-root").value = payload.filesRoot;
    state.catalog = payload.catalog || emptyCatalog();
    state.manifests = payload.manifests || Object.create(null);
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
    meta.textContent = [
      build.id,
      build.version ? `v${build.version}` : null,
      build.recommended ? "рекоменд." : null,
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

function renderFiles() {
  const body = $("files-body");
  body.replaceChildren();
  const manifest = ensureManifest(state.selectedId);
  manifest.files.forEach((file, index) => {
    const row = document.createElement("tr");

    const pathCell = document.createElement("td");
    pathCell.className = "col-path";
    const pathInput = document.createElement("input");
    pathInput.value = file.path || "";
    pathInput.spellcheck = false;
    pathInput.addEventListener("input", () => { file.path = pathInput.value.trim(); });
    pathCell.append(pathInput);

    const urlCell = document.createElement("td");
    urlCell.className = "col-url";
    const urlInput = document.createElement("input");
    urlInput.type = "url";
    urlInput.value = file.url || "";
    urlInput.spellcheck = false;
    urlInput.placeholder = "https://…";
    urlInput.addEventListener("input", () => { file.url = urlInput.value.trim(); });
    urlCell.append(urlInput);

    const shaCell = document.createElement("td");
    shaCell.className = "col-sha";
    const shaInput = document.createElement("input");
    shaInput.value = file.sha256 || "";
    shaInput.spellcheck = false;
    shaInput.placeholder = "64 hex";
    shaInput.addEventListener("input", () => { file.sha256 = shaInput.value.trim().toLowerCase(); });
    shaCell.append(shaInput);

    const actions = document.createElement("td");
    actions.className = "col-actions";
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "ghost compact danger";
    remove.textContent = "×";
    remove.addEventListener("click", () => {
      manifest.files.splice(index, 1);
      renderFiles();
    });
    actions.append(remove);

    row.append(pathCell, urlCell, shaCell, actions);
    body.append(row);
  });
}

function fillEditor() {
  const build = selectedBuild();
  const empty = $("empty-state");
  const editor = $("editor");
  if (!build) {
    empty.hidden = false;
    editor.hidden = true;
    return;
  }
  empty.hidden = true;
  editor.hidden = false;
  const manifest = ensureManifest(build.id);

  $("build-id").value = build.id || "";
  $("build-version").value = build.version || "";
  $("build-name").value = build.name || "";
  $("build-description").value = build.description || "";
  $("build-mc").value = build.minecraft_version || "";
  $("build-forge").value = build.forge_version || "";
  $("build-manifest-url").value = build.manifest_url || defaultManifestUrl(build.id);
  $("build-recommended").checked = Boolean(build.recommended);
  $("manifest-java").value = String(manifest.java_major || 17);
  $("manifest-loader-type").value = manifest.loader?.type || "forge";
  renderFiles();
}

function flushEditorToState() {
  const build = selectedBuild();
  if (!build) return;
  const oldId = build.id;
  const nextId = $("build-id").value.trim();
  build.id = nextId;
  build.version = $("build-version").value.trim();
  build.name = $("build-name").value.trim();
  build.description = $("build-description").value.trim();
  build.minecraft_version = $("build-mc").value.trim();
  build.forge_version = $("build-forge").value.trim();
  build.manifest_url = $("build-manifest-url").value.trim() || defaultManifestUrl(nextId);
  build.recommended = $("build-recommended").checked;

  const manifest = ensureManifest(oldId);
  if (oldId !== nextId) {
    delete state.manifests[oldId];
    state.manifests[nextId] = manifest;
    state.selectedId = nextId;
  }
  manifest.id = nextId;
  manifest.name = build.name;
  manifest.version = build.version;
  manifest.minecraft_version = build.minecraft_version;
  manifest.loader = {
    type: $("manifest-loader-type").value.trim() || "forge",
    version: build.forge_version,
  };
  manifest.java_major = Number($("manifest-java").value) || 17;
  manifest.schema_version = 1;
}

function renderAll() {
  renderBuildList();
  fillEditor();
  const count = state.catalog.builds.length;
  const files = state.selectedId ? (state.manifests[state.selectedId]?.files?.length || 0) : 0;
  $("status-meta").textContent = count
    ? `сборок: ${count}${state.selectedId ? ` · файлов в манифесте: ${files}` : ""}`
    : "";
}

function addBuild() {
  flushEditorToState();
  let index = state.catalog.builds.length + 1;
  let id = `build${index}`;
  while (state.catalog.builds.some((entry) => entry.id === id)) {
    index += 1;
    id = `build${index}`;
  }
  const build = {
    id,
    name: `Сборка ${index}`,
    description: "",
    version: "1.0.0",
    minecraft_version: "1.20.1",
    forge_version: "47.4.29",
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
  state.catalog.builds = state.catalog.builds.filter((entry) => entry.id !== id);
  delete state.manifests[id];
  state.selectedId = state.catalog.builds[0]?.id || "";
  renderAll();
}

function syncManifestFromCatalog() {
  flushEditorToState();
  const build = selectedBuild();
  if (!build) return;
  const manifest = ensureManifest(build.id);
  manifest.id = build.id;
  manifest.name = build.name;
  manifest.version = build.version;
  manifest.minecraft_version = build.minecraft_version;
  manifest.loader = {
    type: $("manifest-loader-type").value.trim() || "forge",
    version: build.forge_version,
  };
  fillEditor();
  toast("Поля манифеста синхронизированы с каталогом");
}

function addEmptyFile() {
  flushEditorToState();
  const manifest = ensureManifest(state.selectedId);
  const root = $("files-root").value;
  manifest.files.push({
    path: root === "mods" ? "mods/example.jar" : `${root}/example`,
    url: "",
    sha256: "",
  });
  renderFiles();
}

function joinUrl(base, filename) {
  const trimmed = (base || "").trim();
  if (!trimmed) return "";
  if (trimmed.endsWith("/")) return trimmed + filename;
  return `${trimmed}/${filename}`;
}

function suggestPath(filename, root) {
  const safe = filename.replace(/\\/g, "/").split("/").pop();
  if (root === "mods" && !safe.toLowerCase().endsWith(".jar")) {
    return `mods/${safe}.jar`;
  }
  return `${root}/${safe}`;
}

async function sha256Hex(buffer) {
  const digest = await crypto.subtle.digest("SHA-256", buffer);
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function ingestLocalFiles(fileList) {
  flushEditorToState();
  if (!state.selectedId) {
    toast("Сначала выбери сборку", true);
    return;
  }
  const manifest = ensureManifest(state.selectedId);
  const root = $("files-root").value;
  const baseUrl = $("files-base-url").value.trim();
  for (const file of fileList) {
    const buffer = await file.arrayBuffer();
    const hash = await sha256Hex(buffer);
    const path = suggestPath(file.name, root);
    const url = joinUrl(baseUrl, file.name);
    const existing = manifest.files.find((entry) => entry.path === path || entry.sha256 === hash);
    if (existing) {
      existing.path = path;
      existing.sha256 = hash;
      if (url) existing.url = url;
    } else {
      manifest.files.push({ path, url, sha256: hash });
    }
  }
  renderFiles();
  setStatus("SHA-256 посчитан", `${fileList.length} файл(ов)`, "ok");
  toast(`Добавлено/обновлено файлов: ${fileList.length}`);
}

function isHttpsUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === "https:";
  } catch {
    return false;
  }
}

function validateManagedPath(value) {
  if (!value || value.includes("\\") || value.includes(":") || value.startsWith("/")) {
    return `Недопустимый path: ${value}`;
  }
  const parts = value.split("/");
  if (parts.length < 2 || parts.some((part) => !part || part === "." || part === "..")) {
    return `path должен быть внутри разрешённой папки: ${value}`;
  }
  const root = parts[0].toLowerCase();
  if (!ALLOWED_ROOTS.includes(root)) {
    return `Корень path должен быть один из: ${ALLOWED_ROOTS.join(", ")}`;
  }
  if (root === "mods" && !value.toLowerCase().endsWith(".jar")) {
    return `mods/* должен быть .jar: ${value}`;
  }
  return "";
}

function validateAll() {
  flushEditorToState();
  const problems = [];
  if (state.catalog.schema_version !== 1) problems.push("catalog.schema_version должен быть 1");
  if (!state.catalog.builds.length) problems.push("В каталоге нет сборок");
  if (state.catalog.builds.length > 100) problems.push("Слишком много сборок (>100)");

  const ids = new Set();
  for (const build of state.catalog.builds) {
    if (!build.id || build.id.length > 48 || !/^[A-Za-z0-9_-]+$/.test(build.id)) {
      problems.push(`Некорректный ID сборки: ${build.id}`);
    }
    if (ids.has((build.id || "").toLowerCase())) problems.push(`Дубликат ID: ${build.id}`);
    ids.add((build.id || "").toLowerCase());
    if (!build.name?.trim()) problems.push(`Пустое имя у ${build.id}`);
    if (!build.version?.trim()) problems.push(`Нет version у ${build.id}`);
    if (!build.minecraft_version?.trim()) problems.push(`Нет minecraft_version у ${build.id}`);
    if (!build.forge_version?.trim()) problems.push(`Нет forge_version у ${build.id}`);
    if (!build.manifest_url?.trim() || !isHttpsUrl(build.manifest_url)) {
      problems.push(`manifest_url должен быть HTTPS у ${build.id}`);
    }

    const manifest = state.manifests[build.id];
    if (!manifest) {
      problems.push(`Нет манифеста для ${build.id}`);
      continue;
    }
    if (manifest.schema_version !== 1) problems.push(`manifest.schema_version у ${build.id} ≠ 1`);
    if (manifest.id !== build.id) problems.push(`manifest.id ≠ catalog id у ${build.id}`);
    if (manifest.version !== build.version) problems.push(`version каталога/манифеста расходится у ${build.id}`);
    if (manifest.minecraft_version !== build.minecraft_version) {
      problems.push(`minecraft_version расходится у ${build.id}`);
    }
    if ((manifest.loader?.version || "") !== build.forge_version) {
      problems.push(`forge/loader.version расходится у ${build.id}`);
    }
    if (!manifest.files) continue;
    if (manifest.files.length > 2000) problems.push(`Слишком много файлов у ${build.id}`);
    const paths = new Set();
    for (const file of manifest.files) {
      const pathError = validateManagedPath(file.path || "");
      if (pathError) problems.push(`${build.id}: ${pathError}`);
      if (paths.has((file.path || "").toLowerCase())) problems.push(`${build.id}: дубликат path ${file.path}`);
      paths.add((file.path || "").toLowerCase());
      if (!isHttpsUrl(file.url || "")) problems.push(`${build.id}: URL не HTTPS (${file.path})`);
      if (!/^[0-9a-f]{64}$/.test(file.sha256 || "")) {
        problems.push(`${build.id}: sha256 должен быть 64 hex (${file.path})`);
      }
    }
  }

  if (problems.length) {
    setStatus("Есть ошибки", `${problems.length}`, "bad");
    toast(problems.slice(0, 3).join(" · ") + (problems.length > 3 ? ` · ещё ${problems.length - 3}` : ""), true);
    console.warn("A-Project Admin validation", problems);
    return problems;
  }
  setStatus("Проверка ок", `${state.catalog.builds.length} сборок`, "ok");
  toast("Проверка пройдена");
  return [];
}

async function fetchJson(url) {
  const response = await fetch(url, { cache: "no-store" });
  if (!response.ok) throw new Error(`HTTP ${response.status} для ${url}`);
  return response.json();
}

async function importFromRemote() {
  flushEditorToState();
  const catalogUrl = $("catalog-url").value.trim() || defaultCatalogUrl();
  setStatus("Импорт…", catalogUrl);
  try {
    const catalog = await fetchJson(catalogUrl);
    if (!Array.isArray(catalog.builds)) throw new Error("В каталоге нет builds[]");
    const manifests = Object.create(null);
    for (const build of catalog.builds) {
      const manifestUrl = build.manifest_url || defaultManifestUrl(build.id);
      try {
        manifests[build.id] = await fetchJson(manifestUrl);
      } catch (error) {
        manifests[build.id] = emptyManifest(build);
        console.warn(error);
        toast(`Манифест ${build.id} не загрузился — создан черновик`, true);
      }
    }
    state.catalog = {
      schema_version: catalog.schema_version || 1,
      builds: catalog.builds,
    };
    state.manifests = manifests;
    state.selectedId = catalog.builds[0]?.id || "";
    renderAll();
    setStatus("Импорт готов", catalogUrl, "ok");
    toast(`Импортировано сборок: ${catalog.builds.length}`);
  } catch (error) {
    setStatus("Импорт не удался", "", "bad");
    toast(String(error), true);
  }
}

function stableStringify(value) {
  return `${JSON.stringify(value, null, 2)}\n`;
}

async function exportZip() {
  flushEditorToState();
  const problems = validateAll();
  if (problems.length && !window.confirm("Есть ошибки валидации. Всё равно скачать ZIP?")) return;
  if (typeof JSZip === "undefined") {
    toast("JSZip не загрузился", true);
    return;
  }

  const zip = new JSZip();
  zip.file("catalog/index.json", stableStringify(state.catalog));
  for (const build of state.catalog.builds) {
    const manifest = ensureManifest(build.id);
    zip.file(`manifests/${build.id}.json`, stableStringify(manifest));
  }
  zip.file(
    "README-NEXT.txt",
    [
      "A-Project Admin ничего не публикует сама.",
      "",
      "1) Распакуй JSON в репозиторий A-Project-Distribution.",
      "2) Залей бинарники модов/конфигов на HTTPS (Releases/CDN/свой хост).",
      "3) Из репо лаунчера подпиши локально:",
      "   .\\tools\\sign-distribution.ps1 -DistributionPath <path-to-distribution>",
      "4) Закоммить JSON вместе с .sig своим git push.",
      "",
      "В ZIP нет .sig и нет ключей — так и задумано.",
      "",
    ].join("\n")
  );

  const blob = await zip.generateAsync({ type: "blob" });
  const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-");
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = `a-project-distribution-${stamp}.zip`;
  link.click();
  URL.revokeObjectURL(link.href);
  setStatus("ZIP скачан", "без .sig", "ok");
  toast("ZIP готов. Дальше локальная подпись.");
}

function wireUi() {
  syncCatalogUrlField();
  ["dist-owner", "dist-repo", "dist-branch"].forEach((id) => {
    $(id).addEventListener("input", syncCatalogUrlField);
  });
  $("catalog-url").addEventListener("input", () => {
    $("catalog-url").dataset.touched = "1";
  });

  $("btn-import").addEventListener("click", () => void importFromRemote());
  $("btn-validate").addEventListener("click", () => validateAll());
  $("btn-save-draft").addEventListener("click", saveDraft);
  $("btn-export").addEventListener("click", () => void exportZip());
  $("btn-add-build").addEventListener("click", addBuild);
  $("btn-delete-build").addEventListener("click", deleteBuild);
  $("btn-sync-from-catalog").addEventListener("click", syncManifestFromCatalog);
  $("btn-add-file").addEventListener("click", addEmptyFile);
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

  [
    "build-id", "build-version", "build-name", "build-description",
    "build-mc", "build-forge", "build-manifest-url", "build-recommended",
    "manifest-java", "manifest-loader-type",
  ].forEach((id) => {
    const node = $(id);
    const eventName = node.type === "checkbox" ? "change" : "change";
    node.addEventListener(eventName, () => {
      flushEditorToState();
      renderBuildList();
    });
  });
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
