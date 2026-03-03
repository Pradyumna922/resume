/**
 * atsEngine.ts
 * ATS (Applicant Tracking System) Analysis Engine.
 *
 * Parses job descriptions, extracts keywords, matches them against
 * the user's resume, and produces a detailed ATS compatibility report
 * with scores and optimization suggestions.
 */

import {
  ATSKeyword,
  ATSKeywordCategory,
  ATSScoreBreakdown,
  ATSSuggestion,
  ATSAnalysisResult,
  SavedResume,
} from "./types";

// ─── Industry Keyword Databases ──────────────────────────────────────────────

/** Common tech role keyword sets for augmented matching */
const ROLE_KEYWORDS: Record<string, string[]> = {
  "frontend developer": [
    "HTML",
    "CSS",
    "JavaScript",
    "TypeScript",
    "React",
    "Angular",
    "Vue",
    "Svelte",
    "Next.js",
    "Nuxt",
    "Webpack",
    "Vite",
    "Babel",
    "SASS",
    "LESS",
    "Tailwind",
    "Bootstrap",
    "Material UI",
    "Responsive Design",
    "Accessibility",
    "WCAG",
    "SEO",
    "PWA",
    "Web Components",
    "Redux",
    "Zustand",
    "GraphQL",
    "REST API",
    "Jest",
    "Cypress",
    "Playwright",
    "Storybook",
    "Figma",
    "Cross-browser",
    "Performance Optimization",
    "Lazy Loading",
  ],
  "backend developer": [
    "Node.js",
    "Python",
    "Java",
    "C#",
    "Go",
    "Rust",
    "Ruby",
    "PHP",
    "Express",
    "Django",
    "Flask",
    "FastAPI",
    "Spring Boot",
    ".NET",
    "REST API",
    "GraphQL",
    "gRPC",
    "Microservices",
    "Docker",
    "Kubernetes",
    "AWS",
    "Azure",
    "GCP",
    "PostgreSQL",
    "MySQL",
    "MongoDB",
    "Redis",
    "RabbitMQ",
    "Kafka",
    "CI/CD",
    "Jenkins",
    "GitHub Actions",
    "Terraform",
    "Serverless",
    "Lambda",
    "Authentication",
    "OAuth",
    "JWT",
    "Rate Limiting",
    "Caching",
    "Load Balancing",
    "Database Design",
    "SQL",
    "NoSQL",
  ],
  "full stack developer": [
    "React",
    "Angular",
    "Vue",
    "Node.js",
    "Python",
    "TypeScript",
    "JavaScript",
    "HTML",
    "CSS",
    "REST API",
    "GraphQL",
    "PostgreSQL",
    "MongoDB",
    "Redis",
    "Docker",
    "AWS",
    "CI/CD",
    "Git",
    "Agile",
    "Scrum",
    "Microservices",
    "Next.js",
    "Express",
    "Django",
    "Tailwind",
    "Testing",
    "Jest",
    "Full Stack",
    "End-to-End",
    "Responsive Design",
    "Authentication",
  ],
  "data scientist": [
    "Python",
    "R",
    "SQL",
    "Machine Learning",
    "Deep Learning",
    "TensorFlow",
    "PyTorch",
    "Scikit-learn",
    "Pandas",
    "NumPy",
    "Matplotlib",
    "Seaborn",
    "Jupyter",
    "Statistics",
    "A/B Testing",
    "Hypothesis Testing",
    "Natural Language Processing",
    "NLP",
    "Computer Vision",
    "Time Series",
    "Feature Engineering",
    "Data Visualization",
    "Tableau",
    "Power BI",
    "Spark",
    "Hadoop",
    "ETL",
    "Data Pipeline",
    "AWS SageMaker",
    "MLflow",
    "Model Deployment",
    "Regression",
    "Classification",
    "Clustering",
  ],
  "devops engineer": [
    "Docker",
    "Kubernetes",
    "AWS",
    "Azure",
    "GCP",
    "Terraform",
    "Ansible",
    "Jenkins",
    "GitHub Actions",
    "GitLab CI",
    "CircleCI",
    "CI/CD",
    "Infrastructure as Code",
    "IaC",
    "Linux",
    "Bash",
    "Python",
    "Go",
    "Monitoring",
    "Prometheus",
    "Grafana",
    "ELK Stack",
    "Datadog",
    "Networking",
    "Load Balancing",
    "Nginx",
    "HAProxy",
    "Security",
    "SSL/TLS",
    "Vault",
    "Secrets Management",
    "Helm",
    "ArgoCD",
    "Microservices",
    "Service Mesh",
    "Istio",
    "Serverless",
  ],
  "mobile developer": [
    "React Native",
    "Flutter",
    "Swift",
    "Kotlin",
    "Java",
    "Dart",
    "iOS",
    "Android",
    "Xcode",
    "Android Studio",
    "REST API",
    "GraphQL",
    "Firebase",
    "Push Notifications",
    "App Store",
    "Google Play",
    "Mobile UI/UX",
    "Responsive Design",
    "SQLite",
    "Realm",
    "State Management",
    "Redux",
    "BLoC",
    "MVVM",
    "Unit Testing",
    "CI/CD",
    "Fastlane",
    "Performance Optimization",
  ],
  "machine learning engineer": [
    "Python",
    "TensorFlow",
    "PyTorch",
    "Scikit-learn",
    "Deep Learning",
    "Neural Networks",
    "CNN",
    "RNN",
    "Transformer",
    "BERT",
    "GPT",
    "MLOps",
    "MLflow",
    "Kubeflow",
    "Model Serving",
    "TensorRT",
    "Docker",
    "Kubernetes",
    "AWS SageMaker",
    "Feature Store",
    "A/B Testing",
    "Data Pipeline",
    "Apache Spark",
    "SQL",
    "Model Training",
    "Hyperparameter Tuning",
    "Transfer Learning",
    "Computer Vision",
    "NLP",
    "Recommendation Systems",
  ],
  "cloud engineer": [
    "AWS",
    "Azure",
    "GCP",
    "Terraform",
    "CloudFormation",
    "ARM Templates",
    "EC2",
    "S3",
    "Lambda",
    "ECS",
    "EKS",
    "RDS",
    "DynamoDB",
    "VPC",
    "IAM",
    "Security Groups",
    "Cloud Security",
    "Cost Optimization",
    "Serverless",
    "API Gateway",
    "CloudFront",
    "CDN",
    "Docker",
    "Kubernetes",
    "Microservices",
    "CI/CD",
    "Monitoring",
    "CloudWatch",
    "Azure Monitor",
    "Logging",
    "Networking",
    "DNS",
    "Load Balancing",
    "Auto Scaling",
  ],
  "software engineer": [
    "Data Structures",
    "Algorithms",
    "System Design",
    "OOP",
    "Design Patterns",
    "SOLID",
    "Clean Code",
    "Code Review",
    "Git",
    "Agile",
    "Scrum",
    "Kanban",
    "CI/CD",
    "Unit Testing",
    "Integration Testing",
    "TDD",
    "REST API",
    "Microservices",
    "Docker",
    "Cloud",
    "SQL",
    "NoSQL",
    "Caching",
    "Performance",
    "JavaScript",
    "TypeScript",
    "Python",
    "Java",
    "C++",
    "Problem Solving",
    "Technical Documentation",
  ],
  "qa engineer": [
    "Test Automation",
    "Selenium",
    "Cypress",
    "Playwright",
    "Appium",
    "Jest",
    "Mocha",
    "Pytest",
    "JUnit",
    "TestNG",
    "Manual Testing",
    "API Testing",
    "Postman",
    "REST Assured",
    "Performance Testing",
    "JMeter",
    "Load Testing",
    "CI/CD",
    "Jenkins",
    "GitHub Actions",
    "Bug Tracking",
    "JIRA",
    "Test Cases",
    "Test Plans",
    "Regression Testing",
    "Smoke Testing",
    "UAT",
    "SQL",
    "Agile",
    "Scrum",
    "Quality Assurance",
  ],
  "product manager": [
    "Product Strategy",
    "Roadmap",
    "User Stories",
    "Requirements",
    "Agile",
    "Scrum",
    "Kanban",
    "Sprint Planning",
    "JIRA",
    "Confluence",
    "Notion",
    "Asana",
    "A/B Testing",
    "Analytics",
    "Google Analytics",
    "Mixpanel",
    "User Research",
    "Personas",
    "Customer Journey",
    "Wireframes",
    "Prototyping",
    "Figma",
    "Miro",
    "KPIs",
    "OKRs",
    "Metrics",
    "Revenue",
    "Stakeholder Management",
    "Cross-functional",
    "Market Research",
    "Competitive Analysis",
  ],
};

