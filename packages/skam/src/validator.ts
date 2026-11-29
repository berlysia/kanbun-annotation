/**
 * SKAM Document Validator
 *
 * ランタイム検証機能の実装
 */

import type {
  SKAMDocument,
  SKAMVersion,
  Token,
  Block,
  Mark,
  Anchor,
  Position,
  Reading,
  Derivation,
  MarkType,
  ReadingKind,
  GlyphGridCoord,
  SaidokuForm,
  RefFormat,
  LinebreakPlacementIssue,
  BracketMark,
} from './index.js';
import { splitGraphemes } from './graphemes.js';
import { isLanguageTag } from './language-tag.js';
import { HIGHLIGHT_STYLES, isValidHighlightStyle } from './highlight-styles.js';
import {
  type ValidationError,
  type ValidationWarning,
  KAERI_MULTI_CHARACTER,
  ID_FORM,
  XML_UNWRITABLE_CHAR,
  SAIDOKU_READING_OVERLAP,
  READING_OVERLAP,
  SAIDOKU_MULTI_TOKEN,
  type ValidationResult,
  createValidationError,
  SKAMValidationError,
  BLOCK_START_KAERI_HINT,
} from './errors.js';
import { isPositionBasedMark, buildTokenIndexMap } from './operations/index.js';
import { getLinebreakPlacementIssues } from './line-units.js';
import { resolveExtensions } from './extensions/index.js';
import type { SKAMExtensionDefinition } from './extensions/types.js';
import { validateExtensionData } from './extension-validation.js';
import { findIdFormIssues, findXmlUnwritableChars } from './auto-ids.js';

const VALID_FORMAT: SKAMVersion = 'skam@0.1';

const VALID_MARK_TYPES: MarkType[] = [
  'kaeri',
  'okurigana',
  'yomigana',
  'okimoji',
  'joji',
  'soegana',
  'kutoten',
  'emphasis',
  'bracket',
  'saidoku',
  'okototen',
  'tateten',
  'highlight',
  'ref',
  'linebreak',
];

const VALID_REF_FORMATS: RefFormat[] = [
  'alpha-upper',
  'alpha-lower',
  'numeric-paren',
  'numeric-bracket',
  'numeric-circled',
  'iroha-katakana',
  'iroha-hiragana',
  'gojuon-katakana',
  'gojuon-hiragana',
  'kanji-numeric',
];

const VALID_READING_KINDS: ReadingKind[] = ['kundoku', 'kakikudashi', 'yomiage'];

// ============================================================================
// Type Guards
// ============================================================================

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isString(value: unknown): value is string {
  return typeof value === 'string';
}

function isNumber(value: unknown): value is number {
  return typeof value === 'number' && !Number.isNaN(value);
}

function isArray(value: unknown): value is unknown[] {
  return Array.isArray(value);
}

// ============================================================================
// Validation Helpers
// ============================================================================

function validateToken(token: unknown, index: number, errors: ValidationError[]): token is Token {
  const path = `tokens[${index}]`;

  if (!isObject(token)) {
    errors.push(
      createValidationError('INVALID_TYPE', path, 'Token must be an object', 'object', typeof token)
    );
    return false;
  }

  let valid = true;

  if (!isString(token['id'])) {
    errors.push(
      createValidationError(
        'MISSING_FIELD',
        `${path}.id`,
        'Token id is required and must be a string',
        'string',
        typeof token['id']
      )
    );
    valid = false;
  }

  if (!isString(token['text'])) {
    errors.push(
      createValidationError(
        'MISSING_FIELD',
        `${path}.text`,
        'Token text is required and must be a string',
        'string',
        typeof token['text']
      )
    );
    valid = false;
  } else if (token['text'] === '') {
    // 空 token は block の原文順序に何も寄与せず、stringify で空白と区別できなくなる
    errors.push(
      createValidationError(
        'INVALID_VALUE',
        `${path}.text`,
        'Token text must not be empty',
        'non-empty string',
        token['text']
      )
    );
    valid = false;
  }

  return valid;
}

function validateAnchor(
  anchor: unknown,
  path: string,
  errors: ValidationError[]
): anchor is Anchor {
  if (!isObject(anchor)) {
    errors.push(
      createValidationError(
        'INVALID_TYPE',
        path,
        'Anchor must be an object',
        'object',
        typeof anchor
      )
    );
    return false;
  }

  let valid = true;

  if (!isString(anchor['from'])) {
    errors.push(
      createValidationError(
        'MISSING_FIELD',
        `${path}.from`,
        'Anchor from is required and must be a string',
        'string',
        typeof anchor['from']
      )
    );
    valid = false;
  }

  if (!isString(anchor['to'])) {
    errors.push(
      createValidationError(
        'MISSING_FIELD',
        `${path}.to`,
        'Anchor to is required and must be a string',
        'string',
        typeof anchor['to']
      )
    );
    valid = false;
  }

  return valid;
}

/**
 * Position（位置指定）の構造検証
 *
 * 有効なパターン:
 * - { blockId: string, after: string } - block 内のトークンの後ろに配置
 * - { blockId: string } (after 省略) - ブロック先頭に配置
 */
function validatePosition(
  position: unknown,
  path: string,
  errors: ValidationError[]
): position is Position {
  if (!isObject(position)) {
    errors.push(
      createValidationError(
        'INVALID_TYPE',
        path,
        'Position must be an object',
        'object',
        typeof position
      )
    );
    return false;
  }

  let valid = true;

  // blockId (required)
  if (!isString(position['blockId'])) {
    errors.push(
      createValidationError(
        'MISSING_FIELD',
        `${path}.blockId`,
        'position.blockId is required and must be a string',
        'string',
        typeof position['blockId']
      )
    );
    valid = false;
  }

  const hasAfter = 'after' in position && position['after'] !== undefined;

  // If after is present, it must be a string
  if (hasAfter && !isString(position['after'])) {
    errors.push(
      createValidationError(
        'INVALID_TYPE',
        `${path}.after`,
        'after must be a string (token ID)',
        'string',
        typeof position['after']
      )
    );
    valid = false;
  }

  return valid;
}

function validateGridAxis(value: unknown, size: number | undefined): boolean {
  if (!isNumber(value) || !Number.isInteger(value) || value < 0) return false;
  return size === undefined || value < size;
}

function validateGlyphGridCoord(
  position: unknown,
  path: string,
  errors: ValidationError[]
): position is GlyphGridCoord {
  if (!isObject(position)) {
    errors.push(
      createValidationError(
        'INVALID_TYPE',
        path,
        'Position must be an object',
        'object',
        typeof position
      )
    );
    return false;
  }

  let valid = true;

  if (position['system'] !== 'glyph-grid') {
    errors.push(
      createValidationError(
        'INVALID_VALUE',
        `${path}.system`,
        'Position system must be "glyph-grid"',
        'glyph-grid',
        position['system']
      )
    );
    valid = false;
  }

  if (!isString(position['grid']) || !/^\d+x\d+$/.test(position['grid'])) {
    errors.push(
      createValidationError(
        'INVALID_VALUE',
        `${path}.grid`,
        'Grid must be in format "NxN" (e.g., "5x5")',
        'NxN pattern',
        position['grid']
      )
    );
    valid = false;
  }

  // grid が "NxM" として読めるときだけ範囲を検査する (形式エラーは上で報告済み)
  const gridMatch = isString(position['grid']) ? /^(\d+)x(\d+)$/.exec(position['grid']) : null;
  const gridCols = gridMatch ? Number(gridMatch[1]) : undefined;
  const gridRows = gridMatch ? Number(gridMatch[2]) : undefined;

  if (!validateGridAxis(position['x'], gridCols)) {
    errors.push(
      createValidationError(
        'INVALID_VALUE',
        `${path}.x`,
        'X coordinate must be an integer within the grid (0 <= x < columns)',
        gridCols === undefined ? 'integer >= 0' : `integer in [0, ${gridCols})`,
        position['x']
      )
    );
    valid = false;
  }

  if (!validateGridAxis(position['y'], gridRows)) {
    errors.push(
      createValidationError(
        'INVALID_VALUE',
        `${path}.y`,
        'Y coordinate must be an integer within the grid (0 <= y < rows)',
        gridRows === undefined ? 'integer >= 0' : `integer in [0, ${gridRows})`,
        position['y']
      )
    );
    valid = false;
  }

  return valid;
}

