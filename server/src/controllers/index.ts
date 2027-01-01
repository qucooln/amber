import { ActivityController } from 'src/controllers/activity.controller.js';
import { AlbumController } from 'src/controllers/album.controller.js';
import { ApiKeyController } from 'src/controllers/api-key.controller.js';
import { AppController } from 'src/controllers/app.controller.js';
import { AssetFilesController } from 'src/controllers/asset-file.controller.js';
import { AssetMediaController } from 'src/controllers/asset-media.controller.js';
import { AssetUploadController } from 'src/controllers/asset-upload.controller.js';
import { AssetController } from 'src/controllers/asset.controller.js';
import { AuthAdminController } from 'src/controllers/auth-admin.controller.js';
import { AuthController } from 'src/controllers/auth.controller.js';
import { ClusterGroupController } from 'src/controllers/cluster-group.controller.js';
import { ConfigAdminController } from 'src/controllers/config-admin.controller.js';
import { ConfigPublicController } from 'src/controllers/config-public.controller.js';
import { ConfigUserController } from 'src/controllers/config-user.controller.js';
import { DatabaseBackupController } from 'src/controllers/database-backup.controller.js';
import { DownloadController } from 'src/controllers/download.controller.js';
import { DuplicateController } from 'src/controllers/duplicate.controller.js';
import { FaceController } from 'src/controllers/face.controller.js';
import { IntegrityAdminController } from 'src/controllers/integrity-admin.controller.js';
import { JobController } from 'src/controllers/job.controller.js';
import { LibraryController } from 'src/controllers/library.controller.js';
import { MaintenanceController } from 'src/controllers/maintenance.controller.js';
import { MapController } from 'src/controllers/map.controller.js';
import { MemoryController } from 'src/controllers/memory.controller.js';
import { NotificationAdminController } from 'src/controllers/notification-admin.controller.js';
import { NotificationController } from 'src/controllers/notification.controller.js';
import { OAuthController } from 'src/controllers/oauth.controller.js';
import { PartnerController } from 'src/controllers/partner.controller.js';
import { PasskeyController } from 'src/controllers/passkey.controller.js';
import { PersonController } from 'src/controllers/person.controller.js';
import { PluginController } from 'src/controllers/plugin.controller.js';
import { QueueController } from 'src/controllers/queue.controller.js';
import { SearchController } from 'src/controllers/search.controller.js';
import { ServerController } from 'src/controllers/server.controller.js';
import { SessionController } from 'src/controllers/session.controller.js';
import { SharedLinkController } from 'src/controllers/shared-link.controller.js';
import { StackController } from 'src/controllers/stack.controller.js';
import { SyncController } from 'src/controllers/sync.controller.js';
import { SystemConfigController } from 'src/controllers/system-config.controller.js';
import { SystemMetadataController } from 'src/controllers/system-metadata.controller.js';
import { TagController } from 'src/controllers/tag.controller.js';
import { TimelineController } from 'src/controllers/timeline.controller.js';
import { TrashController } from 'src/controllers/trash.controller.js';
import { UserAdminController } from 'src/controllers/user-admin.controller.js';
import { UserController } from 'src/controllers/user.controller.js';
import { VideoStreamController } from 'src/controllers/video-stream.controller.js';
import { ViewController } from 'src/controllers/view.controller.js';
import { WorkflowController } from 'src/controllers/workflow.controller.js';
import { AlbumOrderController } from 'src/n5/album-order.controller.js';
import { N5BadgesController } from 'src/n5/badges/badges.controller.js';
import { N5CollectionController } from 'src/n5/collection/collection.controller.js';
import { N5ColorController } from 'src/n5/color/color.controller.js';
import { CullController } from 'src/n5/cull/cull.controller.js';
import { N5FootageController } from 'src/n5/footage/footage.controller.js';
import { N5ImportController } from 'src/n5/import/import.controller.js';
import { N5AssetInfoController } from 'src/n5/info/asset-info.controller.js';
import { N5StatusController } from 'src/n5/info/status.controller.js';
import { N5LensController } from 'src/n5/lens/lens.controller.js';
import { N5LibraryFilterController } from 'src/n5/library/library-filter.controller.js';
import { N5LibrarySetController } from 'src/n5/library/library-set.controller.js';
import { N5LiveController } from 'src/n5/live/live.controller.js';
import { N5MigrateController } from 'src/n5/migrate/migrate.controller.js';
import { N5NetworkController } from 'src/n5/network/network.controller.js';
import { N5OrganizeController } from 'src/n5/organize/organize.controller.js';
import { N5ProjectController } from 'src/n5/project/project.controller.js';
import { UserSettingsController } from 'src/n5/settings/settings.controller.js';
import { N5SpaceController } from 'src/n5/space.controller.js';
import { N5TimelineController } from 'src/n5/timeline/timeline.controller.js';
import { N5ViewerController } from 'src/n5/viewer/viewer.controller.js';

export const controllers = [
  ApiKeyController,
  ActivityController,
  AlbumController,
  AppController,
  AssetController,
  AssetFilesController,
  AssetMediaController,
  AssetUploadController,
  AuthController,
  AuthAdminController,
  ClusterGroupController,
  ConfigUserController,
  ConfigAdminController,
  ConfigPublicController,
  DatabaseBackupController,
  DownloadController,
  DuplicateController,
  FaceController,
  IntegrityAdminController,
  JobController,
  LibraryController,
  MaintenanceController,
  MapController,
  MemoryController,
  NotificationController,
  NotificationAdminController,
  OAuthController,
  PartnerController,
  PasskeyController,
  PersonController,
  PluginController,
  QueueController,
  SearchController,
  ServerController,
  SessionController,
  SharedLinkController,
  StackController,
  SyncController,
  SystemConfigController,
  SystemMetadataController,
  AlbumOrderController, // n5
  UserSettingsController, // n5
  CullController, // n5
  N5BadgesController, // n5
  N5CollectionController, // n5
  N5ImportController, // n5
  N5LiveController, // n5
  N5AssetInfoController, // n5
  N5ViewerController,
  N5LensController, // n5
  N5NetworkController, // n5
  N5StatusController, // n5
  N5LibraryFilterController, // n5
  N5LibrarySetController, // n5
  N5TimelineController, // n5
  N5ColorController, // n5
  N5FootageController, // n5
  N5OrganizeController, // n5
  N5ProjectController, // n5
  N5MigrateController, // n5
  N5SpaceController, // n5
  TagController,
  TimelineController,
  TrashController,
  UserAdminController,
  UserController,
  VideoStreamController,
  ViewController,
  WorkflowController,
];
