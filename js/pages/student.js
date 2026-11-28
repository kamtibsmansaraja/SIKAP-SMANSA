// ========================================
// Halaman Siswa
// ========================================

let studentLogs = [];
let filteredStudentLogs = [];
let barangSitaanData = [];
let barangReminderTimers = [];
const STUDENT_BARANG_BUCKET = 'foto_barang_sitaan';
const STUDENT_BARANG_FOLDER = '2026';
const STUDENT_VOICE_EVIDENCE_BUCKET = 'smansa-bersuara-bukti';

function formatStudentDateTime(dateValue, timeValue = '') {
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

const LEGACY_PUSH_SUBSCRIPTION_STORAGE_KEY = 'kamtib_push_subscription';
const LEGACY_PUSH_DEVICE_ID_STORAGE_KEY = 'kamtib_push_device_id';

async function clearLegacyPushSubscription() {
    try {
        localStorage.removeItem(LEGACY_PUSH_SUBSCRIPTION_STORAGE_KEY);
        localStorage.removeItem(LEGACY_PUSH_DEVICE_ID_STORAGE_KEY);
        localStorage.removeItem('kamtib_student_notification_last_violation_hash');
        localStorage.removeItem('kamtib_student_barang_reminders_sent');
        localStorage.removeItem('kamtib_student_barang_summary_hash');

        if (!('serviceWorker' in navigator)) return;
        const registrations = await navigator.serviceWorker.getRegistrations();
        await Promise.all(registrations.map(async registration => {
            try {
                const subscription = await registration.pushManager?.getSubscription();
                if (subscription) await subscription.unsubscribe();
                const periodicTags = await registration.periodicSync?.getTags();
                if (periodicTags && periodicTags.includes('barang-reminder-sync')) {
                    await registration.periodicSync.unregister('barang-reminder-sync');
                }
            } catch (error) {
                console.warn('Gagal :', error);
            }
        }));
    } catch (error) {
        console.warn('Pembersihan notifikasi lama dilewati:', error);
    }
}

function urlBase64ToUint8Array(base64String) {
    const padding = '='.repeat((4 - base64String.length % 4) % 4);
    const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
    const rawData = atob(base64);
    const outputArray = new Uint8Array(rawData.length);
    for (let i = 0; i < rawData.length; ++i) {
        outputArray[i] = rawData.charCodeAt(i);
    }
    return outputArray;
}

async function subscribeToPush() {
    if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
        console.warn('Push not supported in this browser');
        return null;
    }

    try {
        console.log('Requesting notification permission...');
        const permission = await Notification.requestPermission();
        console.log(`   Permission result: ${permission}`);
        
        if (permission !== 'granted') {
            console.warn('Notification permission not granted');
            return null;
        }

        console.log('Waiting for service worker to be ready...');
        let reg = null;
        try {
            reg = await navigator.serviceWorker.ready;
        } catch (e) {
            console.warn('   serviceWorker.ready failed, trying .getRegistrations()...');
            const registrations = await navigator.serviceWorker.getRegistrations();
            if (registrations.length > 0) {
                reg = registrations[0];
            }
        }
        
        if (!reg) {
            console.warn('No service worker registration found');
            return null;
        }
        
        console.log('Got service worker registration...');
        if (!reg) {
            console.warn('No service worker registration found');
            return null;
        }
        console.log(`   Service worker ready at: ${reg.scope}`);

        console.log('Checking for existing push subscription...');
        let subscription = await reg.pushManager.getSubscription();
        
        if (subscription) {
            console.log('   Found existing subscription, clearing it for fresh subscription...');
            try {
                await subscription.unsubscribe();
                subscription = null;
                localStorage.removeItem(PUSH_SUBSCRIPTION_STORAGE_KEY);
                    console.log('   Old subscription cleared');
            } catch (unsubscribeError) {
                console.warn('Error unsubscribing:', unsubscribeError.message);
            }
        }

        if (!subscription) {
            console.log('Creating new push subscription...');
            if (!VAPID_PUBLIC_KEY) {
                console.warn('VAPID_PUBLIC_KEY not set - subscription may not work');
            }
            
            const subscribeOptions = {
                userVisibleOnly: true,
                applicationServerKey: VAPID_PUBLIC_KEY ? urlBase64ToUint8Array(VAPID_PUBLIC_KEY) : undefined
            };
            
            subscription = await reg.pushManager.subscribe(subscribeOptions);
            console.log('   New subscription created');
        }

        const subscriptionJson = subscription && typeof subscription.toJSON === 'function'
            ? subscription.toJSON()
            : subscription;

        console.log('Saving subscription to localStorage...');
        try { 
            localStorage.setItem(PUSH_SUBSCRIPTION_STORAGE_KEY, JSON.stringify(subscriptionJson));
            console.log('   Saved to localStorage');
        } catch (e) {
            console.warn('   Could not save to localStorage:', e.message);
        }
        
        console.log('Push subscription completed successfully');
        console.log(`   Endpoint: ${subscriptionJson.endpoint?.substring(0, 80)}...`);
        console.log(`   Keys: ${subscriptionJson.keys ? 'present' : 'missing'}`);
        
        return subscription;
    } catch (error) {
        console.error('subscribeToPush failed:', error.message);
        console.error('   Stack:', error.stack);
        return null;
    }
}

// Listen for 'PUSH_SUBSCRIPTION_CHANGED' message from SW
if ('serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('message', event => {
        try {
            const d = event.data || {};
            if (d && d.type === 'PUSH_MESSAGE') {
                const p = d.payload || {};
                showStudentNotification(p.title || 'Pemberitahuan', { body: p.body || '' });
                playNotificationTone();
            }
        } catch (e) {
            console.warn('SW message handler error:', e);
        }
    });
}

function isNotificationSupported() {
    return typeof window !== 'undefined' && 'Notification' in window;
}

function requestNotificationPermission() {
    if (!isNotificationSupported()) {
        console.warn('Notifikasi tidak support di browser ini');
        return;
    }
    
    if (Notification.permission === 'denied') {
        console.warn('Notifikasi sudah diblokir di browser');
        return;
    }
    
    if (Notification.permission === 'granted') {
        console.log('Notifikasi sudah di-izinkan');
        return;
    }
    
    // permission === 'default', request permission
    Notification.requestPermission().then(permission => {
        if (permission === 'granted') {
            console.log('Notifikasi permission granted');
        } else if (permission === 'denied') {
            console.warn('Notifikasi permission ditolak');
            Swal.fire({
                icon: 'warning',
                title: 'Izin Notifikasi Ditolak',
                text: 'Agar notifikasi pelanggaran dan barang sitaan dapat tampil, izinkan notifikasi di browser Anda. Buka pengaturan browser dan ubah status notifikasi untuk situs ini.',
                confirmButtonText: 'Mengerti'
            });
        }
    }).catch((err) => {
        console.error('Error requesting notification permission:', err);
    });
}

async function ensureNotificationsEnabled() {
    if (!isNotificationSupported()) return false;
    try {
        if (Notification.permission === 'default') {
            const permission = await Notification.requestPermission();
            if (permission !== 'granted') {
                await Swal.fire({
                    icon: 'warning',
                    title: 'Izin Notifikasi Ditolak',
                    text: 'Anda perlu mengizinkan notifikasi agar pemberitahuan dapat muncul saat aplikasi berjalan di latar belakang. Silakan izinkan di pengaturan browser.',
                    confirmButtonText: 'Mengerti'
                });
                return false;
            }
        } else if (Notification.permission === 'denied') {
            await Swal.fire({
                icon: 'warning',
                title: 'Notifikasi Diblokir',
                text: 'Notifikasi diblokir. Mohon buka pengaturan browser dan izinkan notifikasi untuk situs ini.',
                confirmButtonText: 'Tutup'
            });
            return false;
        }

        // No demo notification. Permissions are checked and granted notifications
        // will be shown by actual event handlers or push messages.

        return Notification.permission === 'granted';
    } catch (error) {
        return false;
    }
}

function playNotificationTone() {
    try {
        if (STUDENT_NOTIFICATION_SOUND_PATH) {
            const audio = new Audio(STUDENT_NOTIFICATION_SOUND_PATH);
            audio.volume = 0.8;
            audio.play().catch(() => {
                playGeneratedTone();
            });
            return;
        }
        playGeneratedTone();
    } catch (error) {
        console.warn('Notification tone tidak dapat diputar:', error);
        playGeneratedTone();
    }
}

