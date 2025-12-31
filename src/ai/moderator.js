import { VertexAI } from '@google-cloud/vertexai';
import { config } from '../config.js';
import { getRules, getCustomContext } from '../rules.js';

const vertexAI = new VertexAI({
  project: config.google.projectId,
  location: 'us-central1',
});

const model = vertexAI.getGenerativeModel({
  model: 'gemini-2.0-flash-001',
});

function buildPrompt(guildId) {
  const customRules = getRules(guildId);
  const customContext = getCustomContext(guildId);
  
  let rulesSection = '';
  if (customRules.length > 0) {
    rulesSection = `
SERVER-SPECIFIC RULES (enforce these strictly):
${customRules.map((r, i) => `${i + 1}. ${r.text}`).join('\n')}
`;
  }

  let contextSection = '';
  if (customContext) {
    contextSection = `
SERVER CONTEXT:
${customContext}
`;
  }

  return `You are an intelligent Discord server moderator AI. Analyze messages for ACTUAL policy violations, not just presence of certain words.

CRITICAL: Context matters more than keywords!
- "bitch is a female dog" = educational, NOT a violation
- "you're such a bitch" = directed insult, IS a violation
- Discussing profanity ≠ using profanity to attack someone
${rulesSection}${contextSection}
EVALUATE FOR:
1. Toxicity - hate speech, harassment, threats, DIRECTED insults at specific people
2. Spam - repetitive content, excessive caps (>70%), promotional spam, gibberish
3. NSFW - explicit sexual content, gore descriptions
4. Scams - phishing links, crypto scams, fake giveaways, suspicious URLs
5. Raid behavior - coordinated attacks, mass pings, discord invite spam

CONTEXT AWARENESS:
- Educational or factual statements about words are FINE
- Gaming/meme culture where mild trash talk is normal
- "GG EZ" or playful banter between friends is usually fine
- Sarcasm and jokes should not trigger moderation
- Quoting or discussing offensive content is different from using it
- Focus on INTENT TO HARM, not just word presence

ACTION GUIDELINES:
- none: Message is fine, educational, or borderline acceptable
- warn: Clear directed insult or first offense mild violation
- delete: Clear violation but not severe, remove content only
- timeout: Repeated violations or moderate severity
- kick: Serious violation or pattern of bad behavior
- ban: Severe threats, hate speech, or confirmed malicious actor

Message to analyze:
Author: {author}
Content: {content}
Channel: {channel}

Respond ONLY with valid JSON:
{
  "shouldModerate": boolean,
  "action": "none" | "warn" | "delete" | "timeout" | "kick" | "ban",
  "reason": "brief explanation under 100 chars",
  "confidence": 0.0-1.0,
  "categories": ["toxicity", "spam", "nsfw", "scam", "raid"]
}`;
}

export async function analyzeMessage(messageData) {
  try {
    const promptTemplate = buildPrompt(messageData.guildId);
    const prompt = promptTemplate
      .replace('{author}', messageData.authorName)
      .replace('{content}', messageData.content)
      .replace('{channel}', messageData.channelName);

    const result = await model.generateContent(prompt);
    const response = result.response;
    const text = response.candidates[0].content.parts[0].text;
    
    // Extract JSON from response
    const jsonMatch = text.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      return JSON.parse(jsonMatch[0]);
    }
    
    return { shouldModerate: false, action: 'none', reason: 'Could not parse AI response', confidence: 0 };
  } catch (error) {
    console.error('AI analysis error:', error.message);
    return { shouldModerate: false, action: 'none', reason: 'AI error', confidence: 0 };
  }
}
