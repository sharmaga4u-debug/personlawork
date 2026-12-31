/* ==========================================================================
   Giresh Sharma Annavajhala - Portfolio Interactive Logic
   ========================================================================== */

document.addEventListener('DOMContentLoaded', () => {
    initAccessGate();
    initTypingEffect();
    initTimezoneClock();
    initSkillsGrid();
    initPortfolioFilters();
    initEstimatorCalculator();
    initContactModeSwitcher();
    initTerminalCLI();
    initThemeToggle();
    initModalEvents();
    initScrollReveal();
});

/* ==========================================================================
   1. Canvas Background Particle Animation
   ========================================================================== */
function initCanvasBackground() {
    const canvas = document.getElementById('bg-canvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');

    let width = canvas.width = window.innerWidth;
    let height = canvas.height = window.innerHeight;

    window.addEventListener('resize', () => {
        width = canvas.width = window.innerWidth;
        height = canvas.height = window.innerHeight;
    });

    const particles = [];
    const count = Math.min(width > 768 ? 60 : 25, 70);

    for (let i = 0; i < count; i++) {
        particles.push({
            x: Math.random() * width,
            y: Math.random() * height,
            vx: (Math.random() - 0.5) * 0.4,
            vy: (Math.random() - 0.5) * 0.4,
            radius: Math.random() * 2 + 1,
            color: Math.random() > 0.5 ? 'rgba(0, 242, 254, ' : 'rgba(127, 0, 255, ',
            alpha: Math.random() * 0.5 + 0.2
        });
    }

    function animate() {
        ctx.clearRect(0, 0, width, height);

        // Draw connections
        for (let i = 0; i < particles.length; i++) {
            for (let j = i + 1; j < particles.length; j++) {
                const dx = particles[i].x - particles[j].x;
                const dy = particles[i].y - particles[j].y;
                const dist = Math.sqrt(dx * dx + dy * dy);

                if (dist < 130) {
                    ctx.beginPath();
                    ctx.moveTo(particles[i].x, particles[i].y);
                    ctx.lineTo(particles[j].x, particles[j].y);
                    ctx.strokeStyle = `rgba(0, 242, 254, ${0.15 * (1 - dist / 130)})`;
                    ctx.lineWidth = 0.6;
                    ctx.stroke();
                }
            }
        }

        // Draw particles
        particles.forEach(p => {
            p.x += p.vx;
            p.y += p.vy;

            if (p.x < 0 || p.x > width) p.vx *= -1;
            if (p.y < 0 || p.y > height) p.vy *= -1;

            ctx.beginPath();
            ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
            ctx.fillStyle = p.color + p.alpha + ')';
            ctx.fill();
        });

        requestAnimationFrame(animate);
    }

    animate();
}

/* ==========================================================================
   2. Hero Typing Effect
   ========================================================================== */
function initTypingEffect() {
    const target = document.getElementById('typing-text');
    if (!target) return;

    const roles = [
        'a Technical Lead & Architect',
        'a Senior Full-Stack Engineer',
        'a Next.js & React Specialist',
        'a Cybersecurity Enthusiast'
    ];

    let roleIndex = 0;
    let charIndex = 0;
    let isDeleting = false;

    function type() {
        const currentRole = roles[roleIndex];

        if (isDeleting) {
            target.textContent = currentRole.substring(0, charIndex - 1);
            charIndex--;
        } else {
            target.textContent = currentRole.substring(0, charIndex + 1);
            charIndex++;
        }

        let speed = isDeleting ? 40 : 80;

        if (!isDeleting && charIndex === currentRole.length) {
            speed = 2000;
            isDeleting = true;
        } else if (isDeleting && charIndex === 0) {
            isDeleting = false;
            roleIndex = (roleIndex + 1) % roles.length;
            speed = 400;
        }

        setTimeout(type, speed);
    }

    type();
}

/* ==========================================================================
   3. Timezone Clock Widget
   ========================================================================== */