function playGeneratedTone() {
    try {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return;

        const ctx = new AudioCtx();
        const gain = ctx.createGain();
        gain.gain.value = 0.08;
        gain.connect(ctx.destination);

        const createTone = (frequency, startMs, durationMs) => {
            const oscillator = ctx.createOscillator();
            oscillator.type = 'triangle';
            oscillator.frequency.value = frequency;
            oscillator.connect(gain);
            oscillator.start(ctx.currentTime + startMs / 1000);
            oscillator.stop(ctx.currentTime + (startMs + durationMs) / 1000);
        };

        createTone(880, 0, 180);
        createTone(1046, 220, 180);
        createTone(784, 460, 180);

        setTimeout(() => {
            if (ctx.state !== 'closed') {
                ctx.close().catch(() => {});
            }
        }, 800);
    } catch (error) {
        console.warn('Generated notification tone tidak dapat diputar:', error);
    }
}

function showStudentNotification(title, options = {}) {
    const body = options.body || '';
    const shouldPlayTone = options.playTone !== false;
    const notificationOptions = {
        body,
        icon: options.icon || '',
        badge: options.badge || '',
        vibrate: options.vibrate || [200, 100, 200],
        tag: options.tag || 'kamtib-student-notification',
        renotify: options.renotify !== false,
        silent: false,
        data: options.data || {},
        sound: STUDENT_NOTIFICATION_SOUND_PATH
    };

    // Prefer service worker registration (works even when SW not controlling this page)
    const showViaSW = async () => {
        try {
            const registrations = await navigator.serviceWorker.getRegistrations();
            const reg = registrations && registrations[0];
            if (reg && typeof reg.showNotification === 'function') {
                await reg.showNotification(title, notificationOptions);
                return true;
            }
        } catch (e) {
            // ignore
        }
        return false;
    };

    (async () => {
        if (isNotificationSupported() && Notification.permission === 'granted') {
            const usedSW = await showViaSW();
            if (!usedSW) {
                try {
                    const notification = new Notification(title, {
                        body,
                        icon: options.icon || '',
                        badge: options.badge || '',
                        vibrate: options.vibrate || [200, 100, 200],
                        tag: options.tag || 'kamtib-student-notification',
                        renotify: options.renotify !== false,
                        data: options.data || {},
                        silent: false
                    });
                    notification.addEventListener('click', () => window.focus());
                } catch (error) {
                    console.warn('Gagal membuat notifikasi:', error);
                }
            }
            if (shouldPlayTone) playNotificationTone();
        } else {
            console.log('Notifikasi browser tidak didukung atau tidak diizinkan:', title, body);
        }
    })();
}

async function syncReminderStateToServiceWorker(items = []) {
    try {
        if (!('caches' in window)) return false;

        const reminderItems = (Array.isArray(items) ? items : [])
            .filter(item => item && item.batasWaktuPengambilan)
            .map(item => {
                const dueTime = new Date(item.batasWaktuPengambilan).getTime();
                if (Number.isNaN(dueTime)) return null;
                return {
                    id: item.id || item.key || getBarangReminderKey(item),
                    title: 'Pengingat Barang Sitaan',
                    body: 'Anda memiliki barang sitaan yang belum diambil, segera cek sebelum waktu habis.',
                    dueTime,
                    tag: `kamtib-barang-reminder-${item.id || item.key || getBarangReminderKey(item)}`,
                    icon: '',
                    badge: '',
                    data: {
                        type: 'barang_sitaan_reminder',
                        itemId: item.id || item.key || getBarangReminderKey(item)
                    }
                };
            })
            .filter(Boolean);

        const state = {
            items: reminderItems,
            notificationShown: false,
            updatedAt: Date.now()
        };

        const cache = await caches.open(SW_CACHE_NAME);
        await cache.put(SW_REMINDER_CACHE_KEY, new Response(JSON.stringify(state)));

        if ('serviceWorker' in navigator) {
            try {
                const registration = await navigator.serviceWorker.ready;
                if (registration && typeof registration.active?.postMessage === 'function') {
                    registration.active.postMessage({ type: 'STORE_REMINDER_STATE', state });
                }
            } catch (error) {
                console.warn('Gagal mengirim reminder state ke service worker:', error);
            }
        }

        return true;
    } catch (error) {
        console.warn('Gagal menyimpan reminder state untuk service worker:', error);
        return false;
    }
}

function getBarangReminderStorage() {
    try {
        const raw = localStorage.getItem(STUDENT_BARANG_REMINDER_STORAGE_KEY);
        return raw ? JSON.parse(raw) : {};
    } catch (error) {
        return {};
    }
}

function setBarangReminderStorage(state) {
    try {
        localStorage.setItem(STUDENT_BARANG_REMINDER_STORAGE_KEY, JSON.stringify(state || {}));
    } catch (error) {
        console.warn('Gagal menyimpan status pengingat barang sitaan:', error);
    }
}

function getBarangReminderKey(barang) {
    if (!barang) return '';
    if (barang.id != null) return `barang_${barang.id}`;
    const jenis = String(barang.jenisBarang || barang.jenis || '').trim();
    const nama = String(barang.namaSiswa || barang.nama || '').trim();
    const batas = String(barang.batasWaktuPengambilan || barang.batasWaktu || '').trim();
    return `barang_${jenis}|${nama}|${batas}`;
}

function getStudentBarangSummaryHash(items) {
    const keys = items.map(item => `${getBarangReminderKey(item)}|${item.batasWaktuPengambilan || ''}|${item.status || ''}`);
    return keys.sort().join('||');
}

function notifyBarangSitaanForStudent(user) {
    if (!user || !Array.isArray(barangSitaanData) || barangSitaanData.length === 0) return;

    const currentHash = getStudentBarangSummaryHash(barangSitaanData);
    const previousHash = localStorage.getItem(STUDENT_BARANG_SUMMARY_STORAGE_KEY);
    if (currentHash && previousHash === currentHash) return;

    localStorage.setItem(STUDENT_BARANG_SUMMARY_STORAGE_KEY, currentHash);
    const nextPickup = barangSitaanData
        .map(item => item.batasWaktuPengambilan ? new Date(item.batasWaktuPengambilan).getTime() : 0)
        .filter(ts => ts > Date.now())
        .sort((a, b) => a - b)[0];

    const nextPickupLabel = nextPickup ? new Date(nextPickup).toLocaleString('id-ID', {
        day: '2-digit', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false
    }) : 'Segera cek data Anda';

    showStudentNotification('Pengingat Barang Sitaan', {
        body: `Anda memiliki barang sitaan yang belum diambil, segera cek sebelum waktu habis.`,
        tag: 'kamtib-barang-summary',
        playTone: true
    });
}

function clearBarangReminderTimers() {
    barangReminderTimers.forEach(timerId => clearTimeout(timerId));
    barangReminderTimers = [];
}

