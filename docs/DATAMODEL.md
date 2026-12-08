# Datamodell

Två helt separata delar:

1. **Läromedel** (`/content`, JSON-filer): bokstäver, ord, gränssnittstexter, ljud. Versioneras i git, granskas av modersmålstalare, kan bytas utan kodändring. Backend laddar och validerar dem vid start och serverar dem på `/api/v1/content/...`.
2. **Användardata** (PostgreSQL): konton (ett per person), sessioner, framstegshändelser och släktinspelningar. Hänvisar till läromedel med stabila id:n (`letter:alef`, `word:maman`).

## Språk

`content/languages.json` beskriver varje språkvariant:

| fält | exempel | betydelse |
|---|---|---|
| `code` | `fa-IR`, `fa-AF`, `tg-TJ` | BCP 47. Kontot har `language_code`. |
| `script` | `Arab`, `Cyrl` | ISO 15924 |
| `direction` | `rtl`, `ltr` | Tadzjikiska är vänster-till-höger |
| `digits` | `persian`, `latin` | Vilka siffror som visas |
| `status` | `active`, `planned` | Bara aktiva språk laddas |

Persiska (Iran) är aktivt. Dari och tadzjikiska finns i modellen men saknar innehåll.

## Bokstav (`alphabet.json`)

```json
{ "id": "be", "order": 2, "char": "ب", "name_translit": "be", "joining": "dual",
  "example": { "word": "ببر", "translit": "babr", "meaning": { "sv": "tiger", "en": "tiger" }, "emoji": "🐯" },
  "audio": null, "review": "needs_review" }
```

`joining` är `dual` (fyra former) eller `right` (ا د ذ ر ز ژ و – två former). Formerna lagras inte; appen ritar dem med Zero Width Joiner så att typsnittet formar bokstaven rätt.

## Ord (`words.json`)

```json
{ "id": "maman", "category": "family", "word": "مامان", "translit": "mâmân",
  "meaning": { "sv": "mamma", "en": "mum" }, "emoji": "👩", "source": "brief", "audio": null, "review": "needs_review" }
```

`emoji` används som bild tills riktiga illustrationer finns.

## Meningar (`sentences.json`, valfri)

```json
{ "id": "kort-id", "level": "10-15", "words": ["ord1", "ord2", "ord3"],
  "translation": { "sv": "…", "en": "…" }, "emoji": "🍞", "audio": null, "review": "needs_review" }
```

`words` i läsordning. Barnet trycker orden i rätt ordning. Ljud kopplas automatiskt från `audio/sentence-<id>.mp3`.

## Sagor och sånger (`stories.json`, valfri)

```json
{ "id": "kort-id", "kind": "story", "title": "…", "title_translation": { "sv": "…", "en": "…" },
  "level": "6-9", "emoji": "🐱", "audio": null, "review": "needs_review",
  "lines": [ { "translation": { "sv": "…", "en": "…" },
               "words": [ { "text": "…", "item_id": "word:maman", "start": 0.0, "end": 0.6 } ] } ] }
```

- `kind`: `story` eller `song`. Ljud kopplas automatiskt från `audio/story-<id>.mp3`.
- `start`/`end` (sekunder i berättelsens ljudfil) gör att texten markeras medan den läses upp, och ett tryck på ordet spelar just det avsnittet.
- `item_id` (valfritt) kopplar ordet till ordlistan, så att ett tryck spelar ordets eget ljud när tider saknas.
- Backend vägrar starta om ett `item_id` inte finns i ordlistan eller om `end < start`.

Båda filerna är tomma tills texterna kommer från en modersmålstalare.

## Databas

```
accounts ──< sessions
   │
   ├──< progress_events
   ├──< identities (Google/Apple)
   │
   └──< recordings
```

Alla relationer har `ON DELETE CASCADE`, så att radera kontot raderar allt.

| tabell | innehåll | inte sparat |
|---|---|---|
| `accounts` | e-post, argon2-hash, valfritt smeknamn, åldersgrupp (`under10`/`10-12`/`13plus`), språk, hjälpspråk, villkorsversion + tid, tid för vårdnadshavarens samtycke (under 13) | riktigt namn, adress, telefon, födelsedatum, bild |
| `sessions` | SHA-256 av token, utgång (30 dagar) | själva token |
| `progress_events` | typ, item-id, poäng 0–100, personens lokala datum | plats, enhet, IP |
| `recordings` | ljud (bytea), item-id eller eget ord, talarens etikett | – |

Serier och belöningar **räknas fram** ur `progress_events` vid varje anrop i stället för att lagras.
