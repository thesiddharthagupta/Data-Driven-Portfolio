// ============================================
// admin.js — Portfolio Admin Panel Logic
// ============================================

let currentData = null;
let cropper = null;
const adminProjectsMap = new Map();

function safeHttpUrl(url) {
    const raw = String(url || '').trim();
    return /^https?:\/\//i.test(raw) ? raw : '';
}

// TODO: After base64 thumbnail migration is verified, restrict safeImageUrl() to http(s) URLs only and remove the data: branch.
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

function validateImageFile(file) {
    if (!file) return 'No file selected.';
    if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
        return 'Invalid file type. Only JPEG, PNG, and WebP images are allowed.';
    }
    if (file.size > MAX_IMAGE_BYTES) {
        return 'File too large. Maximum allowed image size is 5 MB.';
    }
    return null;
}

function safeImageUrl(url) {
    const raw = String(url || '').trim();
    return (/^https?:\/\//i.test(raw) || /^data:image\/(png|jpeg|webp);base64,/i.test(raw)) ? raw : '';
}

// ── Initialization ───────────────────────────
document.addEventListener('DOMContentLoaded', async () => {
    const supabase = getSupabase();

    // Check initial session as requested
    const { data: { session } } = await supabase.auth.getSession();
    if (session) {
        showDashboard();
    } else {
        showLogin();
    }

    // Subscribe to future changes
    supabase.auth.onAuthStateChange((event, session) => {
        if (event === 'SIGNED_IN') showDashboard();
        if (event === 'SIGNED_OUT') showLogin();
    });

    initLogin();
    initNavigation();
});

async function getAuthHeaders() {
    const { data: { session } } = await getSupabase().auth.getSession();
    return {
        'Authorization': `Bearer ${session?.access_token}`,
        'Content-Type': 'application/json'
    };
}

async function showDashboard() {
    currentData = await getData();
    document.getElementById('login-screen').style.display = 'none';
    document.getElementById('admin-dashboard').style.display = 'flex';
    loadDashboard();
    initInactivityTimer();
    // Restore saved GitHub username
    const savedUser = localStorage.getItem('gh_sync_username');
    if (savedUser) {
        const el = document.getElementById('sync-username');
        if (el) el.value = savedUser;
        setGitHubCredentials(savedUser, '');
    }
    updateSyncUI();
    setInterval(updateSyncUI, 60000); // refresh status every minute

    // Auto Sync on load if username is present
    if (savedUser) {
        // Silently run sync
        runGitHubSync().then(() => {
            updateSyncUI();
            loadProjects();
        }).catch(err => console.error('Auto-sync failed:', err));
    }
}

function showLogin() {
    document.getElementById('login-screen').style.display = 'flex';
    document.getElementById('admin-dashboard').style.display = 'none';
}

// ── Inactivity Timeout ───────────────────────
let inactivityTimer;
function initInactivityTimer() {
    const timeoutDuration = 15 * 60 * 1000; // 15 minutes

    function resetTimer() {
        clearTimeout(inactivityTimer);
        inactivityTimer = setTimeout(async () => {
            const supabase = getSupabase();
            await supabase.auth.signOut();
            alert("You have been logged out due to inactivity.");
            showLogin();
        }, timeoutDuration);
    }

    // Reset timer on user interaction
    window.onload = resetTimer;
    document.onmousemove = resetTimer;
    document.onkeypress = resetTimer;
    document.onclick = resetTimer;
    document.onscroll = resetTimer;

    resetTimer(); // Initialize first timer
}

// ── Authentication ───────────────────────────
function initLogin() {
    const loginForm = document.getElementById('login-form');
    const emailInput = document.getElementById('admin-email');
    const passwordInput = document.getElementById('admin-password');
    const supabase = getSupabase();

    loginForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const email = emailInput.value.trim();
        const password = passwordInput.value.trim();

        const { data, error } = await supabase.auth.signInWithPassword({
            email,
            password
        });

        if (error) {
            const err = document.getElementById('login-error');
            err.textContent = error.message;
            err.style.display = 'block';
        } else {
            showToast('Login successful!');
            // onAuthStateChange will handle the UI transition
        }
    });

    document.getElementById('logout-btn').addEventListener('click', async () => {
        const { error } = await supabase.auth.signOut();
        if (error) alert('Error signing out: ' + error.message);
        // onAuthStateChange handles showLogin()
    });
}

// ── File Management Helpers ──────────────────
async function uploadFile(file, bucket, path) {
    const supabase = getSupabase();
    const { data, error } = await supabase.storage
        .from(bucket)
        .upload(path, file, {
            upsert: true,
            contentType: file.type
        });

    if (error) throw error;

    const { data: { publicUrl } } = supabase.storage
        .from(bucket)
        .getPublicUrl(path);

    return publicUrl;
}

// ── Navigation ───────────────────────────────
function initNavigation() {
    const navItems = document.querySelectorAll('.nav-item');
    const sections = document.querySelectorAll('.admin-section');

    navItems.forEach(item => {
        item.addEventListener('click', (e) => {
            e.preventDefault();
            const sectionId = item.getAttribute('data-section');

            navItems.forEach(i => i.classList.remove('active'));
            item.classList.add('active');

            sections.forEach(s => s.classList.remove('active'));
            const targetSection = document.getElementById(`section-${sectionId}`);
            if (targetSection) targetSection.classList.add('active');

            // Lazy-load data for dynamic sections
            if (sectionId === 'projects') loadProjects();
            if (sectionId === 'sync') updateSyncUI();
            if (sectionId === 'messages') loadMessages();
            if (sectionId === 'activity') loadActivityLogs();

            // Close sidebar on mobile after selection
            if (window.innerWidth <= 992) {
                document.getElementById('sidebar').classList.remove('active');
            }
        });
    });

    // Sidebar toggle for mobile
    const sidebarToggle = document.getElementById('sidebar-toggle');
    const sidebar = document.getElementById('sidebar');
    if (sidebarToggle) {
        sidebarToggle.addEventListener('click', () => {
            sidebar.classList.toggle('active');
        });
    }
}

// ── Load Dashboard Data ──────────────────────
function loadDashboard() {
    if (!currentData) return;
    // General
    document.getElementById('gen-name').value = currentData.general.name || '';
    document.getElementById('gen-page-title').value = currentData.general.pageTitle || '';
    document.getElementById('gen-tagline').value = currentData.general.tagline || '';
    document.getElementById('gen-typing-titles').value = (currentData.general.typingTitles || []).join('\n');

    // Profile & Photo
    updatePhotoPreview();
    document.getElementById('profile-fallback-emoji').value = currentData.profile.fallbackEmoji || '👨‍💻';
    document.getElementById('resume-url').value = currentData.profile.resumeUrl || '';
    if (currentData.profile.resumeName) {
        document.getElementById('resume-file-name').textContent = '📄 ' + (currentData.profile.resumeName || 'uploaded_resume.pdf');
    }

    // About
    document.getElementById('about-bio1').value = currentData.about.bio1 || '';
    document.getElementById('about-bio2').value = currentData.about.bio2 || '';
    document.getElementById('about-bio3').value = currentData.about.bio3 || '';
    document.getElementById('about-location').value = currentData.about.location || '';
    document.getElementById('about-edu').value = currentData.about.education || '';
    document.getElementById('about-availability').value = currentData.about.availability || '';
    document.getElementById('about-email').value = currentData.about.email || '';

    // Contact & Socials
    document.getElementById('contact-email-admin').value = currentData.contact.email || '';
    document.getElementById('social-github').value = currentData.socials.github || '';
    document.getElementById('social-linkedin').value = currentData.socials.linkedin || '';
    document.getElementById('social-twitter').value = currentData.socials.twitter || '';
    document.getElementById('social-instagram').value = currentData.socials.instagram || '';

    // Footer
    document.getElementById('footer-text').value = currentData.footer.copyrightText || '';

    // Dynamic Lists
    loadSkills();
    loadProjects();
    loadEducation();
    loadExperience();
    loadCertifications();

    // GitHub Sync Username (PAT removed; TODO: GitHub sync will move server-side in Phase 3)
    try { localStorage.removeItem('gh_sync_token'); } catch (_) {}
    const usernameInput = document.getElementById('sync-username');
    if (usernameInput) usernameInput.value = localStorage.getItem('gh_sync_username') || '';

    loadSiteSettings();
    updateSyncUI();
}

