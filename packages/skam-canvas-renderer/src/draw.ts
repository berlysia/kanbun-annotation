/**
 * Pass 3: DocumentLayout -> Canvas draw calls
 *
 * 描画順: 背景 -> ベーステキスト -> 注釈
 */

import type { CanvasRenderingContext2DLike } from './canvas-context.js';
import { splitGraphemes } from '@kanbun-skam/skam';
import type { DocumentLayout, SlotLayout, ResolvedOptions } from './types.js';
import {
  drawChar,
  drawVerticalBracket,
  drawVerticalText,
  drawTateChuYokoText,
  drawKutotenText,
} from './draw-text.js';
import { drawHighlightLine, drawOkototen } from './draw-marks.js';

/**
 * Pass 3: DocumentLayout を Canvas に描画する
 */
export function draw(
  ctx: CanvasRenderingContext2DLike,
  documentLayout: DocumentLayout,
  options: ResolvedOptions
): void {
  // 1. Background
  if (options.backgroundColor && options.backgroundColor !== 'transparent') {
    ctx.save();
    ctx.fillStyle = options.backgroundColor;
    ctx.fillRect(0, 0, documentLayout.width, documentLayout.height);
    ctx.restore();
  }

  // 2. For each column -> each child (token or tateten-separator)
  for (const column of documentLayout.columns) {
    for (const child of column.children) {
      if (child.type === 'tateten-separator') {
        // Draw tateten separator character (〼 U+3190)。拡張 (出題の印) が隠す記号と kaeri は描かない
        if (!child.hidden) {
          drawChar(
            ctx,
            '\u3190',
            child.x,
            child.y,
            child.fontSize,
            options.textColor,
            options.fontFamily,
            options.emAscentRatio
          );
        }
        // Draw kaeri on separator if present
        if (!child.kaeriHidden) drawSlotIfPresent(ctx, child.kaeri, options);
        continue;
      }

      for (const slot of child.slots.bracketOpens ?? []) drawBracket(ctx, slot, options);

      // Draw base character
      drawChar(
        ctx,
        child.baseChar,
        child.x,
        child.y,
        options.fontSize,
        options.textColor,
        options.fontFamily,
        options.emAscentRatio
      );

      // Draw slots（拡張 (出題の印) が隠す slot は、場所を測った後で描かない）
      const hidden = child.hiddenSlots;
      const visible = (slot: NonNullable<typeof hidden>[number], layout?: SlotLayout) =>
        hidden?.includes(slot) ? undefined : layout;
      drawSlotIfPresent(ctx, visible('ruby', child.slots.ruby), options);
      drawSlotIfPresent(ctx, visible('okuri', child.slots.okuri), options);
      drawSlotIfPresent(ctx, visible('soegana', child.slots.soegana), options);
      drawSlotIfPresent(ctx, visible('kaeri', child.slots.kaeri), options);
      for (const slot of child.slots.bracketClosesBefore ?? []) drawBracket(ctx, slot, options);
      drawKutotenSlotIfPresent(ctx, visible('kutoten', child.slots.kutoten), options);
      for (const slot of child.slots.bracketClosesAfter ?? []) drawBracket(ctx, slot, options);
      drawSlotIfPresent(ctx, child.slots.emphasis, options);
      drawSlotIfPresent(ctx, visible('saidokuUnder', child.slots.saidokuUnder), options);
      drawSlotIfPresent(ctx, visible('saidokuOkuri2', child.slots.saidokuOkuri2), options);
      drawSlotIfPresent(ctx, child.slots.ref, options);
      for (const dot of child.okototen ?? []) {
        if (!dot.hidden) drawOkototen(ctx, dot, options.textColor);
      }
    }

    // 3. Highlight lines + highlight-ref labels
    if (column.highlightLines) {
      for (const hl of column.highlightLines) {
        drawHighlightLine(ctx, hl, options.textColor);
        drawSlotIfPresent(ctx, hl.refLayout, options);
      }
    }
  }
}

/**
 * 括弧を縦書きの向きで描く。canvas は OpenType の vert を使わないので、横書きの字形のまま描くと
 * 配置が前提にするインクの位置 (開きは字の箱の下半分、閉じは上半分) と合わない
 */
function drawBracket(
  ctx: CanvasRenderingContext2DLike,
  slot: SlotLayout,
  options: ResolvedOptions
): void {
  drawVerticalBracket(
    ctx,
    slot.text,
    slot.x,
    slot.y,
    slot.fontSize,
    options.textColor,
    options.fontFamily,
    options.emAscentRatio
  );
}

function drawKutotenSlotIfPresent(
  ctx: CanvasRenderingContext2DLike,
  slot: SlotLayout | undefined,
  options: ResolvedOptions
): void {
  if (!slot) return;
  // 括弧と字間を共有するときだけ、句読点を半角送りで描く
  const parts = slot.charAdvance === undefined ? [slot.text] : splitGraphemes(slot.text);
  parts.forEach((text, index) => {
    drawKutotenText(
      ctx,
      text,
      slot.x,
      slot.y + index * (slot.charAdvance ?? slot.fontSize),
      slot.fontSize,
      options.textColor,
      options.fontFamily,
      options.emAscentRatio
    );
  });
}

function drawSlotIfPresent(
  ctx: CanvasRenderingContext2DLike,
  slot: SlotLayout | undefined,
  options: ResolvedOptions
): void {
  if (!slot) return;
  if (slot.tateChuYoko) {
    drawTateChuYokoText(
      ctx,
      slot.text,
      slot.x,
      slot.y,
      slot.fontSize,
      options.textColor,
      options.fontFamily,
      options.emAscentRatio
    );
  } else {
    drawVerticalText(
      ctx,
      slot.text,
      slot.x,
      slot.y,
      slot.fontSize,
      options.textColor,
      options.fontFamily,
      options.emAscentRatio,
      slot.charAdvance
    );
  }
}
