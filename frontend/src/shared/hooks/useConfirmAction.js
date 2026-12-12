import { useState } from "react";

// Shared state controller for native <dialog> ConfirmDialog across Backoffice pages.
export function useConfirmAction() {
  const [pending, setPending] = useState(null);

  function askConfirm(config) {
    setPending(config);
  }

  function closeConfirm() {
    setPending(null);
  }

  async function acceptConfirm() {
    const action = pending?.run;
    setPending(null);
    if (typeof action === "function") {
      await action();
    }
  }

  return { pending, askConfirm, closeConfirm, acceptConfirm };
}
