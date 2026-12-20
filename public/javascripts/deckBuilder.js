// The deck builder page. The collection is saved in the browser, so it is still
// there next time. Each entry is { card, copies, locked }: locked cards always go
// in the deck.
const COLLECTION_KEY = "deck-builder-collection";

// Reads a list of cards, one per line: "Name", "3 Name", "3x Name" or "Name x3",
// with a * at the end for a card to always use. Lines starting with # are
// comments. Returns { entries: [{ card, copies, locked }], unknown: [lines] }.
function parseCardList(text) {
    const entries = [];
    const unknown = [];
    text.split("\n")
        .map((line) => line.trim())
        .filter((line) => line && !line.startsWith("#"))
        .forEach((line) => {
            const locked = line.endsWith("*");
            const rest = locked ? line.slice(0, -1).trim() : line;
            const match = rest.match(/^(\d+)\s*x?\s+(.+)$/i) || rest.match(/^(.+?)\s+x\s*(\d+)$/i);
            let name = rest;
            let copies = 1;
            // Some names start with a number, like 7 Colored Fish
            if (match && !getCardByName(rest)) {
                const numberFirst = /^\d/.test(rest);
                name = numberFirst ? match[2] : match[1];
                copies = parseInt(numberFirst ? match[1] : match[2], 10);
            }
            const card = getCardByName(name);
            if (card && copies > 0) {
                entries.push({ card: card, copies: copies, locked: locked });
            } else {
                unknown.push(line);
            }
        });
    return { entries: entries, unknown: unknown };
}

// "1 card", "2 cards"
function cardsText(count) {
    return `${count} card${count === 1 ? "" : "s"}`;
}

// The collection as a list parseCardList reads back
function formatCardList(collection) {
    const lines = collection
        .slice()
        .sort((a, b) => a.card.Name.localeCompare(b.card.Name))
        .map(({ card, copies, locked }) => `${copies} ${card.Name}${locked ? " *" : ""}`);
    return ["# Yu-Gi-Oh! Forbidden Memories card collection", "# * means: always use in the deck", ...lines]
        .join("\n")
        .concat("\n");
}

