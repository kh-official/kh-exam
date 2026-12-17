import React from 'react';
import { X } from 'lucide-react';

export default function Modal({ open, onClose, title, children, maxWidth = 'max-w-lg' }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 animate-fade" onClick={onClose}>
      <div
        className={`w-full ${maxWidth} glass-card rounded-3xl overflow-hidden flex flex-col max-h-[88vh]`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-slate-200 dark:border-[#213840] flex items-center justify-between gap-2">
          <h3 className="font-black text-sm sm:text-base truncate">{title}</h3>
          <button type="button" onClick={onClose} className="p-1.5 rounded-xl hover:bg-slate-100 dark:hover:bg-[#192d35]">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-5 overflow-y-auto custom-scroll space-y-4">{children}</div>
      </div>
    </div>
  );
}
