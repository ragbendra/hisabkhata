import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { useFmt } from "../lib/format";
import { useSuppliers } from "../lib/suppliers";
import { IconChevron } from "./icons";

export function KhataSwitch({ on }: { on: "customers" | "suppliers" }) {
  const { t } = useTranslation();
  const cls = (chosen: boolean) => `seg-btn flex items-center justify-center ${chosen ? "seg-on" : ""}`;
  return (
    <nav className="seg" aria-label={t("navKhata")}>
      <Link to="/" className={cls(on === "customers")} aria-current={on === "customers" ? "page" : undefined}>
        {t("navCustomers")}
      </Link>
      <Link to="/suppliers" className={`${cls(on === "suppliers")} ${on === "suppliers" ? "!text-warn" : ""}`} aria-current={on === "suppliers" ? "page" : undefined}>
        {t("supTitle")}
      </Link>
    </nav>
  );
}

/** Home strip: hidden until there is a supplier. Owner only. */
export function SupplierStrip() {
  const { t } = useTranslation();
  const f = useFmt();
  const { data } = useSuppliers();
  if (!data || data.suppliers.length === 0) return null;
  const owe = parseFloat(data.total_to_pay) > 0;
  return (
    <Link to="/suppliers" className={`card !mt-3 flex items-center justify-between gap-2 font-semibold ${owe ? "bg-warntint text-warn" : ""}`}>
      <span>{owe ? t("supYouOwe", { amount: f.money(data.total_to_pay) }) : t("supAllPaid")}</span>
      <IconChevron size={18} />
    </Link>
  );
}
