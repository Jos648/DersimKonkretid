import { createWorker } from 'tesseract.js';
import type { IOcrService, OcrPageResult, OcrResult } from '../types/domain';

interface ImageQualityReport {
  score: number;
  notes: string;
  warnings: string[];
}

async function analyzeImageQuality(file: File): Promise<ImageQualityReport> {
  const warnings: string[] = [];
  if (file.size < 8_000) {
    warnings.push(
      `${file.name}: File size is very small (${Math.round(file.size / 1024)} KB); text may be heavily compressed.`
    );
  }

  return new Promise((resolve) => {
    const img = new Image();
    const url = URL.createObjectURL(file);

    img.onload = () => {
      try {
        const width = img.naturalWidth;
        const height = img.naturalHeight;
        let score = 88;

        if (width < 500 || height < 350) {
          score -= 28;
          warnings.push(
            `${file.name}: Low resolution (${width}x${height}px). Higher resolution improves OCR accuracy.`
          );
        }

        const canvas = document.createElement('canvas');
        const sampleW = Math.min(200, Math.max(1, width));
        const sampleH = Math.min(200, Math.max(1, height));
        canvas.width = sampleW;
        canvas.height = sampleH;
        const ctx = canvas.getContext('2d');

        if (ctx) {
          ctx.drawImage(img, 0, 0, sampleW, sampleH);
          const pixels = ctx.getImageData(0, 0, sampleW, sampleH).data;
          let sum = 0;
          let sumSq = 0;
          const totalPixels = pixels.length / 4;
          for (let i = 0; i < pixels.length; i += 4) {
            const lum = 0.299 * pixels[i] + 0.587 * pixels[i + 1] + 0.114 * pixels[i + 2];
            sum += lum;
            sumSq += lum * lum;
          }
          const mean = sum / totalPixels;
          const variance = Math.max(0, sumSq / totalPixels - mean * mean);
          const stdDev = Math.sqrt(variance);

          if (mean < 55) {
            score -= 22;
            warnings.push(
              `${file.name}: Image appears underexposed/dark. Brighter lighting is recommended.`
            );
          } else if (mean > 240) {
            score -= 15;
            warnings.push(
              `${file.name}: Image appears overexposed/washed out.`
            );
          }

          if (stdDev < 24) {
            score -= 20;
            warnings.push(
              `${file.name}: Low contrast detected; text edges may be faint.`
            );
          }
        }

        const clamped = Math.max(15, Math.min(100, Math.round(score)));
        const notes =
          warnings.length === 0
            ? `Good clarity (${width}x${height}px)`
            : `${width}x${height}px — ${warnings.length} quality warning(s)`;
        resolve({ score: clamped, notes, warnings });
      } catch {
        resolve({
          score: 75,
          notes: 'Standard image inspection completed',
          warnings,
        });
      } finally {
        URL.revokeObjectURL(url);
      }
    };

    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve({
        score: 30,
        notes: 'Image preview could not be decoded for quality inspection',
        warnings: [`${file.name}: Failed to decode image dimensions.`],
      });
    };

    img.src = url;
  });
}

export class TesseractOcrService implements IOcrService {
  async extractTextFromImages(
    inputs: File[],
    options?: {
      language?: string;
      onProgress?: (percent: number, stage: string) => void;
    }
  ): Promise<OcrResult> {
    if (!inputs || inputs.length === 0) {
      throw new Error('Select or capture at least one image for OCR extraction.');
    }

    const allowedMime = new Set([
      'image/jpeg',
      'image/jpg',
      'image/png',
      'image/webp',
      'image/bmp',
      'image/tiff',
    ]);

    for (const file of inputs) {
      if (file.type && !allowedMime.has(file.type.toLowerCase())) {
        throw new Error(
          `Unsupported image format "${file.type}" for "${file.name}". Please use PNG, JPG, or WEBP.`
        );
      }
      if (file.size > 25 * 1024 * 1024) {
        throw new Error(`"${file.name}" exceeds the 25 MB upload limit.`);
      }
    }

    const lang = options?.language || 'eng';
    const pages: OcrPageResult[] = [];
    const allWarnings: string[] = [];

    options?.onProgress?.(5, 'Initializing Tesseract OCR engine...');
    const worker = await createWorker(lang, 1, {
      logger: (msg) => {
        if (msg.status === 'recognizing text' && typeof msg.progress === 'number') {
          options?.onProgress?.(
            Math.min(95, Math.round(15 + msg.progress * 75)),
            `Recognizing text (${Math.round(msg.progress * 100)}%)...`
          );
        }
      },
    });

    try {
      for (let i = 0; i < inputs.length; i++) {
        const file = inputs[i];
        options?.onProgress?.(
          Math.round(((i + 0.1) / inputs.length) * 100),
          `Checking quality of page ${i + 1} of ${inputs.length}...`
        );

        const quality = await analyzeImageQuality(file);
        allWarnings.push(...quality.warnings);

        const recognition = await worker.recognize(file);
        const rawText = (recognition.data?.text ?? '').trim();
        const confidence = Math.round(recognition.data?.confidence ?? 0);

        if (!rawText) {
          allWarnings.push(
            `Page ${i + 1} (${file.name}): No readable text detected by OCR.`
          );
        } else if (confidence < 55) {
          allWarnings.push(
            `Page ${i + 1} (${file.name}): Low OCR confidence (${confidence}%). Review and edit extracted text before generating a lesson.`
          );
        }

        const combinedQuality = Math.round((quality.score + Math.max(20, confidence)) / 2);

        pages.push({
          pageNumber: i + 1,
          fileName: file.name,
          text: rawText,
          confidence,
          qualityScore: combinedQuality,
          qualityNotes: `${quality.notes} · OCR confidence ${confidence}%`,
        });
      }
    } finally {
      await worker.terminate();
    }

    options?.onProgress?.(100, 'OCR complete');

    const combinedText = pages
      .map((p) =>
        pages.length > 1
          ? `--- Page ${p.pageNumber} (${p.fileName}) ---\n${p.text}`
          : p.text
      )
      .join('\n\n')
      .trim();

    const avgConfidence =
      pages.length > 0
        ? Math.round(pages.reduce((acc, p) => acc + p.confidence, 0) / pages.length)
        : 0;
    const avgQuality =
      pages.length > 0
        ? Math.round(pages.reduce((acc, p) => acc + p.qualityScore, 0) / pages.length)
        : 0;

    return {
      text: combinedText,
      pages,
      confidence: avgConfidence,
      qualityScore: avgQuality,
      qualityNotes:
        pages.length === 1
          ? pages[0].qualityNotes
          : `${pages.length} pages processed · Average OCR confidence ${avgConfidence}%`,
      warnings: Array.from(new Set(allWarnings)),
    };
  }
}
