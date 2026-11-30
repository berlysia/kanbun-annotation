---
'@kanbun-skam/skam': patch
'@kanbun-skam/skam-xml-parser': patch
'@kanbun-skam/skam-xml-stringify': patch
'@kanbun-skam/skam-html-renderer': patch
'@kanbun-skam/skam-canvas-renderer': patch
'@kanbun-skam/skam-web-component': patch
---

The canvas renderer draws brackets in their vertical forms. A bracket with a vertical presentation form (「 as ﹁, 『 as ﹃, （ as ︵ and so on) is drawn in that form; any other bracket character that lies sideways in vertical text (such as `<`) is rotated a quarter turn around the centre of its box, and an upright one (such as a kanji) is drawn as is. Before this change, brackets were drawn in their horizontal forms and overlapped the neighbouring characters. If you load the font yourself, include the vertical forms U+FE35 to U+FE44 in the text you pass to `document.fonts.load`, or the browser draws them in a fallback font.

The SKAM-ML parser reports a `skam:span` whose `type` it does not know through `onWarning` with `code: 'UNKNOWN_SPAN_TYPE'`, once per span, and keeps its characters. The span itself is not kept, so reading a document with a newer span type and writing it back with this version still drops that span. Versions released before this one drop such a span without any notice, including the `bracket` span. The web component logs parser warnings with one `console.warn` per parse (at most 20 listed).

`stringify` with `lossy: true` no longer writes characters that XML 1.0 cannot represent. Each such character is written as U+FFFD and reported as an `XML_UNWRITABLE_CHAR` loss. The check now also covers the document `lang`, the `kind` of a reading, and attribute values returned by an extension's `writeXmlAttributes`, so the default `lossy: false` throws for those fields too.