document.addEventListener("alpine:init", () => {
    Alpine.data("deckBuilder", () => ({
        collection: [],
        filter: "",
        bulkText: "",
        bulkMessage: "",
        fileMessage: "",
        building: false,
        progress: 0,
        result: null, // What buildDeck returned, plus the collection it was built from
        copied: false,

        init() {
            this.load();
            Alpine.effect(() => this.save());
            createCardSearch(this.$refs.search);
        },

        get totalCopies() {
            return this.collection.reduce((sum, entry) => sum + entry.copies, 0);
        },

        // Copies that can go in a deck, at most MAX_COPIES of each card
        get usableCopies() {
            return expandCopies(this.collection).length;
        },

        get lockedCopies() {
            return expandCopies(this.collection.filter((entry) => entry.locked)).length;
        },

        get shownCollection() {
            const text = this.filter.trim().toLowerCase();
            return this.collection
                .filter((entry) => entry.card.Name.toLowerCase().includes(text))
                .sort((a, b) => a.card.Name.localeCompare(b.card.Name));
        },

        // The deck as { card, copies }, by name
        get deckList() {
            if (!this.result) {
                return [];
            }
            const copies = new Map();
            this.result.deck.forEach((card) => copies.set(card, (copies.get(card) || 0) + 1));
            return [...copies]
                .map(([card, count]) => ({ card: card, copies: count }))
                .sort((a, b) => a.card.Name.localeCompare(b.card.Name));
        },

        get fusions() {
            return this.result ? keyFusions(this.result.deck).slice(0, 30) : [];
        },

        // Storage can be unavailable or hold bad data. Then start with no cards.
        load() {
            try {
                const saved = JSON.parse(localStorage.getItem(COLLECTION_KEY)) || [];
                this.collection = saved
                    .map(({ id, copies, locked }) => ({
                        card: getCardById(id),
                        copies: Math.max(1, Math.floor(copies) || 1),
                        locked: Boolean(locked),
                    }))
                    .filter((entry) => entry.card);
            } catch (error) {
                this.collection = [];
            }
        },

        save() {
            const saved = this.collection.map(({ card, copies, locked }) => ({
                id: card.Id,
                copies: copies,
                locked: locked,
            }));
            try {
                localStorage.setItem(COLLECTION_KEY, JSON.stringify(saved));
            } catch (error) {
                // The page still works, it just won't remember the cards
            }
        },

        add(card, copies = 1, locked = false) {
            const entry = this.collection.find((e) => e.card.Id === card.Id);
            if (entry) {
                entry.copies += copies;
                entry.locked = entry.locked || locked;
            } else {
                this.collection.push({ card: card, copies: copies, locked: locked });
            }
        },

        addFromSearch() {
            const card = getCardByName(this.$refs.search.value);
            if (card) {
                this.add(card);
            }
            this.$refs.search.value = "";
        },

        change(entry, by) {
            entry.copies += by;
            if (entry.copies < 1) {
                this.remove(entry);
            }
        },

        remove(entry) {
            this.collection = this.collection.filter((e) => e !== entry);
        },

        clearAll() {
            if (confirm("Remove every card from your collection?")) {
                this.collection = [];
                this.result = null;
            }
        },

        // Adds the cards typed or pasted in the box, leaving the lines it can't read
        addBulk() {
            const { entries, unknown } = parseCardList(this.bulkText);
            entries.forEach(({ card, copies, locked }) => this.add(card, copies, locked));
            const added = entries.reduce((sum, entry) => sum + entry.copies, 0);
            this.bulkText = unknown.join("\n");
            this.bulkMessage =
                `Added ${cardsText(added)}.` +
                (unknown.length ? " No card matches the lines left in the box." : "");
        },

        // Downloads the collection as a text file
        exportCollection() {
            const file = new Blob([formatCardList(this.collection)], { type: "text/plain" });
            const link = document.createElement("a");
            link.href = URL.createObjectURL(file);
            link.download = "fm-collection.txt";
            link.click();
            URL.revokeObjectURL(link.href);
            this.fileMessage = "";
        },

        // Replaces the collection with the cards in a file from exportCollection
        async importCollection(event) {
            const input = event.target;
            const file = input.files[0];
            input.value = ""; // So that choosing the same file again still works
            if (!file) {
                return;
            }
            const { entries, unknown } = parseCardList(await file.text());
            if (entries.length === 0) {
                this.fileMessage = `No cards found in ${file.name}.`;
                return;
            }
            const count = entries.reduce((sum, entry) => sum + entry.copies, 0);
            if (
                this.collection.length > 0 &&
                !confirm(`Replace your ${cardsText(this.totalCopies)} with the ${count} in ${file.name}?`)
            ) {
                return;
            }
            this.collection = [];
            this.result = null;
            entries.forEach(({ card, copies, locked }) => this.add(card, copies, locked));
            this.fileMessage =
                `Loaded ${cardsText(count)} from ${file.name}.` +
                (unknown.length
                    ? ` Skipped ${unknown.length} line${unknown.length === 1 ? "" : "s"} with no matching card: ${unknown.join(", ")}.`
                    : "");
        },

        async build() {
            this.building = true;
            this.progress = 0;
            this.copied = false;
            try {
                const collection = this.collection.map((entry) => ({ ...entry }));
                this.result = await buildDeck(collection, (progress) => (this.progress = progress));
            } finally {
                this.building = false;
            }
        },

        async copyDeck() {
            const text = this.deckList.map(({ card, copies }) => `${copies} ${card.Name}`).join("\n");
            try {
                await navigator.clipboard.writeText(text);
                this.copied = true;
            } catch (error) {
                prompt("Copy the deck list:", text);
            }
        },

        attackText(card) {
            return isMonster(card) ? card.Attack + " / " + card.Defense : cardTypes[card.Type];
        },
    }));
});
