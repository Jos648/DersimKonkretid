import type { GeneratedLesson, PlaylistItem, QuizQuestion } from '../types/domain';

export const LIQUID_GLASS_BACKDROP =
  '/src/assets/images/liquid_glass_backdrop_1797359803942.jpg';

export const STARTER_ARTICLE_TEXT = `Active Recall and Spaced Commute Listening

Active recall is a study technique in which learners actively retrieve concepts from memory instead of passively rereading highlighted text. Cognitive psychology experiments demonstrate that retrieval practice strengthens neural retrieval pathways and exposes knowledge gaps immediately.

For example, listening to a five-minute structured audio briefing during a morning train ride and then answering three multiple-choice questions improves retention significantly compared to reading notes once at night. Spaced repetition pairs naturally with commute listening because reviewing material at intervals of one day, three days, and seven days interrupts the forgetting curve.

It is important to note that audio speed affects comprehension differently by topic density. Introductory summaries are easy to follow at 1.25x or 1.5x playback speed, while dense technical definitions or unfamiliar vocabulary should be reviewed at 0.75x or 1x speed. Always edit extracted notes to remove stray headers or page numbers before generating a study playlist.`;

export const STARTER_LESSONS: GeneratedLesson[] = [
  {
    id: 'starter_active_recall',
    ownerId: 'guest',
    sourceFileId: '',
    title: 'Active Recall & Spaced Commutes',
    sourceText: STARTER_ARTICLE_TEXT,
    lengthLevel: 2,
    difficulty: 'medium',
    formats: ['simple_explanation', 'bullet_points', 'examples', 'qa', 'important_notes'],
    simpleExplanation:
      'Active recall is a study technique in which learners actively retrieve concepts from memory instead of passively rereading highlighted text. Cognitive psychology experiments demonstrate that retrieval practice strengthens neural retrieval pathways and exposes knowledge gaps immediately. Spaced repetition pairs naturally with commute listening because reviewing material at intervals of one day, three days, and seven days interrupts the forgetting curve.',
    bulletPoints: [
      'Active recall focuses on retrieving concepts from memory rather than passive rereading.',
      'Retrieval practice strengthens recall pathways and immediately surfaces weak spots.',
      'Spaced intervals of 1, 3, and 7 days slow down forgetting during busy schedules.',
      'Playback speeds of 1.25x–1.5x fit summaries, while 0.75x–1x fits dense technical terms.',
    ],
    examples: [
      'Listening to a five-minute audio briefing on a morning train and answering three MCQs improves retention over passive night reading.',
    ],
    qaPairs: [
      {
        question: 'What is active recall according to the source text?',
        answer:
          'Active recall is a study technique in which learners actively retrieve concepts from memory instead of passively rereading highlighted text.',
      },
      {
        question: 'Why does spaced repetition pair well with commute listening?',
        answer:
          'Reviewing material at intervals of one day, three days, and seven days interrupts the forgetting curve.',
      },
    ],
    importantNotes: [
      'Audio speed affects comprehension differently depending on topic density.',
      'Clean up stray page numbers or OCR artifacts before generating your final study playlist.',
    ],
    narrationScript:
      'Active Recall and Spaced Commutes. Medium level audio briefing. Core overview. Active recall is a study technique in which learners actively retrieve concepts from memory instead of passively rereading highlighted text. Retrieval practice strengthens neural pathways and exposes gaps immediately. Key takeaways. Point 1: Retrieve concepts from memory rather than rereading. Point 2: Review material at intervals of one, three, and seven days. Important notes. Use 1.25x or 1.5x for familiar overviews, and 0.75x or 1x for dense definitions.',
    estimatedMinutes: 1.5,
    wordCount: 158,
    isSaved: true,
    coverImage: '/src/assets/images/briefing_cover_urban_1797359804464.jpg',
    createdAt: '2026-12-15T08:00:00.000Z',
    updatedAt: '2026-12-15T08:00:00.000Z',
  },
  {
    id: 'starter_transit_acoustics',
    ownerId: 'guest',
    sourceFileId: '',
    title: 'Acoustic Clarity in Transit Spaces',
    sourceText:
      'Modern commuter trains use layered laminated glass and perforated ceiling panels to attenuate low-frequency rail rumble between 80 Hz and 250 Hz. For example, double-glazed acoustic windows reduce cabin decibel levels by up to 9 dB during tunnel transit. When listening to spoken study briefings in transit, speech clarity depends primarily on consonant intelligibility between 2 kHz and 4 kHz. Keep volume below 75 dB to protect hearing during extended daily commutes.',
    lengthLevel: 1,
    difficulty: 'easy',
    formats: ['simple_explanation', 'bullet_points', 'examples', 'important_notes'],
    simpleExplanation:
      'Modern commuter trains use layered laminated glass and perforated ceiling panels to reduce low-frequency rail noise between 80 Hz and 250 Hz. Speech clarity for spoken briefings relies mainly on consonant frequencies between 2 kHz and 4 kHz.',
    bulletPoints: [
      'Laminated glass and perforated panels absorb 80–250 Hz rail noise.',
      'Double-glazed windows lower cabin noise by up to 9 dB in tunnels.',
      'Consonant clarity in spoken audio lives between 2 kHz and 4 kHz.',
    ],
    examples: [
      'Double-glazed acoustic windows reduce cabin decibel levels by up to 9 dB during tunnel transit.',
    ],
    qaPairs: [],
    importantNotes: [
      'Keep listening volume below 75 dB to protect hearing on daily commutes.',
    ],
    narrationScript:
      'Acoustic Clarity in Transit Spaces. Easy level audio briefing. Modern commuter trains use layered laminated glass and perforated ceiling panels to reduce low-frequency rail noise. Double-glazed acoustic windows cut cabin sound by up to 9 decibels in tunnels. Remember to keep spoken briefing volume below 75 decibels during long commutes.',
    estimatedMinutes: 0.9,
    wordCount: 82,
    isSaved: true,
    coverImage: '/src/assets/images/briefing_cover_study_1797359803875.jpg',
    createdAt: '2026-12-15T07:30:00.000Z',
    updatedAt: '2026-12-15T07:30:00.000Z',
  },
];

