#!/usr/bin/env python3
"""
Build the six ECHELON domain pages from content/domains.json.

    python3 tools/build_domains.py

Writes domains/<slug>.html. Shared chrome (nav, footer, styles) is kept in
one place here so every domain page stays on the same design system.
"""

import json
import pathlib
import html

ROOT = pathlib.Path(__file__).resolve().parent.parent
DATA = json.loads((ROOT / "content" / "domains.json").read_text(encoding="utf-8"))
OUT = ROOT / "domains"
OUT.mkdir(exist_ok=True)

ICONS = {
    "communication": '<path d="M4 20V9m5 11V5m5 15v-8m5 8V7"/><circle cx="4" cy="9" r="1.6"/><circle cx="9" cy="5" r="1.6"/><circle cx="14" cy="12" r="1.6"/><circle cx="19" cy="7" r="1.6"/>',
    "vlsi": '<rect x="7" y="7" width="10" height="10" rx="1.5"/><path d="M10 3v4M14 3v4M10 17v4M14 17v4M3 10h4M3 14h4M17 10h4M17 14h4"/>',
    "defence": '<path d="M12 3l7 3v6c0 4.2-3 7.6-7 9-4-1.4-7-4.8-7-9V6l7-3z"/><path d="M9 12l2 2 4-4"/>',
    "ai": '<circle cx="12" cy="12" r="3.2"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1"/>',
    "healthcare": '<path d="M3 12h3l2-4 3 9 2.4-6 1.6 3h4"/><circle cx="12" cy="12" r="9" opacity=".35"/>',
    "innovation": '<path d="M12 3l1.9 4.6L18.5 9l-3.4 3.5.6 5-4.7-2.4L6.3 17.5l.6-5L3.5 9l4.6-1.4L12 3z"/>',
}

NAV = """
<header class="nav" id="nav">
  <a class="brand" href="/" aria-label="ECHELON home">
    <img class="brand-logo" src="/assets/logo-original.png" alt="" width="38" height="30" />
    <span class="brand-text">ECHELON<span class="accent">'27</span></span>
  </a>
  <nav class="nav-links" id="navLinks" aria-label="Primary">
    <a href="/#about">About</a>
    <a href="/#domains" aria-current="page">Domains</a>
    <a href="/#timeline">Timeline</a>
    <a href="/#prizes">Prizes</a>
    <a href="/#faq">FAQ</a>
  </nav>
  <a class="btn btn-primary nav-cta" href="/#register">Register</a>
  <button class="nav-toggle" id="navToggle" aria-label="Open menu" aria-expanded="false" aria-controls="navLinks">
    <span></span><span></span><span></span>
  </button>
</header>
<div class="scroll-progress" aria-hidden="true"><span id="progressBar"></span></div>
<div class="grain" aria-hidden="true"></div>
"""

FOOTER = """
<footer class="footer">
  <div class="wrap footer-inner">
    <a class="footer-brand" href="/">
      <img src="/assets/logo-original.png" alt="ECHELON emblem" width="34" height="27" />
      <img class="footer-wordmark" src="/assets/echelon-name.png" alt="ECHELON" width="709" height="111" />
    </a>
    <p class="footer-note">15&ndash;17 March 2027 &middot; Dr. Ambedkar Institute of Technology, Bengaluru</p>
    <nav class="footer-links" aria-label="Footer">
      <a href="/#about">About</a>
      <a href="/#domains">Domains</a>
      <a href="/#timeline">Timeline</a>
      <a href="/#register">Register</a>
    </nav>
  </div>
</footer>
"""


def esc(value):
    return html.escape(value, quote=True)


def page(domain, prev_domain, next_domain, position):
    slug = domain["slug"]
    title = domain["title"]
    alt = " page--alt" if position % 2 == 1 else ""
    focus = "\n".join(
        f'          <li class="focus-item reveal" style="--d:{i * 45}ms">'
        f'<span class="focus-num">{i + 1:02d}</span>{esc(item)}</li>'
        for i, item in enumerate(domain["focus"])
    )
    tech = "\n".join(
        f'          <li class="tech-chip reveal" style="--d:{(i % 8) * 40}ms">{esc(item)}</li>'
        for i, item in enumerate(domain["tech"])
    )
    overview = "\n".join(f'        <p class="dpara reveal">{esc(p)}</p>' for p in domain["overview"])
    vision = "\n".join(f'        <p class="vision-text">{esc(p)}</p>' for p in domain["vision"])
    note = (
        f'\n        <div class="dnote reveal"><span>Note</span><p>{esc(domain["note"])}</p></div>'
        if domain.get("note")
        else ""
    )
    specs = [
        ("Domain", title),
        ("Format", "36-hour offline build"),
        ("Team size", "2&ndash;4 members"),
        ("Focus areas", f"{len(domain['focus']):02d}"),
        ("Toolkit entries", f"{len(domain['tech']):02d}"),
    ]
    spec_rows = "\n".join(f'          <li><span>{k}</span><b>{v}</b></li>' for k, v in specs)

    def sibling(d):
        return f"""
      <a class="dnav-card" href="/domains/{d['slug']}">
        <span class="dnav-dir">{'Previous domain' if d is prev_domain else 'Next domain'}</span>
        <span class="dnav-name">{esc(d['title'])}</span>
        <span class="dnav-arrow" aria-hidden="true">{'&larr;' if d is prev_domain else '&rarr;'}</span>
      </a>"""

    return f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>{esc(title)} &mdash; ECHELON'27 Domains</title>
