import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';
import type { SKAMDocument } from '@kanbun-skam/skam';
import type { ParseWarning } from '@kanbun-skam/skam-xml-parser';

const MAX_LISTED_WARNINGS = 20;

/** 警告を 1 つの文字列にする。先頭 20 件までを並べ、残りは件数だけ書く */
function formatParseWarnings(warnings: readonly ParseWarning[]): string {
  const lines = warnings.slice(0, MAX_LISTED_WARNINGS).map((w) => {
    const position = w.line === undefined ? '' : ` (${w.line}:${w.column ?? 0})`;
    return `${w.code}: ${w.message}${position}`;
  });
  const rest = warnings.length - lines.length;
  if (rest > 0) lines.push(`... ${rest} more`);
  return `skam-screenshot: ${warnings.length} parse warning(s)\n${lines.join('\n')}`;
}

/**
 * 入力のファイルを読み、拡張子で SKAM-ML (.xml) か SKAMDocument の JSON (.json) かを分けて文書にする。
 * cli.ts は import すると main() が動くので、読み込みだけをここに置く。ブラウザは起動しない。
 * XML の parse が警告を出したときは、読み終えた後に console.warn を 1 回だけ呼ぶ (誤りを投げたときは呼ばない)
 */
export async function readInputDocument(inputPath: string): Promise<SKAMDocument> {
  const content = await readFile(inputPath, 'utf-8');
  const ext = extname(inputPath).toLowerCase();

  if (ext === '.xml') {
    const { parse } = await import('@kanbun-skam/skam-xml-parser');
    const warnings: ParseWarning[] = [];
    const doc = parse(content, { onWarning: (warning) => warnings.push(warning) });
    if (warnings.length > 0) console.warn(formatParseWarnings(warnings));
    return doc;
  }
  if (ext === '.json') {
    const { isSKAMDocument } = await import('@kanbun-skam/skam');
    const data: unknown = JSON.parse(content);
    if (!isSKAMDocument(data)) {
      throw new Error(`File is not a valid SKAMDocument: ${inputPath}`);
    }
    return data;
  }
  throw new Error(`Unsupported file extension: ${ext}. Expected .xml or .json`);
}
