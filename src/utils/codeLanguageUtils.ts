export type CodeLanguageId =
  | 'python'
  | 'javascript'
  | 'jsx'
  | 'typescript'
  | 'tsx'
  | 'html'
  | 'css'
  | 'json'
  | 'sql'
  | 'r'
  | 'matlab'
  | 'c'
  | 'cpp'
  | 'java'
  | 'rust'
  | 'go'
  | 'bash'
  | 'yaml'
  | 'xml'
  | 'toml'
  | 'markdown'
  | 'env'
  | 'latex'
  | 'dockerfile'
  | 'makefile'
  | 'plaintext';

export interface CodeLanguageMeta {
  id: CodeLanguageId;
  label: string;
  extension: string;
  runnable: 'js' | 'python' | 'html' | 'json' | 'markdown' | 'none';
}

export const CODE_LANGUAGES: CodeLanguageMeta[] = [
  { id: 'python', label: 'Python (.py)', extension: 'py', runnable: 'python' },
  { id: 'typescript', label: 'TypeScript (.ts)', extension: 'ts', runnable: 'js' },
  { id: 'tsx', label: 'TSX (.tsx)', extension: 'tsx', runnable: 'js' },
  { id: 'javascript', label: 'JavaScript (.js)', extension: 'js', runnable: 'js' },
  { id: 'jsx', label: 'JSX (.jsx)', extension: 'jsx', runnable: 'js' },
  { id: 'html', label: 'HTML (.html)', extension: 'html', runnable: 'html' },
  { id: 'css', label: 'CSS (.css)', extension: 'css', runnable: 'none' },
  { id: 'json', label: 'JSON (.json)', extension: 'json', runnable: 'json' },
  { id: 'sql', label: 'SQL (.sql)', extension: 'sql', runnable: 'none' },
  { id: 'r', label: 'R (.r)', extension: 'r', runnable: 'none' },
  { id: 'matlab', label: 'MATLAB / Octave (.m)', extension: 'm', runnable: 'none' },
  { id: 'c', label: 'C (.c)', extension: 'c', runnable: 'none' },
  { id: 'cpp', label: 'C++ (.cpp)', extension: 'cpp', runnable: 'none' },
  { id: 'java', label: 'Java (.java)', extension: 'java', runnable: 'none' },
  { id: 'rust', label: 'Rust (.rs)', extension: 'rs', runnable: 'none' },
  { id: 'go', label: 'Go (.go)', extension: 'go', runnable: 'none' },
  { id: 'bash', label: 'Shell / Bash (.sh)', extension: 'sh', runnable: 'none' },
  { id: 'yaml', label: 'YAML (.yaml)', extension: 'yaml', runnable: 'none' },
  { id: 'xml', label: 'XML (.xml)', extension: 'xml', runnable: 'none' },
  { id: 'toml', label: 'TOML (.toml)', extension: 'toml', runnable: 'none' },
  { id: 'markdown', label: 'Markdown (.md)', extension: 'md', runnable: 'markdown' },
  { id: 'env', label: 'Env (.env)', extension: 'env', runnable: 'none' },
  { id: 'latex', label: 'LaTeX (.tex)', extension: 'tex', runnable: 'none' },
  { id: 'dockerfile', label: 'Dockerfile', extension: 'Dockerfile', runnable: 'none' },
  { id: 'makefile', label: 'Makefile', extension: 'Makefile', runnable: 'none' },
  { id: 'plaintext', label: 'Plain Text', extension: 'txt', runnable: 'none' },
];

export const CODE_FILE_ACCEPT =
  '.py,.js,.jsx,.ts,.tsx,.html,.htm,.css,.json,.sql,.r,.R,.m,.c,.h,.cpp,.hpp,.cc,.java,.rs,.go,.sh,.bash,.zsh,.yaml,.yml,.xml,.toml,.md,.markdown,.env,.tex,.txt,Dockerfile,Makefile';

