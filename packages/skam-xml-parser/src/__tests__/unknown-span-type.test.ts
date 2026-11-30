import { describe, it, expect } from 'vitest';
import { parse, type ParseWarning } from '../index.js';

const wrap = (inner: string) =>
  `<skam:doc xmlns:skam="urn:skam:1"><skam:body><skam:block>${inner}</skam:block></skam:body></skam:doc>`;

const collect = (xml: string, options: { validate?: boolean } = {}) => {
  const warnings: ParseWarning[] = [];
  const doc = parse(xml, { ...options, onWarning: (w) => warnings.push(w), trackPositions: true });
  return { doc, warnings };
};

const textOf = (doc: ReturnType<typeof parse>) => doc.tokens.map((t) => t.text).join('');

describe('span with an unknown type', () => {
  it('keeps the characters, makes no mark and warns once', () => {
    const { doc, warnings } = collect(wrap('<skam:span type="futuretype">學而</skam:span>時'));
    expect(textOf(doc)).toBe('學而時');
    expect(doc.marks).toHaveLength(0);
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toMatchObject({ code: 'UNKNOWN_SPAN_TYPE', name: 'skam:span', line: 1 });
    expect(warnings[0]!.column).toBeGreaterThan(0);
    expect(warnings[0]!.message).toContain('"futuretype"');
  });

  it('warns once for a pair, at the start element', () => {
    const { doc, warnings } = collect(
      wrap('<skam:span type="futuretype" sID="a"/>學<skam:span eID="a"/>')
    );
    expect(textOf(doc)).toBe('學');
    expect(doc.marks).toHaveLength(0);
    expect(warnings).toHaveLength(1);
    expect(warnings[0]!.code).toBe('UNKNOWN_SPAN_TYPE');
  });

  it('still reads known marks inside', () => {
    const { doc, warnings } = collect(
      wrap('<skam:span type="futuretype"><skam:span type="emphasis">學</skam:span></skam:span>')
    );
    expect(doc.marks.filter((m) => m.type === 'emphasis')).toHaveLength(1);
    expect(doc.marks).toHaveLength(1);
    expect(warnings).toHaveLength(1);
  });

  it('returns the same document without onWarning and does not throw', () => {
    const xml = wrap('<skam:span type="futuretype">學而</skam:span>時');
    const withHandler = collect(xml).doc;
    const without = parse(xml, { trackPositions: true });
    expect(without).toEqual(withHandler);
  });

  it('warns also with validate: false', () => {
    const { warnings } = collect(wrap('<skam:span type="futuretype">學</skam:span>'), {
      validate: false,
    });
    expect(warnings).toHaveLength(1);
  });

  it('does not warn for a known type', () => {
    const { warnings } = collect(wrap('<skam:span type="emphasis">學</skam:span>'));
    expect(warnings).toHaveLength(0);
  });
});
