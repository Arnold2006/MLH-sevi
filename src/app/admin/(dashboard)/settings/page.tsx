import { loadSite } from "@/lib/db";
import { getImageAspectRatio } from "@/lib/image-srcset";
import { listMediaFilesAndFolders } from "@/lib/media";
import PageHeader from "@/components/admin/PageHeader";
import SettingsForm from "@/components/admin/SettingsForm";

export default async function AdminSettingsPage() {
  const [site, { files: mediaFiles, folders }] = await Promise.all([
    loadSite(),
    listMediaFilesAndFolders(),
  ]);
  const heroAspect = await getImageAspectRatio(site.heroImage);
  return (
    <>
      <PageHeader
        title="Indstillinger"
        description="Opdatér virksomhedsoplysninger, forsidetekster, billeder og kontaktoplysninger."
      />
      <SettingsForm site={site} mediaFiles={mediaFiles} folders={folders} heroAspect={heroAspect} />
    </>
  );
}
