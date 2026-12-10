const fs = require("fs");
const path = require("path");
const puppeteer = require("puppeteer");
const { sanitizePatchNoteHtml } = require("./patch_note_content");

const outputPath = path.join(__dirname, "..", "data", "patch_notes.json");
const boardUrl = "https://www.hwansoo.top/bbs/board.php?bo_table=patchnote";

async function main() {
    const existing = fs.existsSync(outputPath) ? JSON.parse(fs.readFileSync(outputPath, "utf-8")) : [];
    if (!Array.isArray(existing)) throw new Error("Invalid saved patch notes");
    const notes = new Map(existing.map(note => [note.id, note]));
    const browser = await puppeteer.launch({ headless: true });
    try {
        const page = await browser.newPage();
        page.on("dialog", dialog => dialog.dismiss());
        const response = await page.goto(boardUrl, { waitUntil: "domcontentloaded", timeout: 60000 });
        if (!response?.ok()) throw new Error("Patch-note list HTTP " + response?.status());
        const ids = await page.$$eval("a[href]", links => [...new Set(links.map(link => {
            const url = new URL(link.href);
            if (url.origin !== location.origin || url.searchParams.get("bo_table") !== "patchnote") return 0;
            return Number(url.searchParams.get("wr_id"));
        }).filter(id => Number.isSafeInteger(id) && id > 0))].sort((a, b) => b - a));
        if (!ids.length) throw new Error("No patch-note posts found");

        for (const id of ids) {
            const source = boardUrl + "&wr_id=" + id;
            const detail = await page.goto(source, { waitUntil: "domcontentloaded", timeout: 60000 });
            if (!detail?.ok()) throw new Error("Patch-note detail HTTP " + detail?.status());
            const destination = new URL(page.url());
            if (destination.pathname === "/bbs/password.php") {
                notes.delete(id);
                console.log(`Locked patch note ${id}: skipped`);
                continue;
            }
            if (destination.origin !== new URL(boardUrl).origin ||
                destination.pathname !== "/bbs/board.php" ||
                destination.searchParams.get("bo_table") !== "patchnote" ||
                destination.searchParams.get("wr_id") !== String(id)) {
                throw new Error("Unexpected patch-note redirect for " + id);
            }
            const content = await page.evaluate(() => ({
                title: document.querySelector("#bo_v #bo_v_title")?.textContent.trim(),
                publishedAt: document.querySelector("#bo_v_info time")?.getAttribute("datetime") || "",
                html: document.querySelector("#bo_v #bo_v_con")?.innerHTML.trim()
            }));
            if (!content.title || !content.html) throw new Error("Missing patch-note body for " + id);
            notes.set(id, {
                id,
                title: content.title,
                publishedAt: content.publishedAt,
                source,
                html: sanitizePatchNoteHtml(content.html, source)
            });
            console.log(`Public patch note ${id}: imported`);
        }
    } finally {
        await browser.close();
    }

    const result = [...notes.values()].sort((a, b) => b.id - a.id);
    if (!result.length) throw new Error("No public patch notes to publish");
    const serialized = JSON.stringify(result, null, 2) + "\n";
    if (fs.existsSync(outputPath) && fs.readFileSync(outputPath, "utf-8") === serialized) {
        console.log("No patch-note changes");
        return;
    }
    const temporaryPath = outputPath + "." + process.pid + ".tmp";
    fs.writeFileSync(temporaryPath, serialized, "utf-8");
    fs.renameSync(temporaryPath, outputPath);
    console.log(`Saved ${result.length} public patch notes`);
}

main().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
