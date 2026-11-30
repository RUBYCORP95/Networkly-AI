import { careScene } from "../../../lib/public-catalogue/visuals.mjs";
import styles from "./catalogue.module.css";

export default function ProductPhoto({ product, lazy }) {
  if (!product.photo_url) return <span className={styles.missingPhoto}>Sans visuel</span>;

  const image = <img src={product.photo_url} alt={product.photo_alt || product.title}
    loading={lazy ? "lazy" : undefined} referrerPolicy="no-referrer" />;
  const scene = careScene(product);

  return scene ? <span className={styles.carePhoto} data-care-scene={scene}
    style={{ "--care-scene": "url(/catalogue-assets/soins/" + scene + ".webp)" }}>{image}</span> : image;
}
