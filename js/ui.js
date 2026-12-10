/* =============================================================================
   RADA · ui.js — i controlli attorno al canvas

   Cursori, mood, lingua, avvio e riga di stato restano elementi HTML: sono
   comandi standard, e come tali funzionano meglio se il browser li conosce
   (accessibilità, tastiera, comportamento nativo). Il canvas è puro
   display: disegna il campo e la fascia, e non ascolta nulla.
============================================================================= */

const $ = id => document.getElementById(id);

/* --- valori accanto ai cursori ------------------------------------------- */
/* "Cursore → efficace" ogni volta che i due differiscono. In Rada capitava
   solo a calore e spazio, che l'ora inclina; qui capita quasi sempre e a
   quasi tutti, perché la deriva non sta mai ferma. È il modo in cui lo
   strumento resta onesto: il cursore dice dove l'hai messo, il secondo numero
   dice che cosa sta suonando davvero.                                      */
function due(cursore, efficace, suffisso) {
  const a = Math.round(cursore), b = Math.round(efficace);
  return (a === b) ? fmtInt(a) + suffisso : fmtInt(a) + "→" + fmtInt(b) + suffisso;
}

function readouts() {
  $("vSpread").textContent = due(G.spread, effG.spread, "%");
  $("vWarmth").textContent = due(G.warmth, effWarmth * 100, "%");
  $("vRev").textContent    = due(G.rev,    effRev * 100,    "%");
  $("vDens").textContent   = T("ctl.densValue", { n: due(G.dens, effG.dens, "") });
  $("vHead").textContent   = due(G.head, effG.head, "%");

  /* La deriva sta qui e non in `onRealignChange` perché non ha un "cambio" da
     ascoltare: si muove sempre, e va riletta come si rilegge un cursore.

     Due dati su due righe. Il conteggio dice quanta strada, la nota dice
     dove si è adesso, e la seconda è l'unica cosa che l'interfaccia dichiari
     in termini musicali espliciti: ci sta perché Rada2 va suonata sopra, e a
     chi accompagna un conteggio di passi non basta. Prima al suo posto
     c'erano i centesimi di scarto della tonica, che con l'accordatura fissa
     sono sempre zero.

     L'etichetta è invariabile, quindi qui non serve il plurale: era la sola
     ragione per cui il dizionario teneva due chiavi. La nota non passa dal
     dizionario perché non è una frase — è un nome, e i nomi delle dodici
     tonalità sono già una tavola per lingua.                             */
  $("quinte").textContent = T("quinte", { q: fmtInt(passiQuinta) });
  $("nota").textContent   = tonalitaName(tonalita());

  /* Il circolo in fondo legge gli stessi due numeri, e si riscrive solo
     quando cambiano: un passo di quinta ogni due minuti e mezzo, non otto
     volte al secondo come questa funzione.                                */
  syncQuinte();
}
setInterval(readouts, 120);

/* --- indicatore di riallineamento ----------------------------------------
   Le unità e il separatore decimale cambiano con la lingua: "4,7 ore" in
   italiano, "4.7 hours" in inglese, "約4.7時間で一巡" in giapponese. Se ne
   occupa Intl, non un replace cablato. La frase serve alle due classi, quindi
   si compone in un posto solo.                                             */
function fraseRiallineamento(l) {
  const sep = T("unit.sep");
  let t;
  if (l < 3600)       t = fmtInt(Math.round(l / 60)) + sep + T("unit.min");
  else if (l < 86400) t = fmtOne(l / 3600)           + sep + T("unit.hours");
  else                t = fmtOne(l / 86400)          + sep + T("unit.days");
  return T("realign", { t });
}

function onRealignChange() {
  $("realign").textContent = fraseRiallineamento(realignSeconds());
  syncLinee();         // i mood riscrivono le durate: le righe devono seguirli
}

/* --- le due righe di stato ------------------------------------------------
   Stessa frase per tutt'e due, con una sola variabile a cambiare: `when` è
   l'ora sopra le gocce e il giorno sopra i tessuti. Erano due coppie di voci
   nel dizionario finché la prima contava anche le frasi attive; tolto quel
   conteggio le due frasi coincidono, e tenerle separate avrebbe soltanto
   raddoppiato il lavoro di chi traduce.                                    */
function scriviRiga(idRiga, idTesto, viva, when, palette) {
  const st = $(idRiga), txt = $(idTesto);
  st.classList.toggle("live", viva);
  if (viva) { txt.textContent = T("status.playing", { when, palette }); return; }
  // "in attesa" solo alla prima apertura; dopo un ascolto è una pausa
  const state = ctx ? T("status.paused") : T("status.idle");
  txt.textContent = T("status.stopped", { state, when, palette });
}

function refreshStatus() {
  const d = new Date(), h = d.getHours();
  currentPalette = timePalette(h);
  const hh = String(h).padStart(2, "0"), mm = String(d.getMinutes()).padStart(2, "0");
  scriviRiga("status", "statusText", running, hh + ":" + mm, paletteName(currentPalette.id));
}

/* La riga della stagione, sopra i comandi dei tessuti: stessa forma di
   quella delle frasi, altra scala del tempo — là l'ora, qui il mese.

   Il punto pulsa quando suonano i TESSUTI, non l'intero strumento: è la riga
   di questa classe, e deve dire di questa classe. Chi mette in pausa i
   tessuti e lascia le gocce vede la riga delle frasi viva e questa spenta. */
