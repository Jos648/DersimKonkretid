import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import express from 'express';
import { createApiRouter } from './routes.ts';

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lumina-api-test-'));
process.env.WORKSPACE_DATA_DIR = tempDir;

function startTestApp(): Promise<{ server: http.Server; baseUrl: string }> {
  const app = express();
  app.use('/api', createApiRouter());
  return new Promise((resolve) => {
    const server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      resolve({ server, baseUrl: `http://127.0.0.1:${port}` });
    });
  });
}

test('API health, lesson generation, quiz grading, and profile/lesson CRUD', async () => {
  const { server, baseUrl } = await startTestApp();
  try {
    // 1. Health endpoint
    const healthRes = await fetch(`${baseUrl}/api/health`);
    assert.equal(healthRes.status, 200);
    const health = await healthRes.json();
    assert.equal(health.ok, true);
    assert.equal(health.mode, 'ai-free-rule-based-v1');

    // 2. Reject invalid short lesson input
    const badLessonRes = await fetch(`${baseUrl}/api/lessons/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sourceText: 'hi', lengthLevel: 1, difficulty: 'easy' }),
    });
    assert.equal(badLessonRes.status, 400);

    // 3. Generate rule-based lesson
    const sampleText =
      'Spaced repetition reviews study material at expanding intervals such as one day, three days, and seven days. For example, commuters can listen to short audio summaries before answering recall questions.';
    const genRes = await fetch(`${baseUrl}/api/lessons/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'API Test Lesson',
        sourceText: sampleText,
        lengthLevel: 2,
        difficulty: 'easy',
        formats: ['simple_explanation', 'bullet_points', 'examples'],
      }),
    });
    assert.equal(genRes.status, 200);
    const generated = await genRes.json();
    assert.equal(generated.title, 'API Test Lesson');
    assert.ok(generated.bulletPoints.length >= 1);

    // 4. Save, patch, list, and delete lesson
    const saveRes = await fetch(`${baseUrl}/api/lessons`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(generated),
    });
    assert.equal(saveRes.status, 201);

    const patchRes = await fetch(
      `${baseUrl}/api/lessons/${encodeURIComponent(generated.id)}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: 'Renamed API Lesson' }),
      }
    );
    assert.equal(patchRes.status, 200);
    const patched = await patchRes.json();
    assert.equal(patched.title, 'Renamed API Lesson');

    // 5. Generate quiz & grade submission
    const quizGenRes = await fetch(`${baseUrl}/api/quizzes/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'API Quiz',
        sourceText: sampleText,
        count: 2,
      }),
    });
    assert.equal(quizGenRes.status, 200);
    const quizData = await quizGenRes.json();
    assert.ok(quizData.questions.length >= 1);

    const gradeRes = await fetch(`${baseUrl}/api/quizzes/api_test_quiz/grade`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        lessonTitle: 'API Quiz',
        questions: quizData.questions,
        selectedIndices: quizData.questions.map((q: { correctIndex: number }) => q.correctIndex),
      }),
    });
    assert.equal(gradeRes.status, 201);
    const graded = await gradeRes.json();
    assert.equal(graded.percentage, 100);

    // 6. Clean up lesson
    const delRes = await fetch(
      `${baseUrl}/api/lessons/${encodeURIComponent(generated.id)}`,
      { method: 'DELETE' }
    );
    assert.equal(delRes.status, 200);

    // 7. Reject malformed Bearer token
    const unauthRes = await fetch(`${baseUrl}/api/lessons`, {
      headers: { Authorization: 'Bearer invalid.jwt.token' },
    });
    assert.equal(unauthRes.status, 401);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
