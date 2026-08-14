import * as acorn from "acorn";
import { ScratchSkillError } from "../project/errors.js";

const staticModuleValue = node => {
  if (!node) return undefined;
  if (node.type === "Literal") return node.value;
  if (node.type === "TemplateLiteral" && node.expressions.length === 0) return node.quasis.map(item => item.value.cooked).join("");
  if (node.type === "UnaryExpression" && ["+", "-", "!"].includes(node.operator)) {
    const value = staticModuleValue(node.argument);
    if (value === undefined) return undefined;
    if (node.operator === "+") return Number(value);
    if (node.operator === "-") return -Number(value);
    return !value;
  }
  if (node.type === "ArrayExpression") return node.elements.map(staticModuleValue);
  if (node.type === "ObjectExpression") {
    const result = {};
    for (const property of node.properties) {
      if (property.type !== "Property" || property.kind !== "init") continue;
      const key = property.computed ? staticModuleValue(property.key) : property.key.name ?? property.key.value;
      const value = staticModuleValue(property.value);
      if (key !== undefined && value !== undefined) result[key] = value;
    }
    return result;
  }
  return undefined;
};

const parseStaticModuleDefault = source => {
  const program = acorn.parse(source, { ecmaVersion: "latest", sourceType: "module" });
  const declaration = program.body.find(item => item.type === "ExportDefaultDeclaration")?.declaration;
  const value = staticModuleValue(declaration);
  if (!Array.isArray(value)) throw new Error("The catalog module does not statically export an array.");
  return value;
};

const providers = {
  "02engine": {
    name: "02Engine",
    catalogUrl: "https://extensions.02engine.02studio.xyz/extensions.json",
    map: data => (data.extensions || []).map(item => ({
      id: item.id,
      name: item.name,
      description: item.description || "",
      url: `https://extensions.02engine.02studio.xyz/extension/${item.slug}.js`,
      docsUrl: null,
      scratchCompatible: item.scratchCompatible === true
    }))
  },
  turbowarp: {
    name: "TurboWarp",
    catalogUrl: "https://extensions.turbowarp.org/generated-metadata/extensions-v0.json",
    map: data => (data.extensions || []).map(item => ({
      id: item.id,
      name: item.name,
      description: item.description || "",
      url: `https://extensions.turbowarp.org/${item.slug}.js`,
      docsUrl: item.docs ? `https://extensions.turbowarp.org/${item.slug}` : null,
      scratchCompatible: item.scratchCompatible === true
    }))
  },
  astra: {
    name: "AstraEditor",
    catalogUrl: "https://editors.astras.top/extensions/generated-metadata/extensions-v0.json",
    map: data => (data.extensions || []).map(item => ({
      id: item.id,
      name: item.name,
      description: item.description || "",
      url: `https://editors.astras.top/extensions/${item.slug}.js`,
      docsUrl: item.docs ? `https://editors.astras.top/extensions/${item.slug}` : null,
      scratchCompatible: item.scratchCompatible === true
    }))
  },
  mist: {
    name: "Mist",
    catalogUrl: "https://mistiumextensions.02studio.xyz/generated-metadata/extensions-v0.json",
    map: data => (data.extensions || []).map(item => ({
      id: item.id,
      name: item.name,
      description: item.description || "",
      url: `https://mistiumextensions.02studio.xyz/featured/${item.name}.js`,
      docsUrl: null,
      scratchCompatible: item.scratchCompatible === true
    }))
  },
  penguinmod: {
    name: "PenguinMod",
    catalogUrl: "https://raw.githubusercontent.com/PenguinMod/PenguinMod-ExtensionsGallery/main/src/lib/extensions.js",
    format: "module",
    map: data => (data || []).map(item => ({
      id: item.id || item.name,
      name: item.name,
      description: item.description || "",
      url: `https://extensions.penguinmod.com/extensions/${item.code}`,
      docsUrl: null,
      scratchCompatible: item.scratchCompatible !== false
    }))
  },
  sharkpool: {
    name: "SharkPool",
    catalogUrl: "https://sharkpoolextensions.02studio.xyz/Gallery%20Files/Extension-Keys.json",
    map: data => Object.entries(data.extensions || {}).map(([id, item]) => ({
      id,
      name: id,
      description: item.desc || "",
      url: `https://sharkpoolextensions.02studio.xyz/extension-code/${item.url}`,
      docsUrl: null,
      scratchCompatible: true
    }))
  }
};

