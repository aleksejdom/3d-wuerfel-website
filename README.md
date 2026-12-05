# 3D-Würfel-Website

Astro (SSR) + Three.js + Rapier-Physik + GSAP. Inhalte kommen aus WordPress (Plugin `wordpress/ad3d-content`), mit `src/data/content.json` als Fallback.

## Entwickeln

```bash
npm install
npm run dev            # http://localhost:4321
```

Umgebungsvariablen (optional):

- `WP_URL` – Adresse der WordPress-Instanz, z. B. `https://cms-3d.ad-d.info`. Ohne sie nutzt die Seite `src/data/content.json`.
- `WP_FORM_KEY` – gleicher Wert wie „Formular-Schlüssel“ im Plugin (optional).

## Aufbau

- `/` – Würfelszene. Desktop: Würfel greifen und ins Bodenloch werfen, Pyramide bauen schaltet einen Ball frei. Mobil: Würfel antippen, zurückziehen und ins Wandloch schießen.
- `/[branche]` und `/[branche]/[leistung]` – Branchenseite mit 8 Abschnitten, Würfel-Navigation und Anfrage-Formular.
- `/api/anfrage` – leitet das Formular an WordPress weiter.

## WordPress-Plugin

`npm run plugin:zip` erzeugt `ad3d-content.zip`. In WordPress unter Plugins → Installieren → Plugin hochladen. Beim Aktivieren werden alle Branchen und Texte aus `content.json` angelegt.

Gepflegt wird unter **Branchen** (je Branche Farben, Material, Texte, Bilder, Video, AR-Modell) und **Branchen → Website & Leistungen** (Startseite, die 8 Würfel, Formular).

## Deployment (Coolify)

Dockerfile im Repo, Port 4321, Umgebungsvariable `WP_URL` setzen.
