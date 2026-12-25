# RewrZ 生产部署手册

本文档面向首次上线生产环境的站点维护者，只保留当前有效流程。

## 1. 适用范围

- 推荐环境：Linux + `systemd` + Nginx + HTTPS
- 默认数据库：SQLite
- 默认媒体目录：`media_uploads/`
- 默认原则：单实例运行，同一份 SQLite 不允许多实例并发写入

## 2. 上线前准备

服务器至少准备：

```bash
sudo apt update
sudo apt install -y python3 python3-venv python3-pip nginx certbot python3-certbot-nginx git
```

RewrZ 需要 Python 3.12+。Ubuntu 24.04 的 `python3` 默认即 3.12；
Ubuntu 22.04 需先安装 3.12（发行版提供的 `python3.12` 包或 deadsnakes PPA），
再用 `python3.12 -m venv .venv` 创建虚拟环境。低版本解释器会被安装向导与
`update.sh` 直接拦截。

建议同时确认：
- 域名已解析到目标服务器
- 计划使用的运行用户已确定（例如 `www-data`）
- 站点目录使用本地磁盘，不放网络盘

### 关于本文中的示例路径

本文统一使用 `/srv/rewrz` 作为部署目录示例。
实际部署时请**全局替换**为你自己的目录（放在 `/srv`、`/opt` 或用户主目录下均可），
至少包括：systemd 的 `WorkingDirectory` 与 `ExecStart`、Nginx 的 `alias`、
以及所有 `cd` 目标路径。下文不再逐处重复提示。

## 3. 拉取代码与安装依赖

如果你不想在生产机直接执行 `git clone`，也可以先在本地生成干净发布包，再上传到服务器解压：

- 发布包生成手册：[`RELEASE.md`](RELEASE.md)

默认方式仍建议使用 Git 仓库拉取：

```bash
sudo mkdir -p /srv
cd /srv
sudo git clone https://github.com/RewrZ/RewrZ.git rewrz
sudo chown -R $USER:$USER /srv/rewrz
cd /srv/rewrz

python3.12 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
```

说明：
- 仓库已提交编译后的 CSS 产物，纯部署通常不需要安装 Node
- 只有你准备修改前端样式时，才需要额外执行 `npm install` 与 `npm run build:css`

## 4. 首次安装

首次安装的关键原则：
- 不要先手工创建 `.env`
- 让安装向导生成 `.env`
- 安装完成后，再补生产安全配置

先直接启动一次应用，供安装向导使用：

```bash
cd /srv/rewrz
source .venv/bin/activate
uvicorn rewrz.main:app --host 127.0.0.1 --port 8000
```

然后访问：

- `http://你的域名/installer`
- 或 `http://服务器IP/installer`

按向导完成以下步骤：
1. 环境检查
2. 数据库初始化
3. 管理员创建
4. 站点配置
5. 后台路径配置
6. 初始内容设置（默认分类、标签、内容类型与示例文章，可跳过）
7. 完成安装

安装完成后会生成 `.env`，其中至少包含：
- `DATABASE_URL`
- `SECRET_KEY`
- `ADMIN_PATH`
- `MEDIA_UPLOAD_DIR`
- `SITE_TIMEZONE`（站点展示时区，默认 `Asia/Shanghai`；数据库统一存 UTC）

## 5. 安装完成后的立即处理

停止刚才的临时前台进程后，先补两件事：

### 5.1 数据库迁移：新装站点不需要执行

安装向导在建库时已经把新库标记为 Alembic 最新版本（`alembic stamp head`），
因此全新安装的站点不需要手工迁移。只有升级已有站点时才需要，`update.sh` 会
自动执行，详见 [`UPDATE.md`](UPDATE.md)。

如果要确认当前版本状态，可执行：

```bash
cd /srv/rewrz
source .venv/bin/activate
alembic current
```

说明：迁移目标库来自 `.env` 的 `DATABASE_URL`，`alembic.ini` 里的
`sqlalchemy.url` 只是兜底值，不需要手工修改。

### 5.2 补生产环境配置

编辑 `/srv/rewrz/.env`。

Cookie 安全标志无需任何配置：`Secure` 按每个请求的实际协议自动判定
（识别 `X-Forwarded-Proto` 与请求 scheme），HTTP、HTTPS 与后续新增反向代理
都不需要修改配置或重启服务。

唯一例外：反向代理**不**传递 `X-Forwarded-Proto`、或你希望强制所有 Cookie
携带 `Secure` 时，才手动设置：

```env
COOKIE_SECURE=true
```

注意：HTTP 直连场景下设置 `COOKIE_SECURE=true` 会导致登录后立即掉线。

如需邮件能力，再补：

```env
SMTP_HOST=smtp.example.com
SMTP_PORT=587
SMTP_USERNAME=your-user
SMTP_PASSWORD=your-password
SMTP_FROM=notify@example.com
```

不要使用 `echo >> .env` 直接追加，重复键会导致配置歧义（后写的值覆盖前面的）。
请先把整行删除再写入，保证每个键只出现一次、可重复执行。

建议同时核对：
- `ADMIN_PATH` 是否为安装向导生成的隐藏后台路径
- `DATABASE_URL` 是否指向你真正要使用的生产库
- `MEDIA_UPLOAD_DIR` 是否与实际媒体目录一致
- `SITE_TIMEZONE` 是否为站点所在时区（IANA 名称，例如 `Asia/Shanghai`、`Asia/Tokyo`、`America/Toronto`）

数据库连接池与 SQLite 并发参数均有安全默认值，不配置也可直接运行。
SQLite 站点默认 16 + 8 个溢出连接，PostgreSQL 等网络数据库默认 10 + 20。
连接池上限需要与 uvicorn 的 `--limit-concurrency` 配合：并发上限应小于池总量，
给浏览量、统计刷写等后台线程留出余量。池等待默认 3 秒快速失败，不再长时间阻塞请求：

```env
# 每个 worker 进程独立的连接池；SQLite 默认 16+8
DB_POOL_SIZE=16
DB_MAX_OVERFLOW=8
DB_POOL_TIMEOUT=3
# 以下两项仅对网络数据库生效；本地 SQLite 默认关闭预检查与连接回收
DB_POOL_RECYCLE=1800
DB_POOL_PRE_PING=true
# SQLite 默认启用 WAL，写锁等待上限 5 秒；长时间等待会把连接池拖死
SQLITE_BUSY_TIMEOUT_MS=5000
SQLITE_JOURNAL_MODE=WAL
# 每连接页缓存上限（KiB），默认 2MB；SQLite 按需分配，24 个连接最坏约 48MB
# 正文库较大或内存 1GB 以上可调到 8192；512MB 小机保持默认
SQLITE_CACHE_SIZE_KIB=2048
# WAL 下 synchronous=NORMAL 可减少每次提交的 fsync，提升写吞吐；
# 断电时可能丢失最后少量事务，博客场景可接受
SQLITE_SYNCHRONOUS=NORMAL
# 诊断阈值：慢 SQL 与连接持有过久的告警线（毫秒）
SLOW_SQL_LOG_MS=500
DB_HOLD_WARN_MS=3000
```

