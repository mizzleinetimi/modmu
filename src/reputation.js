// In-memory reputation store (would use BigQuery/DB in production)
const userReputation = new Map();
const moderationLog = [];

// Settings
let sensitivityThreshold = 0.7;

export function getReputation(userId) {
  if (!userReputation.has(userId)) {
    userReputation.set(userId, {
      score: 100,
      warnings: 0,
      timeouts: 0,
      messagesAnalyzed: 0,
      flaggedMessages: 0,
      lastUpdated: Date.now(),
    });
  }
  return userReputation.get(userId);
}

export function updateReputation(userId, action, analysis) {
  const rep = getReputation(userId);
  rep.messagesAnalyzed++;
  rep.lastUpdated = Date.now();

  if (analysis.shouldModerate) {
    rep.flaggedMessages++;
    
    switch (action) {
      case 'warn':
        rep.warnings++;
        rep.score = Math.max(0, rep.score - 5);
        break;
      case 'delete':
        rep.score = Math.max(0, rep.score - 10);
        break;
      case 'timeout':
        rep.timeouts++;
        rep.score = Math.max(0, rep.score - 20);
        break;
      case 'kick':
        rep.score = Math.max(0, rep.score - 40);
        break;
      case 'ban':
        rep.score = 0;
        break;
    }
  } else {
    // Slowly recover reputation for good behavior
    rep.score = Math.min(100, rep.score + 0.5);
  }

  userReputation.set(userId, rep);
  return rep;
}

export function logModeration(entry) {
  moderationLog.unshift({
    ...entry,
    timestamp: Date.now(),
  });
  // Keep last 100 entries
  if (moderationLog.length > 100) {
    moderationLog.pop();
  }
}

export function getModLog(count = 10) {
  return moderationLog.slice(0, count);
}

export function getStats() {
  const totalUsers = userReputation.size;
  const totalWarnings = Array.from(userReputation.values()).reduce((sum, u) => sum + u.warnings, 0);
  const totalTimeouts = Array.from(userReputation.values()).reduce((sum, u) => sum + u.timeouts, 0);
  const totalMessages = Array.from(userReputation.values()).reduce((sum, u) => sum + u.messagesAnalyzed, 0);
  const totalFlagged = Array.from(userReputation.values()).reduce((sum, u) => sum + u.flaggedMessages, 0);

  return {
    totalUsers,
    totalWarnings,
    totalTimeouts,
    totalMessages,
    totalFlagged,
    flagRate: totalMessages > 0 ? ((totalFlagged / totalMessages) * 100).toFixed(2) : 0,
  };
}

export function getSensitivity() {
  return sensitivityThreshold;
}

export function setSensitivity(value) {
  sensitivityThreshold = Math.max(0.5, Math.min(1.0, value));
  return sensitivityThreshold;
}

// Determine action escalation based on reputation
export function escalateAction(baseAction, userId) {
  const rep = getReputation(userId);
  
  // Low reputation = harsher actions
  if (rep.score < 30) {
    if (baseAction === 'warn') return 'timeout';
    if (baseAction === 'timeout') return 'kick';
  } else if (rep.score < 50) {
    if (baseAction === 'warn' && rep.warnings >= 3) return 'timeout';
  }
  
  return baseAction;
}
