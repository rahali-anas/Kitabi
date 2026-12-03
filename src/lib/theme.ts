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

type ViewTransitionDocument = Document & {
  startViewTransition?: (callback: () => void) => { finished: Promise<void> };
};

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

export function applyTheme(theme: Theme): void {
  if (typeof document === "undefined") return;
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const doc = document as ViewTransitionDocument;
  if (doc.startViewTransition && !reduceMotion) {
    if (transitionActive) {
      commitTheme(theme);
      return;
    }
    transitionActive = true;
    try {
      const transition = doc.startViewTransition(() => commitTheme(theme));
      void transition.finished
        .catch(() => {
          // A later transition may supersede this one; the theme still commits.
        })
        .finally(() => {
          transitionActive = false;
        });
    } catch {
      transitionActive = false;
      commitTheme(theme);
    }
    return;
  }
  const root = document.documentElement;
  if (!reduceMotion) {
    root.classList.add("theme-fading");
    window.setTimeout(() => root.classList.remove("theme-fading"), 300);
  }
  commitTheme(theme);
}
