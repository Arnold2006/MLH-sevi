export interface SiteSettings {
  businessName: string;
  tagline: string;
  phone: string;
  email: string;
  serviceArea: string;
  hours: string;
  heroBadge: string;
  heroHeadline: string;
  heroSubtext: string;
  heroImage: string;
  heroImagePosition: string;
  aboutHeadline: string;
  aboutText: string;
  aboutImage: string;
  aboutImagePosition: string;
  homeWhyTitle: string;
  homeWhyBullets: string;
  statYears: string;
  statJobs: string;
  ctaHeadline: string;
  ctaText: string;
}

export interface Service {
  id: string;
  order: number;
  title: string;
  description: string;
  rate: string;
  image: string;
  gallery: string[];
}

export interface MediaFolder {
  id: string;
  name: string;
  createdAt: string;
}

export interface MediaLibrary {
  folders: MediaFolder[];
  assignments: Record<string, string>;
}

export interface MediaPickerFile {
  filename: string;
  path: string;
  used?: boolean;
  folderId?: string | null;
}

export interface MediaItem extends MediaPickerFile {
  size: number;
  mtime: string;
  used: boolean;
  folderId: string | null;
}

export interface ContactMessage {
  id: string;
  name: string;
  email: string;
  phone: string;
  message: string;
  createdAt: string;
  read: boolean;
}
