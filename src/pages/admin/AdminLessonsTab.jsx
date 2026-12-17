import React, { useState } from 'react';
import { Plus, Trash2, Eye, FolderOpen, FileUp, Pencil } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import Modal from '../../components/common/Modal';
import { uid } from '../../utils/crypto';

export default function AdminLessonsTab() {
  const { state, updateState, activeTerm, activeTermSubjects, addNotification, showToast, openLesson } = useApp();
  const [selectedSubId, setSelectedSubId] = useState(null);
  const [chapFilter, setChapFilter] = useState('all');
  const [showAdd, setShowAdd] = useState(false);
  const [editingId, setEditingId] = useState(null);

  const [fSub, setFSub] = useState(activeTermSubjects[0]?.id || '');
  const [fChap, setFChap] = useState(activeTermSubjects[0]?.chapters?.[0]?.id || '');
  const [fTitle, setFTitle] = useState('');
  const [fPdfUrl, setFPdfUrl] = useState('');
  const [fPdfLabel, setFPdfLabel] = useState('');
  const [fText, setFText] = useState('');
  const [fLinkedIds, setFLinkedIds] = useState([]);
  const [fRequireGate, setFRequireGate] = useState(false);
  const [showAllSubExams, setShowAllSubExams] = useState(false);
  const [fPublished, setFPublished] = useState(true);

  const [ghOpen, setGhOpen] = useState(false);
  const [ghPath, setGhPath] = useState('pdfs');
  const [ghItems, setGhItems] = useState([]);
  const [ghLoading, setGhLoading] = useState(false);

  const termLessons = (state.lessons || []).filter((l) => l.termId === activeTerm?.id);

  const openEditLesson = (l) => {
    setEditingId(l.id);
    setFSub(l.subjectId);
    setFChap(l.chapterId || '');
    setFTitle(l.title || '');
    setFPdfUrl(l.pdfUrl || '');
    setFPdfLabel(l.pdfUrl?.startsWith('data:') ? '✅ ملف PDF مرفوع محفوظ حالياً' : '');
    setFText(l.contentText || '');
    setFLinkedIds(l.linkedExamIds || []);
    setFRequireGate(Boolean(l.requireGate));
    setFPublished(Boolean(l.published));
    setShowAdd(true);
  };

  const resetForm = () => {
    setEditingId(null); setFTitle(''); setFPdfUrl(''); setFPdfLabel(''); setFText(''); setFLinkedIds([]); setFRequireGate(false); setShowAdd(false);
  };

  const browseGithubPdfs = async (path = 'pdfs') => {
    setGhOpen(true); setGhPath(path); setGhLoading(true);
    try {
      const repo = state.config.githubRepo || 'kh-official/kh-exam';
      const res = await fetch(`https://api.github.com/repos/${repo}/contents/${path}`, { cache: 'no-store' });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const data = await res.json();
      setGhItems(Array.isArray(data) ? data.filter((x) => x.type === 'dir' || /\.pdf$/i.test(x.name)) : []);
    } catch {
      setGhItems([]);
      showToast('تعذر الاتصال بـ GitHub (تأكد من الاتصال بالإنترنت)', 'warning');
    } finally { setGhLoading(false); }
  };

  const handleDirectPdfUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 1.5 * 1024 * 1024) return showToast('حجم الملف أكبر من 1.5 MB — ارفعه في مجلد public/pdfs/ واختره من زر GitHub', 'warning');
    const reader = new FileReader();
    reader.onload = () => {
      setFPdfUrl(String(reader.result || ''));
      setFPdfLabel(`✅ ملف مرفوع: ${file.name} (${Math.round(file.size / 1024)} KB)`);
    };
    reader.readAsDataURL(file);
  };

  const handleSaveLesson = (e) => {
    e.preventDefault();
    if (!fTitle.trim() || (!fPdfUrl.trim() && !fText.trim())) return showToast('أدخل العنوان وملف PDF أو الشرح النصي', 'warning');
    if (editingId) {
      updateState((prev) => ({
        ...prev,
        lessons: prev.lessons.map((l) => l.id === editingId ? {
          ...l, subjectId: fSub, chapterId: fChap, title: fTitle.trim(), pdfUrl: fPdfUrl.trim(),
          contentText: fText.trim(), linkedExamIds: fLinkedIds, requireGate: fRequireGate && fLinkedIds.length > 0, published: fPublished, updatedAt: new Date().toISOString()
        } : l)
      }));
      showToast('تم حفظ تعديلات الشرح بنجاح ✓', 'success');
    } else {
      const newLes = {
        id: uid('les'), termId: activeTerm.id, subjectId: fSub, chapterId: fChap,
        title: fTitle.trim(), pdfUrl: fPdfUrl.trim(), contentText: fText.trim(),
        linkedExamIds: fLinkedIds, requireGate: fRequireGate && fLinkedIds.length > 0,
        published: fPublished, createdBy: 'kh', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString()
      };
      updateState((prev) => ({ ...prev, lessons: [newLes, ...(prev.lessons || [])] }));
      if (fPublished) {
        const sName = state.subjects.find((s) => s.id === fSub)?.name || '';
        addNotification({ title: `📚 شرح جديد — ${sName}`, message: `تم نشر شرح «${newLes.title}» — اضغط للقراءة الآن!`, lessonId: newLes.id });
      }
      showToast(fPublished ? 'تمت إضافة الشرح وإرسال إشعار للطلاب ✓' : 'تم حفظ الشرح كمسودة ✓', 'success');
    }
    resetForm();
  };

  const togglePublish = (l) => {
    const nextPub = !l.published;
    updateState((prev) => ({ ...prev, lessons: prev.lessons.map((x) => (x.id === l.id ? { ...x, published: nextPub, updatedAt: new Date().toISOString() } : x)) }));
    if (nextPub) {
      const sName = state.subjects.find((s) => s.id === l.subjectId)?.name || '';
      addNotification({ title: `📚 شرح جديد — ${sName}`, message: `تم نشر شرح «${l.title}» — اضغط للقراءة الآن!`, lessonId: l.id });
      showToast('تم إظهار الشرح وإرسال إشعار للطلاب ✓', 'success');
    }
  };

  const formSubObj = activeTermSubjects.find((s) => s.id === fSub);
  const allSubExams = (state.exams || []).filter((e) => e.subjectId === fSub);
  const cascadedExams = (!fChap || showAllSubExams) ? allSubExams : allSubExams.filter((e) => (e.chapters || []).includes(fChap));

  return (
    <div className="space-y-4">
      <div className="glass-card rounded-2xl p-4 flex flex-wrap items-center justify-between gap-2">
        <div className="text-sm font-black">📚 تنظيم الشرح والملخصات (PDF) — الترم النشط ({termLessons.length})</div>
        <button type="button" onClick={() => { if (showAdd) resetForm(); else setShowAdd(true); }} className="px-4 py-2 rounded-xl bg-kh-accent text-[#0c171b] text-xs font-black inline-flex items-center gap-1">
          <Plus className="w-4 h-4" /><span>{showAdd ? 'إغلاق النموذج' : 'إضافة شرح / PDF جديد'}</span>
        </button>
      </div>

      {showAdd && (
        <form onSubmit={handleSaveLesson} className="glass-card rounded-2xl p-5 space-y-3 border border-kh-accent/40">
          <div className="font-black text-xs text-kh-accent">{editingId ? '✏️ تعديل شرح موجود' : '+ إضافة شرح / PDF جديد'}</div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <select value={fSub} onChange={(e) => { const ns = activeTermSubjects.find((s) => s.id === e.target.value); setFSub(e.target.value); setFChap(ns?.chapters?.[0]?.id || ''); setFLinkedIds([]); }} className="px-3 py-2.5 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-slate-200 dark:border-[#243d46] text-xs font-bold">
              {activeTermSubjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
            <select value={fChap} onChange={(e) => { setFChap(e.target.value); setFLinkedIds([]); }} className="px-3 py-2.5 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-slate-200 dark:border-[#243d46] text-xs font-bold">
              <option value="">— عام للمادة —</option>
              {(formSubObj?.chapters || []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
          <input value={fTitle} onChange={(e) => setFTitle(e.target.value)} required placeholder="عنوان الشرح" className="w-full px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-slate-200 dark:border-[#243d46] text-xs font-bold" />

          <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-[#0d181c] border border-slate-200 dark:border-[#243d46] space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-black text-kh-accent">📄 ملف الـ PDF:</span>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => browseGithubPdfs('pdfs')} className="px-3 py-1.5 rounded-xl bg-kh-gold text-[#0c171b] text-[11px] font-black inline-flex items-center gap-1"><FolderOpen className="w-3.5 h-3.5" /><span>استعراض pdfs من GitHub</span></button>
                <label className="px-3 py-1.5 rounded-xl bg-kh-accent/15 text-kh-accent text-[11px] font-black cursor-pointer inline-flex items-center gap-1"><FileUp className="w-3.5 h-3.5" /><span>رفع مباشر (≤ 1.5 MB)</span><input type="file" accept="application/pdf" onChange={handleDirectPdfUpload} className="hidden" /></label>
              </div>
            </div>
            {fPdfLabel && <div className="text-[11px] font-black text-emerald-400">{fPdfLabel}</div>}
            <input value={fPdfUrl.startsWith('data:') ? '' : fPdfUrl} onChange={(e) => { setFPdfUrl(e.target.value); setFPdfLabel(''); }} dir="ltr" placeholder="أو اكتب مسار الملف مباشرة: pdfs/..." className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#132329] border border-slate-200 dark:border-[#243d46] text-xs font-latin" />
          </div>

          <textarea value={fText} onChange={(e) => setFText(e.target.value)} rows={3} placeholder="شرح نصي / ملخص (اختياري)" className="w-full px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-slate-200 dark:border-[#243d46] text-xs font-bold" />

          <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-[#0d181c] border border-slate-200 dark:border-[#243d46] space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-black text-kh-gold">🔗 ربط بامتحانات {fChap && !showAllSubExams ? `(${formSubObj?.chapters?.find((c) => c.id === fChap)?.name || 'الفصل المحدد'} فقط)` : '(كل امتحانات المادة)'}:</span>
              {fChap && <button type="button" onClick={() => setShowAllSubExams(!showAllSubExams)} className="text-[10px] font-black text-kh-accent hover:underline">{showAllSubExams ? 'إظهار الفصل المحدد فقط' : 'إظهار كل امتحانات المادة'}</button>}
            </div>
            {cascadedExams.map((ex) => (
              <label key={ex.id} className="flex items-center gap-2 text-xs font-bold cursor-pointer">
                <input type="checkbox" checked={fLinkedIds.includes(ex.id)} onChange={(e) => setFLinkedIds((prev) => (e.target.checked ? [...prev, ex.id] : prev.filter((x) => x !== ex.id)))} />
                <span>{ex.title} {!ex.published && <span className="text-amber-400">(مخفي — يُفتح بعد الشرح)</span>}</span>
              </label>
            ))}
          </div>

          <label className="flex items-center gap-2 p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs font-extrabold cursor-pointer">
            <input type="checkbox" checked={fRequireGate} onChange={(e) => setFRequireGate(e.target.checked)} />
            <span>🔐 بوابة دراسة إلزامية (Study Gate): لا يُفتح الامتحان المرتبط إلا بعد إتمام الطالب قراءة هذا الشرح</span>
          </label>
          <label className="flex items-center gap-2 text-xs font-extrabold cursor-pointer">
            <input type="checkbox" checked={fPublished} onChange={(e) => setFPublished(e.target.checked)} />
            <span>نشر للطلاب فوراً + إرسال إشعار تلقائي</span>
          </label>
          <button type="submit" className="px-5 py-2.5 rounded-xl bg-kh-accent text-[#0c171b] text-xs font-black">{editingId ? 'حفظ التعديلات ✓' : 'حفظ الشرح ✓'}</button>
        </form>
      )}

      {!selectedSubId ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
          {activeTermSubjects.map((sub) => {
            const subLes = termLessons.filter((l) => l.subjectId === sub.id);
            return (
              <div key={sub.id} className="glass-card rounded-3xl p-5 flex flex-col justify-between gap-4 hover:border-kh-accent/60 transition">
                <div><h3 className="font-black text-base">{sub.name}</h3><div className="text-[11px] font-bold text-slate-400 mt-1">{(sub.chapters || []).length} فصول • {subLes.length} شروحات مضافة</div></div>
                <button type="button" onClick={() => { setSelectedSubId(sub.id); setChapFilter('all'); }} className="w-full py-2.5 rounded-xl bg-kh-accent text-[#0c171b] text-xs font-black">تنظيم شروحات المادة ←</button>
              </div>
            );
          })}
        </div>
      ) : (() => {
        const sub = activeTermSubjects.find((s) => s.id === selectedSubId);
        const subLes = termLessons.filter((l) => l.subjectId === selectedSubId);
        const shown = chapFilter === 'all' ? subLes : subLes.filter((l) => l.chapterId === chapFilter);
        return (
          <div className="space-y-4">
            <div className="flex items-center gap-2.5">
              <button type="button" onClick={() => setSelectedSubId(null)} className="px-3 py-2 rounded-xl glass-card text-xs font-black">→ كل المواد</button>
              <div className="font-black text-base">{sub?.name}</div>
            </div>
            <div className="flex items-center gap-2 overflow-x-auto pb-1 custom-scroll">
              <button type="button" onClick={() => setChapFilter('all')} className={`shrink-0 px-3.5 py-2 rounded-xl text-xs font-black ${chapFilter === 'all' ? 'bg-kh-accent text-[#0c171b]' : 'glass-card text-slate-400'}`}>كل الفصول ({subLes.length})</button>
              {(sub?.chapters || []).map((ch) => (
                <button key={ch.id} type="button" onClick={() => setChapFilter(ch.id)} className={`shrink-0 px-3.5 py-2 rounded-xl text-xs font-black ${chapFilter === ch.id ? 'bg-kh-accent text-[#0c171b]' : 'glass-card text-slate-400'}`}>{ch.name} ({subLes.filter((l) => l.chapterId === ch.id).length})</button>
              ))}
            </div>
            <div className="space-y-2.5">
              {shown.map((l) => (
                <div key={l.id} className="glass-card rounded-2xl p-4 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-black text-sm">{l.title}</div>
                    <div className="text-[11px] font-bold text-slate-400">{l.published ? '👁️ ظاهر للطلاب' : '🔒 مخفي'} • مرتبط بـ {(l.linkedExamIds || []).length} امتحانات {l.requireGate ? '• 🔐 بوابة إلزامية' : ''}</div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button type="button" onClick={() => openLesson(l.id)} className="px-3 py-1.5 rounded-xl bg-sky-500/15 text-sky-300 text-xs font-black inline-flex items-center gap-1"><Eye className="w-3.5 h-3.5" /><span>معاينة</span></button>
                    <button type="button" onClick={() => openEditLesson(l)} className="px-3 py-1.5 rounded-xl bg-slate-200 dark:bg-[#192d35] text-xs font-black inline-flex items-center gap-1"><Pencil className="w-3.5 h-3.5" /><span>تعديل</span></button>
                    <button type="button" onClick={() => togglePublish(l)} className={`px-3 py-1.5 rounded-xl text-xs font-black ${l.published ? 'bg-amber-500/15 text-kh-gold' : 'bg-emerald-500/15 text-emerald-400'}`}>{l.published ? 'إخفاء 🔒' : 'إظهار + إشعار 👁️'}</button>
                    <button type="button" onClick={() => updateState((p) => ({ ...p, lessons: p.lessons.filter((x) => x.id !== l.id) }))} className="p-2 rounded-xl bg-rose-500/15 text-rose-400"><Trash2 className="w-4 h-4" /></button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        );
      })()}

      <Modal open={ghOpen} onClose={() => setGhOpen(false)} title={`📂 استعراض ملفات PDF — ${ghPath}`}>
        <div className="space-y-2">
          {ghPath !== 'pdfs' && <button type="button" onClick={() => browseGithubPdfs(ghPath.split('/').slice(0, -1).join('/') || 'pdfs')} className="px-3 py-1.5 rounded-xl bg-slate-200 dark:bg-[#192d35] text-xs font-black">↩ رجوع للمجلد الأعلى</button>}
          {ghLoading ? <div className="text-center py-6 text-xs font-bold text-slate-400">جاري تحميل المجلد من GitHub...</div> : ghItems.map((item) => (
            <button key={item.path} type="button" onClick={() => { if (item.type === 'dir') browseGithubPdfs(item.path); else { setFPdfUrl(item.path); setFPdfLabel(`✅ تم اختيار من GitHub: ${item.name}`); setGhOpen(false); } }} className="w-full text-right p-3 rounded-xl bg-slate-50 dark:bg-[#0d181c] border border-slate-200 dark:border-[#243d46] hover:border-kh-accent text-xs font-bold flex items-center justify-between">
              <span>{item.type === 'dir' ? `📁 ${item.name}` : `📄 ${item.name}`}</span>
              <span className="text-[10px] text-kh-accent font-black">{item.type === 'dir' ? 'فتح' : 'اختيار'}</span>
            </button>
          ))}
        </div>
      </Modal>
    </div>
  );
}
