// ========================================
// KAMTIB SMANSA - Authentication Module
// ========================================


// Mock student credentials for siswa login
const STUDENT_CREDENTIALS = [
    { nis: '001', password: 'Siswa001', name: 'Ahmad Ridho', role: 'Siswa', class: 'X-A' },
    { nis: '002', password: 'Siswa002', name: 'Budi Santoso', role: 'Siswa', class: 'X-B' },
    { nis: '003', password: 'Siswa003', name: 'Siswa Demo', role: 'Siswa', class: 'XI-A' }
];

function normalizeSupabaseTableName(name) {
    if (!name) return 'DATA';
    const raw = String(name).trim();
    const key = raw.toLowerCase();
    const safeMap = {
        data_siswa: 'DATA_SISWA',
        'data siswa': 'DATA_SISWA',
        violations: 'DATA_PELANGGARAN',
        pelanggaran: 'DATA_PELANGGARAN',
        logs: 'DATA_PELANGGARAN',
        log: 'DATA_PELANGGARAN',
        data_pelanggaran: 'DATA_PELANGGARAN',
        'data pelanggaran': 'DATA_PELANGGARAN',
        barang_sitaan: 'DATA_BARANG_SITAAN',
        'barang sitaan': 'DATA_BARANG_SITAAN',
        data_barang_sitaan: 'DATA_BARANG_SITAAN',
        'data barang sitaan': 'DATA_BARANG_SITAAN',
        wali_kelas: 'DATA_WALI_KELAS',
        data_wali_kelas: 'DATA_WALI_KELAS',
        'data wali kelas': 'DATA_WALI_KELAS',
        teachers: 'DATA_GURU_WALI',
        guru_wali: 'DATA_GURU_WALI',
        data_guru_wali: 'DATA_GURU_WALI',
        'data guru wali': 'DATA_GURU_WALI',
        pembina: 'DATA_PEMBINA',
        data_pembina: 'DATA_PEMBINA',
        petugas: 'DATA_PETUGAS',
        data_petugas: 'DATA_PETUGAS'
    };
    if (safeMap[key]) return safeMap[key];
    if (safeMap[raw]) return safeMap[raw];
    const sanitized = raw.replace(/\s+/g, '_').replace(/[^a-zA-Z0-9_]/g, '_').replace(/_+/g, '_');
    return sanitized ? sanitized.toUpperCase() : 'DATA';
}

function getFirstStringValue(source, keys) {
    if (!source || typeof source !== 'object') return '';

    const normalizedMap = Object.keys(source).reduce((map, sourceKey) => {
        if (source[sourceKey] === undefined || source[sourceKey] === null) return map;
        map[sourceKey.toLowerCase()] = source[sourceKey];
        return map;
    }, {});

    for (const key of keys) {
        const exactValue = source[key];
        if (exactValue !== undefined && exactValue !== null) {
            const text = String(exactValue).trim();
            if (text) return text;
        }

        const lowerKey = String(key).trim().toLowerCase();
        if (normalizedMap.hasOwnProperty(lowerKey)) {
            const text = String(normalizedMap[lowerKey]).trim();
            if (text) return text;
        }
    }

    // Last-resort fuzzy match for common credential fields
    for (const sourceKey of Object.keys(normalizedMap)) {
        if (/\b(kode|code|password|pass|pin)\b/.test(sourceKey)) {
            const text = String(normalizedMap[sourceKey]).trim();
            if (text) return text;
        }
    }

    return '';
}

function normalizeRoleValue(value) {
    return String(value || '').trim().toLowerCase();
}

function normalizeTextValue(value) {
    return String(value || '').trim().toLowerCase();
}

function isGuruWaliRole(role) {
    const normalized = normalizeRoleValue(role);
    return normalized.includes('guru wali') || normalized.includes('guruwali') || normalized.includes('guru-wali') || normalized.includes('guru_wali') || normalized.includes('guruwali');
}

function isWaliKelasRole(role) {
    const normalized = normalizeRoleValue(role);
    return normalized.includes('wali kelas') || normalized.includes('walikelas') || normalized.includes('admin kelas') || normalized.includes('wali_kelas') || normalized.includes('walikelas');
}

function hasWaliAccessRole(role) {
    return isGuruWaliRole(role) || isWaliKelasRole(role);
}

function getUserClassList(user) {
    const rawClasses = [];
    if (Array.isArray(user && user.classList)) {
        user.classList.forEach(item => {
            if (item) rawClasses.push(String(item).trim());
        });
    }
    if (user && user.class) {
        rawClasses.push(String(user.class).trim());
    }
    return rawClasses.filter(Boolean);
}

