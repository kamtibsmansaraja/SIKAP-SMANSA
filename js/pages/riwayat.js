// ========================================
// KAMTIB SMANSA - History Table Logic
// ========================================

let allLogs = [];

function normalizeViolationStatus(value) {
    const normalized = String(value || '').trim().toLowerCase();
    if (normalized.includes('selesai') || normalized.includes('sudah') || normalized.includes('done')) return 'selesai';
    if (normalized.includes('belum') || normalized.includes('pending') || normalized.includes('not yet')) return 'belum';
    if (normalized.includes('proses') || normalized.includes('process') || normalized.includes('sedang')) return 'proses';
    return 'belum';
}

function getViolationStatusLabel(value) {
    switch (normalizeViolationStatus(value)) {
        case 'selesai': return 'Sudah di proses';
        case 'proses': return 'Sedang di proses';
        default: return 'Belum di proses';
    }
}

function getViolationStatusStyle(value) {
    switch (normalizeViolationStatus(value)) {
        case 'selesai': return 'background:#dcfce7;color:#166534;';
        case 'proses': return 'background:#fef3c7;color:#92400e;';
        default: return 'background:#e5e7eb;color:#374151;';
    }
}

function getActionIndicator(log) {
    const status = normalizeViolationStatus(log?.processing_status || log?.status || 'belum');
    if (status === 'selesai') {
        return '<span title="Sudah selesai" style="display:inline-block;width:10px;height:10px;border-radius:50%;background:#22c55e;box-shadow:0 0 0 2px rgba(34,197,94,0.2);"></span>';
    }

    const dateValue = log?.date || '';
    if (!dateValue) {
        return '<span title="Belum diproses" style="display:inline-block;width:10px;height:10px;border-radius:50%;background:#9ca3af;box-shadow:0 0 0 2px rgba(156,163,175,0.2);"></span>';
    }

    const parsedDate = new Date(dateValue);
    if (Number.isNaN(parsedDate.getTime())) {
        return '<span title="Belum diproses" style="display:inline-block;width:10px;height:10px;border-radius:50%;background:#9ca3af;box-shadow:0 0 0 2px rgba(156,163,175,0.2);"></span>';
    }

    const now = new Date();
    const diffDays = Math.floor((now.getTime() - parsedDate.getTime()) / (1000 * 60 * 60 * 24));
    if (diffDays >= 7) {
        return '<span title="Lewat 1 minggu, tahap penindakan lanjutan" style="display:inline-block;width:10px;height:10px;border-radius:50%;background:#ef4444;box-shadow:0 0 0 2px rgba(239,68,68,0.2);"></span>';
    }

    return '<span title="Baru masuk, tahap penindakan awal" style="display:inline-block;width:10px;height:10px;border-radius:50%;background:#9ca3af;box-shadow:0 0 0 2px rgba(156,163,175,0.2);"></span>';
}

function getDisplayNoteValue(record) {
    if (!record || typeof record !== 'object') return '';
    const note = record.note || record.keterangan || record.keteranganExternal || record.catatan || '';
    return String(note || '').trim();
}

