import { notFound, redirect } from "next/navigation";
import { requireActiveUser } from "../../../lib/auth/active-user";
import { hostUuid } from "../../../lib/crm/hosts.mjs";
import { inspirationsPath } from "../../../lib/public-catalogue/inspirations";
import { cataloguePath, publicCatalogue } from "../../../lib/public-catalogue/server";
import { catalogueVisualPath, catalogueVisualUrl, imageUrl, importedPhoto } from "../../../lib/public-catalogue/visuals.mjs";
import { createServerSupabase } from "../../../lib/supabase/server";
import Storefront from "./Storefront";
import styles from "./catalogue.module.css";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "Catalogue Chogan · TESAMI",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

const productFields = "id,reference,category,title,format,description,notes,photo_url,photo_alt,unit_cents,available";

function previewProduct({ draft_photo_path, source_note, visible, verified, ...product }) {
  if (visible && verified) return { ...product, preview_label: "Publiée" };

  const finalPhoto = imageUrl(product.photo_url)?.href;
  if (draft_photo_path && (!finalPhoto || finalPhoto === catalogueVisualUrl(product.id))) {
    return { ...product, photo_url: catalogueVisualPath(product.id), preview_label: "Brouillon · visuel proposé" };
  }
  if (finalPhoto) return { ...product, photo_url: finalPhoto, preview_label: "Brouillon · visuel à valider" };

  const sourcePhoto = importedPhoto(source_note);
  return { ...product, photo_url: sourcePhoto, preview_label: sourcePhoto ? "Brouillon · visuel source" : "Brouillon" };
}

export default async function Page({ params, searchParams }) {
  const { id } = await params;
  const { contexte, apercu, via } = await searchParams;
  const token = contexte ?? null;
  const preview = apercu === "1";
  if (preview) {
    if (!hostUuid.test(id)) notFound();
    const access = await requireActiveUser(await createServerSupabase());
    if (access.status === 401) redirect("/login?" + new URLSearchParams({ next: cataloguePath(id) + "?apercu=1" }));
    if (!access.ok || !access.profile.is_admin) notFound();
  }
  const catalogue = await publicCatalogue(id, token);
  if (!catalogue) notFound();

  const products = [];
  const pageSize = 500;
  for (let offset = 0; ; offset += pageSize) {
    let query = catalogue.db.from("public_catalogue_products")
      .select(preview ? productFields + ",draft_photo_path,source_note,visible,verified" : productFields)
      .order("id").range(offset, offset + pageSize - 1);
    if (!preview) query = query.eq("visible", true).eq("verified", true);
    const { data, error } = await query;
    if (error) throw error;
    products.push(...(preview ? data.map(previewProduct) : data));
    if (data.length < pageSize) break;
  }

  const { seller, contact, context } = catalogue;
  return <main className={styles.store}>
    {preview && <div className={styles.previewNotice}>
      <strong>Aperçu privé</strong> · {products.length} fiches
      <a href={cataloguePath(id, token)}>Ouvrir la vitrine publique</a>
    </div>}
    <div className={styles.previewNotice}>
      <a href={inspirationsPath(id)}>Demander l’accès au catalogue privé</a>
    </div>
    <Storefront key={JSON.stringify([id, token, preview])} id={id} token={token} products={products} preview={preview} viaQr={via === "qr"}
      name={catalogue.name} consultant={seller.name} context={context?.kind} />
    <footer id="contact" className={styles.footer}>
      <div className={styles.footerInner}>
        <div>
          <h2>Contacter {seller.name}</h2>
          {contact.business && <p>{contact.business}</p>}
        </div>
        <div className={styles.footerLinks}>
          <a href={"mailto:" + encodeURIComponent(contact.email)}>{contact.email}</a>
          {contact.phone && <a href={"tel:" + contact.phone.replace(/[^+0-9]/g, "")}>{contact.phone}</a>}
        </div>
      </div>
    </footer>
  </main>;
}
