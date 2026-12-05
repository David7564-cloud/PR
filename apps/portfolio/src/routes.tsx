import type { ReactNode } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { ErrorBoundary } from '@shared/components/ErrorBoundary';
import { ErrorState } from '@shared/components/StatusViews';
import { Layout } from './layout/Layout';
import { About } from './pages/About';
import { AiTechnology } from './pages/AiTechnology';
import { Career } from './pages/Career';
import { CaseStudies } from './pages/CaseStudies';
import { DemoHost } from './pages/DemoHost';
import { Home } from './pages/Home';
import { Impact } from './pages/Impact';
import { LiveDemo } from './pages/LiveDemo';
import { NotFound } from './pages/NotFound';
import { ProjectDetail } from './pages/ProjectDetail';
import { Projects } from './pages/Projects';

/** 오류 경계 키. 기본은 주소마다 새로 만들어 이동 시 오류 화면을 지우고, resetKey 가 있으면 그 묶음 안에서는 화면을 유지한다. */
export const guardKey = (pathname: string, resetKey?: string) => resetKey ?? pathname;

function Guard({ children, resetKey }: { children: ReactNode; resetKey?: string }) {
  const { pathname } = useLocation();
  return (
    <ErrorBoundary
      key={guardKey(pathname, resetKey)}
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

/** [경로, 화면, 오류 경계 키(선택)]. 탭 전환이 화면을 다시 만들지 않도록 AI & Technology 는 고정 키를 쓴다. */
const ROUTES: [string, ReactNode, string?][] = [
  ['/', <Home />],
  ['/career', <Career />],
  ['/projects', <Projects />],
  ['/projects/demos', <LiveDemo />],
  ['/projects/:id', <ProjectDetail />],
  ['/demo/:id', <DemoHost />],
  ['/ai-technology', <Navigate to="/ai-technology/automation" replace />],
  ['/ai-technology/:tab', <AiTechnology />, '/ai-technology'],
  ['/ai-automation', <Navigate to="/ai-technology/automation" replace />],
  ['/skills', <Navigate to="/ai-technology/skills" replace />],
  ['/architecture', <Navigate to="/ai-technology/architecture" replace />],
  ['/impact', <Impact />],
  ['/case-studies', <CaseStudies />],
  ['/about', <About />],
  ['/demo', <Navigate to="/projects?type=live-demo" replace />],
  ['*', <NotFound />],
];

export function AppRoutes() {
  return (
    <Routes>
      <Route element={<Layout />}>
        {ROUTES.map(([path, el, resetKey]) => (
          <Route key={path} path={path} element={<Guard resetKey={resetKey}>{el}</Guard>} />
        ))}
      </Route>
    </Routes>
  );
}
