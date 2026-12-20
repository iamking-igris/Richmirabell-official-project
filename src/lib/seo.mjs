/** One canonical origin for the landing page, social previews and sitemap. */
export const DEFAULT_SITE_URL = "https://richmirabell.vercel.app";
export const BRAND = "Richmirabel";
export const HOME_TITLE = "Richmirabel | JAMB & WAEC Exam Preparation in Nigeria";
export const HOME_DESCRIPTION = "Prepare for JAMB and WAEC with topic-by-topic Science notes, CBT practice, weekly exams and progress tracking on Richmirabel.";
export const SOCIAL_IMAGE = "/social-preview.png";

export function siteOrigin(value = DEFAULT_SITE_URL) {
  const url = new URL(value || DEFAULT_SITE_URL);
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password ||
      url.pathname !== "/" || url.search || url.hash) {
    throw new Error("VITE_SITE_URL must be a complete origin, without a path, query or fragment.");
  }
  // Permit localhost for local testing, but require HTTPS for public canonicals.
  if (url.protocol !== "https:" && !["localhost", "127.0.0.1"].includes(url.hostname)) {
    throw new Error("VITE_SITE_URL must use HTTPS for public domains.");
  }
  return url.origin;
}

const titles = {
  "/login": "Sign in", "/create-account": "Create account", "/signup": "Create account",
  "/forgot-password": "Reset password", "/start": "Set up your study plan",
  "/onboarding": "Set up your study plan", "/dashboard": "Student dashboard",
  "/studio": "Student dashboard", "/studio/account": "Account",
  "/studio/cbt": "CBT practice", "/studio/cbt/jamb": "JAMB CBT",
  "/studio/guides": "Study guides", "/studio/news": "Exam news",
  "/studio/plan": "Study plan", "/studio/profile": "Profile",
  "/studio/progress": "My progress", "/studio/subjects": "Subjects",
  "/studio/help": "Help", "/studio/security": "Account security",
  "/admin": "Admin overview", "/admin/ai": "AI & OCR",
  "/admin/analytics": "Analytics", "/admin/audit": "Audit log",
  "/admin/briefings": "Briefings", "/admin/cbt": "CBT generator",
  "/admin/importer": "Content importer", "/admin/notes": "Lesson notes",
  "/admin/payments": "Payments & revenue", "/admin/questions": "Questions",
  "/admin/settings": "Settings", "/admin/students": "Students",
  "/admin/subjects": "Subjects & content", "/admin/subscriptions": "Subscriptions & pricing",
  "/admin/support": "Support", "/admin/tools": "Tools", "/admin/topics": "Topics",
};
const patterns = [
  [/^\/admin\/cbt\/[^/]+$/, "Edit examination"],
  [/^\/admin\/topics\/[^/]+$/, "Edit lesson"],
  [/^\/admin\/settings\/[^/]+$/, "Admin settings"],
  [/^\/studio\/cbt\/weekly\/[^/]+$/, "Weekly examination"],
  [/^\/studio\/practice\/[^/]+$/, "Practice session"],
  [/^\/studio\/review\/[^/]+$/, "Attempt review"],
  [/^\/studio\/performance\/[^/]+$/, "Exam performance"],
  [/^\/studio\/subject\/[^/]+$/, "Subject lessons"],
  [/^\/studio\/topic\/[^/]+$/, "Lesson notes"],
];

export function pageSeo(pathname, origin = DEFAULT_SITE_URL) {
  const path = pathname.replace(/\/+$/, "") || "/";
  if (path === "/") {
    const url = siteOrigin(origin);
    return {
      title: HOME_TITLE, description: HOME_DESCRIPTION,
      robots: "index, follow, max-image-preview:large",
      canonical: url + "/", image: url + SOCIAL_IMAGE,
      schema: {
        "@context": "https://schema.org",
        "@graph": [
          { "@type": "Organization", "@id": url + "/#organization", name: BRAND,
            url: url + "/", logo: url + "/favicon-192.png" },
          { "@type": "WebSite", "@id": url + "/#website", name: BRAND,
            url: url + "/", description: HOME_DESCRIPTION,
            inLanguage: "en-NG", publisher: { "@id": url + "/#organization" } },
        ],
      },
    };
  }
  const label = Object.prototype.hasOwnProperty.call(titles, path)
    ? titles[path] : patterns.find(([pattern]) => pattern.test(path))?.[1];
  return {
    title: (label || "Page not found") + " | " + BRAND,
    description: null, robots: "noindex, nofollow", canonical: null, image: null, schema: null,
  };
}

/** Static entry pages share this metadata with client-side navigation. */
export function seoTags(page) {
  const tags = [["meta", { name: "robots", content: page.robots }]];
  if (page.canonical) {
    tags.push(
      ["meta", { name: "description", content: page.description }],
      ["link", { rel: "canonical", href: page.canonical }],
      ["meta", { property: "og:type", content: "website" }],
      ["meta", { property: "og:site_name", content: BRAND }],
      ["meta", { property: "og:locale", content: "en_NG" }],
      ["meta", { property: "og:title", content: page.title }],
      ["meta", { property: "og:description", content: page.description }],
      ["meta", { property: "og:url", content: page.canonical }],
      ["meta", { property: "og:image", content: page.image }],
      ["meta", { property: "og:image:width", content: "1200" }],
      ["meta", { property: "og:image:height", content: "630" }],
      ["meta", { property: "og:image:alt", content: "Richmirabel JAMB and WAEC exam preparation" }],
      ["meta", { name: "twitter:card", content: "summary_large_image" }],
      ["meta", { name: "twitter:title", content: page.title }],
      ["meta", { name: "twitter:description", content: page.description }],
      ["meta", { name: "twitter:image", content: page.image }],
      ["meta", { name: "twitter:image:alt", content: "Richmirabel JAMB and WAEC exam preparation" }],
    );
  }
  return tags;
}

export function applyPageSeo(doc, page) {
  doc.title = page.title;
  doc.head.querySelectorAll("[data-richmirabel-seo]").forEach(node => node.remove());
  for (const [tag, attrs] of seoTags(page)) {
    const node = doc.createElement(tag);
    node.setAttribute("data-richmirabel-seo", "");
    Object.entries(attrs).forEach(([name, value]) => node.setAttribute(name, value));
    doc.head.appendChild(node);
  }
  if (page.schema) {
    const node = doc.createElement("script");
    node.type = "application/ld+json";
    node.setAttribute("data-richmirabel-seo", "");
    node.textContent = JSON.stringify(page.schema);
    doc.head.appendChild(node);
  }
}
