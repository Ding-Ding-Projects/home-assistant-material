import {
  BESIDE_FRAME_ATTRIBUTE,
  MAIN_WINDOW_NAME,
} from "../../data/main_window";

export const mainWindow = (() => {
  try {
    // A page beside keeps its own address. This can run before the app names
    // its window, so a page beside would otherwise take the window around it.
    if (
      window.self !== window.top &&
      window.frameElement?.hasAttribute(BESIDE_FRAME_ATTRIBUTE)
    ) {
      return window;
    }
    return window.name === MAIN_WINDOW_NAME
      ? window
      : parent.name === MAIN_WINDOW_NAME
        ? parent
        : top!;
  } catch {
    return window;
  }
})();