/** Common action verbs that ATS systems look for */
const ATS_ACTION_VERBS = [
  "achieved",
  "administered",
  "advanced",
  "analyzed",
  "architected",
  "automated",
  "built",
  "collaborated",
  "configured",
  "consolidated",
  "contributed",
  "coordinated",
  "created",
  "debugged",
  "delivered",
  "deployed",
  "designed",
  "developed",
  "documented",
  "drove",
  "eliminated",
  "enabled",
  "engineered",
  "enhanced",
  "established",
  "evaluated",
  "executed",
  "expedited",
  "facilitated",
  "formulated",
  "generated",
  "identified",
  "implemented",
  "improved",
  "increased",
  "influenced",
  "initiated",
  "innovated",
  "integrated",
  "introduced",
  "launched",
  "led",
  "maintained",
  "managed",
  "mentored",
  "migrated",
  "modernized",
  "monitored",
  "negotiated",
  "optimized",
  "orchestrated",
  "overhauled",
  "partnered",
  "performed",
  "pioneered",
  "planned",
  "produced",
  "programmed",
  "proposed",
  "published",
  "re-architected",
  "rebuilt",
  "reduced",
  "refactored",
  "resolved",
  "restructured",
  "revamped",
  "scaled",
  "secured",
  "simplified",
  "solved",
  "spearheaded",
  "stabilized",
  "standardized",
  "streamlined",
  "strengthened",
  "supervised",
  "sustained",
  "tested",
  "trained",
  "transformed",
  "troubleshot",
  "unified",
  "upgraded",
  "utilized",
];

/** Common soft skills ATS systems look for */
const SOFT_SKILLS = [
  "leadership",
  "communication",
  "teamwork",
  "collaboration",
  "problem solving",
  "problem-solving",
  "critical thinking",
  "time management",
  "adaptability",
  "creativity",
  "innovation",
  "attention to detail",
  "analytical",
  "initiative",
  "self-motivated",
  "mentoring",
  "cross-functional",
  "stakeholder management",
  "decision making",
  "conflict resolution",
  "presentation",
  "project management",
  "strategic thinking",
  "negotiation",
];