注意：多 worker 时连接池上限按进程分别计算，生产库为 PostgreSQL 时
总连接数约为 `workers * (DB_POOL_SIZE + DB_MAX_OVERFLOW)`，请确保不超过
数据库实例的连接上限。SQLite 站点不要为了追求并发盲目调大 worker 数；
突发大并发应优先靠页面与图片缓存卸载到边缘，而不是继续堆 worker。

如果服务器内存特别紧张（低于 512MB），可显式写成 `DB_POOL_SIZE=8`、
`DB_MAX_OVERFLOW=8`；512MB 及以上保持默认 16+8 即可。

首页、分类归档与标签归档由两层缓存承载：

- 进程内缓存：保存渲染后的整页 HTML，默认保留 20 秒，匿名 GET 命中后不再查询
  数据库与渲染模板；新建、编辑、删除文章会立即清空缓存。总预算按实际对象字节
  控制为 8MB，同时最多 128 个条目，过期条目会被主动清理。
- 边缘缓存：匿名列表页响应带 `Cache-Control: public, max-age=0, s-maxage=20`，
  且不创建会话，因此没有 `Set-Cookie` 与 `Vary: Cookie`，Cloudflare 等 CDN
  可以直接缓存整页 HTML。浏览器侧始终为 `max-age=0`，不会拿到过期的页面。
  已登录用户、HTMX 分页片段与错误页的响应为 `private, no-store`，即使 CDN
  启用了 Cache Everything 也不会误缓存。带游客主题 Cookie 的请求同样返回
  `private, no-store`：CDN 缓存键只有 URL，无法区分主题，缓存后会串主题。

匿名列表页不含评论等受保护表单，游客主题偏好由浏览器本地 Cookie 维护，所以不写
CSRF 会话。多 worker 部署时各进程缓存互相独立，发布后的最长可见延迟仍为 20 秒。

文章详情与独立页面另有整页缓存，命中后跳过设置、文章、评论查询与模板渲染：

- 仅缓存匿名 GET 的完整页面；带查询串、HTMX 片段、登录态、访客互动令牌、
  评论解锁或密码访问 Cookie 的请求一律跳过。
- 页面含访客专属 CSRF 令牌，响应固定为 `Cache-Control: private, no-store`，
  CDN 与浏览器都不会共享缓存；缓存内部用占位符替换令牌，命中时换成当前访客的令牌。
- 命中缓存仍会累加文章浏览量：只写进程内存，由后台线程每 15 秒批量落库一次。
- 新建、编辑、删除文章会立即失效详情缓存；其余内容变化（评论、分类改名等）
  最长 20 秒后生效。详情页整页缓存同样按实际对象字节限制为 8MB、最多 128 个条目，
  并按 TTL 主动清理过期条目。

### 5.3 SQLite 的并发边界

SQLite 适合单实例博客，不适合作为横向扩容的共享数据库：

- 同一份 SQLite 文件只允许一个应用实例写入。不要在多台机器、多个容器或多个
  worker 之间共享同一数据库文件，也不要把数据库放到 NFS、SMB 等网络盘上。
- WAL 模式下读可以并发，写仍然串行；写事务会排队，`SQLITE_BUSY_TIMEOUT_MS`
  只是等待上限，不会提升写入吞吐。
- 高频计数（文章浏览量、访问统计等）只写进程内存，由后台线程每 15 秒批量落库；
  请求路径不做逐次提交，避免单写者被大量小事务占满。
- 浏览量落库、访问统计刷写、公开统计快照共用同一把进程内写闸门，写入串行执行；
  请求内不再提交统计快照，拿不到闸门时跳过本轮落库，内存值仍然有效。
- 订阅源（`/feed`、`/rss`、`/atom.xml` 及各分类/标签/格式订阅）缓存最终 XML 60 秒，
  随列表缓存版本失效；单次最多输出 100 篇，后台配置更大的条数会在读取端收口。
- 每个 worker 进程都会独立创建连接池、整页缓存和封面预取线程。SQLite 站点
  增加 worker 只会放大内存占用与写锁竞争，不能提升写入能力。
- 需要多 worker、多实例读写或持续高并发写入时，先迁移到 PostgreSQL，见 5.4。

### 5.4 迁移到 PostgreSQL

适用场景：需要多 worker、多实例读写同一数据库，或写入量已经明显受 SQLite
单写者限制。

这是第 4 节安装向导流程的唯一例外：安装向导只支持 SQLite，PostgreSQL 站点
需要手工准备数据库和 `.env`，不能再走 `/installer`。

#### 1. 安装驱动

`requirements.txt` 不包含 PostgreSQL 驱动，需要在虚拟环境中单独安装：

```bash
cd /srv/rewrz
source .venv/bin/activate
pip install "psycopg[binary]"
```

#### 2. 创建数据库与账号

```bash
sudo -u postgres psql
```

```sql
CREATE ROLE rewrz LOGIN PASSWORD '替换为强密码';
CREATE DATABASE rewrz OWNER rewrz ENCODING 'UTF8';
-- PostgreSQL 15 及以上还需要授权 public schema
\c rewrz
GRANT ALL ON SCHEMA public TO rewrz;
\q
```

#### 3. 写入 `.env`

先备份现有 `.env`，再按下面的键完整写入，保证每个键只出现一次：

```env
DATABASE_URL=postgresql+psycopg://rewrz:密码@127.0.0.1:5432/rewrz
SECRET_KEY=...
ADMIN_PATH=...
MEDIA_UPLOAD_DIR=media_uploads
SITE_URL=https://example.com
ALLOWED_HOSTS=example.com,127.0.0.1
SITE_TIMEZONE=Asia/Shanghai
DB_POOL_SIZE=10
DB_MAX_OVERFLOW=20
DB_POOL_TIMEOUT=3
DB_POOL_RECYCLE=1800
DB_POOL_PRE_PING=true
```

- 密码包含 `@`、`/`、`:` 等字符时必须做 URL 编码。
- `DATABASE_URL` 必须带 `+psycopg`，否则 SQLAlchemy 会去寻找未安装的 `psycopg2`。
- SQLite 专属参数（`SQLITE_*`）在 PostgreSQL 下不生效，可以直接删除。
- `SECRET_KEY` 可用 `openssl rand -hex 32` 重新生成；更换后所有旧登录会话失效。
- `SECRET_KEY` 未配置或仍是示例值时，每个进程会各自生成随机密钥：多 worker 部署下
  登录态与媒体变体签名互不通用，表现为部分图片 403。多 worker 必须配置固定的
  `SECRET_KEY`，单 worker 也建议固定，避免重启后已缓存页面里的变体链接失效。

#### 4. 首次启动建表

```bash
sudo systemctl restart rewrz
sudo journalctl -u rewrz -n 50 --no-pager
```

空库首次启动时，应用会通过 `create_all_tables()` 创建当前模型对应的表。
不要对空库执行 `alembic upgrade head`：迁移脚本只用于已有库的数据变更。

#### 5. 创建管理员并导入数据

完整备份包不包含用户表，新库需要先创建管理员，再导入内容：

