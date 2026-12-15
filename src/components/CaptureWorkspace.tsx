import React, { useRef, useState } from 'react';
import {
  Camera,
  FileText,
  Image as ImageIcon,
  Save,
  Sparkles,
  Trash2,
  Upload,
  AlertTriangle,
} from 'lucide-react';
import { TesseractOcrService } from '../services/ocrService';
import { PdfJsExtractionService } from '../services/pdfService';
import { uploadFileToBackendOrStorage } from '../services/databaseService';
import { STARTER_ARTICLE_TEXT } from '../data/starterBriefings';
import type {
  DifficultyLevel,
  LessonFormat,
  LessonLength,
  OcrPageResult,
  PdfPageText,
  UploadedDocumentRecord,
} from '../types/domain';

const ocrService = new TesseractOcrService();
const pdfService = new PdfJsExtractionService();

interface CaptureWorkspaceProps {
  title: string;
  sourceText: string;
  sourceFileId: string;
  lengthLevel: LessonLength;
  difficulty: DifficultyLevel;
  formats: LessonFormat[];
  onChangeTitle: (val: string) => void;
  onChangeSourceText: (val: string) => void;
  onChangeSourceFileId: (id: string) => void;
  onChangeLength: (val: LessonLength) => void;
  onChangeDifficulty: (val: DifficultyLevel) => void;
  onToggleFormat: (fmt: LessonFormat) => void;
  onGenerateLesson: () => Promise<void>;
  onSaveDocument: (
    doc: Omit<UploadedDocumentRecord, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
  ) => Promise<UploadedDocumentRecord>;
  isGenerating: boolean;
}

const FORMAT_OPTIONS: Array<{ id: LessonFormat; label: string }> = [
  { id: 'simple_explanation', label: 'Simple explanation' },
  { id: 'bullet_points', label: 'Bullet points' },
  { id: 'examples', label: 'Examples' },
  { id: 'qa', label: 'Question & answer' },
  { id: 'important_notes', label: 'Important notes' },
];

