import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { useAuth } from "../../core/auth/AuthContext.jsx";
import { useLanguage } from "../../core/i18n/LanguageContext.jsx";
import { MAX_CHAT_LENGTH, sendChatMessage, validateChatQuestion } from "./chatbotApi.js";
import "./chatbot.css";

const QUICK_PROMPT_KEYS = ["chat.prompt.hours", "chat.prompt.search", "chat.prompt.renew"];

function AssistantEmblem() {
  return (
    <svg className="chat-emblem" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M4.5 6.5C4.5 5.67 5.17 5 6 5h4.2c1.1 0 1.8.52 1.8 1.45V18.5c-.55-.48-1.35-.75-2.25-.75H6c-.83 0-1.5-.67-1.5-1.5V6.5Z"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinejoin="round"
      />
      <path
        d="M19.5 11.2v5.05c0 .83-.67 1.5-1.5 1.5h-3.75c-.9 0-1.7.27-2.25.75V6.45c0-.93.7-1.45 1.8-1.45h1.2"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M18.2 3.2l.55 1.85 1.85.55-1.85.55-.55 1.85-.55-1.85-1.85-.55 1.85-.55.55-1.85Z"
        fill="currentColor"
      />
    </svg>
  );
}

function SendArrowIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <path
        d="M10 15V5m0 0-4.5 4.5M10 5l4.5 4.5"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

// Compact circular FAB (expands label on hover) + full-height Copilot-style right side drawer.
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
        className="chat-fab"
        aria-label={t("chat.open")}
        onClick={() => setOpen(true)}
      >
        <span className="chat-fab__icon" aria-hidden="true">
          <AssistantEmblem />
        </span>
        <span className="chat-fab__label">{t("chat.title")}</span>
      </button>
    );
  }

  return (
    <aside className="chat-drawer" aria-label={t("chat.title")}>
      <header className="chat-drawer__head">
        <div className="chat-drawer__brand">
          <span className="chat-drawer__badge" aria-hidden="true">
            <AssistantEmblem />
          </span>
          <div>
            <h2 className="chat-drawer__title">{t("chat.title")}</h2>
            <p className="chat-drawer__sub">{t("chat.subtitle")}</p>
          </div>
        </div>
        <div className="chat-drawer__head-actions">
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
            className="chat-icon-btn chat-icon-btn--close"
            aria-label={t("chat.close")}
            onClick={() => setOpen(false)}
          >
            ×
          </button>
        </div>
      </header>

      <div ref={logRef} className="chat-drawer__log" role="log" aria-live="polite">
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
                  <span>{t(key)}</span>
                  <span className="chat-prompt-btn__arrow" aria-hidden="true">→</span>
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
                    >
                      <span>{src.title}</span>
                      {src.call_number && <span className="chat-source-code">{src.call_number}</span>}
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

      <form className="chat-drawer__form" onSubmit={handleFormSubmit} noValidate>
        <div className="chat-composer">
          <input
            ref={inputRef}
            type="text"
            className="chat-composer__input"
            maxLength={MAX_CHAT_LENGTH}
            placeholder={t("chat.placeholder")}
            value={draft}
            disabled={sending}
            onChange={(e) => {
              setDraft(e.target.value);
              if (inputError) setInputError("");
            }}
          />
          <button
            type="submit"
            className="chat-composer__send"
            disabled={sending || !draft.trim()}
            aria-label={t("chat.send")}
          >
            <SendArrowIcon />
          </button>
        </div>
        <div className="chat-drawer__meta">
          <span className="chat-drawer__err">{inputError}</span>
          <span>
            {draft.length}/{MAX_CHAT_LENGTH}
          </span>
        </div>
      </form>
    </aside>
  );
}
