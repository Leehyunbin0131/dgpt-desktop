import { describe, expect, test } from "vitest";
import {
  ServerInfoStatusPayloadSchema,
  SessionInboundMessageSchema,
  SessionOutboundMessageSchema,
} from "./messages.js";
import { validateWSOutboundMessage } from "./validation/ws-outbound.js";

const status = { requestId: "1", configured: false, source: "none", error: null };

describe("D:GPT auth messages", () => {
  test.each([
    { type: "dgpt.auth.get_status.request", requestId: "1" },
    { type: "dgpt.auth.set_api_key.request", requestId: "1", apiKey: "key" },
    { type: "dgpt.auth.set_api_key.request", requestId: "1", apiKey: "key", validate: false },
    { type: "dgpt.auth.clear_api_key.request", requestId: "1" },
  ])("accepts the request $type", (message) => {
    expect(SessionInboundMessageSchema.parse(message)).toEqual(message);
    expect(SessionInboundMessageSchema.parse({ ...message, later: true })).toEqual(message);
  });

  test.each([
    { type: "dgpt.auth.get_status.response", payload: status },
    {
      type: "dgpt.auth.get_status.response",
      payload: { ...status, keyHint: null, gatewayUrl: "https://gw.example" },
    },
    { type: "dgpt.auth.set_api_key.response", payload: { ...status, success: false } },
    {
      type: "dgpt.auth.set_api_key.response",
      payload: { ...status, success: true, source: "stored", keyHint: "••••", modelCount: 0 },
    },
    { type: "dgpt.auth.clear_api_key.response", payload: { ...status, success: true } },
  ])("accepts the response $type", (message) => {
    expect(SessionOutboundMessageSchema.parse(message)).toEqual(message);
    expect(validateWSOutboundMessage({ type: "session", message })).toMatchObject({
      success: true,
      data: { message },
    });
  });

  test("the feature flag is optional", () => {
    const info = { status: "server_info", serverId: "host" };
    expect(ServerInfoStatusPayloadSchema.parse(info).features?.dgptAuth).toBeUndefined();
    expect(
      ServerInfoStatusPayloadSchema.parse({ ...info, features: { dgptAuth: true } }).features
        ?.dgptAuth,
    ).toBe(true);
  });
});
