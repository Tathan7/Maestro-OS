# MAESTRO OS

Plateforme modulaire 3D / Éditoriale pour la gestion de projets complexes, la comptabilité & paie (`COMPTA OS`), l'espace de révision étudiant (7 modules adaptatifs) et le Copilote IA caméléon multilingue (`FR` / `EN` / `中文`).

## Lancement local (Mac / Linux / Windows)

Ouvrez le Terminal dans ce dossier et exécutez simplement ces deux commandes :

```bash
npm install
npm run dev
```

*(Ou avec Bun : `bun install && bun run dev`)*

L'application démarre sur **http://localhost:3000** (avec le backend Express + Vite intégrés).

### Configuration optionnelle de l'IA Gemini
Créez un fichier `.env` à la racine (voir `.env.example`) pour activer les appels Gemini en streaming :

```env
GEMINI_API_KEY=votre_cle_api_gemini
```

En l'absence de clé API, MAESTRO OS bascule automatiquement sur son moteur local autonome (`math.js`, Wikipedia en direct, analyse sémantique hors-ligne et audit documentaire).