// ── Public Settings (public.settings table) ──
async function loadSiteSettings() {
    try {
        const supabase = getSupabase();
        const { data, error } = await supabase
            .from('settings')
            .select('*')
            .eq('id', 1)
            .maybeSingle();

        if (error) {
            console.warn('Settings table not ready or unreadable:', error.message);
            return;
        }
        if (!data) return;

        const setVal = (id, val) => {
            const el = document.getElementById(id);
            if (el) el.value = val || '';
        };
        setVal('settings-headline', data.headline);
        setVal('settings-subheadline', data.subheadline);
        setVal('settings-availability', data.availability_text);
        setVal('settings-resume-url', data.resume_url);
        setVal('settings-location', data.location);
        setVal('settings-seo-title', data.seo_title);
        setVal('settings-seo-description', data.seo_description);
    } catch (e) {
        console.warn('Failed to load site settings:', e);
    }
}

async function saveSiteSettings() {
    const headline = (document.getElementById('settings-headline')?.value || '').trim();
    const subheadline = (document.getElementById('settings-subheadline')?.value || '').trim();
    const availability_text = (document.getElementById('settings-availability')?.value || '').trim();
    const resumeRaw = (document.getElementById('settings-resume-url')?.value || '').trim();
    const location = (document.getElementById('settings-location')?.value || '').trim();
    const seo_title = (document.getElementById('settings-seo-title')?.value || '').trim();
    const seo_description = (document.getElementById('settings-seo-description')?.value || '').trim();

    if (resumeRaw && !safeHttpUrl(resumeRaw)) {
        showToast('Resume URL must start with https:// or http://', 'error');
        return;
    }

    try {
        const supabase = getSupabase();
        const payload = {
            id: 1,
            headline,
            subheadline,
            availability_text,
            resume_url: resumeRaw || null,
            location,
            seo_title,
            seo_description,
            visible: true,
            updated_at: new Date().toISOString()
        };
        const { data: savedRows, error } = await supabase
            .from('settings')
            .upsert(payload, { onConflict: 'id' })
            .select('id');

        if (error) throw error;
        if (!savedRows || savedRows.length === 0) {
            throw new Error('Save blocked: not an admin session or row not found');
        }
        showToast('Public settings saved!', 'success');
        await logActivity('Updated Public Settings', { headline, location });
    } catch (e) {
        console.error('Error saving site settings:', e);
        showToast('Failed to save public settings: ' + e.message, 'error');
    }
}

// ── General Settings ─────────────────────────
async function saveGeneral() {
    currentData.general.name = document.getElementById('gen-name').value;
    currentData.general.pageTitle = document.getElementById('gen-page-title').value;
    currentData.general.tagline = document.getElementById('gen-tagline').value;
    currentData.general.typingTitles = document.getElementById('gen-typing-titles').value.split('\n').filter(t => t.trim());
    const prev = await persistData();
    await logActivity('Updated General Settings', {
        name: currentData.general.name,
        tagline: currentData.general.tagline
    }, prev);
}

// ── Profile Photo & Cropper ──────────────────
function handlePhotoUpload(event) {
    const file = event.target.files[0];
    if (!file) return;

    const validationError = validateImageFile(file);
    if (validationError) {
        showToast(validationError, 'error');
        event.target.value = '';
        return;
    }

    const reader = new FileReader();
    reader.onload = (e) => {
        const modal = document.getElementById('cropper-modal');
        const img = document.getElementById('cropper-image');

        img.src = e.target.result;
        modal.style.display = 'block';

        if (cropper) cropper.destroy();

        img.onload = () => {
            cropper = new Cropper(img, {
                aspectRatio: 1,
                viewMode: 2,
                dragMode: 'move',
                autoCropArea: 1,
                restore: false,
                guides: true,
                center: true,
                highlight: false,
                cropBoxMovable: true,
                cropBoxResizable: true,
                toggleDragModeOnDblclick: false,
                responsive: true,
                checkOrientation: true
            });
        };
    };
    reader.readAsDataURL(file);
}

function closeCropper() {
    document.getElementById('cropper-modal').style.display = 'none';
    if (cropper) cropper.destroy();
    document.getElementById('photo-upload').value = '';
}


async function applyCrop() {
    const canvas = cropper.getCroppedCanvas({ width: 400, height: 400 });

    canvas.toBlob(async (blob) => {
        try {
            if (!blob || blob.size > MAX_IMAGE_BYTES) {
                showToast('Cropped image exceeds 5 MB limit.', 'error');
                return;
            }
            showToast('Uploading photo...');
            const publicUrl = await uploadFile(blob, 'portfolio-assets', `profile_photo_${Date.now()}.webp`);
            currentData.profile.photo = publicUrl;
            currentData.profile.photoHidden = false;
            await persistData();
            updatePhotoPreview();
            closeCropper();
            showToast('Photo updated!');
        } catch (e) {
            alert('Upload failed: ' + e.message);
        }
    }, 'image/webp', 0.85);
}

function updatePhotoPreview() {
    const previewImg = document.getElementById('preview-img');
    const placeholder = document.getElementById('preview-placeholder');
    const status = document.getElementById('photo-status');
    const hideBtn = document.getElementById('hide-photo-btn');
    const restoreBtn = document.getElementById('restore-photo-btn');
    const hasPhoto = Boolean(currentData.profile.photo);
    const isHidden = Boolean(currentData.profile.photoHidden);

    if (currentData.profile.photo) {
        previewImg.src = currentData.profile.photo;
        previewImg.style.display = 'block';
        placeholder.style.display = 'none';
    } else {
        previewImg.style.display = 'none';
        placeholder.style.display = 'flex';
        placeholder.textContent = currentData.profile.fallbackEmoji || '👤';
    }

    if (status) {
        status.textContent = isHidden
            ? 'Hidden from site'
            : (hasPhoto ? 'Visible on site' : 'Fallback is visible');
        status.classList.toggle('is-hidden', isHidden);
    }
    if (hideBtn) {
        hideBtn.style.display = !isHidden ? 'inline-flex' : 'none';
    }
    if (restoreBtn) {
        restoreBtn.style.display = isHidden ? 'inline-flex' : 'none';
    }
}

async function hidePhoto() {
    currentData.profile.photoHidden = true;
    updatePhotoPreview();
    await persistData();
    showToast('Photo hidden from site.');
}

async function restorePhoto() {
    currentData.profile.photoHidden = false;
    updatePhotoPreview();
    await persistData();
    showToast('Photo area is visible again.');
}

async function clearPhoto() {
    if (!confirm('Clear the uploaded photo from portfolio data? You will need to upload it again later.')) return;
    currentData.profile.photo = '';
    currentData.profile.photoHidden = false;
    updatePhotoPreview();
    await persistData();
    showToast('Uploaded photo cleared.');
}

// ── Resume Management ────────────────────────
async function handleResumeUpload(event) {
    const file = event.target.files[0];
    if (!file) return;

    try {
        showToast('Uploading resume...');
        const publicUrl = await uploadFile(file, 'portfolio-assets', `resumes/${file.name}`);
        currentData.profile.resumeFile = publicUrl;
        currentData.profile.resumeName = file.name;
        document.getElementById('resume-file-name').textContent = '📄 ' + file.name;

        // Auto-save the new resume data
        await persistData();
        showToast('Resume uploaded and saved!');
    } catch (e) {
        alert('Upload failed: ' + e.message);
    }
}

