# Budget

Personlig budgetapp för iPhones hemskärm. Köp 15:e–14:e hör till en period, som betalas med lönen den 25:e.
Det här repot innehåller bara kod. All ekonomisk data ligger i ett separat, privat repo.

## 1. Datarepot
1. Skapa ett nytt repo på GitHub med namnet `budgetdata`. Välj **Private** och kryssa i **Add a README**.
2. Öppna GitHub → Settings → Developer settings → Personal access tokens → **Fine-grained tokens** → Generate new token.
3. Repository access: **Only select repositories** → `budgetdata`.
4. Permissions → Repository: **Contents: Read and write** och **Issues: Read and write**. Inget mer.
5. Välj giltighetstid, skapa nyckeln och kopiera den. Behandla den som ett lösenord.

## 2. Publicera appen
I repot med koden: Settings → Pages → Deploy from a branch → `main` och `/ (root)` → Save.
Efter någon minut finns appen på `https://ANVÄNDARNAMN.github.io/REPONAMN/`. Adressen är publik, men appen är tom utan din nyckel.
Med GitHub Free måste kodrepot vara publikt för att Pages ska fungera.

## 3. Installera på iPhone
1. Öppna adressen i **Safari** → Dela → **Lägg till på hemskärmen**.
2. Öppna appen **från hemskärmen** och anslut där. Ikonen har egen lagring, skild från Safari.
3. Tryck **Anslut GitHub**, skriv `ANVÄNDARNAMN/budgetdata` och klistra in nyckeln.
4. Lägg in budget, inkomster och fasta kostnader. Fyll i startsaldon under Mer → Inställningar.

## 4. Logga Apple Pay-köp automatiskt
Menynamnen kan skilja sig lite mellan iOS-versioner.

1. Genvägar → Automation → **+** → **Transaktion** (kan heta Plånbok).
2. Välj bara kreditkortet och alla kategorier. Välj **Kör omedelbart**.
3. Skapa en ny tom automation och lägg till åtgärden **Hämta innehåll från URL**.
4. URL: `https://api.github.com/repos/ANVÄNDARNAMN/budgetdata/issues`
5. Visa mer → Metod: **POST**.
6. Rubriker: `Authorization` = `Bearer DIN_NYCKEL` och `Accept` = `application/vnd.github+json`
7. Begäransbrödtext: **JSON** med två textfält:
   - `title` = `KÖP`
   - `body` = variabeln **Belopp**, tecknet `|`, variabeln **Handlare**.
     Infoga *Genvägsinmatning* två gånger, tryck på varje variabel och välj Belopp respektive Handlare.
8. Gör ett litet köp och öppna appen. Köpet ska finnas under "Att kategorisera".

Automationen kan missa köp och kan även utlösas av nekade köp. Stäm därför av mot fakturan varje period.
Slå på mobildata för appen Plånbok om köp saknas.

## 5. Söndagsnotis med dina siffror
Appen sparar en kort sammanfattning i `notis.json` i datarepot varje gång den synkar.

1. Genvägar → Automation → **+** → **Tid på dagen** → 18:00, **Varje vecka**, bara söndag. Välj **Kör omedelbart** och en ny tom automation.
2. Åtgärd **Hämta innehåll från URL**: `https://api.github.com/repos/ANVÄNDARNAMN/budgetdata/contents/notis.json`
   - Metod: **GET**
   - Rubriker: `Authorization` = `Bearer DIN_NYCKEL` och `Accept` = `application/vnd.github.raw+json`
3. Åtgärd **Hämta ordboksvärde**: värdet för `title` i *Innehåll från URL*.
4. Åtgärd **Hämta ordboksvärde** igen: värdet för `text` i *Innehåll från URL*, inte i det förra ordboksvärdet.
5. Åtgärd **Visa notis**: det andra ordboksvärdet som text och det första som titel (fäll ut åtgärden).

Siffrorna är från senaste gången appen öppnades. Tiden står sist i notisen.

## 6. Påminnelser
Skapa två månatliga påminnelser i iPhone: den 14:e "Stäm av kortköpen" och den 25:e "Fördela lönen".

## Om något händer
- **Tappad telefon:** ta bort nyckeln på GitHub. Skapa en ny och anslut den nya telefonen, så kommer datan tillbaka.
- **Nyckeln har gått ut:** skapa en ny och byt den både i appen (Mer → Inställningar) och i automationen.
- **Återställa data:** varje ändring finns i historiken för `data.json` i datarepot.
- Alla GitHub Pages-sidor på samma konto delar webblagring. Publicera inte kod du inte litar på där.

## Utveckling
Inget byggsteg och inga beroenden. `npm test` kör testerna. Räknereglerna finns i `js/core.js`, synken i `js/sync.js` och gränssnittet i `js/app.js`.
