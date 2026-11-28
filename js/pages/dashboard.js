// ========================================
// KAMTIB SMANSA - Dashboard Logic
// ========================================

let monthlyChart, violationTypeChart;
let dashboardChartObserver = null;
let latestDashboardChartLogs = [];
let realtimeUnsubscribers = []; // Track real-time listeners for cleanup
let interventionStudents = [];
let interventionSortOrder = 'desc';
let interventionCategoryFilter = 'all';
let interventionSearchQuery = '';
const interventionPages = {
    all: 1,
    '66-135': 1,
    '136-184': 1,
    '185-214': 1,
    '215-249': 1,
    '250-plus': 1
};
const interventionStages = [
    {
        key: '66-135',
        min: 66,
        max: 135,
        range: '66–135 poin',
        className: 'blue',
        actions: [
            'Berkomunikasi dengan orang tua/wali',
            'Berkomunikasi dengan pihak wali kelas, guru wali, dan guru BK',
            'Memberi bimbingan dan perhatian'
        ],
        sanction: 'Catatan wali kelas, guru wali, dan BK'
    },
    {
        key: '136-184',
        min: 136,
        max: 184,
        range: '136–184 poin',
        className: 'yellow',
        actions: [
            'Berkomunikasi dengan orang tua/wali siswa',
            'Berkomunikasi dengan pihak wali kelas, guru wali, dan guru BK',
            'Memberi bimbingan dan perhatian'
        ],
        sanction: 'Surat perjanjian 1'
    },
    {
        key: '185-214',
        min: 185,
        max: 214,
        range: '185–214 poin',
        className: 'orange',
        actions: [
            'Berkomunikasi dengan orang tua/wali siswa',
            'Berkomunikasi dengan pihak wali kelas, guru wali, dan guru BK',
            'Memberi bimbingan dan perhatian'
        ],
        sanction: 'Surat perjanjian 2 bermaterai'
    },
    {
        key: '215-249',
        min: 215,
        max: 249,
        range: '215–249 poin',
        className: 'red',
        actions: [
            'Berkomunikasi dengan orang tua/wali siswa',
            'Berkomunikasi dengan pihak wali kelas, guru wali, dan guru BK'
        ],
        sanction: 'Pembinaan selama 5 hari (belajar dari rumah) didampingi orang tua'
    },
    {
        key: '250-plus',
        min: 250,
        max: Infinity,
        range: '250 poin ke atas',
        className: 'black',
        actions: [
            'Berkomunikasi dengan orang tua/wali siswa',
            'Menindaklanjuti surat SP1, SP2, dan pembinaan di rumah'
        ],
        sanction: 'Dikembalikan kepada orang tua oleh sekolah'
    }
];

function getInterventionStage(points) {
    return interventionStages.find(stage => points >= stage.min && points <= stage.max) || null;
}

// Helper: Convert class notation to display format with Roman numerals
function studentClassToDisplay(studentClass) {
    if (!studentClass) return '';
    let v = String(studentClass).trim();
    // If already starts with Roman numerals (X, XI, XII), return normalized
    if (/^(X|XI|XII)\b/i.test(v)) return v.replace(/^11-/, 'XI-');
    // If starts with digits like 10-11-12-, convert leading number to Roman
    const m = v.match(/^(\d+)([-_\s].*)?$/);
    if (m) {
        const num = parseInt(m[1], 10);
        const rest = m[2] || '';
        const romans = {10: 'X', 11: 'XI', 12: 'XII'};
        if (romans[num]) {
            return `${romans[num]}${rest}`;
        }
        // fallback: convert generic small numbers to Roman if within range
        if (num > 0 && num <= 20) {
            const romanMap = ['','I','II','III','IV','V','VI','VII','VIII','IX','X','XI','XII','XIII','XIV','XV','XVI','XVII','XVIII','XIX','XX'];
            return `${romanMap[num]}${rest}`;
        }
    }
    return v;
}

function formatTime(value) {
    if (!value && value !== 0) return '-';
    const trimmed = String(value).trim();
    if (!trimmed) return '-';

    // If already has hours and minutes, return as-is
    if (/^\d{1,2}:\d{2}(:\d{2})?$/.test(trimmed)) {
        return trimmed;
    }

    // Try parsing time or datetime
    const parsed = new Date(trimmed);
    if (!Number.isNaN(parsed.getTime())) {
        return parsed.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
    }

    return trimmed;
}

