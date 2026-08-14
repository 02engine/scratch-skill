import * as acorn from "acorn";
import { sha256 } from "../project/util.js";

const constants = new Map([
  ["Scratch.BlockType.COMMAND", "command"], ["Scratch.BlockType.REPORTER", "reporter"],
  ["Scratch.BlockType.BOOLEAN", "boolean"], ["Scratch.BlockType.HAT", "hat"],
  ["Scratch.BlockType.EVENT", "event"], ["Scratch.BlockType.BUTTON", "button"],
  ["Scratch.BlockType.LABEL", "label"], ["Scratch.BlockType.XML", "xml"],
  ["Scratch.ArgumentType.STRING", "string"], ["Scratch.ArgumentType.NUMBER", "number"],
  ["Scratch.ArgumentType.BOOLEAN", "boolean"], ["Scratch.ArgumentType.COLOR", "color"],
  ["Scratch.ArgumentType.ANGLE", "angle"], ["Scratch.ArgumentType.MATRIX", "matrix"],
  ["Scratch.ArgumentType.NOTE", "note"], ["Scratch.ArgumentType.IMAGE", "image"],
  ["Scratch.ArgumentType.SOUND", "sound"], ["Scratch.ArgumentType.COSTUME", "costume"]
]);

const keyName = node => node?.computed ? literal(node.property, new Map()) : node?.property?.name;
const memberPath = node => {
  if (!node) return "";
  if (node.type === "Identifier") return node.name;
  if (node.type !== "MemberExpression") return "";
  const left = memberPath(node.object);
  const right = node.computed ? (node.property.type === "Literal" ? node.property.value : "") : node.property.name;
  return left && right !== "" ? `${left}.${right}` : "";
};
const resolveAliasPath = (value, env) => {
  const [head, ...tail] = String(value || "").split(".");
  const alias = env.get(`@alias:${head}`);
  return alias ? [alias, ...tail].join(".") : value;
};

const literal = (node, env, depth = 0) => {
  if (!node || depth > 30) return undefined;
  if (node.type === "Literal") return node.value;
  if (node.type === "Identifier") {
    if (node.name === "undefined") return undefined;
    return env.get(node.name);
  }
  if (node.type === "MemberExpression") return constants.get(resolveAliasPath(memberPath(node), env));
  if (node.type === "TemplateLiteral") {
    if (node.expressions.length !== 0) return undefined;
    return node.quasis.map(item => item.value.cooked).join("");
  }
  if (node.type === "UnaryExpression") {
    const value = literal(node.argument, env, depth + 1);
    if (node.operator === "-") return -Number(value);
    if (node.operator === "+") return Number(value);
    if (node.operator === "!") return !value;
  }
  if (node.type === "BinaryExpression" && node.operator === "+") {
    const left = literal(node.left, env, depth + 1);
    const right = literal(node.right, env, depth + 1);
    if (left !== undefined && right !== undefined) return left + right;
  }
  if (node.type === "ConditionalExpression") {
    const test = literal(node.test, env, depth + 1);
    if (typeof test === "boolean") return literal(test ? node.consequent : node.alternate, env, depth + 1);
  }
  if (node.type === "ArrayExpression") return node.elements.map(item => literal(item, env, depth + 1));
  if (node.type === "ObjectExpression") {
    const output = {};
    for (const property of node.properties) {
      if (property.type !== "Property" || property.kind !== "init") continue;
      const name = property.computed ? literal(property.key, env, depth + 1) : property.key.name ?? property.key.value;
      const value = literal(property.value, env, depth + 1);
      if (name !== undefined && value !== undefined) output[name] = value;
    }
    return output;
  }
  if (node.type === "CallExpression") {
    const callee = resolveAliasPath(memberPath(node.callee), env);
    if (["Scratch.translate", "formatMessage"].includes(callee) || callee.endsWith(".formatMessage")) {
      const value = literal(node.arguments[0], env, depth + 1);
      if (typeof value === "string") return value;
      if (value && typeof value === "object") {
        const translated = value.id ? env.get("@translations")?.[value.id] : null;
        return value.default || value.defaultMessage || translated || value.id;
      }
    }
  }
  return undefined;
};

const walk = (node, visitor) => {
  if (!node || typeof node !== "object") return;
  visitor(node);
  for (const value of Object.values(node)) {
    if (Array.isArray(value)) value.forEach(child => walk(child, visitor));
    else if (value && typeof value === "object" && typeof value.type === "string") walk(value, visitor);
  }
};

const parseProgram = source => {
  try { return acorn.parse(source, { ecmaVersion: "latest", sourceType: "script" }); }
  catch { return acorn.parse(source, { ecmaVersion: "latest", sourceType: "module" }); }
};

