import React, { useState } from 'react';
import { UploadCloud, FileUp, Copy, GitMerge, FileCode, PenTool } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { uid } from '../../utils/crypto';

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
  const { state, updateState, activeTerm, activeTermSubjects, addNotification, showToast } = useApp();
  const [mode, setMode] = useState('json'); // json | html | manual | merge
  const [subId, setSubId] = useState(activeTermSubjects[0]?.id || '');
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('chapter');
  const [chapId, setChapId] = useState('ch1');
  const [publishNow, setPublishNow] = useState(false);
  const [pubDate, setPubDate] = useState('');
  const [pubTime, setPubTime] = useState('20:00');
  const [jsonText, setJsonText] = useState('');
  const [fileName, setFileName] = useState('');
  const [htmlExtracted, setHtmlExtracted] = useState([]);
  const [mergeSelected, setMergeSelected] = useState([]);
  const [mergeLimit, setMergeLimit] = useState(30);

  const subObj = activeTermSubjects.find((s) => s.id === subId);
  const subExamsForMerge = (state.exams || []).filter((e) => e.subjectId === subId && (e.questions || []).length > 0);

  const handleJsonFilePick = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      setJsonText(String(reader.result || ''));
      if (!title) setTitle(file.name.replace(/\.json$/i, ''));
      showToast(`تم تحميل الملف: ${file.name} ✓`, 'success');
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

  const saveExamObj = (normQs, customTitle) => {
    const newEx = {
      id: uid('ex'), termId: activeTerm.id, subjectId: subId,
      code: `EX-${Math.floor(100 + Math.random() * 900)}`,
      title: customTitle || 'امتحان جديد', category,
      examType: category === 'exam' ? 'final' : 'chapter',
      chapters: category === 'exam' ? (subObj?.chapters || []).map((c) => c.id) : [chapId],
      durationMin: Math.max(10, Math.round(normQs.length * 0.8) || 15),
      maxAttempts: 0, published: publishNow, publishAt: buildPublishAt(),
      pendingApproval: false, questions: normQs, createdAt: new Date().toISOString()
    };
    updateState((prev) => ({ ...prev, exams: [newEx, ...(prev.exams || [])] }));
    if (publishNow) {
      addNotification({ title: `📝 امتحان جديد — ${subObj?.name || ''}`, message: `تم نشر «${newEx.title}» (${normQs.length} سؤال) — اضغط للبدء!`, examId: newEx.id });
    }
    setTitle(''); setJsonText(''); setFileName(''); setPubDate(''); setMergeSelected([]); setHtmlExtracted([]);
    showToast(`تم حفظ الامتحان (${normQs.length} سؤال) بنجاح ✓`, 'success');
  };

  const handleImportJson = (e) => {
    e.preventDefault();
    try {
      const parsed = JSON.parse(jsonText);
      const rawQs = Array.isArray(parsed) ? parsed : (parsed.questions || []);
      if (!rawQs.length) return showToast('ملف JSON لا يحتوي على أسئلة', 'warning');
      const normQs = rawQs.map((q, i) => ({
        id: i + 1, topic: q.topic || 'عام', q: q.q || q.question || q.text || '',
        options: Array.isArray(q.options) ? q.options : ['صح', 'خطأ'],
        correct: typeof q.correct === 'number' ? q.correct : (typeof q.answer === 'number' ? q.answer : 0),
        explanation: q.explanation || q.note || ''
      }));
      saveExamObj(normQs, title.trim() || parsed.title || 'امتحان مستورد');
    } catch { showToast('صيغة JSON غير صحيحة — راجع الأقواس والفواصل', 'error'); }
  };

  const handleCreateMerged = (e) => {
    e.preventDefault();
    const pool = [];
    subExamsForMerge.filter((ex) => mergeSelected.includes(ex.id)).forEach((ex) => (ex.questions || []).forEach((q) => pool.push({ ...q })));
    if (!pool.length) return showToast('اختر امتحاناً واحداً على الأقل للدمج', 'warning');
    const shuffled = pool.sort(() => Math.random() - 0.5).slice(0, Math.max(1, Number(mergeLimit) || pool.length));
    saveExamObj(shuffled, title.trim() || `امتحان شامل — ${subObj?.name || ''}`);
  };

  return (
    <div className="glass-card rounded-3xl p-5 sm:p-6 space-y-5">
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => setMode('json')} className={`px-3.5 py-2 rounded-xl text-xs font-black ${mode === 'json' ? 'bg-kh-accent text-[#0c171b]' : 'bg-slate-100 dark:bg-[#192d35] text-slate-400'}`}>1. رفع JSON ذكي</button>
        <button type="button" onClick={() => setMode('html')} className={`px-3.5 py-2 rounded-xl text-xs font-black inline-flex items-center gap-1 ${mode === 'html' ? 'bg-kh-accent text-[#0c171b]' : 'bg-slate-100 dark:bg-[#192d35] text-slate-400'}`}><FileCode className="w-3.5 h-3.5" /><span>2. استيراد HTML</span></button>
        <button type="button" onClick={() => setMode('manual')} className={`px-3.5 py-2 rounded-xl text-xs font-black inline-flex items-center gap-1 ${mode === 'manual' ? 'bg-kh-accent text-[#0c171b]' : 'bg-slate-100 dark:bg-[#192d35] text-slate-400'}`}><PenTool className="w-3.5 h-3.5" /><span>3. إنشاء يدوي</span></button>
        <button type="button" onClick={() => { setMode('merge'); setCategory('exam'); }} className={`px-3.5 py-2 rounded-xl text-xs font-black inline-flex items-center gap-1 ${mode === 'merge' ? 'bg-kh-gold text-[#0c171b]' : 'bg-slate-100 dark:bg-[#192d35] text-slate-400'}`}><GitMerge className="w-3.5 h-3.5" /><span>4. دمج شامل</span></button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-4 rounded-2xl bg-slate-50 dark:bg-[#0d181c] border border-slate-200 dark:border-[#213840]">
        <select value={subId} onChange={(e) => { setSubId(e.target.value); setChapId('ch1'); setMergeSelected([]); }} className="px-3 py-2.5 rounded-xl bg-white dark:bg-[#132329] border border-slate-200 dark:border-[#243d46] text-xs font-bold">
          {activeTermSubjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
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
        <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="عنوان الامتحان" className="sm:col-span-3 px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#132329] border border-slate-200 dark:border-[#243d46] text-xs font-bold" />
        <label className="sm:col-span-3 flex items-center gap-2 text-xs font-extrabold cursor-pointer">
          <input type="checkbox" checked={publishNow} onChange={(e) => setPublishNow(e.target.checked)} />
          <span>نشر الامتحان فوراً للطلاب + إرسال إشعار</span>
        </label>
        {!publishNow && (
          <div className="sm:col-span-3 flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-black text-kh-gold">⏰ أو جدولة النشر التلقائي الدائم:</span>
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
          <button type="submit" className="px-6 py-2.5 rounded-xl bg-kh-accent text-[#0c171b] text-sm font-black inline-flex items-center gap-1.5"><UploadCloud className="w-4 h-4" /><span>استيراد وحفظ الامتحان ✓</span></button>
        </form>
      )}

      {mode === 'html' && (
        <div className="space-y-3">
          <label className="px-4 py-2.5 rounded-xl bg-kh-gold text-[#0c171b] text-xs font-black cursor-pointer inline-flex items-center gap-2">
            <FileUp className="w-4 h-4" /><span>{fileName ? `ملف HTML: ${fileName}` : '📂 اختيار ملف امتحان HTML لاستخراج أسئلته'}</span>
            <input type="file" accept=".html,.htm" onChange={handleHtmlFilePick} className="hidden" />
          </label>
          {htmlExtracted.length > 0 && <div className="text-xs font-black text-emerald-400">✅ جاهز للاستيراد: {htmlExtracted.length} سؤال</div>}
          <button type="button" disabled={!htmlExtracted.length} onClick={() => saveExamObj(htmlExtracted, title.trim() || 'امتحان HTML مستخرج')} className="px-6 py-2.5 rounded-xl bg-kh-accent text-[#0c171b] text-sm font-black disabled:opacity-40">حفظ الامتحان المستخرج ✓</button>
        </div>
      )}

      {mode === 'manual' && (
        <div className="space-y-3">
          <p className="text-xs font-bold text-slate-400">أنشئ امتحاناً فارغاً ثم أضف أسئلته بسهولة من زر «الأسئلة» في تبويب الامتحانات والنشر.</p>
          <button type="button" onClick={() => saveExamObj([], title.trim() || 'امتحان يدوي جديد')} className="px-6 py-2.5 rounded-xl bg-kh-accent text-[#0c171b] text-sm font-black">إنشاء الامتحان اليدوي الآن ✓</button>
        </div>
      )}

      {mode === 'merge' && (
        <form onSubmit={handleCreateMerged} className="space-y-3">
          <div className="space-y-1.5 max-h-48 overflow-y-auto custom-scroll p-3 rounded-2xl bg-slate-50 dark:bg-[#0d181c] border border-slate-200 dark:border-[#243d46]">
            {subExamsForMerge.map((ex) => (
              <label key={ex.id} className="flex items-center justify-between gap-2 text-xs font-bold cursor-pointer py-1">
                <span className="flex items-center gap-2"><input type="checkbox" checked={mergeSelected.includes(ex.id)} onChange={(e) => setMergeSelected((p) => (e.target.checked ? [...p, ex.id] : p.filter((x) => x !== ex.id)))} /><span>{ex.title}</span></span>
                <span className="text-kh-gold font-latin">{(ex.questions || []).length} سؤال</span>
              </label>
            ))}
          </div>
          <div className="flex items-center gap-3">
            <label className="text-xs font-bold">عدد الأسئلة المطلوبة:</label>
            <input type="number" min="1" value={mergeLimit} onChange={(e) => setMergeLimit(e.target.value)} className="w-24 px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-slate-200 dark:border-[#243d46] text-xs font-black text-center" />
          </div>
          <button type="submit" className="px-6 py-2.5 rounded-xl bg-kh-gold text-[#0c171b] text-sm font-black">إنشاء الامتحان الشامل المدمج ✓</button>
        </form>
      )}
    </div>
  );
}
