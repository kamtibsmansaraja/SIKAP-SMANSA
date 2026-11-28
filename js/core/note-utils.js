I think it's a good idea to have a Y'all need to move. Oh, ah, y'all need I think I'm on now. Iya, berarti tadi Yang benar, di pas 1 berarti, berarti itu Ya, itu Oh, yeah.
    if (!record || typeof record !== 'object') return '';
    const note = record.note || record.keterangan || record.keteranganExternal || record.catatan || '';
    return String(note || '').trim();


function escapeHtml(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

if (typeof module !== 'undefined') {
    module.exports = { getDisplayNoteValue, escapeHtml };
}
