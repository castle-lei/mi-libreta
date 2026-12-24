import { inkForLabel, softForLabel } from '../lib/labels';
import type { Account } from '../lib/types';
import { IS_DEMO_MODE } from '../lib/api';
import { LogoutIcon } from './Icons';

interface TopBarProps {
  account: Account;
  syncError: string | null;
  onLogout: () => void;
}

export function TopBar({ account, syncError, onLogout }: TopBarProps) {
  return (
    <header className="topbar">
      <div className="brand">
        <span className="brand-mark" aria-hidden="true">
          ✏️
        </span>
        <span className="brand-name">Mi Libreta</span>
        {IS_DEMO_MODE && (
          <span className="demo-flag" title="Google no está conectado: los datos se guardan solo en este navegador.">
            modo demo
          </span>
        )}
      </div>

      <div className="topbar-right">
        <span className={`sync-pill ${syncError ? 'is-offline' : 'is-online'}`} role="status" title={syncError ?? undefined}>
          <span className="sync-dot" aria-hidden="true" />
          {syncError ? 'Sin conexión, reintentando…' : IS_DEMO_MODE ? 'Guardado en este navegador' : 'Al día'}
        </span>

        <div className="user-chip" title={account.gmail}>
          <span
            className="user-avatar"
            aria-hidden="true"
            style={{ background: softForLabel(account.label), color: inkForLabel(account.label) }}
          >
            {account.name.charAt(0).toUpperCase()}
          </span>
          <span className="user-meta">
            <span className="user-role" style={{ color: inkForLabel(account.label) }}>
              {account.label}
            </span>
            <span className="user-name">{account.name}</span>
          </span>
        </div>

        <button type="button" className="topbar-logout" onClick={onLogout} title="Cerrar sesión" aria-label="Cerrar sesión">
          <LogoutIcon />
        </button>
      </div>
    </header>
  );
}
