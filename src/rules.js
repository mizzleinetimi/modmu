import fs from 'fs';

const RULES_FILE = './server-rules.json';

// Load rules from file or initialize empty
function loadRules() {
  try {
    if (fs.existsSync(RULES_FILE)) {
      return JSON.parse(fs.readFileSync(RULES_FILE, 'utf8'));
    }
  } catch (e) {
    console.error('Failed to load rules:', e.message);
  }
  return {};
}

function saveRules(rules) {
  fs.writeFileSync(RULES_FILE, JSON.stringify(rules, null, 2));
}

// In-memory rules store (per guild)
const serverRules = loadRules();

export function addRule(guildId, rule) {
  if (!serverRules[guildId]) {
    serverRules[guildId] = { 
      rules: [],
      bannedWords: [],
      bannedPatterns: [],
      customContext: '',
    };
  }
  
  const id = Date.now().toString(36);
  serverRules[guildId].rules.push({
    id,
    text: rule,
    createdAt: Date.now(),
  });
  
  saveRules(serverRules);
  return id;
}

export function removeRule(guildId, ruleId) {
  if (!serverRules[guildId]) return false;
  
  const idx = serverRules[guildId].rules.findIndex(r => r.id === ruleId);
  if (idx === -1) return false;
  
  serverRules[guildId].rules.splice(idx, 1);
  saveRules(serverRules);
  return true;
}

export function getRules(guildId) {
  return serverRules[guildId]?.rules || [];
}

export function addBannedWord(guildId, word) {
  if (!serverRules[guildId]) {
    serverRules[guildId] = { rules: [], bannedWords: [], bannedPatterns: [], customContext: '' };
  }
  
  const lower = word.toLowerCase();
  if (!serverRules[guildId].bannedWords.includes(lower)) {
    serverRules[guildId].bannedWords.push(lower);
    saveRules(serverRules);
    return true;
  }
  return false;
}

export function removeBannedWord(guildId, word) {
  if (!serverRules[guildId]) return false;
  
  const idx = serverRules[guildId].bannedWords.indexOf(word.toLowerCase());
  if (idx === -1) return false;
  
  serverRules[guildId].bannedWords.splice(idx, 1);
  saveRules(serverRules);
  return true;
}

export function getBannedWords(guildId) {
  return serverRules[guildId]?.bannedWords || [];
}

export function addBannedPattern(guildId, pattern) {
  if (!serverRules[guildId]) {
    serverRules[guildId] = { rules: [], bannedWords: [], bannedPatterns: [], customContext: '' };
  }
  
  // Validate regex
  try {
    new RegExp(pattern, 'i');
  } catch (e) {
    return { success: false, error: 'Invalid regex pattern' };
  }
  
  if (!serverRules[guildId].bannedPatterns.includes(pattern)) {
    serverRules[guildId].bannedPatterns.push(pattern);
    saveRules(serverRules);
    return { success: true };
  }
  return { success: false, error: 'Pattern already exists' };
}

export function getBannedPatterns(guildId) {
  return serverRules[guildId]?.bannedPatterns || [];
}

export function setCustomContext(guildId, context) {
  if (!serverRules[guildId]) {
    serverRules[guildId] = { rules: [], bannedWords: [], bannedPatterns: [], customContext: '' };
  }
  serverRules[guildId].customContext = context;
  saveRules(serverRules);
}

export function getCustomContext(guildId) {
  return serverRules[guildId]?.customContext || '';
}

export function getServerConfig(guildId) {
  return serverRules[guildId] || { rules: [], bannedWords: [], bannedPatterns: [], customContext: '' };
}