/** Common certifications */
const CERTIFICATIONS = [
  "AWS Certified",
  "Azure Certified",
  "Google Cloud Certified",
  "PMP",
  "Scrum Master",
  "CISSP",
  "CompTIA",
  "Kubernetes Certified",
  "CKA",
  "CKAD",
  "Terraform Certified",
  "Docker Certified",
  "Oracle Certified",
  "Microsoft Certified",
  "ITIL",
  "Six Sigma",
  "TOGAF",
];

/** Education-related keywords */
const EDUCATION_KEYWORDS = [
  "bachelor",
  "master",
  "phd",
  "doctorate",
  "mba",
  "b.s.",
  "m.s.",
  "b.a.",
  "m.a.",
  "b.sc",
  "m.sc",
  "computer science",
  "software engineering",
  "information technology",
  "electrical engineering",
  "mathematics",
  "statistics",
  "data science",
  "artificial intelligence",
];

/** Experience level indicators */
const EXPERIENCE_PATTERNS = [
  /(\d+)\+?\s*(?:years?|yrs?)\s*(?:of\s+)?(?:experience|exp)/gi,
  /(?:experience|exp)\s*(?:of\s+)?(\d+)\+?\s*(?:years?|yrs?)/gi,
  /(\d+)\s*-\s*(\d+)\s*(?:years?|yrs?)/gi,
  /(?:senior|lead|principal|staff|junior|mid[- ]?level|entry[- ]?level)/gi,
];

// ─── Main Analysis Function ──────────────────────────────────────────────────

/**
 * Perform a complete ATS analysis of the resume against a job description.
 */
export function analyzeATS(
  jobDescription: string,
  resume: SavedResume,
): ATSAnalysisResult {
  const jdLower = jobDescription.toLowerCase();

  // 1. Parse job metadata
  const jobTitle = extractJobTitle(jobDescription);
  const company = extractCompany(jobDescription);
  const requiredExperience = extractRequiredExperience(jobDescription);
  const requiredEducation = extractRequiredEducation(jobDescription);

  // 2. Build the full resume text for matching
  const resumeText = buildResumeText(resume);
  const resumeLower = resumeText.toLowerCase();

  // 3. Extract all keywords from JD
  const keywords = extractKeywords(jobDescription, resumeLower);

  // 4. Get industry-specific suggestions
  const industryKeywords = getIndustryKeywords(jobTitle, jdLower, resumeLower);

  // 5. Separate matched vs missing
  const matchedKeywords = keywords.filter((k) => k.matched);
  const missingKeywords = keywords.filter((k) => !k.matched);

  // 6. Calculate scores
  const score = calculateATSScore(keywords, resumeText, resume, jobDescription);

  // 7. Generate suggestions
  const suggestions = generateSuggestions(
    missingKeywords,
    score,
    resume,
    jobDescription,
    resumeText,
  );

  return {
    jobTitle,
    company,
    score,
    keywords,
    missingKeywords,
    matchedKeywords,
    suggestions,
    requiredExperience,
    requiredEducation,
    industryKeywords,
    analyzedAt: Date.now(),
  };
}

// ─── Job Description Parsing ─────────────────────────────────────────────────

/**
 * Extract the job title from a job description.
 */
