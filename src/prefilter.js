import { getBannedWords, getBannedPatterns, getServerConfig } from './rules.js';

// Tier 1: Fast local pre-filter (no API cost)
export function preFilterMessage(content, guildId) {
  const lowerContent = content.toLowerCase();
  const result = {
    shouldBlock: false,
    shouldEscalateToAI: false,
    reason: null,
    matchedRule: null,
    tier: 1,
  };

  // Check banned words (exact match)
  const bannedWords = getBannedWords(guildId);
  for (const word of bannedWords) {
    // Word boundary check to avoid false positives
    const regex = new RegExp(`\\b${escapeRegex(word)}\\b`, 'i');
    if (regex.test(content)) {
      result.shouldBlock = true;
      result.reason = `Banned word detected: "${word}"`;
      result.matchedRule = { type: 'bannedWord', value: word };
      return result;
    }
  }

  // Check banned patterns (regex)
  const patterns = getBannedPatterns(guildId);
  for (const pattern of patterns) {
    try {
      const regex = new RegExp(pattern, 'i');
      if (regex.test(content)) {
        result.shouldBlock = true;
        result.reason = `Banned pattern matched: "${pattern}"`;
        result.matchedRule = { type: 'pattern', value: pattern };
        return result;
      }
    } catch (e) {
      // Invalid regex, skip
    }
  }

  // Tier 2: Heuristic checks (flag for AI review)
  const heuristicScore = calculateHeuristicScore(content);
  
  if (heuristicScore.score > 0.6) {
    result.shouldEscalateToAI = true;
    result.reason = heuristicScore.reasons.join(', ');
    result.tier = 2;
  }

  return result;
}

function calculateHeuristicScore(content) {
  let score = 0;
  const reasons = [];
  const lowerContent = content.toLowerCase();

  // Excessive caps (shouting)
  const capsRatio = (content.match(/[A-Z]/g) || []).length / content.length;
  if (capsRatio > 0.7 && content.length > 10) {
    score += 0.3;
    reasons.push('excessive caps');
  }

  // Excessive punctuation
  if (/[!?]{3,}/.test(content)) {
    score += 0.1;
    reasons.push('excessive punctuation');
  }

  // Common slurs and offensive terms (direct match)
  const slurPatterns = [
    /\bn+[i1!|]+g+[g3]+[a@4e3]+[r]?\b/i,  // n-word variations
    /\bf+[a@4]+g+[g3]?[o0]?t?\b/i,         // f-slur variations
    /\br+[e3]+t+[a@4]+r+d/i,               // r-word
    /\btr+[a@4]+n+y/i,                      // t-slur
    /\bk+[i1!]+k+[e3]+/i,                   // k-slur
    /\bc+[o0]+[o0]+n+\b/i,                  // c-slur
    /\bsp+[i1!]+c+\b/i,                     // s-slur
  ];
  
  for (const pattern of slurPatterns) {
    if (pattern.test(content)) {
      score += 0.8;
      reasons.push('potential slur detected');
      break;
    }
  }

  // Direct offensive words
  const offensiveWords = ['nigger', 'nigga', 'faggot', 'fag', 'retard', 'tranny', 'kike', 'coon', 'spic'];
  for (const word of offensiveWords) {
    if (lowerContent.includes(word)) {
      score += 0.9;
      reasons.push('offensive term detected');
      break;
    }
  }

  // Threats
  const threatPatterns = [
    /k[i1!]ll\s*(your)?self/i,
    /\bkys\b/i,
    /hope\s+you\s+die/i,
    /i('ll|m\s+going\s+to)\s+kill/i,
  ];
  
  for (const pattern of threatPatterns) {
    if (pattern.test(content)) {
      score += 0.9;
      reasons.push('threat detected');
      break;
    }
  }

  // Links (potential spam/scam)
  if (/https?:\/\/|discord\.gg|bit\.ly|tinyurl/i.test(content)) {
    score += 0.2;
    reasons.push('contains links');
  }

  // Mass mentions
  const mentionCount = (content.match(/<@[!&]?\d+>/g) || []).length;
  if (mentionCount >= 5) {
    score += 0.4;
    reasons.push('mass mentions');
  }

  // @everyone or @here
  if (/@(everyone|here)/i.test(content)) {
    score += 0.3;
    reasons.push('everyone/here ping');
  }

  // Repeated characters (spam indicator)
  if (/(.)\1{5,}/.test(content)) {
    score += 0.2;
    reasons.push('repeated characters');
  }

  // Aggressive short commands
  const aggressiveShort = /\b(die|kys|stfu|gtfo)\b/i;
  if (aggressiveShort.test(content)) {
    score += 0.5;
    reasons.push('aggressive language');
  }

  // Profanity (escalate to AI for context check)
  const profanity = /\b(fuck|shit|bitch|ass|damn|cunt)\b/i;
  if (profanity.test(content)) {
    score += 0.3;
    reasons.push('profanity - needs context check');
  }

  return { score: Math.min(1, score), reasons };
}

function escapeRegex(string) {
  return string.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// Stats tracking
let stats = {
  tier1Blocked: 0,
  tier2Escalated: 0,
  tier3Passed: 0,
  totalProcessed: 0,
};

export function recordFilterResult(tier, blocked) {
  stats.totalProcessed++;
  if (tier === 1 && blocked) stats.tier1Blocked++;
  else if (tier === 2) stats.tier2Escalated++;
  else stats.tier3Passed++;
}

export function getFilterStats() {
  const aiCallsAvoided = stats.tier1Blocked + stats.tier3Passed;
  const savingsPercent = stats.totalProcessed > 0 
    ? ((aiCallsAvoided / stats.totalProcessed) * 100).toFixed(1)
    : 0;
  
  return {
    ...stats,
    aiCallsAvoided,
    savingsPercent: `${savingsPercent}%`,
  };
}