async function saveProfile() {
    currentData.profile.fallbackEmoji = document.getElementById('profile-fallback-emoji').value;
    currentData.profile.resumeUrl = document.getElementById('resume-url').value;
    const prev = await persistData();
    updatePhotoPreview();
    await logActivity('Updated Profile Settings', {
        fallbackEmoji: currentData.profile.fallbackEmoji,
        photoHidden: Boolean(currentData.profile.photoHidden),
        resumeUrl: currentData.profile.resumeUrl
    }, prev);
}

async function clearResume() {
    if (confirm('Clear uploaded resume data?')) {
        currentData.profile.resumeFile = '';
        currentData.profile.resumeName = '';
        currentData.profile.resumeUrl = '';
        document.getElementById('resume-url').value = '';
        document.getElementById('resume-file-name').textContent = '';
        await persistData();
    }
}

// ── Achievements ────────────────────────
function loadCertifications() {
    const list = document.getElementById('certifications-list');
    if (!list) return;
    list.innerHTML = '';
    (currentData.certifications || []).forEach((cert, index) => {
        const item = document.createElement('div');
        item.className = 'form-card';
        item.innerHTML = `
            <div class="field-group">
                <label>Achievement Title</label>
                <input type="text" value="${escapeAdminHTML(cert.title)}" onchange="currentData.certifications[${index}].title=this.value">
            </div>
            <div class="field-group">
                <label>Issuer / Context</label>
                <input type="text" value="${escapeAdminHTML(cert.issuer)}" onchange="currentData.certifications[${index}].issuer=this.value">
            </div>
            <div class="field-group">
                <label>Date / Year</label>
                <input type="text" value="${escapeAdminHTML(cert.date)}" onchange="currentData.certifications[${index}].date=this.value">
            </div>
            <div class="field-group">
                <label>Verification Link (Optional)</label>
                <input type="text" value="${escapeAdminHTML(cert.link)}" onchange="currentData.certifications[${index}].link=this.value">
            </div>
            <div style="display:flex; gap:1rem; align-items:center; margin-bottom:1rem;">
                <label style="display:flex; align-items:center; gap:0.4rem; cursor:pointer;">
                    <input type="checkbox" ${cert.visible !== false ? 'checked' : ''} onchange="currentData.certifications[${index}].visible=this.checked"> Visible
                </label>
                <div class="field-group" style="margin:0; width:120px;">
                    <label>Order</label>
                    <input type="number" value="${Number.isFinite(Number(cert.sort_order)) ? Number(cert.sort_order) : index}" onchange="currentData.certifications[${index}].sort_order=parseInt(this.value, 10) || 0">
                </div>
            </div>
            <div class="field-group">
                <label>Achievement Photo (Optional)</label>
                <div style="display: flex; gap: 15px; align-items: center; margin-top: 5px;">
                    <div class="achievement-thumb-preview" id="ach-thumb-prev-${index}">
                        ${safeImageUrl(cert.image) ? `<img src="${escapeAdminHTML(safeImageUrl(cert.image))}" style="width:100%; height:100%; object-fit:cover;">` : '<span style="font-size:0.7rem; color:var(--text-muted);">No Image</span>'}
                    </div>
                    <button class="btn-admin btn-secondary-admin" onclick="document.getElementById('ach-upload-${index}').click()">📁 Upload Photo</button>
                    <input type="file" id="ach-upload-${index}" style="display:none;" accept="image/jpeg,image/png,image/webp" onchange="handleAchievementPhotoUpload(event, ${index})">
                    ${cert.image ? `<button class="btn-admin btn-danger-admin" style="padding:5px 10px; width:auto;" onclick="removeAchievementPhoto(${index})">🗑️ Clear</button>` : ''}
                </div>
            </div>
            <button class="btn-admin btn-danger-admin" onclick="deleteCertification(${index})">Delete Achievement</button>
        `;
        list.appendChild(item);
    });
}

async function handleAchievementPhotoUpload(event, index) {
    const file = event.target.files[0];
    if (!file) return;

    const validationError = validateImageFile(file);
    if (validationError) {
        showToast(validationError, 'error');
        event.target.value = '';
        return;
    }

    try {
        showToast('Uploading achievement photo...');
        const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
        const publicUrl = await uploadFile(file, 'portfolio-assets', `achievements/${Date.now()}-${safeName}`);
        currentData.certifications[index].image = publicUrl;
        loadCertifications(); // Re-render to show preview
        showToast('Achievement photo uploaded!');
    } catch (e) {
        showToast('Upload failed: ' + e.message, 'error');
    }
}

async function removeAchievementPhoto(index) {
    currentData.certifications[index].image = '';
    loadCertifications();
}

function addCertification() {
    if (!currentData.certifications) currentData.certifications = [];
    currentData.certifications.push({ title: "New Achievement", issuer: "", date: "", link: "#" });
    loadCertifications();
}

function deleteCertification(index) {
    currentData.certifications.splice(index, 1);
    loadCertifications();
}

async function saveCertifications() {
    if (Array.isArray(currentData.certifications)) {
        currentData.certifications.sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
    }
    const prev = await persistData();
    await logActivity('Updated Achievements', { count: currentData.certifications.length }, prev);
}

// ── Skills ─────────────────────────────────
async function saveAbout() {
    currentData.about.bio1 = document.getElementById('about-bio1').value;
    currentData.about.bio2 = document.getElementById('about-bio2').value;
    currentData.about.bio3 = document.getElementById('about-bio3').value;
    currentData.about.location = document.getElementById('about-location').value;
    currentData.about.education = document.getElementById('about-edu').value;
    currentData.about.availability = document.getElementById('about-availability').value;
    currentData.about.email = document.getElementById('about-email').value;

    const prev = await persistData();
    await logActivity('Updated About Info', { bio1: currentData.about.bio1.substring(0, 30) + '...' }, prev);
}

// ── Dynamic List Managers ────────────────────

function loadEducation() {
    const list = document.getElementById('education-list');
    list.innerHTML = '';
    (currentData.education || []).forEach((edu, index) => {
        const orderVal = Number.isFinite(Number(edu.sort_order)) ? Number(edu.sort_order) : index;
        list.innerHTML += `
            <div class="form-card list-item" style="margin-bottom:15px;">
                <div class="field-group"><label>School/University</label><input type="text" value="${escapeAdminHTML(edu.school)}" onchange="updateEdu(${index}, 'school', this.value)"></div>
                <div class="field-group"><label>Degree</label><input type="text" value="${escapeAdminHTML(edu.degree)}" onchange="updateEdu(${index}, 'degree', this.value)"></div>
                <div class="field-group"><label>Duration</label><input type="text" value="${escapeAdminHTML(edu.duration)}" onchange="updateEdu(${index}, 'duration', this.value)"></div>
                <div class="field-group"><label>Description</label><textarea onchange="updateEdu(${index}, 'description', this.value)">${escapeAdminHTML(edu.description)}</textarea></div>
                <div style="display:flex; gap:1rem; align-items:center; margin-bottom:1rem;">
                    <label style="display:flex; align-items:center; gap:0.4rem; cursor:pointer;">
                        <input type="checkbox" ${edu.visible !== false ? 'checked' : ''} onchange="updateEdu(${index}, 'visible', this.checked)"> Visible
                    </label>
                    <div class="field-group" style="margin:0; width:120px;">
                        <label>Order</label>
                        <input type="number" value="${orderVal}" onchange="updateEdu(${index}, 'sort_order', parseInt(this.value, 10) || 0)">
                    </div>
                </div>
                <button class="btn-admin btn-danger-admin" onclick="removeEdu(${index})">✕ Remove</button>
            </div>
        `;
    });
}
function addEducation() {
    if (!currentData.education) currentData.education = [];
    currentData.education.push({ school: 'New University', degree: 'Degree Name', duration: '2024 - 2028', description: '', visible: true, sort_order: currentData.education.length });
    loadEducation();
}
function updateEdu(idx, key, val) { currentData.education[idx][key] = val; }
function removeEdu(idx) { currentData.education.splice(idx, 1); loadEducation(); }
async function saveEducation() {
    if (Array.isArray(currentData.education)) {
        currentData.education.sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
    }
    const prev = await persistData();
    const summary = currentData.education.map(e => e.school || e.degree).filter(Boolean).join(', ');
    await logActivity('Updated Education', { list: summary }, prev);
}