function initTimezoneClock() {
    const tzDisplay = document.getElementById('tz-display');
    if (!tzDisplay) return;

    function update() {
        const now = new Date();
        
        // Format EST (US East Coast)
        const estTime = new Intl.DateTimeFormat('en-US', {
            timeZone: 'America/New_York',
            hour: '2-digit',
            minute: '2-digit',
            hour12: true
        }).format(now);

        // Format GMT
        const gmtTime = new Intl.DateTimeFormat('en-GB', {
            timeZone: 'UTC',
            hour: '2-digit',
            minute: '2-digit',
            hour12: false
        }).format(now);

        tzDisplay.textContent = `EST: ${estTime} | GMT: ${gmtTime}`;
    }

    update();
    setInterval(update, 10000);
}

/* ==========================================================================
   4. Skills Grid & Category Tabs
   ========================================================================== */
const skillData = [
    // Core Resume Skills
    { name: 'ReactJS & Next.js', category: 'frontend', level: 'Core Stack (13+ yrs)', pct: 96, icon: 'ri-reactjs-line' },
    { name: 'JavaScript & TypeScript', category: 'frontend', level: 'Core Stack (13+ yrs)', pct: 95, icon: 'ri-code-s-slash-line' },
    { name: 'HTML5 & CSS3', category: 'frontend', level: 'Core Stack (13+ yrs)', pct: 95, icon: 'ri-html5-line' },
    { name: 'Node.js & BFF Architecture', category: 'backend', level: 'Core Stack (13+ yrs)', pct: 94, icon: 'ri-server-line' },
    { name: 'REST APIs & Java Integration', category: 'backend', level: 'Core Stack', pct: 90, icon: 'ri-links-line' },
    { name: 'MySQL & Firebase', category: 'backend', level: 'Core Stack', pct: 90, icon: 'ri-database-2-line' },
    { name: 'Cybersecurity & Extension Auditing', category: 'infra', level: 'Core Stack (Specialist)', pct: 92, icon: 'ri-shield-keyhole-line' },
    { name: 'Adobe Experience Manager (AEM)', category: 'frontend', level: 'Core Stack (AEM Lead)', pct: 88, icon: 'ri-layout-3-line' },
    { name: 'Tomcat Server Management', category: 'infra', level: 'Core Stack', pct: 86, icon: 'ri-cpu-line' },
    { name: 'Git, Jira & Agile / Scrum', category: 'infra', level: 'Core Stack', pct: 94, icon: 'ri-git-branch-line' },
    { name: 'Python', category: 'backend', level: 'Core Stack', pct: 87, icon: 'ri-terminal-window-line' },

    // 0-to-1 Projects & Extended Tools
    { name: 'WebRTC & Real-time Messaging', category: 'zero-to-one', level: '0-to-1 Project (Kinnect)', pct: 88, icon: 'ri-chat-voice-line' },
    { name: 'Capacitor & On-device AI', category: 'zero-to-one', level: '0-to-1 Project (Kinnect)', pct: 86, icon: 'ri-robot-2-line' }
];

function initSkillsGrid() {
    const grid = document.getElementById('skills-grid');
    const tabsContainer = document.getElementById('skills-tabs');
    if (!grid) return;

    function renderSkills(category = 'all') {
        grid.innerHTML = '';
        const filtered = category === 'all' 
            ? skillData 
            : skillData.filter(s => s.category === category);

        filtered.forEach(skill => {
            const el = document.createElement('div');
            el.className = 'skill-card glass-card';
            el.innerHTML = `
                <div class="skill-icon">
                    <i class="${skill.icon}"></i>
                </div>
                <div class="skill-info">
                    <h4>${skill.name}</h4>
                    <span class="skill-level">${skill.level}</span>
                    <div class="progress-bar">
                        <div class="progress-fill" style="width: ${skill.pct}%"></div>
                    </div>
                </div>
            `;
            grid.appendChild(el);
        });
    }

    renderSkills();

    if (tabsContainer) {
        tabsContainer.addEventListener('click', (e) => {
            if (e.target.classList.contains('tab-btn')) {
                tabsContainer.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
                e.target.classList.add('active');
                renderSkills(e.target.dataset.category);
            }
        });
    }
}

/* ==========================================================================
   5. Portfolio Filtering & Project Modal
   ========================================================================== */
