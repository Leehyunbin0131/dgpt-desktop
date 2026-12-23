import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { hasPaseoLogo, rebrandSource } from "./rebrand.mjs";
import { rebrandSkill, rebrandText } from "./rules.mjs";

test("names the product", () => {
  assert.equal(rebrandText("Restart Paseo."), "Restart D:GPT.");
  assert.equal(rebrandText("managed by Paseo Desktop."), "managed by D:GPT.");
  assert.equal(rebrandText("Install the Paseo CLI"), "Install the D:GPT for Desktop CLI");
  assert.equal(rebrandText("la CLI de Paseo"), "la CLI de D:GPT for Desktop");
  assert.equal(rebrandText("a Paseo-owned worktree"), "a D:GPT-owned worktree");
  assert.equal(rebrandText("a non-Paseo worktree"), "a non-D:GPT worktree");
  assert.equal(rebrandText(String.raw`\nPaseo에서\n# Paseo\n`), String.raw`\nD:GPT에서\n# D:GPT\n`);
});

test("leaves identifiers, paths and Paseo's own services alone", () => {
  for (const text of [
    "Paseo Hub",
    "built on upstream Paseo",
    "X-Paseo-Install",
    "/Applications/Paseo.app/Contents/MacOS/Paseo",
    "Paseo Helper (Plugin)",
    "paseo.json",
    "paseo-plugin.json",
    "paseo-plugin://",
    ".paseo/hub.yml",
    "@getpaseo/cli/bin/paseo",
    "PASEO_HOME",
    "paseo:event:open-agent",
    "paseo.parent-agent-id",
  ]) {
    assert.equal(rebrandText(text), text);
  }
});

test("names the command, links, data folder and skills", () => {
  assert.equal(rebrandText("Run `paseo daemon start`"), "Run `dgpt-desktop daemon start`");
  assert.equal(rebrandText("paseo://h/a/agent/b"), "dgpt-desktop://h/a/agent/b");
  assert.equal(rebrandText("~/.paseo/config.json"), "~/.dgpt-desktop/config.json");
  assert.equal(rebrandText("/paseo-help"), "/dgpt-desktop-help");
  assert.equal(
    rebrandSkill("name: paseo\n\nRead the **paseo** skill for Paseo."),
    "name: dgpt-desktop\n\nRead the **dgpt-desktop** skill for D:GPT for Desktop.",
  );
});

test("rewrites text but not comments or identifiers", () => {
  const source = 'import { x } from "@getpaseo/cli";\n// Paseo\nconst Paseo = "Paseo";\n';
  assert.equal(
    rebrandSource("a.ts", source),
    'import { x } from "@getpaseo/cli";\n// Paseo\nconst Paseo = "D:GPT";\n',
  );
  assert.equal(rebrandSource("a.tsx", "<Text>Open Paseo</Text>"), "<Text>Open D:GPT</Text>");
});

test("recognizes Paseo's logo", () => {
  const read = (file) => readFileSync(new URL(`../../${file}`, import.meta.url), "utf8");
  assert.equal(hasPaseoLogo(read("assets/brand/marks/paseo-black.svg")), true);
  assert.equal(hasPaseoLogo(read("assets/brand/lockups/paseo-black.svg")), true);
  assert.equal(hasPaseoLogo(read("packages/app/src/components/icons/paseo-logo.tsx")), false);
});

test("is stable when run twice", () => {
  const once = rebrandText("Paseo runs `paseo ls` in ~/.paseo");
  assert.equal(rebrandText(once), once);
});
