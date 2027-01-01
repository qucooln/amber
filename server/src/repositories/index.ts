import { N5BadgesRepository } from 'src/n5/badges/badges.repository.js';
import { N5CollectionRepository } from 'src/n5/collection/collection.repository.js';
import { N5ColorTagRepository } from 'src/n5/color/color-tags.repository.js';
import { N5ColorRepository } from 'src/n5/color/color.repository.js';
import { N5FootageRepository } from 'src/n5/footage/footage.repository.js';
import { N5ImportRepository } from 'src/n5/import/import.repository.js';
import { N5AssetFilesRepository } from 'src/n5/info/asset-files.repository.js';
import { N5AssetInfoRepository } from 'src/n5/info/asset-info.repository.js';
import { N5LensRepository } from 'src/n5/lens/lens.repository.js';
import { N5CameraTimeRepository } from 'src/n5/library/camera-time.repository.js';
import { N5LibraryFilterRepository } from 'src/n5/library/library-filter.repository.js';
import { N5LibrarySetRepository } from 'src/n5/library/library-set.repository.js';
import { N5LiveFrameRepository } from 'src/n5/live/live-frame.repository.js';
import { N5MigrateRepository } from 'src/n5/migrate/migrate.repository.js';
import { N5FootageLock } from 'src/n5/organize/footage-lock.js';
import { N5OrganizeRepository } from 'src/n5/organize/organize.repository.js';
import { N5ProjectRepository } from 'src/n5/project/project.repository.js';
import { N5SpaceRepository } from 'src/n5/space.repository.js';
import { N5ViewerRepository } from 'src/n5/viewer/viewer.repository.js';
import { AccessRepository } from 'src/repositories/access.repository.js';
import { ActivityRepository } from 'src/repositories/activity.repository.js';
import { AlbumUserRepository } from 'src/repositories/album-user.repository.js';
import { AlbumRepository } from 'src/repositories/album.repository.js';
import { ApiKeyRepository } from 'src/repositories/api-key.repository.js';
import { AppRepository } from 'src/repositories/app.repository.js';
import { AppriseRepository } from 'src/repositories/apprise.repository.js';
import { AssetEditRepository } from 'src/repositories/asset-edit.repository.js';
import { AssetFileRepository } from 'src/repositories/asset-file.repository.js';
import { AssetJobRepository } from 'src/repositories/asset-job.repository.js';
import { AssetUploadRepository } from 'src/repositories/asset-upload.repository.js';
import { AssetRepository } from 'src/repositories/asset.repository.js';
import { AuthChallengeRepository } from 'src/repositories/auth-challenge.repository.js';
import { ClusterGroupRepository } from 'src/repositories/cluster-group.repository.js';
import { ConfigRepository } from 'src/repositories/config.repository.js';
import { CronRepository } from 'src/repositories/cron.repository.js';
import { CryptoRepository } from 'src/repositories/crypto.repository.js';
import { DatabaseRepository } from 'src/repositories/database.repository.js';
import { DownloadRepository } from 'src/repositories/download.repository.js';
import { DuplicateRepository } from 'src/repositories/duplicate.repository.js';
import { EmailRepository } from 'src/repositories/email.repository.js';
import { EventRepository } from 'src/repositories/event.repository.js';
import { IntegrityRepository } from 'src/repositories/integrity.repository.js';
import { JobRepository } from 'src/repositories/job.repository.js';
import { LibraryRepository } from 'src/repositories/library.repository.js';
import { LockRepository } from 'src/repositories/lock.repository.js';
import { LoggingRepository } from 'src/repositories/logging.repository.js';
import { MachineLearningRepository } from 'src/repositories/machine-learning.repository.js';
import { MapRepository } from 'src/repositories/map.repository.js';
import { MediaRepository } from 'src/repositories/media.repository.js';
import { MemoryRepository } from 'src/repositories/memory.repository.js';
import { MetadataRepository } from 'src/repositories/metadata.repository.js';
import { MoveRepository } from 'src/repositories/move.repository.js';
import { NotificationRepository } from 'src/repositories/notification.repository.js';
import { OAuthRepository } from 'src/repositories/oauth.repository.js';
import { OcrRepository } from 'src/repositories/ocr.repository.js';
import { PartnerRepository } from 'src/repositories/partner.repository.js';
import { PasskeyRepository } from 'src/repositories/passkey.repository.js';
import { PersonUserRepository } from 'src/repositories/person-user.repository.js';
import { PersonRepository } from 'src/repositories/person.repository.js';
import { PluginRepository } from 'src/repositories/plugin.repository.js';
import { ProcessRepository } from 'src/repositories/process.repository.js';
import { ResourceRepository } from 'src/repositories/resource.repository.js';
import { SearchRepository } from 'src/repositories/search.repository.js';
import { ServerInfoRepository } from 'src/repositories/server-info.repository.js';
import { SessionRepository } from 'src/repositories/session.repository.js';
import { SharedLinkAssetRepository } from 'src/repositories/shared-link-asset.repository.js';
import { SharedLinkRepository } from 'src/repositories/shared-link.repository.js';
import { StackRepository } from 'src/repositories/stack.repository.js';
import { StorageRepository } from 'src/repositories/storage.repository.js';
import { SyncCheckpointRepository } from 'src/repositories/sync-checkpoint.repository.js';
import { SyncRepository } from 'src/repositories/sync.repository.js';
import { SystemMetadataRepository } from 'src/repositories/system-metadata.repository.js';
import { TagRepository } from 'src/repositories/tag.repository.js';
import { TelemetryRepository } from 'src/repositories/telemetry.repository.js';
import { TrashRepository } from 'src/repositories/trash.repository.js';
import { UserRepository } from 'src/repositories/user.repository.js';
import { VersionHistoryRepository } from 'src/repositories/version-history.repository.js';
import { VideoStreamRepository } from 'src/repositories/video-stream.repository.js';
import { ViewRepository } from 'src/repositories/view-repository.js';
import { WebAuthnRepository } from 'src/repositories/webauthn.repository.js';
import { WebsocketRepository } from 'src/repositories/websocket.repository.js';
import { WorkflowRepository } from 'src/repositories/workflow.repository.js';

