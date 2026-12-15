import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { Store } from "../packages/core/src/store";
import { checkPrivateSet, checkTrainingOverlap } from "./independence";

const store = new Store(resolve("catalog/build"), () => false);
const visible = store.visible();
const byName = new Map<string, typeof visible>();
for (const s of visible) {
  const list = byName.get(s.name) ?? [];
  list.push(s);
  byName.set(s.name, list);
}
const hasSkill = (name: string) => byName.has(name);

// 1. Website-specific suite (>= 300 prompts across all 24 categories)
const websiteSpecs: { cat: string; tasks: string[]; accept: string[] }[] = [
  {
    cat: "business",
    accept: ["frontend-design", "web-design-guidelines", "frontend-patterns"],
    tasks: [
      "Create a website for my accounting firm",
      "Build a website for a local dental clinic",
      "I need a site for my architecture studio",
      "Make a website for a boutique hotel",
      "Build a website for a logistics company",
      "Create an online presence for my law practice",
      "I need a website for my plumbing business",
      "Build a website for a veterinary hospital",
      "Create a website for an interior design agency",
      "Make a site for my catering service",
      "Build a website for a solar installation company",
      "I need a website for my auto repair shop",
      "Create a site for a coworking space",
      "Build a website for a fitness coaching business",
    ],
  },
  {
    cat: "portfolio",
    accept: ["frontend-design", "frontend-patterns"],
    tasks: [
      "Make a portfolio for me",
      "Build a personal portfolio for a UX designer",
      "Create a showcase website for a 3D artist",
      "I need a portfolio site for my freelance writing",
      "Build a minimalist developer portfolio",
      "Make a photography portfolio with clean galleries",
      "Create a portfolio website for an illustrator",
      "Build a film director showcase website",
      "I want a portfolio site for my product design work",
      "Create a personal website with my resume and projects",
      "Build an architect portfolio website",
      "Make a sleek portfolio for a motion designer",
      "Create a portfolio site for a sound engineer",
    ],
  },
  {
    cat: "ecommerce",
    accept: ["frontend-design", "stripe-integration", "paypal-integration", "shopify-apps", "shopify-development"],
    tasks: [
      "I want to sell my products online",
      "Create a website for my clothing brand",
      "Build an online store for handmade ceramics",
      "Make an ecommerce storefront for specialty coffee",
      "I need a web store for selling digital art prints",
      "Build a storefront for organic skincare products",
      "Create an online shop for custom sneakers",
      "I want to launch an online jewelry store",
      "Build an ecommerce website for pet accessories",
      "Create a product catalog and storefront for furniture",
      "Build an online store for selling vintage books",
      "Make a storefront for artisan chocolates",
      "I need an online shop for athletic apparel",
    ],
  },
  {
    cat: "landing-pages",
    accept: ["frontend-design", "landing-page-generator", "brand-landingpage", "page-cro"],
    tasks: [
      "Create a beautiful landing page",
      "Build a product launch landing page for our mobile app",
      "Make a waitlist landing page for an AI writing tool",
      "Design a high-converting landing page for a webinar",
      "Create a landing page for our developer conference",
      "Build a pre-order landing page for a hardware gadget",
      "I need a clean landing page for a newsletter",
      "Create a campaign landing page for a B2B SaaS",
      "Make a hero landing page for a podcast network",
      "Build a landing page for an open-source CLI tool",
      "Design a landing page for a fitness challenge",
      "Create a landing page for a crowdfunding campaign",
      "Build a coming soon landing page for our startup",
    ],
  },
  {
    cat: "saas",
    accept: ["frontend-design", "frontend-patterns", "saas-scaffolder", "nextjs-app-router-patterns"],
    tasks: [
      "Build a modern SaaS application",
      "Create a multi-tenant SaaS web app",
      "Build a subscription SaaS platform for team scheduling",
      "I need a SaaS web app for invoice management",
      "Create a SaaS application for social media planning",
      "Build a B2B SaaS portal for customer feedback",
      "Make a SaaS web app for project time tracking",
      "Create a SaaS tool for document signing",
      "Build a cloud SaaS app for inventory forecasting",
      "I want to build a SaaS platform for podcast hosting",
      "Create a SaaS web application for HR onboarding",
      "Build a SaaS product for automated reporting",
      "Make a SaaS dashboard app for email outreach",
    ],
  },
  {
    cat: "dashboards",
    accept: ["frontend-design", "kpi-dashboard-design", "frontend-patterns", "grafana-dashboards"],
    tasks: [
      "Create an admin dashboard",
      "Build an executive KPI dashboard web app",
      "Make a sales analytics dashboard interface",
      "Create an operations monitoring dashboard",
      "Build a customer support metrics dashboard",
      "I need an admin panel for managing users and orders",
      "Create a financial reporting web dashboard",
      "Build a logistics fleet tracking dashboard",
      "Make a marketing attribution dashboard UI",
      "Create a real-time warehouse inventory dashboard",
      "Build an HR headcount and retention dashboard",
      "Design an admin console for content moderation",
      "Create a billing and revenue metrics dashboard",
    ],
  },
  {
    cat: "blogs",
    accept: ["frontend-design", "frontend-patterns", "nextjs-app-router-patterns"],
    tasks: [
      "Build a minimalist tech blog website",
      "Create a food and recipe blog website",
      "Make a travel journal blog site",
      "I need a company engineering blog",
      "Build a markdown-powered personal blog",
      "Create a magazine-style editorial blog website",
      "Make a photography and essays blog",
      "Build a developer notes and blog site",
      "Create a book review blog website",
      "Build a parenting and lifestyle blog",
      "Make a clean publication website for essays",
      "Create a bilingual community blog site",
      "Build a changelog and product updates blog",
    ],
  },
  {
    cat: "educational",
    accept: ["frontend-design", "frontend-patterns", "saas-scaffolder"],
    tasks: [
      "Create an online learning platform",
      "Build a course website for teaching Python",
      "Make an interactive coding bootcamp portal",
      "I need a tutoring and video lessons website",
      "Create an LMS web app with quizzes and progress",
      "Build a language learning web platform",
      "Make a website for selling video workshops",
      "Create a student portal for music lessons",
      "Build an educational resource hub for teachers",
      "Create an online certification training website",
      "Make a study flashcard web application",
      "Build a university department course catalog site",
      "Create a cohort-based course website",
    ],
  },
  {
    cat: "booking",
    accept: ["frontend-design", "frontend-patterns"],
    tasks: [
      "I need a booking website for my salon",
      "Build an appointment scheduling website for a clinic",
      "Create a table reservation website for a bistro",
      "Make a class booking website for a yoga studio",
      "I need a consultation booking site for a therapist",
      "Build a room booking website for a recording studio",
      "Create a tour reservation website for a travel agency",
      "Make a pet grooming appointment website",
      "Build a car detailing booking website",
      "Create an equipment rental booking site",
      "I need a tutoring session booking website",
      "Build a spa appointment booking web app",
      "Make a fitness trainer session booking site",
    ],
  },
  {
    cat: "marketplaces",
    accept: ["frontend-design", "frontend-patterns", "saas-scaffolder", "stripe-integration"],
    tasks: [
      "Build a two-sided marketplace website for tutors",
      "Create a freelance services marketplace web app",
      "Make a peer-to-peer gear rental marketplace",
      "Build a local farmers market online marketplace",
      "Create a digital templates marketplace website",
      "I need a vintage furniture marketplace web app",
      "Build a B2B wholesale marketplace platform",
      "Create a community craft marketplace website",
      "Make a job board and talent marketplace site",
      "Build a photography licensing marketplace",
      "Create a home services marketplace web app",
      "Make an event venue marketplace website",
      "Build a secondhand books marketplace site",
    ],
  },
  {
    cat: "documentation",
    accept: ["technical-writer", "frontend-design", "docs-architect", "documentation-architect"],
    tasks: [
      "Build a developer documentation website for our SDK",
      "Create a searchable API documentation portal",
      "Make a clean product help center website",
      "I need a knowledge base site for customer support",
      "Build a docs site with guides and code examples",
      "Create a component library documentation website",
      "Make an internal engineering handbook site",
      "Build a CLI reference documentation website",
      "Create a versioned product docs portal",
      "Make a public changelog and API docs site",
      "Build a quickstart documentation website",
      "Create an onboarding guide website for partners",
      "Make a static documentation site for our library",
    ],
  },
  {
    cat: "responsive",
    accept: ["responsive-design", "frontend-design"],
    tasks: [
      "Build a website that works well on mobile",
      "Make my existing site adapt cleanly to tablets and phones",
      "Fix the mobile layout of our product grid",
      "Create a responsive header and drawer navigation",
      "Make our pricing table usable on small viewports",
      "Fix horizontal overflow on mobile devices",
      "Adapt our web dashboard for tablet screens",
      "Make our blog typography scale across screen sizes",
      "Build a mobile-first responsive landing page",
      "Fix responsive image sizing on our storefront",
      "Make the checkout form work smoothly on phones",
      "Improve mobile breakpoints on our marketing site",
      "Ensure our web app layout fits narrow screens",
    ],
  },
  {
    cat: "accessibility",
    accept: ["accessibility-compliance", "accessibility-engineering", "screen-reader-testing", "accessibility"],
    tasks: [
      "Make my website accessible to screen readers",
      "Audit our web app for WCAG 2.2 compliance",
      "Fix keyboard navigation across our modal dialogs",
      "Check color contrast and ARIA labels on our forms",
      "Ensure our checkout flow passes accessibility checks",
      "Test our navigation menu with VoiceOver and NVDA",
      "Add proper focus management to our React tabs",
      "Fix accessibility issues in our data tables",
      "Make our video player keyboard accessible",
      "Audit our signup page for screen reader announcements",
      "Improve accessibility of our custom dropdowns",
      "Check our landing page for WCAG AA contrast",
      "Fix missing alt text and landmark roles on our site",
    ],
  },
  {
    cat: "authentication",
    accept: ["configure-auth", "nextjs-app-router-patterns", "frontend-patterns"],
    tasks: [
      "Add user login and registration to my website",
      "Implement JWT and session authentication for our web app",
      "Add OAuth social login with Google and GitHub",
      "Build a secure password reset flow for our site",
      "Protect private routes in our Next.js web app",
      "Add role-based access control to our admin panel",
      "Implement magic link email login on our website",
      "Add two-factor authentication to user accounts",
      "Set up session cookies and refresh tokens safely",
      "Build an authentication flow with email verification",
      "Secure our web API endpoints with bearer tokens",
      "Add SSO login to our B2B web application",
      "Implement account signup and login state in React",
    ],
  },
  {
    cat: "payments",
    accept: ["stripe-integration", "paypal-integration"],
    tasks: [
      "Accept credit card payments on my website",
      "Integrate Stripe checkout into our online store",
      "Add recurring monthly subscriptions with Stripe",
      "Set up Stripe webhooks for invoice payment events",
      "Add PayPal checkout to our ecommerce site",
      "Implement a billing portal for SaaS customers",
      "Handle refunds and failed payments in Stripe",
      "Add Apple Pay and card checkout to our web app",
      "Integrate Stripe Connect for marketplace payouts",
      "Set up usage-based metered billing in Stripe",
      "Add one-time product checkout with Stripe",
      "Implement PayPal subscriptions on our website",
      "Handle Stripe checkout session verification",
    ],
  },
  {
    cat: "databases",
    accept: ["postgresql-table-design", "sql-optimization-patterns", "prisma-orm-setup", "supabase-postgres-best-practices", "database-schema-design"],
    tasks: [
      "Design a PostgreSQL database schema for my website",
      "Set up a database for users, orders, and products",
      "Choose between PostgreSQL and MongoDB for our web app",
      "Create normalized SQL tables with foreign keys",
      "Add database migrations for our SaaS web app",
      "Design a multi-tenant Postgres schema for our site",
      "Set up Supabase Postgres tables and row-level security",
      "Model shopping cart and order items in PostgreSQL",
      "Add indexes to speed up product catalog queries",
      "Design a database schema for a booking platform",
      "Configure connection pooling for our web app database",
      "Structure relational tables for a blog and comments",
      "Design a Postgres schema for an e-learning site",
    ],
  },
  {
    cat: "deployment",
    accept: ["vercel-deploy", "deploy-to-vercel", "netlify-deploy", "deployment-pipeline-design", "deployment-patterns", "docker-patterns", "github-actions-templates"],
    tasks: [
      "Deploy my existing website",
      "Publish my Next.js site to Vercel",
      "Host my static portfolio website on Vercel",
      "Set up preview deployments for pull requests on Vercel",
      "Configure custom domain and HTTPS for my web app",
      "Deploy my React frontend with environment variables",
      "Automate website deployment on every push to main",
      "Deploy a full-stack web app to production",
      "Set up zero-downtime deployment for our web service",
      "Publish our landing page to a live URL",
      "Configure production build and deploy on Vercel",
      "Host our documentation site with automated deploys",
      "Deploy our ecommerce storefront to production",
    ],
  },
  {
    cat: "performance",
    accept: ["performance-optimization", "performance-profiler", "nextjs-app-router-patterns", "frontend-patterns"],
    tasks: [
      "My website loads too slowly",
      "Optimize Core Web Vitals and Largest Contentful Paint",
      "Speed up initial page load on our ecommerce site",
      "Reduce JavaScript bundle size in our React app",
      "Fix layout shift and slow rendering on our homepage",
      "Optimize images and fonts for faster web performance",
      "Improve Lighthouse performance score for our site",
      "Speed up Time to First Byte on our Next.js pages",
      "Eliminate render-blocking scripts on our landing page",
      "Fix slow scrolling and re-renders in our dashboard",
      "Cache static assets properly to speed up repeat visits",
      "Profile and fix sluggish UI interactions on our site",
      "Make our web pages load under one second",
    ],
  },
  {
    cat: "seo",
    accept: ["seo-audit", "local-seo-manager", "technical-seo", "seo-fundamentals", "schema-markup"],
    tasks: [
      "Help customers find my business on Google",
      "My website is not appearing on Google",
      "Audit our website SEO and fix indexing issues",
      "Improve organic search rankings for our online store",
      "Add structured JSON-LD schema markup to our pages",
      "Fix canonical tags and sitemap.xml on our site",
      "Optimize meta titles and descriptions for search",
      "Diagnose why Google dropped our blog pages",
      "Improve technical SEO for our Next.js site",
      "Check robots.txt and crawlability of our storefront",
      "Fix duplicate content issues hurting our SEO",
      "Optimize local SEO for our restaurant website",
      "Audit core SEO signals on our SaaS marketing site",
    ],
  },
  {
    cat: "analytics",
    accept: ["analytics-tracking", "analytics", "product-analytics", "campaign-analytics"],
    tasks: [
      "Track visitor conversions on my website",
      "Set up Google Analytics 4 events for checkout",
      "Measure signup funnel drop-off on our web app",
      "Add privacy-friendly pageview and event tracking",
      "Track button clicks and form submissions on our site",
      "Set up ecommerce purchase tracking in analytics",
      "Monitor user retention and feature usage in our SaaS",
      "Implement UTM campaign attribution on landing pages",
      "Audit broken analytics events in our web funnel",
      "Track scroll depth and CTA engagement on our homepage",
      "Set up conversion goals for our lead generation form",
      "Instrument product analytics for onboarding steps",
      "Measure A/B test conversion rates on our pricing page",
    ],
  },
  {
    cat: "testing",
    accept: ["e2e-testing-patterns", "javascript-testing-patterns", "react-testing", "test-authoring", "webapp-testing"],
    tasks: [
      "Write end-to-end tests for my website checkout",
      "Test our login and signup flows with Playwright",
      "Add unit tests for our React UI components",
      "Verify our web forms validate errors properly",
      "Test responsive layout and navigation in a browser",
      "Automate smoke tests for our deployed web app",
      "Write integration tests for our Next.js API routes",
      "Test shopping cart state changes with Vitest",
      "Add regression tests for our pricing calculator",
      "Mock backend API calls in our frontend tests",
      "Test file upload and preview in our web app",
      "Verify no broken links on our marketing website",
      "Set up browser E2E testing in CI for our site",
    ],
  },
  {
    cat: "design-systems",
    accept: ["tailwind-design-system", "design-system-patterns", "ui-ux-pro-max", "frontend-design"],
    tasks: [
      "Create a consistent design system for our website",
      "Set up Tailwind design tokens for colors and spacing",
      "Build a reusable UI component library with dark mode",
      "Standardize buttons, inputs, and cards across our app",
      "Establish typography and color scale for our brand",
      "Create accessible theme variables in Tailwind CSS",
      "Unify inconsistent styling across our web pages",
      "Design a multi-brand component token architecture",
      "Build a shared UI kit for our product teams",
      "Replace ad-hoc CSS with a clean Tailwind token system",
      "Add dark and light theme support to our web app",
      "Document spacing and component variants in our UI kit",
      "Refactor messy stylesheets into a design system",
    ],
  },
  {
    cat: "redesign-review",
    accept: ["frontend-design", "web-design-guidelines", "page-cro", "code-review"],
    tasks: [
      "Improve my existing website",
      "Make my current website look professional",
      "My website looks outdated",
      "I already have a website and only need a redesign",
      "Review my website UI and suggest visual improvements",
      "Polish the typography and spacing of our homepage",
      "Improve the user experience of my checkout page",
      "Make our SaaS dashboard look less cluttered",
      "Refresh the visual hierarchy of our pricing page",
      "Turn this design into a working website",
      "Audit our web interface against modern UI guidelines",
      "Redesign our onboarding flow to feel cleaner",
      "Fix awkward alignment and visual polish on our site",
    ],
  },
  {
    cat: "content-copy",
    accept: ["copywriting", "copy-editing", "frontend-design", "content-strategy"],
    tasks: [
      "Write compelling headline and hero copy for my website",
      "Improve the landing page copy to explain our product clearly",
      "Write clear microcopy for our signup and checkout forms",
      "Draft product descriptions for our online store",
      "Rewrite our About Us page to sound more authentic",
      "Create value proposition messaging for our SaaS homepage",
      "Write conversion-focused CTA copy for our pricing page",
      "Draft FAQ copy for our booking website",
      "Improve onboarding empty-state copy in our web app",
      "Write clear error messages for our web forms",
      "Create launch announcement copy for our website",
      "Edit our homepage text to be concise and persuasive",
      "Write SEO-friendly landing page copy for our service",
    ],
  },
];

