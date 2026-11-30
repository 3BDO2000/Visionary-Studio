import React, { useEffect, useState } from 'react';
import { CheckCircle2, Lock, ShieldAlert } from 'lucide-react';
import type { AuthUser, Language, SecurityPosture } from '../types/studio';
import { getTranslations } from '../i18n/translations';
import { apiRequest } from '../utils/api';

interface AdminOverviewData {
  stats: { usersCount: number; adminsCount: number; projectsCount: number };
  users: Array<{
    id: string;
    email: string;
    display_name: string;
    role: 'user' | 'admin';
    is_active: number;
    created_at: string;
  }>;
  auditLogs: Array<{
    id: number;
    actor_email: string | null;
    action: string;
    status: string;
    ip_address: string | null;
    details: string | null;
    created_at: string;
  }>;
}

interface SecurityViewProps {
  lang: Language;
  user: AuthUser | null;
  posture: SecurityPosture | null;
}

export const SecurityView: React.FC<SecurityViewProps> = ({ lang, user, posture }) => {
  const t = getTranslations(lang);
  const [adminData, setAdminData] = useState<AdminOverviewData | null>(null);
  const [adminError, setAdminError] = useState<string | null>(null);

  const loadAdminOverview = async () => {
    if (!user || user.role !== 'admin') {
      setAdminData(null);
      return;
    }
    try {
      const data = await apiRequest<AdminOverviewData>('/api/admin/overview');
      setAdminData(data);
      setAdminError(null);
    } catch (err) {
      setAdminError((err as Error).message);
    }
  };

  useEffect(() => {
    loadAdminOverview();
  }, [user?.id, user?.role]);

  const handleToggleRole = async (targetId: string, currentRole: 'user' | 'admin') => {
    try {
      await apiRequest(`/api/admin/users/${targetId}`, {
        method: 'PATCH',
        body: JSON.stringify({ role: currentRole === 'admin' ? 'user' : 'admin' }),
      });
      await loadAdminOverview();
    } catch (err) {
      setAdminError((err as Error).message);
    }
  };

  const handleToggleActive = async (targetId: string, currentActive: number) => {
    try {
      await apiRequest(`/api/admin/users/${targetId}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: currentActive !== 1 }),
      });
      await loadAdminOverview();
    } catch (err) {
      setAdminError((err as Error).message);
    }
  };

  const controlsList: Array<{ key: string } & Partial<Record<Language, string>> & { active: boolean }> = [
    {
      key: 'authJwtRevocable',
      ar: 'مصادقة JWT قابلة للإلغاء مع إصدار الجلسة (Session Version)',
      en: 'Revocable JWT authentication with server-side session versioning',
      fr: 'Authentification JWT révocable avec versionnement de session',
      active: Boolean(posture?.controls?.authJwtRevocable),
    },
    {
      key: 'apiKeyServerOnly',
      ar: 'عزل مفاتيح Gemini API بالكامل على الخادم عبر /api/ai/*',
      en: 'Strict server-side API key isolation via /api/ai/* proxy routes',
      fr: 'Isolation stricte des clés API Gemini côté serveur via /api/ai/*',
      active: Boolean(posture?.controls?.apiKeyServerOnly),
    },
    {
      key: 'secureHttpOnlyCookies',
      ar: 'فرض HTTPS وترويسات Helmet وملفات تعريف HttpOnly; Secure; SameSite=None',
      en: 'HTTPS enforcement, Helmet HSTS headers & HttpOnly; Secure; SameSite cookies',
      fr: 'HTTPS forcé, en-têtes Helmet HSTS et cookies HttpOnly; Secure; SameSite',
      active: Boolean(posture?.controls?.secureHttpOnlyCookies),
    },
    {
      key: 'bcryptCost12',
      ar: 'تشفير كلمات المرور بخوارزمية bcrypt (معامل 12 + Salt تلقائي)',
      en: 'Adaptive bcrypt password hashing (cost factor 12 with unique salt)',
      fr: 'Hachage adaptatif bcrypt (coût 12 avec sel unique)',
      active: Boolean(posture?.controls?.bcryptCost12),
    },
    {
      key: 'ownerOnlyRls',
      ar: 'عزل السجلات بملكية المستخدم فقط (Owner-Only RLS)',
      en: 'Strict owner-only database record authorization (RLS)',
      fr: 'Contrôle d’accès strict par propriétaire uniquement (RLS)',
      active: Boolean(posture?.controls?.ownerOnlyRls),
    },
    {
      key: 'zodInputValidation',
      ar: 'تحقق صارم من كافة المدخلات على الخادم باستخدام Zod + تطهير النصوص',
      en: 'Strict server-side Zod payload validation and input sanitization',
      fr: 'Validation Zod stricte et assainissement côté serveur',
      active: Boolean(posture?.controls?.zodInputValidation),
    },
    {
      key: 'parameterizedSqlite',
      ar: 'استعلامات SQL مُعلَّمة بالكامل (Prepared Statements) لمنع الحقن',
      en: '100% parameterized SQL prepared statements preventing injection',
      fr: 'Requêtes SQL 100 % paramétrées contre les injections',
      active: Boolean(posture?.controls?.parameterizedSqlite),
    },
    {
      key: 'loginRateLimitAndLockout',
      ar: 'تحديد معدل الطلبات والحظر المؤقت عند تكرار فشل الدخول',
      en: 'Login rate limiting and 15-minute brute-force account lockout',
      fr: 'Limitation de débit et verrouillage anti-force brute sur connexion',
      active: Boolean(posture?.controls?.loginRateLimitAndLockout),
    },
    {
      key: 'adminDbRoleCheck',
      ar: 'حماية مسارات الإدارة بالتحقق اللحظي من صلاحية Admin في قاعدة البيانات',
      en: 'Admin routes protected by real-time database role verification',
      fr: 'Routes admin protégées par vérification temps réel du rôle en base',
      active: Boolean(posture?.controls?.adminDbRoleCheck),
    },
  ];

  return (
    <div className="flex-1 overflow-y-auto px-6 py-8 max-w-6xl mx-auto w-full space-y-8">
      <div className="pb-6 border-b border-zinc-200 dark:border-white/10">
        <h1 className="text-2xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
          {t.security.title}
        </h1>
        <p className="text-sm text-zinc-600 dark:text-zinc-400 mt-1">{t.security.subtitle}</p>
      </div>

      {/* Controls Checklist */}
      <section className="rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#13161B] p-6">
        <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100 mb-4">
          {t.security.controlsTitle}
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {controlsList.map((ctrl) => (
            <div
              key={ctrl.key}
              className="flex items-start gap-2.5 p-3 rounded-lg border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-[#0B0D10]"
            >
              <CheckCircle2
                className={`w-4 h-4 shrink-0 mt-0.5 ${
                  ctrl.active ? 'text-emerald-500' : 'text-zinc-400'
                }`}
              />
              <span className="text-xs leading-relaxed text-zinc-700 dark:text-zinc-300">
                {ctrl[lang] ?? ctrl.en}
              </span>
            </div>
          ))}
        </div>
      </section>

      {/* Protected Admin Console */}
      <section className="rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#13161B] p-6">
        <div className="flex items-center justify-between pb-4 border-b border-zinc-200 dark:border-white/10">
          <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
            {t.security.adminConsoleTitle}
          </h2>
          {!user || user.role !== 'admin' ? (
            <Lock className="w-4 h-4 text-amber-500" />
          ) : null}
        </div>

        {!user || user.role !== 'admin' ? (
          <div className="py-8 text-center">
            <ShieldAlert className="w-8 h-8 text-amber-500 mx-auto mb-2" />
            <p className="text-sm text-zinc-600 dark:text-zinc-400 max-w-md mx-auto">
              {t.security.adminLocked}
            </p>
          </div>
        ) : (
          <div className="pt-5 space-y-6">
            {adminError && (
              <div className="p-3 rounded-lg border border-red-500/30 bg-red-500/10 text-xs text-red-500">
                {adminError}
              </div>
            )}

            {adminData && (
              <>
                <div className="grid grid-cols-3 gap-4">
                  <div className="p-4 rounded-lg border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-[#0B0D10]">
                    <div className="text-xs text-zinc-500 dark:text-zinc-400">
                      {t.security.usersCount}
                    </div>
                    <div className="text-2xl font-bold font-mono tabular-nums mt-1">
                      {adminData.stats.usersCount}
                    </div>
                  </div>
                  <div className="p-4 rounded-lg border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-[#0B0D10]">
                    <div className="text-xs text-zinc-500 dark:text-zinc-400">
                      {t.security.adminsCount}
                    </div>
                    <div className="text-2xl font-bold font-mono tabular-nums mt-1">
                      {adminData.stats.adminsCount}
                    </div>
                  </div>
                  <div className="p-4 rounded-lg border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-[#0B0D10]">
                    <div className="text-xs text-zinc-500 dark:text-zinc-400">
                      {t.security.projectsCount}
                    </div>
                    <div className="text-2xl font-bold font-mono tabular-nums mt-1">
                      {adminData.stats.projectsCount}
                    </div>
                  </div>
                </div>

                <div>
                  <h3 className="text-sm font-semibold mb-3">{t.security.usersListTitle}</h3>
                  <div className="overflow-x-auto border border-zinc-200 dark:border-white/10 rounded-lg">
                    <table className="w-full text-xs">
                      <thead className="bg-zinc-100 dark:bg-white/5 text-zinc-600 dark:text-zinc-400">
                        <tr>
                          <th className="text-start px-3 py-2.5 font-medium">{t.account.email}</th>
                          <th className="text-start px-3 py-2.5 font-medium">
                            {t.account.displayName}
                          </th>
                          <th className="text-start px-3 py-2.5 font-medium">
                            {t.account.roleLabel}
                          </th>
                          <th className="text-end px-3 py-2.5 font-medium" />
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-zinc-200 dark:divide-white/10">
                        {adminData.users.map((u) => (
                          <tr key={u.id} className="hover:bg-zinc-50 dark:hover:bg-white/5">
                            <td className="px-3 py-2.5 font-mono">{u.email}</td>
                            <td className="px-3 py-2.5">{u.display_name}</td>
                            <td className="px-3 py-2.5 font-mono">
                              {u.role} · {u.is_active ? 'active' : 'disabled'}
                            </td>
                            <td className="px-3 py-2.5 text-end space-x-2 rtl:space-x-reverse">
                              <button
                                type="button"
                                onClick={() => handleToggleRole(u.id, u.role)}
                                className="px-2.5 py-1 rounded border border-zinc-200 dark:border-white/10 hover:border-amber-500 cursor-pointer"
                              >
                                {t.security.toggleRole}
                              </button>
                              <button
                                type="button"
                                onClick={() => handleToggleActive(u.id, u.is_active)}
                                className="px-2.5 py-1 rounded border border-zinc-200 dark:border-white/10 hover:border-red-500 cursor-pointer"
                              >
                                {t.security.toggleActive}
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div>
                  <h3 className="text-sm font-semibold mb-3">{t.security.auditLogsTitle}</h3>
                  <div className="overflow-x-auto border border-zinc-200 dark:border-white/10 rounded-lg max-h-64">
                    <table className="w-full text-xs font-mono">
                      <thead className="bg-zinc-100 dark:bg-white/5 text-zinc-600 dark:text-zinc-400">
                        <tr>
                          <th className="text-start px-3 py-2">Action</th>
                          <th className="text-start px-3 py-2">Actor</th>
                          <th className="text-start px-3 py-2">Status</th>
                          <th className="text-start px-3 py-2">Time</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-zinc-200 dark:divide-white/10">
                        {adminData.auditLogs.map((log) => (
                          <tr key={log.id}>
                            <td className="px-3 py-2">{log.action}</td>
                            <td className="px-3 py-2">{log.actor_email || '-'}</td>
                            <td
                              className={`px-3 py-2 ${
                                log.status === 'DENIED'
                                  ? 'text-red-500'
                                  : log.status === 'SUCCESS'
                                  ? 'text-emerald-500'
                                  : 'text-amber-500'
                              }`}
                            >
                              {log.status}
                            </td>
                            <td className="px-3 py-2 tabular-nums">
                              {new Date(log.created_at).toLocaleTimeString()}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </>
            )}
          </div>
        )}
      </section>
    </div>
  );
};
