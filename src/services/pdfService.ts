import * as pdfjsLib from 'pdfjs-dist';
import type { IPdfService, PdfExtractionResult, PdfPageText } from '../types/domain';

if (typeof window !== 'undefined') {
  pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
    'pdfjs-dist/build/pdf.worker.min.mjs',
    import.meta.url
  ).toString();
}

export class PdfJsExtractionService implements IPdfService {
  async extractTextFromPdf(
    file: File,
    options?: {
      onProgress?: (percent: number) => void;
    }
  ): Promise<PdfExtractionResult> {
    if (!file) {
      throw new Error('No PDF file provided.');
    }
    if (file.size > 25 * 1024 * 1024) {
      throw new Error(`"${file.name}" exceeds the 25 MB PDF upload limit.`);
    }

    options?.onProgress?.(10);
    const buffer = await file.arrayBuffer();
    const loadingTask = pdfjsLib.getDocument({ data: buffer });
    const pdf = await loadingTask.promise;

    const pages: PdfPageText[] = [];
    const warnings: string[] = [];

    for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
      const page = await pdf.getPage(pageNum);
      const textContent = await page.getTextContent();

      let lastY: number | null = null;
      let pageLines = '';
      for (const item of textContent.items) {
        if ('str' in item) {
          const transform = item.transform as number[] | undefined;
          const y = transform ? transform[5] : null;
          if (lastY !== null && y !== null && Math.abs(y - lastY) > 6) {
            pageLines += '\n';
          } else if (pageLines && !pageLines.endsWith(' ') && !pageLines.endsWith('\n')) {
            pageLines += ' ';
          }
          pageLines += item.str;
          lastY = y;
        }
      }

      const cleanedPage = pageLines
        .replace(/[ \t]+/g, ' ')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
      const hasText = cleanedPage.length >= 15;
      if (!hasText) {
        warnings.push(
          `Page ${pageNum} contains little or no selectable text. If it is a scanned page, upload a page image for OCR.`
        );
      }

      pages.push({
        pageNumber: pageNum,
        text: cleanedPage,
        charCount: cleanedPage.length,
        hasText,
      });

      options?.onProgress?.(Math.round(15 + (pageNum / pdf.numPages) * 85));
    }

    const fullText = pages
      .filter((p) => p.text.length > 0)
      .map((p) =>
        pages.length > 1 ? `--- Page ${p.pageNumber} ---\n${p.text}` : p.text
      )
      .join('\n\n')
      .trim();

    if (!fullText) {
      warnings.push(
        'No selectable text layer was found in this PDF. It appears to be image-based or scanned.'
      );
    }

    return {
      fileName: file.name,
      pageCount: pdf.numPages,
      text: fullText,
      pages,
      warnings,
    };
  }
}
