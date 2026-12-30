import type { N5Message } from '../i18n.ts';
import { NO_COLLECTION, UNKNOWN_CAMERA, UNKNOWN_VALUE, type FilterKey, type FootageColor } from './footage-filter.ts';

type Translate = (key: N5Message, values?: Record<string, string | number>) => string;

export const filterLabel = (t: Translate, key: FilterKey) => t(`n5_footage_filter_${key}` as N5Message);

export const colorLabel = (t: Translate, color: FootageColor) =>
  t(`n5_footage_color_${color.replaceAll('-', '_')}` as N5Message);

const RESOLUTION_LABELS: Record<string, string> = { '4k': '4K', '2.7k': '2.7K', '1080p': '1080p', '720p': '720p' };

// what a filter choice reads like in the menu and on the chip
export const valueLabel = (t: Translate, key: FilterKey, value: string, collectionNames: Map<string, string>) => {
  if (value === UNKNOWN_VALUE && ['resolution', 'fps', 'duration'].includes(key)) {
    return t('n5_filter_unknown');
  }
  switch (key) {
    case 'camera': {
      return value === UNKNOWN_CAMERA ? t('n5_footage_camera_unknown') : value;
    }
    case 'resolution': {
      return RESOLUTION_LABELS[value] ?? t('n5_footage_resolution_lower');
    }
    case 'fps': {
      return t('n5_footage_fps', { fps: value });
    }
    case 'color': {
      return colorLabel(t, value as FootageColor);
    }
    case 'duration': {
      return t(`n5_footage_duration_${value}` as N5Message);
    }
    case 'rating': {
      return value === 'none' ? t('n5_footage_rating_none') : t('n5_footage_rating_at_least', { stars: value });
    }
    case 'collection': {
      return value === NO_COLLECTION ? t('n5_footage_collection_none') : (collectionNames.get(value) ?? value);
    }
    case 'folder': {
      return value === '' ? t('n5_footage_folder_root') : value;
    }
    case 'month': {
      const [year, month] = value.split('-', 2);
      return t('n5_footage_month', { year, month: Number(month) });
    }
  }
};
