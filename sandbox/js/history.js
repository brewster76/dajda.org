// Keeps each History table's heading row in view while the page scrolls down the table.
// A table that scrolls sideways can't have a CSS-only sticky heading, so a copy of the row sits above it.
(function () {
    const navbar = document.querySelector(".navbar");
    const headers = [];

    for (const scroller of document.querySelectorAll(".tableScroll")) {
        const table = scroller.querySelector(".historyTable");
        const block = document.createElement("div");
        const stuck = document.createElement("div");
        const view = document.createElement("div");
        const copy = table.cloneNode(false);
        copy.appendChild(table.tHead.cloneNode(true));
        view.appendChild(copy);
        stuck.className = "stuckHeader";
        stuck.setAttribute("aria-hidden", "true");
        stuck.appendChild(view);
        scroller.replaceWith(block);
        block.append(stuck, scroller);

        const header = { table: table, copy: copy, stuck: stuck };
        headers.push(header);
        scroller.addEventListener("scroll", function () {
            view.scrollLeft = scroller.scrollLeft;
            for (const t of [table, copy]) {
                t.classList.toggle("scrolledRight", scroller.scrollLeft > 0);
            }
        }, { passive: true });
        new ResizeObserver(function () {
            copy.style.width = table.getBoundingClientRect().width + "px";
            const widths = Array.from(table.tHead.rows[0].cells, (cell) => cell.getBoundingClientRect().width);
            Array.from(copy.tHead.rows[0].cells).forEach((cell, i) => cell.style.width = widths[i] + "px");
            stuck.style.top = navbar.offsetHeight + "px";
            view.scrollLeft = scroller.scrollLeft;
            showWhereNeeded();
        }).observe(table);
    }

    // The copy shows only while the real heading is hidden and the table's rows are still on screen
    function showWhereNeeded() {
        const top = navbar.getBoundingClientRect().bottom;
        for (const header of headers) {
            const row = header.table.tHead.getBoundingClientRect();
            const visible = row.top < top && header.table.getBoundingClientRect().bottom > top + 2 * row.height;
            header.stuck.style.visibility = visible ? "visible" : "hidden";
        }
    }

    window.addEventListener("scroll", showWhereNeeded, { passive: true });
    window.addEventListener("resize", showWhereNeeded);
})();