const EXT_TO_LANG: Record<string, CodeLanguageId> = {
  py: 'python',
  js: 'javascript',
  mjs: 'javascript',
  cjs: 'javascript',
  jsx: 'jsx',
  ts: 'typescript',
  tsx: 'tsx',
  html: 'html',
  htm: 'html',
  css: 'css',
  json: 'json',
  sql: 'sql',
  r: 'r',
  m: 'matlab',
  c: 'c',
  h: 'c',
  cpp: 'cpp',
  cc: 'cpp',
  cxx: 'cpp',
  hpp: 'cpp',
  java: 'java',
  rs: 'rust',
  go: 'go',
  sh: 'bash',
  bash: 'bash',
  zsh: 'bash',
  yaml: 'yaml',
  yml: 'yaml',
  xml: 'xml',
  svg: 'xml',
  toml: 'toml',
  md: 'markdown',
  markdown: 'markdown',
  env: 'env',
  tex: 'latex',
  txt: 'plaintext',
};

export function getLanguageMeta(lang: CodeLanguageId): CodeLanguageMeta {
  return (
    CODE_LANGUAGES.find((item) => item.id === lang) ||
    CODE_LANGUAGES[CODE_LANGUAGES.length - 1]
  );
}

export function detectLanguageFromFilenameOrContent(
  filename?: string | null,
  content?: string | null
): CodeLanguageId {
  const cleanName = (filename || '').trim();
  const baseName = cleanName.split(/[/\\]/).pop() || '';
  const lowerBase = baseName.toLowerCase();

  if (lowerBase === 'dockerfile' || lowerBase.startsWith('dockerfile.')) {
    return 'dockerfile';
  }
  if (lowerBase === 'makefile' || lowerBase.endsWith('.mk')) {
    return 'makefile';
  }
  if (lowerBase === '.env' || lowerBase.startsWith('.env.')) {
    return 'env';
  }

  const dotIdx = lowerBase.lastIndexOf('.');
  if (dotIdx > 0 && dotIdx < lowerBase.length - 1) {
    const ext = lowerBase.slice(dotIdx + 1);
    if (EXT_TO_LANG[ext]) {
      return EXT_TO_LANG[ext];
    }
  }

  const sample = (content || '').trim();
  if (!sample) return 'typescript';

  if (sample.startsWith('{') || sample.startsWith('[')) {
    try {
      JSON.parse(sample);
      return 'json';
    } catch {
      // continue heuristic checks
    }
  }

  if (/^<!doctype\s+html|^<html\b|<head\b|<body\b/i.test(sample)) return 'html';
  if (/^<\?xml\b|^<svg\b/i.test(sample)) return 'xml';
  if (/\\documentclass|\\begin\{document\}|\\section\{/.test(sample)) return 'latex';
  if (/^#!\s*\/.*(?:bash|sh|zsh)/m.test(sample)) return 'bash';
  if (/^FROM\s+[a-z0-9_.-]+/im.test(sample) && /\b(RUN|CMD|COPY|WORKDIR)\b/.test(sample)) {
    return 'dockerfile';
  }
  if (/^\s*(SELECT|INSERT|UPDATE|DELETE|CREATE TABLE|WITH)\b/im.test(sample)) {
    return 'sql';
  }
  if (/\bfn\s+main\s*\(|\blet\s+mut\b|\bprintln!\s*\(/.test(sample)) return 'rust';
  if (/\bpackage\s+main\b|\bfunc\s+[A-Za-z_]\w*\s*\(|:=/.test(sample)) return 'go';
  if (/#include\s*<iostream>|std::|template\s*</.test(sample)) return 'cpp';
  if (/#include\s*<stdio\.h>|int\s+main\s*\(/.test(sample)) return 'c';
  if (/\bpublic\s+class\s+\w+|\bSystem\.out\.println/.test(sample)) return 'java';
  if (/\b(def|class)\s+\w+.*:|\bimport\s+\w+\s+as\s+\w+|\bprint\s*\(/.test(sample)) {
    return 'python';
  }
  if (/<-\s*|library\(|data\.frame\(/.test(sample)) return 'r';
  if (/^\s*function\s+\[?\w+.*\]?\s*=|\bdisp\(|\bend\s*$/m.test(sample)) return 'matlab';
  if (/^[A-Z0-9_]+\s*=\s*.+$/m.test(sample) && !sample.includes(';')) return 'env';
  if (/\b(interface|type)\s+\w+\s*[={]|:\s*(string|number|boolean|unknown)\b/.test(sample)) {
    return 'typescript';
  }
  if (/\b(const|let|function|export|MaestroSDK)\b/.test(sample)) return 'javascript';
  if (/^#{1,3}\s+\w+/m.test(sample)) return 'markdown';
  if (/^\s*[\w.-]+\s*:\s*\S+/m.test(sample) && !sample.includes('{')) return 'yaml';

  return 'plaintext';
}

export interface HighlightToken {
  text: string;
  className: string;
}

const KEYWORD_SETS: Partial<Record<CodeLanguageId, Set<string>>> = {
  python: new Set([
    'def', 'class', 'return', 'import', 'from', 'as', 'if', 'elif', 'else',
    'for', 'while', 'in', 'try', 'except', 'finally', 'with', 'async', 'await',
    'lambda', 'yield', 'pass', 'break', 'continue', 'raise', 'and', 'or', 'not',
    'True', 'False', 'None',
  ]),
  javascript: new Set([
    'const', 'let', 'var', 'function', 'return', 'import', 'export', 'from',
    'default', 'if', 'else', 'for', 'while', 'switch', 'case', 'break', 'continue',
    'try', 'catch', 'finally', 'throw', 'async', 'await', 'new', 'class', 'extends',
    'true', 'false', 'null', 'undefined',
  ]),
  typescript: new Set([
    'const', 'let', 'var', 'function', 'return', 'import', 'export', 'from',
    'default', 'if', 'else', 'for', 'while', 'switch', 'case', 'break', 'continue',
    'try', 'catch', 'finally', 'throw', 'async', 'await', 'new', 'class', 'extends',
    'interface', 'type', 'enum', 'implements', 'readonly', 'as', 'keyof',
    'true', 'false', 'null', 'undefined',
  ]),
  sql: new Set([
    'SELECT', 'FROM', 'WHERE', 'JOIN', 'INNER', 'LEFT', 'RIGHT', 'ON', 'GROUP',
    'BY', 'ORDER', 'HAVING', 'LIMIT', 'INSERT', 'INTO', 'VALUES', 'UPDATE', 'SET',
    'DELETE', 'CREATE', 'TABLE', 'ALTER', 'DROP', 'AS', 'AND', 'OR', 'NOT', 'NULL',
    'CASE', 'WHEN', 'THEN', 'ELSE', 'END', 'WITH', 'DISTINCT',
  ]),
  r: new Set([
    'function', 'if', 'else', 'for', 'while', 'repeat', 'in', 'next', 'break',
    'return', 'library', 'require', 'TRUE', 'FALSE', 'NULL', 'NA', 'Inf',
  ]),
  matlab: new Set([
    'function', 'end', 'if', 'elseif', 'else', 'for', 'while', 'switch', 'case',
    'otherwise', 'return', 'break', 'continue', 'try', 'catch', 'global', 'true', 'false',
  ]),
  rust: new Set([
    'fn', 'let', 'mut', 'pub', 'struct', 'enum', 'impl', 'trait', 'use', 'mod',
    'if', 'else', 'match', 'for', 'while', 'loop', 'return', 'async', 'await',
    'where', 'true', 'false', 'Some', 'None', 'Ok', 'Err',
  ]),
  go: new Set([
    'package', 'import', 'func', 'var', 'const', 'type', 'struct', 'interface',
    'if', 'else', 'for', 'range', 'switch', 'case', 'default', 'return', 'go',
    'defer', 'chan', 'select', 'true', 'false', 'nil',
  ]),
  java: new Set([
    'public', 'private', 'protected', 'class', 'interface', 'extends', 'implements',
    'static', 'final', 'void', 'return', 'new', 'if', 'else', 'for', 'while',
    'try', 'catch', 'finally', 'throw', 'import', 'package', 'true', 'false', 'null',
  ]),
  c: new Set([
    'int', 'float', 'double', 'char', 'void', 'long', 'short', 'unsigned', 'struct',
    'typedef', 'enum', 'const', 'static', 'return', 'if', 'else', 'for', 'while',
    'switch', 'case', 'break', 'continue', 'sizeof', 'NULL',
  ]),
  cpp: new Set([
    'int', 'float', 'double', 'char', 'void', 'auto', 'bool', 'class', 'struct',
    'namespace', 'using', 'template', 'typename', 'public', 'private', 'protected',
    'const', 'constexpr', 'virtual', 'override', 'return', 'if', 'else', 'for',
    'while', 'true', 'false', 'nullptr', 'std',
  ]),
  bash: new Set([
    'if', 'then', 'else', 'elif', 'fi', 'for', 'do', 'done', 'while', 'case',
    'esac', 'function', 'export', 'local', 'return', 'echo', 'exit', 'set',
  ]),
  dockerfile: new Set([
    'FROM', 'WORKDIR', 'COPY', 'ADD', 'RUN', 'CMD', 'ENTRYPOINT', 'ENV',
    'EXPOSE', 'ARG', 'USER', 'LABEL', 'VOLUME', 'AS',
  ]),
};
KEYWORD_SETS.jsx = KEYWORD_SETS.javascript;
KEYWORD_SETS.tsx = KEYWORD_SETS.typescript;

export function tokenizeCodeLine(
  line: string,
  lang: CodeLanguageId
): HighlightToken[] {
  if (!line) return [{ text: ' ', className: 'text-[#E2E8F0]' }];

  // Whole-line comments
  const trimmed = line.trimStart();
  if (
    (lang === 'python' ||
      lang === 'r' ||
      lang === 'bash' ||
      lang === 'yaml' ||
      lang === 'toml' ||
      lang === 'env' ||
      lang === 'dockerfile' ||
      lang === 'makefile') &&
    trimmed.startsWith('#')
  ) {
    return [{ text: line, className: 'text-[#64748B] italic' }];
  }
  if (lang === 'matlab' && trimmed.startsWith('%')) {
    return [{ text: line, className: 'text-[#64748B] italic' }];
  }
  if (lang === 'sql' && trimmed.startsWith('--')) {
    return [{ text: line, className: 'text-[#64748B] italic' }];
  }
  if (lang === 'latex' && trimmed.startsWith('%')) {
    return [{ text: line, className: 'text-[#64748B] italic' }];
  }
  if (trimmed.startsWith('//') || trimmed.startsWith('/*') || trimmed.startsWith('*')) {
    return [{ text: line, className: 'text-[#64748B] italic' }];
  }

  const kwSet = KEYWORD_SETS[lang];
  const tokens: HighlightToken[] = [];
  // Split preserving strings, comments, numbers, tags/commands, and identifiers
  const pattern =
    /("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`|\/\/.*$|#.*$|\b\d+(?:\.\d+)?\b|\\[A-Za-z]+|<\/?[A-Za-z][\w:-]*|\b[A-Za-z_][\w]*\b|[=+\-*/<>!&|]+|\s+|.)/g;

  let match: RegExpExecArray | null;
  while ((match = pattern.exec(line)) !== null) {
    const seg = match[0];
    if (/^\s+$/.test(seg)) {
      tokens.push({ text: seg, className: 'text-[#E2E8F0]' });
    } else if (
      (seg.startsWith('//') && !seg.startsWith('///')) ||
      (seg.startsWith('#') &&
        ['python', 'r', 'bash', 'yaml', 'toml', 'env', 'dockerfile', 'makefile'].includes(
          lang
        ))
    ) {
      tokens.push({ text: seg, className: 'text-[#64748B] italic' });
    } else if (
      seg.startsWith('"') ||
      seg.startsWith("'") ||
      seg.startsWith('`')
    ) {
      tokens.push({ text: seg, className: 'text-[#86EFAC]' });
    } else if (/^\d/.test(seg)) {
      tokens.push({ text: seg, className: 'text-[#FCD34D]' });
    } else if (seg.startsWith('\\') && lang === 'latex') {
      tokens.push({ text: seg, className: 'text-[#93C5FD] font-medium' });
    } else if (seg.startsWith('<') && (lang === 'html' || lang === 'xml' || lang === 'jsx' || lang === 'tsx')) {
      tokens.push({ text: seg, className: 'text-[#7DD3FC]' });
    } else if (/^[=+\-*/<>!&|]+$/.test(seg)) {
      tokens.push({ text: seg, className: 'text-[#FDBA74]' });
    } else if (
      kwSet &&
      (kwSet.has(seg) || (lang === 'sql' && kwSet.has(seg.toUpperCase())))
    ) {
      tokens.push({ text: seg, className: 'text-[#93C5FD] font-medium' });
    } else if (/^[A-Z][A-Za-z0-9_]*$/.test(seg)) {
      tokens.push({ text: seg, className: 'text-[#C4B5FD]' });
    } else {
      tokens.push({ text: seg, className: 'text-[#E2E8F0]' });
    }
  }
  return tokens;
}

export interface FoldableRange {
  startLine: number; // 0-indexed
  endLine: number; // 0-indexed inclusive
  label: string;
}

export function computeFoldableRanges(
  lines: string[],
  lang: CodeLanguageId
): FoldableRange[] {
  const ranges: FoldableRange[] = [];

  if (lang === 'markdown') {
    const headings: Array<{ line: number; level: number; label: string }> = [];
    lines.forEach((ln, idx) => {
      const m = ln.match(/^(#{1,4})\s+(.+)/);
      if (m) headings.push({ line: idx, level: m[1].length, label: m[2] });
    });
    for (let i = 0; i < headings.length; i++) {
      const cur = headings[i];
      let end = lines.length - 1;
      for (let j = i + 1; j < headings.length; j++) {
        if (headings[j].level <= cur.level) {
          end = headings[j].line - 1;
          break;
        }
      }
      if (end > cur.line) {
        ranges.push({ startLine: cur.line, endLine: end, label: cur.label });
      }
    }
    return ranges;
  }

  if (lang === 'python' || lang === 'yaml') {
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const shouldFold =
        lang === 'python'
          ? /^(def|class|if|elif|else|for|while|with|try|except|async\s+def)\b.*:\s*(#.*)?$/.test(
              trimmed
            )
          : /^[\w.-]+:\s*(#.*)?$/.test(trimmed);
      if (!shouldFold) continue;

      const baseIndent = line.search(/\S|$/);
      let end = i;
      for (let j = i + 1; j < lines.length; j++) {
        const sub = lines[j];
        if (!sub.trim()) continue;
        const subIndent = sub.search(/\S|$/);
        if (subIndent <= baseIndent) break;
        end = j;
      }
      if (end > i) {
        ranges.push({
          startLine: i,
          endLine: end,
          label: trimmed.slice(0, 48),
        });
      }
    }
    return ranges;
  }

  // Brace-delimited folding (works cleanly for JS/TS/JSX/TSX/JSON/CSS/C/C++/Java/Rust/Go/R)
  const stack: Array<{ line: number; label: string }> = [];
  for (let i = 0; i < lines.length; i++) {
    const ln = lines[i];
    const openCount = (ln.match(/\{/g) || []).length;
    const closeCount = (ln.match(/\}/g) || []).length;
    if (openCount > closeCount) {
      for (let k = 0; k < openCount - closeCount; k++) {
        stack.push({ line: i, label: ln.trim().slice(0, 48) });
      }
    } else if (closeCount > openCount) {
      for (let k = 0; k < closeCount - openCount; k++) {
        const top = stack.pop();
        if (top && i > top.line) {
          ranges.push({
            startLine: top.line,
            endLine: i,
            label: top.label,
          });
        }
      }
    }
  }

  return ranges.sort((a, b) => a.startLine - b.startLine);
}

/**
 * Lightweight browser-safe TypeScript stripper for running TS/TSX snippets
 * directly inside Maestro's sandboxed AsyncFunction runner.
 */
export function stripTypeScriptTypes(source: string): string {
  let out = source;
  out = out.replace(/^\s*import\s+type\s+[\s\S]*?;?\s*$/gm, '');
  out = out.replace(/^\s*export\s+(?:type|interface)\s+[\w$]+[\s\S]*?^\}/gm, '');
  out = out.replace(/^\s*(?:type|interface)\s+[\w$]+\s*(?:<[^>]*>)?\s*=\s*[^;\n]+;?\s*$/gm, '');
  out = out.replace(/^\s*(?:type|interface)\s+[\w$]+\s*(?:<[^>]*>)?\s*\{[\s\S]*?\n\}/gm, '');
  out = out.replace(/\s+as\s+(?:const|[A-Z][\w$<>\[\]| &]*)/g, '');
  out = out.replace(/(\b(?:const|let|var)\s+[\w$]+)\s*:\s*[^=;\n]+(?==)/g, '$1 ');
  out = out.replace(/(\b[\w$]+)\s*\??:\s*(?:string|number|boolean|unknown|any|void|never|Record<[^>]+>|Array<[^>]+>|[A-Z][\w$]*(?:<[^>]+>)?(?:\[\])?)(?=[,)])/g, '$1');
  out = out.replace(/(\)\s*):\s*(?:Promise<[^>]+>|Record<[^>]+>|Array<[^>]+>|string|number|boolean|void|unknown|any|[A-Z][\w$]*(?:\[\])?)\s*(?=\{|=>)/g, '$1 ');
  return out;
}

export function getStarterSnippetForLanguage(lang: CodeLanguageId): string {
  switch (lang) {
    case 'python':
      return `# Maestro Python Workspace\nimport math\n\ndef compound_return(principal: float, rate: float, years: int) -> float:\n    return round(principal * math.pow(1 + rate, years), 2)\n\nfor y in [1, 3, 5, 10]:\n    print(f"Year {y}: {compound_return(10000, 0.075, y)}")\n`;
    case 'typescript':
    case 'tsx':
      return `// Maestro TypeScript Sandbox\ninterface MetricPoint {\n  label: string;\n  value: number;\n}\n\nconst series: MetricPoint[] = [\n  { label: 'Q1', value: 120 },\n  { label: 'Q2', value: 148 },\n  { label: 'Q3', value: 175 },\n];\n\nconst total = series.reduce((acc, item) => acc + item.value, 0);\nconsole.log('Total:', total);\nreturn { count: series.length, total };\n`;
    case 'html':
      return `<!DOCTYPE html>\n<html lang="en">\n<head>\n  <style>\n    body { font-family: system-ui; background: #0A0C12; color: #F5F7FF; padding: 24px; }\n    .card { border: 1px solid rgba(255,255,255,0.12); border-radius: 12px; padding: 20px; background: #121621; }\n  </style>\n</head>\n<body>\n  <div class="card">\n    <h2>Maestro HTML Preview</h2>\n    <p>Live sandboxed HTML/CSS/JS output.</p>\n  </div>\n</body>\n</html>\n`;
    case 'sql':
      return `-- Maestro SQL Analytical Query\nWITH monthly_revenue AS (\n  SELECT department, SUM(amount) AS revenue\n  FROM ledger_entries\n  WHERE fiscal_year = 2026\n  GROUP BY department\n)\nSELECT department, revenue\nFROM monthly_revenue\nORDER BY revenue DESC;\n`;
    case 'r':
      return `# Maestro Econometrics in R\nreturns <- c(0.012, -0.008, 0.021, 0.015, 0.009)\nmean_ret <- mean(returns)\nvol <- sd(returns)\ncat("Mean:", round(mean_ret, 4), "Vol:", round(vol, 4), "\\n")\n`;
    default:
      return `// Maestro Universal Code Studio\nMaestroSDK.spatial.list();\n`;
  }
}
