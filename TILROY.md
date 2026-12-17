# Tilroy-klanten in de lokale leasingpilot

De lokale Node-server kan via HTTPS een JSON-klantenlijst lezen. Het bronadres, de selectie van leasingklanten, de paginering en de veldnamen moeten uit de documentatie van de eigen Tilroy-omgeving komen. Deze adapter is met fictieve antwoorden getest. De aansluiting op een echte Tilroy-omgeving is nog niet gevalideerd.

De lezer haalt alleen klantgegevens op. Hij maakt geen leasecontract aan, int geen geld en wijzigt geen tegoed in Tilroy. Houd deze pilot bij fictieve testgegevens zolang de productieomgeving en toegangsrechten ontbreken.

## Voorbereiding

1. Vraag een testsleutel met alleen leesrechten en de documentatie voor de klantenlijst. Controleer welk uniek en onveranderlijk veld de Tilroy-klant identificeert.
2. Spreek af hoe alle leasingklanten herkend worden, ook wie meerdere fietsen heeft of een afgelopen contract met een open saldo. Gebruik bij voorkeur een bron die deze selectie al toepast.
3. Vraag een geanonimiseerd voorbeeld van een eerste én laatste pagina met het verwachte totale aantal. Kies de passende paginering hieronder.
4. Stel de omgevingsvariabelen in op de server. Voor een lokale test met Node 22.17 of nieuwer kun je vanuit de projectmap `node --env-file=.env.local server.mjs` starten. Bewaar het bestand buiten `public/`. De projectmap negeert `.env.local` in Git. Zet de sleutel nooit in de URL, browsercode of gedeelde documentatie.
5. Vergelijk na het ophalen de aantallen en enkele test-ID’s met Tilroy. Controleer of een herhaling dezelfde klanten oplevert. De status ‘ingesteld’ bevestigt uitsluitend de configuratie.

## Verbindingsinstellingen

| Omgevingsvariabele | Betekenis |
| --- | --- |
| `TILROY_URL` | Verplicht HTTPS-adres van de klantenlijst, zonder aanmeldgegevens, geheimen of fragment. |
| `TILROY_TOKEN` | Verplichte leessleutel of vooraf verkregen toegangstoken. |
| `TILROY_AUTH_HEADER` | Standaard `Authorization`. Kies de header uit de documentatie. |
| `TILROY_AUTH_SCHEME` | Standaard `Bearer`. Gebruik expliciet `TILROY_AUTH_SCHEME=` voor een losse sleutel zonder voorvoegsel. |
| `TILROY_ITEMS_FIELD` | Veldpad naar de lijst. Laat leeg bij een JSON-array op het hoogste niveau. |

Kies precies één manier om de selectie te bepalen.

- Gebruik `TILROY_LEASE_FIELD` samen met `TILROY_LEASE_VALUE` voor een expliciete toets per klant. De waarde moet exact overeenkomen, inclusief hoofdletters. Een eenvoudige lijst met labels mag één overeenkomst bevatten. Een leeg label of `null` telt niet mee. Bij een ontbrekend veld stopt de import.
- Gebruik `TILROY_LEASE_ONLY=true` uitsluitend als de bron bij elke pagina aantoonbaar alleen de juiste leasingklanten teruggeeft.

## Alle pagina’s ophalen

Stel `TILROY_PAGING` altijd in. Gebruik indien mogelijk `TILROY_TOTAL_FIELD` voor het veldpad naar het totale aantal bronrecords op elke pagina, vóór de selectie in de adapter. Dat aantal moet een geheel JSON-getal zijn.

| Modus | Werking |
| --- | --- |
| `single` | Alleen voor een gegarandeerd volledige lijst in één antwoord. Zonder totaalveld kan de adapter een stilzwijgend afgekapt antwoord niet herkennen. |
| `page` | `TILROY_TOTAL_FIELD` is verplicht. `TILROY_PAGE_PARAM` is standaard `page`. `TILROY_PAGE_START` is `1` of `0`, standaard `1`. Gebruik een vaste sortering per klant en stabiele brontotalen. |
| `next` | `TILROY_NEXT_FIELD` is verplicht op elke pagina. Dit veld bevat een absolute of relatieve vervolg-URL, en op de laatste pagina `null` of een lege tekst. Dezelfde server, poort en hetzelfde pad zijn verplicht. Bij een vooraf gefilterde bron moeten de oorspronkelijke queryparameters behouden blijven. |

De adapter aanvaardt alleen HTTP 200 zonder redirects. Hij stopt onder meer bij dubbele geselecteerde klant-ID’s, wisselende aantallen of ongeldige vervolgpagina’s. Grenzen per ophaalactie zijn 500 pagina’s, 50.000 bronrecords, 4 MiB per pagina, 32 MiB in totaal, 15 seconden per aanvraag en 60 seconden voor de hele ophaalactie. De aanroeper ontvangt pas een klantenlijst na een volledige verwerking. Bij andere paginerings- of authenticatiemethoden moet de adapter eerst worden uitgebreid.

