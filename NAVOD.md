# Návod — Plánovač rozjezdů

> Tenhle návod psal Claude (AI) podle zdrojového kódu Plánovače, ne podle odehraných
> partií. Obrázky jsou vygenerované ze skutečného skriptu nad vymyšlenou mapou, takže
> **situace v nich jsou ilustrativní**: ukazují, jak se okno chová a co která věc dělá,
> ne jak se má hrát. Konkrétní plány z obrázků nemusí ve hře dávat smysl.

## 1. Otevření a okno

**Okno se otevírá přes neutrálku:** klikni v mapě na neutrální zem a vlevo na její
stránce, pod údaji o zemi, klikni na **Rozjezd ⇶**. Jinde tlačítko není. Okno se otevře
nad mapou (mapa musí být otevřená) a zůstane tam, i když vlevo klikáš na další země.

- **Posunout:** chyť lištu s názvem (myší nebo prstem). Okno jde vystrčit i za okraj, vidět zůstane kousek lišty.
- **Šířka:** táhni za levý nebo pravý okraj. Od zhruba 1340 px se nastavení a souhrn
  přesunou do panelu vpravo a okno je nižší.
- **—** = sbalit do jednoho řádku (zpátky **▢**), **❐** = malé okno na výšku
  (jen země a jednotky; zpátky **□**), **✕** = zavřít.
- **✎** = vlastní zadání (kapitola 8).

Nahoře je název podle tvaru rozjezdu (počet zemí po každém dni) a stav: **✓ vychází**
nebo **⚠ počet chyb**.

![Okno Plánovače s popisem tlačítek](obrazky/okno.png)

1. **struktura** — předvolby tvaru rozjezdu a tvoje uložené (kapitola 2)
2. **+ zdroj** — další tvoje země, ze které se dnes útočí
3. **hrdina** — tvoji hrdinové ve zdrojích; útok a % jdou přepsat
4. **Budget** (tři tlačítka) — Navrhni šetří DEky (co nejméně rytířů), zlato, nebo manu
   (kapitola 6)
5. **Max verb** — Navrhni naverbuje, co limit a rozpočet dovolí
6. **Útočné stavby** a **Porodnost** — u zdrojů útočné stavby na zkoušku, resp. sýpka
   a háj na zkoušku k verbu max (na obrázku zapnutá, řádek pod Zdrojem 1; kapitola 6)
7. **Navrhni** — rozpočítá celý plán
8. **roletka cíle** — sousední neutrálky, od nejslabší; vedle ní **⊕** vloží tu,
   na které vlevo stojíš
9. **max** — v té zemi verbovat na doraz a přebytek poslat touhle větví
10. **Kol do verbu** — kolik kol odehraješ, než budeš verbovat
11. **Rozpočet** — strop na verb a domy
12. **kopírovat / export / načíst** — plán do schránky jako text, kostra plánu
    a její načtení (kapitola 9)

Zapnuté přepínače svítí žlutě. **Navrhni** je větší, protože jako jediné doopravdy
počítá — ostatní tlačítka jen přepínají.

## 2. Struktura rozjezdu

- **struktura**: předvolby 1 › 4 › 6 › 8, 2 › 6 › 10, 2 › 5 › 7 a tvoje uložené (★).
  Země zdrojů zůstanou, cíle se vyprázdní.
- **dny − / +**: kolik sloupců (dnes / zítra / pozítří).
- **+ zdroj**: další tvoje země, ze které se dnes útočí. **+ útok** u zdroje: další útok dnes.
- **uložit**: uloží tvar (bez zemí a čísel) pod jeho názvem.

Každý řádek je jedna cesta: **dnes ▶ zítra ▶ pozítří**. Na kartě dnešního útoku je
**dál: útočí dál** (zítra útočí celé vojsko z dobyté země) nebo **přeposílá** (vojsko
z dobyté země se rozdělí do zítřejších útoků ostatních cest).

### 1 › 4 › 6 › 8 — z jedné země, třetí útok přeposílá

![Rozjezd 1 › 4 › 6 › 8](obrazky/rozjezd-1-4-6-8.png)