function validateSaidokuForm(
  form: unknown,
  path: string,
  errors: ValidationError[]
): form is SaidokuForm {
  if (!isObject(form)) {
    errors.push(
      createValidationError(
        'INVALID_TYPE',
        path,
        'Saidoku form must be an object',
        'object',
        typeof form
      )
    );
    return false;
  }

  let valid = true;

  if ('n' in form && !isNumber(form['n'])) {
    errors.push(
      createValidationError(
        'INVALID_TYPE',
        `${path}.n`,
        'n must be a number if provided',
        'number',
        typeof form['n']
      )
    );
    valid = false;
  }

  if ('yomi' in form && !isString(form['yomi'])) {
    errors.push(
      createValidationError(
        'INVALID_TYPE',
        `${path}.yomi`,
        'yomi must be a string if provided',
        'string',
        typeof form['yomi']
      )
    );
    valid = false;
  }

  if ('okuri' in form && !isString(form['okuri'])) {
    errors.push(
      createValidationError(
        'INVALID_TYPE',
        `${path}.okuri`,
        'okuri must be a string if provided',
        'string',
        typeof form['okuri']
      )
    );
    valid = false;
  }

  return valid;
}

// ============================================================================
// Type-specific Mark Validators
// ============================================================================

/** value フィールドが必須のマーク型 (kaeri, okurigana, yomigana, soegana, kutoten) */
function validateValueMark(
  mark: Record<string, unknown>,
  path: string,
  markType: string,
  errors: ValidationError[]
): boolean {
  if (!isString(mark['value'])) {
    errors.push(
      createValidationError(
        'MISSING_FIELD',
        `${path}.value`,
        `${markType} requires a value field`,
        'string',
        typeof mark['value']
      )
    );
    return false;
  }
  return true;
}

/** kaeri: value は Unicode Kanbun ブロック文字 (U+3191〜U+319F) のみ */
function validateKaeriMark(
  mark: Record<string, unknown>,
  path: string,
  errors: ValidationError[],
  warnings: ValidationWarning[]
): boolean {
  let valid = validateValueMark(mark, path, 'kaeri', errors);
  if (valid && isString(mark['value'])) {
    const value = mark['value'] as string;
    if (!/^[\u3191-\u319F]+$/.test(value)) {
      errors.push(
        createValidationError(
          'INVALID_VALUE',
          `${path}.value`,
          'kaeri value must consist of Unicode Kanbun block characters (U+3191–U+319F)',
          'U+3191–U+319F',
          value
        )
      );
      valid = false;
    } else if (value.length > 1) {
      // 正の書き方は同じ位置の 1 字ずつの注記。複数の字の値は 0.3 では読めるが 0.4.0 で誤りになる
      // shiori: KAERI:multi-character-validator
      warnings.push({
        kind: KAERI_MULTI_CHARACTER,
        path: `${path}.value`,
        message:
          'A kaeri mark with multiple characters becomes an error in 0.4.0. Place one mark per character at the same position, or convert the document with splitMultiCharacterKaeri.',
      });
    }
  }
  return valid;
}

function validateKutotenMark(
  mark: Record<string, unknown>,
  path: string,
  errors: ValidationError[]
): boolean {
  let valid = validateValueMark(mark, path, 'kutoten', errors);
  if ('kind' in mark && mark['kind'] !== undefined) {
    if (!['ku', 'ten', 'other'].includes(mark['kind'] as string)) {
      errors.push(
        createValidationError(
          'INVALID_VALUE',
          `${path}.kind`,
          'kutoten kind must be "ku", "ten", or "other"',
          'ku|ten|other',
          mark['kind']
        )
      );
      valid = false;
    }
  }
  return valid;
}

/**
 * 傍点の形状ごとの描画文字 (filled / open)。
 * 描画の文字もここに置くのは、validator と rendering の両方が一方向に参照できる最下層だから。
 */
const EMPHASIS_SHAPE_CHARS = {
  dot: { filled: '\u2022', open: '\u25E6' },
  circle: { filled: '\u25CF', open: '\u25CB' },
  'double-circle': { filled: '\u25C9', open: '\u25CE' },
  triangle: { filled: '\u25B2', open: '\u25B3' },
  sesame: { filled: '\uFE45', open: '\uFE46' },
} as const;

/**
 * 15 のキーワード (`<形状>`、`filled <形状>`、`open <形状>`) と描画文字の対応。
 * Map にして Object.prototype のキーを拾わないようにする。修飾なしは filled の文字。
 */
export const EMPHASIS_KEYWORD_CHARS: ReadonlyMap<string, string> = new Map(
  Object.entries(EMPHASIS_SHAPE_CHARS).flatMap(([shape, chars]) => [
    [shape, chars.filled] as const,
    [`filled ${shape}`, chars.filled] as const,
    [`open ${shape}`, chars.open] as const,
  ])
);

/** CSS text-emphasis-style のキーワード (15 の形) と完全に一致するときだけ true */
export function isEmphasisKeyword(style: string): boolean {
  return EMPHASIS_KEYWORD_CHARS.has(style);
}

/** カスタムの 1 文字として許す文字クラス: 文字・数字・記号・句読点。制御・書式・結合文字・空白は含まない */
const CUSTOM_EMPHASIS_CHAR = /^[\p{L}\p{N}\p{S}\p{P}]$/u;
/** style は CSS の値として出力されうるため、文字列リテラルや宣言を壊せる文字を除く */
const CSS_UNSAFE = new Set(['\\', '"', "'", ';', '{', '}', '<', '>', '&']);

/**
 * emphasis.style の許容値かどうか。
 * CSS text-emphasis-style のキーワード (`[filled|open] dot|circle|double-circle|triangle|sesame`) か、
 * 1 文字のカスタム記号のみを許す。
 */
export function isValidEmphasisStyle(style: string): boolean {
  if (isEmphasisKeyword(style)) return true;
  return CUSTOM_EMPHASIS_CHAR.test(style) && !CSS_UNSAFE.has(style);
}

function validateEmphasisMark(
  mark: Record<string, unknown>,
  path: string,
  errors: ValidationError[]
): boolean {
  if ('style' in mark && mark['style'] !== undefined && !isString(mark['style'])) {
    errors.push(
      createValidationError(
        'INVALID_TYPE',
        `${path}.style`,
        'emphasis style must be a string if provided',
        'string',
        typeof mark['style']
      )
    );
    return false;
  }
  if (isString(mark['style']) && !isValidEmphasisStyle(mark['style'])) {
    errors.push(
      createValidationError(
        'INVALID_VALUE',
        `${path}.style`,
        'emphasis style must be a CSS emphasis keyword (e.g. "filled sesame") or a single symbol character',
        'keyword | single character',
        mark['style']
      )
    );
    return false;
  }
  return true;
}

