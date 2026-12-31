import React, { useState, useEffect } from 'react';
import { Navbar } from './components/Navbar';
import { LandingGallery } from './pages/LandingGallery';
import { Admin } from './pages/Admin';
import { Photographer } from './pages/Photographer';
import { LiveScreen } from './pages/LiveScreen';
import { syncService } from './services/syncService';

export function App() {
  const [activePage, setActivePage] = useState('home');

  useEffect(() => {
    const handleHashChange = () => {
      const hash = window.location.hash.replace(/^#\/?/, '').split('?')[0].toLowerCase();
      if (['home', 'admin', 'photographer', 'live'].includes(hash)) {
        setActivePage(hash);
      } else if (['checkin', 'moments', 'wishes'].includes(hash)) {
        setActivePage('home');
        window.location.hash = 'home';
      }
    };

    handleHashChange();
    window.addEventListener('hashchange', handleHashChange);
    // Keep syncService initialized
    const unsubscribe = syncService.subscribe(() => {});

    return () => {
      window.removeEventListener('hashchange', handleHashChange);
      unsubscribe();
    };
  }, []);

  const handlePageChange = (page) => {
    setActivePage(page);
    window.location.hash = page === 'home' ? '' : page;
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Guest-facing full-bleed mobile-first dark gallery (Gambar 1 - 6)
  if (activePage === 'home') {
    return <LandingGallery setActivePage={handlePageChange} />;
  }

  // Fullscreen TV / Projector Mode
  if (activePage === 'live') {
    return <LiveScreen setActivePage={handlePageChange} />;
  }

  // Dedicated Full-Bleed Admin Console (with its own sticky Top Nav)
  if (activePage === 'admin') {
    return <Admin setActivePage={handlePageChange} />;
  }

  // Photographer page (clean light dashboard with Navbar & back arrow)
  return (
    <div className="min-h-screen bg-slate-50 text-slate-800 flex flex-col font-sans">
      <Navbar activePage={activePage} setActivePage={handlePageChange} />
      <main className="flex-1 max-w-4xl w-full mx-auto px-4 pt-4 sm:pt-6">
        {activePage === 'photographer' && <Photographer setActivePage={handlePageChange} />}
      </main>
    </div>
  );
}

export default App;
