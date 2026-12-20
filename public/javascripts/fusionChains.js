// A full hand plus one monster on the field
const MAX_CHAIN_CARDS = 6;

// Finds fusions of three or more cards, played one after the other:
// A + B makes C, then C + D makes E. As in the game, a monster on the field can
// only start a chain: the hand cards are fused onto it in the order picked, so
// it fuses with the first of them. Two field monsters never fuse.
//
// Returns { inputs, steps, result } objects, strongest result first. inputs are
// the entries in the order to play them and steps are the cards made on the way,
// ending with the result. Only lists chains worth playing: the result is stronger
// than everything that went into it, and no single fusion makes the same card.
function findChains(hand, field) {
    const entries = hand
        .map((entry) => ({ entry: entry, onField: false }))
        .concat(field.map((entry) => ({ entry: entry, onField: true })));
    const attack = (card) => (isMonster(card) ? card.Attack : 0);

    const seen = new Set();
    const best = new Map(); // Result ID to its shortest chain

    // Adds entry number `index` to the chain, if it fuses and leads somewhere new
    function extend(chain, index) {
        const { entry, onField } = entries[index];
        if (chain.used.includes(index) || onField) {
            return null;
        }
        const result = getFusionResult(chain.result, entry.card);
        if (!result) {
            return null;
        }
        const used = chain.used.concat(index);
        // Copies of a card in the same zone are interchangeable
        const cardKeys = used.map((i) => entries[i].entry.card.Id + (entries[i].onField ? "f" : "h"));
        const key = cardKeys.sort().join() + ">" + result.Id;
        if (seen.has(key)) {
            return null;
        }
        seen.add(key);
        return {
            used: used,
            steps: chain.steps.concat(result),
            result: result,
        };
    }

    let chains = entries.map(({ entry }, index) => ({
        used: [index],
        steps: [],
        result: entry.card,
    }));

    for (let size = 2; size <= MAX_CHAIN_CARDS && chains.length > 0; size++) {
        chains = chains.flatMap((chain) => entries.map((_, index) => extend(chain, index)).filter(Boolean));
        chains.forEach((chain) => {
            if (!best.has(chain.result.Id)) {
                best.set(chain.result.Id, chain);
            }
        });
    }

    return [...best.values()]
        .filter((chain) => chain.used.length > 2)
        .map((chain) => ({
            inputs: chain.used.map((index) => entries[index].entry),
            steps: chain.steps,
            result: chain.result,
        }))
        .filter(({ inputs, steps, result }) =>
            inputs
                .map((entry) => entry.card)
                .concat(steps.slice(0, -1))
                .every((card) => attack(card) < attack(result))
        )
        .sort((a, b) => b.result.Attack - a.result.Attack);
}
