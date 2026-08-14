import fs from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import { readSb3 } from "../sb3/archive.js";
import { ScratchSkillError } from "../project/errors.js";
import { validateProjectJson } from "../validation/project.js";

export const EXTERNAL_ADAPTERS = Object.freeze({
  "02engine": { label: "02Engine", defaultEditorUrl: "http://127.0.0.1:8601/" },
  turbowarp: { label: "TurboWarp", defaultEditorUrl: "https://turbowarp.org/" },
  gandi: { label: "Gandi", defaultEditorUrl: null }
});

const mime = file => {
  const extension = path.extname(file).toLowerCase();
  if (extension === ".sb3") return "application/octet-stream";
  if (extension === ".html") return "text/html; charset=utf-8";
  if (extension === ".json") return "application/json; charset=utf-8";
  return "text/plain; charset=utf-8";
};

const safeJson = value => JSON.stringify(value).replaceAll("<", "\\u003c").replaceAll(">", "\\u003e").replaceAll("&", "\\u0026");

const targetSummary = target => {
  const blocks = Object.values(target.blocks || {});
  return {
    name: target.name || "Unnamed target",
    isStage: target.isStage === true,
    blocks: blocks.length,
    scripts: blocks.filter(block => !Array.isArray(block) && block.topLevel).length,
    variables: Object.keys(target.variables || {}).length,
    lists: Object.keys(target.lists || {}).length,
    costumes: target.costumes?.length || 0,
    sounds: target.sounds?.length || 0
  };
};

