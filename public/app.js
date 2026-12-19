/**
 * Vendhan Sports Academy - Single-Page Application (SPA) Engine
 * Theme: White, Athletic Orange, Sports Green, Alert Red
 *
 * Core Features:
 * - Admin-Only Logo Upload & Persistence (Server-backed + LocalStore)
 * - Coach Dashboard:
 *   * Interactive 6-Sport Selection Grid & Today's Attendance Marking
 *   * Attendance View as List (Attendance Logs with Filters)
 *   * Fees View as List (Dual Tuition & Kit Fees Ledger with Fees Icon Trigger)
 * - Head Coach Dashboard:
 *   * 6-Discipline Coaches Supervision & Today's Marking
 *   * Attendance View as List
 *   * Attendance View as List
 *   * Fees View as List
 * - Admin Dashboard:
 *   * Full Users, Attendance List, Fees List, Salaries, and CMS with Logo Editor
 * - Student Portal:
 *   * Dual Tuition & Kit Fee Tracking with Progress Bars and Attendance Analytics
 */

function localISODate(d = new Date()) {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function formatDisplayDate(value) {
  if (!value) return '—';
  const raw = String(value).trim();
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(raw);
  if (m) return `${m[3]}-${m[2]}-${m[1]}`;
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return raw;
  return `${String(parsed.getDate()).padStart(2, '0')}-${String(parsed.getMonth() + 1).padStart(2, '0')}-${parsed.getFullYear()}`;
}

function jsStrEsc(value) {
  return String(value ?? '').replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/"/g, '&quot;');
}

// Global Application State
const state = {
  token: localStorage.getItem('vsa_token') || null,
  user: JSON.parse(localStorage.getItem('vsa_user') || 'null'),
  academyInfo: null,
  currentTab: 'overview',
  activePortalTab: 'admin',
  coachTab: 'workspace', // 'workspace' | 'attendance_list' | 'fees_list'
  headCoachTab: 'supervision', // 'supervision' | 'coach_attendance_list' | 'student_attendance_list' | 'fees_list'
  activeAppPage: 'home',
  activeAppFeature: null,
  scheduleDayFilter: 'All',
  publicScheduleExpanded: false,
  publicAchievementsExpanded: false,
  publicEventsExpanded: false,
  publicGalleryExpanded: false,
  selectedSportFilter: 'Roller Skating', // Active sport in Coach Grid
  selectedDate: localISODate(),
  usersList: [],
  attendanceRecords: [],
  studentDashboardData: null,
  loading: false
};

// 6 Core Sports Metadata
const ACADEMY_SPORTS = [
  {
    id: 'Roller Skating',
    name: 'Roller Skating',
    icon: 'fa-person-skating',
    gradient: 'from-orange-500 to-amber-500',
    color: 'text-orange-600',
    badge: 'bg-orange-50 text-orange-700 border-orange-200',
    description: '200m banked oval track, speed inline racing, slalom agility and state championship trials.'
  },
  {
    id: 'Archery',
    name: 'Archery',
    icon: 'fa-bullseye',
    gradient: 'from-amber-500 to-yellow-500',
    color: 'text-amber-600',
    badge: 'bg-amber-50 text-amber-700 border-amber-200',
    description: '70m Olympic recurve and compound range, ballistic stance drills & tournament precision.'
  },
  {
    id: 'Badminton',
    name: 'Badminton',
    icon: 'fa-shuttlecock',
    gradient: 'from-blue-500 to-cyan-600',
    color: 'text-blue-600',
    badge: 'bg-blue-50 text-blue-700 border-blue-200',
    description: 'Badminton training and court sessions.'
  },
  {
    id: 'Football',
    name: 'Football',
    icon: 'fa-futbol',
    gradient: 'from-emerald-500 to-green-600',
    color: 'text-emerald-600',
    badge: 'bg-green-50 text-green-700 border-green-200',
    description: 'FIFA-standard turf pitch, positional defending, passing triangles & youth academy cups.'
  },
  {
    id: 'Yoga',
    name: 'Yoga',
    icon: 'fa-spa',
    gradient: 'from-teal-500 to-emerald-600',
    color: 'text-teal-600',
    badge: 'bg-teal-50 text-teal-700 border-teal-200',
    description: 'Hatha and Vinyasa asanas, core flexibility, respiratory pranayama & mental poise.'
  },
  {
    id: 'Physical Fitness',
    name: 'Physical Fitness',
    icon: 'fa-dumbbell',
    gradient: 'from-red-500 to-orange-600',
    color: 'text-red-600',
    badge: 'bg-red-50 text-red-700 border-red-200',
    description: 'High-intensity plyometrics, core endurance, sprint agility & cardiovascular conditioning.'
  },
  {
    id: 'Silambam',
    name: 'Silambam',
    icon: 'fa-wand-magic-sparkles',
    gradient: 'from-orange-600 to-red-600',
    color: 'text-orange-700',
    badge: 'bg-orange-50 text-orange-800 border-orange-200',
    description: 'Traditional Tamil martial arts, rapid staff spins, footwork sparring & weapon routines.'
  }
];

// -------------------------------------------------------------
// 1. API Client Helper
// -------------------------------------------------------------
const api = {
  async request(endpoint, options = {}) {
    const headers = {
      'Content-Type': 'application/json',
      ...(options.headers || {})
    };

    if (state.token) {
      headers['Authorization'] = `Bearer ${state.token}`;
    }

    try {
      const response = await fetch(endpoint, {
        ...options,
        headers
      });

      const text = await response.text();
      let data;
      try {
        data = JSON.parse(text);
      } catch {
        data = text;
      }

      if (!response.ok) {
        if (response.status === 401 && state.token) {
          auth.logout(false);
          ui.toast('Session expired. Please sign in again.', 'error');
        }
        const message = typeof data === 'string'
          ? (data || `Request failed with status ${response.status}`)
          : (data && data.message) || `Request failed with status ${response.status}`;
        throw new Error(message);
      }

      return data;
    } catch (err) {
      console.error(`API Error on ${endpoint}:`, err);
      throw err;
    }
  },

  get(endpoint) {
    return this.request(endpoint, { method: 'GET' });
  },

  post(endpoint, body) {
    return this.request(endpoint, {
      method: 'POST',
      body: JSON.stringify(body)
    });
  },

  put(endpoint, body) {
    return this.request(endpoint, {
      method: 'PUT',
      body: JSON.stringify(body)
    });
  },

  delete(endpoint) {
    return this.request(endpoint, { method: 'DELETE' });
  }
};

window.api = api;

// -------------------------------------------------------------
// 2. Authentication Controller
// -------------------------------------------------------------
const auth = {
  async login(username, password) {
    try {
      ui.showLoading();
      const res = await api.post('/api/login', { username, password });

      if (res.success && res.token) {
        if (res.user?.role !== state.activePortalTab) {
          throw new Error('These credentials do not match the selected sign-in portal. Please choose the correct portal and try again.');
        }
        state.token = res.token;
        state.user = res.user;
        state.studentDashboardData = null;
        localStorage.setItem('vsa_token', res.token);
        localStorage.setItem('vsa_user', JSON.stringify(res.user));


        ui.closeModal('modal-login');
        ui.toast(`Welcome back, ${res.user.name}! (${res.user.role.toUpperCase()})`, 'success');
        
        state.currentTab = 'overview';
        state.coachTab = 'workspace';
        state.headCoachTab = 'supervision';
        state.activeAppPage = 'home';
        state.activeAppFeature = null;
        if (location.hash.startsWith('#app/')) history.replaceState({ app: true }, '', location.pathname + location.search);
        router.render();
      }
    } catch (err) {
      const errBox = document.getElementById('login-error');
      if (errBox) {
        errBox.textContent = err.message || 'Login failed. Please verify credentials.';
        errBox.classList.remove('hidden');
      }
      ui.toast(err.message || 'Authentication error', 'error');
    } finally {
      ui.hideLoading();
    }
  },

  fillCredentials(username, password) {
    const uInput = document.getElementById('login-username');
    const pInput = document.getElementById('login-password');
    if (uInput) uInput.value = username;
    if (pInput) pInput.value = password;
    const errBox = document.getElementById('login-error');
    if (errBox) errBox.classList.add('hidden');
  },

  quickLogin(username, password) {
    this.fillCredentials(username, password);
    this.login(username, password);
  },

  handleLoginSubmit(e) {
    e.preventDefault();
    const username = document.getElementById('login-username').value;
    const password = document.getElementById('login-password').value;
    this.login(username, password);
  },

  logout(showToast = true) {
    state.token = null;
    state.user = null;
    state.studentDashboardData = null;
    state.currentTab = 'overview';
    state.coachTab = 'workspace';
    state.headCoachTab = 'supervision';
    state.activeAppPage = 'home';
    state.activeAppFeature = null;
    if (location.hash.startsWith('#app/')) history.replaceState({}, '', location.pathname + location.search);
    localStorage.removeItem('vsa_token');
    localStorage.removeItem('vsa_user');

    if (showToast) {
      ui.toast('Logged out successfully.', 'info');
    }
    router.render();
  }
};

window.auth = auth;

// -------------------------------------------------------------
// 3. UI Helpers & Logo Handling (Admin Controlled)
// -------------------------------------------------------------
const ui = {
  toast(message, type = 'info') {
    const container = document.getElementById('toast-container');
    if (!container) return;

    const toast = document.createElement('div');
    toast.className = `pointer-events-auto flex items-center gap-3 px-4 py-3 rounded-xl shadow-lg text-sm font-semibold border transition-all duration-300 transform translate-y-2 opacity-0 ${
      type === 'success'
        ? 'bg-sportsGreen-50 text-sportsGreen-700 border-sportsGreen-200'
        : type === 'error'
        ? 'bg-sportsRed-50 text-sportsRed-700 border-sportsRed-200'
        : 'bg-white text-slate-800 border-slate-200'
    }`;

    const icon =
      type === 'success'
        ? '<i class="fa-solid fa-circle-check text-sportsGreen-600"></i>'
        : type === 'error'
        ? '<i class="fa-solid fa-circle-exclamation text-sportsRed-600"></i>'
        : '<i class="fa-solid fa-circle-info text-brand-600"></i>';

    toast.innerHTML = `${icon} <span>${message}</span>`;
    container.appendChild(toast);

    setTimeout(() => {
      toast.classList.remove('translate-y-2', 'opacity-0');
    }, 10);

    setTimeout(() => {
      toast.classList.add('opacity-0', 'translate-y-2');
      setTimeout(() => toast.remove(), 300);
    }, 3500);
  },

  openModal(modalId) {
    const modal = document.getElementById(modalId);
    if (modal) modal.classList.remove('hidden');
  },

  closeModal(modalId) {
    const modal = document.getElementById(modalId);
    if (modal) modal.classList.add('hidden');
  },

  selectPortalTab(portalId = 'admin') {
    state.activePortalTab = portalId;
    const tabAdmin = document.getElementById('tab-portal-admin');
    const tabHeadCoach = document.getElementById('tab-portal-head-coach');
    const tabCoach = document.getElementById('tab-portal-coach');
    const tabStudent = document.getElementById('tab-portal-student');
    const infoBox = document.getElementById('portal-info-box');
    const submitLabel = document.getElementById('login-submit-label');
    const userLabel = document.getElementById('login-username-label');
    const userInput = document.getElementById('login-username');

    if (!tabAdmin || !tabHeadCoach || !tabCoach || !tabStudent || !infoBox) return;

    const activeClass = 'bg-white text-brand-600 shadow-xs border border-slate-200';
    const inactiveClass = 'text-slate-600 hover:text-slate-900';

    const portalTabs = { admin: tabAdmin, head_coach: tabHeadCoach, coach: tabCoach, student: tabStudent };
    Object.entries(portalTabs).forEach(([role, tab]) => {
      const active = role === portalId;
      tab.className = `py-2 px-1 rounded-lg text-xs font-bold transition flex flex-col items-center gap-1 cursor-pointer ${active ? activeClass : inactiveClass}`;
      tab.setAttribute('aria-pressed', String(active));
    });
    const errorBox = document.getElementById('login-error');
    if (errorBox) errorBox.classList.add('hidden');

    if (portalId === 'admin') {
      if (userLabel) userLabel.textContent = 'Administrator ID / Username';
      if (userInput) userInput.placeholder = 'e.g. admin';
      if (submitLabel) submitLabel.textContent = 'Sign In to Admin Portal';

      infoBox.className = 'mb-5 p-3.5 rounded-xl bg-green-50/80 border border-green-200 text-xs';
      infoBox.innerHTML = `
        <div class="flex items-center justify-between font-bold text-green-950 mb-1.5">
          <span class="flex items-center gap-1.5"><i class="fa-solid fa-shield-halved text-brand-600"></i> Admin Portal Preset:</span>
          <span class="font-mono text-[11px] text-slate-500">Superuser</span>
        </div>
        
        <div class="p-2.5 rounded-lg bg-white border border-green-200 shadow-xs text-[11px] text-slate-600">
          Enter your administrator username and password to sign in. Demo credentials are not displayed for security.
        </div>
      `;
    } else if (portalId === 'head_coach') {
      if (userLabel) userLabel.textContent = 'Head Coach ID / Username';
      if (userInput) userInput.placeholder = 'Enter your Head Coach ID';
      if (submitLabel) submitLabel.textContent = 'Sign In as Head Coach';

      infoBox.className = 'mb-5 p-3.5 rounded-xl bg-green-50/80 border border-green-200 text-xs';
      infoBox.innerHTML = `
        <div class="flex items-center justify-between font-bold text-green-950 mb-1.5">
          <span class="flex items-center gap-1.5"><i class="fa-solid fa-user-tie text-brand-600"></i> Head Coach Portal</span>
          <span class="font-mono text-[11px] text-slate-500">Coaching oversight</span>
        </div>
        <div class="p-2.5 rounded-lg bg-white border border-green-200 shadow-xs text-[11px] text-slate-600">
          Sign in with the username and password assigned to your Head Coach account.
        </div>
      `;
    } else if (portalId === 'coach') {
      if (userLabel) userLabel.textContent = 'Coach ID / Username';
      if (userInput) userInput.placeholder = 'Enter your Coach ID';
      if (submitLabel) submitLabel.textContent = 'Sign In as Coach';

      infoBox.className = 'mb-5 p-3.5 rounded-xl bg-blue-50/80 border border-blue-200 text-xs';
      infoBox.innerHTML = `
        <div class="flex items-center justify-between font-bold text-blue-950 mb-1.5">
          <span class="flex items-center gap-1.5"><i class="fa-solid fa-whistle text-blue-600"></i> Coach Portal</span>
          <span class="font-mono text-[11px] text-slate-500">Coach access</span>
        </div>
        <div class="space-y-2">
          <div class="p-2 rounded-lg bg-white border border-blue-200 text-[11px] text-slate-600">
            Sign in with the username and password assigned to your Coach account.
          </div>
        </div>
      `;
    } else if (portalId === 'student') {
      if (userLabel) userLabel.textContent = 'Allocated Student ID';
      if (userInput) userInput.placeholder = 'e.g. student1, STU-2026-001';
      if (submitLabel) submitLabel.textContent = 'Sign In to Student Portal';

      infoBox.className = 'mb-5 p-3.5 rounded-xl bg-green-50/80 border border-green-200 text-xs';
      infoBox.innerHTML = `
        <div class="flex items-center justify-between font-bold text-green-950 mb-1.5">
          <span class="flex items-center gap-1.5"><i class="fa-solid fa-graduation-cap text-brand-600"></i> Student Portal:</span>
          <span class="font-mono text-[11px] text-slate-500">Trainee Access</span>
        </div>
        
        <div class="p-2.5 rounded-lg bg-white border border-green-200 shadow-xs text-[11px] text-slate-600">
          Sign in with the Student ID and password assigned by the academy.
        </div>
      `;
    }
  },

  openLoginModal(portalId = 'admin') {
    const errBox = document.getElementById('login-error');
    if (errBox) errBox.classList.add('hidden');
    this.openModal('modal-login');
    this.selectPortalTab(portalId);
  },

  toggleMobileMenu() {
    const menu = document.getElementById('mobile-nav');
    if (!menu) return;
    const isOpen = !menu.classList.toggle('hidden');
    document.getElementById('mobile-menu-btn')?.setAttribute('aria-expanded', String(isOpen));
  },

  togglePasswordVisibility(inputId) {
    const input = document.getElementById(inputId);
    if (input) {
      input.type = input.type === 'password' ? 'text' : 'password';
    }
  },

  applyCustomLogo(logoUrl) {
    [
      ['header-logo-image', 'header-default-crest'],
      ['footer-logo-image', 'footer-default-crest']
    ].forEach(([imageId, crestId]) => {
      const imgEl = document.getElementById(imageId);
      const defaultCrest = document.getElementById(crestId);
      if (!imgEl || !defaultCrest) return;
      if (logoUrl) {
        imgEl.src = logoUrl;
        imgEl.classList.remove('hidden');
        defaultCrest.classList.add('hidden');
      } else {
        imgEl.src = '';
        imgEl.classList.add('hidden');
        defaultCrest.classList.remove('hidden');
      }
    });
  },

  initLogo() {
    // Check academy info logo or local stored custom logo
    const savedLogo = (state.academyInfo && state.academyInfo.logoUrl) || localStorage.getItem('vsa_custom_logo');
    if (savedLogo) {
      this.applyCustomLogo(savedLogo);
    }
  },

  openProfile() {
    if (!state.user) {
      ui.openLoginModal();
      return;
    }
    router.navigateApp('profile');
  },

  showLoading() {
    state.loading = true;
  },

  hideLoading() {
    state.loading = false;
  }
};

window.ui = ui;

// -------------------------------------------------------------
// 4. View Rendering Router
// -------------------------------------------------------------
const router = {
  async init() {
    try {
      const res = await api.get('/api/academy-info');
      state.academyInfo = res.data;
    } catch (e) {
      console.warn('Could not load academy info initially');
    }
    ui.initLogo();
    window.addEventListener('popstate', () => {
      if (state.user) {
        const route = location.hash.match(/^#app\/([^/]+)(?:\/(.+))?$/);
        state.activeAppPage = route?.[1] || 'home';
        state.activeAppFeature = route?.[2] || null;
        this.render();
      }
    });
    window.addEventListener('hashchange', () => {
      if (!state.user) this.updatePublicNav();
    });
    this.render();
  },

  render() {
    document.body.classList.toggle('is-authenticated-app', Boolean(state.user));
    if (!state.user) {
      document.body.classList.remove('has-sidebar', 'mgmt-wide');
      const sidebarEl = document.getElementById('app-sidebar');
      if (sidebarEl) sidebarEl.innerHTML = '';
    }
    this.renderAuthButtons();
    const root = document.getElementById('app-root');
    if (!root) return;

    // When authenticated, hide the public marketing header and use the app header.
    const publicHeader = document.querySelector('header.public-header');
    if (publicHeader) publicHeader.style.display = state.user ? 'none' : '';

    if (state.user) {
      const route = location.hash.match(/^#app\/([^/]+)(?:\/(.+))?$/);
      if (route) {
        state.activeAppPage = route[1];
        state.activeAppFeature = route[2] || null;
      }
      if (state.activeAppPage === 'feature' && !this.isAllowedAppFeature(state.user.role, state.activeAppFeature)) {
        state.activeAppPage = 'home';
        state.activeAppFeature = null;
      }
      if (state.activeAppPage === 'sport-details' && state.user.role !== 'student') {
        state.activeAppPage = 'sports';
        state.activeAppFeature = null;
      }
      if (!['home', 'sports', 'sport-details', 'attendance', 'fees', 'profile', 'tools', 'feature'].includes(state.activeAppPage)) {
        state.activeAppPage = 'home';
      }
      // No left sidebar, no duplicate menus: shell holds app header + page only.
      document.body.classList.remove('has-sidebar', 'mgmt-wide');
      root.innerHTML = `${this.renderAppHeader()}<div class="app-shell" id="app-shell"></div>`;
      this.renderAppPage();
      return;
    }

    root.innerHTML = this.renderPublicLanding();
    this.updatePublicNav();
  },

  // -----------------------------------------------------------
  // Authenticated App Header (no sidebar, no duplicate menus)
  // -----------------------------------------------------------
  renderAppHeader() {
    const user = state.user || {};
    const roleLabel = {
      admin: 'Administrator',
      head_coach: 'Head Coach',
      coach: 'Coach',
      student: 'Student'
    }[user.role] || user.role;
    const initial = (user.name || 'A').charAt(0).toUpperCase();
    const logoUrl = state.academyInfo?.logoUrl || localStorage.getItem('vsa_custom_logo') || '';
    return `
      <header class="app-auth-header">
        <div class="app-header-inner">
          <div class="app-header-brand" onclick="window.router.navigateApp('home')" style="cursor:pointer;">
            ${logoUrl ? `<img class="app-header-logo-img" src="${mgmtEsc(logoUrl)}" alt="Vendhan Sports Academy logo" />` : `<div class="app-header-mark"><i class="fa-solid fa-trophy"></i></div>`}
            <div>
              <div class="app-header-name">Vendhan Sports Academy</div>
            </div>
          </div>
          <div class="app-header-actions">
            <button type="button" class="app-header-user" onclick="window.router.navigateApp('profile')" title="Profile">
              <span class="app-header-user-name">${mgmtEsc(user.name || '')}</span>
              <span class="app-header-user-role">${mgmtEsc(roleLabel)}</span>
            </button>
            <button type="button" class="app-header-profile" onclick="window.router.navigateApp('profile')" title="Profile" aria-label="Profile">${mgmtEsc(initial)}</button>
            <button type="button" class="app-header-logout" onclick="window.auth.logout()" title="Log out"><i class="fa-solid fa-arrow-right-from-bracket"></i><span>Logout</span></button>
          </div>
        </div>
      </header>
    `;
  },


  updatePublicNav() {
    const section = location.hash.match(/^#([^/]+)/)?.[1] || 'home';
    document.querySelectorAll('.public-desktop-nav a, .public-mobile-nav a').forEach((link) => {
      if (link.hash === `#${section}`) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    });
    const homeView = document.getElementById('public-home-view');
    const detailView = document.getElementById('public-detail-view');
    if (!homeView || !detailView) return;

    const activeDetail = [...detailView.querySelectorAll('[data-public-page]')]
      .find((page) => page.dataset.publicPage === section) || null;
    homeView.hidden = Boolean(activeDetail);
    detailView.hidden = !activeDetail;
    detailView.querySelectorAll('[data-public-page]').forEach((page) => {
      page.hidden = page !== activeDetail;
    });
    if (activeDetail) window.scrollTo(0, 0);
  },

  renderAuthButtons() {
    const container = document.getElementById('auth-buttons-container');
    if (!container) return;

    if (!state.user) {
      container.innerHTML = `
        <button aria-label="Sign in" title="Sign in" onclick="window.ui.openLoginModal()" class="public-sign-in-button px-5 py-2 rounded-xl text-sm font-semibold bg-brand-600 hover:bg-brand-500 text-white shadow-md shadow-brand-600/30 transition flex items-center gap-2">
          <i class="fa-solid fa-arrow-right-to-bracket"></i> Sign In
        </button>
      `;
    } else {
      container.innerHTML = `
        <button onclick="window.ui.openProfile()" title="Open Profile" class="app-header-avatar" aria-label="Open profile">
          <span>${(state.user.name || 'A').charAt(0).toUpperCase()}</span>
        </button>
      `;
    }
  },

  renderBottomNav() {
    const nav = document.getElementById('app-bottom-nav');
    if (!nav) return;
    if (!state.user) {
      nav.innerHTML = '';
      nav.style.display = 'none';
      return;
    }
    nav.style.display = '';

    const active = state.activeAppPage === 'feature'
      ? state.activeAppFeature
      : state.activeAppPage;
    const attendanceFeature = state.user.role === 'admin'
      ? 'attendance'
      : state.user.role === 'head_coach'
        ? 'student_attendance_list'
        : 'attendance_list';
    const feesFeature = state.user.role === 'admin' ? 'fees' : 'fees_list';
    const homeFeature = state.user.role === 'admin' ? 'overview' : state.user.role === 'head_coach' ? 'supervision' : null;
    nav.innerHTML = [
      { label: 'Home', icon: 'fa-house', page: 'home', selected: state.activeAppPage === 'home' || state.activeAppPage === 'tools' || (state.activeAppPage === 'feature' && homeFeature === active) },
      { label: 'Sports', icon: 'fa-medal', page: 'sports', selected: state.activeAppPage === 'sports' || state.activeAppPage === 'sport-details' || (state.activeAppPage === 'feature' && (active === 'workspace' || active === 'student_grid')) },
      { label: 'Attendance', icon: 'fa-calendar-check', page: 'attendance', selected: state.activeAppPage === 'attendance' || (state.activeAppPage === 'feature' && (active === attendanceFeature || (state.user.role === 'head_coach' && active === 'coach_attendance_list'))) },
      { label: 'Fees', icon: 'fa-receipt', page: 'fees', selected: state.activeAppPage === 'fees' || (state.activeAppPage === 'feature' && active === feesFeature) },
      { label: 'Profile', icon: 'fa-user', page: 'profile', selected: state.activeAppPage === 'profile' }
    ].filter((item) => !(state.user.role === 'coach' && item.page === 'fees')).map((item) => `
      <button type="button" class="${item.selected ? 'active' : ''}" onclick="window.router.navigateApp('${item.page}')" aria-label="${item.label}" ${item.selected ? 'aria-current="page"' : ''}>
        <i class="fa-solid ${item.icon}"></i><span>${item.label}</span>
      </button>
    `).join('');
  },

  navigateApp(page, feature = null, options = {}) {
    if (!state.user) {
      ui.openLoginModal();
      return;
    }
    if (page === 'feature' && !this.isAllowedAppFeature(state.user.role, feature)) return;
    state.activeAppPage = page;
    state.activeAppFeature = feature;
    const hash = page === 'feature' ? `#app/feature/${feature}` : `#app/${page}`;
    if (!options.popstate && location.hash !== hash) history.pushState({ app: true }, '', hash);
    this.render();
  },

  isAllowedAppFeature(role, feature) {
    const permitted = {
      admin: ['overview', 'users', 'student_profiles', 'student_list', 'archive', 'attendance', 'fees', 'salaries', 'cms', 'coaches', 'schedules', 'notifications'],
      head_coach: ['supervision', 'coach_attendance_list', 'student_grid', 'student_profiles_hc', 'student_attendance_list', 'fees_list', 'student_list', 'coaches'],
      coach: ['workspace', 'student_profiles_coach', 'attendance_list', 'fees_list', 'student_list_coach']
    };
    return Boolean(permitted[role]?.includes(feature));
  },

  navigate(target) {
    if (state.user) return this.navigateApp('home');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  },

  scrollStudentSection(id) {
    const section = document.getElementById(id);
    if (section) section.scrollIntoView({ behavior: 'smooth', block: 'start' });
  },

  // -----------------------------------------------------------
  // Page label helper for dedicated page headers
  // -----------------------------------------------------------
  pageLabel(page, feature) {
    if (page === 'feature') {
      if (feature === 'coaches') return 'Coach Attendance';
      const f = feature;
      const map = {
        student_list: 'Student List', student_list_coach: 'Student List', coaches: 'Coach Management', schedules: 'Training Schedules',
        supervision: 'Coach / Student Management',
        student_profiles_hc: 'Students', student_profiles_coach: 'Students',
        student_attendance_list: 'Student Attendance', coach_attendance_list: 'Coach Attendance',
        attendance_list: 'Attendance',
        fees_list: 'Fees', student_grid: 'Training Workspace', workspace: 'Training Workspace',
        overview: 'Academy Overview', users: 'User & Role Management',
        archive: 'Archived Students', salaries: 'Payroll', cms: 'Academy Settings'
      };
      return map[f] || String(f).replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
    }
    const map = {
      attendance: 'Attendance', fees: 'Fees', profile: 'My Profile',
      tools: 'Tools', sports: 'Sports', 'sport-details': 'Sport Details',
      notifications: 'WhatsApp Notifications'
    };
    return map[page] || String(page).replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
  },

  async renderAppPage() {
    const shell = document.getElementById('app-shell');
    if (!shell || !state.user) return;
    shell.innerHTML = `<div id="app-page-bar"></div><div id="app-page-content"></div>`;
    const bar = document.getElementById('app-page-bar');
    const content = document.getElementById('app-page-content');
    const page = state.activeAppPage;
    const feature = state.activeAppFeature;

    const isHome = page === 'home';
    if (!isHome) {
      const label = this.pageLabel(page, feature);
      bar.innerHTML = `
        <div class="app-page-bar">
          <button class="app-page-back" onclick="window.router.navigateApp('home')" title="Back to Dashboard"><i class="fa-solid fa-arrow-left mr-1"></i>Back to Dashboard</button>
          <div class="app-page-title">
            <h1>${label}</h1>
          </div>
        </div>
      `;
    }

    if (page === 'home') return this.renderRoleHome(content);
    if (page === 'sports') return this.renderAppSports(content);
    if (page === 'sport-details') return this.renderStudentSportDetails(content);
    if (page === 'profile') return this.renderAppProfile(content);
    if (page === 'tools') return this.renderAppTools(content);
    if (page === 'attendance') {
      if (state.user.role === 'student') return this.renderStudentSummary(content, 'attendance');
      if (window.mgmt) return window.mgmt.renderAttendance(content);
      return this.renderAppFeature(content, this.getRoleFeature('attendance'));
    }
    if (page === 'fees') {
      if (state.user.role === 'student') return this.renderStudentSummary(content, 'fees');
      if (state.user.role === 'coach') {
        content.className = 'mgmt-page';
        content.innerHTML = '<section class="mgmt-card"><div class="mg-empty"><i class="fa-solid fa-lock"></i>Fee management is restricted to Admin and Head Coach roles.</div></section>';
        return;
      }
      if (window.mgmt) return window.mgmt.renderFees(content);
      return this.renderAppFeature(content, this.getRoleFeature('fees'));
    }
    if (page === 'feature') {
      if (feature === 'coaches') {
        return this.renderCoachManagement(content);
      }
      if (feature === 'student_list' || feature === 'student_list_coach') {
        return this.renderStudentListPage(content, feature === 'student_list');
      }
      if (feature === 'schedules') {
        return this.renderSchedulesPage(content);
      }
      if (feature === 'notifications') {
        return this.renderNotificationsPage(content);
      }
      if (window.mgmt && ['attendance', 'attendance_list', 'student_attendance_list'].includes(feature)) {
        return window.mgmt.renderAttendance(content);
      }
      if (window.mgmt && ['fees', 'fees_list'].includes(feature)) {
        return window.mgmt.renderFees(content);
      }
      return this.renderAppFeature(content, feature);
    }
  },


  getRoleFeature(destination) {
    const role = state.user?.role;
    if (role === 'admin') return destination;
    if (role === 'head_coach') {
      return {
        home: 'supervision',
        students: 'student_profiles_hc',
        coaches: 'supervision',
        attendance: 'student_attendance_list',
        coachAttendance: 'coach_attendance_list',
        fees: 'fees_list',
        sports: 'student_grid'
      }[destination] || 'supervision';
    }
    if (role === 'coach') {
      return {
        home: 'workspace',
        students: 'student_profiles_coach',
        attendance: 'attendance_list',
        fees: 'fees_list',
        sports: 'workspace'
      }[destination] || 'workspace';
    }
    return null;
  },

  async renderAppFeature(content, feature) {
    if (!content || !feature) return;
    const labels = {
      overview: 'Dashboard', users: 'User management', student_profiles: 'Students',
      archive: 'Archived students', attendance: 'Attendance', fees: 'Fees',
      salaries: 'Payroll', cms: 'Academy settings', supervision: 'Coach supervision',
      coach_attendance_list: 'Coach attendance', student_grid: 'Training workspace',
      student_profiles_hc: 'Students', student_attendance_list: 'Student attendance',
      fees_list: 'Fees', workspace: 'Training workspace',
      student_profiles_coach: 'Students', attendance_list: 'Attendance'
    };
    content.className = 'app-feature-page';
    content.innerHTML = `
      <header class="app-page-heading"><span>${state.user.role.replace('_', ' ')}</span><h1>${labels[feature] || 'Academy'}</h1></header>
      <div id="app-legacy-content" class="app-legacy"></div>
    `;
    const legacyContent = document.getElementById('app-legacy-content');
    this.watchLegacyTables(legacyContent);
    if (state.user.role === 'admin') {
      state.currentTab = feature;
      await this.renderAdminView(legacyContent);
    } else if (state.user.role === 'head_coach') {
      state.headCoachTab = feature;
      await this.renderHeadCoachView(legacyContent);
    } else if (state.user.role === 'coach') {
      state.coachTab = feature;
      await this.renderCoachView(legacyContent);
    }
  },

  watchLegacyTables(container) {
    if (this.legacyTableObserver) this.legacyTableObserver.disconnect();
    const addLabels = () => {
      container.querySelectorAll('table').forEach((table) => {
        const headers = Array.from(table.querySelectorAll('thead th')).map((header) => header.textContent.trim());
        table.querySelectorAll('tbody tr').forEach((row) => {
          Array.from(row.querySelectorAll('td')).forEach((cell, index) => {
            if (!cell.hasAttribute('data-label')) cell.setAttribute('data-label', headers[index] || 'Details');
          });
        });
      });
    };
    addLabels();
    this.legacyTableObserver = new MutationObserver(addLabels);
    this.legacyTableObserver.observe(container, { childList: true, subtree: true });
  },

  // -----------------------------------------------------------
  // Role-Based Dashboard Home (navigation cards only)
  // -----------------------------------------------------------
  async renderRoleHome(content) {
    if (!content) return;
    content.className = 'app-home';
    const user = state.user;
    if (user.role === 'head_coach') return this.renderHeadCoachHome(content);
    if (user.role === 'coach') return this.renderCoachHome(content);
    if (user.role === 'admin') return this.renderAdminHome(content);
    return this.renderStudentHome(content);
  },

  // -----------------------------------------------------------
  // Admin Dashboard: organized management cards (no sidebar)
  // -----------------------------------------------------------
  async renderAdminHome(content) {
    if (!content) return;
    content.innerHTML = `
      <section class="app-space-y">
        <div class="admin-stat-grid">
          <div class="admin-stat-card">
            <span class="admin-stat-icon"><i class="fa-solid fa-user-graduate"></i></span>
            <div><div class="admin-stat-value" id="adm-stat-students">–</div><div class="admin-stat-label">Total Students</div></div>
          </div>
          <div class="admin-stat-card">
            <span class="admin-stat-icon"><i class="fa-solid fa-whistle"></i></span>
            <div><div class="admin-stat-value" id="adm-stat-coaches">–</div><div class="admin-stat-label">Coaching Team</div></div>
          </div>
          <div class="admin-stat-card">
            <span class="admin-stat-icon"><i class="fa-solid fa-medal"></i></span>
            <div><div class="admin-stat-value" id="adm-stat-sports">–</div><div class="admin-stat-label">Sports Disciplines</div></div>
          </div>
          <div class="admin-stat-card">
            <span class="admin-stat-icon"><i class="fa-solid fa-wallet"></i></span>
            <div><div class="admin-stat-value" id="adm-stat-fees">–</div><div class="admin-stat-label">Pending Fees</div></div>
          </div>
        </div>
      </section>

      <section class="app-section">
        <div class="admin-card-grid" id="admin-card-grid">
          ${this.adminNavCard('fa-medal', 'Sports', "window.router.navigateApp('sports')")}
          ${this.adminNavCard('fa-users', 'Students', "window.router.navigateApp('feature', 'student_list')")}
          ${this.adminNavCard('fa-user-tie', 'Coach', "window.router.navigateApp('feature', 'coaches')")}
          ${this.adminNavCard('fa-calendar-check', 'Attendance', "window.router.navigateApp('attendance')")}
          ${this.adminNavCard('fa-receipt', 'Fees', "window.router.navigateApp('fees')")}
          ${this.adminNavCard('fa-user-gear', 'User &amp; Role', "window.router.navigateApp('feature', 'users')")}
          ${this.adminNavCard('fa-bell', 'WhatsApp Notifications', "window.router.navigateApp('feature', 'notifications')")}
        </div>
        <div class="admin-sub-grid">
          ${this.adminNavCard('fa-box-archive', 'Archived', "window.router.navigateApp('feature', 'archive')")}
          ${this.adminNavCard('fa-gear', 'Settings', "window.router.navigateApp('feature', 'cms')")}
          ${this.adminNavCard('fa-calendar-days', 'Training Schedules', "window.router.navigateApp('feature', 'schedules')")}
        </div>
      </section>
    `;
    this._loadAdminStats();
  },

  _loadAdminStats() {
    const load = async () => {
      try {
        const [usersRes, metaRes] = await Promise.all([
          api.get('/api/users'),
          api.get('/api/management/meta')
        ]);
        const allUsers = usersRes.data || [];
        const coaches = allUsers.filter((u) => u.role === 'coach' || u.role === 'head_coach').length;
        const activeStudents = allUsers.filter((u) => u.role === 'student' && u.status !== 'Archived' && u.status !== 'Deleted');
        const students = activeStudents.length;
        const sports = ((metaRes.data || {}).sports || []).length;
        const due = activeStudents.reduce((t, s) => t + ((s.fees && s.fees.due) || 0) + ((s.kitFees && s.kitFees.due) || 0), 0);
        const set = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
        set('adm-stat-students', students);
        set('adm-stat-coaches', coaches);
        set('adm-stat-sports', sports);
        set('adm-stat-fees', '₹' + due.toLocaleString('en-IN'));
      } catch (e) {
        // best effort
      }
    };
    load();
  },

  adminNavCard(icon, title, action) {
    return `
      <button type="button" class="admin-nav-card" onclick="${action}">
        <span class="admin-nav-icon"><i class="fa-solid ${icon}"></i></span>
        <span class="admin-nav-title">${title}</span>
        <i class="fa-solid fa-arrow-right admin-nav-arrow"></i>
      </button>
    `;
  },

  adminCard(icon, title, desc, action, primary) {
    return `
      <button type="button" class="rounded-2xl border border-[#bce8cf] bg-white p-6 sm:p-8 flex flex-col items-center justify-center text-center transition ${primary ? 'hover:border-[#07552F] hover:shadow-xl hover:shadow-green-100/50 cursor-pointer' : 'hover:border-[#e8eeea] hover:bg-[#f8faf9] cursor-pointer'}" onclick="${action}">
        <div class="w-14 h-14 rounded-2xl ${primary ? 'bg-[#edf8f2]' : 'bg-[#f8faf9]'} flex items-center justify-center text-${primary ? '#07552F' : '#758078'} text-3xl mb-4">
          <i class="fa-solid ${icon}"></i>
        </div>
        <div class="text-lg font-bold text-[#172033] font-display mb-1 leading-tight">${title}</div>
        <p class="text-[#69756e] text-xs sm:text-sm leading-relaxed">${desc}</p>
      </button>
    `;
  },

  // -----------------------------------------------------------
  // Student Portal Home (existing athlete dashboard preserved)
  // -----------------------------------------------------------
  async renderStudentHome(content) {
    if (!content) return;
    const user = state.user;
    const greeting = new Date().getHours() < 12 ? 'Good morning' : new Date().getHours() < 17 ? 'Good afternoon' : 'Good evening';
    content.innerHTML = `
      <section class="app-welcome">
        <div>
          <p>${greeting},</p>
          <h1>${user.name}</h1>
          <span>Your athlete dashboard</span>
        </div>
        <div class="app-welcome-art" aria-hidden="true"><i class="fa-solid fa-person-running"></i></div>
      </section>
      <section id="app-summary-cards" class="app-summary-grid" aria-label="Your summary"></section>
      <section class="app-section">
        <div class="app-section-heading"><h2>Quick access</h2><button onclick="window.router.navigateApp('tools')">See all</button></div>
        <div id="app-quick-grid" class="app-quick-grid"></div>
      </section>
      <section class="app-motivation">
        <div class="app-motivation-icon"><i class="fa-solid fa-bolt"></i></div>
        <div><strong>Train with purpose</strong><span>Every session moves you forward.</span></div>
        <i class="fa-solid fa-arrow-right app-motivation-arrow"></i>
      </section>
    `;
    this.renderQuickAccess(document.getElementById('app-quick-grid'));
    const summary = document.getElementById('app-summary-cards');
    try {
      const response = await api.get('/api/student/me');
      state.studentDashboardData = response;
      const attendance = response.attendanceStats || {};
      const fees = response.fees || {};
      const cards = [
        { label: 'Attendance', value: `${attendance.attendanceRate ?? 100}%`, icon: 'fa-calendar-check' },
        { label: 'Sessions', value: attendance.totalSessions ?? 0, icon: 'fa-stopwatch' },
        { label: 'Fee due', value: `₹${(fees.due || 0).toLocaleString('en-IN')}`, icon: 'fa-receipt' }
      ];
      summary.innerHTML = cards.map((card) => `
        <div class="app-summary-card">
          <span class="app-summary-icon"><i class="fa-solid ${card.icon}"></i></span>
          <strong>${card.value}</strong>
          <span>${card.label}</span>
        </div>
      `).join('');
    } catch (error) {
      summary.innerHTML = `<p class="app-inline-error">Dashboard data could not be loaded: ${error.message}</p>`;
    }
  },


  // -----------------------------------------------------------
  // Head Coach Home: 4 Icon Dashboard
  // -----------------------------------------------------------
  renderHeadCoachHome(content) {
    content.innerHTML = `
      <div class="space-y-6">
        <h2 class="text-xs font-bold text-[#172033] uppercase tracking-wider mb-3">Head Coach Dashboard</h2>
        <p class="text-[#69756e] text-sm mb-4">Students and attendance are organised by training group schedule.</p>
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-5">
          ${this.iconCard('fa-users', 'STUDENT LIST', 'View, add, edit and archive students by training group', "window.router.navigateApp('feature', 'student_list')", true)}
          ${this.iconCard('fa-receipt', 'FEES', 'Monthly fee list, record payments and history', "window.router.navigateApp('fees')", true)}
          ${this.iconCard('fa-calendar-check', 'ATTENDANCE', 'Mark Present / Absent and view history', "window.router.navigateApp('attendance')", true)}
          ${this.iconCard('fa-user-tie', 'COACH ATTENDANCE', 'Mark coach attendance and view monthly history', "window.router.navigateApp('feature', 'coaches')", false)}
        </div>
      </div>
    `;
  },

  // -----------------------------------------------------------
  // Coach Home: 3 Icon Dashboard
  // -----------------------------------------------------------
  renderCoachHome(content) {
    content.innerHTML = `
      <div class="space-y-6">
        <h2 class="text-xs font-bold text-[#172033] uppercase tracking-wider mb-3">Coach Dashboard</h2>
        <p class="text-[#69756e] text-sm mb-4">Manage student attendance and review active students in your assigned sport.</p>
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-5">
          ${this.iconCard('fa-calendar-check', 'STUDENT ATTENDANCE', 'Mark Present, Absent, or Leave and view history', "window.router.navigateApp('attendance')", true)}
          ${this.iconCard('fa-users', 'CURRENT STUDENT LIST', 'View all active students in your training group', "window.router.navigateApp('feature', 'student_list_coach')", true)}
        </div>
      </div>
    `;
  },

  iconCard(icon, title, desc, action, primary) {
    return `
      <button type="button" class="rounded-2xl border border-[#bce8cf] bg-white p-6 sm:p-8 flex flex-col items-center justify-center text-center transition ${primary ? 'hover:border-[#07552F] hover:shadow-xl hover:shadow-green-100/50 cursor-pointer' : 'hover:border-[#e8eeea] hover:bg-[#f8faf9] cursor-pointer'}" onclick="${action}">
        <div class="w-14 h-14 rounded-2xl ${primary ? 'bg-[#edf8f2]' : 'bg-[#f8faf9]'} flex items-center justify-center text-${primary ? '#07552F' : '#758078'} text-3xl mb-4">
          <i class="fa-solid ${icon}"></i>
        </div>
        <div class="text-lg font-bold text-[#172033] font-display mb-1 leading-tight">${title}</div>
        <p class="text-[#69756e] text-xs sm:text-sm leading-relaxed">${desc}</p>
      </button>
    `;
  },



  // -----------------------------------------------------------
  // Coach Attendance (Admin / Head Coach): mark attendance for a
  // selected date and view the monthly history register.
  // Layout mirrors the student attendance page (window.mgmt).
  // Reuses GET /api/users?role=coach|head_coach,
  // GET /api/attendance?role=coach and
  // POST /api/attendance/coach/bulk (unique per coach+date in the
  // database, so re-saving a changed mark updates the record).
  // -----------------------------------------------------------
  async renderCoachAttendance(content) {
    if (!['admin', 'head_coach'].includes(state.user?.role)) {
      content.innerHTML = `<section class="mgmt-card"><div class="mg-empty"><i class="fa-solid fa-lock"></i>Coach attendance is available to authorized administrators only.</div></section>`;
      return;
    }
    content.className = 'mgmt-page';
    const today = localISODate();
    const ca = {
      coaches: null,
      sport: 'All',
      search: '',
      markDate: today,
      saved: {},
      marks: {},
      viewYear: now.getFullYear(),
      viewMonthNum: now.getMonth() + 1,
      viewSport: 'All',
      viewBatch: 'All',
      viewSaved: {}
    };
    const coachIdOf = (coach) => coach._id || coach.id;
    const coachCodeOf = (coach) => coach.username || coachIdOf(coach) || '';
    const canonSport = (sport) => ({
      'Yoga & Flexibility': 'Yoga',
      'Physical Fitness & Cross Training': 'Physical Fitness'
    })[String(sport || '').trim()] || String(sport || '').trim();
    // Full calendar month (01 to the last day of the month).
    const daysInView = () => {
      const lastDay = new Date(ca.viewYear, ca.viewMonthNum, 0).getDate();
      return Array.from({ length: lastDay }, (_, i) => i + 1);
    };
    const matchesSport = (coach, sport) =>
      !sport || sport === 'All' || canonSport(coach.sport) === canonSport(sport);
    const filteredCoaches = () => (ca.coaches || []).filter((coach) => {
      if (!matchesSport(coach, ca.sport)) return false;
      const q = ca.search.trim().toLowerCase();
      if (!q) return true;
      return [coach.name, coach.username, coachIdOf(coach)]
        .some((v) => String(v || '').toLowerCase().includes(q));
    });
    const historyCoaches = () => (ca.coaches || []).filter((coach) => {
      if (!matchesSport(coach, ca.viewSport)) return false;
      return true;
    });
    const weekdayHint = (dateStr) => {
      const d = new Date(`${dateStr}T12:00:00`);
      if (Number.isNaN(d.getTime())) return '';
      const day = d.toLocaleDateString('en-IN', { weekday: 'long' });
      return day;
    };

    const loadCoaches = async () => {
      if (ca.coaches) return;
      const [coachesRes, headCoachesRes] = await Promise.all([
        api.get('/api/users?role=coach'),
        api.get('/api/users?role=head_coach').catch(() => ({ data: [] }))
      ]);
      ca.coaches = [...(coachesRes.data || []), ...(headCoachesRes.data || [])]
        .sort((a, b) => String(a.sport || '').localeCompare(String(b.sport || '')) || String(a.name || '').localeCompare(String(b.name || '')));
    };

    const sportOptionsHtml = (selected) => {
      const names = [...new Set((ca.coaches || []).map((c) => canonSport(c.sport)).filter(Boolean))]
        .filter((name) => name !== 'All' && name !== 'All Sports')
        .sort((a, b) => a.localeCompare(b));
      return `<option value="All" ${selected === 'All' ? 'selected' : ''}>All Sports</option>` +
        names.map((name) => `<option value="${mgmtEsc(name)}" ${name === selected ? 'selected' : ''}>${mgmtEsc(name)}</option>`).join('');
    };
    const fillSportSelects = () => {
      const markSelect = document.getElementById('ca-sport');
      if (markSelect) markSelect.innerHTML = sportOptionsHtml(ca.sport);
      const viewSelect = document.getElementById('ca-view-sport');
      if (viewSelect) viewSelect.innerHTML = sportOptionsHtml(ca.viewSport);
    };

    // ---------- Section A: Mark Attendance ----------
    const markToolbarHtml = (list) => {
      const markedCount = list.filter((c) => ca.marks[coachIdOf(c)]).length;
      return `
        <div class="mg-toolbar">
          <div>
            <h2>Coach Attendance Marking</h2>
            <p>Total Coaches: ${list.length} · Marked Attendance: ${markedCount} of ${list.length} for ${mgmtEsc(formatDisplayDate(ca.markDate))}</p>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button type="button" class="mg-btn mg-btn-outline" onclick="window.coachAtt.markAllPresent()"><i class="fa-solid fa-check-double"></i> Mark All Present</button>
            <button type="button" class="mg-btn mg-btn-primary" onclick="window.coachAtt.save(this)"><i class="fa-solid fa-floppy-disk"></i> Save Attendance</button>
          </div>
        </div>`;
    };

    const markListHtml = () => {
      const list = filteredCoaches();
      const toolbar = markToolbarHtml(list);
      if (!ca.coaches?.length) {
        return `${toolbar}<div class="mg-empty"><i class="fa-solid fa-user-slash"></i>No registered coaches found.</div>`;
      }
      if (!list.length) {
        return `${toolbar}<div class="mg-empty"><i class="fa-solid fa-magnifying-glass"></i>No coaches match the selected sport or search.</div>`;
      }
      const rows = list.map((coach) => {
        const id = coachIdOf(coach);
        const selected = ca.marks[id] || '';
        const btn = (status) => `
          <button type="button" class="mg-mark-btn ${selected === status ? (status === 'Present' ? 'is-present' : 'is-absent') : ''}" data-mark="${status}" aria-pressed="${selected === status}" onclick="window.coachAtt.setMark('${mgmtEsc(id)}','${status}')">${status}</button>`;
        return `
          <tr data-ca-coach="${mgmtEsc(id)}">
            <td data-label="Coach Name"><div class="mg-name">${mgmtEsc(coach.name || '')}${coach.role === 'head_coach' ? ' <span class="mg-sub">(Head Coach)</span>' : ''}</div></td>
            <td data-label="Coach ID"><span class="mg-id">${mgmtEsc(coachCodeOf(coach))}</span></td>
            <td data-label="Sport">${mgmtEsc(coach.sport || '—')}</td>
            <td data-label="Attendance">
              <div class="mg-actions mg-att-actions">${btn('Present')}${btn('Absent')}</div>
            </td>
          </tr>`;
      }).join('');
      return `
        ${toolbar}
        <div class="mg-table-wrap">
          <table class="mg-table">
            <thead><tr><th>Coach Name</th><th>Coach ID</th><th>Sport</th><th style="text-align:right;">Attendance</th></tr></thead>
            <tbody>${rows}</tbody>
          </table>
        </div>`;
    };

    const renderMarkList = () => {
      const container = document.getElementById('ca-mark-list');
      if (container) container.innerHTML = markListHtml();
    };

    const loadMark = async () => {
      const container = document.getElementById('ca-mark-list');
      if (!container) return;
      try {
        await loadCoaches();
        fillSportSelects();
        const res = await api.get(`/api/attendance?role=coach&date=${ca.markDate}`);
        ca.saved = {};
        (res.data || []).forEach((r) => {
          const tid = r.targetUserId?._id || r.targetUserId?.id || r.targetUserId;
          if (tid) ca.saved[tid] = r.status;
        });
        ca.marks = { ...ca.saved };
        container.innerHTML = markListHtml();
      } catch (err) {
        container.innerHTML = `${markToolbarHtml(filteredCoaches())}<div class="mg-empty"><i class="fa-solid fa-triangle-exclamation"></i>${mgmtEsc(err.message || 'Could not load coaches.')}</div>`;
      }
    };

    // ---------- Section B: Attendance History ----------
    const viewMatrixHtml = () => {
      const days = daysInView();
      const monthName = MGMT_MONTHS[ca.viewMonthNum - 1];
      const infoEl = document.getElementById('ca-info-text');
      const titleEl = document.getElementById('ca-view-title');
      if (titleEl) titleEl.textContent = `${monthName} ${ca.viewYear}`;
      if (infoEl) {
        infoEl.textContent = `Showing attendance from 01 to ${String(days[days.length - 1]).padStart(2, '0')} ${monthName}, ${ca.viewYear}`;
      }
      if (!ca.coaches?.length) return '<div class="mg-empty"><i class="fa-solid fa-user-slash"></i>No registered coaches found.</div>';
      const list = historyCoaches();
      if (!list.length) return '<div class="mg-empty"><i class="fa-solid fa-magnifying-glass"></i>No coaches found for the selected sport.</div>';
      const badge = (status) => {
        if (status === 'Present') return '<span class="att-badge att-badge-present" title="Present">P</span>';
        if (status === 'Absent') return '<span class="att-badge att-badge-absent" title="Absent">A</span>';
        return '<span class="att-none" title="Not marked">–</span>';
      };
      const headCells = days.map((d) => {
        const label = String(d).padStart(2, '0');
        return `<th title="${label} ${monthName} ${ca.viewYear}">${label}</th>`;
      }).join('');
      const rows = list.map((coach) => {
        const id = coachIdOf(coach);
        const cells = days.map((d) => `<td>${badge(ca.viewSaved[`${id}|${String(d).padStart(2, '0')}`])}</td>`).join('');
        return `<tr><td><div class="mg-name">${mgmtEsc(coach.name || '')}</div></td><td><span class="mg-id">${mgmtEsc(coachCodeOf(coach))}</span></td>${cells}</tr>`;
      }).join('');
      return `
        <div class="att-table-wrap">
          <table class="mg-table att-matrix">
            <thead><tr><th>Coach Name</th><th>Coach ID</th>${headCells}</tr></thead>
            <tbody>${rows}</tbody>
          </table>
        </div>`;
    };

    const loadView = async () => {
      const container = document.getElementById('ca-view-matrix');
      if (!container) return;
      try {
        await loadCoaches();
        fillSportSelects();
        const monthKey = `${ca.viewYear}-${String(ca.viewMonthNum).padStart(2, '0')}`;
        const qs = mgmtQs({
          role: 'coach',
          month: monthKey,
          sport: ca.viewSport !== 'All' ? ca.viewSport : '',
        });
        const res = await api.get(`/api/attendance?${qs}`);
        ca.viewSaved = {};
        (res.data || []).forEach((r) => {
          const tid = r.targetUserId?._id || r.targetUserId?.id || r.targetUserId;
          const dayKey = String(r.date || '').slice(8, 10);
          if (tid && /^\d{2}$/.test(dayKey)) ca.viewSaved[`${tid}|${dayKey}`] = r.status;
        });
        container.innerHTML = viewMatrixHtml();
      } catch (err) {
        container.innerHTML = `<div class="mg-empty"><i class="fa-solid fa-triangle-exclamation"></i>${mgmtEsc(err.message || 'Could not load coach attendance.')}</div>`;
      }
    };

    window.coachAtt = {
      filterChanged() {
        ca.sport = document.getElementById('ca-sport')?.value || 'All';
        renderMarkList();
      },
      searchChanged(value) {
        ca.search = value || '';
        renderMarkList();
      },
      markDateChanged(value) {
        ca.markDate = (!value || value > today) ? today : value;
        const input = document.getElementById('ca-date');
        if (input) input.value = ca.markDate;
        const weekdayEl = document.getElementById('ca-weekday');
        if (weekdayEl) weekdayEl.textContent = weekdayHint(ca.markDate);
        loadMark();
      },
      setMark(id, status) {
        ca.marks[id] = status;
        renderMarkList();
      },
      markAllPresent() {
        filteredCoaches().forEach((coach) => { ca.marks[coachIdOf(coach)] = 'Present'; });
        renderMarkList();
        ui.toast('All coaches marked Present. Press Save Attendance to store them.', 'success');
      },
      async save(btn) {
        // Save every coach marked (Present/Absent) for the selected date.
        // The backend upserts per coach+date, so already-saved marks are
        // updated in place instead of creating duplicates.
        const entries = (ca.coaches || [])
          .filter((coach) => ca.marks[coachIdOf(coach)])
          .map((coach) => ({ coachId: coachIdOf(coach), status: ca.marks[coachIdOf(coach)], sport: coach.sport || '' }));
        if (!entries.length) {
          ui.toast('Please mark at least one coach (Present or Absent) before saving attendance.', 'error');
          return;
        }
        if (btn) { btn.disabled = true; btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Saving…'; }
        try {
          try {
            await api.post('/api/attendance/coach/bulk', { date: ca.markDate, records: entries });
          } catch (bulkErr) {
            // Fallback for backends without the bulk route: save each coach
            // through the existing single-coach endpoint (same upsert rules).
            for (const entry of entries) {
              await api.post('/api/attendance/coach', { targetUserId: entry.coachId, date: ca.markDate, status: entry.status, sport: entry.sport });
            }
          }
          ui.toast('Coach attendance saved successfully!', 'success');
          await loadMark();
          await loadView();
        } catch (err) {
          ui.toast(err.message || 'Could not save coach attendance.', 'error');
          if (btn) { btn.disabled = false; btn.innerHTML = '<i class="fa-solid fa-floppy-disk"></i> Save Attendance'; }
        }
      },
      view() {
        ca.viewMonthNum = Number(document.getElementById('ca-view-month')?.value || ca.viewMonthNum);
        ca.viewYear = Number(document.getElementById('ca-view-year')?.value || ca.viewYear);
        ca.viewSport = document.getElementById('ca-view-sport')?.value || 'All';
        loadView();
      }
    };

    const monthOptions = MGMT_MONTHS.map((name, i) =>
      `<option value="${i + 1}" ${i + 1 === ca.viewMonthNum ? 'selected' : ''}>${name}</option>`).join('');
    const yearOptions = [];
    for (let y = now.getFullYear() + 1; y >= now.getFullYear() - 6; y -= 1) {
      yearOptions.push(`<option value="${y}" ${y === ca.viewYear ? 'selected' : ''}>${y}</option>`);
    }

    content.innerHTML = `
      <section class="mgmt-card mgmt-filters" aria-label="Coach attendance filters">
        <div class="mgmt-filter-grid" style="grid-template-columns:repeat(3,minmax(0,1fr));">
          <div class="mgmt-field">
            <label for="ca-sport">Coach / Sport</label>
            <select id="ca-sport" class="mg-input" onchange="window.coachAtt.filterChanged()"><option value="All">All Sports</option></select>
          </div>
          <div class="mgmt-field">
            <label for="ca-date">Select Date</label>
            <input id="ca-date" type="date" class="mg-input" value="${ca.markDate}" max="${today}" onchange="window.coachAtt.markDateChanged(this.value)" />
            <div class="mg-sub" id="ca-weekday">${mgmtEsc(weekdayHint(ca.markDate))}</div>
          </div>
          <div class="mgmt-field">
            <label for="ca-search">Search Coach</label>
            <input id="ca-search" type="search" class="mg-input" placeholder="Coach Name or Coach ID" oninput="window.coachAtt.searchChanged(this.value)" />
          </div>
        </div>
      </section>

      <section class="mgmt-card" aria-label="Coach attendance marking">
        <div id="ca-mark-list">${markToolbarHtml([])}<div class="mg-empty"><i class="fa-solid fa-spinner fa-spin"></i>Loading coaches…</div></div>
      </section>

      <section class="mgmt-card" aria-label="Coach attendance history">
        <div class="mg-toolbar">
          <div><h2>Coach Attendance History</h2><p id="ca-view-title">${MGMT_MONTHS[ca.viewMonthNum - 1]} ${ca.viewYear}</p></div>
        </div>
        <div class="att-history-filters">
          <div class="mgmt-field">
            <label for="ca-view-month">Month</label>
            <select id="ca-view-month" class="mg-input">${monthOptions}</select>
          </div>
          <div class="mgmt-field">
            <label for="ca-view-year">Year</label>
            <select id="ca-view-year" class="mg-input">${yearOptions}</select>
          </div>
          <div class="mgmt-field">
            <label for="ca-view-sport">Sport</label>
            <select id="ca-view-sport" class="mg-input"><option value="All">All Sports</option></select>
          </div>
          <button type="button" class="mg-btn mg-btn-primary" onclick="window.coachAtt.view()"><i class="fa-solid fa-eye"></i>View</button>
        </div>
        <div id="ca-view-matrix"><div class="mg-empty"><i class="fa-solid fa-spinner fa-spin"></i>Loading coach attendance…</div></div>
        <div class="att-info-strip">
          <span id="ca-info-text"></span>
          <span class="att-legend">
            <span><span class="att-badge att-badge-present">P</span>Present</span>
            <span><span class="att-badge att-badge-absent">A</span>Absent</span>
            <span><span class="att-none">–</span> Not marked</span>
          </span>
        </div>
      </section>`;

    await loadMark();
    await loadView();
  },

  // Coach section (Admin / Head Coach): opens the Coach Attendance
  // page. The previous sport-wise coach card interface has been
  // removed and is no longer displayed.
  // -----------------------------------------------------------
  async renderCoachManagement(content) {
    return this.renderCoachAttendance(content);
  },



  // Student List page (Head Coach: full CRUD | Coach: read-only)
  // Schedule-based: training-group cards on top; selecting a card lists only
  // that group's students (search applies within the selected group).
  // -----------------------------------------------------------
  async renderStudentListPage(content, editable) {
    content.className = 'mgmt-page student-list-page';
    const sch = await loadTrainingSchedules(true);
    slState.groups = sch.groups;
    slState.yourGroups = sch.yourGroups;
    if (!slState.sport) slState.sport = 'All';
    if (!slState.batch) slState.batch = 'All';
    const permitted = (sch.yourGroups && sch.yourGroups.length)
      ? sch.groups.filter((g) => sch.yourGroups.includes(g.group))
      : sch.groups;
    // A coach whose assigned sport has no training group (e.g. Football)
    // keeps a sport-scoped list — groups are never mixed together.
    const groupMode = !(state.user?.role === 'coach' && (!sch.yourGroups || !sch.yourGroups.length));
    const isCoach = state.user?.role === 'coach';
    if (isCoach && groupMode && (!slState.group || !permitted.some((g) => g.group === slState.group))) {
      const today = new Date().getDay();
      slState.group = (permitted.find((g) => Array.isArray(g.days) && g.days.includes(today)) || permitted[0] || {}).group || '';
    }
    if (slState.group && !permitted.some((g) => g.group === slState.group)) {
      slState.group = '';
    }

    const cardsHtml = groupMode
      ? sharedGroupCards(permitted, slState.group, 'students')
      : `
      <section class="mgmt-card" aria-label="Training group notice">
        <div class="mg-empty" style="text-align:left;"><i class="fa-solid fa-circle-info"></i> Your assigned sport (${mgmtEsc(state.user?.sport || '')}) does not have a training group schedule yet. Showing students for your sport only.</div>
      </section>`;

    const sportNames = ['All', ...ACADEMY_SPORTS.map((s) => s.name)];
    const sportFilterDisabled = isCoach && state.user?.sport && state.user.sport !== 'All';
    const sportOptions = sportFilterDisabled
      ? `<option value="${mgmtEsc(state.user.sport)}" selected>${mgmtEsc(state.user.sport)}</option>`
      : sportNames.map((name) => `<option value="${mgmtEsc(name)}" ${name === slState.sport ? 'selected' : ''}>${name === 'All' ? 'All Sports' : mgmtEsc(name)}</option>`).join('');

    content.innerHTML = `
      <section aria-label="Student list heading">
        <div class="tg-page-head">
          <div>
            <h1 class="tg-page-title">Student List</h1>
            <p class="tg-page-sub">Manage active students across all sports, batches, and training schedules.</p>
          </div>
          ${editable ? `<button type="button" class="mg-btn mg-btn-primary" onclick="window.openAddStudentModal()"><i class="fa-solid fa-user-plus mr-1.5"></i> Add Student</button>` : ''}
        </div>
      </section>

      ${cardsHtml}

      <section class="mgmt-card mgmt-filters" aria-label="Student filters">
        <div class="mgmt-filter-grid cols-3">
          <div class="mgmt-field">
            <label for="sl-sport">Sport</label>
            <select id="sl-sport" class="mg-input" ${sportFilterDisabled ? 'disabled' : ''}>${sportOptions}</select>
          </div>
          <div class="mgmt-field">
            <label for="sl-batch">Batch</label>
            <select id="sl-batch" class="mg-input">
              <option value="All" ${slState.batch === 'All' ? 'selected' : ''}>All Batches</option>
              <option value="Batch 1" ${slState.batch === 'Batch 1' ? 'selected' : ''}>Batch 1 (Mon &amp; Wed)</option>
              <option value="Batch 2" ${slState.batch === 'Batch 2' ? 'selected' : ''}>Batch 2 (Tue &amp; Thu)</option>
            </select>
          </div>
          <div class="mgmt-field">
            <label for="sl-search">Search</label>
            <input id="sl-search" type="search" class="mg-input" placeholder="Search by student name or ID" />
          </div>
        </div>
        ${groupMode && !isCoach ? `<div style="margin-top:10px;display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;">
          <span class="mg-sub">${slState.group ? `Filtered to training group card. Clear group filter to view all sports (including Football, Yoga, Fitness).` : 'Showing all matching active students across selected sport & batch.'}</span>
          ${slState.group ? `<button type="button" class="mg-btn mg-btn-outline" style="min-height:34px;padding:5px 12px;font-size:11.5px;" onclick="window.router.selectStudentGroup('')"><i class="fa-solid fa-layer-group"></i> Show All Sports</button>` : ''}
        </div>` : ''}
      </section>

      <section class="mgmt-card" aria-label="Student list">
        <div id="sl-list"><div class="mg-empty"><i class="fa-solid fa-spinner fa-spin"></i>Loading students\u2026</div></div>
      </section>
    `;
    await this.loadStudentList(editable);
  },

  selectStudentGroup(group) {
    slState.group = group === slState.group && state.user?.role !== 'coach' ? '' : group;
    slState.page = 1;
    if (slState.group) {
      const card = SHARED_GROUP_CARDS.find((g) => g.group === slState.group);
      if (card) slState.sport = card.sport;
    } else {
      slState.sport = 'All';
    }
    const sportSel = document.getElementById('sl-sport');
    if (sportSel && !sportSel.disabled) sportSel.value = slState.sport;
    document.querySelectorAll('.shared-group-card').forEach((card) => {
      const active = Boolean(slState.group) && card.dataset.group === slState.group;
      card.classList.toggle('is-active', active);
      card.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
    const content = document.getElementById('app-page-content');
    if (content && state.activeAppFeature === 'student_list') {
      this.renderStudentListPage(content, true);
      return;
    }
    this.loadStudentList(state.user.role !== 'coach');
  },

  async _refreshGroupCounts() {
    try {
      await window.mgmt.refreshSharedGroupCounts(slState.groups);
    } catch (e) { /* counts are best-effort */ }
  },

  async loadStudentList(editable) {
    const container = document.getElementById('sl-list');
    if (!container) return;
    const search = document.getElementById('sl-search')?.value || '';
    const sportVal = document.getElementById('sl-sport')?.value || slState.sport || 'All';
    const batchVal = document.getElementById('sl-batch')?.value || slState.batch || 'All';
    slState.sport = sportVal;
    slState.batch = batchVal;
    const groupMode = Boolean(document.getElementById('shared-students-cards'));
    try {
      const qs = new URLSearchParams({ search });
      if (groupMode && slState.group) qs.set('group', slState.group);
      if (sportVal && sportVal !== 'All') qs.set('sport', sportVal);
      if (batchVal && batchVal !== 'All') qs.set('batch', batchVal);
      const res = await api.get(`/api/management/students?${qs.toString()}`);
      const students = (res.data || []).filter((s) => s.status !== 'Archived' && s.status !== 'Deleted');
      container.innerHTML = groupMode ? this.studentListHtml(students, editable) : this.studentFallbackHtml(students, editable);
      this._wireStudentListFilters();
      if (groupMode) await this._refreshGroupCounts();
    } catch (err) {
      container.innerHTML = `<div class="mg-empty"><i class="fa-solid fa-triangle-exclamation"></i>${mgmtEsc(err.message || 'Could not load the student list.')}</div>`;
      this._wireStudentListFilters();
    }
  },

  _wireStudentListFilters() {
    const search = document.getElementById('sl-search');
    if (search && !search.dataset.wired) {
      search.dataset.wired = '1';
      search.addEventListener('input', () => {
        slState.page = 1;
        clearTimeout(this._slSearchTimer);
        this._slSearchTimer = setTimeout(() => this.loadStudentList(state.user.role !== 'coach'), 300);
      });
    }
    const sportSel = document.getElementById('sl-sport');
    if (sportSel && !sportSel.dataset.wired) {
      sportSel.dataset.wired = '1';
      sportSel.addEventListener('change', () => {
        slState.sport = sportSel.value || 'All';
        if (slState.group) {
          const card = SHARED_GROUP_CARDS.find((g) => g.group === slState.group);
          if (!card || card.sport !== slState.sport) slState.group = '';
        }
        slState.page = 1;
        document.querySelectorAll('.shared-group-card').forEach((card) => {
          const active = Boolean(slState.group) && card.dataset.group === slState.group;
          card.classList.toggle('is-active', active);
          card.setAttribute('aria-pressed', active ? 'true' : 'false');
        });
        this.loadStudentList(state.user.role !== 'coach');
      });
    }
    const batchSel = document.getElementById('sl-batch');
    if (batchSel && !batchSel.dataset.wired) {
      batchSel.dataset.wired = '1';
      batchSel.addEventListener('change', () => {
        slState.batch = batchSel.value || 'All';
        slState.page = 1;
        this.loadStudentList(state.user.role !== 'coach');
      });
    }
  },

  studentListHtml(students, editable) {
    const meta = slState.group ? (scheduleForGroup(slState.groups, slState.group) || {}) : {};
    const label = slState.group ? (meta.label || 'Training group') : (slState.sport && slState.sport !== 'All' ? slState.sport : 'All Active Students');
    const search = (document.getElementById('sl-search')?.value || '').trim();
    const totalPages = Math.max(1, Math.ceil(students.length / slState.pageSize));
    slState.page = Math.min(slState.page, totalPages);
    const paged = students.slice((slState.page - 1) * slState.pageSize, slState.page * slState.pageSize);
    const actionsFor = (s) => {
      const id = s._id || s.id;
      const parts = [`<button type="button" class="mg-action-btn" onclick="window.openStudentProfileModal('${jsStrEsc(id)}')" title="View student details"><i class="fa-solid fa-eye"></i> View</button>`];
      if (editable) {
        parts.push(`<button type="button" class="mg-action-btn" onclick="window.openEditStudentModal('${jsStrEsc(id)}')" title="Edit student"><i class="fa-solid fa-pen-to-square"></i> Edit</button>`);
        parts.push(`<button type="button" class="mg-action-btn" onclick="window.deleteStudent('${jsStrEsc(id)}', '${jsStrEsc(s.name)}')" title="Archive student"><i class="fa-solid fa-box-archive"></i> Archive</button>`);
        if (state.user?.role === 'admin') {
          parts.push(`<button type="button" class="mg-action-btn mg-action-btn-danger" onclick="window.confirmDeleteStudent('${jsStrEsc(id)}', '${jsStrEsc(s.name)}')" title="Delete student"><i class="fa-solid fa-trash"></i> Delete</button>`);
        }
      }
      return parts.join('');
    };
    const rows = paged.map((s, index) => {
      const monthlyFee = Number(s.monthlyFee ?? s.fees?.monthlyFee ?? s.fees?.total / 12 ?? 0);
      const paid = Number(s.fees?.paid ?? s.paidFee ?? 0);
      const due = Number(s.fees?.due ?? Math.max(0, Number(s.fees?.total || 0) - paid));
      const latestDate = s.latestPaymentDate || s.lastPaymentDate || s.fees?.lastPaymentDate || s.fees?.paymentDate;
      const paymentDate = formatDisplayDate(latestDate);
      const status = s.status || (due > 0 ? 'Pending' : 'Active');
      const sportsList = Array.isArray(s.enrollments) && s.enrollments.length
        ? [...new Set(s.enrollments.map((e) => e.sport).filter(Boolean))].join(', ')
        : (s.sport || 'General');
      const batchTag = s.batch ? ` · ${s.batch}` : '';
      return `
      <tr>
        <td data-label="S.No">${(slState.page - 1) * slState.pageSize + index + 1}</td>
        <td data-label="Student Name">
          <div class="sl-student-cell"><span class="tg-avatar" aria-hidden="true">${mgmtEsc(studentInitials(s.name))}</span><div><div class="mg-name">${mgmtEsc(s.name || '')}</div><div class="mg-sub">${mgmtEsc(s.username || s._id || s.id || '')} · ${mgmtEsc(sportsList)}${mgmtEsc(batchTag)}</div></div></div>
        </td>
        <td data-label="Monthly Fee"><span class="mg-money">${mgmtMoney(monthlyFee)}</span></td>
        <td data-label="Paid"><span class="mg-money" style="color:#06703c;">${mgmtMoney(paid)}</span></td>
        <td data-label="Latest Payment Date">${mgmtEsc(paymentDate)}</td>
        <td data-label="Status">${mgmtPill(status)}</td>
        <td data-label="Actions"><div class="tg-student-actions">${actionsFor(s)}</div></td>
      </tr>`;
    }).join('');

    return `
      <div class="mg-toolbar">
        <div>
          <h2 class="font-bold text-[#172033]">${mgmtEsc(label)}</h2>
          <p class="text-xs text-[#69756e]">${students.length} student${students.length === 1 ? '' : 's'}${meta.daysLabel ? ` \u00b7 ${mgmtEsc(meta.daysLabel)}` : ''}${meta.timeLabel ? ` \u00b7 ${mgmtEsc(meta.timeLabel)}` : ''}</p>
        </div>
      </div>
      ${students.length ? `<div class="mg-table-wrap sl-table-wrap"><table class="mg-table sl-table"><thead><tr><th>S.No</th><th>Student Name</th><th>Monthly Fee</th><th>Paid</th><th>Latest Payment Date</th><th>Status</th><th>Actions</th></tr></thead><tbody>${rows}</tbody></table></div>
        <div class="sl-pagination" aria-label="Student pagination">
          <button type="button" class="mg-btn mg-btn-outline" ${slState.page <= 1 ? 'disabled' : ''} onclick="window.mgmt.studentPage(${slState.page - 1})">Previous</button>
          <span>Page ${slState.page} of ${totalPages}</span>
          <button type="button" class="mg-btn mg-btn-outline" ${slState.page >= totalPages ? 'disabled' : ''} onclick="window.mgmt.studentPage(${slState.page + 1})">Next</button>
        </div>`
        : `<div class="mg-empty"><i class="fa-solid fa-users-slash"></i>${search ? `No students found matching \u201c${mgmtEsc(search)}\u201d in ${mgmtEsc(label)}.` : `No students in ${mgmtEsc(label)} yet.${editable ? ' Use Add Student to enrol one.' : ''}`}</div>`}
    `;
  },

  studentFallbackHtml(students, editable) {
    const totalPages = Math.max(1, Math.ceil(students.length / slState.pageSize));
    slState.page = Math.min(slState.page, totalPages);
    const paged = students.slice((slState.page - 1) * slState.pageSize, slState.page * slState.pageSize);
    const rows = paged.map((s, index) => {
      const id = s._id || s.id;
      const monthlyFee = Number(s.monthlyFee ?? s.fees?.monthlyFee ?? 0);
      const paid = Number(s.fees?.paid ?? s.paidFee ?? 0);
      const due = Number(s.fees?.due ?? Math.max(0, Number(s.fees?.total || 0) - paid));
      const latestDate = s.latestPaymentDate || s.lastPaymentDate || s.fees?.lastPaymentDate || s.fees?.paymentDate;
      const paymentDate = formatDisplayDate(latestDate);
      const status = s.status || (due > 0 ? 'Pending' : 'Active');
      const batchTag = s.batch ? ` · ${s.batch}` : '';
      return `
        <tr>
          <td data-label="S.No">${(slState.page - 1) * slState.pageSize + index + 1}</td>
          <td data-label="Student Name"><div class="sl-student-cell"><span class="tg-avatar" aria-hidden="true">${mgmtEsc(studentInitials(s.name))}</span><div><div class="mg-name">${mgmtEsc(s.name || '')}</div><div class="mg-sub">${mgmtEsc(s.username || id)}${mgmtEsc(batchTag)}</div></div></div></td>
          <td data-label="Monthly Fee"><span class="mg-money">${mgmtMoney(monthlyFee)}</span></td>
          <td data-label="Paid"><span class="mg-money" style="color:#06703c;">${mgmtMoney(paid)}</span></td>
          <td data-label="Latest Payment Date">${mgmtEsc(paymentDate)}</td>
          <td data-label="Status">${mgmtPill(status)}</td>
          <td data-label="Actions"><div class="tg-student-actions"><button type="button" class="mg-action-btn" onclick="window.openStudentProfileModal('${jsStrEsc(id)}')" title="View student"><i class="fa-solid fa-eye"></i> View</button></div></td>
        </tr>`;
    }).join('');
    return `
      <div class="mg-toolbar"><div><h2 class="font-bold text-[#172033]">Students</h2><p class="text-xs text-[#69756e]">${students.length} student${students.length === 1 ? '' : 's'} in your sport</p></div></div>
      <div class="mg-table-wrap sl-table-wrap">
        ${students.length ? `<table class="mg-table sl-table"><thead><tr><th>S.No</th><th>Student Name</th><th>Monthly Fee</th><th>Paid</th><th>Latest Payment Date</th><th>Status</th><th>Actions</th></tr></thead><tbody>${rows}</tbody></table>`
          : `<div class="mg-empty"><i class="fa-solid fa-users-slash"></i>No students found for your sport yet.</div>`}
      </div>
      ${students.length ? `<div class="sl-pagination" aria-label="Student pagination">
        <button type="button" class="mg-btn mg-btn-outline" ${slState.page <= 1 ? 'disabled' : ''} onclick="window.mgmt.studentPage(${slState.page - 1})">Previous</button>
        <span>Page ${slState.page} of ${totalPages}</span>
        <button type="button" class="mg-btn mg-btn-outline" ${slState.page >= totalPages ? 'disabled' : ''} onclick="window.mgmt.studentPage(${slState.page + 1})">Next</button>
      </div>` : ''}
    `;
  },

  // -----------------------------------------------------------
  // Edit / Delete / Attendance History
  // -----------------------------------------------------------
  // -----------------------------------------------------------
  // Training Schedules configuration (Admin only; enforced by the API)
  // -----------------------------------------------------------
  async renderSchedulesPage(content) {
    content.className = 'mgmt-page';
    if (state.user?.role !== 'admin') {
      content.innerHTML = `<section class="mgmt-card"><div class="mg-empty"><i class="fa-solid fa-lock"></i>Only administrators can configure training schedules.</div></section>`;
      return;
    }
    const sch = await loadTrainingSchedules(true);
    const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const rows = sch.groups.map((g) => `
      <div class="sched-row" data-sched-group="${mgmtEsc(g.group)}">
        <div>
          <div class="mg-name" style="font-size:16px;">${mgmtEsc(g.label)}</div>
          <div class="mg-sub">${mgmtEsc(g.sport || '')}</div>
        </div>
        <div class="sched-day-checks" role="group" aria-label="Training days for ${mgmtEsc(g.label)}">
          ${dayNames.map((name, idx) => `
            <label class="sched-day-check"><input type="checkbox" class="sched-day" value="${idx}" ${(g.days || []).includes(idx) ? 'checked' : ''} /> ${name}</label>`).join('')}
        </div>
        <div class="mgmt-field">
          <label for="sched-start-${mgmtEsc(g.group)}">Start</label>
          <input id="sched-start-${mgmtEsc(g.group)}" type="time" class="mg-input" value="${mgmtEsc(g.startTime || '17:30')}" />
        </div>
        <div class="mgmt-field">
          <label for="sched-end-${mgmtEsc(g.group)}">End</label>
          <input id="sched-end-${mgmtEsc(g.group)}" type="time" class="mg-input" value="${mgmtEsc(g.endTime || '19:00')}" />
        </div>
        <label class="sched-day-check"><input type="checkbox" class="sched-makeup" ${(g.allowMakeup) ? 'checked' : ''} /> Allow makeup sessions</label>
      </div>`).join('');

    content.innerHTML = `
      <section aria-label="Training schedules heading">
        <div class="tg-page-head">
          <div>
            <h1 class="tg-page-title">Training Schedules</h1>
            <p class="tg-page-sub">Configure the weekly training days and times for each training group. Student List and Attendance use these schedules automatically.</p>
          </div>
          <button type="button" class="mg-btn mg-btn-primary" onclick="window.router.saveSchedules(this)"><i class="fa-solid fa-floppy-disk mr-1.5"></i> Save Schedules</button>
        </div>
      </section>
      <section class="mgmt-card" aria-label="Training schedule configuration">
        ${rows}
        <p class="mg-filter-note" style="margin-top:14px;">When makeup sessions are off, attendance can only be saved on a group's scheduled training days. Special or makeup sessions can be allowed per group here.</p>
      </section>`;
  },

  async saveSchedules(btn) {
    const rows = [...document.querySelectorAll('[data-sched-group]')];
    const schedules = rows.map((row) => {
      const group = row.dataset.schedGroup;
      return {
        group,
        days: [...row.querySelectorAll('.sched-day:checked')].map((el) => Number(el.value)),
        startTime: row.querySelector(`#sched-start-${group}`)?.value || '17:30',
        endTime: row.querySelector(`#sched-end-${group}`)?.value || '19:00',
        allowMakeup: Boolean(row.querySelector('.sched-makeup')?.checked)
      };
    });
    if (schedules.some((sc) => !sc.days.length)) {
      ui.toast('Every training group needs at least one training day.', 'error');
      return;
    }
    if (btn) { btn.disabled = true; btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Saving\u2026'; }
    try {
      const res = await api.put('/api/schedules', { schedules });
      trainingSchedulesCache = null;
      ui.toast(res.message || 'Training schedules updated.', 'success');
      const content = document.getElementById('app-page-content');
      if (content) await this.renderSchedulesPage(content);
    } catch (err) {
      ui.toast(err.message || 'Could not save training schedules.', 'error');
      if (btn) { btn.disabled = false; btn.innerHTML = '<i class="fa-solid fa-floppy-disk"></i> Save Schedules'; }
    }
  },

  // -----------------------------------------------------------
  // WhatsApp Notifications Management (Admin only)
  // -----------------------------------------------------------
  async renderNotificationsPage(content) {
    content.className = 'mgmt-page';
    if (state.user?.role !== 'admin') {
      content.innerHTML = `<section class="mgmt-card"><div class="mg-empty"><i class="fa-solid fa-lock"></i>Only administrators can manage WhatsApp notifications.</div></section>`;
      return;
    }

    const [statsRes, templatesRes, aisensyRes] = await Promise.all([
      api.get('/api/notifications/stats').catch(() => ({ data: {} })),
      api.get('/api/notifications/templates').catch(() => ({ data: [] })),
      api.get('/api/notifications/aisensy/test').catch(() => ({ success: false }))
    ]);

    const stats = statsRes.data || {};
    const templates = templatesRes.data || [];
    const aisensyConnected = aisensyRes.success;

    content.innerHTML = `
      <section aria-label="Notifications heading">
        <div class="tg-page-head">
          <div>
            <h1 class="tg-page-title">WhatsApp Notifications</h1>
            <p class="tg-page-sub">Manage emergency alerts, event announcements, and view notification history.</p>
          </div>
        </div>
      </section>

      <section class="mgmt-card" aria-label="AiSensy Connection Status">
        <div class="flex items-center justify-between flex-wrap gap-4 mb-4">
          <div>
            <h2 class="text-lg font-semibold">WhatsApp Provider Status</h2>
            <p class="text-sm text-slate-600">AiSensy API Connection</p>
          </div>
          <div class="flex items-center gap-4">
            <span class="${aisensyConnected ? 'text-green-600' : 'text-red-600'} font-medium">
              <i class="fa-solid fa-circle mr-1" style="font-size:8px;"></i>
              ${aisensyConnected ? 'Connected' : 'Disconnected'}
            </span>
            <button type="button" class="mg-btn mg-btn-outline" onclick="window.notifications.testConnection(this)">
              <i class="fa-solid fa-rotate-right mr-1"></i> Test Connection
            </button>
          </div>
        </div>
        <div class="grid grid-cols-1 sm:grid-cols-4 gap-4" id="notif-stats">
          <div class="p-4 rounded-xl bg-white border border-slate-200">
            <div class="text-2xl font-bold text-slate-800" id="stat-total">${stats.totalNotifications || 0}</div>
            <div class="text-xs text-slate-500">Total Notifications</div>
          </div>
          <div class="p-4 rounded-xl bg-white border border-slate-200">
            <div class="text-2xl font-bold text-green-600" id="stat-delivered">${stats.totalDelivered || 0}</div>
            <div class="text-xs text-slate-500">Delivered</div>
          </div>
          <div class="p-4 rounded-xl bg-white border border-slate-200">
            <div class="text-2xl font-bold text-amber-600" id="stat-pending">${stats.pending || 0}</div>
            <div class="text-xs text-slate-500">Pending</div>
          </div>
          <div class="p-4 rounded-xl bg-white border border-slate-200">
            <div class="text-2xl font-bold text-red-600" id="stat-failed">${stats.totalFailed || 0}</div>
            <div class="text-xs text-slate-500">Failed</div>
          </div>
        </div>
      </section>

      <section class="mgmt-card mt-6" aria-label="Send Emergency Alert">
        <h2 class="text-lg font-semibold mb-4 flex items-center gap-2">
          <i class="fa-solid fa-triangle-exclamation text-red-600"></i> Send Emergency Alert
        </h2>
        <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div class="mgmt-field">
            <label for="notif-emergency-title">Alert Title *</label>
            <input id="notif-emergency-title" type="text" class="mg-input" placeholder="e.g., Sudden Class Cancellation" required />
          </div>
          <div class="mgmt-field">
            <label for="notif-emergency-type">Alert Type</label>
            <select id="notif-emergency-type" class="mg-input">
              <option value="class_cancellation">Class Cancellation</option>
              <option value="academy_closure">Academy Closure</option>
              <option value="weather_emergency">Weather Emergency</option>
              <option value="schedule_change">Schedule Change</option>
              <option value="safety_announcement">Safety Announcement</option>
              <option value="other">Other</option>
            </select>
          </div>
        </div>
        <div class="mgmt-field mt-4">
          <label for="notif-emergency-message">Message *</label>
          <textarea id="notif-emergency-message" rows="4" class="mg-input" placeholder="Enter the emergency message to send to parents/guardians..." required></textarea>
        </div>
        <div class="grid grid-cols-1 md:grid-cols-3 gap-4 mt-4" id="emergency-target-filters">
          <div class="mgmt-field">
            <label>Target Filter</label>
            <select id="notif-emergency-filter" class="mg-input" onchange="window.notifications.updateEmergencyFilter()">
              <option value="all">All Active Students</option>
              <option value="sport">By Sport</option>
              <option value="batch">By Batch</option>
              <option value="group">By Training Group</option>
              <option value="students">Selected Students</option>
            </select>
          </div>
          <div class="mgmt-field" id="emergency-filter-sport" style="display:none;">
            <label>Sport</label>
            <select id="notif-emergency-sport" class="mg-input">
              <option value="">Select Sport</option>
              ${ACADEMY_SPORTS.map(s => `<option value="${mgmtEsc(s.name)}">${mgmtEsc(s.name)}</option>`).join('')}
            </select>
          </div>
          <div class="mgmt-field" id="emergency-filter-batch" style="display:none;">
            <label>Batch</label>
            <select id="notif-emergency-batch" class="mg-input">
              <option value="">Select Batch</option>
              <option value="Batch 1">Batch 1 (Mon &amp; Wed)</option>
              <option value="Batch 2">Batch 2 (Tue &amp; Thu)</option>
            </select>
          </div>
          <div class="mgmt-field" id="emergency-filter-group" style="display:none;">
            <label>Training Group</label>
            <select id="notif-emergency-group" class="mg-input">
              <option value="">Select Group</option>
              <option value="skating-juniors">Skating Juniors</option>
              <option value="skating-seniors">Skating Seniors</option>
              <option value="archery">Archery</option>
              <option value="silambam">Silambam</option>
            </select>
          </div>
          <div class="mgmt-field" id="emergency-filter-students" style="display:none;">
            <label>Student IDs (comma-separated)</label>
            <input id="notif-emergency-student-ids" type="text" class="mg-input" placeholder="usr_123,usr_456" />
          </div>
        </div>
        <div class="flex items-center gap-3 mt-4">
          <label class="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" id="notif-emergency-confirm" required />
            <span class="text-sm">I confirm sending this emergency alert to all selected recipients</span>
          </label>
        </div>
        <div class="flex items-center gap-3 mt-4">
          <button type="button" class="mg-btn mg-btn-outline" onclick="window.notifications.previewEmergencyRecipients()">Preview Recipients</button>
          <button type="button" class="mg-btn" style="background:#dc2626;" onclick="window.notifications.sendEmergency()">Send Emergency Alert</button>
        </div>
        <div id="emergency-preview-result" class="mt-4 hidden"></div>
      </section>

      <section class="mgmt-card mt-6" aria-label="Create Event Announcement">
        <h2 class="text-lg font-semibold mb-4 flex items-center gap-2">
          <i class="fa-solid fa-calendar-plus text-blue-600"></i> Create Event Announcement
        </h2>
        <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div class="mgmt-field">
            <label for="notif-event-title">Announcement Title *</label>
            <input id="notif-event-title" type="text" class="mg-input" placeholder="e.g., Summer Camp 2026" required />
          </div>
          <div class="mgmt-field">
            <label for="notif-event-name">Event Name *</label>
            <input id="notif-event-name" type="text" class="mg-input" placeholder="e.g., Annual Sports Meet" required />
          </div>
          <div class="mgmt-field">
            <label for="notif-event-date">Event Date *</label>
            <input id="notif-event-date" type="date" class="mg-input" required />
          </div>
          <div class="mgmt-field">
            <label for="notif-event-time">Event Time *</label>
            <input id="notif-event-time" type="time" class="mg-input" required />
          </div>
          <div class="mgmt-field md:col-span-2">
            <label for="notif-event-venue">Venue *</label>
            <input id="notif-event-venue" type="text" class="mg-input" placeholder="e.g., Vendhan Sports Academy, Main Ground" required />
          </div>
        </div>
        <div class="mgmt-field mt-4">
          <label for="notif-event-description">Event Description *</label>
          <textarea id="notif-event-description" rows="4" class="mg-input" placeholder="Enter event details, schedule, registration info, etc." required></textarea>
        </div>
        <div class="grid grid-cols-1 md:grid-cols-3 gap-4 mt-4" id="event-target-filters">
          <div class="mgmt-field">
            <label>Target Filter</label>
            <select id="notif-event-filter" class="mg-input" onchange="window.notifications.updateEventFilter()">
              <option value="all">All Active Students</option>
              <option value="sport">By Sport</option>
              <option value="batch">By Batch</option>
              <option value="group">By Training Group</option>
              <option value="students">Selected Students</option>
            </select>
          </div>
          <div class="mgmt-field" id="event-filter-sport" style="display:none;">
            <label>Sport</label>
            <select id="notif-event-sport" class="mg-input">
              <option value="">Select Sport</option>
              ${ACADEMY_SPORTS.map(s => `<option value="${mgmtEsc(s.name)}">${mgmtEsc(s.name)}</option>`).join('')}
            </select>
          </div>
          <div class="mgmt-field" id="event-filter-batch" style="display:none;">
            <label>Batch</label>
            <select id="notif-event-batch" class="mg-input">
              <option value="">Select Batch</option>
              <option value="Batch 1">Batch 1 (Mon &amp; Wed)</option>
              <option value="Batch 2">Batch 2 (Tue &amp; Thu)</option>
            </select>
          </div>
          <div class="mgmt-field" id="event-filter-group" style="display:none;">
            <label>Training Group</label>
            <select id="notif-event-group" class="mg-input">
              <option value="">Select Group</option>
              <option value="skating-juniors">Skating Juniors</option>
              <option value="skating-seniors">Skating Seniors</option>
              <option value="archery">Archery</option>
              <option value="silambam">Silambam</option>
            </select>
          </div>
          <div class="mgmt-field" id="event-filter-students" style="display:none;">
            <label>Student IDs (comma-separated)</label>
            <input id="notif-event-student-ids" type="text" class="mg-input" placeholder="usr_123,usr_456" />
          </div>
        </div>
        <div class="flex items-center gap-3 mt-4">
          <label class="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" id="notif-event-confirm" required />
            <span class="text-sm">I confirm sending this event announcement to all selected recipients</span>
          </label>
        </div>
        <div class="flex items-center gap-3 mt-4">
          <button type="button" class="mg-btn mg-btn-outline" onclick="window.notifications.previewEventRecipients()">Preview Recipients</button>
          <button type="button" class="mg-btn" style="background:#2563eb;" onclick="window.notifications.sendEvent()">Send Event Announcement</button>
        </div>
        <div id="event-preview-result" class="mt-4 hidden"></div>
      </section>

      <section class="mgmt-card mt-6" aria-label="Notification History">
        <div class="flex items-center justify-between mb-4">
          <h2 class="text-lg font-semibold">Notification History</h2>
          <button type="button" class="mg-btn mg-btn-outline" onclick="window.notifications.refreshHistory()">Refresh</button>
        </div>
        <div class="overflow-x-auto">
          <table class="mg-table" id="notifications-history-table">
            <thead>
              <tr>
                <th>ID</th>
                <th>Type</th>
                <th>Title</th>
                <th>Recipients</th>
                <th>Sent / Delivered / Failed</th>
                <th>Status</th>
                <th>Sent By</th>
                <th>Date</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody id="notifications-history-body">
              <tr><td colspan="9" class="text-center py-8 text-slate-500">Loading...</td></tr>
            </tbody>
          </table>
        </div>
      </section>

      <section class="mgmt-card mt-6" aria-label="Failed Notifications">
        <h2 class="text-lg font-semibold mb-4 flex items-center gap-2">
          <i class="fa-solid fa-circle-exclamation text-red-600"></i> Failed Notifications &amp; Retry
        </h2>
        <div class="overflow-x-auto">
          <table class="mg-table" id="notifications-failed-table">
            <thead>
              <tr>
                <th>Notification ID</th>
                <th>Type</th>
                <th>Title</th>
                <th>Failed Recipients</th>
                <th>Total Recipients</th>
                <th>Date</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody id="notifications-failed-body">
              <tr><td colspan="7" class="text-center py-8 text-slate-500">Loading...</td></tr>
            </tbody>
          </table>
        </div>
      </section>

      <section class="mgmt-card mt-6" aria-label="Notification Templates">
        <h2 class="text-lg font-semibold mb-4 flex items-center gap-2">
          <i class="fa-solid fa-file-lines text-green-600"></i> WhatsApp Message Templates
        </h2>
        <p class="text-sm text-slate-600 mb-4">These templates must be registered and approved in your AiSensy dashboard before they can be used.</p>
        <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4" id="templates-grid">
          ${templates.map(t => `
            <div class="p-4 rounded-xl border border-slate-200 bg-white">
              <div class="font-semibold text-slate-800">${mgmtEsc(t.displayName || t.name)}</div>
              <div class="text-xs text-slate-500 mt-1">${mgmtEsc(t.description || '')}</div>
              <div class="text-xs text-slate-400 mt-2 font-mono">${mgmtEsc(t.name)}</div>
              <div class="text-xs text-slate-500 mt-2">Variables: ${(t.variables || []).join(', ')}</div>
            </div>
          `).join('')}
        </div>
      </section>
    `;

    await window.notifications.loadNotificationHistory();
    await window.notifications.loadFailedNotifications();
  },

  openEditStudentModal: async function(id) {
    try {
      const res = await api.get(`/api/students/${encodeURIComponent(id)}/profile`);
      const s = res.data || {};
      const actualId = s._id || s.id || id;
      const el = document.getElementById('modal-edit-student');
      if (!el) {
        const sportOptions = ACADEMY_SPORTS.map((sp) => `<option value="${mgmtEsc(sp.name)}">${mgmtEsc(sp.name)}</option>`).join('');
        document.body.insertAdjacentHTML('beforeend', `
          <div id="modal-edit-student" class="modal-overlay" style="display:none;">
            <div class="modal" style="max-width:560px;">
              <div class="modal-header"><div class="modal-title">Edit Student</div><button type="button" class="modal-close" onclick="window.closeEditStudentModal()">&times;</button></div>
              <div class="modal-body" style="padding:20px;">
                <form id="form-edit-student" onsubmit="event.preventDefault(); window.saveEditStudent();">
                  <input id="edit-student-id" type="hidden" />
                  <div class="form-field"><label>Name</label><input id="edit-student-name" type="text" required class="form-input" style="width:100%;padding:8px;border:1px solid #d1d5db;border-radius:8px;margin-top:4px;"></div>
                  <div class="grid grid-cols-2 gap-3" style="margin-top:12px;">
                    <div class="form-field"><label>Primary Sport</label><select id="edit-student-sport" class="form-input" style="width:100%;padding:8px;border:1px solid #d1d5db;border-radius:8px;margin-top:4px;">${sportOptions}</select></div>
                    <div class="form-field"><label>Batch</label><select id="edit-student-batch" class="form-input" style="width:100%;padding:8px;border:1px solid #d1d5db;border-radius:8px;margin-top:4px;"><option value="">Not assigned</option><option value="Batch 1">Batch 1 (Mon &amp; Wed)</option><option value="Batch 2">Batch 2 (Tue &amp; Thu)</option></select></div>
                  </div>
                  <div class="form-field" style="margin-top:12px;"><label>Training Group</label><select id="edit-student-group" style="width:100%;padding:8px;border:1px solid #d1d5db;border-radius:8px;margin-top:4px;"></select></div>
                  <div class="form-field" style="margin-top:12px;"><label>Additional Sports</label><div id="edit-student-extra-sports" class="grid grid-cols-2 gap-2" style="margin-top:6px;">${ACADEMY_SPORTS.map((sp) => `<label class="text-sm"><input class="edit-extra-sport" type="checkbox" value="${mgmtEsc(sp.name)}"> ${mgmtEsc(sp.name)}</label>`).join('')}</div></div>
                  <div class="form-field" style="margin-top:12px;"><label>Contact</label><input id="edit-student-phone" type="text" class="form-input" style="width:100%;padding:8px;border:1px solid #d1d5db;border-radius:8px;margin-top:4px;"></div>
                  <div class="form-field" style="margin-top:12px;"><label>Parent / Guardian</label><input id="edit-student-parent" type="text" class="form-input" style="width:100%;padding:8px;border:1px solid #d1d5db;border-radius:8px;margin-top:4px;"></div>
                  <div class="form-field" style="margin-top:12px;"><label>Email</label><input id="edit-student-email" type="email" class="form-input" style="width:100%;padding:8px;border:1px solid #d1d5db;border-radius:8px;margin-top:4px;"></div>
                  <div class="form-field" style="margin-top:12px;"><label>Address</label><textarea id="edit-student-address" rows="2" style="width:100%;padding:8px;border:1px solid #d1d5db;border-radius:8px;margin-top:4px;"></textarea></div>
                  <div class="grid grid-cols-2 gap-3" style="margin-top:12px;">
                    <div class="form-field"><label>Date of Birth</label><input id="edit-student-dob" type="date" style="width:100%;padding:8px;border:1px solid #d1d5db;border-radius:8px;margin-top:4px;"></div>
                    <div class="form-field"><label>Sport Level</label><input id="edit-student-level" type="text" style="width:100%;padding:8px;border:1px solid #d1d5db;border-radius:8px;margin-top:4px;"></div>
                  </div>
                  <div class="grid grid-cols-3 gap-3" style="margin-top:12px;">
                    <div class="form-field"><label>Status</label><select id="edit-student-status" style="width:100%;padding:8px;border:1px solid #d1d5db;border-radius:8px;margin-top:4px;"><option>Active</option><option>Inactive</option><option>Archived</option></select></div>
                    <div class="form-field"><label>Kit Type</label><select id="edit-student-kit-type" style="width:100%;padding:8px;border:1px solid #d1d5db;border-radius:8px;margin-top:4px;"><option value="No Kit">No Kit</option><option value="Baby Kit">Baby Kit</option><option value="Big Kit">Big Kit</option></select></div>
                    <div class="form-field"><label>Joining Date</label><input id="edit-student-enrollment-date" type="date" class="form-input" style="width:100%;padding:8px;border:1px solid #d1d5db;border-radius:8px;margin-top:4px;"></div>
                  </div>
                  <div class="grid grid-cols-2 gap-3" style="margin-top:12px;"><label>Monthly fee<input id="edit-student-monthly-fee" type="number" min="0" style="width:100%;padding:8px;border:1px solid #d1d5db;border-radius:8px;margin-top:4px;"></label><label>Tuition total<input id="edit-student-fee-total" type="number" min="0" style="width:100%;padding:8px;border:1px solid #d1d5db;border-radius:8px;margin-top:4px;"></label><label>Tuition paid<input id="edit-student-fee-paid" type="number" min="0" style="width:100%;padding:8px;border:1px solid #d1d5db;border-radius:8px;margin-top:4px;"></label><label>Kit total<input id="edit-student-kit-total" type="number" min="0" style="width:100%;padding:8px;border:1px solid #d1d5db;border-radius:8px;margin-top:4px;"></label><label>Kit paid<input id="edit-student-kit-paid" type="number" min="0" style="width:100%;padding:8px;border:1px solid #d1d5db;border-radius:8px;margin-top:4px;"></label></div>
                  <div style="margin-top:18px;display:flex;gap:10px;justify-content:flex-end;">
                    <button type="button" class="btn" onclick="window.closeEditStudentModal()" style="padding:8px 16px;border:1px solid #d1d5db;border-radius:8px;background:#fff;cursor:pointer;">Cancel</button>
                    <button type="submit" class="btn" style="padding:8px 16px;border:none;border-radius:8px;background:#07552F;color:#fff;cursor:pointer;">Save Changes</button>
                  </div>
                </form>
              </div>
            </div>
          </div>
        `);
      }
      document.getElementById('edit-student-id').value = actualId;
      document.getElementById('edit-student-name').value = s.name || '';
      const canonSport = ({ 'Yoga & Flexibility': 'Yoga', 'Physical Fitness & Cross Training': 'Physical Fitness' })[s.sport] || s.sport || 'Physical Fitness';
      document.getElementById('edit-student-sport').value = canonSport;
      document.getElementById('edit-student-batch').value = s.batch || '';
      document.getElementById('edit-student-kit-type').value = s.kitType || 'No Kit';
      const groupSel = document.getElementById('edit-student-group');
      if (groupSel) {
        const sch = await loadTrainingSchedules();
        groupSel.innerHTML = groupSelectOptions(sch.groups, deriveGroupClient(s), true);
      }
      const currentEnrollments = Array.isArray(s.enrollments) ? s.enrollments : [{ sport: canonSport, trainingGroup: s.trainingGroup }];
      document.querySelectorAll('#edit-student-extra-sports .edit-extra-sport').forEach((checkbox) => {
        checkbox.checked = currentEnrollments.some((enrollment) => enrollment.sport === checkbox.value && enrollment.sport !== canonSport);
      });
      document.getElementById('edit-student-phone').value = s.phone || s.contactNumbers || '';
      document.getElementById('edit-student-parent').value = s.parentName || '';
      document.getElementById('edit-student-email').value = s.email || '';
      document.getElementById('edit-student-address').value = s.address || '';
      document.getElementById('edit-student-dob').value = s.dateOfBirth ? String(s.dateOfBirth).slice(0, 10) : '';
      document.getElementById('edit-student-level').value = s.sportLevel || '';
      document.getElementById('edit-student-status').value = s.status || 'Active';
      document.getElementById('edit-student-enrollment-date').value = s.enrollmentDate ? String(s.enrollmentDate).slice(0,10) : '';
      document.getElementById('edit-student-fee-total').value = Number(s.fees?.total || 0);
      document.getElementById('edit-student-fee-paid').value = Number(s.fees?.paid || 0);
      document.getElementById('edit-student-kit-total').value = Number(s.kitFees?.total || 0);
      document.getElementById('edit-student-kit-paid').value = Number(s.kitFees?.paid || 0);
      document.getElementById('edit-student-monthly-fee').value = Number(s.monthlyFee || 0);
      document.getElementById('modal-edit-student').style.display = 'flex';
    } catch (err) {
      ui.toast(err.message || 'Could not load student for editing.', 'error');
    }
  },

  closeEditStudentModal() {
    const el = document.getElementById('modal-edit-student');
    if (el) el.style.display = 'none';
  },

  async saveEditStudent(passedId) {
    const id = passedId || document.getElementById('edit-student-id')?.value;
    if (!id) return ui.toast('Missing student ID.', 'error');
    const name = document.getElementById('edit-student-name').value.trim();
    const sport = document.getElementById('edit-student-sport').value.trim();
    const batch = document.getElementById('edit-student-batch').value;
    const kitType = document.getElementById('edit-student-kit-type').value;
    const trainingGroup = document.getElementById('edit-student-group').value;
    const phone = document.getElementById('edit-student-phone').value.trim();
    const enrollmentDate = document.getElementById('edit-student-enrollment-date').value || null;
    if (!name) return ui.toast('Name is required.', 'error');
    try {
      const sportLevel = document.getElementById('edit-student-level').value.trim();
      const additionalSports = [...document.querySelectorAll('#edit-student-extra-sports .edit-extra-sport:checked')].map((checkbox) => checkbox.value);
      const enrollments = makeStudentEnrollments(sport, trainingGroup, sportLevel, additionalSports);
      const matchedGroup = enrollments[0]?.trainingGroup || '';
      const feesTotal = Number(document.getElementById('edit-student-fee-total').value || 0);
      const feesPaid = Number(document.getElementById('edit-student-fee-paid').value || 0);
      const kitTotal = Number(document.getElementById('edit-student-kit-total').value || 0);
      const kitPaid = Number(document.getElementById('edit-student-kit-paid').value || 0);
      const monthlyFee = Number(document.getElementById('edit-student-monthly-fee').value || 0);
      if ([feesTotal, feesPaid, kitTotal, kitPaid, monthlyFee].some((amount) => !Number.isFinite(amount) || amount < 0)) return ui.toast('Fee amounts must be valid non-negative numbers.', 'error');
      await api.put(`/api/students/${encodeURIComponent(id)}`, {
        name, sport, batch, kitType, trainingGroup: matchedGroup, enrollments, phone, contactNumbers: phone, contactNumber: phone,
        parentName: document.getElementById('edit-student-parent').value.trim(),
        email: document.getElementById('edit-student-email').value.trim(),
        address: document.getElementById('edit-student-address').value.trim(),
        dateOfBirth: document.getElementById('edit-student-dob').value || null,
        sportLevel, status: document.getElementById('edit-student-status').value,
        enrollmentDate, monthlyFee,
        fees: { total: feesTotal, paid: feesPaid }, kitFees: { total: kitTotal, paid: kitPaid }
      });
      ui.toast('Student updated successfully.', 'success');
      this.closeEditStudentModal();
      await this.loadStudentList(state.user.role !== 'coach');
    } catch (err) {
      ui.toast(err.message || 'Failed to update student.', 'error');
    }
  },

  async deleteStudent(id, name) {
    if (!confirm(`Archive student "${name}"? They will be moved to Archived Students and their attendance and fee history will be preserved.`)) return;
    try {
      await api.delete(`/api/students/${encodeURIComponent(id)}`);
      ui.toast(`"${name}" archived.`, 'success');
      await this.loadStudentList(state.user.role !== 'coach');
    } catch (err) {
      ui.toast(err.message || 'Failed to archive student.', 'error');
    }
  },

  confirmDeleteStudent(id, name) {
    if (state.user?.role !== 'admin') {
      ui.toast('Only Admin can delete students.', 'error');
      return;
    }
    document.getElementById('delete-student-modal')?.remove();
    const modal = document.createElement('div');
    modal.id = 'delete-student-modal';
    modal.className = 'fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm';
    modal.innerHTML = `
      <div class="bg-white rounded-3xl w-full max-w-md p-6 sm:p-7 text-center shadow-2xl max-h-[92vh] overflow-y-auto" role="dialog" aria-modal="true" aria-label="Delete Student">
        <div class="w-14 h-14 mx-auto rounded-full bg-[#fdecec] text-[#b42323] flex items-center justify-center text-xl mb-4">
          <i class="fa-solid fa-trash"></i>
        </div>
        <h3 class="text-lg font-extrabold text-[#172033]" style="font-family:'Poppins',sans-serif;">Delete Student</h3>
        <p class="text-sm font-bold text-[#172033] mt-2">${mgmtEsc(name || '')}</p>
        <p class="text-xs text-[#43564a] mt-2 leading-relaxed">Are you sure you want to delete this student? <strong>Delete is separate from Archive</strong>: Archiving moves a student to the Archived Students list so they can be restored later. Deleting permanently removes the student from active and archive rosters (any existing attendance or payment history is safely preserved).</p>
        <div class="flex gap-3 mt-6">
          <button type="button" class="mg-btn mg-btn-outline flex-1 justify-center" onclick="window.closeDeleteStudentModal()"><i class="fa-solid fa-xmark"></i> Cancel</button>
          <button type="button" id="delete-student-confirm-btn" class="mg-btn flex-1 justify-center" style="background:#b42323;border-color:#b42323;color:#fff;" onclick="window.executeDeleteStudent('${jsStrEsc(id)}', '${jsStrEsc(name)}')"><i class="fa-solid fa-trash"></i> Confirm Delete</button>
        </div>
      </div>`;
    modal.addEventListener('click', (e) => { if (e.target === modal) modal.remove(); });
    document.body.appendChild(modal);
  },

  closeDeleteStudentModal() {
    document.getElementById('delete-student-modal')?.remove();
  },

  async executeDeleteStudent(id, name) {
    if (state.user?.role !== 'admin') {
      ui.toast('Only Admin can delete students.', 'error');
      return;
    }
    const btn = document.getElementById('delete-student-confirm-btn');
    if (btn) { btn.disabled = true; btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Deleting…'; }
    try {
      const res = await api.delete(`/api/students/${encodeURIComponent(id)}/permanent`);
      this.closeDeleteStudentModal();
      ui.toast(res.message || `"${name}" deleted successfully.`, 'success');
      await this.loadStudentList(state.user.role !== 'coach');
    } catch (err) {
      if (btn) { btn.disabled = false; btn.innerHTML = '<i class="fa-solid fa-trash"></i> Confirm Delete'; }
      ui.toast(err.message || 'Failed to delete student.', 'error');
    }
  },

  async viewStudentAttendanceHistory(id, name) {
    try {
      const res = await api.get(`/api/attendance?role=student&targetUserId=${encodeURIComponent(id)}`);
      const records = res.data || [];
      const rows = records.map((r) => {
        const d = formatDisplayDate(r.date);
        const pillClass = r.status === 'Present'
          ? 'bg-[#edf8f2] text-[#07552F] border-[#bce8cf]'
          : r.status === 'Leave' || r.status === 'Late'
          ? 'bg-[#fffbeb] text-[#92600a] border-[#fde68a]'
          : 'bg-[#fef2f2] text-[#b42323] border-[#fecaca]';
        return `<tr><td style="padding:6px;border-bottom:1px solid #f1f5f9;">${mgmtEsc(d)}</td><td style="padding:6px;border-bottom:1px solid #f1f5f9;"><span class="px-2 py-0.5 rounded-full text-[10px] font-bold border ${pillClass}">${mgmtEsc(r.status)}</span></td></tr>`;
      }).join('');
      const el = document.getElementById('modal-attendance-history');
      if (!el) {
        document.body.insertAdjacentHTML('beforeend', `
          <div id="modal-attendance-history" class="modal-overlay" style="display:none;">
            <div class="modal" style="max-width:480px;">
              <div class="modal-header"><div class="modal-title">Attendance History</div><button type="button" class="modal-close" onclick="window.closeAttendanceHistoryModal()">&times;</button></div>
              <div class="modal-body" style="padding:16px;">
                <div id="att-history-student-name" style="margin-bottom:12px;font-weight:bold;">${mgmtEsc(name)}</div>
                <table style="width:100%;border-collapse:collapse;"><thead><tr><th style="text-align:left;padding:6px;border-bottom:1px solid #e5e7eb;">Date</th><th style="text-align:left;padding:6px;border-bottom:1px solid #e5e7eb;">Status</th></tr></thead><tbody id="att-history-rows">${rows || '<tr><td colspan="2" class="mg-empty" style="padding:20px;">No attendance records yet.</td></tr>'}</tbody></table>
              </div>
              <div style="padding:12px 16px;border-top:1px solid #e5e7eb;text-align:right;"><button type="button" class="btn" onclick="window.closeAttendanceHistoryModal()" style="padding:8px 16px;border:none;border-radius:8px;background:#07552F;color:#fff;cursor:pointer;">Close</button></div>
            </div>
          </div>
        `);
      } else {
        document.getElementById('att-history-rows').innerHTML = rows || '<tr><td colspan="2" class="mg-empty" style="padding:20px;">No attendance records yet.</td></tr>';
        const nameEl = document.getElementById('att-history-student-name');
        if (nameEl) nameEl.textContent = name || '';
      }
      document.getElementById('modal-attendance-history').style.display = 'flex';
    } catch (err) {
      ui.toast(err.message || 'Could not load attendance history.', 'error');
    }
  },

  closeAttendanceHistoryModal() {
    const el = document.getElementById('modal-attendance-history');
    if (el) el.style.display = 'none';
  },

  renderQuickAccess(container) {
    if (!container) return;
    const role = state.user.role;
    const quickItems = {
      admin: [
        ['Academy overview', 'fa-chart-pie', 'overview'],
        ['Create user', 'fa-user-plus', null, `window.ui.openModal('modal-add-user')`],
        ['Students', 'fa-user-graduate', 'student_profiles'],
        ['Staff', 'fa-users', 'users'],
        ['Attendance', 'fa-calendar-check', 'attendance'],
        ['Fees', 'fa-receipt', 'fees'],
        ['Archived', 'fa-box-archive', 'archive'],
        ['Payroll', 'fa-wallet', 'salaries']
      ],
      head_coach: [
        ['Supervise', 'fa-people-group', 'supervision'],
        ['Students', 'fa-user-graduate', 'student_profiles_hc'],
        ['Training', 'fa-medal', 'student_grid'],
        ['Attendance', 'fa-calendar-check', 'student_attendance_list'],
        ['Coach attendance', 'fa-user-check', 'coach_attendance_list'],
        ['Fees', 'fa-receipt', 'fees_list']
      ],
      coach: [
        ['Training', 'fa-medal', 'workspace'],
        ['Students', 'fa-user-graduate', 'student_profiles_coach'],
        ['Attendance', 'fa-calendar-check', 'attendance_list']
      ],
      student: [
        ['My sport', 'fa-medal', 'sports'],
        ['Attendance', 'fa-calendar-check', 'attendance'],
        ['My fees', 'fa-receipt', 'fees'],
        ['My profile', 'fa-user', 'profile']
      ]
    }[role] || [];

    container.innerHTML = quickItems.map(([label, icon, destination, action]) => `
      <button type="button" class="app-quick-item" onclick="${action || `window.router.openQuickDestination('${destination}')`}">
        <span><i class="fa-solid ${icon}"></i></span><strong>${label}</strong>
      </button>
    `).join('');
  },

  openQuickDestination(destination) {
    if (destination === 'sports' || destination === 'profile' || destination === 'attendance' || destination === 'fees') {
      return this.navigateApp(destination);
    }
    this.navigateApp('feature', destination);
  },

  async renderAppSports(content) {
    if (!content) return;
    content.className = 'app-sports-page';
    const role = state.user.role;
    let names = state.academyInfo?.sportsAvailable;
    if (!Array.isArray(names) || names.length === 0) names = ACADEMY_SPORTS.map((sport) => sport.name);
    if (role === 'student') names = names.filter((name) => name.toLowerCase() === (state.user.sport || '').toLowerCase());
    let studentsBySport = {};
    if (role === 'admin' || role === 'head_coach') {
      try {
        const response = await api.get('/api/management/meta');
        (response.data?.sports || []).forEach((s) => {
          studentsBySport[s.name] = s.total;
        });
      } catch (error) {
        content.innerHTML = `<p class="app-inline-error">Sports could not be loaded: ${error.message}</p>`;
        return;
      }
    }
    const art = ['fa-person-skating', 'fa-bullseye', 'fa-futbol', 'fa-spa', 'fa-dumbbell', 'fa-wand-magic-sparkles', 'fa-volleyball'];
    content.innerHTML = `
      <header class="app-page-heading"><span>DISCOVER</span><h1>Sports</h1><p>Choose a discipline to continue your training.</p></header>
      <div class="app-sports-grid">
        ${names.map((name, index) => {
          const match = ACADEMY_SPORTS.find((sport) => sport.name.toLowerCase() === name.toLowerCase());
          const icon = match?.icon || art[index % art.length];
          const count = Object.entries(studentsBySport).find(([sportName]) =>
            sportName.toLowerCase() === name.toLowerCase()
          )?.[1];
          return `
            <button type="button" class="app-sport-card" onclick="window.router.openSport('${name.replace(/'/g, "\\'")}')">
              <span class="app-sport-art"><i class="fa-solid ${icon}"></i></span>
              <span class="app-sport-name">${name}</span>
              <span class="app-sport-meta">${count === undefined ? (role === 'student' ? 'Your discipline' : 'Explore training') : `${count} ${count === 1 ? 'student' : 'students'}`}</span>
              <span class="app-sport-arrow"><i class="fa-solid fa-arrow-right"></i></span>
            </button>
          `;
        }).join('')}
      </div>
    `;
  },

  openSport(name) {
    state.selectedSportFilter = name;
    if (state.user.role === 'admin') {
      state.currentTab = 'student_profiles';
      return this.navigateApp('feature', 'student_profiles');
    }
    if (state.user.role === 'head_coach') {
      state.headCoachTab = 'student_grid';
      return this.navigateApp('feature', 'student_grid');
    }
    if (state.user.role === 'coach') {
      state.coachTab = 'workspace';
      return this.navigateApp('feature', 'workspace');
    }
    return this.navigateApp('sport-details');
  },

  async renderStudentSportDetails(content) {
    content.className = 'app-student-sport-details';
    try {
      const response = state.studentDashboardData || await api.get('/api/student/me');
      state.studentDashboardData = response;
      const profile = response.profile || {};
      const schedules = (state.academyInfo?.weeklySchedule || []).filter((item) =>
        !profile.sport || item.sport === profile.sport || item.sport.includes(profile.sport)
      );
      const sport = ACADEMY_SPORTS.find((item) => item.name.toLowerCase() === (profile.sport || '').toLowerCase());
      content.innerHTML = `
        <header class="app-page-heading"><span>MY DISCIPLINE</span><h1>${profile.sport || state.user.sport || 'Sports'}</h1><p>Your training information</p></header>
        <section class="app-sport-detail-card">
          <div class="app-sport-art"><i class="fa-solid ${sport?.icon || 'fa-medal'}"></i></div>
          <strong>${profile.sport || state.user.sport || 'Sports'}</strong>
          <span>Enrolled athlete</span>
        </section>
        <section class="app-profile-group">
          <h3>Assigned coach</h3>
          <div class="app-profile-row"><span class="app-profile-row-icon"><i class="fa-solid fa-whistle"></i></span><div><strong>${profile.assignedCoach?.name || 'Academy Coach'}</strong><small>${profile.assignedCoach?.phone || 'Contact details unavailable'}</small></div></div>
        </section>
        <section class="app-profile-group">
          <h3>Training schedule</h3>
          ${schedules.length ? schedules.map((item) => `<div class="app-profile-row"><span class="app-profile-row-icon"><i class="fa-solid fa-clock"></i></span><div><strong>${item.day} · ${item.time}</strong><small>${item.sport} · Coach ${item.coach}</small></div></div>`).join('') : '<p class="app-empty-state">No timetable is available for this discipline.</p>'}
        </section>
      `;
    } catch (error) {
      content.innerHTML = `<p class="app-inline-error">Your sports information could not be loaded: ${error.message}</p>`;
    }
  },

  async renderAppProfile(content) {
    const user = state.user;
    let ownScheduleHtml = '';
    if (user?.role === 'student') {
      const sch = await loadTrainingSchedules();
      const mine = scheduleForGroup(sch.groups, deriveGroupClient(user));
      if (mine) {
        ownScheduleHtml = `<section class="app-profile-group"><h3>My training schedule</h3>
          <div class="app-profile-row"><span class="app-profile-row-icon"><i class="fa-solid fa-calendar-days"></i></span><div><strong>${mgmtEsc(mine.label)}</strong><small>${mgmtEsc(mine.daysLabel || '')}${mine.timeLabel ? ' \u00b7 ' + mgmtEsc(mine.timeLabel) : ''}</small></div></div>
        </section>`;
      }
    }
    const roleLabels = { admin: 'Administrator', head_coach: 'Head Coach', coach: 'Coach', student: 'Student' };
    content.className = 'app-profile-page';
    const permittedLinks = {
      admin: [
        ['User management', 'fa-users-gear', 'users'],
        ['Academy settings', 'fa-sliders', 'cms']
      ],
      head_coach: [['Coach supervision', 'fa-people-group', 'supervision']],
      coach: [['Assigned students', 'fa-user-graduate', 'student_profiles_coach']],
      student: [
        ['My sport', 'fa-medal', 'sports'],
        ['Attendance', 'fa-calendar-check', 'attendance'],
        ['My fees', 'fa-receipt', 'fees'],
        ['Profile', 'fa-user', 'profile']
      ]
    }[user.role] || [];
    content.innerHTML = `
      <header class="app-page-heading"><span>ACCOUNT</span><h1>Profile</h1></header>
      <section class="app-profile-card">
        <div class="app-profile-avatar">${(user.name || 'A').charAt(0).toUpperCase()}</div>
        <h2>${user.name}</h2><p>${roleLabels[user.role] || user.role}</p>
      </section>
      <section class="app-profile-group">
        <h3>Personal details</h3>
        <div class="app-profile-row"><span class="app-profile-row-icon"><i class="fa-solid fa-id-card"></i></span><div><strong>Username</strong><small>${user.username || '—'}</small></div></div>
        <div class="app-profile-row"><span class="app-profile-row-icon"><i class="fa-solid fa-phone"></i></span><div><strong>Phone</strong><small>${user.phone || 'Not provided'}</small></div></div>
        <div class="app-profile-row"><span class="app-profile-row-icon"><i class="fa-solid fa-medal"></i></span><div><strong>Sport</strong><small>${user.sport || 'All sports'}</small></div></div>
        ${user.role === 'student' ? `<button class="app-profile-row app-profile-action" onclick="window.openStudentProfileModal('${user._id || user.id}')"><span class="app-profile-row-icon"><i class="fa-solid fa-address-card"></i></span><div><strong>Full personal profile</strong><small>View your academy record</small></div><i class="fa-solid fa-chevron-right"></i></button>` : ''}
      </section>
      ${permittedLinks.length ? `<section class="app-profile-group"><h3>Management</h3>${permittedLinks.map(([label, icon, feature]) => `<button class="app-profile-row app-profile-action" onclick="window.router.navigateApp('feature','${feature}')"><span class="app-profile-row-icon"><i class="fa-solid ${icon}"></i></span><div><strong>${label}</strong><small>Open existing tools</small></div><i class="fa-solid fa-chevron-right"></i></button>`).join('')}</section>` : ''}
      ${ownScheduleHtml}
      <section class="app-profile-group">
        <h3>Account & security</h3>
        <div class="app-profile-row"><span class="app-profile-row-icon"><i class="fa-solid fa-shield-halved"></i></span><div><strong>Secure session</strong><small>Signed in to your academy account</small></div></div>
      </section>
      <button type="button" class="app-logout-button" onclick="window.auth.logout()"><i class="fa-solid fa-arrow-right-from-bracket"></i> Log out</button>
    `;
  },

  async renderStudentSummary(content, section) {
    content.className = 'app-student-summary';
    try {
      const response = state.studentDashboardData || await api.get('/api/student/me');
      state.studentDashboardData = response;
      const attendance = response.attendanceStats || {};
      const recent = response.recentAttendance || [];
      const fees = response.fees || {};
      const kitFees = response.kitFees || {};
      if (section === 'attendance') {
        content.innerHTML = `
          <header class="app-page-heading"><span>MY ACTIVITY</span><h1>Attendance</h1><p>${attendance.attendanceRate ?? 0}% attendance rate</p></header>
          <div class="app-summary-grid">
            ${[['Total sessions', attendance.totalSessions], ['Present', attendance.presentCount], ['Leave / Late', (attendance.leaveCount ?? 0) + (attendance.lateCount ?? 0)]].map(([label, value]) => `<div class="app-summary-card"><strong>${value ?? 0}</strong><span>${label}</span></div>`).join('')}
          </div>
          <section class="app-profile-group"><h3>Recent sessions</h3>${recent.length ? recent.map((record) => `<div class="app-profile-row"><span class="app-profile-row-icon"><i class="fa-solid fa-calendar-check"></i></span><div><strong>${mgmtEsc(formatDisplayDate(record.date))}</strong><small>${mgmtEsc(record.sport || response.profile?.sport || '')}</small></div><span class="app-status-pill ${record.status === 'Present' ? 'is-present' : (record.status === 'Leave' || record.status === 'Late') ? 'is-late' : 'is-absent'}">${mgmtEsc(record.status)}</span></div>`).join('') : '<p class="app-empty-state">No attendance sessions recorded yet.</p>'}</section>
        `;
      } else {
        content.innerHTML = `
          <header class="app-page-heading"><span>MY ACCOUNT</span><h1>Fees</h1></header>
          <section class="app-fee-card"><span>Tuition fee due</span><strong>₹${(fees.due || 0).toLocaleString('en-IN')}</strong><small>Paid ₹${(fees.paid || 0).toLocaleString('en-IN')} of ₹${(fees.total || 0).toLocaleString('en-IN')}</small></section>
          <section class="app-fee-card app-fee-card-secondary"><span>Sports kit due</span><strong>₹${(kitFees.due || 0).toLocaleString('en-IN')}</strong><small>Paid ₹${(kitFees.paid || 0).toLocaleString('en-IN')} of ₹${(kitFees.total || 0).toLocaleString('en-IN')}</small></section>
          <p class="app-note">For payment assistance, please contact the academy office.</p>
        `;
      }
    } catch (error) {
      content.innerHTML = `<p class="app-inline-error">Your ${section} details could not be loaded: ${error.message}</p>`;
    }
  },

  renderAppTools(content) {
    const role = state.user.role;
    const tools = {
      admin: [
        ['Academy overview', 'fa-chart-pie', 'overview'],
        ['Create user', 'fa-user-plus', null, `window.ui.openModal('modal-add-user')`],
        ['Students', 'fa-user-graduate', 'student_profiles'],
        ['User management', 'fa-users-gear', 'users'],
        ['Attendance', 'fa-calendar-check', 'attendance'],
        ['Fees', 'fa-receipt', 'fees'],
        ['Archived students', 'fa-box-archive', 'archive'],
        ['Coach payroll', 'fa-wallet', 'salaries'],
        ['Training schedules', 'fa-calendar-days', 'schedules'],
        ['Academy settings', 'fa-sliders', 'cms']
      ],
      head_coach: [
        ['Enroll student', 'fa-user-plus', null, 'window.openAddStudentModal()'],
        ['Coach supervision', 'fa-people-group', 'supervision'],
        ['Coach attendance', 'fa-user-check', 'coach_attendance_list'],
        ['Student training', 'fa-medal', 'student_grid'],
        ['Students', 'fa-user-graduate', 'student_profiles_hc'],
        ['Student attendance', 'fa-calendar-check', 'student_attendance_list'],
        ['Fees', 'fa-receipt', 'fees_list']
      ],
      coach: [
        ['Training workspace', 'fa-medal', 'workspace'],
        ['Students', 'fa-user-graduate', 'student_profiles_coach'],
        ['Attendance', 'fa-calendar-check', 'attendance_list']
      ],
      student: []
    }[role] || [];
    content.className = 'app-tools-page';
    content.innerHTML = `
      <header class="app-page-heading"><span>YOUR WORKSPACE</span><h1>All tools</h1></header>
      <div class="app-tools-list">${tools.map(([label, icon, feature, action]) => `
        <button class="app-tool-row" onclick="${action || `window.router.openQuickDestination('${feature}')`}">
          <span><i class="fa-solid ${icon}"></i></span><strong>${label}</strong><i class="fa-solid fa-chevron-right"></i>
        </button>
      `).join('')}</div>
    `;
  },

  // -----------------------------------------------------------
  // 4.1 PUBLIC LANDING PAGE
  // -----------------------------------------------------------
  renderPublicLanding() {
    const info = state.academyInfo || {
      startedYear: '',
      aboutText: '',
      sportsAvailable: ACADEMY_SPORTS.map((s) => s.name),
      achievements: [],
      weeklySchedule: [],
      events: [],
      gallery: []
    };

    const schedules = Array.isArray(info.weeklySchedule) ? info.weeklySchedule : [];
    const filteredSchedule = state.scheduleDayFilter === 'All'
      ? schedules
      : schedules.filter((session) => session.day === state.scheduleDayFilter);
    const achievements = Array.isArray(info.achievements) ? info.achievements : [];
    const events = Array.isArray(info.events) ? info.events : [];
    const gallery = Array.isArray(info.gallery) ? info.gallery : [];
    const sports = Array.isArray(info.sportsAvailable) && info.sportsAvailable.length
      ? info.sportsAvailable
      : ACADEMY_SPORTS.map((sport) => sport.name);
    const sportPhotos = {
      'Roller Skating': '/images/sports/roller-skating.jpg',
      Archery: '/images/sports/archery.jpg',
      Football: '/images/sports/football.jpg',
      Yoga: '/images/sports/yoga.jpg',
      'Physical Fitness': '/images/sports/physical-fitness.jpg',
      Silambam: '/images/sports/silambam.jpg'
    };
    const sportCards = ACADEMY_SPORTS
      .filter((sport) => sports.includes(sport.name))
      .map((sport) => ({ ...sport, image: sportPhotos[sport.name] }));
    const days = ['All', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
    const getSportIcon = (sportName) => {
      const name = (sportName || '').toLowerCase();
      const match = ACADEMY_SPORTS.find((sport) =>
        name === sport.name.toLowerCase() ||
        name.includes(sport.name.toLowerCase()) ||
        sport.name.toLowerCase().includes(name)
      );
      return match ? match.icon : 'fa-trophy';
    };
    const activeStudents = info.activeStudentCount == null || !Number.isFinite(Number(info.activeStudentCount))
      ? '—'
      : Number(info.activeStudentCount).toLocaleString('en-IN');
    const weekdayOrder = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    const now = new Date();
    const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const nextSchedule = [...schedules].sort((a, b) => {
      const rank = (session) => {
        const sessionDay = weekdayOrder.indexOf(session.day);
        const timeMatch = String(session.time).match(/(\d{1,2}):(\d{2})\s*(AM|PM)/i);
        if (sessionDay < 0 || !timeMatch) return Number.POSITIVE_INFINITY;
        const hour = Number(timeMatch[1]) % 12 + (timeMatch[3].toUpperCase() === 'PM' ? 12 : 0);
        const minute = hour * 60 + Number(timeMatch[2]);
        let dayOffset = (sessionDay - now.getDay() + 7) % 7;
        if (dayOffset === 0 && minute <= now.getHours() * 60 + now.getMinutes()) dayOffset = 7;
        return dayOffset * 1440 + minute;
      };
      return rank(a) - rank(b);
    });
    const visibleSchedule = state.publicScheduleExpanded ? filteredSchedule : nextSchedule.slice(0, 3);
    const sortedAchievements = [...achievements].sort((a, b) => Number(b.year) - Number(a.year));
    const visibleAchievements = state.publicAchievementsExpanded ? sortedAchievements : sortedAchievements.slice(0, 2);
    const orderedEvents = [...events].sort((a, b) => String(a.date).localeCompare(String(b.date)));
    const featuredEvent = orderedEvents.find((event) => String(event.date) >= today) || orderedEvents[0];
    const visibleEvents = state.publicEventsExpanded ? orderedEvents : featuredEvent ? [featuredEvent] : [];
    const formatEventDate = (dateValue) => {
      const date = new Date(`${dateValue}T00:00:00`);
      return Number.isNaN(date.getTime())
        ? dateValue
        : date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
    };
    const heroImage = '/images/sports/hero.jpg';
    const eventPhoto = gallery[1] || '/images/sports/football.jpg';
    const galleryPhoto = gallery[0] || '/images/sports/hero.jpg';

    return `
      <div class="public-home">
        <div id="public-home-view">
          <div class="public-home-card">
            <section id="home" class="public-hero">
            <div id="about" class="public-hero-copy">
              <span class="public-eyebrow"><i class="fa-solid fa-award" aria-hidden="true"></i> Excellence in Sports</span>
              <h1>Train. Play. Achieve.</h1>
              <p>Skating · Archery · Football · Yoga · Fitness · Silambam</p>
              <a class="public-button public-button-primary" href="#disciplines">Explore Sports <i class="fa-solid fa-arrow-right" aria-hidden="true"></i></a>
            </div>
            <figure class="public-hero-art">
              <img src="${heroImage}" alt="Young athlete practising roller skating" onerror="this.onerror=null;this.src='/images/sports/hero.jpg'" />
              <span class="public-hero-stamp"><i class="fa-solid fa-bolt" aria-hidden="true"></i> Play · Learn · Grow</span>
            </figure>
          </section>

          <section class="public-stats" aria-label="Academy statistics">
            <article class="public-stat-card">
              <span class="public-stat-icon"><i class="fa-solid fa-users" aria-hidden="true"></i></span>
              <strong>${activeStudents}</strong><span>Active Students</span>
            </article>
            <article class="public-stat-card">
              <span class="public-stat-icon"><i class="fa-solid fa-trophy" aria-hidden="true"></i></span>
              <strong>${achievements.length.toLocaleString('en-IN')}</strong><span>Achievements</span>
            </article>
            <article class="public-stat-card">
              <span class="public-stat-icon"><i class="fa-solid fa-calendar-check" aria-hidden="true"></i></span>
              <strong>${info.startedYear || '—'}</strong><span>Since</span>
            </article>
          </section>

          <section id="disciplines" class="public-section">
            <div class="public-section-heading"><h2>Our Sports</h2></div>
            <div class="public-sport-photo-grid">
              ${sportCards.map((sport) => `
                <a class="public-sport-photo-card" href="#schedule">
                  <img src="${sport.image}" alt="${sport.name} training" loading="eager" onerror="this.onerror=null;this.src='/images/sports/hero.jpg'" />
                  <span>${sport.name}</span>
                </a>
              `).join('')}
            </div>
          </section>

          <section class="public-quick-access" aria-label="Quick access">
            <div class="public-section-heading"><h2>Quick Access</h2></div>
            <div class="public-quick-grid">
              <a class="public-quick-card" href="#schedule">
                <span class="public-quick-icon"><i class="fa-regular fa-calendar-days" aria-hidden="true"></i></span>
                <span><strong>Training Schedule</strong><small>${schedules.length} sessions</small></span>
                <i class="fa-solid fa-arrow-right public-quick-arrow" aria-hidden="true"></i>
              </a>
              <a class="public-quick-card" href="#achievements">
                <span class="public-quick-icon"><i class="fa-solid fa-trophy" aria-hidden="true"></i></span>
                <span><strong>Achievements</strong><small>${achievements.length} records</small></span>
                <i class="fa-solid fa-arrow-right public-quick-arrow" aria-hidden="true"></i>
              </a>
              <a class="public-quick-card" href="#events">
                <img src="${eventPhoto}" alt="" onerror="this.onerror=null;this.src='/images/sports/football.jpg'" />
                <span><strong>Upcoming Events</strong><small>${featuredEvent ? formatEventDate(featuredEvent.date) : 'View events'}</small></span>
                <i class="fa-solid fa-arrow-right public-quick-arrow" aria-hidden="true"></i>
              </a>
              <a class="public-quick-card" href="#gallery">
                <img src="${galleryPhoto}" alt="" onerror="this.onerror=null;this.src='/images/sports/hero.jpg'" />
                <span><strong>Photo Gallery</strong><small>${gallery.length} photos</small></span>
                <i class="fa-solid fa-arrow-right public-quick-arrow" aria-hidden="true"></i>
              </a>
            </div>
          </section>
          </div>
        </div>

        <div id="public-detail-view" class="public-detail-view" hidden>
          <div class="public-home-card public-details-card">
            <div class="public-home-details">
            <section id="schedule" class="public-detail-section" data-public-page="schedule">
              <a class="public-back-link" href="#home"><i class="fa-solid fa-arrow-left" aria-hidden="true"></i> Home</a>
              <div class="public-section-heading">
                <h2>Training Schedule</h2>
                ${schedules.length > 3 ? `
                  <button type="button" class="public-text-link" aria-expanded="${state.publicScheduleExpanded}" onclick="window.router.togglePublicSchedule()">
                    ${state.publicScheduleExpanded ? 'Show Less' : 'View Full Schedule'}
                  </button>
                ` : ''}
              </div>
              ${state.publicScheduleExpanded ? `<div class="public-day-filters" aria-label="Filter schedule by day">
                ${days.map((day) => `
                  <button type="button" aria-pressed="${state.scheduleDayFilter === day}" onclick="window.router.filterSchedule('${day}')" class="${state.scheduleDayFilter === day ? 'is-selected' : ''}">
                    ${day === 'All' ? 'All days' : day}
                  </button>
                `).join('')}
              </div>` : ''}
              <div class="public-schedule-grid">
                ${visibleSchedule.length === 0 ? `
                  <p class="public-empty-state">No training sessions scheduled for ${state.scheduleDayFilter}.</p>
                ` : visibleSchedule.map((session) => `
                  <article class="public-schedule-card">
                    <span class="public-schedule-icon"><i class="fa-solid ${getSportIcon(session.sport)}" aria-hidden="true"></i></span>
                    <span class="public-schedule-copy">
                      <span class="public-schedule-day">${session.day}</span>
                      <strong>${session.sport}</strong>
                      <small><i class="fa-regular fa-clock" aria-hidden="true"></i> ${session.time}</small>
                    </span>
                  </article>
                `).join('')}
              </div>
            </section>

            <section id="achievements" class="public-detail-section" data-public-page="achievements">
              <a class="public-back-link" href="#home"><i class="fa-solid fa-arrow-left" aria-hidden="true"></i> Home</a>
              <div class="public-section-heading">
                <h2>Achievements</h2>
                ${achievements.length > 2 ? `
                  <button type="button" class="public-text-link" aria-expanded="${state.publicAchievementsExpanded}" onclick="window.router.togglePublicAchievements()">
                    ${state.publicAchievementsExpanded ? 'Show Less' : 'View All'}
                  </button>
                ` : ''}
              </div>
              <div class="public-achievement-grid">
                ${visibleAchievements.length ? visibleAchievements.map((achievement) => `
                  <article class="public-achievement-card">
                    <span class="public-achievement-icon"><i class="fa-solid fa-trophy" aria-hidden="true"></i></span>
                    <span class="public-achievement-year">${achievement.year}</span>
                    <h3>${achievement.title}</h3>
                  </article>
                `).join('') : '<p class="public-empty-state">No achievements available.</p>'}
              </div>
            </section>

            <section id="events" class="public-detail-section public-events" data-public-page="events">
              <a class="public-back-link" href="#home"><i class="fa-solid fa-arrow-left" aria-hidden="true"></i> Home</a>
              <div class="public-section-heading">
                <h2>Upcoming Events</h2>
                ${events.length > 1 ? `
                  <button type="button" class="public-text-link" aria-expanded="${state.publicEventsExpanded}" onclick="window.router.togglePublicEvents()">
                    ${state.publicEventsExpanded ? 'Show Less' : 'View All'}
                  </button>
                ` : ''}
              </div>
              ${visibleEvents.length ? `
                <div class="public-event-list">
                  ${visibleEvents.map((event) => `
                    <article class="public-event-row">
                      <span>${formatEventDate(event.date)}</span><strong>${event.name}</strong><small>${event.location}</small>
                      <a href="#contact" aria-label="Ask about ${event.name}"><i class="fa-solid fa-arrow-right" aria-hidden="true"></i></a>
                    </article>
                  `).join('')}
                </div>
              ` : '<p class="public-empty-state">No events scheduled.</p>'}
            </section>

            <section id="gallery" class="public-detail-section" data-public-page="gallery">
              <a class="public-back-link" href="#home"><i class="fa-solid fa-arrow-left" aria-hidden="true"></i> Home</a>
              <div class="public-section-heading">
                <h2>Photo Gallery</h2>
                ${gallery.length > 4 ? `
                  <button type="button" class="public-text-link" aria-expanded="${state.publicGalleryExpanded}" onclick="window.router.togglePublicGallery()">
                    ${state.publicGalleryExpanded ? 'Show Less' : 'View Gallery'}
                  </button>
                ` : ''}
              </div>
              ${gallery.length ? `
                <div class="public-gallery-grid ${state.publicGalleryExpanded ? 'is-expanded' : 'is-preview'}">
                  ${gallery.map((image, index) => `
                    <figure class="public-gallery-item">
                      <img src="${image}" alt="Vendhan Sports Academy photo ${index + 1}" loading="lazy" onerror="this.onerror=null;this.src='/images/sports/hero.jpg'" />
                    </figure>
                  `).join('')}
                </div>
              ` : '<p class="public-empty-state">Academy photographs will appear here.</p>'}
            </section>
            </div>
          </div>
        </div>
      </div>
    `;
  },

  filterSchedule(day) {
    state.scheduleDayFilter = day;
    this.render();
  },

  togglePublicSchedule() {
    state.publicScheduleExpanded = !state.publicScheduleExpanded;
    if (!state.publicScheduleExpanded) state.scheduleDayFilter = 'All';
    this.render();
  },

  togglePublicAchievements() {
    state.publicAchievementsExpanded = !state.publicAchievementsExpanded;
    this.render();
  },

  togglePublicEvents() {
    state.publicEventsExpanded = !state.publicEventsExpanded;
    this.render();
  },

  togglePublicGallery() {
    state.publicGalleryExpanded = !state.publicGalleryExpanded;
    this.render();
  },

  // -----------------------------------------------------------
  // 4.2 REGULAR COACH DASHBOARD: 3 TABS (WORKFLOW, ATTENDANCE LIST, FEES LIST)
  // -----------------------------------------------------------
  async renderCoachView(root) {
    root.innerHTML = `
      <div class="space-y-8">
        
        <!-- Header -->
        <div class="p-6 sm:p-7 rounded-2xl bg-white border border-slate-200 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div class="flex items-center gap-2 text-xs font-bold text-brand-600 uppercase tracking-wider mb-1">
              <i class="fa-solid fa-person-running"></i> Coach Training Portal
            </div>
            <h1 class="text-2xl sm:text-3xl font-black text-slate-900 font-display">Sports Coaching, Attendance & Fees</h1>
        
          </div>
          <div class="text-xs bg-slate-50 px-4 py-2.5 rounded-xl border border-slate-200 text-slate-700">
            Coach: <span class="font-bold text-slate-900">${state.user.name}</span>
          </div>
        </div>

        <!-- Coach Navigation Sub-tabs -->
        <div class="flex overflow-x-auto gap-2 p-1.5 rounded-2xl bg-white border border-slate-200 shadow-xs">
          <button onclick="window.coach.switchTab('workspace')" class="px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-2 whitespace-nowrap transition cursor-pointer ${
            state.coachTab === 'workspace' ? 'bg-brand-600 text-white shadow-xs' : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
          }">
            <i class="fa-solid fa-table-cells-large"></i> Grid
          </button>
          <button onclick="window.coach.switchTab('student_profiles_coach')" class="px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-2 whitespace-nowrap transition cursor-pointer ${
            state.coachTab === 'student_profiles_coach' ? 'bg-brand-600 text-white shadow-xs' : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
          }">
            <i class="fa-solid fa-id-card"></i> Students
          </button>
          <button onclick="window.coach.switchTab('attendance_list')" class="px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-2 whitespace-nowrap transition cursor-pointer ${
            state.coachTab === 'attendance_list' ? 'bg-brand-600 text-white shadow-xs' : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
          }">
            <i class="fa-solid fa-clipboard-list"></i> Attendance
          </button>
          <button onclick="window.coach.switchTab('fees_list')" class="px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-2 whitespace-nowrap transition cursor-pointer ${
            state.coachTab === 'fees_list' ? 'bg-brand-600 text-white shadow-xs' : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
          }">
            <i class="fa-solid fa-receipt"></i> Fees
          </button>
        </div>

        <!-- Tab Container -->
        <div id="coach-tab-container">
          <div class="p-8 text-center text-slate-400"><i class="fa-solid fa-spinner fa-spin text-xl"></i> Loading...</div>
        </div>

      </div>
    `;

    await coach.loadCoachTabContent();
  },

  // -----------------------------------------------------------
  // 4.3 HEAD COACH DASHBOARD: 4 TABS (SUPERVISION, COACH ATTENDANCE LIST, STUDENT ATTENDANCE LIST, FEES LIST)
  // -----------------------------------------------------------
  async renderHeadCoachView(root) {
    root.innerHTML = `
      <div class="space-y-8">
        
        <!-- Header -->
        <div class="p-6 sm:p-7 rounded-2xl bg-white border border-slate-200 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div class="flex items-center gap-2 text-xs font-bold text-blue-600 uppercase tracking-wider mb-1">
              <i class="fa-solid fa-whistle"></i> Head Coach Command
            </div>
            <h1 class="text-2xl sm:text-3xl font-black text-slate-900 font-display">Coaching Oversight, Attendance & Fees</h1>
        
          </div>
          <div class="flex flex-wrap items-center gap-3">
            <button onclick="openAddStudentModal()" class="px-5 py-2.5 rounded-xl bg-sportsGreen-600 hover:bg-sportsGreen-700 text-white font-bold text-xs shadow-md shadow-green-600/20 flex items-center gap-2 transition cursor-pointer">
              <i class="fa-solid fa-user-plus"></i> + Enroll
            </button>
            <button onclick="window.ui.openModal('modal-add-user')" class="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs shadow-md shadow-indigo-600/20 flex items-center gap-2 transition cursor-pointer"><i class="fa-solid fa-user-tie"></i> + Coach</button>
            <div class="text-xs text-slate-700 bg-slate-50 px-4 py-2.5 rounded-xl border border-slate-200 font-medium">
              Head of Coaching: <span class="font-bold text-slate-900">${state.user.name}</span>
            </div>
          </div>
        </div>

        <!-- Head Coach Sub-Tabs (Exclusive Coach Oversight + Extended Student Powers) -->
        <div class="flex overflow-x-auto gap-2 p-1.5 rounded-2xl bg-white border border-slate-200 shadow-xs">
          <button onclick="window.headCoach.switchTab('supervision')" class="px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-2 whitespace-nowrap transition cursor-pointer ${
            state.headCoachTab === 'supervision' ? 'bg-brand-600 text-white shadow-xs' : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
          }">
            <i class="fa-solid fa-network-wired"></i> Supervise
          </button>
          <button onclick="window.headCoach.switchTab('coach_attendance_list')" class="px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-2 whitespace-nowrap transition cursor-pointer ${
            state.headCoachTab === 'coach_attendance_list' ? 'bg-brand-600 text-white shadow-xs' : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
          }">
            <i class="fa-solid fa-user-check"></i> Attendance
          </button>
          <button onclick="window.headCoach.switchTab('student_grid')" class="px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-2 whitespace-nowrap transition cursor-pointer ${
            state.headCoachTab === 'student_grid' ? 'bg-brand-600 text-white shadow-xs' : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
          }">
            <i class="fa-solid fa-table-cells-large"></i> Student Training (6 Sports)
          </button>
          <button onclick="window.headCoach.switchTab('student_profiles_hc')" class="px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-2 whitespace-nowrap transition cursor-pointer ${
            state.headCoachTab === 'student_profiles_hc' ? 'bg-brand-600 text-white shadow-xs' : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
          }">
            <i class="fa-solid fa-id-card"></i> Students
          </button>
          <button onclick="window.headCoach.switchTab('student_attendance_list')" class="px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-2 whitespace-nowrap transition cursor-pointer ${
            state.headCoachTab === 'student_attendance_list' ? 'bg-brand-600 text-white shadow-xs' : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
          }">
            <i class="fa-solid fa-clipboard-user"></i> Attendance
          </button>
          <button onclick="window.headCoach.switchTab('fees_list')" class="px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-2 whitespace-nowrap transition cursor-pointer ${
            state.headCoachTab === 'fees_list' ? 'bg-brand-600 text-white shadow-xs' : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
          }">
            <i class="fa-solid fa-receipt"></i> Fees
          </button>
        </div>

        <!-- Head Coach Tab Container -->
        <div id="headcoach-tab-container">
          <div class="p-8 text-center text-slate-400"><i class="fa-solid fa-spinner fa-spin text-xl"></i> Loading...</div>
        </div>

      </div>
    `;

    await headCoach.loadHeadCoachTabContent();
  },

  // -----------------------------------------------------------
  // 4.4 ADMIN DASHBOARD (ADMIN-ONLY LOGO UPLOAD & LISTS)
  // -----------------------------------------------------------
  async renderAdminView(root) {
    root.innerHTML = `
      <div class="space-y-8">
        <!-- Admin Header with Admin-Only Logo Upload Button -->
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-6 sm:p-7 rounded-2xl bg-white border border-slate-200 shadow-sm">
          <div>
            <div class="flex items-center gap-2 text-xs font-bold text-sportsRed-600 uppercase tracking-wider mb-1">
              <i class="fa-solid fa-shield-halved"></i> Superuser Administration
            </div>
            <h1 class="text-2xl sm:text-3xl font-black text-slate-900 font-display">Academy Command Center</h1>
        
          </div>
          <div class="flex flex-wrap items-center gap-3">
            <!-- Dedicated Admin-Only Logo Upload Button -->
            <label title="Upload Official Academy Logo (Admin Only)" class="cursor-pointer px-4 py-2.5 rounded-xl bg-brand-50 hover:bg-brand-100 text-brand-700 font-bold text-xs border border-brand-200 shadow-xs flex items-center gap-2 transition">
              <i class="fa-solid fa-cloud-arrow-up text-brand-600 text-sm"></i>
              <span>Logo</span>
              <input type="file" id="admin-logo-upload-input" accept="image/*" class="hidden" onchange="window.admin.handleAdminLogoUpload(event)" />
            </label>
            <button onclick="window.ui.openModal('modal-add-user')" class="px-5 py-2.5 rounded-xl bg-brand-600 hover:bg-brand-500 text-white font-bold text-xs shadow-md shadow-brand-600/30 flex items-center gap-2 transition">
              <i class="fa-solid fa-user-plus"></i> Access
            </button>
          </div>
        </div>

        <!-- Navigation Tabs -->
        <div class="flex overflow-x-auto gap-2 p-1.5 rounded-2xl bg-white border border-slate-200 shadow-xs">
          ${[
            { id: 'overview', icon: 'fa-chart-pie', label: 'Overview' },
            { id: 'users', icon: 'fa-users-gear', label: 'Users' },
            { id: 'student_profiles', icon: 'fa-id-card', label: 'Students' },
            { id: 'archive', icon: 'fa-box-archive', label: 'Archive' },
            { id: 'attendance', icon: 'fa-calendar-check', label: 'Attendance' },
            { id: 'fees', icon: 'fa-receipt', label: 'Fees' },
            { id: 'salaries', icon: 'fa-wallet', label: 'Payroll' },
            { id: 'cms', icon: 'fa-sliders', label: 'Settings' }
          ].map((tab) => `
            <button onclick="window.router.switchTab('${tab.id}')" class="px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-2 whitespace-nowrap transition cursor-pointer ${
              state.currentTab === tab.id
                ? 'bg-brand-600 text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
            }">
              <i class="fa-solid ${tab.icon}"></i><span class="hidden sm:inline ml-1">${tab.label}</span>
            </button>
          `).join('')}
        </div>

        <div id="admin-tab-content">
          <div class="py-12 text-center text-slate-400"><i class="fa-solid fa-spinner fa-spin text-2xl"></i> Loading data...</div>
        </div>
      </div>
    `;

    await this.loadAdminTabData();
  },

  async loadAdminTabData() {
    const container = document.getElementById('admin-tab-content');
    if (!container) return;

    try {
      if (state.currentTab === 'overview') {
        const usersRes = await api.get('/api/users');
        const users = usersRes.data || [];
        const students = users.filter((u) => u.role === 'student');
        const coaches = users.filter((u) => u.role === 'coach' || u.role === 'head_coach');

        const totalTuitionFees = students.reduce((acc, s) => acc + (s.fees?.total || 0), 0);
        const paidTuitionFees = students.reduce((acc, s) => acc + (s.fees?.paid || 0), 0);
        const dueTuitionFees = students.reduce((acc, s) => acc + (s.fees?.due || 0), 0);

        const totalKitFees = students.reduce((acc, s) => acc + (s.kitFees?.total || 0), 0);
        const paidKitFees = students.reduce((acc, s) => acc + (s.kitFees?.paid || 0), 0);
        const dueKitFees = students.reduce((acc, s) => acc + (s.kitFees?.due || 0), 0);

        container.innerHTML = `
          <div class="space-y-6">
            <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div class="p-5 rounded-2xl bg-white border border-slate-200 shadow-xs">
                <div class="flex items-center justify-between text-slate-500 text-xs mb-2">
                  <span class="font-semibold">Enrolled Trainees</span>
                  <i class="fa-solid fa-user-graduate text-purple-600 text-base"></i>
                </div>
                <div class="text-3xl font-black text-slate-900 font-display">${students.length}</div>
                <div class="text-[11px] text-slate-500 mt-1">Across 6 sports disciplines</div>
              </div>

              <div class="p-5 rounded-2xl bg-white border border-slate-200 shadow-xs">
                <div class="flex items-center justify-between text-slate-500 text-xs mb-2">
                  <span class="font-semibold">Coaching Staff</span>
                  <i class="fa-solid fa-whistle text-blue-600 text-base"></i>
                </div>
                <div class="text-3xl font-black text-slate-900 font-display">${coaches.length}</div>
                <div class="text-[11px] text-slate-500 mt-1">1 Head Coach + ${coaches.length - 1} Coaches</div>
              </div>

              <div class="p-5 rounded-2xl bg-white border border-slate-200 shadow-xs">
                <div class="flex items-center justify-between text-slate-500 text-xs mb-2">
                  <span class="font-semibold">Tuition Collected</span>
                  <i class="fa-solid fa-circle-check text-sportsGreen-600 text-base"></i>
                </div>
                <div class="text-3xl font-black text-sportsGreen-600 font-display">₹${paidTuitionFees.toLocaleString()}</div>
                <div class="text-[11px] text-slate-500 mt-1 font-semibold text-sportsRed-600">Pending Due: ₹${dueTuitionFees.toLocaleString()}</div>
              </div>

              <div class="p-5 rounded-2xl bg-white border border-slate-200 shadow-xs">
                <div class="flex items-center justify-between text-slate-500 text-xs mb-2">
                  <span class="font-semibold">Kit / Uniform Collected</span>
                  <i class="fa-solid fa-shirt text-brand-600 text-base"></i>
                </div>
                <div class="text-3xl font-black text-brand-600 font-display">₹${paidKitFees.toLocaleString()}</div>
                <div class="text-[11px] text-slate-500 mt-1 font-semibold text-amber-700">Kit Pending: ₹${dueKitFees.toLocaleString()}</div>
              </div>
            </div>

            <!-- Action shortcuts -->
            <div class="grid grid-cols-1 md:grid-cols-3 gap-5">
              <div onclick="window.router.switchTab('fees')" class="cursor-pointer p-6 rounded-2xl bg-white border border-slate-200 hover:border-brand-400 shadow-xs transition">
                <i class="fa-solid fa-receipt text-brand-600 text-2xl mb-3"></i>
                <h3 class="font-bold text-slate-900 text-base">Fees</h3>
        
              </div>
              <div onclick="window.router.switchTab('attendance')" class="cursor-pointer p-6 rounded-2xl bg-white border border-slate-200 hover:border-brand-400 shadow-xs transition">
                <i class="fa-solid fa-clipboard-user text-blue-600 text-2xl mb-3"></i>
                <h3 class="font-bold text-slate-900 text-base">Attendance List View</h3>
        
              </div>
              <div onclick="window.router.switchTab('cms')" class="cursor-pointer p-6 rounded-2xl bg-white border border-slate-200 hover:border-brand-400 shadow-xs transition">
                <i class="fa-solid fa-image text-amber-600 text-2xl mb-3"></i>
                <h3 class="font-bold text-slate-900 text-base">Settings</h3>
        
              </div>
            </div>
          </div>
        `;
      } else if (state.currentTab === 'users') {
        const res = await api.get('/api/users');
        state.usersList = res.data || [];
        this.renderAdminUsersTab(container);
      } else if (state.currentTab === 'student_profiles') {
        const res = await api.get('/api/users?role=student');
        const students = res.data || [];
        container.innerHTML = `
          <div class="space-y-4">
            <div class="flex items-center justify-between">
              <div>
                <h3 class="text-lg font-bold text-slate-900 font-display">Students</h3>
        
              </div>
              <span class="text-xs font-semibold text-slate-600">${students.length} Active Students</span>
            </div>
            <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              ${students.map((s) => `
                <div class="p-5 rounded-2xl bg-white border border-slate-200 shadow-xs hover:border-brand-300 transition">
                  <div class="flex items-start gap-3 mb-3">
                    <button onclick="window.openStudentProfileModal('${s._id || s.id}')" class="w-12 h-12 rounded-full bg-gradient-to-br from-brand-100 to-brand-200 flex items-center justify-center text-brand-700 border-2 border-white shadow-sm hover:scale-105 transition">
                      <i class="fa-solid fa-id-card text-lg"></i>
                    </button>
                    <div class="flex-1 min-w-0">
                      <h4 class="font-bold text-slate-900 truncate">${s.name}</h4>
                      <p class="text-xs text-slate-500 font-mono">ID: ${s.username}</p>
                      <p class="text-xs text-brand-700 font-semibold">${s.sport || 'General'} ${s.sportLevel ? '(' + s.sportLevel + ')' : ''}</p>
                    </div>
                  </div>
                  <div class="space-y-2 text-xs">
                    <div class="p-2 rounded-lg bg-slate-50 border border-slate-200">
                      <span class="text-slate-500">Enrollment:</span> <span class="font-semibold text-slate-900">${s.enrollmentDate ? new Date(s.enrollmentDate).toLocaleDateString('en-IN') : 'N/A'}</span>
                    </div>
                    <div class="p-2 rounded-lg bg-slate-50 border border-slate-200">
                      <span class="text-slate-500">Fees Due:</span> <span class="font-bold ${((s.fees?.due||0) + (s.kitFees?.due||0)) > 0 ? 'text-sportsRed-600' : 'text-sportsGreen-600'}">₹${((s.fees?.due||0) + (s.kitFees?.due||0)).toLocaleString('en-IN')}</span>
                    </div>
                    ${s.bio ? `<div class="p-2 rounded-lg bg-slate-50 border border-slate-200"><span class="text-slate-500 block mb-1">About:</span> <span class="text-slate-700 line-clamp-2">${s.bio}</span></div>` : ''}
                  </div>
                  <button onclick="window.openStudentProfileModal('${s._id || s.id}')" class="w-full mt-3 px-3 py-2 rounded-lg bg-brand-600 hover:bg-brand-500 text-white text-xs font-bold transition">
                    View
                  </button>
                </div>
              `).join('')}
            </div>
          </div>
        `;
      } else if (state.currentTab === 'archive') {
        await this.renderAdminArchiveTab(container);
      } else if (state.currentTab === 'attendance') {
        this.renderAdminAttendanceTab(container);
      } else if (state.currentTab === 'fees') {
        const res = await api.get('/api/users?role=student');
        this.renderAdminFeesTab(container, res.data || []);
      } else if (state.currentTab === 'salaries') {
        const res = await api.get('/api/users');
        const coaches = (res.data || []).filter((u) => u.role === 'coach' || u.role === 'head_coach');
        this.renderAdminSalariesTab(container, coaches);
      } else if (state.currentTab === 'cms') {
        this.renderAdminCmsTab(container);
      }
    } catch (err) {
      container.innerHTML = `<div class="p-6 rounded-2xl bg-red-50 border border-red-200 text-sportsRed-600 text-sm font-semibold">${err.message}</div>`;
    }
  },

  renderAdminUsersTab(container) {
    container.innerHTML = `
      <div class="space-y-4">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div class="text-sm text-slate-600 font-medium">Total Registered Users: <span class="font-bold text-slate-900">${state.usersList.length}</span></div>
          <div class="flex items-center gap-2">
            <select id="user-filter-role" onchange="window.admin.filterUsers(this.value)" class="px-3 py-1.5 rounded-xl bg-white border border-slate-300 text-xs text-slate-800 font-semibold focus:outline-none">
              <option value="all">All Roles</option>
              <option value="student">Students</option>
              <option value="coach">Regular Coaches</option>
              <option value="head_coach">Head Coaches</option>
              <option value="admin">Administrators</option>
            </select>
          </div>
        </div>

        <div class="rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-xs">
          <div class="overflow-x-auto">
            <table class="w-full text-left text-xs">
              <thead class="bg-slate-50 text-slate-700 border-b border-slate-200">
                <tr>
                  <th class="py-3.5 px-4 font-bold uppercase">Username (ID)</th>
                  <th class="py-3.5 px-4 font-bold uppercase">Full Name</th>
                  <th class="py-3.5 px-4 font-bold uppercase">Role</th>
                  <th class="py-3.5 px-4 font-bold uppercase">Sport / Discipline</th>
                  <th class="py-3.5 px-4 font-bold uppercase">Phone</th>
                  <th class="py-3.5 px-4 font-bold uppercase">Financial Record</th>
                </tr>
              </thead>
              <tbody id="users-table-body" class="divide-y divide-slate-100">
                ${state.usersList.map((u) => admin.renderUserRow(u)).join('')}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    `;
  },

  async renderAdminArchiveTab(container) {
    if (!state.archiveView) state.archiveView = 'table';
    container.innerHTML = `
      <div class="space-y-6">
        <!-- Search and Action Bar -->
        <div class="p-5 rounded-2xl bg-white border border-slate-200 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div class="flex items-center gap-2.5">
              <h3 class="text-lg font-bold text-slate-900 font-display">Student Historical Archive</h3>
              <span id="archive-count-badge" class="px-2.5 py-0.5 rounded-full bg-brand-50 text-brand-700 font-bold border border-brand-200 text-xs">
                <i class="fa-solid fa-spinner fa-spin mr-1"></i> Loading...
              </span>
            </div>
          </div>
          
          <div class="flex items-center gap-3">
            <div class="flex items-center gap-1 p-1 rounded-xl bg-slate-100 border border-slate-200">
              <button onclick="window.admin.setArchiveView('table')" class="px-3 py-1.5 rounded-lg text-xs font-bold transition ${state.archiveView === 'table' ? 'bg-white text-brand-600 shadow-xs' : 'text-slate-600 hover:text-slate-900'}">
                <i class="fa-solid fa-table mr-1"></i> Table View
              </button>
              <button onclick="window.admin.setArchiveView('card')" class="px-3 py-1.5 rounded-lg text-xs font-bold transition ${state.archiveView === 'card' ? 'bg-white text-brand-600 shadow-xs' : 'text-slate-600 hover:text-slate-900'}">
                <i class="fa-solid fa-grip-vertical mr-1"></i> Card View
              </button>
            </div>
            <button onclick="window.admin.openAddArchiveModal()" class="px-4 py-2.5 rounded-xl bg-brand-600 hover:bg-brand-500 text-white font-bold text-xs shadow-md shadow-brand-600/30 flex items-center gap-2 transition cursor-pointer">
              <i class="fa-solid fa-plus"></i> Add Archive Record
            </button>
          </div>
        </div>

        <!-- Real-Time Search Bar -->
        <div class="relative">
          <span class="absolute inset-y-0 left-0 pl-3.5 flex items-center text-slate-400 pointer-events-none">
            <i class="fa-solid fa-magnifying-glass"></i>
          </span>
          <input
            type="text"
            id="archive-search-input"
            placeholder="Real-time search by student name, student ID, sport, parent/guardian, contact number, or residential address..."
            oninput="window.admin.onArchiveSearchInput(event)"
            class="w-full pl-10 pr-16 py-3 rounded-2xl bg-white border border-slate-200 text-slate-900 text-sm placeholder-slate-400 focus:outline-none focus:border-brand-500 focus:ring-1 focus:ring-brand-500 shadow-xs"
          />
          <button
            type="button"
            onclick="document.getElementById('archive-search-input').value=''; window.admin.loadArchiveRecords('');"
            class="absolute inset-y-0 right-0 pr-3.5 flex items-center text-slate-400 hover:text-slate-700 text-xs font-semibold cursor-pointer"
          >
            Clear
          </button>
        </div>

        <!-- Archive Data Container -->
        <div id="archive-data-container">
          <div class="py-12 text-center text-slate-400">
            <i class="fa-solid fa-spinner fa-spin text-xl"></i> Loading archive records...
          </div>
        </div>
      </div>
    `;

    await admin.loadArchiveRecords();
  },

  async renderAdminAttendanceTab(container) {
    const today = state.selectedDate;
    container.innerHTML = `
      <div class="space-y-6">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 rounded-2xl bg-white border border-slate-200 shadow-xs">
          <div class="flex items-center gap-3">
            <span class="text-xs font-bold text-slate-700 uppercase">Filter Date:</span>
            <input type="date" value="${today}" onchange="window.admin.changeAttendanceDate(this.value)" class="px-3 py-1.5 rounded-xl bg-slate-50 border border-slate-300 text-slate-900 text-xs font-medium focus:outline-none focus:border-brand-500" />
          </div>

          <div class="flex items-center gap-2">
            <button id="att-tab-students" onclick="window.admin.toggleAttendanceRole('student')" class="px-4 py-1.5 rounded-xl text-xs font-bold bg-brand-600 text-white shadow-xs transition cursor-pointer">
              Student Records (List)
            </button>
            <button id="att-tab-coaches" onclick="window.admin.toggleAttendanceRole('coach')" class="px-4 py-1.5 rounded-xl text-xs font-bold bg-slate-100 text-slate-700 hover:bg-slate-200 transition cursor-pointer">
              Coach Records (List)
            </button>
          </div>
        </div>

        <div id="admin-attendance-records-container">
          <div class="py-12 text-center text-slate-400"><i class="fa-solid fa-spinner fa-spin text-xl"></i> Loading records...</div>
        </div>
      </div>
    `;

    await admin.loadAttendanceLogs('student', today);
  },

  renderAdminFeesTab(container, students) {
    container.innerHTML = `
      <div class="space-y-4">
        <div class="flex items-center justify-between">
          <div>
            <h3 class="text-base font-bold text-slate-900 font-display">Trainee Dual Fees (List View)</h3>
        
          </div>
          <span class="text-xs text-slate-600 font-semibold">${students.length} Total Enrolled Trainees</span>
        </div>

        <div class="rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-xs">
          <div class="overflow-x-auto">
            <table class="w-full text-left text-xs">
              <thead class="bg-slate-50 text-slate-700 border-b border-slate-200">
                <tr>
                  <th class="py-3.5 px-4 font-bold uppercase">Student</th>
                  <th class="py-3.5 px-4 font-bold uppercase">Discipline</th>
                  <th class="py-3.5 px-4 font-bold uppercase">Tuition Status</th>
                  <th class="py-3.5 px-4 font-bold uppercase">Kit Status</th>
                  <th class="py-3.5 px-4 font-bold uppercase text-right">Fees Action</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-100">
                ${students.map((s) => {
                  const tuitionDue = (s.fees?.due || 0);
                  const kitDue = (s.kitFees?.due || 0);
                  return `
                    <tr class="hover:bg-slate-50">
                      <td class="py-3.5 px-4">
                        <div class="flex items-center gap-2">
                          <button onclick="window.openStudentProfileModal('${s._id || s.id}')" title="View Student Profile" class="w-8 h-8 rounded-full bg-brand-50 hover:bg-brand-100 text-brand-700 border border-brand-200 flex items-center justify-center transition shrink-0">
                            <i class="fa-solid fa-id-card text-sm"></i>
                          </button>
                          <div>
                            <div class="font-bold text-slate-900">${s.name}</div>
                            <div class="text-[10px] text-slate-500 font-mono">ID: ${s.username}</div>
                          </div>
                        </div>
                      </td>
                      <td class="py-3.5 px-4 text-slate-700 font-semibold">${s.sport || 'General'}</td>
                      <td class="py-3.5 px-4">
                        ${tuitionDue > 0 ? `
                          <span class="px-2.5 py-1 rounded-full bg-red-50 text-sportsRed-600 border border-red-200 font-bold">
                            ₹${tuitionDue.toLocaleString()} Due
                          </span>
                        ` : `
                          <span class="px-2.5 py-1 rounded-full bg-green-50 text-sportsGreen-600 border border-green-200 font-bold">
                            Paid
                          </span>
                        `}
                      </td>
                      <td class="py-3.5 px-4">
                        ${kitDue > 0 ? `
                          <span class="px-2.5 py-1 rounded-full bg-amber-50 text-amber-700 border border-amber-200 font-bold">
                            ₹${kitDue.toLocaleString()} Due
                          </span>
                        ` : `
                          <span class="px-2.5 py-1 rounded-full bg-green-50 text-sportsGreen-600 border border-green-200 font-bold">
                            Paid
                          </span>
                        `}
                      </td>
                      <td class="py-3.5 px-4 text-right">
                        <button onclick="window.fees.openEditFeesModal('${jsStrEsc(s._id || s.id)}', '${jsStrEsc(s.name)}', '${jsStrEsc(s.sport)}', ${s.fees?.total || 0}, ${s.fees?.paid || 0}, ${s.kitFees?.total || 0}, ${s.kitFees?.paid || 0})" class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-orange-50 hover:bg-orange-100 text-brand-700 border border-brand-200 font-bold text-xs transition cursor-pointer shadow-xs">
                          <i class="fa-solid fa-receipt text-brand-600"></i>
                          <span>Fees</span>
                          ${(tuitionDue > 0 || kitDue > 0) ? '<span class="w-2 h-2 rounded-full bg-red-500"></span>' : '<span class="w-2 h-2 rounded-full bg-green-500"></span>'}
                        </button>
                      </td>
                    </tr>
                  `;
                }).join('')}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    `;
  },

  renderAdminSalariesTab(container, coaches) {
    container.innerHTML = `
      <div class="space-y-4">
        <div class="flex items-center justify-between">
          <h3 class="text-base font-bold text-slate-900 font-display">Coach Salary & Disbursal Management</h3>
          <span class="text-xs text-slate-600 font-semibold">${coaches.length} Staff Members</span>
        </div>

        <div class="rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-xs">
          <div class="overflow-x-auto">
            <table class="w-full text-left text-xs">
              <thead class="bg-slate-50 text-slate-700 border-b border-slate-200">
                <tr>
                  <th class="py-3.5 px-4 font-bold uppercase">Coach Name</th>
                  <th class="py-3.5 px-4 font-bold uppercase">Role</th>
                  <th class="py-3.5 px-4 font-bold uppercase">Discipline</th>
                  <th class="py-3.5 px-4 font-bold uppercase">Monthly Salary</th>
                  <th class="py-3.5 px-4 font-bold uppercase">Status</th>
                  <th class="py-3.5 px-4 font-bold uppercase text-right">Action</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-100">
                ${coaches.map((c) => `
                  <tr class="hover:bg-slate-50">
                    <td class="py-3.5 px-4">
                      <div class="font-bold text-slate-900">${c.name}</div>
                      <div class="text-[10px] text-slate-500 font-mono">ID: ${c.username}</div>
                    </td>
                    <td class="py-3.5 px-4">
                      <span class="px-2 py-0.5 rounded text-[10px] font-bold uppercase ${c.role === 'head_coach' ? 'bg-blue-100 text-blue-700' : 'bg-slate-100 text-slate-700'}">
                        ${c.role === 'head_coach' ? 'Head Coach' : 'Discipline Coach'}
                      </span>
                    </td>
                    <td class="py-3.5 px-4 text-slate-700 font-semibold">${c.sport || 'Physical Fitness'}</td>
                    <td class="py-3.5 px-4 font-bold text-slate-900">₹${(c.coachSalary?.amount || 0).toLocaleString()}</td>
                    <td class="py-3.5 px-4">
                      <span class="px-2.5 py-1 rounded-full text-xs font-bold ${
                        c.coachSalary?.status === 'Paid'
                          ? 'bg-green-50 text-sportsGreen-600 border border-green-200'
                          : 'bg-amber-50 text-amber-700 border border-amber-200'
                      }">
                        <i class="fa-solid ${c.coachSalary?.status === 'Paid' ? 'fa-check' : 'fa-clock'} mr-1"></i>
                        ${c.coachSalary?.status || 'Pending'}
                      </span>
                    </td>
                    <td class="py-3.5 px-4 text-right">
                      <button onclick="window.admin.openEditSalaryModal('${c._id || c.id}', '${c.name}', '${c.sport}', ${c.coachSalary?.amount || 0}, '${c.coachSalary?.status || 'Pending'}')" class="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-amber-700 border border-slate-300 font-bold text-xs transition cursor-pointer">
                        <i class="fa-solid fa-pen-to-square mr-1"></i> Set Salary
                      </button>
                    </td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    `;
  },

  renderAdminCmsTab(container) {
    const info = state.academyInfo || {};
    const currentLogo = info.logoUrl || localStorage.getItem('vsa_custom_logo') || '';

    container.innerHTML = `
      <form id="form-cms-editor" onsubmit="window.cms.handleSave(event)" class="space-y-6">
        <div class="flex items-center justify-between">
          <div>
            <h3 class="text-base font-bold text-slate-900 font-display">Live Website CMS & Official Branding Editor</h3>
        
          </div>
          <button type="submit" class="px-5 py-2.5 rounded-xl bg-brand-600 hover:bg-brand-500 text-white font-bold text-xs shadow-md shadow-brand-600/30 flex items-center gap-2 cursor-pointer">
            <i class="fa-solid fa-floppy-disk"></i> Save & Publish CMS
          </button>
        </div>

        <!-- Admin-Only Academy Logo Section -->
        <div class="p-6 rounded-2xl bg-white border border-slate-200 shadow-xs space-y-4">
          <h4 class="text-xs font-bold text-brand-700 uppercase tracking-wider flex items-center gap-2">
            <i class="fa-solid fa-shield-halved text-brand-600"></i> Official Academy Logo (Admin Only Accessible)
          </h4>
          <div class="flex flex-col sm:flex-row items-center gap-6">
            <div class="w-24 h-24 rounded-2xl bg-slate-50 border-2 border-dashed border-slate-300 flex items-center justify-center overflow-hidden shrink-0">
              ${currentLogo ? `<img id="cms-logo-preview" src="${currentLogo}" class="w-full h-full object-contain p-1" />` : `<div id="cms-logo-preview" class="text-slate-400 text-center text-xs p-2"><i class="fa-solid fa-image text-2xl mb-1"></i><br/>No logo</div>`}
            </div>
            <div class="space-y-2 text-center sm:text-left">
              <label class="cursor-pointer inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-brand-600 hover:bg-brand-500 text-white font-bold text-xs shadow-sm transition">
                <i class="fa-solid fa-cloud-arrow-up"></i> Choose Logo File
                <input type="file" accept="image/*" class="hidden" onchange="window.admin.handleAdminLogoUpload(event)" />
              </label>
        
            </div>
          </div>
        </div>

        <div class="p-6 rounded-2xl bg-white border border-slate-200 shadow-xs space-y-4">
          <div class="grid grid-cols-1 sm:grid-cols-4 gap-4">
            <div>
              <label class="block text-xs font-bold text-slate-700 uppercase mb-1">Started Year</label>
              <input type="text" id="cms-startedYear" value="${info.startedYear || '2014'}" class="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-300 text-slate-900 text-xs focus:outline-none focus:border-brand-500" />
            </div>
            <div class="sm:col-span-3">
              <label class="block text-xs font-bold text-slate-700 uppercase mb-1">Disciplines (Comma separated)</label>
              <input type="text" id="cms-sports" value="${(info.sportsAvailable || []).join(', ')}" class="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-300 text-slate-900 text-xs focus:outline-none focus:border-brand-500" />
            </div>
          </div>

          <div>
            <label class="block text-xs font-bold text-slate-700 uppercase mb-1">Academy Overview / About Text</label>
            <textarea id="cms-aboutText" rows="3" class="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-300 text-slate-900 text-xs focus:outline-none focus:border-brand-500">${info.aboutText || ''}</textarea>
          </div>
        </div>

        <!-- Weekly Schedule Editor -->
        <div class="p-6 rounded-2xl bg-white border border-slate-200 shadow-xs space-y-4">
          <div class="flex items-center justify-between">
            <h4 class="text-xs font-bold text-brand-700 uppercase tracking-wider">Weekly Schedule Items (6 Sports)</h4>
            <button type="button" onclick="window.cms.addScheduleRow()" class="px-3 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold cursor-pointer">
              <i class="fa-solid fa-plus mr-1"></i> Add Session
            </button>
          </div>
          <div id="cms-schedule-list" class="space-y-2">
            ${(info.weeklySchedule || []).map((s) => `
              <div class="grid grid-cols-4 gap-2 items-center p-2 rounded-xl bg-slate-50 border border-slate-200 text-xs">
                <input type="text" value="${s.day}" placeholder="Day (e.g. Monday)" class="cms-sched-day px-2 py-1.5 rounded bg-white border border-slate-300 text-slate-900" />
                <input type="text" value="${s.sport}" placeholder="Sport" class="cms-sched-sport px-2 py-1.5 rounded bg-white border border-slate-300 text-slate-900" />
                <input type="text" value="${s.time}" placeholder="Time Slot" class="cms-sched-time px-2 py-1.5 rounded bg-white border border-slate-300 text-slate-900" />
                <div class="flex items-center gap-2">
                  <input type="text" value="${s.coach}" placeholder="Coach Name" class="cms-sched-coach w-full px-2 py-1.5 rounded bg-white border border-slate-300 text-slate-900" />
                  <button type="button" onclick="this.closest('.grid').remove()" class="text-sportsRed-600 hover:text-sportsRed-700 p-1 cursor-pointer"><i class="fa-solid fa-trash"></i></button>
                </div>
              </div>
            `).join('')}
          </div>
        </div>

        <div class="flex justify-end">
          <button type="submit" class="px-6 py-3 rounded-xl bg-brand-600 hover:bg-brand-500 text-white font-bold text-sm shadow-md shadow-brand-600/30 flex items-center gap-2 cursor-pointer">
            <i class="fa-solid fa-floppy-disk"></i> Save & Publish CMS
          </button>
        </div>
      </form>
    `;
  },

  switchTab(tabId) {
    state.currentTab = tabId;
    this.navigateApp('feature', tabId);
  },

  // -----------------------------------------------------------
  // 4.5 STUDENT PORTAL
  // -----------------------------------------------------------
  async renderStudentView(root) {
    root.innerHTML = `
      <div id="student-portal-wrapper" class="space-y-8">
        <div class="py-12 text-center text-slate-400"><i class="fa-solid fa-spinner fa-spin text-2xl"></i> Loading your athletic profile...</div>
      </div>
    `;

    try {
      const res = await api.get('/api/student/me');
      state.studentDashboardData = res;
      const profile = res.profile || {};
      const fees = res.fees || { total: 0, paid: 0, due: 0 };
      const kitFees = res.kitFees || { total: 0, paid: 0, due: 0 };
      const stats = res.attendanceStats || { totalSessions: 0, presentCount: 0, lateCount: 0, absentCount: 0, attendanceRate: 100 };
      const recent = res.recentAttendance || [];

      const tuitionPercent = fees.total > 0 ? Math.min(100, Math.round((fees.paid / fees.total) * 100)) : 100;
      const kitPercent = kitFees.total > 0 ? Math.min(100, Math.round((kitFees.paid / kitFees.total) * 100)) : 100;

      const wrapper = document.getElementById('student-portal-wrapper');
      if (!wrapper) return;

      wrapper.innerHTML = `
        <div class="space-y-8">

          <!-- Profile Banner -->
          <div class="p-6 sm:p-8 rounded-2xl bg-white border border-slate-200 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div class="flex items-center gap-4">
              <button onclick="window.openStudentProfileModal('${profile.id || state.user?._id || state.user?.id}')" class="w-16 h-16 rounded-2xl bg-gradient-to-tr from-brand-600 to-amber-500 flex items-center justify-center text-white text-2xl shadow-md hover:scale-105 transition" title="View">
                <i class="fa-solid fa-id-card"></i>
              </button>
              <div>
                <div class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-brand-50 text-brand-700 border border-brand-200 text-[11px] font-bold uppercase tracking-wider mb-1">
                  Enrolled Athlete
                </div>
                <h1 class="text-2xl sm:text-3xl font-black text-slate-900 font-display">${profile.name}</h1>
                <p class="text-xs text-slate-500">Allocated ID: <span class="font-mono text-slate-800 font-bold">${profile.username}</span> • Discipline: <span class="text-brand-600 font-bold">${profile.sport}</span></p>
              </div>
            </div>

            <div class="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
              <button onclick="window.openStudentProfileModal('${profile.id || state.user?._id || state.user?.id}')" class="px-4 py-2.5 rounded-xl bg-brand-50 hover:bg-brand-100 text-brand-700 border border-brand-200 font-bold text-xs flex items-center justify-center gap-2 transition">
                <i class="fa-solid fa-id-card"></i> View
              </button>
              <div class="p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-700 space-y-1">
                <div class="text-slate-500 font-bold uppercase text-[10px]">Assigned Coach:</div>
                <div class="font-bold text-slate-900 flex items-center gap-1.5">
                  <i class="fa-solid fa-whistle text-brand-600"></i> ${profile.assignedCoach?.name || 'Academy Coach'}
                </div>
                <div class="text-slate-500 text-[11px]"><i class="fa-solid fa-phone mr-1"></i> ${profile.assignedCoach?.phone || '+91 98765 11001'}</div>
              </div>
            </div>
          </div>

          <!-- Dual Fee Summary Cards -->
          <div id="student-fees" class="grid grid-cols-1 lg:grid-cols-2 gap-6 scroll-mt-24">
            
            <!-- Tuition Fees -->
            <div class="p-6 rounded-2xl bg-white border border-slate-200 shadow-xs space-y-5">
              <div class="flex items-center justify-between">
                <div class="flex items-center gap-2">
                  <div class="w-9 h-9 rounded-xl bg-green-50 text-sportsGreen-600 border border-green-200 flex items-center justify-center">
                    <i class="fa-solid fa-graduation-cap"></i>
                  </div>
                  <h3 class="text-base font-bold text-slate-900 font-display">Academy Tuition Fees</h3>
                </div>
                <span class="px-2.5 py-1 rounded-full text-xs font-bold ${fees.due > 0 ? 'bg-red-50 text-sportsRed-600 border border-red-200' : 'bg-green-50 text-sportsGreen-600 border border-green-200'}">
                  ${fees.due > 0 ? `₹${fees.due.toLocaleString()} Due` : 'Fully Paid'}
                </span>
              </div>

              <div class="grid grid-cols-3 gap-3">
                <div class="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                  <div class="text-[11px] text-slate-500 font-semibold mb-1">Total Fee</div>
                  <div class="text-lg font-black text-slate-900 font-display">₹${fees.total.toLocaleString()}</div>
                </div>
                <div class="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                  <div class="text-[11px] text-slate-500 font-semibold mb-1">Paid Amount</div>
                  <div class="text-lg font-black text-sportsGreen-600 font-display">₹${fees.paid.toLocaleString()}</div>
                </div>
                <div class="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                  <div class="text-[11px] text-slate-500 font-semibold mb-1">Remaining Due</div>
                  <div class="text-lg font-black text-sportsRed-600 font-display">₹${fees.due.toLocaleString()}</div>
                </div>
              </div>

              <div>
                <div class="flex justify-between text-xs text-slate-500 mb-1.5 font-medium">
                  <span>Tuition Payment Progress</span>
                  <span class="font-bold text-slate-900">${tuitionPercent}%</span>
                </div>
                <div class="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden">
                  <div class="h-full bg-sportsGreen-600 rounded-full transition-all duration-500" style="width: ${tuitionPercent}%"></div>
                </div>
              </div>
            </div>

            <!-- Kit Fees -->
            <div class="p-6 rounded-2xl bg-white border border-slate-200 shadow-xs space-y-5">
              <div class="flex items-center justify-between">
                <div class="flex items-center gap-2">
                  <div class="w-9 h-9 rounded-xl bg-orange-50 text-brand-600 border border-orange-200 flex items-center justify-center">
                    <i class="fa-solid fa-shirt"></i>
                  </div>
                  <h3 class="text-base font-bold text-slate-900 font-display">Sports Kit & Uniform Fees</h3>
                </div>
                <span class="px-2.5 py-1 rounded-full text-xs font-bold ${kitFees.due > 0 ? 'bg-amber-50 text-amber-700 border border-amber-200' : 'bg-green-50 text-sportsGreen-600 border border-green-200'}">
                  ${kitFees.due > 0 ? `₹${kitFees.due.toLocaleString()} Due` : 'Kit Cleared'}
                </span>
              </div>

              <div class="grid grid-cols-3 gap-3">
                <div class="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                  <div class="text-[11px] text-slate-500 font-semibold mb-1">Kit Total</div>
                  <div class="text-lg font-black text-slate-900 font-display">₹${kitFees.total.toLocaleString()}</div>
                </div>
                <div class="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                  <div class="text-[11px] text-slate-500 font-semibold mb-1">Kit Paid</div>
                  <div class="text-lg font-black text-brand-600 font-display">₹${kitFees.paid.toLocaleString()}</div>
                </div>
                <div class="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                  <div class="text-[11px] text-slate-500 font-semibold mb-1">Kit Balance</div>
                  <div class="text-lg font-black text-amber-700 font-display">₹${kitFees.due.toLocaleString()}</div>
                </div>
              </div>

              <div>
                <div class="flex justify-between text-xs text-slate-500 mb-1.5 font-medium">
                  <span>Kit Payment Progress</span>
                  <span class="font-bold text-slate-900">${kitPercent}%</span>
                </div>
                <div class="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden">
                  <div class="h-full bg-brand-500 rounded-full transition-all duration-500" style="width: ${kitPercent}%"></div>
                </div>
              </div>
            </div>

          </div>

          <!-- Attendance Metric & Timetable -->
          <div class="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div id="student-attendance" class="p-6 rounded-2xl bg-white border border-slate-200 shadow-xs space-y-4 scroll-mt-24">
              <div class="flex items-center justify-between">
                <h3 class="text-base font-bold text-slate-900 font-display flex items-center gap-2">
                  <i class="fa-solid fa-chart-line text-brand-600"></i> Attendance Metric & Logs
                </h3>
                <span class="px-2.5 py-1 rounded-full text-xs font-bold ${stats.attendanceRate >= 75 ? 'bg-green-50 text-sportsGreen-600 border border-green-200' : 'bg-amber-50 text-amber-700 border border-amber-200'}">
                  ${stats.attendanceRate}% Presence
                </span>
              </div>

              <div class="grid grid-cols-4 gap-2 text-center text-xs">
                <div class="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                  <span class="text-slate-500 font-semibold">Total</span>
                  <div class="text-lg font-black text-slate-900 mt-0.5">${stats.totalSessions}</div>
                </div>
                <div class="p-2.5 rounded-xl bg-green-50 border border-green-200">
                  <span class="text-sportsGreen-700 font-semibold">Present</span>
                  <div class="text-lg font-black text-sportsGreen-700 mt-0.5">${stats.presentCount}</div>
                </div>
                <div class="p-2.5 rounded-xl bg-amber-50 border border-amber-200">
                  <span class="text-amber-700 font-semibold">Late</span>
                  <div class="text-lg font-black text-amber-700 mt-0.5">${stats.lateCount}</div>
                </div>
                <div class="p-2.5 rounded-xl bg-red-50 border border-red-200">
                  <span class="text-sportsRed-700 font-semibold">Absent</span>
                  <div class="text-lg font-black text-sportsRed-700 mt-0.5">${stats.absentCount}</div>
                </div>
              </div>

              <div class="divide-y divide-slate-100 text-xs max-h-[220px] overflow-y-auto">
                ${recent.length === 0 ? `
                  <div class="py-4 text-center text-slate-400">No attendance sessions recorded yet.</div>
                ` : recent.map((att) => `
                  <div class="py-2.5 flex items-center justify-between">
                    <div>
                      <span class="font-mono text-slate-800 font-bold">${mgmtEsc(formatDisplayDate(att.date))}</span>
                      <span class="text-[10px] text-slate-500 ml-1.5 font-medium">${att.sport || profile.sport}</span>
                    </div>
                    <span class="px-2.5 py-0.5 rounded text-[11px] font-bold ${
                      att.status === 'Present' ? 'badge-present' : att.status === 'Late' ? 'badge-late' : 'badge-absent'
                    }">
                      ${att.status}
                    </span>
                  </div>
                `).join('')}
              </div>
            </div>

            <div id="student-sport" class="p-6 rounded-2xl bg-white border border-slate-200 shadow-xs space-y-4 scroll-mt-24">
              <h3 class="text-base font-bold text-slate-900 font-display flex items-center gap-2">
                <i class="fa-solid fa-clock text-amber-600"></i> My Discipline Timetable
              </h3>

              <div class="space-y-2 text-xs">
                ${(state.academyInfo?.weeklySchedule || [])
                  .filter((s) => !profile.sport || s.sport === profile.sport || s.sport.includes(profile.sport))
                  .map((s) => `
                    <div class="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between">
                      <div>
                        <div class="font-bold text-slate-900">${s.day} • ${s.sport}</div>
                        <div class="text-slate-500 text-[11px]">Coach: ${s.coach}</div>
                      </div>
                      <span class="px-2.5 py-1 rounded-lg bg-brand-50 text-brand-700 border border-brand-200 font-mono font-bold">
                        ${s.time}
                      </span>
                    </div>
                  `).join('')}
              </div>
            </div>

          </div>

        </div>
      `;
    } catch (err) {
      const wrapper = document.getElementById('student-portal-wrapper');
      if (wrapper) {
        wrapper.innerHTML = `<div class="p-6 rounded-2xl bg-red-50 border border-red-200 text-sportsRed-600">${err.message}</div>`;
      }
    }
  }
};

window.router = router;
window.openEditStudentModal = (id) => router.openEditStudentModal(id);
window.closeEditStudentModal = () => router.closeEditStudentModal();
window.saveEditStudent = (id) => router.saveEditStudent(id);
window.deleteStudent = (id, name) => router.deleteStudent(id, name);
window.confirmDeleteStudent = (id, name) => router.confirmDeleteStudent(id, name);
window.closeDeleteStudentModal = () => router.closeDeleteStudentModal();
window.executeDeleteStudent = (id, name) => router.executeDeleteStudent(id, name);
window.viewStudentAttendanceHistory = (id, name) => router.viewStudentAttendanceHistory(id, name);
window.closeAttendanceHistoryModal = () => router.closeAttendanceHistoryModal();

// -------------------------------------------------------------
// 5. Regular Coach Domain Controller (Workspace, Attendance List, Fees List)
// -------------------------------------------------------------
const coach = {
  switchTab(tab) {
    state.coachTab = tab;
    router.navigateApp('feature', tab);
  },

  selectSport(sportName) {
    state.selectedSportFilter = sportName;
    const activeLabel = document.getElementById('active-sport-label');
    if (activeLabel) activeLabel.textContent = sportName;
    router.render();
  },

  async onDateChange(newDate) {
    const today = localISODate();
    if (newDate > today) {
      ui.toast('Attendance cannot be marked for a future date.', 'error');
      newDate = today;
    }
    state.selectedDate = newDate;
    await this.loadCoachTabContent();
  },

  async loadCoachTabContent() {
    const container = document.getElementById('coach-tab-container');
    if (!container) return;

    if (state.coachTab === 'workspace') {
      await this.renderCoachWorkspaceTab(container);
    } else if (state.coachTab === 'student_profiles_coach') {
      try {
        const res = await api.get('/api/users?role=student');
        const students = res.data || [];
        container.innerHTML = `
          <div class="space-y-4">
            <div class="flex items-center justify-between p-4 rounded-2xl bg-white border border-slate-200 shadow-xs">
              <div>
                <h3 class="text-base font-bold text-slate-900 font-display">Students</h3>
        
              </div>
              <span class="text-xs font-semibold text-slate-600">${students.length} Active Students</span>
            </div>
            <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              ${students.map((s) => `
                <div class="p-5 rounded-2xl bg-white border border-slate-200 shadow-xs hover:border-brand-300 transition">
                  <div class="flex items-start gap-3 mb-3">
                    <button onclick="window.openStudentProfileModal('${s._id || s.id}')" class="w-12 h-12 rounded-full bg-gradient-to-br from-brand-100 to-brand-200 flex items-center justify-center text-brand-700 border-2 border-white shadow-sm">
                      <i class="fa-solid fa-id-card text-lg"></i>
                    </button>
                    <div class="flex-1 min-w-0">
                      <h4 class="font-bold text-slate-900 truncate">${s.name}</h4>
                      <p class="text-xs text-slate-500 font-mono">ID: ${s.username}</p>
                      <p class="text-xs text-brand-700 font-semibold">${s.sport || 'General'}</p>
                    </div>
                  </div>
                  <div class="space-y-2 text-xs">
                    <div class="p-2 rounded-lg bg-slate-50 border border-slate-200">
                      <span class="text-slate-500">Fees Due:</span> <span class="font-bold ${((s.fees?.due||0) + (s.kitFees?.due||0)) > 0 ? 'text-sportsRed-600' : 'text-sportsGreen-600'}">₹${((s.fees?.due||0) + (s.kitFees?.due||0)).toLocaleString('en-IN')}</span>
                    </div>
                    ${s.bio ? `<div class="p-2 rounded-lg bg-slate-50 border border-slate-200"><span class="text-slate-500 block mb-1">About:</span> <span class="text-slate-700 line-clamp-2">${s.bio}</span></div>` : ''}
                  </div>
                  <button onclick="window.openStudentProfileModal('${s._id || s.id}')" class="w-full mt-3 px-3 py-2 rounded-lg bg-brand-600 hover:bg-brand-500 text-white text-xs font-bold transition">
                    View Profile
                  </button>
                </div>
              `).join('')}
            </div>
          </div>
        `;
      } catch (err) {
        container.innerHTML = `<div class="p-4 text-sportsRed-600 text-xs">${err.message}</div>`;
      }
    } else if (state.coachTab === 'attendance_list') {
      await this.renderCoachAttendanceListTab(container);
    } else if (state.coachTab === 'fees_list') {
      await this.renderCoachFeesListTab(container);
    }
  },

  // Sub-Tab 1: Grid & Today's Attendance Marking
  async renderCoachWorkspaceTab(container) {
    const coachScoped = state.user?.role === 'coach' && state.user?.sport && state.user.sport !== 'All';
    const canon = (sp) => ({ 'Yoga & Flexibility': 'Yoga', 'Physical Fitness & Cross Training': 'Physical Fitness' })[sp] || sp;
    const allowedSports = coachScoped
      ? ACADEMY_SPORTS.filter((sp) => canon(sp.name) === canon(state.user.sport))
      : ACADEMY_SPORTS;
    if (!allowedSports.some((sp) => sp.name === state.selectedSportFilter)) {
      state.selectedSportFilter = allowedSports[0]?.name || ACADEMY_SPORTS[0].name;
    }
    container.innerHTML = `
      <div class="space-y-6">
        <!-- Sport Interactive Grid -->
        <div class="space-y-3">
          <div class="flex items-center justify-between">
            <h3 class="text-xs font-bold text-slate-600 uppercase tracking-wider flex items-center gap-2">
              <i class="fa-solid fa-layer-group text-brand-600"></i> Select Sport Discipline
            </h3>
            <span class="text-xs text-brand-700 font-bold">Active: <span id="active-sport-label">${state.selectedSportFilter}</span></span>
          </div>

          <div class="app-training-sport-grid">
            ${allowedSports.map((sport) => {
              const isActive = state.selectedSportFilter === sport.name;
              return `
                <button
                  type="button"
                  onclick="window.coach.selectSport('${sport.name}')"
                  class="app-training-sport-card rounded-2xl border text-left transition duration-200 cursor-pointer flex items-center gap-3.5 sm:gap-4 ${
                    isActive
                      ? 'sport-card-active'
                      : 'bg-white border-slate-200 hover:border-slate-300 hover:bg-slate-50 shadow-xs'
                  }"
                >
                  <div class="w-12 h-12 rounded-xl bg-gradient-to-tr ${sport.gradient} flex items-center justify-center text-white text-xl shrink-0 shadow-sm">
                    <i class="fa-solid ${sport.icon}"></i>
                  </div>
                  <div class="min-w-0">
                    <div class="font-bold text-slate-900 text-sm sm:text-base font-display truncate">${sport.name}</div>
                    <div class="text-[11px] text-slate-500 mt-0.5 flex items-center gap-1 font-medium">
                      ${isActive ? '<span class="text-sportsGreen-700 font-bold"><i class="fa-solid fa-circle-check"></i> Active</span>' : '<span>Click to select</span>'}
                    </div>
                  </div>
                </button>
              `;
            }).join('')}
          </div>
        </div>

        <!-- Date & mark controls -->
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 rounded-2xl bg-white border border-slate-200 shadow-xs">
          <div class="flex items-center gap-3">
            <span class="text-xs font-bold text-slate-700 uppercase">Training Date:</span>
            <input type="date" id="coach-student-date" max="${localISODate()}" value="${state.selectedDate}" onchange="window.coach.onDateChange(this.value)" class="px-3 py-1.5 rounded-xl bg-slate-50 border border-slate-300 text-slate-900 text-xs font-medium focus:outline-none focus:border-brand-500" />
          </div>
          <div class="flex items-center gap-3">
            <button onclick="window.coach.markAllPresent()" class="px-3.5 py-1.5 rounded-xl bg-sportsGreen-50 text-sportsGreen-700 hover:bg-sportsGreen-600 hover:text-white border border-sportsGreen-200 text-xs font-bold transition shadow-xs cursor-pointer">
              <i class="fa-solid fa-check-double mr-1"></i> Mark All Present
            </button>
            <div class="text-xs text-slate-600 font-semibold">
              Discipline: <span class="text-slate-900">${state.selectedSportFilter}</span>
            </div>
          </div>
        </div>

        <div id="coach-student-roster-content"><div class="p-8 text-center text-slate-400"><i class="fa-solid fa-spinner fa-spin text-xl"></i> Loading students...</div></div>
      </div>
    `;

    const rosterContent = document.getElementById('coach-student-roster-content');
    try {
      const currentSport = state.selectedSportFilter;
      const [studentsRes, attRes] = await Promise.all([
        api.get(`/api/management/students?sport=${encodeURIComponent(currentSport)}`),
        api.get(`/api/attendance?role=student&sport=${encodeURIComponent(currentSport)}&date=${encodeURIComponent(state.selectedDate)}`)
      ]);

      const students = studentsRes.data || [];
      const todayRecords = attRes.data || [];

      if (students.length === 0) {
        rosterContent.innerHTML = `
          <div class="p-8 text-center bg-white rounded-2xl border border-slate-200 shadow-xs text-slate-500 text-sm">
            <i class="fa-solid fa-user-xmark text-2xl text-slate-400 mb-2"></i>
            <p>No students enrolled in <span class="text-slate-900 font-bold">${currentSport}</span>.</p>
          </div>
        `;
        return;
      }

      rosterContent.innerHTML = `
        <div class="rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-xs">
          <div class="overflow-x-auto">
            <table class="w-full text-left text-xs">
              <thead class="bg-slate-50 text-slate-700 border-b border-slate-200">
                <tr>
                  <th class="py-3 px-4 font-bold uppercase">Student Trainee</th>
                  <th class="py-3 px-4 font-bold uppercase">Today's Attendance</th>
                  <th class="py-3 px-4 font-bold uppercase text-right">Student Fees</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-100">
                ${students.map((s) => {
                  const rec = todayRecords.find((r) => (r.targetUserId?._id || r.targetUserId) === (s._id || s.id));
                  const status = rec ? rec.status : 'Unmarked';
                  const tuitionDue = (s.fees?.due || 0);
                  const kitDue = (s.kitFees?.due || 0);
                  const hasDue = tuitionDue > 0 || kitDue > 0;

                  return `
                    <tr class="hover:bg-slate-50">
                      <td class="py-3.5 px-4">
                        <div class="flex items-center gap-2">
                          <button onclick="window.openStudentProfileModal('${s._id || s.id}')" title="View Student Profile" class="w-8 h-8 rounded-full bg-brand-50 hover:bg-brand-100 text-brand-700 border border-brand-200 flex items-center justify-center transition shrink-0">
                            <i class="fa-solid fa-id-card text-sm"></i>
                          </button>
                          <div>
                            <div class="font-bold text-slate-900 text-sm">${s.name}</div>
                            <div class="text-[10px] text-slate-500 font-mono">ID: ${s.username} • Sport: ${s.sport}</div>
                          </div>
                        </div>
                      </td>
                      <td class="py-3.5 px-4">
                        <div class="flex items-center gap-2">
                          <span class="px-2.5 py-0.5 rounded text-[11px] font-bold ${
                            status === 'Present' ? 'badge-present' : (status === 'Leave' || status === 'Late') ? 'badge-late' : status === 'Absent' ? 'badge-absent' : 'bg-slate-100 text-slate-600'
                          }">
                            ${status}
                          </span>
                          <div class="inline-flex gap-1">
                            <button onclick="window.coach.markAttendance('${jsStrEsc(s._id || s.id)}', 'Present')" class="px-2.5 py-1 rounded-md text-[11px] font-bold bg-green-50 text-sportsGreen-700 hover:bg-sportsGreen-600 hover:text-white border border-green-200 transition cursor-pointer">P</button>
                            <button onclick="window.coach.markAttendance('${jsStrEsc(s._id || s.id)}', 'Absent')" class="px-2.5 py-1 rounded-md text-[11px] font-bold bg-red-50 text-sportsRed-700 hover:bg-sportsRed-600 hover:text-white border border-red-200 transition cursor-pointer">A</button>
                            <button onclick="window.coach.markAttendance('${jsStrEsc(s._id || s.id)}', 'Leave')" class="px-2.5 py-1 rounded-md text-[11px] font-bold bg-amber-50 text-amber-700 hover:bg-amber-600 hover:text-white border border-amber-200 transition cursor-pointer">L</button>
                          </div>
                        </div>
                      </td>
                      <td class="py-3.5 px-4 text-right">
                        <!-- Fees icon button: only shows after clicking it then updation -->
                        <button onclick="window.fees.openEditFeesModal('${s._id || s.id}', '${s.name}', '${s.sport}', ${s.fees?.total || 0}, ${s.fees?.paid || 0}, ${s.kitFees?.total || 0}, ${s.kitFees?.paid || 0})" title="Click to view full fee breakdown and update" class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-brand-50 hover:bg-brand-100 text-brand-700 border border-brand-200 font-bold text-xs shadow-xs transition cursor-pointer">
                          <i class="fa-solid fa-receipt text-brand-600 text-sm"></i>
                          <span>Fees</span>
                          ${hasDue ? '<span class="w-2 h-2 rounded-full bg-red-500 animate-pulse"></span>' : '<span class="w-2 h-2 rounded-full bg-green-500"></span>'}
                        </button>
                      </td>
                    </tr>
                  `;
                }).join('')}
              </tbody>
            </table>
          </div>
        </div>
      `;
    } catch (err) {
      rosterContent.innerHTML = `<div class="p-4 text-sportsRed-600 text-xs font-semibold">${err.message}</div>`;
    }
  },

  // Sub-Tab 2: Attendance View as List
  async renderCoachAttendanceListTab(container) {
    try {
      const recordsRes = await api.get('/api/attendance?role=student');
      const records = recordsRes.data || [];

      container.innerHTML = `
        <div class="space-y-4">
          <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 rounded-2xl bg-white border border-slate-200 shadow-xs">
            <div>
              <h3 class="text-base font-bold text-slate-900 font-display">Attendance History (List View)</h3>
        
            </div>
            <div class="flex items-center gap-2">
              <span class="text-xs font-bold text-slate-700">Total Logs:</span>
              <span class="px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-800 font-bold text-xs">${records.length}</span>
            </div>
          </div>

          <div class="rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-xs">
            <div class="overflow-x-auto">
              <table class="w-full text-left text-xs">
                <thead class="bg-slate-50 text-slate-700 border-b border-slate-200">
                  <tr>
                    <th class="py-3 px-4 font-bold uppercase">Date</th>
                    <th class="py-3 px-4 font-bold uppercase">Student Name</th>
                    <th class="py-3 px-4 font-bold uppercase">Discipline</th>
                    <th class="py-3 px-4 font-bold uppercase">Status</th>
                    <th class="py-3 px-4 font-bold uppercase">Marked By</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-slate-100">
                  ${records.length === 0 ? `
                    <tr><td colspan="5" class="py-8 text-center text-slate-400">No attendance records found.</td></tr>
                  ` : records.map((r) => `
                    <tr class="hover:bg-slate-50">
                      <td class="py-3 px-4 font-mono font-bold text-slate-900">${mgmtEsc(formatDisplayDate(r.date))}</td>
                      <td class="py-3 px-4 font-bold text-slate-900">${r.targetUserId?.name || 'Student'}</td>
                      <td class="py-3 px-4 text-slate-700 font-medium">${r.sport || r.targetUserId?.sport || 'General'}</td>
                      <td class="py-3 px-4">
                        <span class="px-2.5 py-0.5 rounded text-[11px] font-bold ${
                          r.status === 'Present' ? 'badge-present' : (r.status === 'Leave' || r.status === 'Late') ? 'badge-late' : 'badge-absent'
                        }">
                          ${r.status}
                        </span>
                      </td>
                      <td class="py-3 px-4 text-slate-500">${r.markedBy?.name || 'Coach'}</td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      `;
    } catch (err) {
      container.innerHTML = `<div class="p-4 text-sportsRed-600 text-xs">${err.message}</div>`;
    }
  },

  // Sub-Tab 3: Fees View as List
  async renderCoachFeesListTab(container) {
    try {
      const studentsRes = await api.get('/api/users?role=student');
      const students = studentsRes.data || [];

      container.innerHTML = `
        <div class="space-y-4">
          <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 rounded-2xl bg-white border border-slate-200 shadow-xs">
            <div>
              <h3 class="text-base font-bold text-slate-900 font-display">Student Fees Ledger (List View)</h3>
              <p class="text-xs text-slate-500">View Tuition Fees and Sports Kit Fees. Click Fees icon to view details & update.</p>
            </div>
            <span class="text-xs text-slate-600 font-semibold">${students.length} Total Enrolled Trainees</span>
          </div>

          <div class="rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-xs">
            <div class="overflow-x-auto">
              <table class="w-full text-left text-xs">
                <thead class="bg-slate-50 text-slate-700 border-b border-slate-200">
                  <tr>
                    <th class="py-3.5 px-4 font-bold uppercase">Student</th>
                    <th class="py-3.5 px-4 font-bold uppercase">Discipline</th>
                    <th class="py-3.5 px-4 font-bold uppercase">Tuition Status</th>
                    <th class="py-3.5 px-4 font-bold uppercase">Kit Status</th>
                    <th class="py-3.5 px-4 font-bold uppercase text-right">Fees Action</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-slate-100">
                  ${students.map((s) => {
                    const tuitionDue = (s.fees?.due || 0);
                    const kitDue = (s.kitFees?.due || 0);
                    return `
                      <tr class="hover:bg-slate-50">
                        <td class="py-3.5 px-4">
                          <div class="flex items-center gap-2">
                            <button onclick="window.openStudentProfileModal('${s._id || s.id}')" title="View Student Profile" class="w-8 h-8 rounded-full bg-brand-50 hover:bg-brand-100 text-brand-700 border border-brand-200 flex items-center justify-center transition shrink-0">
                              <i class="fa-solid fa-id-card text-sm"></i>
                            </button>
                            <div>
                              <div class="font-bold text-slate-900 text-sm">${s.name}</div>
                              <div class="text-[10px] text-slate-500 font-mono">ID: ${s.username}</div>
                            </div>
                          </div>
                        </td>
                        <td class="py-3.5 px-4 text-slate-700 font-semibold">${s.sport || 'General'}</td>
                        <td class="py-3.5 px-4">
                          ${tuitionDue > 0 ? `
                            <span class="px-2.5 py-1 rounded-full bg-red-50 text-sportsRed-600 border border-red-200 font-bold">
                              ₹${tuitionDue.toLocaleString()} Due
                            </span>
                          ` : `
                            <span class="px-2.5 py-1 rounded-full bg-green-50 text-sportsGreen-600 border border-green-200 font-bold">
                              Paid
                            </span>
                          `}
                        </td>
                        <td class="py-3.5 px-4">
                          ${kitDue > 0 ? `
                            <span class="px-2.5 py-1 rounded-full bg-amber-50 text-amber-700 border border-amber-200 font-bold">
                              ₹${kitDue.toLocaleString()} Due
                            </span>
                          ` : `
                            <span class="px-2.5 py-1 rounded-full bg-green-50 text-sportsGreen-600 border border-green-200 font-bold">
                              Paid
                            </span>
                          `}
                        </td>
                        <td class="py-3.5 px-4 text-right">
                          <button onclick="window.fees.openEditFeesModal('${jsStrEsc(s._id || s.id)}', '${jsStrEsc(s.name)}', '${jsStrEsc(s.sport)}', ${s.fees?.total || 0}, ${s.fees?.paid || 0}, ${s.kitFees?.total || 0}, ${s.kitFees?.paid || 0})" class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-orange-50 hover:bg-orange-100 text-brand-700 border border-brand-200 font-bold text-xs transition cursor-pointer shadow-xs">
                            <i class="fa-solid fa-receipt text-brand-600"></i>
                            <span>Fees</span>
                            ${(tuitionDue > 0 || kitDue > 0) ? '<span class="w-2 h-2 rounded-full bg-red-500"></span>' : '<span class="w-2 h-2 rounded-full bg-green-500"></span>'}
                          </button>
                        </td>
                      </tr>
                    `;
                  }).join('')}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      `;
    } catch (err) {
      container.innerHTML = `<div class="p-4 text-sportsRed-600 text-xs">${err.message}</div>`;
    }
  },

  async markAttendance(targetUserId, status) {
    try {
      const date = state.selectedDate;
      const sport = state.selectedSportFilter;
      await api.post('/api/attendance/student', { targetUserId, date, status, sport });
      ui.toast(`Marked student as ${status} for ${sport}`, 'success');
      if (state.user?.role === 'head_coach') {
        await headCoach.loadHeadCoachTabContent();
      } else {
        await this.loadCoachTabContent();
      }
    } catch (err) {
      ui.toast(err.message || 'Error recording student attendance', 'error');
    }
  },

  async markAllPresent() {
    try {
      const currentSport = state.selectedSportFilter;
      const studentsRes = await api.get(`/api/management/students?sport=${encodeURIComponent(currentSport)}`);
      const students = studentsRes.data || [];
      const date = state.selectedDate;

      for (const s of students) {
        await api.post('/api/attendance/student', {
          targetUserId: s._id || s.id,
          date,
          status: 'Present',
          sport: currentSport
        });
      }

      ui.toast(`Marked all ${students.length} ${currentSport} students as Present!`, 'success');
      if (state.user?.role === 'head_coach') {
        await headCoach.loadHeadCoachTabContent();
      } else {
        await this.loadCoachTabContent();
      }
    } catch (err) {
      ui.toast(err.message || 'Error marking attendance', 'error');
    }
  }
};

window.coach = coach;

// -------------------------------------------------------------
// 6. Fees Domain Controller (Opens only on click -> Updation)
// -------------------------------------------------------------
const fees = {
  openEditFeesModal(id, name, sport, tuitionTotal, tuitionPaid, kitTotal = 0, kitPaid = 0) {
    document.getElementById('edit-fee-student-id').value = id;
    document.getElementById('edit-fee-student-name').textContent = name;
    document.getElementById('edit-fee-student-sport').textContent = sport || 'General';

    document.getElementById('edit-fee-total').value = tuitionTotal;
    document.getElementById('edit-fee-paid').value = tuitionPaid;
    document.getElementById('edit-kit-total').value = kitTotal;
    document.getElementById('edit-kit-paid').value = kitPaid;

    this.recalcDue();
    ui.openModal('modal-edit-fees');
  },

  recalcDue() {
    const tTotal = Number(document.getElementById('edit-fee-total').value || 0);
    const tPaid = Number(document.getElementById('edit-fee-paid').value || 0);
    const tDue = Math.max(0, tTotal - tPaid);
    const tPreview = document.getElementById('edit-fee-due-preview');
    if (tPreview) tPreview.textContent = `Due: ₹${tDue.toLocaleString()}`;

    const kTotal = Number(document.getElementById('edit-kit-total').value || 0);
    const kPaid = Number(document.getElementById('edit-kit-paid').value || 0);
    const kDue = Math.max(0, kTotal - kPaid);
    const kPreview = document.getElementById('edit-kit-due-preview');
    if (kPreview) kPreview.textContent = `Kit Due: ₹${kDue.toLocaleString()}`;
  },

  async handleEditFeesSubmit(e) {
    e.preventDefault();
    try {
      const id = document.getElementById('edit-fee-student-id').value;
      const total = Number(document.getElementById('edit-fee-total').value);
      const paid = Number(document.getElementById('edit-fee-paid').value);
      const kitTotal = Number(document.getElementById('edit-kit-total').value);
      const kitPaid = Number(document.getElementById('edit-kit-paid').value);
      const paymentMethod = document.getElementById('edit-fee-payment-method').value;

      await api.put(`/api/students/${id}/fees`, {
        total,
        paid,
        kitTotal,
        kitPaid,
        paymentMethod
      });

      ui.toast('Student fees updated and saved successfully!', 'success');
      ui.closeModal('modal-edit-fees');

      if (state.user.role === 'admin') {
        router.loadAdminTabData();
      } else if (state.user.role === 'coach') {
        coach.loadCoachTabContent();
      } else if (state.user.role === 'head_coach') {
        headCoach.loadHeadCoachTabContent();
      }
    } catch (err) {
      ui.toast(err.message || 'Error saving fee record', 'error');
    }
  }
};

window.fees = fees;

// -------------------------------------------------------------
// 7. Head Coach Domain Controller
// -------------------------------------------------------------
const headCoach = {
  switchTab(tab) {
    state.headCoachTab = tab;
    router.navigateApp('feature', tab);
  },

  async onDateChange(newDate) {
    state.selectedDate = newDate;
    await this.loadHeadCoachTabContent();
  },

  async loadHeadCoachTabContent() {
    const container = document.getElementById('headcoach-tab-container');
    if (!container) return;

    if (state.headCoachTab === 'supervision') {
      await this.renderSupervisionTab(container);
    } else if (state.headCoachTab === 'coach_attendance_list') {
      await this.renderCoachAttendanceListTab(container);
    } else if (state.headCoachTab === 'student_grid') {
      await coach.renderCoachWorkspaceTab(container);
    } else if (state.headCoachTab === 'student_profiles_hc') {
      try {
        const res = await api.get('/api/users?role=student');
        const students = res.data || [];
        container.innerHTML = `
          <div class="space-y-4">
            <div class="flex items-center justify-between p-4 rounded-2xl bg-white border border-slate-200 shadow-xs">
              <div>
                <h3 class="text-base font-bold text-slate-900 font-display">Students</h3>
                <p class="text-xs text-slate-500">View complete profiles, details, fees, and about section for all active students</p>
              </div>
              <span class="text-xs font-semibold text-slate-600">${students.length} Active Students</span>
            </div>
            <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              ${students.map((s) => `
                <div class="p-5 rounded-2xl bg-white border border-slate-200 shadow-xs hover:border-brand-300 transition">
                  <div class="flex items-start gap-3 mb-3">
                    <button onclick="window.openStudentProfileModal('${s._id || s.id}')" class="w-12 h-12 rounded-full bg-gradient-to-br from-brand-100 to-brand-200 flex items-center justify-center text-brand-700 border-2 border-white shadow-sm hover:scale-105 transition">
                      <i class="fa-solid fa-id-card text-lg"></i>
                    </button>
                    <div class="flex-1 min-w-0">
                      <h4 class="font-bold text-slate-900 truncate">${s.name}</h4>
                      <p class="text-xs text-slate-500 font-mono">ID: ${s.username}</p>
                      <p class="text-xs text-brand-700 font-semibold">${s.sport || 'General'}</p>
                    </div>
                  </div>
                  <div class="space-y-2 text-xs">
                    <div class="p-2 rounded-lg bg-slate-50 border border-slate-200">
                      <span class="text-slate-500">Parent:</span> <span class="font-semibold text-slate-900">${s.parentName || 'N/A'}</span>
                    </div>
                    <div class="p-2 rounded-lg bg-slate-50 border border-slate-200">
                      <span class="text-slate-500">Fees Due:</span> <span class="font-bold ${((s.fees?.due||0) + (s.kitFees?.due||0)) > 0 ? 'text-sportsRed-600' : 'text-sportsGreen-600'}">₹${((s.fees?.due||0) + (s.kitFees?.due||0)).toLocaleString('en-IN')}</span>
                    </div>
                    ${s.bio ? `<div class="p-2 rounded-lg bg-slate-50 border border-slate-200"><span class="text-slate-500 block mb-1">About:</span> <span class="text-slate-700 line-clamp-2">${s.bio}</span></div>` : ''}
                  </div>
                  <button onclick="window.openStudentProfileModal('${s._id || s.id}')" class="w-full mt-3 px-3 py-2 rounded-lg bg-brand-600 hover:bg-brand-500 text-white text-xs font-bold transition">
                    View
                  </button>
                </div>
              `).join('')}
            </div>
          </div>
        `;
      } catch (err) {
        container.innerHTML = `<div class="p-4 text-sportsRed-600 text-xs">${err.message}</div>`;
      }
    } else if (state.headCoachTab === 'student_attendance_list') {
      await this.renderStudentAttendanceListTab(container);
    } else if (state.headCoachTab === 'fees_list') {
      await this.renderHeadCoachFeesListTab(container);
    }
  },

  async renderSupervisionTab(container) {
    container.innerHTML = `
      <div class="space-y-6">
        <!-- 6 Sports Overview Grid -->
        <div class="space-y-3">
          <h3 class="text-xs font-bold text-slate-600 uppercase tracking-wider flex items-center gap-2">
            <i class="fa-solid fa-network-wired text-brand-600"></i> Coaching Staff by Discipline
          </h3>
          <div class="grid grid-cols-2 md:grid-cols-3 gap-4" id="headcoach-sports-grid">
            ${ACADEMY_SPORTS.map((sport) => `
              <div class="p-4 rounded-2xl bg-white border border-slate-200 shadow-xs flex items-center gap-3.5">
                <div class="w-11 h-11 rounded-xl bg-gradient-to-tr ${sport.gradient} flex items-center justify-center text-white text-lg shrink-0 shadow-xs">
                  <i class="fa-solid ${sport.icon}"></i>
                </div>
                <div class="min-w-0">
                  <h4 class="font-bold text-slate-900 text-sm font-display truncate">${sport.name}</h4>
                  <p class="text-[11px] text-slate-500 mt-0.5 font-medium" id="hc-coach-${sport.name.replace(/\s+/g, '-')}">Loading coach...</p>
                </div>
              </div>
            `).join('')}
          </div>
        </div>

        <!-- Coach Daily Attendance Marker -->
        <div class="space-y-4">
          <div class="flex items-center justify-between p-4 rounded-2xl bg-white border border-slate-200 shadow-xs">
            <div class="flex items-center gap-3">
              <span class="text-xs font-bold text-slate-700 uppercase">Attendance Date:</span>
              <input type="date" id="head-coach-date" value="${state.selectedDate}" onchange="window.headCoach.onDateChange(this.value)" class="px-3 py-1.5 rounded-xl bg-slate-50 border border-slate-300 text-slate-900 text-xs font-medium focus:outline-none focus:border-brand-500" />
            </div>
            <span class="text-xs text-brand-700 font-bold">Universal Attendance</span>
          </div>

          <div id="head-coach-roster" class="space-y-3">
            <div class="p-8 text-center text-slate-400"><i class="fa-solid fa-spinner fa-spin text-xl"></i> Loading coaches...</div>
          </div>
        </div>
      </div>
    `;

    const rosterContainer = document.getElementById('head-coach-roster');
    try {
      const [coachesRes, attRes] = await Promise.all([
        api.get('/api/users?role=coach'),
        api.get(`/api/attendance?role=coach&date=${state.selectedDate}`)
      ]);

      const coaches = coachesRes.data || [];
      const todayRecords = attRes.data || [];

      ACADEMY_SPORTS.forEach((sport) => {
        const el = document.getElementById(`hc-coach-${sport.name.replace(/\s+/g, '-')}`);
        if (el) {
          const match = coaches.find((c) => (c.sport || '').toLowerCase() === sport.name.toLowerCase());
          el.textContent = match ? `Coach: ${match.name}` : 'Coach: Assigned Staff';
        }
      });

      rosterContainer.innerHTML = coaches.map((c) => {
        const rec = todayRecords.find((r) => (r.targetUserId?._id || r.targetUserId) === (c._id || c.id));
        const status = rec ? rec.status : 'Unmarked';
        return `
          <div class="p-4 rounded-2xl bg-white border border-slate-200 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div class="flex items-center gap-3">
              <div class="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 border border-blue-200 flex items-center justify-center font-bold">
                <i class="fa-solid fa-whistle"></i>
              </div>
              <div>
                <h4 class="font-bold text-slate-900 text-sm">${c.name}</h4>
                <p class="text-xs text-slate-500 font-medium">Sport: <span class="text-brand-600 font-bold">${c.sport}</span> • Phone: ${c.phone || '—'}</p>
              </div>
            </div>

            <div class="flex items-center gap-3 self-end sm:self-auto">
              <span class="px-2.5 py-1 rounded-full text-xs font-bold ${
                status === 'Present' ? 'badge-present' : status === 'Late' ? 'badge-late' : status === 'Absent' ? 'badge-absent' : 'bg-slate-100 text-slate-600'
              }">
                ${status}
              </span>

              <div class="inline-flex gap-1">
                <button onclick="window.headCoach.markAttendance('${c._id || c.id}', 'Present', '${c.sport}')" class="px-3 py-1.5 rounded-lg text-xs font-bold bg-green-50 text-sportsGreen-700 hover:bg-sportsGreen-600 hover:text-white border border-green-200 transition cursor-pointer">
                  Present
                </button>
                <button onclick="window.headCoach.markAttendance('${c._id || c.id}', 'Absent', '${c.sport}')" class="px-3 py-1.5 rounded-lg text-xs font-bold bg-red-50 text-sportsRed-700 hover:bg-sportsRed-600 hover:text-white border border-red-200 transition cursor-pointer">
                  Absent
                </button>
              </div>
            </div>
          </div>
        `;
      }).join('');
    } catch (err) {
      rosterContainer.innerHTML = `<div class="p-4 text-sportsRed-600 text-xs">${err.message}</div>`;
    }
  },

  // Head Coach Sub-Tab 2: Attendance List
  async renderCoachAttendanceListTab(container) {
    try {
      const recordsRes = await api.get('/api/attendance?role=coach');
      const records = recordsRes.data || [];

      container.innerHTML = `
        <div class="space-y-4">
          <div class="flex items-center justify-between p-4 rounded-2xl bg-white border border-slate-200 shadow-xs">
            <div>
              <h3 class="text-base font-bold text-slate-900 font-display">Attendance Records (List View)</h3>
        
            </div>
            <span class="text-xs font-bold text-slate-700">Total Logs: ${records.length}</span>
          </div>

          <div class="rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-xs">
            <div class="overflow-x-auto">
              <table class="w-full text-left text-xs">
                <thead class="bg-slate-50 text-slate-700 border-b border-slate-200">
                  <tr>
                    <th class="py-3 px-4 font-bold uppercase">Date</th>
                    <th class="py-3 px-4 font-bold uppercase">Coach Name</th>
                    <th class="py-3 px-4 font-bold uppercase">Discipline</th>
                    <th class="py-3 px-4 font-bold uppercase">Status</th>
                    <th class="py-3 px-4 font-bold uppercase">Marked By</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-slate-100">
                  ${records.length === 0 ? `
                    <tr><td colspan="5" class="py-8 text-center text-slate-400">No coach attendance logs found.</td></tr>
                  ` : records.map((r) => `
                    <tr class="hover:bg-slate-50">
                      <td class="py-3 px-4 font-mono font-bold text-slate-900">${mgmtEsc(formatDisplayDate(r.date))}</td>
                      <td class="py-3 px-4 font-bold text-slate-900">${r.targetUserId?.name || 'Coach'}</td>
                      <td class="py-3 px-4 text-slate-700 font-medium">${r.sport || r.targetUserId?.sport || 'General'}</td>
                      <td class="py-3 px-4">
                        <span class="px-2.5 py-0.5 rounded text-[11px] font-bold ${
                          r.status === 'Present' ? 'badge-present' : (r.status === 'Leave' || r.status === 'Late') ? 'badge-late' : 'badge-absent'
                        }">
                          ${r.status}
                        </span>
                      </td>
                      <td class="py-3 px-4 text-slate-500">${r.markedBy?.name || 'Head Coach'}</td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      `;
    } catch (err) {
      container.innerHTML = `<div class="p-4 text-sportsRed-600 text-xs">${err.message}</div>`;
    }
  },

  // Head Coach Sub-Tab 3: Attendance List
  async renderStudentAttendanceListTab(container) {
    try {
      const recordsRes = await api.get('/api/attendance?role=student');
      const records = recordsRes.data || [];

      container.innerHTML = `
        <div class="space-y-4">
          <div class="flex items-center justify-between p-4 rounded-2xl bg-white border border-slate-200 shadow-xs">
            <div>
              <h3 class="text-base font-bold text-slate-900 font-display">Student Trainees Attendance (List View)</h3>
        
            </div>
            <span class="text-xs font-bold text-slate-700">Total Logs: ${records.length}</span>
          </div>

          <div class="rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-xs">
            <div class="overflow-x-auto">
              <table class="w-full text-left text-xs">
                <thead class="bg-slate-50 text-slate-700 border-b border-slate-200">
                  <tr>
                    <th class="py-3 px-4 font-bold uppercase">Date</th>
                    <th class="py-3 px-4 font-bold uppercase">Student Name</th>
                    <th class="py-3 px-4 font-bold uppercase">Discipline</th>
                    <th class="py-3 px-4 font-bold uppercase">Status</th>
                    <th class="py-3 px-4 font-bold uppercase">Recorded By</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-slate-100">
                  ${records.length === 0 ? `
                    <tr><td colspan="5" class="py-8 text-center text-slate-400">No student attendance logs found.</td></tr>
                  ` : records.map((r) => `
                    <tr class="hover:bg-slate-50">
                      <td class="py-3 px-4 font-mono font-bold text-slate-900">${mgmtEsc(formatDisplayDate(r.date))}</td>
                      <td class="py-3 px-4 font-bold text-slate-900">${r.targetUserId?.name || 'Student'}</td>
                      <td class="py-3 px-4 text-slate-700 font-medium">${r.sport || r.targetUserId?.sport || 'General'}</td>
                      <td class="py-3 px-4">
                        <span class="px-2.5 py-0.5 rounded text-[11px] font-bold ${
                          r.status === 'Present' ? 'badge-present' : (r.status === 'Leave' || r.status === 'Late') ? 'badge-late' : 'badge-absent'
                        }">
                          ${r.status}
                        </span>
                      </td>
                      <td class="py-3 px-4 text-slate-500">${r.markedBy?.name || 'Coach'}</td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      `;
    } catch (err) {
      container.innerHTML = `<div class="p-4 text-sportsRed-600 text-xs">${err.message}</div>`;
    }
  },

  // Head Coach Sub-Tab 4: Fees List
  async renderHeadCoachFeesListTab(container) {
    try {
      const studentsRes = await api.get('/api/users?role=student');
      const students = studentsRes.data || [];

      container.innerHTML = `
        <div class="space-y-4">
          <div class="flex items-center justify-between p-4 rounded-2xl bg-white border border-slate-200 shadow-xs">
            <div>
              <h3 class="text-base font-bold text-slate-900 font-display">Academy Trainee Fees (List View)</h3>
        
            </div>
            <span class="text-xs text-slate-600 font-semibold">${students.length} Total Enrolled Trainees</span>
          </div>

          <div class="rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-xs">
            <div class="overflow-x-auto">
              <table class="w-full text-left text-xs">
                <thead class="bg-slate-50 text-slate-700 border-b border-slate-200">
                  <tr>
                    <th class="py-3.5 px-4 font-bold uppercase">Student</th>
                    <th class="py-3.5 px-4 font-bold uppercase">Discipline</th>
                    <th class="py-3.5 px-4 font-bold uppercase">Tuition Status</th>
                    <th class="py-3.5 px-4 font-bold uppercase">Kit Status</th>
                    <th class="py-3.5 px-4 font-bold uppercase text-right">Fees Action</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-slate-100">
                  ${students.map((s) => {
                    const tuitionDue = (s.fees?.due || 0);
                    const kitDue = (s.kitFees?.due || 0);
                    return `
                      <tr class="hover:bg-slate-50">
                        <td class="py-3.5 px-4">
                          <div class="flex items-center gap-2">
                            <button onclick="window.openStudentProfileModal('${s._id || s.id}')" title="View Student Profile" class="w-8 h-8 rounded-full bg-brand-50 hover:bg-brand-100 text-brand-700 border border-brand-200 flex items-center justify-center transition shrink-0">
                              <i class="fa-solid fa-id-card text-sm"></i>
                            </button>
                            <div>
                              <div class="font-bold text-slate-900 text-sm">${s.name}</div>
                              <div class="text-[10px] text-slate-500 font-mono">ID: ${s.username}</div>
                            </div>
                          </div>
                        </td>
                        <td class="py-3.5 px-4 text-slate-700 font-semibold">${s.sport || 'General'}</td>
                        <td class="py-3.5 px-4">
                          ${tuitionDue > 0 ? `
                            <span class="px-2.5 py-1 rounded-full bg-red-50 text-sportsRed-600 border border-red-200 font-bold">
                              ₹${tuitionDue.toLocaleString()} Due
                            </span>
                          ` : `
                            <span class="px-2.5 py-1 rounded-full bg-green-50 text-sportsGreen-600 border border-green-200 font-bold">
                              Paid
                            </span>
                          `}
                        </td>
                        <td class="py-3.5 px-4">
                          ${kitDue > 0 ? `
                            <span class="px-2.5 py-1 rounded-full bg-amber-50 text-amber-700 border border-amber-200 font-bold">
                              ₹${kitDue.toLocaleString()} Due
                            </span>
                          ` : `
                            <span class="px-2.5 py-1 rounded-full bg-green-50 text-sportsGreen-600 border border-green-200 font-bold">
                              Paid
                            </span>
                          `}
                        </td>
                        <td class="py-3.5 px-4 text-right">
                          <button onclick="window.fees.openEditFeesModal('${jsStrEsc(s._id || s.id)}', '${jsStrEsc(s.name)}', '${jsStrEsc(s.sport)}', ${s.fees?.total || 0}, ${s.fees?.paid || 0}, ${s.kitFees?.total || 0}, ${s.kitFees?.paid || 0})" class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-orange-50 hover:bg-orange-100 text-brand-700 border border-brand-200 font-bold text-xs transition cursor-pointer shadow-xs">
                            <i class="fa-solid fa-receipt text-brand-600"></i>
                            <span>Fees</span>
                            ${(tuitionDue > 0 || kitDue > 0) ? '<span class="w-2 h-2 rounded-full bg-red-500"></span>' : '<span class="w-2 h-2 rounded-full bg-green-500"></span>'}
                          </button>
                        </td>
                      </tr>
                    `;
                  }).join('')}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      `;
    } catch (err) {
      container.innerHTML = `<div class="p-4 text-sportsRed-600 text-xs">${err.message}</div>`;
    }
  },

  async markAttendance(targetUserId, status, sport) {
    try {
      const date = state.selectedDate;
      await api.post('/api/attendance/coach', { targetUserId, date, status, sport });
      ui.toast(`Recorded coach attendance: ${status}`, 'success');
      await this.loadHeadCoachTabContent();
    } catch (err) {
      ui.toast(err.message || 'Error recording attendance', 'error');
    }
  },

  openAddStudentModal() {
    const form = document.getElementById('form-add-student-hc');
    if (form) form.reset();
    document.getElementById('hc-student-password').value = '';
    document.getElementById('hc-student-total-fee').value = '0';
    document.getElementById('hc-student-paid-fee').value = '0';
    document.getElementById('hc-student-kit-total').value = '0';
    document.getElementById('hc-student-kit-paid').value = '0';
    const today = localISODate();
    document.getElementById('hc-student-enrollment-date').value = today;
    const groupSel = document.getElementById('hc-student-group');
    if (groupSel && slState.group) groupSel.value = slState.group;
    this.updateFeeCalc();
    ui.openModal('modal-add-student-hc');
  },

  updateFeeCalc() {
    const t = Number(document.getElementById("hc-student-total-fee")?.value || 0);
    const p = Number(document.getElementById("hc-student-paid-fee")?.value || 0);
    const kt = Number(document.getElementById("hc-student-kit-total")?.value || 0);
    const kp = Number(document.getElementById("hc-student-kit-paid")?.value || 0);
    const td = Math.max(0, t - p);
    const kd = Math.max(0, kt - kp);
    const totDue = td + kd;
    const totFee = t + kt;
    const totPaid = p + kp;
    let status = "Paid";
    let statusClass = "bg-green-50 text-sportsGreen-700 border-green-200";
    if (totDue > 0 && totPaid > 0) { status = "Partial"; statusClass = "bg-amber-50 text-amber-700 border-amber-200"; }
    else if (totDue > 0 && totPaid === 0) { status = "Unpaid"; statusClass = "bg-red-50 text-sportsRed-700 border-red-200"; }
    const tuitionDueEl = document.getElementById("hc-tuition-due");
    if (tuitionDueEl) tuitionDueEl.textContent = "₹" + td.toLocaleString("en-IN");
    const kitDueEl = document.getElementById("hc-kit-due");
    if (kitDueEl) kitDueEl.textContent = "₹" + kd.toLocaleString("en-IN");
    const statusEl = document.getElementById("hc-fee-status");
    if (statusEl) { statusEl.textContent = status; statusEl.className = "px-2 py-0.5 rounded-full border " + statusClass; }
  },

  async handleAddStudentSubmit(e) {

    e.preventDefault();
    try {
      const username = document.getElementById('hc-student-username').value.trim();
      const password = document.getElementById('hc-student-password').value;
      const name = document.getElementById('hc-student-name').value.trim();
      const phone = document.getElementById('hc-student-phone').value.trim();
      const sport = document.getElementById('hc-student-sport').value;
      const parentName = document.getElementById('hc-student-parent').value.trim();
      const address = document.getElementById('hc-student-address').value.trim();
      const dateOfBirth = document.getElementById('hc-student-dob').value || null;
      const gender = document.getElementById('hc-student-gender').value;
      const sportLevel = document.getElementById('hc-student-sport-level').value;
      const email = document.getElementById('hc-student-email').value.trim();
      const status = document.getElementById('hc-student-status').value;
      const kitType = document.getElementById('hc-student-kit-type').value;
      const assignedCoach = document.getElementById('hc-student-coach').value.trim();
      const enrollmentDate = document.getElementById('hc-student-enrollment-date').value || null;
      const bio = document.getElementById('hc-student-bio').value.trim();
      const paymentDate = document.getElementById('hc-student-payment-date').value || null;
      const paymentMode = document.getElementById('hc-student-payment-mode').value;

      const totalFee = Number(document.getElementById('hc-student-total-fee').value || 0);
      const paidFee = Number(document.getElementById('hc-student-paid-fee').value || 0);
      const kitTotal = Number(document.getElementById('hc-student-kit-total').value || 0);
      const kitPaid = Number(document.getElementById('hc-student-kit-paid').value || 0);
      const trainingGroup = document.getElementById('hc-student-group') ? document.getElementById('hc-student-group').value : '';
      const batch = document.getElementById('hc-student-batch') ? document.getElementById('hc-student-batch').value : '';
      const monthlyFee = document.getElementById('hc-student-monthly-fee') ? Number(document.getElementById('hc-student-monthly-fee').value || 0) : 0;
      const additionalSports = [...document.querySelectorAll('.hc-extra-sport:checked')].map((el) => el.value);

      const payload = {
        username,
        password,
        name,
        sport,
        batch,
        enrollments: makeStudentEnrollments(sport, trainingGroup, sportLevel, additionalSports),
        phone,
         contactNumbers: phone,
         contactNumber: phone,
        email,
        parentName,
        address,
        dateOfBirth,
        gender,
        sportLevel,
        status,
        kitType,
        assignedCoach,
        trainingGroup,
        monthlyFee,
        enrollmentDate,
        bio,
        fees: {
          total: totalFee,
          paid: paidFee,
          due: Math.max(0, totalFee - paidFee),
          paymentMethod: paymentMode,
          paymentDate: paymentDate || ''
        },
        kitFees: {
          total: kitTotal,
          paid: kitPaid,
          due: Math.max(0, kitTotal - kitPaid),
          paymentMethod: paymentMode,
          paymentDate: paymentDate || ''
        }
      };

      const res = await api.post('/api/students', payload);
      if (trainingGroup) slState.group = trainingGroup;
      ui.toast(`Trainee "${res.student?.name || name}" enrolled into ${res.student?.sport || sport}!`, 'success');
      ui.closeModal('modal-add-student-hc');
      e.target.reset();

      // Switch to student_grid view or refresh current view
      state.selectedSportFilter = sport;
      if (state.headCoachTab === 'student_grid' || state.headCoachTab === 'fees_list') {
        await headCoach.loadHeadCoachTabContent();
      } else if (state.user?.role === 'head_coach') {
        headCoach.switchTab('student_grid');
      } else if (document.getElementById('sl-list')) {
        // Admin app-page student list: refresh in place so the new student
        // appears immediately without a page reload.
        await router.loadStudentList(true);
      }
    } catch (err) {
      ui.toast(err.message || 'Error enrolling student', 'error');
    }
  }
};

window.headCoach = headCoach;
window.hcRecalcFees = function() {
  if (window.headCoach && typeof window.headCoach.updateFeeCalc === 'function') window.headCoach.updateFeeCalc();
};

window.openAddStudentModal = function() {
  if (window.headCoach && typeof window.headCoach.openAddStudentModal === 'function') {
    window.headCoach.openAddStudentModal();
  }
};

// -------------------------------------------------------------
// 8. Admin Domain Controller (Admin Logo Upload & Management)
// -------------------------------------------------------------
const admin = {
  // Admin only logo upload handler
  async handleAdminLogoUpload(event) {
    const file = event.target.files && event.target.files[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      ui.toast('Please select a valid image file (PNG, JPG, SVG, WebP)', 'error');
      return;
    }

    const reader = new FileReader();
    reader.onload = async (e) => {
      const dataUrl = e.target.result;
      try {
        ui.showLoading();
        // Save to server via Admin-only endpoint
        const res = await api.post('/api/academy-logo', { logoUrl: dataUrl });
        if (res.success) {
          localStorage.setItem('vsa_custom_logo', dataUrl);
          ui.applyCustomLogo(dataUrl);

          const cmsPreview = document.getElementById('cms-logo-preview');
          if (cmsPreview) {
            cmsPreview.outerHTML = `<img id="cms-logo-preview" src="${dataUrl}" class="w-full h-full object-contain p-1" />`;
          }

          ui.toast('Academy official logo uploaded and saved successfully!', 'success');
        }
      } catch (err) {
        ui.toast(err.message || 'Failed to save academy logo', 'error');
      } finally {
        ui.hideLoading();
      }
    };
    reader.readAsDataURL(file);
  },

  renderUserRow(u) {
    const roleColors = {
      admin: 'bg-red-50 text-sportsRed-700 border-red-200',
      head_coach: 'bg-blue-50 text-blue-700 border-blue-200',
      coach: 'bg-emerald-50 text-emerald-700 border-emerald-200',
      student: 'bg-purple-50 text-purple-700 border-purple-200'
    };

    const extraDetail =
      u.role === 'student'
        ? `Tuition Due: ₹${u.fees?.due || 0} | Kit Due: ₹${u.kitFees?.due || 0}`
        : u.role === 'coach' || u.role === 'head_coach'
        ? `Salary: ₹${u.coachSalary?.amount || 0} (${u.coachSalary?.status || 'Pending'})`
        : 'Superuser Access';

    return `
      <tr class="hover:bg-slate-50">
        <td class="py-3.5 px-4 font-mono font-bold text-slate-900">${u.username}</td>
        <td class="py-3.5 px-4 font-bold text-slate-900">${u.name}</td>
        <td class="py-3.5 px-4">
          <span class="px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase border ${roleColors[u.role] || 'bg-slate-100 text-slate-700'}">
            ${u.role}
          </span>
        </td>
        <td class="py-3.5 px-4 text-slate-700 font-semibold">${u.sport || '—'}</td>
        <td class="py-3.5 px-4 text-slate-500">${u.phone || '—'}</td>
        <td class="py-3.5 px-4 text-slate-600 font-mono text-[11px] font-semibold">${extraDetail}</td>
      </tr>
    `;
  },

  filterUsers(role) {
    const tbody = document.getElementById('users-table-body');
    if (!tbody) return;

    const filtered = role === 'all'
      ? state.usersList
      : state.usersList.filter((u) => u.role === role);

    tbody.innerHTML = filtered.map((u) => this.renderUserRow(u)).join('');
  },

  onRoleChange(val) {
    const studentSec = document.getElementById('section-student-fees');
    const coachSec = document.getElementById('section-coach-salary');

    if (val === 'student') {
      if (studentSec) studentSec.classList.remove('hidden');
      if (coachSec) coachSec.classList.add('hidden');
    } else {
      if (studentSec) studentSec.classList.add('hidden');
      if (coachSec) coachSec.classList.remove('hidden');
    }
  },

  async handleAddUserSubmit(e) {
    e.preventDefault();
    try {
      const role = document.getElementById('new-user-role').value;
      const username = document.getElementById('new-user-username').value;
      const password = document.getElementById('new-user-password').value;
      const name = document.getElementById('new-user-name').value;
      const phone = document.getElementById('new-user-phone').value;
      const dob = document.getElementById('new-user-dob') ? document.getElementById('new-user-dob').value : '';
      const gender = document.getElementById('new-user-gender') ? document.getElementById('new-user-gender').value : '';
      const parentName = document.getElementById('new-user-parent') ? document.getElementById('new-user-parent').value : '';
      const contactNumbers = document.getElementById('new-user-contact-numbers') ? document.getElementById('new-user-contact-numbers').value : '';
      const address = document.getElementById('new-user-address') ? document.getElementById('new-user-address').value : '';
      const sport = document.getElementById('new-user-sport').value;
      const trainingGroup = document.getElementById('new-user-group') ? document.getElementById('new-user-group').value : '';
      const batch = document.getElementById('new-user-batch') ? document.getElementById('new-user-batch').value : '';
      const monthlyFee = document.getElementById('new-user-monthly-fee') ? Number(document.getElementById('new-user-monthly-fee').value || 0) : 0;

      const body = {
        role,
        username,
        password,
        name,
        phone,
        contactNumbers,
        contactNumber: contactNumbers,
        parentName,
        address,
        dateOfBirth: dob || null,
        gender,
        sport,
        batch
      };

      if (role === 'student') {
        const total = Number(document.getElementById('new-user-total-fee').value || 0);
        const paid = Number(document.getElementById('new-user-paid-fee').value || 0);
        body.fees = { total, paid, due: total - paid };
        body.trainingGroup = trainingGroup;
        body.monthlyFee = monthlyFee;

        const kitTotal = Number(document.getElementById('new-user-kit-total').value || 0);
        const kitPaid = Number(document.getElementById('new-user-kit-paid').value || 0);
        body.kitFees = { total: kitTotal, paid: kitPaid, due: kitTotal - kitPaid };
      } else {
        const amount = Number(document.getElementById('new-coach-salary').value || 0);
        const status = document.getElementById('new-coach-status').value || 'Pending';
        body.coachSalary = { amount, status };
      }

      const res = await api.post('/api/users', body);
      ui.toast(`User "${res.user.name}" created successfully!`, 'success');
      ui.closeModal('modal-add-user');
      e.target.reset();

      if (state.currentTab === 'users' || state.currentTab === 'overview') {
        router.loadAdminTabData();
      }
    } catch (err) {
      ui.toast(err.message || 'Error creating user', 'error');
    }
  },

  async toggleAttendanceRole(role) {
    const btnStudents = document.getElementById('att-tab-students');
    const btnCoaches = document.getElementById('att-tab-coaches');

    if (role === 'student') {
      btnStudents.className = 'px-4 py-1.5 rounded-xl text-xs font-bold bg-brand-600 text-white shadow-xs transition cursor-pointer';
      btnCoaches.className = 'px-4 py-1.5 rounded-xl text-xs font-bold bg-slate-100 text-slate-700 hover:bg-slate-200 transition cursor-pointer';
    } else {
      btnCoaches.className = 'px-4 py-1.5 rounded-xl text-xs font-bold bg-brand-600 text-white shadow-xs transition cursor-pointer';
      btnStudents.className = 'px-4 py-1.5 rounded-xl text-xs font-bold bg-slate-100 text-slate-700 hover:bg-slate-200 transition cursor-pointer';
    }

    await this.loadAttendanceLogs(role, state.selectedDate);
  },

  async changeAttendanceDate(newDate) {
    state.selectedDate = newDate;
    const isCoach = document.getElementById('att-tab-coaches')?.classList.contains('bg-brand-600');
    await this.loadAttendanceLogs(isCoach ? 'coach' : 'student', newDate);
  },

  async loadAttendanceLogs(role, date) {
    const container = document.getElementById('admin-attendance-records-container');
    if (!container) return;

    try {
      const [recordsRes, usersRes] = await Promise.all([
        api.get(`/api/attendance?role=${role}&date=${date}`),
        api.get(`/api/users?role=${role}`)
      ]);

      const records = recordsRes.data || [];
      const users = usersRes.data || [];

      container.innerHTML = `
        <div class="rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-xs">
          <table class="w-full text-left text-xs">
            <thead class="bg-slate-50 text-slate-700 border-b border-slate-200">
              <tr>
                <th class="py-3 px-4 font-bold uppercase">${role === 'student' ? 'Student' : 'Coach'} Name</th>
                <th class="py-3 px-4 font-bold uppercase">Discipline</th>
                <th class="py-3 px-4 font-bold uppercase">Status for ${mgmtEsc(formatDisplayDate(date))}</th>
                <th class="py-3 px-4 font-bold uppercase text-right">Quick Mark</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100">
              ${users.map((u) => {
                const rec = records.find((r) => (r.targetUserId?._id || r.targetUserId) === (u._id || u.id));
                const currentStatus = rec ? rec.status : 'Unmarked';
                return `
                  <tr class="hover:bg-slate-50">
                    <td class="py-3.5 px-4">
                      <div class="font-bold text-slate-900">${u.name}</div>
                      <div class="text-[10px] text-slate-500 font-mono">ID: ${u.username}</div>
                    </td>
                    <td class="py-3.5 px-4 text-slate-700 font-semibold">${u.sport || '—'}</td>
                    <td class="py-3.5 px-4">
                      <span class="px-2.5 py-1 rounded-full text-xs font-bold ${
                        currentStatus === 'Present' ? 'badge-present' : currentStatus === 'Absent' ? 'badge-absent' : 'bg-slate-100 text-slate-600'
                      }">
                        ${currentStatus === 'Present' || currentStatus === 'Absent' ? currentStatus : 'Unmarked'}
                      </span>
                    </td>
                    <td class="py-3.5 px-4 text-right">
                      <div class="inline-flex gap-1.5">
                        <button onclick="window.admin.quickMarkAttendance('${role}', '${jsStrEsc(u._id || u.id)}', '${date}', 'Present', '${jsStrEsc(u.sport)}')" class="px-2.5 py-1 rounded text-[11px] font-bold bg-green-50 text-sportsGreen-700 hover:bg-sportsGreen-600 hover:text-white border border-green-200 transition cursor-pointer">P</button>
                        <button onclick="window.admin.quickMarkAttendance('${role}', '${jsStrEsc(u._id || u.id)}', '${date}', 'Absent', '${jsStrEsc(u.sport)}')" class="px-2.5 py-1 rounded text-[11px] font-bold bg-red-50 text-sportsRed-700 hover:bg-sportsRed-600 hover:text-white border border-red-200 transition cursor-pointer">A</button>
                        <button onclick="window.admin.quickMarkAttendance('${role}', '${jsStrEsc(u._id || u.id)}', '${date}', 'Leave', '${jsStrEsc(u.sport)}')" class="px-2.5 py-1 rounded text-[11px] font-bold bg-amber-50 text-amber-700 hover:bg-amber-600 hover:text-white border border-amber-200 transition cursor-pointer">L</button>
                      </div>
                    </td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>
      `;
    } catch (err) {
      container.innerHTML = `<div class="p-6 text-sportsRed-600 text-xs font-semibold">${err.message}</div>`;
    }
  },

  async quickMarkAttendance(role, targetUserId, date, status, sport) {
    try {
      const endpoint = role === 'student' ? '/api/attendance/student' : '/api/attendance/coach';
      await api.post(endpoint, { targetUserId, date, status, sport });
      ui.toast(`Marked ${status} for ${date}`, 'success');
      await this.loadAttendanceLogs(role, date);
    } catch (err) {
      ui.toast(err.message || 'Error marking attendance', 'error');
    }
  },

  openEditSalaryModal(id, name, sport, amount, status) {
    document.getElementById('edit-salary-coach-id').value = id;
    document.getElementById('edit-salary-coach-name').textContent = name;
    document.getElementById('edit-salary-coach-sport').textContent = sport;
    document.getElementById('edit-salary-amount').value = amount;
    document.getElementById('edit-salary-status').value = status;
    ui.openModal('modal-edit-salary');
  },

  async handleEditSalarySubmit(e) {
    e.preventDefault();
    try {
      const id = document.getElementById('edit-salary-coach-id').value;
      const amount = Number(document.getElementById('edit-salary-amount').value);
      const status = document.getElementById('edit-salary-status').value;

      await api.put(`/api/coaches/${id}/salary`, { amount, status });
      ui.toast('Coach salary updated successfully!', 'success');
      ui.closeModal('modal-edit-salary');
      router.loadAdminTabData();
    } catch (err) {
      ui.toast(err.message || 'Error updating salary', 'error');
    }
  },

  archiveSearchTimeout: null,

  setArchiveView(view) {
    state.archiveView = view;
    const container = document.getElementById('admin-tab-content');
    if (container && state.currentTab === 'archive') {
      this.renderAdminArchiveTab(container);
    }
  },

  openArchiveDetails(record) {
    const modal = document.createElement('div');
    modal.className = 'fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 sm:p-4 backdrop-blur-sm';
    modal.onclick = function (e) {
      if (e.target === modal) modal.remove();
    };
    const archivedDate = record.archivedAt ? new Date(record.archivedAt).toLocaleDateString('en-IN') : '—';
    modal.innerHTML = `
      <div class="bg-white rounded-2xl w-full max-w-4xl max-h-[95vh] relative shadow-2xl student-profile-modal-card">
        <button class="absolute top-4 right-4 w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 flex items-center justify-center text-slate-600 hover:text-slate-900 transition z-10" onclick="this.closest('.fixed').remove()">
          <i class="fa-solid fa-xmark"></i>
        </button>
        <div class="p-6 sm:p-8 border-b border-slate-200 student-profile-modal-head">
          <div class="flex items-center gap-4">
            <div class="w-16 h-16 rounded-full bg-gradient-to-br from-brand-100 to-brand-200 flex items-center justify-center border-4 border-white shadow-lg">
              <i class="fa-solid fa-user-graduate text-2xl text-brand-600"></i>
            </div>
            <div>
              <h2 class="text-2xl sm:text-3xl font-black text-slate-900 font-display">${record.studentName || 'N/A'}</h2>
              <p class="text-sm text-slate-500 font-semibold">Student Historical Archive Record</p>
            </div>
          </div>
        </div>
        <div class="p-6 sm:p-8 space-y-6 student-profile-modal-body">
          <section>
            <h3 class="text-lg font-bold text-slate-900 mb-3 flex items-center gap-2"><i class="fa-solid fa-id-card text-brand-600"></i> PERSONAL DETAILS</h3>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div class="p-4 rounded-xl bg-slate-50 border border-slate-200"><p class="text-xs text-slate-500 font-semibold mb-1">Student Name</p><p class="text-sm text-slate-900 font-bold">${record.studentName || '—'}</p></div>
              <div class="p-4 rounded-xl bg-slate-50 border border-slate-200"><p class="text-xs text-slate-500 font-semibold mb-1">Student ID</p><p class="text-sm text-slate-900 font-mono">${record._id || record.id || '—'}</p></div>
              <div class="p-4 rounded-xl bg-slate-50 border border-slate-200"><p class="text-xs text-slate-500 font-semibold mb-1">Date of Birth</p><p class="text-sm text-slate-900 font-bold">${record.dateOfBirth || '—'}</p></div>
              <div class="p-4 rounded-xl bg-slate-50 border border-slate-200"><p class="text-xs text-slate-500 font-semibold mb-1">Gender</p><p class="text-sm text-slate-900 font-bold">${record.gender || '—'}</p></div>
              <div class="p-4 rounded-xl bg-slate-50 border border-slate-200 sm:col-span-2"><p class="text-xs text-slate-500 font-semibold mb-1">Sport Selected</p><p class="text-sm text-slate-900 font-bold">${record.sportsSelected || 'General'}</p></div>
            </div>
          </section>
          <section>
            <h3 class="text-lg font-bold text-slate-900 mb-3 flex items-center gap-2"><i class="fa-solid fa-users text-brand-600"></i> PARENT / GUARDIAN DETAILS</h3>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div class="p-4 rounded-xl bg-slate-50 border border-slate-200 sm:col-span-2"><p class="text-xs text-slate-500 font-semibold mb-1">Parent / Guardian Name</p><p class="text-sm text-slate-900 font-bold">${record.parentName || '—'}</p></div>
              <div class="p-4 rounded-xl bg-slate-50 border border-slate-200 sm:col-span-2"><p class="text-xs text-slate-500 font-semibold mb-1">Contact Numbers</p><p class="text-sm text-slate-900 font-mono whitespace-pre-wrap">${record.contactNumber || '—'}</p></div>
            </div>
          </section>
          <section>
            <h3 class="text-lg font-bold text-slate-900 mb-3 flex items-center gap-2"><i class="fa-solid fa-location-dot text-brand-600"></i> RESIDENTIAL DETAILS</h3>
            <div class="p-4 rounded-xl bg-slate-50 border border-slate-200"><p class="text-xs text-slate-500 font-semibold mb-1">Complete Residential Address</p><p class="text-sm text-slate-900 leading-relaxed whitespace-pre-wrap">${record.permanentAddress || '—'}</p></div>
          </section>
          <section>
            <h3 class="text-lg font-bold text-slate-900 mb-3 flex items-center gap-2"><i class="fa-solid fa-school text-brand-600"></i> ACADEMY DETAILS</h3>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div class="p-4 rounded-xl bg-slate-50 border border-slate-200"><p class="text-xs text-slate-500 font-semibold mb-1">Joining / Enrollment Date</p><p class="text-sm text-slate-900 font-bold">${record.enrollmentDate || '—'}</p></div>
              <div class="p-4 rounded-xl bg-slate-50 border border-slate-200"><p class="text-xs text-slate-500 font-semibold mb-1">Archived Date</p><p class="text-sm text-slate-900 font-bold">${archivedDate}</p></div>
              <div class="p-4 rounded-xl bg-slate-50 border border-slate-200 sm:col-span-2"><p class="text-xs text-slate-500 font-semibold mb-1">Previous Coach (if available)</p><p class="text-sm text-slate-900 font-bold">${record.previousCoach || record.coach || '—'}</p></div>
            </div>
          </section>
        </div>
        <div class="p-6 border-t border-slate-200 flex justify-end">
          <button onclick="this.closest('.fixed').remove()" class="px-6 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-sm">Close</button>
        </div>
      </div>
    `;
    document.body.appendChild(modal);
  },

  onArchiveSearchInput(event) {
    clearTimeout(this.archiveSearchTimeout);
    const term = event.target.value;
    this.archiveSearchTimeout = setTimeout(() => {
      this.loadArchiveRecords(term);
    }, 200);
  },

  async loadArchiveRecords(query = '') {
    const container = document.getElementById('archive-data-container');
    const countBadge = document.getElementById('archive-count-badge');
    try {
      const url = query && query.trim() !== ''
        ? `/api/archive-students?search=${encodeURIComponent(query.trim())}`
        : '/api/archive-students';
      const res = await api.get(url);
      const records = res.data || [];

      if (countBadge) {
        countBadge.textContent = `${records.length} Archived Records`;
      }

      if (!container) return;

      if (records.length === 0) {
        container.innerHTML = `
          <div class="p-12 text-center text-slate-400 bg-white rounded-2xl border border-slate-200">
            <i class="fa-solid fa-box-open text-3xl text-slate-300 mb-2"></i>
            <p class="font-medium text-slate-600">No archived records matching "${query}".</p>
            <p class="text-[11px] text-slate-400 mt-1">Try another search term or clear the filter.</p>
          </div>
        `;
        return;
      }

      if (state.archiveView === 'card') {
        container.innerHTML = `
          <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            ${records.map((r) => `
              <div class="p-5 rounded-2xl bg-white border border-slate-200 shadow-xs hover:border-brand-300 transition">
                <div class="flex items-start justify-between mb-3">
                  <div>
                    <h4 class="font-bold text-slate-900">${r.studentName || '—'}</h4>
                    <p class="text-xs text-brand-700 font-semibold">${r.sportsSelected || 'General'}</p>
                  </div>
                  <span class="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[10px] font-bold">${r.gender || '—'}</span>
                </div>
                <div class="space-y-2 text-xs text-slate-600">
                  <div class="flex items-center gap-2"><i class="fa-solid fa-phone text-brand-600 w-4"></i><span class="font-mono">${r.contactNumber || '—'}</span></div>
                  <div class="flex items-center gap-2"><i class="fa-solid fa-calendar-day text-brand-600 w-4"></i><span>Enrollment: ${r.enrollmentDate || '—'}</span></div>
                  <div class="flex items-center gap-2"><i class="fa-solid fa-user-tie text-brand-600 w-4"></i><span>Parent: ${r.parentName || '—'}</span></div>
                </div>
                <button onclick='window.admin.openArchiveDetails(${JSON.stringify(r).replace(/'/g, "&#39;")})' class="w-full mt-4 px-3 py-2 rounded-lg bg-brand-600 hover:bg-brand-500 text-white text-xs font-bold transition flex items-center justify-center gap-2">
                  <i class="fa-solid fa-eye"></i> View Details
                </button>
                ${r.source === 'student-archive' ? `<button type="button" onclick="window.admin.restoreStudent('${mgmtEsc(r._id)}')" class="w-full mt-2 px-3 py-2 rounded-lg bg-green-50 hover:bg-green-100 text-green-800 text-xs font-bold border border-green-200"><i class="fa-solid fa-rotate-left mr-1"></i> Restore Student</button>` : ''}
              </div>
            `).join('')}
          </div>
        `;
        return;
      }

      container.innerHTML = `
        <div class="rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-xs">
          <div class="overflow-x-auto">
            <table class="w-full text-left text-xs">
              <thead class="bg-slate-50 text-slate-700 border-b border-slate-200">
                <tr>
                  <th class="py-3.5 px-4 font-bold uppercase">Student Name</th>
                  <th class="py-3.5 px-4 font-bold uppercase">Sport</th>
                  <th class="py-3.5 px-4 font-bold uppercase">Date of Birth</th>
                  <th class="py-3.5 px-4 font-bold uppercase">Gender</th>
                  <th class="py-3.5 px-4 font-bold uppercase">Parent / Guardian</th>
                  <th class="py-3.5 px-4 font-bold uppercase">Contact Number</th>
                  <th class="py-3.5 px-4 font-bold uppercase">Enrollment Date</th>
                  <th class="py-3.5 px-4 font-bold uppercase">Action</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-100">
                ${records.map((r) => {
                  const sportBadge = admin.getArchiveSportBadge(r.sportsSelected);
                  return `
                    <tr class="hover:bg-slate-50 transition">
                      <td class="py-3.5 px-4 font-bold text-slate-900">${r.studentName || '—'}</td>
                      <td class="py-3.5 px-4">
                        <span class="px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${sportBadge}">
                          ${r.sportsSelected || 'General'}
                        </span>
                      </td>
                      <td class="py-3.5 px-4 text-slate-700 font-mono">${r.dateOfBirth || '—'}</td>
                      <td class="py-3.5 px-4 text-slate-700">${r.gender || '—'}</td>
                      <td class="py-3.5 px-4 text-slate-700">${r.parentName || '—'}</td>
                      <td class="py-3.5 px-4 font-mono text-slate-700">${r.contactNumber || '—'}</td>
                      <td class="py-3.5 px-4 font-mono text-slate-700">${r.enrollmentDate || '—'}</td>
                      <td class="py-3.5 px-4">
                        <button onclick='window.admin.openArchiveDetails(${JSON.stringify(r).replace(/'/g, "&#39;")})' class="px-3 py-1.5 rounded-lg bg-brand-50 hover:bg-brand-100 text-brand-700 text-xs font-bold border border-brand-200 transition flex items-center gap-1.5">
                          <i class="fa-solid fa-eye"></i> View Details
                        </button>
                        ${r.source === 'student-archive' ? `<button type="button" onclick="window.admin.restoreStudent('${mgmtEsc(r._id)}')" class="ml-2 px-3 py-1.5 rounded-lg bg-green-50 hover:bg-green-100 text-green-800 text-xs font-bold border border-green-200"><i class="fa-solid fa-rotate-left mr-1"></i> Restore</button>` : ''}
                      </td>
                    </tr>
                  `;
                }).join('')}
              </tbody>
            </table>
          </div>
        </div>
      `;
    } catch (err) {
      if (container) {
        container.innerHTML = `<div class="p-6 text-center text-sportsRed-600 font-semibold bg-white rounded-2xl border border-slate-200">${err.message}</div>`;
      }
    }
  },

  async restoreStudent(id) {
    if (state.user?.role !== 'admin' && state.user?.role !== 'head_coach') {
      ui.toast('Only Admin or Head Coach can restore students.', 'error');
      return;
    }
    if (!confirm('Restore this student to the active roster?')) return;
    try {
      const res = await api.post(`/api/students/${encodeURIComponent(id)}/restore`, {});
      ui.toast(res.message || 'Student restored.', 'success');
      await this.loadArchiveRecords(document.getElementById('archive-search-input')?.value || '');
      if (document.getElementById('sl-list')) await window.router.loadStudentList(state.user.role !== 'coach');
    } catch (err) {
      ui.toast(err.message || 'Could not restore student.', 'error');
    }
  },

  getArchiveSportBadge(sport = '') {
    const lower = (sport || '').toLowerCase();
    if (lower.includes('skating')) return 'bg-orange-50 text-orange-700 border-orange-200';
    if (lower.includes('archery')) return 'bg-amber-50 text-amber-700 border-amber-200';
    if (lower.includes('football')) return 'bg-green-50 text-sportsGreen-700 border-green-200';
    if (lower.includes('silambam')) return 'bg-red-50 text-sportsRed-700 border-red-200';
    if (lower.includes('yoga')) return 'bg-teal-50 text-teal-700 border-teal-200';
    if (lower.includes('fitness')) return 'bg-rose-50 text-rose-700 border-rose-200';
    if (lower.includes('shuttle')) return 'bg-blue-50 text-blue-700 border-blue-200';
    if (lower.includes('chess')) return 'bg-purple-50 text-purple-700 border-purple-200';
    return 'bg-slate-100 text-slate-700 border-slate-200';
  },

  openAddArchiveModal() {
    const form = document.getElementById('form-add-archive');
    if (form) form.reset();
    ui.openModal('modal-add-archive');
  },

  async handleAddArchiveSubmit(e) {
    e.preventDefault();
    try {
      const studentName = document.getElementById('arch-student-name').value.trim();
      const sportsSelected = document.getElementById('arch-sports-selected').value.trim() || 'General';
      const dateOfBirth = document.getElementById('arch-dob').value.trim() || null;
      const gender = document.getElementById('arch-gender').value;
      const enrollmentDate = document.getElementById('arch-enrollment-date').value.trim() || null;
      const parentName = document.getElementById('arch-parent-name').value.trim() || null;
      const contactNumber = document.getElementById('arch-contact').value.trim() || null;
      const permanentAddress = document.getElementById('arch-address').value.trim() || null;

      const res = await api.post('/api/archive-students', {
        studentName,
        sportsSelected,
        dateOfBirth,
        gender,
        enrollmentDate,
        parentName,
        contactNumber,
        permanentAddress
      });

      ui.toast(res.message || 'Archived record created successfully!', 'success');
      ui.closeModal('modal-add-archive');
      e.target.reset();
      await this.loadArchiveRecords();
    } catch (err) {
      ui.toast(err.message || 'Error saving archive entry', 'error');
    }
  }
};

window.admin = admin;

// -------------------------------------------------------------
// 9. CMS Editor Controller
// -------------------------------------------------------------
const cms = {
  addScheduleRow() {
    const list = document.getElementById('cms-schedule-list');
    if (!list) return;

    const row = document.createElement('div');
    row.className = 'grid grid-cols-4 gap-2 items-center p-2 rounded-xl bg-slate-50 border border-slate-200 text-xs';
    row.innerHTML = `
      <input type="text" value="Monday" placeholder="Day" class="cms-sched-day px-2 py-1.5 rounded bg-white border border-slate-300 text-slate-900" />
      <input type="text" value="Silambam" placeholder="Sport" class="cms-sched-sport px-2 py-1.5 rounded bg-white border border-slate-300 text-slate-900" />
      <input type="text" value="05:00 PM - 07:00 PM" placeholder="Time Slot" class="cms-sched-time px-2 py-1.5 rounded bg-white border border-slate-300 text-slate-900" />
      <div class="flex items-center gap-2">
        <input type="text" value="Karthik Raja" placeholder="Coach Name" class="cms-sched-coach w-full px-2 py-1.5 rounded bg-white border border-slate-300 text-slate-900" />
        <button type="button" onclick="this.closest('.grid').remove()" class="text-sportsRed-600 hover:text-sportsRed-700 p-1 cursor-pointer"><i class="fa-solid fa-trash"></i></button>
      </div>
    `;
    list.appendChild(row);
  },

  async handleSave(e) {
    e.preventDefault();
    try {
      const startedYear = document.getElementById('cms-startedYear').value;
      const aboutText = document.getElementById('cms-aboutText').value;
      const sportsAvailable = document.getElementById('cms-sports').value.split(',').map((s) => s.trim()).filter(Boolean);

      const scheduleDays = Array.from(document.querySelectorAll('.cms-sched-day')).map((el) => el.value);
      const scheduleSports = Array.from(document.querySelectorAll('.cms-sched-sport')).map((el) => el.value);
      const scheduleTimes = Array.from(document.querySelectorAll('.cms-sched-time')).map((el) => el.value);
      const scheduleCoaches = Array.from(document.querySelectorAll('.cms-sched-coach')).map((el) => el.value);

      const weeklySchedule = scheduleDays.map((day, i) => ({
        day,
        sport: scheduleSports[i] || 'General',
        time: scheduleTimes[i] || '06:00 AM - 08:00 AM',
        coach: scheduleCoaches[i] || 'Coach'
      }));

      const payload = {
        startedYear,
        aboutText,
        sportsAvailable,
        weeklySchedule
      };

      const res = await api.put('/api/academy-info', payload);
      state.academyInfo = res.data;
      ui.toast('CMS details saved and published successfully!', 'success');
    } catch (err) {
      ui.toast(err.message || 'Error updating CMS', 'error');
    }
  }
};

window.cms = cms;

// Close modals when clicking backdrop or pressing Escape
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    [
      'modal-login',
      'modal-add-user',
      'modal-add-student-hc',
      'modal-add-archive',
      'modal-edit-fees',
      'modal-edit-salary',
      'modal-record-payment',
      'modal-fee-history'
    ].forEach((id) => {
      ui.closeModal(id);
    });
    router.closeEditStudentModal();
    router.closeDeleteStudentModal();
    router.closeAttendanceHistoryModal();
  }
});

// -------------------------------------------------------------
// 9. Management Pages: Full Attendance & Fees Lists
//    (Admin / Head Coach / Coach — complete student lists, not summaries)
// -------------------------------------------------------------
const MGMT_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const mgmtState = {
  meta: null,
  att: {
    sport: '', batchChoice: '', group: '', batch: '', date: localISODate(),
    students: [], marks: {}, loaded: false, history: [], matrixExport: null,
    histMonth: localISODate().slice(0, 7), histSport: '', histGroup: '', histBatch: '', histSearch: '',
    histMonthNum: new Date().getMonth() + 1, histYear: new Date().getFullYear(), defaultsApplied: false
  },
  fees: {
    sport: '', group: '', batch: 'All', year: new Date().getFullYear(), month: new Date().getMonth() + 1, search: '',
    rows: [], page: 1, pageSize: 10, receiptData: new Map(), detailStudentId: null, detailYear: new Date().getFullYear(), defaultsApplied: false
  }
};

function mgmtEsc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function mgmtMoney(n) {
  return '₹' + Number(n || 0).toLocaleString('en-IN');
}
function mgmtStudentId(s) {
  return s._id || s.id;
}
function mgmtPill(status) {
  const map = {
    Present: 'mg-pill-present', Paid: 'mg-pill-paid', Absent: 'mg-pill-absent',
    Leave: 'mg-pill-late', Late: 'mg-pill-late', 'Partially Paid': 'mg-pill-partial', Pending: 'mg-pill-pending'
  };
  return `<span class="mg-pill ${map[status] || 'mg-pill-unmarked'}">${mgmtEsc(status)}</span>`;
}
function mgmtQs(params) {
  const q = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => { if (v !== undefined && v !== null && v !== '') q.set(k, v); });
  return q.toString();
}

// -------------------------------------------------------------
// Training groups: schedule-based organisation (replaces the old batch
// system). Schedules are configurable by Admin via /api/schedules; the
// fallback mirrors the server defaults if the request fails.
// -------------------------------------------------------------
const TRAINING_GROUP_FALLBACK = [
  { group: 'archery', label: 'Archery', sport: 'Archery', days: [5, 6], daysLabel: 'Friday & Saturday', startTime: '17:30', endTime: '19:00', timeLabel: '5:30 PM \u2013 7:00 PM', allowMakeup: false },
  { group: 'skating-juniors', label: 'Skating Juniors', sport: 'Roller Skating', days: [1, 2], daysLabel: 'Monday & Tuesday', startTime: '17:30', endTime: '19:00', timeLabel: '5:30 PM \u2013 7:00 PM', allowMakeup: false },
  { group: 'silambam', label: 'Silambam', sport: 'Silambam', days: [5, 6], daysLabel: 'Friday & Saturday', startTime: '17:30', endTime: '19:00', timeLabel: '5:30 PM \u2013 7:00 PM', allowMakeup: false },
  { group: 'skating-seniors', label: 'Skating Seniors', sport: 'Roller Skating', days: [3, 4], daysLabel: 'Wednesday & Thursday', startTime: '17:30', endTime: '19:30', timeLabel: '5:30 PM \u2013 7:30 PM', allowMakeup: false }
];
let trainingSchedulesCache = null;
async function loadTrainingSchedules(force = false) {
  if (trainingSchedulesCache && !force) return trainingSchedulesCache;
  try {
    const res = await api.get('/api/schedules');
    trainingSchedulesCache = {
      groups: (res.data && res.data.length) ? res.data : TRAINING_GROUP_FALLBACK,
      yourGroups: Array.isArray(res.yourGroups) ? res.yourGroups : null,
      role: res.role || state.user?.role || ''
    };
  } catch (e) {
    trainingSchedulesCache = { groups: TRAINING_GROUP_FALLBACK, yourGroups: null, role: state.user?.role || '' };
  }
  return trainingSchedulesCache;
}
function scheduleForGroup(groups, group) {
  return (groups || []).find((g) => g.group === group) || null;
}
function groupSelectOptions(groups, selected, includeUnassigned = false) {
  let html = '';
  if (includeUnassigned) html += `<option value="" ${selected === '' ? 'selected' : ''}>Not assigned</option>`;
  html += (groups && groups.length ? groups : TRAINING_GROUP_FALLBACK).map((g) =>
    `<option value="${mgmtEsc(g.group)}" ${g.group === selected ? 'selected' : ''}>${mgmtEsc(g.label)} \u2014 ${mgmtEsc(g.daysLabel || '')}</option>`).join('');
  return html;
}
const SHARED_GROUP_CARDS = [
  { group: 'archery', label: 'Archery', sport: 'Archery', image: '/images/sports/archery.jpg', tone: 'archery' },
  { group: 'skating-juniors', label: 'Skating Juniors', sport: 'Roller Skating', image: '/images/sports/roller-skating.jpg', tone: 'junior' },
  { group: 'skating-seniors', label: 'Skating Seniors', sport: 'Roller Skating', image: '/images/sports/roller-skating.jpg', tone: 'senior' },
  { group: 'silambam', label: 'Silambam', sport: 'Silambam', image: '/images/sports/silambam.jpg', tone: 'silambam' }
];
function sharedGroupCards(permitted, selected, context) {
  const allowed = permitted && permitted.length ? permitted.map((g) => g.group) : SHARED_GROUP_CARDS.map((g) => g.group);
  return `
    <section class="shared-group-section" aria-label="Sport and training group selection">
      <div class="shared-group-cards" id="shared-${mgmtEsc(context)}-cards">
        ${SHARED_GROUP_CARDS.filter((g) => allowed.includes(g.group)).map((g) => `
          <button type="button"
            class="shared-group-card shared-group-${g.tone} ${g.group === selected ? 'is-active' : ''}"
            data-group="${g.group}"
            aria-pressed="${g.group === selected ? 'true' : 'false'}"
            onclick="window.mgmt.selectSharedGroup('${mgmtEsc(context)}','${g.group}')">
            <span class="shared-group-media"><img src="${g.image}" alt="" /></span>
            <span class="shared-group-copy">
              <strong>${g.label}</strong>
              <small data-shared-count="${g.group}">Loading…</small>
            </span>
            <span class="shared-group-check" aria-hidden="true"><i class="fa-solid fa-check"></i></span>
          </button>`).join('')}
      </div>
    </section>`;
}
function studentInitials(name) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '?';
  return ((parts[0].charAt(0) || '') + (parts[1] ? parts[1].charAt(0) : '')).toUpperCase() || '?';
}
function deriveGroupClient(student) {
  if (!student) return '';
  if (student.trainingGroup) return student.trainingGroup;
  if (student.sport === 'Archery') return 'archery';
  if (student.sport === 'Silambam') return 'silambam';
  if (student.sport === 'Roller Skating') return /senior/i.test(student.sportLevel || '') ? 'skating-seniors' : 'skating-juniors';
  return '';
}
function enrollmentGroupForSport(sport, sportLevel = '', preferredGroup = '') {
  const preferred = (TRAINING_GROUP_FALLBACK.find((g) => g.group === preferredGroup) || {}).sport;
  if (preferred && preferred === sport) return preferredGroup;
  if (sport === 'Archery') return 'archery';
  if (sport === 'Silambam') return 'silambam';
  if (sport === 'Roller Skating') return /senior/i.test(String(sportLevel || '')) ? 'skating-seniors' : 'skating-juniors';
  return '';
}
function makeStudentEnrollments(primarySport, primaryGroup, sportLevel, additionalSports = []) {
  const sports = [...new Set([primarySport, ...additionalSports].filter(Boolean))];
  return sports.map((sport, index) => ({
    sport,
    trainingGroup: index === 0
      ? enrollmentGroupForSport(sport, sportLevel, primaryGroup)
      : enrollmentGroupForSport(sport, sportLevel)
  }));
}
const slState = { group: '', sport: 'All', batch: 'All', groups: [], yourGroups: null, page: 1, pageSize: 10 };

const mgmt = {
  async loadMeta() {
    if (mgmtState.meta) return mgmtState.meta;
    try {
      const res = await api.get('/api/management/meta');
      mgmtState.meta = res.data;
    } catch (e) {
      mgmtState.meta = {
        sports: ACADEMY_SPORTS.map((s) => ({ name: s.name, total: 0, batch1: 0, batch2: 0, unassigned: 0 })),
        batches: [{ name: 'Batch 1', days: 'Monday & Wednesday' }, { name: 'Batch 2', days: 'Tuesday & Thursday' }],
        role: state.user?.role || '',
        coachSport: state.user?.role === 'coach' ? (state.user.sport || null) : null
      };
    }
    return mgmtState.meta;
  },

  defaultSport() {
    const meta = mgmtState.meta;
    if (meta?.coachSport) return meta.coachSport;
    if (state.user?.role === 'coach' && state.user.sport && state.user.sport !== 'All') return state.user.sport;
    return (meta?.sports || []).find((s) => s.total > 0)?.name || (meta?.sports || [])[0]?.name || 'Roller Skating';
  },

  sportOptions(selected) {
    const meta = mgmtState.meta;
    const sports = (meta?.sports || []).filter((s) => s.name);
    const names = [...new Set([...sports.map((s) => s.name), selected].filter(Boolean))];
    const locked = Boolean(meta?.coachSport);
    return names.map((name) => {
      const info = sports.find((s) => s.name === name);
      const label = info ? `${name} (${info.total})` : name;
      return `<option value="${mgmtEsc(name)}" ${name === selected ? 'selected' : ''}>${mgmtEsc(label)}</option>`;
    }).join('') + (locked ? '' : '');
  },

  async refreshSharedGroupCounts(permitted) {
    const groups = permitted && permitted.length ? permitted : TRAINING_GROUP_FALLBACK;
    try {
      const res = await api.get('/api/management/meta');
      const counts = new Map((res.data?.groups || []).map((group) => [group.group, Number(group.count) || 0]));
      mgmtState.meta = res.data;
      groups.forEach((g) => {
        document.querySelectorAll(`[data-shared-count="${g.group}"]`).forEach((el) => {
          el.textContent = `${counts.get(g.group) || 0} students`;
        });
      });
    } catch (e) {
      groups.forEach((g) => {
        document.querySelectorAll(`[data-shared-count="${g.group}"]`).forEach((el) => {
          el.textContent = 'Count unavailable';
        });
      });
    }
  },

  selectSharedGroup(context, group) {
    const cardConfig = SHARED_GROUP_CARDS.find((g) => g.group === group);
    if (!cardConfig) return;
    document.querySelectorAll('.shared-group-card').forEach((card) => {
      const active = card.dataset.group === group;
      card.classList.toggle('is-active', active);
      card.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
    if (context === 'students') {
      window.router.selectStudentGroup(group);
    } else if (context === 'attendance') {
      mgmtState.att.sport = cardConfig.sport;
      mgmtState.att.group = group;
      mgmtState.att.batch = '';
      mgmtState.att.batchChoice = `group:${group}`;
      mgmtState.att.histSport = cardConfig.sport;
      mgmtState.att.histGroup = group;
      mgmtState.att.histBatch = '';
      const sportSelect = document.getElementById('mg-att-sport');
      if (sportSelect && !sportSelect.disabled) sportSelect.value = cardConfig.sport;
      this._populateAttBatchOptions();
      const histSportSelect = document.getElementById('att-hist-sport');
      if (histSportSelect && !histSportSelect.disabled) histSportSelect.value = cardConfig.sport;
      this._populateAttHistBatchOptions();
      this._updateAttCardActiveState();
      this.loadAttendanceStudents();
      this.loadAttendanceHistory();
    } else if (context === 'fees') {
      mgmtState.fees.group = group;
      mgmtState.fees.sport = cardConfig.sport;
      mgmtState.fees.page = 1;
      const sportSelect = document.getElementById('mg-fee-sport');
      if (sportSelect) sportSelect.value = cardConfig.sport;
      this.loadFeesList();
    }
  },

  studentPage(page) {
    slState.page = Math.max(1, Number(page) || 1);
    this.loadStudentList(state.user.role !== 'coach');
  },

  applyDefaults(kind) {
    const section = mgmtState[kind];
    if (section.defaultsApplied) return;
    section.sport = this.defaultSport();
    section.defaultsApplied = true;
  },

  renderSidebar() {
    const el = document.getElementById('app-sidebar');
    if (!el) return;
    if (!state.user || !['admin', 'head_coach', 'coach'].includes(state.user.role)) {
      el.innerHTML = '';
      return;
    }
    const role = state.user.role;
    const page = state.activeAppPage;
    const feat = state.activeAppFeature;
    const studentsFeature = role === 'admin' ? 'student_profiles' : role === 'head_coach' ? 'student_profiles_hc' : 'student_profiles_coach';
    const isAttendance = page === 'attendance' || ['attendance', 'attendance_list', 'student_attendance_list', 'coach_attendance_list'].includes(feat);
    const isFees = page === 'fees' || ['fees', 'fees_list'].includes(feat);
    const isStudents = ['student_profiles', 'student_profiles_hc', 'student_profiles_coach'].includes(feat);
    const item = (label, icon, action, active) =>
      `<button type="button" class="side-item ${active ? 'active' : ''}" onclick="${action}"><i class="fa-solid ${icon}"></i><span>${label}</span></button>`;

    let html = `
      <div class="side-brand"><strong>Vendhan Sports</strong><span>Academy Management</span></div>
      ${item('Dashboard', 'fa-house', "window.router.navigateApp('home')", page === 'home')}
      ${item('Sports', 'fa-medal', "window.router.navigateApp('sports')", page === 'sports' || page === 'sport-details' || ['workspace', 'student_grid'].includes(feat))}
      ${item('Students', 'fa-users', `window.router.navigateApp('feature','${studentsFeature}')`, isStudents)}
      ${item('Attendance', 'fa-calendar-check', "window.router.navigateApp('attendance')", isAttendance)}
      ${role !== 'coach' ? item('Fees', 'fa-receipt', "window.router.navigateApp('fees')", isFees) : ''}`;

    if (role === 'admin') {
      html += `<div class="side-section">Manage</div>
        ${item('Users', 'fa-user-gear', "window.router.navigateApp('feature','users')", feat === 'users')}
        ${item('Salaries', 'fa-money-bill-wave', "window.router.navigateApp('feature','salaries')", feat === 'salaries')}
        ${item('Archive', 'fa-box-archive', "window.router.navigateApp('feature','archive')", feat === 'archive')}
        ${item('CMS Settings', 'fa-gear', "window.router.navigateApp('feature','cms')", feat === 'cms')}
        ${item('Training Schedules', 'fa-calendar-days', "window.router.navigateApp('feature','schedules')", feat === 'schedules')}`;
    }
    if (role === 'head_coach') {
      html += `<div class="side-section">Manage</div>
        ${item('Coach Attendance', 'fa-user-check', "window.router.navigateApp('feature','coach_attendance_list')", feat === 'coach_attendance_list')}`;
    }

    const roleLabel = role === 'head_coach' ? 'Head Coach' : role.charAt(0).toUpperCase() + role.slice(1);
    html += `
      <div class="side-foot">
        <div class="side-user"><strong>${mgmtEsc(state.user.name || '')}</strong><span>${roleLabel}${state.user.sport && state.user.sport !== 'All' ? ' · ' + mgmtEsc(state.user.sport) : ''}</span></div>
        <button type="button" class="side-item side-logout" onclick="window.auth.logout()"><i class="fa-solid fa-arrow-right-from-bracket"></i><span>Log out</span></button>
      </div>`;
    el.innerHTML = html;
  },

  // ---------------- Attendance ----------------
  // Sport + Batch + Date marking: automatically loads active students for the
  // selected sport & batch, supports Present / Absent / Leave, prevents duplicate
  // records, displays dates as DD-MM-YYYY, and renders full history & reports.
  _attBatchChoicesForSport(sport, schGroups) {
    const groups = schGroups || mgmtState.att._allGroups || TRAINING_GROUP_FALLBACK;
    if (sport === 'Roller Skating') {
      const jun = groups.find((g) => g.group === 'skating-juniors');
      const sen = groups.find((g) => g.group === 'skating-seniors');
      return [
        { value: 'group:skating-juniors', label: `Skating Juniors — ${jun?.daysLabel || 'Monday & Tuesday'}`, group: 'skating-juniors', batch: '' },
        { value: 'group:skating-seniors', label: `Skating Seniors — ${sen?.daysLabel || 'Wednesday & Thursday'}`, group: 'skating-seniors', batch: '' },
        { value: 'batch:Batch 1', label: 'Batch 1 (Monday & Wednesday)', group: '', batch: 'Batch 1' },
        { value: 'batch:Batch 2', label: 'Batch 2 (Tuesday & Thursday)', group: '', batch: 'Batch 2' },
        { value: 'all', label: 'All Batches (All Roller Skating)', group: '', batch: '' }
      ];
    }
    const groupForSport = groups.find((g) => g.sport === sport);
    const defaultLabel = groupForSport ? `All Batches (${groupForSport.daysLabel || 'Regular schedule'})` : 'All Batches';
    return [
      { value: 'all', label: defaultLabel, group: groupForSport ? groupForSport.group : '', batch: '' },
      { value: 'batch:Batch 1', label: 'Batch 1 (Monday & Wednesday)', group: groupForSport ? groupForSport.group : '', batch: 'Batch 1' },
      { value: 'batch:Batch 2', label: 'Batch 2 (Tuesday & Thursday)', group: groupForSport ? groupForSport.group : '', batch: 'Batch 2' }
    ];
  },

  _populateAttBatchOptions() {
    const att = mgmtState.att;
    const sel = document.getElementById('mg-att-batch');
    if (!sel) return;
    const choices = this._attBatchChoicesForSport(att.sport, att._allGroups);
    if (!choices.some((c) => c.value === att.batchChoice)) {
      if (att.sport === 'Roller Skating') {
        const todayIdx = new Date().getDay();
        const preferSeniors = todayIdx === 3 || todayIdx === 4;
        att.batchChoice = preferSeniors ? 'group:skating-seniors' : 'group:skating-juniors';
      } else {
        att.batchChoice = choices[0]?.value || 'all';
      }
    }
    const chosen = choices.find((c) => c.value === att.batchChoice) || choices[0];
    att.group = chosen?.group || '';
    att.batch = chosen?.batch || '';
    sel.innerHTML = choices.map((c) => `<option value="${mgmtEsc(c.value)}" ${c.value === att.batchChoice ? 'selected' : ''}>${mgmtEsc(c.label)}</option>`).join('');
  },

  _populateAttHistBatchOptions() {
    const att = mgmtState.att;
    const sel = document.getElementById('att-hist-batch');
    if (!sel) return;
    const sport = att.histSport || att.sport;
    const choices = this._attBatchChoicesForSport(sport, att._allGroups);
    const current = att.histGroup && (sport === 'Roller Skating') ? `group:${att.histGroup}` : (att.histBatch ? `batch:${att.histBatch}` : 'all');
    const selectedVal = choices.some((c) => c.value === current) ? current : choices[0]?.value || 'all';
    const chosen = choices.find((c) => c.value === selectedVal) || choices[0];
    att.histGroup = chosen?.group || '';
    att.histBatch = chosen?.batch || '';
    sel.innerHTML = choices.map((c) => `<option value="${mgmtEsc(c.value)}" ${c.value === selectedVal ? 'selected' : ''}>${mgmtEsc(c.label)}</option>`).join('');
  },

  _updateAttCardActiveState() {
    const att = mgmtState.att;
    document.querySelectorAll('#shared-attendance-cards .shared-group-card').forEach((card) => {
      const cardGroup = card.dataset.group;
      const active = Boolean(att.group) && cardGroup === att.group && !att.batch;
      card.classList.toggle('is-active', active);
      card.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
  },

  async renderAttendance(content) {
    content.className = 'mgmt-page';
    await this.loadMeta();
    this.applyDefaults('att');
    const sch = await loadTrainingSchedules(true);
    const att = mgmtState.att;
    const permitted = (sch.yourGroups && sch.yourGroups.length)
      ? sch.groups.filter((g) => sch.yourGroups.includes(g.group))
      : sch.groups;
    att._permitted = permitted;
    att._allGroups = sch.groups;

    const isCoach = state.user?.role === 'coach';
    const coachSport = mgmtState.meta?.coachSport || (isCoach && state.user?.sport && state.user.sport !== 'All' ? state.user.sport : '');
    const allSportNames = [...new Set([
      ...(mgmtState.meta?.sports || []).map((s) => s.name),
      ...ACADEMY_SPORTS.map((s) => s.name)
    ].filter(Boolean))];
    const availableSports = coachSport ? [coachSport] : allSportNames;

    if (!att.sport || !availableSports.includes(att.sport)) {
      const todayIdx = new Date().getDay();
      const todayGroup = permitted.find((g) => Array.isArray(g.days) && g.days.includes(todayIdx));
      att.sport = coachSport || todayGroup?.sport || availableSports[0] || 'Archery';
      if (todayGroup && !coachSport) {
        att.group = todayGroup.group;
        att.batchChoice = todayGroup.sport === 'Roller Skating' ? `group:${todayGroup.group}` : 'all';
      }
    }
    if (!att.histSport || !availableSports.includes(att.histSport)) att.histSport = att.sport;

    const todayStr = localISODate();
    if (!att.date || att.date > todayStr) att.date = todayStr;

    const sportOptions = availableSports.map((name) => {
      const info = (mgmtState.meta?.sports || []).find((s) => s.name === name);
      const label = info ? `${name} (${info.total})` : name;
      return `<option value="${mgmtEsc(name)}" ${name === att.sport ? 'selected' : ''}>${mgmtEsc(label)}</option>`;
    }).join('');

    const histMonthOptions = MGMT_MONTHS.map((name, i) =>
      `<option value="${i + 1}" ${i + 1 === att.histMonthNum ? 'selected' : ''}>${name}</option>`).join('');
    const histNowYear = new Date().getFullYear();
    const histYearOptions = [];
    for (let y = histNowYear + 1; y >= histNowYear - 6; y -= 1) {
      histYearOptions.push(`<option value="${y}" ${y === att.histYear ? 'selected' : ''}>${y}</option>`);
    }
    const histSportOptions = availableSports.map((name) =>
      `<option value="${mgmtEsc(name)}" ${name === att.histSport ? 'selected' : ''}>${mgmtEsc(name)}</option>`).join('');

    const showCards = !isCoach || (sch.yourGroups && sch.yourGroups.length > 0);

    content.innerHTML = `
      <section aria-label="Attendance heading">
        <div class="tg-page-head">
          <div>
            <h1 class="tg-page-title">Mark Attendance</h1>
            <p class="tg-page-sub">Select a sport, batch, and date to load active students and mark Present, Absent, or Leave.</p>
          </div>
          ${state.user?.role === 'admin' ? `<button type="button" class="mg-btn mg-btn-outline" onclick="window.router.navigateApp('feature','schedules')"><i class="fa-solid fa-calendar-days mr-1.5"></i> Configure schedules</button>` : ''}
        </div>
      </section>

      ${showCards ? sharedGroupCards(permitted, att.group, 'attendance') : ''}

      <section class="mgmt-card mgmt-filters" aria-label="Attendance session selection">
        <div class="mgmt-filter-grid">
          <div class="mgmt-field">
            <label for="mg-att-sport">Sport</label>
            <select id="mg-att-sport" class="mg-input" ${coachSport ? 'disabled' : ''} onchange="window.mgmt.attSportChanged()">${sportOptions}</select>
            ${coachSport ? '<div class="mg-sub">Your assigned sport</div>' : ''}
          </div>
          <div class="mgmt-field">
            <label for="mg-att-batch">Batch / Training Group</label>
            <select id="mg-att-batch" class="mg-input" onchange="window.mgmt.attBatchChanged()"></select>
          </div>
          <div class="mgmt-field">
            <label for="mg-att-date">Attendance Date</label>
            <input id="mg-att-date" type="date" class="mg-input" max="${todayStr}" value="${mgmtEsc(att.date)}" onchange="window.mgmt.attDateChanged()" />
            <div class="mg-sub" id="mg-att-date-label">Selected: ${mgmtEsc(formatDisplayDate(att.date))}</div>
          </div>
          <div class="mgmt-field">
            <button type="button" id="mg-att-load" class="mg-btn mg-btn-primary" style="width:100%;justify-content:center;" onclick="window.mgmt.loadAttendanceStudents()"><i class="fa-solid fa-users mr-1.5"></i> Load Students</button>
          </div>
        </div>
        <div id="mg-att-session-hint">${this.attSessionHintHtml()}</div>
      </section>

      <section class="mgmt-card" aria-label="Student attendance list">
        <div id="mg-att-list"><div class="mg-empty"><i class="fa-solid fa-spinner fa-spin"></i>Loading students…</div></div>
      </section>

      <section class="mgmt-card" aria-label="Attendance history">
        <div class="mg-toolbar">
          <div><h2>Attendance History &amp; Reports</h2></div>
          <div class="mg-actions">
            <button type="button" class="mg-btn mg-btn-outline" onclick="window.mgmt.downloadAttendanceCsv()"><i class="fa-solid fa-file-csv"></i> Download CSV</button>
            <button type="button" class="mg-btn mg-btn-outline" onclick="window.mgmt.printAttendanceMatrix()"><i class="fa-solid fa-print"></i> Print / Save PDF</button>
          </div>
        </div>
        <div class="att-history-filters">
          <div class="mgmt-field">
            <label for="att-hist-month">Month</label>
            <select id="att-hist-month" class="mg-input">${histMonthOptions}</select>
          </div>
          <div class="mgmt-field">
            <label for="att-hist-year">Year</label>
            <select id="att-hist-year" class="mg-input">${histYearOptions}</select>
          </div>
          <div class="mgmt-field">
            <label for="att-hist-sport">Sport</label>
            <select id="att-hist-sport" class="mg-input" ${coachSport ? 'disabled' : ''} onchange="window.mgmt.attHistSportChanged()">${histSportOptions}</select>
          </div>
          <div class="mgmt-field">
            <label for="att-hist-batch">Batch / Group</label>
            <select id="att-hist-batch" class="mg-input"></select>
          </div>
          <button type="button" class="mg-btn mg-btn-primary" onclick="window.mgmt.attHistoryView()"><i class="fa-solid fa-eye"></i>View</button>
        </div>
        <div id="mg-att-history"><div class="mg-empty"><i class="fa-solid fa-spinner fa-spin"></i>Loading history…</div></div>
        <div class="att-info-strip">
          <span id="mg-att-info-text"></span>
          <span class="att-legend">
            <span><span class="att-badge att-badge-present">P</span>Present</span>
            <span><span class="att-badge att-badge-absent">A</span>Absent</span>
            <span><span class="att-badge att-badge-leave">L</span>Leave</span>
            <span><span class="att-none">–</span> Not marked</span>
          </span>
        </div>
      </section>`;

    this._populateAttBatchOptions();
    this._populateAttHistBatchOptions();
    this._updateAttCardActiveState();
    const hint = document.getElementById('mg-att-session-hint');
    if (hint) hint.innerHTML = this.attSessionHintHtml();

    await Promise.all([
      this.loadAttendanceStudents(),
      this.loadAttendanceHistory()
    ]);
    if (showCards) this.refreshSharedGroupCounts(permitted);
  },

  attGroupMeta() {
    const att = mgmtState.att;
    return scheduleForGroup(att._allGroups || slState.groups, att.group) || null;
  },

  attSessionInfo() {
    const att = mgmtState.att;
    const meta = this.attGroupMeta() || {};
    const d = new Date(`${att.date}T12:00:00`);
    const weekday = Number.isNaN(d.getTime()) ? null : d.getDay();
    const weekdayName = weekday === null ? '' : d.toLocaleDateString('en-IN', { weekday: 'long' });
    const isTrainingDay = weekday !== null && Array.isArray(meta.days) && meta.days.includes(weekday);
    return { meta, weekday, weekdayName, isTrainingDay, canMark: Boolean(att.sport) };
  },

  attSessionHintHtml() {
    const att = mgmtState.att;
    const { meta, weekdayName, isTrainingDay } = this.attSessionInfo();
    const dateLabel = formatDisplayDate(att.date);
    if (!att.sport) {
      return `<div class="tg-session-warn"><i class="fa-solid fa-triangle-exclamation" style="margin-top:2px;"></i><span>Select a sport and batch to load students.</span></div>`;
    }
    if (meta.group) {
      if (isTrainingDay) {
        return `<div class="tg-session-ok"><i class="fa-solid fa-circle-check" style="margin-top:2px;"></i><span>${mgmtEsc(weekdayName)}, ${mgmtEsc(dateLabel)} · ${mgmtEsc(meta.label || att.sport)} regular training day${meta.timeLabel ? ` · ${mgmtEsc(meta.timeLabel)}` : ''}.</span></div>`;
      }
      return `<div class="tg-session-ok" style="background:#f8fbf9;border-color:#d5e2d8;color:#33503f;"><i class="fa-solid fa-circle-info" style="margin-top:2px;"></i><span>${mgmtEsc(weekdayName)}, ${mgmtEsc(dateLabel)} · ${mgmtEsc(meta.label || att.sport)}${att.batch ? ` (${mgmtEsc(att.batch)})` : ''} — Regular days: ${mgmtEsc(meta.daysLabel || '')}${meta.timeLabel ? ` (${mgmtEsc(meta.timeLabel)})` : ''}. Attendance can still be marked and saved for this date.</span></div>`;
    }
    const batchText = att.batch ? ` (${mgmtEsc(att.batch)})` : '';
    return `<div class="tg-session-ok"><i class="fa-solid fa-circle-check" style="margin-top:2px;"></i><span>${mgmtEsc(weekdayName)}, ${mgmtEsc(dateLabel)} · ${mgmtEsc(att.sport)}${batchText}.</span></div>`;
  },

  attPlaceholderHtml() {
    return `<div class="mg-empty"><i class="fa-solid fa-calendar-day"></i>Select a sport, batch, and date to load students.</div>`;
  },

  _resetAttList() {
    const att = mgmtState.att;
    att.loaded = false;
    att.students = [];
    att.marks = {};
    const hint = document.getElementById('mg-att-session-hint');
    if (hint) hint.innerHTML = this.attSessionHintHtml();
  },

  attSportChanged() {
    const att = mgmtState.att;
    att.sport = document.getElementById('mg-att-sport')?.value || att.sport;
    att.batchChoice = '';
    this._populateAttBatchOptions();
    this._updateAttCardActiveState();
    this._resetAttList();
    this.loadAttendanceStudents();
  },

  attBatchChanged() {
    const att = mgmtState.att;
    const val = document.getElementById('mg-att-batch')?.value || 'all';
    att.batchChoice = val;
    const choices = this._attBatchChoicesForSport(att.sport, att._allGroups);
    const chosen = choices.find((c) => c.value === val) || choices[0];
    att.group = chosen?.group || '';
    att.batch = chosen?.batch || '';
    this._updateAttCardActiveState();
    this._resetAttList();
    this.loadAttendanceStudents();
  },

  attDateChanged() {
    const att = mgmtState.att;
    let value = document.getElementById('mg-att-date')?.value || att.date;
    const todayStr = localISODate();
    if (value > todayStr) {
      value = todayStr;
      const input = document.getElementById('mg-att-date');
      if (input) input.value = value;
      ui.toast('Attendance cannot be marked for a future date.', 'error');
    }
    att.date = value;
    const lbl = document.getElementById('mg-att-date-label');
    if (lbl) lbl.textContent = `Selected: ${formatDisplayDate(att.date)}`;
    this._resetAttList();
    this.loadAttendanceStudents();
  },

  attHistSportChanged() {
    const att = mgmtState.att;
    att.histSport = document.getElementById('att-hist-sport')?.value || att.histSport;
    att.histGroup = '';
    att.histBatch = '';
    this._populateAttHistBatchOptions();
  },

  attHistoryView() {
    const att = mgmtState.att;
    att.histMonthNum = Number(document.getElementById('att-hist-month')?.value || att.histMonthNum);
    att.histYear = Number(document.getElementById('att-hist-year')?.value || att.histYear);
    att.histSport = document.getElementById('att-hist-sport')?.value || att.histSport || att.sport;
    const batchVal = document.getElementById('att-hist-batch')?.value || 'all';
    const choices = this._attBatchChoicesForSport(att.histSport, att._allGroups);
    const chosen = choices.find((c) => c.value === batchVal) || choices[0];
    att.histGroup = chosen?.group || '';
    att.histBatch = chosen?.batch || '';
    att.histMonth = `${att.histYear}-${String(att.histMonthNum).padStart(2, '0')}`;
    this.loadAttendanceHistory();
  },

  async loadAttendanceStudents() {
    const att = mgmtState.att;
    const container = document.getElementById('mg-att-list');
    if (!container) return;
    if (!att.sport) {
      container.innerHTML = this.attPlaceholderHtml();
      return;
    }
    const hint = document.getElementById('mg-att-session-hint');
    if (hint) hint.innerHTML = this.attSessionHintHtml();
    container.innerHTML = `<div class="mg-empty"><i class="fa-solid fa-spinner fa-spin"></i>Loading students…</div>`;
    try {
      const studentParams = { sport: att.sport };
      if (att.group) studentParams.group = att.group;
      if (att.batch) studentParams.batch = att.batch;

      const attParams = { role: 'student', sport: att.sport, date: att.date };
      if (att.group) attParams.group = att.group;
      if (att.batch) attParams.batch = att.batch;

      const [studentsRes, recordsRes] = await Promise.all([
        api.get(`/api/management/students?${mgmtQs(studentParams)}`),
        api.get(`/api/attendance?${mgmtQs(attParams)}`)
      ]);
      att.students = (studentsRes.data || []).filter((s) => s.status !== 'Archived' && s.status !== 'Deleted');
      att.marks = {};
      (recordsRes.data || []).forEach((r) => {
        const tid = r.targetUserId?._id || r.targetUserId?.id || r.targetUserId;
        if (tid && att.students.some((s) => String(mgmtStudentId(s)) === String(tid))) att.marks[tid] = r.status;
      });
      att.loaded = true;
      container.innerHTML = this.attListHtml();
    } catch (err) {
      att.loaded = false;
      container.innerHTML = `<div class="mg-empty"><i class="fa-solid fa-triangle-exclamation"></i>${mgmtEsc(err.message || 'Could not load the student list.')}</div>`;
    }
  },

  _attCounts() {
    const att = mgmtState.att;
    const present = att.students.filter((s) => att.marks[mgmtStudentId(s)] === 'Present').length;
    const absent = att.students.filter((s) => att.marks[mgmtStudentId(s)] === 'Absent').length;
    const leave = att.students.filter((s) => att.marks[mgmtStudentId(s)] === 'Leave').length;
    return { total: att.students.length, present, absent, leave, unmarked: att.students.length - present - absent - leave };
  },

  _updateAttSummary() {
    const c = this._attCounts();
    const set = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
    set('att-sum-total', c.total); set('att-sum-present', c.present); set('att-sum-absent', c.absent); set('att-sum-leave', c.leave); set('att-sum-unmarked', c.unmarked);
  },

  attListHtml() {
    const att = mgmtState.att;
    const meta = this.attGroupMeta() || {};
    const counts = this._attCounts();
    const dateLabel = formatDisplayDate(att.date);
    const titleLabel = meta.label && meta.label !== att.sport
      ? `${att.sport} — ${meta.label}`
      : (att.batch ? `${att.sport} — ${att.batch}` : att.sport);
    const rows = att.students.map((s) => {
      const id = mgmtStudentId(s);
      const status = att.marks[id] || '';
      const batchInfo = s.batch ? ` · ${s.batch}` : '';
      return `
        <tr data-mgmt-student="${mgmtEsc(id)}">
          <td data-label="Student Name">
            <div style="display:flex;align-items:center;gap:12px;">
              <span class="tg-avatar" style="width:38px;height:38px;flex-basis:38px;font-size:13px;" aria-hidden="true">${mgmtEsc(studentInitials(s.name))}</span>
              <div>
                <div class="mg-name">${mgmtEsc(s.name || '')}</div>
                <div class="mg-sub">${mgmtEsc(s.username || id)} · ${mgmtEsc(s.sport || att.sport)}${mgmtEsc(batchInfo)}</div>
              </div>
            </div>
          </td>
          <td data-label="Attendance">
            <div class="mg-actions mg-att-actions">
              <button type="button" class="mg-mark-btn ${status === 'Present' ? 'is-present' : ''}" data-mark="Present" onclick="window.mgmt.setMark('${jsStrEsc(id)}','Present')">Present</button>
              <button type="button" class="mg-mark-btn ${status === 'Absent' ? 'is-absent' : ''}" data-mark="Absent" onclick="window.mgmt.setMark('${jsStrEsc(id)}','Absent')">Absent</button>
              <button type="button" class="mg-mark-btn ${status === 'Leave' ? 'is-leave' : ''}" data-mark="Leave" onclick="window.mgmt.setMark('${jsStrEsc(id)}','Leave')">Leave</button>
            </div>
          </td>
        </tr>`;
    }).join('');

    return `
      <div class="mg-toolbar">
        <div>
          <h2>${mgmtEsc(titleLabel)} <span style="color:#07552F;">· ${mgmtEsc(dateLabel)}</span></h2>
          <p>${meta.daysLabel ? `${mgmtEsc(meta.daysLabel)}` : 'Active enrolled students'}${meta.timeLabel ? ` · ${mgmtEsc(meta.timeLabel)}` : ''}</p>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button type="button" class="mg-btn mg-btn-outline" onclick="window.mgmt.markAllPresent()"><i class="fa-solid fa-check-double"></i> Mark All Present</button>
          <button type="button" class="mg-btn mg-btn-primary" onclick="window.mgmt.saveAttendance(this)"><i class="fa-solid fa-floppy-disk"></i> Save Attendance</button>
        </div>
      </div>
      <div class="att-summary-bar" aria-label="Attendance summary">
        <span class="att-summary-chip">Total students: <strong id="att-sum-total">${counts.total}</strong></span>
        <span class="att-summary-chip is-present">Present: <strong id="att-sum-present">${counts.present}</strong></span>
        <span class="att-summary-chip is-absent">Absent: <strong id="att-sum-absent">${counts.absent}</strong></span>
        <span class="att-summary-chip is-leave">Leave: <strong id="att-sum-leave">${counts.leave}</strong></span>
        <span class="att-summary-chip">Unmarked: <strong id="att-sum-unmarked">${counts.unmarked}</strong></span>
      </div>
      <div class="mg-table-wrap">
        ${att.students.length ? `
        <table class="mg-table">
          <thead><tr><th>Student Name</th><th style="text-align:right;">Attendance</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>` : `<div class="mg-empty"><i class="fa-solid fa-users-slash"></i>No active students are enrolled in ${mgmtEsc(titleLabel)} yet.</div>`}
      </div>`;
  },

  setMark(studentId, status) {
    const att = mgmtState.att;
    att.marks[studentId] = status;
    const row = document.querySelector(`tr[data-mgmt-student="${CSS.escape(String(studentId))}"]`);
    if (row) {
      row.querySelectorAll('[data-mark]').forEach((btn) => {
        btn.classList.toggle('is-present', btn.dataset.mark === 'Present' && status === 'Present');
        btn.classList.toggle('is-absent', btn.dataset.mark === 'Absent' && status === 'Absent');
        btn.classList.toggle('is-leave', btn.dataset.mark === 'Leave' && status === 'Leave');
      });
    }
    this._updateAttSummary();
  },

  markAllPresent() {
    const att = mgmtState.att;
    if (!att.students.length) {
      ui.toast('No students loaded to mark.', 'error');
      return;
    }
    att.students.forEach((s) => { att.marks[mgmtStudentId(s)] = 'Present'; });
    const container = document.getElementById('mg-att-list');
    if (container) container.innerHTML = this.attListHtml();
    ui.toast('All students marked Present. Press Save Attendance to store them.', 'success');
  },

  async saveAttendance(btn) {
    const att = mgmtState.att;
    if (!att.loaded) {
      ui.toast('Load students before saving attendance.', 'error');
      return;
    }
    const records = att.students
      .filter((s) => att.marks[mgmtStudentId(s)])
      .map((s) => ({ studentId: mgmtStudentId(s), status: att.marks[mgmtStudentId(s)] }));

    if (!records.length) {
      ui.toast('Mark at least one student (Present, Absent, or Leave) before saving.', 'error');
      return;
    }
    if (btn) { btn.disabled = true; btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Saving…'; }
    try {
      const payload = { date: att.date, sport: att.sport, records };
      if (att.group) payload.group = att.group;
      if (att.batch) payload.batch = att.batch;
      const res = await api.post('/api/attendance/bulk', payload);
      ui.toast(`Attendance saved for ${res.count || records.length} student(s) on ${formatDisplayDate(att.date)}.`, 'success');
      await this.loadAttendanceStudents();
      await this.loadAttendanceHistory();
    } catch (err) {
      ui.toast(err.message || 'Could not save attendance.', 'error');
      if (btn) { btn.disabled = false; btn.innerHTML = '<i class="fa-solid fa-floppy-disk"></i> Save Attendance'; }
    }
  },

  async loadAttendanceHistory() {
    const att = mgmtState.att;
    att.matrixExport = null;
    const container = document.getElementById('mg-att-history');
    const infoEl = document.getElementById('mg-att-info-text');
    if (!container) return;
    const sport = att.histSport || att.sport;
    const group = att.histGroup;
    const batch = att.histBatch;
    const meta = scheduleForGroup(att._allGroups || slState.groups, group) || {};
    const now = new Date();
    const year = Number(att.histYear) || now.getFullYear();
    const month = Number(att.histMonthNum) || now.getMonth() + 1;
    const monthName = MGMT_MONTHS[month - 1] || '';
    const lastDay = new Date(year, month, 0).getDate();
    const days = Array.from({ length: lastDay }, (_, i) => i + 1);
    const infoText = `Showing all calendar days for ${monthName} ${year}`;
    if (infoEl) infoEl.textContent = infoText;
    try {
      if (!sport && !group) {
        container.innerHTML = `<div class="mg-empty"><i class="fa-solid fa-users-slash"></i>Select a sport or training group for history.</div>`;
        return;
      }
      const studentParams = { sport };
      if (group) studentParams.group = group;
      if (batch) studentParams.batch = batch;
      const attParams = { role: 'student', sport, month: att.histMonth };
      if (group) attParams.group = group;
      if (batch) attParams.batch = batch;

      const [studentsRes, recordsRes] = await Promise.all([
        api.get(`/api/management/students?${mgmtQs(studentParams)}`),
        api.get(`/api/attendance?${mgmtQs(attParams)}`)
      ]);
      const students = studentsRes.data || [];
      att.history = recordsRes.data || [];
      const scopeLabel = meta.label && meta.label !== sport ? `${sport} (${meta.label})` : (batch ? `${sport} (${batch})` : sport);
      if (!students.length) {
        container.innerHTML = `<div class="mg-empty"><i class="fa-solid fa-users-slash"></i>No students found in ${mgmtEsc(scopeLabel)}.</div>`;
        return;
      }
      const byStudentDay = {};
      att.history.forEach((r) => {
        const tid = r.targetUserId?._id || r.targetUserId?.id || r.targetUserId;
        const dayKey = String(r.date || '').slice(8, 10);
        if (tid && /^\d{2}$/.test(dayKey)) {
          byStudentDay[`${tid}|${dayKey}`] = r.status;
        }
      });
      const headCells = days.map((d) => {
        const label = String(d).padStart(2, '0');
        return `<th title="${label}-${String(month).padStart(2, '0')}-${year}">${label}</th>`;
      }).join('');
      let presentCount = 0;
      let absentCount = 0;
      let leaveCount = 0;
      let lateCount = 0;
      const matrixRows = students.map((student) => {
        const id = mgmtStudentId(student);
        let p = 0;
        let a = 0;
        let l = 0;
        let lt = 0;
        const values = days.map((d) => {
          const status = byStudentDay[`${id}|${String(d).padStart(2, '0')}`];
          if (status === 'Present') { presentCount += 1; p += 1; return 'P'; }
          if (status === 'Absent') { absentCount += 1; a += 1; return 'A'; }
          if (status === 'Leave') { leaveCount += 1; l += 1; return 'L'; }
          if (status === 'Late') { lateCount += 1; lt += 1; return 'Lt'; }
          return '–';
        });
        const totalMarked = p + a + l + lt;
        const pct = totalMarked ? Math.round(((p + lt * 0.5) / totalMarked) * 100) : 0;
        return { name: student.name || '', values, p, a, l, pct };
      });
      att.matrixExport = {
        group: scopeLabel,
        monthName,
        year,
        days,
        students: matrixRows
      };
      const cellBadge = (value) => {
        if (value === 'P') return '<span class="att-badge att-badge-present" title="Present">P</span>';
        if (value === 'A') return '<span class="att-badge att-badge-absent" title="Absent">A</span>';
        if (value === 'L') return '<span class="att-badge att-badge-leave" title="Leave">L</span>';
        if (value === 'Lt') return '<span class="att-badge att-badge-late" title="Late">Lt</span>';
        return '<span class="att-none" title="Not marked">–</span>';
      };
      const rows = matrixRows.map((row) =>
        `<tr><td><div class="mg-name">${mgmtEsc(row.name)}</div></td>${row.values.map((value) => `<td>${cellBadge(value)}</td>`).join('')}<td><strong>${row.p}</strong></td><td><strong>${row.a}</strong></td><td><strong>${row.l}</strong></td><td><strong>${row.pct}%</strong></td></tr>`
      ).join('');
      const markedCount = presentCount + absentCount + leaveCount + lateCount;
      const percentage = markedCount ? Math.round(((presentCount + lateCount * 0.5) / markedCount) * 100) : 0;
      if (infoEl) infoEl.textContent = `${monthName} ${year} · Present ${presentCount} · Absent ${absentCount} · Leave ${leaveCount} · Attendance ${percentage}%`;
      container.innerHTML = `
        <div class="att-table-wrap">
          <table class="mg-table att-matrix">
            <thead><tr><th>Student Name</th>${headCells}<th title="Total Present">P</th><th title="Total Absent">A</th><th title="Total Leave">L</th><th title="Attendance %">%</th></tr></thead>
            <tbody>${rows}</tbody>
          </table>
        </div>`;
    } catch (err) {
      container.innerHTML = `<div class="mg-empty"><i class="fa-solid fa-triangle-exclamation"></i>${mgmtEsc(err.message || 'Could not load attendance history.')}</div>`;
    }
  },

  downloadAttendanceCsv() {
    const matrix = mgmtState.att.matrixExport;
    if (!matrix) {
      ui.toast('Load attendance history for a sport and month before exporting.', 'error');
      return;
    }
    const csvCell = (value) => `"${String(value ?? '').replace(/"/g, '""')}"`;
    const lines = [
      [csvCell('Sport / Group'), csvCell(matrix.group)].join(','),
      [csvCell('Month'), csvCell(`${matrix.monthName} ${matrix.year}`)].join(','),
      '',
      [ 'Student Name', ...matrix.days.map((day) => String(day).padStart(2, '0')), 'Present', 'Absent', 'Leave', 'Attendance %' ],
      ...matrix.students.map((student) => [student.name, ...student.values, student.p, student.a, student.l, `${student.pct}%`])
    ].map((row) => Array.isArray(row) ? row.map(csvCell).join(',') : row);
    const blob = new Blob([`\uFEFF${lines.join('\r\n')}`], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    const slug = String(mgmtState.att.histGroup || mgmtState.att.histSport || 'attendance').toLowerCase().replace(/[^a-z0-9]+/g, '-');
    link.download = `attendance-${slug}-${matrix.year}-${String(mgmtState.att.histMonthNum).padStart(2, '0')}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  },

  printAttendanceMatrix() {
    const matrix = mgmtState.att.matrixExport;
    if (!matrix) {
      ui.toast('Load attendance history for a sport and month before printing.', 'error');
      return;
    }
    const printWindow = window.open('', '_blank');
    if (!printWindow) {
      ui.toast('Allow pop-ups to open the print-friendly attendance view.', 'error');
      return;
    }
    const headers = matrix.days.map((day) => `<th>${String(day).padStart(2, '0')}</th>`).join('');
    const rows = matrix.students.map((student) =>
      `<tr><th scope="row">${mgmtEsc(student.name)}</th>${student.values.map((value) => `<td>${value}</td>`).join('')}<td>${student.p}</td><td>${student.a}</td><td>${student.l}</td><td>${student.pct}%</td></tr>`
    ).join('');
    printWindow.document.open();
    printWindow.document.write(`<!doctype html>
      <html><head><meta charset="utf-8"><title>${mgmtEsc(matrix.group)} Attendance — ${mgmtEsc(matrix.monthName)} ${matrix.year}</title>
      <style>
        @page{size:landscape;margin:12mm}*{box-sizing:border-box}
        body{font:12px Arial,sans-serif;color:#172033;margin:0}
        h1{font-size:20px;margin:0 0 5px;color:#07552f}
        p{font-size:11px;color:#52665a;margin:0 0 14px}
        table{width:100%;border-collapse:collapse;table-layout:fixed}
        th,td{border:1px solid #bdcfc2;padding:5px 3px;text-align:center;overflow-wrap:anywhere}
        thead th{background:#edf8f2;color:#07552f}
        th:first-child{width:190px;text-align:left}
        tbody th{font-weight:600;background:#f8fbf9}
        @media print{body{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
      </style></head><body>
      <h1>${mgmtEsc(matrix.group)} — Attendance</h1>
      <p>${mgmtEsc(matrix.monthName)} ${matrix.year} · P = Present · A = Absent · L = Leave · – = not marked</p>
      <table><thead><tr><th>Student Name</th>${headers}<th>P</th><th>A</th><th>L</th><th>%</th></tr></thead><tbody>${rows}</tbody></table>
      <script>window.addEventListener('load',()=>setTimeout(()=>window.print(),150));</script>
      </body></html>`);
    printWindow.document.close();
  },

  // ---------------- Fees ----------------
  async renderFees(content) {
    content.className = 'mgmt-page';
    await this.loadMeta();
    this.applyDefaults('fees');
    const fees = mgmtState.fees;
    await loadTrainingSchedules(true);
    const feeSchedules = trainingSchedulesCache?.groups || TRAINING_GROUP_FALLBACK;
    const feePermitted = (trainingSchedulesCache?.yourGroups && trainingSchedulesCache.yourGroups.length)
      ? feeSchedules.filter((g) => trainingSchedulesCache.yourGroups.includes(g.group))
      : feeSchedules;
    if (!fees.group || !feePermitted.some((g) => g.group === fees.group)) {
      const feeDefault = feePermitted[0] || null;
      if (feeDefault) {
        fees.group = feeDefault.group;
        const config = SHARED_GROUP_CARDS.find((g) => g.group === feeDefault.group);
        if (config) fees.sport = config.sport;
      }
    }
    const locked = Boolean(mgmtState.meta?.coachSport);
    const nowYear = new Date().getFullYear();
    const yearOptions = [];
    for (let y = nowYear + 1; y >= nowYear - 5; y -= 1) {
      yearOptions.push(`<option value="${y}" ${y === fees.year ? 'selected' : ''}>${y}</option>`);
    }
    const monthOptions = MGMT_MONTHS.map((name, i) =>
      `<option value="${i + 1}" ${i + 1 === fees.month ? 'selected' : ''}>${name}</option>`).join('');

    content.innerHTML = `
      <section aria-label="Fees heading">
        <div class="tg-page-head">
          <div>
            <h1 class="tg-page-title">Fees Management</h1>
            <p class="tg-page-sub">Review balances and record academy payments.</p>
          </div>
        </div>
      </section>
      ${sharedGroupCards(feePermitted, fees.group, 'fees')}
      <section class="mgmt-card mgmt-filters" aria-label="Fees filters">
        <div class="mgmt-filter-grid">
          <div class="mgmt-field">
            <label for="mg-fee-sport">Select Sport</label>
            <select id="mg-fee-sport" class="mg-input" ${locked ? 'disabled' : ''} onchange="window.mgmt.feeFilterChanged()">${this.sportOptions(fees.sport)}</select>
            ${locked ? '<div class="mg-sub">Your assigned sport</div>' : ''}
          </div>
          <div class="mgmt-field">
            <label for="mg-fee-year">Select Year</label>
            <select id="mg-fee-year" class="mg-input" onchange="window.mgmt.feeFilterChanged()">${yearOptions}</select>
          </div>
          <div class="mgmt-field">
            <label for="mg-fee-month">Select Month</label>
            <select id="mg-fee-month" class="mg-input" onchange="window.mgmt.feeFilterChanged()">${monthOptions}</select>
          </div>
          <div class="mgmt-field">
            <label for="mg-fee-search">Search Student</label>
            <input id="mg-fee-search" type="search" class="mg-input" placeholder="Name or Student ID" value="${mgmtEsc(fees.search)}" oninput="window.mgmt.feeSearchChanged(this.value)" />
          </div>
        </div>
      </section>

      <div id="mg-fee-summary"></div>
      <div id="mg-fee-list"><div class="mg-empty"><i class="fa-solid fa-spinner fa-spin"></i>Loading fee list…</div></div>`;

    await this.loadFeesList();
    this.refreshSharedGroupCounts(feePermitted);
  },

  feeFilterChanged() {
    const fees = mgmtState.fees;
    fees.page = 1;
    fees.sport = document.getElementById('mg-fee-sport')?.value || fees.sport;
    fees.year = Number(document.getElementById('mg-fee-year')?.value || fees.year);
    fees.month = Number(document.getElementById('mg-fee-month')?.value || fees.month);
    const matching = SHARED_GROUP_CARDS.find((g) => g.sport === fees.sport && g.group === fees.group)
      || SHARED_GROUP_CARDS.find((g) => g.sport === fees.sport);
    fees.group = matching ? matching.group : '';
    document.querySelectorAll('.shared-group-card').forEach((card) => {
      const active = Boolean(fees.group) && card.dataset.group === fees.group;
      card.classList.toggle('is-active', active);
      card.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
    this.loadFeesList();
  },

  feeSearchChanged(value) {
    mgmtState.fees.page = 1;
    clearTimeout(this._feeSearchTimer);
    this._feeSearchTimer = setTimeout(() => {
      mgmtState.fees.search = value;
      this.loadFeesList();
    }, 300);
  },

  async loadFeesList() {
    const fees = mgmtState.fees;
    const container = document.getElementById('mg-fee-list');
    if (!container) return;
    try {
      const qs = mgmtQs({ sport: fees.sport, group: fees.group, year: fees.year, month: fees.month, search: fees.search });
      const res = await api.get(`/api/fees/monthly?${qs}`);
      fees.rows = res.data || [];
      fees.page = Math.min(fees.page, Math.max(1, Math.ceil(fees.rows.length / fees.pageSize)));
      const summary = document.getElementById('mg-fee-summary');
      if (summary) summary.innerHTML = this.feesSummaryHtml();
      container.innerHTML = this.feesListHtml();
    } catch (err) {
      const summary = document.getElementById('mg-fee-summary');
      if (summary) summary.innerHTML = '';
      container.innerHTML = `<section class="mgmt-card"><div class="mg-empty"><i class="fa-solid fa-triangle-exclamation"></i>${mgmtEsc(err.message || 'Could not load the fees list.')}</div></section>`;
    }
  },

  feesSummaryHtml() {
    const fees = mgmtState.fees;
    const monthName = MGMT_MONTHS[fees.month - 1];
    const totalFees = fees.rows.reduce((sum, r) => sum + Number(r.monthFee || 0), 0);
    const collected = fees.rows.reduce((sum, r) => sum + Number(r.amountPaid || 0), 0);
    const pending = fees.rows.reduce((sum, r) => sum + Number(r.pendingAmount || 0), 0);
    const paidCount = fees.rows.filter((r) => r.status === 'Paid').length;
    const pendingCount = fees.rows.length - paidCount;
    return `
      <div class="mg-summary-grid six">
        <div class="mg-summary-card"><span>Total Students</span><strong>${fees.rows.length}</strong></div>
        <div class="mg-summary-card"><span>Total Fees</span><strong>${mgmtMoney(totalFees)}</strong></div>
        <div class="mg-summary-card"><span>Total Collected</span><strong style="color:#06703c;">${mgmtMoney(collected)}</strong></div>
        <div class="mg-summary-card"><span>Total Pending</span><strong style="color:${pending > 0 ? '#b45309' : '#06703c'};">${mgmtMoney(pending)}</strong></div>
        <div class="mg-summary-card"><span>Students Paid</span><strong>${paidCount}</strong></div>
        <div class="mg-summary-card"><span>Students Pending</span><strong>${pendingCount}</strong></div>
      </div>
      <p class="mg-filter-note">${monthName} ${fees.year} tuition fees for ${mgmtEsc(fees.sport)}. Kit fees are tracked separately in each student's fee details.</p>`;
  },

  feesListHtml() {
    const fees = mgmtState.fees;
    const monthName = MGMT_MONTHS[fees.month - 1];
    if (!fees.rows.length) {
      return `<section class="mgmt-card"><div class="mg-empty"><i class="fa-solid fa-users-slash"></i>No students found for this sport. Try another sport or clear the search.</div></section>`;
    }
    const totalPages = Math.max(1, Math.ceil(fees.rows.length / fees.pageSize));
    fees.page = Math.min(fees.page, totalPages);
    const offset = (fees.page - 1) * fees.pageSize;
    const pageRows = fees.rows.slice(offset, offset + fees.pageSize);
    const pendingRows = pageRows.filter((r) => r.status !== 'Paid');
    const paidRows = pageRows.filter((r) => r.status === 'Paid');
    const serialFor = (row) => fees.rows.indexOf(row) + 1;
    const formatPaymentDate = (value) => formatDisplayDate(value);

    const pendingHtml = pendingRows.map((r) => `
      <tr>
        <td data-label="S.No">${serialFor(r)}</td>
        <td data-label="Student Name">
          <div class="mg-name">${mgmtEsc(r.name || '')}</div>
          <div class="mg-sub">${mgmtEsc(r.username || r.studentId)}</div>
        </td>
        <td data-label="Sport">${mgmtEsc(r.sport || fees.sport)}</td>
        <td data-label="Monthly Fee"><span class="mg-money">${mgmtMoney(r.monthFee)}</span></td>
        <td data-label="Paid"><span class="mg-money" style="color:#06703c;">${mgmtMoney(r.amountPaid)}</span></td>
        <td data-label="Due"><span class="mg-money" style="color:#b45309;">${mgmtMoney(r.pendingAmount)}</span></td>
        <td data-label="Payment Date">${mgmtEsc(formatPaymentDate(r.latestPaymentDate))}</td>
        <td data-label="Status">${mgmtPill(r.status || 'Pending')}</td>
        <td data-label="Action">
          <div class="mg-actions">
            <button type="button" class="mg-action-btn mg-action-btn-primary" onclick="window.mgmt.openRecordPayment('${mgmtEsc(r.studentId)}')"><i class="fa-solid fa-indian-rupee-sign"></i>Record Payment</button>
            <button type="button" class="mg-action-btn" title="View Details" aria-label="View Details" onclick="window.mgmt.openFeeHistory('${mgmtEsc(r.studentId)}')"><i class="fa-solid fa-eye"></i></button>
            <button type="button" class="mg-action-btn" title="View Payment History" aria-label="View Payment History" onclick="window.mgmt.openFeeHistory('${mgmtEsc(r.studentId)}', true)"><i class="fa-solid fa-clock-rotate-left"></i></button>
          </div>
        </td>
      </tr>`).join('');

    const paidHtml = paidRows.map((r) => `
      <tr>
        <td data-label="S.No">${serialFor(r)}</td>
        <td data-label="Student Name">
          <button type="button" class="mg-name-btn" title="View fee details" onclick="window.mgmt.openFeeHistory('${mgmtEsc(r.studentId)}')">
            <span class="mg-name">${mgmtEsc(r.name || '')}</span>
            <span class="mg-sub" style="display:block;">${mgmtEsc(r.username || r.studentId)}</span>
          </button>
        </td>
        <td data-label="Sport">${mgmtEsc(r.sport || fees.sport)}</td>
        <td data-label="Monthly Fee"><span class="mg-money">${mgmtMoney(r.monthFee)}</span></td>
        <td data-label="Paid"><span class="mg-money" style="color:#06703c;">${mgmtMoney(r.amountPaid)}</span></td>
        <td data-label="Due"><span class="mg-money" style="color:#06703c;">${mgmtMoney(r.pendingAmount)}</span></td>
        <td data-label="Payment Date">${mgmtEsc(formatPaymentDate(r.latestPaymentDate))}</td>
        <td data-label="Status">${mgmtPill(r.status)}</td>
        <td data-label="Actions">
          <div class="mg-actions">
            <button type="button" class="mg-action-btn" title="View Details" onclick="window.mgmt.openFeeHistory('${mgmtEsc(r.studentId)}')"><i class="fa-solid fa-eye"></i>View</button>
            <button type="button" class="mg-action-btn" title="View Payment History" onclick="window.mgmt.openFeeHistory('${mgmtEsc(r.studentId)}', true)"><i class="fa-solid fa-clock-rotate-left"></i>History</button>
          </div>
        </td>
      </tr>`).join('');

    return `
      <section class="mgmt-card" aria-label="Pending payments">
        <div class="mg-toolbar">
          <div><h2>Pending Payments</h2><p>${pendingRows.length} shown · ${monthName} ${fees.year}</p></div>
        </div>
        <div class="mg-table-wrap">
          ${pendingRows.length ? `
          <table class="mg-table">
            <thead><tr><th>S.No</th><th>Student Name</th><th>Sport</th><th>Monthly Fee</th><th>Paid</th><th>Due</th><th>Payment Date</th><th>Status</th><th>Actions</th></tr></thead>
            <tbody>${pendingHtml}</tbody>
          </table>` : `<div class="mg-empty"><i class="fa-solid fa-circle-check"></i>No pending payments for ${monthName} ${fees.year}.</div>`}
        </div>
      </section>
      <section class="mgmt-card" aria-label="Paid payments" style="margin-top:20px;">
        <div class="mg-toolbar">
          <div><h2>Paid Payments</h2><p>${paidRows.length} shown · ${monthName} ${fees.year}</p></div>
        </div>
        <div class="mg-table-wrap">
          ${paidRows.length ? `
          <table class="mg-table">
            <thead><tr><th>S.No</th><th>Student Name</th><th>Sport</th><th>Monthly Fee</th><th>Paid</th><th>Due</th><th>Payment Date</th><th>Status</th><th>Actions</th></tr></thead>
            <tbody>${paidHtml}</tbody>
          </table>` : `<div class="mg-empty"><i class="fa-solid fa-receipt"></i>No fully paid students for ${monthName} ${fees.year} yet.</div>`}
        </div>
      </section>
      <div class="sl-pagination" aria-label="Fee list pagination">
        <button type="button" class="mg-btn mg-btn-outline" ${fees.page <= 1 ? 'disabled' : ''} onclick="window.mgmt.feePage(${fees.page - 1})">Previous</button>
        <span>Page ${fees.page} of ${totalPages} · ${fees.rows.length} records</span>
        <button type="button" class="mg-btn mg-btn-outline" ${fees.page >= totalPages ? 'disabled' : ''} onclick="window.mgmt.feePage(${fees.page + 1})">Next</button>
      </div>`;
  },

  feePage(page) {
    const fees = mgmtState.fees;
    fees.page = Math.max(1, Math.min(Number(page) || 1, Math.max(1, Math.ceil(fees.rows.length / fees.pageSize))));
    const container = document.getElementById('mg-fee-list');
    if (container) container.innerHTML = this.feesListHtml();
  },

  async openRecordPayment(studentId) {
    const fees = mgmtState.fees;
    let row = fees.rows.find((r) => String(r.studentId) === String(studentId));
    if (!row) {
      try {
        const res = await api.get(`/api/students/${encodeURIComponent(studentId)}/profile`);
        const s = res.data || {};
        row = {
          studentId: s._id || s.id || studentId,
          username: s.username || '',
          name: s.name || 'Student',
          sport: s.sport || '',
          kitType: s.kitType || 'No Kit',
          monthFee: Number(s.monthlyFee || 0),
          amountPaid: 0,
          pendingAmount: Number(s.monthlyFee || 0),
          kitFees: s.kitFees || { total: 0, paid: 0, due: 0 }
        };
      } catch {
        ui.toast('Could not load student fee record.', 'error');
        return;
      }
    }
    mgmtState.paymentStudentId = studentId;
    const yearOptions = [];
    for (let y = fees.year + 1; y >= fees.year - 5; y -= 1) {
      yearOptions.push(`<option value="${y}" ${y === fees.year ? 'selected' : ''}>${y}</option>`);
    }
    const monthOptions = MGMT_MONTHS.map((name, i) =>
      `<option value="${i + 1}" ${i + 1 === fees.month ? 'selected' : ''}>${name}</option>`).join('');

    document.getElementById('record-payment-content').innerHTML = `
      <div class="p-6 sm:p-7">
        <div class="flex items-start justify-between gap-3 mb-5 modal-sticky-head">
          <div>
            <h3 class="text-lg font-extrabold text-slate-900" style="font-family:'Poppins',sans-serif;">Record Payment</h3>
            <p class="text-xs text-slate-500 mt-1">${mgmtEsc(row.name)} · <span class="font-mono font-bold">${mgmtEsc(row.username)}</span> · ${mgmtEsc(row.sport)}</p>
          </div>
          <button type="button" onclick="window.ui.closeModal('modal-record-payment')" class="text-slate-400 hover:text-slate-700 p-1 cursor-pointer" aria-label="Close"><i class="fa-solid fa-xmark text-lg"></i></button>
        </div>

        <div class="grid grid-cols-2 gap-2 mb-5 text-center">
          <div class="rounded-xl bg-slate-50 border border-slate-200 p-3"><p class="text-[10px] font-bold text-slate-500 uppercase">Monthly Tuition</p><p class="font-extrabold text-slate-900">${mgmtMoney(row.monthFee)}</p><p class="text-[10px] text-slate-500 mt-0.5">Paid ${mgmtMoney(row.amountPaid)} · Due ${mgmtMoney(row.pendingAmount)}</p></div>
          <div class="rounded-xl bg-amber-50 border border-amber-200 p-3"><p class="text-[10px] font-bold text-amber-700 uppercase">Kit (${mgmtEsc(row.kitType || 'No Kit')})</p><p class="font-extrabold text-amber-900">${mgmtMoney(row.kitFees?.total || 0)}</p><p class="text-[10px] text-amber-700 mt-0.5">Paid ${mgmtMoney(row.kitFees?.paid || 0)} · Due ${mgmtMoney(row.kitFees?.due || 0)}</p></div>
        </div>

        <form onsubmit="window.mgmt.submitPayment(event)" class="space-y-4">
          <input type="hidden" id="rp-student-id" value="${mgmtEsc(studentId)}" />
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block text-xs font-semibold text-slate-700 uppercase mb-1">Fee Category</label>
              <select id="rp-category" class="mg-input" onchange="window.mgmt.onPaymentCategoryChange()">
                <option value="tuition" selected>Tuition Fee</option>
                <option value="kit">Sports Kit / Uniform Fee</option>
              </select>
            </div>
            <div id="rp-kit-type-wrap" class="hidden">
              <label class="block text-xs font-semibold text-slate-700 uppercase mb-1">Kit Package</label>
              <select id="rp-kit-type" class="mg-input">
                <option value="Baby Kit" ${(row.kitType === 'Baby Kit') ? 'selected' : ''}>Baby Kit</option>
                <option value="Big Kit" ${(row.kitType === 'Big Kit') ? 'selected' : ''}>Big Kit</option>
                <option value="No Kit" ${(!row.kitType || row.kitType === 'No Kit') ? 'selected' : ''}>No Kit</option>
              </select>
            </div>
          </div>
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block text-xs font-semibold text-slate-700 uppercase mb-1">Year</label>
              <select id="rp-year" class="mg-input">${yearOptions}</select>
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 uppercase mb-1">Month</label>
              <select id="rp-month" class="mg-input">${monthOptions}</select>
            </div>
          </div>
          <div class="grid grid-cols-2 gap-3">
            <div id="rp-monthly-fee-wrap">
              <label class="block text-xs font-semibold text-slate-700 uppercase mb-1">Monthly Fee (₹)</label>
              <input id="rp-monthly-fee" type="number" min="0" class="mg-input" value="${Number(row.monthFee || 0)}" />
            </div>
            <div id="rp-kit-total-wrap" class="hidden">
              <label class="block text-xs font-semibold text-slate-700 uppercase mb-1">Kit Total Fee (₹)</label>
              <input id="rp-kit-total" type="number" min="0" class="mg-input" value="${Number(row.kitFees?.total || 0)}" />
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 uppercase mb-1">Payment Amount (₹) *</label>
              <input id="rp-amount" type="number" min="1" step="any" required class="mg-input" placeholder="e.g. 1500" />
            </div>
          </div>
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block text-xs font-semibold text-slate-700 uppercase mb-1">Payment Method</label>
              <select id="rp-method" class="mg-input">
                <option>Cash</option><option>UPI</option><option>Bank Transfer</option><option>Card</option><option>Cheque</option><option>Online</option>
              </select>
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 uppercase mb-1">Payment Date</label>
              <input id="rp-date" type="date" class="mg-input" value="${localISODate()}" />
            </div>
          </div>
          <div>
            <label class="block text-xs font-semibold text-slate-700 uppercase mb-1">Reference / Transaction ID</label>
            <input id="rp-reference" type="text" class="mg-input" placeholder="Optional" />
          </div>
          <div>
            <label class="block text-xs font-semibold text-slate-700 uppercase mb-1">Note</label>
            <input id="rp-note" type="text" class="mg-input" placeholder="Optional note" />
          </div>
          <p class="text-[11px] text-slate-500">The payment is saved as a new transaction. Previous payments are never overwritten, and the student's overall balance due is updated automatically.</p>
          <div class="flex justify-end gap-3 pt-1">
            <button type="button" class="mg-btn mg-btn-outline" onclick="window.ui.closeModal('modal-record-payment')">Cancel</button>
            <button type="submit" class="mg-btn mg-btn-primary"><i class="fa-solid fa-check"></i> Save Payment</button>
          </div>
        </form>
      </div>`;
    ui.openModal('modal-record-payment');
  },

  onPaymentCategoryChange() {
    const cat = document.getElementById('rp-category')?.value || 'tuition';
    const isKit = cat === 'kit';
    document.getElementById('rp-kit-type-wrap')?.classList.toggle('hidden', !isKit);
    document.getElementById('rp-kit-total-wrap')?.classList.toggle('hidden', !isKit);
    document.getElementById('rp-monthly-fee-wrap')?.classList.toggle('hidden', isKit);
  },

  async submitPayment(e) {
    e.preventDefault();
    const category = document.getElementById('rp-category')?.value || 'tuition';
    const payload = {
      studentId: document.getElementById('rp-student-id').value,
      category,
      year: Number(document.getElementById('rp-year').value),
      month: Number(document.getElementById('rp-month').value),
      monthlyFee: Number(document.getElementById('rp-monthly-fee').value || 0),
      kitType: document.getElementById('rp-kit-type')?.value || '',
      kitTotal: Number(document.getElementById('rp-kit-total')?.value || 0),
      amount: Number(document.getElementById('rp-amount').value || 0),
      method: document.getElementById('rp-method').value,
      paymentDate: document.getElementById('rp-date').value || localISODate(),
      reference: document.getElementById('rp-reference').value.trim(),
      note: document.getElementById('rp-note').value.trim()
    };
    try {
      const res = await api.post('/api/fees/payments', payload);
      ui.closeModal('modal-record-payment');
      const m = res.data?.month;
      ui.toast(category === 'kit' ? (res.message || 'Kit payment recorded.') : (m ? `Payment saved — ${MGMT_MONTHS[m.month - 1]}: ${m.status} · Pending ${mgmtMoney(m.pendingAmount)}` : (res.message || 'Payment recorded.')), 'success');
      await this.loadFeesList();
      if (mgmtState.fees.detailStudentId && String(mgmtState.fees.detailStudentId) === String(payload.studentId)
        && !document.getElementById('modal-fee-history')?.classList.contains('hidden')) {
        await this.openFeeHistory(payload.studentId, mgmtState.fees.detailYear, true);
      }
    } catch (err) {
      ui.toast(err.message || 'Could not record payment.', 'error');
    }
  },

  async openFeeHistory(studentId, yearOrHistory = null, keepOpen = false) {
    const fees = mgmtState.fees;
    const focusHistory = yearOrHistory === true;
    const year = typeof yearOrHistory === 'number' ? yearOrHistory : fees.detailYear || fees.year;
    fees.detailStudentId = studentId;
    fees.detailYear = year;

    const container = document.getElementById('fee-history-content');
    if (!container) return;
    if (!keepOpen) container.innerHTML = '<div class="mg-empty"><i class="fa-solid fa-spinner fa-spin"></i>Loading payment history…</div>';
    ui.openModal('modal-fee-history');

    try {
      const res = await api.get(`/api/fees/students/${encodeURIComponent(studentId)}/history?year=${year}`);
      const data = res.data;
      const student = data.student || {};
      const totals = data.totals || {};
      const years = [...new Set([...(data.availableYears || []), year])].sort((a, b) => b - a);
      const yearOptions = years.map((y) => `<option value="${y}" ${y === year ? 'selected' : ''}>${y}</option>`).join('');
      const canManageGroup = ['admin', 'head_coach'].includes(state.user?.role);
      const groupOptionsHtml = groupSelectOptions(slState.groups.length ? slState.groups : TRAINING_GROUP_FALLBACK, deriveGroupClient(student), true);

      const monthRows = (data.months || []).map((m) => `
        <tr>
          <td data-label="Month"><div class="mg-name" style="font-size:13.5px;">${MGMT_MONTHS[m.month - 1]}</div></td>
          <td data-label="Total Fee"><span class="mg-money">${mgmtMoney(m.monthFee)}</span></td>
          <td data-label="Amount Paid"><span class="mg-money" style="color:#06703c;">${mgmtMoney(m.amountPaid)}</span></td>
          <td data-label="Pending"><span class="mg-money" style="color:${Number(m.pendingAmount) > 0 ? '#b45309' : '#06703c'};">${mgmtMoney(m.pendingAmount)}</span></td>
          <td data-label="Status">${mgmtPill(m.status)}</td>
        </tr>`).join('');

      const txns = data.transactions || [];
      fees.receiptData = new Map();
      const txnRows = txns.length ? txns.map((t) => {
        const recorder = typeof t.recordedBy === 'object' ? (t.recordedBy?.name || '') : '';
        const txnDate = formatDisplayDate(t.paymentDate);
        const catBadge = t.category === 'kit' ? `Kit${t.kitType ? ' (' + t.kitType + ')' : ''}` : 'Tuition';
        const transactionId = t._id ? String(t._id) : '';
        const monthSummary = (data.months || []).find((m) => Number(m.month) === Number(t.month));
        if (transactionId) {
          fees.receiptData.set(transactionId, {
            payment: t,
            student,
            monthlyFee: monthSummary?.monthFee,
            remainingBalance: monthSummary?.pendingAmount
          });
        }
        return `
          <tr>
            <td data-label="Date">${mgmtEsc(txnDate)}</td>
            <td data-label="For Month">${MGMT_MONTHS[Number(t.month) - 1] || t.month} ${mgmtEsc(t.year)} <div class="mg-sub">${mgmtEsc(catBadge)}</div></td>
            <td data-label="Amount"><span class="mg-money" style="color:#06703c;">${mgmtMoney(t.amount)}</span></td>
            <td data-label="Method">${mgmtEsc(t.method || '—')}${t.reference ? `<div class="mg-sub">Ref: ${mgmtEsc(t.reference)}</div>` : ''}</td>
            <td data-label="Recorded By">${mgmtEsc(recorder || 'Academy')}</td>
            <td data-label="Receipt">${transactionId ? `<button type="button" class="mg-action-btn" onclick="window.mgmt.printPaymentReceipt('${mgmtEsc(transactionId)}')"><i class="fa-solid fa-print"></i>Print Receipt</button>` : '—'}</td>
          </tr>`;
      }).join('') : '<tr><td colspan="6"><div class="mg-empty" style="padding:22px;">No payment transactions recorded for this year yet.</div></td></tr>';

      container.innerHTML = `
        <div class="p-6 sm:p-7">
          <div class="flex items-start justify-between gap-3 mb-1 modal-sticky-head">
            <div>
              <h3 class="text-lg font-extrabold text-slate-900" style="font-family:'Poppins',sans-serif;">${mgmtEsc(student.name || 'Student')}</h3>
              <p class="text-xs text-slate-500 mt-1"><span class="font-mono font-bold">${mgmtEsc(student.username || studentId)}</span> · ${mgmtEsc(student.sport || '')} · Monthly fee ${mgmtMoney(data.monthlyFee)}</p>
            </div>
            <button type="button" onclick="window.ui.closeModal('modal-fee-history')" class="text-slate-400 hover:text-slate-700 p-1 cursor-pointer" aria-label="Close"><i class="fa-solid fa-xmark text-lg"></i></button>
          </div>

          <div class="flex flex-wrap items-end justify-between gap-3 mb-4 mt-4">
            <div class="mgmt-field" style="min-width:150px;">
              <label for="mg-history-year">Payment Year</label>
              <select id="mg-history-year" class="mg-input" onchange="window.mgmt.changeHistoryYear(this.value)">${yearOptions}</select>
            </div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;">
              ${canManageGroup ? `
              <select id="mg-student-group" class="mg-status-select" aria-label="Assign training group">${groupOptionsHtml}</select>
              <button type="button" class="mg-action-btn" onclick="window.mgmt.saveStudentGroup('${mgmtEsc(studentId)}')"><i class="fa-solid fa-users-gear"></i>Save Group</button>` : ''}
              <button type="button" class="mg-btn mg-btn-primary" onclick="window.mgmt.openRecordPayment('${mgmtEsc(studentId)}')"><i class="fa-solid fa-indian-rupee-sign"></i>Record Payment</button>
            </div>
          </div>

          <div class="mg-summary-grid mb-5">
            <div class="mg-summary-card"><span>Total Fee — ${year}</span><strong>${mgmtMoney(totals.totalFeeYear)}</strong></div>
            <div class="mg-summary-card"><span>Total Paid — ${year}</span><strong style="color:#06703c;">${mgmtMoney(totals.totalPaidYear)}</strong></div>
            <div class="mg-summary-card"><span>Outstanding — ${year}</span><strong style="color:#b45309;">${mgmtMoney(totals.outstandingYear)}</strong></div>
          </div>
          <p class="text-[11.5px] text-slate-500 mb-5">Overall tuition balance: <strong class="text-slate-700">${mgmtMoney(student.fees?.due)}</strong> due of ${mgmtMoney(student.fees?.total)} total (${mgmtMoney(student.fees?.paid)} paid overall). Monthly rows below are built from the payment transaction ledger.</p>

          <h4 class="font-extrabold text-slate-900 mb-2" style="font-family:'Poppins',sans-serif;">Month-wise Status — ${year}</h4>
          <div class="mg-table-wrap" style="border:1px solid #e2ece4;border-radius:14px;overflow:hidden;margin-bottom:20px;">
            <table class="mg-table">
              <thead><tr><th>Month</th><th>Total Fee</th><th>Amount Paid</th><th>Pending</th><th>Status</th></tr></thead>
              <tbody>${monthRows}</tbody>
            </table>
          </div>

          <h4 class="font-extrabold text-slate-900 mb-2" id="mg-history-transactions" style="font-family:'Poppins',sans-serif;">Payment Transactions — ${year}</h4>
          <div class="mg-table-wrap" style="border:1px solid #e2ece4;border-radius:14px;overflow:hidden;">
            <table class="mg-table">
              <thead><tr><th>Date</th><th>For Month</th><th>Amount</th><th>Method</th><th>Recorded By</th><th>Receipt</th></tr></thead>
              <tbody>${txnRows}</tbody>
            </table>
          </div>
          <p class="text-[11px] text-slate-500 mt-3">Transactions are append-only: earlier months and years remain available above and are never overwritten.</p>
        </div>`;

      if (focusHistory) {
        setTimeout(() => document.getElementById('mg-history-transactions')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
      }
    } catch (err) {
      container.innerHTML = `<div class="p-6"><div class="mg-inline-error">${mgmtEsc(err.message || 'Could not load fee history.')}</div><div class="flex justify-end mt-4"><button type="button" class="mg-btn mg-btn-outline" onclick="window.ui.closeModal('modal-fee-history')">Close</button></div></div>`;
    }
  },

  printPaymentReceipt(transactionId) {
    const receipt = mgmtState.fees.receiptData.get(String(transactionId));
    if (!receipt || !receipt.payment?._id) {
      ui.toast('This transaction does not have a receipt number.', 'error');
      return;
    }
    const { payment, student } = receipt;
    const printWindow = window.open('', '_blank');
    if (!printWindow) {
      ui.toast('Allow pop-ups to open the payment receipt.', 'error');
      return;
    }
    const academyName = 'Vendhan Sports Academy';
    const logoUrl = state.academyInfo?.logoUrl || '';
    const paymentDate = formatDisplayDate(payment.paymentDate);
    const period = `${MGMT_MONTHS[Number(payment.month) - 1] || payment.month} ${payment.year}`;
    const balance = Number.isFinite(Number(receipt.remainingBalance)) ? mgmtMoney(receipt.remainingBalance) : '—';
    printWindow.document.open();
    printWindow.document.write(`<!doctype html>
      <html><head><meta charset="utf-8"><title>Receipt ${mgmtEsc(payment._id)}</title>
      <style>
        *{box-sizing:border-box}body{margin:0;padding:36px;font:14px Arial,sans-serif;color:#172033;background:#f4f7f5}
        .receipt{max-width:680px;margin:0 auto;background:#fff;border:1px solid #dce8df;padding:34px}
        header{display:flex;align-items:center;gap:14px;border-bottom:2px solid #07552f;padding-bottom:18px;margin-bottom:22px}
        img{width:58px;height:58px;object-fit:contain}h1{font-size:22px;color:#07552f;margin:0 0 5px}
        .sub{color:#607469;font-size:12px}.number{margin-left:auto;text-align:right;font-size:12px;color:#607469}
        .number strong{display:block;color:#172033;font-size:13px;overflow-wrap:anywhere}
        h2{font-size:18px;margin:0 0 20px}.rows{border-top:1px solid #e5eee8}
        .row{display:flex;justify-content:space-between;gap:20px;padding:13px 0;border-bottom:1px solid #e5eee8}
        .row span{color:#607469}.row strong{text-align:right;overflow-wrap:anywhere}
        .amount{margin-top:20px;padding:18px;background:#edf8f2;text-align:center;border-radius:10px}
        .amount span{display:block;color:#52665a;font-size:11px;text-transform:uppercase;letter-spacing:.08em}
        .amount strong{display:block;margin-top:5px;font-size:27px;color:#07552f}
        footer{margin-top:24px;color:#607469;font-size:11px;text-align:center}
        @media print{body{padding:0;background:#fff}.receipt{border:0;max-width:none;padding:18px}}
      </style></head><body>
      <main class="receipt">
        <header>${logoUrl ? `<img src="${mgmtEsc(logoUrl)}" alt="">` : ''}
          <div><h1>${academyName}</h1><div class="sub">Payment receipt</div></div>
          <div class="number">Receipt No.<strong>${mgmtEsc(payment._id)}</strong></div>
        </header>
        <h2>Payment received</h2>
        <div class="rows">
          <div class="row"><span>Student</span><strong>${mgmtEsc(student.name || '')}</strong></div>
          <div class="row"><span>Sport</span><strong>${mgmtEsc(payment.sport || student.sport || '')}</strong></div>
          <div class="row"><span>Payment date</span><strong>${mgmtEsc(paymentDate)}</strong></div>
          <div class="row"><span>For period</span><strong>${mgmtEsc(period)}</strong></div>
          <div class="row"><span>Payment method</span><strong>${mgmtEsc(payment.method || '—')}</strong></div>
          ${Number.isFinite(Number(receipt.monthlyFee)) ? `<div class="row"><span>Remaining balance for ${mgmtEsc(period)}</span><strong>${balance}</strong></div>` : ''}
        </div>
        <div class="amount"><span>Amount received</span><strong>${mgmtMoney(payment.amount)}</strong></div>
        <footer>Generated from the academy payment transaction record.</footer>
      </main>
      <script>window.addEventListener('load',()=>setTimeout(()=>window.print(),150));</script>
      </body></html>`);
    printWindow.document.close();
  },

  changeHistoryYear(year) {
    const id = mgmtState.fees.detailStudentId;
    if (id) this.openFeeHistory(id, Number(year), true);
  },

  async saveStudentGroup(studentId) {
    const trainingGroup = document.getElementById('mg-student-group')?.value || '';
    if (!trainingGroup) {
      ui.toast('Choose a training group first.', 'error');
      return;
    }
    try {
      await api.put(`/api/students/${encodeURIComponent(studentId)}`, { trainingGroup });
      const grp = (slState.groups || TRAINING_GROUP_FALLBACK).find((g) => g.group === trainingGroup);
      ui.toast(`Student moved to ${grp ? grp.label : trainingGroup}.`, 'success');
      trainingSchedulesCache = trainingSchedulesCache;
      if (document.getElementById('sl-list')) await window.router.loadStudentList(state.user.role !== 'coach');
      await this.loadFeesList();
      await this.openFeeHistory(studentId, mgmtState.fees.detailYear, true);
    } catch (err) {
      ui.toast(err.message || 'Could not update training group.', 'error');
    }
  }
};
window.mgmt = mgmt;

// WhatsApp Notifications namespace
const notifications = {
  async testConnection(btn) {
    btn.disabled = true;
    btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin mr-1"></i> Testing...';
    try {
      const res = await api.get('/api/notifications/aisensy/test');
      if (res.success) {
        ui.toast('AiSensy connection successful!', 'success');
        const statusEl = document.querySelector('#notif-stats + div .text-green-600, #notif-stats + div .text-red-600');
        if (statusEl) {
          statusEl.classList.remove('text-red-600');
          statusEl.classList.add('text-green-600');
          statusEl.innerHTML = '<i class="fa-solid fa-circle mr-1" style="font-size:8px;"></i> Connected';
        }
      } else {
        ui.toast(res.message, 'error');
      }
    } catch (err) {
      ui.toast(err.message, 'error');
    } finally {
      btn.disabled = false;
      btn.innerHTML = '<i class="fa-solid fa-rotate-right mr-1"></i> Test Connection';
    }
  },

  updateEmergencyFilter() {
    const filter = document.getElementById('notif-emergency-filter').value;
    document.getElementById('emergency-filter-sport').style.display = filter === 'sport' ? 'block' : 'none';
    document.getElementById('emergency-filter-batch').style.display = filter === 'batch' ? 'block' : 'none';
    document.getElementById('emergency-filter-group').style.display = filter === 'group' ? 'block' : 'none';
    document.getElementById('emergency-filter-students').style.display = filter === 'students' ? 'block' : 'none';
  },

  updateEventFilter() {
    const filter = document.getElementById('notif-event-filter').value;
    document.getElementById('event-filter-sport').style.display = filter === 'sport' ? 'block' : 'none';
    document.getElementById('event-filter-batch').style.display = filter === 'batch' ? 'block' : 'none';
    document.getElementById('event-filter-group').style.display = filter === 'group' ? 'block' : 'none';
    document.getElementById('event-filter-students').style.display = filter === 'students' ? 'block' : 'none';
  },

  async previewEmergencyRecipients() {
    const filter = document.getElementById('notif-emergency-filter').value;
    const payload = { allActiveStudents: filter === 'all' };
    if (filter === 'sport') payload.sport = document.getElementById('notif-emergency-sport').value;
    if (filter === 'batch') payload.batch = document.getElementById('notif-emergency-batch').value;
    if (filter === 'group') payload.trainingGroup = document.getElementById('notif-emergency-group').value;
    if (filter === 'students') payload.studentIds = document.getElementById('notif-emergency-student-ids').value.split(',').map(s => s.trim()).filter(Boolean);

    const resultDiv = document.getElementById('emergency-preview-result');
    resultDiv.classList.remove('hidden');
    resultDiv.innerHTML = '<div class="p-4 bg-blue-50 border border-blue-200 rounded-lg"><i class="fa-solid fa-spinner fa-spin mr-2"></i>Loading...</div>';

    try {
      const res = await api.post('/api/notifications/preview-recipients', payload);
      if (res.success) {
        resultDiv.innerHTML = `
          <div class="p-4 bg-green-50 border border-green-200 rounded-lg">
            <div class="font-semibold text-green-800 mb-2">Recipient Preview</div>
            <div class="grid grid-cols-3 gap-4 text-sm mb-3">
              <div><span class="text-green-700 font-medium">${res.recipientsWithPhone}</span> with phone numbers</div>
              <div><span class="text-red-700 font-medium">${res.recipientsWithoutPhone}</span> without phone numbers</div>
              <div><span class="text-slate-700 font-medium">${res.totalStudents}</span> total students</div>
            </div>
            <details class="mt-2">
              <summary class="cursor-pointer text-sm font-medium text-slate-600">View recipients (${res.recipients.length})</summary>
              <div class="max-h-64 overflow-y-auto mt-2 text-xs">
                ${res.recipients.map(r => `<div class="py-1 border-b border-slate-100">${mgmtEsc(r.name)} (${mgmtEsc(r.username)}) - ${mgmtEsc(r.phone)} [${mgmtEsc(r.sport)}]</div>`).join('')}
              </div>
            </details>
          </div>
        `;
      } else {
        resultDiv.innerHTML = '<div class="p-4 bg-red-50 border border-red-200 rounded-lg text-red-700">' + mgmtEsc(res.message) + '</div>';
      }
    } catch (err) {
      resultDiv.innerHTML = '<div class="p-4 bg-red-50 border border-red-200 rounded-lg text-red-700">Error: ' + mgmtEsc(err.message) + '</div>';
    }
  },

  async previewEventRecipients() {
    const filter = document.getElementById('notif-event-filter').value;
    const payload = { allActiveStudents: filter === 'all' };
    if (filter === 'sport') payload.sport = document.getElementById('notif-event-sport').value;
    if (filter === 'batch') payload.batch = document.getElementById('notif-event-batch').value;
    if (filter === 'group') payload.trainingGroup = document.getElementById('notif-event-group').value;
    if (filter === 'students') payload.studentIds = document.getElementById('notif-event-student-ids').value.split(',').map(s => s.trim()).filter(Boolean);

    const resultDiv = document.getElementById('event-preview-result');
    resultDiv.classList.remove('hidden');
    resultDiv.innerHTML = '<div class="p-4 bg-blue-50 border border-blue-200 rounded-lg"><i class="fa-solid fa-spinner fa-spin mr-2"></i>Loading...</div>';

    try {
      const res = await api.post('/api/notifications/preview-recipients', payload);
      if (res.success) {
        resultDiv.innerHTML = `
          <div class="p-4 bg-green-50 border border-green-200 rounded-lg">
            <div class="font-semibold text-green-800 mb-2">Recipient Preview</div>
            <div class="grid grid-cols-3 gap-4 text-sm mb-3">
              <div><span class="text-green-700 font-medium">${res.recipientsWithPhone}</span> with phone numbers</div>
              <div><span class="text-red-700 font-medium">${res.recipientsWithoutPhone}</span> without phone numbers</div>
              <div><span class="text-slate-700 font-medium">${res.totalStudents}</span> total students</div>
            </div>
            <details class="mt-2">
              <summary class="cursor-pointer text-sm font-medium text-slate-600">View recipients (${res.recipients.length})</summary>
              <div class="max-h-64 overflow-y-auto mt-2 text-xs">
                ${res.recipients.map(r => `<div class="py-1 border-b border-slate-100">${mgmtEsc(r.name)} (${mgmtEsc(r.username)}) - ${mgmtEsc(r.phone)} [${mgmtEsc(r.sport)}]</div>`).join('')}
              </div>
            </details>
          </div>
        `;
      } else {
        resultDiv.innerHTML = '<div class="p-4 bg-red-50 border border-red-200 rounded-lg text-red-700">' + mgmtEsc(res.message) + '</div>';
      }
    } catch (err) {
      resultDiv.innerHTML = '<div class="p-4 bg-red-50 border border-red-200 rounded-lg text-red-700">Error: ' + mgmtEsc(err.message) + '</div>';
    }
  },

  async sendEmergency() {
    const title = document.getElementById('notif-emergency-title').value.trim();
    const message = document.getElementById('notif-emergency-message').value.trim();
    const confirm = document.getElementById('notif-emergency-confirm').checked;

    if (!title || !message) {
      ui.toast('Title and message are required.', 'error');
      return;
    }
    if (!confirm) {
      ui.toast('Please confirm sending the emergency alert.', 'error');
      return;
    }

    const filter = document.getElementById('notif-emergency-filter').value;
    const payload = { title, message, confirmSend: true };
    if (filter === 'sport') payload.sport = document.getElementById('notif-emergency-sport').value;
    if (filter === 'batch') payload.batch = document.getElementById('notif-emergency-batch').value;
    if (filter === 'group') payload.trainingGroup = document.getElementById('notif-emergency-group').value;
    if (filter === 'students') payload.studentIds = document.getElementById('notif-emergency-student-ids').value.split(',').map(s => s.trim()).filter(Boolean);
    if (filter === 'all') payload.allActiveStudents = true;

    const btn = event.target;
    btn.disabled = true;
    btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin mr-1"></i> Sending...';

    try {
      const res = await api.post('/api/notifications/emergency', payload);
      if (res.success) {
        ui.toast(res.message, 'success');
        document.getElementById('notif-emergency-title').value = '';
        document.getElementById('notif-emergency-message').value = '';
        document.getElementById('notif-emergency-confirm').checked = false;
        document.getElementById('emergency-preview-result').classList.add('hidden');
        await router.renderNotificationsPage(document.getElementById('app-page-content'));
      } else {
        ui.toast(res.message, 'error');
      }
    } catch (err) {
      ui.toast(err.message, 'error');
    } finally {
      btn.disabled = false;
      btn.innerHTML = 'Send Emergency Alert';
    }
  },

  async sendEvent() {
    const title = document.getElementById('notif-event-title').value.trim();
    const eventName = document.getElementById('notif-event-name').value.trim();
    const eventDate = document.getElementById('notif-event-date').value;
    const eventTime = document.getElementById('notif-event-time').value;
    const venue = document.getElementById('notif-event-venue').value.trim();
    const eventDescription = document.getElementById('notif-event-description').value.trim();
    const confirm = document.getElementById('notif-event-confirm').checked;

    if (!title || !eventName || !eventDate || !eventTime || !venue || !eventDescription) {
      ui.toast('All fields are required.', 'error');
      return;
    }
    if (!confirm) {
      ui.toast('Please confirm sending the event announcement.', 'error');
      return;
    }

    const filter = document.getElementById('notif-event-filter').value;
    const payload = { title, eventName, eventDate, eventTime, venue, eventDescription, confirmSend: true };
    if (filter === 'sport') payload.sport = document.getElementById('notif-event-sport').value;
    if (filter === 'batch') payload.batch = document.getElementById('notif-event-batch').value;
    if (filter === 'group') payload.trainingGroup = document.getElementById('notif-event-group').value;
    if (filter === 'students') payload.studentIds = document.getElementById('notif-event-student-ids').value.split(',').map(s => s.trim()).filter(Boolean);
    if (filter === 'all') payload.allActiveStudents = true;

    const btn = event.target;
    btn.disabled = true;
    btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin mr-1"></i> Sending...';

    try {
      const res = await api.post('/api/notifications/event', payload);
      if (res.success) {
        ui.toast(res.message, 'success');
        document.getElementById('notif-event-title').value = '';
        document.getElementById('notif-event-name').value = '';
        document.getElementById('notif-event-date').value = '';
        document.getElementById('notif-event-time').value = '';
        document.getElementById('notif-event-venue').value = '';
        document.getElementById('notif-event-description').value = '';
        document.getElementById('notif-event-confirm').checked = false;
        document.getElementById('event-preview-result').classList.add('hidden');
        await router.renderNotificationsPage(document.getElementById('app-page-content'));
      } else {
        ui.toast(res.message, 'error');
      }
    } catch (err) {
      ui.toast(err.message, 'error');
    } finally {
      btn.disabled = false;
      btn.innerHTML = 'Send Event Announcement';
    }
  },

  async viewDetails(notificationId) {
    try {
      const res = await api.get('/api/notifications/' + encodeURIComponent(notificationId));
      if (res.success) {
        const n = res.data;
        alert('Notification Details:\\n\\n' +
          'ID: ' + n.notificationId + '\\n' +
          'Type: ' + n.type + '\\n' +
          'Title: ' + n.title + '\\n' +
          'Status: ' + n.status + '\\n' +
          'Total Recipients: ' + n.totalRecipients + '\\n' +
          'Sent: ' + n.sentCount + '\\n' +
          'Delivered: ' + n.deliveredCount + '\\n' +
          'Failed: ' + n.failedCount + '\\n' +
          'Pending: ' + n.pendingCount + '\\n' +
          'Sent By: ' + n.sentByName + ' (' + n.sentByRole + ')\\n' +
          'Created: ' + formatDisplayDate(n.createdAt) + '\\n' +
          (n.aisensyResponse ? 'AiSensy Response: ' + JSON.stringify(n.aisensyResponse, null, 2) : ''));
      }
    } catch (err) {
      ui.toast(err.message, 'error');
    }
  },

  async retryFailed(notificationId) {
    if (!confirm('Retry failed notifications for this notification?')) return;
    try {
      const res = await api.post('/api/notifications/' + encodeURIComponent(notificationId) + '/retry');
      if (res.success) {
        ui.toast(res.message, 'success');
        await router.renderNotificationsPage(document.getElementById('app-page-content'));
      } else {
        ui.toast(res.message, 'error');
      }
    } catch (err) {
      ui.toast(err.message, 'error');
    }
  },

  async refreshHistory() {
    await router.renderNotificationsPage(document.getElementById('app-page-content'));
    ui.toast('Notification history refreshed.', 'success');
  },

  async loadNotificationHistory() {
    try {
      const res = await api.get('/api/notifications?limit=50');
      const notifications = res.data || [];
      const tbody = document.getElementById('notifications-history-body');
      if (!tbody) return;
      
      if (notifications.length === 0) {
        tbody.innerHTML = '<tr><td colspan="9" class="text-center py-8 text-slate-500">No notifications sent yet.</td></tr>';
        return;
      }

      tbody.innerHTML = notifications.map(n => `
        <tr>
          <td class="font-mono text-xs">${mgmtEsc(n.notificationId)}</td>
          <td><span class="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${n.type === 'emergency' ? 'bg-red-100 text-red-800' : n.type === 'event' ? 'bg-blue-100 text-blue-800' : n.type === 'attendance' ? 'bg-green-100 text-green-800' : 'bg-amber-100 text-amber-800'}">${mgmtEsc(n.type)}</span></td>
          <td class="max-w-xs truncate">${mgmtEsc(n.title)}</td>
          <td>${n.totalRecipients || 0}</td>
          <td>${n.sentCount || 0} / ${n.deliveredCount || 0} / ${n.failedCount || 0}</td>
          <td><span class="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${n.status === 'completed' ? 'bg-green-100 text-green-800' : n.status === 'partial_failed' ? 'bg-amber-100 text-amber-800' : n.status === 'failed' ? 'bg-red-100 text-red-800' : 'bg-blue-100 text-blue-800'}">${mgmtEsc(n.status)}</span></td>
          <td>${mgmtEsc(n.sentByName || '')}</td>
          <td>${formatDisplayDate(n.createdAt)}</td>
          <td>
            <div class="flex items-center gap-1">
              <button type="button" class="text-xs text-blue-600 hover:underline" onclick="window.notifications.viewDetails('${mgmtEsc(n.notificationId)}')">View</button>
              ${n.failedCount > 0 ? `<button type="button" class="text-xs text-amber-600 hover:underline" onclick="window.notifications.retryFailed('${mgmtEsc(n.notificationId)}')">Retry</button>` : ''}
            </div>
          </td>
        </tr>
      `).join('');
    } catch (err) {
      const tbody = document.getElementById('notifications-history-body');
      if (tbody) tbody.innerHTML = '<tr><td colspan="9" class="text-center py-8 text-red-600">Error loading history: ' + mgmtEsc(err.message) + '</td></tr>';
    }
  },

  async loadFailedNotifications() {
    try {
      const res = await api.get('/api/notifications?status=partial_failed&status=failed&limit=20');
      const notifications = res.data || [];
      const tbody = document.getElementById('notifications-failed-body');
      if (!tbody) return;
      
      if (notifications.length === 0) {
        tbody.innerHTML = '<tr><td colspan="7" class="text-center py-8 text-slate-500">No failed notifications.</td></tr>';
        return;
      }

      tbody.innerHTML = notifications.map(n => `
        <tr>
          <td class="font-mono text-xs">${mgmtEsc(n.notificationId)}</td>
          <td><span class="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${n.type === 'emergency' ? 'bg-red-100 text-red-800' : n.type === 'event' ? 'bg-blue-100 text-blue-800' : n.type === 'attendance' ? 'bg-green-100 text-green-800' : 'bg-amber-100 text-amber-800'}">${mgmtEsc(n.type)}</span></td>
          <td class="max-w-xs truncate">${mgmtEsc(n.title)}</td>
          <td>${n.failedCount || 0}</td>
          <td>${n.totalRecipients || 0}</td>
          <td>${formatDisplayDate(n.createdAt)}</td>
          <td>
            <button type="button" class="mg-btn mg-btn-sm" style="background:#f59e0b;" onclick="window.notifications.retryFailed('${mgmtEsc(n.notificationId)}')">
              <i class="fa-solid fa-rotate-right mr-1"></i> Retry Failed
            </button>
          </td>
        </tr>
      `).join('');
    } catch (err) {
      const tbody = document.getElementById('notifications-failed-body');
      if (tbody) tbody.innerHTML = '<tr><td colspan="7" class="text-center py-8 text-red-600">Error loading failed notifications: ' + mgmtEsc(err.message) + '</td></tr>';
    }
  },
};
window.notifications = notifications;

// Initialize on DOM load
document.addEventListener('DOMContentLoaded', () => {
  router.init();
});

// Student Profile Modal - Icon-Driven, Responsive, Role-Aware
window.openStudentProfileModal = async function(studentId) {
  try {
    const res = await fetch('/api/students/' + encodeURIComponent(studentId) + '/profile', {
      headers: { 'Authorization': 'Bearer ' + (state.token || localStorage.getItem('vsa_token') || '') }
    });
    const json = await res.json();
    if (!json.success) { 
      alert(json.message || 'Failed to load profile'); 
      return; 
    }
    const s = json.data || {};
    let attendanceRecords = [];
    let feeTransactions = [];
    const profileId = s._id || s.id || studentId;
    const [attendanceResult, feeResult] = await Promise.allSettled([
      api.get(`/api/attendance?role=student&targetUserId=${encodeURIComponent(profileId)}`),
      api.get(`/api/fees/students/${encodeURIComponent(profileId)}/history`)
    ]);
    if (attendanceResult.status === 'fulfilled') attendanceRecords = attendanceResult.value.data || [];
    if (feeResult.status === 'fulfilled') feeTransactions = feeResult.value.data?.allTransactions || feeResult.value.data?.transactions || [];
    const enrollmentRecords = Array.isArray(s.enrollments) && s.enrollments.length
      ? s.enrollments
      : [{ sport: s.sport || 'Physical Fitness', trainingGroup: s.trainingGroup || '' }];
    const enrollmentsHtml = enrollmentRecords.map((item) => `<li class="rounded-lg bg-slate-50 border border-slate-200 p-3"><strong>${mgmtEsc(item.sport || 'Sport')}</strong><span class="block text-xs text-slate-600">${mgmtEsc((TRAINING_GROUP_FALLBACK.find((g) => g.group === item.trainingGroup) || {}).label || item.trainingGroup || 'No training group assigned')}</span></li>`).join('');
    const attendanceHtml = attendanceRecords.length
      ? attendanceRecords.map((record) => `<tr><td class="p-2">${mgmtEsc(formatDisplayDate(record.date))}</td><td class="p-2">${mgmtEsc(record.sport || record.targetUserId?.sport || '')}</td><td class="p-2">${mgmtEsc(record.status || '')}</td><td class="p-2">${mgmtEsc(record.trainingGroup || '')}</td></tr>`).join('')
      : '<tr><td class="p-3 text-slate-500" colspan="4">No attendance records found.</td></tr>';
    const paymentsHtml = feeTransactions.length
      ? feeTransactions.map((transaction) => `<tr><td class="p-2">${mgmtEsc(formatDisplayDate(transaction.paymentDate))}</td><td class="p-2">${mgmtEsc(`${transaction.month || ''}/${transaction.year || ''}`)}${transaction.category === 'kit' ? ' (Kit)' : ''}</td><td class="p-2">₹${Number(transaction.amount || 0).toLocaleString('en-IN')}</td><td class="p-2">${mgmtEsc(transaction.method || '')}</td></tr>`).join('')
      : '<tr><td class="p-3 text-slate-500" colspan="4">No payment transactions found.</td></tr>';
    const canEditInModal = ['admin', 'head_coach'].includes(state.user?.role);
    const canDeleteInModal = state.user?.role === 'admin';
    
    // Calculate fee statuses
    const tuitionTotal = s.fees?.total || 0;
    const tuitionPaid = s.fees?.paid || 0;
    const tuitionDue = s.fees?.due !== undefined ? s.fees.due : Math.max(0, tuitionTotal - tuitionPaid);
    
    const kitTotal = s.kitFees?.total || 0;
    const kitPaid = s.kitFees?.paid || 0;
    const kitDue = s.kitFees?.due !== undefined ? s.kitFees.due : Math.max(0, kitTotal - kitPaid);
    
    const totalDue = tuitionDue + kitDue;
    const totalFee = tuitionTotal + kitTotal;
    const totalPaid = tuitionPaid + kitPaid;
    
    let overallStatus = 'Paid';
    let statusClass = 'bg-green-50 text-sportsGreen-700 border-green-200';
    if (totalDue > 0 && totalPaid > 0) {
      overallStatus = 'Partial';
      statusClass = 'bg-amber-50 text-amber-700 border-amber-200';
    } else if (totalDue > 0 && totalPaid === 0) {
      overallStatus = 'Unpaid';
      statusClass = 'bg-red-50 text-sportsRed-700 border-red-200';
    }
    
    const modal = document.createElement('div');
    modal.className = 'fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 sm:p-4 backdrop-blur-sm';
    modal.onclick = function(e) {
      if (e.target === modal) {
        modal.remove();
      }
    };
    modal.innerHTML = `
      <div class="bg-white rounded-2xl w-full max-w-2xl max-h-[95vh] relative shadow-2xl student-profile-modal-card">
        <button class="absolute top-4 right-4 w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 flex items-center justify-center text-slate-600 hover:text-slate-900 transition z-10" onclick="this.closest('.fixed').remove()">
          <i class="fa-solid fa-xmark"></i>
        </button>
        
        <!-- Header -->
        <div class="p-6 sm:p-8 border-b border-slate-200 student-profile-modal-head">
          <div class="flex flex-col sm:flex-row items-center sm:items-start gap-4 sm:gap-6">
            <div class="w-20 h-20 sm:w-24 sm:h-24 rounded-full bg-gradient-to-br from-brand-100 to-brand-200 flex items-center justify-center overflow-hidden border-4 border-white shadow-lg shrink-0">
              ${s.profilePhoto ? `<img src="${s.profilePhoto}" class="w-full h-full object-cover"/>` : '<i class="fa-solid fa-circle-user text-4xl sm:text-5xl text-brand-600"></i>'}
            </div>
            <div class="flex-1 text-center sm:text-left space-y-2">
              <h2 class="text-2xl sm:text-3xl font-black text-slate-900 font-display">${s.name || 'N/A'}</h2>
              <div class="flex flex-wrap items-center justify-center sm:justify-start gap-2 sm:gap-3">
                <span class="px-3 py-1 rounded-lg bg-slate-100 text-slate-700 text-xs font-bold">
                  <i class="fa-solid fa-id-card mr-1"></i> Allocated ID: ${s.username || s.id || 'N/A'}
                </span>
                <span class="px-3 py-1 rounded-lg bg-brand-50 text-brand-700 text-xs font-bold">
                  <i class="fa-solid fa-medal mr-1"></i> ${s.sport || 'N/A'} ${s.sportLevel ? '(' + s.sportLevel + ')' : ''}
                </span>
              </div>
              ${canEditInModal ? `
              <div class="flex flex-wrap items-center justify-center sm:justify-start gap-2 pt-2">
                <button type="button" class="mg-action-btn" onclick="this.closest('.fixed').remove(); window.openEditStudentModal('${jsStrEsc(profileId)}')"><i class="fa-solid fa-pen-to-square"></i> Edit</button>
                <button type="button" class="mg-action-btn" onclick="this.closest('.fixed').remove(); window.deleteStudent('${jsStrEsc(profileId)}', '${jsStrEsc(s.name)}')"><i class="fa-solid fa-box-archive"></i> Archive</button>
                ${canDeleteInModal ? `<button type="button" class="mg-action-btn mg-action-btn-danger" onclick="this.closest('.fixed').remove(); window.confirmDeleteStudent('${jsStrEsc(profileId)}', '${jsStrEsc(s.name)}')"><i class="fa-solid fa-trash"></i> Delete</button>` : ''}
              </div>` : ''}
            </div>
          </div>
        </div>
        
        <!-- Academy Information -->
        <div class="p-6 sm:p-8 space-y-6 student-profile-modal-body">
          <section>
            <h3 class="text-lg font-bold text-slate-900 mb-3 flex items-center gap-2">
              <i class="fa-solid fa-school text-brand-600"></i> Academy Information
            </h3>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div class="p-4 rounded-xl bg-slate-50 border border-slate-200">
                <p class="text-xs text-slate-500 font-semibold mb-1">Joining / Enrollment Date</p>
                <p class="text-sm text-slate-900 font-bold">${mgmtEsc(formatDisplayDate(s.enrollmentDate || s.createdAt))}</p>
              </div>
              <div class="p-4 rounded-xl bg-slate-50 border border-slate-200">
                <p class="text-xs text-slate-500 font-semibold mb-1">Sport Level</p>
                <p class="text-sm text-slate-900 font-bold">${s.sportLevel || 'Not Specified'}</p>
              </div>
            </div>
            <div class="mt-4 p-4 rounded-xl bg-slate-50 border border-slate-200">
              <p class="text-xs text-slate-500 font-semibold mb-2">About Themselves & Achievements so far</p>
              <p class="text-sm text-slate-700 leading-relaxed whitespace-pre-wrap">${s.bio || 'No bio provided.'}</p>
            </div>
          </section>

          <section>
            <h3 class="text-lg font-bold text-slate-900 mb-3"><i class="fa-solid fa-medal text-brand-600 mr-2"></i>Sports & Batch Enrollments</h3>
            <ul class="grid grid-cols-1 sm:grid-cols-2 gap-2">${enrollmentsHtml}</ul>
            <p class="mt-2 text-xs text-slate-600">General batch: ${mgmtEsc(s.batch || 'Not assigned')}</p>
          </section>

          <section>
            <h3 class="text-lg font-bold text-slate-900 mb-3"><i class="fa-solid fa-calendar-check text-brand-600 mr-2"></i>Attendance History</h3>
            <div class="overflow-x-auto"><table class="w-full text-left text-xs"><thead><tr><th class="p-2">Date</th><th class="p-2">Sport</th><th class="p-2">Status</th><th class="p-2">Training Group</th></tr></thead><tbody>${attendanceHtml}</tbody></table></div>
          </section>

          <section>
            <h3 class="text-lg font-bold text-slate-900 mb-3"><i class="fa-solid fa-receipt text-brand-600 mr-2"></i>Payment History</h3>
            <div class="overflow-x-auto"><table class="w-full text-left text-xs"><thead><tr><th class="p-2">Date</th><th class="p-2">Month</th><th class="p-2">Amount</th><th class="p-2">Method</th></tr></thead><tbody>${paymentsHtml}</tbody></table></div>
            <p class="mt-2 text-xs text-slate-600">Kit: ${mgmtEsc(s.kitType || 'No kit')} · Kit amount paid ₹${Number(s.kitFees?.paid || 0).toLocaleString('en-IN')} · Pending ₹${Number(s.kitFees?.due || 0).toLocaleString('en-IN')}</p>
          </section>
          
          <!-- Fee Breakdown -->
          <section>
            <div class="flex items-center justify-between mb-3">
              <h3 class="text-lg font-bold text-slate-900 flex items-center gap-2">
                <i class="fa-solid fa-receipt text-brand-600"></i> Comprehensive Fee Breakdown
              </h3>
              <span class="px-3 py-1 rounded-full text-xs font-bold border ${statusClass}">
                ${overallStatus}
              </span>
            </div>
            <div class="space-y-3">
              <div class="p-4 rounded-xl border border-slate-200">
                <h4 class="text-sm font-bold text-slate-900 mb-2">Regular Tuition Fees</h4>
                <div class="grid grid-cols-3 gap-2 text-center">
                  <div>
                    <p class="text-xs text-slate-500">Total</p>
                    <p class="text-sm font-bold text-slate-900">₹${tuitionTotal.toLocaleString('en-IN')}</p>
                  </div>
                  <div>
                    <p class="text-xs text-slate-500">Amount Paid</p>
                    <p class="text-sm font-bold text-sportsGreen-700">₹${tuitionPaid.toLocaleString('en-IN')}</p>
                  </div>
                  <div>
                    <p class="text-xs text-slate-500">Balance Due</p>
                    <p class="text-sm font-bold text-sportsRed-700">₹${tuitionDue.toLocaleString('en-IN')}</p>
                  </div>
                </div>
              </div>
              <div class="p-4 rounded-xl border border-slate-200">
                <h4 class="text-sm font-bold text-slate-900 mb-2">Sports Kit / Uniform Fees</h4>
                <div class="grid grid-cols-3 gap-2 text-center">
                  <div>
                    <p class="text-xs text-slate-500">Total</p>
                    <p class="text-sm font-bold text-slate-900">₹${kitTotal.toLocaleString('en-IN')}</p>
                  </div>
                  <div>
                    <p class="text-xs text-slate-500">Amount Paid</p>
                    <p class="text-sm font-bold text-sportsGreen-700">₹${kitPaid.toLocaleString('en-IN')}</p>
                  </div>
                  <div>
                    <p class="text-xs text-slate-500">Balance Due</p>
                    <p class="text-sm font-bold text-sportsRed-700">₹${kitDue.toLocaleString('en-IN')}</p>
                  </div>
                </div>
              </div>
            </div>
          </section>
          
          <!-- Personal & Emergency Details -->
          <section>
            <h3 class="text-lg font-bold text-slate-900 mb-3 flex items-center gap-2">
              <i class="fa-solid fa-address-card text-brand-600"></i> Personal & Emergency Details
            </h3>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div class="p-3 rounded-xl bg-slate-50 border border-slate-200">
                <p class="text-xs text-slate-500 font-semibold">Date of Birth</p>
                <p class="text-sm text-slate-900 font-medium">${s.dateOfBirth ? mgmtEsc(formatDisplayDate(s.dateOfBirth)) : 'N/A'}</p>
              </div>
              <div class="p-3 rounded-xl bg-slate-50 border border-slate-200">
                <p class="text-xs text-slate-500 font-semibold">Gender</p>
                <p class="text-sm text-slate-900 font-medium">${s.gender || 'N/A'}</p>
              </div>
              <div class="p-3 rounded-xl bg-slate-50 border border-slate-200 sm:col-span-2">
                <p class="text-xs text-slate-500 font-semibold">Parent/Guardian Name</p>
                <p class="text-sm text-slate-900 font-medium">${s.parentName || 'N/A'}</p>
              </div>
              <div class="p-3 rounded-xl bg-slate-50 border border-slate-200 sm:col-span-2">
                <p class="text-xs text-slate-500 font-semibold">Contact Numbers</p>
                <p class="text-sm text-slate-900 font-medium">${[s.phone, s.contactNumbers || s.contactNumber].filter((v, i, a) => v && a.indexOf(v) === i).join(', ') || 'N/A'}</p>
              </div>
              <div class="p-3 rounded-xl bg-slate-50 border border-slate-200 sm:col-span-2">
                <p class="text-xs text-slate-500 font-semibold">Residential Address</p>
                <p class="text-sm text-slate-900 font-medium whitespace-pre-wrap">${s.address || 'N/A'}</p>
              </div>
            </div>
          </section>
        </div>
      </div>`;
    document.body.appendChild(modal);
  } catch (e) {
    console.error(e);
    alert('Error loading profile');
  }
};
