import { afterEach, describe, expect, it, vi } from 'vitest';
import { parse } from '@kanbun-skam/skam-xml-parser';
import { mount } from '@kanbun-skam/skam-html-renderer';
import { SkamRendererElement } from '../skam-renderer.js';

vi.mock('@kanbun-skam/skam-html-renderer', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@kanbun-skam/skam-html-renderer')>();
  return { ...actual, mount: vi.fn(actual.mount) };
});
if (!customElements.get('skam-renderer'))
  customElements.define('skam-renderer', SkamRendererElement);

const attribute = (value: string) =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
function xml(open: string, close: string, role: string): string {
  return `<skam:doc xmlns:skam="urn:skam:1"><skam:body><skam:block><skam:span type="bracket" open="${attribute(open)}" close="${attribute(close)}" role="${attribute(role)}">天地</skam:span></skam:block></skam:body></skam:doc>`;
}
async function mounted(source: string): Promise<SkamRendererElement> {
  const el = document.createElement('skam-renderer') as SkamRendererElement;
  const rendered = vi.fn();
  const error = vi.fn();
  el.addEventListener('skam-render', rendered);
  el.addEventListener('skam-error', error);
  el.xmlContent = source;
  document.body.append(el);
  await vi.waitFor(() => expect(rendered.mock.calls.length + error.mock.calls.length).toBe(1));
  expect(error).not.toHaveBeenCalled();
  expect(el.shadowRoot!.querySelector('[role="alert"]')).toBeNull();
  return el;
}
function shape(root: Element): string[] {
  return Array.from(root.querySelectorAll('*'), (el) => {
    let depth = 0;
    for (let parent = el.parentElement; parent && parent !== root; parent = parent.parentElement)
      depth++;
    return `${depth}:${el.tagName}[${Array.from(el.attributes, (attr) => attr.name)
      .sort()
      .join(',')}] class=${el.className} style=${el.getAttribute('style') ?? ''}`;
  });
}
afterEach(() => {
  document.body.replaceChildren();
  vi.mocked(mount).mockClear();
});

describe('bracket through Web Component parse and mount', () => {
  it.each(['" onload="x" <img src=x onerror=y>', "';}</style><script>x</script>"])(
    'keeps markup as text with unchanged structure and shadow CSS (%s)',
    async (role) => {
      const benign = await mounted(xml('「', '」', 'quote'));
      const source = xml('<', '&', role);
      // parse の既定の検証を通る値で、実際の mount 経路を検査する
      expect(parse(source).marks).toContainEqual(
        expect.objectContaining({ type: 'bracket', open: '<', close: '&', role })
      );
      const hostile = await mounted(source);
      expect(mount).toHaveBeenCalledTimes(2);
      const content = hostile.shadowRoot!.getElementById('content')!;
      expect(content.querySelector('.skam-bracket-open')?.textContent).toBe('<');
      expect(content.querySelector('.skam-bracket-close')?.textContent).toBe('&');
      expect(shape(content)).toEqual(shape(benign.shadowRoot!.getElementById('content')!));
      expect(
        Array.from(hostile.shadowRoot!.querySelectorAll('style'), (el) => el.textContent)
      ).toEqual(Array.from(benign.shadowRoot!.querySelectorAll('style'), (el) => el.textContent));
      expect(content.querySelector('img, script, [onload], [onerror]')).toBeNull();
    }
  );
});
