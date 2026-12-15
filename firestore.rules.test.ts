import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const rulesText = fs.readFileSync(
  path.resolve(process.cwd(), 'firestore.rules'),
  'utf-8'
);
const blueprintText = fs.readFileSync(
  path.resolve(process.cwd(), 'firebase-blueprint.json'),
  'utf-8'
);

test('firestore.rules covers every collection declared in firebase-blueprint.json', () => {
  const blueprint = JSON.parse(blueprintText);
  const paths = Object.keys(blueprint.firestore);
  assert.ok(paths.length >= 7);

  for (const collectionPath of paths) {
    const matchTarget = `match ${collectionPath}`;
    assert.ok(
      rulesText.includes(matchTarget),
      `Missing match block for ${collectionPath}`
    );
  }
});

test('firestore.rules enforces default deny, verified email, and update validation helpers', () => {
  assert.ok(rulesText.includes("rules_version = '2';"));
  assert.ok(rulesText.includes('allow read, write: if false;'));
  assert.ok(rulesText.includes('request.auth.token.email_verified == true'));
  assert.ok(rulesText.includes('allow list: if false;'));
  assert.ok(rulesText.includes('isValidUserProfile('));
  assert.ok(rulesText.includes('isValidUploadedFile('));
  assert.ok(rulesText.includes('isValidLesson('));
  assert.ok(rulesText.includes('isValidAudioRecording('));
  assert.ok(rulesText.includes('isValidQuiz('));
  assert.ok(rulesText.includes('isValidQuizResult('));
  assert.ok(rulesText.includes('isValidLearningProgress('));
});