function refreshStagione() {
  const d = new Date();
  currentSeason = seasonPalette(d.getMonth());
  scriviRiga("statusStagione", "statusStagioneText",
             running && tessutiOn, fmtGiorno(d), seasonName(currentSeason.id));
}

function refreshTutteLeRighe() { refreshStatus(); refreshStagione(); }
setInterval(refreshTutteLeRighe, 15000);

/* Chiamata da audio.js quando il motore si accende o si spegne: i segni di
   avvio e le due righe di stato devono seguirlo.                           */
function onPowerChange() {
  syncModi();
  refreshTutteLeRighe();
}

/* --- cursori -------------------------------------------------------------- */
PARAMS.forEach(k => {
  $(k).addEventListener("input", e => { GT[k] = +e.target.value; });
});

/* --- quadranti ad arco -----------------------------------------------------
   I dieci comandi d'insieme si girano invece che trascinarsi. L'input nativo
   resta la SORGENTE DI VERITÀ: l'arco legge il puntatore, lo traduce in
   valore, lo scrive nell'input e gli fa emettere `input`. Da lì in poi non
   cambia niente — i due ascoltatori qui sopra e quelli dei tessuti non sanno
   che esiste un arco, e continuerebbero a funzionare anche togliendolo.

   È lo stesso schema del doppio binario del reticolo, e per la stessa
   ragione: un comando disegnato non ha tastiera, non ha nome accessibile e
   non si lascia leggere da uno screen reader. Quello che il browser sa fare
   si lascia fare al browser.

   GEOMETRIA — centro (70,70) in unità del viewBox, arco da 200° a −20°, cioè
   220° con il settore morto in basso. I raggi sono incastrati come lo erano i
   pixel della scala diritta: il filo passa a 65, le tacche pendono da 60 a 54
   sotto di lui, e l'indice le attraversa da 51 a 69 — fuori da tutt'e due,
   come il pomello rettangolare sporgeva sopra e sotto la linea. Il raggio
   massimo è 69 e il centro sta a 70: l'arco tocca il bordo sinistro del
   viewBox senza uscirne.                                                    */
const NS_SVG = "http://www.w3.org/2000/svg";
const Q_CX = 70, Q_CY = 70;              // centro
const Q_A0 = 200, Q_A1 = -20;            // dal capo sinistro al capo destro
const Q_FILO = 65;                       // il filo continuo
const Q_TACCA_INT = 54, Q_TACCA_EST = 60;
const Q_IND_INT = 51, Q_IND_EST = 69;
const Q_DIV = 12;                        // dodici divisioni, come la scala diritta

const quadranti = [];

function puntoQ(t, r) {
  const a = (Q_A0 + (Q_A1 - Q_A0) * t) * Math.PI / 180;
  return [Q_CX + r * Math.cos(a), Q_CY - r * Math.sin(a)];
}

function quadrante(host) {
  const input = $(host.dataset.per);
  const min = +input.min, max = +input.max;
  /* `step` non dichiarato vale "1" per il browser ma stringa vuota qui: senza
     il ripiego i quadranti di Ampiezza e Densità scatterebbero a passo zero,
     cioè continuo, e la lettura mostrerebbe decimali che l'input non ha. */
  const passo = +input.step || 1;

  const svg = document.createElementNS(NS_SVG, "svg");
  svg.setAttribute("viewBox", "0 0 140 96");
  svg.setAttribute("aria-hidden", "true");   // il comando è l'input, non questo

  const filo = document.createElementNS(NS_SVG, "path");
  const [fx0, fy0] = puntoQ(0, Q_FILO), [fx1, fy1] = puntoQ(1, Q_FILO);
  /* arco grande (220° > 180°) e verso orario: l'angolo cala da 200 a −20, e
     con la y rivolta in giù un angolo che cala gira in senso orario.       */
  filo.setAttribute("class", "quadranteFilo");
  filo.setAttribute("d", "M" + fx0.toFixed(2) + " " + fy0.toFixed(2) +
                         "A" + Q_FILO + " " + Q_FILO + " 0 1 1 " +
                         fx1.toFixed(2) + " " + fy1.toFixed(2));
  svg.appendChild(filo);

  /* Le tacche in un tracciato solo: tredici elementi separati sarebbero
     tredici chiamate di disegno per quadrante, centotrenta sulla pagina. */
  let d = "";
  for (let i = 0; i <= Q_DIV; i++) {
    const [x1, y1] = puntoQ(i / Q_DIV, Q_TACCA_INT);
    const [x2, y2] = puntoQ(i / Q_DIV, Q_TACCA_EST);
    d += "M" + x1.toFixed(2) + " " + y1.toFixed(2) +
         "L" + x2.toFixed(2) + " " + y2.toFixed(2);
  }
  const tacche = document.createElementNS(NS_SVG, "path");
  tacche.setAttribute("class", "quadranteTacca");
  tacche.setAttribute("d", d);
  svg.appendChild(tacche);

  const indice = document.createElementNS(NS_SVG, "line");
  indice.setAttribute("class", "quadranteIndice");
  svg.appendChild(indice);

  host.appendChild(svg);

  let ultimo = null;
  const posa = () => {
    const v = +input.value;
    if (v === ultimo) return;             // nessuno riscriva un valore che c'è già
    ultimo = v;
    const t = (v - min) / (max - min);
    const [x1, y1] = puntoQ(t, Q_IND_INT), [x2, y2] = puntoQ(t, Q_IND_EST);
    indice.setAttribute("x1", x1.toFixed(2)); indice.setAttribute("y1", y1.toFixed(2));
    indice.setAttribute("x2", x2.toFixed(2)); indice.setAttribute("y2", y2.toFixed(2));
  };

  /* Dal puntatore all'angolo, e dall'angolo al valore. Sotto l'arco c'è un
     settore morto di 140°: lì il puntatore va al capo più vicino, invece di
     far saltare l'indice da un estremo all'altro mentre si trascina.      */
  const daPuntatore = ev => {
    const r = svg.getBoundingClientRect();
    const x = (ev.clientX - r.left) / r.width * 140;
    const y = (ev.clientY - r.top) / r.height * 96;
    let a = Math.atan2(Q_CY - y, x - Q_CX) * 180 / Math.PI;
    if (a < Q_A0 - 360) a += 360;         // il tratto oltre i 180° torna in alto
    if (a < Q_A1) a = (a > -90) ? Q_A1 : Q_A0;
    const t = Math.min(1, Math.max(0, (Q_A0 - a) / (Q_A0 - Q_A1)));
    /* arrotondato al passo dell'input, e ripulito dal pelo di errore che
       moltiplicare per 0,01 lascia dietro (1,1000000000000001) */
    const v = Math.min(max, Math.max(min,
      +(min + Math.round(t * (max - min) / passo) * passo).toFixed(6)));
    if (v !== +input.value) {
      input.value = v;
      input.dispatchEvent(new Event("input", { bubbles: true }));
    }
  };

  svg.addEventListener("pointerdown", ev => {
    daPuntatore(ev);                      // prima il valore: se la cattura non
    ev.preventDefault();                  // riesce, il clic deve valere lo stesso
    try {
      svg.setPointerCapture(ev.pointerId);
      input.focus({ preventScroll: true });
    } catch (e) { /* si trascina comunque, senza cattura */ }
  });
  svg.addEventListener("pointermove", ev => {
    if (svg.hasPointerCapture(ev.pointerId)) daPuntatore(ev);
  });
  const rilascia = ev => {
    try { svg.releasePointerCapture(ev.pointerId); } catch (e) {}
  };
  svg.addEventListener("pointerup", rilascia);
  svg.addEventListener("pointercancel", rilascia);

  input.addEventListener("input", posa);
  quadranti.push(posa);
  posa();
}