```bash
cd /srv/rewrz
source .venv/bin/activate
python - <<'PY'
import getpass
from rewrz.core.database import db_manager
from rewrz.crud import user as crud_user

session = db_manager.get_session()
if session is None:
    raise SystemExit("数据库未初始化，请先确认 .env 中的 DATABASE_URL 并成功启动一次服务")
try:
    username = input("管理员用户名: ").strip()
    email = input("管理员邮箱: ").strip()
    password = getpass.getpass("管理员密码: ")
    crud_user.create_admin_user(session, username=username, email=email, password=password)
    print("管理员已创建")
finally:
    session.close()
PY
```

先在旧站（SQLite）后台导出完整备份 ZIP：后台 → 数据管理 → 导出备份包。
备份包包含内容 JSON 与 `media` 文件，不包含管理员账号、SMTP 密码等敏感配置。

然后在新站登录后台导入该 ZIP。导入会写回文章、分类、标签、评论、媒体记录与
站点设置，并恢复媒体文件。

如果媒体目录超过导入接口 100MB 上限，先用 `rsync` 同步 `media_uploads/`，
再在数据管理中只导入 JSON 文件。

#### 6. 迁移后验收

```bash
curl -I https://example.com/
curl -I https://example.com/<你的ADMIN_PATH>/login
```

- 首页、分类/标签归档与分页正常
- 文章详情、评论与隐藏内容解锁正常
- 媒体图片经 `/media/variant/...` 正常返回
- 后台可登录，设置、媒体库与备份导出可用

#### 7. 回滚

迁移前保留旧 SQLite 库、旧 `.env` 与媒体目录。需要回滚时：

```bash
sudo systemctl stop rewrz
cp .env.sqlite.backup .env
# 如需恢复数据，再用 SQLite 备份覆盖 data/rewrz.db
sudo systemctl start rewrz
```

PostgreSQL 运行期间产生的新内容不会自动回到 SQLite，回滚前应先导出备份包。

## 6. 配置 systemd

以下步骤全部需要 `sudo` 权限。`/etc/systemd/system/` 普通用户不可写，
如果无法直接写入，可先写到 `/tmp/rewrz.service`，再用 `sudo cp` 移动过去。

创建 `/etc/systemd/system/rewrz.service`：

```ini
[Unit]
Description=RewrZ Blog Service
After=network.target

[Service]
Type=simple
User=www-data
Group=www-data
WorkingDirectory=/srv/rewrz
Environment=PYTHONUNBUFFERED=1
Environment=MALLOC_ARENA_MAX=2
ExecStart=/srv/rewrz/.venv/bin/uvicorn rewrz.main:app --host 127.0.0.1 --port 8000 --workers 1 --limit-concurrency 20 --timeout-graceful-shutdown 10
Restart=always
RestartSec=3
TimeoutStopSec=30

[Install]
WantedBy=multi-user.target
```

`--timeout-graceful-shutdown 10` 让 Uvicorn 在重启时最多等待 10 秒处理完
存量请求；`TimeoutStopSec=30` 给 systemd 留出应用退出和进程回收时间。
两者需同时保留，避免更新时直接强杀进程。

`MALLOC_ARENA_MAX=2` 限制 glibc 线程内存池数量，避免图片处理等
瞬时峰值过后 RSS 长期停留在高位。

应用自身每 5 秒执行一次空闲期内存维护：先清理列表页 / 详情页 / 订阅源缓存中
已过期的条目，再在没有正在处理的动态请求时调用 `malloc_trim(0)`（仅 Linux +
glibc 生效，其它平台自动跳过），把 glibc 中可回收的空闲页交回内核。过期缓存
清理在所有平台都会执行；即使站点长时间没有新请求，一次性访问留下的过期页面
也不会一直常驻内存。

进程内所有缓存都有确定上限，长期运行后应当收敛而不是持续上涨：

- 列表页 / 详情页整页缓存各 8MB 实际字节预算、最多 128 个条目，默认 TTL 20 秒；
- 订阅源 XML 缓存 2MB 实际字节预算、最多 32 个条目，默认 TTL 60 秒；
- 正文渲染缓存共用 6MB 字节预算，超预算按最久未用淘汰；
- 访问统计、头像负缓存、限流桶等缓冲均带条数或时间上限。

后台「系统信息」页新增「进程内存 / 进程内缓存」两块：前者给本进程 RSS 与
历史峰值，后者给出每个缓存的条目数与预算。排查内存问题时先看这两块：

- RSS 上涨但各缓存条目数不变 ⇒ 属于分配器碎片或文件页缓存，观察峰值即可；
- 某个缓存条目数顶到上限仍持续增长 ⇒ 才是真实的缓存泄漏点。

### 6.1 512MB 小内存服务器

项目以 512MB 内存 VPS 可运行为目标，小内存机器请使用 `--workers 1`。
SQLite 站点也只能单实例写入；需要多 worker 时先按 5.4 迁移到 PostgreSQL，
再按 6.2 控制进程数与连接数，不要直接堆 worker。

在 `[Service]` 段落中额外加入 cgroup 限制，让超限时只重启应用进程，
而不是让内核把整机拖入 OOM：

```ini
MemoryHigh=350M
MemoryMax=450M
```

同时建议至少配置 1GB swap：

```bash
sudo fallocate -l 1G /swapfile
sudo chmod 600 /swapfile
sudo mkswap /swapfile
sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
```

如果站点有较高访问量，或需要同时运行数据库、缓存等其它服务，
建议把内存升到 1GB 以上；1GB 内存也建议保持 `--workers 1`。

然后执行：

```bash
sudo chown -R www-data:www-data /srv/rewrz
sudo systemctl daemon-reload
sudo systemctl enable rewrz
sudo systemctl start rewrz
sudo systemctl status rewrz
```

### 6.2 多 worker 部署（仅 PostgreSQL）

SQLite 站点固定 `--workers 1`。数据库切换为 PostgreSQL 后，才考虑增加 worker：

```ini
ExecStart=/srv/rewrz/.venv/bin/uvicorn rewrz.main:app --host 127.0.0.1 --port 8000 --workers 4 --limit-concurrency 20 --timeout-graceful-shutdown 10
```

内存预算：

- 每个 worker 都是独立 Python 进程，空闲内存约 120–200MB，图片处理峰值更高
- 512MB 机器不要多 worker；1GB 建议最多 2 个；2GB 及以上再考虑 4 个
- 每个 worker 建议预留 250MB 以上，并保留 `MemoryHigh` / `MemoryMax` 与 swap

数据库连接预算：

- 每个 worker 各自持有连接池，总连接数约为
  `workers * (DB_POOL_SIZE + DB_MAX_OVERFLOW)`
- 总连接数建议不超过 PostgreSQL `max_connections` 的 70%，给迁移、备份与运维留余量
- 例如 `max_connections=100`、4 个 worker 时，设置 `DB_POOL_SIZE=10`、
  `DB_MAX_OVERFLOW=5`，总量为 60

多 worker 后仍然按进程隔离的行为：

- 匿名列表页整页缓存各自独立，发布后的最长可见延迟仍为 20 秒
- 封面预取并发上限按进程计算，`N` 个 worker 最坏同时有 `2N` 个预取线程
- 定时任务调度器在每个 worker 中各跑一份，默认任务均为幂等清理；
  不要新增依赖“只执行一次”的重写入定时任务

## 7. 配置 Nginx

### 7.1 先看端口是否被占用

`80` / `443` 常被 Docker、宝塔或已有 Web 服务占用，配置前先确认：

