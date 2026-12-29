const assert = require("node:assert/strict");
const test = require("node:test");
const { analyze, combatPower } = require("../js/pet-predictor-math");

const example = {
    level: 10,
    initial: { atk: 10, def: 8, agi: 5, hp: 50 },
    stats: { atk: 28, def: 17, agi: 14, hp: 140 }
};

test("growth and power agree with hand calculations at each record's level", () => {
    const record = { rank: 2, level: 20, atk: 48, def: 27, agi: 24, hp: 240 };
    const result = analyze(example, [record]);
    assert.deepEqual(result.rates, { atk: 2, def: 1, agi: 1, hp: 10 });
    assert.equal(result.totalGrowth, 4);
    assert.equal(result.currentPower, 94);
    assert.equal(result.comparisons[0].projectedPower, 159);
    assert.equal(result.comparisons[0].gap, 0);
    assert.equal(result.comparisons[0].record.rank, 2);
    assert.deepEqual(result.projectedStats, { atk: 308, def: 157, agi: 154, hp: 1540 });
});

test("only explicitly entered bonuses are removed, including an independent HP bonus", () => {
    const result = analyze({
        ...example,
        stats: { atk: 31, def: 20, agi: 17, hp: 150 },
        bonuses: { atk: 3, def: 3, agi: 3, hp: 10 }
    });
    assert.deepEqual(result.rates, analyze(example).rates);
    assert.equal(result.currentPower, 94);
});

test("integer projection restores the current level at a floating-point floor boundary", () => {
    const input = { level: 8, initial: { atk: 1, def: 1, agi: 1, hp: 1 }, stats: { atk: 62, def: 62, agi: 62, hp: 62 } };
    const result = analyze(input, [{ ...input.stats, rank: 1, level: 8 }]);
    assert.deepEqual(result.comparisons[0].projectedStats, input.stats);
    assert.equal(result.comparisons[0].gap, 0);
});

test("projection floors each final stat without rounding intermediate growth", () => {
    const result = analyze({ level: 4, initial: { atk: 1, def: 1, agi: 1, hp: 1 }, stats: { atk: 3, def: 3, agi: 3, hp: 3 } }, [
        { rank: 1, level: 2, atk: 1, def: 1, agi: 1, hp: 1 }
    ]);
    assert.deepEqual(result.comparisons[0].projectedStats, { atk: 1, def: 1, agi: 1, hp: 1 });
    assert.equal(result.comparisons[0].reverse, true);
});

test("missing records still allow growth calculation and ties are exact", () => {
    assert.deepEqual(analyze(example).comparisons, []);
    assert.equal(analyze(example, [{ ...example.stats, rank: 1, level: example.level }]).comparisons[0].gap, 0);
});

test("invalid and incomplete input cannot produce a forecast", () => {
    for (const level of [1, 0, 151, 2.5, "", "  ", null, NaN]) {
        assert.throws(() => analyze({ ...example, level }));
    }
    assert.throws(() => analyze({ ...example, initial: {} }));
    assert.throws(() => analyze({ ...example, stats: { ...example.stats, atk: "" } }));
    assert.throws(() => analyze({ ...example, bonuses: { atk: 100 } }));
    assert.throws(() => analyze({ ...example, stats: { ...example.stats, atk: -1 } }));
});

test("current dataset restores every valid pet to its own level", () => {
    const pets = require("../data/pets.json");
    const rankings = require("../data/pet_rankings.json");
    function sourceId(source) { return new URL(source).searchParams.get("wr_id"); }
    let checked = 0;
    for (const pet of rankings.pets) {
        const base = pets.find(base => sourceId(base.source) === sourceId(pet.source));
        assert(base, pet.petName);
        for (const row of pet.rankings) {
            if (row.level < 2) continue;
            const stats = { atk: row.atk, def: row.def, agi: row.agi, hp: row.hp };
            const result = analyze({ level: row.level, initial: base.init, stats }, [row]);
            assert.deepEqual(result.comparisons[0].projectedStats, stats);
            assert.equal(result.comparisons[0].gap, 0);
            assert.equal(result.currentPower, combatPower(row));
            checked++;
        }
    }
    assert(checked > 1000);
});
