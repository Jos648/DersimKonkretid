import test from 'node:test';
import assert from 'node:assert/strict';
import {
  RuleBasedLessonGeneratorService,
  RuleBasedQuizGeneratorService,
  gradeQuizSubmission,
  extractKeywords,
  splitIntoSentences,
} from './lessonGenerator';

const SAMPLE_TEXT = `
Active recall is a learning method where students retrieve information from memory rather than passively rereading notes.
Spaced repetition works alongside active recall by reviewing material at increasing intervals over several days.
For example, a commuter might review flashcards for ten minutes on Monday, again on Wednesday, and once more the following week.
Research shows that testing yourself improves long-term retention by up to 50 percent compared to highlighting alone.
It is important to note that short focused study sessions prevent cognitive overload during busy commutes.
`;

test('splitIntoSentences extracts clean sentences from prose', () => {
  const sentences = splitIntoSentences(SAMPLE_TEXT);
  assert.equal(sentences.length, 5);
  assert.ok(sentences[0].startsWith('Active recall'));
});

test('extractKeywords ignores stop words and ranks frequent domain terms', () => {
  const keywords = extractKeywords(SAMPLE_TEXT, 8);
  assert.ok(keywords.includes('recall'));
  assert.ok(!keywords.includes('the'));
});

test('RuleBasedLessonGeneratorService scales output across Short, Normal, and Detailed lengths', async () => {
  const generator = new RuleBasedLessonGeneratorService();

  const shortLesson = await generator.generateLesson(SAMPLE_TEXT, {
    title: 'Memory Techniques',
    lengthLevel: 1,
    difficulty: 'very_easy',
    formats: ['simple_explanation', 'bullet_points', 'examples', 'qa', 'important_notes'],
  });

  const detailedLesson = await generator.generateLesson(SAMPLE_TEXT, {
    title: 'Memory Techniques',
    lengthLevel: 3,
    difficulty: 'advanced',
    formats: ['simple_explanation', 'bullet_points', 'examples', 'qa', 'important_notes'],
  });

  assert.equal(shortLesson.title, 'Memory Techniques');
  assert.ok(shortLesson.bulletPoints.length <= 4);
  assert.ok(detailedLesson.bulletPoints.length >= shortLesson.bulletPoints.length);
  assert.ok(detailedLesson.wordCount >= shortLesson.wordCount);
  assert.ok(shortLesson.narrationScript.includes('Memory Techniques'));
  assert.ok(shortLesson.examples.some((e) => e.toLowerCase().includes('for example')));
  assert.ok(shortLesson.importantNotes.some((n) => n.toLowerCase().includes('important')));
});

test('RuleBasedLessonGeneratorService rejects empty or tiny input honestly', async () => {
  const generator = new RuleBasedLessonGeneratorService();
  await assert.rejects(() =>
    generator.generateLesson('too short', {
      lengthLevel: 1,
      difficulty: 'easy',
      formats: ['simple_explanation'],
    })
  );
});

test('RuleBasedQuizGeneratorService builds grounded MCQs and grades accurately', async () => {
  const quizGen = new RuleBasedQuizGeneratorService();
  const questions = await quizGen.generateQuizFromText(SAMPLE_TEXT, 'Memory Techniques', 4);
  assert.ok(questions.length >= 2);
  for (const q of questions) {
    assert.equal(q.options.length, 4);
    assert.ok(q.correctIndex >= 0 && q.correctIndex < 4);
    assert.ok(q.explanation.length > 0);
  }

  const perfectSelection = questions.map((q) => q.correctIndex);
  const perfectGrade = gradeQuizSubmission(questions, perfectSelection);
  assert.equal(perfectGrade.score, questions.length);
  assert.equal(perfectGrade.percentage, 100);

  const zeroSelection = questions.map((q) => (q.correctIndex + 1) % 4);
  const zeroGrade = gradeQuizSubmission(questions, zeroSelection);
  assert.equal(zeroGrade.score, 0);
  assert.equal(zeroGrade.percentage, 0);
});
