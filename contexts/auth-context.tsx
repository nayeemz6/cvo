'use client';

import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { User, getIdTokenResult, onIdTokenChanged, signOut } from 'firebase/auth';
import { hasAdminAccess } from '@/lib/admin-access';
import { auth } from '@/lib/firebase';

interface AuthContextType {
  user: User | null;
  loading: boolean;
  isAdmin: boolean;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [isAdmin, setIsAdmin] = useState(false);
  const initializedRef = useRef(false);

  useEffect(() => {
    const unsubscribe = onIdTokenChanged(auth, async (currentUser) => {
      setUser(currentUser);

      if (!currentUser) {
        setIsAdmin(false);
        setLoading(false);
        initializedRef.current = true;
        return;
      }

      if (!initializedRef.current) {
        setLoading(true);
      }

      try {
        const tokenResult = await getIdTokenResult(currentUser);
        setIsAdmin(
          hasAdminAccess({
            claims: tokenResult.claims,
            email: currentUser.email,
          })
        );
      } catch (error) {
        console.error('Admin role check error:', error);
        setIsAdmin(false);
      } finally {
        if (!initializedRef.current) {
          initializedRef.current = true;
          setLoading(false);
        }
      }
    });

    return () => unsubscribe();
  }, []);

  const logout = async () => {
    try {
      await signOut(auth);
      setUser(null);
      setIsAdmin(false);
    } catch (error) {
      console.error('Logout error:', error);
    }
  };

  return (
    <AuthContext.Provider value={{ user, loading, isAdmin, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return context;
}
