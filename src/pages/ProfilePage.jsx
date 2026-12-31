import React, { useState } from 'react';
import { History, Target, Bookmark, Printer, KeyRound, Fingerprint, Eye, EyeOff, CheckCircle2, AlertCircle } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { formatArabicDate } from '../utils/formatters';
import { getEgyptianGrade, getMetOfficialGrade } from '../utils/grading';
import { detectSubjectAndChapter } from '../utils/smartDetect';
import { sha256, gen6DigitCode, validateFullName, checkPasswordStrength, registerWebAuthnBiometric } from '../utils/crypto';
import { STUDENT_GROUP_OPTIONS, SECTION_NUMBERS } from '../utils/scheduleHelpers';

export default function ProfilePage() {
  const { state, updateState, currentUser, currentUserKey, activeTerm, startExam, showToast, phoneNotifPerm, phoneNotifEnabled, togglePhoneNotifications } = useApp();
  const [newName, setNewName] = useState(currentUser?.fullName || '');
  const [oldPw, setOldPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [newPw2, setNewPw2] = useState('');
  const [shownRecCode, setShownRecCode] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [useCodeInstead, setUseCodeInstead] = useState(false);
  const [resetCodeIn, setResetCodeIn] = useState('');

  const [mistakeSubId, setMistakeSubId] = useState('all');
  const [mistakeChapId, setMistakeChapId] = useState('all');
  const [bmSubId, setBmSubId] = useState('all');
  const [bmChapId, setBmChapId] = useState('all');

  const myAttempts = (state.attempts || []).filter((a) => a.userKey === currentUserKey);
  const examById = Object.fromEntries((state.exams || []).map((ex) => [ex.id, ex]));
  const lessonChapterByExamId = {};
  (state.lessons || []).forEach((les) => {
    (les.linkedExamIds || []).forEach((eid) => {
      if (les.chapterId && !lessonChapterByExamId[eid]) lessonChapterByExamId[eid] = les.chapterId;
    });
  });
  const enrichItem = (item) => {
    if (!item) return item;
    const ex = (item.examId && examById[item.examId])
      || (state.exams || []).find((e) => (!item.subjectId || e.subjectId === item.subjectId) && (e.questions || []).some((q) => q.q === item.q));
    const subId = item.subjectId || ex?.subjectId || '';
    let resolvedChap = item.chapterId || '';
    if (!resolvedChap && ex) {
      if (ex.chapterId) resolvedChap = ex.chapterId;
      else if (Array.isArray(ex.chapters) && ex.chapters.length === 1) resolvedChap = ex.chapters[0];
      else if (lessonChapterByExamId[ex.id]) resolvedChap = lessonChapterByExamId[ex.id];
      else if (ex.category === 'exam' || (Array.isArray(ex.chapters) && ex.chapters.length > 1)) resolvedChap = '__comp__';
    }
    if (!resolvedChap && (item.examTitle || ex?.title)) {
      const det = detectSubjectAndChapter(item.examTitle || ex?.title || '', state.subjects || [], null, subId);
      if (det.chapterId) resolvedChap = det.chapterId;
      else if (det.category === 'exam') resolvedChap = '__comp__';
    }
    if (!resolvedChap) resolvedChap = '__comp__';
    // V6.0.7 Lean Mistake Hydration: resolve full question text/options/explanation live from exams_bank when stored as pointer
    const qIndex = typeof item.origIdx === 'number' ? item.origIdx : (typeof item.qIdx === 'number' ? item.qIdx : -1);
    const liveQ = (ex && qIndex >= 0 && Array.isArray(ex.questions)) ? ex.questions[qIndex] : null;
    const hydrated = liveQ ? {
      q: item.q || liveQ.q,
      passage: item.passage || liveQ.passage || '',
      options: (Array.isArray(item.options) && item.options.length) ? item.options : liveQ.options,
      correct: typeof item.correct === 'number' ? item.correct : liveQ.correct,
      explanation: item.explanation || liveQ.explanation || ''
    } : {};
    return { ...item, ...hydrated, examId: item.examId || ex?.id || '', subjectId: subId, chapterId: resolvedChap };
  };
  const myMistakes = (state.mistakes?.[currentUserKey] || []).map(enrichItem).filter((m) => Boolean(m?.q));
  const myBookmarks = (state.bookmarks?.[currentUserKey] || []).map(enrichItem).filter((b) => Boolean(b?.q));

  const mistakeSubjects = (state.subjects || []).filter((s) => myMistakes.some((m) => m.subjectId === s.id));
  const selectedMistakeSub = mistakeSubjects.find((s) => s.id === mistakeSubId);
  const filteredMistakes = myMistakes.filter((m) =>
    (mistakeSubId === 'all' || m.subjectId === mistakeSubId) &&
    (mistakeSubId === 'all' || mistakeChapId === 'all' || m.chapterId === mistakeChapId)
  );

  const bmSubjects = (state.subjects || []).filter((s) => myBookmarks.some((b) => b.subjectId === s.id));
  const selectedBmSub = bmSubjects.find((s) => s.id === bmSubId);
  const filteredBookmarks = myBookmarks.filter((b) =>
    (bmSubId === 'all' || b.subjectId === bmSubId) &&
    (bmSubId === 'all' || bmChapId === 'all' || b.chapterId === bmChapId)
  );

  const handlePracticeMistakes = () => {
    if (!filteredMistakes.length) return;
    const lbl = selectedMistakeSub ? ` — ${selectedMistakeSub.name}` : '';
    startExam({ id: 'mistake_bank', title: `تدريب بنك أخطائي${lbl}`, subjectId: mistakeSubId === 'all' ? '' : mistakeSubId, termId: activeTerm?.id || '', durationMin: 20, questions: filteredMistakes }, 'study', filteredMistakes);
  };

  const handlePracticeBookmarks = () => {
    if (!filteredBookmarks.length) return;
    const lbl = selectedBmSub ? ` — ${selectedBmSub.name}` : '';
    startExam({ id: 'bookmarks_bank', title: `تدريب أسئلتي المحفوظة${lbl}`, subjectId: bmSubId === 'all' ? '' : bmSubId, termId: activeTerm?.id || '', durationMin: 20, questions: filteredBookmarks }, 'study', filteredBookmarks);
  };

  const printMistakesSheet = () => {
    if (!filteredMistakes.length) return;
    const w = window.open('', '_blank', 'width=850,height=650');
    if (!w) return;
    const lbl = selectedMistakeSub ? ` — ${selectedMistakeSub.name}` : '';
    const html = filteredMistakes.map((m, i) => `<div style="border:1px solid #cbd5e1;border-radius:12px;padding:12px;margin-bottom:10px"><strong>${i + 1}) ${m.q}</strong><div style="color:#059669;margin-top:6px">✅ الصحيح: ${(m.options || [])[m.correct] || ''}</div>${m.explanation ? `<div style="color:#92400e;font-size:12px;margin-top:4px">💡 ${m.explanation}</div>` : ''}</div>`).join('');
    w.document.write(`<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="UTF-8"><title>ملخص أخطائي — KH EXAM</title><style>body{font-family:Cairo,Tahoma,sans-serif;padding:24px;max-width:820px;margin:0 auto}@media print{.no-print{display:none}}</style></head><body><h2>KH EXAM — ملخص مراجعة أخطائي${lbl} (${filteredMistakes.length} سؤال)</h2><button class="no-print" onclick="window.print()" style="margin-bottom:16px;padding:8px 18px;background:#4ead8a;border:none;border-radius:8px;font-weight:bold;cursor:pointer">🖨️ طباعة / حفظ PDF</button>${html}</body></html>`);
    w.document.close();
  };

  const handleUpdateName = (e) => {
    e.preventDefault();
    if (!validateFullName(newName)) return showToast('يرجى كتابة الاسم ثلاثياً (3 كلمات على الأقل)', 'error');
    updateState((prev) => ({ ...prev, users: { ...prev.users, [currentUserKey]: { ...prev.users[currentUserKey], fullName: newName.trim().replace(/\s+/g, ' ') } } }));
    showToast('تم تحديث الاسم بنجاح ✓', 'success');
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    if (useCodeInstead) {
      if (!currentUser?.recoveryHash || (await sha256(resetCodeIn.trim())) !== currentUser.recoveryHash) {
        return showToast('رمز الـ 6 أرقام غير صحيح — اطلب من الإدارة إنشاء رمز جديد لك', 'error');
      }
    } else if ((await sha256(oldPw)) !== currentUser?.passwordHash) {
      return showToast('كلمة المرور الحالية غير صحيحة', 'error');
    }
    if (!checkPasswordStrength(newPw)) return showToast('كلمة المرور الجديدة 6 أحرف على الأقل (حروف إنجليزية وأرقام)', 'error');
    if (newPw !== newPw2) return showToast('كلمتا المرور غير متطابقتين', 'error');
    const hash = await sha256(newPw);
    await updateState((prev) => ({ ...prev, users: { ...prev.users, [currentUserKey]: { ...prev.users[currentUserKey], passwordHash: hash, passwordUpdatedAt: Date.now() } } }), { immediate: true });
    setOldPw(''); setResetCodeIn(''); setNewPw(''); setNewPw2(''); setUseCodeInstead(false);
    showToast('تم تغيير كلمة المرور ومزامنتها سحابياً فوراً ✓', 'success');
  };

  const handleRegenRecovery = async () => {
    const code = gen6DigitCode();
    const hash = await sha256(code);
    updateState((prev) => ({ ...prev, users: { ...prev.users, [currentUserKey]: { ...prev.users[currentUserKey], recoveryHash: hash } } }));
    setShownRecCode(code);
    showToast('تم توليد رمز استعادة سداسي جديد ✓', 'success');
  };

  const handleEnableBiometric = async () => {
    try {
      const credId = await registerWebAuthnBiometric(currentUser?.username || 'student');
      localStorage.setItem(`kh_bio_${currentUserKey}`, credId);
      if (currentUser?.role === 'student') localStorage.setItem('kh_bio_quick_user', currentUserKey);
      updateState((prev) => ({
        ...prev,
        users: { ...prev.users, [currentUserKey]: { ...prev.users[currentUserKey], biometricEnabled: true } }
      }));
      showToast(
        currentUser?.role === 'sub_admin'
          ? 'تم تفعيل التحقق بخطوتين (كلمة المرور + البصمة) لحسابك ✓'
          : 'تم تفعيل الدخول السريع بالبصمة على هذا الجهاز ✓',
        'success'
      );
    } catch (err) {
      showToast(err.message || 'تعذر تفعيل البصمة', 'warning');
    }
  };

  const handleDisableBiometric = () => {
    localStorage.removeItem(`kh_bio_${currentUserKey}`);
    if (localStorage.getItem('kh_bio_quick_user') === currentUserKey) localStorage.removeItem('kh_bio_quick_user');
    updateState((prev) => ({
      ...prev,
      users: { ...prev.users, [currentUserKey]: { ...prev.users[currentUserKey], biometricEnabled: false } }
    }));
    showToast('تم إيقاف البصمة على هذا الجهاز', 'info');
  };

  return (
    <div className="space-y-6 animate-fade">
      <div className="glass-card glass-glow rounded-3xl p-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-black">{currentUser?.fullName}</h1>
          <div className="text-xs font-bold text-slate-400 mt-1">@{currentUser?.username} • الكود الجامعي: <strong className="text-kh-gold font-latin">{currentUser?.studentId}</strong></div>
        </div>
        <div className="flex items-center gap-2.5">
          <div className="px-3.5 py-2 rounded-2xl bg-kh-accent/15 text-kh-accent text-center"><div className="font-black font-latin text-lg">{myAttempts.length}</div><div className="text-[10px] font-bold">محاولة</div></div>
          <div className="px-3.5 py-2 rounded-2xl bg-rose-500/15 text-rose-400 text-center"><div className="font-black font-latin text-lg">{myMistakes.length}</div><div className="text-[10px] font-bold">أخطاء</div></div>
          <div className="px-3.5 py-2 rounded-2xl bg-amber-500/15 text-kh-gold text-center"><div className="font-black font-latin text-lg">{myBookmarks.length}</div><div className="text-[10px] font-bold">محفوظات</div></div>
        </div>
      </div>

      {/* Student Group (A/B) & Section (1-20) Selector for Current Active Term */}
      {currentUser?.role === 'student' && activeTerm && (() => {
        const curSel = currentUser.termSections?.[activeTerm.id] || { group: 'A', section: '1' };
        const saveSec = (nextGroup, nextSec) => {
          updateState((p) => ({
            ...p,
            users: {
              ...p.users,
              [currentUserKey]: {
                ...p.users[currentUserKey],
                termSections: { ...(p.users[currentUserKey].termSections || {}), [activeTerm.id]: { group: nextGroup, section: nextSec } }
              }
            }
          }));
          showToast(`تم تحديث جدولك إلى: مجموعة ${nextGroup} — سكشن ${nextSec} ✓`, 'success');
        };
        return (
          <div className="glass-card rounded-2xl p-4 border border-kh-accent/35 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="font-black text-sm text-kh-accent">🏫 مجموعتك والسكشن ({activeTerm.title})</div>
              <div className="text-xs font-bold text-slate-400">يتم عرض جدول المحاضرات والسكاشن بناءً على اختيارك هنا (يمكنك تغييره في أي ترم):</div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={curSel.group}
                onChange={(e) => saveSec(e.target.value, curSel.section)}
                className="px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-kh-accent/40 text-xs font-black"
              >
                {STUDENT_GROUP_OPTIONS.map((g) => <option key={g.id} value={g.id}>{g.label}</option>)}
              </select>
              <select
                value={curSel.section}
                onChange={(e) => saveSec(curSel.group, e.target.value)}
                className="px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-amber-500/40 text-xs font-black"
              >
                {SECTION_NUMBERS.map((n) => <option key={n} value={n}>سكشن {n}</option>)}
              </select>
            </div>
          </div>
        );
      })()}

      {/* Year 3 & 4 Track Picker */}
      {activeTerm?.hasTracks && currentUser?.role === 'student' && (
        <div className="glass-card rounded-2xl p-4 border border-kh-gold/35 flex flex-wrap items-center justify-between gap-3">
          <div><div className="font-black text-sm text-kh-gold">🎓 تخصص الفرقة ({activeTerm.title})</div><div className="text-xs font-bold text-slate-400">اختر تخصصك لتظهر لك مواد تخصصك فقط:</div></div>
          <div className="flex gap-2">
            {[['accounting', 'محاسبة'], ['management', 'إدارة أعمال']].map(([tid, lbl]) => (
              <button key={tid} type="button" onClick={() => { updateState((p) => ({ ...p, users: { ...p.users, [currentUserKey]: { ...p.users[currentUserKey], track: tid } } })); showToast(`تم تحديد تخصصك: ${lbl} ✓`, 'success'); }} className={`px-4 py-2 rounded-xl text-xs font-black ${currentUser.track === tid ? 'bg-kh-gold text-[#0c171b]' : 'bg-slate-200 dark:bg-[#192d35]'}`}>{lbl}</button>
            ))}
          </div>
        </div>
      )}

      {/* V6.0 Official MET Mansoura Grades & Carryover (تخلفات) Tracker */}
      {currentUser?.role === 'student' && activeTerm && (() => {
        const termSubs = (state.subjects || []).filter((s) => s.termId === activeTerm.id && (!activeTerm.hasTracks || !s.track || s.track === 'all' || s.track === (currentUser.track || 'accounting')));
        const allGrades = currentUser.academicGrades || {};
        const saveGrade = (subId, rawVal) => {
          const trimmed = String(rawVal).trim();
          const nextGrades = { ...allGrades };
          if (trimmed === '') delete nextGrades[subId];
          else nextGrades[subId] = Math.max(0, Math.min(100, Number(trimmed) || 0));
          const carryoverIds = Object.entries(nextGrades).filter(([, sc]) => Number(sc) < 50).map(([sid]) => sid);
          updateState((p) => ({
            ...p,
            users: {
              ...p.users,
              [currentUserKey]: {
                ...p.users[currentUserKey],
                academicGrades: nextGrades,
                carryoverSubjects: carryoverIds
              }
            }
          }));
        };
        const enteredEntries = Object.entries(allGrades).filter(([, sc]) => Number.isFinite(Number(sc)));
        const failedIds = enteredEntries.filter(([, sc]) => Number(sc) < 50).map(([sid]) => sid);
        const avgScore = enteredEntries.length ? Math.round(enteredEntries.reduce((acc, [, sc]) => acc + Number(sc), 0) / enteredEntries.length) : null;
        const avgMeta = avgScore !== null ? getMetOfficialGrade(avgScore) : null;
        return (
          <div className="glass-card rounded-2xl p-4 sm:p-5 border border-sky-500/35 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="font-black text-sm text-sky-300">🎓 سجل درجاتي وتقديراتي الرسمية (معهد مصر العالي للتجارة والحاسبات بالمنصورة)</div>
                <div className="text-[11px] font-bold text-slate-400">سجّل درجتك من 100 في كل مادة بعد ظهور النتيجة لحساب تقديرك الرسمي ومواد التخلفات تلقائياً في جدولك.</div>
              </div>
              {avgMeta && (
                <span className={`px-3 py-1 rounded-xl text-xs font-black ${avgMeta.cls}`}>
                  المتوسط: {avgScore}% ({avgMeta.label})
                </span>
              )}
            </div>
            {failedIds.length >= 3 ? (
              <div className="p-3 rounded-xl bg-rose-500/20 border border-rose-500/50 text-rose-300 text-xs font-black">
                ⚠️ تنبيه لائحة المعهد: عدد مواد الرسوب المسجلة ({failedIds.length} مواد) — طبقاً للائحة المعهد، الرسوب في 3 مواد أو أكثر يُعد إعادة للسنة الدراسية.
              </div>
            ) : failedIds.length > 0 ? (
              <div className="p-3 rounded-xl bg-amber-500/15 border border-amber-500/40 text-kh-gold text-xs font-black">
                📌 لديك {failedIds.length} {failedIds.length === 1 ? 'مادة تخلف' : 'مادتي تخلف'} — ستظهر لك مواعيد امتحانات التخلفات الخاصة بهذه المواد فقط تلقائياً في جدولك الموحد!
              </div>
            ) : null}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {termSubs.map((s) => {
                const val = allGrades[s.id] !== undefined ? String(allGrades[s.id]) : '';
                const g = val !== '' ? getMetOfficialGrade(val) : null;
                return (
                  <div key={s.id} className="p-3 rounded-xl bg-slate-50 dark:bg-[#0d181c] border border-slate-200 dark:border-[#213840] flex items-center justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="font-black text-xs truncate">{s.name}</div>
                      {g && <span className={`inline-block mt-1 px-2 py-0.5 rounded-md text-[10px] font-black ${g.cls}`}>{g.label}</span>}
                    </div>
                    <input
                      type="number"
                      min="0"
                      max="100"
                      value={val}
                      onChange={(e) => saveGrade(s.id, e.target.value)}
                      placeholder="/100"
                      className="w-16 px-2 py-1.5 rounded-lg bg-white dark:bg-[#132329] border border-sky-500/35 text-center font-latin text-xs font-black"
                    />
                  </div>
                );
              })}
            </div>
          </div>
        );
      })()}

      {/* Mistake Bank + Print Sheet & Bookmarks (V5.3 Subject + Chapter Filter) */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="glass-card rounded-2xl p-4 border border-rose-500/30 space-y-3">
          <div className="font-black text-sm flex items-center gap-2 text-rose-400"><Target className="w-4 h-4" /><span>بنك أخطائي ({filteredMistakes.length} من {myMistakes.length} سؤال)</span></div>
          {myMistakes.length > 0 && (
            <div className="space-y-2">
              <div className="flex flex-wrap gap-1.5">
                <button type="button" onClick={() => { setMistakeSubId('all'); setMistakeChapId('all'); }} className={`px-2.5 py-1 rounded-lg text-[11px] font-black ${mistakeSubId === 'all' ? 'bg-rose-500 text-white' : 'bg-slate-200 dark:bg-[#192d35] text-slate-400'}`}>
                  كل المواد ({myMistakes.length})
                </button>
                {mistakeSubjects.map((s) => (
                  <button key={s.id} type="button" onClick={() => { setMistakeSubId(s.id); setMistakeChapId('all'); }} className={`px-2.5 py-1 rounded-lg text-[11px] font-black ${mistakeSubId === s.id ? 'bg-rose-500 text-white' : 'bg-slate-200 dark:bg-[#192d35] text-slate-400'}`}>
                    {s.name} ({myMistakes.filter((m) => m.subjectId === s.id).length})
                  </button>
                ))}
              </div>
              {selectedMistakeSub && (selectedMistakeSub.chapters || []).length > 0 && (
                <select value={mistakeChapId} onChange={(e) => setMistakeChapId(e.target.value)} className="w-full px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-rose-500/30 text-[11px] font-bold">
                  <option value="all">كل فصول {selectedMistakeSub.name} ({myMistakes.filter((m) => m.subjectId === selectedMistakeSub.id).length} سؤال)</option>
                  {(selectedMistakeSub.chapters || []).map((ch) => {
                    const cnt = myMistakes.filter((m) => m.subjectId === selectedMistakeSub.id && m.chapterId === ch.id).length;
                    return <option key={ch.id} value={ch.id}>{ch.name || ch.title || 'فصل'} ({cnt} سؤال)</option>;
                  })}
                  {(() => {
                    const compCnt = myMistakes.filter((m) => m.subjectId === selectedMistakeSub.id && m.chapterId === '__comp__').length;
                    return compCnt > 0 ? <option value="__comp__">🏆 الشامل / عام ({compCnt} سؤال)</option> : null;
                  })()}
                </select>
              )}
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={!filteredMistakes.length} onClick={handlePracticeMistakes} className="px-3.5 py-2 rounded-xl bg-rose-500 text-white text-xs font-black disabled:opacity-40">تدرب على أخطائي ({filteredMistakes.length}) 🚀</button>
            <button type="button" disabled={!filteredMistakes.length} onClick={printMistakesSheet} className="px-3.5 py-2 rounded-xl bg-slate-200 dark:bg-[#192d35] text-xs font-black inline-flex items-center gap-1 disabled:opacity-40"><Printer className="w-3.5 h-3.5" /><span>طباعة الملخص</span></button>
          </div>
        </div>

        <div className="glass-card rounded-2xl p-4 border border-amber-500/30 space-y-3">
          <div className="font-black text-sm flex items-center gap-2 text-kh-gold"><Bookmark className="w-4 h-4" /><span>الأسئلة المحفوظة ({filteredBookmarks.length} من {myBookmarks.length} سؤال)</span></div>
          {myBookmarks.length > 0 && (
            <div className="space-y-2">
              <div className="flex flex-wrap gap-1.5">
                <button type="button" onClick={() => { setBmSubId('all'); setBmChapId('all'); }} className={`px-2.5 py-1 rounded-lg text-[11px] font-black ${bmSubId === 'all' ? 'bg-kh-gold text-[#0c171b]' : 'bg-slate-200 dark:bg-[#192d35] text-slate-400'}`}>
                  كل المواد ({myBookmarks.length})
                </button>
                {bmSubjects.map((s) => (
                  <button key={s.id} type="button" onClick={() => { setBmSubId(s.id); setBmChapId('all'); }} className={`px-2.5 py-1 rounded-lg text-[11px] font-black ${bmSubId === s.id ? 'bg-kh-gold text-[#0c171b]' : 'bg-slate-200 dark:bg-[#192d35] text-slate-400'}`}>
                    {s.name} ({myBookmarks.filter((b) => b.subjectId === s.id).length})
                  </button>
                ))}
              </div>
              {selectedBmSub && (selectedBmSub.chapters || []).length > 0 && (
                <select value={bmChapId} onChange={(e) => setBmChapId(e.target.value)} className="w-full px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-amber-500/30 text-[11px] font-bold">
                  <option value="all">كل فصول {selectedBmSub.name} ({myBookmarks.filter((b) => b.subjectId === selectedBmSub.id).length} سؤال)</option>
                  {(selectedBmSub.chapters || []).map((ch) => {
                    const cnt = myBookmarks.filter((b) => b.subjectId === selectedBmSub.id && b.chapterId === ch.id).length;
                    return <option key={ch.id} value={ch.id}>{ch.name || ch.title || 'فصل'} ({cnt} سؤال)</option>;
                  })}
                  {(() => {
                    const compCnt = myBookmarks.filter((b) => b.subjectId === selectedBmSub.id && b.chapterId === '__comp__').length;
                    return compCnt > 0 ? <option value="__comp__">🏆 الشامل / عام ({compCnt} سؤال)</option> : null;
                  })()}
                </select>
              )}
            </div>
          )}
          <button type="button" disabled={!filteredBookmarks.length} onClick={handlePracticeBookmarks} className="px-3.5 py-2 rounded-xl bg-kh-gold text-[#0c171b] text-xs font-black disabled:opacity-40">مراجعة أسئلتي المحفوظة ({filteredBookmarks.length}) 🔖</button>
        </div>
      </div>

      {/* Account Settings: Name, Password, Recovery Code & Biometrics */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <form onSubmit={handleUpdateName} className="glass-card rounded-2xl p-5 space-y-3">
          <div className="font-black text-sm">✏️ تعديل الاسم الثلاثي والأمان</div>
          <input value={newName} onChange={(e) => setNewName(e.target.value)} className="w-full px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-slate-200 dark:border-[#243d46] text-xs font-bold" />
          <div className="flex flex-wrap gap-2">
            <button type="submit" className="px-4 py-2 rounded-xl bg-kh-accent text-[#0c171b] text-xs font-black">حفظ الاسم</button>
            <button type="button" onClick={handleRegenRecovery} className="px-3.5 py-2 rounded-xl bg-amber-500/15 text-kh-gold text-xs font-black inline-flex items-center gap-1"><KeyRound className="w-3.5 h-3.5" /><span>توليد رمز استعادة</span></button>
            {currentUser?.biometricEnabled ? (
              <button type="button" onClick={handleDisableBiometric} className="px-3.5 py-2 rounded-xl bg-emerald-500/15 text-emerald-400 text-xs font-black inline-flex items-center gap-1"><Fingerprint className="w-3.5 h-3.5" /><span>{currentUser.role === 'sub_admin' ? 'البصمة مفعّلة (خطوتان) — إيقاف' : 'البصمة مفعّلة (دخول سريع) — إيقاف'}</span></button>
            ) : (
              <button type="button" onClick={handleEnableBiometric} className="px-3.5 py-2 rounded-xl bg-sky-500/15 text-sky-300 text-xs font-black inline-flex items-center gap-1"><Fingerprint className="w-3.5 h-3.5" /><span>{currentUser?.role === 'sub_admin' ? 'تفعيل البصمة (خطوة 2)' : 'تفعيل الدخول السريع بالبصمة'}</span></button>
            )}
            <button
              type="button"
              onClick={async () => {
                if (phoneNotifPerm === 'unsupported') {
                  showToast('📱 لتفعيل الإشعارات على الآيفون: اضغط مشاركة ⬆️ ← «إضافة إلى الشاشة الرئيسية» ثم افتح التطبيق من الأيقونة (وعلى أندرويد افتح الرابط في Chrome)', 'info');
                  return;
                }
                const res = await togglePhoneNotifications();
                if (res === 'granted') showToast('تم تشغيل إشعارات الهاتف بنجاح 🔔✓', 'success');
                else if (res === 'disabled') showToast('تم إيقاف إشعارات الهاتف على هذا الجهاز 🔕', 'info');
                else if (res === 'denied') showToast('يرجى السماح بالإشعارات من إعدادات المتصفح', 'warning');
              }}
              className={`px-3.5 py-2 rounded-xl text-xs font-black inline-flex items-center gap-1 ${phoneNotifPerm === 'unsupported' ? 'bg-sky-500/15 text-sky-300 border border-sky-500/30' : phoneNotifEnabled ? 'bg-emerald-500/15 text-emerald-400' : 'bg-amber-500/15 text-kh-gold'}`}
            >
              <span>{phoneNotifPerm === 'unsupported' ? '📱 تفعيل إشعارات الهاتف (اضغط للطريقة)' : phoneNotifEnabled ? '🔔 إشعارات الهاتف: شغّالة (إيقاف)' : '🔕 تفعيل إشعارات الهاتف'}</span>
            </button>
          </div>
          {shownRecCode && <div className="p-3 rounded-xl bg-kh-accent/15 text-kh-accent font-black font-latin text-center text-lg tracking-widest">رمزك السداسي: {shownRecCode}</div>}
        </form>

        <form onSubmit={handleChangePassword} className="glass-card rounded-2xl p-5 space-y-2.5">
          <div className="flex items-center justify-between">
            <div className="font-black text-sm">🔒 تغيير كلمة المرور</div>
            <button type="button" onClick={() => setShowPw(!showPw)} className="text-[11px] font-bold text-slate-400 hover:text-kh-accent inline-flex items-center gap-1">
              {showPw ? <><EyeOff className="w-3.5 h-3.5" /><span>إخفاء</span></> : <><Eye className="w-3.5 h-3.5" /><span>إظهار</span></>}
            </button>
          </div>
          {useCodeInstead ? (
            <div className="space-y-1">
              <input value={resetCodeIn} onChange={(e) => setResetCodeIn(e.target.value.replace(/\D/g, '').slice(0, 6))} required dir="ltr" maxLength={6} placeholder="أدخل رمز الـ 6 أرقام من الإدارة" className="w-full px-3.5 py-2 rounded-xl bg-amber-500/10 border border-amber-500/40 text-xs font-latin font-black tracking-widest text-center" />
              <button type="button" onClick={() => setUseCodeInstead(false)} className="text-[10px] font-bold text-kh-accent hover:underline">العودة لاستخدام كلمة المرور الحالية</button>
            </div>
          ) : (
            <div className="space-y-1">
              <input type={showPw ? 'text' : 'password'} dir="ltr" value={oldPw} onChange={(e) => setOldPw(e.target.value)} required placeholder="كلمة المرور الحالية" className="w-full px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-slate-200 dark:border-[#243d46] text-xs font-bold" />
              <button type="button" onClick={() => setUseCodeInstead(true)} className="text-[10px] font-bold text-kh-gold hover:underline">نسيت كلمة المرور الحالية؟ استخدم رمز الـ 6 أرقام من الإدارة</button>
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <div>
              <input type={showPw ? 'text' : 'password'} dir="ltr" value={newPw} onChange={(e) => setNewPw(e.target.value)} required placeholder="الجديدة (6+ أحرف وأرقام)" className="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-slate-200 dark:border-[#243d46] text-xs font-bold" />
              {newPw.length > 0 && (
                <div className={`text-[10px] font-bold mt-1 flex items-center gap-1 ${checkPasswordStrength(newPw) ? 'text-emerald-400' : 'text-amber-400'}`}>
                  {checkPasswordStrength(newPw) ? <><CheckCircle2 className="w-3 h-3" /><span>قوية ✓</span></> : <><AlertCircle className="w-3 h-3" /><span>6+ حروف وأرقام</span></>}
                </div>
              )}
            </div>
            <div>
              <input type={showPw ? 'text' : 'password'} dir="ltr" value={newPw2} onChange={(e) => setNewPw2(e.target.value)} required placeholder="تأكيد الجديدة" className="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-slate-200 dark:border-[#243d46] text-xs font-bold" />
              {newPw2.length > 0 && (
                <div className={`text-[10px] font-bold mt-1 flex items-center gap-1 ${newPw === newPw2 ? 'text-emerald-400' : 'text-rose-400'}`}>
                  {newPw === newPw2 ? <><CheckCircle2 className="w-3 h-3" /><span>كلمتا المرور متطابقتان ✓</span></> : <><AlertCircle className="w-3 h-3" /><span>كلمتا المرور غير متطابقتين</span></>}
                </div>
              )}
            </div>
          </div>
          <button type="submit" className="px-4 py-2 rounded-xl bg-kh-accent text-[#0c171b] text-xs font-black">تحديث كلمة المرور ✓</button>
        </form>
      </div>

      {/* Full Practice History */}
      <div className="glass-card rounded-3xl p-5 space-y-3">
        <h2 className="font-black text-base flex items-center gap-2"><History className="w-5 h-5 text-kh-accent" /><span>سجل محاولاتي ({myAttempts.length})</span></h2>
        {!myAttempts.length ? <div className="text-center py-6 text-xs font-bold text-slate-400">لم تقم بحل أي امتحان بعد.</div> : (
          <div className="space-y-2">
            {myAttempts.map((a) => {
              const g = getEgyptianGrade(a.pct);
              return (
                <div key={a.id} className="p-3.5 rounded-2xl bg-slate-50 dark:bg-[#0d181c] border border-slate-200 dark:border-[#213840] flex flex-wrap items-center justify-between gap-2">
                  <div><div className="font-black text-xs sm:text-sm">{a.examTitle}</div><div className="text-[11px] font-bold text-slate-400">{formatArabicDate(a.createdAt)} • {a.correct}/{a.total}</div></div>
                  <div className="flex items-center gap-2"><span className={`px-2 py-0.5 rounded-lg text-[10px] font-black ${g.cls}`}>{g.label}</span><span className="font-black font-latin text-kh-accent">{a.pct}%</span></div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
