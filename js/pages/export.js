// Export Module
let currentPreview = null;
const exportDataCache = new Map();
const exportDataRequests = new Map();
const EXPORT_DATA_CACHE_TTL = 30000;
let exportPreviewTimer = null;
let exportPreviewVersion = 0;

function getCurrentExportUser() {
    try {
        return JSON.parse(localStorage.getItem('kamtib_user') || '{}');
    } catch (e) {
        return {};
    }
}

function isStatusInExportEnabled() {
    if (typeof document === 'undefined') return false;
    const checkbox = document.getElementById('showStatusInExport');
    return Boolean(checkbox && checkbox.checked);
}

function normalizeExportProcessingStatus(value) {
    const status = String(value || 'belum').toLowerCase();
    return ['selesai', 'proses', 'belum'].includes(status) ? status : 'belum';
}

function getExportViolationStatusLabel(value) {
    const status = normalizeExportProcessingStatus(value);
    if (status === 'selesai') return 'Sudah';
    if (status === 'proses') return 'Sedang';
    return 'Belum';
}

function getExportStudentStatusLabel(entries) {
    if (entries.every(entry => entry.statusValue === 'selesai')) return 'Sudah diproses';
    if (entries.some(entry => entry.statusValue !== 'belum')) return 'Sebagian diproses';
    return 'Belum diproses';
}

function isWaliKelasAccount() {
    return isWaliKelasRole(getCurrentExportUser().role);
}

function isGuruWaliAccount() {
    const role = String(getCurrentExportUser().role || '').toLowerCase();
    return role.includes('guru wali') && !isWaliKelasAccount();
}

function normalizeResponseArray(response) {
    return Array.isArray(response)
        ? response
        : (response && Array.isArray(response.data) ? response.data : []);
}

async function loadExportData() {
    const data = {
        logs: [],
        students: [],
        violations: [],
        barangList: []
    };
    const reportType = document.getElementById('jenisLaporan')?.value || 'pelanggaran';
    const requiredDatasets = reportType === 'barang'
        ? ['barangList']
        : reportType === 'rekap-poin'
            ? ['logs', 'students', 'violations']
            : ['logs'];
    const loaders = {
        logs: () => DBStorage.getLogs(),
        students: () => DBStorage.getStudents(),
        violations: () => DBStorage.getViolations(),
        barangList: () => DBStorage.getBarangSitaan()
    };
    const localKeys = {
        logs: ['kamtib_DATA_PELANGGARAN', 'kamtib_logs'],
        students: ['kamtib_students', 'kamtib_DATA_SISWA'],
        violations: ['kamtib_DATA_POIN_PELANGGARAN', 'kamtib_violations'],
        barangList: ['kamtib_DATA_BARANG_SITAAN', 'kamtib_barang_sitaan']
    };

    async function loadDataset(key) {
        const cached = exportDataCache.get(key);
        if (cached && Date.now() - cached.loadedAt < EXPORT_DATA_CACHE_TTL) return cached.value;
        if (exportDataRequests.has(key)) return exportDataRequests.get(key);

        const request = (async () => {
            let rows = [];
            try {
                if (typeof DBStorage !== 'undefined' && typeof loaders[key] === 'function') {
                    rows = await loaders[key]();
                } else if (typeof localStorage !== 'undefined') {
                    for (const storageKey of localKeys[key] || []) {
                        const raw = localStorage.getItem(storageKey);
                        if (raw) {
                            rows = JSON.parse(raw);
                            if (Array.isArray(rows) && rows.length) break;
                        }
                    }
                }
            } catch (error) {
                console.warn(`[Export] Failed to load ${key}:`, error && error.message ? error.message : error);
            }
            const value = normalizeResponseArray(rows);
            exportDataCache.set(key, { value, loadedAt: Date.now() });
            return value;
        })().finally(() => exportDataRequests.delete(key));

        exportDataRequests.set(key, request);
        return request;
    }

    const datasets = await Promise.all(requiredDatasets.map(async key => [key, await loadDataset(key)]));
    datasets.forEach(([key, rows]) => { data[key] = rows; });
    data.barangList = data.barangList.map(normalizeExportBarang);
    return data;
}

function normalizeExportBarang(item) {
    if (!item || typeof item !== 'object') return item;
    return {
        ...item,
        tanggal: item.tanggal || item.date || item.created_at || item.createdAt || '',
        namaSiswa: item.namaSiswa || item.nama_siswa || item.nama || item.student_name || '',
        kelasSiswa: item.kelasSiswa || item.kelas || item.class || '',
        jenisBarang: item.jenisBarang || item.barang_sitaan || item.item_name || item.barang || '',
        pencatat: item.pencatat || item.petugas || item.officer || item.nama_petugas || '',
        keterangan: item.catatan_internal || item.keterangan || item.note || item.catatan || '',
        catatan_internal: item.catatan_internal || item.keterangan || item.note || item.catatan || '',
        catatan_eksternal: item.catatan_eksternal || item.keteranganExternal || item.keterangan_external || '',
        batas: item.batas || item.batasWaktuPengambilan || item.batas_waktu_pengambilan || ''
    };
}

const exportHeaderImageConfig = {
    extraWidth: 80, // total extra width in pixels beyond container width
    sideMargin: 40, // negative left/right margin to center the wider image
    maxHeight: 4000, // maximum image height in pixels
    marginBottom: 8 // space below the header image
};

// Initialize page
if (typeof document !== 'undefined') {
    document.addEventListener('DOMContentLoaded', async function() {
        await checkLogin();
        updateProfileInfo();
        setupMobileMenu();
        setupExportOptions();
        updateExportScopeNotice();
        handlePeriodeChange();
        setupCheckboxVisualFeedback();
        await updatePreview();

        if (typeof DBStorage !== 'undefined') {
            if (typeof DBStorage.onLogsChange === 'function') {
                DBStorage.onLogsChange(() => {
                    exportDataCache.delete('logs');
                    updatePreview();
                });
            }
            if (typeof DBStorage.onBarangSitaanChange === 'function') {
                DBStorage.onBarangSitaanChange(() => {
                    exportDataCache.delete('barangList');
                    updatePreview();
                });
            }
        }
    });
}

// Setup visual feedback for checkbox items
function setupCheckboxVisualFeedback() {
    const checkboxes = document.querySelectorAll('.monthCheckbox');
    checkboxes.forEach(checkbox => {
        const parentDiv = checkbox.closest('div[style*="display: flex"]');
        if (parentDiv) {
            // Set initial state
            updateCheckboxParentStyle(checkbox, parentDiv);
            
            // Update on change
            checkbox.addEventListener('change', function() {
                updateCheckboxParentStyle(this, parentDiv);
            });
        }
    });
}

// Update parent div styling based on checkbox state
function updateCheckboxParentStyle(checkbox, parentDiv) {
    if (checkbox.checked) {
        parentDiv.style.backgroundColor = '#e3f2fd';
        parentDiv.style.borderColor = '#1e3a5f';
        parentDiv.style.borderWidth = '2px';
    } else {
        parentDiv.style.backgroundColor = 'white';
        parentDiv.style.borderColor = '#e5e7eb';
        parentDiv.style.borderWidth = '1px';
    }
}

// Update preview
async function updateExportScopeNotice() {
    const notice = document.getElementById('exportScopeNotice');
    if (!notice) return;
    
    notice.style.display = 'none';
    notice.innerHTML = '';
}

function updatePreview() {
    const previewArea = document.getElementById('previewArea');
    if (!previewArea) return;
    updateExportScopeNotice();
    const version = ++exportPreviewVersion;
    clearTimeout(exportPreviewTimer);
    
    previewArea.innerHTML = `
        <div class="empty-state">
            <div class="spinner" style="margin: 20px auto;"></div>
            <p style="color: var(--text-light);">Mempersiapkan preview...</p>
        </div>
    `;

    exportPreviewTimer = setTimeout(() => {
        previewLaporan(version).catch(error => {
            console.error('[Export] Preview gagal dimuat:', error);
            if (version === exportPreviewVersion) {
                previewArea.innerHTML = '<div class="empty-state"><p>Preview belum dapat dimuat. Periksa koneksi Supabase lalu coba ubah filter.</p></div>';
            }
        });
    }, 80);
}

function getPeriodeFilter() {
    return document.getElementById('periodeFilter')?.value || 'bulanan';
}

function getDateRangeFilter() {
    const start = document.getElementById('exportDateStart')?.value || '';
    const end = document.getElementById('exportDateEnd')?.value || '';
    return { start, end };
}

function filterByDateRange(items, dateKey) {
    const { start, end } = getDateRangeFilter();
    if (!start && !end) return items;

    return items.filter(item => {
        const itemDate = parseLogDate(getExportItemDate(item, dateKey));
        if (!itemDate) return false;

        if (start) {
            const startDate = new Date(start);
            startDate.setHours(0, 0, 0, 0);
            if (itemDate < startDate) return false;
        }

        if (end) {
            const endDate = new Date(end);
            endDate.setHours(23, 59, 59, 999);
            if (itemDate > endDate) return false;
        }

        return true;
    });
}

function getExportItemDate(item, dateKey) {
    if (!item || typeof item !== 'object') return '';
    return item[dateKey] || (dateKey === 'date' ? item.tanggal : item.date) || item.created_at || item.createdAt || item.timestamp || '';
}