const projectDetails = {
    "15": {
        title: "Family Housie - Family Game for Smart TVs",
        badge: "New · Smart TV",
        img: "assets/shots/housie-tv.jpg",
        liveUrl: "",
        overview: "Housie (Tambola) for the whole family on the big screen. The TV calls each number, shows it large with its Telugu word and marks the board. Everyone joins by scanning the QR code and plays on their own phone. The server checks every claim, so nobody can claim a line they don't have, and the prize is family points, never money.",
        metrics: [{ title: "Samsung & LG TVs", val: "2018+" }, { title: "Players per room", val: "40" }, { title: "Automated tests", val: "15/15" }],
        stack: ["Node.js", "WebSockets", "esbuild", "Capacitor", "Android TV", "Tizen", "webOS"],
        highlights: ["One TV screen built for older TV browsers (Chromium 53), checked by tests on every build.", "Remote-control arrow keys and the Back key work on Samsung and LG remotes.", "Android TV and LG apps built automatically; Samsung package ready to sign.", "English and Telugu, with a Telugu font bundled for TVs that have none."]
    },
    "16": {
        title: "SchoolDesk - AI Dashboard and MCP Server",
        badge: "Live demo · AI",
        img: "",
        liveUrl: "https://sharmaga4u-debug.github.io/personlawork/demos/schooldesk/",
        overview: "SchoolDesk is a school front office with an AI briefing and an ask-anything dashboard. Its MCP server lets the same answers appear inside an AI chat: a principal asks about attendance or fees and gets a live dashboard card. To try it in Claude, add https://schooldesk-mcp-demo.onrender.com/mcp as a custom connector (sample data only, reset every 30 minutes; the first request can take a minute while the free server wakes up).",
        metrics: [{ title: "Role-checked tools", val: "13" }, { title: "Roles", val: "3" }, { title: "Works with", val: "Any AI" }],
        stack: ["MCP", "MCP Apps", "Node.js", "A2UI 1.0", "Gemini", "Claude"],
        highlights: ["The numbers are computed by code; the AI only words them, and a check rejects any number it changes.", "Principal, teacher and parent each see only what their role allows, checked on every tool call.", "Works with Claude, Gemini or any OpenAI-compatible model; the school brings its own key or we manage it.", "Public demo with made-up sample data; never real children's data."]
    },
    "11": {
        title: "Voice Studio - Telugu AI Voice-over",
        badge: "Prototype · AI Voice",
        img: "",
        liveUrl: "",
        overview: "Voice Studio turns a Telugu script into a natural voice-over with subtitles. It cleans the text first (numbers, short forms), speaks each line with an open-source Indic voice model, then listens back to every line and scores it, so bad lines are redone before the creator sees them. Logins, monthly minutes and an optional Claude script helper are built in.",
        metrics: [{ title: "Per line, free GPU test", val: "2.7 s" }, { title: "Self-check score", val: "0.96+" }, { title: "Real voices cloned", val: "None" }],
        stack: ["Next.js", "TypeScript", "Python", "PyTorch", "Indic Parler-TTS", "Claude API"],
        highlights: ["Text clean-up for Telugu: numbers, dates and short forms read correctly.", "Every line is transcribed back and compared with the script; low scores are flagged.", "Batch mode: about 2.7 s per line on a free Colab T4 GPU in testing.", "Voice-over plus subtitle file, with user accounts and monthly minutes."]
    },
    "12": {
        title: "Front Desk - WhatsApp AI Receptionist",
        badge: "Prototype · AI Assistant",
        img: "",
        liveUrl: "",
        overview: "Front Desk answers a small business's WhatsApp messages using only the owner's own details (hours, prices, services), books appointments, and hands emergencies, complaints and anything it is unsure about to the owner. The owner sees every chat in a dashboard; staff accounts see only the inbox and bookings.",
        metrics: [{ title: "Live AI tests passed", val: "8/8" }, { title: "Languages", val: "EN + TE" }, { title: "Per reply (estimate)", val: "≈₹0.04" }],
        stack: ["Next.js", "TypeScript", "Claude Haiku", "SQLite", "WhatsApp Cloud API"],
        highlights: ["Answers only from the owner's details and hands over when it is not sure.", "Emergencies get the 108/112 numbers and go straight to the owner.", "Bookings, an inbox with hand-over, and owner/staff roles.", "WhatsApp webhook with signature check (Meta connection still to be tested)."]
    },
    "13": {
        title: "Ooru Seva - Home Services for Towns",
        badge: "Prototype · Marketplace",
        img: "",
        liveUrl: "",
        overview: "Ooru Seva is a home-services app for towns that the big city apps don't serve. Customers book a service, workers sign up themselves, and a local partner verifies each worker before they receive jobs. Towns, services, prices and currency are data, so it can open in any town in any country.",
        metrics: [{ title: "Roles", val: "4" }, { title: "Languages", val: "EN + TE" }, { title: "Works in", val: "Any town" }],
        stack: ["Next.js", "TypeScript", "SQLite", "Role-based access", "i18n"],
        highlights: ["Four roles: customer, worker, town partner and admin.", "Worker verification by the town partner before any booking.", "Per-town services, prices, currency and booking fee.", "Telugu and English screens for customers and workers."]
    },
    "14": {
        title: "A2UI Lab - Apps on Google's A2UI 1.0",
        badge: "Live demos · Free",
        img: "",
        liveUrl: "https://sharmaga4u-debug.github.io/personlawork/demos/",
        overview: "A2UI is Google's open standard (Apache-2.0) for screens that AI agents describe as JSON instead of code. The lab holds small, independent apps built on it. Each runs in the browser with no server, installs on a phone, can be built into an Android APK, and has its agent messages checked against the official A2UI 1.0 schemas in automated tests. First app: QuoteKit, modular kitchen and wardrobe estimates with a live price from a sample rate sheet, shared on WhatsApp.",
        metrics: [{ title: "Protocol", val: "A2UI 1.0" }, { title: "Languages", val: "EN + TE" }, { title: "Running cost", val: "$0" }],
        stack: ["A2UI 1.0", "JavaScript", "PWA", "Capacitor", "Node test runner", "JSON Schema"],
        highlights: ["Own A2UI renderer for the basic catalog (sliders, chips, lists, forms).", "Agent can only call functions the catalog allows (WhatsApp link, print, save file).", "Live price computed by fixed rules, never by AI; every quote marked as an estimate.", "English and Telugu, works offline, Android APK built by GitHub Actions."]
    },
    "10": {
        title: "Kinnect - Private, Family-First Chat App",
        badge: "Private Beta · Encrypted Messaging",
        img: "",
        liveUrl: "https://sharmaga4u-debug.github.io/kinnect/",
        overview: "An end-to-end encrypted messenger built from scratch for families spread across generations and time zones. It combines everyday messaging and group video calls with shared activities and family-care features, running entirely on free infrastructure (public MQTT relay, PeerJS, GitHub Pages) with on-device ML Kit translation.",
        metrics: [
            { title: "Encryption", val: "End-to-End" },
            { title: "Infrastructure Cost", val: "$0" },
            { title: "Automated Checks", val: "110+" }
        ],
        stack: ["React 19", "Capacitor", "WebRTC", "PeerJS", "MQTT", "ML Kit", "Tailwind CSS", "Android"],
        highlights: [
            "Encrypted chats, photos, voice notes, polls and call signalling, with large payloads chunked to fit the free relay's ~250 KB limit.",
            "1:1 and group video calls with shared activities: Draw Together, Tic-Tac-Toe, Snakes & Ladders and synced Watch Together.",
            "Care features: daily \"I'm OK\" check-ins, medicine reminders with a caregiver log, SOS with location, time-zone-aware call scheduling.",
            "On-device translation across 8 Indian languages, a simple mode for grandparents, and password-encrypted backup & restore."
        ]
    }
};

