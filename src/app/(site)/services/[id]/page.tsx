import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { loadServices, loadSite } from "@/lib/db";
import { PageBand } from "@/components/ui";
import CtaBanner from "@/components/site/CtaBanner";
import { getImageSrcSet } from "@/lib/image-srcset";
import { IMAGE_SIZES } from "@/lib/image-variants";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const services = await loadServices();
  const service = services.find((s) => s.id === id);
  return { title: service ? service.title : "Ydelse" };
}

export default async function ServiceDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const [site, services] = await Promise.all([loadSite(), loadServices()]);
  const service = services.find((s) => s.id === id);
  if (!service) notFound();

  const [mainSrcSet, gallery] = await Promise.all([
    service.image ? getImageSrcSet(service.image) : Promise.resolve(undefined),
    Promise.all(
      service.gallery.map(async (src) => ({
        src,
        srcSet: await getImageSrcSet(src),
      }))
    ),
  ]);

  return (
    <>
      <PageBand
        eyebrow="Ydelse"
        title={service.title}
        description="Se hvad opgaven omfatter, og billeder fra tidligere arbejde."
      />

      <section className="bg-white py-16 sm:py-20">
        <div className="container-x">
          <Link
            href="/services"
            className="text-sm font-semibold text-amber-600 hover:text-amber-700"
          >
            ← Alle ydelser
          </Link>

          <div
            className={`mt-8 grid items-start gap-10 ${
              service.image ? "lg:grid-cols-2" : ""
            }`}
          >
            <div className="max-w-3xl">
              <p className="text-lg leading-8 whitespace-pre-line text-slate-700">
                {service.description}
              </p>
              <div className="mt-8 flex flex-wrap items-center gap-4 rounded-2xl bg-slate-50 p-6 ring-1 ring-slate-100 ring-inset">
                <div>
                  <p className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
                    Pris
                  </p>
                  <p className="mt-1 text-lg font-bold text-slate-900">
                    {service.rate}
                  </p>
                </div>
                <Link href="/contact" className="btn btn-primary ml-auto">
                  Få et tilbud
                </Link>
              </div>
            </div>

            {service.image ? (
              <div>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={service.image}
                  srcSet={mainSrcSet}
                  sizes={mainSrcSet ? IMAGE_SIZES.detail : undefined}
                  alt={service.title}
                  className="aspect-[4/3] w-full rounded-2xl object-cover shadow-lg"
                />
              </div>
            ) : null}
          </div>

          {service.gallery.length > 0 ? (
            <div className="mt-16 border-t border-slate-100 pt-12">
              <h2 className="text-2xl font-bold tracking-tight text-slate-900">
                Billeder fra udførte opgaver
              </h2>
              <p className="mt-2 text-sm text-slate-500">
                Et udvalg af opgaver, jeg har løst.
              </p>
              <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {gallery.map(({ src, srcSet }, i) => (
                  <a
                    key={`${src}-${i}`}
                    href={src}
                    target="_blank"
                    rel="noreferrer"
                    className="group overflow-hidden rounded-xl bg-slate-100"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={src}
                      srcSet={srcSet}
                      sizes={srcSet ? IMAGE_SIZES.gallery : undefined}
                      alt={`${service.title} – udført opgave ${i + 1}`}
                      loading="lazy"
                      className="aspect-[4/3] w-full object-cover transition duration-300 group-hover:scale-105"
                    />
                  </a>
                ))}
              </div>
            </div>
          ) : null}
        </div>
      </section>

      <CtaBanner site={site} />
    </>
  );
}