function loadExperience() {
    const list = document.getElementById('experience-list');
    list.innerHTML = '';
    (currentData.experience || []).forEach((exp, index) => {
        const orderVal = Number.isFinite(Number(exp.sort_order)) ? Number(exp.sort_order) : index;
        list.innerHTML += `
            <div class="form-card list-item" style="margin-bottom:15px;">
                <div class="field-group"><label>Company/Project</label><input type="text" value="${escapeAdminHTML(exp.company)}" onchange="updateExp(${index}, 'company', this.value)"></div>
                <div class="field-group"><label>Role</label><input type="text" value="${escapeAdminHTML(exp.role)}" onchange="updateExp(${index}, 'role', this.value)"></div>
                <div class="field-group"><label>Duration</label><input type="text" value="${escapeAdminHTML(exp.duration)}" onchange="updateExp(${index}, 'duration', this.value)"></div>
                <div class="field-group"><label>Description</label><textarea onchange="updateExp(${index}, 'description', this.value)">${escapeAdminHTML(exp.description)}</textarea></div>
                <div style="display:flex; gap:1rem; align-items:center; margin-bottom:1rem;">
                    <label style="display:flex; align-items:center; gap:0.4rem; cursor:pointer;">
                        <input type="checkbox" ${exp.visible !== false ? 'checked' : ''} onchange="updateExp(${index}, 'visible', this.checked)"> Visible
                    </label>
                    <div class="field-group" style="margin:0; width:120px;">
                        <label>Order</label>
                        <input type="number" value="${orderVal}" onchange="updateExp(${index}, 'sort_order', parseInt(this.value, 10) || 0)">
                    </div>
                </div>
                <button class="btn-admin btn-danger-admin" onclick="removeExp(${index})">✕ Remove</button>
            </div>
        `;
    });
}
function addExperience() {
    if (!currentData.experience) currentData.experience = [];
    currentData.experience.push({ company: 'Company Name', role: 'Role Name', duration: '2024 - Present', description: '', visible: true, sort_order: currentData.experience.length });
    loadExperience();
}
function updateExp(idx, key, val) { currentData.experience[idx][key] = val; }
function removeExp(idx) { currentData.experience.splice(idx, 1); loadExperience(); }
async function saveExperience() {
    if (Array.isArray(currentData.experience)) {
        currentData.experience.sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
    }
    const prev = await persistData();
    const summary = currentData.experience.map(e => e.title || e.company).filter(Boolean).join(', ');
    await logActivity('Updated Experience', { list: summary }, prev);
}

function loadSkills() {
    const list = document.getElementById('skills-list');
    list.innerHTML = '';
    (currentData.about.skills || []).forEach((skill, index) => {
        const orderVal = Number.isFinite(Number(skill.sort_order)) ? Number(skill.sort_order) : index;
        list.innerHTML += `
            <div class="form-card list-item" style="margin-bottom:15px;">
                <div class="field-group"><label>Category</label><input type="text" value="${escapeAdminHTML(skill.title)}" onchange="updateSkill(${index}, 'title', this.value)"></div>
                <div class="field-group"><label>Skills (comma-separated, no percentages)</label><input type="text" value="${escapeAdminHTML(skill.description)}" onchange="updateSkill(${index}, 'description', this.value)"></div>
                <div style="display:flex; gap:1.25rem; align-items:center; flex-wrap:wrap; margin-bottom:1rem;">
                    <label style="display:flex; align-items:center; gap:0.4rem; cursor:pointer;">
                        <input type="checkbox" ${skill.learning ? 'checked' : ''} onchange="updateSkill(${index}, 'learning', this.checked)"> Currently learning
                    </label>
                    <label style="display:flex; align-items:center; gap:0.4rem; cursor:pointer;">
                        <input type="checkbox" ${skill.visible !== false ? 'checked' : ''} onchange="updateSkill(${index}, 'visible', this.checked)"> Visible
                    </label>
                    <div class="field-group" style="margin:0; width:120px;">
                        <label>Order</label>
                        <input type="number" value="${orderVal}" onchange="updateSkill(${index}, 'sort_order', parseInt(this.value, 10) || 0)">
                    </div>
                </div>
                <button class="btn-admin btn-danger-admin" onclick="removeSkill(${index})">✕ Remove</button>
            </div>
        `;
    });
}
function addSkill() {
    if (!currentData.about.skills) currentData.about.skills = [];
    currentData.about.skills.push({ title: 'Category Name', description: 'Skill A, Skill B', learning: false, visible: true, sort_order: currentData.about.skills.length });
    loadSkills();
}
function updateSkill(idx, key, val) { currentData.about.skills[idx][key] = val; }
function removeSkill(idx) { currentData.about.skills.splice(idx, 1); loadSkills(); }
async function saveSkills() {
    if (Array.isArray(currentData.about.skills)) {
        currentData.about.skills.sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
    }
    const prev = await persistData();
    const summary = currentData.about.skills.map(s => s.title).filter(Boolean).join(', ');
    await logActivity('Updated Skills', { list: summary }, prev);
}

// ── Project Management (Supabase-Direct) ──

async function loadProjects() {
    const grid = document.getElementById('projects-grid');
    if (!grid) return;

    grid.innerHTML = '<p style="color:var(--text-muted);">Loading projects…</p>';
    try {
        const supabase = getSupabase();
        const { data: projects, error } = await supabase
            .from('projects')
            .select('*')
            .order('is_featured', { ascending: false })
            .order('sort_order', { ascending: true })
            .order('updated_at', { ascending: false });

        if (error) throw error;

        if (!projects || projects.length === 0) {
            grid.innerHTML = '<p style="color:var(--text-muted);">No projects yet. Click “Sync Now” to import from GitHub.</p>';
            return;
        }

        adminProjectsMap.clear();
        grid.innerHTML = projects.map(proj => {
            const safeId = escapeAdminHTML(proj.id);
            adminProjectsMap.set(String(proj.id), proj);
            const isHidden = proj.visible === false || proj.display_order === -1;
            const isPinned = Boolean(proj.featured ?? proj.is_featured);
            const safeThumb = safeImageUrl(proj.thumbnail_url || proj.thumbnail);
            const safeGithub = safeHttpUrl(proj.repo_url || proj.github_url);
            
            const thumbDisplay = safeThumb
                ? `<div class="project-admin-thumb-wrap">
                     <img src="${escapeAdminHTML(safeThumb)}" class="project-admin-thumb">
                     <button class="thumb-edit-overlay" onclick="openProjectEditModalById('${safeId}')">Change Image</button>
                   </div>`
                : `<div class="project-admin-thumb-empty" onclick="openProjectEditModalById('${safeId}')">
                     <span>📸 Add Thumbnail</span>
                   </div>`;

            return `
            <div class="project-admin-card" id="proj-${safeId}" style="${isHidden ? 'opacity:0.6;' : ''}">
                <div class="project-admin-header">
                    <h4>${escapeAdminHTML(proj.title)}</h4>
                    <div class="project-admin-actions">
                        <button class="btn-icon-admin" onclick="openProjectEditModalById('${safeId}')" title="Edit project details">📝</button>
                        ${isPinned ? `<button class="btn-icon-admin" onclick="moveFeatured('${safeId}', -1)" title="Move earlier">⬆</button>
                        <button class="btn-icon-admin" onclick="moveFeatured('${safeId}', 1)" title="Move later">⬇</button>` : ''}
                        <button class="btn-icon-admin ${isPinned ? 'active' : ''}" onclick="togglePin('${safeId}', ${isPinned})" title="${isPinned ? 'Unpin' : 'Pin'} project">📌</button>
                        <button class="btn-icon-admin ${isHidden ? 'active' : ''}" onclick="toggleHide('${safeId}', ${Boolean(isHidden)})" title="${isHidden ? 'Show' : 'Hide'} project">${isHidden ? '🙈' : '👁️'}</button>
                        <button class="btn-icon-admin" onclick="deleteProject('${safeId}')" title="Delete project" style="color:#f87171;">🗑️</button>
                    </div>
                </div>
                ${thumbDisplay}
                <p class="project-admin-desc">${escapeAdminHTML(proj.description || 'No description.')}</p>
                <div class="project-admin-footer">
                    <div class="project-tags">
                        ${(proj.tech_stack || []).slice(0, 3).map(t => `<span class="tag">${escapeAdminHTML(t)}</span>`).join('')}
                    </div>
                    ${safeGithub ? `<a href="${escapeAdminHTML(safeGithub)}" target="_blank" rel="noopener noreferrer" class="btn-icon-admin" title="View on GitHub">🔗</a>` : ''}
                </div>
            </div>
        `}).join('');
    } catch (e) {
        console.error('Error loading projects:', e);
        grid.innerHTML = `<p style="color:#f87171;">Error loading projects: ${escapeAdminHTML(e.message)}. Make sure the database tables are created.</p>`;
    }
}

