/**
 * Smart Subject, Chapter & Title Auto-Detector (V5.10)
 * Detects subject, chapter, and clean Arabic title from JSON metadata, filenames, or GitHub PDF paths.
 */

const SUBJECT_ALIASES = [
  { keys: ['commercial_law', 'commercial', 'law', 'القانون التجاري', 'القانون', 'تجاري'], arHints: ['القانون التجاري', 'قانون تجاري', 'قانون'] },
  { keys: ['cost_accounting', 'cost', 'accounting', 'محاسبة التكاليف', 'التكاليف', 'تكاليف'], arHints: ['محاسبة التكاليف', 'التكاليف', 'تكاليف'] },
  { keys: ['marketing', 'mkt', 'التسويق', 'تسويق', 'مبادئ التسويق'], arHints: ['التسويق', 'مبادئ التسويق', 'إدارة التسويق'] },
  { keys: ['microeconomics', 'micro', 'economics', 'econ', 'الاقتصاد الجزئي', 'الاقتصاد', 'اقتصاد'], arHints: ['الاقتصاد الجزئي', 'الاقتصاد', 'اقتصاد'] },
  { keys: ['logistics_supply_chain', 'logistics', 'supply_chain', 'supply', 'اللوجستيات', 'لوجستيات', 'سلاسل الإمداد'], arHints: ['اللوجستيات', 'سلاسل الإمداد', 'لوجستيات'] }
];

const AR_ORDINALS = [
  { num: 1, words: ['الأول', 'الاول', '1', '١'] },
  { num: 2, words: ['الثاني', 'التاني', 'الثانى', '2', '٢'] },
  { num: 3, words: ['الثالث', 'التالت', '3', '٣'] },
  { num: 4, words: ['الرابع', '4', '٤'] },
  { num: 5, words: ['الخامس', '5', '٥'] },
  { num: 6, words: ['السادس', '6', '٦'] },
  { num: 7, words: ['السابع', '7', '٧'] },
  { num: 8, words: ['الثامن', 'التامن', '8', '٨'] },
  { num: 9, words: ['التاسع', '9', '٩'] },
  { num: 10, words: ['العاشر', '10', '١٠'] },
  { num: 11, words: ['الحادي عشر', 'الحادى عشر', '11', '١١'] },
  { num: 12, words: ['الثاني عشر', 'الثانى عشر', '12', '١٢'] }
];

const AR_ORDINAL_LABEL = {
  1: 'الأول', 2: 'الثاني', 3: 'الثالث', 4: 'الرابع', 5: 'الخامس', 6: 'السادس',
  7: 'السابع', 8: 'الثامن', 9: 'التاسع', 10: 'العاشر', 11: 'الحادي عشر', 12: 'الثاني عشر'
};

export function subjectSlugFromName(name = '') {
  const n = String(name || '').toLowerCase();
  for (const grp of SUBJECT_ALIASES) {
    if (grp.keys.some((k) => n.includes(k.toLowerCase()))) return grp.keys[0];
  }
  return '';
}

function matchSubject(haystack, subjects = []) {
  const low = String(haystack || '').toLowerCase();
  if (!low || !subjects.length) return null;

  // 1. Direct match by subject id or full Arabic name
  for (const s of subjects) {
    if (s.id && low.includes(String(s.id).toLowerCase())) return s;
    if (s.name && low.includes(String(s.name).toLowerCase())) return s;
  }

  // 2. Match via known alias groups
  for (const grp of SUBJECT_ALIASES) {
    if (grp.keys.some((k) => low.includes(k.toLowerCase()))) {
      const found = subjects.find((s) => {
        const sn = `${s.name || ''} ${s.id || ''}`.toLowerCase();
        return grp.arHints.some((h) => sn.includes(h.toLowerCase()))
          || grp.keys.some((k) => sn.includes(k.toLowerCase()));
      });
      if (found) return found;
    }
  }
  return null;
}

function extractChapterNum(haystack) {
  const raw = String(haystack || '');
  // Match ch1, ch_02, ch-3, chapter 4, chapter_5
  const en = raw.match(/(?:^|[^a-z])(?:ch|chap|chapter)[\s_-]*0*(\d{1,2})(?:$|[^0-9])/i);
  if (en) return Number(en[1]);

  // Match Arabic: الفصل الأول / الفصل 3 / فصل ثاني
  const arNum = raw.match(/(?:الفصل|فصل)\s*0*(\d{1,2})/);
  if (arNum) return Number(arNum[1]);

  for (const ord of AR_ORDINALS) {
    for (const w of ord.words) {
      if (w.length > 1 && new RegExp(`(?:الفصل|فصل)\\s*${w}`).test(raw)) {
        return ord.num;
      }
    }
  }
  return null;
}