/* I mood scrivono nei cursori senza emettere `input` — lo fanno apposta, per
   non far ripartire i piani dieci volte di fila — quindi gli archi vanno
   risvegliati a mano. La guardia dentro `posa` fa sì che costi qualcosa solo
   per quelli che sono davvero cambiati.                                     */
function aggiornaQuadranti() { quadranti.forEach(f => f()); }

document.querySelectorAll(".quadrante").forEach(quadrante);

/* --- mood: preset sonori + durate delle frasi + nuove idee -----------------
   Il bottone porta l'id del preset; l'etichetta arriva dal dizionario e viene
   riscritta a ogni cambio di lingua senza ricostruire i bottoni, così la
   selezione corrente non si perde.                                         */
const moodsEl = $("moods");
Object.keys(MOODS).forEach((id, i) => {
  const b = document.createElement("button");
  b.className = "mood" + (i === 0 ? " sel" : "");
  b.dataset.mood = id;
  b.textContent = moodName(id);
  b.onclick = () => {
    document.querySelectorAll("#moods .mood").forEach(x => x.classList.remove("sel"));
    b.classList.add("sel");
    const m = MOODS[id];
    PARAMS.forEach(k => { GT[k] = m[k]; G[k] = m[k]; $(k).value = m[k]; });
    aggiornaQuadranti();
    loops.forEach((L, k) => { L.target = L.period = m.periods[k]; L.idx = 0; });
    restartCycles();
    loops.forEach(regenerate);
    onRealignChange();
  };
  moodsEl.appendChild(b);
});

/* --- il modo del materiale, per classe --------------------------------------
   Un interruttore solo che mostra lo STATO, non due bottoni fra cui scegliere:
   quadro arancione e «deriva» quando le idee si rinnovano, quadro d'inchiostro
   e «ancora» quando restano ferme. È la stessa grammatica del quadratino di
   ogni linea — il segno dice come stanno le cose, e premerlo le cambia — e per
   questo qui l'etichetta nomina lo stato invece dell'azione.

   Il nome della classe sta dentro il bottone ma fuori campo: da solo «DERIVA»
   non direbbe deriva di che cosa, e chi ascolta la pagina sentirebbe due
   bottoni identici. Il nome accessibile lo compone il browser mettendo in fila
   i due pezzi — «Materiale delle frasi, deriva» — invece di comporlo il
   dizionario, che di frasi intere ne vuole una per voce.                   */
function costruisciSegno(box, classeCss, onClick) {
  const b = document.createElement("button");
  b.type = "button";
  b.className = "segno " + classeCss;

  const quadro = document.createElement("span");
  quadro.className = "segnoQuadro";
  quadro.setAttribute("aria-hidden", "true");

  const dove = document.createElement("span");   // il nome, fuori campo
  dove.className = "segnoDove";

  const nome = document.createElement("span");   // la parola visibile
  nome.className = "segnoNome";

  b.append(quadro, dove, nome);
  b.onclick = onClick;
  box.appendChild(b);
  return { b, dove, nome };
}

