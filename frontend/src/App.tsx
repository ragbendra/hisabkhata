import { lazy, Suspense, useEffect, useState } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import Layout from "./components/Layout";
import { Spinner } from "./components/ui";
import CustomerPage from "./pages/Customer";
import KhataPage from "./pages/Khata";
import LoginPage, { ResetPage } from "./pages/Login";
import NewEntryPage from "./pages/NewEntry";
import SalesPage from "./pages/Sales";
import SettingsPage from "./pages/Settings";
import { ApiError } from "./lib/api";
import { useMe } from "./lib/queries";

const AdminApp = lazy(() => import("./pages/admin/AdminApp"));
const RequestAccessPage = lazy(() => import("./pages/RequestAccess"));
const LegalPage = lazy(() => import("./pages/Legal"));
const JoinPage = lazy(() => import("./pages/Join"));
const SignUpPage = lazy(() => import("./pages/SignUp"));
const CustomersPage = lazy(() => import("./pages/Customers"));
const VerifyEmailPage = lazy(() => import("./pages/VerifyEmail"));
const ArchivedPage = lazy(() => import("./pages/Archived"));
const BillingPage = lazy(() => import("./pages/Billing"));
const SuppliersPage = lazy(() => import("./pages/Suppliers"));
const SupplierPage = lazy(() => import("./pages/Supplier"));
const SupplierBillPage = lazy(() => import("./pages/SupplierBill"));
const SupplierPaymentPage = lazy(() => import("./pages/SupplierPayment"));
const BillShelfPage = lazy(() => import("./pages/BillShelf"));
const BillPhotosPage = lazy(() => import("./pages/BillPhotos"));

// First path words of the shop app. Any other first word might be the secret admin address, so the server is asked.
const SHOP_PATHS = new Set(["reset", "request-access", "join", "signup", "verify-email", "customers", "entry", "customer", "sales", "archived", "suppliers", "settings", "plan", "terms", "privacy"]);
const doorAnswers = new Map<string, boolean>();

/** true = admin page, false = shop app, null = still asking. The installed app serves its own stored home page
 *  for every address, so a marker added by the server cannot be relied on; this question can. */
function useAdminDoor(pathname: string): boolean | null {
  const word = pathname.split("/")[1] ?? "";
  const marked = Boolean(document.querySelector('meta[name="hisab-admin"]')) || (import.meta.env.DEV && word === "admin");
  const skip = marked || word === "" || SHOP_PATHS.has(word);
  const [answer, setAnswer] = useState<boolean | null>(doorAnswers.get(word) ?? null);
  useEffect(() => {
    if (skip || doorAnswers.has(word)) return;
    let live = true;
    fetch(`/api/public/admin-door?slug=${encodeURIComponent(word)}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((j: { admin?: boolean }) => {
        doorAnswers.set(word, Boolean(j.admin));
        if (live) setAnswer(Boolean(j.admin));
      })
      .catch(() => live && setAnswer(false)); // offline: show the normal app
    return () => {
      live = false;
    };
  }, [word, skip]);
  if (marked) return true;
  if (skip) return false;
  return doorAnswers.get(word) ?? answer;
}

export default function App() {
  const me = useMe();
  const { t } = useTranslation();
  const { pathname } = useLocation();

  // The server adds this marker only on the secret admin address (FK_ADMIN_PATH), and only to allowed IPs.
  const door = useAdminDoor(pathname);
  if (door === null) return <Spinner />;
  if (door) {
    return (
      <Suspense fallback={<Spinner />}>
        <AdminApp />
      </Suspense>
    );
  }

  if (me.isLoading && !me.isError) return <Spinner />;

  if (!me.data) {
    const unreachable = me.error && !(me.error instanceof ApiError);
    return (
      <Suspense fallback={<Spinner />}>
        <Routes>
          <Route path="/terms" element={<LegalPage kind="terms" />} />
          <Route path="/privacy" element={<LegalPage kind="privacy" />} />
          <Route path="/reset" element={<ResetPage />} />
          <Route path="/request-access" element={<RequestAccessPage />} />
          <Route path="/join" element={<JoinPage />} />
          <Route path="/signup" element={<SignUpPage />} />
          <Route path="/verify-email" element={<VerifyEmailPage />} />
          <Route path="*" element={<LoginPage offlineNotice={unreachable ? t("offlineLogin") : undefined} />} />
        </Routes>
      </Suspense>
    );
  }

  const owner = me.data.role === "owner";
  return (
    <Suspense fallback={<Spinner />}>
      <Routes>
        <Route path="/verify-email" element={<VerifyEmailPage />} />
        <Route path="/terms" element={<LegalPage kind="terms" />} />
        <Route path="/privacy" element={<LegalPage kind="privacy" />} />
        <Route element={<Layout />}>
          <Route path="/" element={<KhataPage />} />
          <Route path="/customers" element={<CustomersPage />} />
          <Route path="/entry" element={<NewEntryPage />} />
          <Route path="/customer/:id" element={<CustomerPage />} />
          <Route path="/sales" element={<SalesPage />} />
          <Route path="/suppliers/shelf" element={owner ? <BillShelfPage /> : <Navigate to="/" replace />} />
          <Route path="/suppliers/bills/:billId/photos" element={owner ? <BillPhotosPage /> : <Navigate to="/" replace />} />
          <Route path="/suppliers/:id/pay" element={owner ? <SupplierPaymentPage /> : <Navigate to="/" replace />} />
          <Route path="/suppliers/:id/payments/:paymentId" element={owner ? <SupplierPaymentPage /> : <Navigate to="/" replace />} />
          <Route path="/suppliers/bills/new" element={owner ? <SupplierBillPage key="new" /> : <Navigate to="/" replace />} />
          <Route path="/suppliers/bills/:billId" element={owner ? <SupplierBillPage /> : <Navigate to="/" replace />} />
          <Route path="/suppliers" element={owner ? <SuppliersPage /> : <Navigate to="/" replace />} />
          <Route path="/suppliers/:id" element={owner ? <SupplierPage /> : <Navigate to="/" replace />} />
          <Route path="/archived" element={owner ? <ArchivedPage /> : <Navigate to="/" replace />} />
          <Route path="/settings" element={owner ? <SettingsPage /> : <Navigate to="/" replace />} />
          <Route path="/plan" element={owner ? <BillingPage /> : <Navigate to="/" replace />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </Suspense>
  );
}
