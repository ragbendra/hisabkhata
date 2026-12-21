import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { api, ApiError } from "../lib/api";
import { useMe } from "../lib/queries";
import PasswordInput from "./PasswordInput";
import { ErrorBox } from "./ui";

/** The owner cannot delete the shop. This sends a request (password and shop name typed again); the platform
 *  admin checks it and deletes. Until then the owner can withdraw it. */
export default function DeleteShopRequest() {
  const { t } = useTranslation();
  const me = useMe();
  const qc = useQueryClient();
  const shopName = me.data?.shop.name ?? "";
  const state = useQuery({ queryKey: ["deletion"], queryFn: () => api<{ requested_at: string | null }>("/account/deletion") });
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const done = () => {
    void qc.invalidateQueries({ queryKey: ["deletion"] });
    void qc.invalidateQueries({ queryKey: ["me"] });
  };
  const send = useMutation({
    mutationFn: () => api("/account/delete-request", { method: "POST", body: { password, confirm_name: name } }),
    onSuccess: () => { setOpen(false); setPassword(""); setName(""); done(); },
  });
  const cancel = useMutation({ mutationFn: () => api("/account/delete-cancel", { method: "POST", body: {} }), onSuccess: done });

  if (state.data?.requested_at) {
    return (
      <div className="card space-y-3 border-l-4 border-l-gold">
        <p className="text-[15px]">{t("delPending")}</p>
        <button className="btn-secondary w-full" disabled={cancel.isPending} onClick={() => cancel.mutate()}>{t("delCancel")}</button>
        {cancel.error && <ErrorBox error={cancel.error} />}
      </div>
    );
  }
  const submit = (e: FormEvent) => { e.preventDefault(); send.mutate(); };
  return (
    <div className="card space-y-3">
      <p className="muted">{t("delHelp")}</p>
      {!open ? (
        <button className="btn-danger w-full" onClick={() => setOpen(true)}>{t("delOpen")}</button>
      ) : (
        <form onSubmit={submit} className="space-y-3">
          <div>
            <label className="label" htmlFor="del-name">{t("delTypeName", { name: shopName })}</label>
            <input id="del-name" className="field" value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" />
          </div>
          <div>
            <label className="label" htmlFor="del-pass">{t("password")}</label>
            <PasswordInput id="del-pass" className="field" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
          </div>
          {send.error && <p role="alert" className="text-sm text-owed">{send.error instanceof ApiError ? send.error.message : t("offlineNoData")}</p>}
          <div className="grid grid-cols-2 gap-2">
            <button type="button" className="btn-secondary" onClick={() => setOpen(false)}>{t("delBack")}</button>
            <button className="btn-danger" disabled={send.isPending || name.trim() !== shopName.trim() || password.length < 1}>{t("delSend")}</button>
          </div>
        </form>
      )}
    </div>
  );
}
