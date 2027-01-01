/* SiteJSON: builds a whole web page from one JSON file.
   Usage: SiteJSON.render(config, { root, baseUrl, files })
     config  - the parsed JSON (see reference.html for every key)
     root    - element to render into (default document.body)
     baseUrl - URL of the JSON file; relative image paths are read from there
     files   - optional Map of "relative/path.png" -> blob URL (when a folder is opened in the builder)
   Returns { warnings: [...] }.

   Safety: all text is inserted as text (never as HTML). Images, logos,
   backgrounds and fonts are read only from relative paths given in the JSON,
   inside the JSON's own site. Links may be relative, #anchors, http(s), mailto: or tel:. */
(function () {
  "use strict";

  var DEFAULT_FOLDER = { logo: "logos", background: "backgrounds", image: "images", icon: "logos", font: "fonts" };

  // CSS properties allowed in any "style" object (camelCase, as in JavaScript).
  var CSS_PROPS = ("width height minWidth minHeight maxWidth maxHeight color background backgroundColor " +
    "backgroundImage backgroundSize backgroundPosition backgroundRepeat fontFamily fontSize fontWeight fontStyle " +
    "lineHeight letterSpacing textAlign textTransform textDecoration padding paddingTop paddingBottom paddingLeft " +
    "paddingRight margin marginTop marginBottom marginLeft marginRight border borderTop borderBottom borderColor " +
    "borderWidth borderRadius boxShadow opacity gap justifyContent alignItems objectFit objectPosition display " +
    "gridTemplateColumns aspectRatio filter").split(" ");
  var ALLOWED = {}; CSS_PROPS.forEach(function (p) { ALLOWED[p] = true; });
  var PX = { width: 1, height: 1, minWidth: 1, minHeight: 1, maxWidth: 1, maxHeight: 1, fontSize: 1, padding: 1,
    paddingTop: 1, paddingBottom: 1, paddingLeft: 1, paddingRight: 1, margin: 1, marginTop: 1, marginBottom: 1,
    marginLeft: 1, marginRight: 1, borderRadius: 1, gap: 1, borderWidth: 1, letterSpacing: 1 };

  function isObj(v) { return v && typeof v === "object" && !Array.isArray(v); }
  function str(v) { return v == null ? "" : String(v); }

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null && text !== "") n.textContent = str(text);
    return n;
  }

  function slug(v) { return str(v).toLowerCase().replace(/[^a-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60); }

  function normalizePath(p) {
    var out = [];
    p.split("/").forEach(function (part) {
      if (!part || part === ".") return;
      if (part === ".." && out.length && out[out.length - 1] !== "..") out.pop();
      else out.push(part);
    });
    return out.join("/");
  }

  function Ctx(config, opts) {
    this.config = config;
    this.opts = opts || {};
    this.warnings = [];
    this.colors = (isObj(config.theme) && isObj(config.theme.colors)) ? config.theme.colors : {};
  }

  Ctx.prototype.warn = function (msg) { if (this.warnings.indexOf(msg) < 0) this.warnings.push(msg); };

  /* Resolve an image/logo/background/font reference from the JSON.
     "logo.png"            -> paths.base + paths.logos + "logo.png"  (folder chosen by kind)
     {src, folder:"images"}-> uses that folder key from "paths"
     "assets/x/y.png"      -> relative to paths.base
     "./y.png", "../y.png" -> relative to the JSON file itself */
  Ctx.prototype.resolve = function (ref, kind) {
    var paths = isObj(this.config.paths) ? this.config.paths : {};
    var src = typeof ref === "string" ? ref : (isObj(ref) ? ref.src : "");
    src = str(src).trim();
    if (!src) return null;
    if (/^[a-z][a-z0-9+.-]*:/i.test(src) || src.indexOf("//") === 0 || src.charAt(0) === "/") {
      this.warn("Only relative paths are allowed for files: \"" + src + "\"");
      return { missing: true, path: src };
    }
    var rel;
    if (/^\.\.?\//.test(src)) rel = src;
    else {
      var folder = "";
      if (src.indexOf("/") < 0) {
        var key = (isObj(ref) && ref.folder) || DEFAULT_FOLDER[kind] || "images";
        folder = paths[key] != null ? str(paths[key]) : key;
        if (paths[key] == null) this.warn("\"paths." + key + "\" is not set; using folder \"" + key + "/\"");
      }
      rel = [str(paths.base || ""), folder, src].filter(Boolean).join("/");
    }
    rel = normalizePath(rel);
    if (this.opts.files) {
      var hit = this.opts.files.get(rel);
      if (!hit) { this.warn("File not found in the opened folder: " + rel); return { missing: true, path: rel }; }
      return { url: hit, path: rel };
    }
    var base = this.opts.baseUrl || location.href;
    var url = new URL(rel, base);
    if (url.origin !== new URL(base, location.href).origin) { this.warn("Path leaves the site: " + rel); return { missing: true, path: rel }; }
    return { url: url.href, path: rel };
  };

  Ctx.prototype.color = function (v) {
    v = str(v).trim();
    if (Object.prototype.hasOwnProperty.call(this.colors, v)) return "var(--c-" + slug(v) + ")";
    return v;
  };

  Ctx.prototype.style = function (node, style, where) {
    if (!isObj(style)) return;
    var self = this;
    Object.keys(style).forEach(function (k) {
      var v = style[k];
      if (!ALLOWED[k]) { self.warn("Style \"" + k + "\" is not supported (in " + where + ")"); return; }
      if (k === "backgroundImage") {
        var r = self.resolve(v, "background");
        if (r && r.url) node.style.backgroundImage = "url(\"" + r.url.replace(/["\\\n]/g, "") + "\")";
        return;
      }
      if (typeof v === "number" && PX[k]) v = v + "px";
      v = str(v);
      if (/url\s*\(|expression|javascript:|[;{}<>\\]/i.test(v)) { self.warn("Style value refused for \"" + k + "\" (in " + where + ")"); return; }
      node.style[k] = self.color(v);
    });
  };

  Ctx.prototype.href = function (h) {
    h = str(h).trim();
    if (!h) return "#";
    if (/^(https?:|mailto:|tel:)/i.test(h) || h.charAt(0) === "#" || !/^[a-z][a-z0-9+.-]*:/i.test(h)) return h;
    this.warn("Link refused: " + h);
    return "#";
  };

  Ctx.prototype.img = function (ref, kind, alt, where) {
    var r = this.resolve(ref, kind);
    if (!r) return null;
    if (r.missing) return el("div", "sj-missing", "Image not found:\n" + r.path);
    var i = el("img");
    i.src = r.url;
    i.alt = str(alt || (isObj(ref) && ref.alt) || "");
    i.loading = "lazy";
    var self = this;
    i.addEventListener("error", function () {
      self.warn("Could not load " + r.path);
      var m = el("div", "sj-missing", "Image not found:\n" + r.path);
      if (i.parentNode) i.parentNode.replaceChild(m, i);
    });
    if (isObj(ref)) {
      if (ref.width != null) i.style.width = typeof ref.width === "number" ? ref.width + "px" : str(ref.width);
      if (ref.height != null) i.style.height = typeof ref.height === "number" ? ref.height + "px" : str(ref.height);
      this.style(i, ref.style, where || "image");
    }
    return i;
  };

  function paragraphs(parent, text, cls) {
    if (text == null || text === "") return;
    var list = Array.isArray(text) ? text : str(text).split(/\n{2,}/);
    list.forEach(function (t) { parent.appendChild(el("p", cls, t)); });
  }

  function buttons(ctx, list) {
    if (!Array.isArray(list) || !list.length) return null;
    var box = el("div", "sj-btns");
    list.forEach(function (b) {
      if (!isObj(b)) return;
      var a = el("a", "sj-btn" + (b.variant && b.variant !== "primary" ? " sj-" + slug(b.variant) : ""), b.label);
      a.href = ctx.href(b.href);
      if (b.newTab) { a.target = "_blank"; a.rel = "noopener"; }
      ctx.style(a, b.style, "button \"" + str(b.label) + "\"");
      box.appendChild(a);
    });
    return box;
  }

  /* ---------- theme ---------- */
  function applyTheme(ctx, root) {
    var t = isObj(ctx.config.theme) ? ctx.config.theme : {};
    var vars = root.style;
    Object.keys(ctx.colors).forEach(function (k) {
      var v = str(ctx.colors[k]);
      if (/[;{}<>]|url\s*\(/i.test(v)) { ctx.warn("Colour refused: " + k); return; }
      vars.setProperty("--c-" + slug(k), v);
    });
    var f = isObj(t.fonts) ? t.fonts : {};
    if (f.heading) vars.setProperty("--font-heading", str(f.heading));
    if (f.body) vars.setProperty("--font-body", str(f.body));
    if (f.size) vars.setProperty("--font-size", typeof f.size === "number" ? f.size + "px" : str(f.size));
    var sizes = { radius: "--radius", maxWidth: "--max-width", gutter: "--gutter", sectionPadding: "--section-padding", headerHeight: "--header-height" };
    Object.keys(sizes).forEach(function (k) {
      if (t[k] != null) vars.setProperty(sizes[k], typeof t[k] === "number" ? t[k] + "px" : str(t[k]));
    });

    var head = document.head;
    Array.prototype.slice.call(head.querySelectorAll("[data-sj]")).forEach(function (n) { n.remove(); });
    if (f["import"]) {
      var u = str(f["import"]);
      if (u.indexOf("https://fonts.googleapis.com/") === 0) {
        var l = el("link"); l.rel = "stylesheet"; l.href = u; l.setAttribute("data-sj", "1"); head.appendChild(l);
      } else ctx.warn("fonts.import must be a https://fonts.googleapis.com/ link");
    }
    if (Array.isArray(f.files)) {
      var css = "";
      f.files.forEach(function (ff) {
        if (!isObj(ff) || !ff.family || !ff.src) return;
        var fam = str(ff.family).replace(/[^\w \-]/g, "");
        var r = ctx.resolve(ff.src, "font");
        if (!r || !r.url) return;
        css += "@font-face{font-family:\"" + fam + "\";src:url(\"" + r.url.replace(/["\\\n]/g, "") + "\");font-weight:" +
          (parseInt(ff.weight, 10) || 400) + ";font-style:" + (ff.style === "italic" ? "italic" : "normal") + ";font-display:swap}";
      });
      if (css) { var s = el("style"); s.setAttribute("data-sj", "1"); s.textContent = css; head.appendChild(s); }
    }
  }

  /* ---------- header ---------- */
  function buildHeader(ctx, site, h) {
    var pos = ["left", "center", "right"].indexOf(isObj(h.logo) && h.logo.position) >= 0 ? h.logo.position : "left";
    var header = el("header", "sj-header sj-logo-" + pos + (h.sticky === false ? "" : " sj-sticky"));
    if (h.background) header.style.background = ctx.color(h.background);
    if (h.color) header.style.color = ctx.color(h.color);
    if (h.height) header.style.setProperty("--header-height", typeof h.height === "number" ? h.height + "px" : str(h.height));
    ctx.style(header, h.style, "header");

    var wrap = el("div", "sj-wrap sj-head");
    var brand = el("a", "sj-brand"); brand.href = "#top";
    if (h.logo) {
      var logo = ctx.img(h.logo, "logo", (h.logo.alt || site.name || "Logo") , "header.logo");
      if (logo) brand.appendChild(logo);
    }
    if (h.showName !== false && site.name) {
      var bt = el("span", "sj-brand-text");
      var nm = el("span", "sj-brand-name", site.name);
      ctx.style(nm, h.nameStyle, "header.nameStyle");
      bt.appendChild(nm);
      if (h.showTagline && site.tagline) bt.appendChild(el("span", "sj-brand-tag", site.tagline));
      brand.appendChild(bt);
    }
    wrap.appendChild(brand);

    var nav = el("nav", "sj-nav");
    (Array.isArray(h.menu) ? h.menu : []).forEach(function (m) {
      if (!isObj(m)) return;
      var a = el("a", "", m.label); a.href = ctx.href(m.href);
      ctx.style(a, m.style, "menu \"" + str(m.label) + "\"");
      nav.appendChild(a);
    });
    if (isObj(h.button)) {
      var b = buttons(ctx, [h.button]);
      if (b) { b.style.marginTop = "0"; nav.appendChild(b); }
    }
    if (nav.children.length) {
      var tg = el("button", "sj-toggle", "☰"); tg.type = "button"; tg.setAttribute("aria-label", "Menu");
      tg.addEventListener("click", function () { nav.classList.toggle("sj-open"); });
      nav.addEventListener("click", function (e) { if (e.target.tagName === "A") nav.classList.remove("sj-open"); });
      wrap.appendChild(tg);
      wrap.appendChild(nav);
    }
    header.appendChild(wrap);
    return header;
  }

  /* ---------- sections ---------- */
  function shell(ctx, sec, type, i) {
    var s = el("section", "sj-sec sj-type-" + type);
    s.id = slug(sec.id || (type + "-" + (i + 1)));
    if (sec.background) s.style.background = ctx.color(sec.background);
    if (sec.color) s.style.color = ctx.color(sec.color);
    if (sec.backgroundImage) {
      var r = ctx.resolve(sec.backgroundImage, "background");
      if (r && r.url) s.style.backgroundImage = "url(\"" + r.url.replace(/["\\\n]/g, "") + "\")";
    }
    if (sec.padding != null) s.style.setProperty("--section-padding", typeof sec.padding === "number" ? sec.padding + "px" : str(sec.padding));
    ctx.style(s, sec.style, "section \"" + s.id + "\"");
    if (sec.overlay) { var o = el("div", "sj-overlay"); o.style.background = ctx.color(sec.overlay); s.appendChild(o); }
    var inner = el("div", sec.fullWidth ? "sj-full" : "sj-wrap");
    s.appendChild(inner);
    return { section: s, inner: inner };
  }

  function heading(ctx, sec, inner, where) {
    if (!sec.title && !sec.subtitle && !sec.eyebrow) return;
    var hb = el("div", "sj-head-block" + (sec.align === "left" ? "" : " sj-center"));
    if (sec.eyebrow) hb.appendChild(el("div", "sj-eyebrow", sec.eyebrow));
    if (sec.title) { var h = el("h2", "", sec.title); ctx.style(h, sec.titleStyle, where + ".titleStyle"); hb.appendChild(h); }
    if (sec.subtitle) { var p = el("p", "sj-sub", sec.subtitle); ctx.style(p, sec.subtitleStyle, where + ".subtitleStyle"); hb.appendChild(p); }
    inner.appendChild(hb);
  }

  function grid(sec, cls) {
    var g = el("div", "sj-grid" + (cls ? " " + cls : ""));
    if (sec.columns) g.style.setProperty("--cols", parseInt(sec.columns, 10) || 3);
    if (sec.gap != null) g.style.setProperty("--gap", typeof sec.gap === "number" ? sec.gap + "px" : str(sec.gap));
    return g;
  }

  var SECTIONS = {
    hero: function (ctx, sec, sh, where) {
      var s = sh.section, inner = sh.inner;
      s.classList.add("sj-hero");
      if (sec.height) s.style.setProperty("--hero-height", typeof sec.height === "number" ? sec.height + "px" : str(sec.height));
      var split = !!sec.image;
      if (split) s.classList.add("sj-split");
      if (sec.imagePosition === "left") s.classList.add("sj-img-left");
      var box = el("div", "sj-hero-text sj-align-" + (["left", "center", "right"].indexOf(sec.align) >= 0 ? sec.align : (split ? "left" : "center")));
      if (sec.eyebrow) box.appendChild(el("div", "sj-eyebrow", sec.eyebrow));
      var h1 = el("h1", "", sec.title); ctx.style(h1, sec.titleStyle, where + ".titleStyle"); box.appendChild(h1);
      if (sec.subtitle) { var sub = el("p", "sj-lead", sec.subtitle); ctx.style(sub, sec.subtitleStyle, where + ".subtitleStyle"); box.appendChild(sub); }
      paragraphs(box, sec.text);
      var b = buttons(ctx, sec.buttons); if (b) box.appendChild(b);
      inner.appendChild(box);
      if (split) {
        var m = el("div", "sj-hero-media");
        var im = ctx.img(sec.image, "image", sec.imageAlt, where + ".image");
        if (im) m.appendChild(im);
        inner.appendChild(m);
      }
    },
    text: function (ctx, sec, sh, where) {
      var inner = sh.inner;
      if (!sec.image) { heading(ctx, sec, inner, where); var t = el("div", "sj-text"); t.style.maxWidth = sec.textWidth ? str(sec.textWidth) : "780px"; if (sec.align !== "left") t.style.margin = "0 auto"; ctx.style(t, sec.textStyle, where + ".textStyle"); paragraphs(t, sec.text); inner.appendChild(t); return; }
      var row = el("div", "sj-split-block" + (sec.imagePosition === "left" ? " sj-img-left" : ""));
      if (sec.imageWidth) row.style.gridTemplateColumns = sec.imagePosition === "left" ? str(sec.imageWidth) + " 1fr" : "1fr " + str(sec.imageWidth);
      var tx = el("div");
      if (sec.eyebrow) tx.appendChild(el("div", "sj-eyebrow", sec.eyebrow));
      if (sec.title) { var h = el("h2", "", sec.title); ctx.style(h, sec.titleStyle, where + ".titleStyle"); tx.appendChild(h); }
      if (sec.subtitle) tx.appendChild(el("p", "sj-sub", sec.subtitle));
      ctx.style(tx, sec.textStyle, where + ".textStyle");
      paragraphs(tx, sec.text);
      if (sec.signature) { var sg = el("p", "", sec.signature); sg.style.fontWeight = "700"; tx.appendChild(sg); }
      var b = buttons(ctx, sec.buttons); if (b) tx.appendChild(b);
      var md = el("div", "sj-media"); var im = ctx.img(sec.image, "image", sec.imageAlt, where + ".image"); if (im) md.appendChild(im);
      row.appendChild(tx); row.appendChild(md);
      inner.appendChild(row);
    },
    cards: function (ctx, sec, sh, where) {
      heading(ctx, sec, sh.inner, where);
      var g = grid(sec);
      (Array.isArray(sec.items) ? sec.items : []).forEach(function (it, n) {
        if (!isObj(it)) return;
        var c = el("div", "sj-card");
        ctx.style(c, sec.cardStyle, where + ".cardStyle");
        ctx.style(c, it.style, where + ".items[" + n + "]");
        if (it.image) { var im = ctx.img(it.image, "image", it.title, where + ".items[" + n + "].image"); if (im) c.appendChild(im); }
        if (it.icon) c.appendChild(el("div", "sj-icon", it.icon));
        if (it.title) c.appendChild(el("h3", "", it.title));
        if (it.text) c.appendChild(el("p", "", it.text));
        if (it.link && isObj(it.link)) { var a = el("a", "sj-more", it.link.label || "Read more"); a.href = ctx.href(it.link.href); c.appendChild(a); }
        g.appendChild(c);
      });
      sh.inner.appendChild(g);
    },
    stats: function (ctx, sec, sh, where) {
      heading(ctx, sec, sh.inner, where);
      var g = grid(sec);
      if (!sec.columns) g.style.setProperty("--cols", Math.min(4, (sec.items || []).length || 4));
      (Array.isArray(sec.items) ? sec.items : []).forEach(function (it, n) {
        if (!isObj(it)) return;
        var d = el("div", "sj-stat");
        var b = el("b", "", it.value); ctx.style(b, sec.valueStyle, where + ".valueStyle"); d.appendChild(b);
        var sp = el("span", "", it.label); ctx.style(sp, sec.labelStyle, where + ".labelStyle"); d.appendChild(sp);
        ctx.style(d, it.style, where + ".items[" + n + "]");
        g.appendChild(d);
      });
      sh.inner.appendChild(g);
    },
    gallery: function (ctx, sec, sh, where) {
      heading(ctx, sec, sh.inner, where);
      var g = grid(sec, "sj-gallery");
      if (sec.imageHeight) g.style.setProperty("--img-height", typeof sec.imageHeight === "number" ? sec.imageHeight + "px" : str(sec.imageHeight));
      (Array.isArray(sec.images) ? sec.images : []).forEach(function (it, n) {
        var f = el("figure");
        var im = ctx.img(it, "image", isObj(it) ? it.caption : "", where + ".images[" + n + "]");
        if (im) f.appendChild(im);
        if (isObj(it) && it.caption) f.appendChild(el("figcaption", "", it.caption));
        g.appendChild(f);
      });
      sh.inner.appendChild(g);
    },
    list: function (ctx, sec, sh, where) {
      heading(ctx, sec, sh.inner, where);
      var ul = el("ul", "sj-list");
      if (sec.maxWidth) { ul.style.maxWidth = str(sec.maxWidth); ul.style.margin = "0 auto"; }
      (Array.isArray(sec.items) ? sec.items : []).forEach(function (it) {
        if (!isObj(it)) return;
        var li = el("li");
        if (it.date) li.appendChild(el("time", "", it.date));
        var d = el("div");
        if (it.title) d.appendChild(el("h3", "", it.title));
        if (it.text) d.appendChild(el("p", "", it.text));
        li.appendChild(d);
        ul.appendChild(li);
      });
      sh.inner.appendChild(ul);
    },
    form: function (ctx, sec, sh, where) {
      heading(ctx, sec, sh.inner, where);
      var f = el("form", "sj-form" + (sec.align === "left" ? "" : " sj-center-form"));
      f.setAttribute("novalidate", "");
      (Array.isArray(sec.fields) ? sec.fields : []).forEach(function (fd, n) {
        if (!isObj(fd)) return;
        var type = ["text", "email", "tel", "number", "date", "select", "textarea"].indexOf(fd.type) >= 0 ? fd.type : "text";
        var lab = el("label", fd.wide || type === "textarea" ? "sj-wide" : "");
        lab.appendChild(document.createTextNode(str(fd.label || fd.name) + (fd.required ? " *" : "")));
        var input;
        if (type === "select") {
          input = el("select");
          (Array.isArray(fd.options) ? fd.options : []).forEach(function (o) { var op = el("option", "", o); op.value = str(o); input.appendChild(op); });
        } else if (type === "textarea") input = el("textarea");
        else { input = el("input"); input.type = type; }
        input.name = slug(fd.name || fd.label || ("field" + n));
        if (fd.placeholder) input.placeholder = str(fd.placeholder);
        if (fd.required) input.required = true;
        lab.appendChild(input);
        f.appendChild(lab);
      });
      var btn = el("button", "sj-btn sj-wide", sec.submitLabel || "Send");
      btn.type = "submit"; btn.style.justifySelf = "start";
      ctx.style(btn, sec.buttonStyle, where + ".buttonStyle");
      f.appendChild(btn);
      f.addEventListener("submit", function (e) {
        e.preventDefault();
        if (!f.checkValidity()) { f.reportValidity(); return; }
        var old = f.querySelector(".sj-form-msg"); if (old) old.remove();
        f.appendChild(el("div", "sj-form-msg", sec.successMessage || "Thank you. (Demo form: nothing was sent.)"));
        f.reset();
      });
      sh.inner.appendChild(f);
    },
    cta: function (ctx, sec, sh, where) {
      sh.section.classList.add("sj-cta");
      if (sec.title) { var h = el("h2", "", sec.title); ctx.style(h, sec.titleStyle, where + ".titleStyle"); sh.inner.appendChild(h); }
      paragraphs(sh.inner, sec.text);
      var b = buttons(ctx, sec.buttons); if (b) sh.inner.appendChild(b);
    },
    image: function (ctx, sec, sh, where) {
      heading(ctx, sec, sh.inner, where);
      var im = ctx.img(sec.image, "image", sec.imageAlt, where + ".image");
      if (im) { if (im.tagName === "IMG") { im.style.margin = "0 auto"; im.style.borderRadius = "var(--radius)"; } sh.inner.appendChild(im); }
    },
    divider: function (ctx, sec, sh) { sh.section.style.padding = "0"; sh.inner.appendChild(el("div", "sj-divider")); },
    spacer: function (ctx, sec, sh) { sh.section.style.padding = "0"; sh.section.style.height = typeof sec.height === "number" ? sec.height + "px" : str(sec.height || "40px"); }
  };

  /* ---------- footer ---------- */
  function buildFooter(ctx, site, f) {
    var footer = el("footer", "sj-footer");
    if (f.background) footer.style.background = ctx.color(f.background);
    if (f.color) footer.style.color = ctx.color(f.color);
    ctx.style(footer, f.style, "footer");
    var wrap = el("div", "sj-wrap");
    var cols = Array.isArray(f.columns) ? f.columns : [];
    var g = el("div", "sj-foot-grid"); g.style.setProperty("--cols", cols.length || 1);
    var b = el("div", "sj-foot-brand");
    if (f.logo) { var lg = ctx.img(f.logo, "logo", site.name, "footer.logo"); if (lg) b.appendChild(lg); }
    if (f.showName !== false && site.name) b.appendChild(el("h4", "", site.name));
    if (f.text) b.appendChild(el("p", "", f.text));
    g.appendChild(b);
    cols.forEach(function (c) {
      if (!isObj(c)) return;
      var d = el("div"); if (c.title) d.appendChild(el("h4", "", c.title));
      var ul = el("ul");
      (Array.isArray(c.lines) ? c.lines : []).forEach(function (l) { ul.appendChild(el("li", "", l)); });
      (Array.isArray(c.links) ? c.links : []).forEach(function (l) {
        if (!isObj(l)) return; var li = el("li"); var a = el("a", "", l.label); a.href = ctx.href(l.href); li.appendChild(a); ul.appendChild(li);
      });
      d.appendChild(ul); g.appendChild(d);
    });
    wrap.appendChild(g);
    var copy = f.copyright != null ? f.copyright : "© " + new Date().getFullYear() + " " + str(site.name);
    if (copy) wrap.appendChild(el("div", "sj-copy", copy));
    footer.appendChild(wrap);
    return footer;
  }

  /* ---------- main ---------- */
  function render(config, opts) {
    opts = opts || {};
    var root = opts.root || document.body;
    root.textContent = "";
    if (!isObj(config)) { showError(root, "The JSON must be an object { ... }."); return { warnings: [] }; }
    var ctx = new Ctx(config, opts);
    var site = isObj(config.site) ? config.site : {};
    var docRoot = opts.themeRoot || document.documentElement;
    docRoot.removeAttribute("style");
    applyTheme(ctx, docRoot);

    document.title = str(site.title || site.name || "Website");
    if (site.lang) document.documentElement.lang = str(site.lang).slice(0, 12);
    if (site.favicon) {
      var fr = ctx.resolve(site.favicon, "icon");
      if (fr && fr.url) { var l = el("link"); l.rel = "icon"; l.href = fr.url; l.setAttribute("data-sj", "1"); document.head.appendChild(l); }
    }
    var top = el("div"); top.id = "top"; root.appendChild(top);
    if (isObj(config.header)) root.appendChild(buildHeader(ctx, site, config.header));
    var main = el("main");
    (Array.isArray(config.sections) ? config.sections : []).forEach(function (sec, i) {
      if (!isObj(sec)) return;
      if (sec.hidden) return;
      var type = str(sec.type);
      var fn = SECTIONS[type];
      if (!fn) { ctx.warn("Unknown section type \"" + type + "\" (section " + (i + 1) + "). Types: " + Object.keys(SECTIONS).join(", ")); return; }
      var sh = shell(ctx, sec, type, i);
      fn(ctx, sec, sh, "sections[" + i + "]");
      main.appendChild(sh.section);
    });
    root.appendChild(main);
    if (isObj(config.footer)) root.appendChild(buildFooter(ctx, site, config.footer));
    return { warnings: ctx.warnings };
  }

  function showError(root, msg) {
    root.textContent = "";
    var box = el("div", "sj-error");
    box.appendChild(el("h2", "", "This page could not be built"));
    box.appendChild(el("pre", "", msg));
    root.appendChild(box);
  }

  window.SiteJSON = { render: render, showError: showError, sectionTypes: Object.keys(SECTIONS), styleProps: CSS_PROPS };
})();
