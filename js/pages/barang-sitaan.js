// Barang Sitaan Module
let currentPhotoData = null;
let videoStream = null;
let barangSitaanInitialized = false;
let saveBarangInProgress = false;
// Current facing mode for camera: 'environment' (back) or 'user' (front)
let currentFacingMode = 'environment';
// Pagination state for barang sitaan
let filteredBarang = [];
let currentBarangPage = 1;
const barangItemsPerPage = 5;
const BARANG_FOTO_BUCKET = 'foto_barang_sitaan';
const BARANG_FOTO_FOLDER = '2026';

function sanitizeForPublicId(value) {
    if (!value) return '';
    // Remove diacritics, then non-alphanumerics except underscore/hyphen/space, then remove spaces
    try {
        return String(value)
            .normalize('NFKD')
            .replace(/\p{Diacritic}/gu, '')
            .replace(/[^0-9A-Za-z_\- ]+/g, '')
            .replace(/\s+/g, '')
            .trim();
    } catch (e) {
        return String(value).replace(/[^0-9A-Za-z_\- ]+/g, '').replace(/\s+/g, '').trim();
    }
}

function buildStoredBarangFotoUrl(item) {
    if (!item || typeof item !== 'object') return '';
    const existingPhoto = item.foto || item.photo || item.foto_url || item.photo_url;
    if (existingPhoto) return resolveBarangFotoUrl(existingPhoto);

    const candidate = getBarangFotoCandidates(item)[0];
    return candidate ? resolveBarangFotoUrl(`${candidate.folder}/${candidate.prefix}.jpg`) : '';
}

function getBarangFotoCandidates(item) {
    if (!item || typeof item !== 'object') return [];
    const studentName = item.namaSiswa || item.nama_siswa || item.nama || item.student_name || '';
    const studentClass = item.kelasSiswa || item.kelas || item.class || '';
    const dateValue = String(item.tanggal || item.date || '');
    if (!studentName || !studentClass) return [];

    const dateMatch = dateValue.match(/^(\d{4})-(\d{2})-(\d{2})/) ||
        dateValue.match(/^(\d{2})[/-](\d{2})[/-](\d{4})/);
    if (!dateMatch) return [];
    const isIsoDate = dateMatch[1].length === 4;
    const year = isIsoDate ? dateMatch[1] : dateMatch[3];
    const day = isIsoDate ? dateMatch[3] : dateMatch[1];
    const month = dateMatch[2];
    const prefix = `${sanitizeForPublicId(studentName)}_${sanitizeForPublicId(studentClass)}_`;
    const folders = [...new Set([BARANG_FOTO_FOLDER, year])];
    return folders.map(folder => ({ folder, prefix, expectedDate: `${day}${month}${year}` }));
}

async function findStoredBarangFotoUrl(item) {
    const candidates = getBarangFotoCandidates(item);
    const supabaseClient = (typeof window !== 'undefined' && window.supabaseClient) || null;
    if (!candidates.length || !supabaseClient?.storage?.from) return '';

    const storage = supabaseClient.storage.from(BARANG_FOTO_BUCKET);
    for (const candidate of candidates) {
        try {
            const result = await storage.list(candidate.folder, {
                search: candidate.prefix,
                limit: 100
            });
            if (result?.error || !Array.isArray(result?.data)) continue;

            const matchingFiles = result.data
                .filter(file => file && file.name && (
                    file.name.startsWith(candidate.prefix) && /\.(?:jpe?g|png|webp)$/i.test(file.name)
                ))
                .sort((left, right) => {
                    const recordId = sanitizeForPublicId(item.id);
                    const leftMatchesId = Boolean(recordId) && left.name.includes(`_${recordId}.`);
                    const rightMatchesId = Boolean(recordId) && right.name.includes(`_${recordId}.`);
                    if (leftMatchesId !== rightMatchesId) return leftMatchesId ? -1 : 1;

                    const expectedName = `${candidate.prefix}${candidate.expectedDate}.jpg`;
                    const leftMatchesDate = left.name === expectedName || left.name.startsWith(`${expectedName.slice(0, -4)}_`);
                    const rightMatchesDate = right.name === expectedName || right.name.startsWith(`${expectedName.slice(0, -4)}_`);
                    if (leftMatchesDate !== rightMatchesDate) return leftMatchesDate ? -1 : 1;

                    const targetTime = Number(item.id);
                    const leftModified = Date.parse(left.metadata?.lastModified || '');
                    const rightModified = Date.parse(right.metadata?.lastModified || '');
                    const hasTargetTime = Number.isFinite(targetTime) && targetTime > 1e12;
                    if (hasTargetTime && Number.isFinite(leftModified) && Number.isFinite(rightModified)) {
                        const leftDistance = Math.abs(leftModified - targetTime);
                        const rightDistance = Math.abs(rightModified - targetTime);
                        if (leftDistance !== rightDistance) return leftDistance - rightDistance;
                    }

                    return String(right.metadata?.lastModified || '').localeCompare(String(left.metadata?.lastModified || ''));
                });
            if (!matchingFiles.length) continue;

            const path = `${candidate.folder}/${matchingFiles[0].name}`;
            if (typeof storage.createSignedUrl === 'function') {
                try {
                    const signedResult = await storage.createSignedUrl(path, 3600);
                    if (!signedResult?.error && signedResult?.data?.signedUrl) return signedResult.data.signedUrl;
                } catch (error) {
                    console.warn('URL foto bertanda tangan gagal dibuat:', error && error.message ? error.message : error);
                }
            }
            const publicUrl = storage.getPublicUrl(path)?.data?.publicUrl;
            if (publicUrl) return publicUrl;
        } catch (error) {
            console.warn('Pencarian foto Storage gagal:', error && error.message ? error.message : error);
        }
    }
    return '';
}

function resolveBarangFotoUrl(value) {
    const photo = String(value || '').trim();
    if (!photo || photo.startsWith('data:image') || /^https?:\/\//i.test(photo) || photo.startsWith('blob:')) {
        return photo;
    }

    let path = photo
        .replace(/^\/+/, '')
        .replace(new RegExp(`^storage/v1/object/public/${BARANG_FOTO_BUCKET}/`, 'i'), '')
        .replace(new RegExp(`^${BARANG_FOTO_BUCKET}/`, 'i'), '');
    if (!path.includes('/')) {
        path = `${BARANG_FOTO_FOLDER}/${path}`;
    }
    const supabaseClient = (typeof window !== 'undefined' && window.supabaseClient) || null;
    if (supabaseClient?.storage?.from) {
        const storage = supabaseClient.storage.from(BARANG_FOTO_BUCKET);
        const result = typeof storage.getPublicUrl === 'function' ? storage.getPublicUrl(path) : null;
        if (result?.data?.publicUrl) return result.data.publicUrl;
    }

    const baseUrl = (typeof window !== 'undefined' && window.SUPABASE_URL) || '';
    return baseUrl ? `${baseUrl}/storage/v1/object/public/${BARANG_FOTO_BUCKET}/${path}` : photo;
}

async function getAccessibleBarangFotoUrl(value) {
    const photo = String(value || '').trim();
    if (!photo || photo.startsWith('data:image') || photo.startsWith('blob:')) return photo;

    const baseUrl = (typeof window !== 'undefined' && window.SUPABASE_URL) || '';
    let path = photo;
    if (/^https?:\/\//i.test(photo)) {
        if (!baseUrl || !photo.startsWith(baseUrl)) return photo;
        const storagePath = photo.match(/\/storage\/v1\/object\/(?:public|sign|authenticated)\/([^/]+)\/(.+)$/i);
        if (!storagePath || storagePath[1] !== BARANG_FOTO_BUCKET) return photo;
        path = storagePath[2].split('?')[0];
    }

    path = path
        .replace(/^\/+/, '')
        .replace(new RegExp(`^storage/v1/object/(?:public|sign|authenticated)/${BARANG_FOTO_BUCKET}/`, 'i'), '')
        .replace(new RegExp(`^${BARANG_FOTO_BUCKET}/`, 'i'), '');
    if (!path.includes('/')) path = `${BARANG_FOTO_FOLDER}/${path}`;

    const supabaseClient = (typeof window !== 'undefined' && window.supabaseClient) || null;
    const storage = supabaseClient?.storage?.from?.(BARANG_FOTO_BUCKET);
    if (!storage) return resolveBarangFotoUrl(photo);

    if (typeof storage.createSignedUrl === 'function') {
        try {
            const result = await storage.createSignedUrl(path, 3600);
            if (!result?.error && result?.data?.signedUrl) return result.data.signedUrl;
        } catch (error) {
            console.warn('URL foto bertanda tangan gagal dibuat:', error && error.message ? error.message : error);
        }
    }
    return resolveBarangFotoUrl(path);
}