export const STARTER_PLAYLIST: PlaylistItem[] = STARTER_LESSONS.map((lesson) => ({
  id: `pl_${lesson.id}`,
  kind: 'lesson_tts',
  title: lesson.title,
  subtitle: `${lesson.difficulty.replace('_', ' ')} · ${lesson.wordCount} words`,
  durationLabel: `${lesson.estimatedMinutes} min`,
  estimatedMinutes: lesson.estimatedMinutes,
  lessonId: lesson.id,
  narrationScript: lesson.narrationScript,
  coverImage: lesson.coverImage,
  languageCode: 'en-US',
}));

export const STARTER_QUIZ_QUESTIONS: QuizQuestion[] = [
  {
    id: 'starter_q1',
    prompt:
      'According to the briefing, what does active recall ask learners to do instead of rereading?',
    options: [
      'Actively retrieve concepts from memory',
      'Highlight every sentence in bright ink',
      'Listen only at 2.0x speed while sleeping',
      'Skip reviewing notes after day one',
    ],
    correctIndex: 0,
    explanation:
      'Active recall relies on retrieving concepts from memory to strengthen recall pathways.',
    sourceExcerpt: STARTER_LESSONS[0].bulletPoints[0],
  },
  {
    id: 'starter_q2',
    prompt:
      'Which playback speeds are best suited for dense technical definitions?',
    options: [
      '0.75x or 1x speed',
      '1.5x or faster only',
      'Muted visual captions only',
      'Randomly shifting speeds per word',
    ],
    correctIndex: 0,
    explanation:
      'Dense technical definitions benefit from 0.75x or 1x speed so listeners can process unfamiliar terms.',
    sourceExcerpt: STARTER_LESSONS[0].bulletPoints[3],
  },
  {
    id: 'starter_q3',
    prompt:
      'Which review interval pattern is noted for interrupting the forgetting curve?',
    options: [
      '1 day, 3 days, and 7 days',
      'Once every 6 months',
      'Every 10 minutes continuously',
      'Only 5 minutes before an exam',
    ],
    correctIndex: 0,
    explanation:
      'Spaced repetition reviews material at intervals of one day, three days, and seven days.',
    sourceExcerpt: STARTER_LESSONS[0].bulletPoints[2],
  },
];
