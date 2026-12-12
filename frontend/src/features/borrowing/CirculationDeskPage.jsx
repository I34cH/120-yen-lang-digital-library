import { useState } from "react";
import { useSearchParams } from "react-router";
import { useAuth } from "../../core/auth/AuthContext.jsx";
import { ErrorState, Loading } from "../../shared/components/States.jsx";
import { useToast } from "../../shared/components/ToastContext.jsx";
import ReaderEligibilityPanel from "./ReaderEligibilityPanel.jsx";
import ReturnDeskPanel from "./ReturnDeskPanel.jsx";
import {
  addBarcodeToQueue,
  checkoutLoans,
  classifyMutationError,
  evaluateEligibility,
  lookupReaderByCard,
  recordFinePayment,
  renewLoanItem,
  reportLostCopy,
} from "./borrowingApi.js";
import "./borrowing.css";

// Single-screen Circulation Desk (spec section 9):
// Mode L1 (Checkout + active loans/fines) & Mode L2 (Return + fine/hold assignment).
export default function CirculationDeskPage() {
  const { token } = useAuth();
  const { notify } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const mode = searchParams.get("mode") === "return" ? "return" : "checkout";

  const [cardQuery, setCardQuery] = useState("");
  const [readerState, setReaderState] = useState({ status: "idle" });
  const [barcodeInput, setBarcodeInput] = useState("");
  const [barcodes, setBarcodes] = useState([]);
  const [loanType, setLoanType] = useState("home");
  const [submitting, setSubmitting] = useState(false);
  const [busyAction, setBusyAction] = useState("");
  const [checkoutError, setCheckoutError] = useState(null);

  function switchMode(nextMode) {
    const next = new URLSearchParams(searchParams);
    if (nextMode === "checkout") next.delete("mode");
    else next.set("mode", nextMode);
    setSearchParams(next, { replace: true });
  }

  async function loadReader(cardNo) {
    const clean = String(cardNo || "").trim();
    if (!clean) return;
    setReaderState({ status: "loading" });
    setCheckoutError(null);
    try {
      const data = await lookupReaderByCard(clean, token);
      setReaderState({ status: "ready", reader: data });
    } catch (error) {
      setReaderState({ status: "error", message: error.message });
    }
  }

  function handleLookupSubmit(event) {
    event.preventDefault();
    loadReader(cardQuery);
  }

  function handleAddBarcode(event) {
    event.preventDefault();
    const { nextQueue, status } = addBarcodeToQueue(barcodes, barcodeInput);
    if (status === "duplicate") {
      notify({ kind: "warning", title: "Bỏ qua mã vạch trùng", message: `Bản sao ${barcodeInput.trim()} đã có trong phiếu mượn.` });
    } else if (status === "added") {
      setBarcodes(nextQueue);
      setCheckoutError(null);
    }
    setBarcodeInput("");
  }

  async function handleCheckout() {
    if (submitting || readerState.status !== "ready" || barcodes.length === 0) return;
    setSubmitting(true);
    setCheckoutError(null);
    try {
      const res = await checkoutLoans({ card_no: readerState.reader.card_no, barcodes, loan_type: loanType }, token);
      notify({
        kind: "success",
        title: `Lập phiếu mượn #${res?.loan_id || ""} thành công`,
        message: `Đã ghi nhận ${barcodes.length} bản sao trong 1 transaction.`,
      });
      setBarcodes([]);
      await loadReader(readerState.reader.card_no);
    } catch (error) {
      const parsed = classifyMutationError(error);
      setCheckoutError(parsed);
      notify({ kind: "error", title: parsed.title, message: parsed.message });
    } finally {
      setSubmitting(false);
    }
  }

  async function runReaderAction(actionKey, fn, successTitle) {
    if (busyAction || readerState.status !== "ready") return;
    setBusyAction(actionKey);
    try {
      await fn();
      notify({ kind: "success", title: successTitle });
      await loadReader(readerState.reader.card_no);
    } catch (error) {
      const parsed = classifyMutationError(error);
      notify({ kind: "error", title: parsed.title, message: parsed.message });
    } finally {
      setBusyAction("");
    }
  }

  const reader = readerState.status === "ready" ? readerState.reader : null;
  const eligibility = evaluateEligibility(reader);

  return (
    <section className="desk-page">
      <div className="bo-page-head">
        <div>
          <h1>Quầy lưu thông (L1 / L2)</h1>
          <p>Quét mã thẻ bạn đọc để mượn, gia hạn, báo mất, thu phạt — hoặc chuyển sang tab Trả sách nhanh.</p>
        </div>

        <div className="desk-mode-tabs" role="tablist" aria-label="Chế độ quầy lưu thông">
          <button
            type="button"
            role="tab"
            aria-selected={mode === "checkout"}
            className={mode === "checkout" ? "desk-mode-btn is-active" : "desk-mode-btn"}
            onClick={() => switchMode("checkout")}
          >
            Mượn &amp; Hồ sơ thẻ (L1)
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === "return"}
            className={mode === "return" ? "desk-mode-btn is-active" : "desk-mode-btn"}
            onClick={() => switchMode("return")}
          >
            Trả sách nhanh (L2)
          </button>
        </div>
      </div>

      {mode === "return" ? (
        <ReturnDeskPanel />
      ) : (
        <div className="desk-grid">
          <div className="desk-card">
            <h2>1. Quét mã thẻ bạn đọc</h2>
            <form className="desk-inline-form" onSubmit={handleLookupSubmit}>
              <label className="visually-hidden" htmlFor="desk-card-no">
                Mã thẻ hoặc mã sinh viên
              </label>
              <input
                id="desk-card-no"
                type="text"
                className="tabular"
                value={cardQuery}
                onChange={(e) => setCardQuery(e.target.value)}
                placeholder="Nhập mã thẻ hoặc mã SV (VD: CARD-2026-001)"
              />
              <button type="submit" className="btn btn--primary" disabled={!cardQuery.trim()}>
                Kiểm tra thẻ
              </button>
            </form>

            {readerState.status === "loading" && <Loading rows={2} />}
            {readerState.status === "error" && (
              <ErrorState
                title="Không tải được hồ sơ bạn đọc"
                message={readerState.message}
                onRetry={() => loadReader(cardQuery)}
              />
            )}
            {reader && (
              <ReaderEligibilityPanel
                reader={reader}
                busyAction={busyAction}
                onRenew={(id) => runReaderAction(`renew-${id}`, () => renewLoanItem(id, token), "Đã gia hạn lượt mượn")}
                onReportLost={(id) => runReaderAction(`lost-${id}`, () => reportLostCopy(id, token), "Đã ghi nhận báo mất bản sao")}
                onCollectFine={(id, amount, method) =>
                  runReaderAction(`fine-${id}`, () => recordFinePayment(id, { amount, method }, token), "Đã thu tiền phạt")
                }
              />
            )}
          </div>

          <div className="desk-card">
            <h2>2. Quét mã vạch &amp; Lập phiếu mượn (L1)</h2>
            <p className="desk-card__lead">
              Mọi bản sao trong phiếu ghi nhận trong 1 transaction; nếu 2 quầy cùng mượn bản cuối cùng, hệ thống trả lỗi 409.
            </p>

            {checkoutError && (
              <div
                className={checkoutError.isConflict ? "form-alert form-alert--conflict" : "form-alert form-alert--error"}
                role="alert"
              >
                <strong>{checkoutError.title}</strong>
                <p>{checkoutError.message}</p>
              </div>
            )}

            <form className="desk-inline-form" onSubmit={handleAddBarcode}>
              <label className="visually-hidden" htmlFor="desk-barcode">
                Mã vạch bản sao
              </label>
              <input
                id="desk-barcode"
                type="text"
                className="tabular"
                value={barcodeInput}
                onChange={(e) => setBarcodeInput(e.target.value)}
                placeholder="Quét mã vạch bản sao (VD: BC-000101)"
              />
              <button type="submit" className="btn" disabled={!barcodeInput.trim()}>
                Thêm vào phiếu
              </button>
            </form>

            <div className="form-field">
              <label htmlFor="desk-loan-type">Hình thức phục vụ</label>
              <select id="desk-loan-type" value={loanType} onChange={(e) => setLoanType(e.target.value)}>
                <option value="home">Mượn về nhà (lend)</option>
                <option value="in_library">Đọc tại chỗ trong ngày (reference)</option>
              </select>
            </div>

            {barcodes.length === 0 ? (
              <p className="detail-empty">Chưa quét bản sao nào vào phiếu mượn.</p>
            ) : (
              <ul className="barcode-queue">
                {barcodes.map((code) => (
                  <li key={code} className="tabular">
                    <span className="cern-table__mono">{code}</span>
                    <button
                      type="button"
                      className="link-btn"
                      onClick={() => setBarcodes(barcodes.filter((item) => item !== code))}
                    >
                      Bỏ
                    </button>
                  </li>
                ))}
              </ul>
            )}

            <button
              type="button"
              className="btn btn--primary"
              disabled={submitting || !reader || !eligibility.eligible || barcodes.length === 0}
              onClick={handleCheckout}
            >
              {submitting ? "Đang ghi nhận phiếu mượn…" : `Xác nhận mượn (${barcodes.length} bản)`}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
