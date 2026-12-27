import { broadcastLiveSignal } from '../../services/dataService';
import { supabase, isSupabaseConfigured } from '../../services/supabaseClient';
import React, { useState } from 'react';
import { Plus, Trash2, Eye, FolderOpen, FileUp, Pencil } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import Modal from '../../components/common/Modal';
import { uid } from '../../utils/crypto';
import { detectSubjectAndChapter, subjectSlugFromName, sortByAcademicOrder } from '../../utils/smartDetect';

export default function AdminLessonsTab() {
  const { state, updateState, currentUser, currentUserKey, isSuperAdmin, activeTerm, activeTermSubjects, addNotification, showToast, openLesson } = useApp();
  const allowedSubIds = !isSuperAdmin && (currentUser?.allowedSubjects || []).length > 0 ? new Set(currentUser.allowedSubjects) : null;
  const scopedSubjects = allowedSubIds ? activeTermSubjects.filter((s) => allowedSubIds.has(s.id)) : activeTermSubjects;
  const [selectedSubId, setSelectedSubId] = useState(null);
  const [chapFilter, setChapFilter] = useState('all');
  const [showAdd, setShowAdd] = useState(false);
  const [editingId, setEditingId] = useState(null);

  const [fSub, setFSub] = useState(scopedSubjects[0]?.id || '');
  const [fChap, setFChap] = useState(scopedSubjects[0]?.chapters?.[0]?.id || '');
  const [fTitle, setFTitle] = useState('');
  const [fPdfUrl, setFPdfUrl] = useState('');
  const [fPdfLabel, setFPdfLabel] = useState('');
  const [uploadingPdf, setUploadingPdf] = useState(false);
  const [fText, setFText] = useState('');
  const [fLinkedIds, setFLinkedIds] = useState([]);
  const [fRequireGate, setFRequireGate] = useState(false);
  const [showAllSubExams, setShowAllSubExams] = useState(false);
  const [fPublished, setFPublished] = useState(true);
  const [fOwnerKey, setFOwnerKey] = useState('kh');

  const [ghOpen, setGhOpen] = useState(false);
  const [ghPath, setGhPath] = useState('public/pdfs');
  const [ghItems, setGhItems] = useState([]);
  const [ghLoading, setGhLoading] = useState(false);

  const termLessons = (state.lessons || []).filter((l) => l.termId === activeTerm?.id);

  const openEditLesson = (l) => {
    setEditingId(l.id);
    setFSub(l.subjectId);
    setFChap(l.chapterId || '');
    setFTitle(l.title || '');
    setFOwnerKey(l.createdBy || 'kh');
    setFPdfUrl(l.pdfUrl || '');
    setFPdfLabel(l.pdfUrl?.startsWith('data:') ? '✅ ملف PDF مرفوع محفوظ حالياً' : '');
    setFText(l.contentText || '');
    setFLinkedIds(l.linkedExamIds || []);
    setFRequireGate(Boolean(l.requireGate));
    setFPublished(Boolean(l.published));
    setShowAdd(true);
  };

  const resetForm = () => {
    setEditingId(null); setFTitle(''); setFOwnerKey('kh'); setFPdfUrl(''); setFPdfLabel(''); setFText(''); setFLinkedIds([]); setFRequireGate(false); setShowAdd(false);
  };

  // V5.10 Context-Aware Add Form: pre-selects currently viewed subject & chapter automatically
  const openAddFormSmart = () => {
    if (showAdd) {
      resetForm();
      return;
    }
    setEditingId(null);
    setFTitle('');
    setFOwnerKey('kh');
    setFPdfUrl('');
    setFPdfLabel('');
    setFText('');
    setFLinkedIds([]);
    setFRequireGate(false);
    const activeSub = (selectedSubId && scopedSubjects.find((s) => s.id === selectedSubId)) || scopedSubjects[0] || null;
    if (activeSub) {
      setFSub(activeSub.id);
      const validChap = chapFilter !== 'all' && (activeSub.chapters || []).some((c) => c.id === chapFilter)
        ? chapFilter
        : (activeSub.chapters?.[0]?.id || '');
      setFChap(validChap);
    }
    setShowAdd(true);
  };

  const GH_TREE_CACHE_KEY = 'kh_gh_pdf_tree_cache_v1';
  const GH_TREE_TTL_MS = 10 * 60 * 1000; // 10 minutes cache -> 1 single GitHub API request instead of 60+

  const clearGhTreeCache = () => {
    try { sessionStorage.removeItem(GH_TREE_CACHE_KEY); } catch {}
  };

  const listDirFromTree = (treeEntries, dirPath) => {
    const prefix = dirPath.endsWith('/') ? dirPath : `${dirPath}/`;
    const dirs = new Map();
    const files = [];
    (treeEntries || []).forEach((entry) => {
      const ep = entry?.path || '';
      if (!ep.startsWith(prefix)) return;
      const rest = ep.slice(prefix.length);
      if (!rest) return;
      const slashIdx = rest.indexOf('/');
      if (slashIdx !== -1) {
        const subName = rest.slice(0, slashIdx);
        if (!dirs.has(subName)) {
          dirs.set(subName, { name: subName, path: `${prefix}${subName}`, type: 'dir' });
        }
      } else if (entry.type === 'tree') {
        if (!dirs.has(rest)) {
          dirs.set(rest, { name: rest, path: ep, type: 'dir' });
        }
      } else if (/\.pdf$/i.test(rest)) {
        files.push({ name: rest, path: ep, type: 'file' });
      }
    });
    const sortedDirs = [...dirs.values()].sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }));
    const sortedFiles = files.sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }));
    return [...sortedDirs, ...sortedFiles];
  };

  const getGithubPdfTree = async (repo, forceRefresh = false) => {
    if (!forceRefresh) {
      try {
        const cached = JSON.parse(sessionStorage.getItem(GH_TREE_CACHE_KEY) || 'null');
        if (cached && cached.repo === repo && Array.isArray(cached.entries) && (Date.now() - cached.fetchedAt) < GH_TREE_TTL_MS) {
          return cached.entries;
        }
      } catch {}
    }
    let res = await fetch(`https://api.github.com/repos/${repo}/git/trees/main?recursive=1`, { cache: 'no-store' });
    if (res.status === 404) {
      res = await fetch(`https://api.github.com/repos/${repo}/git/trees/master?recursive=1`, { cache: 'no-store' });
    }
    if (!res.ok) {
      const err = new Error('HTTP ' + res.status);
      err.status = res.status;
      throw err;
    }
    const data = await res.json();
    const entries = (Array.isArray(data?.tree) ? data.tree : [])
      .filter((x) => x?.path && (x.path.startsWith('public/pdfs/') || x.path.startsWith('pdfs/')) && (x.type === 'tree' || /\.pdf$/i.test(x.path)))
      .map((x) => ({ path: x.path, type: x.type }));
    try {
      sessionStorage.setItem(GH_TREE_CACHE_KEY, JSON.stringify({ repo, fetchedAt: Date.now(), entries }));
    } catch {}
    return entries;
  };

  const resolveSmartStartPath = (treeEntries, requestedPath) => {
    if (requestedPath !== '__smart__') return requestedPath;
    const subObj = scopedSubjects.find((s) => s.id === fSub);
    const slug = subjectSlugFromName(subObj?.name || '');
    const termMap = { y1_t1: 'year1_term1', y1_t2: 'year1_term2', y2_t1: 'year2_term1', y2_t2: 'year2_term2', y3_t1: 'year3_term1', y3_t2: 'year3_term2', y4_t1: 'year4_term1', y4_t2: 'year4_term2' };
    const termDir = termMap[activeTerm?.id] || '';
    const candidates = [];
    if (termDir && slug) candidates.push(`public/pdfs/${termDir}/${slug}`);
    if (termDir) candidates.push(`public/pdfs/${termDir}`);
    candidates.push('public/pdfs');
    for (const c of candidates) {
      if (listDirFromTree(treeEntries, c).length > 0) return c;
    }
    return 'public/pdfs';
  };

  const browseGithubPdfs = async (path = '__smart__', forceRefresh = false) => {
    setGhOpen(true); setGhLoading(true);
    try {
      const repo = state.config.githubRepo || 'kh-official/kh-exam';
      const treeEntries = await getGithubPdfTree(repo, forceRefresh);
      const effectivePath = resolveSmartStartPath(treeEntries, path);
      setGhPath(effectivePath);
      let items = listDirFromTree(treeEntries, effectivePath);
      if (!items.length && effectivePath === 'public/pdfs') {
        const altItems = listDirFromTree(treeEntries, 'pdfs');
        if (altItems.length) {
          setGhPath('pdfs');
          items = altItems;
        }
      }
      setGhItems(items);
    } catch (err) {
      setGhItems([]);
      if (err?.status === 403) {
        showToast('⏳ وصلت مؤقتاً للحد المجاني لـ GitHub API (60 طلب/ساعة) — انتظر قليلاً أو غيّر الشبكة', 'warning');
      } else {
        showToast('تعذر الاتصال بـ GitHub (تأكد من الاتصال بالإنترنت)', 'warning');
      }
    } finally { setGhLoading(false); }
  };

  const toCleanEnglishSlug = (txt, fallback = 'item') => {
    const map = {
      'القانون التجاري': 'commercial_law', 'محاسبة التكاليف': 'cost_accounting', 'مبادئ محاسبة التكاليف': 'cost_accounting',
      'التسويق': 'marketing', 'مبادئ التسويق': 'marketing', 'الاقتصاد الجزئي': 'microeconomics', 'مبادئ الاقتصاد الجزئي': 'microeconomics',
      'اللوجستيات': 'logistics_supply_chain', 'إدارة اللوجستيات وسلاسل الإمداد': 'logistics_supply_chain',
      'محاسبة': 'accounting', 'إدارة أعمال': 'business'
    };
    const raw = String(txt || '').trim();
    if (map[raw]) return map[raw];
    const ascii = raw.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
    return ascii || fallback;
  };

  const buildOrganizedPdfPath = (fileName) => {
    const termMap = {
      y1_t1: 'year1_term1', y1_t2: 'year1_term2', y2_t1: 'year2_term1', y2_t2: 'year2_term2',
      y3_t1: 'year3_term1', y3_t2: 'year3_term2', y4_t1: 'year4_term1', y4_t2: 'year4_term2'
    };
    const termFolder = termMap[activeTerm?.id] || toCleanEnglishSlug(activeTerm?.id, 'term');
    const subObj = scopedSubjects.find((s) => s.id === fSub);
    const subFolder = toCleanEnglishSlug(subObj?.name, subObj?.id || 'subject');
    const chapFolder = toCleanEnglishSlug(fChap, 'general');
    const baseClean = toCleanEnglishSlug(String(fileName || '').replace(/\.pdf$/i, ''), `les_${Date.now().toString(36)}`);
    const trackPrefix = activeTerm?.hasTracks ? `${subObj?.track === 'business' ? 'business' : 'accounting'}/` : '';
    return `public/pdfs/${termFolder}/${trackPrefix}${subFolder}/${chapFolder}/${baseClean}_${Date.now().toString(36).slice(-4)}.pdf`;
  };

  const handleDirectPdfUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!/\.pdf$/i.test(file.name)) return showToast('يرجى اختيار ملف بصيغة PDF فقط', 'warning');
    if (file.size > 4 * 1024 * 1024) {
      return showToast('⛔ الحد الأقصى للرفع المباشر السلس هو 4 ميجابايت — يرجى ضغط الملف أولاً أو رفعه عبر GitHub', 'error');
    }
    setUploadingPdf(true);
    try {
      const dataUrl = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });
      const base64Body = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
      const targetPath = buildOrganizedPdfPath(file.name);

      // Try 1-Click Cloud Upload to GitHub + instant jsDelivr CDN via Supabase Edge Function
      if (isSupabaseConfigured && supabase) {
        try {
          const { data, error } = await supabase.functions.invoke('upload-pdf', {
            body: { path: targetPath, contentBase64: base64Body, message: `Upload KH EXAM PDF: ${targetPath}` }
          });
          if (!error && data?.ok && data?.url) {
            clearGhTreeCache();
            setFPdfUrl(data.url);
            setFPdfLabel(`✅ مرفوع على GitHub CDN (${(file.size / (1024 * 1024)).toFixed(2)} MB) • ${targetPath}`);
            showToast('تم رفع ملف الـ PDF تلقائياً إلى GitHub وتجهيز رابطه الفوري ✓', 'success');
            return;
          }
        } catch {}
      }

      // Safe fallback if Edge Function isn't deployed yet
      if (file.size <= 2.5 * 1024 * 1024) {
        setFPdfUrl(dataUrl);
        setFPdfLabel(`✅ ملف مرفوع محلياً: ${file.name} (${Math.round(file.size / 1024)} KB)`);
        showToast('تم إرفاق الملف بنجاح (الحد السلس للرفع المباشر عبر upload-pdf هو 4 MB)', 'info');
      } else {
        showToast(`حجم الملف ${(file.size / (1024 * 1024)).toFixed(1)} MB — الحد السلس للرفع المباشر هو 4 MB؛ ضغّطه أو ارفعه يدوياً في ${targetPath}`, 'warning');
      }
    } finally {
      setUploadingPdf(false);
    }
  };

  const handleSaveLesson = (e) => {
    e.preventDefault();
    if (!fTitle.trim() || (!fPdfUrl.trim() && !fText.trim())) return showToast('أدخل العنوان وملف PDF أو الشرح النصي', 'warning');
    const dupLesson = (state.lessons || []).some(
      (l) => l.subjectId === fSub && (l.title || '').trim().toLowerCase() === fTitle.trim().toLowerCase() && l.id !== editingId
    );
    if (dupLesson) return showToast('⛔ يوجد شرح بنفس هذا الاسم في هذه المادة بالفعل — عدّل الاسم ولو بحرف واحد', 'error');
    if (editingId) {
      updateState((prev) => ({
        ...prev,
        lessons: prev.lessons.map((l) => l.id === editingId ? {
          ...l, subjectId: fSub, chapterId: fChap, title: fTitle.trim(), pdfUrl: fPdfUrl.trim(),
          contentText: fText.trim(), linkedExamIds: fLinkedIds, requireGate: fRequireGate && fLinkedIds.length > 0, published: fPublished, ...(isSuperAdmin ? { createdBy: fOwnerKey || 'kh', createdByName: state.users?.[fOwnerKey]?.fullName || 'الإدارة الرئيسية KH' } : {}), updatedAt: new Date().toISOString()
        } : l)
      }), { immediate: true });
      const updatedLes = { ...(state.lessons.find((x) => x.id === editingId) || {}), subjectId: fSub, chapterId: fChap, title: fTitle.trim(), pdfUrl: fPdfUrl.trim(), contentText: fText.trim(), linkedExamIds: fLinkedIds, requireGate: fRequireGate && fLinkedIds.length > 0, published: fPublished, updatedAt: new Date().toISOString() };
      if ((updatedLes.pdfUrl || '').length < 150000) broadcastLiveSignal('content_crud', { action: 'upsert_lesson', item: updatedLes });
      showToast('تم حفظ تعديلات الشرح ومزامنتها فوراً ✓', 'success');
    } else {
      const newLes = {
        id: uid('les'), termId: activeTerm.id, subjectId: fSub, chapterId: fChap,
        title: fTitle.trim(), pdfUrl: fPdfUrl.trim(), contentText: fText.trim(),
        linkedExamIds: fLinkedIds, requireGate: fRequireGate && fLinkedIds.length > 0,
        published: isSuperAdmin ? fPublished : false, createdBy: isSuperAdmin ? (fOwnerKey || 'kh') : (currentUserKey || 'kh'), createdByName: isSuperAdmin ? (state.users?.[fOwnerKey]?.fullName || 'الإدارة الرئيسية KH') : (currentUser?.fullName || 'أدمن فرعي'), createdAt: new Date().toISOString(), updatedAt: new Date().toISOString()
      };
      updateState((prev) => ({ ...prev, lessons: [newLes, ...(prev.lessons || [])] }), { immediate: true });
      if ((newLes.pdfUrl || '').length < 150000) broadcastLiveSignal('content_crud', { action: 'upsert_lesson', item: newLes });
      if (newLes.published) {
        const sName = state.subjects.find((s) => s.id === fSub)?.name || '';
        addNotification({ title: `📚 شرح جديد — ${sName}`, message: `تم نشر شرح «${newLes.title}» — اضغط للقراءة الآن!`, lessonId: newLes.id });
      }
      showToast(newLes.published ? 'تمت إضافة الشرح وإرسال إشعار للطلاب ✓' : 'تم حفظ الشرح كمسودة مخفية ✓', 'success');
    }
    resetForm();
  };

  // V5.9 Unified 3-Way Publish Hierarchy: Global Switch -> Per-User Permission -> Per-Item Lock
  const isLessonItemLocked = (l) => Boolean(state.config?.subAdminPublishGlobalLocked) || Boolean(l.subAdminPublishLocked);
  const canSubPublishLesson = (l) => isSuperAdmin || (!state.config?.subAdminPublishGlobalLocked && !l.subAdminPublishLocked && Boolean(currentUser?.permissions?.publish_exams));

  const toggleSubAdminAllowLesson = (l) => {
    if (!isSuperAdmin) return;
    if (state.config?.subAdminPublishGlobalLocked) {
      return showToast('🔒 القفل الرئيسي للنشر مفعّل على كل الأدمن الفرعيين — افتحه من «المستخدمين» أولاً', 'warning');
    }
    const nextLocked = !l.subAdminPublishLocked;
    const updatedLes = { ...l, subAdminPublishLocked: nextLocked, allowSubAdminPublish: !nextLocked, updatedAt: new Date().toISOString() };
    updateState((prev) => ({
      ...prev,
      lessons: prev.lessons.map((x) => (x.id === l.id ? updatedLes : x))
    }), { immediate: true });
    if ((updatedLes.pdfUrl || '').length < 150000) broadcastLiveSignal('content_crud', { action: 'upsert_lesson', item: updatedLes });
    else broadcastLiveSignal('state_rev', { rev: Date.now() });
    showToast(!nextLocked ? '🔓 تم فتح نشر/إخفاء هذا الشرح للأدمن الفرعيين المصرح لهم لحظياً' : '🔒 تم قفل نشر هذا الشرح على الإدارة الرئيسية (KH) فقط', 'info');
  };

  const togglePublish = (l) => {
    if (!canSubPublishLesson(l)) {
      return showToast('🔒 هذا الشرح خاص بالإدارة الرئيسية — غير مسموح لك بنشره أو إخفائه', 'warning');
    }
    const nextPub = !l.published;
    updateState((prev) => ({
      ...prev,
      lessons: prev.lessons.map((x) => (x.id === l.id ? { ...x, published: nextPub, updatedAt: new Date().toISOString() } : x)),
      notifications: nextPub ? prev.notifications : (prev.notifications || []).filter((n) => n.lessonId !== l.id)
    }), { immediate: true });
    broadcastLiveSignal('content_vis', { kind: 'lesson', id: l.id, published: nextPub });
    if (!nextPub) broadcastLiveSignal('state_rev', { rev: Date.now() });
    if (nextPub) {
      const sName = state.subjects.find((s) => s.id === l.subjectId)?.name || '';
      addNotification({ title: `📚 شرح جديد — ${sName}`, message: `تم نشر شرح «${l.title}» — اضغط للقراءة الآن!`, lessonId: l.id });
      showToast('تم إظهار الشرح وإرسال إشعار للطلاب ✓', 'success');
    } else {
      showToast('تم إخفاء الشرح وإزالة إشعاره عن الطلاب 🔒', 'info');
    }
  };

  const formSubObj = scopedSubjects.find((s) => s.id === fSub);
  const allSubExams = (state.exams || []).filter(
    (e) => e.subjectId === fSub && !e.isPrivateMaster && e.category !== 'exam' && Array.isArray(e.chapters) && e.chapters.length === 1
  );
  const cascadedExams = !fChap ? allSubExams : allSubExams.filter((e) => e.chapters[0] === fChap);

  return (
    <div className="space-y-4">
      <div className="glass-card rounded-2xl p-4 flex flex-wrap items-center justify-between gap-2">
        <div className="text-sm font-black">📚 تنظيم الشرح والملخصات (PDF) — الترم النشط ({termLessons.length})</div>
        <button type="button" onClick={openAddFormSmart} className="px-4 py-2 rounded-xl bg-kh-accent text-[#0c171b] text-xs font-black inline-flex items-center gap-1">
          <Plus className="w-4 h-4" /><span>{showAdd ? 'إغلاق النموذج' : 'إضافة شرح / PDF جديد'}</span>
        </button>
      </div>

      {showAdd && (
        <form onSubmit={handleSaveLesson} className="glass-card rounded-2xl p-5 space-y-3 border border-kh-accent/40">
          <div className="font-black text-xs text-kh-accent">{editingId ? '✏️ تعديل شرح موجود' : '+ إضافة شرح / PDF جديد'}</div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <select value={fSub} onChange={(e) => { const ns = scopedSubjects.find((s) => s.id === e.target.value); setFSub(e.target.value); setFChap(ns?.chapters?.[0]?.id || ''); setFLinkedIds([]); }} className="px-3 py-2.5 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-slate-200 dark:border-[#243d46] text-xs font-bold">
              {scopedSubjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
            <select value={fChap} onChange={(e) => { setFChap(e.target.value); setFLinkedIds([]); }} className="px-3 py-2.5 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-slate-200 dark:border-[#243d46] text-xs font-bold">
              <option value="">— عام للمادة —</option>
              {(formSubObj?.chapters || []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
          <div className="space-y-1">
            <input value={fTitle} onChange={(e) => setFTitle(e.target.value)} required placeholder="عنوان الشرح (غير مكرر في المادة)" className="w-full px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-slate-200 dark:border-[#243d46] text-xs font-bold" />
            {fTitle.trim().length > 0 && (() => {
              const dup = (state.lessons || []).some((x) => x.subjectId === fSub && (x.title || '').trim().toLowerCase() === fTitle.trim().toLowerCase() && x.id !== editingId);
              return <div className={`text-[10px] font-black ${dup ? 'text-rose-400' : 'text-emerald-400'}`}>{dup ? '⛔ هذا الاسم مستخدم لشرح آخر في نفس المادة من قبل — اختر اسماً مختلفاً' : '✓ اسم الشرح متاح'}</div>;
            })()}
          </div>

          <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-[#0d181c] border border-slate-200 dark:border-[#243d46] space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-black text-kh-accent">📄 ملف الـ PDF:</span>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => browseGithubPdfs('__smart__')} className="px-3 py-1.5 rounded-xl bg-kh-gold text-[#0c171b] text-[11px] font-black inline-flex items-center gap-1"><FolderOpen className="w-3.5 h-3.5" /><span>استعراض pdfs من GitHub</span></button>
                <label className="px-3 py-1.5 rounded-xl bg-kh-accent/15 text-kh-accent text-[11px] font-black cursor-pointer inline-flex items-center gap-1"><FileUp className="w-3.5 h-3.5" /><span>{uploadingPdf ? '⏳ جاري الرفع...' : 'رفع مباشر (≤ 4 MB)'}</span><input type="file" accept="application/pdf" onChange={handleDirectPdfUpload} className="hidden" /></label>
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
          {isSuperAdmin && (
            <div>
              <label className="block text-[11px] font-black text-kh-gold mb-1">👤 تعيين المالك (الأدمن المسؤول عن هذا الشرح)</label>
              <select value={fOwnerKey} onChange={(e) => setFOwnerKey(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-amber-500/40 text-xs font-bold">
                <option value="kh">👑 الإدارة الرئيسية (KH)</option>
                {Object.values(state.users || {}).filter((u) => u.role === 'sub_admin').map((sa) => (
                  <option key={sa.userKey} value={sa.userKey}>🛡️ {sa.fullName} (@{sa.username})</option>
                ))}
              </select>
            </div>
          )}
                    {isSuperAdmin ? (
            <label className="flex items-center gap-2 text-xs font-extrabold cursor-pointer">
              <input type="checkbox" checked={fPublished} onChange={(e) => setFPublished(e.target.checked)} />
              <span>نشر للطلاب فوراً + إرسال إشعار تلقائي</span>
            </label>
          ) : (
            <div className="p-2 rounded-xl bg-amber-500/10 border border-amber-500/30 text-[11px] font-black text-kh-gold">
              🔒 يتم حفظ الشرح كمسودة مخفية أولاً — يمكنك نشره من قائمة الشروحات إذا كانت صلاحية النشر مفعّلة لك
            </div>
          )}
          <button type="submit" className="px-5 py-2.5 rounded-xl bg-kh-accent text-[#0c171b] text-xs font-black">{editingId ? 'حفظ التعديلات ✓' : 'حفظ الشرح ✓'}</button>
        </form>
      )}

      {!selectedSubId ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
          {scopedSubjects.map((sub) => {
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
        const sub = scopedSubjects.find((s) => s.id === selectedSubId);
        const subLes = termLessons.filter((l) => l.subjectId === selectedSubId);
        const shown = sortByAcademicOrder(chapFilter === 'all' ? subLes : subLes.filter((l) => l.chapterId === chapFilter), sub?.chapters || []);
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
                    <div className="text-[11px] font-bold text-slate-400 flex flex-wrap items-center gap-1.5">
                      <span>{l.published ? '👁️ ظاهر للطلاب' : '🔒 مخفي'} • 👤 المالك: {l.createdByName || 'الإدارة الرئيسية KH'} • مرتبط بـ {(l.linkedExamIds || []).length} امتحانات {l.requireGate ? '• 🔐 بوابة إلزامية' : ''}</span>
                      {!isSuperAdmin && (
                        <span className={`px-2 py-0.5 rounded-md text-[10px] font-black ${canSubPublishLesson(l) ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30' : 'bg-rose-500/15 text-rose-300 border border-rose-500/30'}`}>
                          {canSubPublishLesson(l)
                            ? '🟢 مسموح لك بالنشر/الإخفاء'
                            : state.config?.subAdminPublishGlobalLocked
                            ? '🔒 النشر موقوف للكل من الإدارة الرئيسية'
                            : !currentUser?.permissions?.publish_exams
                            ? '🔒 صلاحية النشر مقفولة عن حسابك'
                            : '🔒 هذا الشرح مقفول على الإدارة فقط'}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button type="button" onClick={() => openLesson(l.id, 'lessons')} className="px-3 py-1.5 rounded-xl bg-sky-500/15 text-sky-300 text-xs font-black inline-flex items-center gap-1"><Eye className="w-3.5 h-3.5" /><span>معاينة</span></button>
                    {(isSuperAdmin || l.createdBy === currentUserKey) && <button type="button" onClick={() => openEditLesson(l)} className="px-3 py-1.5 rounded-xl bg-slate-200 dark:bg-[#192d35] text-xs font-black inline-flex items-center gap-1"><Pencil className="w-3.5 h-3.5" /><span>تعديل</span></button>}
                    {canSubPublishLesson(l) && <button type="button" onClick={() => togglePublish(l)} className={`px-3 py-1.5 rounded-xl text-xs font-black ${l.published ? 'bg-amber-500/15 text-kh-gold' : 'bg-emerald-500/15 text-emerald-400'}`}>{l.published ? 'إخفاء 🔒' : 'إظهار + إشعار 👁️'}</button>}
                    {isSuperAdmin && (
                      <button type="button" onClick={() => toggleSubAdminAllowLesson(l)} className={`px-2.5 py-1.5 rounded-xl text-[11px] font-black border ${!isLessonItemLocked(l) ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/35' : 'bg-slate-200/70 dark:bg-[#192d35] text-slate-400 border-slate-300 dark:border-[#243d46]'}`} title="التحكم في صلاحية نشر الأدمن الفرعي لهذا الشرح">
                        {state.config?.subAdminPublishGlobalLocked ? '🔒 مقفول (القفل الرئيسي)' : !l.subAdminPublishLocked ? '🔓 نشر الفرعي: مسموح' : '🔒 نشر الفرعي: مقفول'}
                      </button>
                    )}
                    {(isSuperAdmin || l.createdBy === currentUserKey) && <button type="button" onClick={async () => { broadcastLiveSignal('content_crud', { action: 'del_lesson', id: l.id }); const ok = await updateState((p) => ({ ...p, lessons: p.lessons.filter((x) => x.id !== l.id), deletedLessonIds: { ...(p.deletedLessonIds || {}), [l.id]: Date.now() } }), { immediate: true }); showToast(ok ? 'تم حذف الشرح نهائياً وتأكيد المسح من السيرفر ✓' : 'تم الحذف محلياً — تأكد من الإنترنت', ok ? 'info' : 'warning'); }} className="p-2 rounded-xl bg-rose-500/15 text-rose-400"><Trash2 className="w-4 h-4" /></button>}
                  </div>
                </div>
              ))}
            </div>
          </div>
        );
      })()}

      <Modal open={ghOpen} onClose={() => setGhOpen(false)} title="📂 استعراض ملفات PDF من GitHub">
        {(() => {
          const FRIENDLY_DIRS = {
            year1_term1: '🎓 الفرقة الأولى — ترم 1',
            year1_term2: '🎓 الفرقة الأولى — ترم 2',
            year2_term1: '🎓 الفرقة الثانية — ترم 1',
            year2_term2: '🎓 الفرقة الثانية — ترم 2',
            year3_term1: '🎓 الفرقة الثالثة — ترم 1',
            year3_term2: '🎓 الفرقة الثالثة — ترم 2',
            year4_term1: '🎓 الفرقة الرابعة — ترم 1',
            year4_term2: '🎓 الفرقة الرابعة — ترم 2',
            accounting: '📊 شعبة المحاسبة',
            business: '💼 شعبة إدارة الأعمال',
            commercial_law: '⚖️ القانون التجاري',
            cost_accounting: '🧮 محاسبة التكاليف',
            marketing: '📢 مبادئ التسويق',
            microeconomics: '📈 الاقتصاد الجزئي',
            logistics_supply_chain: '🚚 اللوجستيات وسلاسل الإمداد'
          };
          return (
            <div className="space-y-2.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-slate-200 dark:border-[#243d46]">
                <span className="font-mono text-[11px] font-bold text-slate-400 truncate" dir="ltr">{ghPath}</span>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button type="button" onClick={() => browseGithubPdfs(ghPath, true)} className="px-2.5 py-1 rounded-lg bg-slate-200 dark:bg-[#192d35] text-slate-300 font-black" title="تحديث شجرة الملفات من GitHub">
                    🔄 تحديث
                  </button>
                  {ghPath !== 'public/pdfs' && ghPath !== 'pdfs' && (
                    <button type="button" onClick={() => browseGithubPdfs(ghPath.split('/').slice(0, -1).join('/') || 'public/pdfs')} className="px-3 py-1 rounded-lg bg-kh-accent/15 text-kh-accent font-black">
                      ↩ رجوع
                    </button>
                  )}
                </div>
              </div>
              {ghLoading ? (
                <div className="text-center py-8 font-bold text-slate-400">⏳ جاري تحميل المجلد من GitHub...</div>
              ) : (
                <div className="space-y-1.5 max-h-[60vh] overflow-y-auto custom-scroll">
                  {ghItems.map((item) => {
                    const isDir = item.type === 'dir';
                    const friendly = isDir ? FRIENDLY_DIRS[item.name] : null;
                    return (
                      <button
                        key={item.path}
                        type="button"
                        onClick={() => {
                          if (isDir) browseGithubPdfs(item.path);
                          else {
                            setFPdfUrl(item.path.replace(/^public\//, ''));
                            setFPdfLabel(`✅ تم اختيار من GitHub: ${item.name}`);
                            const info = detectSubjectAndChapter(item.path, scopedSubjects);
                            if (info.subjectId) setFSub(info.subjectId);
                            if (info.chapterId) setFChap(info.chapterId);
                            else if (info.subjectObj?.chapters?.[0]?.id && info.subjectId !== fSub) setFChap(info.subjectObj.chapters[0].id);
                            if (!fTitle.trim() && info.suggestedLessonTitle) setFTitle(info.suggestedLessonTitle);
                            if (info.subjectObj) {
                              showToast(`✨ تم التعرف تلقائياً: ${info.subjectObj.name}${info.chapterObj ? ` • ${info.chapterObj.name}` : ''} ✓`, 'success');
                            }
                            setGhOpen(false);
                          }
                        }}
                        className="w-full text-right px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-[#0d181c] border border-slate-200 dark:border-[#243d46] hover:border-kh-accent transition flex items-center justify-between gap-2.5"
                      >
                        <div className="flex items-center gap-2 min-w-0 flex-1">
                          <span className="text-base shrink-0">{isDir ? '📁' : '📄'}</span>
                          <div className="min-w-0 flex-1">
                            <div className="font-black text-xs truncate">{friendly || item.name}</div>
                            {friendly && <div className="text-[10px] font-mono text-slate-400 truncate" dir="ltr">{item.name}</div>}
                          </div>
                        </div>
                        <span className={`px-2.5 py-1 rounded-lg text-[10px] font-black shrink-0 ${isDir ? 'bg-kh-accent/15 text-kh-accent' : 'bg-emerald-500/20 text-emerald-400'}`}>
                          {isDir ? 'فتح ←' : 'اختيار ✓'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })()}
      </Modal>
    </div>
  );
}
