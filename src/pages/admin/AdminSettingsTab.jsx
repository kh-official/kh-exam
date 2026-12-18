import { broadcastLiveSignal } from '../../services/dataService';
import React, { useState, useEffect } from 'react';
import { SlidersHorizontal, Download, Upload, ShieldAlert, RotateCcw } from 'lucide-react';
import { useApp } from '../../context/AppContext';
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
  const { state, updateState, isSuperAdmin, showToast } = useApp();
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

  const [autoBackupDate, setAutoBackupDate] = useState(() => {
    try { return JSON.parse(localStorage.getItem('kh_exam_auto_backup_latest') || 'null')?.savedAt || ''; } catch { return ''; }
  });

  // Passive automatic daily safety snapshot in browser storage (zero cloud impact)
  useEffect(() => {
    if (!isSuperAdmin || !state?.config) return;
    try {
      const today = new Date().toISOString().slice(0, 10);
      const cur = JSON.parse(localStorage.getItem('kh_exam_auto_backup_latest') || 'null');
      if (!cur || (cur.savedAt || '').slice(0, 10) !== today) {
        const snap = { savedAt: new Date().toISOString(), data: state };
        localStorage.setItem('kh_exam_auto_backup_latest', JSON.stringify(snap));
        setAutoBackupDate(snap.savedAt);
      }
    } catch {}
  }, [isSuperAdmin]);

  const restoreAutoBackup = () => {
    try {
      const snap = JSON.parse(localStorage.getItem('kh_exam_auto_backup_latest') || 'null');
      if (!snap?.data?.config) return showToast('لا توجد نسخة تلقائية محفوظة بعد', 'warning');
      updateState(() => snap.data, { immediate: true });
      showToast('تمت استعادة آخر نسخة احتياطية تلقائية بنجاح ✓', 'success');
    } catch {
      showToast('تعذر قراءة النسخة التلقائية', 'error');
    }
  };

  const exportFullBackup = () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `kh_exam_backup_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('تم تحميل النسخة الاحتياطية الكاملة (JSON) ✓', 'success');
  };

  const importFullBackup = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || ''));
        if (!parsed.config || !parsed.subjects) throw new Error('Invalid backup');
        updateState(() => parsed);
        showToast('تم استعادة النسخة الاحتياطية بالكامل بنجاح ✓', 'success');
      } catch {
        showToast('ملف النسخة الاحتياطية غير صالح', 'error');
      }
    };
    reader.readAsText(file, 'utf-8');
  };

  return (
    <div className="space-y-6">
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

      {/* Full JSON Backup & Restore */}
      <div className="glass-card rounded-3xl p-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-black text-sm">💾 النسخ الاحتياطي والاستعادة الكاملة (JSON)</h3>
          <p className="text-xs font-bold text-slate-400">احتفظ بنسخة كاملة من كل المواد والامتحانات والطلاب — ويتم حفظ نسخة أمان تلقائية يومياً{autoBackupDate ? ` (آخر نسخة تلقائية: ${formatArabicDate(autoBackupDate)})` : ""}.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={exportFullBackup} className="px-4 py-2.5 rounded-xl bg-kh-accent text-[#0c171b] text-xs font-black inline-flex items-center gap-1.5">
            <Download className="w-4 h-4" /><span>تحميل نسخة احتياطية</span>
          </button>
          <label className="px-4 py-2.5 rounded-xl bg-amber-500/15 text-kh-gold text-xs font-black cursor-pointer inline-flex items-center gap-1.5">
            <Upload className="w-4 h-4" /><span>استعادة من ملف JSON</span>
            <input type="file" accept=".json,application/json" onChange={importFullBackup} className="hidden" />
          </label>
          {autoBackupDate && <button type="button" onClick={restoreAutoBackup} className="px-4 py-2.5 rounded-xl bg-emerald-500/15 text-emerald-400 border border-emerald-500/35 text-xs font-black">استعادة آخر نسخة تلقائية ↻</button>}
        </div>
      </div>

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
