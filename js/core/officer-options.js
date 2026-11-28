const PEMBINA_OFFICER_NAMES = [];
const PETUGAS_OFFICER_NAMES = [];

function normalizeOfficerName(name) {
    return String(name || '').trim().replace(/\s+/g, ' ');
}

function parseCsvLine(line) {
    const cells = [];
    let current = '';
    let inQuotes = false;

    for (let i = 0; i < line.length; i += 1) {
        const char = line[i];
        if (char === '"') {
            if (inQuotes && line[i + 1] === '"') {
                current += '"';
                i += 1;
            } else {
                inQuotes = !inQuotes;
            }
        } else if (char === ',' && !inQuotes) {
            cells.push(current);
            current = '';
        } else {
            current += char;
        }
    }

    cells.push(current);
    return cells;
}

function parseOfficerDataFromSpreadsheet(csvText) {
    const result = { petugas: [], waliKelas: [], pembina: [] };
    if (!csvText) return result;

    const normalizedText = String(csvText).replace(/\r/g, '');
    const rows = [];
    let currentRow = [];
    let currentCell = '';
    let inQuotes = false;

    for (let i = 0; i < normalizedText.length; i += 1) {
        const char = normalizedText[i];
        if (char === '"') {
            if (inQuotes && normalizedText[i + 1] === '"') {
                currentCell += '"';
                i += 1;
            } else {
                inQuotes = !inQuotes;
            }
        } else if (char === ',' && !inQuotes) {
            currentRow.push(currentCell);
            currentCell = '';
        } else if (char === '\n' && !inQuotes) {
            currentRow.push(currentCell);
            if (currentRow.some(cell => String(cell).trim())) {
                rows.push(currentRow);
            }
            currentRow = [];
            currentCell = '';
        } else {
            currentCell += char;
        }
    }

    if (currentCell.length || currentRow.length) {
        currentRow.push(currentCell);
        if (currentRow.some(cell => String(cell).trim())) {
            rows.push(currentRow);
        }
    }

    if (!rows.length) return result;

    const header = rows[0].map(cell => String(cell).trim().toLowerCase());
    const pembinaHeaderIndex = header.findIndex(col => /pembina/.test(col));
    const waliKelasHeaderIndex = header.findIndex(col => /wali/.test(col));
    const petugasHeaderIndex = header.findIndex(col => /(petugas|kamtib)/.test(col));

    if (pembinaHeaderIndex >= 0 || waliKelasHeaderIndex >= 0 || petugasHeaderIndex >= 0) {
        rows.slice(1).forEach(row => {
            const pembinaName = pembinaHeaderIndex >= 0 ? normalizeOfficerName(row[pembinaHeaderIndex] || '') : '';
            const waliName = waliKelasHeaderIndex >= 0 ? normalizeOfficerName(row[waliKelasHeaderIndex] || '') : '';
            const petugasName = petugasHeaderIndex >= 0 ? normalizeOfficerName(row[petugasHeaderIndex] || '') : '';

            if (pembinaName) result.pembina.push(pembinaName);
            if (waliName) result.waliKelas.push(waliName);
            if (petugasName) result.petugas.push(petugasName);
        });
    } else {
        const nameIndex = header.findIndex(col => ['nama', 'name', 'nama lengkap', 'petugas', 'nama lengkap petugas'].includes(col));
        const typeIndex = header.findIndex(col => ['jenis', 'type', 'kategori', 'role', 'jabatan'].includes(col));

        const isLikelyNoteValue = (value) => {
            const normalized = String(value || '').trim().toLowerCase();
            return normalized === '' || normalized === 'aktif' || normalized === 'active' || normalized === 'nonaktif' || normalized === 'inactive' || normalized === 'ok' || normalized === 'done' || normalized === 'pending' || normalized.length <= 3;
        };

        rows.slice(1).forEach(row => {
            const typeCell = typeIndex >= 0 ? row[typeIndex] : (row[0] || '');
            const type = normalizeOfficerName(typeCell || '').toLowerCase();

            let name = '';
            if (nameIndex >= 0 && row[nameIndex]) {
                const nameParts = [];
                for (let i = nameIndex; i < row.length; i += 1) {
                    const value = row[i];
                    if (i === row.length - 1 && isLikelyNoteValue(value)) {
                        continue;
                    }
                    if (String(value || '').trim()) {
                        nameParts.push(String(value).trim());
                    }
                }
                name = normalizeOfficerName(nameParts.join(', '));
            } else if (row.length > 1) {
                name = normalizeOfficerName(row.slice(1).join(', '));
            }

            if (!name) return;

            if (type.includes('pembina') || type.includes('pembina kesiswaan')) {
                result.pembina.push(name);
            } else if (type.includes('wali') || type.includes('wali kelas')) {
                result.waliKelas.push(name);
            } else if (type.includes('petugas') || type.includes('kamtib')) {
                result.petugas.push(name);
            }
        });
    }

    return {
        petugas: Array.from(new Set(result.petugas.filter(Boolean))),
        waliKelas: Array.from(new Set(result.waliKelas.filter(Boolean))),
        pembina: Array.from(new Set(result.pembina.filter(Boolean)))
    };
}

