import React, { useState } from 'react';
import { ShieldCheck, KeyRound, Fingerprint, Smartphone, Lock, CheckCircle2, AlertCircle, RotateCcw } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import Modal from '../../components/common/Modal';
import { sha256, checkPasswordStrength, registerWebAuthnBiometric } from '../../utils/crypto';
import { formatArabicDate } from '../../utils/formatters';

function getDeviceLabel() {
  const ua = navigator.userAgent || '';
  const isMobile = /Android|iPhone|iPad|Mobile/i.test(ua);
  const os = /Android/i.test(ua) ? 'Android' : /iPhone|iPad/i.test(ua) ? 'iOS' : /Linux/i.test(ua) ? 'Linux' : /Win/i.test(ua) ? 'Windows' : 'OS';
  const br = /Edg/i.test(ua) ? 'Edge' : /Chrome/i.test(ua) ? 'Chrome' : /Firefox/i.test(ua) ? 'Firefox' : /Safari/i.test(ua) ? 'Safari' : 'Browser';
  return `${isMobile ? 'هاتف/تابلت' : 'كمبيوتر/لاب'} (${os} — ${br})`;
}

export default function AdminSecurityTab() {
  const { state, updateState, isSuperAdmin, showToast } = useApp();
  const sec = state.config?.adminSecurity || {
    requirePin: false,
    pinHash: '',
    biometricEnabled: false,
    requireRemoteApproval: false,
    trustedDeviceLabel: '',
    loginLogs: []
  };

  const [pinModalOpen, setPinModalOpen] = useState(false);
  const [pinVal, setPinVal] = useState('');
  const [newKhPw, setNewKhPw] = useState('');
  const [newKhPw2, setNewKhPw2] = useState('');
  const [busyKey, setBusyKey] = useState('');

  if (!isSuperAdmin) {
    return (
      <div className="glass-card rounded-3xl p-8 text-center text-sm font-black text-rose-400">
        🔒 هذا القسم حصري للإدارة الرئيسية (KH) فقط.
      </div>
    );
  }

  const updateSec = async (patch, logAction = '') => {
    await updateState((prev) => ({
      ...prev,
      config: {
        ...prev.config,
        adminSecurity: { ...(prev.config?.adminSecurity || {}), ...patch, secUpdatedAt: Date.now() }
      },
      auditLogs: logAction
        ? [{ id: Date.now(), actor: 'KH', action: logAction, createdAt: new Date().toISOString() }, ...(prev.auditLogs || [])].slice(0, 60)
        : prev.auditLogs
    }), { immediate: true });
  };

  const handleSavePin = async (e) => {
    e.preventDefault();
    const cleaned = pinVal.trim();
    if (!/^\d{6}$/.test(cleaned)) return showToast('الرمز السداسي يجب أن يكون 6 أرقام بالضبط', 'error');
    setBusyKey('pin');
    try {
      const hash = await sha256(cleaned);
      await updateSec({ requirePin: true, pinHash: hash }, 'تفعيل/تحديث الرمز السداسي (PIN) لدخول الأدمن');
      setPinVal('');
      setPinModalOpen(false);
      showToast('تم حفظ وتفعيل الرمز السداسي (PIN) ومزامنته سحابياً ✓', 'success');
    } finally { setBusyKey(''); }
  };

  const handleEnableBio = async () => {
    setBusyKey('bio');
    try {
      const credId = await registerWebAuthnBiometric('KH');
      localStorage.setItem('kh_admin_bio_id', credId);
      await updateSec({ biometricEnabled: true }, 'تفعيل البصمة / Face ID لحساب الأدمن');
      showToast('تم تسجيل وتفعيل البصمة ومزامنتها سحابياً ✓', 'success');
    } catch (err) {
      showToast(err.message || 'تعذر تفعيل البصمة على هذا الجهاز', 'warning');
    } finally { setBusyKey(''); }
  };

  const handleTrustThisDevice = async () => {
    setBusyKey('trust');
    try {
      const label = getDeviceLabel();
      localStorage.setItem('kh_trusted_device', '1');
      await updateSec({ requireRemoteApproval: true, trustedDeviceLabel: label }, `اعتماد جهاز موثوق: ${label}`);
      showToast('تم اعتماد هذا الجهاز كجهاز موثوق ومزامنته سحابياً ✓', 'success');
    } finally { setBusyKey(''); }
  };

  const handleUpdateKhPassword = async (e) => {
    e.preventDefault();
    if (!checkPasswordStrength(newKhPw)) return showToast('كلمة المرور القوية يجب أن تكون 6 أحرف على الأقل (حروف إنجليزية وأرقام)', 'error');
    if (newKhPw !== newKhPw2) return showToast('كلمتا المرور غير متطابقتين', 'error');
    setBusyKey('pw');
    try {
      const hash = await sha256(newKhPw);
      await updateState((prev) => ({
        ...prev,
        users: {
          ...prev.users,
          kh: { ...prev.users.kh, passwordHash: hash, passwordUpdatedAt: Date.now() }
        },
        auditLogs: [{ id: Date.now(), actor: 'KH', action: 'تحديث كلمة مرور الأدمن الرئيسية', createdAt: new Date().toISOString() }, ...(prev.auditLogs || [])].slice(0, 60)
      }), { immediate: true });
      setNewKhPw('');
      setNewKhPw2('');
      showToast('تم تحديث كلمة مرور الأدمن الرئيسية (KH) وتأكيد حفظها سحابياً ✓', 'success');
    } finally { setBusyKey(''); }
  };

  const hasSavedBioOnDevice = typeof localStorage !== 'undefined' && Boolean(localStorage.getItem('kh_admin_bio_id'));
  const logs = sec.loginLogs || [];

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Step 2: 6-Digit Secret PIN */}
        <div className="glass-card rounded-3xl p-5 space-y-3 border border-kh-accent/30">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-black text-sm flex items-center gap-2"><KeyRound className="w-4 h-4 text-kh-accent" /><span>الخطوة 2: الرمز السداسي السري (PIN)</span></h3>
            <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-black ${sec.requirePin && sec.pinHash ? 'bg-emerald-500/20 text-emerald-400' : 'bg-slate-200 dark:bg-[#192d35] text-slate-400'}`}>
              {sec.requirePin && sec.pinHash ? 'مفعّل ✓' : (sec.pinHash ? 'موقوف مؤقتاً' : 'غير مفعّل')}
            </span>
          </div>
          <p className="text-xs font-bold text-slate-400">يُطلب تلقائياً بعد كلمة المرور في كل دخول لحساب الأدمن الرئيسي (KH).</p>
          <div className="flex flex-wrap gap-2">
            {!sec.requirePin && sec.pinHash && (
              <button
                type="button"
                disabled={busyKey === 'pin'}
                onClick={async () => {
                  setBusyKey('pin');
                  try {
                    await updateSec({ requirePin: true }, 'إعادة تفعيل الرمز السداسي المحفوظ');
                    showToast('تمت إعادة تفعيل الرمز السداسي المحفوظ ✓', 'success');
                  } finally { setBusyKey(''); }
                }}
                className="px-4 py-2 rounded-xl bg-emerald-500 text-white text-xs font-black inline-flex items-center gap-1"
              >
                <RotateCcw className="w-3.5 h-3.5" /><span>إعادة تفعيل الرمز المحفوظ ✓</span>
              </button>
            )}
            <button type="button" onClick={() => setPinModalOpen(true)} className="px-4 py-2 rounded-xl bg-kh-accent text-[#0c171b] text-xs font-black">
              {sec.pinHash ? 'تغيير الرمز السداسي' : 'تعيين وتفعيل الرمز السداسي'}
            </button>
            {sec.requirePin && (
              <button
                type="button"
                disabled={busyKey === 'pin'}
                onClick={async () => {
                  setBusyKey('pin');
                  try {
                    await updateSec({ requirePin: false }, 'إيقاف مؤقت للرمز السداسي');
                    showToast('تم الإيقاف المؤقت للرمز السداسي (الرمز لا يزال محفوظاً لإعادة التفعيل)', 'info');
                  } finally { setBusyKey(''); }
                }}
                className="px-4 py-2 rounded-xl bg-slate-200 dark:bg-[#192d35] text-xs font-black"
              >
                إيقاف مؤقت
              </button>
            )}
          </div>
        </div>

        {/* Step 3(a): Biometric / Face ID */}
        <div className="glass-card rounded-3xl p-5 space-y-3 border border-sky-500/30">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-black text-sm flex items-center gap-2"><Fingerprint className="w-4 h-4 text-sky-400" /><span>الخطوة 3 (أ): بصمة الإصبع / Face ID</span></h3>
            <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-black ${sec.biometricEnabled ? 'bg-emerald-500/20 text-emerald-400' : 'bg-slate-200 dark:bg-[#192d35] text-slate-400'}`}>
              {sec.biometricEnabled ? 'مفعّل ✓' : (hasSavedBioOnDevice ? 'موقوف مؤقتاً' : 'غير مفعّل')}
            </span>
          </div>
          <p className="text-xs font-bold text-slate-400">تحقق نهائي بالبصمة الداخلية على جهازك (يتطلب رابط HTTPS أو localhost).</p>
          <div className="flex flex-wrap gap-2">
            {!sec.biometricEnabled && hasSavedBioOnDevice && (
              <button
                type="button"
                disabled={busyKey === 'bio'}
                onClick={async () => {
                  setBusyKey('bio');
                  try {
                    await updateSec({ biometricEnabled: true }, 'إعادة تفعيل البصمة المحفوظة للأدمن');
                    showToast('تمت إعادة تفعيل البصمة المحفوظة ✓', 'success');
                  } finally { setBusyKey(''); }
                }}
                className="px-4 py-2 rounded-xl bg-emerald-500 text-white text-xs font-black inline-flex items-center gap-1"
              >
                <RotateCcw className="w-3.5 h-3.5" /><span>إعادة تفعيل البصمة المحفوظة ✓</span>
              </button>
            )}
            <button type="button" disabled={busyKey === 'bio'} onClick={handleEnableBio} className="px-4 py-2 rounded-xl bg-kh-accent text-[#0c171b] text-xs font-black">
              {busyKey === 'bio' ? 'جاري التفعيل...' : 'تسجيل وتفعيل البصمة'}
            </button>
            {sec.biometricEnabled && (
              <button
                type="button"
                disabled={busyKey === 'bio'}
                onClick={async () => {
                  setBusyKey('bio');
                  try {
                    await updateSec({ biometricEnabled: false }, 'إيقاف مؤقت للبصمة للأدمن');
                    showToast('تم الإيقاف المؤقت للبصمة', 'info');
                  } finally { setBusyKey(''); }
                }}
                className="px-4 py-2 rounded-xl bg-slate-200 dark:bg-[#192d35] text-xs font-black"
              >
                إيقاف مؤقت
              </button>
            )}
          </div>
        </div>

        {/* Step 3(b): Trusted Device Approval */}
        <div className="glass-card rounded-3xl p-5 space-y-3 border border-amber-500/30">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-black text-sm flex items-center gap-2"><Smartphone className="w-4 h-4 text-kh-gold" /><span>الخطوة 3 (ب): الموافقة الفورية من هاتفك الموثوق</span></h3>
            <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-black ${sec.requireRemoteApproval ? 'bg-emerald-500/20 text-emerald-400' : 'bg-slate-200 dark:bg-[#192d35] text-slate-400'}`}>
              {sec.requireRemoteApproval ? 'مفعّل ✓' : (sec.trustedDeviceLabel ? 'موقوف مؤقتاً' : 'غير مفعّل')}
            </span>
          </div>
          <p className="text-xs font-bold text-slate-400">
            الجهاز الموثوق حالياً: <strong className="text-kh-accent">{sec.trustedDeviceLabel || 'لم يتم اعتماد جهاز بعد'}</strong>
          </p>
          <div className="flex flex-wrap gap-2">
            {!sec.requireRemoteApproval && sec.trustedDeviceLabel && (
              <button
                type="button"
                disabled={busyKey === 'trust'}
                onClick={async () => {
                  setBusyKey('trust');
                  try {
                    await updateSec({ requireRemoteApproval: true }, 'إعادة تفعيل موافقة الجهاز الموثوق');
                    showToast('تمت إعادة تفعيل الجهاز الموثوق ✓', 'success');
                  } finally { setBusyKey(''); }
                }}
                className="px-4 py-2 rounded-xl bg-emerald-500 text-white text-xs font-black inline-flex items-center gap-1"
              >
                <RotateCcw className="w-3.5 h-3.5" /><span>إعادة التفعيل ✓</span>
              </button>
            )}
            <button type="button" disabled={busyKey === 'trust'} onClick={handleTrustThisDevice} className="px-4 py-2 rounded-xl bg-kh-accent text-[#0c171b] text-xs font-black">
              {busyKey === 'trust' ? 'جاري الحفظ...' : 'اعتماد هذا الجهاز كجهاز موثوق'}
            </button>
            {sec.requireRemoteApproval && (
              <button
                type="button"
                disabled={busyKey === 'trust'}
                onClick={async () => {
                  setBusyKey('trust');
                  try {
                    await updateSec({ requireRemoteApproval: false }, 'إيقاف مؤقت للجهاز الموثوق');
                    showToast('تم الإيقاف المؤقت للجهاز الموثوق', 'info');
                  } finally { setBusyKey(''); }
                }}
                className="px-4 py-2 rounded-xl bg-slate-200 dark:bg-[#192d35] text-xs font-black"
              >
                إيقاف مؤقت
              </button>
            )}
          </div>
        </div>

        {/* Change Super Admin KH Password */}
        <form onSubmit={handleUpdateKhPassword} className="glass-card rounded-3xl p-5 space-y-3 border border-rose-500/30">
          <h3 className="font-black text-sm flex items-center gap-2"><Lock className="w-4 h-4 text-rose-400" /><span>تغيير كلمة مرور الأدمن الرئيسية (KH)</span></h3>
          <input type="password" dir="ltr" value={newKhPw} onChange={(e) => setNewKhPw(e.target.value)} required placeholder="كلمة المرور الجديدة القوية (6+ حروف وأرقام)" className="w-full px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-slate-200 dark:border-[#243d46] text-xs font-bold" />
          <div>
            <input type="password" dir="ltr" value={newKhPw2} onChange={(e) => setNewKhPw2(e.target.value)} required placeholder="تأكيد كلمة المرور الجديدة" className="w-full px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-slate-200 dark:border-[#243d46] text-xs font-bold" />
            {newKhPw2.length > 0 && (
              <div className={`text-[10px] font-bold mt-1 flex items-center gap-1 ${newKhPw === newKhPw2 ? 'text-emerald-400' : 'text-rose-400'}`}>
                {newKhPw === newKhPw2 ? <><CheckCircle2 className="w-3 h-3" /><span>كلمتا المرور متطابقتان ✓</span></> : <><AlertCircle className="w-3 h-3" /><span>كلمتا المرور غير متطابقتين</span></>}
              </div>
            )}
          </div>
          <button type="submit" disabled={busyKey === 'pw'} className="px-5 py-2.5 rounded-xl bg-kh-accent text-[#0c171b] text-xs font-black disabled:opacity-60">
            {busyKey === 'pw' ? 'جاري الحفظ والتأكيد السحابي...' : 'تحديث كلمة المرور ✓'}
          </button>
        </form>
      </div>

      {/* Admin Login Attempts Log */}
      <div className="glass-card rounded-3xl p-5 space-y-3">
        <h3 className="font-black text-sm flex items-center gap-2"><ShieldCheck className="w-4 h-4 text-kh-accent" /><span>سجل محاولات دخول الأدمن ({logs.length})</span></h3>
        {!logs.length ? (
          <div className="text-xs font-bold text-slate-400 text-center py-4">لا توجد محاولات دخول مسجلة بعد.</div>
        ) : (
          <div className="space-y-2 max-h-64 overflow-y-auto custom-scroll">
            {logs.map((lg, idx) => (
              <div key={idx} className="p-3 rounded-2xl bg-slate-50 dark:bg-[#0d181c] border border-slate-200 dark:border-[#213840] flex flex-wrap items-center justify-between gap-2">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2 text-xs font-black">
                    <span className={`px-2 py-0.5 rounded-md text-[10px] ${lg.status === 'success' ? 'bg-emerald-500/20 text-emerald-400' : 'bg-rose-500/20 text-rose-400'}`}>
                      {lg.status === 'success' ? 'ناجح' : 'مرفوض'}
                    </span>
                    <span>{lg.note}</span>
                  </div>
                  <div className="text-[11px] font-bold text-slate-400">{lg.device}</div>
                </div>
                <div className="text-[10px] font-bold text-slate-400">{formatArabicDate(lg.date)}</div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* PIN Setup Modal */}
      <Modal open={pinModalOpen} onClose={() => setPinModalOpen(false)} title="🔑 تعيين الرمز السداسي السري (PIN)">
        <form onSubmit={handleSavePin} className="space-y-3 text-xs">
          <p className="font-bold text-slate-400">أدخل 6 أرقام إنجليزية تُطلب تلقائياً عند كل تسجيل دخول لحساب الأدمن KH:</p>
          <input value={pinVal} onChange={(e) => setPinVal(e.target.value.replace(/\D/g, '').slice(0, 6))} required dir="ltr" maxLength={6} placeholder="123456" className="w-full px-4 py-3 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-kh-accent/40 text-center text-xl font-black font-latin tracking-widest" />
          <button type="submit" disabled={busyKey === 'pin'} className="w-full py-2.5 rounded-xl bg-kh-accent text-[#0c171b] font-black disabled:opacity-60">
            {busyKey === 'pin' ? 'جاري الحفظ...' : 'حفظ وتفعيل الرمز السداسي ✓'}
          </button>
        </form>
      </Modal>
    </div>
  );
}
