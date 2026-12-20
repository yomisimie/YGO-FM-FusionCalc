// The calculator's state. Alpine redraws the page whenever it changes.
//
// hand holds entries of the form { uid, card }. The uid identifies one physical
// copy, so two copies of the same card can be told apart. field has one place per
// monster zone, holding an entry or null, so monsters keep their position.
const STORAGE_KEY = "fusion-calculator-cards";
const MAX_UNDO = 50;
const FIELD_SLOTS = 5;

function isInside(el, x, y) {
    const box = el.getBoundingClientRect();
    return x >= box.left && x <= box.right && y >= box.top && y <= box.bottom;
}

document.addEventListener("alpine:init", () => {
    let nextUid = 1;
    const createEntry = (card) => ({ uid: nextUid++, card: card });

    Alpine.data("calculator", () => ({
        hand: [],
        field: Array(FIELD_SLOTS).fill(null),
        history: [], // Earlier { hand, field } states, latest last
        highlighted: [], // uids of the cards to highlight
        hovered: null, // uid of the card under the mouse
        dragging: null, // uid of the card being dragged
        dropTarget: null, // uid of the card the dragged card would be played onto
        overCard: null, // uid of any card under the pointer while dragging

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

        hoverCard(entry) {
            // While dragging, the dragged card stays the one whose partners show
            if (this.dragging === null) {
                this.hovered = entry ? entry.uid : null;
            }
        },

        // uids of the cards that fuse with or equip the hovered card
        get partners() {
            const uid = this.hovered;
            if (uid === null) {
                return [];
            }
            return this.pairs()
                .filter(([a, b]) => a.uid === uid || b.uid === uid)
                .filter(
                    ([a, b]) => getFusionResult(a.card, b.card) || equipsList[a.card.Id].includes(b.card.Id)
                )
                .map(([a, b]) => (a.uid === uid ? b.uid : a.uid));
        },

        // While a card is hovered, its partners stand out and the rest fade
        cardClasses(entry) {
            const classes = [cardKind(entry.card)];
            if (this.highlighted.includes(entry.uid)) {
                classes.push("highlighted");
            }
            if (entry.uid === this.dropTarget) {
                classes.push("drop-target");
            }
            if (this.hovered !== null && entry.uid !== this.hovered) {
                classes.push(this.partners.includes(entry.uid) ? "partner" : "faded");
            }
            return classes.join(" ");
        },

        // True if a result uses the hovered card
        usesHovered(inputs) {
            return inputs.some((entry) => entry.uid === this.hovered);
        },

        // Call before every change to the cards
        rememberForUndo() {
            this.history.push({ hand: [...this.hand], field: [...this.field] });
            this.history = this.history.slice(-MAX_UNDO);
            // The result or card being hovered may disappear without a mouseleave event
            this.highlighted = [];
            this.hovered = null;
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
            const slot = this.slotFor(fusion.inputs);
            this.remove(fusion.inputs);
            this.field[slot] = createEntry(fusion.result);
        },

        // Where a card played from these inputs lands: the place of the field
        // monster among them, else the first free place, else the weakest monster's
        slotFor(inputs) {
            const uids = inputs.map((entry) => entry.uid);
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
            return slot;
        },

        // How two cards can be played together: { fusion } or { monster, equip },
        // or null. Two field monsters never combine, and a field monster goes first.
        combination(a, b) {
            if (this.isOnField(a) && this.isOnField(b)) {
                return null;
            }
            const inputs = this.isOnField(b) ? [b, a] : [a, b];
            const result = getFusionResult(inputs[0].card, inputs[1].card);
            if (result) {
                return { fusion: { inputs: inputs, result: result } };
            }
            if (equipsList[a.card.Id].includes(b.card.Id)) {
                return isMonster(a.card) ? { monster: a, equip: b } : { monster: b, equip: a };
            }
            return null;
        },

        // Plays two cards together, as if one was dropped onto the other
        combine(a, b) {
            const combination = this.combination(a, b);
            if (!combination) {
                return;
            }
            if (combination.fusion) {
                this.summon(combination.fusion);
                return;
            }
            // The equip is used up and the monster ends up on the field
            const { monster, equip } = combination;
            this.rememberForUndo();
            const slot = this.isOnField(monster) ? null : this.slotFor([monster]);
            this.remove(this.isOnField(monster) ? [equip] : [equip, monster]);
            if (slot !== null) {
                this.field[slot] = monster;
            }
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
        //
        // Dropping a card onto another card plays them together. So that the cards
        // in the hand stay put under the pointer, the hand can't be reordered.
        makeSortable(zone) {
            new Sortable(zone, {
                group: {
                    name: "shared",
                    put: (to) => to.el === this.$refs.hand || !this.field[this.slotOf(to.el)],
                },
                draggable: ".card",
                sort: zone !== this.$refs.hand,
                animation: 150,
                // Sortable's own dragging fires pointer events, which track the target
                forceFallback: true,
                // Over a card, a drop plays the cards together: don't make room there
                onMove: ({ related }, { clientX, clientY }) =>
                    !(related.dataset.uid && isInside(related, clientX, clientY)),
                onChoose: ({ item }) => this.stripDirectives(item),
                onStart: (event) => this.startDrag(event),
                onEnd: (event) => this.endDrag(event),
            });
        },

        // Sortable drags a copy of the card that follows the pointer. Alpine would
        // try to set up the copy's x-, : and @ attributes away from the card's list
        // and fail. Alpine has already set the card up and doesn't read them again,
        // so take them off before the copy is made, out of Alpine's sight.
        stripDirectives(card) {
            Alpine.mutateDom(() =>
                [card, ...card.querySelectorAll("*")].forEach((el) =>
                    [...el.attributes]
                        .filter(({ name }) => /^(x-|:|@)/.test(name))
                        .forEach(({ name }) => el.removeAttribute(name))
                )
            );
        },

        entryByUid(uid) {
            return this.hand.concat(this.fieldMonsters).find((entry) => entry.uid === uid) || null;
        },

        startDrag({ item }) {
            this.dragging = Number(item.dataset.uid);
            this.hovered = this.dragging;
            this.trackPointer = (event) => this.findDropTarget(event);
            document.addEventListener("pointermove", this.trackPointer);
        },

        // The card under the pointer, if the dragged card can be played onto it
        findDropTarget({ clientX, clientY }) {
            const under = document.elementFromPoint(clientX, clientY);
            const card = under && under.closest(".game-card");
            const uid = card ? Number(card.dataset.uid) : null;
            this.overCard = uid;
            const dragged = this.entryByUid(this.dragging);
            const target = uid !== this.dragging ? this.entryByUid(uid) : null;
            this.dropTarget = dragged && target && this.combination(dragged, target) ? uid : null;
        },

        endDrag(event) {
            document.removeEventListener("pointermove", this.trackPointer);
            const dragged = this.entryByUid(this.dragging);
            const target = this.entryByUid(this.dropTarget);
            const overOtherCard = this.overCard !== null && this.overCard !== this.dragging;
            this.dragging = null;
            this.dropTarget = null;
            this.overCard = null;
            this.hovered = null;
            if (dragged && target) {
                this.putBack(event);
                this.combine(dragged, target);
            } else if (overOtherCard) {
                // Dropped onto a card it can't be played with: nothing happens
                this.putBack(event);
            } else {
                this.moveCard(event);
            }
        },

        // Sortable has already moved the element, but Alpine has to be the one that
        // does that. Put the element back where it was.
        putBack({ item, from, oldDraggableIndex }) {
            item.remove();
            from.insertBefore(item, from.querySelectorAll(".card")[oldDraggableIndex] || null);
        },

        // Makes the move Sortable made, in the state
        moveCard(event) {
            const { from, to, oldDraggableIndex, newDraggableIndex } = event;
            this.putBack(event);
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
