/* ============================================================
   ECHELON'27 — interactions
   Shared by the homepage and every /domains/<slug> page.
   ============================================================ */

(function () {
  'use strict';

  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const $ = (sel) => document.querySelector(sel);
  const isDomainPage = document.body.dataset.page === 'domain';

  /* ============================================================
     1. INTRO BOOT SEQUENCE (homepage only)
     ============================================================ */
  const intro = $('#intro');
  const fill = $('#introChargeFill');
  const pctEl = $('#introPct');
  const msgEl = $('#introMsg');
  let introDone = false;

  const jumpToHash = () => {
    if (!window.location.hash) return;
    const target = document.querySelector(window.location.hash);
    if (target) target.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
  };

  const endIntro = (instant) => {
    if (introDone) return;
    introDone = true;
    document.body.classList.remove('is-locked');
    document.body.classList.add('booted');
    if (!intro) return;
    if (instant || reduced) {
      intro.classList.add('done');
      intro.setAttribute('aria-hidden', 'true');
      setTimeout(() => { intro.style.display = 'none'; }, 50);
      jumpToHash();
    } else {
      intro.classList.add('leaving');
      setTimeout(() => {
        intro.classList.add('done');
        intro.setAttribute('aria-hidden', 'true');
        setTimeout(() => { intro.style.display = 'none'; }, 400);
        jumpToHash();
      }, 620);
    }
  };

  if (intro) {
    if (reduced) {
      endIntro(true);
    } else {
      const phases = [
        { at: 0, msg: 'INITIALISING CORE' },
        { at: 32, msg: 'LOADING HARDWARE PROFILE' },
        { at: 58, msg: 'CALIBRATING SENSORS' },
        { at: 82, msg: 'CHARGING ECHELON CORE' },
        { at: 100, msg: 'SYSTEM ONLINE' },
      ];
      const duration = 2350;
      const started = performance.now();
      let lastPhase = -1;

      const step = (now) => {
        if (introDone) return;
        const p = Math.min(1, (now - started) / duration);
        const pct = Math.round(p * 100);
        if (fill) fill.style.width = pct + '%';
        if (pctEl) pctEl.textContent = pct;

        let phase = 0;
        phases.forEach((ph, i) => { if (pct >= ph.at) phase = i; });
        if (phase !== lastPhase) {
          lastPhase = phase;
          if (msgEl) msgEl.textContent = phases[phase].msg;
        }

        if (p < 1) requestAnimationFrame(step);
        else setTimeout(() => endIntro(false), 320);
      };
      requestAnimationFrame(step);

      // safety net: never trap the user
      setTimeout(() => endIntro(false), 6000);
    }
  }

  /* ============================================================
     2. CURSOR GLOW
     ============================================================ */
  const glow = $('#cursorGlow');
  if (glow && window.matchMedia('(hover: hover) and (pointer: fine)').matches && !reduced) {
    let gx = window.innerWidth / 2, gy = window.innerHeight / 2, cx = gx, cy = gy;
    window.addEventListener('mousemove', (e) => {
      gx = e.clientX; gy = e.clientY;
      glow.classList.add('on');
    }, { passive: true });
    window.addEventListener('mouseleave', () => glow.classList.remove('on'));
    const loop = () => {
      cx += (gx - cx) * 0.12;
      cy += (gy - cy) * 0.12;
      glow.style.transform = `translate3d(${cx}px, ${cy}px, 0)`;
      requestAnimationFrame(loop);
    };
    loop();
  }

  /* Custom cursor: dot + trailing ring */
  const cursorDot = $('#cursorDot');
  const cursorRing = $('#cursorRing');
  if (
    cursorDot && cursorRing &&
    window.matchMedia('(hover: hover) and (pointer: fine)').matches && !reduced
  ) {
    document.documentElement.classList.add('has-custom-cursor');
    let dx = window.innerWidth / 2, dy = window.innerHeight / 2;
    let rx = dx, ry = dy, cursorSeen = false;
    const hotSel = 'a, button, summary, .stat, .faq-item';
    window.addEventListener('mousemove', (e) => {
      dx = e.clientX; dy = e.clientY;
      if (!cursorSeen) {
        cursorSeen = true; rx = dx; ry = dy;
        cursorDot.classList.add('on'); cursorRing.classList.add('on');
      }
      const hot = !!(e.target instanceof Element && e.target.closest(hotSel));
      cursorRing.classList.toggle('hot', hot);
    }, { passive: true });
    window.addEventListener('mouseleave', () => {
      cursorSeen = false;
      cursorDot.classList.remove('on'); cursorRing.classList.remove('on');
    });
    const cursorLoop = () => {
      cursorDot.style.transform = `translate3d(${dx}px, ${dy}px, 0)`;
      rx += (dx - rx) * 0.18; ry += (dy - ry) * 0.18;
      cursorRing.style.transform = `translate3d(${rx}px, ${ry}px, 0)`;
      requestAnimationFrame(cursorLoop);
    };
    cursorLoop();
  }

  /* ============================================================
     3. NAV
     ============================================================ */
  const nav = $('#nav');
  const navLinks = $('#navLinks');
  const navToggle = $('#navToggle');
  const linkEls = Array.from(document.querySelectorAll('.nav-links a[href^="#"]'));
  const sponsorsLink = document.querySelector('.nav-links a[href$="sponsors.html"]');
  const sponsorsSection = sponsorsLink ? document.getElementById('sponsors') : null;
  const sections = linkEls
    .map((a) => document.querySelector(a.getAttribute('href')))
    .concat(sponsorsSection ? [sponsorsSection] : [])
    .filter(Boolean)
    .sort((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));

  /* Chapter rail — generated from the page's own sections (desktop only) */
  const railIds = ['about', 'domains', 'timeline', 'prizes', 'sponsors', 'faq', 'register'];
  const railLinks = [];
  let chapterRail = null;
  if (!isDomainPage) {
    const built = railIds
      .map((id) => ({ id, el: document.getElementById(id) }))
      .filter((item) => item.el);
    if (built.length > 2) {
      chapterRail = document.createElement('nav');
      chapterRail.className = 'chapter-rail';
      chapterRail.setAttribute('aria-label', 'Page chapters');
      built.forEach(({ id, el }) => {
        const kicker = el.querySelector('.kicker');
        const label = (el.dataset.chapter || (kicker ? kicker.textContent : id))
          .replace(/^\s*\d+\s*/, '')
          .trim()
          .split(/\s+/)
          .slice(0, 3)
          .join(' ');
        const a = document.createElement('a');
        a.href = '#' + id;
        a.dataset.section = id;
        const text = document.createElement('span');
        text.textContent = label;
        const tick = document.createElement('i');
        a.append(text, tick);
        chapterRail.appendChild(a);
        railLinks.push(a);
      });
      document.body.appendChild(chapterRail);
    }
  }

  const closeMenu = () => {
    if (!navLinks || !navToggle) return;
    navLinks.classList.remove('open');
    navToggle.classList.remove('open');
    navToggle.setAttribute('aria-expanded', 'false');
  };

  navToggle?.addEventListener('click', () => {
    const open = navLinks.classList.toggle('open');
    navToggle.classList.toggle('open', open);
    navToggle.setAttribute('aria-expanded', String(open));
  });
  navLinks?.addEventListener('click', (e) => { if (e.target.closest('a')) closeMenu(); });
  window.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeMenu(); });

  const setActiveLink = () => {
    if (document.body.dataset.page) return; // sub-pages use aria-current instead
    if (!sections.length) return;
    const y = window.scrollY + window.innerHeight * 0.3;
    let current = sections[0];
    sections.forEach((sec) => { if (sec.offsetTop <= y) current = sec; });
    linkEls.forEach((a) => {
      a.classList.toggle('active', current && a.getAttribute('href') === '#' + current.id);
    });
    if (sponsorsLink) sponsorsLink.classList.toggle('active', !!(current && current.id === 'sponsors'));
    if (chapterRail) {
      chapterRail.classList.toggle('on', window.scrollY > window.innerHeight * 0.6);
      let currentRail = null;
      railLinks.forEach((a) => {
        const sec = document.getElementById(a.dataset.section);
        if (sec && sec.offsetTop <= y) currentRail = a;
      });
      railLinks.forEach((a) => a.classList.toggle('active', a === currentRail));
    }
  };

  /* ============================================================
     4. SCROLL ENGINE — progress, layered parallax, hero dissolve
     ============================================================ */
  const progressBar = $('#progressBar');
  const heroInner = $('.hero-inner');

  const parallaxItems = Array.from(document.querySelectorAll('[data-parallax]')).map((el) => ({
    el,
    amp: parseFloat(el.dataset.parallax) || 0.14,
    top: 0,
    height: 0,
  }));

  const measureParallax = () => {
    parallaxItems.forEach((item) => {
      const rect = item.el.getBoundingClientRect();
      item.top = rect.top + window.scrollY;
      item.height = rect.height || 1;
    });
  };

  const setProgress = () => {
    const doc = document.documentElement;
    const max = doc.scrollHeight - window.innerHeight;
    if (progressBar) progressBar.style.width = (max > 0 ? (window.scrollY / max) * 100 : 0) + '%';
  };

  const runParallax = () => {
    if (reduced) return;
    const vh = window.innerHeight;
    const y = window.scrollY;
    const damp = vh < 900 ? 0.55 : 1;

    parallaxItems.forEach((item) => {
      const p = (y + vh - item.top) / (item.height + vh);
      if (p < -0.05 || p > 1.05) return;
      const shift = (p - 0.5) * item.amp * vh * damp;
      item.el.style.setProperty('--py', shift.toFixed(1) + 'px');
    });

    if (heroInner) {
      const p = Math.min(1, y / (vh * 1.15));
      heroInner.style.opacity = (1 - p * 0.86).toFixed(3);
      heroInner.style.transform =
        `translate3d(0, ${(-p * 44).toFixed(1)}px, 0) scale(${(1 - p * 0.02).toFixed(3)})`;
    }
  };

  /* Cursor-tracked glow on cards (one delegated listener, rAF batched) */
  if (!reduced && window.matchMedia('(hover: hover) and (pointer: fine)').matches) {
    let pending = null;
    let scheduled = false;
    document.addEventListener('pointermove', (e) => {
      const card = e.target.closest('.domain-card, .prize-card, .focus-item');
      if (!card) return;
      pending = { card, x: e.clientX, y: e.clientY };
      if (scheduled) return;
      scheduled = true;
      requestAnimationFrame(() => {
        scheduled = false;
        if (!pending) return;
        const rect = pending.card.getBoundingClientRect();
        pending.card.style.setProperty('--mx', (((pending.x - rect.left) / rect.width) * 100).toFixed(1) + '%');
        pending.card.style.setProperty('--my', (((pending.y - rect.top) / rect.height) * 100).toFixed(1) + '%');
        if (pending.card.classList.contains('domain-card')) {
          pending.card.style.setProperty('--ry', (((pending.x - rect.left) / rect.width - 0.5) * 7).toFixed(2) + 'deg');
          pending.card.style.setProperty('--rx', ((0.5 - (pending.y - rect.top) / rect.height) * 6).toFixed(2) + 'deg');
        }
      });
    }, { passive: true });
  }

  /* Reset the 3D tilt when the pointer leaves a domain card */
  document.addEventListener('pointerout', (e) => {
    const card = e.target.closest ? e.target.closest('.domain-card') : null;
    if (!card || card.contains(e.relatedTarget)) return;
    card.style.removeProperty('--rx');
    card.style.removeProperty('--ry');
  }, { passive: true });

  /* ============================================================
     5. TIMELINE
     ============================================================ */
  const tl = $('#tl');
  const tlProgress = $('#tlProgress');
  const tlItems = tl ? Array.from(tl.querySelectorAll('.tl-item')) : [];

  function updateTimeline() {
    if (!tl || !tlProgress) return;
    const rect = tl.getBoundingClientRect();
    const anchor = window.innerHeight * 0.62;
    const pct = Math.max(0, Math.min(100, ((anchor - rect.top) / rect.height) * 100));
    tlProgress.style.height = (reduced ? 100 : pct) + '%';
    tlItems.forEach((item) => {
      item.classList.toggle('is-in', item.getBoundingClientRect().top < anchor);
    });
  }

  /* ============================================================
     5b. DOMAIN ARENA — vertical scroll drives horizontal travel
     ------------------------------------------------------------
     Geometrically the same idea as the supplied Motion example:
     a tall section holds a sticky stage, and scroll progress moves
     the card track along X. Travel is measured from the real card
     widths, so adding or removing a domain still works.
     ============================================================ */
  const domainSection = $('#domains');
  const domainViewport = $('#domainsViewport');
  const domainTrack = $('#domainTrack');
  const domainCards = domainTrack ? Array.from(domainTrack.querySelectorAll('.domain-card')) : [];
  const hudIndexEl = $('#domainHudIndex');
  const hudNameEl = $('#domainHudName');
  const hudFillEl = $('#domainHudFill');
  const hudDotsEl = $('#domainHudDots');
  const pinQuery = window.matchMedia('(min-width: 901px)');

  let domainsPinned = false;
  let domainTravel = 0;
  let domainActive = -1;

  // Progress 0 → first domain, 1 → last domain. Independent of how many
  // cards exist, so adding a seventh domain needs no code change.
  const domainIndexFor = (progress) =>
    Math.min(domainCards.length - 1, Math.max(0, Math.round(progress * (domainCards.length - 1))));

  if (hudDotsEl) {
    domainCards.forEach(() => hudDotsEl.appendChild(document.createElement('i')));
  }
  const hudDots = hudDotsEl ? Array.from(hudDotsEl.children) : [];

  const setDomainActive = (index) => {
    if (!domainCards.length || index === domainActive) return;
    domainActive = index;
    domainCards.forEach((card, i) => {
      card.classList.toggle('is-active', i === index);
      card.classList.toggle('is-near', Math.abs(i - index) === 1);
    });
    const card = domainCards[index];
    if (!card) return;
    const num = card.querySelector('.domain-index');
    if (hudIndexEl) hudIndexEl.textContent = (num ? num.textContent : '').trim() || '01';
    if (hudNameEl) {
      const title = card.querySelector('h3');
      hudNameEl.textContent = title ? title.textContent : '';
    }
    hudDots.forEach((dot, i) => dot.classList.toggle('on', i === index));
  };

  const measureDomains = () => {
    if (!domainSection || !domainTrack || !domainViewport) return;
    domainsPinned = pinQuery.matches && !reduced && domainCards.length > 1;
    domainSection.classList.toggle('domains--pin', domainsPinned);

    if (!domainsPinned) {
      domainSection.style.removeProperty('--domains-travel');
      domainTrack.style.transform = '';
      domainTravel = 0;
      updateDomains();
      return;
    }

    // Distance from the first card's left edge to the last card's centre,
    // minus half the viewport, so the last card lands in the middle.
    const prevTransform = domainTrack.style.transform;
    domainTrack.style.transform = 'none';
    const viewportLeft = domainViewport.getBoundingClientRect().left;
    const viewportWidth = domainViewport.clientWidth;
    const lastRect = domainCards[domainCards.length - 1].getBoundingClientRect();
    domainTrack.style.transform = prevTransform;
    domainTravel = Math.max(0, lastRect.left - viewportLeft + lastRect.width / 2 - viewportWidth / 2);
    domainSection.style.setProperty('--domains-travel', Math.round(domainTravel) + 'px');
    updateDomains();
  };

  function updateDomains() {
    if (!domainTrack || !domainViewport || !domainCards.length) return;

    // Mobile / reduced motion: native horizontal scroll, HUD follows it.
    if (!domainsPinned) {
      const max = domainViewport.scrollWidth - domainViewport.clientWidth;
      const progress = max > 0 ? Math.min(1, Math.max(0, domainViewport.scrollLeft / max)) : 0;
      if (hudFillEl) hudFillEl.style.width = (progress * 100).toFixed(2) + '%';
      setDomainActive(domainIndexFor(progress));
      return;
    }

    // Browsers scroll an overflow:hidden box when a child is focused; the
    // track transform already owns horizontal placement, so reset it.
    if (domainViewport.scrollLeft) domainViewport.scrollLeft = 0;

    const rect = domainSection.getBoundingClientRect();
    const span = domainSection.offsetHeight - window.innerHeight;
    const progress = span > 1 ? Math.min(1, Math.max(0, -rect.top / span)) : 0;

    domainTrack.style.transform = `translate3d(${(-progress * domainTravel).toFixed(2)}px, 0, 0)`;
    if (hudFillEl) hudFillEl.style.width = (progress * 100).toFixed(2) + '%';

    setDomainActive(domainIndexFor(progress));
  }

  domainViewport?.addEventListener('scroll', () => { if (!domainsPinned) updateDomains(); }, { passive: true });
  pinQuery.addEventListener?.('change', measureDomains);

  // Keyboard users: bring the focused card into view by syncing the pin.
  domainTrack?.addEventListener('focusin', (e) => {
    const card = e.target.closest('.domain-card');
    if (!card || !domainsPinned || domainCards.length < 2) return;
    const index = domainCards.indexOf(card);
    if (index < 0) return;
    const span = domainSection.offsetHeight - window.innerHeight;
    window.scrollTo({
      top: domainSection.offsetTop + span * (index / (domainCards.length - 1)),
      behavior: reduced ? 'auto' : 'smooth',
    });
  });

  if ('ResizeObserver' in window && domainTrack) {
    let resizeFrame = 0;
    new ResizeObserver(() => {
      if (resizeFrame) return;
      resizeFrame = requestAnimationFrame(() => { resizeFrame = 0; measureDomains(); });
    }).observe(domainTrack);
  }

  /* ============================================================
     6. THROTTLED SCROLL LOOP
     ============================================================ */
  let ticking = false;
  const onScroll = () => {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(() => {
      setProgress();
      nav?.classList.toggle('scrolled', window.scrollY > 24);
      setActiveLink();
      runParallax();
      updateTimeline();
      updateDomains();
      ticking = false;
    });
  };

  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', () => { measureParallax(); measureDomains(); onScroll(); }, { passive: true });
  window.addEventListener('load', () => { measureParallax(); measureDomains(); onScroll(); });

  /* ============================================================
     7. REVEAL ON SCROLL
     ============================================================ */
  /* Stagger the children of any [data-stagger] group */
  document.querySelectorAll('[data-stagger]').forEach((group) => {
    Array.from(group.children).forEach((child, i) => {
      if (!child.classList.contains('reveal')) child.classList.add('reveal');
      if (!child.style.getPropertyValue('--d')) {
        child.style.setProperty('--d', Math.min(i * 70, 420) + 'ms');
      }
    });
  });

  const revealEls = document.querySelectorAll('.reveal');
  if ('IntersectionObserver' in window && !reduced) {
    const io = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        entry.target.classList.add('in');
        io.unobserve(entry.target);
      });
    }, { threshold: 0.08, rootMargin: '0px 0px -6% 0px' });
    revealEls.forEach((el) => io.observe(el));
  } else {
    revealEls.forEach((el) => el.classList.add('in'));
  }

  /* ============================================================
     8. COUNTERS
     ============================================================ */
  const counters = document.querySelectorAll('[data-count]');
  const runCounter = (el) => {
    const target = Number(el.dataset.count);
    const prefix = el.dataset.prefix || '';
    const suffix = el.dataset.suffix || '';
    const duration = 1400;
    const start = performance.now();
    const tick = (now) => {
      const p = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      el.textContent = prefix + Math.round(target * eased) + suffix;
      if (p < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  };

  if ('IntersectionObserver' in window && !reduced && counters.length) {
    const co = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) { runCounter(entry.target); co.unobserve(entry.target); }
      });
    }, { threshold: 0.5 });
    counters.forEach((el) => co.observe(el));
  } else {
    counters.forEach((el) => {
      el.textContent = (el.dataset.prefix || '') + el.dataset.count + (el.dataset.suffix || '');
    });
  }

  /* ============================================================
     9. COUNTDOWN — 15 March 2027, 09:00 IST
     ============================================================ */
  const target = new Date('2027-03-15T09:00:00+05:30').getTime();
  const pad = (n) => String(n).padStart(2, '0');
  const cd = {
    days: $('#cdDays'), hours: $('#cdHours'),
    mins: $('#cdMins'), secs: $('#cdSecs'),
  };

  const tickCountdown = () => {
    const diff = target - Date.now();
    const s = Math.max(0, Math.floor(diff / 1000));
    if (cd.days) cd.days.textContent = pad(Math.floor(s / 86400));
    if (cd.hours) cd.hours.textContent = pad(Math.floor((s % 86400) / 3600));
    if (cd.mins) cd.mins.textContent = pad(Math.floor((s % 3600) / 60));
    if (cd.secs) cd.secs.textContent = pad(s % 60);
  };
  tickCountdown();
  setInterval(tickCountdown, 1000);

  /* ============================================================
     10. FAQ — one open at a time
     ============================================================ */
  const faqItems = Array.from(document.querySelectorAll('.faq-item'));
  faqItems.forEach((item) => {
    item.addEventListener('toggle', () => {
      if (item.open) faqItems.forEach((o) => { if (o !== item) o.open = false; });
    });
  });

  /* ============================================================
     11. DOMAIN → FORM TRACK PRESELECT
     ============================================================ */
  const TRACK_BY_SLUG = {
    ai: 'AI & Intelligent Systems',
    vlsi: 'VLSI & Hardware Systems',
    defence: 'Defence & Aerospace',
    healthcare: 'Healthcare Technologies',
    communication: 'Communication Technologies',
  };

  const params = new URLSearchParams(window.location.search);
  const wantedTrack = TRACK_BY_SLUG[params.get('track') || ''];
  const trackSelect = $('#trackSelect');

  const preselectTrack = () => {
    if (!wantedTrack || !trackSelect) return;
    const match = Array.from(trackSelect.options).find((o) => o.value === wantedTrack);
    if (match) trackSelect.value = wantedTrack;
  };
  preselectTrack();

  if (wantedTrack && window.location.hash === '#register') {
    const form = $('#regForm');
    if (form) {
      setTimeout(() => {
        form.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
        form.querySelector('[name="teamName"]')?.focus({ preventScroll: true });
      }, 400);
    }
  }

  /* ============================================================
     12. REGISTRATION FORM
     ============================================================ */
  // Same-origin by default; set <meta name="api-base"> when the API lives elsewhere.
  const API_BASE = (document.querySelector('meta[name="api-base"]')?.content || '').replace(/\/+$/, '');

  const form = $('#regForm');
  const sizeSelect = $('#teamSize');
  const memberRows = $('#memberRows');
  const statusEl = $('#formStatus');
  const submitBtn = $('#submitBtn');

  const field = (label, name, type, placeholder, extra) => `
    <label class="field">
      <span>${label}</span>
      <input type="${type}" name="${name}" ${extra || ''} placeholder="${placeholder}" maxlength="${type === 'email' ? 120 : 80}" />
    </label>`;

  const buildMembers = () => {
    if (!memberRows || !sizeSelect) return;
    const size = Number(sizeSelect.value);
    memberRows.innerHTML = '';
    for (let i = 2; i <= size; i++) {
      const row = document.createElement('div');
      row.className = 'member-row';
      row.innerHTML =
        `<span class="member-tag">MEMBER ${i}</span>` +
        field('Full name', `member${i}Name`, 'text', 'Member name') +
        field('Email', `member${i}Email`, 'email', 'member@college.edu') +
        field('Phone', `member${i}Phone`, 'tel', '+91 98765 43210');
      memberRows.appendChild(row);
    }
  };

  buildMembers();
  sizeSelect?.addEventListener('change', buildMembers);

  const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[a-zA-Z]{2,}$/;
  const PHONE_RE = /^[+]?[\d\s()-]{8,20}$/;

  const mark = (input, ok) => {
    const wrap = input.closest('.field');
    if (wrap) wrap.classList.toggle('invalid', !ok);
  };

  const collect = () => {
    const data = new FormData(form);
    const teamSize = Number(data.get('teamSize'));
    const members = [];
    for (let i = 2; i <= teamSize; i++) {
      members.push({
        name: (data.get(`member${i}Name`) || '').trim(),
        email: (data.get(`member${i}Email`) || '').trim(),
        phone: (data.get(`member${i}Phone`) || '').trim(),
      });
    }
    return {
      teamName: (data.get('teamName') || '').trim(),
      institution: (data.get('institution') || '').trim(),
      city: (data.get('city') || '').trim(),
      track: data.get('track'),
      teamSize,
      leader: {
        name: (data.get('leaderName') || '').trim(),
        email: (data.get('leaderEmail') || '').trim(),
        phone: (data.get('leaderPhone') || '').trim(),
      },
      members,
      consent: data.get('consent') === 'on',
      // hidden spam trap — must stay empty
      website: (data.get('website') || '').trim(),
    };
  };

  const validate = (payload) => {
    const errors = [];
    const req = (input, ok, msg) => {
      if (!input) return;
      mark(input, ok);
      if (!ok) errors.push(msg);
    };

    const q = (n) => form.querySelector(`[name="${n}"]`);
    req(q('teamName'), payload.teamName.length >= 2, 'Team name is required');
    req(q('institution'), payload.institution.length >= 2, 'Institution is required');
    req(q('city'), payload.city.length >= 2, 'City is required');
    req(q('leaderName'), payload.leader.name.length >= 2, 'Leader name is required');
    req(q('leaderEmail'), EMAIL_RE.test(payload.leader.email), 'Leader email is invalid');
    req(q('leaderPhone'), PHONE_RE.test(payload.leader.phone), 'Leader phone is invalid');

    payload.members.forEach((m, idx) => {
      const i = idx + 2;
      req(q(`member${i}Name`), m.name.length >= 2, `Member ${i} name is required`);
      req(q(`member${i}Email`), EMAIL_RE.test(m.email), `Member ${i} email is invalid`);
    });

    const emails = [payload.leader.email, ...payload.members.map((m) => m.email.toLowerCase())]
      .map((e) => e.toLowerCase());
    if (new Set(emails).size !== emails.length) errors.push('Every member needs a different email address');

    if (!payload.consent) errors.push('Please confirm all members are enrolled students');

    return errors;
  };

  const setStatus = (text, kind) => {
    if (!statusEl) return;
    statusEl.textContent = text;
    statusEl.className = 'form-status' + (kind ? ' ' + kind : '');
  };

  form?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const payload = collect();
    const errors = validate(payload);

    if (errors.length) {
      setStatus(errors[0], 'err');
      const firstBad = form.querySelector('.field.invalid input');
      firstBad?.focus();
      return;
    }

    setStatus('Submitting registration...', '');
    if (submitBtn) { submitBtn.disabled = true; submitBtn.textContent = 'Sending...'; }

    try {
      const res = await fetch(`${API_BASE}/api/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));

      if (!res.ok || !data.ok) {
        throw new Error(data.error || 'Registration could not be saved. Please try again.');
      }

      const emailLine = data.emailsSent
        ? `A confirmation email is on its way to ${data.recipients.length} inbox${data.recipients.length > 1 ? 'es' : ''}.`
        : 'Your team is registered. Confirmation emails will follow once mail delivery is enabled.';
      const sheetLine = data.sync?.excel === 'synced'
        ? ''
        : ' Your entry is saved and will appear in the organisers\u2019 spreadsheet shortly.';

      form.innerHTML = `
        <div class="reg-success">
          <p class="kicker"><span>&#10003;</span> REGISTERED</p>
          <h3>Team ${escapeHtml(payload.teamName)} is in the queue</h3>
          <p class="code">${escapeHtml(data.teamCode)}</p>
          <p>${escapeHtml(emailLine + sheetLine)} Keep this code &mdash; it identifies your team for shortlisting.</p>
          <p>Registrations stay open until the deadline; shortlisted teams are notified by email ahead of 15&ndash;17 March 2027.</p>
        </div>`;
      form.querySelector('.reg-success')?.scrollIntoView({ block: 'center', behavior: reduced ? 'auto' : 'smooth' });
    } catch (err) {
      setStatus(err.message || 'Something went wrong. Please try again.', 'err');
      if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = 'Submit registration'; }
    }
  });

  function escapeHtml(str) {
    return String(str).replace(/[&<>"']/g, (c) => (
      { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
    ));
  }

  /* ============================================================
     13. PAGE TRANSITIONS
     ============================================================ */
  const wipe = document.createElement('div');
  wipe.className = 'page-wipe';
  wipe.setAttribute('aria-hidden', 'true');
  document.body.appendChild(wipe);

  document.addEventListener('click', (e) => {
    const link = e.target.closest('a');
    if (!link || e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    if (link.target === '_blank' || link.hasAttribute('download')) return;

    const url = new URL(link.href, window.location.href);
    if (url.origin !== window.location.origin) return;

    const samePage = url.pathname === window.location.pathname;
    if (samePage) return; // hash links handled by the browser

    e.preventDefault();
    document.body.classList.add('leaving');
    if (!reduced) wipe.classList.add('on');
    setTimeout(() => { window.location.href = url.href; }, reduced ? 0 : 380);
  });

  window.addEventListener('pageshow', () => {
    wipe.classList.remove('on');
    document.body.classList.remove('leaving');
  });

  /* ============================================================
     14. FIRST PAINT
     ============================================================ */
  if (isDomainPage) document.body.classList.add('booted');
  measureParallax();
  measureDomains();
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(() => { measureParallax(); measureDomains(); });
  }
  onScroll();
})();