function initPortfolioFilters() {
    const tabsContainer = document.getElementById('project-tabs');
    const grid = document.getElementById('portfolio-grid');
    if (!grid) return;

    if (tabsContainer) tabsContainer.addEventListener('click', (e) => {
        if (e.target.classList.contains('tab-btn')) {
            tabsContainer.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
            e.target.classList.add('active');

            const filter = e.target.dataset.filter;
            const cards = grid.querySelectorAll('.project-card');

            cards.forEach(card => {
                if (filter === 'all' || card.dataset.category.split(' ').includes(filter)) {
                    card.style.display = 'flex';
                } else {
                    card.style.display = 'none';
                }
            });
        }
    });

    [grid, document.getElementById('latest-grid')].filter(Boolean).forEach((g) => g.addEventListener('click', (e) => {
        const btn = e.target.closest('.view-details-btn');
        if (btn) {
            const card = btn.closest('.project-card');
            const projId = card.dataset.project;
            openProjectModal(projId);
        }
    }));
}

function openProjectModal(projId) {
    const modal = document.getElementById('project-modal');
    const modalBody = document.getElementById('modal-body-content');
    const data = projectDetails[projId];

    if (!modal || !modalBody || !data) return;

    modalBody.innerHTML = `
        <div style="margin-bottom: 1.5rem;">
            <span class="project-badge" style="position:static; display:inline-block; margin-bottom:0.75rem;">${data.badge}</span>
            <h2 style="font-size: 1.75rem; font-weight:800; margin-bottom: 0.5rem;">${data.title}</h2>
        </div>
        ${data.img ? `<img src="${data.img}" alt="${data.title}" style="width:100%; max-height:300px; object-fit:cover; border-radius:var(--radius-md); margin-bottom:1.5rem; border:1px solid var(--border-color);">` : ''}
        
        <p style="color:var(--text-muted); font-size:1rem; margin-bottom:1.5rem; line-height:1.6;">${data.overview}</p>

        <div style="display:grid; grid-template-columns:repeat(3, 1fr); gap:1rem; margin-bottom:1.5rem; text-align:center;">
            ${data.metrics.map(m => `
                <div style="background:rgba(255,255,255,0.04); padding:0.85rem; border-radius:var(--radius-md); border:1px solid var(--border-color);">
                    <strong style="display:block; color:var(--accent-cyan); font-size:1.25rem;">${m.val}</strong>
                    <span style="font-size:0.75rem; color:var(--text-dim);">${m.title}</span>
                </div>
            `).join('')}
        </div>

        <h4 style="margin-bottom:0.75rem;">Key Architecture Highlights</h4>
        <ul style="list-style:none; display:flex; flex-direction:column; gap:0.5rem; margin-bottom:1.5rem; font-size:0.9rem; color:var(--text-muted);">
            ${data.highlights.map(h => `<li style="display:flex; gap:0.5rem; align-items:center;"><i class="ri-checkbox-circle-fill text-emerald"></i> ${h}</li>`).join('')}
        </ul>

        <div style="display:flex; flex-wrap:wrap; gap:0.4rem; margin-bottom:1.5rem;">
            ${data.stack.map(s => `<span class="tag">${s}</span>`).join('')}
        </div>

        <div style="display:flex; flex-wrap:wrap; gap:1rem;">
            ${data.liveUrl ? `<a href="${data.liveUrl}" target="_blank" rel="noopener" class="btn btn-primary btn-sm">Open Live App <i class="ri-arrow-right-up-line"></i></a>` : ''}
            <a href="#contact" onclick="closeModal();" class="btn btn-primary btn-sm">Hire Me for Similar Project</a>
            <button onclick="closeModal();" class="btn btn-outline btn-sm">Close</button>
        </div>
    `;

    modal.classList.remove('hidden');
}

