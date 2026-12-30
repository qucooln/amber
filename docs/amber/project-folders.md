# 剪辑项目目录 · Edit project folders · 剪輯專案資料夾

[简体中文](#zh-cn) · [English](#en) · [繁體中文](#zh-tw)

<a id="zh-cn"></a>

## 简体中文

项目列表、目录树和「复制路径」使用相对于项目根目录的路径。例如，`./Travel 2026` 指根目录下的 `Travel 2026` 文件夹。请先在电脑上打开项目根目录，再使用复制的路径。

[独立试装版](../../docker/amber/README.md#zh-cn)将安装目录下的 `projects/` 挂载到容器内的 `/projects`。自定义部署请把专用、持久、可写的目录挂载到 `IMMICH_PROJECTS_ROOT` 指定的容器路径。旧部署未设置该变量时仍使用 `/video_cut`。仅更新网页无需移动文件。

### 更换旧部署的项目挂载点

以下步骤适用于保留同一套 Amber 数据库和照片库的挂载调整。请在隔离副本上验证。独立试装版暂不支持直接接入生产数据。

1. 等待导出完成，停止 Amber 服务，备份数据库和整个项目目录。若文件只在旧容器中，先将其复制出来，再重建容器。
2. 保留原有层级、隐藏文件 `.n5-project` 和 `素材清单.csv`。挂载包含所有项目的上级目录，确认容器内目录与 `IMMICH_PROJECTS_ROOT` 一致。请勿将照片库或空目录挂到旧项目的位置。
3. 重启后核对已有项目和副本数。用一份测试素材验证导出，再导出同一素材应提示跳过。若项目显示缺失，先停服，恢复旧挂载及环境变量，再检查目录和权限。

仅复制文件夹无法恢复资产关联和导出历史，这些记录保存在数据库中。

<a id="en"></a>

## English

The project list, folder tree and **Copy path** use paths relative to the project root. Open that root on your computer first. For example, `./Travel 2026` refers to its `Travel 2026` folder.

The [standalone preview](../../docker/amber/README.md#en) mounts the installation's `projects/` directory at `/projects`. For custom deployments, mount a dedicated, persistent, writable directory at the container path specified by `IMMICH_PROJECTS_ROOT`. Older deployments that omit this variable still use `/video_cut`. Updating the web interface alone requires no file moves.

### Changing the mount for an existing deployment

These steps assume the same Amber database and photo library. Rehearse with an isolated copy. The standalone preview does not support connecting production data.

1. Let exports finish, stop Amber and back up the database and the entire project directory. Copy out any files stored only in the old container before recreating it.
2. Preserve the folder hierarchy, hidden `.n5-project` markers and `素材清单.csv` manifests. Mount the parent of all projects and verify that the container path matches `IMMICH_PROJECTS_ROOT`. Avoid mounting the photo library or an empty directory over existing projects.
3. Restart and verify project names and copy counts. Export a test item twice. Amber should skip the second export. If projects appear missing, stop the service and restore the previous mount and environment settings before checking paths and permissions.

The database holds asset links and export history. Copying folders alone cannot restore these records.

<a id="zh-tw"></a>

## 繁體中文

專案清單、資料夾樹狀圖和「複製路徑」使用相對於專案根目錄的路徑。例如，`./Travel 2026` 指根目錄下的 `Travel 2026` 資料夾。請先在電腦上開啟專案根目錄，再使用複製的路徑。

[獨立試裝版](../../docker/amber/README.md#zh-tw)將安裝目錄下的 `projects/` 掛載至容器內的 `/projects`。自訂部署請將專用、持久且可寫入的目錄掛載至 `IMMICH_PROJECTS_ROOT` 指定的容器路徑。舊版部署未設定此變數時仍使用 `/video_cut`。僅更新網頁無需移動檔案。

### 更換舊版部署的專案掛載點

以下步驟適用於沿用同一套 Amber 資料庫和相片庫的掛載調整。請先以隔離的副本驗證。獨立試裝版暫不支援直接連接正式環境的資料。

1. 等待匯出完成，停止 Amber 服務，備份資料庫及整個專案目錄。若檔案僅存放於舊容器，請先將檔案複製出來，再重建容器。
2. 保留原有階層、隱藏檔 `.n5-project` 和 `素材清单.csv`。掛載包含所有專案的上層目錄，確認容器內的路徑與 `IMMICH_PROJECTS_ROOT` 一致。請勿將相片庫或空目錄掛載至舊專案的位置。
3. 重新啟動後核對既有專案及副本數量。以測試素材驗證匯出，再次匯出同一份素材時應會略過。若顯示找不到專案，請先停止服務並還原舊掛載與環境變數，再檢查目錄及權限。

只複製資料夾無法還原素材關聯和匯出歷程，這些紀錄保存在資料庫中。