async function uploadFotoToStorage(barangId, fotoData, preferredPublicId) {
    if (!fotoData || !fotoData.startsWith('data:image')) {
        return fotoData;
    }

    const supabaseClient = (typeof window !== 'undefined' && window.supabaseClient) || null;
    if (!supabaseClient?.storage?.from) {
        throw new Error('Supabase Storage belum tersedia. Periksa konfigurasi Supabase.');
    }

    const bucketName = BARANG_FOTO_BUCKET;
    const extension = fotoData.match(/^data:image\/([a-z0-9+.-]+);base64,/i)?.[1] || 'jpeg';
    const safeExtension = extension === 'jpeg' ? 'jpg' : extension.replace(/[^a-z0-9]/gi, '') || 'jpg';
    const fileName = `${sanitizeForPublicId(preferredPublicId || `barang_sitaan_${barangId}`)}.${safeExtension}`;
    const filePath = `${new Date().getFullYear()}/${fileName}`;
    const file = await fetch(fotoData).then(response => response.blob());
    let uploadError = null;
    try {
        const result = await supabaseClient.storage.from(bucketName).upload(filePath, file, {
            contentType: `image/${extension}`,
            upsert: true
        });
        uploadError = result && result.error;
    } catch (error) {
        uploadError = error;
    }

    if (uploadError) {
        const url = window.SUPABASE_URL;
        const key = window.SUPABASE_ANON_KEY || window.SUPABASE_PUBLISHABLE_KEY;
        const sessionResult = await supabaseClient.auth?.getSession?.();
        const accessToken = sessionResult?.data?.session?.access_token;
        const response = await fetch(`${url}/storage/v1/object/${encodeURIComponent(bucketName)}/${filePath}`, {
            method: 'POST',
            headers: {
                apikey: key,
                ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
                'Content-Type': file.type || `image/${extension}`,
                'x-upsert': 'true'
            },
            body: file
        });
        if (!response.ok) {
            const body = await response.json().catch(() => null);
            throw new Error(body?.message || body?.error || `Storage upload ${response.status}`);
        }
    }

    return filePath;
}

function updateSavedBarangFoto(barangId, fotoUrl) {
    try {
        const barangList = JSON.parse(localStorage.getItem('kamtib_barang_sitaan') || '[]');
        const index = barangList.findIndex(item => item && String(item.id) === String(barangId));
        if (index === -1) return;
        barangList[index].foto = fotoUrl;
        localStorage.setItem('kamtib_barang_sitaan', JSON.stringify(barangList));
        if (typeof DBStorage !== 'undefined' && typeof DBStorage.setBarangSitaan === 'function') {
            DBStorage.setBarangSitaan(barangList).catch(err => {
                console.warn('DBStorage.setBarangSitaan failed while updating foto URL:', err && err.message ? err.message : err);
            });
        }
        loadBarangData();
    } catch (err) {
        console.warn('updateSavedBarangFoto failed:', err && err.message ? err.message : err);
    }
}

// Mapping kelas -> guru wali / wali kelas (demo). Adjust as needed.

function debounce(fn, wait) {
    let timer = null;
    return function(...args) {
        clearTimeout(timer);
        timer = setTimeout(() => fn.apply(this, args), wait);
    };
}

// Daftar petugas KAMTIB
function populatePetugas(defaultName) {
    const input = document.getElementById('pencatatInput');
    if (!input) return;
    const user = getCurrentUser();
    const options = buildOfficerNameOptions(user, window.KAMTIB_OFFICER_DATA || null);
    const names = Array.isArray(options) ? options : [];

    if (defaultName && !names.includes(defaultName)) {
        names.unshift(defaultName);
    }

    if (input) {
        input.value = defaultName || input.value || '';
    }
}

function setupPencatatSearch() {
    const input = document.getElementById('pencatatInput');
    const suggestions = document.getElementById('pencatatSuggestions');
    if (!input || !suggestions) return;

    const optionsProvider = () => {
        const user = getCurrentUser();
        const names = buildOfficerNameOptions(user, window.KAMTIB_OFFICER_DATA || null);
        const currentValue = input.value || '';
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
        renderAutocompleteSuggestions(input, suggestions, optionsProvider(), onSelect);
    });
    input.addEventListener('click', function(event) {
        event.stopPropagation();
        renderAutocompleteSuggestions(input, suggestions, optionsProvider(), onSelect);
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

function setupGuruWaliSearch() {
    const input = document.getElementById('guruWali');
    const suggestions = document.getElementById('guruWaliSuggestions');
    if (!input || !suggestions) return;

    const optionsProvider = () => {
        const user = getCurrentUser();
        const names = buildOfficerNameOptions(user);
        return Array.from(new Set([...(names || []), input.value || ''].filter(Boolean)));
    };

    setupAutocompleteInput(input, suggestions, optionsProvider, (value) => {
        input.value = value || '';
    });
}

function setupWaliKelasSearch() {
    const input = document.getElementById('waliKelas');
    const suggestions = document.getElementById('waliKelasSuggestions');
    if (!input || !suggestions) return;

    const optionsProvider = () => {
        const user = getCurrentUser();
        const names = buildOfficerNameOptions(user);
        return Array.from(new Set([...(names || []), input.value || ''].filter(Boolean)));
    };

    setupAutocompleteInput(input, suggestions, optionsProvider, (value) => {
        input.value = value || '';
    });
}

// Initialize page
function initializeBarangSitaan() {
    (async () => {
        await checkLogin();
        updateProfileInfo();
        setupMobileMenu();

        const start = () => { initBarangSitaan(); setupFormHandlers(); };
        if (window.KAMTIB_DB_READY) {
            start();
        } else {
            window.addEventListener('kamtib:db-ready', start, { once: true });
            setTimeout(() => { if (!window.KAMTIB_DB_READY) start(); }, 1500);
        }

    })();
}

// Call immediately in case DOM is already loaded
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initializeBarangSitaan);
} else {
    initializeBarangSitaan();
}


// Initialize Barang Sitaan
async function initBarangSitaan() {
    // Set pencatat to current user
    const user = getCurrentUser();
    if (typeof loadOfficerNames === 'function') {
        loadOfficerNames().then(officerData => {
            window.KAMTIB_OFFICER_DATA = officerData;
            populatePetugas(user && user.name ? user.name : null);
        }).catch(error => {
            console.warn('Gagal memuat daftar pembina/petugas:', error && error.message ? error.message : error);
            populatePetugas(user && user.name ? user.name : null);
        });
    } else {
        populatePetugas(user && user.name ? user.name : null);
    }
    
    // Set today's date
    const today = new Date().toISOString().split('T')[0];
    document.getElementById('tanggalBarang').value = today;
    
    // Load and display data
    loadBarangData();
    // Setup real-time sync for barang sitaan if DBStorage is available
    setupBarangSitaanRealtime();
    // Ensure nama input handlers are attached immediately so typing triggers suggestions
    setupNamaInputHandlers();
    setupPencatatSearch();
    setupGuruWaliSearch();
    setupWaliKelasSearch();
    // Load the student list once from Supabase, then reuse it for suggestions and class filters.
    loadCachedNamaSiswaSync();
    populateNamaSiswa().catch(() => {});
    const namaInput = document.getElementById('namaSiswaInput');
    if (studentsFullIndex.length && namaInput) {
        renderSuggestions(namaInput.value);
    }
    // Attach start camera button handler (in case auto-start didn't run)
    const startBtn = document.getElementById('startCameraBtn');
    if (startBtn) startBtn.addEventListener('click', () => startCamera().catch(() => {}));
    // Attach switch camera button handler
    const switchBtn = document.getElementById('switchCameraBtn');
    if (switchBtn) switchBtn.addEventListener('click', () => switchCamera());
    
    // Setup search filter
    document.getElementById('searchBarang').addEventListener('keyup', function() {
        filterBarangData(this.value);
    });
    
    // Load surat preview dropdown
    loadSuratPreview();
}

// Students index and UI helpers: support typing name or filtering by class
let studentsIndex = [];
let studentsFullIndex = [];
let classStudentsIndexCache = {};
let studentsPrefetching = false;

function getStudentName(student) {
    return String(student.name || student.nama || student['nama siswa'] || student['Nama'] || student['Nama Siswa'] || '').trim();
}

function getStudentClass(student) {
    return String(student.class || student.Kelas || student.kelas || student['kelas'] || '').trim();
}