/* Due coppie di comandi, una per classe: a sinistra il modo del materiale, a
   destra l'avvio. Hanno la stessa grafica perché hanno la stessa grammatica —
   un quadro che mostra lo stato e una parola che lo nomina — e stanno agli
   estremi opposti della riga perché governano cose opposte: che cosa suona e
   se suona.                                                                */
const COPPIE = ["gocce", "tessuti"].map((classe, i) => {
  const box = $(i === 0 ? "modiFrasi" : "modiTessuti");
  const chiaveNome = i === 0 ? "modo.frasi" : "modo.tessuti";
  return {
    classe, chiaveNome,
    modo:  costruisciSegno(box, "segnoModo",  () => {
      MODI[classe] = MODI[classe] === "deriva" ? "ancora" : "deriva";
      syncModi();
    }),
    power: costruisciSegno(box, "segnoPower", () => toggleClasse(classe)),
  };
});

/* Una funzione sola tiene allineati i quattro bottoni. Il nome della classe
   sta dentro ciascuno ma fuori campo, e finisce con uno spazio: il nome
   accessibile è la fila dei testi dei figli, e senza si sentirebbe
   «Materiale delle frasiDeriva».                                          */
function syncModi() {
  for (const c of COPPIE) {
    const id = MODI[c.classe], ancorato = id === "ancora";
    c.modo.dove.textContent = T(c.chiaveNome) + " ";
    c.modo.nome.textContent = T("modo." + id);
    c.modo.b.classList.toggle("spento", ancorato);
    /* Premuto = ancorato: è il gesto che ferma il materiale, e lo stato a
       riposo dello strumento è quello che deriva.                        */
    c.modo.b.setAttribute("aria-pressed", ancorato ? "true" : "false");
    c.modo.b.title = T("modo." + id + "Aria");

    /* Il quadro dell'avvio è arancione mentre la classe suona, e allora la
       parola dice «Pausa»: l'etichetta nomina l'AZIONE, come vuole la regola
       del progetto, e il quadro nomina lo stato. Le due cose non si
       contraddicono — dicono due cose diverse nello stesso segno.        */
    const suona = c.classe === "gocce" ? gocceOn : tessutiOn;
    c.power.dove.textContent = T(c.chiaveNome === "modo.frasi" ? "power.frasi" : "power.tessuti") + " ";
    c.power.nome.textContent = suona ? T("power.pause") : T("power.play");
    c.power.b.classList.toggle("spento", !suona);
    c.power.b.setAttribute("aria-pressed", suona ? "true" : "false");
  }
}

/* --- l'ancora e il circolo delle quinte --------------------------------------
   IN FONDO ALLA PAGINA, dove si va quando si smette di regolare e si comincia
   a suonarci sopra. Il segno dell'ancora ha la stessa grammatica dei quattro
   segni di classe — quadro arancione e «deriva» mentre la tonalità modula da
   sé, quadro d'inchiostro e «ancora» quando sta ferma — ma governa l'ARMONIA e
   non il materiale, e per questo sta accanto al circolo invece che nelle
   colonne di linea.

   L'ANCORA NON È UNA PAUSA. Ferma il passo di quinta e basta: baricentro,
   fasi, materiale e le due influenze continuano. Fermare anche quelli
   vorrebbe dire mettere in pausa il pezzo, che ha già il suo comando.

   IL CIRCOLO È UN CERCHIO perché il circolo delle quinte lo è: su una striscia
   il fa e il do starebbero ai due capi e sembrerebbero lontanissimi, mentre
   sono a un passo. Due anelli concentrici: FUORI le dodici note, le tacche e
   l'arco della collezione in uso; DENTRO le due toniche, quella di adesso in
   arancione e quella del prossimo passo in grigio muto.

   LE NOTE IN USO SONO UN ARCO, non cinque segni. Una pentatonica anemitonica è
   cinque quinte di fila — `GRADI` è 0, 2, 4, 7, 9, che sul circolo cade a 0,
   +2, +4, +1, +3 — quindi la collezione è letteralmente cinque posizioni
   contigue. Un passo di quinta la sposta di una: da un capo esce una nota,
   dall'altro ne entra una, e quella che entrerà è il tratteggio in fondo
   all'arco, dalla parte dove si andrà.

   LE DUE BARRETTE CRESCONO IN VERSI OPPOSTI — quella di adesso dall'anello
   verso fuori, quella del prossimo passo verso dentro — e non è decorazione:
   sono due istanti dello stesso cammino, e due segni che crescessero dalla
   stessa parte si conterebbero come uno lungo il doppio. Quella di fuori non
   arriva all'anello grande, o si leggerebbe come un raggio che unisce i due
   cerchi, cioè un legame fra la tonica e la collezione: vero, ma già detto
   dall'arco, e un secondo modo di dire la stessa cosa è il modo in cui un
   disegno comincia a mentire.

   CON L'ANCORA ABBASSATA IL TRATTEGGIO E LA BARRETTA MUTA SPARISCONO. Indicano
   una meta, e a passo fermo quella meta non arriva: un segno che indica dove si
   andrà mentre non si va da nessuna parte è un disegno che mente.

   SVG E BOTTONI NATIVI, come i quadranti: l'SVG porta gli anelli, le tacche e
   gli archi — segni, non parole — e i dodici nomi sono bottoni HTML veri. Le
   parole con tracking sono HTML in tutta la pagina, e qui il vantaggio è
   doppio: dodici bottoni veri portano con sé tastiera, nome accessibile e
   stato premuto senza che si debba rifare niente a mano.                  */
