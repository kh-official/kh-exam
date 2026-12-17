import React, { useState, useEffect, useRef } from 'react';
import { ArrowRight, Maximize2, Minimize2, ZoomIn, ZoomOut, CheckCircle2, RefreshCw } from 'lucide-react';
import { useApp } from '../context/AppContext';
import Watermark from '../components/common/Watermark';

export default function LessonReaderPage() {
  const {
    state, activeLessonId, currentUserKey, isAdmin,
    setView, openSubject, startExam, isLessonCompleted, markLessonCompleted, saveLessonLastPage
  } = useApp();

  const lesson = (state.lessons || []).find((l) => l.id === activeLessonId);
  const sub = lesson ? state.subjects.find((s) => s.id === lesson.subjectId) : null;
  const done = lesson ? isLessonCompleted(lesson.id) : false;

  const savedPage = lesson ? (state.lessonProgress?.[currentUserKey]?.[lesson.id]?.lastPage || 1) : 1;
  const [pageNum, setPageNum] = useState(savedPage);
  const [totalPages, setTotalPages] = useState(1);
  const [scale, setScale] = useState(1.2);
  const [isFs, setIsFs] = useState(false);
  const [pdfError, setPdfError] = useState('');
  const [reloadTick, setReloadTick] = useState(0);
  const [loadingPdf, setLoadingPdf] = useState(false);
  const rootRef = useRef(null);
  const canvasRef = useRef(null);
  const pdfDocRef = useRef(null);
  const renderTaskRef = useRef(null);

  useEffect(() => {
    const onFsChange = () => setIsFs(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  // Load PDF.js lazily with Arabic HiDPI fix + automatic cache-busting (never stuck on stale phone cache)
  useEffect(() => {
    if (!lesson?.pdfUrl) return;
    let cancelled = false;
    setLoadingPdf(true);
    (async () => {
      try {
        const pdfjsLib = await import('pdfjs-dist');
        pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
        const docParams = {
          cMapUrl: 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/cmaps/',
          cMapPacked: true,
          standardFontDataUrl: 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/standard_fonts/',
          disableFontFace: true,
          useSystemFonts: false
        };
        if (lesson.pdfUrl.startsWith('data:application/pdf;base64,')) {
          const b64 = lesson.pdfUrl.split(',')[1] || '';
          const bin = atob(b64);
          const bytes = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
          docParams.data = bytes;
        } else {
          const verStamp = reloadTick > 0
            ? String(Date.now())
            : String(lesson.updatedAt ? new Date(lesson.updatedAt).getTime() : 1);
          const sep = lesson.pdfUrl.includes('?') ? '&' : '?';
          const freshUrl = `${lesson.pdfUrl}${sep}_cb=${verStamp}`;
          try {
            const resp = await fetch(freshUrl, { cache: 'no-cache' });
            if (!resp.ok) throw new Error('HTTP ' + resp.status);
            const buf = await resp.arrayBuffer();
            docParams.data = new Uint8Array(buf);
          } catch {
            docParams.url = freshUrl;
          }
        }
        const doc = await pdfjsLib.getDocument(docParams).promise;
        if (cancelled) return;
        pdfDocRef.current = doc;
        setTotalPages(doc.numPages);
        setPageNum((p) => Math.min(Math.max(1, p), doc.numPages));
        setPdfError('');
      } catch {
        if (!cancelled) setPdfError('تعذر تحميل ملف PDF (تأكد من نسخ مجلد pdfs داخل public/pdfs/ بنفس المسار).');
      } finally {
        if (!cancelled) setLoadingPdf(false);
      }
    })();
    return () => { cancelled = true; };
  }, [lesson?.pdfUrl, lesson?.updatedAt, reloadTick]);

  useEffect(() => {
    const doc = pdfDocRef.current;
    const canvas = canvasRef.current;
    if (!doc || !canvas) return;
    (async () => {
      try {
        if (renderTaskRef.current) renderTaskRef.current.cancel();
        const page = await doc.getPage(pageNum);
        const dpr = window.devicePixelRatio || 1;
        const viewport = page.getViewport({ scale: scale * dpr });
        canvas.width = viewport.width;
        canvas.height = viewport.height;
        canvas.style.width = `${viewport.width / dpr}px`;
        canvas.style.height = `${viewport.height / dpr}px`;
        const ctx = canvas.getContext('2d');
        renderTaskRef.current = page.render({ canvasContext: ctx, viewport });
        await renderTaskRef.current.promise;
        if (lesson) saveLessonLastPage(lesson.id, pageNum);
      } catch {}
    })();
  }, [pageNum, scale, totalPages]);

  if (!lesson) return null;

  const linkedExams = (lesson.linkedExamIds || [])
    .map((id) => state.exams.find((e) => e.id === id && (e.published || done || isAdmin)))
    .filter(Boolean);

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) rootRef.current?.requestFullscreen?.().catch(() => {});
    else document.exitFullscreen?.().catch(() => {});
  };

  return (
    <div ref={rootRef} className="min-h-screen flex flex-col bg-[#f3f7f5] dark:bg-[#091216]">
      {/* Distraction-Free Top Toolbar */}
      <div className="sticky top-0 z-30 bg-white/95 dark:bg-[#0f1d23]/95 backdrop-blur border-b border-slate-200 dark:border-[#213840] px-3 sm:px-5 py-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <button
            type="button"
            onClick={() => {
              if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
              if (sub) openSubject(sub.id);
              else setView('home');
            }}
            className="px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-[#192d35] text-xs font-black flex items-center gap-1 shrink-0"
          >
            <ArrowRight className="w-4 h-4" /><span>رجوع</span>
          </button>
          <div className="min-w-0">
            <div className="text-xs sm:text-sm font-black truncate">{lesson.title}</div>
            <div className="text-[10px] font-bold text-slate-400 truncate">{sub?.name} {done ? '• ✅ تم الإتمام' : ''}</div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {lesson.pdfUrl && (
            <>
              <div className="flex items-center gap-1 bg-slate-100 dark:bg-[#15262c] p-1 rounded-xl border border-slate-200 dark:border-[#243d46]">
                <button type="button" onClick={() => setPageNum((p) => Math.max(1, p - 1))} className="px-2 py-1 rounded-lg bg-white dark:bg-[#1d343d] text-[11px] font-black">السابق</button>
                <span className="px-2 text-[11px] font-black font-latin text-kh-accent">{pageNum} / {totalPages}</span>
                <button type="button" onClick={() => setPageNum((p) => Math.min(totalPages, p + 1))} className="px-2 py-1 rounded-lg bg-kh-accent text-[#0c171b] text-[11px] font-black">التالي</button>
              </div>
              <button type="button" onClick={() => setScale((s) => Math.max(0.7, s - 0.15))} className="p-2 rounded-xl bg-slate-100 dark:bg-[#192d35]"><ZoomOut className="w-4 h-4" /></button>
              <button type="button" onClick={() => setScale((s) => Math.min(2.4, s + 0.15))} className="p-2 rounded-xl bg-slate-100 dark:bg-[#192d35]"><ZoomIn className="w-4 h-4" /></button>
              <button type="button" title="تحديث نسخة الملف من السيرفر" onClick={() => setReloadTick((t) => t + 1)} className="p-2 rounded-xl bg-slate-100 dark:bg-[#192d35] text-kh-accent"><RefreshCw className={`w-4 h-4 ${loadingPdf ? 'animate-spin' : ''}`} /></button>
            </>
          )}
          <button type="button" onClick={toggleFullscreen} className="px-3 py-1.5 rounded-xl bg-kh-gold/20 text-kh-gold text-xs font-black inline-flex items-center gap-1">
            {isFs ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            <span className="hidden sm:inline">{isFs ? 'خروج' : 'ملء الشاشة'}</span>
          </button>
        </div>
      </div>

      {/* Content Stage with Visible Student Watermark */}
      <div className="relative flex-1 p-4 sm:p-6 flex flex-col items-center gap-4 overflow-auto">
        <Watermark />
        {lesson.pdfUrl && (
          pdfError ? (
            <div className="glass-card rounded-2xl p-6 text-center text-xs font-bold text-rose-400 max-w-lg">{pdfError}</div>
          ) : (
            <canvas ref={canvasRef} className="rounded-xl shadow-2xl bg-white max-w-full" />
          )
        )}
        {lesson.contentText && (
          <div className="relative z-10 w-full max-w-3xl glass-card rounded-3xl p-6 whitespace-pre-wrap text-sm sm:text-base leading-8 font-bold">
            {lesson.contentText}
          </div>
        )}
      </div>

      {/* Bottom Completion & Multi-Exam Launch Bar */}
      <div className="sticky bottom-0 z-30 bg-white/95 dark:bg-[#0f1d23]/95 backdrop-blur border-t border-slate-200 dark:border-[#213840] px-4 py-3 flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs font-bold text-slate-400">
          {done ? '🌟 أحسنت! أتممت دراسة هذا الجزء ويمكنك بدء الامتحان مباشرة.' : 'بعد الانتهاء من المذاكرة اضغط لتأكيد الإتمام وفتح الامتحانات المرتبطة.'}
        </div>
        <div className="flex flex-wrap gap-2">
          {!done && (
            <button type="button" onClick={() => markLessonCompleted(lesson.id, pageNum)} className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white text-xs font-black inline-flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4" /><span>أتممت دراسة هذا الفصل</span>
            </button>
          )}
          {(done || isAdmin) && linkedExams.map((ex) => (
            <button key={ex.id} type="button" onClick={() => startExam(ex, 'exam')} className="px-4 py-2 rounded-xl bg-kh-accent text-[#0c171b] text-xs font-black">
              🚀 امتحان: {ex.title}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