function extractMabhathNum(haystack) {
  const raw = String(haystack || '');
  const en = raw.match(/(?:^|[^a-z])(?:m|mabhath)[\s_-]*0*(\d{1,2})(?:$|[^0-9])/i);
  if (en) return Number(en[1]);
  const arNum = raw.match(/(?:المبحث|مبحث)\s*0*(\d{1,2})/);
  if (arNum) return Number(arNum[1]);
  for (const ord of AR_ORDINALS) {
    for (const w of ord.words) {
      if (w.length > 1 && new RegExp(`(?:المبحث|مبحث)\\s*${w}`).test(raw)) {
        return ord.num;
      }
    }
  }
  return null;
}

export function detectSubjectAndChapter(sourceText = '', subjects = [], parsedJson = null) {
  const metaParts = [sourceText];
  if (parsedJson && typeof parsedJson === 'object' && !Array.isArray(parsedJson)) {
    metaParts.push(
      parsedJson.subject || '',
      parsedJson.subjectName || '',
      parsedJson.course || '',
      parsedJson.title || '',
      parsedJson.chapter || '',
      parsedJson.chapterName || '',
      parsedJson.chapterId || '',
      parsedJson.category || '',
      parsedJson.examType || ''
    );
  }
  // Also sample first 3 question topics if available
  const sampleQs = Array.isArray(parsedJson) ? parsedJson : (parsedJson?.questions || []);
  if (Array.isArray(sampleQs)) {
    sampleQs.slice(0, 3).forEach((q) => {
      if (q?.topic) metaParts.push(q.topic);
    });
  }

  const combined = metaParts.filter(Boolean).join(' | ');
  const subjectObj = matchSubject(combined, subjects);

  const isComprehensive = /(?:شامل|شوامل|فاينل|نهائي|مراجعة عامة|comprehensive|final|all[_\s-]?chapters|mock)/i.test(combined)
    || parsedJson?.category === 'exam'
    || parsedJson?.examType === 'final';

  const chapNum = extractChapterNum(combined);
  const mabhathNum = extractMabhathNum(combined);

  let chapterObj = null;
  if (subjectObj && Array.isArray(subjectObj.chapters) && subjectObj.chapters.length) {
    if (parsedJson?.chapterId) {
      chapterObj = subjectObj.chapters.find((c) => c.id === parsedJson.chapterId) || null;
    }
    if (!chapterObj && chapNum) {
      chapterObj = subjectObj.chapters.find((c) => {
        const cid = String(c.id || '').toLowerCase();
        const cname = String(c.name || '');
        if (cid === `ch${chapNum}` || cid === `ch_${chapNum}` || cid === `chapter${chapNum}`) return true;
        if (extractChapterNum(cname) === chapNum) return true;
        return false;
      }) || subjectObj.chapters[chapNum - 1] || null;
    }
  }

  const category = (!chapterObj && isComprehensive) ? 'exam' : 'chapter';
  const mabhathSuffix = mabhathNum ? ` (المبحث ${AR_ORDINAL_LABEL[mabhathNum] || mabhathNum})` : '';
  const chapLabel = chapterObj?.name || (chapNum ? `الفصل ${AR_ORDINAL_LABEL[chapNum] || chapNum}` : '');
  const subLabel = subjectObj?.name || '';

  const parsedTitle = (parsedJson && !Array.isArray(parsedJson) && typeof parsedJson.title === 'string') ? parsedJson.title.trim() : '';

  let suggestedExamTitle = parsedTitle;
  if (!suggestedExamTitle && subLabel) {
    suggestedExamTitle = category === 'exam'
      ? `امتحان شامل — ${subLabel}`
      : chapLabel
      ? `امتحان ${chapLabel}${mabhathSuffix} — ${subLabel}`
      : `امتحان — ${subLabel}`;
  }

  let suggestedLessonTitle = '';
  if (subLabel) {
    suggestedLessonTitle = chapLabel
      ? `شرح ${chapLabel}${mabhathSuffix} — ${subLabel}`
      : `ملخص شامل — ${subLabel}`;
  } else if (chapLabel) {
    suggestedLessonTitle = `شرح ${chapLabel}${mabhathSuffix}`;
  }

  return {
    subjectId: subjectObj?.id || '',
    subjectObj,
    category,
    chapterId: chapterObj?.id || '',
    chapterObj,
    chapNum,
    mabhathNum,
    suggestedExamTitle,
    suggestedLessonTitle
  };
}