function normalizeSearchText(text) {
    if (!text) return '';
    try {
        return String(text).normalize('NFKD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim();
    } catch (e) {
        return String(text).normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
    }
}

async function getStudentsFromLocalFallback() {
    let fallbackData = [];
    const storageApi = (typeof window !== 'undefined' && window.DBStorage) || (typeof DBStorage !== 'undefined' ? DBStorage : null);

    const supabaseClient = (typeof window !== 'undefined' && window.supabaseClient) || null;
    if (supabaseClient && typeof supabaseClient.from === 'function') {
        try {
            const result = await fetchAllStudentRowsFromSupabase(supabaseClient);
            if (result.data.length) return result.data;
        } catch (e) {
            console.warn('getStudentsFromLocalFallback: Supabase failed:', e && e.message ? e.message : e);
        }
    }

    if (storageApi && typeof storageApi.getStudents === 'function') {
        try {
            const result = await storageApi.getStudents();
            if (Array.isArray(result) && result.length) {
                fallbackData = result;
            }
        } catch (e) {
            console.warn('getStudentsFromLocalFallback: DBStorage failed:', e && e.message ? e.message : e);
        }
    }

    if ((!Array.isArray(fallbackData) || !fallbackData.length) && typeof localStorage !== 'undefined') {
        try {
            const raw = localStorage.getItem('kamtib_students');
            const parsed = raw ? JSON.parse(raw) : [];
            if (Array.isArray(parsed) && parsed.length) {
                fallbackData = parsed;
            }
        } catch (e) {
            console.warn('getStudentsFromLocalFallback: localStorage failed:', e && e.message ? e.message : e);
        }
    }

    return fallbackData;
}

async function fetchAllStudentRowsFromSupabase(supabaseClient) {
    const rows = [];
    const pageSize = 1000;
    for (let start = 0; start < 100000; start += pageSize) {
        const query = supabaseClient.from('DATA_SISWA').select('NIS,Nama,Kelas,guru_wali,wali_kelas,id');
        const result = query && typeof query.range === 'function'
            ? await query.range(start, start + pageSize - 1)
            : await query;
        if (result && result.error) throw result.error;
        const page = result && Array.isArray(result.data) ? result.data : [];
        rows.push(...page);
        if (page.length < pageSize || !query || typeof query.range !== 'function') break;
    }
    return { data: rows, error: null };
}

async function loadCachedNamaSiswa() {
    if (studentsFullIndex.length) return studentsFullIndex;
    const data = await getStudentsFromLocalFallback();
    if (Array.isArray(data) && data.length) {
        console.debug('loadCachedNamaSiswa: loaded students from Supabase/local cache', data.length);
    } else {
        console.warn('loadCachedNamaSiswa: no student data available from Supabase or local cache.');
    }

    if (Array.isArray(data) && data.length) {
        studentsFullIndex = dedupeBarangStudents(data).map(s => ({
            ...s,
            nameNorm: normalizeSearchText(getStudentName(s)),
            classNorm: normalizeStudentClass(getStudentClass(s))
        }));
        studentsIndex = studentsFullIndex;
        console.debug('loadCachedNamaSiswa loaded', studentsFullIndex.length, 'students');
    }
    return studentsFullIndex;
}

function dedupeBarangStudents(items) {
    if (!Array.isArray(items)) return [];
    const seen = new Set();
    return items.filter(item => {
        if (!item || typeof item !== 'object') return false;
        const name = normalizeSearchText(getStudentName(item));
        const className = normalizeStudentClass(getStudentClass(item));
        const nis = String(item.nis || item.NIS || item.student_nis || item.studentId || '').trim();
        const key = nis ? `nis:${nis}` : `name:${name}|class:${className}`;
        if (!name || seen.has(key)) return false;
        seen.add(key);
        return true;
    });
}

// Attach event listeners to nama input so suggestions respond immediately
function setupNamaInputHandlers() {
    const nameInput = document.getElementById('namaSiswaInput');
    const suggestions = document.getElementById('namaSuggestions');
    const kelasFilter = document.getElementById('kelasFilter');
    if (!nameInput || !suggestions) return;

    function debounce(fn, wait) {
        let t = null;
        return function(...args) {
            clearTimeout(t);
            t = setTimeout(() => fn.apply(this, args), wait);
        };
    }

    const onInput = debounce(function() {
        renderSuggestions(nameInput.value);
    }, 80);

    nameInput.addEventListener('input', onInput);

    nameInput.addEventListener('focus', function() {
        if (this.value && this.value.trim()) renderSuggestions(this.value);
    });

    nameInput.addEventListener('click', function() {
        if (this.value && this.value.trim()) renderSuggestions(this.value);
    });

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
            return;
        }
        if (e.key === 'Enter') {
            const active = suggestions.querySelector('li.active');
            if (active) {
                active.click();
                e.preventDefault();
            }
        }
    });

    document.addEventListener('click', function(event) {
        if (!suggestions.contains(event.target) && event.target !== nameInput) {
            suggestions.style.display = 'none';
        }
    });
}

function loadCachedNamaSiswaSync() {
    if (studentsFullIndex.length) return studentsFullIndex;
    return studentsFullIndex;
}

async function loadStudentsIndexForClass(className) {
    if (!className) {
        studentsIndex = studentsFullIndex.slice();
        return studentsIndex;
    }
    if (classStudentsIndexCache[className]) {
        studentsIndex = classStudentsIndexCache[className];
        return studentsIndex;
    }
    if (studentsFullIndex.length) {
        const filtered = studentsFullIndex.filter(s => s.classNorm === className);
        classStudentsIndexCache[className] = filtered;
        studentsIndex = filtered;
        return studentsIndex;
    }
    const students = await getStudentsByClass(className);
    const normalized = students.map(s => ({
        ...s,
        nameNorm: normalizeSearchText(getStudentName(s)),
        classNorm: normalizeStudentClass(getStudentClass(s))
    }));
    classStudentsIndexCache[className] = normalized;
    studentsIndex = normalized;
    return studentsIndex;
}

async function populateNamaSiswa() {
    studentsPrefetching = true;
    try {
        await loadCachedNamaSiswa();
    } catch (e) {
        studentsFullIndex = studentsFullIndex || [];
        studentsIndex = studentsIndex || [];
    }
    studentsPrefetching = false;

    const kelasFilter = document.getElementById('kelasFilter');
    const namaInput = document.getElementById('namaSiswaInput');
    const suggestions = document.getElementById('namaSuggestions');
    if (studentsFullIndex.length && namaInput) {
        renderSuggestions(namaInput.value);
    }
    // Populate kelas filter from spreadsheet classes
    if (kelasFilter) {
        // clear existing options
        kelasFilter.innerHTML = '<option value="">-- Pilih Kelas --</option>';
        const cachedClasses = Array.from(new Set(studentsFullIndex.map(s => s.classNorm).filter(Boolean))).sort();
        if (cachedClasses.length) {
            cachedClasses.forEach(c => {
                const opt = document.createElement('option');
                opt.value = c;
                opt.textContent = studentClassToDisplay(c) || c;
                kelasFilter.appendChild(opt);
            });
        }
        try {
            const classes = await getClasses();
            if (classes && classes.length) {
                kelasFilter.innerHTML = '<option value="">-- Pilih Kelas --</option>';
                classes.forEach(c => {
                    const opt = document.createElement('option');
                    const display = studentClassToDisplay(c) || c;
                    const internal = mapDisplayClassToStudentClass(display) || c;
                    opt.value = internal;
                    opt.textContent = display;
                    kelasFilter.appendChild(opt);
                });
            }
        } catch (e) {
            if (!cachedClasses.length) {
                const fixed = [];
                const letters = 'ABCDEFGHIJK'.split('');
                letters.forEach(L => fixed.push(`X-${L}`));
                letters.forEach(L => fixed.push(`XI-${L}`));
                fixed.forEach(c => {
                    const opt = document.createElement('option');
                    opt.value = c;
                    opt.textContent = c;
                    kelasFilter.appendChild(opt);
                });
            }
        }

        kelasFilter.addEventListener('change', async function() {
            const val = this.value; // internal format (X-A/XI-A)
            const guardian = CLASS_GUARDIANS[val] || { guruWali: '', waliKelas: '' };
            document.getElementById('guruWali').value = guardian.guruWali || '';
            document.getElementById('waliKelas').value = guardian.waliKelas || '';
            if (!studentsFullIndex.length && val) {
                await loadStudentsIndexForClass(val).catch(() => {});
            }
            renderSuggestions(namaInput ? namaInput.value : '');
        });
    }

    // Nama input: show suggestions while typing
    // event handlers are attached in setupNamaInputHandlers()
}

// Convert display class and internal class values to normalized Roman format (X-A / XI-A)
function mapDisplayClassToStudentClass(display) {
    if (!display) return '';
    const v = String(display).trim().toUpperCase();
    if (v.startsWith('XI-') || v.startsWith('11-')) return v.replace(/^11-/, 'XI-');
    if (v.startsWith('X-') || v.startsWith('10-')) return v.replace(/^10-/, 'X-');
    return v;
}

function normalizeStudentClass(value) {
    if (!value) return '';
    const v = String(value).trim().toUpperCase();
    return mapDisplayClassToStudentClass(v);
}

// Convert student class to display format, keeping Roman numerals
function studentClassToDisplay(studentClass) {
    if (!studentClass) return '';
    return mapDisplayClassToStudentClass(studentClass);
}

