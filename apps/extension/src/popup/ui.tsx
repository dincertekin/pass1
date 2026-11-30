import { clsx } from "clsx";
import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode } from "react";

// The few controls the popup's screens share, in the web app's look (its design tokens).

export function Button({ variant = "primary", className, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "secondary" | "quiet" }) {
  return (
    <button
      type="button"
      className={clsx(
        "inline-flex h-8 cursor-pointer items-center justify-center rounded-md px-3 text-[13px] font-medium disabled:cursor-default disabled:opacity-60",
        variant === "primary" && "bg-accent text-on-accent hover:bg-accent-hover",
        variant === "secondary" && "border border-border-strong bg-surface text-text hover:bg-sunken",
        variant === "quiet" && "text-accent hover:bg-accent-soft",
        className,
      )}
      {...props}
    />
  );
}

export function Field({ label, ...props }: InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  return (
    <label className="grid gap-1 text-[13px] font-medium">
      {label}
      <input className="h-9 rounded-md border border-border-strong bg-surface px-2.5 font-normal text-text" {...props} />
    </label>
  );
}

export function Notice({ tone = "danger", children }: { tone?: "danger" | "warning" | "success"; children: ReactNode }) {
  return (
    <p
      role={tone === "danger" ? "alert" : "status"}
      className={clsx(
        "rounded-md border px-2.5 py-2 text-[13px]",
        tone === "danger" && "border-danger-line bg-danger-soft",
        tone === "warning" && "border-warning-line bg-warning-soft",
        tone === "success" && "border-success bg-success-soft",
      )}
    >
      {children}
    </p>
  );
}
