import { revalidatePath } from "next/cache";

export function revalidateMediaViews(): void {
  revalidatePath("/admin/media", "page");
  revalidatePath("/admin/services", "page");
  revalidatePath("/admin/settings", "page");
}

export function revalidateServiceViews(): void {
  revalidatePath("/admin/services");
  revalidatePath("/", "layout");
}

export function revalidateMessageViews(): void {
  revalidatePath("/admin", "layout");
  revalidatePath("/", "layout");
}