const BRACKET_BIDI_CONTROL = /[\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/u;
const BRACKET_VISIBLE_CHAR = /[\p{L}\p{N}\p{P}\p{S}]/u;

function validateBracketMark(
  mark: Record<string, unknown>,
  path: string,
  errors: ValidationError[]
): boolean {
  let valid = true;
  for (const field of ['open', 'close'] as const) {
    const value = mark[field];
    if (value === undefined) {
      errors.push(
        createValidationError('MISSING_FIELD', `${path}.${field}`, `bracket requires ${field}`)
      );
      valid = false;
    } else if (!isString(value)) {
      errors.push(
        createValidationError(
          'INVALID_TYPE',
          `${path}.${field}`,
          `bracket ${field} must be a string`
        )
      );
      valid = false;
    } else if (
      splitGraphemes(value).length !== 1 ||
      BRACKET_BIDI_CONTROL.test(value) ||
      !BRACKET_VISIBLE_CHAR.test(value)
    ) {
      errors.push(
        createValidationError(
          'INVALID_VALUE',
          `${path}.${field}`,
          `bracket ${field} must be one grapheme with a visible character and no bidi controls`
        )
      );
      valid = false;
    }
  }
  if (mark['role'] !== undefined) {
    if (!isString(mark['role'])) {
      errors.push(
        createValidationError('INVALID_TYPE', `${path}.role`, 'bracket role must be a string')
      );
      valid = false;
    } else if (mark['role'] === '') {
      errors.push(
        createValidationError('INVALID_VALUE', `${path}.role`, 'bracket role must not be empty')
      );
      valid = false;
    }
  }
  if (
    mark['punctuation'] !== undefined &&
    mark['punctuation'] !== 'inside' &&
    mark['punctuation'] !== 'outside'
  ) {
    errors.push(
      createValidationError(
        'INVALID_VALUE',
        `${path}.punctuation`,
        'bracket punctuation must be inside or outside'
      )
    );
    valid = false;
  }
  if (mark['reopen'] !== undefined && typeof mark['reopen'] !== 'boolean') {
    errors.push(
      createValidationError('INVALID_TYPE', `${path}.reopen`, 'bracket reopen must be a boolean')
    );
    valid = false;
  }
  return valid;
}

function validateSaidokuMark(
  mark: Record<string, unknown>,
  path: string,
  errors: ValidationError[]
): boolean {
  if (!isArray(mark['forms'])) {
    errors.push(
      createValidationError(
        'MISSING_FIELD',
        `${path}.forms`,
        'saidoku requires a forms array',
        'array',
        typeof mark['forms']
      )
    );
    return false;
  }
  if (mark['forms'].length === 0) {
    errors.push(
      createValidationError(
        'INVALID_VALUE',
        `${path}.forms`,
        'saidoku requires at least one form',
        'non-empty array',
        'empty array'
      )
    );
    return false;
  }
  let valid = true;
  mark['forms'].forEach((form, formIndex) => {
    if (!validateSaidokuForm(form, `${path}.forms[${formIndex}]`, errors)) {
      valid = false;
    }
  });
  return valid;
}

function validateOkototenMark(
  mark: Record<string, unknown>,
  path: string,
  errors: ValidationError[]
): boolean {
  let valid = true;
  if (!validateGlyphGridCoord(mark['position'], `${path}.position`, errors)) {
    valid = false;
  }
  if (!isString(mark['shape'])) {
    errors.push(
      createValidationError(
        'MISSING_FIELD',
        `${path}.shape`,
        'okototen requires a shape field',
        'string',
        typeof mark['shape']
      )
    );
    valid = false;
  }
  return valid;
}

function validateHighlightMark(
  mark: Record<string, unknown>,
  path: string,
  errors: ValidationError[]
): boolean {
  let valid = true;
  if ('style' in mark && mark['style'] !== undefined) {
    if (!isValidHighlightStyle(mark['style'])) {
      errors.push(
        createValidationError(
          'INVALID_VALUE',
          `${path}.style`,
          `highlight style must be one of: ${HIGHLIGHT_STYLES.join(', ')}`,
          HIGHLIGHT_STYLES.join('|'),
          mark['style']
        )
      );
      valid = false;
    }
  }
  if ('ref' in mark && mark['ref'] !== undefined && !isString(mark['ref'])) {
    errors.push(
      createValidationError(
        'INVALID_TYPE',
        `${path}.ref`,
        'ref must be a string if provided',
        'string',
        typeof mark['ref']
      )
    );
    valid = false;
  }
  return valid;
}

function validateRefMark(
  mark: Record<string, unknown>,
  path: string,
  errors: ValidationError[]
): boolean {
  let valid = true;

  // At least one of label, format, or content must be present
  if (!('label' in mark) && !('format' in mark) && !('content' in mark)) {
    errors.push(
      createValidationError(
        'MISSING_FIELD',
        `${path}`,
        'ref requires at least one of: label, format, or content',
        'label, format, or content',
        'none'
      )
    );
    valid = false;
  }
  // label and format are mutually exclusive
  if (
    'label' in mark &&
    mark['label'] !== undefined &&
    'format' in mark &&
    mark['format'] !== undefined
  ) {
    errors.push(
      createValidationError(
        'INVALID_VALUE',
        `${path}`,
        'ref cannot have both label and format (mutually exclusive)',
        'label OR format',
        'both'
      )
    );
    valid = false;
  }
  // label is optional but must be string if present
  if ('label' in mark && mark['label'] !== undefined && !isString(mark['label'])) {
    errors.push(
      createValidationError(
        'INVALID_TYPE',
        `${path}.label`,
        'label must be a string if provided',
        'string',
        typeof mark['label']
      )
    );
    valid = false;
  }
  // format is optional but must be valid if present
  if ('format' in mark && mark['format'] !== undefined) {
    if (!VALID_REF_FORMATS.includes(mark['format'] as RefFormat)) {
      errors.push(
        createValidationError(
          'INVALID_VALUE',
          `${path}.format`,
          `ref format must be one of: ${VALID_REF_FORMATS.join(', ')}`,
          VALID_REF_FORMATS.join('|'),
          mark['format']
        )
      );
      valid = false;
    }
  }
  // content is optional but must be string if present
  if ('content' in mark && mark['content'] !== undefined && !isString(mark['content'])) {
    errors.push(
      createValidationError(
        'INVALID_TYPE',
        `${path}.content`,
        'content must be a string if provided',
        'string',
        typeof mark['content']
      )
    );
    valid = false;
  }
  return valid;
}

/**
 * Type-specific validation dispatch
 *
 * 各マーク型固有のフィールド検証を対応するバリデーターに委任する
 */
function validateMarkTypeFields(
  mark: Record<string, unknown>,
  markType: MarkType,
  path: string,
  errors: ValidationError[],
  warnings: ValidationWarning[]
): boolean {
  switch (markType) {
    case 'kaeri':
      return validateKaeriMark(mark, path, errors, warnings);
    case 'okurigana':
    case 'yomigana':
    case 'soegana':
      return validateValueMark(mark, path, markType, errors);
    case 'okimoji':
    case 'joji':
    case 'tateten':
    case 'linebreak':
      return true; // No additional required fields
    case 'kutoten':
      return validateKutotenMark(mark, path, errors);
    case 'emphasis':
      return validateEmphasisMark(mark, path, errors);
    case 'bracket':
      return validateBracketMark(mark, path, errors);
    case 'saidoku':
      return validateSaidokuMark(mark, path, errors);
    case 'okototen':
      return validateOkototenMark(mark, path, errors);
    case 'highlight':
      return validateHighlightMark(mark, path, errors);
    case 'ref':
      return validateRefMark(mark, path, errors);
  }
}

// ============================================================================
// Main Mark Validator
// ============================================================================

function validateMark(
  mark: unknown,
  index: number,
  errors: ValidationError[],
  warnings: ValidationWarning[]
): mark is Mark {
  const path = `marks[${index}]`;

  if (!isObject(mark)) {
    errors.push(
      createValidationError('INVALID_TYPE', path, 'Mark must be an object', 'object', typeof mark)
    );
    return false;
  }

  let valid = true;

  // type (required)
  const markType = mark['type'];
  if (!isString(markType) || !VALID_MARK_TYPES.includes(markType as MarkType)) {
    errors.push(
      createValidationError(
        'INVALID_VALUE',
        `${path}.type`,
        `Mark type must be one of: ${VALID_MARK_TYPES.join(', ')}`,
        VALID_MARK_TYPES.join('|'),
        markType
      )
    );
    valid = false;
  }

  // 共通の任意フィールドの型 (id / ext / placementHint)
  const optionalFieldChecks: [string, (value: unknown) => boolean, string][] = [
    ['id', isString, 'string'],
    ['ext', isObject, 'object'],
    ['placementHint', isString, 'string'],
  ];
  for (const [field, check, expected] of optionalFieldChecks) {
    if (field in mark && mark[field] !== undefined && !check(mark[field])) {
      errors.push(
        createValidationError(
          'INVALID_TYPE',
          `${path}.${field}`,
          `${field} must be a ${expected} if provided`,
          expected,
          typeof mark[field]
        )
      );
      valid = false;
    }
  }

  // Position-based marks (kaeri, kutoten, ref, linebreak) require position instead of anchor
  const isPositionBased =
    markType === 'kaeri' ||
    markType === 'kutoten' ||
    markType === 'ref' ||
    markType === 'linebreak';

  if (isPositionBased) {
    if (!validatePosition(mark['position'], `${path}.position`, errors)) {
      valid = false;
    }
    if ('anchor' in mark && mark['anchor'] !== undefined) {
      errors.push(
        createValidationError(
          'INVALID_VALUE',
          `${path}.anchor`,
          `${markType} uses position, not anchor`,
          'no anchor',
          'anchor present'
        )
      );
      valid = false;
    }
  } else {
    if (!validateAnchor(mark['anchor'], `${path}.anchor`, errors)) {
      valid = false;
    }
  }

  // Type-specific validation (dispatch to dedicated validators)
  if (isString(markType)) {
    if (!validateMarkTypeFields(mark, markType as MarkType, path, errors, warnings)) {
      valid = false;
    }
  }

  return valid;
}

function validateReading(
  reading: unknown,
  index: number,
  errors: ValidationError[]
): reading is Reading {
  const path = `readings[${index}]`;

  if (!isObject(reading)) {
    errors.push(
      createValidationError(
        'INVALID_TYPE',
        path,
        'Reading must be an object',
        'object',
        typeof reading
      )
    );
    return false;
  }

  let valid = true;

  const kind = reading['kind'];
  if (!isString(kind) || !VALID_READING_KINDS.includes(kind as ReadingKind)) {
    errors.push(
      createValidationError(
        'INVALID_VALUE',
        `${path}.kind`,
        `Reading kind must be one of: ${VALID_READING_KINDS.join(', ')}`,
        VALID_READING_KINDS.join('|'),
        kind
      )
    );
    valid = false;
  }

  if (!isString(reading['text'])) {
    errors.push(
      createValidationError(
        'MISSING_FIELD',
        `${path}.text`,
        'Reading text is required and must be a string',
        'string',
        typeof reading['text']
      )
    );
    valid = false;
  }

  return valid;
}

function validateDerivation(
  derivation: unknown,
  index: number,
  errors: ValidationError[]
): derivation is Derivation {
  const path = `derivations[${index}]`;

  if (!isObject(derivation)) {
    errors.push(
      createValidationError(
        'INVALID_TYPE',
        path,
        'Derivation must be an object',
        'object',
        typeof derivation
      )
    );
    return false;
  }

  let valid = true;

  if (!isString(derivation['kind'])) {
    errors.push(
      createValidationError(
        'MISSING_FIELD',
        `${path}.kind`,
        'Derivation kind is required',
        'string',
        typeof derivation['kind']
      )
    );
    valid = false;
  }

  if (!isString(derivation['method'])) {
    errors.push(
      createValidationError(
        'MISSING_FIELD',
        `${path}.method`,
        'Derivation method is required',
        'string',
        typeof derivation['method']
      )
    );
    valid = false;
  }

  // kind-specific validation
  if (derivation['kind'] === 'readingOrder') {
    if (!isArray(derivation['result'])) {
      errors.push(
        createValidationError(
          'MISSING_FIELD',
          `${path}.result`,
          'readingOrder derivation requires a result array',
          'array',
          typeof derivation['result']
        )
      );
      valid = false;
    } else {
      derivation['result'].forEach((item, itemIndex) => {
        if (!isString(item)) {
          errors.push(
            createValidationError(
              'INVALID_TYPE',
              `${path}.result[${itemIndex}]`,
              'Result items must be strings (token IDs)',
              'string',
              typeof item
            )
          );
          valid = false;
        }
      });
    }
  }

  return valid;
}

// ============================================================================
// Block Validation
// ============================================================================

function validateBlock(block: unknown, index: number, errors: ValidationError[]): block is Block {
  const path = `blocks[${index}]`;

  if (!isObject(block)) {
    errors.push(
      createValidationError('INVALID_TYPE', path, 'Block must be an object', 'object', typeof block)
    );
    return false;
  }

  let valid = true;

  if (!isString(block['id'])) {
    errors.push(
      createValidationError(
        'MISSING_FIELD',
        `${path}.id`,
        'Block id is required and must be a string',
        'string',
        typeof block['id']
      )
    );
    valid = false;
  }

  if (!isArray(block['tokenIds'])) {
    errors.push(
      createValidationError(
        'MISSING_FIELD',
        `${path}.tokenIds`,
        'Block tokenIds is required and must be an array',
        'array',
        typeof block['tokenIds']
      )
    );
    valid = false;
  } else {
    block['tokenIds'].forEach((tokenId, tokenIdIndex) => {
      if (!isString(tokenId)) {
        errors.push(
          createValidationError(
            'INVALID_TYPE',
            `${path}.tokenIds[${tokenIdIndex}]`,
            'tokenIds items must be strings',
            'string',
            typeof tokenId
          )
        );
        valid = false;
      }
    });
  }

  return valid;
}

// ============================================================================
// Token Reference Validation
// ============================================================================

/**
 * Block-Token 整合性検証
 *
 * - 全 token がちょうど1回 blocks に出現
 * - tokenIds の各要素は tokens に存在
 * (ID の一意性は validateUniqueIds が blocks / tokens / marks をまとめて検査する)
 */
function validateBlockTokenIntegrity(
  tokens: Token[],
  blocks: Block[],
  errors: ValidationError[]
): void {
  const tokenIdSet = new Set(tokens.map((t) => t.id));

  // Track which tokens are referenced by blocks
  const tokenToBlock = new Map<string, string>();

  blocks.forEach((block, blockIndex) => {
    block.tokenIds.forEach((tokenId, tokenIdIndex) => {
      // tokenId must exist in tokens
      if (!tokenIdSet.has(tokenId)) {
        errors.push(
          createValidationError(
            'UNKNOWN_TOKEN_REF',
            `blocks[${blockIndex}].tokenIds[${tokenIdIndex}]`,
            `Token "${tokenId}" not found in tokens`,
            'valid token ID',
            tokenId
          )
        );
        return;
      }

      // Token must not appear in multiple blocks
      const existingBlock = tokenToBlock.get(tokenId);
      if (existingBlock !== undefined) {
        errors.push(
          createValidationError(
            'INVALID_VALUE',
            `blocks[${blockIndex}].tokenIds[${tokenIdIndex}]`,
            `Token "${tokenId}" already belongs to block "${existingBlock}"`,
            'unique block membership',
            `also in block "${existingBlock}"`
          )
        );
      } else {
        tokenToBlock.set(tokenId, block.id);
      }
    });
  });

  // All tokens must belong to exactly one block
  tokens.forEach((token, index) => {
    if (!tokenToBlock.has(token.id)) {
      errors.push(
        createValidationError(
          'INVALID_VALUE',
          `tokens[${index}]`,
          `Token "${token.id}" does not belong to any block`,
          'block membership',
          'orphaned token'
        )
      );
    }
  });
}

/**
 * Anchor の block 制約検証
 *
 * - bracket 以外の from/to は同一 block 内
 * - from のインデックス ≤ to のインデックス（blocks.tokenIds 内の順序）
 */
function validateAnchorBlockConstraints(
  blocks: Block[],
  marks: Mark[],
  errors: ValidationError[]
): void {
  // Build tokenId → { blockId, index in block } map
  const tokenBlockInfo = new Map<string, { blockId: string; indexInBlock: number }>();
  for (const block of blocks) {
    for (let i = 0; i < block.tokenIds.length; i++) {
      const tokenId = block.tokenIds[i];
      if (tokenId !== undefined) {
        tokenBlockInfo.set(tokenId, { blockId: block.id, indexInBlock: i });
      }
    }
  }

  const blockIdSet = new Set(blocks.map((b) => b.id));

  marks.forEach((mark, index) => {
    if (isPositionBasedMark(mark)) {
      // Position-based: validate blockId exists and after belongs to that block
      const path = `marks[${index}].position`;
      const position = mark.position;

      if (!blockIdSet.has(position.blockId)) {
        errors.push(
          createValidationError(
            'INVALID_VALUE',
            `${path}.blockId`,
            `Block "${position.blockId}" not found`,
            'valid block ID',
            position.blockId
          )
        );
      }

      // 返り点は直前の字に付くため、ブロック先頭 (after なし) には置けない
      if (mark.type === 'kaeri' && position.after === undefined) {
        errors.push(
          createValidationError(
            'BLOCK_START_KAERI',
            path,
            `kaeri must follow a token in the same block. ${BLOCK_START_KAERI_HINT}`,
            'position.after',
            'block start'
          )
        );
      }

      if (position.after !== undefined) {
        const afterInfo = tokenBlockInfo.get(position.after);
        if (afterInfo && afterInfo.blockId !== position.blockId) {
          errors.push(
            createValidationError(
              'INVALID_VALUE',
              `${path}.after`,
              `Token "${position.after}" belongs to block "${afterInfo.blockId}", not "${position.blockId}"`,
              `token in block "${position.blockId}"`,
              `token in block "${afterInfo.blockId}"`
            )
          );
        }
      }
    } else if (mark.type !== 'bracket') {
      // Anchor-based: from/to must be in same block, from ≤ to in block order
      const path = `marks[${index}].anchor`;
      const fromInfo = tokenBlockInfo.get(mark.anchor.from);
      const toInfo = tokenBlockInfo.get(mark.anchor.to);

      if (fromInfo && toInfo) {
        if (fromInfo.blockId !== toInfo.blockId) {
          errors.push(
            createValidationError(
              'INVALID_ANCHOR',
              path,
              `anchor.from (block "${fromInfo.blockId}") and anchor.to (block "${toInfo.blockId}") must be in the same block`,
              'same block',
              `from in "${fromInfo.blockId}", to in "${toInfo.blockId}"`
            )
          );
        } else if (fromInfo.indexInBlock > toInfo.indexInBlock) {
          errors.push(
            createValidationError(
              'INVALID_ANCHOR',
              path,
              `anchor.from appears after anchor.to in block "${fromInfo.blockId}"`,
              'from ≤ to in block order',
              `from at index ${fromInfo.indexInBlock}, to at index ${toInfo.indexInBlock}`
            )
          );
        }
      }
    }
  });
}

/** bracket の順序・交差・句点の内外は、blocks の文書順で比較する。 */
function validateBracketRanges(
  tokens: Token[],
  blocks: Block[],
  marks: Mark[],
  errors: ValidationError[]
): void {
  const tokenIds = new Set(tokens.map((token) => token.id));
  const order = new Map(blocks.flatMap((block) => block.tokenIds).map((id, index) => [id, index]));
  const ranges: { mark: BracketMark; index: number; from: number; to: number }[] = [];
  marks.forEach((mark, index) => {
    if (mark.type !== 'bracket') return;
    if (!tokenIds.has(mark.anchor.from) || !tokenIds.has(mark.anchor.to)) return;
    const from = order.get(mark.anchor.from);
    const to = order.get(mark.anchor.to);
    if (from === undefined || to === undefined) return;
    if (from > to) {
      errors.push(
        createValidationError(
          'INVALID_ANCHOR',
          `marks[${index}].anchor`,
          'bracket anchor.from must not appear after anchor.to in document order'
        )
      );
      return;
    }
    ranges.push({ mark, index, from, to });
  });

  ranges.sort((a, b) => a.from - b.from || a.index - b.index);
  const ends = [...new Set(ranges.map(({ to }) => to))].sort((a, b) => a - b);
  const tree = new Uint32Array(ends.length + 1);
  const lowerBound = (value: number): number => {
    let low = 0;
    let high = ends.length;
    while (low < high) {
      const mid = (low + high) >>> 1;
      if (ends[mid]! < value) low = mid + 1;
      else high = mid;
    }
    return low;
  };
  const countBefore = (value: number): number => {
    let count = 0;
    for (let i = lowerBound(value); i > 0; i -= i & -i) count += tree[i]!;
    return count;
  };
  const crossing = new Set<number>();
  for (let start = 0; start < ranges.length;) {
    let end = start + 1;
    while (end < ranges.length && ranges[end]!.from === ranges[start]!.from) end++;
    // 同じ from の範囲は、問い合わせを終えてから登録する。
    for (let i = start; i < end; i++) {
      const range = ranges[i]!;
      if (countBefore(range.to) > countBefore(range.from)) crossing.add(range.index);
    }
    for (let i = start; i < end; i++) {
      for (let j = lowerBound(ranges[i]!.to) + 1; j < tree.length; j += j & -j) {
        tree[j] = tree[j]! + 1;
      }
    }
    start = end;
  }
  for (const index of [...crossing].sort((a, b) => a - b)) {
    errors.push(
      createValidationError(
        'MARK_CONFLICT',
        `marks[${index}].anchor`,
        'bracket ranges must not cross'
      )
    );
  }

  ranges.sort((a, b) => a.to - b.to || a.from - b.from || a.index - b.index);
  const punctuationConflicts: number[] = [];
  let inside = false;
  for (let i = ranges.length - 1; i >= 0; i--) {
    const range = ranges[i]!;
    if (i === ranges.length - 1 || range.to !== ranges[i + 1]!.to) inside = false;
    if (range.mark.punctuation !== 'outside') inside = true;
    else if (inside) punctuationConflicts.push(range.index);
  }
  for (const index of punctuationConflicts.sort((a, b) => a - b)) {
    errors.push(
      createValidationError(
        'MARK_CONFLICT',
        `marks[${index}].anchor`,
        'an outer bracket cannot put punctuation outside when an inner bracket puts it inside'
      )
    );
  }
}

function validateTokenReferences(
  tokens: Token[],
  marks: Mark[],
  derivations: Derivation[] | undefined,
  errors: ValidationError[]
): void {
  const tokenIdSet = new Set(tokens.map((t) => t.id));

  // Check mark references (anchor or position)
  marks.forEach((mark, index) => {
    if (isPositionBasedMark(mark)) {
      // Position-based mark: check position.after reference if present
      const path = `marks[${index}].position`;
      const position = mark.position;

      if (position.after !== undefined) {
        if (!tokenIdSet.has(position.after)) {
          errors.push(
            createValidationError(
              'UNKNOWN_TOKEN_REF',
              `${path}.after`,
              `Token "${position.after}" not found`,
              'valid token ID',
              position.after
            )
          );
        }
      }
    } else {
      // Anchor-based mark: check anchor references
      const path = `marks[${index}].anchor`;
      if (!tokenIdSet.has(mark.anchor.from)) {
        errors.push(
          createValidationError(
            'UNKNOWN_TOKEN_REF',
            `${path}.from`,
            `Token "${mark.anchor.from}" not found`,
            'valid token ID',
            mark.anchor.from
          )
        );
      }
      if (!tokenIdSet.has(mark.anchor.to)) {
        errors.push(
          createValidationError(
            'UNKNOWN_TOKEN_REF',
            `${path}.to`,
            `Token "${mark.anchor.to}" not found`,
            'valid token ID',
            mark.anchor.to
          )
        );
      }
    }
  });

  // Check derivation results
  derivations?.forEach((derivation, index) => {
    if (derivation.kind === 'readingOrder') {
      derivation.result.forEach((tokenId, itemIndex) => {
        if (!tokenIdSet.has(tokenId)) {
          errors.push(
            createValidationError(
              'UNKNOWN_TOKEN_REF',
              `derivations[${index}].result[${itemIndex}]`,
              `Token "${tokenId}" not found`,
              'valid token ID',
              tokenId
            )
          );
        }
      });
    }
  });
}

// ============================================================================
// ID Uniqueness Validation
// ============================================================================

// ============================================================================
// Mark Conflict Validation
// ============================================================================

/**
 * マーク間の意味的衝突を検出
 *
 * 同一 anchor 上で saidoku と yomigana/okurigana が共存する場合エラー
 * （saidoku は forms[].yomi / forms[].okuri で読み仮名・送り仮名を内包するため）
 */
/**
 * 同じ anchor に同じ種類を 2 つ以上置けない種類。okototen / emphasis / highlight / tateten は
 * 重ねて付ける運用があるため含めない (SKAM-draft §6.1)。
 */
const UNIQUE_PER_ANCHOR: ReadonlySet<string> = new Set([
  'yomigana',
  'okurigana',
  'soegana',
  'okimoji',
  'joji',
  'saidoku',
]);

/** 配列順で 2 件目以降を報告する。saidoku との衝突検査とは独立に判定する */
function validateDuplicateMarks(marks: Mark[], errors: ValidationError[]): void {
  const counts = new Map<string, number>();
  marks.forEach((mark, index) => {
    if (isPositionBasedMark(mark) || !UNIQUE_PER_ANCHOR.has(mark.type)) return;
    const key = `${mark.type}:${mark.anchor.from}:${mark.anchor.to}`;
    const count = (counts.get(key) ?? 0) + 1;
    counts.set(key, count);
    if (count >= 2) {
      errors.push(
        createValidationError(
          'MARK_CONFLICT',
          `marks[${index}]`,
          `Duplicate ${mark.type} on the same anchor (${mark.anchor.from}..${mark.anchor.to})`,
          `at most one ${mark.type} per anchor`,
          mark.type
        )
      );
    }
  });
}

const LINEBREAK_ISSUE_MESSAGES: Record<LinebreakPlacementIssue, string> = {
  'block-start': 'linebreak must follow a token (position.after is required)',
  'block-end': 'linebreak cannot be placed after the last token of a block',
  'inside-unit':
    'linebreak cannot be placed inside an unbreakable unit (tateten group or the range of yomigana, okurigana, soegana, saidoku, okimoji, joji)',
  duplicate: 'Duplicate linebreak at the same position',
};

/** 置けない場所の linebreak を報告する。判定は描画と共有する (`getLinebreakPlacementIssues`) */
function validateLinebreakPlacement(
  blocks: Block[],
  marks: Mark[],
  errors: ValidationError[]
): void {
  for (const [index, issue] of getLinebreakPlacementIssues({ blocks, marks })) {
    errors.push(
      createValidationError(
        'INVALID_LINEBREAK',
        `marks[${index}].position`,
        LINEBREAK_ISSUE_MESSAGES[issue],
        'linebreak between two units of the same block',
        issue
      )
    );
  }
}

function validateMarkConflicts(marks: Mark[], errors: ValidationError[]): void {
  validateDuplicateMarks(marks, errors);
  // anchor-based marks を anchor key でグループ化
  const anchorGroups = new Map<string, { type: string; index: number }[]>();

  marks.forEach((mark, index) => {
    if (!isPositionBasedMark(mark)) {
      const key = `${mark.anchor.from}:${mark.anchor.to}`;
      const group = anchorGroups.get(key);
      if (group) {
        group.push({ type: mark.type, index });
      } else {
        anchorGroups.set(key, [{ type: mark.type, index }]);
      }
    }
  });

  // 各グループ内で saidoku と yomigana/okurigana の衝突を検出
  for (const [, group] of anchorGroups) {
    const hasSaidoku = group.some((m) => m.type === 'saidoku');
    if (!hasSaidoku) continue;

    for (const m of group) {
      if (m.type === 'yomigana') {
        errors.push(
          createValidationError(
            'MARK_CONFLICT',
            `marks[${m.index}]`,
            'yomigana cannot coexist with saidoku on the same anchor (saidoku includes readings via forms[].yomi)',
            'no yomigana with saidoku',
            'yomigana'
          )
        );
      }
      if (m.type === 'okurigana') {
        errors.push(
          createValidationError(
            'MARK_CONFLICT',
            `marks[${m.index}]`,
            'okurigana cannot coexist with saidoku on the same anchor (saidoku includes suffixes via forms[].okuri)',
            'no okurigana with saidoku',
            'okurigana'
          )
        );
      }
    }
  }
}

/**
 * blocks / tokens / marks の ID を 1 つの名前空間として一意性を検査する。
 * XML の xml:id は文書全体で一意なので、種別をまたいだ衝突も許さない。
 * 検査順は blocks → tokens → marks で、2 回目以降の出現を報告する。
 */
function validateUniqueIds(
  blocks: Block[],
  tokens: Token[],
  marks: Mark[],
  errors: ValidationError[]
): void {
  const seen = new Set<string>();
  const check = (id: string, path: string, label: string) => {
    if (seen.has(id)) {
      errors.push(
        createValidationError(
          'DUPLICATE_ID',
          path,
          `Duplicate ${label} ID "${id}"`,
          'unique ID',
          id
        )
      );
    } else {
      seen.add(id);
    }
  };

  blocks.forEach((block, index) => check(block.id, `blocks[${index}].id`, 'block'));
  tokens.forEach((token, index) => check(token.id, `tokens[${index}].id`, 'token'));
  // Mark IDs are optional
  marks.forEach((mark, index) => {
    if (mark.id !== undefined) check(mark.id, `marks[${index}].id`, 'mark');
  });
}

// ============================================================================
// Main Validation Functions
// ============================================================================

function validateRequiredArray(
  input: Record<string, unknown>,
  field: string,
  errors: ValidationError[],
  itemValidator: (item: unknown, index: number, errors: ValidationError[]) => void
): void {
  const value = input[field];
  if (!isArray(value)) {
    errors.push(
      createValidationError(
        'MISSING_FIELD',
        field,
        `${field} is required and must be an array`,
        'array',
        typeof value
      )
    );
  } else {
    value.forEach((item, index) => {
      itemValidator(item, index, errors);
    });
  }
}

function validateDocumentFields(
  input: Record<string, unknown>,
  errors: ValidationError[],
  warnings: ValidationWarning[]
): void {
  // format (required)
  if (input['format'] !== VALID_FORMAT) {
    errors.push(
      createValidationError(
        'INVALID_FORMAT',
        'format',
        `Format must be "${VALID_FORMAT}"`,
        VALID_FORMAT,
        input['format']
      )
    );
  }

  // lang (optional language tag)
  const lang = input['lang'];
  if (lang !== undefined) {
    if (typeof lang !== 'string') {
      errors.push(
        createValidationError(
          'INVALID_TYPE',
          'lang',
          'lang must be a string if provided',
          'string',
          typeof lang
        )
      );
    } else if (!isLanguageTag(lang)) {
      errors.push(
        createValidationError(
          'INVALID_VALUE',
          'lang',
          'lang must be a language tag such as ja or zh-Hant',
          'language tag',
          lang
        )
      );
    }
  }

  validateRequiredArray(input, 'tokens', errors, validateToken);
  validateRequiredArray(input, 'marks', errors, (mark, index, errs) =>
    validateMark(mark, index, errs, warnings)
  );
  validateRequiredArray(input, 'readings', errors, validateReading);

  // blocks (required array with additional empty-document check)
  const blocks = input['blocks'];
  if (!isArray(blocks)) {
    errors.push(
      createValidationError(
        'MISSING_FIELD',
        'blocks',
        'blocks is required and must be an array',
        'array',
        typeof blocks
      )
    );
  } else {
    blocks.forEach((block, index) => {
      validateBlock(block, index, errors);
    });

    const tokens = input['tokens'];
    if (blocks.length === 0 && isArray(tokens) && tokens.length > 0) {
      errors.push(
        createValidationError(
          'INVALID_VALUE',
          'blocks',
          'blocks is empty but tokens is not empty. All tokens must belong to a block.',
          'non-empty blocks',
          'empty blocks with tokens'
        )
      );
    }
  }

  // derivations (optional array)
  const derivations = input['derivations'];
  if (derivations !== undefined) {
    if (!isArray(derivations)) {
      errors.push(
        createValidationError(
          'INVALID_TYPE',
          'derivations',
          'derivations must be an array if provided',
          'array',
          typeof derivations
        )
      );
    } else {
      derivations.forEach((derivation, index) => {
        validateDerivation(derivation, index, errors);
      });
    }
  }
}

const ID_FORM_MESSAGE =
  'This id or reference cannot be written to SKAM-ML: an id is neither an XML NCName nor the automatic form for its position, a highlight ref does not point to a ref mark with a hand-written id, or a hand-written id is on the second or later of the yomigana, okurigana and soegana marks on one anchor. It becomes an error in 0.4.0.';

const XML_UNWRITABLE_CHAR_MESSAGE =
  'This string contains a character that XML 1.0 cannot represent (a control character other than tab, line feed and carriage return, U+FFFE, U+FFFF, or an unpaired surrogate). It becomes an error in 0.4.0.';

const SAIDOKU_READING_OVERLAP_MESSAGE =
  'A yomigana or okurigana range contains a character of a saidoku, but the two anchors are not the same. A saidoku already holds readings and suffixes in forms. It becomes an error in 0.4.0.';

const READING_OVERLAP_MESSAGE =
  'The range of this yomigana, okurigana or soegana shares a character with another one of the same type, and the anchors are not the same. Two readings of one type cannot sit on one character. The renderers draw the first one and skip the later one. It becomes an error in 0.4.0.';

const SAIDOKU_MULTI_TOKEN_MESSAGE =
  'A saidoku anchor spans more than one token. A saidoku reads one character more than once. It becomes an error in 0.4.0.';

/**
 * 再読文字の警告 (`SAIDOKU_READING_OVERLAP`、`SAIDOKU_MULTI_TOKEN`) を集める。
 * anchor が完全に同じ読みと saidoku の組は `MARK_CONFLICT` なのでここでは数えない。
 * saidoku の字の位置の集まりを作り、各読みの範囲の字と突き合わせる (注記の数 × 範囲の字数)。
 */
function collectSaidokuWarnings(doc: SKAMDocument): ValidationWarning[] {
  const warnings: ValidationWarning[] = [];
  const indexMap = buildTokenIndexMap(doc);
  const saidokuPositions = new Set<number>();
  const saidokuAnchors = new Set<string>();
  doc.marks.forEach((mark, index) => {
    if (isPositionBasedMark(mark) || mark.type !== 'saidoku') return;
    const from = indexMap.get(mark.anchor.from);
    const to = indexMap.get(mark.anchor.to);
    if (from === undefined || to === undefined) return;
    saidokuAnchors.add(`${mark.anchor.from}:${mark.anchor.to}`);
    for (let position = from; position <= to; position++) saidokuPositions.add(position);
    if (from !== to) {
      warnings.push({
        kind: SAIDOKU_MULTI_TOKEN,
        path: `marks[${index}]`,
        message: SAIDOKU_MULTI_TOKEN_MESSAGE,
      });
    }
  });
  if (saidokuPositions.size === 0) return warnings;

  doc.marks.forEach((mark, index) => {
    if (isPositionBasedMark(mark)) return;
    if (mark.type !== 'yomigana' && mark.type !== 'okurigana') return;
    // anchor が saidoku と完全に同じ読みは MARK_CONFLICT の誤りで、警告にしない
    if (saidokuAnchors.has(`${mark.anchor.from}:${mark.anchor.to}`)) return;
    const from = indexMap.get(mark.anchor.from);
    const to = indexMap.get(mark.anchor.to);
    if (from === undefined || to === undefined) return;
    for (let position = from; position <= to; position++) {
      if (saidokuPositions.has(position)) {
        warnings.push({
          kind: SAIDOKU_READING_OVERLAP,
          path: `marks[${index}]`,
          message: SAIDOKU_READING_OVERLAP_MESSAGE,
        });
        return;
      }
    }
  });
  return warnings;
}

/**
 * 読みの重なりの警告 (`READING_OVERLAP`) を集める。
 * 種類 (yomigana、okurigana、soegana) ごとに、anchor が同じ範囲を 1 つにまとめた後、
 * ほかの範囲と 1 字でも共有する範囲の注記それぞれに 1 件 (まとめた範囲は最初の注記)。
 * 範囲を始まりで並べ、前までの終わりの最大以下から始まる範囲と、次の範囲が自分の終わり以下から始まる範囲を
 * 重なりありとする (n log n)。anchor が完全に同じ組は `MARK_CONFLICT` なのでここでは数えない。
 */
function collectReadingOverlapWarnings(doc: SKAMDocument): ValidationWarning[] {
  const indexMap = buildTokenIndexMap(doc);
  const byType = new Map<string, { from: number; to: number; markIndex: number }[]>();
  const seen = new Set<string>();
  doc.marks.forEach((mark, markIndex) => {
    if (isPositionBasedMark(mark)) return;
    if (mark.type !== 'yomigana' && mark.type !== 'okurigana' && mark.type !== 'soegana') return;
    const from = indexMap.get(mark.anchor.from);
    const to = indexMap.get(mark.anchor.to);
    if (from === undefined || to === undefined || from > to) return;
    const key = `${mark.type}:${from}:${to}`;
    if (seen.has(key)) return;
    seen.add(key);
    const list = byType.get(mark.type);
    if (list) list.push({ from, to, markIndex });
    else byType.set(mark.type, [{ from, to, markIndex }]);
  });

  const flagged: number[] = [];
  for (const ranges of byType.values()) {
    ranges.sort((a, b) => a.from - b.from || a.to - b.to);
    let maxEnd = -1;
    ranges.forEach((range, i) => {
      const next = ranges[i + 1];
      if (range.from <= maxEnd || (next !== undefined && next.from <= range.to)) {
        flagged.push(range.markIndex);
      }
      maxEnd = Math.max(maxEnd, range.to);
    });
  }
  return flagged
    .sort((a, b) => a - b)
    .map((markIndex) => ({
      kind: READING_OVERLAP,
      path: `marks[${markIndex}]`,
      message: READING_OVERLAP_MESSAGE,
    }));
}

/**
 * 構造の検証を通った文書の警告 (`ID_FORM`、`XML_UNWRITABLE_CHAR`) を集める。
 * 字の text、reading の text、注記の文字列の値と属性、placementHint が対象で、1 つの欄につき 1 件。
 */
function collectIdAndCharWarnings(doc: SKAMDocument): ValidationWarning[] {
  const warnings: ValidationWarning[] = [];

  for (const issue of findIdFormIssues(doc)) {
    warnings.push({ kind: ID_FORM, path: issue.path, message: ID_FORM_MESSAGE });
  }

  for (const issue of findXmlUnwritableChars(doc)) {
    warnings.push({
      kind: XML_UNWRITABLE_CHAR,
      path: issue.path,
      message: XML_UNWRITABLE_CHAR_MESSAGE,
    });
  }
  return warnings;
}

/** 検証の選択肢 */
export interface ValidateOptions {
  /** 既定の束に足す拡張の定義。名前が束と重なれば TypeError */
  extensions?: readonly SKAMExtensionDefinition[];
}

/**
 * SKAMDocument を検証する
 *
 * 同じ位置の複数の kaeri は正しい書き方として許す (marks[] の順につないだ値と同じ意味)。
 * 複数の字の kaeri 値 (`㆒㆑`) と、宣言 (`extensions`) の無い文書の `ext` は、`valid: true` のまま `warnings` に警告を返す。
 *
 * 検証は渡された object を複製しない。`@kanbun-skam/skam-xml-parser` は、この同一性に頼って
 * エラーの path が指す要素を作った SKAM-ML の行と列を引く。
 * ここで返すエラーには `line` / `column` は付かない (parser 経由で検証したときだけ付く)。
 *
 * @param input 検証対象のオブジェクト
 * @param options 検証の選択肢
 * @returns 検証結果
 * @throws {TypeError} `options.extensions` の定義の名前が、重なる、または小文字の英数字でないとき
 */
export function validateSKAMDocument(
  input: unknown,
  options?: ValidateOptions
): ValidationResult<SKAMDocument> {
  const definitions = resolveExtensions(options?.extensions);
  const errors: ValidationError[] = [];
  const warnings: ValidationWarning[] = [];

  // Root object check
  if (!isObject(input)) {
    errors.push(
      createValidationError('INVALID_TYPE', '', 'Input must be an object', 'object', typeof input)
    );
    return { valid: false, errors };
  }

  // Field-level validation
  validateDocumentFields(input, errors, warnings);
  validateExtensionData(input, definitions, errors, warnings);

  // Cross-reference validation (only if basic validation passed)
  const tokens = input['tokens'];
  const blocks = input['blocks'];
  const marks = input['marks'];
  const derivations = input['derivations'];
  if (errors.length === 0 && isArray(tokens) && isArray(marks) && isArray(blocks)) {
    validateUniqueIds(blocks as Block[], tokens as Token[], marks as Mark[], errors);
    validateBlockTokenIntegrity(tokens as Token[], blocks as Block[], errors);
    validateTokenReferences(
      tokens as Token[],
      marks as Mark[],
      isArray(derivations) ? (derivations as Derivation[]) : undefined,
      errors
    );
    validateAnchorBlockConstraints(blocks as Block[], marks as Mark[], errors);
    validateBracketRanges(tokens as Token[], blocks as Block[], marks as Mark[], errors);
    validateMarkConflicts(marks as Mark[], errors);
    validateLinebreakPlacement(blocks as Block[], marks as Mark[], errors);
  }

  if (errors.length > 0) {
    return { valid: false, errors };
  }

  // At this point, all validations passed so we can safely cast
  const document: SKAMDocument = {
    format: input['format'] as SKAMVersion,
    tokens: input['tokens'] as Token[],
    blocks: input['blocks'] as Block[],
    marks: input['marks'] as Mark[],
    readings: input['readings'] as Reading[],
  };

  if (input['lang'] !== undefined) {
    document.lang = input['lang'] as string;
  }

  if (input['derivations'] !== undefined) {
    document.derivations = input['derivations'] as Derivation[];
  }

  if (input['extensions'] !== undefined) {
    document.extensions = input['extensions'] as string[];
  }

  if (input['extensionsRequired'] !== undefined) {
    document.extensionsRequired = input['extensionsRequired'] as string[];
  }

  if (input['ext'] !== undefined) {
    document.ext = input['ext'] as Record<string, unknown>;
  }

  if (input['custom'] !== undefined) {
    document.custom = input['custom'] as Record<string, unknown>;
  }

  warnings.push(...collectIdAndCharWarnings(document));
  warnings.push(...collectSaidokuWarnings(document));
  warnings.push(...collectReadingOverlapWarnings(document));

  return warnings.length > 0 ? { valid: true, document, warnings } : { valid: true, document };
}

/**
 * 型ガード: SKAMDocument かどうか判定
 *
 * 同じ位置の複数の kaeri は正しい書き方として許す。
 *
 * @param input 判定対象
 * @returns SKAMDocument の場合 true
 */
export function isSKAMDocument(input: unknown, options?: ValidateOptions): input is SKAMDocument {
  return validateSKAMDocument(input, options).valid;
}

/**
 * アサーション: SKAMDocument でなければ例外
 *
 * @param input 検証対象
 * @throws {SKAMValidationError} 検証失敗時
 */
export function assertSKAMDocument(
  input: unknown,
  options?: ValidateOptions
): asserts input is SKAMDocument {
  const result = validateSKAMDocument(input, options);
  if (!result.valid) {
    throw new SKAMValidationError(result.errors);
  }
}
