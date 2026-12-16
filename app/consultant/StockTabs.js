import Link from "next/link";
import styles from "./consultant.module.css";
import { path } from "./kits-chogan/model.mjs";

export default function StockTabs({ kits = false }) {
  const stock = kits ? "/consultant/stock-equipe" : "";
  return <nav className={styles.orderActions} aria-label="Sections du stock">
    <Link className={styles.crmAction} href={stock + "#mon-stock"}>Mon stock</Link>
    <Link className={styles.crmAction} href={stock + "#stock-equipe"}>Stock partagé</Link>
    <Link className={styles.crmAction} href={path} aria-current={kits ? "page" : undefined}
      style={kits ? { background: "#5833ac", color: "white" } : undefined}>Kits Chogan</Link>
    <Link className={styles.crmAction} href={stock + "#demandes"}>Mes demandes</Link>
  </nav>;
}
