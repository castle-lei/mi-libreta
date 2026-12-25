import { inkForLabel, softForLabel } from '../lib/labels';
import type { Account } from '../lib/types';
import { LogoutIcon } from './Icons';

interface TopBarProps {
  account: Account;
  syncError: string | null;
  onLogout: () => void;
}

const BRAND_LOGO = `${import.meta.env.BASE_URL}logo-192.png`;

export function TopBar({ account, syncError, onLogout }: TopBarProps) {
  return (
    <header className="topbar">
      <div className="brand">
        <img className="brand-logo" src={BRAND_LOGO} alt="" draggable={false} />
        <span className="brand-name">Mi Libreta</span>
      </div>

      <div className="topbar-right">
        <span className={`sync-pill ${syncError ? 'is-offline' : 'is-online'}`} role="status" title={syncError ?? undefined}>
          <span className="sync-dot" aria-hidden="true" />
          {syncError ? 'Sin conexión, reintentando…' : 'Al día'}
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