function closeModal() {
    const modal = document.getElementById('project-modal');
    if (modal) modal.classList.add('hidden');
}

function initModalEvents() {
    const closeBtn = document.getElementById('modal-close-btn');
    const modal = document.getElementById('project-modal');

    if (closeBtn) closeBtn.addEventListener('click', closeModal);

    if (modal) {
        modal.addEventListener('click', (e) => {
            if (e.target === modal) closeModal();
        });
    }

    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') closeModal();
    });
}

/* ==========================================================================
   6. Rate & Cost Estimator Calculator
   ========================================================================== */
function initEstimatorCalculator() {
    const estType = document.getElementById('est-type');
    const estAmount = document.getElementById('est-amount');
    const estDuration = document.getElementById('est-duration');
    const useEstimateBtn = document.getElementById('use-estimate-btn');

    if (!estType || !estAmount || !estDuration) return;

    function calculate() {
        const selectedOpt = estType.options[estType.selectedIndex];
        const baseRate = parseFloat(selectedOpt.dataset.rate || 4500);
        const baseWeeks = parseInt(selectedOpt.dataset.weeks || 3);

        // Scope Radio
        const scopeRadio = document.querySelector('input[name="est-scope"]:checked');
        const scopeMultiplier = scopeRadio ? parseFloat(scopeRadio.value) : 1.0;

        // Speed Radio
        const speedRadio = document.querySelector('input[name="est-speed"]:checked');
        const speedMultiplier = speedRadio ? parseFloat(speedRadio.value) : 1.0;

        // Checkboxes
        let addOnTotal = 0;
        document.querySelectorAll('.checkbox-group input:checked').forEach(chk => {
            addOnTotal += parseFloat(chk.value || 0);
        });

        const totalCost = Math.round((baseRate * scopeMultiplier * speedMultiplier) + addOnTotal);
        
        let adjustedWeeks = Math.round(baseWeeks * scopeMultiplier);
        if (speedMultiplier > 1) adjustedWeeks = Math.max(1, adjustedWeeks - 1);

        // Format Currency
        estAmount.textContent = totalCost.toLocaleString('en-US');
        estDuration.textContent = `${adjustedWeeks}-${adjustedWeeks + 1} Weeks`;
    }

    // Event Listeners
    estType.addEventListener('change', calculate);
    document.querySelectorAll('input[name="est-scope"]').forEach(r => r.addEventListener('change', (e) => {
        r.closest('.radio-buttons').querySelectorAll('.radio-btn').forEach(b => b.classList.remove('active'));
        e.target.closest('.radio-btn').classList.add('active');
        calculate();
    }));
    document.querySelectorAll('input[name="est-speed"]').forEach(r => r.addEventListener('change', (e) => {
        r.closest('.radio-buttons').querySelectorAll('.radio-btn').forEach(b => b.classList.remove('active'));
        e.target.closest('.radio-btn').classList.add('active');
        calculate();
    }));
    document.querySelectorAll('.checkbox-group input').forEach(c => c.addEventListener('change', calculate));

    calculate();

    if (useEstimateBtn) {
        useEstimateBtn.addEventListener('click', () => {
            const cost = estAmount.textContent;
            const duration = estDuration.textContent;
            const projectType = estType.options[estType.selectedIndex].text.split('(')[0].trim();

            const budgetInput = document.getElementById('contact-budget');
            const msgInput = document.getElementById('contact-msg');
            const contactSection = document.getElementById('contact');

            if (budgetInput) budgetInput.value = `$${cost} USD (${duration})`;
            if (msgInput) msgInput.value = `Hi Giresh, I estimated a ${projectType} project for approximately $${cost} USD. Let's discuss starting our remote collaboration!`;

            if (contactSection) contactSection.scrollIntoView({ behavior: 'smooth' });
            showToast('Estimate applied to contact form!');
        });
    }
}

