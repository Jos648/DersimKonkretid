import React, { useState } from 'react';
import {
  BookOpen,
  FileText,
  Moon,
  Play,
  Sun,
  Trash2,
  UserCheck,
  Volume2,
} from 'lucide-react';
import type {
  AudioPlaybackSpeed,
  AudioRecordingRecord,
  DifficultyLevel,
  GeneratedLesson,
  LessonLength,
  UploadedDocumentRecord,
  UserProfileRecord,
} from '../types/domain';

interface LibraryWorkspaceProps {
  lessons: GeneratedLesson[];
  documents: UploadedDocumentRecord[];
  audioRecordings: AudioRecordingRecord[];
  profile: UserProfileRecord;
  isDarkMode: boolean;
  onToggleDarkMode: () => void;
  onLoadLesson: (lesson: GeneratedLesson) => void;
  onRenameLesson: (id: string, newTitle: string) => Promise<void>;
  onDeleteLesson: (id: string) => Promise<void>;
  onLoadDocumentToEditor: (doc: UploadedDocumentRecord) => void;
  onDeleteDocument: (id: string) => Promise<void>;
  onPlayAudioRecord: (rec: AudioRecordingRecord) => void;
  onDeleteAudioRecord: (id: string) => Promise<void>;
  onUpdateProfile: (patch: Partial<UserProfileRecord>) => Promise<void>;
}

