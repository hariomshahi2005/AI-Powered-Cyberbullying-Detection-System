import { analyzeText } from './detector.js';

const textInput = document.getElementById('text-input');
const riskScoreEl = document.getElementById('risk-score');
const riskBadgeEl = document.getElementById('risk-badge');
const explanationsEl = document.getElementById('explanations');
const highlightedEl = document.getElementById('highlighted');

function setBadge(level) {
  riskBadgeEl.classList.remove('low', 'medium', 'high');
  if (level === 'high') {
    riskBadgeEl.textContent = 'High';
    riskBadgeEl.classList.add('high');
  } else if (level === 'medium') {
    riskBadgeEl.textContent = 'Medium';
    riskBadgeEl.classList.add('medium');
  } else {
    riskBadgeEl.textContent = 'Low';
    riskBadgeEl.classList.add('low');
  }
}

function renderExplanations(items) {
  explanationsEl.innerHTML = '';
  if (!items.length) {
    explanationsEl.innerHTML = '<div class="explanation-item"><span class="expl-text">No concerning language detected.</span></div>';
    return;
  }
  const frag = document.createDocumentFragment();
  for (const item of items) {
    const row = document.createElement('div');
    row.className = 'explanation-item';
    const label = document.createElement('span');
    label.className = `expl-label ${item.category}`;
    label.textContent = item.category;
    const text = document.createElement('span');
    text.className = 'expl-text';
    text.textContent = item.message;
    row.appendChild(label);
    row.appendChild(text);
    frag.appendChild(row);
  }
  explanationsEl.appendChild(frag);
}

function update() {
  const input = textInput.value || '';
  const result = analyzeText(input);
  riskScoreEl.textContent = String(result.riskScore);
  setBadge(result.riskLevel);
  highlightedEl.innerHTML = result.annotatedHtml;
  renderExplanations(result.explanations);
}

textInput.addEventListener('input', update);

// Seed example text for demo clarity
if (!textInput.value) {
  textInput.value = "You're such a dumb loser!!! No one likes you. KYS is never okay.";
}
update();
