import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import CratesBadge from "./CratesBadge";
import { initial } from "./icons";
import { Balance } from "./ui";

export default function CustomerRow({ id, name, sub, balance, pending, crates, status }: { id: string; name: string; sub: string; balance: string; pending?: boolean; crates?: number; status?: string }) {
  const { t } = useTranslation();
  return (
    <Link to={`/customer/${id}`} className="flex min-h-[64px] items-center gap-3 px-4 py-2.5">
      <span className="avatar">{initial(name)}</span>
      <span className="min-w-0 flex-1">
        <span className="block truncate font-semibold">
          {name}
          {pending && <span className="ml-2 rounded-full bg-warntint px-2 py-0.5 text-xs font-medium text-warn">{t("notSentYet")}</span>}
        </span>
        <span className="block truncate text-[13px] text-muted">{sub}</span>
      </span>
      <span className="shrink-0 text-right">
        <Balance value={balance} />
        {status && <span className="block text-xs font-medium text-muted">{status}</span>}
        <CratesBadge crates={crates} compact className="mt-0.5" />
      </span>
    </Link>
  );
}
