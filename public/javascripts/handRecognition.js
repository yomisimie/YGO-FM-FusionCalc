// Finds the five hand cards in a picture of the game and recognises them by
// their artwork. Works on ImageData-like objects ({ data, width, height }) and
// needs data/fingerprints.js.

// Where things are on the duel screen, measured on a 1280 pixel wide game picture
const HAND = {
    slots: 5,
    spacing: 240,
    frame: { left: 66, top: 495, right: 255, bottom: 680 },
    art: { left: 84, top: 510, right: 240, bottom: 612 },
    raised: 12, // How much higher a selected card is
};
// The hand shows a part of a card's artwork. Where that part is and how big it is
// differs per card, but it always has about the same shape (width / height).
const PART_SHAPE = 1.28;
const SMALLEST_PART = 0.42; // Of the artwork's width
const SHORTLIST = 40;

// How tall the game picture can be drawn, compared to the one HAND was measured on.
// At its normal 4:3 shape this is about 1.28.
const MIN_STRETCH = 0.65;
const MAX_STRETCH = 1.5;

const SURE_SCORE = 0.8;
const SURE_LEAD = 0.1; // Over the next best card
const MIN_SCORE = 0.6; // Below this it is probably not a card at all

let fingerprints = null;

// Unpacks the fingerprints and lists all the parts of them to compare with
function getFingerprints() {
    if (fingerprints) {
        return fingerprints;
    }
    const { cols, rows, data } = cardFingerprints;
    const packed = atob(data);
    const values = new Float32Array(packed.length * 2);
    for (let i = 0; i < packed.length; i++) {
        const byte = packed.charCodeAt(i);
        values[2 * i] = byte >> 4;
        values[2 * i + 1] = byte & 15;
    }
    const cardSize = cols * rows * 3;
    const count = values.length / cardSize;

    // Running totals per colour, to get the total of any part with four lookups
    const totalsSize = (cols + 1) * (rows + 1) * 3;
    const sums = new Float32Array(count * totalsSize);
    const squares = new Float32Array(count * totalsSize);
    for (let card = 0; card < count; card++) {
        for (let row = 0; row < rows; row++) {
            for (let col = 0; col < cols; col++) {
                for (let channel = 0; channel < 3; channel++) {
                    const value = values[card * cardSize + (row * cols + col) * 3 + channel];
                    const above = card * totalsSize + (row * (cols + 1) + col + 1) * 3 + channel;
                    const at = above + (cols + 1) * 3;
                    sums[at] = value + sums[at - 3] + sums[above] - sums[above - 3];
                    squares[at] = value * value + squares[at - 3] + squares[above] - squares[above - 3];
                }
            }
        }
    }

    const parts = [];
    for (let width = Math.ceil(cols * SMALLEST_PART); width <= cols; width++) {
        const height = Math.min(Math.round(((width / cols) * rows) / PART_SHAPE), rows);
        for (let top = 0; top + height <= rows; top++) {
            for (let left = 0; left + width <= cols; left++) {
                // Enough to see which cards could match
                const rough = (cols - width) % 2 === 0 && top % 2 === 0 && left % 2 === 0;
                parts.push({ left, top, width, height, rough });
            }
        }
    }
    const roughParts = parts.filter((part) => part.rough);
    fingerprints = { cols, rows, values, cardSize, count, totalsSize, sums, squares, parts, roughParts };
    return fingerprints;
}

