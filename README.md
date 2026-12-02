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

Första gången: **Logga in eller skapa konto** (13 år eller äldre, med e-post eller Google/Apple) → **Lägg till en profil** (dig själv, eller ett barn med samtycke) → **Börja öva**.

### Logga in med Google eller Apple (valfritt)

Knapparna *Fortsätt med Google/Apple* visas bara när nycklarna är satta. Lägg dem i en `.env`-fil bredvid `docker-compose.yml` (checka aldrig in den) och starta om. Appen laddar inga skript från Google eller Apple: webbläsaren skickas till deras inloggningssida och tillbaka till servern, som kontrollerar svaret (OpenID Connect med PKCE, state och nonce).

```bash
PUBLIC_URL=https://farsi.example.se   # appens adress; används i adressen tillbaka
GOOGLE_CLIENT_ID=...apps.googleusercontent.com
GOOGLE_CLIENT_SECRET=...
APPLE_CLIENT_ID=se.example.farsi.web   # Services ID
APPLE_TEAM_ID=ABCDE12345
APPLE_KEY_ID=XYZ987
APPLE_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----"
```

- **Google:** [Google Cloud Console](https://console.cloud.google.com/apis/credentials) → *Create credentials* → *OAuth client ID* → *Web application*. Lägg till `PUBLIC_URL/api/v1/auth/oauth/google/callback` under *Authorized redirect URIs* (`http://localhost:8080/...` fungerar för test). Fyll i *OAuth consent screen* (appnamn, integritetspolicy); bara `openid` och `email` efterfrågas.
- **Apple** (kräver Apple Developer-medlemskap): skapa ett *App ID* med *Sign in with Apple*, sedan ett *Services ID* (= `APPLE_CLIENT_ID`) med domänen och `PUBLIC_URL/api/v1/auth/oauth/apple/callback` som *Return URL*, och en *Key* med *Sign in with Apple* (ger `APPLE_KEY_ID` och en `.p8`-fil = `APPLE_PRIVATE_KEY`). Apple kräver https och en riktig domän, så det går inte att prova på `localhost`.

Ett konto som skapas med Google/Apple har inget lösenord. Kontoinnehavaren väljer i stället en **vuxen-PIN** (4–8 siffror) direkt efter första inloggningen; den låser vuxendelen i barnläget. Loggar man in med Google/Apple med samma bekräftade e-post som ett befintligt konto kopplas de ihop.

### Ljud

Det finns ännu inga inspelningar från modersmålstalare i `content/`. Ljud kommer, i prioritetsordning, från:

1. **Släktläget** – spela in orden med förälderns enhet (🎙️ på startsidan, kräver förälderns lösenord).
2. **Innehållsljud** – filer i `content/fa-IR/audio/` som pekas ut av fältet `audio` i JSON-filerna.
3. **Enhetens inbyggda persiska röst**, men bara om den körs lokalt på enheten. Text skickas aldrig till molntjänster.

Ett ord räknas som "hört" i framstegen först när det faktiskt spelats upp.

### Taligenkänning ("säg ordet")

Lektionerna slutar med att barnet säger de nya orden. En taligenkänning (Whisper, `onnx-community/whisper-base`, cirka 80 MB) körs **på enheten** i webbläsaren och avgör direkt om ordet var rätt. Barnets röst lämnar aldrig enheten, och modellen serveras av appen själv (`/models`, `/ort`), så webbläsaren hämtar inget från andra webbplatser.

Docker-bygget hämtar modellen automatiskt (`npm run speech-model`). Utan Docker:

```bash
cd frontend && npm run speech-model   # SPEECH_MODEL=onnx-community/whisper-tiny för en mindre modell
```

Saknas modellen fungerar appen ändå, men ett sagt ord räknas då bara som "sagt" utan rätt eller fel. Första gången laddas modellen medan barnet gör de andra övningarna; sedan ligger den i webbläsarens cache.

## Demo på GitHub Pages

För att visa appen utan server finns ett demobygge: en låtsasbackend i webbläsaren (`frontend/src/demo/backend.ts`) svarar på appens anrop, och konton, profiler och framsteg sparas bara i besökarens webbläsare. Vilken e-post som helst och ett lösenord på minst 10 tecken fungerar. Släktlägets inspelningar försvinner när sidan laddas om.

Arbetsflödet `.github/workflows/pages.yml` bygger demon och lägger ut den vid varje push till `main`. Första gången: välj **Settings → Pages → Source: GitHub Actions** i repot. Bygga lokalt: `cd frontend && BASE_PATH=/farsi-kids/ npm run build:demo`.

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
