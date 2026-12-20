// The calculator's state. Alpine redraws the page whenever it changes.
//
// hand and field hold entries of the form { uid, card }. The uid identifies one
// physical copy, so two copies of the same card can be told apart.
const STORAGE_KEY = "fusion-calculator-cards";
const MAX_UNDO = 50;

document.addEventListener("alpine:init", () => {
    let nextUid = 1;
    const createEntry = (card) => ({ uid: nextUid++, card: card });

    Alpine.data("calculator", () => ({
        hand: [],
        field: [],
        history: [], // Earlier { hand, field } states, latest last
        highlighted: [], // uids of the cards to highlight

        init() {
            this.load();
            Alpine.effect(() => this.save());
            createCardSearch(this.$refs.search);
            this.makeSortable(this.$refs.hand);
            this.makeSortable(this.$refs.field);
        },

        // Every pair of cards that fuses, strongest result first
        get fusions() {
            return this.pairs()
                .map(([a, b]) => ({ inputs: [a, b], result: getFusionResult(a.card, b.card) }))
                .filter((fusion) => fusion.result)
                .sort((a, b) => b.result.Attack - a.result.Attack);
        },

        get chains() {
            return findChains(this.hand, this.field);
        },

        get equips() {
            return this.pairs()
                .filter(([a, b]) => equipsList[a.card.Id].includes(b.card.Id))
                .map((inputs) => ({ inputs: inputs }));
        },

        pairs() {
            const entries = this.hand.concat(this.field);
            return entries.flatMap((a, i) => entries.slice(i + 1).map((b) => [a, b]));
        },

        // True if one of the monsters used is stronger than the monster it makes
        isWeaker({ inputs, result }) {
            return (
                isMonster(result) &&
                inputs.some(({ card }) => isMonster(card) && card.Attack > result.Attack)
            );
        },

        highlight(inputs) {
            this.highlighted = inputs.map((entry) => entry.uid);
        },

        // Call before every change to the cards
        rememberForUndo() {
            this.history.push({ hand: [...this.hand], field: [...this.field] });
            this.history = this.history.slice(-MAX_UNDO);
            // The result being hovered may disappear without a mouseleave event
            this.highlighted = [];
        },

        undo() {
            const previous = this.history.pop();
            if (previous) {
                this.hand = previous.hand;
                this.field = previous.field;
                this.highlighted = [];
            }
        },

        // Storage can be unavailable or hold bad data. Then start with no cards.
        load() {
            try {
                const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
                const toEntries = (ids) => ids.map(getCardById).filter(Boolean).map(createEntry);
                const hand = toEntries(saved.hand);
                const field = toEntries(saved.field);
                this.hand = hand;
                this.field = field;
            } catch (error) {
                // Nothing to restore
            }
        },

        save() {
            const toIds = (entries) => entries.map((entry) => entry.card.Id);
            const cards = JSON.stringify({ hand: toIds(this.hand), field: toIds(this.field) });
            try {
                localStorage.setItem(STORAGE_KEY, cards);
            } catch (error) {
                // The calculator still works, it just won't remember the cards
            }
        },

        addFromSearch() {
            const card = getCardByName(this.$refs.search.value);
            if (card) {
                this.rememberForUndo();
                this.hand.push(createEntry(card));
            }
            this.$refs.search.value = "";
        },

        remove(entries) {
            const uids = entries.map((entry) => entry.uid);
            this.hand = this.hand.filter((entry) => !uids.includes(entry.uid));
            this.field = this.field.filter((entry) => !uids.includes(entry.uid));
        },

        removeCard(entry) {
            this.rememberForUndo();
            this.remove([entry]);
        },

        // Uses up the inputs, wherever they are, and puts the result on the field
        summon(fusion) {
            this.rememberForUndo();
            this.remove(fusion.inputs);
            this.field.push(createEntry(fusion.result));
        },

        // Replaces the hand with the cards read from the game
        setHand(cards) {
            this.rememberForUndo();
            this.hand = cards.map(createEntry);
        },

        reset() {
            this.rememberForUndo();
            this.hand = [];
            this.field = [];
        },

        makeSortable(zone) {
            new Sortable(zone, {
                group: "shared", // set both lists to same group
                draggable: ".card",
                animation: 150,
                onEnd: (event) => this.moveCard(event),
            });
        },

        // Sortable has already moved the element, but Alpine has to be the one that
        // does that. Put the element back, then make the same move in the state.
        moveCard({ item, from, to, oldDraggableIndex, newDraggableIndex }) {
            item.remove();
            from.insertBefore(item, from.querySelectorAll(".card")[oldDraggableIndex] || null);

            if (from === to && oldDraggableIndex === newDraggableIndex) {
                return;
            }
            this.rememberForUndo();
            const zoneOf = (el) => (el === this.$refs.hand ? this.hand : this.field);
            const [entry] = zoneOf(from).splice(oldDraggableIndex, 1);
            zoneOf(to).splice(newDraggableIndex, 0, entry);
        },
    }));
});