async function getVisibleLogsForCurrentUser(sourceLogs) {
    const hasProvidedLogs = Array.isArray(sourceLogs);
    let cachedLogs = [];
    if (typeof localStorage !== 'undefined') {
        try {
            ['kamtib_logs', 'kamtib_DATA_PELANGGARAN'].forEach(key => {
                const rawLogs = localStorage.getItem(key);
                const parsedLogs = rawLogs ? JSON.parse(rawLogs) : null;
                if (Array.isArray(parsedLogs) && parsedLogs.length) cachedLogs.push(...parsedLogs);
                else if (parsedLogs && typeof parsedLogs === 'object') cachedLogs.push(...Object.values(parsedLogs));
            });
        } catch (error) {
            console.warn('Failed to parse localStorage kamtib_logs fallback:', error);
        }
    }

    let logs = hasProvidedLogs ? sourceLogs : cachedLogs.slice();
    if (!hasProvidedLogs && typeof DBStorage !== 'undefined' && typeof DBStorage.getLogs === 'function') {
        const remoteLogs = await DBStorage.getLogs() || [];
        const remoteRows = Array.isArray(remoteLogs)
            ? remoteLogs
            : (remoteLogs && typeof remoteLogs === 'object' ? Object.values(remoteLogs) : []);
        // Supabase is authoritative; stale local-only rows must not reappear.
        logs = remoteRows;
    }

    if (!hasProvidedLogs && (!logs || !logs.length) && typeof SpreadsheetAPI !== 'undefined') {
        const result = await SpreadsheetAPI.getLogs();
        logs = Array.isArray(result) ? result : (result.data || []);
    }

    if (!hasProvidedLogs && (!logs || !logs.length)) {
        try {
            const restLogs = await fetchDashboardLogsFromSupabase();
            if (restLogs.length) logs = restLogs;
        } catch (error) {
            console.warn('Dashboard REST log lookup failed:', error && error.message ? error.message : error);
        }
    }

    if (!Array.isArray(logs) && logs && typeof logs === 'object') {
        logs = Object.values(logs);
    }
    const user = getCurrentUser();
    if (user && hasWaliAccessRole(user.role)) {
        logs = logs.filter(log => matchesVisibleLog(log, user));
    }
    return deduplicateDashboardLogs(Array.isArray(logs) ? logs.filter(Boolean).map(normalizeDashboardLog) : []);
}

async function fetchDashboardLogsFromSupabase() {
    const url = typeof window !== 'undefined' ? window.SUPABASE_URL : '';
    const key = typeof window !== 'undefined' ? (window.SUPABASE_ANON_KEY || window.SUPABASE_PUBLISHABLE_KEY) : '';
    if (!url || !key || typeof fetch !== 'function') return [];

    const pageSize = 500;
    const rows = [];
    for (let offset = 0; ; offset += pageSize) {
        const query = new URLSearchParams({
            select: 'id,tanggal,nama,kelas,pelanggaran,poin,guru_wali,wali_kelas,status,petugas,catatan',
            order: 'id.asc',
            limit: String(pageSize),
            offset: String(offset)
        });
        const response = await fetch(`${url}/rest/v1/DATA_PELANGGARAN?${query}`, {
            headers: { apikey: key }
        });
        const data = await response.json().catch(() => []);
        if (!response.ok) throw new Error(data?.message || `Supabase REST ${response.status}`);
        const page = Array.isArray(data) ? data : [];
        rows.push(...page);
        if (page.length < pageSize) break;
    }
    return rows;
}

function normalizeDashboardLog(log) {
    if (!log || typeof log !== 'object') return log;
    const violationName = log.violation_name || log.pelanggaran || log.PELANGGARAN || log.Pelanggaran || log.jenis_pelanggaran || log.JENIS_PELANGGARAN || log['Jenis Pelanggaran'] || '';
    return {
        ...log,
        student_name: log.student_name || log.student || log.studentName || log.nama_siswa || log.namaSiswa || log.NAMASISWA || log.NAMA_SISWA || log.Nama_Siswa || log['Nama Siswa'] || log['NAMA SISWA'] || log.Nama || log.NAMA || log.nama || '',
        class: log.class || log.kelas || log.KELAS || log.Kelas || log.grade || '',
        violation_name: typeof window.formatViolationName === 'function'
            ? window.formatViolationName(violationName)
            : String(violationName).replace(/^(\s*)(\p{L})/u, (match, whitespace, letter) => `${whitespace}${letter.toLocaleUpperCase('id-ID')}`),
        points: log.points ?? log.poin ?? log.Poin ?? log.POIN ?? log.Points ?? log['Poin Pelanggaran'] ?? log.POIN_PELANGGARAN ?? 0,
        date: log.date || log.tanggal || log.TANGGAL || log.Tanggal || log['Tanggal Pelanggaran'] || log.Tanggal_Pelanggaran || log.violation_date || log.created_at || '',
        time: log.time || log.waktu || log.WAKTU || log.Waktu || log.jam || '',
        guru_wali: log.guru_wali || log.guruWali || log.GURU_WALI || log['Guru Wali'] || '',
        wali_kelas: log.wali_kelas || log.waliKelas || log.WALI_KELAS || log['Wali Kelas'] || '',
        officer: log.officer || log.petugas || log.penindak || log.nama_petugas || ''
    };
}

