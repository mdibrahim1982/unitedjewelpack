import { useEffect, useState } from "react";
import Header from "./components/Header";
import FolderGrid from "./components/FolderGrid";
import PhotoGrid from "./components/PhotoGrid";
import AdminLogin from "./components/AdminLogin";
import AdminDashboard from "./components/AdminDashboard";
import SalesRepLogin from "./components/SalesRepLogin";
import CustomerLogin from "./components/CustomerLogin";
import SalesRepDashboard from "./components/SalesRepDashboard";
import Footer from "./components/Footer";
import UpdateBanner from "./components/UpdateBanner";
import HandedOver from "./components/HandedOver";
import SessionLockGuard from "./components/SessionLockGuard";
import { announceOrderLink, listenOrderLinks } from "./adminLinkSync";
import WhatsAppFloat from "./components/WhatsAppFloat";
import BackToTopFloat from "./components/BackToTopFloat";
import CartFloat from "./components/CartFloat";
import CartModal from "./components/CartModal";
import { LanguageProvider } from "./i18n";
import { AuthProvider, useAuth } from "./auth";
import { SalesRepAuthProvider, useSalesRepAuth } from "./salesRepAuth";
import { PhotoStoreProvider, usePhotoStore } from "./photoStore";
import { CartProvider } from "./cartStore";
import { OrdersProvider } from "./ordersStore";
import { RemoteInventoryProvider } from "./firebase/RemoteInventory";
import { RemoteCatalogProvider } from "./firebase/RemoteCatalog";
import { CustomerProvider, useCustomer } from "./customerStore";
import { PricingProvider } from "./pricingStore";
import { WholesaleProvider } from "./wholesaleStore";
import { ItemChargesProvider } from "./itemChargesStore";

