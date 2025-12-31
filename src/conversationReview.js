import { VertexAI } from '@google-cloud/vertexai';
import { config } from './config.js';
import { getRules, getCustomContext } from './rules.js';
import { executeModeration } from './discord/actions.js';
import { logModeration, updateReputation } from './reputation.js';
import { getClient } from './discord/bot.js';

const vertexAI = new VertexAI({
  project: config.google.projectId,
  location: 'us-central1',
});

const model = vertexAI.getGenerativeModel({
  model: 'gemini-2.0-flash-001',
});

// Configuration
const CONFIG = {
  REVIEW_INTERVAL_MS: 1 * 60 * 1000,    // 1 minute
  MESSAGE_THRESHOLD: 75,                  // Or 75 messages
  ACTIVE_WINDOW_MS: 10 * 60 * 1000,      // 10 minutes
  MIN_MESSAGES_ACTIVE: 10,                // Need 10 msgs in window to be "active"
  RAID_REVIEW_INTERVAL_MS: 30 * 1000,    // 30 seconds during raid
  BUFFER_SIZE: 100,                       // Max messages to keep
};

// Buffer to store recent messages per channel
const channelBuffers = new Map();

// Raid mode state
let raidMode = {
  active: false,
  activatedAt: null,
  reason: null,
};

// Store message in buffer
export function bufferMessage(messageData) {
  const key = `${messageData.guildId}:${messageData.channelId}`;
  
  if (!channelBuffers.has(key)) {
    channelBuffers.set(key, {
      messages: [],
      guildId: messageData.guildId,
      channelId: messageData.channelId,
      channelName: messageData.channelName,
      lastReview: Date.now(),
      messagesSinceReview: 0,
      lastReviewedMessageId: null, // Track last reviewed message
    });
  }
  
  const buffer = channelBuffers.get(key);
  buffer.messages.push({
    id: messageData.id,
    author: messageData.authorName,
    authorId: messageData.authorId,
    content: messageData.content,
    timestamp: Date.now(),
    reviewed: false, // Track if this message has been reviewed
  });
  buffer.messagesSinceReview++;
  
  // Keep buffer size limited
  if (buffer.messages.length > CONFIG.BUFFER_SIZE) {
    buffer.messages.shift();
  }
  
  // Check if we should trigger immediate review (75 messages)
  if (buffer.messagesSinceReview >= CONFIG.MESSAGE_THRESHOLD) {
    triggerReview(key, 'message_threshold');
  }
}

// Check if channel is "active" (10+ msgs in last 10 min)
function isChannelActive(buffer) {
  const cutoff = Date.now() - CONFIG.ACTIVE_WINDOW_MS;
  const recentMessages = buffer.messages.filter(m => m.timestamp > cutoff);
  return recentMessages.length >= CONFIG.MIN_MESSAGES_ACTIVE;
}

// Get messages from active window that haven't been reviewed yet
function getActiveMessages(buffer) {
  const cutoff = Date.now() - CONFIG.ACTIVE_WINDOW_MS;
  return buffer.messages.filter(m => m.timestamp > cutoff && !m.reviewed);
}

// Mark messages as reviewed after processing
function markMessagesReviewed(buffer, messages) {
  const reviewedIds = new Set(messages.map(m => m.id));
  buffer.messages.forEach(m => {
    if (reviewedIds.has(m.id)) {
      m.reviewed = true;
    }
  });
}

// Build conversation context for AI
function buildConversationPrompt(buffer, messages) {
  const customRules = getRules(buffer.guildId);
  const customContext = getCustomContext(buffer.guildId);
  
  const conversation = messages
    .map(m => `[${m.author}]: ${m.content}`)
    .join('\n');

  let rulesSection = '';
  if (customRules.length > 0) {
    rulesSection = `\nSERVER RULES:\n${customRules.map(r => `- ${r.text}`).join('\n')}`;
  }

  return `You are reviewing a conversation from a Discord channel for moderation issues that might be missed when looking at individual messages.

LOOK FOR:
1. Harassment patterns - someone being repeatedly targeted
2. Dogwhistles - coded language that seems innocent alone
3. Escalating toxicity - conversation getting heated
4. Coordinated behavior - multiple users attacking one person
5. Context that changes meaning - sarcasm, "jokes" that aren't jokes
6. Grooming or manipulation patterns
7. Subtle discrimination or microaggressions
${rulesSection}
${customContext ? `\nSERVER CONTEXT: ${customContext}` : ''}
${raidMode.active ? '\n⚠️ RAID MODE ACTIVE - Be extra vigilant for coordinated attacks' : ''}

CONVERSATION (Channel: #${buffer.channelName}, ${messages.length} messages):
${conversation}

Analyze the FULL conversation context. If you find issues that individual message filtering might miss, report them.

Respond ONLY with valid JSON:
{
  "issuesFound": boolean,
  "issues": [
    {
      "type": "harassment" | "escalation" | "coordinated" | "dogwhistle" | "manipulation" | "other",
      "description": "brief explanation",
      "involvedUsers": ["username1"],
      "targetedUsers": ["username2"],
      "severity": "low" | "medium" | "high",
      "suggestedAction": "none" | "warn" | "delete" | "timeout" | "kick",
      "messageIds": ["id1", "id2"]
    }
  ],
  "overallTone": "friendly" | "neutral" | "tense" | "hostile",
  "raidIndicators": boolean,
  "summary": "one sentence summary"
}`;
}

