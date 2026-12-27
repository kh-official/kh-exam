/**
 * Block-Aware Exam Shuffle & Random Extractor (V6.0)
 * - Keeps questions with the same `groupId` strictly together in exact order (1->2->3->4->5).
 * - Automatically detects sequential Arabic cues in ALREADY-UPLOADED exams
 *   (e.g. "من البيانات السابقة", "في التمرين السابق", "بناءً على الحالة السابقة", "استناداً لما سبق")
 *   and glues them to their preceding stem question so they are NEVER split or scrambled.
 * - Supports exam-level `disableShuffle` flag to lock full exam order.
 */

const SEQUENTIAL_CUE_RE = /(?:من\s+البيانات\s+السابقة|في\s+التمرين\s+السابق|بناءً?\s+على\s+(?:البيانات|التمرين|الحالة|المسألة|الجدول)\s+السابق(?:ة)?|في\s+الحالة\s+(?:العملية\s+)?السابقة|في\s+المسألة\s+السابقة|من\s+الجدول\s+السابق|استناداً?\s+(?:لما|إلى\s+ما)\s+سبق|مما\s+سبق\s+يتضح|وفقاً?\s+للبيانات\s+السابقة|في\s+ضوء\s+(?:البيانات|التمرين|الحالة)\s+السابق(?:ة)?|من\s+نفس\s+(?:البيانات|التمرين|الحالة))/i;

function fisherYates(arr) {
  const out = [...arr];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = out[i];
    out[i] = out[j];
    out[j] = tmp;
  }
  return out;
}

/**
 * Splits a question array into atomic blocks (each block is an ordered array of questions).
 * Questions in the same block will NEVER be separated or reordered internally.
 */
export function buildQuestionBlocks(questions = []) {
  const blocks = [];
  const groupBlockMap = new Map();

  (questions || []).forEach((q, idx) => {
    const item = { ...q, origIdx: typeof q?.origIdx === 'number' ? q.origIdx : idx };
    const gid = item.groupId ? String(item.groupId).trim() : '';

    if (gid) {
      if (groupBlockMap.has(gid)) {
        const blk = groupBlockMap.get(gid);
        // Inherit shared passage from the first question in the group if not repeated
        if (!item.passage && blk[0]?.passage) item.passage = blk[0].passage;
        blk.push(item);
      } else {
        const blk = [item];
        groupBlockMap.set(gid, blk);
        blocks.push(blk);
      }
      return;
    }

    // Auto-detect sequential Arabic cues on already-uploaded exams without groupId
    const qText = String(item.q || '');
    if (blocks.length > 0 && SEQUENTIAL_CUE_RE.test(qText)) {
      const prevBlk = blocks[blocks.length - 1];
      if (!item.passage && prevBlk[0]?.passage) item.passage = prevBlk[0].passage;
      prevBlk.push(item);
      return;
    }

    blocks.push([item]);
  });

  return blocks;
}

/**
 * Shuffles an exam's questions safely:
 * - If `disableShuffle` is true, preserves exact original order.
 * - Otherwise shuffles blocks & standalone questions while keeping every block's internal order intact!
 */
export function shuffleQuestionsBlockAware(questions = [], disableShuffle = false) {
  const blocks = buildQuestionBlocks(questions);
  if (disableShuffle) {
    return blocks.flat();
  }
  return fisherYates(blocks).flat();
}

/**
 * Extracts `reqCount` random questions without ever splitting a linked case-study block.
 */
export function extractRandomBlockAware(questions = [], reqCount = 20) {
  const cloned = JSON.parse(JSON.stringify(questions || []));
  const blocks = fisherYates(buildQuestionBlocks(cloned));
  const target = Math.max(1, Math.min(cloned.length, Number(reqCount) || 1));
  const picked = [];
  const skipped = [];

  for (const blk of blocks) {
    if (picked.length + blk.length <= target) {
      picked.push(...blk);
      if (picked.length === target) break;
    } else {
      skipped.push(blk);
    }
  }

  // If we still need more to reach target and only oversized blocks remained, take cleanly from smallest skipped block
  if (picked.length < target && skipped.length) {
    skipped.sort((a, b) => a.length - b.length);
    for (const blk of skipped) {
      for (const q of blk) {
        if (picked.length >= target) break;
        picked.push(q);
      }
      if (picked.length >= target) break;
    }
  }

  return picked.map((q, idx) => {
    const clean = { ...q, id: idx + 1 };
    delete clean.origIdx;
    return clean;
  });
}
