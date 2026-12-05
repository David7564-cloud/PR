import { Navigate } from 'react-router-dom';
/** Compatibility link: all case studies now live in Projects. */
export function CaseStudies() {
  return <Navigate to="/projects?type=case-study" replace />;
}