function extractJobTitle(jd: string): string {
  const lines = jd
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);

  // Common patterns for job titles
  const titlePatterns = [
    /(?:job\s*title|position|role)\s*[:：]\s*(.+)/i,
    /(?:we(?:'re| are)\s+(?:looking|hiring)\s+(?:for\s+)?(?:a|an)\s+)(.+?)(?:\s+(?:to|who|with))/i,
    /(?:hiring|seeking|recruiting)\s+(?:a|an)\s+(.+?)(?:\s+(?:to|who|with|$))/i,
  ];

  for (const pattern of titlePatterns) {
    const match = jd.match(pattern);
    if (match && match[1]) {
      return match[1].trim().substring(0, 80);
    }
  }

  // Fallback: first non-empty line that looks like a title
  for (const line of lines.slice(0, 5)) {
    if (
      line.length > 5 &&
      line.length < 80 &&
      !line.toLowerCase().startsWith("about") &&
      !line.toLowerCase().startsWith("company") &&
      !line.toLowerCase().includes("description") &&
      /developer|engineer|manager|designer|analyst|architect|lead|specialist|consultant/i.test(
        line,
      )
    ) {
      return line;
    }
  }

  // Last fallback: first line
  return lines[0]?.substring(0, 80) || "Unknown Position";
}

/**
 * Extract the company name from a job description.
 */
function extractCompany(jd: string): string {
  const patterns = [
    /(?:company|organization|employer)\s*[:：]\s*(.+)/i,
    /(?:at|@)\s+([A-Z][\w\s&.]+?)(?:\s*[,.]|\s+(?:is|we|are|has))/i,
    /([A-Z][\w\s&.]+?)\s+is\s+(?:looking|hiring|seeking)/i,
    /(?:about|join)\s+([A-Z][\w\s&.]+?)(?:\s*[,.]|\s+(?:and|is|we))/i,
  ];

  for (const pattern of patterns) {
    const match = jd.match(pattern);
    if (match && match[1] && match[1].trim().length > 1) {
      return match[1].trim().substring(0, 60);
    }
  }

  return "Unknown Company";
}

/**
 * Extract required years of experience from a JD.
 */
function extractRequiredExperience(jd: string): string | null {
  const patterns = [
    /(\d+)\+?\s*(?:years?|yrs?)\s*(?:of\s+)?(?:experience|expertise|background)/i,
    /(?:experience|expertise|background)\s*(?:of\s+)?(\d+)\+?\s*(?:years?|yrs?)/i,
    /(\d+)\s*-\s*(\d+)\s*(?:years?|yrs?)\s*(?:of\s+)?(?:experience|expertise)/i,
    /(?:minimum|at\s+least)\s+(\d+)\s*(?:years?|yrs?)/i,
  ];

  for (const pattern of patterns) {
    const match = jd.match(pattern);
    if (match) {
      if (match[2]) {
        return `${match[1]}-${match[2]} years`;
      }
      return `${match[1]}+ years`;
    }
  }

  // Level detection
  if (/\bsenior\b/i.test(jd)) {
    return "5+ years (Senior)";
  }
  if (/\blead\b/i.test(jd)) {
    return "7+ years (Lead)";
  }
  if (/\bprincipal\b/i.test(jd)) {
    return "10+ years (Principal)";
  }
  if (/\bjunior\b/i.test(jd)) {
    return "0-2 years (Junior)";
  }
  if (/\bmid[- ]?level\b/i.test(jd)) {
    return "3-5 years (Mid-Level)";
  }
  if (/\bentry[- ]?level\b/i.test(jd)) {
    return "0-1 years (Entry-Level)";
  }

  return null;
}

/**
 * Extract required education from a JD.
 */
function extractRequiredEducation(jd: string): string | null {
  const jdLower = jd.toLowerCase();

  if (/\bphd\b|\bdoctorate\b/.test(jdLower)) {
    return "Ph.D.";
  }
  if (/\bmaster(?:'?s)?\b|\bm\.?s\.?\b|\bm\.?a\.?\b/.test(jdLower)) {
    return "Master's Degree";
  }
  if (/\bmba\b/.test(jdLower)) {
    return "MBA";
  }
  if (/\bbachelor(?:'?s)?\b|\bb\.?s\.?\b|\bb\.?a\.?\b/.test(jdLower)) {
    return "Bachelor's Degree";
  }
  if (/\bdegree\b/.test(jdLower)) {
    return "Degree Required";
  }

  return null;
}

// ─── Keyword Extraction ──────────────────────────────────────────────────────

/**
 * Extract all relevant keywords from the job description and check
 * if they appear in the resume.
 */
function extractKeywords(jd: string, resumeLower: string): ATSKeyword[] {
  const keywords: ATSKeyword[] = [];
  const seen = new Set<string>();
  const jdLower = jd.toLowerCase();

  // 1. Extract technical skills / tools
  const techKeywords = extractTechKeywords(jd);
  for (const kw of techKeywords) {
    const key = kw.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      const freq = countOccurrences(jdLower, key);
      keywords.push({
        text: kw,
        frequency: freq,
        category: categorizeTechKeyword(kw),
        matched: matchesWholeWord(resumeLower, key),
        weight: Math.min(5, freq + 2),
      });
    }
  }

  // 2. Extract soft skills
  for (const skill of SOFT_SKILLS) {
    if (matchesWholeWord(jdLower, skill.toLowerCase())) {
      const key = skill.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        keywords.push({
          text: titleCase(skill),
          frequency: countOccurrences(jdLower, key),
          category: "soft-skill",
          matched: matchesWholeWord(resumeLower, key),
          weight: 2,
        });
      }
    }
  }

  // 3. Extract certifications
  for (const cert of CERTIFICATIONS) {
    if (matchesWholeWord(jdLower, cert.toLowerCase())) {
      const key = cert.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        keywords.push({
          text: cert,
          frequency: countOccurrences(jdLower, key),
          category: "certification",
          matched: matchesWholeWord(resumeLower, key),
          weight: 4,
        });
      }
    }
  }

  // 4. Extract education keywords
  for (const edu of EDUCATION_KEYWORDS) {
    if (matchesWholeWord(jdLower, edu)) {
      const key = edu.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        keywords.push({
          text: titleCase(edu),
          frequency: countOccurrences(jdLower, key),
          category: "education",
          matched: matchesWholeWord(resumeLower, key),
          weight: 3,
        });
      }
    }
  }

  // 5. Extract action verbs mentioned in JD requirements
  for (const verb of ATS_ACTION_VERBS) {
    if (matchesWholeWord(jdLower, verb)) {
      const key = verb.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        keywords.push({
          text: titleCase(verb),
          frequency: countOccurrences(jdLower, key),
          category: "action-verb",
          matched: matchesWholeWord(resumeLower, key),
          weight: 1,
        });
      }
    }
  }

  // 6. Extract custom n-gram phrases from requirements sections
  const requirementPhrases = extractRequirementPhrases(jd);
  for (const phrase of requirementPhrases) {
    const key = phrase.toLowerCase();
    if (!seen.has(key) && key.length > 3) {
      seen.add(key);
      keywords.push({
        text: phrase,
        frequency: 1,
        category: "hard-skill",
        matched: matchesWholeWord(resumeLower, key),
        weight: 3,
      });
    }
  }

  // Sort by weight desc, then frequency desc
  keywords.sort((a, b) => b.weight - a.weight || b.frequency - a.frequency);

  return keywords;
}

/**
 * Extract technical keywords from the JD using pattern matching.
 */