const collectEnvironment = program => {
  const env = new Map();
  for (let pass = 0; pass < 3; pass += 1) {
    walk(program, node => {
      if (node.type !== "VariableDeclarator") return;
      const basePath = resolveAliasPath(memberPath(node.init), env);
      if (node.id?.type === "ObjectPattern" && basePath) {
        for (const property of node.id.properties) {
          if (property.type !== "Property" || property.value?.type !== "Identifier") continue;
          const key = property.computed ? literal(property.key, env) : property.key.name ?? property.key.value;
          if (key !== undefined) env.set(`@alias:${property.value.name}`, `${basePath}.${key}`);
        }
        return;
      }
      if (node.id?.type !== "Identifier" || env.has(node.id.name)) return;
      if (basePath && (basePath === "Scratch" || basePath.startsWith("Scratch."))) env.set(`@alias:${node.id.name}`, basePath);
      const value = literal(node.init, env);
      if (value !== undefined) env.set(node.id.name, value);
    });
  }
  walk(program, node => {
    if (node.type !== "CallExpression") return;
    const callee = resolveAliasPath(memberPath(node.callee), env);
    if (callee !== "Scratch.translate.setup") return;
    const tables = literal(node.arguments[0], env);
    if (!tables || typeof tables !== "object") return;
    const fallback = Object.values(tables).find(value => value && typeof value === "object") || {};
    env.set("@translations", { ...fallback, ...(tables.en || {}) });
  });
  return env;
};

const findInfo = (program, env) => {
  const candidates = [];
  walk(program, node => {
    if (node.type !== "ReturnStatement") return;
    const value = literal(node.argument, env);
    if (value && typeof value === "object" && typeof value.id === "string" && Array.isArray(value.blocks)) candidates.push(value);
  });
  return candidates.sort((a, b) => b.blocks.length - a.blocks.length)[0] || null;
};

const dslIdentifier = value => String(value || "unknown").replace(/\./g, "$dot$").replace(/-/g, "$dash$").replace(/[^A-Za-z0-9_$]/g, "_");
const normalizeType = value => String(value || "string").toLowerCase();
const exampleValue = spec => {
  if (spec.defaultValue !== undefined) return JSON.stringify(spec.defaultValue);
  const type = normalizeType(spec.type);
  if (type === "number" || type === "angle" || type === "note") return "0";
  if (type === "boolean") return 'operator.equals({ OPERAND1: "", OPERAND2: "" })';
  if (type === "color") return '"#000000"';
  return '""';
};

export const normalizeExtensionInfo = (info, { sourceFile = null } = {}) => {
  const id = String(info?.id || "unknown");
  const menus = info?.menus && typeof info.menus === "object" ? info.menus : {};
  const blocks = (info?.blocks || []).filter(item => item && typeof item === "object" && item.opcode).map(item => {
    const sourceOpcode = String(item.opcode);
    const opcode = sourceOpcode.startsWith(`${id}_`) ? sourceOpcode.slice(id.length + 1) : sourceOpcode;
    const fullOpcode = `${id}_${opcode}`;
    const blockType = normalizeType(item.blockType);
    const args = Object.fromEntries(Object.entries(item.arguments || {}).map(([name, spec]) => [name, {
      type: normalizeType(spec?.type),
      menu: typeof spec?.menu === "string" ? spec.menu : null,
      ...(spec && Object.prototype.hasOwnProperty.call(spec, "defaultValue") ? { defaultValue: spec.defaultValue } : {})
    }]));
    const body = Object.entries(args).map(([name, spec]) => `${name}: ${exampleValue(spec)}`);
    const branches = Number(item.branchCount || 0);
    for (let index = 0; index < branches; index += 1) body.push(`SUBSTACK${index ? index + 1 : ""}: () => {}`);
    const argumentObject = body.length ? `{ ${body.join(", ")} }` : "{}";
    const call = `${dslIdentifier(id)}.${dslIdentifier(opcode)}(${argumentObject})`;
    const example = blockType === "hat" || blockType === "event"
      ? `${dslIdentifier(id)}.${dslIdentifier(opcode)}(${argumentObject}, () => {})`
      : call;
    return {
      opcode,
      fullOpcode,
      text: typeof item.text === "string" ? item.text : opcode,
      blockType,
      arguments: args,
      branchCount: branches,
      terminal: item.isTerminal === true || item.terminal === true,
      hideFromPalette: item.hideFromPalette === true,
      dslSignature: call,
      example
    };
  });
  return {
    id,
    name: String(info?.name || id),
    description: String(info?.description || ""),
    color1: info?.color1 || null,
    color2: info?.color2 || null,
    color3: info?.color3 || null,
    docsURI: info?.docsURI || null,
    sourceFile,
    menus,
    blocks
  };
};

export const analyzeExtensionSource = (source, { file = null } = {}) => {
  let program;
  try { program = parseProgram(source); }
  catch (error) {
    return { parseable: false, sourceHash: sha256(source), info: null, opcodes: [], warnings: [`JavaScript parse failed: ${error.message}`] };
  }
  const env = collectEnvironment(program);
  const rawInfo = findInfo(program, env);
  const regexOpcodes = [...source.matchAll(/\bopcode\s*:\s*["']([^"']+)["']/g)].map(match => match[1]);
  const info = rawInfo ? normalizeExtensionInfo(rawInfo, { sourceFile: file }) : null;
  const warnings = [];
  if (!info) warnings.push("Static analysis could not resolve getInfo(); opcodes are preserved but rich block documentation is unavailable.");
  return { parseable: true, sourceHash: sha256(source), info, opcodes: info ? info.blocks.map(block => block.opcode) : [...new Set(regexOpcodes)].sort(), warnings };
};