function formatDashboardDate(value) {
    const dateKey = formatDashboardDateKey(value);
    if (!dateKey) return '-';
    const [year, month, day] = dateKey.split('-');
    return `${day}/${month}/${year}`;
}

function deduplicateDashboardLogs(logs) {
    const seen = new Set();
    return logs.filter(log => {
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
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
    });
}

function calculateStats(logs) {
    logs = (Array.isArray(logs) ? logs : []).map(normalizeDashboardLog);
    const today = new Date();
    const todayStr = formatDashboardDateKey(today);
    const monthLogs = getCurrentMonthLogs(logs);
    const monthStart = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-01`;

    const todayViolations = logs.filter(log => getDashboardDateKey(log) === todayStr).length;
    const monthStudentKeys = new Set(monthLogs.map(log => {
        const nis = String(log.NIS || log.nis || log.student_nis || log.student_id || '').trim();
        if (nis) return `nis:${nis.toLocaleLowerCase('id-ID')}`;

        const studentName = String(log.student_name || log.student || log.nama_siswa || log.namaSiswa || log.nama || '')
            .trim()
            .toLocaleLowerCase('id-ID');
        if (!studentName) return '';

        const className = studentClassToDisplay(log.class || log.kelas || log.grade || '').trim().toLocaleLowerCase('id-ID');
        return `name:${studentName}|class:${className}`;
    }).filter(Boolean));
    const monthStudents = monthStudentKeys.size;

    const studentPoints = {};
    const studentCounts = {};
    const classCounts = {};

    monthLogs.forEach(log => {
        const studentName = log.student_name || log.student || log.nama_siswa || log.namaSiswa || log.nama || 'Tidak Diketahui';
        const className = studentClassToDisplay(log.class || log.kelas || log['kelas'] || log.tingkat || log.grade || '') || 'Tidak Diketahui';
        const pointValue = log.points ?? log.poin ?? log.point ?? 0;
        const points = typeof pointValue === 'number' ? pointValue : Number(String(pointValue).replace(',', '.').match(/-?\d+(?:\.\d+)?/)?.[0] || 0);
        studentPoints[studentName] = (studentPoints[studentName] || 0) + (Number.isFinite(points) ? points : 0);
        studentCounts[studentName] = (studentCounts[studentName] || 0) + 1;
        classCounts[className] = (classCounts[className] || 0) + 1;
    });

    const topStudent = Object.entries(studentPoints)
        .sort((a, b) => b[1] - a[1] || studentCounts[b[0]] - studentCounts[a[0]] || a[0].localeCompare(b[0]))[0]?.[0] || '-';
    // Sort classes by grade/section, not just by count
    const topClassByCount = Object.entries(classCounts)
        .sort((a, b) => {
            const countDiff = b[1] - a[1];
            if (countDiff !== 0) return countDiff;
            return String(a[0]).localeCompare(String(b[0]));
        })[0]?.[0] || '-';
    const topClass = topClassByCount;

    return {
        todayViolations,
        monthStudents,
        topStudent,
        topClass
    };
}

function getCurrentMonthLogs(logs) {
    const today = new Date();
    const monthPrefix = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`;
    const todayStr = formatDashboardDateKey(today);

    return (Array.isArray(logs) ? logs : []).filter(log => {
        const dateKey = getDashboardDateKey(log);
        return dateKey.startsWith(`${monthPrefix}-`) && dateKey <= todayStr;
    });
}

