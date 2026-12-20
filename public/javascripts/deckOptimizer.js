// Picks the 40 cards from a collection that make the strongest opening hands.
// Needs cardLookup.js, data/fusions.js and data/equips.js.
//
// A deck is scored by drawing many random 5 card hands from it. For each hand we
// find the strongest monster it can make: one card played as it is, or several
// fused one after the other in any order, raised by the equips in the hand that
// fit it. The deck's score is the average of those. The search starts from the
// strongest cards and keeps swapping one card at a time for whichever card in
// the collection raises the score most.

const DECK_SIZE = 40;
const HAND_SIZE = 5;
const MAX_COPIES = 3; // The game allows at most 3 copies of a card in a deck
const SEARCH_HANDS = 1000; // Hands drawn for each pass of the search
const SCORE_HANDS = 5000; // Hands drawn to score the finished deck
const MAX_PASSES = 6;

// An equip raises a monster by one level, 500 attack. Megamorph raises it by two.
const EQUIP_BONUS = 500;
const MEGAMORPH_BONUS = 1000;

// Fusion results, equip bonuses and attacks by card ID, made on first use.
// fusionTable holds the ID of the card that two cards make, at
// card1 * cardCount + card2, or 0. equipTable holds the attack an equip adds to
// a monster, at monster * cardCount + equip, or 0.
let fusionTable = null;
let equipTable = null;
let attackOf = null;
let cardCount = 0;

function prepareTables() {
    if (fusionTable) {
        return;
    }
    cardCount = cardList.length;
    fusionTable = new Uint16Array(cardCount * cardCount);
    attackOf = new Uint16Array(cardCount);
    fusionsList.forEach((fusions, id) =>
        (fusions || []).forEach((f) => (fusionTable[id * cardCount + f.card] = f.result))
    );
    equipTable = new Uint16Array(cardCount * cardCount);
    cardList.forEach((card, id) => {
        if (card && isMonster(card)) {
            (equipsList[id] || []).forEach((equip) => {
                const bonus = cardList[equip].Name === "Megamorph" ? MEGAMORPH_BONUS : EQUIP_BONUS;
                equipTable[id * cardCount + equip] = bonus;
            });
        }
    });
    cardList.forEach((card, id) => (attackOf[id] = card && isMonster(card) ? card.Attack : 0));
}

// Attack of the strongest monster that the cards can make: one played as it is,
// or several fused one after the other, with every equip left in the hand that
// fits it. ids are card IDs.
function bestAttack(ids) {
    prepareTables();
    let best = 0;
    const count = ids.length;
    const fuse = (id, used) => {
        const row = id * cardCount;
        let attack = attackOf[id];
        for (let i = 0; i < count; i++) {
            if (!(used & (1 << i))) {
                attack += equipTable[row + ids[i]];
                const result = fusionTable[row + ids[i]];
                if (result) {
                    fuse(result, used | (1 << i));
                }
            }
        }
        if (attack > best) {
            best = attack;
        }
    };
    for (let i = 0; i < count; i++) {
        fuse(ids[i], 1 << i);
    }
    return best;
}

// Random hands of HAND_SIZE different deck positions
function drawHands(count, deckSize) {
    const positions = [...Array(deckSize).keys()];
    return Array.from({ length: count }, () => {
        for (let i = 0; i < HAND_SIZE; i++) {
            const j = i + Math.floor(Math.random() * (deckSize - i));
            [positions[i], positions[j]] = [positions[j], positions[i]];
        }
        return positions.slice(0, HAND_SIZE);
    });
}

// Average best attack of a deck (a list of cards) over random hands
function scoreDeck(deck, handCount = SCORE_HANDS) {
    const ids = deck.map((card) => card.Id);
    if (ids.length < HAND_SIZE) {
        return bestAttack(ids);
    }
    const hands = drawHands(handCount, ids.length);
    return hands.reduce((sum, hand) => sum + bestAttack(hand.map((p) => ids[p])), 0) / hands.length;
}

// The copies of each card that can go in a deck: { card, copies, locked }
// becomes a list with one card per copy, at most MAX_COPIES of each
function expandCopies(collection) {
    return collection.flatMap(({ card, copies }) => Array(Math.min(copies, MAX_COPIES)).fill(card));
}

const byAttack = (a, b) => (isMonster(b) ? b.Attack : 0) - (isMonster(a) ? a.Attack : 0);

