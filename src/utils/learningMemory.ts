import type {
  AdaptiveDifficulty,
  AssessmentHistoryEntry,
  ChapterPerformanceRecord,
  LangCode,
  MaestroLearningMemory,
  SubjectLearningBucket,
} from '../types/maestro';
import { repairMojibake } from './fileExtractor';

const MEMORY_STORAGE_KEY = 'maestro_learning_memory';

export function createDefaultLearningMemory(): MaestroLearningMemory {
  return {
    difficulty: 'Intermédiaire',
    weakConcepts: [],
    masteredConcepts: [],
    recurringSubjects: [],
    preferredResponseStyle: 'Structuré, causal et illustré par des exemples concrets',
    chapterStats: {},
    assessmentHistory: [],
    totalAssessments: 0,
    avgGlobalScorePct: 0,
    subjectMemories: {},
    updatedAt: new Date().toISOString(),
  };
}

function normalizeTag(s: string): string {
  return repairMojibake(s)
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ');
}

export function normalizeSubjectKey(subject?: string): string {
  return normalizeTag(subject || '').slice(0, 96);
}

/**
 * Nettoie une notion / titre de chapitre et rejette les résidus corrompus,
 * mojibake irrécupérable, métadonnées XML/binaire ou jetons de test invalides.
 */
export function sanitizeMemoryConcept(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  let clean = repairMojibake(raw)
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\uFFFD+/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (clean.length < 2 || clean.length > 90) return null;

  // Reject unrecoverable mojibake fragments or broken encoding sequences
  if (/Ã[\u0080-\u00BF©¨ª«®¯´¶¹»¼§‰]|â€|Å“|ï¿½/.test(clean)) return null;

  // Reject binary/XML/Apple Pages/Office boilerplate artifacts
  if (
    /\b(NSKeyedArchiver|NSDictionary|NSArray|bplist00|com\.apple\.|Document\.iwa|PowerPoint Document|Document Apple Pages|xmlns|schemas\.openxmlformats)\b/i.test(
      clean
    )
  ) {
    return null;
  }

  // Must contain meaningful letters (not pure numbers, punctuation, or symbol soup)
  const letters = (clean.match(/\p{L}/gu) || []).length;
  if (letters < 2 || letters / clean.length < 0.35) return null;

  return clean;
}

function dedupeConcepts(list: unknown[], maxItems = 24): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of list) {
    const clean = sanitizeMemoryConcept(raw);
    if (!clean) continue;
    const key = normalizeTag(clean);
    if (!seen.has(key)) {
      seen.add(key);
      out.push(clean);
    }
    if (out.length >= maxItems) break;
  }
  return out;
}

function computeDifficulty(avgScorePct: number, assessments: number): AdaptiveDifficulty {
  if (assessments >= 3 && avgScorePct >= 84) return 'Expert';
  if (assessments >= 2 && avgScorePct >= 68) return 'Avancé';
  return 'Intermédiaire';
}

function sanitizeChapterStats(
  rawStats: unknown
): Record<string, ChapterPerformanceRecord> {
  if (!rawStats || typeof rawStats !== 'object') return {};
  const clean: Record<string, ChapterPerformanceRecord> = {};
  for (const [k, val] of Object.entries(rawStats as Record<string, unknown>)) {
    if (!val || typeof val !== 'object') continue;
    const rec = val as Partial<ChapterPerformanceRecord>;
    const cleanTitle = sanitizeMemoryConcept(rec.chapterTitle || k);
    if (!cleanTitle) continue;
    const cleanId =
      typeof rec.chapterId === 'string' && rec.chapterId.trim()
        ? rec.chapterId.trim()
        : k;
    const cleanSubject =
      typeof rec.subject === 'string'
        ? sanitizeMemoryConcept(rec.subject) ?? undefined
        : undefined;
    clean[cleanId] = {
      chapterId: cleanId,
      chapterTitle: cleanTitle,
      ...(cleanSubject ? { subject: cleanSubject } : {}),
      attempts: Math.max(0, Math.round(Number(rec.attempts) || 0)),
      lastScorePct: Math.max(0, Math.min(100, Math.round(Number(rec.lastScorePct) || 0))),
      avgScorePct: Math.max(0, Math.min(100, Math.round(Number(rec.avgScorePct) || 0))),
      masteredCount: Math.max(0, Math.round(Number(rec.masteredCount) || 0)),
      weakCount: Math.max(0, Math.round(Number(rec.weakCount) || 0)),
    };
  }
  return clean;
}

