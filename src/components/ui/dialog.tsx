import * as DialogPrimitive from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import type { ComponentPropsWithoutRef, ReactNode } from "react";
import { cn } from "../../lib/cn";

export const Dialog = DialogPrimitive.Root;
export const DialogTrigger = DialogPrimitive.Trigger;
export const DialogClose = DialogPrimitive.Close;

export function DialogOverlay({
  className,
  ...rest
}: ComponentPropsWithoutRef<typeof DialogPrimitive.Overlay>) {
  return (
    <DialogPrimitive.Overlay className={cn("dialog-overlay", className)} {...rest} />
  );
}

interface DialogContentProps
  extends ComponentPropsWithoutRef<typeof DialogPrimitive.Content> {
  children: ReactNode;
  size?: "sm" | "md" | "lg" | "xl";
  hideClose?: boolean;
}

export function DialogContent({
  className,
  children,
  size = "md",
  hideClose = false,
  ...rest
}: DialogContentProps) {
  return (
    <DialogPrimitive.Portal>
      <DialogOverlay />
      <DialogPrimitive.Content
        className={cn("dialog-content", `dialog-${size}`, className)}
        {...rest}
      >
        {children}
        {hideClose ? null : (
          <DialogPrimitive.Close className="dialog-close" aria-label="Close dialog">
            <X size={18} strokeWidth={1.75} aria-hidden="true" />
          </DialogPrimitive.Close>
        )}
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  );
}

export function DialogHeader({
  title,
  description,
  eyebrow,
}: {
  title: ReactNode;
  description?: ReactNode;
  eyebrow?: string;
}) {
  return (
    <header className="dialog-header">
      {eyebrow ? <p className="eyebrow">{eyebrow}</p> : null}
      <DialogPrimitive.Title className="dialog-title">{title}</DialogPrimitive.Title>
      {description ? (
        <DialogPrimitive.Description className="dialog-description">
          {description}
        </DialogPrimitive.Description>
      ) : null}
    </header>
  );
}

export function DialogFooter({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return <footer className={cn("dialog-footer", className)}>{children}</footer>;
}
