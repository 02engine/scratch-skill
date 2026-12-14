import { fail } from "../project/errors.js";
import { extensionIdsFromBlocks } from "../sb3/blocks.js";

// Only IDs whose block ABI was checked against the target runtime belong here.
export const knownURLs = new Map([
  ["spinePro", "https://m.ccw.site/user_projects_assets/64a2781ddbd3df14586831b90d786721.js"],
  ["localstorage", "https://m.ccw.site/user_projects_assets/0c3227a1b1135fd263ef5fe8aee4b4c6.js"]
]);
const builtins = new Set(["pen", "music", "videoSensing", "text2speech", "translate", "microbit", "ev3", "wedo2", "boost", "gdxfor", "makeymakey", "tw"]);
const ccw = /^https:\/\/m\.ccw\.site\/user_projects_assets\/[a-f0-9]{32}\.js$/i;
const validURL = value => {
  if (typeof value !== "string" || !URL.canParse(value)) return false;
  const url = new URL(value);
  return url.protocol === "https:" && !url.username && !url.password;
};

export function registerExtensions(project, mapping, warnings) {
  const urls = project.extensionURLs || {};
  const wild = project.gandi?.wildExtensions || {};
  const opcodes = [...project.targets.flatMap(t => Object.values(t.blocks)), ...(project.monitors || [])];
  const ids = new Set([...(project.extensions || []), ...extensionIdsFromBlocks(opcodes), ...Object.keys(urls), ...Object.keys(wild)]);
  ids.delete("ccw"); // VM-native hat parameters
  const missing = [], registered = [], builtIn = [];
  const fromGandi = project.meta?.platform?.name === "Gandi";
  for (const [id, url] of Object.entries(mapping)) {
    if (!ids.has(id) || (url !== "builtin" && !validURL(url))) {
      fail("GANDI_MAPPING", "Use an exact project extension ID and an HTTPS URL or builtin.", { id });
    }
  }
  for (const id of ids) {
    if (typeof id !== "string" || !/^[a-zA-Z0-9_-]+$/.test(id) || Object.hasOwn(Object.prototype, id)) {
      fail("GANDI_EXTENSION_ID", "Invalid extension ID.", { id });
    }
    const override = Object.hasOwn(mapping, id) ? mapping[id] : null;
    const prior = wild[id]?.url || urls[id];
    if (!override && wild[id]?.url && urls[id] && wild[id].url !== urls[id]) {
      fail("GANDI_URL_CONFLICT", "Conflicting extension URLs. Supply an explicit mapping.", { id });
    }
    if (override === "builtin" || (!override && !prior && (builtins.has(id) || (fromGandi && !knownURLs.has(id))))) {
      builtIn.push(id);
      if (!builtins.has(id)) warnings.push({ code: "GANDI_CHECK_BUILTIN", extension: id });
      continue;
    }
    const preserved = typeof prior === "string" && (ccw.test(prior) || (wild[id]?.id === id && validURL(prior)));
    const url = override || (preserved ? prior : knownURLs.get(id));
    if (!url) {
      const blocks = opcodes.filter(b => b?.opcode?.startsWith(id + "_"));
      missing.push({ id, count: blocks.length, opcodes: [...new Set(blocks.map(b => b.opcode))].sort() });
      continue;
    }
    if (!ccw.test(url)) warnings.push({ code: "GANDI_CHECK_HOST", extension: id });
    registered.push([id, url]);
  }
  project.extensions = [...ids];
  project.extensionURLs = Object.fromEntries(registered);
  project.gandi = { ...project.gandi, wildExtensions: Object.fromEntries(registered.map(([id, url]) => [id, { ...wild[id], id, url }])) };
  return { builtIn, urls: project.extensionURLs, missing };
}
