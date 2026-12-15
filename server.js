require('dotenv').config();
const express = require('express');
const path = require('path');
const { GoogleGenAI } = require('@google/genai');

const app = express();
const PORT = process.env.PORT || 3000;
const DEFAULT_MODEL = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';

app.use(express.json({ limit: '1mb' }));
app.use(express.static(path.join(__dirname, 'public')));

function getAIClient() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'your_google_ai_studio_api_key_here') {
    return null;
  }
  return new GoogleGenAI({ apiKey });
}

app.get('/api/health', (req, res) => {
  const apiKey = process.env.GEMINI_API_KEY;
  const configured = Boolean(apiKey && apiKey !== 'your_google_ai_studio_api_key_here');
  res.json({
    ok: true,
    configured,
    model: DEFAULT_MODEL,
  });
});

app.post('/api/chat', async (req, res) => {
  try {
    const ai = getAIClient();
    if (!ai) {
      return res.status(400).json({
        error: 'GEMINI_API_KEY is not configured. Please add your Google AI Studio API key to the .env file.',
      });
    }

    const { messages } = req.body;
    if (!Array.isArray(messages) || messages.length === 0) {
      return res.status(400).json({ error: 'Messages array is required.' });
    }

    const contents = messages.map((msg) => ({
      role: msg.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: String(msg.content || '') }],
    }));

    const baseConfig = {
      systemInstruction:
        "You are Riyana's AI, a helpful, intelligent, and friendly AI assistant powered by Google Gemini. Keep your answers clear, well-structured, and concise unless the user asks for detail.",
    };

    let response;
    try {
      response = await ai.models.generateContent({
        model: DEFAULT_MODEL,
        contents,
        config: {
          ...baseConfig,
          tools: [{ googleSearch: {} }],
        },
      });
    } catch (searchErr) {
      // Fallback without Google Search grounding if free-tier quota blocks it
      if (String(searchErr.message || '').includes('429')) {
        response = await ai.models.generateContent({
          model: DEFAULT_MODEL,
          contents,
          config: baseConfig,
        });
      } else {
        throw searchErr;
      }
    }

    const text = response.text || 'I could not generate a response.';

    // Extract Google Search grounding sources if present
    const groundingChunks =
      response.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
    const sources = groundingChunks
      .filter((chunk) => chunk.web && chunk.web.uri)
      .map((chunk) => ({
        title: chunk.web.title || chunk.web.uri,
        uri: chunk.web.uri,
      }));

    res.json({
      reply: text,
      sources,
      model: DEFAULT_MODEL,
    });
  } catch (err) {
    console.error('Chat error:', err);
    res.status(500).json({
      error: err.message || 'Failed to get response from Gemini.',
    });
  }
});

app.listen(PORT, () => {
  console.log(`Riyana's AI is running at http://localhost:${PORT}`);
});