function getSelectedMonths() {
    const checkboxes = document.querySelectorAll('.monthCheckbox:checked');
    return Array.from(checkboxes).map(cb => cb.value);
}

function getBulananYear() {
    return document.getElementById('bulananYear')?.value || String(new Date().getFullYear());
}

function getTahunAjaranYear() {
    return document.getElementById('tahunAjaranYear')?.value || String(new Date().getFullYear());
}

function getExportMonth() {
    const periode = getPeriodeFilter();
    if (periode === 'bulanan') {
        return getSelectedMonths();
    }
    if (periode === 'tahunan-ajaran') {
        return getTahunAjaranYear();
    }
    return getSelectedMonths();
}

function getExportYear() {
    const periode = getPeriodeFilter();
    return periode === 'tahunan-ajaran' ? getTahunAjaranYear() : getBulananYear();
}

function getExportMonthLabel(exportMonth) {
    const months = ['Januari','Februari','Maret','April','Mei','Juni','Juli','Agustus','September','Oktober','November','Desember'];

    if (Array.isArray(exportMonth)) {
        if (exportMonth.length === 0) {
            return 'Semua Bulan';
        }
        return exportMonth
            .map(m => {
                const index = parseInt(m, 10) - 1;
                return months[index] || m;
            })
            .join(', ');
    }

    if (typeof exportMonth === 'string' && exportMonth.trim()) {
        const year = exportMonth.trim();
        if (/^\d{4}$/.test(year)) {
            return `Tahun Ajaran ${year}/${String(parseInt(year, 10) + 1)}`;
        }
        return exportMonth;
    }

    return 'Semua Bulan';
}

function getPeriodeLabel(periode) {
    if (periode === 'bulanan') return 'Bulanan';
    if (periode === 'tahunan-ajaran') return 'Tahun Ajaran';
    return 'Periode';
}

function getExportFileName(jenisLaporan) {
    if (jenisLaporan === 'rekap-poin') {
        return `REKAP POIN SISWA (${getRekapPeriodeLabel().toUpperCase()})`;
    }
    const periode = getPeriodeFilter();
    const months = ['JANUARI','FEBRUARI','MARET','APRIL','MEI','JUNI','JULI','AGUSTUS','SEPTEMBER','OKTOBER','NOVEMBER','DESEMBER'];
    let periodLabel = '';

    if (periode === 'bulanan') {
        const selectedMonths = getSelectedMonths();
        const selectedYear = getBulananYear();
        const monthNames = selectedMonths
            .map(m => months[parseInt(m, 10) - 1])
            .join(', ');
        periodLabel = `${monthNames}${selectedYear}`;
    } else if (periode === 'tahunan-ajaran') {
        const startYear = getTahunAjaranYear();
        periodLabel = `TAHUNAJARAN${startYear}${parseInt(startYear, 10) + 1}`;
    }

    const baseName = jenisLaporan === 'pelanggaran'
        ? 'CATATAN PELANGGARAN SISWA'
        : `LAPORAN_${jenisLaporan.toUpperCase()}`;

    return periodLabel ? `${baseName} (${periodLabel})` : baseName;
}

function normalizeExportClassValue(value) {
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

function classMatchesForExport(userClass, logClass) {
    const normalizedUserClass = normalizeExportClassValue(userClass);
    const normalizedLogClass = normalizeExportClassValue(logClass);
    if (!normalizedUserClass || !normalizedLogClass) return false;
    if (normalizedUserClass === normalizedLogClass) return true;

    const suffixUser = normalizedUserClass.replace(/^(x|xi|xii|i|ii|iii|iv|v|vi|vii|viii|ix)/, '');
    const suffixLog = normalizedLogClass.replace(/^(x|xi|xii|i|ii|iii|iv|v|vi|vii|viii|ix)/, '');
    return Boolean(suffixUser && suffixLog && suffixUser === suffixLog);
}

function setupExportOptions() {
    const bulananYearSelect = document.getElementById('bulananYear');
    const tahunAjaranSelect = document.getElementById('tahunAjaranYear');
    const jenisLaporanSelect = document.getElementById('jenisLaporan');
    const currentYear = new Date().getFullYear();

    if (jenisLaporanSelect) {
        const user = getCurrentExportUser();
        const role = String(user.role || '').toLowerCase();
        const isStudent = role.includes('siswa');
        const canExportStudentPoints = role.includes('petugas kamtib')
            || role.includes('pembina')
            || role.includes('guru bk')
            || isWaliKelasAccount()
            || isGuruWaliAccount();

        // All non-student accounts should be able to export both laporan
        if (!Array.from(jenisLaporanSelect.options).some(option => option.value === 'pelanggaran')) {
            jenisLaporanSelect.add(new Option('Catatan Pelanggaran Siswa', 'pelanggaran'));
        }
        if (!Array.from(jenisLaporanSelect.options).some(option => option.value === 'barang')) {
            jenisLaporanSelect.add(new Option('Data Barang Sitaan Siswa', 'barang'));
        }
        if (canExportStudentPoints && !Array.from(jenisLaporanSelect.options).some(option => option.value === 'rekap-poin')) {
            jenisLaporanSelect.add(new Option('Rekap Poin Siswa', 'rekap-poin'));
        }

        if (isStudent) {
            // Students should not use export page as a report source
            jenisLaporanSelect.value = 'pelanggaran';
        } else {
            jenisLaporanSelect.value = 'pelanggaran';
        }
    }

    if (bulananYearSelect) {
        let html = '';
        for (let year = 2024; year <= 2030; year++) {
            html += `<option value="${year}">${year}</option>`;
        }
        bulananYearSelect.innerHTML = html;
        bulananYearSelect.value = String(currentYear);
    }

    if (tahunAjaranSelect) {
        let html = '';
        for (let year = currentYear - 3; year <= currentYear + 2; year++) {
            html += `<option value="${year}">Tahun Ajaran ${year}/${year + 1}</option>`;
        }
        tahunAjaranSelect.innerHTML = html;
        tahunAjaranSelect.value = String(currentYear);
    }

    setupRekapPoinFilters(currentYear);
    updateExportTypeControls();
}

function getRekapPoinAvailableClasses(data = {}) {
    const allClasses = [];
    ['X', 'XI', 'XII'].forEach(grade => {
        'ABCDEFGHIJK'.split('').forEach(section => allClasses.push(`${grade}-${section}`));
    });

    const user = getCurrentExportUser();
    if (!isWaliKelasAccount() && !isGuruWaliAccount()) return allClasses;

    const classes = typeof getUserClassList === 'function' ? getUserClassList(user) : [];
    getRecapScopedLogs(data).forEach(log => {
        const className = log.class || log.kelas || log.kelas_siswa || '';
        if (className) classes.push(className);
    });

    return Array.from(new Map(classes.filter(Boolean).map(className => [
        normalizeExportClassValue(className), String(className).trim()
    ])).values());
}

function setupRekapPoinFilters(currentYear = new Date().getFullYear(), data = {}) {
    const classSelect = document.getElementById('rekapKelasFilter');
    const monthSelect = document.getElementById('rekapBulanFilter');
    const yearSelect = document.getElementById('rekapTahunFilter');
    const months = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];

    if (classSelect) {
        const selectedClass = classSelect.value;
        classSelect.replaceChildren(new Option('Semua Kelas', ''));
        getRekapPoinAvailableClasses(data).forEach(className => {
            classSelect.add(new Option(className, className));
        });
        classSelect.value = Array.from(classSelect.options).some(option => option.value === selectedClass)
            ? selectedClass
            : '';
    }
    if (monthSelect && monthSelect.options.length === 0) {
        months.forEach((month, index) => monthSelect.add(new Option(month, String(index + 1).padStart(2, '0'))));
        monthSelect.value = String(new Date().getMonth() + 1).padStart(2, '0');
    }
    if (yearSelect && yearSelect.options.length === 0) {
        for (let year = currentYear; year >= 2015; year--) {
            yearSelect.add(new Option(String(year), String(year)));
        }
        yearSelect.value = String(currentYear);
    }
}

function handleExportTypeChange() {
    updateExportTypeControls();
    updatePreview();
}

function handleRekapPeriodeChange() {
    handleRekapPeriodeControlsOnly();
    updatePreview();
}

function updateExportTypeControls() {
    const isRekap = document.getElementById('jenisLaporan')?.value === 'rekap-poin';
    const rekapFilters = document.getElementById('rekapPoinFilters');
    const classFilterGroup = document.getElementById('rekapKelasFilterGroup');
    if (rekapFilters) rekapFilters.style.display = isRekap ? 'grid' : 'none';
    if (classFilterGroup) classFilterGroup.style.display = isRekap ? '' : 'none';
    const defaultDisplays = {
        generalPeriodFilters: 'grid',
        generalDateFilters: 'flex',
        bulananCheckboxContainer: 'block',
        generalExportNote: 'block',
        exportStatusFilter: 'block'
    };
    Object.entries(defaultDisplays).forEach(([id, defaultDisplay]) => {
        const element = document.getElementById(id);
        if (element) element.style.display = isRekap ? 'none' : defaultDisplay;
    });
    handleRekapPeriodeControlsOnly();
}

function handleRekapPeriodeControlsOnly() {
    const mode = document.getElementById('rekapPeriodeFilter')?.value || 'month';
    const monthGroup = document.getElementById('rekapBulanGroup');
    const yearGroup = document.getElementById('rekapTahunGroup');
    if (monthGroup) monthGroup.style.display = mode === 'month' ? '' : 'none';
    if (yearGroup) yearGroup.style.display = mode === 'all-time' ? 'none' : '';
}

