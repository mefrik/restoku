import { BrowserRouter, Routes, Route } from "react-router-dom";

import HomePage from "./pages/HomePage";
import LoginPage from "./pages/LoginPage";
import RegisterPage from "./pages/RegisterPage";
import OwnerDashboardPage from "./pages/OwnerDashboardPage";
import RestaurantsPage from "./pages/RestaurantsPage";

import { useEffect } from "react";
import { testSupabaseConnection } from "./lib/testSupabase";

function App() {
  useEffect(() => {
    testSupabaseConnection();
  }, []);

  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/dashboard" element={<OwnerDashboardPage />} />
        <Route path="/restaurants" element={<RestaurantsPage />} />
      </Routes>
    </BrowserRouter>
  );
}

export default App;
