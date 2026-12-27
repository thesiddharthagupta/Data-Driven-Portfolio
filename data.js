// ============================================
// data.js — Portfolio Data Layer (CSE Edition)
// ============================================

const DATA_VERSION = 3; // Bump this to force reset on new deployments

const DEFAULT_DATA = {
  _version: DATA_VERSION,
  general: {
    name: "Siddharth Gupta",
    pageTitle: "Siddharth Gupta | Computer Science Student",
    tagline: "Computer Science Student | Web Developer | AI/ML Enthusiast",
    headline: "Building practical software, one project at a time.",
    subheadline: "I’m a computer science student learning by building — with a focus on web development, Python, and artificial intelligence.",
    typingTitles: ["Computer Science Student", "Web Developer", "Python Enthusiast", "AI/ML Learner"]
  },
  education: [
    {
      school: "BMS Institute of Technology and Management",
      degree: "Bachelor of Technology (B.Tech)",
      major: "Computer Science",
      duration: "2025 — 2029",
      description: "Building a foundation in programming, data structures and algorithms, web technologies, and computer science fundamentals."
    }
  ],
  experience: [
    {
      company: "GitHub / Open Source",
      role: "Student Developer",
      duration: "2024 — Present",
      description: "Creating and sharing beginner-friendly projects while learning Java, C/C++, Python, JavaScript, Git, GitHub, and modern web development."
    }
  ],
  about: {
    bio1: "Hi, I’m Siddharth — a computer science student passionate about coding, web development, and AI/ML.",
    bio2: "I’m currently learning Python, data structures and algorithms, Git/GitHub, Java, C/C++, and modern web technologies. I enjoy turning ideas into practical projects and improving my problem-solving skills through consistent practice.",
    bio3: "My work focuses on beginner-friendly projects, open source, web applications, and exploring artificial intelligence and machine learning.",
    skills: [
      { title: "Languages", description: "Java, Python, C, C++, JavaScript" },
      { title: "Web Development", description: "HTML, CSS, JavaScript" },
      { title: "Tools & Platforms", description: "Git, GitHub, VS Code" },
      { title: "Learning", description: "Data structures, algorithms, AI/ML, open source", learning: true }
    ]
  },
  certifications: [
    {
      title: "Workshop on AI with Python",
      issuer: "Mero Coding",
      date: "2025",
      link: "https://www.linkedin.com/in/thesiddharthagupta/"
    }
  ],
  projects: [
    {
      title: "Campus Mind",
      description: "A TypeScript project focused on building a collaborative, practical campus experience.",
      link: "https://github.com/thesiddharthagupta/Campus-Mind",
      demoUrl: "http://campusmind.siddharthgupta.com.np/",
      language: "TypeScript",
      gradient: "gradient-1"
    },
    {
      title: "CodePilot AI",
      description: "An AI-assisted multi-language coding workspace for editing, debugging, compiling, and collaboration.",
      link: "https://github.com/thesiddharthagupta/CodePilot-AI",
      demoUrl: "https://thesiddharthagupta.github.io/CodePilot-AI/",
      language: "TypeScript",
      gradient: "gradient-2"
    },
    {
      title: "Spam Message Detector",
      description: "A Streamlit and machine-learning application that identifies whether a message is spam.",
      link: "https://github.com/thesiddharthagupta/spam-message-detector",
      language: "Python",
      gradient: "gradient-3"
    },
    {
      title: "Data-Driven Portfolio",
      description: "A customizable portfolio built with HTML, CSS, JavaScript, Express, and Supabase.",
      link: "https://github.com/thesiddharthagupta/Data-Driven-Portfolio",
      language: "JavaScript",
      gradient: "gradient-4"
    }
  ],
  stats: {
    repos: 0,
    contributions: 0,
    followers: 5,
    githubUser: "thesiddharthagupta"
  },
  contact: {
    email: "thesiddharthagupta@gmail.com"
  },
  socials: {
    github: "https://github.com/thesiddharthagupta",
    linkedin: "https://www.linkedin.com/in/thesiddharthagupta",
    twitter: "https://x.com/thesiddgupta",
    instagram: "https://instagram.com/thesiddgupta"
  },
  footer: {
    copyrightText: "© 2026 Siddharth Gupta — Computer Science Student."
  },
  profile: {
    photo: "",
    photoHidden: false,
    fallbackEmoji: "👨‍💻",
    resumeUrl: "",
    resumeFile: "",
    resumeName: "Siddharth_Gupta_Resume.pdf"
  }
};