function sanitizeHistoryList(rawHist: unknown): AssessmentHistoryEntry[] {
  if (!Array.isArray(rawHist)) return [];
  const validModes = new Set([
    'qcm',
    'open',
    'flashcards',
    'exam',
    'feynman',
    'general',
  ]);
  const out: AssessmentHistoryEntry[] = [];
  for (const item of rawHist) {
    if (!item || typeof item !== 'object') continue;
    const e = item as Partial<AssessmentHistoryEntry>;
    const cleanTitle = e.chapterTitle
      ? sanitizeMemoryConcept(e.chapterTitle) ?? undefined
      : undefined;
    const cleanSubj = e.subject
      ? sanitizeMemoryConcept(e.subject) ?? undefined
      : undefined;
    out.push({
      id: typeof e.id === 'string' && e.id ? e.id : `eval_${out.length + 1}`,
      date: typeof e.date === 'string' && e.date ? e.date : new Date().toISOString(),
      scorePct: Math.max(0, Math.min(100, Math.round(Number(e.scorePct) || 0))),
      ...(cleanSubj ? { subject: cleanSubj } : {}),
      ...(typeof e.chapterId === 'string' && e.chapterId ? { chapterId: e.chapterId } : {}),
      ...(cleanTitle ? { chapterTitle: cleanTitle } : {}),
      mode: validModes.has(String(e.mode))
        ? (e.mode as AssessmentHistoryEntry['mode'])
        : 'general',
    });
  }
  return out.slice(-30);
}

function sanitizeSubjectBucket(
  rawBucket: unknown,
  fallbackSubject: string
): SubjectLearningBucket | null {
  if (!rawBucket || typeof rawBucket !== 'object') return null;
  const b = rawBucket as Partial<SubjectLearningBucket>;
  const cleanSubj = sanitizeMemoryConcept(b.subject || fallbackSubject);
  if (!cleanSubj) return null;
  const totalAssessments = Math.max(0, Math.round(Number(b.totalAssessments) || 0));
  const avgGlobalScorePct = Math.max(
    0,
    Math.min(100, Math.round(Number(b.avgGlobalScorePct) || 0))
  );
  const diff: AdaptiveDifficulty =
    b.difficulty === 'Expert' || b.difficulty === 'Avancé' || b.difficulty === 'Intermédiaire'
      ? b.difficulty
      : computeDifficulty(avgGlobalScorePct, totalAssessments);

  return {
    subject: cleanSubj,
    difficulty: diff,
    weakConcepts: dedupeConcepts(Array.isArray(b.weakConcepts) ? b.weakConcepts : [], 24),
    masteredConcepts: dedupeConcepts(
      Array.isArray(b.masteredConcepts) ? b.masteredConcepts : [],
      30
    ),
    chapterStats: sanitizeChapterStats(b.chapterStats),
    assessmentHistory: sanitizeHistoryList(b.assessmentHistory),
    totalAssessments,
    avgGlobalScorePct,
    updatedAt:
      typeof b.updatedAt === 'string' && b.updatedAt
        ? b.updatedAt
        : new Date().toISOString(),
  };
}