function formatDashboardDateKey(value) {
    if (typeof value === 'string') {
        const text = value.trim();
        const localDateMatch = text.match(/^(\d{1,2})[\/-](\d{1,2})[\/-](\d{4})/);
        if (localDateMatch) {
            return `${localDateMatch[3]}-${String(localDateMatch[2]).padStart(2, '0')}-${String(localDateMatch[1]).padStart(2, '0')}`;
        }
        const isoDateMatch = text.match(/^(\d{4})[\/-](\d{1,2})[\/-](\d{1,2})/);
        if (isoDateMatch) {
            return `${isoDateMatch[1]}-${String(isoDateMatch[2]).padStart(2, '0')}-${String(isoDateMatch[3]).padStart(2, '0')}`;
        }
    }
    const date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function getDashboardDateKey(log) {
    const rawDate = log && (log.date || log.tanggal || log.Tanggal || log.violation_date || log.created_at || log.timestamp);
    if (!rawDate) return '';
    const directMatch = String(rawDate).match(/^(\d{4}-\d{2}-\d{2})/);
    return directMatch ? directMatch[1] : formatDashboardDateKey(rawDate);
}

// ========================================
// INITIALIZE DASHBOARD
// ========================================

async function initDashboard() {
    await refreshDashboardViews();
    
    // Setup real-time listeners untuk auto-update ketika ada perubahan di database
    if (typeof DBStorage !== 'undefined') {
        // Subscribe to logs changes
        const unsubscribe = DBStorage.onLogsChange(async (logs) => {
            console.log('[Dashboard] Logs updated, refreshing...');
            await refreshDashboardViews(logs);
        });
        
        if (unsubscribe) realtimeUnsubscribers.push(unsubscribe);
    }
}

async function refreshDashboardViews(sourceLogs) {
    const logs = await getVisibleLogsForCurrentUser(sourceLogs);
    await Promise.all([
        loadStatistics(logs),
        loadRecentActivities(logs),
        initCharts(logs)
    ]);
}

// ========================================
// LOAD STATISTICS
// ========================================

async function loadStatistics(sourceLogs) {
    try {
        const logs = Array.isArray(sourceLogs) ? sourceLogs : await getVisibleLogsForCurrentUser();
        const stats = calculateStats(logs);
        renderInterventionStatuses(logs);
        
        const elToday = document.getElementById('todayViolations');
        const elMonth = document.getElementById('monthViolations');
        const elTopStudent = document.getElementById('topStudent');
        const elTopClass = document.getElementById('topClass');
        if (elToday) elToday.textContent = stats.todayViolations;
        if (elMonth) elMonth.textContent = stats.monthStudents;
        if (elTopStudent) elTopStudent.textContent = stats.topStudent;
        if (elTopClass) elTopClass.textContent = stats.topClass;
        document.getElementById('statCards')?.setAttribute('aria-busy', 'false');
        
    } catch(error) {
        console.error('Error loading statistics:', error);
        document.getElementById('statCards')?.setAttribute('aria-busy', 'false');
        ['todayViolations', 'monthViolations', 'topStudent', 'topClass'].forEach(id => {
            const element = document.getElementById(id);
            if (element) element.textContent = '-';
        });
    }
}

function escapeDashboardHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, character => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;'
    })[character]);
}

function normalizeDashboardProcessingStatus(value) {
    const normalized = String(value || '').trim().toLowerCase();
    if (normalized.includes('selesai') || normalized.includes('sudah') || normalized.includes('done')) return 'selesai';
    if (normalized.includes('proses') || normalized.includes('process') || normalized.includes('sedang')) return 'proses';
    return 'belum';
}

function canManageInterventionStatuses(user = getCurrentUser()) {
    const role = String(user?.role || '').toLowerCase();
    return role.includes('petugas') || role.includes('pembina') || role.includes('guru bk');
}

function isWaliKelasDashboardRole(role) {
    if (typeof isWaliKelasRole === 'function') return isWaliKelasRole(role);
    const normalized = String(role || '').toLowerCase();
    return normalized.includes('wali kelas') || normalized.includes('walikelas') || normalized.includes('admin kelas');
}

function isGuruWaliDashboardRole(role) {
    if (typeof isGuruWaliRole === 'function') return isGuruWaliRole(role);
    const normalized = String(role || '').toLowerCase();
    return normalized.includes('guru wali') || normalized.includes('guruwali') || normalized.includes('guru-wali') || normalized.includes('guru_wali');
}

function isWaliDashboardRole(role) {
    return isWaliKelasDashboardRole(role) || isGuruWaliDashboardRole(role);
}

function matchesGuruWaliStudent(log, user) {
    const normalizeName = value => String(value || '').trim().toLocaleLowerCase('id-ID');
    const userName = normalizeName(user?.name || user?.guardianName);
    const studentName = normalizeName(log.student_name || log.student || log.nama_siswa || log.nama || '');
    const assignedGuruName = normalizeName(log.guru_wali || log.guruWali || log['Guru Wali'] || '');
    const studentNames = typeof getUserStudentNames === 'function'
        ? getUserStudentNames(user).map(normalizeName)
        : (Array.isArray(user?.studentNames) ? user.studentNames.map(normalizeName) : []);

    return Boolean(userName && assignedGuruName && userName === assignedGuruName)
        || studentNames.some(name => name && studentName && name === studentName)
        || Boolean(userName && studentName && userName === studentName);
}

