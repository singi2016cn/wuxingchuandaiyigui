import { useEffect } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { BottomNav } from './components/BottomNav';
import { TodayPage } from './pages/TodayPage';
import { CapturePage } from './pages/CapturePage';
import { ConfirmPage } from './pages/ConfirmPage';
import { WardrobePage } from './pages/WardrobePage';
import { ItemDetailPage } from './pages/ItemDetailPage';
import { ProfilePage } from './pages/ProfilePage';
import { ElementDatesPage } from './pages/ElementDatesPage';

const NAV_PATHS = ['/', '/wardrobe', '/me'];

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
}

export default function App() {
  const location = useLocation();
  const showNav = NAV_PATHS.includes(location.pathname);

  return (
    <div className="app-viewport">
      <div className={`app-shell ${showNav ? 'has-nav' : ''}`}>
        <ScrollToTop />
        <Routes>
          <Route path="/" element={<TodayPage />} />
          <Route path="/capture" element={<CapturePage />} />
          <Route path="/confirm/:draftId" element={<ConfirmPage />} />
          <Route path="/wardrobe" element={<WardrobePage />} />
          <Route path="/wardrobe/:id" element={<ItemDetailPage />} />
          <Route path="/me" element={<ProfilePage />} />
          <Route path="/element-dates" element={<ElementDatesPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
        {showNav && <BottomNav />}
      </div>
    </div>
  );
}
