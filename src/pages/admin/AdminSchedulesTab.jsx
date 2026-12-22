import { broadcastLiveSignal } from '../../services/dataService';
import { supabase, isSupabaseConfigured } from '../../services/supabaseClient';
import React, { useState, useEffect } from 'react';
import { Plus, Trash2, CalendarPlus, Ban, CheckCircle2, Link2, CalendarRange, Pencil } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import Modal from '../../components/common/Modal';
import { ARABIC_DAYS, SCHEDULE_TYPES, formatTime12h } from '../../utils/formatters';
import {
  GROUP_OPTIONS, DOUBLE_SECTION_OPTIONS, SESSION_KINDS, ENTRY_TYPES, AGENDA_MILESTONES,
  getWeekStartSaturday, getNextWeekStartSaturday, formatWeekRangeAr, formatLectureAudience, generateQuizScheduleFromTimetable
} from '../../utils/scheduleHelpers';
import { uid } from '../../utils/crypto';

export default function AdminSchedulesTab() {
  const { state, updateState, activeTerm, activeTermSubjects, addNotification, updateLinkedNotification, showToast } = useApp();
  const [subTab, setSubTab] = useState('lectures'); // lectures | exam_sched | agenda | daily
  const [filterGroup, setFilterGroup] = useState('all');
  const [filterKind, setFilterKind] = useState('all'); // all | lecture | section
  const [filterSection, setFilterSection] = useState('all'); // all | 1-2 | 3-4 ...
  // V5.5.1 Quick Extra Lecture / Section Modal
  const [extraModalOpen, setExtraModalOpen] = useState(false);
  const [exKind, setExKind] = useState('lecture');
  const [exGroup, setExGroup] = useState('A');
  const [exSection, setExSection] = useState('1-2');
  const [exWeekTarget, setExWeekTarget] = useState(thisSat);
  const [exDay, setExDay] = useState(6);
  const [exSub, setExSub] = useState(activeTermSubjects[0]?.id || '');
  const [exStart, setExStart] = useState('10:00');
  const [exEnd, setExEnd] = useState('12:00');
  const [exHall, setExHall] = useState('');
  const [exDoc, setExDoc] = useState('');
  const [exNote, setExNote] = useState('موعد إضافي');

  const thisSat = getWeekStartSaturday();
  const nextSat = getNextWeekStartSaturday();

  // Official Exam Schedule Form (No Hall — uses Ibn Al-Haytham link)
  const [eType, setEType] = useState('quiz1');
  const [eSub, setESub] = useState(activeTermSubjects[0]?.id || '');
  const [eDate, setEDate] = useState(new Date().toISOString().slice(0, 10));
  const [eTime, setETime] = useState('10:00');
  const [eEndTime, setEEndTime] = useState('12:00');
  const [eNotes, setENotes] = useState('');
  const [ibnUrl, setIbnUrl] = useState(state.config?.ibnAlHaythamUrl || '');
  const [qAutoType, setQAutoType] = useState('quiz1');
  const [qAutoWeek, setQAutoWeek] = useState(nextSat);
  const [qAutoGroup, setQAutoGroup] = useState('all');
  const [qSyllabusMap, setQSyllabusMap] = useState({});

  // Auto-pull quiz week start date from Academic Agenda (quiz1Start -> quiz1 & quiz1_sec, quiz2Start -> quiz2 & quiz2_sec)
  useEffect(() => {
    const ag = state.academicAgenda?.[activeTerm?.id] || {};
    if ((qAutoType === 'quiz1' || qAutoType === 'quiz1_sec') && ag.quiz1Start) {
      setQAutoWeek(ag.quiz1Start);
    } else if ((qAutoType === 'quiz2' || qAutoType === 'quiz2_sec') && ag.quiz2Start) {
      setQAutoWeek(ag.quiz2Start);
    }
  }, [qAutoType, activeTerm?.id, state.academicAgenda]);

  // Auto-pull manual exam schedule date from Academic Agenda when selecting midterm/practical/makeup/final
  useEffect(() => {
    const ag = state.academicAgenda?.[activeTerm?.id] || {};
    const map = {
      quiz1: ag.quiz1Start, quiz1_sec: ag.quiz1Start,
      quiz2: ag.quiz2Start, quiz2_sec: ag.quiz2Start,
      midterm: ag.midtermStart, practical: ag.practicalStart,
      makeup: ag.carryoverStart, final: ag.finalStart
    };
    if (map[eType]) setEDate(map[eType]);
  }, [eType, activeTerm?.id, state.academicAgenda]);

  // Academic Term Agenda state (always dynamically synced to activeTerm!)
  const existingAgenda = state.academicAgenda?.[activeTerm?.id] || {};
  const [agendaForm, setAgendaForm] = useState(() => {
    const init = {};
    AGENDA_MILESTONES.forEach((m) => { init[m.key] = existingAgenda[m.key] || ''; });
    init.notes = existingAgenda.notes || '';
    return init;
  });

  useEffect(() => {
    const ag = state.academicAgenda?.[activeTerm?.id] || {};
    const init = {};
    AGENDA_MILESTONES.forEach((m) => { init[m.key] = ag[m.key] || ''; });
    init.notes = ag.notes || '';
    setAgendaForm(init);
    if (activeTermSubjects[0]?.id) {
      setESub((prev) => (activeTermSubjects.some((x) => x.id === prev) ? prev : activeTermSubjects[0].id));
      setLSub((prev) => (activeTermSubjects.some((x) => x.id === prev) ? prev : activeTermSubjects[0].id));
    }
  }, [activeTerm?.id]);

  // Official Holidays inside Academic Term Agenda
  const [holName, setHolName] = useState('');
  const [holDate, setHolDate] = useState('');
  const [holEndDate, setHolEndDate] = useState('');
  const [editHol, setEditHol] = useState(null);
  const termHolidays = state.academicAgenda?.[activeTerm?.id]?.holidays || [];

  const handleResetAgenda = () => {
    if (!activeTerm?.id) return;
    if (!window.confirm(`هل أنت متأكد من تصفير وحذف جميع بيانات أجندة «${activeTerm.title}» (التواريخ والملاحظات والإجازات)؟`)) return;
    const emptyAgenda = { notes: '', holidays: [], updatedAt: new Date().toISOString() };
    updateState((prev) => ({
      ...prev,
      academicAgenda: { ...(prev.academicAgenda || {}), [activeTerm.id]: emptyAgenda }
    }), { immediate: true });
    broadcastLiveSignal('agenda_update', { termId: activeTerm.id, agenda: emptyAgenda });
    const cleared = { notes: '' };
    AGENDA_MILESTONES.forEach((m) => { cleared[m.key] = ''; });
    setAgendaForm(cleared);
    showToast('تم تصفير الأجندة الأكاديمية وحذف جميع بياناتها لحظياً ✓', 'info');
  };

  const handleAddHoliday = () => {
    if (!activeTerm?.id || !holName.trim() || !holDate) return showToast('أدخل اسم الإجازة وتاريخها أولاً', 'warning');
    const finalEnd = holEndDate && holEndDate >= holDate ? holEndDate : '';
    const newHol = { id: uid('hol'), name: holName.trim(), date: holDate, endDate: finalEnd, rangeConfirmed: Boolean(finalEnd) };
    const nextHolidays = [...termHolidays, newHol].sort((a, b) => (a.date || '').localeCompare(b.date || ''));
    const nextAgenda = { ...(state.academicAgenda?.[activeTerm.id] || {}), holidays: nextHolidays, updatedAt: new Date().toISOString() };
    updateState((prev) => ({
      ...prev,
      academicAgenda: { ...(prev.academicAgenda || {}), [activeTerm.id]: nextAgenda }
    }), { immediate: true });
    broadcastLiveSignal('agenda_update', { termId: activeTerm.id, agenda: nextAgenda });
    setHolName(''); setHolDate(''); setHolEndDate('');
    showToast('تمت إضافة الإجازة الرسمية وتحديث الجدول تلقائياً لحظياً ✓', 'success');
  };

  const handleSaveEditHoliday = (e) => {
    e.preventDefault();
    if (!activeTerm?.id || !editHol || !editHol.name?.trim() || !editHol.date) return;
    const finalEnd = editHol.endDate && editHol.endDate >= editHol.date ? editHol.endDate : '';
    const updated = { ...editHol, name: editHol.name.trim(), endDate: finalEnd, rangeConfirmed: true };
    const nextHolidays = termHolidays.map((h) => (h.id === updated.id ? updated : h)).sort((a, b) => (a.date || '').localeCompare(b.date || ''));
    const nextAgenda = { ...(state.academicAgenda?.[activeTerm.id] || {}), holidays: nextHolidays, updatedAt: new Date().toISOString() };
    updateState((prev) => ({
      ...prev,
      academicAgenda: { ...(prev.academicAgenda || {}), [activeTerm.id]: nextAgenda }
    }), { immediate: true });
    broadcastLiveSignal('agenda_update', { termId: activeTerm.id, agenda: nextAgenda });
    setEditHol(null);
    showToast('تم تحديث تواريخ الإجازة الرسمية ومزامنتها لحظياً ✓', 'success');
  };

  const handleDeleteHoliday = (holId) => {
    if (!activeTerm?.id) return;
    const nextHolidays = termHolidays.filter((h) => h.id !== holId);
    const nextAgenda = { ...(state.academicAgenda?.[activeTerm.id] || {}), holidays: nextHolidays, updatedAt: new Date().toISOString() };
    updateState((prev) => ({
      ...prev,
      academicAgenda: { ...(prev.academicAgenda || {}), [activeTerm.id]: nextAgenda }
    }), { immediate: true });
    broadcastLiveSignal('agenda_update', { termId: activeTerm.id, agenda: nextAgenda });
    showToast('تم حذف الإجازة الرسمية ✓', 'info');
  };

  // Lecture / Section Schedule Form (Separate Groups A/B/C + Paired Double Sections 1&2 .. 19&20)
  const [lDay, setLDay] = useState(6);
  const [lSub, setLSub] = useState(activeTermSubjects[0]?.id || '');
  const [lKind, setLKind] = useState('lecture'); // lecture | section
  const [lEntryType, setLEntryType] = useState('regular');
  const [lWeekTarget, setLWeekTarget] = useState(nextSat);
  const [lGroup, setLGroup] = useState('A');
  const [lSection, setLSection] = useState('1-2');
  const [lHall, setLHall] = useState('');
  const [lDoc, setLDoc] = useState('');
  const [lStart, setLStart] = useState('09:00');
  const [lEnd, setLEnd] = useState('11:00');
  const [lStatus, setLStatus] = useState('normal');
  const [lNote, setLNote] = useState('');

  // Edit Lecture / Section Modal (Fix A) & Edit Official Exam Schedule Modal (Fix B)
  const [editLec, setEditLec] = useState(null);
  const [editExamSch, setEditExamSch] = useState(null);

  const saveEditLec = (e) => {
    e.preventDefault();
    if (!editLec) return;
    updateState((prev) => ({
      ...prev,
      lecturesSchedule: (prev.lecturesSchedule || []).map((x) => (x.id === editLec.id ? { ...editLec } : x))
    }), { immediate: true });
    broadcastLiveSignal('sched_upsert', { kind: 'lec', item: { ...editLec } });
    setEditLec(null);
    showToast('تم حفظ تعديلات المحاضرة/السكشن ومزامنتها لحظياً ✓', 'success');
  };

  const saveEditExamSch = (e) => {
    e.preventDefault();
    if (!editExamSch) return;
    updateState((prev) => ({
      ...prev,
      examSchedules: (prev.examSchedules || []).map((x) => (x.id === editExamSch.id ? { ...editExamSch } : x))
    }), { immediate: true });
    broadcastLiveSignal('sched_upsert', { kind: 'exam', item: { ...editExamSch } });
    const subName = state.subjects.find((s) => s.id === editExamSch.subjectId)?.name || '';
    const typeLbl = SCHEDULE_TYPES.find((t) => t.id === editExamSch.scheduleType)?.label || '';
    const timeTxt = editExamSch.examEndTime ? `من ${formatTime12h(editExamSch.examTime)} إلى ${formatTime12h(editExamSch.examEndTime)}` : `الساعة ${formatTime12h(editExamSch.examTime)}`;
    updateLinkedNotification(editExamSch.id, {
      title: `🗓️ تحديث جدول الامتحانات (${typeLbl})`,
      message: `موعد ${typeLbl} لمادة ${subName} بتاريخ ${editExamSch.examDate} (${timeTxt})${editExamSch.syllabusNotes ? ` — المقرر: ${editExamSch.syllabusNotes}` : ''} — راجع نظام ابن الهيثم لمعرفة مكان اللجنة.`
    });
    setEditExamSch(null);
    showToast('تم حفظ تعديلات الموعد وتحديث إشعار الطلاب لحظياً ✓', 'success');
  };

  // Quick Makeup Modal
  const [makeupSource, setMakeupSource] = useState(null);
  const [mDay, setMDay] = useState(6);
  const [mWeekTarget, setMWeekTarget] = useState(nextSat);
  const [mStart, setMStart] = useState('10:00');
  const [mEnd, setMEnd] = useState('12:00');
  const [mHall, setMHall] = useState('');
  const [mDoc, setMDoc] = useState('');
  const [mNote, setMNote] = useState('');

  // Daily Study Plan Form + Direct Auto-Schedule Exam Drop for Today
  const [pTitle, setPTitle] = useState('');
  const [pPlanDate, setPPlanDate] = useState(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  });
  const [editPlanId, setEditPlanId] = useState(null);
  const [pItemsText, setPItemsText] = useState('');
  const [pDropNote, setPDropNote] = useState('');
  const [pSchedExamId, setPSchedExamId] = useState('');
  const [pSchedTime, setPSchedTime] = useState('20:00');

  const saveIbnUrl = (e) => {
    e.preventDefault();
    updateState((prev) => ({ ...prev, config: { ...prev.config, ibnAlHaythamUrl: ibnUrl.trim() } }), { immediate: true });
    broadcastLiveSignal('config_patch', { ibnAlHaythamUrl: ibnUrl.trim() });
    showToast('تم حفظ رابط نظام ابن الهيثم — سيظهر تلقائياً للطلاب مع جداول الامتحانات ✓', 'success');
  };

  const handleGenerateQuizFromTimetable = (e) => {
    e.preventDefault();
    const generated = generateQuizScheduleFromTimetable({
      lecturesSchedule: state.lecturesSchedule || [],
      termId: activeTerm.id,
      scheduleType: qAutoType,
      weekStartDate: qAutoWeek,
      groupFilter: qAutoGroup,
      syllabusBySubject: qSyllabusMap,
      idFactory: () => uid('esch')
    });
    if (!generated.length) {
      return showToast(
        qAutoType.endsWith('_sec')
          ? 'لا توجد سكاشن مضافة في جدول الأسبوع بعد — أضف السكاشن أولاً في تبويب المحاضرات والسكاشن'
          : 'لا توجد محاضرات مضافة في جدول الأسبوع بعد — أضف المحاضرات أولاً في تبويب المحاضرات والسكاشن',
        'warning'
      );
    }
    updateState((prev) => {
      // Remove previous auto-generated entries for the same quiz type & group scope to prevent duplicates
      const kept = (prev.examSchedules || []).filter((x) => {
        if (x.termId !== activeTerm.id || x.scheduleType !== qAutoType || !x.generatedFromTimetable) return true;
        if (qAutoGroup !== 'all' && x.group !== qAutoGroup) return true;
        return false;
      });
      return { ...prev, examSchedules: [...kept, ...generated] };
    });
    const typeLbl = SCHEDULE_TYPES.find((t) => t.id === qAutoType)?.label || 'الكويز';
    addNotification({
      title: `⚡ نزل جدول ${typeLbl} تلقائياً!`,
      message: `تم توليد ${generated.length} موعداً حسب جدول محاضراتك/سكاشنك — افتح مركز الجداول لمعرفة مواعيدك والمقرر المطلوب.`
    });
    showToast(`تم توليد ${generated.length} موعداً لـ ${typeLbl} تلقائياً من الجدول الأسبوعي ✓`, 'success');
  };

  const addExamSchedule = (e) => {
    e.preventDefault();
    if (!eSub || !eDate) return;
    const UNIFIED_SINGLE_TYPES = ['final', 'midterm', 'practical', 'makeup'];
    if (UNIFIED_SINGLE_TYPES.includes(eType)) {
      const existing = (state.examSchedules || []).find(
        (x) => x.termId === activeTerm.id && x.scheduleType === eType && x.subjectId === eSub
      );
      if (existing) {
        const typeLbl = SCHEDULE_TYPES.find((t) => t.id === eType)?.label || '';
        setEditExamSch({ ...existing });
        return showToast(`⚠️ هذه المادة مضافة بالفعل في جدول «${typeLbl}» — تم فتح نافذة تعديلها مباشرة`, 'warning');
      }
    }
    const rec = {
      id: uid('esch'),
      termId: activeTerm.id,
      scheduleType: eType,
      subjectId: eSub,
      examDate: eDate,
      examTime: eTime,
      examEndTime: eEndTime || '',
      syllabusNotes: eNotes.trim()
    };
    updateState((prev) => ({ ...prev, examSchedules: [...(prev.examSchedules || []), rec] }), { immediate: true });
    broadcastLiveSignal('sched_upsert', { kind: 'exam', item: rec });
    const subName = state.subjects.find((s) => s.id === eSub)?.name || '';
    const typeLbl = SCHEDULE_TYPES.find((t) => t.id === eType)?.label || '';
    const timeTxt = rec.examEndTime ? `من ${formatTime12h(rec.examTime)} إلى ${formatTime12h(rec.examEndTime)}` : `الساعة ${formatTime12h(rec.examTime)}`;
    addNotification({
      refId: rec.id,
      title: `🗓️ تحديث جدول الامتحانات (${typeLbl})`,
      message: `موعد ${typeLbl} لمادة ${subName} بتاريخ ${eDate} (${timeTxt})${rec.syllabusNotes ? ` — المقرر: ${rec.syllabusNotes}` : ''} — راجع نظام ابن الهيثم لمعرفة مكان اللجنة.`
    });
    setENotes('');
    showToast('تمت إضافة الموعد لجدول الامتحانات وإشعار الطلاب لحظياً ✓', 'success');
  };

  const saveAcademicAgenda = (e) => {
    e.preventDefault();
    if (!activeTerm?.id) return;
    let autoCount = 0;
    updateState((prev) => {
      let nextExamSchedules = [...(prev.examSchedules || [])];
      const syncQuizPair = (startDate, lecType, secType) => {
        if (!startDate) return;
        [lecType, secType].forEach((qType) => {
          // Preserve any existing syllabus notes per subject
          const prevNotes = {};
          nextExamSchedules
            .filter((x) => x.termId === activeTerm.id && x.scheduleType === qType && x.syllabusNotes)
            .forEach((x) => { prevNotes[x.subjectId] = x.syllabusNotes; });
          const gen = generateQuizScheduleFromTimetable({
            lecturesSchedule: prev.lecturesSchedule || [],
            termId: activeTerm.id,
            scheduleType: qType,
            weekStartDate: startDate,
            groupFilter: 'all',
            syllabusBySubject: { ...prevNotes, ...qSyllabusMap },
            idFactory: () => uid('esch')
          });
          if (gen.length > 0) {
            nextExamSchedules = nextExamSchedules.filter((x) => !(x.termId === activeTerm.id && x.scheduleType === qType && x.generatedFromTimetable));
            nextExamSchedules = [...nextExamSchedules, ...gen];
            autoCount += gen.length;
          }
        });
      };
      syncQuizPair(agendaForm.quiz1Start, 'quiz1', 'quiz1_sec');
      syncQuizPair(agendaForm.quiz2Start, 'quiz2', 'quiz2_sec');

      return {
        ...prev,
        examSchedules: nextExamSchedules,
        academicAgenda: { ...(prev.academicAgenda || {}), [activeTerm.id]: { ...agendaForm, holidays: prev.academicAgenda?.[activeTerm.id]?.holidays || [], updatedAt: new Date().toISOString() } }
      };
    });
    broadcastLiveSignal('agenda_update', { termId: activeTerm.id, agenda: { ...agendaForm, holidays: termHolidays, updatedAt: new Date().toISOString() } });
    addNotification({
      title: `📅 تحديث الأجندة الأكاديمية — ${activeTerm.title}`,
      message: autoCount > 0
        ? `تم تحديث الأجندة وتوزيع ${autoCount} موعد كويز (محاضرات وسكاشن) تلقائياً في جدول الامتحانات!`
        : 'تم تحديث مواعيد بداية ونهاية الترم والكويزات والميدتيرم والفاينل في قسم الجداول.'
    });
    showToast(
      autoCount > 0
        ? `تم حفظ الأجندة وتوزيع ${autoCount} موعد كويز تلقائياً على جدول المحاضرات والسكاشن ✓`
        : 'تم حفظ الأجندة الأكاديمية وربط تواريخها بجداول الامتحانات ✓',
      'success'
    );
  };

  const addLecture = (e) => {
    e.preventDefault();
    if (!lSub) return;
    const rec = {
      id: uid('lec'),
      termId: activeTerm.id,
      dayOfWeek: Number(lDay),
      subjectId: lSub,
      sessionKind: lKind,
      entryType: lEntryType,
      targetWeekStart: lEntryType === 'regular' ? '' : lWeekTarget,
      group: lGroup,
      section: lKind === 'section' ? lSection : 'group_all',
      lectureHall: lHall.trim(),
      doctorName: lDoc.trim(),
      startTime: lStart,
      endTime: lEnd,
      status: lStatus,
      urgentNote: lNote.trim()
    };
    updateState((prev) => ({ ...prev, lecturesSchedule: [...(prev.lecturesSchedule || []), rec] }), { immediate: true });
    broadcastLiveSignal('sched_upsert', { kind: 'lec', item: rec });
    if (lEntryType !== 'regular') {
      const subName = state.subjects.find((s) => s.id === lSub)?.name || '';
      const kindLbl = lEntryType === 'makeup' ? 'محاضرة تعويضية' : 'محاضرة إضافية';
      addNotification({
        title: `📅 ${kindLbl} — ${subName}`,
        message: `${ARABIC_DAYS[Number(lDay)]} من ${formatTime12h(lStart)} إلى ${formatTime12h(lEnd)} (${formatLectureAudience(rec)})${lHall ? ` • ${lHall}` : ''}`
      });
    }
    setLHall(''); setLDoc(''); setLNote(''); setLStatus('normal');
    showToast('تمت إضافة الموعد إلى جدول الأسبوع بنجاح ✓', 'success');
  };

  const toggleCancelLecture = (lec) => {
    const nextStatus = lec.status === 'canceled' ? 'normal' : 'canceled';
    const updatedLec = { ...lec, status: nextStatus, canceled: nextStatus === 'canceled', canceledWeekStart: nextStatus === 'canceled' ? getWeekStartSaturday() : '' };
    updateState((prev) => ({
      ...prev,
      lecturesSchedule: prev.lecturesSchedule.map((x) => (x.id === lec.id ? updatedLec : x))
    }), { immediate: true });
    broadcastLiveSignal('sched_upsert', { kind: 'lec', item: updatedLec });
    const subName = state.subjects.find((s) => s.id === lec.subjectId)?.name || '';
    if (nextStatus === 'canceled') {
      addNotification({
        title: `⛔ إلغاء ${lec.sessionKind === 'section' ? 'سكشن' : 'محاضرة'} — ${subName}`,
        message: `تم إلغاء موعد يوم ${ARABIC_DAYS[lec.dayOfWeek]} (${formatTime12h(lec.startTime)}) — ${formatLectureAudience(lec)}.`
      });
    }
    showToast(nextStatus === 'canceled' ? 'تم تحديد الموعد كملغي وإشعار الطلاب ✓' : 'تمت إعادة تفعيل الموعد ✓', 'info');
  };

  const openExtraModal = (src = null) => {
    setExKind(src?.sessionKind === 'section' ? 'section' : 'lecture');
    setExGroup(src?.group || (filterGroup !== 'all' ? filterGroup : 'A'));
    setExSection(src?.section && src.section !== 'group_all' ? src.section : (filterSection !== 'all' ? filterSection : '1-2'));
    setExWeekTarget(thisSat);
    setExDay(src?.dayOfWeek ?? 6);
    setExSub(src?.subjectId || activeTermSubjects[0]?.id || '');
    setExStart(src?.startTime || '10:00');
    setExEnd(src?.endTime || '12:00');
    setExHall(src?.lectureHall || '');
    setExDoc(src?.doctorName || '');
    setExNote(src ? `حصة إضافية — ${state.subjects.find((s) => s.id === src.subjectId)?.name || ''}` : 'موعد إضافي');
    setExtraModalOpen(true);
  };

  const saveExtraLecture = (e) => {
    e.preventDefault();
    if (!activeTerm?.id || !exSub) return;
    const rec = {
      id: uid('lec'),
      termId: activeTerm.id,
      dayOfWeek: Number(exDay),
      subjectId: exSub,
      sessionKind: exKind,
      entryType: 'extra',
      targetWeekStart: exWeekTarget,
      group: exGroup,
      section: exKind === 'section' ? exSection : 'group_all',
      lectureHall: exHall.trim(),
      doctorName: exDoc.trim(),
      startTime: exStart,
      endTime: exEnd,
      status: 'normal',
      urgentNote: exNote.trim()
    };
    updateState((prev) => ({ ...prev, lecturesSchedule: [rec, ...(prev.lecturesSchedule || [])] }), { immediate: true });
    broadcastLiveSignal('sched_upsert', { kind: 'lecture', item: rec });
    const sName = state.subjects.find((s) => s.id === exSub)?.name || '';
    addNotification({
      refId: rec.id,
      title: `🟣 ${exKind === 'section' ? 'سكشن إضافي' : 'محاضرة إضافية'} — ${sName}`,
      message: `${ARABIC_DAYS[rec.dayOfWeek]} (${formatWeekRangeAr(exWeekTarget)}) من ${formatTime12h(exStart)} إلى ${formatTime12h(exEnd)} • ${formatLectureAudience(rec)}${exHall.trim() ? ` • ${exHall.trim()}` : ''}`
    });
    setExtraModalOpen(false);
    showToast('تمت إضافة الموعد الإضافي وإشعار الطلاب فوراً 🟣✓', 'success');
  };

  const openMakeupModal = (lec) => {
    setMakeupSource(lec);
    setMDay(lec.dayOfWeek);
    setMWeekTarget(nextSat);
    setMStart(lec.startTime || '10:00');
    setMEnd(lec.endTime || '12:00');
    setMHall(lec.lectureHall || '');
    setMDoc(lec.doctorName || '');
    setMNote(`تعويض عن موعد ${ARABIC_DAYS[lec.dayOfWeek]}`);
  };

  const saveMakeupLecture = (e) => {
    e.preventDefault();
    if (!makeupSource) return;
    const rec = {
      id: uid('lec'),
      termId: activeTerm.id,
      dayOfWeek: Number(mDay),
      subjectId: makeupSource.subjectId,
      sessionKind: makeupSource.sessionKind || 'lecture',
      entryType: 'makeup',
      targetWeekStart: mWeekTarget,
      group: makeupSource.group || 'A',
      section: makeupSource.section || 'group_all',
      lectureHall: mHall.trim(),
      doctorName: mDoc.trim(),
      startTime: mStart,
      endTime: mEnd,
      status: 'normal',
      urgentNote: mNote.trim()
    };
    updateState((prev) => ({ ...prev, lecturesSchedule: [...(prev.lecturesSchedule || []), rec] }), { immediate: true });
    broadcastLiveSignal('sched_upsert', { kind: 'lec', item: rec });
    const subName = state.subjects.find((s) => s.id === rec.subjectId)?.name || '';
    addNotification({
      title: `🟠 محاضرة تعويضية — ${subName}`,
      message: `تظهر بداية من أسبوع (${formatWeekRangeAr(mWeekTarget)}): يوم ${ARABIC_DAYS[rec.dayOfWeek]} من ${formatTime12h(rec.startTime)} إلى ${formatTime12h(rec.endTime)} • ${mHall || 'المدرج المحدد'}.`
    });
    setMakeupSource(null);
    showToast('تمت جدولة المحاضرة التعويضية وإرسال إشعار للطلاب ✓', 'success');
  };

  const nowDt = new Date();
  const todayLocalIso = `${nowDt.getFullYear()}-${String(nowDt.getMonth() + 1).padStart(2, '0')}-${String(nowDt.getDate()).padStart(2, '0')}`;
  const activeTermSubIds = new Set(activeTermSubjects.map((x) => x.id));
  const activeTermExams = (state.exams || []).filter((ex) => activeTermSubIds.has(ex.subjectId));
  const todayAutoExams = activeTermExams.filter((ex) => ex.publishAt && ex.publishAt.slice(0, 10) === todayLocalIso);

  const saveDailyPlan = (e) => {
    e.preventDefault();
    if (!pTitle.trim()) return;
    const targetDate = pPlanDate || todayLocalIso;
    const isFuturePlan = targetDate > todayLocalIso;
    const items = pItemsText.split('\n').map((line) => line.trim()).filter(Boolean);
    const rec = { id: editPlanId || uid('plan'), termId: activeTerm.id, planDate: targetDate, title: pTitle.trim(), items, examDropNote: pDropNote.trim() };
    updateState((prev) => {
      let nextExams = prev.exams;
      if (pSchedExamId && pSchedTime) {
        const dropIso = `${targetDate}T${pSchedTime}`;
        nextExams = (prev.exams || []).map((ex) => (ex.id === pSchedExamId ? { ...ex, publishAt: dropIso, published: false } : ex));
      }
      const filteredPlans = (prev.dailyStudyPlans || []).filter((p) => p.id !== rec.id);
      return { ...prev, exams: nextExams, dailyStudyPlans: [rec, ...filteredPlans] };
    }, { immediate: true });
    broadcastLiveSignal('daily_plan', { plan: rec });
    const chosenExam = activeTermExams.find((ex) => ex.id === pSchedExamId);
    if (!isFuturePlan) {
      addNotification({
        refId: rec.id,
        title: '✨ خطة مذاكرة اليوم جاهزة!',
        message: chosenExam ? `${pTitle.trim()} — ينزل امتحان «${chosenExam.title}» تلقائياً اليوم الساعة ${formatTime12h(pSchedTime)}` : pTitle.trim()
      });
    }
    setPTitle(''); setPItemsText(''); setPDropNote(''); setPSchedExamId(''); setEditPlanId(null); setPPlanDate(todayLocalIso);
    showToast(isFuturePlan ? `تمت جدولة خطة يوم ${targetDate} — ستظهر للطلاب تلقائياً في يومها ✓` : 'تم نشر خطة مذاكرة اليوم للطلاب لحظياً ✓', 'success');
  };

  const termExamSchedules = (state.examSchedules || []).filter((s) => s.termId === activeTerm?.id);
  const termLectures = (state.lecturesSchedule || [])
    .filter((l) => l.termId === activeTerm?.id)
    .filter((l) => filterGroup === 'all' || l.group === filterGroup)
    .filter((l) => filterKind === 'all' || (l.sessionKind || 'lecture') === filterKind)
    .filter((l) => filterKind !== 'section' || filterSection === 'all' || String(l.section || '') === filterSection);

  // V5.3 Smart Schedule Image Reader (Gemini Vision Edge Function + JSON Import + Editable Preview)
  const [aiModalOpen, setAiModalOpen] = useState(false);
  const [aiKind, setAiKind] = useState('exam_sched');
  const [aiBusy, setAiBusy] = useState(false);
  const [aiJsonInput, setAiJsonInput] = useState('');
  const [aiPreview, setAiPreview] = useState(null);

  const matchSubjectIdByName = (rawName = '') => {
    const norm = String(rawName || '').trim().toLowerCase().replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه');
    const found = activeTermSubjects.find((s) => {
      const sn = (s.name || '').toLowerCase().replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه');
      return sn === norm || sn.includes(norm) || norm.includes(sn);
    });
    return found?.id || activeTermSubjects[0]?.id || '';
  };

  const handleAiImageUpload = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!isSupabaseConfigured || !supabase) {
      return showToast('يرجى تفعيل دالة parse-schedule-image مع مفتاح GEMINI_API_KEY على Supabase أولاً (أو استخدم استيراد JSON أدناه)', 'warning');
    }
    setAiBusy(true);
    try {
      const dataUrl = await new Promise((resolve, reject) => {
        const rd = new FileReader();
        rd.onload = () => resolve(String(rd.result || ''));
        rd.onerror = reject;
        rd.readAsDataURL(file);
      });
      const base64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
      const { data, error } = await supabase.functions.invoke('parse-schedule-image', {
        body: { kind: aiKind, imageBase64: base64, mimeType: file.type || 'image/jpeg', subjectNames: activeTermSubjects.map((s) => s.name) }
      });
      if (error || !data?.ok || !data?.data) {
        const errCode = data?.error || error?.message || 'PARSE_FAILED';
        showToast(errCode === 'MISSING_GEMINI_API_KEY' ? 'أضف مفتاح GEMINI_API_KEY المجاني في Supabase Secrets لتفعيل قراءة الصور بالذكاء الاصطناعي' : `تعذر قراءة الصورة تلقائياً (${errCode}) — يمكنك استخدام استيراد JSON`, 'warning');
        return;
      }
      const d = data.data;
      setAiPreview({ kind: aiKind, agenda: d.agenda || {}, holidays: d.holidays || [], rows: d.rows || [] });
      showToast('تم استخراج البيانات بنجاح! راجع الجدول أدناه وعدّل أي خانة قبل الحفظ ✓', 'success');
    } catch {
      showToast('تعذر الاتصال بدالة parse-schedule-image على Supabase', 'error');
    } finally {
      setAiBusy(false);
    }
  };

  const handleParseAiJson = () => {
    try {
      const d = JSON.parse(aiJsonInput.trim());
      setAiPreview({ kind: aiKind, agenda: d.agenda || {}, holidays: d.holidays || [], rows: d.rows || (Array.isArray(d) ? d : []) });
      showToast('تم تحميل البيانات للمعاينة — راجعها واضغط اعتماد وحفظ ✓', 'success');
    } catch {
      showToast('صيغة JSON غير صالحة — تأكد من نسخ الكود كاملاً', 'error');
    }
  };

  const handleJsonFileUpload = (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const raw = String(reader.result || '').trim();
        setAiJsonInput(raw);
        const d = JSON.parse(raw);
        setAiPreview({ kind: aiKind, agenda: d.agenda || {}, holidays: d.holidays || [], rows: d.rows || (Array.isArray(d) ? d : []) });
        showToast(`تمت قراءة ملف ${file.name} بنجاح — راجع كل الخانات أدناه قبل الحفظ ✓`, 'success');
      } catch {
        showToast('ملف JSON غير صالح — تأكد من سلامة تنسيق الملف', 'error');
      }
    };
    reader.readAsText(file);
  };

  const handleCommitAiPreview = () => {
    if (!aiPreview || !activeTerm?.id) return;
    if (aiPreview.kind === 'agenda') {
      const nextAg = { ...(state.academicAgenda?.[activeTerm.id] || {}), ...(aiPreview.agenda || {}), updatedAt: new Date().toISOString() };
      const existingHols = nextAg.holidays || [];
      const newHols = (aiPreview.holidays || []).filter((h) => h.name && h.date).map((h) => ({
        id: uid('hol'), name: h.name, date: h.date, endDate: h.endDate || '', rangeConfirmed: Boolean(h.endDate)
      }));
      nextAg.holidays = [...existingHols, ...newHols];
      updateState((prev) => ({ ...prev, academicAgenda: { ...(prev.academicAgenda || {}), [activeTerm.id]: nextAg } }), { immediate: true });
      broadcastLiveSignal('agenda_update', { termId: activeTerm.id, agenda: nextAg });
      showToast('تم اعتماد وحفظ الأجندة الأكاديمية والإجازات بنجاح ✓', 'success');
    } else if (aiPreview.kind === 'exam_sched') {
      const created = (aiPreview.rows || []).filter((r) => r.examDate).map((r) => ({
        id: uid('esch'), termId: activeTerm.id, subjectId: r.subjectId || matchSubjectIdByName(r.subjectName),
        scheduleType: r.scheduleType || 'final', examDate: r.examDate, examTime: r.examTime || '10:00',
        examEndTime: r.examEndTime || '12:00', syllabusNotes: r.syllabusNotes || ''
      }));
      if (!created.length) return showToast('لا توجد صفوف صالحة للحفظ', 'warning');
      updateState((prev) => ({ ...prev, examSchedules: [...created, ...(prev.examSchedules || [])] }), { immediate: true });
      showToast(`تم اعتماد وإضافة ${created.length} موعد امتحان بنجاح ✓`, 'success');
    } else {
      const created = (aiPreview.rows || []).map((r) => ({
        id: uid('lec'), termId: activeTerm.id, entryType: 'regular',
        sessionKind: r.sessionKind === 'section' ? 'section' : 'lecture',
        group: r.group || 'A', section: r.sessionKind === 'section' ? (r.section || '1-2') : '',
        dayOfWeek: Number(r.dayOfWeek ?? 6), subjectId: r.subjectId || matchSubjectIdByName(r.subjectName),
        startTime: r.startTime || '09:00', endTime: r.endTime || '10:45',
        lectureHall: r.lectureHall || '', doctorName: r.doctorName || '', status: 'normal', urgentNote: ''
      }));
      if (!created.length) return showToast('لا توجد محاضرات أو سكاشن صالحة للحفظ', 'warning');
      updateState((prev) => ({ ...prev, lecturesSchedule: [...created, ...(prev.lecturesSchedule || [])] }), { immediate: true });
      showToast(`تم اعتماد وإضافة ${created.length} محاضرة/سكشن للجدول بنجاح ✓`, 'success');
    }
    setAiModalOpen(false);
    setAiPreview(null);
    setAiJsonInput('');
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => setSubTab('lectures')} className={`px-4 py-2 rounded-xl text-xs font-black ${subTab === 'lectures' ? 'bg-kh-accent text-[#0c171b]' : 'glass-card text-slate-400'}`}>🏫 جدول المحاضرات والسكاشن</button>
        <button type="button" onClick={() => setSubTab('exam_sched')} className={`px-4 py-2 rounded-xl text-xs font-black ${subTab === 'exam_sched' ? 'bg-kh-gold text-[#0c171b]' : 'glass-card text-slate-400'}`}>🗓️ جداول الامتحانات + ابن الهيثم</button>
        <button type="button" onClick={() => setSubTab('agenda')} className={`px-4 py-2 rounded-xl text-xs font-black ${subTab === 'agenda' ? 'bg-sky-400 text-[#0c171b]' : 'glass-card text-slate-400'}`}>📅 الأجندة الأكاديمية للترم</button>
        <button type="button" onClick={() => setSubTab('daily')} className={`px-4 py-2 rounded-xl text-xs font-black ${subTab === 'daily' ? 'bg-emerald-400 text-[#0c171b]' : 'glass-card text-slate-400'}`}>✨ جدول مذاكرة اليوم</button>
        <button type="button" onClick={() => { setAiKind(subTab === 'daily' ? 'exam_sched' : subTab); setAiPreview(null); setAiModalOpen(true); }} className="px-4 py-2 rounded-xl text-xs font-black bg-purple-500/20 text-purple-300 border border-purple-500/40 hover:bg-purple-500/30 transition">📷 استيراد ذكي من صورة الجدول / JSON</button>
      </div>

      {subTab === 'lectures' && (
        <div className="space-y-4">
          <form onSubmit={addLecture} className="glass-card rounded-2xl p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            <div>
              <label className="block text-[11px] font-black text-kh-accent mb-1">تصنيف الموعد</label>
              <select value={lEntryType} onChange={(e) => setLEntryType(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-kh-accent/40 text-xs font-bold">
                {ENTRY_TYPES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-black text-slate-400 mb-1">نوع الحصة</label>
              <select value={lKind} onChange={(e) => setLKind(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-slate-200 dark:border-[#243d46] text-xs font-bold">
                {SESSION_KINDS.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-black text-kh-gold mb-1">المجموعة (منفصلة)</label>
              <select value={lGroup} onChange={(e) => setLGroup(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-amber-500/40 text-xs font-bold">
                {GROUP_OPTIONS.map((g) => <option key={g.id} value={g.id}>{g.label}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-black text-kh-gold mb-1">
                {lKind === 'section' ? 'السكشن المزدوج المستهدف' : 'نطاق المحاضرة'}
              </label>
              {lKind === 'section' ? (
                <select value={lSection} onChange={(e) => setLSection(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-amber-500/40 text-xs font-bold">
                  {DOUBLE_SECTION_OPTIONS.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
                </select>
              ) : (
                <div className="w-full px-3 py-2 rounded-xl bg-slate-100/60 dark:bg-[#0d181c]/60 border border-slate-200 dark:border-[#243d46] text-xs font-bold text-slate-400">
                  تظهر لطلاب {GROUP_OPTIONS.find((g) => g.id === lGroup)?.label} فقط
                </div>
              )}
            </div>

            {lEntryType !== 'regular' && (
              <div className="sm:col-span-2 lg:col-span-4 p-3 rounded-xl bg-amber-500/10 border border-amber-500/35 flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-black text-kh-gold">
                  📆 اختر الأسبوع الذي تظهر فيه الـ {lEntryType === 'makeup' ? 'محاضرة التعويضية' : 'محاضرة الإضافية'} (بداية من يوم السبت):
                </div>
                <select value={lWeekTarget} onChange={(e) => setLWeekTarget(e.target.value)} className="px-3 py-2 rounded-xl bg-white dark:bg-[#0d181c] border border-amber-500/40 text-xs font-black">
                  <option value={thisSat}>الأسبوع الحالي ({formatWeekRangeAr(thisSat)})</option>
                  <option value={nextSat}>الأسبوع القادم ({formatWeekRangeAr(nextSat)})</option>
                </select>
              </div>
            )}

            <div>
              <label className="block text-[11px] font-black text-slate-400 mb-1">اليوم</label>
              <select value={lDay} onChange={(e) => setLDay(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-slate-200 dark:border-[#243d46] text-xs font-bold">
                {ARABIC_DAYS.map((d, i) => <option key={i} value={i}>{d}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-black text-slate-400 mb-1">المادة الدراسية</label>
              <select value={lSub} onChange={(e) => setLSub(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-slate-200 dark:border-[#243d46] text-xs font-bold">
                {activeTermSubjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-black text-kh-accent mb-1">⏰ وقت البداية (من)</label>
              <input type="time" value={lStart} onChange={(e) => setLStart(e.target.value)} required className="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-kh-accent/40 text-xs font-bold" />
            </div>
            <div>
              <label className="block text-[11px] font-black text-kh-gold mb-1">⏰ وقت النهاية (إلى)</label>
              <input type="time" value={lEnd} onChange={(e) => setLEnd(e.target.value)} required className="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-amber-500/40 text-xs font-bold" />
            </div>
            <div>
              <label className="block text-[11px] font-black text-slate-400 mb-1">اسم المدرج / القاعة</label>
              <input value={lHall} onChange={(e) => setLHall(e.target.value)} placeholder="مثلاً: مدرج 3 — مبنى التجارة" className="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-slate-200 dark:border-[#243d46] text-xs font-bold" />
            </div>
            <div>
              <label className="block text-[11px] font-black text-slate-400 mb-1">اسم الدكتور / المعيد</label>
              <input value={lDoc} onChange={(e) => setLDoc(e.target.value)} placeholder="مثلاً: د. خيري حاسم" className="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-slate-200 dark:border-[#243d46] text-xs font-bold" />
            </div>
            <div>
              <label className="block text-[11px] font-black text-slate-400 mb-1">حالة الموعد</label>
              <select value={lStatus} onChange={(e) => setLStatus(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-slate-200 dark:border-[#243d46] text-xs font-bold">
                <option value="normal">عادية (في موعدها)</option>
                <option value="moved">تم تغيير المدرج / الموعد</option>
                <option value="canceled">ملغاة</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-black text-slate-400 mb-1">ملاحظة عاجلة (اختياري)</label>
              <input value={lNote} onChange={(e) => setLNote(e.target.value)} placeholder="مثلاً: تم نقلها لمدرج 5" className="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-slate-200 dark:border-[#243d46] text-xs font-bold" />
            </div>
            <button type="submit" className="sm:col-span-2 lg:col-span-4 py-2.5 rounded-xl bg-kh-accent text-[#0c171b] text-xs font-black">
              + إضافة إلى جدول الأسبوع ✓
            </button>
          </form>

          {/* Admin Filter Bar (V5.4 Group + Kind Filter + Bulk Delete All) */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-black text-slate-400">المجموعة:</span>
              <button type="button" onClick={() => setFilterGroup('all')} className={`px-3 py-1.5 rounded-xl text-xs font-black ${filterGroup === 'all' ? 'bg-kh-accent text-[#0c171b]' : 'glass-card text-slate-400'}`}>الكل</button>
              {GROUP_OPTIONS.map((g) => (
                <button key={g.id} type="button" onClick={() => setFilterGroup(g.id)} className={`px-3 py-1.5 rounded-xl text-xs font-black ${filterGroup === g.id ? 'bg-kh-gold text-[#0c171b]' : 'glass-card text-slate-400'}`}>
                  {g.label}
                </button>
              ))}
              <span className="text-xs font-black text-slate-400 mr-2">النوع:</span>
              <button type="button" onClick={() => { setFilterKind('all'); setFilterSection('all'); }} className={`px-3 py-1.5 rounded-xl text-xs font-black ${filterKind === 'all' ? 'bg-white text-[#0c171b]' : 'glass-card text-slate-400'}`}>الكل ({termLectures.length})</button>
              <button type="button" onClick={() => { setFilterKind('lecture'); setFilterSection('all'); }} className={`px-3 py-1.5 rounded-xl text-xs font-black ${filterKind === 'lecture' ? 'bg-sky-500 text-white' : 'bg-sky-500/15 text-sky-300 border border-sky-500/30'}`}>🎓 محاضرات فقط</button>
              <button type="button" onClick={() => setFilterKind('section')} className={`px-3 py-1.5 rounded-xl text-xs font-black ${filterKind === 'section' ? 'bg-purple-500 text-white' : 'bg-purple-500/15 text-purple-300 border border-purple-500/30'}`}>🧪 سكاشن فقط</button>
              {filterKind === 'section' && (
                <select value={filterSection} onChange={(e) => setFilterSection(e.target.value)} className="px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-purple-500/45 text-xs font-black text-purple-200">
                  <option value="all">كل السكاشن المزدوجة</option>
                  {DOUBLE_SECTION_OPTIONS.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
                </select>
              )}
              <button type="button" onClick={() => openExtraModal(null)} className="px-3 py-1.5 rounded-xl bg-fuchsia-500/20 hover:bg-fuchsia-500/30 text-fuchsia-300 border border-fuchsia-500/40 text-xs font-black">
                🟣 + إضافة إضافية
              </button>
            </div>
            {termLectures.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  const scopeLbl = `${filterGroup === 'all' ? 'كل المجموعات' : `مجموعة ${filterGroup}`} — ${filterKind === 'all' ? 'محاضرات وسكاشن' : filterKind === 'lecture' ? 'المحاضرات فقط' : 'السكاشن فقط'}`;
                  if (!window.confirm(`⚠️ هل أنت متأكد من حذف جميع الصفوف المعروضة (${termLectures.length} صف — ${scopeLbl})؟`)) return;
                  const removeIds = new Set(termLectures.map((x) => x.id));
                  updateState((p) => ({ ...p, lecturesSchedule: (p.lecturesSchedule || []).filter((x) => !removeIds.has(x.id)) }), { immediate: true });
                  showToast(`تم مسح ${removeIds.size} صف من جدول المحاضرات والسكاشن بنجاح ✓`, 'info');
                }}
                className="px-3.5 py-1.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-400 border border-rose-500/35 text-xs font-black inline-flex items-center gap-1"
              >
                <Trash2 className="w-3.5 h-3.5" /><span>حذف الكل ({termLectures.length})</span>
              </button>
            )}
          </div>

          <div className="space-y-2">
            {termLectures.map((lec) => {
              const eType = lec.entryType || 'regular';
              const isSec = lec.sessionKind === 'section';
              return (
                <div key={lec.id} className={`glass-card rounded-2xl p-3.5 flex flex-wrap items-center justify-between gap-2 border ${lec.status === 'canceled' ? 'border-rose-500/45 bg-rose-500/5' : isSec ? 'border-purple-500/35 bg-purple-500/[0.04]' : 'border-sky-500/35 bg-sky-500/[0.04]'}`}>
                  <div className="text-xs font-bold space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <strong className="text-kh-accent">{ARABIC_DAYS[lec.dayOfWeek]}</strong>
                      <span className={`px-2 py-0.5 rounded-md text-[10px] font-black ${isSec ? 'bg-purple-500/20 text-purple-300 border border-purple-500/35' : 'bg-sky-500/20 text-sky-300 border border-sky-500/35'}`}>{isSec ? '🧪 سكشن' : '🎓 محاضرة'}</span>
                      <span className="px-2 py-0.5 rounded-md bg-amber-500/15 text-kh-gold text-[10px] font-black">{formatLectureAudience(lec)}</span>
                      {eType === 'makeup' && <span className="px-2 py-0.5 rounded-md bg-orange-500/20 text-orange-400 text-[10px] font-black">🟠 تعويضية ({formatWeekRangeAr(lec.targetWeekStart)})</span>}
                      {eType === 'extra' && <span className="px-2 py-0.5 rounded-md bg-purple-500/20 text-purple-300 text-[10px] font-black">🟣 إضافية ({formatWeekRangeAr(lec.targetWeekStart)})</span>}
                      {lec.status === 'canceled' && <span className="px-2 py-0.5 rounded-md bg-rose-500/20 text-rose-400 text-[10px] font-black">⛔ ملغية</span>}
                    </div>
                    <div>
                      {state.subjects.find((s) => s.id === lec.subjectId)?.name} | من <strong>{formatTime12h(lec.startTime)}</strong> إلى <strong>{formatTime12h(lec.endTime)}</strong>
                      {lec.lectureHall ? ` • ${lec.lectureHall}` : ''} {lec.doctorName ? ` • ${lec.doctorName}` : ''}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button type="button" onClick={() => toggleCancelLecture(lec)} className={`px-2.5 py-1.5 rounded-xl text-[11px] font-black inline-flex items-center gap-1 ${lec.status === 'canceled' ? 'bg-emerald-500/15 text-emerald-400' : 'bg-rose-500/15 text-rose-400'}`}>
                      {lec.status === 'canceled' ? <><CheckCircle2 className="w-3.5 h-3.5" /><span>إعادة تفعيل</span></> : <><Ban className="w-3.5 h-3.5" /><span>ملغية</span></>}
                    </button>
                    {eType === 'regular' && (
                      <button type="button" onClick={() => openExtraModal(lec)} className="px-2.5 py-1.5 rounded-xl bg-fuchsia-500/15 text-fuchsia-300 text-[11px] font-black inline-flex items-center gap-1">
                        <span>🟣 إضافية</span>
                      </button>
                    )}
                    {eType === 'regular' && (
                      <button type="button" onClick={() => openMakeupModal(lec)} className="px-2.5 py-1.5 rounded-xl bg-orange-500/15 text-orange-400 text-[11px] font-black inline-flex items-center gap-1">
                        <CalendarPlus className="w-3.5 h-3.5" /><span>تعويضية</span>
                      </button>
                    )}
                    <button type="button" onClick={() => setEditLec({ ...lec })} title="تعديل المحاضرة/السكشن" className="p-1.5 rounded-xl bg-sky-500/15 text-sky-300">
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button type="button" onClick={() => { updateState((p) => ({ ...p, lecturesSchedule: p.lecturesSchedule.filter((x) => x.id !== lec.id) }), { immediate: true }); broadcastLiveSignal('sched_del', { kind: 'lec', id: lec.id }); }} className="p-1.5 rounded-xl bg-rose-500/15 text-rose-400">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {subTab === 'exam_sched' && (
        <div className="space-y-4">
          {/* Ibn Al-Haytham Portal Link Box */}
          <form onSubmit={saveIbnUrl} className="glass-card rounded-2xl p-4 border border-sky-500/35 flex flex-wrap items-end gap-3">
            <div className="flex-1 min-w-[220px]">
              <label className="block text-[11px] font-black text-sky-400 mb-1 flex items-center gap-1">
                <Link2 className="w-3.5 h-3.5" /><span>رابط نظام ابن الهيثم (يظهر للطلاب تلقائياً مع رسالة معرفة مكان اللجنة)</span>
              </label>
              <input value={ibnUrl} onChange={(e) => setIbnUrl(e.target.value)} dir="ltr" placeholder="https://myu.mans.edu.eg/..." className="w-full px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-sky-500/40 text-xs font-latin" />
            </div>
            <button type="submit" className="px-5 py-2 rounded-xl bg-sky-500 text-white text-xs font-black">حفظ رابط ابن الهيثم ✓</button>
          </form>

          {/* Smart Auto-Quiz Generator from Weekly Lectures / Sections */}
          <form onSubmit={handleGenerateQuizFromTimetable} className="glass-card rounded-2xl p-5 border border-kh-accent/40 space-y-4">
            <div>
              <div className="font-black text-sm text-kh-accent">⚡ التوليد التلقائي لجدول الكويزات (محاضرات أو سكاشن) من جدول الأسبوع</div>
              <p className="text-[11px] font-bold text-slate-400 mt-0.5">
                اختر نوع الكويز وأسبوع الكويز واكتب المقرر المطلوب لكل مادة — وسيقوم النظام بسحب يوم وساعة كل مادة تلقائياً لكل مجموعة ولكل سكشن مزدوج!
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-black text-kh-gold mb-1">نوع الكويز</label>
                <select value={qAutoType} onChange={(e) => setQAutoType(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-amber-500/40 text-xs font-bold">
                  <option value="quiz1">كويز أول (محاضرات)</option>
                  <option value="quiz2">كويز ثاني (محاضرات)</option>
                  <option value="quiz1_sec">كويز أول (سكاشن)</option>
                  <option value="quiz2_sec">كويز ثاني (سكاشن)</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-black text-kh-accent mb-1">📅 بداية أسبوع الكويز {(((qAutoType === 'quiz1' || qAutoType === 'quiz1_sec') && existingAgenda.quiz1Start) || ((qAutoType === 'quiz2' || qAutoType === 'quiz2_sec') && existingAgenda.quiz2Start)) ? '(مسحوب تلقائياً من الأجندة ✓)' : '(السبت)'}</label>
                <input type="date" value={qAutoWeek} onChange={(e) => setQAutoWeek(e.target.value)} required className="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-kh-accent/40 text-xs font-bold" />
              </div>
              <div>
                <label className="block text-[11px] font-black text-slate-400 mb-1">المجموعة المستهدفة</label>
                <select value={qAutoGroup} onChange={(e) => setQAutoGroup(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-slate-200 dark:border-[#243d46] text-xs font-bold">
                  <option value="all">توليد لجميع المجموعات (A و B و C) دفعة واحدة</option>
                  {GROUP_OPTIONS.map((g) => <option key={g.id} value={g.id}>{g.label} فقط</option>)}
                </select>
              </div>
            </div>

            <div className="space-y-2">
              <div className="text-[11px] font-black text-slate-300">📚 اكتب المقرر المطلوب لكل مادة في هذا الكويز ({activeTermSubjects.length} مواد):</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {activeTermSubjects.map((sub) => (
                  <div key={sub.id} className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#0d181c] border border-slate-200 dark:border-[#213840]">
                    <label className="block text-[11px] font-black text-kh-accent mb-1">{sub.name}</label>
                    <input
                      value={qSyllabusMap[sub.id] || ''}
                      onChange={(e) => setQSyllabusMap((prev) => ({ ...prev, [sub.id]: e.target.value }))}
                      placeholder="مثلاً: الفصل الأول + المبحث الأول من الثاني"
                      className="w-full px-3 py-1.5 rounded-lg bg-white dark:bg-[#132329] border border-slate-200 dark:border-[#243d46] text-xs font-bold"
                    />
                  </div>
                ))}
              </div>
            </div>

            <button type="submit" className="w-full py-2.5 rounded-xl bg-kh-accent text-[#0c171b] text-xs font-black">
              ⚡ توليد جدول الكويز تلقائياً من المحاضرات/السكاشن + إشعار الطلاب ✓
            </button>
          </form>

          <form onSubmit={addExamSchedule} className="glass-card rounded-2xl p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
            <div>
              <label className="block text-[11px] font-black text-kh-gold mb-1">نوع الجدول</label>
              <select value={eType} onChange={(e) => setEType(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-slate-200 dark:border-[#243d46] text-xs font-bold">
                {SCHEDULE_TYPES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-black text-slate-400 mb-1">المادة الدراسية</label>
              <select value={eSub} onChange={(e) => setESub(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-slate-200 dark:border-[#243d46] text-xs font-bold">
                {activeTermSubjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-black text-kh-accent mb-1">📅 تاريخ الامتحان</label>
              <input type="date" value={eDate} onChange={(e) => setEDate(e.target.value)} required className="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-slate-200 dark:border-[#243d46] text-xs font-bold" />
            </div>
            <div>
              <label className="block text-[11px] font-black text-kh-accent mb-1">⏰ وقت بداية الامتحان (من)</label>
              <input type="time" value={eTime} onChange={(e) => setETime(e.target.value)} required className="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-slate-200 dark:border-[#243d46] text-xs font-bold" />
            </div>
            <div>
              <label className="block text-[11px] font-black text-kh-gold mb-1">⏱️ وقت نهاية الامتحان (إلى)</label>
              <input type="time" value={eEndTime} onChange={(e) => setEEndTime(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-slate-200 dark:border-[#243d46] text-xs font-bold" />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-black text-slate-400 mb-1">المقرر المطلوب في الامتحان (مكان اللجنة يظهر تلقائياً بتذكير نظام ابن الهيثم)</label>
              <input value={eNotes} onChange={(e) => setENotes(e.target.value)} placeholder="مثلاً: الفصل الأول والثاني" className="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-slate-200 dark:border-[#243d46] text-xs font-bold" />
            </div>
            <button type="submit" className="sm:col-span-2 lg:col-span-3 py-2.5 rounded-xl bg-kh-gold text-[#0c171b] text-xs font-black inline-flex items-center justify-center gap-1.5">
              <Plus className="w-4 h-4" /><span>إضافة لجدول الامتحانات الرسمي + إشعار للطلاب ✓</span>
            </button>
          </form>

          {termExamSchedules.length > 0 && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => {
                  if (!window.confirm(`⚠️ هل أنت متأكد من مسح جميع مواعيد الامتحانات الرسمية للترم الحالي (${termExamSchedules.length} موعد)؟`)) return;
                  const removeIds = new Set(termExamSchedules.map((x) => x.id));
                  updateState((p) => ({ ...p, examSchedules: (p.examSchedules || []).filter((x) => !removeIds.has(x.id)) }), { immediate: true });
                  showToast(`تم مسح ${removeIds.size} موعد امتحان بنجاح ✓`, 'info');
                }}
                className="px-3.5 py-1.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-400 border border-rose-500/35 text-xs font-black inline-flex items-center gap-1"
              >
                <Trash2 className="w-3.5 h-3.5" /><span>حذف كل مواعيد الامتحانات ({termExamSchedules.length})</span>
              </button>
            </div>
          )}
          <div className="space-y-2">
            {termExamSchedules.map((item) => {
              const sub = state.subjects.find((s) => s.id === item.subjectId);
              const meta = SCHEDULE_TYPES.find((t) => t.id === item.scheduleType);
              return (
                <div key={item.id} className="glass-card rounded-2xl p-3.5 flex items-center justify-between gap-2">
                  <div className="text-xs font-bold">
                    <span className="text-kh-gold font-black">[{meta?.label}]</span> {sub?.name} — {item.examDate} ({item.examEndTime ? `من ${formatTime12h(item.examTime)} إلى ${formatTime12h(item.examEndTime)}` : `الساعة ${formatTime12h(item.examTime)}`}) {item.group ? `• ${formatLectureAudience(item)}` : ''}
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button type="button" onClick={() => setEditExamSch({ ...item })} title="تعديل الموعد" className="p-1.5 rounded-lg bg-sky-500/15 text-sky-300">
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button type="button" onClick={() => { updateState((p) => ({ ...p, examSchedules: p.examSchedules.filter((x) => x.id !== item.id) }), { immediate: true }); broadcastLiveSignal('sched_del', { kind: 'exam', id: item.id }); }} className="p-1.5 rounded-lg bg-rose-500/15 text-rose-400">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {subTab === 'agenda' && (
        <form onSubmit={saveAcademicAgenda} className="glass-card rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="font-black text-sm flex items-center gap-2 text-sky-400">
              <CalendarRange className="w-5 h-5" /><span>📅 الأجندة الأكاديمية للترم ({activeTerm?.title})</span>
            </div>
            <button type="button" onClick={handleResetAgenda} className="px-3 py-1.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-400 border border-rose-500/35 text-xs font-black inline-flex items-center gap-1">
              <Trash2 className="w-3.5 h-3.5" /><span>تصفير ومسح الأجندة</span>
            </button>
          </div>
          <p className="text-xs font-bold text-slate-400">سجل التواريخ الرسمية لبداية الترم والكويزات والميدتيرم والعملي والتخلفات والفاينل ونهاية المحاضرات — تظهر للطلاب مع عداد تنازلي تلقائي.</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {AGENDA_MILESTONES.map((m) => (
              <div key={m.key}>
                <label className="block text-[11px] font-black text-slate-300 mb-1">{m.icon} {m.label}</label>
                <input
                  type="date"
                  value={agendaForm[m.key] || ''}
                  onChange={(e) => setAgendaForm((prev) => ({ ...prev, [m.key]: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-slate-200 dark:border-[#243d46] text-xs font-bold"
                />
              </div>
            ))}
          </div>
          <div>
            <label className="block text-[11px] font-black text-slate-400 mb-1">ملاحظات عامة على الأجندة (اختياري)</label>
            <input value={agendaForm.notes || ''} onChange={(e) => setAgendaForm((prev) => ({ ...prev, notes: e.target.value }))} placeholder="مثلاً: الكويزات تُعقد في أسبوعها داخل وقت المحاضرة" className="w-full px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-slate-200 dark:border-[#243d46] text-xs font-bold" />
          </div>
          <button type="submit" className="px-6 py-2.5 rounded-xl bg-sky-500 text-white text-xs font-black">حفظ الأجندة الأكاديمية + إشعار الطلاب ✓</button>

          <div className="pt-4 mt-4 border-t border-slate-200 dark:border-[#213840] space-y-3">
            <div className="font-black text-sm text-emerald-400">🌴 الإجازات والعطلات الرسمية ({termHolidays.length})</div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <input value={holName} onChange={(e) => setHolName(e.target.value)} placeholder="اسم الإجازة (مثلاً: عيد الفطر)" className="px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-slate-200 dark:border-[#243d46] text-xs font-bold" />
              <div>
                <label className="block text-[10px] font-black text-slate-400 mb-0.5">من تاريخ</label>
                <input type="date" value={holDate} onChange={(e) => setHolDate(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-slate-200 dark:border-[#243d46] text-xs font-bold" />
              </div>
              <div>
                <label className="block text-[10px] font-black text-slate-400 mb-0.5">إلى تاريخ (اختياري لعدة أيام)</label>
                <input type="date" value={holEndDate} min={holDate || undefined} onChange={(e) => setHolEndDate(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-slate-200 dark:border-[#243d46] text-xs font-bold" />
              </div>
            </div>
            <button type="button" onClick={handleAddHoliday} className="px-4 py-2 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-400 border border-emerald-500/35 text-xs font-black inline-flex items-center gap-1">
              <Plus className="w-4 h-4" /><span>إضافة إجازة رسمية للأجندة</span>
            </button>
            {termHolidays.length > 0 && (
              <div className="space-y-2">
                {termHolidays.map((h) => (
                  <div key={h.id} className="p-3 rounded-xl bg-slate-50 dark:bg-[#0d181c] border border-emerald-500/30 flex items-center justify-between gap-2 text-xs">
                    <div>
                      <div className="font-black text-emerald-400">🌴 {h.name} — <span className="font-latin">{h.endDate && h.endDate > h.date ? `${h.date} ← ${h.endDate}` : h.date}</span></div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button type="button" onClick={() => setEditHol({ ...h })} title="تعديل الإجازة" className="p-1.5 rounded-lg bg-sky-500/15 text-sky-300"><Pencil className="w-4 h-4" /></button>
                      <button type="button" onClick={() => handleDeleteHoliday(h.id)} className="p-1.5 rounded-lg bg-rose-500/15 text-rose-400"><Trash2 className="w-4 h-4" /></button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </form>
      )}

      {subTab === 'daily' && (
        <form onSubmit={saveDailyPlan} className="glass-card rounded-2xl p-5 space-y-3">
          <div className="font-black text-sm">✨ خطة مذاكرة اليوم والجدولة المسبقة (تظهر للطلاب تلقائياً في تاريخها)</div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-black text-kh-accent mb-1">📅 تاريخ عرض الخطة للطلاب</label>
              <input type="date" value={pPlanDate} onChange={(e) => setPPlanDate(e.target.value)} required className="w-full px-3 py-2.5 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-kh-accent/40 text-xs font-bold" />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-black text-slate-400 mb-1">عنوان الخطة</label>
            <input value={pTitle} onChange={(e) => setPTitle(e.target.value)} required placeholder="مثلاً: خطة مراجعة الفصل الثاني" className="w-full px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-slate-200 dark:border-[#243d46] text-xs font-bold" />
            </div>
          </div>
          <div>
            <label className="block text-[11px] font-black text-slate-400 mb-1">مهام اليوم (كل مهمة في سطر منفصل)</label>
            <textarea value={pItemsText} onChange={(e) => setPItemsText(e.target.value)} rows={4} placeholder="مراجعة الفصل الأول&#10;حل امتحان الفصل الأول" className="w-full px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-slate-200 dark:border-[#243d46] text-xs font-bold" />
          </div>
          <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/35 space-y-2.5">
            <div className="text-xs font-black text-kh-gold">⏰ ربط وجدولة امتحان ينزل تلقائياً اليوم (يظهر بالعداد التنازلي ويفتح للطلاب تلقائياً بدون تدخل منك)</div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className="sm:col-span-2">
                <label className="block text-[10px] font-black text-slate-400 mb-1">اختر الامتحان (اختياري)</label>
                <select value={pSchedExamId} onChange={(e) => setPSchedExamId(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#0d181c] border border-amber-500/40 text-xs font-bold">
                  <option value="">— بدون جدولة امتحان إضافي (أو مجدول مسبقاً من تبويب الامتحانات) —</option>
                  {activeTermExams.map((ex) => {
                    const sName = state.subjects.find((x) => x.id === ex.subjectId)?.name || '';
                    return <option key={ex.id} value={ex.id}>{sName} — {ex.title}</option>;
                  })}
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-black text-kh-accent mb-1">⏰ ساعة النزول التلقائي اليوم</label>
                <input type="time" value={pSchedTime} onChange={(e) => setPSchedTime(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#0d181c] border border-kh-accent/40 text-xs font-bold" />
              </div>
            </div>
            {todayAutoExams.length > 0 && (
              <div className="pt-1 space-y-1">
                <div className="text-[10px] font-black text-emerald-400">✅ امتحانات مجدولة بالفعل للنزول اليوم تلقائياً (ستظهر تلقائياً في خطة اليوم للطلاب):</div>
                {todayAutoExams.map((ex) => (
                  <div key={ex.id} className="text-[11px] font-bold text-slate-300">
                    • {ex.title} — الساعة <strong className="text-kh-gold">{formatTime12h((ex.publishAt.split('T')[1] || '').slice(0, 5))}</strong>
                  </div>
                ))}
              </div>
            )}
          </div>
          <div>
            <label className="block text-[11px] font-black text-slate-400 mb-1">ملاحظة إضافية لخطة اليوم (اختياري)</label>
            <input value={pDropNote} onChange={(e) => setPDropNote(e.target.value)} placeholder="مثلاً: راجعوا ملخص الفصل الأول قبل الامتحان" className="w-full px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-slate-200 dark:border-[#243d46] text-xs font-bold" />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button type="submit" className="px-5 py-2.5 rounded-xl bg-emerald-500 text-white text-xs font-black">
              {editPlanId ? 'حفظ تعديل خطة المذاكرة ✓' : (pPlanDate > todayLocalIso ? `جدولة خطة يوم ${pPlanDate} ⏳` : 'نشر خطة اليوم + تفعيل النزول التلقائي ✓')}
            </button>
            {editPlanId && (
              <button
                type="button"
                onClick={() => { setEditPlanId(null); setPTitle(''); setPItemsText(''); setPDropNote(''); setPSchedExamId(''); setPPlanDate(todayLocalIso); }}
                className="px-4 py-2.5 rounded-xl bg-slate-200 dark:bg-[#192d35] text-xs font-black"
              >
                إلغاء التعديل
              </button>
            )}
          </div>
        </form>
      )}
      {subTab === 'daily' && (() => {
        const termPlans = (state.dailyStudyPlans || [])
          .filter((pl) => !pl.termId || pl.termId === activeTerm?.id)
          .sort((a, b) => String(b.planDate || '').localeCompare(String(a.planDate || '')));
        return (
          <div className="glass-card rounded-3xl p-5 space-y-3 border border-kh-accent/30">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-black text-sm text-kh-accent">📅 مركز خطط المذاكرة المجدولة والمنشورة ({termPlans.length})</h3>
              <span className="text-[11px] font-bold text-slate-400">تعديل أو حذف أي خطة مجدولة أو حالية بضغطة واحدة</span>
            </div>
            {!termPlans.length ? (
              <div className="text-center py-5 text-xs font-bold text-slate-400">لا توجد خطط مذاكرة مضافة لهذا الترم بعد.</div>
            ) : (
              <div className="space-y-2.5">
                {termPlans.map((pl) => {
                  const isFuture = Boolean(pl.planDate && pl.planDate > todayLocalIso);
                  const isToday = !pl.planDate || pl.planDate === todayLocalIso;
                  return (
                    <div key={pl.id} className={`p-4 rounded-2xl border flex flex-wrap items-start justify-between gap-3 ${isFuture ? 'bg-amber-500/5 border-amber-500/35' : isToday ? 'bg-emerald-500/5 border-emerald-500/35' : 'bg-slate-100/60 dark:bg-[#0d181c] border-slate-200 dark:border-[#213840]'}`}>
                      <div className="space-y-1 flex-1 min-w-[200px]">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-black ${isFuture ? 'bg-amber-500/20 text-kh-gold' : isToday ? 'bg-emerald-500/20 text-emerald-400' : 'bg-slate-200 dark:bg-[#192d35] text-slate-400'}`}>
                            {isFuture ? `⏳ مجدولة (${pl.planDate})` : isToday ? `✅ منشورة اليوم (${pl.planDate || todayLocalIso})` : `📜 سابقة (${pl.planDate})`}
                          </span>
                          <span className="font-black text-xs">{pl.title}</span>
                        </div>
                        {Array.isArray(pl.items) && pl.items.length > 0 && (
                          <ul className="text-[11px] font-bold text-slate-400 list-disc list-inside space-y-0.5">
                            {pl.items.slice(0, 4).map((it, idx) => <li key={idx}>{it}</li>)}
                          </ul>
                        )}
                        {pl.examDropNote && <div className="text-[11px] font-bold text-kh-gold">📌 {pl.examDropNote}</div>}
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setEditPlanId(pl.id);
                            setPTitle(pl.title || '');
                            setPPlanDate(pl.planDate || todayLocalIso);
                            setPItemsText((pl.items || []).join('\n'));
                            setPDropNote(pl.examDropNote || '');
                            showToast('تم تحميل الخطة للتعديل فوق ✓', 'info');
                          }}
                          className="px-3 py-1.5 rounded-xl bg-kh-accent/15 text-kh-accent text-[11px] font-black"
                        >
                          ✏️ تعديل
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (!window.confirm(`حذف خطة «${pl.title}»؟`)) return;
                            updateState((prev) => ({
                              ...prev,
                              deletedPlanIds: { ...(prev.deletedPlanIds || {}), [pl.id]: Date.now() },
                              dailyStudyPlans: (prev.dailyStudyPlans || []).filter((x) => x.id !== pl.id)
                            }), { immediate: true });
                            if (editPlanId === pl.id) setEditPlanId(null);
                            showToast('تم حذف خطة المذاكرة ✓', 'success');
                          }}
                          className="px-3 py-1.5 rounded-xl bg-rose-500/15 text-rose-400 text-[11px] font-black"
                        >
                          🗑️ حذف
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        );
      })()}

      {/* V5.5.1 Modal: Quick Extra Lecture / Section Creator */}
      <Modal open={extraModalOpen} onClose={() => setExtraModalOpen(false)} title="🟣 إضافة محاضرة أو سكشن إضافي">
        <form onSubmit={saveExtraLecture} className="space-y-3 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className="block font-black text-fuchsia-300 mb-1">نوع الموعد الإضافي</label>
              <select value={exKind} onChange={(e) => setExKind(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-fuchsia-500/40 font-bold">
                <option value="lecture">🎓 محاضرة إضافية</option>
                <option value="section">🧪 سكشن إضافي</option>
              </select>
            </div>
            <div>
              <label className="block font-black text-kh-gold mb-1">الأسبوع (الحالي أو القادم)</label>
              <select value={exWeekTarget} onChange={(e) => setExWeekTarget(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-amber-500/40 font-bold">
                <option value={thisSat}>الأسبوع الحالي ({formatWeekRangeAr(thisSat)})</option>
                <option value={nextSat}>الأسبوع القادم ({formatWeekRangeAr(nextSat)})</option>
              </select>
            </div>
            <div>
              <label className="block font-black text-slate-400 mb-1">المجموعة</label>
              <select value={exGroup} onChange={(e) => setExGroup(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-slate-200 dark:border-[#243d46] font-bold">
                {GROUP_OPTIONS.map((g) => <option key={g.id} value={g.id}>{g.label}</option>)}
              </select>
            </div>
            {exKind === 'section' ? (
              <div>
                <label className="block font-black text-purple-300 mb-1">السكشن المزدوج</label>
                <select value={exSection} onChange={(e) => setExSection(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-purple-500/40 font-bold">
                  {DOUBLE_SECTION_OPTIONS.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
                </select>
              </div>
            ) : (
              <div>
                <label className="block font-black text-slate-400 mb-1">المادة الدراسية</label>
                <select value={exSub} onChange={(e) => setExSub(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-slate-200 dark:border-[#243d46] font-bold">
                  {activeTermSubjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </div>
            )}
            {exKind === 'section' && (
              <div className="sm:col-span-2">
                <label className="block font-black text-slate-400 mb-1">المادة الدراسية</label>
                <select value={exSub} onChange={(e) => setExSub(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-slate-200 dark:border-[#243d46] font-bold">
                  {activeTermSubjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </div>
            )}
            <div>
              <label className="block font-black text-slate-400 mb-1">اليوم</label>
              <select value={exDay} onChange={(e) => setExDay(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-slate-200 dark:border-[#243d46] font-bold">
                {ARABIC_DAYS.map((d, i) => <option key={i} value={i}>{d}</option>)}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <div>
                <label className="block font-black text-kh-accent mb-1">⏰ من</label>
                <input type="time" value={exStart} onChange={(e) => setExStart(e.target.value)} required className="w-full px-2 py-2 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-kh-accent/40 font-bold" />
              </div>
              <div>
                <label className="block font-black text-kh-gold mb-1">⏰ إلى</label>
                <input type="time" value={exEnd} onChange={(e) => setExEnd(e.target.value)} required className="w-full px-2 py-2 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-amber-500/40 font-bold" />
              </div>
            </div>
            <div>
              <label className="block font-black text-slate-400 mb-1">المدرج / القاعة</label>
              <input value={exHall} onChange={(e) => setExHall(e.target.value)} placeholder="مثلاً: مدرج D أو G008" className="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-slate-200 dark:border-[#243d46] font-bold" />
            </div>
            <div>
              <label className="block font-black text-slate-400 mb-1">اسم الدكتور / المعيد</label>
              <input value={exDoc} onChange={(e) => setExDoc(e.target.value)} placeholder="اختياري" className="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-slate-200 dark:border-[#243d46] font-bold" />
            </div>
          </div>
          <div>
            <label className="block font-black text-slate-400 mb-1">ملاحظة للطلاب</label>
            <input value={exNote} onChange={(e) => setExNote(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-slate-200 dark:border-[#243d46] font-bold" />
          </div>
          <button type="submit" className="w-full py-2.5 rounded-xl bg-fuchsia-600 hover:bg-fuchsia-500 text-white font-black">حفظ الموعد الإضافي وإشعار الطلاب 🟣✓</button>
        </form>
      </Modal>

      {/* Modal: Quick Compensatory / Makeup Lecture Creator */}
      <Modal open={Boolean(makeupSource)} onClose={() => setMakeupSource(null)} title="🟠 إضافة محاضرة تعويضية">
        {makeupSource && (
          <form onSubmit={saveMakeupLecture} className="space-y-3 text-xs">
            <div className="p-3 rounded-xl bg-orange-500/10 border border-orange-500/30 font-bold text-orange-300">
              المادة: <strong>{state.subjects.find((s) => s.id === makeupSource.subjectId)?.name}</strong> • الفئة: <strong>{formatLectureAudience(makeupSource)}</strong>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block font-black text-kh-gold mb-1">الأسبوع (يظهر بداية من السبت)</label>
                <select value={mWeekTarget} onChange={(e) => setMWeekTarget(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-amber-500/40 font-bold">
                  <option value={nextSat}>الأسبوع القادم ({formatWeekRangeAr(nextSat)})</option>
                  <option value={thisSat}>الأسبوع الحالي ({formatWeekRangeAr(thisSat)})</option>
                </select>
              </div>
              <div>
                <label className="block font-black text-slate-400 mb-1">اليوم</label>
                <select value={mDay} onChange={(e) => setMDay(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-slate-200 dark:border-[#243d46] font-bold">
                  {ARABIC_DAYS.map((d, i) => <option key={i} value={i}>{d}</option>)}
                </select>
              </div>
              <div>
                <label className="block font-black text-kh-accent mb-1">⏰ من الساعة</label>
                <input type="time" value={mStart} onChange={(e) => setMStart(e.target.value)} required className="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-kh-accent/40 font-bold" />
              </div>
              <div>
                <label className="block font-black text-kh-gold mb-1">⏰ إلى الساعة</label>
                <input type="time" value={mEnd} onChange={(e) => setMEnd(e.target.value)} required className="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-amber-500/40 font-bold" />
              </div>
              <div>
                <label className="block font-black text-slate-400 mb-1">المكان / المدرج</label>
                <input value={mHall} onChange={(e) => setMHall(e.target.value)} placeholder="مثلاً: مدرج 3" className="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-slate-200 dark:border-[#243d46] font-bold" />
              </div>
              <div>
                <label className="block font-black text-slate-400 mb-1">اسم الدكتور / المعيد</label>
                <input value={mDoc} onChange={(e) => setMDoc(e.target.value)} placeholder="مثلاً: د. خيري حاسم" className="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-slate-200 dark:border-[#243d46] font-bold" />
              </div>
            </div>
            <div>
              <label className="block font-black text-slate-400 mb-1">ملاحظة للطلاب</label>
              <input value={mNote} onChange={(e) => setMNote(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-slate-200 dark:border-[#243d46] font-bold" />
            </div>
            <button type="submit" className="w-full py-2.5 rounded-xl bg-orange-500 text-white font-black">حفظ المحاضرة التعويضية وإشعار الطلاب ✓</button>
          </form>
        )}
      </Modal>

      {/* Fix A: Edit Lecture / Section Modal */}
      <Modal open={Boolean(editLec)} onClose={() => setEditLec(null)} title="✏️ تعديل المحاضرة / السكشن">
        {editLec && (
          <form onSubmit={saveEditLec} className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block font-black text-slate-400 mb-1">المادة</label>
                <select value={editLec.subjectId} onChange={(e) => setEditLec({ ...editLec, subjectId: e.target.value })} className="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-slate-200 dark:border-[#243d46] font-bold">
                  {activeTermSubjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </div>
              <div>
                <label className="block font-black text-slate-400 mb-1">اليوم</label>
                <select value={editLec.dayOfWeek} onChange={(e) => setEditLec({ ...editLec, dayOfWeek: Number(e.target.value) })} className="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-slate-200 dark:border-[#243d46] font-bold">
                  {[6, 0, 1, 2, 3, 4, 5].map((d) => <option key={d} value={d}>{ARABIC_DAYS[d]}</option>)}
                </select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block font-black text-slate-400 mb-1">من الساعة</label>
                <input type="time" value={editLec.startTime || ''} onChange={(e) => setEditLec({ ...editLec, startTime: e.target.value })} className="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-slate-200 dark:border-[#243d46] font-bold" />
              </div>
              <div>
                <label className="block font-black text-slate-400 mb-1">إلى الساعة</label>
                <input type="time" value={editLec.endTime || ''} onChange={(e) => setEditLec({ ...editLec, endTime: e.target.value })} className="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-slate-200 dark:border-[#243d46] font-bold" />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block font-black text-slate-400 mb-1">المجموعة</label>
                <select value={editLec.group || 'A'} onChange={(e) => setEditLec({ ...editLec, group: e.target.value })} className="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-slate-200 dark:border-[#243d46] font-bold">
                  {GROUP_OPTIONS.map((g) => <option key={g.id} value={g.id}>{g.label}</option>)}
                </select>
              </div>
              <div>
                <label className="block font-black text-slate-400 mb-1">المدرج / القاعة</label>
                <input value={editLec.lectureHall || ''} onChange={(e) => setEditLec({ ...editLec, lectureHall: e.target.value })} placeholder="مدرج 1 / قاعة..." className="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-slate-200 dark:border-[#243d46] font-bold" />
              </div>
            </div>
            {editLec.sessionKind === 'section' && (
              <div>
                <label className="block font-black text-slate-400 mb-1">السكشن المزدوج</label>
                <select value={editLec.section || '1-2'} onChange={(e) => setEditLec({ ...editLec, section: e.target.value })} className="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-slate-200 dark:border-[#243d46] font-bold">
                  {DOUBLE_SECTION_OPTIONS.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
                </select>
              </div>
            )}
            <div className="grid grid-cols-2 gap-2">
              <input value={editLec.doctorName || ''} onChange={(e) => setEditLec({ ...editLec, doctorName: e.target.value })} placeholder="اسم الدكتور / المعيد" className="px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-slate-200 dark:border-[#243d46] font-bold" />
              <input value={editLec.note || ''} onChange={(e) => setEditLec({ ...editLec, note: e.target.value })} placeholder="ملاحظة (اختياري)" className="px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-slate-200 dark:border-[#243d46] font-bold" />
            </div>
            <button type="submit" className="w-full py-2.5 rounded-xl bg-kh-accent text-[#0c171b] font-black">حفظ التعديلات ✓</button>
          </form>
        )}
      </Modal>

      {/* Fix B: Edit Official Exam / Quiz Schedule Modal */}
      <Modal open={Boolean(editExamSch)} onClose={() => setEditExamSch(null)} title="✏️ تعديل موعد الامتحان / الكويز الرسمي">
        {editExamSch && (
          <form onSubmit={saveEditExamSch} className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block font-black text-slate-400 mb-1">المادة</label>
                <select value={editExamSch.subjectId} onChange={(e) => setEditExamSch({ ...editExamSch, subjectId: e.target.value })} className="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-slate-200 dark:border-[#243d46] font-bold">
                  {activeTermSubjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </div>
              <div>
                <label className="block font-black text-slate-400 mb-1">النوع</label>
                <select value={editExamSch.scheduleType} onChange={(e) => setEditExamSch({ ...editExamSch, scheduleType: e.target.value })} className="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-slate-200 dark:border-[#243d46] font-bold">
                  {SCHEDULE_TYPES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
                </select>
              </div>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block font-black text-slate-400 mb-1">التاريخ</label>
                <input type="date" value={editExamSch.examDate || ''} onChange={(e) => setEditExamSch({ ...editExamSch, examDate: e.target.value })} required className="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-slate-200 dark:border-[#243d46] font-bold" />
              </div>
              <div>
                <label className="block font-black text-slate-400 mb-1">من</label>
                <input type="time" value={editExamSch.examTime || ''} onChange={(e) => setEditExamSch({ ...editExamSch, examTime: e.target.value })} className="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-slate-200 dark:border-[#243d46] font-bold" />
              </div>
              <div>
                <label className="block font-black text-slate-400 mb-1">إلى</label>
                <input type="time" value={editExamSch.examEndTime || ''} onChange={(e) => setEditExamSch({ ...editExamSch, examEndTime: e.target.value })} className="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-slate-200 dark:border-[#243d46] font-bold" />
              </div>
            </div>
            <div>
              <label className="block font-black text-slate-400 mb-1">المقرر المطلوب / ملاحظات</label>
              <input value={editExamSch.syllabusNotes || ''} onChange={(e) => setEditExamSch({ ...editExamSch, syllabusNotes: e.target.value })} placeholder="مثلاً: الفصل الأول والثاني" className="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-slate-200 dark:border-[#243d46] font-bold" />
            </div>
            <button type="submit" className="w-full py-2.5 rounded-xl bg-kh-gold text-[#0c171b] font-black">حفظ تعديلات الموعد ✓</button>
          </form>
        )}
      </Modal>

      <Modal open={Boolean(editHol)} onClose={() => setEditHol(null)} title="🌴 تعديل الإجازة الرسمية">
        {editHol && (
          <form onSubmit={handleSaveEditHoliday} className="space-y-3 text-xs">
            <div>
              <label className="block font-black text-slate-400 mb-1">اسم الإجازة</label>
              <input value={editHol.name || ''} onChange={(e) => setEditHol({ ...editHol, name: e.target.value })} required className="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-slate-200 dark:border-[#243d46] font-bold" />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block font-black text-slate-400 mb-1">من تاريخ</label>
                <input type="date" value={editHol.date || ''} onChange={(e) => setEditHol({ ...editHol, date: e.target.value })} required className="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-slate-200 dark:border-[#243d46] font-bold" />
              </div>
              <div>
                <label className="block font-black text-slate-400 mb-1">إلى تاريخ (اختياري)</label>
                <input type="date" value={editHol.endDate || ''} min={editHol.date || undefined} onChange={(e) => setEditHol({ ...editHol, endDate: e.target.value })} className="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#0d181c] border border-slate-200 dark:border-[#243d46] font-bold" />
              </div>
            </div>
            <button type="submit" className="w-full py-2.5 rounded-xl bg-emerald-500 text-white font-black">حفظ تعديل الإجازة لحظياً ✓</button>
          </form>
        )}
      </Modal>

      {/* V5.3 Smart Schedule Image / JSON Reader with Editable Review Table */}
      <Modal open={aiModalOpen} onClose={() => setAiModalOpen(false)} title="📷 استيراد ذكي للجداول من صورة المعهد أو JSON">
        <div className="space-y-3.5 text-xs">
          <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-slate-100 dark:bg-[#0d181c]">
            {[
              ['lectures', '🏫 محاضرات وسكاشن'],
              ['exam_sched', '🗓️ ميد / فاينل'],
              ['agenda', '📅 الأجندة الأكاديمية']
            ].map(([k, lbl]) => (
              <button key={k} type="button" onClick={() => { setAiKind(k); setAiPreview(null); }} className={`py-2 rounded-lg font-black ${aiKind === k ? 'bg-purple-500 text-white' : 'text-slate-400'}`}>{lbl}</button>
            ))}
          </div>

          <div className="p-3.5 rounded-2xl bg-purple-500/10 border border-purple-500/30 space-y-2">
            <div className="font-black text-purple-300">1) ارفع صورة الجدول الرسمية (تقرأها دالة Gemini Vision ثم تعرضها لك للمراجعة والتعديل):</div>
            <label className="px-4 py-2.5 rounded-xl bg-purple-500 text-white font-black inline-flex items-center gap-2 cursor-pointer">
              <span>{aiBusy ? '⏳ جاري قراءة الصورة بالذكاء الاصطناعي...' : '📷 اختر صورة الجدول الآن'}</span>
              <input type="file" accept="image/*" disabled={aiBusy} onChange={handleAiImageUpload} className="hidden" />
            </label>
          </div>

          <div className="p-3 rounded-2xl bg-slate-100 dark:bg-[#0d181c] border border-slate-200 dark:border-[#243d46] space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-black text-slate-300">أو 2) استيراد من ملف JSON أو لصق الكود مباشرة:</div>
              <label className="px-3 py-1.5 rounded-xl bg-kh-gold text-[#0c171b] font-black cursor-pointer inline-flex items-center gap-1">
                <span>📂 رفع ملف JSON</span>
                <input type="file" accept=".json,application/json" onChange={handleJsonFileUpload} className="hidden" />
              </label>
            </div>
            <textarea value={aiJsonInput} onChange={(e) => setAiJsonInput(e.target.value)} rows={3} dir="ltr" placeholder='{"rows":[...]}' className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#081014] border border-slate-200 dark:border-[#243d46] font-mono text-[11px]" />
            <button type="button" onClick={handleParseAiJson} disabled={!aiJsonInput.trim()} className="px-3.5 py-1.5 rounded-xl bg-kh-accent text-[#0c171b] font-black disabled:opacity-40">معاينة بيانات JSON قبل الحفظ</button>
          </div>

          {aiPreview && (
            <div className="p-3.5 rounded-2xl bg-emerald-500/5 border border-emerald-500/35 space-y-3">
              <div className="font-black text-emerald-400">✅ مراجعة وتعديل البيانات المستخرجة قبل الحفظ ({aiPreview.kind === 'agenda' ? 'الأجندة' : `${(aiPreview.rows || []).length} صف`}):</div>
              {aiPreview.kind === 'agenda' ? (
                <div className="grid grid-cols-2 gap-2 max-h-56 overflow-y-auto custom-scroll">
                  {AGENDA_MILESTONES.map((m) => (
                    <div key={m.key}>
                      <label className="block text-[10px] font-black text-slate-400">{m.label}</label>
                      <input type="date" value={aiPreview.agenda?.[m.key] || ''} onChange={(e) => setAiPreview((p) => ({ ...p, agenda: { ...p.agenda, [m.key]: e.target.value } }))} className="w-full px-2 py-1.5 rounded-lg bg-slate-100 dark:bg-[#0d181c] border border-slate-200 dark:border-[#243d46] font-bold" />
                    </div>
                  ))}
                </div>
              ) : (
                <div className="space-y-2.5 max-h-72 overflow-y-auto custom-scroll">
                  {(aiPreview.rows || []).map((row, idx) => {
                    const patchRow = (patch) => setAiPreview((p) => ({ ...p, rows: p.rows.map((x, i) => (i === idx ? { ...x, ...patch } : x)) }));
                    const isSecRow = row.sessionKind === 'section';
                    return (
                      <div key={idx} className={`p-2.5 rounded-xl border space-y-2 ${aiPreview.kind === 'lectures' ? (isSecRow ? 'bg-purple-500/5 border-purple-500/35' : 'bg-sky-500/5 border-sky-500/35') : 'bg-slate-100 dark:bg-[#0d181c] border-slate-200 dark:border-[#243d46]'}`}>
                        {aiPreview.kind === 'exam_sched' ? (
                          <div className="grid grid-cols-2 sm:grid-cols-6 gap-1.5 items-center">
                            <input value={row.subjectName || ''} onChange={(e) => patchRow({ subjectName: e.target.value })} placeholder="المادة" className="sm:col-span-2 px-2 py-1 rounded-lg bg-white dark:bg-[#081014] border border-slate-300 dark:border-[#243d46] font-bold" />
                            <input type="date" value={row.examDate || ''} onChange={(e) => patchRow({ examDate: e.target.value })} className="px-2 py-1 rounded-lg bg-white dark:bg-[#081014] border border-slate-300 dark:border-[#243d46] font-bold" />
                            <input type="time" value={row.examTime || ''} onChange={(e) => patchRow({ examTime: e.target.value })} className="px-2 py-1 rounded-lg bg-white dark:bg-[#081014] border border-slate-300 dark:border-[#243d46] font-bold" />
                            <input type="time" value={row.examEndTime || ''} onChange={(e) => patchRow({ examEndTime: e.target.value })} className="px-2 py-1 rounded-lg bg-white dark:bg-[#081014] border border-slate-300 dark:border-[#243d46] font-bold" />
                            <button type="button" onClick={() => setAiPreview((p) => ({ ...p, rows: p.rows.filter((_, i) => i !== idx) }))} className="px-2 py-1 rounded-lg bg-rose-500/20 text-rose-400 font-black">حذف</button>
                          </div>
                        ) : (
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 items-center">
                            <select value={row.sessionKind === 'section' ? 'section' : 'lecture'} onChange={(e) => patchRow({ sessionKind: e.target.value })} className={`px-2 py-1 rounded-lg border font-black ${isSecRow ? 'bg-purple-500/20 text-purple-200 border-purple-500/40' : 'bg-sky-500/20 text-sky-200 border-sky-500/40'}`}>
                              <option value="lecture">🎓 محاضرة</option>
                              <option value="section">🧪 سكشن</option>
                            </select>
                            <select value={Number(row.dayOfWeek ?? 6)} onChange={(e) => patchRow({ dayOfWeek: Number(e.target.value) })} className="px-2 py-1 rounded-lg bg-white dark:bg-[#081014] border border-slate-300 dark:border-[#243d46] font-bold">
                              {[6, 0, 1, 2, 3, 4].map((d) => <option key={d} value={d}>{ARABIC_DAYS[d]}</option>)}
                            </select>
                            <select value={row.group || 'A'} onChange={(e) => patchRow({ group: e.target.value })} className="px-2 py-1 rounded-lg bg-white dark:bg-[#081014] border border-slate-300 dark:border-[#243d46] font-bold">
                              {GROUP_OPTIONS.map((g) => <option key={g.id} value={g.id}>{g.label}</option>)}
                            </select>
                            {isSecRow ? (
                              <input value={row.section || ''} onChange={(e) => patchRow({ section: e.target.value })} placeholder="سكشن (1-2)" className="px-2 py-1 rounded-lg bg-white dark:bg-[#081014] border border-purple-500/40 font-bold" />
                            ) : (
                              <div className="px-2 py-1 rounded-lg bg-slate-200/40 dark:bg-[#081014]/60 text-[10px] font-bold text-slate-400 text-center">لكامل المجموعة</div>
                            )}
                            <input value={row.subjectName || ''} onChange={(e) => patchRow({ subjectName: e.target.value })} placeholder="المادة" className="px-2 py-1 rounded-lg bg-white dark:bg-[#081014] border border-slate-300 dark:border-[#243d46] font-bold" />
                            <div className="flex items-center gap-1">
                              <input type="time" value={row.startTime || ''} onChange={(e) => patchRow({ startTime: e.target.value })} className="w-1/2 px-1.5 py-1 rounded-lg bg-white dark:bg-[#081014] border border-slate-300 dark:border-[#243d46] font-bold text-[10px]" />
                              <input type="time" value={row.endTime || ''} onChange={(e) => patchRow({ endTime: e.target.value })} className="w-1/2 px-1.5 py-1 rounded-lg bg-white dark:bg-[#081014] border border-slate-300 dark:border-[#243d46] font-bold text-[10px]" />
                            </div>
                            <input value={row.lectureHall || ''} onChange={(e) => patchRow({ lectureHall: e.target.value })} placeholder="المدرج/القاعة" className="px-2 py-1 rounded-lg bg-white dark:bg-[#081014] border border-slate-300 dark:border-[#243d46] font-bold" />
                            <div className="flex items-center gap-1">
                              <input value={row.doctorName || ''} onChange={(e) => patchRow({ doctorName: e.target.value })} placeholder="الدكتور/المعيد" className="flex-1 min-w-0 px-2 py-1 rounded-lg bg-white dark:bg-[#081014] border border-slate-300 dark:border-[#243d46] font-bold" />
                              <button type="button" onClick={() => setAiPreview((p) => ({ ...p, rows: p.rows.filter((_, i) => i !== idx) }))} className="px-2 py-1 rounded-lg bg-rose-500/20 text-rose-400 font-black shrink-0">✕</button>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
              <button type="button" onClick={handleCommitAiPreview} className="w-full py-2.5 rounded-xl bg-emerald-500 text-white font-black">اعتماد وحفظ جميع البيانات في الجدول ✓</button>
            </div>
          )}
        </div>
      </Modal>
    </div>
  );
}