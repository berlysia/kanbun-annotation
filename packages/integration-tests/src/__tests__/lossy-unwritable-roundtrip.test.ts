import { describe, expect, it } from 'vitest';
import type { SKAMDocument } from '@kanbun-skam/skam';
import { parse } from '@kanbun-skam/skam-xml-parser';
import { stringify } from '@kanbun-skam/skam-xml-stringify';

describe('lossy unwritable character roundtrip', () => {
  const REPLACEMENT = String.fromCharCode(0xfffd);
  const base: SKAMDocument = {
    format: 'skam@0.1',
    tokens: [{ id: 'b#1#1', text: '學' }],
    blocks: [{ id: 'b#1', tokenIds: ['b#1#1'] }],
    marks: [],
    readings: [],
  };

  it('preserves the token when its only character is unwritable', () => {
    const doc = { ...base, tokens: [{ id: 'b#1#1', text: String.fromCharCode(1) }] };
    const result = parse(stringify(doc, { lossy: true }), { validate: true });
    expect(result.tokens.map((token) => token.text)).toEqual([REPLACEMENT]);
  });

  it('replaces unwritable characters in bracket role and reading text', () => {
    const doc: SKAMDocument = {
      ...base,
      marks: [
        {
          type: 'bracket',
          anchor: { from: 'b#1#1', to: 'b#1#1' },
          open: '「',
          close: '」',
          role: 'q' + String.fromCharCode(1),
        },
      ],
      readings: [{ kind: 'kakikudashi', text: 'ま' + String.fromCharCode(0xd800) }],
    };
    const xml = stringify(doc, { lossy: true });
    const result = parse(xml, { validate: true });
    expect(result.marks.find((mark) => mark.type === 'bracket')).toMatchObject({
      role: 'q' + REPLACEMENT,
    });
    expect(result.readings[0]?.text).toBe('ま' + REPLACEMENT);
  });

  it('preserves JSON custom values', () => {
    const doc = { ...base, custom: { value: String.fromCharCode(0xffff) } };
    expect(parse(stringify(doc), { validate: true }).custom).toEqual(doc.custom);
  });
});
