const DEFAULT_MODEL = 'google/flan-t5-base';
const HF_API_BASE = 'https://api-inference.huggingface.co/models';

const SYSTEM_PROMPT = `You are ShopNest's friendly shopping assistant.
Help users with product suggestions, shopping help, and general queries.
Keep answers short, clear, and helpful.`;

const MAX_MESSAGES = 24;
const MAX_MESSAGE_LEN = 2000;

/**
 * Build instruction-style prompt (IMPORTANT for flan-t5)
 */
function buildPrompt(messages) {
  const lastUserMessage = messages[messages.length - 1]?.content || "";

  return `
${SYSTEM_PROMPT}

Answer this user query:

${lastUserMessage}
`;
}

/**
 * Extract response safely
 */
function extractText(data) {
  if (Array.isArray(data) && data[0]?.generated_text) {
    return data[0].generated_text;
  }
  return '';
}

/**
 * Fallback response (prevents blank chatbot)
 */
function fallbackReply(userText) {
  const text = userText.toLowerCase();

  if (text.includes("hi") || text.includes("hello")) {
    return "Hello! 👋 How can I help you with your shopping today?";
  }

  if (text.includes("product")) {
    return "You can browse products on our shop page. Let me know what you're looking for!";
  }

  if (text.includes("order")) {
    return "For order details, please check your account or contact support.";
  }

  return "I'm here to help! Could you please rephrase your question?";
}

/**
 * POST /api/chatbot/message
 */
const sendChatMessage = async (req, res) => {
  const token = process.env.HUGGINGFACE_API_TOKEN;

  if (!token) {
    return res.status(503).json({
      message: 'Missing HUGGINGFACE_API_TOKEN in .env',
    });
  }

  const { messages: rawMessages } = req.body || {};

  if (!Array.isArray(rawMessages) || rawMessages.length === 0) {
    return res.status(400).json({
      message: 'Messages array required',
    });
  }

  const messages = rawMessages
    .filter((m) => m?.role === 'user' || m?.role === 'assistant')
    .slice(-MAX_MESSAGES);

  if (messages[messages.length - 1]?.role !== 'user') {
    return res.status(400).json({
      message: 'Last message must be from user',
    });
  }

  const model = DEFAULT_MODEL;
  const url = `${HF_API_BASE}/${model}`;
  const prompt = buildPrompt(messages);

  console.log("MODEL USED:", model);
  console.log("URL:", url);

  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        inputs: prompt,
        parameters: {
          max_new_tokens: 150,
          temperature: 0.7,
          top_p: 0.9,
          return_full_text: false,
        },
        options: {
          wait_for_model: true,
          use_cache: false,
        },
      }),
    });

    const data = await response.json().catch(() => ({}));

    console.log("HF RAW DATA:", data);

    // ❌ API error
    if (!response.ok) {
      console.error("HF ERROR:", data);

      const fallback = fallbackReply(messages[messages.length - 1].content);

      return res.status(200).json({
        reply: fallback,
      });
    }

    let reply = extractText(data);

    // ❌ Empty response case (your current issue)
    if (!reply || reply.trim() === "") {
      console.log("⚠️ Empty HF response, using fallback");

      reply = fallbackReply(messages[messages.length - 1].content);
    }

    return res.json({ reply });

  } catch (err) {
    console.error("SERVER ERROR:", err);

    const fallback = fallbackReply(messages[messages.length - 1].content);

    return res.status(200).json({
      reply: fallback,
    });
  }
};

module.exports = { sendChatMessage };