import type {
  DifficultyLevel,
  GeneratedLesson,
  ILessonGeneratorService,
  IQuizGeneratorService,
  LessonConfig,
  LessonFormat,
  LessonLength,
  QaPair,
  QuizAnswerEntry,
  QuizQuestion,
} from '../types/domain';

const STOP_WORDS = new Set([
  'the', 'a', 'an', 'and', 'or', 'but', 'in', 'on', 'at', 'to', 'for', 'of',
  'with', 'by', 'from', 'as', 'is', 'was', 'are', 'were', 'be', 'been', 'being',
  'have', 'has', 'had', 'do', 'does', 'did', 'will', 'would', 'could', 'should',
  'may', 'might', 'must', 'can', 'this', 'that', 'these', 'those', 'it', 'its',
  'they', 'their', 'them', 'we', 'our', 'you', 'your', 'he', 'she', 'his', 'her',
  'which', 'who', 'whom', 'what', 'when', 'where', 'why', 'how', 'not', 'no',
  'nor', 'so', 'than', 'too', 'very', 'just', 'into', 'over', 'after', 'before',
  'between', 'under', 'again', 'further', 'then', 'once', 'here', 'there', 'all',
  'any', 'both', 'each', 'few', 'more', 'most', 'other', 'some', 'such', 'only',
  'own', 'same', 'while', 'about', 'also', 'because', 'if', 'until', 'during',
]);

const EXAMPLE_MARKERS = [
  'for example',
  'for instance',
  'such as',
  'e.g.',
  'including',
  'like ',
  'consider ',
  'specifically',
  'in practice',
  'for case',
  'məsələn',
  'nümunə',
];

const IMPORTANT_MARKERS = [
  'important',
  'critical',
  'crucial',
  'essential',
  'must ',
  'always ',
  'never ',
  'note that',
  'remember',
  'key ',
  'primary',
  'significant',
  'warning',
  'therefore',
  'however',
  'vacib',
  'əsas',
  'diqqət',
];

const COMPLEX_TO_SIMPLE_MAP: Array<[RegExp, string]> = [
  [/\butilize\b/gi, 'use'],
  [/\butilizing\b/gi, 'using'],
  [/\bfacilitate\b/gi, 'help'],
  [/\bsubsequently\b/gi, 'later'],
  [/\bapproximately\b/gi, 'about'],
  [/\bdemonstrate\b/gi, 'show'],
  [/\bdemonstrates\b/gi, 'shows'],
  [/\bmethodology\b/gi, 'method'],
  [/\bconsequently\b/gi, 'so'],
  [/\bfurthermore\b/gi, 'also'],
  [/\bnevertheless\b/gi, 'still'],
  [/\bcommence\b/gi, 'start'],
  [/\bterminate\b/gi, 'end'],
  [/\bsufficient\b/gi, 'enough'],
  [/\bobtain\b/gi, 'get'],
  [/\brequire\b/gi, 'need'],
  [/\brequires\b/gi, 'needs'],
  [/\bsignificant\b/gi, 'major'],
];

