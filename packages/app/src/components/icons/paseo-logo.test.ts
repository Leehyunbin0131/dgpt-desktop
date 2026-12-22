import { spawnSync } from "node:child_process";
import path from "node:path";
import { build } from "esbuild";
import { describe, expect, it } from "vitest";

async function renderWebProbe(contents: string) {
  const { outputFiles } = await build({
    stdin: {
      contents,
      resolveDir: path.resolve(import.meta.dirname, "../../.."),
      loader: "jsx",
    },
    bundle: true,
    platform: "node",
    format: "cjs",
    write: false,
    mainFields: ["browser", "module", "main"],
    conditions: ["browser"],
    resolveExtensions: [".web.tsx", ".web.ts", ".web.js", ".tsx", ".ts", ".js", ".json"],
    alias: { "react-native": "react-native-web", "@": path.resolve(import.meta.dirname, "../..") },
    jsx: "automatic",
    define: { __DEV__: "true", "process.env.NODE_ENV": '"development"' },
  });
  return spawnSync(process.execPath, ["-"], {
    input: outputFiles[0].text,
    encoding: "utf8",
  });
}

const THEMES = `
  StyleSheet.configure({
    themes: {
      light: { colorScheme: "light", colors: { foreground: "#111111" }, spacing: [0, 4], fontWeight: {} },
      dark: { colorScheme: "dark", colors: { foreground: "#eeeeee" }, spacing: [0, 4], fontWeight: {} },
    },
    settings: { initialTheme: "light" },
  });
`;

interface Rendered {
  explicit: string;
  light: string;
  dark: string;
}

describe("PaseoLogo", () => {
  it("draws the D:GPT logo in its own colors for the theme, or in one given color", async () => {
    const result = await renderWebProbe(`
      import React from "react";
      import { renderToStaticMarkup } from "react-dom/server";
      import { StyleSheet, UnistylesRuntime } from "react-native-unistyles";
      ${THEMES}
      const { PaseoLogo } = require("./src/components/icons/paseo-logo");
      const explicit = renderToStaticMarkup(<PaseoLogo size={24} color="#123456" />);
      const light = renderToStaticMarkup(<PaseoLogo size={32} />);
      UnistylesRuntime.setTheme("dark");
      const dark = renderToStaticMarkup(<PaseoLogo size={32} />);
      console.log(JSON.stringify({ explicit, light, dark }));
    `);

    expect(result.status, result.stderr).toBe(0);
    const rendered = JSON.parse(result.stdout) as Rendered;
    expect(rendered.explicit).toContain('width="24"');
    expect(rendered.explicit).toContain('height="24"');
    expect(rendered.explicit.match(/fill="#123456"/g)).toHaveLength(3);
    expect(rendered.light).toContain('width="32"');
    for (const color of ["#167E5C", "#1E6AA6", "#A86C0E"]) expect(rendered.light).toContain(color);
    for (const color of ["#2EB886", "#4F9ED4", "#EAB65D"]) expect(rendered.dark).toContain(color);
  });

  it("puts the product name beside the logo", async () => {
    const result = await renderWebProbe(`
      import React from "react";
      import { renderToStaticMarkup } from "react-dom/server";
      import { StyleSheet } from "react-native-unistyles";
      ${THEMES}
      const { PaseoLockup } = require("./src/components/icons/paseo-logo");
      console.log(renderToStaticMarkup(<PaseoLockup height={22} color="#123456" />));
    `);

    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toContain("D:GPT Studio");
    expect(result.stdout).toContain('height="22"');
  });
});
