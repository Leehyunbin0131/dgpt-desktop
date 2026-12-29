import { Menu, nativeImage, Tray } from "electron";

// Linux sends the bitmap to the panel over D-Bus, and the packaged icon is 512 px.
const TRAY_ICON_SIZE = 32;

function trayImage(iconPath: string | null): Electron.NativeImage {
  if (!iconPath) return nativeImage.createEmpty();
  const image = nativeImage.createFromPath(iconPath);
  // A Windows .ico already carries the tray sizes.
  if (iconPath.endsWith(".ico")) return image;
  return image.resize({ width: TRAY_ICON_SIZE, height: TRAY_ICON_SIZE });
}

export function createBackgroundTray(input: {
  appName: string;
  iconPath: string | null;
  open: () => void;
  quit: () => void;
}): Tray {
  const tray = new Tray(trayImage(input.iconPath));
  tray.setToolTip(input.appName);
  // GNOME and other panels open the menu on every click, so the menu needs its own Open.
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: `Open ${input.appName}`, click: input.open },
      { type: "separator" },
      { label: `Quit ${input.appName}`, click: input.quit },
    ]),
  );
  tray.on("click", input.open);
  return tray;
}