function getInterventionStatusLabel(status) {
    switch (normalizeDashboardProcessingStatus(status)) {
        case 'proses': return 'Sedang ditindaklanjuti';
        case 'selesai': return 'Sudah ditindaklanjuti';
        default: return 'Belum ditindaklanjuti';
    }
}

function renderInterventionStatuses(logs) {
    const panel = document.getElementById('interventionStatusCard');
    const tbody = document.getElementById('interventionStatusBody');
    if (!panel || !tbody) return;

    const user = typeof getCurrentUser === 'function' ? getCurrentUser() : null;
    const canManageStatuses = canManageInterventionStatuses(user);
    const canView = canManageStatuses || isWaliDashboardRole(user?.role);
    panel.hidden = !canView;
    if (!canView) return;

    const categoryControl = document.getElementById('interventionCategoryFilter');
    if (categoryControl) {
        categoryControl.value = interventionCategoryFilter;
        categoryControl.onchange = () => {
            interventionCategoryFilter = categoryControl.value;
            interventionPages[interventionCategoryFilter] = 1;
            renderInterventionStatusPage();
        };
    }

    const searchInput = document.getElementById('interventionSearchInput');
    if (searchInput) {
        searchInput.value = interventionSearchQuery;
        searchInput.oninput = () => {
            interventionSearchQuery = searchInput.value;
            interventionPages[interventionCategoryFilter] = 1;
            renderInterventionStatusPage();
        };
    }

    const sortControl = document.getElementById('interventionSortOrder');
    if (sortControl) {
        sortControl.value = interventionSortOrder;
        sortControl.onchange = () => {
            interventionSortOrder = sortControl.value;
            interventionPages[interventionCategoryFilter] = 1;
            renderInterventionStatusPage();
        };
    }

    tbody.onchange = canManageStatuses ? event => {
        const select = event.target;
        if (!select || !select.matches('.intervention-follow-up-select')) return;
        const control = select.closest('.intervention-follow-up-control');
        if (control) control.className = `intervention-follow-up-control intervention-follow-up-control--${select.value}`;
        updateInterventionStudentStatus(select.dataset.studentKey, select.value);
    } : null;

    const students = new Map();
    const interventionLogs = isGuruWaliDashboardRole(user?.role)
        ? (Array.isArray(logs) ? logs : []).filter(log => matchesGuruWaliStudent(log, user))
        : logs;
    (Array.isArray(interventionLogs) ? interventionLogs : []).forEach(log => {
        const name = String(log.student_name || '').trim();
        if (!name) return;
        const className = studentClassToDisplay(log.class || '') || '-';
        const key = `${name.toLocaleLowerCase('id-ID')}|${className.toLocaleLowerCase('id-ID')}`;
        const value = log.points ?? 0;
        const points = typeof value === 'number'
            ? value
            : Number(String(value).replace(',', '.').match(/-?\d+(?:\.\d+)?/)?.[0] || 0);
        const student = students.get(key) || { key, name, className, points: 0, status: 'selesai', logs: [] };
        student.points += Number.isFinite(points) ? points : 0;
        student.logs.push(log);
        const status = normalizeDashboardProcessingStatus(log.processing_status || log.status);
        if (status === 'belum' || (status === 'proses' && student.status === 'selesai')) {
            student.status = status;
        }
        students.set(key, student);
    });

    interventionStudents = [...students.values()].filter(student => getInterventionStage(student.points));
    renderInterventionStatusPage();
}

async function updateInterventionStudentStatus(studentKey, status) {
    if (!canManageInterventionStatuses()) return;
    const student = interventionStudents.find(item => item.key === studentKey);
    if (!student || !['belum', 'proses', 'selesai'].includes(status)) return;

    const logsToUpdate = student.logs.filter(log => log.id !== undefined && log.id !== null);
    if (!logsToUpdate.length || typeof DBStorage === 'undefined' || typeof DBStorage.updateLogStatus !== 'function') {
        if (typeof Swal !== 'undefined') {
            Swal.fire('Tidak dapat menyimpan', 'Data pelanggaran siswa tidak memiliki ID atau penyimpanan tidak tersedia.', 'error');
        }
        return;
    }

    try {
        await Promise.all(logsToUpdate.map(log => DBStorage.updateLogStatus(log.id, status)));
        student.logs.forEach(log => {
            log.processing_status = status;
            log.status = status;
        });
        student.status = status;
        renderInterventionStatusPage();
    } catch (error) {
        console.error('Gagal memperbarui tindak lanjut siswa:', error);
        if (typeof Swal !== 'undefined') {
            Swal.fire('Gagal menyimpan', 'Status tindak lanjut belum berhasil diperbarui.', 'error');
        }
        try {
            renderInterventionStatuses(await getVisibleLogsForCurrentUser());
        } catch (reloadError) {
            console.error('Gagal memuat ulang status tindak lanjut:', reloadError);
        }
    }
}

