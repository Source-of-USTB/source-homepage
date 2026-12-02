import gallery from '../data/gallery.json';

export interface PhotoCategory {
  id: 'group' | 'activity' | 'single';
  label: string;
  en: string;
  subtitle: string;
  description: string;
  images: typeof gallery.group.images;
}

export const photoCategories: PhotoCategory[] = [
  {
    id: 'group',
    label: gallery.group.label,
    en: gallery.group.en,
    subtitle: '合照 · 团体照',
    description: '索思科技协会历年合照与团体影像。',
    images: gallery.group.images,
  },
  {
    id: 'activity',
    label: gallery.activity.label,
    en: gallery.activity.en,
    subtitle: '活动照',
    description: '社团活动、比赛与现场记录。',
    images: gallery.activity.images,
  },
  {
    id: 'single',
    label: gallery.single.label,
    en: gallery.single.en,
    subtitle: '个人照',
    description: '社团成员的个人影像记录。',
    images: gallery.single.images,
  },
];

export { gallery };