const Q_R = 68;                  // l'anello di fuori, dove stanno le note
const Q_r = 53;                  // l'anello di dentro, dove stanno le toniche
const Q_VANO = Q_R - Q_r;
const Q_NOMI = 84;               // il raggio su cui cadono i dodici nomi

const angQ = k => (k * 30 - 90) * Math.PI / 180;      // 0 è in cima, si gira orario
const puntoQuinte = (k, raggio) =>
  [100 + raggio * Math.cos(angQ(k)), 100 + raggio * Math.sin(angQ(k))];

/* Un arco di circonferenza come tracciato SVG. `da` e `quante` sono in
   posizioni del circolo, non in gradi: qui si ragiona per note.           */
function arcoQuinte(da, quante, raggio) {
  const [x0, y0] = puntoQuinte(da, raggio);
  const [x1, y1] = puntoQuinte(da + quante, raggio);
  const grande = quante * 30 > 180 ? 1 : 0;
  return `M${x0.toFixed(2)} ${y0.toFixed(2)}A${raggio} ${raggio} 0 ${grande} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`;
}

function segnoSvg(tag, attr, classe) {
  const e = document.createElementNS(NS_SVG, tag);
  for (const k in attr) e.setAttribute(k, attr[k]);
  if (classe) e.setAttribute("class", classe);
  return e;
}

/* Una tacca radiale: da un raggio all'altro, sulla stessa posizione.      */
function taccaQuinte(k, da, a, classe) {
  const [x0, y0] = puntoQuinte(k, da);
  const [x1, y1] = puntoQuinte(k, a);
  return segnoSvg("line", { x1: x0.toFixed(2), y1: y0.toFixed(2),
                            x2: x1.toFixed(2), y2: y1.toFixed(2) }, classe);
}

const QUINTE = (() => {
  const tela = $("quinteTela");
  const svg = document.createElementNS(NS_SVG, "svg");
  svg.setAttribute("viewBox", "0 0 200 200");
  svg.setAttribute("aria-hidden", "true");          // i nomi sono i bottoni

  svg.append(
    segnoSvg("circle", { cx: 100, cy: 100, r: Q_R }, "quinteFilo"),
    segnoSvg("circle", { cx: 100, cy: 100, r: Q_r }, "quinteFilo"),
  );

  /* La barra della collezione e il tratteggio di quella che entrerà: due
     tracciati soli, riscritti a ogni passo invece che ricostruiti.        */
  const collezione = segnoSvg("path", {}, "quinteCollezione");
  const entra      = segnoSvg("path", {}, "quinteEntra");
  svg.append(collezione, entra);

  /* Le dodici tacche di fuori e di dentro. Quelle di dentro esistono perché
     le due barrette dicono DOVE, e senza una scala sotto direbbero «da
     qualche parte».                                                       */
  const tacche = [];
  for (let k = 0; k < 12; k++) {
    const fuori = taccaQuinte(k, Q_R - 4, Q_R, "quinteTacca");
    svg.append(fuori, taccaQuinte(k, Q_r, Q_r + 3, "quinteTaccaInterna"));
    tacche.push(fuori);
  }

  const tonica = taccaQuinte(0, Q_r, Q_r + Q_VANO * 0.62, "quinteTonica");
  const meta   = taccaQuinte(0, Q_r - Q_VANO * 0.52, Q_r, "quinteMeta");
  svg.append(tonica, meta);
  tela.appendChild(svg);

  /* I dodici nomi: bottoni veri, posati sopra il disegno alle stesse
     posizioni. In percentuale e non in pixel, così seguono il cerchio a
     qualunque misura senza che nessuno li ricollochi.                     */
  const note = [];
  for (let k = 0; k < 12; k++) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "notaQuinte";
    b.style.left = (50 + Q_NOMI / 2 * Math.cos(angQ(k))) + "%";
    b.style.top  = (50 + Q_NOMI / 2 * Math.sin(angQ(k))) + "%";
    b.dataset.nota = CIRCOLO[k];
    b.onclick = () => {
      /* Il tempo glielo passa chi lo conosce: `deriva.js` sta in cima alla
         catena e non ha mai visto un AudioContext. A motore spento vale zero,
         che è esattamente dove sta la deriva prima del primo passo.        */
      if (scegliTonalita(CIRCOLO[k], ctx ? ctx.currentTime : 0)) syncQuinte(true);
    };
    tela.appendChild(b);
    note.push(b);
  }
  return { collezione, entra, tacche, tonica, meta, note };
})();

/* Il segno dell'ancora: stessa fabbrica dei quattro segni di classe, perché è
   lo stesso oggetto detto di un'altra cosa.

   L'ANCORA TIRA CON SÉ I DUE MODI DEL MATERIALE, e in tutti e due i versi.
   Gettarla è un gesto solo e ferma tutto ciò che si rinnova da sé: l'armonia
   qui, le idee lassù. Lasciare il materiale in deriva mentre la tonalità sta
   ferma darebbe uno strumento che cambia sotto le dita a tonalità costante —
   che è la metà meno utile delle due, perché chi ancora lo fa per suonarci
   sopra, e suonarci sopra vuole un pezzo che resti quello.

   I tre segni restano comunque indipendenti DOPO: ancorata la tonalità, si può
   rimettere in deriva il materiale di una classe sola, ed è il caso di chi
   vuole la tonalità ferma e le idee vive. Quello che non si può più fare è
   trovarsi in quello stato senza averlo chiesto.                           */
