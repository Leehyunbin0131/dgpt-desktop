import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";
import { APP_PRIVILEGED_SCHEME, APP_SCHEME, createAppProtocolHandler } from "./app-scheme.js";

describe("app-scheme", () => {
  it("registers the product scheme with standard, secure, fetch, and codeCache privileges", () => {
    expect(APP_SCHEME).toBe("dgpt-desktop");
    expect(APP_PRIVILEGED_SCHEME).toEqual({
      scheme: "dgpt-desktop",
      privileges: {
        standard: true,
        secure: true,
        supportFetchAPI: true,
        codeCache: true,
      },
    });
  });

  it("routes SPA fallbacks, redirects /index.html, blocks traversal, and fetches static assets", async () => {
    const appDistDir = path.resolve(tmpdir(), "paseo-app-dist-test");
    const fetchedUrls: string[] = [];
    const handler = createAppProtocolHandler({
      appDistDir,
      fetchFile: (fileUrl) => {
        fetchedUrls.push(fileUrl);
        return new Response("ok", { status: 200 });
      },
    });

    const wrongHost = await handler({ url: "dgpt-desktop://settings/general" });
    expect(wrongHost.status).toBe(404);

    const rootIndexRedirect = await handler({
      url: "dgpt-desktop://app/index.html?serverId=s1#top",
    });
    expect(rootIndexRedirect.status).toBe(307);
    expect(rootIndexRedirect.headers.get("location")).toBe("dgpt-desktop://app/?serverId=s1#top");

    const nestedIndexRedirect = await handler({ url: "dgpt-desktop://app/chat/index.html" });
    expect(nestedIndexRedirect.status).toBe(307);
    expect(nestedIndexRedirect.headers.get("location")).toBe("dgpt-desktop://app/chat");

    const traversal = await handler({ url: "dgpt-desktop://app/..%2Fsecret.js" });
    expect(traversal.status).toBe(404);

    const encodedTraversal = await handler({ url: "dgpt-desktop://app/%2e%2e%2fsecret.js" });
    expect(encodedTraversal.status).toBe(404);

    const spaRoute = await handler({ url: "dgpt-desktop://app/new?serverId=srv-1" });
    expect(spaRoute.status).toBe(200);

    const jsAsset = await handler({
      url: "dgpt-desktop://app/_expo/static/js/web/entry-abc123.js",
    });
    expect(jsAsset.status).toBe(200);

    expect(fetchedUrls).toEqual([
      pathToFileURL(path.join(appDistDir, "index.html")).toString(),
      pathToFileURL(path.join(appDistDir, "_expo/static/js/web/entry-abc123.js")).toString(),
    ]);
  });
});