Klasika pro jednu silnou zem. Dnes z ní jdou tři útoky (A, B, C), zítra pokračují A a B
dál a **C jen přepošle** svoje vojsko do zítřejších cílů obou zbylých cest — přeposlaná
armáda dorazí až po dobytí, takže se boje neúčastní a jen doplní stavy. Pozítří se útočí
z D a E.

### 2 › 6 › 10 — dvě země, všechny cesty útočí dál

![Rozjezd 2 › 6 › 10](obrazky/rozjezd-2-6-10.png)

Dva zdroje po dvou útocích a zítra pokračují všechny čtyři cesty. Nejvíc zemí, ale chce
to dost vojska — nikdo nikomu nepomáhá.

### 2 › 5 › 7 — dvě země, třetí cesta přeposílá

![Rozjezd 2 › 5 › 7](obrazky/rozjezd-2-5-7.png)

Mezi tím: dvě země, slabší třetí útok se vzdá pokračování a zítra svoje vojsko rozdělí
do útoků, které jdou z první země.

## 3. Výběr cílů

- **roletka** u karty nabízí sousední neutrálky země, ze které se útočí, od nejslabší;
- **⊕** vloží neutrálku, na které vlevo zrovna stojíš.

**potřeba** je potřebný útok: dnes přesně z mapy, zítra a pozítří odhad (neutrálka
denně přiroste nejvýš o +18 obrany a 1 obyvatele, počítá se nejhorší případ). Když
skutečné číslo znáš, napiš ho do políčka **ručně**.

## 4. Karta útoku

![Karta útoku](obrazky/karta-utoku.png)

1. **útok** — jednotky 1., 2. a 3. stupně
2. **H R P** — hrdina (pokračuje s tou cestou i další dny), rytíř (×1,1) a útok **bez
   vyhlášení války** (síla −30 %). Hodí se, když na dobyté zemi chceš hned volný
   průchod: s vyhlášenou válkou by smlouva naskočila až po přepočtu. **H** je jen
   u útoků ze země, ve které hrdina opravdu stojí. U dalších útoků jeho cesty je
   **H** zapnuté samo; když ho vypneš, hrdina zůstane v zemi z předchozího dne a dál
   neútočí (třeba když ho chceš přesunout na jinou frontu). Navrhni tohle nemění.
3. **max** — v té zemi se naverbuje, co limit dovolí, a přebytek se nacpe do téhle
   větve, ať je na jejím konci co největší armáda. Bez něj jde přebytek za hrdinou.
   Krotí se to počtem kol do verbu, ne rozpočtem. **Když zapneš max na víc větvích,
   přebytek se mezi ně rozdělí** tak, aby na tom byla nejlíp ta nejslabší z nich.
   To chceš, když útočíš na dvě zemky, kde na obou hrozí střet: se zapnutým Střetem
   se tam armáda dostane jedině útokem, protože přesun je zakázaný.
4. **+ přesun** — přesun bokem do té země. Boje se neúčastní a zítra je tam celý.
5. **Střet!** — na tu zem útočí i někdo jiný, takže se do ní **nic nepošle přesunem**.
   Přesun dorazí až po vyhodnocení boje, a když zem získá soupeř, armáda zůstane jemu;
   útok se v nejhorším vrátí. Zavře všechny cesty naráz: přesun bokem, přesuny
   z ostatních zdrojů i zítřejší přeposílku do té země.
6. **dál** — **útočí** (zítra odtud vyrazí celé vojsko), **zůstane** (vojsko v dobyté
   zemi zůstane a dál se nikam nejde) nebo **přeposílá**
7. **karta přeposílky** — kam se zítra rozdělí vojsko z dobyté země
8. **obrana ≥** — kolik obrany má v dobyté zemi zůstat přes noc. Navrhni to bere jako
   podmínku, víc v kapitole 6. ✓ splněno, ✗ kolik chybí. Prázdné = nehlídá se
9. **trojek =** — kolik trojek má v dobyté zemi ráno stát, přesně. Jen u dnešních útoků,
   víc v kapitole 6. ✓ sedí, ✗ kolik jich tam bude doopravdy

- **síla**: ✓ stačí / ✗ chybí, **padne**: ztráty.
- **obrana**: obrana vojska, které v dobyté zemi zůstane přes noc (přeživší + přesuny,
  a hrdina, když tam skončí). Obyvatelé ani stavby v ní nejsou. Poznáš z ní, jestli zem
  s armádou ze samých dvojek nenabízíš sousedovi skoro zadarmo.
