import { useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { ApiError, IS_DEMO_MODE, callApi } from '../lib/api';
import { PARENT_LABELS } from '../lib/labels';
import { DEMO_INFO } from '../lib/mockBackend';
import { primeAudio } from '../lib/sound';
import type { Account, ParentLabel } from '../lib/types';
import { NotebookSheet } from './NotebookSheet';

interface Props {
  onLogin: (account: Account) => void;
}

type Mode = 'parent' | 'child' | 'register';

const GMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function LoginScreen({ onLogin }: Props) {
  const [mode, setMode] = useState<Mode>('parent');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Entrar (padre/madre o hijo/hija)
  const [gmail, setGmail] = useState('');
  const [pin, setPin] = useState('');
  const gmailRef = useRef<HTMLInputElement>(null);
  const pinRef = useRef<HTMLInputElement>(null);

  // Crear cuenta de padre/madre
  const [regLabel, setRegLabel] = useState<ParentLabel>('Mamá');
  const [regName, setRegName] = useState('');
  const [regGmail, setRegGmail] = useState('');
  const [regPin, setRegPin] = useState('');

  const switchMode = (next: Mode) => {
    if (busy) return;
    setMode(next);
    setError(null);
    setPin('');
  };

  const handleLogin = async (ev: FormEvent, role: 'parent' | 'child') => {
    ev.preventDefault();
    setError(null);
    if (!GMAIL_RE.test(gmail.trim())) {
      setError('Escribe tu Gmail para entrar (ejemplo: nombre@gmail.com).');
      gmailRef.current?.focus();
      return;
    }
    primeAudio();
    setBusy(true);
    try {
      const res = await callApi<{ account: Account }>('login', {
        gmail: gmail.trim(),
        pin: role === 'parent' ? pin.trim() || undefined : undefined,
        role,
      });
      onLogin(res.account);
    } catch (e) {
      if (e instanceof ApiError && e.code === 'PIN_REQUIRED') {
        setError(e.message);
        window.setTimeout(() => pinRef.current?.focus(), 60);
      } else if (e instanceof ApiError && e.code === 'WRONG_PIN') {
        setError(e.message);
        pinRef.current?.focus();
        pinRef.current?.select();
      } else {
        setError(e instanceof Error ? e.message : 'No se pudo entrar. Inténtalo de nuevo.');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleRegister = async (ev: FormEvent) => {
    ev.preventDefault();
    setError(null);
    if (!regName.trim()) {
      setError('Escribe tu nombre.');
      return;
    }
    if (!GMAIL_RE.test(regGmail.trim())) {
      setError('Escribe un Gmail válido (ejemplo: nombre@gmail.com).');
      return;
    }
    const cleanPin = regPin.trim();
    if (cleanPin !== '' && !/^\d{4}$/.test(cleanPin)) {
      setError('La clave debe tener exactamente 4 números (o déjala vacía).');
      return;
    }
    primeAudio();
    setBusy(true);
    try {
      const res = await callApi<{ account: Account }>('registerParent', {
        label: regLabel,
        name: regName.trim(),
        gmail: regGmail.trim(),
        pin: cleanPin || undefined,
      });
      onLogin(res.account);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo crear la cuenta. Inténtalo de nuevo.');
    } finally {
      setBusy(false);
    }
  };

  const handleDemo = async () => {
    setError(null);
    setBusy(true);
    try {
      await callApi('seedDemo', {});
      const res = await callApi<{ account: Account }>('login', { gmail: DEMO_INFO.parent.gmail });
      onLogin(res.account);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo cargar la demo.');
      setBusy(false);
    }
  };

  return (
    <div className="desk">
      <main className="desk-stage auth-stage">
        <div className="auth-layout">
          <div className="sheet-column auth-column">
            <div className="tabs-row auth-tabs" role="tablist" aria-label="Tipo de cuenta">
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'parent'}
                className={`sheet-tab ${mode === 'parent' ? 'is-active' : ''}`}
                onClick={() => switchMode('parent')}
              >
                Padre / Madre
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'child'}
                className={`sheet-tab ${mode === 'child' ? 'is-active' : ''}`}
                onClick={() => switchMode('child')}
              >
                Hijo / Hija
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'register'}
                className={`sheet-tab ${mode === 'register' ? 'is-active' : ''}`}
                onClick={() => switchMode('register')}
              >
                Crear cuenta
              </button>
            </div>

            <NotebookSheet className="auth-sheet">
              {mode === 'parent' && (
                <form className="auth-form" onSubmit={(ev) => handleLogin(ev, 'parent')} noValidate>
                  <div className="sheet-head auth-head">
                    <div className="sheet-line sheet-title-row">
                      <h1 className="sheet-title auth-logo">Mi Libreta</h1>
                      <span className="sheet-date">✏️</span>
                    </div>
                    <div className="sheet-line sheet-sub-row">
                      <span className="sheet-hello">Entra como padre o madre.</span>
                    </div>
                  </div>

                  <div className="field-row">
                    <label className="field-label" htmlFor="login-gmail">
                      Tu Gmail
                    </label>
                    <input
                      id="login-gmail"
                      ref={gmailRef}
                      className="field-input"
                      type="email"
                      inputMode="email"
                      autoComplete="email"
                      placeholder="nombre@gmail.com"
                      value={gmail}
                      onChange={(e) => setGmail(e.target.value)}
                      disabled={busy}
                    />
                  </div>

                  <div className="field-row">
                    <label className="field-label" htmlFor="login-pin">
                      Clave de 4 números <span className="field-optional">(si tienes)</span>
                    </label>
                    <input
                      id="login-pin"
                      ref={pinRef}
                      className="field-input field-input-pin"
                      type="password"
                      inputMode="numeric"
                      autoComplete="off"
                      maxLength={4}
                      placeholder="••••"
                      value={pin}
                      onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                      disabled={busy}
                    />
                  </div>

                  <div className="auth-actions">
                    <button type="submit" className="btn-ink btn-big" disabled={busy}>
                      {busy ? 'Entrando…' : 'Entrar como padre/madre'}
                    </button>
                  </div>

                  <p className="auth-foot">
                    ¿Eres hijo o hija?{' '}
                    <button type="button" className="link-ink" onClick={() => switchMode('child')}>
                      Entra desde «Hijo / Hija»
                    </button>
                    .
                    <br />
                    ¿Aún no tienes cuenta?{' '}
                    <button type="button" className="link-ink" onClick={() => switchMode('register')}>
                      Crea la cuenta de padre/madre
                    </button>
                    .
                  </p>
                </form>
              )}

              {mode === 'child' && (
                <form className="auth-form" onSubmit={(ev) => handleLogin(ev, 'child')} noValidate>
                  <div className="sheet-head auth-head">
                    <div className="sheet-line sheet-title-row">
                      <h1 className="sheet-title auth-logo">Mi Libreta</h1>
                      <span className="sheet-date">✏️</span>
                    </div>
                    <div className="sheet-line sheet-sub-row">
                      <span className="sheet-hello">Entra como hijo o hija.</span>
                    </div>
                  </div>

                  <div className="field-row">
                    <label className="field-label" htmlFor="login-gmail">
                      Tu Gmail
                    </label>
                    <input
                      id="login-gmail"
                      ref={gmailRef}
                      className="field-input"
                      type="email"
                      inputMode="email"
                      autoComplete="email"
                      placeholder="nombre@gmail.com"
                      value={gmail}
                      onChange={(e) => setGmail(e.target.value)}
                      disabled={busy}
                    />
                  </div>

                  <div className="field-row" aria-hidden="true" />

                  <div className="auth-actions">
                    <button type="submit" className="btn-ink btn-big" disabled={busy}>
                      {busy ? 'Entrando…' : 'Entrar como hijo/hija'}
                    </button>
                  </div>

                  <p className="auth-foot">
                    Entra con el Gmail que te puso tu padre o madre.
                    <br />
                    ¿Eres padre o madre?{' '}
                    <button type="button" className="link-ink" onClick={() => switchMode('parent')}>
                      Entra desde «Padre / Madre»
                    </button>
                    .
                  </p>
                </form>
              )}

              {mode === 'register' && (
                <form className="auth-form" onSubmit={handleRegister} noValidate>
                  <div className="sheet-head auth-head">
                    <div className="sheet-line sheet-title-row">
                      <h1 className="sheet-title auth-logo">Crear cuenta</h1>
                      <span className="sheet-date">✏️</span>
                    </div>
                    <div className="sheet-line sheet-sub-row">
                      <span className="sheet-hello">Para padre o madre. A tus hijos los añades después.</span>
                    </div>
                  </div>

                  <div className="field-row field-row-chips">
                    <span className="field-label" id="reg-role-label">
                      ¿Quién eres?
                    </span>
                    <div className="field-chips" role="group" aria-labelledby="reg-role-label">
                      {PARENT_LABELS.map((l) => (
                        <button
                          key={l}
                          type="button"
                          className={`chip-btn ink-chip ${regLabel === l ? 'is-active' : ''}`}
                          aria-pressed={regLabel === l}
                          disabled={busy}
                          onClick={() => setRegLabel(l as ParentLabel)}
                        >
                          {l}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="field-row">
                    <label className="field-label" htmlFor="reg-name">
                      Tu nombre
                    </label>
                    <input
                      id="reg-name"
                      className="field-input"
                      value={regName}
                      onChange={(e) => setRegName(e.target.value)}
                      placeholder="Ej.: Ana"
                      maxLength={30}
                      autoComplete="given-name"
                      disabled={busy}
                    />
                  </div>

                  <div className="field-row">
                    <label className="field-label" htmlFor="reg-gmail">
                      Tu Gmail
                    </label>
                    <input
                      id="reg-gmail"
                      className="field-input"
                      type="email"
                      inputMode="email"
                      value={regGmail}
                      onChange={(e) => setRegGmail(e.target.value)}
                      placeholder="nombre@gmail.com"
                      autoComplete="email"
                      disabled={busy}
                    />
                  </div>

                  <div className="field-row">
                    <label className="field-label" htmlFor="reg-pin">
                      Clave de 4 números <span className="field-optional">(opcional)</span>
                    </label>
                    <input
                      id="reg-pin"
                      className="field-input field-input-pin"
                      type="password"
                      inputMode="numeric"
                      autoComplete="off"
                      maxLength={4}
                      placeholder="para que tu hijo/a no cambie tus tareas"
                      value={regPin}
                      onChange={(e) => setRegPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                      disabled={busy}
                    />
                  </div>

                  <div className="auth-actions">
                    <button type="submit" className="btn-ink btn-big" disabled={busy}>
                      {busy ? 'Creando…' : 'Crear cuenta'}
                    </button>
                  </div>

                  <p className="auth-foot">
                    Con la clave, tu hijo o hija no podrá crear, editar ni borrar tareas desde tu perfil.
                    <br />
                    ¿Ya tienes cuenta?{' '}
                    <button type="button" className="link-ink" onClick={() => switchMode('parent')}>
                      Entra aquí
                    </button>
                    .
                  </p>
                </form>
              )}
            </NotebookSheet>
          </div>

          <aside className="sticky auth-note">
            <span className="sticky-tape" aria-hidden="true" />
            {IS_DEMO_MODE ? (
              <>
                <h2 className="sticky-title">Modo demostración</h2>
                <p className="sticky-text">
                  El servidor aún no está conectado, así que las cuentas y las tareas se guardan <strong>solo en este
                  navegador</strong>. Puedes crear tus propias cuentas o probar con datos de ejemplo:
                </p>
                <button type="button" className="sticky-btn" onClick={handleDemo} disabled={busy}>
                  {busy ? 'Cargando…' : 'Cargar ejemplo y entrar como Ana (Mamá)'}
                </button>
                <ul className="demo-list">
                  <li>
                    <code>{DEMO_INFO.parent.gmail}</code> · Ana (Mamá)
                  </li>
                  <li>
                    <code>{DEMO_INFO.child1.gmail}</code> · Lucía (Hija)
                  </li>
                  <li>
                    <code>{DEMO_INFO.child2.gmail}</code> · Mateo (Hijo)
                  </li>
                </ul>
                <p className="sticky-text sticky-small">
                  Truco: abre otra pestaña del navegador y entra con <code>lucia@demo.com</code> en «Hijo / Hija» para
                  ver a la vez la hoja de tu hija y tu panel de madre.
                </p>
              </>
            ) : (
              <>
                <h2 className="sticky-title">Ya está conectado</h2>
                <p className="sticky-text">
                  Las cuentas y las tareas se guardan en la base de datos de tu servidor y se sincronizan entre
                  dispositivos al instante.
                </p>
                <p className="sticky-text">
                  <strong>Padre o madre:</strong> crea tu cuenta y añade a tus hijos con su Gmail.
                  <br />
                  <strong>Hijo o hija:</strong> entra con el Gmail que te puso tu padre o madre.
                </p>
                <p className="sticky-text sticky-small">
                  ¿Eres hijo o hija y todavía no puedes entrar? Pide a tu padre o madre que añada tu Gmail.
                </p>
              </>
            )}
          </aside>
        </div>
      </main>

      {error && (
        <div className="toast" role="alert">
          {error}
        </div>
      )}
    </div>
  );
}