export function sanitizeLearningMemory(
  raw: Partial<MaestroLearningMemory>
): MaestroLearningMemory {
  const def = createDefaultLearningMemory();
  const weakConcepts = dedupeConcepts(
    Array.isArray(raw.weakConcepts) ? raw.weakConcepts : [],
    24
  );
  const masteredConcepts = dedupeConcepts(
    Array.isArray(raw.masteredConcepts) ? raw.masteredConcepts : [],
    30
  );
  const recurringSubjects = dedupeConcepts(
    Array.isArray(raw.recurringSubjects) ? raw.recurringSubjects : [],
    10
  );
  const chapterStats = sanitizeChapterStats(raw.chapterStats);
  const assessmentHistory = sanitizeHistoryList(raw.assessmentHistory);
  const totalAssessments = Math.max(
    0,
    Math.round(Number(raw.totalAssessments) || assessmentHistory.length || 0)
  );
  const avgGlobalScorePct = Math.max(
    0,
    Math.min(100, Math.round(Number(raw.avgGlobalScorePct) || 0))
  );
  const difficulty: AdaptiveDifficulty =
    raw.difficulty === 'Expert' ||
    raw.difficulty === 'Avancé' ||
    raw.difficulty === 'Intermédiaire'
      ? raw.difficulty
      : computeDifficulty(avgGlobalScorePct, totalAssessments);

  const cleanBuckets: Record<string, SubjectLearningBucket> = {};
  if (raw.subjectMemories && typeof raw.subjectMemories === 'object') {
    for (const [key, val] of Object.entries(raw.subjectMemories)) {
      const normKey = normalizeSubjectKey(key);
      if (!normKey) continue;
      const bucket = sanitizeSubjectBucket(val, key);
      if (bucket) {
        cleanBuckets[normKey] = bucket;
      }
    }
  }

  return {
    ...def,
    difficulty,
    weakConcepts,
    masteredConcepts,
    recurringSubjects,
    preferredResponseStyle:
      typeof raw.preferredResponseStyle === 'string' && raw.preferredResponseStyle.trim()
        ? repairMojibake(raw.preferredResponseStyle).trim()
        : def.preferredResponseStyle,
    chapterStats,
    assessmentHistory,
    totalAssessments,
    avgGlobalScorePct,
    subjectMemories: cleanBuckets,
    updatedAt:
      typeof raw.updatedAt === 'string' && raw.updatedAt
        ? raw.updatedAt
        : def.updatedAt,
  };
}

export function loadLearningMemory(): MaestroLearningMemory {
  try {
    const raw = localStorage.getItem(MEMORY_STORAGE_KEY);
    if (!raw) return createDefaultLearningMemory();
    const parsed = JSON.parse(raw) as Partial<MaestroLearningMemory>;
    const sanitized = sanitizeLearningMemory(parsed);
    // Auto-heal corrupted/legacy entries in localStorage transparently
    const rawWeakLen = Array.isArray(parsed.weakConcepts) ? parsed.weakConcepts.length : 0;
    const rawMasteredLen = Array.isArray(parsed.masteredConcepts)
      ? parsed.masteredConcepts.length
      : 0;
    if (
      sanitized.weakConcepts.length !== rawWeakLen ||
      sanitized.masteredConcepts.length !== rawMasteredLen
    ) {
      try {
        localStorage.setItem(MEMORY_STORAGE_KEY, JSON.stringify(sanitized));
      } catch {
        // Ignore storage quota errors
      }
    }
    return sanitized;
  } catch {
    return createDefaultLearningMemory();
  }
}

export function saveLearningMemory(memory: MaestroLearningMemory): MaestroLearningMemory {
  const sanitized = sanitizeLearningMemory({
    ...memory,
    updatedAt: new Date().toISOString(),
  });
  try {
    localStorage.setItem(MEMORY_STORAGE_KEY, JSON.stringify(sanitized));
  } catch {
    // Ignore storage quota errors
  }
  return sanitized;
}

/**
 * Retourne la mémoire isolée pour la matière / le cours actif.
 * Empêche toute fuite de notions faibles ou de chapitres d'anciens cours sans rapport.
 */
