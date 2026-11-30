/**
 * テキスト描画ヘルパー（縦書き用）
 *
 * CJK 文字は書記素 (IVS・結合文字は基底の字と一組) ごとに fillText で描画する。
 * code point ごとに描くと、異体字セレクタだけが別の位置に描かれる。
 *
 * textBaseline: 'alphabetic' を使用し、em ascent で Y 座標を補正する。
 * Safari は textBaseline: 'top' の解釈が Chrome/Firefox と異なり、
 * 数ピクセル分文字が下にずれるため、ブラウザ間で一貫した 'alphabetic' を基準とする。
 * em ascent は ideographic baseline との差分で算出し、Safari では CJK 標準比率にフォールバック。
 */

import { splitGraphemes } from '@kanbun-skam/skam';
import type { CanvasRenderingContext2DLike } from './canvas-context.js';

/**
 * 横書き用括弧 → 縦書き用 Presentation Form への置換マップ。
 *
 * Canvas API は OpenType vert feature を適用しないため、
 * CJK 括弧類は横書きグリフのまま描画される。
 * ブラウザの writing-mode: vertical-rl では自動でグリフが切り替わるが、
 * Canvas では Unicode の Vertical Presentation Forms (U+FE30–FE4F) に
 * 手動で置換する必要がある。
 *
 * 参照: https://www.unicode.org/charts/nameslist/n_FE30.html
 */
const VERTICAL_FORM_MAP: ReadonlyMap<string, string> = new Map([
  // U+FF08/FF09 全角丸括弧 → U+FE35/FE36
  ['（', '︵'],
  ['）', '︶'],
  // U+3014/3015 亀甲括弧 → U+FE39/FE3A
  ['〔', '︹'],
  ['〕', '︺'],
  // U+3010/3011 隅付き括弧 → U+FE3B/FE3C
  ['【', '︻'],
  ['】', '︼'],
  // U+300A/300B 二重山括弧 → U+FE3D/FE3E
  ['《', '︽'],
  ['》', '︾'],
  // U+3008/3009 山括弧 → U+FE3F/FE40
  ['〈', '︿'],
  ['〉', '﹀'],
  // U+300C/300D 鉤括弧 → U+FE41/FE42
  ['「', '﹁'],
  ['」', '﹂'],
  // U+300E/300F 二重鉤括弧 → U+FE43/FE44
  ['『', '﹃'],
  ['』', '﹄'],
]);

/**
 * 縦書き用グリフへの置換が必要な文字か判定する。
 */
export function getVerticalForm(char: string): string | undefined {
  return VERTICAL_FORM_MAP.get(char);
}

/** Latin-1 のうち、UAX #50 で縦書きでも正立する (Vertical_Orientation=U) 字 */
const UPRIGHT_LATIN1: ReadonlySet<number> = new Set([
  0xa7, 0xa9, 0xae, 0xb1, 0xbc, 0xbd, 0xbe, 0xd7, 0xf7,
]);

/**
 * 縦書きで横に倒して描く字か。UAX #50 の表を持たず、書記素の最初の code point で近似する:
 * U+1100 より前 (ラテン文字、記号の多く) は倒し、Latin-1 の正立の字と U+1100 以降 (漢字、仮名、全角) は正立とする。
 * 表を丸ごと持つと、読み仮名や句読点の描画も同じ表に寄せることになり、変更が括弧の外へ広がる
 */
export function isSidewaysInVertical(grapheme: string): boolean {
  const codePoint = grapheme.codePointAt(0);
  if (codePoint === undefined) return false;
  return codePoint < 0x1100 && !UPRIGHT_LATIN1.has(codePoint);
}

/**
 * 括弧を 1 字、縦書きの向きで描く。縦書き用の字形がある字は置き換え、横に倒す字は字の箱の中心で時計回りに 90 度回す。
 * どちらでもない字 (漢字など) はそのまま描く
 */