function escapeAdminHTML(str) {
    return String(str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

async function togglePin(id, current) {
    const supabase = getSupabase();
    if (!current) {
        const { data: featuredProjects, error: featuredError } = await supabase
            .from('projects')
            .select('id, featured, is_featured');
        if (featuredError) return showToast('Error: ' + featuredError.message, 'error');
        const featuredCount = (featuredProjects || []).filter(project =>
            Boolean(project.featured ?? project.is_featured)
        ).length;
        if (featuredCount >= 3) {
            return showToast('Only 3 selected projects are allowed. Unpin one first.', 'error');
        }
    }
    const { data: rows, error } = await supabase.from('projects').update({
        featured: !current,
        is_featured: !current,
        updated_at: new Date()
    }).eq('id', id).select('id');
    if (error) return showToast('Error: ' + error.message, 'error');
    if (!rows || rows.length === 0) return showToast('Save blocked: not an admin session or row not found', 'error');
    loadProjects();
    showToast(current ? 'Project unpinned' : 'Project pinned');
}

async function moveFeatured(id, direction) {
    const supabase = getSupabase();
    const { data: projects, error } = await supabase
        .from('projects')
        .select('id, featured, is_featured, sort_order')
        .order('sort_order', { ascending: true })
        .order('updated_at', { ascending: false });
    if (error) return showToast('Error: ' + error.message, 'error');

    const featured = (projects || [])
        .filter(project => Boolean(project.featured ?? project.is_featured))
        .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
    const index = featured.findIndex(project => String(project.id) === String(id));
    const swapIndex = index + direction;
    if (index < 0 || swapIndex < 0 || swapIndex >= featured.length) return;

    [featured[index], featured[swapIndex]] = [featured[swapIndex], featured[index]];
    const updates = await Promise.all(featured.map((project, order) =>
        supabase
            .from('projects')
            .update({ sort_order: order, display_order: order, updated_at: new Date() })
            .eq('id', project.id)
            .select('id')
    ));
    const updateError = updates.find(result => result.error)?.error;
    if (updateError) return showToast('Error: ' + updateError.message, 'error');
    await loadProjects();
}

async function toggleHide(id, current) {
    const supabase = getSupabase();
    const { data: rows, error } = await supabase.from('projects').update({
        visible: current,
        display_order: current ? 0 : -1,
        updated_at: new Date()
    }).eq('id', id).select('id');
    if (error) return showToast('Error: ' + error.message, 'error');
    if (!rows || rows.length === 0) return showToast('Save blocked: not an admin session or row not found', 'error');
    loadProjects();
    showToast(current ? 'Project visible again' : 'Project hidden');
}

async function deleteProject(id) {
    if (!confirm('Delete this project? It will be re-added on the next GitHub sync.')) return;
    const supabase = getSupabase();
    const { data: rows, error } = await supabase.from('projects').delete().eq('id', id).select('id');
    if (error) return showToast('Error: ' + error.message, 'error');
    if (!rows || rows.length === 0) return showToast('Save blocked: not an admin session or row not found', 'error');
    loadProjects();
    showToast('Project deleted');
}

async function addProject() {
    const supabase = getSupabase();
    const { data: rows, error } = await supabase.from('projects').insert({
        github_id: Date.now(), // temp unique ID for manual projects
        title: 'New Project',
        description: 'Project description…',
        github_url: '#',
        tech_stack: [],
        is_featured: false,
        display_order: 0,
        manual_override: true,
        updated_at: new Date()
    }).select('id');
    if (error) return showToast('Error: ' + error.message, 'error');
    if (!rows || rows.length === 0) return showToast('Save blocked: not an admin session or row not found', 'error');
    loadProjects();
    showToast('Manual project added');
}

function filterProjects(type) {
    document.querySelectorAll('.project-filters .btn-admin').forEach(b => b.classList.remove('active'));
    event.target.classList.add('active');
    // Re-load with filter
    const grid = document.getElementById('projects-grid');
    if (!grid) return;
    const cards = grid.querySelectorAll('.project-admin-card');
    cards.forEach(card => {
        const isHidden = card.style.opacity === '0.5';
        const isPinned = card.querySelector('.btn-icon-admin.active[title*="Unpin"]');
        if (type === 'all') card.style.display = '';
        if (type === 'hidden') card.style.display = isHidden ? '' : 'none';
        if (type === 'pinned') card.style.display = isPinned ? '' : 'none';
    });
}

// ── Project Modal Logic ──────────────────

function openProjectEditModalById(id) {
    const proj = adminProjectsMap.get(String(id));
    if (proj) openProjectEditModal(proj);
}

function slugifyProjectTitle(str) {
    return String(str || '')
        .toLowerCase()
        .trim()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '');
}

function openProjectEditModal(proj) {
    const modal = document.getElementById('project-edit-modal');
    const setVal = (id, val) => { const el = document.getElementById(id); if (el) el.value = val ?? ''; };
    setVal('edit-project-id', proj.id);
    setVal('edit-project-title', proj.title || '');
    setVal('edit-project-slug', proj.slug || slugifyProjectTitle(proj.title));
    setVal('edit-project-summary', proj.summary || '');
    setVal('edit-project-desc', proj.description || '');
    setVal('edit-project-overview', proj.overview || '');
    setVal('edit-project-contribution', proj.contribution || '');
    setVal('edit-project-problem', proj.problem || '');
    setVal('edit-project-solution', proj.solution || '');
    setVal('edit-project-architecture', proj.architecture || '');
    setVal('edit-project-tech-stack', Array.isArray(proj.tech_stack) ? proj.tech_stack.join(', ') : '');
    setVal('edit-project-language', proj.language || '');
    setVal('edit-project-algorithms', proj.algorithms || '');
    setVal('edit-project-challenges', proj.challenges || '');
    setVal('edit-project-outcome', proj.outcome || '');
    setVal('edit-project-repo-url', proj.repo_url || proj.github_url || '');
    setVal('edit-project-link', proj.demo_url || proj.link || proj.homepage_url || '');
    setVal('edit-project-status', proj.status || 'completed');
    setVal('edit-project-sort-order', Number.isFinite(Number(proj.sort_order)) ? proj.sort_order : (proj.display_order >= 0 ? proj.display_order : 0));
    setVal('edit-project-screenshots', Array.isArray(proj.screenshots) ? proj.screenshots.join('\n') : '');
    const effectiveThumb = proj.thumbnail_url || proj.thumbnail || '';
    setVal('edit-project-thumb-url', effectiveThumb);

    const featEl = document.getElementById('edit-project-featured');
    if (featEl) featEl.checked = Boolean(proj.featured ?? proj.is_featured);
    const visEl = document.getElementById('edit-project-visible');
    if (visEl) visEl.checked = proj.visible !== false && proj.display_order !== -1;

    const titleEl = document.getElementById('edit-project-title');
    const slugEl = document.getElementById('edit-project-slug');
    if (slugEl) {
        slugEl.dataset.manual = proj.slug ? 'true' : 'false';
        slugEl.oninput = () => {
            slugEl.dataset.manual = slugEl.value.trim() ? 'true' : 'false';
        };
    }
    if (titleEl && slugEl) {
        titleEl.oninput = () => {
            if (slugEl.dataset.manual !== 'true') {
                slugEl.value = slugifyProjectTitle(titleEl.value);
            }
        };
    }

    updateThumbPreview(effectiveThumb);
    modal.style.display = 'block';
}

function closeProjectModal() {
    document.getElementById('project-edit-modal').style.display = 'none';
}

function updateThumbPreview(url) {
    const preview = document.getElementById('edit-project-thumb-preview');
    const safe = safeImageUrl(url);
    preview.innerHTML = '';
    if (safe) {
        const img = document.createElement('img');
        img.src = safe;
        img.style.cssText = 'width:100%; height:100%; object-fit:cover;';
        preview.appendChild(img);
    } else {
        const span = document.createElement('span');
        span.style.cssText = 'color: var(--text-muted); font-size: 0.8rem;';
        span.textContent = 'No Image';
        preview.appendChild(span);
    }
}

async function handleThumbnailUpload(event) {
    const file = event.target.files[0];
    if (!file) return;

    const validationError = validateImageFile(file);
    if (validationError) {
        showToast(validationError, 'error');
        event.target.value = '';
        return;
    }

    try {
        showToast('Uploading thumbnail...');
        const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
        const publicUrl = await uploadFile(file, 'portfolio-assets', `projects/${Date.now()}-${safeName}`);
        document.getElementById('edit-project-thumb-url').value = publicUrl;
        updateThumbPreview(publicUrl);
        showToast('Thumbnail uploaded!');
    } catch (e) {
        showToast('Upload failed: ' + e.message, 'error');
    }
}

async function handleScreenshotsUpload(event) {
    const files = Array.from(event.target.files || []);
    if (files.length === 0) return;

    for (const file of files) {
        const validationError = validateImageFile(file);
        if (validationError) {
            showToast(`${file.name}: ${validationError}`, 'error');
            event.target.value = '';
            return;
        }
    }

    const textarea = document.getElementById('edit-project-screenshots');
    const existing = (textarea?.value || '')
        .split(/[\n,]/)
        .map(s => s.trim())
        .filter(Boolean);

    try {
        showToast(`Uploading ${files.length} screenshot(s)...`);
        for (const file of files) {
            const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
            const publicUrl = await uploadFile(file, 'portfolio-assets', `projects/screenshots/${Date.now()}-${safeName}`);
            existing.push(publicUrl);
        }
        if (textarea) textarea.value = existing.join('\n');
        event.target.value = '';
        showToast('Screenshots uploaded!');
    } catch (e) {
        showToast('Screenshot upload failed: ' + e.message, 'error');
    }
}

async function saveProjectEdit() {
    const id = document.getElementById('edit-project-id').value;
    const title = (document.getElementById('edit-project-title')?.value || '').trim();
    const rawSlug = (document.getElementById('edit-project-slug')?.value || '').trim();
    const slug = rawSlug ? rawSlug.toLowerCase() : slugifyProjectTitle(title);
    const repoRaw = (document.getElementById('edit-project-repo-url')?.value || '').trim();
    const demoRaw = (document.getElementById('edit-project-link')?.value || '').trim();
    const thumbRaw = (document.getElementById('edit-project-thumb-url')?.value || '').trim();
    const status = document.getElementById('edit-project-status')?.value || 'completed';
    const sortOrder = parseInt(document.getElementById('edit-project-sort-order')?.value || '0', 10) || 0;
    const featured = Boolean(document.getElementById('edit-project-featured')?.checked);
    const visible = Boolean(document.getElementById('edit-project-visible')?.checked);

    if (!title) {
        showToast('Project title is required.', 'error');
        return;
    }
    if (slug && !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
        showToast('Slug must use lowercase letters, numbers, and hyphens only.', 'error');
        return;
    }
    if (repoRaw && !safeHttpUrl(repoRaw)) {
        showToast('Repo URL must start with https:// or http://', 'error');
        return;
    }
    if (demoRaw && !safeHttpUrl(demoRaw)) {
        showToast('Demo URL must start with https:// or http://', 'error');
        return;
    }
    if (thumbRaw && !safeImageUrl(thumbRaw)) {
        showToast('Thumbnail URL must be a valid https:// or http:// URL.', 'error');
        return;
    }
    if (!['completed', 'in-progress', 'prototype'].includes(status)) {
        showToast('Invalid project status.', 'error');
        return;
    }
    if (featured) {
        const supabaseForFeatured = getSupabase();
        const { data: featuredProjects, error: featuredError } = await supabaseForFeatured
            .from('projects')
            .select('id, featured, is_featured');
        if (featuredError) {
            showToast('Error: ' + featuredError.message, 'error');
            return;
        }
        const featuredCount = (featuredProjects || []).filter(project =>
            String(project.id) !== String(id) &&
            Boolean(project.featured ?? project.is_featured)
        ).length;
        if (featuredCount >= 3) {
            showToast('Only 3 selected projects are allowed. Unpin one first.', 'error');
            return;
        }
    }

    const screenshotsRaw = (document.getElementById('edit-project-screenshots')?.value || '')
        .split(/[\n,]/)
        .map(s => s.trim())
        .filter(Boolean);
    for (const sUrl of screenshotsRaw) {
        if (!safeHttpUrl(sUrl)) {
            showToast('All screenshot URLs must start with https:// or http://', 'error');
            return;
        }
    }

    const techStack = (document.getElementById('edit-project-tech-stack')?.value || '')
        .split(',')
        .map(s => s.trim())
        .filter(Boolean);

    const payload = {
        title,
        slug: slug || null,
        summary: (document.getElementById('edit-project-summary')?.value || '').trim(),
        description: (document.getElementById('edit-project-desc')?.value || '').trim(),
        overview: (document.getElementById('edit-project-overview')?.value || '').trim(),
        contribution: (document.getElementById('edit-project-contribution')?.value || '').trim(),
        problem: (document.getElementById('edit-project-problem')?.value || '').trim(),
        solution: (document.getElementById('edit-project-solution')?.value || '').trim(),
        architecture: (document.getElementById('edit-project-architecture')?.value || '').trim(),
        tech_stack: techStack,
        language: (document.getElementById('edit-project-language')?.value || '').trim() || null,
        algorithms: (document.getElementById('edit-project-algorithms')?.value || '').trim(),
        challenges: (document.getElementById('edit-project-challenges')?.value || '').trim(),
        outcome: (document.getElementById('edit-project-outcome')?.value || '').trim(),
        repo_url: repoRaw || null,
        github_url: repoRaw || null,
        demo_url: demoRaw || null,
        link: demoRaw || null,
        homepage_url: demoRaw || null,
        status,
        featured,
        is_featured: featured,
        visible,
        sort_order: sortOrder,
        display_order: visible ? sortOrder : -1,
        screenshots: screenshotsRaw,
        thumbnail_url: safeHttpUrl(thumbRaw) || null,
        manual_override: true,
        updated_at: new Date().toISOString()
    };

    try {
        const supabase = getSupabase();

        if (slug) {
            const { data: existingSlug, error: slugErr } = await supabase
                .from('projects')
                .select('id')
                .eq('slug', slug)
                .neq('id', id)
                .maybeSingle();
            if (slugErr) throw slugErr;
            if (existingSlug) {
                showToast('Slug is already in use by another project.', 'error');
                return;
            }
        }

        const { data: rows, error } = await supabase
            .from('projects')
            .update(payload)
            .eq('id', id)
            .select('id');

        if (error) throw error;
        if (!rows || rows.length === 0) {
            throw new Error('Save blocked: not an admin session or row not found');
        }

        showToast('Project updated successfully!', 'success');
        closeProjectModal();
        loadProjects();
        await logActivity('Edited Project Details', { title: payload.title, slug: payload.slug, id });
    } catch (e) {
        console.error('Save error:', e);
        const isUniqueViolation = e && (
            e.code === '23505' ||
            String(e.message || '').includes('23505') ||
            String(e.message || '').includes('projects_slug_unique_idx')
        );
        if (isUniqueViolation) {
            showToast('Slug is already in use by another project. Please choose a unique slug.', 'error');
        } else {
            showToast('Save failed: ' + (e.message || 'Unknown error'), 'error');
        }
    }
}

// ── GitHub Sync (Client-Side) ──

async function triggerSync() {
    const btn = document.getElementById('trigger-sync-btn');
    const wrap = document.getElementById('sync-progress-wrap');
    const bar = document.getElementById('sync-progress-bar');
    const label = document.getElementById('sync-progress-label');
    const errBox = document.getElementById('sync-error-box');

    // 1. Try Server-Side Sync first (More reliable, avoids IP rate limits)
    btn.disabled = true;
    btn.textContent = '⏳ Requesting Server Sync…';
    wrap.style.display = 'block';
    bar.style.width = '20%';
    label.textContent = 'Contacting server...';
    errBox.style.display = 'none';

    try {
        const headers = await getAuthHeaders();
        const response = await fetch('/api/sync-now', {
            method: 'POST',
            headers: headers
        });
        if (response.ok) {
            bar.style.width = '100%';
            label.textContent = '✅ Server sync started in background! Status will update in a few seconds.';
            showToast('Server sync triggered!', 'success');

            // Wait and refresh
            setTimeout(async () => {
                await updateSyncUI();
                loadProjects();
                btn.disabled = false;
                btn.textContent = '🚀 Sync Now';
                setTimeout(() => { wrap.style.display = 'none'; }, 2000);
            }, 3000);
            return;
        }
    } catch (e) {
        console.warn('Server sync unavailable, falling back to browser sync.');
    }

    // 2. Fallback to Client-Side Sync (TODO: GitHub sync will move server-side in Phase 3)
    const username = (document.getElementById('sync-username')?.value || '').trim();
    if (!username) {
        showToast('Enter your GitHub username first', 'error');
        btn.disabled = false;
        btn.textContent = '🚀 Sync Now';
        wrap.style.display = 'none';
        return;
    }

    setGitHubCredentials(username, '');
    btn.textContent = '⏳ Browser Syncing…';
    bar.style.width = '30%';

    try {
        const result = await runGitHubSync((message, pct) => {
            bar.style.width = pct + '%';
            label.textContent = message;
        });

        bar.style.width = '100%';
        label.textContent = `✅ Done! Synced ${result.synced} repositories.`;

        if (result.errors.length > 0) {
            errBox.style.display = 'block';
            errBox.textContent = 'Partial errors: ' + result.errors.slice(0, 3).join(' | ');
        }

        showToast(`Sync complete! ${result.synced} repos synced.`, 'success');
        await logActivity('GitHub Sync Performed (Browser)', { synced: result.synced, total: result.total });
        await updateSyncUI();
        loadProjects();

    } catch (e) {
        bar.style.width = '100%';
        bar.style.background = '#ef4444';
        label.textContent = '❌ Sync failed: ' + e.message;
        errBox.style.display = 'block';
        errBox.textContent = e.message;
        showToast('Sync failed: ' + e.message, 'error');
    } finally {
        btn.disabled = false;
        btn.textContent = '🚀 Sync Now';
        setTimeout(() => { wrap.style.display = 'none'; bar.style.background = 'linear-gradient(90deg,#6366f1,#ec4899)'; }, 5000);
    }
}

async function updateSyncUI() {
    const badge = document.getElementById('sync-status-badge');
    const timeEl = document.getElementById('sync-last-time');
    const countEl = document.getElementById('sync-repo-count');
    if (!badge) return;

    try {
        const status = await getSyncStatus();
        badge.textContent = status.status || 'never';
        badge.className = 'badge ' + (status.status || '');
        timeEl.textContent = status.last_sync ? new Date(status.last_sync).toLocaleString() : 'Never';

        // Count projects
        const supabase = getSupabase();
        const { count } = await supabase.from('projects').select('id', { count: 'exact', head: true });
        if (countEl) countEl.textContent = count ?? '—';
    } catch (_) {
        badge.textContent = 'error';
        badge.className = 'badge failed';
    }
}

function saveGitHubCredentials() {
    // TODO: GitHub sync will move server-side in Phase 3 (no PAT stored in localStorage)
    const username = document.getElementById('sync-username')?.value.trim();
    if (username) {
        setGitHubCredentials(username, '');
        localStorage.setItem('gh_sync_username', username);
        showToast('GitHub username saved.', 'success');
    }
}


// ── Contact & Socials ────────────────────────
async function saveContact() {
    currentData.contact.email = document.getElementById('contact-email-admin').value;
    await persistData();
}

// ── Messages Management (Supabase) ──────────

async function loadMessages() {
    const grid = document.getElementById('messages-grid');
    if (!grid) return;

    grid.innerHTML = '<p style="color:var(--text-muted);">Loading messages…</p>';
    try {
        const supabase = getSupabase();
        const { data: messages, error } = await supabase
            .from('contact_messages')
            .select('*')
            .order('created_at', { ascending: false })
            .limit(100);

        if (error) throw error;

        if (!messages || messages.length === 0) {
            grid.innerHTML = '<p style="color:var(--text-muted);">No messages found.</p>';
            return;
        }

        grid.innerHTML = messages.map(msg => {
            const time = escapeAdminHTML(new Date(msg.created_at).toLocaleString());
            const safeMsgId = escapeAdminHTML(msg.id);
            return `
            <div class="project-admin-card" id="msg-${safeMsgId}">
                <div class="project-admin-header">
                    <h4 style="margin:0;">${escapeAdminHTML(msg.name)}</h4>
                    <div style="font-size: 0.8rem; color: var(--text-muted);">${time}</div>
                </div>
                <div style="font-size: 0.9rem; color: #818cf8; margin-bottom: 8px;">
                    <a href="mailto:${escapeAdminHTML(msg.email)}" style="color: inherit; text-decoration: none;">✉️ ${escapeAdminHTML(msg.email)}</a>
                </div>
                <p class="project-admin-desc" style="white-space: pre-wrap; margin-bottom: 12px; padding: 10px; background: rgba(0,0,0,0.2); border-radius: 6px;">${escapeAdminHTML(msg.message)}</p>
                <div class="project-admin-footer">
                    <button class="btn-admin btn-danger-admin" style="padding: 4px 10px; font-size: 0.8rem; width: auto;" onclick="deleteMessage('${safeMsgId}')">🗑️ Delete</button>
                </div>
            </div>
        `}).join('');
    } catch (e) {
        console.error('Error loading messages:', e);
        grid.innerHTML = `<p style="color:#f87171;">Error loading messages: ${escapeAdminHTML(e.message)}</p>`;
    }
}

async function deleteMessage(id) {
    if (!confirm('Are you sure you want to delete this message?')) return;
    try {
        const supabase = getSupabase();
        const { data: rows, error } = await supabase.from('contact_messages').delete().eq('id', id).select('id');
        if (error) throw error;
        if (!rows || rows.length === 0) {
            throw new Error('Save blocked: not an admin session or row not found');
        }
        showToast('Message deleted');
        loadMessages();
    } catch (e) {
        showToast('Error deleting message: ' + e.message, 'error');
    }
}
async function saveSocials() {
    currentData.socials.github = document.getElementById('social-github').value;
    currentData.socials.linkedin = document.getElementById('social-linkedin').value;
    currentData.socials.twitter = document.getElementById('social-twitter').value;
    currentData.socials.instagram = document.getElementById('social-instagram').value;
    const prev = await persistData();
    await logActivity('Updated Social Links', currentData.socials, prev);
}

async function saveFooter() {
    currentData.footer.copyrightText = document.getElementById('footer-text').value;
    const prev = await persistData();
    await logActivity('Updated Footer Text', { copyright: currentData.footer.copyrightText }, prev);
}

// ── Core Functionality ───────────────────────
async function persistData() {
    try {
        // Fetch current data from DB before overwriting to save as snapshot
        const previousData = await getData();

        await saveData(currentData);
        showToast('Changes saved to Supabase!', 'success');
        return previousData; // Return previous state for logging
    } catch (e) {
        const msg = e && e.message ? e.message : 'Save blocked: not an admin session or row not found';
        showToast(msg, 'error');
        console.error('Save error:', e);
        return false;
    }
}

function showToast(msg, type = 'success') {
    const toast = document.getElementById('toast');
    toast.textContent = msg;
    toast.className = 'toast show'; // Reset and show
    if (type === 'error') toast.classList.add('toast-error');
    else toast.classList.add('toast-success');

    setTimeout(() => toast.classList.remove('show'), 3000);
}

// ── Activity Logging & Undo ──

async function logActivity(action, details, snapshot = null) {
    try {
        const supabase = getSupabase();
        const payload = {
            action,
            details: details || {}
        };
        if (snapshot) payload.details.snapshot = snapshot;

        const { data: rows, error } = await supabase.from('admin_logs').insert(payload).select('id');
        if (error) throw error;
        if (!rows || rows.length === 0) {
            console.warn('Activity log insert blocked: not an admin session');
        }
    } catch (e) {
        console.error('Error logging activity:', e);
    }
}

async function loadActivityLogs() {
    const list = document.getElementById('activity-log-list');
    if (!list) return;

    list.innerHTML = '<p style="color:var(--text-muted);">Loading logs…</p>';
    try {
        const supabase = getSupabase();
        const { data: logs, error } = await supabase
            .from('admin_logs')
            .select('*')
            .order('created_at', { ascending: false })
            .limit(100);

        if (error) throw error;

        if (!logs || logs.length === 0) {
            list.innerHTML = '<p style="color:var(--text-muted);">No activity recorded yet.</p>';
            return;
        }

        list.innerHTML = logs.map(log => {
            const time = escapeAdminHTML(new Date(log.created_at).toLocaleString());
            const safeLogId = escapeAdminHTML(log.id);
            const hasSnapshot = log.details && log.details.snapshot;

            // Clean details for display (remove snapshot)
            const displayDetails = { ...log.details };
            delete displayDetails.snapshot;

            return `
            <div class="activity-log-item" style="background: rgba(255,255,255,0.03); border-radius: 8px; padding: 12px; margin-bottom: 10px; border-left: 3px solid var(--accent);">
                <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px;">
                    <div>
                        <strong style="color: var(--text-bright);">${escapeAdminHTML(log.action)}</strong>
                        <span style="font-size: 0.75rem; color: var(--text-muted); margin-left: 10px;">${time}</span>
                    </div>
                    ${hasSnapshot ? `<button class="btn-admin btn-secondary-admin" style="padding: 4px 10px; font-size: 0.75rem; width: auto;" onclick="revertToSnapshot('${safeLogId}')">↩ Undo/Revert</button>` : ''}
                </div>
                <div style="font-size: 0.85rem; color: var(--text-muted); font-family: monospace; white-space: pre-wrap; overflow-x: auto; background: rgba(0,0,0,0.2); padding: 8px; border-radius: 4px;">
                    ${escapeAdminHTML(JSON.stringify(displayDetails, null, 2))}
                </div>
            </div>
        `}).join('');
    } catch (e) {
        console.error('Error loading logs:', e);
        list.innerHTML = `<p style="color:#f87171;">Error loading logs: ${escapeAdminHTML(e.message)}</p>`;
    }
}

async function revertToSnapshot(logId) {
    if (!confirm('Revert all settings to this previous state? This will overwrite your current changes.')) return;

    try {
        const supabase = getSupabase();
        const { data: log, error } = await supabase
            .from('admin_logs')
            .select('details')
            .eq('id', logId)
            .single();

        if (error) throw error;
        if (!log.details.snapshot) throw new Error('No snapshot found for this log entry.');

        showToast('Reverting data...', 'info');
        const snapshot = log.details.snapshot;

        await saveData(snapshot);

        // Log the revert itself
        await logActivity('Reverted to previous state', { reverted_from_log_id: logId });

        showToast('Successfully reverted! Reloading dashboard...', 'success');
        setTimeout(() => location.reload(), 1500);

    } catch (e) {
        alert('Revert failed: ' + e.message);
    }
}

async function exportData() {
    await exportPortfolioData();
}

async function handleImport(e) {
    const file = e.target.files[0];
    if (!file) return;
    try {
        const data = await importData(file);
        currentData = data;
        loadDashboard();
        showToast('Data imported successfully!');
    } catch (err) {
        showToast('Import failed: ' + err.message);
    }
}

function resetToDefaults() {
    const modal = document.getElementById('reset-confirm-modal');
    if (modal) { modal.style.display = 'block'; return; }
    doReset();
}

async function doReset() {
    await hardReset();
}

async function changePassword() {
    const next = document.getElementById('new-password').value.trim();
    const confirm = document.getElementById('confirm-password').value.trim();
    const supabase = getSupabase();

    if (next !== confirm) return alert('New passwords do not match.');
    if (next.length < 6) return alert('Password too short (min 6 chars).');

    const { error } = await supabase.auth.updateUser({ password: next });

    if (error) {
        alert('Update failed: ' + error.message);
    } else {
        alert('Password changed! Relogging...');
        await supabase.auth.signOut();
        location.reload();
    }
}

// ── Admin: Bulk Thumbnail Generation ────────────────────────────────────────

/**
 * Called from the "🖼️ Generate Thumbnails" button in the Admin Projects section.
 * Runs bulkGenerateThumbnails() from thumbnail-service.js and shows live progress.
 */
async function adminGenerateThumbnails() {
    const btn = document.getElementById('admin-gen-thumbs-btn');
    const wrap = document.getElementById('admin-thumb-progress-wrap');
    const bar  = document.getElementById('admin-thumb-progress-bar');
    const lbl  = document.getElementById('admin-thumb-progress-label');

    if (!btn) return;

    // Guard: thumbnail service must be loaded
    if (typeof bulkGenerateThumbnails !== 'function') {
        showToast('Thumbnail service not loaded. Add thumbnail-service.js to admin page.', 'error');
        return;
    }

    btn.disabled = true;
    btn.textContent = '⏳ Generating…';
    if (wrap) wrap.style.display = 'block';
    if (bar)  bar.style.width = '0%';
    if (lbl)  lbl.textContent = 'Starting…';

    try {
        const result = await bulkGenerateThumbnails((done, total, title) => {
            const pct = total > 0 ? Math.round((done / total) * 100) : 0;
            if (bar) bar.style.width = pct + '%';
            if (lbl) lbl.textContent = total > 0
                ? `Processing ${done}/${total}: ${title}`
                : 'All thumbnails already set!';
        });

        if (lbl) lbl.textContent = `✅ Done! ${result.resolved} resolved, ${result.failed} failed.`;
        showToast(`Thumbnails generated: ${result.resolved} updated!`, 'success');
        await logActivity('Generated Thumbnails (Bulk)', { resolved: result.resolved, failed: result.failed });

        // Reload the projects grid to show new thumbnails
        setTimeout(() => {
            loadProjects();
            if (wrap) wrap.style.display = 'none';
        }, 2500);
    } catch (e) {
        if (lbl) lbl.textContent = '❌ Error: ' + e.message;
        showToast('Thumbnail generation failed: ' + e.message, 'error');
    } finally {
        btn.disabled = false;
        btn.textContent = '🖼️ Generate Thumbnails';
    }
}
