import JSZip from "jszip";
import { md5, stableId } from "./util.js";

const backdrop = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="480" height="360" viewBox="0 0 480 360"><rect width="480" height="360" fill="#ffffff"/></svg>');

export const createStarterArchive = name => {
  const assetId = md5(backdrop);
  const md5ext = `${assetId}.svg`;
  const stageId = stableId(name, "stage");
  const project = {
    targets: [{
      id: stageId,
      isStage: true,
      name: "Stage",
      variables: {},
      lists: {},
      broadcasts: {},
      blocks: {},
      comments: {},
      currentCostume: 0,
      costumes: [{ assetId, name: "backdrop1", md5ext, dataFormat: "svg", rotationCenterX: 240, rotationCenterY: 180 }],
      sounds: [],
      volume: 100,
      layerOrder: 0,
      tempo: 60,
      videoTransparency: 50,
      videoState: "on",
      textToSpeechLanguage: null
    }],
    monitors: [],
    extensions: [],
    meta: { semver: "3.0.0", vm: "3.0.0", agent: "scratch-skill/0.1.0" }
  };
  const zip = new JSZip();
  zip.file("project.json", JSON.stringify(project));
  zip.file(md5ext, backdrop);
  return { project, zip };
};

export const createPlaceholderCostume = (name = "costume1") => {
  const bytes = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80" viewBox="0 0 80 80"><rect x="4" y="4" width="72" height="72" rx="12" fill="#4c97ff"/><circle cx="28" cy="32" r="7" fill="#fff"/><circle cx="52" cy="32" r="7" fill="#fff"/><path d="M22 52 Q40 64 58 52" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round"/></svg>`);
  const assetId = md5(bytes);
  return { bytes, assetId, md5ext: `${assetId}.svg`, dataFormat: "svg", name, rotationCenterX: 40, rotationCenterY: 40 };
};