- **(+N)** pod útokem: kolik jednotek toho stupně chybí. Klik je přidá (zítra do
  přesunu bokem). Šedé = odtud už to poslat nejde.
- U Nekromantů je navíc vidět, kolik zombie vstane. Plán s nimi nepočítá, jsou to
  rezervy navíc.

## 5. Víc zdrojů

- **přesun i jinam** u zdroje: jeho vojsko smí jít přesunem bokem i do útoků ostatních
  zdrojů (v jejich kartách přibude řádek **+ z …**). Navrhni pak vyrovnává vojsko
  mezi zeměmi.
- **Zdroj, který jen posílá**: když u něj nevybereš cíl, karta ukáže, kolik pošle
  do kterého útoku, a co zůstane doma. Když odejde všechno, má zelený rámeček a 🔒.

**Kam až se dá poslat.** Vojsko projde k sousedovi, a přes zem, se kterou má **volný
průchod**, i k jejím sousedům. Dál ne — smlouva se dá uzavřít jen se sousedem a průchod
se neřetězí. Plánovač to hlídá:

- cíl, kam to jde, vypadá normálně;
- cíl, kam vede cesta přes zem **jiného hráče bez jakékoli smlouvy**, je živý a má
  u sebe šedivé **VP** — volný průchod si tam domluvíš a platí **hned** (změna smlouvy
  jinak naskočí až po přepočtu). Přes **neutrálku** cesta nevede, s ní smlouvu uzavřít
  nejde;
- cíl, kam se vojsko nedostane ani tak, je zamčený a označený **✖**.

U **zítřejší přeposílky** se smlouvy nečtou vůbec: dobytá zem s okolím ještě nic nemá,
takže si průchod uděláš s okamžitou platností. Proto se zabírají země vedle sebe — mají
sice válku s tou, ze které se na ně útočilo, ale mezi sebou nic. Přes neutrálku to jde
jen tehdy, když ji plán do té doby dobude.

## 6. Navrhni

- **verbovat 1 2 3**: ze kterých jednotek smí verbovat. Hlavní je zaškrtnutá dvojka nebo
  trojka s vyšším útokem, jedničky dorovnají.
- Navrhni naverbuje **jen tolik, kolik je potřeba**, aby všechno prošlo. Pak hledá
  rozdělení s co nejmenšími ztrátami (trojka je dražší než všechny dvojky, dvojka než
  všechny jedničky). Verb je spočítaný přesně, na dnešek i na dva a tři dny: menší
  (s Budgetem levnější) už nejde.
- U **dvou a tří dnů** to má výjimky, kdy plánovač hledá zkoušením a výsledek nemusí být úplně
  nejmenší: zapnuté **max**, **Max verb** nebo **přesun i jinam**, vyplněná **obrana ≥** nebo
  **trojek =**, už odeslané kroky plánu a hodně složité plány, které by se počítaly moc dlouho.
  Do útoku další den jde vždycky celé vojsko ze země.
- **Zastavit**: počítání běží na pozadí a hra při něm nestojí. U „Navrhni počítá…" je
  tlačítko **Zastavit** (nebo klávesa Esc), plán pak zůstane takový, jaký byl. Dokud se
  počítá, je okno zamčené, jde jen zavřít a změnit velikost.
- **Budget** říká, na čem má Navrhni ušetřit nejvíc. Jsou to tři tlačítka s ikonkami:
  - **DEky**: co nejméně rytířů — napřed u dnešních útoků, pak celkem — a k nim nejmenší verb. Potřebu dalších dnů
    plánovač odhaduje z nejhoršího růstu neutrálky, takže tamní rytíř nejspíš potřeba nebude.
  - **zlato**: verb, který stojí nejmíň zlata i s domy, klidně víc jedniček místo dvojek.
    Bez něj hledá Navrhni co nejmíň jednotek, a to nemusí být nejlevnější.
  - **mana**: totéž pro manu. Když jednotky tvé rasy manu nestojí, je tlačítko zašedlé.

  DEky jdou zapnout spolu se zlatem nebo manou a mají přednost. Zlato, mana a Max verb se
  navzájem vypínají.
