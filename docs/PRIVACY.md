# Integritet och barns data

Underlag för integritetspolicy. Ska granskas juridiskt innan appen används publikt.

## Principer

- **Bara föräldrar har konton.** Barnet loggar aldrig in och lämnar inga uppgifter själv. Barnläget körs på förälderns enhet med förälderns session; förälderns vy och släktläget skyddas av en föräldraspärr (lösenordet).
- **Målsmans samtycke.** En barnprofil kan inte skapas utan att föräldern intygar att den är vårdnadshavare och samtycker (`guardian_consent_at`, `consent_version`). Det gäller alla åldrar i appen, vilket täcker kravet i GDPR art. 8 för barn under 13 år (svensk åldersgräns).
- **Minimal data.** Smeknamn i stället för namn, åldersgrupp i stället för födelsedatum, emoji i stället för foto. Inga IP-adresser, enhets-id eller platser sparas. Nginx-accessloggen är avstängd.
- **Inga annonser, ingen spårning.** Inga analysverktyg, inga SDK:er från tredje part, inga externa skript, typsnitt eller CDN. Content-Security-Policy tillåter bara den egna servern.
- **Talsyntes** används bara om rösten körs lokalt på enheten (`localService`). Molnröster används aldrig.
- **Offline-cache** (service worker) gäller bara läromedel, aldrig användardata.

## Den registrerades rättigheter

| rättighet | hur |
|---|---|
| Tillgång och dataportabilitet (art. 15, 20) | Förälderns vy → *Exportera all data* (`GET /api/v1/account/export`, JSON inkl. inspelningar) |
| Radering (art. 17) | *Radera konto och all data* (`DELETE /api/v1/account`, kräver lösenord). En barnprofil kan raderas separat. Allt raderas direkt via `ON DELETE CASCADE`. |
| Rättelse (art. 16) | Smeknamn, åldersgrupp och avatar kan ändras (`PATCH /api/v1/children/{id}`) |

## Säkerhet

- Lösenord: argon2id. Sessionstoken: 256 bitar slump, bara SHA-256-hash sparas, 30 dagars giltighet.
- Varje förälder kommer bara åt sina egna barn och inspelningar (testat i `backend/tests/api.rs`).
- Inspelningar: max 2 MB, bara ljudformat.

## Att göra före publik drift

- Riktig TLS (inte självsignerat), backup och lagringsplats inom EU.
- Integritetspolicy och villkor som texter (versionen sparas redan per samtycke).
- Hastighetsbegränsning av inloggning.
- Automatisk radering av konton som varit inaktiva länge.
