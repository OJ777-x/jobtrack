"use client";

import { useTransition } from "react";

// A small shared confirm-then-delete control. Calls the given server action
// imperatively (not via a <form> submit) so we can gate it on a native
// confirm() dialog first — used everywhere something can be permanently removed.
export function ConfirmDeleteButton({
  onDelete,
  confirmMessage,
  label = "Delete",
  className = "text-xs font-medium text-red-600 hover:underline disabled:opacity-50",
}: {
  onDelete: () => Promise<void>;
  confirmMessage: string;
  label?: string;
  className?: string;
}) {
  const [isPending, startTransition] = useTransition();

  return (
    <button
      type="button"
      disabled={isPending}
      onClick={() => {
        if (window.confirm(confirmMessage)) {
          startTransition(() => {
            onDelete();
          });
        }
      }}
      className={className}
    >
      {isPending ? "Deleting…" : label}
    </button>
  );
}