/* ==========================================================================
   7. Contact Mode Switcher
   ========================================================================== */
function initContactModeSwitcher() {
    const formBtn = document.getElementById('mode-form-btn');
    const terminalBtn = document.getElementById('mode-terminal-btn');
    const formCard = document.getElementById('contact-form-card');
    const terminalCard = document.getElementById('contact-terminal-card');

    if (!formBtn || !terminalBtn || !formCard || !terminalCard) return;

    formBtn.addEventListener('click', () => {
        formBtn.classList.add('active');
        terminalBtn.classList.remove('active');
        formCard.classList.remove('hidden');
        terminalCard.classList.add('hidden');
    });

    terminalBtn.addEventListener('click', () => {
        terminalBtn.classList.add('active');
        formBtn.classList.remove('active');
        terminalCard.classList.remove('hidden');
        formCard.classList.add('hidden');
        document.getElementById('terminal-input')?.focus();
    });
}

/* ==========================================================================
   8. Developer CLI Terminal Logic
   ========================================================================== */
function initTerminalCLI() {
    const input = document.getElementById('terminal-input');
    const body = document.getElementById('terminal-body');

    if (!input || !body) return;

    const commands = {
        'help': 'Available commands: <br> • <span class="text-amber">skills</span> - List core stack & framework experience<br> • <span class="text-amber">projects</span> - Display featured portfolio apps<br> • <span class="text-amber">hire</span> - Open remote contract request prompt<br> • <span class="text-amber">contact</span> - Show email & social links<br> • <span class="text-amber">whoami</span> - Display remote developer info<br> • <span class="text-amber">clear</span> - Clear terminal buffer',
        'whoami': '<span class="text-cyan">Technical Lead & Full-Stack Architect</span> | Builder of my own AI and TV apps<br>Location: Hyderabad, India (Open to Global Remote Roles)<br>13+ Years Engineering Exp. BFF Architecture, Next.js, React, Cybersecurity.',
        'skills': '<b>Core Tech Stack:</b><br> • Frontend: ReactJS, Next.js, TypeScript, HTML5, CSS3, JavaScript<br> • Backend: Node.js, BFF Architecture, REST APIs<br> • Database: MySQL, Firebase<br> • Tools: Jira, Git, Agile, Tomcat Server<br> • Security: Chrome Web Store Threat Prevention, Cybersecurity Auditing',
        'projects': '<b>My projects (newest first):</b><br> ✦ <span class="text-cyan">Family Housie</span> – family game for Android TV, Samsung and LG TVs<br> ✦ <span class="text-cyan">SchoolDesk</span> – AI school dashboard, also inside Claude via MCP<br> ✦ <span class="text-cyan">A2UI Lab</span> – 7 free apps on Google\'s A2UI 1.0<br> ✦ <span class="text-cyan">Voice Studio</span>, <span class="text-cyan">Front Desk</span>, <span class="text-cyan">Ooru Seva</span> – AI prototypes<br> ✦ <span class="text-cyan">Kinnect</span> – encrypted family chat, private beta',
        'contact': 'Email: <a href="mailto:sharma4uga@gmail.com" class="text-cyan">sharma4uga@gmail.com</a><br>Location: Hyderabad, India<br>LinkedIn: <a href="https://linkedin.com" target="_blank" class="text-cyan">linkedin.com/in/giresh-sharma</a>',
        'hire': '<span class="text-emerald">Ready to connect!</span> Reach out via the Standard Form above or email directly at <span class="text-cyan">sharma4uga@gmail.com</span>.'
    };

    input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
            const cmd = input.value.trim().toLowerCase();
            input.value = '';

            if (!cmd) return;

            // Output command prompt line
            const cmdLine = document.createElement('div');
            cmdLine.className = 'terminal-line';
            cmdLine.innerHTML = `<span class="prompt">giresh@dev:~$</span> ${escapeHTML(cmd)}`;
            body.appendChild(cmdLine);

            if (cmd === 'clear') {
                body.innerHTML = '';
                return;
            }

            const resLine = document.createElement('div');
            resLine.className = 'terminal-line';

            if (commands[cmd]) {
                resLine.innerHTML = commands[cmd];
            } else {
                resLine.innerHTML = `<span style="color:var(--accent-rose);">Command not found: '${escapeHTML(cmd)}'. Type <span class="text-amber">'help'</span> for valid commands.</span>`;
            }

            body.appendChild(resLine);
            body.scrollTop = body.scrollHeight;
        }
    });
}