function extractTechKeywords(jd: string): string[] {
  const found: string[] = [];
  const jdLower = jd.toLowerCase();

  // Expanded tech keywords to detect
  const techDatabase: string[] = [
    // Languages (removed single-letter ambiguous ones like C, R)
    "JavaScript",
    "TypeScript",
    "Python",
    "Java",
    "C#",
    "C++",
    "Golang",
    "Go lang",
    "Rust",
    "Ruby",
    "PHP",
    "Swift",
    "Kotlin",
    "Dart",
    "Scala",
    "R lang",
    "Perl",
    "Lua",
    "Elixir",
    "Haskell",
    "Clojure",
    "Objective-C",
    "Assembly",
    "MATLAB",
    "Shell",
    "Bash",
    "PowerShell",
    // Frontend
    "React",
    "React.js",
    "Angular",
    "Vue",
    "Vue.js",
    "Svelte",
    "Next.js",
    "Nuxt",
    "Gatsby",
    "Remix",
    "Astro",
    "HTML",
    "CSS",
    "SASS",
    "SCSS",
    "LESS",
    "Tailwind",
    "Tailwind CSS",
    "Bootstrap",
    "Material UI",
    "Chakra UI",
    "Styled Components",
    "Emotion",
    "Webpack",
    "Vite",
    "Rollup",
    "Babel",
    "ESLint",
    "Prettier",
    // Backend
    "Node.js",
    "Express",
    "Express.js",
    "NestJS",
    "Fastify",
    "Koa",
    "Django",
    "Flask",
    "FastAPI",
    "Spring",
    "Spring Boot",
    ".NET",
    "ASP.NET",
    "Rails",
    "Ruby on Rails",
    "Laravel",
    "Symfony",
    "Phoenix",
    "Gin framework",
    "Echo",
    "Fiber",
    // Databases
    "PostgreSQL",
    "MySQL",
    "MariaDB",
    "SQLite",
    "SQL Server",
    "Oracle",
    "MongoDB",
    "DynamoDB",
    "Cassandra",
    "CouchDB",
    "Redis",
    "Memcached",
    "Elasticsearch",
    "Neo4j",
    "InfluxDB",
    "Supabase",
    "Firebase",
    "PlanetScale",
    // Cloud
    "AWS",
    "Amazon Web Services",
    "Azure",
    "Google Cloud",
    "GCP",
    "EC2",
    "S3",
    "Lambda",
    "ECS",
    "EKS",
    "RDS",
    "CloudFormation",
    "CloudFront",
    "API Gateway",
    "SQS",
    "SNS",
    "Kinesis",
    "App Service",
    "Azure Functions",
    "Cosmos DB",
    "Cloud Functions",
    "Cloud Run",
    "BigQuery",
    "Heroku",
    "Vercel",
    "Netlify",
    "DigitalOcean",
    "Linode",
    // DevOps
    "Docker",
    "Kubernetes",
    "K8s",
    "Helm",
    "Istio",
    "Terraform",
    "Ansible",
    "Puppet",
    "Chef",
    "Jenkins",
    "GitHub Actions",
    "GitLab CI",
    "CircleCI",
    "Travis CI",
    "ArgoCD",
    "Flux",
    "Spinnaker",
    "Nginx",
    "Apache",
    "HAProxy",
    "Traefik",
    "Prometheus",
    "Grafana",
    "Datadog",
    "New Relic",
    "Splunk",
    "ELK Stack",
    "Logstash",
    "Kibana",
    // Testing
    "Jest",
    "Mocha",
    "Chai",
    "Jasmine",
    "Karma",
    "Cypress",
    "Playwright",
    "Selenium",
    "Puppeteer",
    "Pytest",
    "JUnit",
    "TestNG",
    "Mockito",
    "Postman",
    "SoapUI",
    // Mobile
    "React Native",
    "Flutter",
    "SwiftUI",
    "Jetpack Compose",
    "Expo",
    "Ionic",
    "Capacitor",
    "Cordova",
    // Data & ML
    "TensorFlow",
    "PyTorch",
    "Scikit-learn",
    "Keras",
    "Pandas",
    "NumPy",
    "Matplotlib",
    "Seaborn",
    "Jupyter",
    "Apache Spark",
    "Hadoop",
    "Kafka",
    "Airflow",
    "dbt",
    "Snowflake",
    "Redshift",
    "MLflow",
    "Kubeflow",
    "SageMaker",
    "Hugging Face",
    // Tools & Concepts
    "Git",
    "SVN",
    "Mercurial",
    "Agile",
    "Scrum",
    "Kanban",
    "SAFe",
    "JIRA",
    "Confluence",
    "Notion",
    "Linear",
    "Figma",
    "Sketch",
    "Adobe XD",
    "REST",
    "REST API",
    "GraphQL",
    "gRPC",
    "WebSocket",
    "Microservices",
    "Monolith",
    "Event-Driven",
    "CQRS",
    "OAuth",
    "JWT",
    "SAML",
    "SSO",
    "CI/CD",
    "DevOps",
    "SRE",
    "MLOps",
    "OOP",
    "Functional Programming",
    "TDD",
    "BDD",
    "DDD",
    "SOLID",
    "Design Patterns",
    "Clean Architecture",
    "System Design",
    "Data Structures",
    "Algorithms",
    // Data formats / ORMs
    "JSON",
    "XML",
    "YAML",
    "Protobuf",
    "Avro",
    "Prisma",
    "Sequelize",
    "TypeORM",
    "Mongoose",
    "SQLAlchemy",
    "Hibernate",
    "Entity Framework",
    // Security
    "OWASP",
    "Penetration Testing",
    "Encryption",
    "SSL",
    "TLS",
    "HTTPS",
    "WAF",
    "IAM",
    "Vault",
    "Secrets Management",
  ];

  for (const tech of techDatabase) {
    const techLower = tech.toLowerCase();
    // Use word-boundary matching to prevent false positives
    if (matchesWholeWord(jd, techLower)) {
      found.push(tech);
    }
  }

  return found;
}