export const repositories = [
  N5BadgesRepository, // n5
  N5CollectionRepository, // n5
  N5ImportRepository, // n5
  N5LiveFrameRepository, // n5
  N5ColorRepository, // n5
  N5ColorTagRepository, // n5
  N5FootageRepository, // n5
  N5FootageLock, // n5
  N5OrganizeRepository, // n5
  N5ProjectRepository, // n5
  N5CameraTimeRepository, // n5
  N5AssetInfoRepository, // n5
  N5AssetFilesRepository, // n5
  N5ViewerRepository,
  N5LensRepository, // n5
  N5LibraryFilterRepository, // n5
  N5LibrarySetRepository, // n5
  N5MigrateRepository, // n5
  N5SpaceRepository, // n5
  AccessRepository,
  ActivityRepository,
  AlbumRepository,
  AlbumUserRepository,
  ApiKeyRepository,
  AppRepository,
  AppriseRepository,
  AssetRepository,
  AssetEditRepository,
  AssetFileRepository,
  AssetJobRepository,
  AssetUploadRepository,
  AuthChallengeRepository,
  ConfigRepository,
  CronRepository,
  CryptoRepository,
  DatabaseRepository,
  DownloadRepository,
  DuplicateRepository,
  EmailRepository,
  EventRepository,
  IntegrityRepository,
  JobRepository,
  LibraryRepository,
  LockRepository,
  LoggingRepository,
  MachineLearningRepository,
  MapRepository,
  MediaRepository,
  MemoryRepository,
  MetadataRepository,
  MoveRepository,
  NotificationRepository,
  OAuthRepository,
  OcrRepository,
  ClusterGroupRepository,
  PartnerRepository,
  PasskeyRepository,
  PersonRepository,
  PersonUserRepository,
  PluginRepository,
  ProcessRepository,
  ResourceRepository,
  SearchRepository,
  SessionRepository,
  ServerInfoRepository,
  SharedLinkRepository,
  SharedLinkAssetRepository,
  StackRepository,
  StorageRepository,
  SyncRepository,
  SyncCheckpointRepository,
  SystemMetadataRepository,
  TagRepository,
  TelemetryRepository,
  TrashRepository,
  UserRepository,
  ViewRepository,
  VersionHistoryRepository,
  VideoStreamRepository,
  WebAuthnRepository,
  WebsocketRepository,
  WorkflowRepository,
];