```bash
sudo ss -tlnp | grep -E ':80|:443'
```

如果被占用，二选一：
- 停掉占用进程
- 改用其他端口（例如 `listen 8080;`），并保持与用户实际访问入口一致

### 7.2 创建站点配置

创建 `/etc/nginx/sites-available/rewrz.conf`（需要 `sudo`）：

```nginx
server {
    listen 80;
    server_name example.com;

    client_max_body_size 100m;

    # 静态资源由 Nginx 直出，减轻应用层压力
    location /static/ {
        alias /srv/rewrz/rewrz/static/;
        expires 30d;
        add_header Cache-Control "public, immutable";
    }

    # 动态媒体路由必须优先回源，不能交给静态直出：
    # /media/variant/... 为按需生成的缩略图，/media/avatar/... 为 Gravatar 代理，
    # /media/avatars/... 读取的目录可在后台配置，三者都不在固定上传目录下。
    location ^~ /media/variant/ {
        proxy_pass http://127.0.0.1:8000;
        proxy_http_version 1.1;
        proxy_set_header Host $http_host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    # 变体 URL 形如 /media/variant/<id>/<preset>/<sig>?dpr=&fmt=，签名位于路径段：
    # 按完整路径缓存即可；若边缘缓存键按查询参数裁剪，必须保留 dpr 与 fmt，
    # 否则不同像素密度/输出格式会共用同一份缓存。签名由站点 SECRET_KEY 派生，
    # 轮换 SECRET_KEY 会令已缓存 HTML 中的旧签名链接失效，需同步刷新页面缓存。

    location ^~ /media/avatar/ {
        proxy_pass http://127.0.0.1:8000;
        proxy_http_version 1.1;
        proxy_set_header Host $http_host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    location ^~ /media/avatars/ {
        proxy_pass http://127.0.0.1:8000;
        proxy_http_version 1.1;
        proxy_set_header Host $http_host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    # 其余 /media/... 均为上传目录下的静态文件，由 Nginx 直出。
    # alias 必须指向 .env 中 MEDIA_UPLOAD_DIR 的绝对路径；文件不存在时 Nginx
    # 直接返回 404，与应用行为一致，不会额外占用应用连接。
    location ^~ /media/ {
        alias /srv/rewrz/media_uploads/;
        expires 30d;
        access_log off;
    }

    location / {
        proxy_pass http://127.0.0.1:8000;
        proxy_http_version 1.1;
        # 传原始 Host（含端口），避免应用按错误的入口生成站内地址
        proxy_set_header Host $http_host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}

# 未知 Host 兜底：避免任意 Host 落到 RewrZ 站点，污染密码重置链接与日志
server {
    listen 80 default_server;
    listen 443 ssl default_server;
    server_name _;

    # certbot 执行后把这里替换为实际证书路径
    ssl_certificate /etc/letsencrypt/live/example.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/example.com/privkey.pem;

    return 444;
}
```

说明：
- `alias` 路径中的 `/srv/rewrz` 要替换成你的实际部署目录
- `/media/` 直出的 `alias` 必须指向 `.env` 中 `MEDIA_UPLOAD_DIR` 的绝对路径；
  该目录为空或路径写错时，图片会全部 404
- `/media/variant/`、`/media/avatar/`、`/media/avatars/` 三个前缀必须保留回源，
  它们分别对应按需缩略图、Gravatar 代理与可配置的头像目录；把整个 `/media/`
  全部静态直出会让缩略图与头像 404
- 文中出现的 `$http_host` 是 Nginx 变量，不是 shell 变量，不要转义
- 首次配置时如果证书尚未签发，可先只保留 `listen 80 default_server;`，执行完第 8 节的 certbot 后再补 `443 ssl default_server` 两行
- 建议在 `.env` 中同时配置 `ALLOWED_HOSTS=example.com,127.0.0.1`，应用层会拒绝不匹配的 Host 头；
  其中 `127.0.0.1` 用于保留 `update.sh` 的本机健康检查

### 7.3 Cloudflare 回源场景

如果站点经 Cloudflare 代理（橙云）回源，源站看到的直连地址是 Cloudflare 节点。
完整方案（UFW 仅放行 Cloudflare 官方网段、每 15 分钟自动同步、Nginx 还原真实 IP）
见 [`CLOUDFLARE_ORIGIN.md`](CLOUDFLARE_ORIGIN.md)。

只做 Nginx 侧时，至少满足三点：

- `set_real_ip_from` 覆盖 Cloudflare 官方全部网段并定期同步，不要长期手写固定几段
- `real_ip_header CF-Connecting-IP;`
- 站点配置中 `X-Forwarded-For` 改为 `$remote_addr`（覆盖而不是追加），
  避免客户端伪造链进入应用审计

`.env` 中的 `TRUSTED_PROXIES` 保持默认 `127.0.0.1,::1`：Nginx 已完成真实 IP 还原，
应用只信任本机 Nginx，不要把 Cloudflare 网段加进去。

应用已为匿名列表页输出 `Cache-Control: public, max-age=0, s-maxage=20`。
要让 Cloudflare 真正缓存整页 HTML，还需在控制台添加一条 Cache Rule：

- 匹配路径：`/`、`/archives/by-category/*`、`/archives/by-tag/*`
- 当 Cookie 包含 `access_token` 或 `rewrz_theme` 时执行 `Bypass cache`
  （登录态与游客主题变体不能共用同一份缓存）
- 其余请求执行 `Cache Everything`，边缘 TTL 以源站 `s-maxage` 为准

没有这条规则时，Cloudflare 默认只缓存带静态扩展名的资源，HTML 仍每次回源：
功能正常，但拿不到边缘缓存收益。

### 7.4 访问统计与 CDN / 反向代理

后台“访问统计”采用双口径：

- 回源请求：只统计到达源站的动态请求，用于数据库容量、爬虫、可疑来源与状态码判断
- 页面浏览上报：公开页通过 `navigator.sendBeacon` 向 `POST /api/v1/traffic/pageview` 上报，
  用于补全 CDN / 反向代理命中缓存、未回源的浏览；有效访问取两者较大值

要让统计完整，需保证：

- `POST /api/v1/traffic/pageview` 能正常回源，不被 WAF、防火墙或“缓存全部”规则拦截；
  该端点固定返回 `204` + `Cache-Control: no-store`，本身不会被缓存
- 若 CDN 上配置了自定义 Cache Rule / Page Rule，请对 `/api/*` 选择 `Bypass cache`，
  不要把 API 请求纳入整页缓存或改写规则
- 真实 IP 决定 UV 去重与上报限流（单 IP 每分钟最多 120 条）；真实 IP 丢失会导致 UV 偏低，
  多用户被合并到同一边缘 IP 而提前触发限流
- 应用层最外层 UA / 扫描路径拦截写入独立的「安全拦截」维度，不计入回源请求数与状态码分布；
  Nginx 规则拦截、静态直出与 CDN 边缘拦截都不回源，需以 Nginx / CDN 日志核对

`TRUSTED_PROXIES` 按实际拓扑二选一：

- 本文 Nginx + Cloudflare 方案：Nginx 已用 `real_ip` 还原真实 IP，
  保持默认 `127.0.0.1,::1`，不要把 Cloudflare 网段加进去