export function normalizeText(raw: string): string {
  return raw
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function splitIntoSentences(text: string): string[] {
  const cleaned = normalizeText(text);
  if (!cleaned) return [];

  const paragraphs = cleaned
    .split(/\n+/)
    .map((p) => p.trim())
    .filter((p) => p.length >= 12);

  const sentences: string[] = [];
  for (const para of paragraphs) {
    // Skip standalone short heading lines (no terminal punctuation and <= 8 words)
    const isHeadingLine =
      !/[.!?]$/.test(para) && para.split(/\s+/).length <= 8 && paragraphs.length > 1;
    if (isHeadingLine) continue;

    const parts = para
      .split(/(?<=[.!?])\s+(?=[A-Z0-9ƏÖÜĞÇŞIİ"'(])/)
      .map((s) => s.trim())
      .filter((s) => s.length >= 12);
    sentences.push(...parts);
  }

  return sentences;
}

export function extractKeywords(text: string, limit = 16): string[] {
  const counts = new Map<string, number>();
  const words = text.toLowerCase().match(/[a-zəöüğçşıi0-9-]{4,}/gi) ?? [];
  for (const rawWord of words) {
    const word = rawWord.replace(/^-+|-+$/g, '');
    if (!word || STOP_WORDS.has(word) || /^\d+$/.test(word)) continue;
    counts.set(word, (counts.get(word) ?? 0) + 1);
  }
  return Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1] || b[0].length - a[0].length)
    .slice(0, limit)
    .map(([word]) => word);
}

function scoreSentence(
  sentence: string,
  index: number,
  total: number,
  keywords: Set<string>
): number {
  let score = 0;
  const lower = sentence.toLowerCase();
  const words = lower.match(/[a-zəöüğçşıi0-9-]{3,}/gi) ?? [];
  for (const w of words) {
    if (keywords.has(w)) score += 2;
  }
  if (index === 0) score += 3;
  if (index === total - 1) score += 1.5;
  if (/\d/.test(sentence)) score += 1.5;
  if (/\bis\b|\bare\b|\bmeans\b|\brefers to\b|\bdefined as\b/i.test(sentence)) {
    score += 2;
  }
  if (IMPORTANT_MARKERS.some((m) => lower.includes(m))) score += 1.5;
  if (words.length >= 8 && words.length <= 32) score += 1;
  return score;
}

function adaptSentenceToDifficulty(
  sentence: string,
  difficulty: DifficultyLevel
): string {
  let out = sentence.trim();
  if (difficulty === 'very_easy' || difficulty === 'easy') {
    for (const [pattern, replacement] of COMPLEX_TO_SIMPLE_MAP) {
      out = out.replace(pattern, replacement);
    }
  }
  if (difficulty === 'very_easy' && out.length > 125) {
    const clauses = out.split(/[,;:]\s+/);
    if (clauses.length > 1 && clauses[0].length >= 28) {
      out = clauses[0].replace(/[.,;:]+$/, '') + '.';
    }
  }
  if (difficulty === 'easy' && out.length > 165) {
    const clauses = out.split(/;\s+/);
    if (clauses.length > 1 && clauses[0].length >= 35) {
      out = clauses[0].replace(/[.,;:]+$/, '') + '.';
    }
  }
  return out;
}

export function deriveTitleFromText(text: string): string {
  const lines = normalizeText(text)
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return 'Untitled Study Briefing';
  const firstLine = lines[0].replace(/^[#*\-\d.\s]+/, '').trim();
  if (firstLine.length >= 4 && firstLine.length <= 72) {
    return firstLine.replace(/[.:;]+$/, '');
  }
  const words = firstLine.split(/\s+/).slice(0, 8).join(' ');
  return words.length >= 4 ? `${words}...` : 'Study Briefing';
}

function getTargetSentenceBudget(lengthLevel: LessonLength): {
  summaryCount: number;
  bulletCount: number;
  exampleCount: number;
  qaCount: number;
  noteCount: number;
} {
  switch (lengthLevel) {
    case 1:
      return {
        summaryCount: 3,
        bulletCount: 4,
        exampleCount: 2,
        qaCount: 2,
        noteCount: 2,
      };
    case 2:
      return {
        summaryCount: 6,
        bulletCount: 6,
        exampleCount: 3,
        qaCount: 4,
        noteCount: 4,
      };
    case 3:
      return {
        summaryCount: 10,
        bulletCount: 9,
        exampleCount: 5,
        qaCount: 6,
        noteCount: 6,
      };
  }
}

function buildQaFromSentence(sentence: string, keywords: string[]): QaPair {
  const lower = sentence.toLowerCase();
  const defMatch = sentence.match(/^([A-Z][^.,:;]{2,55}?)\s+(?:is|are|refers to|means)\s+(.+)$/);
  if (defMatch) {
    return {
      question: `What is ${defMatch[1].trim()} according to the source text?`,
      answer: sentence,
    };
  }
  const matchedKeyword = keywords.find((k) => lower.includes(k));
  if (matchedKeyword) {
    const capitalized =
      matchedKeyword.charAt(0).toUpperCase() + matchedKeyword.slice(1);
    return {
      question: `What does the source state about ${capitalized}?`,
      answer: sentence,
    };
  }
  return {
    question: 'What key point is highlighted in this section?',
    answer: sentence,
  };
}

function difficultyLabel(difficulty: DifficultyLevel): string {
  switch (difficulty) {
    case 'very_easy':
      return 'Very Easy';
    case 'easy':
      return 'Easy';
    case 'medium':
      return 'Medium';
    case 'advanced':
      return 'Advanced';
  }
}

export class RuleBasedLessonGeneratorService implements ILessonGeneratorService {
  async generateLesson(
    sourceText: string,
    config: LessonConfig,
    ownerId = 'guest'
  ): Promise<GeneratedLesson> {
    const cleaned = normalizeText(sourceText);
    if (!cleaned || cleaned.length < 15) {
      throw new Error(
        'Please provide at least a couple of sentences (15+ characters) of extracted or pasted text to prepare a lesson.'
      );
    }

    const title = (config.title ?? '').trim() || deriveTitleFromText(cleaned);
    const formats: LessonFormat[] =
      config.formats.length > 0 ? config.formats : ['simple_explanation', 'bullet_points'];
    const sentences = splitIntoSentences(cleaned);
    const keywords = extractKeywords(cleaned, 16);
    const keywordSet = new Set(keywords);
    const budget = getTargetSentenceBudget(config.lengthLevel);

    const ranked = sentences
      .map((s, idx) => ({
        text: s,
        idx,
        score: scoreSentence(s, idx, sentences.length, keywordSet),
      }))
      .sort((a, b) => b.score - a.score);

    const topChronological = ranked
      .slice(0, Math.min(sentences.length, budget.summaryCount))
      .sort((a, b) => a.idx - b.idx)
      .map((item) => adaptSentenceToDifficulty(item.text, config.difficulty));

    const simpleExplanation = formats.includes('simple_explanation')
      ? topChronological.join(' ')
      : '';

    const bulletPoints = formats.includes('bullet_points')
      ? ranked
          .slice(0, Math.min(sentences.length, budget.bulletCount))
          .sort((a, b) => a.idx - b.idx)
          .map((item) => adaptSentenceToDifficulty(item.text, config.difficulty))
      : [];

    const exampleCandidates = sentences.filter((s) => {
      const lower = s.toLowerCase();
      return (
        EXAMPLE_MARKERS.some((marker) => lower.includes(marker)) ||
        /\b\d+(?:\.\d+)?%?\b/.test(s)
      );
    });
    const examples = formats.includes('examples')
      ? (exampleCandidates.length > 0
          ? exampleCandidates
          : ranked.slice(1, 1 + budget.exampleCount).map((r) => r.text)
        )
          .slice(0, budget.exampleCount)
          .map((s) => adaptSentenceToDifficulty(s, config.difficulty))
      : [];

    const qaPairs: QaPair[] = formats.includes('qa')
      ? ranked
          .slice(0, Math.min(sentences.length, budget.qaCount))
          .map((item) =>
            buildQaFromSentence(
              adaptSentenceToDifficulty(item.text, config.difficulty),
              keywords
            )
          )
      : [];

    const noteCandidates = sentences.filter((s) => {
      const lower = s.toLowerCase();
      return (
        IMPORTANT_MARKERS.some((marker) => lower.includes(marker)) ||
        /\b\d{2,}|\b[A-Z]{2,}\b/.test(s)
      );
    });
    const importantNotes = formats.includes('important_notes')
      ? (noteCandidates.length > 0
          ? noteCandidates
          : ranked.slice(0, budget.noteCount).map((r) => r.text)
        )
          .slice(0, budget.noteCount)
          .map((s) => adaptSentenceToDifficulty(s, config.difficulty))
      : [];

    const narrationSegments: string[] = [];
    narrationSegments.push(
      `${title}. ${difficultyLabel(config.difficulty)} level audio briefing.`
    );
    if (simpleExplanation) {
      narrationSegments.push(`Core overview. ${simpleExplanation}`);
    }
    if (bulletPoints.length > 0) {
      narrationSegments.push(
        `Key takeaways. ${bulletPoints
          .map((b, i) => `Point ${i + 1}: ${b}`)
          .join(' ')}`
      );
    }
    if (examples.length > 0) {
      narrationSegments.push(
        `Examples and context from your notes. ${examples.join(' ')}`
      );
    }
    if (qaPairs.length > 0) {
      narrationSegments.push(
        `Quick check questions. ${qaPairs
          .map((q) => `${q.question} ${q.answer}`)
          .join(' ')}`
      );
    }
    if (importantNotes.length > 0) {
      narrationSegments.push(`Important notes. ${importantNotes.join(' ')}`);
    }

    const narrationScript = narrationSegments.join('\n\n').trim();
    const wordCount = narrationScript.split(/\s+/).filter(Boolean).length;
    const estimatedMinutes = Math.max(0.5, Number((wordCount / 145).toFixed(1)));
    const now = new Date().toISOString();

    return {
      id: `lesson_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      ownerId,
      sourceFileId: config.sourceFileId ?? '',
      title,
      sourceText: cleaned,
      lengthLevel: config.lengthLevel,
      difficulty: config.difficulty,
      formats,
      narrationScript,
      simpleExplanation,
      bulletPoints,
      examples,
      qaPairs,
      importantNotes,
      estimatedMinutes,
      wordCount,
      isSaved: false,
      createdAt: now,
      updatedAt: now,
    };
  }
}

export class RuleBasedQuizGeneratorService implements IQuizGeneratorService {
  async generateQuizFromText(
    sourceText: string,
    title: string,
    count = 5
  ): Promise<QuizQuestion[]> {
    const cleaned = normalizeText(sourceText);
    const sentences = splitIntoSentences(cleaned);
    if (sentences.length === 0) {
      throw new Error('Not enough readable text to generate quiz questions.');
    }

    const keywords = extractKeywords(cleaned, 24);
    const questions: QuizQuestion[] = [];
    const targetCount = Math.min(Math.max(1, count), 12, sentences.length);

    for (let i = 0; i < sentences.length && questions.length < targetCount; i++) {
      const sentence = sentences[i];
      const matchingTerms = keywords.filter((kw) =>
        new RegExp(`\\b${kw}\\b`, 'i').test(sentence)
      );

      if (matchingTerms.length > 0) {
        const targetTerm = matchingTerms[0];
        const regex = new RegExp(`\\b(${targetTerm})\\b`, 'i');
        const originalMatch = sentence.match(regex)?.[1] ?? targetTerm;
        const blankedPrompt = sentence.replace(regex, '______');

        const distractors = keywords
          .filter((k) => k.toLowerCase() !== targetTerm.toLowerCase())
          .slice(0, 6);

        if (distractors.length >= 3) {
          const pickedDistractors = [
            distractors[i % distractors.length],
            distractors[(i + 1) % distractors.length],
            distractors[(i + 2) % distractors.length],
          ].map((d) =>
            originalMatch[0] === originalMatch[0].toUpperCase()
              ? d.charAt(0).toUpperCase() + d.slice(1)
              : d
          );

          const uniqueOptions = Array.from(
            new Set([originalMatch, ...pickedDistractors])
          );
          while (uniqueOptions.length < 4) {
            uniqueOptions.push(`Concept ${uniqueOptions.length + 1}`);
          }

          const shift = i % 4;
          const orderedOptions = [
            ...uniqueOptions.slice(shift),
            ...uniqueOptions.slice(0, shift),
          ];
          const correctIndex = orderedOptions.indexOf(originalMatch);

          questions.push({
            id: `q_${questions.length + 1}`,
            prompt: `Complete the statement from "${title}": "${blankedPrompt}"`,
            options: orderedOptions,
            correctIndex,
            explanation: `Source sentence: "${sentence}"`,
            sourceExcerpt: sentence,
          });
          continue;
        }
      }

      // Fallback: statement verification MCQ grounded strictly in source sentence
      const otherSentences = sentences.filter((_, idx) => idx !== i);
      if (otherSentences.length >= 1) {
        const correctExcerpt =
          sentence.length > 110 ? sentence.slice(0, 107) + '...' : sentence;
        const altA =
          otherSentences[0].length > 110
            ? otherSentences[0].slice(0, 107) + '...'
            : otherSentences[0];
        const options = [
          correctExcerpt,
          'This topic is explicitly marked as excluded in the source notes.',
          altA !== correctExcerpt
            ? `Unrelated claim: ${altA}`
            : 'No supporting evidence exists in the extracted text.',
          'The source document contains no mention of this subject.',
        ];
        const shift = i % 4;
        const ordered = [...options.slice(shift), ...options.slice(0, shift)];
        questions.push({
          id: `q_${questions.length + 1}`,
          prompt: `Which statement accurately reflects the source text for "${title}"?`,
          options: ordered,
          correctIndex: ordered.indexOf(correctExcerpt),
          explanation: `Directly stated in source: "${sentence}"`,
          sourceExcerpt: sentence,
        });
      }
    }

    return questions;
  }
}

export function gradeQuizSubmission(
  questions: QuizQuestion[],
  selectedIndices: number[]
): {
  score: number;
  totalQuestions: number;
  percentage: number;
  answers: QuizAnswerEntry[];
} {
  const answers: QuizAnswerEntry[] = questions.map((q, index) => {
    const selectedIndex =
      typeof selectedIndices[index] === 'number' ? selectedIndices[index] : -1;
    const isCorrect = selectedIndex === q.correctIndex;
    return {
      questionId: q.id,
      selectedIndex,
      correctIndex: q.correctIndex,
      isCorrect,
    };
  });

  const score = answers.filter((a) => a.isCorrect).length;
  const totalQuestions = questions.length;
  const percentage =
    totalQuestions > 0 ? Math.round((score / totalQuestions) * 100) : 0;

  return {
    score,
    totalQuestions,
    percentage,
    answers,
  };
}
