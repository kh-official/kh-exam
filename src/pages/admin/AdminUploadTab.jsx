import { broadcastLiveSignal } from '../../services/dataService';
import React, { useState } from 'react';
import { UploadCloud, FileUp, Copy, GitMerge, FileCode, PenTool, Plus, Trash2 } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { uid } from '../../utils/crypto';
import { detectSubjectAndChapter } from '../../utils/smartDetect';

const SAMPLE_JSON = JSON.stringify([
  {
    q: 'ينظم القانون التجاري المصري الحالي بموجب القانون رقم:',
    options: ['17 لسنة 1999', '131 لسنة 1948', '12 لسنة 2003', '91 لسنة 2005'],
    correct: 0,
    topic: 'المبحث الأول',
    explanation: 'صدر قانون التجارة المصري الحالي برقم 17 لسنة 1999.'
  }
], null, 2);

export default function AdminUploadTab() {
  const { state, updateState, currentUser, currentUserKey, isSuperAdmin, activeTerm, activeTermSubjects, addNotification, showToast } = useApp();
  const allowedSubIds = !isSuperAdmin && (currentUser?.allowedSubjects || []).length > 0 ? new Set(currentUser.allowedSubjects) : null;
  const scopedSubjects = allowedSubIds ? activeTermSubjects.filter((s) => allowedSubIds.has(s.id)) : activeTermSubjects;
  const [mode, setMode] = useState('json'); // json | html | manual | merge
  const [subId, setSubId] = useState(scopedSubjects[0]?.id || '');
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('chapter');
  const [chapId, setChapId] = useState('ch1');
  const [durationMin, setDurationMin] = useState('');
  const [maxAttempts, setMaxAttempts] = useState(0);
  const [ownerKey, setOwnerKey] = useState('kh');
  const [isPrivateMaster, setIsPrivateMaster] = useState(false);
  const [disableShuffle, setDisableShuffle] = useState(false);
  const [publishNow, setPublishNow] = useState(false);
  const [pubDate, setPubDate] = useState('');
  const [pubTime, setPubTime] = useState('20:00');
  const [jsonText, setJsonText] = useState('');
  const [fileName, setFileName] = useState('');
  const [htmlExtracted, setHtmlExtracted] = useState([]);
  const [saving, setSaving] = useState(false);

  // Inline Manual Question Builder state (Fix #10)
  const [manualQs, setManualQs] = useState([]);
  const [mQText, setMQText] = useState('');
  const [mQOpts, setMQOpts] = useState(['', '', '', '']);
  const [mQCorrect, setMQCorrect] = useState(0);
  const [mQTopic, setMQTopic] = useState('عام');
  const [mQExp, setMQExp] = useState('');

  // Per-Exam / Per-Chapter Merge Counts state (Fix #11)
  // { [examId]: numberOfQuestionsToTake }
  const [mergeCounts, setMergeCounts] = useState({});

  const subObj = scopedSubjects.find((s) => s.id === subId);
  const isTitleDuplicate = title.trim().length > 0 && (state.exams || []).some(
    (ex) => ex.subjectId === subId && (ex.title || '').trim().toLowerCase() === title.trim().toLowerCase()
  );
  const subExamsForMerge = (state.exams || []).filter((e) => e.subjectId === subId && (isSuperAdmin || !e.isPrivateMaster) && (e.questions || []).length > 0);

  const applySmartExamDetect = (rawName, rawText) => {
    let parsed = null;
    try { parsed = JSON.parse(rawText); } catch {}
    const info = detectSubjectAndChapter(rawName, scopedSubjects, parsed, subId);
    if (info.subjectId) setSubId(info.subjectId);
    if (info.category === 'exam') {
      setCategory('exam');
    } else if (info.chapterId) {
      setCategory('chapter');
      setChapId(info.chapterId);
    } else if (info.subjectObj?.chapters?.[0]?.id) {
      setChapId(info.subjectObj.chapters[0].id);
    }
    if (info.suggestedExamTitle) {
      setTitle(info.suggestedExamTitle);
    } else if (!title && rawName) {
      setTitle(rawName.replace(/\.json$/i, ''));
    }
    return info;
  };

  const handleJsonFilePick = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      const txt = String(reader.result || '');
      setJsonText(txt);
      const info = applySmartExamDetect(file.name, txt);
      if (info.subjectObj) {
        const detPart = info.category === 'exam' ? 'شامل/فاينل' : (info.chapterObj?.name || '');
        showToast(`✨ تم التعرف تلقائياً: ${info.subjectObj.name}${detPart ? ` • ${detPart}` : ''} ✓`, 'success');
      } else {
        showToast(`تم تحميل الملف: ${file.name} ✓`, 'success');
      }
    };
    reader.readAsText(file, 'utf-8');
  };

  const handleHtmlFilePick = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      const txt = String(reader.result || '');
      const m = txt.match(/(\[\s*\{\s*["']?(?:q|question|id)["']?[\s\S]*?\}\s*\])/);
      if (m) {
        try {
          const arr = JSON.parse(m[1]);
          setHtmlExtracted(arr);
          if (!title) setTitle(file.name.replace(/\.html?$/i, ''));
          showToast(`تم استخراج ${arr.length} سؤال من ملف HTML ✓`, 'success');
          return;
        } catch {}
      }
      setHtmlExtracted([]);
      showToast('لم يتم العثور على مصفوفة أسئلة JSON داخل ملف HTML هذا', 'warning');
    };
    reader.readAsText(file, 'utf-8');
  };

  const buildPublishAt = () => (!publishNow && pubDate ? `${pubDate}T${pubTime || '20:00'}` : '');

  const saveExamObj = async (normQs, customTitle) => {
    const finalTitle = (customTitle || 'امتحان جديد').trim();
    // Fix #7: Prevent duplicate exam title inside the same subject
    const dup = (state.exams || []).some(
      (ex) => ex.subjectId === subId && (ex.title || '').trim().toLowerCase() === finalTitle.toLowerCase()
    );
    if (dup) {
      return showToast('⛔ يوجد امتحان بنفس هذا الاسم في هذه المادة بالفعل — عدّل الاسم ولو بحرف واحد', 'error');
    }

    setSaving(true);
    try {
      const computedDuration = Number(durationMin) > 0
        ? Number(durationMin)
        : Math.max(10, Math.round(normQs.length * 0.8) || 15);

      const privFlag = isSuperAdmin && Boolean(isPrivateMaster);
      const effectiveOwnerKey = privFlag ? 'kh' : (isSuperAdmin ? (ownerKey || 'kh') : (currentUserKey || 'kh'));
      const effectiveOwnerName = privFlag ? 'الإدارة الرئيسية KH' : (isSuperAdmin ? (state.users?.[ownerKey]?.fullName || 'الإدارة الرئيسية KH') : (currentUser?.fullName || 'أدمن فرعي'));
      const newEx = {
        id: uid('ex'), termId: activeTerm.id, subjectId: subId,
        code: `EX-${Math.floor(100 + Math.random() * 900)}`,
        title: finalTitle, category,
        examType: category === 'exam' ? 'final' : 'chapter',
        chapters: category === 'exam' ? (subObj?.chapters || []).map((c) => c.id) : [chapId],
        durationMin: computedDuration,
        maxAttempts: Number(maxAttempts) || 0,
        isPrivateMaster: privFlag,
        disableShuffle: Boolean(disableShuffle),
        allowSubAdminPublish: false,
        published: isSuperAdmin ? publishNow : false,
        publishAt: isSuperAdmin ? buildPublishAt() : '',
        scheduledNotifSent: false,
        pendingApproval: false,
        createdBy: effectiveOwnerKey,
        createdByName: effectiveOwnerName,
        questions: normQs,
        createdAt: new Date().toISOString()
      };
      updateState((prev) => ({ ...prev, exams: [newEx, ...(prev.exams || [])] }), { immediate: true });
      broadcastLiveSignal('content_crud', { action: 'upsert_exam', item: newEx });
      if (isSuperAdmin && publishNow && !privFlag) {
        addNotification({ title: `📝 امتحان جديد — ${subObj?.name || ''}`, message: `تم نشر «${newEx.title}» (${normQs.length} سؤال) — اضغط للبدء!`, examId: newEx.id });
      }
      setTitle(''); setJsonText(''); setFileName(''); setPubDate(''); setDurationMin('');
      setMergeCounts({}); setHtmlExtracted([]); setManualQs([]);
      showToast(
        privFlag
          ? `🔒 تم حفظ الامتحان الخاص السري «${finalTitle}» (${normQs.length} سؤال) لـ KH فقط بدون إشعار للطلاب ✓`
          : `تم حفظ الامتحان «${finalTitle}» (${normQs.length} سؤال) ومزامنته سحابياً ✓`,
        'success'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleImportJson = (e) => {
    e.preventDefault();
    try {
      const parsed = JSON.parse(jsonText);
      const rawQs = Array.isArray(parsed) ? parsed : (parsed.questions || []);
      if (!rawQs.length) return showToast('ملف JSON لا يحتوي على أسئلة', 'warning');
      const normQs = rawQs.map((q, i) => ({
        id: i + 1, topic: q.topic || 'عام', q: q.q || q.question || q.text || '',
        options: Array.isArray(q.options) ? q.options : ['صواب', 'خطأ'],
        correct: typeof q.correct === 'number' ? q.correct : (typeof q.answer === 'number' ? q.answer : 0),
        explanation: q.explanation || q.note || '',
        ...(q.groupId ? { groupId: String(q.groupId) } : {}),
        ...(q.passage || q.caseText ? { passage: String(q.passage || q.caseText) } : {})
      }));
      saveExamObj(normQs, title.trim() || parsed.title || 'امتحان مستورد');
    } catch { showToast('صيغة JSON غير صحيحة — راجع الأقواس والفواصل', 'error'); }
  };

  const handleAddManualQuestion = (e) => {
    e.preventDefault();
    if (!mQText.trim()) return showToast('اكتب نص السؤال أولاً', 'warning');
    const cleanOpts = mQOpts.map((o) => o.trim()).filter(Boolean);
    if (cleanOpts.length < 2) return showToast('أدخل اختيارين على الأقل', 'warning');
    const qObj = {
      id: manualQs.length + 1,
      q: mQText.trim(),
      options: cleanOpts,
      correct: Math.min(Number(mQCorrect) || 0, cleanOpts.length - 1),
      topic: mQTopic.trim() || 'عام',
      explanation: mQExp.trim()
    };
    setManualQs((prev) => [...prev, qObj]);
    setMQText(''); setMQOpts(['', '', '', '']); setMQCorrect(0); setMQExp('');
    showToast(`تمت إضافة السؤال #${manualQs.length + 1} ✓`, 'info');
  };

  const toggleMergeExam = (ex, checked) => {
    setMergeCounts((prev) => {
      const next = { ...prev };
      if (checked) next[ex.id] = Math.min(10, (ex.questions || []).length);
      else delete next[ex.id];
      return next;
    });
  };

  const totalMergeSelected = Object.values(mergeCounts).reduce((acc, n) => acc + (Number(n) || 0), 0);

  const handleCreateMerged = (e) => {
    e.preventDefault();
    const pickedIds = Object.keys(mergeCounts);
    if (!pickedIds.length) return showToast('اختر امتحاناً واحداً على الأقل للدمج', 'warning');
    const pool = [];
    subExamsForMerge.forEach((ex) => {
      const take = Number(mergeCounts[ex.id] || 0);
      if (take > 0) {
        const shuffledSub = [...(ex.questions || [])].sort(() => Math.random() - 0.5).slice(0, take);
        shuffledSub.forEach((q) => pool.push({ ...q }));
      }
    });
    if (!pool.length) return showToast('حدد عدد الأسئلة المطلوبة لكل فصل/امتحان', 'warning');
    const finalPool = pool.sort(() => Math.random() - 0.5);
    saveExamObj(finalPool, title.trim() || `امتحان شامل — ${subObj?.name || ''}`);
  };

  return (
    <div className="glass-card rounded-3xl p-5 sm:p-6 space-y-5">
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => setMode('json')} className={`px-3.5 py-2 rounded-xl text-xs font-black ${mode === 'json' ? 'bg-kh-accent text-[#0c171b]' : 'bg-slate-100 dark:bg-[#192d35] text-slate-400'}`}>1. رفع JSON ذكي</button>
        <button type="button" onClick={() => setMode('html')} className={`px-3.5 py-2 rounded-xl text-xs font-black inline-flex items-center gap-1 ${mode === 'html' ? 'bg-kh-accent text-[#0c171b]' : 'bg-slate-100 dark:bg-[#192d35] text-slate-400'}`}><FileCode className="w-3.5 h-3.5" /><span>2. استيراد HTML</span></button>
        <button type="button" onClick={() => setMode('manual')} className={`px-3.5 py-2 rounded-xl text-xs font-black inline-flex items-center gap-1 ${mode === 'manual' ? 'bg-kh-accent text-[#0c171b]' : 'bg-slate-100 dark:bg-[#192d35] text-slate-400'}`}><PenTool className="w-3.5 h-3.5" /><span>3. إنشاء يدوي (محرر مباشر)</span></button>
        <button type="button" onClick={() => { setMode('merge'); setCategory('exam'); }} className={`px-3.5 py-2 rounded-xl text-xs font-black inline-flex items-center gap-1 ${mode === 'merge' ? 'bg-kh-gold text-[#0c171b]' : 'bg-slate-100 dark:bg-[#192d35] text-slate-400'}`}><GitMerge className="w-3.5 h-3.5" /><span>4. دمج شامل ذكي</span></button>
      </div>

      {/* Unified Exam Settings (Subject, Category, Chapter, Title, Duration, Max Attempts, Publish / Auto-Schedule) */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-4 rounded-2xl bg-slate-50 dark:bg-[#0d181c] border border-slate-200 dark:border-[#213840]">
        <select value={subId} onChange={(e) => { setSubId(e.target.value); setChapId('ch1'); setMergeCounts({}); }} className="px-3 py-2.5 rounded-xl bg-white dark:bg-[#132329] border border-slate-200 dark:border-[#243d46] text-xs font-bold">
          {scopedSubjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
        <select value={category} onChange={(e) => setCategory(e.target.value)} className="px-3 py-2.5 rounded-xl bg-white dark:bg-[#132329] border border-slate-200 dark:border-[#243d46] text-xs font-bold">
          <option value="chapter">📝 امتحان فصل</option>
          <option value="exam">🏆 امتحان شامل / فاينل</option>
        </select>
        {category === 'chapter' ? (
          <select value={chapId} onChange={(e) => setChapId(e.target.value)} className="px-3 py-2.5 rounded-xl bg-white dark:bg-[#132329] border border-slate-200 dark:border-[#243d46] text-xs font-bold">
            {(subObj?.chapters || []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        ) : (
          <div className="px-3 py-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-kh-gold text-xs font-black flex items-center">🏆 شامل على كل فصول المادة</div>
        )}

        <div className="sm:col-span-3 space-y-1">
          <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="عنوان الامتحان (غير مكرر في المادة)" className={`w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#132329] border text-xs font-bold ${isTitleDuplicate ? 'border-rose-500' : 'border-slate-200 dark:border-[#243d46]'}`} />
          {title.trim().length > 0 && (
            <div className={`text-[10px] font-black ${isTitleDuplicate ? 'text-rose-400' : 'text-emerald-400'}`}>
              {isTitleDuplicate ? '⛔ هذا الاسم مستخدم لامتحان آخر في نفس المادة من قبل — عدّله ولو بحرف واحد' : '✓ اسم الامتحان متاح'}
            </div>
          )}
        </div>

        <div>
          <label className="block text-[10px] font-black text-slate-400 mb-1">⏱️ مدة الامتحان (بالدقائق — اختياري)</label>
          <input type="number" min="1" value={durationMin} onChange={(e) => setDurationMin(e.target.value)} placeholder="تلقائي حسب عدد الأسئلة" className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#132329] border border-slate-200 dark:border-[#243d46] text-xs font-bold" />
        </div>
        <div>
          <label className="block text-[10px] font-black text-slate-400 mb-1">🔁 عدد المحاولات (0 = مفتوح)</label>
          <input type="number" min="0" value={maxAttempts} onChange={(e) => setMaxAttempts(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#132329] border border-slate-200 dark:border-[#243d46] text-xs font-bold" />
        </div>
        {isSuperAdmin && (
          <div className="sm:col-span-2">
            <label className="block text-[11px] font-black text-violet-300 mb-1">🔐 نطاق ظهور الامتحان (عام للطلاب أم سري خاص بحسابي فقط)</label>
            <select
              value={isPrivateMaster ? 'private' : 'public'}
              onChange={(e) => {
                const priv = e.target.value === 'private';
                setIsPrivateMaster(priv);
                if (priv) setOwnerKey('kh');
              }}
              className="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-violet-500/40 text-xs font-bold"
            >
              <option value="public">🌍 عام للطلاب (الافتراضي — يظهر للطلاب عند النشر)</option>
              <option value="private">🔒 خاص بحسابي الشخصي فقط (سري لـ KH — مخفي عن الطلاب والأدمن الفرعيين)</option>
            </select>
          </div>
        )}
        {isSuperAdmin && !isPrivateMaster && (
          <div>
            <label className="block text-[11px] font-black text-kh-gold mb-1">👤 تعيين المالك (الأدمن)</label>
            <select value={ownerKey} onChange={(e) => setOwnerKey(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-amber-500/40 text-xs font-bold">
              <option value="kh">👑 الإدارة الرئيسية (KH)</option>
              {Object.values(state.users || {}).filter((u) => u.role === 'sub_admin').map((sa) => (
                <option key={sa.userKey} value={sa.userKey}>🛡️ {sa.fullName} (@{sa.username})</option>
              ))}
            </select>
          </div>
        )}
        <div className="flex items-end">
          <label className="w-full flex items-center gap-2 p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs font-extrabold cursor-pointer">
            <input type="checkbox" checked={disableShuffle} onChange={(e) => setDisableShuffle(e.target.checked)} />
            <span>🔒 تثبيت ترتيب الأسئلة (بدون خلط)</span>
          </label>
        </div>
        <div className="flex items-end">
          {isSuperAdmin ? (
            <label className={`w-full flex items-center gap-2 p-2.5 rounded-xl text-xs font-extrabold cursor-pointer border ${isPrivateMaster ? 'bg-violet-500/15 border-violet-500/40 text-violet-200' : 'bg-emerald-500/10 border-emerald-500/30'}`}>
              <input type="checkbox" checked={publishNow} onChange={(e) => setPublishNow(e.target.checked)} />
              <span>{isPrivateMaster ? 'نشر لحسابي الشخصي فقط 🔒 (بدون إشعار)' : 'نشر فوري + إشعار'}</span>
            </label>
          ) : (
            <div className="w-full p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-[11px] font-black text-kh-gold text-center">
              🔒 يُرفع كمسودة مخفية أولاً
            </div>
          )}
        </div>

        {isSuperAdmin && !publishNow && (
          <div className="sm:col-span-3 flex flex-wrap items-center gap-2 pt-1">
            <span className="text-[11px] font-black text-kh-gold">⏰ أو جدولة النشر التلقائي (يرسل إشعار تلقائي في الموعد):</span>
            <input type="date" value={pubDate} onChange={(e) => setPubDate(e.target.value)} className="px-3 py-1.5 rounded-xl bg-white dark:bg-[#132329] border border-slate-200 dark:border-[#243d46] text-xs font-bold" />
            <input type="time" value={pubTime} onChange={(e) => setPubTime(e.target.value)} className="px-3 py-1.5 rounded-xl bg-white dark:bg-[#132329] border border-slate-200 dark:border-[#243d46] text-xs font-bold" />
          </div>
        )}
      </div>

      {mode === 'json' && (
        <form onSubmit={handleImportJson} className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="px-4 py-2.5 rounded-xl bg-kh-gold text-[#0c171b] text-xs font-black cursor-pointer inline-flex items-center gap-2">
              <FileUp className="w-4 h-4" /><span>{fileName ? `تم اختيار: ${fileName}` : '📂 اختيار ملف JSON من جهازك'}</span>
              <input type="file" accept=".json,application/json" onChange={handleJsonFilePick} className="hidden" />
            </label>
            <button type="button" onClick={() => { navigator.clipboard?.writeText(SAMPLE_JSON); showToast('تم نسخ قالب JSON ✓', 'info'); }} className="px-3 py-2 rounded-xl bg-slate-200 dark:bg-[#192d35] text-xs font-black inline-flex items-center gap-1"><Copy className="w-3.5 h-3.5" /><span>نسخ قالب JSON</span></button>
          </div>
          <textarea value={jsonText} onChange={(e) => setJsonText(e.target.value)} rows={6} dir="ltr" placeholder="اختر ملف JSON أو الصق الكود هنا..." className="w-full p-3.5 rounded-2xl bg-slate-100 dark:bg-[#0d181c] border border-slate-200 dark:border-[#243d46] font-mono text-xs" />
          <button type="submit" disabled={saving} className="px-6 py-2.5 rounded-xl bg-kh-accent text-[#0c171b] text-sm font-black inline-flex items-center gap-1.5 disabled:opacity-60"><UploadCloud className="w-4 h-4" /><span>{saving ? 'جاري الحفظ والمزامنة...' : 'استيراد وحفظ الامتحان ✓'}</span></button>
        </form>
      )}

      {mode === 'html' && (
        <div className="space-y-3">
          <label className="px-4 py-2.5 rounded-xl bg-kh-gold text-[#0c171b] text-xs font-black cursor-pointer inline-flex items-center gap-2">
            <FileUp className="w-4 h-4" /><span>{fileName ? `ملف HTML: ${fileName}` : '📂 اختيار ملف امتحان HTML لاستخراج أسئلته'}</span>
            <input type="file" accept=".html,.htm" onChange={handleHtmlFilePick} className="hidden" />
          </label>
          {htmlExtracted.length > 0 && <div className="text-xs font-black text-emerald-400">✅ جاهز للاستيراد: {htmlExtracted.length} سؤال</div>}
          <button type="button" disabled={saving || !htmlExtracted.length} onClick={() => saveExamObj(htmlExtracted, title.trim() || 'امتحان HTML مستخرج')} className="px-6 py-2.5 rounded-xl bg-kh-accent text-[#0c171b] text-sm font-black disabled:opacity-40">{saving ? 'جاري الحفظ...' : 'حفظ الامتحان المستخرج ✓'}</button>
        </div>
      )}

      {/* Fix #10: Full Inline Manual Question Builder right inside Tab 3 */}
      {mode === 'manual' && (
        <div className="space-y-4">
          <form onSubmit={handleAddManualQuestion} className="p-4 rounded-2xl bg-slate-50 dark:bg-[#0d181c] border border-kh-accent/35 space-y-2.5">
            <div className="font-black text-xs text-kh-accent">✏️ أضف أسئلة الامتحان هنا مباشرة (المضاف حالياً: {manualQs.length} سؤال)</div>
            <input value={mQText} onChange={(e) => setMQText(e.target.value)} placeholder="نص السؤال..." className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#132329] border border-slate-200 dark:border-[#243d46] text-xs font-bold" />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {mQOpts.map((opt, idx) => (
                <input key={idx} value={opt} onChange={(e) => setMQOpts((prev) => prev.map((x, i) => (i === idx ? e.target.value : x)))} placeholder={`الاختيار ${idx + 1}${idx < 2 ? ' (مطلوب)' : ' (اختياري لأسئلة صح/خطأ)'}`} className="px-3 py-2 rounded-xl bg-white dark:bg-[#132329] border border-slate-200 dark:border-[#243d46] text-xs font-bold" />
              ))}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <select value={mQCorrect} onChange={(e) => setMQCorrect(Number(e.target.value))} className="px-3 py-2 rounded-xl bg-white dark:bg-[#132329] border border-emerald-500/40 text-xs font-bold">
                <option value={0}>✅ الإجابة الصحيحة: الاختيار 1</option>
                <option value={1}>✅ الإجابة الصحيحة: الاختيار 2</option>
                <option value={2}>✅ الإجابة الصحيحة: الاختيار 3</option>
                <option value={3}>✅ الإجابة الصحيحة: الاختيار 4</option>
              </select>
              <input value={mQTopic} onChange={(e) => setMQTopic(e.target.value)} placeholder="المبحث / الموضوع (مثلاً: المبحث الأول)" className="px-3 py-2 rounded-xl bg-white dark:bg-[#132329] border border-slate-200 dark:border-[#243d46] text-xs font-bold" />
            </div>
            <input value={mQExp} onChange={(e) => setMQExp(e.target.value)} placeholder="شرح الإجابة (اختياري — يظهر للطالب في وضع المذاكرة)" className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#132329] border border-slate-200 dark:border-[#243d46] text-xs font-bold" />
            <button type="submit" className="px-4 py-2 rounded-xl bg-emerald-500/20 text-emerald-400 border border-emerald-500/40 text-xs font-black inline-flex items-center gap-1">
              <Plus className="w-3.5 h-3.5" /><span>إضافة السؤال للقائمة</span>
            </button>
          </form>

          {manualQs.length > 0 && (
            <div className="space-y-2 max-h-56 overflow-y-auto custom-scroll">
              {manualQs.map((q, idx) => (
                <div key={idx} className="p-3 rounded-xl bg-slate-50 dark:bg-[#0d181c] border border-slate-200 dark:border-[#213840] flex items-start justify-between gap-2 text-xs">
                  <div>
                    <div className="font-black">س{idx + 1}: {q.q}</div>
                    <div className="text-[11px] font-bold text-emerald-400 mt-0.5">✅ الصحيح: {q.options[q.correct]} ({q.topic})</div>
                  </div>
                  <button type="button" onClick={() => setManualQs((prev) => prev.filter((_, i) => i !== idx))} className="p-1.5 rounded-lg bg-rose-500/15 text-rose-400 shrink-0"><Trash2 className="w-3.5 h-3.5" /></button>
                </div>
              ))}
            </div>
          )}

          <button type="button" disabled={saving || !manualQs.length} onClick={() => saveExamObj(manualQs, title.trim() || 'امتحان يدوي جديد')} className="px-6 py-2.5 rounded-xl bg-kh-accent text-[#0c171b] text-sm font-black disabled:opacity-40">
            {saving ? 'جاري الحفظ والمزامنة...' : `حفظ الامتحان بالكامل (${manualQs.length} سؤال) ✓`}
          </button>
        </div>
      )}

      {/* Fix #11: Smart Per-Chapter/Exam Question Count Merge Builder */}
      {mode === 'merge' && (
        <form onSubmit={handleCreateMerged} className="space-y-3">
          <div className="text-xs font-black text-kh-gold">حدد الامتحانات / الفصول واختار عدد الأسئلة اللي عايز تاخدها من كل واحد بدقة:</div>
          <div className="space-y-2 max-h-64 overflow-y-auto custom-scroll p-3 rounded-2xl bg-slate-50 dark:bg-[#0d181c] border border-slate-200 dark:border-[#243d46]">
            {subExamsForMerge.map((ex) => {
              const maxQ = (ex.questions || []).length;
              const isPicked = Object.prototype.hasOwnProperty.call(mergeCounts, ex.id);
              return (
                <div key={ex.id} className={`p-2.5 rounded-xl border flex flex-wrap items-center justify-between gap-2 text-xs ${isPicked ? 'bg-kh-accent/10 border-kh-accent/40' : 'border-transparent'}`}>
                  <label className="flex items-center gap-2 font-bold cursor-pointer flex-1 min-w-[180px]">
                    <input type="checkbox" checked={isPicked} onChange={(e) => toggleMergeExam(ex, e.target.checked)} />
                    <span>{ex.title}</span>
                    <span className="text-[10px] font-latin text-slate-400">(المتاح: {maxQ})</span>
                  </label>
                  {isPicked && (
                    <div className="flex items-center gap-1.5">
                      <span className="text-[11px] font-black text-kh-accent">عدد الأسئلة:</span>
                      <input
                        type="number"
                        min="1"
                        max={maxQ}
                        value={mergeCounts[ex.id]}
                        onChange={(e) => {
                          const v = Math.max(1, Math.min(maxQ, Number(e.target.value) || 1));
                          setMergeCounts((prev) => ({ ...prev, [ex.id]: v }));
                        }}
                        className="w-20 px-2 py-1 rounded-lg bg-white dark:bg-[#132329] border border-kh-accent/40 text-center font-black font-latin"
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs font-black">
            <span>📊 إجمالي الأسئلة المختارة في الامتحان الشامل:</span>
            <span className="text-base font-latin text-kh-gold">{totalMergeSelected} سؤال</span>
          </div>
          <button type="submit" disabled={saving || totalMergeSelected === 0} className="px-6 py-2.5 rounded-xl bg-kh-gold text-[#0c171b] text-sm font-black disabled:opacity-40">
            {saving ? 'جاري الحفظ والمزامنة...' : `إنشاء الامتحان الشامل المدمج (${totalMergeSelected} سؤال) ✓`}
          </button>
        </form>
      )}
    </div>
  );
}
