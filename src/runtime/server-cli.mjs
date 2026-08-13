import { createHarnessServer } from "./harness.js";

const [sb3, portValue] = process.argv.slice(2);
const harness = await createHarnessServer({ sb3, port: Number(portValue) || 0 });
process.stdout.write(`${harness.url}\n`);
const shutdown = async () => { await harness.close(); process.exit(0); };
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