function scheduleBarangSitaanReminders() {
    clearBarangReminderTimers();
    if (!Array.isArray(barangSitaanData) || barangSitaanData.length === 0) return;

    const reminderState = getBarangReminderStorage();
    const thresholds = [
        { key: 'one_week', label: '1 minggu lagi', offsetMs: 7 * 24 * 60 * 60 * 1000 },
        { key: 'one_day', label: '1 hari lagi', offsetMs: 24 * 60 * 60 * 1000 },
        { key: 'six_hours', label: '6 jam lagi', offsetMs: 6 * 60 * 60 * 1000 }
    ];
    const now = Date.now();

    barangSitaanData.forEach(barang => {
        if (!barang.batasWaktuPengambilan) return;
        const dueTime = new Date(barang.batasWaktuPengambilan).getTime();
        if (Number.isNaN(dueTime) || dueTime <= now) return;

        const itemKey = getBarangReminderKey(barang);
        if (!itemKey) return;
        const itemState = reminderState[itemKey] || [];
        const sentKeys = new Set(itemState);

        const sendReminderForThreshold = (threshold) => {
            if (sentKeys.has(threshold.key)) return;

            showStudentNotification('Pengingat Barang Sitaan', {
                body: 'Anda memiliki barang sitaan yang belum diambil, segera cek sebelum waktu habis.',
                tag: `kamtib-barang-reminder-${itemKey}-${threshold.key}`,
                playTone: true
            });
            reminderState[itemKey] = Array.from(new Set([...(reminderState[itemKey] || []), threshold.key]));
            sentKeys.add(threshold.key);
            setBarangReminderStorage(reminderState);
        };

        for (const threshold of thresholds) {
            if (sentKeys.has(threshold.key)) continue;
            const notifyTime = dueTime - threshold.offsetMs;
            const delay = notifyTime - now;

            if (delay <= 0) {
                sendReminderForThreshold(threshold);
                break;
            }

            if (delay > 0 && delay <= 365 * 24 * 60 * 60 * 1000) {
                const timerId = setTimeout(() => sendReminderForThreshold(threshold), delay);
                barangReminderTimers.push(timerId);
                break;
            }
        }
    });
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

async function loadStudentLogs(user) {
    try {
        let logs = await fetchStudentTable('DATA_PELANGGARAN').catch(() => []);
        if (!logs.length && typeof DBStorage !== 'undefined' && typeof DBStorage.getLogs === 'function') {
            try {
                logs = await DBStorage.getLogs() || [];
            } catch (error) {
                console.warn('DBStorage student logs failed, using Supabase REST:', error);
            }
        } else if (typeof SpreadsheetAPI !== 'undefined') {
            const res = await SpreadsheetAPI.getLogs();
            logs = Array.isArray(res) ? res : (res.data || []);
        }

        if (!Array.isArray(logs) || !logs.length) {
            logs = await fetchStudentTable('DATA_PELANGGARAN');
        }

        if (!Array.isArray(logs)) logs = [];

        // Filter logs hanya untuk siswa yang login
        if (user) {
            const normalizedNis = String(user.nis || '').trim();
            const normalizedName = String(user.name || '').trim().toLowerCase();
            logs = logs.filter(log => {
                const logNis = String(log.nis || log.student_nis || log.student_id || '').trim();
                const logName = String(log.student_name || log.student || log.nama_siswa || log.nama || '').trim().toLowerCase();
                return (normalizedNis && logNis && logNis === normalizedNis)
                    || (normalizedName && logName && logName === normalizedName);
            });
        }

        studentLogs = logs.map((log, idx) => {
            log = normalizeStudentLog(log);
            if (log && !log.id) {
                log.id = `student_${Date.now()}_${idx}`;
            }
            return log;
        });

        filteredStudentLogs = [...studentLogs];
        populateMonthFilter();
        updateStudentSummary();
        displayStudentTable();
    } catch (error) {
        console.error('loadStudentLogs failed:', error);
        document.getElementById('studentTableBody').innerHTML = `
            <tr><td colspan="4" class="text-center">Gagal memuat riwayat.</td></tr>
        `;
    }
}

function normalizeStudentLog(log) {
    if (!log || typeof log !== 'object') return log;
    return {
        ...log,
        date: log.date || log.tanggal || log.created_at || log.createdAt || '',
        time: log.time || log.waktu || log.jam || '',
        student_name: log.student_name || log.student || log.nama_siswa || log.nama || '',
        violation_name: log.violation_name || log.pelanggaran || log.jenis_pelanggaran || log.violation || '',
        points: log.points ?? log.poin ?? log.point ?? 0,
        nis: log.nis || log.student_nis || log.student_id || ''
    };
}

function populateMonthFilter() {
    const monthSelect = document.getElementById('filterMonth');
    if (!monthSelect) return;
    const months = [...new Set(studentLogs.map(log => formatMonthKey(log.date)).filter(Boolean))];
    monthSelect.innerHTML = '<option value="">Semua Bulan</option>';
    months.sort((a, b) => b.localeCompare(a)).forEach(monthKey => {
        const option = document.createElement('option');
        option.value = monthKey;
        option.textContent = formatMonthLabel(monthKey);
        monthSelect.appendChild(option);
    });
}

function applyStudentFilters() {
    const monthValue = document.getElementById('filterMonth')?.value || '';
    filteredStudentLogs = studentLogs.filter(log => {
        return !monthValue || formatMonthKey(log.date) === monthValue;
    });
    updateStudentSummary();
    displayStudentTable();
}

function displayStudentTable() {
    const tbody = document.getElementById('studentTableBody');
    if (!tbody) return;

    if (filteredStudentLogs.length === 0) {
        tbody.innerHTML = `
            <tr>
                <td colspan="4" class="text-center">
                    <div class="empty-state">
                        <div class="empty-icon" aria-hidden="true"></div>
                        <p style="color: var(--text-light);">Belum ada riwayat pelanggaran.</p>
                    </div>
                </td>
            </tr>
        `;
        return;
    }

    const sortedLogs = [...filteredStudentLogs].sort((a, b) => {
        const dateA = new Date(a.date || '');
        const dateB = new Date(b.date || '');
        return dateB - dateA;
    });

    tbody.innerHTML = sortedLogs.map(log => {
        const dateLabel = formatStudentDateTime(log.date, log.time || log.waktu);
        return `
            <tr>
                <td>${dateLabel}</td>
                <td>${log.violation_name || log.violation || '-'}</td>
                <td>${log.points || 0}</td>
            </tr>
        `;
    }).join('');
}

function updateStudentSummary() {
    const totalViolations = filteredStudentLogs.length;
    const totalPoints = filteredStudentLogs.reduce((sum, log) => sum + Number(log.points || 0), 0);

    const studentViolationCount = document.getElementById('studentViolationCount');
    const studentPointSum = document.getElementById('studentPointSum');

    if (studentViolationCount) studentViolationCount.textContent = totalViolations;
    if (studentPointSum) studentPointSum.textContent = totalPoints;
}

function resetStudentFilters() {
    const monthSelect = document.getElementById('filterMonth');
    if (monthSelect) monthSelect.value = '';
    filteredStudentLogs = [...studentLogs];
    updateStudentSummary();
    displayStudentTable();
}

async function initStudentPage() {
    const user = ensureRoleAccess(['siswa']);
    if (!user) return;

    if (typeof updateProfileInfo === 'function') {
        updateProfileInfo();
    }
    if (typeof setupMobileMenu === 'function') {
        setupMobileMenu();
    }

    const profileNameElem = document.getElementById('studentName');
    const profileNISElem = document.getElementById('studentNIS');
    const profileClassElem = document.getElementById('studentClass');

    if (profileNameElem) profileNameElem.textContent = user.name || '-';
    if (profileNISElem) profileNISElem.textContent = user.nis || '-';
    if (profileClassElem) profileClassElem.textContent = user.class || '-';
    setupStudentVoiceForm(user);

    const monthSelect = document.getElementById('filterMonth');
    if (monthSelect) monthSelect.addEventListener('change', applyStudentFilters);

    // Render the student's data before optional service-worker work.
    await loadStudentLogs(user);
    await loadBarangSitaanForStudent(user);

    clearLegacyPushSubscription();

    if (typeof DBStorage !== 'undefined' && typeof DBStorage.onLogsChange === 'function') {
        DBStorage.onLogsChange(async (logs) => {
            try {
                await loadStudentLogs(user);
            } catch (error) {
                console.warn('Gagal memproses pembaruan log pelanggaran:', error);
            }
        });
    }

    if (typeof DBStorage !== 'undefined' && typeof DBStorage.onBarangSitaanChange === 'function') {
        DBStorage.onBarangSitaanChange(async (data) => {
            try {
                // Supabase storage may push barang sitaan updates directly
                await loadBarangSitaanForStudent(user);
            } catch (error) {
                console.warn('Gagal memproses pembaruan barang sitaan:', error);
            }
        });
    }

    // Listen for changes in shared localStorage data
    window.addEventListener('storage', async (event) => {
        if (!event || !event.key) return;
        if (event.key === 'kamtib_barang_sitaan' || event.key === 'kamtib_barang_sitaan_update') {
            await loadBarangSitaanForStudent(user);
            return;
        }
        if (event.key === 'kamtib_logs' || event.key === 'kamtib_violations' || event.key === 'kamtib_logs_update') {
            await loadStudentLogs(user);
            return;
        }
    });
}

function setupStudentVoiceForm(user) {
    const form = document.getElementById('studentVoiceForm');
    if (!form) return;

    const client = typeof window !== 'undefined' ? window.supabaseClient : null;
    const nameInput = document.getElementById('voiceStudentName');
    const nisInput = document.getElementById('voiceStudentNis');
    const classInput = document.getElementById('voiceStudentClass');
    const phoneInput = document.getElementById('voiceStudentPhone');
    const submitButton = document.getElementById('voiceSubmitButton');
    const status = document.getElementById('voiceSubmitStatus');
    const reportModeButtons = Array.from(form.querySelectorAll('[data-report-mode-button]'));
    const reportModePanels = Array.from(form.querySelectorAll('[data-report-mode-panel]'));
    const evidenceInput = document.getElementById('voiceEvidenceInput');
    const evidenceHint = document.getElementById('voiceEvidenceHint');
    const evidencePreview = document.getElementById('voiceEvidencePreview');
    const evidenceImage = document.getElementById('voiceEvidenceImage');
    const evidenceName = document.getElementById('voiceEvidenceName');
    const evidenceRemove = document.getElementById('voiceEvidenceRemove');
    const violationCategoryInput = document.getElementById('voiceViolationCategory');
    const violationSuggestions = document.getElementById('voiceViolationSuggestions');
    const violationDateInput = document.getElementById('voiceViolationDate');
    const targetStudentInput = document.getElementById('voiceTargetStudent');
    const targetStudentSuggestions = document.getElementById('voiceTargetStudentSuggestions');
    const targetStudentStack = document.getElementById('voiceTargetStudentStack');
    const bullyingStudentInput = document.getElementById('voiceInvolved');
    const bullyingStudentSuggestions = document.getElementById('voiceBullyingStudentSuggestions');
    const bullyingStudentStack = document.getElementById('voiceBullyingStudentStack');
    let evidencePreviewUrl = '';
    let reportStudents = [];
    let reportViolationTypes = [];
    const selectedReportStudents = [];
    const selectedBullyingStudents = [];
    let selectedReportViolation = '';
    let closeViolationSuggestions = () => {};
    let closeTargetStudentSuggestions = () => {};
    let closeBullyingStudentSuggestions = () => {};

    function setReportStatus(message, variant = '') {
        if (!status) return;
        status.classList.toggle('is-success', variant === 'success');
        status.textContent = message;
    }

    function normalizeReportSearch(value) {
        return String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
    }

    function getReportField(row, keys) {
        for (const key of keys) {
            const value = row && row[key];
            if (value != null && String(value).trim()) return String(value).trim();
        }
        return '';
    }

    function normalizeReportRows(result) {
        return Array.isArray(result) ? result : (result && Array.isArray(result.data) ? result.data : []);
    }

    function getReportStudentKey(student) {
        return `${student.nis || normalizeReportSearch(student.name)}|${normalizeReportSearch(student.className)}`;
    }

    function renderReportStudentStack(container, students, onRemove) {
        if (!container) return;
        container.replaceChildren();
        students.forEach(student => {
            const chip = document.createElement('div');
            chip.className = 'report-student-chip';
            chip.setAttribute('role', 'listitem');

            const name = document.createElement('span');
            name.className = 'report-student-chip-name';
            name.textContent = student.name;
            chip.appendChild(name);

            if (student.className) {
                const className = document.createElement('span');
                className.className = 'report-student-chip-class';
                className.textContent = student.className;
                chip.appendChild(className);
            }

            const remove = document.createElement('button');
            remove.className = 'report-student-chip-remove';
            remove.type = 'button';
            remove.title = `Hapus ${student.name}`;
            remove.setAttribute('aria-label', `Hapus ${student.name}`);
            remove.innerHTML = '<i class="fas fa-xmark" aria-hidden="true"></i>';
            remove.addEventListener('click', () => onRemove(student));
            chip.appendChild(remove);
            container.appendChild(chip);
        });
    }

    async function loadReportRows(method, localKeys) {
        let rows = [];
        try {
            if (typeof DBStorage !== 'undefined' && typeof DBStorage[method] === 'function') {
                rows = normalizeReportRows(await DBStorage[method]());
            }
        } catch (error) {
            console.warn(`[StudentReport] Gagal memuat ${method}:`, error && error.message ? error.message : error);
        }
        if (rows.length || typeof localStorage === 'undefined') return rows;
        for (const key of localKeys) {
            try {
                const raw = localStorage.getItem(key);
                const parsed = raw ? JSON.parse(raw) : [];
                rows = normalizeReportRows(parsed);
                if (rows.length) return rows;
            } catch (error) {
                console.warn(`[StudentReport] Cache ${key} tidak dapat dibaca:`, error && error.message ? error.message : error);
            }
        }
        return rows;
    }

    async function loadAllReportStudents() {
        const supabaseClient = typeof window !== 'undefined' ? window.supabaseClient : null;
        if (!supabaseClient || typeof supabaseClient.from !== 'function') {
            return loadReportRows('getStudents', ['kamtib_DATA_SISWA', 'kamtib_students']);
        }

        const pageSize = 500;
        let lastError = null;
        for (const columns of ['NIS,nama,kelas', '*']) {
            const rows = [];
            let failed = false;
            try {
                for (let start = 0; ; start += pageSize) {
                    let query = supabaseClient.from('DATA_SISWA').select(columns);
                    if (typeof query.order === 'function') query = query.order('NIS', { ascending: true });
                    if (typeof query.range !== 'function') {
                        throw new Error('Supabase tidak mendukung paginasi data siswa.');
                    }
                    const { data, error } = await query.range(start, start + pageSize - 1);
                    if (error) {
                        lastError = error;
                        failed = true;
                        break;
                    }
                    const page = Array.isArray(data) ? data : [];
                    rows.push(...page);
                    if (page.length < pageSize) break;
                }
            } catch (error) {
                lastError = error;
                failed = true;
            }
            if (!failed) return rows;
        }

        throw lastError || new Error('Data siswa Supabase tidak dapat dimuat.');
    }

    function setupReportAutocomplete(input, list, optionsProvider, onSelect, onInput) {
        if (!input || !list) return () => {};
        let matches = [];
        let activeIndex = -1;

        function close() {
            list.hidden = true;
            list.replaceChildren();
            input.setAttribute('aria-expanded', 'false');
            activeIndex = -1;
        }

        function choose(option) {
            onSelect(option);
            close();
        }

        function render() {
            const query = normalizeReportSearch(input.value);
            matches = optionsProvider()
                .filter(option => normalizeReportSearch(`${option.label} ${option.detail || ''}`).includes(query))
                .slice(0, 12);
            activeIndex = matches.length ? 0 : -1;
            list.replaceChildren();

            if (!matches.length) {
                const empty = document.createElement('li');
                empty.className = 'report-autocomplete-empty';
                empty.textContent = optionsProvider().length ? 'Tidak ada hasil yang cocok.' : 'Daftar belum tersedia.';
                list.appendChild(empty);
                list.hidden = false;
                input.setAttribute('aria-expanded', 'true');
                return;
            }

            matches.forEach((option, index) => {
                const item = document.createElement('li');
                item.className = 'report-autocomplete-option';
                item.setAttribute('role', 'option');
                item.setAttribute('aria-selected', String(index === activeIndex));
                item.dataset.index = String(index);
                const label = document.createElement('span');
                label.textContent = option.label;
                item.appendChild(label);
                if (option.detail) {
                    const detail = document.createElement('span');
                    detail.className = 'report-autocomplete-detail';
                    detail.textContent = option.detail;
                    item.appendChild(detail);
                }
                item.addEventListener('mousedown', event => event.preventDefault());
                item.addEventListener('click', () => choose(option));
                list.appendChild(item);
            });
            list.hidden = false;
            input.setAttribute('aria-expanded', 'true');
        }

        input.addEventListener('input', () => {
            onInput();
            render();
        });
        input.addEventListener('focus', render);
        input.addEventListener('keydown', event => {
            if (event.key === 'Escape') {
                close();
                return;
            }
            if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                if (list.hidden) {
                    render();
                    event.preventDefault();
                    return;
                }
                if (!matches.length) return;
                event.preventDefault();
                activeIndex = event.key === 'ArrowDown'
                    ? (activeIndex + 1) % matches.length
                    : (activeIndex - 1 + matches.length) % matches.length;
                Array.from(list.querySelectorAll('[role="option"]')).forEach((item, index) => {
                    item.classList.toggle('active', index === activeIndex);
                    item.setAttribute('aria-selected', String(index === activeIndex));
                });
            } else if (event.key === 'Enter' && !list.hidden && activeIndex >= 0) {
                event.preventDefault();
                choose(matches[activeIndex]);
            }
        });
        input.addEventListener('blur', () => setTimeout(close, 120));
        document.addEventListener('click', event => {
            if (event.target !== input && !list.contains(event.target)) close();
        });
        return close;
    }

    closeViolationSuggestions = setupReportAutocomplete(
        violationCategoryInput,
        violationSuggestions,
        () => reportViolationTypes.map(label => ({ label })),
        option => {
            selectedReportViolation = option.label;
            violationCategoryInput.value = option.label;
            violationCategoryInput.setCustomValidity('');
        },
        () => {
            selectedReportViolation = '';
            violationCategoryInput.setCustomValidity('');
        }
    );

    closeTargetStudentSuggestions = setupReportAutocomplete(
        targetStudentInput,
        targetStudentSuggestions,
        () => reportStudents.filter(student => !selectedReportStudents.some(selected => getReportStudentKey(selected) === getReportStudentKey(student))).map(student => ({
            label: student.name,
            detail: student.className ? `Kelas ${student.className}` : '',
            student
        })),
        option => {
            selectedReportStudents.push(option.student);
            targetStudentInput.value = '';
            targetStudentInput.setCustomValidity(selectedReportStudents.length ? '' : 'Pilih setidaknya satu siswa dari daftar.');
            renderReportStudentStack(targetStudentStack, selectedReportStudents, removeReportStudent);
        },
        () => {
            targetStudentInput.setCustomValidity(selectedReportStudents.length ? '' : '');
        }
    );

    function removeReportStudent(student) {
        const index = selectedReportStudents.findIndex(selected => getReportStudentKey(selected) === getReportStudentKey(student));
        if (index >= 0) selectedReportStudents.splice(index, 1);
        renderReportStudentStack(targetStudentStack, selectedReportStudents, removeReportStudent);
        targetStudentInput.setCustomValidity('');
    }

    closeBullyingStudentSuggestions = setupReportAutocomplete(
        bullyingStudentInput,
        bullyingStudentSuggestions,
        () => reportStudents.filter(student => !selectedBullyingStudents.some(selected => getReportStudentKey(selected) === getReportStudentKey(student))).map(student => ({
            label: student.name,
            detail: student.className ? `Kelas ${student.className}` : '',
            student
        })),
        option => {
            selectedBullyingStudents.push(option.student);
            bullyingStudentInput.value = '';
            bullyingStudentInput.setCustomValidity(selectedBullyingStudents.length ? '' : 'Pilih setidaknya satu siswa dari daftar.');
            renderReportStudentStack(bullyingStudentStack, selectedBullyingStudents, removeBullyingStudent);
        },
        () => {
            bullyingStudentInput.setCustomValidity(selectedBullyingStudents.length ? '' : '');
        }
    );

    function removeBullyingStudent(student) {
        const index = selectedBullyingStudents.findIndex(selected => getReportStudentKey(selected) === getReportStudentKey(student));
        if (index >= 0) selectedBullyingStudents.splice(index, 1);
        renderReportStudentStack(bullyingStudentStack, selectedBullyingStudents, removeBullyingStudent);
        bullyingStudentInput.setCustomValidity('');
    }

    async function loadReportOptions() {
        const [studentRows, violationRows] = await Promise.all([
            loadAllReportStudents(),
            loadReportRows('getViolations', ['kamtib_DATA_POIN_PELANGGARAN', 'kamtib_violations'])
        ]);
        const reporterNis = String(user.nis || '').trim();
        const reporterName = normalizeReportSearch(user.name);
        const seenStudents = new Set();
        reportStudents = studentRows.map(row => {
            const name = getReportField(row, ['name', 'Nama', 'nama', 'NAMA', 'student_name', 'studentName', 'nama_siswa', 'namaSiswa', 'full_name', 'fullName']);
            const className = getReportField(row, ['class', 'Kelas', 'kelas', 'KELAS', 'grade', 'kelas_siswa', 'kelasSiswa', 'KELAS_SISWA']);
            const nis = getReportField(row, ['NIS', 'nis', 'nis_siswa', 'student_nis', 'studentId']);
            return { name, className, nis };
        }).filter(student => {
            if (!student.name) return false;
            if (reporterNis && student.nis === reporterNis) return false;
            if (!student.nis && normalizeReportSearch(student.name) === reporterName) return false;
            const key = `${student.nis || normalizeReportSearch(student.name)}|${normalizeReportSearch(student.className)}`;
            if (seenStudents.has(key)) return false;
            seenStudents.add(key);
            return true;
        }).sort((left, right) => left.name.localeCompare(right.name, 'id') || left.className.localeCompare(right.className, 'id'));

        const seenViolations = new Set();
        reportViolationTypes = violationRows.map(row => getReportField(row, [
            'name', 'jenis_pelanggaran', 'jenisPelanggaran', 'pelanggaran', 'Pelanggaran', 'PELANGGARAN', 'jenis', 'Nama'
        ])).filter(name => {
            const key = normalizeReportSearch(name);
            if (!key || seenViolations.has(key)) return false;
            seenViolations.add(key);
            return true;
        }).sort((left, right) => left.localeCompare(right, 'id'));

        violationCategoryInput.placeholder = reportViolationTypes.length ? 'Cari jenis pelanggaran...' : 'Daftar jenis belum tersedia';
        targetStudentInput.placeholder = reportStudents.length ? 'Cari nama siswa...' : 'Daftar siswa belum tersedia';
        bullyingStudentInput.placeholder = reportStudents.length ? 'Cari nama siswa...' : 'Daftar siswa belum tersedia';
    }

    loadReportOptions().catch(error => {
        console.error('[StudentReport] Gagal menyiapkan pilihan laporan:', error);
        if (violationCategoryInput) violationCategoryInput.placeholder = 'Daftar jenis belum tersedia';
        if (targetStudentInput) targetStudentInput.placeholder = 'Daftar siswa belum tersedia';
        if (bullyingStudentInput) bullyingStudentInput.placeholder = 'Daftar siswa belum tersedia';
    });

    function setReportMode(mode) {
        form.dataset.reportMode = mode;
        reportModeButtons.forEach(button => {
            button.setAttribute('aria-pressed', String(button.dataset.reportModeButton === mode));
        });
        reportModePanels.forEach(panel => {
            const isActive = panel.dataset.reportModePanel === mode;
            panel.hidden = !isActive;
            panel.querySelectorAll('input, select, textarea').forEach(field => {
                field.disabled = !isActive;
            });
        });
        if (mode !== 'pelanggaran') {
            violationCategoryInput?.setCustomValidity('');
            targetStudentInput?.setCustomValidity('');
            closeViolationSuggestions();
            closeTargetStudentSuggestions();
        } else {
            bullyingStudentInput?.setCustomValidity('');
            closeBullyingStudentSuggestions();
        }
        setReportStatus('');
    }

    reportModeButtons.forEach(button => {
        button.addEventListener('click', () => setReportMode(button.dataset.reportModeButton));
    });
    setReportMode('pelanggaran');

    function clearEvidenceSelection() {
        if (evidencePreviewUrl) URL.revokeObjectURL(evidencePreviewUrl);
        evidencePreviewUrl = '';
        if (evidenceInput) {
            evidenceInput.value = '';
            evidenceInput.setCustomValidity('');
        }
        if (evidenceImage) evidenceImage.removeAttribute('src');
        if (evidenceName) evidenceName.textContent = '';
        if (evidencePreview) evidencePreview.hidden = true;
        if (evidenceHint) evidenceHint.textContent = 'JPG, PNG, atau WebP. Maksimal 5 MB.';
    }

    if (evidenceInput) {
        evidenceInput.addEventListener('change', () => {
            const file = evidenceInput.files?.[0];
            evidenceInput.setCustomValidity('');
            if (evidencePreviewUrl) URL.revokeObjectURL(evidencePreviewUrl);
            evidencePreviewUrl = '';
            if (evidenceImage) evidenceImage.removeAttribute('src');
            if (evidenceName) evidenceName.textContent = '';
            if (evidencePreview) evidencePreview.hidden = true;
            if (!file) {
                clearEvidenceSelection();
                return;
            }
            if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
                evidenceInput.setCustomValidity('Pilih gambar JPG, PNG, atau WebP.');
                if (evidenceHint) evidenceHint.textContent = 'Format file tidak didukung. Pilih JPG, PNG, atau WebP.';
                evidenceInput.reportValidity();
                return;
            }
            if (file.size > 5 * 1024 * 1024) {
                evidenceInput.setCustomValidity('Ukuran gambar maksimal 5 MB.');
                if (evidenceHint) evidenceHint.textContent = 'Ukuran gambar melebihi 5 MB.';
                evidenceInput.reportValidity();
                return;
            }
            evidencePreviewUrl = URL.createObjectURL(file);
            if (evidenceImage) evidenceImage.src = evidencePreviewUrl;
            if (evidenceName) evidenceName.textContent = file.name;
            if (evidencePreview) evidencePreview.hidden = false;
            if (evidenceHint) evidenceHint.textContent = `${(file.size / (1024 * 1024)).toFixed(2)} MB dipilih.`;
        });
    }
    evidenceRemove?.addEventListener('click', clearEvidenceSelection);

    if (nameInput) nameInput.value = String(user.name || '').trim();
    if (nisInput) nisInput.value = String(user.nis || '').trim();
    if (classInput) classInput.value = String(user.class || '').trim();

    form.addEventListener('submit', async event => {
        event.preventDefault();
        const isViolationReport = form.dataset.reportMode === 'pelanggaran';
        if (isViolationReport) {
            violationCategoryInput.setCustomValidity(selectedReportViolation ? '' : 'Pilih jenis pelanggaran dari daftar.');
            targetStudentInput.setCustomValidity(selectedReportStudents.length ? '' : 'Pilih setidaknya satu siswa dari daftar.');
        } else {
            bullyingStudentInput.setCustomValidity(selectedBullyingStudents.length ? '' : 'Pilih setidaknya satu nama perundung dari daftar siswa.');
        }
        if (!form.reportValidity()) return;

        if (!client?.auth) {
            setReportStatus('Layanan laporan belum tersedia. Silakan hubungi petugas sekolah.');
            return;
        }

        submitButton.disabled = true;
        setReportStatus('Mengirim laporan...');
        let submissionStage = 'session';
        let evidencePath = '';
        try {
            const { data: authData, error: authError } = await client.auth.getUser();
            const authUserId = authData?.user?.id;
            if (authError || !authUserId || (user.supabaseUserId && authUserId !== user.supabaseUserId)) {
                throw new Error('Sesi akun tidak valid. Silakan masuk kembali.');
            }

            const reportId = crypto.randomUUID();
            const evidenceFile = evidenceInput?.files?.[0] || null;
            if (evidenceFile) {
                submissionStage = 'storage';
                evidencePath = await uploadSmansaVoiceEvidence(client, evidenceFile, authUserId, reportId);
            }
            submissionStage = 'database';
            const { error: insertError } = await client.from('RESPON_SMANSA_BERSUARA').insert({
                id: reportId,
                id_laporan: reportId,
                responder_user_id: authUserId,
                kelas: String(user.class || '').trim(),
                NIS: String(user.nis || '').trim(),
                nama_siswa: String(user.name || '').trim(),
                jenis_laporan: isViolationReport
                    ? `Pelanggaran siswa: ${selectedReportViolation}`
                    : document.getElementById('voiceCategory').value.trim(),
                waktu: isViolationReport
                    ? new Date(`${violationDateInput.value}T12:00:00`).toISOString()
                    : new Date(document.getElementById('voiceIncidentAt').value).toISOString(),
                lokasi: isViolationReport ? 'Tidak dicantumkan' : document.getElementById('voiceLocation').value.trim(),
                pihak: isViolationReport
                    ? selectedReportStudents.map(student => `${student.name}${student.className ? ` (${student.className})` : ''}`).join('; ')
                    : selectedBullyingStudents.map(student => `${student.name}${student.className ? ` (${student.className})` : ''}`).join('; '),
                kronologi: isViolationReport
                    ? `Laporan pelanggaran siswa: ${selectedReportStudents.map(student => student.name).join(', ')} dilaporkan melakukan ${selectedReportViolation}.`
                    : document.getElementById('voiceDescription').value.trim(),
                keterangan_tambahan: document.getElementById('voiceNote').value.trim() || null,
                handphone: phoneInput.value.replace(/\D/g, ''),
                foto_bukti: evidencePath || null
            });
            if (insertError) throw insertError;

            form.reset();
            selectedReportStudents.length = 0;
            selectedBullyingStudents.length = 0;
            selectedReportViolation = '';
            renderReportStudentStack(targetStudentStack, selectedReportStudents, removeReportStudent);
            renderReportStudentStack(bullyingStudentStack, selectedBullyingStudents, removeBullyingStudent);
            violationCategoryInput.setCustomValidity('');
            targetStudentInput.setCustomValidity('');
            bullyingStudentInput.setCustomValidity('');
            closeViolationSuggestions();
            closeTargetStudentSuggestions();
            closeBullyingStudentSuggestions();
            if (nameInput) nameInput.value = String(user.name || '').trim();
            if (nisInput) nisInput.value = String(user.nis || '').trim();
            if (classInput) classInput.value = String(user.class || '').trim();
            clearEvidenceSelection();
            setReportStatus(isViolationReport
                ? 'Terima kasih sudah mengirim laporan pelanggaran dan ikut menjaga ketertiban siswa di SMA Negeri 1 Singaraja.'
                : 'Terima kasih sudah mengirim laporan. Data Anda aman dan akan segera ditindaklanjuti.', 'success');
        } catch (error) {
            console.error(`Pengiriman Laporan Siswa gagal pada tahap ${submissionStage}:`, error);
            if (evidencePath) {
                try {
                    await client.storage.from(STUDENT_VOICE_EVIDENCE_BUCKET).remove([evidencePath]);
                } catch (cleanupError) {
                    console.warn('Gagal membersihkan foto bukti yang tidak terhubung ke laporan:', cleanupError);
                }
            }
            const errorDetail = `${error.code || ''} ${error.statusCode || ''} ${error.message || ''}`.toLowerCase();
            let failureMessage = 'Laporan belum berhasil dikirim. Periksa koneksi atau hubungi petugas sekolah.';
            if (error.message === 'Sesi akun tidak valid. Silakan masuk kembali.') {
                failureMessage = error.message;
            } else if (submissionStage === 'storage' && (error.statusCode === 403 || /row-level security|permission denied|unauthorized/.test(errorDetail))) {
                failureMessage = 'Akses upload foto ditolak. Admin perlu menjalankan Notes/SMANSA_BERSUARA_IMAGE_SETUP.sql di Supabase.';
            } else if (submissionStage === 'storage') {
                failureMessage = error.message || 'Foto bukti belum berhasil diunggah.';
            } else if (submissionStage === 'database' && (error.status === 403 || error.statusCode === 403 || /42501|row-level security|permission denied/.test(errorDetail))) {
                failureMessage = 'Akses kirim laporan ditolak Supabase (403). Admin perlu menerapkan policy RLS untuk fitur Laporan Siswa pada Notes/SMANSA_BERSUARA_SUPABASE.sql.';
            } else if (submissionStage === 'database' && /foto_bukti/.test(errorDetail)) {
                failureMessage = 'Kolom foto bukti belum tersedia. Admin perlu menjalankan Notes/SMANSA_BERSUARA_IMAGE_SETUP.sql di Supabase.';
            } else if (submissionStage === 'database' && error.code === '23514' && /smansa_bersuara_responses_status_check/.test(errorDetail)) {
                failureMessage = 'Supabase masih memiliki constraint status lama pada tabel laporan. Jalankan ulang Notes/SMANSA_BERSUARA_SUPABASE.sql di SQL Editor.';
            } else if (submissionStage === 'database' && /does not exist|schema cache|permission denied|row-level security|42501|42p01/.test(errorDetail)) {
                failureMessage = 'Database laporan belum siap. Hubungi admin sekolah untuk menerapkan konfigurasi Laporan Siswa.';
            }
            setReportStatus(failureMessage);
        } finally {
            submitButton.disabled = false;
        }
    });
}