async function renderSuggestions(query) {
    const suggestions = document.getElementById('namaSuggestions');
    const namaInput = document.getElementById('namaSiswaInput');
    const kelasFilter = document.getElementById('kelasFilter');
    if (!suggestions || !namaInput) return;

    loadCachedNamaSiswaSync();

    const qNorm = normalizeSearchText(query || '');
    const classVal = kelasFilter ? kelasFilter.value : '';
    const mappedClass = normalizeStudentClass(classVal);

    if (!studentsFullIndex.length) {
        await loadCachedNamaSiswa();
        if (!studentsFullIndex.length && !studentsPrefetching) {
            populateNamaSiswa().catch(() => {});
        }
    }

    if (!qNorm && !classVal) {
        suggestions.innerHTML = '';
        suggestions.style.display = 'none';
        return;
    }

    const source = studentsFullIndex.length ? studentsFullIndex : studentsIndex;
    const matches = source.filter(s => {
        if (classVal && s.classNorm !== mappedClass) return false;
        if (!qNorm) return s.nameNorm !== '';
        return s.nameNorm.includes(qNorm);
    }).filter((student, index, list) => list.findIndex(item =>
        item.nameNorm === student.nameNorm && item.classNorm === student.classNorm
    ) === index).slice(0, 10);

    if (!matches.length && studentsPrefetching) {
        suggestions.innerHTML = '<li class="autocomplete-loading">Memuat data siswa...</li>';
        suggestions.style.display = 'block';
        return;
    }

    suggestions.innerHTML = '';
    if (matches.length === 0) {
        suggestions.style.display = 'none';
        return;
    }

    matches.forEach(s => {
        const nameValue = getStudentName(s) || '';
        const classValue = getStudentClass(s);
        const li = document.createElement('li');
        li.style.padding = '6px 8px';
        li.style.cursor = 'pointer';
        li.style.borderBottom = '1px solid #f3f4f6';
        li.textContent = `${nameValue} — ${studentClassToDisplay(classValue) || ''}`;
        li.dataset.uid = s.uid || `${classValue}::${nameValue}`;
        li.dataset.name = nameValue;
        li.dataset.class = classValue;
        li.dataset.guru = s.guruWali || s.Guru_wali || s.guru_wali || '';
        li.dataset.wali = s.waliKelas || s.Wali_kelas || s.wali_kelas || '';
            li.addEventListener('click', function() {
            document.getElementById('namaSiswaInput').value = this.dataset.name;
            let studentClass = this.dataset.class || '';
            studentClass = normalizeStudentClass(studentClass); // internal format
            const kelasFilterEl = document.getElementById('kelasFilter');
            if (kelasFilterEl) {
                let option = Array.from(kelasFilterEl.options).find(o => o.value === studentClass);
                if (!option) {
                    option = document.createElement('option');
                    option.value = studentClass;
                    option.textContent = studentClassToDisplay(studentClass) || studentClass || 'Tidak Diketahui';
                    kelasFilterEl.appendChild(option);
                }
                kelasFilterEl.value = studentClass;
            }
            const guruValue = this.dataset.guru || (CLASS_GUARDIANS[studentClass] || {}).guruWali || '';
            const waliValue = this.dataset.wali || (CLASS_GUARDIANS[studentClass] || {}).waliKelas || '';
            document.getElementById('guruWali').value = guruValue;
            document.getElementById('waliKelas').value = waliValue;
            suggestions.innerHTML = '';
            suggestions.style.display = 'none';
        });
        suggestions.appendChild(li);
    });

    suggestions.style.display = 'block';
}

// Setup form handlers
function setupFormHandlers() {
    if (barangSitaanInitialized) return;
    barangSitaanInitialized = true;

    const form = document.getElementById('barangForm');
    if (!form) return;

    form.addEventListener('submit', async function(e) {
        e.preventDefault();
        await saveBarang();
    }, { once: true });
}

async function compressPhoto(file) {
    const maxDimension = 1600;
    const quality = 0.82;
    const sourceUrl = URL.createObjectURL(file);

    try {
        const image = new Image();
        await new Promise((resolve, reject) => {
            image.onload = resolve;
            image.onerror = reject;
            image.src = sourceUrl;
        });

        const scale = Math.min(1, maxDimension / Math.max(image.naturalWidth, image.naturalHeight));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
        canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
        canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
        return canvas.toDataURL('image/jpeg', quality);
    } finally {
        URL.revokeObjectURL(sourceUrl);
    }
}

// Handle file select
async function handleFileSelect(event) {
    const file = event.target.files[0];
    if (!file) return;

    if (file.size > 10 * 1024 * 1024) {
        Swal.fire({
            icon: 'error',
            title: 'Ukuran Terlalu Besar',
            text: 'Ukuran foto maksimal 10MB'
        });
        return;
    }

    try {
        currentPhotoData = await compressPhoto(file);
        const img = document.getElementById('fotoPreviewImg');
        img.src = currentPhotoData;
        img.style.display = 'block';
    } catch (error) {
        console.error('Gagal memproses foto:', error);
        Swal.fire('Gagal', 'Foto tidak dapat diproses.', 'error');
    }
}

// Open camera
function openCamera() {
    // Start live camera view (preferred) or fallback to file input
    startCamera(currentFacingMode).catch(() => {
        const input = document.getElementById('fotoPilih');
        input.setAttribute('capture', currentFacingMode === 'environment' ? 'environment' : 'user');
        input.click();
    });
}

// Start camera and show live preview
async function startCamera(facing = 'environment') {
    const video = document.getElementById('cameraStream');
    const startBtn = document.getElementById('startCameraBtn');
    const captureBtn = document.getElementById('captureBtn');
    const stopBtn = document.getElementById('stopCameraBtn');
    const switchBtn = document.getElementById('switchCameraBtn');

    if (!video) return Promise.reject('No video element');

    if (videoStream) {
        // if already running with same facing, do nothing
        return Promise.resolve();
    }

    try {
        const constraints = { video: { facingMode: facing } };
        const stream = await navigator.mediaDevices.getUserMedia(constraints);
        videoStream = stream;
        currentFacingMode = facing;
        video.srcObject = stream;
        await video.play();

        if (video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA || !video.videoWidth || !video.videoHeight) {
            await new Promise((resolve, reject) => {
                const timeout = setTimeout(() => reject(new Error('Kamera belum menghasilkan frame.')), 10000);
                const cleanup = () => {
                    clearTimeout(timeout);
                    video.removeEventListener('loadeddata', onLoaded);
                    video.removeEventListener('error', onError);
                };
                const onLoaded = () => {
                    cleanup();
                    resolve();
                };
                const onError = () => {
                    cleanup();
                    reject(new Error('Frame kamera gagal dimuat.'));
                };
                video.addEventListener('loadeddata', onLoaded, { once: true });
                video.addEventListener('error', onError, { once: true });
            });
        }

        if (!video.videoWidth || !video.videoHeight) {
            throw new Error('Ukuran frame kamera tidak tersedia.');
        }

        video.style.display = 'block';
        if (captureBtn) {
            captureBtn.disabled = false;
            captureBtn.style.display = 'inline-block';
        }
        if (stopBtn) stopBtn.style.display = 'inline-block';
        if (startBtn) startBtn.style.display = 'none';
        if (switchBtn) switchBtn.style.display = 'inline-block';

        if (captureBtn) captureBtn.onclick = captureFromCamera;
        if (stopBtn) stopBtn.onclick = stopCamera;

        return Promise.resolve();
    } catch (err) {
        if (videoStream) {
            videoStream.getTracks().forEach(track => track.stop());
            videoStream = null;
        }
        video.srcObject = null;
        console.warn('Camera access denied or unavailable', err);
        return Promise.reject(err);
    }
}

// Toggle camera between front and back
function switchCamera() {
    const newFacing = currentFacingMode === 'environment' ? 'user' : 'environment';
    // Stop existing stream then restart with new facing
    if (videoStream) {
        videoStream.getTracks().forEach(t => t.stop());
        videoStream = null;
    }
    const video = document.getElementById('cameraStream');
    if (video) video.style.display = 'none';
    // restart
    startCamera(newFacing).catch(() => {
        // if restart fails, leave as is
    });
}

// Stop camera
function stopCamera() {
    const video = document.getElementById('cameraStream');
    const startBtn = document.getElementById('startCameraBtn');
    const captureBtn = document.getElementById('captureBtn');
    const stopBtn = document.getElementById('stopCameraBtn');

    if (videoStream) {
        videoStream.getTracks().forEach(t => t.stop());
        videoStream = null;
    }
    if (video) {
        video.style.display = 'none';
        try { video.srcObject = null; } catch (e) {}
    }
    if (captureBtn) captureBtn.style.display = 'none';
    if (stopBtn) stopBtn.style.display = 'none';
    if (startBtn) startBtn.style.display = 'inline-block';
}

// Capture current frame from camera to image preview and store base64
function captureFromCamera() {
    const video = document.getElementById('cameraStream');
    if (!video) return;
    if (video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA || !video.videoWidth || !video.videoHeight) {
        Swal.fire('Kamera Belum Siap', 'Tunggu sampai tampilan kamera muncul sebelum mengambil foto.', 'warning');
        return;
    }

    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    const dataUrl = canvas.toDataURL('image/jpeg', 0.8);
    currentPhotoData = dataUrl;

    const img = document.getElementById('fotoPreviewImg');
    img.src = currentPhotoData;
    img.style.display = 'block';

    // Stop camera after capture to save battery and permissions
    stopCamera();
}

