import * as DialogPrimitive from "@radix-ui/react-dialog";
import { useEffect, useSyncExternalStore } from "react";
import { Button } from "./button";
import { DialogContent, DialogFooter, DialogHeader } from "./dialog";

export interface ConfirmOptions {
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: "danger" | "default";
}

interface ConfirmState {
  open: boolean;
  options: ConfirmOptions;
}

interface PendingConfirm {
  options: ConfirmOptions;
  resolve: (value: boolean) => void;
}

let pending: PendingConfirm | null = null;
let hostMounted = false;
let snapshot: ConfirmState = {
  open: false,
  options: { title: "", description: "" },
};
const listeners = new Set<() => void>();

function emit(): void {
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function getSnapshot(): ConfirmState {
  return snapshot;
}

function settle(value: boolean): void {
  const current = pending;
  pending = null;
  if (snapshot.open) {
    snapshot = { ...snapshot, open: false };
    emit();
  }
  current?.resolve(value);
}

function fallbackConfirm(options: ConfirmOptions): Promise<boolean> {
  return new Promise((resolve) => {
    const overlay = document.createElement("div");
    overlay.className = "confirm-fallback";
    overlay.setAttribute("role", "alertdialog");
    overlay.setAttribute("aria-modal", "true");

    const panel = document.createElement("div");
    panel.className = "confirm-fallback-panel";

    const title = document.createElement("h2");
    title.className = "confirm-fallback-title";
    title.textContent = options.title;

    const description = document.createElement("p");
    description.className = "confirm-fallback-description";
    description.textContent = options.description;

    const actions = document.createElement("div");
    actions.className = "confirm-fallback-actions";

    const finish = (value: boolean) => {
      document.removeEventListener("keydown", onKeyDown);
      overlay.remove();
      resolve(value);
    };

    const cancel = document.createElement("button");
    cancel.type = "button";
    cancel.className = "btn btn-secondary";
    cancel.textContent = options.cancelLabel ?? "Cancel";
    cancel.addEventListener("click", () => finish(false));

    const accept = document.createElement("button");
    accept.type = "button";
    accept.className =
      options.tone === "danger" ? "btn btn-danger" : "btn btn-primary";
    accept.textContent = options.confirmLabel ?? "Confirm";
    accept.addEventListener("click", () => finish(true));

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        finish(false);
      }
    };

    document.addEventListener("keydown", onKeyDown);
    actions.append(cancel, accept);
    panel.append(title, description, actions);
    overlay.append(panel);
    document.body.append(overlay);
    accept.focus();
  });
}

/**
 * Resolves with the user's answer from the in-app dialog. If the React host is
 * not mounted (for example, during very early startup), a styled DOM fallback
 * keeps the confirmation in-app rather than using window.confirm.
 */
export function confirmAction(options: ConfirmOptions): Promise<boolean> {
  if (!hostMounted) return fallbackConfirm(options);
  return new Promise((resolve) => {
    if (pending) {
      pending.resolve(false);
      pending = null;
    }
    pending = { options, resolve };
    snapshot = { open: true, options };
    emit();
  });
}

export function ConfirmHost() {
  useEffect(() => {
    hostMounted = true;
    return () => {
      hostMounted = false;
      settle(false);
    };
  }, []);

  const state = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  const options = state.options;
  const danger = options.tone === "danger";

  return (
    <DialogPrimitive.Root
      open={state.open}
      onOpenChange={(open) => {
        if (!open) settle(false);
      }}
    >
      <DialogContent size="sm" hideClose>
        <DialogHeader title={options.title} description={options.description} eyebrow="Confirmation" />
        <DialogFooter>
          <Button variant="quiet" onClick={() => settle(false)}>
            {options.cancelLabel ?? "Cancel"}
          </Button>
          <Button
            variant={danger ? "danger" : "primary"}
            onClick={() => settle(true)}
          >
            {options.confirmLabel ?? "Confirm"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </DialogPrimitive.Root>
  );
}
