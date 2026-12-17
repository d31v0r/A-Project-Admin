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

const MAX_MANIFEST_SERVERS = 16;
const MAX_SERVER_NAME_CHARS = 64;
const MAX_SERVER_ADDRESS_CHARS = 253;

function reorderList(items, fromIndex, toIndex) {
  const list = Array.isArray(items) ? items.slice() : [];
  if (
    !Number.isInteger(fromIndex)
    || !Number.isInteger(toIndex)
    || fromIndex < 0
    || toIndex < 0
    || fromIndex >= list.length
    || toIndex >= list.length
    || fromIndex === toIndex
  ) {
    return list;
  }
  const [item] = list.splice(fromIndex, 1);
  list.splice(toIndex, 0, item);
  return list;
}

const MAX_NEWS_ITEMS = 50;
const MAX_NEWS_ID_CHARS = 64;
const MAX_NEWS_TITLE_CHARS = 160;
const MAX_NEWS_BODY_CHARS = 4000;
const MAX_NEWS_AUTHOR_CHARS = 64;

function validateNewsFeed(document) {
  const problems = [];
  const feed = document && typeof document === "object" ? document : {};
  if (Number(feed.schema_version) !== 1) {
    problems.push("Лента новостей: нужна schema_version 1");
  }
  const items = Array.isArray(feed.items) ? feed.items : [];
  if (items.length > MAX_NEWS_ITEMS) {
    problems.push(`Лента новостей: слишком много записей (максимум ${MAX_NEWS_ITEMS})`);
  }
  const ids = new Set();
  for (const entry of items) {
    const id = String(entry?.id || "").trim();
    const title = String(entry?.title || "").trim();
    const body = String(entry?.body || "").trim();
    const author = String(entry?.author || "");
    if (!id || [...id].length > MAX_NEWS_ID_CHARS) {
      problems.push(`Новость: некорректный id (${entry?.id || "пусто"})`);
    }
    if (id && ids.has(id.toLowerCase())) problems.push(`Новость: повтор id ${id}`);
    if (id) ids.add(id.toLowerCase());
    if (!title || [...title].length > MAX_NEWS_TITLE_CHARS) {
      problems.push(`Новость ${id || "?"}: некорректный заголовок`);
    }
    if (!body || [...body].length > MAX_NEWS_BODY_CHARS) {
      problems.push(`Новость ${id || "?"}: некорректный текст`);
    }
    if ([...author].length > MAX_NEWS_AUTHOR_CHARS) {
      problems.push(`Новость ${id || "?"}: слишком длинный автор`);
    }
    const url = String(entry?.url || "").trim();
    if (url) {
      const urlError = httpsUrlProblem(url, `Новость ${id || "?"}: ссылка`);
      if (urlError) problems.push(urlError);
    }
  }
  return problems;
}

function validateManifestServers(servers) {
  const problems = [];
  const list = Array.isArray(servers) ? servers : [];
  if (list.length > MAX_MANIFEST_SERVERS) {
    problems.push(`Слишком много серверов (максимум ${MAX_MANIFEST_SERVERS})`);
    return problems;
  }
  const names = new Set();
  for (const server of list) {
    const name = String(server?.name || "").trim();
    const address = String(server?.address || "").trim();
    const port = Number(server?.port);
    if (!name || [...name].length > MAX_SERVER_NAME_CHARS) {
      problems.push(`Некорректное имя сервера: ${server?.name || "(пусто)"}`);
    }
    if (
      !address
      || [...address].length > MAX_SERVER_ADDRESS_CHARS
      || /\s/.test(address)
    ) {
      problems.push(`Некорректный адрес сервера: ${server?.address || "(пусто)"}`);
    }
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      problems.push(`Некорректный порт у ${name || "сервера"}: ${server?.port}`);
    }
    const nameKey = name.toLowerCase();
    if (nameKey && names.has(nameKey)) problems.push(`Повтор сервера: ${name}`);
    if (nameKey) names.add(nameKey);
  }
  return problems;
}

function collectExportProblems(catalog, manifests, news) {
  const problems = [];
  const builds = Array.isArray(catalog?.builds) ? catalog.builds : [];
  if (!builds.length) problems.push("Нет ни одной сборки");
  if (builds.filter((build) => build?.recommended === true).length > 1) {
    problems.push("В каталоге больше одной рекомендованной сборки");
  }
  if (news != null) {
    for (const line of validateNewsFeed(news)) problems.push(line);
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
    for (const line of validateManifestServers(manifest.servers)) {
      problems.push(`${id}: ${line}`);
    }
  }
  return problems;
}