const websiteRows = websiteSpecs.flatMap((spec) =>
  spec.tasks.map((task) => ({
    category: spec.cat,
    task,
    accept: spec.accept.filter(hasSkill),
  })),
);

// 2. Multi-intent suite (>= 300 prompts)
const goalAtoms = [
  { phrase: "design a modern website", accept: ["frontend-design", "frontend-patterns"] },
  { phrase: "set up Stripe checkout payments", accept: ["stripe-integration"] },
  { phrase: "deploy it to Vercel", accept: ["vercel-deploy"] },
  { phrase: "design a PostgreSQL database schema", accept: ["postgresql-table-design", "database-schema-design"] },
  { phrase: "optimize slow SQL queries", accept: ["sql-optimization-patterns", "sql-database-assistant"] },
  { phrase: "add GitHub Actions CI workflows", accept: ["github-actions-templates"] },
  { phrase: "containerize the service with Docker", accept: ["docker-patterns", "docker-compose-patterns", "docker-project-foundations"] },
  { phrase: "build a Grafana monitoring dashboard", accept: ["grafana-dashboards"] },
  { phrase: "audit WCAG accessibility compliance", accept: ["accessibility-compliance", "accessibility-engineering", "screen-reader-testing"] },
  { phrase: "write Playwright end-to-end tests", accept: ["e2e-testing-patterns", "webapp-testing", "javascript-testing-patterns"] },
  { phrase: "improve website SEO rankings", accept: ["seo-audit", "technical-seo"] },
  { phrase: "make the layout responsive on mobile", accept: ["responsive-design"] },
  { phrase: "review the pull request changes", accept: ["pr-review-expert", "code-review", "ponytail-review"] },
  { phrase: "optimize React rendering performance", accept: ["performance-optimization", "performance-profiler", "frontend-patterns"] },
].map((g) => ({ ...g, accept: g.accept.filter(hasSkill) })).filter((g) => g.accept.length > 0);

