# Changelog

Anwendungsversionen folgen Semantic Versioning. Die erste produktive Version ist 1.0.0.

## 1.2.0 – 31. Dezember 2026

- Zweiseitige Briefe behalten die Absatzabstände nach dem Seitenumbruch. Mit den Voreinstellungen für Brief bleibt der Text über dem Fußbereich und unter einem Kontaktblock der Folgeseite. Die Briefpapier-Vorschau zeigt den Inhaltsbereich halbtransparent auf erster Seite und Folgeseite. Bereits gespeicherte Maße bleiben unverändert. (#194)
- Dokumente und Rezepte lassen sich auf der Detailseite löschen. Die Gesamtlisten stehen in Bereichen mit der Spalte „Aktionen“. Die Tab-Leiste bricht um, damit kein Tab halb sichtbar ist. Die Übersicht steht unter `?tab=uebersicht`. „Jetzt ausführen“ fragt vor dem Versand der Terminerinnerungen nach. (#195)

## 1.1.0 – 31. Dezember 2026

- Im Patientenportal lässt sich ein Anamnese-Bogen erst abschließen, wenn alle Pflichtfelder gefüllt sind. Die Prüfung gilt in der Oberfläche und in der Schnittstelle. (#196)
- Nach dem Abschluss ist der Bogen schreibgeschützt. „Angaben ändern“ öffnet ihn wieder, erneutes Abschließen sendet eine neue Version. Die Praxis sieht „geändert am“ und die vorherige Fassung in den Versionen. (#196)
- Stornierte Rechnungen sind im Portal als „Storniert“ gekennzeichnet und nennen die Stornorechnung sowie den Hinweis, dass keine Zahlung nötig ist. Rechnung und Storno verweisen aufeinander. Das Original-PDF bleibt unverändert. (#197)
- Download-Buttons im Portal tragen die Rechnungsnummer. Termine zeigen nur eine Leermeldung. Die Anmeldeseite zeigt die Praxisdaten auch direkt nach dem Abmelden. Die Navigation steht auf schmalen Displays in zwei Spalten. (#197)
- Beim Anlegen eines Dokuments oder Rezepts steht der Schalter für die Portal-Freigabe. Die Dokumentliste zeigt den Freigabestatus. Die Voreinstellung bleibt: nicht freigegeben. (#197)

## 1.0.2 – 31. Dezember 2026

- Der Node-Prozess im Container läuft nicht mehr als root. Der Entrypoint setzt die Datenverzeichnisse auf `PUID`:`PGID` (Standard `1000`:`1000`) und startet Node danach ohne Root-Rechte. Das Image enthält einen HEALTHCHECK auf `/api/health`. `docker exec` ohne `-u` läuft als root; als App-Benutzer `docker exec -u "$PUID:$PGID"`. (#192)
- Upgrade: bestehende Volumes bleiben ohne manuelles `chown` nutzbar. Den Container weiter ohne `user:` starten. Auf der Synology `PUID=1027` und `PGID=100` setzen. (#192)
- Das Betriebshandbuch beschreibt Sicherung und Wiederherstellung von MariaDB und Daten-Volume einschließlich `config/config.yaml` sowie den Rückweg auf einen Versions-Tag. (#193)

## 1.0.1 – 31. Dezember 2026

- Der Link in der Passwort-Reset-Mail verwendet `app.publicUrl`, sobald die öffentliche Adresse gesetzt ist, und folgt nicht mehr einem fremden Origin. (#188)
- Fünf falsche Passwörter sperren die Mitarbeiter-Anmeldung für 15 Minuten. Portal-Codes lassen sich erst nach einer Minute erneut anfordern, höchstens fünfmal in 15 Minuten, und Fehlversuche gelten über neue Codes hinweg. Die Antwort auf eine Code-Anforderung verrät nicht, ob ein Portal-Konto besteht. (#189)
- Alle Antworten tragen Sicherheits-Header gegen fremde Einbettung, MIME-Sniffing und das Mitgeben der Adresse. Die PDF-Vorschau bleibt möglich. HSTS setzt der Reverse Proxy. (#190)

## 1.0.0 – 31. Dezember 2026

- Die README beschreibt Zweck, Zielgruppe und den aktuellen Funktionsumfang. Technische Inhalte zu Installation, Entwicklung und Betrieb stehen unter `docs/`. (#135)
- Screenshots der Übersicht, des Wochenkalenders, der Patientenakte, einer Rechnung und des Patientenportals liegen unter `docs/screenshots/`. (#135)
- Die Anwendungsversion ist 1.0.0, die erste produktive Version. (#135)

## 0.18.0 – 30. Dezember 2026

- Anamnese-Vorlagen, Anamnesen in der Praxis, Einwilligungen, der Titel vor dem Hochladen eines Dokuments und das Ändern des Passworts fragen vor dem Verlassen mit ungespeicherten Änderungen nach. Das automatische Speichern der Anamnese im Portal bleibt unverändert. (#181)
- Der Benutzerdialog fragt vor dem Schließen nach, wenn Eingaben geändert wurden. (#181)
- Rechnungspositionen erscheinen bei 768 px und darunter als Karten mit beschrifteten Angaben. (#182)
- Nach dem Schließen des Menüs liegt der Fokus wieder auf „Menü öffnen“, nach der Auswahl eines Menüpunkts im Inhalt der neuen Seite. (#182)
- Unter Briefpapier setzt „Maße auf Standard zurücksetzen“ die Maße der gewählten Dokumentart nach einer Bestätigung auf die Voreinstellungen. Das Briefpapier bleibt erhalten. (#183)
- Die Warnung zum Inhaltsbeginn der Folgeseiten richtet sich nach einem festen Schwellwert je Format, bei DIN A4 53 mm. (#183)

## 0.17.0 – 30. Dezember 2026

- Alle Tabs der Patientenakte folgen demselben Aufbau: Bereich mit Überschrift, Button zum Anlegen oben rechts und Tabelle mit der Spalte „Aktionen“. (#179)
- Dokumente und Rezepte stehen in einer Tabelle. Der Titel wird in der Detailansicht geändert. Nach dem Erzeugen ist das Formular leer. Einwilligungen zeigen die Liste über dem Formular. (#179)
- Detailseiten, auch Termine, öffnen als Leseansicht in eigenen Bereichen mit „Bearbeiten“ oben rechts. (#179)
- Anlegeseiten haben „Abbrechen“ und speichern mit „Anlegen“, Rechnungen mit „Ausstellen“. Die Pfadnavigation führt zurück in den Tab, aus dem die Seite geöffnet wurde. (#179)
- Anlegen heißt in der ganzen Anwendung einheitlich. Administration und Profil zeigen alle Abschnitte in Bereichen mit Überschrift und einheitlichem Abstand unter dem Seitenkopf. (#180)
- Listen der Administration haben eine Spalte „Aktionen“. „Speichern“ steht unten rechts und ist nur bei Änderungen aktiv. (#180)
- Felder einer Zeile sind gleich breit und stehen auf schmalen Displays untereinander. Auswahlgruppen sehen aus wie Tabs. (#180)

## 0.16.0 – 30. Dezember 2026

- Die Felder der Praxisdaten stehen wieder mit normalem Abstand untereinander. Dasselbe gilt für Dokument- und Rezeptkarten auf schmalen Ansichten. (#177)
- Briefpapier, Logo, App-Icon und Schriften werden erst nach einer Bestätigung gelöscht. Auch das Zurücksetzen der Farben und das Entfernen ausgefüllter Rechnungspositionen fragen nach. (#176)
- Löschaktionen sehen überall gleich aus: Mülleimer in Listen, Text mit Mülleimer auf Detailseiten und in Formularen. Gespeicherte Daten heißen „Löschen“, ungespeicherte Zeilen „Entfernen“. (#176)
- „Termin absagen“, „Zahlung zurücksetzen“, „Verwerfen“ und weitere Gefahrenaktionen nutzen die Farbe für Löschaktionen. Fehler, Kalenderkonflikte und überfällige Rechnungen leiten ihre Farben daraus ab. (#176)
- Bestätigungsdialoge stellen eine Frage, nennen Objekt und Folge und setzen den Fokus auf „Abbrechen“. (#176)
- Anwendungsname, Logo und App-Icon stehen unter Erscheinungsbild kompakt in einem Bereich. Dateien lassen sich weiter auf die Zeile ziehen. (#178)

## 0.15.0 – 30. Dezember 2026

- Vorlagentexte, Zusatztexte und Rezepttexte lassen sich im Editor formatieren. Die erlaubten Formate stehen in der Konfiguration unter `editor.vorlagen`. (#130)
- Platzhalter lassen sich über ein Menü in der Werkzeugleiste einfügen. Eingesetzte Werte erzeugen keine Formatierung. (#130)
- Textvorschau, PDF-Vorschau und PDF zeigen die Formatierung. Lange Texte laufen vollständig über mehrere Seiten. (#130)
- Bestehende Vorlagen behalten ihr Aussehen, bis ihr Text geändert wird. Bereits erzeugte PDFs bleiben unverändert. (#130)
- Vor dem Verlassen ungespeicherter Eingaben in diesen Formularen fragt die Anwendung nach. (#130)

## 0.14.0 – 30. Dezember 2026

- Felder im Anamnese-Editor lassen sich einklappen. Verschieben und Entfernen sind klarer beschriftet, „Speichern“ bleibt am unteren Rand erreichbar. Nach dem Speichern zeigt der Editor den gespeicherten Stand. (#162)
- Die Anamnese-Detailseite zeigt den Status, die Gültigkeit des Links und kurze Antworten in zwei Spalten. Der Link zum Ausfüllen lässt sich nach einer Rückfrage mit Empfängeradresse erneut senden. (#162)
- Die Seite Versand-Debugmodus erklärt, welche Mails abgefangen werden und wo sie liegen. Die SMTP-Seite nennt das Ziel der Testmail und weist auf den gespeicherten Stand hin. (#162)
- In der Vorlagenliste steht neben den Schaltern kein zusätzliches „Aktiv“ mehr. (#162)
- Betreff und Text aller elf ausgehenden E-Mails lassen sich unter Administration → Vorlagen anpassen, mit Platzhaltern, Vorschau und „Auf Standard zurücksetzen“. (#128)
- Code, Link, Schaltfläche und Rechnungsübersicht setzt weiterhin das Layout ein. Ohne eigene Vorlage oder bei einem Fehler darin gilt der bisherige Text. (#128)

## 0.13.0 – 30. Dezember 2026

- Wochen- und Tageskalender zeigen deutlichere Stundenlinien und Tagesgrenzen. Abgesagte Termine haben einen gestrichelten Rahmen, einen durchgestrichenen Titel und gut lesbare Schrift. (#160)
- Die Tagesansicht nennt den gewählten Tag mit Wochentag. Die Terminliste hat Zeilentrennlinien und mehr Abstand am unteren Rand. Auf schmalen Ansichten erscheinen Terminliste und Kalenderkonflikte als Karten. (#160)
- „Aufgaben“ heißt jetzt „Kalenderkonflikte“. Die Navigation zeigt die Anzahl offener Einträge, die Adresse `/aufgaben` bleibt. (#160)
- Leere Listen zeigen einen einheitlichen Leerzustand mit Erklärung und, wo passend, einer passenden Aktion. (#160)
- Die Patientenakte öffnet mit einer Übersicht: Schnellaktionen für Termin, Sitzung und Rechnung, Kennzahlen und die Stammdaten in einer Leseansicht mit „Bearbeiten“. (#159)
- Der neue Tab „Rechnungen“ zeigt die Rechnungen des Patienten mit Status, Betrag und PDF. Der Tab „Termine“ zeigt auch vergangene Termine. (#159)
- „Löschung vormerken“ steht abgesetzt am Ende des Tabs „Einwilligungen und Patientenportal“. (#159)
- Das Protokoll der Akte ist nach Tagen gruppiert, blättert mit 20 Einträgen und blendet Zugriffe auf Wunsch ein. (#159)
- Bei Rezepten steht die Liste über der Erstellung. Fehlen Rezeptvorlagen, erklärt das ein Hinweis. (#159)
- Die Startseite beginnt mit „Heute in der Praxis“: heutige Termine, offene Punkte und Schnellaktionen. (#161)
- Monatsgrafiken haben eine Skala mit Hilfslinien. Die Abstände der Startseite sind einheitlich, der Hauptinhalt ist auf sehr breiten Bildschirmen begrenzt. (#161)

## 0.12.0 – 30. Dezember 2026

- Pflichtfelder tragen ein `*`. Fehlende oder ungültige Angaben erscheinen beim Absenden gleichzeitig und auf Deutsch direkt am Feld. (#157)
- Die Anrede ist eine Auswahl mit freier Eingabe. Gespeicherte Anreden bleiben erhalten. Straße und Hausnummer sowie PLZ und Ort stehen jeweils in einer Zeile. (#157)
- Eingabefelder einer Zeile bleiben auf gleicher Höhe. Titel und Ort schließen im Terminformular bündig ab. (#157)
- Preise stehen mit Komma und „€“ bzw. „€/Std.“, Dauern mit „Min.“ und Fristen mit „Tage“. Briefpapier-Maße nennen ihre zulässige Spanne, die Aufbewahrungsfrist ihre Entsprechung in Jahren. (#157)
- Suche, Filter, Sortierung und Seite der Patienten-, Sitzungs- und Rechnungsliste stehen in der Adresse und bleiben nach „Zurück“ und Neuladen erhalten. (#158)
- Diese Listen lassen sich über den gesamten Bestand sortieren, in der Kartenansicht über ein Auswahlfeld. Ein Klick auf die Zeile öffnet den Eintrag. Bei einem Treffer steht „1 Patient“. (#158)
- Status-Schalter in Listen speichern sofort und bieten danach „Rückgängig“ an. (#158)
- Sitzungslisten zeigen höchstens zwei Zeilen Inhalt und erklären, wann „Rechnung erstellen“ verfügbar ist. (#158)
- Aus einer offenen Sitzung lässt sich direkt eine Rechnung erstellen. Abgerechnete Sitzungen verlinken in Listen, Detail und Änderungsverlauf auf ihre Rechnung. (#158)

## 0.11.0 – 30. Dezember 2026

- Jede Seite hat einen eigenen Titel im Browser-Tab, ohne Patientennamen. (#153)
- Ein Sprunglink führt direkt zum Inhalt. Die Administration in der Navigation klappt passend zur geöffneten Seite auf, der aktive Eintrag bleibt sichtbar. Die Einträge heißen jetzt „Termineinstellungen“ und „Rechnungseinstellungen“. (#153)
- Die Pfadnavigation unterhalb eines Patienten nennt seinen Namen und führt zurück in den passenden Tab. (#153)
- Unbekannte Adressen zeigen „Seite nicht gefunden“. Drop-Flächen und Fehler an Uhrzeitfeldern sind für Hilfstechniken besser zugänglich. (#153)
- Die Sidebar ist schmaler und wird unter 1024 Pixel Breite zu einem einklappbaren Menü. (#154)
- Die Tabs der Patientenakte stehen in einer Zeile und lassen sich seitlich verschieben. (#154)
- Patienten-, Sitzungs- und Rechnungsliste erscheinen bis 768 Pixel Breite als Karten. Die Steuerleiste des Kalenders ist auf schmalen Ansichten kompakter. (#154)
- Ohne eigenes Briefpapier für Folgeseiten erklärt die Briefpapier-Seite die Übernahme. In der Voreinstellung beginnt der Inhalt dort unter dem Kopfbereich. (#170)
- Die Seitenzahl steht voreingestellt unter dem Inhalt. Am Feld steht, wo sie liegen darf. Gespeicherte Maße und erzeugte PDFs bleiben unverändert. (#170)

## 0.10.0 – 30. Dezember 2026

- Die Rechnungsliste passt auch mit Stornorechnungen in die Breite und zeigt Status als farbige Kennzeichen. (#155)
- Die Filter der Rechnungsliste sind beschriftet und lassen sich gemeinsam zurücksetzen. Über der Liste stehen Trefferzahl und Summe. (#155)
- Die Rechnungsdetailseite zeigt die Angaben mehrspaltig und nennt den Versandstatus. Bezahlte und stornierte Rechnungen zeigen keine offene Zahlungserinnerung mehr. (#155)
- Die Sitzungsauswahl im Rechnungsformular zeigt einen Textauszug. Preisfelder tragen ihre Einheit, ein Hinweis erklärt die Rundung bei Zeitabrechnung. (#156)
- Die Dialoge vor Ausstellung und Stornierung nennen die Empfängeradresse. Rechnungen lassen sich ohne Mailversand ausstellen und später versenden. (#156)
- Eingebettete PDFs öffnen ohne Seitenleiste, gespeicherte Dokumente mit ihrem Titel. Fehlende Angaben vor der Vorschau werden auf Deutsch gemeldet. (#156)

## 0.9.0 – 30. Dezember 2026

- Die Briefpapier-Vorschau zeigt PDF-Briefpapier als Bild ohne PDF-Reader. (#165)
- Mehrseitige PDFs fragen vor dem Speichern nach, ob beide Seiten oder nur die erste übernommen werden. Beschädigte und verschlüsselte PDFs werden verständlich abgelehnt. (#165)
- Für Briefe, Atteste, Einverständnisse und Rezepte lassen sich Adressfeld oder Patientenblock, Datum, Dokumentart und Seitenzahl einstellen. (#163)
- „Maße übernehmen von …“ kopiert Maße der Rechnung oder einer anderen Dokumentart gleichen Formats. (#163)
- Die PDF-Vorschau mehrseitiger Dokumente bricht ab der zweiten Seite genauso um wie das erzeugte PDF. (#163)
- Die Briefpapier-Seite ist kompakter, hat einen Upload für beide Seiten, gruppierte Maße, eine mitlaufende und vergrößerbare Vorschau und einen gemeinsamen Speichern-Button. (#164)
- Schriften liegen auf einer eigenen Seite, nach Familien gruppiert und mit den echten Namen der Schnitte. (#164)

## 0.8.0 – 30. Dezember 2026

- Rechnungspositionen übernehmen den Sitzungstext vollständig, mehrzeilig und mit Formatierung. (#149)
- Der Positionstext wird in einem kompakten Editor bearbeitet. Die erlaubten Formate stehen in `config.yaml` unter `editor.rechnungen`, standardmäßig fett, kursiv und Listen. (#149)
- Die Grenze von 2.000 Zeichen je Position entfällt. Positionstexte dürfen jetzt 30.000 Zeichen haben. (#149)
- Rechnungsdetail, PDF-Vorschau, PDF und Stornorechnung zeigen die Formatierung. Lange Positionen laufen über Seitenumbrüche. (#149)
- ZUGFeRD-XML und YAML enthalten den Positionstext ohne Markdown-Zeichen. Bereits ausgestellte Rechnungen bleiben unverändert. (#149)

## 0.7.0 – 30. Dezember 2026

- Eine abgelaufene Anmeldung führt mit deutschem Hinweis zur Anmeldeseite. Nach erneuter Anmeldung öffnet sich wieder die zuvor geöffnete Seite. (#151)
- Scheitert das Laden einer Liste, erscheint nur der Fehler und kein Leerzustand. (#151)
- Die Formulare für Patienten, Sitzungen, Termine, Therapiepläne und Rechnungen fragen vor dem Verlassen mit ungespeicherten Änderungen nach. Erfolgreiches Speichern wird kurz bestätigt. (#152)
- Seiten nutzen gemeinsame Abstände, einheitliche Abschnitte und gleich hohe Eingabefelder und Buttons. (#150)
- Lösch- und Entfernen-Aktionen neben anderen Aktionen sind zurückhaltender gestaltet. (#150)
- Schalter, Eingaberahmen, Platzhalter und deaktivierte Buttons haben mehr Kontrast. Die Kontrastfarben werden aus dem Erscheinungsbild abgeleitet. Checkboxen und Optionsfelder nutzen die Akzentfarbe. (#150)
- Beim Neuladen gelten sofort die zuletzt verwendeten Farben. Die Inhaltsbreite springt zwischen kurzen und langen Seiten nicht mehr. (#150)

## 0.6.0 – 30. Dezember 2026

- Sitzungsnotizen und Therapiepläne lassen sich in einem Editor mit Werkzeugleiste formatieren. Gespeichert wird weiterhin Markdown. (#129)
- Die erlaubten Formate stehen je Bereich in `config.yaml` unter `editor.sitzungen` und `editor.therapieplaene`. Fehlt der Abschnitt, gelten Überschriften, Listen, fett, kursiv und Links. (#129)
- Einfache Zeilenumbrüche bleiben in Editor, Ansicht und Listenauszügen sichtbar. (#129)
- Listenauszüge und übernommene Rechnungstexte zeigen maskierte Zeichen ohne Backslash. (#129)
- Abhängigkeiten wurden über Dependabot aktualisiert. (#146)

## 0.5.0 – 30. Dezember 2026

- Rechnungen, Dokumente aus Vorlagen und Rezepte lassen sich vor dem Erstellen als PDF-Vorschau ansehen. Die Vorschau ist mit „VORSCHAU“ gekennzeichnet. (#133)
- Die Vorschau verbraucht keine Rechnungsnummer, speichert nichts, versendet nichts und lässt Sitzungen unverändert. Nach dem Schließen bleibt das Formular ausgefüllt. (#133)
- Dependabot schlägt keine Major-Updates für npm-Abhängigkeiten mehr vor.
- Abhängigkeiten wurden über Dependabot aktualisiert. (#140)

## 0.4.0 – 30. Dezember 2026

- Rechnungen lassen sich stornieren. Es entsteht eine Stornorechnung mit der nächsten Nummer und negativen Beträgen, auf Wunsch per Mail an den Patienten. (#134)
- Übernommene Sitzungen sind nach der Stornierung wieder abrechenbar. (#134)
- Stornierte Rechnungen und Stornorechnungen zählen weder als Umsatz noch als offene Rechnungen und erhalten keine Zahlungserinnerungen. Liste, Portal und Download kennzeichnen sie. (#134)

## 0.3.0 – 30. Dezember 2026

- Eingaben und Auswahlfelder in der Administration und der Dokumenttitel werden mit „Speichern“ übernommen. Schalter speichern weiter sofort. Vor dem Verlassen mit ungespeicherten Änderungen kommt eine Rückfrage. (#127)
- Formulare nutzen gemeinsame Feldbreiten und ordnen Felder je nach Platz neben- oder untereinander an. (#125)
- Erscheinungsbild bietet Farben für Löschaktionen, Eingabefelder und sekundäre Buttons. Löschaktionen sehen einheitlich aus. (#126)
- Dependabot schlägt monatlich Updates für Abhängigkeiten und GitHub Actions vor. (#131)
- Die Anwendung steht unter der Lizenz AGPL-3.0. (#136)

## 0.2.1 – 30. Dezember 2026

- Vorbelegte Preise im Rechnungsformular stehen mit Komma. (#116)
- Positionstexte und Sitzungsauszüge entfernen nur Markdown-Syntax und behalten Zeichen wie „#“ im Text. (#117)
- Rechnungsnummer, Datum und Betrag bleiben in Tabellen einzeilig, Beträge stehen rechtsbündig. (#118)
- Kurze Termine zeigen bei wenig Platz zuerst den Namen. (#113)
- Die Tagesansicht blättert tageweise und bietet eine Datumsauswahl. (#119)
- Der Änderungsverlauf eines Termins zeigt keine leeren Einträge und nennt Kenntnisnahme und Absagefelder. (#120)
- Kalenderzeiten stehen in einer kompakten Zeile je Wochentag und bieten eine Zeitauswahl. (#114)
- Einwilligungen, CalDAV- und Termineinstellungen zeigen beim Laden einen Ladehinweis. (#115)
- Hilfetexte haben einheitlichen Abstand, Dokumenttypen und die Scrollleiste folgen dem Farbschema, der untere Bereich der Seitenleiste ist kompakter. (#121)
- Die Monatsdiagramme der Übersicht zeigen ihre Werte direkt. (#122)
- Die Speichern-Buttons der Rechnungseinstellungen stehen rechtsbündig mit Abstand. (#123)
- Das CalDAV-Protokoll ist standardmäßig eingeklappt. (#124)

## 0.2.0 – 29. Dezember 2026

- Ein Klick auf einen externen Kalendertermin bleibt ohne Wirkung. Ein extern verschobener Termin steht im Wochenkalender zur gültigen Zeit und ist gekennzeichnet. (#99, #100)
- Flächenfarbe, Hinweisflächen und E-Mail-Schaltflächen folgen dem Erscheinungsbild. Datei-Uploads haben einen Auswahlbutton. (#101, #102, #108)
- Der Dokumente-Tab zeigt Ladehinweise erst nach dem Laden. „Löschung vormerken“ steht in der Kopfzeile. (#103, #104)
- Kurze Termine und Termine über den sichtbaren Zeitraum hinaus bleiben im Wochenkalender lesbar. Kalenderzeiten lassen sich eintippen. (#105, #107)
- Die Zeitabrechnung rundet die Stundenmenge und bildet den Betrag aus Menge und Stundensatz. (#106)
- Die Wochennavigation steht als „Vorherige Woche“, „Heute“, Wochenauswahl und „Nächste Woche“. (#110)
- Die Anwendungsversion ist 0.2.0. Die Anzeige unter „Abmelden“ folgt der Root-`package.json`. (#111)

## 0.1.0 – 14. Dezember 2026

- Die Zeitabrechnung rundet die Stundenmenge auf zwei Nachkommastellen und bildet den Betrag aus Menge und Stundensatz. Formular und PDF zeigen die Menge mit Komma.
- Der Wochenkalender zeigt einen extern geänderten Termin zur gültigen Zeit, kennzeichnet ihn und blendet den eigenen Eintrag nicht zusätzlich als externen Blocker ein. Ein Klick auf einen externen Termin bleibt ohne Wirkung.
- Kalenderzeiten unter Administration lassen sich eintippen. Kurze Termine und Termine über den sichtbaren Zeitraum hinaus bleiben im Wochenkalender lesbar.
- Flächenfarbe, Hinweisflächen und E-Mail-Schaltflächen folgen dem Erscheinungsbild. Datei-Uploads haben einen Auswahlbutton. Der Dokumente-Tab zeigt Ladehinweise erst nach dem Laden. „Löschung vormerken“ steht in der Kopfzeile.
- Der CalDAV-Parser liest Windows-Zeitzonen, gequotete Parameter, `VTIMEZONE` und `VALARM` und nennt bei einem unlesbaren Eintrag den Grund. Der Hinweis auf der Kalenderseite nennt „Jetzt synchronisieren“.
- Sitzungen lassen sich pauschal oder nach Zeit abrechnen. Mehrere Sitzungen eines Patienten stehen als eigene Positionen auf einer Rechnung. „Entfernen“ steht auch bei nur einer Position.
- Externe Kalendereinträge erscheinen als nur lesbare Blocker. Ein Rückblick-Zeitraum begrenzt Import und Export. Kalenderzeiten sind je Wochentag einstellbar.
- Erscheinungsbild speichert Farben für Oberfläche, Statistik und Kalender. Die Patienten-Detailseite teilt die Inhalte in Tabs. „Löschung vormerken“ steht rechts. Vorlagen verwenden deutsche Platzhalter.
- Datenschutz steht unter Administration. Heilpraktiker und Assistenten sehen dort nur diesen Eintrag. Briefpapier nimmt die Abstände je Dokumentart und das Rechnungslayout auf. Der Datenblock der Rechnung hat einen Abstand zum rechten Seitenrand. Die Administration ist nach Praxis, Fachlichem, Zugängen und Technik geordnet. Die Kalenderseite nennt CalDAV und eine Beispieladresse.
- Unterseiten haben einen Zurück-Pfeil. Die Rechnungserstellung sucht aktive Patienten. Der öffentliche Rechnungsdownload sendet den Code beim Aufruf. Der Änderungsverlauf eines Termins zeigt nur geänderte Felder. Aktionsbuttons stehen rechtsbündig.
- Offene Bedienfehler und Lücken aus den Issues: Datumsfilter, Rechnungsbeträge mit Komma, SMTP-STARTTLS, Praxisdaten in der Administration, Terminabsage, Zahlungsstatus, Dokumenttitel, Briefpapier, Anamnesestatus, Portal-Einladung, HTML-Mails, getrennte Portal-Sitzung, Portal-Auftritt, Terminkalender in der Übersicht und weitere Oberflächenkorrekturen.
- Termineinstellungen unter Administration: Standardlänge neuer Termine und Erinnerungszeitraum in Tagen, beide mit Sofortspeicherung. Neue Termine schlagen das Ende aus der Standardlänge vor. Ein Job versendet Terminerinnerungen zum eingestellten Kalendertag.
- Briefpapier unter Administration für Briefe, Atteste, Einverständnisse und Rezepte: PDF oder SVG, Formatgröße und optional eigene Vorlage für Folgeseiten. Die nächste erzeugte PDF verwendet den gespeicherten Stand.
- Rechnungslayout mit Formatgröße DIN A4, DIN A5 oder Letter. Der Nummernkreis folgt einem Muster mit Startnummer. Schriftfamilien lassen sich hochladen und gelten für Rechnungen, Briefe, Atteste, Einverständnisse und Rezepte.
- Mitarbeiter aktivieren OTP im Profil per Authenticator-App oder E-Mail. Nach der Bestätigung verlangt die Anmeldung den Code. `DISABLE_OTP=true` schaltet die Abfrage global ab. Geheimnisse liegen verschlüsselt.
- Das Praxis-Logo erscheint in der Sidebar und auf der Login-Seite größer, zentriert und proportional. Ohne eigenes Logo bleibt die Textmarke. Die App-Icons bleiben unverändert.
- SVG-Uploads für Logo, Icon und Briefbogen akzeptieren gültige Inkscape-Dateien. Abgelehnt werden nur tatsächliche Skript-Elemente, `javascript:`-URLs und Event-Handler.
- Praxisdaten liegen unter Administration. Das Rechnungsformular zeigt den gespeicherten Stand und ändert ihn nicht.
- Datei-Uploads laufen über Drop-Flächen. Dokumente dürfen zusätzlich Text und Markdown sein und lassen sich im Browser anzeigen. Die Liste zeigt, wo möglich, eine Vorschau.
- Administrator und Heilpraktiker löschen eine erfasste Einwilligung nach Bestätigung. Das Löschen schreibt ein AuditEvent.
- Terminanlage von der Patientenseite wählt den Patienten vor. Eine Wochenansicht mit Kalenderwoche zeigt bestehende Termine, setzt den Beginn per Klick und hebt Überschneidungen hervor. Das Formular bleibt ohne Kalender nutzbar.
- Rechnungslayout unter Administration: Briefbogen der ersten Seite und der Folgeseiten als PDF oder SVG, einstellbare Maße und Live-Vorschau. Die nächste Rechnung verwendet den gespeicherten Stand.
- Praxis-Logo, App-Icon und Anwendungsname unter Administration. Das Logo erscheint in Sidebar, Login und auf der Rechnung. Aus Logo oder quadratischem Bild entstehen Favicon und App-Icons.
- Übersicht mit Umsatz, offenen Rechnungen, Auslastung und häufigen Behandlungen. Die Grafiken filtern nach Kalenderjahr.
- Einwilligungen mit Version und Zeitpunkt. Zugriffe auf die Patientenakte stehen im Audit neben den Änderungen.
- Löschvormerkung und Löschlauf nach Frist. Das Protokoll bleibt, Name und Anschrift nicht. Auftragsverarbeiter unter Datenschutz.
- Assistent ohne Rechnungsausstellung, Benutzerverwaltung und Löschung. Heilpraktiker mit vollen fachlichen Rechten, Administration nur für den Administrator.
- Vorlagen unter Administration für Briefe, Atteste, Einverständnisse und Rezepte. Aus einer Vorlage entsteht ein PDF am Patienten. Eine geänderte Vorlage gilt nur für neue Dokumente.
- Rezepte mit PDF, in der Patientenakte und im Portal, sobald sie freigegeben sind.
- Dokumente lassen sich hochladen oder aus einer Vorlage erzeugen. Im Portal bleiben nur freigegebene sichtbar. PDF, Text und Markdown lassen sich anzeigen, die Datei weiter herunterladen.
- Patientenportal: Anmeldung nur noch mit Einmalcode per E-Mail. Die Einladung bestätigt die Adresse, ein Passwort gibt es nicht. Der Code gilt zehn Minuten und nur einmal. Im Versand-Debugmodus bleibt die Code-Mail in der Ablage.
- Patientenportal mit eigenem Login, getrennt von den Mitarbeiterkonten. Einladung per E-Mail. Eigene Termine, Rechnungen und freigegebene Dokumente.
- Im Portal sieht der Patient nur eigene Termine, Rechnungen und freigegebene Dokumente und kann Rechnungen und Dokumente herunterladen.
- Dokumente am Patienten mit Titel, Datei und Schalter für die Portal-Freigabe.
- Monorepo-Grundgerüst: pnpm-Workspaces, NestJS-API, React/Vite, Shared-Package, Docker, Prisma/MariaDB.
- Laufzeitkonfiguration über `config/config.example.yaml` und `/config/config.yaml`.
- `GET /api/health` ohne Anmeldung und ohne Datenbank.
- Staff-Anmeldung mit serverseitiger Session (HttpOnly-Cookie `hp.sid`, Pfad `/api`, SameSite=Lax). Das Portal nutzt das eigene Cookie `hp.portal.sid`.
- Passwort-Reset per E-Mail, Token 15 Minuten, einmalig gültig.
- Benutzerverwaltung unter Administration. Der letzte Administrator bleibt.
- Grundlayout mit einklappbarer Sidebar. Der Zustand bleibt im Browser.
- Anwendungsversion unter der Abmelden-Schaltfläche.
- Schieberegler speichern boolesche Werte sofort.
- Patienten anlegen, ändern, aktivieren und deaktivieren. Hartes Löschen gibt es nicht.
- Patientenliste mit Filter „nur aktive“, Suche und 30 Zeilen je Seite.
- Detailseite mit Stammdaten, Aktiv-Schalter und Kennzahlen-Platzhaltern.
- Jede Patientenänderung schreibt ein AuditEvent mit Akteur und Zeitpunkt.
- Die Auswahl für neue Termine und Rechnungen enthält nur aktive Patienten.
- Technische Kennung, Pakete und Pfade heißen `hp`. Der Anzeigename ist Praxisverwaltung.
- Sitzungsnotizen mit Datum, Dauer oder Start- und Endzeit und Markdown-Inhalt.
- Status nicht abgerechnet oder abgerechnet. Neue Sitzungen sind nicht abgerechnet.
- Liste der Sitzungen auf der Patientendetailseite, neueste zuerst. Die Kennzahl letzte Sitzung zeigt das Datum.
- Übersicht nicht abgerechneter Sitzungen mit Filter nach Zeitraum, Patient und Status.
- Anlegen, Ändern, Statuswechsel und Löschen einer Sitzung schreiben ein AuditEvent.
- Termine anlegen und ändern. Der nächste Termin auf der Patientenseite zeigt den frühesten relevanten Beginn.
- CalDAV-Zugang in der Administration. Das Passwort liegt verschlüsselt, die Oberfläche zeigt es nicht.
- Abgleich über die UID, manuell oder alle 15 Minuten. Externe Verschiebung und Löschung erzeugen eine Aufgabe und warten auf Übernehmen, Ablehnen, Anpassen, Reaktivieren oder Kenntnisnahme.
- Ein zweiter Abgleich erzeugt keine doppelten Termine oder Aufgaben. Jeder Lauf schreibt ein Protokoll.
- Anamnese-Vorlagen unter Administration mit Feldern vom Typ Text, Auswahl, Datum und Mehrfachauswahl. Vorlagen lassen sich aktivieren und deaktivieren.
- Anamnesen ausfüllen und ändern. Die Patientenseite zeigt sie neueste zuerst. Eine deaktivierte Vorlage ist für neue Anamnesen nicht wählbar.
- Therapiepläne anlegen, ändern und einem Patienten zuordnen. Die Patientenseite zeigt sie neueste zuerst.
- Anlegen und Ändern von Vorlagen, Anamnesen und Therapieplänen schreiben ein AuditEvent.
- Anamnese-Bögen können einem Patienten zugewiesen werden. Die E-Mail enthält einen einmaligen Link zur Portal-Anmeldung. Ohne gültige Adresse wird nichts zugewiesen und nichts versendet.
- Im Portal füllt der Patient den Bogen auf schmalen Displays aus. Antworten werden sofort gespeichert. „Anamnese beendet“ legt eine Version mit Zeitstempel an.
- Mitarbeiter sehen an der Anamnese die Versionen und die Änderungen zwischen zwei Versionen.
- Das Suchfeld „Patienten suchen“ in den Termin- und Sitzungslisten steht auf einer Höhe mit den benachbarten Feldern.
- Rechnungen mit Praxis, Patient, Titel und Positionen. Positionen entstehen manuell oder aus nicht abgerechneten Sitzungen. Die Menge ist die Dauer in Minuten. Übernommene Sitzungen werden abgerechnet. Eine zweite Übernahme wird abgelehnt.
- Heilbehandlungen ohne MwSt. Einzelne Positionen können 19 % ausweisen. Kleingewerbe und der Positionsschalter liegen in der Administration.
- Ausstellung schreibt PDF und YAML und versendet die Mail. Der Versand-Debugmodus legt Mail, PDF und YAML ab und schreibt nicht an die Patientenadresse.
- Sicherer Download: der Link sendet einen Code an die Rechnungs-E-Mail, danach ist die PDF ladbar. Das gilt auch im Debugmodus.
- Manuelle Zahlungserinnerung setzt den Status auf gesendet. Erledigt nimmt die Rechnung aus den offenen Rechnungen des Patienten.
- GiroCode, wenn Bankverbindung und Betrag vorliegen. ZUGFeRD lässt sich in der Administration einschalten.