const ANCORA = costruisciSegno($("ancoraSegno"), "segnoAncora", () => {
  tonalitaFerma = !tonalitaFerma;
  MODI.gocce = MODI.tessuti = tonalitaFerma ? "ancora" : "deriva";
  syncModi();
  syncQuinte(true);
});

/* Una memoria di tre numeri per non riscrivere il DOM trenta volte al minuto:
   il circolo cambia a ogni passo di quinta, cioè ogni due minuti e mezzo.  */
let quinteViste = "";

function syncQuinte(forza) {
  const qui = tonalita(), poi = tonalitaFra(1), ferma = tonalitaFerma;
  const firma = qui + "/" + poi + "/" + (ferma ? 1 : 0) + "/" + lang;
  if (!forza && firma === quinteViste) return;
  quinteViste = firma;

  const iQui = CIRCOLO.indexOf(qui), iPoi = CIRCOLO.indexOf(poi);
  const su = ((iPoi - iQui + 12) % 12) === 1;
  const iEntra = ((su ? iQui + 5 : iQui - 1) + 12) % 12;

  /* Dalla tacca prima della prima nota a quella dopo l'ultima: si legge
     «queste cinque» e non «da qui a qui».                                 */
  QUINTE.collezione.setAttribute("d", arcoQuinte(iQui - 0.4, 4.8, Q_R));
  QUINTE.entra.setAttribute("d", arcoQuinte(iEntra - 0.4, 0.8, Q_R));
  QUINTE.entra.style.display = ferma ? "none" : "";
  QUINTE.meta.style.display  = ferma ? "none" : "";

  const [tx0, ty0] = puntoQuinte(iQui, Q_r);
  const [tx1, ty1] = puntoQuinte(iQui, Q_r + Q_VANO * 0.62);
  QUINTE.tonica.setAttribute("x1", tx0.toFixed(2));
  QUINTE.tonica.setAttribute("y1", ty0.toFixed(2));
  QUINTE.tonica.setAttribute("x2", tx1.toFixed(2));
  QUINTE.tonica.setAttribute("y2", ty1.toFixed(2));

  const [mx0, my0] = puntoQuinte(iPoi, Q_r - Q_VANO * 0.52);
  const [mx1, my1] = puntoQuinte(iPoi, Q_r);
  QUINTE.meta.setAttribute("x1", mx0.toFixed(2));
  QUINTE.meta.setAttribute("y1", my0.toFixed(2));
  QUINTE.meta.setAttribute("x2", mx1.toFixed(2));
  QUINTE.meta.setAttribute("y2", my1.toFixed(2));

  for (let k = 0; k < 12; k++) {
    const inUso = ((k - iQui + 12) % 12) <= 4;
    const eTonica = k === iQui;
    /* La tacca della tonica è più lunga e più scura: si riscrive il capo
       interno invece di tenere dodici tacche di due misure.               */
    const tacca = QUINTE.tacche[k];
    const [x, y] = puntoQuinte(k, eTonica ? Q_R - 9 : Q_R - 4);
    tacca.setAttribute("x1", x.toFixed(2));
    tacca.setAttribute("y1", y.toFixed(2));
    tacca.setAttribute("class", eTonica ? "quinteTaccaTonica" : "quinteTacca");

    const b = QUINTE.note[k];
    b.textContent = tonalitaName(CIRCOLO[k]);
    b.classList.toggle("tonica", eTonica);
    b.classList.toggle("inUso", inUso && !eTonica);
    b.classList.toggle("meta", !ferma && k === iPoi && !eTonica);
    /* Scegliere si può solo con l'ancora alzata, e `disabled` lo dice anche a
       chi la pagina la ascolta invece di guardarla.                       */
    b.disabled = !ferma;
    b.setAttribute("aria-pressed", eTonica ? "true" : "false");
    b.setAttribute("aria-label", T("a11y.vaiIn", { n: tonalitaName(CIRCOLO[k]) }));
  }

  ANCORA.dove.textContent = T("ton.dove") + " ";
  ANCORA.nome.textContent = T(ferma ? "modo.ancora" : "modo.deriva");
  ANCORA.b.classList.toggle("spento", ferma);
  ANCORA.b.setAttribute("aria-pressed", ferma ? "true" : "false");
  ANCORA.b.title = T(ferma ? "ton.ancoraAria" : "ton.derivaAria");
}

/* --- i cinque cursori dei tessuti -------------------------------------------
   A differenza di quelli delle frasi, questi non hanno bisogno di smussatura:
   un tessuto riceve il suo inviluppo nell'istante in cui viene prenotato, e
   da lì non cambia più. Le modifiche valgono per i tessuti successivi — che è
   inevitabile, e onesto: un suono lungo non si può ritoccare mentre dura.

   I valori sono in unità vere, quindi ciascuno ha la sua lettura. Numero e
   unità stanno separati perché quando la stagione inclina un valore se ne
   mostrano due, e l'unità va detta una volta sola: "3,0→3,5 s", come i
   cursori del calore e dello spazio dicono "70→60%".                     */
