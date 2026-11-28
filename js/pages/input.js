// ========================================
// KAMTIB SMANSA - Input Form Logic
// ========================================

// ========================================
// INITIALIZE FORM
// ========================================

let studentsList = [];
let classStudentsCache = {};
let selectedStudentUid = null;
let selectedViolations = [];
let currentViolationSelection = null;
const VIOLATION_PAGE_SIZE = 10;
let violationPageNumber = 1;
let studentsIndex = []; // cached normalized index for fast search
let studentsFullIndex = []; // full indexed student data
let studentsPrefetching = false;
let studentsLoadPromise = null;
let inputSubmitHandlerAttached = false;
let isSubmittingViolation = false;

// Convert student-class internal format (10-A / 11-A / 12-A) to display (X-A / XI-A / XII-A)
function studentClassToDisplay(studentClass) {
    if (!studentClass) return '';
    const v = String(studentClass).trim();
    if (!v) return '';
    if (/^10/i.test(v)) return v.replace(/^10/i, 'X');
    if (/^11/i.test(v)) return v.replace(/^11/i, 'XI');
    if (/^12/i.test(v)) return v.replace(/^12/i, 'XII');
    return v;
}

async function initInputForm() {
    await loadCachedStudents();
    await loadClasses();
    setupStudentNameInput();
    prefetchAllStudents().catch(() => {});
    setupViolationSearch();
    await loadViolations();
    await setupOfficerSelect();
    setupOfficerSearch();
    setupGuardianNameSearch('guruWali', 'guruWaliSuggestions');
    setupGuardianNameSearch('waliKelas', 'waliKelasSuggestions');
    setupFormEventListeners();
    setDefaultViolationDateTime();
}

async function setupOfficerSelect() {
    const searchInput = document.getElementById('officerSearchInput');
    if (!searchInput) return;

    const user = getCurrentUser();
    const officerData = await loadOfficerNames();
    window.KAMTIB_OFFICER_DATA = officerData;
    const options = buildOfficerNameOptions(user, officerData);
    const preferredValue = (() => {
        if (user && user.name) {
            const preferred = String(user.name).trim();
            if (options.includes(preferred)) {
                return preferred;
            }
        }
        return options[0] || '';
    })();

    if (searchInput) {
        searchInput.value = preferredValue || '';
        searchInput.setAttribute('aria-label', 'Penindak atau petugas');
    }
}

function setupOfficerSearch() {
    const searchInput = document.getElementById('officerSearchInput');
    const suggestions = document.getElementById('officerSuggestions');
    if (!searchInput || !suggestions) return;

    const optionsProvider = () => {
        const user = getCurrentUser();
        const officerData = window.KAMTIB_OFFICER_DATA || null;
        const options = buildOfficerNameOptions(user, officerData);
        return Array.from(new Set([...(Array.isArray(options) ? options : []), searchInput.value || ''].filter(Boolean)));
    };

    setupAutocompleteInput(searchInput, suggestions, optionsProvider, (value) => {
        searchInput.value = value || '';
    });
}

function setupGuardianNameSearch(inputId, suggestionsId) {
    const input = document.getElementById(inputId);
    const suggestions = document.getElementById(suggestionsId);
    if (!input || !suggestions) return;

    const optionsProvider = () => {
        const currentValue = input.value || '';
        const user = getCurrentUser();
        const names = buildOfficerNameOptions(user);
        return Array.from(new Set([...(Array.isArray(names) ? names : []), currentValue].filter(Boolean)));
    };

    setupAutocompleteInput(input, suggestions, optionsProvider, (value) => {
        input.value = value || '';
    });
}

function setupAutocompleteInput(input, suggestions, optionsProvider, onSelect) {
    if (!input || !suggestions) return;

    const onInput = debounce(function() {
        renderAutocompleteSuggestions(input, suggestions, optionsProvider(), onSelect);
    }, 80);

    input.addEventListener('input', onInput);
    input.addEventListener('focus', function() {
        renderAutocompleteSuggestions(this, suggestions, optionsProvider(), onSelect);
    });
    input.addEventListener('click', function(event) {
        event.stopPropagation();
        renderAutocompleteSuggestions(this, suggestions, optionsProvider(), onSelect);
    });
    input.addEventListener('keydown', function(e) {
        const items = suggestions.querySelectorAll('li');
        if (!items.length) return;
        const active = suggestions.querySelector('li.active');
        let index = Array.from(items).indexOf(active);
        if (e.key === 'ArrowDown') {
            index = index < items.length - 1 ? index + 1 : 0;
            e.preventDefault();
        }
        if (e.key === 'ArrowUp') {
            index = index > 0 ? index - 1 : items.length - 1;
            e.preventDefault();
        }
        if (typeof index === 'number' && index >= 0) {
            if (active) active.classList.remove('active');
            items[index].classList.add('active');
        }
        if (e.key === 'Enter') {
            const activeItem = suggestions.querySelector('li.active');
            if (activeItem) {
                onSelect(activeItem.dataset.value);
                suggestions.innerHTML = '';
                suggestions.style.display = 'none';
                e.preventDefault();
            }
        }
    });
    input.addEventListener('blur', function() {
        setTimeout(() => {
            suggestions.style.display = 'none';
        }, 120);
    });

    document.addEventListener('click', function(event) {
        if (!suggestions.contains(event.target) && event.target !== input) {
            suggestions.style.display = 'none';
        }
    });
}

function renderAutocompleteSuggestions(input, suggestions, options, onSelect) {
    if (!input || !suggestions) return;
    const matches = filterOfficerNames(options, input.value || '').slice(0, 10);

    suggestions.innerHTML = '';
    if (!matches.length) {
        suggestions.style.display = 'none';
        return;
    }

    matches.forEach(name => {
        const li = document.createElement('li');
        li.style.padding = '8px 10px';
        li.style.cursor = 'pointer';
        li.style.borderBottom = '1px solid #f3f4f6';
        li.style.margin = '0';
        li.style.listStyle = 'none';
        li.style.background = '#fff';
        li.textContent = name;
        li.dataset.value = name;
        li.className = 'autocomplete-item';
        li.addEventListener('mousedown', function(event) {
            event.preventDefault();
        });
        li.addEventListener('click', function() {
            onSelect(this.dataset.value);
            suggestions.innerHTML = '';
            suggestions.style.display = 'none';
        });
        suggestions.appendChild(li);
    });
    suggestions.style.display = 'block';
}

function getClasses() {
    const config = (typeof window !== 'undefined' && window.MONGODB_CONFIG) || {};
    const derived = Array.from(new Set((studentsFullIndex || []).map(item => {
        const student = item && item.student ? item.student : item;
        const className = getStudentClass(student);
        return className ? String(className).trim() : '';
    }).filter(Boolean))).sort();

    if (derived.length) return derived;
    if (Array.isArray(config.allClasses) && config.allClasses.length) return config.allClasses;
    if (Array.isArray(studentsList) && studentsList.length) {
        return Array.from(new Set(studentsList.map(student => {
            const className = getStudentClass(student);
            return className ? String(className).trim() : '';
        }).filter(Boolean))).sort();
    }
    return [];
}

