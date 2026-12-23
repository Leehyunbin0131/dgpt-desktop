// The text rules that turn Paseo's user-visible wording into D:GPT for Desktop's.
//
// Internal identifiers stay as they are so new Paseo releases keep merging: `@getpaseo/*`
// packages, `PASEO_*` variables, `paseo.json`, `paseo-plugin.json`, the `.paseo/` project folder,
// the `paseo` MCP server name, IPC channels and headers.

/** The name the app shows. */
export const PRODUCT_NAME = "D:GPT";
const FULL_NAME = "D:GPT for Desktop";
export const PRODUCT_SLUG = "dgpt-desktop";

const CLI_COMMANDS = [
  "agent",
  "archive",
  "attach",
  "clone",
  "config",
  "daemon",
  "delete",
  "heartbeat",
  "import",
  "inspect",
  "logs",
  "ls",
  "onboard",
  "open",
  "permit",
  "plugin",
  "project",
  "provider",
  "reload",
  "restart",
  "run",
  "schedule",
  "script",
  "send",
  "speech",
  "start",
  "status",
  "stop",
  "terminal",
  "update",
  "usage",
  "wait",
  "workspace",
  "worktree",
].join("|");

export const RULES = [
  // "Paseo Desktop" is the app itself, as opposed to the daemon it manages.
  { pattern: /\bPaseo Desktop\b/g, replacement: PRODUCT_NAME },
  // "D:GPT CLI" is another product, the `dgpt` command.
  { pattern: /\bPaseo(?= CLI\b)|(?<=\bCLI (?:d[eo] )?)Paseo\b/g, replacement: FULL_NAME },
  // "Paseo Hub" is Paseo's own hosted service, "Paseo Helper" and "Paseo.app" are bundle paths in
  // fixtures, and "X-Paseo-*" is a header. The text is raw source, so `\\n` may touch the name.
  // Our own text writes "upstream Paseo" where it does mean Paseo.
  {
    pattern:
      /(?<=\\n|(?<![\w./\\@]|X-|upstream ))Paseo(?![\w/]|\\(?!n))(?!\.(?:app|exe|bin|desktop|AppImage|icon|dmg)\b)(?!-(?!managed|owned|supplied|generated|internal))(?! (?:Hub|Helper|Login Helper)\b)/g,
    replacement: PRODUCT_NAME,
  },
  // `paseo daemon start`, `paseo --help`, `Usage: paseo`.
  {
    pattern: new RegExp(
      `(?<![\\w./@~$-])paseo(?= (?:(?:${CLI_COMMANDS})\\b(?!:)|--[a-z]|<|\\[options\\]))`,
      "g",
    ),
    replacement: PRODUCT_SLUG,
  },
  { pattern: /(?<=Usage: )paseo\b/g, replacement: PRODUCT_SLUG },
  // In-app links and the packaged renderer's origin.
  { pattern: /(?<![\w-])paseo:\/\//g, replacement: `${PRODUCT_SLUG}://` },
  // The data folder in the home directory. A project's own `.paseo/` folder keeps its name.
  { pattern: /~\/\.paseo\b/g, replacement: `~/.${PRODUCT_SLUG}` },
  { pattern: /\.paseo\/worktrees\b/g, replacement: `.${PRODUCT_SLUG}/worktrees` },
  // Bundled skills. `paseo-plugin.json` is the plugin manifest, and `paseo-plugin://` marks stack
  // frames of plugin code, which a regular expression reads back.
  {
    pattern: /(?<![\w./-])(\/?)paseo-(advisor|committee|handoff|help|plugin)(?![\w.-]|:\/\/)/g,
    replacement: `$1${PRODUCT_SLUG}-$2`,
  },
];

// Translations name the CLI and the MCP server entry in prose, in every language's word order.
const TRANSLATION_RULES = [
  { pattern: /(?<![\w./@-])paseo\b(?![./-]\w)/g, replacement: PRODUCT_SLUG },
];

// Agents read the skills, and "D:GPT" alone could also mean the D:GPT CLI there.
// The main skill is called plain "paseo", which only its own Markdown refers to.
const SKILL_RULES = [
  { pattern: /(?<![\w:])D:GPT\b(?! (?:for Desktop|CLI)\b)/g, replacement: FULL_NAME },
  { pattern: /^name: paseo$/gm, replacement: `name: ${PRODUCT_SLUG}` },
  { pattern: /\*\*paseo\*\*/g, replacement: `**${PRODUCT_SLUG}**` },
];

function apply(rules, text) {
  return rules.reduce(
    (result, { pattern, replacement }) => result.replace(pattern, replacement),
    text,
  );
}

export function rebrandText(text) {
  return apply(RULES, text);
}

export function rebrandTranslation(text) {
  return apply(TRANSLATION_RULES, rebrandText(text));
}

export function rebrandSkill(text) {
  return apply(SKILL_RULES, rebrandText(text));
}
