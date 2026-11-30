import Navbar from "../components/layout/Navbar";
import Footer from "../components/layout/Footer";

import HeroSection from "../sections/HeroSection";
import FeaturesSection from "../sections/FeaturesSection";
import DashboardSection from "../sections/DashboardSection";
import WhyChooseSection from "../sections/WhyChooseSection";
import CTASection from "../sections/CTASection";

const HomePage = () => {
  return (
    <>
      <Navbar />
      <HeroSection />
      <FeaturesSection />
      <DashboardSection />
      <WhyChooseSection />
      <CTASection />
      <Footer />
    </>
  );
};

export default HomePage;