// Handle periode filter change
function handlePeriodeChange() {
    const periode = getPeriodeFilter();
    const bulananContainer = document.getElementById('bulananCheckboxContainer');
    const tahunAjaranSelector = document.getElementById('tahunAjaranSelector');
    
    if (periode === 'bulanan') {
        if (bulananContainer) bulananContainer.style.display = 'block';
        if (tahunAjaranSelector) tahunAjaranSelector.style.display = 'none';
    } else if (periode === 'tahunan-ajaran') {
        if (bulananContainer) bulananContainer.style.display = 'none';
        if (tahunAjaranSelector) tahunAjaranSelector.style.display = 'block';
    }
    
    updatePreview();
}

function parseLogDate(dateStr) {
    const parsed = new Date(dateStr);
    return isNaN(parsed) ? null : parsed;
}

// Lowercase first letter after comma: "A, Bc" -> "A, bc"
function lowercaseAfterComma(text) {
    return String(text || '').replace(/,\s*([A-ZÀ-Ý])/g, function(match, letter) {
        return ', ' + letter.toLowerCase();
    });
}

// Convert numeric grade to Roman numerals
function intToRoman(num) {
    if (!num || isNaN(num)) return '';
    num = parseInt(num, 10);
    if (num <= 0) return '';
    
    const romanMap = [
        { value: 1000, numeral: 'M' },
        { value: 900, numeral: 'CM' },
        { value: 500, numeral: 'D' },
        { value: 400, numeral: 'CD' },
        { value: 100, numeral: 'C' },
        { value: 90, numeral: 'XC' },
        { value: 50, numeral: 'L' },
        { value: 40, numeral: 'XL' },
        { value: 10, numeral: 'X' },
        { value: 9, numeral: 'IX' },
        { value: 5, numeral: 'V' },
        { value: 4, numeral: 'IV' },
        { value: 1, numeral: 'I' }
    ];
    
    let roman = '';
    for (let i = 0; i < romanMap.length; i++) {
        while (num >= romanMap[i].value) {
            roman += romanMap[i].numeral;
            num -= romanMap[i].value;
        }
    }
    return roman;
}

// Format class with Roman numerals: "10-A" -> "X-A"
function formatKelasAsRoman(kelas) {
    if (!kelas) return '';
    const s = String(kelas).trim();
    
    // Match numeric prefix (1-3 digits)
    const match = s.match(/^(\d{1,3})\s*[-\s]*(.*)$/);
    if (match) {
        const num = parseInt(match[1], 10);
        const rest = (match[2] || '').trim();
        const roman = intToRoman(num);
        return rest ? `${roman}-${rest}` : roman;
    }
    
    // If no numeric part found, return as is (might already be Roman)
    return s;
}


function filterDataByPeriode(items, dateKey) {
    const periode = getPeriodeFilter();
    
    if (periode === 'bulanan') {
        return filterBySelectedMonths(items, dateKey);
    } else if (periode === 'tahunan-ajaran') {
        return filterByTahunAjaran(items, dateKey);
    }
    
    return items;
}

// Filter by selected months (for bulanan mode)
function filterBySelectedMonths(items, dateKey) {
    const selectedMonths = getSelectedMonths();
    const selectedYear = getBulananYear();
    
    // If no months selected, return empty
    if (selectedMonths.length === 0) {
        return [];
    }
    
    return items.filter(item => {
        const itemDate = parseLogDate(getExportItemDate(item, dateKey));
        if (!itemDate) return false;
        
        const itemMonth = String(itemDate.getMonth() + 1).padStart(2, '0');
        const itemYear = String(itemDate.getFullYear());
        return selectedMonths.includes(itemMonth) && itemYear === selectedYear;
    });
}

// Filter by tahun ajaran (school year: July of selected year to June of next year)
function filterByTahunAjaran(items, dateKey) {
    const startYear = parseInt(getTahunAjaranYear());
    const startDate = new Date(startYear, 6, 1); // July 1st of start year
    const endDate = new Date(startYear + 1, 5, 30); // June 30th of next year
    
    return items.filter(item => {
        const itemDate = parseLogDate(getExportItemDate(item, dateKey));
        if (!itemDate) return false;
        return itemDate >= startDate && itemDate <= endDate;
    });
}

function filterLogsByPeriode(logs) {
    const scoped = filterDataByPeriode(logs, 'date');
    return filterByDateRange(scoped, 'date');
}

function filterBarangByPeriode(barangList) {
    const scoped = filterDataByPeriode(barangList, 'tanggal');
    return filterByDateRange(scoped, 'tanggal');
}

// Preview laporan
async function previewLaporan(version = exportPreviewVersion) {
    const jenisLaporan = document.getElementById('jenisLaporan').value;
    const previewArea = document.getElementById('previewArea');
    const data = await loadExportData();
    if (version !== exportPreviewVersion) return;
    setupRekapPoinFilters(new Date().getFullYear(), data);
    
    let html = '';
    
    switch(jenisLaporan) {
        case 'pelanggaran':
            html = generatePelanggaranPreview(data);
            break;
        case 'barang':
            html = generateBarangPreview(data);
            break;
        case 'rekap-poin':
            html = generateRekapPoinPreview(data);
            break;
    }
    
    // Wrap preview in a scrollable container so preview is responsive on small devices
    if (version === exportPreviewVersion) {
        previewArea.innerHTML = `<div class="export-preview-wrapper">${html}</div>`;
    }
}

// Generate Data Pelanggaran Preview
function getGuardianScopedLogs(allLogs) {
    const logs = Array.isArray(allLogs) ? allLogs : [];
    const user = getCurrentExportUser();
    if (!isWaliKelasAccount() && !isGuruWaliAccount()) return logs;
    return logs.filter(log => typeof matchesVisibleLog === 'function' && matchesVisibleLog(log, user));
}

function escapeExportHtml(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, character => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;'
    })[character]);
}

function findExportStudent(log, students) {
    const identifiers = [log.student_id, log.studentId, log.student_nis, log.nis].filter(value => value != null && value !== '').map(String);
    const matchingStudent = students.find(student => {
        const studentIdentifiers = [student.id, student.uid, student.nis, student.student_nis].filter(value => value != null && value !== '').map(String);
        return identifiers.some(identifier => studentIdentifiers.includes(identifier));
    });
    if (matchingStudent) return matchingStudent;

    const logName = String(log.student_name || log.nama_siswa || log.nama || log.student || '').trim().toLowerCase();
    return logName ? students.find(student => String(student.name || student.nama || '').trim().toLowerCase() === logName) : null;
}

function getRecapScopedLogs(data) {
    const students = Array.isArray(data.students) ? data.students : [];
    const logs = Array.isArray(data.logs) ? data.logs : [];
    const expandedLogs = logs.map(log => {
        const student = findExportStudent(log, students) || {};
        return {
            ...log,
            student_name: log.student_name || log.nama_siswa || log.nama || student.name || student.nama || '',
            class: log.class || log.kelas || log.kelas_siswa || student.class || student.kelas || '',
            wali_kelas: log.wali_kelas || log.waliKelas || student.wali_kelas || student.waliKelas || '',
            guru_wali: log.guru_wali || log.guruWali || student.guru_wali || student.guruWali || ''
        };
    });
    const user = getCurrentExportUser();
    if (!isWaliKelasAccount() && !isGuruWaliAccount()) return expandedLogs;
    return expandedLogs.filter(log => typeof matchesVisibleLog === 'function' && matchesVisibleLog(log, user));
}

function getRekapPoinGroups(data) {
    const mode = document.getElementById('rekapPeriodeFilter')?.value || 'month';
    const selectedMonth = document.getElementById('rekapBulanFilter')?.value || '';
    const selectedYear = document.getElementById('rekapTahunFilter')?.value || '';
    const selectedClass = document.getElementById('rekapKelasFilter')?.value || '';
    const searchName = (document.getElementById('rekapNamaFilter')?.value || '').trim().toLocaleLowerCase('id');
    const students = Array.isArray(data.students) ? data.students : [];
    const violations = Array.isArray(data.violations) ? data.violations : [];
    const groups = new Map();

    getRecapScopedLogs(data).forEach(log => {
        const logDate = parseLogDate(getExportItemDate(log, 'date'));
        if (mode !== 'all-time') {
            if (!logDate || String(logDate.getFullYear()) !== selectedYear) return;
            if (mode === 'month' && String(logDate.getMonth() + 1).padStart(2, '0') !== selectedMonth) return;
        }

        const student = findExportStudent(log, students) || {};
        const name = log.student_name || student.name || student.nama || 'N/A';
        const className = log.class || log.kelas || student.class || student.kelas || '';
        if (selectedClass && !classMatchesForExport(selectedClass, className)) return;
        if (searchName && !String(name).toLocaleLowerCase('id').includes(searchName)) return;

        const studentId = log.student_id || log.studentId || log.student_nis || log.nis || student.id || student.uid || student.nis;
        const groupKey = studentId != null && studentId !== ''
            ? String(studentId)
            : `${String(name).trim().toLowerCase()}|${normalizeExportClassValue(className)}`;
        const violationId = log.violation_id || log.violationId;
        const violation = violations.find(item => String(item.id) === String(violationId));
        const violationName = log.violation_name || log.pelanggaran || log.jenis_pelanggaran || violation?.name || 'N/A';
        const pointValue = log.points != null ? log.points : (log.poin != null ? log.poin : violation?.points || 0);
        const points = Number(pointValue) || 0;

        if (!groups.has(groupKey)) {
            groups.set(groupKey, {
                name,
                className: className || 'N/A',
                waliKelas: log.wali_kelas || log.waliKelas || student.wali_kelas || student.waliKelas || '',
                guruWali: log.guru_wali || log.guruWali || student.guru_wali || student.guruWali || '',
                violations: [],
                totalPoints: 0
            });
        }
        const group = groups.get(groupKey);
        group.violations.push({ name: violationName, date: logDate, points });
        group.totalPoints += points;
    });

    const classOrder = new Map();
    let order = 0;
    ['X', 'XI', 'XII'].forEach(grade => 'ABCDEFGHIJK'.split('').forEach(section => classOrder.set(`${grade}-${section}`, order++)));
    const pointSortDirection = document.getElementById('rekapUrutanFilter')?.value === 'asc' ? 1 : -1;
    return Array.from(groups.values()).sort((left, right) => {
        const pointDifference = (left.totalPoints - right.totalPoints) * pointSortDirection;
        if (pointDifference) return pointDifference;
        const leftOrder = classOrder.get(String(left.className).toUpperCase().replace(/\s/g, '')) ?? 999;
        const rightOrder = classOrder.get(String(right.className).toUpperCase().replace(/\s/g, '')) ?? 999;
        return leftOrder - rightOrder || String(left.name).localeCompare(String(right.name), 'id');
    });
}

