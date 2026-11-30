/**
 * Loss contract for SKAM-ML stringification.
 *
 * `unrepresentable` = SKAM-ML intentionally does not describe it (or it is invalid JSON anyway).
 * `unsupported` = SKAM-ML v0.1 has no notation for it yet; a later spec revision could add one.
 *
 * `ASCII_WHITESPACE_TOKEN`, `MULTI_GRAPHEME_TOKEN`, `EXT`, `PLACEMENT_HINT` and the value case of
 * `UNKNOWN_EXTENSION` are no longer produced: `<skam:t>` and the skam:ext / skam:custom / placement-hint
 * attributes write them. `PARTIAL_OVERLAP` and `CONFLICTING_MARKS` are no longer produced for a document that
 * has no error and no warning from the validator: ranges that cannot be nested are written as pairs of empty
 * elements, and several okototen marks on one anchor are written nested. `UNNESTABLE_OVERLAP` is produced only for
 * the saidoku cases that the validator warns about (SAIDOKU_READING_OVERLAP, SAIDOKU_MULTI_TOKEN), and
 * `UNKNOWN_EXTENSION` only for an extension whose name is not a valid extension name, or a required extension that
 * is not known. The values stay in the type so existing `switch` statements keep compiling.
 */
export type StringifyLossCode =
  | 'DERIVATIONS'
  | 'ASCII_WHITESPACE_TOKEN'
  | 'MULTI_GRAPHEME_TOKEN'
  | 'BLOCK_START_KAERI'
  | 'BLOCK_START_LINEBREAK'
  | 'DANGLING_REFERENCE'
  | 'CROSS_BLOCK_ANCHOR'
  | 'PARTIAL_OVERLAP'
  | 'UNNESTABLE_OVERLAP'
  | 'CONFLICTING_MARKS'
  | 'EXT'
  | 'UNKNOWN_EXTENSION'
  | 'PLACEMENT_HINT'
  | 'ID_FORM'
  /** In lossy output, each character XML 1.0 cannot represent is replaced with U+FFFD. */
  | 'XML_UNWRITABLE_CHAR'
  // Codes may be added later, so exhaustive switches need a default branch.
  | (string & {});

export interface StringifyLoss {
  category: 'unrepresentable' | 'unsupported';
  code: StringifyLossCode;
  /** JSON Pointer (RFC 6901) to the field or element that could not be written */
  path: string;
  markId?: string;
  message: string;
}

/** The brand key string is a contract (ADR-033 KD10): changing it breaks detection across copies of different versions. */
const STRINGIFY_ERROR_BRAND = Symbol.for('@kanbun-skam/skam-xml-stringify/SKAMXMLStringifyError');

export class SKAMXMLStringifyError extends Error {
  readonly losses: readonly StringifyLoss[];

  constructor(losses: readonly StringifyLoss[]) {
    super(
      `SKAM-ML cannot represent ${losses.length} item(s): ${losses
        .slice(0, 3)
        .map((l) => `${l.path} ${l.code}`)
        .join(', ')}`
    );
    this.name = 'SKAMXMLStringifyError';
    this.losses = losses;
  }

  /**
   * Duplicated installs and other realms (iframes) yield distinct classes, so plain instanceof is false.
   * The Symbol.for registry is shared across realms of one agent, so detect by brand (ADR-033 KD10).
   * For a subclass, fall back to ordinary instanceof so base instances do not match.
   */
  static override [Symbol.hasInstance](value: unknown): boolean {
    if (this !== SKAMXMLStringifyError) {
      return Function.prototype[Symbol.hasInstance].call(this, value);
    }
    try {
      if ((typeof value !== 'object' && typeof value !== 'function') || value === null)
        return false;
      return (value as Record<symbol, unknown>)[STRINGIFY_ERROR_BRAND] === true;
    } catch {
      // A throwing getter or Proxy must not make the check throw
      return false;
    }
  }
}

// The brand is a prototype getter: not an own property, so it stays out of enumeration and JSON
Object.defineProperty(SKAMXMLStringifyError.prototype, STRINGIFY_ERROR_BRAND, {
  get: () => true,
  enumerable: false,
  configurable: true,
});

/** Sort key. Document-level losses use blockIndex = -1; fieldOrder breaks ties at the same position (ext=0, derivations=1). */
export interface LossSortKey {
  blockIndex: number;
  tokenIndex: number;
  markIndex: number;
  fieldOrder: number;
}

/**
 * Losses are recorded while converting (so detection can never disagree with output),
 * then sorted into document order for a deterministic result.
 */
export class LossCollector {
  private readonly items: { loss: StringifyLoss; key: LossSortKey }[] = [];

  add(loss: StringifyLoss, key: LossSortKey): void {
    this.items.push({ loss, key });
  }

  /** Array.prototype.sort is stable (ES2019), so equal keys keep their recording order. */
  sorted(): StringifyLoss[] {
    return [...this.items]
      .sort(
        (a, b) =>
          a.key.blockIndex - b.key.blockIndex ||
          a.key.tokenIndex - b.key.tokenIndex ||
          a.key.markIndex - b.key.markIndex ||
          a.key.fieldOrder - b.key.fieldOrder
      )
      .map((x) => x.loss);
  }
}