export function drawVerticalBracket(
  ctx: CanvasRenderingContext2DLike,
  text: string,
  x: number,
  y: number,
  fontSize: number,
  color: string,
  fontFamily: string,
  emAscentRatio?: number
): void {
  const verticalForm = getVerticalForm(text);
  if (verticalForm !== undefined || !isSidewaysInVertical(text)) {
    drawChar(ctx, verticalForm ?? text, x, y, fontSize, color, fontFamily, emAscentRatio);
    return;
  }
  const ascent = getFontAscent(ctx, fontSize, fontFamily, emAscentRatio);
  ctx.save();
  ctx.font = `${fontSize}px ${fontFamily}`;
  ctx.fillStyle = color;
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'center';
  ctx.translate(x, y + fontSize / 2);
  ctx.rotate(Math.PI / 2);
  ctx.fillText(text, 0, -fontSize / 2 + ascent);
  ctx.restore();
}

/**
 * 縦中横判定: 半角括弧付き1文字 or 2文字以下の半角文字
 *
 * HTML レンダラーの shouldApplyTateChuYoko と同等のロジック。
 * 全角括弧で囲まれた全角文字（例: "（イ）"）は縦中横不要。
 */
export function shouldApplyTateChuYoko(text: string): boolean {
  // 半角丸括弧または角括弧で囲まれた1文字の場合
  if (/^[([][A-Za-z0-9][)\]]$/.test(text)) {
    return true;
  }
  // 2文字以下の半角文字の場合（印字可能ASCII: 0x20-0x7E）
  if (/^[\x20-\x7E]{1,2}$/.test(text)) {
    return true;
  }
  return false;
}

/**
 * em ascent のキャッシュ。キー → em ascent 値。
 * textBaseline: 'alphabetic' 使用時に、em box 上端からのオフセットとして使用する。
 */
const emAscentCache = new Map<string, number>();

/**
 * CJK フォントの標準 sTypoAscender 比率。
 * Noto Serif JP, Source Han Serif 等の主要 CJK フォントは
 * sTypoAscender=880, UPM=1000 (比率 0.88) を使用する。
 */
const CJK_DEFAULT_ASCENT_RATIO = 0.88;

/**
 * em box 上端から alphabetic baseline までの距離（em ascent）を算出する。
 *
 * textBaseline の解釈はブラウザ間で異なる：
 * - 'top': Safari では font bbox top、Chrome/Firefox では em box top 付近（ただし微差あり）
 * - 'alphabetic': 全ブラウザで一致（最も安定した baseline）
 * - 'ideographic': Chrome/Firefox では em box bottom、Safari では font bbox bottom
 *
 * そのため 'alphabetic' を描画 baseline とし、'ideographic' との差分で
 * em descent を算出、fontSize - emDescent = emAscent を得る。
 * Safari では 'ideographic' が font bbox bottom と同一になるバグがあるため、
 * fontBoundingBoxDescent(ideographic) ≈ 0 で検知し CJK 標準比率にフォールバックする。
 */
function getFontAscent(
  ctx: CanvasRenderingContext2DLike,
  fontSize: number,
  fontFamily: string,
  emAscentRatio?: number
): number {
  const fontStr = `${fontSize}px ${fontFamily}`;
  const cacheKey = emAscentRatio != null ? `${fontStr}@${emAscentRatio}` : fontStr;
  const cached = emAscentCache.get(cacheKey);
  if (cached !== undefined) return cached;

  let emAscent: number;

  if (emAscentRatio != null) {
    // ユーザー指定の比率を使用（フォントの sTypoAscender / unitsPerEm）
    emAscent = fontSize * emAscentRatio;
  } else {
    const prevFont = ctx.font;
    const prevBaseline = ctx.textBaseline;
    ctx.font = fontStr;

    // ideographic baseline と alphabetic baseline の fontBoundingBoxAscent 差から em descent を算出。
    // em descent = fontAscent(ideographic) - fontAscent(alphabetic)
    // em ascent = fontSize - em descent
    ctx.textBaseline = 'ideographic';
    const mIdeo = ctx.measureText('国');
    ctx.textBaseline = 'alphabetic';
    const mAlpha = ctx.measureText('国');

    ctx.font = prevFont;
    ctx.textBaseline = prevBaseline;

    const fontAscentIdeo = mIdeo.fontBoundingBoxAscent;
    const fontAscentAlpha = mAlpha.fontBoundingBoxAscent;
    const fontDescentIdeo = mIdeo.fontBoundingBoxDescent;

    if (
      fontAscentIdeo != null &&
      fontAscentAlpha != null &&
      fontDescentIdeo != null &&
      // Safari 検知: ideographic の fontDescent ≈ 0 は ideographic = font bbox bottom を意味する
      fontDescentIdeo > 1
    ) {
      const emDescent = fontAscentIdeo - fontAscentAlpha;
      emAscent = fontSize - emDescent;
    } else {
      // Safari フォールバック: CJK フォントの標準比率を使用
      emAscent = fontSize * CJK_DEFAULT_ASCENT_RATIO;
    }
  }

  emAscentCache.set(cacheKey, emAscent);
  return emAscent;
}

