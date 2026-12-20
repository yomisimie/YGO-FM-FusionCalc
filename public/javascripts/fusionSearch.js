let nameInput = document.getElementById("cardname");
let outputLeft = document.getElementById("output-area-left");
let outputRight = document.getElementById("output-area-right");
let outputCard = document.getElementById("outputcard");
let searchMessage = document.getElementById("search-msg");
let resetBtn = document.getElementById("reset-btn");
let searchResultsBtn = document.getElementById("search-results-btn");
let searchNameBtn = document.getElementById("search-name-btn");

// FUNCTIONS

function resultsClear() {
    outputLeft.innerHTML = "";
    outputRight.innerHTML = "";
    outputCard.innerHTML = "";
    searchMessage.innerHTML = "";
}

function createDangerMessage(input) {
    const text = input ? `No card is called "${escapeHtml(input)}".` : "Please enter a card name.";
    return `<div class="alert alert-danger" role="alert">${text}</div>`;
}

function escapeHtml(text) {
    const div = document.createElement("div");
    div.textContent = text;
    return div.innerHTML;
}

// The card, drawn like the cards in the calculator
function createSideCard(card) {
    const stats = isMonster(card)
        ? `<div class="game-card-stats"><span>ATK ${card.Attack}</span><span>DEF ${card.Defense}</span></div>`
        : "";
    return `<div class="game-card large ${cardKind(card)}">
            <div class="game-card-name">${card.Name}</div>
            <div class="game-card-type">${cardTypes[card.Type]}</div>
            <div class="game-card-desc">${card.Description}</div>
            ${stats}
            <div class="game-card-extra">Stars: ${card.Stars} · Password: ${card.CardCode}</div>
        </div>`;
}

// Initialize awesomplete
var cardNameCompletion = createCardSearch(nameInput);
nameInput.addEventListener("change", function () {
    cardNameCompletion.select(); // select the currently highlighted item, e.g. if user tabs
    resultsClear();
    searchByName();
});
nameInput.addEventListener("awesomplete-selectcomplete", function () {
    resultsClear();
    searchByName();
});

const SHOWN_PARTNERS = 8; // Longer lists hide the rest behind "and N more"

const glitchBadge = `<span class="badge badge-info" title="Only works because of a bug in the game">glitch</span>`;

// "with A, B, C and 12 more", for the cards that fuse with the tile's card
function partnersToHTML(card, partners) {
    const names = partners
        .sort((a, b) => a.Name.localeCompare(b.Name))
        .map((partner) => partner.Name + (isGlitchFusion(card, partner) ? " " + glitchBadge : ""));
    const rest = names.slice(SHOWN_PARTNERS);
    const more = rest.length
        ? `<details class="more"><summary>and ${rest.length} more</summary>${rest.join(", ")}</details>`
        : "";
    return `<div class="tile-inputs">with ${names.slice(0, SHOWN_PARTNERS).join(", ")}${more}</div>`;
}

function statsOf(card) {
    return isMonster(card) ? `${card.Attack} / ${card.Defense}` : cardTypes[card.Type];
}

// Fusions with a card, one tile for each card they make, strongest first
function fusionsToHTML(card, fusions) {
    const byResult = new Map();
    fusions.forEach(({ partner, result }) => {
        byResult.set(result, (byResult.get(result) || []).concat(partner));
    });
    const tiles = [...byResult]
        .sort(([a], [b]) => (isMonster(b) ? b.Attack : 0) - (isMonster(a) ? a.Attack : 0))
        .map(
            ([result, partners]) => `<div class="tile">
                <div class="tile-result">${result.Name} <span class="stats">${statsOf(result)}</span></div>
                ${partnersToHTML(card, partners)}
            </div>`
        );
    return `<div class="tile-grid">${tiles.join("")}</div>`;
}

// The pairs that make a card, grouped around the cards they share: the card in
// the most pairs gets a tile listing all its partners, then the next, and so on
function pairsToHTML(pairs) {
    const left = pairs.slice();
    const tiles = [];
    while (left.length > 0) {
        const counts = new Map();
        left.forEach(([a, b]) => {
            counts.set(a, (counts.get(a) || 0) + 1);
            if (b !== a) {
                counts.set(b, (counts.get(b) || 0) + 1);
            }
        });
        const card = [...counts].sort(([, x], [, y]) => y - x)[0][0];
        const partners = [];
        for (let i = left.length - 1; i >= 0; i--) {
            const [a, b] = left[i];
            if (a === card || b === card) {
                partners.push(a === card ? b : a);
                left.splice(i, 1);
            }
        }
        tiles.push(`<div class="tile">
                <div class="tile-result">${card.Name}</div>
                ${partnersToHTML(card, partners)}
            </div>`);
    }
    return `<div class="tile-grid">${tiles.join("")}</div>`;
}

function equipsToHTML(equips) {
    const tiles = equips.map(
        (equip) => `<div class="tile equip"><div class="tile-result">${equip.Name}</div></div>`
    );
    return `<div class="tile-grid">${tiles.join("")}</div>`;
}

function sectionTitle(text, count) {
    return `<h3 class="section-title mt-0">${text} <span class="count">${count}</span></h3>`;
}

function searchByName() {
    if (nameInput.value === "") {
        searchMessage.innerHTML = createDangerMessage();
        return;
    } else {
        let card = getCardByName(nameInput.value);
        if (!card) {
            searchMessage.innerHTML = createDangerMessage(nameInput.value);
            return;
        } else {
            // Display card beside search bar
            outputCard.innerHTML = createSideCard(card);

            // Get the list of fusions and equips

            var fuses = fusionsList[card.Id].map((f) => {
                return { partner: getCardById(f.card), result: getCardById(f.result) };
            });
            var equips = equipsList[card.Id].map(getCardById);
            var resultCount = new Set(fuses.map((f) => f.result)).size;

            outputRight.innerHTML =
                sectionTitle("Can be equipped with", equips.length) +
                (equips.length ? equipsToHTML(equips) : `<p class="empty-state">No equips.</p>`);

            outputLeft.innerHTML =
                sectionTitle(
                    "Fusions with " + card.Name,
                    `${fuses.length} fusions · ${resultCount} result${resultCount === 1 ? "" : "s"}`
                ) +
                (fuses.length
                    ? fusionsToHTML(card, fuses)
                    : `<p class="empty-state">This card doesn't fuse.</p>`);
        }
    }
}

function searchForResult() {
    if (nameInput.value === "") {
        searchMessage.innerHTML = createDangerMessage();
        return;
    } else {
        var card = getCardByName(nameInput.value);
        if (!card) {
            searchMessage.innerHTML = createDangerMessage(nameInput.value);
            return;
        } else {
            // Display card beside search bar
            outputCard.innerHTML = createSideCard(card);

            var pairs = resultsList[card.Id].map((f) => [getCardById(f.card1), getCardById(f.card2)]);
            outputLeft.innerHTML =
                sectionTitle("Ways to make " + card.Name, pairs.length + " pairs") +
                (pairs.length
                    ? pairsToHTML(pairs)
                    : `<p class="empty-state">No fusion makes this card.</p>`);
        }
    }
}

searchNameBtn.onclick = function () {
    cardNameCompletion.select(); // select the currently highlighted item
    resultsClear();
    searchByName();
};

searchResultsBtn.onclick = function () {
    cardNameCompletion.select(); // select the currently highlighted item
    resultsClear();
    searchForResult();
};

resetBtn.onclick = function () {
    resultsClear();
    nameInput.value = "";
    searchMessage.innerHTML = `<p class="empty-state">Search for a card to see its fusions.</p>`;
};