// Save barang sitaan
async function saveBarang() {
    const jenisBarang = document.getElementById('jenisBarang').value.trim();
    const pencatat = document.getElementById('pencatatInput') ? document.getElementById('pencatatInput').value.trim() : '';
    const tanggal = document.getElementById('tanggalBarang').value;
    const keterangan = document.getElementById('keteranganBarang').value.trim();
    const batasWaktuPengambilanDate = document.getElementById('batasWaktuPengambilan').value;
    const batasWaktuPengambilanTime = document.getElementById('batasWaktuPengambilanTime') ? document.getElementById('batasWaktuPengambilanTime').value : '';
    const batasWaktuPengambilan = batasWaktuPengambilanDate ? (batasWaktuPengambilanTime ? `${batasWaktuPengambilanDate}T${batasWaktuPengambilanTime}` : batasWaktuPengambilanDate) : '';
    const keteranganExternal = document.getElementById('keteranganExternal').value.trim();
    const namaSiswa = document.getElementById('namaSiswaInput') ? document.getElementById('namaSiswaInput').value.trim() : '';
    let kelasSiswa = document.getElementById('kelasFilter') ? document.getElementById('kelasFilter').value : '';
    let studentIdentifier = '';
    let guruWali = document.getElementById('guruWali') ? document.getElementById('guruWali').value : '';
    let waliKelas = document.getElementById('waliKelas') ? document.getElementById('waliKelas').value : '';

    if (namaSiswa && !kelasSiswa) {
        const studentMatch = (studentsFullIndex || []).find(s => normalizeSearchText(getStudentName(s)) === normalizeSearchText(namaSiswa));
        if (studentMatch) {
            kelasSiswa = normalizeStudentClass(getStudentClass(studentMatch));
            guruWali = studentMatch.guruWali || studentMatch.Guru_wali || studentMatch.guru_wali || CLASS_GUARDIANS[kelasSiswa]?.guruWali || guruWali;
            waliKelas = studentMatch.waliKelas || studentMatch.Wali_kelas || studentMatch.wali_kelas || CLASS_GUARDIANS[kelasSiswa]?.waliKelas || waliKelas;
            const kelasFilterEl = document.getElementById('kelasFilter');
            if (kelasFilterEl && kelasSiswa) {
                let option = Array.from(kelasFilterEl.options).find(o => o.value === kelasSiswa);
                if (!option) {
                    option = document.createElement('option');
                    option.value = kelasSiswa;
                    option.textContent = studentClassToDisplay(kelasSiswa) || kelasSiswa;
                    kelasFilterEl.appendChild(option);
                }
                kelasFilterEl.value = kelasSiswa;
            }
            if (document.getElementById('guruWali')) document.getElementById('guruWali').value = guruWali;
            if (document.getElementById('waliKelas')) document.getElementById('waliKelas').value = waliKelas;
        }
    }

    if (namaSiswa) {
        const selectedStudentByName = (studentsFullIndex || []).find(item => normalizeSearchText(getStudentName(item.student || item)) === normalizeSearchText(namaSiswa));
        const matchedStudent = selectedStudentByName?.student || selectedStudentByName || null;
        studentIdentifier = matchedStudent ? (matchedStudent.nis || matchedStudent.uid || matchedStudent.id || matchedStudent.student_id || matchedStudent.studentId || matchedStudent.uid_siswa || '') : '';
    }

    if (!jenisBarang || !tanggal) {
        Swal.fire({
            icon: 'warning',
            title: 'Lengkapi Data',
            text: 'Jenis barang dan tanggal harus diisi'
        });
        return;
    }

    if (saveBarangInProgress) {
        console.warn('saveBarang already in progress, ignoring duplicate submit');
        return;
    }

    const submitButton = document.querySelector('#barangForm button[type="submit"]');
    if (submitButton) {
        submitButton.disabled = true;
    }

    saveBarangInProgress = true;

    try {
        // Create barang object
        const barang = {
            id: Date.now(),
            jenisBarang: jenisBarang,
            pencatat: pencatat,
            petugas: pencatat,
            tanggal: tanggal,
            keterangan: keterangan,
            catatan_internal: keterangan,
            batasWaktuPengambilan: batasWaktuPengambilan,
            batas: batasWaktuPengambilan,
            keteranganExternal: keteranganExternal,
            catatan_eksternal: keteranganExternal,
            status: 'Disita',
            namaSiswa: namaSiswa || null,
            student_nis: studentIdentifier || null,
            nis: studentIdentifier || null,
            kelasSiswa: kelasSiswa || null,
            guruWali: guruWali || null,
            waliKelas: waliKelas || null,
            foto: currentPhotoData || null
        };

        if (currentPhotoData && currentPhotoData.startsWith('data:image')) {
            // Build preferred publicId: Name_Class_DDMMYYYY_HHMM (sanitized)
            let preferredPublicId = null;
            try {
                const namePart = sanitizeForPublicId(namaSiswa || 'Unknown');
                const classPart = sanitizeForPublicId(kelasSiswa || 'UNK');
                // tanggal is YYYY-MM-DD
                let datePart = '';
                if (tanggal) {
                    const parts = String(tanggal).split('-');
                    if (parts.length === 3) {
                        datePart = `${parts[2]}${parts[1]}${parts[0]}`; // DDMMYYYY
                    } else {
                        datePart = String(tanggal).replace(/[^0-9]/g, '');
                    }
                }
                preferredPublicId = `${namePart}_${classPart}_${datePart}_${barang.id}`;
            } catch (e) {
                preferredPublicId = `barang_sitaan_${Date.now()}`;
            }

            try {
                barang.foto = await uploadFotoToStorage(barang.id, currentPhotoData, preferredPublicId);
                currentPhotoData = barang.foto;
            } catch (err) {
                console.error('Upload foto Storage gagal:', err);
                await Swal.fire('Foto gagal disimpan', err && err.message ? err.message : 'Periksa bucket dan kolom foto di Supabase.', 'error');
                return;
            }
        }

        const hasDBStorage = typeof DBStorage !== 'undefined' && typeof DBStorage.appendData === 'function';
        let barangList = JSON.parse(localStorage.getItem('kamtib_barang_sitaan') || '[]');
        barangList.push(barang);
        localStorage.setItem('kamtib_barang_sitaan', JSON.stringify(barangList));

        if (hasDBStorage) {
            try {
                await DBStorage.appendData('barang_sitaan', barang);
                try { localStorage.setItem('kamtib_barang_sitaan_update', new Date().toISOString()); } catch(e) {}
            } catch (err) {
                console.warn('DBStorage append barang_sitaan failed; data tetap tersimpan lokal:', err && err.message ? err.message : err);
            }
        }

        barangList = JSON.parse(localStorage.getItem('kamtib_barang_sitaan') || '[]');

        // Show success message
        Swal.fire({
            icon: 'success',
            title: 'Tersimpan',
            text: 'Data barang sitaan berhasil disimpan',
            timer: 1500
        });

        // Reset form
        const barangForm = document.getElementById('barangForm');
        if (barangForm) {
            barangForm.reset();
        }
        currentPhotoData = null;
        const fotoPreviewImg = document.getElementById('fotoPreviewImg');
        if (fotoPreviewImg) {
            fotoPreviewImg.style.display = 'none';
            fotoPreviewImg.src = '';
        }
        // reset auto-fill fields
        if (document.getElementById('kelasFilter')) document.getElementById('kelasFilter').value = '';
        if (document.getElementById('guruWali')) document.getElementById('guruWali').value = '';
        if (document.getElementById('waliKelas')) document.getElementById('waliKelas').value = '';
        if (document.getElementById('namaSiswaInput')) document.getElementById('namaSiswaInput').value = '';

        // Set pencatat dan tanggal kembali
        const user = getCurrentUser();
        const pencatatInput = document.getElementById('pencatatInput');
        if (pencatatInput) {
            pencatatInput.value = user ? user.name : 'Petugas KAMTIB';
        }
        const today = new Date().toISOString().split('T')[0];
        const tanggalInput = document.getElementById('tanggalBarang');
        if (tanggalInput) {
            tanggalInput.value = today;
        }
        // Reload table and surat preview
        loadBarangData();
        loadSuratPreview();
    } finally {
        saveBarangInProgress = false;
        if (submitButton) {
            submitButton.disabled = false;
        }
    }
}

function toggleBarangStatus(id) {
    const barangList = JSON.parse(localStorage.getItem('kamtib_barang_sitaan') || '[]');
    const item = barangList.find(b => String(b.id) === String(id));
    if (!item) return;
    item.status = item.status === 'Dikembalikan' ? 'Disita' : 'Dikembalikan';
    localStorage.setItem('kamtib_barang_sitaan', JSON.stringify(barangList));
    if (typeof DBStorage !== 'undefined' && typeof DBStorage.setBarangSitaan === 'function') {
        DBStorage.setBarangSitaan(barangList).catch(err => {
            console.warn('DBStorage setBarangSitaan failed:', err && err.message ? err.message : err);
        });
    }
    displayBarangTable(barangList);
}

function normalizeText(value) {
    return String(value || '').trim().toLowerCase();
}

function isGuruWaliUser(user) {
    return user && String(user.role || '').toLowerCase() === 'guru wali';
}

function guardianMatchesBarang(item, user) {
    if (!isGuruWaliUser(user)) return false;
    const guardianName = normalizeText(user.name || user.guardianName || '');
    const itemStudent = normalizeText(
        item.namaSiswa || item.nama_siswa || item.nama || item.student || item['nama siswa'] || item['nama_siswa'] || ''
    );
    const itemClass = normalizeText(
        item.kelasSiswa || item.kelas || item.class || item['kelas'] || item.grade || ''
    );
    const itemGuru = normalizeText(
        item.guruWali || item.guru_wali || item.guru || item.wali || item['guru wali'] || item['guru_wali'] || ''
    );

    if (guardianName && itemGuru && guardianName === itemGuru) return true;
    if (Array.isArray(user.studentNames) && user.studentNames.some(name => normalizeText(name) === itemStudent)) return true;
    if (Array.isArray(user.classList) && user.classList.some(c => normalizeText(c) === itemClass)) return true;
    return false;
}

