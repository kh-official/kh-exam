import { broadcastLiveSignal } from '../../services/dataService';
import React, { useState } from 'react';
import { Trash2, Eye, Clock, Copy, Pencil, ListChecks, Trophy, Plus } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import Modal from '../../components/common/Modal';
import { isExamLiveBySchedule, maskFirstNameOnly } from '../../utils/formatters';
import { getAttemptTime, getEgyptianGrade } from '../../utils/grading';
import { uid } from '../../utils/crypto';

export default function AdminExamsTab() {
  const { state, updateState, currentUser, currentUserKey, isSuperAdmin, activeTerm, activeTermSubjects, addNotification, showToast, startExam } = useApp();
  const [showScheduledPanel, setShowScheduledPanel] = useState(false);
  const allowedSubIds = !isSuperAdmin && (currentUser?.allowedSubjects || []).length > 0 ? new Set(currentUser.allowedSubjects) : null;
  const scopedSubjects = allowedSubIds ? activeTermSubjects.filter((s) => allowedSubIds.has(s.id)) : activeTermSubjects;
  const canPublish = isSuperAdmin || Boolean(currentUser?.permissions?.publish_exams);
  const [selectedSubId, setSelectedSubId] = useState(null);
  const [chapFilter, setChapFilter] = useState('all');

  // Dynamic Schedule Modal
  const [schedExam, setSchedExam] = useState(null);
  const [schedDate, setSchedDate] = useState('');
  const [schedTime, setSchedTime] = useState('20:00');

  // Edit Exam Metadata Modal
  const [editEx, setEditEx] = useState(null);

  // Full Questions Editor Modal
  const [qsExam, setQsExam] = useState(null);
  const [newQText, setNewQText] = useState('');
  const [newQOpts, setNewQOpts] = useState(['', '', '', '']);
  const [newQCorrect, setNewQCorrect] = useState(0);
  const [newQTopic, setNewQTopic] = useState('عام');
  const [newQExp, setNewQExp] = useState('');

  // Per-Exam Top 10 Modal
  const [top10Exam, setTop10Exam] = useState(null);

  const termExams = (state.exams || []).filter((e) => e.termId === activeTerm?.id && (!allowedSubIds || allowedSubIds.has(e.subjectId)));
  const scheduledExams = termExams.filter((e) => !e.published && e.publishAt).sort((a, b) => (a.publishAt || '').localeCompare(b.publishAt || ''));

  const hideAllTermContent = async () => {
    if (!isSuperAdmin) return;
    broadcastLiveSignal('content_vis', { kind: 'hide_all_term', termId: activeTerm?.id });
    updateState((prev) => ({
      ...prev,
      exams: (prev.exams || []).map((e) => (e.termId === activeTerm?.id ? { ...e, published: false, publishAt: '', scheduledNotifSent: false } : e)),
      lessons: (prev.lessons || []).map((l) => (l.termId === activeTerm?.id ? { ...l, published: false, updatedAt: new Date().toISOString() } : l))
    }), { immediate: true });
    showToast('🔒 تم إخفاء جميع شروحات وامتحانات الترم عن الطلاب (محفوظة بالكامل عندك في الإدارة) ✓', 'success');
  };

  const canSubPublishExam = (ex) => isSuperAdmin || Boolean(ex.allowSubAdminPublish) || (ex.createdBy === currentUserKey && Boolean(currentUser?.permissions?.publish_exams));

  const toggleSubAdminAllowExam = (ex) => {
    if (!isSuperAdmin) return;
    const nextAllow = !ex.allowSubAdminPublish;
    const updatedEx = { ...ex, allowSubAdminPublish: nextAllow, updatedAt: new Date().toISOString() };
    updateState((prev) => ({
      ...prev,
      exams: prev.exams.map((e) => (e.id === ex.id ? updatedEx : e))
    }), { immediate: true });
    broadcastLiveSignal('content_crud', { action: 'upsert_exam', item: updatedEx });
    showToast(nextAllow ? 'تم السماح للأدمن الفرعي بنشر/إخفاء هذا الامتحان لحظياً 🔓' : 'تم قفل النشر على الإدارة الرئيسية (KH) فقط 🔒', 'info');
  };

  const togglePublish = (ex) => {
    if (!canSubPublishExam(ex)) {
      return showToast('🔒 هذا الامتحان خاص بالإدارة الرئيسية — غير مسموح لك بنشره أو إخفائه', 'warning');
    }
    const nextPub = !ex.published;
    updateState((prev) => ({
      ...prev,
      exams: prev.exams.map((e) => (e.id === ex.id ? { ...e, published: nextPub, publishAt: '', scheduledNotifSent: false, updatedAt: new Date().toISOString() } : e)),
      notifications: nextPub ? prev.notifications : (prev.notifications || []).filter((n) => n.examId !== ex.id)
    }), { immediate: true });
    broadcastLiveSignal('content_vis', { kind: 'exam', id: ex.id, published: nextPub });
    if (!nextPub) broadcastLiveSignal('state_rev', { rev: Date.now() });
    if (nextPub) {
      const subName = state.subjects.find((s) => s.id === ex.subjectId)?.name || '';
      addNotification({ title: `📝 امتحان جديد — ${subName}`, message: `تم نشر «${ex.title}» — اضغط للبدء الآن!`, examId: ex.id });
      showToast('تم نشر الامتحان وإرسال إشعار للطلاب ✓', 'success');
    } else {
      showToast('تم إخفاء الامتحان وإزالة إشعاره عن الطلاب 🔒', 'info');
    }
  };

  const openScheduleModal = (ex) => {
    setSchedExam(ex);
    if (ex.publishAt && ex.publishAt.includes('T')) {
      const [d, t] = ex.publishAt.split('T');
      setSchedDate(d); setSchedTime(t.slice(0, 5));
    } else {
      setSchedDate(new Date().toISOString().slice(0, 10)); setSchedTime('20:00');
    }
  };

  const saveSchedule = (e) => {
    e.preventDefault();
    if (!schedExam || !schedDate) return;
    const iso = `${schedDate}T${schedTime || '20:00'}`;
    updateState((prev) => ({
      ...prev,
      exams: prev.exams.map((ex) => (ex.id === schedExam.id ? { ...ex, published: false, publishAt: iso } : ex))
    }), { immediate: true });
    setSchedExam(null);
    showToast(`تم ضبط النشر التلقائي الدائم يوم ${schedDate} الساعة ${schedTime} ✓`, 'success');
  };

  const saveEditExam = (e) => {
    e.preventDefault();
    if (!editEx) return;
    const dupEx = (state.exams || []).some((ex) => ex.subjectId === editEx.subjectId && (ex.title || '').trim().toLowerCase() === (editEx.title || '').trim().toLowerCase() && ex.id !== editEx.id);
    if (dupEx) return showToast('⛔ يوجد امتحان بنفس هذا الاسم في هذه المادة بالفعل — اختر اسماً مختلفاً', 'error');
    updateState((prev) => ({
      ...prev,
      exams: prev.exams.map((ex) => (ex.id === editEx.id ? { ...ex, title: editEx.title, code: editEx.code, durationMin: Number(editEx.durationMin) || 20, maxAttempts: Number(editEx.maxAttempts) || 0, category: editEx.category } : ex))
    }), { immediate: true });
    const patchedEx = { ...editEx, durationMin: Number(editEx.durationMin) || 20, maxAttempts: Number(editEx.maxAttempts) || 0 };
    broadcastLiveSignal('content_crud', { action: 'upsert_exam', item: patchedEx });
    setEditEx(null);
    showToast('تم حفظ تعديلات الامتحان ومزامنتها لحظياً ✓', 'success');
  };

  const addQuestionToExam = (e) => {
    e.preventDefault();
    if (!qsExam || !newQText.trim()) return;
    const cleanOpts = newQOpts.map((o) => o.trim()).filter(Boolean);
    if (cleanOpts.length < 2) return showToast('أدخل اختيارين على الأقل', 'warning');
    const qObj = {
      id: (qsExam.questions?.length || 0) + 1,
      q: newQText.trim(),
      options: cleanOpts,
      correct: Math.min(Number(newQCorrect) || 0, cleanOpts.length - 1),
      topic: newQTopic.trim() || 'عام',
      explanation: newQExp.trim()
    };
    const updatedQs = [...(qsExam.questions || []), qObj];
    updateState((prev) => ({
      ...prev,
      exams: prev.exams.map((ex) => (ex.id === qsExam.id ? { ...ex, questions: updatedQs } : ex))
    }), { immediate: true });
    const nextQsEx = { ...qsExam, questions: updatedQs };
    setQsExam(nextQsEx);
    broadcastLiveSignal('content_crud', { action: 'upsert_exam', item: nextQsEx });
    setNewQText(''); setNewQOpts(['', '', '', '']); setNewQCorrect(0); setNewQExp('');
    showToast('تمت إضافة السؤال ومزامنته لحظياً ✓', 'success');
  };

  const deleteQuestionFromExam = (qIndex) => {
    if (!qsExam) return;
    const updatedQs = (qsExam.questions || []).filter((_, i) => i !== qIndex);
    updateState((prev) => ({
      ...prev,
      exams: prev.exams.map((ex) => (ex.id === qsExam.id ? { ...ex, questions: updatedQs } : ex))
    }), { immediate: true });
    const nextQsEx = { ...qsExam, questions: updatedQs };
    setQsExam(nextQsEx);
    broadcastLiveSignal('content_crud', { action: 'upsert_exam', item: nextQsEx });
    showToast('تم حذف السؤال ومزامنته لحظياً', 'info');
  };

  const duplicateExam = (ex) => {
    const copy = { ...JSON.parse(JSON.stringify(ex)), id: uid('ex'), title: `${ex.title} (نسخة)`, published: false, publishAt: '', createdAt: new Date().toISOString() };
    updateState((prev) => ({ ...prev, exams: [copy, ...(prev.exams || [])] }), { immediate: true });
    broadcastLiveSignal('content_crud', { action: 'upsert_exam', item: copy });
    showToast('تم نسخ الامتحان كمسودة بنجاح ✓', 'success');
  };

  const getTop10ForExam = (examId) => {
    const firstByUser = {};
    (state.attempts || []).filter((a) => a.examId === examId).forEach((a) => {
      const u = state.users[a.userKey];
      if (u && (u.role === 'super_admin' || u.role === 'sub_admin')) return;
      if (!firstByUser[a.userKey] || getAttemptTime(a) <= getAttemptTime(firstByUser[a.userKey])) {
        firstByUser[a.userKey] = a;
      }
    });
    return Object.values(firstByUser).sort((a, b) => b.pct - a.pct || (a.durationSec || 9999) - (b.durationSec || 9999)).slice(0, 10);
  };

  if (!selectedSubId) {
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
        {scopedSubjects.map((sub) => {
          const subEx = termExams.filter((e) => e.subjectId === sub.id);
          const chCnt = subEx.filter((e) => e.category === 'chapter').length;
          const compCnt = subEx.filter((e) => e.category === 'exam').length;
          return (
            <div key={sub.id} className="glass-card rounded-3xl p-5 flex flex-col justify-between gap-4 hover:border-kh-accent/60 transition">
              <div className="space-y-2">
                <h3 className="font-black text-base">{sub.name}</h3>
                <div className="text-[11px] font-bold text-slate-400">{(sub.chapters || []).length} فصول • {subEx.length} امتحان إجمالي</div>
                <div className="flex flex-wrap gap-1.5">
                  <span className="px-2 py-0.5 rounded-lg bg-kh-accent/15 text-kh-accent text-[10px] font-black">فصول: {chCnt}</span>
                  <span className="px-2 py-0.5 rounded-lg bg-amber-500/15 text-kh-gold text-[10px] font-black">شامل/فاينل: {compCnt}</span>
                </div>
              </div>
              <button type="button" onClick={() => { setSelectedSubId(sub.id); setChapFilter('all'); }} className="w-full py-2.5 rounded-xl bg-kh-accent text-[#0c171b] text-xs font-black">
                إدارة امتحانات المادة ←
              </button>
            </div>
          );
        })}
      </div>
    );
  }

  const sub = scopedSubjects.find((s) => s.id === selectedSubId);
  const subExams = termExams.filter((e) => e.subjectId === selectedSubId);
  const compExams = subExams.filter((e) => e.category === 'exam');
  const chapExams = subExams.filter((e) => e.category === 'chapter');
  const shown = chapFilter === 'all' ? subExams : chapFilter === '__comp__' ? compExams : chapExams.filter((e) => (e.chapters || []).includes(chapFilter));

  return (
    <div className="space-y-4">
      <div className="glass-card rounded-2xl p-3.5 flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setShowScheduledPanel((v) => !v)}
          className={`px-3.5 py-2 rounded-xl text-xs font-black inline-flex items-center gap-1.5 transition ${showScheduledPanel ? 'bg-kh-gold text-[#0c171b]' : 'bg-amber-500/15 text-kh-gold border border-amber-500/35'}`}
        >
          <Clock className="w-4 h-4" />
          <span>⏰ الامتحانات المجدولة ({scheduledExams.length})</span>
        </button>
        {isSuperAdmin && (
          <button
            type="button"
            onClick={hideAllTermContent}
            className="px-3.5 py-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-400 border border-rose-500/35 text-xs font-black transition"
          >
            🔒 إخفاء كل شروحات وامتحانات الترم
          </button>
        )}
      </div>

      {showScheduledPanel && (
        <div className="glass-card rounded-2xl p-4 border border-amber-500/40 space-y-2.5 animate-fade">
          <div className="flex items-center justify-between">
            <div className="font-black text-sm text-kh-gold">⏰ قائمة الامتحانات المجدولة للنشر التلقائي ({scheduledExams.length})</div>
            <button type="button" onClick={() => setShowScheduledPanel(false)} className="text-xs font-black text-slate-400 hover:text-white">إغلاق ✕</button>
          </div>
          {!scheduledExams.length ? (
            <div className="text-xs font-bold text-slate-400 text-center py-4">لا توجد امتحانات مجدولة حالياً في هذا الترم.</div>
          ) : (
            <div className="space-y-2">
              {scheduledExams.map((ex) => {
                const subName = state.subjects.find((s) => s.id === ex.subjectId)?.name || '';
                return (
                  <div key={ex.id} className="p-3 rounded-xl bg-slate-50 dark:bg-[#0d181c] border border-amber-500/30 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div>
                      <div className="font-black">{ex.title} <span className="text-[10px] text-slate-400">({subName})</span></div>
                      <div className="text-[11px] font-bold text-kh-gold font-latin mt-0.5">⏰ موعد النشر: {ex.publishAt.replace('T', ' — ')} • {(ex.questions || []).length} سؤال</div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {canPublish && <button type="button" onClick={() => togglePublish(ex)} className="px-2.5 py-1.5 rounded-lg bg-emerald-500/20 text-emerald-400 font-black">نشر الآن</button>}
                      <button type="button" onClick={() => openScheduleModal(ex)} className="px-2.5 py-1.5 rounded-lg bg-amber-500/20 text-kh-gold font-black">تعديل الموعد</button>
                      <button type="button" onClick={() => updateState((p) => ({ ...p, exams: p.exams.map((x) => (x.id === ex.id ? { ...x, publishAt: '', scheduledNotifSent: false } : x)) }), { immediate: true })} className="px-2.5 py-1.5 rounded-lg bg-rose-500/15 text-rose-400 font-black">إلغاء الجدولة</button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
      <div className="flex items-center gap-2.5">
        <button type="button" onClick={() => setSelectedSubId(null)} className="px-3 py-2 rounded-xl glass-card text-xs font-black">→ كل المواد</button>
        <div className="font-black text-base">{sub?.name}</div>
      </div>

      <div className="flex items-center gap-2 overflow-x-auto pb-1 custom-scroll">
        <button type="button" onClick={() => setChapFilter('all')} className={`shrink-0 px-3.5 py-2 rounded-xl text-xs font-black ${chapFilter === 'all' ? 'bg-kh-accent text-[#0c171b]' : 'glass-card text-slate-400'}`}>الكل ({subExams.length})</button>
        <button type="button" onClick={() => setChapFilter('__comp__')} className={`shrink-0 px-3.5 py-2 rounded-xl text-xs font-black ${chapFilter === '__comp__' ? 'bg-kh-gold text-[#0c171b]' : 'glass-card text-kh-gold'}`}>🏆 الشاملة / فاينل ({compExams.length})</button>
        {(sub?.chapters || []).map((ch) => (
          <button key={ch.id} type="button" onClick={() => setChapFilter(ch.id)} className={`shrink-0 px-3.5 py-2 rounded-xl text-xs font-black ${chapFilter === ch.id ? 'bg-kh-accent text-[#0c171b]' : 'glass-card text-slate-400'}`}>
            {ch.name} ({chapExams.filter((e) => (e.chapters || []).includes(ch.id)).length})
          </button>
        ))}
      </div>

      <div className="space-y-2.5">
        {shown.map((ex) => {
          const live = isExamLiveBySchedule(ex);
          return (
            <div key={ex.id} className="glass-card rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className={`px-2 py-0.5 rounded-lg text-[10px] font-black ${live ? 'bg-emerald-500/15 text-emerald-400' : 'bg-amber-500/15 text-kh-gold'}`}>
                    {ex.published ? '✓ منشور' : ex.publishAt ? `⏰ مجدول: ${ex.publishAt.replace('T', ' ')}` : '● مخفي'}
                  </span>
                  <span className="px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-[#0d181c] text-[10px] font-black">{ex.category === 'exam' ? '🏆 شامل/فاينل' : '📝 فصل'}</span>
                  {!isSuperAdmin && ex.createdBy !== currentUserKey && (
                    <span className={`px-2 py-0.5 rounded-lg text-[10px] font-black ${ex.allowSubAdminPublish ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30' : 'bg-rose-500/15 text-rose-300 border border-rose-500/30'}`}>
                      {ex.allowSubAdminPublish ? '🟢 مسموح لك بالنشر/الإخفاء' : '🔒 محتوى الإدارة — غير مسموح لك بالنشر'}
                    </span>
                  )}
                </div>
                <div className="font-black text-sm">{ex.title}</div>
                <div className="text-[11px] font-bold text-slate-400">{(ex.questions || []).length} سؤال • <span className="text-sky-300">👤 المالك: {ex.createdByName || 'الإدارة الرئيسية KH'}</span> • {ex.durationMin} دقيقة • كود: {ex.code}</div>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {canSubPublishExam(ex) && (
                  <button type="button" onClick={() => togglePublish(ex)} className={`px-3 py-1.5 rounded-xl text-xs font-black ${ex.published ? 'bg-slate-200 dark:bg-[#192d35]' : 'bg-kh-accent text-[#0c171b]'}`}>
                    {ex.published ? 'إخفاء' : 'نشر + إشعار'}
                  </button>
                )}
                {isSuperAdmin && (
                  <button type="button" onClick={() => toggleSubAdminAllowExam(ex)} className={`px-2.5 py-1.5 rounded-xl text-[11px] font-black border ${ex.allowSubAdminPublish ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/35' : 'bg-slate-200/70 dark:bg-[#192d35] text-slate-400 border-slate-300 dark:border-[#243d46]'}`} title="التحكم في صلاحية نشر الأدمن الفرعي لهذا الامتحان">
                    {ex.allowSubAdminPublish ? '🔓 نشر الفرعي: مسموح' : '🔒 نشر الفرعي: مقفول'}
                  </button>
                )}
                <button type="button" onClick={() => openScheduleModal(ex)} className="px-2.5 py-1.5 rounded-xl bg-amber-500/15 text-kh-gold text-xs font-black inline-flex items-center gap-1"><Clock className="w-3.5 h-3.5" /><span>جدولة</span></button>
                {(isSuperAdmin || ex.createdBy === currentUserKey) && <button type="button" onClick={() => setEditEx({ ...ex })} className="px-2.5 py-1.5 rounded-xl bg-slate-200 dark:bg-[#192d35] text-xs font-black inline-flex items-center gap-1"><Pencil className="w-3.5 h-3.5" /><span>تعديل</span></button>}
                <button type="button" onClick={() => setQsExam(ex)} className="px-2.5 py-1.5 rounded-xl bg-kh-accent/15 text-kh-accent text-xs font-black inline-flex items-center gap-1"><ListChecks className="w-3.5 h-3.5" /><span>الأسئلة ({(ex.questions || []).length})</span></button>
                <button type="button" onClick={() => setTop10Exam(ex)} className="px-2.5 py-1.5 rounded-xl bg-amber-500/15 text-kh-gold text-xs font-black inline-flex items-center gap-1"><Trophy className="w-3.5 h-3.5" /><span>Top 10</span></button>
                <button type="button" onClick={() => duplicateExam(ex)} className="p-2 rounded-xl bg-slate-200 dark:bg-[#192d35]" title="نسخ"><Copy className="w-3.5 h-3.5" /></button>
                <button type="button" onClick={() => startExam(ex, 'study', null, true, 'exams')} className="p-2 rounded-xl bg-sky-500/15 text-sky-300" title="معاينة"><Eye className="w-3.5 h-3.5" /></button>
                <button type="button" style={{ display: (isSuperAdmin || ex.createdBy === currentUserKey) ? undefined : 'none' }} onClick={async () => { broadcastLiveSignal('content_crud', { action: 'del_exam', id: ex.id }); const ok = await updateState((p) => ({ ...p, exams: p.exams.filter((x) => x.id !== ex.id), deletedExamIds: { ...(p.deletedExamIds || {}), [ex.id]: Date.now() } }), { immediate: true }); showToast(ok ? 'تم حذف الامتحان نهائياً وتأكيد المسح من السيرفر ✓' : 'تم الحذف محلياً — تأكد من الإنترنت', ok ? 'info' : 'warning'); }} className="p-2 rounded-xl bg-rose-500/15 text-rose-400" title="حذف"><Trash2 className="w-3.5 h-3.5" /></button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Modal 1: Dynamic Date & Time Auto-Publish */}
      <Modal open={Boolean(schedExam)} onClose={() => setSchedExam(null)} title={`⏰ جدولة النشر التلقائي الدائم — ${schedExam?.title || ''}`}>
        <form onSubmit={saveSchedule} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div><label className="block text-xs font-black mb-1">التاريخ (اليوم)</label><input type="date" value={schedDate} onChange={(e) => setSchedDate(e.target.value)} required className="w-full px-3 py-2.5 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-slate-200 dark:border-[#243d46] text-xs font-bold" /></div>
            <div><label className="block text-xs font-black mb-1">الساعة</label><input type="time" value={schedTime} onChange={(e) => setSchedTime(e.target.value)} required className="w-full px-3 py-2.5 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-slate-200 dark:border-[#243d46] text-xs font-bold" /></div>
          </div>
          <div className="flex gap-2">
            <button type="submit" className="flex-1 py-2.5 rounded-xl bg-kh-accent text-[#0c171b] text-xs font-black">حفظ الجدولة التلقائية ✓</button>
            {schedExam?.publishAt && <button type="button" onClick={() => { updateState((p) => ({ ...p, exams: p.exams.map((x) => x.id === schedExam.id ? { ...x, publishAt: '' } : x) }), { immediate: true }); setSchedExam(null); }} className="px-4 py-2.5 rounded-xl bg-rose-500/15 text-rose-400 text-xs font-black">إلغاء الجدولة</button>}
          </div>
        </form>
      </Modal>

      {/* Modal 2: Edit Exam Metadata */}
      <Modal open={Boolean(editEx)} onClose={() => setEditEx(null)} title="✏️ تعديل بيانات الامتحان">
        {editEx && (
          <form onSubmit={saveEditExam} className="space-y-3 text-xs">
            <div><label className="block font-black mb-1">عنوان الامتحان</label><input value={editEx.title} onChange={(e) => setEditEx({ ...editEx, title: e.target.value })} required className="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-slate-200 dark:border-[#243d46] font-bold" /></div>
            <div className="grid grid-cols-3 gap-2">
              <div><label className="block font-black mb-1">الكود</label><input value={editEx.code} onChange={(e) => setEditEx({ ...editEx, code: e.target.value })} className="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-slate-200 dark:border-[#243d46] font-latin font-bold" /></div>
              <div><label className="block font-black mb-1">المدة (دقيقة)</label><input type="number" min="1" value={editEx.durationMin} onChange={(e) => setEditEx({ ...editEx, durationMin: e.target.value })} className="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-slate-200 dark:border-[#243d46] font-bold" /></div>
              <div><label className="block font-black mb-1">التصنيف</label><select value={editEx.category} onChange={(e) => setEditEx({ ...editEx, category: e.target.value })} className="w-full px-2 py-2 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-slate-200 dark:border-[#243d46] font-bold"><option value="chapter">فصل</option><option value="exam">شامل/فاينل</option></select></div>
            </div>
            <button type="submit" className="w-full py-2.5 rounded-xl bg-kh-accent text-[#0c171b] font-black">حفظ التعديلات ✓</button>
          </form>
        )}
      </Modal>

      {/* Modal 3: Full Questions Editor */}
      <Modal open={Boolean(qsExam)} onClose={() => setQsExam(null)} title={`📝 محرر الأسئلة — ${qsExam?.title || ''} (${qsExam?.questions?.length || 0})`} maxWidth="max-w-2xl">
        {qsExam && (
          <div className="space-y-4 text-xs">
            <form onSubmit={addQuestionToExam} className="p-4 rounded-2xl bg-slate-50 dark:bg-[#0d181c] border border-kh-accent/35 space-y-2.5">
              <div className="font-black text-kh-accent">+ إضافة سؤال جديد للامتحان</div>
              <input value={newQText} onChange={(e) => setNewQText(e.target.value)} required placeholder="نص السؤال..." className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#132329] border border-slate-200 dark:border-[#243d46] font-bold" />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {newQOpts.map((opt, oi) => (
                  <input key={oi} value={opt} onChange={(e) => setNewQOpts((p) => p.map((x, idx) => (idx === oi ? e.target.value : x)))} placeholder={`الاختيار ${oi + 1}`} className="px-3 py-1.5 rounded-xl bg-white dark:bg-[#132329] border border-slate-200 dark:border-[#243d46] font-bold" />
                ))}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <select value={newQCorrect} onChange={(e) => setNewQCorrect(e.target.value)} className="px-3 py-1.5 rounded-xl bg-white dark:bg-[#132329] border border-slate-200 dark:border-[#243d46] font-bold">
                  <option value={0}>الإجابة الصحيحة: الاختيار 1</option>
                  <option value={1}>الإجابة الصحيحة: الاختيار 2</option>
                  <option value={2}>الإجابة الصحيحة: الاختيار 3</option>
                  <option value={3}>الإجابة الصحيحة: الاختيار 4</option>
                </select>
                <input value={newQTopic} onChange={(e) => setNewQTopic(e.target.value)} placeholder="الموضوع / المبحث" className="px-3 py-1.5 rounded-xl bg-white dark:bg-[#132329] border border-slate-200 dark:border-[#243d46] font-bold" />
              </div>
              <input value={newQExp} onChange={(e) => setNewQExp(e.target.value)} placeholder="شرح الإجابة (اختياري)" className="w-full px-3 py-1.5 rounded-xl bg-white dark:bg-[#132329] border border-slate-200 dark:border-[#243d46] font-bold" />
              <button type="submit" className="px-4 py-2 rounded-xl bg-kh-accent text-[#0c171b] font-black inline-flex items-center gap-1"><Plus className="w-3.5 h-3.5" /><span>إضافة السؤال</span></button>
            </form>

            <div className="space-y-2 max-h-64 overflow-y-auto custom-scroll">
              {(qsExam.questions || []).map((q, qi) => (
                <div key={qi} className="p-3 rounded-xl bg-slate-50 dark:bg-[#0d181c] border border-slate-200 dark:border-[#213840] flex items-start justify-between gap-2">
                  <div>
                    <div className="font-black">#{qi + 1}: {q.q}</div>
                    <div className="text-[11px] text-emerald-400 font-bold mt-0.5">✅ الصحيح: {(q.options || [])[q.correct]} • ({q.topic || 'عام'})</div>
                  </div>
                  <button type="button" onClick={() => deleteQuestionFromExam(qi)} className="p-1.5 rounded-lg bg-rose-500/15 text-rose-400 shrink-0"><Trash2 className="w-3.5 h-3.5" /></button>
                </div>
              ))}
            </div>
          </div>
        )}
      </Modal>

      {/* Modal 4: Per-Exam Top 10 (First Attempt Only) */}
      <Modal open={Boolean(top10Exam)} onClose={() => setTop10Exam(null)} title={`🏆 أوائل الامتحان (Top 10) — ${top10Exam?.title || ''}`}>
        {top10Exam && (() => {
          const rows = getTop10ForExam(top10Exam.id);
          return !rows.length ? (
            <div className="text-center py-6 text-xs font-bold text-slate-400">لا توجد محاولات مسجلة لهذا الامتحان بعد.</div>
          ) : (
            <div className="space-y-2">
              <div className="text-[11px] font-bold text-amber-300">⚖️ يتم احتساب المحاولة الأولى فقط لكل طالب لضمان العدالة.</div>
              {rows.map((r, i) => {
                const g = getEgyptianGrade(r.pct);
                return (
                  <div key={r.id} className="p-3 rounded-xl bg-slate-50 dark:bg-[#0d181c] flex items-center justify-between text-xs font-bold">
                    <span>{i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : `#${i + 1}`} {r.fullName || maskFirstNameOnly(r.username)}</span>
                    <span className="flex items-center gap-2"><span className={`px-2 py-0.5 rounded-md text-[10px] ${g.cls}`}>{g.label}</span><strong className="font-latin text-kh-accent">{r.pct}%</strong></span>
                  </div>
                );
              })}
            </div>
          );
        })()}
      </Modal>
    </div>
  );
}
