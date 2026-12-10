import { lazy, Suspense, useEffect } from "react";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import { AuthProvider } from "./contexts/AuthContext";
import ProtectedRoute from "./components/auth/ProtectedRoute";
import OfflineOrderSync from "./components/common/OfflineOrderSync";

const HomePage = lazy(() => import("./pages/HomePage"));
const LoginPage = lazy(() => import("./pages/LoginPage"));
const RegisterPage = lazy(() => import("./pages/RegisterPage"));
const RestaurantsPage = lazy(() => import("./pages/RestaurantsPage"));
const RestaurantDashboardPage = lazy(() => import("./pages/RestaurantDashboardPage"));
const AcceptInvitationPage = lazy(() => import("./pages/AcceptInvitationPage"));
const GuestQrOrderPage = lazy(() => import("./pages/GuestQrOrderPage"));

function App() {
  useEffect(() => {
    if (import.meta.env.PROD && "serviceWorker" in navigator) {
      void navigator.serviceWorker.register("/sw.js").catch(() => undefined);
    }
  }, []);
  return <BrowserRouter><AuthProvider><OfflineOrderSync /><Suspense fallback={<div style={{minHeight:"100vh",display:"grid",placeItems:"center",color:"#64748b",fontFamily:"Inter,system-ui,sans-serif"}}>Memuat Restoku...</div>}><Routes>
    <Route path="/" element={<HomePage />} />
    <Route path="/login" element={<LoginPage />} />
    <Route path="/register" element={<RegisterPage />} />
    <Route path="/order" element={<GuestQrOrderPage />} />
    <Route path="/accept-invitation" element={<ProtectedRoute><AcceptInvitationPage /></ProtectedRoute>} />
    <Route path="/restaurants" element={<ProtectedRoute><RestaurantsPage /></ProtectedRoute>} />
    <Route path="/restaurant/:restaurantSlug/:section?" element={<ProtectedRoute><RestaurantDashboardPage /></ProtectedRoute>} />
    <Route path="/restaurants/:restaurantId/:section?" element={<ProtectedRoute><RestaurantDashboardPage /></ProtectedRoute>} />
  </Routes></Suspense></AuthProvider></BrowserRouter>;
}
export default App;
