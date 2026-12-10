(() => {
    const list = document.getElementById("noticeList");
    const status = document.getElementById("noticeStatus");
    const retry = document.getElementById("noticeRetry");
    const dateFormat = new Intl.DateTimeFormat("ko-KR", {
        dateStyle: "medium",
        timeStyle: "short",
        timeZone: "Asia/Seoul"
    });
    let loading = false;

    function renderNotice(note, index) {
        const article = document.createElement("article");
        article.className = "notice-card";

        const details = document.createElement("details");
        details.open = index === 0;
        const summary = document.createElement("summary");
        summary.className = "notice-summary";
        const title = document.createElement("span");
        title.className = "notice-title";
        title.textContent = note.title;
        summary.append(title);

        if (note.publishedAt) {
            const publishedAt = document.createElement("time");
            publishedAt.className = "notice-date";
            publishedAt.textContent = note.publishedAt;
            const date = new Date(note.publishedAt);
            if (!Number.isNaN(date.getTime())) {
                publishedAt.dateTime = date.toISOString();
                publishedAt.textContent = dateFormat.format(date) + " (한국시간)";
            }
            summary.append(publishedAt);
        }

        const source = document.createElement("a");
        source.className = "source-link notice-source";
        source.href = note.source;
        source.target = "_blank";
        source.rel = "noopener noreferrer";
        source.textContent = "환수강림 LIGHT 원본 보기";

        const body = document.createElement("div");
        body.className = "notice-body";
        let bodyLoaded = false;
        function loadBody() {
            if (!details.open || bodyLoaded) return;
            bodyLoaded = true;
            // The import script sanitizes source HTML before saving this static file.
            body.innerHTML = note.html;
            body.querySelectorAll("img").forEach(image => {
                image.loading = "lazy";
                image.decoding = "async";
            });
            body.querySelectorAll("video").forEach(video => {
                video.controls = true;
                video.preload = "none";
            });
            body.querySelectorAll("iframe").forEach(frame => {
                frame.loading = "lazy";
                frame.title ||= note.title + " 영상";
            });
        }
        details.addEventListener("toggle", loadBody);
        loadBody();

        details.append(summary, source, body);
        article.append(details);
        return article;
    }

    async function loadNotices() {
        if (loading) return;
        loading = true;
        retry.disabled = true;
        status.textContent = "패치노트를 불러오는 중입니다.";
        try {
            const response = await fetch("./data/patch_notes.json", { cache: "no-store" });
            if (!response.ok) throw new Error("HTTP " + response.status);
            const notes = await response.json();
            if (!Array.isArray(notes) || notes.some(note =>
                !Number.isSafeInteger(note.id) || typeof note.title !== "string" ||
                typeof note.source !== "string" || typeof note.html !== "string"
            )) {
                throw new Error("Invalid patch-note data");
            }
            notes.sort((a, b) => b.id - a.id);
            list.replaceChildren(...notes.map(renderNotice));
            status.textContent = notes.length ? "" : "아직 공개된 패치노트가 없습니다.";
            retry.hidden = true;
        } catch {
            status.textContent = "패치노트를 불러오지 못했습니다. 다시 시도해 주세요.";
            retry.hidden = false;
        } finally {
            loading = false;
            retry.disabled = false;
        }
    }

    retry.addEventListener("click", loadNotices);
    document.addEventListener("notices:open", loadNotices);
})();
