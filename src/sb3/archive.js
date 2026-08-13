import fs from "node:fs/promises";
import JSZip from "jszip";
import { atomicWrite } from "../project/util.js";
import { ScratchSkillError } from "../project/errors.js";

export const readSb3 = async file => {
  const bytes = await fs.readFile(file).catch(error => { throw new ScratchSkillError("SB3_READ_FAILED", `Could not read SB3: ${file}`, { cause: error.message }); });
  const zip = await JSZip.loadAsync(bytes).catch(error => { throw new ScratchSkillError("SB3_ZIP_INVALID", "File is not a valid SB3 ZIP archive.", { file, cause: error.message }); });
  const entry = zip.file("project.json");
  if (!entry) throw new ScratchSkillError("PROJECT_JSON_MISSING", "SB3 does not contain project.json.", { file });
  const project = JSON.parse(await entry.async("string"));
  return { bytes, zip, project };
};

export const writeSb3 = async (file, project, assetFiles) => {
  const zip = new JSZip();
  zip.file("project.json", JSON.stringify(project));
  for (const [name, bytes] of assetFiles) zip.file(name, bytes);
  const output = await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
  await atomicWrite(file, output);
  return { file, bytes: output.length };
};