function renderInterventionStatusPage() {
    const tbody = document.getElementById('interventionStatusBody');
    const pagination = document.getElementById('interventionPagination');
    const paginationInfo = document.getElementById('interventionPaginationInfo');
    if (!tbody) return;

    const searchQuery = interventionSearchQuery.trim().toLocaleLowerCase('id-ID');
    const filteredStudents = interventionStudents.filter(student => {
        const searchableText = `${student.name} ${student.className}`.toLocaleLowerCase('id-ID');
        if (searchQuery && !searchableText.includes(searchQuery)) return false;
        if (interventionCategoryFilter !== 'all') {
            return getInterventionStage(student.points)?.key === interventionCategoryFilter;
        }
        return true;
    });
    const sortedStudents = filteredStudents.sort((a, b) => {
        const pointDifference = interventionSortOrder === 'asc' ? a.points - b.points : b.points - a.points;
        return pointDifference || a.name.localeCompare(b.name, 'id');
    });
    const totalPages = Math.max(1, Math.ceil(sortedStudents.length / 10));
    interventionPages[interventionCategoryFilter] = Math.min(
        Math.max(1, interventionPages[interventionCategoryFilter] || 1),
        totalPages
    );
    const currentPage = interventionPages[interventionCategoryFilter];

    if (!sortedStudents.length) {
        const emptyMessage = searchQuery
            ? 'Tidak ada siswa yang cocok dengan pencarian.'
            : interventionStudents.length ? 'Tidak ada siswa pada kategori poin ini.' : 'Belum ada siswa dalam rentang pembinaan.';
        tbody.innerHTML = `<tr><td colspan="7" class="text-center">${emptyMessage}</td></tr>`;
        if (pagination) pagination.hidden = true;
        if (paginationInfo) paginationInfo.textContent = '';
        return;
    }

    const startIndex = (currentPage - 1) * 10;
    const pageStudents = sortedStudents.slice(startIndex, startIndex + 10);
    const canManageStatuses = canManageInterventionStatuses();
    tbody.innerHTML = pageStudents.map(student => {
        const stage = getInterventionStage(student.points);
        if (!stage) return '';
        const actions = `<ol type="A">${stage.actions.map(action => `<li>${escapeDashboardHtml(action)}</li>`).join('')}</ol>`;
        const studentKey = escapeDashboardHtml(student.key);
        const statusContent = canManageStatuses
            ? `<div class="intervention-follow-up-control intervention-follow-up-control--${student.status}">
                    <select class="form-control intervention-follow-up-select" data-student-key="${studentKey}" aria-label="Ubah status tindak lanjut ${escapeDashboardHtml(student.name)}">
                        <option value="belum" ${student.status === 'belum' ? 'selected' : ''}>Belum ditindaklanjuti</option>
                        <option value="proses" ${student.status === 'proses' ? 'selected' : ''}>Sedang ditindaklanjuti</option>
                        <option value="selesai" ${student.status === 'selesai' ? 'selected' : ''}>Sudah ditindaklanjuti</option>
                    </select>
                </div>`
            : `<span class="intervention-follow-up-readonly intervention-follow-up-readonly--${student.status}">${getInterventionStatusLabel(student.status)}</span>`;
        return `<tr>
            <td><strong>${escapeDashboardHtml(student.name)}</strong></td>
            <td>${escapeDashboardHtml(student.className)}</td>
            <td><strong>${new Intl.NumberFormat('id-ID').format(student.points)}</strong></td>
            <td><span class="intervention-stage intervention-stage--${stage.className}">${stage.range}</span></td>
            <td>${statusContent}</td>
            <td>${actions}</td>
            <td>${escapeDashboardHtml(stage.sanction)}</td>
        </tr>`;
    }).join('');
    try {
        if (window.initCustomSelects) window.initCustomSelects();
    } catch (error) {
        console.warn('Dropdown status tindak lanjut gagal diinisialisasi:', error);
    }

    if (paginationInfo) {
        paginationInfo.textContent = `Menampilkan ${startIndex + 1}-${Math.min(startIndex + 10, sortedStudents.length)} dari ${sortedStudents.length} siswa`;
    }
    if (pagination) pagination.hidden = totalPages <= 1;

    const previousButton = document.getElementById('interventionPrevious');
    const nextButton = document.getElementById('interventionNext');
    if (previousButton) {
        previousButton.disabled = currentPage <= 1;
        previousButton.onclick = () => {
            interventionPages[interventionCategoryFilter] -= 1;
            renderInterventionStatusPage();
        };
    }
    if (nextButton) {
        nextButton.disabled = currentPage >= totalPages;
        nextButton.onclick = () => {
            interventionPages[interventionCategoryFilter] += 1;
            renderInterventionStatusPage();
        };
    }
}

