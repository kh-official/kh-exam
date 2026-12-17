import React, { useState, useEffect } from 'react';
import { Download } from 'lucide-react';

export default function InstallPwaBar() {
  const [deferredPrompt, setDeferredPrompt] = useState(null);

  useEffect(() => {
    const handler = (e) => {
      e.preventDefault();
      setDeferredPrompt(e);
    };
    window.addEventListener('beforeinstallprompt', handler);
    window.addEventListener('appinstalled', () => setDeferredPrompt(null));
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  if (!deferredPrompt) return null;

  const handleInstall = async () => {
    deferredPrompt.prompt();
    await deferredPrompt.userChoice;
    setDeferredPrompt(null);
  };

  return (
    <div className="fixed bottom-20 lg:bottom-5 left-4 z-40 animate-fade">
      <button
        type="button"
        onClick={handleInstall}
        className="flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-kh-accent hover:brightness-110 text-[#0c171b] font-black text-xs shadow-xl border border-white/20 transition"
      >
        <Download className="w-4 h-4" />
        <span>تثبيت تطبيق KH EXAM على الشاشة</span>
      </button>
    </div>
  );
}