/**
 * Extract requirement phrases from sections that start with bullets or "requirements"
 */
function extractRequirementPhrases(jd: string): string[] {
  const phrases: string[] = [];
  const lines = jd.split("\n");

  let inRequirements = false;

  for (const line of lines) {
    const trimmed = line.trim();
    const lower = trimmed.toLowerCase();

    // Detect requirements section
    if (
      /^(?:requirements|qualifications|must.have|skills|what.you.(?:need|bring)|what.we.(?:need|look))/i.test(
        lower,
      )
    ) {
      inRequirements = true;
      continue;
    }

    // Detect end of requirements section
    if (
      inRequirements &&
      /^(?:benefits|perks|about|what.we.offer|nice.to.have|compensation)/i.test(
        lower,
      )
    ) {
      inRequirements = false;
      continue;
    }

    if (inRequirements && /^[-•*●○▪▸▹→]\s*/.test(trimmed)) {
      const cleaned = trimmed.replace(/^[-•*●○▪▸▹→]\s*/, "").trim();
      if (cleaned.length > 5 && cleaned.length < 100) {
        // Extract the key phrase (remove common prefixes)
        const phrase = cleaned
          .replace(
            /^(?:experience with|knowledge of|proficiency in|familiarity with|understanding of|ability to)\s+/i,
            "",
          )
          .replace(/\s*\(.*?\)\s*/g, " ")
          .trim();
        if (phrase.length > 3) {
          // Only add multi-word phrases that aren't already in our tech database
          const words = phrase.split(/\s+/);
          if (words.length >= 2 && words.length <= 6) {
            phrases.push(phrase);
          }
        }
      }
    }
  }

  return phrases;
}

// ─── Scoring ─────────────────────────────────────────────────────────────────

/**
 * Calculate the comprehensive ATS score.
 */
function calculateATSScore(
  keywords: ATSKeyword[],
  resumeText: string,
  resume: SavedResume,
  _jd: string,
): ATSScoreBreakdown {
  const resumeLower = resumeText.toLowerCase();

  // 1. Keyword Match Score (0-100)
  const totalKeywords = keywords.length || 1;
  const matchedCount = keywords.filter((k) => k.matched).length;
  const weightedMatched = keywords
    .filter((k) => k.matched)
    .reduce((s, k) => s + k.weight, 0);
  const totalWeight = keywords.reduce((s, k) => s + k.weight, 0) || 1;
  const keywordMatch = Math.round((weightedMatched / totalWeight) * 100);

  // 2. Skills Alignment (0-100)
  const hardSkills = keywords.filter(
    (k) => k.category === "hard-skill" || k.category === "tool",
  );
  const matchedHard = hardSkills.filter((k) => k.matched).length;
  const skillsAlignment =
    hardSkills.length > 0
      ? Math.round((matchedHard / hardSkills.length) * 100)
      : 50;

  // 3. Experience Relevance (0-100)
  let experienceRelevance = 20; // Low base — must earn it

  // Check if resume has projects
  if (resume.projects.length > 0) {
    experienceRelevance += 10;
  }
  if (resume.projects.length >= 3) {
    experienceRelevance += 10;
  }
  if (resume.projects.length >= 5) {
    experienceRelevance += 5;
  }

  // Check if experience entries exist
  if (resume.profile.experience.length > 0) {
    experienceRelevance += 10;
  }
  if (resume.profile.experience.length >= 2) {
    experienceRelevance += 5;
  }

  // Check for quantified achievements (numbers in bullets)
  const allBullets = [
    ...resume.projects.flatMap((p) => p.bullets),
    ...resume.profile.experience.flatMap((e) => e.bullets),
  ];
  const quantifiedBullets = allBullets.filter((b) =>
    /\d+%|\d+x|\d+\+|\$[\d,]+|\d{2,}/.test(b),
  );
  const quantRatio =
    allBullets.length > 0 ? quantifiedBullets.length / allBullets.length : 0;
  experienceRelevance += Math.round(quantRatio * 30); // Up to 30 pts for quantified bullets

  // Bonus for matching keywords in experience bullets
  const hardSkillKeywords = keywords.filter(
    (k) => k.category === "hard-skill" || k.category === "tool",
  );
  const bulletsText = allBullets.join(" ").toLowerCase();
  const bulletKeywordHits = hardSkillKeywords.filter((k) =>
    matchesWholeWord(bulletsText, k.text.toLowerCase()),
  ).length;
  const bulletRelevance =
    hardSkillKeywords.length > 0
      ? bulletKeywordHits / hardSkillKeywords.length
      : 0;
  experienceRelevance += Math.round(bulletRelevance * 10);

  experienceRelevance = Math.min(100, experienceRelevance);

  // 4. Formatting Score (0-100)
  let formatting = 30; // Low base — must have proper sections

  // Check for proper sections
  if (resume.profile.fullName) {
    formatting += 8;
  }
  if (resume.profile.email) {
    formatting += 8;
  }
  if (resume.profile.phone) {
    formatting += 5;
  }
  if (resume.profile.summary && resume.profile.summary.length > 50) {
    formatting += 12;
  }
  if (resume.profile.summary && resume.profile.summary.length > 150) {
    formatting += 5;
  }
  if (resume.profile.skills.length > 0) {
    formatting += 10;
  }
  if (resume.profile.skills.length >= 3) {
    formatting += 5;
  }
  if (resume.profile.education.length > 0) {
    formatting += 7;
  }
  if (resume.profile.linkedin) {
    formatting += 5;
  }
  if (resume.profile.github) {
    formatting += 5;
  }

  formatting = Math.min(100, formatting);

  // 5. Action Verbs Score (0-100)
  const usedVerbs = ATS_ACTION_VERBS.filter((v) =>
    matchesWholeWord(resumeLower, v),
  );
  const actionVerbs = Math.min(100, Math.round((usedVerbs.length / 20) * 100));

  // Overall = weighted average
  const overall = Math.round(
    keywordMatch * 0.4 +
      skillsAlignment * 0.25 +
      experienceRelevance * 0.15 +
      formatting * 0.1 +
      actionVerbs * 0.1,
  );

  return {
    overall: Math.min(100, Math.max(0, overall)),
    keywordMatch,
    skillsAlignment,
    experienceRelevance,
    formatting,
    actionVerbs,
  };
}