export function getScopedLearningMemory(
  subject?: string,
  allowedChapters?: Array<{ id: string; title: string }>
): MaestroLearningMemory {
  const mem = loadLearningMemory();
  const subjectKey = normalizeSubjectKey(subject);
  if (!subjectKey) {
    return mem;
  }

  const bucket = mem.subjectMemories?.[subjectKey];
  if (bucket) {
    return {
      ...mem,
      difficulty: bucket.difficulty,
      weakConcepts: bucket.weakConcepts,
      masteredConcepts: bucket.masteredConcepts,
      chapterStats: bucket.chapterStats,
      assessmentHistory: bucket.assessmentHistory,
      totalAssessments: bucket.totalAssessments,
      avgGlobalScorePct: bucket.avgGlobalScorePct,
      updatedAt: bucket.updatedAt,
    };
  }

  // Legacy migration safety: if no subject bucket exists yet, only keep records
  // explicitly matching the active subject or its current chapters (never foreign notions).
  const allowedIds = new Set((allowedChapters || []).map((c) => c.id));
  const allowedTitles = new Set(
    (allowedChapters || []).map((c) => normalizeTag(c.title)).filter(Boolean)
  );

  const matchingChapterStats: Record<string, ChapterPerformanceRecord> = {};
  for (const [k, rec] of Object.entries(mem.chapterStats)) {
    const recSubjKey = normalizeSubjectKey(rec.subject);
    const titleNorm = normalizeTag(rec.chapterTitle);
    const matchesSubject = recSubjKey && recSubjKey === subjectKey;
    const matchesChapter =
      !recSubjKey &&
      (allowedIds.has(rec.chapterId) || allowedTitles.has(titleNorm)) &&
      mem.recurringSubjects.some((s) => normalizeSubjectKey(s) === subjectKey);
    if (matchesSubject || matchesChapter) {
      matchingChapterStats[k] = rec;
    }
  }

  const matchingHistory = mem.assessmentHistory.filter((h) => {
    const hSubj = normalizeSubjectKey(h.subject);
    if (hSubj) return hSubj === subjectKey;
    return Boolean(
      (h.chapterId && allowedIds.has(h.chapterId)) ||
        (h.chapterTitle && allowedTitles.has(normalizeTag(h.chapterTitle)))
    );
  });

  const matchingCount = matchingHistory.length;
  const matchingAvg =
    matchingCount > 0
      ? Math.round(
          matchingHistory.reduce((acc, item) => acc + item.scorePct, 0) / matchingCount
        )
      : 0;

  return {
    ...mem,
    difficulty: computeDifficulty(matchingAvg, matchingCount),
    weakConcepts: [],
    masteredConcepts: [],
    chapterStats: matchingChapterStats,
    assessmentHistory: matchingHistory,
    totalAssessments: matchingCount,
    avgGlobalScorePct: matchingAvg,
  };
}

export function resetLearningMemory(subject?: string): MaestroLearningMemory {
  const subjectKey = normalizeSubjectKey(subject);
  if (subjectKey) {
    const current = loadLearningMemory();
    const nextBuckets = { ...(current.subjectMemories || {}) };
    delete nextBuckets[subjectKey];

    // Also clear legacy unscoped weak/mastered lists so stale pre-migration terms vanish immediately
    saveLearningMemory({
      ...current,
      weakConcepts: [],
      masteredConcepts: [],
      chapterStats: Object.fromEntries(
        Object.entries(current.chapterStats).filter(
          ([, rec]) => rec.subject && normalizeSubjectKey(rec.subject) !== subjectKey
        )
      ),
      assessmentHistory: current.assessmentHistory.filter(
        (h) => h.subject && normalizeSubjectKey(h.subject) !== subjectKey
      ),
      subjectMemories: nextBuckets,
    });
    return getScopedLearningMemory(subject);
  }

  const fresh = createDefaultLearningMemory();
  try {
    localStorage.setItem(MEMORY_STORAGE_KEY, JSON.stringify(fresh));
  } catch {
    // Ignore
  }
  return fresh;
}

