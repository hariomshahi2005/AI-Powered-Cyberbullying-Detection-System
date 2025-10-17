function escapeHtml(input) {
  return input
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function isAllCaps(word) {
  const letters = word.replace(/[^A-Za-z]/g, '');
  if (letters.length < 3) return false;
  return letters === letters.toUpperCase();
}

function hasElongation(word) {
  return /(.)\1{2,}/i.test(word);
}

function normalizeWord(word) {
  const lower = word.toLowerCase();
  const map = {
    '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't',
    '@': 'a', '$': 's', '!': 'i'
  };
  let out = '';
  for (const ch of lower) {
    out += (map[ch] ?? ch);
  }
  // compress 3+ repeats to 2 (looooser -> looser)
  out = out.replace(/(.)\1{2,}/g, '$1$1');
  return out;
}

function tokenizeWithOffsets(text) {
  const tokens = [];
  const regex = /[A-Za-z0-9'’_-]+|[^\s]/g;
  let m;
  while ((m = regex.exec(text)) !== null) {
    const t = m[0];
    const start = m.index;
    const end = start + t.length;
    tokens.push({
      text: t,
      start,
      end,
      isWord: /[A-Za-z0-9]/.test(t),
      norm: normalizeWord(t)
    });
  }
  return tokens;
}

function buildCharCategories(length) {
  return new Array(length).fill(null);
}

function applyRange(charCats, start, end, category) {
  const precedence = { threat: 5, harassment: 4, insult: 3, profanity: 2, emphasis: 1, uppercase: 1, elongation: 1 };
  for (let i = Math.max(0, start); i < Math.min(charCats.length, end); i++) {
    const current = charCats[i];
    if (current == null || precedence[category] > precedence[current]) {
      charCats[i] = category;
    }
  }
}

function buildAnnotatedHtml(text, charCats) {
  let html = '';
  let current = null;
  for (let i = 0; i < text.length; i++) {
    const cat = charCats[i];
    if (cat !== current) {
      if (current) html += '</span>';
      if (cat) html += `<span class="hit hit-${cat}">`;
      current = cat;
    }
    const ch = text[i];
    if (ch === '\n') {
      html += '\n';
    } else {
      html += escapeHtml(ch);
    }
  }
  if (current) html += '</span>';
  return html;
}

export function analyzeText(input) {
  const text = String(input ?? '');
  if (!text) {
    return { riskScore: 0, riskLevel: 'low', annotatedHtml: '', explanations: [] };
  }

  const tokens = tokenizeWithOffsets(text);
  const explanations = [];
  const charCats = buildCharCategories(text.length);

  const negations = new Set(['not', "don't", 'dont', 'no', 'never']);
  const intensifiers = new Set(['very', 'so', 'really', 'super', 'extremely', 'totally']);
  const insults = new Set(['idiot', 'stupid', 'dumb', 'loser', 'moron', 'pathetic', 'trash', 'ugly', 'jerk', 'weirdo']);
  const profanity = new Set(['fuck', 'shit', 'bitch', 'asshole', 'bastard', 'crap', 'douche']);

  const phraseDefs = [
    { words: ['kill', 'yourself'], category: 'threat', weight: 45, label: 'threat' },
    { words: ['go', 'die'], category: 'harassment', weight: 35, label: 'harassment' },
    { words: ['nobody', 'likes', 'you'], category: 'harassment', weight: 20, label: 'harassment' },
    { words: ['kys'], category: 'threat', weight: 40, label: 'threat' },
  ];

  function isNegatedAt(index) {
    for (let i = Math.max(0, index - 2); i < index; i++) {
      const t = tokens[i];
      if (!t || !t.isWord) continue;
      if (negations.has(t.norm)) return true;
    }
    return false;
  }

  function hasNearbyIntensifier(index) {
    for (let i = Math.max(0, index - 2); i <= Math.min(tokens.length - 1, index + 2); i++) {
      if (i === index) continue;
      const t = tokens[i];
      if (!t || !t.isWord) continue;
      if (intensifiers.has(t.norm)) return true;
    }
    return false;
  }

  let score = 0;

  // Single-word detections
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (!t.isWord) {
      // Emphasis via punctuation like !!!
      if (/!{3,}/.test(t.text)) {
        applyRange(charCats, t.start, t.end, 'emphasis');
        explanations.push({ category: 'emphasis', message: 'Strong punctuation (!!!) increases perceived aggression.' });
        score += 5;
      }
      continue;
    }

    if (isAllCaps(t.text)) {
      applyRange(charCats, t.start, t.end, 'uppercase');
      explanations.push({ category: 'uppercase', message: `All-caps word "${t.text}" suggests shouting.` });
      score += 5;
    }

    if (hasElongation(t.text)) {
      applyRange(charCats, t.start, t.end, 'elongation');
      explanations.push({ category: 'elongation', message: `Elongated word "${t.text}" may indicate added intensity.` });
      score += 2;
    }

    if (insults.has(t.norm)) {
      const neg = isNegatedAt(i);
      const base = 15;
      let delta = neg ? Math.round(base * 0.3) : base;
      if (hasNearbyIntensifier(i)) delta += 3;
      if (!neg) applyRange(charCats, t.start, t.end, 'insult');
      explanations.push({ category: 'insult', message: `Insulting term "${t.text}"${neg ? ' (negated)' : ''}.` });
      score += delta;
    }

    if (profanity.has(t.norm)) {
      const neg = isNegatedAt(i);
      const base = 10;
      let delta = neg ? Math.round(base * 0.5) : base;
      if (hasNearbyIntensifier(i)) delta += 3;
      if (!neg) applyRange(charCats, t.start, t.end, 'profanity');
      explanations.push({ category: 'profanity', message: `Profanity "${t.text}"${neg ? ' (negated)' : ''}.` });
      score += delta;
    }
  }

  // Phrase detections (multi-word)
  const norms = tokens.map(t => t.norm);
  for (const def of phraseDefs) {
    const w = def.words;
    for (let i = 0; i <= norms.length - w.length; i++) {
      let ok = true;
      for (let j = 0; j < w.length; j++) {
        // skip non-words inside the window by aligning indices only where tokens are words
        let ti = i + j;
        while (ti < tokens.length && !tokens[ti].isWord) ti++;
        if (ti >= tokens.length || norms[ti] !== w[j]) { ok = false; break; }
      }
      if (!ok) continue;
      // find actual contiguous window boundaries across words
      let startIdx = i;
      while (startIdx < tokens.length && !tokens[startIdx].isWord) startIdx++;
      let endIdx = startIdx + w.length - 1;
      while (endIdx < tokens.length && !tokens[endIdx].isWord) endIdx++;
      if (endIdx >= tokens.length) continue;

      const neg = isNegatedAt(startIdx);
      let delta = def.weight;
      if (neg) delta = Math.round(delta * 0.3);
      if (hasNearbyIntensifier(startIdx)) delta += 5;
      if (!neg) applyRange(charCats, tokens[startIdx].start, tokens[endIdx].end, def.category);
      explanations.push({ category: def.category, message: `Detected phrase "${tokens.slice(startIdx, endIdx + 1).map(t => t.text).join(' ')}"${neg ? ' (negated)' : ''}.` });
      score += delta;
    }
  }

  // Additional heuristic: repeated exclamation groups in text (beyond token splitting)
  const exclaimRuns = (text.match(/!{3,}/g) || []).length;
  if (exclaimRuns > 1) {
    score += 3;
    explanations.push({ category: 'emphasis', message: 'Multiple strong punctuation runs increase perceived aggression.' });
  }

  // Slight boost if multiple concerning categories appear
  const categoriesHit = new Set(explanations.map(e => e.category).filter(c => ['insult','profanity','threat','harassment'].includes(c)));
  if (categoriesHit.size >= 2) score += 6;

  // Clamp and level
  const riskScore = Math.max(0, Math.min(100, score));
  let riskLevel = 'low';
  if (riskScore >= 70) riskLevel = 'high';
  else if (riskScore >= 35) riskLevel = 'medium';

  const annotatedHtml = buildAnnotatedHtml(text, charCats);

  // Deduplicate neighboring trivial explanation repeats
  const seen = new Set();
  const deduped = [];
  for (const e of explanations) {
    const key = `${e.category}:${e.message}`;
    if (seen.has(key)) continue;
    seen.add(key);
    deduped.push(e);
  }

  return { riskScore, riskLevel, annotatedHtml, explanations: deduped };
}
