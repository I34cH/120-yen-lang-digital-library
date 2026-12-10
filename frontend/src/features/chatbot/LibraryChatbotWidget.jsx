import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { useAuth } from "../../core/auth/AuthContext.jsx";
import { useLanguage } from "../../core/i18n/LanguageContext.jsx";
import { MAX_CHAT_LENGTH, sendChatMessage, validateChatQuestion } from "./chatbotApi.js";
import "./chatbot.css";

const QUICK_PROMPT_KEYS = ["chat.prompt.hours", "chat.prompt.search", "chat.prompt.renew"];

// Floating CERN-styled Library Assistant drawer for guests and readers.
export default function LibraryChatbotWidget() {
  const { t, lang } = useLanguage();
  const { token } = useAuth();

  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState("");
  const [inputError, setInputError] = useState("");
  const [sending, setSending] = useState(false);
  const [failedQuestion, setFailedQuestion] = useState("");

  const logRef = useRef(null);
  const inputRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    inputRef.current?.focus();
    const onKeyDown = (event) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  useEffect(() => {
    if (logRef.current) {
      logRef.current.scrollTop = logRef.current.scrollHeight;
    }
  }, [messages, sending, open]);

  async function submitQuestion(rawText) {
    if (sending) return;
    const errKey = validateChatQuestion(rawText);
    if (errKey) {
      setInputError(t(errKey));
      return;
    }

    const clean = rawText.trim();
    const historyBefore = messages;
    setInputError("");
    setFailedQuestion("");
    setDraft("");
    setMessages((prev) => [...prev, { id: `u-${Date.now()}`, role: "user", text: clean }]);
    setSending(true);

    try {
      const reply = await sendChatMessage({ question: clean, history: historyBefore, lang }, token);
      setMessages((prev) => [
        ...prev,
        { id: `a-${Date.now()}`, role: "assistant", text: reply.answer, sources: reply.sources },
      ]);
    } catch (error) {
      setFailedQuestion(clean);
      setMessages((prev) => [
        ...prev,
        { id: `e-${Date.now()}`, role: "error", text: error.message || t("chat.err.network") },
      ]);
    } finally {
      setSending(false);
    }
  }

  function handleFormSubmit(event) {
    event.preventDefault();
    submitQuestion(draft);
  }

  if (!open) {
    return (
      <button
        type="button"
        className="chat-launcher"
        aria-label={t("chat.open")}
        onClick={() => setOpen(true)}
      >
        {t("chat.title")}
      </button>
    );
  }

  return (
    <aside className="chat-panel" aria-label={t("chat.title")}>
      <header className="chat-panel__head">
        <h2 className="chat-panel__title">{t("chat.title")}</h2>
        <div className="chat-panel__head-actions">
          {messages.length > 0 && (
            <button
              type="button"
              className="chat-icon-btn"
              disabled={sending}
              onClick={() => {
                setMessages([]);
                setFailedQuestion("");
              }}
            >
              {t("chat.clear")}
            </button>
          )}
          <button
            type="button"
            className="chat-icon-btn"
            aria-label={t("chat.close")}
            onClick={() => setOpen(false)}
          >
            ×
          </button>
        </div>
      </header>

      <div ref={logRef} className="chat-panel__log" role="log" aria-live="polite">
        {messages.length === 0 && (
          <div className="chat-welcome">
            <p>{t("chat.welcome")}</p>
            <div className="chat-prompts">
              {QUICK_PROMPT_KEYS.map((key) => (
                <button
                  key={key}
                  type="button"
                  className="chat-prompt-btn"
                  disabled={sending}
                  onClick={() => submitQuestion(t(key))}
                >
                  {t(key)}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((msg) => (
          <div key={msg.id} className={`chat-msg chat-msg--${msg.role}`}>
            {msg.role === "error" && <strong>{t("chat.err.title")}</strong>}
            <div>{msg.text}</div>
            {Array.isArray(msg.sources) && msg.sources.length > 0 && (
              <div className="chat-sources">
                <span className="chat-sources__label">{t("chat.sources")}</span>
                {msg.sources.map((src, idx) =>
                  src.id ? (
                    <Link
                      key={`${msg.id}-s-${idx}`}
                      to={`/tai-lieu/${src.id}`}
                      className="chat-source-link"
                      onClick={() => setOpen(false)}
                    >
                      {src.title}
                      {src.call_number ? ` (${src.call_number})` : ""}
                    </Link>
                  ) : (
                    <span key={`${msg.id}-s-${idx}`} className="chat-source-link">
                      {src.title}
                    </span>
                  )
                )}
              </div>
            )}
          </div>
        ))}

        {sending && <div className="chat-msg chat-msg--assistant">{t("chat.thinking")}</div>}

        {failedQuestion && !sending && (
          <button type="button" className="btn" onClick={() => submitQuestion(failedQuestion)}>
            {t("chat.retry")}
          </button>
        )}
      </div>

      <form className="chat-panel__form" onSubmit={handleFormSubmit} noValidate>
        <div className="chat-panel__row">
          <input
            ref={inputRef}
            type="text"
            className="chat-panel__input"
            maxLength={MAX_CHAT_LENGTH}
            placeholder={t("chat.placeholder")}
            value={draft}
            disabled={sending}
            onChange={(e) => {
              setDraft(e.target.value);
              if (inputError) setInputError("");
            }}
          />
          <button type="submit" className="btn btn--primary" disabled={sending}>
            {t("chat.send")}
          </button>
        </div>
        <div className="chat-panel__meta">
          <span className="chat-panel__err">{inputError}</span>
          <span>
            {draft.length}/{MAX_CHAT_LENGTH}
          </span>
        </div>
      </form>
    </aside>
  );
}
