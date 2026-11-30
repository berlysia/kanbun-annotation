import type { SKAMDocument } from '@kanbun-skam/skam';
import { parse as parseNotation } from '@kanbun-skam/skam-text-parser';
import {
  parse as parseXml,
  SKAMXMLParseError,
  type ParseWarning,
} from '@kanbun-skam/skam-xml-parser';
import type { ParseError } from './error-panel.js';

const MAX_LISTED_WARNINGS = 20;

/** 警告を 1 つの文字列にする。先頭 20 件までを並べ、残りは件数だけ書く */
function formatParseWarnings(warnings: readonly ParseWarning[]): string {
  const lines = warnings.slice(0, MAX_LISTED_WARNINGS).map((w) => {
    const position = w.line === undefined ? '' : ` (${w.line}:${w.column ?? 0})`;
    return `${w.code}: ${w.message}${position}`;
  });
  const rest = warnings.length - lines.length;
  if (rest > 0) lines.push(`... ${rest} more`);
  return `playground: ${warnings.length} parse warning(s)\n${lines.join('\n')}`;
}

export type InputFormat = 'xml' | 'notation';

export function parseInput(
  format: InputFormat,
  text: string
): { doc: SKAMDocument | null; errors: ParseError[] } {
  if (!text.trim()) {
    return {
      doc: null,
      errors: [
        { message: format === 'xml' ? 'XMLを入力してください' : '簡易記法を入力してください' },
      ],
    };
  }

  if (format === 'notation') {
    const result = parseNotation(text);
    return {
      doc: result.ok ? result.document : null,
      errors: result.diagnostics.map(({ message, line, column, severity, code }) => ({
        message,
        line,
        column,
        severity,
        code,
      })),
    };
  }

  try {
    const warnings: ParseWarning[] = [];
    const doc = parseXml(text.trim(), { onWarning: (warning) => warnings.push(warning) });
    // parse が投げた場合はここへ来ないので、集めた警告は出ない。errors (誤りの一覧) には混ぜない
    if (warnings.length > 0) console.warn(formatParseWarnings(warnings));
    return { doc, errors: [] };
  } catch (err) {
    const error: ParseError = {
      message: err instanceof Error ? err.message : '不明なエラーが発生しました',
    };
    if (err instanceof SKAMXMLParseError) {
      if (err.line !== undefined) error.line = err.line;
      if (err.column !== undefined) error.column = err.column;
    }
    return { doc: null, errors: [error] };
  }
}