async function uploadSmansaVoiceEvidence(client, file, userId, reportId) {
    const extensionByType = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
    const extension = extensionByType[file.type];
    if (!extension) throw new Error('Pilih gambar JPG, PNG, atau WebP.');
    if (file.size > 5 * 1024 * 1024) throw new Error('Ukuran gambar maksimal 5 MB.');

    const path = `${userId}/${reportId}/${crypto.randomUUID()}.${extension}`;
    const { error } = await client.storage.from(STUDENT_VOICE_EVIDENCE_BUCKET).upload(path, file, {
        contentType: file.type,
        upsert: false
    });
    if (error) throw error;
    return path;
}

async function loadBarangSitaanForStudent(user) {
    try {
        let barangList = await fetchStudentTable('DATA_BARANG_SITAAN').catch(() => []);

        // Supabase is authoritative; localStorage is only an offline fallback.
        if (!barangList.length && typeof DBStorage !== 'undefined' && typeof DBStorage.getBarangSitaan === 'function') {
            try {
                const dbData = await DBStorage.getBarangSitaan();
                if (Array.isArray(dbData)) {
                    barangList = dbData;
                } else if (dbData && typeof dbData === 'object') {
                    barangList = Object.values(dbData);
                }
            } catch (dbErr) {
                console.warn('DBStorage.getBarangSitaan fallback failed:', dbErr && dbErr.message ? dbErr.message : dbErr);
            }
        }

        if (!barangList.length) {
            barangList = await fetchStudentTable('DATA_BARANG_SITAAN');
        }

        if (!barangList.length) {
            const stored = localStorage.getItem('kamtib_barang_sitaan');
            try {
                const parsed = stored ? JSON.parse(stored) : [];
                barangList = Array.isArray(parsed) ? parsed : Object.values(parsed || {});
            } catch (e) {
                barangList = [];
            }
        }

        if (!Array.isArray(barangList)) barangList = [];
        barangList = barangList.map(normalizeStudentBarang).filter(Boolean);
        localStorage.setItem('kamtib_barang_sitaan', JSON.stringify(barangList));

        // Filter barang sitaan hanya untuk siswa yang login
        const matchingBarang = barangList.filter(barang => {
            if (!barang) return false;
            const barangNis = String(barang.nis || barang.student_nis || '').trim();
            const userNis = String(user.nis || '').trim();
            const barangName = String(barang.namaSiswa || barang.nama || barang.student_name || '').trim().toLowerCase();
            const userName = String(user.name || '').trim().toLowerCase();
            const matchesStudent = (barangNis && userNis && barangNis === userNis) || (barangName && barangName === userName);
            return matchesStudent && barang.status !== 'Dikembalikan';
        });
        barangSitaanData = await Promise.all(matchingBarang.map(async barang => ({
            ...barang,
            foto: await resolveStudentBarangPhotoUrl(barang)
        })));

        displayBarangSitaanReminder();
    } catch (error) {
        console.error('loadBarangSitaanForStudent failed:', error);
        displayBarangSitaanReminder();
    }
}

