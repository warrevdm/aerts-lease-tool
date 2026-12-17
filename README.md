# Aerts Action Bike · Leasingpilot

Volg een leasefiets van aanvraag tot aflevering, onderhoud en hernieuwing. De eerste keer krijg je 31 fictieve dossiers met termijnen die aansluiten bij de dag waarop je de pilot start.

**Alleen voor een lokale proef. Gebruik geen echte klantgegevens.** Deze GitHub-repository is openbaar. De pilot heeft geen gebruikersaccounts of live koppelingen met Tilroy of leasepartners. Een mailsimulatie verstuurt geen e-mail.

## Starten

Je hebt Node.js 22.17 of nieuwer nodig. SQLite zit in Node.js. Er zijn geen externe pakketten om te installeren.

**Op Windows** kun je via **Code → Download ZIP** de projectmap downloaden. Pak de volledige map uit en dubbelklik op `Start-pilot.cmd`.

**Met Git** voer je deze opdrachten uit in een terminal.

```sh
git clone https://github.com/warrevdm/aerts-lease-tool.git
cd aerts-lease-tool
npm start
```

Open [http://127.0.0.1:4177/](http://127.0.0.1:4177/) in je browser. Laat het terminalvenster open. Druk op **Ctrl+C** om te stoppen. De melding `ExperimentalWarning` over SQLite mag je bij Node.js 22.17 negeren.

## Twee aparte overzichten voor de komende drie maanden

Open op **Vandaag** een van de twee tegels. Beide periodes lopen van vandaag tot en met dezelfde datum drie kalendermaanden verder, of tot de laatste dag van die maand als die datum ontbreekt.

- **Contracten binnen 3 maanden** toont de lopende contracten op einddatum. Vanaf 28 dagen voor de einddatum krijgt de verkoper een taak voor een volgende leasefiets, ook als het onderhoudsbudget op is. De pilot toont de resterende tijd, de einddatum en de actie die past bij de klantreactie. De taak verschijnt in de tool en verstuurt geen bericht naar de klant.
- **Onderhoud binnen 3 maanden** toont geldige, open budgetperiodes. De vroegste datum voor verval, facturatie of indiening bepaalt de volgorde. Na contracteinde blijft de periode zichtbaar als de geldigheid bevestigd is. Kies **Met saldo** voor de positieve restbedragen. Pakketten, onbeperkte dekking en onbekende saldi tellen niet mee in het totaal.

Open een onderhoudsrij voor het bedrag, de uiterste actie en de verantwoordelijke. Kies **Opvolging registreren** voor klantcontact, een terugbelmoment of een afspraak. Gebruik **Beurt uitgevoerd** na de werken en **Controle registreren** voor de factuur, de betaling en het resterende portaalbedrag. Laat het saldo leeg als je het nog niet kent. Een afspraak of betaling vermindert het geregistreerde saldo niet automatisch.

## Probeer drie dossiers

1. Klik bij **Noor Peeters** op **Hernieuwing bekijken**. Vraag of ze opnieuw wil leasen en noteer haar reactie onder **Klantreactie**. Kies bijvoorbeeld **Afspraak gevraagd** en bewaar de reactie. De verkooptaak verandert in **Afspraak inplannen**.
2. Ga naar **Onderhoud** en filter op **Na contracteinde**. Open het afgelopen contract van **Nele Smets** en controleer tot wanneer het resterende onderhoudsbudget geldig is.
3. Ga naar **Dossiers** en filter op **Bevestigd**. Open **Jan De Bruyn**, kies **Aflevering registreren** en vul fictieve gegevens in.

Via **Pilotinstellingen** kies je de medewerker en de testdatum. Met **Testgegevens → Voorbeelden terugzetten** vervang je al je lokale wijzigingen door nieuwe fictieve dossiers.

## Opslag en projectbestanden

De server luistert alleen op dit toestel. Je wijzigingen blijven na een herstart bewaard in `data/lease.sqlite`. Git negeert de map `data/`. Deel de database niet.

| Bestand of map | Inhoud |
| --- | --- |
| `server.mjs` | Lokale webserver, versiecontrole en SQLite-opslag met de views `customers`, `cases` en `budget_periods` |
| `public/` | Schermen, vormgeving, opvolgregels in `engine.js` en fictieve dossiers in `demo.js` |
| `tests/` | Automatische controles van termijnen, dossiers en opslag |

Voer `npm test` uit in de projectmap om de controles te starten. De tests gebruiken aparte testgegevens.