function isPembinaUser(user) {
    const username = String(user && user.username ? user.username : '').trim().toLowerCase();
    const userName = String(user && user.name ? user.name : '').trim().toLowerCase();
    const role = String(user && user.role ? user.role : '').trim().toLowerCase();
    return username === 'pembina' || userName.includes('pembina') || role.includes('pembina');
}

function isGuruBkUser(user) {
    const role = String(user && user.role ? user.role : '').trim().toLowerCase();
    return role.includes('guru bk') || role.includes('gurubk');
}

function isPetugasUser(user) {
    const username = String(user && user.username ? user.username : '').trim().toLowerCase();
    const userName = String(user && user.name ? user.name : '').trim().toLowerCase();
    const role = String(user && user.role ? user.role : '').trim().toLowerCase();
    return username === 'kamtib smansaraja' || username === 'kamtib' || userName.includes('petugas') || userName.includes('kamtib') || role.includes('kamtib');
}

function isWaliKelasUser(user) {
    const username = String(user && user.username ? user.username : '').trim().toLowerCase();
    const userName = String(user && user.name ? user.name : '').trim().toLowerCase();
    const role = String(user && user.role ? user.role : '').trim().toLowerCase();
    return username === 'wali kelas' || userName.includes('wali kelas') || role.includes('wali kelas') || role.includes('admin kelas') || role.includes('walikelas');
}

function getOfficerLists(user, officerData = null) {
    const data = officerData || {};
    const pembinaNames = (data.pembina && data.pembina.length ? data.pembina : PEMBINA_OFFICER_NAMES);
    const petugasNames = (data.petugas && data.petugas.length ? data.petugas : PETUGAS_OFFICER_NAMES);
    const waliKelasNames = (data.waliKelas && data.waliKelas.length ? data.waliKelas : []);
    const guruBkNames = Array.isArray(data.guruBk) ? data.guruBk : [];

    return {
        pembina: [...pembinaNames],
        petugas: [...petugasNames],
        waliKelas: [...waliKelasNames],
        guruBk: [...guruBkNames]
    };
}

async function loadGuruBkRowsFromSupabase() {
    if (typeof readSupabaseTableArray === 'function') {
        try {
            const rows = await readSupabaseTableArray(['DATA_GURUBK', 'guru_bk', 'gurubk']);
            if (Array.isArray(rows) && rows.length) return rows;
        } catch (error) {
            console.warn('[OfficerOptions] Guru BK table lookup failed:', error && error.message ? error.message : error);
        }
    }

    const client = (typeof window !== 'undefined' && window.supabaseClient) || null;
    if (!client || typeof client.from !== 'function') return [];

    try {
        const query = client.from('DATA_GURUBK').select('nama_gurubk,nama,name,username').limit(500);
        const result = await query;
        return !result.error && Array.isArray(result.data) ? result.data : [];
    } catch (error) {
        console.warn('[OfficerOptions] Guru BK table lookup failed:', error && error.message ? error.message : error);
        return [];
    }
}

function getGuruBkOfficerNames(rows) {
    return Array.from(new Set((Array.isArray(rows) ? rows : [])
        .map(item => normalizeOfficerName(item.nama_gurubk || item.namaGuruBk || item.nama || item.name))
        .filter(Boolean)));
}

async function loadOfficerNames() {
    const supabaseUrl = typeof window !== 'undefined' ? window.SUPABASE_URL : '';
    const supabaseKey = typeof window !== 'undefined' ? (window.SUPABASE_ANON_KEY || window.SUPABASE_PUBLISHABLE_KEY) : '';
    let supabaseGuruBkNames = [];
    if (supabaseUrl && supabaseKey && typeof fetch === 'function') {
        try {
            const [petugasResponse, pembinaResponse, guruBkResponse] = await Promise.all([
                fetch(`${supabaseUrl}/rest/v1/DATA_PETUGAS?select=petugas,role&limit=500`, { headers: { apikey: supabaseKey } }),
                fetch(`${supabaseUrl}/rest/v1/DATA%20PEMBINA?select=nama_pembina,role&limit=500`, { headers: { apikey: supabaseKey } }),
                fetch(`${supabaseUrl}/rest/v1/DATA_GURUBK?select=id,nama_gurubk&limit=500`, { headers: { apikey: supabaseKey } })
            ]);
            const petugasRows = petugasResponse.ok ? await petugasResponse.json() : [];
            const pembinaRows = pembinaResponse.ok ? await pembinaResponse.json() : [];
            let guruBkRows = guruBkResponse.ok ? await guruBkResponse.json() : [];
            if (!guruBkRows.length) guruBkRows = await loadGuruBkRowsFromSupabase();
            const petugas = petugasRows.map(item => normalizeOfficerName(item.petugas || item.nama_petugas || item.nama || item.name)).filter(Boolean);
            const pembina = pembinaRows.map(item => normalizeOfficerName(item.nama_pembina || item.pembina || item.nama || item.name)).filter(Boolean);
            const guruBk = getGuruBkOfficerNames(guruBkRows);
            supabaseGuruBkNames = guruBk;
            if (petugas.length || pembina.length || guruBk.length) {
                return {
                    petugas: Array.from(new Set(petugas)),
                    pembina: Array.from(new Set(pembina)),
                    waliKelas: [],
                    guruBk: Array.from(new Set(guruBk))
                };
            }
        } catch (error) {
            console.warn('[OfficerOptions] Supabase staff lookup failed:', error && error.message ? error.message : error);
        }
    }

    if (!supabaseGuruBkNames.length) {
        supabaseGuruBkNames = getGuruBkOfficerNames(await loadGuruBkRowsFromSupabase());
    }

    return { petugas: [...PETUGAS_OFFICER_NAMES], pembina: [...PEMBINA_OFFICER_NAMES], waliKelas: [], guruBk: supabaseGuruBkNames };
}

