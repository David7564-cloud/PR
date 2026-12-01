import type { ReactNode } from 'react';
import { Route, Routes, useLocation } from 'react-router-dom';
import { ErrorBoundary } from '@shared/components/ErrorBoundary';
import { ErrorState } from '@shared/components/StatusViews';
import { Layout } from './layout/Layout';
import { About } from './pages/About';
import { AiAutomation } from './pages/AiAutomation';
import { Architecture } from './pages/Architecture';
import { CaseStudies } from './pages/CaseStudies';
import { DemoHost } from './pages/DemoHost';
import { Home } from './pages/Home';
import { LiveDemo } from './pages/LiveDemo';
import { NotFound } from './pages/NotFound';
import { ProjectDetail } from './pages/ProjectDetail';
import { Projects } from './pages/Projects';
import { Skills } from './pages/Skills';

function Guard({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  return (
    <ErrorBoundary
      key={pathname}
      fallback={(reset) => (
        <div className="container page">
          <ErrorState onRetry={reset} />
        </div>
      )}
    >
      {children}
    </ErrorBoundary>
  );
}

const ROUTES: [string, ReactNode][] = [
  ['/', <Home />],
  ['/projects', <Projects />],
  ['/projects/:id', <ProjectDetail />],
  ['/demo', <LiveDemo />],
  ['/demo/:id', <DemoHost />],
  ['/ai-automation', <AiAutomation />],
  ['/skills', <Skills />],
  ['/architecture', <Architecture />],
  ['/case-studies', <CaseStudies />],
  ['/about', <About />],
  ['*', <NotFound />],
];

export function AppRoutes() {
  return (
    <Routes>
      <Route element={<Layout />}>
        {ROUTES.map(([path, el]) => (
          <Route key={path} path={path} element={<Guard>{el}</Guard>} />
        ))}
      </Route>
    </Routes>
  );
}