function getUserStudentNames(user) {
    if (!user) return [];
    const names = [];
    if (Array.isArray(user.studentNames)) {
        user.studentNames.forEach(item => {
            if (item) names.push(String(item).trim());
        });
    }
    if (user.students && Array.isArray(user.students)) {
        user.students.forEach(item => {
            const studentName = item && (item.name || item.nama || item.nama_siswa || item.namaSiswa);
            if (studentName) names.push(String(studentName).trim());
        });
    }
    return names.filter(Boolean);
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

function matchesVisibleLog(log, user) {
    if (!user) return false;

    const userName = normalizeGuardianIdentifier(user.name || user.guardianName || '');
    const logWaliKelas = normalizeGuardianIdentifier(
        log.wali_kelas || log.waliKelas || log['wali kelas'] || ''
    );

    if (isWaliKelasRole(user.role)) {
        if (userName && logWaliKelas && userName === logWaliKelas) return true;
        const classes = getUserClassList(user);
        if (!classes.length) return false;
        const logClass = log.class || log.kelas || log['kelas'] || log.tingkat || log.grade || '';
        return classes.some(cls => classMatches(cls, logClass));
    }

    if (isGuruWaliRole(user.role)) {
        const logStudentName = normalizeTextValue(
            log.student_name || log.student || log.nama_siswa || log.nama || log['nama siswa'] || log['nama_siswa'] || ''
        );
        const logGuruName = normalizeTextValue(
            log.guru_wali || log.guruWali || log['guru wali'] || log['guru_wali'] || log.guru || log.wali || ''
        );
        const userName = normalizeTextValue(user.name || user.guardianName || '');
        const studentNames = getUserStudentNames(user).map(name => normalizeTextValue(name));
        const classes = getUserClassList(user).map(cls => normalizeClassValue(cls));
        const logClass = log.class || log.kelas || log['kelas'] || log.tingkat || log.grade || '';

        const nameMatches = Boolean(userName && logGuruName && userName === logGuruName)
            || studentNames.some(name => name && logStudentName && name === logStudentName)
            || (userName && logStudentName && userName === logStudentName);

        if (nameMatches) return true;
        return classes.some(cls => classMatches(cls, logClass));
    }

    return false;
}

function normalizeGuardianIdentifier(value) {
    return String(value || '')
        .trim()
        .toLowerCase()
        .replace(/[\s\.\,\-\_\/]+/g, ' ')
        .replace(/[^a-z0-9 ]+/g, '')
        .replace(/\s+/g, ' ')
        .trim();
}

function getGuardianDisplayUsername(found, fallbackRole) {
    if (found && found.username) {
        return String(found.username).trim();
    }
    if (found && found.name) {
        return String(found.name).trim();
    }

    const role = String(found && found.role ? found.role : fallbackRole || '').trim().toLowerCase();
    if (role.includes('guru wali') || role.includes('guruwali') || role.includes('guru-wali') || role.includes('guru_wali')) {
        return 'guru wali';
    }
    if (role.includes('wali kelas') || role.includes('walikelas') || role.includes('admin kelas') || role.includes('wali_kelas')) {
        return 'wali kelas';
    }
    return 'wali kelas';
}

function isGenericGuardianIdentifier(identifier) {
    const normalized = normalizeGuardianIdentifier(identifier);
    return ['guru wali', 'guruwali', 'guru-wali'].includes(normalized)
        || ['wali kelas', 'walikelas', 'wali'].includes(normalized);
}

function seedLocalGuardianCacheFromConfig() {
    if (typeof window === 'undefined' || typeof localStorage === 'undefined') return;
    const config = window.MONGODB_CONFIG || {};
    const fallback = config.initialGuardianData || window.INITIAL_GUARDIANS || {};
    if (config.apiUrl && String(config.apiUrl).trim()) return;

    try {
        if (Array.isArray(fallback.waliKelas) && fallback.waliKelas.length && !localStorage.getItem('kamtib_wali_kelas')) {
            localStorage.setItem('kamtib_wali_kelas', JSON.stringify(fallback.waliKelas));
        }
        if (Array.isArray(fallback.guruWali) && fallback.guruWali.length && !localStorage.getItem('kamtib_teachers')) {
            localStorage.setItem('kamtib_teachers', JSON.stringify(fallback.guruWali));
        }
    } catch (e) {
        console.warn('[Auth] Failed to seed guardian cache from config:', e && e.message ? e.message : e);
    }
}

function normalizeApiResponseArray(response) {
    if (Array.isArray(response)) return response;
    if (response && Array.isArray(response.data)) return response.data;
    return [];
}

function getGuardianNameFromItem(item) {
    return getFirstStringValue(item, [
        'nama_wali_kelas',
        'nama',
        'name',
        'full_name',
        'fullName',
        'GURU_WALI',
        'guru_wali',
        'guruWali',
        'wali_kelas',
        'waliKelas',
        'nama_wali',
        'nama_guru_wali',
        'wali',
        'username'
    ]);
}

function getGuardianClassFromItem(item) {
    const classValue = getFirstStringValue(item, ['kelas_wali', 'kelas_wali_kelas', 'KELAS', 'kelas', 'class', 'grade']);
    return classValue ? [classValue] : [];
}

function getGuardianStudentNamesFromItem(item) {
    if (!item || typeof item !== 'object') return [];
    if (Array.isArray(item.siswa)) {
        return item.siswa.map(student => getFirstStringValue(student, ['nama_siswa', 'namaSiswa', 'nama', 'name'])).filter(Boolean);
    }
    return [];
}

function getGuardianUsernameField(item) {
    if (!item || typeof item !== 'object') return '';
    return String(
        item.username || item.user || item.userId || item.user_id || item.guardian_username || item.guardianUsername || item.guru_wali || item.guruWali || item.wali_kelas || item.waliKelas || item.nama || item.name || ''
    ).trim();
}

function getGuardianCodeFromItem(item) {
    const code = getFirstStringValue(item, [
        'kode_wali',
        'kode_guru',
        'kode',
        'code',
        'kode_login',
        'login_code',
        'kode_unik',
        'unique_code',
        'password',
        'pass',
        'pin',
        'nip',
        'nip_guru',
        'nip_wali',
        'nip_wali_kelas',
        'nik',
        'karyawan_id',
        'pegawai_id',
        'user_id',
        'userId'
    ]);
    return code;
}

function normalizeGuardianLoginItem(item, roleFallback) {
    const codeValue = getGuardianCodeFromItem(item);
    const nameValue = getGuardianNameFromItem(item);
    const usernameValue = getGuardianUsernameField(item) || nameValue || roleFallback;
    const classList = getGuardianClassFromItem(item);
    const studentNames = getGuardianStudentNamesFromItem(item);

    return {
        code: codeValue,
        password: codeValue,
        username: usernameValue,
        name: nameValue || usernameValue || roleFallback,
        role: String(item?.role || roleFallback || '').trim() || roleFallback,
        classList,
        studentNames,
        students: studentNames.map((studentName, index) => ({
            name: studentName,
            class: classList[index] || ''
        }))
    };
}

function isLogInSameClass(log, user) {
    return matchesVisibleLog(log, user);
}

// Account override storage helpers
function getAccountOverrides() {
    try {
        const raw = localStorage.getItem('kamtib_user_overrides') || '[]';
        const overrides = JSON.parse(raw);
        return Array.isArray(overrides) ? overrides : [];
    } catch (e) {
        return [];
    }
}

function saveAccountOverrides(overrides) {
    try {
        localStorage.setItem('kamtib_user_overrides', JSON.stringify(Array.isArray(overrides) ? overrides : []));
    } catch (e) {
        console.warn('Failed to save account overrides:', e);
    }
}

function findOverrideByIdentifier(identifier) {
    if (!identifier) return null;
    const normalized = String(identifier).trim().toLowerCase();
    return getAccountOverrides().find(item => {
        const username = String(item.username || '').trim().toLowerCase();
        const id = String(item.id || '').trim().toLowerCase();
        const guardianCode = String(item.guardianCode || '').trim().toLowerCase();
        const aliases = Array.isArray(item.aliases) ? item.aliases.map(alias => String(alias || '').trim().toLowerCase()) : [];
        return normalized === username
            || normalized === id
            || (guardianCode && normalized === guardianCode)
            || aliases.some(alias => alias === normalized);
    }) || null;
}

function isActiveOverrideLoginIdentifier(override, identifier) {
    if (!override || !identifier) return false;
    const normalized = String(identifier).trim().toLowerCase();
    const username = String(override.username || '').trim().toLowerCase();
    const guardianCode = String(override.guardianCode || '').trim().toLowerCase();
    return normalized === username || (guardianCode && normalized === guardianCode);
}

function findOverrideByUsername(username) {
    return findOverrideByIdentifier(username);
}

function findOverrideById(id) {
    if (!id) return null;
    const normalized = String(id).trim().toLowerCase();
    return getAccountOverrides().find(item => String(item.id || '').trim().toLowerCase() === normalized) || null;
}

function saveAccountOverride(account) {
    if (!account || !account.id) return null;
    const normalizedId = String(account.id).trim().toLowerCase();
    const existing = getAccountOverrides().find(item => String(item.id || '').trim().toLowerCase() === normalizedId) || null;
    const overrides = getAccountOverrides().filter(item => String(item.id || '').trim().toLowerCase() !== normalizedId);

    const normalizedUsername = String(account.username || '').trim();
    const normalizedGuardianCode = String(account.guardianCode || account.id || '').trim();
    const previousUsername = existing ? String(existing.username || '').trim() : '';
    const previousGuardianCode = existing ? String(existing.guardianCode || '').trim() : '';
    const preservedAliases = Array.isArray(existing?.aliases) ? existing.aliases.slice() : [];
    const aliasSet = new Set(
        preservedAliases
            .map(alias => String(alias || '').trim())
            .filter(alias => alias)
    );

    if (previousUsername && previousUsername !== normalizedUsername) {
        aliasSet.add(previousUsername);
    }
    if (previousGuardianCode && previousGuardianCode !== normalizedGuardianCode) {
        aliasSet.add(previousGuardianCode);
    }
    if (normalizedUsername) {
        aliasSet.add(normalizedUsername);
    }
    if (normalizedGuardianCode) {
        aliasSet.add(normalizedGuardianCode);
    }

    const saved = {
        id: String(account.id).trim(),
        username: normalizedUsername,
        password: String(account.password || '').trim(),
        name: String(account.name || '').trim(),
        role: String(account.role || '').trim(),
        guardianCode: normalizedGuardianCode,
        aliases: Array.from(aliasSet),
        classList: Array.isArray(account.classList) ? account.classList : [],
        studentNames: Array.isArray(account.studentNames) ? account.studentNames : [],
        students: Array.isArray(account.students) ? account.students : [],
        updatedAt: new Date().toISOString()
    };
    overrides.push(saved);
    saveAccountOverrides(overrides);
    return saved;
}

// Find account by its `username` property (case-insensitive)
function findAccountByUsername(input) {
    if (!input) return null;
    const name = String(input).trim().toLowerCase();
    return Object.values(DEMO_ACCOUNTS).find(acc => {
        return acc && acc.username && String(acc.username).trim().toLowerCase() === name;
    }) || null;
}

function isDemoStudentCache(items) {
    if (!Array.isArray(items) || !items.length) return false;
    const demoNames = ['ahmad ridho', 'budi santoso', 'siswa demo'];
    const demoNis = ['001', '002', '003'];
    return items.every(item => {
        const name = String(item && (item.name || item.nama || item.full_name || '')).trim().toLowerCase();
        const nis = String(item && (item.nis || item.NIS || item.nis_siswa || '')).trim();
        return demoNames.includes(name) || demoNis.includes(nis);
    });
}

async function readLocalCacheArray(key, dbFnName) {
    if (typeof DBStorage !== 'undefined') {
        try {
            if (typeof DBStorage[dbFnName] === 'function') {
                const value = await DBStorage[dbFnName]();
                if (Array.isArray(value) && !(key === 'kamtib_students' && isDemoStudentCache(value))) return value;
            }
            if (typeof DBStorage.getData === 'function') {
                const value = await DBStorage.getData(key);
                if (Array.isArray(value) && !(key === 'kamtib_students' && isDemoStudentCache(value))) return value;
            }
        } catch (e) {
            // ignore and continue to localStorage
        }
    }

    if (typeof localStorage !== 'undefined') {
        try {
            const raw = localStorage.getItem(key);
            if (raw) {
                const parsed = JSON.parse(raw);
                if (Array.isArray(parsed) && !(key === 'kamtib_students' && isDemoStudentCache(parsed))) return parsed;
            }
        } catch (e) {
            // ignore malformed cache
        }
    }

    return [];
}

async function readSupabaseTableArray(tableNames) {
    const client = (typeof window !== 'undefined' && window.supabaseClient) || (typeof supabaseClient !== 'undefined' ? supabaseClient : null);
    if (!client || typeof client.from !== 'function') return [];

    const canonicalAliasMap = {
        data_siswa: ['data_siswa', 'Data_siswa', 'DATA_SISWA', 'data siswa', 'students', 'siswa'],
        data_wali_kelas: ['data_wali_kelas', 'Data_wali_kelas', 'DATA_WALI_KELAS', 'data wali kelas', 'wali_kelas'],
        data_guru_wali: ['data_guru_wali', 'Data_guru_wali', 'DATA_GURU_WALI', 'data guru wali', 'guru_wali', 'guruwali'],
        data_pelanggaran: ['data_pelanggaran', 'Data_pelanggaran', 'DATA_PELANGGARAN', 'data pelanggaran', 'pelanggaran'],
        data_barang_sitaan: ['data_barang_sitaan', 'Data_barang_sitaan', 'DATA_BARANG_SITAAN', 'data barang sitaan', 'barang_sitaan']
    };

    const tables = Array.isArray(tableNames) ? tableNames : [tableNames];
    const orderedTables = [];

    for (const table of tables) {
        if (!table) continue;
        const raw = String(table).trim();
        if (!raw) continue;
        const normalized = normalizeSupabaseTableName(raw);
        const aliases = canonicalAliasMap[normalized] || canonicalAliasMap[raw.toLowerCase()] || [normalized || raw];
        aliases.forEach(alias => {
            if (alias && !orderedTables.includes(alias)) orderedTables.push(alias);
        });
    }

    const uniqueTables = [...new Set(orderedTables.map(v => String(v).trim()).filter(Boolean))];
    for (const table of uniqueTables) {
        try {
            const canonical = normalizeSupabaseTableName(table);
            const columnsByTable = {
                DATA_SISWA: 'NIS,Nama,Kelas,guru_wali,wali_kelas,id',
                DATA_WALI_KELAS: 'nama_wali_kelas,nama,username,kelas_wali,kelas,password,kode',
                DATA_GURU_WALI: 'GURU_WALI,nama,name,kelas,password,kode',
                DATA_PELANGGARAN: 'id,tanggal,nama,kelas,pelanggaran,poin,guru_wali,wali_kelas,status,petugas,catatan',
                DATA_BARANG_SITAAN: 'id,tanggal,nama,kelas,barang_sitaan,wali_kelas,guru_wali,status,petugas,catatan_internal,catatan_eksternal,batas'
            };
            const columns = columnsByTable[canonical] || '*';
            const query = client.from(table).select(columns);
            const result = query && typeof query.range === 'function' ? await query.range(0, 499) : await query;
            const { data, error } = result || {};
            if (!error && Array.isArray(data) && data.length) {
                const canonical = normalizeSupabaseTableName(table);
                if (canonical === 'DATA_SISWA') return data.map(normalizeSupabaseStudentRow);
                if (canonical === 'DATA_WALI_KELAS' || canonical === 'DATA_GURU_WALI') return data.map(normalizeSupabaseGuardianRow);
                return data;
            }
        } catch (e) {
            // keep trying other candidates
        }
    }

    return [];
}

async function getCachedStudentData() {
    const supabaseStudents = await readSupabaseTableArray(['data_siswa', 'students', 'siswa']);
    if (Array.isArray(supabaseStudents) && supabaseStudents.length) return supabaseStudents;

    const students = await readLocalCacheArray('kamtib_students', 'getStudents');
    return Array.isArray(students) ? students : [];
}

async function getCachedGuardians() {
    const guardians = [];

    const pushItems = (items, roleFallback) => {
        if (!Array.isArray(items)) return;
        items.forEach(item => {
            const codeValue = getGuardianCodeFromItem(item);
            const nameValue = getGuardianNameFromItem(item);
            const usernameValue = getGuardianUsernameField(item) || nameValue || roleFallback;
            const classList = getGuardianClassFromItem(item);
            const studentNames = getGuardianStudentNamesFromItem(item);
            let itemRole = roleFallback;
            const rawRole = getFirstStringValue(item, ['role', 'jenis', 'type', 'tipe', 'status']);
            const rawRoleLower = String(rawRole).toLowerCase();
            if (rawRoleLower.includes('guru wali') || rawRoleLower.includes('guruwali') || rawRoleLower.includes('guru-wali')) {
                itemRole = 'Guru Wali';
            } else if (rawRoleLower.includes('wali kelas') || rawRoleLower.includes('walikelas') || rawRoleLower.includes('admin kelas') || rawRoleLower.includes('wali')) {
                itemRole = 'Wali Kelas';
            }
            guardians.push({
                code: codeValue,
                password: codeValue,
                username: usernameValue,
                name: nameValue || usernameValue || roleFallback,
                role: itemRole,
                classList,
                studentNames,
                students: studentNames.map((studentName, index) => ({ name: studentName, class: classList[index] || '' }))
            });
        });
    };

    const supabaseTeachers = await readSupabaseTableArray(['data_guru_wali', 'guru_wali', 'teachers', 'guruwali']);
    pushItems(supabaseTeachers, 'Guru Wali');

    const supabaseWaliKelas = await readSupabaseTableArray(['data_wali_kelas', 'wali_kelas', 'wali_kelas_data', 'admin_wali_kelas']);
    pushItems(supabaseWaliKelas, 'Wali Kelas');

    const teachers = await readLocalCacheArray('kamtib_teachers', 'getTeachers');
    pushItems(teachers, 'Guru Wali');

    const waliKelas = await readLocalCacheArray('kamtib_wali_kelas', 'getAdminWaliKelas');
    pushItems(waliKelas, 'Wali Kelas');

    const genericGuardians = await readLocalCacheArray('kamtib_guardians', 'getData');
    pushItems(genericGuardians, 'Wali Kelas');

    const overrides = await readLocalCacheArray('kamtib_user_overrides', 'getUserOverrides');
    overrides.forEach(item => {
        guardians.push({
            code: item.guardianCode || item.id || item.username,
            password: item.password || item.guardianCode || item.id || item.username,
            username: item.username || item.name || item.id || 'wali kelas',
            name: item.name || item.username || item.id || 'Wali Kelas',
            role: item.role || 'Wali Kelas',
            classList: Array.isArray(item.classList) ? item.classList : [],
            studentNames: Array.isArray(item.studentNames) ? item.studentNames : [],
            students: Array.isArray(item.students) ? item.students : []
        });
    });

    // Fallback static guardian data from config if no cached guardians exist.
    if (guardians.length === 0 && typeof window !== 'undefined' && window.MONGODB_CONFIG) {
        const config = window.MONGODB_CONFIG;
        const fallback = config.initialGuardianData || {};
        if (Array.isArray(fallback.waliKelas) && fallback.waliKelas.length) {
            pushItems(fallback.waliKelas, 'Wali Kelas');
        }
        if (Array.isArray(fallback.guruWali) && fallback.guruWali.length) {
            pushItems(fallback.guruWali, 'Guru Wali');
        }
    }

    // Always query remote guardian endpoints if API is available.
    // This makes guardian login work like student login: fetch current data and match locally.
    if (typeof MongoDBAPI !== 'undefined') {
        try {
            const [remoteWaliKelasResp, remoteGuruWaliResp] = await Promise.all([
                typeof MongoDBAPI.getAdminWaliKelas === 'function' ? MongoDBAPI.getAdminWaliKelas() : [],
                typeof MongoDBAPI.getGuruWali === 'function' ? MongoDBAPI.getGuruWali() : []
            ]);
            const remoteWaliKelas = normalizeApiResponseArray(remoteWaliKelasResp);
            const remoteGuruWali = normalizeApiResponseArray(remoteGuruWaliResp);
            pushItems(remoteWaliKelas, 'Wali Kelas');
            pushItems(remoteGuruWali, 'Guru Wali');
        } catch (error) {
            console.warn('Failed to fetch remote guardian cache:', error && error.message ? error.message : error);
        }
    }

    return guardians;
}

// ========================================
// LOGIN HANDLER
// ========================================

async function findGuardianByCode(identifier, code) {
    if (!identifier || !code) return null;

    const normalizedIdentifier = normalizeGuardianIdentifier(identifier);
    const normalizedCode = normalizeGuardianIdentifier(code);
    const isGenericGuruWaliIdentifier = ['guru wali', 'guruwali', 'guru-wali'].includes(normalizedIdentifier);
    const isGenericWaliKelasIdentifier = ['wali kelas', 'walikelas', 'wali'].includes(normalizedIdentifier);

    const guardians = [];

    const cachedGuardians = await getCachedGuardians();
    if (cachedGuardians.length) {
        guardians.push(...cachedGuardians);
    }

    // Local fallback: DBStorage or localStorage
    try {
        if (typeof DBStorage !== 'undefined') {
            // Try DBStorage.getData('guardians') where legacy guardians may be stored
            if (typeof DBStorage.getData === 'function') {
                const stored = await DBStorage.getData('guardians');
                if (Array.isArray(stored) && stored.length) {
                    stored.forEach(item => {
                        const codeValue = getFirstStringValue(item, ['code', 'kode', 'password', 'pass', 'pin']);
                        const nameValue = getFirstStringValue(item, ['wali_kelas', 'waliKelas', 'guru_wali', 'guruWali', 'nama', 'name']);
                        const kelas = getFirstStringValue(item, ['kelas', 'class']);
                        const studentName = getFirstStringValue(item, ['nama_siswa', 'namaSiswa']);
                        const roleValue = String(item.role || item.jenis || item.type || item.tipe || '').trim().toLowerCase();
                        const inferredRole = roleValue.includes('wali kelas') ? 'Wali Kelas' : roleValue.includes('guru wali') ? 'Guru Wali' : (nameValue && String(nameValue).toLowerCase().includes('wali') ? 'Wali Kelas' : 'Guru Wali');
                        guardians.push({
                            code: codeValue,
                            password: codeValue,
                            username: item.username || item.user || codeValue,
                            name: nameValue || item.username || codeValue,
                            role: inferredRole,
                            classList: kelas ? [kelas] : [],
                            studentNames: studentName ? [studentName] : [],
                            students: studentName || kelas ? [{ name: studentName, class: kelas }] : []
                        });
                    });
                }
            }

            // Also include user overrides if present
            if (typeof DBStorage.getUserOverrides === 'function') {
                const overrides = await DBStorage.getUserOverrides().catch(() => []);
                if (Array.isArray(overrides) && overrides.length) {
                    overrides.forEach(item => {
                        guardians.push({
                            code: item.guardianCode || item.id || item.username,
                            password: item.password || item.guardianCode || item.id || item.username,
                            username: item.username || item.name || item.id,
                            name: item.name || item.username || item.id,
                            role: item.role || 'Wali Kelas',
                            classList: item.classList || [],
                            studentNames: item.studentNames || [],
                            students: item.students || []
                        });
                    });
                }
            }
        }
    } catch (err) {
        console.warn('Guardian local fallback failed:', err && err.message ? err.message : err);
    }

    // Also try plain localStorage keys as a last resort
    try {
        if (typeof localStorage !== 'undefined') {
            const rawOverrides = localStorage.getItem('kamtib_user_overrides');
            if (rawOverrides) {
                const parsed = JSON.parse(rawOverrides);
                if (Array.isArray(parsed) && parsed.length) {
                    parsed.forEach(item => {
                        guardians.push({
                            code: item.guardianCode || item.id || item.username,
                            password: item.password || item.guardianCode || item.id || item.username,
                            username: item.username || item.name || item.id,
                            name: item.name || item.username || item.id,
                            role: item.role || 'Wali Kelas',
                            classList: item.classList || [],
                            studentNames: item.studentNames || [],
                            students: item.students || []
                        });
                    });
                }
            }
        }
    } catch (err) {
        console.warn('Guardian localStorage fallback failed:', err && err.message ? err.message : err);
    }

    // At this point, guardian data should already be loaded via getCachedGuardians().
    // This makes guardian login work like student login: load all available accounts and match locally.

    // If no guardians found yet, try deriving from students cache (teachers and wali may be embedded per-student)
    try {
        if (guardians.length === 0) {
            const students = await loadStudentsFromDataSource();
            if (Array.isArray(students) && students.length) {
                const seenGuru = new Set();
                const seenWali = new Set();

                students.forEach(s => {
                    const guruName = getFirstStringValue(s, ['guru_wali', 'guruWali', 'guru', 'wali']);
                    const waliName = getFirstStringValue(s, ['wali_kelas', 'waliKelas', 'wali', 'homeroom']);
                    const studentName = getFirstStringValue(s, ['name', 'nama', 'nama_siswa', 'namaSiswa']);
                    const kelas = getFirstStringValue(s, ['kelas', 'class', 'grade']);

                    if (guruName) {
                        const key = normalizeGuardianIdentifier(guruName);
                        if (!seenGuru.has(key)) {
                            seenGuru.add(key);
                            guardians.push({
                                code: key,
                                password: key,
                                username: 'guru wali',
                                name: guruName,
                                role: 'Guru Wali',
                                classList: kelas ? [kelas] : [],
                                studentNames: studentName ? [studentName] : [],
                                students: studentName ? [{ name: studentName, class: kelas }] : []
                            });
                        } else {
                            // append student to existing guardian entry
                            const existing = guardians.find(g => normalizeGuardianIdentifier(g.name || g.username || g.code) === key);
                            if (existing) {
                                if (studentName && !existing.studentNames.includes(studentName)) existing.studentNames.push(studentName);
                                if (studentName && !existing.students.some(st => (st.name || '') === studentName)) existing.students.push({ name: studentName, class: kelas });
                                if (kelas && !existing.classList.includes(kelas)) existing.classList.push(kelas);
                            }
                        }
                    }

                    if (waliName) {
                        const key = normalizeGuardianIdentifier(waliName);
                        if (!seenWali.has(key)) {
                            seenWali.add(key);
                            guardians.push({
                                code: key,
                                password: key,
                                username: 'wali kelas',
                                name: waliName,
                                role: 'Wali Kelas',
                                classList: kelas ? [kelas] : [],
                                studentNames: studentName ? [studentName] : [],
                                students: studentName ? [{ name: studentName, class: kelas }] : []
                            });
                        } else {
                            const existing = guardians.find(g => normalizeGuardianIdentifier(g.name || g.username || g.code) === key);
                            if (existing) {
                                if (studentName && !existing.studentNames.includes(studentName)) existing.studentNames.push(studentName);
                                if (studentName && !existing.students.some(st => (st.name || '') === studentName)) existing.students.push({ name: studentName, class: kelas });
                                if (kelas && !existing.classList.includes(kelas)) existing.classList.push(kelas);
                            }
                        }
                    }
                });
            }
        }
    } catch (e) {
        console.warn('Deriving guardians from students failed:', e && e.message ? e.message : e);
    }

    const scoredGuardians = guardians.map(g => {
        const codeMatches = Boolean(g.code && normalizeGuardianIdentifier(g.code) === normalizedCode)
            || Boolean(g.password && normalizeGuardianIdentifier(g.password) === normalizedCode);
        const usernameMatches = Boolean(g.username && normalizeGuardianIdentifier(g.username) === normalizedIdentifier);
        const nameMatches = Boolean(g.name && normalizeGuardianIdentifier(g.name) === normalizedIdentifier);
        const roleLower = String(g.role || '').toLowerCase();
        const genericGuruWaliMatches = isGenericGuruWaliIdentifier && roleLower.includes('guru wali');
        const genericWaliKelasMatches = isGenericWaliKelasIdentifier && (roleLower.includes('wali kelas') || roleLower.includes('admin kelas') || roleLower.includes('walikelas'));
        const qualifies = codeMatches && (usernameMatches || nameMatches || genericGuruWaliMatches || genericWaliKelasMatches);

        return {
            item: g,
            qualifies,
            codeMatches
        };
    });

    const found = scoredGuardians.filter(entry => entry.qualifies).sort((a, b) => (b.codeMatches ? 1 : 0) - (a.codeMatches ? 1 : 0))[0];

    if (found && found.item) {
        const item = found.item;
        const role = String(item.role || 'Wali Kelas').trim();
        const username = String(item.username || item.name || item.code || '').trim() ||
            (role.toLowerCase().includes('guru wali') ? 'guru wali' : 'wali kelas');

        return {
            code: item.code,
            password: item.password || item.code,
            username,
            name: item.name || item.username || item.code,
            role: role || 'Wali Kelas',
            classList: Array.isArray(item.classList) ? item.classList : [],
            studentNames: Array.isArray(item.studentNames) ? item.studentNames : [],
            students: Array.isArray(item.students) ? item.students : []
        };
    }

    return null;
}

function getStudentNisField(student) {
    if (!student || typeof student !== 'object') return '';
    return getFirstStringValue(student, ['nis', 'NIS', 'nis_siswa', 'student_id', 'id', 'uid', 'uid_siswa']);
}

function getStudentPasswordField(student) {
    if (!student || typeof student !== 'object') return '';
    return getFirstStringValue(student, ['password', 'passwd', 'pass', 'kode', 'KODE', 'kode_unik', 'unique_code', 'login_code', 'auth_code']);
}

function getStudentKodeField(student) {
    if (!student || typeof student !== 'object') return '';
    return getFirstStringValue(student, ['kode', 'KODE', 'kode_unik', 'unique_code', 'login_code']);
}

function getStudentNameField(student) {
    if (!student || typeof student !== 'object') return '';
    return getFirstStringValue(student, ['name', 'nama', 'Nama', 'nama_siswa', 'Nama Siswa', 'nama siswa']);
}

function normalizeSupabaseStudentRow(row) {
    if (!row || typeof row !== 'object') return row;
    const normalized = { ...row };

    if (normalized.name === undefined && normalized.nama !== undefined) normalized.name = normalized.nama;
    if (normalized.nama === undefined && normalized.name !== undefined) normalized.nama = normalized.name;
    if (normalized.class === undefined && normalized.kelas !== undefined) normalized.class = normalized.kelas;
    if (normalized.kelas === undefined && normalized.class !== undefined) normalized.kelas = normalized.class;
    if (normalized.nis === undefined && normalized.NIS !== undefined) normalized.nis = normalized.NIS;
    if (normalized.password === undefined && normalized.pass !== undefined) normalized.password = normalized.pass;
    if (normalized.password === undefined && normalized.kode !== undefined) normalized.password = normalized.kode;

    return normalized;
}

function normalizeSupabaseGuardianRow(row) {
    if (!row || typeof row !== 'object') return row;
    const normalized = { ...row };

    if (normalized.name === undefined && normalized.nama !== undefined) normalized.name = normalized.nama;
    if (normalized.name === undefined && normalized.nama_wali_kelas !== undefined) normalized.name = normalized.nama_wali_kelas;
    if (normalized.name === undefined && normalized.GURU_WALI !== undefined) normalized.name = normalized.GURU_WALI;
    if (normalized.class === undefined && normalized.kelas !== undefined) normalized.class = normalized.kelas;
    if (normalized.class === undefined && normalized.kelas_wali !== undefined) normalized.class = normalized.kelas_wali;
    if (normalized.class === undefined && normalized.KELAS !== undefined) normalized.class = normalized.KELAS;
    if (normalized.password === undefined && normalized.kode !== undefined) normalized.password = normalized.kode;
    if (normalized.password === undefined && normalized.kode_wali !== undefined) normalized.password = normalized.kode_wali;

    return normalized;
}

function getDemoStudentSeed() {
    return [
        { nis: '001', password: 'Siswa001', name: 'Ahmad Ridho', role: 'Siswa', class: 'X-A', kelas: 'X-A' },
        { nis: '002', password: 'Siswa002', name: 'Budi Santoso', role: 'Siswa', class: 'X-B', kelas: 'X-B' },
        { nis: '003', password: 'Siswa003', name: 'Siswa Demo', role: 'Siswa', class: 'XI-A', kelas: 'XI-A' },
        { nis: '1001', password: '1001', name: 'Dewi', role: 'Siswa', class: 'XI-A', kelas: 'XI-A' }
    ];
}

function findStudentCredentialOffline(nis, password) {
    if (!nis || !password) return null;
    const normalizedNis = String(nis).trim();
    const normalizedPassword = String(password).trim();
    return STUDENT_CREDENTIALS.find(s => String(s.nis).trim() === normalizedNis && String(s.password).trim() === normalizedPassword) || null;
}

async function loadStudentsFromDataSource() {
    const supabaseStudents = await readSupabaseTableArray(['data_siswa', 'students', 'siswa']);
    if (Array.isArray(supabaseStudents) && supabaseStudents.length) return supabaseStudents;

    try {
        if (typeof DBStorage !== 'undefined') {
            if (typeof DBStorage.getStudents === 'function') {
                const localStudents = await DBStorage.getStudents();
                if (Array.isArray(localStudents) && localStudents.length) return localStudents;
            }

            if (typeof DBStorage.getData === 'function') {
                const alt = await DBStorage.getData('students');
                if (Array.isArray(alt) && alt.length) return alt;
            }
        }
    } catch (e) {
        console.warn('loadStudentsFromDataSource: DBStorage fallback failed:', e && e.message ? e.message : e);
    }

    try {
        if (typeof localStorage !== 'undefined') {
            const raw = localStorage.getItem('kamtib_students');
            if (raw) {
                const parsed = JSON.parse(raw);
                if (Array.isArray(parsed) && parsed.length && !isDemoStudentCache(parsed)) return parsed;
            }
        }
    } catch (e) {
        console.warn('loadStudentsFromDataSource: localStorage fallback failed:', e && e.message ? e.message : e);
    }

    console.warn('loadStudentsFromDataSource: no real student data available from Supabase, DBStorage, or local cache.');
    return [];
}

function findStudentCredentialInList(students, identifier, password) {
    if (!Array.isArray(students) || !identifier || !password) return null;
    const normalizedIdentifier = String(identifier).trim();
    const normalizedIdentifierNoZero = normalizedIdentifier.replace(/^0+/, '');
    const normalizedPassword = String(password).trim();
    const normalizedPasswordLower = normalizedPassword.toLowerCase();

    // The stored password is the only valid credential once an account has one.
    const found = students.find(student => {
        const studentNis = String(getStudentNisField(student) || '').trim();
        const studentNisNoZero = studentNis.replace(/^0+/, '');
        const studentKode = String(getStudentKodeField(student) || '').trim();
        const studentPassword = String(getStudentPasswordField(student) || '').trim();
        const studentName = String(getStudentNameField(student) || '').trim();

        // Identifier matches if equals nis, nis without leading zeros, kode, or name (case-insensitive for name)
        const idMatches = (studentNis && (studentNis === normalizedIdentifier || studentNisNoZero === normalizedIdentifierNoZero))
            || (studentKode && studentKode === normalizedIdentifier)
            || (studentName && studentName.toLowerCase() === normalizedIdentifier.toLowerCase());

        if (!idMatches) return false;

        // Do not fall back to NIS or kode: changing the password must invalidate the old credential.
        const passMatchesStored = studentPassword && ((studentPassword === normalizedPassword) || (studentPassword.toLowerCase() === normalizedPasswordLower));

        return Boolean(passMatchesStored);
    }) || null;

    try {
        console.debug('Student login lookup', { queryNIS: normalizedIdentifier, matches: !!found });
    } catch (e) { /* ignore console failures */ }

    return found;
}

async function findStudentCredential(nis, password) {
    if (!nis || !password) return null;

    const mongoApi = (typeof window !== 'undefined' && window.MongoDBAPI) || (typeof MongoDBAPI !== 'undefined' ? MongoDBAPI : null);

    const cachedStudents = await getCachedStudentData();
    if (cachedStudents.length) {
        const student = findStudentCredentialInList(cachedStudents, nis, password);
        if (student) {
            return {
                nis: getStudentNisField(student),
                name: getStudentNameField(student),
                role: 'Siswa',
                class: getFirstStringValue(student, ['class', 'kelas', 'Kelas', 'kelas_siswa'])
            };
        }
    }

    const students = await loadStudentsFromDataSource();
    if (Array.isArray(students) && students.length) {
        const student = findStudentCredentialInList(students, nis, password);
        if (student) {
            return {
                nis: getStudentNisField(student),
                name: getStudentNameField(student),
                role: 'Siswa',
                class: getFirstStringValue(student, ['class', 'kelas', 'Kelas', 'kelas_siswa'])
            };
        }
    }

    const fallback = findStudentCredentialOffline(nis, password);
    if (fallback) return fallback;

    return null;
}

if (typeof window !== 'undefined' && typeof localStorage !== 'undefined') {
    seedLocalGuardianCacheFromConfig();
}

if (document.getElementById('loginForm')) {
    const loginForm = document.getElementById('loginForm');
    const usernameInput = document.getElementById('username');
    const passwordInput = document.getElementById('password');
    const submitButton = loginForm?.querySelector('button[type="submit"]');

    function showLoginLoading(message = 'Mohon tunggu sebentar...') {
        const overlay = document.getElementById('loginLoadingOverlay');
        const loadingText = document.getElementById('loginLoadingText');

        if (loadingText) {
            loadingText.textContent = message;
        }

        if (overlay) {
            overlay.classList.add('active');
            overlay.setAttribute('aria-hidden', 'false');
        }

        if (submitButton) {
            submitButton.disabled = true;
        }
    }

    function hideLoginLoading() {
        const overlay = document.getElementById('loginLoadingOverlay');

        if (overlay) {
            overlay.classList.remove('active');
            overlay.setAttribute('aria-hidden', 'true');
        }

        if (submitButton) {
            submitButton.disabled = false;
        }
    }

    loginForm.addEventListener('submit', async function(e) {
        e.preventDefault();

        const identifier = usernameInput ? usernameInput.value.trim() : '';
        const password = passwordInput ? passwordInput.value.trim() : '';

        if (!identifier || !password) {
            Swal.fire('Error', 'Username dan password harus diisi', 'error');
            return;
        }

        showLoginLoading();

        const override = findOverrideByIdentifier(identifier);
        if (override) {
            if (!isActiveOverrideLoginIdentifier(override, identifier)) {
                hideLoginLoading();
                Swal.fire('Error', 'Username atau password salah', 'error');
                return;
            }
            if (override.password === password) {
                const userData = {
                    username: override.username || identifier,
                    guardianCode: override.guardianCode || override.id || identifier,
                    name: override.name || override.username || identifier,
                    role: override.role || 'Admin kelas',
                    classList: override.classList || [],
                    studentNames: override.studentNames || [],
                    students: override.students || [],
                    loginTime: new Date().toISOString()
                };
                localStorage.setItem('kamtib_user', JSON.stringify(userData));
                hideLoginLoading();
                Swal.fire({
                    icon: 'success',
                    title: 'Login Berhasil',
                    text: 'Selamat datang ' + userData.name,
                    timer: 600,
                    showConfirmButton: false
                }).then(() => {
                    redirectAfterLogin(userData.role);
                });
                return;
            }
            hideLoginLoading();
            Swal.fire('Error', 'Username atau password salah', 'error');
            return;
        }

        const account = findAccountByUsername(identifier);
        if (account && account.password === password) {
            const userData = {
                username: account.username,
                name: account.name,
                role: account.role,
                class: account.class || '',
                classList: Array.isArray(account.classList)
                    ? account.classList
                    : account.class ? [String(account.class).trim()] : [],
                studentNames: Array.isArray(account.studentNames) ? account.studentNames : [],
                students: Array.isArray(account.students) ? account.students : [],
                loginTime: new Date().toISOString()
            };
            localStorage.setItem('kamtib_user', JSON.stringify(userData));
            hideLoginLoading();
            Swal.fire({
                icon: 'success',
                title: 'Login Berhasil',
                text: 'Selamat datang ' + account.name,
                timer: 600,
                showConfirmButton: false
            }).then(() => {
                redirectAfterLogin(account.role);
            });
            return;
        }

        if (account && !isGenericGuardianIdentifier(identifier)) {
            hideLoginLoading();
            Swal.fire('Error', 'Username atau password salah', 'error');
            return;
        }

        const guardian = await findGuardianByCode(identifier, password);
        if (guardian) {
            const guardianOverride = findOverrideByIdentifier(guardian.code || guardian.username || guardian.name);
            if (guardianOverride) {
                if (guardianOverride.password !== password) {
                    Swal.fire('Error', 'Username atau password salah', 'error');
                    return;
                }
                const userData = {
                    username: guardianOverride.username || guardianOverride.id || String(guardian.username || guardian.code || guardian.name || identifier).trim(),
                    guardianCode: guardianOverride.guardianCode || guardian.code || guardianOverride.id || String(guardian.code || '').trim(),
                    name: guardianOverride.name || guardian.name || guardianOverride.username || String(guardian.username || guardian.code || guardian.name || identifier).trim(),
                    role: guardianOverride.role || guardian.role || 'Admin kelas',
                    classList: guardianOverride.classList || guardian.classList || [],
                    studentNames: guardianOverride.studentNames || guardian.studentNames || [],
                    students: guardianOverride.students || guardian.students || [],
                    loginTime: new Date().toISOString()
                };
                localStorage.setItem('kamtib_user', JSON.stringify(userData));
                hideLoginLoading();
                Swal.fire({
                    icon: 'success',
                    title: 'Login Berhasil',
                    text: 'Selamat datang ' + userData.name,
                    timer: 600,
                    showConfirmButton: false
                }).then(() => {
                    redirectAfterLogin(userData.role);
                });
                return;
            }

            const role = String(guardian.role || 'Admin kelas').trim();
            const username = isGuruWaliRole(role) ? 'guru wali' : 'wali kelas';
            const userData = {
                username: username,
                guardianCode: guardian.code,
                name: guardian.name,
                role: role,
                studentNames: guardian.studentNames || [],
                classList: guardian.classList || [],
                students: guardian.students || [],
                loginTime: new Date().toISOString()
            };
            localStorage.setItem('kamtib_user', JSON.stringify(userData));
            hideLoginLoading();
            Swal.fire({
                icon: 'success',
                title: 'Login Berhasil',
                text: 'Selamat datang ' + guardian.name,
                timer: 600,
                showConfirmButton: false
            }).then(() => {
                redirectAfterLogin(role);
            });
            return;
        }

        const student = await findStudentCredential(identifier, password);
        if (student) {
            const userData = {
                username: student.nis,
                nis: student.nis,
                name: student.name,
                role: student.role,
                class: student.class || '',
                loginTime: new Date().toISOString()
            };
            localStorage.setItem('kamtib_user', JSON.stringify(userData));
            setTimeout(() => {
                hideLoginLoading();
                Swal.fire({
                    icon: 'success',
                    title: 'Login Berhasil',
                    text: 'Selamat datang ' + student.name,
                    timer: 1200,
                    showConfirmButton: false
                }).then(() => {
                    redirectAfterLogin(student.role);
                });
            }, 700);
            return;
        }

        hideLoginLoading();
        Swal.fire('Error', 'Username atau password salah', 'error');
    });
}

// ========================================
// CHECK LOGIN STATUS
// ========================================

function redirectAfterLogin(role) {
    if (isGuruWaliRole(role)) {
        window.location.href = 'wali.html';
        return;
    }
    if (isWaliKelasRole(role)) {
        window.location.href = 'dashboard.html';
        return;
    }
    const normalized = String(role || '').toLowerCase();
    if (normalized === 'siswa') {
        window.location.href = 'siswa.html';
        return;
    }
    window.location.href = 'dashboard.html';
}

function checkLogin() {
    const user = localStorage.getItem('kamtib_user');
    
    if (!user) {
        if (!window.location.href.includes('login.html')) {
            window.location.href = 'login.html';
        }
        return null;
    }
    
    try {
        return JSON.parse(user);
    } catch(e) {
        localStorage.removeItem('kamtib_user');
        window.location.href = 'login.html';
        return null;
    }
}

function ensureRoleAccess(allowedRoles = []) {
    const user = checkLogin();
    if (!user) return null;

    const normalizedRole = String(user.role || '').toLowerCase();
    const matches = allowedRoles.some(role => normalizedRole.includes(String(role || '').toLowerCase()));
    if (!matches) {
        window.location.href = 'dashboard.html';
        return null;
    }
    return user;
}

// ========================================
// GET CURRENT USER
// ========================================

function getCurrentUser() {
    return JSON.parse(localStorage.getItem('kamtib_user') || '{}');
}

function getCurrentUserOverride() {
    const user = getCurrentUser();
    if (!user) return null;
    return findOverrideByIdentifier(user.username || user.guardianCode || user.id || '') || null;
}

function hasPasswordChangeAccess() {
    const user = getCurrentUser();
    if (!user || !user.role) return false;
    const role = String(user.role || '').toLowerCase();
    return role.includes('admin') || role.includes('wali kelas') || role.includes('guru wali');
}

function openProfileMenu() {
    const existing = document.getElementById('profileMenuOverlay');
    if (existing) {
        existing.remove();
        return;
    }

    const container = document.createElement('div');
    container.id = 'profileMenuOverlay';
    container.className = 'profile-menu-overlay';

    const box = document.createElement('div');
    box.className = 'profile-menu-box';

    const header = document.createElement('div');
    header.className = 'profile-menu-header';

    const avatar = document.createElement('div');
    avatar.className = 'profile-menu-avatar';
    avatar.textContent = (getCurrentUser().name || 'P').charAt(0).toUpperCase();
    header.appendChild(avatar);

    const headerText = document.createElement('div');
    headerText.className = 'profile-menu-header-text';

    const title = document.createElement('div');
    title.className = 'profile-menu-title';
    title.textContent = getCurrentUser().name || 'Pengguna';
    headerText.appendChild(title);

    const subtitle = document.createElement('div');
    subtitle.className = 'profile-menu-subtitle';
    subtitle.textContent = getCurrentUser().role || 'Pengguna Akses';
    headerText.appendChild(subtitle);

    header.appendChild(headerText);
    box.appendChild(header);

    const description = document.createElement('div');
    description.className = 'profile-menu-description';
    description.textContent = 'Pastikan informasi akun Anda tetap up-to-date dan aman.';
    box.appendChild(description);

    if (hasPasswordChangeAccess()) {
        const changeButton = document.createElement('button');
        changeButton.type = 'button';
        changeButton.className = 'profile-menu-action profile-menu-change';
        changeButton.textContent = 'Ubah Username / Password';
        changeButton.addEventListener('click', function() {
            openChangePasswordDialog();
            container.remove();
        });
        box.appendChild(changeButton);
    }

    const logoutButton = document.createElement('button');
    logoutButton.type = 'button';
    logoutButton.className = 'profile-menu-action profile-menu-logout';
    logoutButton.textContent = 'Logout';
    logoutButton.addEventListener('click', function() {
        container.remove();
        logout();
    });
    box.appendChild(logoutButton);

    container.appendChild(box);
    container.addEventListener('click', function(e) {
        if (e.target === container) {
            container.remove();
        }
    });
    document.body.appendChild(container);
}

function openChangePasswordDialog() {
    const user = getCurrentUser();
    if (!user || !hasPasswordChangeAccess()) {
        Swal.fire('Akses ditolak', 'Fitur ini hanya untuk akun Petugas, Wali Kelas, Guru Wali, dan Pembina.', 'error');
        return;
    }

    Swal.fire({
        title: 'Ubah Username / Password',
        html: `
            <input id="swal-current-password" type="password" class="swal2-input" placeholder="Password Saat Ini">
            <input id="swal-new-username" class="swal2-input" placeholder="Username Baru" value="${escapeHtml(user.username || '')}">
            <input id="swal-new-password" type="password" class="swal2-input" placeholder="Password Baru">
            <input id="swal-confirm-password" type="password" class="swal2-input" placeholder="Konfirmasi Password Baru">
        `,
        focusConfirm: false,
        showCancelButton: true,
        confirmButtonText: 'Simpan',
        cancelButtonText: 'Batal',
        preConfirm: () => {
            const currentPassword = document.getElementById('swal-current-password')?.value || '';
            const newUsername = document.getElementById('swal-new-username')?.value.trim() || '';
            const newPassword = document.getElementById('swal-new-password')?.value || '';
            const confirmPassword = document.getElementById('swal-confirm-password')?.value || '';

            if (!currentPassword || !newUsername || !newPassword || !confirmPassword) {
                Swal.showValidationMessage('Semua kolom harus diisi');
                return false;
            }
            if (newPassword !== confirmPassword) {
                Swal.showValidationMessage('Password baru dan konfirmasi tidak cocok');
                return false;
            }
            if (newUsername.length < 3) {
                Swal.showValidationMessage('Username harus minimal 3 karakter');
                return false;
            }
            if (newPassword.length < 4) {
                Swal.showValidationMessage('Password harus minimal 4 karakter');
                return false;
            }
            return { currentPassword, newUsername, newPassword };
        }
    }).then(async (result) => {
        if (!result.isConfirmed || !result.value) return;

        const { currentPassword, newUsername, newPassword } = result.value;
        const currentUser = getCurrentUser();
        const username = String(currentUser.username || '').trim();
        const currentIdentifier = username || String(currentUser.guardianCode || currentUser.id || '').trim();

        const override = findOverrideByIdentifier(currentIdentifier);
        const storedPassword = override ? String(override.password || '') : '';
        let validPassword = false;

        if (storedPassword) {
            validPassword = storedPassword === currentPassword;
        } else if (username && (username.toLowerCase() === 'pembina' || username.toLowerCase() === 'kamtib smansaraja')) {
            const demoAccount = findAccountByUsername(username);
            validPassword = demoAccount && demoAccount.password === currentPassword;
        } else if (currentUser.guardianCode && currentPassword === String(currentUser.guardianCode || '').trim()) {
            validPassword = true;
        } else if (currentUser.role && hasWaliAccessRole(currentUser.role)) {
            const currentIdentifier = String(currentUser.guardianCode || currentUser.username || currentUser.id || currentUser.name || '').trim();
            if (currentIdentifier) {
                const guardian = await findGuardianByCode(currentIdentifier, currentPassword);
                validPassword = !!guardian;
            }
        }

        if (!validPassword) {
            Swal.fire('Gagal', 'Password saat ini salah.', 'error');
            return;
        }

        const updatedAccount = {
            id: currentUser.guardianCode || currentUser.username || currentUser.name || Date.now().toString(),
            username: newUsername,
            password: newPassword,
            name: currentUser.name || newUsername,
            role: currentUser.role || 'Admin kelas',
            guardianCode: currentUser.guardianCode || currentUser.username || '' ,
            classList: currentUser.classList || [],
            studentNames: currentUser.studentNames || [],
            students: currentUser.students || []
        };

        saveAccountOverride(updatedAccount);

        if (typeof DBStorage !== 'undefined' && typeof DBStorage.setUserOverrides === 'function') {
            const existingOverrides = await DBStorage.getUserOverrides().catch(() => []);
            const filtered = Array.isArray(existingOverrides) ? existingOverrides.filter(item => String(item.id || '').trim().toLowerCase() !== String(updatedAccount.id || '').trim().toLowerCase()) : [];
            filtered.push(updatedAccount);
            await DBStorage.setUserOverrides(filtered).catch(err => {
                console.warn('Failed to sync user overrides to Supabase:', err && err.message ? err.message : err);
            });
        }

        const userData = {
            username: updatedAccount.username,
            guardianCode: updatedAccount.guardianCode,
            name: updatedAccount.name,
            role: updatedAccount.role,
            classList: updatedAccount.classList,
            studentNames: updatedAccount.studentNames,
            students: updatedAccount.students,
            loginTime: new Date().toISOString()
        };
        localStorage.setItem('kamtib_user', JSON.stringify(userData));
        updateProfileInfo();

        Swal.fire('Berhasil', 'Username dan password berhasil diperbarui.', 'success');
    });
}

function escapeHtml(text) {
    return String(text || '').replace(/[&<>"]+/g, function(match) {
        return {
            '&': '&amp;',
            '<': '&lt;',
            '>': '&gt;',
            '"': '&quot;'
        }[match];
    });
}

// ========================================
// LOGOUT
// ========================================

function logout() {
    Swal.fire({
        title: 'Logout',
        text: 'Anda yakin ingin logout?',
        icon: 'warning',
        showCancelButton: true,
        confirmButtonColor: '#3b82f6',
        cancelButtonColor: '#6b7280',
        confirmButtonText: 'Ya, Logout',
        cancelButtonText: 'Batal'
    }).then((result) => {
        if (result.isConfirmed) {
            localStorage.removeItem('kamtib_user');
            window.location.href = 'login.html';
        }
    });
}

// ========================================
// UPDATE PROFILE INFO ON PAGE
// ========================================

function updateProfileInfo() {
    const user = getCurrentUser();
    
    if (!user || !user.username) return;
    
    const initial = user.name.charAt(0).toUpperCase();
    const profileName = document.getElementById('profileName');
    const profileRole = document.getElementById('profileRole');
    const avatarInitial = document.getElementById('avatarInitial');
    const officerName = document.getElementById('officerName');
    
    if (avatarInitial) avatarInitial.textContent = initial;
    if (profileName) profileName.textContent = user.name;
    if (profileRole) profileRole.textContent = user.role;
    if (officerName) officerName.textContent = user.name;
}

function applyRoleTheme() {
    try {
        const user = getCurrentUser();
        const role = user && user.role ? String(user.role).toLowerCase() : '';
        const root = typeof document !== 'undefined' && document && document.documentElement ? document.documentElement : null;
        if (!root || typeof root.style === 'undefined') return;

        const rootStyle = root.style;
        const isGuruWali = role.includes('guru wali') && !role.includes('wali kelas');

        if (isGuruWali) {
            rootStyle.setProperty('--primary-navy', '#0f1d3d');
            rootStyle.setProperty('--primary-dark', '#061829');
            rootStyle.setProperty('--primary-blue', '#1e3a5f');
            rootStyle.setProperty('--accent-light', '#2436fb');
            rootStyle.setProperty('--danger', '#3b82f6');
            root.setAttribute('data-role', 'guru-wali');
        } else {
            root.removeAttribute('data-role');
        }
    } catch (e) {
        // fail silently in non-browser environments
    }
}

// ========================================
// HIDE GURU WALI NAVIGATION ITEMS
// ========================================
function hideGuruWaliNavigation() {
    try {
        const user = getCurrentUser();
        if (!user) return;

        const role = String(user.role || '').trim().toLowerCase();
        const isGuruWali = role.includes('guru wali') && !role.includes('wali kelas');
        if (!isGuruWali) return;

        const currentPath = String(window.location.href || '').toLowerCase();
        const pageTitle = String(document.title || '').toLowerCase();
        const isGuruWaliPage = currentPath.includes('wali.html') || pageTitle.includes('guru wali');
        const isExportPage = currentPath.includes('export.html') || currentPath.includes('/export') || pageTitle.includes('export') || pageTitle.includes('ekspor');

        if (!isGuruWaliPage && !isExportPage) {
            return;
        }

        document.querySelectorAll('.sidebar-nav-item').forEach(function(item) {
            const link = item.querySelector('.sidebar-nav-link');
            if (!link) return;

            const href = String(link.getAttribute('href') || '').toLowerCase();
            const text = String(link.textContent || '').toLowerCase();
            const isLogout = text.includes('logout') || href === '#';
            const isExport = href.includes('export.html') || text.includes('export');
            const isPelanggaranPage = href.includes('wali.html') || text.trim() === 'pelanggaran' || text.trim() === 'anak wali';
            const isOldPelanggaranPlaceholder = href.includes('barangsitaan.html') || text.includes('pendataan barang sitaan') || text.includes('barang sitaan') || link.id === 'exportSidebarPelanggaranLink';

            if (isLogout || isExport || isPelanggaranPage || isOldPelanggaranPlaceholder) {
                if (isOldPelanggaranPlaceholder) {
                    link.href = 'wali.html';
                    link.textContent = ' Pelanggaran';
                    link.insertAdjacentHTML('afterbegin', '<span class="sidebar-nav-icon"><i class="fas fa-user-graduate"></i></span>');
                }
                item.style.display = '';
                return;
            }

            item.style.display = 'none';
        });
    } catch (e) {
        // silent
    }
}

// ========================================
// BRANDING FOR PETUGAS KAMTIB ACCOUNT
// When logged in as the demo petugas account (username: kamtib smansaraja)
// update navigation logos and titles across pages to KAMTIB branding.
// ========================================
function applyPetugasBranding() {
    try {
        const user = getCurrentUser();
        if (!user || !user.username) return;
        const uname = String(user.username).trim().toLowerCase();
        if (uname !== 'kamtib smansaraja') return;

        // Update sidebar/logo images
        const logoSelectors = ['.sidebar-logo img', 'img.site-logo', '.logo img'];
        logoSelectors.forEach(sel => {
            document.querySelectorAll(sel).forEach(img => {
                try {
                    img.src = '/Aset/logo/LOGO KAMTIB 78.webp';
                    img.alt = 'Logo KAMTIB';
                } catch (e) { /* ignore */ }
            });
        });

        // Update site title and subtitle if present
        const titleEl = document.querySelector('.sidebar-title');
        const subtitleEl = document.querySelector('.sidebar-subtitle');
        if (titleEl) titleEl.textContent = 'SIKAP SMANSA';
        if (subtitleEl) subtitleEl.textContent = 'KAMTIB SMANSARAJA';

        // Also update any other visible header text matching known IDs
        const altTitle = document.getElementById('appTitle');
        const altSubtitle = document.getElementById('appSubtitle');
        if (altTitle) altTitle.textContent = 'SIKAP SMANSA';
        if (altSubtitle) altSubtitle.textContent = 'KAMTIB SMANSARAJA';
    } catch (e) {
        // fail silently
    }
}

// ========================================
// MOBILE MENU
// ========================================

function setupMobileMenu() {
    const hamburger = document.getElementById('hamburger');
    const sidebar = document.getElementById('sidebar');
    
    if (!hamburger || !sidebar) return;
    
    // Prevent duplicate event listeners
    if (hamburger.dataset.mobileMenuSetup === 'true') return;
    hamburger.dataset.mobileMenuSetup = 'true';
    
    hamburger.addEventListener('click', function(e) {
        e.stopPropagation();
        hamburger.classList.toggle('active');
        sidebar.classList.toggle('show');
    });

    // Close mobile menu when switching back to desktop width
    function handleResize() {
        if (window.innerWidth > 768) {
            hamburger.classList.remove('active');
            sidebar.classList.remove('show');
        }
    }

    window.addEventListener('resize', handleResize);
    handleResize();

    const navLinks = sidebar.querySelectorAll('.sidebar-nav-link');
    navLinks.forEach(link => {
        link.addEventListener('click', function() {
            if (window.innerWidth <= 768) {
                hamburger.classList.remove('active');
                sidebar.classList.remove('show');
            }
        });
    });
    
    // Close menu when clicking outside
    document.addEventListener('click', function(e) {
        if (!sidebar.contains(e.target) && !hamburger.contains(e.target)) {
            if (sidebar.classList.contains('show')) {
                hamburger.classList.remove('active');
                sidebar.classList.remove('show');
            }
        }
    });
}

// ========================================
// UTILITY FUNCTIONS
// ========================================

function toggleProfile() {
    if (!hasPasswordChangeAccess()) {
        return;
    }
    openProfileMenu();
}

function downloadPDF() {
    if (window.location.href.includes('riwayat.html')) {
        if (typeof window.exportToPDF === 'function') {
            window.exportToPDF();
            return;
        }
    }
    window.location.href = 'riwayat.html?export=pdf';
}

// ========================================
// INITIALIZE
// ========================================

if (typeof document !== 'undefined') {
    applyRoleTheme();
}

if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
    document.addEventListener('DOMContentLoaded', function() {
        if (!window.location.href.includes('login.html')) {
            checkLogin();
        }
        
        updateProfileInfo();
        applyRoleTheme();
        setupMobileMenu();
        hideGuruWaliNavigation();
        applyPetugasBranding();
        updateCurrentTime();
    });
}