- CDN / 反向代理直接回源到应用（应用前面没有 Nginx 做真实 IP 还原）：
  必须把回源 IP 或网段写入 `TRUSTED_PROXIES`，否则应用只能看到边缘节点地址

DNT 用户、禁用 JS 的用户与爬虫不会执行上报，这部分由回源 PV 兜底；
既命中 CDN 缓存、又未执行 JS 的访问无法统计。

### 7.5 垃圾爬虫与扫描请求拦截

应用层默认开启拦截（需要关闭时在 `.env` 写 `BOT_BLOCK_ENABLED=false`）：
已知垃圾爬虫、任何自称 `bot/crawler/spider/scraper` 的 UA 与空 UA 返回 `403`，
扫描路径返回 `404`，这些请求不会进入会话、设置与数据库。

通用兜底规则按子串匹配，包含 `bot` 字样的手机品牌裸 UA（例如 `CUBOT`）会被误判。
默认保持拦截；需要放行时在 `.env` 增加例外（逗号分隔、小写子串匹配、命中即放行）：

```env
BOT_BLOCK_UA_ALLOWLIST=cubot
```

修改后重启应用：`sudo systemctl restart rewrz`。Nginx 侧如果启用了本节下面的 `map`，
还要同步加入 `"~*cubot" 0;`，否则请求仍会在 Nginx 层返回 `403`。

例外只写具体品牌/设备串，不要写 `bot`、`spider`、`crawler` 这类宽泛词，
否则会把垃圾蜘蛛一并放行。验证：

```bash
curl -I -A 'CUBOT X30' https://example.com/
```

应返回 `200` 而不是 `403`；再换一个带 `Bytespider` 的 UA 确认仍为 `403`。

在 Nginx 再加一层可以更进一步：请求连 uvicorn 都不会到达，直接由 Nginx 拒绝，
节省带宽与进程调度。在站点配置文件**顶层**（`server {}` 之外）加入：

```nginx
# 先白名单后黑名单：正则按书写顺序匹配，命中即停止
map $http_user_agent $rewrz_bad_bot {
    default 0;

    # 正规搜索引擎 / 社交预览 / 可用性监控
    "~*googlebot" 0;
    "~*google-inspectiontool" 0;
    "~*googleother" 0;
    "~*google-read-aloud" 0;
    "~*adsbot-google" 0;
    "~*mediapartners-google" 0;
    "~*apis-google" 0;
    "~*feedfetcher-google" 0;
    "~*bingbot" 0;
    "~*msnbot" 0;
    "~*adidxbot" 0;
    "~*bingpreview" 0;
    "~*baiduspider" 0;
    "~*sogou" 0;
    "~*360spider" 0;
    "~*haosouspider" 0;
    "~*yisouspider" 0;
    "~*yandexbot" 0;
    "~*duckduckbot" 0;
    "~*duckduckgo" 0;
    "~*slurp" 0;
    "~*seznambot" 0;
    "~*qwantify" 0;
    "~*applebot" 0;
    "~*facebookexternalhit" 0;
    "~*facebookbot" 0;
    "~*twitterbot" 0;
    "~*linkedinbot" 0;
    "~*telegrambot" 0;
    "~*whatsapp" 0;
    "~*slackbot" 0;
    "~*discordbot" 0;
    "~*pinterest" 0;
    "~*redditbot" 0;
    "~*mastodon" 0;
    "~*uptimerobot" 0;
    "~*pingdom" 0;
    "~*statuscake" 0;
    "~*site24x7" 0;
    "~*freshping" 0;
    "~*betteruptime" 0;
    "~*better uptime" 0;
    "~*hetrixtools" 0;
    "~*nodeping" 0;
    "~*checkly" 0;
    # 健康检查与自建订阅器
    "~*python-requests" 0;
    "~*python-httpx" 0;
    "~*curl/" 0;
    "~*wget" 0;
    "~*go-http-client" 0;

    # 商业 SEO / 反链工具
    "~*semrush" 1;
    "~*ahrefs" 1;
    "~*mj12bot" 1;
    "~*dotbot" 1;
    "~*blexbot" 1;
    "~*dataforseo" 1;
    "~*serpstat" 1;
    "~*megaindex" 1;
    "~*rogerbot" 1;
    "~*screaming frog" 1;
    "~*siteaudit" 1;
    "~*zoominfo" 1;
    "~*leiki" 1;
    "~*nimbusbot" 1;
    "~*barkrowler" 1;
    "~*linkdexbot" 1;
    "~*seokicks" 1;
    "~*babbar" 1;
    "~*grapeshot" 1;
    "~*magpie-crawler" 1;
    "~*exabot" 1;
    "~*ccbot" 1;
    "~*petalbot" 1;
    "~*bytespider" 1;
    "~*timpibot" 1;
    "~*omgili" 1;
    "~*youbot" 1;

    # AI 训练 / 数据采集
    "~*gptbot" 1;
    "~*oai-searchbot" 1;
    "~*chatgpt-user" 1;
    "~*claudebot" 1;
    "~*claude-web" 1;
    "~*claude-user" 1;
    "~*anthropic-ai" 1;
    "~*perplexitybot" 1;
    "~*amazonbot" 1;
    "~*meta-externalagent" 1;
    "~*imagesiftbot" 1;
    "~*cohere-ai" 1;
    "~*difybot" 1;
    "~*ai2bot" 1;
    "~*awariobot" 1;
    "~*factset_spyderbot" 1;
    "~*isscyberriskcrawler" 1;

    # 安全扫描器与无头浏览器
    "~*sqlmap" 1;
    "~*nikto" 1;
    "~*nmap" 1;
    "~*masscan" 1;
    "~*zgrab" 1;
    "~*dirbuster" 1;
    "~*gobuster" 1;
    "~*nuclei" 1;
    "~*wpscan" 1;
    "~*acunetix" 1;
    "~*nessus" 1;
    "~*hydra" 1;
    "~*censys" 1;
    "~*scrapy" 1;
    "~*headlesschrome" 1;
    "~*phantomjs" 1;
    "~*puppeteer" 1;
    "~*playwright" 1;

    # 整站镜像 / 离线抓取工具
    "~*httrack" 1;
    "~*nutch" 1;
    "~*libwww-perl" 1;
    "~*lwp-trivial" 1;
    "~*webcopier" 1;
    "~*sitesucker" 1;
    "~*webzip" 1;

    # 空 UA 与通用爬虫兜底
    "" 1;
    "~*bot" 1;
    "~*crawler" 1;
    "~*spider" 1;
    "~*scraper" 1;
}
```

UA 规则只对 `robots.txt` 放行：被拉黑的爬虫必须先读到站点声明的 `Disallow`，否则拉黑
只剩「不告知地拒绝」。这是最小必要放行——`sitemap*.xml`
含全站 URL 清单，`ads.txt` 是广告声明，`/feed`、`/rss`、`/atom` 属于内容输出，都不对
黑名单 UA 开放。正规搜索引擎已在 7.5 的 UA 白名单里，本来就能正常读取站点地图与
订阅源，SEO 不受影响。
先在 `http {}` 级（与 `$rewrz_bad_bot` 的 `map` 同级）声明这个例外：

