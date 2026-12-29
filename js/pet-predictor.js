(() => {
    const form = document.getElementById("predictionForm");
    const search = document.getElementById("predictionPetSearch");
    const select = document.getElementById("predictionPet");
    const status = document.getElementById("predictionStatus");
    const result = document.getElementById("predictionResult");
    const retry = document.getElementById("predictionRetry");
    const submit = document.getElementById("predictionSubmit");
    const initialPreview = document.getElementById("predictionInitialPreview");
    const statLabels = { atk: "공격", def: "방어", agi: "순발", hp: "내구" };
    const number = new Intl.NumberFormat("ko-KR", { maximumFractionDigits: 2 });
    let selectedPet = null;
    let initialized = false;

    function element(tag, className, text) {
        const node = document.createElement(tag);
        if (className) node.className = className;
        if (text !== undefined) node.textContent = text;
        return node;
    }

    function createStatInputs(containerId, prefix, defaultValue) {
        const container = document.getElementById(containerId);
        for (const [key, labelText] of Object.entries(statLabels)) {
            const label = element("label", "", labelText);
            const input = document.createElement("input");
            input.id = prefix + key;
            input.type = "number";
            input.min = "0";
            input.step = "1";
            input.required = true;
            if (defaultValue !== undefined) input.defaultValue = String(defaultValue);
            label.append(input);
            container.append(label);
        }
    }

    function normalize(value) {
        return String(value ?? "").normalize("NFKC").replace(/[\s()（）·_-]/g, "").toLowerCase();
    }

    function resetResult() {
        result.replaceChildren(element("p", "prediction-empty", "페트와 현재 능력치를 입력하면 공개 1~3위 기록과 비교합니다."));
        status.textContent = "";
    }

    function restoreInitial() {
        for (const key of Object.keys(statLabels)) {
            const input = document.getElementById("prediction-initial-" + key);
            input.value = selectedPet?.init?.[key] ?? "";
        }
        updateInitialPreview();
    }

    function updateInitialPreview() {
        if (!selectedPet) {
            initialPreview.textContent = "페트를 선택하면 도감 초기치를 불러옵니다.";
            return;
        }
        const values = readStats("prediction-initial-");
        const custom = Object.keys(statLabels).some(key => values[key] !== selectedPet.init?.[key]);
        const text = Object.entries(statLabels).map(([key, label]) =>
            label + " " + (Number.isFinite(values[key]) ? values[key] : "—")
        ).join(" / ");
        initialPreview.textContent = (custom ? "직접 입력 초기치 · " : "도감 초기치 · ") + text;
    }

    function choosePet() {
        const nextPet = select.value === "" ? null : petData[Number(select.value)];
        if (nextPet === selectedPet) return;
        selectedPet = nextPet;
        restoreInitial();
        resetResult();
    }

    function filterPets() {
        const previousIndex = selectedPet ? petData.indexOf(selectedPet) : -1;
        const query = normalize(search.value);
        const matches = petData.map((pet, index) => ({ pet, index }))
            .filter(({ pet }) => normalize(pet.name).includes(query));
        select.replaceChildren(new Option(matches.length ? "페트 선택" : "일치하는 페트가 없습니다.", ""));
        for (const { pet, index } of matches) {
            select.append(new Option(pet.name + (pet.sub ? " · " + pet.sub : ""), String(index)));
        }
        if (matches.some(match => match.index === previousIndex)) select.value = String(previousIndex);
        else if (matches.length === 1) select.value = String(matches[0].index);
        choosePet();
    }

    function initialize() {
        showDataUpdatedAt("predictionUpdatedAt", petRankingData?.summary?.generatedAt);
        if (!catalogReady || !petData.length) {
            submit.disabled = true;
            status.textContent = "페트 데이터를 불러오는 중입니다. 잠시 후 다시 확인해 주세요.";
            retry.hidden = false;
            return;
        }
        submit.disabled = false;
        retry.hidden = true;
        if (!initialized) {
            filterPets();
            initialized = true;
        }
    }

    function readStats(prefix) {
        return Object.fromEntries(Object.keys(statLabels).map(key => {
            const value = document.getElementById(prefix + key).value.trim();
            return [key, value === "" ? NaN : Number(value)];
        }));
    }

    function metric(label, value) {
        const item = element("div", "prediction-metric");
        item.append(element("span", "", label), element("strong", "", value));
        return item;
    }

    function statText(stats) {
        return Object.entries(statLabels).map(([key, label]) => label + " " + number.format(stats[key])).join(" · ");
    }

    function render(analysis, level) {
        const heading = element("div", "prediction-result-heading");
        heading.append(element("h3", "", selectedPet.name + " · Lv." + level));
        if (selectedPet.sub) heading.append(element("p", "prediction-hint", selectedPet.sub));
        const metrics = element("div", "prediction-metrics");
        metrics.append(
            metric("공·방·순 평균 성장 합", analysis.totalGrowth.toFixed(3)),
            metric("보정 후 현재 전투력", number.format(analysis.currentPower)),
            metric("Lv.150 예상 전투력", number.format(analysis.projectedPower))
        );
        const rates = element("div", "prediction-rates");
        for (const [key, label] of Object.entries(statLabels)) {
            rates.append(metric(label + " 성장률", analysis.rates[key].toFixed(3)));
        }
        const forecast = element("p", "prediction-hint", "Lv.150 예상 · " + statText(analysis.projectedStats));
        const comparisons = element("div", "prediction-comparisons");
        comparisons.append(element("h3", "", "공개 1~3위 기록과 비교"));
        if (!analysis.comparisons.length) {
            comparisons.append(element("p", "prediction-hint", "이 페트의 비교 가능한 공개 랭킹 기록이 없습니다."));
        }
        for (const comparison of analysis.comparisons) {
            const record = comparison.record;
            const card = element("article", "prediction-comparison");
            card.append(element("h4", "", "원본 " + record.rank + "위 · " + record.nickname));
            card.append(element("p", "prediction-hint", "Lv." + record.level + (comparison.reverse ? "으로 내 펫 역산" : " 기준으로 내 펫 환산")));
            const values = element("div", "prediction-comparison-values");
            const signedGap = (comparison.gap > 0 ? "+" : "") + number.format(comparison.gap);
            values.append(
                metric("내 펫 환산 전투력", number.format(comparison.projectedPower)),
                metric("원본 전투력", number.format(comparison.recordPower)),
                metric("전투력 차이", signedGap)
            );
            const classification = comparison.gap > 0 ? "기록보다 높음" : comparison.gap < 0 ? "기록보다 낮음" : "동률";
            card.append(values, element("p", "prediction-verdict " + getDiffClass(comparison.gap), classification));
            card.append(element("p", "prediction-hint", "내 펫 환산 능력치 · " + statText(comparison.projectedStats)));
            comparisons.append(card);
        }
        const source = document.createElement("a");
        source.className = "source-link";
        source.href = selectedPet.source;
        source.target = "_blank";
        source.rel = "noopener noreferrer";
        source.textContent = "페트 원본과 랭킹 보기";
        result.replaceChildren(heading, metrics, rates, forecast, comparisons, source);
    }

    form.addEventListener("submit", event => {
        event.preventDefault();
        if (!selectedPet) {
            status.textContent = "검색 결과에서 비교할 페트를 선택해 주세요.";
            select.focus();
            return;
        }
        try {
            const level = Number(document.getElementById("predictionLevel").value);
            const key = getPetSourceKey(selectedPet.source);
            const rankingPet = getRankingPetsArray().find(pet => key && getPetSourceKey(pet.source) === key)
                || getRankingPetsArray().find(pet => getPetBaseForRanking(pet) === selectedPet);
            const analysis = PetPrediction.analyze({
                level,
                stats: readStats("prediction-stat-"),
                initial: readStats("prediction-initial-"),
                bonuses: readStats("prediction-bonus-")
            }, rankingPet?.rankings || []);
            render(analysis, level);
            status.textContent = "현재까지의 평균 성장률을 유지한다고 가정한 비교 결과입니다.";
        } catch (error) {
            result.replaceChildren();
            status.textContent = error.message;
        }
    });

    createStatInputs("predictionCurrentInputs", "prediction-stat-");
    createStatInputs("predictionInitialInputs", "prediction-initial-");
    createStatInputs("predictionBonusInputs", "prediction-bonus-", 0);
    search.addEventListener("input", filterPets);
    select.addEventListener("change", choosePet);
    document.getElementById("predictionInitialInputs").addEventListener("input", updateInitialPreview);
    document.getElementById("predictionRestoreInitial").addEventListener("click", restoreInitial);
    document.getElementById("predictionClear").addEventListener("click", () => {
        form.reset();
        selectedPet = null;
        restoreInitial();
        filterPets();
        resetResult();
    });
    retry.addEventListener("click", initialize);
    document.addEventListener("catalog:ready", initialize);
    document.addEventListener("prediction:open", initialize);
    initialize();
})();