// ===================== routing =====================
// Simple hash-based routes (no react-router dependency needed):
//   #/                              → home (folder tiles)
//   #/admin                         → admin login, or dashboard if already signed in
//   #/sales                         → sales rep login, or dashboard if already signed in
//   #/<folder-slug>                 → that folder's photo grid
//   #/<folder-slug>?highlight=<id>  → same, with one photo highlighted/scrolled to
function parseRoute(hash, folderSlugs) {
  const withoutPrefix = hash.replace(/^#\/?/, "");
  const [raw, queryString] = withoutPrefix.split("?");
  if (raw === "admin") {
    // #/admin?order=<id> is the "approve this order" link sent in the order's WhatsApp message
    const orderId = new URLSearchParams(queryString || "").get("order");
    // #/admin?tab=dispatch|orders opens that tab (used right after the admin places an order)
    const tab = new URLSearchParams(queryString || "").get("tab");
    return { name: "admin", orderId: orderId || null, tab: tab || null };
  }
  if (raw === "sales") return { name: "sales" };
  if (folderSlugs.includes(raw)) {
    const params = new URLSearchParams(queryString || "");
    const highlightRaw = params.get("highlight");
    const highlightPhotoId = highlightRaw ? Number(highlightRaw) || highlightRaw : null;
    return { name: "folder", slug: raw, highlightPhotoId };
  }
  return { name: "home" };
}

function AppRoutes() {
  const { isAdmin } = useAuth();
  const { isSalesRep } = useSalesRepAuth();
  const { isCustomer } = useCustomer();
  const { folders } = usePhotoStore();
  const folderSlugs = folders
    .filter((f) => !f.adminOnly)
    .map((f) => f.slug);

  const [route, setRoute] = useState(() =>
    parseRoute(window.location.hash, folderSlugs)
  );
  const [cartOpen, setCartOpen] = useState(false);
  const [handedOver, setHandedOver] = useState(false);

  // An approve link opened a new tab: if another tab of this browser is a signed-in
  // admin, let that tab show the order and step aside here.
  useEffect(() => {
    if (route.name !== "admin" || !route.orderId || isAdmin) return;
    announceOrderLink(route.orderId).then((taken) => {
      if (!taken) return;
      setHandedOver(true);
      try { window.close(); } catch { /* only allowed for tabs a script opened */ }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // …and the signed-in admin tab takes the link over.
  useEffect(() => {
    return listenOrderLinks((orderId) => {
      if (!isAdmin) return false;
      window.location.hash = `/admin?order=${encodeURIComponent(orderId)}`;
      setRoute(parseRoute(window.location.hash, folderSlugs));
      try { window.focus(); } catch { /* ignore */ }
      return true;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdmin, folders.length]);

  useEffect(() => {
    const onHashChange = () =>
      setRoute(parseRoute(window.location.hash, folderSlugs));
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [folders.length]);

  function goHome() {
    window.location.hash = "";
    setRoute({ name: "home" });
  }

  function openFolder(slug) {
    window.location.hash = `/${slug}`;
    setRoute({ name: "folder", slug });
  }

  function openAdmin() {
    // keep "?order=…" when the admin arrives from an approve link and then signs in
    if (!/^#\/admin/.test(window.location.hash)) window.location.hash = "/admin";
    setRoute(parseRoute(window.location.hash, folderSlugs));
  }

  function openSalesRep() {
    window.location.hash = "/sales";
    setRoute({ name: "sales" });
  }

  // Anyone who isn't staff and hasn't given their shop details yet lands on
  // the Customer Login. The staff login routes stay reachable without it.
  const staffRoute = route.name === "admin" || route.name === "sales";
  const needsCustomerLogin = !isAdmin && !isSalesRep && !isCustomer && !staffRoute;

  // The company slogan lives in the footer and is for CUSTOMERS only (anyone
  // who isn't staff) and only on the landing (home) page.
  const showSlogan = !isAdmin && !isSalesRep && route.name === "home";

  if (handedOver) return <HandedOver onStay={() => setHandedOver(false)} />;

  return (
    <>
      <UpdateBanner />
      <SessionLockGuard />
      <Header
        onLogoClick={goHome}
        onAdminClick={openAdmin}
        onSalesRepClick={openSalesRep}
      />


      {route.name === "admin" &&
        (isAdmin ? (
          <AdminDashboard onGoToSite={goHome} openOrderId={route.orderId} openTab={route.tab} />
        ) : (
          <AdminLogin onSuccess={openAdmin} />
        ))}

      {route.name === "sales" &&
        (isSalesRep ? (
          <SalesRepDashboard onGoToSite={goHome} />
        ) : (
          <SalesRepLogin onSuccess={openSalesRep} />
        ))}

      {needsCustomerLogin && (
        <CustomerLogin onSalesRep={openSalesRep} onAdmin={openAdmin} />
      )}

      {!needsCustomerLogin && route.name === "folder" && (
        <PhotoGrid
          slug={route.slug}
          onBack={goHome}
          highlightPhotoId={route.highlightPhotoId}
        />
      )}

      {!needsCustomerLogin && route.name === "home" && (
        <FolderGrid onOpenFolder={openFolder} />
      )}

      <Footer showSlogan={showSlogan} />
      {!needsCustomerLogin && (
        <CartFloat onClick={() => setCartOpen(true)} />
      )}
      {cartOpen && !needsCustomerLogin && (
        <CartModal onClose={() => setCartOpen(false)} />
      )}
      <WhatsAppFloat />
      <BackToTopFloat />
    </>
  );
}

export default function App() {
  return (
    <LanguageProvider>
      <AuthProvider>
        <SalesRepAuthProvider>
         <CustomerProvider>
          <RemoteInventoryProvider>
          <RemoteCatalogProvider>
          <WholesaleProvider>
          <ItemChargesProvider>
          <PhotoStoreProvider>
            <OrdersProvider>
              <CartProvider>
                <PricingProvider>
                  <AppRoutes />
                </PricingProvider>
              </CartProvider>
            </OrdersProvider>
          </PhotoStoreProvider>
          </ItemChargesProvider>
          </WholesaleProvider>
          </RemoteCatalogProvider>
          </RemoteInventoryProvider>
         </CustomerProvider>
        </SalesRepAuthProvider>
      </AuthProvider>
    </LanguageProvider>
  );
}
