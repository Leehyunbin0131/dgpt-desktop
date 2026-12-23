interface CloseEvent {
  preventDefault(): void;
}

export interface BackgroundableWindow {
  on(event: "close", listener: (event: CloseEvent) => void): unknown;
  on(event: "show" | "closed", listener: () => void): unknown;
  isDestroyed(): boolean;
  isMinimized(): boolean;
  restore(): void;
  show(): void;
  focus(): void;
  hide(): void;
  close(): void;
}

interface BackgroundTray {
  destroy(): void;
}

export interface BackgroundModeDeps {
  /** Reads the user's choice at close time, so a changed setting needs no subscription. */
  keepRunningOnClose: () => Promise<boolean>;
  createTray: (actions: { open: () => void }) => BackgroundTray;
  onError: (error: unknown) => void;
}

export interface BackgroundMode {
  manage(win: BackgroundableWindow): void;
  /** Brings back the hidden window. Returns false when the app is not in the background. */
  reveal(): boolean;
  /** From here on every close is final. */
  handleQuitStarted(): void;
}

/**
 * Closing the last window hides it and leaves a tray icon, so agents keep working.
 * The window is hidden, not destroyed, because its renderer raises the
 * "agent finished" notifications.
 */
export function createBackgroundMode(deps: BackgroundModeDeps): BackgroundMode {
  let quitting = false;
  // A window leaves this set once its close is final, before it is destroyed, so closing
  // all windows at once still keeps the last one.
  const openWindows = new Set<BackgroundableWindow>();
  let hidden: { win: BackgroundableWindow; tray: BackgroundTray | null } | null = null;

  function leaveBackground(win: BackgroundableWindow): void {
    if (hidden?.win !== win) return;
    const { tray } = hidden;
    hidden = null;
    tray?.destroy();
  }

  function reveal(): boolean {
    if (!hidden || hidden.win.isDestroyed()) return false;
    const { win } = hidden;
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
    return true;
  }

  function enterBackground(win: BackgroundableWindow): void {
    hidden = { win, tray: null };
    win.hide();
    try {
      hidden.tray = deps.createTray({ open: () => void reveal() });
    } catch (error) {
      // Launching the app again still reveals the window.
      deps.onError(error);
    }
  }

  async function readKeepRunning(): Promise<boolean> {
    try {
      return await deps.keepRunningOnClose();
    } catch (error) {
      deps.onError(error);
      // Hiding can be undone. Quitting stops the agents.
      return true;
    }
  }

  function manage(win: BackgroundableWindow): void {
    let deciding = false;
    let closeForReal = false;

    const hasOtherWindow = () => [...openWindows].some((other) => other !== win);
    const isFinalClose = () => quitting || closeForReal || hasOtherWindow();

    async function hideOrClose(): Promise<void> {
      deciding = true;
      const keepRunning = await readKeepRunning();
      deciding = false;
      if (win.isDestroyed()) return;
      if (keepRunning && !isFinalClose()) {
        enterBackground(win);
        return;
      }
      closeForReal = true;
      win.close();
    }

    openWindows.add(win);
    win.on("close", (event) => {
      // Nobody can click Close on a hidden window. That request comes from outside,
      // such as the Windows installer replacing the app.
      if (isFinalClose() || hidden?.win === win) {
        openWindows.delete(win);
        return;
      }
      event.preventDefault();
      if (!deciding) void hideOrClose();
    });
    win.on("show", () => leaveBackground(win));
    win.on("closed", () => {
      openWindows.delete(win);
      leaveBackground(win);
    });
  }

  return {
    manage,
    reveal,
    handleQuitStarted() {
      quitting = true;
    },
  };
}
