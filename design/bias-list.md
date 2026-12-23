# cobrocontarjeta.com.ar — design bias list

| Default | Chosen on purpose? | If banned, enforced by |
| --- | --- | --- |
| Warm off-white background (`#fffdf8`) | **Yes** on the 8 secondary pages (#88 decision). The home page is white with a green hero band and a cool grey sources strip (#185 decision) | `scripts/home-hero.test.js` checks the home tokens |
| All-caps tracked labels ("MENOR COSTO", "PUBLICIDAD") | No | grep `text-transform: uppercase` in `input.css` = 0 |
| Meta strings joined with middle dots | No in result rows (removed). Yes in the card foot and footer ("Verificado el … · Fuente oficial"), which separate two items | review checklist |
| Status dot or badge ("LIVE STATUS") | No | review checklist, OG included |
| One radius everywhere, soft grey shadow on every card | No: 3 radii by size, a shadow only on the calculator card | token grep: `border-radius` values must be `var(--radius-*)` (the wordmark 3px is the one exception) |
| Fade-and-slide on sections | No: one opacity cue on the results only | grep `translateY` in `app.js` and `input.css` = 0 |