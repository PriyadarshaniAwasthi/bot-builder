/** Reads an uploaded file in the browser. Every failure is a ReadError whose message can be shown as it is. */
import { readDocx } from './docx';
import { readPdf } from './pdf';
import { readText } from './text';
import type { Extracted, Progress } from './types';

export type * from './types';
export const ACCEPT = '.pdf,.docx,.txt,.md';
const MAX_BYTES = 60 * 1024 * 1024;

export class ReadError extends Error {}

export async function readFile(file: File, onProgress?: Progress): Promise<Extracted> {
  const type = file.name.split('.').pop()?.toLowerCase();
  if (file.size > MAX_BYTES) throw new ReadError(`${file.name} is over 60 MB. Try a smaller file.`);

  let out: Extracted;
  if (type === 'pdf') out = await openPdf(file, onProgress);
  else if (type === 'docx') {
    const arrayBuffer = await file.arrayBuffer();
    out = await readDocx({ arrayBuffer }).catch((cause) => fail(file, cause));
  } else if (type === 'txt' || type === 'md') out = readText(await file.text());
  else throw new ReadError(`${file.name} can’t be used. Choose a PDF, Word (.docx), .txt or .md file.`);

  if (!out.pages.length) throw new ReadError(`${file.name} has no text in it.`);
  return out;
}

function fail(file: File, cause: unknown): never {
  throw new ReadError(`${file.name} couldn’t be opened. It may be damaged.`, { cause });
}

async function openPdf(file: File, onProgress?: Progress): Promise<Extracted> {
  // Kept apart from opening the file, so a loading problem is never reported as a damaged file
  const pdfjs = await import('pdfjs-dist').catch((cause) => {
    throw new ReadError('The PDF reader didn’t load. Check your connection and try again.', { cause });
  });
  pdfjs.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).toString();

  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
  try {
    return await readPdf(await task.promise, onProgress);
  } catch (e) {
    if ((e as Error)?.name === 'PasswordException')
      throw new ReadError(`${file.name} has a password. Remove the password and try again.`, { cause: e });
    if (/worker/i.test((e as Error)?.message ?? ''))
      throw new ReadError('The PDF reader didn’t load. Check your connection and try again.', { cause: e });
    return fail(file, e);
  } finally {
    await task.destroy();
  }
}
