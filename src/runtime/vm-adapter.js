import fs from "node:fs/promises";
import { ScratchSkillError } from "../project/errors.js";

export const createOptionalVm = async () => {
  let imported;
  try { imported = await import("scratch-vm"); } catch (error) { throw new ScratchSkillError("VM_OPTIONAL_DEPENDENCY_MISSING", "The optional scratch-vm package is not installed. Core scratch-skill commands do not require it.", { cause: error.message }); }
  const VM = imported.default?.default || imported.default || imported;
  const vm = new VM();
  const errors = [];
  for (const event of ["RUNTIME_ERROR", "PROJECT_RUN_STOP"]) vm.on?.(event, value => { if (event === "RUNTIME_ERROR") errors.push(value instanceof Error ? value.message : value); });
  const findTarget = targetName => vm.runtime.targets.find(item => (item.sprite?.name || item.name) === targetName || item.id === targetName);
  return {
    vm,
    async load(file) { await vm.loadProject(await fs.readFile(file)); return this; },
    greenFlag() { vm.greenFlag(); },
    stop() { vm.stopAll(); },
    broadcast(name) { vm.runtime.startHats("event_whenbroadcastreceived", { BROADCAST_OPTION: name }); },
    targets() { return vm.runtime.targets.map(target => ({ id: target.id, name: target.sprite?.name || target.name, isClone: target.isClone })); },
    variable(targetName, variableName) {
      const target = findTarget(targetName);
      const variable = target?.lookupVariableByNameAndType(variableName, "");
      return variable?.value;
    },
    list(targetName, listName) {
      const target = findTarget(targetName);
      const variable = target?.lookupVariableByNameAndType(listName, "list");
      return Array.isArray(variable?.value) ? structuredClone(variable.value) : variable?.value;
    },
    clones(targetName) { return vm.runtime.targets.filter(item => item.isClone && (item.sprite?.name || item.name) === targetName).length; },
    threads() { return vm.runtime.threads?.length || 0; },
    errors() { return structuredClone(errors); },
    wait(ms) { return new Promise(resolve => setTimeout(resolve, ms)); }
  };
};
