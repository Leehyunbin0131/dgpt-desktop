// Rewrites Paseo's name to D:GPT for Desktop in string literals, template text, JSX text and skills.
// Comments and identifiers are left alone. Run it after merging `vendor/paseo`.
//
//   node scripts/brand/rebrand.mjs             rewrite the product's sources in place
//   node scripts/brand/rebrand.mjs --check     list what is still unbranded and exit 1. Also finds
//                                              Paseo's logo drawn in code, to replace by hand
//   node scripts/brand/rebrand.mjs <file>...   rewrite these files only, for tests that quote us
//
// Tests are left out by default: most say "Paseo" as a plain fixture, and touching them would
// only add merge conflicts. A test that quotes changed wording fails; pass that file.

import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { rebrandSkill, rebrandText, rebrandTranslation } from "./rules.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const PACKAGES = ["app", "cli", "client", "desktop", "plugin", "protocol", "server"];
const CODE_FILE = /\.(?:[cm]?[jt]s|tsx)$/;
const TRANSLATIONS = "packages/app/src/i18n/resources/";
// Where the outline of Paseo's logo starts: the current logo, the one with the name, the old logo.
const PASEO_LOGO_PATHS = ["M456.84 526.11", "M98.68 115.98", "M291.495 91.399"];
const TEST_FILE = /\.test\.|\/(?:test|tests|test-utils|test-fixtures|fixtures|daemon-e2e)\//;

function productFiles() {
  const folders = PACKAGES.map((name) => `packages/${name}/src`);
  return execFileSync("git", ["ls-files", "-z", "--", ...folders, "skills"], {
    cwd: ROOT,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  })
    .split("\0")
    .filter((file) => (CODE_FILE.test(file) && !TEST_FILE.test(file)) || file.endsWith(".md"));
}

function isText(node) {
  return (
    ts.isStringLiteral(node) ||
    ts.isNoSubstitutionTemplateLiteral(node) ||
    ts.isTemplateHead(node) ||
    ts.isTemplateMiddleOrTemplateTail(node) ||
    ts.isJsxText(node)
  );
}

export function hasPaseoLogo(source) {
  return PASEO_LOGO_PATHS.some((outline) => source.includes(outline));
}

export function rebrandSource(fileName, source) {
  const kind = fileName.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  const file = ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, false, kind);
  const rebrand = fileName.startsWith(TRANSLATIONS) ? rebrandTranslation : rebrandText;
  const edits = [];
  const visit = (node) => {
    if (isText(node)) {
      const start = node.getStart(file);
      const before = source.slice(start, node.end);
      const after = rebrand(before);
      if (after !== before) edits.push({ start, end: node.end, after });
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  let result = source;
  for (const { start, end, after } of edits.toReversed()) {
    result = result.slice(0, start) + after + result.slice(end);
  }
  return result;
}

function main() {
  const check = process.argv.includes("--check");
  const named = process.argv.slice(2).filter((argument) => argument !== "--check");
  const changed = [];
  const logos = [];
  for (const file of named.length > 0 ? named : productFiles()) {
    const absolute = path.resolve(ROOT, file);
    const source = readFileSync(absolute, "utf8");
    if (hasPaseoLogo(source)) logos.push(file);
    if (!/paseo/i.test(source)) continue;
    const result = CODE_FILE.test(file) ? rebrandSource(file, source) : rebrandSkill(source);
    if (result === source) continue;
    changed.push(file);
    if (!check) writeFileSync(absolute, result);
  }
  if (logos.length > 0) {
    console.error(`Paseo's logo in ${logos.length} files:\n${logos.join("\n")}`);
    process.exitCode = 1;
  }
  if (check && changed.length > 0) {
    console.error(`Unbranded text in ${changed.length} files:\n${changed.join("\n")}`);
    process.exitCode = 1;
    return;
  }
  console.log(check ? "No unbranded text." : `Rewrote ${changed.length} files.`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
