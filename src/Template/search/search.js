(function () {
    "use strict";

    var storageKey = "schwagerSearchQuery";
    var weights = { path: 4, method: 3, description: 1 };
    var strings = {
        placeholder: "Search endpoints",
        heading: "Endpoints",
        noResults: "No results for %s",
        navigate: "Navigate",
        select: "Select",
        close: "Close",
        clear: "Clear",
    };
    var icons = {
        search: '<svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M11.742 10.344a6.5 6.5 0 1 0-1.397 1.398l3.85 3.85a1 1 0 0 0 1.415-1.414l-3.85-3.85zM12 6.5a5.5 5.5 0 1 1-11 0 5.5 5.5 0 0 1 11 0"/></svg>',
        clear: '<svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M2.146 2.854a.5.5 0 1 1 .708-.708L8 7.293l5.146-5.147a.5.5 0 0 1 .708.708L8.707 8l5.147 5.146a.5.5 0 0 1-.708.708L8 8.707l-5.146 5.147a.5.5 0 0 1-.708-.708L7.293 8z"/></svg>',
        enter: '<svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path fill-rule="evenodd" d="M14.5 1.5a.5.5 0 0 1 .5.5v4.8a2.5 2.5 0 0 1-2.5 2.5H2.707l3.347 3.346a.5.5 0 0 1-.708.708l-4.2-4.2a.5.5 0 0 1 0-.708l4-4a.5.5 0 1 1 .708.708L2.707 8.3H12.5A1.5 1.5 0 0 0 14 6.8V2a.5.5 0 0 1 .5-.5"/></svg>',
    };
    var docs = [];
    var results = [];
    var active = 0;
    var query = "";
    var root = null;
    var input = null;
    var list = null;
    var clearButton = null;
    var count = null;
    var lastFocus = null;

    function init() {
        docs = buildDocs();
        if (docs.length === 0) {
            document.documentElement.classList.remove("schwager-pending");
            return;
        }
        render();
        var isMac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
        document.querySelectorAll("[data-content=schwager-search-shortcut]").forEach(function (kbd) {
            kbd.textContent = isMac ? "⌘ K" : "Ctrl K";
        });
        // Bootstrap's collapse toggle listens on document in the capture phase,
        // so anchor clicks are caught earlier, on window, to keep it from toggling
        window.addEventListener("click", function (e) {
            var anchor = e.target.closest ? e.target.closest(".schwager-anchor") : null;
            var doc = anchor ? findByAnchor(anchor) : null;
            if (!doc) {
                return;
            }
            e.stopPropagation();
            if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) {
                return;
            }
            e.preventDefault();
            var wasOpen = doc.collapses.length > 0 && doc.collapses[0].classList.contains("show");
            if (!isCurrentHash(doc.id)) {
                history.pushState(null, "", "#" + doc.id);
                syncScrollRestoration();
            }
            reveal(doc, false, !wasOpen);
        }, true);
        document.addEventListener("click", function (e) {
            if (e.target.closest("[data-action=schwager-search]")) {
                e.preventDefault();
                open();
            }
        });
        document.addEventListener("keydown", function (e) {
            var key = typeof e.key === "string" ? e.key : "";
            var isShortcut = (e.ctrlKey || e.metaKey) && !e.altKey && key.toLowerCase() === "k";
            if (isOpen()) {
                if (isShortcut) {
                    e.preventDefault();
                    input.focus();
                }
                return;
            }
            var isSlash = key === "/" && !e.ctrlKey && !e.metaKey && !e.altKey
                && !e.target.closest("input, textarea, select, [contenteditable]");
            if (isShortcut || isSlash) {
                e.preventDefault();
                open();
            }
        });
        var revealHash = function () {
            syncScrollRestoration();
            reveal(findByHash(), false);
        };
        window.addEventListener("hashchange", revealHash);
        // Re-entering the same URL fires popstate only (no hashchange); the native jump comes after it
        window.addEventListener("popstate", function () {
            setTimeout(revealHash, 0);
        });
        syncScrollRestoration();
        // Stylesheets are applied by now: reveal before first paint instead of waiting for load
        var initial = findByHash();
        reveal(initial, false);
        document.documentElement.classList.add("schwager-ready");
        document.documentElement.classList.remove("schwager-pending");
        if (initial && document.readyState !== "complete") {
            var landed = window.scrollY;
            window.addEventListener("load", function () {
                // Correct only if late layout moved things and the user hasn't scrolled away
                if (window.scrollY === landed && findByHash() === initial) {
                    reveal(initial, false, false);
                }
            });
        }
    }

    function buildDocs() {
        var built = [];
        document.querySelectorAll(".sticky-method[data-bs-toggle=collapse]").forEach(function (toggle) {
            var item = toggle.closest("li");
            var badge = toggle.querySelector(".http-method");
            var heading = toggle.querySelector("h4");
            var node = item ? item.parentElement : null;
            while (node && node.tagName !== "H2") {
                node = node.previousElementSibling;
            }
            if (!item || !badge || !heading || !node) {
                return;
            }
            var method = badge.textContent.trim();
            var anchor = heading.querySelector(".schwager-anchor");
            var text = heading.querySelector(".schwager-endpoint-description") || heading;
            var description = Array.prototype.filter.call(text.childNodes, function (child) {
                return child !== anchor;
            }).map(function (child) {
                return child.textContent;
            }).join("").trim();
            if (description.indexOf(method) === 0) {
                description = description.slice(method.length).trim();
            }
            var id = toggle.getAttribute("aria-controls") || "";
            var collapses = [];
            try {
                collapses = Array.prototype.slice.call(
                    document.querySelectorAll(toggle.getAttribute("data-bs-target"))
                );
            } catch (e) {}
            if (id !== "" && collapses.length > 0 && !document.getElementById(id)) {
                collapses[0].id = id;
            }
            var doc = {
                id: id,
                method: method,
                path: node.textContent.trim(),
                description: description,
                item: item,
                header: node,
                toggle: toggle,
                badge: badge,
                anchor: anchor,
                collapses: collapses,
            };
            if (id !== "" && collapses.length > 0) {
                // Keep the URL in sync with the endpoint being opened/closed
                collapses[0].addEventListener("show.bs.collapse", function () {
                    if (!isCurrentHash(id)) {
                        history.replaceState(null, "", "#" + id);
                        syncScrollRestoration();
                    }
                });
                collapses[0].addEventListener("hide.bs.collapse", function () {
                    item.classList.remove("schwager-search-target");
                    if (isCurrentHash(id)) {
                        history.replaceState(null, "", window.location.pathname + window.location.search);
                        syncScrollRestoration();
                    }
                });
            }
            built.push(doc);
        });
        built.forEach(function (doc, index) {
            doc.index = index;
            doc.folded = {
                path: fold(doc.path).str,
                method: fold(doc.method).str,
                description: fold(doc.description).str,
            };
            doc.words = {
                path: words(doc.folded.path),
                method: words(doc.folded.method),
                description: words(doc.folded.description),
            };
        });

        return built;
    }

    function render() {
        root = document.createElement("div");
        root.className = "schwager-search";
        root.hidden = true;
        root.setAttribute("role", "dialog");
        root.setAttribute("aria-modal", "true");
        root.setAttribute("aria-label", strings.placeholder);
        root.innerHTML = '<div class="schwager-search-backdrop" data-action="schwager-search-close"></div>'
            + '<div class="schwager-search-panel">'
            + '<div class="schwager-search-bar">'
            + '<label class="schwager-search-bar-icon" for="schwager-search-input">' + icons.search + "</label>"
            + '<input id="schwager-search-input" class="schwager-search-input" type="text" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" enterkeyhint="go" role="combobox" aria-autocomplete="list" aria-controls="schwager-search-results" aria-expanded="true">'
            + '<button type="button" class="schwager-search-clear" data-action="schwager-search-clear">' + icons.clear + "</button>"
            + "</div>"
            + '<div id="schwager-search-results" class="schwager-search-results" role="listbox"></div>'
            + '<div class="schwager-search-footer">'
            + "<span><kbd>↑</kbd><kbd>↓</kbd> " + escape(strings.navigate) + "</span>"
            + "<span><kbd>↵</kbd> " + escape(strings.select) + "</span>"
            + "<span><kbd>esc</kbd> " + escape(strings.close) + "</span>"
            + '<span class="schwager-search-count"></span>'
            + "</div>"
            + "</div>";
        input = root.querySelector(".schwager-search-input");
        input.placeholder = strings.placeholder;
        list = root.querySelector(".schwager-search-results");
        clearButton = root.querySelector("[data-action=schwager-search-clear]");
        count = root.querySelector(".schwager-search-count");
        document.body.appendChild(root);
        input.addEventListener("input", function () {
            search(input.value);
        });
        input.addEventListener("keydown", onKeydown);
        root.addEventListener("keydown", function (e) {
            if (e.key === "Escape") {
                e.preventDefault();
                e.stopPropagation();
                close();
            } else if (e.key === "Tab") {
                e.preventDefault();
                input.focus();
            }
        });
        root.addEventListener("click", function (e) {
            if (e.target.closest("[data-action=schwager-search-close]")) {
                close();
                return;
            }
            if (e.target.closest("[data-action=schwager-search-clear]")) {
                if (input.value === "") {
                    close();
                    return;
                }
                input.value = "";
                search("");
                input.focus();
                return;
            }
            var result = e.target.closest(".schwager-search-result");
            if (result && !(e.ctrlKey || e.metaKey || e.shiftKey || e.button === 1)) {
                e.preventDefault();
                go(results[parseInt(result.dataset.index, 10)]);
            }
        });
        list.addEventListener("mousemove", function (e) {
            var result = e.target.closest(".schwager-search-result");
            if (result) {
                setActive(parseInt(result.dataset.index, 10), false);
            }
        });
    }

    function isOpen() {
        return root !== null && !root.hidden;
    }

    function open() {
        if (!root || isOpen()) {
            return;
        }
        lastFocus = document.activeElement;
        var stored = "";
        try {
            stored = sessionStorage.getItem(storageKey) || "";
        } catch (e) {}
        root.hidden = false;
        document.documentElement.classList.add("schwager-search-open");
        input.value = stored;
        search(stored);
        input.focus();
        input.select();
    }

    function close() {
        if (!isOpen()) {
            return;
        }
        root.hidden = true;
        document.documentElement.classList.remove("schwager-search-open");
        if (lastFocus && document.contains(lastFocus)) {
            lastFocus.focus({ preventScroll: true });
        }
    }

    function onKeydown(e) {
        switch (e.key) {
            case "ArrowDown":
            case "ArrowUp":
                e.preventDefault();
                if (results.length > 0) {
                    var step = e.key === "ArrowDown" ? 1 : -1;
                    setActive((active + step + results.length) % results.length, true);
                }
                break;
            case "Enter":
                if (e.isComposing) {
                    return;
                }
                e.preventDefault();
                e.stopPropagation();
                if (results[active]) {
                    go(results[active]);
                }
                break;
        }
    }

    function go(doc) {
        close();
        if (doc.id !== "" && window.location.hash !== "#" + doc.id) {
            history.replaceState(null, "", "#" + doc.id);
            syncScrollRestoration();
        }
        reveal(doc, true);
    }

    // On reload the browser restores the old scroll position after load, overriding the reveal
    function syncScrollRestoration() {
        if ("scrollRestoration" in history) {
            history.scrollRestoration = findByHash() ? "manual" : "auto";
        }
    }

    function isCurrentHash(id) {
        try {
            return decodeURIComponent(window.location.hash.slice(1)) === id;
        } catch (e) {
            return false;
        }
    }

    function findByAnchor(anchor) {
        for (var i = 0; i < docs.length; i++) {
            if (docs[i].anchor === anchor) {
                return docs[i];
            }
        }

        return null;
    }

    function findByHash() {
        var id = "";
        try {
            id = decodeURIComponent(window.location.hash.slice(1));
        } catch (e) {
            return null;
        }
        if (id === "") {
            return null;
        }
        for (var i = 0; i < docs.length; i++) {
            if (docs[i].id === id) {
                return docs[i];
            }
        }

        return null;
    }

    function reveal(doc, smooth, highlight) {
        if (!doc) {
            return;
        }
        doc.collapses.forEach(function (node) {
            // Open at once: Bootstrap's collapsing pass changes the height for a moment,
            // so a scroll measured during it lands short (and may already be open via :target)
            node.classList.add("show");
            if (window.bootstrap && window.bootstrap.Collapse) {
                window.bootstrap.Collapse.getOrCreateInstance(node, { toggle: false });
            }
        });
        doc.toggle.setAttribute("aria-expanded", "true");
        var reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        // Land where the method bar becomes stuck: its natural top minus its sticky offset
        var itemStyle = getComputedStyle(doc.item);
        var top = doc.item.getBoundingClientRect().top + window.scrollY
            + (parseFloat(itemStyle.borderTopWidth) || 0)
            + (parseFloat(itemStyle.paddingTop) || 0)
            - (parseFloat(getComputedStyle(doc.toggle).top) || 0);
        // The browser may also jump natively to the #fragment target after load (or on reload),
        // so make that jump land on the same spot
        var target = doc.id !== "" ? document.getElementById(doc.id) : null;
        if (target) {
            target.style.scrollMarginTop = Math.max(0, target.getBoundingClientRect().top + window.scrollY - top) + "px";
        }
        window.scrollTo({ top: Math.max(0, top), behavior: smooth && !reduce ? "smooth" : "instant" });
        if (highlight === false) {
            return;
        }
        doc.item.style.setProperty("--schwager-search-target-bg", getComputedStyle(doc.badge).backgroundColor);
        doc.item.classList.remove("schwager-search-target");
        void doc.item.offsetWidth;
        doc.item.classList.add("schwager-search-target");
        setTimeout(function () {
            doc.item.classList.remove("schwager-search-target");
        }, 2500);
    }

    function search(value) {
        query = value;
        try {
            sessionStorage.setItem(storageKey, value);
        } catch (e) {}
        var clearLabel = value === "" ? strings.close : strings.clear;
        clearButton.title = clearLabel;
        clearButton.setAttribute("aria-label", clearLabel);
        var foldedQuery = fold(value.trim()).str;
        var terms = words(foldedQuery);
        if (terms.length === 0) {
            results = docs.slice();
        } else {
            var scored = [];
            docs.forEach(function (doc) {
                var score = 0;
                for (var i = 0; i < terms.length; i++) {
                    var termScore = scoreTerm(doc, terms[i]);
                    if (termScore === 0) {
                        return;
                    }
                    score += termScore;
                }
                if (foldedQuery.length > 1 && doc.folded.path.indexOf(foldedQuery) !== -1) {
                    score += weights.path;
                }
                scored.push({ doc: doc, score: score });
            });
            scored.sort(function (a, b) {
                return b.score - a.score || a.doc.index - b.doc.index;
            });
            results = scored.map(function (result) {
                return result.doc;
            });
        }
        renderResults(terms);
    }

    function scoreTerm(doc, term) {
        var best = 0;
        var fuzzy = term.length >= 4 ? Math.min(2, Math.floor(term.length * 0.2)) : 0;
        Object.keys(weights).forEach(function (field) {
            var fieldWords = doc.words[field];
            var match = 0;
            for (var i = 0; i < fieldWords.length && match < 1; i++) {
                var word = fieldWords[i];
                if (word === term) {
                    match = 1;
                } else if (word.indexOf(term) === 0) {
                    match = Math.max(match, 0.8);
                } else if (fuzzy > 0 && Math.abs(word.length - term.length) <= fuzzy
                    && distance(word, term, fuzzy) <= fuzzy) {
                    match = Math.max(match, 0.2);
                }
            }
            if (match === 0 && doc.folded[field].indexOf(term) !== -1) {
                match = 0.5;
            }
            best = Math.max(best, match * weights[field]);
        });

        return best;
    }

    function distance(a, b, max) {
        var before = [];
        var previous = [];
        for (var j = 0; j <= b.length; j++) {
            previous[j] = j;
        }
        for (var i = 1; i <= a.length; i++) {
            var current = [i];
            var rowMin = i;
            for (var k = 1; k <= b.length; k++) {
                var cost = a[i - 1] === b[k - 1] ? 0 : 1;
                current[k] = Math.min(previous[k] + 1, current[k - 1] + 1, previous[k - 1] + cost);
                if (i > 1 && k > 1 && a[i - 1] === b[k - 2] && a[i - 2] === b[k - 1]) {
                    current[k] = Math.min(current[k], before[k - 2] + 1);
                }
                rowMin = Math.min(rowMin, current[k]);
            }
            if (rowMin > max) {
                return max + 1;
            }
            before = previous;
            previous = current;
        }

        return previous[b.length];
    }

    function renderResults(terms) {
        var html = "";
        if (results.length === 0) {
            html = '<div class="schwager-search-empty">'
                + escape(strings.noResults).replace("%s", "<b>" + escape(query.trim()) + "</b>")
                + "</div>";
        } else if (terms.length === 0) {
            html += '<div class="schwager-search-heading">' + escape(strings.heading) + "</div>";
        }
        results.forEach(function (doc, index) {
            html += '<a class="schwager-search-result" id="schwager-search-result-' + index + '"'
                + ' href="#' + escape(doc.id) + '" data-index="' + index + '" role="option" tabindex="-1">'
                + '<span class="badge http-method method-' + escape(doc.method) + '">'
                + highlight(doc.method, terms) + "</span>"
                + '<span class="schwager-search-result-body">'
                + '<span class="schwager-search-result-path">' + highlight(doc.path, terms) + "</span>"
                + (doc.description === "" ? "" : '<span class="schwager-search-result-text">'
                    + highlight(doc.description, terms) + "</span>")
                + "</span>"
                + '<span class="schwager-search-result-enter">' + icons.enter + "</span>"
                + "</a>";
        });
        list.innerHTML = html;
        list.scrollTop = 0;
        count.textContent = results.length + " / " + docs.length;
        setActive(0, false);
    }

    function setActive(index, scroll) {
        active = index;
        var activeNode = null;
        list.querySelectorAll(".schwager-search-result").forEach(function (node) {
            var isActive = parseInt(node.dataset.index, 10) === index;
            node.classList.toggle("--active", isActive);
            node.setAttribute("aria-selected", isActive ? "true" : "false");
            if (isActive) {
                activeNode = node;
            }
        });
        if (activeNode) {
            input.setAttribute("aria-activedescendant", activeNode.id);
            if (scroll) {
                activeNode.scrollIntoView({ block: "nearest" });
            }
        } else {
            input.removeAttribute("aria-activedescendant");
        }
    }

    function highlight(text, terms) {
        var html = "";
        var cursor = 0;
        ranges(text, terms).forEach(function (range) {
            html += escape(text.slice(cursor, range[0]))
                + "<mark>" + escape(text.slice(range[0], range[1])) + "</mark>";
            cursor = range[1];
        });

        return html + escape(text.slice(cursor));
    }

    function ranges(text, terms) {
        if (terms.length === 0 || text === "") {
            return [];
        }
        var folded = fold(text);
        var found = [];
        terms.forEach(function (term) {
            var from = 0;
            var at;
            while ((at = folded.str.indexOf(term, from)) !== -1) {
                found.push([folded.starts[at], folded.ends[at + term.length - 1]]);
                from = at + term.length;
            }
        });
        found.sort(function (a, b) {
            return a[0] - b[0] || b[1] - a[1];
        });
        var merged = [];
        found.forEach(function (range) {
            var last = merged[merged.length - 1];
            if (last && range[0] <= last[1]) {
                last[1] = Math.max(last[1], range[1]);
            } else {
                merged.push(range.slice());
            }
        });

        return merged;
    }

    /**
     * Case and diacritic insensitive form of `text`, mapping each folded
     * char to the start and end of the original char it comes from.
     */
    function fold(text) {
        var str = "";
        var starts = [];
        var ends = [];
        var index = 0;
        for (var char of text) {
            var folded = char.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
            for (var i = 0; i < folded.length; i++) {
                starts.push(index);
                ends.push(index + char.length);
            }
            str += folded;
            index += char.length;
        }

        return { str: str, starts: starts, ends: ends };
    }

    function words(folded) {
        return folded.split(/[^\p{L}\p{N}\p{M}]+/u).filter(function (word) {
            return word !== "";
        });
    }

    function escape(text) {
        return String(text)
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;")
            .replace(/'/g, "&#39;");
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", init);
    } else {
        init();
    }
})();
