import { broadcastLiveSignal } from '../../services/dataService';
import React, { useState } from 'react';
import { Trash2, Eye, Clock, Copy, Pencil, ListChecks, Trophy, Plus, Shuffle } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import Modal from '../../components/common/Modal';
import { isExamLiveBySchedule, maskFirstNameOnly } from '../../utils/formatters';
import { getAttemptTime, getEgyptianGrade } from '../../utils/grading';
import { uid } from '../../utils/crypto';
import { sortByAcademicOrder } from '../../utils/smartDetect';
import { extractRandomBlockAware } from '../../utils/examShuffle';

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
  // V6.0 Questions Editor: Instant Search + Inline Edit + In-Place Case Group Linker
  const [qSearch, setQSearch] = useState('');
  const [editQIdx, setEditQIdx] = useState(null);
  const [editQObj, setEditQObj] = useState(null);
  const [grpFrom, setGrpFrom] = useState('');
  const [grpTo, setGrpTo] = useState('');
  const [grpPassage, setGrpPassage] = useState('');

  // Per-Exam Top 10 Modal
  const [top10Exam, setTop10Exam] = useState(null);

  // V5.8: Random Student Exam Extractor Modal (Super Admin Only)
  const [extractSrc, setExtractSrc] = useState(null);
  const [extractTitle, setExtractTitle] = useState('');
  const [extractCount, setExtractCount] = useState(20);
  const [extractDuration, setExtractDuration] = useState(20);
  const [extractCode, setExtractCode] = useState('');
  const [extractCategory, setExtractCategory] = useState('chapter');
  const [extractPublishNow, setExtractPublishNow] = useState(false);

  const openExtractModal = (ex) => {
    const total = (ex.questions || []).length;
    if (!total) return showToast('هذا الامتحان لا يحتوي على أسئلة للسحب منها', 'warning');
    const defCount = Math.min(30, total);
    setExtractSrc(ex);
    setExtractTitle('');
    setExtractCount(defCount);
    setExtractDuration(Math.max(10, Math.round(defCount * 0.8) || 15));
    setExtractCode(`EX-${Math.floor(100 + Math.random() * 900)}`);
    setExtractCategory(ex.category || 'chapter');
    setExtractPublishNow(false);
  };

  const handleCreateExtractedExam = (e) => {
    e.preventDefault();
    if (!isSuperAdmin || !extractSrc) return;
    const cleanTitle = extractTitle.trim();
    if (!cleanTitle) return showToast('اكتب عنوان الامتحان الجديد للطلاب أولاً', 'warning');
    const dupEx = (state.exams || []).some(
      (ex) => ex.subjectId === extractSrc.subjectId && (ex.title || '').trim().toLowerCase() === cleanTitle.toLowerCase()
    );
    if (dupEx) return showToast('⛔ يوجد امتحان بنفس هذا الاسم في هذه المادة بالفعل — اختر اسماً مختلفاً', 'error');

    const srcQs = extractSrc.questions || [];
    const reqCount = Math.max(1, Math.min(srcQs.length, Number(extractCount) || 1));
    // V6.0 Block-Aware Random Extractor: never splits linked case-study groups!
    const pickedQs = extractRandomBlockAware(srcQs, reqCount);
    const subObj = state.subjects.find((s) => s.id === extractSrc.subjectId);
    const newEx = {
      id: uid('ex'),
      termId: extractSrc.termId,
      subjectId: extractSrc.subjectId,
      code: (extractCode || '').trim() || `EX-${Math.floor(100 + Math.random() * 900)}`,
      title: cleanTitle,
      category: extractCategory,
      examType: extractCategory === 'exam' ? 'final' : 'chapter',
      chapters: extractCategory === 'exam'
        ? (subObj?.chapters || []).map((c) => c.id)
        : (Array.isArray(extractSrc.chapters) && extractSrc.chapters.length ? [...extractSrc.chapters] : ['ch1']),
      durationMin: Math.max(1, Number(extractDuration) || Math.max(10, Math.round(reqCount * 0.8))),
      maxAttempts: Number(extractSrc.maxAttempts) || 0,
      isPrivateMaster: false,
      allowSubAdminPublish: false,
      published: Boolean(extractPublishNow),
      publishAt: '',
      scheduledNotifSent: false,
      pendingApproval: false,
      createdBy: 'kh',
      createdByName: 'الإدارة الرئيسية KH',
      sourceExamId: extractSrc.id,
      questions: pickedQs,
      createdAt: new Date().toISOString()
    };
    updateState((prev) => ({ ...prev, exams: [newEx, ...(prev.exams || [])] }), { immediate: true });
    broadcastLiveSignal('content_crud', { action: 'upsert_exam', item: newEx });
    if (extractPublishNow) {
      addNotification({
        title: `📝 امتحان جديد — ${subObj?.name || ''}`,
        message: `تم نشر «${newEx.title}» (${pickedQs.length} سؤال) — اضغط للبدء الآن!`,
        examId: newEx.id
      });
    }
    setExtractSrc(null);
    showToast(
      extractPublishNow
        ? `🚀 تم إنشاء ونشر «${cleanTitle}» (${pickedQs.length} سؤال عشوائي) للطلاب وإرسال الإشعار ✓`
        : `📝 تم إنشاء «${cleanTitle}» (${pickedQs.length} سؤال عشوائي) وحفظه كمسودة مخفية ✓`,
      'success'
    );
  };

  const termExams = (state.exams || []).filter((e) => e.termId === activeTerm?.id && (isSuperAdmin || !e.isPrivateMaster) && (!allowedSubIds || allowedSubIds.has(e.subjectId)));
  const scheduledExams = termExams.filter((e) => !e.published && e.publishAt).sort((a, b) => (a.publishAt || '').localeCompare(b.publishAt || ''));

  const hideAllTermContent = async () => {
    if (!isSuperAdmin) return;
    if (!window.confirm('هل تريد إخفاء جميع شروحات وامتحانات الطلاب في هذا الترم؟ (امتحاناتك الخاصة السرية لن تتأثر)')) return;
    broadcastLiveSignal('content_vis', { kind: 'hide_all_term', termId: activeTerm?.id });
    updateState((prev) => {
      const hiddenExamIds = new Set((prev.exams || []).filter((e) => e.termId === activeTerm?.id && !e.isPrivateMaster).map((e) => e.id));
      const hiddenLessonIds = new Set((prev.lessons || []).filter((l) => l.termId === activeTerm?.id).map((l) => l.id));
      return {
        ...prev,
        exams: (prev.exams || []).map((e) => (e.termId === activeTerm?.id && !e.isPrivateMaster ? { ...e, published: false, publishAt: '', scheduledNotifSent: false, updatedAt: new Date().toISOString() } : e)),
        lessons: (prev.lessons || []).map((l) => (l.termId === activeTerm?.id ? { ...l, published: false, updatedAt: new Date().toISOString() } : l)),
        notifications: (prev.notifications || []).filter((n) => !hiddenExamIds.has(n.examId) && !hiddenLessonIds.has(n.lessonId))
      };
    }, { immediate: true });
    showToast('🔒 تم إخفاء جميع شروحات وامتحانات الطلاب في الترم (امتحاناتك الخاصة السرية لم تتأثر) ✓', 'success');
  };

  const publishAllTermContent = async () => {
    if (!isSuperAdmin) return;
    if (!window.confirm('هل تريد إظهار ونشر جميع شروحات وامتحانات الطلاب في هذا الترم؟ (امتحاناتك الخاصة السرية ستظل كما هي ولن تُنشر للطلاب)')) return;
    broadcastLiveSignal('content_vis', { kind: 'publish_all_term', termId: activeTerm?.id });
    updateState((prev) => ({
      ...prev,
      exams: (prev.exams || []).map((e) => (e.termId === activeTerm?.id && !e.isPrivateMaster ? { ...e, published: true, publishAt: '', scheduledNotifSent: false, updatedAt: new Date().toISOString() } : e)),
      lessons: (prev.lessons || []).map((l) => (l.termId === activeTerm?.id ? { ...l, published: true, updatedAt: new Date().toISOString() } : l))
    }), { immediate: true });
    showToast('👁️ تم إظهار جميع شروحات وامتحانات الطلاب في الترم (امتحاناتك الخاصة السرية محمية كما هي) ✓', 'success');
  };

  // V5.9 Unified 3-Way Publish Hierarchy: Global Switch -> Per-User Permission -> Per-Item Lock
  const isExamItemLocked = (ex) => Boolean(state.config?.subAdminPublishGlobalLocked) || Boolean(ex.subAdminPublishLocked) || Boolean(ex.isPrivateMaster);
  const canSubPublishExam = (ex) => isSuperAdmin || (!state.config?.subAdminPublishGlobalLocked && !ex.isPrivateMaster && !ex.subAdminPublishLocked && Boolean(currentUser?.permissions?.publish_exams));

  const toggleSubAdminAllowExam = (ex) => {
    if (!isSuperAdmin) return;
    if (state.config?.subAdminPublishGlobalLocked) {
      return showToast('🔒 القفل الرئيسي للنشر مفعّل على كل الأدمن الفرعيين — افتحه من «المستخدمين» أولاً', 'warning');
    }
    const nextLocked = !ex.subAdminPublishLocked;
    const updatedEx = { ...ex, subAdminPublishLocked: nextLocked, allowSubAdminPublish: !nextLocked, updatedAt: new Date().toISOString() };
    updateState((prev) => ({
      ...prev,
      exams: prev.exams.map((e) => (e.id === ex.id ? updatedEx : e))
    }), { immediate: true });
    broadcastLiveSignal('content_crud', { action: 'upsert_exam', item: updatedEx });
    showToast(!nextLocked ? '🔓 تم فتح نشر/إخفاء هذا الامتحان للأدمن الفرعيين المصرح لهم لحظياً' : '🔒 تم قفل نشر هذا الامتحان على الإدارة الرئيسية (KH) فقط', 'info');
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
      if (ex.isPrivateMaster) {
        showToast('🔒 تم نشر الامتحان الخاص لحساب المذاكرة الشخصي لـ KH فقط (بدون إشعار للطلاب) ✓', 'success');
      } else {
        const subName = state.subjects.find((s) => s.id === ex.subjectId)?.name || '';
        addNotification({ title: `📝 امتحان جديد — ${subName}`, message: `تم نشر «${ex.title}» — اضغط للبدء الآن!`, examId: ex.id });
        showToast('تم نشر الامتحان وإرسال إشعار للطلاب ✓', 'success');
      }
    } else {
      showToast(ex.isPrivateMaster ? 'تم إخفاء الامتحان الخاص عن حساب المذاكرة الشخصي 🔒' : 'تم إخفاء الامتحان وإزالة إشعاره عن الطلاب 🔒', 'info');
    }
  };

  const openScheduleModal = (ex) => {
    if (!canSubPublishExam(ex)) {
      return showToast('🔒 غير مسموح لك بجدولة أو نشر هذا الامتحان', 'warning');
    }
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
    if (!canSubPublishExam(schedExam)) {
      setSchedExam(null);
      return showToast('🔒 غير مسموح لك بجدولة أو نشر هذا الامتحان', 'warning');
    }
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
    const nextPriv = isSuperAdmin ? Boolean(editEx.isPrivateMaster) : Boolean(editEx.isPrivateMaster);
    const effOwner = nextPriv ? 'kh' : (editEx.createdBy || 'kh');
    const ownerRec = effOwner ? state.users?.[effOwner] : null;
    const ownerName = nextPriv ? 'الإدارة الرئيسية KH' : (ownerRec?.fullName || (effOwner === 'kh' ? 'الإدارة الرئيسية KH' : editEx.createdByName || effOwner));
    const patchedFields = {
      title: editEx.title,
      code: editEx.code,
      durationMin: Number(editEx.durationMin) || 20,
      maxAttempts: Number(editEx.maxAttempts) || 0,
      category: editEx.category,
      disableShuffle: Boolean(editEx.disableShuffle),
      ...(isSuperAdmin ? {
        isPrivateMaster: nextPriv,
        allowSubAdminPublish: nextPriv ? false : Boolean(editEx.allowSubAdminPublish),
        createdBy: effOwner,
        createdByName: ownerName
      } : {})
    };
    updateState((prev) => ({
      ...prev,
      exams: prev.exams.map((ex) => (ex.id === editEx.id ? { ...ex, ...patchedFields } : ex)),
      notifications: nextPriv ? (prev.notifications || []).filter((n) => n.examId !== editEx.id) : prev.notifications
    }), { immediate: true });
    const patchedEx = { ...editEx, ...patchedFields };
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

  const saveInlineQuestionEdit = (e) => {
    e.preventDefault();
    if (!qsExam || editQIdx === null || !editQObj) return;
    const cleanOpts = (editQObj.options || []).map((o) => String(o || '').trim()).filter(Boolean);
    if (!editQObj.q?.trim() || cleanOpts.length < 2) return showToast('تأكد من نص السؤال ووجود اختيارين على الأقل', 'warning');
    const updatedItem = {
      ...editQObj,
      q: editQObj.q.trim(),
      options: cleanOpts,
      correct: Math.min(Number(editQObj.correct) || 0, cleanOpts.length - 1),
      topic: (editQObj.topic || 'عام').trim(),
      explanation: (editQObj.explanation || '').trim(),
      groupId: (editQObj.groupId || '').trim(),
      passage: (editQObj.passage || '').trim()
    };
    const updatedQs = (qsExam.questions || []).map((q, i) => (i === editQIdx ? updatedItem : q));
    updateState((prev) => ({
      ...prev,
      exams: prev.exams.map((ex) => (ex.id === qsExam.id ? { ...ex, questions: updatedQs } : ex))
    }), { immediate: true });
    const nextQsEx = { ...qsExam, questions: updatedQs };
    setQsExam(nextQsEx);
    setEditQIdx(null);
    setEditQObj(null);
    broadcastLiveSignal('content_crud', { action: 'upsert_exam', item: nextQsEx });
    showToast('تم حفظ تعديل السؤال ومزامنته لحظياً ✓', 'success');
  };

  const linkQuestionRangeAsGroup = () => {
    if (!qsExam) return;
    const fromNum = Number(grpFrom);
    const toNum = Number(grpTo);
    const total = (qsExam.questions || []).length;
    if (!fromNum || !toNum || fromNum < 1 || toNum > total || fromNum >= toNum) {
      return showToast(`أدخل نطاق أرقام صحيح (من 1 إلى ${total})`, 'warning');
    }
    const gid = `case_${Date.now().toString(36)}`;
    const passText = grpPassage.trim();
    const updatedQs = (qsExam.questions || []).map((q, idx) => {
      const n = idx + 1;
      if (n >= fromNum && n <= toNum) {
        return { ...q, groupId: gid, ...(passText ? { passage: passText } : {}) };
      }
      return q;
    });
    updateState((prev) => ({
      ...prev,
      exams: prev.exams.map((ex) => (ex.id === qsExam.id ? { ...ex, questions: updatedQs } : ex))
    }), { immediate: true });
    const nextQsEx = { ...qsExam, questions: updatedQs };
    setQsExam(nextQsEx);
    setGrpFrom(''); setGrpTo(''); setGrpPassage('');
    broadcastLiveSignal('content_crud', { action: 'upsert_exam', item: nextQsEx });
    showToast(`🔗 تم ربط الأسئلة من #${fromNum} إلى #${toNum} كمجموعة تمرين واحدة بدون خلط داخلي ✓`, 'success');
  };

  const duplicateExam = (ex) => {
    if (!isSuperAdmin && ex.createdBy !== currentUserKey) {
      return showToast('🔒 لا يمكنك نسخ امتحان غير مملوك لك', 'warning');
    }
    const copy = {
      ...JSON.parse(JSON.stringify(ex)),
      id: uid('ex'),
      title: `${ex.title} (نسخة)`,
      isPrivateMaster: false,
      published: false,
      publishAt: '',
      createdBy: isSuperAdmin ? (ex.createdBy || 'kh') : currentUserKey,
      createdByName: isSuperAdmin ? (ex.createdByName || 'الإدارة الرئيسية KH') : (currentUser?.fullName || 'أدمن فرعي'),
      createdAt: new Date().toISOString()
    };
    updateState((prev) => ({ ...prev, exams: [copy, ...(prev.exams || [])] }), { immediate: true });
    broadcastLiveSignal('content_crud', { action: 'upsert_exam', item: copy });
    showToast('تم نسخ الامتحان كمسودة بنجاح ✓', 'success');
  };

  const getTop10ForExam = (examId) => {
    const sandboxSet = new Set((state.config?.qaSandboxUsers || []).map((k) => String(k).toLowerCase()));
    const firstByUser = {};
    (state.attempts || []).filter((a) => a.examId === examId && a.mode !== 'study' && !a.isTestMode).forEach((a) => {
      if (sandboxSet.has(String(a.userKey || '').toLowerCase())) return;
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
  const shown = sortByAcademicOrder(chapFilter === 'all' ? subExams : chapFilter === '__comp__' ? compExams : chapExams.filter((e) => (e.chapters || []).includes(chapFilter)), sub?.chapters || []);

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
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={publishAllTermContent}
              className="px-3.5 py-2 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-400 border border-emerald-500/35 text-xs font-black transition"
              title="إظهار كل شروحات وامتحانات الطلاب فقط (لا يمس امتحاناتك الخاصة السرية)"
            >
              👁️ إظهار كل شروحات وامتحانات الطلاب
            </button>
            <button
              type="button"
              onClick={hideAllTermContent}
              className="px-3.5 py-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-400 border border-rose-500/35 text-xs font-black transition"
              title="إخفاء كل شروحات وامتحانات الطلاب فقط (لا يمس امتحاناتك الخاصة السرية)"
            >
              🔒 إخفاء كل شروحات وامتحانات الطلاب
            </button>
          </div>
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
                      {canSubPublishExam(ex) && <button type="button" onClick={() => togglePublish(ex)} className="px-2.5 py-1.5 rounded-lg bg-emerald-500/20 text-emerald-400 font-black">نشر الآن</button>}
                      {canSubPublishExam(ex) && <button type="button" onClick={() => openScheduleModal(ex)} className="px-2.5 py-1.5 rounded-lg bg-amber-500/20 text-kh-gold font-black">تعديل الموعد</button>}
                      {canSubPublishExam(ex) && <button type="button" onClick={() => updateState((p) => ({ ...p, exams: p.exams.map((x) => (x.id === ex.id ? { ...x, publishAt: '', scheduledNotifSent: false } : x)) }), { immediate: true })} className="px-2.5 py-1.5 rounded-lg bg-rose-500/15 text-rose-400 font-black">إلغاء الجدولة</button>}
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
                  {ex.isPrivateMaster && (
                    <span className="px-2 py-0.5 rounded-lg bg-violet-500/20 text-violet-300 border border-violet-500/40 text-[10px] font-black">
                      🔒 خاص بحسابي الشخصي فقط (سري لـ KH)
                    </span>
                  )}
                  {!isSuperAdmin && (
                    <span className={`px-2 py-0.5 rounded-lg text-[10px] font-black ${canSubPublishExam(ex) ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30' : 'bg-rose-500/15 text-rose-300 border border-rose-500/30'}`}>
                      {canSubPublishExam(ex)
                        ? '🟢 مسموح لك بالنشر/الإخفاء'
                        : state.config?.subAdminPublishGlobalLocked
                        ? '🔒 النشر موقوف للكل من الإدارة الرئيسية'
                        : !currentUser?.permissions?.publish_exams
                        ? '🔒 صلاحية النشر مقفولة عن حسابك'
                        : '🔒 هذا الامتحان مقفول على الإدارة فقط'}
                    </span>
                  )}
                </div>
                <div className="font-black text-sm">{ex.title}</div>
                <div className="text-[11px] font-bold text-slate-400">{(ex.questions || []).length} سؤال • <span className="text-sky-300">👤 المالك: {ex.createdByName || 'الإدارة الرئيسية KH'}</span> • {ex.durationMin} دقيقة • كود: {ex.code}</div>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {canSubPublishExam(ex) && (
                  <button type="button" onClick={() => togglePublish(ex)} className={`px-3 py-1.5 rounded-xl text-xs font-black ${ex.published ? 'bg-slate-200 dark:bg-[#192d35]' : ex.isPrivateMaster ? 'bg-violet-500 text-white' : 'bg-kh-accent text-[#0c171b]'}`}>
                    {ex.published ? 'إخفاء' : ex.isPrivateMaster ? 'نشر لحسابي فقط 🔒' : 'نشر + إشعار'}
                  </button>
                )}
                {isSuperAdmin && (ex.questions || []).length > 0 && (
                  <button type="button" onClick={() => openExtractModal(ex)} className="px-2.5 py-1.5 rounded-xl bg-violet-500/20 hover:bg-violet-500/30 text-violet-300 border border-violet-500/40 text-xs font-black inline-flex items-center gap-1" title="استخراج امتحان مستقل للطلاب بعدد أسئلة عشوائية من هذا الامتحان">
                    <Shuffle className="w-3.5 h-3.5" /><span>سحب للطلاب</span>
                  </button>
                )}
                {isSuperAdmin && !ex.isPrivateMaster && (
                  <button type="button" onClick={() => toggleSubAdminAllowExam(ex)} className={`px-2.5 py-1.5 rounded-xl text-[11px] font-black border ${!isExamItemLocked(ex) ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/35' : 'bg-slate-200/70 dark:bg-[#192d35] text-slate-400 border-slate-300 dark:border-[#243d46]'}`} title="التحكم في صلاحية نشر الأدمن الفرعي لهذا الامتحان">
                    {state.config?.subAdminPublishGlobalLocked ? '🔒 مقفول (القفل الرئيسي)' : !ex.subAdminPublishLocked ? '🔓 نشر الفرعي: مسموح' : '🔒 نشر الفرعي: مقفول'}
                  </button>
                )}
                {canSubPublishExam(ex) && <button type="button" onClick={() => openScheduleModal(ex)} className="px-2.5 py-1.5 rounded-xl bg-amber-500/15 text-kh-gold text-xs font-black inline-flex items-center gap-1"><Clock className="w-3.5 h-3.5" /><span>جدولة</span></button>}
                {(isSuperAdmin || ex.createdBy === currentUserKey) && <button type="button" onClick={() => setEditEx({ ...ex })} className="px-2.5 py-1.5 rounded-xl bg-slate-200 dark:bg-[#192d35] text-xs font-black inline-flex items-center gap-1"><Pencil className="w-3.5 h-3.5" /><span>تعديل</span></button>}
                {(isSuperAdmin || ex.createdBy === currentUserKey) && <button type="button" onClick={() => setQsExam(ex)} className="px-2.5 py-1.5 rounded-xl bg-kh-accent/15 text-kh-accent text-xs font-black inline-flex items-center gap-1"><ListChecks className="w-3.5 h-3.5" /><span>الأسئلة ({(ex.questions || []).length})</span></button>}
                <button type="button" onClick={() => setTop10Exam(ex)} className="px-2.5 py-1.5 rounded-xl bg-amber-500/15 text-kh-gold text-xs font-black inline-flex items-center gap-1"><Trophy className="w-3.5 h-3.5" /><span>Top 10</span></button>
                {(isSuperAdmin || ex.createdBy === currentUserKey) && <button type="button" onClick={() => duplicateExam(ex)} className="p-2 rounded-xl bg-slate-200 dark:bg-[#192d35]" title="نسخ"><Copy className="w-3.5 h-3.5" /></button>}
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
            {isSuperAdmin && (
              <div className="space-y-3">
                <div>
                  <label className="block font-black text-violet-300 mb-1">🔐 نطاق الظهور (عام للطلاب أم خاص بحسابي الشخصي فقط)</label>
                  <select
                    value={editEx.isPrivateMaster ? 'private' : 'public'}
                    onChange={(e) => {
                      const priv = e.target.value === 'private';
                      setEditEx({ ...editEx, isPrivateMaster: priv, ...(priv ? { createdBy: 'kh' } : {}) });
                    }}
                    className="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-violet-500/40 font-bold"
                  >
                    <option value="public">🌍 عام للطلاب (الافتراضي — يظهر للطلاب عند النشر)</option>
                    <option value="private">🔒 خاص بحسابي الشخصي فقط (سري لـ KH — مخفي عن كل الطلاب والفرعيين)</option>
                  </select>
                </div>
                {!editEx.isPrivateMaster && (
                  <div>
                    <label className="block font-black text-kh-gold mb-1">👤 تعيين المالك (الأدمن المسؤول عن هذا الامتحان)</label>
                    <select value={editEx.createdBy || 'kh'} onChange={(e) => setEditEx({ ...editEx, createdBy: e.target.value })} className="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-amber-500/40 font-bold">
                      <option value="kh">👑 الإدارة الرئيسية (KH)</option>
                      {Object.values(state.users || {}).filter((u) => u.role === 'sub_admin').map((sa) => (
                        <option key={sa.userKey} value={sa.userKey}>🛡️ {sa.fullName} (@{sa.username})</option>
                      ))}
                    </select>
                  </div>
                )}
              </div>
            )}
            <label className="flex items-center gap-2 p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/35 font-black cursor-pointer">
              <input type="checkbox" checked={Boolean(editEx.disableShuffle)} onChange={(e) => setEditEx({ ...editEx, disableShuffle: e.target.checked })} />
              <span>🔒 تثبيت ترتيب الأسئلة (إيقاف الخلط لهذا الامتحان بالكامل)</span>
            </label>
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

            {/* V6.0 In-Place Case-Study Group Linker */}
            <div className="p-3 rounded-2xl bg-amber-500/10 border border-amber-500/35 space-y-2">
              <div className="font-black text-kh-gold">🔗 ربط أسئلة متتالية كمجموعة تمرين واحدة (لا تتفرق في الخلط)</div>
              <div className="flex flex-wrap items-center gap-2">
                <input type="number" min="1" value={grpFrom} onChange={(e) => setGrpFrom(e.target.value)} placeholder="من سؤال #" className="w-24 px-2.5 py-1.5 rounded-xl bg-white dark:bg-[#132329] border border-amber-500/35 font-bold" />
                <input type="number" min="1" value={grpTo} onChange={(e) => setGrpTo(e.target.value)} placeholder="إلى سؤال #" className="w-24 px-2.5 py-1.5 rounded-xl bg-white dark:bg-[#132329] border border-amber-500/35 font-bold" />
                <button type="button" onClick={linkQuestionRangeAsGroup} className="px-3.5 py-1.5 rounded-xl bg-kh-gold text-[#0c171b] font-black">ربط المجموعة 🔗</button>
              </div>
              <textarea value={grpPassage} onChange={(e) => setGrpPassage(e.target.value)} rows={2} placeholder="رأس التمرين / البيانات المشتركة (اختياري — ستظهر ثابتة فوق كل سؤال في المجموعة)..." className="w-full px-3 py-1.5 rounded-xl bg-white dark:bg-[#132329] border border-amber-500/30 font-bold" />
            </div>

            {/* V6.0 Instant Question Search */}
            <input
              value={qSearch}
              onChange={(e) => setQSearch(e.target.value)}
              placeholder="🔍 ابحث برأس السؤال أو رقم السؤال أو المبحث..."
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-kh-accent/40 font-bold"
            />

            {/* Inline Question Editor Form */}
            {editQIdx !== null && editQObj && (
              <form onSubmit={saveInlineQuestionEdit} className="p-4 rounded-2xl bg-sky-500/10 border border-sky-500/40 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="font-black text-sky-300">✏️ تعديل السؤال #{editQIdx + 1}</span>
                  <button type="button" onClick={() => { setEditQIdx(null); setEditQObj(null); }} className="text-slate-400 font-black">إلغاء ✕</button>
                </div>
                <textarea value={editQObj.q || ''} onChange={(e) => setEditQObj({ ...editQObj, q: e.target.value })} rows={2} required className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#132329] border border-sky-500/35 font-bold" />
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {(editQObj.options || ['', '', '', '']).map((opt, oi) => (
                    <input key={oi} value={opt} onChange={(e) => setEditQObj({ ...editQObj, options: (editQObj.options || []).map((x, idx) => (idx === oi ? e.target.value : x)) })} placeholder={`الاختيار ${oi + 1}`} className="px-3 py-1.5 rounded-xl bg-white dark:bg-[#132329] border border-slate-200 dark:border-[#243d46] font-bold" />
                  ))}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <select value={editQObj.correct || 0} onChange={(e) => setEditQObj({ ...editQObj, correct: Number(e.target.value) })} className="px-3 py-1.5 rounded-xl bg-white dark:bg-[#132329] border border-emerald-500/40 font-bold">
                    {(editQObj.options || []).map((_, oi) => <option key={oi} value={oi}>✅ الصحيح: الاختيار {oi + 1}</option>)}
                  </select>
                  <input value={editQObj.topic || ''} onChange={(e) => setEditQObj({ ...editQObj, topic: e.target.value })} placeholder="الموضوع / المبحث" className="px-3 py-1.5 rounded-xl bg-white dark:bg-[#132329] border border-slate-200 dark:border-[#243d46] font-bold" />
                </div>
                <input value={editQObj.explanation || ''} onChange={(e) => setEditQObj({ ...editQObj, explanation: e.target.value })} placeholder="شرح الإجابة (اختياري)" className="w-full px-3 py-1.5 rounded-xl bg-white dark:bg-[#132329] border border-slate-200 dark:border-[#243d46] font-bold" />
                <textarea value={editQObj.passage || ''} onChange={(e) => setEditQObj({ ...editQObj, passage: e.target.value })} rows={2} placeholder="بيانات التمرين المشتركة (اختياري)" className="w-full px-3 py-1.5 rounded-xl bg-white dark:bg-[#132329] border border-amber-500/30 font-bold" />
                <button type="submit" className="px-4 py-2 rounded-xl bg-sky-500 text-white font-black">حفظ تعديل السؤال ✓</button>
              </form>
            )}

            <div className="space-y-2 max-h-64 overflow-y-auto custom-scroll">
              {(qsExam.questions || [])
                .map((q, qi) => ({ q, qi }))
                .filter(({ q, qi }) => {
                  const s = qSearch.trim().toLowerCase();
                  if (!s) return true;
                  return String(qi + 1) === s || (q.q || '').toLowerCase().includes(s) || (q.topic || '').toLowerCase().includes(s) || (q.passage || '').toLowerCase().includes(s);
                })
                .map(({ q, qi }) => (
                <div key={qi} className="p-3 rounded-xl bg-slate-50 dark:bg-[#0d181c] border border-slate-200 dark:border-[#213840] flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="font-black">#{qi + 1}: {q.q} {q.groupId && <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-kh-gold text-[10px]">🔗 مجموعة</span>}</div>
                    <div className="text-[11px] text-emerald-400 font-bold mt-0.5">✅ الصحيح: {(q.options || [])[q.correct]} • ({q.topic || 'عام'})</div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button type="button" onClick={() => { setEditQIdx(qi); setEditQObj({ ...q, options: [...(q.options || ['', '', '', ''])] }); }} className="p-1.5 rounded-lg bg-sky-500/15 text-sky-300" title="تعديل السؤال"><Pencil className="w-3.5 h-3.5" /></button>
                    <button type="button" onClick={() => deleteQuestionFromExam(qi)} className="p-1.5 rounded-lg bg-rose-500/15 text-rose-400" title="حذف السؤال"><Trash2 className="w-3.5 h-3.5" /></button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </Modal>

      {/* Modal 5: V5.8 Random Student Exam Extractor */}
      <Modal open={Boolean(extractSrc)} onClose={() => setExtractSrc(null)} title="🎲 سحب امتحان عشوائي للطلاب">
        {extractSrc && (() => {
          const maxQ = (extractSrc.questions || []).length;
          const presets = [15, 20, 30, 40, 50].filter((n) => n < maxQ);
          return (
            <form onSubmit={handleCreateExtractedExam} className="space-y-3.5 text-xs">
              <div className="p-3 rounded-xl bg-violet-500/10 border border-violet-500/35 text-violet-200 font-bold">
                المصدر: <strong>{extractSrc.title}</strong> ({maxQ} سؤال متاح) — سيتم سحب أسئلة عشوائية بدون تكرار وإنشاء امتحان مستقل للطلاب بينما يظل هذا الامتحان الأصلي كما هو.
              </div>
              <div>
                <label className="block font-black mb-1">عنوان الامتحان الجديد للطلاب (بدون كلمة نسخة)</label>
                <input
                  value={extractTitle}
                  onChange={(e) => setExtractTitle(e.target.value)}
                  required
                  placeholder="مثلاً: كويز الفصل الأول — تدريب 1"
                  className="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-slate-200 dark:border-[#243d46] font-bold"
                />
              </div>
              <div>
                <label className="block font-black mb-1">عدد الأسئلة العشوائية (من 1 إلى {maxQ})</label>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="number"
                    min="1"
                    max={maxQ}
                    value={extractCount}
                    onChange={(e) => {
                      const v = Math.max(1, Math.min(maxQ, Number(e.target.value) || 1));
                      setExtractCount(v);
                      setExtractDuration(Math.max(10, Math.round(v * 0.8) || 15));
                    }}
                    className="w-24 px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-violet-500/40 font-latin font-black text-center"
                  />
                  {presets.map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => { setExtractCount(n); setExtractDuration(Math.max(10, Math.round(n * 0.8))); }}
                      className={`px-2.5 py-1.5 rounded-lg font-latin font-black border ${Number(extractCount) === n ? 'bg-violet-500 text-white border-violet-400' : 'bg-slate-100 dark:bg-[#0d181c] border-slate-200 dark:border-[#243d46] text-slate-300'}`}
                    >
                      {n} سؤال
                    </button>
                  ))}
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block font-black mb-1">الكود</label>
                  <input value={extractCode} onChange={(e) => setExtractCode(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-slate-200 dark:border-[#243d46] font-latin font-bold" />
                </div>
                <div>
                  <label className="block font-black mb-1">المدة (دقيقة)</label>
                  <input type="number" min="1" value={extractDuration} onChange={(e) => setExtractDuration(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-slate-200 dark:border-[#243d46] font-bold" />
                </div>
                <div>
                  <label className="block font-black mb-1">التصنيف</label>
                  <select value={extractCategory} onChange={(e) => setExtractCategory(e.target.value)} className="w-full px-2 py-2 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-slate-200 dark:border-[#243d46] font-bold">
                    <option value="chapter">فصل</option>
                    <option value="exam">شامل/فاينل</option>
                  </select>
                </div>
              </div>
              <div className="space-y-1.5">
                <label className="block font-black">حالة النشر عند الإنشاء</label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setExtractPublishNow(false)}
                    className={`p-2.5 rounded-xl border font-black text-right transition ${!extractPublishNow ? 'bg-amber-500/20 text-kh-gold border-amber-500/50' : 'bg-slate-100 dark:bg-[#0d181c] text-slate-400 border-slate-200 dark:border-[#243d46]'}`}
                  >
                    📝 حفظ كمسودة (مخفي حتى أنشره بنفسي)
                  </button>
                  <button
                    type="button"
                    onClick={() => setExtractPublishNow(true)}
                    className={`p-2.5 rounded-xl border font-black text-right transition ${extractPublishNow ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/50' : 'bg-slate-100 dark:bg-[#0d181c] text-slate-400 border-slate-200 dark:border-[#243d46]'}`}
                  >
                    🚀 نشر فوري للطلاب + إشعار
                  </button>
                </div>
              </div>
              <button type="submit" className="w-full py-2.5 rounded-xl bg-kh-accent text-[#0c171b] font-black">
                {extractPublishNow ? `إنشاء ونشر الامتحان (${extractCount} سؤال عشوائي) 🚀` : `إنشاء الامتحان كمسودة (${extractCount} سؤال عشوائي) ✓`}
              </button>
            </form>
          );
        })()}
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
