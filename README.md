# Sonomorph

Studio de vizualuri audioreactive de la Stu. Vizuina. Încarci o piesă, alegi între trei compoziții matematice și exporți video cu sunetul inclus. Procesarea are loc în browser, pe dispozitiv. Demo-ul original „Violet Current” este sintetizat local.

## Pornire

Ai nevoie de Node.js 18 sau mai nou pentru serverul local și teste. Aplicația livrată browserului este statică și nu are dependențe npm.

```sh
npm start
```

Deschide http://127.0.0.1:4173. Rulează `npm test` pentru verificările motorului.

## Folosire

1. Apasă **Import audio** și alege un WAV, MP3, FLAC sau alt format pe care browserul îl poate decoda. Poți încerca direct și piesa demo.
2. Ascultă sau deplasează cursorul pe forma de undă. Motorul folosește analiza întregii piese inclusiv atunci când sari direct la un moment din mijloc.
3. Alege **Orbit**, **Bloom** sau **Flux**, paleta, complexitatea și mișcarea. Poți adăuga o imagine de fundal și poți lucra în 16:9 sau 9:16.
4. În **Export video** selectează 1080p sau 4K. În browsere cu encodere WebCodecs VP8 și Opus, studioul randează fiecare cadru la poziția lui pe piesă și salvează WebM la 30 fps. Durata randării depinde de dispozitiv. Când acele encodere lipsesc, studioul oferă înregistrare în timp real prin MediaRecorder, dacă este disponibilă. În acest mod păstrează tabul vizibil. După randare, apasă **Save video**. Exportul păstrează datele comprimate în memorie până la salvare.

## Pe un site sau ca aplicație

Publică `index.html`, `studio.css`, `manifest.webmanifest`, `sw.js`, `assets/` și `src/` împreună pe un host static cu HTTPS. Căile sunt relative, inclusiv cele pentru worker și cache. Poți găzdui studioul și la o adresă precum `/sonomorph/`. Hostul trebuie să livreze modulele JavaScript cu tip MIME JavaScript.

Pentru întregul editor, inserează în pagina ta:

```html
<iframe src="/sonomorph/" title="Sonomorph Studio" width="100%" height="820" allow="fullscreen" allowfullscreen></iframe>
```

Pentru un player compact, pune piesa pe aceeași origine cu studioul și indică fișierul în parametrul `track`. Redarea pornește la apăsarea butonului Play.

```html
<iframe src="/sonomorph/?embed=1&amp;track=./music/curge.mp3&amp;title=Curge" title="Curge — Sonomorph" width="100%" height="520" allow="fullscreen" allowfullscreen></iframe>
```

Pentru folosire ca aplicație, deschide adresa studioului direct și folosește comanda de instalare sau de adăugare pe ecranul principal din browser, dacă este disponibilă. După prima încărcare completă, interfața, demo-ul și importul de fișiere locale funcționează offline. Fișierele audio și imaginile importate aparțin sesiunii curente. Piesele furnizate prin URL au nevoie de acces la host. La o versiune nouă a aplicației, schimbă versiunea cache-ului din `sw.js`.

## Motorul reutilizabil

- `src/analysis.js` primește canale PCM și rata de eșantionare. FFT cu fereastră Hann produce curbe de energie, bas, medii, înalte și flux spectral. Puterile canalelor se combină după FFT pentru a păstra și materialul stereo în antifază. O anvelopă lentă și integrala mișcării urmăresc evoluția piesei. Amprenta spectrală determină parametrii inițiali.
- `frameAt(track, seconds)` calculează direct starea unui cadru. Aceleași date PCM și aceleași setări reproduc compoziția la orice poziție. Decodoarele sau ratele de eșantionare diferite pot produce amprente diferite.
- `src/geometry.js` generează geometria tridimensională a celor trei forme independent de interfață. Orbit folosește un nod toroidal, Bloom suprapune armonice, iar Flux urmărește o traiectorie a atractorului Lorenz. `src/renderer.js` o proiectează pe canvas cu WebGL și are un renderer Canvas 2D pentru dispozitive fără WebGL.
- `src/audio.js` gestionează transportul și analiza în worker. `src/offline-export.js` encodează cadre video și audio cu timestampuri explicite. `src/webm.js` construiește un fișier WebM indexat pentru seek. `src/export.js` asigură înregistrarea de compatibilitate. Un shell desktop sau mobil poate reutiliza motorul și poate adăuga propriul encoder.

Prima distribuție standalone este PWA. Exportul folosește encoderele expuse de browser. Proiectul nu cere cont, chei API sau servicii externe.