// ========================================
// LOAD RECENT ACTIVITIES
// ========================================

async function loadRecentActivities(sourceLogs) {
    try {
        const logs = Array.isArray(sourceLogs) ? sourceLogs : await getVisibleLogsForCurrentUser();
        
        function getActivityTimeInSeconds(log) {
            const rawDate = log.date || log.tanggal || log.Tanggal || log.violation_date || log.created_at || log.timestamp || '';
            const timeValue = log.time || log.waktu || log.WAKTU || log.jam || rawDate;
            const match = String(timeValue).match(/(?:^|[T\s])(\d{1,2}):(\d{2})(?::(\d{2}))?/);
            if (!match) return -1;
            return Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3] || 0);
        }

        // Sort by violation date and time, then show the latest five records.
        const sorted = [...logs]
            .sort((a, b) => {
                const dateCompare = getDashboardDateKey(b).localeCompare(getDashboardDateKey(a));
                if (dateCompare !== 0) return dateCompare;
                return getActivityTimeInSeconds(b) - getActivityTimeInSeconds(a);
            })
            .slice(0, 5);
        
        const tbody = document.getElementById('activitiesBody');
        
        if (sorted.length === 0) {
            tbody.innerHTML = `
                <tr>
                    <td colspan="6" class="text-center">
                            <div class="empty-state">
                                        <div class="empty-icon" aria-hidden="true"></div>
                                        <p style="color: var(--text-light);">Belum ada data pelanggaran</p>
                                    </div>
                    </td>
                </tr>
            `;
            tbody.setAttribute('aria-busy', 'false');
            return;
        }
        
        tbody.innerHTML = sorted.map(log => `
            <tr>
                <td>${formatDashboardDate(log.date || log.tanggal)}</td>
                <td><strong>${log.student_name || '-'}</strong></td>
                <td>${studentClassToDisplay(log.class || log.kelas || log['kelas'] || log.tingkat || log.grade || '') || '-'}</td>
                <td>${log.violation_name || '-'}</td>
                <td><span class="badge badge-danger">${log.points || 0} poin</span></td>
                <td>${log.officer || log.petugas || '-'}</td>
            </tr>
        `).join('');
        tbody.setAttribute('aria-busy', 'false');
        
    } catch(error) {
        console.error('Error loading activities:', error);
        const tbody = document.getElementById('activitiesBody');
        if (tbody) {
            tbody.setAttribute('aria-busy', 'false');
            tbody.innerHTML = '<tr><td colspan="6" class="text-center">Gagal memuat aktivitas.</td></tr>';
        }
    }
}

// ========================================
// INITIALIZE CHARTS
// ========================================

async function initCharts(sourceLogs) {
    try {
        const logs = Array.isArray(sourceLogs) ? sourceLogs : await getVisibleLogsForCurrentUser();
        latestDashboardChartLogs = logs;
        const containers = [...document.querySelectorAll('.chart-container')];
        const renderChart = container => {
            try {
                if (typeof window.Chart === 'undefined') {
                    container.textContent = 'Grafik tidak tersedia saat ini.';
                } else if (container.querySelector('#monthlyChart')) {
                    initMonthlyChart(latestDashboardChartLogs);
                } else if (container.querySelector('#violationTypeChart')) {
                    initViolationTypeChart(latestDashboardChartLogs);
                }
                container.dataset.chartInitialized = 'true';
            } catch (error) {
                console.error('Error rendering dashboard chart:', error);
                container.textContent = 'Grafik tidak tersedia saat ini.';
            } finally {
                container.classList.remove('is-loading');
                container.setAttribute('aria-busy', 'false');
            }
        };

        if (!('IntersectionObserver' in window)) {
            containers.forEach(renderChart);
            return;
        }

        if (!dashboardChartObserver) {
            dashboardChartObserver = new IntersectionObserver(entries => {
                entries.forEach(entry => {
                    if (!entry.isIntersecting) return;
                    renderChart(entry.target);
                    dashboardChartObserver.unobserve(entry.target);
                });
            }, { rootMargin: '140px 0px', threshold: 0.05 });
        }

        containers.forEach(container => {
            if (container.dataset.chartInitialized === 'true') renderChart(container);
            else dashboardChartObserver.observe(container);
        });
    } catch(error) {
        console.error('Error initializing charts:', error);
    }
}

// ========================================
// MONTHLY TREND CHART
// ========================================

