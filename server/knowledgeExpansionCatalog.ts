import type { CuratedPermissiveDataset } from "./knowledgeDatasetSync.ts";

export interface DeepTechDocSpec {
  id: string;
  domain:
    | "programming"
    | "web_dev"
    | "databases"
    | "devops_linux"
    | "algorithms_cs"
    | "ai_ml"
    | "networking_security"
    | "multilingual_hi";
  title: string;
  license: string;
  format: "text" | "json" | "csv";
  chunkMode: "markdown" | "code";
  sourceUrl: string;
  downloadUrl: string;
  description: string;
}

export const DEEP_TECH_KNOWLEDGE_CATALOG: DeepTechDocSpec[] = [
  // ── Programming Languages (MIT: LeCoupa/awesome-cheatsheets) ──
  {
    id: "docs-python-cheatsheet",
    domain: "programming",
    title: "Python Complete Cheatsheet & Examples",
    license: "MIT",
    format: "text",
    chunkMode: "markdown",
    sourceUrl: "https://github.com/LeCoupa/awesome-cheatsheets",
    downloadUrl: "https://raw.githubusercontent.com/LeCoupa/awesome-cheatsheets/master/languages/python.md",
    description: "Python syntax, data types, loops, functions, classes, comprehensions, and stdlib examples.",
  },
  {
    id: "docs-javascript-cheatsheet",
    domain: "programming",
    title: "JavaScript Cheatsheet & Examples",
    license: "MIT",
    format: "text",
    chunkMode: "code",
    sourceUrl: "https://github.com/LeCoupa/awesome-cheatsheets",
    downloadUrl: "https://raw.githubusercontent.com/LeCoupa/awesome-cheatsheets/master/languages/javascript.js",
    description: "Modern JavaScript ES6+, promises, arrays, DOM, objects, and patterns.",
  },
  {
    id: "docs-typescript-cheatsheet",
    domain: "programming",
    title: "TypeScript Complete Reference",
    license: "MIT",
    format: "text",
    chunkMode: "markdown",
    sourceUrl: "https://github.com/LeCoupa/awesome-cheatsheets",
    downloadUrl: "https://raw.githubusercontent.com/LeCoupa/awesome-cheatsheets/master/languages/typescript.md",
    description: "TypeScript types, interfaces, generics, narrowing, utility types, and examples.",
  },
  {
    id: "docs-java-cheatsheet",
    domain: "programming",
    title: "Java Programming Cheatsheet",
    license: "MIT",
    format: "text",
    chunkMode: "markdown",
    sourceUrl: "https://github.com/LeCoupa/awesome-cheatsheets",
    downloadUrl: "https://raw.githubusercontent.com/LeCoupa/awesome-cheatsheets/master/languages/java.md",
    description: "Java OOP, collections, streams, exceptions, threads, and syntax examples.",
  },
  {
    id: "docs-golang-cheatsheet",
    domain: "programming",
    title: "Go (Golang) Cheatsheet",
    license: "MIT",
    format: "text",
    chunkMode: "markdown",
    sourceUrl: "https://github.com/LeCoupa/awesome-cheatsheets",
    downloadUrl: "https://raw.githubusercontent.com/LeCoupa/awesome-cheatsheets/master/languages/golang.md",
    description: "Go syntax, goroutines, channels, slices, maps, interfaces, and stdlib.",
  },
  {
    id: "docs-c-cheatsheet",
    domain: "programming",
    title: "C Language Cheatsheet",
    license: "MIT",
    format: "text",
    chunkMode: "code",
    sourceUrl: "https://github.com/LeCoupa/awesome-cheatsheets",
    downloadUrl: "https://raw.githubusercontent.com/LeCoupa/awesome-cheatsheets/master/languages/C.txt",
    description: "C pointers, memory, structs, strings, I/O, and preprocessor fundamentals.",
  },
  {
    id: "docs-csharp-cheatsheet",
    domain: "programming",
    title: "C# Language Cheatsheet",
    license: "MIT",
    format: "text",
    chunkMode: "code",
    sourceUrl: "https://github.com/LeCoupa/awesome-cheatsheets",
    downloadUrl: "https://raw.githubusercontent.com/LeCoupa/awesome-cheatsheets/master/languages/C%23.txt",
    description: "C# types, LINQ, async/await, OOP, generics, and collections.",
  },
  {
    id: "docs-bash-cheatsheet",
    domain: "programming",
    title: "Bash Shell Scripting Cheatsheet",
    license: "MIT",
    format: "text",
    chunkMode: "code",
    sourceUrl: "https://github.com/LeCoupa/awesome-cheatsheets",
    downloadUrl: "https://raw.githubusercontent.com/LeCoupa/awesome-cheatsheets/master/languages/bash.sh",
    description: "Bash variables, conditionals, loops, arrays, redirection, and shell utilities.",
  },
  {
    id: "docs-php-cheatsheet",
    domain: "programming",
    title: "PHP Programming Cheatsheet",
    license: "MIT",
    format: "text",
    chunkMode: "code",
    sourceUrl: "https://github.com/LeCoupa/awesome-cheatsheets",
    downloadUrl: "https://raw.githubusercontent.com/LeCoupa/awesome-cheatsheets/master/languages/php.php",
    description: "PHP arrays, strings, OOP, forms, and backend patterns.",
  },

  // ── Web Development (MIT: LeCoupa/awesome-cheatsheets + Microsoft) ──
  {
    id: "docs-html5-cheatsheet",
    domain: "web_dev",
    title: "HTML5 Semantic Reference",
    license: "MIT",
    format: "text",
    chunkMode: "code",
    sourceUrl: "https://github.com/LeCoupa/awesome-cheatsheets",
    downloadUrl: "https://raw.githubusercontent.com/LeCoupa/awesome-cheatsheets/master/frontend/html5.html",
    description: "HTML5 semantic tags, forms, media, canvas, accessibility, and structure.",
  },
  {
    id: "docs-css3-cheatsheet",
    domain: "web_dev",
    title: "CSS3 Layout & Styling Reference",
    license: "MIT",
    format: "text",
    chunkMode: "code",
    sourceUrl: "https://github.com/LeCoupa/awesome-cheatsheets",
    downloadUrl: "https://raw.githubusercontent.com/LeCoupa/awesome-cheatsheets/master/frontend/css3.css",
    description: "CSS3 selectors, flexbox, grid, animations, transitions, and responsive queries.",
  },
  {
    id: "docs-react-cheatsheet",
    domain: "web_dev",
    title: "React Hooks & Components Cheatsheet",
    license: "MIT",
    format: "text",
    chunkMode: "code",
    sourceUrl: "https://github.com/LeCoupa/awesome-cheatsheets",
    downloadUrl: "https://raw.githubusercontent.com/LeCoupa/awesome-cheatsheets/master/frontend/react.js",
    description: "React components, props, state, hooks, lifecycle, and patterns.",
  },
  {
    id: "docs-nextjs-cheatsheet",
    domain: "web_dev",
    title: "Next.js Full-Stack Cheatsheet",
    license: "MIT",
    format: "text",
    chunkMode: "code",
    sourceUrl: "https://github.com/LeCoupa/awesome-cheatsheets",
    downloadUrl: "https://raw.githubusercontent.com/LeCoupa/awesome-cheatsheets/master/frontend/nextjs.js",
    description: "Next.js routing, SSR/SSG, API routes, and optimization.",
  },
  {
    id: "docs-vue-cheatsheet",
    domain: "web_dev",
    title: "Vue.js Reference Cheatsheet",
    license: "MIT",
    format: "text",
    chunkMode: "code",
    sourceUrl: "https://github.com/LeCoupa/awesome-cheatsheets",
    downloadUrl: "https://raw.githubusercontent.com/LeCoupa/awesome-cheatsheets/master/frontend/vue.js",
    description: "Vue directives, reactivity, components, router, and lifecycle.",
  },
  {
    id: "docs-tailwind-cheatsheet",
    domain: "web_dev",
    title: "Tailwind CSS Utilities Reference",
    license: "MIT",
    format: "text",
    chunkMode: "code",
    sourceUrl: "https://github.com/LeCoupa/awesome-cheatsheets",
    downloadUrl: "https://raw.githubusercontent.com/LeCoupa/awesome-cheatsheets/master/frontend/tailwind.css",
    description: "Tailwind CSS spacing, flex, grid, typography, colors, and responsive utility reference.",
  },
  {
    id: "docs-nodejs-cheatsheet",
    domain: "web_dev",
    title: "Node.js Runtime & APIs Cheatsheet",
    license: "MIT",
    format: "text",
    chunkMode: "code",
    sourceUrl: "https://github.com/LeCoupa/awesome-cheatsheets",
    downloadUrl: "https://raw.githubusercontent.com/LeCoupa/awesome-cheatsheets/master/backend/node.js",
    description: "Node.js fs, path, http, events, streams, buffer, and process APIs.",
  },
  {
    id: "docs-express-cheatsheet",
    domain: "web_dev",
    title: "Express.js Server & Routing Reference",
    license: "MIT",
    format: "text",
    chunkMode: "code",
    sourceUrl: "https://github.com/LeCoupa/awesome-cheatsheets",
    downloadUrl: "https://raw.githubusercontent.com/LeCoupa/awesome-cheatsheets/master/backend/express.js",
    description: "Express middleware, routing, request/response handling, and REST patterns.",
  },
  {
    id: "docs-django-cheatsheet",
    domain: "web_dev",
    title: "Django Web Framework Cheatsheet",
    license: "MIT",
    format: "text",
    chunkMode: "code",
    sourceUrl: "https://github.com/LeCoupa/awesome-cheatsheets",
    downloadUrl: "https://raw.githubusercontent.com/LeCoupa/awesome-cheatsheets/master/backend/django.py",
    description: "Django models, views, URLs, templates, ORM, and CLI commands.",
  },
  {
    id: "docs-ms-web-dev-curriculum",
    domain: "web_dev",
    title: "Microsoft Web Dev For Beginners Curriculum",
    license: "MIT",
    format: "text",
    chunkMode: "markdown",
    sourceUrl: "https://github.com/microsoft/Web-Dev-For-Beginners",
    downloadUrl: "https://raw.githubusercontent.com/microsoft/Web-Dev-For-Beginners/main/README.md",
    description: "Official MIT-licensed 12-week web development curriculum index and concepts.",
  },

  // ── Databases (MIT: LeCoupa/awesome-cheatsheets) ──
  {
    id: "docs-mysql-cheatsheet",
    domain: "databases",
    title: "MySQL & SQL Queries Cheatsheet",
    license: "MIT",
    format: "text",
    chunkMode: "code",
    sourceUrl: "https://github.com/LeCoupa/awesome-cheatsheets",
    downloadUrl: "https://raw.githubusercontent.com/LeCoupa/awesome-cheatsheets/master/databases/mysql.sh",
    description: "SQL CRUD, joins, indexes, schemas, users, backup/restore commands.",
  },
  {
    id: "docs-mongodb-cheatsheet",
    domain: "databases",
    title: "MongoDB NoSQL Cheatsheet",
    license: "MIT",
    format: "text",
    chunkMode: "code",
    sourceUrl: "https://github.com/LeCoupa/awesome-cheatsheets",
    downloadUrl: "https://raw.githubusercontent.com/LeCoupa/awesome-cheatsheets/master/databases/mongodb.sh",
    description: "MongoDB documents, queries, aggregation, indexing, and shell commands.",
  },
  {
    id: "docs-redis-cheatsheet",
    domain: "databases",
    title: "Redis In-Memory Store Cheatsheet",
    license: "MIT",
    format: "text",
    chunkMode: "code",
    sourceUrl: "https://github.com/LeCoupa/awesome-cheatsheets",
    downloadUrl: "https://raw.githubusercontent.com/LeCoupa/awesome-cheatsheets/master/databases/redis.sh",
    description: "Redis strings, hashes, lists, sets, sorted sets, TTL, and pub/sub commands.",
  },

  // ── DevOps, Linux, Operating Systems & CLI (MIT) ──
  {
    id: "docs-git-cheatsheet",
    domain: "devops_linux",
    title: "Git Version Control Cheatsheet",
    license: "MIT",
    format: "text",
    chunkMode: "code",
    sourceUrl: "https://github.com/LeCoupa/awesome-cheatsheets",
    downloadUrl: "https://raw.githubusercontent.com/LeCoupa/awesome-cheatsheets/master/tools/git.sh",
    description: "Git init, branch, merge, rebase, stash, reset, cherry-pick, and diff.",
  },
  {
    id: "docs-docker-cheatsheet",
    domain: "devops_linux",
    title: "Docker Containers Cheatsheet",
    license: "MIT",
    format: "text",
    chunkMode: "code",
    sourceUrl: "https://github.com/LeCoupa/awesome-cheatsheets",
    downloadUrl: "https://raw.githubusercontent.com/LeCoupa/awesome-cheatsheets/master/tools/docker.sh",
    description: "Docker build, run, compose, networks, volumes, images, and logs.",
  },
  {
    id: "docs-kubernetes-cheatsheet",
    domain: "devops_linux",
    title: "Kubernetes & kubectl Cheatsheet",
    license: "MIT",
    format: "text",
    chunkMode: "markdown",
    sourceUrl: "https://github.com/LeCoupa/awesome-cheatsheets",
    downloadUrl: "https://raw.githubusercontent.com/LeCoupa/awesome-cheatsheets/master/tools/kubernetes.md",
    description: "Kubernetes pods, deployments, services, namespaces, and kubectl commands.",
  },
  {
    id: "docs-linux-admin-cheatsheet",
    domain: "devops_linux",
    title: "Linux Server Administration Guide",
    license: "MIT",
    format: "text",
    chunkMode: "code",
    sourceUrl: "https://github.com/LeCoupa/awesome-cheatsheets",
    downloadUrl: "https://raw.githubusercontent.com/LeCoupa/awesome-cheatsheets/master/tools/linux-server-administration.sh",
    description: "Linux permissions, systemd, SSH, users, processes, and monitoring commands.",
  },
  {
    id: "docs-nginx-cheatsheet",
    domain: "devops_linux",
    title: "Nginx Web Server & Proxy Reference",
    license: "MIT",
    format: "text",
    chunkMode: "code",
    sourceUrl: "https://github.com/LeCoupa/awesome-cheatsheets",
    downloadUrl: "https://raw.githubusercontent.com/LeCoupa/awesome-cheatsheets/master/tools/nginx.sh",
    description: "Nginx reverse proxy, SSL/TLS, virtual hosts, rate limiting, and reload commands.",
  },
  {
    id: "docs-curl-cheatsheet",
    domain: "devops_linux",
    title: "cURL HTTP CLI Cheatsheet",
    license: "MIT",
    format: "text",
    chunkMode: "code",
    sourceUrl: "https://github.com/LeCoupa/awesome-cheatsheets",
    downloadUrl: "https://raw.githubusercontent.com/LeCoupa/awesome-cheatsheets/master/tools/curl.sh",
    description: "cURL GET/POST/PUT/DELETE, headers, JSON payloads, cookies, and debugging.",
  },
  {
    id: "docs-grep-cheatsheet",
    domain: "devops_linux",
    title: "grep & Regex Search Cheatsheet",
    license: "MIT",
    format: "text",
    chunkMode: "code",
    sourceUrl: "https://github.com/LeCoupa/awesome-cheatsheets",
    downloadUrl: "https://raw.githubusercontent.com/LeCoupa/awesome-cheatsheets/master/tools/grep.sh",
    description: "grep recursive search, regex flags, invert match, and pipelines.",
  },
  {
    id: "docs-ffmpeg-cheatsheet",
    domain: "devops_linux",
    title: "FFmpeg Audio/Video Processing Guide",
    license: "MIT",
    format: "text",
    chunkMode: "code",
    sourceUrl: "https://github.com/LeCoupa/awesome-cheatsheets",
    downloadUrl: "https://raw.githubusercontent.com/LeCoupa/awesome-cheatsheets/master/tools/ffmpeg.sh",
    description: "FFmpeg video/audio conversion, trimming, codecs, resizing, and extraction.",
  },
  {
    id: "docs-vim-cheatsheet",
    domain: "devops_linux",
    title: "Vim Editor Commands Reference",
    license: "MIT",
    format: "text",
    chunkMode: "code",
    sourceUrl: "https://github.com/LeCoupa/awesome-cheatsheets",
    downloadUrl: "https://raw.githubusercontent.com/LeCoupa/awesome-cheatsheets/master/tools/vim.txt",
    description: "Vim navigation, editing, search/replace, macros, buffers, and splits.",
  },

  // ── Algorithms, Computer Science & Engineering Fundamentals ──
  {
    id: "docs-js-algorithms-guide",
    domain: "algorithms_cs",
    title: "Data Structures & Algorithms (Big-O Guide)",
    license: "MIT",
    format: "text",
    chunkMode: "markdown",
    sourceUrl: "https://github.com/trekhleb/javascript-algorithms",
    downloadUrl: "https://raw.githubusercontent.com/trekhleb/javascript-algorithms/master/README.md",
    description: "Core data structures, sorting, graphs, dynamic programming, math algorithms, and Big-O complexity.",
  },
  {
    id: "docs-every-programmer-should-know",
    domain: "algorithms_cs",
    title: "Every Programmer Should Know (Engineering Fundamentals)",
    license: "CC-BY-4.0",
    format: "text",
    chunkMode: "markdown",
    sourceUrl: "https://github.com/mtdvio/every-programmer-should-know",
    downloadUrl: "https://raw.githubusercontent.com/mtdvio/every-programmer-should-know/master/README.md",
    description: "Latency numbers, floating point, Unicode, timezones, networking, OS, security, and distributed systems.",
  },
  {
    id: "docs-free-programming-books-en",
    domain: "algorithms_cs",
    title: "Free Programming Books Catalog (English)",
    license: "CC-BY-4.0",
    format: "text",
    chunkMode: "markdown",
    sourceUrl: "https://github.com/EbookFoundation/free-programming-books",
    downloadUrl: "https://raw.githubusercontent.com/EbookFoundation/free-programming-books/main/books/free-programming-books-langs.md",
    description: "Structured catalog of freely available programming books across computer science languages.",
  },

  // ── Networking, SysAdmin & Security (MIT) ──
  {
    id: "docs-book-of-secret-knowledge",
    domain: "networking_security",
    title: "The Book of Secret Knowledge (Linux, Net, Security)",
    license: "MIT",
    format: "text",
    chunkMode: "markdown",
    sourceUrl: "https://github.com/trimstray/the-book-of-secret-knowledge",
    downloadUrl: "https://raw.githubusercontent.com/trimstray/the-book-of-secret-knowledge/master/README.md",
    description: "Comprehensive CLI tools, networking, security hardening, sysadmin manuals, and troubleshooting.",
  },
  {
    id: "docs-sindresorhus-awesome",
    domain: "networking_security",
    title: "Awesome Technology Ecosystem Directory",
    license: "CC0-1.0",
    format: "text",
    chunkMode: "markdown",
    sourceUrl: "https://github.com/sindresorhus/awesome",
    downloadUrl: "https://raw.githubusercontent.com/sindresorhus/awesome/main/readme.md",
    description: "Public-domain CC0 index of platforms, programming languages, security, hardware, AI, and science resources.",
  },

  // ── AI & ML Curriculum Concepts (MIT: Microsoft) ──
  {
    id: "docs-ms-ai-for-beginners",
    domain: "ai_ml",
    title: "Microsoft AI For Beginners Curriculum",
    license: "MIT",
    format: "text",
    chunkMode: "markdown",
    sourceUrl: "https://github.com/microsoft/AI-For-Beginners",
    downloadUrl: "https://raw.githubusercontent.com/microsoft/AI-For-Beginners/main/README.md",
    description: "Official MIT-licensed AI curriculum covering symbolic AI, neural networks, CV, NLP, and ethics.",
  },
  {
    id: "docs-ms-ml-for-beginners",
    domain: "ai_ml",
    title: "Microsoft ML For Beginners Curriculum",
    license: "MIT",
    format: "text",
    chunkMode: "markdown",
    sourceUrl: "https://github.com/microsoft/ML-For-Beginners",
    downloadUrl: "https://raw.githubusercontent.com/microsoft/ML-For-Beginners/main/README.md",
    description: "Official MIT-licensed classical ML curriculum (regression, classification, clustering, NLP, RL).",
  },

  // ── Multilingual Educational Resources (CC-BY-4.0) ──
  {
    id: "docs-free-programming-books-hi",
    domain: "multilingual_hi",
    title: "Free Programming Books (Hindi / हिन्दी)",
    license: "CC-BY-4.0",
    format: "text",
    chunkMode: "markdown",
    sourceUrl: "https://github.com/EbookFoundation/free-programming-books",
    downloadUrl: "https://raw.githubusercontent.com/EbookFoundation/free-programming-books/main/books/free-programming-books-hi.md",
    description: "Curated Hindi (हिन्दी) programming, Python, web, and computer science learning books.",
  },
];

