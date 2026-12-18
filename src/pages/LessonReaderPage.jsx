import React, { useState, useEffect, useRef } from 'react';
import { ArrowRight, Maximize2, Minimize2, ZoomIn, ZoomOut, CheckCircle2, RefreshCw } from 'lucide-react';
import { useApp } from '../context/AppContext';
import Watermark from '../components/common/Watermark';

// Module-level caches for instant PDF opening across pages/revisits
let _cachedPdfJs = null;
const _pdfBytesCache = new Map();

function getTouchDist(touches) {
  if (!touches || touches.length < 2) return 0;
  const dx = touches[0].clientX - touches[1].clientX;
  const dy = touches[0].clientY - touches[1].clientY;
  return Math.hypot(dx, dy);
}

export default function LessonReaderPage() {
  const {
    state, activeLessonId, currentUserKey, isAdmin,
    goBackFromPreview, startExam, isLessonCompleted, markLessonCompleted, saveLessonLastPage
  } = useApp();

  const lesson = (state.lessons || []).find((l) => l.id === activeLessonId);
  const sub = lesson ? state.subjects.find((s) => s.id === lesson.subjectId) : null;
  const done = lesson ? isLessonCompleted(lesson.id) : false;

  const savedPage = lesson ? (state.lessonProgress?.[currentUserKey]?.[lesson.id]?.lastPage || 1) : 1;
  const [pageNum, setPageNum] = useState(savedPage);
  const [totalPages, setTotalPages] = useState(1);
  const [docReadyTick, setDocReadyTick] = useState(0); // Fixes 1-page PDFs (1/1) not triggering re-render!
  const [zoom, setZoom] = useState(1);
  const [pinchRatio, setPinchRatio] = useState(1);
  const [isFs, setIsFs] = useState(false);
  const [pdfError, setPdfError] = useState('');
  const [reloadTick, setReloadTick] = useState(0);
  const [loadingPdf, setLoadingPdf] = useState(false);
  const [stageWidth, setStageWidth] = useState(() => (typeof window !== 'undefined' ? window.innerWidth : 800));

  const rootRef = useRef(null);
  const stageRef = useRef(null);
  const canvasRef = useRef(null);
  const pdfDocRef = useRef(null);
  const renderTaskRef = useRef(null);
  const pinchStartDistRef = useRef(0);
  const pinchStartZoomRef = useRef(1);

  useEffect(() => {
    const onFsChange = () => setIsFs(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    const updateWidth = () => {
      const w = stageRef.current?.clientWidth || window.innerWidth;
      if (w > 100) setStageWidth(w);
    };
    updateWidth();
    window.addEventListener('resize', updateWidth);
    return () => {
      document.removeEventListener('fullscreenchange', onFsChange);
      window.removeEventListener('resize', updateWidth);
    };
  }, []);

  // Load PDF.js with module + byte caching and instant 1-page render trigger
  useEffect(() => {
    if (!lesson?.pdfUrl) return;
    let cancelled = false;
    setLoadingPdf(true);
    setPdfError('');
    (async () => {
      try {
        if (!_cachedPdfJs) {
          _cachedPdfJs = await import('pdfjs-dist');
          _cachedPdfJs.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
        }
        const pdfjsLib = _cachedPdfJs;
        const docParams = {
          cMapUrl: 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/cmaps/',
          cMapPacked: true,
          standardFontDataUrl: 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/standard_fonts/',
          disableFontFace: true,
          useSystemFonts: false
        };
        const cacheKey = `${lesson.id}__${lesson.updatedAt || '1'}__${reloadTick}`;
        if (reloadTick === 0 && _pdfBytesCache.has(cacheKey)) {
          docParams.data = _pdfBytesCache.get(cacheKey).slice();
        } else if (lesson.pdfUrl.startsWith('data:application/pdf;base64,')) {
          const b64 = lesson.pdfUrl.split(',')[1] || '';
          const bin = atob(b64);
          const bytes = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
          _pdfBytesCache.set(cacheKey, bytes);
          docParams.data = bytes.slice();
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
            const bytes = new Uint8Array(buf);
            _pdfBytesCache.set(cacheKey, bytes);
            docParams.data = bytes.slice();
          } catch {
            docParams.url = freshUrl;
          }
        }
        const doc = await pdfjsLib.getDocument(docParams).promise;
        if (cancelled) return;
        pdfDocRef.current = doc;
        setTotalPages(doc.numPages);
        setPageNum((p) => Math.min(Math.max(1, p), doc.numPages));
        setDocReadyTick((t) => t + 1);
        setPdfError('');
      } catch {
        if (!cancelled) setPdfError('تعذر تحميل ملف PDF (تأكد من وجود الملف في مجلد public/pdfs/ أو أعد رفعه من لوحة الإدارة).');
      } finally {
        if (!cancelled) setLoadingPdf(false);
      }
    })();
    return () => { cancelled = true; };
  }, [lesson?.id, lesson?.pdfUrl, lesson?.updatedAt, reloadTick]);

  // Render page at true aspect ratio (fit-width * zoom) with crisp HiDPI DPR
  useEffect(() => {
    const doc = pdfDocRef.current;
    const canvas = canvasRef.current;
    if (!doc || !canvas || docReadyTick === 0) return;
    let cancelled = false;
    (async () => {
      try {
        if (renderTaskRef.current) {
          try { renderTaskRef.current.cancel(); } catch {}
        }
        const page = await doc.getPage(pageNum);
        if (cancelled) return;
        const unscaled = page.getViewport({ scale: 1 });
        const availW = Math.min(Math.max(stageWidth - 24, 280), 860);
        const fitScale = availW / unscaled.width;
        const cssScale = fitScale * zoom;
        const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
        const cssViewport = page.getViewport({ scale: cssScale });
        const renderViewport = page.getViewport({ scale: cssScale * dpr });

        canvas.width = Math.floor(renderViewport.width);
        canvas.height = Math.floor(renderViewport.height);
        canvas.style.width = `${Math.floor(cssViewport.width)}px`;
        canvas.style.height = `${Math.floor(cssViewport.height)}px`;

        const ctx = canvas.getContext('2d');
        renderTaskRef.current = page.render({ canvasContext: ctx, viewport: renderViewport });
        await renderTaskRef.current.promise;
        if (!cancelled && lesson) saveLessonLastPage(lesson.id, pageNum);
      } catch {}
    })();
    return () => { cancelled = true; };
  }, [pageNum, zoom, totalPages, stageWidth, docReadyTick]);

  const handleTouchStart = (e) => {
    if (e.touches && e.touches.length === 2) {
      pinchStartDistRef.current = getTouchDist(e.touches);
      pinchStartZoomRef.current = zoom;
    }
  };

  const handleTouchMove = (e) => {
    if (e.touches && e.touches.length === 2 && pinchStartDistRef.current > 0) {
      const dist = getTouchDist(e.touches);
      if (dist > 0) {
        const rawRatio = dist / pinchStartDistRef.current;
        const targetZoom = Math.min(3.5, Math.max(0.6, pinchStartZoomRef.current * rawRatio));
        setPinchRatio(targetZoom / zoom);
      }
    }
  };

  const handleTouchEnd = (e) => {
    if (pinchStartDistRef.current > 0 && (!e.touches || e.touches.length < 2)) {
      const finalZoom = Math.min(3.5, Math.max(0.6, Number((zoom * pinchRatio).toFixed(2))));
      pinchStartDistRef.current = 0;
      setPinchRatio(1);
      if (Math.abs(finalZoom - zoom) >= 0.03) setZoom(finalZoom);
    }
  };

  if (!lesson) return null;

  const linkedExams = (lesson.linkedExamIds || [])
    .map((id) => state.exams.find((e) => e.id === id && (e.published || done || isAdmin)))
    .filter(Boolean);

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) rootRef.current?.requestFullscreen?.().catch(() => {});
    else document.exitFullscreen?.().catch(() => {});
  };

  const zoomPct = Math.round(zoom * pinchRatio * 100);

  return (
    <div ref={rootRef} className="min-h-screen flex flex-col bg-[#f3f7f5] dark:bg-[#091216]">
      {/* Compact 2-Row Mobile / 1-Row Desktop Toolbar (Fullscreen fits neatly on Row 2) */}
      <div className="sticky top-0 z-30 bg-white/95 dark:bg-[#0f1d23]/95 backdrop-blur border-b border-slate-200 dark:border-[#213840] px-2.5 sm:px-5 py-2 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={() => {
              if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
              goBackFromPreview(sub?.id);
            }}
            className="px-2.5 py-1.5 rounded-xl bg-slate-100 dark:bg-[#192d35] text-xs font-black flex items-center gap-1 shrink-0"
          >
            <ArrowRight className="w-4 h-4" /><span>رجوع</span>
          </button>
          <div className="min-w-0 flex-1">
            <div className="text-xs sm:text-sm font-black truncate">{lesson.title}</div>
            <div className="text-[10px] font-bold text-slate-400 truncate">{sub?.name} {done ? '• ✅ تم الإتمام' : ''}</div>
          </div>
        </div>

        <div className="flex items-center justify-between sm:justify-end gap-1 shrink-0">
          {lesson.pdfUrl && (
            <>
              <div className="flex items-center gap-0.5 bg-slate-100 dark:bg-[#15262c] p-0.5 rounded-xl border border-slate-200 dark:border-[#243d46]">
                <button type="button" onClick={() => setPageNum((p) => Math.max(1, p - 1))} className="px-2 py-1 rounded-lg bg-white dark:bg-[#1d343d] text-[10px] font-black">السابق</button>
                <span className="px-1 text-[10px] font-black font-latin text-kh-accent">{pageNum}/{totalPages}</span>
                <button type="button" onClick={() => setPageNum((p) => Math.min(totalPages, p + 1))} className="px-2 py-1 rounded-lg bg-kh-accent text-[#0c171b] text-[10px] font-black">التالي</button>
              </div>

              <div className="flex items-center gap-0.5 bg-slate-100 dark:bg-[#15262c] p-0.5 rounded-xl border border-slate-200 dark:border-[#243d46]">
                <button type="button" title="تصغير" onClick={() => setZoom((z) => Math.max(0.6, Number((z - 0.25).toFixed(2))))} className="p-1.5 rounded-lg bg-white dark:bg-[#1d343d] hover:text-kh-accent"><ZoomOut className="w-3.5 h-3.5" /></button>
                <button type="button" title="إعادة الحجم الطبيعي 100%" onClick={() => setZoom(1)} className="px-1 text-[10px] font-black font-latin text-kh-gold min-w-[36px] text-center">{zoomPct}%</button>
                <button type="button" title="تكبير" onClick={() => setZoom((z) => Math.min(3.5, Number((z + 0.25).toFixed(2))))} className="p-1.5 rounded-lg bg-white dark:bg-[#1d343d] hover:text-kh-accent"><ZoomIn className="w-3.5 h-3.5" /></button>
              </div>

              <button type="button" title="تحديث نسخة الملف من السيرفر" onClick={() => setReloadTick((t) => t + 1)} className="p-1.5 rounded-xl bg-slate-100 dark:bg-[#192d35] text-kh-accent"><RefreshCw className={`w-4 h-4 ${loadingPdf ? 'animate-spin' : ''}`} /></button>
            </>
          )}
          <button type="button" onClick={toggleFullscreen} className="p-1.5 sm:px-2.5 sm:py-1.5 rounded-xl bg-kh-gold/20 text-kh-gold text-xs font-black inline-flex items-center gap-1">
            {isFs ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            <span className="hidden sm:inline">{isFs ? 'خروج' : 'ملء الشاشة'}</span>
          </button>
        </div>
      </div>

      {/* Zoomable & Pinchable PDF Stage */}
      <div
        ref={stageRef}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        className="relative flex-1 p-3 sm:p-6 overflow-auto"
        style={{ WebkitOverflowScrolling: 'touch', touchAction: 'pan-x pan-y' }}
      >
        <Watermark />
        {lesson.pdfUrl && (
          pdfError ? (
            <div className="glass-card rounded-2xl p-6 text-center text-xs font-bold text-rose-400 max-w-lg mx-auto">{pdfError}</div>
          ) : (
            <div className="w-full text-center">
              <div
                className="inline-block align-top transition-transform duration-75"
                style={{
                  transform: pinchRatio !== 1 ? `scale(${pinchRatio})` : 'none',
                  transformOrigin: 'top center'
                }}
              >
                <canvas
                  ref={canvasRef}
                  className="block rounded-xl shadow-2xl bg-white"
                />
              </div>
              {loadingPdf && <div className="text-xs font-bold text-kh-accent mt-3">جاري تحميل الصفحة بدقة عالية...</div>}
            </div>
          )
        )}
        {lesson.contentText && (
          <div className="relative z-10 w-full max-w-3xl mx-auto mt-4 glass-card rounded-3xl p-6 whitespace-pre-wrap text-sm sm:text-base leading-8 font-bold">
            {lesson.contentText}
          </div>
        )}
      </div>

      {/* Bottom Completion & Multi-Exam Launch Bar (Both Study & Simulation Modes!) */}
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
            <div key={ex.id} className="flex items-center gap-1.5">
              <button type="button" onClick={() => startExam(ex, 'study')} className="px-3 py-2 rounded-xl bg-kh-accent text-[#0c171b] text-xs font-black">
                📖 مذاكرة: {ex.title}
              </button>
              <button type="button" onClick={() => startExam(ex, 'exam')} className="px-3 py-2 rounded-xl bg-amber-500/20 text-kh-gold border border-amber-500/35 text-xs font-black">
                ⏱️ محاكاة
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
