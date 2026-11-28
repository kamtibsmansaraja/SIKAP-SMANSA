// ========================================
// Halaman Guru Wali
// ========================================

let waliLogs = [];
let filteredWaliLogs = [];
let waliViolationPage = 1;
const WALI_VIOLATIONS_PAGE_SIZE = 5;
let guruWaliInterventionSearchQuery = '';
let guruWaliInterventionPage = 1;
const GURU_WALI_INTERVENTION_PAGE_SIZE = 5;
const waliInterventionStages = [
    { min: 66, max: 135, range: '66–135 poin', className: 'blue', sanction: 'Catatan wali kelas, guru wali, dan BK' },
    { min: 136, max: 184, range: '136–184 poin', className: 'yellow', sanction: 'Surat perjanjian 1' },
    { min: 185, max: 214, range: '185–214 poin', className: 'orange', sanction: 'Surat perjanjian 2 bermaterai' },
    { min: 215, max: 249, range: '215–249 poin', className: 'red', sanction: 'Pembinaan selama 5 hari (belajar dari rumah) didampingi orang tua' },
    { min: 250, max: Infinity, range: '250 poin ke atas', className: 'black', sanction: 'Dikembalikan kepada orang tua oleh sekolah' }
];

function getWaliInterventionStage(points) {
    return waliInterventionStages.find(stage => points >= stage.min && points <= stage.max) || null;
}

function escapeWaliHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, character => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;'
    })[character]);
}

function formatWaliDateTime(dateValue, timeValue = '') {
    if (!dateValue) return '-';
    const rawDate = String(dateValue).trim();
    const dateOnly = rawDate.match(/^(\d{4})-(\d{2})-(\d{2})/);
    const date = dateOnly
        ? new Date(Number(dateOnly[1]), Number(dateOnly[2]) - 1, Number(dateOnly[3]))
        : new Date(rawDate);
    if (Number.isNaN(date.getTime())) return rawDate;

    const dateLabel = date.toLocaleDateString('id-ID', { day: '2-digit', month: 'long', year: 'numeric' });
    return dateLabel;
}

function formatMonthKey(dateString) {
    if (!dateString) return '';
    const date = new Date(dateString);
    if (Number.isNaN(date.getTime())) return '';
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const year = String(date.getFullYear());
    return `${year}-${month}`;
}

function formatMonthLabel(monthKey) {
    if (!monthKey) return 'Semua Bulan';
    const [year, month] = monthKey.split('-');
    const date = new Date(`${year}-${month}-01`);
    if (Number.isNaN(date.getTime())) return monthKey;
    return date.toLocaleDateString('id-ID', { month: 'long', year: 'numeric' });
}

function normalizeText(value) {
    return String(value || '').trim().toLowerCase();
}

function normalizeClassValue(value) {
    const raw = String(value || '').trim().toLowerCase();
    if (!raw) return '';

    const compact = raw.replace(/[\s._-]+/g, '');
    if (!compact) return '';

    const numericMatch = compact.match(/^(\d+)([a-z]+)$/i);
    if (numericMatch) {
        const romanMap = {10: 'x', 11: 'xi', 12: 'xii'};
        const roman = romanMap[parseInt(numericMatch[1], 10)] || numericMatch[1].toLowerCase();
        return `${roman}${numericMatch[2].toLowerCase()}`;
    }

    const romanMatch = compact.match(/^(x|xi|xii|i|ii|iii|iv|v|vi|vii|viii|ix)([a-z0-9]+)?$/i);
    if (romanMatch) {
        return `${romanMatch[1].toLowerCase()}${romanMatch[2] ? romanMatch[2].toLowerCase() : ''}`;
    }

    return compact;
}

function classMatches(userClass, logClass) {
    const normalizedUserClass = normalizeClassValue(userClass);
    const normalizedLogClass = normalizeClassValue(logClass);
    if (!normalizedUserClass || !normalizedLogClass) return false;
    if (normalizedUserClass === normalizedLogClass) return true;

    const suffixUser = normalizedUserClass.replace(/^(x|xi|xii|i|ii|iii|iv|v|vi|vii|viii|ix)/, '');
    const suffixLog = normalizedLogClass.replace(/^(x|xi|xii|i|ii|iii|iv|v|vi|vii|viii|ix)/, '');
    return Boolean(suffixUser && suffixLog && suffixUser === suffixLog);
}

