import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { getStoredTokens, setStoredTokens } from '../api/client';
import { getMe, loginUser, registerUser } from '../api/endpoints';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [shelter, setShelter] = useState(null);
  const [loading, setLoading] = useState(true);

  const hydrate = useCallback(async () => {
    const tokens = getStoredTokens();
    if (!tokens?.id_token && !tokens?.access_token) {
      setUser(null);
      setShelter(null);
      setLoading(false);
      return;
    }
    try {
      const data = await getMe();
      setUser(data.user || null);
      setShelter(data.shelter || null);
    } catch {
      setStoredTokens(null);
      setUser(null);
      setShelter(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    hydrate();
    const onUnauthorized = () => {
      setUser(null);
      setShelter(null);
    };
    window.addEventListener('blanketrun:unauthorized', onUnauthorized);
    return () => window.removeEventListener('blanketrun:unauthorized', onUnauthorized);
  }, [hydrate]);

  const login = useCallback(async (email, password) => {
    const data = await loginUser({ email, password });
    setStoredTokens(data.tokens);
    setUser(data.user);
    // Hydrate shelter profile if applicable
    if (data.user?.role === 'SHELTER') {
      try {
        const me = await getMe();
        setShelter(me.shelter || null);
      } catch {
        setShelter(null);
      }
    } else {
      setShelter(null);
    }
    return data.user;
  }, []);

  const register = useCallback(async (payload) => {
    const data = await registerUser(payload);
    setStoredTokens(data.tokens);
    setUser(data.user);
    setShelter(data.shelter || null);
    return data.user;
  }, []);

  const logout = useCallback(() => {
    setStoredTokens(null);
    setUser(null);
    setShelter(null);
  }, []);

  const value = {
    user,
    shelter,
    loading,
    isAuthenticated: Boolean(user),
    login,
    register,
    logout,
    refreshUser: hydrate,
    setShelter,
    setUser,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
