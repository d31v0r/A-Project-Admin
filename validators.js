function isModrinthUrl(url) {
  try {
    const host = new URL(url).hostname.toLowerCase();
    return host === "cdn.modrinth.com" || host.endsWith(".modrinth.com");
  } catch {
    return false;
  }
}

function isCurseForgeUrl(url) {
  try {
    const host = new URL(url).hostname.toLowerCase();
    return host === "forgecdn.net" || host.endsWith(".forgecdn.net");
  } catch {
    return false;
  }
}

function isCdnDownloadUrl(url) {
  return isModrinthUrl(url) || isCurseForgeUrl(url);
}

function httpsUrlProblem(value, label) {
  let parsed;
  try {
    parsed = new URL(String(value || "").trim());
  } catch {
    return `${label}: нужен HTTPS URL`;
  }
  if (parsed.protocol !== "https:") return `${label}: нужен HTTPS URL`;
  const host = parsed.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (host === "localhost" || host === "127.0.0.1" || host === "::1") {
    return `${label}: локальный адрес запрещён`;
  }
  if (parsed.username || parsed.password) return `${label}: URL с логином запрещён`;
  return "";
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
  if (!["mods", "config", "resourcepacks", "shaderpacks", "defaultconfigs", "scripts"].includes(root)) {
    return `Нельзя класть в ${root}/`;
  }
  if (root === "mods" && !value.toLowerCase().endsWith(".jar")) return "В mods/ нужен .jar";
  return "";
}

function sha256ExportProblem(sha, url) {
  if (/^[0-9a-f]{64}$/.test(String(sha || ""))) return "";
  if (isCdnDownloadUrl(url) && (!sha || sha === "pending")) return "";
  return isCdnDownloadUrl(url) ? "нет SHA у" : "локальный файл без SHA-256";
}

function collectExportProblems(catalog, manifests) {
  const problems = [];
  const builds = Array.isArray(catalog?.builds) ? catalog.builds : [];
  if (!builds.length) problems.push("Нет ни одной сборки");
  if (builds.filter((build) => build?.recommended === true).length > 1) {
    problems.push("В каталоге больше одной рекомендованной сборки");
  }

  const ids = new Set();
  for (const build of builds) {
    const id = String(build?.id || "");
    if (!/^[A-Za-z0-9_-]{1,48}$/.test(id)) problems.push(`Странный ID: ${id}`);
    if (id && ids.has(id.toLowerCase())) problems.push(`Дубликат ID: ${id}`);
    if (id) ids.add(id.toLowerCase());
    if (!String(build?.name || "").trim()) problems.push(`Нет названия у ${id}`);
    if (!/^[0-9A-Za-z.+\-]{1,32}$/.test(String(build?.version || ""))) {
      problems.push(`Некорректная версия у ${id}`);
    }
    if (!/^[0-9.+\-]{1,32}$/.test(String(build?.minecraft_version || ""))) {
      problems.push(`Некорректная версия Minecraft у ${id}`);
    }
    const loaderType = String(build?.loader?.type || "forge").toLowerCase();
    const loaderVersion = String(build?.loader?.version || build?.forge_version || "47.4.29").trim() || "47.4.29";
    if (loaderType !== "forge" && loaderType !== "neoforge" && loaderType !== "fabric") {
      problems.push(`Неизвестный loader у ${id}`);
    }
    if (!/^[0-9.+\-]{1,32}$/.test(loaderVersion)) {
      problems.push(`Некорректная версия loader у ${id}`);
    }

    const manifestUrlError = httpsUrlProblem(build?.manifest_url, `${id}: manifest`);
    if (manifestUrlError) problems.push(manifestUrlError);

    const manifest = manifests?.[id];
    if (!manifest) {
      problems.push(`Нет манифеста у ${id}`);
      continue;
    }
    const files = Array.isArray(manifest.files) ? manifest.files : [];
    if (!files.length) problems.push(`В сборке ${id} нет файлов`);
    const paths = new Set();
    for (const file of files) {
      const pathError = validateManagedPath(file.path || "");
      if (pathError) problems.push(`${id}: ${pathError}`);
      const pathKey = String(file.path || "").toLowerCase();
      if (pathKey && paths.has(pathKey)) problems.push(`${id}: повтор ${file.path}`);
      if (pathKey) paths.add(pathKey);
      const urlError = httpsUrlProblem(file.url, `${id}: ${file.path}`);
      if (urlError) problems.push(urlError);
      const shaError = sha256ExportProblem(file.sha256, file.url || "");
      if (shaError) problems.push(`${id}: ${shaError} ${file.path}`);
    }
  }
  return problems;
}
