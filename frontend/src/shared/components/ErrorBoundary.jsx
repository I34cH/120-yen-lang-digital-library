import React from "react";
import "./productUi.css";

function isEnglishDocument() {
  return typeof document !== "undefined" && document.documentElement.lang === "en";
}

// Global & route-level Error Boundary: prevents white-screen crashes on unexpected runtime errors.
export default class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, message: "" };
    this.handleReset = this.handleReset.bind(this);
  }

  static getDerivedStateFromError(error) {
    return {
      hasError: true,
      message: error?.message || "",
    };
  }

  componentDidCatch(error, info) {
    if (typeof this.props.onError === "function") {
      this.props.onError(error, info);
    }
  }

  handleReset() {
    this.setState({ hasError: false, message: "" });
  }

  render() {
    if (!this.state.hasError) return this.props.children;
    const en = isEnglishDocument();
    const fallbackMessage = en
      ? "An unexpected display error occurred."
      : "Đã xảy ra lỗi hiển thị không mong muốn.";

    return (
      <section className="err-boundary" role="alert">
        <div className="err-boundary__card">
          <h1>{en ? "Unable to display this section" : "Không thể hiển thị khu vực này"}</h1>
          <p className="err-boundary__msg">{this.state.message || fallbackMessage}</p>
          <div className="err-boundary__actions">
            <button type="button" className="btn btn--primary" onClick={this.handleReset}>
              {en ? "Try again" : "Thử hiển thị lại"}
            </button>
            <button type="button" className="btn" onClick={() => window.location.assign("/")}>
              {en ? "Back to home" : "Về trang chủ"}
            </button>
          </div>
        </div>
      </section>
    );
  }
}
