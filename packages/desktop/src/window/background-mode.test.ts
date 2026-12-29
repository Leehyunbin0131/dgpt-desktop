import { describe, expect, it } from "vitest";
import { createBackgroundMode, type BackgroundableWindow } from "./background-mode.js";

class FakeWindow implements BackgroundableWindow {
  destroyed = false;
  visible = true;
  minimized = false;
  focused = false;
  private readonly closeListeners: Array<(event: { preventDefault(): void }) => void> = [];
  private readonly listeners = { show: [] as Array<() => void>, closed: [] as Array<() => void> };

  on(event: "close" | "show" | "closed", listener: (event: { preventDefault(): void }) => void) {
    if (event === "close") this.closeListeners.push(listener);
    else this.listeners[event].push(listener as () => void);
  }

  isDestroyed = () => this.destroyed;
  isMinimized = () => this.minimized;

  restore() {
    this.minimized = false;
  }

  show() {
    this.visible = true;
    for (const listener of this.listeners.show) listener();
  }

  focus() {
    this.focused = true;
  }

  hide() {
    this.visible = false;
    this.focused = false;
  }

  /** Like Electron, `close()` asks the listeners first and destroys unless one objects. */
  close() {
    if (this.requestClose()) this.destroy();
  }

  requestClose(): boolean {
    let prevented = false;
    const event = {
      preventDefault: () => {
        prevented = true;
      },
    };
    for (const listener of this.closeListeners) listener(event);
    return !prevented;
  }

  destroy() {
    this.destroyed = true;
    this.visible = false;
    for (const listener of this.listeners.closed) listener();
  }
}

function harness(options: { keepRunningOnClose?: () => Promise<boolean> } = {}) {
  const trays: Array<{ open: () => void; destroyed: boolean }> = [];
  const errors: unknown[] = [];
  let trayError: Error | null = null;
  const mode = createBackgroundMode({
    keepRunningOnClose: options.keepRunningOnClose ?? (async () => true),
    createTray: ({ open }) => {
      if (trayError) throw trayError;
      const tray = { open, destroyed: false };
      trays.push(tray);
      return {
        destroy: () => {
          tray.destroyed = true;
        },
      };
    },
    onError: (error) => errors.push(error),
  });
  return {
    mode,
    errors,
    trays,
    visibleTrays: () => trays.filter((tray) => !tray.destroyed),
    failTray: (error: Error) => {
      trayError = error;
    },
    openWindow: () => {
      const win = new FakeWindow();
      mode.manage(win);
      return win;
    },
  };
}

const settle = () => new Promise<void>((resolve) => setImmediate(resolve));

describe("background mode", () => {
  it("hides the last window behind a tray icon instead of closing it", async () => {
    const h = harness();
    const win = h.openWindow();

    win.close();
    await settle();

    expect(win.destroyed).toBe(false);
    expect(win.visible).toBe(false);
    expect(h.visibleTrays()).toHaveLength(1);
  });

  it("brings the window back from the tray and removes the icon", async () => {
    const h = harness();
    const win = h.openWindow();
    win.close();
    await settle();

    h.trays[0].open();

    expect(win.visible).toBe(true);
    expect(win.focused).toBe(true);
    expect(h.visibleTrays()).toHaveLength(0);
  });

  it("goes to the background again after the window came back", async () => {
    const h = harness();
    const win = h.openWindow();
    win.close();
    await settle();
    expect(h.mode.reveal()).toBe(true);

    win.close();
    await settle();

    expect(win.destroyed).toBe(false);
    expect(win.visible).toBe(false);
    expect(h.visibleTrays()).toHaveLength(1);
  });

  it("removes the icon when something else shows the window, such as a notification", async () => {
    const h = harness();
    const win = h.openWindow();
    win.close();
    await settle();

    win.show();

    expect(h.visibleTrays()).toHaveLength(0);
    expect(h.mode.reveal()).toBe(false);
  });

  it("closes for real when the user turned the setting off", async () => {
    const h = harness({ keepRunningOnClose: async () => false });
    const win = h.openWindow();

    win.close();
    await settle();

    expect(win.destroyed).toBe(true);
    expect(h.trays).toHaveLength(0);
  });

  it("closes additional windows and keeps only the last one", async () => {
    const h = harness();
    const first = h.openWindow();
    const second = h.openWindow();

    first.close();
    second.close();
    await settle();

    expect(first.destroyed).toBe(true);
    expect(second.destroyed).toBe(false);
    expect(h.visibleTrays()).toHaveLength(1);
  });

  it("keeps the last window when all of them are closed at once", async () => {
    const h = harness();
    const first = h.openWindow();
    const second = h.openWindow();

    // Electron destroys a window some time after its close event.
    first.requestClose();
    second.close();
    first.destroy();
    await settle();

    expect(second.destroyed).toBe(false);
    expect(h.visibleTrays()).toHaveLength(1);
  });

  it("closes a window opened over the hidden one and stays in the background", async () => {
    const h = harness();
    const first = h.openWindow();
    first.close();
    await settle();
    const second = h.openWindow();

    second.close();
    await settle();

    expect(second.destroyed).toBe(true);
    expect(first.destroyed).toBe(false);
    expect(h.visibleTrays()).toHaveLength(1);
  });

  it("closes the hidden window too when the last visible one closes with the setting off", async () => {
    let keepRunning = true;
    const h = harness({ keepRunningOnClose: async () => keepRunning });
    const first = h.openWindow();
    first.close();
    await settle();
    const second = h.openWindow();
    keepRunning = false;

    second.close();
    await settle();

    expect(second.destroyed).toBe(true);
    expect(first.destroyed).toBe(true);
    expect(h.visibleTrays()).toHaveLength(0);
  });

  it("does not hold up a quit", async () => {
    const h = harness();
    const win = h.openWindow();

    h.mode.handleQuitStarted();
    win.close();

    expect(win.destroyed).toBe(true);
  });

  it("closes for real when the quit starts while the setting is being read", async () => {
    let answer!: (keepRunning: boolean) => void;
    const h = harness({
      keepRunningOnClose: () =>
        new Promise((resolve) => {
          answer = resolve;
        }),
    });
    const win = h.openWindow();

    win.close();
    h.mode.handleQuitStarted();
    answer(true);
    await settle();

    expect(win.destroyed).toBe(true);
    expect(h.trays).toHaveLength(0);
  });

  it("lets an outside close request end the hidden window", async () => {
    const h = harness();
    const win = h.openWindow();
    win.close();
    await settle();

    win.close();

    expect(win.destroyed).toBe(true);
    expect(h.visibleTrays()).toHaveLength(0);
    expect(h.mode.reveal()).toBe(false);
  });

  it("keeps running when the setting cannot be read", async () => {
    const error = new Error("unreadable settings");
    const h = harness({ keepRunningOnClose: () => Promise.reject(error) });
    const win = h.openWindow();

    win.close();
    await settle();

    expect(win.destroyed).toBe(false);
    expect(h.errors).toEqual([error]);
  });

  it("can still be revealed when the desktop has no tray", async () => {
    const h = harness();
    const error = new Error("no tray");
    h.failTray(error);
    const win = h.openWindow();

    win.close();
    await settle();

    expect(win.visible).toBe(false);
    expect(h.errors).toEqual([error]);
    expect(h.mode.reveal()).toBe(true);
    expect(win.visible).toBe(true);
  });
});