/**
 * 単一文字を描画する
 */
export function drawChar(
  ctx: CanvasRenderingContext2DLike,
  char: string,
  x: number,
  y: number,
  fontSize: number,
  color: string,
  fontFamily: string,
  emAscentRatio?: number
): void {
  const ascent = getFontAscent(ctx, fontSize, fontFamily, emAscentRatio);
  ctx.save();
  ctx.font = `${fontSize}px ${fontFamily}`;
  ctx.fillStyle = color;
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'center';
  ctx.fillText(char, x, y + ascent);
  ctx.restore();
}

/**
 * 注釈テキスト（ruby, okurigana 等）を縦書きで描画する。
 * 各文字を個別に上→下へ配置する。
 */
export function drawVerticalText(
  ctx: CanvasRenderingContext2DLike,
  text: string,
  x: number,
  y: number,
  fontSize: number,
  color: string,
  fontFamily: string,
  emAscentRatio?: number,
  charAdvance?: number
): void {
  const ascent = getFontAscent(ctx, fontSize, fontFamily, emAscentRatio);
  ctx.save();
  ctx.font = `${fontSize}px ${fontFamily}`;
  ctx.fillStyle = color;
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'center';

  const advance = charAdvance ?? fontSize;
  let currentY = y;
  for (const char of splitGraphemes(text)) {
    // 縦書きの字形への置き換えは、書記素がそのまま表に合うときだけ効く (括弧に結合文字が付けば原形のまま描く)
    const verticalForm = getVerticalForm(char);
    ctx.fillText(verticalForm ?? char, x, currentY + ascent);
    currentY += advance;
  }
  ctx.restore();
}

/**
 * 句読点文字を縦書き位置に補正して描画する。
 *
 * Canvas API は横書きグリフのみ描画する。CJK 句読点（。、）の横書きグリフは
 * em box の左下に字形があるが、縦書きでは右上に移動する（OpenType vert feature）。
 * ブラウザの writing-mode: vertical-rl はこのグリフ切り替えを自動で行うが、
 * Canvas では手動でオフセット補正する必要がある。
 *
 * 横書きグリフの字形は em box 中心から左下に約半 em 偏っているため、
 * em box を (+fontSize/2, -fontSize/2) シフトして右上に移す。
 */
export function drawKutotenText(
  ctx: CanvasRenderingContext2DLike,
  text: string,
  x: number,
  y: number,
  fontSize: number,
  color: string,
  fontFamily: string,
  emAscentRatio?: number
): void {
  const ascent = getFontAscent(ctx, fontSize, fontFamily, emAscentRatio);
  ctx.save();
  ctx.font = `${fontSize}px ${fontFamily}`;
  ctx.fillStyle = color;
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'center';

  const offset = fontSize / 2;
  let currentY = y;
  for (const char of splitGraphemes(text)) {
    ctx.fillText(char, x + offset, currentY - offset + ascent);
    currentY += fontSize;
  }
  ctx.restore();
}

/**
 * 縦中横テキストを描画する。
 * テキスト全体を横書きで1行に描画する（ref括弧等）。
 * y 座標はテキストブロックの上端。
 */
export function drawTateChuYokoText(
  ctx: CanvasRenderingContext2DLike,
  text: string,
  x: number,
  y: number,
  fontSize: number,
  color: string,
  fontFamily: string,
  emAscentRatio?: number
): void {
  const ascent = getFontAscent(ctx, fontSize, fontFamily, emAscentRatio);
  ctx.save();
  ctx.font = `${fontSize}px ${fontFamily}`;
  ctx.fillStyle = color;
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'center';
  // テキスト全体を1つの fillText で横書き描画
  ctx.fillText(text, x, y + ascent);
  ctx.restore();
}
