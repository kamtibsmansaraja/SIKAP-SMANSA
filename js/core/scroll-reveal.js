(() => {
    const selector = '.content > *, .content > section';
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (reducedMotion || !('IntersectionObserver' in window)) return;

    document.documentElement.classList.add('scroll-reveal-enabled');

    const observer = new IntersectionObserver(entries => {
        entries.forEach(entry => {
            if (!entry.isIntersecting) return;
            entry.target.classList.add('is-visible');
            observer.unobserve(entry.target);
        });
    }, { rootMargin: '0px 0px -48px 0px', threshold: 0.08 });

    const observeSections = root => {
        const observe = section => {
            if (section.hasAttribute('data-scroll-reveal')) return;
            section.setAttribute('data-scroll-reveal', '');
            observer.observe(section);
        };

        if (root.matches?.(selector)) observe(root);
        root.querySelectorAll?.(selector).forEach(observe);
    };

    document.querySelectorAll('.content').forEach(observeSections);

    const mutationObserver = new MutationObserver(records => {
        records.forEach(record => record.addedNodes.forEach(node => {
            if (node.nodeType === Node.ELEMENT_NODE) observeSections(node);
        }));
    });
    document.querySelectorAll('.content').forEach(content => {
        mutationObserver.observe(content, { childList: true, subtree: true });
    });
})();
