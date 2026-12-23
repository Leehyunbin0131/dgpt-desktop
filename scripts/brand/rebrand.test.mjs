import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { hasPaseoLogo, rebrandSource } from "./rebrand.mjs";
import { rebrandSkill, rebrandText } from "./rules.mjs";

test("names the product", () => {
  assert.equal(rebrandText("Restart Paseo."), "Restart D:GPT Studio.");
  assert.equal(rebrandText("managed by Paseo Desktop."), "managed by D:GPT Studio.");
  assert.equal(rebrandText("a Paseo-owned worktree"), "a D:GPT Studio-owned worktree");
  assert.equal(rebrandText("a non-Paseo worktree"), "a non-D:GPT Studio worktree");
  assert.equal(
    rebrandText(String.raw`\nPaseo에서\n# Paseo\n`),
    String.raw`\nD:GPT Studio에서\n# D:GPT Studio\n`,
  );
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
  assert.equal(rebrandText("Run `paseo daemon start`"), "Run `dgpt-studio daemon start`");
  assert.equal(rebrandText("paseo://h/a/agent/b"), "dgpt-studio://h/a/agent/b");
  assert.equal(rebrandText("~/.paseo/config.json"), "~/.dgpt-studio/config.json");
  assert.equal(rebrandText("/paseo-help"), "/dgpt-studio-help");
  assert.equal(
    rebrandSkill("name: paseo\n\nRead the **paseo** skill."),
    "name: dgpt-studio\n\nRead the **dgpt-studio** skill.",
  );
});

test("rewrites text but not comments or identifiers", () => {
  const source = 'import { x } from "@getpaseo/cli";\n// Paseo\nconst Paseo = "Paseo";\n';
  assert.equal(
    rebrandSource("a.ts", source),
    'import { x } from "@getpaseo/cli";\n// Paseo\nconst Paseo = "D:GPT Studio";\n',
  );
  assert.equal(rebrandSource("a.tsx", "<Text>Open Paseo</Text>"), "<Text>Open D:GPT Studio</Text>");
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