async function loadCachedStudents() {
    if (studentsFullIndex.length) return studentsFullIndex;
    if (studentsLoadPromise) return studentsLoadPromise;

    studentsLoadPromise = (async () => {
        try {
            let cached = [];
            const mongoApi = (typeof window !== 'undefined' && window.MongoDBAPI) || (typeof MongoDBAPI !== 'undefined' ? MongoDBAPI : null);

            const supabaseClientInstance = (typeof window !== 'undefined' && window.supabaseClient) || null;
            if (supabaseClientInstance && typeof supabaseClientInstance.from === 'function') {
                try {
                    const studentResult = await fetchAllTableRowsFromSupabase(supabaseClientInstance, 'DATA_SISWA');
                    const { data, error } = studentResult || {};
                    if (!error && Array.isArray(data) && data.length && !isSampleStudentCollection(data)) {
                        cached = dedupeStudents(data);
                        studentsList = cached;
                    }
                } catch (e) {
                    // exact table name check
                }
            }

            if ((!Array.isArray(cached) || !cached.length) && mongoApi && typeof mongoApi.getStudents === 'function') {
                try {
                    const result = await Promise.race([
                        mongoApi.getStudents(),
                        new Promise((_, reject) => setTimeout(() => reject(new Error('MongoDB getStudents timeout')), 1800))
                    ]);
                    cached = Array.isArray(result) ? result : (result && Array.isArray(result.data) ? result.data : []);
                    if (Array.isArray(cached) && cached.length && !isSampleStudentCollection(cached)) {
                        studentsList = dedupeStudents(cached);
                    }
                } catch (e) {
                    console.debug('loadCachedStudents: MongoDB getStudents failed or timed out:', e && e.message ? e.message : e);
                }
            }

            if ((!Array.isArray(cached) || !cached.length) && typeof getStudentsFromFallbackSources === 'function') {
                const fallbackStudents = await getStudentsFromFallbackSources();
                if (Array.isArray(fallbackStudents) && fallbackStudents.length && !isSampleStudentCollection(fallbackStudents)) {
                    cached = dedupeStudents(fallbackStudents);
                    studentsList = cached;
                }
            }

            if ((!Array.isArray(cached) || !cached.length) && mongoApi && typeof mongoApi.getClasses === 'function' && typeof mongoApi.getStudentsByClass === 'function') {
                try {
                    const classes = await mongoApi.getClasses();
                    if (Array.isArray(classes) && classes.length) {
                        const perClassResults = await Promise.allSettled(classes.map(className => 
                            Promise.race([
                                mongoApi.getStudentsByClass(className),
                                new Promise((_, reject) => setTimeout(() => reject(new Error(`MongoDB getStudentsByClass timeout for ${className}`)), 5000))
                            ])
                                .then(result => Array.isArray(result) ? result : (result && Array.isArray(result.data) ? result.data : []))
                        ));
                        const merged = perClassResults.reduce((acc, entry, idx) => {
                            if (entry.status === 'fulfilled' && Array.isArray(entry.value)) {
                                const className = classes[idx];
                                const normalized = normalizeStudentClass(className || '');
                                const rows = entry.value.map(student => ({
                                    ...student,
                                    kelas: student.kelas || student.class || normalized
                                }));
                                return acc.concat(rows);
                            }
                            return acc;
                        }, []);
                        if (merged.length) {
                            cached = dedupeStudents(merged);
                            studentsList = cached;
                        }
                    }
                } catch (e) {
                    console.debug('loadCachedStudents: MongoDB per-class fetch failed:', e && e.message ? e.message : e);
                }
            }

            if (!Array.isArray(cached) || !cached.length) {
                console.warn('loadCachedStudents: not using DBStorage/localStorage fallback, no student data available.');
            }

            if (Array.isArray(cached) && cached.length) {
                studentsList = dedupeStudents(cached);
                studentsFullIndex = studentsList.map(s => ({
                    uid: s.uid || s.id || s.ID || `${getStudentClass(s)}::${getStudentName(s)}`,
                    name: getStudentName(s),
                    nameNorm: normalizeSearchText(getStudentName(s)),
                    class: getStudentClass(s),
                    student: s
                }));
                studentsIndex = studentsFullIndex;
                console.debug('loadCachedStudents loaded', studentsFullIndex.length, 'students');
            }
        } catch (error) {
            console.warn('loadCachedStudents failed:', error && error.message ? error.message : error);
        }

        return studentsFullIndex;
    })();

    try {
        return await studentsLoadPromise;
    } finally {
        studentsLoadPromise = null;
    }
}

async function getStudentsByClass(className) {
    const mongoApi = (typeof window !== 'undefined' && window.MongoDBAPI) || (typeof MongoDBAPI !== 'undefined' ? MongoDBAPI : null);
    const normalizedClassName = normalizeStudentClass(className || '');

    if (mongoApi && typeof mongoApi.getStudentsByClass === 'function') {
        try {
            const result = await Promise.race([
                mongoApi.getStudentsByClass(className),
                new Promise((_, reject) => setTimeout(() => reject(new Error(`MongoDB getStudentsByClass timeout for ${className}`)), 5000))
            ]);
            const data = Array.isArray(result) ? result : (result && Array.isArray(result.data) ? result.data : []);
            if (Array.isArray(data) && data.length) return data.map(student => ({
                ...student,
                kelas: student.kelas || student.class || normalizedClassName
            }));
        } catch (error) {
            console.warn('getStudentsByClass MongoDB failed:', error && error.message ? error.message : error);
        }
    }

    try {
        const fallbackStudents = await getStudentsFromFallbackSources();
        const matched = Array.isArray(fallbackStudents)
            ? fallbackStudents.filter(student => normalizeStudentClass(getStudentClass(student)) === normalizedClassName)
            : [];
        if (matched.length) return matched;
    } catch (error) {
        console.warn('getStudentsByClass fallback failed:', error && error.message ? error.message : error);
    }

    console.warn('getStudentsByClass: no student data available from MongoDB or fallback sources.');
    return [];
}

async function loadStudentsForClass(className) {
    if (!className) {
        studentsList = [];
        return [];
    }
    if (classStudentsCache[className]) {
        studentsList = classStudentsCache[className];
        return studentsList;
    }
    try {
        showStudentLoading(true);
    } catch (e) {}
    const students = await getStudentsByClass(className);
    try { showStudentLoading(false); } catch (e) {}
    classStudentsCache[className] = students;
    studentsList = students;
    return students;
}

function clearStudentSuggestionState() {
    const suggestions = document.getElementById('studentSuggestions');
    if (suggestions) {
        suggestions.innerHTML = '';
        suggestions.style.display = 'none';
    }
}

function getStudentName(student) {
    if (!student || typeof student !== 'object') return '';
    const candidates = [
        student.name,
        student.Nama,
        student.nama,
        student.NAMA,
        student.student_name,
        student.studentName,
        student['nama siswa'],
        student['Nama Siswa'],
        student['Nama'],
        student.nama_siswa,
        student.namaSiswa,
        student.namasiswa,
        student.full_name,
        student.fullName,
        student['NAMA_SISWA'],
        student['nama_siswa'],
        student['Name']
    ];

    for (const value of candidates) {
        const text = String(value || '').trim();
        if (text) return text;
    }
    return '';
}

function getStudentClass(student) {
    if (!student || typeof student !== 'object') return '';
    const candidates = [
        student.class,
        student.Kelas,
        student.kelas,
        student.KELAS,
        student.grade,
        student['kelas'],
        student['Kelas'],
        student.kelas_siswa,
        student.kelasSiswa,
        student.KELAS_SISWA,
        student['kelas siswa'],
        student['kelas_siswa'],
        student['Kelas Siswa'],
        student.tingkat,
        student['tingkat']
    ];

    for (const value of candidates) {
        const text = String(value || '').trim();
        if (text) return text;
    }
    return '';
}

function dedupeStudents(items) {
    if (!Array.isArray(items)) return [];
    const seen = new Map();
    const result = [];

    items.forEach(item => {
        if (!item || typeof item !== 'object') return;

        const name = getStudentName(item);
        const className = getStudentClass(item);
        const nis = String(item.nis || item.NIS || item.student_nis || item.studentId || item['NIS'] || '').trim();
        const normalizedName = normalizeSearchText(name);
        const normalizedClass = normalizeStudentClass(className);

        if (!normalizedName) return;

        const key = nis
            ? `nis:${nis}`
            : `name:${normalizedName}|class:${normalizedClass || 'class'}`;
        if (seen.has(key)) return;
        seen.set(key, true);
        result.push(item);
    });

    return result;
}

function isSampleStudentCollection(items) {
    if (!Array.isArray(items) || !items.length) return false;
    if (items.length > 4) return false;

    const sampleNames = new Set(['ahmad ridho', 'budi santoso', 'siswa demo', 'dewi']);
    const sampleNis = new Set(['001', '002', '003', '1001']);
    const names = [];

    for (const item of items) {
        const name = String(item && (item.name || item.nama || item.full_name || item.nama_siswa || item.namaSiswa || '')).trim().toLowerCase();
        const nis = String(item && (item.nis || item.NIS || item.nis_siswa || item.nisSiswa || '')).trim();
        names.push(name);
        if (!sampleNames.has(name) && !sampleNis.has(nis)) {
            return false;
        }
    }

    return names.length > 0 && names.every(name => sampleNames.has(name) || name === '');
}

function isDemoViolationList(items) {
    if (!Array.isArray(items) || !items.length) return false;
    const demoNames = new Set(['terlambat', 'tidak memakai atribut', 'rambut panjang', 'berkata kasar', 'membolos', 'tidak mengerjakan pr', 'menyontek', 'berkelahi']);
    const demos = items.filter(item => {
        const name = String(item && (item.name || item.nama || item.pelanggaran || item['Pelanggaran'] || item.jenis || '')).trim().toLowerCase();
        return name && demoNames.has(name);
    });
    return items.length > 0 && demos.length === items.length;
}

function lowercaseAfterComma(text) {
    return String(text).replace(/,\s*([A-Z])/g, function(match, letter) {
        return ', ' + letter.toLowerCase();
    });
}

function truncateText(text, maxLength) {
    const str = String(text || '');
    if (str.length <= maxLength) return str;
    return str.slice(0, maxLength - 1).trim() + '…';
}

