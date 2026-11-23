# Idéer: gamifiering, sagor och prenumeration

Status: **idéstadium** (2026-11-23). Inget av detta är byggt än. Beslut som saknas står sist.

Utgångspunkt: appen fungerar (bokstavsspårning, 20 ord med riktiga inspelningar, ordbygge, sagoläsare, stjärnor, serier, märken, förälderns vy, släktläge) men känns "basic". Målet är att barn ska *vilja* komma tillbaka.

## 1. En röd tråd

Välj **en** bärande metafor:

- **🐱 Eget husdjur** – en persisk katt (*pishi*) som blir gladare och växer när barnet övar och kan klädas med saker köpta för stjärnor. Starkast för 6–9 år.
- **🌷 Persisk trädgård** (*bagh*) – varje inlärd bokstav blir en blomma, varje ord en fågel eller ett träd. Lugnare och kulturellt förankrat.

Förslag: katten för 6–9; samlingar och titlar för 10–15 (husdjur upplevs ofta som barnsligt av tonåringar).

## 2. Belöningar

- **Stjärnor blir mynt** att köpa hattar, möbler och bakgrunder för. Inga riktiga pengar i barnläget.
- **Dagens uppdrag** – tre små saker ("spåra 2 bokstäver, lyssna på 3 ord, läs dagens saga") → skattkista.
- **Snälla serier** – streak-sköld en dag i veckan, eller veckomål ("4 dagar i veckan") i stället för varje dag. Inget dåligt samvete.
- **Firande** – konfetti, ljud, katten dansar.

## 3. Minispel på befintligt innehåll

| Spel | Ålder | Idé |
|---|---|---|
| Memory | 6–9 | Para ihop bild 🍞 med ordet نان |
| Fånga bokstaven | 6–9 | Bokstäver faller; ett ljud spelas och barnet trycker på rätt bokstav |
| Vilken form? | alla | Para ihop början-, mitten- och slutform av samma bokstav |
| Ordbygge mot klockan | 10–15 | Befintligt ordbygge med tid och poängrekord |
| Lyssna och välj | alla | Hör ordet och välj rätt bild av fyra |

## 4. Kulturkalendern

- **Nowruz** – samla de 7 sakerna till *haft-sin* under två veckor.
- **Yalda** – en extra lång saga; en dikt för de äldre.
- **Chaharshanbe suri** – hoppa över elden som minispel.

## 5. Sagor och sånger

Finns redan: läsare där texten följer uppläsningen och ett tryck på ett ord spelar ordet.

- **Dagens saga** – gratis varje dag.
- **Tre nivåer per saga**: 🎧 lyssna → 👆 läs med → 📖 läs själv (barnet trycker fram orden).
- **Efter sagan**: 2–3 frågor eller "hitta ordet i sagan" → klistermärke till en sagosamling.
- **Barnet läser in sagan själv**; släkten kan lyssna i släktläget.
- **Innehåll**: folksagor (*Khale Suske*, *Kalile va Demne*, *Mulla Nasreddin*, *Shahnameh* i barnversion) och traditionella ramsor (*Attal mattal tutule*). Måste skrivas om och läsas in av en modersmålstalare – inga påhittade persiska texter. Format: [DATAMODEL.md](DATAMODEL.md).

## 6. Prenumeration

| Gratis | Premium (familj) |
|---|---|
| Hela alfabetet och alla ord från hemmet | Hela sagobiblioteket och sångerna |
| Dagens saga | Fler ordpaket (djur, mat, skola…) |
| Grundspelen och dagens uppdrag | Alla minispel och högtidsevent |
| 1 barn | Upp till 5 syskon, obegränsat släktläge |

Principer:

- **Lås inte inlärningen.** Alfabetet och grunderna förblir gratis; man betalar för *mer*.
- **Köp bara i föräldravyn**, bakom föräldraspärren. Barnet ser ett vänligt 🔒 "Fråga mamma eller pappa" – aldrig tjat eller köpknappar. (Krav i App Store och Google Play för barnappar.)
- **Pris** (förslag): 59 kr/mån eller 499 kr/år per familj, 7–14 dagars provperiod.
- **Juridik**: enkel uppsägning, 14 dagars ångerrätt (EU). Betaltjänsten (t.ex. Stripe) är en tredje part → uppdatera [PRIVACY.md](PRIVACY.md). Den får bara förälderns betaluppgifter, aldrig barnets data.
- **Skollicens**: svenska skolor har modersmålsundervisning – licens till kommuner och föreningar kan bli en större intäkt än privata prenumerationer.

## Föreslagen ordning

1. Katten (eller trädgården), mynten och dagens uppdrag – bygger bara på det som finns.
2. Två minispel: "Lyssna och välj" och "Memory".
3. Dagens saga med frågor – kräver en första saga från en modersmålstalare.
4. Prenumeration när det finns 20–30 sagor att betala för.

## Öppna beslut

- Metafor: katt, trädgård eller något annat?
- Vilket steg börjar vi med?
- Vem skriver och läser in sagorna?
- Kvar från tidigare: ljud för de 32 bokstäverna (`letter-<id>.m4a`) och granskning av [CONTENT_REVIEW.md](CONTENT_REVIEW.md).
