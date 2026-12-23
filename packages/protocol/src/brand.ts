/** D:GPT for Desktop's identity, for the places where Paseo's sources spell out their own. */

/**
 * The name the app shows. The installer, the releases and the documents use the full name,
 * D:GPT for Desktop.
 */
export const PRODUCT_NAME = "D:GPT";
/** For file names, commands and URL schemes, where the colon and the space are not allowed. */
export const PRODUCT_SLUG = "dgpt-desktop";
/** The app's file name on macOS, and its install folder on Linux: the full name without its colon. */
export const PRODUCT_FILE_NAME = "DGPT for Desktop";

export const REPOSITORY = { owner: "Leehyunbin0131", repo: "dgpt-desktop" } as const;
export const REPOSITORY_URL = `https://github.com/${REPOSITORY.owner}/${REPOSITORY.repo}`;

/**
 * Paseo listens on 6767. A port of its own lets both run on one computer, and keeps this app from
 * connecting to a Paseo daemon. 4783 spells GPTD on a phone keypad.
 */
export const DEFAULT_DAEMON_PORT = 4783;

/** Where a pairing link points when a relay is configured without a web app of its own. */
export const PAIRING_LINK_BASE_URL = `${PRODUCT_SLUG}://pair`;

/** The mobile apps in the stores are Paseo's, so setup offers no phone step. */
export const HAS_MOBILE_APP = false;

/**
 * The documentation page for a topic, or null while the product has no documentation of its own.
 * A link without an address is not shown. Paseo's topics are the `public-docs/` file names.
 */
export function docsUrl(_topic: string): string | null {
  return null;
}
