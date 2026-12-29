const PetPrediction = (() => {
    const statLabels = { atk: "공격", def: "방어", agi: "순발", hp: "내구" };
    const statKeys = Object.keys(statLabels);

    function integer(value, label, minimum, maximum = Number.MAX_SAFE_INTEGER) {
        const number = Number(value);
        if ((typeof value === "string" && !value.trim()) || value === null || value === undefined || typeof value === "boolean" ||
            !Number.isSafeInteger(number) || number < minimum || number > maximum) {
            throw new Error(`${label} 값을 확인해 주세요.`);
        }
        return number;
    }

    function combatPower(stats) {
        const atk = Number(stats.atk || 0);
        const def = Number(stats.def || 0);
        const agi = Number(stats.agi || 0);
        const hp = Number(stats.hp || 0);
        return Math.round((atk + def + agi + hp / 4) * 100) / 100;
    }

    function projectStats(initial, current, currentLevel, targetLevel) {
        const result = {};
        for (const key of statKeys) {
            // Keep the numerator integral so projecting to the current level
            // restores the input exactly, without floating-point floor errors.
            const numerator = initial[key] * (currentLevel - 1) +
                (current[key] - initial[key]) * (targetLevel - 1);
            if (!Number.isSafeInteger(numerator)) {
                throw new Error("능력치가 계산 가능한 범위를 벗어났습니다.");
            }
            result[key] = Math.floor(numerator / (currentLevel - 1));
        }
        return result;
    }

    function validRecord(row) {
        return Number.isInteger(row.rank) && row.rank >= 1 && row.rank <= 3 &&
            Number.isInteger(row.level) && row.level >= 1 && row.level <= 150 &&
            statKeys.every(key => Number.isSafeInteger(row[key]) && row[key] >= 0);
    }

    function analyze(input, rows = []) {
        const level = integer(input.level, "현재 레벨(2~150)", 2, 150);
        const initial = {};
        const adjustedStats = {};
        const rates = {};

        for (const key of statKeys) {
            const label = statLabels[key];
            initial[key] = integer(input.initial?.[key], `${label} 초기치`, 0);
            const current = integer(input.stats?.[key], `현재 ${label}`, 0);
            const bonus = integer(input.bonuses?.[key] ?? 0, `${label} 포함 보너스`, 0);
            adjustedStats[key] = current - bonus;
            if (adjustedStats[key] < initial[key]) {
                throw new Error(`보정 후 ${label} 능력치가 초기치보다 작습니다. 초기치와 보너스를 확인해 주세요.`);
            }
            rates[key] = (adjustedStats[key] - initial[key]) / (level - 1);
        }

        const projectedStats = projectStats(initial, adjustedStats, level, 150);
        const comparisons = rows.filter(validRecord).sort((a, b) => a.rank - b.rank).map(record => {
            const stats = projectStats(initial, adjustedStats, level, record.level);
            const projectedPower = combatPower(stats);
            const recordPower = combatPower(record);
            return {
                record,
                projectedStats: stats,
                projectedPower,
                recordPower,
                gap: projectedPower - recordPower,
                reverse: record.level < level
            };
        });

        return {
            rates,
            totalGrowth: rates.atk + rates.def + rates.agi,
            adjustedStats,
            currentPower: combatPower(adjustedStats),
            projectedStats,
            projectedPower: combatPower(projectedStats),
            comparisons
        };
    }

    return { analyze, combatPower };
})();

if (typeof module !== "undefined" && module.exports) {
    module.exports = PetPrediction;
}
