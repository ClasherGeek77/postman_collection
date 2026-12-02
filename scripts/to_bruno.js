#!/usr/bin/env node
/*
 * Bring a Postman v2.1 collection back to Bruno: the other half of scripts/port.py.
 *
 *   node scripts/to_bruno.js [postman_collection.json] [output_folder]
 *
 * It converts the JSON with the converter Bruno itself ships (@usebruno/converters, postmanToBruno: it turns pm.*
 * scripts back into bru.* / res.* ones) and writes one .bru file per request, in one folder per Postman folder, with
 * the same file layout as the bruno_collection repository: bruno.json at the root, requests under reqres/.
 * The .bru text is written by @usebruno/lang, the same writer the Bruno app uses.
 *
 * Requires node and the pinned packages in ~/.local/node_modules (@usebruno/converters, @usebruno/lang), the same
 * ones scripts/port.py uses. Override the place with USEBRUNO_MODULES.
 */
const fs = require("fs");
const os = require("os");
const path = require("path");

const MODULES = process.env.USEBRUNO_MODULES || path.join(os.homedir(), ".local", "node_modules");
const { postmanToBruno } = require(path.join(MODULES, "@usebruno", "converters"));
const { jsonToBruV2: jsonToBru } = require(path.join(MODULES, "@usebruno", "lang"));

const HERE = __dirname;
const SOURCE = process.argv[2] || path.join(HERE, "..", "reqres_clone.postman_collection.json");
const OUTPUT = process.argv[3] || path.join(HERE, "..", "from_postman");

function safeFileName(name) {
  return name.replace(/[\\/:*?"<>|]/g, "_");
}

function enabledOf(entry) {
  if (entry.enabled === false) {
    return false;
  }
  return true;
}

function namedValues(list) {
  const result = [];
  for (const entry of list || []) {
    result.push({ name: entry.name, value: entry.value || "", enabled: enabledOf(entry) });
  }
  return result;
}

function queryParams(list) {
  const result = [];
  for (const entry of list || []) {
    if (entry.type === "query") {
      result.push({ name: entry.name, value: entry.value || "", enabled: enabledOf(entry), type: "query" });
    }
  }
  return result;
}

function bodyOf(request) {
  const body = request.body || {};
  const mode = body.mode || "none";
  const parsed = { mode: mode };
  if (mode === "json") {
    parsed.json = body.json;
  }
  if (mode === "text") {
    parsed.text = body.text;
  }
  if (mode === "xml") {
    parsed.xml = body.xml;
  }
  return parsed;
}

function requestToBru(item) {
  const request = item.request;
  const bruJson = {
    meta: { name: item.name, type: "http", seq: item.seq },
    http: { method: request.method.toLowerCase(), url: request.url, body: bodyOf(request).mode, auth: "none" },
    params: queryParams(request.params),
    headers: namedValues(request.headers),
    body: bodyOf(request),
    script: request.script || {},
    tests: request.tests || "",
    docs: request.docs || "",
  };
  return jsonToBru(bruJson);
}

function writeItems(items, folder) {
  fs.mkdirSync(folder, { recursive: true });
  let count = 0;
  for (const item of items) {
    if (item.type === "folder") {
      count += writeItems(item.items, path.join(folder, safeFileName(item.name)));
    } else {
      fs.writeFileSync(path.join(folder, safeFileName(item.name) + ".bru"), requestToBru(item));
      count += 1;
    }
  }
  return count;
}

function main() {
  const postman = JSON.parse(fs.readFileSync(SOURCE, "utf8"));
  const collection = postmanToBruno(postman);
  fs.mkdirSync(OUTPUT, { recursive: true });
  fs.writeFileSync(
    path.join(OUTPUT, "bruno.json"),
    JSON.stringify({ version: "1", name: collection.name, type: "collection" }) + "\n"
  );
  const count = writeItems(collection.items, path.join(OUTPUT, "reqres"));
  console.log("wrote " + count + " requests to " + OUTPUT);
}

main();