export function LibraryWorkspace({
  lessons,
  documents,
  audioRecordings,
  profile,
  isDarkMode,
  onToggleDarkMode,
  onLoadLesson,
  onRenameLesson,
  onDeleteLesson,
  onLoadDocumentToEditor,
  onDeleteDocument,
  onPlayAudioRecord,
  onDeleteAudioRecord,
  onUpdateProfile,
}: LibraryWorkspaceProps) {
  const [editingLessonId, setEditingLessonId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [displayName, setDisplayName] = useState(profile.displayName);
  const [preferredLang, setPreferredLang] = useState(profile.preferredLang);
  const [preferredSpeed, setPreferredSpeed] = useState<AudioPlaybackSpeed>(
    profile.preferredSpeed
  );
  const [defaultLength, setDefaultLength] = useState<LessonLength>(
    profile.defaultLength
  );
  const [defaultDifficulty, setDefaultDifficulty] = useState<DifficultyLevel>(
    profile.defaultDifficulty
  );
  const [profileStatus, setProfileStatus] = useState('');

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    setProfileStatus('');
    await onUpdateProfile({
      displayName: displayName.trim() || profile.displayName,
      preferredLang,
      preferredSpeed,
      defaultLength,
      defaultDifficulty,
    });
    setProfileStatus('Saved default profile & audio preferences.');
  }

  return (
    <section className="space-y-6" aria-labelledby="library-heading">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1
            id="library-heading"
            className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white"
          >
            Saved Library & Study Settings
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
            Manage saved lessons, extracted OCR/PDF documents, audio recordings, and default briefing rules.
          </p>
        </div>

        <button
          type="button"
          onClick={onToggleDarkMode}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl liquid-glass-subtle text-xs font-medium text-slate-800 dark:text-slate-100 cursor-pointer min-h-[40px] self-start sm:self-auto"
        >
          {isDarkMode ? (
            <>
              <Sun className="w-4 h-4 text-amber-400" aria-hidden="true" />
              <span>Daylight Glass Mode</span>
            </>
          ) : (
            <>
              <Moon className="w-4 h-4 text-sky-700" aria-hidden="true" />
              <span>Evening Glass Mode</span>
            </>
          )}
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left 8 columns: Saved Lessons, Documents, Audio Recordings */}
        <div className="lg:col-span-8 space-y-6">
          {/* Saved Lessons */}
          <div className="liquid-glass rounded-3xl p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-sky-600 dark:text-sky-400" aria-hidden="true" />
                <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                  Saved Lessons ({lessons.length})
                </h2>
              </div>
            </div>

            {lessons.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                No saved lessons yet. Prepare a briefing and save it to access it here.
              </p>
            ) : (
              <ul className="space-y-2.5">
                {lessons.map((item) => (
                  <li
                    key={item.id}
                    className="p-3.5 rounded-2xl bg-white/75 dark:bg-slate-800/65 border border-slate-200/80 dark:border-slate-700/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="min-w-0 flex-1">
                      {editingLessonId === item.id ? (
                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            value={renameValue}
                            onChange={(e) => setRenameValue(e.target.value)}
                            aria-label="Rename lesson title"
                            className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 text-xs flex-1"
                          />
                          <button
                            type="button"
                            onClick={async () => {
                              if (renameValue.trim()) {
                                await onRenameLesson(item.id, renameValue.trim());
                              }
                              setEditingLessonId(null);
                            }}
                            className="px-3 py-1.5 rounded-lg bg-sky-700 text-white text-xs font-medium cursor-pointer"
                          >
                            Save
                          </button>
                        </div>
                      ) : (
                        <>
                          <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                            {item.title}
                          </div>
                          <div className="text-xs text-slate-500 dark:text-slate-400">
                            Length {item.lengthLevel} ·{' '}
                            <span className="capitalize">
                              {item.difficulty.replace('_', ' ')}
                            </span>{' '}
                            · <span className="font-mono">{item.estimatedMinutes} min</span>
                          </div>
                        </>
                      )}
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => onLoadLesson(item)}
                        className="px-3 py-1.5 rounded-xl bg-sky-700 hover:bg-sky-800 text-white text-xs font-medium cursor-pointer min-h-[36px]"
                      >
                        Open
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingLessonId(item.id);
                          setRenameValue(item.title);
                        }}
                        className="px-3 py-1.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer min-h-[36px]"
                      >
                        Rename
                      </button>
                      <button
                        type="button"
                        onClick={() => void onDeleteLesson(item.id)}
                        aria-label={`Delete lesson '${item.title}'`}
                        className="p-2 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer min-h-[36px] min-w-[36px] flex items-center justify-center"
                      >
                        <Trash2 className="w-4 h-4" aria-hidden="true" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Uploaded Documents */}
          <div className="liquid-glass rounded-3xl p-5 sm:p-6 space-y-4">
            <div className="flex items-center gap-2">
              <FileText className="w-4 h-4 text-sky-600 dark:text-sky-400" aria-hidden="true" />
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Extracted Documents ({documents.length})
              </h2>
            </div>

            {documents.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Save extracted OCR images, PDFs, or pasted notes from Capture to keep them here.
              </p>
            ) : (
              <ul className="space-y-2.5">
                {documents.map((docItem) => (
                  <li
                    key={docItem.id}
                    className="p-3.5 rounded-2xl bg-white/75 dark:bg-slate-800/65 border border-slate-200/80 dark:border-slate-700/80 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                        {docItem.fileName}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        {docItem.sourceType.toUpperCase()} · {docItem.pageCount} page(s) ·{' '}
                        <span className="font-mono">
                          {docItem.extractedText.length} chars
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => onLoadDocumentToEditor(docItem)}
                        className="px-3 py-1.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-800 dark:text-slate-100 cursor-pointer min-h-[36px]"
                      >
                        Load Text
                      </button>
                      <button
                        type="button"
                        onClick={() => void onDeleteDocument(docItem.id)}
                        aria-label={`Delete document '${docItem.fileName}'`}
                        className="p-2 text-slate-400 hover:text-rose-600 cursor-pointer min-h-[36px] min-w-[36px] flex items-center justify-center"
                      >
                        <Trash2 className="w-4 h-4" aria-hidden="true" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Audio Recordings */}
          <div className="liquid-glass rounded-3xl p-5 sm:p-6 space-y-4">
            <div className="flex items-center gap-2">
              <Volume2 className="w-4 h-4 text-sky-600 dark:text-sky-400" aria-hidden="true" />
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Audio Recordings & MP3s ({audioRecordings.length})
              </h2>
            </div>

            {audioRecordings.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Record a microphone voice note or upload an MP3 in Briefings to store it here.
              </p>
            ) : (
              <ul className="space-y-2.5">
                {audioRecordings.map((rec) => (
                  <li
                    key={rec.id}
                    className="p-3.5 rounded-2xl bg-white/75 dark:bg-slate-800/65 border border-slate-200/80 dark:border-slate-700/80 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                        {rec.title}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                        {rec.sourceType} · {rec.durationSec}s · {rec.playbackSpeed}x
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => onPlayAudioRecord(rec)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-sky-700 hover:bg-sky-800 text-white text-xs font-medium cursor-pointer min-h-[36px]"
                      >
                        <Play className="w-3 h-3" aria-hidden="true" />
                        <span>Play</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void onDeleteAudioRecord(rec.id)}
                        aria-label={`Delete audio '${rec.title}'`}
                        className="p-2 text-slate-400 hover:text-rose-600 cursor-pointer min-h-[36px] min-w-[36px] flex items-center justify-center"
                      >
                        <Trash2 className="w-4 h-4" aria-hidden="true" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        {/* Right 4 columns: Profile & Default Lesson Settings */}
        <div className="lg:col-span-4">
          <form
            onSubmit={handleSaveProfile}
            className="liquid-glass rounded-3xl p-5 sm:p-6 space-y-4"
          >
            <div className="flex items-center gap-2">
              <UserCheck className="w-4 h-4 text-sky-600 dark:text-sky-400" aria-hidden="true" />
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Profile & Defaults
              </h2>
            </div>

            <div>
              <label
                htmlFor="profile-name-input"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Display Name
              </label>
              <input
                id="profile-name-input"
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                maxLength={120}
                className="w-full px-3 py-2 rounded-xl bg-white/85 dark:bg-slate-900/75 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>

            <div>
              <label
                htmlFor="profile-lang-select"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Default Speech Language
              </label>
              <select
                id="profile-lang-select"
                value={preferredLang}
                onChange={(e) =>
                  setPreferredLang(
                    e.target.value as 'en-US' | 'az-AZ' | 'tr-TR' | 'auto'
                  )
                }
                className="w-full px-3 py-2 rounded-xl bg-white/85 dark:bg-slate-900/75 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100"
              >
                <option value="en-US">English (en-US)</option>
                <option value="az-AZ">Azerbaijani (az-AZ)</option>
                <option value="tr-TR">Turkish (tr-TR)</option>
                <option value="auto">Auto</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="profile-speed-select"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Default Audio Speed
              </label>
              <select
                id="profile-speed-select"
                value={preferredSpeed}
                onChange={(e) =>
                  setPreferredSpeed(Number(e.target.value) as AudioPlaybackSpeed)
                }
                className="w-full px-3 py-2 rounded-xl bg-white/85 dark:bg-slate-900/75 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100"
              >
                <option value={0.75}>0.75x</option>
                <option value={1}>1x</option>
                <option value={1.25}>1.25x</option>
                <option value={1.5}>1.5x</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="profile-length-select"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Default Lesson Length
              </label>
              <select
                id="profile-length-select"
                value={defaultLength}
                onChange={(e) =>
                  setDefaultLength(Number(e.target.value) as LessonLength)
                }
                className="w-full px-3 py-2 rounded-xl bg-white/85 dark:bg-slate-900/75 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100"
              >
                <option value={1}>Length 1: Short</option>
                <option value={2}>Length 2: Normal</option>
                <option value={3}>Length 3: Detailed</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="profile-difficulty-select"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Default Difficulty
              </label>
              <select
                id="profile-difficulty-select"
                value={defaultDifficulty}
                onChange={(e) =>
                  setDefaultDifficulty(e.target.value as DifficultyLevel)
                }
                className="w-full px-3 py-2 rounded-xl bg-white/85 dark:bg-slate-900/75 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100"
              >
                <option value="very_easy">Very Easy</option>
                <option value="easy">Easy</option>
                <option value="medium">Medium</option>
                <option value="advanced">Advanced</option>
              </select>
            </div>

            {profileStatus && (
              <p className="text-xs font-medium text-sky-700 dark:text-sky-300">
                {profileStatus}
              </p>
            )}

            <button
              type="submit"
              className="w-full py-2.5 px-4 rounded-xl bg-sky-700 hover:bg-sky-800 text-white text-xs font-semibold cursor-pointer min-h-[44px]"
            >
              Save Default Preferences
            </button>
          </form>
        </div>
      </div>
    </section>
  );
}