// Shrinks part of a picture to cols x rows by averaging. The result has a mean of
// 0 per colour and a length of 1, or is null if the area is one flat colour.
function sampleArt(image, area, cols, rows) {
    const sample = new Float32Array(cols * rows * 3);
    const stepX = (area.right - area.left) / cols;
    const stepY = (area.bottom - area.top) / rows;
    const clamp = (value, max) => Math.min(Math.max(Math.round(value), 0), max);
    for (let row = 0; row < rows; row++) {
        const y0 = clamp(area.top + row * stepY, image.height - 1);
        const y1 = Math.max(clamp(area.top + (row + 1) * stepY, image.height), y0 + 1);
        for (let col = 0; col < cols; col++) {
            const x0 = clamp(area.left + col * stepX, image.width - 1);
            const x1 = Math.max(clamp(area.left + (col + 1) * stepX, image.width), x0 + 1);
            const at = (row * cols + col) * 3;
            for (let y = y0; y < y1; y++) {
                for (let x = x0; x < x1; x++) {
                    const pixel = (y * image.width + x) * 4;
                    sample[at] += image.data[pixel];
                    sample[at + 1] += image.data[pixel + 1];
                    sample[at + 2] += image.data[pixel + 2];
                }
            }
            const pixels = (y1 - y0) * (x1 - x0);
            sample[at] /= pixels;
            sample[at + 1] /= pixels;
            sample[at + 2] /= pixels;
        }
    }
    for (let channel = 0; channel < 3; channel++) {
        let sum = 0;
        for (let i = channel; i < sample.length; i += 3) sum += sample[i];
        const mean = (sum * 3) / sample.length;
        for (let i = channel; i < sample.length; i += 3) sample[i] -= mean;
    }
    const length = Math.hypot(...sample);
    return length / Math.sqrt(sample.length) < 2 ? null : sample.map((value) => value / length);
}

// Samples an area of a picture at the size of each part, when first asked for
function createSampler(image, area) {
    const samples = new Map();
    return ({ width, height }) => {
        if (!samples.has(width)) {
            samples.set(width, sampleArt(image, area, width, height));
        }
        return samples.get(width);
    };
}

// How well a sampled picture matches the best of the given parts of a card, where
// 1 is perfect
function scoreCard(getSample, card, parts) {
    const { cols, values, cardSize, totalsSize, sums, squares } = getFingerprints();
    const totalsRow = (cols + 1) * 3;
    let best = 0;
    for (const part of parts) {
        const sample = getSample(part);
        if (!sample) {
            return 0;
        }
        const { left, top, width, height } = part;
        const topLeft = card * totalsSize + top * totalsRow + left * 3;
        const bottomLeft = topLeft + height * totalsRow;
        let spread = 0;
        for (let channel = 0; channel < 3; channel++) {
            const a = topLeft + channel;
            const b = bottomLeft + channel;
            const sum = sums[b + width * 3] - sums[b] - sums[a + width * 3] + sums[a];
            const square = squares[b + width * 3] - squares[b] - squares[a + width * 3] + squares[a];
            spread += square - (sum * sum) / (width * height);
        }
        // Less than this is a nearly flat part, where a match means nothing
        if (spread < width * height) {
            continue;
        }
        let dot = 0;
        let at = 0;
        for (let row = 0; row < height; row++) {
            const start = card * cardSize + ((top + row) * cols + left) * 3;
            for (let i = 0; i < width * 3; i++) {
                dot += sample[at++] * values[start + i];
            }
        }
        best = Math.max(best, dot / Math.sqrt(spread));
    }
    return best;
}

// Returns a rough score for every card
function roughScores(getSample) {
    const { count, roughParts } = getFingerprints();
    return Array.from({ length: count }, (_, card) => scoreCard(getSample, card, roughParts));
}

// Returns { cardId, score, sure } for the card that part of a picture looks like
// most, or null if it doesn't look like any card
function recogniseArt(image, area) {
    const getSample = createSampler(image, area);
    const { parts } = getFingerprints();
    const [best, second] = roughScores(getSample)
        .map((score, card) => ({ score, card }))
        .sort((a, b) => b.score - a.score)
        .slice(0, SHORTLIST)
        .map(({ card }) => ({ card, score: scoreCard(getSample, card, parts) }))
        .sort((a, b) => b.score - a.score);
    if (best.score < MIN_SCORE) {
        return null;
    }
    const sure = best.score >= SURE_SCORE && best.score - second.score >= SURE_LEAD;
    return { cardId: best.card + 1, score: best.score, sure: sure };
}

