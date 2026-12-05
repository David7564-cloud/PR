# Navigation consolidation (6.1.0)

- Six primary destinations: Home, Career, Projects, Business Impact, AI & Technology, About.
- Projects owns the single gallery. Eight production entries remain: six demos and two case studies. Counts are computed from the registry; test fixtures remain test-only.
- Legacy gallery links redirect with history replacement: /case-studies to /projects?type=case-study; /projects/demos and /demo to /projects?type=live-demo. Individual project and demo links are unchanged.
- Project type is URL-addressable. Focus, technology and search filters still work; old separate type dropdown is replaced by a single count-based type control.
- Home retains the overview, summary KPIs and representative projects; detailed evidence belongs to Impact.
- Career owns timelines, business experience, transformation work, collaboration and links. The duplicated competency cards remain on Home, and professional direction moves to About.
- Impact owns business outcomes, evidence classification and ROI. The AI area owns technical implementation, architecture and quality details; cross-links replace repeated adoption numbers and technical table fields.
- Existing design tokens, fonts, project source, screenshots and security settings are preserved. Full release tests remain mandatory.
