# Amber · Linux amd64

[简体中文](#zh-cn) · [English](#en) · [繁體中文](#zh-tw)

<a id="zh-cn"></a>
## 简体中文

这是独立试装版。请使用空闲的 Linux x86_64 主机、本机 Docker Engine（支持 BuildKit）、支持 `up --wait --wait-timeout` 的 Compose v2、Bash、Git、curl、OpenSSL、tar、gzip、cmp 和 sha256sum。目标必须是**尚不存在的绝对路径**，父目录应已存在。禁止复用生产目录、数据库、照片库、现有 `.env` 或 Immich 的 Compose 项目。仅使用测试素材。

### 安装

请用 Git 克隆仓库。GitHub 下载的 ZIP 缺少构建所需的 Git 提交信息。脚本构建当前 Git 提交，忽略未提交的更改。构建需要联网获取基础镜像、工具链、软件包和经 SHA-256 校验的 FFmpeg。首次启动还需要获取固定摘要的 PostgreSQL 和 Valkey 镜像。

```bash
git clone --depth 1 https://github.com/qucooln/amber.git
cd amber
bash install.sh "$HOME/amber-demo"
```

在浏览器打开 [本机端口 2284](http://127.0.0.1:2284)。若 Amber 装在允许 SSH 端口转发的远程主机，先在自己的电脑上运行 `ssh -N -L 127.0.0.1:2284:127.0.0.1:2284 user@nas`，将 `user@nas` 换成实际 SSH 用户名和主机地址。保持连接后打开同一链接，无需向公网开放端口。

如需在另一台 Linux amd64 主机安装，可在克隆后用以下流程替代 `bash install.sh`。将整个 `amber-kit` 目录传到目标机再运行后两条命令。仅使用可信来源，校验和只能检出文件变动。

```bash
bash docker/amber/package.sh "$HOME/amber-kit"
cd "$HOME/amber-kit"
sha256sum -c SHA256SUMS && bash install.sh "$HOME/amber-demo"
```

### 首次使用

1. 创建管理员账户，登录并完成初始设置。先上传几张拍摄日期不同的测试照片和一段短视频。
2. 在**设置 → 照片**里打开**新照片页**。回到**照片**，在桌面浏览器中切换年轮、年、月、日。
3. 选择**年轮 → 屏保**。按 `1` 显示年轮，按 `2` 切换照片墙，按 `Esc` 退出。

### 维护

在 Bash 中定义以下函数，按需执行各条命令。若安装时指定了其他目录，请修改函数中的路径。请保密 `.env`，其中包含随机生成的数据库密码。若 2284 被占用，可在生成的 `.env` 修改 `AMBER_PORT`，然后用最后一条命令重试。不要在已有目录重新运行安装脚本。

```bash
amber_demo_compose() (
  cd -P "$HOME/amber-demo" || exit 1
  for variable in "${!COMPOSE_@}" "${!AMBER_@}"; do unset "$variable"; done
  docker compose --env-file .env -f compose.yaml "$@"
)

amber_demo_compose ps
amber_demo_compose logs --tail 100 amber-server database redis
```

如需停止并重新启动试装实例，执行以下命令。

```bash
amber_demo_compose stop
amber_demo_compose up -d --wait --wait-timeout 300
```

默认仅监听本机，关闭地图、模型和上游版本检查。地图需显式将 `AMBER_MAP_ENABLED` 设为 `true`，启用后可能请求外部图块。可选的 `ml` 配置仅供兼容性测试，安装包不含模型镜像或权重，使用前需自行审核。

### 版本变更

项目导出保存在安装目录的 `projects/`，容器通过 `/projects` 访问。无自动升级。不要用 Immich 镜像或升级脚本覆盖 Amber。更换版本前保留当前服务器镜像 `local/amber-server:<AMBER_COMMIT>`（提交号见 `.env`）及已有的安装包，停服并备份整个安装目录，包括 `.env`、`library/`、`projects/` 和 `postgres/`。先在新目录试装新提交，避免端口冲突。尚未验证生产数据迁移和数据库降级。

<a id="en"></a>
## English

This is an isolated trial for Linux x86_64. Use a spare host with a local Docker Engine supporting BuildKit, Compose v2 with `up --wait --wait-timeout`, Bash, Git, curl, OpenSSL, tar, gzip, cmp and sha256sum. Choose a **new absolute path** under an existing directory. Never reuse a production directory, database, library, existing `.env` or Immich Compose project. Use test media only.

### Install

Clone with Git. The GitHub ZIP lacks the commit metadata required for the build. The build uses the current Git commit and excludes uncommitted changes. It needs network access for base images, toolchains, packages and a SHA-256-verified FFmpeg download. First startup also needs the digest-pinned PostgreSQL and Valkey images.

```bash
git clone --depth 1 https://github.com/qucooln/amber.git
cd amber
bash install.sh "$HOME/amber-demo"
```

Open [localhost on port 2284](http://127.0.0.1:2284). If the remote host allows SSH port forwarding, run `ssh -N -L 127.0.0.1:2284:127.0.0.1:2284 user@nas` on your computer with your SSH username and host in place of `user@nas`. Keep the tunnel open and use the same link. No public port is needed.

To install on another Linux amd64 host, run the following after cloning in place of `bash install.sh`. Copy the entire `amber-kit` directory to the target before running the last two commands there. Use a trusted source. Checksums only detect file changes.

```bash
bash docker/amber/package.sh "$HOME/amber-kit"
cd "$HOME/amber-kit"
sha256sum -c SHA256SUMS && bash install.sh "$HOME/amber-demo"
```

### First run

1. Create the administrator account, sign in and complete setup. Upload a few sample photos taken on different dates and a short video.
2. Turn on **Settings → Photos → New photos page**. Return to **Photos** in a desktop browser to switch between Rings, Years, Months and Days.
3. Choose **Rings → Screensaver**. Press `1` for Rings, `2` for Photo wall or `Esc` to exit.

### Maintenance

Define the function in Bash, adjusting the installation path if needed. Run the commands individually as needed. Protect `.env`, which contains the generated database password. If port 2284 is busy, edit `AMBER_PORT` in the generated `.env` and retry the last command. Do not rerun the installer against an existing directory.

```bash
amber_demo_compose() (
  cd -P "$HOME/amber-demo" || exit 1
  for variable in "${!COMPOSE_@}" "${!AMBER_@}"; do unset "$variable"; done
  docker compose --env-file .env -f compose.yaml "$@"
)

amber_demo_compose ps
amber_demo_compose logs --tail 100 amber-server database redis
```

To stop and restart the trial instance, run the following commands.

```bash
amber_demo_compose stop
amber_demo_compose up -d --wait --wait-timeout 300
```

The default configuration binds to localhost and disables maps, machine learning and upstream version checks. Setting `AMBER_MAP_ENABLED=true` may cause external map tile requests. The optional `ml` profile is for compatibility testing. Review the model image and weights separately before use. Neither is bundled.

### Changing versions

Project exports persist in `projects/` under the installation directory, mounted at `/projects` in the container. There are no automatic upgrades. Never apply Immich images or upgrade scripts to Amber. Keep the current server image (`local/amber-server:<AMBER_COMMIT>`, using the commit from `.env`) and any saved kit. Stop the services and back up the whole installation directory including `.env`, `library/`, `projects/` and `postgres/`. Test the new commit in a fresh directory with a free port. Production data migration and database downgrades remain unverified.

<a id="zh-tw"></a>
## 繁體中文

此版本供獨立試裝。請使用閒置的 Linux x86_64 主機、本機 Docker Engine（支援 BuildKit）、支援 `up --wait --wait-timeout` 的 Compose v2、Bash、Git、curl、OpenSSL、tar、gzip、cmp 和 sha256sum。目標須為**尚不存在的絕對路徑**，上層目錄必須已存在。請勿沿用正式環境的目錄、資料庫、相片庫、既有的 `.env` 或 Immich Compose 專案。請只使用測試素材。

### 安裝

請用 Git 複製儲存庫。GitHub 提供的 ZIP 缺少建置所需的 Git 提交資訊。指令碼以目前的 Git 提交建置，略過未提交的變更。建置時須連網取得基礎映像檔、工具鏈、套件及經 SHA-256 驗證的 FFmpeg。首次啟動還需取得以摘要鎖定的 PostgreSQL 和 Valkey 映像檔。

```bash
git clone --depth 1 https://github.com/qucooln/amber.git
cd amber
bash install.sh "$HOME/amber-demo"
```

開啟[本機連接埠 2284](http://127.0.0.1:2284)。若 Amber 安裝在允許 SSH 連接埠轉發的遠端主機，請先在自己的電腦上執行 `ssh -N -L 127.0.0.1:2284:127.0.0.1:2284 user@nas`，將 `user@nas` 換成實際的 SSH 使用者名稱及主機位址。保持連線並開啟同一連結，無須對外開放連接埠。

若要在另一台 Linux amd64 主機安裝，可在複製儲存庫後用以下流程取代 `bash install.sh`。將整個 `amber-kit` 目錄複製到目標主機，再於該處執行最後兩行。僅使用可信來源，校驗碼只能偵測檔案變動。

```bash
bash docker/amber/package.sh "$HOME/amber-kit"
cd "$HOME/amber-kit"
sha256sum -c SHA256SUMS && bash install.sh "$HOME/amber-demo"
```

### 首次使用

1. 建立管理員帳號，登入並完成初始設定。上傳幾張拍攝日期不同的測試照片和一段短片。
2. 在**設定 → 照片**中開啟**新照片頁**。回到**照片**，在桌面瀏覽器中切換年輪、年、月、日。
3. 選擇**年輪 → 螢幕保護程式**。按 `1` 顯示年輪，按 `2` 切換照片牆，按 `Esc` 離開。

### 維護

在 Bash 中定義下列函式，依需要逐一執行指令。若安裝時指定了其他目錄，請修改函式中的路徑。請妥善保管 `.env`，其中包含隨機產生的資料庫密碼。若連接埠 2284 已被使用，可在產生的 `.env` 修改 `AMBER_PORT`，再執行最後一行重試。請勿在既有目錄重新執行安裝指令碼。

```bash
amber_demo_compose() (
  cd -P "$HOME/amber-demo" || exit 1
  for variable in "${!COMPOSE_@}" "${!AMBER_@}"; do unset "$variable"; done
  docker compose --env-file .env -f compose.yaml "$@"
)

amber_demo_compose ps
amber_demo_compose logs --tail 100 amber-server database redis
```

若要停止並重新啟動試裝實例，請執行以下指令。

```bash
amber_demo_compose stop
amber_demo_compose up -d --wait --wait-timeout 300
```

預設僅繫結本機，停用地圖、模型和上游版本檢查。將 `AMBER_MAP_ENABLED` 設為 `true` 會開啟地圖，可能向外部請求圖磚。選用的 `ml` 設定檔僅供相容性測試，安裝包未包含模型映像檔或權重，使用前須自行審查。

### 版本變更

專案匯出檔案存放在安裝目錄的 `projects/`，容器透過 `/projects` 存取。沒有自動升級。請勿使用 Immich 映像檔或升級指令碼覆蓋 Amber。變更版本前保留目前的伺服器映像檔 `local/amber-server:<AMBER_COMMIT>`（提交編號見 `.env`）及現有的安裝包，停止服務並備份整個安裝目錄，包括 `.env`、`library/`、`projects/` 與 `postgres/`。請先在新目錄試裝新提交，避免連接埠衝突。正式環境的資料移轉與資料庫降級尚未驗證。
