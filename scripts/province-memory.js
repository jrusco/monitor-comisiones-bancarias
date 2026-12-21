// Remembers the reader's province for the next page and the next visit.
// Storage can be blocked (private mode, settings): every call then does nothing.
(function () {
    const KEY = 'cc:provincia';
    window.provinceMemory = {
        get() {
            try {
                return window.localStorage.getItem(KEY);
            } catch (error) {
                return null;
            }
        },
        set(province) {
            try {
                window.localStorage.setItem(KEY, province);
            } catch (error) {
                // Not remembered; the page still works.
            }
        },
    };
})();