function romanizeClassName(className) {
    if (!className) return '';
    const raw = String(className).trim();
    if (raw === '') return '';

    const normalized = raw.toUpperCase();
    const romanPattern = /^(X|XI|XII|I|II|III|IV|V|VI|VII|VIII|IX)([\s-].*)?$/i;
    const numericPattern = /^(\d+)([\s-].*)?$/;
    const matchRoman = normalized.match(romanPattern);
    if (matchRoman) {
        return normalized;
    }

    const matchNumeric = raw.match(numericPattern);
    if (!matchNumeric) return raw;

    const number = Number(matchNumeric[1]);
    const suffix = matchNumeric[2] || '';
    const romanMap = {
        1: 'I', 2: 'II', 3: 'III', 4: 'IV', 5: 'V', 6: 'VI', 7: 'VII', 8: 'VIII', 9: 'IX',
        10: 'X', 11: 'XI', 12: 'XII'
    };
    const roman = romanMap[number] || number.toString();
    return roman + suffix;
}

function getActionIndicator(log) {
    const status = normalizeText(log?.processing_status || log?.status || 'belum');
    if (status.includes('selesai') || status.includes('sudah') || status.includes('done')) {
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

function normalizeWaliViolationStatus(value) {
    const normalized = normalizeText(value);
    if (normalized.includes('selesai') || normalized.includes('sudah') || normalized.includes('done')) return 'selesai';
    if (normalized.includes('proses') || normalized.includes('sedang') || normalized.includes('process')) return 'proses';
    return 'belum';
}

function getWaliViolationStatusLabel(value) {
    const status = normalizeWaliViolationStatus(value);
    if (status === 'selesai') return 'Sudah di proses';
    if (status === 'proses') return 'Sedang di proses';
    return 'Belum di proses';
}

function getWaliViolationStatusStyle(value) {
    const status = normalizeWaliViolationStatus(value);
    if (status === 'selesai') return 'background:#dcfce7;color:#166534;';
    if (status === 'proses') return 'background:#fef3c7;color:#92400e;';
    return 'background:#e5e7eb;color:#374151;';
}

function guardianMatchesLog(log, user) {
    if (!user) return false;
    const guardianName = normalizeText(user.name || user.guardianName || '');
    const studentName = normalizeText(
        log.student_name || log.student || log.nama_siswa || log.nama || log['nama siswa'] || log['nama_siswa'] || ''
    );
    const kelas = normalizeText(
        log.class || log.kelas || log['kelas'] || log.tingkat || log.grade || ''
    );
    const logWaliKelas = normalizeGuardianIdentifier(
        log.wali_kelas || log.waliKelas || log['wali kelas'] || ''
    );
    const logGuru = normalizeText(
        log.guru_wali || log.guruWali || log['guru wali'] || log['guru_wali'] || log.guru || log.wali || ''
    );

    if (isWaliKelasRole(user.role)) {
        if (guardianName && logWaliKelas && guardianName === logWaliKelas) return true;
        if (getUserClassList(user).some(c => classMatches(c, kelas))) {
            return true;
        }
    }

    if (isGuruWaliRole(user.role)) {
        const assignedStudentNames = getUserStudentNames(user).map(normalizeText);
        return Boolean(guardianName && logGuru && guardianName === logGuru)
            || assignedStudentNames.includes(studentName)
            || Boolean(guardianName && studentName && guardianName === studentName);
    }

    if (guardianName && logGuru && guardianName === logGuru) return true;
    if (Array.isArray(user.studentNames) && user.studentNames.some(name => normalizeText(name) === studentName)) return true;
    if (Array.isArray(user.classList) && user.classList.some(c => normalizeText(c) === kelas)) return true;
    return false;
}

function renderGuruWaliInterventionPanel(user) {
    const panel = document.getElementById('guruWaliInterventionCard');
    const tbody = document.getElementById('guruWaliInterventionBody');
    if (!panel || !tbody) return;

    const isGuruWali = isGuruWaliRole(user?.role);
    panel.hidden = !isGuruWali;
    if (!isGuruWali) return;

    const searchInput = document.getElementById('guruWaliInterventionSearch');
    if (searchInput) {
        searchInput.value = guruWaliInterventionSearchQuery;
        searchInput.oninput = () => {
            guruWaliInterventionSearchQuery = searchInput.value;
            guruWaliInterventionPage = 1;
            renderGuruWaliInterventionPanel(user);
        };
    }

    const students = new Map();
    waliLogs.forEach(log => {
        const name = String(log.student_name || log.student || log.nama_siswa || log.nama || '').trim();
        if (!name) return;
        const className = romanizeClassName(log.class || log.kelas || '') || '-';
        const key = `${normalizeText(name)}|${normalizeClassValue(className)}`;
        const rawPoints = log.points ?? log.poin ?? 0;
        const points = typeof rawPoints === 'number'
            ? rawPoints
            : Number(String(rawPoints).replace(',', '.').match(/-?\d+(?:\.\d+)?/)?.[0] || 0);
        const student = students.get(key) || { name, className, points: 0, status: 'selesai' };
        student.points += Number.isFinite(points) ? points : 0;
        const status = normalizeWaliViolationStatus(log.processing_status || log.status);
        if (status === 'belum' || (status === 'proses' && student.status === 'selesai')) student.status = status;
        students.set(key, student);
    });

    const query = normalizeText(guruWaliInterventionSearchQuery);
    const visibleStudents = [...students.values()]
        .filter(student => getWaliInterventionStage(student.points))
        .filter(student => !query || normalizeText(`${student.name} ${student.className}`).includes(query))
        .sort((left, right) => right.points - left.points || left.name.localeCompare(right.name, 'id'));
    const pagination = document.getElementById('guruWaliInterventionPagination');
    const paginationInfo = document.getElementById('guruWaliInterventionPaginationInfo');
    if (!visibleStudents.length) {
        tbody.innerHTML = `<tr><td colspan="6" class="text-center">${query ? 'Tidak ada anak perwalian yang cocok dengan pencarian.' : 'Belum ada anak perwalian dalam rentang pembinaan.'}</td></tr>`;
        if (pagination) pagination.hidden = true;
        if (paginationInfo) paginationInfo.textContent = '';
        return;
    }

    const totalPages = Math.ceil(visibleStudents.length / GURU_WALI_INTERVENTION_PAGE_SIZE);
    guruWaliInterventionPage = Math.min(Math.max(1, guruWaliInterventionPage), totalPages);
    const startIndex = (guruWaliInterventionPage - 1) * GURU_WALI_INTERVENTION_PAGE_SIZE;
    const pageStudents = visibleStudents.slice(startIndex, startIndex + GURU_WALI_INTERVENTION_PAGE_SIZE);

    const statusLabels = {
        belum: 'Belum ditindaklanjuti',
        proses: 'Sedang ditindaklanjuti',
        selesai: 'Sudah ditindaklanjuti'
    };
    tbody.innerHTML = pageStudents.map(student => {
        const stage = getWaliInterventionStage(student.points);
        return `<tr>
            <td><strong>${escapeWaliHtml(student.name)}</strong></td>
            <td>${escapeWaliHtml(student.className)}</td>
            <td><strong>${new Intl.NumberFormat('id-ID').format(student.points)}</strong></td>
            <td><span class="intervention-stage intervention-stage--${stage.className}">${stage.range}</span></td>
            <td><span class="intervention-follow-up-readonly intervention-follow-up-readonly--${student.status}">${statusLabels[student.status]}</span></td>
            <td>${escapeWaliHtml(stage.sanction)}</td>
        </tr>`;
    }).join('');

    if (paginationInfo) {
        paginationInfo.textContent = `Menampilkan ${startIndex + 1}-${Math.min(startIndex + GURU_WALI_INTERVENTION_PAGE_SIZE, visibleStudents.length)} dari ${visibleStudents.length} siswa`;
    }
    if (pagination) pagination.hidden = totalPages <= 1;

    const previousButton = document.getElementById('guruWaliInterventionPrevious');
    const nextButton = document.getElementById('guruWaliInterventionNext');
    if (previousButton) {
        previousButton.disabled = guruWaliInterventionPage <= 1;
        previousButton.onclick = () => {
            guruWaliInterventionPage -= 1;
            renderGuruWaliInterventionPanel(user);
        };
    }
    if (nextButton) {
        nextButton.disabled = guruWaliInterventionPage >= totalPages;
        nextButton.onclick = () => {
            guruWaliInterventionPage += 1;
            renderGuruWaliInterventionPanel(user);
        };
    }
}

async function loadWaliLogs(user) {
    try {
        let logs = [];
        if (typeof DBStorage !== 'undefined' && typeof DBStorage.getLogs === 'function') {
            logs = await DBStorage.getLogs() || [];
        } else if (typeof SpreadsheetAPI !== 'undefined') {
            const res = await SpreadsheetAPI.getLogs();
            logs = Array.isArray(res) ? res : (res.data || []);
        }

        if (!Array.isArray(logs)) logs = [];

        // Filter berdasarkan data siswa / wali kelas atau guru wali yang boleh diakses oleh pengguna
        if (user && hasWaliAccessRole(user.role)) {
            logs = logs.filter(log => guardianMatchesLog(log, user));
        }

        waliLogs = logs.map((log, idx) => {
            if (log && !log.id) {
                log.id = `wali_${Date.now()}_${idx}`;
            }
            return log;
        });

        renderGuruWaliInterventionPanel(user);
        filteredWaliLogs = [...waliLogs];
        populateClassFilter();
        populateMonthFilter();
        updateSummary();
        displayWaliTable();
    } catch (error) {
        console.error('loadWaliLogs failed:', error);
        document.getElementById('tableBody').innerHTML = `
            <tr><td colspan="5" class="text-center">Gagal memuat data. Silakan muat ulang halaman.</td></tr>
        `;
    }
}

function populateClassFilter() {
    const classSelect = document.getElementById('filterClass');
    if (!classSelect) return;
    const classes = [...new Set(waliLogs.map(log => String(log.class || log.kelas || log['kelas'] || log.tingkat || log.grade || '').trim()).filter(Boolean))].sort();
    classSelect.innerHTML = '<option value="">Semua Kelas</option>';
    classes.forEach(className => {
        const option = document.createElement('option');
        option.value = className;
        option.textContent = romanizeClassName(className) || className;
        classSelect.appendChild(option);
    });
}

function populateMonthFilter() {
    const monthSelect = document.getElementById('filterMonth');
    if (!monthSelect) return;
    const monthKeys = [...new Set(waliLogs.map(log => formatMonthKey(log.date)).filter(Boolean))];
    monthSelect.innerHTML = '<option value="">Semua Bulan</option>';
    monthKeys.sort((a, b) => b.localeCompare(a)).forEach(key => {
        const option = document.createElement('option');
        option.value = key;
        option.textContent = formatMonthLabel(key);
        monthSelect.appendChild(option);
    });
}

function applyWaliFilters() {
    const searchValue = document.getElementById('searchInput')?.value.toLowerCase() || '';
    const classValue = document.getElementById('filterClass')?.value || '';
    const monthValue = document.getElementById('filterMonth')?.value || '';

    filteredWaliLogs = waliLogs.filter(log => {
        const searchMatch = !searchValue || String(log.student_name || log.student || '').toLowerCase().includes(searchValue);
        const logClassValue = String(log.class || log.kelas || log['kelas'] || log.tingkat || log.grade || '').trim();
        const classMatch = !classValue || logClassValue === classValue;
        const monthMatch = !monthValue || formatMonthKey(log.date) === monthValue;
        return searchMatch && classMatch && monthMatch;
    });

    waliViolationPage = 1;
    updateSummary();
    displayWaliTable();
}

function displayWaliTable() {
    const tbody = document.getElementById('tableBody');
    const pagination = document.getElementById('waliViolationPagination');
    const paginationInfo = document.getElementById('waliViolationPaginationInfo');
    if (!tbody) return;

    if (filteredWaliLogs.length === 0) {
        tbody.innerHTML = `
            <tr>
                <td colspan="7" class="text-center">
                    <div class="empty-state">
                        <div class="empty-icon" aria-hidden="true"></div>
                        <p style="color: var(--text-light);">Tidak ada pelanggaran untuk ditampilkan.</p>
                    </div>
                </td>
            </tr>
        `;
        if (pagination) pagination.hidden = true;
        if (paginationInfo) paginationInfo.textContent = '';
        return;
    }

    // Helper functions for class sorting
    function romanToIntWali(r) {
        if (!r) return NaN;
        r = String(r).toUpperCase().trim();
        const map = {I:1,V:5,X:10,L:50,C:100,D:500,M:1000};
        let num = 0;
        for (let i = 0; i < r.length; i++) {
            const curr = map[r[i]] || 0;
            const next = map[r[i+1]] || 0;
            if (curr < next) num -= curr; else num += curr;
        }
        return num;
    }

    function parseClassWali(cls) {
        if (!cls) return {grade: 999, section: ''};
        const s = String(cls).trim();
        const mNum = s.match(/^(\d{1,2})\s*[-\s]*([A-Za-z])?/i);
        if (mNum) return { grade: Number(mNum[1]), section: (mNum[2]||'').toUpperCase() };
        const m = s.match(/^([ivxlcdmIVXLCDM]+)\s*[-\s]*([A-Za-z])?/);
        if (m) {
            const grade = romanToIntWali(m[1]);
            return { grade: grade || 0, section: (m[2]||'').toUpperCase() };
        }
        const parts = s.split(/[-\s]+/);
        const first = parts[0];
        const maybeNum = parseInt(first, 10);
        if (!isNaN(maybeNum)) return { grade: maybeNum, section: (parts[1]||'').charAt(0).toUpperCase() };
        return { grade: 999, section: s.charAt(0).toUpperCase() };
    }

    function compareClassWali(aCls, bCls) {
        const a = parseClassWali(aCls);
        const b = parseClassWali(bCls);
        if (a.grade !== b.grade) return a.grade - b.grade;
        if (a.section && b.section) return a.section.localeCompare(b.section);
        if (a.section) return -1;
        if (b.section) return 1;
        return 0;
    }

    // Sort by class ascending, then by date ascending (oldest first)
    const sortedLogs = [...filteredWaliLogs].sort((a, b) => {
        const classA = a.class || a.kelas || '';
        const classB = b.class || b.kelas || '';
        const classCompare = compareClassWali(classA, classB);
        if (classCompare !== 0) return classCompare;
        const dateA = new Date(a.date || '');
        const dateB = new Date(b.date || '');
        return dateA - dateB;
    });
    const totalPages = Math.ceil(sortedLogs.length / WALI_VIOLATIONS_PAGE_SIZE);
    waliViolationPage = Math.min(Math.max(1, waliViolationPage), totalPages);
    const startIndex = (waliViolationPage - 1) * WALI_VIOLATIONS_PAGE_SIZE;
    const pageLogs = sortedLogs.slice(startIndex, startIndex + WALI_VIOLATIONS_PAGE_SIZE);

    const canUpdateStatus = isGuruWaliRole(getCurrentUser()?.role);
    tbody.innerHTML = pageLogs.map(log => {
        const dateLabel = formatWaliDateTime(log.date, log.time || log.waktu);
        const classLabel = romanizeClassName(log.class || log.kelas || log['kelas'] || '-');
        const noteValue = String(log.note || log.keterangan || log.keteranganExternal || log.catatan || '').trim();
        const noteCell = noteValue
            ? `<span title="${noteValue.replace(/"/g, '&quot;')}">${noteValue}</span>`
            : '<span style="color: var(--text-light);">-</span>';
        const statusValue = normalizeWaliViolationStatus(log.processing_status || log.status || 'belum');
        const statusLabel = getWaliViolationStatusLabel(statusValue);
        const statusStyle = getWaliViolationStatusStyle(statusValue);
        const statusContent = canUpdateStatus
            ? `<select class="form-control guru-wali-status-select" aria-label="Ubah status penanganan ${escapeWaliHtml(log.student_name || log.student || '')}" onchange="updateWaliViolationStatus(${JSON.stringify(log.id)}, this.value)">
                    <option value="belum" ${statusValue === 'belum' ? 'selected' : ''}>Belum di proses</option>
                    <option value="proses" ${statusValue === 'proses' ? 'selected' : ''}>Sedang di proses</option>
                    <option value="selesai" ${statusValue === 'selesai' ? 'selected' : ''}>Sudah di proses</option>
                </select>`
            : `<span class="badge guru-wali-status-badge" style="${statusStyle}">${statusLabel}</span>`;
        return `
            <tr>
                <td>${dateLabel}</td>
                <td>${log.student_name || log.student || '-'}</td>
                <td>${classLabel || '-'}</td>
                <td>${log.violation_name || log.violation || '-'}</td>
                <td>${log.points || 0}</td>
                <td>${noteCell}</td>
                <td class="guru-wali-status-cell">
                    <div class="guru-wali-status-control">
                        <span class="guru-wali-status-indicator">${getActionIndicator(log)}</span>
                        ${statusContent}
                    </div>
                </td>
            </tr>
        `;
    }).join('');

    try {
        if (window.initCustomSelects) window.initCustomSelects();
    } catch (error) {
        console.warn('Failed to initialize status dropdowns:', error);
    }

    if (paginationInfo) {
        paginationInfo.textContent = `Menampilkan ${startIndex + 1}-${Math.min(startIndex + WALI_VIOLATIONS_PAGE_SIZE, sortedLogs.length)} dari ${sortedLogs.length} pelanggaran`;
    }
    if (pagination) pagination.hidden = totalPages <= 1;

    const previousButton = document.getElementById('waliViolationPrevious');
    const nextButton = document.getElementById('waliViolationNext');
    if (previousButton) {
        previousButton.disabled = waliViolationPage <= 1;
        previousButton.onclick = () => {
            waliViolationPage -= 1;
            displayWaliTable();
        };
    }
    if (nextButton) {
        nextButton.disabled = waliViolationPage >= totalPages;
        nextButton.onclick = () => {
            waliViolationPage += 1;
            displayWaliTable();
        };
    }
}

async function updateWaliViolationStatus(logId, value) {
    const user = getCurrentUser();
    if (!user || !isGuruWaliRole(user.role)) {
        Swal.fire('Tidak dapat mengubah', 'Perubahan status hanya tersedia untuk akun Guru Wali.', 'info');
        return;
    }
    const status = normalizeWaliViolationStatus(value);

    try {
        const visibleLog = waliLogs.find(item => String(item.id) === String(logId));
        if (!visibleLog) throw new Error('Pelanggaran tidak ditemukan');

        if (typeof DBStorage !== 'undefined' && typeof DBStorage.updateLogStatus === 'function') {
            await DBStorage.updateLogStatus(logId, status);
        } else if (typeof localStorage !== 'undefined') {
            const storageKey = 'kamtib_DATA_PELANGGARAN';
            const logs = JSON.parse(localStorage.getItem(storageKey) || '[]');
            const storedLog = Array.isArray(logs) && logs.find(item => String(item.id) === String(logId));
            if (!storedLog) throw new Error('Pelanggaran tidak ditemukan');
            storedLog.processing_status = status;
            storedLog.status = status;
            localStorage.setItem(storageKey, JSON.stringify(logs));
        } else {
            throw new Error('Penyimpanan tidak tersedia');
        }

        visibleLog.processing_status = status;
        visibleLog.status = status;
        displayWaliTable();
        renderGuruWaliInterventionPanel(user);
    } catch (error) {
        console.error('updateWaliViolationStatus failed:', error);
        Swal.fire('Error', 'Status pelanggaran gagal diperbarui', 'error');
        displayWaliTable();
    }
}

function updateSummary() {
    const studentCount = new Set(filteredWaliLogs.map(log => String(log.student_name || log.student || '').trim()).filter(Boolean)).size;
    const violationCount = filteredWaliLogs.length;
    const totalPoints = filteredWaliLogs.reduce((sum, log) => sum + Number(log.points || 0), 0);

    const summaryStudents = document.getElementById('summaryStudents');
    const summaryViolations = document.getElementById('summaryViolations');
    const summaryPoints = document.getElementById('summaryPoints');

    if (summaryStudents) summaryStudents.textContent = studentCount;
    if (summaryViolations) summaryViolations.textContent = violationCount;
    if (summaryPoints) summaryPoints.textContent = totalPoints;
}

function resetFilters() {
    const searchInput = document.getElementById('searchInput');
    const classSelect = document.getElementById('filterClass');
    const monthSelect = document.getElementById('filterMonth');

    if (searchInput) searchInput.value = '';
    guruWaliInterventionSearchQuery = '';
    guruWaliInterventionPage = 1;
    waliViolationPage = 1;
    if (classSelect) classSelect.value = '';
    if (monthSelect) monthSelect.value = '';

    filteredWaliLogs = [...waliLogs];
    renderGuruWaliInterventionPanel(getCurrentUser());
    updateSummary();
    displayWaliTable();
}

async function initWaliPage() {
    const user = ensureRoleAccess(['guru wali', 'wali kelas', 'admin kelas']);
    if (!user) return;

    if (typeof updateProfileInfo === 'function') {
        updateProfileInfo();
    }
    if (typeof setupMobileMenu === 'function') {
        setupMobileMenu();
    }

    const searchInput = document.getElementById('searchInput');
    const classSelect = document.getElementById('filterClass');
    const monthSelect = document.getElementById('filterMonth');

    if (searchInput) searchInput.addEventListener('input', applyWaliFilters);
    if (classSelect) classSelect.addEventListener('change', applyWaliFilters);
    if (monthSelect) monthSelect.addEventListener('change', applyWaliFilters);

    await loadWaliLogs(user);
}

window.addEventListener('DOMContentLoaded', initWaliPage);
