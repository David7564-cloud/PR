import { Navigate } from 'react-router-dom';
/** Compatibility link: the Projects type filter replaces the duplicate gallery. */
export function LiveDemo() {
  return <Navigate to="/projects?type=live-demo" replace />;
}
