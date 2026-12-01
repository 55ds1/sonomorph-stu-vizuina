# Sonomorph

Studio de vizualuri audioreactive de la Stu. Vizuina. Încarci o piesă, alegi între nouă compoziții matematice și exporți video cu sunetul inclus. Procesarea are loc în browser, pe dispozitiv. Demo-ul original „Violet Current” este sintetizat local.

## Pornire

Ai nevoie de Node.js 18 sau mai nou pentru serverul local și teste. Aplicația livrată browserului este statică și nu are dependențe npm.

```sh
npm start
```

Deschide http://127.0.0.1:4173. Rulează `npm test` pentru verificările motorului.

## Folosire

1. Apasă **Import audio** și alege un WAV, MP3, FLAC sau alt format pe care browserul îl poate decoda. Poți încerca direct și piesa demo.
2. Ascultă sau deplasează cursorul pe forma de undă. Motorul folosește analiza întregii piese inclusiv atunci când sari direct la un moment din mijloc.
3. Alege una dintre cele nouă forme, de la **Orbit** la **Corona**, paleta, complexitatea și mișcarea. Poți adăuga o imagine de fundal și poți lucra în 16:9 sau 9:16.
4. În **Export video** selectează 1080p sau 4K. În browsere cu encodere WebCodecs VP8 și Opus, studioul randează fiecare cadru la poziția lui pe piesă și salvează WebM la 30 fps. Durata randării depinde de dispozitiv. Când acele encodere lipsesc, studioul oferă înregistrare în timp real prin MediaRecorder, dacă este disponibilă. În acest mod păstrează tabul vizibil. După randare, apasă **Save video**. Exportul păstrează datele comprimate în memorie până la salvare.

## Cum devine un atac audio mișcare în imagine

Pe o notă de bas auzi atât momentul în care intră, cât și corpul notei care continuă. Sonomorph le urmărește separat. La fiecare 40 ms, motorul compară spectrul cu cel din intervalul anterior și adună creșterile de amplitudine de pe toate frecvențele. Din această sumă obține o curbă continuă, `attack`, numită flux spectral pozitiv. Curbele sunt normalizate în raport cu piesa, folosind percentila 96 și un prag minim pentru pasajele foarte slabe.

| Ce măsoară motorul | Ce vezi în video |
| --- | --- |
| Atacul pe întreg spectrul | Forma se dilată puțin la intrarea sunetului. Atacul contribuie și la viteza cu care evoluează geometria în acel interval. |
| Basul sub 240 Hz | Mărește forma cât timp există energie în joase. La valori normalizate egale, contribuția directă a basului la scară este de trei ori mai mare decât cea a atacului. |
| Mediile de la 240 Hz până sub 2,4 kHz și înaltele de la 2,4 kHz în sus | Modifică amplitudinea ondulațiilor filamentelor. Controlul **Complexity** influențează cât de vizibilă este deformarea. |
| Energia totală, urmărită mai lent | Deschide mănunchiul de filamente și contribuie la viteza mișcării pe parcursul unui pasaj susținut. |

**Exemplu măsurat.** Pentru un ton de 100 Hz pornit la 0,40 s și menținut la aceeași amplitudine, motorul a dat `bass ≈ 1,00` și `attack = 1,30` la intrare. La 0,60 s, basul era tot la `1,00`, iar atacul coborâse la `0,00`. În imagine se vede un impuls scurt peste dilatarea care ține cât nota. Ferestrele FFT se suprapun, iar pozițiile intermediare se interpolează. Un impuls se poate întinde și în intervalul vecin de 40 ms.

Orbit, Bloom și Flux folosesc aceleași măsurători pe geometrii diferite. Paleta și forma sunt alese în editor. Pe lângă fluxul global, fiecare bandă are acum propria curbă de atac și propria revenire. Un atac în joase dilată forma, unul în medii trimite o ondulație prin filamente, iar unul în înalte produce sclipiri scurte, mai vizibile cu WebGL. Pragurile adaptive urmăresc schimbările de spectru. Acestea sunt reacții pe benzi de frecvență și se pot suprapune când un instrument atacă în mai multe benzi.