/** Read portfolio data from Supabase. Falls back to DEFAULT_DATA. */
async function getData() {
  const supabase = getSupabase();
  try {
    const { data, error } = await supabase
      .from('portfolio_data')
      .select('content')
      .order('id', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error) throw error;

    if (data && data.content) {
      // Merge with defaults to ensure new fields are present
      const merged = deepMerge(JSON.parse(JSON.stringify(DEFAULT_DATA)), data.content);
      // Keep public profile copy canonical with the GitHub/LinkedIn profile.
      merged.general = deepMerge(merged.general || {}, JSON.parse(JSON.stringify(DEFAULT_DATA.general)));
      merged.about = deepMerge(merged.about || {}, JSON.parse(JSON.stringify(DEFAULT_DATA.about)));
      merged.education = JSON.parse(JSON.stringify(DEFAULT_DATA.education));
      merged.experience = JSON.parse(JSON.stringify(DEFAULT_DATA.experience));
      merged.certifications = JSON.parse(JSON.stringify(DEFAULT_DATA.certifications));
      merged.contact = JSON.parse(JSON.stringify(DEFAULT_DATA.contact));
      merged.socials = deepMerge(merged.socials || {}, JSON.parse(JSON.stringify(DEFAULT_DATA.socials)));
      merged.footer = deepMerge(merged.footer || {}, JSON.parse(JSON.stringify(DEFAULT_DATA.footer)));
      return merged;
    } else {
      // Do not attempt unauthenticated writes; return defaults in memory
      return JSON.parse(JSON.stringify(DEFAULT_DATA));
    }
  } catch(e) { 
    console.warn('Could not read portfolio data from Supabase:', e); 
    return JSON.parse(JSON.stringify(DEFAULT_DATA));
  }
}

/** Deep merge: source overwrites target values (non-array objects only recursively) */
function deepMerge(target, source) {
  for (const key of Object.keys(source)) {
    if (source[key] && typeof source[key] === 'object' && !Array.isArray(source[key])) {
      if (!target[key]) target[key] = {};
      deepMerge(target[key], source[key]);
    } else {
      target[key] = source[key];
    }
  }
  return target;
}

/** Save portfolio data to Supabase (requires authenticated admin session). */
async function saveData(data) {
  const supabase = getSupabase();
  const { data: { session }, error: sessionErr } = await supabase.auth.getSession();
  if (sessionErr || !session || !session.user) {
    throw new Error('Unauthorized: authenticated admin session required to save data.');
  }

  if (!data) data = await getData();
  
  data._version = DATA_VERSION;
  
  try {
    // Check if a row already exists to avoid explicit ID insertion issues
    const { data: existing, error: fetchErr } = await supabase
      .from('portfolio_data')
      .select('id')
      .order('id', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (fetchErr) throw fetchErr;

    if (existing) {
      const { data: updatedRows, error } = await supabase
        .from('portfolio_data')
        .update({ content: data, updated_at: new Date() })
        .eq('id', existing.id)
        .select('id');
      if (error) throw error;
      if (!updatedRows || updatedRows.length === 0) {
        throw new Error('Save blocked: not an admin session or row not found');
      }
    } else {
      const { data: insertedRows, error } = await supabase
        .from('portfolio_data')
        .insert({ content: data, updated_at: new Date() })
        .select('id');
      if (error) throw error;
      if (!insertedRows || insertedRows.length === 0) {
        throw new Error('Save blocked: not an admin session or row not found');
      }
    }

    return true;
  } catch (e) {
    console.error('Error saving to Supabase:', e);
    throw e;
  }
}

/** Hard reset: clear data from Supabase (Requires authenticated admin session) */
async function hardReset() {
  const supabase = getSupabase();
  const { data: { session }, error: sessionErr } = await supabase.auth.getSession();
  if (sessionErr || !session || !session.user) {
    alert('Unauthorized: admin session required.');
    return;
  }
  if (confirm('Are you sure you want to delete ALL data from Supabase?')) {
    const { data: deletedRows, error } = await supabase
      .from('portfolio_data')
      .delete()
      .not('id', 'is', null) // Delete all rows
      .select('id');
    
    if (error) {
       alert('Reset failed: ' + error.message);
    } else if (!deletedRows || deletedRows.length === 0) {
       alert('Save blocked: not an admin session or row not found');
    } else {
       location.reload();
    }
  }
}

/** Export all portfolio data as a downloadable JSON file. */
async function exportPortfolioData() {
  const data = await getData();
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `portfolio-backup-${new Date().toISOString().slice(0,10)}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/** Import portfolio data from a JSON file. */
async function importData(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = async (e) => {
      try {
        const data = JSON.parse(e.target.result);
        if (!data.general || !data.about || !data.projects) {
          reject(new Error('Invalid portfolio JSON format.'));
          return;
        }
        data._version = DATA_VERSION;
        await saveData(data);
        resolve(data);
      } catch(err) {
        reject(new Error('Invalid JSON file.'));
      }
    };
    reader.onerror = () => reject(new Error('Failed to read file.'));
    reader.readAsText(file);
  });
}