<meta name="description" content="{esc(domain['tagline'])}" />
<link rel="icon" href="/assets/logo-original.png" type="image/png" />
<link rel="preconnect" href="https://fonts.googleapis.com" />
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
<link href="https://fonts.googleapis.com/css2?family=Orbitron:wght@400..900&family=Rajdhani:wght@300;400;500;600;700&family=Chakra+Petch:wght@400;600;700&display=swap" rel="stylesheet" />
<link rel="stylesheet" href="/styles.css" />
<link rel="stylesheet" href="/domain.css" />
</head>
<body class="page--domain{alt}" data-page="domain">
{NAV}
<main>

  <header class="dhero">
    <img class="dhero-img" src="/{domain['image']}" alt="{esc(title)} visual environment" fetchpriority="high" data-parallax="0.2" />
    <div class="dhero-scrim" aria-hidden="true"></div>
    <div class="dhero-gridlines" aria-hidden="true"></div>
    <div class="wrap dhero-inner">
      <nav class="crumbs reveal" aria-label="Breadcrumb">
        <a href="/#domains">&larr; All domains</a><span aria-hidden="true">/</span><span>{domain['index']}</span>
      </nav>
      <p class="kicker reveal"><span>DOMAIN {domain['index']}</span> Hardware track</p>
      <div class="dhero-title-row">
        <span class="dhero-icon reveal" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.3">{ICONS[slug]}</svg>
        </span>
        <h1 class="dhero-title reveal">{esc(title)}</h1>
      </div>
      <p class="dhero-sub reveal">{esc(domain['tagline'])}</p>
      <div class="dhero-actions reveal">
        <a class="btn btn-primary" href="/?track={slug}#register">Register in this domain</a>
        <a class="btn btn-ghost" href="/#domains">Back to all domains</a>
      </div>
      <dl class="dhero-stats reveal">
        <div><dt>Focus areas</dt><dd>{len(domain['focus']):02d}</dd></div>
        <div><dt>Technologies</dt><dd>{len(domain['tech']):02d}</dd></div>
        <div><dt>Build window</dt><dd>36<span>h</span></dd></div>
      </dl>
    </div>
  </header>

  <section class="dsec">
    <div class="wrap dsplit">
      <div class="dsplit-main">
        <p class="kicker reveal"><span>01</span> Overview</p>
        <h2 class="dtitle reveal">What this domain is <span class="hl">about</span></h2>
{overview}
      </div>
      <aside class="dpanel reveal" aria-label="Domain at a glance">
        <p class="dpanel-title">At a glance</p>
        <ul class="dpanel-list">
{spec_rows}
        </ul>
        <a class="dpanel-cta" href="/?track={slug}#register">Enter this track <span aria-hidden="true">&rarr;</span></a>
      </aside>
    </div>
  </section>

  <section class="dsec dsec--tint">
    <div class="wrap">
      <header class="dhead">
        <p class="kicker reveal"><span>02</span> Focus areas</p>
        <h2 class="dtitle reveal">Where to aim your <span class="hl">build</span></h2>
        <p class="dhead-sub reveal">Problems and systems this domain is judged on.</p>
      </header>
      <ul class="focus-grid" data-stagger>
{focus}
      </ul>
    </div>
  </section>

  <section class="dsec">
    <div class="wrap">
      <header class="dhead">
        <p class="kicker reveal"><span>03</span> Recommended technologies</p>
        <h2 class="dtitle reveal">The toolkit you&rsquo;ll <span class="hl">touch</span></h2>
        <p class="dhead-sub reveal">Suggested stack &mdash; bring your own if it builds the same thing.</p>
      </header>
      <ul class="tech-grid" data-stagger>
{tech}
      </ul>
    </div>
  </section>

  <section class="dsec dsec--vision">
    <div class="wrap">
      <div class="vision reveal">
        <p class="kicker"><span>04</span> Vision</p>
{vision}
      </div>
{note}
    </div>
  </section>

  <section class="dcta">
    <div class="wrap dcta-inner reveal">
      <p class="kicker"><span>05</span> {esc(title)}</p>
      <h2>{esc(domain['cta']['title'])}</h2>
      <p class="dcta-text">{esc(domain['cta']['text'])}</p>
      <div class="dcta-actions">
        <a class="btn btn-primary btn-lg" href="/?track={slug}#register">Register in this domain</a>
        <a class="btn btn-ghost btn-lg" href="/#domains">See other domains</a>
      </div>
    </div>
  </section>

  <nav class="dnav wrap" aria-label="Domain navigation">{sibling(prev_domain)}{sibling(next_domain)}
  </nav>

</main>
{FOOTER}
<script src="/main.js"></script>
</body>
</html>
"""


def main():
    slugs = [d["slug"] for d in DATA]
    for i, domain in enumerate(DATA):
        prev_domain = DATA[(i - 1) % len(DATA)]
        next_domain = DATA[(i + 1) % len(DATA)]
        path = OUT / f"{domain['slug']}.html"
        path.write_text(page(domain, prev_domain, next_domain, i), encoding="utf-8")
        print("built", path.relative_to(ROOT))
    print(f"{len(DATA)} domain pages written ({', '.join(slugs)})")


if __name__ == "__main__":
    main()
