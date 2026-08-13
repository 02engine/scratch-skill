export const CONFIG_FILE = "scratch.project.json";

export const defaultConfig = (name, projectId) => ({
  $schema: "https://scratch-skill.local/schema/project-v1.json",
  format: "scratch-skill-project/v1",
  name,
  projectId,
  paths: {
    source: "src",
    assets: "assets",
    extensions: "extensions",
    tests: "tests",
    build: ".scratch-build",
    sync: ".scratch-sync",
    inputSb3: "project/current.sb3",
    outputSb3: `dist/${projectId}.sb3`
  },
  targets: { stage: "stage", spritesRoot: "sprites" },
  runtime: {
    adapter: "builtin",
    editorUrl: "http://127.0.0.1:8601/",
    stageWidth: 480,
    stageHeight: 360,
    framerate: 30,
    turboMode: false
  },
  compatibility: { profiles: ["scratch3"], strict: true },
  sync: {
    mode: "three-way",
    preserveBlockIds: true,
    preserveWorkspacePositions: true,
    onConflict: "report"
  },
  build: {
    candidate: ".scratch-build/candidate.sb3",
    deterministicIds: true,
    embedLocalExtensions: true
  }
});
