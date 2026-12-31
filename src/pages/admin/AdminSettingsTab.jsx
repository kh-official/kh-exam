import { broadcastLiveSignal } from '../../services/dataService';
import React, { useState, useEffect } from 'react';
import { SlidersHorizontal, Download, Upload, ShieldAlert, RotateCcw } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { idbGet, idbSet } from '../../utils/idbCache';
import { formatArabicDate } from '../../utils/formatters';

const DEFAULT_TEXTS = {
  platformName: 'KH EXAM',
  platformSubtitle: 'KH By Khairy',
  studentWelcomeSub: 'أهلاً بك في ترمك النشط! استمر في التميز واختر مادتك للبدء.',
  footerBrand: 'KH EXAM',
  footerCopyright: '© KH',
  privacyNotice: 'تشفير SHA-256 | قفل تلقائي 60 ثانية بعد 5 محاولات خاطئة | رمز استعادة سداسي احتياطي',
  regClosedMsg: 'تسجيل الحسابات الجديدة مغلق حالياً من قِبل الإدارة.',
  noExamsMsg: 'لا توجد امتحانات منشورة في هذا التصنيف حالياً — سيظهر لك إشعار فور نشر أي امتحان جديد.'
};

export default function AdminSettingsTab() {
  const { state, updateState, syncNow, isSuperAdmin, showToast } = useApp();
  const texts = { ...DEFAULT_TEXTS, ...(state.config?.texts || {}) };

  const [platformName, setPlatformName] = useState(state.config?.platformName || texts.platformName);
  const [platformSubtitle, setPlatformSubtitle] = useState(texts.platformSubtitle);
  const [studentWelcomeSub, setStudentWelcomeSub] = useState(texts.studentWelcomeSub);
  const [footerBrand, setFooterBrand] = useState(texts.footerBrand);
  const [footerCopyright, setFooterCopyright] = useState(texts.footerCopyright);
  const [privacyNotice, setPrivacyNotice] = useState(texts.privacyNotice);
  const [regClosedMsg, setRegClosedMsg] = useState(texts.regClosedMsg);
  const [noExamsMsg, setNoExamsMsg] = useState(texts.noExamsMsg);
  const [urgentBanner, setUrgentBanner] = useState(state.config?.urgentBanner || '');
  const [waGroup, setWaGroup] = useState(state.config?.whatsappGroupUrl || '');
  const [waAdmin, setWaAdmin] = useState(state.config?.whatsappAdminUrl || '');
  const [khStudyKey, setKhStudyKey] = useState(state.config?.khPersonalStudyUserKey || '');
  const [khStudySearch, setKhStudySearch] = useState('');
  const [qaSearch, setQaSearch] = useState('');
  const qaSandboxUsers = Array.isArray(state.config?.qaSandboxUsers) ? state.config.qaSandboxUsers : [];
  const lecturesEnded = Boolean(state.config?.lecturesEnded);

  const toggleQaSandboxUser = (uKey) => {
    if (!isSuperAdmin || !uKey) return;
    const low = String(uKey).toLowerCase();
    const exists = qaSandboxUsers.map((k) => String(k).toLowerCase()).includes(low);
    const next = exists
      ? qaSandboxUsers.filter((k) => String(k).toLowerCase() !== low)
      : [...qaSandboxUsers, uKey];
    updateState((prev) => ({
      ...prev,
      config: { ...prev.config, qaSandboxUsers: next }
    }), { immediate: true });
    broadcastLiveSignal('config_patch', { qaSandboxUsers: next });
    showToast(exists ? 'تمت إزالة الحساب من قائمة التجربة المعزولة' : '🧪 تمت إضافة الحساب إلى حسابات التجربة المعزولة (مستثنى من الصيانة ومعزول عن المراكز) ✓', 'success');
  };

  const toggleLecturesEnded = () => {
    if (!isSuperAdmin) return;
    const nextVal = !lecturesEnded;
    updateState((prev) => ({
      ...prev,
      config: { ...prev.config, lecturesEnded: nextVal }
    }), { immediate: true });
    broadcastLiveSignal('config_patch', { lecturesEnded: nextVal });
    showToast(nextVal ? '📌 تم تفعيل وضع انتهاء المحاضرات (فترة الامتحانات) في الجدول الموحد ✓' : '🏫 تم إعادة عرض جدول المحاضرات والسكاشن الأسبوعي ✓', 'success');
  };

  const studentAccounts = Object.values(state.users || {})
    .filter((u) => u && u.role === 'student')
    .sort((a, b) => (a.fullName || '').localeCompare(b.fullName || '', 'ar'));

  const filteredStudyStudents = studentAccounts.filter((u) => {
    const q = khStudySearch.trim().toLowerCase();
    if (!q) return true;
    return (u.fullName || '').toLowerCase().includes(q)
      || (u.username || '').toLowerCase().includes(q)
      || (u.studentId || '').toLowerCase().includes(q);
  });

  const saveKhStudyAccount = () => {
    if (!isSuperAdmin) return;
    const cleanKey = khStudyKey || '';
    const linkedStudent = cleanKey ? state.users?.[cleanKey] : null;
    updateState((prev) => ({
      ...prev,
      config: { ...prev.config, khPersonalStudyUserKey: cleanKey },
      auditLogs: [{ id: Date.now(), actor: 'KH', action: linkedStudent ? `ربط حساب المذاكرة الشخصي: ${linkedStudent.fullName}` : 'إلغاء ربط حساب المذاكرة الشخصي', createdAt: new Date().toISOString() }, ...(prev.auditLogs || [])].slice(0, 60)
    }), { immediate: true });
    broadcastLiveSignal('config_patch', { khPersonalStudyUserKey: cleanKey });
    showToast(linkedStudent ? `تم ربط حساب المذاكرة الشخصي لـ KH بحساب «${linkedStudent.fullName}» ✓` : 'تم إلغاء ربط حساب المذاكرة الشخصي ✓', 'success');
  };

  const saveSettings = (e) => {
    e.preventDefault();
    const pName = platformName.trim() || 'KH EXAM';
    updateState((prev) => ({
      ...prev,
      config: {
        ...prev.config,
        platformName: pName,
        urgentBanner: urgentBanner.trim(),
        whatsappGroupUrl: waGroup.trim(),
        whatsappAdminUrl: waAdmin.trim(),
        texts: {
          platformName: pName,
          platformSubtitle: platformSubtitle.trim() || DEFAULT_TEXTS.platformSubtitle,
          studentWelcomeSub: studentWelcomeSub.trim() || DEFAULT_TEXTS.studentWelcomeSub,
          footerBrand: footerBrand.trim() || DEFAULT_TEXTS.footerBrand,
          footerCopyright: footerCopyright.trim() || DEFAULT_TEXTS.footerCopyright,
          privacyNotice: privacyNotice.trim() || DEFAULT_TEXTS.privacyNotice,
          regClosedMsg: regClosedMsg.trim() || DEFAULT_TEXTS.regClosedMsg,
          noExamsMsg: noExamsMsg.trim() || DEFAULT_TEXTS.noExamsMsg
        }
      },
      auditLogs: [{ id: Date.now(), actor: 'KH', action: 'تحديث نصوص وهوية المنصة والروابط', createdAt: new Date().toISOString() }, ...(prev.auditLogs || [])].slice(0, 60)
    }));
    broadcastLiveSignal('config_patch', {
      platformName: pName,
      urgentBanner: urgentBanner.trim(),
      whatsappGroupUrl: waGroup.trim(),
      whatsappAdminUrl: waAdmin.trim(),
      texts: {
        platformName: pName,
        platformSubtitle: platformSubtitle.trim() || DEFAULT_TEXTS.platformSubtitle,
        studentWelcomeSub: studentWelcomeSub.trim() || DEFAULT_TEXTS.studentWelcomeSub,
        footerBrand: footerBrand.trim() || DEFAULT_TEXTS.footerBrand,
        footerCopyright: footerCopyright.trim() || DEFAULT_TEXTS.footerCopyright,
        privacyNotice: privacyNotice.trim() || DEFAULT_TEXTS.privacyNotice,
        regClosedMsg: regClosedMsg.trim() || DEFAULT_TEXTS.regClosedMsg,
        noExamsMsg: noExamsMsg.trim() || DEFAULT_TEXTS.noExamsMsg
      }
    });
    showToast('تم حفظ نصوص وهوية المنصة وروابط واتساب ومزامنتها لحظياً ✓', 'success');
  };

  const restoreDefaultTexts = () => {
    setPlatformName(DEFAULT_TEXTS.platformName);
    setPlatformSubtitle(DEFAULT_TEXTS.platformSubtitle);
    setStudentWelcomeSub(DEFAULT_TEXTS.studentWelcomeSub);
    setFooterBrand(DEFAULT_TEXTS.footerBrand);
    setFooterCopyright(DEFAULT_TEXTS.footerCopyright);
    setPrivacyNotice(DEFAULT_TEXTS.privacyNotice);
    setRegClosedMsg(DEFAULT_TEXTS.regClosedMsg);
    setNoExamsMsg(DEFAULT_TEXTS.noExamsMsg);
    showToast('تمت استعادة النصوص الافتراضية — اضغط «حفظ النصوص» للتطبيق', 'info');
  };

  const [autoBackupDate, setAutoBackupDate] = useState('');

  // Passive automatic daily safety snapshot in IndexedDB (zero localStorage quota impact, zero cloud impact)
  useEffect(() => {
    if (!isSuperAdmin || !state?.config) return;
    let alive = true;
    (async () => {
      try {
        const today = new Date().toISOString().slice(0, 10);
        const cur = await idbGet('auto_backup_latest');
        if (!cur || (cur.savedAt || '').slice(0, 10) !== today) {
          const snap = { savedAt: new Date().toISOString(), data: state };
          await idbSet('auto_backup_latest', snap);
          if (alive) setAutoBackupDate(snap.savedAt);
        } else if (alive) {
          setAutoBackupDate(cur.savedAt || '');
        }
      } catch {}
    })();
    return () => { alive = false; };
  }, [isSuperAdmin]);

  const restoreAutoBackup = async () => {
    try {
      const snap = await idbGet('auto_backup_latest');
      if (!snap?.data?.config) return showToast('لا توجد نسخة تلقائية محفوظة بعد', 'warning');
      updateState(() => snap.data, { immediate: true, fullRestore: true });
      showToast('تمت استعادة آخر نسخة احتياطية تلقائية بنجاح ✓', 'success');
    } catch {
      showToast('تعذر قراءة النسخة التلقائية', 'error');
    }
  };

  const exportFullBackup = async () => {
    showToast('⏳ جاري سحب أحدث نسخة مباشرة من قاعدة البيانات (Supabase)...', 'info');
    const liveServerState = (typeof syncNow === 'function' ? await syncNow(true, { forceExams: true }) : null) || state;
    const blob = new Blob([JSON.stringify(liveServerState, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `kh_exam_backup_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('تم تحميل النسخة الاحتياطية الكاملة مباشرة من السيرفر (JSON) ✓', 'success');
  };

  const importFullBackup = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || ''));
        if (!parsed.config || !parsed.subjects) throw new Error('Invalid backup');
        updateState(() => parsed, { immediate: true, fullRestore: true });
        showToast('تم استعادة النسخة الاحتياطية بالكامل بنجاح ✓', 'success');
      } catch {
        showToast('ملف النسخة الاحتياطية غير صالح', 'error');
      }
    };
    reader.readAsText(file, 'utf-8');
  };

  return (
    <div className="space-y-6">
      {/* V5.8: KH Personal Study Student Account Link (Super Admin Only) */}
      {isSuperAdmin && (
        <div className="glass-card rounded-3xl p-5 border border-violet-500/40 bg-violet-500/5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-black text-base text-violet-300">🔒 حساب المذاكرة الشخصي لـ KH (للامتحانات الخاصة السرية)</h2>
              <p className="text-[11px] font-bold text-slate-400 mt-0.5">
                أي امتحان تعلّمه كـ <strong>«خاص بحسابي الشخصي فقط»</strong> وتنشره هيظهر للحساب ده بس (ومخفي تماماً عن باقي الطلاب والأدمن الفرعيين، ولا يُحتسب في نقاط المراكز).
              </p>
            </div>
            {state.config?.khPersonalStudyUserKey && state.users?.[state.config.khPersonalStudyUserKey] ? (
              <span className="px-3 py-1 rounded-xl bg-emerald-500/15 text-emerald-400 border border-emerald-500/35 text-xs font-black">
                ✓ مربوط بحساب: {state.users[state.config.khPersonalStudyUserKey].fullName}
              </span>
            ) : (
              <span className="px-3 py-1 rounded-xl bg-amber-500/15 text-kh-gold border border-amber-500/35 text-xs font-black">
                ● غير مربوط بعد
              </span>
            )}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <input
              value={khStudySearch}
              onChange={(e) => setKhStudySearch(e.target.value)}
              placeholder="🔍 ابحث بالاسم أو اليوزر أو الكود..."
              className="px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-slate-200 dark:border-[#243d46] text-xs font-bold"
            />
            <select
              value={khStudyKey}
              onChange={(e) => setKhStudyKey(e.target.value)}
              className="sm:col-span-2 px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-violet-500/40 text-xs font-bold"
            >
              <option value="">— بدون ربط (إلغاء الربط) —</option>
              {filteredStudyStudents.map((u) => (
                <option key={u.userKey} value={u.userKey}>
                  👤 {u.fullName} (@{u.username}{u.studentId ? ` — ${u.studentId}` : ''})
                </option>
              ))}
            </select>
          </div>
          <button type="button" onClick={saveKhStudyAccount} className="px-5 py-2 rounded-xl bg-violet-500 hover:bg-violet-600 text-white text-xs font-black transition">
            حفظ حساب المذاكرة الشخصي ✓
          </button>
        </div>
      )}

      {/* V6.0: QA Sandbox Accounts + Unified Schedule Phase Switch (Super Admin Only) */}
      {isSuperAdmin && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="glass-card rounded-3xl p-5 border border-emerald-500/35 bg-emerald-500/5 space-y-3">
            <div className="font-black text-sm text-emerald-400">🧪 حسابات التجربة المعزولة (QA Sandbox)</div>
            <p className="text-[11px] font-bold text-slate-400">
              اختر 2–3 حسابات تجريبية: تتجاوز وضع الصيانة تلقائياً، ومعزولة 100% عن لوحة المراكز (`Top 10`) والإحصائيات وأصعب الأسئلة.
            </p>
            <input value={qaSearch} onChange={(e) => setQaSearch(e.target.value)} placeholder="🔍 ابحث عن حساب لإضافته أو إزالته..." className="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-slate-200 dark:border-[#243d46] text-xs font-bold" />
            <div className="max-h-36 overflow-y-auto custom-scroll space-y-1">
              {Object.values(state.users || {})
                .filter((u) => u && u.role !== 'super_admin' && (!qaSearch.trim() || (u.fullName || '').toLowerCase().includes(qaSearch.trim().toLowerCase()) || (u.username || '').toLowerCase().includes(qaSearch.trim().toLowerCase())))
                .slice(0, 20)
                .map((u) => {
                  const picked = qaSandboxUsers.map((k) => String(k).toLowerCase()).includes(String(u.userKey).toLowerCase());
                  return (
                    <button key={u.userKey} type="button" onClick={() => toggleQaSandboxUser(u.userKey)} className={`w-full text-right px-3 py-1.5 rounded-xl text-xs font-bold flex items-center justify-between border ${picked ? 'bg-emerald-500/20 border-emerald-500/45 text-emerald-300' : 'bg-slate-50 dark:bg-[#0d181c] border-transparent text-slate-300'}`}>
                      <span>{u.fullName} (@{u.username})</span>
                      <span>{picked ? '🧪 تجريبي ✓' : '+ إضافة'}</span>
                    </button>
                  );
                })}
            </div>
          </div>

          <div className="glass-card rounded-3xl p-5 border border-amber-500/35 bg-amber-500/5 flex flex-col justify-between gap-3">
            <div className="space-y-1.5">
              <div className="font-black text-sm text-kh-gold">📌 مرحلة الجدول الموحد للطلاب (المحاضرات ⇄ الامتحانات)</div>
              <p className="text-[11px] font-bold text-slate-400">
                عند انتهاء المحاضرات وبداية امتحانات العملي/الفاينل/التخلفات، فعّل هذا الزر ليظهر شريط «انتهت المحاضرات» وتُعرض مواعيد الامتحانات والتخلفات مباشرة في الجدول الموحد.
              </p>
            </div>
            <button type="button" onClick={toggleLecturesEnded} className={`w-full py-2.5 rounded-xl text-xs font-black transition ${lecturesEnded ? 'bg-amber-500 text-[#0c171b]' : 'bg-slate-200 dark:bg-[#192d35] text-slate-200'}`}>
              {lecturesEnded ? '📌 الحالة الحالية: انتهت المحاضرات (فترة الامتحانات)' : '🏫 الحالة الحالية: المحاضرات شغالة (انقر لإنهائها)'}
            </button>
          </div>
        </div>
      )}

      {/* Platform Identity, Texts, WhatsApp & Urgent Banner */}
      <form onSubmit={saveSettings} className="glass-card rounded-3xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-black text-base flex items-center gap-2"><SlidersHorizontal className="w-5 h-5 text-kh-accent" /><span>تعديل نصوص وهوية المنصة والروابط</span></h2>
          <button type="button" onClick={restoreDefaultTexts} className="px-3 py-1.5 rounded-xl bg-slate-200 dark:bg-[#192d35] text-[11px] font-black inline-flex items-center gap-1">
            <RotateCcw className="w-3.5 h-3.5" /><span>استعادة النصوص الافتراضية</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div className="sm:col-span-2">
            <label className="block text-[11px] font-black text-kh-gold mb-1">📢 شريط الإعلان العاجل (يظهر أعلى المنصة لجميع الطلاب — اتركه فارغاً لإخفائه)</label>
            <input value={urgentBanner} onChange={(e) => setUrgentBanner(e.target.value)} placeholder="مثلاً: تنبيه هام — امتحان الميدتيرم يوم الأحد الساعة 10 ص" className="w-full px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-amber-500/40 text-xs font-bold" />
          </div>
          <div>
            <label className="block text-[11px] font-black text-emerald-400 mb-1">رابط جروب الواتساب الرسمي للمنصة</label>
            <input value={waGroup} onChange={(e) => setWaGroup(e.target.value)} dir="ltr" placeholder="https://chat.whatsapp.com/..." className="w-full px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-slate-200 dark:border-[#243d46] text-xs font-latin" />
          </div>
          <div>
            <label className="block text-[11px] font-black text-kh-accent mb-1">رابط الواتساب المباشر للتواصل مع الأدمن</label>
            <input value={waAdmin} onChange={(e) => setWaAdmin(e.target.value)} dir="ltr" placeholder="https://wa.me/201xxxxxxxxx" className="w-full px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-slate-200 dark:border-[#243d46] text-xs font-latin" />
          </div>
          <div>
            <label className="block text-[11px] font-black text-slate-400 mb-1">اسم المنصة</label>
            <input value={platformName} onChange={(e) => setPlatformName(e.target.value)} className="w-full px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-slate-200 dark:border-[#243d46] text-xs font-bold" />
          </div>
          <div>
            <label className="block text-[11px] font-black text-slate-400 mb-1">النص أسفل الاسم (الافتراضي: KH By Khairy)</label>
            <input value={platformSubtitle} onChange={(e) => setPlatformSubtitle(e.target.value)} className="w-full px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-slate-200 dark:border-[#243d46] text-xs font-bold" />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-[11px] font-black text-slate-400 mb-1">رسالة الترحيب للطلاب</label>
            <input value={studentWelcomeSub} onChange={(e) => setStudentWelcomeSub(e.target.value)} className="w-full px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-slate-200 dark:border-[#243d46] text-xs font-bold" />
          </div>
          <div>
            <label className="block text-[11px] font-black text-slate-400 mb-1">النص الأيمن في الفوتر</label>
            <input value={footerBrand} onChange={(e) => setFooterBrand(e.target.value)} className="w-full px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-slate-200 dark:border-[#243d46] text-xs font-bold" />
          </div>
          <div>
            <label className="block text-[11px] font-black text-slate-400 mb-1">حقوق الملكية في الفوتر</label>
            <input value={footerCopyright} onChange={(e) => setFooterCopyright(e.target.value)} className="w-full px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-slate-200 dark:border-[#243d46] text-xs font-bold" />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-[11px] font-black text-slate-400 mb-1">نص الأمان أسفل شاشة الدخول</label>
            <input value={privacyNotice} onChange={(e) => setPrivacyNotice(e.target.value)} className="w-full px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-slate-200 dark:border-[#243d46] text-xs font-bold" />
          </div>
          <div>
            <label className="block text-[11px] font-black text-slate-400 mb-1">رسالة إغلاق التسجيل</label>
            <input value={regClosedMsg} onChange={(e) => setRegClosedMsg(e.target.value)} className="w-full px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-slate-200 dark:border-[#243d46] text-xs font-bold" />
          </div>
          <div>
            <label className="block text-[11px] font-black text-slate-400 mb-1">رسالة عدم وجود امتحانات</label>
            <input value={noExamsMsg} onChange={(e) => setNoExamsMsg(e.target.value)} className="w-full px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-slate-200 dark:border-[#243d46] text-xs font-bold" />
          </div>
        </div>
        <button type="submit" className="px-6 py-2.5 rounded-xl bg-kh-accent text-[#0c171b] text-xs font-black">حفظ النصوص والإعدادات ✓</button>
      </form>



      {/* Audit Log */}
      <div className="glass-card rounded-3xl p-5 space-y-3">
        <h3 className="font-black text-sm flex items-center gap-2"><ShieldAlert className="w-4 h-4 text-kh-gold" /><span>سجل تدقيق حركات الأدمن (Audit Log)</span></h3>
        {!(state.auditLogs || []).length ? (
          <div className="text-xs font-bold text-slate-400 text-center py-4">لا توجد حركات مسجلة في السجل بعد.</div>
        ) : (
          <div className="space-y-1.5 max-h-56 overflow-y-auto custom-scroll">
            {(state.auditLogs || []).map((log, i) => (
              <div key={log.id || i} className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#0d181c] text-xs font-bold flex justify-between gap-2">
                <span><strong>{log.actor || 'KH'}</strong> — {log.action} {log.details ? `(${log.details})` : ''}</span>
                <span className="text-[10px] text-slate-400 shrink-0">{formatArabicDate(log.createdAt)}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