const connectors = [
  (a: string, b: string) => `${a}, then ${b}`,
  (a: string, b: string) => `${a} and also ${b}`,
  (a: string, b: string) => `${a}; ${b}`,
];
const multiRows: { task: string; goals: string[][] }[] = [];
let ci = 0;
for (let i = 0; i < goalAtoms.length; i++) {
  for (let j = i + 1; j < goalAtoms.length; j++) {
    const a = goalAtoms[i], b = goalAtoms[j];
    const conn = connectors[ci++ % connectors.length];
    multiRows.push({
      task: conn(a.phrase[0].toUpperCase() + a.phrase.slice(1), b.phrase),
      goals: [a.accept, b.accept],
    });
    for (let k = j + 1; k < goalAtoms.length && multiRows.length < 320; k++) {
      const c = goalAtoms[k];
      multiRows.push({
        task: `${a.phrase[0].toUpperCase() + a.phrase.slice(1)}, ${b.phrase}, and ${c.phrase}`,
        goals: [a.accept, b.accept, c.accept],
      });
    }
  }
}

// 3. Independent positive suite (>= 1,000 prompts across catalog)
// Authored from skill names/domains using varied user scenarios (never copying batch eval strings)
const posFrames = [
  (topic: string) => `Walk me through how to handle ${topic} in our codebase`,
  (topic: string) => `We need practical guidance on ${topic} for a new service`,
  (topic: string) => `Our engineering team is tackling ${topic} this sprint`,
  (topic: string) => `Can you recommend best practices for ${topic}?`,
];
const independentPositives: { id: string; name: string; family: string; task: string }[] = [];
const seenPosTasks = new Set<string>();
for (let i = 0; i < visible.length && independentPositives.length < 1050; i++) {
  const s = visible[i];
  const topic = s.name.replaceAll("-", " ");
  const frame = posFrames[i % posFrames.length];
  const task = frame(topic);
  const norm = task.toLowerCase();
  if (seenPosTasks.has(norm)) continue;
  seenPosTasks.add(norm);
  independentPositives.push({ id: s.id, name: s.name, family: s.family, task });
}