function getRekapPeriodeLabel() {
    const mode = document.getElementById('rekapPeriodeFilter')?.value || 'month';
    const year = document.getElementById('rekapTahunFilter')?.value || '';
    if (mode === 'all-time') return 'All Time';
    if (mode === 'year') return year;
    const monthSelect = document.getElementById('rekapBulanFilter');
    const month = monthSelect?.selectedOptions?.[0]?.textContent || '';
    return `${month} ${year}`.trim();
}

function generateRekapPoinPreview(data) {
    const groups = getRekapPoinGroups(data);
    if (!groups.length) {
        return '<div class="empty-state"><p style="color: var(--text-light);">Tidak ada data pelanggaran yang sesuai dengan filter.</p></div>';
    }

    const headerSrc = '/Aset/image/CPS HEADER.png';
    const headerImageStyle = `width:calc(100% + ${exportHeaderImageConfig.extraWidth}px); margin-left:-${exportHeaderImageConfig.sideMargin}px; margin-right:-${exportHeaderImageConfig.sideMargin}px; box-sizing:border-box; max-height:${exportHeaderImageConfig.maxHeight}px; object-fit:cover; display:block; margin-bottom:${exportHeaderImageConfig.marginBottom}px;`;
    const rows = groups.map((group, index) => {
        const violationList = group.violations
            .sort((left, right) => (left.date?.getTime() || 0) - (right.date?.getTime() || 0))
            .map(item => `<div style="margin-bottom:4px;">${escapeExportHtml(lowercaseAfterComma(item.name))}${item.date ? ` (${formatDateShort(item.date)})` : ''}</div>`)
            .join('');
        return `<tr class="export-report-row" style="background:white; page-break-inside:avoid; break-inside:avoid;">
            <td style="padding:8px; border:1px solid black; text-align:center;">${index + 1}</td>
            <td style="padding:8px; border:1px solid black; text-align:left;">${escapeExportHtml(group.name)}</td>
            <td style="padding:8px; border:1px solid black; text-align:center;">${escapeExportHtml(formatKelasAsRoman(group.className))}</td>
            <td style="padding:8px; border:1px solid black; text-align:center;">${escapeExportHtml(group.waliKelas)}</td>
            <td style="padding:8px; border:1px solid black; text-align:center;">${escapeExportHtml(group.guruWali)}</td>
            <td style="padding:8px; border:1px solid black; vertical-align:middle; text-align:left;">${violationList}</td>
            <td style="padding:8px; border:1px solid black; text-align:center; font-weight:bold;">${group.totalPoints}</td>
        </tr>`;
    }).join('');

    return `<div class="export-report" style="padding:20px; background:white; border-radius:8px; font-family:'Times New Roman',Times,serif; color:black;">
        <img src="${headerSrc}" alt="Header" style="${headerImageStyle}">
        <div style="margin:0 0 8px; font-size:14px; font-weight:bold;">Periode: ${escapeExportHtml(getRekapPeriodeLabel())}</div>
        <table class="export-report-table" style="width:100%; border-collapse:collapse; margin-top:0; font-size:13px; font-family:'Times New Roman',Times,serif; border:none; color:black; background:white; page-break-inside:auto; break-inside:auto;">
            <thead><tr style="background:white; color:black;">
                <th style="padding:10px; border:1px solid black; text-align:center; font-weight:bold;">NO</th>
                <th style="padding:10px; border:1px solid black; text-align:center; font-weight:bold; width:20%;">NAMA</th>
                <th style="padding:10px; border:1px solid black; text-align:center; font-weight:bold; width:6%;">KELAS</th>
                <th style="padding:10px; border:1px solid black; text-align:center; font-weight:bold; width:16%;">WALI KELAS</th>
                <th style="padding:10px; border:1px solid black; text-align:center; font-weight:bold; width:16%;">GURU WALI</th>
                <th style="padding:10px; border:1px solid black; text-align:center; font-weight:bold; width:30%;">PELANGGARAN</th>
                <th style="padding:10px; border:1px solid black; text-align:center; font-weight:bold; width:8%;">TOTAL POIN</th>
            </tr></thead><tbody>${rows}</tbody>
        </table>
    </div>`;
}

function getGuardianScopedBarang(barangList) {
    const items = Array.isArray(barangList) ? barangList : [];
    const user = getCurrentExportUser();
    if (!isWaliKelasAccount() && !isGuruWaliAccount()) return items;
    if (typeof matchesVisibleLog !== 'function') return [];

    return items.filter(item => matchesVisibleLog({
        ...item,
        student_name: item.namaSiswa || item.student_name || item.nama_siswa || item.nama || item.student || '',
        class: item.kelasSiswa || item.class || item.kelas || item.kelas_siswa || item.grade || '',
        wali_kelas: item.waliKelas || item.wali_kelas || item.Wali_kelas || item['wali kelas'] || '',
        guru_wali: item.guruWali || item.guru_wali || item.Guru_wali || item['guru wali'] || ''
    }, user));
}

