import { useCallback, useState } from 'react';
import { ChildApp } from './components/ChildApp';
import { LoginScreen } from './components/LoginScreen';
import { ParentApp } from './components/ParentApp';
import { loadSession, saveSession } from './lib/session';
import type { Account } from './lib/types';

export default function App() {
  const [session, setSession] = useState<Account | null>(() => loadSession());

  const handleLogin = useCallback((account: Account) => {
    saveSession(account);
    setSession(account);
  }, []);

  const handleLogout = useCallback(() => {
    saveSession(null);
    setSession(null);
  }, []);

  if (!session) return <LoginScreen onLogin={handleLogin} />;
  if (session.role === 'parent') return <ParentApp account={session} onLogout={handleLogout} />;
  return <ChildApp account={session} onLogout={handleLogout} />;
}