```nginx
map $uri $rewrz_protocol_path {
    default 0;
    ~^/robots\.txt$ 1;
}
```

再在 `server {}` 内、`location` 之前加入 UA 判定与扫描路径规则：

```nginx
    set $rewrz_block_bot $rewrz_bad_bot;
    if ($rewrz_protocol_path = 1) {
        set $rewrz_block_bot 0;
    }
    if ($rewrz_block_bot) {
        return 403;
    }

    # 扫描器探测路径直接拒绝，不再转发给应用
    location ~* \.(php|php3|php4|php5|phtml|asp|aspx|ashx|asmx|jsp|jspx|cgi|cfm|action)$ {
        return 404;
    }
    location ~* ^/\.(env|git|svn|hg|aws|ssh|htaccess|htpasswd|ds_store) {
        return 404;
    }
    location ~* ^/(wp-admin|wp-login|wp-content|wp-includes|wp-json|xmlrpc\.php|phpmyadmin|adminer|cgi-bin|vendor/phpunit|actuator|server-status|server-info|backup) {
        return 404;
    }
```

说明：

- 监控与健康检查通常使用 `curl` / `wget`，上面的 `map` 已显式放行；
  若你的探活使用其他 UA，请同步加入白名单，否则会被通用规则误杀
- `/robots.txt`、`/sitemap.xml`、`/feed`、`/static/`、`/media/`、`/api/`
  属于合法入口，不要对它们套用扫描路径规则
- 正则 location 的优先级高于普通前缀 location，但低于 `^~` 前缀；
  现有 `/static/` 配的是普通前缀，不受影响
- 改完执行 `sudo nginx -t && sudo systemctl reload nginx` 验证

### 7.6 可信代理与真实 IP

应用的 `get_client_ip` 只在直连方属于 `.env` 的 `TRUSTED_PROXIES`（默认 `127.0.0.1,::1`）
时才解析 `X-Forwarded-For`，否则按直连地址记录。Nginx 反代到本机应用时，
真实 IP 由 Nginx 还原并通过 `X-Forwarded-For` 传给应用。

**只有在本机或已知反代之后才能信任 XFF。** 如果 Nginx 直接暴露公网，又配置了
`set_real_ip_from 0.0.0.0/0;`，任何人都能伪造 IP，登录封禁、评论限流、验证码限流、
访问统计 UV 与审计记录都会失真。

站点前面只有本机 Nginx 时，创建 `/etc/nginx/conf.d/rewrz-real-ip.conf`：

```nginx
# 仅信任本机 Nginx；有上游反代时按实际网段追加，不要写成 0.0.0.0/0
set_real_ip_from 127.0.0.1;
set_real_ip_from ::1;
real_ip_header X-Forwarded-For;
real_ip_recursive on;
```

站点配置中覆盖而不是追加 XFF：

```nginx
proxy_set_header X-Real-IP $remote_addr;
proxy_set_header X-Forwarded-For $remote_addr;
proxy_set_header X-Forwarded-Proto $scheme;
```

`.env` 保持默认即可：

```env
TRUSTED_PROXIES=127.0.0.1,::1
```

生效位置：`set_real_ip_from` / `real_ip_header` 可写在 Nginx 的 `http`、`server` 或
`location` 上下文；放在 `conf.d/*.conf` 时由 `nginx.conf` 的 `include` 加载，对全部站点生效。
`proxy_set_header` 写在需要回源的 `location` 内。

Cloudflare 回源使用 `CF-Connecting-IP`，按 [`CLOUDFLARE_ORIGIN.md`](CLOUDFLARE_ORIGIN.md)
配置；不要把 Cloudflare 网段写进 `TRUSTED_PROXIES`。

验证：

```bash
nginx -T | grep -E 'real_ip_header|set_real_ip_from' | head
sudo tail -n 20 /var/log/nginx/access.log
```

访问日志应为访客公网 IP，而不是 `127.0.0.1` 或上游反代地址；后台“登录审计”
与评论记录中的 IP 应一致。

影响范围：应用的真实 IP 判定同时决定登录失败封禁、评论频率限制、验证码图片限流、
访问统计 UV 去重与审计日志；Nginx 限流用的也是同一个 `$remote_addr`。

### 7.7 限流、请求体与慢连接

应用层已有按 IP 的评论（默认 30 次/分）与验证码（40 次/分）限流，Nginx 阈值略高，
用于先挡住突发流量、同时保留应用的中文提示与审计；两层阈值调整时必须一起改。
Nginx 配置只用示例后台路径 `/rewrz-admin`，请替换为你的实际 `ADMIN_PATH`。

#### 7.7.1 频率限制

在 `/etc/nginx/conf.d/rewrz-limits.conf` 写 `http` 级共享区（`conf.d` 默认被 `http {}` 引入）：

```nginx
# 按客户端 IP 限流；10m 约可容纳 16 万个地址
limit_req_zone $binary_remote_addr zone=rewrz_login:10m rate=5r/m;
limit_req_zone $binary_remote_addr zone=rewrz_comment:10m rate=40r/m;
limit_req_zone $binary_remote_addr zone=rewrz_captcha:10m rate=50r/m;
# 抓取型只读路径：归档页、格式页、订阅源、站点地图。
# 正常访客浏览远低于 30 次/分；异常扫描会在这里被 429，不再进入应用。
limit_req_zone $binary_remote_addr zone=rewrz_crawl:10m rate=30r/m;
limit_conn_zone $binary_remote_addr zone=rewrz_conn:10m;

limit_req_status 429;
limit_conn_status 429;
```

建议阈值与站内现状的对应关系：

| 接口 | Nginx 建议 | 应用层现状 | 说明 |
|---|---|---|---|
| `POST /<ADMIN_PATH>/auth` 登录 | `rate=5r/m burst=3 nodelay` | 连续失败 3 次封 IP 15 分钟（安全中心可调） | Nginx 只限制频率，是否封禁由应用判定 |
| `POST /api/v1/comments/{id}` 评论 | `rate=40r/m burst=10 nodelay` | 默认 30 次/分/IP（安全中心可调） | Nginx 略高于应用，保留应用的中文提示与审计 |
| `GET /api/v1/captcha` 验证码 | `rate=50r/m burst=20 nodelay` | 40 次/分/IP（固定） | 防止图片生成被刷 CPU |

Nginx 阈值不要低于应用阈值，否则请求会先被 Nginx 429 拦下，访客看不到应用的中文提示。
反向调整时两处一起改：先改应用设置，再改 Nginx。

在站点配置的 `server {}` 内加入：

