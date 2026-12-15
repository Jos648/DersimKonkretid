# Lumina Audio Teacher — Commute Audio-Briefing & Study Studio

An AI-free, modular React + TypeScript + Node.js/Express application backed by Firebase Authentication, Cloud Firestore, and Firebase Storage.

## Features (AI-Free v1)
- **Image, Camera & PDF Extraction**:
  - Multi-image upload and camera capture with **Tesseract.js** OCR (`eng`, `aze`, `tur`, `eng+aze`).
  - Image quality checks (resolution, brightness, contrast, OCR confidence) and editable text preview.
  - Multi-page **PDF.js** text extraction with per-page filtering and scanned-page detection.
- **Rule-Based Lesson Generator** (`ILessonGeneratorService`):
  - Configurable length (`Length 1: Short`, `Length 2: Normal`, `Length 3: Detailed`).
  - Difficulty presets (`Very Easy`, `Easy`, `Medium`, `Advanced`).
  - Five structured formats (`Simple Explanation`, `Bullet Points`, `Examples`, `Question & Answer`, `Important Notes`) derived strictly from your source text.
- **Commute Audio Playlist & Recorder**:
  - Device-native **Web SpeechSynthesis** and **Android native TTS** bridge (`window.AndroidTTS`) with Azerbaijani (`az-AZ`) voice detection.
  - Playback speed controls (`0.75x`, `1x`, `1.25x`, `1.5x`) for both TTS narration and uploaded/recorded audio.
  - Microphone recording (`MediaRecorder`) and MP3/WAV/M4A/WebM upload & playback.
- **Rule-Based & Manual Quiz System**:
  - Automatic cloze & comprehension MCQs generated from source sentences, plus manual question authoring, answer checking, score calculation, and progress tracking.
- **Firebase & Backend Persistence**:
  - Google Sign-In via Firebase Authentication (`signInWithPopup`) with Cloud Firestore CRUD (`users`, `uploadedFiles`, `lessons`, `audioRecordings`, `quizzes`, `quizResults`, `learningProgress`) and `firestore.rules`.
  - Express `/api/*` endpoints with `multer` upload validation (25 MB limit, MIME allowlist, path confinement) and Firebase ID token verification via Google JWKS (`jose`).

## Running Locally
1. Install dependencies:
   ```bash
   npm install
   ```
2. Start the full-stack development server (port 3000):
   ```bash
   npm run dev
   ```
3. Run unit and API tests:
   ```bash
   npx --yes tsx --test src/services/lessonGenerator.test.ts
   npx --yes tsx --test server/routes.test.ts
   npx --yes tsx --test firestore.rules.test.ts
   ```
4. Lint and build for production:
   ```bash
   npm run lint
   npx eslint firestore.rules
   npm run build
   NODE_ENV=production npm start
   ```

## Architecture & Swapping Future AI Services
All core engines implement TypeScript service interfaces in `src/types/domain.ts` (`IOcrService`, `IPdfService`, `ILessonGeneratorService`, `IQuizGeneratorService`). Future AI-powered implementations can replace `RuleBasedLessonGeneratorService` or `TesseractOcrService` without altering UI components or database models.