const fetchLimited = async (url, { fetchImpl = globalThis.fetch, timeoutMs = 15000, maxBytes = 5 * 1024 * 1024 } = {}) => {
  if (typeof fetchImpl !== "function") throw new ScratchSkillError("FETCH_UNAVAILABLE", "This Node runtime does not provide fetch().");
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchImpl(url, { signal: controller.signal, headers: { "user-agent": "scratch-skill/0.2" } });
    if (!response.ok) throw new ScratchSkillError("EXTENSION_FETCH_FAILED", `Extension request failed with HTTP ${response.status}.`, { url, status: response.status });
    const declared = Number(response.headers?.get?.("content-length") || 0);
    if (declared > maxBytes) throw new ScratchSkillError("EXTENSION_TOO_LARGE", "Extension response exceeds the configured size limit.", { url, bytes: declared, maxBytes });
    const text = await response.text();
    const bytes = Buffer.byteLength(text, "utf8");
    if (bytes > maxBytes) throw new ScratchSkillError("EXTENSION_TOO_LARGE", "Extension response exceeds the configured size limit.", { url, bytes, maxBytes });
    return text;
  } catch (error) {
    if (error?.name === "AbortError") throw new ScratchSkillError("EXTENSION_FETCH_TIMEOUT", "Extension request timed out.", { url, timeoutMs });
    if (error instanceof ScratchSkillError) throw error;
    throw new ScratchSkillError("EXTENSION_FETCH_FAILED", "Extension request failed.", { url, cause: error?.message || String(error) });
  } finally {
    clearTimeout(timeout);
  }
};

export const listExtensionSources = () => [
  { id: "builtin", name: "Bundled Scratch extensions", kind: "builtin", online: false },
  ...Object.entries(providers).map(([id, provider]) => ({ id, name: provider.name, kind: "catalog", online: true, catalogUrl: provider.catalogUrl })),
  { id: "ccw", name: "CCW extension lookup", kind: "lookup", online: true, catalogUrl: "https://ccwbfs-proxy.netlify.app/extensions/<id>" },
  { id: "file", name: "Local JavaScript file", kind: "direct", online: false },
  { id: "url", name: "Direct JavaScript URL", kind: "direct", online: true }
];

export const fetchText = (url, options) => fetchLimited(url, options);

export const fetchProviderCatalog = async (source, options = {}) => {
  const provider = providers[source];
  if (!provider) throw new ScratchSkillError("EXTENSION_SOURCE_UNKNOWN", `Unknown extension source: ${source}.`, { source, available: Object.keys(providers) });
  let data;
  try {
    const text = await fetchLimited(provider.catalogUrl, options);
    data = provider.format === "module" ? parseStaticModuleDefault(text) : JSON.parse(text);
  }
  catch (error) {
    if (error instanceof ScratchSkillError) throw error;
    throw new ScratchSkillError("EXTENSION_CATALOG_INVALID", `Could not parse the ${source} extension catalog.`, { source, cause: error.message });
  }
  return provider.map(data).filter(item => item.id && item.url).map(item => ({ ...item, source }));
};

export const searchProviderCatalog = async (source, query = "", options = {}) => {
  const needle = String(query).trim().toLowerCase();
  const entries = await fetchProviderCatalog(source, options);
  return entries.filter(item => !needle || [item.id, item.name, item.description].some(value => String(value || "").toLowerCase().includes(needle)));
};

export const lookupCcwExtension = async (id, options = {}) => {
  const url = `https://ccwbfs-proxy.netlify.app/extensions/${encodeURIComponent(id)}`;
  let payload;
  try { payload = JSON.parse(await fetchLimited(url, options)); }
  catch (error) {
    if (error instanceof ScratchSkillError) throw error;
    throw new ScratchSkillError("EXTENSION_CATALOG_INVALID", "Could not parse CCW extension metadata.", { id, cause: error.message });
  }
  const metadata = payload?.body || payload;
  const version = metadata?.versions?.[0];
  if (!version?.assetUri) throw new ScratchSkillError("EXTENSION_NOT_FOUND", `CCW extension ${id} has no downloadable version.`, { id });
  return { id: metadata.eid || id, name: metadata.name || metadata.eid || id, description: metadata.description || "", url: version.assetUri, source: "ccw", version: version.version || null };
};
