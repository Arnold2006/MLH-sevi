import { ImageIcon } from "@/components/icons";

export default function ServiceCardMedia({
  image,
  title,
}: {
  image: string;
  title: string;
}) {
  return (
    <div className="relative aspect-[4/3] w-full overflow-hidden bg-slate-100">
      {image ? (
        /* eslint-disable-next-line @next/next/no-img-element */
        <img
          src={image}
          alt={title}
          loading="lazy"
          className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
        />
      ) : (
        <span className="flex h-full w-full items-center justify-center text-slate-300">
          <ImageIcon className="h-8 w-8" aria-hidden />
        </span>
      )}
    </div>
  );
}
