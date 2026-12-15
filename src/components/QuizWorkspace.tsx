import React, { useState } from 'react';
import { CheckCircle2, PlusCircle, RotateCcw, XCircle } from 'lucide-react';
import { gradeQuizSubmission } from '../services/lessonGenerator';
import type {
  GeneratedLesson,
  LearningProgressRecord,
  QuizQuestion,
  QuizResultRecord,
} from '../types/domain';

interface QuizWorkspaceProps {
  activeLesson: GeneratedLesson | null;
  quizTitle: string;
  questions: QuizQuestion[];
  quizResults: QuizResultRecord[];
  progress: LearningProgressRecord;
  onGenerateFromLesson: () => Promise<void>;
  onAddManualQuestion: (question: QuizQuestion) => void;
  onSubmitQuizResult: (result: {
    quizId: string;
    lessonId?: string;
    lessonTitle: string;
    score: number;
    totalQuestions: number;
    percentage: number;
    answers: Array<{
      questionId: string;
      selectedIndex: number;
      correctIndex: number;
      isCorrect: boolean;
    }>;
  }) => Promise<void>;
}

export function QuizWorkspace({
  activeLesson,
  quizTitle,
  questions,
  quizResults,
  progress,
  onGenerateFromLesson,
  onAddManualQuestion,
  onSubmitQuizResult,
}: QuizWorkspaceProps) {
  const [selectedAnswers, setSelectedAnswers] = useState<Record<number, number>>({});
  const [submittedResult, setSubmittedResult] = useState<{
    score: number;
    totalQuestions: number;
    percentage: number;
    answers: Array<{
      questionId: string;
      selectedIndex: number;
      correctIndex: number;
      isCorrect: boolean;
    }>;
  } | null>(null);
  const [generating, setGenerating] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  // Manual question builder state
  const [showBuilder, setShowBuilder] = useState(false);
  const [manualPrompt, setManualPrompt] = useState('');
  const [optA, setOptA] = useState('');
  const [optB, setOptB] = useState('');
  const [optC, setOptC] = useState('');
  const [optD, setOptD] = useState('');
  const [correctIdx, setCorrectIdx] = useState<number>(0);
  const [manualExplanation, setManualExplanation] = useState('');

  async function handleGenerate() {
    setError('');
    setGenerating(true);
    try {
      await onGenerateFromLesson();
      setSelectedAnswers({});
      setSubmittedResult(null);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to generate quiz questions.'
      );
    } finally {
      setGenerating(false);
    }
  }

  async function handleSubmit() {
    if (questions.length === 0) return;
    setError('');
    const indices = questions.map((_, i) =>
      typeof selectedAnswers[i] === 'number' ? selectedAnswers[i] : -1
    );
    if (indices.some((idx) => idx < 0)) {
      setError('Please answer every question before submitting your quiz.');
      return;
    }

    setSubmitting(true);
    try {
      const graded = gradeQuizSubmission(questions, indices);
      setSubmittedResult(graded);
      await onSubmitQuizResult({
        quizId: `quiz_${activeLesson?.id || 'custom'}`,
        lessonId: activeLesson?.id || '',
        lessonTitle: quizTitle || activeLesson?.title || 'Study Quiz',
        ...graded,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save quiz score.');
    } finally {
      setSubmitting(false);
    }
  }

  function handleSaveManualQuestion(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    const options = [optA.trim(), optB.trim(), optC.trim(), optD.trim()];
    if (!manualPrompt.trim() || options.some((o) => !o)) {
      setError('Fill in the question prompt and all four answer choices.');
      return;
    }
    onAddManualQuestion({
      id: `manual_${Date.now()}`,
      prompt: manualPrompt.trim(),
      options,
      correctIndex: correctIdx,
      explanation:
        manualExplanation.trim() ||
        `Correct option: ${options[correctIdx]}`,
    });
    setManualPrompt('');
    setOptA('');
    setOptB('');
    setOptC('');
    setOptD('');
    setManualExplanation('');
    setShowBuilder(false);
    setSubmittedResult(null);
  }

  return (
    <section className="space-y-6" aria-labelledby="quiz-heading">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1
            id="quiz-heading"
            className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white"
          >
            Knowledge Check & Learning Progress
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
            Test recall with rule-based questions extracted from your study text or add your own custom questions.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void handleGenerate()}
            disabled={generating || !activeLesson}
            className="px-4 py-2.5 rounded-xl bg-sky-700 hover:bg-sky-800 disabled:opacity-50 text-white text-xs font-semibold cursor-pointer min-h-[40px]"
          >
            {generating ? 'Building Quiz...' : 'Generate from Active Lesson'}
          </button>
          <button
            type="button"
            onClick={() => setShowBuilder((v) => !v)}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl liquid-glass-subtle text-xs font-medium text-slate-800 dark:text-slate-100 cursor-pointer min-h-[40px]"
          >
            <PlusCircle className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{showBuilder ? 'Close Question Form' : 'Add Custom Question'}</span>
          </button>
        </div>
      </div>

      {/* Progress Strip */}
      <div className="liquid-glass rounded-3xl p-5 grid grid-cols-2 sm:grid-cols-4 gap-4">
        <div>
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Lessons Generated
          </div>
          <div className="mt-1 text-2xl font-bold font-mono text-slate-900 dark:text-white">
            {progress.lessonsGenerated}
          </div>
        </div>
        <div>
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Audio Minutes
          </div>
          <div className="mt-1 text-2xl font-bold font-mono text-slate-900 dark:text-white">
            {progress.audioMinutesListened.toFixed(1)}
          </div>
        </div>
        <div>
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Quizzes Completed
          </div>
          <div className="mt-1 text-2xl font-bold font-mono text-slate-900 dark:text-white">
            {progress.quizzesCompleted}
          </div>
        </div>
        <div>
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Average Score
          </div>
          <div className="mt-1 text-2xl font-bold font-mono text-sky-700 dark:text-sky-300">
            {progress.averageQuizScore.toFixed(0)}%
          </div>
        </div>
      </div>

      {showBuilder && (
        <form
          onSubmit={handleSaveManualQuestion}
          className="liquid-glass rounded-3xl p-5 sm:p-6 space-y-4"
        >
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
            Add Multiple-Choice Question
          </h2>
          <div>
            <label
              htmlFor="manual-q-prompt"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
            >
              Question Prompt
            </label>
            <input
              id="manual-q-prompt"
              type="text"
              value={manualPrompt}
              onChange={(e) => setManualPrompt(e.target.value)}
              placeholder="Enter question..."
              className="w-full px-3.5 py-2.5 rounded-xl bg-white/85 dark:bg-slate-900/75 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {[
              { label: 'Option A', val: optA, set: setOptA },
              { label: 'Option B', val: optB, set: setOptB },
              { label: 'Option C', val: optC, set: setOptC },
              { label: 'Option D', val: optD, set: setOptD },
            ].map((item, idx) => (
              <div key={item.label}>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  {item.label}
                </label>
                <input
                  type="text"
                  value={item.val}
                  onChange={(e) => item.set(e.target.value)}
                  placeholder={`Enter ${item.label}`}
                  className="w-full px-3 py-2 rounded-xl bg-white/85 dark:bg-slate-900/75 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>
            ))}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="manual-correct-select"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Correct Answer
              </label>
              <select
                id="manual-correct-select"
                value={correctIdx}
                onChange={(e) => setCorrectIdx(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-xl bg-white/85 dark:bg-slate-900/75 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100"
              >
                <option value={0}>Option A</option>
                <option value={1}>Option B</option>
                <option value={2}>Option C</option>
                <option value={3}>Option D</option>
              </select>
            </div>
            <div>
              <label
                htmlFor="manual-explanation-input"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Explanation (Optional)
              </label>
              <input
                id="manual-explanation-input"
                type="text"
                value={manualExplanation}
                onChange={(e) => setManualExplanation(e.target.value)}
                placeholder="Why this answer is correct"
                className="w-full px-3 py-2 rounded-xl bg-white/85 dark:bg-slate-900/75 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>
          <div className="flex justify-end">
            <button
              type="submit"
              className="px-5 py-2.5 rounded-xl bg-sky-700 hover:bg-sky-800 text-white text-xs font-semibold cursor-pointer min-h-[40px]"
            >
              Add Question to Quiz
            </button>
          </div>
        </form>
      )}

      {error && (
        <div
          role="alert"
          className="rounded-2xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 p-4 text-xs font-medium text-rose-800 dark:text-rose-200"
        >
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Quiz Questions */}
        <div className="lg:col-span-8 space-y-4">
          <div className="liquid-glass rounded-3xl p-5 sm:p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/70 dark:border-slate-800 pb-3">
              <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                {quizTitle}
              </h2>
              <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
                {questions.length} question(s)
              </span>
            </div>

            {submittedResult && (
              <div className="rounded-2xl bg-sky-50/90 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800 p-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-semibold text-slate-900 dark:text-white">
                    Score: <span className="font-mono">{submittedResult.score}/{submittedResult.totalQuestions}</span> ({submittedResult.percentage}%)
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                    Review each question and its source explanation below.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedAnswers({});
                    setSubmittedResult(null);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-800 dark:text-slate-100 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Retake</span>
                </button>
              </div>
            )}

            <div className="space-y-6">
              {questions.map((q, qIdx) => {
                const answerFeedback = submittedResult?.answers[qIdx];
                return (
                  <fieldset key={q.id} className="space-y-2.5">
                    <legend className="text-sm font-semibold text-slate-900 dark:text-white leading-snug">
                      {qIdx + 1}. {q.prompt}
                    </legend>
                    <div className="space-y-2">
                      {q.options.map((opt, optIdx) => {
                        const isSelected = selectedAnswers[qIdx] === optIdx;
                        const isCorrectOption =
                          submittedResult && optIdx === q.correctIndex;
                        const isWrongSelected =
                          submittedResult &&
                          isSelected &&
                          optIdx !== q.correctIndex;

                        return (
                          <label
                            key={optIdx}
                            className={`flex items-center gap-3 px-4 py-3 rounded-2xl border text-sm cursor-pointer transition-colors min-h-[44px] ${
                              isCorrectOption
                                ? 'bg-emerald-50/90 dark:bg-emerald-950/40 border-emerald-400 text-emerald-950 dark:text-emerald-200'
                                : isWrongSelected
                                ? 'bg-rose-50/90 dark:bg-rose-950/40 border-rose-400 text-rose-950 dark:text-rose-200'
                                : isSelected
                                ? 'bg-sky-50/90 dark:bg-sky-950/40 border-sky-500 text-slate-900 dark:text-white'
                                : 'bg-white/75 dark:bg-slate-800/65 border-slate-200/80 dark:border-slate-700/80 text-slate-800 dark:text-slate-200'
                            }`}
                          >
                            <input
                              type="radio"
                              name={`quiz-q-${q.id}`}
                              checked={isSelected}
                              disabled={Boolean(submittedResult)}
                              onChange={() =>
                                setSelectedAnswers((prev) => ({
                                  ...prev,
                                  [qIdx]: optIdx,
                                }))
                              }
                              className="w-4 h-4 accent-sky-700 shrink-0"
                            />
                            <span className="flex-1">{opt}</span>
                            {isCorrectOption && (
                              <CheckCircle2
                                className="w-4 h-4 text-emerald-600 shrink-0"
                                aria-label="Correct answer"
                              />
                            )}
                            {isWrongSelected && (
                              <XCircle
                                className="w-4 h-4 text-rose-600 shrink-0"
                                aria-label="Incorrect selection"
                              />
                            )}
                          </label>
                        );
                      })}
                    </div>

                    {answerFeedback && (
                      <p className="text-xs text-slate-600 dark:text-slate-300 pt-1">
                        {answerFeedback.isCorrect ? 'Correct — ' : 'Review — '}
                        {q.explanation}
                      </p>
                    )}
                  </fieldset>
                );
              })}
            </div>

            {!submittedResult && questions.length > 0 && (
              <div className="pt-2 flex justify-end">
                <button
                  type="button"
                  onClick={() => void handleSubmit()}
                  disabled={submitting}
                  className="px-6 py-3 rounded-2xl bg-sky-700 hover:bg-sky-800 text-white text-sm font-semibold cursor-pointer min-h-[44px]"
                >
                  {submitting ? 'Checking Answers...' : 'Submit & Check Score'}
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Saved Quiz Results History */}
        <div className="lg:col-span-4">
          <div className="liquid-glass rounded-3xl p-5 sm:p-6 space-y-3">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Saved Quiz Results
            </h2>
            {quizResults.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Complete a quiz to record your scores and progress history.
              </p>
            ) : (
              <ul className="space-y-2.5">
                {quizResults.slice(0, 8).map((res) => (
                  <li
                    key={res.id}
                    className="p-3 rounded-2xl bg-white/75 dark:bg-slate-800/65 border border-slate-200/70 dark:border-slate-700/70 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                        {res.lessonTitle}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                        {res.score}/{res.totalQuestions} correct ·{' '}
                        {new Date(res.completedAt).toLocaleDateString()}
                      </div>
                    </div>
                    <span className="text-sm font-bold font-mono text-sky-700 dark:text-sky-300 shrink-0">
                      {res.percentage}%
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
