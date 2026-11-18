# Datamodell

Två helt separata delar:

1. **Läromedel** (`/content`, JSON-filer): bokstäver, ord, gränssnittstexter, ljud. Versioneras i git, granskas av modersmålstalare, kan bytas utan kodändring. Backend laddar och validerar dem vid start och serverar dem på `/api/v1/content/...`.
2. **Användardata** (PostgreSQL): föräldrar, sessioner, barnprofiler, framstegshändelser och släktinspelningar. Hänvisar till läromedel med stabila id:n (`letter:alef`, `word:maman`).

## Språk

`content/languages.json` beskriver varje språkvariant:

| fält | exempel | betydelse |
|---|---|---|
| `code` | `fa-IR`, `fa-AF`, `tg-TJ` | BCP 47. Barnprofilen har `language_code`. |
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

## Databas

```
parents ──< sessions
   │
   ├──< children ──< progress_events
   │
   └──< recordings
```

Alla relationer har `ON DELETE CASCADE`, så att radera föräldern raderar allt.

| tabell | innehåll | inte sparat |
|---|---|---|
| `parents` | e-post, argon2-hash, hjälpspråk, villkorsversion + tid | namn, adress, telefon |
| `sessions` | SHA-256 av token, utgång (30 dagar) | själva token |
| `children` | smeknamn, åldersgrupp (`6-9`/`10-15`), språk, emoji, tid för målsmans samtycke | riktigt namn, födelsedatum, bild |
| `progress_events` | typ, item-id, poäng 0–100, barnets lokala datum | plats, enhet, IP |
| `recordings` | ljud (bytea), item-id eller eget ord, talarens etikett | – |

Serier och belöningar **räknas fram** ur `progress_events` vid varje anrop i stället för att lagras.
