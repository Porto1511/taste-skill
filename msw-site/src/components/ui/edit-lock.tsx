"use client";

import { useState, type ReactNode } from "react";
import { LockSimple, PencilSimple } from "@phosphor-icons/react";
import { buttonClass } from "./button";
import { cn } from "@/lib/cn";

/**
 * Shows a form read-only until "Edit" is tapped, so nothing gets changed by
 * accident (a phone in a pocket).  Everything inside — boxes, dropdowns and
 * buttons, including Save and Delete — is switched off until then.
 */
export function EditLock({ children, label = "Edit", className }: { children: ReactNode; label?: string; className?: string }) {
  const [on, setOn] = useState(false);
  return (
    <div className={className}>
      <div className="mb-3 flex items-center justify-end gap-2 print:hidden">
        {on ? (
          <button type="button" onClick={() => setOn(false)} className={buttonClass("secondary", "sm")}><LockSimple className="size-4" /> Done editing</button>
        ) : (
          <button type="button" onClick={() => setOn(true)} className={buttonClass("dark", "sm")}><PencilSimple className="size-4" /> {label}</button>
        )}
      </div>
      <fieldset disabled={!on} className={cn("min-w-0", !on && "[&_input]:bg-paper [&_select]:bg-paper [&_textarea]:bg-paper")} aria-label={on ? undefined : "Locked — tap Edit to change"}>
        {children}
      </fieldset>
    </div>
  );
}

/** A submit button that asks first. */
export function ConfirmButton({ message, className, children }: { message: string; className?: string; children: ReactNode }) {
  return <button className={className} onClick={(e) => { if (!confirm(message)) e.preventDefault(); }}>{children}</button>;
}