async function fetchStudentTable(table) {
    const url = typeof window !== 'undefined' ? window.SUPABASE_URL : '';
    const key = typeof window !== 'undefined' ? (window.SUPABASE_ANON_KEY || window.SUPABASE_PUBLISHABLE_KEY) : '';
    if (!url || !key || typeof fetch !== 'function') return [];
    const columns = table === 'DATA_BARANG_SITAAN'
        ? '*'
        : table === 'DATA_PELANGGARAN'
            ? 'id,tanggal,nama,kelas,pelanggaran,poin,guru_wali,wali_kelas,status,petugas,catatan'
            : '*';
    const pageSize = 500;
    const rows = [];
    for (let offset = 0; ; offset += pageSize) {
        const query = new URLSearchParams({
            select: columns,
            ...(table === 'DATA_PELANGGARAN' ? { order: 'id.asc' } : {}),
            limit: String(pageSize),
            offset: String(offset)
        });
        const response = await fetch(`${url}/rest/v1/${encodeURIComponent(table)}?${query}`, {
            headers: { apikey: key, Authorization: `Bearer ${key}` }
        });
        const data = await response.json().catch(() => []);
        if (!response.ok) throw new Error(data?.message || `Supabase REST ${response.status}`);
        const page = Array.isArray(data) ? data : [];
        rows.push(...page);
        if (page.length < pageSize) break;
    }
    return rows;
}