La exportul cadru cu cadru, cadrul cu indexul `i` folosește poziția `i / 30` secunde din analiza piesei. De exemplu, cadrul 300 folosește exact starea de la 0:10, aceeași poziție pe care o poți verifica în preview.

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
- `src/geometry.js` generează geometria tridimensională a celor nouă forme independent de interfață. Orbit folosește un nod toroidal, Bloom suprapune armonice, iar Flux urmărește o traiectorie a atractorului Lorenz. Eclipse pune un Bloom în interiorul lui Orbit. Chimera suprapune un Bloom și o traiectorie Lorenz rotită. Cele două straturi împart același buget de filamente și răspund împreună la atacuri. `src/renderer.js` o proiectează pe canvas cu WebGL și are un renderer Canvas 2D pentru dispozitive fără WebGL.
- `src/audio.js` gestionează transportul și analiza în worker. `src/offline-export.js` encodează cadre video și audio cu timestampuri explicite. `src/webm.js` construiește un fișier WebM indexat pentru seek. `src/export.js` asigură înregistrarea de compatibilitate. Un shell desktop sau mobil poate reutiliza motorul și poate adăuga propriul encoder.

Prima distribuție standalone este PWA. Exportul folosește encoderele expuse de browser. Proiectul nu cere cont, chei API sau servicii externe.

## Next steps

Prioritatea propusă pentru v0.2 este ca atacurile să aibă gesturi vizuale ușor de recunoscut într-un mix întreg.

- [x] **1. Măsurăm atacurile separat pe joase, medii și înalte.** Folosim praguri adaptive pe fiecare bandă și urmărim momentul și intensitatea fiecărui vârf. Verificăm cu kick izolat, snare, hi-hat rapid și bas susținut. Basul ținut ar trebui să producă un singur accent la intrare.
- [ ] **2. Dăm fiecărei benzi un gest vizual.** Ca prim experiment, un atac în joase împinge forma spre exterior, unul în medii trimite o undă prin filamente, iar unul în înalte aprinde scurt câteva fire. Fiecare gest are propria revenire. Un singur control **Impact** reglează cât de pronunțate sunt toate trei.
- [ ] **3. Verificăm sincronizarea pe muzică.** Comparăm în preview și export un click la timpi cunoscuți, un pasaj cu double-kick la 155 BPM și un mix cu cinele peste snare. Măsurăm distanța în cadre dintre lovitură și accentul vizual. Dacă pasul actual de 40 ms unește lovituri apropiate, micșorăm pasul pentru detecția atacurilor.
- [ ] **4. Compunem tranziții pe secțiuni.** Comparăm energia, timbrul și densitatea atacurilor pe mai multe secunde. Într-un exemplu cu strofă, build-up și breakdown, urmărim o schimbare graduală în build-up și un accent la intrarea breakdown-ului. Păstrăm aceeași evoluție la replay, seek și export.
- [ ] **5. Validăm exportul pe o piesă întreagă.** Măsurăm durata randării, memoria maximă și sincronizarea la început, mijloc și final, întâi în 1080p vertical, apoi în 4K pe desktop.

## Windows desktop

Extrage arhiva portabilă și deschide `Sonomorph.exe`. Păstrează executabilul și fișierele extrase în același folder. Editorul rulează local și deschide dialogul Windows de salvare după ce alegi **Save video**.

Pentru a construi versiunea desktop din surse, folosește Node.js 22.12+ și rulează `npm ci`, apoi `npm run desktop`. Comanda `npm run package:win` creează un folder portabil Windows x64 în `dist/Sonomorph-win32-x64/`.

În **Export video**, poți lăsa câmpul **End** gol pentru a ajunge până la finalul piesei sau poți seta timpii **Start** și **End** în secunde. **Start at playhead** preia poziția curentă. Fragmentul păstrează starea vizuală din analiza piesei întregi și include doar audio-ul din intervalul ales.

## Motion Lab

- **Visual form** oferă nouă forme, inclusiv Helix, Prism, Vortex și Corona. **Palette** oferă opt palete.
- Slider-ele **Complexity** și **Motion** stabilesc valorile de bază. Fiecare **Beat range** limitează cât poate adăuga atacul, iar marcajul luminos arată valoarea efectivă din acel moment. La zero, reglajul rămâne manual. **Impact** controlează dilatarea, ondulațiile și sclipirile pe atac.
- **Background** acceptă până la două imagini. Poți păstra culorile originale, aplica paleta sau activa pulsația pe ritm. **Image blend** dozează cele două imagini.
- Pentru batch export, alege forma, paleta, aspectul și intervalul, apoi apasă **Add to queue**. Închide dialogul și repetă pentru următoarea variantă. **Render queue** randează secvențial. După randare, fiecare rezultat are propriul buton **Save**. Coada și fișierele pregătite pentru salvare rămân în memorie pe durata sesiunii.
