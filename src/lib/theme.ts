export type Theme = "light" | "dark";

const STORAGE_KEY = "kitabi-theme";

export function getInitialTheme(): Theme {
  if (typeof document !== "undefined") {
    const active = document.documentElement.dataset.theme;
    if (active === "light" || active === "dark") return active;
  }
  if (typeof window !== "undefined") {
    try {
      const stored = window.localStorage.getItem(STORAGE_KEY);
      if (stored === "light" || stored === "dark") return stored;
    } catch {
      // Local storage may be unavailable in private contexts.
    }
    if (window.matchMedia("(prefers-color-scheme: dark)").matches) return "dark";
  }
  return "light";
}

type ViewTransitionHandle = {
  finished: Promise<void>;
  ready?: Promise<void>;
};

type ViewTransitionDocument = Document & {
  startViewTransition?: (callback: () => void) => ViewTransitionHandle;
};

/** Where the theme reveal should start, in viewport coordinates. */
export interface ThemeOrigin {
  x: number;
  y: number;
}

/**
 * Finds the click point for the reveal. Keyboard activation (Enter/Space) has
 * no pointer coordinates, so it falls back to the centre of the toggle.
 */
export function clickOrigin(event: {
  clientX: number;
  clientY: number;
  detail: number;
  currentTarget: {
    getBoundingClientRect(): {
      left: number;
      top: number;
      width: number;
      height: number;
    };
  };
}): ThemeOrigin {
  if (event.detail === 0) {
    const rect = event.currentTarget.getBoundingClientRect();
    return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
  }
  return { x: event.clientX, y: event.clientY };
}

const THEME_REVEAL_MS = 520;
const THEME_REVEAL_EASING = "cubic-bezier(0.22, 1, 0.36, 1)";

let transitionActive = false;

/** Keeps the browser chrome in step with the stylesheet's paper token. */
export function syncThemeMeta(): void {
  if (typeof document === "undefined") return;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (!meta) return;
  const paper = getComputedStyle(document.documentElement)
    .getPropertyValue("--paper")
    .trim();
  if (paper) meta.setAttribute("content", paper);
}

function commitTheme(theme: Theme): void {
  document.documentElement.dataset.theme = theme;
  document.documentElement.style.colorScheme = theme;
  syncThemeMeta();
  try {
    window.localStorage.setItem(STORAGE_KEY, theme);
  } catch {
    // The theme still applies for this session.
  }
}

export function applyTheme(theme: Theme, origin?: ThemeOrigin): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const doc = document as ViewTransitionDocument;

  if (doc.startViewTransition && !reduceMotion) {
    if (transitionActive) {
      commitTheme(theme);
      return;
    }
    transitionActive = true;

    // The circle starts at the click point (viewport coordinates, the same
    // space the ::view-transition snapshots use) and only has to reach the
    // farthest viewport corner. Two extra pixels cover corner rounding.
    const x = origin?.x ?? window.innerWidth / 2;
    const y = origin?.y ?? window.innerHeight / 2;
    const radius =
      Math.hypot(
        Math.max(x, window.innerWidth - x),
        Math.max(y, window.innerHeight - y),
      ) + 2;

    // The class makes styles.css pre-clip the incoming snapshot to a zero-radius
    // circle and freeze per-element transitions while the snapshots are taken.
    root.style.setProperty("--theme-reveal-x", `${x}px`);
    root.style.setProperty("--theme-reveal-y", `${y}px`);
    root.classList.add("theme-revealing");

    try {
      // Commit the theme inside the callback so the incoming snapshot carries
      // the new colours and the outgoing snapshot keeps the old ones.
      const transition = doc.startViewTransition(() => commitTheme(theme));

      // Once the snapshots exist, grow the clip circle over the whole page.
      void Promise.resolve(transition.ready)
        .then(() => {
          root.animate(
            {
              clipPath: [
                `circle(0px at ${x}px ${y}px)`,
                `circle(${radius}px at ${x}px ${y}px)`,
              ],
            },
            {
              duration: THEME_REVEAL_MS,
              easing: THEME_REVEAL_EASING,
              fill: "both",
              pseudoElement: "::view-transition-new(root)",
            },
          );
        })
        .catch(() => {
          // The transition was skipped or superseded; the theme still commits.
        });

      void transition.finished
        .catch(() => {
          // A later transition may supersede this one; the theme still commits.
        })
        .finally(() => {
          transitionActive = false;
          root.classList.remove("theme-revealing");
        });
    } catch {
      transitionActive = false;
      root.classList.remove("theme-revealing");
      commitTheme(theme);
    }
    return;
  }

  // No View Transitions (or the user prefers reduced motion): skip the reveal,
  // and skip even the calm colour fade when reduced motion is requested.
  if (!reduceMotion) {
    root.classList.add("theme-fading");
    window.setTimeout(() => root.classList.remove("theme-fading"), 300);
  }
  commitTheme(theme);
}
