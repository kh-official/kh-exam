import React, { useState, useEffect } from 'react';
import { Download, X, Share, MoreVertical, Smartphone } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import Modal from './Modal';

function detectBrowserEnv() {
  if (typeof navigator === 'undefined') return { standalone: false, type: 'other' };
  const ua = navigator.userAgent || '';
  const standalone = window.matchMedia?.('(display-mode: standalone)')?.matches || window.navigator.standalone === true;
  const isInApp = /FBAN|FBAV|Instagram|WhatsApp|Line\/|Twitter|Snapchat/i.test(ua);
  const isIOS = /iPhone|iPad|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isSamsung = /SamsungBrowser/i.test(ua);
  const isFirefox = /Firefox|FxiOS/i.test(ua);
  if (isInApp) return { standalone, type: 'inapp', isIOS };
  if (isIOS) return { standalone, type: 'ios', isIOS: true };
  if (isSamsung) return { standalone, type: 'samsung', isIOS: false };
  if (isFirefox) return { standalone, type: 'firefox', isIOS: false };
  return { standalone, type: 'chromium', isIOS: false };
}

export default function InstallPwaBar() {
  const { currentUser, view, showToast } = useApp();
  const [deferredPrompt, setDeferredPrompt] = useState(null);
  const [dismissed, setDismissed] = useState(() => {
    try { return sessionStorage.getItem('kh_pwa_dismissed') === '1'; } catch { return false; }
  });
  const [guideOpen, setGuideOpen] = useState(false);
  const env = detectBrowserEnv();

  useEffect(() => {
    const handler = (e) => {
      e.preventDefault();
      setDeferredPrompt(e);
    };
    const onInstalled = () => {
      setDeferredPrompt(null);
      setGuideOpen(false);
      showToast('تم تثبيت تطبيق KH EXAM بنجاح على جهازك ✓', 'success');
    };
    const onManualOpen = () => {
      if (deferredPrompt) deferredPrompt.prompt();
      else setGuideOpen(true);
    };
    window.addEventListener('beforeinstallprompt', handler);
    window.addEventListener('appinstalled', onInstalled);
    window.addEventListener('kh-open-install-pwa', onManualOpen);
    return () => {
      window.removeEventListener('beforeinstallprompt', handler);
      window.removeEventListener('appinstalled', onInstalled);
      window.removeEventListener('kh-open-install-pwa', onManualOpen);
    };
  }, [deferredPrompt, showToast]);

  if (env.standalone) return null;

  const handleInstallClick = async () => {
    if (deferredPrompt) {
      deferredPrompt.prompt();
      const res = await deferredPrompt.userChoice;
      if (res?.outcome === 'accepted') setDeferredPrompt(null);
      return;
    }
    setGuideOpen(true);
  };

  const hideBar = dismissed || (currentUser && (view === 'lesson' || view === 'exam' || view === 'admin'));
  const showBar = !hideBar && (Boolean(deferredPrompt) || env.type === 'ios' || env.type === 'samsung' || env.type === 'firefox' || env.type === 'inapp');

  return (
    <>
      {showBar && (
        <div className="fixed bottom-20 lg:bottom-5 left-4 z-40 animate-fade flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleInstallClick}
            className="flex items-center gap-2 px-3.5 py-2 rounded-2xl bg-kh-accent hover:brightness-110 text-[#0c171b] font-black text-xs shadow-xl border border-white/20 transition"
          >
            <Download className="w-4 h-4" />
            <span>{env.type === 'inapp' ? 'افتح بالمتصفح للتثبيت' : 'تثبيت KH EXAM'}</span>
          </button>
          <button
            type="button"
            onClick={() => { setDismissed(true); try { sessionStorage.setItem('kh_pwa_dismissed', '1'); } catch {} }}
            title="إخفاء"
            className="p-2 rounded-xl bg-[#0e1b20]/90 text-slate-300 hover:text-white border border-slate-600/40 shadow-lg"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      <Modal open={guideOpen} onClose={() => setGuideOpen(false)} title="📲 تثبيت تطبيق KH EXAM كتطبيق مستقل">
        <div className="space-y-3 text-xs leading-relaxed">
          {env.type === 'inapp' ? (
            <div className="p-3.5 rounded-2xl bg-amber-500/15 border border-amber-500/40 space-y-2">
              <div className="font-black text-kh-gold flex items-center gap-1.5"><Smartphone className="w-4 h-4" /><span>أنت فاتح المنصة من داخل واتساب أو فيسبوك!</span></div>
              <p className="font-bold text-slate-300">1. اضغط على زر القائمة <strong>(⋮)</strong> أعلى الشاشة واختر <strong>«فتح في المتصفح / Open in Chrome أو Safari»</strong>.</p>
              <p className="font-bold text-slate-300">2. بعدها اضغط <strong>«تثبيت KH EXAM»</strong> لتنزيله كتطبيق مستقل ملء الشاشة وتفعيل الدخول بالبصمة.</p>
            </div>
          ) : env.type === 'ios' ? (
            <div className="p-3.5 rounded-2xl bg-emerald-500/10 border border-emerald-500/35 space-y-2.5">
              <div className="font-black text-emerald-400">تثبيت التطبيق على الآيفون والآيباد (Safari):</div>
              <p className="font-bold text-slate-200 flex items-center gap-1.5"><span>1. اضغط على زر المشاركة</span> <Share className="w-4 h-4 text-sky-400 inline" /> <span>أسفل شاشة Safari.</span></p>
              <p className="font-bold text-slate-200">2. انزل لأسفل واختر <strong>«إضافة إلى الشاشة الرئيسية / Add to Home Screen»</strong> ثم اضغط <strong>إضافة (Add)</strong>.</p>
              <p className="text-[11px] font-bold text-slate-400">سيظهر التطبيق بأيقونة KH EXAM ويفتح ملء الشاشة تماماً بدون شريط المتصفح.</p>
            </div>
          ) : (
            <div className="p-3.5 rounded-2xl bg-emerald-500/10 border border-emerald-500/35 space-y-2.5">
              <div className="font-black text-emerald-400">تثبيت التطبيق على {env.type === 'samsung' ? 'متصفح سامسونج (Samsung Internet)' : env.type === 'firefox' ? 'متصفح Firefox' : 'المتصفح'}:</div>
              <p className="font-bold text-slate-200 flex items-center gap-1.5"><span>1. اضغط على زر القائمة</span> <MoreVertical className="w-4 h-4 text-kh-accent inline" /> <span>(أو ☰ أسفل الشاشة).</span></p>
              <p className="font-bold text-slate-200">2. اختر <strong>«تثبيت التطبيق / Install app»</strong> أو <strong>«إضافة الصفحة إلى الشاشة الرئيسية»</strong>.</p>
              <p className="text-[11px] font-bold text-slate-400">بعد التثبيت افتح KH EXAM من الأيقونة على شاشتك ليشتغل كتطبيق مستقل كامل بدون شريط متصفح.</p>
            </div>
          )}
          <button type="button" onClick={() => setGuideOpen(false)} className="w-full py-2.5 rounded-xl bg-kh-accent text-[#0c171b] font-black">فهمت ✓</button>
        </div>
      </Modal>
    </>
  );
}