```nginx
    # 抓取型只读路径：归档 / 格式 / 订阅源 / 站点地图。
    # 这些页面单次渲染成本高（20 篇文章全文 + Markdown + 封面解析），
    # 且没有登录态依赖，适合在 Nginx 层先按 IP 收口。
    # 正常读者连续翻页远低于 30 次/分；RSS 阅读器按小时抓取也不受影响。
    location ~ ^/(?:archives|formats|feed|rss|atom\.xml|sitemap) {
        limit_req zone=rewrz_crawl burst=20 nodelay;
        proxy_pass http://127.0.0.1:8000;
        proxy_http_version 1.1;
        proxy_set_header Host $http_host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $remote_addr;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    location = /api/v1/captcha {
        limit_req zone=rewrz_captcha burst=20 nodelay;
        proxy_pass http://127.0.0.1:8000;
        proxy_http_version 1.1;
        proxy_set_header Host $http_host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $remote_addr;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    # 同时覆盖 /api/v1/comments/{id} 与旧前缀 /api/comments/{id}
    location ~ ^/api(?:/v1)?/comments/[0-9]+$ {
        limit_req zone=rewrz_comment burst=10 nodelay;
        proxy_pass http://127.0.0.1:8000;
        proxy_http_version 1.1;
        proxy_set_header Host $http_host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $remote_addr;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    location = /rewrz-admin/auth {
        limit_req zone=rewrz_login burst=3 nodelay;
        proxy_pass http://127.0.0.1:8000;
        proxy_http_version 1.1;
        proxy_set_header Host $http_host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $remote_addr;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
```

验证 429：

```bash
for i in $(seq 1 40); do
  curl -s -o /dev/null -w '%{http_code}\n' -A 'Mozilla/5.0' \
    https://example.com/api/v1/captcha &
done | sort | uniq -c
```

`rate=50r/m` + `burst=20` 下，瞬时并发超过突发量后应出现 `429`；正常单次访问仍为 `200`。

#### 7.7.2 请求体大小

在站点 `server {}` 顶层保留：

```nginx
    client_max_body_size 100m;
```

与应用限制的对应关系：

| 上传入口 | 应用层上限 | 说明 |
|---|---|---|
| 媒体库 / 编辑器单文件 | 默认 50MB（媒体设置 `media_max_file_size` 可调） | 超过时应用返回 `400` + 中文提示 |
| 完整备份 ZIP 导入 | 100MB | `client_max_body_size` 至少 100m |
| WXR 导入 | 50MB | — |
| JSON 导入 | 10MB | — |

如果后台把 `media_max_file_size` 调到 100MB 以上，`client_max_body_size` 要同步调大，
否则请求在 Nginx 层就被 `413` 截断。经 Cloudflare 回源时还要受其套餐的 100MB 上传上限约束。

验证 413：

```bash
dd if=/dev/zero of=/tmp/rewrz-big.bin bs=1M count=120
curl -i -X POST --data-binary @/tmp/rewrz-big.bin https://example.com/
```

应返回 `413 Request Entity Too Large`，且请求不会转发到 uvicorn。

#### 7.7.3 超时与慢连接

同一 `server {}` 内加入：

```nginx
    client_header_timeout 15s;
    client_body_timeout 30s;
    keepalive_timeout 30s;
    keepalive_requests 100;
    send_timeout 30s;

    proxy_connect_timeout 10s;
    proxy_read_timeout 120s;
    proxy_send_timeout 120s;

    limit_conn rewrz_conn 20;
```

- `client_header_timeout` / `client_body_timeout` 限制慢速发送请求头、请求体（Slowloris 类攻击）
- `keepalive_timeout` / `keepalive_requests` 限制长连接占用
- `proxy_read_timeout` / `proxy_send_timeout` 给缩略图生成与大文件导入留出时间；
  不要低于 60s，否则后台生成缩略图或导入备份会被提前断开
- `limit_conn` 限制**单 IP** 并发连接数，配合 `limit_conn_status 429`；
  它与 uvicorn `--limit-concurrency 20` 的**全站**并发上限是两个维度。
  排查时先区分来源：Nginx 429（单 IP 命中配额）与应用 503（连接池等待超时，
  日志会打印 `数据库连接池等待超时`），两者不能混为一谈
- `/static/`、`/media/` 由 Nginx 直出、不经过 uvicorn，`limit_conn` 对它们的实际影响
  只有建连瞬间；真正需要收口的是 `/archives/`、`/formats/`、订阅源这类动态渲染路径

验证限流与连接数：

```bash
ab -n 200 -c 50 https://example.com/
```

高频并发下应出现 `429` 或 `503`；正常访问不应被误伤。若站点图片/视频较重，
可把 `limit_conn rewrz_conn 20` 调到 30 再验证。

#### 7.7.4 静态缓存与压缩（可选）

`/static/` 与 `/media/` 的 30 天缓存已在 7.2 配置。再补 `http` 级压缩：

```nginx
gzip on;
gzip_comp_level 5;
gzip_min_length 1024;
gzip_vary on;
gzip_types text/plain text/css text/xml application/javascript application/json
           application/xml image/svg+xml;
```

只压缩文本类资源，不要对图片、视频、音频再压缩。

#### 7.7.5 429 自动封禁（fail2ban）

`limit_req` / `limit_conn` 命中时 Nginx 会向 `error.log` 写
`limiting requests` / `limiting connections`，可以直接交给 fail2ban 自动延长封禁，
不必人工盯日志：

```bash
sudo tee /etc/fail2ban/jail.d/rewrz.conf >/dev/null <<'EOF'
[nginx-limit-req]
enabled  = true
backend  = auto
port     = http,https
filter   = nginx-limit-req
logpath  = /var/log/nginx/error.log
maxretry = 8
findtime = 600
bantime  = 3600
EOF
sudo systemctl restart fail2ban
sudo fail2ban-client status nginx-limit-req
```

- `maxretry=8` / `findtime=600` 表示 10 分钟内累计 8 次限流才封禁，
  正常读者连续翻页不会触发；`bantime=3600` 比应用层登录封禁（15 分钟）更长，
  专门针对扫描器
- 封禁后 `fail2ban-client status nginx-limit-req` 的 `Banned IP list`
  应与 Nginx 429 的来源一致
- 使用 Cloudflare 时可在边缘再加 Rate Limiting 规则（例如对 `/archives/` 与
  `/feed` 按 IP 限制 60 次/分钟），但不要把 Googlebot / Bingbot 等正规抓取一并封禁；
  边缘规则与应用层 `BOT_BLOCK_ENABLED` 的 UA 名单要保持一致

### 7.8 应用层与部署层防护分工

| 防护项 | 应用层已实现（不要重复改代码） | 部署层负责 |
|---|---|---|
| 安全响应头 | 全部响应带 `X-Content-Type-Options`、`Referrer-Policy`、`Permissions-Policy`；后台额外 `X-Frame-Options` 与 `CSP frame-ancestors`；HTTPS 自动加 HSTS | 无需重复添加，除非要覆盖为更严格的值 |
| 垃圾爬虫 / 扫描路径 | `BOT_BLOCK_ENABLED` 开关、内置 UA 白名单、`BOT_BLOCK_UA_ALLOWLIST` 例外、扫描路径 404 | 7.5 的 `map` 可选前置拦截，省带宽 |
| 登录暴力破解 | 失败 3 次封 IP 15 分钟（可调）+ 登录审计 + 新 IP 告警 | 7.7.1 的 `limit_req` |
| 评论反滥用 | 蜜罐、时间阈值、关键词/链接、Akismet、验证码；默认 30 次/分/IP | 7.7.1 的 `limit_req` |
| 验证码图片 | 40 次/分/IP 限流、`no-store` 缓存头、单次使用 | 7.7.1 的 `limit_req` |
| 请求体大小 | 媒体单文件 50MB 流式校验；备份 100MB、WXR 50MB、JSON 10MB | 7.7.2 的 `client_max_body_size` |
| 慢连接 / 连接数 | 不实现 | 7.7.3 的 timeout 与 `limit_conn` |
| 抓取型路径频控 | 只做 UA 与扫描路径拦截，不做通用 IP 频控 | 7.7.1 的 `rewrz_crawl` 与 7.7.5 的 fail2ban |
| 真实 IP | `TRUSTED_PROXIES` + XFF 可信链解析 | 7.6 的 `real_ip` 与 XFF 覆盖 |
| 静态资源缓存 | 列表页/详情页缓存策略与 `Cache-Control` | `/static/`、`/media/` 直出与 `expires` |