function escapeHtml(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function formatDate(value) {
    if (!value && value !== 0) return '-';
    const date = typeof value === 'number'
        ? new Date(value)
        : new Date(String(value).trim());
    if (Number.isNaN(date.getTime())) {
        return String(value);
    }
    return date.toLocaleDateString('id-ID', {
        day: '2-digit',
        month: 'long',
        year: 'numeric'
    });
}

function formatDateTime(value, timeValue = '') {
    const dateLabel = formatDate(value);
    if (dateLabel === '-' || !timeValue) return dateLabel;
    const match = String(timeValue).trim().match(/^(\d{1,2}):(\d{2})/);
    return match ? `${dateLabel}, ${String(match[1]).padStart(2, '0')}:${match[2]}` : dateLabel;
}

let filteredLogs = [];
let currentPage = 1;
const itemsPerPage = 10;
let serverPaginationActive = false;
let serverTotalLogs = 0;
let historyLoadToken = 0;
let applyingServerPage = false;
let historyFilterTimer = null;
let realtimeUnsubscribers = []; // Track real-time listeners for cleanup
// Editing state
let currentEditOriginal = null;
let editDirty = false;
let currentEditViolations = [];
let isSavingEdit = false;

function getLogOfficer(log) {
    if (!log || typeof log !== 'object') return '';
    return String(log.officer || log.petugas || log.penindak || log.nama_petugas || '').trim();
}

function setupEditOfficerSearch() {
    const input = document.getElementById('editOfficer');
    const suggestions = document.getElementById('editOfficerSuggestions');
    if (!input || !suggestions || typeof loadOfficerNames !== 'function') return;

    const render = async () => {
        let officerData = window.KAMTIB_OFFICER_DATA || null;
        if (!officerData) {
            officerData = await loadOfficerNames().catch(() => null);
            window.KAMTIB_OFFICER_DATA = officerData;
        }
        const user = getCurrentUser();
        const options = buildOfficerNameOptions(user, officerData);
        const query = input.value.trim().toLowerCase();
        const matches = options.filter(name => String(name).toLowerCase().includes(query)).slice(0, 15);
        suggestions.innerHTML = '';
        matches.forEach(name => {
            const item = document.createElement('li');
            item.textContent = name;
            item.dataset.value = name;
            item.style.cssText = 'padding:8px 10px;cursor:pointer;background:#fff;border-bottom:1px solid #f3f4f6;';
            item.addEventListener('mousedown', event => event.preventDefault());
            item.addEventListener('click', () => {
                input.value = name;
                suggestions.innerHTML = '';
                suggestions.style.display = 'none';
                markEditDirty();
            });
            suggestions.appendChild(item);
        });
        suggestions.style.display = matches.length ? 'block' : 'none';
    };

    input.addEventListener('focus', render);
    input.addEventListener('input', render);
    input.addEventListener('blur', () => setTimeout(() => { suggestions.style.display = 'none'; }, 150));
}

// Helper: apakah user boleh mengubah data (Administrator, Admin, Petugas, atau Wali)
function canModify(user) {
    if (!user || !user.role) return false;
    const role = String(user.role).toLowerCase().trim();

    if (!role) return false;

    return role === 'administrator'
        || role === 'admin'
        || role.includes('administrator')
        || role.includes('admin')
        || role.includes('petugas')
        || role.includes('kamtib')
        || role.includes('guru bk');
}

function canEdit(user) {
    if (!user || !user.role) return false;
    const role = String(user.role).toLowerCase().trim();

    if (!role) return false;

    return canModify(user)
        || role.includes('wali kelas')
        || role.includes('walikelas')
        || role.includes('guru wali')
        || role.includes('guruwali')
        || role.includes('admin kelas');
}

function canDelete(user, log) {
    if (!user || !user.role) return false;
    if (canModify(user)) return true;

    if (!log) return false;
    if (!hasWaliAccessRole(user.role)) return false;

    return matchesVisibleLog(log, user);
}

function studentClassToDisplay(studentClass) {
    if (!studentClass) return '';
    const v = String(studentClass).trim();
    if (!v) return '';
    if (/^10/i.test(v)) return v.replace(/^10/i, 'X');
    if (/^11/i.test(v)) return v.replace(/^11/i, 'XI');
    if (/^12/i.test(v)) return v.replace(/^12/i, 'XII');
    return v;
}

// ========================================
// INITIALIZE
// ========================================

async function initHistory() {
    setupEditOfficerSearch();
    setupFilters();
    await loadData();

    // Listen for log updates via localStorage changes (same browser, cross-tab)
    const storageHandler = async (event) => {
        if (!event || !event.key) return;
        if (event.key === 'kamtib_logs' || event.key === 'kamtib_logs_update' || event.key === 'kamtib_DATA_PELANGGARAN') {
            console.log('[Riwayat] LocalStorage log update detected, reloading logs...');
            await loadData(currentPage);
        }
    };
    window.addEventListener('storage', storageHandler);
    realtimeUnsubscribers.push(() => window.removeEventListener('storage', storageHandler));
}

// ========================================
// LOAD DATA
// ========================================

function getLogTimestamp(item) {
    if (!item) return 0;
    if (item.timestamp) {
        const timestamp = Number(item.timestamp);
        if (!Number.isNaN(timestamp)) return timestamp;
        const parsedTimestamp = new Date(item.timestamp);
        if (!Number.isNaN(parsedTimestamp.getTime())) return parsedTimestamp.getTime();
    }
    const datePart = item.date || item.tanggal || '';
    const timePart = item.time || item.waktu || '';
    const parsedDate = new Date((datePart ? datePart : '') + (timePart ? `T${timePart}` : ''));
    if (!Number.isNaN(parsedDate.getTime())) return parsedDate.getTime();
    const fallbackDate = new Date(datePart || '').getTime();
    return Number.isNaN(fallbackDate) ? 0 : fallbackDate;
}

function applyLogsToView(logs) {
    let normalizedLogs = Array.isArray(logs) ? logs : [];

    const seenLogs = new Set();
    normalizedLogs = normalizedLogs.filter(log => {
        if (!log) return false;
        const key = log.id != null
            ? `id:${log.id}`
            : [
                log.student_name || log.nama_siswa || log.namaSiswa || log.nama || '',
                log.class || log.kelas || '',
                log.violation_name || log.pelanggaran || '',
                log.date || log.tanggal || '',
                log.time || log.waktu || '',
                log.points ?? log.poin ?? ''
            ].join('|').toLowerCase();
        if (seenLogs.has(key)) return false;
        seenLogs.add(key);
        return true;
    }).map((log, idx) => {
        if (!log) return log;
        const violationName = log.violation_name || log.pelanggaran || '';
        if (violationName) {
            log.violation_name = typeof window.formatViolationName === 'function'
                ? window.formatViolationName(violationName)
                : String(violationName).replace(/^(\s*)(\p{L})/u, (match, whitespace, letter) => `${whitespace}${letter.toLocaleUpperCase('id-ID')}`);
        }
        const officer = getLogOfficer(log);
        if (officer && !log.officer) log.officer = officer;
        if (!log.id) {
            const base = log.timestamp ? String(new Date(log.timestamp).getTime()) : String(Date.now());
            log.id = 'legacy_' + base + '_' + idx;
        }
        return log;
    });

    allLogs = normalizedLogs;
    allLogs.sort((a, b) => getLogTimestamp(b) - getLogTimestamp(a));
    filteredLogs = [...allLogs];

    const classSelect = document.getElementById('filterClass');
    if (classSelect) {
        const classes = [...new Set(allLogs.map(log => log.class || log.kelas || '').filter(Boolean))].sort();
        classSelect.innerHTML = '<option value="">Semua Kelas</option>';
        classes.forEach(className => {
            const option = document.createElement('option');
            option.value = className;
            option.textContent = studentClassToDisplay(className) || className;
            classSelect.appendChild(option);
        });
    }

    applyFilters();
}

async function refreshLogsFromServer() {
    try {
        const mongoApi = (typeof window !== 'undefined' && window.MongoDBAPI) || (typeof MongoDBAPI !== 'undefined' ? MongoDBAPI : null);
        if (!mongoApi || typeof mongoApi.getLogs !== 'function') return null;

        const result = await Promise.race([
            mongoApi.getLogs(),
            new Promise((_, reject) => setTimeout(() => reject(new Error('History logs timeout')), 1800))
        ]);

        const remoteLogs = Array.isArray(result) ? result : (result && Array.isArray(result.data) ? result.data : []);
        if (Array.isArray(remoteLogs) && remoteLogs.length) {
            applyLogsToView(remoteLogs);
            if (typeof localStorage !== 'undefined') {
                localStorage.setItem('kamtib_logs', JSON.stringify(remoteLogs));
            }
            if (typeof DBStorage !== 'undefined' && typeof DBStorage.setLogs === 'function') {
                await DBStorage.setLogs(remoteLogs);
            }
        }
        return remoteLogs;
    } catch (error) {
        console.warn('Background history refresh failed:', error);
        return null;
    }
}

async function loadData(page = currentPage) {
    const requestToken = ++historyLoadToken;
    const targetPage = Math.max(1, Number(page) || 1);
    const filters = getHistoryFilters();
    let pageQueryFailed = false;

    try {
        if (typeof DBStorage !== 'undefined' && typeof DBStorage.getLogsPage === 'function') {
            try {
                const result = await DBStorage.getLogsPage({
                    page: targetPage,
                    pageSize: itemsPerPage,
                    filters,
                    user: getCurrentUser()
                });

                if (requestToken !== historyLoadToken) return;
                if (result && Array.isArray(result.data)) {
                    serverPaginationActive = true;
                    serverTotalLogs = Number(result.total) || 0;
                    currentPage = targetPage;
                    applyingServerPage = true;
                    applyLogsToView(result.data);
                    applyingServerPage = false;
                    currentPage = targetPage;
                    displayTable();
                    return;
                }
            } catch (pageError) {
                applyingServerPage = false;
                pageQueryFailed = true;
                console.warn('Paged history query failed:', pageError);
            }
        }

        if (requestToken !== historyLoadToken) return;
        serverPaginationActive = false;
        serverTotalLogs = 0;
        let logs = [];
        let renderedCachedLogs = false;
        let shouldApplyLogs = false;
        try {
            const rawLogs = typeof localStorage !== 'undefined' ? localStorage.getItem('kamtib_logs') : null;
            const cachedLogs = rawLogs ? JSON.parse(rawLogs) : null;
            if (Array.isArray(cachedLogs) && cachedLogs.length) {
                logs = cachedLogs;
                applyLogsToView(logs);
                renderedCachedLogs = true;
            }
        } catch (error) {
            console.warn('Local history cache could not be loaded:', error);
        }

        if (pageQueryFailed) {
            if (!renderedCachedLogs) applyLogsToView([]);
            return;
        }

        if (typeof DBStorage !== 'undefined' && typeof DBStorage.getLogsPage !== 'function' && typeof DBStorage.getLogs === 'function') {
            try {
                const remoteLogs = await DBStorage.getLogs();
                if (Array.isArray(remoteLogs) && remoteLogs.length) {
                    logs = remoteLogs;
                    shouldApplyLogs = true;
                }
            } catch (error) {
                console.warn('Remote history load failed, using local cache:', error);
            }
        }

        if ((!logs || !logs.length) && typeof SpreadsheetAPI !== 'undefined') {
            const result = await SpreadsheetAPI.getLogs();
            logs = Array.isArray(result) ? result : (result.data || []);
            shouldApplyLogs = true;
        }

        if (shouldApplyLogs || !renderedCachedLogs) applyLogsToView(logs);
    } catch(error) {
        console.error('Error loading data:', error);
    }
}

function getHistoryFilters() {
    return {
        search: document.getElementById('searchInput')?.value.trim() || '',
        className: document.getElementById('filterClass')?.value || '',
        dateFrom: document.getElementById('filterDateStart')?.value || '',
        dateTo: document.getElementById('filterDateEnd')?.value || ''
    };
}

// ========================================
// SETUP FILTERS
// ========================================

function setupFilters() {
    const searchInput = document.getElementById('searchInput');
    const filterClass = document.getElementById('filterClass');
    const filterDateStart = document.getElementById('filterDateStart');
    const filterDateEnd = document.getElementById('filterDateEnd');
    
    if (searchInput) {
        searchInput.addEventListener('input', applyFilters);
    }
    
    if (filterClass) {
        filterClass.addEventListener('change', applyFilters);
    }
    
    if (filterDateStart) {
        filterDateStart.addEventListener('change', applyFilters);
    }

    if (filterDateEnd) {
        filterDateEnd.addEventListener('change', applyFilters);
    }
}

// ========================================
// APPLY FILTERS
// ========================================

function applyFilters() {
    if (serverPaginationActive && !applyingServerPage) {
        currentPage = 1;
        clearTimeout(historyFilterTimer);
        historyFilterTimer = setTimeout(() => loadData(1), 250);
        return;
    }

    const searchValue = document.getElementById('searchInput')?.value.toLowerCase() || '';
    const classValue = document.getElementById('filterClass')?.value || '';
    const dateStartValue = document.getElementById('filterDateStart')?.value || '';
    const dateEndValue = document.getElementById('filterDateEnd')?.value || '';
    const user = getCurrentUser();
    const baseLogs = user && hasWaliAccessRole(user.role)
        ? allLogs.filter(log => isLogInSameClass(log, user))
        : allLogs;
    
    filteredLogs = baseLogs.filter(log => {
        const logClass = log.class || log.kelas || '';
        const matchSearch = !searchValue || String(log.student_name || log.student || log.nama || '').toLowerCase().includes(searchValue);
        const matchClass = !classValue || logClass === classValue;

        const logDate = log.date ? new Date(log.date) : null;
        const hasStartDate = Boolean(dateStartValue);
        const hasEndDate = Boolean(dateEndValue);
        let matchDate = true;

        if (hasStartDate && logDate) {
            const startDate = new Date(dateStartValue);
            startDate.setHours(0,0,0,0);
            matchDate = matchDate && logDate >= startDate;
        }

        if (hasEndDate && logDate) {
            const endDate = new Date(dateEndValue);
            endDate.setHours(23,59,59,999);
            matchDate = matchDate && logDate <= endDate;
        }

        if (hasStartDate && !logDate) {
            matchDate = false;
        }
        
        return matchSearch && matchClass && matchDate;
    });
    
    currentPage = 1;
    displayTable();
}

// ========================================
// DISPLAY TABLE
// ========================================

function displayTable() {
    const tbody = document.getElementById('tableBody');
    const user = getCurrentUser();
    
    if (filteredLogs.length === 0) {
        tbody.innerHTML = `
            <tr>
                <td colspan="9" class="text-center">
                    <div class="empty-state">
                        <div class="empty-icon" aria-hidden="true"></div>
                        <p style="color: var(--text-light);">Tidak ada data pelanggaran</p>
                    </div>
                </td>
            </tr>
        `;
        updatePagination();
        return;
    }
    
    const sorted = filteredLogs;
    
    // Pagination
    const startIndex = (currentPage - 1) * itemsPerPage;
    const endIndex = startIndex + itemsPerPage;
    const pageItems = serverPaginationActive ? sorted : sorted.slice(startIndex, endIndex);
    
    // Generate rows
    let html = '';
    pageItems.forEach((log, index) => {
        const date = formatDateTime(log.date, log.time || log.waktu);
        const canEditRow = canEdit(user);
        const canDeleteRow = canDelete(user, log);
        const safeId = JSON.stringify(log.id);
        const editBtn = canEditRow
            ? `<button class="action-btn action-edit" onclick='editLog(${safeId})'><i class="fas fa-edit"></i> Edit</button>`
            : `<button class="action-btn action-edit" disabled title="Hanya Administrator, Petugas, Guru BK, atau Wali yang berwenang"><i class="fas fa-edit"></i> Edit</button>`;

        const delBtn = canDeleteRow
            ? `<button class="action-btn action-delete" onclick='deleteLog(${safeId})'><i class="fas fa-trash"></i> Hapus</button>`
            : `<button class="action-btn action-delete" disabled title="Hanya Administrator, Petugas, Guru BK, atau Wali yang berwenang"><i class="fas fa-trash"></i> Hapus</button>`;

        const noteValue = getDisplayNoteValue(log);
        const noteCell = noteValue
            ? `<span title="${escapeHtml(noteValue)}">${escapeHtml(noteValue)}</span>`
            : '<span style="color: var(--text-light);">-</span>';
        const statusValue = log.processing_status || log.status || 'belum';
        const statusLabel = getViolationStatusLabel(statusValue);
        const statusStyle = getViolationStatusStyle(statusValue);

        html += `
            <tr>
                <td>${date}</td>
                <td><strong>${log.student_name || '-'}</strong></td>
                <td>${studentClassToDisplay(log.class || log.kelas || log['kelas'] || log.tingkat || log.grade || '') || '-'}</td>
                <td>${log.violation_name || '-'}</td>
                <td><span class="badge badge-danger">${log.points || 0}</span></td>
                    <td class="col-officer" title="${escapeHtml(getLogOfficer(log) || '-')}">${escapeHtml(getLogOfficer(log) || '-')}</td>
                <td class="col-note">${noteCell}</td>
                <td class="col-status">
                    <div style="display:flex; flex-direction:column; gap:6px; align-items:flex-start;">
                        <div style="display:flex; align-items:center; gap:8px;">
                            ${getActionIndicator(log)}
                            <select class="form-control" style="min-width:155px;" onchange="updateViolationStatus('${log.id}', this.value)">
                            <option value="belum" ${statusValue === 'belum' ? 'selected' : ''}>Belum di proses</option>
                            <option value="proses" ${statusValue === 'proses' ? 'selected' : ''}>Sedang di proses</option>
                            <option value="selesai" ${statusValue === 'selesai' ? 'selected' : ''}>Sudah di proses</option>
                        </select>
                        </div>
                        <span class="badge" style="${statusStyle}">${statusLabel}</span>
                    </div>
                </td>
                <td>
                    <div class="table-actions">
                        ${editBtn}
                        ${delBtn}
                    </div>
                </td>
            </tr>
        `;
    });
    
    tbody.innerHTML = html;
    // Initialize custom selects for dynamically inserted rows (prevents native mobile select popup)
    try { if (window.initCustomSelects) window.initCustomSelects(); } catch (e) { /* ignore */ }
    updatePagination();
}

// ========================================
// UPDATE PAGINATION
// ========================================

async function updateViolationStatus(logId, value) {
    const logIndex = allLogs.findIndex(log => String(log.id) === String(logId));
    if (logIndex === -1) return;

    allLogs[logIndex].processing_status = value;
    allLogs[logIndex].status = value;

    if (typeof DBStorage !== 'undefined' && typeof DBStorage.updateLogStatus === 'function') {
        try {
            await DBStorage.updateLogStatus(logId, value);
        } catch (error) {
            console.warn('Failed to sync status update', error);
        }
    } else {
        const cached = JSON.parse(localStorage.getItem('kamtib_logs') || '[]');
        const cachedIndex = Array.isArray(cached) ? cached.findIndex(log => String(log.id) === String(logId)) : -1;
        if (cachedIndex >= 0) cached[cachedIndex] = { ...cached[cachedIndex], ...allLogs[logIndex] };
        else if (Array.isArray(cached)) cached.push(allLogs[logIndex]);
        localStorage.setItem('kamtib_logs', JSON.stringify(cached));
    }

    displayTable();
}

function updatePagination() {
    const totalPages = Math.ceil((serverPaginationActive ? serverTotalLogs : filteredLogs.length) / itemsPerPage);
    const info = document.getElementById('paginationInfo');
    const controls = document.getElementById('paginationControls');
    
    if (!info || !controls) return;

    info.textContent = '';
    info.style.display = 'none';
    controls.style.marginLeft = 'auto';
    controls.style.marginRight = 'auto';
    controls.style.gap = '6px';
    
    let html = '';
    
    if (currentPage > 1) {
        html += `<button onclick="goToPage(${currentPage - 1})" class="btn btn-sm btn-secondary" aria-label="Halaman sebelumnya" title="Halaman sebelumnya">&lsaquo;</button>`;
    }

    const firstPage = totalPages <= 2
        ? 1
        : Math.min(Math.max(1, currentPage), totalPages - 1);
    const lastPage = Math.min(totalPages, firstPage + 1);

    for (let i = firstPage; i <= lastPage; i++) {
        if (i === currentPage) {
            html += `<button class="btn btn-sm btn-primary" disabled>${i}</button>`;
        } else {
            html += `<button onclick="goToPage(${i})" class="btn btn-sm btn-secondary">${i}</button>`;
        }
    }
    
    if (currentPage < totalPages) {
        html += `<button onclick="goToPage(${currentPage + 1})" class="btn btn-sm btn-secondary" aria-label="Halaman berikutnya" title="Halaman berikutnya">&rsaquo;</button>`;
    }
    
    controls.innerHTML = html;
}

// ========================================
// GO TO PAGE
// ========================================

function goToPage(page) {
    if (serverPaginationActive) {
        loadData(page);
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
    }
    currentPage = page;
    displayTable();
    window.scrollTo({ top: 0, behavior: 'smooth' });
}

// ========================================
// EDIT LOG
// ========================================

function editLog(logId) {
    const user = getCurrentUser();
    
    if (!canEdit(user)) {
        Swal.fire('Error', 'Hanya Administrator, Petugas, Guru BK, atau wali yang berwenang yang bisa mengedit data', 'error');
        return;
    }
    
    const log = allLogs.find(l => String(l.id) === String(logId));
    if (!log) return;
    
    // Fill modal
    document.getElementById('editId').value = log.id;
    document.getElementById('editStudent').value = log.student_name || '';
    document.getElementById('editNote').value = log.note || '';
    document.getElementById('editDate').value = log.date || '';
    document.getElementById('editTime').value = log.time || log.waktu || '';
    document.getElementById('editClass').value = log.class || '';
    document.getElementById('editOfficer').value = getLogOfficer(log);
    
    // store original copy for cancel
    try {
        currentEditOriginal = JSON.parse(JSON.stringify(log));
    } catch (e) {
        currentEditOriginal = Object.assign({}, log);
    }
    editDirty = false;
    
    // Load violation options (use async/await style, with fallback)
    (async () => {
        const select = document.getElementById('editViolation');
        const list = document.getElementById('editViolationsList');
        if (list) list.innerHTML = '';

        let violations = [];
        try {
            const supabaseUrl = typeof window !== 'undefined' ? window.SUPABASE_URL : '';
            const supabaseKey = typeof window !== 'undefined'
                ? (window.SUPABASE_ANON_KEY || window.SUPABASE_PUBLISHABLE_KEY)
                : '';
            if (supabaseUrl && supabaseKey && typeof fetch === 'function') {
                const response = await fetch(
                    `${supabaseUrl}/rest/v1/DATA_POIN_PELANGGARAN?select=pelanggaran,poin,kategori,nama_pelanggaran&limit=500`,
                    { headers: { apikey: supabaseKey } }
                );
                if (response.ok) {
                    const rows = await response.json();
                    if (Array.isArray(rows)) violations = rows;
                }
            }
        } catch (e) {
            console.warn('Failed to load master poin pelanggaran from Supabase:', e && e.message ? e.message : e);
        }

        if (!violations.length) {
            try {
                const client = (typeof window !== 'undefined' && window.supabaseClient)
                    || (typeof supabaseClient !== 'undefined' ? supabaseClient : null);
                if (client && typeof client.from === 'function') {
                    const result = await client.from('DATA_POIN_PELANGGARAN').select('pelanggaran,poin,kategori,nama_pelanggaran').limit(500);
                    if (!result.error && Array.isArray(result.data)) violations = result.data;
                }
            } catch (e) {
                console.warn('Failed to load master poin pelanggaran from Supabase client:', e && e.message ? e.message : e);
            }
        }

        if (!violations.length) {
            try {
                if (typeof DBStorage !== 'undefined' && typeof DBStorage.getViolations === 'function') {
                    violations = await DBStorage.getViolations() || [];
                }
            } catch (e) {
                console.warn('Failed to load fallback pelanggaran from DBStorage:', e && e.message ? e.message : e);
                violations = [];
            }
        }

        if (!violations.length && Array.isArray(window.violationOptions)) {
            violations = window.violationOptions;
        }

        if (!violations.length && typeof SpreadsheetAPI !== 'undefined') {
            try {
                const res = await SpreadsheetAPI.getPelanggaran();
                violations = (res && res.data) ? res.data : [];
            } catch (e) {
                console.warn('Failed to load pelanggaran from SpreadsheetAPI:', e && e.message ? e.message : e);
            }
        }

        const violationGroups = new Map();
        (Array.isArray(violations) ? violations : []).forEach((item, index) => {
            const id = item.id ?? item.ID ?? item.kode ?? item.kode_pelanggaran ?? index + 1;
            const name = item.name || item.nama || item.jenis_pelanggaran || item.JENIS_PELANGGARAN || item['Jenis Pelanggaran'] || item.Pelanggaran || item.pelanggaran || '';
            if (!name) return;
            const points = Number(item.points ?? item.poin ?? item.POIN ?? item.point ?? item['Poin Pelanggaran'] ?? 0);
            const detailValue = item.details ?? item.detail ?? item.DETAILS ?? item.DETAIL ?? '';
            const details = (Array.isArray(detailValue) ? detailValue : String(detailValue).split(/[,;\r\n]+/))
                .map(detail => String(detail || '').trim())
                .filter(Boolean);
            const groupKey = String(name).trim().toLocaleLowerCase('id-ID');
            let group = violationGroups.get(groupKey);
            if (!group) {
                group = { id, name: String(name).trim(), points: Number.isFinite(points) ? points : 0, details: [] };
                violationGroups.set(groupKey, group);
            }
            details.forEach(detail => {
                if (!group.details.some(existing => existing.toLocaleLowerCase('id-ID') === detail.toLocaleLowerCase('id-ID'))) {
                    group.details.push(detail);
                }
            });
            if (!group.points && points) group.points = points;
        });

        violations = [...violationGroups.values()].flatMap(group => group.details.length
            ? group.details.map((name, index) => ({
                id: `${group.id}::detail:${index}`,
                masterId: group.id,
                parentName: group.name,
                name,
                points: group.points
            }))
            : [{ id: group.id, masterId: group.id, name: group.name, points: group.points }]
        );
        currentEditViolations = violations;
        const selectedIds = String(log.violation_id || '').split(',').map(value => value.trim()).filter(Boolean);
        const selectedNames = String(log.violation_name || '').split(',').map(value => value.trim().toLowerCase()).filter(Boolean);
        const selectedRecords = Array.isArray(log.violations) ? log.violations : [];
        const selected = violations.filter(item => item.parentName
            ? (selectedRecords.length
                ? selectedRecords.some(record => String(record.id) === String(item.masterId)
                    && String(record.name || '').trim().toLowerCase() === item.name.trim().toLowerCase())
                : selectedNames.includes(item.name.trim().toLowerCase()))
            : selectedIds.includes(String(item.masterId)) || selectedNames.includes(item.name.trim().toLowerCase())
        );
        const selectedViolationIds = new Set(selected.map(item => String(item.id)));

        if (select) select.value = [...selectedViolationIds].join(',');
        if (list) {
            if (!violations.length) {
                list.textContent = 'Daftar pelanggaran tidak tersedia.';
            } else {
                const renderViolationOptions = (query = '') => {
                    list.innerHTML = '';
                    const normalizedQuery = String(query).trim().toLowerCase();
                    const visibleViolations = violations.filter(v => !normalizedQuery
                        || String(v.name).toLowerCase().includes(normalizedQuery)
                        || String(v.parentName || '').toLowerCase().includes(normalizedQuery));
                    if (!visibleViolations.length) {
                        list.textContent = 'Pelanggaran tidak ditemukan.';
                        return;
                    }
                    let renderedGroup = null;
                    visibleViolations.forEach(v => {
                    const groupKey = v.parentName ? String(v.masterId) : null;
                    if (groupKey !== renderedGroup) {
                        renderedGroup = groupKey;
                        if (v.parentName) {
                            const groupTitle = document.createElement('div');
                            groupTitle.className = 'edit-violation-group-title';
                            groupTitle.textContent = v.parentName;
                            list.appendChild(groupTitle);
                        }
                    }
                    const label = document.createElement('label');
                    label.className = 'edit-violation-option';
                    if (v.parentName) label.classList.add('edit-violation-sub-option');
                    const checkbox = document.createElement('input');
                    checkbox.type = 'checkbox';
                    checkbox.value = v.id;
                    checkbox.checked = selectedViolationIds.has(String(v.id));
                    checkbox.style.marginRight = '8px';
                    checkbox.addEventListener('change', () => {
                        if (checkbox.checked) selectedViolationIds.add(String(v.id));
                        else selectedViolationIds.delete(String(v.id));
                        const checked = violations.filter(item => selectedViolationIds.has(String(item.id)));
                        if (select) select.value = [...selectedViolationIds].join(',');
                        document.getElementById('editPoint').value = checked.reduce((sum, item) => sum + Number(item.points || 0), 0);
                        markEditDirty();
                    });
                    label.appendChild(checkbox);
                    label.appendChild(document.createTextNode(`${v.name} (${v.points} poin)`));
                    list.appendChild(label);
                    });
                };
                renderViolationOptions();
                const searchInput = document.getElementById('editViolationSearch');
                if (searchInput) {
                    searchInput.value = '';
                    searchInput.oninput = () => renderViolationOptions(searchInput.value);
                }
            }
        }
        document.getElementById('editPoint').value = selected.reduce((sum, item) => sum + Number(item.points || 0), 0);
    })();
    
    // Disable save until change
    const saveBtn = document.getElementById('editSaveBtn');
    if (saveBtn) saveBtn.disabled = true;

    // Attach change listeners to mark dirty (use assignment to avoid stacking)
    const fields = ['editStudent','editNote','editDate','editTime','editClass','editOfficer'];
    fields.forEach(id => {
        const el = document.getElementById(id);
        if (!el) return;
        if (id === 'editViolation') {
            // do not overwrite existing onchange handler (setPointFromSelected), add listener instead
            el.addEventListener('change', markEditDirty);
        } else {
            el.oninput = markEditDirty;
            el.onchange = markEditDirty;
        }
    });

    // Show modal
    document.getElementById('editModal').classList.add('show');
}

// ========================================
// SAVE EDIT
// ========================================

async function saveEdit() {
    if (isSavingEdit) return;
    isSavingEdit = true;
    const saveButton = document.getElementById('editSaveBtn');
    if (saveButton) saveButton.disabled = true;

    const id = document.getElementById('editId').value;
    const violationIds = (document.getElementById('editViolation')?.value || '').split(',').map(value => value.trim()).filter(Boolean);
    const note = document.getElementById('editNote').value;
    const date = document.getElementById('editDate') ? document.getElementById('editDate').value : '';
    const time = document.getElementById('editTime') ? document.getElementById('editTime').value : '';
    const studentName = document.getElementById('editStudent') ? document.getElementById('editStudent').value : '';
    const studentClass = document.getElementById('editClass') ? document.getElementById('editClass').value : '';
    const officer = document.getElementById('editOfficer') ? document.getElementById('editOfficer').value.trim() : '';

    try {
        Swal.fire({
            title: 'Menyimpan...',
            allowOutsideClick: false,
            didOpen: () => Swal.showLoading()
        });

        const logIndex = allLogs.findIndex(log => String(log.id) === String(id));
        if (logIndex === -1) throw new Error('Log not found');

        const selectedViolations = currentEditViolations.filter(item => violationIds.includes(String(item.id)));
        allLogs[logIndex].violation_id = selectedViolations.map(item => item.masterId || item.id).join(',');
        allLogs[logIndex].violation_name = window.formatViolationName(
            selectedViolations.map(item => item.name).join(', ')
        );
        allLogs[logIndex].points = selectedViolations.reduce((sum, item) => sum + Number(item.points || 0), 0);
        allLogs[logIndex].violations = selectedViolations.map(item => ({ id: item.masterId || item.id, name: item.name, points: item.points }));
        allLogs[logIndex].note = note;
        allLogs[logIndex].catatan = note;
        allLogs[logIndex].date = date;
        allLogs[logIndex].time = time;
        allLogs[logIndex].student_name = studentName;
        allLogs[logIndex].class = studentClass;
        allLogs[logIndex].officer = officer;
        allLogs[logIndex].petugas = officer;

        let syncWarning = '';
        if (typeof DBStorage !== 'undefined' && typeof DBStorage.updateLog === 'function') {
            try {
                await DBStorage.updateLog(allLogs[logIndex]);
            } catch (syncError) {
                syncWarning = syncError && syncError.message ? syncError.message : 'Sinkronisasi database gagal';
                console.warn('Edit tersimpan di cache, tetapi sinkronisasi database gagal:', syncError);
            }
        } else {
            const cached = JSON.parse(localStorage.getItem('kamtib_logs') || '[]');
            const cachedIndex = Array.isArray(cached) ? cached.findIndex(log => String(log.id) === String(id)) : -1;
            if (cachedIndex >= 0) cached[cachedIndex] = { ...cached[cachedIndex], ...allLogs[logIndex] };
            else if (Array.isArray(cached)) cached.push(allLogs[logIndex]);
            localStorage.setItem('kamtib_logs', JSON.stringify(cached));
        }

        await Swal.fire(
            syncWarning ? 'Tersimpan di perangkat' : 'Berhasil',
            syncWarning ? `Perubahan tersimpan di cache, tetapi sinkronisasi server gagal: ${syncWarning}` : 'Data telah diperbarui',
            syncWarning ? 'warning' : 'success'
        );
        closeEditModal();
        applyFilters();
        currentEditOriginal = null;
        editDirty = false;
    } catch(error) {
        console.error('Error saving:', error);
        await Swal.fire('Error', `Gagal menyimpan perubahan: ${error && error.message ? error.message : 'Kesalahan tidak diketahui'}`, 'error');
    } finally {
        isSavingEdit = false;
        if (saveButton) saveButton.disabled = !editDirty;
    }
}

// Mark edit as dirty (enable save)
function markEditDirty() {
    editDirty = true;
    const saveBtn = document.getElementById('editSaveBtn');
    if (saveBtn) saveBtn.disabled = false;
}

// Cancel edit: restore original if needed and close modal
function cancelEdit() {
    try {
        const id = document.getElementById('editId').value;
        if (currentEditOriginal && String(currentEditOriginal.id) === String(id)) {
            const idx = allLogs.findIndex(l => String(l.id) === String(id));
            if (idx !== -1) {
                allLogs[idx] = currentEditOriginal;
            }
        }
    } catch (e) {
        // ignore
    }
    currentEditOriginal = null;
    editDirty = false;
    const saveBtn = document.getElementById('editSaveBtn'); if (saveBtn) saveBtn.disabled = true;
    closeEditModal();
    applyFilters();
}

// ========================================
// DELETE LOG
// ========================================

async function deleteLog(logId) {
    const user = getCurrentUser();
    const log = allLogs.find(l => String(l.id) === String(logId));

    if (!canDelete(user, log)) {
        Swal.fire('Error', 'Hanya Administrator, Petugas, Guru BK, atau wali yang berwenang yang dapat menghapus data ini', 'error');
        return;
    }

    try {
        const result = await Swal.fire({
            title: 'Hapus Data',
            text: 'Anda yakin ingin menghapus data ini?',
            icon: 'warning',
            showCancelButton: true,
            confirmButtonColor: '#ef4444',
            cancelButtonColor: '#6b7280',
            confirmButtonText: 'Ya, Hapus',
            cancelButtonText: 'Batal'
        });

        if (!result || !result.isConfirmed) return;

        // Delete the remote row first; setLogs only upserts and cannot remove rows.
        if (typeof DBStorage !== 'undefined' && typeof DBStorage.deleteLog === 'function') {
            await DBStorage.deleteLog(logId);
            console.log('Data dihapus dari database');
        } else {
            localStorage.setItem('kamtib_logs', JSON.stringify(allLogs.filter(l => String(l.id) !== String(logId))));
        }

        allLogs = allLogs.filter(l => String(l.id) !== String(logId));

        applyFilters();
        await Swal.fire('Berhasil', 'Data telah dihapus', 'success');
    } catch (error) {
        console.error('Error deleting:', error);
        Swal.fire('Error', 'Gagal menghapus data', 'error');
    }
}

// ========================================
// CLOSE EDIT MODAL
// ========================================

function closeEditModal() {
    document.getElementById('editModal').classList.remove('show');
}

// ========================================
// RESET FILTERS
// ========================================

function resetFilters() {
    document.getElementById('searchInput').value = '';
    document.getElementById('filterClass').value = '';
    document.getElementById('filterDateStart').value = '';
    document.getElementById('filterDateEnd').value = '';
    
    currentPage = 1;
    if (serverPaginationActive) {
        loadData(1);
    } else {
        filteredLogs = [...allLogs];
        displayTable();
    }
}

document.addEventListener('DOMContentLoaded', async function() {
    // Check login
    const user = checkLogin();
    if (!user) return;

    // Render cached rows before waiting for database initialization.
    initHistory();

    // If requested, export to PDF after data load
    try {
        const params = new URLSearchParams(window.location.search);
        if (params.get('export') === 'pdf') {
            setTimeout(() => {
                exportToPDF();
            }, 500);
        }
    } catch (e) {
        // ignore
    }

    // Close modal when clicking outside
    window.addEventListener('click', function(event) {
        const modal = document.getElementById('editModal');
        if (event.target === modal) {
            closeEditModal();
        }
    });
});

async function getFilteredHistoryForExport() {
    if (!serverPaginationActive || typeof DBStorage === 'undefined' || typeof DBStorage.getLogs !== 'function') {
        return filteredLogs;
    }

    const logs = await DBStorage.getLogs();
    const filters = getHistoryFilters();
    const user = getCurrentUser();
    return (Array.isArray(logs) ? logs : []).filter(log => {
        if (user && hasWaliAccessRole(user.role) && !isLogInSameClass(log, user)) return false;
        const name = String(log.student_name || log.student || log.nama_siswa || log.nama || '').toLowerCase();
        const className = String(log.class || log.kelas || '').trim();
        const logDate = new Date(log.date || log.tanggal || '');
        if (filters.search && !name.includes(filters.search.toLowerCase())) return false;
        if (filters.className && className !== filters.className) return false;
        if (filters.dateFrom && (Number.isNaN(logDate.getTime()) || logDate < new Date(`${filters.dateFrom}T00:00:00`))) return false;
        if (filters.dateTo && (Number.isNaN(logDate.getTime()) || logDate > new Date(`${filters.dateTo}T23:59:59.999`))) return false;
        return true;
    }).sort((a, b) => getLogTimestamp(b) - getLogTimestamp(a));
}

// ========================================
// PRINT TABLE
// ========================================
async function printTable() {
    const exportLogs = await getFilteredHistoryForExport();
    const printWindow = window.open('', '', 'width=900,height=600');
    
    let html = `
        <!DOCTYPE html>
        <html>
        <head>
            <title>Laporan Pelanggaran Siswa</title>
            <style>
                body { font-family: Arial; margin: 20px; }
                h1 { text-align: center; color: #1e3a5f; }
                .info { margin-bottom: 20px; font-size: 12px; }
                table { width: 100%; border-collapse: collapse; }
                th, td { border: 1px solid #ddd; padding: 8px; text-align: left; }
                th { background-color: #1e3a5f; color: white; }
                tr:nth-child(even) { background-color: #f8f9fa; }
            </style>
        </head>
        <body>
            <h1>Laporan Pelanggaran Siswa KAMTIB SMANSA</h1>
            <div class="info">
                <p>Tanggal Cetak: ${new Date().toLocaleDateString('id-ID')}</p>
                <p>Total Data: ${exportLogs.length} pelanggaran</p>
            </div>
            <table>
                <thead>
                    <tr>
                        <th>No</th>
                        <th>Tanggal</th>
                        <th>Nama Siswa</th>
                        <th>Kelas</th>
                        <th>Pelanggaran</th>
                        <th>Poin</th>
                        <th>Petugas</th>
                    </tr>
                </thead>
                <tbody>
    `;
    
    exportLogs.forEach((log, index) => {
        html += `
            <tr>
                <td>${index + 1}</td>
                <td>${formatDateTime(log.date, log.time || log.waktu)}</td>
                <td>${log.student_name || '-'}</td>
                <td>${studentClassToDisplay(log.class) || '-'}</td>
                <td>${log.violation_name || '-'}</td>
                <td>${log.points || 0}</td>
                <td>${escapeHtml(getLogOfficer(log) || '-')}</td>
            </tr>
        `;
    });
    
    html += `
                </tbody>
            </table>
        </body>
        </html>
    `;
    
    printWindow.document.write(html);
    printWindow.document.close();
    
    setTimeout(() => {
        printWindow.print();
    }, 250);
}

// ========================================
// EXPORT TO CSV
// ========================================

async function exportToCSV() {
    const exportLogs = await getFilteredHistoryForExport();
    let csv = 'Tanggal,Nama Siswa,Kelas,Pelanggaran,Poin,Petugas\n';
    
    exportLogs.forEach(log => {
        csv += `"${log.date}","${log.student_name}","${log.class}","${log.violation_name}",${log.points},"${getLogOfficer(log)}"\n`;
    });
    
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    const url = URL.createObjectURL(blob);
    
    link.setAttribute('href', url);
    link.setAttribute('download', 'Riwayat_Pelanggaran_' + new Date().toISOString().split('T')[0] + '.csv');
    link.style.visibility = 'hidden';
    
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    
    Swal.fire('Berhasil', 'Data telah diexport ke CSV', 'success');
}

// ========================================
// EXPORT TO PDF
// ========================================

async function exportToPDF() {
    const exportLogs = await getFilteredHistoryForExport();
    // Build the HTML content (reuse printTable structure)
    let element = document.createElement('div');
    element.innerHTML = `
        <h1 style="text-align:center; color:#1e3a5f;">Laporan Pelanggaran Siswa KAMTIB SMANSA</h1>
        <div style="font-size:12px; margin-bottom:10px;">
            <p>Tanggal Cetak: ${new Date().toLocaleDateString('id-ID')}</p>
            <p>Total Data: ${exportLogs.length} pelanggaran</p>
        </div>
        <table style="width:100%; border-collapse: collapse; font-size:12px;">
            <thead>
                <tr>
                    <th style="border:1px solid #ddd; padding:6px;">No</th>
                    <th style="border:1px solid #ddd; padding:6px;">Tanggal</th>
                    <th style="border:1px solid #ddd; padding:6px;">Nama Siswa</th>
                    <th style="border:1px solid #ddd; padding:6px;">Kelas</th>
                    <th style="border:1px solid #ddd; padding:6px;">Pelanggaran</th>
                    <th style="border:1px solid #ddd; padding:6px;">Poin</th>
                    <th style="border:1px solid #ddd; padding:6px;">Petugas</th>
                </tr>
            </thead>
            <tbody>
    `;

    exportLogs.forEach((log, index) => {
        element.innerHTML += `
            <tr>
                <td style="border:1px solid #ddd; padding:6px;">${index + 1}</td>
                <td style="border:1px solid #ddd; padding:6px;">${formatDateTime(log.date, log.time || log.waktu)}</td>
                <td style="border:1px solid #ddd; padding:6px;">${log.student_name || '-'}</td>
                <td style="border:1px solid #ddd; padding:6px;">${log.class || '-'}</td>
                <td style="border:1px solid #ddd; padding:6px;">${log.violation_name || '-'}</td>
                <td style="border:1px solid #ddd; padding:6px;">${log.points || 0}</td>
                <td style="border:1px solid #ddd; padding:6px;">${escapeHtml(getLogOfficer(log) || '-')}</td>
            </tr>
        `;
    });

    element.innerHTML += `</tbody></table>`;

    // Use html2pdf if available
    if (window.html2pdf) {
        const opt = {
            margin:       10,
            filename:     'Riwayat_Pelanggaran_' + new Date().toISOString().split('T')[0] + '.pdf',
            image:        { type: 'jpeg', quality: 0.98 },
            html2canvas:  { scale: 2 },
            jsPDF:        { unit: 'mm', format: 'a4', orientation: 'portrait' }
        };
        html2pdf().set(opt).from(element).save();
    } else {
        Swal.fire('Error', 'Fitur export PDF tidak tersedia di halaman ini', 'error');
    }
}
