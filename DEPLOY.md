# Déploiement GestionRH (PythonAnywhere + Vercel)

Ce guide explique comment déployer le backend Python/FastAPI sur **PythonAnywhere** et le frontend React/Vite sur **Vercel**.

---

## 1. Déployer le Backend sur PythonAnywhere

### A. Envoyer les fichiers
1. Créez un compte sur [PythonAnywhere](https://www.pythonanywhere.com/).
2. Ouvrez une console **Bash** et clonez ou importez le dossier `backend/` dans `/home/<USERNAME>/GestionRH/backend` (remplacez `<USERNAME>` par votre nom d'utilisateur PythonAnywhere).

### B. Créer l'environnement virtuel et installer les dépendances
Dans la console Bash de PythonAnywhere :
```bash
cd ~/GestionRH/backend
python3.12 -m venv .venv
source .venv/bin/activate
pip install --upgrade pip
pip install -r requirements.txt
```
*(Si votre compte PythonAnywhere utilise Python 3.10 ou 3.11, remplacez `python3.12` par `python3.10` / `python3.11`.)*

### C. Configurer les variables d'environnement (`.env`)
Créez `/home/<USERNAME>/GestionRH/backend/.env` :
```env
# Option 1 : PostgreSQL (compte PythonAnywhere payant / add-on PostgreSQL ou base externe autorisée)
DATABASE_URL=postgresql+psycopg2://USER:PASSWORD@HOST:5432/gestion_rh

# Option 2 : SQLite (idéal pour tester sur un compte PythonAnywhere gratuit, sans restriction réseau)
# DATABASE_URL=sqlite:////home/<USERNAME>/GestionRH/backend/gestion_rh.db

CORS_ORIGINS=https://VOTRE_APP.vercel.app
CORS_ORIGIN_REGEX=^https://.*\.vercel\.app$
JWT_SECRET=remplacez-par-une-cle-secrete-longue-et-aleatoire
ACCESS_TOKEN_EXPIRE_MINUTES=720
```

> **Note importante sur PostgreSQL et PythonAnywhere gratuit :**
> Le plan gratuit de PythonAnywhere n'inclut pas PostgreSQL et bloque les connexions réseau sortantes vers des bases externes (Supabase, Neon, etc.). Sur un compte gratuit, utilisez `sqlite:////home/<USERNAME>/GestionRH/backend/gestion_rh.db`, ou activez l'add-on PostgreSQL / un plan payant pour PostgreSQL.

### D. Configurer l'application Web (WSGI)
1. Allez dans l'onglet **Web** -> **Add a new web app** -> **Manual configuration** -> choisissez la même version de Python que votre `.venv`.
2. Dans **Virtualenv**, indiquez :
   ```
   /home/<USERNAME>/GestionRH/backend/.venv
   ```
3. Dans **Source code**, indiquez :
   ```
   /home/<USERNAME>/GestionRH/backend
   ```
4. Cliquez sur le lien du fichier **WSGI configuration file** (ex: `/var/www/<USERNAME>_pythonanywhere_com_wsgi.py`) et remplacez tout son contenu par :
   ```python
   import sys
   from pathlib import Path

   project_home = Path("/home/<USERNAME>/GestionRH/backend")
   if str(project_home) not in sys.path:
       sys.path.insert(0, str(project_home))

   from wsgi import application  # noqa: E402, F401
   ```
5. Cliquez sur **Reload `<USERNAME>.pythonanywhere.com`**.
6. Testez dans votre navigateur : `https://<USERNAME>.pythonanywhere.com/api/health` → doit renvoyer `{"status":"ok","database":"connected"}`.

---

## 2. Déployer le Frontend React sur Vercel

1. Poussez ce dépôt sur GitHub (ou importez-le dans [Vercel](https://vercel.com)).
2. Dans Vercel -> **Add New Project** :
   - **Root Directory** : `gestion-rh`
   - **Framework Preset** : `Vite`
   - **Build Command** : `npm run build`
   - **Output Directory** : `dist`
3. Dans **Environment Variables**, ajoutez :
   - Name : `VITE_API_URL`
   - Value : `https://<USERNAME>.pythonanywhere.com` *(sans slash final)*
4. Cliquez sur **Deploy**.

### Connexion initiale
- Identifiant : `admin`
- Mot de passe : `admin123`
- Après connexion, ouvrez le menu compte en haut à droite → **Changer le mot de passe** pour sécuriser le compte administrateur.
