(function (global) {
    global.formatViolationName = function (value) {
        return String(value ?? '').replace(/^(\s*)(\p{L})/u, (match, whitespace, letter) => (
            `${whitespace}${letter.toLocaleUpperCase('id-ID')}`
        ));
    };

    const LOCAL_CACHE_VERSION = '20260906-1';
    const LOCAL_CACHE_VERSION_KEY = 'kamtib_local_cache_version';
    const DATA_CACHE_KEYS = [
        'kamtib_students',
        'kamtib_logs',
        'kamtib_barang_sitaan',
        'kamtib_DATA_SISWA',
        'kamtib_DATA_PELANGGARAN',
        'kamtib_DATA_BARANG_SITAAN',
        'kamtib_user_overrides',
        'kamtib_USER_OVERRIDES',
        'kamtib_guardians',
        'kamtib_teachers',
        'kamtib_wali_kelas'
    ];

    function clearStaleLocalCaches() {
        if (typeof localStorage === 'undefined') return;
        try {
            if (localStorage.getItem(LOCAL_CACHE_VERSION_KEY) === LOCAL_CACHE_VERSION) return;
            DATA_CACHE_KEYS.forEach(key => localStorage.removeItem(key));
            localStorage.setItem(LOCAL_CACHE_VERSION_KEY, LOCAL_CACHE_VERSION);
        } catch (error) {
            console.warn('[Supabase] failed to refresh local cache version:', error);
        }
    }

    clearStaleLocalCaches();

    const SAFE_TABLE_MAP = {
        students: 'DATA_SISWA',
        siswa: 'DATA_SISWA',
        data_siswa: 'DATA_SISWA',
        'data siswa': 'DATA_SISWA',
        violations: 'DATA_PELANGGARAN',
        pelanggaran: 'DATA_PELANGGARAN',
        poin_pelanggaran: 'DATA_POIN_PELANGGARAN',
        data_poin_pelanggaran: 'DATA_POIN_PELANGGARAN',
        'data poin pelanggaran': 'DATA_POIN_PELANGGARAN',
        logs: 'DATA_PELANGGARAN',
        log: 'DATA_PELANGGARAN',
        data_pelanggaran: 'DATA_PELANGGARAN',
        'data pelanggaran': 'DATA_PELANGGARAN',
        barang_sitaan: 'DATA_BARANG_SITAAN',
        'barang sitaan': 'DATA_BARANG_SITAAN',
        data_barang_sitaan: 'DATA_BARANG_SITAAN',
        'data barang sitaan': 'DATA_BARANG_SITAAN',
        pendataan_barang_sitaan: 'DATA_BARANG_SITAAN',
        'pendataan barang sitaan': 'DATA_BARANG_SITAAN',
        user_overrides: 'USER_OVERRIDES',
        useroverrides: 'USER_OVERRIDES',
        guardians: 'GUARDIANS',
        wali_kelas: 'DATA_WALI_KELAS',
        data_wali_kelas: 'DATA_WALI_KELAS',
        'data wali kelas': 'DATA_WALI_KELAS',
        teachers: 'DATA_GURU_WALI',
        guru_wali: 'DATA_GURU_WALI',
        data_guru_wali: 'DATA_GURU_WALI',
        'data guru wali': 'DATA_GURU_WALI',
        guru_bk: 'DATA_GURUBK',
        gurubk: 'DATA_GURUBK',
        data_gurubk: 'DATA_GURUBK',
        'data gurubk': 'DATA_GURUBK',
        pembina: 'DATA_PEMBINA',
        data_pembina: 'DATA_PEMBINA',
        'data pembina': 'DATA_PEMBINA',
        petugas: 'DATA_PETUGAS',
        data_petugas: 'DATA_PETUGAS',
        'data petugas': 'DATA_PETUGAS'
    };

    global.getFromTable = function(supabaseClient, tableName) {
        const key = String(tableName || '').toLowerCase().trim();
        const actualTable = SAFE_TABLE_MAP[key] || tableName;
        return supabaseClient.from(actualTable);
    };

    function normalizeSupabaseTableName(name) {
        if (!name) return 'DATA';
        const raw = String(name).trim();
        const key = raw.toLowerCase();
        if (SAFE_TABLE_MAP[key]) return SAFE_TABLE_MAP[key];
        if (SAFE_TABLE_MAP[raw]) return SAFE_TABLE_MAP[raw];
        const sanitized = raw.replace(/\s+/g, '_').replace(/[^a-zA-Z0-9_]/g, '_').replace(/_+/g, '_');
        return sanitized ? sanitized.toUpperCase() : 'DATA';
    }

    function getSupabaseTableCandidates(tableName) {
        const raw = String(tableName || '').trim();
        if (!raw) return [];

        const candidates = new Set();
        const variants = [
            raw,
            raw.toLowerCase(),
            raw.toUpperCase(),
            raw.replace(/_/g, ' '),
            raw.replace(/_/g, ' ').toLowerCase(),
            raw.replace(/_/g, ' ').toUpperCase(),
            raw.replace(/\s+/g, '_'),
            raw.replace(/\s+/g, '_').toLowerCase(),
            raw.replace(/\s+/g, '_').toUpperCase(),
            raw.replace(/\s+/g, ''),
            raw.replace(/\s+/g, '').toLowerCase(),
            raw.replace(/\s+/g, '').toUpperCase()
        ];

        variants.forEach(value => {
            if (!value) return;
            candidates.add(value);
            const normalized = normalizeSupabaseTableName(value);
            if (normalized && normalized !== 'data') candidates.add(normalized);
        });

        return Array.from(candidates).filter(Boolean).filter((value, index, arr) => arr.indexOf(value) === index);
    }

    function getLocalStorageKeys(tableName) {
        const table = normalizeSupabaseTableName(tableName);
        const keys = [`kamtib_${table}`];
        const key = String(tableName || '').trim().toLowerCase();
        if (key === 'logs' || key === 'log' || key === 'pelanggaran' || key === 'data_pelanggaran') {
            keys.push('kamtib_logs');
        }
        if (key === 'barang_sitaan' || key === 'barang sitaan' || key === 'data_barang_sitaan') {
            keys.push('kamtib_barang_sitaan');
        }
        return [...new Set(keys)];
    }

    function readLocalFallback(tableName) {
        const records = [];
        if (typeof localStorage === 'undefined') return records;
        getLocalStorageKeys(tableName).forEach(key => {
            try {
                const parsed = JSON.parse(localStorage.getItem(key) || '[]');
                if (Array.isArray(parsed)) records.push(...parsed);
                else if (parsed && typeof parsed === 'object') records.push(...Object.values(parsed));
            } catch (error) {
                console.warn('[Supabase] local cache read failed:', key, error.message || error);
            }
        });
        return records;
    }

    function normalizeRecordForStorage(record, tableName = null) {
        if (!record || typeof record !== 'object') return record;

        const normalized = { ...record };
        const rawTable = String(tableName || normalized.table || normalized._table || '').trim();
        const table = normalizeSupabaseTableName(rawTable || '');
        const tableKey = String(table).trim().toLowerCase();

        const aliasMap = {
            data_pelanggaran: {
                student_name: ['nama', 'student_name', 'student', 'nama_siswa', 'namaSiswa', 'full_name'],
                student_nis: ['nis', 'student_nis', 'studentId', 'student_id'],
                nis: ['nis', 'student_nis', 'studentId', 'student_id'],
                class: ['kelas', 'class', 'kelas_siswa', 'grade'],
                date: ['tanggal', 'date', 'created_at', 'createdAt'],
                points: ['poin', 'points', 'score'],
                violation_name: ['pelanggaran', 'violation_name', 'jenis_pelanggaran', 'jenis', 'name'],
                note: ['catatan', 'note', 'notes'],
                officer: ['petugas', 'officer', 'penindak', 'nama_petugas'],
                officer_role: ['role_petugas', 'officer_role', 'role']
            },
            data_poin_pelanggaran: {
                id: ['id', 'ID'],
                name: ['jenis_pelanggaran', 'jenisPelanggaran', 'pelanggaran', 'name', 'Jenis Pelanggaran'],
                detail: ['detail', 'Detail', 'DETAIL', 'details'],
                points: ['poin', 'points', 'POIN', 'point']
            },
            data_barang_sitaan: {
                student_name: ['nama', 'student_name', 'nama_siswa', 'namaSiswa'],
                student_nis: ['nis', 'student_nis', 'studentId', 'student_id'],
                nis: ['nis', 'student_nis', 'studentId', 'student_id'],
                class: ['kelas', 'class', 'kelas_siswa', 'grade'],
                date: ['tanggal', 'date', 'created_at', 'createdAt'],
                time: ['waktu', 'time'],
                item_name: ['barang_sitaan', 'jenisBarang', 'item_name', 'barang'],
                note: ['keterangan', 'note', 'catatan'],
                pencatat: ['pencatat', 'petugas', 'officer', 'nama_pencatat', 'nama_petugas'],
                petugas: ['petugas', 'penindak', 'officer', 'pencatat', 'nama_petugas', 'nama_pencatat'],
                guru_wali: ['guru_wali', 'guruWali', 'Guru_wali'],
                wali_kelas: ['wali_kelas', 'waliKelas', 'Wali_kelas'],
                photo: ['foto', 'photo', 'foto_url', 'photo_url']
                ,catatan_internal: ['catatan_internal', 'keterangan', 'note', 'catatan']
                ,catatan_eksternal: ['catatan_eksternal', 'keteranganExternal', 'keterangan_external']
                ,batas: ['batas', 'batasWaktuPengambilan', 'batas_waktu_pengambilan']
            },
            data_siswa: {
                name: ['Nama', 'nama', 'name', 'full_name', 'fullName'],
                class: ['Kelas', 'kelas', 'class', 'grade'],
                wali_kelas: ['Wali_kelas', 'wali_kelas', 'waliKelas', 'WALI_KELAS'],
                guru_wali: ['Guru_wali', 'guru_wali', 'guruWali', 'GURU_WALI']
            },
            data_wali_kelas: {
                name: ['nama_wali_kelas', 'name', 'nama', 'wali_kelas'],
                class: ['kelas_wali', 'kelas', 'class']
            },
            data_guru_wali: {
                name: ['GURU_WALI', 'NAMA_SISWA', 'name', 'nama', 'guru_wali'],
                class: ['KELAS', 'kelas', 'class']
            },
            data_pembina: {
                name: ['nama_pembina', 'name', 'nama'],
                role: ['role', 'jabatan']
            },
            data_petugas: {
                name: ['petugas', 'name', 'nama'],
                role: ['role', 'jabatan']
            }
        };

        const mapping = aliasMap[tableKey] || aliasMap[rawTable.toLowerCase()] || {};

        Object.entries(mapping).forEach(([targetKey, sourceKeys]) => {
            if (normalized[targetKey] !== undefined) return;
            const value = sourceKeys
                .map(key => normalized[key])
                .find(item => item !== undefined && item !== null && item !== '');
            if (value !== undefined) {
                normalized[targetKey] = value;
            }
        });

        if (normalized.violation_name) {
            normalized.violation_name = global.formatViolationName(normalized.violation_name);
        }

        if (table === 'data_pelanggaran' || table === 'data_barang_sitaan') {
            if (normalized.student_name === undefined && normalized.nama !== undefined) normalized.student_name = normalized.nama;
            if (normalized.class === undefined && normalized.kelas !== undefined) normalized.class = normalized.kelas;
            if (normalized.date === undefined && normalized.tanggal !== undefined) normalized.date = normalized.tanggal;
            if (normalized.violation_name === undefined && normalized.pelanggaran !== undefined) normalized.violation_name = normalized.pelanggaran;
            if (normalized.points === undefined && normalized.poin !== undefined) normalized.points = normalized.poin;
            if (normalized.note === undefined && normalized.catatan !== undefined) normalized.note = normalized.catatan;
            if (normalized.officer === undefined && normalized.petugas !== undefined) normalized.officer = normalized.petugas;
            if (normalized.nis === undefined && normalized.student_nis !== undefined) normalized.nis = normalized.student_nis;
        }

        if (table === 'data_barang_sitaan') {
            if (normalized.item_name === undefined && normalized.barang_sitaan !== undefined) normalized.item_name = normalized.barang_sitaan;
            if (normalized.student_name === undefined && normalized.nama !== undefined) normalized.student_name = normalized.nama;
        }

        if ('foto' in normalized && normalized.foto && typeof normalized.foto === 'string' && normalized.foto.startsWith('data:image')) {
            normalized.foto = normalized.foto;
        }

        return normalized;
    }

    function formatClassForDatabase(value) {
        const raw = String(value || '').trim().toUpperCase();
        const match = raw.match(/^(10|11|12|XII|XI|X)[\s-]*([A-Z0-9]+)$/);
        if (!match) return value || null;
        const grade = { '10': 'X', '11': 'XI', '12': 'XII', X: 'X', XI: 'XI', XII: 'XII' }[match[1]];
        return `${grade}-${match[2]}`;
    }

    function createSupabaseStorageAdapter(supabase) {
        const client = supabase || global.supabaseClient || null;

        const getClient = () => {
            if (!client) {
                throw new Error('Supabase client is not initialized.');
            }
            return client;
        };

        const readTable = async (tableName, fallback = []) => {
            if (!client) return fallback;
            const table = normalizeSupabaseTableName(tableName);
            const canonical = normalizeSupabaseTableName(table);
            const columnsByTable = {
                DATA_SISWA: 'NIS,Nama,Kelas,guru_wali,wali_kelas,id',
                DATA_PELANGGARAN: 'id,tanggal,nama,kelas,pelanggaran,poin,guru_wali,wali_kelas,status,petugas,catatan',
                DATA_BARANG_SITAAN: 'id,tanggal,nama,kelas,barang_sitaan,wali_kelas,guru_wali,status,petugas,catatan_internal,catatan_eksternal,batas'
            };
            const columns = columnsByTable[canonical] || '*';
            if (canonical === 'DATA_PELANGGARAN' || canonical === 'DATA_SISWA') {
                const pageSize = 1000;
                const rows = [];
                const orderColumn = canonical === 'DATA_PELANGGARAN' ? 'id' : 'NIS';
                const fetchPage = async (start, includeCount = false) => {
                    let lastError;
                    for (let attempt = 0; attempt < 3; attempt += 1) {
                        try {
                            const query = client.from(table).select(columns, includeCount ? { count: 'exact' } : undefined)
                                .order(orderColumn, { ascending: true })
                                .range(start, start + pageSize - 1);
                            const result = await query;
                            if (!result.error) return result;
                            lastError = result.error;
                        } catch (error) {
                            lastError = error;
                        }
                        if (attempt < 2) await new Promise(resolve => setTimeout(resolve, 250 * (attempt + 1)));
                    }
                    throw lastError || new Error('Supabase read failed.');
                };

                try {
                    const firstPage = await fetchPage(0, true);
                    rows.push(...(Array.isArray(firstPage.data) ? firstPage.data : []));
                    const totalCount = Number(firstPage.count);
                    if (Number.isFinite(totalCount)) {
                        for (let start = pageSize; start < totalCount; start += pageSize * 2) {
                            const starts = [start, start + pageSize].filter(offset => offset < totalCount);
                            const pages = await Promise.all(starts.map(offset => fetchPage(offset)));
                            pages.forEach(page => rows.push(...(Array.isArray(page.data) ? page.data : [])));
                        }
                    } else {
                        for (let start = pageSize; ; start += pageSize) {
                            const page = await fetchPage(start);
                            const pageRows = Array.isArray(page.data) ? page.data : [];
                            rows.push(...pageRows);
                            if (pageRows.length < pageSize) break;
                        }
                    }
                    return rows.map(item => normalizeRecordForStorage(item, table));
                } catch (error) {
                    console.warn('[Supabase] read failed:', table, error && error.message ? error.message : error);
                    return fallback;
                }
            }

            const pageSize = 500;
            const rows = [];
            for (let start = 0; ; start += pageSize) {
                let query = client.from(table).select(columns);
                if (canonical === 'DATA_PELANGGARAN' && typeof query.order === 'function') {
                    query = query.order('id', { ascending: true });
                }
                const result = query && typeof query.range === 'function'
                    ? await query.range(start, start + pageSize - 1)
                    : await query;
                const { data, error } = result || {};
                if (error) {
                    console.warn('[Supabase] read failed:', table, error.message || error);
                    return fallback;
                }
                const page = Array.isArray(data) ? data : [];
                rows.push(...page);
                if (page.length < pageSize || !query || typeof query.range !== 'function') break;
            }
            return rows.map(item => normalizeRecordForStorage(item, table));
        };

        const insertWithSchemaFallback = async (table, row) => {
            let result = await client.from(table).insert([row]).select();
            if (!result || !result.error) return result;

            const optionalColumns = table === 'DATA_PELANGGARAN'
                ? ['waktu', 'time', 'officer', 'note']
                : table === 'DATA_BARANG_SITAAN'
                    ? ['waktu', 'pencatat', 'keterangan', 'time', 'note']
                    : [];
            const reducedRow = { ...row };
            optionalColumns.forEach(column => delete reducedRow[column]);
            if (Object.keys(reducedRow).length === Object.keys(row).length) return result;

            console.warn('[Supabase] retrying insert with columns supported by the current table schema:', table);
            result = await client.from(table).insert([reducedRow]).select();
            if (result && result.error) {
                result = await insertViaSupabaseRest(table, reducedRow, result.error);
            }
            return result;
        };

        const saveWithSchemaFallback = async (table, rows) => {
            let result = await client.from(table).upsert(rows, { onConflict: 'id' });
            if (!result || !result.error) return result;

            const optionalColumns = table === 'DATA_PELANGGARAN'
                ? ['waktu', 'time', 'officer', 'note']
                : table === 'DATA_BARANG_SITAAN'
                    ? ['waktu', 'pencatat', 'keterangan', 'time', 'note']
                    : [];
            const reducedRows = rows.map(row => {
                const reducedRow = { ...row };
                optionalColumns.forEach(column => delete reducedRow[column]);
                return reducedRow;
            });
            if (JSON.stringify(reducedRows) === JSON.stringify(rows)) return result;

            console.warn('[Supabase] retrying upsert with columns supported by the current table schema:', table);
            return client.from(table).upsert(reducedRows, { onConflict: 'id' });
        };

        const saveTable = async (tableName, data) => {
            if (!client) return data || [];
            const table = normalizeSupabaseTableName(tableName);
            const rows = Array.isArray(data) ? data : [data].filter(Boolean);
            if (!rows.length) return [];
            const { error } = await saveWithSchemaFallback(table, rows);
            if (error) {
                console.warn('[Supabase] upsert failed:', table, error.message || error);
                throw error;
            }
            return rows;
        };

        const appendRow = async (tableName, item) => {
            if (!client) {
                const current = JSON.parse(localStorage.getItem(`kamtib_${normalizeSupabaseTableName(tableName)}`) || '[]');
                const arr = Array.isArray(current) ? current.slice() : [];
                const duplicate = arr.some(entry => entry && String(entry.id) === String(item && item.id));
                if (!duplicate && item) arr.push(item);
                localStorage.setItem(`kamtib_${normalizeSupabaseTableName(tableName)}`, JSON.stringify(arr));
                return arr;
            }

            const table = normalizeSupabaseTableName(tableName);
            const normalizedItem = prepareSupabaseRow(item, table, true);
            let result = await insertWithSchemaFallback(table, normalizedItem);
            if (result && result.error) {
                console.warn('[Supabase] client insert failed, trying REST:', table, result.error.message || result.error);
                result = await insertViaSupabaseRest(table, normalizedItem, result.error);
            }
            const { data, error } = result || {};
            if (error) throw error;
            return Array.isArray(data) ? data.map(entry => normalizeRecordForStorage(entry, table)) : [normalizedItem];
        };

        async function insertViaSupabaseRest(table, row, originalError) {
            const url = global.SUPABASE_URL || (global.window && global.window.SUPABASE_URL);
            const key = global.SUPABASE_ANON_KEY || global.SUPABASE_PUBLISHABLE_KEY
                || (global.window && (global.window.SUPABASE_ANON_KEY || global.window.SUPABASE_PUBLISHABLE_KEY));
            const fetchFn = global.fetch || (global.window && global.window.fetch);
            if (!url || !key || typeof fetchFn !== 'function') return { data: null, error: originalError };

            try {
                const response = await fetchFn(`${url}/rest/v1/${encodeURIComponent(table)}`, {
                    method: 'POST',
                    headers: {
                        apikey: key,
                        'Content-Type': 'application/json',
                        Prefer: 'return=representation'
                    },
                    body: JSON.stringify(row)
                });
                const body = await response.json().catch(() => null);
                if (!response.ok) {
                    return { data: null, error: new Error(body?.message || body?.error || `Supabase REST ${response.status}`) };
                }
                return { data: Array.isArray(body) ? body : [body], error: null };
            } catch (error) {
                return { data: null, error };
            }
        }

        function prepareSupabaseRow(item, tableName, isInsert = false) {
            const normalized = normalizeRecordForStorage(item, tableName) || {};
            const table = normalizeSupabaseTableName(tableName);
            if (table === 'DATA_PELANGGARAN') {
                const row = {
                    tanggal: normalized.date || normalized.tanggal || null,
                    nama: normalized.student_name || normalized.nama || normalized.nama_siswa || null,
                    kelas: formatClassForDatabase(normalized.class || normalized.kelas),
                    pelanggaran: normalized.violation_name || normalized.pelanggaran || null,
                    poin: Number(normalized.points ?? normalized.poin ?? 0),
                    waktu: normalized.time || normalized.waktu || null,
                    petugas: normalized.officer || normalized.petugas || normalized.penindak || null,
                    guru_wali: normalized.guru_wali || normalized.guruWali || null,
                    wali_kelas: normalized.wali_kelas || normalized.waliKelas || null,
                    catatan: normalized.note || normalized.catatan || normalized.keterangan || null,
                    status: normalized.status || normalized.processing_status || 'belum'
                };
                if (!isInsert && Number.isFinite(Number(normalized.id))) row.id = Number(normalized.id);
                return row;
            }
            if (table === 'DATA_BARANG_SITAAN') {
                const row = {
                    tanggal: normalized.tanggal || normalized.date || null,
                    waktu: normalized.waktu || normalized.time || null,
                    nama: normalized.namaSiswa || normalized.nama || normalized.student_name || null,
                    kelas: formatClassForDatabase(normalized.kelasSiswa || normalized.class || normalized.kelas),
                    barang_sitaan: normalized.jenisBarang || normalized.item_name || normalized.barang_sitaan || null,
                    pencatat: normalized.pencatat || normalized.petugas || normalized.officer || null,
                    petugas: normalized.petugas || normalized.penindak || normalized.officer || normalized.pencatat || null,
                    wali_kelas: normalized.waliKelas || normalized.wali_kelas || null,
                    guru_wali: normalized.guruWali || normalized.guru_wali || null,
                    status: normalized.status || 'Disita',
                    catatan_internal: normalized.catatan_internal || normalized.keterangan || normalized.note || normalized.catatan || null,
                    catatan_eksternal: normalized.catatan_eksternal || normalized.keteranganExternal || normalized.keterangan_external || null,
                    batas: normalized.batas || normalized.batasWaktuPengambilan || normalized.batas_waktu_pengambilan || null
                };
                if (Number.isFinite(Number(normalized.id))) row.id = Number(normalized.id);
                return row;
            }
            return normalized;
        }

        const adapter = {
            listeners: { students: [], violations: [], logs: [], barang_sitaan: [], user_overrides: [] },

            init: async function () {
                if (client && typeof client.channel === 'function' && !this.realtimeChannel) {
                    const refresh = async (key) => {
                        try {
                            const rows = await readTable(key);
                            this.triggerListeners(key, rows);
                        } catch (error) {
                            console.warn('[Supabase] realtime refresh failed:', key, error);
                        }
                    };
                    this.realtimeChannel = client.channel('kamtib-data-realtime')
                        .on('postgres_changes', { event: '*', schema: 'public', table: 'DATA_PELANGGARAN' }, () => refresh('logs'))
                        .on('postgres_changes', { event: '*', schema: 'public', table: 'DATA_BARANG_SITAAN' }, () => refresh('barang_sitaan'))
                        .subscribe((status) => {
                            console.log('[Supabase] realtime status:', status);
                        });
                }
                return true;
            },

            realtimeChannel: null,

            subscribe: function (key, callback) {
                if (!this.listeners[key]) this.listeners[key] = [];
                this.listeners[key].push(callback);
                return () => {
                    this.listeners[key] = this.listeners[key].filter(item => item !== callback);
                };
            },

            triggerListeners: function (key, data) {
                if (!this.listeners[key]) return;
                this.listeners[key].forEach((callback) => {
                    try { callback(data); } catch (error) { console.warn('[Supabase] listener error:', error); }
                });
            },

            async getData(key) {
                const table = normalizeSupabaseTableName(key);
                const fallback = readLocalFallback(key);
                return readTable(table, fallback.map(item => normalizeRecordForStorage(item, table)));
            },

            async setData(key, data) {
                const table = normalizeSupabaseTableName(key);
                const prepared = Array.isArray(data)
                    ? data.map(item => prepareSupabaseRow(item, table))
                    : prepareSupabaseRow(data, table);
                localStorage.setItem(`kamtib_${table}`, JSON.stringify(Array.isArray(prepared) ? prepared : [prepared].filter(Boolean)));
                const saved = await saveTable(table, prepared);
                this.triggerListeners(table === 'DATA_PELANGGARAN' ? 'logs' : table === 'DATA_BARANG_SITAAN' ? 'barang_sitaan' : key, saved);
                return saved;
            },

            async appendData(key, item) {
                const table = normalizeSupabaseTableName(key);
                const normalizedItem = normalizeRecordForStorage(item, table);
                if (!normalizedItem) return [];
                if (typeof localStorage !== 'undefined') {
                    const local = JSON.parse(localStorage.getItem(`kamtib_${table}`) || '[]');
                    const arr = Array.isArray(local) ? local.slice() : [];
                    if (!arr.some(entry => entry && String(entry.id) === String(normalizedItem.id))) {
                        arr.push(normalizedItem);
                        localStorage.setItem(`kamtib_${table}`, JSON.stringify(arr));
                    }
                }
                return appendRow(table, normalizedItem);
            },

            async getStudents() { return this.getData('students'); },
            async setStudents(students) { return this.setData('students', students); },
            onStudentsChange(callback) { return this.subscribe('students', callback); },
            offStudentsChange() { this.listeners.students = []; },

            async getViolations() { return this.getData('poin_pelanggaran'); },
            async setViolations(violations) { return this.setData('poin_pelanggaran', violations); },
            onViolationsChange(callback) { return this.subscribe('violations', callback); },
            offViolationsChange() { this.listeners.violations = []; },

            async getLogs() { return this.getData('logs'); },
            async getLogsPage({ page = 1, pageSize = 10, filters = {}, user = null } = {}) {
                if (!client) return null;

                const table = normalizeSupabaseTableName('logs');
                const columns = 'id,tanggal,nama,kelas,pelanggaran,poin,guru_wali,wali_kelas,status,petugas,catatan';
                const safePostgrestValue = value => `"${String(value).replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
                const offset = (Math.max(1, Number(page) || 1) - 1) * Math.max(1, Number(pageSize) || 10);
                const limit = Math.max(1, Number(pageSize) || 10);
                let query = client.from(table).select(columns, { count: 'exact' });

                const search = String(filters.search || '').trim();
                const className = String(filters.className || '').trim();
                if (search) query = query.ilike('nama', `%${search}%`);
                if (className) query = query.eq('kelas', formatClassForDatabase(className));
                if (filters.dateFrom) query = query.gte('tanggal', filters.dateFrom);
                if (filters.dateTo) query = query.lte('tanggal', filters.dateTo);

                const role = String(user?.role || '').toLowerCase();
                const userName = String(user?.name || user?.guardianName || '').trim();
                const classes = [...new Set([...(Array.isArray(user?.classList) ? user.classList : []), user?.class]
                    .filter(Boolean)
                    .flatMap(value => [String(value).trim(), formatClassForDatabase(value)])
                    .filter(Boolean))];

                if (role.includes('wali kelas') || role.includes('walikelas') || role.includes('admin kelas')) {
                    const scopes = [];
                    if (userName) scopes.push(`wali_kelas.eq.${safePostgrestValue(userName)}`);
                    if (classes.length) scopes.push(`kelas.in.(${classes.map(safePostgrestValue).join(',')})`);
                    if (scopes.length) query = query.or(scopes.join(','));
                    else query = query.eq('id', -1);
                } else if (role.includes('guru wali') || role.includes('guruwali')) {
                    const studentNames = [...new Set([...(Array.isArray(user?.studentNames) ? user.studentNames : []), userName]
                        .filter(Boolean).map(value => String(value).trim()))];
                    const scopes = [];
                    if (userName) scopes.push(`guru_wali.eq.${safePostgrestValue(userName)}`);
                    if (studentNames.length) scopes.push(`nama.in.(${studentNames.map(safePostgrestValue).join(',')})`);
                    if (classes.length) scopes.push(`kelas.in.(${classes.map(safePostgrestValue).join(',')})`);
                    if (scopes.length) query = query.or(scopes.join(','));
                    else query = query.eq('id', -1);
                }

                const result = await query
                    .order('tanggal', { ascending: false })
                    .order('id', { ascending: false })
                    .range(offset, offset + limit - 1);
                if (result?.error) throw result.error;

                const data = (Array.isArray(result?.data) ? result.data : [])
                    .map(item => normalizeRecordForStorage(item, table));
                const total = Number.isFinite(Number(result?.count)) ? Number(result.count) : offset + data.length;
                return { data, total, page: Math.max(1, Number(page) || 1), pageSize: limit, hasMore: offset + data.length < total };
            },
            async setLogs(logs) { return this.setData('logs', logs); },
            async updateLog(log) {
                const table = normalizeSupabaseTableName('logs');
                const normalized = normalizeRecordForStorage(log, table);
                const logId = normalized && normalized.id;
                if (!normalized || logId == null) throw new Error('ID pelanggaran tidak valid');

                if (client) {
                    const row = prepareSupabaseRow(normalized, table);
                    delete row.id;
                    let result = await client.from(table).update(row).eq('id', logId).select();
                    if (result && result.error) {
                        const reducedRow = { ...row };
                        ['waktu', 'time', 'officer', 'note'].forEach(column => delete reducedRow[column]);
                        if (JSON.stringify(reducedRow) !== JSON.stringify(row)) {
                            result = await client.from(table).update(reducedRow).eq('id', logId).select();
                        }
                    }
                    if (result && result.error) throw result.error;
                    if (result && Array.isArray(result.data) && !result.data.length) {
                        throw new Error('Data pelanggaran tidak ditemukan di server');
                    }
                }

                try {
                    const cachedLogs = JSON.parse(localStorage.getItem('kamtib_logs') || '[]');
                    const logs = Array.isArray(cachedLogs) ? cachedLogs : [];
                    const index = logs.findIndex(item => String(item.id) === String(logId));
                    if (index >= 0) logs[index] = { ...logs[index], ...normalized };
                    else logs.push(normalized);
                    localStorage.setItem('kamtib_logs', JSON.stringify(logs));
                    localStorage.setItem(`kamtib_${table}`, JSON.stringify(logs.map(item => prepareSupabaseRow(item, table))));
                    this.triggerListeners('logs', logs);
                } catch (cacheError) {
                    console.warn('[Supabase] log update cache refresh failed:', cacheError);
                }
                return normalized;
            },
            async updateLogStatus(logId, status) {
                const normalizedStatus = String(status || '').trim().toLowerCase() || 'belum';
                const table = normalizeSupabaseTableName('logs');

                if (!client) {
                    const logs = await this.getLogs();
                    const log = logs.find(item => String(item.id) === String(logId));
                    if (!log) throw new Error('Pelanggaran tidak ditemukan');
                    log.processing_status = normalizedStatus;
                    log.status = normalizedStatus;
                    if (typeof localStorage !== 'undefined') {
                        localStorage.setItem(`kamtib_${table}`, JSON.stringify(logs));
                    }
                    return log;
                }

                    const columnCandidates = ['status', 'processing_status'];
                let lastError = null;
                for (const column of columnCandidates) {
                    const query = client
                        .from(table)
                        .update({ [column]: normalizedStatus })
                        .eq('id', logId);
                    const result = typeof query.select === 'function' ? await query.select() : await query;
                    if (!result || !result.error) {
                        if (typeof localStorage !== 'undefined') {
                            const cachedLogs = JSON.parse(localStorage.getItem(`kamtib_${table}`) || '[]');
                            if (Array.isArray(cachedLogs)) {
                                const cachedLog = cachedLogs.find(item => String(item.id) === String(logId));
                                if (cachedLog) {
                                    cachedLog.processing_status = normalizedStatus;
                                    cachedLog.status = normalizedStatus;
                                    localStorage.setItem(`kamtib_${table}`, JSON.stringify(cachedLogs));
                                }
                            }
                        }
                        return result && Array.isArray(result.data) && result.data[0] ? result.data[0] : { id: logId, [column]: normalizedStatus };
                    }
                    lastError = result.error;
                }

                throw lastError || new Error('Status pelanggaran gagal diperbarui');
            },
            onLogsChange(callback) { return this.subscribe('logs', callback); },
            offLogsChange() { this.listeners.logs = []; },
            async deleteLog(id) {
                const table = normalizeSupabaseTableName('logs');
                if (!client) {
                    const cached = readLocalFallback('logs')
                        .filter(item => String(item && item.id) !== String(id));
                    localStorage.setItem('kamtib_logs', JSON.stringify(cached));
                    localStorage.setItem(`kamtib_${table}`, JSON.stringify(cached));
                    this.triggerListeners('logs', cached);
                    return cached;
                }

                const query = client.from(table).delete().eq('id', id);
                const result = typeof query.select === 'function' ? await query.select() : await query;
                if (result && result.error) throw result.error;

                const cached = readLocalFallback('logs')
                    .filter(item => String(item && item.id) !== String(id));
                if (typeof localStorage !== 'undefined') {
                    localStorage.setItem('kamtib_logs', JSON.stringify(cached));
                    localStorage.setItem(`kamtib_${table}`, JSON.stringify(cached));
                }
                this.triggerListeners('logs', cached);
                return cached;
            },

            async getBarangSitaan() { return this.getData('barang_sitaan'); },
            async setBarangSitaan(barang) { return this.setData('barang_sitaan', barang); },
            async deleteBarangSitaan(id) {
                const table = normalizeSupabaseTableName('barang_sitaan');
                if (!client) {
                    const cached = readLocalFallback('barang_sitaan')
                        .filter(item => String(item && item.id) !== String(id));
                    localStorage.setItem('kamtib_barang_sitaan', JSON.stringify(cached));
                    localStorage.setItem(`kamtib_${table}`, JSON.stringify(cached));
                    this.triggerListeners('barang_sitaan', cached);
                    return cached;
                }

                const query = client.from(table).delete().eq('id', id);
                const result = typeof query.select === 'function' ? await query.select() : await query;
                if (result && result.error) throw result.error;

                const cached = readLocalFallback('barang_sitaan')
                    .filter(item => String(item && item.id) !== String(id));
                if (typeof localStorage !== 'undefined') {
                    localStorage.setItem('kamtib_barang_sitaan', JSON.stringify(cached));
                    localStorage.setItem(`kamtib_${table}`, JSON.stringify(cached));
                }
                this.triggerListeners('barang_sitaan', cached);
                return cached;
            },
            onBarangSitaanChange(callback) { return this.subscribe('barang_sitaan', callback); },
            offBarangSitaanChange() { this.listeners.barang_sitaan = []; },

            async getUserOverrides() { return this.getData('user_overrides'); },
            async setUserOverrides(overrides) { return this.setData('user_overrides', overrides); },
            onUserOverridesChange(callback) { return this.subscribe('user_overrides', callback); },
            offUserOverridesChange() { this.listeners.user_overrides = []; },

            getStatus() {
                return {
                    databaseConnected: !!client,
                    userUID: 'supabase',
                    storageBackend: 'Supabase'
                };
            }
        };

        return adapter;
    }

    const api = { normalizeSupabaseTableName, normalizeRecordForStorage, createSupabaseStorageAdapter };
    const adapter = createSupabaseStorageAdapter(global.supabaseClient || (global.window && global.window.supabaseClient) || null);

    if (typeof module !== 'undefined' && module.exports) {
        module.exports = api;
    }

    global.SupabaseStorage = api;
    global.DBStorage = adapter;
    global.normalizeSupabaseTableName = normalizeSupabaseTableName;
    global.normalizeRecordForStorage = normalizeRecordForStorage;
    global.createSupabaseStorageAdapter = createSupabaseStorageAdapter;
    if (typeof global.window !== 'undefined') {
        global.window.DBStorage = adapter;
        global.window.SupabaseStorage = api;
    }
})(typeof window !== 'undefined' ? window : globalThis);