// Load and display barang data
async function loadBarangData() {
    let barangList = [];
    try {
        const raw = localStorage.getItem('kamtib_barang_sitaan');
        const cached = raw ? JSON.parse(raw) : [];
        if (Array.isArray(cached)) barangList = cached;
    } catch (error) {
        console.warn('loadBarangData: local cache tidak valid:', error);
    }

    barangList = dedupeBarangSitaan(barangList.map(normalizeBarangRecord).filter(Boolean));
    if (barangList.length > 0) {
        localStorage.setItem('kamtib_barang_sitaan', JSON.stringify(barangList));
        displayBarangTable(barangList);
    }
    loadSuratPreview();

    let remoteLoaded = false;
    if (typeof DBStorage !== 'undefined' && typeof DBStorage.getBarangSitaan === 'function') {
        try {
            const remote = await DBStorage.getBarangSitaan();
            const remoteList = Array.isArray(remote) ? remote : Object.values(remote || {});
            barangList = dedupeBarangSitaan(remoteList.map(normalizeBarangRecord).filter(Boolean));
            localStorage.setItem('kamtib_barang_sitaan', JSON.stringify(barangList));
            displayBarangTable(barangList);
            loadSuratPreview();
            remoteLoaded = true;
        } catch (error) {
            console.warn('loadBarangData: database gagal, memakai cache lokal:', error && error.message ? error.message : error);
        }
    }

    if (!remoteLoaded && barangList.length === 0) {
        displayBarangTable(barangList);
    }
}

function normalizeBarangRecord(item) {
    if (!item || typeof item !== 'object') return item;
    return {
        ...item,
        namaSiswa: item.namaSiswa || item.nama_siswa || item.nama || item.student_name || '',
        kelasSiswa: item.kelasSiswa || item.kelas || item.Kelas || item.class || '',
        jenisBarang: item.jenisBarang || item.barang_sitaan || item.item_name || item.barang || '',
        guruWali: item.guruWali || item.Guru_wali || item.guru_wali || '',
        waliKelas: item.waliKelas || item.Wali_kelas || item.wali_kelas || '',
        foto: buildStoredBarangFotoUrl(item),
        tanggal: item.tanggal || item.date || '',
        waktu: item.waktu || item.time || '',
        pencatat: item.pencatat || item.petugas || item.officer || item.nama_pencatat || item.nama_petugas || '',
        petugas: item.petugas || item.penindak || item.officer || item.pencatat || item.nama_petugas || '',
        status: item.status === 'Dikembalikan' ? 'Dikembalikan' : 'Disita'
    };
}

function dedupeBarangSitaan(items) {
    if (!Array.isArray(items)) return [];
    const seen = new Set();
    return items.filter(item => {
        if (!item || typeof item !== 'object') return false;
        const id = String(item.id ?? '').trim();
        const key = id
            ? `id:${id}`
            : [item.tanggal, item.waktu, item.namaSiswa, item.kelasSiswa, item.jenisBarang, item.pencatat]
                .map(value => normalizeText(value))
                .join('|');
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
    });
}

// Setup realtime sync for barang sitaan with DBStorage
function setupBarangSitaanRealtime() {
    if (typeof DBStorage === 'undefined' || typeof DBStorage.onBarangSitaanChange !== 'function') return;

    DBStorage.onBarangSitaanChange((data) => {
        const barangData = dedupeBarangSitaan((Array.isArray(data) ? data : Object.values(data || {})).map(normalizeBarangRecord).filter(Boolean));
        if (!Array.isArray(barangData)) return;
        localStorage.setItem('kamtib_barang_sitaan', JSON.stringify(barangData));
        displayBarangTable(barangData);
        loadSuratPreview();
        console.log('Barang sitaan updated from Supabase');
    });
}

// Display table
function setupBarangTableActions(tbody) {
    if (!tbody || tbody.dataset.actionsBound === 'true') return;

    tbody.dataset.actionsBound = 'true';
    tbody.addEventListener('click', function(event) {
        const button = event.target.closest('button[data-action]');
        if (!button || !tbody.contains(button)) return;

        const id = button.dataset.id;
        const action = button.dataset.action;
        if (action === 'foto') viewFoto(id);
        if (action === 'status') toggleBarangStatus(id);
        if (action === 'edit') editBarang(id);
        if (action === 'delete') deleteBarang(id);
    });
}

function displayBarangTable(barangList) {
    const tbody = document.getElementById('tableBarangBody');
    setupBarangTableActions(tbody);

    // If a list is provided, update the filtered set, otherwise use existing filteredBarang
    if (Array.isArray(barangList)) {
        filteredBarang = barangList;
    } else {
        barangList = filteredBarang;
    }

    if (!Array.isArray(barangList) || barangList.length === 0) {
        tbody.innerHTML = `
            <tr>
                <td colspan="8" class="text-center">
                    <div style="padding: 40px 20px;">
                        <p style="color: var(--text-light);">Belum ada data barang sitaan</p>
                    </div>
                </td>
            </tr>
        `;
        updateBarangPagination();
        return;
    }

    // Sort by tanggal (newest first)
    barangList.sort((a, b) => {
        return new Date(b.tanggal) - new Date(a.tanggal);
    });

    // Ensure current page is within bounds
    const totalPages = Math.max(1, Math.ceil(barangList.length / barangItemsPerPage));
    if (currentBarangPage > totalPages) currentBarangPage = totalPages;
    if (currentBarangPage < 1) currentBarangPage = 1;

    const startIndex = (currentBarangPage - 1) * barangItemsPerPage;
    const pageItems = barangList.slice(startIndex, startIndex + barangItemsPerPage);

    tbody.innerHTML = pageItems.map((barang, pageIndex) => {
        const index = startIndex + pageIndex + 1;
        const foto = barang.foto || barang.photo || barang.foto_url || barang.photo_url || '';
        const buttonId = escapeHtml(String(barang.id));
        const fotoBtn = foto
            ? `<button type="button" class="btn btn-sm btn-info" data-action="foto" data-id="${buttonId}" title="Lihat foto barang" aria-label="Lihat foto barang">
                <i class="fas fa-image"></i>
            </button>`
            : `<button type="button" class="btn btn-sm btn-secondary" disabled title="Foto belum tersedia" aria-label="Foto belum tersedia" style="opacity: 0.55; cursor: not-allowed;">
                <i class="fas fa-image"></i>
            </button>`;

        const namaPembawa = barang.namaSiswa ? barang.namaSiswa : '-';

        const statusLabel = barang.status === 'Dikembalikan' ? 'Dikembalikan' : 'Disita';
        const statusClass = barang.status === 'Dikembalikan' ? 'btn btn-sm btn-success' : 'btn btn-sm btn-danger';
        const statusAction = barang.status === 'Dikembalikan' ? 'Ubah menjadi disita' : 'Ubah menjadi dikembalikan';

        return `
            <tr>
                <td>${index}</td>
                <td>${formatDate(barang.tanggal)}</td>
                <td>${namaPembawa}</td>
                <td>${barang.kelasSiswa || '-'}</td>
                <td><strong>${barang.jenisBarang}</strong></td>
                <td>${barang.petugas || barang.pencatat || '-'}</td>
                <td>${fotoBtn}</td>
                <td>
                    <div style="display: flex; gap: 5px; flex-wrap: nowrap; align-items: center; justify-content: flex-start; overflow-x: auto; white-space: nowrap; min-width: 0; padding: 5px 0;">
                        <button type="button" class="${statusClass}" data-action="status" data-id="${buttonId}" title="${statusAction}" style="flex-shrink: 0;">
                            ${statusLabel}
                        </button>
                        <button type="button" class="btn btn-sm btn-warning" data-action="edit" data-id="${buttonId}" title="Edit" style="flex-shrink: 0;">
                            <i class="fas fa-edit"></i>
                        </button>
                        <button type="button" class="btn btn-sm btn-danger" data-action="delete" data-id="${buttonId}" title="Hapus" style="flex-shrink: 0;">
                            <i class="fas fa-trash"></i>
                        </button>
                    </div>
                </td>
            </tr>
        `;
    }).join('');

    updateBarangPagination();
}

