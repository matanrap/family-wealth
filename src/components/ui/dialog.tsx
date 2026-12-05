"use client";
import * as React from "react";
import * as D from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { cn } from "@/lib/utils/format";

export function Modal({ open, onOpenChange, title, description, children, footer, size = "md", icon }: {
  open: boolean; onOpenChange: (o: boolean) => void; title: React.ReactNode; description?: React.ReactNode; children: React.ReactNode;
  footer?: React.ReactNode; size?: "sm" | "md" | "lg" | "xl"; icon?: React.ReactNode;
}) {
  const w = { sm: "max-w-md", md: "max-w-xl", lg: "max-w-3xl", xl: "max-w-5xl" }[size];
  return (
    <D.Root open={open} onOpenChange={onOpenChange}>
      <D.Portal>
        <D.Overlay className="fixed inset-0 z-50 bg-black/60 data-[state=open]:animate-[fadeIn_.2s_ease] data-[state=closed]:animate-[fadeOut_.15s_ease]" />
        <D.Content
          dir="rtl"
          className={cn(
            "fixed left-1/2 top-1/2 z-50 flex max-h-[92vh] w-[calc(100%-1.5rem)] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-3xl border border-line bg-surface shadow-pop",
            "will-change-[transform,opacity] data-[state=open]:animate-[modalIn_.22s_cubic-bezier(.16,1,.3,1)] data-[state=closed]:animate-[modalOut_.14s_ease-in]",
            w,
          )}
        >
          <div className="flex items-start justify-between gap-4 border-b border-line px-6 py-5">
            <div className="flex items-center gap-3">
              {icon && <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary-soft text-primary">{icon}</div>}
              <div>
                <D.Title className="text-lg font-semibold text-fg">{title}</D.Title>
                {description ? <D.Description className="mt-0.5 text-sm text-fg-3">{description}</D.Description> : <D.Description className="sr-only">{String(title)}</D.Description>}
              </div>
            </div>
            <D.Close className="rounded-lg p-1.5 text-fg-3 transition hover:bg-surface-2 hover:text-fg" aria-label="סגירה">
              <X className="h-5 w-5" />
            </D.Close>
          </div>
          <div className="flex-1 overflow-y-auto px-6 py-5 scrollbar-thin">{children}</div>
          {footer && <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line bg-surface-2/40 px-6 py-4">{footer}</div>}
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}

/** Confirmation dialog for destructive or significant actions. */
export function Confirm({ open, onOpenChange, title, body, confirmLabel = "אישור", danger, onConfirm }: {
  open: boolean; onOpenChange: (o: boolean) => void; title: string; body: React.ReactNode; confirmLabel?: string; danger?: boolean; onConfirm: () => void;
}) {
  return (
    <Modal open={open} onOpenChange={onOpenChange} title={title} size="sm"
      footer={<>
        <button className="h-10 rounded-xl px-4 text-sm text-fg-2 hover:bg-surface-2" onClick={() => onOpenChange(false)}>ביטול</button>
        <button className={cn("h-10 rounded-xl px-4 text-sm font-medium text-white", danger ? "bg-loss" : "bg-primary")} onClick={() => { onConfirm(); onOpenChange(false); }}>{confirmLabel}</button>
      </>}>
      <div className="text-sm text-fg-2">{body}</div>
    </Modal>
  );
}
