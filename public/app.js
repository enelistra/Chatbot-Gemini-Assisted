const heroSection = document.getElementById('heroSection');
const chatFeed = document.getElementById('chatFeed');
const chatForm = document.getElementById('chatForm');
const promptInput = document.getElementById('promptInput');
const sendBtn = document.getElementById('sendBtn');
const micBtn = document.getElementById('micBtn');
const autoSpeakBtn = document.getElementById('autoSpeakBtn');
const clearChatBtn = document.getElementById('clearChatBtn');
const modelBadge = document.getElementById('modelBadge');
const statusBanner = document.getElementById('statusBanner');

let messages = [];
let isLoading = false;
let autoSpeak = false;
let recognition = null;
let isListening = false;

// Check backend health & model info
async function checkHealth() {
  try {
    const res = await fetch('/api/health');
    const data = await res.json();
    if (data.model) {
      modelBadge.textContent = data.model;
    }
    if (!data.configured) {
      showBanner(
        'API key not set yet. Add your Google AI Studio key to .env (GEMINI_API_KEY) and restart the server.',
        'error'
      );
    }
  } catch {
    showBanner('Unable to reach the server.', 'error');
  }
}

function showBanner(text, type = 'error') {
  statusBanner.textContent = text;
  statusBanner.className = `status-banner ${type === 'info' ? 'info' : ''}`;
}

function hideBanner() {
  statusBanner.className = 'status-banner hidden';
}

// Simple, safe markdown-lite formatter
function formatText(text) {
  const escaped = text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

  // Code blocks ```...```
  let html = escaped.replace(/```([\s\S]*?)```/g, (_, code) => {
    return `<pre><code>${code.trim()}</code></pre>`;
  });

  // Inline code `...`
  html = html.replace(/`([^`]+)`/g, '<code>$1</code>');

  // Bold **...**
  html = html.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');

  // Paragraphs
  return html
    .split(/\n{2,}/)
    .map((block) => `<p>${block.replace(/\n/g, '<br>')}</p>`)
    .join('');
}

function speakText(text) {
  if (!('speechSynthesis' in window)) {
    showBanner('Voice output is not supported in this browser.', 'info');
    return;
  }
  window.speechSynthesis.cancel();
  const clean = text.replace(/```[\s\S]*?```/g, 'code block').replace(/[*`#]/g, '');
  const utterance = new SpeechSynthesisUtterance(clean);
  utterance.rate = 1;
  utterance.pitch = 1;
  window.speechSynthesis.speak(utterance);
}

function appendMessage(role, content, sources = []) {
  heroSection.classList.add('hidden');

  const card = document.createElement('div');
  card.className = `msg ${role}`;

  const header = document.createElement('div');
  header.className = 'msg-header';
  header.innerHTML = `<span>${role === 'user' ? 'You' : "Riyana's AI"}</span>`;

  if (role === 'assistant') {
    const speakBtn = document.createElement('button');
    speakBtn.type = 'button';
    speakBtn.className = 'speak-msg-btn';
    speakBtn.textContent = '🔊 Speak';
    speakBtn.addEventListener('click', () => {
      if (window.speechSynthesis.speaking) {
        window.speechSynthesis.cancel();
      } else {
        speakText(content);
      }
    });
    header.appendChild(speakBtn);
  }

  const body = document.createElement('div');
  body.className = 'msg-body';
  body.innerHTML = formatText(content);

  card.appendChild(header);
  card.appendChild(body);

  if (sources && sources.length > 0) {
    const sourcesEl = document.createElement('div');
    sourcesEl.className = 'sources';
    sources.slice(0, 5).forEach((src) => {
      const a = document.createElement('a');
      a.className = 'source-link';
      a.href = src.uri;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.textContent = src.title;
      sourcesEl.appendChild(a);
    });
    card.appendChild(sourcesEl);
  }

  chatFeed.appendChild(card);
  card.scrollIntoView({ behavior: 'smooth', block: 'end' });
  return card;
}

async function sendMessage(text) {
  const trimmed = text.trim();
  if (!trimmed || isLoading) return;

  hideBanner();
  isLoading = true;
  sendBtn.disabled = true;

  messages.push({ role: 'user', content: trimmed });
  appendMessage('user', trimmed);

  promptInput.value = '';
  promptInput.style.height = 'auto';

  const thinkingCard = appendMessage('assistant', 'Thinking...');

  try {
    const res = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages }),
    });

    const data = await res.json();
    thinkingCard.remove();

    if (!res.ok) {
      showBanner(data.error || 'Something went wrong.', 'error');
      return;
    }

    messages.push({ role: 'assistant', content: data.reply });
    appendMessage('assistant', data.reply, data.sources || []);

    if (autoSpeak) {
      speakText(data.reply);
    }
  } catch (err) {
    thinkingCard.remove();
    showBanner('Network error while contacting Riyana\'s AI.', 'error');
  } finally {
    isLoading = false;
    sendBtn.disabled = false;
    promptInput.focus();
  }
}

// Form submit & Enter key
chatForm.addEventListener('submit', (e) => {
  e.preventDefault();
  sendMessage(promptInput.value);
});

promptInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    sendMessage(promptInput.value);
  }
});

promptInput.addEventListener('input', () => {
  promptInput.style.height = 'auto';
  promptInput.style.height = `${Math.min(promptInput.scrollHeight, 140)}px`;
});

// Suggestion chips
document.querySelectorAll('.suggestion-chip').forEach((chip) => {
  chip.addEventListener('click', () => {
    const prompt = chip.getAttribute('data-prompt');
    if (prompt) sendMessage(prompt);
  });
});

// Auto-speak toggle
autoSpeakBtn.addEventListener('click', () => {
  autoSpeak = !autoSpeak;
  autoSpeakBtn.classList.toggle('active', autoSpeak);
  autoSpeakBtn.setAttribute('aria-pressed', String(autoSpeak));
  autoSpeakBtn.querySelector('.pill-text').textContent = `Voice Output: ${autoSpeak ? 'On' : 'Off'}`;
  if (!autoSpeak && 'speechSynthesis' in window) {
    window.speechSynthesis.cancel();
  }
});

// Clear chat
clearChatBtn.addEventListener('click', () => {
  messages = [];
  chatFeed.innerHTML = '';
  heroSection.classList.remove('hidden');
  if ('speechSynthesis' in window) {
    window.speechSynthesis.cancel();
  }
});

// Voice Input (Web Speech API)
const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;

if (SpeechRecognition) {
  recognition = new SpeechRecognition();
  recognition.lang = 'en-US';
  recognition.interimResults = true;
  recognition.continuous = false;

  recognition.onstart = () => {
    isListening = true;
    micBtn.classList.add('listening');
    showBanner('Listening... speak now.', 'info');
  };

  recognition.onresult = (event) => {
    let transcript = '';
    for (let i = event.resultIndex; i < event.results.length; i++) {
      transcript += event.results[i][0].transcript;
    }
    promptInput.value = transcript;
  };

  recognition.onerror = (event) => {
    showBanner(`Voice input error: ${event.error}`, 'error');
  };

  recognition.onend = () => {
    isListening = false;
    micBtn.classList.remove('listening');
    hideBanner();
    if (promptInput.value.trim()) {
      sendMessage(promptInput.value);
    }
  };

  micBtn.addEventListener('click', () => {
    if (isListening) {
      recognition.stop();
    } else {
      recognition.start();
    }
  });
} else {
  micBtn.title = 'Voice input is not supported in this browser';
  micBtn.addEventListener('click', () => {
    showBanner('Voice input is not supported in this browser. Try Chrome or Edge.', 'info');
  });
}

checkHealth();