function updateBarangPagination() {
    const info = document.getElementById('barangPaginationInfo');
    const controls = document.getElementById('barangPaginationControls');
    if (!info) return;

    const totalItems = Array.isArray(filteredBarang) ? filteredBarang.length : 0;
    const totalPages = Math.max(1, Math.ceil(totalItems / barangItemsPerPage));
    const startIndex = totalItems === 0 ? 0 : (currentBarangPage - 1) * barangItemsPerPage + 1;
    const endIndex = Math.min(currentBarangPage * barangItemsPerPage, totalItems);

    info.textContent = `Menampilkan ${startIndex}-${endIndex} dari ${totalItems} data`;

    if (!controls) return;
    if (totalPages <= 1) {
        controls.innerHTML = '';
        return;
    }

    const previousDisabled = currentBarangPage <= 1 ? 'disabled' : '';
    const nextDisabled = currentBarangPage >= totalPages ? 'disabled' : '';
    const html = `
        <button type="button" onclick="goToBarangPage(${currentBarangPage - 1})" class="btn btn-sm btn-secondary" aria-label="Halaman sebelumnya" title="Halaman sebelumnya" ${previousDisabled}>&larr;</button>
        <button type="button" onclick="goToBarangPage(${currentBarangPage + 1})" class="btn btn-sm btn-secondary" aria-label="Halaman berikutnya" title="Halaman berikutnya" ${nextDisabled}>&rarr;</button>
    `;

    controls.innerHTML = html;
}

function goToBarangPage(page) {
    currentBarangPage = page;
    displayBarangTable();
    window.scrollTo({ top: 0, behavior: 'smooth' });
}

// Filter barang data
function filterBarangData(keyword) {
    let barangList = JSON.parse(localStorage.getItem('kamtib_barang_sitaan') || '[]');
    const user = getCurrentUser();
    const q = keyword.trim().toLowerCase();

    if (user && String(user.role || '').toLowerCase().includes('wali')) {
        barangList = barangList.filter(item => guardianMatchesBarang(item, user));
    }
    
    if (q === '') {
        currentBarangPage = 1;
        displayBarangTable(barangList);
    } else {
        const filtered = barangList.filter(barang => 
            (barang.jenisBarang || '').toLowerCase().includes(q) ||
            (barang.petugas || barang.pencatat || '').toLowerCase().includes(q) ||
            (barang.namaSiswa || '').toLowerCase().includes(q) ||
            (barang.kelasSiswa || '').toLowerCase().includes(q)
        );
        currentBarangPage = 1;
        displayBarangTable(filtered);
    }
}

// View foto
async function viewFoto(id, fotoUrl) {
    const barangList = JSON.parse(localStorage.getItem('kamtib_barang_sitaan') || '[]');
    const barang = barangList.find(b => String(b.id) === String(id));

    const storedPhoto = fotoUrl || (barang && (barang.foto || barang.photo || barang.foto_url || barang.photo_url));
    const guessedPhoto = barang ? buildStoredBarangFotoUrl({ ...barang, foto: null, photo: null, foto_url: null, photo_url: null }) : '';
    const referenceIsGuessed = storedPhoto && guessedPhoto && resolveBarangFotoUrl(storedPhoto) === guessedPhoto;
    const foundPhoto = barang && (!storedPhoto || referenceIsGuessed) ? await findStoredBarangFotoUrl(barang) : '';
    const foto = await getAccessibleBarangFotoUrl(foundPhoto || storedPhoto);
    if (!foto) {
        Swal.fire('Gagal', 'Foto tidak ditemukan', 'error');
        return;
    }

    const modal = document.getElementById('fotoModal');
    const image = document.getElementById('fotoModalImg');
    if (!modal || !image) return;
    modal.classList.add('show');
    modal.style.display = 'flex';
    image.alt = 'Preview foto barang sitaan';
    let triedStorageLookup = false;
    image.onerror = async () => {
        if (!triedStorageLookup && barang) {
            triedStorageLookup = true;
            const recoveredPhoto = await findStoredBarangFotoUrl(barang);
            const recoveredUrl = recoveredPhoto ? await getAccessibleBarangFotoUrl(recoveredPhoto) : '';
            if (recoveredUrl && recoveredUrl !== image.src) {
                image.src = recoveredUrl;
                return;
            }
        }
        image.onerror = null;
        Swal.fire('Gagal', 'Foto tidak dapat dimuat dari Storage.', 'error');
    };
    image.src = foto;
}

// Close foto modal
function closeFotoModal() {
    const modal = document.getElementById('fotoModal');
    if (!modal) return;
    modal.classList.remove('show');
    modal.style.display = 'none';
}

function escapeHtml(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
}

async function persistBarangList(barangList) {
    localStorage.setItem('kamtib_barang_sitaan', JSON.stringify(barangList));
    if (typeof DBStorage !== 'undefined' && typeof DBStorage.setBarangSitaan === 'function') {
        await DBStorage.setBarangSitaan(barangList);
    }
}

async function deleteBarangFromStorage(id, remainingBarang) {
    localStorage.setItem('kamtib_barang_sitaan', JSON.stringify(remainingBarang));
    if (typeof DBStorage === 'undefined') return;

    if (typeof DBStorage.deleteBarangSitaan === 'function') {
        await DBStorage.deleteBarangSitaan(id);
        return;
    }

    if (typeof DBStorage.setBarangSitaan === 'function') {
        await DBStorage.setBarangSitaan(remainingBarang);
    }
}

// Edit barang
function editBarang(id) {
    const barangList = JSON.parse(localStorage.getItem('kamtib_barang_sitaan') || '[]');
    const barang = barangList.find(b => String(b.id) === String(id));
    
    if (!barang) {
        Swal.fire('Gagal', 'Data tidak ditemukan', 'error');
        return;
    }

    Swal.fire({
        title: 'Edit Barang Sitaan',
        html: `
            <div style="text-align: left; margin: 10px;">
                <label style="display: block; margin-bottom: 10px;">
                    <strong>Jenis Barang</strong><br>
                    <input type="text" id="editJenis" class="swal2-input" value="${escapeHtml(barang.jenisBarang)}" style="width: 90%; margin-top: 5px;">
                </label>
                <label style="display: block; margin-bottom: 10px;">
                    <strong>Tanggal</strong><br>
                    <input type="date" id="editTanggal" class="swal2-input" value="${escapeHtml(formatDateInputValue(barang.tanggal))}" style="width: 90%; margin-top: 5px;">
                </label>
                <label style="display: block; margin-bottom: 10px;">
                    <strong>Keterangan</strong><br>
                    <textarea id="editKeterangan" class="swal2-textarea" style="width: 90%; margin-top: 5px; height: 80px;">${escapeHtml(barang.keterangan)}</textarea>
                </label>
                <label style="display: block; margin-bottom: 10px;">
                    <strong>Catatan Eksternal untuk Siswa</strong><br>
                    <textarea id="editCatatanEksternal" class="swal2-textarea" style="width: 90%; margin-top: 5px; height: 80px;">${escapeHtml(barang.catatan_eksternal || barang.keteranganExternal || barang.keterangan_external || '')}</textarea>
                </label>
                <label style="display: block; margin-bottom: 10px;">
                    <strong>Ganti Foto Barang (opsional)</strong><br>
                    <input type="file" id="editFoto" accept="image/*" style="width: 90%; margin-top: 5px;">
                </label>
            </div>
        `,
        confirmButtonText: 'Simpan',
        cancelButtonText: 'Batal',
        showCancelButton: true,
        preConfirm: async () => {
            const jenis = document.getElementById('editJenis').value.trim();
            const tanggal = document.getElementById('editTanggal').value;
            const keterangan = document.getElementById('editKeterangan').value.trim();
            const catatanEksternal = document.getElementById('editCatatanEksternal').value.trim();
            const fotoFile = document.getElementById('editFoto').files[0];

            if (!jenis || !tanggal) {
                Swal.showValidationMessage('Lengkapi semua data!');
                return false;
            }

            if (fotoFile && fotoFile.size > 10 * 1024 * 1024) {
                Swal.showValidationMessage('Ukuran foto maksimal 10MB');
                return false;
            }

            let fotoData = null;
            if (fotoFile) {
                try {
                    fotoData = await compressPhoto(fotoFile);
                } catch (error) {
                    Swal.showValidationMessage('Foto tidak dapat diproses.');
                    return false;
                }
            }

            return { jenis, tanggal, keterangan, catatanEksternal, fotoData };
        }
    }).then(async (result) => {
        if (result.isConfirmed) {
            let fotoPath = '';
            if (result.value.fotoData) {
                const dateParts = String(result.value.tanggal).split('-');
                const datePart = dateParts.length === 3 ? `${dateParts[2]}${dateParts[1]}${dateParts[0]}` : String(result.value.tanggal).replace(/[^0-9]/g, '');
                const preferredPublicId = `${sanitizeForPublicId(barang.namaSiswa || 'Unknown')}_${sanitizeForPublicId(barang.kelasSiswa || 'UNK')}_${datePart}_${barang.id}`;
                try {
                    fotoPath = await uploadFotoToStorage(barang.id, result.value.fotoData, preferredPublicId);
                } catch (error) {
                    console.error('Upload foto barang gagal:', error);
                    await Swal.fire('Foto gagal disimpan', error && error.message ? error.message : 'Periksa konfigurasi Storage Supabase.', 'error');
                    return;
                }
            }

            barang.jenisBarang = result.value.jenis;
            barang.tanggal = result.value.tanggal;
            barang.keterangan = result.value.keterangan;
            barang.catatan_eksternal = result.value.catatanEksternal;
            barang.keteranganExternal = result.value.catatanEksternal;
            if (fotoPath) barang.foto = fotoPath;
            
            try {
                await persistBarangList(barangList);
                await Swal.fire({
                    icon: 'success',
                    title: 'Tersimpan',
                    text: 'Data barang berhasil diperbarui',
                    timer: 1500,
                    showConfirmButton: false
                });
                await loadBarangData();
            } catch (error) {
                console.error('Gagal memperbarui barang sitaan:', error);
                Swal.fire('Gagal', 'Perubahan barang tidak berhasil disimpan.', 'error');
            }
        }
    });
}

