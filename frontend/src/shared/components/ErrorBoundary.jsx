import React from "react";
import "./productUi.css";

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
      message: error?.message || "Đã xảy ra lỗi hiển thị không mong muốn.",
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

    return (
      <section className="err-boundary" role="alert">
        <div className="err-boundary__card">
          <h1>Không thể hiển thị khu vực này</h1>
          <p className="err-boundary__msg">{this.state.message}</p>
          <div className="err-boundary__actions">
            <button type="button" className="btn btn--primary" onClick={this.handleReset}>
              Thử hiển thị lại
            </button>
            <button type="button" className="btn" onClick={() => window.location.assign("/")}>
              Về trang chủ
            </button>
          </div>
        </div>
      </section>
    );
  }
}