function resolveStudentBarangPhoto(value) {
    const photo = String(value || '').trim();
    if (!photo || /^https?:\/\//i.test(photo) || photo.startsWith('data:image') || photo.startsWith('blob:')) return photo;
    const path = photo.includes('/') ? photo : `${STUDENT_BARANG_FOLDER}/${photo}`;
    const client = typeof window !== 'undefined' ? window.supabaseClient : null;
    if (client?.storage?.from) {
        const result = client.storage.from(STUDENT_BARANG_BUCKET).getPublicUrl(path);
        if (result?.data?.publicUrl) return result.data.publicUrl;
    }
    const baseUrl = typeof window !== 'undefined' ? window.SUPABASE_URL : '';
    return baseUrl ? `${baseUrl}/storage/v1/object/public/${STUDENT_BARANG_BUCKET}/${path}` : photo;
}

function sanitizeStudentBarangPhotoPart(value) {
    try {
        return String(value || '')
            .normalize('NFKD')
            .replace(/\p{Diacritic}/gu, '')
            .replace(/[^0-9A-Za-z_-]+/g, '')
            .trim();
    } catch (error) {
        return String(value || '').replace(/[^0-9A-Za-z_-]+/g, '').trim();
    }
}

function buildStudentBarangPhotoUrl(item) {
    if (!item || typeof item !== 'object') return '';

    const storedPhoto = item.foto || item.photo || item.foto_url || item.photo_url;
    if (storedPhoto) return resolveStudentBarangPhoto(storedPhoto);

    const studentName = item.namaSiswa || item.nama_siswa || item.nama || item.student_name || '';
    const studentClass = item.kelasSiswa || item.kelas || item.Kelas || item.class || '';
    const dateValue = item.tanggal || item.date || '';
    const dateMatch = String(dateValue).match(/^(\d{4})-(\d{2})-(\d{2})/) ||
        String(dateValue).match(/^(\d{2})[/-](\d{2})[/-](\d{4})/);
    if (!studentName || !studentClass || !dateMatch) return '';

    const isIsoDate = dateMatch[1].length === 4;
    const year = isIsoDate ? dateMatch[1] : dateMatch[3];
    const day = isIsoDate ? dateMatch[3] : dateMatch[1];
    const month = dateMatch[2];
    const prefix = `${sanitizeStudentBarangPhotoPart(studentName)}_${sanitizeStudentBarangPhotoPart(studentClass)}_${day}${month}${year}`;
    return resolveStudentBarangPhoto(`${STUDENT_BARANG_FOLDER}/${prefix}.jpg`);
}

async function getAccessibleStudentBarangPhoto(value) {
    const photo = String(value || '').trim();
    if (!photo || photo.startsWith('data:image') || photo.startsWith('blob:')) return photo;

    const baseUrl = typeof window !== 'undefined' ? window.SUPABASE_URL : '';
    let path = photo;
    if (/^https?:\/\//i.test(photo)) {
        if (!baseUrl || !photo.startsWith(baseUrl)) return photo;
        const storagePath = photo.match(/\/storage\/v1\/object\/(?:public|sign|authenticated)\/([^/]+)\/(.+)$/i);
        if (!storagePath || storagePath[1] !== STUDENT_BARANG_BUCKET) return photo;
        path = storagePath[2].split('?')[0];
    }

    path = path
        .replace(/^\/+/, '')
        .replace(new RegExp(`^storage/v1/object/(?:public|sign|authenticated)/${STUDENT_BARANG_BUCKET}/`, 'i'), '')
        .replace(new RegExp(`^${STUDENT_BARANG_BUCKET}/`, 'i'), '');
    if (!path.includes('/')) path = `${STUDENT_BARANG_FOLDER}/${path}`;

    const client = typeof window !== 'undefined' ? window.supabaseClient : null;
    const storage = client?.storage?.from?.(STUDENT_BARANG_BUCKET);
    if (!storage) return resolveStudentBarangPhoto(photo);

    if (typeof storage.createSignedUrl === 'function') {
        try {
            const result = await storage.createSignedUrl(path, 3600);
            if (!result?.error && result?.data?.signedUrl) return result.data.signedUrl;
        } catch (error) {
            console.warn('URL foto barang siswa gagal dibuat:', error && error.message ? error.message : error);
        }
    }
    return resolveStudentBarangPhoto(path);
}

async function findStoredStudentBarangPhoto(item) {
    const guessedPhoto = buildStudentBarangPhotoUrl({ ...item, foto: null, photo: null, foto_url: null, photo_url: null });
    if (!guessedPhoto) return '';

    const studentName = item.namaSiswa || item.nama_siswa || item.nama || item.student_name || '';
    const studentClass = item.kelasSiswa || item.kelas || item.Kelas || item.class || '';
    const dateValue = String(item.tanggal || item.date || '');
    const dateMatch = dateValue.match(/^(\d{4})-(\d{2})-(\d{2})/) ||
        dateValue.match(/^(\d{2})[/-](\d{2})[/-](\d{4})/);
    if (!dateMatch) return '';

    const isIsoDate = dateMatch[1].length === 4;
    const year = isIsoDate ? dateMatch[1] : dateMatch[3];
    const day = isIsoDate ? dateMatch[3] : dateMatch[1];
    const month = dateMatch[2];
    const prefix = `${sanitizeStudentBarangPhotoPart(studentName)}_${sanitizeStudentBarangPhotoPart(studentClass)}_`;
    const expectedDate = `${day}${month}${year}`;
    const folders = [...new Set([STUDENT_BARANG_FOLDER, year])];
    const client = typeof window !== 'undefined' ? window.supabaseClient : null;
    if (!client?.storage?.from) return '';

    const storage = client.storage.from(STUDENT_BARANG_BUCKET);
    for (const folder of folders) {
        try {
            const result = await storage.list(folder, { search: prefix, limit: 100 });
            if (result?.error || !Array.isArray(result?.data)) continue;
            const matchingFiles = result.data
                .filter(file => file && file.name && file.name.startsWith(prefix) && /\.(?:jpe?g|png|webp)$/i.test(file.name))
                .sort((left, right) => {
                    const recordId = sanitizeStudentBarangPhotoPart(item.id);
                    const leftMatchesId = Boolean(recordId) && left.name.includes(`_${recordId}.`);
                    const rightMatchesId = Boolean(recordId) && right.name.includes(`_${recordId}.`);
                    if (leftMatchesId !== rightMatchesId) return leftMatchesId ? -1 : 1;

                    const expectedName = `${prefix}${expectedDate}.jpg`;
                    const leftMatchesDate = left.name === expectedName || left.name.startsWith(`${expectedName.slice(0, -4)}_`);
                    const rightMatchesDate = right.name === expectedName || right.name.startsWith(`${expectedName.slice(0, -4)}_`);
                    if (leftMatchesDate !== rightMatchesDate) return leftMatchesDate ? -1 : 1;

                    const targetTime = Number(item.id);
                    const leftModified = Date.parse(left.metadata?.lastModified || '');
                    const rightModified = Date.parse(right.metadata?.lastModified || '');
                    if (Number.isFinite(targetTime) && targetTime > 1e12 && Number.isFinite(leftModified) && Number.isFinite(rightModified)) {
                        const leftDistance = Math.abs(leftModified - targetTime);
                        const rightDistance = Math.abs(rightModified - targetTime);
                        if (leftDistance !== rightDistance) return leftDistance - rightDistance;
                    }
                    return String(right.metadata?.lastModified || '').localeCompare(String(left.metadata?.lastModified || ''));
                });
            if (!matchingFiles.length) continue;

            return `${folder}/${matchingFiles[0].name}`;
        } catch (error) {
            console.warn('Pencarian foto barang siswa gagal:', error && error.message ? error.message : error);
        }
    }
    return '';
}

async function resolveStudentBarangPhotoUrl(item) {
    const storedPhoto = item.foto || item.photo || item.foto_url || item.photo_url;
    const guessedPhoto = buildStudentBarangPhotoUrl({ ...item, foto: null, photo: null, foto_url: null, photo_url: null });
    const referenceIsGuessed = storedPhoto && guessedPhoto && resolveStudentBarangPhoto(storedPhoto) === guessedPhoto;
    const photo = storedPhoto && !referenceIsGuessed
        ? storedPhoto
        : (await findStoredStudentBarangPhoto(item)) || storedPhoto;
    return getAccessibleStudentBarangPhoto(photo);
}

function normalizeStudentBarang(item) {
    if (!item || typeof item !== 'object') return null;
    return {
        ...item,
        namaSiswa: item.namaSiswa || item.nama_siswa || item.nama || item.student_name || '',
        nis: item.nis || item.student_nis || item.student_id || '',
        kelasSiswa: item.kelasSiswa || item.kelas || item.Kelas || item.class || '',
        jenisBarang: item.jenisBarang || item.barang_sitaan || item.item_name || item.barang || '',
        foto: buildStudentBarangPhotoUrl(item),
        catatan_eksternal: item.catatan_eksternal || item.keteranganExternal || item.keterangan_external || '',
        batas: item.batas || item.batasWaktuPengambilan || item.batas_waktu_pengambilan || '',
        keteranganExternal: item.catatan_eksternal || item.keteranganExternal || item.keterangan_external || '',
        batasWaktuPengambilan: item.batas || item.batasWaktuPengambilan || item.batas_waktu_pengambilan || '',
        status: item.status || 'Disita'
    };
}

function showStudentBarangPhoto(imageUrl, title) {
    const modal = document.getElementById('studentBarangPhotoModal');
    const img = document.getElementById('studentBarangPhotoImage');
    const label = document.getElementById('studentBarangPhotoTitle');

    if (!modal || !img || !label) return;

    label.textContent = title || 'Foto Barang';
    img.src = imageUrl || '';
    img.alt = title || 'Foto Barang';
    modal.classList.add('show');
    document.body.style.overflow = 'hidden';
}

function closeStudentBarangPhotoModal() {
    const modal = document.getElementById('studentBarangPhotoModal');
    if (modal) {
        modal.classList.remove('show');
        document.body.style.overflow = '';
    }
}

document.addEventListener('keydown', function (event) {
    if (event.key === 'Escape') {
        closeStudentBarangPhotoModal();
    }
});

function displayBarangSitaanReminder() {
    const container = document.getElementById('barangSitaanReminder');
    if (!container) return;

    if (barangSitaanData.length === 0) {
        container.innerHTML = `
            <div style="padding: 40px 20px; text-align: center; color: var(--text-gray);">
                <i class="fas fa-check-circle" style="font-size: 48px; color: #10b981; margin-bottom: 16px;"></i>
                <p style="margin: 0;">Tidak ada barang sitaan atas nama Anda</p>
            </div>
        `;
        return;
    }

    // Create table for barang sitaan
    let tableHTML = `
        <div class="table-responsive">
            <table class="table" style="margin-bottom: 0;">
                <thead>
                    <tr>
                        <th>Nama Barang</th>
                        <th>Foto Barang</th>
                        <th>Keterangan</th>
                        <th>Batas Waktu Pengambilan</th>
                    </tr>
                </thead>
                <tbody>
    `;

    barangSitaanData.forEach(barang => {
        const dueDate = barang.batas ? new Date(barang.batas) : null;
        const batasWaktu = dueDate && !Number.isNaN(dueDate.getTime())
            ? dueDate.toLocaleString('id-ID', {
                day: '2-digit', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false
            })
            : '-';
        
        const keteranganExternal = barang.catatan_eksternal || '<em style="color: var(--text-light);">Tidak ada keterangan</em>';
        const fotoBarang = barang.foto
            ? `<button type="button" style="display: inline-flex; align-items: center; gap: 8px; padding: 8px 10px; border: 1px solid #d1d5db; border-radius: 8px; background: #f8fafc; cursor: pointer; color: #0f1d3d;" onclick="showStudentBarangPhoto('${barang.foto.replace(/'/g, "\\'")}', '${(barang.jenisBarang || 'Foto Barang').replace(/'/g, "\\'")}')"><i class="fas fa-image" style="font-size: 16px;"></i><span style="font-size: 13px;">Lihat Foto</span></button>`
            : '<span style="color: var(--text-light);">Tidak ada foto</span>';
        
        tableHTML += `
            <tr>
                <td style="font-weight: 600; color: #0f1d3d;">${barang.jenisBarang || '-'}</td>
                <td>${fotoBarang}</td>
                <td>${keteranganExternal}</td>
                <td>
                    <div style="font-weight: 600; color: #f59e0b;">
                        ${batasWaktu}
                    </div>
                </td>
            </tr>
        `;
    });

    tableHTML += `
                </tbody>
            </table>
        </div>
    `;

    container.innerHTML = tableHTML;
}

window.addEventListener('DOMContentLoaded', initStudentPage);