function normalizeViolationRecord(violation, index = 0) {
    if (!violation || typeof violation !== 'object') return null;

    const name = String(
        violation.name ||
        violation.pelanggaran ||
        violation.Pelanggaran ||
        violation.PELANGGARAN ||
        violation['Pelanggaran'] ||
        violation.jenis_pelanggaran ||
        violation.jenisPelanggaran ||
        violation.jenis ||
        violation['jenis pelanggaran'] ||
        violation['Jenis Pelanggaran'] ||
        violation['jenis_pelanggaran'] ||
        violation.nama ||
        violation.Nama ||
        ''
    ).trim();

    if (!name) return null;

    const pointsValue = Number(
        violation.points ??
        violation.poin ??
        violation.point ??
        violation.Poin ??
        violation.POIN ??
        violation['poin'] ??
        violation['points'] ??
        violation['POIN'] ??
        0
    );
    const detailValue = violation.detail ?? violation.Detail ?? violation.DETAIL ?? violation.details ?? '';
    const details = (Array.isArray(detailValue) ? detailValue : String(detailValue).split(/[,;\r\n]+/))
        .map(detail => String(detail || '').trim())
        .filter(Boolean);

    const idValue = violation.id ?? violation.ID ?? violation._id ?? violation.kode ?? violation.Kode ?? violation['ID'] ?? `${index + 1}`;

    return {
        id: String(idValue || `${index + 1}`),
        name,
        points: Number.isFinite(pointsValue) ? pointsValue : 0,
        details
    };
}

function fetchTableRowsFromSupabase(supabaseClient, tableName) {
    if (!supabaseClient || typeof supabaseClient.from !== 'function') {
        return { data: [], error: null };
    }

    try {
        const query = supabaseClient.from(tableName);
        if (query && typeof query.select === 'function') {
            const selected = query.select(tableName === 'DATA_SISWA'
                ? 'NIS,nama,kelas,guru_wali,wali_kelas,password,kode'
                : 'id,tanggal,waktu,nama_siswa,NIS,kelas,pelanggaran,poin,pencatat,petugas,guru_wali,wali_kelas');
            if (selected && typeof selected.range === 'function') {
                return selected.range(0, 499);
            }
            return selected || { data: [], error: null };
        }
        return { data: Array.isArray(query) ? query : [], error: null };
    } catch (error) {
        return { data: [], error };
    }
}

async function fetchAllTableRowsFromSupabase(supabaseClient, tableName) {
    const pageSize = 500;
    const rows = [];

    if (!supabaseClient || typeof supabaseClient.from !== 'function') {
        return { data: [], error: null };
    }

    for (let start = 0; start < 100000; start += pageSize) {
        try {
            const query = supabaseClient.from(tableName);
            if (!query || typeof query.select !== 'function') return { data: rows, error: null };

            const selected = query.select(tableName === 'DATA_SISWA'
                ? 'NIS,nama,kelas,guru_wali,wali_kelas,password,kode'
                : 'id,tanggal,waktu,nama_siswa,NIS,kelas,pelanggaran,poin,pencatat,petugas,guru_wali,wali_kelas');
            const result = selected && typeof selected.range === 'function'
                ? await selected.range(start, start + pageSize - 1)
                : await selected;
            const { data, error } = result || {};
            if (error) return { data: rows, error };

            const page = Array.isArray(data) ? data : [];
            rows.push(...page);
            if (page.length < pageSize || !selected || typeof selected.range !== 'function') break;
        } catch (error) {
            return { data: rows, error };
        }
    }

    return { data: rows, error: null };
}

function debounce(fn, wait) {
    let timer = null;
    return function(...args) {
        clearTimeout(timer);
        timer = setTimeout(() => fn.apply(this, args), wait);
    };
}

// Normalize string for case-insensitive, accent-insensitive matching
function normalizeSearchText(s) {
    if (!s) return '';
    try {
        return String(s)
            .replace(/\s+/g, ' ')
            .trim()
            .normalize('NFKD')
            .replace(/\p{Diacritic}/gu, '')
            .toLowerCase();
    } catch (e) {
        return String(s)
            .replace(/\s+/g, ' ')
            .trim()
            .normalize('NFKD')
            .replace(/[\u0300-\u036f]/g, '')
            .toLowerCase();
    }
}

    async function getStudentsFromFallbackSources() {
    const storageApi = (typeof window !== 'undefined' && window.DBStorage) || (typeof DBStorage !== 'undefined' ? DBStorage : null);
    const supabaseClientInstance = (typeof window !== 'undefined' && window.supabaseClient) || null;

    if (supabaseClientInstance && typeof supabaseClientInstance.from === 'function') {
        try {
            const studentResult = await fetchAllTableRowsFromSupabase(supabaseClientInstance, 'DATA_SISWA');
            const { data, error } = studentResult || {};
            if (!error && Array.isArray(data) && data.length && !isSampleStudentCollection(data)) {
                return dedupeStudents(data);
            }
        } catch (e) {
            console.warn('getStudentsFromFallbackSources: Supabase failed:', e && e.message ? e.message : e);
        }
    }

    if (storageApi && typeof storageApi.getStudents === 'function') {
        try {
            const result = await storageApi.getStudents();
            if (Array.isArray(result) && result.length && !isSampleStudentCollection(result)) return dedupeStudents(result);
        } catch (e) {
            console.warn('getStudentsFromFallbackSources: DBStorage failed:', e && e.message ? e.message : e);
        }
    }

    try {
        if (typeof localStorage !== 'undefined') {
            const raw = localStorage.getItem('kamtib_students');
            const parsed = raw ? JSON.parse(raw) : null;
            if (Array.isArray(parsed) && parsed.length && !isSampleStudentCollection(parsed)) return dedupeStudents(parsed);
        }
    } catch (e) {
        console.warn('getStudentsFromFallbackSources: localStorage failed:', e && e.message ? e.message : e);
    }

    return [];
}

// ========================================
// LOAD CLASSES
// ========================================

async function loadClasses() {
    try {
        const classes = await getClasses();
        const select = document.getElementById('classSelect');
        if (!select) return;

        select.innerHTML = '<option value="">-- Pilih Kelas --</option>';
        classes.forEach(className => {
            const option = document.createElement('option');
            // display as X-A / XI-A but keep internal value as 10-A/11-A
            const display = (typeof studentClassToDisplay === 'function') ? studentClassToDisplay(className) : className;
            const value = (typeof normalizeStudentClass === 'function') ? normalizeStudentClass(className) : className;
            option.value = value || className;
            option.textContent = display || className;
            select.appendChild(option);
        });
    } catch(error) {
        console.error('Error loading classes:', error);
        const cachedClasses = Array.from(new Set(studentsFullIndex.map(item => normalizeStudentClass(getStudentClass(item.student || item))))).filter(Boolean).sort();
        if (cachedClasses.length) {
            cachedClasses.forEach(className => {
                const option = document.createElement('option');
                option.value = className;
                option.textContent = studentClassToDisplay(className) || className;
                select.appendChild(option);
            });
            return;
        }
    }
}

function setupStudentNameInput() {
    const nameInput = document.getElementById('studentNameInput');
    const suggestions = document.getElementById('studentSuggestions');
    const loadingIndicator = document.getElementById('studentLoading');

    if (!nameInput || !suggestions) return;

    const onInput = debounce(function() {
        selectedStudentUid = null;
        renderStudentSuggestions(nameInput.value);
    }, 80);

    nameInput.addEventListener('input', onInput);

    nameInput.addEventListener('focus', function() {
        renderStudentSuggestions(this.value);
    });

    nameInput.addEventListener('click', function() {
        renderStudentSuggestions(this.value);
    });

    const classSelect = document.getElementById('classSelect');
    if (classSelect) {
        classSelect.addEventListener('change', function() {
            clearStudentSuggestionState();
            const selectedClass = this.value;
            if (selectedClass && studentsFullIndex.length) {
                const filtered = studentsFullIndex
                    .filter(item => normalizeStudentClass(getStudentClass(item.student || item)) === selectedClass)
                    .map(item => item.student);
                classStudentsCache[selectedClass] = filtered;
                studentsList = filtered;
            } else {
                studentsList = [];
                if (selectedClass) {
                    loadStudentsForClass(selectedClass).catch(() => {});
                }
            }
        });
    }

    nameInput.addEventListener('keydown', function(e) {
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            const items = suggestions.querySelectorAll('li');
            if (!items.length) return;
            const active = suggestions.querySelector('li.active');
            let index = Array.from(items).indexOf(active);
            if (index === -1) index = 0;
            if (e.key === 'ArrowDown') index = Math.min(index + 1, items.length - 1);
            if (e.key === 'ArrowUp') index = Math.max(index - 1, 0);
            if (active) active.classList.remove('active');
            items[index].classList.add('active');
            e.preventDefault();
        }
        if (e.key === 'Enter') {
            const active = suggestions.querySelector('li.active');
            if (active) {
                selectStudentSuggestion(active.dataset.uid);
                e.preventDefault();
            }
        }
    });

    nameInput.addEventListener('blur', function() {
        setTimeout(() => {
            if (!selectedStudentUid) {
                const query = (nameInput.value || '').trim().toLowerCase();
                if (!query) return;
                const exact = studentsList.find(student => getStudentName(student).toLowerCase() === query);
                if (exact) {
                    const classValue = getStudentClass(exact);
                    const nameValue = getStudentName(exact);
                    selectStudentSuggestion(exact.uid || `${classValue}::${nameValue}`);
                }
            }
        }, 100);
    });

    document.addEventListener('click', function(event) {
        if (!suggestions.contains(event.target) && event.target !== nameInput) {
            suggestions.style.display = 'none';
        }
    });
}

