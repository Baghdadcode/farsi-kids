# Ljudfiler (fa-IR)

Lägg inspelningar från en modersmålstalare här. De kopplas automatiskt via filnamnet när backend startar (`docker compose restart backend`):

| Vad | Filnamn | Exempel |
|---|---|---|
| Ord från hemmet | `<ord-id>.<ext>` | `maman.mp3`, `madarbozorg.m4a` |
| Bokstavens exempelord | `letter-<bokstavs-id>.<ext>` | `letter-alef.mp3` (اسب) |

Tillåtna format: `mp3`, `m4a`, `ogg`, `webm`, `wav`. Håll filerna korta (1–2 sekunder, under 200 kB).

Alla id:n finns i `docs/CONTENT_REVIEW.md` (kolumnen *id* för ord, `letter-` + bokstavens id för bokstäver: alef, be, pe, te, se, jim, che, he-jimi, …).
