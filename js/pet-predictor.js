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
    let pendingPhotoInitial = null;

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
        if (selectedPet && pendingPhotoInitial && (!pendingPhotoInitial.name || normalize(selectedPet.name) === pendingPhotoInitial.name)) {
            for (const key of Object.keys(statLabels)) document.getElementById("prediction-initial-" + key).value = pendingPhotoInitial.values[key];
            pendingPhotoInitial = null;
            updateInitialPreview();
        }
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
    createStatInputs("predictionPhotoStats", "prediction-photo-stat-");
    createStatInputs("predictionPhotoInitialStats", "prediction-photo-initial-");
    for (const input of document.querySelectorAll("#predictionPhotoReview input")) input.required = false;

    const photoFile = document.getElementById("predictionPhotoFile");
    const photoCanvas = document.getElementById("predictionPhotoCanvas");
    const photoStatus = document.getElementById("predictionPhotoStatus");
    const photoReview = document.getElementById("predictionPhotoReview");
    const photoRead = document.getElementById("predictionPhotoRead");
    const photoCancel = document.getElementById("predictionPhotoCancel");
    let photoImage = null, photoRegion = null, photoStart = null, photoController = null, photoGeneration = 0;

    function paintPhoto() {
        if (!photoImage) return;
        photoCanvas.width = photoImage.width;
        photoCanvas.height = photoImage.height;
        const context = photoCanvas.getContext("2d");
        context.drawImage(photoImage, 0, 0);
        if (photoRegion) {
            context.fillStyle = "rgba(20, 45, 32, .35)";
            context.fillRect(0, 0, photoCanvas.width, photoCanvas.height);
            const { x, y, w, h } = photoRegion;
            context.drawImage(photoImage, x, y, w, h, x, y, w, h);
            context.strokeStyle = "#73edb5";
            context.lineWidth = Math.max(2, photoCanvas.width / 200);
            context.strokeRect(x, y, w, h);
        }
    }

    function photoPoint(event) {
        const bounds = photoCanvas.getBoundingClientRect();
        return { x: Math.max(0, Math.min(photoCanvas.width, (event.clientX - bounds.left) / bounds.width * photoCanvas.width)),
            y: Math.max(0, Math.min(photoCanvas.height, (event.clientY - bounds.top) / bounds.height * photoCanvas.height)) };
    }
    photoCanvas.addEventListener("pointerdown", event => {
        if (photoController || !photoImage) return;
        photoStart = photoPoint(event);
        photoCanvas.setPointerCapture(event.pointerId);
    });
    photoCanvas.addEventListener("pointermove", event => {
        if (!photoStart) return;
        const end = photoPoint(event);
        photoRegion = { x: Math.min(photoStart.x, end.x), y: Math.min(photoStart.y, end.y),
            w: Math.abs(end.x - photoStart.x), h: Math.abs(end.y - photoStart.y) };
        paintPhoto();
    });
    function finishRegion() {
        if (!photoStart) return;
        photoStart = null;
        if (!photoRegion || photoRegion.w < 40 || photoRegion.h < 40) photoRegion = null;
        paintPhoto();
        photoStatus.textContent = photoRegion ? "선택한 영역을 읽으려면 사진 읽기를 누르세요." : "전체 사진을 읽습니다.";
    }
    photoCanvas.addEventListener("pointerup", finishRegion);
    photoCanvas.addEventListener("pointercancel", finishRegion);
    document.getElementById("predictionPhotoWhole").addEventListener("click", () => { photoRegion = null; paintPhoto(); });

    function setPhotoBusy(busy) {
        photoRead.disabled = busy;
        photoCancel.hidden = !busy;
        document.getElementById("predictionPhotoWhole").disabled = busy;
        document.getElementById("predictionPhotoPreview").setAttribute("aria-busy", String(busy));
    }
    function showPhotoReview(data) {
        const matchedName = catalogReady ? PetPhotoReader.matchName(data.name, petData) : null;
        document.getElementById("predictionPhotoName").value = matchedName || "";
        document.getElementById("predictionPhotoLevel").value = data.level ?? "";
        for (const key of Object.keys(statLabels)) {
            document.getElementById("prediction-photo-stat-" + key).value = data.stats[key] ?? "";
            document.getElementById("prediction-photo-initial-" + key).value = data.initial?.[key] ?? "";
        }
        document.getElementById("predictionPhotoInitialReview").hidden = !data.initial;
        document.getElementById("predictionPhotoUseInitial").checked = !!data.initial;
        document.getElementById("predictionPhotoInitialNote").textContent = data.tableKind === "initial"
            ? "아래 표에서 Lv.1 초기치를 읽었습니다. 함께 적용할 수 있습니다."
            : data.tableKind === "current" ? "아래 표도 현재 능력치입니다. Lv.1 초기치는 도감 값을 사용합니다."
            : "Lv.1 초기치는 도감 값을 사용합니다. 알고 있는 실제 초기치는 아래에서 조정할 수 있습니다.";
        const warnings = [...data.warnings];
        if (!matchedName) warnings.unshift("사진의 이름으로 페트를 확인할 수 없어 이름은 비워 뒀습니다. 실제 페트 이름을 직접 입력하거나 아래에서 선택해 주세요.");
        document.getElementById("predictionPhotoWarnings").textContent = warnings.join("\n")
            .replace(/\bhp\b/g, "내구").replace(/\batk\b/g, "공격").replace(/\bdef\b/g, "방어").replace(/\bagi\b/g, "순발");
        photoReview.hidden = false;
    }
    async function readPhoto() {
        if (!photoImage || photoController) return;
        const generation = ++photoGeneration;
        const controller = new AbortController();
        photoController = controller;
        setPhotoBusy(true);
        photoReview.hidden = true;
        let image = photoImage;
        if (photoRegion) {
            image = document.createElement("canvas");
            image.width = Math.round(photoRegion.w); image.height = Math.round(photoRegion.h);
            image.getContext("2d").drawImage(photoImage, photoRegion.x, photoRegion.y, photoRegion.w, photoRegion.h, 0, 0, image.width, image.height);
        }
        try {
            const data = await PetPhotoReader.read(image, text => {
                if (generation === photoGeneration) photoStatus.textContent = text;
            }, controller.signal);
            if (generation !== photoGeneration || controller.signal.aborted) return;
            showPhotoReview(data);
            photoStatus.textContent = "읽기가 끝났습니다. 인식 결과를 확인·수정한 뒤 입력해 주세요.";
        } catch (error) {
            if (generation === photoGeneration) photoStatus.textContent = controller.signal.aborted ? "사진 읽기를 취소했습니다." : error.message;
        } finally {
            if (generation === photoGeneration) { photoController = null; setPhotoBusy(false); }
        }
    }
    photoRead.addEventListener("click", readPhoto);
    photoCancel.addEventListener("click", () => {
        photoController?.abort(); photoController = null; photoGeneration++;
        setPhotoBusy(false);
        photoStatus.textContent = "사진 읽기를 취소했습니다.";
    });
    photoFile.addEventListener("change", async () => {
        photoController?.abort();
        photoController = null;
        const generation = ++photoGeneration;
        setPhotoBusy(false);
        photoReview.hidden = true;
        photoImage = null; photoRegion = null; photoStart = null; pendingPhotoInitial = null;
        document.getElementById("predictionPhotoPreview").hidden = true;
        const file = photoFile.files[0];
        if (!file) return;
        photoStatus.textContent = "사진을 여는 중입니다.";
        try {
            const image = await PetPhotoReader.decode(file);
            if (generation !== photoGeneration) return;
            photoImage = image;
            paintPhoto();
            document.getElementById("predictionPhotoPreview").hidden = false;
            await readPhoto();
        } catch (error) {
            if (generation === photoGeneration) photoStatus.textContent = error.message || "사진을 열지 못했습니다. PNG 또는 JPG 사진으로 다시 시도해 주세요.";
        }
    });
    document.getElementById("predictionPhotoApply").addEventListener("click", () => {
        if (!catalogReady) { photoStatus.textContent = "페트 데이터를 불러온 뒤 다시 입력해 주세요."; return; }
        const name = document.getElementById("predictionPhotoName").value.trim();
        const exact = petData.map((pet, index) => ({ pet, index })).filter(({ pet }) => normalize(pet.name) === normalize(name));
        // Clear the previous species explicitly; never retain a stale selection from another photo.
        selectedPet = null;
        pendingPhotoInitial = null;
        restoreInitial();
        select.value = "";
        search.value = name;
        filterPets();
        if (exact.length === 1) { select.value = String(exact[0].index); choosePet(); }
        else if (exact.length !== 1) { select.value = ""; choosePet(); }
        document.getElementById("predictionLevel").value = document.getElementById("predictionPhotoLevel").value;
        for (const key of Object.keys(statLabels)) {
            document.getElementById("prediction-stat-" + key).value = document.getElementById("prediction-photo-stat-" + key).value;
            // A different screenshot must not inherit bonus corrections for the previous pet.
            document.getElementById("prediction-bonus-" + key).value = "0";
        }
        const useInitial = !document.getElementById("predictionPhotoInitialReview").hidden
            && document.getElementById("predictionPhotoUseInitial").checked;
        if (useInitial && selectedPet) {
            for (const key of Object.keys(statLabels)) document.getElementById("prediction-initial-" + key).value = document.getElementById("prediction-photo-initial-" + key).value;
        } else if (useInitial) {
            pendingPhotoInitial = { name: normalize(name), values: readStats("prediction-photo-initial-") };
        }
        updateInitialPreview();
        resetResult();
        photoStatus.textContent = selectedPet ? "입력했습니다. 능력치와 초기치를 확인한 뒤 예상 전투력 비교를 누르세요."
            : "능력치를 입력했습니다. 이름·변종·입수처가 맞는 비교할 페트를 직접 선택해 주세요. 선택 후 사진의 초기치도 확인해 주세요.";
        photoReview.hidden = true;
        if (!selectedPet) select.focus();
    });
    search.addEventListener("input", filterPets);
    select.addEventListener("change", choosePet);
    document.getElementById("predictionInitialInputs").addEventListener("input", updateInitialPreview);
    document.getElementById("predictionRestoreInitial").addEventListener("click", restoreInitial);
    document.getElementById("predictionClear").addEventListener("click", () => {
        photoController?.abort(); photoController = null; photoGeneration++;
        photoImage = null; photoRegion = null; photoStart = null; pendingPhotoInitial = null;
        setPhotoBusy(false);
        photoReview.hidden = true;
        photoStatus.textContent = "";
        document.getElementById("predictionPhotoPreview").hidden = true;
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