function setupViolationSearch() {
    const searchInput = document.getElementById('violationSearchInput');
    const suggestions = document.getElementById('violationSuggestions');
    if (!searchInput || !suggestions) return;

    const onInput = debounce(function() {
        currentViolationSelection = null;
        renderViolationDetails(null);
        renderViolationSuggestions(searchInput.value);
        updatePoints();
    }, 80);

    searchInput.addEventListener('input', onInput);
    searchInput.addEventListener('focus', function() {
        renderViolationSuggestions(this.value);
    });
    searchInput.addEventListener('click', function(event) {
        event.stopPropagation();
        renderViolationSuggestions(this.value);
    });

    searchInput.addEventListener('keydown', function(e) {
        const items = suggestions.querySelectorAll('li');
        if (!items.length) return;
        const active = suggestions.querySelector('li.active');
        let index = Array.from(items).indexOf(active);
        if (e.key === 'ArrowDown') {
            index = index < items.length - 1 ? index + 1 : 0;
            e.preventDefault();
        }
        if (e.key === 'ArrowUp') {
            index = index > 0 ? index - 1 : items.length - 1;
            e.preventDefault();
        }
        if (typeof index === 'number' && index >= 0) {
            if (active) active.classList.remove('active');
            items[index].classList.add('active');
        }
        if (e.key === 'Enter') {
            const activeItem = suggestions.querySelector('li.active');
            if (activeItem) {
                const id = activeItem.dataset.violationId;
                const violation = getViolationByValue(id);
                const detailIndex = activeItem.dataset.detailIndex;
                if (violation) selectViolationSuggestion(violation, detailIndex === undefined ? null : Number(detailIndex));
                e.preventDefault();
            }
        }
    });

    document.addEventListener('click', function(event) {
        if (!suggestions.contains(event.target) && event.target !== searchInput) {
            suggestions.style.display = 'none';
        }
    });
}

function renderViolationSuggestions(query) {
    const suggestions = document.getElementById('violationSuggestions');
    if (!suggestions) return;
    const q = normalizeSearchText(query || '');
    const matches = (window.violationOptions || []).map(violation => {
            const name = normalizeSearchText(violation.name || '');
            const id = String(violation.id || '').trim();
            const parentMatches = q === '' || name.includes(q) || id === q;
            const matchingDetails = (violation.details || [])
                .map((detail, index) => ({ detail, index }))
                .filter(item => q === '' || parentMatches || normalizeSearchText(item.detail).includes(q));
            return parentMatches || matchingDetails.length
                ? { violation, matchingDetails }
                : null;
        })
        .filter(Boolean)
        .slice(0, 10);

    suggestions.innerHTML = '';
    if (!matches.length) {
        suggestions.style.display = 'none';
        return;
    }

    matches.forEach(({ violation, matchingDetails }) => {
        const parentItem = document.createElement('li');
        parentItem.className = 'violation-suggestion-option violation-suggestion-parent';
        parentItem.dataset.violationId = String(violation.id || '');
        const parentLabel = document.createElement('div');
        parentLabel.className = 'violation-suggestion-label';
        parentLabel.textContent = `${violation.name} (${violation.points} poin)`;
        parentItem.appendChild(parentLabel);
        parentItem.addEventListener('click', function() {
            selectViolationSuggestion(violation);
        });

        if (matchingDetails.length) {
            const childList = document.createElement('ul');
            childList.className = 'violation-suggestion-children';
            matchingDetails.forEach(({ detail, index }) => {
                const childItem = document.createElement('li');
                childItem.className = 'violation-suggestion-option violation-suggestion-detail';
                childItem.dataset.violationId = String(violation.id || '');
                childItem.dataset.detailIndex = String(index);
                const childLabel = document.createElement('div');
                childLabel.className = 'violation-suggestion-label';
                childLabel.textContent = detail;
                childItem.appendChild(childLabel);
                childItem.addEventListener('click', function(event) {
                    event.stopPropagation();
                    selectViolationSuggestion(violation, index);
                });
                childList.appendChild(childItem);
            });
            parentItem.appendChild(childList);
        }

        suggestions.appendChild(parentItem);
    });
    suggestions.style.display = 'block';
}

function selectViolationSuggestion(violation, detailIndex = null) {
    const searchInput = document.getElementById('violationSearchInput');
    const hiddenSelect = document.getElementById('violationSelect');
    const suggestions = document.getElementById('violationSuggestions');
    if (!searchInput || !violation) return;
    currentViolationSelection = violation;
    searchInput.value = violation.name;
    if (hiddenSelect) hiddenSelect.value = String(violation.id || violation.name || '');
    suggestions.innerHTML = '';
    suggestions.style.display = 'none';
    renderViolationDetails(violation, detailIndex);
    updatePoints();
}

function renderViolationDetails(violation, selectedDetailIndex = null) {
    const panel = document.getElementById('violationDetailsPanel');
    const options = document.getElementById('violationDetailsOptions');
    if (!panel || !options) return;

    options.innerHTML = '';
    const details = Array.isArray(violation && violation.details) ? violation.details : [];
    panel.hidden = details.length === 0;
    details.forEach((detail, index) => {
        const label = document.createElement('label');
        label.className = 'violation-detail-option';
        const checkbox = document.createElement('input');
        checkbox.type = 'checkbox';
        checkbox.value = detail;
        checkbox.dataset.detailIndex = String(index);
        checkbox.checked = index === selectedDetailIndex;
        const text = document.createElement('span');
        text.textContent = detail;
        label.append(checkbox, text);
        options.appendChild(label);
    });
}

function clearViolationSuggestions() {
    const suggestions = document.getElementById('violationSuggestions');
    if (!suggestions) return;
    suggestions.innerHTML = '';
    suggestions.style.display = 'none';
}

function showStudentLoading(show) {
    const el = document.getElementById('studentLoading');
    if (!el) return;
    el.style.display = show ? 'inline-block' : 'none';
}

// Prefetch all students into memory and build a normalized index for fast search
async function prefetchAllStudents() {
    if (studentsPrefetching || studentsFullIndex.length) return;
    studentsPrefetching = true;
    showStudentLoading(true);
    try {
        let data = [];
        const mongoApi = (typeof window !== 'undefined' && window.MongoDBAPI) || (typeof MongoDBAPI !== 'undefined' ? MongoDBAPI : null);

        if (mongoApi && typeof mongoApi.getStudents === 'function') {
            try {
                const result = await Promise.race([
                    mongoApi.getStudents(),
                    new Promise((_, reject) => setTimeout(() => reject(new Error('MongoDB prefetch getStudents timeout')), 1800))
                ]);
                data = Array.isArray(result) ? result : (result && Array.isArray(result.data) ? result.data : []);
                if (Array.isArray(data) && data.length) {
                    console.debug('prefetchAllStudents: loaded students from MongoDB', data.length);
                }
            } catch (e) {
                console.debug('prefetchAllStudents: MongoDB getStudents failed or timed out:', e && e.message ? e.message : e);
            }
        }

        if (!data.length) {
            try {
                data = await getStudentsFromFallbackSources();
                if (Array.isArray(data) && data.length) {
                    console.debug('prefetchAllStudents: loaded students from fallback sources', data.length);
                }
            } catch (fallbackError) {
                console.warn('prefetchAllStudents fallback failed:', fallbackError && fallbackError.message ? fallbackError.message : fallbackError);
            }
        }

        if (!data.length && mongoApi && typeof mongoApi.getClasses === 'function' && typeof mongoApi.getStudentsByClass === 'function') {
            try {
                const classes = await mongoApi.getClasses();
                if (Array.isArray(classes) && classes.length) {
                    const perClassResults = await Promise.allSettled(classes.map(className => 
                        Promise.race([
                            mongoApi.getStudentsByClass(className),
                            new Promise((_, reject) => setTimeout(() => reject(new Error(`MongoDB prefetch getStudentsByClass timeout for ${className}`)), 5000))
                        ])
                            .then(result => Array.isArray(result) ? result : (result && Array.isArray(result.data) ? result.data : []))
                    ));
                    const merged = perClassResults.reduce((acc, entry, idx) => {
                        if (entry.status === 'fulfilled' && Array.isArray(entry.value)) {
                            const className = classes[idx];
                            const normalized = normalizeStudentClass(className || '');
                            const rows = entry.value.map(student => ({
                                ...student,
                                kelas: student.kelas || student.class || normalized
                            }));
                            return acc.concat(rows);
                        }
                        return acc;
                    }, []);
                    if (merged.length) {
                        data = merged;
                        console.debug('prefetchAllStudents: loaded students from per-class MongoDB fetch', merged.length);
                    }
                }
            } catch (fallbackError) {
                console.warn('prefetchAllStudents per-class fallback failed:', fallbackError && fallbackError.message ? fallbackError.message : fallbackError);
            }
        }

        if (!data.length) {
            console.warn('prefetchAllStudents: no student data available from MongoDB or fallback sources.');
        }

        const cleanStudents = dedupeStudents(data).filter(item => {
            const name = getStudentName(item);
            return Boolean(name && normalizeSearchText(name));
        });

        studentsList = cleanStudents;
        studentsFullIndex = studentsList.map(s => ({
            uid: s.uid || s.id || s.ID || `${normalizeStudentClass(getStudentClass(s)) || s.class || s.kelas || ''}::${getStudentName(s)}`,
            name: getStudentName(s),
            nameNorm: normalizeSearchText(getStudentName(s)),
            class: getStudentClass(s) || s.class || s.kelas || '',
            student: s
        }));
        studentsIndex = studentsFullIndex;

        console.debug('prefetchAllStudents loaded', studentsFullIndex.length, 'students');
        try {
            const nameInput = document.getElementById('studentNameInput');
            if (nameInput && nameInput.value && nameInput.value.trim()) {
                renderStudentSuggestions(nameInput.value);
            }
        } catch (e) { /* ignore */ }
    } catch (err) {
        console.warn('prefetchAllStudents error:', err && err.message ? err.message : err);
        studentsList = [];
        studentsIndex = [];
        studentsFullIndex = [];
    }
    studentsPrefetching = false;
    showStudentLoading(false);
}