// Locked cards, then the strongest monsters until the deck is full
function strongestDeck(collection) {
    const locked = expandCopies(collection.filter((entry) => entry.locked));
    const others = expandCopies(collection.filter((entry) => !entry.locked)).sort(byAttack);
    return locked.concat(others).slice(0, Math.max(DECK_SIZE, locked.length));
}

// Lets the page redraw now and then during a long search
let lastPause = 0;
function pauseForPage() {
    if (Date.now() - lastPause < 30) {
        return null;
    }
    return new Promise((resolve) =>
        setTimeout(() => {
            lastPause = Date.now();
            resolve();
        }, 0)
    );
}

// collection: [{ card, copies, locked }]. onProgress gets a number from 0 to 1.
// Returns { deck, score, baseline, short } where deck is a list of cards and
// baseline is the score of the strongest 40 cards, chosen without fusions in mind.
async function buildDeck(collection, onProgress = () => {}) {
    const all = expandCopies(collection);
    if (all.length <= DECK_SIZE) {
        return { deck: all.sort(byAttack), score: scoreDeck(all), baseline: null, short: true };
    }

    const start = strongestDeck(collection);
    const baseline = scoreDeck(start);
    const deck = start.map((card) => card.Id); // Card IDs from here on
    const lockedCount = expandCopies(collection.filter((entry) => entry.locked)).length;
    const available = new Map(collection.map(({ card, copies }) => [card.Id, Math.min(copies, MAX_COPIES)]));
    const used = new Map();
    deck.forEach((id) => used.set(id, (used.get(id) || 0) + 1));
    const candidates = collection.filter((entry) => !entry.locked).map((entry) => entry.card.Id);

    const hand = new Array(HAND_SIZE);
    const handScore = (positions) => {
        for (let k = 0; k < HAND_SIZE; k++) {
            hand[k] = deck[positions[k]];
        }
        return bestAttack(hand);
    };

    const free = [...Array(deck.length).keys()].slice(lockedCount);
    for (let pass = 0; pass < MAX_PASSES; pass++) {
        // New hands every pass, so the deck doesn't fit one lucky set of hands
        const hands = drawHands(SEARCH_HANDS, deck.length);
        const handsAt = deck.map(() => []);
        hands.forEach((positions) => positions.forEach((p) => handsAt[p].push(positions)));
        const scores = new Map(hands.map((positions) => [positions, handScore(positions)]));

        let changed = false;
        const order = free.slice().sort(() => Math.random() - 0.5);
        for (const [step, position] of order.entries()) {
            const affected = handsAt[position];
            const current = deck[position];
            const currentSum = affected.reduce((sum, positions) => sum + scores.get(positions), 0);
            let best = current;
            let bestSum = currentSum;
            for (const id of candidates) {
                if (id === current || used.get(id) >= available.get(id)) {
                    continue;
                }
                deck[position] = id;
                let sum = 0;
                for (const positions of affected) {
                    sum += handScore(positions);
                }
                if (sum > bestSum) {
                    best = id;
                    bestSum = sum;
                }
            }
            // Ignore gains small enough to be luck of the draw
            if (best !== current && bestSum - currentSum > affected.length * 5) {
                deck[position] = best;
                used.set(current, used.get(current) - 1);
                used.set(best, (used.get(best) || 0) + 1);
                affected.forEach((positions) => scores.set(positions, handScore(positions)));
                changed = true;
            } else {
                deck[position] = current;
            }
            onProgress((pass + (step + 1) / order.length) / MAX_PASSES);
            await pauseForPage();
        }
        if (!changed) {
            break;
        }
    }
    onProgress(1);

    const cards = deck.map(getCardById).sort(byAttack);
    return { deck: cards, score: scoreDeck(cards), baseline: baseline, short: false };
}

// Pairs of cards in the deck that fuse into something stronger than both,
// strongest result first: [{ cards: [a, b], result }]
function keyFusions(deck) {
    const attack = (card) => (isMonster(card) ? card.Attack : 0);
    const copies = new Map();
    deck.forEach((card) => copies.set(card, (copies.get(card) || 0) + 1));
    const unique = [...copies.keys()];
    return unique
        .flatMap((a, i) => unique.slice(i).map((b) => [a, b]))
        .filter(([a, b]) => a !== b || copies.get(a) > 1)
        .map((cards) => ({ cards: cards, result: getFusionResult(cards[0], cards[1]) }))
        .filter(({ cards, result }) => result && cards.every((card) => attack(card) < attack(result)))
        .sort((x, y) => attack(y.result) - attack(x.result));
}