export function registerStudySubject(subject: string): MaestroLearningMemory {
  const mem = loadLearningMemory();
  const clean = sanitizeMemoryConcept(subject);
  if (!clean) return mem;
  const updatedSubjects = dedupeConcepts([clean, ...mem.recurringSubjects], 10);
  const subjectKey = normalizeSubjectKey(clean);
  const existingBuckets = { ...(mem.subjectMemories || {}) };
  if (subjectKey && !existingBuckets[subjectKey]) {
    existingBuckets[subjectKey] = {
      subject: clean,
      difficulty: 'Intermédiaire',
      weakConcepts: [],
      masteredConcepts: [],
      chapterStats: {},
      assessmentHistory: [],
      totalAssessments: 0,
      avgGlobalScorePct: 0,
      updatedAt: new Date().toISOString(),
    };
  }
  return saveLearningMemory({
    ...mem,
    recurringSubjects: updatedSubjects,
    subjectMemories: existingBuckets,
  });
}

export function recordAssessmentOutcome(params: {
  subject?: string;
  chapterId?: string;
  chapterTitle?: string;
  scorePct: number;
  mode?: 'qcm' | 'open' | 'flashcards' | 'exam' | 'feynman' | 'general';
  weakItems?: string[];
  masteredItems?: string[];
}): MaestroLearningMemory {
  const mem = loadLearningMemory();
  const clampedPct = Math.max(0, Math.min(100, Math.round(params.scorePct)));
  const cleanSubject = sanitizeMemoryConcept(params.subject) || undefined;
  const subjectKey = normalizeSubjectKey(cleanSubject);

  const incomingWeak = dedupeConcepts(params.weakItems || [], 24);
  const incomingMastered = dedupeConcepts(params.masteredItems || [], 24);

  const weakNormSet = new Set(incomingWeak.map(normalizeTag));
  const masteredNormSet = new Set(incomingMastered.map(normalizeTag));

  // Update isolated subject bucket when subject is known
  const nextBuckets = { ...(mem.subjectMemories || {}) };
  if (subjectKey && cleanSubject) {
    const prevBucket: SubjectLearningBucket = nextBuckets[subjectKey] || {
      subject: cleanSubject,
      difficulty: 'Intermédiaire',
      weakConcepts: [],
      masteredConcepts: [],
      chapterStats: {},
      assessmentHistory: [],
      totalAssessments: 0,
      avgGlobalScorePct: 0,
      updatedAt: new Date().toISOString(),
    };

    const bucketWeak = dedupeConcepts(
      [
        ...incomingWeak,
        ...prevBucket.weakConcepts.filter((w) => !masteredNormSet.has(normalizeTag(w))),
      ],
      24
    );
    const bucketMastered = dedupeConcepts(
      [
        ...incomingMastered,
        ...prevBucket.masteredConcepts.filter((m) => !weakNormSet.has(normalizeTag(m))),
      ],
      30
    );
    const bucketTotal = prevBucket.totalAssessments + 1;
    const bucketAvg = Math.round(
      (prevBucket.avgGlobalScorePct * prevBucket.totalAssessments + clampedPct) /
        bucketTotal
    );

    const bucketChapterStats = { ...prevBucket.chapterStats };
    if (params.chapterId || params.chapterTitle) {
      const cleanChapTitle = sanitizeMemoryConcept(params.chapterTitle);
      const chapKey = params.chapterId || normalizeTag(cleanChapTitle || 'global');
      if (chapKey) {
        const prevRec: ChapterPerformanceRecord = bucketChapterStats[chapKey] || {
          chapterId: chapKey,
          chapterTitle: cleanChapTitle || chapKey,
          subject: cleanSubject,
          attempts: 0,
          lastScorePct: clampedPct,
          avgScorePct: clampedPct,
          masteredCount: 0,
          weakCount: 0,
        };
        const attempts = prevRec.attempts + 1;
        const avgScorePct = Math.round(
          (prevRec.avgScorePct * prevRec.attempts + clampedPct) / attempts
        );
        bucketChapterStats[chapKey] = {
          chapterId: chapKey,
          chapterTitle: cleanChapTitle || prevRec.chapterTitle,
          subject: cleanSubject,
          attempts,
          lastScorePct: clampedPct,
          avgScorePct,
          masteredCount: prevRec.masteredCount + incomingMastered.length,
          weakCount: prevRec.weakCount + incomingWeak.length,
        };
      }
    }

    const bucketHistory: AssessmentHistoryEntry[] = [
      ...prevBucket.assessmentHistory,
      {
        id: `eval_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        date: new Date().toISOString(),
        scorePct: clampedPct,
        subject: cleanSubject,
        chapterId: params.chapterId,
        chapterTitle: sanitizeMemoryConcept(params.chapterTitle) ?? undefined,
        mode: params.mode || 'general',
      },
    ].slice(-30);

    nextBuckets[subjectKey] = {
      subject: cleanSubject,
      difficulty: computeDifficulty(bucketAvg, bucketTotal),
      weakConcepts: bucketWeak,
      masteredConcepts: bucketMastered,
      chapterStats: bucketChapterStats,
      assessmentHistory: bucketHistory,
      totalAssessments: bucketTotal,
      avgGlobalScorePct: bucketAvg,
      updatedAt: new Date().toISOString(),
    };
  }

  // Also keep global aggregated counters updated backward-compatibly
  const nextWeak = dedupeConcepts(
    [
      ...incomingWeak,
      ...mem.weakConcepts.filter((w) => !masteredNormSet.has(normalizeTag(w))),
    ],
    24
  );

  const nextMastered = dedupeConcepts(
    [
      ...incomingMastered,
      ...mem.masteredConcepts.filter((m) => !weakNormSet.has(normalizeTag(m))),
    ],
    30
  );

  const nextTotal = mem.totalAssessments + 1;
  const nextAvgGlobal = Math.round(
    (mem.avgGlobalScorePct * mem.totalAssessments + clampedPct) / nextTotal
  );

  const nextChapterStats = { ...mem.chapterStats };
  if (params.chapterId || params.chapterTitle) {
    const cleanChapTitle = sanitizeMemoryConcept(params.chapterTitle);
    const key = subjectKey
      ? `${subjectKey}::${params.chapterId || normalizeTag(cleanChapTitle || 'global')}`
      : params.chapterId || normalizeTag(cleanChapTitle || 'global');
    const prev: ChapterPerformanceRecord = nextChapterStats[key] || {
      chapterId: params.chapterId || key,
      chapterTitle: cleanChapTitle || key,
      ...(cleanSubject ? { subject: cleanSubject } : {}),
      attempts: 0,
      lastScorePct: clampedPct,
      avgScorePct: clampedPct,
      masteredCount: 0,
      weakCount: 0,
    };
    const attempts = prev.attempts + 1;
    const avgScorePct = Math.round(
      (prev.avgScorePct * prev.attempts + clampedPct) / attempts
    );
    nextChapterStats[key] = {
      chapterId: params.chapterId || key,
      chapterTitle: cleanChapTitle || prev.chapterTitle,
      ...(cleanSubject ? { subject: cleanSubject } : {}),
      attempts,
      lastScorePct: clampedPct,
      avgScorePct,
      masteredCount: prev.masteredCount + incomingMastered.length,
      weakCount: prev.weakCount + incomingWeak.length,
    };
  }

  const nextSubjects = cleanSubject
    ? dedupeConcepts([cleanSubject, ...mem.recurringSubjects], 10)
    : mem.recurringSubjects;

  const nextDifficulty = computeDifficulty(nextAvgGlobal, nextTotal);

  const nextHistory: AssessmentHistoryEntry[] = [
    ...(Array.isArray(mem.assessmentHistory) ? mem.assessmentHistory : []),
    {
      id: `eval_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      date: new Date().toISOString(),
      scorePct: clampedPct,
      ...(cleanSubject ? { subject: cleanSubject } : {}),
      chapterId: params.chapterId,
      chapterTitle: sanitizeMemoryConcept(params.chapterTitle) ?? undefined,
      mode: params.mode || 'general',
    },
  ].slice(-30);

  saveLearningMemory({
    ...mem,
    difficulty: nextDifficulty,
    weakConcepts: nextWeak,
    masteredConcepts: nextMastered,
    recurringSubjects: nextSubjects,
    chapterStats: nextChapterStats,
    assessmentHistory: nextHistory,
    totalAssessments: nextTotal,
    avgGlobalScorePct: nextAvgGlobal,
    subjectMemories: nextBuckets,
  });

  return cleanSubject
    ? getScopedLearningMemory(cleanSubject)
    : loadLearningMemory();
}

export function translateAdaptiveDifficulty(
  difficulty: AdaptiveDifficulty,
  lang: LangCode
): string {
  if (lang === 'en') {
    if (difficulty === 'Expert') return 'Expert';
    if (difficulty === 'Avancé') return 'Advanced';
    return 'Intermediate';
  }
  if (lang === 'zh') {
    if (difficulty === 'Expert') return '专家';
    if (difficulty === 'Avancé') return '进阶';
    return '中级';
  }
  return difficulty;
}

export function buildLearningMemoryPromptContext(
  memory: MaestroLearningMemory,
  lang: LangCode = 'fr'
): string {
  const diffLabel = translateAdaptiveDifficulty(memory.difficulty, lang);

  if (lang === 'en') {
    const parts: string[] = [
      `Current student adaptive level: ${diffLabel} (Average score: ${memory.avgGlobalScorePct}% across ${memory.totalAssessments} assessment(s)).`,
    ];
    if (memory.weakConcepts.length > 0) {
      parts.push(
        `Weak / priority concepts to reinforce (spaced repetition): ${memory.weakConcepts
          .slice(0, 10)
          .join(', ')}.`
      );
    }
    if (memory.masteredConcepts.length > 0) {
      parts.push(
        `Already mastered concepts (raise complexity and cross-topic cases): ${memory.masteredConcepts
          .slice(0, 10)
          .join(', ')}.`
      );
    }
    if (memory.recurringSubjects.length > 0) {
      parts.push(`Studied subjects: ${memory.recurringSubjects.slice(0, 6).join(', ')}.`);
    }
    return parts.join('\n');
  }

  if (lang === 'zh') {
    const parts: string[] = [
      `当前学习者自适应水平：${diffLabel}（共 ${memory.totalAssessments} 次测评，平均分 ${memory.avgGlobalScorePct}%）。`,
    ];
    if (memory.weakConcepts.length > 0) {
      parts.push(
        `优先强化薄弱概念（间隔重复）：${memory.weakConcepts.slice(0, 10).join('、')}。`
      );
    }
    if (memory.masteredConcepts.length > 0) {
      parts.push(
        `已掌握概念（请提高跨章节综合深度）：${memory.masteredConcepts
          .slice(0, 10)
          .join('、')}。`
      );
    }
    if (memory.recurringSubjects.length > 0) {
      parts.push(`关联学科主题：${memory.recurringSubjects.slice(0, 6).join('、')}。`);
    }
    return parts.join('\n');
  }

  const parts: string[] = [
    `Niveau adaptatif actuel de l'étudiant : ${diffLabel} (Score moyen : ${memory.avgGlobalScorePct}% sur ${memory.totalAssessments} évaluation(s)).`,
  ];
  if (memory.weakConcepts.length > 0) {
    parts.push(
      `Notions faibles / à consolider en priorité (répétition espacée) : ${memory.weakConcepts
        .slice(0, 10)
        .join(', ')}.`
    );
  }
  if (memory.masteredConcepts.length > 0) {
    parts.push(
      `Notions déjà maîtrisées (augmenter la complexité et les cas transversaux) : ${memory.masteredConcepts
        .slice(0, 10)
        .join(', ')}.`
    );
  }
  if (memory.recurringSubjects.length > 0) {
    parts.push(`Matières étudiées : ${memory.recurringSubjects.slice(0, 6).join(', ')}.`);
  }
  parts.push(`Style pédagogique préféré : ${memory.preferredResponseStyle}.`);
  return parts.join('\n');
}