async function renderStudentSuggestions(query) {
    const nameInput = document.getElementById('studentNameInput');
    const suggestions = document.getElementById('studentSuggestions');
    const classSelect = document.getElementById('classSelect');
    if (!nameInput || !suggestions) return;

    const q = normalizeSearchText(query || '');
    const classValue = classSelect ? classSelect.value : '';

    if (studentsIndex.length === 0) {
        if (!studentsPrefetching) {
            await loadCachedStudents();
            if (studentsIndex.length === 0) {
                prefetchAllStudents().catch(() => {});
            }
        }
        if (studentsIndex.length === 0) {
            // Sembunyikan panel saran jika data belum tersedia (hilangkan teks "Memuat...")
            suggestions.style.display = 'none';
            return;
        }
    }

    let matches = [];
    if (classValue) {
        const cached = classStudentsCache[classValue];
        if (cached && cached.length) {
            matches = cached.filter(s => normalizeSearchText(getStudentName(s)).includes(q)).slice(0,10).map(s => ({ student: s }));
        } else {
            matches = studentsIndex.filter(item => normalizeStudentClass(getStudentClass(item.student || item)) === classValue && (q === '' || item.nameNorm.includes(q))).slice(0,10).map(item => ({ student: item.student }));
        }
    } else {
        matches = studentsIndex.filter(item => q === '' || item.nameNorm.includes(q)).slice(0,10).map(item => ({ student: item.student }));
    }

    console.debug('studentsList.length=', studentsList.length, 'matches=', matches.length);

    suggestions.innerHTML = '';
    if (!matches.length) {
        if (studentsPrefetching) {
            // Jangan tampilkan teks loading, cukup sembunyikan daftar
            suggestions.style.display = 'none';
            return;
        }
        suggestions.style.display = 'none';
        return;
    }

    matches.forEach(entry => {
        const student = entry.student;
        const nameValue = getStudentName(student) || 'Tidak diketahui';
        const classValue = normalizeStudentClass(getStudentClass(student));
        const li = document.createElement('li');
        // Styling agar ada jarak dan tampak rapi (mirip halaman barang sitaan)
        li.style.padding = '6px 8px';
        li.style.cursor = 'pointer';
        li.style.borderBottom = '1px solid #f3f4f6';
        li.style.marginBottom = '4px';
        li.style.listStyle = 'none';
        li.style.display = 'block';
        li.textContent = `${nameValue} (${studentClassToDisplay(classValue) || '-'})`;
        li.dataset.uid = student.uid || `${classValue}::${nameValue}`;
        li.dataset.name = nameValue;
        li.dataset.class = classValue;
        li.dataset.guru = student.guruWali || student.Guru_wali || student.guru_wali || '';
        li.dataset.wali = student.waliKelas || student.Wali_kelas || student.wali_kelas || '';
        li.className = 'autocomplete-item';
        li.addEventListener('click', function() {
            selectStudentSuggestion(this.dataset.uid);
        });
        suggestions.appendChild(li);
    });

    suggestions.style.display = 'block';
}

function selectStudentSuggestion(uid) {
    let student = studentsList.find(s => {
        const nameValue = getStudentName(s);
        const classValue = getStudentClass(s);
        return (s.uid || `${classValue}::${nameValue}`) === uid;
    });
    if (!student && studentsFullIndex.length) {
        const found = studentsFullIndex.find(item => (item.student.uid || `${normalizeStudentClass(getStudentClass(item.student))}::${getStudentName(item.student)}`) === uid);
        if (found) {
            student = found.student;
        }
    }
    const nameInput = document.getElementById('studentNameInput');
    const classSelect = document.getElementById('classSelect');
    const studentNumber = document.getElementById('studentNumber');
    const suggestions = document.getElementById('studentSuggestions');

    if (!student || !nameInput) return;

    selectedStudentUid = uid;
    const nameValue = getStudentName(student);
    const classValue = normalizeStudentClass(getStudentClass(student));
    nameInput.value = nameValue;
    if (classSelect) classSelect.value = classValue;
    // Trigger change so guardian fields update accordingly
    if (classSelect) classSelect.dispatchEvent(new Event('change'));
    if (studentNumber) studentNumber.value = student.number || student.no_absen || '';
    setGuardianFields(student.guruWali || student.Guru_wali || student.guru_wali || '', student.waliKelas || student.Wali_kelas || student.wali_kelas || '');
    if (suggestions) {
        suggestions.innerHTML = '';
        suggestions.style.display = 'none';
    }
}

function setDefaultViolationDateTime() {
    const dateInput = document.getElementById('violationDate');
    const timeInput = document.getElementById('violationTime');
    const now = new Date();
    if (dateInput && !dateInput.value) {
        dateInput.value = now.toISOString().split('T')[0];
    }
    if (timeInput && !timeInput.value) {
        const hours = String(now.getHours()).padStart(2, '0');
        const minutes = String(now.getMinutes()).padStart(2, '0');
        timeInput.value = `${hours}:${minutes}`;
    }
}

function setGuardianFields(guru, wali) {
    const guruInput = document.getElementById('guruWali');
    const waliInput = document.getElementById('waliKelas');
    if (guruInput) guruInput.value = guru || '';
    if (waliInput) waliInput.value = wali || '';
}

function getViolationByValue(value) {
    const rawValue = String(value || '').trim();
    if (!rawValue) return null;
    return (window.violationOptions || []).find(v => {
        const idString = String(v.id || '').trim();
        const nameString = String(v.name || '').trim().toLowerCase();
        return idString === rawValue || String(parseInt(idString, 10)) === String(parseInt(rawValue, 10)) || nameString === rawValue.toLowerCase();
    }) || null;
}

function addSelectedViolation() {
    const violationSelect = document.getElementById('violationSelect');
    const searchInput = document.getElementById('violationSearchInput');
    const pointInput = document.getElementById('pointInput');

    let violation = currentViolationSelection;
    if (!violation && searchInput) {
        violation = getViolationByValue(searchInput.value);
        if (!violation) {
            const query = normalizeSearchText(searchInput.value);
            const matches = (window.violationOptions || []).filter(item => normalizeSearchText(item.name) === query);
            if (matches.length === 1) violation = matches[0];
        }
    }
    if (!violation && violationSelect) {
        violation = getViolationByValue(violationSelect.value);
    }
    if (!violation) {
        Swal.fire('Perhatian', 'Pilih jenis pelanggaran terlebih dahulu', 'warning');
        return;
    }
    const detailOptions = document.getElementById('violationDetailsOptions');
    const selectedDetails = detailOptions
        ? Array.from(detailOptions.querySelectorAll('input[type="checkbox"]:checked')).map(input => input.value)
        : [];
    if (violation.details && violation.details.length && !selectedDetails.length) {
        Swal.fire('Perhatian', 'Centang minimal satu detail pelanggaran', 'warning');
        return;
    }
    if (selectedDetails.length) {
        const detailViolations = selectedDetails.map(detail => {
            const detailIndex = violation.details.findIndex(item => normalizeSearchText(item) === normalizeSearchText(detail));
            return {
                id: `${violation.id}::detail:${detailIndex}`,
                masterId: violation.id,
                name: detail,
                points: violation.points
            };
        });
        const newViolations = detailViolations.filter(item =>
            !selectedViolations.some(selected => String(selected.id) === String(item.id))
        );
        if (!newViolations.length) {
            Swal.fire('Perhatian', 'Detail pelanggaran ini sudah ditambahkan', 'warning');
            return;
        }
        selectedViolations.push(...newViolations);
    } else {
        if (selectedViolations.some(v => String(v.id) === String(violation.id))) {
            Swal.fire('Perhatian', 'Pelanggaran ini sudah ditambahkan', 'warning');
            return;
        }
        selectedViolations.push(violation);
    }
    currentViolationSelection = null;
    if (violationSelect) violationSelect.value = '';
    if (searchInput) searchInput.value = '';
    if (pointInput) pointInput.value = '';
    renderViolationDetails(null);
    clearViolationSuggestions();
    renderSelectedViolations();
}

