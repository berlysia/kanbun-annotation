---
'@kanbun-skam/skam': minor
'@kanbun-skam/skam-xml-parser': minor
'@kanbun-skam/skam-xml-stringify': minor
'@kanbun-skam/skam-html-renderer': minor
'@kanbun-skam/skam-canvas-renderer': minor
'@kanbun-skam/skam-web-component': minor
---

Add the `bracket` mark for brackets such as 「」 and 『』 that textbooks and exam papers add to kanbun. A bracket keeps the printed opening and closing characters (`open`, `close`), an optional open-vocabulary `role` (`quote`, `title`, `note`, `emphasis`, `term`, or any other non-empty string), whether the punctuation after its last character sits inside or outside the closing bracket (`punctuation`), and whether the opening bracket repeats at the start of each paragraph (`reopen`). Only `bracket` may span blocks.

SKAM-ML writes it as `<skam:span type="bracket" open="「" close="」">`; a bracket that spans blocks is written as an `sID`/`eID` pair across `skam:block`. The HTML and canvas renderers draw a full-size bracket in the column centre with a half-em advance in the gap between characters, together with the punctuation, so the characters of the text keep their positions when the letter-spacing leaves room.

`MarkType` gains `'bracket'`, and `AIRTokenSlots` gains `bracketOpens`, `bracketClosesBefore` and `bracketClosesAfter`. Code that switches exhaustively over `MarkType` needs a new case. Validators, JSON Schemas and SKAM-ML parsers from earlier versions reject documents that contain a bracket, or (the SKAM-ML parser) drop the `skam:span type="bracket"` element without a mark, so update every reader before you publish such documents.