// Review a channel's conversation
async function reviewConversation(buffer) {
  const messages = getActiveMessages(buffer);
  
  if (messages.length < CONFIG.MIN_MESSAGES_ACTIVE) {
    return { messages: [], review: null };
  }

  try {
    const prompt = buildConversationPrompt(buffer, messages);
    const result = await model.generateContent(prompt);
    const text = result.response.candidates[0].content.parts[0].text;
    
    const jsonMatch = text.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      return { messages, review: JSON.parse(jsonMatch[0]) };
    }
  } catch (error) {
    console.error('Conversation review error:', error.message);
  }
  return { messages, review: null };
}

// Process review results, post to channel, and execute actions
async function handleReviewResults(buffer, reviewResult) {
  const { messages, review } = reviewResult;
  
  // Mark messages as reviewed regardless of outcome
  if (messages.length > 0) {
    markMessagesReviewed(buffer, messages);
  }
  
  if (!review) return;

  // Check for raid indicators
  if (review.raidIndicators && !raidMode.active) {
    await activateRaidMode('AI detected coordinated attack patterns');
  }

  if (!review.issuesFound) {
    console.log(`✅ [Review] #${buffer.channelName}: Clean (${review.overallTone})`);
    return;
  }

  console.log(`\n🔎 [Periodic Review] #${buffer.channelName}:`);
  console.log(`   Tone: ${review.overallTone}`);
  console.log(`   Summary: ${review.summary}`);

  const client = getClient();
  try {
    const channel = await client.channels.fetch(buffer.channelId);
    const guild = await client.guilds.fetch(buffer.guildId);
    
    let message = `🔎 **Periodic Review Complete**\n`;
    message += `> Tone: ${review.overallTone}\n`;
    message += `> ${review.summary}\n\n`;
    
    const actionsExecuted = [];
    
    for (const issue of review.issues) {
      console.log(`   ⚠️ ${issue.type}: ${issue.description} (${issue.severity})`);
      
      const severityEmoji = issue.severity === 'high' ? '🔴' : issue.severity === 'medium' ? '🟡' : '🟢';
      const actionEmoji = {
        'none': '✅',
        'warn': '⚠️',
        'delete': '🗑️',
        'timeout': '⏰',
        'kick': '👢',
        'ban': '🔨'
      }[issue.suggestedAction] || '❓';
      
      message += `${severityEmoji} **${issue.type.toUpperCase()}** (${issue.severity})\n`;
      message += `> ${issue.description}\n`;
      message += `> Users: ${issue.involvedUsers?.join(', ') || 'unknown'}\n`;
      message += `> ${actionEmoji} Action: **${issue.suggestedAction || 'none'}**\n\n`;
      
      // Execute the action for each involved user
      if (issue.suggestedAction && issue.suggestedAction !== 'none' && issue.involvedUsers?.length > 0) {
        for (const username of issue.involvedUsers) {
          // Find the user ID from our buffer
          const userMessage = buffer.messages.find(m => m.author === username);
          if (userMessage) {
            const messageData = {
              id: userMessage.id,
              authorId: userMessage.authorId,
              authorName: username,
              guildId: buffer.guildId,
              channelId: buffer.channelId,
              content: userMessage.content,
            };
            
            try {
              await executeModeration(issue.suggestedAction, messageData, `[Periodic Review] ${issue.description}`);
              actionsExecuted.push({ user: username, action: issue.suggestedAction });
              console.log(`   ✅ Executed ${issue.suggestedAction} on ${username}`);
            } catch (e) {
              console.error(`   ❌ Failed to execute ${issue.suggestedAction} on ${username}:`, e.message);
            }
          }
        }
      }
      
      // Log for dashboard
      logModeration({
        action: issue.suggestedAction || 'periodic_review',
        userId: 'system',
        username: issue.involvedUsers?.join(', ') || 'unknown',
        reason: `[${issue.type}] ${issue.description}`,
        confidence: issue.severity === 'high' ? 0.9 : issue.severity === 'medium' ? 0.7 : 0.5,
        categories: [issue.type],
        messageContent: `Channel: #${buffer.channelName}`,
        tier: 'periodic',
      });
      
      // Update reputation for involved users
      for (const username of issue.involvedUsers || []) {
        const userMessage = buffer.messages.find(m => m.author === username);
        if (userMessage) {
          updateReputation(userMessage.authorId, issue.suggestedAction || 'none', { shouldModerate: issue.suggestedAction !== 'none' });
        }
      }
    }
    
    // Add summary of actions taken
    if (actionsExecuted.length > 0) {
      message += `**Actions Executed:**\n`;
      for (const { user, action } of actionsExecuted) {
        message += `• ${action} → ${user}\n`;
      }
    }
    
    await channel.send(message);
    
  } catch (error) {
    console.error(`Failed to process review for #${buffer.channelName}:`, error.message);
  }
}