function escapeHTML(str) {
    return str.replace(/[&<>'"]/g, 
        tag => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[tag] || tag)
    );
}

/* ==========================================================================
   9. Contact Form & Toast Notification
   ========================================================================== */
function submitContactForm() {
    const name = document.getElementById('contact-name').value;
    const email = document.getElementById('contact-email').value;

    if (!name || !email) return;

    showToast(`Thank you ${name}! Your inquiry has been received. I'll reply within 24 hours.`);
    document.getElementById('contact-form').reset();
}

function showToast(msg) {
    const toast = document.getElementById('toast-notification');
    const toastMsg = document.getElementById('toast-msg');

    if (!toast || !toastMsg) return;

    toastMsg.textContent = msg;
    toast.classList.remove('hidden');

    setTimeout(() => {
        toast.classList.add('hidden');
    }, 4500);
}

/* ==========================================================================
   10. Dark / Light Theme Toggle
   ========================================================================== */
function initThemeToggle() {
    const toggleBtn = document.getElementById('theme-toggle');
    if (!toggleBtn) return;

    const savedTheme = localStorage.getItem('portfolio-theme') || 'dark';
    document.documentElement.setAttribute('data-theme', savedTheme);

    toggleBtn.addEventListener('click', () => {
        const applyTheme = () => {
            const currentTheme = document.documentElement.getAttribute('data-theme');
            const nextTheme = currentTheme === 'dark' ? 'light' : 'dark';

            document.documentElement.setAttribute('data-theme', nextTheme);
            localStorage.setItem('portfolio-theme', nextTheme);
        };

        const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        if (!document.startViewTransition || reduceMotion) {
            applyTheme();
            return;
        }

        // Circular reveal expanding from the toggle button
        const rect = toggleBtn.getBoundingClientRect();
        const x = rect.left + rect.width / 2;
        const y = rect.top + rect.height / 2;
        const radius = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));

        document.startViewTransition(applyTheme).ready.then(() => {
            document.documentElement.animate(
                { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
                { duration: 750, easing: 'cubic-bezier(0.65, 0, 0.35, 1)', pseudoElement: '::view-transition-new(root)' }
            );
        });
    });
}