function removeSelectedViolation(id) {
    selectedViolations = selectedViolations.filter(v => String(v.id) !== String(id));
    renderSelectedViolations();
}

function calculateSelectedViolationPoints() {
    const pointsByParent = new Map();
    selectedViolations.forEach(violation => {
        const parentId = String(violation.masterId ?? violation.id);
        if (!pointsByParent.has(parentId)) {
            pointsByParent.set(parentId, Number(violation.points) || 0);
        }
    });
    return [...pointsByParent.values()].reduce((total, points) => total + points, 0);
}

function renderSelectedViolations() {
    const list = document.getElementById('selectedViolationsList');
    const pointInput = document.getElementById('pointInput');
    if (!list) return;

    list.innerHTML = '';
    if (selectedViolations.length === 0) {
        list.innerHTML = '<p style="margin:0; color:#6b7280;">Belum ada pelanggaran ditambahkan.</p>';
        if (pointInput) pointInput.value = '';
        return;
    }

    selectedViolations.forEach(v => {
        const row = document.createElement('div');
        row.style.display = 'flex';
        row.style.justifyContent = 'space-between';
        row.style.alignItems = 'center';
        row.style.padding = '8px 10px';
        row.style.marginBottom = '8px';
        row.style.border = '1px solid #e5e7eb';
        row.style.borderRadius = '8px';
        const textContainer = document.createElement('div');
        textContainer.style.flex = '1';
        const name = document.createElement('strong');
        name.textContent = v.name;
        textContainer.appendChild(name);
        const points = document.createElement('small');
        points.style.display = 'block';
        points.textContent = `${v.points} poin`;
        textContainer.appendChild(points);
        const removeButton = document.createElement('button');
        removeButton.type = 'button';
        removeButton.className = 'btn btn-danger btn-sm';
        removeButton.textContent = 'Hapus';
        removeButton.addEventListener('click', () => removeSelectedViolation(v.id));
        row.append(textContainer, removeButton);
        list.appendChild(row);
    });

    const totalPoints = calculateSelectedViolationPoints();
    if (pointInput) pointInput.value = totalPoints;
}

function updateGuardianFieldsFromClass() {
    const classSelect = document.getElementById('classSelect');
    const classValue = classSelect ? classSelect.value : '';
    const selectedStudent = selectedStudentUid ? studentsList.find(s => s.uid === selectedStudentUid) : null;

    if (selectedStudent) {
        const studentClass = normalizeStudentClass(getStudentClass(selectedStudent));
        if (studentClass !== classValue) {
            selectedStudentUid = null;
        }
    }

    if (selectedStudent && normalizeStudentClass(getStudentClass(selectedStudent)) === classValue) {
        setGuardianFields(selectedStudent.guruWali || selectedStudent.Guru_wali || selectedStudent.guru_wali || '', selectedStudent.waliKelas || selectedStudent.Wali_kelas || selectedStudent.wali_kelas || '');
        return;
    }

    const guardian = (typeof CLASS_GUARDIANS !== 'undefined' && CLASS_GUARDIANS[normalizeStudentClass(classValue)]) || { guruWali: '', waliKelas: '' };
    setGuardianFields(guardian.guruWali || '', guardian.waliKelas || '');
}