const LETTURA_D = {
  /* "oct" e "Hz" restano in alfabeto latino in tutte le lingue, e una sigla
     latina attaccata a una cifra si legge male: quelle vogliono lo spazio
     anche in giapponese. I secondi no, perché lì l'unità è 秒, un kanji che
     si attacca al numero come vuole la sua tipografia — e infatti è
     `unit.sep` a saperlo.                                                */
  spread:  { n: v => fmtOne(v / 100 * 4), u: () => " " + T("unit.oct") },
  apri:    { n: v => fmtOne(v),           u: () => T("unit.sep") + T("unit.s") },
  chiudi:  { n: v => fmtOne(v),           u: () => T("unit.sep") + T("unit.s") },
  sovr:    { n: v => fmtTwo(v),           u: () => "" },   // numero puro: quante sovrapposte
  battito: { n: v => fmtTwo(v),           u: () => " " + T("unit.hz") },
};

function letturaTessuti() {
  effettiviTessuti();
  DPARAMS.forEach(k => {
    const L = LETTURA_D[k];
    const scelto = L.n(D[k]);
    /* L'Intreccio non è fra i valori che la stagione inclina, e infatti non
       compare in effD: lì la lettura resta una sola.                      */
    const eff = (k in effD) ? L.n(effD[k]) : scelto;
    $("v_" + k).textContent = (eff === scelto ? scelto : scelto + "→" + eff) + L.u();
  });
}

DPARAMS.forEach(k => {
  $("d_" + k).addEventListener("input", e => {
    D[k] = +e.target.value;
    letturaTessuti();
    /* Intreccio e densità decidono insieme quanto dura ogni tessuto: mosso
       quello, il piano va ricostruito, altrimenti la nuova misura si vedrebbe
       solo al giro dopo.                                                  */
    if (k === "sovr") droni.forEach(buildPlanDrone);
  });
});

/* --- mood dei tessuti -------------------------------------------------------
   Il preset porta anche i due parametri senza cursore — quanti tessuti per
   giro e quanto stanno sotto alle gocce — perché sono il carattere del mood,
   non una manopola.                                                       */
const droniMoodsEl = $("droniMoods");
Object.keys(DRONI_MOODS).forEach((id, i) => {
  const b = document.createElement("button");
  b.className = "mood" + (i === 0 ? " sel" : "");
  b.dataset.droneMood = id;
  b.textContent = droneMoodName(id);
  b.onclick = () => {
    document.querySelectorAll("#droniMoods .mood").forEach(x => x.classList.remove("sel"));
    b.classList.add("sel");
    const m = DRONI_MOODS[id];
    DPARAMS.forEach(k => { D[k] = m[k]; $("d_" + k).value = m[k]; });
    aggiornaQuadranti();
    D.dens = m.dens; D.liv = m.liv;
    droni.forEach((L, k) => { L.target = L.period = m.periods[k]; L.idx = 0; });
    restartCycles();
    droni.forEach(regeneraTenute);
    letturaTessuti();
    onDroniChange();
  };
  droniMoodsEl.appendChild(b);
});

/* Il riallineamento della seconda classe, con le stesse unità della prima. */
function onDroniChange() {
  $("realignDroni").textContent = fraseRiallineamento(realignDroni());
  refreshTutteLeRighe();
  syncLinee();
}

/* --- le otto righe di linea -------------------------------------------------
   In Rada questi comandi esistevano due volte: i gesti sul canvas per chi
   guarda, e un doppione nativo fuori campo per chi naviga con la tastiera o
   con un lettore di schermo. Il campo unico ha chiuso la questione nel modo
   giusto: i dischi si sovrappongono, quindi un tocco non saprebbe a quale dei
   due appartiene, e il doppione È DIVENTATO l'interfaccia. Otto righe
   visibili, nelle due colonne accanto al campo — sigla, scala della durata,
   valore, quadratino di stato, ↻ — e un solo binario per tutti.

   Le due classi si costruiscono con lo stesso codice, come i due scheduler:
   cambiano gli estremi della durata, le parole e la funzione che rigenera —
   non il modo in cui i comandi stanno insieme.

   Il quadratino dice lo stato (pieno suona, vuoto tace) e l'aria-label dice
   l'azione, come vuole la regola delle etichette: per un comando-icona con
   aria-pressed è la convenzione giusta, e le parole restano nel dizionario. */
const ROMAN = ["I", "II", "III", "IV"];

function costruisciLinee(boxId, linee, min, max, chiavi, cambiata, rigenera) {
  const box = $(boxId), els = [];
  linee.forEach((L, i) => {
    const row = document.createElement("div");
    row.className = "linea";

    const sig = document.createElement("span");
    sig.className = "lineaSigla";
    sig.textContent = ROMAN[i];

    const dur = document.createElement("input");
    dur.type = "range"; dur.className = "lineaDur";
    dur.min = min; dur.max = max; dur.step = 0.5;
    dur.value = L.target;
    dur.addEventListener("input", e => {
      L.target = +e.target.value;
      cambiata();
    });

    const val = document.createElement("span");
    val.className = "lineaVal";

    const mute = document.createElement("button");
    mute.type = "button"; mute.className = "lineaMute";
    mute.addEventListener("click", () => { L.muted = !L.muted; cambiata(); refreshTutteLeRighe(); });

    const regen = document.createElement("button");
    regen.type = "button"; regen.className = "lineaRegen";
    regen.textContent = "↻";
    regen.addEventListener("click", () => rigenera(L));

    row.append(sig, dur, val, mute, regen);
    box.appendChild(row);
    els.push({ dur, val, mute, regen, L });
  });
  return { els, chiavi };
}

