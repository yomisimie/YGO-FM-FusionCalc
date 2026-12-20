// Derives the data files the pages load from data/Cards.json.
// Run from anywhere with: node scripts/make_databases.js
//
// Every list is indexed by card ID. IDs start at 1, so index 0 is always null.
//   cardList:    the cards, without their Fusions and Equip lists
//   fusionsList: [{ card, result }] for each card, with glitch: true for glitches
//   equipsList:  [card ID] for each card
//   resultsList: [{ card1, card2 }] for each card that is the result of a fusion,
//                with glitch: true for glitches

const fs = require("fs");
const path = require("path");

// Unintended fusions, as [card, card, result]. The game reads past the end of some
// cards' fusion lists and takes what it finds there for a fusion. They are not in
// Cards.json. See https://yugipedia.com/wiki/Glitch_fusion
const GLITCH_FUSIONS = [
    [23, 147, 4],
    [26, 138, 4],
    [40, 126, 4],
    [167, 225, 64],
    [22, 31, 72],
    [64, 168, 72],
    [74, 150, 72],
    [127, 128, 72],
    [31, 34, 84],
    [66, 98, 132],
    [120, 166, 132],
    [45, 170, 136],
    [61, 144, 136],
    [90, 130, 136],
    [96, 231, 136],
];

const dataDir = path.join(__dirname, "..", "data");
const cards = JSON.parse(fs.readFileSync(path.join(dataDir, "Cards.json"), "utf8"));

const emptyLists = () => [null, ...cards.map(() => [])];
const cardList = [null];
const fusions = emptyLists();
const results = emptyLists();
const equips = emptyLists();

cards.forEach((card) => {
    const { Fusions, Equip, ...details } = card;
    const id = card.Id;
    cardList[id] = details;

    // Cards.json lists each pair once, so add it to both cards
    (Fusions || []).forEach(({ _card2: card2, _result: result }) => {
        fusions[id].push({ card: card2, result: result });
        if (card2 !== id) {
            fusions[card2].push({ card: id, result: result });
        }
        results[result].push({ card1: id, card2: card2 });
    });

    (Equip || []).forEach((target) => {
        equips[target].push(id);
        equips[id].push(target);
    });
});

GLITCH_FUSIONS.forEach(([card1, card2, result]) => {
    fusions[card1].push({ card: card2, result: result, glitch: true });
    fusions[card2].push({ card: card1, result: result, glitch: true });
    results[result].push({ card1: card1, card2: card2, glitch: true });
});

// Compact, but with one card per line so that diffs stay readable
function toJson(list) {
    return "[\n" + list.map((entry) => JSON.stringify(entry)).join(",\n") + "\n]";
}

function write(name, variable, list) {
    fs.writeFileSync(path.join(dataDir, name + ".js"), `var ${variable} = ${toJson(list)};\n`);
}

write("cards", "cardList", cardList);
write("fusions", "fusionsList", fusions);
write("equips", "equipsList", equips);
write("results", "resultsList", results);

console.log(`Wrote data files for ${cards.length} cards`);