// A layout says where the game picture is: x = left + scaleX * (x in HAND)
function slotArea(layout, slot, box) {
    const shift = slot * HAND.spacing;
    return {
        left: layout.left + (box.left + shift) * layout.scaleX,
        right: layout.left + (box.right + shift) * layout.scaleX,
        top: layout.top + box.top * layout.scaleY,
        bottom: layout.top + box.bottom * layout.scaleY,
    };
}

function recogniseHand(image, layout) {
    return Array.from({ length: HAND.slots }, (_, slot) => {
        const area = slotArea(layout, slot, HAND.art);
        const match = recogniseArt(image, area);
        if (match && match.sure) {
            return { area, match };
        }
        const shift = HAND.raised * layout.scaleY;
        const raisedArea = { ...area, top: area.top - shift, bottom: area.bottom - shift };
        const raisedMatch = recogniseArt(image, raisedArea);
        const isRaised = raisedMatch && (!match || raisedMatch.score > match.score);
        return isRaised ? { area: raisedArea, match: raisedMatch } : { area, match };
    });
}

// Running totals of the brightness steps between neighbouring pixels: `across`
// totals the steps left to right down each column, `down` totals the steps top to
// bottom along each row. A card edge shows up as a long line of big steps.
// `reach` makes edges that many pixels thicker, so a rough search can't miss them.
function edgeTotals(image, width, reach = 0) {
    const scale = width / image.width;
    const height = Math.round(image.height * scale);
    const grey = new Float32Array(width * height);
    for (let y = 0; y < height; y++) {
        const y0 = Math.floor(y / scale);
        const y1 = Math.min(Math.max(Math.floor((y + 1) / scale), y0 + 1), image.height);
        for (let x = 0; x < width; x++) {
            const x0 = Math.floor(x / scale);
            const x1 = Math.min(Math.max(Math.floor((x + 1) / scale), x0 + 1), image.width);
            let sum = 0;
            for (let py = y0; py < y1; py++) {
                for (let px = x0; px < x1; px++) {
                    const at = (py * image.width + px) * 4;
                    sum += image.data[at] + image.data[at + 1] + image.data[at + 2];
                }
            }
            grey[y * width + x] = sum / ((y1 - y0) * (x1 - x0) * 3);
        }
    }
    const limit = 60; // So that one very bright line can't outweigh all others
    const stepX = new Float32Array(width * height);
    const stepY = new Float32Array(width * height);
    for (let y = 1; y < height - 1; y++) {
        for (let x = 1; x < width - 1; x++) {
            const at = y * width + x;
            stepX[at] = Math.min(Math.abs(grey[at + 1] - grey[at - 1]), limit);
            stepY[at] = Math.min(Math.abs(grey[at + width] - grey[at - width]), limit);
        }
    }
    const across = new Float32Array(width * (height + 1));
    const down = new Float32Array((width + 1) * height);
    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            const at = y * width + x;
            let mostX = stepX[at];
            let mostY = stepY[at];
            for (let d = 1; d <= reach; d++) {
                mostX = Math.max(mostX, x >= d ? stepX[at - d] : 0, x + d < width ? stepX[at + d] : 0);
                mostY = Math.max(mostY, stepY[at - d * width] || 0, stepY[at + d * width] || 0);
            }
            across[at + width] = across[at] + mostX;
            down[y * (width + 1) + x + 1] = down[y * (width + 1) + x] + mostY;
        }
    }
    return { across, down, width, height, scale };
}