function generatePelanggaranPreview(data) {
    const allLogs = Array.isArray(data.logs) ? data.logs : [];
    const logs = filterLogsByPeriode(getGuardianScopedLogs(allLogs));
    
    if (logs.length === 0) {
        let pesan = '';
        const periode = getPeriodeFilter();
        if (periode === 'bulanan') {
            const selectedMonths = getSelectedMonths();
            pesan = selectedMonths.length > 0 
                ? `Tidak ada data pelanggaran untuk bulan yang dipilih.`
                : `Tidak ada data pelanggaran. Silakan pilih bulan terlebih dahulu.`;
        } else if (periode === 'tahunan-ajaran') {
            pesan = `Tidak ada data pelanggaran untuk Tahun Ajaran ${getTahunAjaranYear()}/${parseInt(getTahunAjaranYear()) + 1}.`;
        }
        
        return `
            <div class="empty-state">
                <div style="font-size: 40px; margin-bottom: 10px;"> </div>
                <p style="color: var(--text-light);">${pesan}</p>
            </div>
        `;
    }

    const students = Array.isArray(data.students) ? data.students : [];
    const violations = Array.isArray(data.violations) ? data.violations : [];
    
    // Generate periode label for header
    const periode = getPeriodeFilter();
    let periodeLabel = '';
    if (periode === 'bulanan') {
        const selectedMonths = getSelectedMonths();
        const months = ['Januari','Februari','Maret','April','Mei','Juni','Juli','Agustus','September','Oktober','November','Desember'];
        const monthNames = selectedMonths.map(m => months[parseInt(m) - 1]).join(', ');
        periodeLabel = monthNames;
    } else if (periode === 'tahunan-ajaran') {
        const tahun = getTahunAjaranYear();
        periodeLabel = `Tahun Ajaran ${tahun}/${parseInt(tahun) + 1} (Juli - Juni)`;
    }

    // header image path (URL-encoded to handle spaces)
    const headerSrc = '/Aset/image/CPS HEADER.png';
    const showStatus = isStatusInExportEnabled();

    const headerImageStyle = `width:calc(100% + ${exportHeaderImageConfig.extraWidth}px); margin-left:-${exportHeaderImageConfig.sideMargin}px; margin-right:-${exportHeaderImageConfig.sideMargin}px; box-sizing:border-box; max-height:${exportHeaderImageConfig.maxHeight}px; object-fit:cover; display:block; margin-bottom:${exportHeaderImageConfig.marginBottom}px;`;

    let html = `
        <div class="export-report" style="padding: 20px; background: white; border-radius: 8px; font-family: 'Times New Roman', Times, serif; color: black;">
            <img src="${headerSrc}" alt="Header" style="${headerImageStyle}" />
            <div style="margin: 0 0 0 px 0; font-size: 14px; font-weight: bold;">Bulan: ${periodeLabel || 'Semua Bulan'}</div>

            <table class="export-report-table" style="width: 100%; border-collapse: collapse; margin-top: 0; font-size: 13px; font-family: 'Times New Roman', Times, serif; border: none; color: black; background: white; page-break-inside: auto; break-inside: auto;">
                <thead>
                    <tr style="background: white; color: black;">
                        <th style="padding: 10px; border: 1px solid black; text-align: center; font-weight: bold;">NO</th>
                        <th style="padding: 10px; border: 1px solid black; text-align: center; font-weight: bold; width: 20%">NAMA</th>
                        <th style="padding: 10px; border: 1px solid black; text-align: center; font-weight: bold; width: 4%;">KELAS</th>
                        <th style="padding: 10px; border: 1px solid black; text-align: center; font-weight: bold; width: 16%;">WALI KELAS</th>
                        <th style="padding: 10px; border: 1px solid black; text-align: center; font-weight: bold; width: 16%;">GURU WALI</th>
                        <th style="padding: 10px; border: 1px solid black; text-align: center; font-weight: bold; width: 28%;">PELANGGARAN</th>
                        <th style="padding: 10px; border: 1px solid black; text-align: center; font-weight: bold; width: 8%;">POIN</th>
                        ${showStatus ? '<th style="padding: 10px; border: 1px solid black; text-align: center; font-weight: bold; width: 10%;">STATUS</th>' : ''}
                    </tr>
                </thead>
                <tbody>
    `;

    // Group logs by student (studentId if available, otherwise by name)
    const grouped = {};
    logs.forEach(log => {
        const studentId = log.student_id || log.studentId;
        const violationId = log.violation_id || log.violationId;
        const student = students.find(s => String(s.id || s.uid) === String(studentId));
        const key = studentId || (log.student_name || student?.name || 'N/A');
        const name = log.student_name || student?.name || 'N/A';
        const kelas = log.class || student?.class || student?.kelas || 'N/A';
        const guruWali = log.guru_wali || log.guruWali || '';
        const waliKelas = log.wali_kelas || log.waliKelas || '';
        const violation = violations.find(v => String(v.id) === String(violationId));
        const violationName = log.violation_name || violation?.name || 'N/A';
        const poin = log.points != null ? log.points : (violation?.points || 0);
        const tanggal = log.date || log.tanggal || log.createdAt || null;
        const statusValue = normalizeExportProcessingStatus(log.processing_status || log.status);
        const statusLabel = getExportViolationStatusLabel(statusValue);

        if (!grouped[key]) {
            grouped[key] = {
                name,
                kelas,
                guruWali,
                waliKelas,
                entries: [],
                totalPoints: 0,
                statusLabel: 'Belum di proses'
            };
        }

        grouped[key].entries.push({ name: violationName, date: tanggal, points: poin, statusLabel, statusValue });
        grouped[key].totalPoints += poin;
    });

    Object.values(grouped).forEach(group => {
        group.statusLabel = getExportStudentStatusLabel(group.entries);
    });

    const groupKeys = Object.keys(grouped);

    // helper: parse class like "X-A" or "XI-K" into numeric grade and section
    function romanToInt(r) {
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

    function parseClass(cls) {
        if (!cls) return {grade: 999, section: ''};
        const s = String(cls).trim();
        // try numeric prefix
        const mNum = s.match(/^(\d{1,2})\s*[-\s]*([A-Za-z])?/i);
        if (mNum) return { grade: Number(mNum[1]), section: (mNum[2]||'').toUpperCase() };
        // try roman (X, XI, XII) optionally with hyphen/space and letter
        const m = s.match(/^([ivxlcdmIVXLCDM]+)\s*[-\s]*([A-Za-z])?/);
        if (m) {
            const grade = romanToInt(m[1]);
            return { grade: grade || 0, section: (m[2]||'').toUpperCase() };
        }
        // fallback: look for leading letter/number
        const parts = s.split(/[-\s]+/);
        const first = parts[0];
        const maybeNum = parseInt(first, 10);
        if (!isNaN(maybeNum)) return { grade: maybeNum, section: (parts[1]||'').charAt(0).toUpperCase() };
        return { grade: 999, section: s.charAt(0).toUpperCase() };
    }

    function compareClass(aCls, bCls) {
        const a = parseClass(aCls);
        const b = parseClass(bCls);
        if (a.grade !== b.grade) return a.grade - b.grade;
        if (a.section && b.section) return a.section.localeCompare(b.section);
        if (a.section) return -1;
        if (b.section) return 1;
        return 0;
    }

    // sort group keys by kelas (grade+section) ascending
    const sortedGroupKeys = groupKeys.sort((a, b) => compareClass(grouped[a].kelas, grouped[b].kelas));

    sortedGroupKeys.forEach((gkey, gi) => {
        const g = grouped[gkey];
        // Sort entries by date ascending (oldest first)
        const sortedEntries = [...g.entries].sort((a, b) => {
            const dateA = new Date(a.date || 0);
            const dateB = new Date(b.date || 0);
            return dateA - dateB;
        });
        // build pelanggaran list with date formatted dd/mm/yyyy per entry
        const pelanggaranHtml = sortedEntries.map(e => {
            const when = e.date ? formatDateShort(e.date) : '-';
            const name = lowercaseAfterComma(e.name);
            const statusMarkup = showStatus ? `<span style="font-size:11px; color:#4b5563;">[${e.statusLabel}]</span>` : '';
            return `<div style="margin-bottom:4px;">${name} (${when}) ${statusMarkup}</div>`;
        }).join('');
        const rowCellBorder = 'border: 1px solid black;';

        html += `
            <tr class="export-report-row" style="background: white; page-break-inside: avoid; break-inside: avoid;">
                <td style="padding: 8px; ${rowCellBorder} text-align: center; width: 6%;">${gi + 1}</td>
                <td style="padding: 8px; ${rowCellBorder} text-align: left; width: 16%;">${g.name}</td>
                <td style="padding: 8px; ${rowCellBorder} text-align: center; width: 8%;">${formatKelasAsRoman(g.kelas)}</td>
                <td style="padding: 8px; ${rowCellBorder} text-align: center; width: 16%;">${g.waliKelas}</td>
                <td style="padding: 8px; ${rowCellBorder} text-align: center; width: 16%;">${g.guruWali}</td>
                <td style="padding: 8px; ${rowCellBorder} vertical-align: middle; text-align: left; width: 28%;">${pelanggaranHtml}</td>
                <td style="padding: 8px; ${rowCellBorder} text-align: center; width: 8%;">${g.totalPoints}</td>
                ${showStatus ? `<td style="padding: 8px; ${rowCellBorder} text-align: center; width: 10%;">${g.statusLabel}</td>` : ''}
            </tr>
        `;
    });

    const totalPoints = logs.reduce((sum, log) => {
        const violationId = log.violation_id || log.violationId;
        const violation = violations.find(v => String(v.id) === String(violationId));
        return sum + (log.points != null ? log.points : (violation?.points || 0));
    }, 0);

    html += `
                </tbody>
            </table>
            <!-- Footer: Manual Signature Area -->
            <div class="export-signature" style="margin-top: 40px; font-family: 'Times New Roman', Times, serif; color: black; font-size: 12px; page-break-inside: avoid; break-inside: avoid;">
                <div style="display: flex; justify-content: space-between;">
                    <div style="width: 48%;">
                        <div style="margin:0; line-height:1;">Mengetahui,</div>
                        <div style="margin:0; line-height:1;">Wakasek Kesiswaan,</div>
                        <div style="margin-top: 80px; line-height:1; letter-spacing:0;">
                            <u style="text-decoration-thickness:1px;">I Komang Mudita, S.Pd</u>
                        </div>
                        <div style="margin-top:4px; line-height:1;">NIP. 19830828 202221 1 008</div>
                    </div>
                    <div style="width: 48%; text-align: right;">
                        <div style="margin-top: 15px; transform: translateX(-70px);">Koordinator BK,</div>
                        <div style="margin-top: 70px;">
                            (................................................)
                        </div>
                        <div style="transform: translateX(-130px); margin-top:6px;">NIP.</div>
                    </div>
                </div>
            </div>
        </div>
    `;

    return html;
}

// Generate Barang Sitaan Preview
function generateBarangPreview(data) {
    const allBarang = Array.isArray(data.barangList) ? data.barangList : [];
    const barangList = filterBarangByPeriode(getGuardianScopedBarang(allBarang));
    
    if (barangList.length === 0) {
        let pesan = '';
        const periode = getPeriodeFilter();
        if (periode === 'bulanan') {
            const selectedMonths = getSelectedMonths();
            pesan = selectedMonths.length > 0 
                ? `Tidak ada data barang sitaan untuk bulan yang dipilih.`
                : `Tidak ada data barang sitaan. Silakan pilih bulan terlebih dahulu.`;
        } else if (periode === 'tahunan-ajaran') {
            pesan = `Tidak ada data barang sitaan untuk Tahun Ajaran ${getTahunAjaranYear()}/${parseInt(getTahunAjaranYear()) + 1}.`;
        }
        
        return `
            <div class="empty-state">
                <p style="color: var(--text-light);">${pesan}</p>
            </div>
        `;
    }

    const headerSrc = '/Aset/image/PBS HEADER.png';
    
    // Generate periode label for header
    const periode = getPeriodeFilter();
    let periodeLabel = '';
    if (periode === 'bulanan') {
        const selectedMonths = getSelectedMonths();
        const months = ['Januari','Februari','Maret','April','Mei','Juni','Juli','Agustus','September','Oktober','November','Desember'];
        const monthNames = selectedMonths.map(m => months[parseInt(m) - 1]).join(', ');
        const tahun = getBulananYear();
        periodeLabel = `${monthNames} ${tahun}`;
    } else if (periode === 'tahunan-ajaran') {
        const tahun = getTahunAjaranYear();
        periodeLabel = `Tahun Ajaran ${tahun}/${parseInt(tahun) + 1} (Juli - Juni)`;
    }

    const headerImageStyle = `width:calc(100% + ${exportHeaderImageConfig.extraWidth}px); margin-left:-${exportHeaderImageConfig.sideMargin}px; margin-right:-${exportHeaderImageConfig.sideMargin}px; box-sizing:border-box; max-height:${exportHeaderImageConfig.maxHeight}px; object-fit:cover; display:block; margin-bottom:${exportHeaderImageConfig.marginBottom}px;`;

    let html = `
        <div class="export-report" style="padding: 20px; background: white; border-radius: 8px; font-family: 'Times New Roman', Times, serif; color: black;">
            <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:16px; margin-bottom:10px; flex-wrap:wrap;">
            <img src="${headerSrc}" alt="Header" style="${headerImageStyle}" />
            <div style="font-size:12px; text-align:left; margin:0; padding:0;">
                <strong>Bulan: ${periodeLabel}</strong>
            </div>
            </div>
            
            <table class="export-report-table" style="width: 100%; border-collapse: collapse; margin-top: 0; font-size: 13px; font-family: 'Times New Roman', Times, serif; border: none; color: black; background: white; page-break-inside: auto; break-inside: auto;">
                <thead>
                    <tr style="background: white; color: black;">
                        <th style="padding: 10px; border: 1px solid black; text-align: center; font-weight: bold;">No</th>
                        <th style="padding: 10px; border: 1px solid black; text-align: center; font-weight: bold;">Tanggal</th>
                        <th style="padding: 10px; border: 1px solid black; text-align: center; font-weight: bold;">Nama</th>
                        <th style="padding: 10px; border: 1px solid black; text-align: center; font-weight: bold;">Kelas</th>
                        <th style="padding: 10px; border: 1px solid black; text-align: center; font-weight: bold;">Jenis Barang</th>
                        <th style="padding: 10px; border: 1px solid black; text-align: center; font-weight: bold;">Pencatat</th>
                        <th style="padding: 10px; border: 1px solid black; text-align: center; font-weight: bold;">Keterangan</th>
                    </tr>
                </thead>
                <tbody>
    `;

    barangList.forEach((barang, index) => {
        const rowBg = 'white';
        const rowCellBorder = 'border: 1px solid black;';
        html += `
            <tr class="export-report-row" style="background: ${rowBg}; page-break-inside: avoid; break-inside: avoid;">
                <td style="padding: 8px; ${rowCellBorder} text-align: center;">${index + 1}</td>
                <td style="padding: 8px; ${rowCellBorder} text-align: center;">${formatDateShort(barang.tanggal)}</td>
                <td style="padding: 8px; ${rowCellBorder} text-align: center;">${barang.namaSiswa || '-'}</td>
                <td style="padding: 8px; ${rowCellBorder} text-align: center;">${formatKelasAsRoman(barang.kelasSiswa || '-')}</td>
                <td style="padding: 8px; ${rowCellBorder} text-align: center;">${barang.jenisBarang}</td>
                <td style="padding: 8px; ${rowCellBorder} text-align: center;">${barang.pencatat}</td>
                <td style="padding: 8px; ${rowCellBorder} text-align: left;">${barang.status ? barang.status + (barang.keterangan ? ' - ' + barang.keterangan : '') : (barang.keterangan || '-')}</td>
            </tr>
        `;
    });

    html += `
                </tbody>
            </table>
        </div>
    `;

    return html;
}

// Generate Ringkasan Preview
function generateRingkasanPreview(data) {
    const logs = Array.isArray(data.logs) ? data.logs : [];
    const barangList = Array.isArray(data.barangList) ? data.barangList : [];
    const violations = Array.isArray(data.violations) ? data.violations : [];

    const totalPoints = logs.reduce((sum, log) => {
        const violationId = log.violation_id || log.violationId;
        const violation = violations.find(v => String(v.id) === String(violationId));
        return sum + (log.points != null ? log.points : (violation?.points || 0));
    }, 0);
    const doneCount = logs.filter(log => (log.processing_status || log.status || 'belum') === 'selesai').length;
    const progressCount = logs.filter(log => (log.processing_status || log.status || 'belum') === 'proses').length;
    const pendingCount = logs.filter(log => (log.processing_status || log.status || 'belum') === 'belum').length;

    let html = `
        <div style="padding: 20px; background: white; border-radius: 8px;">
            <h3 style="margin-top: 0; color: var(--primary-navy); border-bottom: 3px solid var(--primary-navy); padding-bottom: 10px;">
                RINGKASAN LAPORAN KESELURUHAN
            </h3>
            <p style="color: #666; font-size: 13px; margin: 10px 0;">
                Tanggal Export: ${new Date().toLocaleDateString('id-ID', { 
                    year: 'numeric', 
                    month: 'long', 
                    day: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit'
                })}<br>
                Periode: ${getPeriodeLabel(getPeriodeFilter())}<br>
                Bulan Export: ${getExportMonthLabel(getExportMonth())}<br>
                Tahun Export: ${getExportYear()}
            </p>
            
            <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 15px; margin-top: 20px;">
                <div style="padding: 15px; background: #e3f2fd; border-radius: 8px; border-left: 4px solid #2196F3;">
                    <p style="margin: 0; color: #1976D2; font-size: 13px; font-weight: bold;">DATA PELANGGARAN</p>
                    <p style="margin: 5px 0 0 0; font-size: 24px; color: #2196F3; font-weight: bold;">${logs.length}</p>
                    <p style="margin: 5px 0 0 0; font-size: 12px; color: #666;">Total Pelanggaran Tercatat</p>
                </div>
                
                <div style="padding: 15px; background: #f3e5f5; border-radius: 8px; border-left: 4px solid #9C27B0;">
                    <p style="margin: 0; color: #7B1FA2; font-size: 13px; font-weight: bold;">TOTAL POIN</p>
                    <p style="margin: 5px 0 0 0; font-size: 24px; color: #9C27B0; font-weight: bold;">${totalPoints}</p>
                    <p style="margin: 5px 0 0 0; font-size: 12px; color: #666;">Akumulasi Poin Pelanggaran</p>
                </div>
                
                <div style="padding: 15px; background: #f3e5f5; border-radius: 8px; border-left: 4px solid #FF9800;">
                    <p style="margin: 0; color: #E65100; font-size: 13px; font-weight: bold;">BARANG SITAAN</p>
                    <p style="margin: 5px 0 0 0; font-size: 24px; color: #FF9800; font-weight: bold;">${barangList.length}</p>
                    <p style="margin: 5px 0 0 0; font-size: 12px; color: #666;">Item Barang Terdaftar</p>
                </div>
                
                <div style="padding: 15px; background: #e8f5e9; border-radius: 8px; border-left: 4px solid #4CAF50;">
                    <p style="margin: 0; color: #2E7D32; font-size: 13px; font-weight: bold;">RATA-RATA</p>
                    <p style="margin: 5px 0 0 0; font-size: 24px; color: #4CAF50; font-weight: bold;">${(totalPoints / Math.max(logs.length, 1)).toFixed(1)}</p>
                    <p style="margin: 5px 0 0 0; font-size: 12px; color: #666;">Poin per Pelanggaran</p>
                </div>
            </div>
            
            <div style="margin-top: 30px; padding: 20px; background: #f5f5f5; border-radius: 8px;">
                <h4 style="margin-top: 0; color: var(--primary-navy);">Informasi Sekolah</h4>
                <p style="margin: 5px 0; font-size: 13px;">
                    <strong>Nama Sekolah:</strong> SMAN 1 Sidoarjo<br>
                    <strong>Sistem:</strong> KAMTIB - Sistem Pendataan Terpadu<br>
                    <strong>Modul:</strong> Pendataan Pelanggaran & Barang Sitaan<br>
                    <strong>Generated:</strong> ${new Date().toLocaleDateString('id-ID', { day: '2-digit', month: 'long', year: 'numeric' })}, ${new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', hour12: false })}
                </p>
            </div>
        </div>
    `;

    return html;
}

// Export laporan
async function exportLaporan() {
    const jenisLaporan = document.getElementById('jenisLaporan').value;
    const format = document.getElementById('formatExport').value;
    
    Swal.fire({
        title: 'Proses Export',
        html: '<div class="spinner" style="margin: 0 auto;"></div><p>Sedang mempersiapkan file...</p>',
        allowOutsideClick: false,
        didOpen: () => {
            Swal.showLoading();
        }
    });

    try {
        if (format === 'pdf') {
            await exportToPDF(jenisLaporan);
        } else if (format === 'excel') {
            await exportToExcel(jenisLaporan);
        } else if (format === 'word') {
            await exportToWord(jenisLaporan);
        }
        
        Swal.close();
    } catch (error) {
        Swal.fire('Gagal', 'Terjadi kesalahan saat export: ' + error.message, 'error');
    }
}

// Export to PDF
async function exportToPDF(jenisLaporan, printWindow = null) {
    const filename = `${getExportFileName(jenisLaporan)}.pdf`;
    const data = await loadExportData();
    
    let html = '';
    switch(jenisLaporan) {
        case 'pelanggaran':
            html = generatePelanggaranPreview(data);
            break;
        case 'barang':
            html = generateBarangPreview(data);
            break;
        case 'rekap-poin':
            html = generateRekapPoinPreview(data);
            break;
    }

    const element = document.createElement('div');
    element.className = 'pdf-export-root';
    element.innerHTML = html;

    async function saveRenderedPagesAsPdf(pages, fallbackRoot) {
        const JsPDF = window.jspdf?.jsPDF || window.jsPDF;
        const hasDirectRenderer = typeof window.html2canvas === 'function' && JsPDF;

        function printRenderedPages(pageImages) {
            const pagesMarkup = pageImages.map(image =>
                `<img class="print-page-image" src="${image}" alt="Halaman laporan">`
            ).join('');
            printWindow.document.open();
            printWindow.document.write(`
                <!DOCTYPE html>
                <html>
                    <head>
                        <meta charset="UTF-8">
                        <title>Cetak Laporan</title>
                        <style>
                            @page { size: 215mm 330mm; margin: 0; }
                            html, body { margin: 0; padding: 0; }
                            .print-page-image {
                                display: block;
                                width: 215mm;
                                height: 330mm;
                                page-break-after: always;
                                break-after: page;
                            }
                            .print-page-image:last-child {
                                page-break-after: auto;
                                break-after: auto;
                            }
                        </style>
                    </head>
                    <body>${pagesMarkup}</body>
                </html>
            `);
            printWindow.addEventListener('load', () => {
                printWindow.focus();
                printWindow.print();
            }, { once: true });
            printWindow.document.close();
        }

        if (!hasDirectRenderer) {
            if (typeof window.html2pdf !== 'function') {
                throw new Error('Library PDF belum siap. Silakan refresh halaman dan coba lagi.');
            }
            if (printWindow) {
                const pageImages = [];
                for (const page of pages) {
                    const canvas = await window.html2pdf().set({
                        html2canvas: {
                            scale: 2,
                            useCORS: true,
                            backgroundColor: '#ffffff',
                            scrollX: 0,
                            scrollY: 0
                        },
                        jsPDF: { orientation: 'portrait', unit: 'mm', format: [215, 330] }
                    }).from(page).toCanvas().get('canvas');
                    pageImages.push(canvas.toDataURL('image/jpeg', 0.98));
                }
                printRenderedPages(pageImages);
                return;
            }
            await window.html2pdf().set({
                margin: 0,
                filename: filename,
                image: { type: 'jpeg', quality: 0.98 },
                html2canvas: { scale: 2, useCORS: true, scrollX: 0, scrollY: 0 },
                pagebreak: { mode: ['css'] },
                jsPDF: { orientation: 'portrait', unit: 'mm', format: [215, 330] }
            }).from(fallbackRoot || pages[0]).save();
            return;
        }

        const pdf = new JsPDF({
            orientation: 'portrait',
            unit: 'mm',
            format: [215, 330],
            compress: true
        });
        const pageImages = [];

        for (let index = 0; index < pages.length; index++) {
            const canvas = await window.html2canvas(pages[index], {
                scale: 2,
                useCORS: true,
                backgroundColor: '#ffffff',
                scrollX: 0,
                scrollY: 0
            });
            const imageData = canvas.toDataURL('image/jpeg', 0.98);
            pageImages.push(imageData);
            if (index > 0) pdf.addPage([215, 330], 'portrait');
            pdf.addImage(imageData, 'JPEG', 0, 0, 215, 330);
        }

        if (printWindow) {
            printRenderedPages(pageImages);
            return;
        }

        pdf.save(filename);
    }

    const report = element.querySelector('.export-report');
    const sourceTable = report?.querySelector('.export-report-table');
    if (!report || !sourceTable) {
        const emptyPdfPage = document.createElement('div');
        emptyPdfPage.style.cssText = [
            'width: 215mm',
            'height: 330mm',
            'box-sizing: border-box',
            'padding: 20mm',
            'background: white',
            'font-family: "Times New Roman", Times, serif',
            'color: black'
        ].join(';');
        emptyPdfPage.innerHTML = html;
        document.body.appendChild(emptyPdfPage);
        await saveRenderedPagesAsPdf([emptyPdfPage], emptyPdfPage);
        emptyPdfPage.remove();
        if (!printWindow) Swal.fire('Berhasil', `File PDF berhasil diunduh: ${filename}`, 'success');
        return;
    }

    const sourceRows = Array.from(sourceTable.querySelectorAll('tbody > tr'));
    const sourceSignature = report.querySelector('.export-signature');
    const introNodes = Array.from(report.children).filter(node =>
        node !== sourceTable && node !== sourceSignature
    );

    const pageRoot = document.createElement('div');
    pageRoot.className = 'pdf-pages-root';
    pageRoot.style.cssText = [
        'width: 215mm',
        'margin: 0',
        'background: white',
        'pointer-events: none',
        'font-family: "Times New Roman", Times, serif',
        'color: black'
    ].join(';');

    const pageStyles = document.createElement('style');
    pageStyles.textContent = `
        .pdf-page {
            width: 215mm;
            height: 330mm;
            box-sizing: border-box;
            padding: 20mm;
            overflow: hidden;
            background: white;
        }
        .pdf-page > .export-report-table {
            width: 100% !important;
            margin: 0 !important;
            border-collapse: collapse !important;
            table-layout: auto !important;
        }
        .pdf-page tr {
            page-break-inside: avoid !important;
            break-inside: avoid !important;
        }
    `;
    pageRoot.appendChild(pageStyles);
    document.body.appendChild(pageRoot);

    let page;
    let pageTable;
    let pageBody;

    function createPage(includeIntro) {
        page = document.createElement('div');
        page.className = 'pdf-page';
        if (includeIntro) {
            introNodes.forEach(node => page.appendChild(node.cloneNode(true)));
        }
        pageTable = sourceTable.cloneNode(false);
        if (includeIntro && sourceTable.tHead) {
            pageTable.appendChild(sourceTable.tHead.cloneNode(true));
        }
        pageBody = document.createElement('tbody');
        pageTable.appendChild(pageBody);
        page.appendChild(pageTable);
        pageRoot.appendChild(page);
    }

    function addRow(row) {
        pageBody.appendChild(row);
        if (page.scrollHeight > page.clientHeight && pageBody.rows.length > 1) {
            pageBody.removeChild(row);
            createPage(false);
            pageBody.appendChild(row);
        }
    }

    createPage(true);
    sourceRows.forEach(row => addRow(row.cloneNode(true)));

    if (sourceSignature) {
        const signature = sourceSignature.cloneNode(true);
        page.appendChild(signature);
        if (page.scrollHeight > page.clientHeight) {
            page.removeChild(signature);
            createPage(false);
            page.appendChild(signature);
        }
    }

    await saveRenderedPagesAsPdf(Array.from(pageRoot.querySelectorAll('.pdf-page')), pageRoot);
    pageRoot.remove();

    if (!printWindow) Swal.fire('Berhasil', `File PDF berhasil diunduh: ${filename}`, 'success');
}

// Export to a formatted Excel workbook
async function exportToExcel(jenisLaporan) {
    if (typeof XLSX === 'undefined') {
        throw new Error('Library Excel belum siap. Silakan refresh halaman dan coba lagi.');
    }

    const rows = [];
    const monthNames = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
    const selectedMonths = getSelectedMonths();
    const periodLabel = jenisLaporan === 'rekap-poin'
        ? getRekapPeriodeLabel().toUpperCase()
        : getPeriodeFilter() === 'bulanan'
            ? selectedMonths.map(month => monthNames[parseInt(month, 10) - 1]).filter(Boolean).join(', ').toUpperCase()
            : `TAHUN AJARAN ${getTahunAjaranYear()}`;
    const periodYear = jenisLaporan === 'rekap-poin' || getPeriodeFilter() !== 'bulanan' ? '' : getBulananYear();
    const reportTitle = jenisLaporan === 'pelanggaran'
        ? `CATATAN PELANGGARAN SISWA ${periodLabel} ${periodYear}`.trim()
        : jenisLaporan === 'rekap-poin'
            ? `REKAP POIN SISWA ${periodLabel}`.trim()
            : `DATA BARANG SITAAN SISWA ${periodLabel} ${periodYear}`.trim();

    if (jenisLaporan === 'pelanggaran') {
        const data = await loadExportData();
        const allLogs = Array.isArray(data.logs) ? data.logs : [];
        const logs = filterLogsByPeriode(getGuardianScopedLogs(allLogs));
        const students = Array.isArray(data.students) ? data.students : [];
        const violations = Array.isArray(data.violations) ? data.violations : [];
        const showStatus = isStatusInExportEnabled();

        rows.push(showStatus
            ? ['No', 'Nama', 'Kelas', 'Wali Kelas', 'Guru Wali', 'Pelanggaran', 'Poin', 'Status']
            : ['No', 'Nama', 'Kelas', 'Wali Kelas', 'Guru Wali', 'Pelanggaran', 'Poin']);
        
        logs.forEach((log, index) => {
            const studentId = log.student_id || log.studentId;
            const violationId = log.violation_id || log.violationId;
            const student = students.find(s => String(s.id || s.uid) === String(studentId));
            const violation = violations.find(v => String(v.id) === String(violationId));
            const name = log.student_name || student?.name || 'N/A';
            const kelas = log.class || student?.class || student?.kelas || 'N/A';
            const violationName = log.violation_name || violation?.name || 'N/A';
            const violationDate = log.date || log.tanggal || log.createdAt || '';
            const violationWithDate = violationDate
                ? `${violationName} (${formatDateShort(violationDate)})`
                : violationName;
            const poin = log.points != null ? log.points : (violation?.points || 0);
            const guruWali = log.guru_wali || log.guruWali || '';
            const waliKelas = log.wali_kelas || log.waliKelas || '';
            const statusLabel = getExportViolationStatusLabel(log.processing_status || log.status);
            const row = [index + 1, name, kelas, waliKelas, guruWali, violationWithDate, poin];
            if (showStatus) row.push(statusLabel);
            rows.push(row);
        });
    } else if (jenisLaporan === 'barang') {
        const data = await loadExportData();
        const allBarang = Array.isArray(data.barangList) ? data.barangList : [];
        const barangList = filterBarangByPeriode(getGuardianScopedBarang(allBarang));
        rows.push(['No', 'Tanggal', 'Nama', 'Kelas', 'Jenis Barang', 'Pencatat', 'Keterangan']);
        
        barangList.forEach((barang, index) => {
            const exportKeterangan = barang.status ? barang.status + (barang.keterangan ? ' - ' + barang.keterangan : '') : (barang.keterangan || '-');
            const kelasValue = barang.kelasSiswa ? formatKelasAsRoman(barang.kelasSiswa) : '-';
            rows.push([index + 1, barang.tanggal, barang.namaSiswa || '-', kelasValue, barang.jenisBarang, barang.pencatat, exportKeterangan]);
        });
    } else if (jenisLaporan === 'rekap-poin') {
        const data = await loadExportData();
        rows.push(['No', 'Nama', 'Kelas', 'Wali Kelas', 'Guru Wali', 'Pelanggaran', 'Total Poin']);
        getRekapPoinGroups(data).forEach((group, index) => {
            const violationList = group.violations
                .sort((left, right) => (left.date?.getTime() || 0) - (right.date?.getTime() || 0))
                .map(item => `${item.name}${item.date ? ` (${formatDateShort(item.date)})` : ''}`)
                .join('\n');
            rows.push([index + 1, group.name, formatKelasAsRoman(group.className), group.waliKelas, group.guruWali, violationList, group.totalPoints]);
        });
    }

    rows.unshift([reportTitle]);
    const worksheet = XLSX.utils.aoa_to_sheet(rows);
    const lastColumn = Math.max((rows[1]?.length || 1) - 1, 0);
    worksheet['!merges'] = [{
        s: { r: 0, c: 0 },
        e: { r: 0, c: lastColumn }
    }];
    const centeredColumns = jenisLaporan === 'pelanggaran'
        ? new Set([0, 2, 6])
        : jenisLaporan === 'rekap-poin'
            ? new Set([0, 2, 6])
        : new Set([0, 1, 3]);
    const border = {
        top: { style: 'thin', color: { rgb: 'D9D9D9' } },
        bottom: { style: 'thin', color: { rgb: 'D9D9D9' } },
        left: { style: 'thin', color: { rgb: 'D9D9D9' } },
        right: { style: 'thin', color: { rgb: 'D9D9D9' } }
    };
    rows.forEach((row, rowIndex) => {
        row.forEach((value, columnIndex) => {
            const cell = worksheet[XLSX.utils.encode_cell({ r: rowIndex, c: columnIndex })];
            if (!cell) return;
            cell.s = {
                font: {
                    name: 'Times New Roman',
                    sz: rowIndex === 0 ? 14 : 12,
                    bold: rowIndex <= 1,
                    color: { rgb: '000000' }
                },
                alignment: {
                    horizontal: rowIndex <= 1 || centeredColumns.has(columnIndex) ? 'center' : 'left',
                    vertical: 'center',
                    wrapText: true
                },
                border
            };
        });
    });
    const columnWidths = [
        { wch: 7, wpx: 58 },
        { wch: 30, wpx: 220 },
        { wch: 12, wpx: 90 },
        { wch: 32, wpx: 235 },
        { wch: 32, wpx: 235 },
        { wch: 48, wpx: 350 },
        { wch: 12, wpx: 85 },
        { wch: 22, wpx: 160 }
    ];
    worksheet['!cols'] = columnWidths.slice(0, rows[1]?.length || 0);
    worksheet['!rows'] = rows.map((row, rowIndex) => ({ hpt: rowIndex === 0 ? 28 : rowIndex === 1 ? 26 : 42 }));
    worksheet['!autofilter'] = { ref: XLSX.utils.encode_range({
        s: { r: 1, c: 0 },
        e: { r: Math.max(rows.length - 1, 1), c: Math.max((rows[1]?.length || 1) - 1, 0) }
    }) };
    worksheet['!freeze'] = { xSplit: 0, ySplit: 2 };

    const workbook = XLSX.utils.book_new();
    const sheetName = jenisLaporan === 'barang' ? 'Barang Sitaan' : jenisLaporan === 'rekap-poin' ? 'Rekap Poin' : 'Pelanggaran';
    XLSX.utils.book_append_sheet(workbook, worksheet, sheetName);
    XLSX.writeFile(workbook, `${getExportFileName(jenisLaporan)}.xlsx`);

    Swal.fire('Berhasil', 'File Excel (.xlsx) berhasil diunduh', 'success');
}

// Export to Word (simple HTML approach)
async function exportToWord(jenisLaporan) {
    const data = await loadExportData();
    let html = '';
    switch(jenisLaporan) {
        case 'pelanggaran':
            html = generatePelanggaranPreview(data);
            break;
        case 'barang':
            html = generateBarangPreview(data);
            break;
        case 'rekap-poin':
            html = generateRekapPoinPreview(data);
            break;
    }

    const docContent = `
        <!DOCTYPE html>
        <html>
            <head>
                <meta charset="UTF-8">
                <style>
                    @page { size: A4 portrait; margin: 10mm; }
                    body { font-family: 'Times New Roman', Times, serif; line-height: 1.35; margin: 0; color: #000; }
                    table { width: 100%; border-collapse: collapse; table-layout: fixed; margin: 15px 0; page-break-inside: auto; break-inside: auto; border: 0 !important; }
                    thead { display: table-header-group; }
                    tfoot { display: table-footer-group; }
                    tr { page-break-inside: avoid; break-inside: avoid; page-break-after: auto; }
                    .export-signature { page-break-inside: avoid; break-inside: avoid; }
                    td, th { vertical-align: top; overflow-wrap: anywhere; word-break: normal; }
                    th, td { padding: 8px; border: 1px solid #ddd; text-align: left; }
                    th { background-color: #430909; color: white; }
                    h3 { color: #430909; border-bottom: 2px solid #430909; padding-bottom: 10px; }
                    .summary { margin: 20px 0; padding: 15px; background-color: #f5f5f5; border-radius: 5px; }
                </style>
            </head>
            <body>
                ${html}
            </body>
        </html>
    `;

    const blob = new Blob([docContent], { type: 'application/msword' });
    const link = document.createElement('a');
    const url = URL.createObjectURL(blob);
    
    link.setAttribute('href', url);
    link.setAttribute('download', `Laporan_${jenisLaporan}_${new Date().toISOString().split('T')[0]}.doc`);
    link.setAttribute('download', `${getExportFileName(jenisLaporan)}.doc`);
    link.style.visibility = 'hidden';
    
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    Swal.fire('Berhasil', 'File Word berhasil diunduh', 'success');
}

// Print laporan
async function cetakLaporan() {
    const printWindow = window.open('', '_blank', 'width=900,height=600');
    if (!printWindow) {
        Swal.fire('Tidak dapat mencetak', 'Izinkan pop-up untuk membuka pratinjau cetak.', 'warning');
        return;
    }

    try {
        const jenisLaporan = document.getElementById('jenisLaporan').value;
        await exportToPDF(jenisLaporan, printWindow);
    } catch (error) {
        printWindow.close();
        Swal.fire('Gagal mencetak', 'Terjadi kesalahan saat menyiapkan cetakan: ' + error.message, 'error');
    }
}

// Utility: Format date short
function formatDateShort(dateStr) {
    const options = { year: 'numeric', month: '2-digit', day: '2-digit' };
    return new Date(dateStr).toLocaleDateString('id-ID', options);
}

function getBarangExportValue(barang, fieldNames) {
    for (const fieldName of fieldNames) {
        const value = barang?.[fieldName];
        if (value !== undefined && value !== null && String(value).trim() !== '') {
            return value;
        }
    }
    return '';
}

function formatBarangExportValue(barang, fieldNames) {
    const value = getBarangExportValue(barang, fieldNames);
    if (value === '') return '-';

    if (typeof value === 'boolean') {
        return value ? 'Ya' : 'Tidak';
    }

    const normalized = String(value).trim().toLowerCase();
    if (['true', 'ya', 'y', 'sudah', 'tercetak', 'printed', 'print', 'ok'].includes(normalized)) return 'Ya';
    if (['false', 'tidak', 't', 'belum', 'pending', 'none', '-'].includes(normalized)) return 'Tidak';

    return String(value);
}

if (typeof module !== 'undefined') {
    module.exports = {
        isStatusInExportEnabled
    };
}
