import * as ToastPrimitive from "@radix-ui/react-toast";
import { X } from "lucide-react";
import { create } from "zustand";

export type ToastTone = "info" | "error" | "success";

export interface ToastItem {
  id: string;
  title: string;
  description?: string;
  tone: ToastTone;
}

interface ToastState {
  items: ToastItem[];
  push: (item: Omit<ToastItem, "id">) => string;
  dismiss: (id: string) => void;
}

export const useToasts = create<ToastState>((set) => ({
  items: [],
  push: (item) => {
    const id =
      typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random()}`;
    set((state) => ({ items: [...state.items.slice(-3), { ...item, id }] }));
    return id;
  },
  dismiss: (id) =>
    set((state) => ({ items: state.items.filter((item) => item.id !== id) })),
}));

export function notify(
  title: string,
  description?: string,
  tone: ToastTone = "info",
): void {
  useToasts.getState().push({ title, description, tone });
}

export function ToastViewport() {
  const items = useToasts((state) => state.items);
  const dismiss = useToasts((state) => state.dismiss);

  return (
    <ToastPrimitive.Provider duration={4800} swipeDirection="right">
      {items.map((item) => (
        <ToastPrimitive.Root
          key={item.id}
          className={`toast toast-${item.tone}`}
          open
          onOpenChange={(open) => {
            if (!open) dismiss(item.id);
          }}
        >
          <div className="toast-body">
            <ToastPrimitive.Title className="toast-title">
              {item.title}
            </ToastPrimitive.Title>
            {item.description ? (
              <ToastPrimitive.Description className="toast-description">
                {item.description}
              </ToastPrimitive.Description>
            ) : null}
          </div>
          <ToastPrimitive.Close className="toast-close" aria-label="Dismiss notice">
            <X size={14} strokeWidth={1.75} aria-hidden="true" />
          </ToastPrimitive.Close>
        </ToastPrimitive.Root>
      ))}
      <ToastPrimitive.Viewport className="toast-viewport" />
    </ToastPrimitive.Provider>
  );
}
