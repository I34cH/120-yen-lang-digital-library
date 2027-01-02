import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import {
  changePasswordRequest,
  fetchCurrentUser,
  isJwtExpired,
  isPendingReader,
  isStaffUser,
  loginRequest,
  registerRequest,
} from "../../features/auth/authApi.js";
import { clearRecentSearches } from "../../features/catalog/recentSearches.js";
import { useToast } from "../../shared/components/ToastContext.jsx";

const STORAGE_KEY = "lib.auth.token";
const AuthContext = createContext(null);

function readStoredToken() {
  try {
    const stored = window.sessionStorage.getItem(STORAGE_KEY) || "";
    if (stored && isJwtExpired(stored)) {
      window.sessionStorage.removeItem(STORAGE_KEY);
      clearRecentSearches();
      return "";
    }
    return stored;
  } catch {
    return "";
  }
}

function writeStoredToken(token) {
  try {
    if (token) window.sessionStorage.setItem(STORAGE_KEY, token);
    else window.sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // Private browsing or blocked storage: keep session in memory only.
  }
}

export function AuthProvider({ children }) {
  const { notify } = useToast();
  const [token, setToken] = useState(readStoredToken);
  const [user, setUser] = useState(null);
  const [checking, setChecking] = useState(() => Boolean(readStoredToken()));

  const logout = useCallback(() => {
    writeStoredToken("");
    // Shared library PCs: the next person must not see this reader's keywords.
    clearRecentSearches();
    setToken("");
    setUser(null);
  }, []);

  // Global 401 handler: automatically ends session when JWT expires mid-session.
  useEffect(() => {
    const handleUnauthorized = () => {
      logout();
      notify({
        kind: "warning",
        title: "Phiên đăng nhập đã hết hạn",
        message: "Vui lòng đăng nhập lại để tiếp tục thao tác.",
      });
    };
    window.addEventListener("auth:unauthorized", handleUnauthorized);
    return () => window.removeEventListener("auth:unauthorized", handleUnauthorized);
  }, [logout, notify]);

  useEffect(() => {
    if (!token) {
      setUser(null);
      setChecking(false);
      return undefined;
    }

    const controller = new AbortController();
    setChecking(true);
    fetchCurrentUser(token, { signal: controller.signal })
      .then((profile) => {
        setUser(profile);
        setChecking(false);
      })
      .catch((error) => {
        if (error.name === "AbortError") return;
        if (error.status === 401 || error.status === 403) logout();
        setChecking(false);
      });

    return () => controller.abort();
  }, [token, logout]);

  async function login(credentials) {
    const data = await loginRequest(credentials);
    if (!data?.access_token || !data?.user) {
      throw new Error("Phản hồi đăng nhập từ máy chủ không hợp lệ.");
    }
    writeStoredToken(data.access_token);
    setToken(data.access_token);
    setUser(data.user);
    return data.user;
  }

  async function register(payload) {
    return registerRequest(payload);
  }

  async function changePassword(payload) {
    const res = await changePasswordRequest(payload, token);
    if (user?.must_change_password) {
      setUser({ ...user, must_change_password: false });
    }
    return res;
  }

  const value = useMemo(
    () => ({
      token,
      user,
      checking,
      isAuthenticated: Boolean(token && user),
      isStaff: isStaffUser(user),
      isPending: isPendingReader(user),
      login,
      register,
      changePassword,
      logout,
    }),
    [token, user, checking, logout]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
