import React, { useState } from 'react';
import { KeyRound, LogOut, ShieldCheck, UserCheck } from 'lucide-react';
import type { AuthUser, Language, SecurityPosture } from '../types/studio';
import { getTranslations } from '../i18n/translations';
import { apiRequest, setSessionBearerToken } from '../utils/api';

interface AccountViewProps {
  lang: Language;
  user: AuthUser | null;
  posture: SecurityPosture | null;
  onAuthChange: (user: AuthUser | null) => void;
  onRefreshPosture: () => void;
}

export const AccountView: React.FC<AccountViewProps> = ({
  lang,
  user,
  posture,
  onAuthChange,
  onRefreshPosture,
}) => {
  const t = getTranslations(lang);
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [adminPasscode, setAdminPasscode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      if (mode === 'login') {
        const res = await apiRequest<{ user: AuthUser; token: string }>('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({ email, password }),
        });
        setSessionBearerToken(res.token);
        onAuthChange(res.user);
      } else {
        const res = await apiRequest<{ user: AuthUser; token: string }>('/api/auth/register', {
          method: 'POST',
          body: JSON.stringify({ email, displayName, password }),
        });
        setSessionBearerToken(res.token);
        onAuthChange(res.user);
      }
      setPassword('');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleLogout = async () => {
    await apiRequest('/api/auth/logout', { method: 'POST' }).catch(() => {});
    setSessionBearerToken(null);
    onAuthChange(null);
  };

  const handleLogoutAll = async () => {
    await apiRequest('/api/auth/logout-all', { method: 'POST' }).catch(() => {});
    setSessionBearerToken(null);
    onAuthChange(null);
  };

  const handleClaimAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const res = await apiRequest<{ user: AuthUser; token: string }>('/api/auth/claim-admin', {
        method: 'POST',
        body: JSON.stringify(adminPasscode ? { passcode: adminPasscode } : {}),
      });
      setSessionBearerToken(res.token);
      onAuthChange(res.user);
      onRefreshPosture();
      setAdminPasscode('');
      setNotice(t.account.roleAdmin);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const showClaimForm =
    user &&
    user.role !== 'admin' &&
    posture &&
    (!posture.hasAdminClaimed || posture.adminPasscodeConfigured);

  return (
    <div className="flex-1 overflow-y-auto px-6 py-8 max-w-xl mx-auto w-full">
      {!user ? (
        <div className="rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#13161B] p-6">
          <div className="flex items-center gap-2 p-1 rounded-lg bg-zinc-100 dark:bg-white/5 mb-6">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError(null);
              }}
              className={`flex-1 py-2 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                mode === 'login'
                  ? 'bg-white dark:bg-[#1E232B] text-zinc-900 dark:text-zinc-50 shadow-sm'
                  : 'text-zinc-600 dark:text-zinc-400'
              }`}
            >
              {t.account.signIn}
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setError(null);
              }}
              className={`flex-1 py-2 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                mode === 'register'
                  ? 'bg-white dark:bg-[#1E232B] text-zinc-900 dark:text-zinc-50 shadow-sm'
                  : 'text-zinc-600 dark:text-zinc-400'
              }`}
            >
              {t.account.register}
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'register' && (
              <div>
                <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1.5">
                  {t.account.displayName}
                </label>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={80}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="w-full rounded-lg border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-[#0B0D10] px-3.5 py-2.5 text-sm text-zinc-900 dark:text-zinc-100"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1.5">
                {t.account.email}
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                dir="ltr"
                className="w-full rounded-lg border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-[#0B0D10] px-3.5 py-2.5 text-sm text-zinc-900 dark:text-zinc-100"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1.5">
                {t.account.password}
              </label>
              <input
                type="password"
                required
                minLength={mode === 'register' ? 10 : 1}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                dir="ltr"
                className="w-full rounded-lg border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-[#0B0D10] px-3.5 py-2.5 text-sm text-zinc-900 dark:text-zinc-100"
              />
              {mode === 'register' && (
                <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1.5">
                  {t.account.passwordHint}
                </p>
              )}
            </div>

            {error && (
              <div className="p-3 rounded-lg border border-red-500/30 bg-red-500/10 text-xs text-red-600 dark:text-red-400">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={busy}
              className="w-full py-2.5 px-4 rounded-lg text-sm font-semibold bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-zinc-950 transition-colors cursor-pointer"
            >
              {busy
                ? t.messages.loading
                : mode === 'login'
                ? t.account.submitSignIn
                : t.account.submitRegister}
            </button>
          </form>
        </div>
      ) : (
        <div className="space-y-6">
          <div className="rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#13161B] p-6">
            <div className="flex items-start justify-between gap-4 pb-5 border-b border-zinc-200 dark:border-white/10">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-lg bg-amber-500/15 text-amber-500 flex items-center justify-center">
                  <UserCheck className="w-5 h-5" />
                </div>
                <div>
                  <div className="text-xs text-zinc-500 dark:text-zinc-400">
                    {t.account.signedInAs}
                  </div>
                  <div className="text-base font-semibold text-zinc-900 dark:text-zinc-50">
                    {user.displayName}
                  </div>
                  <div className="text-xs text-zinc-500 dark:text-zinc-400 font-mono">
                    {user.email} · {user.role === 'admin' ? t.account.roleAdmin : t.account.roleUser}
                  </div>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-5">
              <button
                type="button"
                onClick={handleLogout}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-medium border border-zinc-200 dark:border-white/10 hover:bg-zinc-100 dark:hover:bg-white/5 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>{t.account.logout}</span>
              </button>
              <button
                type="button"
                onClick={handleLogoutAll}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-medium text-red-600 dark:text-red-400 border border-red-500/30 hover:bg-red-500/10 cursor-pointer"
              >
                <KeyRound className="w-3.5 h-3.5" />
                <span>{t.account.logoutAll}</span>
              </button>
            </div>
          </div>

          {showClaimForm && (
            <form
              onSubmit={handleClaimAdmin}
              className="rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#13161B] p-6 space-y-4"
            >
              <div className="flex items-center gap-2 text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                <ShieldCheck className="w-4 h-4 text-amber-500" />
                <span>{t.account.claimAdminTitle}</span>
              </div>
              <p className="text-xs text-zinc-600 dark:text-zinc-400">{t.account.claimAdminDesc}</p>
              {posture?.adminPasscodeConfigured && (
                <div>
                  <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1.5">
                    {t.account.passcodeLabel}
                  </label>
                  <input
                    type="password"
                    required
                    value={adminPasscode}
                    onChange={(e) => setAdminPasscode(e.target.value)}
                    dir="ltr"
                    className="w-full rounded-lg border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-[#0B0D10] px-3.5 py-2 text-sm"
                  />
                </div>
              )}
              {error && (
                <div className="p-3 rounded-lg border border-red-500/30 bg-red-500/10 text-xs text-red-500">
                  {error}
                </div>
              )}
              {notice && (
                <div className="p-3 rounded-lg border border-emerald-500/30 bg-emerald-500/10 text-xs text-emerald-500">
                  {notice}
                </div>
              )}
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 rounded-lg text-xs font-semibold bg-amber-500 hover:bg-amber-400 text-zinc-950 cursor-pointer"
              >
                {t.account.claimAdminBtn}
              </button>
            </form>
          )}
        </div>
      )}
    </div>
  );
};
