import { cataloguePhotoScene } from "../../../lib/public-catalogue/visuals.mjs";
import styles from "./catalogue.module.css";

const framedCategories = new Set(["maquillage", "bien-etre", "entretien"]);

export default function ProductPhoto({ product, lazy }) {
  if (!product.photo_url) return <span className={styles.missingPhoto}>Sans visuel</span>;

  const image = <img src={product.photo_url} alt={product.photo_alt || product.title}
    loading={lazy ? "lazy" : undefined} referrerPolicy="no-referrer" />;
  const scene = cataloguePhotoScene(product);

  return scene ? <span className={styles.productScene} data-catalogue-scene={scene}
    data-framed-photo={framedCategories.has(product.category) ? "" : undefined}
    style={{ "--product-scene": "url(/catalogue-assets/decors/" + scene + ".webp)" }}>{image}</span> : image;
}
