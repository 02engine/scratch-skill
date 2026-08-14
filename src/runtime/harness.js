// Compatibility entry point. The old structural page was replaced by the
// browser-backed Mini Embed Debugger; callers can keep using this export.
import { createExternalRunSession } from "./external-runner.js";

export const createHarnessServer = async ({ sb3, host = "127.0.0.1", port = 0, editorUrl, adapter = "02engine" } = {}) => {
  const session = await createExternalRunSession({ sb3, host, port, editorUrl, adapter });
  return {
    server: session.server,
    adapter: session.adapter,
    url: session.debugUrl,
    debugUrl: session.debugUrl,
    embedUrl: session.embedUrl,
    projectUrl: session.projectUrl,
    metadataUrl: session.metadataUrl,
    close: session.close
  };
};