function initMonthlyChart(logs) {
    const ctx = document.getElementById('monthlyChart');
    if (!ctx) return;

    const monthLogs = getCurrentMonthLogs(logs);
    const weekCounts = [0, 0, 0, 0];
    monthLogs.forEach(log => {
        const day = Number(getDashboardDateKey(log).slice(-2));
        if (day >= 1 && day <= 7) weekCounts[0]++;
        else if (day <= 14) weekCounts[1]++;
        else if (day <= 21) weekCounts[2]++;
        else if (day >= 22) weekCounts[3]++;
    });
    
    if (monthlyChart) {
        monthlyChart.destroy();
    }
    
    monthlyChart = new Chart(ctx, {
        type: 'line',
        data: {
            labels: ['Minggu 1', 'Minggu 2', 'Minggu 3', 'Minggu 4'],
            datasets: [{
                label: 'Pelanggaran minggu ini',
                data: weekCounts,
                borderColor: '#3b82f6',
                backgroundColor: 'rgba(59, 130, 246, 0.1)',
                borderWidth: 3,
                fill: true,
                tension: 0.4,
                pointBackgroundColor: '#3b82f6',
                pointBorderColor: '#ffffff',
                pointBorderWidth: 2,
                pointRadius: 5,
                pointHoverRadius: 7
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: {
                    display: true,
                    labels: {
                        font: { size: 12 },
                        padding: 15
                    }
                }
            },
            scales: {
                y: {
                    beginAtZero: true,
                    ticks: {
                        stepSize: 1
                    }
                }
            }
        }
    });
}

// ========================================
// VIOLATION TYPE CHART
// ========================================

function initViolationTypeChart(logs) {
    const ctx = document.getElementById('violationTypeChart');
    if (!ctx) return;

    if (typeof window.Chart === 'undefined') {
        ctx.innerHTML = '<div style="display:flex;align-items:center;justify-content:center;height:100%;color:#6b7280;">Grafik tidak tersedia saat ini.</div>';
        return;
    }
    
    const monthLogs = getCurrentMonthLogs(logs);
    const violationCounts = {};
    monthLogs.forEach(log => {
        const violation = log.violation_name || log.pelanggaran || log.violation || 'Lainnya';
        violationCounts[violation] = (violationCounts[violation] || 0) + 1;
    });
    
    // Sort and get top 5 by count
    const sorted = Object.entries(violationCounts)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 5);
    
    const labels = sorted.map(([name]) => name);
    const data = sorted.map(([, count]) => count);
    
    // Colors
    const colors = [
        '#3b82f6',
        '#10b981',
        '#f59e0b',
        '#ef4444',
        '#8b5cf6'
    ];
    
    if (violationTypeChart) {
        violationTypeChart.destroy();
    }
    
    violationTypeChart = new Chart(ctx, {
        type: 'doughnut',
        data: {
            labels: labels,
            datasets: [{
                data: data,
                backgroundColor: colors.slice(0, labels.length),
                borderColor: '#ffffff',
                borderWidth: 2
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: {
                    position: 'bottom',
                    labels: {
                        font: { size: 12 },
                        padding: 15
                    }
                }
            }
        }
    });
}

// ========================================
// PAGE LOAD
// ========================================

document.addEventListener('DOMContentLoaded', async function() {
    // Check login
    const user = checkLogin();
    if (!user) return;
    
    // Initialize DBStorage if available
    if (typeof DBStorage !== 'undefined' && typeof DBStorage.init === 'function') {
        await DBStorage.init();
    }
    
    // Initialize dashboard with real-time listeners
    initDashboard();

    window.addEventListener('storage', async function(event) {
        if (!event || !event.key) return;
        if (event.key === 'kamtib_logs' || event.key === 'kamtib_logs_update') {
            console.log('[Dashboard] LocalStorage log update detected, reloading activities...');
            await refreshDashboardViews();
        }
    });
});

// Cleanup listeners saat halaman ditinggalkan
window.addEventListener('beforeunload', () => {
    // Unsubscribe dari semua real-time listeners
    realtimeUnsubscribers.forEach(unsub => {
        if (typeof unsub === 'function') unsub();
    });
    realtimeUnsubscribers = [];
});

// ========================================
// REFRESH BUTTON (if added to UI)
// ========================================

function refreshDashboard() {
    const spinner = document.querySelector('.spinner');
    if (spinner) {
        spinner.style.opacity = '0.5';
    }
    
    refreshDashboardViews().then(() => {
        if (spinner) {
            spinner.style.opacity = '1';
        }
        
        Swal.fire({
            icon: 'success',
            title: 'Berhasil',
            text: 'Dashboard telah diperbarui',
            timer: 1500,
            showConfirmButton: false
        });
    });
}