## Veldkoppeling

Veldpaden zijn hoofdlettergevoelig. Gebruik een punt voor geneste velden. De standaardnamen hieronder zijn interne afspraken van de adapter. Laat Tilroy de werkelijke veldnamen bevestigen.

| Omgevingsvariabele | Betekenis |
| --- | --- |
| `TILROY_ID_FIELD` | Standaard `id`. Vraag bij voorloopnullen of lange nummers een tekstveld. |
| `TILROY_NAME_FIELD` | Standaard `name`. Elke geselecteerde klant heeft een naam nodig. |
| `TILROY_FIRST_FIELD` en `TILROY_LAST_FIELD` | Alternatief voor het volledige naamveld. De adapter voegt de beschikbare delen samen. |
| `TILROY_EMAIL_FIELD`, `TILROY_PHONE_FIELD`, `TILROY_COMPANY_FIELD` | Standaard `email`, `phone` en `company`. Gebruik voor werkgever een veld dat de juiste werkgever identificeert. Een ontbrekend veld wordt overgeslagen. Een expliciete `null` wordt een lege tekst. |
| `TILROY_MARKETING_FIELD` en `TILROY_SERVICE_FIELD` | Optionele, afzonderlijke toestemmingsvelden. Koppel alleen na bevestiging van hun betekenis. Alleen JSON `true` of `false` zijn geldig. Zonder veldkoppeling geeft de lezer geen toestemming door. |

Test de lezer zonder verbinding met Tilroy via `node --test tests/tilroy-reader.test.mjs`.

## Gebruik in de pilot

De online demonstratie bevat uitsluitend een **Proefimport**. Bij een geldige configuratie start de lokale Node-server standaard met een eigen database `data/tilroy.sqlite`. Gebruik voor de demonstratie en API verschillende bestanden, ook als je `DB_PATH` zelf kiest. De server controleert de configuratie via `GET /api/tilroy/status`. **Klanten ophalen** vraagt via `POST /api/tilroy/customers` de volledige lijst op. Dit zijn routes van de lokale pilot. De externe adapter gebruikt uitsluitend GET.

Controleer de totalen en de velden. Bij meer dan 40 resultaten toont het venster eerst de conflicten en de wijzigingen. Alle conflicten kunnen als CSV worden gedownload. **Klanten koppelen** verwerkt alle geldige rijen. Een herhaling met dezelfde ID maakt geen dubbele fiche aan. Ontbrekende klanten worden niet verwijderd. Bestaande niet-lege gegevens worden behouden als een contactveld leeg terugkomt. Een gewijzigde e-mail zonder bevestigde toestemming schakelt de bijbehorende e-mailvoorkeuren uit. De bestaande dossierhistoriek, werkgever bij aanvraag, facturen en geboekte tegoeden blijven bewaard.

Er is geen achtergrondtaak. Haal de lijst opnieuw op om wijzigingen uit Tilroy bij te werken. De lokale opslag bewaart de volledige toepassing als één versie en aanvaardt maximaal 8 MiB per opslag. Voor de werkelijke klantendatabase zijn afzonderlijke toegangsrechten, voldoende capaciteit, beveiligde gedeelde opslag en afstemming met de leverancier nodig.

## Aanvraag aan Tilroy-support

**Onderwerp** · Aerts Action Bike – testkoppeling voor leasingklanten en klanttegoed

Dag Tilroy-team,

We willen alle leasingklanten van Aerts Action Bike op basis van hun vaste Tilroy-klantnummer koppelen aan onze interne leasingtool. Kunnen jullie ons de API-documentatie en toegang tot een testomgeving met leesrechten bezorgen? We ontvangen de toegangsgegevens graag via een beveiligd kanaal.

- Welk endpoint, welke authenticatie en welke paginering gebruiken we voor de volledige klantenlijst?
- Hoe identificeren we alle leasingklanten, inclusief klanten met meerdere fietsen of een afgelopen contract? Staat dit op de klant, een klantgroep, een transactie of het leasecontract?
- Welke velden bevatten het vaste klantnummer, de contactgegevens, de werkgever en de afzonderlijke communicatievoorkeuren? Kunnen jullie een geanonimiseerd voorbeeld meegeven?
- Kunnen we de referentie, het bedrag en de datum van een geboekt klanttegoed op de klantenfiche uitlezen? Is ook het actuele besteedbare saldo apart beschikbaar?
- Zijn er webhooks voor wijzigingen aan klanten en tegoeden, en welke limieten gelden er voor de testomgeving?

In de eerste fase willen we de gegevens uitsluitend lezen en de bestaande boeking op de klantenfiche kunnen controleren.

Sportieve groeten,
Warre van der Maat
Aerts Action Bike
