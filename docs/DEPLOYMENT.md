# CampusSync — Deployment & Operations Guide

## 1. Hosting Architecture
CampusSync runs as a combined Node.js (`>=22.13.0`) + MySQL `8.0+` service behind Nginx over HTTPS. GitHub Pages serves static files only and cannot run the Express API or MySQL.

---

## 2. Native Ubuntu 22.04 / 24.04 Deployment (Node.js + MySQL + Nginx + HTTPS + PM2/systemd)

### Step 1: Install Runtime & Database
```bash
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt-get update && sudo apt-get install -y nodejs mysql-server nginx certbot python3-certbot-nginx
```

### Step 2: Provision Dedicated MySQL Schema & Least-Privilege User
```sql
CREATE DATABASE campussync CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER 'campussync'@'localhost' IDENTIFIED BY 'STRONG_UNIQUE_PASSWORD';
GRANT SELECT, INSERT, UPDATE, DELETE, CREATE, ALTER, INDEX, REFERENCES ON campussync.* TO 'campussync'@'localhost';
FLUSH PRIVILEGES;
```

### Step 3: Deploy Application & Build
```bash
sudo mkdir -p /opt/campussync && sudo chown "$USER:$USER" /opt/campussync
git clone https://github.com/sanjivkumar09/CampusSync.git /opt/campussync
cd /opt/campussync
npm ci
npm run db:generate
npm run build
```

### Step 4: Configure `.env` (Production Security)
```env
NODE_ENV="production"
HOST="127.0.0.1"
PORT="4000"
SERVE_STATIC_WEB="true"
TRUST_PROXY="loopback"
CORS_ORIGIN="https://erp.university.example"
DATABASE_URL="mysql://campussync:ENCODED_PASSWORD@localhost:3306/campussync"
SESSION_SECRET="<64-char-openssl-rand-hex-output>"
SESSION_TTL_HOURS="8"
COOKIE_SECURE="1"
LOCAL_BOOTSTRAP_ADMIN_ENABLED="false"
```

Production startup checks reject:
- Unsafe/placeholder `SESSION_SECRET`
- Wildcard `*` or empty `CORS_ORIGIN`
- `COOKIE_SECURE="0"`
- `LOCAL_BOOTSTRAP_ADMIN_ENABLED="true"` or weak `BOOTSTRAP_ADMIN_PASSWORD`
- Starting production while the bootstrapped `admin` account still has `mustChangePassword=true`

Apply migrations, initialize system roles/permissions/defaults, and bootstrap the single initial administrator (strong password required in production):
```bash
npm run db:migrate:deploy
npm run db:init
BOOTSTRAP_ADMIN_USERNAME="admin" BOOTSTRAP_ADMIN_EMAIL="admin@university.example" BOOTSTRAP_ADMIN_NAME="Administrator" BOOTSTRAP_ADMIN_PASSWORD="UNIQUE_14_PLUS_CHAR_PASSWORD" npm run db:bootstrap-admin
```

### Step 5: Persistent Process Manager (`systemd` or `PM2`)
- **Option A (`systemd`):**
  ```bash
  sudo cp deploy/campussync.service /etc/systemd/system/campussync.service
  sudo systemctl daemon-reload && sudo systemctl enable --now campussync
  ```
- **Option B (`PM2`):**
  ```bash
  sudo npm install -g pm2
  pm2 start deploy/ecosystem.config.cjs
  pm2 save && pm2 startup
  ```

### Step 6: Nginx Reverse Proxy & Let's Encrypt HTTPS
```bash
sudo cp deploy/nginx.conf.example /etc/nginx/sites-available/campussync
sudo ln -s /etc/nginx/sites-available/campussync /etc/nginx/sites-enabled/campussync
sudo certbot --nginx -d erp.university.example
sudo nginx -t && sudo systemctl reload nginx
```
Keep port `4000` bound to `127.0.0.1` and closed in `ufw` (`sudo ufw allow 'Nginx Full'`). Verify health at `https://erp.university.example/api/v1/health`.

---

## 3. MySQL Backup & Verification
```bash
mysqldump -h localhost -u campussync -p --single-transaction --routines campussync > campussync_backup.sql
mysql -h localhost -u campussync -p campussync_verify < campussync_backup.sql
```