// ─── Suggestion Generation ───────────────────────────────────────────────────

/**
 * Generate prioritized optimization suggestions.
 */
function generateSuggestions(
  missingKeywords: ATSKeyword[],
  score: ATSScoreBreakdown,
  resume: SavedResume,
  jd: string,
  resumeText: string,
): ATSSuggestion[] {
  const suggestions: ATSSuggestion[] = [];
  const resumeLower = resumeText.toLowerCase();

  // 1. Critical missing hard skills
  const criticalMissing = missingKeywords.filter(
    (k) =>
      (k.category === "hard-skill" || k.category === "tool") && k.weight >= 3,
  );
  if (criticalMissing.length > 0) {
    const topMissing = criticalMissing.slice(0, 8).map((k) => k.text);
    suggestions.push({
      priority: "critical",
      title: "Add Missing Technical Skills",
      description: `Your resume is missing ${criticalMissing.length} critical technical keywords from the job description. Add these to your skills section and weave them into your project descriptions.`,
      category: "keyword",
      example: `Missing: ${topMissing.join(", ")}`,
    });
  }

  // 2. Missing soft skills
  const missingSoft = missingKeywords.filter(
    (k) => k.category === "soft-skill",
  );
  if (missingSoft.length > 0) {
    suggestions.push({
      priority: "medium",
      title: "Include Soft Skills",
      description: `The job description mentions ${missingSoft.length} soft skills not found in your resume. Incorporate these naturally into your experience descriptions.`,
      category: "skills",
      example: `Missing: ${missingSoft.map((k) => k.text).join(", ")}`,
    });
  }

  // 3. Certifications
  const missingCerts = missingKeywords.filter(
    (k) => k.category === "certification",
  );
  if (missingCerts.length > 0) {
    suggestions.push({
      priority: "high",
      title: "Add Relevant Certifications",
      description: `The JD mentions certifications you don't have listed. If you hold any of these, add them to boost your ATS score significantly.`,
      category: "skills",
      example: `Mentioned: ${missingCerts.map((k) => k.text).join(", ")}`,
    });
  }

  // 4. Quantify achievements
  const allBullets = [
    ...resume.projects.flatMap((p) => p.bullets),
    ...resume.profile.experience.flatMap((e) => e.bullets),
  ];
  const quantifiedCount = allBullets.filter((b) =>
    /\d+%|\d+x|\$[\d,]+|\d{3,}/.test(b),
  ).length;
  if (quantifiedCount < 3) {
    suggestions.push({
      priority: "high",
      title: "Quantify Your Achievements",
      description: `Only ${quantifiedCount} of your bullet points contain measurable metrics. ATS systems and recruiters prefer quantified results.`,
      category: "content",
      example: `Instead of "Improved performance" → "Improved API response time by 40%, reducing p95 latency from 800ms to 480ms"`,
    });
  }

  // 5. Action verbs
  if (score.actionVerbs < 50) {
    const unusedVerbs = ATS_ACTION_VERBS.filter(
      (v) => !resumeLower.includes(v),
    );
    const suggested = unusedVerbs.slice(0, 10).map(titleCase);
    suggestions.push({
      priority: "medium",
      title: "Use Stronger Action Verbs",
      description: `Your resume could benefit from more powerful action verbs. Start each bullet point with a strong verb.`,
      category: "content",
      example: `Try using: ${suggested.join(", ")}`,
    });
  }

  // 6. Summary optimization
  if (!resume.profile.summary || resume.profile.summary.length < 50) {
    suggestions.push({
      priority: "high",
      title: "Add a Professional Summary",
      description: `A targeted professional summary at the top of your resume helps ATS systems understand your fit. Include the job title and 2-3 key skills from the JD.`,
      category: "formatting",
      example: `"Results-driven [Job Title] with X+ years of experience in [Key Tech 1], [Key Tech 2], and [Key Tech 3]. Proven track record of..."`,
    });
  } else {
    // Check if summary contains job-relevant keywords
    const summaryLower = resume.profile.summary.toLowerCase();
    const jdTitle = extractJobTitle(jd).toLowerCase();
    if (!summaryLower.includes(jdTitle.split(" ")[0])) {
      suggestions.push({
        priority: "medium",
        title: "Tailor Your Summary",
        description: `Your professional summary doesn't mention the target role. Customize it to include the job title and key technologies.`,
        category: "formatting",
      });
    }
  }

  // 7. Projects count
  if (resume.projects.length === 0) {
    suggestions.push({
      priority: "critical",
      title: "Add Projects to Your Resume",
      description: `You have no projects in your resume. Go back to the dashboard and add relevant projects to demonstrate your technical skills.`,
      category: "experience",
    });
  } else if (resume.projects.length < 3) {
    suggestions.push({
      priority: "medium",
      title: "Add More Projects",
      description: `Having ${resume.projects.length} project(s) is a start, but aim for 3-5 relevant projects to strengthen your resume.`,
      category: "experience",
    });
  }

  // 8. Skills section
  if (resume.profile.skills.length === 0) {
    suggestions.push({
      priority: "critical",
      title: "Add a Skills Section",
      description: `Your resume has no skills section. This is one of the most important sections for ATS matching. Add categorized skills.`,
      category: "skills",
    });
  }

  // 9. Education
  if (
    resume.profile.education.length === 0 &&
    /\bdegree\b|\bbachelor\b|\bmaster\b/i.test(jd)
  ) {
    suggestions.push({
      priority: "high",
      title: "Add Education Details",
      description: `The job description mentions education requirements but your resume has no education section.`,
      category: "formatting",
    });
  }

  // 10. Contact info completeness
  const missingContact: string[] = [];
  if (!resume.profile.email) {
    missingContact.push("email");
  }
  if (!resume.profile.phone) {
    missingContact.push("phone");
  }
  if (!resume.profile.linkedin) {
    missingContact.push("LinkedIn URL");
  }
  if (!resume.profile.github) {
    missingContact.push("GitHub URL");
  }
  if (missingContact.length > 0) {
    suggestions.push({
      priority: "low",
      title: "Complete Contact Information",
      description: `Your resume is missing: ${missingContact.join(", ")}. Complete contact info helps recruiters reach you.`,
      category: "formatting",
    });
  }

  // Sort: critical → high → medium → low
  const priorityOrder = { critical: 0, high: 1, medium: 2, low: 3 };
  suggestions.sort(
    (a, b) => priorityOrder[a.priority] - priorityOrder[b.priority],
  );

  return suggestions;
}