结论：请求体上限、连接数、慢连接、压缩与边缘缓存属于 Nginx 职责，应用层不重复实现；
需要调整阈值时改 Nginx 与应用设置，不要新增应用中间件。

### 7.9 启用配置

```bash
sudo rm -f /etc/nginx/sites-enabled/default
sudo ln -sf /etc/nginx/sites-available/rewrz.conf /etc/nginx/sites-enabled/rewrz.conf
sudo nginx -t
sudo systemctl reload nginx
```

`default` 默认站点会抢占 `80` 端口，建议删除。

### 7.10 百万级日访问量的容量配置

目标口径：100 万 PV/日 ≈ 平均 12 req/s，按 10 倍峰值约 120 req/s。
**单进程 + 本地 SQLite 无法独立承担这个量级**：必须由边缘缓存吸收绝大部分匿名读流量，
应用只处理缓存未命中与写操作。

应用层已就位的能力：

- 首页、分类/标签归档与详情页的整页缓存命中发生在数据库会话建立之前，命中请求不借连接、
  不查设置/主题/文章；
- 列表缓存键只保留 `page`/`append`，`?p=`、`utm_*`、`fbclid` 等无关参数不再产生新变体、
  不再挤掉热点条目；列表 192 条 / 16MB、详情 384 条 / 16MB；
- 模板导航只查 `slug`/`title` 两列并缓存 60 秒，列表查询跳过版本快照大字段；
- `posts` 增加公开列表与导航复合索引；浏览量、访问统计保持 15 秒批量落库，写量不随 PV 线性增长；
- 只读幂等 API 的高频判定阈值提高到 180 次/分，前端合并同一互动摘要的并发请求。

部署层必须同时满足：

1. **边缘缓存吸收匿名列表页**：列表页响应带 `public, max-age=0, s-maxage=20`，对 `/`、
   `/archives/by-category/*`、`/archives/by-tag/*` 配 CDN Cache Rule 或 Nginx `proxy_cache`，
   命中率目标 ≥ 90%。边缘缓存键建议只拼接已知查询参数，避免 `?p=` 变体各存一份。
2. **详情页不能被共享缓存**：始终 `private, no-store`（含每访客 CSRF 与互动状态），
   由应用内整页缓存承担。因此详情页回源量等于详情页 PV；占比高时要增加 worker 或引入共享缓存，
   **不要**把 `no-store` 改成 `public`，那会让访客拿到别人的 CSRF 令牌与点赞状态。
3. **worker 与数据库**：`uvicorn --workers N`（N ≈ CPU 核数），SQLite 保持单实例单写者；
   多 worker 会让进程内缓存各自独立，命中率按 worker 数摊薄，务必配合第 1 条。
   写冲突或 `busy_timeout` 告警持续出现时迁 PostgreSQL（修改 `DATABASE_URL`）。
4. **全站宽松频控 + 抓取路径频控 + 写接口严格频控**：7.7.1 的 `limit_req` 中，
   登录/评论/验证码保护写接口，`rewrz_crawl` 保护归档与订阅源；
   另加一个全站宽松区兜住扫描器，避免大量 404 探测挤占回源容量：

```nginx
limit_req_zone $binary_remote_addr zone=rewrz_global:20m rate=30r/s;
# server {} 内：limit_req zone=rewrz_global burst=60 nodelay;
```

   这一层是「防刷爆」而不是「防抓取」，阈值要按真实峰值调整，不要压到正常用户。
5. **静态资源**：`/static/`、`/media/` 由 Nginx 直出并带长缓存；这些请求的 404/403 不会回源，
   也不需要计入应用统计。

容量估算与实测（不要只靠估算上线）：

```bash
# 缓存命中路径：测的是 ASGI 与 HTML 字符串替换，不碰数据库
ab -n 5000 -c 100 https://example.com/
# 缓存未命中路径：详情页带任意查询串会跳过整页缓存，测渲染 + 数据库耗时
curl -o /dev/null -s -w '%{time_total}\n' 'https://example.com/<文章slug>?bench=<随机数>'
```

命中路径应稳定在毫秒级；设未命中单次耗时为 T，单 worker 渲染上限约 `1/T` req/s。
按 CDN 命中 90% + 应用内缓存命中 90% 估算，100 万 PV/日只需约 1.2 req/s 的平均渲染能力。
这个数字依赖 URL 集中度、主题数量与机器性能，**必须用自己的日志和压测结果复核**。

上线后盯四个信号：后台「访问统计」的回源请求数与「安全拦截」构成、Nginx 日志的
403/404/429 分布、慢 SQL 与连接持有告警（`SLOW_SQL_LOG_MS` / `DB_HOLD_WARN_MS`）。

## 8. 配置 HTTPS

```bash
sudo certbot --nginx -d example.com
```

证书生效后无需修改 `.env`：Cookie 的 `Secure` 标志按请求自动判定，
HTTPS 下自动带上，HTTP 下自动不带。

## 9. 上线后验收清单

最少确认以下项目：

```bash
# 服务与配置
sudo systemctl status rewrz --no-pager
sudo nginx -t

# 首页与后台
curl -I https://example.com/
curl -I https://example.com/<你的ADMIN_PATH>/login

# 静态资源（必须 200，不能是跨域绝对地址）
curl -I https://example.com/static/css/site-tailwind.css

# 安全响应头
curl -sI https://example.com/ | grep -Ei 'x-content-type-options|referrer-policy|permissions-policy'
curl -sI https://example.com/<你的ADMIN_PATH>/login | grep -Ei 'x-frame-options|content-security-policy'

# 限流、大包与慢连接按 7.7 的验证命令执行
```

人工验收建议：
- 首页可打开
- 后台登录页可打开
- 静态资源不报 404
- 媒体上传目录可写
- 后台可正常登录
- 备份导出可执行

## 10. 宝塔面板（可选）

如果你使用宝塔，原则不变：
- 首次安装前不要先手工创建 `.env`
- 先把 Python 项目跑起来，再访问 `/installer`
- 安装完成后再编辑 `.env` 补生产配置
- 安装向导会自动标记迁移 head，无需再执行 `alembic upgrade head`

最少确认：
- Python 项目启动命令正确
- Nginx 反代到正确端口
- 已开启 SSL
- `client_max_body_size 100m;` 已生效

## 11. 长期运维建议

- 日常更新优先使用仓库根目录的一键脚本，流程与参数见 [`UPDATE.md`](UPDATE.md)
- SQLite 生产环境保持单实例
- 定期导出备份，并做恢复演练
- 监控登录失败与异常请求
- 每次升级后都做首页、后台登录页、上传链路的最小烟测
