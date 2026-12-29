/* Local screenshot OCR. No image is sent to a server. Tesseract loads only on demand. */
const PetPhotoReader = (() => {
    const SCRIPT = "https://cdn.jsdelivr.net/npm/tesseract.js@6.0.1/dist/tesseract.min.js";
    const KEYS = ["hp", "atk", "def", "agi"];
    let library;

    function loadLibrary() {
        if (globalThis.Tesseract) return Promise.resolve(globalThis.Tesseract);
        if (!library) library = new Promise((resolve, reject) => {
            const script = document.createElement("script");
            const timer = setTimeout(() => fail(), 30000);
            function fail() {
                clearTimeout(timer);
                script.remove();
                library = null;
                reject(new Error("사진 읽기 도구를 불러오지 못했습니다. 인터넷 연결을 확인하거나 직접 입력해 주세요."));
            }
            script.src = SCRIPT;
            script.onload = () => { clearTimeout(timer); resolve(globalThis.Tesseract); };
            script.onerror = fail;
            document.head.append(script);
        });
        return library;
    }

    function canvas(width, height) {
        const node = document.createElement("canvas");
        node.width = Math.max(1, Math.round(width));
        node.height = Math.max(1, Math.round(height));
        return node;
    }

    function findBoxes(image) {
        const { width: w, height: h } = image;
        const { data } = image.getContext("2d").getImageData(0, 0, w, h);
        const mask = new Uint8Array(w * h);
        for (let p = 0; p < mask.length; p++) {
            const r = data[p * 4], g = data[p * 4 + 1], b = data[p * 4 + 2];
            if (r > 45 && r < 115 && g > 45 && g < 115 && b > 35 && b < 115
                && Math.max(r, g, b) - Math.min(r, g, b) < 27) mask[p] = 1;
        }
        const boxes = [];
        const queue = new Int32Array(w * h);
        for (let p = 0; p < mask.length; p++) {
            if (!mask[p]) continue;
            let head = 0, tail = 0, x0 = w, y0 = h, x1 = 0, y1 = 0;
            queue[tail++] = p;
            mask[p] = 0;
            while (head < tail) {
                const value = queue[head++], x = value % w, y = Math.floor(value / w);
                x0 = Math.min(x0, x); x1 = Math.max(x1, x);
                y0 = Math.min(y0, y); y1 = Math.max(y1, y);
                if (x && mask[value - 1]) { mask[value - 1] = 0; queue[tail++] = value - 1; }
                if (x < w - 1 && mask[value + 1]) { mask[value + 1] = 0; queue[tail++] = value + 1; }
                if (y && mask[value - w]) { mask[value - w] = 0; queue[tail++] = value - w; }
                if (y < h - 1 && mask[value + w]) { mask[value + w] = 0; queue[tail++] = value + w; }
            }
            const bw = x1 - x0 + 1, bh = y1 - y0 + 1;
            if (bw > 25 && bh > 8 && bh < 110 && bw / bh > 2 && bw / bh < 15 && tail / (bw * bh) > .3) {
                boxes.push({ x: x0, y: y0, w: bw, h: bh });
            }
        }
        return boxes;
    }

    // Match the five-column table and seven stacked current-value cells, rather than image coordinates.
    function findLayout(boxes) {
        const candidates = [];
        for (const first of boxes) {
            const row = boxes.filter(b => Math.abs(b.y - first.y) < first.h * .3
                && Math.abs(b.h - first.h) < first.h * .3 && Math.abs(b.w - first.w) < first.w * .3)
                .sort((a, b) => a.x - b.x);
            for (let offset = 0; offset <= row.length - 5; offset++) {
                const cells = row.slice(offset, offset + 5), start = cells[0];
                if (start !== first) continue;
                const step = (cells[4].x - start.x) / 4;
                if (step < start.w || step > start.w * 1.65
                    || cells.some((b, i) => Math.abs(b.x - start.x - step * i) > step * .15)) continue;
                const next = cells.map(cell => boxes.find(b => Math.abs(b.x - cell.x) < start.w * .2
                    && b.y - start.y > start.h && b.y - start.y < start.h * 2
                    && Math.abs(b.w - start.w) < start.w * .3));
                if (next.some(b => !b)) continue;
                const column = boxes.filter(b => Math.abs(b.x - start.x) < start.w * .45
                    && b.w > start.w * 1.4 && b.w < start.w * 2.4
                    && Math.abs(b.h - start.h) < start.h * .35 && b.y < start.y)
                    .sort((a, b) => a.y - b.y).slice(-7);
                if (column.length !== 7) continue;
                const gap = (column[6].y - column[0].y) / 6;
                if (gap < start.h || gap > start.h * 1.8
                    || column.some((b, i) => Math.abs(b.y - column[0].y - gap * i) > start.h * .35)
                    || start.y - column[6].y < start.h * 2 || start.y - column[6].y > start.h * 4) continue;
                candidates.push({ cells, column });
            }
        }
        // Deduplicate each table; multiple visible pets must be cropped by the user.
        const unique = candidates.filter((item, i, list) => list.findIndex(v => v.cells[0] === item.cells[0]) === i);
        return unique.length === 1 ? unique[0] : null;
    }

    function crop(image, box, mode = "original") {
        const tile = canvas(box.w, box.h);
        const context = tile.getContext("2d");
        context.drawImage(image, box.x, box.y, box.w, box.h, 0, 0, tile.width, tile.height);
        if (mode !== "original") {
            const pixels = context.getImageData(0, 0, tile.width, tile.height);
            for (let p = 0; p < pixels.data.length; p += 4) {
                const r = pixels.data[p], g = pixels.data[p + 1], b = pixels.data[p + 2];
                const bright = Math.min(r, g, b) > 150;
                const neutral = Math.max(r, g, b) - Math.min(r, g, b) < 45;
                const value = bright && (mode === "binary" || neutral) ? 0 : 255;
                pixels.data[p] = pixels.data[p + 1] = pixels.data[p + 2] = value;
            }
            context.putImageData(pixels, 0, 0);
        }
        const scale = Math.max(2, 72 / box.h);
        const output = canvas(tile.width * scale + 40, tile.height * scale + 40);
        const out = output.getContext("2d");
        out.fillStyle = "white";
        out.fillRect(0, 0, output.width, output.height);
        out.drawImage(tile, 20, 20, output.width - 40, output.height - 40);
        if (mode === "spaced") {
            const { data } = out.getImageData(0, 0, output.width, output.height);
            const runs = [];
            let start = -1;
            for (let x = 0; x <= output.width; x++) {
                let ink = 0;
                if (x < output.width) for (let y = 0; y < output.height; y++) if (data[(y * output.width + x) * 4] < 128) ink++;
                if (ink > 0 && start < 0) start = x;
                if (!ink && start >= 0) { runs.push({ x: start, w: x - start }); start = -1; }
            }
            if (runs.length > 1 && runs.length < 12) {
                const gap = 14;
                const spaced = canvas(runs.reduce((sum, run) => sum + run.w + gap, 40), output.height);
                const context = spaced.getContext("2d");
                context.fillStyle = "white"; context.fillRect(0, 0, spaced.width, spaced.height);
                let x = 20;
                for (const run of runs) { context.drawImage(output, run.x, 0, run.w, output.height, x, 0, run.w, output.height); x += run.w + gap; }
                return spaced;
            }
        }
        return output;
    }

    function parseNumber(text, hp = false) {
        const clean = String(text).replace(/\s/g, "").replace(/^[.,]+|[.,]+$/g, "");
        if (hp && /^\d+\/\d+$/.test(clean)) {
            const [current, max] = clean.split("/").map(Number);
            return max > 0 && max <= 99999 && current <= max ? max : null;
        }
        return /^\d{1,5}$/.test(clean) ? Number(clean) : null;
    }

    function classifyTable(stats, table) {
        if (KEYS.some(key => !Number.isFinite(stats[key]) || !Number.isFinite(table[key]))) return "unknown";
        if (KEYS.every(key => stats[key] === table[key])) return "current";
        // A Lv.1 row is accepted only if it is plausible in every column and clearly smaller.
        if (KEYS.every(key => table[key] >= 0 && table[key] <= stats[key])
            && table.hp <= 200 && ["atk", "def", "agi"].every(key => table[key] <= 50)
            && KEYS.filter(key => table[key] < stats[key]).length >= 3) return "initial";
        return "unknown";
    }

    function matchName(name, pets) {
        const normalized = value => String(value ?? "").normalize("NFKC").replace(/[\s()（）·_-]/g, "").toLowerCase();
        const query = normalized(name);
        if (!query) return null;
        const matches = pets.filter(pet => normalized(pet.name) === query);
        return matches.length === 1 ? matches[0].name : null;
    }

    async function read(image, onProgress = () => {}, signal) {
        const layout = findLayout(findBoxes(image));
        if (!layout) throw new Error("능력치 표를 찾지 못했습니다. 페트 상세 화면 하나가 보이도록 영역을 좁혀 다시 읽거나 직접 입력해 주세요.");
        onProgress("사진 읽기 도구를 준비하는 중입니다. 처음에는 잠시 걸릴 수 있습니다.");
        const engine = await loadLibrary();
        if (signal?.aborted) throw new DOMException("취소됨", "AbortError");
        let worker;
        let timedOut = false;
        let rejectStop;
        const stopped = new Promise((_, reject) => { rejectStop = reject; });
        const stop = () => {
            rejectStop(new Error(timedOut ? "사진 읽기 시간이 초과되었습니다. 다시 시도해 주세요." : "사진 읽기를 취소했습니다."));
            if (worker) worker.terminate().catch(() => {});
        };
        signal?.addEventListener("abort", stop, { once: true });
        const timer = setTimeout(() => { timedOut = true; stop(); }, 90000);
        try {
            const creation = engine.createWorker(["kor", "eng"], 1, {
                logger: message => {
                    if (!signal?.aborted && message.status !== "recognizing text") {
                        onProgress("사진 읽기 준비 중 · " + Math.round((message.progress || 0) * 100) + "%");
                    }
                }
            });
            creation.then(created => { if (signal?.aborted || timedOut) created.terminate().catch(() => {}); }, () => {});
            worker = await Promise.race([creation, stopped]);
            if (signal?.aborted || timedOut) throw new Error("사진 읽기가 중단되었습니다. 다시 시도해 주세요.");
            await Promise.race([worker.setParameters({ tessedit_pageseg_mode: "7", tessedit_char_whitelist: "0123456789/.-" }), stopped]);
            const warnings = [];
            let done = 0;
            async function readCell(box, label, hp = false, level = false) {
                const readings = [];
                for (const mode of ["spaced", "original", "binary", "neutral"]) {
                    if (signal?.aborted) throw new DOMException("취소됨", "AbortError");
                    const { data } = await Promise.race([worker.recognize(crop(image, box, mode)), stopped]);
                    const value = parseNumber(data.text, hp);
                    if (value !== null && (!level || value >= 2 && value <= 150) && (!hp || value > 0)) {
                        readings.push({ value, confidence: data.confidence });
                    }
                }
                done++;
                onProgress("능력치 읽는 중 · " + done + "/9");
                if (!readings.length) { warnings.push(label + " 값을 읽지 못했습니다."); return null; }
                const best = readings.sort((a, b) => b.confidence - a.confidence)[0];
                if (best.confidence < 65 || readings.some(r => r.value !== best.value)) warnings.push(label + " 값을 사진과 비교해 확인해 주세요.");
                return best.value;
            }
            const level = await readCell(layout.cells[0], "레벨", false, true);
            const stats = {}, table = {};
            for (let i = 0; i < KEYS.length; i++) {
                const key = KEYS[i];
                stats[key] = await readCell(layout.column[i + 2], "현재 " + key, key === "hp");
                table[key] = await readCell(layout.cells[i + 1], "아래 표 " + key);
            }
            const first = layout.column[0], cell = layout.cells[0];
            const nameBox = { x: Math.max(0, first.x - cell.w * .2), y: Math.max(0, Math.round(first.y - first.h * 2.4)),
                w: cell.w * 2, h: first.h * 1.65 };
            await Promise.race([worker.reinitialize("kor"), stopped]);
            await Promise.race([worker.setParameters({ tessedit_pageseg_mode: "7", tessedit_char_whitelist: "" }), stopped]);
            const { data } = await Promise.race([worker.recognize(crop(image, nameBox, "binary")), stopped]);
            const name = data.text.replace(/[^가-힣a-zA-Z0-9()（）\s_-]/g, "").trim();
            if (!name || data.confidence < 65) warnings.push("페트 이름을 사진과 비교해 확인해 주세요.");
            const tableKind = classifyTable(stats, table);
            if (tableKind === "unknown") warnings.push("아래 표가 Lv.1 초기치인지 확인할 수 없어 자동 적용하지 않습니다.");
            return { name, level, stats, initial: tableKind === "initial" ? table : null, tableKind, warnings };
        } finally {
            clearTimeout(timer);
            signal?.removeEventListener("abort", stop);
            if (worker) await worker.terminate().catch(() => {});
        }
    }

    async function decode(file) {
        if (file.size > 20 * 1024 * 1024) throw new Error("20MB 이하의 사진을 선택해 주세요.");
        const url = URL.createObjectURL(file);
        try {
            const image = new Image();
            image.src = url;
            await image.decode();
            if (image.width * image.height > 32000000) throw new Error("사진이 너무 큽니다. 페트 상세 화면만 잘라 올려 주세요.");
            const scale = Math.min(1, 1600 / image.width, 3000 / image.height);
            const output = canvas(image.width * scale, image.height * scale);
            output.getContext("2d").drawImage(image, 0, 0, output.width, output.height);
            // Remove black video bars. Ignore isolated bright pixels along the outer edge.
            const { width: w, height: h } = output;
            const pixels = output.getContext("2d").getImageData(0, 0, w, h).data;
            const rows = new Uint32Array(h), columns = new Uint32Array(w);
            for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
                const p = (y * w + x) * 4;
                if (pixels[p + 3] > 128 && Math.max(pixels[p], pixels[p + 1], pixels[p + 2]) > 40) { rows[y]++; columns[x]++; }
            }
            let top = 0, bottom = h - 1, left = 0, right = w - 1;
            while (top < bottom && rows[top] < w * .02) top++;
            while (bottom > top && rows[bottom] < w * .02) bottom--;
            while (left < right && columns[left] < h * .02) left++;
            while (right > left && columns[right] < h * .02) right--;
            if (right - left < 100 || bottom - top < 100) return output;
            const trimmed = canvas(right - left + 1, bottom - top + 1);
            trimmed.getContext("2d").drawImage(output, left, top, trimmed.width, trimmed.height, 0, 0, trimmed.width, trimmed.height);
            return trimmed;
        } finally { URL.revokeObjectURL(url); }
    }

    return { read, decode, findLayout, classifyTable, parseNumber, matchName };
})();
if (typeof module !== "undefined") module.exports = PetPhotoReader;
