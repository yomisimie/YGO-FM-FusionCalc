## Yu-Gi-Oh! Forbidden Memories Fusion Calculator

Version: 0.8

Yu-Gi-Oh! Forbidden Memories is a terrible game with a terrible mechanic called
"fusions." Fusions allow the player to fuse two cards together to get a new,
hopefully more powerful card.

But, since it's a terrible game, YGO:FM does nothing to actually _tell_ you
about the fusions. Your options are to either try every card against every other
card (and by the way there's over 720 cards in the game) or to look it up
online. Oh, and the game doesn't try to record the fusions at all. And since
one card might fuse with a few _hundred_ other cards, trying to find out which
ones are worth it is tedious.

The real motivation for this project is Giver336's LP of the game on Something
Awful. His co-commentator, General Yeti, mused about the possibility of a
program to find the fusions for you. Here it is!

This is a fork of [Solumin/YGO-FM-FusionCalc](https://github.com/Solumin/YGO-FM-FusionCalc)
that adds a deck builder, game-accurate field rules and a new look.

**How to Use the Calculator**

Visit the Fusion Search, Fusion Calculator and Deck Builder on [GitHub
Pages!](https://yomisimie.github.io/YGO-FM-FusionCalc/)

### Features

**Fusion Search**: look up a card to see what it fuses into with every other
card, or every pair of cards that makes it, and which equips it takes. Results
are grouped by the card they make, strongest first.

**Fusion Calculator**: enter your hand, or read it from the game window, to see
every fusion, fusion chain and equip you can play right now.

-   The field has 5 fixed places, as in the game, so monsters keep their position.
-   It follows the game's rules: a monster on the field can only start a fusion
    chain, since the game fuses it with the first card you pick from your hand,
    and two monsters already on the field never fuse.
-   Summon a result, or drop one card onto another, to play them together. A
    fusion with a field monster takes that monster's place.
-   Hover a card to see which cards it combines with, and a result to see the
    cards it uses.
-   Undo, and your hand and field are kept when you reload the page.

**Deck Builder**: enter the cards you own and get the 40 card deck whose
opening hands make the strongest monsters.

-   Add cards one at a time or paste a list (`3 Baby Dragon`, `Mystical Elf x2`).
-   Mark cards to always use. A deck holds at most 3 copies of a card.
-   The collection is saved in your browser. Export it to a text file to keep a
    copy or move it to another browser, and import it again later.
-   The builder draws thousands of random 5 card hands, works out the strongest
    monster each can make by playing or fusing its cards, and keeps the cards
    that raise the average most. It shows the deck, the fusions in it, and how
    much stronger it is than your 40 strongest cards alone. Equips in the hand
    add to the monster they fit (500 attack, 1000 for Megamorph); other magic
    cards and traps are not counted yet.

### What's Next?

**Improvements**

-   [x] Better formatting of output, I guess: a shared theme for every page
-   [x] Sorting of fusions in the calculator
-   [x] Sorting of fusions in the search
-   [x] Fusion chains: show the strongest monster reachable from the current cards
        (A + B → C, then C + D → E), not just single pairs
-   [x] Match any part of a card name when searching, not only the start
-   [x] Highlight the two input cards when hovering over a fusion
-   [x] Mark fusions whose result is weaker than the cards used
-   [x] Undo the last action
-   [x] Keep the hand and field after a page refresh
-   [x] Read the hand from the game window
-   [ ] Read the monsters on the field from the game window
-   [x] Compare the fusion data with Yugipedia
-   [x] Responsive card grid for small screens (it is always 5 columns)
-   [x] Deck builder: pick the best 40 cards from your collection
-   [x] Export and import the deck builder collection
-   [x] Keep field monsters in fixed places, and apply the game's rules for
        fusing with them
-   [x] Drop a card onto another to play them together
-   [x] Highlight the cards a hovered card combines with
-   [x] Group Fusion Search results by the card they make
-   [x] Count equips in the deck builder's score
-   [ ] Send a deck to the calculator, or the calculator's hand to the collection
-   [ ] Check the layout on phones, where the field wraps onto two rows
-   [ ] Turn the browser checks used during development into a test script

**Cleanup**

-   [x] Shrink the data files: minify them and drop the `Fusions` lists from
        `cards.js`, which duplicate `fusions.js` (Fusion Search needs to switch to
        `fusionsList` first)
-   [x] Remove unused files: `draggable.js`, `test.js` and jQuery UI (scripts, styles
        and images)
-   [x] Add the missing `<!DOCTYPE html>` to `fusion-calculator.html` and check the
        layout afterwards
-   [x] Drop jQuery and Bootstrap's script, and stop the pages flashing unstyled
        while they load
-   [ ] Host the fonts with the site instead of loading them from Google Fonts

### Contributing

Feel free to fork and send in pull requests. This is my first "real" JavaScript
project, and I know it's ugly. I'll add a license sooner or later.

### Project Notes

All data for the project is in the `data` directory, and it is all derived from
`Cards.json` into a series of lists, using `node scripts/make_databases.js`.

-   `cards.js` loads the list of cards, indexed by card ID, without their fusions
    and equips.
-   `fusions.js` loads the list of fusions for each card into a list. It includes the
    15 [glitch fusions](https://yugipedia.com/wiki/Glitch_fusion), which the script
    adds because they are not in `Cards.json`.
-   `equips.js` loads the list of equips for each card into a list. If the card
    can _equip_ items, its entry is the list of Equip-type cards that it can be
    used with. If the card is an _Equip-type_ card, its entry is the list of cards
    it can be equipped onto.
-   `results.js` loads the list of fusions for each card that the card is the
    result of.
-   `fingerprints.js` has a tiny version of each card's artwork, which "Read from
    game" uses to recognise cards. It is made from pictures of the cards by
    `scripts/make_fingerprints.py`.
-   `types_and_stars.js` has two lists that map indexes to the card types (Beast,
    Spellcaster, Dragon, etc.) and to star names. (Neptune, Moon, etc.)

The pages are plain HTML with no build step. The calculator and deck builder use
[Alpine.js](https://alpinejs.dev/); the scripts are in `public/javascripts`:

-   `cardLookup.js`: card and fusion lookups and the card name search, shared by
    every page.
-   `fusionCalc.js` and `fusionChains.js`: the calculator, and how it finds chains
    of three or more cards.
-   `handReader.js` and `handRecognition.js`: "Read from game".
-   `fusionSearch.js`: Fusion Search.
-   `deckBuilder.js` and `deckOptimizer.js`: the deck builder page, and the search
    that picks the deck.
-   `nav.js`: opens the menu on small screens.

Styles are in `public/styles`: `theme.css` holds the shared look, `home.css` the
home page, and `fusioncustom.css` a few page-specific rules.

## Special Thanks:

-   Steve Kalynuik, Dylan Birtolo and Miguel Balauag, for the [Fusion
    FAQ](https://www.gamefaqs.com/ps/561010-yu-gi-oh-forbidden-memories/faqs/16613), an invaluable resource
-   The Yu-Gi-Oh! Wikia, for the list of cards that I turned into the card
    database
-   [CathodeRaymond](https://github.com/CathodeRaymond) for work with CSS and making the project actually look good
-   [duke1102](https://github.com/duke1102) for providing `Cards.json`, without which this project would be
    _very_ inaccurate.
-   marcos0000 for Forbidden Memories Logo in HD [devianart profile](https://www.deviantart.com/marcos0000) and Carlos123321 for vrains background [devianart profile](https://www.deviantart.com/carlos123321)
-   Giver336 for the .gif