// How much the picture looks like it has hand cards at this layout, going only by
// the straight edges of the cards and their artwork
function edgeScore({ across, down, width, height }, layout) {
    const { frame, art } = HAND;
    const top = Math.round(layout.top + frame.top * layout.scaleY);
    const bottom = Math.round(layout.top + frame.bottom * layout.scaleY);
    const artTop = Math.round(layout.top + art.top * layout.scaleY);
    const artBottom = Math.round(layout.top + art.bottom * layout.scaleY);
    const firstLeft = Math.round(layout.left + frame.left * layout.scaleX);
    const lastRight = Math.round(
        layout.left + (frame.right + HAND.spacing * (HAND.slots - 1)) * layout.scaleX
    );
    if (firstLeft < 1 || lastRight >= width - 1 || top < 1 || bottom >= height - 1) {
        return -1;
    }
    const column = (x, y0, y1) => (across[y1 * width + x] - across[y0 * width + x]) / (y1 - y0);
    const line = (y, x0, x1) => (down[y * (width + 1) + x1] - down[y * (width + 1) + x0]) / (x1 - x0);

    let score = 0;
    for (let slot = 0; slot < HAND.slots; slot++) {
        const left = layout.left + slot * HAND.spacing * layout.scaleX;
        const frameLeft = Math.round(left + frame.left * layout.scaleX);
        const frameRight = Math.round(left + frame.right * layout.scaleX);
        const artLeft = Math.round(left + art.left * layout.scaleX);
        const artRight = Math.round(left + art.right * layout.scaleX);
        score += column(frameLeft, top, bottom) + column(frameRight, top, bottom);
        score += column(artLeft, artTop, artBottom) + column(artRight, artTop, artBottom);
        score += line(top, frameLeft, frameRight) + line(bottom, frameLeft, frameRight);
        score += line(artTop, artLeft, artRight) + line(artBottom, artLeft, artRight);
    }
    return score;
}

// Roughly finds layouts that could be the hand, most promising first. Goes through
// the picture in horizontal strips as high as a card. In each strip it looks for
// the card edges, which repeat at equal distances, and then scores the best fit.
function findCandidates(edges) {
    const { across, width, height } = edges;
    const { frame, art, slots, spacing } = HAND;
    const columns = Array.from({ length: slots }, (_, slot) =>
        [frame.left, art.left, art.right, frame.right].map((x) => x + slot * spacing)
    ).flat();
    const first = columns[0];
    const last = columns[columns.length - 1];
    const frameHeight = frame.bottom - frame.top;
    const strip = new Float32Array(width);
    const candidates = [];

    // The game fills at least half of the picture's width and may slightly overfill it
    const minScale = (width * 0.5) / 1280;
    const maxScale = (width * 1.08) / 1280;
    for (
        let cardHeight = frameHeight * minScale * MIN_STRETCH;
        cardHeight < height / 2;
        cardHeight *= 1.05
    ) {
        const scaleY = cardHeight / frameHeight;
        for (let top = 1; top + cardHeight < height - 1; top += 2) {
            const bottom = Math.round(top + cardHeight);
            for (let x = 0; x < width; x++) {
                strip[x] = across[bottom * width + x] - across[top * width + x];
            }
            let best = -1;
            let bestLeft = 0;
            let bestScale = 0;
            // Emulators stretch the game to different shapes
            const widest = Math.min(maxScale, scaleY / MIN_STRETCH, (width - 3) / (last - first));
            for (
                let scaleX = Math.max(minScale, scaleY / MAX_STRETCH);
                scaleX <= widest;
                scaleX += 2 / 1280
            ) {
                for (let x = 1; x + (last - first) * scaleX < width - 1; x += 2) {
                    let score = 0;
                    for (let i = 0; i < columns.length; i++) {
                        score += strip[Math.round(x + (columns[i] - first) * scaleX)];
                    }
                    if (score > best) {
                        best = score;
                        bestLeft = x - first * scaleX;
                        bestScale = scaleX;
                    }
                }
            }
            if (best > 0) {
                const layout = { left: bestLeft, top: top - frame.top * scaleY, scaleX: bestScale, scaleY };
                candidates.push({ layout, score: edgeScore(edges, layout) });
            }
        }
    }
    return candidates.sort((a, b) => b.score - a.score);
}

