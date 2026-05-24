import { Route, Routes, useLocation } from 'react-router-dom';
import { AppShell } from './components/AppShell';
import { HomePage } from './pages/HomePage';
import { OnboardingPage } from './pages/OnboardingPage';
import { ProjectPage } from './pages/ProjectPage';
import { SettingsPage } from './pages/SettingsPage';

export function App() {
  const location = useLocation();
  return (
    <AppShell showOffice={location.pathname === '/'}>
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/start" element={<OnboardingPage />} />
        <Route path="/projects/new" element={<OnboardingPage />} />
        <Route path="/projects/:id" element={<ProjectPage />} />
        <Route path="/settings" element={<SettingsPage />} />
      </Routes>
    </AppShell>
  );
}
