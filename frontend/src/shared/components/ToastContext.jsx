import { createContext, useCallback, useContext, useMemo, useRef, useState } from "react";

const ToastContext = createContext(null);

// Shared write-operation feedback notifications (spec section 9 & CERN #notifications.compact).
export function ToastProvider({ children }) {
  const [items, setItems] = useState([]);
  const nextId = useRef(1);

  const dismiss = useCallback((id) => {
    setItems((current) => current.filter((item) => item.id !== id));
  }, []);

  const notify = useCallback(
    ({ kind = "info", title, message, duration = 5000 }) => {
      const id = nextId.current++;
      setItems((current) => [...current, { id, kind, title, message }]);
      if (duration > 0) {
        window.setTimeout(() => dismiss(id), duration);
      }
      return id;
    },
    [dismiss]
  );

  const value = useMemo(() => ({ notify, dismiss }), [notify, dismiss]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      {items.length > 0 && (
        <div className="toast-stack" role="region" aria-live="polite" aria-label="Notifications">
          {items.map((item) => (
            <div key={item.id} className={`toast toast--${item.kind}`} role="status">
              <div className="toast__body">
                {item.title && <strong className="toast__title">{item.title}</strong>}
                {item.message && <p className="toast__msg">{item.message}</p>}
              </div>
              <button
                type="button"
                className="toast__close"
                aria-label="Close"
                onClick={() => dismiss(item.id)}
              >
                ×
              </button>
            </div>
          ))}
        </div>
      )}
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error("useToast must be used inside ToastProvider");
  return ctx;
}