async function loadOfficerNamesFromSpreadsheet() {
    const sheets = [
        { role: 'pembina', gid: '0' },
        { role: 'waliKelas', gid: '1235063864' },
        { role: 'petugas', gid: '209172189' }
    ];
    const aggregated = { petugas: [], pembina: [], waliKelas: [], guruBk: [] };

    for (const sheet of sheets) {
        const spreadsheetUrl = `https://docs.google.com/spreadsheets/d/e/2PACX-1vRm927Fzcj7Vxb4lFY0RB2cAPVuDE3Joz6XsN055yrvJY2ZRNygBvPCH5F_-ZL0E4_w0J997yYvvBip/pub?gid=${sheet.gid}&single=true&output=csv`;
        try {
            const response = await fetch(spreadsheetUrl, { cache: 'no-store' });
            if (!response.ok) throw new Error('Spreadsheet fetch failed for gid=' + sheet.gid);
            const csvText = await response.text();
            const parsed = parseOfficerDataFromSpreadsheet(csvText);
            if (Array.isArray(parsed.pembina)) aggregated.pembina.push(...parsed.pembina);
            if (Array.isArray(parsed.petugas)) aggregated.petugas.push(...parsed.petugas);
            if (Array.isArray(parsed.waliKelas)) aggregated.waliKelas.push(...parsed.waliKelas);
        } catch (error) {
            console.warn('Unable to load officer names from spreadsheet gid=' + sheet.gid + ':', error);
        }
    }

    const cleaned = {
        petugas: Array.from(new Set(aggregated.petugas.filter(Boolean))),
        pembina: Array.from(new Set(aggregated.pembina.filter(Boolean))),
        waliKelas: Array.from(new Set(aggregated.waliKelas.filter(Boolean))),
        guruBk: Array.from(new Set(aggregated.guruBk.filter(Boolean)))
    };

    if (cleaned.petugas.length || cleaned.pembina.length || cleaned.waliKelas.length) {
        return cleaned;
    }

    return { petugas: [...PETUGAS_OFFICER_NAMES], pembina: [...PEMBINA_OFFICER_NAMES], waliKelas: [], guruBk: [] };
}

function buildOfficerNameOptions(user, officerData = null) {
    const lists = getOfficerLists(user, officerData);
    if (isGuruBkUser(user)) {
        return [...lists.guruBk];
    }
    if (isPembinaUser(user)) {
        return [...lists.pembina];
    }
    if (isPetugasUser(user)) {
        return [...lists.petugas];
    }
    if (isWaliKelasUser(user)) {
        // Wali kelas penindak adalah dirinya sendiri.
        const selfName = normalizeOfficerName(user && user.name ? user.name : '');
        const waliKelasNames = Array.isArray(lists.waliKelas) ? lists.waliKelas.slice() : [];
        if (selfName) {
            waliKelasNames.unshift(selfName);
        }
        return Array.from(new Set(waliKelasNames)).filter(Boolean);
    }
    return [...lists.pembina, ...lists.petugas, ...lists.waliKelas].filter((value, index, self) => value && self.indexOf(value) === index);
}

function filterOfficerNames(names, query) {
    const normalizedQuery = String(query || '').trim();
    if (!normalizedQuery) {
        return Array.isArray(names) ? [...names] : [];
    }

    const normalizedText = (value) => {
        try {
            return String(value || '').normalize('NFKD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim();
        } catch (error) {
            return String(value || '').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
        }
    };

    const normalizedQueryText = normalizedText(normalizedQuery);
    return (Array.isArray(names) ? names : []).filter(name => {
        if (!name) return false;
        const normalizedName = normalizedText(name);
        return normalizedName.includes(normalizedQueryText);
    });
}

if (typeof module !== 'undefined') {
    module.exports = {
        PEMBINA_OFFICER_NAMES,
        PETUGAS_OFFICER_NAMES,
        buildOfficerNameOptions,
        filterOfficerNames,
        parseOfficerDataFromSpreadsheet,
        loadOfficerNamesFromSpreadsheet
    };
}
