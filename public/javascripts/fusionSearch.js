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
$("#cardname").on("change", function () {
    cardNameCompletion.select(); // select the currently highlighted item, e.g. if user tabs
    resultsClear();
    searchByName();
});
$("#cardname").on("awesomplete-selectcomplete", function () {
    resultsClear();
    searchByName();
});

// A list of tiles, one for each fusion or equip
function fusesToHTML(fuselist, kind = "fusion") {
    const tiles = fuselist.map((fusion) => {
        const glitch = isGlitchFusion(fusion.card1, fusion.card2)
            ? `<div class="tile-badges"><span class="badge badge-info" title="Only works because of a bug in the game">Glitch fusion</span></div>`
            : "";
        if (kind === "equip") {
            return `<div class="tile equip"><div class="tile-result">${fusion.card2.Name}</div></div>`;
        }
        if (!fusion.result) {
            // Ways to make a card: just the two cards
            return `<div class="tile"><div class="tile-result">${fusion.card1.Name}
                <span class="plus">+</span> ${fusion.card2.Name}</div>${glitch}</div>`;
        }
        const stats = isMonster(fusion.result)
            ? `${fusion.result.Attack} / ${fusion.result.Defense}`
            : cardTypes[fusion.result.Type];
        return `<div class="tile">
                <div class="tile-inputs"><span class="plus">+</span> ${fusion.card2.Name}</div>
                <div class="tile-result">${fusion.result.Name} <span class="stats">${stats}</span></div>
                ${glitch}
            </div>`;
    });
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
                return { card1: card, card2: getCardById(f.card), result: getCardById(f.result) };
            });
            fuses.sort((a, b) => b.result.Attack - a.result.Attack);
            var equips = equipsList[card.Id].map((e) => {
                return { card1: card, card2: getCardById(e) };
            });

            outputRight.innerHTML =
                sectionTitle("Can be equipped with", equips.length) +
                (equips.length ? fusesToHTML(equips, "equip") : `<p class="empty-state">No equips.</p>`);

            outputLeft.innerHTML =
                sectionTitle("Fusions with " + card.Name, fuses.length) +
                (fuses.length ? fusesToHTML(fuses) : `<p class="empty-state">This card doesn't fuse.</p>`);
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

            var results = resultsList[card.Id].map((f) => {
                return { card1: getCardById(f.card1), card2: getCardById(f.card2) };
            });
            outputLeft.innerHTML =
                sectionTitle("Ways to make " + card.Name, results.length) +
                (results.length
                    ? fusesToHTML(results)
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