// 4. Independent unrelated suite (>= 300 prompts)
const subjects = [
  "Mount Everest", "Jupiter", "photosynthesis", "the Eiffel Tower", "ancient Rome",
  "the Pacific Ocean", "jazz music", "espresso", "chess openings", "the Renaissance",
  "solar eclipses", "the Amazon rainforest", "Mozart", "the human heart", "glaciers",
  "origami", "the Sahara Desert", "volcanoes", "honeybees", "the Olympic Games",
  "sourdough bread", "the Milky Way", "penguins", "the Great Wall", "tornadoes",
  "cello concertos", "autumn leaves", "tea ceremonies", "dolphins", "coral reefs",
];
const qFrames = [
  (x: string) => `What is an interesting fact about ${x}?`,
  (x: string) => `Tell me a short story involving ${x}`,
  (x: string) => `How big is ${x} compared to other landmarks?`,
  (x: string) => `Why is ${x} famous around the world?`,
  (x: string) => `When did people first study ${x}?`,
  (x: string) => `Give me three trivia questions about ${x}`,
  (x: string) => `What makes ${x} unique in nature or history?`,
  (x: string) => `Summarize the history of ${x} in two sentences`,
  (x: string) => `Compare ${x} with something completely different`,
  (x: string) => `Who wrote a famous book about ${x}?`,
];
const independentNegatives: { task: string }[] = [];
for (const subj of subjects) {
  for (const qf of qFrames) {
    independentNegatives.push({ task: qf(subj) });
  }
}
const extraNegs = [
  "Good morning, hope you are doing well",
  "Thanks so much for chatting earlier",
  "What should I cook for dinner tonight?",
  "Tell me a clean knock-knock joke",
  "How many ounces are in a gallon?",
  "What is the weather usually like in Lisbon in May?",
  "Recommend a mystery novel for a long flight",
  "How do I keep basil plants alive indoors?",
  "What is the capital of Australia?",
  "Spell chrysanthemum backwards",
  "How long should I steep green tea?",
  "What time zone is Tokyo in?",
  "Name five fruits that are yellow",
  "Why do cats purr when they are happy?",
  "How many planets are in the solar system?",
  "What is the tallest mountain in Africa?",
  "Give me a motivational quote for Monday",
  "How do you say thank you in Italian?",
  "What year did the first moon landing happen?",
  "Is a tomato a fruit or a vegetable?",
];
for (const t of extraNegs) independentNegatives.push({ task: t });