export function CaptureWorkspace({
  title,
  sourceText,
  sourceFileId,
  lengthLevel,
  difficulty,
  formats,
  onChangeTitle,
  onChangeSourceText,
  onChangeSourceFileId,
  onChangeLength,
  onChangeDifficulty,
  onToggleFormat,
  onGenerateLesson,
  onSaveDocument,
  isGenerating,
}: CaptureWorkspaceProps) {
  const imageInputRef = useRef<HTMLInputElement>(null);
  const cameraFileInputRef = useRef<HTMLInputElement>(null);
  const pdfInputRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [ocrLang, setOcrLang] = useState<'eng' | 'aze' | 'tur' | 'eng+aze'>('eng');
  const [extracting, setExtracting] = useState(false);
  const [progressPercent, setProgressPercent] = useState(0);
  const [progressStage, setProgressStage] = useState('');
  const [warnings, setWarnings] = useState<string[]>([]);
  const [errorMessage, setErrorMessage] = useState('');
  const [statusMessage, setStatusMessage] = useState('');
  const [ocrPages, setOcrPages] = useState<OcrPageResult[]>([]);
  const [pdfPages, setPdfPages] = useState<PdfPageText[]>([]);
  const [selectedPageFilter, setSelectedPageFilter] = useState<number | 'all'>('all');
  const [lastFileMeta, setLastFileMeta] = useState<{
    fileName: string;
    mimeType: string;
    fileSize: number;
    sourceType: 'image' | 'pdf' | 'camera';
    pageCount: number;
    qualityScore?: number;
    qualityNotes?: string;
    storagePath?: string;
    downloadUrl?: string;
  } | null>(null);

  const [cameraOpen, setCameraOpen] = useState(false);
  const [savingDoc, setSavingDoc] = useState(false);

  const wordCount = sourceText.trim() ? sourceText.trim().split(/\s+/).length : 0;

  async function processImageFiles(
    files: File[],
    sourceType: 'image' | 'camera'
  ): Promise<void> {
    if (files.length === 0) return;
    setErrorMessage('');
    setStatusMessage('');
    setWarnings([]);
    setPdfPages([]);
    setOcrPages([]);
    setSelectedPageFilter('all');
    setExtracting(true);
    setProgressPercent(5);
    setProgressStage('Inspecting image quality...');

    try {
      const result = await ocrService.extractTextFromImages(files, {
        language: ocrLang,
        onProgress: (pct, stage) => {
          setProgressPercent(pct);
          setProgressStage(stage);
        },
      });

      setOcrPages(result.pages);
      setWarnings(result.warnings);
      onChangeSourceText(result.text);
      if (!title.trim()) {
        onChangeTitle(files[0].name.replace(/\.[^.]+$/, ''));
      }

      let uploadMeta = { storagePath: '', downloadUrl: '' };
      try {
        const uploaded = await uploadFileToBackendOrStorage(
          files[0],
          files[0].name,
          files[0].type || 'image/png',
          sourceType
        );
        uploadMeta = {
          storagePath: uploaded.storagePath,
          downloadUrl: uploaded.downloadUrl,
        };
      } catch {
        // Keep extracted text usable even if remote upload is skipped
      }

      setLastFileMeta({
        fileName: files.length > 1 ? `${files[0].name} (+${files.length - 1})` : files[0].name,
        mimeType: files[0].type || 'image/png',
        fileSize: files.reduce((sum, f) => sum + f.size, 0),
        sourceType,
        pageCount: files.length,
        qualityScore: result.qualityScore,
        qualityNotes: result.qualityNotes,
        ...uploadMeta,
      });

      setStatusMessage(
        `Extracted text from ${files.length} image(s). Review and edit any OCR inaccuracies below.`
      );
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'OCR extraction failed.'
      );
    } finally {
      setExtracting(false);
    }
  }

  async function handlePdfUpload(file: File | undefined) {
    if (!file) return;
    setErrorMessage('');
    setStatusMessage('');
    setWarnings([]);
    setOcrPages([]);
    setPdfPages([]);
    setSelectedPageFilter('all');
    setExtracting(true);
    setProgressPercent(10);
    setProgressStage(`Reading PDF (${file.name})...`);

    try {
      const result = await pdfService.extractTextFromPdf(file, {
        onProgress: (pct) => {
          setProgressPercent(pct);
          setProgressStage(`Extracting PDF pages (${pct}%)...`);
        },
      });

      setPdfPages(result.pages);
      setWarnings(result.warnings);
      onChangeSourceText(result.text);
      if (!title.trim()) {
        onChangeTitle(file.name.replace(/\.pdf$/i, ''));
      }

      let uploadMeta = { storagePath: '', downloadUrl: '' };
      try {
        const uploaded = await uploadFileToBackendOrStorage(
          file,
          file.name,
          'application/pdf',
          'pdf'
        );
        uploadMeta = {
          storagePath: uploaded.storagePath,
          downloadUrl: uploaded.downloadUrl,
        };
      } catch {
        // Safe fallback
      }

      await fetch('/api/pdf/metadata', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fileName: result.fileName,
          pageCount: result.pageCount,
          charCount: result.text.length,
        }),
      }).catch(() => undefined);

      setLastFileMeta({
        fileName: result.fileName,
        mimeType: 'application/pdf',
        fileSize: file.size,
        sourceType: 'pdf',
        pageCount: result.pageCount,
        qualityNotes: `${result.pageCount} PDF page(s) processed`,
        ...uploadMeta,
      });

      setStatusMessage(
        `Extracted ${result.pageCount} PDF page(s). You can inspect pages or edit text before preparing your briefing.`
      );
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'PDF extraction failed.'
      );
    } finally {
      setExtracting(false);
    }
  }

  async function openCameraStream() {
    setErrorMessage('');
    if (!navigator.mediaDevices?.getUserMedia) {
      cameraFileInputRef.current?.click();
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      });
      streamRef.current = stream;
      setCameraOpen(true);
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play();
        }
      }, 60);
    } catch {
      // Fallback to native file camera input if webcam permissions are unavailable
      cameraFileInputRef.current?.click();
    }
  }

  function closeCameraStream() {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setCameraOpen(false);
  }

  async function captureCameraFrame() {
    const video = videoRef.current;
    if (!video) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth || 1280;
    canvas.height = video.videoHeight || 720;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/png')
    );
    closeCameraStream();
    if (!blob) {
      setErrorMessage('Could not capture frame from camera.');
      return;
    }
    const capturedFile = new File([blob], `camera_page_${Date.now()}.png`, {
      type: 'image/png',
    });
    await processImageFiles([capturedFile], 'camera');
  }

  async function handleSaveExtractedDocument() {
    if (!sourceText.trim()) {
      setErrorMessage('Add or extract text before saving a document.');
      return;
    }
    setSavingDoc(true);
    setErrorMessage('');
    try {
      const saved = await onSaveDocument({
        fileName:
          lastFileMeta?.fileName || `${(title || 'Pasted Notes').slice(0, 60)}.txt`,
        mimeType: lastFileMeta?.mimeType || 'text/plain',
        fileSize: lastFileMeta?.fileSize || new Blob([sourceText]).size,
        sourceType: lastFileMeta?.sourceType || 'text',
        pageCount: lastFileMeta?.pageCount || 1,
        extractedText: sourceText,
        qualityScore: lastFileMeta?.qualityScore,
        qualityNotes: lastFileMeta?.qualityNotes || 'Manually verified text',
        storagePath: lastFileMeta?.storagePath,
        downloadUrl: lastFileMeta?.downloadUrl,
      });
      onChangeSourceFileId(saved.id);
      setStatusMessage(`Saved "${saved.fileName}" to your document library.`);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Could not save document.'
      );
    } finally {
      setSavingDoc(false);
    }
  }

  function handleSelectPageFilter(pageVal: number | 'all') {
    setSelectedPageFilter(pageVal);
    if (pageVal === 'all') {
      if (pdfPages.length > 0) {
        onChangeSourceText(
          pdfPages
            .map((p) =>
              pdfPages.length > 1 ? `--- Page ${p.pageNumber} ---\n${p.text}` : p.text
            )
            .join('\n\n')
        );
      } else if (ocrPages.length > 0) {
        onChangeSourceText(
          ocrPages
            .map((p) =>
              ocrPages.length > 1
                ? `--- Page ${p.pageNumber} (${p.fileName}) ---\n${p.text}`
                : p.text
            )
            .join('\n\n')
        );
      }
      return;
    }

    const pdfMatch = pdfPages.find((p) => p.pageNumber === pageVal);
    if (pdfMatch) {
      onChangeSourceText(pdfMatch.text);
      return;
    }
    const ocrMatch = ocrPages.find((p) => p.pageNumber === pageVal);
    if (ocrMatch) {
      onChangeSourceText(ocrMatch.text);
    }
  }

  return (
    <section className="space-y-6" aria-labelledby="capture-heading">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1
            id="capture-heading"
            className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white text-balance"
          >
            Turn articles, PDFs, or page photos into audio briefings
          </h1>
          <p className="mt-1.5 text-sm sm:text-base text-slate-600 dark:text-slate-300 max-w-2xl">
            Paste long-form notes, scan pages with Tesseract OCR, or extract multi-page PDFs—then format a rule-based study briefing with zero AI API keys.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              onChangeTitle('Active Recall & Spaced Commutes');
              onChangeSourceText(STARTER_ARTICLE_TEXT);
              onChangeSourceFileId('');
              setWarnings([]);
              setErrorMessage('');
              setStatusMessage('Loaded sample commute article.');
            }}
            className="px-4 py-2.5 rounded-xl liquid-glass-subtle text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-white/90 dark:hover:bg-slate-800/80 transition-colors cursor-pointer whitespace-nowrap min-h-[40px]"
          >
            Load sample article
          </button>
          <button
            type="button"
            onClick={() => {
              onChangeTitle('');
              onChangeSourceText('');
              onChangeSourceFileId('');
              setOcrPages([]);
              setPdfPages([]);
              setWarnings([]);
              setStatusMessage('');
              setErrorMessage('');
            }}
            aria-label="Clear source editor"
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl liquid-glass-subtle text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-rose-700 dark:hover:text-rose-300 transition-colors cursor-pointer whitespace-nowrap min-h-[40px]"
          >
            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Clear</span>
          </button>
        </div>
      </div>

      {/* Main 2-column Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left 7 columns: Capture + OCR/PDF + Manual Text Editor */}
        <div className="lg:col-span-7 space-y-5">
          {/* Upload / Capture Bar */}
          <div className="liquid-glass rounded-3xl p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Source Material & Extraction
              </h2>
              <div className="flex items-center gap-2">
                <label
                  htmlFor="ocr-language-select"
                  className="text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap"
                >
                  OCR Language
                </label>
                <select
                  id="ocr-language-select"
                  value={ocrLang}
                  onChange={(e) =>
                    setOcrLang(e.target.value as 'eng' | 'aze' | 'tur' | 'eng+aze')
                  }
                  className="px-2.5 py-1.5 rounded-lg bg-white/80 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-800 dark:text-slate-100"
                >
                  <option value="eng">English (eng)</option>
                  <option value="aze">Azerbaijani (aze)</option>
                  <option value="tur">Turkish (tur)</option>
                  <option value="eng+aze">English + Azerbaijani</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <button
                type="button"
                onClick={() => imageInputRef.current?.click()}
                disabled={extracting}
                className="flex items-center justify-center gap-2 px-4 py-3 rounded-2xl bg-white/75 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700/80 hover:border-sky-500/60 text-sm font-medium text-slate-800 dark:text-slate-100 transition-colors cursor-pointer min-h-[48px]"
              >
                <ImageIcon className="w-4 h-4 text-sky-600 dark:text-sky-400" aria-hidden="true" />
                <span>Upload Images</span>
              </button>
              <input
                ref={imageInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/bmp"
                multiple
                className="hidden"
                aria-label="Upload images for OCR"
                onChange={(e) => {
                  const files = Array.from(e.target.files ?? []);
                  void processImageFiles(files, 'image');
                  e.target.value = '';
                }}
              />

              <button
                type="button"
                onClick={() => void openCameraStream()}
                disabled={extracting}
                className="flex items-center justify-center gap-2 px-4 py-3 rounded-2xl bg-white/75 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700/80 hover:border-sky-500/60 text-sm font-medium text-slate-800 dark:text-slate-100 transition-colors cursor-pointer min-h-[48px]"
              >
                <Camera className="w-4 h-4 text-sky-600 dark:text-sky-400" aria-hidden="true" />
                <span>Camera Scan</span>
              </button>
              <input
                ref={cameraFileInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                className="hidden"
                aria-label="Capture photo from camera"
                onChange={(e) => {
                  const files = Array.from(e.target.files ?? []);
                  void processImageFiles(files, 'camera');
                  e.target.value = '';
                }}
              />

              <button
                type="button"
                onClick={() => pdfInputRef.current?.click()}
                disabled={extracting}
                className="flex items-center justify-center gap-2 px-4 py-3 rounded-2xl bg-white/75 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700/80 hover:border-sky-500/60 text-sm font-medium text-slate-800 dark:text-slate-100 transition-colors cursor-pointer min-h-[48px]"
              >
                <Upload className="w-4 h-4 text-sky-600 dark:text-sky-400" aria-hidden="true" />
                <span>Upload PDF</span>
              </button>
              <input
                ref={pdfInputRef}
                type="file"
                accept="application/pdf"
                className="hidden"
                aria-label="Upload PDF document"
                onChange={(e) => {
                  void handlePdfUpload(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
            </div>

            {cameraOpen && (
              <div className="rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-950 p-3 space-y-3">
                <video
                  ref={videoRef}
                  playsInline
                  muted
                  className="w-full max-h-64 object-cover rounded-xl bg-black"
                />
                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={closeCameraStream}
                    className="px-4 py-2 rounded-xl bg-slate-800 text-slate-200 text-xs font-medium cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => void captureCameraFrame()}
                    className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold cursor-pointer"
                  >
                    Capture & Run OCR
                  </button>
                </div>
              </div>
            )}

            {extracting && (
              <div
                role="status"
                aria-live="polite"
                className="rounded-2xl bg-sky-50/80 dark:bg-sky-950/40 border border-sky-200/80 dark:border-sky-800/60 p-4 space-y-2"
              >
                <div className="flex items-center justify-between text-xs font-medium text-sky-900 dark:text-sky-200">
                  <span>{progressStage || 'Processing document...'}</span>
                  <span className="font-mono">{progressPercent}%</span>
                </div>
                <div className="w-full h-1.5 rounded-full bg-sky-200/70 dark:bg-sky-900 overflow-hidden">
                  <div
                    className="h-full bg-sky-600 transition-transform duration-200 origin-left"
                    style={{ transform: `scaleX(${Math.max(0.05, progressPercent / 100)})` }}
                  />
                </div>
              </div>
            )}

            {warnings.length > 0 && (
              <div
                role="alert"
                className="rounded-2xl bg-amber-50/85 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 p-4 text-xs text-amber-900 dark:text-amber-200 space-y-1.5"
              >
                <div className="flex items-center gap-1.5 font-semibold">
                  <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>Extraction Quality Notice</span>
                </div>
                <ul className="list-disc pl-5 space-y-1">
                  {warnings.map((w, i) => (
                    <li key={i}>{w}</li>
                  ))}
                </ul>
              </div>
            )}

            {errorMessage && (
              <div
                role="alert"
                className="rounded-2xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 p-3.5 text-xs font-medium text-rose-800 dark:text-rose-200"
              >
                {errorMessage}
              </div>
            )}

            {statusMessage && !errorMessage && (
              <p className="text-xs font-medium text-sky-800 dark:text-sky-300">
                {statusMessage}
              </p>
            )}

            {/* Multi-page filter bar when PDF or multiple images were extracted */}
            {(pdfPages.length > 1 || ocrPages.length > 1) && (
              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                <span className="text-xs text-slate-500 dark:text-slate-400 mr-1">
                  Pages:
                </span>
                <button
                  type="button"
                  onClick={() => handleSelectPageFilter('all')}
                  className={`px-2.5 py-1 rounded-lg text-xs font-medium cursor-pointer ${
                    selectedPageFilter === 'all'
                      ? 'bg-sky-700 text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  All ({pdfPages.length || ocrPages.length})
                </button>
                {(pdfPages.length > 0 ? pdfPages : ocrPages).map((pg) => (
                  <button
                    key={pg.pageNumber}
                    type="button"
                    onClick={() => handleSelectPageFilter(pg.pageNumber)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-mono cursor-pointer ${
                      selectedPageFilter === pg.pageNumber
                        ? 'bg-sky-700 text-white'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    P{pg.pageNumber}
                  </button>
                ))}
              </div>
            )}

            {/* Editable Title & Extracted Text Preview */}
            <div className="space-y-3 pt-1">
              <div>
                <label
                  htmlFor="briefing-title-input"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Briefing Title
                </label>
                <input
                  id="briefing-title-input"
                  type="text"
                  value={title}
                  onChange={(e) => onChangeTitle(e.target.value)}
                  placeholder="Enter a title or leave blank to derive from the first line"
                  maxLength={200}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white/85 dark:bg-slate-900/75 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-600"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label
                    htmlFor="source-text-editor"
                    className="text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Extracted & Pasted Text (Editable)
                  </label>
                  <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
                    {wordCount} words · {sourceText.length} chars
                  </span>
                </div>
                <textarea
                  id="source-text-editor"
                  value={sourceText}
                  onChange={(e) => onChangeSourceText(e.target.value)}
                  rows={8}
                  placeholder="Paste long-form articles, lecture transcripts, or research notes here — or upload an image/PDF above to extract text for manual review..."
                  className="w-full px-3.5 py-2.5 rounded-2xl bg-white/85 dark:bg-slate-900/75 border border-slate-200 dark:border-slate-700 text-sm leading-relaxed text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-600"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => void handleSaveExtractedDocument()}
                  disabled={savingDoc || !sourceText.trim()}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white/80 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-800 dark:text-slate-100 hover:bg-white dark:hover:bg-slate-800 disabled:opacity-50 cursor-pointer min-h-[44px]"
                >
                  <Save className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>
                    {savingDoc
                      ? 'Saving document...'
                      : sourceFileId
                      ? 'Update Document in Library'
                      : 'Save Extracted Document'}
                  </span>
                </button>

                <span className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                  <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>OCR performs literal text recognition without AI guessing</span>
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Right 5 columns: Rule-Based Lesson Settings & Primary CTA */}
        <div className="lg:col-span-5">
          <div className="liquid-glass rounded-3xl p-5 space-y-4">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Lesson & Briefing Rules
              </h2>
              <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
                Configure deterministic length, readability difficulty, and study formats built strictly from your text.
              </p>
            </div>

            {/* Length selector */}
            <fieldset className="space-y-1.5">
              <legend className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Briefing Length
              </legend>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { level: 1, title: 'Length 1', desc: 'Short' },
                    { level: 2, title: 'Length 2', desc: 'Normal' },
                    { level: 3, title: 'Length 3', desc: 'Detailed' },
                  ] as const
                ).map((opt) => {
                  const active = lengthLevel === opt.level;
                  return (
                    <button
                      key={opt.level}
                      type="button"
                      onClick={() => onChangeLength(opt.level)}
                      aria-pressed={active}
                      className={`px-3 py-2 rounded-xl text-left border transition-colors cursor-pointer min-h-[42px] ${
                        active
                          ? 'bg-sky-700 text-white border-sky-700'
                          : 'bg-white/75 dark:bg-slate-800/70 border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:border-sky-400'
                      }`}
                    >
                      <div className="text-xs font-semibold">{opt.desc}</div>
                      <div
                        className={`text-[11px] ${
                          active ? 'text-sky-100' : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {opt.title}
                      </div>
                    </button>
                  );
                })}
              </div>
            </fieldset>

            {/* Difficulty selector */}
            <fieldset className="space-y-1.5">
              <legend className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Difficulty Level
              </legend>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    { id: 'very_easy', label: 'Very Easy' },
                    { id: 'easy', label: 'Easy' },
                    { id: 'medium', label: 'Medium' },
                    { id: 'advanced', label: 'Advanced' },
                  ] as const
                ).map((opt) => {
                  const active = difficulty === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onChangeDifficulty(opt.id)}
                      aria-pressed={active}
                      className={`px-3 py-2 rounded-xl text-xs font-medium border transition-colors cursor-pointer min-h-[40px] ${
                        active
                          ? 'bg-sky-700 text-white border-sky-700'
                          : 'bg-white/75 dark:bg-slate-800/70 border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:border-sky-400'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </fieldset>

            {/* Formats */}
            <fieldset className="space-y-1.5">
              <legend className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Included Lesson Formats
              </legend>
              <div className="space-y-1.5">
                {FORMAT_OPTIONS.map((fmt) => {
                  const checked = formats.includes(fmt.id);
                  return (
                    <label
                      key={fmt.id}
                      className="flex items-center justify-between px-3.5 py-2 rounded-xl bg-white/75 dark:bg-slate-800/65 border border-slate-200/80 dark:border-slate-700/80 cursor-pointer min-h-[40px]"
                    >
                      <span className="text-xs font-medium text-slate-800 dark:text-slate-100">
                        {fmt.label}
                      </span>
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => onToggleFormat(fmt.id)}
                        className="w-4 h-4 accent-sky-700 rounded cursor-pointer"
                      />
                    </label>
                  );
                })}
              </div>
            </fieldset>

            <button
              type="button"
              onClick={() => void onGenerateLesson()}
              disabled={isGenerating || sourceText.trim().length < 15}
              className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-2xl bg-sky-700 hover:bg-sky-800 disabled:opacity-50 text-white text-sm font-semibold transition-colors cursor-pointer min-h-[46px]"
            >
              <Sparkles className="w-4 h-4" aria-hidden="true" />
              <span>
                {isGenerating ? 'Preparing Briefing...' : 'Prepare Lesson & Audio Briefing'}
              </span>
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
