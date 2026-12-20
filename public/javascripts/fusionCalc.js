// The calculator's state. Alpine redraws the page whenever it changes.
//
// hand holds entries of the form { uid, card }. The uid identifies one physical
// copy, so two copies of the same card can be told apart. field has one place per
// monster zone, holding an entry or null, so monsters keep their position.
const STORAGE_KEY = "fusion-calculator-cards";
const MAX_UNDO = 50;
const FIELD_SLOTS = 5;

document.addEventListener("alpine:init", () => {
    let nextUid = 1;
    const createEntry = (card) => ({ uid: nextUid++, card: card });

    Alpine.data("calculator", () => ({
        hand: [],
        field: Array(FIELD_SLOTS).fill(null),
        history: [], // Earlier { hand, field } states, latest last
        highlighted: [], // uids of the cards to highlight

        init() {
            this.load();
            Alpine.effect(() => this.save());
            createCardSearch(this.$refs.search);
            this.makeSortable(this.$refs.hand);
        },

        get fieldMonsters() {
            return this.field.filter(Boolean);
        },

        // Every pair of cards that fuses, strongest result first
        get fusions() {
            return this.pairs()
                .map(([a, b]) => ({ inputs: [a, b], result: getFusionResult(a.card, b.card) }))
                .filter((fusion) => fusion.result)
                .sort((a, b) => b.result.Attack - a.result.Attack);
        },

        get chains() {
            return findChains(this.hand, this.fieldMonsters);
        },

        // { inputs: [monster, equip] }, whichever order the cards are in
        get equips() {
            return this.pairs()
                .filter(([a, b]) => equipsList[a.card.Id].includes(b.card.Id))
                .map(([a, b]) => ({ inputs: isMonster(a.card) ? [a, b] : [b, a] }));
        },

        // Pairs of cards that can be played together: two from the hand, or a field
        // monster (first, as the game fuses onto it) and a card from the hand
        pairs() {
            const fromHand = this.hand.flatMap((a, i) => this.hand.slice(i + 1).map((b) => [a, b]));
            const ontoField = this.fieldMonsters.flatMap((a) => this.hand.map((b) => [a, b]));
            return fromHand.concat(ontoField);
        },

        isOnField(entry) {
            return this.field.includes(entry);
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
                const toEntry = (id) => {
                    const card = id && getCardById(id);
                    return card ? createEntry(card) : null;
                };
                const hand = saved.hand.map(toEntry).filter(Boolean);
                const field = Array.from({ length: FIELD_SLOTS }, (_, slot) => toEntry(saved.field[slot]));
                this.hand = hand;
                this.field = field;
            } catch (error) {
                // Nothing to restore
            }
        },

        save() {
            const toIds = (entries) => entries.map((entry) => (entry ? entry.card.Id : null));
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
            this.field = this.field.map((entry) => (entry && uids.includes(entry.uid) ? null : entry));
        },

        removeCard(entry) {
            this.rememberForUndo();
            this.remove([entry]);
        },

        // Uses up the inputs, wherever they are, and puts the result on the field.
        // As in the game, a fusion with a field monster takes that monster's place.
        // Otherwise the result goes in the first free place or, with the field
        // full, replaces the weakest monster.
        summon(fusion) {
            this.rememberForUndo();
            const uids = fusion.inputs.map((entry) => entry.uid);
            let slot = this.field.findIndex((entry) => entry && uids.includes(entry.uid));
            if (slot < 0) {
                slot = this.field.indexOf(null);
            }
            if (slot < 0) {
                const attack = (entry) => (isMonster(entry.card) ? entry.card.Attack : 0);
                slot = this.field.reduce(
                    (weakest, entry, i) => (attack(entry) < attack(this.field[weakest]) ? i : weakest),
                    0
                );
            }
            this.remove(fusion.inputs);
            this.field[slot] = createEntry(fusion.result);
        },

        // Replaces the hand with the cards read from the game
        setHand(cards) {
            this.rememberForUndo();
            this.hand = cards.map(createEntry);
        },

        reset() {
            this.rememberForUndo();
            this.hand = [];
            this.field = Array(FIELD_SLOTS).fill(null);
        },

        // The hand, or one place on the field: a place takes a card only when empty
        makeSortable(zone) {
            new Sortable(zone, {
                group: {
                    name: "shared",
                    put: (to) => to.el === this.$refs.hand || !this.field[this.slotOf(to.el)],
                },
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
            let entry;
            if (from === this.$refs.hand) {
                [entry] = this.hand.splice(oldDraggableIndex, 1);
            } else {
                entry = this.field[this.slotOf(from)];
                this.field[this.slotOf(from)] = null;
            }
            if (to === this.$refs.hand) {
                this.hand.splice(newDraggableIndex, 0, entry);
            } else {
                this.field[this.slotOf(to)] = entry;
            }
        },

        slotOf(el) {
            return Number(el.dataset.slot);
        },
    }));
});
