/**
 * Smart Subject, Chapter, Title Auto-Detector & Academic Order Sorter (V6.0)
 * - Detects subject from filenames, JSON metadata, AND curriculum topic keywords.
 * - Supports fallbackSubjectId so chapter always auto-selects even if subject isn't named.
 * - Always prepends "امتحان " to exam titles when missing.
 * - Provides sortByAcademicOrder() to sort lessons & exams ascending by Chapter (CH1..CH12) & Mabhath (M1..M6).
 */

const SUBJECT_ALIASES = [
  {
    keys: [
      'commercial_law', 'commercial', 'law', 'القانون التجاري', 'القانون', 'تجاري',
      'التاجر', 'الأعمال التجارية', 'الدفاتر التجارية', 'السجل التجاري', 'المحل التجاري', 'الشركات التجارية', 'الأوراق التجارية'
    ],
    arHints: ['القانون التجاري', 'قانون تجاري', 'قانون']
  },
  {
    keys: [
      'cost_accounting', 'cost', 'accounting', 'محاسبة التكاليف', 'التكاليف', 'تكاليف',
      'الأوامر الإنتاجية', 'المراحل الإنتاجية', 'التكلفة المباشرة', 'التكلفة غير المباشرة', 'مراكز التكلفة', 'المقاولات', 'نقطة التعادل'
    ],
    arHints: ['محاسبة التكاليف', 'التكاليف', 'تكاليف']
  },
  {
    keys: [
      'marketing', 'mkt', 'التسويق', 'تسويق', 'مبادئ التسويق',
      'المزيج التسويقي', 'التسعير', 'الترويج', 'سلوك المستهلك', 'بحوث التسويق', 'تجزئة السوق', 'دورة حياة المنتج'
    ],
    arHints: ['التسويق', 'مبادئ التسويق', 'إدارة التسويق']
  },
  {
    keys: [
      'microeconomics', 'micro', 'economics', 'econ', 'الاقتصاد الجزئي', 'الاقتصاد', 'اقتصاد',
      'العرض والطلب', 'المرونة', 'المنفعة الحدية', 'توازن المستهلك', 'دالة الإنتاج', 'المنافسة الكاملة', 'الاحتكار', 'منحنيات السواء'
    ],
    arHints: ['الاقتصاد الجزئي', 'الاقتصاد', 'اقتصاد']
  },
  {
    keys: [
      'logistics_supply_chain', 'logistics', 'supply_chain', 'supply', 'اللوجستيات', 'لوجستيات', 'سلاسل الإمداد',
      'التخزين', 'إدارة المخزون', 'النقل', 'المشتريات', 'سلسلة التوريد', 'خدمة العملاء اللوجستية', 'التوزيع المادي'
    ],
    arHints: ['اللوجستيات', 'سلاسل الإمداد', 'لوجستيات']
  }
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

  for (const s of subjects) {
    if (s.id && low.includes(String(s.id).toLowerCase())) return s;
    if (s.name && low.includes(String(s.name).toLowerCase())) return s;
  }

  for (const grp of SUBJECT_ALIASES) {
    if (grp.keys.some((k) => low.includes(k.toLowerCase()))) {
      const found = subjects.find((s) => {
        const sn = `${s.name || ''} ${s.id || ''}`.toLowerCase();
        return grp.arHints.some((h) => sn.includes(h.toLowerCase()))
          || grp.keys.slice(0, 6).some((k) => sn.includes(k.toLowerCase()));
      });
      if (found) return found;
    }
  }
  return null;
}

export function extractChapterNum(haystack) {
  const raw = String(haystack || '');
  const en = raw.match(/(?:^|[^a-z])(?:ch|chap|chapter)[\s_-]*0*(\d{1,2})(?:$|[^0-9])/i);
  if (en) return Number(en[1]);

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

export function extractMabhathNum(haystack) {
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

function ensureExamPrefix(titleStr) {
  const t = String(titleStr || '').trim();
  if (!t) return '';
  if (/^(?:امتحان|اختبار|كويز|تقييم|مسابقة)\b/.test(t)) return t;
  return `امتحان ${t}`;
}

export function detectSubjectAndChapter(sourceText = '', subjects = [], parsedJson = null, fallbackSubjectId = '') {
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
  const sampleQs = Array.isArray(parsedJson) ? parsedJson : (parsedJson?.questions || []);
  if (Array.isArray(sampleQs)) {
    sampleQs.slice(0, 5).forEach((q) => {
      if (q?.topic) metaParts.push(q.topic);
      if (q?.q) metaParts.push(String(q.q).slice(0, 120));
    });
  }

  const combined = metaParts.filter(Boolean).join(' | ');
  const detectedSubject = matchSubject(combined, subjects);
  const subjectObj = detectedSubject || (fallbackSubjectId ? subjects.find((s) => s.id === fallbackSubjectId) || null : null);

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

  let suggestedExamTitle = parsedTitle ? ensureExamPrefix(parsedTitle) : '';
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
    subjectId: detectedSubject?.id || '',
    effectiveSubjectId: subjectObj?.id || '',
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

/**
 * V6.0 Natural Academic Ascending Sorter:
 * Chapter 1 -> Chapter 2 -> ... -> Chapter 12 -> Comprehensive
 * Within each chapter: Mabhath 1 -> Mabhath 2 -> ... -> Full Chapter Summary/Exam
 */
export function sortByAcademicOrder(items = [], chapters = []) {
  const chapOrderMap = {};
  (chapters || []).forEach((c, idx) => { chapOrderMap[c.id] = idx + 1; });

  const getRank = (item) => {
    const title = String(item?.title || '');
    const code = String(item?.code || '');
    const pdfUrl = String(item?.pdfUrl || '');
    const text = `${title} ${code} ${pdfUrl}`;

    let chOrd = 999;
    if (item?.category === 'exam') {
      chOrd = 990;
    } else if (item?.chapterId && chapOrderMap[item.chapterId]) {
      chOrd = chapOrderMap[item.chapterId];
    } else if (Array.isArray(item?.chapters) && item.chapters.length === 1 && chapOrderMap[item.chapters[0]]) {
      chOrd = chapOrderMap[item.chapters[0]];
    } else {
      const cn = extractChapterNum(text);
      if (cn) chOrd = cn;
    }

    const mNum = extractMabhathNum(text);
    const isFullChapter = /(?:كامل|شامل|ملخص الفصل|CH\d+-FULL)/i.test(text) && !mNum;
    // Mabhath 1, 2, 3... come before Full-Chapter summary/exam (90)
    const mOrd = mNum ? mNum : (isFullChapter ? 90 : 50);

    return { chOrd, mOrd, title };
  };

  return [...(items || [])].sort((a, b) => {
    const ra = getRank(a);
    const rb = getRank(b);
    if (ra.chOrd !== rb.chOrd) return ra.chOrd - rb.chOrd;
    if (ra.mOrd !== rb.mOrd) return ra.mOrd - rb.mOrd;
    return ra.title.localeCompare(rb.title, 'ar', { numeric: true });
  });
}
