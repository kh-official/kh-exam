import React from 'react';
import { useApp } from '../../context/AppContext';

export default function Watermark() {
  const { currentUser } = useApp();
  if (!currentUser) return null;
  const label = `${currentUser.fullName || currentUser.username} • ${currentUser.studentId || currentUser.username} • KH EXAM`;
  return (
    <div className="kh-watermark-layer" aria-hidden="true">
      {Array.from({ length: 6 }).map((_, i) => (
        <span key={i} className="kh-watermark-item">{label}</span>
      ))}
    </div>
  );
}
