import { useState, type FormEvent } from 'react';
import { AlertCircle, ArrowRight, Eye, EyeOff } from 'lucide-react';
import { loginUser, registerUser, type User } from '../lib/api';
import { BrandLogo } from './BrandLogo';

interface AuthViewProps {
  inviteCode?: string | null;
  onAuthenticated: (token: string, user: User) => void;
}

export function AuthView({ inviteCode, onAuthenticated }: AuthViewProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const isRegister = mode === 'register';

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const result = isRegister
        ? await registerUser(username, password)
        : await loginUser(username, password);
      onAuthenticated(result.token, result.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível continuar.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="center-stage studio-stage">
      <section className="panel studio-card auth-card ui-interactive" aria-label="Acesso à conta">
        <div className="card-top-sheen" aria-hidden="true" />

        <header className="brand-header">
          <BrandLogo className="brand-logo" animated />
        </header>

        {inviteCode && (
          <div className="invite-banner" role="status">
            <span>
              Você foi convidado para a sala <strong>{inviteCode}</strong>
            </span>
          </div>
        )}

        <div
          className="segmented"
          role="tablist"
          aria-label="Tipo de acesso"
          data-active={isRegister ? 'register' : 'login'}
        >
          <span className="segmented-indicator" aria-hidden="true" />
          <button
            type="button"
            role="tab"
            className="segmented-btn"
            aria-selected={!isRegister}
            onClick={() => {
              setMode('login');
              setError(null);
            }}
          >
            Entrar
          </button>
          <button
            type="button"
            role="tab"
            className="segmented-btn"
            aria-selected={isRegister}
            onClick={() => {
              setMode('register');
              setError(null);
            }}
          >
            Criar conta
          </button>
        </div>

        <form className="form-stack" onSubmit={handleSubmit}>
          <div className="field">
            <label htmlFor="auth-username">Usuário</label>
            <input
              id="auth-username"
              name="username"
              type="text"
              className="input"
              placeholder="Seu nome"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              autoComplete="username"
              spellCheck={false}
              autoCapitalize="none"
              autoCorrect="off"
              enterKeyHint="next"
              minLength={2}
              maxLength={24}
              required
            />
          </div>

          <div className="field">
            <label htmlFor="auth-password">Senha</label>
            <div className="input-wrap">
              <input
                id="auth-password"
                name="password"
                type={showPassword ? 'text' : 'password'}
                className="input has-toggle"
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete={isRegister ? 'new-password' : 'current-password'}
                enterKeyHint="done"
                minLength={4}
                maxLength={72}
                required
              />
              <button
                type="button"
                className="pw-toggle"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                aria-pressed={showPassword}
              >
                {showPassword ? <EyeOff size={19} /> : <Eye size={19} />}
              </button>
            </div>
          </div>

          {error && (
            <div className="form-error" role="alert">
              <AlertCircle size={17} aria-hidden="true" style={{ flexShrink: 0, marginTop: 1 }} />
              <span>{error}</span>
            </div>
          )}

          <button type="submit" className="btn btn-primary btn-elevated" disabled={loading}>
            <span>
              {loading
                ? isRegister
                  ? 'Criando...'
                  : 'Entrando...'
                : isRegister
                  ? 'Criar conta'
                  : 'Entrar'}
            </span>
            {!loading && <ArrowRight size={17} aria-hidden="true" />}
          </button>
        </form>
      </section>
    </main>
  );
}