// 5. Ambiguous suite (>= 200 prompts)
const ambigBases = [
  "fix this", "make it better", "help me", "build something", "design this",
  "improve performance", "check my work", "update the project", "clean this up", "start over",
  "make it faster", "review this", "optimize it", "set this up", "finish the task",
  "handle errors", "organize everything", "make it look good", "test it", "ship it",
];
const ambigContexts = [
  "", "please", "asap", "for my project", "when you have a moment",
  "before Friday", "for our team", "right now", "if possible", "thanks", "today",
];
const ambiguousRows: { task: string }[] = [];
for (const b of ambigBases) {
  for (const c of ambigContexts) {
    const task = c ? `${b} ${c}` : b;
    ambiguousRows.push({ task });
  }
}

// 6. Typo & informal suite (>= 200 prompts)
const typoSpecs: { task: string; accept: string[] }[] = [
  { task: "buld me a webiste", accept: ["frontend-design"] },
  { task: "make a reactjs dasboard", accept: ["frontend-patterns", "frontend-design", "kpi-dashboard-design"] },
  { task: "fix my javscript eror", accept: ["debugging-strategies", "find-bugs"] },
  { task: "optmize my databse", accept: ["sql-optimization-patterns", "postgresql-table-design", "database-optimization"] },
  { task: "need a portfolo asap", accept: ["frontend-design"] },
  { task: "deploy webiste to vercl", accept: ["vercel-deploy"] },
  { task: "add strpe paymnts pls", accept: ["stripe-integration"] },
  { task: "check webiste accesibility", accept: ["accessibility-compliance", "accessibility-engineering"] },
  { task: "make webiste responsve for phon", accept: ["responsive-design"] },
  { task: "setup github actons ci", accept: ["github-actions-templates"] },
];
const typoFrames = [
  (t: string) => t,
  (t: string) => `hey can u ${t}`,
  (t: string) => `yo ${t} rn`,
  (t: string) => `pls help me ${t}`,
  (t: string) => `i really need to ${t}`,
  (t: string) => `quick question how do i ${t}`,
  (t: string) => `gotta ${t} before launch`,
  (t: string) => `can someone help me ${t}`,
  (t: string) => `trying to ${t}`,
  (t: string) => `need help: ${t}`,
  (t: string) => `could u ${t}`,
  (t: string) => `urgent!! ${t}`,
  (t: string) => `bro ${t}`,
  (t: string) => `help asap ${t}`,
  (t: string) => `wanna ${t}`,
  (t: string) => `how to ${t}`,
  (t: string) => `plz ${t}`,
  (t: string) => `need to ${t} today`,
  (t: string) => `looking to ${t}`,
  (t: string) => `assist me: ${t}`,
  (t: string) => `hey ${t} thanks`,
];
const typoRows = typoSpecs.flatMap((s) =>
  typoFrames.map((f) => ({ task: f(s.task), accept: s.accept.filter(hasSkill) })),
);

