# Integritet och barns data

Underlag för integritetspolicy. Ska granskas juridiskt innan appen används publikt.

## Principer

- **Ett konto per person.** Den som lär sig har sitt eget konto (e-post och lösenord, eller Google/Apple) och sina egna framsteg. Det finns inga profiler under ett konto och ingen spärr för vuxna. Vid registreringen väljs en åldersgrupp (`under10`, `10-12`, `13plus`) i stället för födelsedatum.
- **Under 13 år: vårdnadshavarens samtycke.** Ett konto under 13 år (svensk åldersgräns för eget samtycke, GDPR art. 8) skapas bara om en vårdnadshavare i samma steg intygar att den är vårdnadshavare och samtycker (`guardian_consent_at`). Byter ett konto senare åldersgrupp till under 13 krävs samtycket om det saknas. Samtycket är ett intygande på enheten (en kryssruta), samma nivå som tidigare barnprofiler hade; en starkare kontroll (t.ex. bekräftelse via vårdnadshavarens e-post) bör övervägas före publik drift.
- **Minimal data.** Valfritt smeknamn i stället för namn, åldersgrupp i stället för födelsedatum, inga foton. Inga IP-adresser, enhets-id eller platser sparas. Nginx-accessloggen är avstängd.
- **Inga annonser, ingen spårning.** Inga analysverktyg, inga SDK:er från tredje part, inga externa skript, typsnitt eller CDN. Content-Security-Policy tillåter bara den egna servern.
- **Inloggning med Google eller Apple (valfritt).** Google och Apple är de enda tredje parterna, och bara i själva inloggningen: webbläsaren skickas till deras sida och tillbaka, appen laddar inget från dem. Servern tar emot e-postadressen och leverantörens användar-id (`identities`), inget annat (bara `openid email` efterfrågas). Apple kan ge en vidarebefordringsadress i stället för den riktiga e-posten. Ett nytt konto skapas bara om användaren först har valt åldersgrupp och godkänt villkoren, och under 13 år bara med vårdnadshavarens samtycke.
- **Talsyntes** används bara om rösten körs lokalt på enheten (`localService`). Molnröster används aldrig.
- **Offline-cache** (service worker) gäller bara läromedel, aldrig användardata.

## Den registrerades rättigheter

| rättighet | hur |
|---|---|
| Tillgång och dataportabilitet (art. 15, 20) | Mitt konto → *Exportera all data* (`GET /api/v1/account/export`, JSON inkl. inspelningar) |
| Radering (art. 17) | *Radera konto och all data* (`DELETE /api/v1/account`, kräver lösenordet, eller för konton utan lösenord en inloggning de senaste 15 minuterna). Kopplingen till Google/Apple raderas också. Allt raderas direkt via `ON DELETE CASCADE`. |
| Rättelse (art. 16) | Smeknamn och åldersgrupp kan ändras (`PATCH /api/v1/account`) |

## Säkerhet

- Lösenord: argon2id. Sessionstoken: 256 bitar slump, bara SHA-256-hash sparas, 30 dagars giltighet.
- Google/Apple: kodflöde på servern med PKCE (S256), engångs-state (bara hash sparas, giltig 10 minuter) och nonce. ID-tokenens signatur (RS256/ES256 mot leverantörens nycklar), utfärdare, mottagare och giltighetstid kontrolleras. Sessionstoken lämnas till appen i adressens fragment (`#token=…`), som aldrig skickas till någon server, och tas bort ur adressfältet direkt.
- Varje konto kommer bara åt sina egna framsteg och inspelningar (testat i `backend/tests/api.rs`).
- Inspelningar: max 2 MB, bara ljudformat.

## Att göra före publik drift

- Riktig TLS (inte självsignerat), backup och lagringsplats inom EU.
- Integritetspolicy och villkor som texter (versionen sparas redan per samtycke).
- Hastighetsbegränsning av inloggning.
- Automatisk radering av konton som varit inaktiva länge.
