// ==UserScript==
// @name         Audiobookshelf → LibGen + Anna’s Archive Search Buttons 1.5
// @namespace    audiobookshelf-libgen-annas
// @version      1.6
// @description  Adds LibGen & Anna’s Archive buttons beside Play if Read button is missing
// @match        https://*/audiobookshelf/item/*
// @grant        none
// ==/UserScript==

(function () {
    'use strict';

    const wait = setInterval(() => {
        const titleDiv = document.querySelector('#item-page-wrapper h1 > div');
        const btnContainer = document.querySelector('.flex.items-center.justify-center.md\\:justify-start.pt-4');
        if (!titleDiv || !titleDiv.textContent.trim() || !btnContainer) return;

        // Detect "Read" button via icon content
        const readExists = [...btnContainer.querySelectorAll('button.abs-btn span.material-symbols')]
            .some(span => span.textContent.trim() === 'auto_stories');
        if (readExists) return;

        clearInterval(wait);

        const title = titleDiv.textContent.trim();
        const query = encodeURIComponent(title);

        function makeBtn(text, url) {
            const btn = document.createElement('a');
            btn.href = url;
            btn.target = '_blank';
            btn.className = 'abs-btn rounded-md shadow-md relative border border-gray-600 flex items-center h-9 mr-2 text-white bg-info text-sm py-1 px-4';
            btn.textContent = text;
            return btn;
        }

        const libgenUrl = `https://libgen.is/search.php?req=${query}&open=0&res=25&view=simple&phrase=1&column=def`;
        const annaUrl = `https://annas-archive.org/search?index=&page=1&q=${query}&display=&ext=epub&sort=`;

        const spacer = document.createElement('div');
        spacer.className = 'mr-3';

        const libgenBtn = makeBtn('🔎 LibGen', libgenUrl);
        const annaBtn = makeBtn('🔎 Anna’s Archive', annaUrl);

        btnContainer.appendChild(spacer);
        btnContainer.appendChild(libgenBtn);
        btnContainer.appendChild(annaBtn);
    }, 400);
})();
