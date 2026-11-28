function normalizeViolationStatus(value) {
    const normalized = String(value || '').trim().toLowerCase();
    if (normalized.includes('selesai') || normalized.includes('sudah') || normalized.includes('done')) return 'selesai';
    if (normalized.includes('belum') || normalized.includes('pending') || normalized.includes('not yet')) return 'belum';
    if (normalized.includes('proses') || normalized.includes('process') || normalized.includes('sedang')) return 'proses';
    return 'belum';
}

function getViolationStatusLabel(value) {
    switch (normalizeViolationStatus(value)) {
        case 'selesai':
            return 'Sudah di proses';
        case 'proses':
            return 'Sedang di proses';
        default:
            return 'Belum di proses';
    }
}

function getViolationStatusClass(value) {
    switch (normalizeViolationStatus(value)) {
        case 'selesai':
            return 'status-badge status-done';
        case 'proses':
            return 'status-badge status-progress';
        default:
            return 'status-badge status-pending';
    }
}

function getViolationStatusStyle(value) {
    switch (normalizeViolationStatus(value)) {
        case 'selesai':
            return 'background:#dcfce7;color:#166534;';
        case 'proses':
            return 'background:#fef3c7;color:#92400e;';
        default:
            return 'background:#e5e7eb;color:#374151;';
    }
}

if (typeof module !== 'undefined') {
    module.exports = {
        normalizeViolationStatus,
        getViolationStatusLabel,
        getViolationStatusClass,
        getViolationStatusStyle
    };
}
