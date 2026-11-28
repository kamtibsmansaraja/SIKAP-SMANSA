(function () {
    const originalConsoleLog = console.log.bind(console);
    const originalConsoleWarn = console.warn.bind(console);
    const originalConsoleError = console.error.bind(console);

    window.DEBUG = false;

    window.log = function (...args) {
        if (window.DEBUG) {
            originalConsoleLog(...args);
        }
    };

    window.warn = function (...args) {
        if (window.DEBUG) {
            originalConsoleWarn(...args);
        }
    };

    window.error = function (...args) {
        if (window.DEBUG) {
            originalConsoleError(...args);
        }
    };

    console.log = function (...args) {
        if (window.DEBUG) {
            originalConsoleLog(...args);
        }
    };

    console.warn = function (...args) {
        if (window.DEBUG) {
            originalConsoleWarn(...args);
        }
    };

    console.error = function (...args) {
        if (window.DEBUG) {
            originalConsoleError(...args);
        }
    };
})();