- **Max verb**: naverbuje, co limit a rozpočet dovolí (třeba před střetem s nepřítelem).
- Přebytečné vojsko jde za hrdinou.
- **Hrdina**: když H není zapnuté nikde, Navrhni ho dosadí sám k dnešnímu útoku, kde
  pomůže nejvíc („· hrdina → B"). Pak už ho nechá, kde je — chceš-li, ať ho dosadí znovu,
  vypni H.
- Když plán nevyjde, Navrhni napíše, kolik jednotek chybí: „nevyšlo — chybí +4 jedničky
  nebo +2 dvojky (H)". Když by se verb do limitů vešel a chybí jen rozpočet, napíše kolik:
  „chybí 99 zl (A) · nejlevnější verb na všechno 67·20·0 za 3140 zl". U plánu jen na dnešek
  pak neprojde co nejméně útoků a těm chybí co nejmíň.

**Obrana ≥ u útoku.** Když si u útoku napíšeš, kolik obrany má v dobyté zemi zůstat, Navrhni
pošle tolik, aby zem padla **a** tahle obrana v ní zbyla. Hodí se, když o neutrálku stojí i soused:
druhý útok pak naráží na tvoje vojsko v ní.

- Přebytek **dnešního** útoku nechá doma („doma zůstane 43·0·0"), napřed jedničky. U zítřejších
  útoků se číslo hlídá, ale nic se kvůli němu nezmenšuje. S **max** a **Max verb** jde všechno.
- Nestačí-li na obranu dvojky, naverbuje víc jedniček. Zlato a manu přitom hlídá jako jindy.
- Dobytí má přednost: když tolik obrany mít nejde, útok projde i tak a Navrhni napíše, kde
  obrana chybí („(A obrana)") a kolik jednotek by to spravilo.
- Počítá se i přesun bokem. Čekáš-li o tu zem souboj, zapni **Střet!**, pak je v obraně
  jen vojsko, které přežije útok.

**Trojek = u útoku.** Napíšeš, kolik trojek má v dobyté zemi ráno stát, a Navrhni rozdělí trojky
na útok a přesun tak, aby jich padlo co nejmíň. Málo trojek v útoku ztráty nemá a přesun
taky ne, zbytek síly dodají jedničky a dvojky. Příklad: elfové, útok na 100, s rytířem, doma nic,
zůstat má 10 trojek, povolené jen jedničky a trojky:

| Nastavení | Útokem (1. + 3.) | Přesunem | Padne trojek |
|---|---|---|---|
| limit verbu 49 a víc | 39 + 3 | 7 | 0 |
| limit verbu 40 | 24 + 9 | 3 | 2 |
| limit verbu 25, nebo Budget zlato | 11 + 14 | — | 4 |
| Střet!, limit verbu 50 | 31 + 12 | — | 2 |

- **Budget** na zlato nebo manu vezme místo toho nejlevnější složení. **Max** doplní nejsilnější jinou
  jednotku, trojek tím nepřibude.
- Vyplníš-li číslo aspoň u jednoho útoku, **ostatní útoky ze stejné země** ukážou šedou **0** a trojky
  nedostanou. Trojky, které máš doma navíc, zůstanou doma.
- Když to nejde, útoky projdou i tak, nesedí co nejméně políček a plánovač napíše, kolik trojek tam
  zbude a co chybí. S malým limitem to může být i **víc**, než chceš: bez trojek se útok nesloží.
- Hlídá se jen první ráno. Když z té země zítra útočíš dál, jdou trojky do útoku s ostatními.
- Přesunuté trojky získá soupeř, když zem dostane on. Čekáš-li souboj, zapni **Střet!**, pak jdou
  všechny útokem.

Cíle a „přeposílá" Navrhni nemění, hrdinu jen dosadí, když není nikde. Na stejné zadání
dá vždy stejný plán.

### Útočné stavby na zkoušku

Tlačítko **Útočné stavby** ukáže u každého zdroje čtyři tlačítka: Polní modlitebna,
Kamenné cesty, Katapult, Aréna. Zapnutá stavba se **přepočítá do síly dnešních útoků**
z té země, takže hned vidíš, jestli ti chybějící útok dožene. Nikde se nekontroluje,
jestli tam opravdu stojí — rozhoduješ ty. Bonus patří zemi, ze které útok vyráží, takže
na další dny (útok z čerstvě dobyté země) nemá vliv.

### Porodnost: sýpka a háj na zkoušku

Verb max se počítá z obyvatel po kolech do verbu, a ti rostou podle toho, co v zemi stojí.
Bez sýpky proto vychází menší, než kolik naverbuješ, když ji dnes postavíš. Tlačítko
**Porodnost** ukáže u každého zdroje:

- **porodnost N %** — porodnost země podle kouzel (100 % běžně, 200 % Spokojenost,
  50 % Nespokojenost). Jen pro informaci, neklikne se.
- **Sýpka** (+2 obyvatelé za kolo) a **Magický háj** (+1). Co v zemi už stojí, svítí
  samo s ✓ a vypnout nejde. Ostatní zapneš na zkoušku: počítá se od prvního kola, jako
  bys stavbu postavil hned, a zvedne verb max i to, s čím počítá Navrhni.
- Háj můžou stavět jen **Enti**, používat ho ale smí všichni. U ostatních ras se proto
  rozsvítí jen ten, který v zemi už stojí (třeba v dobyté zemi).

Počítá se jen se zapnutým tlačítkem Porodnost; vypnutím se vrátíš ke skutečnému stavu.
Cena jde jen do řádku **Stavby**, rozpočet nehlídá.

## 7. Verb, domy, rozpočet

- **Naverbovat**: kolik a za kolik zlata a many.
- **Podrobnosti** (rozbalit): po zemích vojsko doma, verb, limit verbu po kolech,
  domy a kolik dokoupit.
- **verbovat 1 2 3** u zdroje: které stupně se v té zemi verbují. Nový plán má zaškrtnuté
  jen **jedničky** — dvojky chtějí v zemi Cech války a trojky Cech magie, takže je zapínáš
  vědomě. Ručně vepsaný verb stupně, který má zem odškrtnutý, se hlásí jako chyba.
- **Kol do verbu**: kolik kol odehraješ před verbem (obyvatelé přibudou). Prázdné =
  zbývající kola dnes. Zapni **nejmíň** a Navrhni dohledá nejmenší počet kol, se kterým
  plán ještě projde, a zapíše ho sem — kolo navíc bývá cennější než pár jednotek.
- **Rozpočet**: kolik zlata (verb i domy) a many můžeš dnes dát. Prázdné = nehlídá se.
  Když se do něj plán s dvojkami nevejde, Navrhni zkusí levnější směs s jedničkami. Nestačí-li
  ani ta, naplánuje, co jde, a napíše, kolik chybí. Cechy se do rozpočtu nepočítají, takže
  zlato na ně si odečti předem.
- **Stavby** v souhrnu: co by stály zapnuté útočné stavby, sýpka a háj na zkoušku a cechy,
  které si verb vynutí (Cech války u dvojek, Cech magie u trojek). Je to **jen informace**, do rozpočtu se to
  nepočítá.
- **Celkem**: cena za verb a domy dohromady, počet kol (a kolik jich oproti stropu ušetříš),
  celkové ztráty a stavby jako částka navíc. Export má na konci stejný blok `── CELKEM ──`.

## 8. Vlastní zadání ✎

Pro výpočet za někoho jiného: rasa, hrdina, zdroje (vojsko doma a limit verbu číslem)
a místo neutrálky jde zadat jen **PÚ dnes** a bonus obrany. Plán vlastního zadání se
ukládá zvlášť. Druhým klikem na ✎ se vrátíš ke svému.

## 9. Kopírovat, export a načíst

Dole v okně jsou tři tlačítka:

- **kopírovat** — celý plán do schránky jako text v rámečcích (pro Discord v bloku
  ```). U každého útoku síla, potřeba, ztráty, H a R. Je to ke čtení, zpátky se to
  načíst nedá.
- **export** — **kostra** plánu na jeden řádek, třeba
  `RJ1|m=a3f2|d=3|h=14/29|z=101,102|1:201uH>206u>208u|1:202u|2:203p`. Je v ní jen
  struktura, země a hrdina, žádná čísla.
- **načíst** — vloží kostru a podle ní plán přestaví. Hodí se, když plánuješ někomu
  jinému nebo se k plánu vracíš a nechceš znovu proklikat všechny zemky. Po načtení
  klikni **Navrhni** a čísla se dopočítají.

Kostra musí být **pro tutéž mapu** (jinak „Tahle kostra je pro jinou mapu."), zdroje
musí být tvoje země a hrdina se musí trefit útokem i procenty. Když hrdina nesedí,
použij vlastní zadání ✎. Dokud kostra neprojde, původní plán zůstane, jak byl.

## 10. Vyplnění útoku na stránce Vojsko

Otevři **Vojsko** země, ze které útočíš. Nad řádkem „vojsko dorazí do cíle o půlnoci"
jsou kroky plánu z téhle země (dnešní útoky, přesuny bokem, zítřejší útok vším
z dobyté země). **Klik** vyplní jednotky, rytíře, hrdinu, cíl i typ akce.
**Odeslat vojsko** klikáš sám.

- šedý krok = cíl není mezi zeměmi, kam z téhle země jde poslat vojsko,
- ✓ … odesláno = ten útok už letí.

## 11. Odeslané útoky a další den

- V záhlaví karty: **✓ 66** síla letícího útoku (červeně, když nestačí), **✓ přesun**,
  **○ útok** = dnešní útok ještě neodešel.
- **🔒** odeslaný krok: čísla jsou pevná, Navrhni na ně nesáhne a vojsko se nepočítá
  doma. Klik na 🔒 odemkne (na dnešní den).
- **Nový herní den:** po přepočtu se plán sám posune. Dobyté země se stanou zdroji
  (s vojskem z mapy), zítřejší útoky jsou dnešní a jde je doladit přes Navrhni. Země,
  která přeposílala, posílá do dnešních útoků. Cesta útoku, který neprošel, se vynechá.
  V průběhu dne se plán neposouvá.
- Plán připravený večer dopředu se po přepočtu neposune ani nezamkne, dokud z něj nic
  neodejde. Na dnešek přejde jen jednou: plán, ze kterého ani druhý den nic neodešlo,
  se bere jako opuštěný.
- **Konec plánu:** plán platí na tolik dní, na kolik je naplánovaný, počítáno od dne, kdy
  ho založíš (klidně 8. den). Po jeho posledním dni, nebo když začne nový věk, okno začne
  s čistým plánem a zdroji z tvých současných zemí.
- Když zdrojová zem plánu už není tvoje (ztracená zem), zdroj se sám přepne na tvou
  volnou zem a cíle, kam z ní nedosáhneš, zůstanou v roletce jako „(nesousedí)".

## 12. Plán na mapě

- **Šipky:** dokud je okno otevřené (i malé nebo sbalené), kreslí se plán na mapu.
  Útoky barvou podle dne (dnes, zítra, pozítří), po **Navrhni** s odznakem síly;
  přesuny a přeposílky modře, také až po Navrhni. Po najetí myší na šipku bublina
  s krokem a dnem. Odeslaný útok z plánu se kreslí plnou čarou s ✓ (stačí) nebo ✗.
  Zavřením okna šipky zmizí.
- **⤳ kreslit** (v hlavičce okna) přepne okno na malé a na tvých zemích se sousední
  neutrálkou ukáže tečky. **Táhni** z tečky na neutrálku: dosažitelné neutrálky se při
  tahu zvýrazní kroužkem s potřebným útokem. Tah ze země = dnešní útok (z jiné tvé
  země ji přidá jako zdroj), tah z cíle = zítřejší krok téže cesty. **Pravý klik**
  na šipku útoku ho smaže i s navazujícím krokem, **Esc** zruší rozdělaný tah.
  Čísla pak dopočítá Navrhni v okně.
- **Na telefonu** s [Mobilní hrou](https://github.com/goringardevang-alt/darkelf-mobilni-hra) sedí šipky i kreslení i na mapě zvětšené
  dvěma prsty (od verze 2.7). Kreslí se stejně, prstem: přilož ho na tečku a táhni na neutrálku. Místo
  pravého kliku **podrž prst** na šipce. Tah mimo tečky posouvá mapu jako obvykle.