export interface ChunkedDocRecord {
  title: string;
  contentText: string;
  category: string;
  metadata: Record<string, unknown>;
}

/**
 * Splits a Markdown document by heading hierarchy (## / ### / ####) into clean,
 * rich searchable chunks (60..1800 chars) preserving section context.
 */
export function chunkMarkdownByHeading(
  rawText: string,
  docTitle: string,
  category: string,
  sourceUrl: string,
  license: string
): ChunkedDocRecord[] {
  const out: ChunkedDocRecord[] = [];
  const lines = rawText.split(/\r?\n/);
  let currentHeading = docTitle;
  let buffer: string[] = [];

  const flush = () => {
    const body = buffer.join("\n").replace(/\n{3,}/g, "\n\n").trim();
    buffer = [];
    if (body.length < 40) return;
    // Strip massive base64 or HTML img badges noise
    const cleaned = body
      .replace(/<img\b[^>]*>/gi, "")
      .replace(/\[!\[[^\]]*\]\([^)]*\)\]\([^)]*\)/g, "")
      .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
      .replace(/\s+\n/g, "\n")
      .trim();
    if (cleaned.length < 35) return;

    // Split overly long sections cleanly at ~1500 chars
    const maxLen = 1500;
    if (cleaned.length <= maxLen) {
      out.push({
        title: `${currentHeading}`.slice(0, 140),
        contentText: cleaned,
        category,
        metadata: { docTitle, section: currentHeading, sourceUrl, license, chunkType: "markdown" },
      });
    } else {
      let start = 0;
      let part = 1;
      while (start < cleaned.length && part <= 25) {
        let end = Math.min(cleaned.length, start + maxLen);
        if (end < cleaned.length) {
          const nl = cleaned.lastIndexOf("\n", end);
          if (nl > start + 400) end = nl;
        }
        const slice = cleaned.slice(start, end).trim();
        if (slice.length >= 35) {
          out.push({
            title: `${currentHeading} (Part ${part})`.slice(0, 140),
            contentText: slice,
            category,
            metadata: { docTitle, section: currentHeading, part, sourceUrl, license, chunkType: "markdown" },
          });
        }
        start = end;
        part += 1;
      }
    }
  };

  for (const line of lines) {
    const hMatch = line.match(/^#{1,4}\s+(.+)$/);
    if (hMatch) {
      flush();
      const rawH = hMatch[1].replace(/\[([^\]]+)\]\([^)]+\)/g, "$1").replace(/[`*]/g, "").trim();
      if (rawH.length >= 2) {
        currentHeading = `${docTitle.split(" ")[0]}: ${rawH}`.slice(0, 130);
      }
    } else {
      buffer.push(line);
    }
  }
  flush();
  return out;
}

/**
 * Splits a commented code/CLI cheatsheet (.js, .sh, .css, .py, .txt) into cohesive
 * topic blocks with code examples preserved verbatim.
 */
export function chunkCodeCheatsheet(
  rawText: string,
  docTitle: string,
  category: string,
  sourceUrl: string,
  license: string
): ChunkedDocRecord[] {
  const out: ChunkedDocRecord[] = [];
  const blocks = rawText.split(/\n(?=(?:\/\/|#\s*[-=]{2,}|\/\*\*?|<!--)\s*[A-Za-z0-9])/);
  let idx = 1;
  for (const rawBlock of blocks) {
    const text = rawBlock.trim();
    if (text.length < 40) continue;
    const firstLine = text.split(/\r?\n/)[0] || "";
    const label = firstLine
      .replace(/^(\/\/|\/\*+|\*|<!--|#+\s*[-=]*\s*)/, "")
      .replace(/(\*\/|-->|[-=]{2,})\s*$/, "")
      .trim()
      .slice(0, 90);
    const title = label && label.length >= 3 ? `${docTitle.split(" ")[0]} — ${label}` : `${docTitle} — Section ${idx}`;
    const maxLen = 1500;
    for (let pos = 0; pos < text.length; pos += maxLen) {
      const slice = text.slice(pos, pos + maxLen).trim();
      if (slice.length < 35) continue;
      out.push({
        title: (pos === 0 ? title : `${title} (cont.)`).slice(0, 140),
        contentText: slice,
        category,
        metadata: { docTitle, sourceUrl, license, chunkType: "code_cheatsheet" },
      });
      if (out.length >= 120) return out;
    }
    idx += 1;
    if (out.length >= 120) break;
  }
  return out;
}

export function getCuratedPlaceholderForDoc(spec: DeepTechDocSpec): CuratedPermissiveDataset {
  return {
    id: spec.id,
    title: spec.title,
    category: spec.domain,
    license: spec.license,
    format: spec.format,
    sourceUrl: spec.sourceUrl,
    downloadUrl: spec.downloadUrl,
    description: spec.description,
  };
}