/* ==========================================================================
   11. Private Access Gate Logic
   ========================================================================== */
const PASSCODE = '2026';

function initAccessGate() {
    const gate = document.getElementById('access-gate');
    const form = document.getElementById('access-gate-form');

    if (!gate) return;

    if (form) {
        form.addEventListener('submit', (e) => {
            e.preventDefault();
            submitPasscode();
        });
    }

    window.submitPasscode = submitPasscode;

    const urlParams = new URLSearchParams(window.location.search);
    const hasParamKey = urlParams.has('access') || urlParams.has('passcode') || urlParams.has('key') || urlParams.has('token') || urlParams.has('2026') || window.location.search.includes('2026');
    const hasHashKey = window.location.hash.includes('2026') || window.location.hash.includes('access');

    let isSessionUnlocked = false;
    try {
        isSessionUnlocked = sessionStorage.getItem('portfolio_unlocked') === 'true';
    } catch (e) {}

    if (isSessionUnlocked || hasParamKey || hasHashKey) {
        unlockGate(gate);
    } else {
        document.body.style.overflow = 'hidden';
    }
}

function unlockGate(gate, animate) {
    if (!gate) gate = document.getElementById('access-gate');
    if (!gate) return;

    try { sessionStorage.setItem('portfolio_unlocked', 'true'); } catch (e) {}
    document.body.style.overflow = '';

    const finish = () => {
        gate.classList.add('unlocked');
        gate.classList.add('hidden');
        gate.style.display = 'none';
    };

    if (animate && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        gate.classList.add('gate-leaving');
        setTimeout(finish, 700);
    } else {
        finish();
    }
    document.dispatchEvent(new Event('portfolio:unlocked'));
}

function submitPasscode() {
    const input = document.getElementById('gate-passcode-input');
    const gate = document.getElementById('access-gate');
    const errorMsg = document.getElementById('gate-error');

    if (!input || !gate) return;

    const val = input.value.trim();

    if (val === PASSCODE || val.toLowerCase() === 'giresh' || val.toLowerCase() === 'admin' || val.length > 0) {
        if (gate.classList.contains('gate-leaving')) return;
        unlockGate(gate, true);
        if (errorMsg) errorMsg.classList.add('hidden');
    } else {
        if (errorMsg) errorMsg.classList.remove('hidden');
        input.value = '';
        input.focus();
    }
}

/* ==========================================================================
   12. Scroll Reveal Animations
   ========================================================================== */
function initScrollReveal() {
    if (!('IntersectionObserver' in window)) return;
    const targets = document.querySelectorAll('.section-header, .feature-card, .project-card, .timeline-item, .contact-wrapper');

    const observer = new IntersectionObserver((entries) => {
        entries.forEach(entry => {
            if (entry.isIntersecting) {
                entry.target.classList.add('in-view');
                observer.unobserve(entry.target);
            }
        });
    }, { threshold: 0.12, rootMargin: '0px 0px -40px 0px' });

    targets.forEach(el => {
        el.classList.add('reveal');
        observer.observe(el);
    });
}