// ─── Industry Keyword Suggestions ────────────────────────────────────────────

/**
 * Get role-specific keyword suggestions that are missing from the resume.
 */
function getIndustryKeywords(
  jobTitle: string,
  jdLower: string,
  resumeLower: string,
): string[] {
  const titleLower = jobTitle.toLowerCase();

  // Find the best matching role
  let bestRole = "";
  let bestScore = 0;

  for (const role of Object.keys(ROLE_KEYWORDS)) {
    const roleWords = role.split(" ");
    let score = 0;
    for (const word of roleWords) {
      if (titleLower.includes(word) || jdLower.includes(word)) {
        score++;
      }
    }
    if (score > bestScore) {
      bestScore = score;
      bestRole = role;
    }
  }

  if (!bestRole || bestScore === 0) {
    return [];
  }

  // Return keywords not already in resume
  return ROLE_KEYWORDS[bestRole]
    .filter((kw) => !matchesWholeWord(resumeLower, kw.toLowerCase()))
    .slice(0, 15);
}

// ─── Utility Functions ───────────────────────────────────────────────────────

/**
 * Build a single searchable text from the entire resume.
 */
function buildResumeText(resume: SavedResume): string {
  const parts: string[] = [];

  const p = resume.profile;
  parts.push(p.fullName, p.title, p.summary);

  // Skills
  for (const cat of p.skills) {
    parts.push(cat.category, ...cat.items);
  }

  // Experience
  for (const exp of p.experience) {
    parts.push(exp.role, exp.company, ...exp.bullets, ...exp.technologies);
  }

  // Education
  for (const edu of p.education) {
    parts.push(edu.degree, edu.institution);
  }

  // Certifications
  parts.push(...p.certifications);

  // Projects
  for (const proj of resume.projects) {
    parts.push(
      proj.displayName,
      proj.description,
      ...proj.bullets,
      ...proj.techStack,
    );
  }

  return parts.filter(Boolean).join(" ");
}

/**
 * Count occurrences of a word/phrase in text using word boundaries.
 */
function countOccurrences(text: string, sub: string): number {
  const escaped = sub.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const regex = new RegExp(`\\b${escaped}\\b`, "gi");
  const matches = text.match(regex);
  return matches ? matches.length : 0;
}

/**
 * Check if a keyword appears as a whole word in text (not as part of another word).
 * For short keywords (<=3 chars), requires exact word boundary match.
 */
function matchesWholeWord(text: string, keyword: string): boolean {
  const escaped = keyword.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const regex = new RegExp(`\\b${escaped}\\b`, "i");
  return regex.test(text);
}

/**
 * Convert a string to Title Case.
 */
function titleCase(s: string): string {
  return s.replace(/\b\w/g, (c) => c.toUpperCase());
}

/**
 * Categorize a tech keyword into the right ATS category.
 */
function categorizeTechKeyword(kw: string): ATSKeywordCategory {
  const kwLower = kw.toLowerCase();
  const tools = [
    "docker",
    "kubernetes",
    "jenkins",
    "git",
    "jira",
    "postman",
    "figma",
    "slack",
    "notion",
    "terraform",
    "ansible",
    "helm",
    "webpack",
    "vite",
    "babel",
    "eslint",
    "prettier",
    "prometheus",
    "grafana",
    "datadog",
    "splunk",
    "nginx",
  ];
  if (tools.some((t) => kwLower.includes(t))) {
    return "tool";
  }
  return "hard-skill";
}
