# Farsi för barn

En webbapp (PWA, mobil först) som hjälper barn och tonåringar (6–15 år) med iranskt ursprung att **läsa och skriva persiska**. Barnen förstår ofta språket hemma; appen bygger vidare på det med bokstavsspårning, ord från hemmet och släktens egna röster.

> **Status:** bokstavsspårning (alla 32), ordlista (20 ord), ordbygge (10–15), framsteg/serier/belöningar, förälderns översikt och släktläge fungerar. Meningsbygge och sagoläsaren (text som följer uppläsningen, tryck på ord) är byggda, men `sentences.json` och `stories.json` är tomma tills texter kommer från en modersmålstalare (format i [docs/DATAMODEL.md](docs/DATAMODEL.md)). **Allt persiskt innehåll är markerat `needs_review`**, se [docs/CONTENT_REVIEW.md](docs/CONTENT_REVIEW.md).

## Kom igång

Kräver Docker Desktop.

```bash
docker compose up --build
```

- Dator: <http://localhost:8080>
- Mobil i samma wifi: `https://<datorns-ip>:8443` (självsignerat certifikat – godkänn varningen). HTTPS krävs för mikrofon (släktläget) och för att installera appen. Spårning och lyssning fungerar även på `http://<datorns-ip>:8080`.

Första gången: **Logga in eller skapa konto** (13 år eller äldre) → **Lägg till en profil** (dig själv, eller ett barn med samtycke) → **Börja öva**.

### Ljud

Det finns ännu inga inspelningar från modersmålstalare i `content/`. Ljud kommer, i prioritetsordning, från:

1. **Släktläget** – spela in orden med förälderns enhet (🎙️ på startsidan, kräver förälderns lösenord).
2. **Innehållsljud** – filer i `content/fa-IR/audio/` som pekas ut av fältet `audio` i JSON-filerna.
3. **Enhetens inbyggda persiska röst**, men bara om den körs lokalt på enheten. Text skickas aldrig till molntjänster.

Ett ord räknas som "hört" i framstegen först när det faktiskt spelats upp.

## Tester

```bash
# Backend: enhetstester (innehållsvalidering, serier, belöningar, auth, OpenAPI)
cd backend && cargo test

# Backend: integrationstester mot PostgreSQL (databasen startas av compose)
docker compose up -d db
TEST_DATABASE_URL=postgres://farsi:farsi-local-dev@localhost:5433/farsi_test cargo test
# …eller helt i Docker:
docker compose --profile test run --rm backend-tests

# Frontend
cd frontend && npm ci && npm test
```

Utan `TEST_DATABASE_URL` hoppas databastesterna över (med meddelande). `REQUIRE_DB_TESTS=1` gör att de i stället misslyckas.

> Windows: om länkningen misslyckas med `LNK1104` är sökvägen för lång – sätt `CARGO_TARGET_DIR` till en kort sökväg, t.ex. `C:\cargo-target`.

### Utveckling utan Docker för frontend

```bash
cd backend && DATABASE_URL=postgres://farsi:farsi-local-dev@localhost:5433/farsi cargo run
cd frontend && npm run dev   # proxar /api till localhost:8000
```

## Struktur

```
content/            Läromedel och språkdata – separerat från koden
  languages.json    fa-IR (aktiv), fa-AF dari och tg-TJ tadzjikiska (planerade)
  ui.json           Gränssnittstexter: persiska + hjälpspråk (sv/en)
  fa-IR/            alphabet.json (32 bokstäver), words.json (ord från hemmet), audio/
backend/            Rust: Axum, SQLx, PostgreSQL
  migrations/       Databasschema (bara användardata)
  src/content.rs    Laddar och validerar /content vid start
  src/domain/       Serier och belöningar (rena funktioner)
  src/routes/       REST-API
  tests/api.rs      Integrationstester
frontend/           React + TypeScript + Vite, PWA
  src/lib/trace.ts  Bedömning av spårning (täckning + precision)
  src/lib/persian.ts Persiska siffror, bokstavsformer (ZWJ)
docs/openapi.json   OpenAPI 3.1 (genereras: cargo run -- --openapi; ett test kontrollerar att den är aktuell)
docs/DATAMODEL.md   Datamodell och språkstöd
docs/PRIVACY.md     Integritet och GDPR
```

API-specen serveras också på `/api/openapi.json`.

## Lägga till ett språk (dari, tadzjikiska)

1. Sätt `"status": "active"` för språket i `content/languages.json`.
2. Skapa `content/<content_path>/alphabet.json` och `words.json` med samma format. Tadzjikiska skrivs med kyrilliska (`direction: "ltr"`); appen läser riktning och siffror från språkdatan.
3. Backend validerar innehållet vid start och vägrar starta om något är fel.

## Integritet i korthet

Den som skapar kontot är 13 år eller äldre (förälder, annan vuxen eller lärare), barn har bara en profil med smeknamn och åldersgrupp, målsmans samtycke krävs, inga annonser, ingen spårning, inga externa resurser (teckensnittet levereras av appen själv), export och radering av all data. Mer i [docs/PRIVACY.md](docs/PRIVACY.md).
