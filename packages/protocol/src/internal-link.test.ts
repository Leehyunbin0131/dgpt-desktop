import { describe, expect, it } from "vitest";
import {
  buildInternalLink,
  buildInternalLinkRoute,
  isPaseoInternalLinkTarget,
  parseInternalLink,
  type PaseoInternalLinkTarget,
} from "./internal-link.js";

describe("internal D:GPT links", () => {
  it("round-trips agent, workspace, and static top-level targets", () => {
    const cases: Array<{ target: PaseoInternalLinkTarget; link: string; route: string }> = [
      {
        target: { kind: "agent", serverId: "server/main", agentId: "agent 123" },
        link: "dgpt-desktop://h/server%2Fmain/agent/agent%20123",
        route: "/h/server%2Fmain/agent/agent%20123",
      },
      {
        target: { kind: "workspace", serverId: "srv-1", workspaceId: "ws-42" },
        link: "dgpt-desktop://h/srv-1/workspace/ws-42",
        route: "/h/srv-1/workspace/ws-42",
      },
      {
        target: { kind: "route", route: "/settings" },
        link: "dgpt-desktop://settings",
        route: "/settings",
      },
      {
        target: { kind: "route", route: "/settings/general" },
        link: "dgpt-desktop://settings/general",
        route: "/settings/general",
      },
      {
        target: { kind: "route", route: "/settings/notifications" },
        link: "dgpt-desktop://settings/notifications",
        route: "/settings/notifications",
      },
      {
        target: { kind: "route", route: "/sessions" },
        link: "dgpt-desktop://sessions",
        route: "/sessions",
      },
      {
        target: { kind: "route", route: "/schedules" },
        link: "dgpt-desktop://schedules",
        route: "/schedules",
      },
      {
        target: { kind: "route", route: "/open-project" },
        link: "dgpt-desktop://open-project",
        route: "/open-project",
      },
      {
        target: { kind: "route", route: "/new" },
        link: "dgpt-desktop://new",
        route: "/new",
      },
    ];

    for (const entry of cases) {
      expect(buildInternalLink(entry.target)).toBe(entry.link);
      expect(buildInternalLinkRoute(entry.target)).toBe(entry.route);
      expect(parseInternalLink(entry.link)).toEqual(entry.target);
      expect(isPaseoInternalLinkTarget(entry.target)).toBe(true);
    }
  });

  it("normalizes uppercase scheme, host, trailing slashes, and settings section casing", () => {
    expect(parseInternalLink("DGPT-DESKTOP://SETTINGS/GENERAL/")).toEqual({
      kind: "route",
      route: "/settings/general",
    });
    expect(parseInternalLink("DGPT-DESKTOP://SESSIONS/")).toEqual({
      kind: "route",
      route: "/sessions",
    });
    expect(parseInternalLink("DGPT-DESKTOP://H/srv-1/agent/a-1")).toEqual({
      kind: "agent",
      serverId: "srv-1",
      agentId: "a-1",
    });
  });

  it("rejects Electron bundle origin, pairing links, query/hash mutations, and unknown routes", () => {
    const rejected = [
      "dgpt-desktop://app/",
      "dgpt-desktop://app/h/srv/agent/a1",
      "dgpt-desktop://app/settings",
      "dgpt-desktop://pair#offer=abc",
      "dgpt-desktop://pair#connect=abc",
      "dgpt-desktop://pair",
      "dgpt-desktop://h/srv/agent/a1?message=hello",
      "dgpt-desktop://h/srv/agent/a1#frag",
      "dgpt-desktop://h/srv/agent/a1/extra",
      "dgpt-desktop://h/srv/workspace/ws1?open=terminal:t1",
      "dgpt-desktop://h/srv/unknown/id",
      "dgpt-desktop://h/srv",
      "dgpt-desktop://settings/unknown-section",
      "dgpt-desktop://settings/general/extra",
      "dgpt-desktop://new?dir=/tmp",
      "dgpt-desktop://sessions/extra",
      "dgpt-desktop://unknown",
      "dgpt-desktop://user@settings",
      "dgpt-desktop://settings:8080",
      "https://h/srv/agent/a1",
      "dgpt-desktop://h/%E0%A4%A/agent/a1",
      "not-a-url",
    ];

    for (const candidate of rejected) {
      expect(parseInternalLink(candidate), `expected null for ${candidate}`).toBeNull();
    }
  });

  it("validates runtime target payloads with isPaseoInternalLinkTarget", () => {
    expect(isPaseoInternalLinkTarget(null)).toBe(false);
    expect(isPaseoInternalLinkTarget({})).toBe(false);
    expect(isPaseoInternalLinkTarget({ kind: "agent", serverId: "", agentId: "a" })).toBe(false);
    expect(isPaseoInternalLinkTarget({ kind: "workspace", serverId: "s", workspaceId: " " })).toBe(
      false,
    );
    expect(isPaseoInternalLinkTarget({ kind: "route", route: "/pair" })).toBe(false);
    expect(isPaseoInternalLinkTarget({ kind: "route", route: "/settings/evil" })).toBe(false);
  });
});
