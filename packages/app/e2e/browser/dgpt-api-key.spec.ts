import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, metroTest as test } from "../support/fixtures";
import { startIsolatedHostDaemon } from "../support/helpers/isolated-host-daemon";
import {
  continueSetup,
  expectSetupStep,
  goToSetupStep,
  openAppAsNewUser,
  setupModal,
  skipSetup,
} from "../support/helpers/onboarding";
import { openSettingsHostSection } from "../support/helpers/settings";

const GOOD_KEY = "sk-dgpt-e2e-good-key-1234";
const BAD_KEY = "sk-dgpt-e2e-bad-key-9876";

/** Lists two models for the good key and refuses every other one, when `release` lets it. */
async function startGateway() {
  let gate: Promise<void> = Promise.resolve();
  const server = createServer((request, response) => {
    void gate.then(() => {
      const accepted = request.headers.authorization === `Bearer ${GOOD_KEY}`;
      response.writeHead(accepted ? 200 : 401, { "content-type": "application/json" });
      response.end(
        JSON.stringify(accepted ? { data: [{ id: "gpt-e2e-1" }, { id: "gpt-e2e-2" }] } : {}),
      );
      return undefined;
    });
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    hold(): () => void {
      let release = () => {};
      gate = new Promise((resolve) => (release = resolve));
      return release;
    },
    async close() {
      server.closeAllConnections();
      server.close();
      await once(server, "close");
    },
  };
}

/** A host with its own HOME, so the key never lands in the real ~/.dgpt. */
async function startDgptHost(gatewayUrl: string) {
  const serverId = `srv_dgpt_key_${randomUUID().slice(0, 8)}`;
  const home = await mkdtemp(path.join(tmpdir(), "dgpt-key-home-"));
  const {
    DGPT_API_KEY: _key,
    DGPT_CODING_AGENT_DIR: _agentDir,
    DGPT_CODING_AGENT_SESSION_DIR: _sessionDir,
    ...env
  } = process.env;
  const daemon = await startIsolatedHostDaemon(serverId, {
    environment: { ...env, HOME: home, DGPT_API_BASE_URL: gatewayUrl },
  });
  return {
    serverId,
    port: daemon.port,
    readAuth: async () =>
      JSON.parse(await readFile(path.join(home, ".dgpt", "agent", "auth.json"), "utf8")) as Record<
        string,
        unknown
      >,
    async close() {
      await daemon.close();
      await rm(home, { recursive: true, force: true });
    },
  };
}

test("a new user sets the D:GPT API key in setup, and removes it in Settings", async ({
  page,
}, testInfo) => {
  test.setTimeout(180_000);
  const gateway = await startGateway();
  const host = await startDgptHost(gateway.url);
  const setup = setupModal(page);
  const input = page.getByTestId("dgpt-api-key-input");
  const button = (name: string) => setup.getByRole("button", { name, exact: true });

  try {
    await openAppAsNewUser(page, host);
    await expect(setup.getByRole("tab", { name: "API key", exact: true })).toBeVisible({
      timeout: 60_000,
    });
    await goToSetupStep(page, "API key");

    await test.step("without a key, Continue moves on", async () => {
      await expectSetupStep(page, "Connect D:GPT");
      await expect(setup.getByText("Not set", { exact: true })).toBeVisible();
      await expect(setup.getByText(gateway.url, { exact: true })).toBeVisible();
      await page.screenshot({ path: testInfo.outputPath("1-empty.png") });
      await continueSetup(page);
      await expectSetupStep(page, "Add your projects");
      await goToSetupStep(page, "API key");
    });

    await test.step("a refused key stays in the field and on the step, even after moving around", async () => {
      await input.fill(BAD_KEY);
      await button("Verify & continue").click();
      await expect(page.getByTestId("dgpt-api-key-error")).toBeVisible();
      await page.screenshot({ path: testInfo.outputPath("2-refused.png") });
      await expectSetupStep(page, "Connect D:GPT");
      await goToSetupStep(page, "Appearance");
      await goToSetupStep(page, "API key");
      await expect(input).toHaveValue(BAD_KEY);
    });

    await test.step("a save that finishes after the user left the step does not move setup", async () => {
      const release = gateway.hold();
      await input.fill(GOOD_KEY);
      await input.press("Enter");
      await expect(button("Verifying...")).toBeDisabled();
      await goToSetupStep(page, "Appearance");
      await goToSetupStep(page, "API key");
      release();
      await expect(setup.getByText("Saved", { exact: true })).toBeVisible({ timeout: 60_000 });
      await expect(input).toHaveValue("");
      await expectSetupStep(page, "Connect D:GPT");
      expect(await host.readAuth()).toEqual({ dgpt: { type: "api_key", key: GOOD_KEY } });
      await page.screenshot({ path: testInfo.outputPath("3-saved.png") });
    });

    await test.step("Enter saves and moves on", async () => {
      await input.fill(GOOD_KEY);
      await input.press("Enter");
      await expectSetupStep(page, "Add your projects");
    });

    await test.step("Settings offers no other providers, and removes the key", async () => {
      await skipSetup(page);
      await page.locator('[data-testid="sidebar-settings"]:visible').first().click();
      await openSettingsHostSection(page, host.serverId, "providers");
      await expect(page.getByTestId("provider-list")).toBeVisible();
      await expect(page.getByTestId("provider-list-add")).toHaveCount(0);
      await expect(page.getByTestId("provider-list-add-row")).toHaveCount(0);
      await page.screenshot({ path: testInfo.outputPath("4-list.png") });
      await page.getByRole("button", { name: "D:GPT provider details", exact: true }).click();
      await expect(page.getByTestId("dgpt-api-key-badge-stored")).toBeVisible();
      await page.screenshot({ path: testInfo.outputPath("5-detail.png") });

      page.once("dialog", (dialog) => void dialog.accept());
      await page.getByTestId("dgpt-api-key-remove").click();
      await expect(page.getByTestId("dgpt-api-key-badge-none")).toBeVisible({ timeout: 60_000 });
      expect(await host.readAuth()).toEqual({});
    });
  } finally {
    await host.close();
    await gateway.close();
  }
});
