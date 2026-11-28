(function () {
    const REPORT_TABLE = 'RESPON_SMANSA_BERSUARA';
    const REVIEW_TABLE = 'REVIEW_SMANSA_BERSUARA';
    const REPORT_STATUS_OPTIONS = [
        { value: 'Baru', label: 'Belum' },
        { value: 'Ditindaklanjuti', label: 'Sedang' },
        { value: 'Selesai', label: 'Selesai' }
    ];

    function getReportStatusLabel(status) {
        const value = String(status || 'Baru').trim().toLowerCase();
        if (value === 'selesai') return 'Selesai';
        if (value === 'ditinjau' || value === 'ditindaklanjuti' || value === 'sedang') return 'Sedang';
        return 'Belum';
    }

    function escapeHtml(value) {
        return String(value ?? '').replace(/[&<>"']/g, character => ({
            '&': '&amp;',
            '<': '&lt;',
            '>': '&gt;',
            '"': '&quot;',
            "'": '&#39;'
        })[character]);
    }

    function formatDate(value) {
        const date = value ? new Date(value) : null;
        return date && !Number.isNaN(date.getTime())
            ? date.toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' })
            : '-';
    }

    function getClientAndUser() {
        const client = window.supabaseClient;
        let account = {};
        try {
            account = JSON.parse(localStorage.getItem('kamtib_user') || '{}');
        } catch (error) {
            console.warn('Data akun laporan tidak dapat dibaca:', error);
        }
        return { client, account };
    }

    async function getAuthenticatedUser(client, account) {
        if (!client?.auth) throw new Error('Supabase belum siap.');
        const { data, error } = await client.auth.getUser();
        if (error || !data?.user?.id) throw new Error('Sesi Supabase tidak valid. Silakan masuk kembali.');
        if (account.supabaseUserId && account.supabaseUserId !== data.user.id) {
            throw new Error('Sesi akun tidak sesuai. Silakan masuk kembali.');
        }
        return data.user;
    }

    function installStyles() {
        if (document.getElementById('smansaVoiceReviewStyles')) return;
        const style = document.createElement('style');
        style.id = 'smansaVoiceReviewStyles';
        style.textContent = `
            .voice-review-inbox { margin-bottom: 24px; }
            .voice-review-header, .voice-review-controls, .voice-review-meta { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
            .voice-review-controls { margin: 14px 0; }
            .voice-review-list { display: grid; gap: 12px; }
            .voice-review-item { border: 1px solid var(--border-light); border-radius: 8px; background: #fff; box-shadow: 0 2px 8px rgba(15, 23, 42, 0.04); }
            .voice-review-item summary { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 14px; padding: 14px 16px; cursor: pointer; list-style: none; }
            .voice-review-item summary::-webkit-details-marker { display: none; }
            .voice-review-item summary::after { content: '+'; margin-left: auto; color: var(--text-gray); font-size: 1.2rem; }
            .voice-review-item[open] summary::after { content: '-'; }
            .voice-review-title { min-width: 180px; flex: 1; font-weight: 600; }
            .voice-review-status { padding: 5px 9px; border-radius: 999px; background: #f1f5f9; color: #334155; font-size: 0.82rem; font-weight: 600; }
            .voice-review-body { padding: 0 16px 16px; border-top: 1px solid #eef2f6; }
            .voice-review-details { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px 16px; margin: 14px 0; padding: 14px; background: #f8fafc; border-radius: 6px; }
            .voice-review-details p { margin: 0; overflow-wrap: anywhere; }
            .voice-review-details .voice-review-wide { grid-column: 1 / -1; }
            .voice-review-history { display: grid; gap: 10px; margin: 14px 0; }
            .voice-review-reply { padding: 10px 12px; border-left: 3px solid #1e3a5f; background: #f8fafc; }
            .voice-review-reply p { margin: 6px 0 0; white-space: pre-wrap; overflow-wrap: anywhere; }
            .voice-review-evidence { display: inline-flex; align-items: center; gap: 7px; margin: 4px 0 12px; }
            .voice-review-form { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); align-items: end; gap: 12px; margin-top: 14px; }
            .voice-review-form .form-group { margin: 0; }
            .voice-review-form .form-group:nth-child(2) { grid-column: 1 / -1; }
            .voice-review-form .btn { grid-column: 1 / -1; justify-content: center; }
            .voice-review-form textarea { min-height: 84px; }
            .voice-review-empty { padding: 24px 12px; text-align: center; color: var(--text-gray); }
            .voice-student-responses { margin-top: 24px; padding-top: 20px; border-top: 1px solid var(--border-light); }
            .voice-student-response { padding: 14px 0; border-bottom: 1px solid var(--border-light); }
            .voice-student-response:last-child { border-bottom: 0; }
            .voice-student-response p { margin: 8px 0 0; white-space: pre-wrap; overflow-wrap: anywhere; }
            @media (max-width: 700px) {
                .voice-review-header, .voice-review-controls { align-items: stretch; flex-direction: column; }
                .voice-review-details { grid-template-columns: 1fr; }
                .voice-review-details .voice-review-wide { grid-column: auto; }
                .voice-review-form { grid-template-columns: 1fr; }
                .voice-review-form .btn { width: 100%; justify-content: center; }
                .voice-review-item summary { align-items: flex-start; }
            }
        `;
        document.head.appendChild(style);
    }

    function responseHistoryMarkup(review) {
        if (!review) return '<p class="voice-review-empty">Belum ada tanggapan.</p>';
        return `
            <div class="voice-review-reply">
                <div class="voice-review-meta">
                    <strong>${escapeHtml(getReportStatusLabel(review.status))}</strong>
                    <time>${escapeHtml(review.jadwal_konseling ? `Konseling: ${formatDate(review.jadwal_konseling)}` : '')}</time>
                </div>
                <p>${escapeHtml(review.keterangan || 'Belum ada keterangan.')}</p>
            </div>
        `;
    }

    async function loadReviews(client, reportIds) {
        if (!reportIds.length) return new Map();
        const { data, error } = await client.from(REVIEW_TABLE)
            .select('user_id,nama_siswa,status,jadwal_konseling,keterangan')
            .in('user_id', reportIds);
        if (error) throw error;
        return new Map((data || []).map(review => [review.user_id, review]));
    }

    function getRowValue(row, keys) {
        if (!row || typeof row !== 'object') return '';
        const normalized = {};
        Object.entries(row).forEach(([key, value]) => {
            normalized[String(key).toLowerCase().replace(/[^a-z0-9]/g, '')] = value;
        });
        for (const key of keys) {
            const value = normalized[String(key).toLowerCase().replace(/[^a-z0-9]/g, '')];
            if (value !== undefined && value !== null && String(value).trim()) return String(value).trim();
        }
        return '';
    }

    async function loadSenderNames(client, reports) {
        const names = new Map();
        const nisList = Array.from(new Set((reports || []).map(report => String(report.NIS || '').trim()).filter(Boolean)));
        if (!nisList.length) return names;
        try {
            const { data, error } = await client.from('DATA_SISWA').select('NIS,nama,name,nama_siswa').in('NIS', nisList).limit(100);
            if (error) throw error;
            (data || []).forEach(student => {
                const nis = getRowValue(student, ['NIS', 'nis', 'nis_siswa', 'student_nis', 'studentId']);
                const name = getRowValue(student, ['Nama', 'nama', 'name', 'nama_siswa', 'full_name']);
                if (nis && name) names.set(nis, name);
            });
        } catch (error) {
            console.warn('Nama pengirim laporan tidak dapat dimuat:', error);
        }
        return names;
    }

    function createStaffInbox() {
        const section = document.createElement('section');
        section.className = 'card voice-review-inbox';
        section.id = 'smansaVoiceReviewInbox';
        section.innerHTML = `
            <div class="voice-review-header">
                <div>
                    <h2 style="margin-bottom: 4px;">Laporan Siswa</h2>
                    <p style="margin: 0; color: var(--text-gray);">Tinjau laporan dan catat tindak lanjut untuk pelapor.</p>
                </div>
                <button class="btn btn-secondary" type="button" data-voice-refresh><i class="fas fa-rotate"></i> Muat ulang</button>
            </div>
            <div class="voice-review-controls">
                <label for="voiceReviewFilter">Status laporan</label>
                <select id="voiceReviewFilter" class="form-control" style="max-width: 240px;">
                    <option value="semua">Semua status</option>
                    <option value="Belum">Belum</option>
                    <option value="Sedang">Sedang</option>
                    <option value="Selesai">Selesai</option>
                </select>
            </div>
            <div class="voice-review-list" data-voice-list aria-live="polite">
                <div class="voice-review-empty">Memuat laporan...</div>
            </div>
        `;
        return section;
    }

    async function loadStaffInbox(section, client, account, authUser) {
        const list = section.querySelector('[data-voice-list]');
        list.innerHTML = '<div class="voice-review-empty">Memuat laporan...</div>';
        try {
            const { data: reports, error } = await client.from(REPORT_TABLE)
                .select('id_laporan,nama_siswa,NIS,kelas,jenis_laporan,waktu,lokasi,pihak,kronologi,keterangan_tambahan,handphone')
                .order('waktu', { ascending: false })
                .limit(100);
            if (error) throw error;
            const rows = reports || [];
            const reviews = await loadReviews(client, rows.map(report => report.id_laporan));
            const senderNames = await loadSenderNames(client, rows);
            const reportViews = rows.map(report => {
                const review = reviews.get(report.id_laporan) || null;
                const senderName = senderNames.get(String(report.NIS || '').trim()) || review?.nama_siswa || '';
                return { report, review, senderName, status: getReportStatusLabel(review?.status) };
            });
            section._reportViews = reportViews;
            renderStaffInbox(section);
        } catch (error) {
            console.error('Gagal memuat Laporan Siswa:', error);
            list.innerHTML = '<div class="voice-review-empty">Laporan belum dapat dimuat. Pastikan akses reviewer Supabase sudah didaftarkan.</div>';
        }
    }

    function renderStaffInbox(section) {
        const list = section.querySelector('[data-voice-list]');
        const filter = section.querySelector('#voiceReviewFilter')?.value || 'semua';
        const views = (section._reportViews || []).filter(view => filter === 'semua' || view.status === filter);
        if (!views.length) {
            list.innerHTML = '<div class="voice-review-empty">Tidak ada laporan pada status ini.</div>';
            return;
        }
        list.innerHTML = views.map(({ report, review, senderName, status }) => `
            <details class="voice-review-item">
                <summary>
                    <span class="voice-review-title">
                        <strong>${escapeHtml(report.jenis_laporan)}</strong><br>
                        Dari: ${escapeHtml(senderName || 'Nama belum tersedia')} · NIS ${escapeHtml(report.NIS || '-')}
                    </span>
                    <span>Kelas ${escapeHtml(report.kelas || '-')} · ${escapeHtml(formatDate(report.waktu))}</span>
                    <span class="voice-review-status">${escapeHtml(status)}</span>
                </summary>
                <div class="voice-review-body">
                    <div class="voice-review-details">
                        <p><strong>Waktu kejadian:</strong><br>${escapeHtml(formatDate(report.waktu))}</p>
                        <p><strong>Lokasi:</strong><br>${escapeHtml(report.lokasi)}</p>
                        <p><strong>Nomor telepon pelapor:</strong><br>${escapeHtml(report.handphone || '-')}</p>
                        <p><strong>Pihak terkait:</strong><br>${escapeHtml(report.pihak || '-')}</p>
                        <p class="voice-review-wide"><strong>Kronologi:</strong><br>${escapeHtml(report.kronologi)}</p>
                        <p class="voice-review-wide"><strong>Keterangan tambahan:</strong><br>${escapeHtml(report.keterangan_tambahan || '-')}</p>
                    </div>
                    <h3>Tinjauan laporan</h3>
                    <div class="voice-review-history">${responseHistoryMarkup(review)}</div>
                    <form class="voice-review-form" data-report-response="${escapeHtml(report.id_laporan)}">
                        <div class="form-group">
                            <label class="form-label">Nama siswa</label>
                            <input class="form-control" name="nama_siswa" value="${escapeHtml(review?.nama_siswa || senderName || '')}" required>
                        </div>
                        <div class="form-group">
                            <label class="form-label">Tijauan</label>
                            <textarea class="form-control" name="keterangan" minlength="2" maxlength="2000" required placeholder="Tulis hasil peninjauan atau langkah tindak lanjut.">${escapeHtml(review?.keterangan || '')}</textarea>
                        </div>
                        <div class="form-group">
                            <label class="form-label">Status tindak lanjut</label>
                            <select class="form-control" name="status" required>
                                ${REPORT_STATUS_OPTIONS.map(option => `<option value="${option.value}" ${option.label === status ? 'selected' : ''}>${option.label}</option>`).join('')}
                            </select>
                        </div>
                        <div class="form-group">
                            <label class="form-label">Jadwal konseling</label>
                            <input class="form-control" type="datetime-local" name="jadwal_konseling" value="${escapeHtml(review?.jadwal_konseling ? new Date(review.jadwal_konseling).toISOString().slice(0, 16) : '')}">
                        </div>
                        <button class="btn btn-primary" type="submit"><i class="fas fa-reply"></i> Kirim tanggapan</button>
                    </form>
                </div>
            </details>
        `).join('');
        if (typeof window.initCustomSelects === 'function') window.initCustomSelects();
    }

    async function initStaffInbox() {
        const { client, account } = getClientAndUser();
        const role = String(account.role || '').toLowerCase();
        const identity = [account.username, account.name, account.guardianCode]
            .map(value => String(value || '').toLowerCase())
            .join(' ');
        const allowed = role.includes('pembina') || role.includes('guru bk') || role.includes('wali kelas')
            || role.includes('walikelas') || role.includes('admin kelas')
            || identity.includes('pembina') || identity.includes('guru bk') || identity.includes('wali kelas');
        const content = document.querySelector('.report-review-page .content');
        if (!allowed || !content) return;
        if (typeof ensureRoleAccess === 'function' && !ensureRoleAccess(['pembina', 'guru bk', 'wali kelas', 'admin kelas'])) return;

        installStyles();
        const section = createStaffInbox();
        content.prepend(section);
        try {
            const authUser = await getAuthenticatedUser(client, account);
            section.querySelector('[data-voice-refresh]').addEventListener('click', () => loadStaffInbox(section, client, account, authUser));
            section.querySelector('#voiceReviewFilter').addEventListener('change', () => renderStaffInbox(section));
            section.addEventListener('submit', async event => {
                const form = event.target.closest('[data-report-response]');
                if (!form) return;
                event.preventDefault();
                if (!form.reportValidity()) return;
                const submit = form.querySelector('button[type="submit"]');
                submit.disabled = true;
                submit.textContent = 'Menyimpan...';
                const review = {
                    user_id: form.dataset.reportResponse,
                    nama_siswa: form.elements.nama_siswa.value.trim(),
                    status: form.elements.status.value,
                    jadwal_konseling: form.elements.jadwal_konseling.value
                        ? new Date(form.elements.jadwal_konseling.value).toISOString()
                        : null,
                    keterangan: form.elements.keterangan.value.trim()
                };
                try {
                    const { error } = await client.from(REVIEW_TABLE).upsert(review, { onConflict: 'user_id' });
                    if (error) throw error;
                    await loadStaffInbox(section, client, account, authUser);
                    if (window.Swal) {
                        window.Swal.fire({ icon: 'success', title: 'Tanggapan terkirim', text: 'Status dan hasil tinjauan laporan berhasil disimpan.', timer: 1800, showConfirmButton: false });
                    }
                } catch (error) {
                    console.error('Gagal mengirim tanggapan Laporan Siswa:', error);
                    submit.disabled = false;
                    submit.innerHTML = '<i class="fas fa-reply"></i> Coba lagi';
                    const detail = error?.message || error?.details || 'Akses atau skema Supabase tidak sesuai.';
                    window.alert(`Tanggapan belum berhasil disimpan. ${detail}`);
                }
            });
            await loadStaffInbox(section, client, account, authUser);
        } catch (error) {
            console.error('Akses reviewer Laporan Siswa tidak tersedia:', error);
            section.querySelector('[data-voice-list]').innerHTML = '<div class="voice-review-empty">Sesi tidak valid atau akun belum didaftarkan sebagai reviewer.</div>';
        }
    }

    function createStudentResponsePanel(form) {
        const panel = document.createElement('section');
        panel.className = 'voice-student-responses';
        panel.id = 'studentVoiceResponses';
        panel.innerHTML = `
            <h3>Tanggapan atas laporan Anda</h3>
            <div class="voice-student-response-list" aria-live="polite"><p>Memuat tanggapan...</p></div>
        `;
        form.insertAdjacentElement('afterend', panel);
        return panel;
    }

    async function initStudentResponses() {
        const form = document.getElementById('studentVoiceForm');
        if (!form) return;
        installStyles();
        const panel = createStudentResponsePanel(form);
        const { client, account } = getClientAndUser();
        try {
            await getAuthenticatedUser(client, account);
            const { data: reports, error } = await client.from(REPORT_TABLE)
                .select('id_laporan,jenis_laporan,waktu')
                .eq('responder_user_id', (await getAuthenticatedUser(client, account)).id)
                .order('waktu', { ascending: false })
                .limit(50);
            if (error) throw error;
            const rows = reports || [];
            const reviews = await loadReviews(client, rows.map(report => report.id_laporan));
            const list = panel.querySelector('.voice-student-response-list');
            if (!rows.length) {
                list.innerHTML = '<p>Belum ada laporan terkirim.</p>';
                return;
            }
            list.innerHTML = rows.map(report => {
                const review = reviews.get(report.id_laporan) || null;
                const status = review?.status || 'Baru';
                return `
                    <article class="voice-student-response">
                        <div class="voice-review-meta">
                            <strong>${escapeHtml(report.jenis_laporan)}</strong>
                            <span class="voice-review-status">${escapeHtml(status)}</span>
                        </div>
                        <small>Dikirim ${escapeHtml(formatDate(report.waktu))}</small>
                        <div class="voice-review-history">${responseHistoryMarkup(review)}</div>
                    </article>
                `;
            }).join('');
        } catch (error) {
            console.error('Gagal memuat tanggapan laporan siswa:', error);
            panel.querySelector('.voice-student-response-list').innerHTML = '<p>Tanggapan belum dapat dimuat. Pastikan konfigurasi fitur Laporan Siswa sudah diterapkan.</p>';
        }
    }

    document.addEventListener('DOMContentLoaded', () => {
        initStaffInbox();
        initStudentResponses();
    }, { once: true });
})();