function updateCurrentTime() {
    const timeElement = document.getElementById('currentTime');
    if (!timeElement) return;
    
    function update() {
        const now = new Date();
        const hours   = String(now.getHours()).padStart(2, '0');
        const minutes = String(now.getMinutes()).padStart(2, '0');
        const seconds = String(now.getSeconds()).padStart(2, '0');
        timeElement.textContent = `${hours}:${minutes}:${seconds}`;
    }
    
    update();
    setInterval(update, 1000);
}

// ========================================
// STORAGE INITIALIZER
// ========================================

// Initialize the Supabase-backed DBStorage adapter when available.
// otherwise continue and rely on existing localStorage defaults.
async function initializeDBStorage() {
    if (typeof DBStorage !== 'undefined' && typeof DBStorage.init === 'function') {
        try {
            await DBStorage.init();
            console.log('Supabase DBStorage initialized');
        } catch (err) {
            console.warn('DBStorage.init failed:', err && err.message ? err.message : err);
        }
    } else {
        console.warn('DBStorage.init tidak tersedia; menggunakan data localStorage jika ada.');
    }

    window.KAMTIB_DB_READY = true;
    try { window.dispatchEvent(new Event('kamtib:db-ready')); } catch (e) { /* ignore */ }
}

// Call immediately in case DOM is already loaded
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initializeDBStorage);
} else {
    initializeDBStorage();
}