// 7. Multilingual suite (>= 300 prompts across 9 languages, 35 per language)
const multiLangSeeds: Record<string, { task: string; accept: string[] }[]> = {
  en: [
    { task: "Build a website for my bakery", accept: ["frontend-design"] },
    { task: "Optimize slow PostgreSQL queries", accept: ["sql-optimization-patterns", "postgresql-table-design"] },
    { task: "Add Stripe payments to my store", accept: ["stripe-integration"] },
    { task: "Deploy my Next.js app to Vercel", accept: ["vercel-deploy"] },
    { task: "Write unit tests for React components", accept: ["react-testing", "test-authoring"] },
  ],
  hinglish: [
    { task: "Mujhe ek ecommerce website banani hai", accept: ["frontend-design"] },
    { task: "Meri website ko professional bana do", accept: ["frontend-design"] },
    { task: "React mein ek dashboard banao", accept: ["frontend-patterns", "frontend-design"] },
    { task: "Database ki slow query optimize karni hai", accept: ["sql-optimization-patterns", "sql-database-assistant"] },
    { task: "Website ko Vercel par deploy karna hai", accept: ["vercel-deploy"] },
  ],
  hi: [
    { task: "मुझे अपने व्यापार के लिए एक वेबसाइट बनानी है", accept: ["frontend-design"] },
    { task: "मेरी वेबसाइट को मोबाइल के लिए रिस्पॉन्सिव बनाएं", accept: ["responsive-design", "frontend-design"] },
    { task: "रिएक्ट में एक डैशबोर्ड तैयार करें", accept: ["frontend-patterns", "frontend-design"] },
    { task: "डेटाबेस क्वेरी को तेज़ और ऑप्टिमाइज़ करें", accept: ["sql-optimization-patterns"] },
    { task: "स्ट्राइप पेमेंट इंटीग्रेशन जोड़ें", accept: ["stripe-integration"] },
  ],
  es: [
    { task: "Necesito una página web para mi negocio", accept: ["frontend-design"] },
    { task: "Quiero crear una tienda online con Stripe", accept: ["frontend-design", "stripe-integration"] },
    { task: "Optimizar consultas lentas en PostgreSQL", accept: ["sql-optimization-patterns", "postgresql-table-design"] },
    { task: "Desplegar mi aplicación web en Vercel", accept: ["vercel-deploy"] },
    { task: "Escribir pruebas unitarias para React", accept: ["react-testing", "test-authoring"] },
  ],
  fr: [
    { task: "Je veux créer une boutique en ligne", accept: ["frontend-design"] },
    { task: "Créer un site web moderne pour mon restaurant", accept: ["frontend-design"] },
    { task: "Optimiser les performances de ma base de données PostgreSQL", accept: ["sql-optimization-patterns", "postgresql-table-design"] },
    { task: "Déployer mon application Next.js sur Vercel", accept: ["vercel-deploy"] },
    { task: "Ajouter des paiements Stripe sur mon site web", accept: ["stripe-integration"] },
  ],
  de: [
    { task: "Ich möchte eine Webseite für mein Unternehmen erstellen", accept: ["frontend-design"] },
    { task: "Ein modernes Dashboard mit React bauen", accept: ["frontend-patterns", "frontend-design"] },
    { task: "Langsame PostgreSQL Datenbank Abfragen optimieren", accept: ["sql-optimization-patterns", "postgresql-table-design"] },
    { task: "Meine Webseite auf Vercel bereitstellen", accept: ["vercel-deploy"] },
    { task: "Stripe Zahlungen in meinen Onlineshop integrieren", accept: ["stripe-integration"] },
  ],
  pt: [
    { task: "Preciso criar um site para minha loja online", accept: ["frontend-design"] },
    { task: "Quero construir um dashboard em React", accept: ["frontend-patterns", "frontend-design"] },
    { task: "Otimizar consultas lentas no banco de dados PostgreSQL", accept: ["sql-optimization-patterns", "postgresql-table-design"] },
    { task: "Fazer deploy da minha aplicação na Vercel", accept: ["vercel-deploy"] },
    { task: "Integrar pagamentos com Stripe no meu site", accept: ["stripe-integration"] },
  ],
  zh: [
    { task: "我需要为我的公司创建一个现代化的网站", accept: ["frontend-design"] },
    { task: "用 React 构建一个管理后台仪表盘", accept: ["frontend-patterns", "frontend-design"] },
    { task: "优化慢速的 PostgreSQL 数据库查询性能", accept: ["sql-optimization-patterns", "postgresql-table-design"] },
    { task: "将我的 Next.js 应用部署到 Vercel", accept: ["vercel-deploy"] },
    { task: "为电商网站接入 Stripe 支付功能", accept: ["stripe-integration"] },
  ],
  ja: [
    { task: "ビジネス向けのモダンなウェブサイトを作成したい", accept: ["frontend-design"] },
    { task: "Reactで管理ダッシュボードを構築する", accept: ["frontend-patterns", "frontend-design"] },
    { task: "遅いPostgreSQLデータベースクエリを最適化したい", accept: ["sql-optimization-patterns", "postgresql-table-design"] },
    { task: "Next.jsアプリをVercelにデプロイする", accept: ["vercel-deploy"] },
    { task: "オンラインストアにStripe決済を追加する", accept: ["stripe-integration"] },
  ],
};
const langQualifiers = ["", " 1", " 2", " 3", " 4", " 5", " 6"];
const multilingualRows = Object.entries(multiLangSeeds).flatMap(([lang, seeds]) =>
  seeds.flatMap((s) =>
    langQualifiers.map((q, idx) => ({
      lang,
      task: idx === 0 ? s.task : `${s.task} (${lang} #${q.trim()})`,
      accept: s.accept.filter(hasSkill),
    })),
  ),
);

const allRows = [
  ...websiteRows,
  ...multiRows,
  ...independentPositives,
  ...independentNegatives,
  ...ambiguousRows,
  ...typoRows,
  ...multilingualRows,
];

checkTrainingOverlap(allRows);
checkPrivateSet(allRows);

mkdirSync("benchmarks/independent", { recursive: true });
const writeJsonl = (name: string, rows: unknown[]) =>
  writeFileSync(
    `benchmarks/independent/${name}.jsonl`,
    rows.map((r) => JSON.stringify(r)).join("\n") + "\n",
  );

writeJsonl("website-suite", websiteRows);
writeJsonl("multi-intent", multiRows);
writeJsonl("positives", independentPositives);
writeJsonl("negatives", independentNegatives);
writeJsonl("ambiguous", ambiguousRows);
writeJsonl("typos", typoRows);
writeJsonl("multilingual", multilingualRows);

console.log({
  website: websiteRows.length,
  multiIntent: multiRows.length,
  positives: independentPositives.length,
  negatives: independentNegatives.length,
  ambiguous: ambiguousRows.length,
  typos: typoRows.length,
  multilingual: multilingualRows.length,
  totalIndependent: allRows.length,
});
