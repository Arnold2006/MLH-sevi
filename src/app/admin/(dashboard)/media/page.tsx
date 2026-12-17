import { listMediaWithStatusAndFolders } from "@/lib/media";
import PageHeader from "@/components/admin/PageHeader";
import MediaManagerClient from "@/components/admin/MediaManagerClient";

export default async function AdminMediaPage() {
  const { files, folders } = await listMediaWithStatusAndFolders();
  return (
    <>
      <PageHeader
        title="Mediebibliotek"
        description="Upload én gang, brug overalt. Del billederne ind i mapper, og find dem igen under Ydelser og Indstillinger. Forældreløse filer er billeder i public/uploads som ikke bruges i indstillingerne eller på en ydelse — dem kan du slette med ét klik."
      />
      <MediaManagerClient files={files} folders={folders} />
    </>
  );
}