const debugPage = ({ name, bytes, metadataUrl, projectUrl, embedUrl, runtime }) => {
  const boot = { name, bytes, metadataUrl, projectUrl, embedUrl, runtime };
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${String(name).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")} - Scratch Embed Debugger</title>
<style>
:root{color-scheme:dark;font:14px/1.45 system-ui,-apple-system,"Segoe UI",sans-serif;background:#11151a;color:#e9edf1}
*{box-sizing:border-box}body{margin:0;min-height:100vh;background:#11151a}
header{height:52px;display:flex;align-items:center;gap:14px;padding:0 18px;border-bottom:1px solid #2a3138;background:#171c22}
h1{font-size:16px;font-weight:650;margin:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.tag{font-size:11px;padding:3px 7px;border:1px solid #3a4650;border-radius:4px;color:#9fb5c5;letter-spacing:.04em;text-transform:uppercase}
main{display:grid;grid-template-columns:minmax(0,1fr) 300px;gap:14px;padding:14px;max-width:1500px;margin:auto}
.stage{min-width:0;min-height:calc(100vh - 80px);display:flex;align-items:center;justify-content:center;background:#0a0d10;border:1px solid #2a3138;border-radius:6px;overflow:hidden}
iframe{display:block;width:100%;height:min(78vh,720px);min-height:420px;border:0;background:#000}
aside{display:flex;flex-direction:column;gap:10px;min-width:0}.panel{border:1px solid #2a3138;border-radius:6px;background:#171c22;padding:12px}
.actions{display:grid;grid-template-columns:1fr 1fr;gap:8px}.actions button,.actions a{font:inherit;text-align:center;text-decoration:none;color:#e9edf1;background:#27313a;border:1px solid #3a4650;border-radius:4px;padding:7px 8px;cursor:pointer}.actions button:hover,.actions a:hover{background:#33414d}
.actions .primary{background:#236b50;border-color:#37896b}.actions .primary:hover{background:#2d805f}
h2{font-size:12px;color:#9fb5c5;font-weight:600;text-transform:uppercase;letter-spacing:.07em;margin:0 0 8px}.row{display:flex;justify-content:space-between;gap:12px;margin:5px 0}.value{color:#fff;text-align:right;overflow-wrap:anywhere}.muted{color:#91a0aa;font-size:12px}
#runtimeState{display:inline-flex;align-items:center;gap:6px}.dot{width:7px;height:7px;border-radius:50%;background:#d8a84e}.dot.ready{background:#55c58d}.dot.error{background:#df6e6e}
table{border-collapse:collapse;width:100%;font-size:12px}td{padding:4px 0;border-bottom:1px solid #252c32;vertical-align:top}td:last-child{text-align:right;color:#fff}pre{margin:0;white-space:pre-wrap;word-break:break-word;color:#c2ccd3;font:11px/1.4 ui-monospace,SFMono-Regular,Consolas,monospace;max-height:190px;overflow:auto}
@media(max-width:900px){main{grid-template-columns:1fr}.stage{min-height:0}.stage iframe{height:62vh;min-height:360px}aside{display:grid;grid-template-columns:1fr 1fr}.panel:first-child{grid-column:1/-1}}
</style></head><body>
<header><h1>${String(name).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")}</h1><span class="tag">Mini Embed Debugger</span><span id="runtimeState" class="muted"><i class="dot"></i>loading</span></header>
<main><section class="stage"><iframe id="runtimeFrame" title="Scratch project runtime" referrerpolicy="no-referrer"></iframe></section>
<aside><section class="panel actions"><button class="primary" id="reload">Reload runtime</button><button id="green">Green flag / restart</button><button id="open">Open embed</button><button id="copy">Copy embed URL</button><a href="/project.sb3" download="project.sb3">Download SB3</a></section>
<section class="panel"><h2>Project</h2><div id="projectInfo" class="muted">Loading metadata...</div></section>
<section class="panel"><h2>Targets</h2><div id="targets" class="muted">Loading...</div></section>
<section class="panel"><h2>Extensions</h2><div id="extensions" class="muted">Loading...</div></section>
<section class="panel"><h2>Runtime</h2><pre id="runtimeInfo"></pre></section>
<section class="panel"><div class="muted">The frame runs the selected external runtime. Cross-origin VM variables are intentionally not read by this page; use the runtime console for extension-specific errors.</div></section></aside></main>
<script>window.__SCRATCH_DEBUG_BOOT__=${safeJson(boot)};</script>
<script>
const boot=window.__SCRATCH_DEBUG_BOOT__, frame=document.getElementById('runtimeFrame'), state=document.getElementById('runtimeState');
const setState=(label,kind='')=>{state.innerHTML='<i class="dot '+kind+'"></i>'+label};
const loadFrame=()=>{setState('loading');const join=boot.embedUrl.includes('?')?'&':'?';frame.src=boot.embedUrl+join+'_scratchSkillReload='+Date.now()};
frame.addEventListener('load',()=>setState('runtime loaded','ready'));frame.addEventListener('error',()=>setState('runtime failed','error'));
document.getElementById('reload').addEventListener('click',loadFrame);
document.getElementById('green').addEventListener('click',()=>{loadFrame();setState('green flag requested','ready')});
document.getElementById('open').addEventListener('click',()=>window.open(boot.embedUrl,'_blank','noopener'));
document.getElementById('copy').addEventListener('click',async()=>{try{await navigator.clipboard.writeText(boot.embedUrl);setState('embed URL copied','ready')}catch{setState('clipboard unavailable','error')}});
const esc=value=>String(value??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const render=data=>{const targetDetails=Array.isArray(data.targetDetails)?data.targetDetails:[];document.getElementById('projectInfo').innerHTML='<div class="row"><span>Name</span><span class="value">'+esc(data.name)+'</span></div><div class="row"><span>SB3</span><span class="value">'+(Number(data.bytes)/1024).toFixed(1)+' KB</span></div><div class="row"><span>Targets</span><span class="value">'+(Array.isArray(data.targets)?data.targets.length:data.targets)+'</span></div><div class="row"><span>Blocks</span><span class="value">'+data.blocks+'</span></div>';
document.getElementById('targets').innerHTML='<table>'+targetDetails.map(target=>'<tr><td>'+esc(target.name)+(target.isStage?' <span class="muted">stage</span>':'')+'</td><td>'+target.blocks+' blocks<br><span class="muted">'+target.costumes+' costumes / '+target.sounds+' sounds</span></td></tr>').join('')+'</table>';
document.getElementById('extensions').innerHTML=data.extensions.length?'<table>'+data.extensions.map(id=>'<tr><td>'+esc(id)+'</td></tr>').join('')+'</table>':'<span class="muted">No project extensions</span>';
document.getElementById('runtimeInfo').textContent=JSON.stringify(data.runtime||boot.runtime,null,2)};
fetch(boot.metadataUrl).then(response=>{if(!response.ok)throw new Error('metadata '+response.status);return response.json()}).then(render).catch(error=>{document.getElementById('projectInfo').textContent='Metadata unavailable: '+error.message});
loadFrame();
</script></body></html>`;
};

const localProjectServer = async ({ sb3, host = "127.0.0.1", port = 0, runtime = {} }) => {
  const bytes = await fs.readFile(sb3);
  const archive = await readSb3(sb3);
  const projectName = archive.project.meta?.name || path.basename(sb3);
  const validation = validateProjectJson(archive.project);
  const targets = (archive.project.targets || []).map(targetSummary);
  const extensions = Array.isArray(archive.project.extensions) ? archive.project.extensions : [];
  const state = { embedUrl: "" };
  const metadata = () => {
    const blocks = targets.reduce((sum, target) => sum + target.blocks, 0);
    const summary = { name: projectName, targets: targets.length, blocks, extensions, valid: validation.valid, validation };
    return { format: "scratch-skill-runtime/v1", name: projectName, bytes: bytes.length, extensions, extensionURLs: archive.project.extensionURLs || [], targets: targets.length, targetDetails: targets, blocks, valid: validation.valid, validation, summary, project: { name: projectName, summary, targets, stage: { costume: null } }, runtime };
  };
  const send = (request, response, status, type, body) => {
    const value = typeof body === "string" || Buffer.isBuffer(body) ? body : JSON.stringify(body);
    response.writeHead(status, { "content-type": type, "content-length": Buffer.byteLength(value) });
    if (request.method !== "HEAD") response.end(value); else response.end();
  };
  const server = http.createServer((request, response) => {
    response.setHeader("access-control-allow-origin", "*");
    response.setHeader("access-control-allow-methods", "GET,HEAD,OPTIONS");
    response.setHeader("access-control-allow-headers", "Content-Type, Range");
    response.setHeader("cache-control", "no-store");
    if (request.method === "OPTIONS") { response.writeHead(204); response.end(); return; }
    const pathname = new URL(request.url || "/", "http://scratch-skill.local").pathname;
    if (pathname === "/api/project") return send(request, response, 200, mime("project.json"), { ok: true, ...metadata() });
    if (pathname === "/api/status") return send(request, response, 200, mime("project.json"), { state: "running", embedUrl: state.embedUrl, projectUrl: `${baseUrl}/project.sb3`, updatedAt: new Date().toISOString(), runtime });
    if (pathname === "/" || pathname === "/debug.html") return send(request, response, 200, mime("debug.html"), debugPage({ name: projectName, bytes: bytes.length, metadataUrl: `${baseUrl}/api/project`, projectUrl: `${baseUrl}/project.sb3`, embedUrl: state.embedUrl, runtime }));
    if (pathname !== "/project.sb3") return send(request, response, 404, "text/plain; charset=utf-8", "Not found");
    response.writeHead(200, { "content-type": mime("project.sb3"), "content-length": bytes.length, "content-disposition": "inline" });
    if (request.method !== "HEAD") response.end(bytes); else response.end();
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, host, resolve);
  });
  const address = server.address();
  if (!address || typeof address === "string") throw new ScratchSkillError("RUNNER_SERVER_FAILED", "Could not determine the local runtime server address.");
  const baseUrl = `http://${host}:${address.port}`;
  return {
    server,
    projectUrl: `${baseUrl}/project.sb3`,
    metadataUrl: `${baseUrl}/api/project`,
    debugUrl: `${baseUrl}/`,
    setEmbedUrl(url) { state.embedUrl = url; },
    close: () => new Promise(resolve => server.close(resolve))
  };
};

const embedUrl = (editorUrl, projectUrl) => {
  let url;
  try { url = new URL(editorUrl || "http://127.0.0.1:8601/"); }
  catch (error) { throw new ScratchSkillError("RUNNER_EDITOR_URL_INVALID", "runtime.editorUrl is not a valid URL.", { editorUrl, cause: error.message }); }
  const pathname = url.pathname.replace(/\/+$/, "");
  if (!/(?:^|\/)(?:embed(?:\.html)?|editor)$/.test(pathname)) url.pathname = `${pathname}/embed.html`;
  else if (pathname.endsWith("/editor")) url.pathname = `${pathname.slice(0, -"editor".length)}embed.html`;
  else if (pathname.endsWith("/embed")) url.pathname = `${pathname}.html`;
  url.searchParams.set("project_url", projectUrl);
  url.searchParams.set("autoplay", "1");
  return url.toString();
};

const launchBrowser = url => {
  const command = process.platform === "win32" ? "cmd.exe" : process.platform === "darwin" ? "open" : "xdg-open";
  const args = process.platform === "win32" ? ["/c", "start", "", url] : [url];
  return import("node:child_process").then(({ spawn }) => {
    const child = spawn(command, args, { detached: true, stdio: "ignore", windowsHide: true });
    child.unref();
  }).catch(error => { throw new ScratchSkillError("RUNNER_BROWSER_OPEN_FAILED", "Could not open the external runtime browser.", { cause: error.message, url }); });
};

export const createExternalRunSession = async ({ sb3, editorUrl, adapter = "02engine", host = "127.0.0.1", port = 0, open = false } = {}) => {
  if (!sb3) throw new ScratchSkillError("RUNNER_SB3_REQUIRED", "External runtime requires a built SB3 path.");
  const adapterInfo = EXTERNAL_ADAPTERS[adapter];
  if (!adapterInfo) throw new ScratchSkillError("RUNNER_ADAPTER_INVALID", `Unsupported external adapter: ${adapter}.`, { adapter, available: Object.keys(EXTERNAL_ADAPTERS) });
  const selectedEditorUrl = editorUrl || adapterInfo.defaultEditorUrl;
  if (!selectedEditorUrl) throw new ScratchSkillError("RUNNER_EDITOR_URL_REQUIRED", `The ${adapterInfo.label} adapter needs --editor-url or runtime.editorUrl.`, { adapter, available: Object.keys(EXTERNAL_ADAPTERS) });
  const runtime = { adapter, label: adapterInfo.label, editorUrl: selectedEditorUrl };
  const local = await localProjectServer({ sb3, host, port, runtime });
  const url = embedUrl(selectedEditorUrl, local.projectUrl);
  local.setEmbedUrl(url);
  if (open) await launchBrowser(local.debugUrl);
  return { adapter, mode: "external", debugUrl: local.debugUrl, embedUrl: url, projectUrl: local.projectUrl, metadataUrl: local.metadataUrl, port: new URL(local.projectUrl).port, close: local.close, server: local.server };
};