function normalizeStudentClass(value) {
    if (value === null || value === undefined || value === '') return '';

    let raw = String(value)
        .replace(/\s+/g, ' ')
        .trim();

    if (!raw) return '';

    raw = raw
        .replace(/^kelas\s*/i, '')
        .replace(/_/g, ' ')
        .replace(/[.\/|]+/g, ' ')
        .replace(/-/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .toUpperCase();

    if (!raw) return '';

    const romanMap = { X: '10', XI: '11', XII: '12' };
    const prefixMatch = raw.match(/^((?:XII|XI|X|12|11|10))\s*(.*)$/);
    if (prefixMatch) {
        const prefix = prefixMatch[1];
        const suffix = (prefixMatch[2] || '').replace(/[^A-Z0-9]/g, '');
        if (!suffix) {
            return romanMap[prefix] || prefix;
        }
        return `${romanMap[prefix] || prefix}-${suffix}`;
    }

    const plainMatch = raw.match(/^(\d{1,2})\s*(.*)$/);
    if (plainMatch) {
        const number = plainMatch[1];
        const suffix = (plainMatch[2] || '').replace(/[^A-Z0-9]/g, '');
        if (!suffix) return number;
        return `${number}-${suffix}`;
    }

    return raw.replace(/\s+/g, '-');
}

// ========================================
// LOAD VIOLATIONS
// ========================================

function readCachedViolations() {
    const storageKey = 'kamtib_violations';
    try {
        const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(storageKey) : null;
        if (!raw) return [];
        const parsed = JSON.parse(raw);
        if (!Array.isArray(parsed)) return [];
        return isDemoViolationList(parsed) ? [] : parsed;
    } catch (error) {
        return [];
    }
}

function buildNormalizedViolations(violations) {
    const normalized = (Array.isArray(violations) ? violations : [])
        .map((violation, index) => normalizeViolationRecord(violation, index))
        .filter(Boolean);
    const grouped = new Map();
    normalized.forEach(violation => {
        const key = normalizeSearchText(violation.name);
        let group = grouped.get(key);
        if (!group) {
            group = { ...violation, details: [] };
            grouped.set(key, group);
        }
        violation.details.forEach(detail => {
            if (!group.details.some(existing => normalizeSearchText(existing) === normalizeSearchText(detail))) {
                group.details.push(detail);
            }
        });
        if (!group.points && violation.points) group.points = violation.points;
    });
    return [...grouped.values()];
}

function renderViolationOptions(violations) {
    const normalizedViolations = buildNormalizedViolations(violations);
    window.violationOptions = normalizedViolations || [];

    const select = document.getElementById('violationSelect');
    const listContainer = document.getElementById('violationsList');

    if (select) {
        select.innerHTML = '<option value="">-- Pilih Pelanggaran --</option>';
        normalizedViolations.forEach(violation => {
            const option = document.createElement('option');
            option.value = String(violation.id || violation.name || '');
            option.textContent = violation.name + ' (' + violation.points + ' poin)';
            option.dataset.points = violation.points;
            select.appendChild(option);
        });
        updatePoints();
    }

    if (listContainer) {
        renderViolationsPage(normalizedViolations, violationPageNumber);
    }

    renderSelectedViolations();
}

async function loadViolations() {
    try {
        const mongoApi = (typeof window !== 'undefined' && window.MongoDBAPI) || (typeof MongoDBAPI !== 'undefined' ? MongoDBAPI : null);
        const storageApi = (typeof window !== 'undefined' && window.DBStorage) || (typeof DBStorage !== 'undefined' ? DBStorage : null);

        let violations = [];
        const timeoutMs = 1800;
        const cachedViolations = readCachedViolations();

        // DATA_POIN_PELANGGARAN adalah master tatib, bukan riwayat pelanggaran.
        // Ambil langsung dari Supabase lebih dulu agar cache lama tidak mencemari daftar.
        const supabaseClientInstance = (typeof window !== 'undefined' && window.supabaseClient) || (typeof supabaseClient !== 'undefined' ? supabaseClient : null);
        if (supabaseClientInstance && typeof supabaseClientInstance.from === 'function') {
            try {
                const restRows = await fetchSupabaseRestRows('DATA_POIN_PELANGGARAN');
                if (restRows.length) violations = restRows;
            } catch (e) {
                console.warn('DATA_POIN_PELANGGARAN master lookup failed:', e && e.message ? e.message : e);
            }
        } else if (cachedViolations.length) {
            renderViolationOptions(cachedViolations);
        }

        if (mongoApi && typeof mongoApi.getViolations === 'function') {
            try {
                const result = await Promise.race([
                    mongoApi.getViolations(),
                    new Promise((_, reject) => setTimeout(() => reject(new Error('MongoDB violation timeout')), timeoutMs))
                ]);
                if (Array.isArray(result)) {
                    violations = result;
                } else if (result && Array.isArray(result.data)) {
                    violations = result.data;
                }
            } catch (error) {
                console.warn('MongoDB violation lookup failed:', error);
            }
        }

        if ((!violations || !violations.length) && storageApi) {
            try {
                const fallback = await Promise.race([
                    storageApi.getViolations(),
                    new Promise((_, reject) => setTimeout(() => reject(new Error('DBStorage violation timeout')), timeoutMs))
                ]);
                if (Array.isArray(fallback) && fallback.length) {
                    violations = fallback;
                }
            } catch (e) {
                console.warn('loadViolations fallback DBStorage failed:', e);
            }
        }

            if ((!violations || !violations.length)) {
            const hasSupabaseClient = Boolean(supabaseClientInstance && typeof supabaseClientInstance.from === 'function');
            if (hasSupabaseClient) {
                const violationTables = ['DATA_POIN_PELANGGARAN'];
                for (const tableName of violationTables) {
                    try {
                        const { data, error } = await fetchTableRowsFromSupabase(supabaseClientInstance, tableName);
                        if (!error && Array.isArray(data) && data.length && !isDemoViolationList(data)) {
                            violations = data;
                            break;
                        }
                    } catch (e) {
                        // continue to next candidate table
                    }
                }
                if (!violations.length) {
                    try {
                        const restResult = await fetchSupabaseRestRows('DATA_POIN_PELANGGARAN');
                        if (restResult.length) violations = restResult;
                    } catch (e) {
                        console.warn('DATA_POIN_PELANGGARAN REST lookup failed:', e && e.message ? e.message : e);
                    }
                }
                if ((!violations || !violations.length) && !hasSupabaseClient) {
                    // no-op, the configured Supabase project is intentionally missing the table
                }
            }

            if ((!violations || !violations.length) && !hasSupabaseClient) {
                const demoViolations = (storageApi && typeof storageApi.demoViolations === 'function')
                    ? storageApi.demoViolations()
                    : [
                        { id: 1, name: 'Terlambat', points: 5 },
                        { id: 2, name: 'Tidak Memakai Atribut', points: 10 },
                        { id: 3, name: 'Rambut Panjang', points: 10 },
                        { id: 4, name: 'Berkata Kasar', points: 15 },
                        { id: 5, name: 'Membolos', points: 25 },
                        { id: 6, name: 'Tidak Mengerjakan PR', points: 8 },
                        { id: 7, name: 'Menyontek', points: 20 },
                        { id: 8, name: 'Berkelahi', points: 30 }
                    ];
                violations = Array.isArray(demoViolations) && !isDemoViolationList(demoViolations) ? demoViolations : [];
            }
        }

        if (!violations.length) {
            if (cachedViolations.length) violations = cachedViolations;
        }

        if (Array.isArray(violations) && violations.length) {
            renderViolationOptions(violations);

            if (typeof localStorage !== 'undefined') {
                localStorage.setItem('kamtib_violations', JSON.stringify(violations));
            }
            if (storageApi && typeof storageApi.setViolations === 'function') {
                try {
                    await storageApi.setViolations(violations);
                } catch (e) {
                    console.warn('Failed to persist violations to DBStorage:', e);
                }
            }
        }
    } catch(error) {
        console.error('Error loading violations:', error);
        if (!window.violationOptions || !window.violationOptions.length) {
            const listContainer = document.getElementById('violationsList');
            if (listContainer) {
                listContainer.innerHTML = '<p style="text-align:center; color:#dc2626;">Gagal memuat daftar pelanggaran.</p>';
            }
        }
    }
}

async function fetchSupabaseRestRows(tableName) {
    const url = (typeof window !== 'undefined' && window.SUPABASE_URL) || '';
    const key = (typeof window !== 'undefined' && (window.SUPABASE_ANON_KEY || window.SUPABASE_PUBLISHABLE_KEY)) || '';
    if (!url || !key || typeof fetch !== 'function') return [];

    const columns = tableName === 'DATA_SISWA'
        ? 'NIS,nama,kelas,guru_wali,wali_kelas,password,kode'
        : 'id,tanggal,waktu,nama_siswa,NIS,kelas,pelanggaran,poin,pencatat,petugas,guru_wali,wali_kelas';
    const response = await fetch(`${url}/rest/v1/${encodeURIComponent(tableName)}?select=${encodeURIComponent(columns)}&limit=500`, {
        headers: { apikey: key }
    });
    const data = await response.json().catch(() => []);
    if (!response.ok) throw new Error(data?.message || `Supabase REST ${response.status}`);
    return Array.isArray(data) ? data : [];
}

function changeViolationPage(delta) {
    const total = (window.violationOptions || []).length;
    const pages = Math.max(1, Math.ceil(total / VIOLATION_PAGE_SIZE));
    violationPageNumber = Math.min(pages, Math.max(1, violationPageNumber + delta));
    renderViolationsPage(window.violationOptions || [], violationPageNumber);
}

function renderViolationsPage(violations, page = 1) {
    const listContainer = document.getElementById('violationsList');
    if (!listContainer) return;

    const allViolations = Array.isArray(violations) ? violations : [];
    if (!allViolations.length) {
        listContainer.innerHTML = '<p style="color: var(--text-light); text-align: center;">Tidak ada data</p>';
        return;
    }

    const total = allViolations.length;
    const pages = Math.max(1, Math.ceil(total / VIOLATION_PAGE_SIZE));
    page = Math.max(1, Math.min(page, pages));
    violationPageNumber = page;
    const start = (page - 1) * VIOLATION_PAGE_SIZE;
    const pageItems = allViolations.slice(start, start + VIOLATION_PAGE_SIZE);

    const cards = pageItems.map(v => `
        <div style="width: 100%; padding: 12px 14px; border: 1px solid var(--border-light); border-radius: 12px; background: var(--surface); display: flex; justify-content: space-between; align-items: center; gap: 12px; margin-bottom: 10px;">
            <span style="font-size: 0.95rem; line-height: 1.4;">${truncateText(v.name, 60)}</span>
            <span style="font-weight: 700; color: var(--primary-blue);">${v.points} poin</span>
        </div>
    `).join('');

    const pagination = pages > 1 ? `
        <div style="display: flex; justify-content: space-between; align-items: center; margin-top: 12px; gap: 10px; flex-wrap: wrap;">
            <div style="display: flex; gap: 8px; flex-wrap: wrap;">
                <button type="button" class="btn btn-sm btn-outline-secondary" onclick="changeViolationPage(-1)" ${page === 1 ? 'disabled' : ''}>Sebelumnya</button>
                <button type="button" class="btn btn-sm btn-outline-secondary" onclick="changeViolationPage(1)" ${page === pages ? 'disabled' : ''}>Berikutnya</button>
            </div>
            <div style="font-size: 0.85rem; color: var(--text-secondary);">Halaman ${page} dari ${pages}</div>
        </div>
    ` : '';

    listContainer.innerHTML = `
        <div style="display: flex; flex-direction: column; gap: 10px;">
            ${cards}
        </div>
        ${pagination}
    `;
}

// ========================================
// STUDENT SELECTION HANDLERS
// ========================================

function onStudentChange() {
    const studentSelect = document.getElementById('studentSelect');
    const classSelect = document.getElementById('classSelect');
    const selected = studentSelect ? studentSelect.options[studentSelect.selectedIndex] : null;
    if (!selected || !selected.value) {
        if (classSelect) classSelect.value = '';
        setGuardianFields('', '');
        return;
    }

    const studentClass = normalizeStudentClass(selected.dataset.class || '');
    if (classSelect) classSelect.value = studentClass;
    setGuardianFields(selected.dataset.guru || '', selected.dataset.wali || '');
}

function onClassChange() {
    updateGuardianFieldsFromClass();
}

// ========================================
// UPDATE POINTS
// ========================================

function updatePoints() {
    const pointInput = document.getElementById('pointInput');
    if (!pointInput) return;

    if (currentViolationSelection) {
        pointInput.value = currentViolationSelection.points || '';
        return;
    }

    const searchInput = document.getElementById('violationSearchInput');
    if (!searchInput) {
        pointInput.value = '';
        return;
    }

    const match = getViolationByValue(searchInput.value);
    pointInput.value = match ? (match.points || '') : '';
}

// ========================================
// SETUP FORM EVENT LISTENERS
// ========================================

function setupFormEventListeners() {
    const classSelect = document.getElementById('classSelect');
    const nameInput = document.getElementById('studentNameInput');
    const violationSelect = document.getElementById('violationSelect');
    const addViolationBtn = document.getElementById('addViolationBtn');
    const form = document.getElementById('violationForm');
    
    if (classSelect) {
        classSelect.addEventListener('change', onClassChange);
    }
    
    if (nameInput) {
        nameInput.addEventListener('change', function() {
            if (!selectedStudentUid) {
                setGuardianFields('', '');
                const studentNumberInput = document.getElementById('studentNumber');
                if (studentNumberInput) {
                    studentNumberInput.value = '';
                }
            }
        });
    }
    
    if (violationSelect) {
        violationSelect.addEventListener('change', updatePoints);
        violationSelect.addEventListener('input', updatePoints);
    }
    
    if (addViolationBtn) {
        addViolationBtn.addEventListener('click', addSelectedViolation);
    }
    
    if (form && !inputSubmitHandlerAttached) {
        form.addEventListener('submit', handleFormSubmit);
        inputSubmitHandlerAttached = true;
    }
}

// ========================================
// HANDLE FORM SUBMIT
// ========================================

async function handleFormSubmit(e) {
    e.preventDefault();
    if (isSubmittingViolation) return;
    
    const classSelect = document.getElementById('classSelect');
    const nameInput = document.getElementById('studentNameInput');
    const noteInput = document.getElementById('noteInput');
    const form = document.getElementById('violationForm');
    const submitButton = form?.querySelector('button[type="submit"]');
    
    // Validate
    if (!classSelect.value || !nameInput.value || selectedViolations.length === 0) {
        Swal.fire('Error', 'Harap isi semua field yang diperlukan dan tambahkan setidaknya satu pelanggaran', 'error');
        return;
    }
    
    isSubmittingViolation = true;
    if (submitButton) submitButton.disabled = true;

    try {
        // Show loading
        Swal.fire({
            title: 'Menyimpan...',
            allowOutsideClick: false,
            didOpen: () => {
                Swal.showLoading();
            }
        });
        
        const studentName = nameInput.value.trim();
    const student = selectedStudentUid
        ? studentsList.find(s => s.uid === selectedStudentUid)
        : studentsList.find(s => getStudentName(s).toLowerCase() === studentName.toLowerCase());
    const user = getCurrentUser();
    const dateValue = document.getElementById('violationDate') ? document.getElementById('violationDate').value : '';
    const timeValue = document.getElementById('violationTime') ? document.getElementById('violationTime').value : '';
    const guruValue = document.getElementById('guruWali') ? document.getElementById('guruWali').value : '';
    const waliValue = document.getElementById('waliKelas') ? document.getElementById('waliKelas').value : '';
    const pointValue = document.getElementById('pointInput') ? document.getElementById('pointInput').value : '';
    const officerInput = document.getElementById('officerSearchInput');
    const selectedOfficer = officerInput ? officerInput.value.trim() : '';

    const totalPoints = calculateSelectedViolationPoints();
    const rawViolationName = selectedViolations.map(v => v.name).join(', ');
    const violationNameFormatted = lowercaseAfterComma(rawViolationName)
        .trim()
        .replace(/^./u, character => character.toLocaleUpperCase('id-ID'));
    const studentIdentifier = student ? (student.nis || student.uid || student.id || student.student_id || student.studentId || student.uid_siswa || '') : '';
    const logData = {
        student_id: student ? student.uid : studentName,
        student_nis: studentIdentifier,
        nis: studentIdentifier,
        student_name: studentName,
        class: classSelect.value || (student ? student.class || student.kelas : ''),
        violation_id: selectedViolations.map(v => v.masterId || v.id).join(','),
        violation_name: violationNameFormatted,
        points: totalPoints,
        date: dateValue,
        time: timeValue,
        guru_wali: guruValue,
        wali_kelas: waliValue,
        note: noteInput.value || '',
        officer: selectedOfficer || user.name || 'Admin',
        catatan: noteInput.value || '',
        petugas: selectedOfficer || user.name || 'Admin',
        officer_role: user.role || '',
        violations: selectedViolations.map(v => ({ id: v.masterId || v.id, name: v.name, points: v.points }))
    };
        
        const storageApi = (typeof window !== 'undefined' && window.DBStorage) || (typeof DBStorage !== 'undefined' ? DBStorage : null);

        const localLog = {
            id: `log_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
            ...logData,
            timestamp: new Date().toISOString()
        };

        let saveResult = null;
        if (storageApi && typeof storageApi.appendData === 'function') {
            try {
                await storageApi.appendData('logs', localLog);
                try { localStorage.setItem('kamtib_logs_update', new Date().toISOString()); } catch (e) {}
                saveResult = { success: true, localFallback: true, data: localLog };
            } catch (err) {
                console.warn('DBStorage append logs failed, falling back to localStorage:', err && err.message ? err.message : err);
            }
        }

        if (!saveResult || saveResult.success === false) {
            try {
                const existing = JSON.parse(localStorage.getItem('kamtib_logs') || '[]');
                const logsArray = Array.isArray(existing) ? existing : [];
                logsArray.push(localLog);
                localStorage.setItem('kamtib_logs', JSON.stringify(logsArray));
                localStorage.setItem('kamtib_logs_update', new Date().toISOString());
                saveResult = { success: true, localFallback: true, data: localLog };
            } catch (storageErr) {
                console.warn('localStorage fallback failed:', storageErr && storageErr.message ? storageErr.message : storageErr);
            }
        }

        if (!saveResult || saveResult.success === false) {
            const errorMessage = saveResult && saveResult.message ? saveResult.message : 'Gagal menyimpan data pelanggaran';
            throw new Error(errorMessage);
        }

        if (saveResult && saveResult.success !== false) {
            if (!saveResult.localFallback) {
                const localLog = saveResult.data || {
                    id: `log_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
                    ...logData,
                    timestamp: new Date().toISOString()
                };
                if (storageApi && typeof storageApi.appendData === 'function') {
                    try {
                        await storageApi.appendData('logs', localLog);
                        try { localStorage.setItem('kamtib_logs_update', new Date().toISOString()); } catch (e) {}
                        console.log('Data disync ke DBStorage for local cache');
                    } catch (dbErr) {
                        console.warn('DBStorage sync warning:', dbErr && dbErr.message ? dbErr.message : dbErr);
                    }
                } else {
                    try {
                        const existing = JSON.parse(localStorage.getItem('kamtib_logs') || '[]');
                        const logsArray = Array.isArray(existing) ? existing : [];
                        logsArray.push(localLog);
                        localStorage.setItem('kamtib_logs', JSON.stringify(logsArray));
                        localStorage.setItem('kamtib_logs_update', new Date().toISOString());
                        console.log('Data disimpan ke localStorage sebagai cache');
                    } catch (storageErr) {
                        console.warn('LocalStorage sync warning:', storageErr && storageErr.message ? storageErr.message : storageErr);
                    }
                }
            }
            
            Swal.fire({
                icon: 'success',
                title: 'Berhasil',
                text: 'Data pelanggaran telah disimpan dan tersinkronisasi',
                timer: 1500,
                showConfirmButton: false
            }).then(() => {
                form.reset();
                selectedStudentUid = null;
                selectedViolations = [];
                renderSelectedViolations();
                document.getElementById('pointInput').value = '';
                setDefaultViolationDateTime();
                setGuardianFields('', '');
                clearStudentSuggestionState();
            });
        }
        
    } catch(error) {
        console.error('Submit error:', error);
        Swal.fire('Error', 'Terjadi kesalahan: ' + error.message, 'error');
    } finally {
        isSubmittingViolation = false;
        if (submitButton) submitButton.disabled = false;
    }
}