// Trigger a review for a specific channel
async function triggerReview(key, reason) {
  const buffer = channelBuffers.get(key);
  if (!buffer) return;
  
  console.log(`🔄 [Review Triggered] #${buffer.channelName} - ${reason}`);
  
  const reviewResult = await reviewConversation(buffer);
  await handleReviewResults(buffer, reviewResult);
  
  buffer.lastReview = Date.now();
  buffer.messagesSinceReview = 0;
}

// Activate raid mode
async function activateRaidMode(reason) {
  if (raidMode.active) return;
  
  raidMode = {
    active: true,
    activatedAt: Date.now(),
    reason,
  };
  
  console.log(`\n🚨 RAID MODE ACTIVATED: ${reason}`);
  
  // Try to enable slowmode on active channels
  const client = getClient();
  for (const [key, buffer] of channelBuffers.entries()) {
    if (isChannelActive(buffer)) {
      try {
        const channel = await client.channels.fetch(buffer.channelId);
        if (channel.setRateLimitPerUser) {
          await channel.setRateLimitPerUser(10, 'Raid mode - automatic slowmode');
          console.log(`   🐢 Slowmode enabled on #${buffer.channelName}`);
        }
      } catch (e) {
        console.error(`   Failed to set slowmode on #${buffer.channelName}:`, e.message);
      }
    }
  }
}

// Deactivate raid mode
export async function deactivateRaidMode() {
  if (!raidMode.active) return;
  
  console.log(`\n✅ RAID MODE DEACTIVATED`);
  
  // Remove slowmode
  const client = getClient();
  for (const [key, buffer] of channelBuffers.entries()) {
    try {
      const channel = await client.channels.fetch(buffer.channelId);
      if (channel.setRateLimitPerUser) {
        await channel.setRateLimitPerUser(0, 'Raid mode ended');
      }
    } catch (e) {
      // Ignore errors
    }
  }
  
  raidMode = { active: false, activatedAt: null, reason: null };
}

// External trigger for raid mode (from raid detector)
export function triggerRaidMode(reason) {
  activateRaidMode(reason);
}

// Get raid mode status
export function getRaidModeStatus() {
  return { ...raidMode };
}

// Start periodic review loop
let reviewInterval = null;

export function startPeriodicReview() {
  if (reviewInterval) return;
  
  console.log('🔄 Periodic conversation review started');
  console.log(`   - Normal: every 1 min OR 75 messages`);
  console.log(`   - Raid mode: every 30 seconds`);
  
  reviewInterval = setInterval(async () => {
    const now = Date.now();
    const interval = raidMode.active ? CONFIG.RAID_REVIEW_INTERVAL_MS : CONFIG.REVIEW_INTERVAL_MS;
    
    for (const [key, buffer] of channelBuffers.entries()) {
      // Only review active channels
      if (!isChannelActive(buffer)) continue;
      
      // Check if enough time has passed
      if (now - buffer.lastReview >= interval) {
        await triggerReview(key, raidMode.active ? 'raid_mode_check' : 'time_interval');
      }
    }
    
    // Auto-deactivate raid mode after 10 minutes
    if (raidMode.active && now - raidMode.activatedAt > 10 * 60 * 1000) {
      await deactivateRaidMode();
    }
  }, 30 * 1000); // Check every 30 seconds
}

export function stopPeriodicReview() {
  if (reviewInterval) {
    clearInterval(reviewInterval);
    reviewInterval = null;
  }
}

// Get current buffer stats
export function getBufferStats() {
  const stats = {
    channelsTracked: channelBuffers.size,
    activeChannels: 0,
    totalMessages: 0,
    raidMode: raidMode.active,
    channels: [],
  };
  
  for (const [key, buffer] of channelBuffers.entries()) {
    const isActive = isChannelActive(buffer);
    if (isActive) stats.activeChannels++;
    
    stats.totalMessages += buffer.messages.length;
    stats.channels.push({
      name: buffer.channelName,
      messageCount: buffer.messages.length,
      messagesSinceReview: buffer.messagesSinceReview,
      isActive,
      lastReview: new Date(buffer.lastReview).toISOString(),
    });
  }
  
  return stats;
}
