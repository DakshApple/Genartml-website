/* Genartml site behaviour. Works on the static site and inside the single-file preview (window.__GENARTML_BUNDLE__). */
(function () {
  "use strict";
  var C = window.GENARTML_CONFIG || {};
  var PK = window.GENARTML_PACKAGES || { services: [] };
  var BUNDLE = !!window.__GENARTML_BUNDLE__;
  var reduceMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function store(k, v) {
    try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) { return null; }
  }
  function sess(k, v) {
    try { if (v === undefined) return sessionStorage.getItem(k); sessionStorage.setItem(k, v); } catch (e) { return null; }
  }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }

  /* ---------- Supabase & form transport helpers ---------- */
  var DEFAULT_SUPA_URL = "https://czvibozmuzmlpxdafxch.supabase.co";
  var DEFAULT_SUPA_KEY = "sb_publishable_DTa0uYY3Xa_kYY52eFwY4Q_ETGHgdqV";
  function supaCfg() {
    if (C.supabase === null) return null;
    var s = C.supabase || {};
    return {
      url: String(s.url || DEFAULT_SUPA_URL).replace(/\/+$/, ""),
      anonKey: String(s.anonKey || DEFAULT_SUPA_KEY)
    };
  }
  function postJsonWithTimeout(url, headers, payload, timeoutMs) {
    var ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
    var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, timeoutMs || 12000) : null;
    var opts = {
      method: "POST",
      headers: headers,
      body: JSON.stringify(payload),
      keepalive: true
    };
    if (ctrl) opts.signal = ctrl.signal;
    return fetch(url, opts).then(function (r) {
      if (timer) clearTimeout(timer);
      if (!r.ok) {
        return r.text().catch(function () { return ""; }).then(function (txt) {
          throw new Error("HTTP " + r.status + (txt ? ": " + txt.slice(0, 160) : ""));
        });
      }
      return r;
    }, function (err) {
      if (timer) clearTimeout(timer);
      throw err;
    });
  }
  function saveContactMessage(entry) {
    var s = supaCfg();
    if (!s || !s.url) return Promise.reject(new Error("Supabase not configured"));
    return postJsonWithTimeout(
      s.url + "/rest/v1/contact_messages",
      {
        "apikey": s.anonKey,
        "Authorization": "Bearer " + s.anonKey,
        "Content-Type": "application/json",
        "Prefer": "return=minimal"
      },
      {
        name: entry.name || "",
        email: entry.email || "",
        message: entry.message || "",
        status: entry.status || "unread"
      },
      12000
    );
  }
  function normalizeHttpUrl(raw) {
    var v = String(raw || "").trim();
    if (!v) return "";
    return /^https?:\/\//i.test(v) ? v : "https://" + v;
  }
  var lastTrackedPv = "";
  function logPageview() {
    if (BUNDLE) return;
    var proto = location.protocol;
    var host = location.hostname;
    if (proto === "file:" || host === "localhost" || host === "127.0.0.1" || host === "::1") return;
    var p = currentPath() || "/";
    if (/^\/admin(\/|$)/.test(p) || p === lastTrackedPv) return;
    var s = supaCfg();
    if (!s || !s.url) return;
    lastTrackedPv = p;
    var sid = sess("gm_pv_sid") || sess("ga_session_id");
    if (!sid) {
      sid = "sess_" + Math.random().toString(36).slice(2, 11);
      sess("gm_pv_sid", sid);
    }
    postJsonWithTimeout(
      s.url + "/rest/v1/pageviews",
      {
        "apikey": s.anonKey,
        "Authorization": "Bearer " + s.anonKey,
        "Content-Type": "application/json",
        "Prefer": "return=minimal"
      },
      {
        path: location.pathname + location.search,
        user_agent: navigator.userAgent,
        session_id: sid
      },
      8000
    ).catch(function () {});
  }

  /* ---------- Navigation helpers (real URLs, or the in-memory router in the preview) ---------- */
  var Router = null;
  function params() { return new URLSearchParams(BUNDLE && Router ? Router.query : location.search); }
  function go(url) { if (BUNDLE && Router) Router.go(url); else location.href = url; }
  function currentPath() { return BUNDLE && Router ? Router.path : location.pathname.replace(/index\.html$/, ""); }

  /* ---------- Config-driven content ---------- */
  function waNumber() {
    var d = String(C.whatsapp || "").replace(/\D/g, "");
    if (!d) return "";
    if (d.length === 10) d = "91" + d;
    return d;
  }
  function waLink(msg) {
    var n = waNumber();
    return n ? "https://wa.me/" + n + "?text=" + encodeURIComponent(msg || C.whatsappMessage || "") : "";
  }
  function has(key) {
    if (key === "whatsapp") return !!waNumber();
    if (key === "founderMessage") return !!(C.founder && C.founder.message);
    var v = C[key];
    if (Array.isArray(v)) return v.length > 0;
    return !!(v && String(v).trim());
  }
  function applyConfig(root) {
    $$("[data-show-if]", root).forEach(function (el) {
      var keys = el.getAttribute("data-show-if").split(",");
      el.hidden = !keys.some(function (k) { return has(k.trim()); });
    });
    $$("[data-hide-if]", root).forEach(function (el) { el.hidden = has(el.getAttribute("data-hide-if")); });
    $$("[data-fill]", root).forEach(function (el) {
      var k = el.getAttribute("data-fill");
      if (has(k)) el.textContent = C[k];
    });
    $$("[data-wa]", root).forEach(function (el) {
      var l = waLink(el.getAttribute("data-wa-msg"));
      if (l) { el.href = l; el.target = "_blank"; el.rel = "noopener"; el.hidden = false; } else el.hidden = true;
    });
    $$("[data-tel]", root).forEach(function (el) { if (has("phone")) el.href = "tel:" + String(C.phone).replace(/[^\d+]/g, ""); });
    $$("[data-book-direct]", root).forEach(function (el) {
      if (has("calendarUrl")) { el.href = C.calendarUrl; el.target = "_blank"; el.rel = "noopener"; }
    });
    $$("[data-social]", root).forEach(function (el) {
      var u = C.social && C.social[el.getAttribute("data-social")];
      if (u) { el.href = u; el.hidden = false; } else el.hidden = true;
    });
    var soc = $("[data-social-row]", root);
    if (soc) soc.hidden = !$$("[data-social]", soc).some(function (a) { return !a.hidden; });
    $$("[data-year]", root).forEach(function (el) { el.textContent = new Date().getFullYear(); });
    var F = C.founder || {};
    $$("[data-founder-photo]", root).forEach(function (img) { if (F.photo) { img.src = F.photo; img.hidden = false; } });
    $$("[data-founder-empty]", root).forEach(function (el) { el.hidden = !!F.photo; });
    $$("[data-founder-linkedin]", root).forEach(function (a) { if (F.linkedin) { a.href = F.linkedin; a.hidden = false; } else a.hidden = true; });
    $$("[data-fill-founder]", root).forEach(function (el) { var v = F[el.getAttribute("data-fill-founder")]; if (v) el.textContent = v; });
    renderTeam(root);
    renderCases(root);
  }
  function renderTeam(root) {
    var host = $("[data-team]", root);
    if (!host || !has("team")) return;
    host.innerHTML = C.team.map(function (m) {
      return '<div class="member"><div class="ph">' + (m.photo ? '<img src="' + esc(m.photo) + '" alt="' + esc(m.name) + '" loading="lazy">' :
        '<span class="ini" aria-hidden="true">' + esc(m.name.split(/\s+/).map(function (w) { return w.charAt(0); }).join("").slice(0, 2).toUpperCase()) + "</span>") +
        '</div><b>' + esc(m.name) + "</b><span>" + esc(m.role) + "</span>" + (m.specialty ? "<span>" + esc(m.specialty) + "</span>" : "") +
        (m.linkedin ? '<a href="' + esc(m.linkedin) + '" target="_blank" rel="noopener">LinkedIn</a>' : "") + "</div>";
    }).join("");
  }
  function renderCases(root) {
    $$("[data-cases]", root).forEach(function (host) {
      if (!has("caseStudies")) return;
      var limit = +host.getAttribute("data-cases") || 99;
      host.innerHTML = C.caseStudies.slice(0, limit).map(function (c) {
        return '<article class="case">' +
          '<div><span class="label">Client industry</span>' + esc(c.industry) + (c.client ? "<br><b>" + esc(c.client) + "</b>" : "") + "</div>" +
          '<div><span class="label">The bottleneck</span>' + esc(c.bottleneck) + "</div>" +
          '<div><span class="label">What we built</span>' + esc(c.built) + "</div>" +
          '<div><span class="label">Measured outcome</span><b>' + esc(c.outcome) + "</b></div>" +
          (c.quote ? "<blockquote>" + esc(c.quote) + (c.quoteBy ? "<cite>" + esc(c.quoteBy) + "</cite>" : "") + "</blockquote>" : "") +
          "</article>";
      }).join("");
    });
  }

  /* ---------- Header: dropdowns, scroll state, mobile menu ---------- */
  function initHeader() {
    var header = $(".site-header");
    function onScroll() { if (header) header.classList.toggle("scrolled", window.scrollY > 8); }
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();

    var toggles = $$(".nav [data-dropdown]");
    function closeAll(except) {
      toggles.forEach(function (b) {
        if (b === except) return;
        b.setAttribute("aria-expanded", "false");
        var m = document.getElementById(b.getAttribute("aria-controls"));
        if (m) m.classList.remove("open");
      });
    }
    toggles.forEach(function (btn) {
      var menu = document.getElementById(btn.getAttribute("aria-controls"));
      var li = btn.parentElement, t;
      function open() { clearTimeout(t); closeAll(btn); btn.setAttribute("aria-expanded", "true"); menu.classList.add("open"); }
      function close() { btn.setAttribute("aria-expanded", "false"); menu.classList.remove("open"); }
      btn.addEventListener("click", function (e) { e.stopPropagation(); btn.getAttribute("aria-expanded") === "true" ? close() : open(); });
      li.addEventListener("mouseenter", function (e) { if (window.matchMedia("(hover: hover)").matches) open(); });
      li.addEventListener("mouseleave", function () { if (window.matchMedia("(hover: hover)").matches) t = setTimeout(close, 120); });
      li.addEventListener("keydown", function (e) { if (e.key === "Escape") { close(); btn.focus(); } });
      menu.addEventListener("click", function (e) { if (e.target.closest("a")) close(); });
    });
    document.addEventListener("click", function (e) { if (!e.target.closest(".nav")) closeAll(); });

    var mm = $(".mobile-menu"), mbtn = $(".menu-btn");
    function setMM(open) {
      if (!mm) return;
      mm.classList.toggle("open", open);
      mm.setAttribute("aria-hidden", open ? "false" : "true");
      if (mbtn) mbtn.setAttribute("aria-expanded", open ? "true" : "false");
      document.documentElement.style.overflow = open ? "hidden" : "";
      if (open) { var c = $(".mm-close", mm); if (c) c.focus(); }
    }
    if (mbtn) mbtn.addEventListener("click", function () { setMM(true); });
    if (mm) {
      $(".mm-close", mm).addEventListener("click", function () { setMM(false); mbtn && mbtn.focus(); });
      mm.addEventListener("click", function (e) { if (e.target.closest("a")) setMM(false); });
      mm.addEventListener("keydown", function (e) { if (e.key === "Escape") setMM(false); });
      $$(".mm-group > button", mm).forEach(function (b) {
        b.addEventListener("click", function () {
          var sub = document.getElementById(b.getAttribute("aria-controls"));
          var o = b.getAttribute("aria-expanded") === "true";
          b.setAttribute("aria-expanded", o ? "false" : "true");
          sub.hidden = o;
        });
      });
    }
    window.__closeMenus = function () { closeAll(); setMM(false); };
  }
  function markActive() {
    var p = currentPath();
    $$(".nav-link[href], .mm-group > a").forEach(function (a) {
      var h = a.getAttribute("href");
      if (h && h !== "/" && p.indexOf(h) === 0) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
    });
    $$(".nav [data-dropdown]").forEach(function (b) {
      var sect = b.getAttribute("data-dropdown");
      if (p.indexOf("/" + sect + "/") === 0) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current");
    });
  }

  /* ---------- Reveal on scroll (content is visible at rest; only below-the-fold items animate in) ---------- */
  var io = null;
  function initReveal(root) {
    if (reduceMotion || !("IntersectionObserver" in window)) return;
    document.documentElement.classList.add("js-reveal");
    if (!io) io = new IntersectionObserver(function (es) {
      es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } });
    }, { rootMargin: "0px 0px -8% 0px", threshold: 0.05 });
    $$(".reveal", root).forEach(function (el) {
      var r = el.getBoundingClientRect();
      if (r.top < window.innerHeight * 0.95) el.classList.add("in"); else io.observe(el);
    });
  }
  function initAnim(root) {
    if (!reduceMotion) document.documentElement.classList.add("js-anim");
    $$("svg[data-smil]", root).forEach(function (s) { if (reduceMotion && s.pauseAnimations) s.pauseAnimations(); });
  }

  /* ---------- Currency ---------- */
  function setCurrency(cur, root) {
    $$("[data-inr]", document).forEach(function (el) { el.textContent = cur === "usd" ? el.getAttribute("data-usd") : el.getAttribute("data-inr"); });
    $$("[data-tax]", document).forEach(function (el) { el.textContent = cur === "usd" ? "No Indian GST for international clients" : "Plus 18% GST for clients in India"; });
    $$(".cur-toggle button", document).forEach(function (b) { b.setAttribute("aria-pressed", b.getAttribute("data-cur") === cur ? "true" : "false"); });
    store("gm_cur", cur);
  }
  function initCurrency(root) {
    var btns = $$(".cur-toggle button", root);
    btns.forEach(function (b) { b.addEventListener("click", function () { setCurrency(b.getAttribute("data-cur"), root); }); });
    var saved = store("gm_cur");
    if ($$("[data-inr]", root).length) setCurrency(saved === "usd" ? "usd" : "inr", root);
  }

  /* ---------- Packages filter tabs ---------- */
  function initFilter(root) {
    var tabs = $(".tabs[data-filter]", root);
    if (!tabs) return;
    var btns = $$("button", tabs);
    function apply(cat, push) {
      if (!btns.some(function (b) { return b.getAttribute("data-cat") === cat; })) cat = "all";
      btns.forEach(function (b) { b.setAttribute("aria-selected", b.getAttribute("data-cat") === cat ? "true" : "false"); });
      $$("[data-group]", root).forEach(function (g) { g.hidden = !(cat === "all" || g.getAttribute("data-group") === cat); });
      var ent = $("[data-enterprise]", root);
      if (push) {
        var url = cat === "all" ? currentPath() : currentPath() + "?category=" + cat;
        if (BUNDLE && Router) Router.query = cat === "all" ? "" : "?category=" + cat;
        else try { history.replaceState(null, "", url); } catch (e) {}
      }
    }
    btns.forEach(function (b) {
      b.addEventListener("click", function () {
        apply(b.getAttribute("data-cat"), true);
        var top = $("#matrix", root);
        if (top && top.getBoundingClientRect().top < 0) top.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth" });
      });
    });
    apply(params().get("category") || "all", false);
  }

  /* ---------- Blog category filter & dynamic Supabase integration ---------- */
  function initBlogFilter(root) {
    var row = $(".filter-row[data-blog]", root);
    if (!row) return;
    function bindButtons() {
      $$("button", row).forEach(function (b) {
        b.onclick = function () {
          var c = b.getAttribute("data-cat");
          $$("button", row).forEach(function (x) { x.setAttribute("aria-selected", x === b ? "true" : "false"); });
          $$("[data-post-cat]", root).forEach(function (p) { p.hidden = !(c === "all" || p.getAttribute("data-post-cat") === c); });
        };
      });
    }
    bindButtons();

    // Fetch latest blogs from Supabase to ensure newly published articles show immediately
    if (C.supabase && C.supabase.url) {
      fetch(C.supabase.url + "/rest/v1/blogs?select=*&is_published=eq.true&order=created_at.desc", {
        headers: { "apikey": C.supabase.anonKey, "Authorization": "Bearer " + C.supabase.anonKey }
      })
      .then(function (r) { return r.json(); })
      .then(function (posts) {
        if (!posts || !posts.length) return;
        var grid = $(".blog-grid", root);
        if (!grid) return;
        var existingSlugs = {};
        $$("a[href*='/blog/']", grid).forEach(function (a) {
          var m = a.getAttribute("href").match(/\/blog\/([^\/]+)\/?/);
          if (m && m[1]) existingSlugs[m[1]] = true;
        });

        // Filter for new posts and reverse so prepending keeps chronological descending order
        var newPosts = posts.filter(function (p) { return !existingSlugs[p.slug]; });
        newPosts.reverse().forEach(function (p) {
          var cat = p.category || "AI Systems";
          // Check if category button exists
          if (!row.querySelector("button[data-cat='" + cat.replace(/'/g, "\\'") + "']")) {
            var btn = document.createElement("button");
            btn.setAttribute("data-cat", cat);
            btn.setAttribute("aria-selected", "false");
            btn.textContent = cat;
            row.appendChild(btn);
            bindButtons();
          }

          var card = document.createElement("article");
          card.className = "post-card reveal in";
          card.setAttribute("data-post-cat", cat);
          var dt = p.created_at ? new Date(p.created_at).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }) : "";
          var rt = p.read_time || "7 min read";
          var link = "/blog/" + p.slug + "/";
          var excerpt = p.excerpt || "";

          var coverHtml = p.cover_image
            ? '<img src="' + esc(p.cover_image) + '" alt="' + esc(p.title || "") + '" loading="lazy">'
            : '<svg viewBox="0 0 640 300" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><rect width="640" height="300" fill="#0A0A0A"/><path d="M0 150H640" stroke="#fff" stroke-opacity=".12"/></svg>';

          card.innerHTML = '<a class="post-cover" href="' + link + '" tabindex="-1" aria-hidden="true">' +
            coverHtml +
            '<span class="cat"><span class="cat-pill">' + esc(cat) + '</span></span></a>' +
            '<div class="post-body"><div class="post-meta"><time>' + dt + '</time><span>' + esc(rt) + '</span></div>' +
            '<h3><a href="' + link + '">' + esc(p.title || "") + '</a></h3>' +
            '<p>' + esc(excerpt) + '</p>' +
            '<a class="link-arrow" href="' + link + '">Read the article <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2 8h11M9 4l4 4-4 4" fill="none" stroke="currentColor" stroke-width="1.5"/></svg></a></div>';

          // Prepend so latest post appears at the top
          grid.insertBefore(card, grid.firstChild);
        });

        // Respect active filter if not 'all'
        var activeBtn = row.querySelector("button[aria-selected='true']");
        var activeCat = activeBtn ? activeBtn.getAttribute("data-cat") : "all";
        if (activeCat && activeCat !== "all") {
          $$("[data-post-cat]", root).forEach(function (p) {
            p.hidden = !(p.getAttribute("data-post-cat") === activeCat);
          });
        }
      })
      .catch(function (err) { console.warn("Supabase blog load error:", err); });
    }
  }

  /* ---------- Contact form ---------- */
  function findPackage(svc, tier) {
    var s = (PK.services || []).filter(function (x) { return x.slug === svc; })[0];
    if (!s) return null;
    var t = (s.tiers || []).filter(function (x) { return x.id === tier; })[0];
    return { s: s, t: t || null };
  }
  function initContact(root) {
    var form = $("form#enquiry", root);
    if (!form) return;
    var p = params();
    var svc = p.get("service"), tier = p.get("tier");
    var sel = $("#f-service", form), brief = $("#f-brief", form), chosen = $(".chosen", form);
    var map = { "ai-consultation": "ai-consultation", "ai-workflows": "ai-workflows", "voice-ai-agents": "voice-ai-agents", "websites": "websites", "software-development": "software-development", "care-plans": "care-plans", "custom": "software-development", "not-sure": "not-sure" };
    if (svc && map[svc] && sel) sel.value = map[svc];
    var pk = svc ? findPackage(svc, tier) : null;
    if (pk && chosen) {
      var desc = pk.t ? pk.s.name + ", " + pk.t.name + " package" : pk.s.name;
      var meta = (pk.t && pk.t.deliveryShort ? pk.t.deliveryShort + " · " : "") + "Fixed price in your proposal";
      $(".chosen b", form).textContent = desc;
      $(".chosen .meta", form).textContent = meta;
      chosen.hidden = false;
      var hid = $("#f-package", form); if (hid) hid.value = desc + " (" + meta + ")";
      if (brief && !brief.value) brief.placeholder = "Interested in the " + desc + ". Describe the work your team does by hand today, the tools you use, and when you need it live.";
      $(".chosen button", form).addEventListener("click", function () {
        chosen.hidden = true; if (hid) hid.value = "";
      });
    }
    if (p.get("source") === "brief" && brief) setTimeout(function () { brief.focus(); }, 300);

    function setErr(field, on) { var f = field.closest(".field, .check"); if (f) f.classList.toggle("invalid", on); field.setAttribute("aria-invalid", on ? "true" : "false"); }
    function validate() {
      var ok = true, first = null;
      $$("[required]", form).forEach(function (el) {
        var bad = el.type === "checkbox" ? !el.checked : !el.value.trim();
        if (!bad && el.type === "email") bad = !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(el.value.trim());
        setErr(el, bad);
        if (bad) { ok = false; first = first || el; }
      });
      if (first) first.focus();
      return ok;
    }
    $$("input, select, textarea", form).forEach(function (el) {
      el.addEventListener("input", function () { if (el.getAttribute("aria-invalid") === "true") setErr(el, false); });
      el.addEventListener("change", function () { if (el.getAttribute("aria-invalid") === "true") setErr(el, false); });
    });
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      if ($("#f-hp", form).value) return; // spam trap
      if (!validate()) return;
      var data = {};
      $$("input, select, textarea", form).forEach(function (el) { if (el.name && el.name !== "company_website") data[el.name] = el.type === "checkbox" ? (el.checked ? "yes" : "no") : el.value.trim(); });
      var sOpt = sel && sel.options[sel.selectedIndex];
      data.service_label = sOpt ? sOpt.text : "";
      sess("gm_enquiry", JSON.stringify({ name: data.name, service: data.service_label, pkg: data.package || "" }));
      track("generate_lead", { service: data.service || "" });
      var btn = $("button[type=submit]", form), status = $(".form-status", form);
      var origBtnHtml = btn ? btn.innerHTML : "";
      function done() { go("/contact/thank-you/"); }
      if (BUNDLE) { if (btn) { btn.disabled = true; btn.textContent = "Sending"; } setTimeout(done, 500); return; }

      if (btn) { btn.disabled = true; btn.textContent = "Sending..."; }
      if (status) { status.hidden = true; status.textContent = ""; }

      var supabaseMsg = "Company: " + (data.company || "-") +
        "\nPhone/WhatsApp: " + (data.phone || "-") +
        "\nService: " + (data.service_label || "-") +
        (data.package ? "\nPackage: " + data.package : "") +
        "\nSource Page: " + currentPath() +
        "\n\nProject brief:\n" + (data.brief || "-");

      var tasks = [];
      var s = supaCfg();
      if (s && s.url) {
        tasks.push(saveContactMessage({
          name: data.name,
          email: data.email,
          message: supabaseMsg,
          status: "unread"
        }).catch(function (err) {
          console.warn("Supabase contact save failed:", err);
          throw err;
        }));
      }
      if (C.formEndpoint) {
        tasks.push(postJsonWithTimeout(
          C.formEndpoint,
          { "Accept": "application/json", "Content-Type": "application/json" },
          data,
          12000
        ).catch(function (err) {
          console.warn("formEndpoint submit failed:", err);
          throw err;
        }));
      }

      if (!tasks.length) {
        var body = "Name: " + data.name + "\nWork email: " + data.email + "\nPhone or WhatsApp: " + (data.phone || "-") + "\nCompany: " + (data.company || "-") +
          "\nService: " + data.service_label + (data.package ? "\nPackage: " + data.package : "") + "\n\nProject brief:\n" + (data.brief || "-");
        location.href = "mailto:" + (C.email || "team@genartml.com") + "?subject=" + encodeURIComponent("Project enquiry from " + data.name) + "&body=" + encodeURIComponent(body);
        setTimeout(done, 600);
        return;
      }

      Promise.allSettled(tasks).then(function (results) {
        var anyOk = results.some(function (r) { return r.status === "fulfilled"; });
        if (anyOk) {
          done();
        } else {
          if (btn) { btn.disabled = false; btn.innerHTML = origBtnHtml; }
          if (status) {
            status.hidden = false;
            status.textContent = "Your message could not be saved right now. Please try again, or email " + (C.email || "team@genartml.com") + " directly.";
          }
        }
      });
    });
  }
  function initThanks(root) {
    var el = $("[data-thanks]", root);
    if (!el) return;
    var d = null; try { d = JSON.parse(sess("gm_enquiry") || "null"); } catch (e) {}
    if (d && d.name) {
      $("[data-thanks-name]", root).textContent = "Thank you, " + d.name.split(" ")[0] + ".";
      var s = $("[data-thanks-service]", root);
      if (s && (d.pkg || d.service)) { s.textContent = "Your enquiry: " + (d.pkg || d.service) + "."; s.hidden = false; }
    }
  }

  /* ---------- Voice Agent landing page (/voice-agent/) ---------- */
  function isVoicePage() { return /^\/voice-agent\//.test(currentPath()); }
  function initVoiceAgent(root) {
    if (!isVoicePage() && !$("[data-va-page]", root)) return;
    var da = C.demoAudio || {}, anyAudio = false;
    $$("audio[data-demo-audio]", root).forEach(function (a) {
      var src = da[a.getAttribute("data-demo-audio")], card = a.closest(".use");
      if (src) {
        a.src = src; anyAudio = true; if (card) card.hidden = false;
        a.addEventListener("play", function () { track(a.getAttribute("data-track-play"), { label: a.getAttribute("data-demo-audio") }); }, { once: true });
      } else if (card) card.hidden = true;
    });
    $$("[data-demo-tel]", root).forEach(function (el) {
      if (has("demoNumber")) { el.href = "tel:" + String(C.demoNumber).replace(/[^\d+]/g, ""); el.hidden = false; } else el.hidden = true;
    });
    var hear = $("[data-va-hear]", root);
    if (hear) hear.hidden = !(anyAudio || has("demoNumber"));

    // Team photos and client names show only when they exist in the config
    var withPhoto = (C.team || []).filter(function (m) { return m && m.photo; });
    var tm = $("[data-va-team]", root);
    if (tm && withPhoto.length) {
      $("[data-va-team-grid]", tm).innerHTML = withPhoto.map(function (m) {
        return '<div class="member"><div class="ph"><img src="' + esc(m.photo) + '" alt="' + esc(m.name) + '" loading="lazy"></div><b>' + esc(m.name) + "</b>" + (m.role ? "<span>" + esc(m.role) + "</span>" : "") + "</div>";
      }).join("");
      tm.hidden = false;
    }
    var names = (C.caseStudies || []).map(function (c) { return c && c.client; }).filter(Boolean);
    var cl = $("[data-va-clients]", root);
    if (cl && names.length) { $("[data-va-clients-list]", cl).textContent = names.join(", ") + "."; cl.hidden = false; }

    initPilotForm($("form#pilot", root));

    // Thank-you page: the ad conversion event fires here and nowhere else
    var ty = $("[data-va-thanks]", root);
    if (ty) {
      var d = null; try { d = JSON.parse(sess("gm_va") || "null"); } catch (e) {}
      var first = d && d.name ? String(d.name).trim().split(/\s+/)[0] : "";
      var h = $("[data-va-name]", ty);
      if (h) h.textContent = first ? "Thank you, " + first + "." : "Thank you.";
      if (sess("gm_va_conv") !== "1") {
        sess("gm_va_conv", "1");
        track("generate_lead", { source: "voice-agent-page" });
        if (window.fbq) window.fbq("track", "Lead");
      }
    }
  }
  function initPilotForm(form) {
    if (!form) return;
    var q = params();
    ["utm_source", "utm_medium", "utm_campaign"].forEach(function (k) {
      var i = $("[name=" + k + "]", form); if (i) i.value = (q.get(k) || "").slice(0, 120);
    });
    function phoneOf(v) {
      var dg = String(v || "").replace(/\D/g, "");
      if (dg.length === 12 && dg.indexOf("91") === 0) dg = dg.slice(2);
      else if (dg.length === 11 && dg.charAt(0) === "0") dg = dg.slice(1);
      return /^[6-9]\d{9}$/.test(dg) ? "+91" + dg : "";
    }
    function setErr(el, on) { var f = el.closest(".field"); if (f) f.classList.toggle("invalid", on); el.setAttribute("aria-invalid", on ? "true" : "false"); }
    function validate() {
      var ok = true, first = null;
      $$("[required]", form).forEach(function (el) {
        var bad = !el.value.trim();
        if (!bad && el.name === "phone") bad = !phoneOf(el.value);
        setErr(el, bad);
        if (bad) { ok = false; first = first || el; }
      });
      if (first) first.focus();
      return ok;
    }
    $$("input, select", form).forEach(function (el) {
      var clear = function () { if (el.getAttribute("aria-invalid") === "true") setErr(el, false); };
      el.addEventListener("input", clear); el.addEventListener("change", clear);
    });
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      if ($("[name=company_website]", form).value) return; // spam trap
      if (!validate()) return;
      var data = {};
      $$("input, select", form).forEach(function (el) { if (el.name && el.name !== "company_website") data[el.name] = el.value.trim(); });
      data.phone = phoneOf(data.phone);
      sess("gm_va", JSON.stringify({ name: data.name }));
      sess("gm_va_conv", "0");
      track("voice_agent_form_submit", { source: "voice-agent-page" });
      var btn = $("button[type=submit]", form), status = $(".form-status", form), origBtnHtml = btn ? btn.innerHTML : "";
      function done() { go("/voice-agent/thank-you/"); }
      if (BUNDLE) { if (btn) btn.disabled = true; setTimeout(done, 500); return; }
      if (btn) { btn.disabled = true; btn.textContent = "Sending..."; }
      if (status) { status.hidden = true; status.textContent = ""; }

      var summary = "Voice agent pilot request" +
        "\nPhone/WhatsApp: " + data.phone + "\nBusiness: " + data.business + "\nBusiness type: " + data.business_type + "\nCalls or enquiries a month: " + data.monthly_calls +
        "\nSource: " + data.source + "\nutm_source: " + (data.utm_source || "-") + "\nutm_medium: " + (data.utm_medium || "-") + "\nutm_campaign: " + (data.utm_campaign || "-");

      var tasks = [];
      var s = supaCfg();
      if (s && s.url) {
        tasks.push(saveContactMessage({
          name: data.name,
          email: "",
          message: summary,
          status: "unread"
        }).catch(function (err) { console.warn("Supabase save error:", err); throw err; }));
      }
      if (C.formEndpoint) {
        tasks.push(postJsonWithTimeout(
          C.formEndpoint,
          { "Accept": "application/json", "Content-Type": "application/json" },
          data,
          12000
        ));
      }
      if (!tasks.length) {
        location.href = "mailto:" + (C.email || "team@genartml.com") + "?subject=" + encodeURIComponent("Free pilot request from " + data.name) + "&body=" + encodeURIComponent(summary);
        setTimeout(done, 600);
        return;
      }
      Promise.allSettled(tasks).then(function (results) {
        var anyOk = results.some(function (r) { return r.status === "fulfilled"; });
        if (anyOk) {
          done();
        } else {
          if (btn) { btn.disabled = false; btn.innerHTML = origBtnHtml; }
          if (status) {
            status.hidden = false;
            status.textContent = "Your request did not go through. Please try again, or email " + (C.email || "team@genartml.com") + " directly.";
          }
        }
      });
    });
  }

  /* ---------- Share and copy ---------- */
  function initShare(root) {
    $$("[data-share]", root).forEach(function (a) {
      var url = a.getAttribute("data-url"), title = a.getAttribute("data-title");
      var k = a.getAttribute("data-share");
      if (k === "linkedin") a.href = "https://www.linkedin.com/sharing/share-offsite/?url=" + encodeURIComponent(url);
      if (k === "x") a.href = "https://twitter.com/intent/tweet?url=" + encodeURIComponent(url) + "&text=" + encodeURIComponent(title);
    });
    $$("[data-copy]", root).forEach(function (b) {
      b.addEventListener("click", function () {
        var txt = b.getAttribute("data-copy"), lab = $("span", b), old = lab.textContent;
        function ok() { lab.textContent = "Link copied"; setTimeout(function () { lab.textContent = old; }, 1800); }
        if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(ok, function () { window.prompt ? 0 : 0; lab.textContent = txt; });
        else lab.textContent = txt;
      });
    });
  }
  function initToc(root) {
    var links = $$(".toc a", root);
    if (!links.length || !("IntersectionObserver" in window)) return;
    var o = new IntersectionObserver(function (es) {
      es.forEach(function (e) {
        if (e.isIntersecting) links.forEach(function (a) { a.classList.toggle("on", a.getAttribute("href") === "#" + e.target.id); });
      });
    }, { rootMargin: "-20% 0px -70% 0px" });
    $$(".prose h2[id]", root).forEach(function (h) { o.observe(h); });
  }

  /* ---------- Cookies and analytics ---------- */
  function track(name, p) { if (window.gtag) window.gtag("event", name, p || {}); }
  function loadGA() {
    if (!C.ga4Id || window.gtag || BUNDLE) return;
    var s = document.createElement("script"); s.async = true; s.src = "https://www.googletagmanager.com/gtag/js?id=" + encodeURIComponent(C.ga4Id);
    document.head.appendChild(s);
    window.dataLayer = window.dataLayer || [];
    window.gtag = function () { dataLayer.push(arguments); };
    gtag("js", new Date()); gtag("config", C.ga4Id, { anonymize_ip: true });
  }
  function initCookies() {
    var bar = $(".cookie");
    if (!bar) return;
    var v = store("gm_consent");
    if (v === "accepted") { loadGA(); return; }
    if (v === "declined") return;
    bar.hidden = false; document.body.classList.add("has-cookie");
    $$("[data-consent]", bar).forEach(function (b) {
      b.addEventListener("click", function () {
        var a = b.getAttribute("data-consent");
        store("gm_consent", a);
        bar.hidden = true; document.body.classList.remove("has-cookie");
        if (a === "accepted") loadGA();
      });
    });
  }
  /* ---------- AI Consultation Pre-Booking Form & Modal Gate ---------- */
  function consultFormFieldsHtml(prefix) {
    return '<div class="consult-step-bar">' +
        '<span class="code">STEP 1 OF 2</span>' +
        '<span class="pill"><span class="dot dot-live" style="color:var(--live)"></span>Required before booking</span>' +
      '</div>' +
      '<h2>Book your free 30-minute AI consultation</h2>' +
      '<p>Share your business details so we prepare for your workflow &amp; tools. Next, pick your Cal.com slot.</p>' +
      '<div class="fields">' +
        '<div class="field"><label for="' + prefix + '-name">Your name</label><input id="' + prefix + '-name" name="name" type="text" autocomplete="name" required placeholder="e.g. Aarav Mehta"><span class="err">Please enter your name.</span></div>' +
        '<div class="field"><label for="' + prefix + '-email">Work email</label><input id="' + prefix + '-email" name="email" type="email" autocomplete="email" required placeholder="you@company.com"><span class="err">Please enter a valid work email.</span></div>' +
        '<div class="field"><label for="' + prefix + '-phone">Phone / WhatsApp</label><input id="' + prefix + '-phone" name="phone" type="tel" autocomplete="tel" inputmode="tel" required placeholder="+91 98765 43210"><span class="err">Please enter your phone or WhatsApp number.</span></div>' +
        '<div class="field"><label for="' + prefix + '-company">Business / Company name</label><input id="' + prefix + '-company" name="company" type="text" autocomplete="organization" required placeholder="Company Pvt. Ltd."><span class="err">Please enter your business name.</span></div>' +
        '<div class="field"><label for="' + prefix + '-type">Industry / Business type</label><select id="' + prefix + '-type" name="business_type" required><option value="" disabled selected>Choose industry</option><option value="Real Estate & Construction">Real Estate &amp; Construction</option><option value="Healthcare & Clinics">Healthcare &amp; Clinics</option><option value="Education & Coaching">Education &amp; Coaching</option><option value="Manufacturing & Trading">Manufacturing &amp; Trading</option><option value="E-commerce & Retail">E-commerce &amp; Retail</option><option value="SaaS & Technology">SaaS &amp; Technology</option><option value="Professional Services / Agency">Professional Services / Agency</option><option value="Other">Other</option></select><span class="err">Please select your industry.</span></div>' +
        '<div class="field"><label for="' + prefix + '-size">Team size</label><select id="' + prefix + '-size" name="team_size" required><option value="" disabled selected>Choose team size</option><option value="Solo / 1–5 people">Solo / 1–5 people</option><option value="6–20 people">6–20 people</option><option value="21–50 people">21–50 people</option><option value="51–200 people">51–200 people</option><option value="200+ people">200+ people</option></select><span class="err">Please select your team size.</span></div>' +
        '<div class="field full"><label for="' + prefix + '-website">Website or LinkedIn URL <span class="opt">(optional)</span></label><input id="' + prefix + '-website" name="website" type="url" placeholder="https://yourcompany.com"></div>' +
        '<div class="field full"><label for="' + prefix + '-tools">Existing tools or AI software you use <span class="opt">(optional)</span></label><input id="' + prefix + '-tools" name="existing_tools" type="text" placeholder="e.g. Google Sheets, WhatsApp Business, Zoho/HubSpot, Tally, ChatGPT"></div>' +
        '<div class="field full"><label for="' + prefix + '-goal">How your business works &amp; what slows you down</label><textarea id="' + prefix + '-goal" name="bottleneck" required placeholder="Briefly share what your business sells, where manual tasks take time, or what you want AI/automation to improve."></textarea><span class="err">Please share a few lines about your business or bottleneck.</span></div>' +
        '<label class="check"><input type="checkbox" name="consent" required><span>I agree that Genartml may review these details for my consultation, per the <a href="/privacy/">privacy policy</a>.</span></label>' +
        '<div class="hp" aria-hidden="true"><label for="' + prefix + '-hp">Leave this empty</label><input id="' + prefix + '-hp" name="company_website" type="text" tabindex="-1" autocomplete="off"></div>' +
      '</div>' +
      '<div class="form-status" role="alert" hidden></div>' +
      '<div class="form-foot"><p>Confidential · NDA available on request</p><button class="btn btn-primary" type="submit" data-track="consult_intake_submit">Continue to Pick 30-Min Slot <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2 8h11M9 4l4 4-4 4" fill="none" stroke="currentColor" stroke-width="1.5"/></svg></button></div>';
  }

  function renderConsultStep2(form, data, calUrl) {
    var origHtml = form.innerHTML;
    var first = (data.name || "").trim().split(/\s+/)[0] || "there";
    form.classList.add("consult-unlocked");
    form.innerHTML =
      '<div class="consult-step-bar">' +
        '<span class="code">STEP 2 OF 2</span>' +
        '<span class="pill"><span class="dot dot-live" style="color:var(--live)"></span>Details saved</span>' +
      '</div>' +
      '<div class="consult-unlocked-head">' +
        '<span class="consult-unlocked-check"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8.5l3.2 3L13 4.5" fill="none" stroke="currentColor" stroke-width="1.8"/></svg></span>' +
        '<div><h2 style="margin:0;font-size:24px">Thank you, ' + esc(first) + '.</h2><p style="margin:4px 0 0;color:var(--ink-60);font-size:14.5px">Your business details are with our team. Choose your 30-minute time slot below.</p></div>' +
      '</div>' +
      '<div class="consult-summary-box">' +
        '<div><b>Business:</b> ' + esc(data.company) + ' (' + esc(data.business_type) + ' · ' + esc(data.team_size) + ')</div>' +
        '<div><b>Contact:</b> ' + esc(data.email) + ' · ' + esc(data.phone) + '</div>' +
        (data.existing_tools ? '<div><b>Existing tools:</b> ' + esc(data.existing_tools) + '</div>' : '') +
      '</div>' +
      '<a class="btn btn-primary btn-block" href="' + esc(calUrl) + '" target="_blank" rel="noopener" data-track="consult_open_cal">Pick Your 30-Minute Slot on Cal.com <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2 8h11M9 4l4 4-4 4" fill="none" stroke="currentColor" stroke-width="1.5"/></svg></a>' +
      '<div class="btn-row" style="justify-content:space-between">' +
        '<button type="button" class="btn btn-text btn-sm" data-consult-edit>Edit business details</button>' +
        '<a class="btn btn-text btn-sm" href="' + esc(calUrl) + '" target="_blank" rel="noopener">Open Cal.com in new tab</a>' +
      '</div>';

    var editBtn = $("[data-consult-edit]", form);
    if (editBtn) {
      editBtn.addEventListener("click", function () {
        form.classList.remove("consult-unlocked");
        form.innerHTML = origHtml;
        Object.keys(data).forEach(function (k) {
          var inp = $('[name="' + k + '"]', form);
          if (inp && inp.type !== "checkbox") inp.value = data[k];
        });
        var chk = $('[name="consent"]', form);
        if (chk) chk.checked = true;
        delete form.dataset.bound;
        bindConsultForm(form);
      });
    }
  }

  function bindConsultForm(form) {
    if (!form || form.dataset.bound) return;
    form.dataset.bound = "1";

    function setErr(el, on) {
      var f = el.closest(".field, .check");
      if (f) f.classList.toggle("invalid", on);
      el.setAttribute("aria-invalid", on ? "true" : "false");
    }
    function validate() {
      var ok = true, first = null;
      $$("[required]", form).forEach(function (el) {
        var bad = el.type === "checkbox" ? !el.checked : !el.value.trim();
        if (!bad && el.type === "email") bad = !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(el.value.trim());
        if (!bad && el.name === "phone") bad = el.value.replace(/\D/g, "").length < 7;
        setErr(el, bad);
        if (bad) { ok = false; first = first || el; }
      });
      if (first) first.focus();
      return ok;
    }
    $$("input, select, textarea", form).forEach(function (el) {
      var clear = function () { if (el.getAttribute("aria-invalid") === "true") setErr(el, false); };
      el.addEventListener("input", clear);
      el.addEventListener("change", clear);
    });

    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var hp = $("[name=company_website]", form);
      if (hp && hp.value) return;
      if (!validate()) return;

      var data = {};
      $$("input, select, textarea", form).forEach(function (el) {
        if (el.name && el.name !== "company_website") {
          data[el.name] = el.type === "checkbox" ? (el.checked ? "yes" : "no") : el.value.trim();
        }
      });

      var btn = $("button[type=submit]", form);
      var status = $(".form-status", form);
      var origLabel = btn ? btn.innerHTML : "";
      if (btn) { btn.disabled = true; btn.textContent = "Saving your details..."; }
      if (status) { status.hidden = true; status.textContent = ""; }

      if (data.website) data.website = normalizeHttpUrl(data.website);
      var summary = "[AI CONSULTATION REQUEST]" +
        "\nPhone/WhatsApp: " + (data.phone || "-") +
        "\nCompany: " + (data.company || "-") +
        "\nWebsite: " + (data.website || "-") +
        "\nIndustry: " + (data.business_type || "-") +
        "\nTeam Size: " + (data.team_size || "-") +
        "\nExisting Tools/AI: " + (data.existing_tools || "-") +
        "\nSource Page: " + currentPath() +
        "\n\nBusiness Bottleneck / Goal:\n" + (data.bottleneck || "-");

      var baseCal = has("calendarUrl") ? C.calendarUrl : "https://cal.com/team/genartml/discovery-meeting";
      var calNotes = "Company: " + data.company + " (" + data.business_type + ", " + data.team_size + ") | Phone: " + data.phone + " | Tools: " + (data.existing_tools || "None") + " | Goal: " + data.bottleneck;
      var calUrl = baseCal + (baseCal.indexOf("?") === -1 ? "?" : "&") +
        "name=" + encodeURIComponent(data.name) +
        "&email=" + encodeURIComponent(data.email) +
        "&notes=" + encodeURIComponent(calNotes.slice(0, 600));

      sess("gm_consult_lead", JSON.stringify({ name: data.name, email: data.email, company: data.company }));
      track("consult_intake_submit", { industry: data.business_type || "", team_size: data.team_size || "" });
      track("generate_lead", { source: "ai-consultation" });

      var tasks = [];
      var s = supaCfg();
      if (!BUNDLE && s && s.url) {
        tasks.push(saveContactMessage({
          name: data.name,
          email: data.email,
          message: summary,
          status: "unread"
        }).catch(function (err) {
          console.warn("Supabase consultation save failed:", err);
          throw err;
        }));
      }
      if (!BUNDLE && C.formEndpoint) {
        tasks.push(postJsonWithTimeout(
          C.formEndpoint,
          { "Accept": "application/json", "Content-Type": "application/json" },
          data,
          12000
        ));
      }

      var done = function () { renderConsultStep2(form, data, calUrl); };
      if (!tasks.length) { setTimeout(done, 250); return; }

      Promise.allSettled(tasks).then(function (results) {
        var anyOk = results.some(function (r) { return r.status === "fulfilled"; });
        if (anyOk || BUNDLE) {
          done();
        } else {
          if (btn) { btn.disabled = false; btn.innerHTML = origLabel; }
          if (status) {
            status.hidden = false;
            status.textContent = "Could not save your details right now. Please try again or email " + (C.email || "team@genartml.com") + ".";
          }
        }
      });
    });
  }

  function ensureConsultModal() {
    var modal = $("#consult-modal");
    if (modal) return modal;
    modal = document.createElement("div");
    modal.id = "consult-modal";
    modal.className = "consult-modal";
    modal.hidden = true;
    modal.setAttribute("role", "dialog");
    modal.setAttribute("aria-modal", "true");
    modal.setAttribute("aria-label", "Book a Free 30-Minute AI Consultation Call");
    modal.innerHTML =
      '<div class="consult-modal-dialog">' +
        '<button type="button" class="consult-modal-close" aria-label="Close"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 3l10 10M13 3L3 13" stroke="currentColor" stroke-width="1.5"/></svg></button>' +
        '<form class="form-card" id="consult-modal-form" data-consult-form novalidate>' +
          consultFormFieldsHtml("cm") +
        '</form>' +
      '</div>';
    document.body.appendChild(modal);

    function closeModal() {
      modal.hidden = true;
      document.body.style.overflow = "";
    }
    $(".consult-modal-close", modal).addEventListener("click", closeModal);
    modal.addEventListener("click", function (e) { if (e.target === modal) closeModal(); });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape" && !modal.hidden) closeModal(); });
    bindConsultForm($("#consult-modal-form", modal));
    return modal;
  }

  function openConsultModal() {
    if (window.__closeMenus) window.__closeMenus();
    var inlineForm = $("#consult-booking");
    if (inlineForm) {
      var sec = $("#book-now") || inlineForm;
      sec.scrollIntoView({ behavior: "smooth" });
      var firstInp = $("input[name=name]", inlineForm);
      if (firstInp) setTimeout(function () { firstInp.focus(); }, 350);
      return;
    }
    var modal = ensureConsultModal();
    modal.hidden = false;
    document.body.style.overflow = "hidden";
    var firstModalInp = $("input[name=name]", modal);
    if (firstModalInp) setTimeout(function () { firstModalInp.focus(); }, 60);
  }

  function initConsultForms(root) {
    $$("[data-consult-form]", root).forEach(bindConsultForm);
  }

  document.addEventListener("click", function (e) {
    var tr = e.target.closest("a[data-track], button[data-track]");
    if (tr) track(tr.getAttribute("data-track"), { label: (tr.textContent || "").trim().slice(0, 60) });

    var book = e.target.closest("[data-book]");
    if (book) {
      e.preventDefault();
      e.stopImmediatePropagation();
      openConsultModal();
    }
  });

  /* ---------- Page init (runs on load, and after each preview navigation) ---------- */
  function initPage(root) {
    applyConfig(root);
    initAnim(root);
    initReveal(root);
    initCurrency(root);
    initFilter(root);
    initBlogFilter(root);
    initContact(root);
    initConsultForms(root);
    initVoiceAgent(root);
    initThanks(root);
    initShare(root);
    initToc(root);
    markActive();
    logPageview();
  }
  window.GENARTML = { initPage: initPage, setRouter: function (r) { Router = r; }, applyConfig: applyConfig };

  function boot() {
    applyConfig(document);
    initHeader();
    initCookies();
    if (!BUNDLE) initPage($("main") || document);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot); else boot();
})();