// Returns the layout of the hand, or null if there is no hand in the picture
function findHand(image) {
    const coarse = edgeTotals(image, 400, 1);
    const { width } = coarse;
    const candidates = findCandidates(coarse);

    // Take a quick look at the cards in the most promising ones
    const tried = [];
    for (const { layout } of candidates) {
        const isKnown = tried.some(
            ({ rough }) =>
                Math.abs(rough.left - layout.left) < 4 &&
                Math.abs(rough.top + 590 * rough.scaleY - layout.top - 590 * layout.scaleY) < 4 &&
                Math.abs(rough.scaleX / layout.scaleX - 1) < 0.03 &&
                Math.abs(rough.scaleY / layout.scaleY - 1) < 0.08
        );
        if (isKnown) {
            continue;
        }
        const inImage = scaleLayout(layout, 1 / coarse.scale);
        const quickScore = (slot) =>
            Math.max(...roughScores(createSampler(image, slotArea(inImage, slot, HAND.art))));
        // Two cards are enough, because some may have been played already
        const [, second, best] = [1, 2, 3].map(quickScore).sort((a, b) => a - b);
        const score = best + second;
        tried.push({ rough: layout, layout: inImage, score: score });
        if (tried.length === 8 || score >= 2 * SURE_SCORE) {
            break;
        }
    }

    // Place the best ones more precisely and look closely
    const fine = edgeTotals(image, Math.min(image.width, 1280));
    tried.sort((a, b) => b.score - a.score);
    let found = null;
    for (const { layout } of tried.slice(0, 2)) {
        const onEdges = refineLayout(
            (next) => edgeScore(fine, next),
            scaleLayout(layout, fine.scale),
            [2, 1]
        );
        for (const option of [layout, scaleLayout(onEdges, 1 / fine.scale)]) {
            const matches = recogniseHand(image, option).map(({ match }) => match);
            const sure = matches.filter((match) => match && match.sure).length;
            const score = matches.reduce((sum, match) => sum + (match ? match.score : 0), 0);
            if (sure >= 2 && (!found || score > found.score)) {
                found = { layout: option, score };
            }
        }
        if (found) {
            return found.layout;
        }
    }
    return null;
}

function scaleLayout(layout, scale) {
    return {
        left: layout.left * scale,
        top: layout.top * scale,
        scaleX: layout.scaleX * scale,
        scaleY: layout.scaleY * scale,
    };
}

// Moves the sides of the hand by the given steps for as long as the score improves
function refineLayout(getScore, start, steps) {
    const left = HAND.frame.left;
    const right = HAND.frame.right + HAND.spacing * (HAND.slots - 1);
    const { top, bottom } = HAND.frame;
    const toLayout = ([x0, x1, y0, y1]) => {
        const scaleX = (x1 - x0) / (right - left);
        const scaleY = (y1 - y0) / (bottom - top);
        return { left: x0 - left * scaleX, top: y0 - top * scaleY, scaleX, scaleY };
    };
    let sides = [
        start.left + left * start.scaleX,
        start.left + right * start.scaleX,
        start.top + top * start.scaleY,
        start.top + bottom * start.scaleY,
    ];
    let score = getScore(toLayout(sides));
    for (const step of steps) {
        for (let improved = true; improved;) {
            improved = false;
            const moves = [-step, 0, step];
            for (const pair of [0, 2]) {
                let best = sides;
                for (const first of moves) {
                    for (const second of moves) {
                        const next = [...sides];
                        next[pair] += first;
                        next[pair + 1] += second;
                        const nextScore = getScore(toLayout(next));
                        if (nextScore > score + 1e-6) {
                            score = nextScore;
                            best = next;
                            improved = true;
                        }
                    }
                }
                sides = best;
            }
        }
    }
    return toLayout(sides);
}
