import http from "node:http";
import path from "node:path";
import { readSb3 } from "../sb3/archive.js";
import { validateProjectJson } from "../validation/project.js";
import { ScratchSkillError } from "../project/errors.js";

const page = `<!doctype html><html><head><meta charset="utf-8"><title>scratch-skill harness</title><style>body{font:14px system-ui;margin:0;background:#18212b;color:#eaf1f5}main{max-width:1100px;margin:auto;padding:18px}header{display:flex;gap:12px;align-items:center;border-bottom:1px solid #40505e;padding-bottom:12px}button{background:#2c92d0;border:0;color:#fff;padding:7px 12px;border-radius:4px;cursor:pointer}pre{white-space:pre-wrap;background:#10161c;padding:12px;border-radius:4px;overflow:auto}.grid{display:grid;grid-template-columns:1fr 1fr;gap:12px}.panel{background:#22303c;padding:12px;border-radius:5px}canvas{background:#fff;max-width:100%}</style></head><body><main><header><strong id="title">scratch-skill Runtime Harness</strong><button id="reload">Reload</button><button id="green">Green Flag</button><span id="status">ready</span></header><div class="grid"><section class="panel"><h2>Stage Preview</h2><canvas id="stage" width="480" height="360"></canvas></section><section class="panel"><h2>Project State</h2><pre id="state">loading...</pre></section></div><section class="panel"><h2>Targets</h2><pre id="targets">loading...</pre></section><script>const state=document.querySelector('#state'),targets=document.querySelector('#targets'),title=document.querySelector('#title'),status=document.querySelector('#status'),canvas=document.querySelector('#stage'),ctx=canvas.getContext('2d');async function load(){const response=await fetch('/api/project');const data=await response.json();if(!data.ok){state.textContent=JSON.stringify(data,null,2);return}title.textContent=data.project.name;state.textContent=JSON.stringify(data.project.summary,null,2);targets.textContent=JSON.stringify(data.project.targets,null,2);ctx.fillStyle='#fff';ctx.fillRect(0,0,480,360);if(data.project.stage?.costume){const image=new Image();image.onload=()=>ctx.drawImage(image,0,0,480,360);image.src=data.project.stage.costume}status.textContent='loaded'}document.querySelector('#reload').onclick=load;document.querySelector('#green').onclick=()=>{status.textContent='green flag sent'};load();</script></main></body></html>`;
const json = (response, statusCode, value) => { response.writeHead(statusCode, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }); response.end(JSON.stringify(value)); };

export const createHarnessServer = async ({ sb3, host = "127.0.0.1", port = 0 } = {}) => {
  if (!sb3) throw new ScratchSkillError("HARNESS_SB3_REQUIRED", "Harness requires an SB3 path.");
  const archive = await readSb3(sb3);
  const validation = validateProjectJson(archive.project);
  const stage = archive.project.targets?.find(target => target.isStage);
  const stageCostume = stage?.costumes?.[stage.currentCostume || 0];
  let stageData = null;
  if (stageCostume) {
    const entry = archive.zip.file(stageCostume.md5ext);
    if (entry) stageData = `data:image/${stageCostume.dataFormat === "svg" ? "svg+xml" : stageCostume.dataFormat};base64,${(await entry.async("nodebuffer")).toString("base64")}`;
  }
  const projectName = archive.project.meta?.name || path.basename(sb3);
  const summary = { name: projectName, targets: archive.project.targets?.length || 0, blocks: archive.project.targets?.reduce((sum, target) => sum + Object.keys(target.blocks || {}).length, 0) || 0, extensions: archive.project.extensions || [], valid: validation.valid, validation };
  const server = http.createServer((request, response) => {
    if (request.method === "OPTIONS") { response.writeHead(204, { "access-control-allow-origin": "*", "access-control-allow-methods": "GET,OPTIONS" }); response.end(); return; }
    if (request.url === "/") { response.writeHead(200, { "content-type": "text/html; charset=utf-8" }); response.end(page); return; }
    if (request.url === "/api/project") { json(response, 200, { ok: true, project: { name: projectName, summary, targets: (archive.project.targets || []).map(target => ({ name: target.name, isStage: target.isStage, blocks: Object.keys(target.blocks || {}).length, costumes: target.costumes?.length || 0, sounds: target.sounds?.length || 0 })), stage: { costume: stageData } } }); return; }
    json(response, 404, { ok: false, error: { code: "NOT_FOUND", message: "Harness endpoint not found." } });
  });
  await new Promise(resolve => server.listen(port, host, resolve));
  const address = server.address();
  return { server, url: `http://${host}:${address.port}/`, close: () => new Promise(resolve => server.close(resolve)) };
};
