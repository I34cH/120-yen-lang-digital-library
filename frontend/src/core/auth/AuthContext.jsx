import { createContext, useContext, useEffect, useMemo, useState } from "react";
import {
  fetchCurrentUser,
  isPendingReader,
  isStaffUser,
  loginRequest,
  registerRequest,
} from "../../features/auth/authApi.js";

const STORAGE_KEY = "lib.auth.token";
const AuthContext = createContext(null);

function readStoredToken() {
  try {
    return window.sessionStorage.getItem(STORAGE_KEY) || "";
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
  const [token, setToken] = useState(readStoredToken);
  const [user, setUser] = useState(null);
  const [checking, setChecking] = useState(() => Boolean(readStoredToken()));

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
        if (error.status === 401 || error.status === 403) {
          writeStoredToken("");
          setToken("");
          setUser(null);
        }
        setChecking(false);
      });

    return () => controller.abort();
  }, [token]);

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

  function logout() {
    writeStoredToken("");
    setToken("");
    setUser(null);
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
      logout,
    }),
    [token, user, checking]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
