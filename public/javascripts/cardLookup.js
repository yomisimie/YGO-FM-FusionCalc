// Card helpers shared by the calculator and the search page. Needs data/cards.js.

var cardsByName = new Map(cardList.filter(Boolean).map((card) => [card.Name.toLowerCase(), card]));

function getCardById(id) {
    return cardList[id] || null;
}

// Case insensitive, but the whole name has to match
function getCardByName(name) {
    return cardsByName.get(name.trim().toLowerCase()) || null;
}

// Returns true if the given card is a monster, false if it is magic, ritual,
// trap or equip
function isMonster(card) {
    return card.Type < 20;
}

// The kind of card, which sets its colour: monster, spell (magic and equip),
// trap or ritual
function cardKind(card) {
    return { 20: "spell", 21: "trap", 22: "ritual", 23: "spell" }[card.Type] || "monster";
}

var fusionMaps = [];

// Returns the { card, result, glitch } entry for two cards, or undefined
function getFusion(card1, card2) {
    if (!fusionMaps[card1.Id]) {
        fusionMaps[card1.Id] = new Map(fusionsList[card1.Id].map((f) => [f.card, f]));
    }
    return fusionMaps[card1.Id].get(card2.Id);
}

// Returns the card that two cards fuse into, or null if they don't fuse
function getFusionResult(card1, card2) {
    const fusion = getFusion(card1, card2);
    return fusion ? getCardById(fusion.result) : null;
}

// Returns true if two cards only fuse because of a bug in the game
function isGlitchFusion(card1, card2) {
    const fusion = getFusion(card1, card2);
    return Boolean(fusion && fusion.glitch);
}

// Adds card name suggestions to a text input. Matches any part of the name, but
// lists names that start with the typed text first, then shorter names.
function createCardSearch(input) {
    const startsWithInput = (name) => name.toLowerCase().startsWith(input.value.trim().toLowerCase());
    return new Awesomplete(input, {
        list: cardList.filter(Boolean).map((card) => card.Name),
        autoFirst: true, // The first item in the list is selected
        filter: Awesomplete.FILTER_CONTAINS, // Case insensitive
        sort: (a, b) =>
            startsWithInput(String(b)) - startsWithInput(String(a)) ||
            a.length - b.length ||
            (String(a) < String(b) ? -1 : 1),
    });
}