const LINEE = [
  costruisciLinee("lineeFrasi", loops, PERIOD_MIN, PERIOD_MAX,
    { dur: "a11y.duration", mute: "a11y.mute", unmute: "a11y.unmute", regen: "a11y.regen" },
    () => onRealignChange(), regenerate),
  costruisciLinee("lineeTessuti", droni, DRONE_MIN, DRONE_MAX,
    { dur: "a11y.dDuration", mute: "a11y.dMute", unmute: "a11y.dUnmute", regen: "a11y.dRegen" },
    () => onDroniChange(), regeneraTenute),
];

/* Riallinea parole e valori: le prime cambiano con la lingua, i secondi con
   i mood, che riscrivono le durate di tutte le linee in un colpo.          */
function syncLinee() {
  for (const gruppo of LINEE) {
    const k = gruppo.chiavi;
    gruppo.els.forEach((e, i) => {
      const n = ROMAN[i], L = e.L;
      e.dur.value = L.target;
      e.dur.setAttribute("aria-label", T(k.dur, { n }));
      e.dur.setAttribute("aria-valuetext", fmtOne(L.target) + " " + T("canvas.seconds"));
      e.val.textContent = fmtOne(L.target) + T("unit.sep") + T("unit.s");
      e.mute.classList.toggle("muta", L.muted);
      e.mute.setAttribute("aria-label", T(L.muted ? k.unmute : k.mute, { n }));
      e.mute.setAttribute("aria-pressed", L.muted ? "true" : "false");
      e.regen.setAttribute("aria-label", T(k.regen, { n }));
    });
  }
}

/* --- lingua ---------------------------------------------------------------
   Le quattro sigle le costruisce i18n.js, che le fa identiche qui e nella
   guida. La lingua di partenza la decide il browser (vedi detectLang); da qui
   in poi comanda la scelta dell'utente, che resta memorizzata.             */
buildLangSwitch($("langs"));

/* Chiamata da setLang (i18n.js) dopo che il documento è già stato tradotto:
   qui si aggiorna solo ciò che il dizionario non raggiunge da solo, cioè il
   testo costruito a runtime.                                               */
function onLanguageChange() {
  document.querySelectorAll("#moods .mood").forEach(b => {
    b.textContent = moodName(b.dataset.mood);
  });
  document.querySelectorAll("#droniMoods .mood").forEach(b => {
    b.textContent = droneMoodName(b.dataset.droneMood);
  });
  onPowerChange();        // i quattro segni e le due righe di stato
  onRealignChange();      // e con loro le otto righe di linea
  onDroniChange();
  readouts();
  letturaTessuti();       // le unità cambiano con la lingua: "s" diventa "秒"
}

/* --- avvio ----------------------------------------------------------------
   Ogni classe ha il suo segno di avvio; la barra spaziatrice resta il comando
   globale, e accende o spegne le due insieme.                              */
addEventListener("keydown", e => {
  if (e.code === "Space" && !/^(INPUT|BUTTON|TEXTAREA)$/.test(e.target.tagName)) {
    e.preventDefault();
    togglePower();
  }
});

/* --- soglia d'ingresso ----------------------------------------------------
   I browser vietano l'audio prima di un gesto esplicito dell'utente: la
   schermata d'ingresso trasforma quel vincolo in un momento di presentazione.
--------------------------------------------------------------------------- */
$("gate").addEventListener("click", async () => {
  $("gate").classList.add("off");
  /* `inert` e non solo la dissolvenza: la transizione CSS non gira se la
     scheda passa in secondo piano proprio in questo istante, e il bottone
     resterebbe raggiungibile col Tab pur essendo invisibile.              */
  $("gate").inert = true;
  document.querySelector(".stage").inert = false;   // la pagina torna navigabile
  /* Il fuoco va spostato solo se si è entrati da tastiera: chi ha usato il
     mouse non se lo aspetta, e l'anello di messa a fuoco sarebbe rumore in
     un'interfaccia costruita sul poco. Chi invece è entrato col tasto Invio
     resterebbe altrimenti con il fuoco su un elemento appena disattivato.  */
  if (ingressoDaTastiera) COPPIE[0].power.b.focus();
  await togglePower();
});
/* Il bottone è dentro la soglia: il clic risale da solo. Qui si intercetta
   solo la tastiera, perché Invio e spazio su un <button> non generano un
   clic sull'antenato in tutti i browser.                                   */
let ingressoDaTastiera = false;
$("enter").addEventListener("keydown", e => {
  if (e.key === "Enter" || e.key === " ") {
    e.preventDefault();
    ingressoDaTastiera = true;
    $("gate").click();
  }
});

applyI18n();
syncQuinte(true);         // il circolo e il segno dell'ancora, la prima volta
onRealignChange();
onDroniChange();          // aggiorna anche le due righe di stato
DPARAMS.forEach(k => { $("d_" + k).value = D[k]; });
letturaTessuti();
readouts();
syncModi();

/* Finché il cancello è chiuso, tutto ciò che sta dietro è fuori gioco: senza
   questo il Tab uscirebbe dalla soglia e andrebbe a dare fuoco a comandi che
   nessuno può vedere. `inert` fa esattamente questo, ed è ignorato senza
   danni dai browser che non lo conoscono.                                 */
document.querySelector(".stage").inert = true;
$("enter").focus();

/* Qui stava la rete per il caso in cui p5 non arrivasse dal CDN: un avviso al
   posto del canvas e un battito di riserva per tenere vivi i cursori. Tolta
   la libreria, non c'è più niente che possa non arrivare — il disegno è
   codice di questo repository come il resto.                               */
