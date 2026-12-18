import React, { useState, useEffect } from 'react';
import { Download, X } from 'lucide-react';
import { useApp } from '../../context/AppContext';

export default function InstallPwaBar() {
  const { currentUser, view } = useApp();
  const [deferredPrompt, setDeferredPrompt] = useState(null);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    const handler = (e) => {
      e.preventDefault();
      setDeferredPrompt(e);
    };
    const onInstalled = () => setDeferredPrompt(null);
    window.addEventListener('beforeinstallprompt', handler);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', handler);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  // Hide inside PDF reader, Exam runner, and Admin dashboard so it NEVER covers content or buttons
  if (!deferredPrompt || dismissed) return null;
  if (currentUser && (view === 'lesson' || view === 'exam' || view === 'admin')) return null;

  const handleInstall = async () => {
    deferredPrompt.prompt();
    await deferredPrompt.userChoice;
    setDeferredPrompt(null);
  };

  return (
    <div className="fixed bottom-20 lg:bottom-5 left-4 z-40 animate-fade flex items-center gap-1.5">
      <button
        type="button"
        onClick={handleInstall}
        className="flex items-center gap-2 px-3.5 py-2 rounded-2xl bg-kh-accent hover:brightness-110 text-[#0c171b] font-black text-xs shadow-xl border border-white/20 transition"
      >
        <Download className="w-4 h-4" />
        <span>تثبيت KH EXAM</span>
      </button>
      <button
        type="button"
        onClick={() => setDismissed(true)}
        title="إخفاء"
        className="p-2 rounded-xl bg-[#0e1b20]/90 text-slate-300 hover:text-white border border-slate-600/40 shadow-lg"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );
}