// ========================================
// PAGE LOAD
// ========================================

document.addEventListener('DOMContentLoaded', async function() {
    // Check login
    const user = checkLogin();
    if (!user) return;
    
    // Initialize DBStorage early for real-time sync
    if (typeof DBStorage !== 'undefined' && typeof DBStorage.init === 'function') {
        try {
            await DBStorage.init();
            console.log('DBStorage initialized for real-time sync');
        } catch (err) {
            console.warn('DBStorage init warning:', err.message);
        }
    }
    
    // Ensure name input handlers are attached early so autocomplete works
    try { setupStudentNameInput(); } catch (e) { console.warn('setupStudentNameInput early attach failed:', e); }
    // Prefetch students for fast autocomplete
    try { prefetchAllStudents(); } catch (e) { console.warn('prefetchAllStudents failed at DOMContentLoaded:', e); }
    // Initialize form after DB is ready (may be refreshed from MongoDB)
    if (window.KAMTIB_DB_READY) {
        initInputForm();
    } else {
        window.addEventListener('kamtib:db-ready', function() {
            initInputForm();
        }, { once: true });
        // Fallback: if event not dispatched within 1.5s, still initialize
        setTimeout(() => { if (!window.KAMTIB_DB_READY) initInputForm(); }, 1500);
    }

    window.addEventListener('kamtib:mongo-data-ready', async function() {
            console.log('[Input] Mongo data ready, refreshing student and violation caches...');
        try {
            await loadCachedStudents();
            await loadClasses();
            prefetchAllStudents().catch(() => {});
            await loadViolations();
            await setupOfficerSelect();
        } catch (error) {
            console.warn('Failed to refresh input page after Mongo data ready:', error);
        }
    });
});
