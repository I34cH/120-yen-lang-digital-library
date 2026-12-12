import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router";
import "./styles.css";
import App from "./App.jsx";
import { AuthProvider } from "./core/auth/AuthContext.jsx";
import { LanguageProvider } from "./core/i18n/LanguageContext.jsx";
import { ThemeProvider } from "./core/theme/ThemeContext.jsx";
import ErrorBoundary from "./shared/components/ErrorBoundary.jsx";
import { ToastProvider } from "./shared/components/ToastContext.jsx";

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <BrowserRouter>
      <ThemeProvider>
        <LanguageProvider>
          <ToastProvider>
            <AuthProvider>
              <ErrorBoundary>
                <App />
              </ErrorBoundary>
            </AuthProvider>
          </ToastProvider>
        </LanguageProvider>
      </ThemeProvider>
    </BrowserRouter>
  </React.StrictMode>
);