// Delete barang
function deleteBarang(id) {
    Swal.fire({
        icon: 'question',
        title: 'Hapus Data?',
        text: 'Apakah Anda yakin ingin menghapus data barang ini?',
        confirmButtonText: 'Hapus',
        cancelButtonText: 'Batal',
        showCancelButton: true,
        confirmButtonColor: '#dc3545'
    }).then(async (result) => {
        if (result.isConfirmed) {
            let barangList = JSON.parse(localStorage.getItem('kamtib_barang_sitaan') || '[]');
            barangList = barangList.filter(b => String(b.id) !== String(id));
            try {
                await deleteBarangFromStorage(id, barangList);
                await Swal.fire({
                    icon: 'success',
                    title: 'Terhapus',
                    text: 'Data barang berhasil dihapus',
                    timer: 1500,
                    showConfirmButton: false
                });
                await loadBarangData();
            } catch (error) {
                console.error('Gagal menghapus barang sitaan:', error);
                Swal.fire('Gagal', 'Data barang tidak berhasil dihapus.', 'error');
            }
        }
    });
}

// Utility: Format date
function formatDate(dateStr) {
    const options = { year: 'numeric', month: '2-digit', day: '2-digit' };
    return new Date(dateStr).toLocaleDateString('id-ID', options);
}

function formatDateInputValue(value) {
    const match = String(value || '').match(/^(\d{4}-\d{2}-\d{2})/);
    return match ? match[1] : '';
}

// Surat Pengambilan Barang Sitaan
function loadSuratPreview() {
    const barangList = JSON.parse(localStorage.getItem('kamtib_barang_sitaan') || '[]');
    const suratContent = document.getElementById('suratContent');
    if (!suratContent) return;

    if (barangList.length === 0) {
        suratContent.innerHTML = '';
        return;
    }

    const latestBarang = barangList.slice().sort((a, b) => {
        return new Date(b.tanggal) - new Date(a.tanggal);
    })[0];

    suratContent.innerHTML = generateSurat(latestBarang);
}

function prepareAndPrintSp2bs() {
    const pdfPath = '/Aset/file/SP2BS KAMTIB 2026.pdf';
    const hiddenFrame = document.createElement('iframe');
    hiddenFrame.style.position = 'fixed';
    hiddenFrame.style.right = '0';
    hiddenFrame.style.bottom = '0';
    hiddenFrame.style.width = '1px';
    hiddenFrame.style.height = '1px';
    hiddenFrame.style.border = 'none';
    hiddenFrame.style.opacity = '0';
    hiddenFrame.src = pdfPath;
    hiddenFrame.onload = function() {
        try {
            hiddenFrame.contentWindow.focus();
            hiddenFrame.contentWindow.print();
        } catch (error) {
            window.open(pdfPath, '_blank');
        }
        setTimeout(() => {
            if (hiddenFrame.parentNode) hiddenFrame.parentNode.removeChild(hiddenFrame);
        }, 5000);
    };
    document.body.appendChild(hiddenFrame);
}

function generateSurat(barang) {
    const today = new Date();
    const tanggalSurat = String(today.getDate()).padStart(2, '0');
    
    return `
        <div style="text-align: center; margin-bottom: 20px;">
            <h2 style="margin: 0;">SURAT PERNYATAAN</h2>
            <h3 style="margin: 5px 0;">PENGAMBILAN BARANG SITAAN</h3>
        </div>
        
        <p style="line-height: 1.8; margin-bottom: 20px;">
            Saya yang bertanda tangan di bawah ini:
        </p>
        
        <table style="width: 100%; margin-bottom: 20px; line-height: 2;">
            <tr>
                <td style="width: 150px;">Nama</td>
                <td style="border-bottom: 1px solid #000; padding: 5px;">${barang.namaSiswa || '&nbsp;'}</td>
            </tr>
            <tr>
                <td>Kelas</td>
                <td style="border-bottom: 1px solid #000; padding: 5px;">${barang.kelasSiswa || '&nbsp;'}</td>
            </tr>
            <tr>
                <td>NIS</td>
                <td style="border-bottom: 1px solid #000; padding: 5px;">&nbsp;</td>
            </tr>
            <tr>
                <td>Nomor HP/WA</td>
                <td style="border-bottom: 1px solid #000; padding: 5px;">&nbsp;</td>
            </tr>
        </table>
        
        <p style="line-height: 1.8; margin-bottom: 10px;">
            Memohon izin untuk mengambil barang yang telah disita berupa:
        </p>
        
        <table style="width: 100%; margin-bottom: 20px; line-height: 2;">
            <tr>
                <td style="width: 150px;">Nama/Jenis Barang</td>
                <td style="border-bottom: 1px solid #000; padding: 5px;"><strong>${barang.jenisBarang}</strong></td>
            </tr>
            <tr>
                <td>Merek & Tipe</td>
                <td style="border-bottom: 1px solid #000; padding: 5px;">&nbsp;</td>
            </tr>
            <tr>
                <td>Warna</td>
                <td style="border-bottom: 1px solid #000; padding: 5px;">&nbsp;</td>
            </tr>
            <tr>
                <td>Kondisi (saat disita)</td>
                <td style="padding: 5px;">
                    <span style="border: 1px solid #000; display: inline-block; width: 20px; height: 20px;">&nbsp;</span> Normal
                    <span style="border: 1px solid #000; display: inline-block; width: 20px; height: 20px; margin-left: 20px;">&nbsp;</span> Lecet
                    <span style="border: 1px solid #000; display: inline-block; width: 20px; height: 20px; margin-left: 20px;">&nbsp;</span> Retak/Pecah
                    <br><span style="margin-left: 150px;">(Bagian: ………………)</span>
                </td>
            </tr>
        </table>
        
        <p style="line-height: 1.8; text-align: justify; margin-bottom: 30px;">
            Dengan menandatangani surat ini, saya menyatakan telah menerima kembali barang tersebut 
            dalam kondisi sesuai dengan hasil pemeriksaan bersama saat ini. Saya menyadari kesalahan saya, 
            berjanji untuk selalu mematuhi tata tertib sekolah, dan bersedia menerima sanksi yang lebih tegas apabila 
            kembali melakukan pelanggaran di kemudian hari.
        </p>
        
        <div style="display: flex; justify-content: space-between; margin-top: 40px;">
            <div style="text-align: center; width: 45%;">
                <p style="margin-bottom: 60px;">Petugas KAMTIB,</p>
                <p style="margin: 0;">……………………</p>
                <p style="margin: 0; font-size: 12px;">NIS.</p>
            </div>
            <div style="text-align: center; width: 45%;">
                <p style="margin-bottom: 5px;">Singaraja, ……………… 2026</p>
                <p style="margin-bottom: 60px;">Siswa yang Bersangkutan,</p>
                <p style="margin: 0;">……………………………</p>
                <p style="margin: 0; font-size: 12px;">NIS.</p>
            </div>
        </div>
        
        <div style="margin-top: 50px; text-align: center;">
            <p style="margin-bottom: 30px;"><strong>Mengetahui,</strong></p>
            <div style="display: flex; justify-content: space-around;">
                <div style="text-align: center; width: 45%;">
                    <p style="margin-bottom: 60px;">Guru BK,</p>
                    <p style="margin: 0;">………………………</p>
                    <p style="margin: 0; font-size: 12px;">NIP.</p>
                </div>
                <div style="text-align: center; width: 45%;">
                    <p style="margin-bottom: 60px;">Pembina Kesiswaan,</p>
                    <p style="margin: 0;">………………………………</p>
                    <p style="margin: 0; font-size: 12px;">NIP.</p>
                </div>
            </div>
        </div>
    `;
}

function printSurat() {
    const suratHtml = document.getElementById('suratContent').innerHTML;
    if (!suratHtml || !suratHtml.trim()) {
        Swal.fire({
            icon: 'warning',
            title: 'Tidak ada surat',
            text: 'Surat belum dibuat. Silakan simpan data barang sitaan terlebih dahulu.'
        });
        return;
    }

    const printWindow = window.open('', '_blank');
    printWindow.document.write(`
        <!DOCTYPE html>
        <html>
        <head>
            <title>Surat Pernyataan Pengambilan Barang Sitaan</title>
            <style>
                body { font-family: 'Arial', sans-serif; margin: 20px; line-height: 1.6; }
                table { border-collapse: collapse; }
            </style>
        </head>
        <body>
            ${suratHtml}
        </body>
        </html>
    `);
    printWindow.document.close();
    printWindow.print();
}

// Close modal when clicking outside
window.onclick = function(event) {
    const fotoModal = document.getElementById('fotoModal');
    const suratModal = document.getElementById('suratModal');
    if (event.target === fotoModal) {
        fotoModal.style.display = 'none';
    }
    if (event.target === suratModal) {
        suratModal.style.display = 'none';
    }
}
